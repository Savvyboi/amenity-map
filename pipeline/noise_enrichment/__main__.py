"""Overlay 2022 national-method road and railway noise without mixing decibel sources."""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
import hashlib
import math
import os
from pathlib import Path

from shapely import STRtree, make_valid, union_all
from shapely.geometry import box, shape

from pipeline.atlas_core import json_bytes, read_retained
from pipeline.environment_enrichment.__main__ import CORE, core_rows, pin, write_immutable
from pipeline.environment_enrichment.sources import project_geometry
from pipeline.livability_core.sources import ROOT, checked, read
from pipeline.livability_grid import selected_cities
from .sources import BANDS, CACHE, LAYERS, layer_metadata, retained_page, source_band, source_identity

OUT = ROOT / 'public/data/noise-enrichment/releases'
CONTRACT = 'noise-enrichment-v1'
LABELS = {
    'day_road': ('Daytime road traffic', 'Tieliikenne päivällä', 'Vägtrafik dagtid'),
    'day_rail': ('Daytime railway', 'Rautatieliikenne päivällä', 'Järnvägstrafik dagtid'),
    'night_road': ('Nighttime road traffic', 'Tieliikenne yöllä', 'Vägtrafik nattetid'),
    'night_rail': ('Nighttime railway', 'Rautatieliikenne yöllä', 'Järnvägstrafik nattetid'),
}
PAGE_ROWS = 6000
LIMITS = [
    'The Agency compiles modeled national equivalent levels. National LAeq uses Nordic methods at 2 m, daytime 07–22 and nighttime 22–07. It remains distinct from the EU Lden/Lnight model and Helsinki’s combined source layer.',
    'Road and railway contours are separate source classes. No averaging or energetic addition across bands or source types, and no walkability, prevalence, exposure, permit or legal-compliance inference.',
    'Percent is the union of positive-area intersecting published polygons at or above the display threshold. The source includes modelled corridors and cities; geographic acquisition coverage is not model coverage. Outside published contours is null, not quiet, measured zero, or a valid below-threshold indication.',
    'Point observations use a representative point inside the clipped fragment. A displayed lower bound of 75 dB denotes the top-censored source band “yli 75 dB” above 75 dB. Higher values are unknown.',
    'No uniform study model grid spacing is established. Contours are source geometries and cell outputs carry the unchanged H3 resolution. None of these data are normalized or used as a score.',
]


def field(key, suffix):
    return 'vayla_la_eq_' + key + '_' + suffix


def source_id(key):
    return 'vayla_2022_' + key


def definitions():
    metrics = []
    for key, (layer, threshold, _) in LAYERS.items():
        en, fi, sv = LABELS[key]
        period = '07–22' if key.startswith('day') else '22–07'
        base = {'measurement_type': 'derived', 'source_id': source_id(key), 'source_vintage': '2022',
                'source_layer': layer}
        metrics.append({**base, 'id': field(key, 'contour_pct'), 'name': en + ' noise contour share',
                        'labels': {'en': en + ' noise contour share', 'fi': fi + ': melualueen osuus', 'sv': sv + ': andel bullerzon'},
                        'description': f'Area inside published {period} LAeq {threshold} dB or higher contours. Nordic model at 2 m; source coverage outside contours is unknown.',
                        'unit': '%', 'minimum': 0, 'maximum': 100})
        metrics.append({**base, 'id': field(key, 'point_band_lower_db'), 'name': en + ' noise point band lower bound',
                        'labels': {'en': en + ' noise point band lower bound', 'fi': fi + ': meluluokan alaraja', 'sv': sv + ': bullerbandets nedre gräns'},
                        'description': f'Highest published {period} LAeq band at the fragment representative point. A 75 dB lower bound is the open-ended source class above 75 dB.',
                        'unit': 'dB', 'minimum': threshold, 'maximum': 75})
    return metrics


def polygon_parts(geometry):
    """Discard collapsed lines from make_valid without dropping polygon components."""
    if geometry.geom_type == 'Polygon':
        if geometry.area > 0:
            yield geometry
    elif geometry.geom_type in ('MultiPolygon', 'GeometryCollection'):
        for part in geometry.geoms:
            yield from polygon_parts(part)


