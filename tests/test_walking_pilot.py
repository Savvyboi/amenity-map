import io
import math
import random
import unittest
from PIL import Image
from shapely import LineString, Polygon, Point, box
from pipeline.model import shortest_paths
from pipeline.osm_geo import Geometry, amenity_categories, land_mask, public_walk, walking_graph
from pipeline.surface import make_surfaces
from pipeline.walking import candidate_clusters, top_k
from pipeline.build_pilot import add_library_supplement


class PedestrianProfileTests(unittest.TestCase):
    def test_library_supplement_crosses_municipal_borders_and_merges_functions(self):
        from pipeline.osm_geo import PROJECT
        x, y = PROJECT.transform(22.25, 60.45)
        target = box(x - 100, y - 100, x + 100, y + 100)
        point = Point(x + 200, y)
        from pipeline.osm_geo import GEOGRAPHIC
        records = {'records':[{'id':'kirjastot:1','names':{'fi':'Public library'},'coordinates':list(GEOGRAPHIC.transform(point.x,point.y)),'municipality_code':'outside'}]}
        places = [{'id':'osm:way/1','name':'Public library','categories':['recreation'],'geometry':point,'tags':{'amenity':'library'},'source_refs':['way/1']}]
        self.assertEqual(add_library_supplement(places, records, target), 0)
        self.assertEqual(places[0]['categories'], ['recreation','community'])
        self.assertIn('kirjastot:1',places[0]['source_refs'])
        places = []
        self.assertEqual(add_library_supplement(places,records,target),1)

    def test_private_override_and_year_round_exclusions(self):
        self.assertFalse(public_walk({"highway": "path", "access": "private"}))
        self.assertTrue(public_walk({"highway": "path", "access": "private", "foot": "yes"}))
        for tags in ({"seasonal": "yes"}, {"foot": "no"}, {"route": "ferry"}, {"access:conditional": "yes @ (summer)"}, {"ford": "yes"}):
            self.assertFalse(public_walk({"highway": "path", **tags}))
        self.assertFalse(public_walk({"highway": "motorway"}))

    def test_closed_restricted_and_specialist_places_do_not_fill_categories(self):
        self.assertEqual(amenity_categories({"amenity": "cafe", "disused": "yes"}), [])
        self.assertEqual(amenity_categories({"amenity": "library", "access": "private"}), [])
        self.assertEqual(amenity_categories({"amenity": "clinic", "healthcare:speciality": "dentistry"}), [])
        self.assertEqual(amenity_categories({"amenity": "community_centre", "community_centre:for": "youth"}), [])
        self.assertEqual(amenity_categories({"amenity": "community_centre", "name": "Student common room"}), [])
        self.assertEqual(amenity_categories({"amenity": "library", "library:type": "academic"}), [])
        self.assertEqual(amenity_categories({"amenity": "library", "library:type": "public"}), ['community'])
        self.assertEqual(amenity_categories({"amenity": "community_centre", "access": "yes", "fee": "no"}), ['community'])
        self.assertEqual(amenity_categories({"amenity": "restaurant", "shop": "supermarket"}), ["groceries", "food_drink"])

    def network(self, foot_direction=None):
        tags = {"highway": "residential", "oneway": "yes"}
        if foot_direction: tags["oneway:foot"] = foot_direction
        raw = {"elements": [
            {"type": "node", "id": 1, "lon": 22.25, "lat": 60.45},
            {"type": "node", "id": 2, "lon": 22.26, "lat": 60.45},
            {"type": "node", "id": 3, "lon": 22.255, "lat": 60.445},
            {"type": "node", "id": 4, "lon": 22.255, "lat": 60.455},
            {"type": "way", "id": 10, "nodes": [1, 2], "tags": tags},
            {"type": "way", "id": 11, "nodes": [3, 4], "tags": {"highway": "footway", "bridge": "yes"}},
        ]}
        return walking_graph(Geometry(raw))[0]

    def test_geometric_crossing_is_not_a_junction_and_car_oneway_is_ignored(self):
        graph = self.network()
        self.assertIn(1, shortest_paths(graph, 2, 1800))
        self.assertNotIn(3, shortest_paths(graph, 1, 1800))

    def test_explicit_foot_direction_is_respected(self):
        graph = self.network("yes")
        self.assertNotIn(1, shortest_paths(graph, 2, 1800))


