"""Bounded walking estimates to selected documented outdoor destinations."""
from __future__ import annotations

import sqlite3

from shapely import Point, transform, union_all

from pipeline.livability_core.compute import nearest_distances
from pipeline.livability_core.sources import ROOT, lipas_load
from pipeline.land import regional_land
from pipeline.osm_geo import GEOGRAPHIC, Geometry, walking_graph
from pipeline.pbf_index import read_region
from pipeline.walking import connect_places
from .sources import project_geometry

TARGETS = {
    204: 'nature_observation_walk_min',
    3220: 'public_bathing_shore_walk_min',
}


def candidates(items, domain):
    places = []
    for item in items:
        type_code = item['type']['type-code']
        if type_code not in TARGETS or item['owner'] not in ('city', 'state'):
            continue
        parts = [project_geometry(part['geometry']) for part in item['location']['geometries']['features']]
        if len(parts) != 1 or not isinstance(parts[0], Point) or not domain.covers(parts[0]):
            continue
        places.append({'id': 'lipas:' + str(item['lipas-id']), 'geometry': parts[0],
                       'tags': {}, 'categories': [TARGETS[type_code]]})
    return places


def nature_distances(city, rows, geometry, config, retained_by_municipality):
    footprint = union_all([g for row, g in zip(rows, geometry, strict=True)
                           if row['spatial_resolution'] == 'h3_r8'])
    domain = footprint.buffer(config['halo_m'])
    with sqlite3.connect(f"file:{(ROOT / config['osm_index']).as_posix()}?mode=ro", uri=True) as db:
        raw = read_region(db, transform(domain, GEOGRAPHIC.transform, interleaved=False))
    geo = Geometry(raw)
    speed = config['walking_speed_m_min']
    graph, reverse, _, _ = walking_graph(geo, speed=speed)
    land, _ = regional_land(ROOT / config['land_index'], domain, geo)
    items = [item for source, _ in retained_by_municipality.values() for item in source]
    places = candidates(items, domain)
    connectors, _ = connect_places(places, graph, geo.xy, land, max_m=config['connector_max_m'], speed=speed)
    if len({row['id'] for row in connectors}) != len(connectors):
        raise ValueError('Duplicate LIPAS nature destination')
    cutoff = config['walk_cutoff_m'] / speed * 60
    distances = {}
    for metric in TARGETS.values():
        seeds = [entrance for place in connectors if metric in place['categories'] for entrance in place['entrances']]
        distances[metric] = nearest_distances(reverse, seeds, cutoff)
    results, origins = [], 0
    for row in rows:
        origin = row['evidence']['network_origin_node']
        if origin is not None:
            if origin not in graph:
                raise ValueError(f'Core origin missing from reproduced public graph: {row["id"]}')
            recorded = row['evidence']['network_origin_xy']
            if max(abs(a - b) for a, b in zip(recorded, geo.xy[origin], strict=True)) > .01:
                raise ValueError(f'Walking graph origin drift: {row["id"]}')
            origins += 1
        results.append({metric: round(distances[metric][origin] / 60, 4)
                        if origin in distances[metric] else None for metric in distances})
    metadata = {'origins': origins, 'cutoff_min': cutoff / 60, 'connector_max_m': config['connector_max_m'],
                'candidate_counts': {metric: sum(metric in p['categories'] for p in places) for metric in distances},
                'connected_counts': {metric: sum(metric in p['categories'] for p in connectors) for metric in distances},
                'scope': 'active municipal/state-owned LIPAS point types 204 and 3220; retained 20 selected municipalities only'}
    return results, metadata


def is_retained_public_nature_source():
    """LIPAS has per-municipality acquisition receipts from the core baseline."""
    from pipeline.livability_grid import selected_cities
    return {city['kunta']: lipas_load(city) for city in selected_cities(['all'])}
