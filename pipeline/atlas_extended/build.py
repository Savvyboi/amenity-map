"""Offline immutable Atlas sidecar release. Does not write shared pointers."""
from __future__ import annotations

import csv
import gzip
import io
import json
from pathlib import Path

from pipeline.atlas_core import METRIC_SPECS, digest, exact_code, json_bytes, read_retained
from .acquire import PAAVO
from .analytics import distribution, percentiles, similar_areas, similarity_model
from .parse import cells, hierarchy
from .sources import CACHE, PX, retained

OUT = 'public/data/atlas-extended'
CONFIG = 'config/atlas-extended.v1.json'
BASE = 'public/data/atlas'


def load_baseline(root=BASE):
    root = Path(root)
    pointer = json.loads((root / 'current.json').read_bytes())
    path = (root / pointer['manifest_url']).resolve()
    if not path.is_relative_to(root.resolve()):
        raise ValueError('Baseline manifest escapes Atlas directory')
    manifest_content = path.read_bytes()
    manifest = json.loads(manifest_content)
    rows = []
    for artifact in manifest['artifacts']:
        target = (path.parent / artifact['url']).resolve()
        if not target.is_relative_to(path.parent):
            raise ValueError('Baseline artifact escapes release')
        content = target.read_bytes()
        if digest(content) != artifact['sha256'] or len(content) != artifact['bytes']:
            raise ValueError('Baseline artifact integrity failure')
        rows.extend(json.loads(content)['features'])
    binding = {'release_id': manifest['release_id'], 'manifest_sha256': digest(manifest_content),
               'manifest_url': pointer['manifest_url'], 'area_count': manifest['area_count'],
               'role': 'existing generalized 2026 display geometry; do not use for analysis'}
    return rows, binding


def source_metadata(acquired, name, cache):
    table = acquired['tables'][name]
    metas = {locale: retained(rec, cache) for locale, rec in table['metadata'].items()}
    return {locale: {v['code']: v for v in meta['variables']} for locale, meta in metas.items()}