class RoutingEquivalenceTests(unittest.TestCase):
    def test_candidate_clusters_use_mutual_walk_links_not_straight_line(self):
        graph = {1: [(2, 100)], 2: [(1, 100), (3, 100)], 3: [(2, 100)], 4: [(1, 50)]}
        anchors = [(1, 'a', '853', 80, 'A'), (2, 'b', '853', 90, 'B'), (3, 'c', '680', 85, 'C'), (4, 'd', '853', 95, 'D')]
        groups = candidate_clusters(graph, anchors, 150)
        self.assertEqual(sorted(size for _, size in groups), [1, 3])
        self.assertEqual(next(anchor[1] for anchor, size in groups if size == 3), 'b')
    def test_top_k_matches_exact_origin_searches_on_directed_graphs(self):
        rng = random.Random(20261119)
        for trial in range(12):
            graph = {i: [] for i in range(15)}
            reverse = {i: [] for i in graph}
            for a in graph:
                for b in graph:
                    if a != b and rng.random() < .16:
                        cost = rng.randrange(10, 100)
                        graph[a].append((b, cost)); reverse[b].append((a, cost))
            places = [{"id": str(i), "categories": ["groceries"], "entrances": [(rng.randrange(15), 4), (rng.randrange(15), 9)]} for i in range(7)]
            index, labels, times = top_k(reverse, places, 3, 250, "groceries")
            for origin in graph:
                distances = shortest_paths(graph, origin, 250)
                expected = []
                for identity, place in enumerate(places):
                    candidates = [distances[node] + cost for node, cost in place["entrances"] if node in distances and distances[node] + cost <= 250]
                    if candidates: expected.append((min(candidates), identity))
                expected = sorted(expected)[:3]
                actual = [(float(t), int(p)) for p, t in zip(labels[index[origin]], times[index[origin]]) if p >= 0]
                self.assertEqual(actual, expected, (trial, origin))


class CoastAndSurfaceTests(unittest.TestCase):
    def test_coastline_orientation_and_inland_water_mask(self):
        class Geo:
            elements = {("way", 1): {"type": "way", "id": 1, "tags": {"natural": "coastline"}}, ("way", 2): {"type": "way", "id": 2, "tags": {"natural": "water"}}}
            def way_line(self, element): return LineString([(0, 0), (100, 0), (100, 100), (0, 100), (0, 0)])
            def geometry(self, element): return box(20, 20, 30, 30)
        land, report = land_mask(Geo(), (-10, -10, 110, 110))
        self.assertAlmostEqual(land.area, 9900)
        self.assertFalse(land.covers(Point(25, 25)))
        self.assertFalse(land.covers(Point(-5, -5)))
        self.assertTrue(land.covers(Point(50, 50)))

    def test_zero_access_has_colour_but_water_and_unsampled_land_do_not(self):
        x, y = 240000, 6700000
        land = box(x, y, x + 500, y + 250).difference(box(x + 90, y, x + 110, y + 250))
        values = {(x // 250, y // 250): {group: 0 for group in ('access', 'groceries', 'errands', 'health', 'community', 'food_drink', 'recreation')}}
        coordinates, images = make_surfaces(values, land)
        self.assertEqual(len(coordinates), 4)
        image = Image.open(io.BytesIO(images['access'])).convert('RGBA')
        pixels = list(image.get_flattened_data())
        visible = [p for p in pixels if p[3]]
        self.assertTrue(visible)
        self.assertTrue(any(p[3] == 0 for p in pixels))


if __name__ == '__main__': unittest.main()
