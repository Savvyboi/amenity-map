"""Resumable frozen-cohort builds from retained national sources; atomic catalog publication."""
import argparse
import hashlib
import json
from pathlib import Path
import time
import traceback
from shapely import from_wkb, make_valid, Polygon
from shapely.ops import transform, unary_union
from .acquire_pbf import acquire, atomic_json, immutable_json, file_hash
from .pbf_index import build_index, open_index, boundary, read_region
from .land import build_land_index
from .build_pilot import build, retained_sources
from .osm_geo import PROJECT, GEOGRAPHIC
from .common import utc_now
from .resources import metrics
from .cohort import load_frozen_cohort
from .population import acquire as population_grids, grid_bounds, input_identity as population_identity

ROOT = Path('public/data/regions')


def cohort_snapshot():
    cohort, digest, _ = load_frozen_cohort()
    return cohort, digest


def descriptor(path, base):
    return {'url': Path(__import__('os').path.relpath(path, base)).as_posix(), 'sha256':file_hash(path), 'bytes':path.stat().st_size}


def publish_catalog():
    cohort, digest = cohort_snapshot()
    selected = {m['code'] for m in cohort['municipalities']}
    expected_rows = {m['code']:m for m in cohort['municipalities']}
    regions, covered = [], set()
    pilot_root = Path('public/data/walking-pilot')
    pilot = pilot_root / json.loads((pilot_root / 'current.json').read_text())['manifest_url']
    manifests = [p.parent / json.loads(p.read_text())['manifest_url'] for p in sorted(ROOT.glob('municipalities/*/current.json'))]
    overridden = {code for path in manifests for code in json.loads(path.read_text(encoding='utf-8'))['pilot_codes']}
    if not {'853','680'} <= overridden:
        if overridden & {'853','680'}: raise ValueError('Replace the two-municipality pilot atomically as a complete region')
        manifests.insert(0,pilot)
    for path in manifests:
        manifest = json.loads(path.read_text(encoding='utf-8'))
        codes = set(manifest['pilot_codes'])
        if not codes <= selected or codes & covered: raise ValueError('Catalog scope overlaps or changes the annual cohort')
        for artifact in manifest['artifacts'].values():
            target = path.parent / artifact['url']
            if target.stat().st_size > 5_000_000 or file_hash(target) != artifact['sha256']: raise ValueError('Catalog refuses an incomplete regional release')
        rows = json.loads((path.parent / manifest['artifacts']['municipalities']['url']).read_text(encoding='utf-8'))
        if len(rows) != 100 or {row['code'] for row in rows} != selected or any(
            any(row[key] != expected_rows[row['code']][key] for key in ('names','population','rank','population_reference_date','boundary_reference_date')) for row in rows):
            raise ValueError('Regional release differs from the locked annual cohort')
        regions.append({'municipality_codes':sorted(codes), 'path':path})
        covered.update(codes)
    municipalities = [{**m, 'coverage':'walking_pilot' if m['code'] in covered else 'not_loaded'} for m in cohort['municipalities']]
    identity = hashlib.sha256(json.dumps({'cohort':digest,'regions':[(r['municipality_codes'], file_hash(r['path'])) for r in regions]}, sort_keys=True).encode()).hexdigest()[:16]
    release = ROOT / 'releases' / ('cohort-2025-' + identity)
    release.mkdir(parents=True, exist_ok=True)
    municipal_path = release / 'municipalities.json'
    immutable_json(municipal_path, municipalities)
    catalog = {'schema_version':1,'kind':'regional_catalog','publication_state':'development','release_id':release.name,
               'cohort_sha256':digest, 'population_reference_date':'2025-12-31','boundary_reference_date':'2026-01-01',
               'municipalities':descriptor(municipal_path, release),
               'regions':[{'municipality_codes':r['municipality_codes'],'manifest':descriptor(r['path'], release)} for r in regions]}
    manifest = release / 'manifest.json'
    immutable_json(manifest, catalog)
    atomic_json(ROOT / 'current.json', {'schema_version':1,'manifest_url':f'releases/{release.name}/manifest.json'})
    print(f'Catalog: {len(covered)}/100 municipalities; {manifest}', flush=True)
    return catalog


