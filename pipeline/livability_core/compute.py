"""Projected spatial/network computations with explicitly limited source semantics."""
from __future__ import annotations

import heapq
import math
from collections import Counter

import numpy as np
from scipy.spatial import cKDTree
from shapely import LineString, Point, STRtree, force_2d
from shapely.geometry import shape
from shapely.ops import transform, unary_union

from pipeline.osm_geo import Geometry, PROJECT, GEOGRAPHIC, public_walk, places_from_osm, walking_graph
from pipeline.walking import connect_places
from pipeline.land import regional_land
from pipeline.pbf_index import read_region


PEDESTRIAN = {'footway', 'pedestrian', 'path', 'steps', 'cycleway', 'bridleway'}


def nearest_distances(reverse, seeds, cutoff_s=900):
    """Multi-source reverse Dijkstra preserves directed walking restrictions."""
    result, queue = {}, []
    for node, cost in seeds:
        if node in reverse and cost <= cutoff_s:
            heapq.heappush(queue, (cost, node))
    while queue:
        cost, node = heapq.heappop(queue)
        if node in result:
            continue
        result[node] = cost
        for neighbor, edge in reverse[node]:
            if neighbor not in result and cost + edge <= cutoff_s:
                heapq.heappush(queue, (cost + edge, neighbor))
    return result


def reachable(graph, origin, cutoff_s):
    return nearest_distances(graph, [(origin, 0)], cutoff_s)


def speed_value(value):
    # Do not infer defaults or interpret conditional/advisory/directional limits.
    try:
        result = float(value)
        return result if 0 < result <= 150 else None
    except (TypeError, ValueError):
        return None


def line_stats(polygon, roads, tree):
    total = pedestrian = known_lit = lit = known_speed = slow = 0.0
    for i in tree.query(polygon, predicate='intersects'):
        road = roads[int(i)]
        length = road['geometry'].intersection(polygon).length
        tags = road['tags']
        total += length
        if tags['highway'] in PEDESTRIAN:
            pedestrian += length
        # Lighting denominator includes only explicit yes/no tags.
        if tags.get('lit') in ('yes', 'no'):
            known_lit += length
            if tags['lit'] == 'yes':
                lit += length
        if tags['highway'] not in PEDESTRIAN:
            speed = speed_value(tags.get('maxspeed'))
            if speed is not None:
                known_speed += length
                if speed <= 30:
                    slow += length
    return {'walk_km_km2': total / 1000 / (polygon.area / 1e6),
            'pedestrian_pct': 100 * pedestrian / total if total else None,
            'mapped_lit_pct': 100 * lit / known_lit if known_lit else None,
            'lit_tag_coverage_pct': 100 * known_lit / total if total else None,
            'low_speed_pct': 100 * slow / known_speed if known_speed else None,
            'speed_tag_coverage_pct': 100 * known_speed / (total - pedestrian) if total > pedestrian else None}


def make_network(db, footprint, config):
    # The full 2.5 km halo exceeds 1.2 km route cutoff + both connectors.
    domain = footprint.buffer(config['halo_m'])
    raw = read_region(db, transform(GEOGRAPHIC.transform, domain))
    geo = Geometry(raw)
    graph, reverse, _, graph_meta = walking_graph(geo, speed=config['walking_speed_m_min'])
    if not graph:
        raise ValueError('No usable pedestrian graph')
    land, land_meta = regional_land(config['_land_path'], domain, geo)
    roads = []
    for e in geo.elements.values():
        if e['type'] == 'way' and public_walk(e.get('tags', {})):
            line = geo.way_line(e)
            if line is not None:
                roads.append({'geometry': line, 'tags': e['tags']})
    road_tree = STRtree([r['geometry'] for r in roads])
    ids = sorted(graph)
    points = [Point(geo.xy[node]) for node in ids]
    point_tree = STRtree(points)
    # Count distinct neighbors, not directed arcs or way endpoints/shape bends.
    junctions = [Point(geo.xy[node]) for node in ids if len({n for n, _ in graph[node]} | {n for n, _ in reverse[node]}) >= 3]
    junction_tree = STRtree(junctions)
    places, connect_meta = connect_places(places_from_osm(geo), graph, geo.xy, land, max_m=config['connector_max_m'], speed=config['walking_speed_m_min'])
    return locals()


def lipas_places(items):
    result = []
    for item in items:
        features = item['location'].get('geometries', {}).get('features', [])
        geoms = [transform(PROJECT.transform, force_2d(shape(f['geometry']))) for f in features if f.get('geometry')]
        if not geoms:
            continue
        geom = unary_union(geoms)
        if geom.is_empty or not geom.is_valid:
            continue
        result.append({'id': 'lipas:' + str(item['lipas-id']), 'geometry': geom, 'tags': {}, 'categories': ['lipas'], 'type_code': item['type']['type-code']})
    return result


def transit_places(stops):
    return [{'id': 'foli:' + key, 'stop_id': key, 'geometry': Point(PROJECT.transform(float(row['stop_lon']), float(row['stop_lat']))),
             'tags': {}, 'categories': ['transit']} for key, row in stops.items()]


def paavo_context(path, geometry_receipt, statistics_path):
    # Raw full-precision postal geometry; no population allocation to hexagons.
    from .sources import read
    geometries = read(path)['features']
    stats = {f['properties']['postinumeroalue']: f['properties'] for f in read(statistics_path)['features']}
    polygons = [shape(f['geometry']) for f in geometries]
    return polygons, STRtree(polygons), geometries, stats


