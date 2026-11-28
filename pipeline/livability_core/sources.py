"""Immutable HTTP receipts and strict retained-cache adapters. No build-time HTTP."""
from __future__ import annotations

import csv
import hashlib
import io
import json
from datetime import date, datetime, timezone
from pathlib import Path
import zipfile

import requests

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / 'data/platform-cache/livability-core'


def sha(path):
    digest = hashlib.sha256()
    with Path(path).open('rb') as stream:
        for block in iter(lambda: stream.read(4 * 1024 * 1024), b''):
            digest.update(block)
    return digest.hexdigest()


def write(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    data = (json.dumps(value, ensure_ascii=False, allow_nan=False, sort_keys=True, separators=(',', ':')) + '\n').encode()
    path.write_bytes(data)


def read(path):
    return json.loads(Path(path).read_text(encoding='utf-8'), parse_constant=lambda x: (_ for _ in ()).throw(ValueError(x)))


def checked(path, receipt):
    path = Path(path)
    if path.stat().st_size != receipt['bytes'] or sha(path) != receipt['sha256']:
        raise ValueError(f'Source integrity failure: {path}')
    return path


def fetch(url, root=CACHE):
    key = hashlib.sha256(url.encode()).hexdigest()
    body, receipt_path = Path(root) / 'raw' / (key + '.body'), Path(root) / 'raw' / (key + '.receipt.json')
    if receipt_path.exists():
        receipt = read(receipt_path)
        return checked(body, receipt), receipt
    response = requests.get(url, timeout=120, headers={'User-Agent': 'Kotihiiri-Livability-Core/1 (offline research ETL)'})
    response.raise_for_status()
    body.parent.mkdir(parents=True, exist_ok=True)
    body.write_bytes(response.content)
    receipt = {'request': {'method': 'GET', 'url': url}, 'resolved_url': response.url,
               'fetched_at': datetime.now(timezone.utc).isoformat(), 'status': response.status_code,
               'sha256': sha(body), 'bytes': body.stat().st_size, 'content_type': response.headers.get('Content-Type'),
               'cache_file': str(body.relative_to(ROOT)).replace('\\', '/')}
    write(receipt_path, receipt)
    return body, receipt


def lipas_fetch(city, root=CACHE):
    pages, page, total = [], 1, None
    while True:
        url = f"https://api.lipas.fi/v2/sports-sites?city-codes={int(city['kunta'])}&page-size=100&statuses=active&page={page}"
        path, receipt = fetch(url, root)
        data = read(path)
        if not isinstance(data, dict) or not isinstance(data.get('items'), list):
            raise ValueError('Unexpected LIPAS v2 response')
        pages.append(receipt)
        total = data.get('pagination', {})
        if len(data['items']) < 100:
            break
        page += 1
        if page > 200:
            raise ValueError('LIPAS pagination exceeded bound')
    result = {'city': city['slug'], 'municipality_code': city['kunta'], 'pages': pages, 'last_pagination': total,
              'source': 'https://api.lipas.fi/v2/', 'license': 'CC BY 4.0', 'filter': 'active; all facility types, no claim of free/public access'}
    write(Path(root) / 'lipas' / (city['slug'] + '.json'), result)


def lipas_load(city, root=CACHE):
    receipt = read(Path(root) / 'lipas' / (city['slug'] + '.json'))
    items, seen = [], set()
    for page in receipt['pages']:
        data = read(checked(ROOT / page['cache_file'], page))
        for item in data['items']:
            if item['lipas-id'] in seen:
                raise ValueError('Duplicate LIPAS page identity')
            seen.add(item['lipas-id'])
            if item['status'] != 'active' or str(item['location']['city']['city-code']).zfill(3) != city['kunta']:
                raise ValueError('Unexpected LIPAS city/status')
            items.append(item)
    return items, receipt


def gtfs_fetch(root=CACHE):
    _, receipt = fetch('https://data.foli.fi/gtfs/gtfs.zip', root)
    write(Path(root) / 'foli.json', receipt)


def gtfs_rows(archive, name):
    if name not in archive.namelist():
        return []
    return list(csv.DictReader(io.TextIOWrapper(archive.open(name), encoding='utf-8-sig')))


def active_services(calendar, exceptions, day):
    stamp = day.strftime('%Y%m%d')
    weekday = ('monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday')[day.weekday()]
    result = {r['service_id'] for r in calendar if r['start_date'] <= stamp <= r['end_date'] and r[weekday] == '1'}
    for row in exceptions:
        if row['date'] == stamp:
            if row['exception_type'] == '1':
                result.add(row['service_id'])
            elif row['exception_type'] == '2':
                result.discard(row['service_id'])
            else:
                raise ValueError('Invalid GTFS exception')
    return result


def seconds(value):
    h, m, s = map(int, value.split(':'))
    if h < 0 or not 0 <= m < 60 or not 0 <= s < 60:
        raise ValueError('Invalid GTFS time')
    return h * 3600 + m * 60 + s


def gtfs_load(service_date, root=CACHE):
    receipt = read(Path(root) / 'foli.json')
    with zipfile.ZipFile(checked(ROOT / receipt['cache_file'], receipt)) as archive:
        if gtfs_rows(archive, 'frequencies.txt'):
            raise ValueError('Frequency-based GTFS needs explicit expansion; refuse misleading counts')
        services = active_services(gtfs_rows(archive, 'calendar.txt'), gtfs_rows(archive, 'calendar_dates.txt'), date.fromisoformat(service_date))
        trips = {r['trip_id'] for r in gtfs_rows(archive, 'trips.txt') if r['service_id'] in services}
        if not trips:
            raise ValueError('Requested date has no GTFS service; do not publish zeros')
        stops = {r['stop_id']: {**r, 'departures': [[], []]} for r in gtfs_rows(archive, 'stops.txt') if r.get('location_type', '') in ('', '0')}
        # Final trip stop is not a departure opportunity. Preserve pickup restrictions.
        rows = gtfs_rows(archive, 'stop_times.txt')
        last = {}
        for row in rows:
            if row['trip_id'] in trips:
                last[row['trip_id']] = max(last.get(row['trip_id'], -1), int(row['stop_sequence']))
        seen = set()
        for row in rows:
            if row['trip_id'] not in trips or row['stop_id'] not in stops or row.get('pickup_type', '0') not in ('', '0') or int(row['stop_sequence']) == last[row['trip_id']]:
                continue
            if not row.get('departure_time'):
                raise ValueError('Missing GTFS departure time needs interpolation; refuse silent loss')
            time = seconds(row['departure_time'])
            key = row['trip_id'], row['stop_sequence']
            if key in seen:
                raise ValueError('Duplicate GTFS trip/stop sequence')
            seen.add(key)
            for index, (start, end) in enumerate(((7*3600, 9*3600), (19*3600, 23*3600))):
                if start <= time < end:
                    stops[row['stop_id']]['departures'][index].append((row['trip_id'], time))
    return stops, {**receipt, 'service_date': service_date, 'timezone': 'Europe/Helsinki', 'active_trips': len(trips), 'license': 'CC BY 4.0'}


def retained_sources(config):
    index = ROOT / config['osm_index']
    index_receipt = read(index.parent / 'index.json')
    checked(index, index_receipt)
    bulk = read(ROOT / 'data/raw/bulk/finland/acquisition.json')
    if index_receipt['source_sha256'] != bulk['sha256']:
        raise ValueError('OSM index/source mismatch')
    land = ROOT / config['land_index']
    land_receipt = read(land.parent / 'index.json')
    checked(land, land_receipt)
    return {'osm': {'raw': bulk, 'index': index_receipt, 'license': 'ODbL 1.0', 'attribution': '© OpenStreetMap contributors'},
            'land': {'index': land_receipt, 'raw': read(ROOT / 'data/raw/bulk/land/acquisition.json'), 'license': 'ODbL 1.0'}}
