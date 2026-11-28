"""Build and verify a source-pinned service supplement with exact H3 identities."""
from __future__ import annotations

from collections import Counter
import hashlib
import json
import os
from pathlib import Path

from pipeline.livability_core.sources import ROOT, checked, read, retained_sources, sha, write
from .compute import (
    FIELDS, RESOLUTIONS, STATUSES, check_core, compute_city, core_city, original_ids, source_domains,
)
from .sources import CACHE, DOCS, facilities, load_sources

CONFIG = ROOT / 'config/service-enrichment.v1.json'
NETWORK_CONFIG = ROOT / 'config/livability-core.json'
OUT = ROOT / 'public/data/service-enrichment/releases'
CONTRACT = 'service-enrichment-v1'
LIMITATIONS = [
    'Directed walk estimates refer to 2026-11-18 OSM network topology and frozen representative H3 origins.',
    'The 80 m land-checked connector is inferred. Eligibility, opening hours, and pedestrian entrances need local checks.',
    'Distances are capped at 900 seconds. Censored nulls include source omissions, disconnected routes, and farther destinations.',
    'Regional source coverage is limited to the reported municipalities. Nearby providers outside the reported domain may be missing.',
    'The school registry reports administrative institution points. Grade ranges, separate buildings, and admissions areas are unavailable.',
    'Daycare source units may duplicate a building or omit providers. Reported distances establish proximity to a listed unit.',
    'Authorities use varying service classifications. Library and health observations cover the reported eligibility and provider scope.',
    'Neutral source evidence only. Amenity Access categories, calibration, and complete Livability scores require independent acceptance.',
]
METADATA = {
    'comprehensive_school': (
        'statistics_finland_schools', '2025', 'Registered institution point for operating comprehensive and combined schools (types 11 and 19). Grade-level service and separate sites are unknown.',
    ),
    'daycare': (
        'official_daycare', 'provider snapshots retrieved in November 2026', 'Closest reported daycare listed by the Helsinki metropolitan Service Map or City of Tampere.',
    ),
    'primary_care': (
        'metro_services', 'provider snapshot retrieved in November 2026', 'Closest listed physical primary health station; eligibility, hours and appointments are source-dependent.',
    ),
    'civic_counter': (
        'metro_services', 'provider snapshot retrieved in November 2026', 'Closest physical municipal general advice or citizen service counter in a manually reviewed Service Map subset.',
    ),
    'public_library': (
        'metro_services', 'provider snapshot retrieved in November 2026', 'Closest listed fixed public library branch in the metro Service Map. Institutional libraries are withheld.',
    ),
}


def encode(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False, sort_keys=True, separators=(',', ':')).encode()


def fingerprint(value):
    return hashlib.sha256(encode(value)).hexdigest()


def pin(path, root, **details):
    return {'url': Path(os.path.relpath(path, root)).as_posix(), 'sha256': sha(path),
            'bytes': path.stat().st_size, **details}


def metric_definitions():
    definitions = []
    for key, (category, labels) in FIELDS.items():
        source, vintage, description = METADATA[category]
        definitions.append({'id': key, 'name': labels['en'], 'labels': labels, 'unit': 's',
            'description': description, 'measurement_type': 'estimated', 'source_id': source,
            'source_vintage': vintage, 'min': 0, 'max': 900, 'direction': 'neutral', 'default_weight': 0})
    return definitions


def planned(config, city_names):
    cities = read(ROOT / config['cities_config'])['cities']
    choices = {row['slug']: row for row in cities}
    if city_names == ['all']:
        return cities
    if not city_names or set(city_names) - choices.keys() or len(set(city_names)) != len(city_names):
        raise ValueError('Invalid selected city list')
    return [choices[slug] for slug in city_names]


def single_city(core_path, core, city, facilities_by_id, domains, network_config, key):
    slug, code = city['slug'], city['kunta']
    body = CACHE / 'observations' / f'{slug}-{key[:20]}.json'
    receipt_path = body.with_suffix('.receipt.json')
    if receipt_path.exists():
        receipt = read(receipt_path)
        return read(checked(body, receipt))
    features = core_city(core_path, core, slug)
    rows, coverage, stats = compute_city(features, facilities_by_id, domains, code, network_config)
    result = {'city': slug, 'municipality_code': code, 'rows': rows, 'coverage': coverage, 'stats': stats}
    write(body, result)
    write(receipt_path, pin(body, body.parent, method_hash=key))
    print(json.dumps({'computed': slug, 'rows': len(features),
                      'connected_by_category': stats['connected']}), flush=True)
    return result


