"""OSM pilot geometry, taxonomy and a conservative year-round walking profile."""
import math
import hashlib
import unicodedata
from collections import Counter, defaultdict
import numpy as np
from pyproj import Transformer
from shapely import LineString, Point, Polygon, box, make_valid
from shapely.ops import polygonize, unary_union, transform
from shapely.geometry import shape

PROJECT = Transformer.from_crs(4326, 3067, always_xy=True)
GEOGRAPHIC = Transformer.from_crs(3067, 4326, always_xy=True)
WALKABLE = {"footway", "pedestrian", "path", "steps", "living_street", "residential", "unclassified", "tertiary", "tertiary_link", "secondary", "secondary_link", "primary", "primary_link", "service", "track", "cycleway", "bridleway"}
RESIDENTIAL = {"apartments", "house", "detached", "semidetached_house", "terrace", "residential", "dormitory"}
RESTRICTED = {"no", "private", "customers", "permit", "agricultural", "forestry", "use_sidepath"}
PUBLIC_FOOT = {"yes", "designated", "permissive"}
CARRIAGEWAYS = WALKABLE - {"footway", "pedestrian", "path", "steps", "cycleway", "bridleway"}


def seasonal_link(tags):
    return any(key in tags and tags[key] not in ("no", "false", "0")
               for key in ("seasonal", "ice_road", "winter_road", "ford")) or tags.get("surface") == "ice"


def walking_directions(tags):
    """Resolve pedestrian access per direction before constructing or sampling edges."""
    if tags.get("highway") not in WALKABLE or tags.get("route") == "ferry":
        return False, False
    if seasonal_link(tags) or any(k in tags for k in ("foot:conditional", "access:conditional")):
        return False, False
    if "opening_hours" in tags and tags["opening_hours"] != "24/7":
        return False, False
    separate_sidewalk = tags.get("highway") in CARRIAGEWAYS and any(
        tags.get(key) == "separate" for key in ("sidewalk", "sidewalk:both", "sidewalk:left", "sidewalk:right"))
    allowed = []
    direction = tags.get("oneway:foot", "no")
    for suffix, oneway_allowed in (("forward", direction != "-1"), ("backward", direction not in ("yes", "1", "true"))):
        foot = tags.get(f"foot:{suffix}", tags.get("foot"))
        access = tags.get(f"access:{suffix}", tags.get("access"))
        conditional = any(k in tags for k in (f"foot:{suffix}:conditional", f"access:{suffix}:conditional"))
        allowed.append(oneway_allowed and not conditional and foot not in RESTRICTED
                       and (foot in PUBLIC_FOOT or access not in RESTRICTED)
                       and (not separate_sidewalk or foot in PUBLIC_FOOT))
    return tuple(allowed)


def public_walk(tags):
    return any(walking_directions(tags))


def blocked_node(tags):
    if any(k in tags for k in ("foot:conditional", "access:conditional")) or seasonal_link(tags):
        return True
    if ("barrier" in tags or "entrance" in tags) and "opening_hours" in tags and tags["opening_hours"] != "24/7":
        return True
    if tags.get("foot") in RESTRICTED:
        return True
    if tags.get("access") in RESTRICTED and tags.get("foot") not in PUBLIC_FOOT:
        return True
    return tags.get("barrier") in ("wall", "fence", "block", "retaining_wall")


def amenity_categories(tags):
    if tags.get("access") in RESTRICTED or tags.get("foot") in RESTRICTED:
        return []
    if tags.get("disused") == "yes" or tags.get("abandoned") == "yes" or tags.get("construction") or any(k.startswith(("disused:", "abandoned:", "demolished:", "proposed:")) for k in tags):
        return []
    amenity, shop, leisure = tags.get("amenity"), tags.get("shop"), tags.get("leisure")
    groups = []
    if shop in ("supermarket", "convenience"): groups.append("groceries")
    if amenity in ("post_office", "parcel_locker") or shop in ("postal_partner", "post_office"): groups.append("errands")
    if amenity == "pharmacy" or (amenity in ("doctors", "clinic") and tags.get("healthcare:speciality", "general").split(";")[0] in ("general", "general_practice", "family_medicine")): groups.append("health")
    if amenity == "library" and tags.get("library:type") == "public":
        groups.append("community")
    if amenity in ("community_centre", "social_centre") and tags.get("access") == "yes" and tags.get("fee") != "yes":
        audience = tags.get("community_centre:for")
        if audience in (None, "all", "community"): groups.append("community")
    if amenity in ("restaurant", "cafe", "fast_food"): groups.append("food_drink")
    if leisure in ("park", "playground", "sports_centre", "fitness_station", "swimming_pool"):
        groups.append("recreation")
    return groups


