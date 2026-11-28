"""Extract matched-day local networks from a pinned Fintraffic national feed."""
from __future__ import annotations

from collections import Counter, defaultdict
import csv
from datetime import date, timedelta
import io
import math
import zipfile

from pipeline.livability_core.sources import active_services, seconds
from .gtfs import WINDOWS, rows

DAY_SECONDS = 86_400
PRIOR_DAYS = 6
# HSL codes ordinary scheduled express buses as 702. The separately reviewed
# local-network prefix excludes separate national coach packages.
ROUTE_TYPES = {'0', '1', '2', '3', '4', '102', '109', '701', '702', '704', '900', '1002'}
STOP_COLUMNS = ('trip_id', 'stop_sequence', 'stop_id', 'departure_time', 'arrival_time',
                'pickup_type', 'pickup_booking_rule_id', 'start_pickup_drop_off_window',
                'end_pickup_drop_off_window')


def stop_time_groups(archive, eligible_trips):
    """One streaming pass through the national table; fail on a split chosen trip."""
    with archive.open('stop_times.txt') as stream:
        table = csv.reader(io.TextIOWrapper(stream, encoding='utf-8-sig'))
        header = next(table)
        columns = tuple(header.index(name) if name in header else None for name in STOP_COLUMNS)
        if None in columns[:6]:
            raise ValueError('Missing fixed-stop schedule fields')
        seen = set()
        current = None
        group = []
        for row in table:
            trip_id = row[columns[0]]
            if trip_id != current:
                if group:
                    yield current, group
                    group = []
                current = trip_id
                if trip_id in seen:
                    raise ValueError(f'Selected trip appears in split stop_times groups: {trip_id}')
                selected = trip_id in eligible_trips
                if selected:
                    seen.add(trip_id)
            if selected:
                group.append(tuple(row[index] if index is not None else '' for index in columns[1:]))
        if group:
            yield current, group
        if set(eligible_trips) != seen:
            raise ValueError('Active selected trip lacks stop_times')


def add_trip(stops, stop_coordinates, trip_id, offsets, group):
    """Retain ordinary fixed-stop boarding and deduplicate by civil/service date and trip."""
    sequences = [int(row[0]) for row in group]
    if len(sequences) != len(set(sequences)):
        raise ValueError(f'Duplicate stop sequence: {trip_id}')
    terminal = max(sequences)
    summary = Counter()
    for sequence, stop_id, departure, arrival, pickup, booking, first_window, last_window in group:
        stamp = departure or arrival
        if stamp:
            elapsed = seconds(stamp)
            if elapsed >= (PRIOR_DAYS + 1) * DAY_SECONDS:
                raise ValueError('Extended time exceeds lookback bound')
            summary['max_gtfs_seconds'] = max(summary['max_gtfs_seconds'], elapsed)
        if int(sequence) == terminal or pickup not in ('', '0') or booking or first_window or last_window:
            continue
        if stop_id not in stop_coordinates:
            raise ValueError(f'Boardable trip uses an unknown or non-platform stop: {trip_id}/{stop_id}')
        if not departure:
            raise ValueError(f'Boardable stop lacks scheduled departure: {trip_id}/{stop_id}')
        for offset in offsets:
            clock = elapsed - offset * DAY_SECONDS
            if 0 <= clock < DAY_SECONDS:
                stop = stops.setdefault(stop_id, {
                    **stop_coordinates[stop_id], 'departures': [set(), set()],
                    'frequency_unknown': [False, False],
                })
                summary['civil_boardable_stop_times'] += 1
                for i, (start, end) in enumerate(WINDOWS):
                    if start <= clock < end:
                        stop['departures'][i].add(f'{offset}:{trip_id}')
    return summary