def write_shards(result, root, data_list, max_bytes):
    for resolution in RESOLUTIONS:
        identifier = {'city': result['city'], 'municipality_code': result['municipality_code'],
                      'spatial_resolution': resolution}
        header = encode({'contract': CONTRACT, 'schema_version': 1, **identifier})[:-1] + b',"features":['
        batches, rows = [], []
        size = len(header) + 3
        for row in result['rows'][resolution]:
            payload = encode(row)
            if rows and size + len(payload) + 1 > max_bytes:
                batches.append(rows)
                rows, size = [], len(header) + 3
            rows.append(payload)
            size += len(payload) + 1
        if rows:
            batches.append(rows)
        for part, payloads in enumerate(batches):
            path = root / f"{identifier['city']}_r{resolution[-1]}_{part}.json"
            path.write_bytes(header + b','.join(payloads) + b']}\n')
            data_list.append(pin(path, root, city=identifier['city'], spatial_resolution=resolution,
                                 municipality_codes=[identifier['municipality_code']], feature_count=len(payloads)))


def build(city_names, *, config_path=CONFIG):
    config, network_config = read(config_path), read(NETWORK_CONFIG)
    cities = planned(config, city_names)
    all_cities = planned(config, ['all'])
    domains = source_domains(config, [city['kunta'] for city in all_cities])
    core_path, core = check_core(config)
    source_data = load_sources(config)
    # Local population/entrance audit inputs are deliberately outside the service product.
    sources = {key: {k: v for k, v in receipt.items() if k != 'cache_file'}
               for key, (_, receipt) in source_data.items()
               if not key.startswith('hsy-') and key != 'metro-entrances'}
    facilities_by_id, acquired = facilities(source_data, config)
    network = retained_sources(network_config)
    method_files = [
        'pipeline/service_enrichment/compute.py', 'pipeline/service_enrichment/release.py',
        'pipeline/service_enrichment/sources.py', 'pipeline/walking.py', 'pipeline/osm_geo.py',
        'pipeline/land.py', 'pipeline/pbf_index.py',
    ]
    key = fingerprint({'config': config, 'network_config': network_config,
                       'method_files': {name: sha(ROOT / name) for name in method_files},
                       'sources': sources, 'retained_network': network, 'core_manifest': sha(core_path)})
    release_id = 'services-' + fingerprint([key, [c['slug'] for c in cities]])[:20]
    root = OUT / release_id
    manifest_path = root / 'manifest.json'
    if manifest_path.exists():
        validate(manifest_path)
        return manifest_path
    if root.exists():
        raise ValueError(f'Interrupted immutable release already exists: {root}')
    # Finish checkpointed acquisition/computation before creating the immutable release.
    for city in cities:
        single_city(core_path, core, city, facilities_by_id, domains, network_config, key)
    root.mkdir(parents=True)
    artifacts, city_summary, used = [], {}, set()
    for city in cities:
        result = single_city(core_path, core, city, facilities_by_id, domains, network_config, key)
        write_shards(result, root, artifacts, config['max_shard_bytes'])
        city_summary[city['slug']] = {'municipality_code': city['kunta'], 'coverage': result['coverage'],
                                        'stats': {k: v for k, v in result['stats'].items() if k != 'used_facilities'}}
        used.update(result['stats']['used_facilities'])
    catalog = root / 'facility-catalog.json'
    write(catalog, {'schema_version': 1, 'projected_crs': 'EPSG:3067', 'facilities': [
        {**record} for record in facilities_by_id if record['id'] in used
    ]})
    core_ref = pin(core_path, root)
    attribution = [{'id': identifier, 'name': name, 'license': 'CC BY 4.0', 'url': url}
                   for identifier, (name, url) in DOCS.items() if identifier != 'hsy_population']
    attribution.extend([
        {'id': 'official_daycare', 'name': 'City of Helsinki Service Map and City of Tampere', 'license': 'CC BY 4.0',
         'url': DOCS['metro_services'][1], 'component_source_ids': ['metro_services', 'tampere_daycare']},
        {'id': 'osm', 'name': '© OpenStreetMap contributors', 'license': 'ODbL 1.0', 'url': 'https://www.openstreetmap.org/copyright'},
    ])
    manifest = {'schema_version': 1, 'contract': CONTRACT, 'release_id': release_id,
                'publication_state': 'development', 'core_manifest': core_ref, 'base': {'core': core_ref},
                'method_hash': key, 'cutoff_s': 900, 'walking_speed_m_min': network_config['walking_speed_m_min'],
                'connector_max_m': network_config['connector_max_m'], 'max_shard_bytes': config['max_shard_bytes'],
                'publication_limits': LIMITATIONS, 'metric_definitions': metric_definitions(), 'statuses': STATUSES,
                'source_domains': domains, 'attribution': attribution, 'sources': sources,
                'acquisition_counts': acquired, 'network_source': network, 'cities': city_summary,
                'facility_catalog': pin(catalog, root, feature_count=len(used)), 'artifacts': artifacts}
    write(manifest_path, manifest)
    validate(manifest_path)
    return manifest_path


