"""Source-resolution and missing-coverage checks for the SYKE supplement."""
import unittest
from unittest.mock import patch

from shapely import STRtree
from shapely.geometry import box, Point, Polygon
from shapely.ops import unary_union
from shapely.errors import GEOSException

from pipeline.livability_core.environment.__main__ import partition, coverage, noise_values, noise_band


class EnvironmentalTests(unittest.TestCase):
    def test_rectangle_clipper_failure_uses_robust_overlay(self):
        original = box(0, 0, 12000, 6000)
        with patch('pipeline.livability_core.environment.__main__.clip_by_rect', side_effect=GEOSException('ring clipping failed')):
            pieces = list(partition(original))
        self.assertLess(unary_union(pieces).symmetric_difference(original).area, .001)

    def test_recursive_partition_preserves_holes_and_area(self):
        original = Polygon(box(0, 0, 20000, 10000).exterior.coords, [box(8000, 3000, 12000, 7000).exterior.coords])
        pieces = list(partition(original))
        self.assertTrue(all(p.is_valid and max(p.bounds[2]-p.bounds[0],p.bounds[3]-p.bounds[1]) <=5000 for p in pieces))
        self.assertLess(unary_union(pieces).symmetric_difference(original).area, .001)
        self.assertAlmostEqual(sum(p.area for p in pieces), original.area)

    def test_corine_requires_complete_classification_and_preserves_observed_zero(self):
        polygon = box(0, 0, 100, 100)
        shapes = [box(0, 0, 50, 100), box(50, 0, 100, 100)]
        covered, raw = coverage(polygon, shapes, [311, 111], STRtree(shapes))
        self.assertEqual(covered, 100)
        self.assertEqual(raw['corine_forest_pct'], 50)
        self.assertEqual(raw['corine_artificial_pct'], 50)
        self.assertEqual(raw['corine_water_pct'], 0)
        covered, raw = coverage(polygon, shapes[:1], [311], STRtree(shapes[:1]))
        self.assertEqual(covered, 50)
        self.assertTrue(all(value is None for value in raw.values()))

    def test_noise_overlap_deduplicates_sources_without_adding_decibels(self):
        polygon = box(0, 0, 100, 100)
        shapes = [box(0, 0, 50, 100), box(25, 0, 75, 100)]
        raw = noise_values(polygon, Point(40, 50), shapes, [55, 65], STRtree(shapes))
        self.assertEqual(raw['noise_contour_overlap_pct'], 75)
        self.assertEqual(raw['noise_point_band_lower_db'], 65)

    def test_no_noise_contour_means_unknown_not_quiet(self):
        raw = noise_values(box(0, 0, 100, 100), Point(50, 50), [], [], STRtree([]))
        self.assertIsNone(raw['noise_contour_overlap_pct'])
        self.assertIsNone(raw['noise_point_band_lower_db'])
        self.assertEqual(noise_band('LdenGreaterThan75'), 75)
        with self.assertRaises(ValueError):
            noise_band('Daytime55')


if __name__ == '__main__':
    unittest.main()
