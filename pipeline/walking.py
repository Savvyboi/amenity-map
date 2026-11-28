"""Exact canonical-place top-K propagation on reverse directed pedestrian edges."""
import heapq
import math
import numpy as np
from scipy.spatial import cKDTree
from shapely import LineString, Point, STRtree, prepare


def connect_places(places, graph, xy, land, max_m=80, speed=80):
    identities = sorted(graph)
    coords = np.array([xy[n] for n in identities])
    tree = cKDTree(coords)
    connected, skipped = [], 0
    connector_land = land.buffer(1)
    prepare(connector_land)
    for place in places:
        shape = place["geometry"]
        point = shape if shape.geom_type == "Point" else shape.representative_point()
        distance, candidates = tree.query([point.x, point.y], k=min(16, len(identities)), distance_upper_bound=max_m + min(200, math.sqrt(shape.area)))
        entrances = []
        for dist, index in zip(np.atleast_1d(distance), np.atleast_1d(candidates)):
            if not math.isfinite(dist) or index >= len(identities): continue
            node = identities[int(index)]
            target = Point(xy[node])
            inside = shape.geom_type in ("Polygon", "MultiPolygon") and shape.covers(target)
            if inside and place["tags"].get("leisure") in ("park", "playground", "sports_centre"):
                entrances.append((node, 0.0)); break
            if dist <= max_m and connector_land.covers(LineString([point, target])):
                entrances.append((node, float(dist) / speed * 60)); break
        if not entrances:
            skipped += 1; continue
        place["entrances"] = entrances
        place["point"] = point
        place["connector_method"] = "mapped_public_network_in_facility" if entrances[0][1] == 0 else "nearest_network_node_unverified_entrance"
        connected.append(place)
    print(f"Amenity connectors: {len(connected):,} connected, {skipped:,} withheld", flush=True)
    return connected, {"connected_places": len(connected), "unconnected_places": skipped, "max_connector_m": max_m}


def top_k(reverse, places, k, cutoff_s, category=None):
    """Correct for directed graphs and multiple entrances; IDs determine equal-time ties."""
    identities = sorted(reverse)
    index = {node: i for i, node in enumerate(identities)}
    paths = [[(index[n], c) for n, c in reverse[node]] for node in identities]
    labels = np.full((len(index), k), -1, dtype=np.int32)
    times = np.full((len(index), k), np.inf, dtype=np.float64)
    counts = np.zeros(len(index), dtype=np.int8)
    queue = []
    for place_index, place in enumerate(places):
        if category is not None and category not in place["categories"]: continue
        for node, cost in place["entrances"]:
            if node in index and cost <= cutoff_s: heapq.heappush(queue, (cost, place_index, index[node]))
    while queue:
        cost, place, node = heapq.heappop(queue)
        count = int(counts[node])
        if count == k or place in labels[node, :count]: continue
        labels[node, count] = place; times[node, count] = cost; counts[node] += 1
        for neighbor, edge in paths[node]:
            candidate = cost + edge
            if candidate <= cutoff_s and counts[neighbor] < k:
                heapq.heappush(queue, (candidate, place, neighbor))
    return index, labels, times


def candidate_clusters(graph, anchors, cutoff_s=300):
    """Connected candidate anchors with mutual walking links, represented at a real anchor."""
    from .model import shortest_paths
    unique = {}
    for anchor in anchors:
        node = anchor[0]
        if node not in unique or (-anchor[3], anchor[1]) < (-unique[node][3], unique[node][1]): unique[node] = anchor
    nodes = sorted(unique)
    wanted = set(nodes)
    links = {node: wanted.intersection(shortest_paths(graph, node, cutoff_s, validate=False)) for node in nodes}
    parent = {node: node for node in nodes}
    def find(node):
        while parent[node] != node: parent[node] = parent[parent[node]]; node = parent[node]
        return node
    for node in nodes:
        for neighbor in links[node]:
            if node in links[neighbor]:
                a, b = find(node), find(neighbor)
                if a != b: parent[max(a, b)] = min(a, b)
    groups = {}
    for node in nodes: groups.setdefault(find(node), []).append(unique[node])
    return [(min(group, key=lambda a: (-a[3], a[1])), len(group)) for _, group in sorted(groups.items())]
