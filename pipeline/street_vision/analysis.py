"""Resumable derived observations with success/failure transient file cleanup.

Adapters are explicitly supplied local code. No provider/model is invoked by
default. Adapters must not retain image bytes or call paid services without
separate authorization. Never pass API tokens or signed URLs as provenance.
"""
from __future__ import annotations

import hashlib
from pathlib import Path
import tempfile

from .io import CACHE, code_hash, digest, read, write

METRICS = ('active_frontage', 'facade_grain_mix', 'human_scale_enclosure', 'eye_level_greenery', 'car_dominance', 'night_concealment_risk')


def validate_contract(contract):
    required = ('analysis_version', 'model_id', 'model_version', 'prompt_version', 'prompt_sha256')
    if set(contract) != set(required) or any(not isinstance(contract[k], str) or not contract[k] for k in required):
        raise ValueError('Explicit model and prompt identity required')
    if len(contract['prompt_sha256']) != 64 or any(c not in '0123456789abcdef' for c in contract['prompt_sha256']):
        raise ValueError('Expected prompt SHA-256')
    return digest(contract)


def validate_observation(value):
    if set(value) != {'observations', 'confidence'} or set(value['observations']) != set(METRICS):
        raise ValueError('Unexpected derived result keys')
    from .select import number
    for metric, score in value['observations'].items():
        if score is not None and not number(score, 0, 100):
            raise ValueError('Invalid derived score: ' + metric)
    if not number(value['confidence'], 0, 1):
        raise ValueError('Invalid analysis confidence')
    return value


def result_identity(image, contract):
    return digest({'provider': image['provider'], 'image_id': image['image_id'], 'contract': validate_contract(contract),
                   'analysis_method_hash': code_hash(['analysis.py', 'io.py']),
                   'view_heading': image['analysis_view_heading_degrees']})


def process_image(image, contract, fetch_bytes, analyze, *, cache=CACHE / 'results', max_bytes=20971520, temp_root=None):
    """fetch_bytes(image)->bytes; analyze(transient_path, context)->derived dict.

    One analysis view per selected image. The view heading participates in the
    identity because panorama crops must not share incompatible derived scores.
    The input source image is never copied into the cache; only its hash remains.
    """
    key = result_identity(image, contract)
    path = Path(cache) / (key + '.json')
    provenance = {key: image.get(key) for key in ('provider', 'image_id', 'source_url', 'attribution', 'license', 'captured_at', 'lon', 'lat', 'panorama_id', 'analysis_view_heading_degrees', 'quality_score', 'sharpness_score', 'unobstructed_score', 'on_foot', 'is_pano', 'seasonal_fallback')}
    if path.exists():
        result = read(path)
        if result['result_id'] != key or result['contract'] != contract or result['provenance'] != provenance:
            raise ValueError('Cached result identity/provenance mismatch')
        validate_observation(result['derived'])
        if result['record_sha256'] != digest({k: v for k, v in result.items() if k != 'record_sha256'}):
            raise ValueError('Cached result checksum mismatch')
        return result
    # TemporaryDirectory context cleans up even when fetching, analysis or
    # schema validation raises. It is never inside a public output directory.
    with tempfile.TemporaryDirectory(prefix='street-vision-', dir=temp_root) as temporary:
        payload = fetch_bytes(image)
        if not isinstance(payload, bytes) or not 0 < len(payload) <= max_bytes:
            raise ValueError('Invalid/oversize transient image bytes')
        image_sha = hashlib.sha256(payload).hexdigest()
        transient_path = Path(temporary) / 'input.image'
        transient_path.write_bytes(payload)
        del payload
        derived = validate_observation(analyze(transient_path, {'image': provenance, 'contract': contract}))
        result = {'schema_version': 1, 'result_id': key, 'contract': contract, 'provenance': provenance,
                  'input_image_sha256': image_sha, 'derived': derived, 'binary_retained': False}
    result['record_sha256'] = digest(result)
    write(path, result)
    return result


def run_batch(plan_path, selection_path, contract, adapter_factory, max_new_images=100, cache=CACHE/'results'):
    """Skip validated cache entries; only new analyses consume the batch quota."""
    from .report import validated_selection, unavailable
    if not 1 <= max_new_images <= 10000:
        raise ValueError('New-image batch quota must be between 1 and 10000')
    validate_contract(contract)
    plan, _, paired = validated_selection(plan_path, selection_path)
    adapter = None
    cached, processed = 0, 0
    for _, chosen in paired:
        image = chosen['image']
        if image is None:
            continue
        if (Path(cache)/(result_identity(image, contract)+'.json')).exists():
            process_image(image, contract, unavailable, unavailable, cache=cache)
            cached += 1
            continue
        if processed >= max_new_images:
            break
        if adapter is None:
            adapter = adapter_factory()
        process_image(image, contract, adapter.fetch_bytes, adapter.analyze, cache=cache, max_bytes=plan['config']['max_image_bytes'])
        processed += 1
    return {'validated_cached_results': cached, 'new_analyses': processed, 'new_analysis_quota': max_new_images}
