"""Real populated H3 backbone; this does not compute livability scores.

python -m pipeline.livability_grid fetch --cities turku
python -m pipeline.livability_grid build --cities turku
python -m pipeline.livability_grid validate --cities turku

All intersections and 500 m buffering use EPSG:3067. Positive official 1 km
population polygons intersecting the official 1:10,000 municipal boundary are
clipped first, buffered, then clipped to that boundary again. H3 selection uses
positive polygon overlap, not centre containment, so small islands are retained.
Exported boundary cells are clipped H3 fragments; their IDs remain genuine H3
indices. No 1 km residents are allocated to hexagons. Municipal boundaries contain
water, therefore coastal water within the 500 m footprint can remain: this is a
populated-grid context footprint, not a land mask or a validated urban boundary.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlencode

import h3
import requests
import shapefile
from pyproj import CRS, Transformer
from shapely import make_valid, transform as shapely_transform
from shapely.geometry import Polygon, MultiPolygon, box, mapping, shape
from shapely.ops import unary_union, clip_by_rect
from shapely.strtree import STRtree

from .population import grid_bounds, normalise_pages, population_layer, retained_population
from .platform_fixture import metrics as fixture_metric_definitions

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / "data/platform-cache/livability"
OUT = ROOT / "public/data/livability"
POP_URL = "https://geo.stat.fi/geoserver/vaestoruutu/wfs"
BOUNDARY_BASE = "https://www.nic.funet.fi/index/geodata/mml/hallintorajat_10k/2025/"
BOUNDARY_STEM = "SuomenKuntajako_2025_10k"
NLS_URL = "https://www.maanmittauslaitos.fi/kartat-ja-paikkatieto/aineistot-ja-rajapinnat/tuotekuvaukset/hallinnolliset-aluejaot-vektori"
POP_INFO_URL = "https://stat.fi/fi/palvelut/tilastodatapalvelut/paikkatietoaineistot/vaestoruutuaineisto-1-km"
PROJECT = Transformer.from_crs(4326, 3067, always_xy=True)
GEOGRAPHIC = Transformer.from_crs(3067, 4326, always_xy=True)
MAX_BYTES = 5_000_000
ATTRIBUTION = [
    {"name": "Statistics Finland: population grid 1 km × 1 km, 2025", "url": POP_INFO_URL, "license": "CC BY 4.0"},
    {"name": "National Land Survey of Finland: Administrative divisions (vector), 1:10,000, 2025; supplied 2026-11-20", "url": NLS_URL, "license": "CC BY 4.0"},
]


def transform(function, geometry):
    return shapely_transform(geometry, function, interleaved=False)


def request_bytes(url):
    # Requests uses the workspace's up-to-date certifi trust bundle on Windows.
    response = requests.get(url, headers={"User-Agent": "Kotihiiri-Livability/0.4 (public offline ETL)"}, timeout=60)
    response.raise_for_status()
    return response.content


def request_json(url):
    value = json.loads(request_bytes(url))
    if not isinstance(value, dict) or value.get("error") or value.get("errors"):
        raise ValueError("Unsupported upstream JSON response")
    return value


def now():
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def digest(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def write(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(",", ":")) + "\n", encoding="utf-8")


def selected_cities(names):
    cities = json.loads((ROOT / "config/livability-cities.json").read_text(encoding="utf-8"))["cities"]
    if names == ["all"]:
        return cities
    chosen = [city for city in cities if city["slug"] in names]
    if len(chosen) != len(set(names)):
        raise ValueError("Unknown or repeated city slug")
    return chosen


def fetch_boundaries(cache=CACHE):
    root = Path(cache) / "nls-2025-10k"
    receipt = root / "receipt.json"
    if receipt.exists():
        return load_boundaries(cache)
    root.mkdir(parents=True, exist_ok=True)
    files = {}
    for extension in ("shp", "shx", "dbf", "prj"):
        filename = f"{BOUNDARY_STEM}.{extension}"
        path = root / filename
        path.write_bytes(request_bytes(BOUNDARY_BASE + filename))
        files[filename] = {"sha256": digest(path), "bytes": path.stat().st_size, "url": BOUNDARY_BASE + filename}
    write(receipt, {"provider": "National Land Survey of Finland", "dataset": "Administrative divisions (vector), 1:10,000, 2025", "vintage": "2025-01-01", "fetched_at": now(), "license": "CC BY 4.0", "source_url": NLS_URL, "distributor_url": BOUNDARY_BASE, "files": files})
    return load_boundaries(cache)


def load_boundaries(cache=CACHE):
    root = Path(cache) / "nls-2025-10k"
    receipt = json.loads((root / "receipt.json").read_text(encoding="utf-8"))
    for filename, entry in receipt["files"].items():
        path = root / filename
        if Path(filename).name != filename or digest(path) != entry["sha256"] or path.stat().st_size != entry["bytes"]:
            raise ValueError("Municipal boundary source checksum mismatch")
    source_crs = CRS.from_wkt((root / f"{BOUNDARY_STEM}.prj").read_text())
    if not source_crs.equals(CRS.from_epsg(3067)):
        raise ValueError("Municipal boundaries must be in EPSG:3067")
    reader = shapefile.Reader(str(root / f"{BOUNDARY_STEM}.shp"), encoding="latin1")
    parts = {}
    for item in reader.iterShapeRecords():
        props = item.record.as_dict()
        code = str(props.get("NATCODE", ""))
        if len(code) != 3 or not code.isdigit() or code == "000":
            raise ValueError(f"Unsupported boundary municipality field: {list(props)}")
        geom = make_valid(shape(item.shape.__geo_interface__))
        parts.setdefault(code, []).append(geom)
    return {code: polygonal(unary_union(geometries)) for code, geometries in parts.items()}, receipt


def polygonal(geometry):
    if isinstance(geometry, (Polygon, MultiPolygon)):
        return geometry
    return unary_union([part for part in getattr(geometry, "geoms", []) if isinstance(part, (Polygon, MultiPolygon))])


def cached_population(bounds, cache=CACHE):
    """Reuse the smallest complete, checksum-verified retained official query."""
    candidates = []
    paths = list((ROOT / "data/raw/population").glob("*/snapshot.json")) + list((Path(cache) / "population").glob("*/snapshot.json"))
    for path in paths:
        result = json.loads(path.read_text(encoding="utf-8"))
        b = result["bounds"]
        if b[0] <= bounds[0] and b[1] <= bounds[1] and b[2] >= bounds[2] and b[3] >= bounds[3]:
            candidates.append(((b[2] - b[0]) * (b[3] - b[1]), str(path), result))
    if not candidates:
        return None
    _, path_text, result = min(candidates)
    path = Path(path_text)
    records, source = retained_population(path.parent, result, result["bounds"], "2025")
    for filename in source["files"]:
        if filename.startswith("page-"):
            page = json.loads((path.parent / filename).read_text(encoding="utf-8"))
            for feature in page["features"]:
                verify_grid_polygon(feature)
    return records, {**source, "retained_snapshot": str(path.relative_to(ROOT)).replace("\\", "/"), "snapshot_sha256": digest(path)}


def verify_grid_polygon(feature):
    properties = feature["properties"]
    x, y = properties["xkoord"], properties["ykoord"]
    if x % 1000 or y % 1000:
        raise ValueError("Unexpected source grid origin")
    geometry = shape(feature["geometry"])
    expected = (x, y, x + 1000, y + 1000)
    if geometry.geom_type != "Polygon" or not geometry.is_valid or any(abs(a - b) > .02 for a, b in zip(geometry.bounds, expected)) or abs(geometry.area - 1_000_000) > 50:
        raise ValueError("Population polygon does not match its lower-left EPSG:3067 grid origin")


def fetch_population(bounds, city, cache=CACHE):
    available = cached_population(bounds, cache)
    if available:
        return available
    root = Path(cache) / "population" / city
    root.mkdir(parents=True, exist_ok=True)
    capabilities = request_bytes(POP_URL + "?service=WFS&request=GetCapabilities&version=2.0.0")
    (root / "capabilities.xml").write_bytes(capabilities)
    layer = population_layer(capabilities, "2025")
    paths, pages, offset = [root / "capabilities.xml"], [], 0
    for _ in range(100):
        query = {"service": "WFS", "version": "2.0.0", "request": "GetFeature", "typeNames": layer, "outputFormat": "application/json", "srsName": "EPSG:3067", "bbox": ",".join(map(str, bounds)) + ",EPSG:3067", "count": 1000, "startIndex": offset, "sortBy": "grd_id"}
        page = request_json(POP_URL + "?" + urlencode(query))
        path = root / f"page-{offset}.json"
        write(path, page)
        paths.append(path)
        pages.append((offset, page))
        offset += len(page["features"])
        if offset == page["numberMatched"]:
            break
        if not page["features"]:
            raise ValueError("Incomplete population query")
    else:
        raise ValueError("Population query exceeds page limit")
    records = normalise_pages(pages, "2025")
    files = {path.name: digest(path) for path in paths}
    source_id = hashlib.sha256(json.dumps(files, sort_keys=True).encode()).hexdigest()
    source = {"id": f"Statistics Finland population grid-{source_id[:16]}", "provider": "Statistics Finland population grid", "url": POP_URL, "fetched_at": now(), "licence": "CC BY 4.0", "state": "complete", "record_count": len(records), "scope": "Complete bounded 2025 1 km population grid query", "files": files}
    write(root / "snapshot.json", {"bounds": list(bounds), "records": records, "source": source})
    return cached_population(bounds, cache)


def populated_footprint(records, municipality, buffer_m=500):
    """Positive source grids only; never interpret absent or suppressed as zero."""
    if municipality.is_empty or not municipality.is_valid or buffer_m < 0:
        raise ValueError("Invalid municipality geometry or buffer")
    grids, identities = [], []
    for record in records:
        population = record.get("source_population")
        if type(population) is not int or population <= 0:
            continue
        x, y = record["x"], record["y"]
        if x % 1000 or y % 1000:
            raise ValueError("Expected official lower-left 1 km grid origin")
        fragment = box(x, y, x + 1000, y + 1000).intersection(municipality)
        if fragment.area > 0:
            grids.append(fragment)
            identities.append(record["source_grid_id"])
    if not grids:
        return Polygon(), []
    return polygonal(make_valid(unary_union(grids).buffer(buffer_m).intersection(municipality))), identities


def h3_fragments(footprint, resolution):
    if resolution not in (8, 9):
        raise ValueError("Supported H3 resolutions are 8 and 9")
    if footprint.is_empty:
        return []
    geographic = transform(GEOGRAPHIC.transform, footprint)
    indexes = h3.h3shape_to_cells_experimental(h3.geo_to_h3shape(mapping(geographic)), resolution, contain="overlap")
    # Bound each hex intersection's complexity. Lake-rich municipal footprints
    # can contain thousands of rings; intersecting the whole polygon repeatedly
    # would needlessly compare every cell with every distant shoreline.
    pieces = []
    west, south, east, north = footprint.bounds
    for x in range(math.floor(west / 5000) * 5000, math.ceil(east / 5000) * 5000, 5000):
        for y in range(math.floor(south / 5000) * 5000, math.ceil(north / 5000) * 5000, 5000):
            piece = polygonal(make_valid(clip_by_rect(footprint, x, y, x + 5000, y + 5000)))
            if not piece.is_empty:
                pieces.append(piece)
    tree = STRtree(pieces)
    fragments = []
    for identity in sorted(indexes):
        ring = [(lng, lat) for lat, lng in h3.cell_to_boundary(identity)]
        polygon = transform(PROJECT.transform, Polygon(ring))
        local = [pieces[int(index)] for index in tree.query(polygon)]
        clipped = polygonal(make_valid(polygon.intersection(unary_union(local))))
        if clipped.area > .01:
            fragments.append((identity, clipped))
    return fragments


def web_geometry(geometry):
    geographic = transform(GEOGRAPHIC.transform, geometry)
    result = mapping(geographic)
    def rounded(value):
        return [round(float(v), 7) for v in value] if isinstance(value[0], (int, float)) else [rounded(v) for v in value]
    rounded_geometry = shape({"type": result["type"], "coordinates": rounded(result["coordinates"])})
    # Decimal export precision can collapse a centimetre-scale ring or sliver.
    # Repair topology at the exported precision rather than shipping invalid GIS.
    if not rounded_geometry.is_valid:
        rounded_geometry = polygonal(make_valid(rounded_geometry))
    if rounded_geometry.is_empty or rounded_geometry.area <= 0:
        rounded_geometry = polygonal(make_valid(geographic))
    if rounded_geometry.is_empty or not rounded_geometry.is_valid:
        raise ValueError("Invalid exported H3 fragment geometry")
    return mapping(rounded_geometry)


def definitions(resolution):
    result = [m for m in fixture_metric_definitions() if m["domain"] == "livability"]
    for metric in result:
        metric.update({"source": {"name": "Indicator not acquired; geometry context uses Statistics Finland population grids only", "url": POP_INFO_URL, "license": "CC BY 4.0 (population footprint context only)"}, "vintage": "2025", "resolution": "grid_1km", "measurement_type": "derived", "coverage_pct": 0, "years_available": []})
    return result


def build_city(city, municipality, records, population_source, boundary_source, out_dir=OUT):
    footprint, source_ids = populated_footprint(records, municipality)
    if footprint.is_empty:
        raise ValueError("No populated footprint; do not publish a misleading empty city")
    generated_at, artifacts = now(), []
    limitations = [
        "Real H3 populated-grid backbone only. All livability indicators are unavailable (null); no livability score is calculated.",
        "2025 official 1 km population polygons intersecting the 2025 NLS 1:10,000 municipal boundary are clipped, buffered by 500 m and clipped again in EPSG:3067.",
        "H3 cells are selected by positive overlap; exported geometry is clipped to the populated footprint and municipal boundary. Boundary fragments are not complete regular hexagons.",
        "A populated 1 km grid does not locate residents within that square. No residents or density are allocated to H3 cells; source grid population remains context only.",
        "Municipal boundaries include water. Nearby shoreline water can remain inside the 500 m context buffer; no shoreline land mask is claimed.",
        "Grid and boundary vintage is 2025. Later municipal boundary changes are not silently substituted.",
        "The enriched tier describes intended source eligibility only; street imagery, lighting and satellite measurements have not been acquired.",
    ]
    for resolution in (8, 9):
        metrics = definitions(resolution)
        features = [{"id": f"{city['kunta']}:{identity}", "domain": "livability", "municipality_code": city["kunta"], "names": {locale: f"{name} · {identity}" for locale, name in city["names"].items()}, "geometry": web_geometry(geometry), "metrics": {m["id"]: None for m in metrics}, "tier": city["tier"], "spatial_resolution": f"h3_r{resolution}"} for identity, geometry in h3_fragments(footprint, resolution)]
        payload = {"schema_version": 1, "publication_state": "development", "generated_at": generated_at, "metrics": metrics, "features": features, "limitations": limitations, "attribution": ATTRIBUTION}
        # Shards respect the loader's 5 MB per-artifact transfer budget.
        chunks, chunk, chunk_bytes = [], [], 0
        for feature in features:
            feature_bytes = len(json.dumps(feature, ensure_ascii=False).encode()) + 1
            if chunk and chunk_bytes + feature_bytes > 4_500_000:
                chunks.append(chunk)
                chunk, chunk_bytes = [], 0
            chunk.append(feature)
            chunk_bytes += feature_bytes
        if chunk:
            chunks.append(chunk)
        for part, chunk in enumerate(chunks):
            filename = f"{city['slug']}_r{resolution}_{part}.json"
            path = Path(out_dir) / filename
            write(path, {**payload, "features": chunk})
            if path.stat().st_size > MAX_BYTES:
                raise ValueError("Livability shard exceeds 5 MB")
            artifacts.append({"url": filename, "sha256": digest(path), "bytes": path.stat().st_size, "feature_count": len(chunk), "municipality_codes": [city["kunta"]], "spatial_resolution": f"h3_r{resolution}"})
    meta = {"schema_version": 1, "city": city["slug"], "municipality_code": city["kunta"], "generated_at": generated_at, "publication_state": "development", "readiness": "populated_h3_backbone_only", "indicator_coverage_pct": 0, "h3_version": h3.__version__, "spatial_processing_crs": "EPSG:3067", "export_crs": "EPSG:4326", "buffer_m": 500, "selection": "positive H3 overlap, clipped output", "population_reference_date": "2025-12-31", "boundary_reference_date": "2025-01-01", "populated_source_grid_count": len(source_ids), "source_grid_ids": sorted(source_ids), "footprint_area_m2": round(footprint.area, 2), "population_source": population_source, "boundary_source": boundary_source, "artifacts": artifacts, "limitations": limitations}
    write(Path(out_dir) / f"{city['slug']}_meta.json", meta)
    return meta


def validate_city(city, out_dir=OUT):
    root = Path(out_dir)
    meta = json.loads((root / f"{city['slug']}_meta.json").read_text(encoding="utf-8"))
    seen = set()
    for entry in meta["artifacts"]:
        path = root / entry["url"]
        if Path(entry["url"]).name != entry["url"] or digest(path) != entry["sha256"] or path.stat().st_size != entry["bytes"] or path.stat().st_size > MAX_BYTES:
            raise ValueError("Livability artifact integrity/budget failure")
        payload = json.loads(path.read_text(encoding="utf-8"), parse_constant=lambda value: (_ for _ in ()).throw(ValueError(value)))
        if len(payload["features"]) != entry["feature_count"]:
            raise ValueError("Livability feature count mismatch")
        for feature in payload["features"]:
            identity = feature["id"].split(":", 1)[1]
            if feature["id"] in seen or not h3.is_valid_cell(identity) or h3.get_resolution(identity) != int(entry["spatial_resolution"][-1]):
                raise ValueError("Duplicate/invalid H3 cell")
            seen.add(feature["id"])
            geom = shape(feature["geometry"])
            if geom.is_empty or not geom.is_valid or not all(value is None for value in feature["metrics"].values()):
                raise ValueError("Invalid geometry or invented livability measurement")
    return {"city": city["slug"], "features": len(seen), "artifacts": len(meta["artifacts"]), "populated_source_grids": meta["populated_source_grid_count"]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["fetch", "build", "validate"])
    parser.add_argument("--cities", nargs="+", default=["turku"])
    parser.add_argument("--cache-dir", type=Path, default=CACHE)
    parser.add_argument("--out-dir", type=Path, default=OUT)
    args = parser.parse_args()
    cities = selected_cities(args.cities)
    if args.command == "validate":
        for city in cities:
            print(json.dumps(validate_city(city, args.out_dir)))
        return
    boundaries, boundary_source = fetch_boundaries(args.cache_dir) if args.command == "fetch" else load_boundaries(args.cache_dir)
    for city in cities:
        boundary = boundaries[city["kunta"]]
        bounds = grid_bounds(boundary.bounds)
        population = fetch_population(bounds, city["slug"], args.cache_dir) if args.command == "fetch" else cached_population(bounds, args.cache_dir)
        if population is None:
            raise ValueError(f"No complete retained population source for {city['slug']}; run fetch first")
        if args.command == "build":
            meta = build_city(city, boundary, *population, boundary_source, args.out_dir)
            print(json.dumps({"city": city["slug"], "counts": {f"r{r}": sum(a["feature_count"] for a in meta["artifacts"] if a["spatial_resolution"] == f"h3_r{r}") for r in (8, 9)}, "populated_grids": meta["populated_source_grid_count"]}), flush=True)
        else:
            print(f"Cached official boundary and complete population source for {city['slug']}", flush=True)


if __name__ == "__main__":
    main()
