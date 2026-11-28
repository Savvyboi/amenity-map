"""Strict JSON, immutable content identities and checked read-only inputs."""
from __future__ import annotations

import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / 'data/platform-cache/street-vision'
PUBLIC = ROOT / 'public/data/street-vision'


def encoded(value):
    return (json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False) + '\n').encode()


def digest(value):
    return hashlib.sha256(encoded(value)).hexdigest()


def sha(path):
    result = hashlib.sha256()
    with Path(path).open('rb') as stream:
        for block in iter(lambda: stream.read(4 * 1024 * 1024), b''):
            result.update(block)
    return result.hexdigest()


def read(path):
    return json.loads(Path(path).read_text(encoding='utf-8'), parse_constant=lambda x: (_ for _ in ()).throw(ValueError(x)))


def rows(path):
    with Path(path).open(encoding='utf-8') as stream:
        for line in stream:
            yield json.loads(line, parse_constant=lambda x: (_ for _ in ()).throw(ValueError(x)))


def write(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    payload = encoded(value)
    if path.exists():
        if path.read_bytes() != payload:
            raise ValueError(f'Immutable output already differs: {path}')
        return
    temporary = path.with_suffix(path.suffix + '.partial')
    temporary.write_bytes(payload)
    temporary.replace(path)


def write_rows(path, values):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + '.partial')
    with temporary.open('wb') as stream:
        for value in values:
            stream.write(encoded(value))
    if path.exists() and sha(path) != sha(temporary):
        temporary.unlink()
        raise ValueError(f'Immutable rows already differ: {path}')
    temporary.replace(path)


def entry(path):
    path = Path(path)
    return {'file': path.name, 'bytes': path.stat().st_size, 'sha256': sha(path)}


def checked(path, receipt):
    path = Path(path)
    if path.stat().st_size != receipt['bytes'] or sha(path) != receipt['sha256']:
        raise ValueError(f'Input checksum/size mismatch: {path}')
    return path


def artifact(root, receipt):
    # Receipts may only address siblings: no external paths or traversal.
    if Path(receipt['file']).name != receipt['file'] or '\\' in receipt['file']:
        raise ValueError('Invalid artifact filename')
    return checked(Path(root) / receipt['file'], receipt)


def code_hash(names):
    return digest({name: sha(Path(__file__).parent/name) for name in sorted(names)})


def method_hash(config):
    import h3
    import pyproj
    import shapely
    return digest({'config': config, 'planning_code': code_hash(['io.py', 'plan.py']),
                   'walking_policy_sha256': sha(ROOT / 'pipeline/osm_geo.py'),
                   'dependencies': {'h3': h3.__version__, 'pyproj': pyproj.__version__, 'shapely': shapely.__version__}})
