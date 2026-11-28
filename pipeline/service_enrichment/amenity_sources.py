"""Prepare source evidence for a future audited 250 m Amenity Access build."""
from __future__ import annotations

from collections import Counter, defaultdict
from contextlib import closing
from pathlib import Path
import sqlite3

from shapely import Point, STRtree, box
from shapely.geometry import mapping, shape
from shapely.ops import transform

from pipeline.livability_core.sources import CACHE as CORE_CACHE
from pipeline.livability_core.sources import ROOT, checked, lipas_load, read, retained_sources, sha, write
from pipeline.osm_geo import GEOGRAPHIC, PROJECT, Geometry, places_from_osm
from pipeline.pbf_index import read_region
from .population_audit import ARTIFACTS, PARENT_BOUNDS
from .release import CONFIG, NETWORK_CONFIG, fingerprint, planned
from .sources import facilities, load_sources

AMENITY_CATEGORY = {'primary_care': 'health', 'civic_counter': 'errands', 'public_library': 'community'}
LIPAS_TYPE_CODEBOOK = '29808ba308b901359aaffc0dbb7fe96db20295243540e8f84457efd110c59ea3'
LIPAS_LOCAL_RECREATION = {
    1130: 'Street workout park', 1140: 'Parkour area', 1150: 'Skateboarding/roller-blading rink',
    1180: 'Disc golf course', 1210: 'Athletics training area', 1310: 'Basketball court',
    1320: 'Volleyball court', 1330: 'Beach volleyball court', 1340: 'Ball field', 1395: 'Table tennis area',
}


def source_place(identity, name, category, point, municipality, provenance, tags):
    return {'id': identity, 'name': name, 'names': {'fi': name}, 'categories': [category],
            'geometry': mapping(point), 'tags': tags, 'source_refs': [identity],
            'municipality_code': municipality, 'source_evidence': provenance,
            'eligible': False}


def metro_candidates(rows):
    result = []
    category_tags = {'health': {'amenity': 'clinic', 'healthcare:speciality': 'general'},
                    'errands': {}, 'community': {'amenity': 'library', 'library:type': 'public'}}
    for official in rows:
        if official['source_id'] != 'metro_services':
            continue
        for source_category in official['categories']:
            category = AMENITY_CATEGORY.get(source_category)
            if category is not None:
                result.append(source_place(official['id'], official['label'], category,
                    Point(official['xy']), official['municipality_code'],
                    {key: official[key] for key in ('source_id', 'source_item_id', 'address', 'evidence_url', 'point_role')},
                    category_tags[category]))
    return result


def lipas_candidates(cities):
    directory = CORE_CACHE / 'raw'
    codebook = read(directory / f'{LIPAS_TYPE_CODEBOOK}.receipt.json')
    categories = {record['type-code']: record for record in read(
        checked(directory / f'{LIPAS_TYPE_CODEBOOK}.body', codebook))}
    for code, english in LIPAS_LOCAL_RECREATION.items():
        row = categories[code]
        if (row['name']['en'].strip() != english or row['geometry-type'] != 'Point'
                or not any(prop['key'] == 'free-use?' for prop in row['props'])):
            raise ValueError(f'LIPAS type meaning changed: {code}')
    result, sources, exclusions = [], {}, Counter()
    for city in cities:
        items, sources[city['slug']] = lipas_load(city)
        for item in items:
            code = item['type']['type-code']
            if code not in LIPAS_LOCAL_RECREATION:
                continue
            if item.get('properties', {}).get('free-use?') is not True:
                exclusions['free_use_not_explicit'] += 1
                continue
            if item.get('owner') != 'city':
                exclusions['municipality_not_owner'] += 1
                continue
            features = item['location'].get('geometries', {}).get('features', [])
            if len(features) != 1 or not features[0].get('geometry') or features[0]['geometry']['type'] != 'Point':
                exclusions['no_single_point'] += 1
                continue
            coordinates = features[0]['geometry']['coordinates'][:2]
            if len(coordinates) != 2 or not (19 <= coordinates[0] <= 32 and 59 <= coordinates[1] <= 71):
                exclusions['invalid_coordinates'] += 1
                continue
            identity = item['lipas-id']
            result.append(source_place(f'lipas:{identity}', item['name'], 'recreation',
                Point(PROJECT.transform(*coordinates)), city['kunta'],
                {'source_id': 'lipas', 'source_item_id': str(identity), 'type_code': code,
                 'point_role': 'active_site_point', 'source_event_date': item['event-date'],
                 'recorded_public_use_without_booking_or_fee': True,
                 'evidence_url': f'https://www.lipas.fi/liikuntapaikat/{identity}'}, {}))
    return result, {'codebook': codebook, 'selected_categories': LIPAS_LOCAL_RECREATION, 'coverage': sources,
                    'eligibility_exclusions': dict(exclusions)}


