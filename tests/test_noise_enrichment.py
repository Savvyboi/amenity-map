"""Targeted tests for observed, absent, thresholded and top-censored noise contours."""
import unittest
from urllib.parse import parse_qs, urlsplit

from shapely import GeometryCollection, LineString, Point, box

from pipeline.noise_enrichment.__main__ import Contours, polygon_parts
from pipeline.noise_enrichment.sources import feature_page, feature_url, source_band, source_identity


class ContourTests(unittest.TestCase):
    def test_intersection_uses_area_union_and_highest_point_band(self):
        contour = Contours([box(0, 0, 6, 10), box(2, 0, 8, 10)], [55, 75])
        self.assertEqual(contour.observe(box(0, 0, 10, 10), Point(5, 5)), (80., 75))

    def test_empty_and_boundary_only_are_unknown(self):
        region = box(0, 0, 10, 10)
        self.assertEqual(Contours([], []).observe(region, Point(5, 5)), (None, None))
        self.assertEqual(Contours([box(10, 0, 20, 10)], [55]).observe(region, Point(5, 5)), (None, None))

    def test_small_positive_intersection_stays_positive(self):
        contour = Contours([box(9.999999, 0, 11, .01)], [60])
        percent, band = contour.observe(box(0, 0, 10, 10), Point(5, 5))
        self.assertAlmostEqual(percent, 0.00000001)
        self.assertIsNone(band)

    def test_collapsed_repair_artifacts_never_contribute_area(self):
        polygon = box(0, 0, 10, 10)
        result = list(polygon_parts(GeometryCollection([polygon, LineString([(0, 0), (1, 1)])])))
        self.assertEqual(result, [polygon])


class AcquisitionTests(unittest.TestCase):
    def test_source_bands_use_period_thresholds_and_explicit_open_top(self):
        self.assertEqual(source_band('50-55 dB', 50), 50)
        self.assertEqual(source_band('yli 75 dB', 55), 75)
        with self.assertRaises(ValueError):
            source_band('50-55 dB', 55)
        with self.assertRaises(ValueError):
            source_band('75-80 dB', 55)

    def test_source_url_is_projected_spatially_filtered_and_ordered(self):
        parsed = parse_qs(urlsplit(feature_url('day_road', [1, 2, 3, 4], 1800)).query)
        self.assertEqual(parsed['startIndex'], ['1800'])
        self.assertEqual(parsed['sortBy'], ['id'])
        self.assertEqual(parsed['srsName'], ['urn:ogc:def:crs:EPSG::3067'])
        self.assertIn("BBOX(geom,1,2,3,4,'EPSG:3067')", parsed['CQL_FILTER'][0])
        self.assertIn('50-55 dB', parsed['CQL_FILTER'][0])

    def test_wfs_empty_is_exact_and_identity_cannot_be_renumbered(self):
        valid_empty = {'type': 'FeatureCollection', 'numberMatched': 0, 'numberReturned': 0,
                       'totalFeatures': 0, 'features': []}
        self.assertEqual(feature_page(valid_empty), ([], 0))
        with self.assertRaises(ValueError):
            feature_page({**valid_empty, 'numberMatched': 'unknown'})
        with self.assertRaises(ValueError):
            source_identity({'id': 'roads.5', 'properties': {'id': 4}}, 'schema:roads')
