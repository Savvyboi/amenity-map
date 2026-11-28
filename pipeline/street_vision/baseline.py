"""Six-city, source-pinned offline road plans and explicit no-imagery reports."""
import gc
import json
import time
from pathlib import Path

from .io import ROOT, read, sha, write, digest
from .plan import build_plan, verify_index
from .select import build_selection
from .report import build_report


def build_baseline(config, output=ROOT/'artifacts/street-vision'):
    index = verify_index(config)
    output_rows = []
    for city in config['cities']:
        started = time.monotonic()
        plan_path = build_plan(city, config, index)
        selection_path = build_selection(plan_path)
        report_path = build_report(plan_path, selection_path)
        plan, report = read(plan_path), read(report_path)
        item = {'city': city, 'plan': plan_path.relative_to(ROOT).as_posix(), 'plan_sha256': sha(plan_path),
                'selection': selection_path.relative_to(ROOT).as_posix(), 'summary': report_path.relative_to(ROOT).as_posix(),
                'summary_sha256': sha(report_path), 'counts': plan['counts'], 'coverage': report['coverage']}
        output_rows.append(item)
        print(json.dumps({'city': city, 'counts': item['counts'], 'seconds': round(time.monotonic()-started, 2)}), flush=True)
        gc.collect()
    receipt = {'schema_version': 1, 'config_fingerprint': digest(config), 'cities': output_rows,
               'pipeline_code': {p.name: sha(p) for p in sorted(Path(__file__).parent.glob('*.py'))},
               'status': 'real_osm_sampling_plans; no_imagery_metadata_or_analysis',
               'no_binary_retention': True, 'live_api_or_model_calls': 0}
    receipt['fingerprint'] = digest(receipt)
    path = Path(output)/('real-baseline-'+receipt['fingerprint'][:20]+'.json')
    write(path, receipt)
    return path