def run(codes=None, *, publish_each=True):
    cohort, cohort_hash = cohort_snapshot()
    selected = {m['code'] for m in cohort['municipalities']}
    codes = codes or ['091','698','851'] + [m['code'] for m in cohort['municipalities'] if m['code'] not in {'091','698','851'}]
    if not set(codes) <= selected: raise ValueError('Requested municipality is outside the frozen top-100 cohort')
    groups = []
    for code in codes:
        group = ['853','680'] if code in {'853','680'} else [code]
        if group not in groups: groups.append(group)
    source_path, source = acquire('finland')
    index_path, index_state = build_index(source_path, source)
    land_path, land_source = acquire('land')
    land_index, land_state = build_land_index(land_path, land_source)
    _, libraries = retained_sources()
    recipe_files = sorted(Path('pipeline').glob('*.py')) + sorted(Path('config').glob('*.json')) + [Path('src/map-theme.json'),Path('requirements-geospatial.txt')]
    recipe = hashlib.sha256(json.dumps({str(p):file_hash(p) for p in recipe_files}, sort_keys=True).encode()).hexdigest()
    inputs = {'cohort_sha256':cohort_hash,'osm_sha256':source['sha256'],'index_sha256':index_state['sha256'],
              'coastline_sha256':land_source['sha256'],'land_index_sha256':land_state['sha256'],
              'library_source_id':libraries['source']['id'],'library_records_sha256':libraries['source']['eligible_records_sha256'],
              'library_policy_sha256':libraries['source']['eligibility_policy_sha256']}
    epoch = hashlib.sha256(json.dumps(inputs,sort_keys=True).encode()).hexdigest()
    state_path = Path('data/intermediate/regions') / (source['sha256'][:20] + '-' + recipe[:12] + '-' + epoch[:12] + '.json')
    state = json.loads(state_path.read_text()) if state_path.exists() else {'cohort_sha256':cohort_hash,'source_sha256':source['sha256'],'recipe_sha256':recipe,'source_epoch_sha256':epoch,'inputs':inputs,'municipalities':{}}
    if state['cohort_sha256'] != cohort_hash: raise ValueError('Checkpoint belongs to another cohort')
    if state.get('inputs') != inputs: raise ValueError('Checkpoint belongs to different source inputs')
    db = open_index(index_path)
    # The complete union preserves domestic neighbours; only exterior/extract gaps withhold scores.
    country_cache = index_path.parent / 'country.wkb'
    if country_cache.exists(): country = from_wkb(country_cache.read_bytes())
    else:
        country = make_valid(transform(PROJECT.transform, unary_union([from_wkb(r[0]) for r in db.execute('SELECT geometry FROM boundaries')])))
        country_cache.write_bytes(country.wkb)
    for group in groups:
        code = '-'.join(group)
        output = ROOT / 'municipalities' / code
        previous = state['municipalities'].get(code, {})
        started = time.monotonic()
        try:
            target = make_valid(unary_union([transform(PROJECT.transform, boundary(db, member)) for member in group]))
            pop_bounds = grid_bounds(target.bounds)
            population_data = population_grids(pop_bounds, cohort['municipalities'][0]['population_reference_date'][:4], regional=True)
            region_inputs = {**inputs, 'population':population_identity(pop_bounds, *population_data)}
            region_epoch = hashlib.sha256(json.dumps(region_inputs,sort_keys=True).encode()).hexdigest()
            if previous.get('state') == 'complete' and previous.get('inputs') == region_inputs and (output / 'current.json').exists():
                current = output / json.loads((output / 'current.json').read_text())['manifest_url']
                if current.parent.resolve() == Path(previous['release']).resolve():
                    print(f'{code}: reusing completed municipality with verified source inputs', flush=True); continue
            state['municipalities'][code] = {'state':'building','started_at':utc_now(),'inputs':region_inputs}
            atomic_json(state_path, state)
            # 2.4 km maximum route + destination connectors + geometry safety reserve.
            domain = target.buffer(3600)
            geographic = transform(GEOGRAPHIC.transform, domain)
            print(f'{code}: reading regional source domain ({target.area / 1e6:.1f} km² municipal area)', flush=True)
            raw = read_region(db, geographic)
            config = json.loads(Path('config/pilot.json').read_text())
            config.update({'id':f'municipality-{code}-pbf-v2','municipality_codes':group, 'data_bbox_wgs84':list(geographic.bounds),
                           'output_root':str(output),'quality_output':f'artifacts/regions/{code}.json'})
            osm_source = {'id':'osm-pbf-' + source['sha256'][:20], 'provider':'OpenStreetMap contributors / Geofabrik',
                          'url':source['url'],'licence':'ODbL-1.0','state':'complete','record_count':len(raw['elements']),
                          'scope':'retained national PBF; complete intersecting ways, assembled relations and 3.6 km municipal halo; real-world completeness unverified',
                          'sha256':source['sha256'],'source_updated_at':source['source_updated_at'],'fetched_at':source['fetched_at']}
            extra_source = {'id':'osm-coastline-' + land_source['sha256'][:20], 'provider':'OSM coastline land polygons','url':land_source['url'],
                            'state':'complete','record_count':land_state['features'],'licence':'ODbL-1.0','sha256':land_source['sha256'],
                            'source_updated_at':land_source['last_modified'],'fetched_at':land_source['fetched_at'], 'scope':'complete continental/island coastline polygons; inland water is subtracted from the PBF'}
            prepared = {'raw':raw,'source':osm_source,'source_domain':domain,'land_index':land_index,'cohort':cohort,'libraries':libraries,'population_data':population_data,
                        'unsafe_domain':target.intersection(country.boundary.buffer(3000)), 'extra_sources':[extra_source],
                        'quality':{'regional_build':True,'cohort_sha256':cohort_hash,'build_recipe_sha256':recipe,'source_epoch_sha256':region_epoch,'source_inputs':region_inputs,'acquisition_halo_m':3600,'international_withholding_halo_m':3000,
                                   'national_index_sha256':index_state['sha256'],'national_index_version':index_state['index_version'],'independent_source_audit':'pending','independent_route_audit':'pending','national_ready':False}}
            release = build(config=config, prepared=prepared)
            state['municipalities'][code] = {'state':'complete','release':str(release),'completed_at':utc_now(),'inputs':region_inputs,'source_epoch_sha256':region_epoch,'wall_time_s':round(time.monotonic()-started,2),'resources':metrics()}
            atomic_json(state_path, state)
            if publish_each: publish_catalog()
        except Exception as error:
            state['municipalities'][code] = {'state':'failed','error':str(error),'failed_at':utc_now(),'wall_time_s':round(time.monotonic()-started,2)}
            atomic_json(state_path, state)
            traceback.print_exc()
            # Preserve every completed release and continue independent municipalities.
    db.close()
    requested_states = {member:state['municipalities'].get('-'.join(group), {}).get('state', 'not_built') for group in groups for member in group}
    if publish_each or all(value == 'complete' for value in requested_states.values()):
        catalog = publish_catalog()
    else:
        pointer = json.loads((ROOT / 'current.json').read_text(encoding='utf-8'))
        catalog = json.loads((ROOT / pointer['manifest_url']).read_text(encoding='utf-8'))
    summary = {'schema_version':1,'cohort_sha256':cohort_hash,'catalog_release':catalog['release_id'],
               'completed_municipalities':sum(len(r['municipality_codes']) for r in catalog['regions']),
               'requested_states':requested_states,'failed_municipalities':[c for c,s in requested_states.items() if s == 'failed'],
               'national_ready':False,'public_release_approved':False,'independent_audits':'pending','kotihiiri_integration':'not_performed'}
    atomic_json(Path('artifacts/regional-build-summary.json'), summary)
    return summary


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--codes', nargs='+')
    parser.add_argument('--catalog-only', action='store_true')
    parser.add_argument('--publish-at-end', action='store_true', help='Keep the pinned catalogue until every requested build succeeds')
    args = parser.parse_args()
    if args.catalog_only: publish_catalog()
    else:
        summary = run(args.codes, publish_each=not args.publish_at_end)
        raise SystemExit(1 if summary['failed_municipalities'] else 0)
