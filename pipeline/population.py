"""A complete bounded official 1 km grid query, retaining its original totals."""
import json
import hashlib
import math
from pathlib import Path
from urllib.parse import urlencode
import xml.etree.ElementTree as ET
from .common import request_bytes, request_json, snapshot, write_json
from .acquire_pbf import file_hash

URL = "https://geo.stat.fi/geoserver/vaestoruutu/wfs"


def grid_bounds(bounds):
    return tuple(int(v // 1000 * 1000) if i < 2 else int(math.ceil(v / 1000) * 1000) for i, v in enumerate(bounds))


def records_hash(records):
    return hashlib.sha256(json.dumps(records, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()).hexdigest()


def input_identity(bounds, records, source):
    return {"bounds": list(bounds), "source_id": source["id"], "files": source["files"], "records_sha256": records_hash(records)}


def normalise_pages(pages, year):
    features, seen, total = [], set(), None
    for offset, page in pages:
        if offset != len(features): raise ValueError("Population pages are incomplete or out of order")
        if total is not None and page["numberMatched"] != total: raise ValueError("Population pagination changed")
        total = page["numberMatched"]
        if type(total) is not int or total < 0 or page.get("numberReturned") != len(page["features"]): raise ValueError("Unsupported population response")
        for feature in page["features"]:
            p = feature["properties"]
            if p["grd_id"] in seen or type(p["vaesto"]) is not int or p["vaesto"] < 0: raise ValueError("Missing/duplicate/suppressed total population")
            if p["xkoord"] % 1000 or p["ykoord"] % 1000: raise ValueError("Unexpected grid origin; review alignment")
            seen.add(p["grd_id"])
            features.append({"source_grid_id": p["grd_id"], "x": p["xkoord"], "y": p["ykoord"], "source_population": p["vaesto"], "reference_date": f"{year}-12-31"})
        if len(features) > total or (not page["features"] and len(features) < total): raise ValueError("Incomplete population grid query")
    if total is None or len(features) != total: raise ValueError("Incomplete population grid query")
    return features


def population_layer(capabilities, year):
    names = [e.text for e in ET.fromstring(capabilities).findall(".//{http://www.opengis.net/wfs/2.0}FeatureType/{http://www.opengis.net/wfs/2.0}Name")]
    matches = [n for n in names if year in n and n.endswith("_1km")]
    if len(matches) != 1: raise ValueError("Expected one official polygon population layer for the cohort year")
    return matches[0]


def retained_population(root, result, bounds, year):
    if result["bounds"] != list(bounds): raise ValueError("Population cache belongs to a different analysis domain")
    source = result["source"]
    if source["state"] != "complete": raise ValueError("Incomplete population source receipt")
    files = source["files"]
    pages = []
    for filename, digest in files.items():
        if Path(filename).name != filename or file_hash(root / filename) != digest:
            raise ValueError("Population source checksum mismatch")
        if filename.startswith("page-") and filename.endswith(".json"):
            pages.append((int(Path(filename).stem.split("-")[1]), json.loads((root / filename).read_text(encoding="utf-8"))))
        elif filename != "capabilities.xml": raise ValueError("Unknown retained population artifact")
    if "capabilities.xml" not in files: raise ValueError("Missing retained population capabilities")
    population_layer((root / "capabilities.xml").read_bytes(), year)
    digest = hashlib.sha256(json.dumps(files, sort_keys=True).encode()).hexdigest()
    if source["id"] != f"{source['provider']}-{digest[:16]}": raise ValueError("Population source identity mismatch")
    records = normalise_pages(sorted(pages), year)
    if source["record_count"] != len(records) or records != result["records"]:
        raise ValueError("Population normalized cache differs from retained source pages")
    normalized_hash = records_hash(records)
    if source.get("records_sha256", normalized_hash) != normalized_hash: raise ValueError("Population normalized checksum mismatch")
    return records, {**source, "records_sha256": normalized_hash}


def acquire(bounds, year="2025", *, regional=False):
    identity = hashlib.sha256(json.dumps(list(bounds)).encode()).hexdigest()[:16]
    root = Path("data/raw/population") / (f"region-{year}-{identity}" if regional else f"pilot-{year}")
    cache = root / "snapshot.json"
    if cache.exists():
        result = json.loads(cache.read_text(encoding="utf-8"))
        return retained_population(root, result, bounds, year)
    root.mkdir(parents=True, exist_ok=True)
    capabilities = request_bytes(URL + "?service=WFS&request=GetCapabilities&version=2.0.0")
    (root / "capabilities.xml").write_bytes(capabilities)
    layer = population_layer(capabilities, year)
    paths = [root / "capabilities.xml"]
    def download_pages():
        offset = 0
        for _ in range(30):
            query = {"service": "WFS", "request": "GetFeature", "version": "2.0.0", "typeNames": layer, "outputFormat": "application/json", "srsName": "EPSG:3067", "bbox": ",".join(map(str, bounds)) + ",EPSG:3067", "count": 1000, "startIndex": offset, "sortBy": "grd_id"}
            page = request_json(URL + "?" + urlencode(query))
            path = root / f"page-{offset}.json"; write_json(path, page); paths.append(path)
            yield offset, page
            offset += len(page["features"])
            if offset == page["numberMatched"]: return
        raise ValueError("Population page limit exceeded")
    features = normalise_pages(download_pages(), year)
    source = snapshot("Statistics Finland population grid", URL, paths, len(features), "complete bounded 1 km grid query; absent grids remain unknown in this pilot")
    source["records_sha256"] = records_hash(features)
    write_json(cache, {"bounds": list(bounds), "records": features, "source": source})
    print(f"Official 1 km population context: {len(features):,} source grids", flush=True)
    return features, source
