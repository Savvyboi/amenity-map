"""Measure selected map releases separately from the development workspace.

Only local, manifest-referenced files count as serving data. Sizes are logical
on-disk bytes, not browser downloads or filesystem allocation. --verify hashes
every pinned file; manifest hashes are always checked before following links.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import shutil
from collections import Counter
from pathlib import Path
from urllib.parse import unquote, urlsplit


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--verify', action='store_true', help='Hash all pinned payloads as well as manifests')
    parser.add_argument('--skip-workspace', action='store_true', help='Skip development-directory inventory')
    parser.add_argument('--check-budget', action='store_true', help='Exit with status 2 if the declared hosting storage budget is exceeded')
    parser.add_argument('--other-cloudflare-bytes', type=int, help='Measured stored bytes for all other data in the Cloudflare account, excluding the selected map union')
    args = parser.parse_args()
    if args.other_cloudflare_bytes is not None and args.other_cloudflare_bytes < 0:
        parser.error('--other-cloudflare-bytes must be non-negative')
    root = Path(__file__).resolve().parent.parent
    policy = json.loads((root / 'config/production-budget.v1.json').read_text(encoding='utf-8'))
    public = (root / 'public').resolve()
    entries: dict[Path, dict] = {}
    groups: dict[str, set[Path]] = {}

    def referenced(base: Path, url: str) -> Path:
        parsed = urlsplit(url)
        if parsed.scheme or parsed.netloc or parsed.query or parsed.fragment:
            raise ValueError(f'Expected local artifact reference: {url}')
        path = (base / unquote(parsed.path)).resolve()
        if not path.is_relative_to(public):
            raise ValueError(f'Artifact escapes public root: {url}')
        return path

    def add(path: Path, group: str, pin: dict | None = None, *, manifest=False):
        path = path.resolve()
        if not path.is_relative_to(public):
            raise ValueError(f'Artifact escapes public root: {path}')
        size = path.stat().st_size
        if pin is not None and size != pin['bytes']:
            raise ValueError(f'Byte pin mismatch: {path}')
        entry = entries.setdefault(path, {'bytes': size, 'sha256': None})
        if pin and entry['sha256'] and entry['sha256'] != pin['sha256']:
            raise ValueError(f'Conflicting SHA-256 pins: {path}')
        if pin:
            entry['sha256'] = pin['sha256']
        groups.setdefault(group, set()).add(path)
        if pin and (manifest or args.verify) and not entry.get('verified'):
            with path.open('rb') as source:
                digest = hashlib.file_digest(source, 'sha256').hexdigest()
            if digest != pin['sha256']:
                raise ValueError(f'SHA-256 pin mismatch: {path}')
            entry['verified'] = True
        return json.loads(path.read_text(encoding='utf-8')) if manifest else None

    def ref(base: Path, item: dict, group: str, *, manifest=False):
        path = referenced(base, item['url'])
        return path, add(path, group, item, manifest=manifest)

    def amenity(path: Path, group: str, pin: dict | None = None):
        data = add(path, group, pin, manifest=True)
        if data.get('kind') == 'regional_catalog':
            ref(path.parent, data['municipalities'], group)
            for region in data['regions']:
                item = region['manifest']
                amenity(referenced(path.parent, item['url']), group, item)
        else:
            for item in data['artifacts'].values():
                ref(path.parent, item, group)
        return data

    for name, group in [('regions', 'amenity'), ('walking-pilot', 'legacy_pilot')]:
        path = public / 'data' / name / 'current.json'
        pointer = add(path, group, manifest=True)
        amenity(referenced(path.parent, pointer['manifest_url']), group)

    editions = {}
    candidate = None
    for name, group in [('candidate', 'platform_candidate'), ('current', 'platform_previous')]:
        path = public / 'data/platform-live' / f'{name}.json'
        pointer = add(path, group, manifest=True)
        manifest_path = referenced(path.parent, pointer['manifest_url'])
        data = add(manifest_path, group, pointer, manifest=True)
        editions[name] = data['release_id']
        if name == 'candidate':
            candidate = data
        base = manifest_path.parent
        for item in [item for domain in data['domains'] for item in domain['artifacts']] + data.get('evidence', []) + ([data['search_index']] if data.get('search_index') else []):
            ref(base, item, group)
        for domain in data['domains']:
            for source in domain.get('vector_tiles', []):
                for item in [source, *source['indexes'], *source.get('evidence_index', {}).values()]:
                    ref(base, item, group)
        if data.get('atlas_workspace'):
            sidecar_path, sidecar = ref(base, data['atlas_workspace']['manifest'], group, manifest=True)
            for item in sidecar['artifacts']:
                ref(sidecar_path.parent, item, group)

    def total(paths):
        return sum(entries[path]['bytes'] for path in paths)

    live = groups['amenity'] | groups['platform_candidate']
    retained = set().union(*groups.values())
    archives = [source for domain in candidate['domains'] for source in domain.get('vector_tiles', [])]
    cities = json.loads((root / 'config/livability-cities.json').read_text(encoding='utf-8'))['cities']
    enriched_codes = {city['kunta'] for city in cities if city['tier'] == 'enriched'}
    limits = policy['storage']
    checks = {
        'active_map': {'bytes': total(live), 'max_bytes': limits['active_map_data_max_bytes']},
        'retained_map': {'bytes': total(retained), 'max_bytes': limits['retained_map_data_max_bytes']},
    }
    for check in checks.values():
        check['passed'] = check['bytes'] <= check['max_bytes']
        check['headroom_bytes'] = check['max_bytes'] - check['bytes']
    account_bytes = None if args.other_cloudflare_bytes is None else total(retained) + args.other_cloudflare_bytes
    checks['cloudflare_account'] = {
        'bytes': account_bytes,
        'other_declared_bytes': args.other_cloudflare_bytes,
        'max_bytes': limits['cloudflare_account_target_max_bytes'],
        'passed': None if account_bytes is None else account_bytes <= limits['cloudflare_account_target_max_bytes'],
        'status': 'unverified: other account storage not supplied' if account_bytes is None else 'checked against caller-supplied storage measurement',
        'other_account_headroom_bytes': limits['cloudflare_account_target_max_bytes'] - total(retained),
    }
    report = {
        'schema_version': 1,
        'measurement': 'Logical file bytes. Selected releases deduplicated by resolved path; not HTTP transfer, RAM, or full-feature completion.',
        'releases': editions,
        'validation': {'all_referenced_files_exist': True, 'byte_pins_checked': True, 'pinned_manifest_sha256_checked': True, 'all_payload_sha256_checked': args.verify},
        'groups': {group: {'files': len(paths), 'bytes': total(paths)} for group, paths in groups.items()},
        'selected_live': {'files': len(live), 'bytes': total(live)},
        'live_plus_previous_and_pilot': {'files': len(retained), 'bytes': total(retained)},
        'platform_candidate_and_previous': {'files': len(groups['platform_candidate'] | groups['platform_previous']), 'bytes': total(groups['platform_candidate'] | groups['platform_previous'])},
        'livability_pmtiles': {'cities': len(archives), 'bytes': sum(source['bytes'] for source in archives), 'largest_city_bytes': max(source['bytes'] for source in archives)},
        'future_scope': {'amenity_municipalities': 100, 'atlas': 'national postal areas', 'livability_cities': len(cities), 'enriched_cities': len(enriched_codes)},
        'hosting_policy': policy,
        'storage_budget': checks,
        'declared_storage_budget_passed': all(check['passed'] is not False for check in checks.values()),
        'whole_account_free_tier_verified': False,
        'planning_allowances_not_measurements': {
            'build_workspace_excluding_retained_imagery_bytes': [100_000_000_000, 200_000_000_000],
            'assumptions': ['Existing 100 amenity municipalities, national Atlas, 20 livability cities with six enriched cities', 'Storage targets are constraints, not measured sizes of future features', 'No hosted photo binaries, raw rasters, development archives or user uploads', 'Whole-account free-tier fit also requires live storage and operation usage; a local byte check cannot verify that'],
        },
    }
    if not args.skip_workspace:
        sizes = Counter()
        files = 0
        for base, dirs, names in os.walk(root, followlinks=False):
            dirs[:] = [name for name in dirs if name != '.git' and not (Path(base) / name).is_symlink()]
            for name in names:
                path = Path(base) / name
                if path.is_symlink():
                    continue
                sizes[path.relative_to(root).parts[0]] += path.stat().st_size
                files += 1
        report['workspace'] = {'excludes': ['.git directories', 'symbolic links'], 'files': files, 'bytes': sum(sizes.values()), 'top_level_bytes': dict(sizes.most_common()), 'disk_free_bytes': shutil.disk_usage(root).free}
    output = root / 'artifacts/storage-audit.json'
    output.parent.mkdir(exist_ok=True)
    output.write_text(json.dumps(report, indent=2) + '\n', encoding='utf-8')
    print(json.dumps(report, indent=2))
    if args.check_budget and not report['declared_storage_budget_passed']:
        raise SystemExit(2)


if __name__ == '__main__':
    main()
