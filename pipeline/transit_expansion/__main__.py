"""python -m pipeline.transit_expansion fetch|build|validate [--offline]."""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
import socket
import sqlite3
from datetime import date

from shapely.geometry import shape
from shapely.ops import transform, unary_union

from pipeline.osm_geo import PROJECT
from pipeline.livability_core.sources import ROOT, read, write, sha, checked, retained_sources
from pipeline.livability_core.compute import make_network
from .sources import CACHE, fetch
from .gtfs import load
from .compute import compute, FIELDS

CONFIG = ROOT / 'config/transit-expansion.v1.json'
OUT = ROOT / 'public/data/transit-expansion'
LIMITS = [
    'Development derived source supplement; no full livability score or calibrated transit ranking.',
    'HSL static schedules, not observed departures, reliability, headway regularity, crowding, safety or accessibility.',
    'Explicit local civil date differs from the frozen Föli baseline service date; compare dates/operators explicitly.',
    'Distinct boardable scheduled runs are deduplicated across reachable stops. Final stops and pickup restrictions are excluded.',
    'Non-exact frequency phase cannot establish exact trip counts; affected window rates remain null.',
    'Directed walking and 80 m land-checked inferred connectors reuse the retained OSM network. Stop/platform entrances are not surveyed.',
    'Frozen core representative network origins are not addresses or household locations. No origin means unavailable, not zero.',
    'Distance to an active civil-day boardable HSL stop is censored at 15 minutes; missing distance does not prove absent transit.',
    'Reach uses 400 m of directed walking plus connector. Schedule windows are 07–09 and 19–23, with exclusive upper bounds.',
    'HSL-only coverage; other operators and municipalities outside the supplement remain unavailable here. No baseline field is overwritten.',
    'No GTFS source bodies, duplicate display geometry, photographs or thumbnails are deployed.'
]


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(',', ':')).encode()).hexdigest()


def pin(path, root=ROOT, **extra):
    path = Path(path)
    import os
    return {'url': Path(os.path.relpath(path, root)).as_posix(), 'sha256': sha(path), 'bytes': path.stat().st_size, **extra}


def method_hash(config):
    code = b''.join(p.read_bytes() for p in sorted(Path(__file__).parent.glob('*.py')))
    # Reused code is part of the method identity, so baseline algorithm changes cannot silently reuse a cache.
    for name in ('pipeline/livability_core/compute.py', 'pipeline/walking.py', 'pipeline/osm_geo.py', 'pipeline/land.py'):
        code += (ROOT / name).read_bytes()
    return hashlib.sha256(code + json.dumps(config, sort_keys=True).encode()).hexdigest()


def core_features(config, city):
    path = ROOT / config['core_manifest']
    manifest = read(path)
    result = []
    for item in manifest['artifacts']:
        if item['city'] == city:
            result.extend(read(checked(path.parent / item['url'], item))['features'])
    if not result or len({r['id'] for r in result}) != len(result):
        raise ValueError('Missing or duplicate core identities')
    # Independently match the actual original backbone, not just a derived subset.
    metadata = ROOT / 'public/data/livability' / (city + '_meta.json')
    ids = set()
    for item in read(metadata)['artifacts']:
        ids.update(f['id'] for f in read(checked(metadata.parent / item['url'], item))['features'])
    if ids != {f['id'] for f in result}:
        raise ValueError('Core/backbone identity mismatch')
    return result


