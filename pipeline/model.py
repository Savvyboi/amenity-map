"""Exact reference model for small, already-validated pedestrian graphs."""
import heapq
import json
import math
from pathlib import Path

CATEGORIES = ("groceries", "errands", "health", "community", "food_drink", "recreation")


def load_model(path=None):
    path = path or Path(__file__).resolve().parents[1] / "config/model.v0.1.json"
    config = json.loads(Path(path).read_text(encoding="utf-8"))
    expected = {"model_id", "analysis_crs", "access_grid_m", "population_source_grid_m", "walking_speed_m_per_min", "amenity_cutoff_s", "nearby_cutoff_s", "nearest_share", "choice_share", "weights", "choice_targets", "decay_points_s", "access_band_upper_bounds", "oasis"}
    if set(config) != expected or set(config["weights"]) != set(CATEGORIES) or set(config["choice_targets"]) != set(CATEGORIES):
        raise ValueError("Unknown or missing model settings")
    if not math.isclose(sum(config["weights"].values()), 1) or any(v < 0 for v in config["weights"].values()):
        raise ValueError("Invalid category weights")
    if any(not isinstance(v, int) or v < 1 for v in config["choice_targets"].values()):
        raise ValueError("Invalid choice targets")
    if not math.isclose(config["nearest_share"] + config["choice_share"], 1) or any(not 0 <= config[k] <= 1 for k in ("nearest_share", "choice_share")):
        raise ValueError("Invalid scoring shares")
    points = config["decay_points_s"]
    if len(points) < 2 or any(not math.isfinite(t) or not math.isfinite(v) or not 0 <= v <= 1 for t, v in points):
        raise ValueError("Invalid decay values")
    if points[0] != [0, 1] or points[-1] != [config["amenity_cutoff_s"], 0] or any(b[0] <= a[0] or b[1] > a[1] for a, b in zip(points, points[1:])):
        raise ValueError("Invalid decay breakpoints")
    oasis = config["oasis"]
    if set(oasis) != {"min_score", "min_categories", "required_categories", "min_distinct_places"} or not 0 <= oasis["min_score"] <= 100 or not 1 <= oasis["min_categories"] <= len(CATEGORIES) or not set(oasis["required_categories"]) <= set(CATEGORIES) or oasis["min_distinct_places"] < 1:
        raise ValueError("Invalid oasis configuration")
    if config["walking_speed_m_per_min"] <= 0 or not 0 < config["nearby_cutoff_s"] <= config["amenity_cutoff_s"]:
        raise ValueError("Invalid walking profile")
    bands = config["access_band_upper_bounds"]
    if not bands or bands[-1][0] <= 100 or any(b[0] <= a[0] for a, b in zip(bands, bands[1:])):
        raise ValueError("Invalid access bands")
    return config


def decay(seconds, config):
    if not math.isfinite(seconds) or seconds < 0:
        raise ValueError("Invalid travel time")
    points = config["decay_points_s"]
    for (start, high), (end, low) in zip(points, points[1:]):
        if seconds <= end:
            return high + (low - high) * (seconds - start) / (end - start)
    return 0.0


def shortest_paths(graph, origin, cutoff_s, validate=True):
    """Directed Dijkstra. Callers supply allowed topology and connector edges."""
    if validate:
        for edges in graph.values():
            if any(neighbor not in graph or not math.isfinite(cost) or cost <= 0 for neighbor, cost in edges):
                raise ValueError("Graph must have known nodes and positive finite costs")
    if origin not in graph:
        raise ValueError("Unsnappable origin")
    distances, queue = {origin: 0.0}, [(0.0, origin)]
    while queue:
        cost, node = heapq.heappop(queue)
        if cost != distances[node]:
            continue
        for neighbor, weight in graph[node]:
            candidate = cost + weight
            if candidate <= cutoff_s and candidate < distances.get(neighbor, float("inf")):
                distances[neighbor] = candidate
                heapq.heappush(queue, (candidate, neighbor))
    return distances


def evaluate(graph, origin, places, config, coverage="complete"):
    if coverage not in ("complete", "partial", "unavailable", "stale_reused"):
        raise ValueError("Unknown coverage state")
    if coverage != "complete" or origin not in graph:
        return {"score": None, "band": "unknown", "quality": "limited", "categories": {}, "oasis_eligible": False}
    distances = shortest_paths(graph, origin, config["amenity_cutoff_s"])
    reached = {}
    for place in places:
        if not set(place["categories"]) <= set(CATEGORIES):
            raise ValueError("Unknown amenity category")
        if not place.get("eligible", False):
            continue
        times = [distances[n] for n in place["entrances"] if n in distances]
        if times:
            previous = reached.get(place["id"])
            if previous is None:
                reached[place["id"]] = {"place_id": place["id"], "name": place["name"], "time_s": min(times), "functions": set(place["categories"])}
            else:
                previous["time_s"] = min(previous["time_s"], min(times))
                previous["functions"].update(place["categories"])
    categories = {}
    total = 0.0
    nearby = set()
    for group in CATEGORIES:
        all_matches = sorted([p for p in reached.values() if group in p["functions"]], key=lambda p: (p["time_s"], p["place_id"]))
        matches = all_matches[:config["choice_targets"][group]]
        contributions = [decay(p["time_s"], config) for p in matches]
        score = config["nearest_share"] * (contributions[0] if contributions else 0) + config["choice_share"] * sum(contributions) / config["choice_targets"][group]
        count_nearby = sum(p["time_s"] <= config["nearby_cutoff_s"] for p in all_matches)
        if count_nearby:
            nearby.add(group)
        categories[group] = {"score": score, "nearest_time_s": matches[0]["time_s"] if matches else None, "status": "reachable" if matches else "no_place_within_cutoff", "within_15_min": count_nearby, "places": [{k: v for k, v in p.items() if k != "functions"} for p in matches]}
        total += config["weights"][group] * score * 100
    oasis = config["oasis"]
    eligible = total >= oasis["min_score"] and len(nearby) >= oasis["min_categories"] and set(oasis["required_categories"]) <= nearby and sum(p["time_s"] <= config["nearby_cutoff_s"] for p in reached.values()) >= oasis["min_distinct_places"]
    band = next(name for bound, name in config["access_band_upper_bounds"] if total < bound)
    return {"score": total, "band": band, "quality": "complete", "categories": categories, "oasis_eligible": eligible}
