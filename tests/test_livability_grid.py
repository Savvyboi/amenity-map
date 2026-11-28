"""Spatial invariants for the real H3 backbone, not source-quality acceptance."""
import json
import tempfile
import unittest
from pathlib import Path

import h3
from shapely.geometry import Polygon, MultiPolygon, box, mapping, shape
from shapely.ops import unary_union

from pipeline.livability_grid import (
    build_city, definitions, h3_fragments, populated_footprint,
    validate_city, verify_grid_polygon, web_geometry,
)


def record(x=240000, y=6700000, population=5, identity="grid"):
    return {"x": x, "y": y, "source_population": population, "source_grid_id": identity}


class PopulatedFootprintTests(unittest.TestCase):
    def test_uses_lower_left_origin_and_buffer_in_metres(self):
        footprint, source_ids = populated_footprint([record()], box(238000, 6698000, 243000, 6703000))
        self.assertEqual(footprint.bounds, (239500, 6699500, 241500, 6701500))
        self.assertEqual(source_ids, ["grid"])
        self.assertTrue(footprint.covers(box(240000, 6700000, 241000, 6701000)))

    def test_missing_suppressed_and_zero_values_do_not_create_coverage(self):
        rows = [record(population=value, identity=str(value)) for value in (None, -1, 0)]
        footprint, source_ids = populated_footprint(rows, box(238000, 6698000, 243000, 6703000))
        self.assertTrue(footprint.is_empty)
        self.assertEqual(source_ids, [])

    def test_neighbouring_population_touching_boundary_does_not_create_coverage(self):
        footprint, _ = populated_footprint([record(x=239000)], box(240000, 6700000, 241000, 6701000))
        self.assertTrue(footprint.is_empty)

    def test_buffer_remains_inside_municipality_and_excludes_holes(self):
        municipality = Polygon(box(240000, 6700000, 242000, 6702000).exterior.coords,
                               [box(240300, 6700300, 240700, 6700700).exterior.coords])
        footprint, _ = populated_footprint([record()], municipality)
        self.assertLess(footprint.difference(municipality).area, .001)
        self.assertEqual(footprint.intersection(box(240300, 6700300, 240700, 6700700)).area, 0)
        self.assertFalse(footprint.intersects(box(243000, 6700000, 244000, 6701000)))

    def test_rejects_unaligned_grid_origins(self):
        with self.assertRaisesRegex(ValueError, "origin"):
            populated_footprint([record(x=240001)], box(238000, 6698000, 243000, 6703000))

    def test_verifies_raw_population_geometry_axis_order_and_orientation(self):
        feature = {"properties": {"xkoord": 240000, "ykoord": 6700000},
                   "geometry": mapping(box(240000, 6700000, 241000, 6701000))}
        verify_grid_polygon(feature)
        feature["geometry"] = mapping(box(6700000, 240000, 6701000, 241000))
        with self.assertRaisesRegex(ValueError, "EPSG:3067"):
            verify_grid_polygon(feature)


class H3BackboneTests(unittest.TestCase):
    def test_overlap_retains_a_small_island_without_a_cell_centre(self):
        island = box(240000, 6700000, 240020, 6700020)
        for resolution in (8, 9):
            fragments = h3_fragments(island, resolution)
            self.assertGreaterEqual(len(fragments), 1)
            covered = unary_union([geometry for _, geometry in fragments])
            self.assertLess(island.difference(covered).area, .1)
            for identity, geometry in fragments:
                self.assertTrue(h3.is_valid_cell(identity))
                self.assertEqual(h3.get_resolution(identity), resolution)
                self.assertLess(geometry.difference(island).area, .001)

    def test_disconnected_footprints_do_not_fill_uninhabited_gaps(self):
        footprint = MultiPolygon([box(240000, 6700000, 240100, 6700100), box(245000, 6700000, 245100, 6700100)])
        fragments = h3_fragments(footprint, 9)
        self.assertTrue(fragments)
        for _, geometry in fragments:
            self.assertEqual(geometry.intersection(box(241000, 6700000, 244000, 6701000)).area, 0)

    def test_empty_footprint_and_unsupported_resolution(self):
        self.assertEqual(h3_fragments(Polygon(), 9), [])
        with self.assertRaises(ValueError):
            h3_fragments(box(240000, 6700000, 241000, 6701000), 7)

    def test_decimal_export_repairs_tiny_hole_topology(self):
        projected = Polygon(box(240000, 6700000, 241000, 6701000).exterior.coords,
                            [box(240500, 6700500, 240500.001, 6700500.001).exterior.coords])
        exported = shape(web_geometry(projected))
        self.assertTrue(exported.is_valid)
        self.assertFalse(exported.is_empty)

    def test_metric_codebooks_merge_across_resolutions_and_have_zero_coverage(self):
        self.assertEqual(definitions(8), definitions(9))
        for metric in definitions(8):
            self.assertEqual(metric["coverage_pct"], 0)
            self.assertEqual(metric["years_available"], [])
            self.assertNotIn("Synthetic", metric["source"]["name"])

    def test_export_is_integrity_checked_and_contains_no_invented_measurements(self):
        city = {"slug": "test", "kunta": "853", "names": {"fi": "Testi", "en": "Test", "sv": "Test"}, "tier": "enriched"}
        with tempfile.TemporaryDirectory() as directory:
            meta = build_city(city, box(240000, 6700000, 241000, 6701000), [record()], {}, {}, directory)
            result = validate_city(city, directory)
            self.assertGreater(result["features"], 0)
            self.assertEqual(meta["populated_source_grid_count"], 1)
            self.assertEqual(meta["readiness"], "populated_h3_backbone_only")
            for artifact in meta["artifacts"]:
                self.assertLessEqual(artifact["bytes"], 5_000_000)
                payload = json.loads((Path(directory) / artifact["url"]).read_text(encoding="utf-8"))
                self.assertTrue(all(value is None for feature in payload["features"] for value in feature["metrics"].values()))
                self.assertEqual(len(payload["attribution"]), 2)
                self.assertTrue(any("National Land Survey" in entry["name"] for entry in payload["attribution"]))
            path = Path(directory) / meta["artifacts"][0]["url"]
            path.write_bytes(path.read_bytes() + b" ")
            with self.assertRaisesRegex(ValueError, "integrity"):
                validate_city(city, directory)


if __name__ == "__main__":
    unittest.main()
