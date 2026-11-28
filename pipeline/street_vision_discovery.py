"""Bounded public metadata discovery and transient *technical* image QA.

This is not the semantic street-vision backend. It never supplies the six
livability observations, quality eligibility scores, or selected road coverage.
No image bytes, download links, tokens, or thumbnails enter the QA results.
"""
from __future__ import annotations

import argparse
import ast
from datetime import datetime, timezone
import hashlib
import gzip
import html
import importlib.util
import io
import json
from pathlib import Path
import re
from urllib.parse import urlencode, urlparse
from urllib.request import Request, urlopen

import numpy as np
from PIL import Image, UnidentifiedImageError, __version__ as pillow_version

from .street_vision.io import ROOT, digest, encoded, read, sha, write, checked

CITIES = {
    'helsinki': (60.1699, 24.9384), 'espoo': (60.2055, 24.6559),
    'vantaa': (60.2934, 25.0378), 'tampere': (61.4981, 23.7608),
    'oulu': (65.0121, 25.4651), 'turku': (60.4518, 22.2666),
}
TERMS_URL = 'https://kartaview.org/terms'
DOC_URL = 'https://kartaview.org/doc'
API = 'https://api.kartaview.org/2.0/photo/'
MAX_BYTES = 20 * 1024 * 1024


def acquire(url, cache, label, *, limit=MAX_BYTES):
    """Pinned source responses; an existing cache is verified, never refreshed."""
    cache = Path(cache)
    body_path, receipt_path = cache / (label + '.source'), cache / (label + '.receipt.json')
    if receipt_path.exists():
        receipt = read(receipt_path)
        if receipt['url'] != url:
            raise ValueError('Source URL changed under retained cache identity')
        checked(body_path, receipt)
        return body_path.read_bytes(), receipt
    with urlopen(Request(url, headers={'User-Agent': 'FinnishAmenityAtlas/0.7 source research'}), timeout=40) as response:
        body = response.read(limit + 1)
        if len(body) > limit:
            raise ValueError('Source response bound exceeded')
        receipt = {'url': url, 'resolved_url': response.url, 'status': response.status,
                   'content_type': response.headers.get('Content-Type'),
                   'retrieved_at': datetime.now(timezone.utc).isoformat(),
                   'bytes': len(body), 'sha256': hashlib.sha256(body).hexdigest()}
    cache.mkdir(parents=True, exist_ok=True)
    if body_path.exists() and body_path.read_bytes() != body:
        raise ValueError('Unreceipted source cache conflicts')
    if not body_path.exists():
        body_path.write_bytes(body)
    write(receipt_path, receipt)
    return body, receipt


def terms_from_bundle(bundle):
    """Extract the actual English terms shipped by the official SPA, no eval."""
    start = bundle.find('title:"Terms of Use for KartaView"')
    if start < 0:
        raise ValueError('Current English terms were not found')
    end = bundle.find('n.d(e,', start)
    if end < 0:
        raise ValueError('Terms module delimiter changed; review source')
    section = bundle[start:end]
    chunks = []
    for match in re.finditer(r'''(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')''', section):
        try:
            value = ast.literal_eval(match.group())
        except (SyntaxError, ValueError):
            continue
        if isinstance(value, str) and ('<p>' in value or '<br/>' in value):
            chunks.append(value)
    text = html.unescape(re.sub('<[^>]+>', ' ', '\n'.join(chunks)))
    required = ['17 June 2025', 'Attribution-ShareAlike 4.0',
                'copy, distribute, transmit and adapt', 'Grab and KartaView Contributors']
    if any(value not in text for value in required):
        raise ValueError('Terms evidence changed; a fresh source review is required')
    return text


