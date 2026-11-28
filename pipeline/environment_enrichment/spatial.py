"""Indicators on original vector contours and native 10 m raster grids."""
from __future__ import annotations

from collections import defaultdict
import io
import json
import math
import zipfile

import numpy as np
from PIL import Image
import shapefile
from pyproj import CRS
from shapely import STRtree, box, intersects_xy, make_valid, union_all
from shapely.geometry import shape

from pipeline.livability_core.environment.__main__ import partition
from pipeline.livability_core.sources import CACHE as CORE_CACHE, ROOT, checked, read
from .sources import S2_DATES, features, retained, vegetation_header

NIGHT_LAYERS = {
    'kaupkadutlyo2022': 'urban_road',
    'kaupraidelyo2022': 'urban_rail',
    'lentolyo2022': 'aviation',
    'maantielyo2022': 'major_road',
    'rautatielyo2022': 'major_rail',
}
NIGHT_BANDS = {
    'Lnight5054': 50, 'Lnight5559': 55, 'Lnight6064': 60,
    'Lnight6569': 65, 'LnightGreaterThan70': 70,
}


def polygons(geometry):
    if not geometry.is_valid:
        geometry = make_valid(geometry)
    return tuple(partition(geometry))


class Noise:
    def __init__(self, rows):
        self.bands, self.sources, geometries = zip(*rows, strict=True)
        self.tree = STRtree(geometries)

    def observation(self, polygon, point):
        hits = self.tree.query(polygon, predicate='intersects')
        affected = []
        sources = set()
        for i in hits:
            fragment = polygon.intersection(self.tree.geometries[i])
            if fragment.area > 0:
                affected.append(fragment)
                sources.add(self.sources[i])
        percentage = min(100., 100. * union_all(affected).area / polygon.area) if affected else None
        band = max((self.bands[i] for i in self.tree.query(point, predicate='intersects')), default=None)
        return round(percentage, 4) if percentage is not None else None, band, sorted(sources)


def european_night(bounds=None):
    receipt = read(CORE_CACHE / 'environment/acquisition.json')['noise']
    noiserows = []
    source_counts = {}
    with zipfile.ZipFile(checked(ROOT / receipt['cache_file'], receipt)) as archive:
        for stem, source in NIGHT_LAYERS.items():
            crs = CRS.from_wkt(archive.read(f'{stem}.prj').decode('utf-8'))
            if not crs.equals(CRS.from_epsg(3067), ignore_axis_order=True):
                raise ValueError('Unexpected projected noise source')
            encoding = archive.read(f'{stem}.cpg').decode().strip()
            with shapefile.Reader(shp=archive.open(f'{stem}.shp'), shx=archive.open(f'{stem}.shx'),
                                  dbf=archive.open(f'{stem}.dbf'),
                                  encoding='utf-8' if encoding.upper() in ('65001', 'UTF-8') else encoding) as reader:
                source_counts[source] = len(reader)
                for item in reader.iterShapeRecords(fields=['category']):
                    geometry = shape(item.shape.__geo_interface__)
                    band = NIGHT_BANDS[item.record['category']]
                    for piece in polygons(geometry):
                        if bounds is None or bounds.intersects(piece):
                            noiserows.append((band, source, piece))
    return Noise(noiserows), receipt, source_counts


def national_noise(cache, acquisition):
    result = {}
    for layer, pages in acquisition['layers'].items():
        rows = []
        for pin in pages:
            for row in features(json.loads(retained(pin, cache))):
                band = row['properties']['db_lo']
                if band not in (50, 55, 60, 65, 70, 75, 80, 85):
                    raise ValueError(f'Unexpected national transport noise band: {band}')
                for piece in polygons(shape(row['geometry'])):
                    rows.append((band, layer, piece))
        result[layer] = Noise(rows)
    return result


def grid_observation(polygon, tile, arrays, span):
    x, y = tile
    ax, ay, bx, by = polygon.bounds
    xmin = max(0, math.floor((ax - x) / 10))
    xmax = min(span // 10, math.ceil((bx - x) / 10))
    ymin = max(0, math.floor((y + span - by) / 10))
    ymax = min(span // 10, math.ceil((y + span - ay) / 10))
    if xmin >= xmax or ymin >= ymax:
        return 0, 0, 0.0
    xs = x + (np.arange(xmin, xmax) + .5) * 10
    ys = y + span - (np.arange(ymin, ymax) + .5) * 10
    in_polygon = intersects_xy(polygon, xs[None, :], ys[:, None])
    samples = arrays[:, ymin:ymax, xmin:xmax][:, in_polygon]
    if np.any(samples > 200):
        raise ValueError('Vegetation raster contains undocumented DN above 200')
    counts = np.count_nonzero(samples, axis=0)
    valid = counts >= 3
    values = np.sum(samples[:, valid], axis=0) / counts[valid] / 100 - 1
    return samples.shape[1], int(np.count_nonzero(valid)), float(values.sum())


def vegetation(cache, acquisition, city, geometries):
    span = acquisition['span_m']
    totals = defaultdict(lambda: [0, 0, 0.])
    tree = STRtree(geometries)
    for key in acquisition['cities'][city]:
        x, y = map(int, key.split(','))
        raster = []
        for date in S2_DATES:
            body = retained(acquisition['tiles'][key][date], cache)
            with Image.open(io.BytesIO(body)) as image:
                vegetation_header(image, x, y, span)
                raster.append(np.asarray(image))
        arrays = np.stack(raster)
        for i in tree.query(box(x, y, x + span, y + span), predicate='intersects'):
            for j, value in enumerate(grid_observation(geometries[i], (x, y), arrays, span)):
                totals[int(i)][j] += value
    means = []
    for i in range(len(geometries)):
        total, valid, value = totals[i]
        mean = round(value / valid, 4) if valid and valid / total >= .8 else None
        means.append((mean, round(valid / total * 100, 4) if total else None, valid, total))
    return means
