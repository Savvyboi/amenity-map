"""Bounded deterministic metadata-only selection; all missing imagery stays missing."""
from __future__ import annotations

from collections import Counter, defaultdict
from datetime import date, datetime
import math
from pathlib import Path
from urllib.parse import urlparse, parse_qsl

from shapely import Point, STRtree

from pipeline.osm_geo import PROJECT
from .io import CACHE, artifact, checked, code_hash, digest, entry, read, rows, sha, write, write_rows
from .plan import validate_plan


def number(value, low, high):
    return type(value) in (int, float) and math.isfinite(value) and low <= value <= high


def source_url(value):
    parsed = urlparse(value) if isinstance(value, str) else None
    if not parsed or parsed.scheme != 'https' or not parsed.hostname or parsed.username or parsed.fragment:
        return False
    if not parsed.query:
        return True
    # Durable documented viewer identity is safe; arbitrary query parameters
    # could contain download tokens and are deliberately never persisted.
    query = parse_qsl(parsed.query, keep_blank_values=True)
    return parsed.hostname in ('www.mapillary.com', 'mapillary.com') and parsed.path in ('/app', '/app/') and len(query) == 1 and query[0][0] == 'pKey' and query[0][1].isdigit()


def candidate(row, config):
    """Whitelist retained fields: signed binary URLs/tokens never enter outputs."""
    required = ('image_id', 'provider', 'source_url', 'attribution', 'license', 'captured_at')
    if any(not isinstance(row.get(k), str) or not 0 < len(row[k]) <= 1000 for k in required):
        raise ValueError('missing_identity_or_provenance')
    if not source_url(row['source_url']):
        raise ValueError('invalid_source_link')
    parsed_source = urlparse(row['source_url'])
    if parsed_source.query and parse_qsl(parsed_source.query)[0][1] != row['image_id']:
        raise ValueError('source_link_image_identity_mismatch')
    if not number(row.get('lon'), -180, 180) or not number(row.get('lat'), -90, 90):
        raise ValueError('invalid_location')
    try:
        captured = datetime.fromisoformat(row['captured_at'].replace('Z', '+00:00'))
        if captured.tzinfo is None or captured.date() > date.fromisoformat(config['as_of']):
            raise ValueError()
    except (TypeError, ValueError):
        raise ValueError('invalid_capture_date') from None
    for key, minimum in (('quality_score', config['minimum_quality']), ('sharpness_score', config['minimum_sharpness']), ('unobstructed_score', config['minimum_unobstructed'])):
        if not number(row.get(key), 0, 1):
            raise ValueError('unknown_' + key)
        if row[key] < minimum:
            raise ValueError('low_' + key)
    month = captured.month
    if month not in config['preferred_months'] + config['fallback_months']:
        raise ValueError('outside_leaf_on_or_shoulder_season')
    pano = row.get('is_pano', False)
    if type(pano) != bool or (row.get('on_foot') is not None and type(row['on_foot']) != bool):
        raise ValueError('invalid_capture_flags')
    heading = row.get('heading_degrees')
    if not pano and not number(heading, 0, 360):
        raise ValueError('missing_useful_heading')
    panorama_id = row.get('panorama_id')
    if panorama_id is not None and (not isinstance(panorama_id, str) or not 0 < len(panorama_id) <= 200):
        raise ValueError('invalid_panorama_id')
    x, y = PROJECT.transform(row['lon'], row['lat'])
    if not math.isfinite(x + y):
        raise ValueError('invalid_projected_location')
    return {**{key: row[key] for key in required}, 'lon': row['lon'], 'lat': row['lat'], 'x': x, 'y': y,
            'quality_score': row['quality_score'], 'sharpness_score': row['sharpness_score'], 'unobstructed_score': row['unobstructed_score'],
            'on_foot': row.get('on_foot'), 'is_pano': pano, 'heading_degrees': heading if number(heading, 0, 360) else None,
            'panorama_id': panorama_id, 'seasonal_fallback': month not in config['preferred_months'],
            'capture_timestamp': captured.timestamp()}


