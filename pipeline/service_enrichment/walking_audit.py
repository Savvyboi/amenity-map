"""Compare selected retained OSM walking paths with official Digiroad geometry."""
from __future__ import annotations

from collections import Counter, defaultdict
from contextlib import closing
import hashlib
from heapq import heappop, heappush
from pathlib import Path
import sqlite3
from urllib.parse import urlencode

from scipy.spatial import cKDTree
from shapely import LineString, Point, box, force_2d, line_merge, union_all
from shapely.geometry import shape
from shapely.ops import transform

from pipeline.livability_core.sources import ROOT, checked, fetch, read, retained_sources, sha, write
from pipeline.osm_geo import GEOGRAPHIC, PROJECT, Geometry, walking_graph
from pipeline.pbf_index import read_region
from .population_audit import ARTIFACTS
from .release import CONFIG, NETWORK_CONFIG, fingerprint
from .sources import CACHE, endpoints, facilities, geojson, load_sources

DIGIROAD = 'https://avoinapi.vaylapilvi.fi/vaylatiedot/digiroad/ows'
AREA = (385000, 6668000, 390500, 6676000)
CASES = {
    'Isoisänsilta': {'type': 'bridge', 'grade': 1, 'url':
        'https://www.hel.fi/en/culture-and-leisure/outdoor-activities-parks-and-nature-destinations/outdoor-recreation-areas/mustikkamaa'},
    'Kaisantunneli': {'type': 'rail_underpass', 'grade': None, 'url':
        'https://www.hel.fi/en/urban-environment-and-traffic/cycling/construction-of-cycle-paths'},
    'Baana': {'type': 'dedicated_path', 'grade': None, 'url':
        'https://www.hel.fi/en/urban-environment-and-traffic/cycling/construction-of-cycle-paths'},
}
FERRY_LINK = '6d4cef37-2f94-46af-a293-5d2e71027e78:2'
FERRY_GUIDE = 'https://www.suomenlinna.fi/en/visitor/how-to-get-there/'
DIGIROAD_INFO = 'https://www.fintraffic.fi/fi/digitaalisetpalvelut-16'


def digiroad_url():
    return DIGIROAD + '?' + urlencode({
        'service': 'WFS', 'version': '2.0.0', 'request': 'GetFeature',
        'typeNames': 'digiroad:dr_tielinkki_tielinkin_tyyppi', 'outputFormat': 'application/json',
        'srsName': 'EPSG:3067', 'bbox': ','.join(map(str, AREA)) + ',EPSG:3067',
    })


def digiroad_source(acquire):
    url = digiroad_url()
    if acquire:
        path, receipt = fetch(url, CACHE)
    else:
        identity = hashlib.sha256(url.encode()).hexdigest()
        receipt = read(CACHE / 'raw' / f'{identity}.receipt.json')
        if receipt['request']['url'] != url:
            raise ValueError('Independent Digiroad receipt URL changed')
        path = checked(ROOT / receipt['cache_file'], receipt)
    return geojson(path, 3067), receipt


def route(graph, start, end, max_seconds):
    """Independent forward Dijkstra with a retrievable route, bounded by cost."""
    queue, labels, previous = [(0, start)], {start: 0}, {}
    while queue:
        elapsed, node = heappop(queue)
        if elapsed != labels[node]:
            continue
        if node == end:
            path = [end]
            while path[-1] != start:
                path.append(previous[path[-1]])
            return elapsed, list(reversed(path))
        for other, cost in graph[node]:
            updated = elapsed + cost
            if updated <= max_seconds and updated < labels.get(other, float('inf')):
                labels[other], previous[other] = updated, node
                heappush(queue, (updated, other))
    return None, []


def compare_reference(reference, graph, geo, node_ids, tree, speed, *, ferry):
    endpoints_xy = [reference.coords[0], reference.coords[-1]]
    offsets, matches = tree.query(endpoints_xy)
    nodes = [node_ids[int(index)] for index in matches]
    stats = {'reference_geometry_m': round(reference.length, 2),
             'reference_endpoints_epsg3067': [[round(v, 2) for v in point] for point in endpoints_xy],
             'nearest_graph_nodes': nodes, 'nearest_graph_node_offsets_m': [round(float(v), 2) for v in offsets],
             'directions': {}}
    if max(offsets) > (50 if ferry else 25) or len(set(nodes)) != 2:
        stats['assessment'] = 'unresolved_endpoint_alignment'
        return stats
    corridor = reference.buffer(15)
    for order, label in ((nodes, 'first_to_last'), (nodes[::-1], 'last_to_first')):
        seconds, path = route(graph, *order, max_seconds=3600 if ferry else 900)
        distance = seconds * speed / 60 if seconds is not None else None
        line = LineString([geo.xy[node] for node in path]) if len(path) >= 2 else None
        overlap = line.intersection(corridor).length / line.length if line and line.length else None
        supported = (seconds is not None and overlap is not None and overlap >= .8
                     and .70 * reference.length <= distance <= 1.25 * reference.length)
        stats['directions'][label] = {
            'directed_route_seconds': round(seconds, 3) if seconds is not None else None,
            'directed_route_m': round(distance, 2) if distance is not None else None,
            'route_length_fraction_within_15m_of_reference': round(overlap, 4) if overlap is not None else None,
            'assessment': ('no_foot_route_within_3600_seconds' if seconds is None else 'unexpected_route_needs_review') if ferry
                else 'reference_corroborated' if supported else 'reference_difference_needs_review',
        }
    return stats


