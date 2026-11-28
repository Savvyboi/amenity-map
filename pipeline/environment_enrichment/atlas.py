"""Offline Atlas joins on full-precision geographic boundaries."""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
import hashlib
import json
from pathlib import Path
from urllib.parse import quote

from shapely import STRtree, make_valid
from shapely.geometry import shape

from pipeline.atlas_core import json_bytes, read_retained
from pipeline.atlas_extended.build import load_baseline
from pipeline.atlas_extended.parse import cells
from pipeline.livability_core.sources import ROOT, checked, read
from .__main__ import pin, write_immutable
from .sources import CACHE, CRS_URN, LIPAS_META, RYHTI, RYHTI_LAYERS, RYHTI_META, features, retained
from .spatial import european_night

BASE = ROOT / 'public/data/atlas'
RAW_PAAVO = ROOT / 'data/platform-cache/atlas'
RAW_EXTENDED = ROOT / 'data/platform-cache/atlas-extended'
OUT = ROOT / 'public/data/environment-enrichment/atlas/releases'
CONTRACT = 'atlas-spatial-enrichment-v1'
PRICE_FIELDS = {
    'keskihinta_aritm_nw': 'eur_per_m2',
    'lkm_julk20': 'transactions',
}
PRICE_TYPES = {'1', '2', '3', '5'}
METRICS = {
    'lipas_point_sites_reported': {
        'unit': 'sites', 'description': 'Distinct LIPAS WFS point sites with a qualifying location inside the postal area; 0 is zero records in the source.',
        'source': LIPAS_META, 'license': 'CC BY 4.0'},
    'eu_lnight_contour_overlap_pct': {
        'unit': '%', 'description': 'Area-weighted union of modelled EU Lnight 2022 contours ≥50 dB; null means no confirmed contour intersection.',
        'source': 'https://www.syke.fi/en/environmental-data/downloadable-spatial-datasets#environmental-noise-maps', 'license': 'CC BY 4.0'},
}


def boundary_rows(data, field, year):
    if data['crs']['properties']['name'] not in (CRS_URN, 'EPSG:3067'):
        raise ValueError(f'Unsupported geometry CRS for {field}')
    result = {}
    for row in data['features']:
        props = row['properties']
        identity = props[field]
        geometry = shape(row['geometry'])
        if (identity in result or props['vuosi'] != year or geometry.is_empty or not geometry.is_valid
                or geometry.geom_type not in ('Polygon', 'MultiPolygon')):
            raise ValueError(f'Unexpected source geometry or identity: {identity}')
        result[identity] = geometry
    return result


def equal_codes(old, new):
    return {code for code in old.keys() & new.keys() if old[code].equals(new[code])}


