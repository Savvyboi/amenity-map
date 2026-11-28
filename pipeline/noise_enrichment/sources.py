"""Retain EPSG:3067 WFS contours, catalogue and licence as immutable source snapshots."""
from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor
import json
import math
from pathlib import Path
import time
from urllib.parse import urlencode

from pipeline.atlas_core import cached_request, capability_layers, read_retained
from pipeline.environment_enrichment.sources import CRS_URN, project_geometry
from pipeline.livability_core.__main__ import backbone
from pipeline.livability_core.sources import ROOT, read, write
from pipeline.livability_grid import selected_cities

CACHE = ROOT / 'data/platform-cache/noise-enrichment'
URL = 'https://avoinapi.vaylapilvi.fi/vaylatiedot/ows'
AGENCY_META = 'https://avoindata.suomi.fi/data/fi/apiset/vaylaviraston-avoin-wfs-rajapinta'
BANDS = {'50-55 dB': 50, '55-60 dB': 55, '60-65 dB': 60, '65-70 dB': 65, '70-75 dB': 70, 'yli 75 dB': 75}
LAYERS = {
    'day_road': ('tiestotiedot:melu_paiva_maankad_22', 55, 'melun-ekvivalenttitaso-paiva-maantiet-ja-kadut'),
    'day_rail': ('ratatiedot:melu_paiva_rautatiet_22', 55, 'melun-ekvivalenttitaso-paiva-rautatiet'),
    'night_road': ('tiestotiedot:melu_yo_maankad_22', 50, 'melun-ekvivalenttitaso-yo-maantiet-ja-kadut'),
    'night_rail': ('ratatiedot:melu_yo_rautatiet_22', 50, 'melun-ekvivalenttitaso-yo-rautatiet'),
}
CAPITAL = ('helsinki', 'espoo', 'vantaa')
PAGE_SIZE = 1800
BOUND_PADDING_M = 50


def layer_metadata(slug):
    return 'https://avoindata.suomi.fi/data/fi/dataset/' + slug


def wfs(**parameters):
    return URL + '?' + urlencode({'service': 'WFS', 'version': '2.0.0', **parameters})


def describe_scopes(cities):
    bounds_by_city = {}
    for city in cities:
        data, _ = backbone(city)
        bounds = [project_geometry(row['geometry']).bounds for row in data if row['spatial_resolution'] == 'h3_r8']
        bounds_by_city[city['slug']] = [
            math.floor(min(b[0] for b in bounds)) - BOUND_PADDING_M,
            math.floor(min(b[1] for b in bounds)) - BOUND_PADDING_M,
            math.ceil(max(b[2] for b in bounds)) + BOUND_PADDING_M,
            math.ceil(max(b[3] for b in bounds)) + BOUND_PADDING_M,
        ]
    by_scope = {name: {'cities': [name], 'bbox': bbox} for name, bbox in bounds_by_city.items() if name not in CAPITAL}
    capital = [bounds_by_city[name] for name in CAPITAL]
    by_scope['capital'] = {'cities': list(CAPITAL),
                           'bbox': [min(b[0] for b in capital), min(b[1] for b in capital),
                                    max(b[2] for b in capital), max(b[3] for b in capital)]}
    return by_scope


def feature_url(layer_key, bounds, start):
    layer, threshold, _ = LAYERS[layer_key]
    xmin, ymin, xmax, ymax = bounds
    subthreshold = ["'40-45 dB'", "'45-50 dB'"]
    if threshold == 55:
        subthreshold.append("'50-55 dB'")
    cql = f"BBOX(geom,{xmin},{ymin},{xmax},{ymax},'EPSG:3067') AND melu_db NOT IN ({','.join(subthreshold)})"
    return wfs(request='GetFeature', typeNames=layer, outputFormat='application/json',
               srsName=CRS_URN, count=PAGE_SIZE, startIndex=start, sortBy='id',
               propertyName='geom,melu_db,id', CQL_FILTER=cql)


