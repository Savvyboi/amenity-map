"""Independent environmental source supplement; never updates shared pointers."""
from __future__ import annotations

import argparse
import hashlib
import math
import logging
from pathlib import Path
import re
import sqlite3
import zipfile

import h3
import numpy as np
import shapefile
from pyproj import CRS
from shapely import STRtree, clip_by_rect, from_wkb, make_valid
from shapely.geometry import shape, box
from shapely.ops import unary_union, transform
from shapely.errors import GEOSException

from pipeline.livability_grid import selected_cities
from pipeline.osm_geo import PROJECT
from pipeline.livability_core.sources import ROOT, CACHE, read, write, sha, checked, fetch
from pipeline.livability_core.__main__ import backbone, entry

HERE = CACHE / 'environment'
OUT = ROOT / 'public/data/livability-core/environment'
URLS = {'noise': 'https://wwwd3.ymparisto.fi/d3/gis_data/spesific/EuMeluselvitykset2022.zip',
        'corine': 'https://wwwd3.ymparisto.fi/d3/Static_rs/spesific/clc2024eu25ha.zip'}
FIELDS = ['corine_forest_pct', 'corine_artificial_pct', 'corine_water_pct', 'corine_nature_pct', 'noise_contour_overlap_pct', 'noise_point_band_lower_db']
LIMITS = [
 'CORINE 2024 vector source has a 25 ha minimum mapping unit and 100 m minimum width. H3 aggregation does not improve its source resolution; this is land-cover context, not canopy, NDVI or address precision.',
 'CORINE percentages require at least 99.5% classified fragment area. Missing source coverage remains null. Nature includes forest/seminatural areas, wetlands and urban green class 141; it does not establish public access.',
 'Noise is the 2022 EU strategic modelled Lden source, not a measured daytime-only decibel surface. Lden includes evening/night penalties. Original contour category boundaries are retained.',
 'Noise contour overlap is the union of reported >=55 dB Lden road, rail and aviation polygons, without adding decibels or double-counting overlapping sources. A positive fraction establishes mapped exposure only in that part of a fragment.',
 'No intersecting noise contour means unknown, not 0 dB, quiet or complete surveyed coverage. Point-band lower bound is only populated inside a reported contour. Different sources are not energetically combined.',
 'No resident counts are allocated to H3 and no environmental/safety composite is generated. Calibration uses 2nd–98th percentiles per resolution across selected cities for CORINE nature/forest/artificial context only.',
]


def partition(geometry, span=5000):
    """Recursive clipping avoids repeated comparisons against national multipart rings."""
    if geometry.is_empty or geometry.area <= 0:
        return
    if not geometry.is_valid:
        geometry = make_valid(geometry)
    a, b, c, d = geometry.bounds
    if max(c-a, d-b) <= span:
        geom = make_valid(geometry)
        if geom.area > 0:
            yield geom
        return
    if c-a >= d-b:
        split = (a+c)/2
        bounds = ((a-1, b-1, split, d+1), (split, b-1, c+1, d+1))
    else:
        split = (b+d)/2
        bounds = ((a-1, b-1, c+1, split), (a-1, split, c+1, d+1))
    parts = []
    for extent in bounds:
        try:
            parts.append(clip_by_rect(geometry, *extent))
        except GEOSException:
            # GEOS rectangle clipping can fail on valid rings with coincident
            # vertices. Robust overlay preserves the geometry in that case.
            parts.append(geometry.intersection(box(*extent)))
    for part in parts:
        yield from partition(part, span)


def noise_band(category):
    bands = {'Lden5559': 55, 'Lden6064': 60, 'Lden6569': 65, 'Lden7074': 70, 'LdenGreaterThan75': 75}
    if category not in bands:
        raise ValueError('Unknown noise category: ' + category)
    return bands[category]


