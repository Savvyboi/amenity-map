"""Build and verify the matched-day scheduled transit supplement."""
from __future__ import annotations

import argparse
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from collections import Counter
from datetime import date
import json
import math
from pathlib import Path
import socket
import sqlite3

from shapely import Point
from shapely.geometry import shape
from shapely.ops import transform, unary_union

from pipeline.land import regional_land
from pipeline.livability_core.compute import nearest_distances
from pipeline.livability_core.sources import ROOT, checked, read, retained_sources, sha
from pipeline.osm_geo import GEOGRAPHIC, PROJECT, Geometry, walking_graph
from pipeline.pbf_index import read_region
from pipeline.walking import connect_places
from .__main__ import digest, pin
from .compute import at_origin
from .national import load_national
from .sources import CACHE, acquire

CONFIG = ROOT / 'config/transit-expansion.v2.json'
PUBLIC = ROOT / 'public/data/transit-expansion/releases'
ARTIFACTS = ROOT / 'artifacts/transit-expansion'
CONTRACT = 'scheduled-transit-supplement-v2'
FIELDS = ('scheduled_transit_walk_min', 'scheduled_morning_departures_h', 'scheduled_evening_departures_h')
RESOLUTIONS = ('h3_r8', 'h3_r9')
LIMITS = [
    'Ordinary fixed-stop boarding in the reviewed local network on one matched civil date.',
    'Separate long-distance, charter, school-only and request-based services are outside scope.',
    'A zero reports the selected network and date only. No frozen origin means all metrics are unavailable.',
    'Stop/platform connectors are inferred on land at up to 80 m. Entrances and routes require independent field checks.',
    'Distance uses any boardable service on the civil day and is censored after 15 minutes.',
    'AM and evening rates use distinct scheduled trips within a directed 400 m walk, including the stop connector.',
    'One matched weekday does not establish typical weekday, seasonal service, reliability, destinations or schedule regularity.',
]


def immutable(path, value):
    if path.exists():
        if read(path) != value:
            raise ValueError(f'Conflicting immutable output: {path}')
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    body = (json.dumps(value, ensure_ascii=False, allow_nan=False, sort_keys=True, separators=(',', ':')) + '\n').encode()
    with path.open('xb') as stream:
        stream.write(body)


def fetch(config):
    _, gtfs = acquire(config['gtfs_url'], config['max_download_bytes'])
    if gtfs['sha256'] != config['gtfs_sha256']:
        raise ValueError('Official provider response is a different edition from the configured source pin')
    catalogue = {name: acquire(url, 5_000_000)[1] for name, url in config['catalogue'].items()}
    with ThreadPoolExecutor(max_workers=6) as pool:
        authority_downloads = {prefix: pool.submit(acquire, network['url'], 5_000_000)
                               for prefix, network in config['networks'].items()}
        authorities = {prefix: result.result()[1] for prefix, result in authority_downloads.items()}
    value = {'publisher': 'Fintraffic', 'license': config['license'], 'license_url': config['license_url'],
             'source_version': config['source_version'], 'gtfs': gtfs, 'catalogue': catalogue, 'authorities': authorities,
             'attribution': f'© Fintraffic / Koontipalvelu, GTFS {config["source_version"]}, acquired {gtfs["fetched_at"]}'}
    path = CACHE / ('fintraffic-acquisition-' + digest(value)[:20] + '.json')
    immutable(path, value)
    return path


def extract(config, raw, source_receipt):
    key = digest({'config': config, 'code': sha(Path(__file__).with_name('national.py')), 'gtfs': source_receipt['sha256']})[:20]
    cache = CACHE / f'fintraffic-extract-{key}.json'
    receipt = cache.with_suffix('.receipt.json')
    if receipt.exists():
        value = read(checked(cache, read(receipt)))
        for group in value['stops'].values():
            for stop in group.values():
                stop['departures'] = [set(ids) for ids in stop['departures']]
        return value['stops'], value['feed']
    stops, feed = load_national(raw, config)
    value = {
        'feed': feed,
        'stops': {group: {key: {**stop, 'departures': [sorted(ids) for ids in stop['departures']]}
                          for key, stop in group_stops.items()} for group, group_stops in stops.items()},
    }
    immutable(cache, value)
    immutable(receipt, pin(cache))
    return stops, feed