def metadata(response):
    if response.get('status', {}).get('apiCode') != 600:
        raise ValueError('KartaView did not report a successful metadata query')
    rows = response.get('result', {}).get('data')
    if not isinstance(rows, list) or len(rows) > 200:
        raise ValueError('Unexpected metadata response/bound')
    output = []
    for row in rows:
        image_id = row.get('id')
        if not isinstance(image_id, str) or not image_id.isdigit():
            raise ValueError('Invalid provider identity')
        # BLURRED means privacy processing, not a measured sharpness score.
        output.append({
            'provider': 'kartaview', 'image_id': image_id,
            'source_url': 'https://kartaview.org/details/' + str(row.get('sequenceId')) + '/' + str(row.get('sequenceIndex')),
            'attribution': '© Grab and KartaView Contributors', 'license': 'CC-BY-SA-4.0',
            'sequence_id': row.get('sequenceId'), 'sequence_index': row.get('sequenceIndex'),
            'lon': float(row['lng']), 'lat': float(row['lat']),
            'captured_at': None, 'capture_time_source': row.get('shotDate'),
            'capture_time_status': 'source_timestamp_has_no_documented_timezone',
            'heading_degrees': float(row['heading']) if row.get('heading') is not None else None,
            'projection': row.get('projection'), 'privacy_processing_status': row.get('autoImgProcessingStatus'),
            'privacy_processing_result': row.get('autoImgProcessingResult'),
            'quality_score': None, 'sharpness_score': None, 'unobstructed_score': None,
            'eligibility_status': 'not_eligible_without_time_and_measured_quality_review',
        })
    if len({r['image_id'] for r in output}) != len(output):
        raise ValueError('Duplicate metadata identities')
    return output


def processed_url(row):
    """Only already privacy-processed community images from official storage."""
    if row.get('status') != 'active' or row.get('visibility') != 'public' or row.get('orgCode') != 'CMNT' or row.get('autoImgProcessingStatus') != 'FINISHED':
        raise ValueError('Source is not a processed public community image')
    url = row.get('fileurlProc', '')
    parsed = urlparse(url)
    if parsed.scheme != 'https' or not re.fullmatch(r'storage\d+\.openstreetcam\.org', parsed.hostname or '') or parsed.query or parsed.fragment or parsed.username or '/proc/' not in parsed.path or not parsed.path.startswith('/files/photo/'):
        raise ValueError('Unexpected processed-image origin')
    return url


def transient_processed_bytes(row):
    direct = processed_url(row)
    urls = [direct]
    cdn = row.get('imageProcUrl', '')
    parsed = urlparse(cdn)
    if parsed.scheme == 'https' and parsed.hostname == 'cdn.kartaview.org' and parsed.path.startswith('/pr:sharp/') and not parsed.query and not parsed.fragment and not parsed.username:
        urls.insert(0, cdn)
    failures = []
    for url in urls:
        try:
            with urlopen(Request(url, headers={'User-Agent': 'FinnishAmenityAtlas/0.7 transient technical QA'}), timeout=12) as response:
                if not response.headers.get('Content-Type', '').startswith('image/'):
                    raise ValueError('Expected processed image content type')
                payload = response.read(MAX_BYTES + 1)
                if len(payload) > MAX_BYTES:
                    raise ValueError('Transient image size bound exceeded')
                return payload
        except (OSError, ValueError) as error:
            # No download URL or payload is included in retained diagnostics.
            failures.append({'origin': urlparse(url).hostname, 'error_type': type(error).__name__})
    raise ValueError('Processed image unavailable: ' + json.dumps(failures, sort_keys=True))


def technical_qa(payload):
    if not isinstance(payload, bytes) or not 0 < len(payload) <= MAX_BYTES:
        raise ValueError('Invalid transient image size')
    # Decode in memory; no image is ever written to a permanent path.
    try:
        decoded_image = Image.open(io.BytesIO(payload))
    except UnidentifiedImageError as error:
        raise ValueError('Invalid image payload') from error
    with decoded_image as image:
        if image.width * image.height > 50_000_000:
            raise ValueError('Decoded image pixel bound exceeded')
        image.load()
        width, height, source_format = image.width, image.height, image.format
        image.thumbnail((512, 512))
        gray = np.asarray(image.convert('L'), dtype=np.float64)
    if gray.shape[0] < 3 or gray.shape[1] < 3:
        raise ValueError('Image is too small for technical QA')
    lap = (gray[:-2, 1:-1] + gray[2:, 1:-1] + gray[1:-1, :-2] + gray[1:-1, 2:] - 4 * gray[1:-1, 1:-1])
    return {'input_image_sha256': hashlib.sha256(payload).hexdigest(), 'input_bytes': len(payload),
            'width_px': width, 'height_px': height, 'format': source_format,
            'qa_long_edge_px': 512, 'luminance_mean_0_255': round(float(gray.mean()), 6),
            'laplacian_variance_raw': round(float(lap.var()), 6),
            'dark_pixel_fraction_lte_10': round(float((gray <= 10).mean()), 6),
            'bright_pixel_fraction_gte_245': round(float((gray >= 245).mean()), 6),
            'binary_retained': False, 'semantic_observations': None,
            'quality_eligibility_score': None,
            'limitations': 'Uncalibrated technical image statistics only; no obstruction, street, safety or livability inference.'}


