"""Compact basemap geometry and lazy 5 km detail blocks for the pilot viewer."""
from collections import defaultdict
import json
from pathlib import Path
from .common import sha256
from .export import export_release
from .osm_geo import GEOGRAPHIC


def prepare(features, details, context, extra, metadata):
    blocks, index, roads, other = defaultdict(dict), {}, defaultdict(list), []
    focused = defaultdict(list)
    for feature in features:
        p = feature["properties"]
        detail = details[p["cell_id"]]
        for result in detail['categories'].values(): result['count_is_lower_bound'] = True
        p["category_scores"] = {g: value["score"] for g, value in detail["categories"].items()}
        _, _, x, y, code = p["cell_id"].split(":")
        x, y = int(x), int(y)
        block = f"detail_block_{x // 5000}_{y // 5000}"
        index[p["cell_id"]] = block
        blocks[block][p["cell_id"]] = detail
        if p["score"] is not None and p["score"] >= 65: focused[code].append((x + 125, y + 125, p["score"] ** 2))
    for feature in context:
        if feature["properties"].get("kind") != "road": other.append(feature); continue
        geometry = feature["geometry"]
        highway = feature["properties"].get("highway")
        group = "major" if highway in ("primary", "secondary", "tertiary") else "path" if highway in ("path", "footway", "steps", "cycleway") else "street"
        if geometry["type"] == "LineString": roads[group].append(geometry["coordinates"])
        elif geometry["type"] == "MultiLineString": roads[group].extend(geometry["coordinates"])
    for key, values in sorted(roads.items()):
        for offset in range(0, len(values), 1000):
            other.append({"type": "Feature", "properties": {"kind": "road", "highway": key}, "geometry": {"type": "MultiLineString", "coordinates": values[offset:offset + 1000]}})
    extra["detail_index"] = ("detail-index.json", index)
    for key, rows in blocks.items(): extra[key] = (f"details/{key}.json", rows)
    focus = {}
    for code, samples in focused.items():
        total = sum(p[2] for p in samples)
        x = sum(p[0] * p[2] for p in samples) / total
        y = sum(p[1] * p[2] for p in samples) / total
        a, b = GEOGRAPHIC.transform(x - 5000, y - 5000), GEOGRAPHIC.transform(x + 5000, y + 5000)
        focus[code] = [a[0], a[1], b[0], b[1]]
    metadata["focus_bounds"] = focus
    return features, {}, other, extra, metadata


def repack():
    root = Path("public/data/walking-pilot")
    pointer = json.loads((root / "current.json").read_text())
    manifest_path = root / pointer["manifest_url"]
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    base = manifest_path.parent
    def artifact(key):
        desc = manifest["artifacts"][key]
        path = base / desc["url"]
        if sha256(path) != desc["sha256"]: raise ValueError("Cannot repack an inconsistent release")
        return path
    def read(key): return json.loads(artifact(key).read_text(encoding="utf-8"))
    municipalities, places, cells, details, context = (read(k) for k in ("municipalities", "places", "cells", "details", "context"))
    if not details: raise ValueError("This release is already sharded; rebuild from its source if changes are needed")
    municipalities = [m for m in municipalities if m["code"] != "outside-pilot"]
    for place in places:
        if place["municipality_code"] == "outside-pilot": place["municipality_code"] = None
    extra = {key: (desc["url"], artifact(key).read_bytes() if key.startswith("surface_") else read(key)) for key, desc in manifest["artifacts"].items() if key not in ("municipalities", "places", "cells", "details", "context")}
    metadata = {k: manifest[k] for k in ("surface_coordinates", "pilot_codes", "source_date", "grid_m")}
    features, core_details, context, extra, metadata = prepare(cells["features"], details, context["features"], extra, metadata)
    release = export_release(root, "turku-raisio-v2", "walking_pilot", municipalities, places, {"type": "FeatureCollection", "features": features}, core_details, {"type": "FeatureCollection", "features": context}, manifest["sources"], manifest["limitations"], extra_files=extra, metadata=metadata, attribution=manifest["attribution"], model_id=manifest["model_id"])
    print(f"Packaged {len(features)} cells with lazy evidence blocks: {release}")


if __name__ == "__main__": repack()