def load_national(path, config):
    day = date.fromisoformat(config['service_date'])
    days = [day - timedelta(days=i) for i in range(PRIOR_DAYS + 1)]
    civil = config['civil_period']
    if (civil['timezone'] != 'Europe/Helsinki' or days[-1] < date.fromisoformat(civil['stable_from'])
            or day + timedelta(days=1) > date.fromisoformat(civil['stable_through'])):
        raise ValueError('Civil-day matching outside the pinned stable UTC-offset period is unverified')
    with zipfile.ZipFile(path) as archive:
        files = archive.infolist()
        if len({item.filename for item in files}) != len(files) or sum(item.file_size for item in files) > config['max_uncompressed_bytes']:
            raise ValueError('Duplicate national archive filename or uncompressed bound exceeded')
        if next(rows(archive, 'frequencies.txt'), None) is not None:
            raise ValueError('Frequency-based national feed needs explicit trip expansion')
        feed, = rows(archive, 'feed_info.txt')
        if feed['feed_version'] != config['source_version']:
            raise ValueError('Unexpected Fintraffic edition')
        stamp = day.strftime('%Y%m%d')
        if (feed.get('feed_start_date') and stamp < feed['feed_start_date']
                or feed.get('feed_end_date') and stamp > feed['feed_end_date']):
            raise ValueError('Selected day outside feed validity')
        calendar = list(rows(archive, 'calendar.txt'))
        day_keys = {d.strftime('%Y%m%d') for d in days}
        exceptions = [row for row in rows(archive, 'calendar_dates.txt') if row['date'] in day_keys]
        service_days = defaultdict(list)
        for i, service_day in enumerate(days):
            for service in active_services(calendar, exceptions, service_day):
                service_days[service].append(i)
        agencies = {row['agency_id']: row for row in rows(archive, 'agency.txt')}
        routes = {row['route_id']: row for row in rows(archive, 'routes.txt')}
        networks = config['networks']
        stops = {prefix: {} for prefix in networks}
        observed = {prefix: {'route_ids': set(), 'trips': Counter(), 'stop_times': Counter()}
                    for prefix in networks}
        trip_index = {}
        excluded = defaultdict(Counter)
        for row in rows(archive, 'trips.txt'):
            trip_id = row['trip_id']
            prefix, _separator, _suffix = trip_id.partition('_')
            offsets = service_days.get(row['service_id'])
            if prefix not in networks or not offsets:
                continue
            route = routes[row['route_id']]
            if route['route_type'] not in ROUTE_TYPES:
                excluded[prefix][route['route_type']] += int(0 in offsets)
                continue
            if trip_id in trip_index or agencies[route['agency_id']]['agency_timezone'] != 'Europe/Helsinki':
                raise ValueError(f'Duplicate or unsupported trip: {trip_id}')
            trip_index[trip_id] = (prefix, row['route_id'], offsets)
        coordinates = {}
        for row in rows(archive, 'stops.txt'):
            if row.get('location_type', '') not in ('', '0'):
                continue
            lon, lat = float(row['stop_lon']), float(row['stop_lat'])
            if not math.isfinite(lon) or not math.isfinite(lat) or not (-180 <= lon <= 180 and -90 <= lat <= 90):
                raise ValueError('Invalid GTFS stop coordinates')
            if row['stop_id'] in coordinates:
                raise ValueError('Duplicate boardable stop identity')
            coordinates[row['stop_id']] = {'stop_lon': lon, 'stop_lat': lat}
        for trip_id, group in stop_time_groups(archive, trip_index):
            prefix, route_id, offsets = trip_index[trip_id]
            result = add_trip(stops[prefix], coordinates, trip_id, offsets, group)
            record = observed[prefix]
            record['trips']['service_date_templates'] += int(0 in offsets)
            if not result['civil_boardable_stop_times']:
                continue
            record['route_ids'].add(route_id)
            record['trips']['civil_boardable_templates'] += 1
            record['stop_times']['civil_boardable_stop_times'] += result['civil_boardable_stop_times']
            record['stop_times']['max_gtfs_seconds'] = max(
                record['stop_times']['max_gtfs_seconds'], result['max_gtfs_seconds'])
    summaries = {}
    for prefix, entry in networks.items():
        observed_routes = [routes[route_id] for route_id in sorted(observed[prefix]['route_ids'])]
        examples = [route for route in observed_routes if route['agency_id'] == entry['agency']
                    and route['route_short_name'] == entry['known_route']]
        if not examples or not stops[prefix]:
            raise ValueError(f'Missing active local network or reviewed route marker: {prefix}, {entry["id"]}')
        agency_ids = sorted({route['agency_id'] for route in observed_routes})
        summaries[prefix] = {
            'network': entry, 'trip_id_prefix': prefix,
            'agencies': [agencies[agency_id] for agency_id in agency_ids],
            'matched_route_examples': [{key: row[key] for key in
                                        ('route_id', 'agency_id', 'route_short_name', 'route_long_name', 'route_type')}
                                       for row in examples],
            'route_ids': [route['route_id'] for route in observed_routes],
            'route_types': dict(Counter(route['route_type'] for route in observed_routes)),
            'excluded_route_type_templates': dict(excluded[prefix]),
            'boardable_stops': len(stops[prefix]), **observed[prefix]['trips'], **observed[prefix]['stop_times'],
        }
    return stops, {'feed_info': feed, 'selected_networks': summaries, 'prior_service_days_checked': PRIOR_DAYS}
