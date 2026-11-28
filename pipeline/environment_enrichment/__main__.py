"""Build and validate source-pinned environmental H3 supplements offline."""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
import hashlib
import math
from pathlib import Path

from shapely import box

from pipeline.atlas_core import json_bytes
from pipeline.livability_core.sources import ROOT, checked, read, retained_sources, sha, write
from pipeline.livability_grid import selected_cities
from .nature import TARGETS, is_retained_public_nature_source, nature_distances
from .sources import CACHE, HEL_META, LIPAS_META, S2, S2_DATES, enriched_cities, project_geometry
from .spatial import european_night, national_noise, vegetation

CORE = ROOT / 'public/data/livability-core/releases/core-55c06ba75ee58025e355/manifest.json'
OUT = ROOT / 'public/data/environment-enrichment/releases'
CONTRACT = 'environment-enrichment-v1'
SCOPE = ('helsinki', 'espoo', 'tampere', 'vantaa', 'oulu', 'turku')
EU_NIGHT_META = 'https://www.syke.fi/en/environmental-data/downloadable-spatial-datasets#environmental-noise-maps'
SOURCES = {
    'syke_eu_night_2022': {'id': 'syke_eu_night_2022', 'name': 'Finnish Environment Institute (Syke) — EU environmental noise, 2022',
                            'url': EU_NIGHT_META, 'license': 'CC BY 4.0', 'vintage': '2022'},
    'helsinki_national_noise_2022': {'id': 'helsinki_national_noise_2022', 'name': 'City of Helsinki — National environmental noise study, 2022',
                                     'url': HEL_META, 'license': 'CC BY 4.0', 'vintage': '2022'},
    'syke_s2ind_summer_2026': {'id': 'syke_s2ind_summer_2026', 'name': 'Original data from ESA Copernicus Sentinel Program, processing by Syke and FMI',
                               'url': S2, 'license': 'CC BY 4.0', 'vintage': 'July–August 2026'},
    'lipas_osm_nature': {'id': 'lipas_osm_nature', 'name': 'University of Jyväskylä LIPAS database and © OpenStreetMap contributors',
                         'url': LIPAS_META, 'secondary_url': 'https://www.openstreetmap.org/copyright',
                         'license': 'LIPAS CC BY 4.0; OpenStreetMap ODbL 1.0', 'vintage': 'November 2026'},
}
NOISE = {
    'eu_lnight': ('EU strategic night noise', 'EU-yömelu', 'EU-nattbuller', 'syke_eu_night_2022',
                  'EU Lnight ≥50 dB at 4 m; union of source contours, without adding decibels'),
    'national_day_transport': ('Helsinki daytime transport noise', 'Helsingin liikenteen päiväajan melu', 'Trafikbuller dagtid i Helsingfors',
                               'helsinki_national_noise_2022', 'National LAeq,7–22 ≥55 dB at 2 m; combined transport model'),
    'national_night_transport': ('Helsinki nighttime transport noise', 'Helsingin liikenteen yöajan melu', 'Trafikbuller nattetid i Helsingfors',
                                 'helsinki_national_noise_2022', 'National LAeq,22–7 ≥50 dB at 2 m; combined transport model'),
}


def metric(identity, names, description, unit, measurement_type, source, minimum, maximum):
    return {'id': identity, 'name': names[0], 'labels': dict(zip(('en', 'fi', 'sv'), names, strict=True)),
            'description': description, 'unit': unit, 'measurement_type': measurement_type,
            'source_id': source, 'source_vintage': SOURCES[source]['vintage'], 'minimum': minimum, 'maximum': maximum}