def name_key(value):
    return "".join(c for c in unicodedata.normalize("NFKD", value.casefold()) if not unicodedata.combining(c)).strip()


class Geometry:
    def __init__(self, raw):
        self.elements = {(e["type"], e["id"]): e for e in raw["elements"]}
        self.nodes = {e["id"]: e for e in raw["elements"] if e["type"] == "node"}
        ids = list(self.nodes)
        x, y = PROJECT.transform([self.nodes[i]["lon"] for i in ids], [self.nodes[i]["lat"] for i in ids])
        if not np.isfinite(x).all() or not np.isfinite(y).all(): raise ValueError('Invalid projected OSM coordinates')
        self.xy = dict(zip(ids, zip(x, y)))
        self.cache = {}

    def way_line(self, way):
        refs = way.get("nodes", [])
        if len(refs) < 2 or any(i not in self.xy for i in refs): return None
        return LineString([self.xy[i] for i in refs])

    def geometry(self, element):
        key = element["type"], element["id"]
        if key in self.cache: return self.cache[key]
        result = None
        if "geometry" in element:
            result = make_valid(transform(PROJECT.transform, shape(element["geometry"])))
        elif element["type"] == "node":
            result = Point(self.xy[element["id"]])
        elif element["type"] == "way":
            line = self.way_line(element)
            if line is not None:
                result = make_valid(Polygon(line.coords)) if line.is_closed and len(line.coords) >= 4 else line
        elif element["type"] == "relation":
            outers, inners = [], []
            for member in element.get("members", []):
                way = self.elements.get((member["type"], member["ref"]))
                if way and member["type"] == "way":
                    line = self.way_line(way)
                    if line is not None: (inners if member.get("role") == "inner" else outers).append(line)
            if outers:
                outer = unary_union(list(polygonize(unary_union(outers))))
                inner = unary_union(list(polygonize(unary_union(inners)))) if inners else Polygon()
                result = make_valid(outer.difference(inner))
        self.cache[key] = result
        return result


