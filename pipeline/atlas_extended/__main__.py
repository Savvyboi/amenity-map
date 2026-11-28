import argparse
import json
from .acquire import acquire
from .build import BASE, CONFIG, OUT, build
from .sources import CACHE, discover
from .validate import validate


def main():
    parser = argparse.ArgumentParser(description='Independent cached Atlas extension (never changes shared pointers)')
    parser.add_argument('command', choices=['discover', 'fetch', 'build', 'validate'])
    parser.add_argument('--cache-dir', default=CACHE)
    parser.add_argument('--out-dir', default=OUT)
    parser.add_argument('--baseline-dir', default=BASE)
    parser.add_argument('--config', default=CONFIG)
    parser.add_argument('--offline', action='store_true', help='Require every source response in the verified cache')
    parser.add_argument('--manifest', help='Explicit immutable extension manifest for validation')
    args = parser.parse_args()
    if args.command == 'discover':
        result = discover(args.cache_dir, args.offline)
    elif args.command == 'fetch':
        acquired = acquire(args.cache_dir, args.offline)
        result = {'tables': list(acquired['tables']), 'response_count': sum(len(t['responses']) for t in acquired['tables'].values())}
    elif args.command == 'build':
        result = build(args.cache_dir, args.out_dir, args.baseline_dir, args.config)
        result['acceptance'] = validate(result['manifest'], args.cache_dir, args.baseline_dir, args.config)
    else:
        if not args.manifest:
            parser.error('validate requires --manifest; this extension has no mutable current pointer')
        result = validate(args.manifest, args.cache_dir, args.baseline_dir, args.config)
    print(json.dumps(result, indent=2, ensure_ascii=True))


if __name__ == '__main__':
    main()