def validate(path):
    path = Path(path)
    manifest = read(path)
    if manifest['contract'] != 'transit-supplement-v1':
        raise ValueError('Wrong supplement contract')
    if manifest['core_manifest'] != manifest['base']['core']:
        raise ValueError('Conflicting base core pins')
    pinned_core = checked(path.parent / manifest['core_manifest']['url'], manifest['core_manifest'])
    if pinned_core.resolve() != (ROOT / manifest['config']['core_manifest']).resolve():
        raise ValueError('Configured core differs from pinned base')
    for item in manifest['base'].values():
        checked(path.parent / item['url'], item)
    seen, coverage = set(), {}
    by_city = {c: {} for c in manifest['config']['cities']}
    for item in manifest['artifacts']:
        rows = read(checked(path.parent / item['url'], item))['features']
        if len(rows) != item['feature_count'] or item['bytes'] > manifest['config']['max_shard_bytes']:
            raise ValueError('Invalid shard size/count')
        for row in rows:
            if row['id'] in seen or row['spatial_resolution'] != item['spatial_resolution'] or row['municipality_code'] not in item['municipality_codes']:
                raise ValueError('Duplicate or mismatched identity')
            seen.add(row['id'])
            by_city[item['city']][row['id']] = row
            if set(row['raw']) != set(FIELDS):
                raise ValueError('Unexpected raw fields')
            for key, value in row['raw'].items():
                if value is not None and (not isinstance(value, (int, float)) or value < 0):
                    raise ValueError('Invalid measure')
            if row['raw'][FIELDS[0]] is not None and row['raw'][FIELDS[0]] > 15:
                raise ValueError('Uncensored distance')
            origin = row['evidence']['network_origin_node']
            if origin is None and any(v is not None for v in row['raw'].values()):
                raise ValueError('Unavailable origin published as observation')
            for i, status in enumerate(('morning_status', 'evening_status')):
                if (row['raw'][FIELDS[i+1]] is None) != (row['evidence'][status] != 'observed_schedule'):
                    raise ValueError('Rate/null state mismatch')
    for city, rows in by_city.items():
        originals = core_features(manifest['config'], city)
        if set(rows) != {r['id'] for r in originals}:
            raise ValueError('Supplement does not equal exact city backbone')
        for f in originals:
            if rows[f['id']]['evidence']['network_origin_node'] != f['evidence']['network_origin_node']:
                raise ValueError('Core origin changed')
        coverage[city] = len(rows)
    for item in manifest['cities']:
        checked(path.parent / item['url'], item)
    result = {'release_id': manifest['release_id'], 'features': len(seen), 'cities': coverage,
              'shards': len(manifest['artifacts']), 'bytes': sum(a['bytes'] for a in manifest['artifacts']),
              'max_shard_bytes': max(a['bytes'] for a in manifest['artifacts'])}
    return result


