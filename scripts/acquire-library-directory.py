"""Retain the complete unfiltered national branch/mobile directory before eligibility."""
import json
from pathlib import Path
import sys
from urllib.parse import urlencode
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from pipeline.libraries import collect_pages,URL
from pipeline.common import request_json,snapshot,write_json
root=Path('data/raw/libraries/national-directory-name-order')
cache=root/'snapshot.json'
if cache.exists():
    print('Retained complete directory:',cache)
    raise SystemExit(0)
paths=[]
def fetch(skip):
    page=request_json(URL+'?'+urlencode({'format':'json','limit':100,'skip':skip,'sort':'city.name,branch_type,name'}))
    path=root/f'page-{skip}.json';write_json(path,page);paths.append(path)
    print(f"Directory: {skip+len(page['items'])}/{page['total']}",flush=True)
    return page
records=collect_pages(fetch)
source=snapshot('Kirjastot.fi national directory',URL,paths,len(records),'complete unfiltered national library endpoint; eligibility and geography are applied after acquisition')
write_json(cache,{'source':source,'records':records})
print('Complete directory:',len(records),flush=True)
