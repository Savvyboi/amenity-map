"""Study catalogue of explicitly described trail starts and mapped shoreline facilities."""
from __future__ import annotations

import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import math
from pathlib import Path
import re
import socket
from urllib.parse import urlencode
from uuid import UUID
from xml.etree import ElementTree

from shapely import Point, STRtree

from .livability_core.sources import ROOT, checked, read, sha
from .livability_grid import PROJECT, load_boundaries, selected_cities
from .transit_expansion.sources import acquire

CACHE = ROOT / 'data/platform-cache/nature-access-discovery'
OUT = ROOT / 'artifacts/nature-access-discovery'
LOI_API = 'https://api.lipas.fi/v2/lois'
TYPE_ROLES = {
    'information-board': 'described_trail_start',
    'swimming-pier': 'swimming_pier',
    'fishing-pier': 'fishing_pier',
    'landing-spot': 'watercraft_landing',
    'boat-ramp': 'watercraft_launch',
    'boat-dock': 'watercraft_dock',
}
TERMS = 'https://www.jyu.fi/fi/liikunta/yhteistyo/lipas-liikunnan-paikkatietojarjestelma/avoimet-rajapinnat-ja-ladattavat-lipas-aineistot'
ESPOO_WFS = 'https://kartat.espoo.fi/teklaogcweb/wfs.ashx?' + urlencode({
    'service': 'WFS', 'version': '1.0.0', 'request': 'GetFeature', 'typeName': 'GIS:Kotikalliot_pisteet',
    'maxFeatures': 400, 'srsName': 'EPSG:3067',
})
SERVICE_MAP = 'https://api.hel.fi/servicemap/v2/unit/'
ESPOO_START_ADDRESSES = {
    '53633': 'Lasilaakso 20',
    '53822': 'Elfvikintie 4',
    '53823': 'Kuninkaantie 43',
    '53826': 'Kunnarlantie 33-39',
    '53827': 'Alamäentie 3',
    '53829': 'Nuuksiontie 30',
    '53830': 'Matasaarentie 1',
    '53831': 'Hyljeluodontie 3',
    '53834': 'Vihdintie 65',
    '57427': 'Pentala 44',
}
SERVICE_TERMS = 'https://hri.fi/data/en_GB/dataset/paakaupunkiseudun-palvelukartan-rest-rajapinta'
EVIDENCE = {
    'lipas_terms': TERMS, 'lipas_schema': 'https://api.lipas.fi/v2/openapi.json',
    'lipas_images_exception': 'https://www.lipas.fi/rekisteroidy',
    'metsahallitus_data_requests': 'https://www.metsa.fi/maat-ja-vedet/paikkatieto/aineistopyynnot/',
    'metsahallitus_map_catalogue': 'https://www.metsa.fi/maat-ja-vedet/pinta-alat/muut-kartat/',
    'luontoon_terms': 'https://www.luontoon.fi/fi/kayttoehdot',
    'espoo_catalogue': 'https://www.espoo.fi/en/open-data-of-the-geographic-information-unit',
    'espoo_data_licence': 'https://hri.fi/data/en_GB/dataset/espoon-luontoaineistot',
    'espoo_trail_descriptions': 'https://www.espoo.fi/en/sports-and-nature/outdoor-recreation-routes/nature-trails',
    'espoo_point_features': ESPOO_WFS,
    'service_map_terms': SERVICE_TERMS,
}
TRAIL = re.compile(r'luontopol|retkeilyrei|(?:nature|hiking|walking) trail|naturstig|vandringsled', re.I)
START_LABEL = re.compile(r'lähtöpiste(?:\s*[–-].*)?$|alkupiste$|trail(?:\s+head|head)$|startpunkt$', re.I)
START_TEXT = re.compile(
    r'(?:luontopolun|retkeilyreitin|reitin)\s+(?:alussa|alkupisteessä|lähtöpisteessä)'
    r'|(?:luontopolku|retkeilyreitti|reitti)\s+alkaa\s+(?:tästä|tältä)'
    r'|(?:at|marks?)\s+the\s+(?:start|beginning)\s+of\s+(?:the\s+)?(?:nature|hiking|walking)?\s*trail'
    r'|vid\s+(?:naturstigens|vandringsledens)\s+början', re.I)
