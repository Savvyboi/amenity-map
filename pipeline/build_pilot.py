"""Real, explicitly provisional Turku–Raisio walking-access heatmap."""
import argparse
from collections import defaultdict, Counter
import hashlib
import json
import math
from pathlib import Path
import time
import numpy as np
from shapely import Point, Polygon, MultiPolygon, box, make_valid, contains_xy, prepare
from shapely.geometry import mapping
from shapely.ops import transform, unary_union
from shapely.ops import clip_by_rect
from .acquire_osm import acquire, acquire_labels
from .common import sha256, write_json
from .export import export_release
from .model import CATEGORIES, load_model
from .osm_geo import Geometry, GEOGRAPHIC, PROJECT, RESIDENTIAL, land_mask, places_from_osm, walking_graph
from .population import acquire as population_grids, grid_bounds
from .surface import make_surfaces
from .walking import candidate_clusters, connect_places, top_k
from .package_pilot import prepare as prepare_package
from .libraries import acquire_public_branches
from .cohort import load_frozen_cohort


def web_geometry(geometry, tolerance=0):
    if tolerance: geometry = geometry.simplify(tolerance, preserve_topology=True)
    result = mapping(transform(GEOGRAPHIC.transform, geometry))
    def rounded(coords):
        return [round(float(v), 6) for v in coords] if isinstance(coords[0], (int, float)) else [rounded(v) for v in coords]
    return {"type": result["type"], "coordinates": rounded(result["coordinates"])}


def retained_sources():
    cohort, _, snapshot_path = load_frozen_cohort()
    root = snapshot_path.parent
    metadata = json.loads((root / 'statfin-metadata-fi.json').read_text(encoding='utf-8'))
    area = next(v for v in metadata['variables'] if any(x.startswith('KU') for x in v['values']))
    names = {name: code[2:] for code,name in zip(area['values'],area['valueTexts']) if code.startswith('KU') and len(code)==5}
    libraries = acquire_public_branches(names)
    return cohort, libraries


def add_library_supplement(places, library_data, target, halo_m=2600):
    count = 0
    domain = target.buffer(halo_m)
    prepare(domain)
    for source in library_data["records"]:
        if any(word in " ".join(source["names"].values()).casefold() for word in ("closed", "suljettu", "stängt")): continue
        point = Point(PROJECT.transform(*source["coordinates"]))
        if not domain.covers(point): continue
        existing = next((p for p in places if p['tags'].get('amenity') == 'library' and p["geometry"].distance(point) < 75), None)
        if existing:
            existing["source_refs"].append(source["id"])
            if 'community' not in existing['categories']: existing['categories'].append('community')
            continue
        places.append({"id": source["id"], "name": source["names"].get("fi") or next(iter(source["names"].values())), "names": source["names"], "categories": ["community"], "geometry": point, "tags": {"amenity": "library"}, "source_refs": [source["id"]]})
        count += 1
    return count


def group_public_origins(graph, xy, target_land, land, grid, full_grid_cells=False):
    grouped = defaultdict(list)
    identities = np.array(sorted(graph), dtype=np.int64)
    coordinates = np.array([xy[int(identity)] for identity in identities])
    sampling_land = target_land.buffer(grid * 1.5).intersection(land) if full_grid_cells else target_land
    inside = contains_xy(sampling_land, coordinates[:, 0], coordinates[:, 1])
    for identity, coordinate, eligible in zip(identities, coordinates, inside):
        if eligible: grouped[(math.floor(coordinate[0] / grid), math.floor(coordinate[1] / grid))].append(int(identity))
    if full_grid_cells:
        grouped = {key:origins for key,origins in grouped.items() if box(key[0]*grid,key[1]*grid,(key[0]+1)*grid,(key[1]+1)*grid).intersects(target_land)}
    return grouped


