"""Acquire reviewed public datasets. Offline readers verify every retained response."""
from __future__ import annotations

import argparse
import io
import math
from pathlib import Path
from urllib.parse import urlencode
from xml.etree import ElementTree

from PIL import Image
from shapely import transform, union_all
from shapely.geometry import box, shape

from pipeline.atlas_core import cached_request, capability_layers, municipality_url, wfs_url
from pipeline.livability_core.__main__ import backbone
from pipeline.livability_core.sources import ROOT, read, write
from pipeline.livability_grid import selected_cities
from pipeline.osm_geo import PROJECT

CACHE = ROOT / 'data/platform-cache/environment-enrichment'
WCS = 'https://data.nsdc.fmi.fi/geoserver/PTA/wcs'
S2 = 'https://ckanfeo.ymparisto.fi/fi/dataset/sentinel-2-image-index-mosaics-s2ind-sentinel-2-kuvamosaiikit-s2ind'
S2_DATES = ('2026-07-15', '2026-07-31', '2026-08-15', '2026-08-31')
HEL = 'https://kartta.hel.fi/ws/geoserver/avoindata/wfs'
HEL_META = 'https://avoindata.suomi.fi/data/fi/dataset/helsingin-kaupungin-meluselvitys-2017'
HEL_LAYERS = {
    'national_day_transport': ('avoindata:Meluselvitys_2022_Helsinki_yhteismelu_LAeg_7-22_NPM', 55),
    'national_night_transport': ('avoindata:Meluselvitys_2022_Helsinki_yhteismelu_LAeg_22-7_NPM', 50),
}
RYHTI = 'https://paikkatiedot.ymparisto.fi/geoserver/ryhti_plan/ogc/features/v1'
RYHTI_META = 'https://ryhti.syke.fi/en/front-page/services/'
RYHTI_LAYERS = {
    'pub_prep_ld_plan_ix_gs': 'detailed_pending',
    'pub_prep_lm_plan_ix_gs': 'master_pending',
    'pub_valid_ld_plan_ix_gs': 'detailed_valid',
    'pub_valid_lm_plan_ix_gs': 'master_valid',
}
LIPAS = 'https://lipas.fi/geoserver/lipas/ows'
LIPAS_META = 'https://www.jyu.fi/fi/liikunta/yhteistyo/lipas-liikunnan-paikkatietojarjestelma/avoimet-rajapinnat-ja-ladattavat-lipas-aineistot'
CRS_URI = 'http://www.opengis.net/def/crs/EPSG/0/3067'
CRS_URN = 'urn:ogc:def:crs:EPSG::3067'


def url(base, **parameters):
    return base + '?' + urlencode(list(parameters.items()), doseq=True)


def wfs(base, **parameters):
    return url(base, service='WFS', version='2.0.0', **parameters)


def acquire(url_, cache, *, offline):
    return cached_request(url_, cache, offline=offline)


def retained(receipt, cache):
    from pipeline.atlas_core import read_retained
    return read_retained(receipt, cache)


def features(data):
    if data.get('type') != 'FeatureCollection' or data.get('crs', {}).get('properties', {}).get('name') != CRS_URN:
        raise ValueError('Expected projected EPSG:3067 feature collection')
    result = data['features']
    if data.get('numberReturned') != len(result):
        raise ValueError('Returned feature count is inconsistent')
    return result


def pages(url_for, cache, offline, step, *, wfs_total=False):
    import json
    total, seen, receipts = None, set(), []
    for start in range(0, 60_000, step):
        body, receipt = acquire(url_for(start, step), cache, offline=offline)
        data = json.loads(body)
        matched = data['totalFeatures' if wfs_total else 'numberMatched']
        rows = features(data)
        if not isinstance(matched, int) or (total is not None and matched != total):
            raise ValueError('Source changed during paginated acquisition')
        total = matched
        if len(rows) != min(step, total - start):
            raise ValueError('Incomplete paginated feature response')
        for row in rows:
            identity = row['id']
            if identity in seen:
                raise ValueError(f'Duplicate source feature: {identity}')
            seen.add(identity)
        receipts.append(receipt)
        if len(seen) == total:
            return receipts
    raise ValueError('Acquisition exceeded reviewed feature budget')


