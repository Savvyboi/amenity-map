"""One bounded, cached pilot acquisition. Nationwide builds must use regional PBFs."""
import gzip
import hashlib
import json
from pathlib import Path
import urllib.parse
import urllib.request
from .common import sha256, utc_now, write_json


def acquire(config, refresh=False):
    west, south, east, north = config["data_bbox_wgs84"]
    bbox = f"({south},{west},{north},{east})"
    names = "|".join(config["municipality_names"])
    query = f'''[out:json][timeout:180][maxsize:536870912];
(
 way["highway"]{bbox};
 nwr["amenity"]{bbox}; nwr["shop"]{bbox}; nwr["leisure"]{bbox};
 way["building"]{bbox};
 way["natural"~"^(water|coastline|wood)$"]{bbox};
 way["landuse"~"^(forest|farmland|residential|industrial)$"]{bbox};
 rel["type"="multipolygon"]["natural"="water"]{bbox};
 rel["boundary"="administrative"]["admin_level"="8"]["name"~"^({names})$"];
);
(._; >>;);
out body;'''
    identity = hashlib.sha256(query.encode()).hexdigest()[:16]
    root = Path("data/raw/osm") / identity
    pointer = root / "current.json"
    if pointer.exists() and not refresh:
        meta = json.loads(pointer.read_text())
        path = root / meta["file"]
        if sha256(path) != meta["sha256"]:
            raise ValueError("Cached OSM snapshot checksum mismatch")
        print(f"Using retained OSM snapshot {path}", flush=True)
    else:
        root.mkdir(parents=True, exist_ok=True)
        run = utc_now().replace(":", "-")
        write_json(root / f"{run}-query.json", {"query": query, "endpoint": config["source"]})
        print("Acquiring one bounded OSM pilot snapshot (roads, amenities, buildings and land)…", flush=True)
        request = urllib.request.Request(config["source"], data=urllib.parse.urlencode({"data": query}).encode(), headers={"User-Agent": "FinnishAmenityMap/0.2 (bounded development pilot)", "Accept-Encoding": "gzip"})
        with urllib.request.urlopen(request, timeout=240) as response:
            raw = response.read()
            if response.headers.get("Content-Encoding") == "gzip":
                raw = gzip.decompress(raw)
        data = json.loads(raw)
        if data.get("remark") or not data.get("elements") or not data.get("osm3s", {}).get("timestamp_osm_base"):
            raise ValueError("Incomplete/error OSM response; preserving the previous snapshot")
        path = root / f"{run}.json.gz"
        path.write_bytes(gzip.compress(raw, mtime=0))
        meta = {"file": path.name, "sha256": sha256(path), "fetched_at": utc_now(), "source_updated_at": data["osm3s"]["timestamp_osm_base"], "record_count": len(data["elements"]), "query_sha256": hashlib.sha256(query.encode()).hexdigest()}
        write_json(pointer, meta)
    with gzip.open(path, "rt", encoding="utf-8") as handle:
        data = json.load(handle)
    source = {"id": "osm-" + meta["sha256"][:16], "provider": "OpenStreetMap contributors", "url": config["source"], "licence": "ODbL-1.0", "state": "complete", "record_count": meta["record_count"], "scope": "bounded Turku/Raisio pilot acquisition; map completeness is not established", "fetched_at": meta["fetched_at"], "source_updated_at": meta["source_updated_at"], "sha256": meta["sha256"], "bbox": config["data_bbox_wgs84"]}
    print(f"OSM: {source['record_count']:,} elements, snapshot {source['source_updated_at']}", flush=True)
    return data, source


if __name__ == "__main__":
    config = json.loads(Path("config/pilot.json").read_text())
    acquire(config)


def acquire_labels(config):
    """Small display-only query; it never alters the pinned routing snapshot."""
    root = Path("data/raw/osm-labels") / config["id"]
    cached = root / "snapshot.json"
    if cached.exists():
        value = json.loads(cached.read_text(encoding="utf-8"))
        return value["data"], value["source"]
    west, south, east, north = config["data_bbox_wgs84"]
    query = f'[out:json][timeout:30];node["place"~"^(suburb|quarter|neighbourhood)$"]({south},{west},{north},{east});out body;'
    request = urllib.request.Request(config["source"], data=urllib.parse.urlencode({"data": query}).encode(), headers={"User-Agent": "FinnishAmenityMap/0.2 (bounded display labels)"})
    with urllib.request.urlopen(request, timeout=60) as response: data = json.load(response)
    if data.get("remark") or not isinstance(data.get("elements"), list): raise ValueError("Incomplete locality labels")
    digest = hashlib.sha256(json.dumps(data, sort_keys=True).encode()).hexdigest()
    source = {"id": "osm-labels-" + digest[:16], "provider": "OpenStreetMap neighbourhood labels", "url": config["source"], "licence": "ODbL-1.0", "state": "complete", "record_count": len(data["elements"]), "scope": "bounded place-label query, display only; labels are not neighbourhood polygons", "source_updated_at": data.get("osm3s", {}).get("timestamp_osm_base"), "fetched_at": utc_now(), "sha256": digest}
    write_json(cached, {"data": data, "source": source})
    return data, source
