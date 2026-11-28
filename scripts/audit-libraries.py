"""Audit retained directory acquisition/eligibility; not an independent field/access audit."""
import collections
import hashlib
import json
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from shapely import Point
from shapely.ops import transform
from pipeline.acquire_pbf import file_hash
from pipeline.build_regions import cohort_snapshot
from pipeline.common import write_json
from pipeline.osm_geo import PROJECT
from pipeline.pbf_index import open_index,boundary

directory_root=Path('data/raw/libraries/national-directory-name-order')
directory=json.loads((directory_root/'snapshot.json').read_text(encoding='utf-8'))
raw=directory['records'];by_id={str(r['id']):r for r in raw}
if len(by_id)!=len(raw) or len(raw)!=directory['source']['record_count']: raise ValueError('Directory identity/count mismatch')
for name,digest in directory['source']['files'].items():
    if file_hash(directory_root/name)!=digest: raise ValueError('Raw directory page corruption')
qualified=json.loads(Path('data/raw/libraries/public-branches/snapshot.json').read_text(encoding='utf-8'))
policy=json.loads(Path('config/library-eligibility.v1.json').read_text())
if any(r['source_id'] in policy['excluded_ids'] for r in qualified['records']): raise ValueError('Academic record survived eligibility')
ids=[int(r['source_id']) for r in qualified['records']]
if ids!=sorted(ids) or len(set(ids))!=len(ids): raise ValueError('Unstable public-branch identity order')
digest=hashlib.sha256(json.dumps(qualified['records'],ensure_ascii=False,sort_keys=True,separators=(',',':')).encode()).hexdigest()
if digest!=qualified['source']['eligible_records_sha256']: raise ValueError('Qualified record checksum mismatch')
old=None
for path in Path('data/raw/libraries/public-branches').glob('snapshot-retained-*.json'):
    candidate=json.loads(path.read_text(encoding='utf-8'))
    if 'eligibility_id' not in candidate['source']:
        old=candidate;break
changed=[]
for record in old['records']:
    item=by_id[record['source_id']];c=item['address']['coordinates']
    names={k:v for k,v in item['name'].items() if k in ('fi','sv','en') and isinstance(v,str) and v}
    if names!=record['names'] or [float(c['lon']),float(c['lat'])]!=record['coordinates'] or item['branch_type']!=record['branch_type']: changed.append(record['id'])
cohort,cohort_hash=cohort_snapshot()
bulk=json.loads(Path('data/raw/bulk/finland/acquisition.json').read_text())
db=open_index(Path('data/intermediate/pbf')/bulk['sha256'][:20]/'features.sqlite')
domains={m['code']:transform(PROJECT.transform,boundary(db,m['code'])) for m in cohort['municipalities']};db.close()
academic=[]
for identity,exclusion in policy['excluded_ids'].items():
    record=by_id[identity];c=record['address']['coordinates'];point=Point(PROJECT.transform(float(c['lon']),float(c['lat'])))
    academic.append({'source_id':identity,'names':record['name'],'reason':exclusion['reason'],'source_url':exclusion['source_url'],
                     'selected_municipality_halos':[code for code,g in domains.items() if g.distance(point)<=3600]})
result={'schema_version':1,'cohort_sha256':cohort_hash,'raw_directory_count':len(raw),'raw_unique_ids':len(by_id),
        'raw_branch_type_counts':dict(collections.Counter(r['branch_type'] for r in raw)),
        'prior_subset_raw_count':old['source']['record_count'],'prior_subset_located_count':len(old['records']),
        'normalised_field_changes_since_prior_subset':changed,'eligible_located_candidates':len(qualified['records']),
        'eligibility_policy_sha256':file_hash('config/library-eligibility.v1.json'),'eligible_records_sha256':digest,
        'exclusion_counts':qualified['source']['exclusion_counts'],'academic_exclusions':academic,
        'targeted_canonicalisation_rebuild_codes':['091','049','092','235','837','272','698'],
        'canonicalisation_reason':'Co-located branch coordinates, including Sello/Russian Library, Sampola/Tekomo and Kokkola reading room, receive stable source-ID ordering.',
        'raw_acquisition':'complete','internal_eligibility_checks':'passed','independent_real_world_coverage_and_access_audit':'pending'}
write_json('artifacts/library-eligibility-audit.json',result)
write_json(directory_root/'acquisition.json',{'state':'complete','record_count':len(raw),'unique_ids':len(by_id),'ordering':'city.name,branch_type,name','snapshot_sha256':file_hash(directory_root/'snapshot.json')})
write_json('data/raw/libraries/national-directory/acquisition.json',{'state':'incomplete','reason':'sort=id produced duplicate page IDs; rejected, no completed snapshot or score input created','recovery':'complete unique acquisition retained under national-directory-name-order'})
print(json.dumps({k:result[k] for k in ('raw_directory_count','raw_unique_ids','eligible_located_candidates','exclusion_counts','normalised_field_changes_since_prior_subset')},indent=2))
