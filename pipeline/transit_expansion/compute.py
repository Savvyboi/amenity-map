"""Reuse the conservative core directed walking network and frozen core origins."""
from collections import Counter

from shapely import Point

from pipeline.osm_geo import PROJECT
from pipeline.walking import connect_places
from pipeline.livability_core.compute import nearest_distances, reachable

FIELDS = ('hsl_transit_walk_min', 'hsl_morning_departures_h', 'hsl_evening_departures_h')


def at_origin(graph, origin, nodes_to_stops, stops, cutoff_s):
    trips, unknown = [set(), set()], [False, False]
    for node, cost in reachable(graph, origin, cutoff_s).items():
        for stop_id, connector in nodes_to_stops.get(node, []):
            if cost + connector <= cutoff_s:
                stop = stops[stop_id]
                for i in (0, 1):
                    trips[i].update(stop['departures'][i])
                    unknown[i] |= stop['frequency_unknown'][i]
    return [None if unknown[i] else len(trips[i]) / (2, 4)[i] for i in (0, 1)], unknown


def compute(features, network, stops, config):
    graph, reverse, geo, land = (network[k] for k in ('graph', 'reverse', 'geo', 'land'))
    domain = network['domain']
    places = []
    for key, stop in stops.items():
        point = Point(PROJECT.transform(float(stop['stop_lon']), float(stop['stop_lat'])))
        if domain.covers(point):
            places.append({'id': 'hsl:' + key, 'stop_id': key, 'geometry': point, 'tags': {}, 'categories': ['transit']})
    connected, connectors = connect_places(places, graph, geo.xy, land, max_m=config['connector_max_m'], speed=config['walking_speed_m_min'])
    distances = nearest_distances(reverse, [e for p in connected for e in p['entrances']], cutoff_s=config['walk_cutoff_m']/config['walking_speed_m_min']*60)
    nodes_to_stops = {}
    for place in connected:
        for node, cost in place['entrances']:
            nodes_to_stops.setdefault(node, []).append((place['stop_id'], cost))
    cache, result = {}, []
    for f in features:
        origin = f['evidence']['network_origin_node']
        if origin is not None and origin not in graph:
            raise ValueError('Frozen core origin is missing from reconstructed network')
        cost = distances.get(origin)
        raw = {FIELDS[0]: round(cost / 60, 4) if cost is not None else None, FIELDS[1]: None, FIELDS[2]: None}
        evidence = {'operator': 'hsl', 'network_origin_node': origin,
                    'distance_status': 'no_origin' if origin is None else ('within_15_min' if cost is not None else 'no_connected_boardable_stop_within_15_min'),
                    'morning_status': 'no_origin', 'evening_status': 'no_origin'}
        if origin is not None:
            if origin not in cache:
                cache[origin] = at_origin(graph, origin, nodes_to_stops, stops, config['reach_m']/config['walking_speed_m_min']*60)
            rates, unknown = cache[origin]
            for i in (0, 1):
                raw[FIELDS[i+1]] = rates[i]
                evidence[('morning_status', 'evening_status')[i]] = 'frequency_phase_unknown' if unknown[i] else 'observed_schedule'
        result.append({'id': f['id'], 'municipality_code': f['municipality_code'], 'spatial_resolution': f['spatial_resolution'], 'raw': raw, 'evidence': evidence})
    coverage = {resolution: {field: {'valid': sum(r['raw'][field] is not None for r in result if r['spatial_resolution'] == resolution),
                                   'zero': sum(r['raw'][field] == 0 for r in result if r['spatial_resolution'] == resolution),
                                   'total': sum(r['spatial_resolution'] == resolution for r in result)} for field in FIELDS}
                for resolution in ('h3_r8', 'h3_r9')}
    return result, {'connectors': connectors, 'coverage': coverage, 'unique_origins': len(cache),
                    'distance_status': dict(Counter(r['evidence']['distance_status'] for r in result)),
                    'graph': network['graph_meta'], 'land': network['land_meta']}
