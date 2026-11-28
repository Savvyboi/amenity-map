"""Recompute selected real-cell routes with forward Dijkstra on the retained source graph.

This is a same-source numerical check, NOT independent evidence of actual paths/entrances.
"""
import json
import math
from pathlib import Path
import sys
import time
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import numpy as np
from shapely.ops import transform
from pipeline.pbf_index import open_index, boundary, read_region
from pipeline.land import regional_land
from pipeline.osm_geo import PROJECT, GEOGRAPHIC, Geometry, walking_graph, places_from_osm
from pipeline.build_pilot import retained_sources, add_library_supplement, group_public_origins
from pipeline.walking import connect_places
from pipeline.model import CATEGORIES, load_model, shortest_paths
from pipeline.acquire_pbf import file_hash
from pipeline.common import write_json


def read(path): return json.loads(path.read_text(encoding='utf-8'))


def verify(code):
    started = time.monotonic()
    root = Path('public/data/regions/municipalities') / code
    manifest_path = root / read(root / 'current.json')['manifest_url']
    manifest = read(manifest_path)
    base = manifest_path.parent
    def artifact(key):
        desc = manifest['artifacts'][key]
        path = base / desc['url']
        if file_hash(path) != desc['sha256']: raise ValueError('Route check input checksum failed')
        return read(path)
    cells = artifact('cells')['features']
    for key in manifest.get('collection_shards',{}).get('cells',[]): cells.extend(artifact(key)['features'])
    quality = artifact('quality_report')
    if not quality.get('sampling_full_grid_cells_across_municipal_boundaries'): raise ValueError('Wait for the current shared-grid recipe before verifying')
    source = next(s for s in manifest['sources'] if s['id'].startswith('osm-pbf-'))
    index_version = quality.get('national_index_version', 2)
    index = Path('data/intermediate/pbf') / (source['sha256'][:20] + (f'-v{index_version}' if index_version >= 3 else '')) / 'features.sqlite'
    if file_hash(index) != quality['national_index_sha256']: raise ValueError('Route check index differs from the published source epoch')
    coastline = next(s for s in manifest['sources'] if s['id'].startswith('osm-coastline-'))
    land_index = Path('data/intermediate/land') / coastline['sha256'][:20] / 'land.sqlite'
    db = open_index(index)
    target = transform(PROJECT.transform, boundary(db,code))
    domain = target.buffer(3600)
    raw = read_region(db, transform(GEOGRAPHIC.transform,domain)); db.close()
    geo = Geometry(raw)
    land,_ = regional_land(land_index,domain,geo)
    target_land = target.intersection(land)
    graph,_,_,_ = walking_graph(geo,80,sample_spacing_m=100)
    places = places_from_osm(geo)
    _,libraries = retained_sources()
    add_library_supplement(places,libraries,target,halo_m=quality.get('destination_and_library_halo_m',2600))
    places,_ = connect_places(places,graph,geo.xy,land,80,80)
    places.sort(key=lambda p:p['id'])
    grouped = group_public_origins(graph,geo.xy,target_land,land,250,True)
    eligible = sorted([f['properties'] for f in cells if f['properties']['quality']=='provisional'],key=lambda p:(p['score'],p['cell_id']))
    # Score strata include remote low-access and high-access urban origins where present.
    selected = {eligible[int((len(eligible)-1)*fraction)]['cell_id'] for fraction in (0,.1,.25,.5,.75,.9,1)}
    details = artifact('detail_index')
    blocks = {key:artifact(key) for key in {details[cell] for cell in selected}}
    model = load_model()
    comparisons, results = 0, []
    for cell_id in sorted(selected):
        detail = blocks[details[cell_id]][cell_id]
        _,_,x,y,_ = cell_id.split(':'); x,y=int(x),int(y)
        origins = grouped[(x//250,y//250)]
        samples=[]
        for dx,dy in ((.25,.25),(.75,.25),(.25,.75),(.75,.75)):
            chosen=min(origins,key=lambda n:(math.dist(geo.xy[n],(x+dx*250,y+dy*250)),n))
            if chosen not in samples: samples.append(chosen)
        representative=min(samples,key=lambda n:(math.dist(geo.xy[n],(x+125,y+125)),n))
        published=PROJECT.transform(*detail['sampling']['representative_coordinates'])
        if math.dist(published,geo.xy[representative])>.01: raise ValueError('Representative origin differs from retained release')
        distances=shortest_paths(graph,representative,1800)
        reached=[]
        for identity,place in enumerate(places):
            costs=[distances[n]+cost for n,cost in place['entrances'] if n in distances and distances[n]+cost<=1800]
            if costs: reached.append((min(costs),identity))
        reached.sort()
        for category in CATEGORIES:
            expected=[(t,places[i]['id']) for t,i in reached if category in places[i]['categories']][:model['choice_targets'][category]]
            actual=detail['categories'][category]['places']
            if [p['place_id'] for p in actual] != [p[1] for p in expected] or any(abs(p['time_s']-e[0])>.011 for p,e in zip(actual,expected)):
                raise ValueError(f'Forward-route mismatch for {cell_id}/{category}')
            comparisons+=1
        results.append({'cell_id':cell_id,'score':detail['score'],'reachable_nodes':len(distances),'representative_node':representative})
    return {'municipality_code':code,'release_id':manifest['release_id'],'state':'passed','cells':len(selected),'category_comparisons':comparisons,
            'method':'forward Dijkstra reference against published reverse top-K evidence on the same retained directed graph',
            'independent_real_world_route_audit':'pending','wall_time_s':round(time.monotonic()-started,2),'origins':results}


if __name__=='__main__':
    reports=[]
    for code in sys.argv[1:] or ['091','698','851']:
        reports.append(verify(code))
        print(json.dumps({k:v for k,v in reports[-1].items() if k!='origins'}),flush=True)
    write_json('artifacts/regional-route-verification.json',{'same_source_checks':reports,'independent_route_audit':'pending'})
