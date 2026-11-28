"""python -m pipeline.livability_core fetch|build|validate --cities turku|all.

Fetch is the only command with network access. Builds reuse checked source
caches and emit an immutable manifest, without updating any shared pointer.
"""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
import sqlite3
from collections import Counter

import h3
import numpy as np
from shapely.geometry import shape
from shapely.ops import transform, unary_union

from pipeline.livability_grid import selected_cities
from pipeline.osm_geo import PROJECT
from .sources import ROOT, CACHE, read, write, sha, checked, fetch, lipas_fetch, lipas_load, gtfs_fetch, gtfs_load, retained_sources
from .compute import make_network, compute_features, paavo_context

OUT = ROOT / 'public/data/livability-core'
DEFINITIONS = {
 'intersection_km2': ('Mapped pedestrian junction density', 'Mapped walking nodes with at least three distinct neighbors per fragment km²', 'junctions/km²', 'positive', 'osm', 'derived'),
 'walk_km_km2': ('Mapped walkable network density', 'Year-round public walking way length clipped to fragment area', 'km/km²', 'neutral', 'osm', 'derived'),
 'pedestrian_pct': ('Dedicated path share', 'Footway/pedestrian/path/steps/cycleway/bridleway length divided by all accepted walking way length', '%', 'positive', 'osm', 'derived'),
 'mapped_lit_pct': ('Mapped lit walking way share', 'lit=yes length / explicitly lit=yes or lit=no length; unknown tags excluded; not safety', '%', 'positive', 'osm', 'derived'),
 'lit_tag_coverage_pct': ('Lighting tag coverage', 'Walking length with explicit lit=yes/no divided by all walking length', '%', 'neutral', 'osm', 'derived'),
 'low_speed_pct': ('Mapped low-speed street share', 'Numeric maxspeed ≤30 km/h street length / street length with numeric maxspeed; excludes dedicated paths', '%', 'positive', 'osm', 'derived'),
 'speed_tag_coverage_pct': ('Speed tag coverage', 'Street length with numeric maxspeed / all accepted non-path street length', '%', 'neutral', 'osm', 'derived'),
 'grocery_walk_min': ('Walk to mapped groceries', 'Directed network minimum to OSM supermarket/convenience; 80 m land-checked inferred connector; 15 min censoring', 'min', 'negative', 'osm', 'estimated'),
 'health_walk_min': ('Walk to mapped pharmacy/general care', 'OSM pharmacy or general doctors/clinic; not all public health posts; 15 min censoring', 'min', 'negative', 'osm', 'estimated'),
 'osm_recreation_walk_min': ('Walk to mapped recreation', 'OSM park/playground/sports_centre/fitness_station/swimming_pool; 15 min censoring', 'min', 'negative', 'osm', 'estimated'),
 'lipas_walk_min': ('Walk to LIPAS sports site', 'Nearest active LIPAS site in selected city; all facility types including paid/private sites; unverified entrances; 15 min censoring', 'min', 'negative', 'lipas', 'estimated'),
 'transit_walk_min': ('Walk to Föli stop', 'Directed network minimum to a mapped Föli GTFS stop; land-checked inferred connector; 15 min censoring', 'min', 'negative', 'foli', 'estimated'),
 'morning_departures_h': ('Morning scheduled departures', 'Distinct boardable trips at reachable stops within 400 m network; 07:00 inclusive–09:00 exclusive / 2 hours', 'trips/h', 'positive', 'foli', 'derived'),
 'evening_departures_h': ('Evening scheduled departures', 'Distinct boardable trips at reachable stops within 400 m network; 19:00 inclusive–23:00 exclusive / 4 hours; same trip counted once', 'trips/h', 'positive', 'foli', 'derived'),
 'water_euclidean_m': ('Distance to mapped water (geographic)', 'Straight-line distance to OSM coast/water capped at 2500 m; lower-bound censor at cap; no shoreline/public walking claim', 'm', 'neutral', 'osm', 'derived'),
}
MISSING = {'ndvi': 'No verified daytime raster/scenes acquired', 'noise_db': 'No verified noise surface acquired',
 'school_walk_min': 'Retained OSM index does not systematically retain school nodes; PTV not acquired',
 'daycare_walk_min': 'Retained OSM index does not systematically retain daycare nodes; PTV not acquired',
 'h3_population': 'Official 1 km residents cannot be measured/allocated at H3 resolution',
 'industry_diversity': 'No geocoded PRH/YTJ industry source acquired'}