def postal_prices(new, old):
    source_key = 'prices_postal'
    acquisition = read(RAW_EXTENDED / 'acquisition.json')['tables'][source_key]
    value_rows = defaultdict(lambda: defaultdict(dict))
    response_pins = acquisition['responses']
    source_codes = set()
    year = '2025'
    equal = equal_codes(old, new)
    for receipt in response_pins:
        dataset = json.loads(read_retained(receipt, RAW_EXTENDED))
        dimensions = set(dataset['id'])
        if dimensions != {'timeperiod_y', 'postinumeroalue_4_20220101', 'talotyyppi_6_20131021', 'contentscode'}:
            raise ValueError('Price table dimensions no longer match the reviewed geo-classification')
        geography = dataset['dimension']['postinumeroalue_4_20220101']['category']['index']
        if source_codes and source_codes != set(geography):
            raise ValueError('Native price geography changes across retained queries')
        source_codes = set(geography)
        for coordinates, value, status in cells(dataset):
            pno = coordinates['postinumeroalue_4_20220101']
            if pno not in equal or coordinates['timeperiod_y'] != year:
                continue
            building_type = coordinates['talotyyppi_6_20131021']
            field = PRICE_FIELDS[coordinates['contentscode']]
            if field in value_rows[pno][building_type]:
                raise ValueError('Duplicate native postal price observation')
            value_rows[pno][building_type][field] = {'value': value, 'source_status': status}
    expected = equal & source_codes
    if set(value_rows) != expected or any(set(groups) != PRICE_TYPES or any(set(cells_) != set(PRICE_FIELDS.values())
           for cells_ in groups.values()) for groups in value_rows.values()):
        raise ValueError('Incomplete geographic price crosswalk')
    summary = {'source_postal_count': len(source_codes), 'current_postal_count': len(new),
               'same_id_source_areas': len(source_codes & new.keys()), 'identical_source_geometry': len(expected),
               'price_reporting_areas': sum(any(d['eur_per_m2']['value'] is not None for d in groups.values()) for groups in value_rows.values()),
               'suppressed_or_missing_price_cells': sum(d['eur_per_m2']['value'] is None for groups in value_rows.values() for d in groups.values()),
               'exact_equal_all_postal_areas': len(equal)}
    return value_rows, summary, {'metadata': acquisition['metadata'], 'responses': response_pins,
                                 'method': 'same postal string and exact spatial equality of original Statistics Finland 2022/2026 coast-clipped geometries',
                                 'source_table': '13mu.px', 'year': int(year), 'dynamic_source': False,
                                 'transfer': 'original observations with source status, separate published transaction counts; no allocation or re-averaging',
                                 'source_url': 'https://pxdata.stat.fi/PxWeb/api/v1/en/StatFin/ashi/13mu.px',
                                 'license': 'CC BY 4.0'}


def point_counts(pages, polygons, code_by_index):
    tree = STRtree(polygons)
    counts = Counter()
    identities = defaultdict(set)
    audit = Counter()
    for page in pages:
        for item in features(page):
            audit['source_point_rows'] += 1
            site_id = item['properties']['id']
            p = shape(item['geometry'])
            if type(site_id) is not int or p.geom_type != 'Point' or p.is_empty or not p.is_valid:
                raise ValueError('Unexpected LIPAS point or site ID')
            indices = tree.query(p, predicate='within')
            if len(indices) == 1:
                code = code_by_index[indices[0]]
                identities[code].add(site_id)
                audit['joined_rows'] += 1
            elif len(indices) == 0:
                audit['boundary_or_outside'] += 1
            else:
                audit['ambiguous_positive_interiors'] += 1
    for code, sites in identities.items():
        counts[code] = len(sites)
    return counts, dict(audit)


def planning_joins(acquisition, cache, postal, code_by_index):
    tree = STRtree(postal)
    links = defaultdict(list)
    plans = {}
    audit = {}
    for collection, pages in acquisition['layers'].items():
        count = Counter()
        for page in pages:
            for row in features(json.loads(retained(page, cache))):
                identifier = row['id']
                if identifier in plans:
                    raise ValueError('Duplicate planning item identity')
                count['source_features'] += 1
                if not row['geometry']:
                    count['missing_geometry'] += 1
                    continue
                geom = shape(row['geometry'])
                if not geom.is_valid:
                    geom = make_valid(geom)
                    count['repaired_geometry'] += 1
                if geom.area <= 0:
                    count['non_area_geometry'] += 1
                    continue
                count['no_postal_overlap'] += 1
                assigned = False
                for i in tree.query(geom, predicate='intersects'):
                    area = postal[i].intersection(geom).area
                    if area <= 1:
                        continue
                    code = code_by_index[i]
                    links[code].append({'plan_id': identifier, 'postal_overlap_m2': round(area, 2)})
                    assigned = True
                    count['join_pairs'] += 1
                if not assigned:
                    continue
                count['no_postal_overlap'] -= 1
                props = row['properties']
                plans[identifier] = {'id': identifier, 'index': RYHTI_LAYERS[collection], 'source_name': 'Ryhti / Finnish Environment Institute',
                                     'source_url': f'{RYHTI}/collections/{collection}/items/{quote(identifier, safe="")}',
                                     'permanent_plan_identifier': props.get('permanent_plan_identifier'),
                                     'producer_plan_identifier': props.get('producer_plan_identifier'),
                                     'name': {lang: props.get('name_' + prop) for lang, prop in [('fi', 'fin'), ('sv', 'swe'), ('en', 'eng')]},
                                     'plan_type': props.get('plan_type'), 'life_cycle_status': props.get('plan_life_cycle_status'),
                                     'approval_date': props.get('approval_date'), 'validity_begin': props.get('period_of_validity_begin')}
        audit[collection] = dict(count)
    return links, plans, audit


