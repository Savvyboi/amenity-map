"""Evaluate 1 km allocation candidates against independent HSY 250 m totals."""
from __future__ import annotations

from collections import Counter, defaultdict
from contextlib import closing
import json
from math import sqrt
from pathlib import Path
import sqlite3
import zlib

from pyproj import Transformer
from shapely import Polygon, STRtree, box, make_valid, normalize
from shapely.geometry import shape
from shapely.ops import transform

from pipeline.livability_core.sources import ROOT, read, retained_sources, sha, write
from pipeline.livability_grid import cached_population, fetch_population
from pipeline.osm_geo import GEOGRAPHIC, PROJECT, RESIDENTIAL
from .release import CONFIG, NETWORK_CONFIG, fingerprint
from .sources import CACHE, DOCS, geojson, load_sources

PARENT_BOUNDS = (361000, 6665000, 404000, 6698000)
HSY_OFFSHORE_PROXY_ID = 27699
HSY_TO_FIN = Transformer.from_crs(3879, 3067, always_xy=True)
METHODS = ('uniform_area', 'residential_footprint_area', 'residential_storey_area')
DEFAULT_LEVELS = {'apartments': 4, 'dormitory': 3}
ARTIFACTS = ROOT / 'artifacts/service-enrichment'


def official_observations(path):
    targets, seen, proxy = [], set(), None
    for feature in geojson(path, 3879):
        props = feature['properties']
        key, residents = props['index'], props['asukkaita']
        if type(key) is not int or key in seen or type(residents) is not int or residents < 5:
            raise ValueError('Unexpected HSY resident total or identity')
        seen.add(key)
        if key == HSY_OFFSHORE_PROXY_ID:
            proxy = {'id': key, 'residents': residents, 'reason': 'provider offshore placeholder for ungeocoded/institutional group'}
            continue
        geometry = transform(HSY_TO_FIN.transform, shape(feature['geometry']))
        if geometry.geom_type != 'Polygon' or not geometry.is_valid or abs(geometry.area - 62500) > 250:
            raise ValueError('Unexpected HSY 250 m cell geometry')
        if not box(*PARENT_BOUNDS).covers(geometry):
            raise ValueError('HSY 250 m audit cell extends outside complete parent query')
        targets.append({'id': key, 'residents': residents, 'geometry': geometry})
    if not proxy:
        raise ValueError('Expected the separately documented HSY offshore category')
    return targets, proxy


def building_candidates(index):
    geographic = transform(GEOGRAPHIC.transform, box(*PARENT_BOUNDS))
    left, bottom, right, top = geographic.bounds
    placeholders = ','.join('?' for _ in RESIDENTIAL)
    query = (
        'SELECT f.kind, f.osm_id, f.tags, f.payload FROM features f JOIN spatial s ON f.id=s.id '
        'WHERE s.minx<=? AND s.maxx>=? AND s.miny<=? AND s.maxy>=? '
        f"AND json_extract(f.tags,'$.building') IN ({placeholders}) AND f.kind IN ('way','relation') "
        'ORDER BY f.kind, f.osm_id'
    )
    counts = Counter()
    candidates = {}
    with closing(sqlite3.connect(f'file:{index.as_posix()}?mode=ro', uri=True)) as connection:
        for kind, _, tags_json, body in connection.execute(query, (right, left, top, bottom, *sorted(RESIDENTIAL))):
            tags = json.loads(tags_json)
            counts['retained_residential_polygon_candidates'] += 1
            future = str(tags.get('start_date', ''))[:4]
            if (tags.get('building:part') not in (None, 'no') or tags.get('disused') in ('yes', 'true')
                    or tags.get('abandoned') in ('yes', 'true') or any(k in tags for k in (
                        'demolished:building', 'removed:building', 'abandoned:building', 'building:construction'))
                    or (future.isdigit() and int(future) > 2025)):
                counts['excluded_parts_lifecycle_or_post_reference'] += 1
                continue
            source = json.loads(zlib.decompress(body))
            if kind == 'way':
                vertices = [(node[1], node[2]) for node in source['coords']]
                if len(vertices) < 4 or vertices[0] != vertices[-1]:
                    counts['excluded_nonpolygon'] += 1
                    continue
                geometry = Polygon(vertices)
            else:
                geometry = shape(source['geometry'])
            geometry = make_valid(transform(PROJECT.transform, geometry))
            if geometry.geom_type not in ('Polygon', 'MultiPolygon') or geometry.area <= 0:
                counts['excluded_nonpolygon'] += 1
                continue
            try:
                explicit_levels = float(tags.get('building:levels', ''))
            except ValueError:
                explicit_levels = 0
            explicit_levels = explicit_levels if 1 <= explicit_levels <= 100 else 0
            levels = explicit_levels or DEFAULT_LEVELS.get(tags['building'], 1)
            canonical = normalize(geometry).wkb
            if canonical in candidates:
                counts['deduplicated_identical_polygon'] += 1
                continue
            counts['has_explicit_levels' if explicit_levels else 'uses_type_level_default'] += 1
            counts['has_building_flats_tag'] += 'building:flats' in tags
            counts['has_known_start_year'] += future.isdigit()
            counts[f"type:{tags['building']}"] += 1
            candidates[canonical] = (geometry, levels)
    return list(candidates.values()), dict(counts)


