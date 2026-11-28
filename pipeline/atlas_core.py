"""Cached national Paavo postal-area acquisition and offline platform export.

Run with the repository's geospatial Python environment. This adapter reads
reviewed source columns only; it never substitutes fixtures for missing data.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import hashlib
import json
import math
from pathlib import Path
import re
import time
from urllib.parse import urlencode
import xml.etree.ElementTree as ET

WFS = "https://geo.stat.fi/geoserver/postialue/wfs"
MUNICIPAL_WFS = "https://geo.stat.fi/geoserver/tilastointialueet/wfs"
PXWEB_ROOT = "https://pxdata.stat.fi/PxWeb/api/v1/en/Postinumeroalueittainen_avoin_tieto/Postinumeroalueittainen_avoin_tieto__2026/"
DEFAULT_CACHE = "data/platform-cache/atlas"
DEFAULT_OUT = "public/data/atlas"
MAX_BYTES = 5_000_000
SOURCE_YEAR = 2024
BOUNDARY_YEAR = 2026
METRIC_COLUMNS = ["he_vakiy", "he_kika", "hr_mtu", "tr_mtu", "te_taly", "te_takk", "te_as_valj", "ra_asunn", "ra_as_kpa", "pt_tyoll", "pt_tyott"]
METRIC_SPECS = [
    ("he_vakiy", "atlas_population", "Asukkaat", "Population", "Invånare", "persons"),
    ("he_kika", "atlas_mean_age", "Asukkaiden keski-ikä", "Mean age", "Invånarnas medelålder", "years"),
    ("hr_mtu", "atlas_income", "Asukkaiden mediaanitulot", "Median disposable income", "Invånarnas medianinkomst", "€/year"),
    ("tr_mtu", "atlas_household_income", "Talouksien mediaanitulot", "Median household disposable income", "Hushållens medianinkomst", "€/year"),
    ("te_taly", "atlas_households", "Kotitaloudet", "Households", "Hushåll", "households"),
    ("te_takk", "atlas_household_size", "Talouksien keskikoko", "Mean household size", "Hushållens medelstorlek", "persons/household"),
    ("te_as_valj", "atlas_floor_area_person", "Asumisväljyys", "Floor area per person", "Bostadsyta per person", "m²/person"),
    ("ra_asunn", "atlas_dwellings", "Asunnot", "Dwellings", "Bostäder", "dwellings"),
    ("ra_as_kpa", "atlas_dwelling_area", "Asuntojen keskipinta-ala", "Mean dwelling floor area", "Bostädernas medelyta", "m²"),
    ("pt_tyoll", "atlas_employed", "Työlliset asukkaat", "Employed inhabitants", "Sysselsatta invånare", "persons"),
    ("pt_tyott", "atlas_unemployed", "Työttömät asukkaat", "Unemployed inhabitants", "Arbetslösa invånare", "persons"),
]


def utc_now():
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def json_bytes(value):
    return (json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(",", ":"), sort_keys=True) + "\n").encode("utf-8")


def write_json(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(json_bytes(value))


def digest(content):
    return hashlib.sha256(content).hexdigest()


def cached_request(url, cache_dir=DEFAULT_CACHE, *, offline=False, payload=None):
    """Every response is retained with a verifiable request and content receipt."""
    request = {"method": "POST" if payload is not None else "GET", "url": url, "payload": payload}
    key = digest(json_bytes(request))
    directory = Path(cache_dir) / "raw"
    body_path, receipt_path = directory / f"{key}.body", directory / f"{key}.receipt.json"
    if body_path.exists() and receipt_path.exists():
        content = body_path.read_bytes()
        receipt = json.loads(receipt_path.read_bytes())
        if receipt["request"] != request or receipt["sha256"] != digest(content) or receipt["bytes"] != len(content):
            raise ValueError(f"Cached source integrity mismatch: {key}")
        return content, receipt
    if offline:
        raise FileNotFoundError(f"Source not cached for offline build: {url}")
    import requests
    for attempt in range(3):
        try:
            response = requests.request(request["method"], url, json=payload,
                                        headers={"User-Agent": "KotihiiriMapPlatform/0.4 (Paavo open-data ETL)"}, timeout=(15, 90))
            response.raise_for_status()
            content = response.content
            if len(content) > 200_000_000:
                raise ValueError("Upstream response exceeds retained source budget")
            receipt = {"request": request, "sha256": digest(content), "bytes": len(content),
                       "fetched_at": utc_now(), "content_type": response.headers.get("Content-Type"),
                       "status": response.status_code, "cache_key": key}
            directory.mkdir(parents=True, exist_ok=True)
            body_path.write_bytes(content)
            write_json(receipt_path, receipt)
            return content, receipt
        except requests.RequestException:
            if attempt == 2:
                raise
            time.sleep(1 + attempt)


def wfs_url(**parameters):
    return WFS + "?" + urlencode({"service": "WFS", "version": "2.0.0", **parameters})


def municipality_url(**parameters):
    return MUNICIPAL_WFS + "?" + urlencode({"service": "WFS", "version": "2.0.0", **parameters})


def capability_layers(content):
    root = ET.fromstring(content)
    return [node.text for node in root.findall(".//{*}FeatureType/{*}Name") if node.text]


def describe_properties(content):
    root = ET.fromstring(content)
    return {node.attrib["name"]: node.attrib.get("type", "") for node in root.findall(".//{*}sequence/{*}element") if "name" in node.attrib}


def discover(cache_dir=DEFAULT_CACHE, *, offline=False):
    content, _ = cached_request(wfs_url(request="GetCapabilities"), cache_dir, offline=offline)
    layers = capability_layers(content)
    return layers


def acquire(cache_dir=DEFAULT_CACHE, *, offline=False):
    layers = discover(cache_dir, offline=offline)
    geometry_layer, statistics_layer = "postialue:pno_2026", "postialue:pno_tilasto_2026"
    if any(layer not in layers for layer in [geometry_layer, statistics_layer]):
        raise ValueError("Reviewed 2026 Paavo layers are absent; inspect upstream metadata")
    schemas = {}
    receipts = {}
    for kind, layer in [("geometries", geometry_layer), ("statistics", statistics_layer)]:
        content, receipt = cached_request(wfs_url(request="DescribeFeatureType", typeNames=layer), cache_dir, offline=offline)
        schemas[kind] = describe_properties(content)
        receipts[f"{kind}_schema"] = receipt
    geometry_fields = ["posti_alue", "nimi", "namn", "kunta", "vuosi", "geom"]
    statistic_fields = ["postinumeroalue", "vuosi", *METRIC_COLUMNS]
    for kind, fields in [("geometries", geometry_fields), ("statistics", statistic_fields)]:
        if not set(fields).issubset(schemas[kind]):
            raise ValueError(f"Upstream schema lost reviewed columns: {set(fields) - set(schemas[kind])}")
    for kind, layer, fields in [("geometries", geometry_layer, geometry_fields), ("statistics", statistics_layer, statistic_fields)]:
        url = wfs_url(request="GetFeature", typeNames=layer, outputFormat="application/json", srsName="EPSG:3067", count=10000, propertyName=",".join(fields))
        content, receipt = cached_request(url, cache_dir, offline=offline)
        data = json.loads(content)
        if data.get("type") != "FeatureCollection" or not 2900 <= len(data.get("features", [])) <= 3150:
            raise ValueError(f"Unexpected national {kind} coverage; cannot export truncated input")
        if isinstance(data.get("totalFeatures"), int) and data["totalFeatures"] != len(data["features"]):
            raise ValueError("Truncated WFS feature collection")
        receipts[kind] = receipt
    metadata, receipts["pxweb_metadata"] = cached_request(PXWEB_ROOT, cache_dir, offline=offline)
    metadata = json.loads(metadata)
    if "variables" not in metadata or not any(v.get("code", "").startswith("postinumeroalue") for v in metadata["variables"]):
        raise ValueError("Unexpected Paavo PxWeb metadata")
    document, receipts["source_manual"] = cached_request("https://stat.fi/media/uploads/tup/paavo/paavo2026_kuvaus_en.pdf", cache_dir, offline=offline)
    if not document.startswith(b"%PDF"):
        raise ValueError("Paavo source manual is not a PDF")
    municipal_layer = "tilastointialueet:kunta1000k_2026"
    content, receipts["municipal_schema"] = cached_request(municipality_url(request="DescribeFeatureType", typeNames=municipal_layer), cache_dir, offline=offline)
    if not {"kunta", "vuosi", "nimi", "namn", "name"}.issubset(describe_properties(content)):
        raise ValueError("Official municipality-name schema changed")
    content, receipts["municipal_names"] = cached_request(municipality_url(request="GetFeature", typeNames=municipal_layer, outputFormat="application/json", count=1000, propertyName="kunta,vuosi,nimi,namn,name"), cache_dir, offline=offline)
    names = json.loads(content)
    if len(names.get("features", [])) != 308 or names.get("totalFeatures") != 308:
        raise ValueError("Official 2026 municipality names are incomplete")
    manifest = {"schema_version": 1, "provider": "Statistics Finland", "boundary_year": BOUNDARY_YEAR,
                "statistical_year": SOURCE_YEAR, "receipts": receipts}
    write_json(Path(cache_dir) / "acquisition.json", manifest)
    return manifest


def read_retained(receipt, cache_dir=DEFAULT_CACHE):
    content = (Path(cache_dir) / "raw" / f"{receipt['cache_key']}.body").read_bytes()
    if digest(content) != receipt["sha256"] or len(content) != receipt["bytes"]:
        raise ValueError("Retained Paavo response failed integrity verification")
    return content


def source_number(value):
    # Paavo's official manual explicitly defines -1 as geographic suppression.
    if value is None or value == -1 or value in ("...", "…", ".."):
        return None
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or value < 0:
        raise ValueError(f"Unexpected Paavo numeric value: {value!r}")
    return value


def exact_code(value, length, field):
    if not isinstance(value, str) or not re.fullmatch(rf"\d{{{length}}}", value):
        raise ValueError(f"Invalid {field}; source codes must preserve leading zeros")
    return value


def percentile(values, fraction):
    ordered = sorted(value for value in values if value is not None)
    if not ordered:
        return None
    position = (len(ordered) - 1) * fraction
    lower = math.floor(position)
    return round(ordered[lower] + (ordered[min(lower + 1, len(ordered) - 1)] - ordered[lower]) * (position - lower), 4)


def rounded_geometry(geometry, precision=6):
    from shapely.geometry import mapping, shape
    def rounded(value, decimals):
        if isinstance(value, (tuple, list)):
            return [rounded(item, decimals) for item in value]
        return round(value, decimals)
    mapped = mapping(geometry)
    for decimals in (precision, precision + 1, precision + 2):
        result = {"type": mapped["type"], "coordinates": rounded(mapped["coordinates"], decimals)}
        candidate = shape(result)
        if candidate.is_valid and not candidate.is_empty:
            return result
    raise ValueError("Display precision invalidated a postal geometry")


def build_payload(geometries, statistics, generated_at, *, simplify_metres=125):
    """Join exact postal keys and simplify shared boundaries in EPSG:3067."""
    from pyproj import Transformer
    from shapely.geometry import shape
    import shapely

    if geometries.get("crs", {}).get("properties", {}).get("name") not in ("urn:ogc:def:crs:EPSG::3067", "EPSG:3067"):
        raise ValueError("Postal source CRS must explicitly be EPSG:3067")
    observations = {}
    for feature in statistics["features"]:
        props = feature["properties"]
        pno = exact_code(props["postinumeroalue"], 5, "postal code")
        if pno in observations or props["vuosi"] != BOUNDARY_YEAR:
            raise ValueError("Duplicate statistics or unexpected publication vintage")
        observations[pno] = {identity: source_number(props[column]) for column, identity, *_ in METRIC_SPECS}
    for feature in geometries["features"]:
        exact_code(feature["properties"]["posti_alue"], 5, "postal code")
    source_features = sorted(geometries["features"], key=lambda feature: feature["properties"]["posti_alue"])
    keys = [exact_code(feature["properties"]["posti_alue"], 5, "postal code") for feature in source_features]
    if len(set(keys)) != len(keys) or set(keys) != set(observations):
        raise ValueError("Postal polygon/statistical coverage mismatch or duplicate keys")
    projected = [shape(feature["geometry"]) for feature in source_features]
    if not projected or any(g.is_empty or not g.is_valid or g.geom_type not in ("Polygon", "MultiPolygon") for g in projected):
        raise ValueError("Invalid source postal polygons")
    if not shapely.coverage_is_valid(projected):
        raise ValueError("Source postal polygons do not form a non-overlapping coverage")
    simplified = shapely.coverage_simplify(projected, simplify_metres)
    if any(g.is_empty or not g.is_valid for g in simplified):
        raise ValueError("Projected simplification invalidated postal geometries")
    transformer = Transformer.from_crs("EPSG:3067", "EPSG:4326", always_xy=True)
    features = []
    swedish_fallbacks = 0
    for original, geometry in zip(source_features, simplified):
        props = original["properties"]
        pno = props["posti_alue"]
        municipality = exact_code(props["kunta"], 3, "municipality code")
        if props["vuosi"] != BOUNDARY_YEAR:
            raise ValueError("Unexpected polygon boundary vintage")
        name_fi, name_sv = props["nimi"], props.get("namn")
        if not isinstance(name_fi, str) or not name_fi.strip():
            raise ValueError("Postal polygon is missing its official name")
        if not isinstance(name_sv, str) or not name_sv.strip():
            name_sv = name_fi
            swedish_fallbacks += 1
        # Reprojection is nonlinear: densify long projected segments so straight
        # WGS84 display edges do not cut across narrow northern polygon arms.
        display = shapely.transform(shapely.segmentize(geometry, 1000), transformer.transform, interleaved=False)
        min_x, min_y, max_x, max_y = display.bounds
        if min_x < 19 or max_x > 31.6 or min_y < 59.4 or max_y > 70.2:
            raise ValueError("Reprojected postal polygon escapes Finland display bounds")
        try:
            display_geometry = rounded_geometry(display)
        except ValueError as error:
            raise ValueError(f"Postal area {pno}: {error}; {shapely.is_valid_reason(display)}") from error
        features.append({"id": f"atlas:{pno}", "domain": "atlas", "pno": pno,
                         "municipality_code": municipality, "names": {"fi": name_fi, "en": name_fi, "sv": name_sv},
                         "geometry": display_geometry, "metrics": observations[pno],
                         "years": {str(SOURCE_YEAR): observations[pno]}})
    metrics = []
    for column, identity, fi, en, sv, unit in METRIC_SPECS:
        values = [feature["metrics"][identity] for feature in features]
        metrics.append({"id": identity, "domain": "atlas", "labels": {"fi": fi, "en": en, "sv": sv},
                        "unit": unit, "direction": "neutral", "default_weight": 0,
                        "p05": percentile(values, .05), "p95": percentile(values, .95),
                        "source": {"name": f"Statistics Finland · Paavo 2026 · {column}",
                                   "url": wfs_url(request="GetFeature", typeNames="postialue:pno_tilasto_2026", outputFormat="application/json", count=1),
                                   "license": "CC BY 4.0"},
                        "vintage": str(SOURCE_YEAR), "resolution": "postal_code", "measurement_type": "measured",
                        "coverage_pct": round(100 * sum(value is not None for value in values) / len(features), 2),
                        "years_available": [SOURCE_YEAR]})
    payload = {"schema_version": 1, "publication_state": "development", "generated_at": generated_at,
               "metrics": metrics, "features": features,
               "limitations": [
                   "Official Statistics Finland Paavo observations: statistical reference year 2024, postal boundaries and municipality assignment 1 January 2026. Publication year is not measurement year.",
                   "Postal polygons use the official coastline-clipped 2026 layer. Shared boundaries are generalized together in EPSG:3067 before final EPSG:4326 display export; this is a thematic overview, not a cadastral boundary service.",
                   f"Coverage-preserving boundary simplification tolerance: {simplify_metres:g} metres. Polygon coordinates are rounded to at least six decimal places after reprojection.",
                   "Suppressed -1 observations and source nulls remain null. Missing delivery-only and PO-box postal identifiers receive no fabricated polygon or metric record.",
                   "All demographic, income, housing-stock and activity indicators are context only. No preferred population mix or composite neighbourhood quality score is inferred from them.",
                   "Income values are nominal disposable monetary income in the statistical year's euros. Counts of employed and unemployed inhabitants are not employment or unemployment rates.",
                   "The selected indicators all use one statistical year on the 2026 boundary vintage. Historical data, StatFin property prices/rents, hierarchy rollups and source acceptance audits remain separate work.",
                   f"Official Finnish and Swedish area names are retained; English uses the Finnish name. Swedish-name fallback count: {swedish_fallbacks}.",
               ]}
    report = {"area_count": len(features), "municipality_count": len({feature["municipality_code"] for feature in features}),
              "metric_count": len(metrics), "statistical_year": SOURCE_YEAR, "boundary_year": BOUNDARY_YEAR,
              "suppressed_or_null": {m["id"]: sum(f["metrics"][m["id"]] is None for f in features) for m in metrics},
              "swedish_name_fallbacks": swedish_fallbacks,
              "source_vertices": int(shapely.get_num_coordinates(projected).sum()),
              "display_vertices": int(shapely.get_num_coordinates(simplified).sum()),
              "simplification_metres": simplify_metres, "source_coverage_valid": True,
              "source_crs": "EPSG:3067", "display_crs": "EPSG:4326"}
    return payload, report


def build(cache_dir=DEFAULT_CACHE, out_dir=DEFAULT_OUT, *, offline=False, simplify_metres=125):
    # Acquire invokes only verified cache reads with --offline, including schemas.
    acquired = acquire(cache_dir, offline=offline)
    receipts = acquired["receipts"]
    geometries = json.loads(read_retained(receipts["geometries"], cache_dir))
    statistics = json.loads(read_retained(receipts["statistics"], cache_dir))
    municipal_source = json.loads(read_retained(receipts["municipal_names"], cache_dir))
    generated_at = max(receipt["fetched_at"] for receipt in receipts.values())
    payload, report = build_payload(geometries, statistics, generated_at, simplify_metres=simplify_metres)
    municipality_names = {}
    for feature in municipal_source["features"]:
        properties = feature["properties"]
        code = exact_code(properties["kunta"], 3, "municipality code")
        names = {"fi": properties["nimi"], "sv": properties["namn"], "en": properties["name"]}
        if code in municipality_names or properties["vuosi"] != BOUNDARY_YEAR or any(not isinstance(value, str) or not value.strip() for value in names.values()):
            raise ValueError("Invalid/duplicate official municipal name or boundary year")
        municipality_names[code] = names
    postal_municipalities = {feature["municipality_code"] for feature in payload["features"]}
    if not postal_municipalities.issubset(municipality_names):
        raise ValueError("Postal municipal codes do not join official 2026 municipal names")
    search_index = {"schema_version": 1,
                    "areas": [{key: feature[key] for key in ["id", "pno", "names", "municipality_code"]} for feature in payload["features"]],
                    "municipalities": [{"code": code, "names": names} for code, names in sorted(municipality_names.items())]}
    whole = json_bytes(payload)
    release_id = f"paavo2026-2024-{digest(whole)[:16]}"
    release_dir = Path(out_dir) / "releases" / release_id
    artifacts = []
    if len(whole) <= MAX_BYTES:
        parts = [("platform.json", payload, sorted({feature["municipality_code"] for feature in payload["features"]}))]
    else:
        groups = {}
        for feature in payload["features"]:
            groups.setdefault(feature["municipality_code"], []).append(feature)
        parts = [(f"municipalities/{code}.json", {**payload, "features": rows}, [code]) for code, rows in sorted(groups.items())]
    for filename, part, codes in parts:
        content = json_bytes(part)
        if len(content) > MAX_BYTES:
            raise ValueError(f"Atlas source artifact exceeds transfer budget: {filename}")
        target = release_dir / filename
        if target.exists() and target.read_bytes() != content:
            raise ValueError("Immutable Atlas release would be overwritten")
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(content)
        artifacts.append({"url": filename, "sha256": digest(content), "bytes": len(content), "municipality_codes": codes})
    manifest = {"schema_version": 1, "domain": "atlas", "release_id": release_id,
                "publication_state": "development", "generated_at": generated_at,
                "area_count": report["area_count"], "metric_count": report["metric_count"], "artifacts": artifacts}
    index_content = json_bytes(search_index)
    if len(index_content) > MAX_BYTES:
        raise ValueError("Atlas search index exceeds transfer budget")
    (release_dir / "search-index.json").write_bytes(index_content)
    manifest["search_index"] = {"url": "search-index.json", "sha256": digest(index_content), "bytes": len(index_content)}
    write_json(release_dir / "manifest.json", manifest)
    write_json(release_dir / "report.json", {**report, "national_payload_bytes": len(whole), "artifact_count": len(artifacts)})
    write_json(release_dir / "sources.json", acquired)
    pointer = {"schema_version": 1, "manifest_url": f"releases/{release_id}/manifest.json"}
    temporary = Path(out_dir) / "current.next.json"
    write_json(temporary, pointer)
    temporary.replace(Path(out_dir) / "current.json")
    validate(out_dir)
    return manifest


def validate(out_dir=DEFAULT_OUT):
    from shapely.geometry import shape
    root = Path(out_dir)
    pointer = json.loads((root / "current.json").read_bytes())
    manifest_path = (root / pointer["manifest_url"]).resolve()
    if not manifest_path.is_relative_to(root.resolve()):
        raise ValueError("Atlas pointer escapes output directory")
    manifest = json.loads(manifest_path.read_bytes())
    if manifest["domain"] != "atlas" or manifest["publication_state"] != "development":
        raise ValueError("Atlas export has wrong domain/publication state")
    pnos = set()
    for artifact in manifest["artifacts"]:
        path = (manifest_path.parent / artifact["url"]).resolve()
        if not path.is_relative_to(manifest_path.parent):
            raise ValueError("Atlas artifact escapes pinned release")
        content = path.read_bytes()
        if len(content) > MAX_BYTES or len(content) != artifact["bytes"] or digest(content) != artifact["sha256"]:
            raise ValueError("Atlas artifact integrity or transfer-budget failure")
        payload = json.loads(content, parse_constant=lambda value: (_ for _ in ()).throw(ValueError(f"Invalid JSON number: {value}")))
        if payload["publication_state"] != "development":
            raise ValueError("Real Atlas artifact has wrong publication state")
        metrics = {metric["id"]: metric for metric in payload["metrics"]}
        if len(metrics) != len(METRIC_SPECS):
            raise ValueError("Unexpected Atlas metric count")
        for metric in metrics.values():
            if metric["domain"] != "atlas" or metric["vintage"] != str(SOURCE_YEAR) or not metric["source"]["license"] or not metric["source"]["url"].startswith("https://"):
                raise ValueError("Atlas metric lacks audited source/vintage metadata")
        for feature in payload["features"]:
            pno = exact_code(feature["pno"], 5, "postal code")
            if pno in pnos or feature["id"] != f"atlas:{pno}":
                raise ValueError("Duplicate/mismatched postal identifier")
            pnos.add(pno)
            if feature["municipality_code"] not in artifact["municipality_codes"]:
                raise ValueError("Atlas artifact municipality scope mismatch")
            if set(feature["metrics"]) != set(metrics):
                raise ValueError("Atlas feature metrics differ from codebook")
            for value in feature["metrics"].values():
                if value is not None and (isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or value < 0):
                    raise ValueError("Atlas values must be finite observations or null")
            geometry = shape(feature["geometry"])
            if geometry.is_empty or not geometry.is_valid:
                raise ValueError("Invalid exported Atlas geometry")
            min_x, min_y, max_x, max_y = geometry.bounds
            if min_x < 19 or max_x > 31.6 or min_y < 59.4 or max_y > 70.2:
                raise ValueError("Atlas geometry escapes Finland")
    if len(pnos) != manifest["area_count"] or not 2900 <= len(pnos) <= 3150 or not {"00100", "20100"}.issubset(pnos):
        raise ValueError("National Atlas postal coverage is incomplete")
    reference = manifest["search_index"]
    index_path = (manifest_path.parent / reference["url"]).resolve()
    if not index_path.is_relative_to(manifest_path.parent):
        raise ValueError("Search index escapes pinned release")
    index_content = index_path.read_bytes()
    if len(index_content) != reference["bytes"] or digest(index_content) != reference["sha256"] or len(index_content) > MAX_BYTES:
        raise ValueError("Search index integrity failure")
    index = json.loads(index_content)
    if {area["pno"] for area in index["areas"]} != pnos or len(index["areas"]) != len(pnos):
        raise ValueError("Search index postal coverage mismatch")
    municipal_codes = {row["code"] for row in index["municipalities"]}
    if len(municipal_codes) != 308 or any(row["municipality_code"] not in municipal_codes for row in index["areas"]):
        raise ValueError("Search index municipality scope mismatch")
    return {"area_count": len(pnos), "artifacts": len(manifest["artifacts"]), "release_id": manifest["release_id"]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["discover", "inspect", "fetch", "build", "validate"])
    parser.add_argument("--cache-dir", default=DEFAULT_CACHE)
    parser.add_argument("--offline", action="store_true")
    parser.add_argument("--out-dir", default=DEFAULT_OUT)
    parser.add_argument("--simplify-metres", type=float, default=125)
    args = parser.parse_args()
    if args.command == "build":
        result = build(args.cache_dir, args.out_dir, offline=args.offline, simplify_metres=args.simplify_metres)
        print(json.dumps({"release_id": result["release_id"], "area_count": result["area_count"], "artifacts": len(result["artifacts"])}, indent=2))
        return
    if args.command == "validate":
        print(json.dumps(validate(args.out_dir), indent=2))
        return
    if args.command == "fetch":
        result = acquire(args.cache_dir, offline=args.offline)
        print(json.dumps({key: {"bytes": value["bytes"], "sha256": value["sha256"]} for key, value in result["receipts"].items()}, indent=2))
        return
    if args.command == "inspect":
        for layer in ["postialue:pno_2026", "postialue:pno_tilasto_2026"]:
            content, _ = cached_request(wfs_url(request="DescribeFeatureType", typeNames=layer), args.cache_dir, offline=args.offline)
            print(layer, describe_properties(content))
        content, _ = cached_request(municipality_url(request="DescribeFeatureType", typeNames="tilastointialueet:kunta1000k_2026"), args.cache_dir, offline=args.offline)
        print("Municipal schema", describe_properties(content))
        content, _ = cached_request(PXWEB_ROOT, args.cache_dir, offline=args.offline)
        metadata = json.loads(content)
        print(json.dumps({"title": metadata.get("title"), "variables": [{"code": v["code"], "count": len(v["values"])} for v in metadata.get("variables", [])]}, indent=2))
        return
    print("\n".join(discover(args.cache_dir, offline=args.offline)))


if __name__ == "__main__":
    main()