def library_snapshot():
    directory = ROOT / 'data/raw/libraries/public-branches'
    source = read(directory / 'snapshot.json')
    for file, expected in source['source']['files'].items():
        if sha(directory / file) != expected:
            raise ValueError('Pinned Kirjastot.fi page changed')
    if source['source']['state'] != 'complete' or fingerprint(source['records']) != source['source']['eligible_records_sha256']:
        raise ValueError('Pinned national library eligibility changed')
    return source


def candidate_matches(candidates, references, distance_m):
    reference_shapes = [point for _, point in references]
    tree = STRtree(reference_shapes)
    result = {}
    for row in candidates:
        point = shape(row['geometry'])
        matches = tree.query(point, predicate='dwithin', distance=distance_m)
        result[row['id']] = sorted(
            [{'reference_id': references[i][0], 'distance_m': round(reference_shapes[i].distance(point), 2)}
             for i in map(int, matches)],
            key=lambda entry: (entry['distance_m'], entry['reference_id']))
    return result


def reference_matches(candidates, network_config):
    library = library_snapshot()
    directory = [row for row in library['records'] if row['municipality_code'] in ('049', '091', '092', '235')]
    references = [(row['id'], Point(PROJECT.transform(*row['coordinates']))) for row in directory]
    community = [row for row in candidates if row['categories'] == ['community']]
    primary_care = [row for row in candidates if row['categories'] == ['health']]
    index = (ROOT / network_config['osm_index']).as_posix()
    with closing(sqlite3.connect(f'file:{index}?mode=ro', uri=True)) as conn:
        geographic = transform(GEOGRAPHIC.transform, box(*PARENT_BOUNDS))
        raw = read_region(conn, geographic)
    osm_places = places_from_osm(Geometry(raw))
    osm_health = [(row['id'], row['geometry']) for row in osm_places
                  if 'health' in row['categories'] and row['tags'].get('amenity') in ('doctors', 'clinic')]
    return {'kirjastot': library['source'], 'community_near_eligible_national_library_reference': candidate_matches(
                community, references, 75),
            'health_near_existing_osm_primary_care_proxy': candidate_matches(primary_care, osm_health, 60)}


def amenity_audit():
    config, network_config = read(CONFIG), read(NETWORK_CONFIG)
    names = [key for key in _source_names(config) if key not in ('metro-entrances', 'hsy-population', 'hsy-meta')]
    sources = load_sources(config, names=names)
    rows, eligibility = facilities(sources, config)
    metro = metro_candidates(rows)
    lipas, lipas_source = lipas_candidates(planned(config, ['all']))
    osm = retained_sources(network_config)['osm']
    matches = reference_matches(metro, network_config)
    candidates = sorted(metro + lipas, key=lambda row: (row['id'], row['categories']))
    counts = defaultdict(Counter)
    for row in candidates:
        counts[row['municipality_code']].update(row['categories'])
    receipt = {
        'schema_version': 1, 'kind': 'amenity_access_official_source_candidates',
        'publication_state': 'study_only', 'method_sha256': sha(Path(__file__)),
        'analysis_crs': 'EPSG:3067', 'score_eligibility': False,
        'categories': sorted({c for row in candidates for c in row['categories']}),
        'municipality_counts': {code: dict(values) for code, values in sorted(counts.items())},
        'source_pins': {'metro': {key: data[1] for key, data in sources.items() if key.startswith('metro-')},
                        'lipas': lipas_source, 'osm': osm, 'kirjastot': matches.pop('kirjastot')},
        'metro_taxonomy_eligibility': eligibility['metro_services'],
        'candidate_co_locations': matches,
        'limitations': [
            'The six-category provisional 100-municipality edition remains the baseline.',
            'Proximity only screens potential duplicate places. Individual name/address/entrance review determines true matches.',
            'Nearby civic records may describe different services at the same building. A shared entrance requires site-level consolidation before scoring.',
            'LIPAS records use active municipal point sites in reviewed types and explicit free-use=true. Seasonal access, gates and usable entrances require review.',
            'School and daycare locations are separate Livability dimensions and do not qualify by themselves in the six-category Amenity Access taxonomy.',
        ],
        'places': candidates,
    }
    path = ARTIFACTS / f'amenity-official-source-candidates-{fingerprint(receipt)[:20]}.json'
    if not path.exists():
        write(path, receipt)
    elif fingerprint(read(path)) != fingerprint(receipt):
        raise ValueError('Amenity candidate receipt changed')
    return path


def _source_names(config):
    from .sources import endpoints
    return dict(endpoints(config))