def make_release(cache=CACHE, out=OUT):
    acquisition = read(cache / 'atlas.json')
    baseline, binding = load_baseline(BASE)
    paavo_pin = read(RAW_PAAVO / 'acquisition.json')['receipts']['geometries']
    new = boundary_rows(json.loads(read_retained(paavo_pin, RAW_PAAVO)), 'posti_alue', 2026)
    comparison = {}
    for identity, field, year in [('postal_2022', 'posti_alue', 2022), ('municipal_2015', 'kunta', 2015),
                                  ('municipal_2026', 'kunta', 2026)]:
        comparison[identity] = boundary_rows(json.loads(retained(acquisition['geometry'][identity]['geometry'], cache)), field, year)
    if set(new) != {row['pno'] for row in baseline} or len(new) != 3018 or len(comparison['municipal_2026']) != 308:
        raise ValueError('Atlas geometry differs from the pinned national release')
    prices, price_coverage, price_source = postal_prices(new, comparison['postal_2022'])
    exact_municipal = equal_codes(comparison['municipal_2015'], comparison['municipal_2026'])
    if exact_municipal:
        raise ValueError('Re-review retained municipal price compatibility before changing this contract')
    ids_by_index = sorted(new)
    geometries = [new[pno] for pno in ids_by_index]
    service_pages = (json.loads(retained(r, cache)) for r in acquisition['services']['points'])
    service_counts, service_audit = point_counts(service_pages, geometries, ids_by_index)
    links, plans, plan_audit = planning_joins(acquisition['planning'], cache, geometries, ids_by_index)
    print(f'Validated price candidates {price_coverage}, LIPAS points {service_audit}, planning records {len(plans)}', flush=True)
    night, night_pin, _ = european_night()
    postal = []
    for pno, g in zip(ids_by_index, geometries, strict=True):
        overlap, _, noise_sources = night.observation(g, g.representative_point())
        postal.append({'pno': pno, 'lipas_point_sites_reported': service_counts[pno],
                       'eu_lnight_contour_overlap_pct': overlap, 'eu_lnight_sources': noise_sources,
                       'price_2025': prices.get(pno),
                       'ryhti_plans': sorted(links[pno], key=lambda row: row['plan_id']) or None})
    coverage = {'postal_areas': len(postal), 'municipalities': len(comparison['municipal_2026']),
                'prices_postal': price_coverage, 'municipal_prices_exact_matches': len(exact_municipal),
                'rents_joined': 0, 'lipas': service_audit, 'lipas_postal_nonzero': len(service_counts),
                'ryhti': plan_audit, 'ryhti_linked_postal_areas': sum(row['ryhti_plans'] is not None for row in postal),
                'ryhti_unique_linked_items': len(plans),
                'postals_with_night_contours': sum(row['eu_lnight_contour_overlap_pct'] is not None for row in postal)}
    source_inputs = {'paavo_geometry': paavo_pin, 'discovery': acquisition, 'housing_postal': price_source,
                     'environment_noise': night_pin}
    method = hashlib.sha256(Path(__file__).read_bytes() + Path(__file__).with_name('spatial.py').read_bytes()).hexdigest()
    identity = 'atlas-spatial-enrichment-' + hashlib.sha256(json_bytes([method, binding, source_inputs])).hexdigest()[:20]
    root = out / identity
    manifest_path = root / 'manifest.json'
    postal_path, plan_path = root / 'postal.json', root / 'planning-items.json'
    write_immutable(postal_path, {'schema_version': 1, 'contract': CONTRACT, 'areas': postal})
    write_immutable(plan_path, {'schema_version': 1, 'contract': CONTRACT, 'plans': sorted(plans.values(), key=lambda row: row['id'])})
    write_immutable(manifest_path, {
        'schema_version': 1, 'contract': CONTRACT, 'release_id': identity, 'publication_state': 'development',
        'method_sha256': method, 'geometry_binding': binding, 'coverage': coverage, 'sources': source_inputs, 'metrics': METRICS,
        'planning_source': {'name': 'Ryhti / Finnish Environment Institute', 'url': RYHTI_META, 'license': 'CC BY 4.0'},
        'artifacts': [pin(postal_path, role='postal'), pin(plan_path, role='planning')],
        'limitations': [
            'Atlas native municipal housing prices and rental markets stay in the existing catalogue. Postal joins are restricted to geometrically identical 2022/2026 codes.',
            'Sports and recreation points are the reported LIPAS point inventory. Lines, polygons, inaccessible/non-public sites and operating status are not inferred.',
            'Ryhti geometry intersections are inventory context only. A null plan list cannot establish absence, legal status, new construction or completeness.',
            'EU modelled nighttime-noise contour share uses geographic area, without population allocation or resident exposure estimates.',
        ]})
    validate(manifest_path)
    return manifest_path