def build(refresh=False, *, config=None, prepared=None):
    started = time.monotonic()
    stage_times, stage_start = {}, started
    def checkpoint(name):
        nonlocal stage_start
        now = time.monotonic()
        stage_times[name] = round(now - stage_start, 3)
        stage_start = now
        print(f'  stage {name}: {stage_times[name]} s', flush=True)
    config = config or json.loads(Path("config/pilot.json").read_text())
    model = load_model()
    cohort, libraries = (prepared['cohort'], prepared['libraries']) if prepared and 'libraries' in prepared else retained_sources()
    raw, osm_source = (prepared['raw'], prepared['source']) if prepared else acquire(config, refresh)
    label_data, label_source = (raw, osm_source) if prepared else acquire_labels(config)
    print("Projecting source geometries into EPSG:3067…", flush=True)
    geo = Geometry(raw)
    boundaries = {}
    for e in raw["elements"]:
        tags = e.get("tags", {})
        if e["type"] == "relation" and tags.get("admin_level") == "8" and tags.get("ref", '').zfill(3) in config["municipality_codes"]:
            shape = geo.geometry(e)
            if shape is None or shape.is_empty or shape.area < (100_000 if prepared else 10_000_000): raise ValueError("Missing/incomplete municipal relation geometry")
            boundaries[tags["ref"].zfill(3)] = shape
    if set(boundaries) != set(config["municipality_codes"]): raise ValueError("Pilot municipality boundaries are incomplete")
    target = unary_union(list(boundaries.values()))
    west, south, east, north = config["data_bbox_wgs84"]
    corners = [PROJECT.transform(x, y) for x, y in ((west, south), (west, north), (east, south), (east, north))]
    extent = (min(p[0] for p in corners), min(p[1] for p in corners), max(p[0] for p in corners), max(p[1] for p in corners))
    # A 30-minute walk at 80 m/min is at most 2.4 km. This pilot does not claim 60-minute hub reach.
    source_domain = prepared['source_domain'] if prepared else transform(PROJECT.transform, box(west, south, east, north).segmentize(.02)).buffer(-750)
    if not source_domain.contains(target.buffer(3000 if prepared else 2600)): raise ValueError("OSM domain is too small for bounded access routing")
    print("Resolving coastlines and inland water…", flush=True)
    if prepared:
        from .land import regional_land
        land, coast_quality = regional_land(prepared['land_index'], source_domain, geo)
    else: land, coast_quality = land_mask(geo, source_domain)
    target_land = make_valid(target.intersection(land))
    prepare(target_land)
    if target_land.is_empty or target_land.area < (100_000 if prepared else 100_000_000): raise ValueError("Unexpectedly little municipal land; inspect mask")
    checkpoint('geometry_and_land')
    graph, reverse, roads, graph_quality = walking_graph(geo, config["walking_speed_m_per_min"], sample_spacing_m=100 if prepared else None)
    checkpoint('walking_graph')
    places = places_from_osm(geo)
    destination_halo = 3600 if prepared else 2600
    destination_domain = target.buffer(destination_halo)
    prepare(destination_domain)
    library_added = add_library_supplement(places, libraries, target, halo_m=destination_halo)
    places, connector_quality = connect_places(places, graph, geo.xy, land, config["destination_connector_max_m"], config["walking_speed_m_per_min"])
    places.sort(key=lambda p: p["id"])
    checkpoint('destinations')
    print("Computing exact category distances over the pedestrian network…", flush=True)
    tables = {}
    node_index = None
    node_scores = None
    for category in CATEGORIES:
        index, identities, times = top_k(reverse, places, model["choice_targets"][category], model["amenity_cutoff_s"], category)
        if node_index is None: node_index = index; node_scores = np.zeros(len(index))
        elif index != node_index: raise ValueError("Routing node identity changed")
        points = model["decay_points_s"]
        contributions = np.interp(times, [p[0] for p in points], [p[1] for p in points])
        category_scores = model["nearest_share"] * contributions[:, 0] + model["choice_share"] * contributions.sum(axis=1) / model["choice_targets"][category]
        node_scores += model["weights"][category] * category_scores * 100
        tables[category] = identities, times, category_scores
        print(f"  {category}: {sum(category in p['categories'] for p in places)} mapped places", flush=True)
    _, all_ids, all_times = top_k(reverse, places, 5, model["nearby_cutoff_s"])
    nearest_presence = {g: tables[g][1][:, 0] <= model["nearby_cutoff_s"] for g in CATEGORIES}
    candidate_nodes = (node_scores >= model["oasis"]["min_score"]) & (sum(nearest_presence.values()) >= model["oasis"]["min_categories"]) & nearest_presence["groceries"] & nearest_presence["community"] & (np.sum(np.isfinite(all_times), axis=1) >= 5)
    checkpoint('directed_top_k')
    print("Sampling aligned 250 m cells and residential evidence…", flush=True)
    grid = config["grid_m"]
    # Official 1 km polygon coordinates below verify the shared zero-modulo-1000 origin.
    pop_bounds = grid_bounds(target.bounds)
    populations, pop_source = prepared['population_data'] if prepared and 'population_data' in prepared else population_grids(pop_bounds, cohort["municipalities"][0]["population_reference_date"][:4], regional=bool(prepared))
    pop_lookup = {(p["x"] // 1000, p["y"] // 1000): p for p in populations}
    grouped = group_public_origins(graph, geo.xy, target_land, land, grid, full_grid_cells=bool(prepared))
    residential = Counter()
    for e in raw["elements"]:
        tags = e.get("tags", {})
        if e["type"] != "way" or tags.get("building") not in RESIDENTIAL or tags.get("disused") == "yes": continue
        refs = e.get("nodes", [])
        if not refs or refs[0] not in geo.xy or not target_land.covers(Point(geo.xy[refs[0]])): continue
        shape = geo.geometry(e)
        if shape is None or shape.is_empty: continue
        point = shape.representative_point()
        residential[(math.floor(point.x / grid), math.floor(point.y / grid))] += 1
    localities = []
    label_domain = target.buffer(2000)
    prepare(label_domain)
    for e in label_data["elements"]:
        tags = e.get("tags", {})
        if e["type"] == "node" and tags.get("place") in ("neighbourhood", "suburb", "quarter") and tags.get("name"):
            point = Point(PROJECT.transform(e['lon'], e['lat']))
            if label_domain.covers(point): localities.append((point, tags))
    checkpoint('population_and_origins')
    features, details, cell_values = [], {}, {}
    candidate_cells = []
    unknown = 0
    land_tiles = {}
    for ordinal, ((column, row), origins) in enumerate(sorted(grouped.items())):
        if ordinal % 500 == 0: print(f"  sampling {ordinal:,}/{len(grouped):,} analytical cells", flush=True)
        x, y = column * grid, row * grid
        square = box(x, y, x + grid, y + grid)
        samples = []
        for dx, dy in ((.25, .25), (.75, .25), (.25, .75), (.75, .75)):
            chosen = min(origins, key=lambda n: (math.dist(geo.xy[n], (x + dx * grid, y + dy * grid)), n))
            if chosen not in samples: samples.append(chosen)
        representative = min(samples, key=lambda n: (math.dist(geo.xy[n], (x + grid / 2, y + grid / 2)), n))
        sample_indices = [node_index[n] for n in samples]
        index = node_index[representative]
        score = round(float(np.median(node_scores[sample_indices])), 4)
        band = next(name for upper, name in model["access_band_upper_bounds"] if score < upper)
        group_details = {}
        values = {"access": score}
        for group in CATEGORIES:
            ids, times, group_scores = tables[group]
            category_score = round(float(np.median(group_scores[sample_indices])), 6)
            values[group] = category_score * 100
            evidence = [{"place_id": places[int(p)]["id"], "name": places[int(p)]["name"], "time_s": round(float(t), 2)} for p, t in zip(ids[index], times[index]) if p >= 0 and math.isfinite(t)]
            group_details[group] = {"score": category_score, "nearest_time_s": evidence[0]["time_s"] if evidence else None, "status": "reachable" if evidence else "no_place_within_cutoff", "within_15_min": sum(p["time_s"] <= 900 for p in evidence), "places": evidence}
        limited = bool(prepared and prepared['unsafe_domain'].intersects(square))
        if limited:
            score, band, group_details = None, 'unknown', {}
            values = {group: None for group in values}
        cell_values[(column, row)] = values
        location = Point(geo.xy[representative])
        locality = min(localities, key=lambda p: p[0].distance(location)) if localities else None
        near_name = locality[1]["name"] if locality and locality[0].distance(location) <= 1500 else None
        for code, boundary in boundaries.items():
            tile_key = column // 8, row // 8
            if tile_key not in land_tiles:
                tx, ty = tile_key[0] * 2000, tile_key[1] * 2000
                land_tiles[tile_key] = make_valid(clip_by_rect(target_land, tx, ty, tx + 2000, ty + 2000))
            fragment = make_valid(square.intersection(boundary).intersection(land_tiles[tile_key]))
            if fragment.is_empty or fragment.area < 200: continue
            if fragment.geom_type == "GeometryCollection": fragment = unary_union([g for g in fragment.geoms if g.geom_type in ("Polygon", "MultiPolygon")])
            if fragment.geom_type not in ("Polygon", "MultiPolygon"): continue
            cell_id = f"3067:250:{x}:{y}:{code}"
            candidate = not limited and bool(candidate_nodes[index]) and score >= model["oasis"]["min_score"]
            properties = {"cell_id": cell_id, "municipality_code": code, "score": score, "band": band, "land_context": "residential_mixed" if residential[(column, row)] else "uncertain", "quality": "limited" if limited else "provisional", "oasis_eligible": False, "oasis_candidate": candidate, "nearby_name": near_name}
            features.append({"type": "Feature", "id": cell_id, "properties": properties, "geometry": web_geometry(fragment, .5)})
            parent = pop_lookup.get((int(x // 1000), int(y // 1000)))
            population = {"source_resolution_m": 1000, "residents": None, "status": "official_1km_context" if parent else "not_loaded"}
            if parent: population.update({k: parent[k] for k in ("source_grid_id", "source_population", "reference_date")})
            details[cell_id] = {**properties, "categories": group_details, "population": population, "sampling": {"count": len(samples), "score_min": round(float(node_scores[sample_indices].min()), 2), "score_max": round(float(node_scores[sample_indices].max()), 2), "representative_coordinates": list(GEOGRAPHIC.transform(*geo.xy[representative])), "residential_building_evidence": residential[(column, row)], "method": "median of up to four public-network samples; evidence times refer to the representative sample"}}
            if limited: details[cell_id].pop('sampling')
            if candidate: candidate_cells.append((representative, cell_id, code, score, near_name))
    checkpoint('cell_statistics')
    oasis_features = []
    for anchor, size in candidate_clusters(graph, candidate_cells):
        node, cell_id, code, score, name = anchor
        oasis_features.append({"type": "Feature", "id": cell_id, "geometry": {"type": "Point", "coordinates": list(GEOGRAPHIC.transform(*geo.xy[node]))}, "properties": {"cell_id": cell_id, "municipality_code": code, "score": score, "name": name or "Candidate oasis", "anchor_count": size}})
    checkpoint('candidate_clusters')
    context = []
    display_land = target_land.buffer(500).intersection(land)
    if prepared:
        a, b, c, d = display_land.bounds
        for tx in range(int(a // 20000), int(c // 20000) + 1):
            for ty in range(int(b // 20000), int(d // 20000) + 1):
                piece = make_valid(clip_by_rect(display_land, tx * 20000, ty * 20000, (tx + 1) * 20000, (ty + 1) * 20000))
                if not piece.is_empty and piece.geom_type in ('Polygon', 'MultiPolygon'):
                    context.append({'type':'Feature','properties':{'kind':'land'},'geometry':web_geometry(piece, 5)})
    else: context.append({"type": "Feature", "properties": {"kind": "land"}, "geometry": web_geometry(display_land, 5)})
    for code, boundary in boundaries.items(): context.append({"type": "Feature", "id": code, "properties": {"kind": "boundary", "municipality_code": code}, "geometry": web_geometry(boundary, 5)})
    display_bounds = target.buffer(1000)
    prepare(display_bounds)
    for road in roads:
        if not display_bounds.intersects(road["geometry"]): continue
        context.append({"type": "Feature", "properties": {"kind": "road", "highway": road["highway"]}, "geometry": web_geometry(road["geometry"].intersection(display_bounds), 3)})
    for point, tags in localities:
        context.append({"type": "Feature", "properties": {"kind": "label", "names": {locale: tags.get(f"name:{locale}") or tags["name"] for locale in ("fi", "sv", "en")}}, "geometry": {"type": "Point", "coordinates": list(GEOGRAPHIC.transform(point.x, point.y))}})
    public_places = []
    for place in places:
        point = place["point"]
        if not destination_domain.covers(point): continue
        code = next((c for c, boundary in boundaries.items() if boundary.covers(point)), None)
        public_places.append({"id": place["id"], "names": place["names"], "coordinates": list(GEOGRAPHIC.transform(point.x, point.y)), "municipality_code": code, "category": place["categories"][0], "categories": place["categories"], "source_id": place["source_refs"][0], "public_access": "unknown", "operational_status": "unknown", "source_refs": place["source_refs"], "connector_method": place["connector_method"]})
    municipalities = []
    for row in cohort["municipalities"]:
        item = dict(row)
        item["coverage"] = "walking_pilot" if row["code"] in boundaries else "not_loaded"
        if row["code"] in boundaries:
            web = transform(GEOGRAPHIC.transform, boundaries[row["code"]])
            item["bounds"] = list(web.bounds)
        municipalities.append(item)
    checkpoint('display_geometry')
    print(f"Rendering heat surfaces: {len(features):,} cell fragments, {len(oasis_features)} candidate markers…", flush=True)
    coordinates, images = make_surfaces(cell_values, target_land, grid)
    checkpoint('surfaces')
    report = {"schema_version": 1, "kind": "provisional_walking_pilot", "analysis_crs": "EPSG:3067", "grid_m": grid, "taxonomy_id": config['taxonomy_id'], "routing_profile_id": config['routing_profile_id'], "surface_id": config['surface_id'], "neighbourhood_label_count": len(localities), "detail_count_semantics": "within_15_min is a lower bound from retained top-K places; oasis physical-place count is evaluated separately", "alignment": "official source xkoord/ykoord multiples of 1000; 16 aligned 250 m children per 1 km parent", "source_snapshot": osm_source["id"], "source_date": osm_source["source_updated_at"], "node_count": len(graph), "directed_edge_count": sum(map(len, graph.values())), "cell_fragment_count": len(features), "analytical_cell_count": len(cell_values), "mapped_places": len(places), "category_place_counts": dict(Counter(g for p in places for g in p["categories"])), "library_supplement_added": library_added, "candidate_oasis_markers": len(oasis_features), "candidate_marker_method": "connected anchors with mutual walking links <=400 m; representative is the highest-scoring real anchor", "land_mask": coast_quality, "walking_profile": graph_quality, "connectors": connector_quality, "public_release_approved": False, "manual_route_audit": "pending", "coverage_audit": "pending", "population_allocation": "not_performed", "wall_time_s": round(time.monotonic() - started, 1)}
    extra = {"surface_" + g: (f"surface-{g}.png", image) for g, image in images.items()}
    extra["oases"] = ("oases.geojson", {"type": "FeatureCollection", "features": oasis_features})
    extra["quality_report"] = ("quality-report.json", report)
    report['stage_times_s'] = stage_times
    if prepared:
        from .resources import metrics
        report.update(prepared['quality'])
        report['resources'] = metrics()
        report['withheld_border_cells'] = sum(f['properties']['quality'] == 'limited' for f in features)
        report['sampling_max_segment_m'] = 100
        report['sampling_full_grid_cells_across_municipal_boundaries'] = True
        report['destination_and_library_halo_m'] = destination_halo
    sources = [cohort["source"], osm_source, libraries["source"], pop_source, label_source, {"id": "ptv-not-configured", "provider": "Suomi.fi PTV", "state": "unavailable", "record_count": 0, "scope": "no API key configured; public-service coverage is incomplete"}]
    limitations = ["Provisional mapped-access model, not a validated amenity-desert index. OSM omissions and closed places can change results.", "Walking routes use current OSM topology and 80 m/min. Private, conditional, seasonal and ferry links are excluded; paths and entrances have not received a manual audit.", "Destination connectors are bounded to 80 m and checked against mapped land/water. Most entrances are inferred; building/fence passage and grade-level connectivity need local verification.", "PTV and LIPAS are not connected. The six national weights remain fixed; missing source coverage is not renormalised.", "Heat colours are a smoothed display of 250 m cells. Click a cell for exact values and sample variation. Uncoloured areas have no sampled result; they are not evidence of a desert.", "Neighbourhood labels are nearby OSM place names, not official neighbourhood boundaries. Municipal analysis boundaries are current OSM relations, separate from the cohort's 2026 statistical display vintage.", "Population numbers describe an official 1 km parent grid only. No residents per 250 m cell or building are estimated.", "Oasis symbols are provisional candidates under the configured category mix. They are grouped by walking links of at most 400 m; these are not validated hubs or a hub-reach index."]
    if prepared:
        sources.extend(prepared['extra_sources'])
        sources.append({'id':'lipas-not-integrated','provider':'LIPAS','state':'unavailable','record_count':0,'scope':'specialist recreation supplement not integrated; never interpreted as no facilities'})
        limitations.append('Cells within the routing halo of the national extract boundary have scores withheld: international destinations and routes are incomplete. Ferry-dependent access is not assessed. Coastline polygons have a separately recorded source vintage.')
    features, core_details, context, extra, metadata = prepare_package(features, details, context, extra, {"surface_coordinates": coordinates, "pilot_codes": config["municipality_codes"], "source_date": osm_source["source_updated_at"], "grid_m": grid, "taxonomy_id": config['taxonomy_id'], "routing_profile_id": config['routing_profile_id'], "surface_id": config['surface_id']})
    release = export_release(config.get('output_root', 'public/data/walking-pilot'), config["id"], "walking_pilot", municipalities, public_places, {"type": "FeatureCollection", "features": features}, core_details, {"type": "FeatureCollection", "features": context}, sources, limitations,
        extra_files=extra, metadata=metadata, model_id=model["model_id"], attribution=[{"label": "OpenStreetMap contributors", "url": "https://www.openstreetmap.org/copyright", "licence": "ODbL-1.0"}, {"label": "Statistics Finland", "url": "https://stat.fi/en/about-us/get-to-know-statistics-finland/legislation/terms-of-use", "licence": "CC-BY-4.0"}, {"label": "Kirjastot.fi", "url": "https://api.kirjastot.fi/v3-doc.html", "licence": "CC-BY-4.0"}])
    write_json(config.get('quality_output', 'artifacts/pilot-quality-report.json'), report)
    print(f"Pilot ready: {release} ({report['wall_time_s']} s)", flush=True)
    return release


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--refresh", action="store_true")
    build(parser.parse_args().refresh)
