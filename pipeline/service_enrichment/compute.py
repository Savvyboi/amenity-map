"""Directed walking to pinned service records from frozen core origins."""
from __future__ import annotations

from collections import Counter, defaultdict
from contextlib import closing
from heapq import heappop, heappush
import sqlite3

from shapely import Point
from shapely.geometry import shape
from shapely.ops import transform, unary_union

from pipeline.land import regional_land
from pipeline.livability_core.sources import ROOT, checked, read, sha
from pipeline.osm_geo import GEOGRAPHIC, PROJECT, Geometry, places_from_osm, walking_graph
from pipeline.pbf_index import read_region
from pipeline.walking import connect_places

FIELDS = {
    'registered_comprehensive_school_walk_s': ('comprehensive_school', {
        'fi': 'Kävely rekisteröidyn peruskoulun sijaintiin',
        'sv': 'Gång till en registrerad grundskolas plats',
        'en': 'Walk to a registered comprehensive school location',
    }),
    'official_daycare_walk_s': ('daycare', {
        'fi': 'Kävely virallisessa aineistossa olevaan päiväkotiin',
        'sv': 'Gång till ett daghem i det officiella underlaget',
        'en': 'Walk to a daycare location in the official source',
    }),
    'official_health_station_walk_s': ('primary_care', {
        'fi': 'Kävely virallisessa aineistossa olevalle terveysasemalle',
        'sv': 'Gång till en hälsostation i det officiella underlaget',
        'en': 'Walk to a health station in the official source',
    }),
    'official_civic_service_point_walk_s': ('civic_counter', {
        'fi': 'Kävely virallisessa aineistossa olevaan asiointipisteeseen',
        'sv': 'Gång till ett serviceställe i det officiella underlaget',
        'en': 'Walk to a civic service point in the official source',
    }),
    'official_public_library_walk_s': ('public_library', {
        'fi': 'Kävely virallisessa aineistossa olevaan yleiseen kirjastoon',
        'sv': 'Gång till ett allmänt bibliotek i det officiella underlaget',
        'en': 'Walk to a public library in the official source',
    }),
}
STATUSES = {
    'observed': 'Mapped directed route and inferred connector within the 15 minute cutoff.',
    'censored': 'No connected source record within 15 minutes. Record omissions and route gaps are possible.',
    'no_origin': 'No representative walking node in the frozen core fragment.',
    'outside_source_domain': 'The selected source has no municipality coverage for this observation type.',
}
RESOLUTIONS = ('h3_r8', 'h3_r9')


def source_domains(config, codes):
    metro = sorted(config['metro_city_codes'])
    return {'comprehensive_school': sorted(codes), 'daycare': sorted([*metro, config['tampere_code']]),
            'primary_care': metro, 'civic_counter': metro, 'public_library': metro}


def check_core(config):
    path = ROOT / config['core_manifest']
    if sha(path) != config['core_manifest_sha256']:
        raise ValueError('Unexpected frozen core manifest')
    manifest = read(path)
    if manifest['contract'] != 'livability-core-v1':
        raise ValueError('Unexpected frozen core contract')
    return path, manifest


def original_ids(city):
    path = ROOT / 'public/data/livability' / f'{city}_meta.json'
    result = {resolution: set() for resolution in RESOLUTIONS}
    for artifact in read(path)['artifacts']:
        rows = read(checked(path.parent / artifact['url'], artifact))['features']
        for row in rows:
            identities = result[row['spatial_resolution']]
            if row['id'] in identities:
                raise ValueError('Duplicate original backbone identity')
            identities.add(row['id'])
    if not all(result.values()):
        raise ValueError('Missing native H3 resolution')
    return result


def core_city(path, manifest, city):
    ids = original_ids(city)
    features = {}
    for ref in manifest['artifacts']:
        if ref['city'] != city:
            continue
        shard = read(checked(path.parent / ref['url'], ref))
        for row in shard['features']:
            if row['id'] in features:
                raise ValueError('Duplicate frozen core row')
            if row['id'] not in ids[row['spatial_resolution']]:
                raise ValueError('Frozen core row is outside original backbone')
            features[row['id']] = row
    if set(features) != set.union(*ids.values()):
        raise ValueError(f'Frozen core omitted original backbone IDs for {city}')
    return features