def definitions():
    result = []
    for key, (en, fi, sv, source, label) in NOISE.items():
        result.extend([
            metric(f'{key}_contour_overlap_pct', (en + ' contour coverage', fi + ': melualueen osuus', sv + ': andel bullerzon'),
                   label + '. Percent of the fragment inside published contours; outside is unknown.', '%', 'derived', source, 0, 100),
            metric(f'{key}_point_band_lower_db', (en + ' point band lower bound', fi + ': luokan alaraja', sv + ': bandets nedre gräns'),
                   label + '. Highest contour lower band at the fragment representative point; outside is unknown.', 'dB', 'derived', source, 50, 90),
        ])
    return result + [
        metric('summer_ndvi_mosaic_mean', ('Mean July–August mosaic NDVI', 'Heinä–elokuun mosaiikkien keskimääräinen NDVI', 'Medel-NDVI i mosaikerna för juli–augusti'),
               'Mean of four 10 m maximum-NDVI composites with at least three valid composites per pixel and 80% valid pixel centres. Footprints may include water.',
               'NDVI', 'derived', 'syke_s2ind_summer_2026', -1, 1),
        metric('summer_ndvi_valid_pixel_pct', ('Summer NDVI valid pixel coverage', 'Kesän NDVI:n kelvollisten pikselien osuus', 'Andel giltiga sommar-NDVI-pixlar'),
               'Fraction of native 10 m pixel centres with at least three non-no-data summer composites.',
               '%', 'derived', 'syke_s2ind_summer_2026', 0, 100),
        metric('nature_observation_walk_min', ('Walk to a mapped public-sector nature tower', 'Kävely merkitylle julkiselle luontotornille', 'Gång till kartlagt kommunalt eller statligt naturtorn'),
               'Directed network estimate to municipal/state LIPAS nature towers. Inferred land-checked connector, 15 minute cutoff; opening and field access unverified.',
               'min', 'estimated', 'lipas_osm_nature', 0, 15),
        metric('public_bathing_shore_walk_min', ('Walk to a mapped public bathing beach', 'Kävely merkitylle yleiselle uimarannalle', 'Gång till kartlagd allmän badstrand'),
               'Directed network estimate to municipal/state LIPAS public bathing beaches. Inferred land-checked connector, 15 minute cutoff; season and field access unverified.',
               'min', 'estimated', 'lipas_osm_nature', 0, 15),
    ]


LIMITS = [
    'Standalone derived context. No composite, ranking, threshold compliance, resident exposure or local sound measurement.',
    'EU Lnight, national daytime LAeq, national nighttime LAeq and the previous Lden use different time windows, models and/or heights. They cannot be substituted for each other.',
    'A null contour result denotes unknown outside supplied contours or excluded scope. It is not zero dB, verified quiet, a coverage denominator or an estimate below the contour threshold.',
    'NDVI is computed on the native 10 m grid. Four half-month maximum-NDVI composites are averaged where covered, not all raw observations. It is neither canopy percentage nor a land-only mean.',
    'Public-sector LIPAS points represent selected public bathing beaches and nature towers only. They do not establish all shoreline, forest, protected-area or nature access. Point placement, opening hours and connectors require field acceptance.',
    'Nighttime illumination, built-up imagery and unsupplied daytime contours are withheld.',
]


def pin(path, **metadata):
    return {'url': path.name, 'sha256': sha(path), 'bytes': path.stat().st_size, **metadata}


def core_rows(path, city):
    for entry in read(path)['artifacts']:
        if entry['city'] == city:
            yield from read(checked(path.parent / entry['url'], entry))['features']


def summarize(city, rows, geometry, eu_night, city_noise, ndvi, nature):
    result = []
    for row, polygon, green, walk in zip(rows, geometry, ndvi, nature, strict=True):
        point = polygon.representative_point()
        raw = {'summer_ndvi_mosaic_mean': green[0], 'summer_ndvi_valid_pixel_pct': green[1], **walk}
        evidence = {'ndvi_valid_pixels': green[2], 'ndvi_total_pixels': green[3]}
        for label in NOISE:
            layer = eu_night if label == 'eu_lnight' else city_noise.get(label)
            overlap, band, sources = layer.observation(polygon, point) if layer else (None, None, [])
            raw[f'{label}_contour_overlap_pct'] = overlap
            raw[f'{label}_point_band_lower_db'] = band
            if label == 'eu_lnight' and sources:
                evidence['eu_lnight_contributing_sources'] = sources
        origin = row['evidence']['network_origin_node']
        evidence['nature_route_status'] = {
            key: 'connected' if value is not None else ('no_origin' if origin is None else 'no_connected_destination_within_15min')
            for key, value in walk.items()
        }
        result.append({'id': row['id'], 'municipality_code': city['kunta'],
                       'spatial_resolution': row['spatial_resolution'], 'raw': raw, 'evidence': evidence})
    return result