class Contours:
    def __init__(self, polygons, bands):
        self.tree = STRtree(polygons)
        self.bands = bands

    def observe(self, polygon, point):
        touched = self.tree.query(polygon, predicate='intersects')
        if not len(touched):
            return None, None
        combined = union_all([polygon.intersection(self.tree.geometries[i]) for i in touched])
        area = combined.area
        percentage = float(f'{min(100., 100 * area / polygon.area):.6g}') if area > 0 else None
        band = max((self.bands[i] for i in self.tree.query(point, predicate='intersects')), default=None)
        return percentage, band


def load_layer(key, entry, directory, footprints, identities):
    layer, threshold, _ = LAYERS[key]
    if entry['threshold_db'] != threshold or entry['type_name'] != layer:
        raise ValueError('Noise acquisition descriptor differs from reviewed layer')
    seen = set()
    source_counts = Counter()
    quality = Counter()
    polygons, bands = [], []
    for pin_ in entry['pages']:
        for row in retained_page(pin_, directory):
            identity = source_identity(row, layer)
            if identity in seen:
                raise ValueError(f'Duplicate noise contour identity inside acquisition scope: {key}/{identity}')
            seen.add(identity)
            band = source_band(row['properties']['melu_db'], threshold)
            source_counts[row['properties']['melu_db']] += 1
            fingerprint = hashlib.sha256(json_bytes((band, row['geometry']))).digest()
            if identities.setdefault(identity, fingerprint) != fingerprint:
                raise ValueError(f'Same source contour changed across acquisition scopes: {key}/{identity}')
            if row['geometry'] is None:
                quality['missing_geometry'] += 1
                continue
            geometry = shape(row['geometry'])
            if geometry.geom_type not in ('Polygon', 'MultiPolygon'):
                raise ValueError(f'Unexpected source contour geometry: {row["id"]}')
            if not geometry.is_valid:
                quality['repaired_geometry'] += 1
                geometry = make_valid(geometry)
            pieces = list(polygon_parts(geometry))
            if not pieces:
                quality['no_polygon_after_repair'] += 1
            for piece in pieces:
                if any(extent.intersects(piece) for extent in footprints):
                    polygons.append(piece)
                    bands.append(band)
    if len(seen) != entry['feature_count']:
        raise ValueError(f'Retained source feature count differs from the WFS selection: {key}')
    return Contours(polygons, bands), {'features': len(seen), 'classes': dict(source_counts),
                                      'polygon_parts_in_city_extents': len(polygons), **dict(quality)}


def rows(core, scope, cities, directory, identities, exact_ids):
    data = {}
    for slug in scope['cities']:
        city = cities[slug]
        baseline = list(core_rows(core, slug))
        geometry = [project_geometry(row['geometry']) for row in baseline]
        citybox = box(min(g.bounds[0] for g in geometry), min(g.bounds[1] for g in geometry),
                      max(g.bounds[2] for g in geometry), max(g.bounds[3] for g in geometry))
        if not box(*scope['bbox']).covers(citybox):
            raise ValueError(f'Noise query rectangle misses an exact H3 geometry for {slug}')
        data[slug] = (city, baseline, geometry, citybox)
    quality = {}
    layers = {}
    footprints = [group[-1] for group in data.values()]
    for key, entry in scope['layers'].items():
        layers[key], quality[key] = load_layer(key, entry, directory, footprints, identities[key])
    for slug, (city, baseline, polygons, _) in data.items():
        observations = []
        counts = Counter()
        top_classes = Counter()
        for reference, polygon in zip(baseline, polygons, strict=True):
            identity = reference['id']
            if identity in exact_ids or reference['municipality_code'] != city['kunta']:
                raise ValueError('Invalid core routing or duplicate H3 identity')
            exact_ids.add(identity)
            point = polygon.representative_point()
            raw, over = {}, []
            for key in LAYERS:
                percent, band = layers[key].observe(polygon, point)
                raw[field(key, 'contour_pct')] = percent
                raw[field(key, 'point_band_lower_db')] = band
                if band == 75:
                    over.append(key)
                    top_classes[key] += 1
            counts.update(metric for metric, value in raw.items() if value is not None)
            evidence = {'vayla_point_above_75_db': over} if over else {}
            observations.append({'id': identity, 'municipality_code': city['kunta'],
                                 'spatial_resolution': reference['spatial_resolution'], 'raw': raw, 'evidence': evidence})
        yield slug, observations, quality, counts, top_classes