COMPACT = ['jj_mix', 'jj_grn', 'jj_dns', 'c15_tr', 'c15_srv', 'c15_rec', 'nd_grn', 'nd_wtr', 'nd_noi', 'nd_lit', 'vis_fr', 'vis_gv', 'vis_cd', 'vis_n', 'ntl_un', 'ntl_wm', 'ntl_sf', 'ntl_ds', 's_core', 's_full']
LIMITATIONS = [
 'Development source slice, not an accepted city ranking. OSM mapped absence is not verified real-world absence.',
 'H3 geometry is the retained 2025 populated footprint clipped to municipal boundaries. It can contain water. No residents allocated to H3.',
 'Network origins are representative public walking nodes inside each fragment, not addresses or front doors. Destination connectors are inferred and land-checked, not surveyed entrances.',
 'Distances are censored at 15 minutes. Null means no origin or no connected mapped destination within cutoff; it does not establish that a service is absent.',
 'LIPAS queries cover active sites inside each selected municipality; neighboring municipality sites are not complete. Fees, opening hours and eligibility are not established.',
 'Föli scheduled trips use one explicit service date, not observed reliability. All other operators are unavailable. Distinct trips are counted once across stops within the 400 m network shed.',
 'Lighting tags and speed tags have explicit known-value denominators. Brightness is not used to infer safety. Missing noise/NDVI/street imagery/nighttime indicators remain null.',
 'Paavo 2024 postal-area context uses 2026 geometry at a representative point. Postal density is not a measured H3 density or a livability score.',
 'No full core or enriched composite is published: fewer than half of the ten intended core dimensions have accepted implementations. Compact supplied scores are provisional source proxies.',
]


def method_hash(config):
    code = b''.join(p.read_bytes() for p in sorted(Path(__file__).parent.glob('*.py')))
    return hashlib.sha256(code + json.dumps(config, sort_keys=True).encode()).hexdigest()


def backbone(city):
    meta_path = ROOT / 'public/data/livability' / (city['slug'] + '_meta.json')
    meta = read(meta_path)
    features = []
    for entry in meta['artifacts']:
        features.extend(read(checked(meta_path.parent / entry['url'], entry))['features'])
    return features, {'metadata_sha256': sha(meta_path), 'artifacts': meta['artifacts'], 'population_source': meta['population_source'], 'boundary_source': meta['boundary_source']}


def paavo_load():
    receipt = read(ROOT / 'data/platform-cache/atlas/acquisition.json')['receipts']
    paths = {}
    for key in ('geometries', 'statistics'):
        entry = receipt[key]
        paths[key] = checked(ROOT / 'data/platform-cache/atlas/raw' / (entry['cache_key'] + '.body'), entry)
    return paavo_context(paths['geometries'], receipt['geometries'], paths['statistics']), {key: receipt[key] for key in paths}


