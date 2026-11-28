"""Bounded resumable acquisition. Offline builds only consume hash-pinned bytes."""
from __future__ import annotations

from datetime import datetime, timezone
import hashlib
from pathlib import Path
import zipfile

import requests

from pipeline.livability_core.sources import ROOT, read, write, sha, checked

CACHE = ROOT / 'data/platform-cache/transit-expansion'


def acquire(url, max_bytes, cache=CACHE):
    key = hashlib.sha256(url.encode()).hexdigest()
    folder = Path(cache) / 'raw'
    folder.mkdir(parents=True, exist_ok=True)
    receipt_path = folder / (key + '.receipt.json')
    body = folder / (key + '.body')
    if receipt_path.exists():
        receipt = read(receipt_path)
        if receipt['bytes'] > max_bytes:
            raise ValueError('Cached source exceeds download byte bound')
        return checked(body, receipt), receipt
    partial = folder / (key + '.part')
    state_path = folder / (key + '.partial.json')
    state = read(state_path) if state_path.exists() else {}
    offset = partial.stat().st_size if partial.exists() else 0
    headers = {'User-Agent': 'Kotihiiri-Transit-Expansion/1 (offline research ETL)', 'Accept-Encoding': 'identity'}
    if offset and state.get('etag'):
        headers.update({'Range': f'bytes={offset}-', 'If-Range': state['etag']})
    else:
        offset = 0
    with requests.get(url, headers=headers, stream=True, timeout=(30, 120)) as response:
        response.raise_for_status()
        if response.status_code == 206:
            if not offset or not response.headers.get('Content-Range', '').startswith(f'bytes {offset}-'):
                raise ValueError('Invalid resume response')
            if response.headers.get('ETag') != state.get('etag'):
                raise ValueError('Source changed during resume')
        else:
            offset = 0  # Server ignored Range, or source changed: replace partial safely.
        if offset + int(response.headers.get('Content-Length', 0)) > max_bytes:
            raise ValueError('Source exceeds download byte bound')
        write(state_path, {'url': url, 'etag': response.headers.get('ETag'), 'resolved_url': response.url})
        total = offset
        with partial.open('ab' if offset else 'wb') as stream:
            for block in response.iter_content(1024 * 1024):
                total += len(block)
                if total > max_bytes:
                    raise ValueError('Source exceeds download byte bound')
                stream.write(block)
        expected = response.headers.get('Content-Length')
        if expected and total != offset + int(expected):
            raise ValueError('Truncated download; partial retained for resume')
        partial.replace(body)
        receipt = {'request': {'method': 'GET', 'url': url}, 'resolved_url': response.url,
                   'fetched_at': datetime.now(timezone.utc).isoformat(), 'status': response.status_code,
                   'etag': response.headers.get('ETag'), 'last_modified': response.headers.get('Last-Modified'),
                   'sha256': sha(body), 'bytes': total,
                   'cache_file': body.relative_to(ROOT).as_posix()}
        write(receipt_path, receipt)
    return body, receipt


def fetch(config):
    # Retain official terms alongside the raw package, never deploy these source bodies.
    _, terms = acquire(config['official_source_page'], 5000000)
    body, receipt = acquire(config['gtfs_url'], config['max_download_bytes'])
    with zipfile.ZipFile(body) as archive:
        if sum(i.file_size for i in archive.infolist()) > config['max_uncompressed_bytes']:
            raise ValueError('Uncompressed source exceeds bound')
        if archive.testzip():
            raise ValueError('Corrupt GTFS archive')
    acquisition = {'operator': config['operator'], 'license': config['license'],
                   'official_source_page': config['official_source_page'], 'terms_receipt': terms,
                   'gtfs': receipt, 'attribution': '© HSL ' + receipt['fetched_at'][:10]}
    write(CACHE / 'acquisition.json', acquisition)
    return acquisition
