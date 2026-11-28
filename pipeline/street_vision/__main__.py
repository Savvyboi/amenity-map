"""Offline road sampling, supplied metadata selection, explicit transient adapters.

python -m pipeline.street_vision plan --cities all
python -m pipeline.street_vision select --plan <manifest> [--metadata <jsonl> --receipt <json>]
python -m pipeline.street_vision report --plan <manifest> --selection <manifest> [--contract <json>]
python -m pipeline.street_vision analyze --plan <manifest> --selection <manifest> --contract <json> --adapter <module:factory>

No built-in provider credentials, image downloader or paid model integration.
"""
from __future__ import annotations

import argparse
import importlib
import json
from pathlib import Path

from .analysis import run_batch
from .io import ROOT, CACHE, read
from .plan import build_plan, validate_plan, verify_index
from .report import build_report, validated_selection
from .select import build_selection


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest='command', required=True)
    plan = sub.add_parser('plan')
    plan.add_argument('--cities', default='all')
    plan.add_argument('--config', type=Path, default=ROOT / 'config/street-vision.v1.json')
    baseline = sub.add_parser('baseline', help='Build all six real plans plus explicit-null reports and a pinned receipt offline')
    baseline.add_argument('--config', type=Path, default=ROOT / 'config/street-vision.v1.json')
    validate = sub.add_parser('validate')
    validate.add_argument('--plan', type=Path, required=True)
    select = sub.add_parser('select')
    select.add_argument('--plan', type=Path, required=True)
    select.add_argument('--metadata', type=Path)
    select.add_argument('--receipt', type=Path)
    select.add_argument('--prior-selection', type=Path, action='append', default=[], help='Prior city selection manifests to prevent cross-city image/capture reuse')
    report = sub.add_parser('report')
    analyze = sub.add_parser('analyze')
    for command in (report, analyze):
        command.add_argument('--plan', type=Path, required=True)
        command.add_argument('--selection', type=Path, required=True)
        command.add_argument('--contract', type=Path, required=command is analyze)
    analyze.add_argument('--adapter', required=True, help='Explicit local module:factory returning fetch_bytes/analyze methods; no automatic model')
    analyze.add_argument('--max-images', type=int, default=100)
    analyze.add_argument('--results-dir', type=Path, default=CACHE/'results')
    args = parser.parse_args()
    if args.command == 'plan':
        config = read(args.config)
        index = verify_index(config)  # checksum once for the batch
        cities = config['cities'] if args.cities == 'all' else args.cities.split(',')
        for city in cities:
            path = build_plan(city, config, index)
            print(json.dumps({'city': city, 'plan': str(path), 'counts': read(path)['counts']}), flush=True)
    elif args.command == 'validate':
        plan = validate_plan(args.plan)
        print(json.dumps({'validated': str(args.plan), 'counts': plan['counts']}))
    elif args.command == 'select':
        if bool(args.metadata) != bool(args.receipt):
            parser.error('--metadata and --receipt must be supplied together')
        print(build_selection(args.plan, args.metadata, args.receipt, prior_selections=args.prior_selection))
    elif args.command == 'report':
        print(build_report(args.plan, args.selection, read(args.contract) if args.contract else None))
    elif args.command == 'analyze':
        contract = read(args.contract)
        if not 1 <= args.max_images <= 10000:
            parser.error('--max-images must be between 1 and 10000')
        module, factory = args.adapter.split(':', 1)
        def adapter_factory():
            return getattr(importlib.import_module(module), factory)()
        print(json.dumps(run_batch(args.plan, args.selection, contract, adapter_factory, args.max_images, cache=args.results_dir)))
    elif args.command == 'baseline':
        from .baseline import build_baseline
        print(build_baseline(read(args.config)))


if __name__ == '__main__':
    main()
