import json
from pathlib import Path
import tempfile
import unittest

from pipeline.platform_fixture import build, fixture


class PlatformFixtureTests(unittest.TestCase):
    def test_static_artifact_is_deterministic_strict_json(self):
        with tempfile.TemporaryDirectory() as directory:
            path = build(directory)
            first = path.read_bytes()
            build(directory)
            self.assertEqual(first, path.read_bytes())
            data = json.loads(first, parse_constant=lambda value: self.fail(f"Invalid number {value}"))
            self.assertEqual(data["publication_state"], "fixture")
            self.assertLess(len(first), 500_000)

    def test_postal_fixture_is_not_presented_as_national_observations(self):
        data = fixture()
        areas = [f for f in data["features"] if f["domain"] == "atlas"]
        self.assertEqual(len(areas), 50)
        self.assertEqual(len({f["pno"] for f in areas}), 50)
        self.assertEqual(next(f for f in areas if f["pno"] == "20100")["names"]["sv"], "Åbo centrum")
        po_box = next(f for f in areas if f["pno"] == "00002")
        self.assertTrue(all(value is None for value in po_box["metrics"].values()))
        self.assertTrue(any("fictional" in note for note in data["limitations"]))

    def test_twenty_city_tiers_and_null_enrichment(self):
        data = fixture()
        cells = [f for f in data["features"] if f["domain"] == "livability"]
        self.assertEqual(len({f["municipality_code"] for f in cells}), 20)
        self.assertEqual(len({f["municipality_code"] for f in cells if f["tier"] == "enriched"}), 6)
        enriched_ids = [m["id"] for m in data["metrics"] if m.get("enriched_only")]
        for cell in cells:
            self.assertTrue(cell["id"].startswith("fixture-hex:"))
            self.assertEqual(cell["confidence"]["image_count"], 0)
            if cell["tier"] == "core":
                self.assertTrue(all(cell["metrics"][identity] is None for identity in enriched_ids))

    def test_geometry_closure_finland_bounds_and_metric_domains(self):
        data = fixture()
        definitions = {m["id"]: m for m in data["metrics"]}
        for feature in data["features"]:
            ring = feature["geometry"]["coordinates"][0]
            self.assertEqual(ring[0], ring[-1])
            self.assertTrue(all(19 <= lon <= 31.6 and 59.4 <= lat <= 70.2 for lon, lat in ring))
            self.assertTrue(all(definitions[key]["domain"] == feature["domain"] for key in feature["metrics"]))
        self.assertTrue(all(m["source"]["license"] and m["source"]["url"].startswith("https://") for m in definitions.values()))


if __name__ == "__main__":
    unittest.main()
