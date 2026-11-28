"""Pilot source preview, deliberately not an access-score input yet."""
import math
from pathlib import Path
from urllib.parse import urlencode
from .common import request_json, snapshot, write_json

URL = "https://api.kirjastot.fi/v3/library"
PILOTS = {"Turku": "853", "Raisio": "680", "Helsinki": "091", "Rovaniemi": "698", "Tornio": "851"}


def collect_pages(fetch):
    items, seen, total, skip = [], set(), None, 0
    for _ in range(1000):
        page = fetch(skip)
        if not isinstance(page.get("total"), int) or not isinstance(page.get("items"), list):
            raise ValueError("Unsupported library pagination schema")
        if total is not None and total != page["total"]:
            raise ValueError("Library result changed during pagination; retry from a new snapshot")
        total = page["total"]
        batch = page["items"]
        for item in batch:
            identity = item.get("id")
            if identity is None or str(identity) in seen:
                raise ValueError("Missing or duplicate source ID")
            seen.add(str(identity))
            items.append(item)
        skip += len(batch)
        if skip == total:
            return items
        if not batch or skip > total:
            raise ValueError("Incomplete library snapshot")
    raise ValueError("Library pagination exceeded safety bound")


def normalise(item):
    if item.get("type") != "library" or item.get("branch_type") not in ("library", "main_library"):
        return None
    address = item.get("address") or {}
    coords = address.get("coordinates") or {}
    try:
        lon, lat = float(coords["lon"]), float(coords["lat"])
    except (ValueError, TypeError, KeyError):
        return None
    if not all(math.isfinite(v) for v in (lon, lat)) or not (19 <= lon <= 32 and 59 <= lat <= 71):
        raise ValueError("Unexpected library coordinates; verify CRS")
    names = {k: v for k, v in item["name"].items() if k in ("fi", "sv", "en") and isinstance(v, str) and v}
    city = (address.get("city") or {}).get("fi")
    if city not in PILOTS or not names:
        return None
    return {"id": f"kirjastot:{item['id']}", "names": names, "coordinates": [lon, lat], "municipality_code": PILOTS[city], "category": "community", "source_id": str(item["id"]), "public_access": "unknown", "operational_status": "unknown", "source_status": item.get("status"), "branch_type": item["branch_type"]}


def acquire(output):
    output = Path(output)
    paths = []
    def fetch(skip):
        url = URL + "?" + urlencode({"format": "json", "limit": 50, "skip": skip, "city.name": ",".join(PILOTS), "branch_type": "library,main_library", "sort": "id"})
        page = request_json(url)
        path = output / f"libraries-{skip}.json"
        write_json(path, page)
        paths.append(path)
        return page
    raw = collect_pages(fetch)
    records = [record for item in raw if (record := normalise(item)) is not None]
    provenance = snapshot("kirjastot", URL, paths, len(raw), "five pilot municipalities; library/main_library branches only")
    write_json(output / "libraries-normalised.json", {"source": provenance, "records": records, "omitted_count": len(raw) - len(records), "limitation": "Source-listed locations only. Operational/access status not validated; no access conclusions."})
    return records, provenance


def acquire_public_branch_subset_legacy(municipality_names):
    """National branch snapshot so a municipal border never clips library destinations."""
    cache_root = Path('data/raw/libraries/public-branches')
    cached = cache_root / 'snapshot.json'
    if cached.exists():
        import json
        from .common import sha256
        result = json.loads(cached.read_text(encoding='utf-8'))
        if result['source']['state'] != 'complete': raise ValueError('Public-library acquisition is incomplete')
        for name, digest in result['source']['files'].items():
            if sha256(cache_root / name) != digest: raise ValueError('Public-library source checksum mismatch')
        return result
    paths = []
    def fetch(skip):
        query = urlencode({'format':'json','limit':50,'skip':skip,'branch_type':'library,main_library','sort':'id'})
        page = request_json(URL + '?' + query)
        path = cache_root / f'page-{skip}.json'; write_json(path, page); paths.append(path)
        return page
    raw = collect_pages(fetch)
    records = []
    for item in raw:
        if item.get('type') != 'library' or item.get('branch_type') not in ('library','main_library'): continue
        address = item.get('address') or {}; coords = address.get('coordinates') or {}
        try: lon, lat = float(coords['lon']), float(coords['lat'])
        except (KeyError, TypeError, ValueError): continue
        if not all(math.isfinite(v) for v in (lon,lat)) or not (19 <= lon <= 32 and 59 <= lat <= 71): continue
        names = {k:v for k,v in item.get('name',{}).items() if k in ('fi','sv','en') and isinstance(v,str) and v}
        if not names: continue
        city = (address.get('city') or {}).get('fi')
        records.append({'id':f"kirjastot:{item['id']}", 'source_id':str(item['id']), 'names':names, 'coordinates':[lon,lat], 'municipality_code':municipality_names.get(city), 'branch_type':item['branch_type']})
    source = snapshot('Kirjastot.fi public branches', URL, paths, len(raw), 'complete national library/main_library branch query; filtered geographically after acquisition')
    result = {'source':source, 'records':records, 'omitted_count':len(raw)-len(records)}
    write_json(cached, result)
    print(f"Public-library snapshot: {len(records)} located branches", flush=True)
    return result