def frozen_rows(city, municipality, core_path):
    original = ROOT / f'public/data/livability/{city}_meta.json'

    def original_shards():
        for ref in read(original)['artifacts']:
            yield from read(checked(original.parent / ref['url'], ref))['features']

    def core_shards():
        for ref in read(core_path)['artifacts']:
            if ref['city'] == city:
                yield from read(checked(core_path.parent / ref['url'], ref))['features']

    def identities(rows):
        keys = {}
        for row in rows:
            if (row['id'] in keys or row['municipality_code'] != municipality
                    or row['spatial_resolution'] not in RESOLUTIONS):
                raise ValueError(f'Invalid frozen identity for {city}')
            keys[row['id']] = row['spatial_resolution']
        return keys

    keys = identities(original_shards())
    features = list(core_shards())
    if not keys or identities(features) != keys:
        raise ValueError(f'Core does not exactly match frozen H3 identities for {city}')
    return features


def compute_city(features, stops, config, operator):
    footprint = unary_union([transform(PROJECT.transform, shape(row['geometry'])) for row in features])
    domain = footprint.buffer(config['halo_m'])
    osm_uri = (ROOT / config['osm_index']).as_uri() + '?mode=ro'
    with sqlite3.connect(osm_uri, uri=True) as db:
        geo = Geometry(read_region(db, transform(GEOGRAPHIC.transform, domain)))
    graph, reverse, _, graph_meta = walking_graph(geo, speed=config['walking_speed_m_min'])
    if not graph:
        raise ValueError('No usable frozen pedestrian graph')
    land, land_meta = regional_land(ROOT / config['land_index'], domain, geo)
    places = []
    for stop_id, stop in stops.items():
        point = Point(PROJECT.transform(stop['stop_lon'], stop['stop_lat']))
        if domain.covers(point):
            places.append({'id': f'{operator}:{stop_id}', 'stop_id': stop_id, 'geometry': point,
                           'tags': {}, 'categories': ['transit']})
    connected, connectors = connect_places(places, graph, geo.xy, land, max_m=config['connector_max_m'],
                                           speed=config['walking_speed_m_min'])
    cutoff = config['walk_cutoff_m'] / config['walking_speed_m_min'] * 60
    reach = config['reach_m'] / config['walking_speed_m_min'] * 60
    distances = nearest_distances(reverse, [entrance for place in connected for entrance in place['entrances']], cutoff_s=cutoff)
    nodes_to_stops = {}
    for place in connected:
        for node, cost in place['entrances']:
            nodes_to_stops.setdefault(node, []).append((place['stop_id'], cost))
    rates_by_origin = {}
    rows = []
    for feature in features:
        origin = feature['evidence']['network_origin_node']
        values = [None, None, None]
        rate_statuses = ['no_origin', 'no_origin']
        status = 'no_origin'
        if origin is not None:
            if origin not in graph:
                raise ValueError('Frozen network origin missing in reconstructed graph')
            cost = distances.get(origin)
            status = 'no_connected_boardable_stop_within_15_min'
            if cost is not None:
                status, values[0] = 'within_15_min', round(cost / 60, 4)
            if cost is None or cost > reach:
                rates, unknown = [0, 0], [False, False]
            else:
                if origin not in rates_by_origin:
                    rates_by_origin[origin] = at_origin(graph, origin, nodes_to_stops, stops, reach)
                rates, unknown = rates_by_origin[origin]
            values[1:] = rates
            rate_statuses = ['frequency_phase_unknown' if unavailable else 'observed_schedule' for unavailable in unknown]
        rows.append({'id': feature['id'], 'municipality_code': feature['municipality_code'],
                     'spatial_resolution': feature['spatial_resolution'], 'raw': dict(zip(FIELDS, values)),
                     'evidence': {'operator': operator, 'network_origin_node': origin, 'distance_status': status,
                                  'morning_status': rate_statuses[0], 'evening_status': rate_statuses[1]}})
    if not places or not connected or not any(row['raw'][FIELDS[1]] for row in rows):
        raise ValueError(f'No geographically confirmed local scheduled stops for {operator}')
    network = {'stops_in_graph_domain': len(places), 'connected_stops': len(connected), 'connectors': connectors,
               'unique_reached_origins': len(rates_by_origin), 'graph': graph_meta, 'land': land_meta,
               'distance_status': dict(Counter(row['evidence']['distance_status'] for row in rows))}
    return rows, network