def backend_inventory():
    names = ['PIL', 'numpy', 'cv2', 'torch', 'transformers', 'onnxruntime', 'llama_cpp']
    return {'modules_available': {name: importlib.util.find_spec(name) is not None for name in names},
            'supplied_semantic_adapter': None, 'semantic_backend_status': 'unavailable',
            'paid_services_called': False, 'third_party_analysis_uploads': 0}


def discover(cache, out, *, technical_batch=False):
    cache, out = Path(cache), Path(out)
    page, page_receipt = acquire(DOC_URL, cache, 'official-doc')
    match = re.search(rb'src="(main\.[a-zA-Z0-9]+\.js)"', page)
    if not match:
        raise ValueError('Official documentation bundle was not found')
    bundle_url = 'https://kartaview.org/' + match.group(1).decode()
    bundle, bundle_receipt = acquire(bundle_url, cache, 'official-bundle', limit=12_000_000)
    text = terms_from_bundle(bundle.decode('utf8'))
    terms_path = cache / 'terms-extracted.txt'
    if terms_path.exists() and terms_path.read_text('utf8') != text:
        raise ValueError('Retained extracted terms changed')
    if not terms_path.exists():
        terms_path.write_text(text, encoding='utf8')
    all_metadata, city_reports, qa_results, source_receipts, failures = [], [], [], [], []
    for city, (lat, lon) in CITIES.items():
        url = API + '?' + urlencode({'lat': lat, 'lng': lon, 'radius': 200})
        body, receipt = acquire(url, cache, city + '-metadata')
        response = json.loads(body)
        normalized = metadata(response)
        all_metadata.extend({'city': city, **row} for row in normalized)
        source_receipts.append({'city': city, **receipt})
        city_reports.append({'city': city, 'query_lat': lat, 'query_lon': lon, 'query_radius_m': 200,
                             'metadata_rows': len(normalized), 'selected_road_targets': 0,
                             'semantic_analyses': 0, 'coverage_scope': 'one bounded city-centre metadata query; not citywide coverage'})
        if technical_batch and normalized:
            eligible = [r for r in response['result']['data'] if r.get('autoImgProcessingStatus') == 'FINISHED' and r.get('status') == 'active' and r.get('visibility') == 'public' and r.get('orgCode') == 'CMNT']
            # Prefer a leaf-on source month for the technical smoke test only.
            eligible.sort(key=lambda r: (str(r.get('shotDate', ''))[5:7] in ('05','06','07','08','09'), str(r.get('shotDate', '')), r['id']), reverse=True)
            if eligible:
                row = eligible[0]
                provenance = next(r for r in normalized if r['image_id'] == row['id'])
                # Download URL is deliberately transient and absent from results.
                try:
                    payload = transient_processed_bytes(row)
                    result = {'city': city, 'provenance': provenance, 'technical': technical_qa(payload),
                              'method': 'pillow-numpy-technical-qa-v1', 'method_sha256': sha(Path(__file__)),
                              'dependencies': {'pillow': pillow_version, 'numpy': np.__version__}}
                    del payload
                    qa_results.append(result)
                except (OSError, ValueError) as error:
                    failures.append({'city': city, 'image_id': row['id'], 'status': 'technical_fetch_or_decode_failed', 'reason': str(error)})
    normalized_path = out / ('metadata-' + digest(all_metadata)[:20] + '.json')
    write(normalized_path, {'schema_version': 1, 'rows': all_metadata})
    qa_path = out / ('technical-qa-' + digest(qa_results)[:20] + '.json')
    write(qa_path, {'schema_version': 1, 'results': qa_results})
    qa_bytes = qa_path.stat().st_size
    report = {'schema_version': 1, 'contract': 'street-source-discovery-v1',
              'review_date': '2026-11-24', 'method_sha256': sha(Path(__file__)),
              'terms_review': {'url': TERMS_URL, 'extraction': 'English terms module served in the current official documentation SPA bundle',
                               'last_modified_declared': '2025-06-17', 'license': 'CC-BY-SA-4.0',
                               'attribution': '© Grab and KartaView Contributors', 'analysis_permission_basis': 'Official open-source-license section permits copy, distribution, transmission and adaptation under its applicable license.',
                               'terms_text_sha256': sha(terms_path), 'official_page': page_receipt, 'official_bundle': bundle_receipt},
              'sources': source_receipts, 'cities': city_reports,
              'metadata': {'file': normalized_path.name, 'sha256': sha(normalized_path), 'bytes': normalized_path.stat().st_size},
              'technical_batch': {'file': qa_path.name, 'sha256': sha(qa_path), 'bytes': qa_bytes,
                                  'real_processed_images_checked': len(qa_results), 'stored_json_bytes_per_technical_result': qa_bytes / len(qa_results) if qa_results else None,
                                  'gzip_bytes_including_metadata': len(gzip.compress(qa_path.read_bytes(), mtime=0)),
                                  'representation': 'development-only technical QA; not the future semantic observation publication format'},
              'backend': backend_inventory(), 'selected_road_photos': 0, 'semantic_analyses': 0,
              'technical_failures': failures,
              'image_binaries_retained': 0, 'third_party_analysis_uploads': 0,
              'remaining_gates': ['Verified capture timezone', 'Measured normalized sharpness and unobstructedness, calibrated against representative imagery',
                                  'Explicit local/free semantic adapter with model weights/version and prompt contract',
                                  'Road-target matching and full selection gates', 'Representative real semantic-result storage measurement before scaling'],
              'limitations': ['City-centre metadata queries do not establish municipal coverage.',
                              'No semantic street observation or target coverage can be inferred from technical image QA.',
                              'Unknown quality and capture timezone remain unknown; no six-dimension measurements or complete scores were created.']}
    path = out / ('discovery-' + digest(report)[:20] + '.json')
    write(path, report)
    validate(path)
    return path