def write_immutable(path, data):
    payload = json_bytes(data)
    if path.exists():
        if path.read_bytes() != payload:
            raise ValueError(f'Immutable enrichment artifact has different content: {path}')
    else:
        write(path, data)


def build(cache=CACHE, out=OUT, core=CORE):
    noise_acquisition = read(cache / 'noise.json')
    vegetation_acquisition = read(cache / 'vegetation.json')
    core_manifest = read(core)
    if core_manifest['release_id'] != CORE.parent.name:
        raise ValueError('Environment enrichment requires pinned 20-city core geography')
    core_pin = pin(core, release_id=core_manifest['release_id'])
    config = read(ROOT / 'config/livability-core.json')
    walking = retained_sources(config)
    lipas = is_retained_public_nature_source()
    shapes, data = {}, {}
    for city in enriched_cities():
        slug = city['slug']
        data[slug] = list(core_rows(core, slug))
        shapes[slug] = [project_geometry(row['geometry']) for row in data[slug]]
    extent = box(min(g.bounds[0] for group in shapes.values() for g in group),
                 min(g.bounds[1] for group in shapes.values() for g in group),
                 max(g.bounds[2] for group in shapes.values() for g in group),
                 max(g.bounds[3] for group in shapes.values() for g in group))
    eu_night, eu_pin, noise_rows = european_night(extent)
    city_noise = national_noise(cache, noise_acquisition)
    source_refs = {
        'syke_eu_night_2022': eu_pin,
        'helsinki_national_noise_2022': noise_acquisition,
        'syke_s2ind_summer_2026': vegetation_acquisition,
        'lipas_osm_nature': {'graph': walking, 'lipas': {code: receipt for code, (_, receipt) in lipas.items()}},
    }
    method = hashlib.sha256(b''.join(p.read_bytes() for p in sorted(Path(__file__).parent.glob('*.py'))
                            if p.name in ('__main__.py', 'nature.py', 'sources.py', 'spatial.py'))).hexdigest()
    release_id = 'environment-enrichment-' + hashlib.sha256(json_bytes([method, core_pin, source_refs])).hexdigest()[:20]
    root = out / release_id
    manifest = root / 'manifest.json'
    if manifest.exists():
        validate(manifest, core)
        return manifest
    artifacts, coverage = [], {}
    for city in enriched_cities():
        slug = city['slug']
        ndvi = vegetation(cache, vegetation_acquisition, slug, shapes[slug])
        nature, routes = nature_distances(city, data[slug], shapes[slug], config, lipas)
        rows = summarize(city, data[slug], shapes[slug], eu_night, city_noise if slug == 'helsinki' else {}, ndvi, nature)
        coverage[slug] = {'feature_count': len(rows), 'valid_counts': dict(Counter(
            key for row in rows for key, value in row['raw'].items() if value is not None)),
            'missing_counts': dict(Counter(key for row in rows for key, value in row['raw'].items() if value is None)),
            'nature': routes, 'ndvi_dates': list(S2_DATES)}
        for resolution in ('h3_r8', 'h3_r9'):
            selected = [r for r in rows if r['spatial_resolution'] == resolution]
            for index in range(0, len(selected), 6000):
                subset = selected[index:index + 6000]
                path = root / f'{slug}-{resolution}-{index // 6000}.json'
                write_immutable(path, {'schema_version': 1, 'contract': CONTRACT, 'features': subset})
                artifacts.append(pin(path, city=slug, spatial_resolution=resolution,
                                     municipality_codes=[city['kunta']], feature_count=len(subset)))
        print(f'{slug}: {coverage[slug]}', flush=True)
    value = {'schema_version': 1, 'contract': CONTRACT, 'release_id': release_id, 'core_manifest': core_pin,
             'publication_state': 'development', 'method_sha256': method, 'processing_crs': 'EPSG:3067',
             'metric_definitions': definitions(), 'sources': {key: {**SOURCES[key], 'receipts': refs} for key, refs in source_refs.items()},
             'source_noise_feature_counts': noise_rows, 'coverage': coverage, 'limitations': LIMITS, 'artifacts': artifacts}
    write_immutable(manifest, value)
    validate(manifest, core)
    return manifest


