"""Complete OSM coastline land polygons, then snapshot-matched inland water subtraction."""
import json
from pathlib import Path
import shutil
import sqlite3
import time
import zipfile
from contextlib import closing
import shapefile
from shapely import from_wkb, make_valid, Polygon
from shapely.geometry import shape
from shapely.ops import transform, unary_union
from .acquire_pbf import acquire, atomic_json, file_hash
from .osm_geo import PROJECT, GEOGRAPHIC


def build_land_index(path, source):
    root = Path("data/intermediate/land") / source["sha256"][:20]
    root.mkdir(parents=True, exist_ok=True)
    final, checkpoint = root / "land.sqlite", root / "index.json"
    if final.exists() and checkpoint.exists():
        state = json.loads(checkpoint.read_text())
        if state.get("state") == "complete" and state["sha256"] == file_hash(final): return final, state
    started = time.monotonic()
    with zipfile.ZipFile(path) as archive:
        for ext in ("shp", "shx", "dbf"):
            member = next(n for n in archive.namelist() if n.endswith("." + ext))
            destination = root / ("land." + ext)
            if not destination.exists() or destination.stat().st_size != archive.getinfo(member).file_size:
                with archive.open(member) as stream, destination.open("wb") as out: shutil.copyfileobj(stream, out, 4 * 1024 * 1024)
    temporary = root / "land.partial.sqlite"
    if temporary.exists(): temporary.unlink()
    db = sqlite3.connect(temporary)
    db.executescript("CREATE TABLE land(id INTEGER PRIMARY KEY,geometry BLOB); CREATE VIRTUAL TABLE spatial USING rtree(id,minx,maxx,miny,maxy);")
    count = 0
    with shapefile.Reader(str(root / "land.shp")) as reader:
        for item in reader.iterShapes(bbox=(18, 59, 33, 71)):
            geometry = make_valid(shape(item.__geo_interface__))
            if geometry.is_empty: continue
            count += 1
            db.execute("INSERT INTO land VALUES(?,?)", (count, geometry.wkb))
            a, b, c, d = geometry.bounds
            db.execute("INSERT INTO spatial VALUES(?,?,?,?,?)", (count, a, c, b, d))
    if not count: raise ValueError("Coastline land input has no Finnish coverage")
    db.commit(); db.close(); temporary.replace(final)
    state = {"state": "complete", "source_sha256": source["sha256"], "sha256": file_hash(final), "features": count, "bytes": final.stat().st_size, "wall_time_s": round(time.monotonic() - started, 2)}
    atomic_json(checkpoint, state)
    return final, state


def regional_land(path, domain, geo):
    west, south, east, north = transform(GEOGRAPHIC.transform, domain).bounds
    with closing(sqlite3.connect(path)) as db:
        rows = db.execute("SELECT geometry FROM land l JOIN spatial s ON l.id=s.id WHERE s.minx<=? AND s.maxx>=? AND s.miny<=? AND s.maxy>=?", (east, west, north, south))
        pieces = [transform(PROJECT.transform, from_wkb(row[0])).intersection(domain) for row in rows]
    if not pieces: raise ValueError("No coastline land polygons for region; withhold build")
    coastal_land = make_valid(unary_union(pieces))
    inland, covered_members = [], set()
    for element in sorted(geo.elements.values(), key=lambda e: e['type'] != 'relation'):
        if (element['type'], element['id']) in covered_members: continue
        tags = element.get("tags", {})
        if tags.get("natural") != "water" and tags.get("waterway") != "riverbank": continue
        geometry = geo.geometry(element)
        if geometry is not None and geometry.geom_type in ("Polygon", "MultiPolygon") and geometry.intersects(domain):
            inland.append(geometry)
            if element['type'] == 'relation': covered_members.update((m['type'], m['ref']) for m in element.get('members', []))
    water = unary_union(inland) if inland else Polygon()
    return make_valid(coastal_land.difference(water)), {"method": "complete OSM coastline polygons minus regional PBF inland water", "coastline_features": len(pieces), "inland_water_features": len(inland), "coastline_vintage_differs_from_pbf": True, "unclassified_faces": 0}


if __name__ == "__main__":
    path, source = acquire("land")
    print(build_land_index(path, source))