def observations(city, config, retained, context, paavo_receipts):
    features, spatial = backbone(city)
    lipas, lipas_receipt = lipas_load(city)
    transit = gtfs_load(config['service_date']) if city['slug'] == 'turku' else None
    sources = {'backbone': spatial, **retained, 'paavo': paavo_receipts, 'lipas': lipas_receipt, 'foli': transit[1] if transit else None}
    fingerprint = hashlib.sha256(json.dumps({'method': method_hash(config), 'sources': sources}, sort_keys=True).encode()).hexdigest()
    path = CACHE / 'observations' / (city['slug'] + '-' + fingerprint[:16] + '.json')
    receipt_path = path.with_suffix('.receipt.json')
    if receipt_path.exists():
        return read(checked(path, read(receipt_path)))
    footprint = unary_union([transform(PROJECT.transform, shape(f['geometry'])) for f in features if f['spatial_resolution'] == 'h3_r8'])
    db = sqlite3.connect(f"file:{(ROOT / config['osm_index']).as_posix()}?mode=ro", uri=True)
    local_config = {**config, '_land_path': ROOT / config['land_index']}
    try:
        network = make_network(db, footprint, local_config)
        rows, counts = compute_features(features, network, lipas, context, config, transit)
    finally:
        db.close()
    value = {'city': city['slug'], 'municipality_code': city['kunta'], 'fingerprint': fingerprint, 'sources': sources,
             'features': rows, 'counts': counts, 'network': {k: network[k] for k in ('graph_meta', 'land_meta', 'connect_meta')}}
    write(path, value)
    write(receipt_path, {'sha256': sha(path), 'bytes': path.stat().st_size, 'fingerprint': fingerprint})
    print(json.dumps({'computed': city['slug'], 'features': len(rows), 'counts': counts}), flush=True)
    return value


def calibrate(values):
    result = {}
    for resolution in ('h3_r8', 'h3_r9'):
        result[resolution] = {}
        for key, definition in DEFINITIONS.items():
            data = [f['raw'][key] for city in values for f in city['features'] if f['spatial_resolution'] == resolution and f['raw'][key] is not None]
            low, high = np.quantile(data, [.02, .98], method='linear') if data else (None, None)
            result[resolution][key] = {'p02': float(low) if low is not None else None, 'p98': float(high) if high is not None else None,
                                      'n': len(data), 'direction': definition[3], 'method': 'linear quantile; clip 2nd–98th; per-resolution combined selected-city footprint; equal fragment weight'}
    return result


def normalize(value, calibration):
    low, high = calibration['p02'], calibration['p98']
    if value is None or low is None or high is None or low == high or calibration['direction'] == 'neutral':
        return None
    scaled = min(1, max(0, (value - low) / (high - low)))
    return round(100 * (1 - scaled if calibration['direction'] == 'negative' else scaled), 2)


def entry(path, root, **extra):
    return {'url': path.relative_to(root).as_posix(), 'sha256': sha(path), 'bytes': path.stat().st_size, **extra}