def feature_page(data):
    if data.get('type') != 'FeatureCollection' or type(data.get('numberMatched')) is not int:
        raise ValueError('WFS lacks an exact matched count')
    rows = data['features']
    crs = data.get('crs')
    if (data['numberReturned'] != len(rows) or data['totalFeatures'] != data['numberMatched']
            or ((rows or crs) and crs.get('properties', {}).get('name') != CRS_URN)):
        raise ValueError('Invalid WFS EPSG:3067 or pagination metadata')
    return rows, data['numberMatched']


def source_band(value, threshold):
    band = BANDS.get(value)
    if band is None or band < threshold:
        raise ValueError(f'Unexpected or subthreshold noise band: {value!r}')
    return band


def source_identity(row, layer):
    identity = row['properties']['id']
    if type(identity) is not int or identity < 1 or row['id'] != f'{layer.split(":")[-1]}.{identity}':
        raise ValueError(f'Unexpected stable WFS noise ID: {row["id"]}')
    return identity


def fetch_layer(cache, key, scope, offline):
    total, prior_id, pins = None, 0, []
    layer, threshold, _ = LAYERS[key]
    for start in range(0, 150_000, PAGE_SIZE):
        if not offline:
            time.sleep(.15)
        body, receipt = cached_request(feature_url(key, scope['bbox'], start), cache, offline=offline)
        page, matched = feature_page(json.loads(body))
        if total is not None and matched != total:
            raise ValueError(f'WFS numberMatched changed while paging {key}')
        if len(page) != min(matched - start, PAGE_SIZE):
            raise ValueError(f'Missing stable sorted WFS page for {key}: {start}')
        total = matched
        for row in page:
            identity = source_identity(row, layer)
            if identity <= prior_id:
                raise ValueError(f'WFS noise IDs are repeated or out of order: {row["id"]}')
            prior_id = identity
            source_band(row['properties']['melu_db'], threshold)
        pins.append(receipt)
        if start + len(page) == total:
            return {'feature_count': total, 'pages': pins, 'type_name': layer, 'threshold_db': threshold}
    raise ValueError(f'Source paging exceeds the reviewed per-layer limit: {key}')


def acquisition(cache=CACHE, offline=False):
    caps, cap_pin = cached_request(wfs(request='GetCapabilities'), cache, offline=offline)
    listed = set(capability_layers(caps))
    if not {layer[0] for layer in LAYERS.values()} <= listed:
        raise ValueError('A reviewed 2022 national-method layer vanished from the WFS catalogue')
    metadata = {}
    for key, (_, _, slug) in LAYERS.items():
        _, metadata[key] = cached_request(layer_metadata(slug), cache, offline=offline)
    _, licence = cached_request(AGENCY_META, cache, offline=offline)
    scopes = describe_scopes(selected_cities(['all']))
    work = [(scope, key) for scope in sorted(scopes) for key in LAYERS]

    def fetch(item):
        scope, key = item
        result = fetch_layer(cache, key, scopes[scope], offline)
        print(f'{scope} {key}: {result["feature_count"]} polygons in {len(result["pages"])} authenticated-by-hash pages', flush=True)
        return scope, key, result

    for info in scopes.values():
        info['layers'] = {}
    with ThreadPoolExecutor(max_workers=3) as pool:
        for scope, key, result in pool.map(fetch, work):
            scopes[scope]['layers'][key] = result
    value = {'schema_version': 1, 'catalogue': cap_pin, 'metadata': metadata, 'licence': licence,
             'requested_crs': CRS_URN, 'padding_m': BOUND_PADDING_M, 'scopes': scopes}
    path = cache / 'acquisition.json'
    if path.exists() and read(path) != value:
        raise ValueError('Existing national noise acquisition differs')
    if not path.exists():
        write(path, value)
    return path


def retained_page(pin, cache):
    return feature_page(json.loads(read_retained(pin, cache)))[0]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--offline', action='store_true')
    parser.add_argument('--cache-dir', type=Path, default=CACHE)
    args = parser.parse_args()
    print(acquisition(args.cache_dir, args.offline), flush=True)


if __name__ == '__main__':
    main()
