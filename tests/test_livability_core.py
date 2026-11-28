"""Semantics and failure modes, independent of live provider availability."""
import tempfile
import unittest
import copy
import json
from datetime import date
from pathlib import Path

from shapely import LineString, STRtree
from shapely.geometry import box

from pipeline.livability_core.sources import active_services, seconds, checked, sha
from pipeline.livability_core.compute import nearest_distances, line_stats, speed_value, lipas_places
from pipeline.livability_core.__main__ import normalize, calibrate
from pipeline.livability_core.__main__ import export, validate, DEFINITIONS, MISSING
from pipeline.livability_core.sources import read, write


class SourceTests(unittest.TestCase):
    def test_gtfs_calendar_exceptions_override_weekly_service(self):
        calendar = [{'service_id': 'weekday', 'start_date': '20260101', 'end_date': '20261231', 'friday': '1'}]
        exceptions = [{'service_id': 'weekday', 'date': '20261120', 'exception_type': '2'},
                      {'service_id': 'special', 'date': '20261120', 'exception_type': '1'}]
        self.assertEqual(active_services(calendar, exceptions, date(2026, 11, 20)), {'special'})

    def test_gtfs_times_allow_after_midnight_without_wrapping(self):
        self.assertEqual(seconds('25:15:00'), 90900)
        with self.assertRaises(ValueError):
            seconds('23:70:00')

    def test_retained_source_tampering_fails(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / 'raw'
            path.write_bytes(b'original')
            receipt = {'bytes': path.stat().st_size, 'sha256': sha(path)}
            checked(path, receipt)
            path.write_bytes(b'modified')
            with self.assertRaisesRegex(ValueError, 'integrity'):
                checked(path, receipt)


class NetworkTests(unittest.TestCase):
    def test_lipas_elevation_does_not_break_2d_network_connectors(self):
        items = [{'lipas-id': 1, 'type': {'type-code': 1370}, 'location': {'geometries': {'features': [
            {'geometry': {'type': 'Point', 'coordinates': [22.26, 60.48, 12]}}]}}}]
        place = lipas_places(items)[0]
        self.assertFalse(place['geometry'].has_z)
        self.assertGreater(place['geometry'].x, 200000)

    def test_reverse_routing_obeys_one_way_and_censors_unreachable(self):
        # Forward: A -> B -> C, isolated D. Reverse propagation from C.
        reverse = {'A': [], 'B': [('A', 30)], 'C': [('B', 60)], 'D': []}
        self.assertEqual(nearest_distances(reverse, [('C', 10)], 100), {'C': 10, 'B': 70, 'A': 100})
        self.assertNotIn('A', nearest_distances(reverse, [('C', 10)], 99))
        self.assertNotIn('D', nearest_distances(reverse, [('C', 0)]))
        self.assertEqual(nearest_distances(reverse, [('A', 0)]), {'A': 0})

    def test_projected_length_clipping_and_known_tag_denominators(self):
        roads = [
            {'geometry': LineString([(-50, 10), (150, 10)]), 'tags': {'highway': 'footway', 'lit': 'yes'}},
            {'geometry': LineString([(0, 30), (100, 30)]), 'tags': {'highway': 'path'}},
            {'geometry': LineString([(0, 50), (100, 50)]), 'tags': {'highway': 'residential', 'lit': 'no', 'maxspeed': '30'}},
            {'geometry': LineString([(0, 70), (100, 70)]), 'tags': {'highway': 'residential', 'maxspeed': '50'}},
        ]
        result = line_stats(box(0, 0, 100, 100), roads, STRtree([r['geometry'] for r in roads]))
        self.assertAlmostEqual(result['walk_km_km2'], 40)
        self.assertEqual(result['mapped_lit_pct'], 50)
        self.assertEqual(result['lit_tag_coverage_pct'], 50)
        self.assertEqual(result['pedestrian_pct'], 50)
        self.assertEqual(result['low_speed_pct'], 50)
        self.assertEqual(result['speed_tag_coverage_pct'], 100)

    def test_unknown_lighting_is_null_not_unlit_zero(self):
        roads = [{'geometry': LineString([(0, 10), (100, 10)]), 'tags': {'highway': 'path'}}]
        result = line_stats(box(0, 0, 100, 100), roads, STRtree([r['geometry'] for r in roads]))
        self.assertIsNone(result['mapped_lit_pct'])
        self.assertEqual(result['lit_tag_coverage_pct'], 0)
        self.assertIsNone(speed_value('FI:urban'))
        self.assertIsNone(speed_value('30 @ (school_hours)'))


class CalibrationTests(unittest.TestCase):
    def test_distinct_livability_quantiles_not_atlas_quantiles(self):
        from pipeline.livability_core.__main__ import DEFINITIONS
        features = [{'spatial_resolution': 'h3_r9', 'raw': {key: i for key in DEFINITIONS}} for i in range(101)]
        value = calibrate([{'features': features}])['h3_r9']['grocery_walk_min']
        self.assertEqual((value['p02'], value['p98']), (2, 98))
        self.assertEqual(normalize(2, value), 100)
        self.assertEqual(normalize(98, value), 0)
        self.assertEqual(normalize(50, value), 50)
        self.assertIsNone(normalize(None, value))

    def test_no_variance_empty_and_neutral_values_remain_unscored(self):
        self.assertIsNone(normalize(5, {'p02': 5, 'p98': 5, 'direction': 'positive'}))
        self.assertIsNone(normalize(5, {'p02': 0, 'p98': 10, 'direction': 'neutral'}))
        self.assertIsNone(normalize(5, {'p02': None, 'p98': None, 'direction': 'positive'}))


class ReleaseTests(unittest.TestCase):
    def fixture(self):
        import h3
        cell = h3.latlng_to_cell(60.45, 22.27, 9)
        ring = [[lon, lat] for lat, lon in h3.cell_to_boundary(cell)]
        row = {'id': '853:' + cell, 'domain': 'livability', 'municipality_code': '853',
               'geometry': {'type': 'Polygon', 'coordinates': [ring + [ring[0]]]},
               'tier': 'enriched', 'spatial_resolution': 'h3_r9', 'raw': dict.fromkeys([*DEFINITIONS, *MISSING]),
               'context': None, 'evidence': {'network_origin_node': None}}
        return [{'city': 'turku', 'municipality_code': '853', 'fingerprint': 'unit-fixture-only',
                 'features': [row], 'sources': {}, 'network': {}, 'counts': {}}]

    def test_missing_values_survive_export_and_repeat_does_not_rewrite(self):
        with tempfile.TemporaryDirectory() as temp:
            values = self.fixture()
            config = read(Path(__file__).resolve().parents[1] / 'config/livability-core.json')
            path = export(values, config, temp)
            before = path.stat().st_mtime_ns
            self.assertEqual(validate(path)['features'], 1)
            self.assertEqual(export(values, config, temp), path)
            self.assertEqual(path.stat().st_mtime_ns, before)
            manifest = read(path)
            payload = read(path.parent / manifest['artifacts'][0]['url'])
            row = payload['features'][0]
            self.assertTrue(all(v is None for v in row['raw'].values()))
            self.assertIsNone(row['metrics']['s_full'])
            self.assertIsNone(row['metrics']['ntl_sf'])

    def test_published_shard_tampering_is_rejected(self):
        with tempfile.TemporaryDirectory() as temp:
            config = read(Path(__file__).resolve().parents[1] / 'config/livability-core.json')
            path = export(self.fixture(), config, temp)
            entry = read(path)['artifacts'][0]
            (path.parent / entry['url']).write_bytes(b'{}')
            with self.assertRaisesRegex(ValueError, 'integrity'):
                validate(path)

    def test_population_allocation_to_h3_is_rejected(self):
        with tempfile.TemporaryDirectory() as temp:
            values = self.fixture()
            values[0]['features'][0]['context'] = {'allocated_to_h3': True}
            config = read(Path(__file__).resolve().parents[1] / 'config/livability-core.json')
            with self.assertRaisesRegex(ValueError, 'Population allocation'):
                export(values, config, temp)


if __name__ == '__main__':
    unittest.main()