def export(values, config, out=OUT):
    calibration = calibrate(values)
    release_id = 'core-' + hashlib.sha256(json.dumps({'fingerprints': [v['fingerprint'] for v in values], 'calibration': calibration}, sort_keys=True).encode()).hexdigest()[:20]
    root = Path(out) / 'releases' / release_id
    manifest_path = root / 'manifest.json'
    if manifest_path.exists():
        validate(manifest_path)
        return manifest_path
    if root.exists():
        raise ValueError('Partial immutable release exists; retain it for diagnosis and use a new method version')
    root.mkdir(parents=True)
    write(root / 'calibration.json', {'schema_version': 1, 'cities': [v['city'] for v in values], 'quantiles': [.02, .98], 'calibration': calibration})
    definitions = [{'id': key, 'name': d[0], 'description': d[1], 'unit': d[2], 'direction': d[3], 'source_id': d[4], 'measurement_type': d[5],
                    'source_vintage': {'osm': '2026-11-18T21:21:02Z', 'lipas': 'receipt retrieval time; per-record event-date retained in raw cache', 'foli': config['service_date']}[d[4]],
                    'spatial_resolution': 'derived on clipped H3 r8/r9; source network/point features', 'uncertainty': 'mapped coverage and inferred connector limitations apply'} for key, d in DEFINITIONS.items()]
    artifacts, city_refs = [], []
    for city in values:
        coverage = {}
        for resolution in ('h3_r8', 'h3_r9'):
            rows = []
            for original in city['features']:
                if original['spatial_resolution'] != resolution:
                    continue
                row = dict(original)
                row['normalized'] = {key: normalize(row['raw'][key], calibration[resolution][key]) for key in DEFINITIONS}
                compact = dict.fromkeys(COMPACT)
                if row['evidence']['network_origin_node'] is not None:
                    compact['jj_grn'] = row['normalized']['intersection_km2']
                    compact['c15_rec'] = row['normalized']['lipas_walk_min']
                    compact['c15_tr'] = row['normalized']['evening_departures_h']
                    if (row['raw']['lit_tag_coverage_pct'] or 0) >= 50:
                        compact['nd_lit'] = row['normalized']['mapped_lit_pct']
                row['metrics'] = compact
                rows.append(row)
            coverage[resolution] = {key: {'valid': sum(r['raw'][key] is not None for r in rows), 'total': len(rows)} for key in [*DEFINITIONS, *MISSING]}
            chunks, chunk, size = [], [], 0
            for row in rows:
                count = len(json.dumps(row, ensure_ascii=False, separators=(',', ':')).encode()) + 1
                if size + count > 4_700_000 and chunk:
                    chunks.append(chunk)
                    chunk, size = [], 0
                chunk.append(row)
                size += count
            if chunk:
                chunks.append(chunk)
            for part, chunk in enumerate(chunks):
                path = root / f"{city['city']}_r{resolution[-1]}_{part}.json"
                write(path, {'schema_version': 1, 'contract': 'livability-core-v1', 'publication_state': 'development', 'city': city['city'], 'municipality_code': city['municipality_code'], 'spatial_resolution': resolution, 'features': chunk})
                if path.stat().st_size > config['max_shard_bytes']:
                    raise ValueError('Shard exceeds 5 MB')
                artifacts.append(entry(path, root, city=city['city'], municipality_codes=[city['municipality_code']], spatial_resolution=resolution, feature_count=len(chunk), format='livability-core-v1'))
        path = root / (city['city'] + '_meta.json')
        write(path, {'schema_version': 1, 'city': city['city'], 'municipality_code': city['municipality_code'], 'sources': city['sources'], 'network': city['network'], 'counts': city['counts'], 'coverage': coverage, 'unavailable': MISSING,
                     'compact_adapters': {'jj_grn': 'mapped intersection density proxy', 'c15_rec': 'walk proximity to active LIPAS site, not free/public access', 'c15_tr': 'Föli evening schedule proxy only', 'nd_lit': 'known lighting-tag fraction; ≥50% tag coverage required'},
                     'composites': {'s_core': None, 's_full': None, 'reason': 'insufficient accepted intended dimensions; do not aggregate available proxies into full livability'}, 'limitations': LIMITATIONS})
        city_refs.append(entry(path, root, city=city['city'], municipality_codes=[city['municipality_code']], format='metadata'))
    manifest = {'schema_version': 1, 'contract': 'livability-core-v1', 'release_id': release_id, 'publication_state': 'development',
                'method_hash': method_hash(config), 'config': config, 'spatial_processing_crs': 'EPSG:3067', 'export_crs': 'EPSG:4326',
                'metric_definitions': definitions, 'unavailable': MISSING, 'calibration': entry(root / 'calibration.json', root, format='calibration'),
                'cities': city_refs, 'artifacts': artifacts, 'limitations': LIMITATIONS,
                'attribution': [{'name': '© OpenStreetMap contributors', 'license': 'ODbL 1.0', 'url': 'https://www.openstreetmap.org/copyright'},
                                {'name': 'University of Jyväskylä LIPAS', 'license': 'CC BY 4.0', 'url': 'https://api.lipas.fi/'},
                                {'name': 'Turku region public transport Föli', 'license': 'CC BY 4.0', 'url': 'https://data.foli.fi/'},
                                {'name': 'Statistics Finland Paavo and 2025 population grid; NLS 2025 boundaries', 'license': 'CC BY 4.0', 'url': 'https://stat.fi/tup/paavo/index_en.html'}]}
    write(manifest_path, manifest)
    validate(manifest_path)
    return manifest_path