def core_reference(core, release_path):
    target = Path(core).resolve()
    relative = Path(os.path.relpath(target, release_path.resolve())).as_posix()
    return {**pin(target), 'url': relative, 'release_id': read(target)['release_id']}


def build(cache=CACHE, out=OUT, core=CORE):
    cache, out, core = map(Path, (cache, out, core))
    acquired = read(cache / 'acquisition.json')
    if acquired['schema_version'] != 1:
        raise ValueError('Unsupported noise source acquisition')
    for receipt in [acquired['catalogue'], acquired['licence'], *acquired['metadata'].values()]:
        read_retained(receipt, cache)
    method = hashlib.sha256(b''.join(p.read_bytes() for p in sorted(Path(__file__).parent.glob('*.py')))).hexdigest()
    input_pins = {'method_sha256': method, 'core_sha256': pin(core)['sha256'], 'acquisition_sha256': pin(cache / 'acquisition.json')['sha256']}
    release_id = 'noise-enrichment-' + hashlib.sha256(json_bytes(input_pins)).hexdigest()[:20]
    root = out / release_id
    manifest_path = root / 'manifest.json'
    if manifest_path.exists():
        validate(manifest_path, core=core)
        return manifest_path
    exact_ids = set()
    scopes = acquired['scopes']
    cities = {city['slug']: city for city in selected_cities(['all'])}
    listed = [city for scope in scopes.values() for city in scope['cities']]
    if set(listed) != set(cities) or len(listed) != len(cities):
        raise ValueError('Noise source scope is incomplete for all 20 target municipalities')
    artifacts, city_coverage, source_quality = [], {}, {}
    identities = defaultdict(dict)
    for name, scope in sorted(scopes.items()):
        for slug, observations, quality, counts, top in rows(core, scope, cities, cache, identities, exact_ids):
            source_quality[name] = quality
            city_coverage[slug] = {'query_scope': name, 'feature_count': len(observations),
                                   'metric_counts': dict(counts), 'above_75_db_counts': dict(top)}
            for resolution in ('h3_r8', 'h3_r9'):
                group = [r for r in observations if r['spatial_resolution'] == resolution]
                for offset in range(0, len(group), PAGE_ROWS):
                    batch = group[offset:offset + PAGE_ROWS]
                    path = root / f'{slug}-{resolution}-{offset // PAGE_ROWS}.json'
                    write_immutable(path, {'schema_version': 1, 'contract': CONTRACT, 'features': batch})
                    artifacts.append(pin(path, city=slug, spatial_resolution=resolution,
                                         municipality_codes=[cities[slug]['kunta']], feature_count=len(batch)))
            print(f'{slug}: {len(observations)} H3, {dict(counts)}', flush=True)
    if len(exact_ids) != 383_020:
        raise ValueError('Noise output does not preserve the exact 383,020 core H3 identities')
    sources = {}
    for key, (name, threshold, slug) in LAYERS.items():
        sid = source_id(key)
        sources[sid] = {'id': sid, 'name': f'Finnish Transport Infrastructure Agency — {LABELS[key][0]} noise 2022',
                        'url': layer_metadata(slug), 'license': 'CC BY 4.0', 'vintage': '2022',
                        'type_name': name, 'threshold_db': threshold, 'model_height_m': 2,
                        'temporal_period': '07:00–22:00' if key.startswith('day') else '22:00–07:00',
                        'unique_contour_count': len(identities[key]),
                        'receipts': {'metadata': acquired['metadata'][key], 'catalogue': acquired['catalogue'],
                                     'licence': acquired['licence'], 'scopes': {
                                         name: {'bbox': scope['bbox'], 'cities': scope['cities'], **scope['layers'][key]}
                                         for name, scope in scopes.items()}}}
    write_immutable(manifest_path, {
        'contract': CONTRACT, 'schema_version': 1, 'release_id': release_id, 'publication_state': 'development',
        'core_manifest': core_reference(core, root), 'input_pins': input_pins, 'processing_crs': 'EPSG:3067',
        'metric_definitions': definitions(), 'sources': sources, 'coverage': city_coverage,
        'source_quality': source_quality, 'limitations': LIMITS, 'artifacts': artifacts,
    })
    validate(manifest_path, core=core)
    return manifest_path