def acquire():
    receipts = {key: fetch(url)[1] for key, url in URLS.items()}
    # Retain primary metadata and license pages alongside source archives.
    for url in ('https://www.syke.fi/en/environmental-data/downloadable-spatial-datasets',
                'https://www.syke.fi/en/environmental-data/use-license-and-responsibilities',
                'https://metatieto.ymparisto.fi/geonetwork/srv/api/records/%7B65682849-C05E-4E7C-9C1C-1C94378BB166%7D'):
        fetch(url)
    write(HERE / 'acquisition.json', receipts)


def build_index():
    receipts = read(HERE / 'acquisition.json')
    fingerprint = hashlib.sha256((sha(Path(__file__)) + str(sorted((k, v['sha256']) for k, v in receipts.items()))).encode()).hexdigest()[:16]
    path = HERE / ('index-' + fingerprint + '.sqlite')
    receipt_path = path.with_suffix('.receipt.json')
    if receipt_path.exists():
        checked(path, read(receipt_path))
        return path, receipts
    if path.exists():
        raise ValueError('Incomplete source index exists; retain for diagnosis')
    db = sqlite3.connect(path)
    db.executescript('CREATE TABLE polygons(id INTEGER PRIMARY KEY,kind TEXT,class INTEGER,geometry BLOB); CREATE VIRTUAL TABLE spatial USING rtree(id,minx,maxx,miny,maxy);')
    count = 0
    quality = {'invalid_source_geometries_repaired': 0, 'shapefile_ring_warnings': []}
    class RingWarnings(logging.Handler):
        def emit(self, record):
            quality['shapefile_ring_warnings'].append(record.getMessage())
    warning_handler = RingWarnings()
    shapefile.logger.addHandler(warning_handler)
    for key, receipt in receipts.items():
        archive_path = checked(ROOT / receipt['cache_file'], receipt)
        directory = HERE / ('extracted-' + receipt['sha256'][:16])
        directory.mkdir(parents=True, exist_ok=True)
        with zipfile.ZipFile(archive_path) as archive:
            stems = [n[:-4] for n in archive.namelist() if n.endswith('.shp') and (key == 'corine' or n.endswith('lden2022.shp'))]
            for stem in stems:
                base = directory / Path(stem).name
                for ext in ('.shp', '.shx', '.dbf', '.prj', '.cpg'):
                    dest = base.with_suffix(ext)
                    data = archive.read(stem + ext)
                    if not dest.exists() or dest.read_bytes() != data:
                        dest.write_bytes(data)
                crs = CRS.from_wkt(base.with_suffix('.prj').read_text())
                if not crs.equals(CRS.from_epsg(3067), ignore_axis_order=True):
                    raise ValueError('Expected source EPSG:3067')
                encoding = base.with_suffix('.cpg').read_text().strip()
                encoding = 'utf-8' if encoding in ('65001', 'UTF-8') else encoding
                with shapefile.Reader(str(base), encoding=encoding) as reader:
                    print(f'Indexing {Path(stem).name}: {len(reader)} source polygons', flush=True)
                    for item in reader.iterShapeRecords():
                        record = item.record.as_dict()
                        classification = int(record['level3']) if key == 'corine' else noise_band(record['category'])
                        geom = shape(item.shape.__geo_interface__)
                        if not geom.is_valid:
                            quality['invalid_source_geometries_repaired'] += 1
                            geom = make_valid(geom)
                        for piece in partition(geom):
                            cursor = db.execute('INSERT INTO polygons(kind,class,geometry) VALUES(?,?,?)', (key, classification, piece.wkb))
                            a,b,c,d = piece.bounds
                            db.execute('INSERT INTO spatial VALUES(?,?,?,?,?)', (cursor.lastrowid,a,c,b,d))
                            count += 1
                        if count % 1000 == 0:
                            db.commit()
                db.commit()
    db.close()
    shapefile.logger.removeHandler(warning_handler)
    write(receipt_path, {'sha256': sha(path), 'bytes': path.stat().st_size, 'polygon_pieces': count, 'source_receipts': receipts, 'source_quality': quality})
    return path, receipts