def entrance_offsets(rows, entrance_path):
    main = defaultdict(list)
    for entry in read(entrance_path):
        # This official endpoint uses Y/N strings; supplied boolean records are
        # also explicit. Missing/other values never imply a main entrance.
        if entry.get('is_main_entrance') is not True and entry.get('is_main_entrance') != 'Y':
            continue
        try:
            lon, lat = float(entry['longitude']), float(entry['latitude'])
        except (KeyError, TypeError, ValueError):
            continue
        if 19 <= lon <= 32 and 59 <= lat <= 71:
            main[entry['unit_id']].append((entry['id'], Point(PROJECT.transform(lon, lat))))
    found = {}
    counts = defaultdict(Counter)
    for row in rows:
        if row['source_id'] != 'metro_services':
            continue
        key = int(row['source_item_id'])
        offsets = sorted((Point(row['xy']).distance(point), identity) for identity, point in main.get(key, []))
        state = ('no_reported_main_entrance' if not offsets else 'over_30m' if offsets[0][0] > 30
                 else 'over_10_to_30m' if offsets[0][0] > 10 else 'within_10m')
        for category in row['categories']:
            counts[category][state] += 1
        if offsets:
            found[row['id']] = {'offset_m': round(offsets[0][0], 2), 'main_entrance_id': offsets[0][1],
                                'municipality_code': row['municipality_code']}
    return {key: dict(categories) for key, categories in counts.items()}, found


def audit(*, acquire=False):
    source, digiroad_pin = digiroad_source(acquire)
    network_config = read(NETWORK_CONFIG)
    network = retained_sources(network_config)['osm']
    source_domain = transform(GEOGRAPHIC.transform, box(*AREA).buffer(1600))
    path = (ROOT / network_config['osm_index']).as_posix()
    with closing(sqlite3.connect(f'file:{path}?mode=ro', uri=True)) as connection:
        raw = read_region(connection, source_domain)
    geo = Geometry(raw)
    speed = network_config['walking_speed_m_min']
    graph, _, _, graph_meta = walking_graph(geo, speed=speed)
    node_ids = sorted(graph)
    tree = cKDTree([geo.xy[node] for node in node_ids])
    cases = {}
    for name, specification in CASES.items():
        rows = [r for r in source if r['properties']['tienimi_su'] == name
                and r['properties']['linkkityyp'] in (8, 9) and r['properties']['link_tila'] == 3
                and (specification['grade'] is None or r['properties']['silta_alik'] == specification['grade'])]
        if not rows:
            raise ValueError(f'Expected official independent path geometry: {name}')
        merged = line_merge(union_all([force_2d(shape(r['geometry'])) for r in rows]))
        components = [merged] if merged.geom_type == 'LineString' else list(merged.geoms)
        line = max(components, key=lambda x: x.length)
        cases[name] = {**specification, 'independent_geometry_id': [r['properties']['link_id'] for r in rows],
                       'continuous_component_count': len(components),
                       **compare_reference(line, graph, geo, node_ids, tree, speed, ferry=False)}
    ferry = next(r for r in source if r['properties']['link_id'] == FERRY_LINK)
    if ferry['properties']['linkkityyp'] != 21 or ferry['properties']['link_tila'] != 3:
        raise ValueError('Official ferry route class changed')
    cases['Suomenlinna ferry corridor'] = {
        'type': 'water_barrier', 'url': FERRY_GUIDE, 'independent_geometry_id': FERRY_LINK,
        **compare_reference(force_2d(shape(ferry['geometry'])), graph, geo, node_ids, tree, speed, ferry=True),
    }
    config = read(CONFIG)
    names = [name for name, _ in endpoints(config) if not name.startswith('hsy-')]
    official = load_sources(config, names=names)
    places, _ = facilities(official, config)
    entrance_path, entrance_receipt = official['metro-entrances']
    counts, offsets = entrance_offsets(places, entrance_path)
    receipt = {
        'schema_version': 1, 'kind': 'independent_walking_source_check', 'method_sha256': sha(Path(__file__)),
        'osm': network, 'digiroad': digiroad_pin, 'digiroad_attribution': {
            'name': 'Finnish Transport Infrastructure Agency, Digiroad',
            'license': 'CC BY 4.0', 'url': DIGIROAD_INFO,
        }, 'city': '091', 'projected_crs': 'EPSG:3067', 'digiroad_records': len(source),
        'graph_meta': graph_meta, 'documented_path_cases': cases,
        'reported_main_entrance_offsets_m': offsets, 'entrance_offset_counts_by_category': counts,
        'entrance_source_pin': entrance_receipt, 'acceptance': 'targeted_source_check_only',
        'limits': [
            'The independent road registry and municipal pages corroborate selected mapped topology in Helsinki.',
            'Nearest endpoints are approximate source-alignment anchors. Route seconds exclude endpoint offsets and are not stopwatch measurements.',
            'Ferry assessment uses the bounded local graph and a 3600 second cutoff. It does not quantify ferry-dependent access.',
            'Entrance offsets compare official unit and main-entrance locations. They do not measure pathway access or step-free suitability.',
            'City-by-city, conditional access, winter usability, entrance and direct field walking audits remain necessary.',
        ],
    }
    result = ARTIFACTS / f'walking-source-audit-{fingerprint(receipt)[:20]}.json'
    if not result.exists():
        write(result, receipt)
    elif fingerprint(read(result)) != fingerprint(receipt):
        raise ValueError('Walking source audit receipt changed')
    return result
