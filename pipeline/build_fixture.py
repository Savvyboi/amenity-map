"""Build a fictional coastal network; never represents any Finnish neighbourhood."""
from .common import write_json
from .export import export_release
from .model import CATEGORIES, evaluate, load_model


def point(x, y):
    # Diagram placement only. Routing costs use the synthetic 250 m edges below.
    return [22.22 + x * 0.0045, 60.43 + y * 0.002245]


def polygon(x, y):
    return {"type": "Polygon", "coordinates": [[point(x, y), point(x + 1, y), point(x + 1, y + 1), point(x, y + 1), point(x, y)]]}


def build(root="public/data/fixture"):
    config = load_model()
    graph = {f"{x}:{y}": [] for x in range(8) for y in range(6)}
    roads = []
    for x in range(8):
        for y in range(6):
            for dx, dy in ((1, 0), (0, 1)):
                if x + dx >= 8 or y + dy >= 6 or (x == 3 and dx == 1 and y != 2):
                    continue
                a, b = f"{x}:{y}", f"{x+dx}:{y+dy}"
                seconds = 250 / config["walking_speed_m_per_min"] * 60
                graph[a].append((b, seconds))
                graph[b].append((a, seconds))
                roads.append({"type": "Feature", "properties": {}, "geometry": {"type": "LineString", "coordinates": [point(x + .5, y + .5), point(x + dx + .5, y + dy + .5)]}})
    seed = [("market", "Market", "groceries", 2, 2), ("food-shop", "Food shop", "groceries", 1, 3),
            ("parcel", "Parcel counter", "errands", 2, 2), ("pharmacy", "Pharmacy", "health", 2, 3),
            ("library", "Public library", "community", 3, 2), ("cafe", "Café", "food_drink", 2, 1),
            ("restaurant", "Restaurant", "food_drink", 1, 2), ("park", "Park entrance", "recreation", 3, 3),
            ("playground", "Playground", "recreation", 5, 2)]
    places = [{"id": f"fixture:{identity}", "name": name, "categories": [group], "entrances": [f"{x}:{y}"], "eligible": True} for identity, name, group, x, y in seed]
    public_places = [{"id": f"fixture:{identity}", "names": {"en": f"Test {name}", "fi": f"Testi: {name}", "sv": f"Test: {name}"}, "coordinates": point(x + .5, y + .5), "municipality_code": "fixture-west" if x < 4 else "fixture-east", "category": group, "source_id": identity, "public_access": "yes", "operational_status": "synthetic"} for identity, name, group, x, y in seed]
    features, details = [], {}
    for x in range(8):
        for y in range(6):
            identity = f"fixture-{x}-{y}"
            context = "natural" if x >= 6 and y >= 4 else "countryside" if x >= 6 and y < 2 else "water" if x == 0 and y == 0 else "residential_mixed"
            result = evaluate(graph, f"{x}:{y}", places, config, coverage="partial" if (x, y) == (7, 3) else "complete")
            properties = {"cell_id": identity, "municipality_code": "fixture-west" if x < 4 else "fixture-east", "score": result["score"], "band": result["band"], "land_context": context, "quality": result["quality"], "oasis_eligible": result["oasis_eligible"]}
            features.append({"type": "Feature", "id": identity, "geometry": polygon(x, y), "properties": properties})
            details[identity] = {**properties, "categories": result["categories"], "population": {"source_resolution_m": 1000, "residents": None, "status": "not_loaded"}}
    municipalities = [{"code": f"fixture-{side}", "names": {"en": f"Test area: {side}", "fi": f"Testialue: {side}", "sv": f"Testområde: {side}"}, "population": None, "rank": None, "population_reference_date": None, "boundary_reference_date": None, "bounds": [*point(start, 0), *point(start + 4, 6)], "coverage": "fixture"} for side, start in (("west", 0), ("east", 4))]
    release = export_release(root, "fixture-v1", "fixture", municipalities, public_places, {"type": "FeatureCollection", "features": features}, details, {"type": "FeatureCollection", "features": roads},
        [{"id": "synthetic-network-v1", "provider": "Synthetic fixture", "state": "complete", "record_count": len(places), "scope": "fictional network only"}],
        ["Fictional places and walking network. No scores describe real locations.", "Coordinates place a diagram near Finland; they are not a surveyed EPSG:3067 access grid.", "No population allocation, hub clustering or hub-reach model has been implemented."])
    print(f"Built fixture: {len(features)} cells, {len(places)} places, {release}")


if __name__ == "__main__":
    build()