def build(cache=CACHE, out=OUT, baseline=BASE, config=CONFIG):
    cache = Path(cache)
    acquired = json.loads((cache / 'acquisition.json').read_bytes())
    rules = json.loads(Path(config).read_bytes())
    if rules['measurement_year'] != 2024 or rules['boundary_year'] != 2026 or rules['similarity_min_shared_fraction'] != .5:
        raise ValueError('This reviewed adapter requires measurement 2024, boundaries 2026 and 50% similarity overlap')
    baseline_rows, binding = load_baseline(baseline)
    base = {row['pno']: row for row in baseline_rows}
    if len(base) != 3018:
        raise ValueError('Baseline postal identity set changed')
    geo = hierarchy(read_retained(acquired['hierarchy'], cache))
    municipalities = {row['code']: row for row in geo['municipalities']}
    current, series, units, source_notes = {}, {}, {}, {}
    national_current = {}
    for receipt in acquired['tables']['paavo']['responses']:
        dataset = retained(receipt, cache)
        category = dataset['dimension']['contentscode']['category']
        units.update(category['unit'])
        source_notes.update(category.get('note', {}))
        for coordinates, value, status in cells(dataset, paavo=True):
            pno, field, year = (coordinates[k] for k in ['postinumeroalue_4_20260101', 'contentscode', 'timeperiod_y'])
            if year == '2024':
                (national_current if pno == 'SSS' else current.setdefault(pno, {}))[field] = value
            if field in rules['summary_fields']:
                series.setdefault(pno, {}).setdefault(field, {})[year] = value
    if set(current) != set(base):
        raise ValueError('Paavo PxWeb and baseline geometry postal identity sets differ')
    aliases = {row[0]: row[1] for row in METRIC_SPECS}
    metric_id = lambda field: aliases.get(field, 'paavo_' + field.rstrip('_'))
    fields = list(current['00100'])
    metas = source_metadata(acquired, 'paavo', cache)
    labels = {locale: dict(zip(meta['contentscode']['values'], meta['contentscode']['valueTexts'])) for locale, meta in metas.items()}
    metrics = []
    for field in fields:
        unit = units[field]['base']
        baseline_spec = next((row for row in METRIC_SPECS if row[0] == field), None)
        if baseline_spec:
            unit = baseline_spec[-1]
        prefix = field[:2]
        category = {'he': 'demographics', 'ko': 'education', 'hr': 'income', 'te': 'households',
                    'tr': 'income', 'ra': 'housing', 'tp': 'employment', 'pt': 'employment'}[prefix]
        metrics.append({'id': metric_id(field), 'source_field': field, 'labels': {locale: names[field] for locale, names in labels.items()},
                        'category': category, 'unit': unit, 'format': 'integer' if units[field]['decimals'] == 0 else 'decimal_1',
                        'source_unit': units[field]['base'], 'source_decimals': units[field]['decimals'],
                        'direction': 'neutral', 'default_weight': 0, 'include_in_summary': field in rules['summary_fields'],
                        'measurement_type': 'measured', 'resolution': 'postal_code', 'statistical_year': 2024, 'boundary_year': 2026,
                        'years_available': list(range(2010, 2025)) if field in rules['summary_fields'] else [2024],
                        'source': {'name': 'Statistics Finland — Paavo 2026', 'url': PX + PAAVO,
                                   'license': 'CC BY 4.0', 'dataset_id': PAAVO},
                        'notes': source_notes.get(field, []), 'coverage_pct': 0, 'p05': None, 'p95': None})
    metrics.sort(key=lambda m: m['id'])
    summaries, details, groups = [], [], {}
    baseline_comparisons = 0
    for pno, values in sorted(current.items()):
        original = base[pno]
        code = exact_code(original['municipality_code'], 3, 'municipality')
        muni = municipalities[code]
        named = {'pno': pno, 'names': original['names'], 'municipality_code': code,
                 'subregion_code': muni['parent_code'], 'region_code': muni['region_code']}
        mapped = {metric_id(field): value for field, value in values.items()}
        for key, value in original['metrics'].items():
            if mapped[key] != value:
                raise ValueError(f'Paavo latest values differ from preserved baseline: {pno}/{key}')
            baseline_comparisons += 1
        summaries.append({**named, 'metrics': {key: value for key, value in mapped.items() if key in original['metrics']}, 'quality_index': None})
        detail = {**named, 'metrics': mapped, 'quality_index': None,
                  'timeseries': {metric_id(field): dict(sorted(history.items())) for field, history in series[pno].items()},
                  'percentiles': {}, 'similar_areas': []}
        details.append(detail)
        groups.setdefault(code, []).append(detail)
    for metric in metrics:
        stats = distribution(details, metric['id'])
        metric.update({'coverage_pct': stats['available'] / stats['total'] * 100, 'p05': stats['p05'], 'p95': stats['p95']})
        national = percentiles(details, metric['id'])
        subs = {}
        for sub in geo['subregions']:
            subrows = [row for row in details if row['subregion_code'] == sub['code']]
            subs.update(percentiles(subrows, metric['id']))
        for row in details:
            row['percentiles'][metric['id']] = {'national': national[row['pno']], 'subregion': subs[row['pno']]}
    model = similarity_model(details, [metric_id(field) for field in rules['similarity_fields']])
    neighbors = similar_areas(details, model)
    for row in details:
        row['similar_areas'] = neighbors[row['pno']]
    summary_ids = [m['id'] for m in metrics if m['include_in_summary']]
    for level, key in [('municipalities', 'municipality_code'), ('subregions', 'subregion_code'), ('regions', 'region_code')]:
        for node in geo[level]:
            rows = [row for row in summaries if row[key] == node['code']]
            node['area_count'] = len(rows)
            node['postal_distributions'] = {key: distribution(rows, key) for key in summary_ids}
    geo['aggregation_method'] = 'Unweighted distributions of published postal-area statistics; not official municipal totals or medians. Postal membership uses the largest surface-area municipality.'
    geo['national'] = {'code': 'FI', 'area_count': len(summaries), 'postal_distributions': {key: distribution(summaries, key) for key in summary_ids},
                       'official_paavo_values': {metric_id(key): value for key, value in national_current.items()}}
    codebook = {'schema_version': 1, 'metrics': metrics, 'quality_policy': rules['quality_policy']}
    summary = {'schema_version': 1, 'boundary_year': 2026, 'statistical_year': 2024, 'areas': summaries}
    report = {'area_count': len(summaries), 'municipality_count': len(geo['municipalities']), 'subregion_count': len(geo['subregions']),
              'region_count': len(geo['regions']), 'metric_count': len(metrics), 'history_metric_count': len(summary_ids),
              'history_years': list(range(2010, 2025)), 'baseline_value_comparisons': baseline_comparisons, 'baseline_differences': 0,
              'quality_indices_available': sum(row['quality_index'] is not None for row in details),
              'similarity_areas_with_five': sum(len(row['similar_areas']) == 5 for row in details),
              'current_null_cells': sum(value is None for row in details for value in row['metrics'].values()),
              'history_null_cells': sum(value is None for row in details for history in row['timeseries'].values() for value in history.values()),
              'scope': 'Paavo statistical expansion and baseline history, hierarchy and analytical sidecar; full environmental/services/planning scope remains open.'}
    boundary_policy = {
        'paavo': 'All historical values use postal classification postinumeroalue_4_20260101. Years are measurement years, not geometry years. Source vintages are never concatenated. Values in euros are nominal euros of each statistical year.',
        'postal_assignment': 'Official Paavo municipality uses largest surface area, not population or whole-postal containment. Postal distribution aggregates are not municipality population totals.',
        'missing': 'Source null/confidential is preserved; no suppressed subcategories are reconstructed by subtraction. Similarity median imputation affects distance only, not published measurements.',
        'national': 'Official SSS Paavo values remain separate from unweighted postal-area distributions; spatially unlocated residents/jobs limit postal coverage.',
        'native_joins': rules['native_join_policy'],
    }
    files = {'codebook.json': json_bytes(codebook), 'summary.json': json_bytes(summary), 'hierarchy.json': json_bytes(geo),
             'similarity-model.json': json_bytes(model), 'boundary-policy.json': json_bytes(boundary_policy), 'report.json': json_bytes(report),
             'sources.json': json_bytes(acquired)}
    for code, rows in groups.items():
        files[f'municipalities/{code}.json'] = json_bytes({'schema_version': 1, 'municipality_code': code, 'areas': rows})
    native = []
    for name, table in acquired['tables'].items():
        if name == 'paavo':
            continue
        for i, receipt in enumerate(table['responses']):
            filename = f'native/{name}-{i}.json'
            files[filename] = read_retained(receipt, cache)
            dataset = json.loads(files[filename])
            geography = next(key for key in dataset['id'] if key not in ('contentscode', 'timeperiod_y', 'timeperiod_q', 'talotyyppi_6_20131021', 'talotyyppi_5_20111209', 'rahoitus_2_20260101', 'huoneluku_5_20260101'))
            period = next(key for key in dataset['id'] if key in ('timeperiod_y', 'timeperiod_q'))
            category = dataset['dimension']['contentscode']['category']
            contents = category['index']
            counts = {key: {'available': 0, 'total': 0} for key in contents}
            for coordinates, value, _ in cells(dataset):
                count = counts[coordinates['contentscode']]
                count['total'] += 1
                count['available'] += value is not None
            localized = source_metadata(acquired, name, cache)
            native_metrics = []
            for key, count in counts.items():
                names = {locale: dict(zip(meta['contentscode']['values'], meta['contentscode']['valueTexts']))[key] for locale, meta in localized.items()}
                native_metrics.append({'source_field': key, 'labels': names, 'unit': category['unit'][key]['base'],
                                       'decimals': category['unit'][key]['decimals'], **count,
                                       'coverage_pct': count['available'] / count['total'] * 100,
                                       'direction': 'neutral', 'default_weight': 0})
            native.append({'source_id': name, 'path': table['path'], 'url': filename, 'join_policy': rules['native_join_policy'][name],
                           'classification_year': {'prices_postal': 2022, 'prices_municipal': 2015, 'rents': 2026, 'vital': 2026}[name],
                           'resolution': {'prices_postal': 'postal_code', 'prices_municipal': 'municipality', 'rents': 'source_defined_rental_market', 'vital': 'municipality'}[name],
                           'measurement_type': {'prices_postal': 'derived', 'prices_municipal': 'derived', 'rents': 'estimated', 'vital': 'measured'}[name],
                           'geography_dimension': geography, 'period_dimension': period,
                           'periods': list(dataset['dimension'][period]['category']['index']), 'metrics': native_metrics,
                           'source': {'name': 'Statistics Finland — StatFin', 'url': PX + table['path'], 'license': 'CC BY 4.0'},
                           'metadata': {locale: retained(rec, cache) for locale, rec in table['metadata'].items()}})
    # Downloadable CSVs are gzip encoded to keep static artifacts bounded.
    for name, histories in [('current', False), ('timeseries', True)]:
        stream = io.StringIO(newline='')
        writer = csv.writer(stream, lineterminator='\n')
        writer.writerow(['pno', 'metric_id', 'measurement_year', 'boundary_year', 'value'])
        for row in details:
            values = row['timeseries'] if histories else {key: {'2024': value} for key, value in row['metrics'].items()}
            for key, history in values.items():
                for year, value in history.items():
                    writer.writerow([row['pno'], key, year, 2026, '' if value is None else value])
        files[f'downloads/{name}.csv.gz'] = gzip.compress(stream.getvalue().encode('utf-8'), mtime=0)
    files['native-catalogue.json'] = json_bytes({'schema_version': 1, 'datasets': native})
    for filename, content in files.items():
        if len(content) > rules['artifact_max_bytes']:
            raise ValueError(f'Artifact exceeds byte budget: {filename}')
    summary_gzip = len(gzip.compress(files['summary.json'], mtime=0))
    max_detail_gzip = max(len(gzip.compress(content, mtime=0)) for filename, content in files.items() if filename.startswith('municipalities/'))
    if summary_gzip > rules['summary_max_gzip_bytes'] or max_detail_gzip > rules['detail_max_gzip_bytes']:
        raise ValueError('Summary/detail gzip transfer budget exceeded')
    refs = [{'url': name, 'sha256': digest(content), 'bytes': len(content)} for name, content in sorted(files.items())]
    release_id = 'atlas-extended-' + digest(json_bytes({'artifacts': refs, 'geometry_binding': binding, 'config': rules}))[:20]
    manifest = {'schema_version': 1, 'release_id': release_id, 'publication_state': 'development',
                'generated_at': acquired['fetched_at'], 'geometry_binding': binding, 'artifacts': refs,
                'summary_gzip_bytes': summary_gzip, 'max_detail_gzip_bytes': max_detail_gzip,
                'area_count': len(details), 'metric_count': len(metrics), 'details_by_municipality': {code: f'municipalities/{code}.json' for code in sorted(groups)}}
    files['manifest.json'] = json_bytes(manifest)
    release = Path(out) / 'releases' / release_id
    for filename, content in files.items():
        target = release / filename
        if target.exists() and target.read_bytes() != content:
            raise ValueError('Immutable Atlas extension release would be overwritten')
    for filename, content in files.items():
        target = release / filename
        target.parent.mkdir(parents=True, exist_ok=True)
        if not target.exists():
            target.write_bytes(content)
    return {'manifest': str(release / 'manifest.json'), **report, 'summary_gzip_bytes': summary_gzip, 'max_detail_gzip_bytes': max_detail_gzip}