def validate(path):
    path = Path(path)
    report = read(path)
    if report['contract'] != 'street-source-discovery-v1' or report['image_binaries_retained'] != 0 or report['semantic_analyses'] != 0 or report['selected_road_photos'] != 0:
        raise ValueError('Discovery must not claim semantic analysis or retained image bytes')
    for key in ('metadata', 'technical_batch'):
        ref = report[key]
        if Path(ref['file']).name != ref['file']:
            raise ValueError('Invalid discovery artifact path')
        checked(path.parent / ref['file'], ref)
    rows = read(path.parent / report['metadata']['file'])['rows']
    results = read(path.parent / report['technical_batch']['file'])['results']
    if len(results) != report['technical_batch']['real_processed_images_checked']:
        raise ValueError('Technical QA count differs')
    if len({r['city'] for r in results}) != len(results):
        raise ValueError('Technical batch must be bounded to one image per city')
    for row in rows:
        if row['captured_at'] is not None or any(row[k] is not None for k in ('quality_score', 'sharpness_score', 'unobstructed_score')):
            raise ValueError('Discovery cannot invent capture time or eligibility measurements')
    for result in results:
        if result['technical']['binary_retained'] or result['technical']['semantic_observations'] is not None or result['technical']['quality_eligibility_score'] is not None:
            raise ValueError('Technical QA was misrepresented as semantic analysis')
        if not any(r['city'] == result['city'] and r['image_id'] == result['provenance']['image_id'] for r in rows):
            raise ValueError('Technical QA provenance is absent from discovered source')
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest='command', required=True)
    run = sub.add_parser('discover')
    run.add_argument('--cache', type=Path, default=ROOT / 'data/platform-cache/street-vision/discovery/verified-2026-11-24')
    run.add_argument('--out', type=Path, default=ROOT / 'artifacts/street-vision/discovery')
    run.add_argument('--technical-batch', action='store_true')
    check = sub.add_parser('validate')
    check.add_argument('manifest', type=Path)
    args = parser.parse_args()
    if args.command == 'discover':
        print(discover(args.cache, args.out, technical_batch=args.technical_batch))
    else:
        report = validate(args.manifest)
        print(json.dumps({'validated': str(args.manifest), 'cities': report['cities'], 'technical_batch': report['technical_batch']}))


if __name__ == '__main__':
    main()
