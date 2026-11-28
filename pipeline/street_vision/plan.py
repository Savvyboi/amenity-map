"""Conservative same-grade linework deduplication before metric road stations."""
from __future__ import annotations

from collections import defaultdict
import json
import math
from pathlib import Path
import sqlite3
import zlib

from shapely import LineString, STRtree, line_merge, normalize
from shapely.geometry import shape
from shapely.ops import transform, unary_union

from pipeline.osm_geo import PROJECT, GEOGRAPHIC, public_walk
from .io import ROOT, CACHE, read, checked, sha, digest, method_hash, entry, write, write_rows, artifact, rows


LIMITATIONS = [
    'Plan only: target stations are not available or analyzed photographs.',
    'Clipped to the retained populated H3 r8 municipal footprint, not the whole municipal road inventory.',
    'Same-grade exact coincident linework and reverse direction are dissolved; nearby parallel sidewalks/carriageways remain distinct. This is conservative geometric deduplication, not a complete physical-corridor conflation.',
    'OSM public year-round walking-way policy excludes private, conditional, seasonal and separate-sidewalk carriageways unless explicit public foot access is tagged. Mapped access is not surveyed access.',
    'A station represents at most 25 m of road; supported length is a sampling proxy and does not establish the visible length in an image.',
    'All full 25 m bins are targeted; optional partial tails receive a citywide length-weighted deterministic quota so total targets equal nearest-integer total road metres/25. Omitted tail intervals remain explicit unsampled road length. No road is claimed fully observed.',
]


def linear_parts(geometry):
    if geometry.geom_type == 'LineString':
        if geometry.length > 0.001:
            yield geometry
    elif hasattr(geometry, 'geoms'):
        for part in geometry.geoms:
            yield from linear_parts(part)


def grade(tags):
    # Missing versus explicit layer 0 is equivalent; bridge/tunnel separated.
    return (tags.get('layer', '0'), tags.get('bridge', 'no'), tags.get('tunnel', 'no'))


def corridors(ways):
    """Dissolve exact overlaps; never buffer/snap distinct nearby infrastructure."""
    groups = defaultdict(list)
    for way in ways:
        groups[grade(way['tags'])].append(way)
    output = []
    for level, group in sorted(groups.items()):
        geometries = [w['geometry'] for w in group]
        tree = STRtree(geometries)
        merged = line_merge(unary_union(geometries))
        for line in linear_parts(merged):
            line = normalize(line)  # includes canonical orientation and ring rotation
            identity = digest({'grade': level, 'wkb': line.wkb_hex})[:24]
            source_ids = sorted({group[int(i)]['osm_id'] for i in tree.query(line, predicate='intersects')
                                 if geometries[int(i)].intersection(line).length > 0.001})
            output.append({'corridor_id': identity, 'grade': list(level), 'source_way_ids': source_ids,
                           'geometry': line, 'length_m': line.length})
    return sorted(output, key=lambda row: row['corridor_id'])


