"""Discover matching WFS display geometry. Never use this simplified layer for analysis."""
from pathlib import Path
from urllib.parse import urlencode
import xml.etree.ElementTree as ET
from .common import request_bytes, request_json, snapshot, write_json

URL = "https://geo.stat.fi/geoserver/tilastointialueet/wfs"


def positions(coordinates):
    if len(coordinates) >= 2 and isinstance(coordinates[0], (float, int)):
        yield coordinates
    else:
        for part in coordinates:
            yield from positions(part)


def acquire(output, year, codes):
    output = Path(output)
    output.mkdir(parents=True, exist_ok=True)
    capabilities = request_bytes(URL + "?" + urlencode({"service": "WFS", "request": "GetCapabilities", "version": "2.0.0"}))
    (output / "capabilities.xml").write_bytes(capabilities)
    root = ET.fromstring(capabilities)
    layers = [node.text for node in root.findall(".//{http://www.opengis.net/wfs/2.0}FeatureType/{http://www.opengis.net/wfs/2.0}Name")]
    layer = f"tilastointialueet:kunta1000k_{year}"
    if layer not in layers:
        raise ValueError("Matching boundary vintage unavailable; do not silently substitute")
    features, seen, total, files = [], set(), None, [output / "capabilities.xml"]
    for _ in range(100):
        url = URL + "?" + urlencode({"service": "WFS", "request": "GetFeature", "version": "2.0.0", "typeNames": layer, "outputFormat": "application/json", "srsName": "urn:ogc:def:crs:OGC::CRS84", "count": 100, "startIndex": len(features), "sortBy": "kunta"})
        page = request_json(url)
        path = output / f"boundaries-{len(features)}.json"
        write_json(path, page); files.append(path)
        if total is not None and page.get("numberMatched") != total:
            raise ValueError("Boundary pagination changed")
        total = page.get("numberMatched")
        if not isinstance(total, int) or page.get("type") != "FeatureCollection":
            raise ValueError("Unsupported boundary count/schema")
        batch = page["features"]
        if page.get("numberReturned") != len(batch):
            raise ValueError("Boundary page count mismatch")
        for feature in batch:
            properties = feature["properties"]
            code = properties["kunta"]
            if not isinstance(code, str) or len(code) != 3 or code in seen or properties["vuosi"] != int(year):
                raise ValueError("Invalid boundary identity or year")
            seen.add(code)
            if feature["geometry"]["type"] not in ("Polygon", "MultiPolygon"):
                raise ValueError("Invalid boundary geometry")
            points = list(positions(feature["geometry"]["coordinates"]))
            if not points or any(not (19 <= lon <= 32 and 59 <= lat <= 71) for lon, lat in points):
                raise ValueError("Unexpected boundary CRS/order")
        features.extend(batch)
        if len(features) == total:
            break
        if not batch or len(features) > total:
            raise ValueError("Incomplete boundaries")
    else:
        raise ValueError("Boundary pagination safety bound exceeded")
    selected, bounds = [], {}
    for feature in features:
        code = feature["properties"]["kunta"]
        if code in codes:
            points = list(positions(feature["geometry"]["coordinates"]))
            bounds[code] = [min(p[0] for p in points), min(p[1] for p in points), max(p[0] for p in points), max(p[1] for p in points)]
            selected.append({"type": "Feature", "id": code, "geometry": feature["geometry"], "properties": {"municipality_code": code, "display_only": True}})
    if set(bounds) != set(codes):
        raise ValueError("Missing selected municipality boundary")
    return {"type": "FeatureCollection", "features": selected}, bounds, snapshot("statfin-boundaries", URL, files, len(features), f"{year} municipalities; 1:1,000,000 display geometry")