def load_metadata(path, receipt_path, config):
    if path is None:
        return [], {'status': 'unavailable', 'reason': 'No explicitly supplied authorized metadata; no API credentials or imagery acquired'}, {}
    receipt = read(receipt_path)
    checked(path, receipt)
    # A supplied adapter/operator authorization review is required. This is evidence,
    # not a claim that code can itself establish the provider's legal permission.
    for key in ('provider', 'license', 'terms_url', 'reviewed_at', 'reviewed_by', 'analysis_permission_basis'):
        if not isinstance(receipt.get(key), str) or not receipt[key].strip():
            raise ValueError('Metadata requires explicit provider authorization review: ' + key)
    if receipt.get('authorized_for_analysis') is not True or not source_url(receipt['terms_url']):
        raise ValueError('Metadata analysis is not explicitly authorized')
    output, rejected, seen, conflicting = {}, Counter(), {}, set()
    for index, row in enumerate(rows(path)):
        if index >= config['max_metadata_rows']:
            raise ValueError('Metadata row bound exceeded')
        if not isinstance(row, dict) or any(not isinstance(row.get(k), str) for k in ('provider', 'image_id')):
            rejected['missing_identity_or_provenance'] += 1
            continue
        key = (row.get('provider'), row.get('image_id'))
        signature = digest(row)
        if key in seen:
            rejected['duplicate_image_id'] += 1
            if seen[key] != signature:
                conflicting.add(key)
            continue
        seen[key] = signature
        try:
            value = candidate(row, config)
            if value['provider'] != receipt['provider'] or value['license'] != receipt['license']:
                raise ValueError('provider_or_license_mismatch')
            output[key] = value
        except ValueError as error:
            rejected[str(error)] += 1
    # Contradictory duplicates are excluded independently of file order.
    for key in conflicting:
        output.pop(key, None)
    rejected['conflicting_image_id'] += len(conflicting)
    retained_receipt = {key: receipt[key] for key in ('bytes', 'sha256', 'provider', 'license', 'terms_url', 'reviewed_at', 'reviewed_by', 'analysis_permission_basis', 'authorized_for_analysis')}
    return sorted(output.values(), key=lambda r: (r['provider'], r['image_id'])), {'status': 'supplied_checked_metadata', 'receipt': retained_receipt}, dict(rejected)


def heading_difference(left, right):
    difference = abs((left - right + 180) % 360 - 180)
    return min(difference, 180 - difference)  # both road viewing directions useful