def checked_output(root, reference):
    if not reference['url'] or Path(reference['url']).name != reference['url']:
        raise ValueError('Unexpected service output path')
    return checked(root / reference['url'], reference)


def validate(path):
    path = Path(path)
    manifest = read(path)
    if (manifest['contract'] != CONTRACT or manifest['schema_version'] != 1
            or manifest['publication_state'] != 'development'
            or manifest['core_manifest'] != manifest['base']['core']
            or manifest['metric_definitions'] != metric_definitions() or manifest['statuses'] != STATUSES):
        raise ValueError('Invalid service release contract')
    core_path, core = check_core(read(CONFIG))
    checked(path.parent / manifest['core_manifest']['url'], manifest['core_manifest'])
    if (path.parent / manifest['core_manifest']['url']).resolve() != core_path.resolve():
        raise ValueError('Service release references unexpected core')
    catalog = read(checked_output(path.parent, manifest['facility_catalog']))['facilities']
    by_id = {row['id']: row for row in catalog}
    if len(by_id) != len(catalog) or len(by_id) != manifest['facility_catalog']['feature_count']:
        raise ValueError('Invalid facility identity catalogue')
    used, paths, seen_count = set(), set(), 0
    coverage = Counter()
    for slug, meta in manifest['cities'].items():
        code = meta['municipality_code']
        identities = original_ids(slug)
        core_features = core_city(core_path, core, slug)
        counts = {resolution: {metric: Counter() for metric in FIELDS} for resolution in RESOLUTIONS}
        for artifact in manifest['artifacts']:
            if artifact['city'] != slug:
                continue
            name, resolution = artifact['url'], artifact['spatial_resolution']
            shard = read(checked_output(path.parent, artifact))
            rows = shard['features']
            if (name in paths or artifact['bytes'] > manifest['max_shard_bytes']
                    or len(rows) != artifact['feature_count'] or artifact['municipality_codes'] != [code]
                    or shard['contract'] != CONTRACT or shard['schema_version'] != 1 or shard['city'] != slug
                    or shard['municipality_code'] != code or shard['spatial_resolution'] != resolution):
                raise ValueError('Invalid service shard')
            paths.add(name)
            for row in rows:
                identity = row['id']
                if (identity not in identities[resolution] or row['municipality_code'] != code
                        or row['spatial_resolution'] != resolution or set(row['raw']) != FIELDS.keys()
                        or set(row['evidence']) != {*FIELDS, 'network_origin_node'} or set(row) != {
                            'id', 'municipality_code', 'spatial_resolution', 'raw', 'evidence'}):
                    raise ValueError('Unexpected or duplicate service output identity')
                identities[resolution].remove(identity)
                seen_count += 1
                origin = core_features[identity]['evidence']['network_origin_node']
                if row['evidence']['network_origin_node'] != origin:
                    raise ValueError('Frozen origin mismatch')
                for metric, (category, _) in FIELDS.items():
                    value = row['raw'][metric]
                    evidence = row['evidence'][metric]
                    status, facility = evidence['status'], evidence['facility_id']
                    if set(evidence) != {'status', 'facility_id'}:
                        raise ValueError('Invalid service evidence properties')
                    if code not in manifest['source_domains'][category]:
                        expected = 'outside_source_domain'
                    elif origin is None:
                        expected = 'no_origin'
                    else:
                        expected = 'observed' if value is not None else 'censored'
                    if status != expected:
                        raise ValueError(f'Invalid missingness state: {status}')
                    if expected == 'observed':
                        if (type(value) not in (int, float) or not 0 <= value <= manifest['cutoff_s']
                                or facility not in by_id or category not in by_id[facility]['categories']):
                            raise ValueError('Invalid observed service value or place reference')
                        used.add(facility)
                    elif value is not None or facility is not None:
                        raise ValueError('Null service evidence required')
                    counts[resolution][metric][status] += 1
                    coverage[metric, status] += 1
        if any(identities.values()) or counts != meta['coverage']:
            raise ValueError(f'Incomplete/incorrect exact H3 service coverage for {slug}')
    if used != by_id.keys() or len(paths) != len(manifest['artifacts']):
        raise ValueError('Unused or missing referenced service output')
    return {'contract': CONTRACT, 'rows': seen_count, 'cities': len(manifest['cities']), 'shards': len(paths),
            'facilities': len(used), 'coverage': {
                field: {status: coverage[field, status] for status in STATUSES} for field in FIELDS
            }}