def validate(manifest_path):
    path = Path(manifest_path)
    manifest, root = read(path), path.parent
    if manifest['contract'] != 'livability-core-v1' or manifest['publication_state'] != 'development':
        raise ValueError('Invalid release contract')
    calibration = read(checked(root / manifest['calibration']['url'], manifest['calibration']))
    if calibration['quantiles'] != [.02, .98]:
        raise ValueError('Wrong Livability calibration')
    seen, counts = set(), Counter()
    for item in manifest['cities']:
        read(checked(root / item['url'], item))
    for item in manifest['artifacts']:
        if Path(item['url']).name != item['url'] or item['bytes'] > 5_000_000:
            raise ValueError('Unsafe/oversize shard')
        payload = read(checked(root / item['url'], item))
        if len(payload['features']) != item['feature_count']:
            raise ValueError('Feature count mismatch')
        for f in payload['features']:
            code, identity = f['id'].split(':')
            if f['id'] in seen or code not in item['municipality_codes'] or not h3.is_valid_cell(identity) or h3.get_resolution(identity) != int(item['spatial_resolution'][-1]):
                raise ValueError('Invalid H3/municipality/duplicate')
            seen.add(f['id'])
            geom = shape(f['geometry'])
            if geom.is_empty or not geom.is_valid:
                raise ValueError('Invalid geometry')
            if any(f['raw'][key] is not None for key in MISSING) or any(f['metrics'][key] is not None for key in ('s_core', 's_full', 'ntl_sf', 'vis_n', 'jj_dns')):
                raise ValueError('Invented unavailable measurement')
            for key, value in f['normalized'].items():
                expected = normalize(f['raw'][key], calibration['calibration'][item['spatial_resolution']][key])
                if value != expected or (value is not None and not 0 <= value <= 100):
                    raise ValueError('Invalid normalized value')
            if f['context'] is not None and f['context']['allocated_to_h3'] is not False:
                raise ValueError('Population allocation is prohibited')
            counts[(item['city'], item['spatial_resolution'])] += 1
    summary = {'release_id': manifest['release_id'], 'cities': len(manifest['cities']), 'features': len(seen), 'shards': len(manifest['artifacts']), 'bytes': sum(a['bytes'] for a in manifest['artifacts']), 'max_shard_bytes': max(a['bytes'] for a in manifest['artifacts'])}
    print(json.dumps({'validated': summary}), flush=True)
    return summary


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command', choices=['fetch', 'build', 'validate'])
    parser.add_argument('--cities', nargs='+', default=['turku'])
    parser.add_argument('--manifest', type=Path)
    parser.add_argument('--out-dir', type=Path, default=OUT)
    args = parser.parse_args()
    config = read(ROOT / 'config/livability-core.json')
    if args.command == 'validate':
        if not args.manifest:
            parser.error('validate requires --manifest (no mutable current pointer)')
        validate(args.manifest)
        return
    cities = selected_cities(args.cities)
    if args.command == 'fetch':
        for url in ('https://api.lipas.fi/v2/openapi.json', 'https://api.lipas.fi/v2/sports-site-categories', 'https://data.foli.fi/doc/index-en', 'https://data.foli.fi/doc/gtfs/v0/index-en'):
            fetch(url)
        for city in cities:
            lipas_fetch(city)
            print('Cached LIPAS ' + city['slug'], flush=True)
        if any(city['slug'] == 'turku' for city in cities):
            gtfs_fetch()
        return
    retained = retained_sources(config)
    context, paavo_receipts = paavo_load()
    values = [observations(city, config, retained, context, paavo_receipts) for city in cities]
    print(str(export(values, config, args.out_dir)), flush=True)


if __name__ == '__main__':
    main()