def select_candidates(station_rows, candidates, config, reserved_images=()):
    points = [Point(r['x'], r['y']) for r in candidates]
    tree = STRtree(points)
    used, captures, occupied = set(), set(), defaultdict(list)
    min_separation = config['min_capture_separation_m']
    for image in reserved_images:
        used.add((image['provider'], image['image_id']))
        captures.add((image['provider'], image.get('panorama_id') or image['image_id']))
        occupied[(math.floor(image['x'] / min_separation), math.floor(image['y'] / min_separation))].append((image['x'], image['y']))
    counts = Counter()
    output = []
    # Stable plan order with deterministic ID tie-breaking; greedy, not global optimum.
    for station in station_rows:
        origin = Point(station['x'], station['y'])
        nearby = tree.query(origin.buffer(math.hypot(config['max_cross_track_m'], config['max_along_track_m'])))
        eligible = []
        angle = math.radians(station['road_heading_degrees'])
        for raw_index in nearby:
            index = int(raw_index)
            image = candidates[index]
            dx, dy = image['x'] - station['x'], image['y'] - station['y']
            along = abs(dx * math.sin(angle) + dy * math.cos(angle))
            cross = abs(dx * math.cos(angle) - dy * math.sin(angle))
            if along > config['max_along_track_m'] or cross > config['max_cross_track_m']:
                continue
            difference = 0 if image['is_pano'] else heading_difference(image['heading_degrees'], station['road_heading_degrees'])
            if difference > config['max_heading_difference_degrees']:
                continue
            eligible.append((math.hypot(dx, dy), image['provider'], image['image_id'], index, difference))
        eligible.sort()
        if len(eligible) > config['max_candidates_per_station']:
            counts['stations_with_truncated_candidates'] += 1
        eligible = eligible[:config['max_candidates_per_station']]
        def priority(item):
            image = candidates[item[3]]
            return (image['seasonal_fallback'], image['on_foot'] is not True,
                    -min(image['quality_score'], image['sharpness_score'], image['unobstructed_score']),
                    -image['capture_timestamp'], item[4], item[0], image['provider'], image['image_id'])
        selected = None
        for item in sorted(eligible, key=priority):
            image = candidates[item[3]]
            identity = image['provider'], image['image_id']
            capture = image['provider'], image['panorama_id'] or image['image_id']
            bucket = math.floor(image['x'] / min_separation), math.floor(image['y'] / min_separation)
            neighbors = (point for xx in range(bucket[0]-1, bucket[0]+2) for yy in range(bucket[1]-1, bucket[1]+2) for point in occupied[(xx, yy)])
            if identity in used or capture in captures or any(math.hypot(image['x']-x, image['y']-y) < min_separation for x, y in neighbors):
                continue
            used.add(identity)
            captures.add(capture)
            occupied[bucket].append((image['x'], image['y']))
            selected = {**image, 'analysis_view_heading_degrees': station['road_heading_degrees'] if image['is_pano'] else image['heading_degrees'],
                        'distance_to_station_m': item[0], 'heading_difference_degrees': item[4]}
            counts['selected_samples'] += 1
            break
        output.append({'station_id': station['station_id'], 'image': selected,
                       'gap_reason': None if selected else 'no_unused_eligible_metadata_in_station_window'})
    return output, dict(counts)


def build_selection(plan_path, metadata_path=None, receipt_path=None, output=CACHE / 'selections', prior_selections=()):
    plan_path = Path(plan_path)
    plan = validate_plan(plan_path)
    candidates, source, rejected = load_metadata(metadata_path, receipt_path, plan['config'])
    reserved, prior = [], []
    for prior_path in sorted(map(Path, prior_selections)):
        manifest = read(prior_path)
        prior.append({'fingerprint': manifest['fingerprint'], 'manifest_sha256': sha(prior_path)})
        reserved.extend(row['image'] for row in rows(artifact(prior_path.parent, manifest['selection'])) if row['image'] is not None)
    selection_method = code_hash(['io.py', 'select.py'])
    fingerprint = digest({'plan': plan['fingerprint'], 'metadata': source, 'prior_selections': prior, 'selection_method_hash': selection_method})
    root = Path(output) / plan['city'] / fingerprint[:20]
    station_rows = list(rows(artifact(plan_path.parent, plan['stations'])))
    selected, counts = select_candidates(station_rows, candidates, plan['config'], reserved)
    write_rows(root / 'selection.jsonl', selected)
    manifest = {'schema_version': 1, 'city': plan['city'], 'fingerprint': fingerprint, 'plan_fingerprint': plan['fingerprint'],
                'plan_manifest_sha256': sha(plan_path), 'selection_method_hash': selection_method,
                'metadata_source': source, 'prior_selections': prior, 'rejected_metadata': rejected, 'eligible_metadata': len(candidates),
                'selection': entry(root / 'selection.jsonl'), 'counts': {**counts, 'target_samples': len(selected),
                  'selected_samples': counts.get('selected_samples', 0), 'gap_samples': sum(r['image'] is None for r in selected)},
                'method': 'Stable greedy station order; nearest 64 eligible candidates then season/pedestrian/quality/recency/heading/distance/ID rank; unique provider/image and panorama IDs and >=15 m distinct capture locations. No filling gaps.',
                'binary_retention': 'none; metadata only'}
    write(root / 'manifest.json', manifest)
    return root / 'manifest.json'
