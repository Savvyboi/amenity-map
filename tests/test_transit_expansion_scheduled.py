"""Matched civil day and publication identity regression fixtures."""
import csv
import io
import unittest
import zipfile

from pipeline.transit_expansion.national import ROUTE_TYPES, add_trip, stop_time_groups
from pipeline.transit_expansion.scheduled import FIELDS, coverage, validate_row


def stop_time(seq, stop, departure, pickup='0', booking=''):
    return (str(seq), stop, departure, '', pickup, booking, '', '')


class MatchedServiceDayTests(unittest.TestCase):
    def setUp(self):
        self.stops = {}
        self.coordinates = {name: {'stop_lon': 24.0, 'stop_lat': 60.0} for name in ('a', 'b', 'c', 'terminal')}

    def test_terminal_restrictions_and_exclusive_window_ends(self):
        add_trip(self.stops, self.coordinates, 'am', [0], [
            stop_time(7, 'terminal', '07:59:00'), stop_time(1, 'a', '07:00:00'),
            stop_time(2, 'b', '09:00:00'), stop_time(3, 'c', '07:30:00', pickup='1'),
            stop_time(4, 'c', '07:30:00', booking='phone'),
        ])
        self.assertEqual(self.stops['a']['departures'], [{'0:am'}, set()])
        self.assertEqual(self.stops['b']['departures'], [set(), set()])
        self.assertEqual(set(self.stops), {'a', 'b'})

    def test_morning_evening_and_prior_service_day_identity(self):
        add_trip(self.stops, self.coordinates, 'overnight', [0, 1], [
            stop_time(1, 'a', '31:00:00'), stop_time(2, 'b', '43:00:00'),
            stop_time(3, 'c', '47:00:00'), stop_time(4, 'terminal', '48:00:00'),
        ])
        self.assertEqual(self.stops['a']['departures'], [{'1:overnight'}, set()])
        self.assertEqual(self.stops['b']['departures'], [set(), {'1:overnight'}])
        self.assertEqual(self.stops['c']['departures'], [set(), set()])

    def test_missing_departure_and_duplicate_sequence_fail_closed(self):
        with self.assertRaisesRegex(ValueError, 'lacks scheduled departure'):
            add_trip(self.stops, self.coordinates, 'missing', [0], [
                stop_time(1, 'a', ''), stop_time(2, 'terminal', '08:00:00'),
            ])
        with self.assertRaisesRegex(ValueError, 'Duplicate stop sequence'):
            add_trip(self.stops, self.coordinates, 'duplicate', [0], [
                stop_time(1, 'a', '07:00:00'), stop_time(1, 'b', '07:10:00'),
            ])

    def test_reviewed_local_network_keeps_express_and_excludes_school_or_demand_only(self):
        self.assertIn('702', ROUTE_TYPES)  # HSL ordinary express buses in the selected network.
        self.assertTrue({'712', '715'}.isdisjoint(ROUTE_TYPES))

    def test_selected_trip_must_have_exactly_one_group(self):
        for ids, error in [(['a', 'x', 'a'], 'split stop_times'), (['x'], 'lacks stop_times')]:
            with self.subTest(error=error):
                body = io.StringIO()
                writer = csv.writer(body)
                writer.writerow(('trip_id', 'stop_sequence', 'stop_id', 'departure_time', 'arrival_time', 'pickup_type'))
                writer.writerows((trip_id, 1, 'stop', '07:00:00', '07:00:00', '0') for trip_id in ids)
                with zipfile.ZipFile(io.BytesIO(), 'w') as archive:
                    archive.writestr('stop_times.txt', body.getvalue())
                    with self.assertRaisesRegex(ValueError, error):
                        list(stop_time_groups(archive, {'a'}))


class ScheduledPublicationTests(unittest.TestCase):
    def row(self, origin, values, distance_status, rate_status):
        return {'id': '091:test', 'municipality_code': '091', 'spatial_resolution': 'h3_r9',
                'raw': dict(zip(FIELDS, values)),
                'evidence': {'operator': 'hsl', 'network_origin_node': origin,
                             'distance_status': distance_status, 'morning_status': rate_status, 'evening_status': rate_status}}

    def test_zero_and_censoring_are_independent_of_unavailable_origin(self):
        zero = self.row(7, (None, 0, 0), 'no_connected_boardable_stop_within_15_min', 'observed_schedule')
        absent = self.row(None, (None, None, None), 'no_origin', 'no_origin')
        validate_row(zero, zero, 'hsl')
        validate_row(absent, absent, 'hsl')
        self.assertEqual(coverage([zero, absent])['h3_r9'][FIELDS[1]], {'total': 2, 'valid': 1, 'zero': 1})
        with self.assertRaisesRegex(ValueError, 'Incorrect local operator'):
            validate_row(zero, absent, 'hsl')

    def test_positive_rate_needs_400_m_stop_and_whole_count(self):
        for distance, rate, error in [(5.1, 1, '400 m'), (1, 0.2, 'exact scheduled trip count')]:
            row = self.row(7, (distance, rate, 0), 'within_15_min', 'observed_schedule')
            with self.subTest(error=error), self.assertRaisesRegex(ValueError, error):
                validate_row(row, row, 'hsl')