def validate(path, core=CORE):
    path, core = Path(path), Path(core)
    manifest = read(path)
    if (manifest['contract'] != CONTRACT or manifest['schema_version'] != 1
            or manifest['publication_state'] != 'development' or path.parent.name != manifest['release_id']
            or manifest['core_manifest'] != core_reference(core, path.parent)):
        raise ValueError('Noise release contract or baseline core pin mismatch')
    if manifest['metric_definitions'] != definitions() or set(manifest['sources']) != {source_id(key) for key in LAYERS}:
        raise ValueError('Noise metric definition/source provenance mismatch')
    result = {}
    for city in selected_cities(['all']):
        slug, code = city['slug'], city['kunta']
        expected = {r['id']: r['spatial_resolution'] for r in core_rows(core, slug)}
        seen, counts, censored = set(), Counter(), Counter()
        for shard in manifest['artifacts']:
            if shard['city'] != slug:
                continue
            if (Path(shard['url']).name != shard['url'] or shard['bytes'] > 5_000_000
                    or shard['municipality_codes'] != [code]):
                raise ValueError('Noise shard budget/path/municipality mismatch')
            decoded = read(checked(path.parent / shard['url'], shard))
            if (decoded['contract'] != CONTRACT or decoded['schema_version'] != 1
                    or shard['feature_count'] != len(decoded['features'])):
                raise ValueError('Noise shard feature count or contract mismatch')
            for row in decoded['features']:
                identity, values, evidence = row['id'], row['raw'], row['evidence']
                if (identity in seen or expected.get(identity) != row['spatial_resolution']
                        or row['spatial_resolution'] != shard['spatial_resolution'] or row['municipality_code'] != code
                        or len(values) != 2 * len(LAYERS)):
                    raise ValueError(f'Noise output must preserve exact core H3 identity: {identity}')
                seen.add(identity)
                top = []
                for key, (_, limit, _) in LAYERS.items():
                    pct, band = values[field(key, 'contour_pct')], values[field(key, 'point_band_lower_db')]
                    if pct is not None:
                        if type(pct) not in (int, float) or not math.isfinite(pct) or not 0 < pct <= 100:
                            raise ValueError('Contour overlap must be positive or null')
                    if band is not None:
                        if type(band) is not int or band not in BANDS.values() or band < limit or pct is None:
                            raise ValueError('Point band is outside the reviewed thresholded contour classes')
                    if band == 75:
                        top.append(key)
                        censored[key] += 1
                if evidence != ({'vayla_point_above_75_db': top} if top else {}):
                    raise ValueError('Open top class evidence mismatch')
                counts.update(key for key, value in values.items() if value is not None)
        report = manifest['coverage'][slug]
        if (seen != set(expected) or len(seen) != report['feature_count']
                or counts != report['metric_counts'] or censored != report['above_75_db_counts']):
            raise ValueError(f'Noise coverage mismatch: {slug}')
        result[slug] = len(seen)
    if set(manifest['coverage']) != set(result) or set(shard['city'] for shard in manifest['artifacts']) != set(result):
        raise ValueError('Noise supplement lists invalid cities')
    if sum(result.values()) != 383_020:
        raise ValueError('Noise supplement must cover exact national core H3 scope')
    receipt = {**pin(path), 'release_id': manifest['release_id'], 'features': sum(result.values()),
               'cities': len(result), 'shards': len(manifest['artifacts']),
               'artifact_bytes': sum(shard['bytes'] for shard in manifest['artifacts'])}
    print(receipt, flush=True)
    return receipt


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command', choices=('build', 'validate'))
    parser.add_argument('--manifest', type=Path)
    args = parser.parse_args()
    if args.command == 'build':
        print(build(), flush=True)
    elif args.manifest:
        validate(args.manifest)
    else:
        parser.error('validate requires --manifest')


if __name__ == '__main__':
    main()