def coverage(polygon, geoms, classes, tree):
    hits = tree.query(polygon, predicate='intersects')
    areas = {}
    for i in hits:
        i = int(i)
        areas[classes[i]] = areas.get(classes[i], 0) + geoms[i].intersection(polygon).area
    covered = sum(areas.values()) / polygon.area
    if covered < .995 or covered > 1.005:
        return covered * 100, dict.fromkeys(FIELDS[:4])
    percent = lambda predicate: min(100, sum(area for code, area in areas.items() if predicate(code)) / polygon.area * 100)
    return min(100, covered * 100), {
        'corine_forest_pct': percent(lambda code: code in (311,312,313)),
        'corine_artificial_pct': percent(lambda code: code // 100 == 1),
        'corine_water_pct': percent(lambda code: code // 100 == 5),
        'corine_nature_pct': percent(lambda code: code // 100 in (3,4) or code == 141)}


def noise_values(polygon, point, geoms, bands, tree):
    hits = tree.query(polygon, predicate='intersects')
    intersections = [geoms[int(i)].intersection(polygon) for i in hits]
    overlap = unary_union(intersections).area if intersections else 0
    point_bands = [bands[int(i)] for i in tree.query(point, predicate='intersects')]
    return {'noise_contour_overlap_pct': min(100, overlap / polygon.area * 100) if overlap > .0001 else None,
            'noise_point_band_lower_db': max(point_bands) if point_bands else None}


def build(cities):
    index, receipts = build_index()
    release_id = 'environment-' + hashlib.sha256((sha(Path(__file__)) + sha(index) + str([c['slug'] for c in cities])).encode()).hexdigest()[:20]
    root = OUT / 'releases' / release_id
    if (root / 'manifest.json').exists():
        validate(root / 'manifest.json')
        return root / 'manifest.json'
    root.mkdir(parents=True, exist_ok=False)
    db = sqlite3.connect(f'file:{index.as_posix()}?mode=ro', uri=True)
    artifacts, metadata, all_rows = [], [], []
    for city in cities:
        features, spatial = backbone(city)
        geoms = [transform(PROJECT.transform, shape(f['geometry'])) for f in features]
        a,b,c,d = unary_union(geoms).bounds
        rows = db.execute('SELECT kind,class,geometry FROM polygons p JOIN spatial s ON s.id=p.id WHERE s.minx<=? AND s.maxx>=? AND s.miny<=? AND s.maxy>=?',(c,a,d,b)).fetchall()
        layers = {}
        for key in ('corine','noise'):
            selected = [(classification,from_wkb(wkb)) for kind,classification,wkb in rows if kind == key]
            layers[key] = ([g for _,g in selected], [classification for classification,_ in selected], STRtree([g for _,g in selected]))
        data = []
        for feature, polygon in zip(features, geoms):
            fraction, raw = coverage(polygon, *layers['corine'])
            raw.update(noise_values(polygon, polygon.representative_point(), *layers['noise']))
            row = {'id': feature['id'], 'municipality_code': city['kunta'], 'spatial_resolution': feature['spatial_resolution'],
                   'corine_coverage_pct': round(fraction,4), 'raw': {key:round(value,4) if value is not None else None for key,value in raw.items()}}
            data.append(row)
        all_rows.append((city, data, spatial))
        print(f"Computed environment {city['slug']}: {len(data)} H3 fragments", flush=True)
    db.close()
    calibration = {}
    for resolution in ('h3_r8','h3_r9'):
        calibration[resolution] = {}
        for key in FIELDS[:4]:
            vals = [r['raw'][key] for _,rows,_ in all_rows for r in rows if r['spatial_resolution']==resolution and r['raw'][key] is not None]
            calibration[resolution][key] = [float(v) for v in np.quantile(vals,[.02,.98],method='linear')] if vals else [None,None]
    for city,data,spatial in all_rows:
        for resolution in ('h3_r8','h3_r9'):
            selected = [r for r in data if r['spatial_resolution']==resolution]
            for part,start in enumerate(range(0,len(selected),14000)):
                path = root / f"{city['slug']}_{resolution}_{part}.json"
                write(path, {'schema_version':1,'contract':'livability-environment-v1','features':selected[start:start+14000]})
                artifacts.append(entry(path,root,municipality_codes=[city['kunta']],city=city['slug'],spatial_resolution=resolution,feature_count=len(selected[start:start+14000])))
        path = root / (city['slug']+'_meta.json')
        write(path,{'city':city['slug'],'backbone':spatial,'coverage':{key:{'valid':sum(r['raw'][key] is not None for r in data),'total':len(data)} for key in FIELDS},'limitations':LIMITS})
        metadata.append(entry(path,root,city=city['slug'],municipality_codes=[city['kunta']]))
    write(root / 'manifest.json',{'schema_version':1,'contract':'livability-environment-v1','release_id':release_id,'publication_state':'development','sources':receipts,
                                 'source_quality':read(index.with_suffix('.receipt.json'))['source_quality'],
                                 'processing_crs':'EPSG:3067','source_resolution':{'corine':'2024; vector 25 ha minimum mapping unit, 100 m minimum width','noise':'EU strategic modelled 2022 Lden contours >=55 dB; not daytime-only'},
                                 'fields':FIELDS,'calibration':{'quantiles':[.02,.98],'method':'linear; per resolution; selected cities; descriptive context only','cities':[c['slug'] for c in cities],'bounds':calibration},
                                 'artifacts':artifacts,'cities':metadata,'limitations':LIMITS,'attribution':[{'name':'Finnish Environment Institute (Syke): CORINE Land Cover 2024; Environmental noise maps 2022','license':'CC BY 4.0','url':'https://www.syke.fi/en/environmental-data/downloadable-spatial-datasets'},{'name':'CORINE: © Copernicus Programme, European Union funding','license':'CC BY 4.0','url':'https://metatieto.ymparisto.fi/geonetwork/srv/api/records/%7B65682849-C05E-4E7C-9C1C-1C94378BB166%7D'}]})
    validate(root/'manifest.json')
    return root/'manifest.json'


def validate(path):
    path=Path(path)
    manifest=read(path)
    seen=set()
    for item in manifest['cities']:
        read(checked(path.parent/item['url'],item))
    for item in manifest['artifacts']:
        if item['bytes']>5_000_000 or Path(item['url']).name!=item['url']:
            raise ValueError('Invalid environmental shard budget/path')
        data=read(checked(path.parent/item['url'],item))
        if len(data['features'])!=item['feature_count']:
            raise ValueError('Environmental count mismatch')
        for row in data['features']:
            code,cell=row['id'].split(':')
            if row['id'] in seen or code not in item['municipality_codes'] or not h3.is_valid_cell(cell) or h3.get_resolution(cell)!=int(item['spatial_resolution'][-1]):
                raise ValueError('Invalid environmental H3 identity')
            seen.add(row['id'])
            for key,value in row['raw'].items():
                if value is not None and (not math.isfinite(value) or value<0 or (key.endswith('_pct') and value>100)):
                    raise ValueError('Invalid environmental measurement')
    result={'release_id':manifest['release_id'],'cities':len(manifest['cities']),'features':len(seen),'shards':len(manifest['artifacts']),'bytes':sum(a['bytes'] for a in manifest['artifacts']),'max_shard_bytes':max(a['bytes'] for a in manifest['artifacts'])}
    print(result,flush=True)
    return result


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command',choices=['fetch','build','validate'])
    parser.add_argument('--cities',nargs='+',default=['turku'])
    parser.add_argument('--manifest',type=Path)
    args=parser.parse_args()
    if args.command=='fetch':
        acquire()
    elif args.command=='build':
        print(build(selected_cities(args.cities)),flush=True)
    else:
        if not args.manifest:
            parser.error('validate requires --manifest')
        validate(args.manifest)


if __name__=='__main__':
    main()
