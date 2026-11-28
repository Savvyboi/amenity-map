import unittest

from shapely import box

from pipeline.service_enrichment.compute import FIELDS, closest_labels, compute_rows
from pipeline.service_enrichment.population_audit import estimates, metrics


class ServiceEnrichmentTests(unittest.TestCase):
    def test_directed_nearest_keeps_zero_censor_and_stable_ties(self):
        # Original graph: 4 -> 1 -> 2. Node 3 is reachable only from the destination.
        reverse = {1: [(4, 9)], 2: [(1, 6)], 3: [(2, 1)], 4: []}
        labels = closest_labels(reverse, [
            {'id': 'z', 'entrances': [(2, 0)]},
            {'id': 'a', 'entrances': [(2, 0)]},
        ], 10)
        self.assertEqual(labels, {2: (0, 'a'), 1: (6, 'a')})

    def test_explicit_missingness_precedence_preserves_exact_ids(self):
        def feature(origin):
            return {'spatial_resolution': 'h3_r9', 'evidence': {'network_origin_node': origin}}

        features = {'091:a': feature(None), '091:b': feature(1), '091:c': feature(2)}
        domains = {category: ['091'] for category, _ in FIELDS.values()}
        domains['primary_care'] = ['049']
        rows, coverage = compute_rows(features, {'comprehensive_school': {1: (0, 'school:1')}}, domains, '091')
        field = 'registered_comprehensive_school_walk_s'
        outside = 'official_health_station_walk_s'
        first, second, third = rows['h3_r9']
        self.assertEqual([r['id'] for r in rows['h3_r9']], list(features))
        self.assertEqual(first['evidence']['network_origin_node'], None)
        self.assertEqual([r['evidence'][field]['status'] for r in rows['h3_r9']],
                         ['no_origin', 'observed', 'censored'])
        self.assertEqual([r['raw'][field] for r in rows['h3_r9']], [None, 0, None])
        self.assertEqual(second['evidence'][field]['facility_id'], 'school:1')
        self.assertEqual(third['evidence'][field]['facility_id'], None)
        self.assertEqual(coverage['h3_r9'][outside], {'outside_source_domain': 3})

    def test_crosswalk_charges_support_to_both_sides_of_a_parent_boundary(self):
        parents = [{'x': x, 'y': 0, 'source_population': 100} for x in (0, 1000)]
        # The two target cells need not align with the source grid.
        targets = [{'geometry': box(875, 0, 1125, 250)}, {'geometry': box(1375, 0, 1625, 250)}]
        buildings = [(box(950, 0, 1050, 50), 1), (box(1425, 0, 1475, 50), 3)]
        observed, unsupported, counts = estimates(targets, parents, buildings)
        self.assertEqual(unsupported, set())
        self.assertEqual(counts['parents_intersecting_reported_hsy_cells'], 2)
        self.assertAlmostEqual(observed[0]['uniform_area'], 6.25)
        self.assertAlmostEqual(observed[0]['residential_footprint_area'], 150)
        self.assertAlmostEqual(observed[1]['residential_footprint_area'], 50)
        self.assertAlmostEqual(observed[0]['residential_storey_area'], 125)
        self.assertAlmostEqual(observed[1]['residential_storey_area'], 75)

    def test_unsupported_parent_is_not_a_zero_occupancy_prediction(self):
        parents = [{'x': 0, 'y': 0, 'source_population': 100}]
        observed, unsupported, counts = estimates([{'geometry': box(0, 0, 250, 250)}], parents, [])
        self.assertEqual(unsupported, {0})
        self.assertEqual(observed[0]['uniform_area'], 6.25)
        self.assertNotIn('residential_footprint_area', observed[0])
        self.assertEqual(counts['residents_in_parents_without_osm_support'], 100)
        self.assertEqual(metrics([(8, 10), (14, 12)])['mae'], 2.0)


if __name__ == '__main__':
    unittest.main()