def validate(path, core=CORE):
    manifest = read(path)
    if manifest['contract'] != CONTRACT or manifest['schema_version'] != 1 or manifest['release_id'] != path.parent.name:
        raise ValueError('Invalid environment release contract')
    if pin(core, release_id=read(core)['release_id']) != manifest['core_manifest']:
        raise ValueError('Environmental and core manifests differ')
    if manifest['metric_definitions'] != definitions() or set(manifest['sources']) != set(SOURCES):
        raise ValueError('Environmental metric definitions or explicit sources changed')
    by_id = {definition['id']: definition for definition in definitions()}
    expected = {city: {r['id']: r['spatial_resolution'] for r in core_rows(core, city)} for city in SCOPE}
    codes = {c['slug']: c['kunta'] for c in selected_cities(['all'])}
    seen = defaultdict(set)
    counts = defaultdict(Counter)
    for entry in manifest['artifacts']:
        slug = entry['city']
        code = codes[slug]
        if Path(entry['url']).name != entry['url'] or entry['bytes'] > 5_000_000 or entry['municipality_codes'] != [code]:
            raise ValueError('Environment shard path, size or municipality invalid')
        shard = read(checked(path.parent / entry['url'], entry))
        if shard['contract'] != CONTRACT or shard['schema_version'] != 1 or len(shard['features']) != entry['feature_count']:
            raise ValueError('Environment shard contract or feature count mismatch')
        for row in shard['features']:
            identity = row['id']
            raw, evidence = row['raw'], row['evidence']
            if (identity in seen[slug] or set(raw) != set(by_id) or row['municipality_code'] != code
                    or expected[slug].get(identity) != row['spatial_resolution']
                    or row['spatial_resolution'] != entry['spatial_resolution']):
                raise ValueError(f'Unexpected environmental H3 row: {identity}')
            seen[slug].add(identity)
            for key, value in raw.items():
                if value is None:
                    continue
                d = by_id[key]
                if (not isinstance(value, (float, int)) or isinstance(value, bool) or not math.isfinite(value)
                        or not d['minimum'] <= value <= d['maximum'] or key.startswith('national_') and slug != 'helsinki'):
                    raise ValueError(f'Invalid eligible environmental observation: {identity} {key}')
                counts[slug][key] += 1
            total, valid = evidence['ndvi_total_pixels'], evidence['ndvi_valid_pixels']
            if (not 0 <= valid <= total or raw['summer_ndvi_valid_pixel_pct'] != (round(valid / total * 100, 4) if total else None)
                    or (raw['summer_ndvi_mosaic_mean'] is not None) != bool(total and valid / total >= .8)):
                raise ValueError('NDVI pixel denominator or threshold changed')
            for key in TARGETS.values():
                status = evidence['nature_route_status'][key]
                if status not in ('connected', 'no_origin', 'no_connected_destination_within_15min') or (status == 'connected') != (raw[key] is not None):
                    raise ValueError('Nature route null semantics changed')
    for slug in SCOPE:
        reported = manifest['coverage'][slug]
        if (seen[slug] != set(expected[slug]) or dict(counts[slug]) != reported['valid_counts']
                or reported['feature_count'] != len(seen[slug])
                or reported['missing_counts'] != {k: len(seen[slug]) - counts[slug][k] for k in by_id if counts[slug][k] < len(seen[slug])}):
            raise ValueError(f'Environmental identity/coverage mismatch: {slug}')
    result = {**pin(path), 'release_id': manifest['release_id'], 'features': sum(map(len, seen.values())),
              'cities': len(seen), 'artifact_bytes': sum(entry['bytes'] for entry in manifest['artifacts'])}
    print(result, flush=True)
    return result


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