def estimates(targets, parents, buildings):
    target_shapes = [row['geometry'] for row in targets]
    target_tree = STRtree(target_shapes)
    building_tree = STRtree([p for p, _ in buildings])
    result = [defaultdict(float) for _ in targets]
    unsupported_targets = set()
    counts = Counter()
    for parent in parents:
        parent_shape = box(parent['x'], parent['y'], parent['x'] + 1000, parent['y'] + 1000)
        target_parts = {}
        for index in map(int, target_tree.query(parent_shape, predicate='intersects')):
            overlap = parent_shape.intersection(target_shapes[index])
            if overlap.area:
                target_parts[index] = overlap
                result[index]['uniform_area'] += parent['source_population'] * overlap.area / parent_shape.area
        if not target_parts:
            continue
        counts['parents_intersecting_reported_hsy_cells'] += 1
        pieces = []
        for index in map(int, building_tree.query(parent_shape, predicate='intersects')):
            geometry, levels = buildings[index]
            part = parent_shape.intersection(geometry)
            if part.area:
                pieces.append((part, levels))
        area = sum(piece.area for piece, _ in pieces)
        if not area:
            counts['parents_without_osm_support'] += 1
            counts['residents_in_parents_without_osm_support'] += parent['source_population']
            unsupported_targets.update(target_parts)
            continue
        count = parent['source_population']
        floor = sum(piece.area * levels for piece, levels in pieces)
        parent_targets = {_id: frac for _id, frac in target_parts.items()}
        indices = list(parent_targets)
        part_tree = STRtree(list(parent_targets.values()))
        for building, levels in pieces:
            for offset in map(int, part_tree.query(building, predicate='intersects')):
                index = indices[offset]
                overlap_area = building.intersection(parent_targets[index]).area
                result[index]['residential_footprint_area'] += count * overlap_area / area
                result[index]['residential_storey_area'] += count * overlap_area * levels / floor
    return result, unsupported_targets, dict(counts)


def metrics(pairs):
    if not pairs:
        return None
    errors = [predicted - actual for predicted, actual in pairs]
    return {'compared_cells': len(pairs), 'observed_sum': sum(actual for _, actual in pairs),
            'modelled_sum': round(sum(predicted for predicted, _ in pairs), 3),
            'mean_error': round(sum(errors) / len(errors), 3),
            'mae': round(sum(abs(v) for v in errors) / len(errors), 3),
            'rmse': round(sqrt(sum(v * v for v in errors) / len(errors)), 3)}