def fetch_noise(cache, offline):
    catalogue, cap_pin = acquire(wfs(HEL, request='GetCapabilities'), cache, offline=offline)
    listed = set(capability_layers(catalogue))
    if not {name for name, _ in HEL_LAYERS.values()} <= listed:
        raise ValueError('Reviewed noise layers are missing')
    _, metadata = acquire(HEL_META, cache, offline=offline)
    result = {'catalogue': cap_pin, 'metadata': metadata, 'layers': {}}
    for key, (name, threshold) in HEL_LAYERS.items():
        def page(start, size):
            return wfs(HEL, request='GetFeature', typeNames=name, outputFormat='application/json',
                       srsName=CRS_URN, count=size, startIndex=start, sortBy='id',
                       CQL_FILTER=f'db_lo >= {threshold}')

        result['layers'][key] = pages(page, cache, offline, 1000, wfs_total=True)
    return result


def project_geometry(geometry):
    return transform(shape(geometry), PROJECT.transform, interleaved=False)


def enriched_cities():
    return [city for city in selected_cities(['all']) if city['tier'] == 'enriched']


def vegetation_tiles(cities, span=20_000):
    result = set()
    by_city = {}
    for city in cities:
        rows, _ = backbone(city)
        footprint = union_all([project_geometry(f['geometry']) for f in rows if f['spatial_resolution'] == 'h3_r8'])
        minx, miny, maxx, maxy = footprint.bounds
        tiles = [(x, y) for x in range(math.floor(minx / span) * span, math.ceil(maxx / span) * span, span)
                 for y in range(math.floor(miny / span) * span, math.ceil(maxy / span) * span, span)
                 if footprint.intersects(box(x, y, x + span, y + span))]
        by_city[city['slug']] = [f'{x},{y}' for x, y in tiles]
        result.update(tiles)
    return sorted(result), by_city