def public_branch_record(item, municipality_names, policy):
    """Provider branch_type alone is insufficient: retain academic exclusions explicitly."""
    identity = str(item.get('id'))
    if item.get('type') != 'library' or item.get('branch_type') not in policy['accepted_branch_types']:
        return None, 'non_baseline_branch_type'
    names = {k:v for k,v in item.get('name',{}).items() if k in ('fi','sv','en') and isinstance(v,str) and v}
    text = ' '.join(names.values()).casefold()
    if identity in policy['excluded_ids'] or any(term in text for term in policy['academic_name_indicators']):
        return None, 'academic_library'
    address = item.get('address') or {}; coords = address.get('coordinates') or {}
    try: lon,lat = float(coords['lon']),float(coords['lat'])
    except (KeyError,TypeError,ValueError): return None, 'unlocated'
    if not names or not all(math.isfinite(v) for v in (lon,lat)) or not (19<=lon<=32 and 59<=lat<=71): return None, 'unlocated'
    city=(address.get('city') or {}).get('fi')
    return {'id':f'kirjastot:{identity}','source_id':identity,'names':names,'coordinates':[lon,lat],
            'municipality_code':municipality_names.get(city),'branch_type':item['branch_type']}, None


def acquire_public_branches(municipality_names):
    """Acquire every national directory type, qualify public candidates, then spatially filter."""
    import hashlib
    import json
    from collections import Counter
    from .acquire_pbf import atomic_json, file_hash
    root=Path('data/raw/libraries/national-directory-name-order')
    cache=root/'snapshot.json'
    if not cache.exists():
        paths=[]
        def fetch(skip):
            page=request_json(URL+'?'+urlencode({'format':'json','limit':100,'skip':skip,'sort':'city.name,branch_type,name'}))
            path=root/f'page-{skip}.json';write_json(path,page);paths.append(path)
            return page
        records=collect_pages(fetch)
        source=snapshot('Kirjastot.fi national directory',URL,paths,len(records),'complete unfiltered national library endpoint; eligibility and geography applied after acquisition')
        write_json(cache,{'source':source,'records':records})
    retained=json.loads(cache.read_text(encoding='utf-8'))
    raw_source=retained['source']
    if raw_source['state']!='complete': raise ValueError('Incomplete national library directory')
    pages={}
    for filename,digest in raw_source['files'].items():
        path=root/filename
        if file_hash(path)!=digest: raise ValueError('National library page checksum mismatch')
        page=json.loads(path.read_text(encoding='utf-8'))
        pages[int(path.stem.split('-')[1])]=page
    raw=collect_pages(lambda skip:pages[skip])
    if len(raw)!=raw_source['record_count']: raise ValueError('National library count differs from retained receipt')
    policy_path=Path('config/library-eligibility.v1.json')
    policy=json.loads(policy_path.read_text(encoding='utf-8'))
    records=[];reasons=Counter();excluded=[]
    for item in raw:
        record,reason=public_branch_record(item,municipality_names,policy)
        if record is None:
            reasons[reason]+=1
            if reason=='academic_library': excluded.append(str(item['id']))
        else: records.append(record)
    records.sort(key=lambda record:int(record['source_id']))
    digest=hashlib.sha256(json.dumps(records,ensure_ascii=False,sort_keys=True,separators=(',',':')).encode()).hexdigest()
    source={**raw_source,'id':raw_source['id']+'-'+policy['id']+'-'+digest[:12],
            'scope':'complete unfiltered national directory, then explicit public-baseline eligibility, then geographic filtering; operation/access remain unverified',
            'files':{'../national-directory-name-order/'+name:value for name,value in raw_source['files'].items()},
            'eligibility_id':policy['id'],'eligibility_policy_sha256':file_hash(policy_path),'eligible_records_sha256':digest,
            'eligible_record_count':len(records),'omitted_count':len(raw)-len(records),'exclusion_counts':dict(reasons),
            'academic_excluded_ids':excluded,'eligibility_limitations':policy['limitation']}
    result={'source':source,'records':records,'omitted_count':len(raw)-len(records)}
    # Retain the old normalised subset as evidence. This compatibility cache also lets
    # an already-running regional worker adopt corrected eligibility on its next city.
    legacy_root=Path('data/raw/libraries/public-branches')
    legacy=legacy_root/'snapshot.json'
    if legacy.exists():
        old=json.loads(legacy.read_text(encoding='utf-8'))
        archive=legacy_root/('snapshot-retained-'+file_hash(legacy)[:20]+'.json')
        if not archive.exists(): archive.write_bytes(legacy.read_bytes())
    atomic_json(legacy,result)
    return result
