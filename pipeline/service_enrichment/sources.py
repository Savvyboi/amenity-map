"""Read public provider snapshots and retain source-specific facility identities."""
from __future__ import annotations

from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlencode

from pipeline.livability_core.sources import ROOT, checked, fetch, read
from pipeline.osm_geo import PROJECT

CACHE = ROOT / 'data/platform-cache/service-enrichment'
SCHOOL_WFS = 'https://geo.stat.fi/geoserver/oppilaitokset/wfs'
TAMPERE_WFS = 'https://geodata.tampere.fi/geoserver/yleishyodylliset_ja_muut_julkiset_palvelut/ows'
METRO = 'https://www.hel.fi/palvelukarttaws/rest/v4/'
HSY = 'https://kartta.hsy.fi/geoserver/asuminen_ja_maankaytto/wfs'
DOCS = {
    'statistics_finland_schools': ('Statistics Finland, Educational institutions 2025',
        'https://stat.fi/fi/palvelut/tilastodatapalvelut/paikkatietoaineistot/oppilaitokset'),
    'tampere_daycare': ('City of Tampere, Kasvatus- ja opetuspalvelut',
        'https://data.tampere.fi/data/en_GB/dataset/tampereen-paivakodit'),
    'metro_services': ('City of Helsinki, Helsinki metropolitan area Service Map',
        'https://hri.fi/data/en_GB/dataset/paakaupunkiseudun-palvelukartan-rest-rajapinta'),
    'hsy_population': ('Helsinki Region Environmental Services (HSY), Population grid 2025',
        'https://www.hsy.fi/ymparistotieto/avoindata/avoin-data---sivut/paakaupunkiseudun-vaestotietoruudukko/'),
}


def wfs(url, layer, crs=None):
    params = {'service': 'WFS', 'version': '2.0.0', 'request': 'GetFeature',
              'typeNames': layer, 'outputFormat': 'application/json'}
    if crs is not None:
        params['srsName'] = f'EPSG:{crs}'
    return url + '?' + urlencode(params)


def endpoints(config):
    yield 'schools', wfs(SCHOOL_WFS, 'oppilaitokset:oppilaitokset', 3067)
    yield 'schools-schema', SCHOOL_WFS + '?' + urlencode({
        'service': 'WFS', 'version': '2.0.0', 'request': 'DescribeFeatureType',
        'typeNames': 'oppilaitokset:oppilaitokset',
    })
    yield 'tampere-daycare', wfs(TAMPERE_WFS, 'yleishyodylliset_ja_muut_julkiset_palvelut:PAIVAKODIT_GSVIEW', 3067)
    yield 'tampere-meta', 'https://data.tampere.fi/data/api/3/action/package_show?id=tampereen-paivakodit'
    yield 'metro-taxonomy', METRO + 'ontologyword/'
    yield 'metro-entrances', METRO + 'entrance/'
    for code in config['metro_city_codes']:
        for words in config['metro_taxonomy'].values():
            for word in words:
                yield f'metro-{code}-{word}', METRO + 'unit/?' + urlencode({
                    'ontologyword': word, 'arealcity': int(code), 'newfeatures': 'yes',
                })
    yield 'hsy-population', wfs(HSY, 'asuminen_ja_maankaytto:Vaestotietoruudukko_2025', 3879)
    yield 'hsy-meta', 'https://hri.fi/data/fi/api/3/action/package_show?id=vaestotietoruudukko'


def load_sources(config, *, acquire=False, names=None):
    sources = dict(endpoints(config))
    if names is not None:
        sources = {key: sources[key] for key in names}

    def load(item):
        import hashlib
        name, url = item
        if acquire:
            path, receipt = fetch(url, CACHE)
        else:
            key = hashlib.sha256(url.encode()).hexdigest()
            receipt = read(CACHE / 'raw' / (key + '.receipt.json'))
            if receipt['request']['url'] != url:
                raise ValueError('Mismatched retained source URL')
            path = checked(ROOT / receipt['cache_file'], receipt)
        return name, (path, receipt)

    if acquire:
        with ThreadPoolExecutor(max_workers=4) as pool:
            return dict(pool.map(load, sources.items()))
    return dict(map(load, sources.items()))


def geojson(path, crs):
    data = read(path)
    rows = data['features']
    matched = data['numberMatched']
    projection = data['crs']['properties']['name']
    if (data['type'] != 'FeatureCollection' or not rows or type(matched) is not int
            or matched != len(rows) or data['numberReturned'] != matched
            or projection != f'urn:ogc:def:crs:EPSG::{crs}'
            or len({row['id'] for row in rows}) != matched):
        raise ValueError(f'Incomplete or inconsistent WFS collection {path}')
    return rows


def finish_record(source, key, name, xy, categories, **evidence):
    if not key or not isinstance(name, str) or not name.strip():
        raise ValueError(f'Missing provider identity or name: {source}')
    if not valid_xy(xy):
        raise ValueError(f'Invalid location: {source} {key}')
    return {'id': f'{source}:{key}', 'source_id': source, 'source_item_id': str(key),
            'label': name.strip(), 'xy': [round(float(xy[0]), 2), round(float(xy[1]), 2)],
            'categories': sorted(categories), **evidence}


def valid_xy(xy):
    return (isinstance(xy, (tuple, list)) and len(xy) >= 2
            and type(xy[0]) in (int, float) and type(xy[1]) in (int, float)
            and 65_000 <= xy[0] <= 740_000 and 6_630_000 <= xy[1] <= 7_810_000)


