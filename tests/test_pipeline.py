import json
import unittest
import tempfile
from pathlib import Path
from pipeline.common import sha256
from pipeline.libraries import collect_pages, normalise
from pipeline.model import CATEGORIES, decay, evaluate, load_model, shortest_paths
from pipeline.statfin import decode_population, discover_query
from pipeline.export import export_release


class ModelTests(unittest.TestCase):
    def setUp(self):
        self.config = load_model()
        self.graph = {"west": [("bridge", 300)], "bridge": [("west", 300), ("east", 300)], "east": [("bridge", 300)], "island": []}

    def place(self, identity="shop", groups=None, entrances=None):
        return {"id": identity, "name": identity, "categories": groups or ["groceries"], "entrances": entrances or ["east"], "eligible": True}

    def test_decay_breakpoints_and_continuity(self):
        for seconds, expected in [(0, 1), (300, 1), (600, .75), (900, .5), (1350, .25), (1800, 0), (2400, 0)]:
            self.assertAlmostEqual(decay(seconds, self.config), expected)
        self.assertAlmostEqual(decay(900 - .001, self.config), decay(900 + .001, self.config), places=5)
        with self.assertRaises(ValueError):
            decay(-1, self.config)

    def test_routes_go_via_bridge_and_respect_cutoff(self):
        self.assertEqual(shortest_paths(self.graph, "west", 1800)["east"], 600)
        self.assertNotIn("east", shortest_paths(self.graph, "west", 599))
        self.assertNotIn("island", shortest_paths(self.graph, "west", 1800))

    def test_directed_paths_are_not_reversed(self):
        graph = {"a": [("b", 60)], "b": []}
        self.assertNotIn("a", shortest_paths(graph, "b", 1800))

    def test_nonpositive_or_unknown_edges_are_rejected(self):
        for graph in ({"a": [("a", 0)]}, {"a": [("b", 1)]}, {"a": [("a", float("nan"))]}):
            with self.assertRaises(ValueError):
                shortest_paths(graph, "a", 1800)

    def test_multiple_entrances_and_records_do_not_add_choices(self):
        one = evaluate(self.graph, "west", [self.place(entrances=["bridge", "east"])], self.config)
        duplicate = evaluate(self.graph, "west", [self.place(entrances=["bridge"]), self.place(entrances=["east"])], self.config)
        self.assertEqual(one, duplicate)
        self.assertEqual(len(one["categories"]["groceries"]["places"]), 1)

    def test_missing_inputs_withhold_score_and_oasis(self):
        for state in ("partial", "unavailable", "stale_reused"):
            result = evaluate(self.graph, "west", [], self.config, state)
            self.assertIsNone(result["score"])
            self.assertFalse(result["oasis_eligible"])
        self.assertIsNone(evaluate(self.graph, "unmapped", [], self.config)["score"])

    def test_no_category_renormalisation(self):
        result = evaluate(self.graph, "east", [self.place()], self.config)
        self.assertAlmostEqual(result["score"], 25 * (.85 + .15 / 2))

    def test_choice_saturates(self):
        places = [self.place(str(i), ["food_drink"]) for i in range(50)]
        self.assertEqual(evaluate(self.graph, "east", places[:3], self.config)["score"], evaluate(self.graph, "east", places, self.config)["score"])
        result = evaluate(self.graph, "east", places, self.config)
        self.assertAlmostEqual(result["score"], 15)
        self.assertEqual(len(result["categories"]["food_drink"]["places"]), 3)

    def test_oasis_requires_distinct_physical_places(self):
        one = evaluate(self.graph, "east", [self.place(groups=list(CATEGORIES))], self.config)
        self.assertGreaterEqual(one["score"], 70)
        self.assertFalse(one["oasis_eligible"])
        many = [self.place(group, [group]) for group in CATEGORIES]
        self.assertTrue(evaluate(self.graph, "east", many, self.config)["oasis_eligible"])

    def test_oasis_requires_community(self):
        places = [self.place(str(i), [g for g in CATEGORIES if g != "community"]) for i in range(8)]
        self.assertFalse(evaluate(self.graph, "east", places, self.config)["oasis_eligible"])

    def test_duplicate_functions_cannot_change_place_identity(self):
        result = evaluate(self.graph, "east", [self.place(groups=["groceries"]), self.place(groups=["errands"])], self.config)
        self.assertEqual(result["categories"]["errands"]["within_15_min"], 1)
        self.assertEqual(result["categories"]["groceries"]["within_15_min"], 1)


