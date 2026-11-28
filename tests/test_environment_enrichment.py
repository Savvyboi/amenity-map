"""Regression checks for spatial evidence and geographic compatibility."""
import unittest

import numpy as np
from shapely import Point, box

from pipeline.environment_enrichment.atlas import equal_codes, point_counts
from pipeline.environment_enrichment.spatial import Noise, grid_observation


class NoiseTests(unittest.TestCase):
    def test_overlapping_sources_are_unioned_and_not_summed(self):
        noise = Noise([(55, 'road', box(0, 0, 6, 10)), (65, 'rail', box(4, 0, 8, 10))])
        self.assertEqual(noise.observation(box(0, 0, 10, 10), Point(5, 5)),
                         (80.0, 65, ['rail', 'road']))

    def test_absence_and_positive_area_have_different_semantics(self):
        noise = Noise([(60, 'road', box(0, 0, 2, 2))])
        self.assertEqual(noise.observation(box(2, 0, 4, 2), Point(3, 1)), (None, None, []))
        self.assertEqual(noise.observation(box(1, 0, 4, 2), Point(3, 1)),
                         (33.3333, None, ['road']))


class VegetationTests(unittest.TestCase):
    def test_negative_and_zero_ndvi_survive_while_dn_zero_is_missing(self):
        values = np.array([[[80, 100], [0, 0]], [[80, 100], [130, 0]],
                           [[80, 100], [130, 130]], [[0, 100], [130, 130]]])
        total, valid, aggregate = grid_observation(box(0, 0, 20, 20), (0, 0), values, 20)
        self.assertEqual((total, valid), (4, 3))
        self.assertAlmostEqual(aggregate, .1)

    def test_tile_edges_never_double_count_centres(self):
        polygon = box(5, 0, 35, 20)
        values = np.full((4, 2, 2), 100)
        result = [grid_observation(polygon, (x, 0), values, 20) for x in (0, 20)]
        self.assertEqual(result, [(4, 4, 0.0), (4, 4, 0.0)])


class AtlasTests(unittest.TestCase):
    def test_equal_shape_without_equal_identifier_is_not_a_crosswalk(self):
        old = {'00001': box(0, 0, 1, 1), '00002': box(1, 1, 2, 2), '00003': box(2, 2, 3, 3)}
        new = {'00001': box(0, 0, 1, 1), '00002': box(1, 1, 2, 2.01), '00004': old['00003']}
        self.assertEqual(equal_codes(old, new), {'00001'})

    def test_edge_record_not_assigned_and_duplicate_point_ids_count_once(self):
        records = [{'properties': {'id': identity}, 'geometry': {'type': 'Point', 'coordinates': xy}}
                   for identity, xy in [(1, [1, 1]), (1, [1.1, 1.1]), (2, [2, 1]), (3, [3, 1])]]
        page = {'type': 'FeatureCollection', 'crs': {'properties': {'name': 'urn:ogc:def:crs:EPSG::3067'}},
                'numberReturned': 4, 'features': records}
        counts, audit = point_counts([page], [box(0, 0, 2, 2), box(2, 0, 4, 2)], ['00100', '00200'])
        self.assertEqual(counts, {'00100': 1, '00200': 1})
        self.assertEqual(audit, {'source_point_rows': 4, 'joined_rows': 3, 'boundary_or_outside': 1})