def geojson_point(feature):
    geometry = feature.get('geometry')
    if geometry and geometry.get('type') == 'Point' and valid_xy(geometry.get('coordinates')):
        return geometry['coordinates']
    return None


def school_records(path, config):
    rows = geojson(path, 3067)
    counts = Counter()
    accepted = []
    seen = set()
    for feature in rows:
        props = feature['properties']
        key = props['tunn']
        if key in seen or props['til_vuosi'] != config['schools_year']:
            raise ValueError('School record duplicates or incorrect register year')
        seen.add(key)
        counts[f"type_{props['oltyp']}_status_{props['olo']}"] += 1
        if props['oltyp'] not in config['school_registry_types'] or props['olo'] != config['school_operating_status']:
            continue
        xy = geojson_point(feature)
        if xy is None:
            counts['eligible_location_missing'] += 1
            continue
        if xy[:2] != [props['euref_x'], props['euref_y']]:
            raise ValueError('School coordinate fields disagree')
        accepted.append(finish_record('statistics_finland_schools', key, props['onimi'], xy,
            ['comprehensive_school'], school_type=props['oltyp'], register_year=props['til_vuosi'],
            operating_status=props['olo'], point_role='institution_register_point'))
    return accepted, {'received': len(rows), 'eligible_located': len(accepted), 'state_counts': dict(counts)}


def tampere_records(path, config):
    rows = geojson(path, 3067)
    accepted = []
    seen = set()
    counts = Counter()
    for feature in rows:
        props = feature['properties']
        key = props['ID']
        if type(key) is not int or key in seen:
            raise ValueError('Missing or duplicate Tampere daycare identity')
        seen.add(key)
        counts[str(props['PALVELU'])] += 1
        if props['PALVELU'] not in {'Varhaiskasvatus', 'Päivähoito'}:
            continue
        xy = geojson_point(feature)
        if xy is None:
            counts['eligible_location_missing'] += 1
            continue
        accepted.append(finish_record('tampere_daycare', key, props['NIMI'], xy, ['daycare'],
            municipality_code=config['tampere_code'], address=props['OSOITE'], provider=props['TUOTTAJA'],
            point_role='reported_unit_point'))
    return accepted, {'received': len(rows), 'eligible_located': len(accepted), 'service_counts': dict(counts)}


def metro_records(sources, config):
    words = {str(row['id']): row['ontologyword_fi'] for row in read(sources['metro-taxonomy'][0])}
    seen, categories, counts = {}, defaultdict(set), {}
    for code in config['metro_city_codes']:
        for category, configured in config['metro_taxonomy'].items():
            for word, expected in configured.items():
                if words.get(word) != expected:
                    raise ValueError(f'Service Map ontology meaning changed for {word}')
                rows = read(sources[f'metro-{code}-{word}'][0])
                if not isinstance(rows, list):
                    raise ValueError('Invalid Service Map collection response')
                ids = set()
                for row in rows:
                    key = row['id']
                    if (type(key) is not int or key in ids or row['arealcity_id'] != int(code)
                            or int(word) not in row['ontologyword_ids']):
                        raise ValueError('Service Map invalid unit or inconsistent query')
                    # Individual unit metadata may update during acquisition. Refuse a changed location/identity.
                    if key in seen and any(seen[key].get(k) != row.get(k) for k in (
                            'name_fi', 'arealcity_id', 'longitude', 'latitude', 'street_address_fi')):
                        raise ValueError(f'Conflicting Service Map unit {key}')
                    ids.add(key)
                    seen[key] = row
                    categories[key].add(category)
                counts[f'{code}:{word}'] = len(rows)

    accepted, absent = [], 0
    excluded = Counter()
    rejected = {
        'civic_counter': set(seen) - set(config['metro_general_civic_counter_ids']),
        'primary_care': set(config['metro_health_excluded_ids']),
        'public_library': set(config['metro_library_excluded_ids']),
    }
    for key in config['metro_general_civic_counter_ids']:
        if 'civic_counter' not in categories.get(key, set()):
            raise ValueError(f'Verified civic service point missing: {key}')
    for key, row in seen.items():
        eligible = categories[key].copy()
        for category, identities in rejected.items():
            if key in identities and category in eligible:
                eligible.remove(category)
                excluded[category] += 1
        if not eligible:
            continue
        lon, lat = row.get('longitude'), row.get('latitude')
        if (type(lon) not in (int, float) or type(lat) not in (int, float)
                or not (19 <= lon <= 32 and 59 <= lat <= 71) or not row.get('street_address_fi')):
            absent += 1
            continue
        code = str(row['arealcity_id']).zfill(3)
        accepted.append(finish_record('metro_services', key, row['name_fi'], PROJECT.transform(lon, lat),
            eligible, municipality_code=code, address=row['street_address_fi'],
            provider=row.get('provider_type'), updated_at=row.get('modified_time'), point_role='reported_unit_point',
            ontology_ids=sorted(row['ontologyword_ids']), evidence_url=f'https://palvelukartta.hel.fi/en/unit/{key}'))
    return accepted, {'received_distinct_units': len(seen), 'eligible_located': len(accepted),
                      'absent_physical_location': absent, 'taxonomy_exclusions': dict(excluded),
                      'query_counts': counts}


def facilities(sources, config):
    schools, school_stats = school_records(sources['schools'][0], config)
    daycare, daycare_stats = tampere_records(sources['tampere-daycare'][0], config)
    metro, metro_stats = metro_records(sources, config)
    return sorted(schools + daycare + metro, key=lambda row: row['id']), {
        'statistics_finland_schools': school_stats, 'tampere_daycare': daycare_stats, 'metro_services': metro_stats,
    }
