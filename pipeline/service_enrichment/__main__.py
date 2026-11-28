"""Fetch, build and validate the official-service supplement."""
from __future__ import annotations

import argparse
import json
from pathlib import Path

from pipeline.livability_core.sources import read
from .release import CONFIG, build, validate
from .sources import facilities, load_sources


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest='operation', required=True)
    commands.add_parser('fetch')
    builder = commands.add_parser('build')
    builder.add_argument('--cities', nargs='+', default=['all'])
    checker = commands.add_parser('validate')
    checker.add_argument('--manifest', type=Path, required=True)
    population = commands.add_parser('audit-population')
    population.add_argument('--fetch', action='store_true')
    commands.add_parser('audit-amenity-sources')
    walking = commands.add_parser('audit-walking')
    walking.add_argument('--fetch', action='store_true')
    args = parser.parse_args()
    if args.operation == 'fetch':
        config = read(CONFIG)
        sources = load_sources(config, acquire=True)
        records, counts = facilities(sources, config)
        result = {'source_files': len(sources), 'facility_records': len(records), 'counts': counts}
    elif args.operation == 'build':
        result = {'manifest': str(build(args.cities))}
    elif args.operation == 'audit-population':
        from .population_audit import audit
        result = {'population_audit': str(audit(acquire=args.fetch))}
    elif args.operation == 'audit-amenity-sources':
        from .amenity_sources import amenity_audit
        result = {'amenity_source_audit': str(amenity_audit())}
    elif args.operation == 'audit-walking':
        from .walking_audit import audit
        result = {'walking_audit': str(audit(acquire=args.fetch))}
    else:
        result = validate(args.manifest)
    print(json.dumps(result, ensure_ascii=False), flush=True)


if __name__ == '__main__':
    main()
