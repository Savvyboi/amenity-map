"""Contracts, source integrity and actual offline national Paavo build checks."""
import copy
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from pipeline.atlas_core import (
    BOUNDARY_YEAR, DEFAULT_CACHE, METRIC_COLUMNS, METRIC_SPECS, SOURCE_YEAR,
    build, build_payload, cached_request, digest, exact_code, json_bytes,
    read_retained, source_number, validate,
)

HAS_GEO = importlib.util.find_spec("shapely") is not None and importlib.util.find_spec("pyproj") is not None


def small_sources():
    features, statistics = [], []
    for index, pno in enumerate(["00100", "20100", "65100"]):
        x, y = 385000 + index * 1000, 6671000
        features.append({"type": "Feature", "properties": {"posti_alue": pno,
                         "nimi": f"Alue {pno}", "namn": f"Område {pno}",
                         "kunta": ["091", "853", "905"][index], "vuosi": BOUNDARY_YEAR},
                         "geometry": {"type": "Polygon", "coordinates": [[[x, y], [x+1000, y], [x+1000, y+1000], [x, y+1000], [x, y]]]}})
        properties = {"postinumeroalue": pno, "vuosi": BOUNDARY_YEAR,
                      **{column: 100 + index for column in METRIC_COLUMNS}}
        properties["hr_mtu"] = [-1, None, 0][index]
        statistics.append({"type": "Feature", "geometry": None, "properties": properties})
    return ({"type": "FeatureCollection", "crs": {"type": "name", "properties": {"name": "urn:ogc:def:crs:EPSG::3067"}}, "features": features},
            {"type": "FeatureCollection", "features": statistics})


class PaavoNumberTests(unittest.TestCase):
    def test_suppression_missing_and_real_zero_are_distinct(self):
        for value in [None, -1, "...", "…", ".."]:
            self.assertIsNone(source_number(value))
        self.assertEqual(source_number(0), 0)
        self.assertEqual(source_number(19.4), 19.4)
        for value in [-2, float("nan"), float("inf"), True, "42", ""]:
            with self.assertRaises(ValueError):
                source_number(value)

    def test_codes_must_already_be_source_strings_with_leading_zeros(self):
        self.assertEqual(exact_code("00100", 5, "pno"), "00100")
        self.assertEqual(exact_code("091", 3, "kunta"), "091")
        for value in [100, "100", "001000", " 00100", None]:
            with self.assertRaises(ValueError):
                exact_code(value, 5, "pno")

    def test_cached_responses_validate_receipt_and_work_without_network(self):
        with tempfile.TemporaryDirectory() as directory:
            url = "https://example.com/paavo"
            request = {"method": "GET", "url": url, "payload": None}
            key = digest(json_bytes(request))
            raw = Path(directory) / "raw"
            raw.mkdir()
            content = b'{"source":true}'
            (raw / f"{key}.body").write_bytes(content)
            receipt = {"request": request, "bytes": len(content), "sha256": digest(content), "cache_key": key}
            (raw / f"{key}.receipt.json").write_bytes(json_bytes(receipt))
            self.assertEqual(cached_request(url, directory, offline=True)[0], content)
            (raw / f"{key}.body").write_bytes(b"tampered")
            with self.assertRaisesRegex(ValueError, "integrity"):
                cached_request(url, directory, offline=True)
            with self.assertRaises(FileNotFoundError):
                cached_request("https://example.com/not-cached", directory, offline=True)