def validate(path):
    value = read(path)
    if value['contract'] != CONTRACT or value['schema_version'] != 1 or value['release_id'] != path.parent.name:
        raise ValueError('Unexpected Atlas spatial enrichment release')
    _, binding = load_baseline(BASE)
    if value['geometry_binding'] != binding:
        raise ValueError('Atlas display geography pin differs')
    artifacts = {}
    for p in value['artifacts']:
        if Path(p['url']).name != p['url'] or p['bytes'] > 5_000_000 or p['role'] in artifacts:
            raise ValueError('Atlas supplement artifact pin, role or size invalid')
        item = read(checked(path.parent / p['url'], p))
        if item['contract'] != CONTRACT or item['schema_version'] != 1:
            raise ValueError('Atlas supplement artifact contract differs')
        artifacts[p['role']] = item
    postal = artifacts['postal']['areas']
    plans = {row['id']: row for row in artifacts['planning']['plans']}
    base, _ = load_baseline(BASE)
    if len(postal) != 3018 or set(row['pno'] for row in postal) != {row['pno'] for row in base}:
        raise ValueError('Invalid postal join identities')
    found = set()
    for row in postal:
        report, overlap = row['lipas_point_sites_reported'], row['eu_lnight_contour_overlap_pct']
        if type(report) is not int or report < 0 or overlap is not None and not 0 <= overlap <= 100:
            raise ValueError('Invalid service or environmental context')
        if (overlap is not None) != bool(row['eu_lnight_sources']):
            raise ValueError('Noise overlap missing source')
        for link in row['ryhti_plans'] or ():
            identity = link['plan_id']
            if identity not in plans or link['postal_overlap_m2'] <= 1:
                raise ValueError('Invalid postal-plan join')
            found.add(identity)
    if found != set(plans):
        raise ValueError('Unlinked Ryhti record')
    coverage = value['coverage']
    if (len(plans) != coverage['ryhti_unique_linked_items']
            or sum(r['price_2025'] is not None for r in postal) != coverage['prices_postal']['identical_source_geometry']
            or sum(r['lipas_point_sites_reported'] > 0 for r in postal) != coverage['lipas_postal_nonzero']
            or sum(r['eu_lnight_contour_overlap_pct'] is not None for r in postal) != coverage['postals_with_night_contours']):
        raise ValueError('Atlas spatial enrichment coverage changed')
    print({**pin(path), 'release_id': value['release_id'], 'artifact_bytes': sum(p['bytes'] for p in value['artifacts']), 'coverage': coverage}, flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command', choices=('build', 'validate'))
    parser.add_argument('--manifest', type=Path)
    args = parser.parse_args()
    if args.command == 'build':
        print(make_release(), flush=True)
    elif args.manifest:
        validate(args.manifest)
    else:
        parser.error('validate requires --manifest')


if __name__ == '__main__':
    main()
