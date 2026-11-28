"""Offline independent binding of discovered metadata to retained API bodies."""
from pathlib import Path
import argparse
import hashlib
import json
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from pipeline.street_vision.io import checked, digest, read, sha, write
from pipeline.street_vision_discovery import CITIES, metadata, validate, terms_from_bundle


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('report', type=Path)
    parser.add_argument('--cache', type=Path, default=ROOT / 'data/platform-cache/street-vision/discovery/verified-2026-11-24')
    args = parser.parse_args()
    report = validate(args.report)
    if report['method_sha256'] != sha(ROOT / 'pipeline/street_vision_discovery.py'):
        raise ValueError('Discovery method differs from the measured method')
    expected = []
    for source in report['sources']:
        city = source['city']
        checked(args.cache / (city + '-metadata.source'), source)
        expected.extend({'city': city, **row} for row in metadata(read(args.cache / (city + '-metadata.source'))))
    retained = read(args.report.parent / report['metadata']['file'])['rows']
    if expected != retained or {row['city'] for row in report['cities']} != set(CITIES):
        raise ValueError('Discovered metadata differs from retained upstream bodies')
    checked(args.cache / 'official-doc.source', report['terms_review']['official_page'])
    checked(args.cache / 'official-bundle.source', report['terms_review']['official_bundle'])
    text = terms_from_bundle((args.cache / 'official-bundle.source').read_text('utf8'))
    retained_terms = args.cache / 'terms-extracted.txt'
    if retained_terms.read_text('utf8') != text or sha(retained_terms) != report['terms_review']['terms_text_sha256']:
        raise ValueError('Official terms extraction differs')
    # Source cache has HTML/JS/JSON text bodies, not image payloads.
    for receipt in args.cache.glob('*.receipt.json'):
        if read(receipt)['content_type'].startswith('image/'):
            raise ValueError('Unexpected retained image payload')
    result = {'schema_version': 1, 'status': 'passed', 'report': str(args.report.relative_to(ROOT) if args.report.is_absolute() else args.report),
              'report_sha256': sha(args.report), 'api_metadata_rows_checked': len(retained),
              'source_cities_checked': len(CITIES), 'real_technical_image_results': report['technical_batch']['real_processed_images_checked'],
              'accepted_road_photos': 0, 'semantic_results': 0, 'retained_image_binaries': 0,
              'verifier_sha256': sha(Path(__file__))}
    path = ROOT / 'artifacts/street-vision/discovery' / ('verification-' + digest(result)[:20] + '.json')
    write(path, result)
    print(json.dumps({'receipt': str(path), **result}))


if __name__ == '__main__':
    main()