def coverage(rows):
    result = {res: {field: {'total': 0, 'valid': 0, 'zero': 0} for field in FIELDS} for res in RESOLUTIONS}
    for row in rows:
        target = result[row['spatial_resolution']]
        for field, value in row['raw'].items():
            counts = target[field]
            counts['total'] += 1
            counts['valid'] += value is not None
            counts['zero'] += value == 0
    return result


def city_output(config, city, prefix, stops, feed, acquisition, inputs, release_dir):
    city_slug = city['slug']
    core = ROOT / config['core_manifest']
    fingerprint = digest({'inputs': inputs, 'city': city, 'network': prefix})[:20]
    cached = CACHE / 'observations-v2' / f'{city_slug}-{fingerprint}.json'
    receipt = cached.with_suffix('.receipt.json')
    if receipt.exists():
        value = read(checked(cached, read(receipt)))
        rows, network = value['features'], value['network']
    else:
        features = frozen_rows(city_slug, city['kunta'], core)
        rows, network = compute_city(features, stops, config, feed['network']['id'])
        immutable(cached, {'features': rows, 'network': network})
        immutable(receipt, pin(cached))
    shards = []
    for resolution in RESOLUTIONS:
        matching = [row for row in rows if row['spatial_resolution'] == resolution]
        for part, start in enumerate(range(0, len(matching), 8000)):
            chunk = matching[start:start + 8000]
            path = release_dir / f'{city_slug}_{resolution}_{part}.json'
            immutable(path, {'schema_version': 2, 'contract': CONTRACT, 'features': chunk})
            if path.stat().st_size > config['max_shard_bytes']:
                raise ValueError('Scheduled transit shard exceeds decoded byte bound')
            shards.append(pin(path, release_dir, city=city_slug, municipality_codes=[city['kunta']],
                              spatial_resolution=resolution, feature_count=len(chunk), format=CONTRACT))
    path = release_dir / f'{city_slug}_meta.json'
    rates = coverage(rows)
    md = {'schema_version': 2, 'city': city_slug, 'municipality_code': city['kunta'],
          'operator': feed['network']['id'], 'operator_name': feed['network']['name'],
          'service_date': config['service_date'], 'service_weekday': date.fromisoformat(config['service_date']).strftime('%A'),
          'timezone': config['civil_period']['timezone'], 'source_version': config['source_version'],
          'source': {'name': acquisition['attribution'], 'url': feed['network']['url'], 'license': acquisition['license']},
          'authority_receipt': acquisition['authorities'][prefix],
          'feed': feed, 'coverage': rates, 'network': network, 'limitations': LIMITS}
    immutable(path, md)
    print(city_slug, len(rows), rates, flush=True)
    return shards, pin(path, release_dir, city=city_slug, operator=md['operator'], format='metadata')


def metrics(service_date):
    labels = [
        ('Kävely lähimmälle pysäkille', 'Walk to a local transit stop', 'Gång till en lokaltrafikhållplats'),
        ('Aamun aikataululähdöt', 'Scheduled morning departures', 'Tidtabellsenliga morgonavgångar'),
        ('Illan aikataululähdöt', 'Scheduled evening departures', 'Tidtabellsenliga kvällsavgångar'),
    ]
    descriptions = [
        'Directed walking to a civil-day boardable local-network stop. Includes the stop connector. Censored at 15 minutes.',
        'Unique boardable scheduled local-network runs within a directed 400 m walk, 07:00 inclusive to 09:00 exclusive, divided by two hours.',
        'Unique boardable scheduled local-network runs within a directed 400 m walk, 19:00 inclusive to 23:00 exclusive, divided by four hours.',
    ]
    return [{'id': field, 'name': display[1], 'labels': dict(zip(('fi', 'en', 'sv'), display)),
             'unit': ('min', 'trips/h', 'trips/h')[index], 'measurement_type': ('estimated', 'derived', 'derived')[index],
             'direction': 'neutral', 'source_id': 'fintraffic', 'source_vintage': service_date,
             'description': descriptions[index]}
            for index, (field, display) in enumerate(zip(FIELDS, labels))]


