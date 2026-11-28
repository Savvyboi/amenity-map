"""One streaming national scan into a reusable spatial index; bounded municipal reads."""
from collections import Counter
import json
from pathlib import Path
import sqlite3
import time
import zlib
import osmium
from shapely import from_wkb, make_valid, LineString, Point
from shapely.geometry import mapping, shape
from .acquire_pbf import acquire, atomic_json, file_hash
from .common import utc_now
from .osm_geo import RESIDENTIAL, amenity_categories

INDEX_VERSION = 3


def complete_members(path):
    """Area callbacks can precede relation callbacks; attach members after both passes."""
    db = open_index(path)
    for identity, payload, members in db.execute('SELECT f.id,f.payload,m.payload FROM features f JOIN members m ON f.osm_id=m.osm_id WHERE f.kind=\'relation\'').fetchall():
        value = json.loads(zlib.decompress(payload))
        value['members'] = json.loads(members)
        db.execute('UPDATE features SET payload=? WHERE id=?', (zlib.compress(json.dumps(value, separators=(',', ':')).encode()), identity))
    db.commit(); db.close()


def open_index(path):
    db = sqlite3.connect(path)
    db.execute("PRAGMA cache_size=-65536")
    return db


def relevant(tags):
    return ("highway" in tags or tags.get("building") in RESIDENTIAL or bool(amenity_categories(tags))
            or tags.get("natural") in ("water", "coastline") or tags.get("waterway") == "riverbank"
            or tags.get("place") in ("neighbourhood", "suburb", "quarter", "city", "town", "village")
            or "barrier" in tags or "access" in tags or "foot" in tags
            or any(k in tags for k in ("foot:conditional", "access:conditional", "opening_hours", "seasonal", "ford", "ice_road", "winter_road"))
            or (tags.get("boundary") == "administrative" and tags.get("admin_level") == "8"))