@unittest.skipUnless(HAS_GEO, "Requires the locked geospatial environment")
class PaavoTransformTests(unittest.TestCase):
    def test_observations_join_by_postal_code_and_remain_context_not_ranking(self):
        geometries, statistics = small_sources()
        # Shuffle incoming statistics to ensure joins never rely on row order.
        statistics["features"].reverse()
        payload, report = build_payload(geometries, statistics, "2026-11-20T00:00:00Z")
        self.assertEqual(payload["publication_state"], "development")
        self.assertEqual(len(payload["features"]), 3)
        self.assertEqual(report["source_crs"], "EPSG:3067")
        self.assertEqual(report["display_crs"], "EPSG:4326")
        self.assertEqual([f["metrics"]["atlas_income"] for f in payload["features"]], [None, None, 0])
        self.assertEqual(payload["features"][0]["names"]["sv"], "Område 00100")
        self.assertEqual(payload["features"][0]["municipality_code"], "091")
        for feature in payload["features"]:
            for lon, lat in feature["geometry"]["coordinates"][0]:
                self.assertTrue(19 <= lon <= 31.6 and 59.4 <= lat <= 70.2)
            self.assertEqual(feature["years"][str(SOURCE_YEAR)], feature["metrics"])
        for metric in payload["metrics"]:
            self.assertEqual(metric["direction"], "neutral")
            self.assertEqual(metric["default_weight"], 0)
            self.assertEqual(metric["vintage"], "2024")
            self.assertEqual(metric["years_available"], [2024])
            self.assertEqual(metric["source"]["license"], "CC BY 4.0")
        income = next(metric for metric in payload["metrics"] if metric["id"] == "atlas_income")
        self.assertEqual(income["coverage_pct"], 33.33)
        self.assertEqual(income["p05"], 0)

    def test_incomplete_keys_schema_drift_duplicate_codes_and_crs_fail_closed(self):
        mutations = [
            lambda geometry, statistics: statistics["features"].pop(),
            lambda geometry, statistics: statistics["features"][0]["properties"].pop("hr_mtu"),
            lambda geometry, statistics: geometry["features"][0]["properties"].update(posti_alue=100),
            lambda geometry, statistics: geometry["features"][1]["properties"].update(posti_alue="00100"),
            lambda geometry, statistics: geometry["crs"]["properties"].update(name="EPSG:4326"),
            lambda geometry, statistics: statistics["features"][0]["properties"].update(vuosi=2025),
        ]
        for mutate in mutations:
            geometry, statistics = small_sources()
            mutate(geometry, statistics)
            with self.assertRaises((ValueError, KeyError)):
                build_payload(geometry, statistics, "2026-11-20T00:00:00Z")

    def test_overlapping_source_polygons_are_rejected_before_simplification(self):
        geometries, statistics = small_sources()
        geometries["features"][1]["geometry"] = copy.deepcopy(geometries["features"][0]["geometry"])
        with self.assertRaisesRegex(ValueError, "coverage"):
            build_payload(geometries, statistics, "2026-11-20T00:00:00Z")


@unittest.skipUnless(HAS_GEO and (Path(DEFAULT_CACHE) / "acquisition.json").exists(), "Actual retained Paavo cache unavailable")
class RetainedNationalPaavoTests(unittest.TestCase):
    def test_actual_national_release_builds_offline_from_verified_retained_sources(self):
        with tempfile.TemporaryDirectory() as directory, patch("requests.request", side_effect=AssertionError("Offline build made a network request")):
            manifest = build(DEFAULT_CACHE, directory, offline=True)
            self.assertEqual(manifest["area_count"], 3018)
            self.assertEqual(manifest["metric_count"], len(METRIC_SPECS))
            result = validate(directory)
            self.assertEqual(result["area_count"], 3018)
            pointer = json.loads((Path(directory) / "current.json").read_bytes())
            release = (Path(directory) / pointer["manifest_url"]).parent
            records = {}
            for artifact in manifest["artifacts"]:
                self.assertLessEqual(artifact["bytes"], 5_000_000)
                payload = json.loads((release / artifact["url"]).read_bytes())
                for feature in payload["features"]:
                    records[feature["pno"]] = feature
            self.assertEqual(records["20100"]["names"]["sv"], "Åbo centrum")
            self.assertEqual(records["00100"]["municipality_code"], "091")
            self.assertEqual(records["00100"]["metrics"]["atlas_population"], 18492)
            self.assertEqual(records["20100"]["metrics"]["atlas_population"], 31156)
            self.assertNotIn("00002", records, "No polygon is fabricated for an absent delivery-only code")
            self.assertTrue(any(feature["metrics"]["atlas_income"] is None for feature in records.values()))
            self.assertTrue(any(feature["names"]["sv"].startswith("Vasa") for feature in records.values()))
            search_index = json.loads((release / manifest["search_index"]["url"]).read_bytes())
            self.assertEqual(len(search_index["areas"]), 3018)
            self.assertEqual(len(search_index["municipalities"]), 308)
            municipalities = {row["code"]: row["names"] for row in search_index["municipalities"]}
            self.assertEqual(municipalities["853"]["sv"], "Åbo")
            self.assertEqual(municipalities["091"]["sv"], "Helsingfors")


if __name__ == "__main__":
    unittest.main()
