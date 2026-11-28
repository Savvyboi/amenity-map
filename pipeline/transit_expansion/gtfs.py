"""Civil-day scheduled opportunities, not real-time service or reliability."""
from __future__ import annotations

import csv
from datetime import date, timedelta
import io
import zipfile
from collections import defaultdict

from pipeline.livability_core.sources import active_services, seconds

WINDOWS = ((7 * 3600, 9 * 3600), (19 * 3600, 23 * 3600))


def rows(archive, name):
    if name not in archive.namelist():
        return
    with archive.open(name) as stream:
        yield from csv.DictReader(io.TextIOWrapper(stream, encoding='utf-8-sig'))


def load(path, service_date, max_uncompressed_bytes=4000000000):
    day = date.fromisoformat(service_date)
    with zipfile.ZipFile(path) as archive:
        if sum(i.file_size for i in archive.infolist()) > max_uncompressed_bytes:
            raise ValueError('Uncompressed source exceeds bound')
        agency = list(rows(archive, 'agency.txt'))
        if not agency or {r['agency_timezone'] for r in agency} != {'Europe/Helsinki'}:
            raise ValueError('Only verified Europe/Helsinki civil-day feeds supported')
        feed = list(rows(archive, 'feed_info.txt'))
        for r in feed:
            stamp = day.strftime('%Y%m%d')
            if r.get('feed_start_date') and stamp < r['feed_start_date'] or r.get('feed_end_date') and stamp > r['feed_end_date']:
                raise ValueError('Requested date outside declared feed validity')
        calendar, exceptions = list(rows(archive, 'calendar.txt')), list(rows(archive, 'calendar_dates.txt'))
        trip_rows = list(rows(archive, 'trips.txt'))
        if len({r['trip_id'] for r in trip_rows}) != len(trip_rows):
            raise ValueError('Duplicate trip identity')
        # Streaming first pass retains per-trip extrema, not a huge stop_times table.
        first, last, latest, max_time = {}, {}, {}, 0
        for r in rows(archive, 'stop_times.txt'):
            trip, seq = r['trip_id'], int(r['stop_sequence'])
            last[trip] = max(seq, last.get(trip, seq))
            value = r.get('departure_time') or r.get('arrival_time')
            if value:
                t = seconds(value)
                max_time = max(max_time, t)
                latest[trip] = max(t, latest.get(trip, t))
                if trip not in first or seq < first[trip][0]:
                    first[trip] = (seq, t)
        if max_time > 7 * 86400:
            raise ValueError('GTFS extended-hour bound exceeded')
        frequencies = defaultdict(list)
        for r in rows(archive, 'frequencies.txt'):
            start, end, headway = seconds(r['start_time']), seconds(r['end_time']), int(r['headway_secs'])
            if not 0 < headway or start >= end or r.get('exact_times', '0') not in ('', '0', '1'):
                raise ValueError('Invalid frequency interval')
            frequencies[r['trip_id']].append((start, end, headway, r.get('exact_times') == '1'))
            max_time = max(max_time, end + latest[r['trip_id']] - first[r['trip_id']][1])
        if max_time > 7 * 86400:
            raise ValueError('GTFS frequency extended-hour bound exceeded')
        for intervals in frequencies.values():
            intervals.sort()
            if any(a[1] > b[0] for a, b in zip(intervals, intervals[1:])):
                raise ValueError('Overlapping frequency intervals')
            if sum((end-start+headway-1)//headway for start,end,headway,_ in intervals) > 100000:
                raise ValueError('Frequency expansion exceeds bounded runs')
        # Look back far enough to include prior service-day 24:xx/31:xx departures.
        lookback = min(7, max_time // 86400)
        services = [active_services(calendar, exceptions, day - timedelta(days=i)) for i in range(lookback + 1)]
        active = {r['trip_id']: [i for i, svc in enumerate(services) if r['service_id'] in svc]
                  for r in trip_rows}
        active = {k: v for k, v in active.items() if v}
        if not active:
            raise ValueError('No active service on requested date; refuse unavailable-as-zero')
        stops = {r['stop_id']: {**r, 'departures': [set(), set()], 'frequency_unknown': [False, False], 'boardable_day': False}
                 for r in rows(archive, 'stops.txt') if r.get('location_type', '') in ('', '0')}
        seen = set()
        for r in rows(archive, 'stop_times.txt'):
            trip = r['trip_id']
            if trip not in active:
                continue
            seq = int(r['stop_sequence'])
            key = trip, seq
            if key in seen:
                raise ValueError('Duplicate active trip/stop sequence')
            seen.add(key)
            if r['stop_id'] not in stops or r.get('pickup_type', '0') not in ('', '0') or seq == last[trip]:
                continue
            if not r.get('departure_time'):
                raise ValueError('Missing active departure requires explicit interpolation')
            t = seconds(r['departure_time'])
            stop = stops[r['stop_id']]
            for previous in active[trip]:
                shift = previous * 86400
                identity = f'{(day - timedelta(days=previous)).isoformat()}:{trip}'
                if trip not in frequencies:
                    departure = t - shift
                    if 0 <= departure < 86400:
                        stop['boardable_day'] = True
                    for i, (start, end) in enumerate(WINDOWS):
                        if start <= departure < end:
                            stop['departures'][i].add(identity)
                else:
                    offset = t - first[trip][1]
                    for start, end, headway, exact in frequencies[trip]:
                        if exact:
                            for run in range(start, end, headway):
                                departure = run + offset - shift
                                if 0 <= departure < 86400:
                                    stop['boardable_day'] = True
                                for i, (ws, we) in enumerate(WINDOWS):
                                    if ws <= departure < we:
                                        stop['departures'][i].add(f'{identity}@{run}')
                        else:
                            # Phase is unknown: never turn expected/headway service into exact trips.
                            low, high = start + offset - shift, end + offset - shift
                            if low < 86400 and high > 0:
                                stop['boardable_day'] = True
                            for i, (ws, we) in enumerate(WINDOWS):
                                if low < we and high > ws:
                                    stop['frequency_unknown'][i] = True
        stops = {k: v for k, v in stops.items() if v['boardable_day']}
        if not stops:
            raise ValueError('No boardable civil-day stops')
        metadata = {'service_date': service_date, 'timezone': 'Europe/Helsinki', 'day_semantics': 'local civil day; prior service-day extended hours included',
                    'feed_info': feed, 'agency': agency, 'active_trip_templates': len(active), 'boardable_stops': len(stops),
                    'max_gtfs_seconds': max_time, 'prior_service_days_checked': lookback,
                    'frequency_trip_templates': len(frequencies), 'unknown_frequency_stops': sum(any(s['frequency_unknown']) for s in stops.values()),
                    'calendar_start': min((r['start_date'] for r in calendar), default=None),
                    'calendar_end': max((r['end_date'] for r in calendar), default=None)}
        return stops, metadata