def vegetation_header(image, x, y, span):
    tags = image.tag_v2
    expected_transform = (10., 0., 0., x, 0., -10., 0., y + span, 0., 0., 0., 0., 0., 0., 0., 1.)
    geokeys = tags.get(34735, ())
    entries = tuple(tuple(geokeys[i:i + 4]) for i in range(4, len(geokeys), 4))
    if (image.mode != 'L' or image.size != (span // 10, span // 10)
            or tags.get(34264) != expected_transform or (3072, 0, 1, 3067) not in entries
            or (1025, 0, 1, 1) not in entries or float(tags.get(42113, 'nan')) != 0):
        raise ValueError('Unexpected 10 m vegetation GeoTIFF grid, pixel type, or no-data')


def fetch_vegetation(cache, offline):
    coverage = 'PTA__s2m_ndvi'
    base = dict(service='WCS', version='2.0.1', coverageId=coverage)
    source, metadata = acquire(S2, cache, offline=offline)
    if b'interval 0,...,200' not in source and b'interval 0,...,200' not in source.replace(b'\r', b''):
        raise ValueError('Review the documented S2 scale before using the source')
    doc, description = acquire(url(WCS, **base, request='DescribeCoverage'), cache, offline=offline)
    dates = [date + 'T00:00:00.000Z' for date in S2_DATES]
    if not set(dates) <= {n.text for n in ElementTree.fromstring(doc).findall('.//{*}timePosition')}:
        raise ValueError('A reviewed summer mosaic is absent from the WCS catalogue')
    tiles, cities = vegetation_tiles(enriched_cities())
    span = 20_000
    result = {'metadata': metadata, 'description': description, 'tiles': {}, 'cities': cities, 'span_m': span}
    for x, y in tiles:
        source_dates = {}
        for date in dates:
            target = url(WCS, **base, request='GetCoverage', format='image/tiff', subset=[
                f'E({x},{x + span})', f'N({y},{y + span})', f'time("{date}")'])
            body, source_dates[date[:10]] = acquire(target, cache, offline=offline)
            with Image.open(io.BytesIO(body)) as image:
                vegetation_header(image, x, y, span)
        result['tiles'][f'{x},{y}'] = source_dates
        print(f'Vegetation retained {x},{y}: {len(dates)} dates', flush=True)
    return result


def fetch_atlas(cache, offline):
    import json
    result = {'planning': {}, 'geometry': {}, 'services': {}}
    for key, meta in [('planning', RYHTI_META), ('services', LIPAS_META)]:
        _, result[key]['metadata'] = acquire(meta, cache, offline=offline)
    doc, result['planning']['catalogue'] = acquire(url(RYHTI + '/collections', f='application/json'), cache, offline=offline)
    if not set(RYHTI_LAYERS) <= {c['id'] for c in json.loads(doc)['collections']}:
        raise ValueError('A reviewed Ryhti collection disappeared')
    result['planning']['layers'] = {}
    for key in RYHTI_LAYERS:
        def page(start, size):
            return url(f'{RYHTI}/collections/{key}/items', f='application/geo+json', crs=CRS_URI, startIndex=start, limit=size)

        result['planning']['layers'][key] = pages(page, cache, offline, 500)
        print(f'Ryhti retained {key}: {len(result["planning"]["layers"][key])} pages', flush=True)
    for key, endpoint, layer, count, properties in [
        ('postal_2022', wfs_url, 'postialue:pno_2022', 5000, 'posti_alue,kunta,vuosi,geom'),
        ('municipal_2015', municipality_url, 'tilastointialueet:kunta1000k_2015', 1000, 'kunta,vuosi,geom'),
        ('municipal_2026', municipality_url, 'tilastointialueet:kunta1000k_2026', 1000, 'kunta,vuosi,geom'),
    ]:
        doc, cap_pin = acquire(endpoint(request='GetCapabilities'), cache, offline=offline)
        if layer not in capability_layers(doc):
            raise ValueError(f'Statistics Finland geometry layer absent: {layer}')
        doc, pin = acquire(endpoint(request='GetFeature', typeNames=layer, count=count, srsName=CRS_URN,
                                    outputFormat='application/json', propertyName=properties), cache, offline=offline)
        data = json.loads(doc)
        if not features(data) or len(data['features']) != data['totalFeatures']:
            raise ValueError(f'Official boundary response is incomplete: {layer}')
        result['geometry'][key] = {'catalogue': cap_pin, 'geometry': pin}
    _, result['geometry']['municipal_history'] = acquire(
        'https://stat.fi/en/luokitukset/kunta/kunta_1_20260101', cache, offline=offline)
    _, result['geometry']['postal_metadata'] = acquire(
        'https://stat.fi/fi/palvelut/tilastodatapalvelut/paikkatietoaineistot/tilastointialueet/tilastolliset-postinumeroalueet',
        cache, offline=offline)

    def point_page(start, size):
        return wfs(LIPAS, request='GetFeature', typeNames='lipas:lipas_kaikki_pisteet',
                   outputFormat='application/json', srsName=CRS_URN, count=size, startIndex=start,
                   sortBy='sijainti_id', propertyName='the_geom,id,sijainti_id,tyyppikoodi,kuntanumero,omistaja,yllapitaja')

    doc, result['services']['catalogue'] = acquire(wfs(LIPAS, request='GetCapabilities'), cache, offline=offline)
    if 'lipas:lipas_kaikki_pisteet' not in capability_layers(doc):
        raise ValueError('Reviewed LIPAS point layer is missing')
    result['services']['points'] = pages(point_page, cache, offline, 2500, wfs_total=True)
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', choices=('noise', 'vegetation', 'atlas'))
    parser.add_argument('--offline', action='store_true')
    parser.add_argument('--cache-dir', type=Path, default=CACHE)
    args = parser.parse_args()
    value = {'noise': fetch_noise, 'vegetation': fetch_vegetation, 'atlas': fetch_atlas}[args.source](args.cache_dir, args.offline)
    path = args.cache_dir / (args.source + '.json')
    if path.exists() and read(path) != value:
        raise ValueError(f'Existing acquisition manifest differs: {path}')
    if not path.exists():
        write(path, value)
    print(path, flush=True)


if __name__ == '__main__':
    main()
