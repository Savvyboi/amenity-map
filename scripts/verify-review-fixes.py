"""Check corrected routing against retained real restrictions, without fetching sources."""
import json
from pathlib import Path
import sqlite3
import sys
import zlib
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from pipeline.common import write_json
from pipeline.model import shortest_paths
from pipeline.osm_geo import Geometry, blocked_node, public_walk, walking_graph
from pipeline.pbf_index import INDEX_VERSION


def verify():
    source=json.loads(Path('data/raw/bulk/finland/acquisition.json').read_text(encoding='utf-8'))
    root=Path('data/intermediate/pbf')/(source['sha256'][:20]+f'-v{INDEX_VERSION}')
    state=json.loads((root/'index.json').read_text(encoding='utf-8'))
    if state['state']!='complete': raise ValueError('Wait for the current retained index to finish')
    db=sqlite3.connect((root/'features.sqlite').resolve().as_uri()+'?mode=ro',uri=True)
    results=[]
    for identity,reason in ((2311543,'foot=use_sidepath'),(34726641,'seasonal=summer;autumn')):
        tags=json.loads(db.execute("SELECT tags FROM features WHERE kind='way' AND osm_id=?",(identity,)).fetchone()[0])
        if public_walk(tags): raise ValueError(f'Excluded way still passes: {identity}')
        results.append({'way':identity,'name':tags.get('name'),'restriction':reason,'excluded':True})
    # Rautatienkatu also has separate sidewalks, so both directions are excluded.
    tags=json.loads(db.execute("SELECT tags FROM features WHERE kind='way' AND osm_id=35870344").fetchone()[0])
    if public_walk(tags): raise ValueError('Rautatienkatu carriageway still passes')
    results.append({'way':35870344,'name':tags.get('name'),'restriction':'foot:forward=no; sidewalk:both=separate','excluded':True})
    # This retained service way isolates the direction restriction without sidepaths.
    identity=368503759
    tags,payload=db.execute("SELECT tags,payload FROM features WHERE kind='way' AND osm_id=?",(identity,)).fetchone()
    tags=json.loads(tags);coords=json.loads(zlib.decompress(payload))['coords']
    raw={'elements':[{'type':'node','id':n,'lon':x,'lat':y} for n,x,y in coords]+
         [{'type':'way','id':identity,'nodes':[p[0] for p in coords],'tags':tags}]}
    graph,reverse,*_=walking_graph(Geometry(raw),sample_spacing_m=100)
    start,end=coords[0][0],coords[-1][0]
    if end in shortest_paths(graph,start,1800) or start not in shortest_paths(graph,end,1800):
        raise ValueError('Retained pedestrian direction was not preserved')
    if start in shortest_paths(reverse,end,1800): raise ValueError('Forbidden direction leaked into reverse routing')
    results.append({'way':identity,'name':tags.get('name'),'restriction':'foot:forward=no','forward_excluded':True,'backward_retained':True})
    for identity in (60072695,150515910,150515919,159518225,179037627):
        tags=json.loads(db.execute("SELECT tags FROM features WHERE kind='node' AND osm_id=?",(identity,)).fetchone()[0])
        if not blocked_node(tags): raise ValueError(f'Closing gate still passes: {identity}')
        results.append({'node':identity,'opening_hours':tags.get('opening_hours'),'blocked':True})
    conditional_only=0
    for (text,) in db.execute("SELECT tags FROM features WHERE kind='node' AND (tags LIKE '%foot:conditional%' OR tags LIKE '%access:conditional%')"):
        tags=json.loads(text)
        if any(key in tags for key in ('foot:conditional','access:conditional')) and not any(key in tags for key in ('foot','access','barrier')):
            conditional_only+=1
            if not blocked_node(tags): raise ValueError('Conditional-only node was retained but not blocked')
    db.close()
    result={'state':'passed','index_version':INDEX_VERSION,'index_sha256':state['sha256'],
            'checks':results,'conditional_only_nodes_retained_and_blocked':conditional_only,
            'scope':'Retained-source restriction checks; not an independent field audit'}
    write_json('artifacts/review-2026-11-19/fix-routing-verification.json',result)
    return result


if __name__=='__main__': print(json.dumps(verify(),ensure_ascii=False,indent=2))