def build(config):
    acquisition = read(CACHE / 'acquisition.json')
    source = checked(ROOT / acquisition['gtfs']['cache_file'], acquisition['gtfs'])
    checked(ROOT / acquisition['terms_receipt']['cache_file'], acquisition['terms_receipt'])
    retained = retained_sources(config)
    method = method_hash(config)
    inputs = {'config': config, 'method_hash': method, 'acquisition': acquisition,
              'retained_sources': retained, 'core_sha256': sha(ROOT / config['core_manifest']),
              'bundle_sha256': sha(ROOT / config['environment_bundle'])}
    release_id = 'transit-' + digest(inputs)[:20]
    root = OUT / 'releases' / release_id
    manifest_path = root / 'manifest.json'
    if manifest_path.exists():
        result = validate(manifest_path)
        write(ROOT / 'artifacts/transit-expansion/latest-build.json', {'manifest': manifest_path.relative_to(ROOT).as_posix(), **result})
        return manifest_path, result
    stops, feed = load(source, config['service_date'], config['max_uncompressed_bytes'])
    data = []
    for city in config['cities']:
        features = core_features(config, city)
        fingerprint = digest({'inputs': inputs, 'city': city, 'identities': [f['id'] for f in features]})
        cached = CACHE / 'observations' / (city + '-' + fingerprint[:20] + '.json')
        receipt = cached.with_suffix('.receipt.json')
        if receipt.exists():
            value = read(checked(cached, read(receipt)))
        else:
            footprint = unary_union([transform(PROJECT.transform, shape(f['geometry'])) for f in features])
            network_config = {**config, '_land_path': ROOT / config['land_index']}
            with sqlite3.connect(ROOT / config['osm_index']) as db:
                network = make_network(db, footprint, network_config)
            rows, metadata = compute(features, network, stops, config)
            value = {'city': city, 'features': rows, 'metadata': metadata, 'fingerprint': fingerprint}
            write(cached, value)
            write(receipt, {'sha256': sha(cached), 'bytes': cached.stat().st_size})
            del network
        data.append(value)
        print(city, value['metadata']['coverage'], flush=True)
    if root.exists():
        raise ValueError('Partial immutable release exists; retain for diagnosis')
    root.mkdir(parents=True)
    artifacts, cities = [], []
    for value in data:
        city = value['city']
        for resolution in ('h3_r8', 'h3_r9'):
            selected = [r for r in value['features'] if r['spatial_resolution'] == resolution]
            # Small fixed chunks keep deployment bounded and reproducible.
            for part, start in enumerate(range(0, len(selected), 8000)):
                rows = selected[start:start+8000]
                path = root / f'{city}_{resolution}_{part}.json'
                write(path, {'schema_version': 1, 'contract': 'transit-supplement-v1', 'features': rows})
                if path.stat().st_size > config['max_shard_bytes']:
                    raise ValueError('Shard exceeds byte bound')
                artifacts.append(pin(path, root, city=city, municipality_codes=[rows[0]['municipality_code']], spatial_resolution=resolution, feature_count=len(rows), format='transit-supplement-v1'))
        path = root / (city + '_meta.json')
        write(path, {'schema_version': 1, 'city': city, 'operator': 'hsl', 'service_date': config['service_date'],
                     'service_weekday': date.fromisoformat(config['service_date']).strftime('%A'), 'calibration': {'status': 'uncalibrated', 'normalized_scores': False},
                     'source': acquisition, 'coverage': value['metadata']['coverage'], 'network': value['metadata'], 'feed': feed, 'limitations': LIMITS})
        cities.append(pin(path, root, city=city, format='metadata'))
    manifest = {'schema_version': 1, 'contract': 'transit-supplement-v1', 'publication_state': 'development', 'release_id': release_id,
                'method_hash': method, 'config': config, 'sources': {'hsl': acquisition, 'walking': retained}, 'feed': feed,
                'service_date': config['service_date'], 'service_weekday': date.fromisoformat(config['service_date']).strftime('%A'),
                'calibration': {'status': 'uncalibrated', 'normalized_scores': False, 'default_weights': {field: 0 for field in FIELDS}},
                'core_manifest': pin(ROOT / config['core_manifest'], root),
                'base': {'core': pin(ROOT / config['core_manifest'], root), 'environment_bundle': pin(ROOT / config['environment_bundle'], root)},
                'artifacts': artifacts, 'cities': cities, 'limitations': LIMITS,
                'metric_definitions': [
                    {'id': FIELDS[0], 'name': 'Walk to active HSL stop', 'unit': 'min', 'measurement_type': 'estimated', 'source_id': 'hsl', 'direction': 'negative', 'description': 'Directed walk plus land-checked connector to a civil-day boardable HSL stop; censored at 15 minutes'},
                    {'id': FIELDS[1], 'name': 'HSL morning scheduled trips', 'unit': 'trips/h', 'measurement_type': 'derived', 'source_id': 'hsl', 'direction': 'neutral', 'description': 'Unique boardable scheduled runs within 400 m directed walking; 07:00 inclusive–09:00 exclusive / 2'},
                    {'id': FIELDS[2], 'name': 'HSL evening scheduled trips', 'unit': 'trips/h', 'measurement_type': 'derived', 'source_id': 'hsl', 'direction': 'neutral', 'description': 'Unique boardable scheduled runs within 400 m directed walking; 19:00 inclusive–23:00 exclusive / 4'}],
                'attribution': [{'name': acquisition['attribution'], 'license': 'CC BY 4.0', 'url': config['official_source_page']},
                                {'name': '© OpenStreetMap contributors', 'license': 'ODbL 1.0', 'url': 'https://www.openstreetmap.org/copyright'}]}
    write(manifest_path, manifest)
    result = validate(manifest_path)
    integration_path = root / 'integration.json'
    write(integration_path, {'schema_version': 1, 'contract': 'transit-integration-v1', 'supplement': pin(manifest_path, root),
                             'base': manifest['base'], 'join': 'Exact (municipality_code,spatial_resolution,id) equality for the listed supplement cities only',
                             'field_policy': 'Append source-specific raw fields; preserve baseline Föli fields; no score/composite mapping',
                             'coverage': result, 'source_bodies_hosted': False})
    write(ROOT / 'artifacts/transit-expansion/latest-build.json', {'manifest': manifest_path.relative_to(ROOT).as_posix(), 'integration': integration_path.relative_to(ROOT).as_posix(), **result})
    return manifest_path, result


def main():
    parser = argparse.ArgumentParser(__doc__)
    parser.add_argument('command', choices=('fetch', 'build', 'validate'))
    parser.add_argument('--config', type=Path, default=CONFIG)
    parser.add_argument('--manifest', type=Path)
    parser.add_argument('--offline', action='store_true')
    args = parser.parse_args()
    if args.offline:
        def no_network(*a, **kw):
            raise RuntimeError('Network forbidden by --offline')
        socket.socket.connect = no_network
        socket.create_connection = no_network
    config = read(args.config)
    if args.command == 'fetch':
        print(json.dumps(fetch(config), ensure_ascii=False))
    elif args.command == 'build':
        path, result = build(config)
        print(path, json.dumps(result))
    else:
        if not args.manifest:
            parser.error('validate requires --manifest')
        print(json.dumps(validate(args.manifest)))


if __name__ == '__main__':
    main()