def build(config, source_file, workers):
    acquisition = read(source_file)
    raw = checked(ROOT / acquisition['gtfs']['cache_file'], acquisition['gtfs'])
    if (acquisition['gtfs']['sha256'] != config['gtfs_sha256'] or acquisition['source_version'] != config['source_version']
            or acquisition['gtfs']['request']['url'] != config['gtfs_url'] or acquisition['license'] != config['license']):
        raise ValueError('Acquisition, source version or archive SHA differs from config')
    if set(acquisition['catalogue']) != set(config['catalogue']):
        raise ValueError('Missing catalogue/license receipt')
    for name, ref in acquisition['catalogue'].items():
        if ref['request']['url'] != config['catalogue'][name]:
            raise ValueError('Catalogue/license URL differs from config')
        checked(ROOT / ref['cache_file'], ref)
    if set(acquisition['authorities']) != set(config['networks']):
        raise ValueError('Missing transport authority evidence receipt')
    for prefix, ref in acquisition['authorities'].items():
        if ref['request']['url'] != config['networks'][prefix]['url']:
            raise ValueError('Transport authority evidence URL differs from config')
        checked(ROOT / ref['cache_file'], ref)
    core = ROOT / config['core_manifest']
    bundle = ROOT / config['environment_bundle']
    city_file = ROOT / config['city_catalogue']
    configured = {city: prefix for prefix, network in config['networks'].items() for city in network['cities']}
    cities = read(city_file)['cities']
    if len(configured) != sum(len(entry['cities']) for entry in config['networks'].values()) or set(configured) != {city['slug'] for city in cities}:
        raise ValueError('Local network selection does not cover exactly the frozen cohort')
    sources = retained_sources(config)
    code_files = ['pipeline/transit_expansion/' + name for name in ('national.py', 'scheduled.py', 'compute.py', 'gtfs.py', 'sources.py')]
    code_files += ['pipeline/' + name for name in ('land.py', 'livability_core/compute.py', 'livability_core/sources.py', 'osm_geo.py', 'pbf_index.py', 'walking.py')]
    code = {name: sha(ROOT / name) for name in code_files}
    inputs = {'config': config, 'acquisition': acquisition, 'walking': sources, 'core_sha256': sha(core),
              'bundle_sha256': sha(bundle), 'city_catalogue_sha256': sha(city_file), 'code': code}
    release_id = 'scheduled-transit-' + digest(inputs)[:20]
    release_dir = PUBLIC / release_id
    path = release_dir / 'manifest.json'
    if path.exists():
        return path, validate(path)
    stops, feed = extract(config, raw, acquisition['gtfs'])
    observed = feed['selected_networks']
    arguments = [(config, city, prefix, stops[prefix], observed[prefix], acquisition, inputs, release_dir)
                 for city in cities for prefix in [configured[city['slug']]]]
    if workers == 1:
        results = [city_output(*args) for args in arguments]
    else:
        with ProcessPoolExecutor(max_workers=workers) as pool:
            results = [future.result() for future in [pool.submit(city_output, *args) for args in arguments]]
    shards, metadata = [], []
    for refs, meta in results:
        shards.extend(refs)
        metadata.append(meta)
    base = {'core': pin(core, release_dir), 'environment_bundle': pin(bundle, release_dir)}
    value = {
        'schema_version': 2, 'contract': CONTRACT, 'release_id': release_id, 'publication_state': 'development',
        'service_date': config['service_date'], 'service_weekday': date.fromisoformat(config['service_date']).strftime('%A'),
        'timezone': config['civil_period']['timezone'], 'source_version': config['source_version'],
        'core_manifest': base['core'], 'base': base, 'config': config, 'method_hash': digest(code), 'method_files': code,
        'sources': {'fintraffic': acquisition, 'walking': sources},
        'feed': {key: feed[key] for key in ('feed_info', 'prior_service_days_checked')},
        'artifacts': shards, 'cities': metadata, 'metric_definitions': metrics(config['service_date']), 'limitations': LIMITS,
        'calibration': {'status': 'uncalibrated', 'normalized_scores': False, 'default_weights': dict.fromkeys(FIELDS, 0)},
        'attribution': [
            {'id': 'fintraffic', 'name': acquisition['attribution'], 'url': config['catalogue']['fintraffic'], 'license': acquisition['license'],
             'license_url': acquisition['license_url'], 'modifications': 'Filtered local networks and service date; derived walking and schedule observations.'},
            {'name': '© OpenStreetMap contributors', 'url': 'https://www.openstreetmap.org/copyright', 'license': 'ODbL 1.0'},
        ],
    }
    report = verify(path, value)
    immutable(path, value)
    immutable(ARTIFACTS / f'{release_id}.json', {'manifest': pin(path), 'validation': report})
    return path, report