def build_index(path, source):
    # Preserve earlier retained indexes: the profile now needs conditional-only nodes.
    root = Path("data/intermediate/pbf") / (source["sha256"][:20] + f"-v{INDEX_VERSION}")
    root.mkdir(parents=True, exist_ok=True)
    checkpoint, final = root / "index.json", root / "features.sqlite"
    if checkpoint.exists():
        state = json.loads(checkpoint.read_text())
        if state.get('state') == 'complete' and state.get('index_version') == 1:
            if file_hash(final) != state['sha256']: raise ValueError('Index failed integrity before member migration')
            complete_members(final)
            state.update({'index_version':2,'bytes':final.stat().st_size,'sha256':file_hash(final)})
            atomic_json(checkpoint, state)
        if state.get("state") == "complete" and state.get("index_version") == INDEX_VERSION:
            if final.stat().st_size != state["bytes"] or file_hash(final) != state["sha256"]:
                raise ValueError("National feature index checksum mismatch")
            return final, state
    temporary = root / "features.partial.sqlite"
    started = time.monotonic()
    db = open_index(temporary)
    db.execute("PRAGMA journal_mode=WAL")
    db.execute("PRAGMA synchronous=NORMAL")
    db.executescript("""
      CREATE TABLE IF NOT EXISTS features(id INTEGER PRIMARY KEY, kind TEXT, osm_id INTEGER, tags TEXT, payload BLOB);
      CREATE VIRTUAL TABLE IF NOT EXISTS spatial USING rtree(id,minx,maxx,miny,maxy);
      CREATE INDEX IF NOT EXISTS identity ON features(kind,osm_id);
      CREATE TABLE IF NOT EXISTS boundaries(code TEXT PRIMARY KEY, id INTEGER, geometry BLOB);
      CREATE TABLE IF NOT EXISTS members(osm_id INTEGER PRIMARY KEY, payload TEXT);
    """)
    # Repair orphan RTree rows from the first development scan, which used no journal.
    if db.execute('PRAGMA quick_check').fetchone()[0] != 'ok': raise ValueError('Source index integrity failed; retain it for diagnosis and rebuild the temporary index')
    db.execute('DELETE FROM spatial WHERE id NOT IN (SELECT id FROM features)')
    if db.execute('SELECT count(*) FROM features f LEFT JOIN spatial s ON f.id=s.id WHERE s.id IS NULL').fetchone()[0]: raise ValueError('Incomplete spatial rows; source index needs a clean rebuild')
    db.commit()
    counts = Counter(dict(db.execute('SELECT kind,count(*) FROM features GROUP BY kind')))
    last_ids = dict(db.execute('SELECT kind,max(osm_id) FROM features GROUP BY kind'))
    retained_relations = {r[0] for r in db.execute("SELECT osm_id FROM features WHERE kind='relation'")}
    state = {"state": "indexing", "index_version": INDEX_VERSION, "source_sha256": source["sha256"], "started_at": utc_now()}
    atomic_json(checkpoint, state)

    class Handler(osmium.SimpleHandler):
        def store(self, kind, identity, tags, payload, bounds):
            cursor = db.execute("INSERT INTO features(kind,osm_id,tags,payload) VALUES(?,?,?,?)",
                                (kind, identity, json.dumps(tags, ensure_ascii=False), zlib.compress(json.dumps(payload, separators=(",", ":")).encode())))
            a, b, c, d = bounds
            db.execute("INSERT INTO spatial VALUES(?,?,?,?,?)", (cursor.lastrowid, a, c, b, d))
            counts[kind] += 1
            if sum(counts.values()) % 50000 == 0:
                db.commit()
                state.update({"counts": dict(counts), "wall_time_s": round(time.monotonic() - started, 1)})
                atomic_json(checkpoint, state)
                print(f"PBF index: {dict(counts)} ({state['wall_time_s']} s)", flush=True)
            return cursor.lastrowid

        def node(self, node):
            if node.id <= last_ids.get('node', -1): return
            tags = dict(node.tags)
            if not relevant(tags): return
            if not node.location.valid(): raise ValueError("Relevant PBF node has no location")
            lon, lat = node.lon, node.lat
            self.store("node", node.id, tags, {"lon": lon, "lat": lat}, (lon, lat, lon, lat))

        def way(self, way):
            if way.id <= last_ids.get('way', -1): return
            tags = dict(way.tags)
            if not relevant(tags): return
            if any(not n.location.valid() for n in way.nodes): raise ValueError("PBF way is not reference complete")
            coords = [(n.ref, n.lon, n.lat) for n in way.nodes]
            if len(coords) < 2: return
            bounds = (min(n[1] for n in coords), min(n[2] for n in coords), max(n[1] for n in coords), max(n[2] for n in coords))
            self.store("way", way.id, tags, {"coords": coords}, bounds)

        def relation(self, relation):
            tags = dict(relation.tags)
            if not relevant(tags): return
            members = [{"type": {"w": "way", "n": "node", "r": "relation"}[m.type], "ref": m.ref, "role": m.role} for m in relation.members]
            db.execute("INSERT OR REPLACE INTO members VALUES(?,?)", (relation.id, json.dumps(members)))

        def area(self, area):
            if area.from_way() or area.orig_id() in retained_relations: return
            tags = dict(area.tags)
            if not (amenity_categories(tags) or tags.get('natural') == 'water' or tags.get('waterway') == 'riverbank' or (tags.get('boundary') == 'administrative' and tags.get('admin_level') == '8')): return
            geometry = make_valid(from_wkb(bytes.fromhex(osmium.geom.WKBFactory().create_multipolygon(area))))
            if geometry.is_empty or geometry.geom_type not in ("Polygon", "MultiPolygon"):
                raise ValueError("Invalid relevant PBF relation area")
            row = db.execute("SELECT payload FROM members WHERE osm_id=?", (area.orig_id(),)).fetchone()
            identity = self.store("relation", area.orig_id(), tags, {"geometry": mapping(geometry), "members": json.loads(row[0]) if row else []}, geometry.bounds)
            if tags.get("boundary") == "administrative" and tags.get("admin_level") == "8":
                code = tags.get("ref", "").zfill(3)
                if len(code) == 3 and code.isdigit():
                    db.execute("INSERT INTO boundaries VALUES(?,?,?)", (code, identity, geometry.wkb))

    try:
        handler = Handler()
        handler.apply_file(str(path), locations=True, idx="sparse_mem_array", filters=[osmium.filter.KeyFilter(
            "highway", "building", "natural", "waterway", "boundary", "amenity", "shop", "leisure", "place", "barrier", "access", "foot", "type",
            "foot:conditional", "access:conditional", "opening_hours", "seasonal", "ford", "ice_road", "winter_road")])
        db.commit()
        boundary_count = db.execute("SELECT count(*) FROM boundaries").fetchone()[0]
        if boundary_count < 250: raise ValueError(f"Only {boundary_count} municipal boundaries assembled; inspect PBF completeness")
        db.close(); complete_members(temporary); temporary.replace(final)
        state.update({"state": "complete", "counts": dict(counts), "boundaries": boundary_count, "completed_at": utc_now(),
                      "bytes": final.stat().st_size, "sha256": file_hash(final), "wall_time_s": round(time.monotonic() - started, 2)})
        atomic_json(checkpoint, state)
        return final, state
    except Exception as error:
        db.close()
        state.update({"state": "incomplete", "error": str(error), "counts": dict(counts)})
        atomic_json(checkpoint, state)
        raise


def boundary(db, code):
    row = db.execute("SELECT geometry FROM boundaries WHERE code=?", (code,)).fetchone()
    if row is None: raise ValueError(f"No complete analysis boundary for municipality {code}")
    return from_wkb(row[0])


def read_region(db, geographic_domain):
    """Whole intersecting ways + all referenced coordinates, tagged barriers and assembled areas."""
    west, south, east, north = geographic_domain.bounds
    rows = db.execute("""SELECT f.kind,f.osm_id,f.tags,f.payload FROM features f JOIN spatial s ON s.id=f.id
                         WHERE s.minx<=? AND s.maxx>=? AND s.miny<=? AND s.maxy>=?""", (east, west, north, south))
    elements, nodes = [], {}
    for kind, identity, tags, payload in rows:
        tags = json.loads(tags)
        value = json.loads(zlib.decompress(payload))
        if kind == "way":
            if not LineString([(n[1],n[2]) for n in value['coords']]).intersects(geographic_domain): continue
            for n, lon, lat in value["coords"]:
                nodes.setdefault(n, {"type": "node", "id": n, "lon": lon, "lat": lat})
            elements.append({"type": kind, "id": identity, "tags": tags, "nodes": [n[0] for n in value["coords"]]})
        elif kind == "node":
            if geographic_domain.covers(Point(value['lon'], value['lat'])): nodes[identity] = {"type": kind, "id": identity, "tags": tags, **value}
        elif shape(value['geometry']).intersects(geographic_domain): elements.append({"type": kind, "id": identity, "tags": tags, **value})
    elements.extend(nodes.values())
    return {"elements": elements}


if __name__ == "__main__":
    path, source = acquire("finland")
    print(build_index(path, source))
