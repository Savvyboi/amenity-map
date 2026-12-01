"""Build topology-preserving display outlines for the atlas election editions."""

import argparse
import json
from pathlib import Path
from urllib.parse import urlencode

from pyproj import Transformer
from shapely import coverage_is_valid, coverage_simplify, transform
from shapely.geometry import mapping, shape

from .boundaries import URL, positions
from .common import request_json


SIMPLIFICATION_METRES = 300
DECIMAL_PLACES = 4
EXPECTED_COUNTS = {2023: 309, 2025: 308}


def rounded_positions(value):
    if isinstance(value, (list, tuple)):
        return [rounded_positions(item) for item in value]
    return round(value, DECIMAL_PLACES)


def read_edition(year, cache):
    params = {'service': 'WFS', 'request': 'GetFeature', 'version': '2.0.0',
              'typeNames': f'tilastointialueet:kunta1000k_{year}', 'outputFormat': 'application/json',
              'srsName': 'urn:ogc:def:crs:OGC::CRS84', 'sortBy': 'kunta'}
    if cache:
        data = json.loads((cache / f'election-boundaries-{year}.json').read_text(encoding='utf-8'))
    else:
        data = request_json(f'{URL}?{urlencode(params)}')
    if not (data['type'] == 'FeatureCollection'
            and data['numberMatched'] == data['numberReturned'] == len(data['features']) == EXPECTED_COUNTS[year]):
        raise ValueError(f'Incomplete municipality boundaries for {year}')

    geometries, names = {}, {}
    for feature in data['features']:
        props, geometry = feature['properties'], feature['geometry']
        code = props['kunta']
        if not (isinstance(code, str) and len(code) == 3 and code.isdecimal()
                and props['vuosi'] == year and code not in geometries):
            raise ValueError(f'Invalid municipality identity for {year}: {code}')
        if geometry['type'] not in ('Polygon', 'MultiPolygon') or any(
            not (19 <= lon <= 32 and 59 <= lat <= 71) for lon, lat in positions(geometry['coordinates'])
        ):
            raise ValueError(f'Invalid municipality outline for {year}: {code}')
        geometries[code] = shape(geometry)
        names[code] = {'fi': props['nimi'], 'sv': props['namn'] or props['nimi'], 'en': props['name'] or props['nimi']}
    return geometries, names


def valid_coverage(geometries):
    return all(g.is_valid and not g.is_empty for g in geometries) and coverage_is_valid(geometries)


def display_edition(year, cache):
    geometries, names = read_edition(year, cache)
    to_metres = Transformer.from_crs(4326, 3067, always_xy=True).transform
    to_geojson = Transformer.from_crs(3067, 4326, always_xy=True).transform
    projected = transform(list(geometries.values()), to_metres, interleaved=False)
    if not valid_coverage(projected):
        raise ValueError(f'Source municipality outlines are not a valid coverage for {year}')
    simplified = transform(coverage_simplify(projected, SIMPLIFICATION_METRES), to_geojson, interleaved=False)
    result = {}
    for code, geometry in zip(geometries, simplified, strict=True):
        display = mapping(geometry)
        display['coordinates'] = rounded_positions(display['coordinates'])
        result[code] = {'type': 'Feature', 'properties': {'code': code, 'names': names[code]}, 'geometry': display}
    if not valid_coverage([shape(feature['geometry']) for feature in result.values()]):
        raise ValueError(f'Simplified municipality outlines are not a valid coverage for {year}')
    return result


def feature_collection(features):
    return {'type': 'FeatureCollection', 'features': [feature for _, feature in sorted(features.items())]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, default=Path('src/platform/election-boundaries.json'))
    parser.add_argument('--cache', type=Path, help='Read election-boundaries-<year>.json WFS downloads from this directory')
    args = parser.parse_args()
    base = display_edition(2025, args.cache)
    historical = display_edition(2023, args.cache)
    if not base.keys() <= historical.keys():
        raise ValueError('Historical patches cannot represent municipalities that were added later')
    changes = {code: geometry for code, geometry in historical.items() if base.get(code) != geometry}
    output = {'sourceUrl': URL, 'base': feature_collection(base), 'changes2023': feature_collection(changes)}
    args.output.write_text(json.dumps(output, separators=(',', ':')) + '\n', encoding='utf-8', newline='\n')
    print(f'Wrote {args.output} ({len(base)} base codes, {len(changes)} historical additions or overrides, '
          f'{args.output.stat().st_size:,} bytes)')


if __name__ == '__main__':
    main()