PUBLIC = re.compile(r'kaikille\s+avoin(?:ta|na)?|yleinen\s+(?:uima|kalastus)laituri|open to (?:all|the public)|public (?:access|swimming pier|fishing pier)|öppen för (?:alla|allmänheten)', re.I)
RESTRICTED = re.compile(r'yksityinen|vain\s+(?:asukkai|jäsen|asiakkai)|not open to the public|private (?:property|pier)|members only|endast för medlemmar', re.I)
FEE = re.compile(r'käyttömaksu|pääsymaksu|fee applies|fees apply', re.I)
WINTER = re.compile(r'ei talvikunnossapitoa|no winter maintenance', re.I)


def serialize(value):
    return (json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False) + '\n').encode('utf-8')


def store(folder, stem, value):
    body = serialize(value)
    key = hashlib.sha256(body).hexdigest()
    path = folder / f'{stem}-{key[:20]}.json'
    folder.mkdir(parents=True, exist_ok=True)
    if path.exists():
        checked(path, {'bytes': len(body), 'sha256': key})
    else:
        with path.open('xb') as stream:
            stream.write(body)
    return path


def inspect_page(value, kind, page, expected_total=None):
    page_info = value['pagination']
    total = page_info['total-items']
    if type(total) is not int or total < 0:
        raise ValueError(f'Invalid LIPAS count for {kind}/{page}')
    pages = max(1, (total + 99) // 100)
    if (pages > 8 or page > pages
            or page_info['current-page'] != page or page_info['page-size'] != 100
            or page_info['total-pages'] not in ((0, 1) if total == 0 else (pages,))
            or expected_total is not None and expected_total != total):
        raise ValueError(f'Unexpected or changed LIPAS pagination for {kind}/{page}')
    items = value['items']
    if len(items) != min(100, max(0, total - (page - 1) * 100)):
        raise ValueError(f'LIPAS page is incomplete for {kind}/{page}')
    if any(item['loi-type'] != kind or item['status'] != 'active' for item in items):
        raise ValueError(f'LIPAS status/type filter differs for {kind}/{page}')
    return items, total, pages


def point_url(kind, page):
    return LOI_API + '?' + urlencode({'statuses': 'active', 'types': kind, 'page-size': 100, 'page': page})


def fetch_type(kind):
    result = []
    total = None
    for page in range(1, 9):
        path, receipt = acquire(point_url(kind, page), 2_000_000, CACHE)
        _, total, pages = inspect_page(read(path), kind, page, total)
        result.append(receipt)
        if page == pages:
            break
    return result


def fetch():
    metadata = {name: acquire(url, 3_000_000, CACHE)[1] for name, url in EVIDENCE.items()}
    with ThreadPoolExecutor(max_workers=3) as pool:
        points = dict(zip(TYPE_ROLES, pool.map(fetch_type, TYPE_ROLES), strict=True))
        units = {unit: pool.submit(acquire, f'{SERVICE_MAP}{unit}/', 500_000, CACHE)
                 for unit in ESPOO_START_ADDRESSES}
        trail_units = {unit: task.result()[1] for unit, task in units.items()}
    return store(CACHE, 'acquisition', {'schema_version': 1, 'evidence': metadata, 'point_pages': points,
                                        'espoo_trail_units': trail_units})


def from_receipt(receipt, url):
    if receipt['request'] != {'method': 'GET', 'url': url} or receipt['status'] != 200:
        raise ValueError('Unexpected source request or status')
    path = (ROOT / receipt['cache_file']).resolve()
    if not path.is_relative_to(CACHE / 'raw'):
        raise ValueError('Nature source receipt path escapes its source cache')
    return checked(path, receipt)


def localized(value):
    return {'se' if lang == 'sv' else lang: text.strip() for lang, text in value.items()
            if lang in ('fi', 'se', 'sv', 'en') and isinstance(text, str) and text.strip()}


def access_text(copy):
    if RESTRICTED.search(copy):
        return 'restricted_text'
    if PUBLIC.search(copy):
        return 'public_text'
    return 'unreported'


def identify_role(kind, names, descriptions):
    if kind != 'information-board':
        return TYPE_ROLES[kind]
    if any(TRAIL.search(label) and START_LABEL.search(label) for label in names.values()):
        return TYPE_ROLES[kind]
    if TRAIL.search(' '.join([*names.values(), *descriptions.values()])) and any(
        START_TEXT.search(text) for text in descriptions.values()
    ):
        return TYPE_ROLES[kind]
    return None


def point_coordinates(geometry):
    if geometry is None or geometry.get('type') != 'Point':
        return None
    coords = geometry['coordinates']
    if (len(coords) != 2 or not all(type(v) in (float, int) and math.isfinite(v) for v in coords)
            or not (18 <= coords[0] <= 33 and 59 <= coords[1] <= 71.5)):
        return None
    return coords


def location(row):
    features = row['geometries']['features']
    return point_coordinates(features[0]['geometry']) if len(features) == 1 else None


def address_key(value):
    return ' '.join(value.lower().replace('–', '-').split())


def matched_espoo_rows(entries, description_path, description_sha, boundary):
    if set(entries) != set(ESPOO_START_ADDRESSES):
        raise ValueError('Espoo pilot unit IDs differ from the pinned review scope')
    html = description_path.read_text(encoding='utf-8')
    summaries, points = {}, []
    for unit, receipt in entries.items():
        map_url = f'https://palvelukartta.hel.fi/en/unit/{unit}'
        address = ESPOO_START_ADDRESSES[unit]
        anchor = html.find(map_url)
        before_anchor = html[max(0, anchor - 2200):anchor].rsplit('Starting point:', 1)
        if anchor == -1 or len(before_anchor) != 2 or address_key(address) not in address_key(before_anchor[1]):
            raise ValueError(f'Town publication does not confirm the selected start address for {unit}')
        url = f'{SERVICE_MAP}{unit}/'
        item = read(from_receipt(receipt, url))
        if item['id'] != int(unit) or item['municipality'] != 'espoo' or 584 not in item['service_nodes']:
            raise ValueError('Service unit is outside the reviewed trail and municipal scope')
        coords = point_coordinates(item['location'])
        unit_address = item['street_address'].get('fi', '')
        entry = {'documented_start_address': address, 'service_map_address': unit_address,
                 'separate_entrance_locations': len(item.get('entrances', []))}
        summaries[unit] = entry
        if address_key(address) != address_key(unit_address) or coords is None:
            entry['outcome'] = 'address_mismatch_or_unsupported_point'
            continue
        if not boundary.contains(Point(PROJECT.transform(*coords))):
            raise ValueError('Service Map point does not match the official municipality')
        entry['outcome'] = 'address_matched_start_area'
        points.append({
            'source_id': f'service-map:{unit}', 'source_url': url, 'source_type': 'servicemap-unit',
            'source_category': 'nature-trail:584', 'source_status': 'listed_by_authority',
            'source_event_date': item.get('last_modified_time'), 'page_sha256': receipt['sha256'],
            'name': localized(item['name']), 'coordinates': coords, 'city': 'espoo', 'municipality_code': '049',
            'role': 'published_trail_start_area', 'public_access': 'official_visitor_route',
            'physical_foot_access': 'unverified', 'route_distance_min': None,
            'fee_status': 'unreported', 'winter_status': 'unreported',
            'position_quality': 'service map unit point at the city-published start address; entrance location unverified',
            'approach_context': 'island_with_seasonal_boat_service' if unit == '57427' else 'land_route_unverified',
            'start_address': address, 'start_source_url': EVIDENCE['espoo_trail_descriptions'],
            'start_source_sha256': description_sha,
        })
    return summaries, points


def espoo_summary(path):
    ns = {'wfs': 'http://www.opengis.net/wfs', 'gml': 'http://www.opengis.net/gml',
          'gis': 'http://www.tekla.com/schemas/GIS'}
    root = ElementTree.parse(path).getroot()
    if root.tag != '{http://www.opengis.net/wfs}FeatureCollection':
        raise ValueError('Espoo point response did not contain the requested WFS data')
    records = root.findall('.//gis:Kotikalliot_pisteet', ns)
    if not 0 < len(records) <= 400:
        raise ValueError('Unexpected Espoo sample size')
    publication, classes = Counter(), Counter()
    possible_starts = 0
    for record in records:
        name = record.findtext('gis:Nimi', default='', namespaces=ns)
        description = record.findtext('gis:Kuvaus', default='', namespaces=ns)
        publication[record.findtext('gis:Retkikartassa_julkaistava', default='unreported', namespaces=ns)] += 1
        classes[record.findtext('gis:Luontokohdeluokka', default='unreported', namespaces=ns)] += 1
        possible_starts += identify_role('information-board', {'fi': name}, {'fi': description}) is not None
    return {'features_checked': len(records), 'may_be_truncated': len(records) == 400,
            'source_classes': dict(classes), 'retkikartta_publication_label': dict(publication),
            'possible_textual_trail_starts': possible_starts, 'included': 0,
            'study_status': 'site/feature contexts; no formal trail-start and active public-access fields in the layer schema'}


def build(acquisition_path):
    acquisition = read(acquisition_path)
    if set(acquisition['point_pages']) != set(TYPE_ROLES) or set(acquisition['evidence']) != set(EVIDENCE):
        raise ValueError('Acquisition scope differs from study scope')
    metadata = {key: from_receipt(acquisition['evidence'][key], url) for key, url in EVIDENCE.items()}
    schema = read(metadata['lipas_schema'])
    if '/v2/lois' not in schema['paths']:
        raise ValueError('LIPAS schema no longer lists the LOI endpoint')
    geometries, boundary_receipt = load_boundaries()
    cohort = selected_cities(['all'])
    bounds = [geometries[city['kunta']] for city in cohort]
    index = STRtree(bounds)
    scope = {city['slug']: {'municipality_code': city['kunta'], 'tier': city['tier'],
                            'rows': 0, 'by_role': {}, 'by_public_access': {}} for city in cohort}
    sources = {}
    results, seen = [], set()
    for kind, receipts in acquisition['point_pages'].items():
        total = None
        reasons = Counter()
        for page, receipt in enumerate(receipts, 1):
            items, total, expected_pages = inspect_page(read(from_receipt(receipt, point_url(kind, page))), kind, page, total)
            for item in items:
                identity = item['id']
                parsed_id = UUID(identity)
                if identity in seen or parsed_id.version != 4 or str(parsed_id) != identity:
                    raise ValueError('Duplicate or unsupported LIPAS source identity')
                seen.add(identity)
                coords = location(item)
                if coords is None:
                    reasons['ambiguous_or_missing_source_point'] += 1
                    continue
                point = Point(PROJECT.transform(*coords))
                matches = index.query(point, predicate='within')
                if len(matches) != 1:
                    reasons['outside_cohort_or_boundary_ambiguous'] += 1
                    continue
                city = cohort[int(matches[0])]
                names, description = localized(item.get('name', {})), localized(item.get('description', {}))
                role = identify_role(kind, names, description)
                if role is None:
                    reasons['board_without_described_trail_start'] += 1
                    continue
                text = ' '.join([*names.values(), *description.values()])
                results.append({
                    'source_id': identity, 'source_url': f'{LOI_API}/{identity}', 'source_type': kind,
                    'source_category': item['loi-category'], 'source_status': item['status'],
                    'source_event_date': item.get('event-date'), 'page_sha256': receipt['sha256'],
                    'name': names, 'description': description, 'coordinates': coords, 'role': role,
                    'public_access': access_text(text), 'physical_foot_access': 'unverified', 'route_distance_min': None,
                    'fee_status': 'fee_reported' if FEE.search(text) else 'unreported',
                    'winter_status': 'no_winter_maintenance_reported' if WINTER.search(text) else 'unreported',
                    'municipality_code': city['kunta'], 'city': city['slug'],
                })
                reasons['retained_study_point'] += 1
        if total is None or len(receipts) != expected_pages or sum(reasons.values()) != total:
            raise ValueError(f'Incomplete source evidence for {kind}')
        sources[kind] = {'source_active_records': total, 'page_count': len(receipts), 'outcomes': dict(reasons)}
    espoo_units, espoo_points = matched_espoo_rows(
        acquisition['espoo_trail_units'], metadata['espoo_trail_descriptions'],
        acquisition['evidence']['espoo_trail_descriptions']['sha256'], geometries['049'],
    )
    results.extend(espoo_points)
    for point in results:
        stats = scope[point['city']]
        stats['rows'] += 1
        for key, label in (('by_role', point['role']), ('by_public_access', point['public_access'])):
            stats[key][label] = stats[key].get(label, 0) + 1
    return {
        'schema_version': 1, 'contract': 'nature-access-point-study-v1', 'publication_state': 'local_study',
        'attribution': [
            {'name': 'Jyväskylän yliopisto, Lipas-tietokanta', 'terms_url': TERMS, 'license': 'CC BY 4.0',
             'license_url': 'https://creativecommons.org/licenses/by/4.0/'},
            {'name': 'Helsingin kaupunginkanslia, Pääkaupunkiseudun Palvelukartta; Espoon kaupunki',
             'terms_url': SERVICE_TERMS, 'license': 'CC BY 4.0', 'license_url': 'https://creativecommons.org/licenses/by/4.0/'},
        ],
        'source_acquisition': {'path': acquisition_path.relative_to(ROOT).as_posix(), 'sha256': sha(acquisition_path),
                               'bytes': acquisition_path.stat().st_size},
        'boundary_source': boundary_receipt, 'parser_sha256': sha(Path(__file__)),
        'interpretation': {
            'public_access_basis': 'explicit source text or city visitor-route publication',
            'status_means_catalogue_listed_or_active': True,
            'physical_foot_access_validated': False, 'route_measurements_available': False,
            'location_coverage_means_source_points_inside_frozen_municipal_boundaries': True,
            'watercraft_roles_are_water_side_locations': True
        },
        'point_sources': sources, 'espoo_service_map_start_address_review': espoo_units,
        'cities': scope, 'points': sorted(results, key=lambda row: row['source_id']),
        'alternative_sources': {
            'espoo_kotikalliot': espoo_summary(metadata['espoo_point_features']),
            'metsahallitus_retkikartta': {'included': 0, 'study_status': 'open mapping service and attribution verified; native data directed to data request and terms'},
            'luontoon': {'included': 0, 'study_status': 'public terms reviewed; no separate licensed anonymous structured native endpoint confirmed'},
        },
    }


def validate(path):
    data = read(path)
    pin = data['source_acquisition']
    source = checked(ROOT / pin['path'], pin)
    actual = build(source)
    if actual != data or path.read_bytes() != serialize(actual):
        raise ValueError('Study output changed or differs from checked inputs')
    return {'path': path.relative_to(ROOT).as_posix(), 'points': len(data['points']),
            'covered_cities': sum(city['rows'] > 0 for city in data['cities'].values()),
            'covered_enriched_cities': sum(city['rows'] > 0 and city['tier'] == 'enriched' for city in data['cities'].values()),
            'bytes': path.stat().st_size, 'sha256': sha(path)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command', choices=('fetch', 'build', 'validate'))
    parser.add_argument('--acquisition', type=Path)
    parser.add_argument('--catalogue', type=Path)
    parser.add_argument('--offline', action='store_true')
    args = parser.parse_args()
    if args.offline:
        def no_network(*_args, **_kwargs):
            raise RuntimeError('Network disabled for offline nature build')
        socket.socket.connect = socket.create_connection = no_network
    if args.command == 'fetch':
        print(fetch())
    elif args.command == 'build':
        if args.acquisition is None:
            parser.error('build requires --acquisition')
        print(store(OUT, 'catalogue', build(args.acquisition.resolve())))
    else:
        if args.catalogue is None:
            parser.error('validate requires --catalogue')
        print(json.dumps(validate(args.catalogue.resolve()), ensure_ascii=False))


if __name__ == '__main__':
    main()