def closest_labels(reverse, places, cutoff_s):
    """Find each graph node's closest category location, with stable ties."""
    queue = []
    for place in places:
        for node, seconds in place['entrances']:
            if node in reverse and seconds <= cutoff_s:
                heappush(queue, (seconds, place['id'], node))
    result = {}
    while queue:
        seconds, identity, node = heappop(queue)
        if node in result:
            continue
        result[node] = seconds, identity
        for previous, cost in reverse[node]:
            if previous not in result and seconds + cost <= cutoff_s:
                heappush(queue, (seconds + cost, identity, previous))
    return result


def compute_rows(features, distances, domains, code):
    rows = {resolution: [] for resolution in RESOLUTIONS}
    coverage = {resolution: {field: Counter() for field in FIELDS} for resolution in RESOLUTIONS}
    for identity, feature in sorted(features.items()):
        origin = feature['evidence']['network_origin_node']
        resolution = feature['spatial_resolution']
        raw, evidence = {}, {'network_origin_node': origin}
        for field, (category, _) in FIELDS.items():
            observed = distances.get(category, {}).get(origin)
            if code not in domains[category]:
                value, facility, status = None, None, 'outside_source_domain'
            elif origin is None:
                value, facility, status = None, None, 'no_origin'
            elif observed is None:
                value, facility, status = None, None, 'censored'
            else:
                seconds, facility = observed
                value, status = round(seconds, 2), 'observed'
            raw[field] = value
            evidence[field] = {'status': status, 'facility_id': facility}
            coverage[resolution][field][status] += 1
        rows[resolution].append({'id': identity, 'municipality_code': code,
                                 'spatial_resolution': resolution, 'raw': raw, 'evidence': evidence})
    return rows, coverage


def make_service_network(features, config):
    footprint = unary_union([transform(PROJECT.transform, shape(f['geometry']))
                             for f in features.values() if f['spatial_resolution'] == 'h3_r8'])
    domain = footprint.buffer(config['halo_m'])
    index = (ROOT / config['osm_index']).as_posix()
    with closing(sqlite3.connect(f'file:{index}?mode=ro', uri=True)) as database:
        raw = read_region(database, transform(GEOGRAPHIC.transform, domain))
    geo = Geometry(raw)
    graph, reverse, _, graph_meta = walking_graph(geo, speed=config['walking_speed_m_min'])
    if not graph:
        raise ValueError('No usable pedestrian graph')
    land, land_meta = regional_land(ROOT / config['land_index'], domain, geo)
    for f in features.values():
        origin = f['evidence']['network_origin_node']
        if origin is None:
            continue
        frozen = f['evidence']['network_origin_xy']
        if origin not in graph or [round(v, 2) for v in geo.xy[origin]] != frozen:
            raise ValueError(f"Core network origin changed for {f['id']}")
    return domain, geo, graph, reverse, land, {'walking_graph': graph_meta, 'land': land_meta}


def compute_city(features, facility_rows, domains, code, config):
    domain, geo, graph, reverse, land, network = make_service_network(features, config)
    groups = defaultdict(list)
    places = []
    for facility in facility_rows:
        selected = [c for c in facility['categories'] if code in domains[c]]
        point = Point(facility['xy'])
        if selected and domain.covers(point):
            places.append({'id': facility['id'], 'geometry': point, 'tags': {}, 'categories': selected})
    connected, connector_stats = connect_places(places, graph, geo.xy, land,
        max_m=config['connector_max_m'], speed=config['walking_speed_m_min'])
    for place in connected:
        for category in place['categories']:
            groups[category].append(place)
    cutoff_s = config['walk_cutoff_m'] / config['walking_speed_m_min'] * 60
    distances = {category: closest_labels(reverse, places, cutoff_s) for category, places in groups.items()}
    rows, coverage = compute_rows(features, distances, domains, code)
    return rows, coverage, {
        'network': network, 'connectors': connector_stats,
        'located_in_halo': dict(Counter(category for place in places for category in place['categories'])),
        'connected': {category: len(matches) for category, matches in groups.items()},
        'used_facilities': sorted({row['evidence'][field]['facility_id'] for batch in rows.values()
                                  for row in batch for field in FIELDS
                                  if row['evidence'][field]['facility_id'] is not None}),
    }