def strata(target):
    center = target['geometry'].centroid
    yield 'all_supported_reported_cells'
    observed = target['residents']
    yield 'residents_5_to_19' if observed < 20 else 'residents_20_to_99' if observed < 100 else 'residents_100_plus'
    yield f"spatial_block_5km_{int(center.x // 5000)}_{int(center.y // 5000)}"


def audit(*, acquire=False):
    config = read(CONFIG)
    sources = load_sources(config, names=['hsy-population', 'hsy-meta'], acquire=acquire)
    if acquire:
        fetch_population(PARENT_BOUNDS, 'helsinki-region-hsy-reference', cache=CACHE)
    retained_parents = cached_population(PARENT_BOUNDS, CACHE)
    if retained_parents is None:
        raise ValueError('Missing complete Statistics Finland parent snapshot')
    parents, parent_pin = retained_parents
    targets, excluded_proxy = official_observations(sources['hsy-population'][0])
    network_config = read(NETWORK_CONFIG)
    osm = retained_sources(network_config)['osm']
    buildings, building_counts = building_candidates(ROOT / network_config['osm_index'])
    predicted, unsupported, parent_counts = estimates(targets, parents, buildings)
    counts = defaultdict(list)
    for i, target in enumerate(targets):
        for stratum in strata(target):
            if i not in unsupported:
                for method in METHODS:
                    counts[stratum, method].append((predicted[i][method], target['residents']))
    groups = defaultdict(dict)
    for (stratum, method), pairs in sorted(counts.items()):
        groups[stratum][method] = metrics(pairs)
    receipt = {
        'schema_version': 1, 'kind': 'independent_small_area_population_allocation_check',
        'reference_date': '2025-12-31', 'independent_spatial_reference': 'HSY published built-address 250 m resident totals',
        'source_pins': {'hsy': sources['hsy-population'][1], 'hsy_metadata': sources['hsy-meta'][1],
                        'statistics_finland': parent_pin, 'osm': osm},
        'attribution': {'name': DOCS['hsy_population'][0], 'url': DOCS['hsy_population'][1], 'license': 'CC BY 4.0'},
        'method_sha256': sha(Path(__file__)), 'parent_reporting_bounds_epsg3067': PARENT_BOUNDS,
        'source_projection': 'HSY EPSG:3879, reprojected into EPSG:3067',
        'weighting': {'uniform': 'area fraction of full 1 km parent',
            'footprint': 'area of retained eligible OSM residential building polygons within each parent',
            'storeys': 'same polygon area times explicit building:levels, or fixed type defaults: apartments 4, dormitory 3, others 1'},
        'total_reported_hsy_cells': len(targets) + 1, 'excluded_offshore_placeholder': excluded_proxy,
        'reported_hsy_cells_with_any_unsupported_parent': len(unsupported),
        'parent_counts': parent_counts, 'building_counts': building_counts, 'validation': dict(groups),
        'acceptance': 'study_only',
        'limits': [
            'HSY publishes only reported populated cells above disclosure thresholds. Omitted cells are excluded rather than treated as zero.',
            'HSY supplies independent finer spatial support. Finnish register ancestry may overlap with the national parent totals.',
            'Weights were fixed before evaluation. All comparison metrics use the same support-eligible cells, summarized separately in 5 km blocks and population strata.',
            'The OSM index is newer than the population vintage and retains selected residential tags only. Tagged construction dates and lifecycle checks leave unresolved historical differences.',
            'Building weights approximate use and floor size. The study has no dwelling counts, verified building registry concordance, or Finland-wide validation.',
            'This evaluation writes aggregate statistics only. No cell, hexagon, building, or household population estimate is published.',
        ],
    }
    path = ARTIFACTS / f'population-allocation-audit-{fingerprint(receipt)[:20]}.json'
    if path.exists():
        if fingerprint(read(path)) != fingerprint(receipt):
            raise ValueError('Population audit receipt changed')
    else:
        write(path, receipt)
    return path