class SourceTests(unittest.TestCase):
    def test_oversized_export_preserves_previous_pointer(self):
        empty = {'type':'FeatureCollection','features':[]}
        with tempfile.TemporaryDirectory() as directory:
            export_release(directory,'good','fixture',[],[],empty,{},empty,[],[])
            pointer = (Path(directory)/'current.json').read_bytes()
            with self.assertRaises(ValueError):
                export_release(directory,'bad','fixture',[],[],empty,{'too_large':'x'*5_000_001},empty,[],[])
            self.assertEqual((Path(directory)/'current.json').read_bytes(),pointer)
    def metadata(self):
        return {"variables": [{"code": "area_20260101", "values": ["SSS", "KU091", "KU853", "MK01"]}, {"code": "measure", "values": ["vaerak-vaesto"]}, {"code": "year", "time": True, "values": ["2024", "2025"]}]}

    def test_query_discovers_annual_codes_and_excludes_aggregates(self):
        query, area, year, boundary = discover_query(self.metadata())
        self.assertEqual((area, year, boundary), ("area_20260101", "2025", "2026-01-01"))
        self.assertEqual(query["query"][0]["selection"]["values"], ["KU091", "KU853"])

    def test_unrecognised_schema_fails(self):
        metadata = self.metadata()
        metadata["variables"].append({"code": "new", "values": ["x"]})
        with self.assertRaises(ValueError): discover_query(metadata)

    def response(self):
        return {"id": ["year", "area", "measure"], "size": [1, 2, 1], "dimension": {"year": {"category": {"index": ["2025"]}}, "area": {"category": {"index": {"KU853": 1, "KU091": 0}, "label": {"KU091": "Helsinki", "KU853": "Turku"}}}, "measure": {"category": {"index": ["population"]}}}, "value": [100, 100]}

    def test_json_stat_uses_dimension_order_and_stable_tie_break(self):
        rows = decode_population(self.response(), "area", "2025", ["KU091", "KU853"], count=2)
        self.assertEqual([r["code"] for r in rows], ["091", "853"])
        self.assertEqual(rows[0]["population_reference_date"], "2025-12-31")

    def test_sparse_or_missing_population_refuses_rank(self):
        response = self.response(); response["value"] = {"0": 100}
        with self.assertRaises(ValueError): decode_population(response, "area", "2025", ["KU091", "KU853"], count=2)

    def test_pagination_checks_count_and_duplicate_ids(self):
        pages = {0: {"total": 2, "items": [{"id": 1}]}, 1: {"total": 2, "items": [{"id": 2}]}}
        self.assertEqual(len(collect_pages(pages.__getitem__)), 2)
        pages[1]["items"][0]["id"] = 1
        with self.assertRaises(ValueError): collect_pages(pages.__getitem__)
        pages[1]["items"] = []
        with self.assertRaises(ValueError): collect_pages(pages.__getitem__)

    def test_mobile_libraries_are_not_fixed_amenities(self):
        self.assertIsNone(normalise({"type": "library", "branch_type": "mobile"}))

    def test_generated_release_hashes_and_source_withholding(self):
        for dataset in ("fixture", "source-preview"):
            root = Path("public/data") / dataset
            pointer = json.loads((root / "current.json").read_text())
            manifest_path = root / pointer["manifest_url"]
            manifest = json.loads(manifest_path.read_text())
            for artifact in manifest["artifacts"].values():
                path = manifest_path.parent / artifact["url"]
                self.assertEqual(sha256(path), artifact["sha256"])
                self.assertEqual(path.stat().st_size, artifact["bytes"])
            if dataset == "source-preview":
                cells = json.loads((manifest_path.parent / "cells.geojson").read_text())
                self.assertEqual(cells["features"], [])
                rows = json.loads((manifest_path.parent / "municipalities.json").read_text(encoding="utf-8"))
                self.assertEqual(len(rows), 100)
                self.assertEqual(len({r["code"] for r in rows}), 100)


if __name__ == "__main__":
    unittest.main()
