"""Road support and observation coverage, aggregated only after road sampling."""
from __future__ import annotations

from collections import defaultdict
from pathlib import Path

import h3

from .analysis import METRICS, process_image, result_identity, validate_contract
from .io import CACHE, PUBLIC, artifact, code_hash, digest, read, rows, sha, write
from .plan import validate_plan


def validated_selection(plan_path, selection_path):
    plan_path, selection_path = Path(plan_path), Path(selection_path)
    plan = validate_plan(plan_path)
    selection = read(selection_path)
    if selection['plan_fingerprint'] != plan['fingerprint'] or selection['plan_manifest_sha256'] != sha(plan_path):
        raise ValueError('Selection/plan mismatch')
    stations = list(rows(artifact(plan_path.parent, plan['stations'])))
    selected = list(rows(artifact(selection_path.parent, selection['selection'])))
    if len(selected) != len(stations) or selection['counts']['target_samples'] != len(stations):
        raise ValueError('Selection count mismatch')
    used, captures = set(), set()
    for station, chosen in zip(stations, selected):
        if station['station_id'] != chosen['station_id']:
            raise ValueError('Selection station mismatch')
        if chosen['image'] is not None:
            image = chosen['image']
            key = image['provider'], image['image_id']
            capture = image['provider'], image.get('panorama_id') or image['image_id']
            if key in used or capture in captures:
                raise ValueError('Repeated selected image/panorama')
            used.add(key)
            captures.add(capture)
    if len(used) != selection['counts']['selected_samples'] or len(stations)-len(used) != selection['counts']['gap_samples']:
        raise ValueError('Selection/gap counts mismatch')
    return plan, selection, list(zip(stations, selected))


def unavailable(*args):
    raise ValueError('Report does not fetch or analyze images')


def build_report(plan_path, selection_path, contract=None, *, results=CACHE / 'results', output=PUBLIC):
    plan, selection, paired = validated_selection(plan_path, selection_path)
    if contract is not None:
        validate_contract(contract)
    bins = defaultdict(list)
    analyzed_ids = []
    imagery_sources = {}
    for station, chosen in paired:
        result = None
        image = chosen['image']
        if image and contract and (Path(results) / (result_identity(image, contract) + '.json')).exists():
            result = process_image(image, contract, unavailable, unavailable, cache=results)
            analyzed_ids.append(result['record_sha256'])
            imagery_sources[(image['provider'], image['image_id'])] = {key: image[key] for key in ('provider', 'image_id', 'source_url', 'attribution', 'license', 'captured_at')}
        cell = h3.latlng_to_cell(station['lat'], station['lon'], 9)
        bins[cell].append((station, chosen, result))
    for tail in rows(artifact(Path(plan_path).parent, plan['unsampled_tails'])):
        cell = h3.latlng_to_cell(tail['lat'], tail['lon'], 9)
        bins[cell].append((tail, {'image': None, 'targeted': False}, None))
    def summarize(items):
        analyzed = [item for item in items if item[2] is not None]
        values = {}
        for metric in METRICS:
            valid = [(item[0]['support_length_m'], item[2]['derived']['observations'][metric]) for item in analyzed if item[2]['derived']['observations'][metric] is not None]
            denominator = sum(weight for weight, _ in valid)
            values[metric] = sum(weight * value for weight, value in valid) / denominator if denominator else None
        total = sum(item[0]['support_length_m'] for item in items)
        supported = sum(item[0]['support_length_m'] for item in analyzed)
        return {'road_length_m': total, 'target_samples': sum(item[1].get('targeted', True) for item in items), 'selected_samples': sum(item[1]['image'] is not None for item in items),
                'target_support_length_m': sum(item[0]['support_length_m'] for item in items if item[1].get('targeted', True)),
                'unsampled_tail_length_m': sum(item[0]['support_length_m'] for item in items if not item[1].get('targeted', True)),
                'analyzed_samples': len(analyzed), 'gap_samples': sum(item[1]['image'] is None and item[1].get('targeted', True) for item in items),
                'analyzed_sample_supported_length_m': supported, 'analyzed_support_fraction': supported / total if total else None,
                'observed_visual_length_m': None, 'confidence': sum(item[2]['derived']['confidence'] * item[0]['support_length_m'] for item in analyzed) / supported if supported else None,
                'observations': values, 'low_sample_count': len(analyzed) < 3}
    summary = summarize([item for items in bins.values() for item in items])
    value = {'schema_version': 1, 'city': plan['city'], 'status': 'analyzed_partial' if analyzed_ids else 'sampling_plan_only_no_analysis',
             'report_method_hash': code_hash(['report.py', 'analysis.py', 'io.py']),
             'plan_fingerprint': plan['fingerprint'], 'selection_fingerprint': selection['fingerprint'], 'contract': contract,
             'metadata_status': selection['metadata_source']['status'], 'coverage': summary,
             'cells_r9': [{'h3': cell, **summarize(items)} for cell, items in sorted(bins.items())],
             'attribution': [plan['attribution']], 'imagery_provenance': [imagery_sources[key] for key in sorted(imagery_sources)],
             'limitations': plan['limitations'] + [
                 'Cell assignment uses road-station midpoints after selection; 25 m support bins are not split at H3 boundaries.',
                 'Confidence is the length-weighted model-reported confidence among analyzed samples, not a calibrated probability. Coverage is reported separately.',
                 'No imagery metadata does not establish that the provider has no imagery. No binary or thumbnail is published.']}
    value['fingerprint'] = digest({'value': value, 'result_checksums': sorted(analyzed_ids)})
    root = Path(output) / plan['city'] / value['fingerprint'][:20]
    write(root / 'coverage.json', value)
    # Small summary is safe to reference in manifests; detailed road plan stays private.
    write(root / 'summary.json', {k: v for k, v in value.items() if k != 'cells_r9'})
    return root / 'summary.json'
