"""Optional pinned Zopfli fallback; output remains ordinary native gzip MVT."""
import gzip
import hashlib
import importlib
import json
from pathlib import Path
import sys
from concurrent.futures import ProcessPoolExecutor

ROOT = Path(__file__).resolve().parents[2]
_compress = None


def initialize(receipt_path):
    global _compress
    receipt = json.loads(Path(receipt_path).read_text('utf8'))
    tool = (ROOT / receipt['tool_directory']).resolve()
    if not tool.is_relative_to(ROOT / 'data/platform-cache/tools') or receipt['name'] != 'zopfli' or receipt['version'] != '0.4.3' or receipt['license'] != 'Apache-2.0':
        raise ValueError('Unaccepted compressor installation')
    for name, pin in receipt['files'].items():
        path = (tool / name).resolve()
        if not path.is_relative_to(tool):
            raise ValueError('Compressor receipt path escapes its installation')
        payload = path.read_bytes()
        if len(payload) != pin['bytes'] or hashlib.sha256(payload).hexdigest() != pin['sha256']:
            raise ValueError('Pinned compressor bytes changed')
    sys.path.insert(0, str(tool))
    module = importlib.import_module('zopfli')
    if module.__version__ != receipt['version'] or not Path(module.__file__).resolve().is_relative_to(tool):
        raise ValueError('Compressor resolves to an unexpected version/path')
    _compress = importlib.import_module('zopfli.gzip').compress


def compress_checked(previous):
    raw = gzip.decompress(previous)
    packed = _compress(raw, numiterations=1)
    if gzip.decompress(packed) != raw:
        raise ValueError('Lossless gzip roundtrip failed')
    return packed if len(packed) < len(previous) else previous


def fallback(entries, receipt_path, workers=4):
    if not 1 <= workers <= 4:
        raise ValueError('Compressor worker count must be bounded to 1..4')
    # Preserve content deduplication: identical MVT bodies get identical gzip.
    unique = list(dict.fromkeys(body for _, body in entries))
    if workers == 1:
        initialize(receipt_path)
        packed = [compress_checked(body) for body in unique]
    else:
        with ProcessPoolExecutor(max_workers=workers, initializer=initialize, initargs=(str(receipt_path),)) as pool:
            packed = list(pool.map(compress_checked, unique, chunksize=8))
    mapping = dict(zip(unique, packed, strict=True))
    return [(identity, mapping[body]) for identity, body in entries]