def stations(corridor, config, include_tail=True):
    line = corridor['geometry']
    spacing, section = config['spacing_m'], config['section_m']
    if spacing != 25 or section != 100:
        raise ValueError('Version 1 requires four 25 m bins per 100 m section')
    full = math.floor(line.length / spacing)
    count = full + int(include_tail and line.length-full*spacing > 1e-8)
    for index in range(count):
        start, end = index * spacing, min((index + 1) * spacing, line.length)
        offset = (start + end) / 2
        point = line.interpolate(offset)
        before, after = line.interpolate(max(0, offset - 1)), line.interpolate(min(line.length, offset + 1))
        heading = math.degrees(math.atan2(after.x - before.x, after.y - before.y)) % 360
        lon, lat = GEOGRAPHIC.transform(point.x, point.y)
        yield {'station_id': f"{corridor['corridor_id']}:{index}", 'corridor_id': corridor['corridor_id'],
               'section_index': int(start // section), 'offset_m': offset, 'bin_start_m': start, 'bin_end_m': end,
               'support_length_m': end - start, 'x': point.x, 'y': point.y, 'lon': lon, 'lat': lat,
               'road_heading_degrees': heading}


def allocate_tails(network, config):
    """Fixed-size PPS sample of optional tails, seeded only by corridor identity.

    Exponential races (-log(U)/tail length) produce probability-proportional-
    length sampling without replacement. SHA-256 supplies deterministic U;
    stable IDs break numerical ties. Full bins are never discarded.
    """
    spacing = config['spacing_m']
    total = math.fsum(road['length_m'] for road in network)
    full = sum(math.floor(road['length_m']/spacing) for road in network)
    tails = []
    for road in network:
        length = road['length_m'] - math.floor(road['length_m']/spacing)*spacing
        if length > 1e-8:
            # 53 exact mantissa bits; the open interval avoids log(0)/log(1).
            seed = int(digest({'tail_quota_v1': road['corridor_id']})[:13], 16)
            uniform = (seed+1)/(16**13+1)
            tails.append((-math.log(uniform)/length, road['corridor_id'], length))
    target = math.floor(total/spacing + .5)  # documented half-up nearest integer
    quota = max(0, min(len(tails), target-full))
    selected = {identity for _, identity, _ in sorted(tails)[:quota]}
    omitted_length = math.fsum(length for _, identity, length in tails if identity not in selected)
    return selected, {'full_bin_samples': full, 'eligible_tail_bins': len(tails), 'selected_tail_bins': quota,
                      'omitted_tail_bins': len(tails)-quota, 'target_samples': full+quota,
                      'unsampled_tail_length_m': omitted_length, 'target_support_length_m': total-omitted_length,
                      'tail_method': 'SHA-256 seeded exponential-race PPS without replacement by tail length; city total nearest half-up road metres/25'}


def load_footprint(city):
    meta_path = ROOT / 'public/data/livability' / (city + '_meta.json')
    meta = read(meta_path)
    geometries = []
    for item in meta['artifacts']:
        path = checked(meta_path.parent / item['url'], item)
        for feature in read(path)['features']:
            if feature['spatial_resolution'] == 'h3_r8':
                geometries.append(transform(PROJECT.transform, shape(feature['geometry'])))
    if not geometries:
        raise ValueError('Missing populated municipal footprint')
    return unary_union(geometries), {'metadata_sha256': sha(meta_path), 'artifacts': meta['artifacts'],
                                    'population_source': meta['population_source'], 'boundary_source': meta['boundary_source']}


def read_ways(db, footprint):
    west, south, east, north = transform(GEOGRAPHIC.transform, footprint).bounds
    query = '''SELECT f.osm_id,f.tags,f.payload FROM features f JOIN spatial s ON s.id=f.id
               WHERE f.kind='way' AND s.minx<=? AND s.maxx>=? AND s.miny<=? AND s.maxy>=?'''
    ways = []
    for identity, tags, payload in db.execute(query, (east, west, north, south)):
        tags = json.loads(tags)
        if not public_walk(tags) or tags.get('area') == 'yes':
            continue
        coords = json.loads(zlib.decompress(payload))['coords']
        x, y = PROJECT.transform([n[1] for n in coords], [n[2] for n in coords])
        line = LineString(zip(x, y)).intersection(footprint)
        for part in linear_parts(line):
            ways.append({'osm_id': identity, 'tags': tags, 'geometry': part})
    return ways


def build_plan(city, config, verified_index, output=CACHE / 'plans'):
    if city not in config['cities']:
        raise ValueError('City outside enriched-six scope')
    footprint, footprint_sources = load_footprint(city)
    sources = {'osm': verified_index, 'footprint': footprint_sources}
    fingerprint = digest({'city': city, 'method': method_hash(config), 'sources': sources})
    root = Path(output) / city / fingerprint[:20]
    manifest_path = root / 'manifest.json'
    if manifest_path.exists():
        validate_plan(manifest_path)
        return manifest_path
    with sqlite3.connect(f"file:{(ROOT / config['osm_index']).as_posix()}?mode=ro", uri=True) as db:
        ways = read_ways(db, footprint)
    network = corridors(ways)
    selected_tails, sampling = allocate_tails(network, config)
    road_length = sum(r['length_m'] for r in network)
    raw_length = sum(w['geometry'].length for w in ways)
    write_rows(root / 'corridors.jsonl', ({**{k: v for k, v in r.items() if k != 'geometry'}, 'coordinates': list(r['geometry'].coords)} for r in network))
    write_rows(root / 'stations.jsonl', (station for road in network for station in stations(road, config, road['corridor_id'] in selected_tails)))
    write_rows(root / 'unsampled-tails.jsonl', (station for road in network if road['corridor_id'] not in selected_tails
                                              for station in stations(road, config) if station['support_length_m'] < config['spacing_m']-1e-8))
    value = {'schema_version': 1, 'city': city, 'fingerprint': fingerprint, 'crs': 'EPSG:3067', 'method_hash': method_hash(config),
             'config': config, 'sources': sources, 'corridors': entry(root / 'corridors.jsonl'), 'stations': entry(root / 'stations.jsonl'),
             'unsampled_tails': entry(root / 'unsampled-tails.jsonl'),
             'counts': {'clipped_input_way_parts': len(ways), 'corridors': len(network), **sampling,
                        'input_way_length_m': raw_length, 'deduplicated_road_length_m': road_length,
                        'exact_overlap_removed_m': max(0, raw_length - road_length)},
             'attribution': '© OpenStreetMap contributors', 'license': 'ODbL-1.0', 'limitations': LIMITATIONS,
             'coverage': {'selected_samples': 0, 'analyzed_samples': 0, 'analyzed_sample_supported_length_m': 0,
                          'observed_visual_length_m': None, 'confidence': None, 'observations': None}}
    write(manifest_path, value)
    validate_plan(manifest_path)
    return manifest_path


def verify_index(config):
    path = ROOT / config['osm_index']
    receipt = read(path.parent / 'index.json')
    checked(path, receipt)
    raw = read(ROOT / 'data/raw/bulk/finland/acquisition.json')
    if receipt['source_sha256'] != raw['sha256'] or receipt.get('state') != 'complete':
        raise ValueError('OSM retained index/source mismatch')
    return {'index': receipt, 'raw': raw, 'attribution': '© OpenStreetMap contributors', 'license': 'ODbL-1.0'}


def validate_plan(path):
    path = Path(path)
    value = read(path)
    config = value['config']
    if value['crs'] != 'EPSG:3067':
        raise ValueError('Expected metric road plan')
    road_rows = list(rows(artifact(path.parent, value['corridors'])))
    roads = {}
    for road in road_rows:
        if road['corridor_id'] in roads:
            raise ValueError('Duplicate corridor identity')
        line = LineString(road['coordinates'])
        if not math.isclose(line.length, road['length_m'], abs_tol=1e-6):
            raise ValueError('Corridor length mismatch')
        roads[road['corridor_id']] = {**road, 'geometry': line}
    selected_tails, sampling = allocate_tails(list(roads.values()), config)
    expected = (station for road in road_rows for station in stations(roads[road['corridor_id']], config, road['corridor_id'] in selected_tails))
    actual = rows(artifact(path.parent, value['stations']))
    from itertools import zip_longest
    count, support = 0, 0
    for left, right in zip_longest(expected, actual):
        if left != right:
            raise ValueError('Station identity/geometry/bin mismatch')
        count += 1
        support += right['support_length_m']
    if count != value['counts']['target_samples'] or len(roads) != value['counts']['corridors']:
        raise ValueError('Plan count mismatch')
    omitted_expected = (station for road in road_rows if road['corridor_id'] not in selected_tails
                        for station in stations(roads[road['corridor_id']], config) if station['support_length_m'] < config['spacing_m']-1e-8)
    omitted_actual = rows(artifact(path.parent, value['unsampled_tails']))
    omitted_length = 0
    for left, right in zip_longest(omitted_expected, omitted_actual):
        if left != right:
            raise ValueError('Unsampled tail mismatch')
        omitted_length += right['support_length_m']
    length = value['counts']['deduplicated_road_length_m']
    if not math.isclose(support + omitted_length, length, abs_tol=1e-4):
        raise ValueError('Plan represented length mismatch')
    for key in ('full_bin_samples', 'eligible_tail_bins', 'selected_tail_bins', 'omitted_tail_bins', 'target_samples'):
        if value['counts'][key] != sampling[key]:
            raise ValueError('Plan sampling quota mismatch')
    return value