def context_at(point, context):
    polygons, tree, geometries, stats = context
    hits = tree.query(point, predicate='intersects')
    if not len(hits):
        return None
    index = min(map(int, hits))
    postal = geometries[index]['properties']['posti_alue']
    values = stats.get(postal, {})
    residents = values.get('he_vakiy')
    return {'postal_code': postal, 'measurement_year': 2024, 'geometry_year': 2026,
            'residents': residents if isinstance(residents, (int, float)) and residents >= 0 else None,
            'density_per_km2': round(residents / (polygons[index].area / 1e6), 3) if isinstance(residents, (int, float)) and residents >= 0 else None,
            'resolution': 'postal_area', 'join': 'representative network point; fallback fragment point', 'allocated_to_h3': False}


def compute_features(features, network, lipas, context, config, transit=None):
    graph, reverse, geo, land = (network[k] for k in ('graph', 'reverse', 'geo', 'land'))
    recreation, rec_connect = connect_places(lipas_places(lipas), graph, geo.xy, land, max_m=config['connector_max_m'], speed=config['walking_speed_m_min'])
    groups = {'grocery_walk_min': [p for p in network['places'] if 'groceries' in p['categories']],
              'health_walk_min': [p for p in network['places'] if 'health' in p['categories']],
              'osm_recreation_walk_min': [p for p in network['places'] if 'recreation' in p['categories']],
              'lipas_walk_min': recreation}
    stops, stop_connect, connected_stops = None, None, []
    if transit:
        stops = transit[0]
        connected_stops, stop_connect = connect_places(transit_places(stops), graph, geo.xy, land, max_m=config['connector_max_m'], speed=config['walking_speed_m_min'])
        groups['transit_walk_min'] = connected_stops
    distances = {key: nearest_distances(reverse, [entry for p in group for entry in p['entrances']]) for key, group in groups.items()}
    # Water distance is geographic context, not a walking/public shoreline claim.
    waters = []
    for e in geo.elements.values():
        tags = e.get('tags', {})
        if tags.get('natural') in ('water', 'coastline') or tags.get('waterway') == 'riverbank':
            geom = geo.way_line(e) if tags.get('natural') == 'coastline' and e['type'] == 'way' else geo.geometry(e)
            if geom is not None and not geom.is_empty:
                waters.append(geom)
    water_tree = STRtree(waters)
    nodes_to_stops = {}
    for p in connected_stops:
        for node, connector_s in p['entrances']:
            nodes_to_stops.setdefault(node, []).append((p['stop_id'], connector_s))
    transit_cache = {}
    counts = Counter()
    result = []
    for f in features:
        polygon = transform(PROJECT.transform, shape(f['geometry']))
        middle = polygon.representative_point()
        candidates = network['point_tree'].query(polygon, predicate='intersects')
        origin_index = min(map(int, candidates), key=lambda i: network['points'][i].distance(middle)) if len(candidates) else None
        origin = network['ids'][origin_index] if origin_index is not None else None
        point = network['points'][origin_index] if origin is not None else middle
        raw = line_stats(polygon, network['roads'], network['road_tree'])
        raw['intersection_km2'] = len(network['junction_tree'].query(polygon, predicate='intersects')) / (polygon.area / 1e6)
        for key in ('grocery_walk_min', 'health_walk_min', 'osm_recreation_walk_min', 'lipas_walk_min', 'transit_walk_min'):
            cost = distances.get(key, {}).get(origin)
            raw[key] = cost / 60 if cost is not None else None
        raw['morning_departures_h'] = raw['evening_departures_h'] = None
        if stops is not None and origin is not None:
            if origin not in transit_cache:
                reached = reachable(graph, origin, 400 / config['walking_speed_m_min'] * 60)
                trips = [set(), set()]
                for node, cost in reached.items():
                    for stop, connector in nodes_to_stops.get(node, []):
                        if cost + connector <= 400 / config['walking_speed_m_min'] * 60:
                            for i in (0, 1):
                                trips[i].update(trip for trip, _ in stops[stop]['departures'][i])
                transit_cache[origin] = len(trips[0]) / 2, len(trips[1]) / 4
            raw['morning_departures_h'], raw['evening_departures_h'] = transit_cache[origin]
        raw['water_euclidean_m'] = min(2500.0, point.distance(waters[int(water_tree.nearest(point))])) if waters else None
        # Never manufacture NDVI, noise, school access, H3 population or enrichment.
        for key in ('ndvi', 'noise_db', 'school_walk_min', 'daycare_walk_min', 'h3_population', 'industry_diversity'):
            raw[key] = None
        raw = {key: round(float(value), 4) if value is not None else None for key, value in raw.items()}
        for key, value in raw.items():
            if value is not None:
                counts[key] += 1
        result.append({'id': f['id'], 'domain': 'livability', 'municipality_code': f['municipality_code'], 'geometry': f['geometry'],
                       'tier': f['tier'], 'spatial_resolution': f['spatial_resolution'], 'raw': raw,
                       'context': context_at(point, context), 'evidence': {'network_origin_node': origin, 'network_origin_xy': [round(point.x, 2), round(point.y, 2)] if origin is not None else None,
                       'origin_method': 'nearest mapped public walking node inside fragment', 'distance_missing': 'no origin or no connected mapped destination within 15 min; censored, not zero'}})
    return result, {'valid_counts': dict(counts), 'lipas_records': len(lipas), 'lipas_connectors': rec_connect, 'stop_connectors': stop_connect,
                    'destinations': {k: len(v) for k, v in groups.items()}, 'water_geometries': len(waters)}