def land_mask(geo, bbox_xy):
    """Polygonise oriented OSM coastlines; land is on their left. Fail on conflicting faces."""
    extent = bbox_xy if hasattr(bbox_xy, 'geom_type') else box(*bbox_xy)
    coastlines = []
    inland = []
    for element in geo.elements.values():
        tags = element.get("tags", {})
        if element["type"] == "way" and tags.get("natural") == "coastline":
            line = geo.way_line(element)
            if line is not None and line.intersects(extent): coastlines.append(line)
        if tags.get("natural") == "water" or tags.get("waterway") == "riverbank":
            shape = geo.geometry(element)
            if shape is not None and shape.geom_type in ("Polygon", "MultiPolygon") and shape.intersects(extent): inland.append(shape)
    if not coastlines:
        raise ValueError("Coastal pilot requires a complete coastline to mask water")
    faces = list(polygonize(unary_union([extent.boundary, *[line.intersection(extent) for line in coastlines]])))
    votes = [set() for _ in faces]
    from shapely import STRtree
    tree = STRtree(faces)
    for line in coastlines:
        coords = list(line.coords)
        segments = list(zip(coords, coords[1:]))
        for a, b in segments[::max(1, len(segments) // 12)]:
            length = math.dist(a, b)
            if length < .5: continue
            middle = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
            offset = min(.02, length / 10)
            normal = (-(b[1] - a[1]) / length * offset, (b[0] - a[0]) / length * offset)
            for sign, state in ((1, "land"), (-1, "water")):
                sample = Point(middle[0] + normal[0] * sign, middle[1] + normal[1] * sign)
                for index in tree.query(sample, predicate="within"):
                    votes[int(index)].add(state)
    conflicting = sum(len(v) > 1 for v in votes)
    if conflicting:
        raise ValueError(f"Coastline polygonisation has {conflicting} conflicting faces (areas: {[round(f.area) for f,v in zip(faces,votes) if len(v)>1]})")
    land = unary_union([face for face, vote in zip(faces, votes) if vote == {"land"}])
    water = unary_union(inland) if inland else Polygon()
    return make_valid(land.difference(water)), {"coastline_ways": len(coastlines), "inland_water_features": len(inland), "unclassified_faces": sum(not v for v in votes)}


def walking_graph(geo, speed=80, sample_spacing_m=None):
    adjacency, reverse, roads, accepted = {}, {}, [], []
    blocked = {identity for identity, node in geo.nodes.items() if blocked_node(node.get("tags", {}))}
    rejected = Counter()
    split_segments = {}
    for element in geo.elements.values():
        if element["type"] != "way" or "highway" not in element.get("tags", {}): continue
        tags = element["tags"]
        forward_allowed, backward_allowed = walking_directions(tags)
        if not (forward_allowed or backward_allowed):
            rejected[tags["highway"]] += 1; continue
        line = geo.way_line(element)
        if line is None: continue
        refs = element["nodes"]
        if sample_spacing_m:
            sampled = [refs[0]]
            for a, b in zip(refs, refs[1:]):
                key = tuple(sorted((a, b)))
                if key not in split_segments:
                    u, v = key
                    length = math.dist(geo.xy[u], geo.xy[v])
                    count = max(1, math.ceil(length / sample_spacing_m))
                    intermediate = []
                    for step in range(1, count):
                        synthetic_id = -(int.from_bytes(hashlib.blake2b(f'{u}:{v}:{step}:{count}'.encode(), digest_size=8).digest(), 'big') % (2**63 - 1) + 1)
                        coordinate = tuple(geo.xy[u][i] + (geo.xy[v][i] - geo.xy[u][i]) * step / count for i in (0, 1))
                        if synthetic_id in geo.xy and geo.xy[synthetic_id] != coordinate: raise ValueError('Synthetic sampling-node identity collision')
                        geo.xy[synthetic_id] = coordinate
                        intermediate.append(synthetic_id)
                    split_segments[key] = intermediate
                middle = split_segments[key]
                sampled.extend(middle if a <= b else reversed(middle)); sampled.append(b)
            refs = sampled
        for a, b in zip(refs, refs[1:]):
            if a in blocked or b in blocked or a == b: continue
            length = math.dist(geo.xy[a], geo.xy[b])
            if length < .01: continue
            cost = length / speed * 60
            adjacency.setdefault(a, []); adjacency.setdefault(b, [])
            reverse.setdefault(a, []); reverse.setdefault(b, [])
            if forward_allowed: adjacency[a].append((b, cost)); reverse[b].append((a, cost))
            if backward_allowed: adjacency[b].append((a, cost)); reverse[a].append((b, cost))
        roads.append({"geometry": line, "name": tags.get("name", ""), "highway": tags["highway"], "id": element["id"]})
        accepted.append(element)
    print(f"Walking graph: {len(adjacency):,} nodes, {sum(map(len, adjacency.values())):,} directed edges", flush=True)
    return adjacency, reverse, roads, {"accepted_ways": len(accepted), "blocked_nodes": len(blocked), "rejected_highways": dict(rejected)}


def places_from_osm(geo):
    places = []
    by_name = defaultdict(list)
    skipped_members = set()
    # A relation and its member outlines represent the same physical place.
    elements = sorted(geo.elements.values(), key=lambda e: (e["type"] != "relation", e["type"], e["id"]))
    for element in elements:
        if (element["type"], element["id"]) in skipped_members: continue
        tags = element.get("tags", {})
        categories = amenity_categories(tags)
        if not categories: continue
        shape = geo.geometry(element)
        if shape is None or shape.is_empty: continue
        if element["type"] == "relation":
            skipped_members.update((m["type"], m["ref"]) for m in element.get("members", []))
        name = tags.get("name:fi") or tags.get("name") or tags.get("brand") or tags.get("operator") or tags.get("amenity") or tags.get("shop") or tags.get("leisure")
        names = {locale: tags.get(f"name:{locale}") or name for locale in ("fi", "sv", "en")}
        # Point-in-outline duplication is resolved; nearby distinct named businesses remain distinct.
        key = name_key(name)
        duplicate = next((p for p in by_name[key] if p["geometry"].distance(shape) < 1 and set(categories) & set(p["categories"])), None)
        if duplicate:
            duplicate["categories"] = sorted(set(duplicate["categories"]) | set(categories))
            duplicate["source_refs"].append(f"{element['type']}/{element['id']}")
            continue
        places.append({"id": f"osm:{element['type']}/{element['id']}", "name": name, "names": names, "categories": categories, "geometry": shape, "tags": tags, "source_refs": [f"{element['type']}/{element['id']}"]})
        by_name[key].append(places[-1])
    return places