def validate_row(row, frozen, operator):
    if set(row['raw']) != set(FIELDS) or row['spatial_resolution'] != frozen['spatial_resolution'] or row['municipality_code'] != frozen['municipality_code']:
        raise ValueError('Unexpected metric or mismatched frozen municipality/resolution')
    raw, evidence = row['raw'], row['evidence']
    origin = frozen['evidence']['network_origin_node']
    if evidence['operator'] != operator or evidence['network_origin_node'] != origin:
        raise ValueError('Incorrect local operator or frozen network origin')
    distance, morning, evening = (raw[field] for field in FIELDS)
    if any(value is not None and (type(value) not in (int, float) or not math.isfinite(value) or value < 0)
           for value in (distance, morning, evening)):
        raise ValueError('Invalid scheduled transit numeric value')
    expected_status = 'within_15_min' if distance is not None else 'no_connected_boardable_stop_within_15_min'
    if origin is None:
        expected_status = 'no_origin'
    if evidence['distance_status'] != expected_status or distance is not None and (distance > 15 or origin is None):
        raise ValueError('Invalid stop distance or censoring status')
    for value, status, duration in ((morning, evidence['morning_status'], 2), (evening, evidence['evening_status'], 4)):
        if origin is None:
            if value is not None or status != 'no_origin':
                raise ValueError('No-origin observation is available')
        elif status == 'observed_schedule':
            if value is None or value * duration != int(value * duration):
                raise ValueError('Rate is not an exact scheduled trip count over its window')
            if value and (distance is None or distance > 5):
                raise ValueError('Positive service requires a boardable stop within 400 m')
        elif status != 'frequency_phase_unknown' or value is not None:
            raise ValueError('Unexpected rate/missingness status')


