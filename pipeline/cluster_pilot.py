"""Repackage the existing computed pilot with walking-connected candidate hubs."""
import json
from pathlib import Path
import numpy as np
from scipy.spatial import cKDTree
from .acquire_osm import acquire
from .common import sha256
from .export import export_release
from .osm_geo import Geometry, PROJECT, GEOGRAPHIC, walking_graph
from .walking import candidate_clusters


def build():
    root = Path('public/data/walking-pilot')
    pointer = json.loads((root / 'current.json').read_text())
    manifest_path = root / pointer['manifest_url']
    manifest = json.loads(manifest_path.read_text(encoding='utf-8'))
    base = manifest_path.parent
    def path(key):
        artifact = manifest['artifacts'][key]
        result = base / artifact['url']
        if sha256(result) != artifact['sha256']: raise ValueError('Inconsistent input release')
        return result
    def read(key): return json.loads(path(key).read_text(encoding='utf-8'))
    cells = read('cells'); details = {}
    for key in manifest['artifacts']:
        if key.startswith('detail_block_'): details.update(read(key))
    raw, source = acquire(json.loads(Path('config/pilot.json').read_text()))
    if source['id'] != next(s['id'] for s in manifest['sources'] if s['provider'] == 'OpenStreetMap contributors'): raise ValueError('Routing snapshot changed; rebuild the pilot instead')
    geo = Geometry(raw)
    graph, _, _, _ = walking_graph(geo)
    nodes = sorted(graph)
    tree = cKDTree([geo.xy[n] for n in nodes])
    anchors = []
    for feature in cells['features']:
        p = feature['properties']
        if not p.get('oasis_candidate'): continue
        coordinates = details[p['cell_id']]['sampling']['representative_coordinates']
        distance, index = tree.query(PROJECT.transform(*coordinates))
        if distance > .01: raise ValueError('Representative origin is not in the pinned graph')
        anchors.append((nodes[int(index)], p['cell_id'], p['municipality_code'], p['score'], p.get('nearby_name')))
    print(f'Grouping {len(anchors)} candidate cell anchors by mutual walking links…', flush=True)
    features = []
    for anchor, size in candidate_clusters(graph, anchors):
        node, cell_id, code, score, name = anchor
        features.append({'type':'Feature', 'id':cell_id, 'geometry':{'type':'Point', 'coordinates':list(GEOGRAPHIC.transform(*geo.xy[node]))}, 'properties':{'cell_id':cell_id, 'municipality_code':code, 'score':score, 'name':name or 'Candidate oasis', 'anchor_count':size}})
    extra = {key:(desc['url'], path(key).read_bytes() if key.startswith('surface_') else read(key)) for key, desc in manifest['artifacts'].items() if key not in ('municipalities','places','cells','details','context')}
    extra['oases'] = ('oases.geojson', {'type':'FeatureCollection','features':features})
    report = read('quality_report'); report['candidate_oasis_markers'] = len(features); report['candidate_oasis_anchors'] = len(anchors); report['candidate_marker_method'] = 'connected anchors with mutual walking links <=400 m; representative is the highest-scoring real anchor'
    extra['quality_report'] = ('quality-report.json', report)
    limitations = [line.replace('They are thinned by walking distance for display, not validated hubs or a hub-reach index.', 'They are grouped by walking links of at most 400 m; these are not validated hubs or a hub-reach index.') for line in manifest['limitations']]
    metadata = {key:manifest[key] for key in ('surface_coordinates','pilot_codes','source_date','grid_m','focus_bounds')}
    release = export_release(root, 'turku-raisio-v3', 'walking_pilot', read('municipalities'), read('places'), cells, read('details'), read('context'), manifest['sources'], limitations, extra_files=extra, metadata=metadata, attribution=manifest['attribution'], model_id=manifest['model_id'])
    print(f'{len(features)} walking-connected candidate hubs: {release}')


if __name__ == '__main__': build()
