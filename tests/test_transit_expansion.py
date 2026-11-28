"""GTFS calendar/civil-day/frequency and directed 400 m counting regressions."""
import csv
import io
import tempfile
import unittest
import zipfile
from pathlib import Path

from pipeline.transit_expansion.gtfs import load
from pipeline.transit_expansion.compute import at_origin
from pipeline.livability_core.compute import nearest_distances


class TransitExpansionTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)

    def feed(self, trips, times, exceptions=(), frequencies=(), calendar=None, validity=None):
        files = {
            'agency.txt': [{'agency_id': 'x', 'agency_name': 'test', 'agency_timezone': 'Europe/Helsinki'}],
            'stops.txt': [{'stop_id': key, 'stop_lat': '60.2', 'stop_lon': '24.9'} for key in ('a', 'b', 'end')],
            'trips.txt': [{'trip_id': trip, 'service_id': service} for trip, service in trips],
            'calendar.txt': calendar if calendar is not None else [{'service_id': 'daily', 'start_date': '20261101', 'end_date': '20261201',
                **{d: '1' for d in ('monday','tuesday','wednesday','thursday','friday','saturday','sunday')}}],
            'stop_times.txt': [{'trip_id': t, 'stop_id': s, 'stop_sequence': seq, 'departure_time': dep, 'pickup_type': pickup}
                               for t,s,seq,dep,pickup in times],
        }
        if exceptions:
            files['calendar_dates.txt'] = [{'service_id': s, 'date': d, 'exception_type': typ} for s,d,typ in exceptions]
        if frequencies:
            files['frequencies.txt'] = [{'trip_id': t, 'start_time': start, 'end_time': end, 'headway_secs': headway, 'exact_times': exact}
                                       for t,start,end,headway,exact in frequencies]
        if validity:
            files['feed_info.txt'] = [{'feed_start_date': validity[0], 'feed_end_date': validity[1]}]
        path = Path(self.temp.name) / 'gtfs.zip'
        with zipfile.ZipFile(path, 'w') as archive:
            for name, rows in files.items():
                if not rows:
                    continue
                stream = io.StringIO()
                writer = csv.DictWriter(stream, fieldnames=list(rows[0]))
                writer.writeheader()
                writer.writerows(rows)
                archive.writestr(name, stream.getvalue())
        return path

    def test_window_boundaries_and_trip_deduplication(self):
        path = self.feed([('loop','daily'),('late','daily')], [
            ('loop','a',1,'07:00:00','0'), ('loop','b',2,'08:59:59','0'), ('loop','end',3,'09:00:00','0'),
            ('late','a',1,'23:00:00','0'), ('late','end',2,'23:10:00','0')])
        stops, _ = load(path, '2026-11-21')
        graph = {1: [(2,100)], 2: [(1,100)]}
        rates, unknown = at_origin(graph,1,{1:[('a',0)],2:[('b',0)]},stops,300)
        self.assertEqual(rates,[0.5,0.0])
        self.assertEqual(unknown,[False,False])
        self.assertNotIn('end',stops)

    def test_calendar_exceptions_remove_and_add(self):
        path = self.feed([('removed','daily'),('added','extra')], [
            ('removed','a',1,'07:10:00','0'),('removed','end',2,'07:20:00','0'),
            ('added','b',1,'19:10:00','0'),('added','end',2,'19:20:00','0')],
            exceptions=[('daily','20261121','2'),('extra','20261121','1')])
        stops, _ = load(path,'2026-11-21')
        self.assertNotIn('a',stops)
        self.assertEqual(len(stops['b']['departures'][1]),1)

    def test_previous_service_day_extended_hours(self):
        path = self.feed([('night','daily')], [('night','a',1,'31:30:00','0'),('night','end',2,'31:40:00','0')])
        stops, meta = load(path,'2026-11-21')
        self.assertEqual(stops['a']['departures'][0],{'2026-11-20:night'})
        self.assertEqual(meta['prior_service_days_checked'],1)

    def test_exact_frequencies_expand_unique_runs(self):
        path = self.feed([('freq','daily')],[('freq','a',1,'06:00:00','0'),('freq','b',2,'06:10:00','0'),('freq','end',3,'06:20:00','0')],
                         frequencies=[('freq','07:00:00','09:00:00','1800','1')])
        stops,_ = load(path,'2026-11-21')
        self.assertEqual(len(stops['a']['departures'][0]),4)
        rates,_ = at_origin({1:[]},1,{1:[('a',0),('b',0)]},stops,300)
        self.assertEqual(rates,[2.0,0])

    def test_nonexact_frequency_window_is_null(self):
        path = self.feed([('freq','daily')],[('freq','a',1,'06:00:00','0'),('freq','end',2,'06:20:00','0')],
                         frequencies=[('freq','07:00:00','09:00:00','600','0')])
        stops,_ = load(path,'2026-11-21')
        rates,unknown = at_origin({1:[]},1,{1:[('a',0)]},stops,300)
        self.assertEqual(rates,[None,0])
        self.assertEqual(unknown,[True,False])

    def test_pickup_restriction_excludes_opportunity(self):
        path = self.feed([('x','daily')],[('x','a',1,'07:00:00','1'),('x','b',2,'07:10:00','0'),('x','end',3,'07:20:00','0')])
        stops,_ = load(path,'2026-11-21')
        self.assertNotIn('a',stops)
        self.assertIn('b',stops)

    def test_no_service_and_expired_feed_fail_closed(self):
        path = self.feed([('x','daily')],[('x','a',1,'07:00:00','0'),('x','end',2,'07:20:00','0')],validity=('20261101','20261120'))
        with self.assertRaisesRegex(ValueError,'validity'):
            load(path,'2026-11-21')
        path = self.feed([('x','daily')],[('x','a',1,'07:00:00','0'),('x','end',2,'07:20:00','0')],exceptions=[('daily','20261121','2')])
        with self.assertRaisesRegex(ValueError,'No active service|No boardable civil-day stops'):
            load(path,'2026-11-21')

    def test_prior_extended_service_when_current_calendar_has_no_service(self):
        path = self.feed([('night','daily')], [('night','a',1,'31:30:00','0'),('night','end',2,'31:40:00','0')],
                         exceptions=[('daily','20261121','2')])
        stops,_ = load(path,'2026-11-21')
        self.assertEqual(stops['a']['departures'][0],{'2026-11-20:night'})

    def test_missing_active_departure_and_duplicate_sequence_fail(self):
        for times, message in [([('x','a',1,'','0'),('x','end',2,'07:20:00','0')],'interpolation'),
                               ([('x','a',1,'07:00:00','0'),('x','b',1,'07:10:00','0'),('x','end',2,'07:20:00','0')],'Duplicate')]:
            with self.subTest(message=message):
                with self.assertRaisesRegex(ValueError,message):
                    load(self.feed([('x','daily')],times),'2026-11-21')

    def test_direction_connector_and_exact_400m_cutoff(self):
        stops = {'at': {'departures': [{'t'},set()], 'frequency_unknown':[False,False]},
                 'past': {'departures':[{'u'},set()], 'frequency_unknown':[False,False]}}
        # At 80m/min, 400 m =300sec. The connector counts toward the shed.
        graph = {1:[(2,290)],2:[]}
        mapping = {2:[('at',10),('past',10.01)]}
        self.assertEqual(at_origin(graph,1,mapping,stops,300)[0],[0.5,0])
        self.assertEqual(at_origin(graph,2,{1:[('at',0)]},stops,300)[0],[0,0])
        reverse = {1:[],2:[(1,290)]}
        self.assertEqual(nearest_distances(reverse,[(2,10)],300),{2:10,1:300})
        self.assertNotIn(1,nearest_distances(reverse,[(2,10.01)],300))


if __name__ == '__main__':
    unittest.main()