def verify(path, manifest):
    folder = path.parent
    if manifest['contract'] != CONTRACT or manifest['schema_version'] != 2 or manifest['publication_state'] != 'development':
        raise ValueError('Unexpected scheduled transit contract')
    config = manifest['config']
    expected_date = date.fromisoformat(config['service_date'])
    if (manifest['core_manifest'] != manifest['base']['core'] or manifest['service_date'] != config['service_date']
            or manifest['service_weekday'] != expected_date.strftime('%A') or manifest['timezone'] != config['civil_period']['timezone']):
        raise ValueError('Conflicting core pin or service date metadata')
    if (manifest['calibration'] != {'status': 'uncalibrated', 'normalized_scores': False, 'default_weights': dict.fromkeys(FIELDS, 0)}
            or manifest['metric_definitions'] != metrics(config['service_date'])):
        raise ValueError('Invalid schedule metric metadata or calibration')
    source = manifest['sources']['fintraffic']
    if (manifest['source_version'] != config['source_version'] or source['source_version'] != manifest['source_version']
            or manifest['feed']['feed_info']['feed_version'] != manifest['source_version']
            or manifest['method_hash'] != digest(manifest['method_files'])
            or source['gtfs']['sha256'] != config['gtfs_sha256'] or set(source['authorities']) != set(config['networks'])):
        raise ValueError('Invalid source/version or method pin')
    for name, config_name in (('core', 'core_manifest'), ('environment_bundle', 'environment_bundle')):
        ref = manifest['base'][name]
        if (folder / ref['url']).resolve() != (ROOT / config[config_name]).resolve():
            raise ValueError('Manifest base pin points at different geography')
        checked(folder / ref['url'], ref)
    core = ROOT / config['core_manifest']
    catalogue = {city['slug']: city['kunta'] for city in read(ROOT / config['city_catalogue'])['cities']}
    networks = {city: (prefix, network) for prefix, network in config['networks'].items() for city in network['cities']}
    md = {ref['city']: ref for ref in manifest['cities']}
    if len(md) != len(manifest['cities']) or set(md) != set(catalogue) or set(networks) != set(catalogue):
        raise ValueError('Missing or duplicate city scope')
    if {ref['city'] for ref in manifest['artifacts']} != set(catalogue):
        raise ValueError('Transit shards do not match exact city cohort')
    seen = set()
    stats = {}
    for city, municipality in catalogue.items():
        frozen = {row['id']: row for row in frozen_rows(city, municipality, core)}
        prefix, network = networks[city]
        metadata = read(checked(folder / md[city]['url'], md[city]))
        if (metadata['service_date'] != manifest['service_date'] or metadata['operator'] != network['id']
                or metadata['city'] != city or metadata['municipality_code'] != municipality
                or metadata['operator'] != md[city]['operator'] or metadata['feed']['trip_id_prefix'] != prefix
                or metadata['source_version'] != manifest['source_version'] or not metadata['feed']['matched_route_examples']
                or metadata['authority_receipt'] != source['authorities'][prefix]
                or metadata['authority_receipt']['request']['url'] != network['url'] or metadata['feed']['network'] != network):
            raise ValueError('City provenance does not match selected official network')
        rows = []
        for ref in manifest['artifacts']:
            if ref['city'] != city:
                continue
            value = read(checked(folder / ref['url'], ref))
            if (value['contract'] != CONTRACT or value['schema_version'] != 2
                    or len(value['features']) != ref['feature_count'] or ref['bytes'] > config['max_shard_bytes']
                    or ref['municipality_codes'] != [municipality]):
                raise ValueError('Invalid transit shard contract, bytes or count')
            for row in value['features']:
                identity = row['id']
                if identity in seen or identity not in frozen or row['spatial_resolution'] != ref['spatial_resolution']:
                    raise ValueError('Duplicate or foreign transit identity')
                seen.add(identity)
                validate_row(row, frozen.pop(identity), network['id'])
                rows.append(row)
        if frozen or coverage(rows) != metadata['coverage']:
            raise ValueError('Missing frozen identities or incorrect coverage counts')
        stats[city] = {'identity_count': len(rows), 'operator': metadata['operator'],
                       'trip_id_prefix': prefix, 'coverage': metadata['coverage'],
                       'boardable_stops': metadata['feed']['boardable_stops'],
                       'connected_stops': metadata['network']['connected_stops'],
                       'civil_boardable_templates': metadata['feed']['civil_boardable_templates']}
    if len(seen) != config['expected_identity_count']:
        raise ValueError('Frozen H3 cohort size changed')
    return {'release_id': manifest['release_id'], 'features': len(seen), 'cities': stats,
            'shards': len(manifest['artifacts']),
            'decoded_shard_bytes': sum(ref['bytes'] for ref in manifest['artifacts']),
            'decoded_city_bytes': sum(ref['bytes'] for ref in manifest['cities'])}


def validate(path):
    path = Path(path)
    return verify(path, read(path))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command', choices=('fetch', 'build', 'validate'))
    parser.add_argument('--config', type=Path, default=CONFIG)
    parser.add_argument('--acquisition', type=Path)
    parser.add_argument('--manifest', type=Path)
    parser.add_argument('--workers', type=int, choices=(1, 2, 3, 4), default=1)
    parser.add_argument('--offline', action='store_true')
    args = parser.parse_args()
    if args.offline:
        def deny_network(*_args, **_kwargs):
            raise RuntimeError('Network disabled by --offline')
        socket.socket.connect = socket.create_connection = deny_network
    config = read(args.config)
    if args.command == 'fetch':
        print(fetch(config))
    elif args.command == 'build':
        if not args.acquisition:
            parser.error('build requires --acquisition')
        path, report = build(config, args.acquisition, args.workers)
        print(path, json.dumps(report), flush=True)
    else:
        if not args.manifest:
            parser.error('validate requires --manifest')
        print(json.dumps(validate(args.manifest)))


if __name__ == '__main__':
    main()
