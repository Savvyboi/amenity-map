"""Offline schema, identity, source, privacy, vintage and transfer acceptance."""
from __future__ import annotations

import gzip
import json
from pathlib import Path
import re

from pipeline.atlas_core import digest, exact_code, read_retained
from .analytics import distribution, finite, percentiles, quality, similarity_pair
from .build import CONFIG, load_baseline
from .parse import cells, hierarchy
from .sources import CACHE, retained

METRIC_KEYS = {'id', 'source_field', 'labels', 'category', 'unit', 'format', 'source_unit', 'source_decimals', 'direction',
               'default_weight', 'include_in_summary', 'measurement_type', 'resolution', 'statistical_year', 'boundary_year',
               'years_available', 'source', 'notes', 'coverage_pct', 'p05', 'p95'}
AREA_KEYS = {'pno', 'names', 'municipality_code', 'subregion_code', 'region_code', 'metrics', 'quality_index'}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def strict_keys(value, keys):
    require(isinstance(value, dict) and set(value) == keys, 'Schema fields differ from contract')


def numeric_tree(value):
    if isinstance(value, float):
        require(finite(value), 'Non-finite JSON number')
    elif isinstance(value, dict):
        for child in value.values():
            numeric_tree(child)
    elif isinstance(value, list):
        for child in value:
            numeric_tree(child)


def localized(value):
    strict_keys(value, {'fi', 'en', 'sv'})
    require(all(isinstance(v, str) and v for v in value.values()), 'Missing localized text')


def nullable(value):
    require(value is None or finite(value), 'Expected finite number or null')


def validate_metric(metric):
    strict_keys(metric, METRIC_KEYS)
    require(bool(re.fullmatch(r'[a-z][a-z0-9_]{1,63}', metric['id'])) and metric['id'] not in ('constructor', 'prototype'), 'Invalid metric ID')
    require(isinstance(metric['source_field'], str) and metric['source_field'], 'Missing source field')
    localized(metric['labels'])
    require(metric['category'] in ('demographics', 'education', 'income', 'households', 'housing', 'employment'), 'Invalid category')
    require(metric['format'] in ('integer', 'decimal_1') and all(isinstance(metric[k], str) and metric[k] for k in ['unit', 'source_unit']), 'Invalid format/unit')
    require(type(metric['source_decimals']) is int and 0 <= metric['source_decimals'] <= 6, 'Invalid decimals')
    require(metric['direction'] in ('neutral', 'higher_is_better', 'lower_is_better'), 'Invalid direction')
    require(finite(metric['default_weight']) and 0 <= metric['default_weight'] <= 1, 'Invalid weight')
    require(type(metric['include_in_summary']) is bool, 'Invalid summary flag')
    require(metric['measurement_type'] in ('measured', 'estimated', 'derived') and metric['resolution'] == 'postal_code', 'Invalid resolution/measurement')
    require(metric['statistical_year'] == 2024 and metric['boundary_year'] == 2026, 'Incompatible source/boundary vintage')
    require(bool(metric['years_available']) and all(type(y) is int and 2010 <= y <= 2024 for y in metric['years_available']), 'Invalid historical years')
    strict_keys(metric['source'], {'name', 'url', 'license', 'dataset_id'})
    require(all(isinstance(v, str) and v for v in metric['source'].values()) and metric['source']['url'].startswith(('http://', 'https://')), 'Missing source/license')
    require(isinstance(metric['notes'], list) and all(isinstance(v, str) for v in metric['notes']), 'Invalid source notes')
    require(finite(metric['coverage_pct']) and 0 <= metric['coverage_pct'] <= 100, 'Invalid coverage')
    nullable(metric['p05']); nullable(metric['p95'])
    require(metric['p05'] is None or metric['p95'] is None or metric['p05'] <= metric['p95'], 'Invalid normalization range')


def validate_area(area, details=False):
    strict_keys(area, AREA_KEYS | ({'timeseries', 'percentiles', 'similar_areas'} if details else set()))
    exact_code(area['pno'], 5, 'postal code'); exact_code(area['municipality_code'], 3, 'municipality')
    exact_code(area['subregion_code'], 3, 'subregion'); exact_code(area['region_code'], 2, 'region')
    require(all(re.fullmatch('[0-9]{' + str(length) + '}', area[key]) for key, length in [('pno', 5), ('municipality_code', 3), ('subregion_code', 3), ('region_code', 2)]), 'Geographic codes require ASCII digits')
    localized(area['names'])
    nullable(area['quality_index'])
    require(area['quality_index'] is None or 0 <= area['quality_index'] <= 100, 'Invalid quality score')
    for key, value in area['metrics'].items():
        require(bool(re.fullmatch(r'[a-z][a-z0-9_]{1,63}', key)) and key not in ('constructor', 'prototype'), 'Invalid metric ID')
        nullable(value)
    if details:
        for history in area['timeseries'].values():
            for year, value in history.items():
                require(bool(re.fullmatch('20[12][0-9]', year)), 'Invalid historical year')
                nullable(value)
        for stat in area['percentiles'].values():
            strict_keys(stat, {'national', 'subregion'})
            for pct in stat.values():
                strict_keys(pct, {'percentile', 'rank', 'total'})
                require(type(pct['total']) is int and pct['total'] >= 0, 'Invalid percentile population')
                require(pct['rank'] is None or type(pct['rank']) is int and pct['rank'] >= 1, 'Invalid rank')
                require(pct['percentile'] is None or finite(pct['percentile']) and 0 <= pct['percentile'] <= 100, 'Invalid percentile')
        require(len(area['similar_areas']) <= 5, 'Too many similar areas')
        for similar in area['similar_areas']:
            strict_keys(similar, {'pno', 'score', 'shared_metrics'})
            exact_code(similar['pno'], 5, 'similar postal code')
            require(finite(similar['score']) and 0 <= similar['score'] <= 1 and type(similar['shared_metrics']) is int and 1 <= similar['shared_metrics'] <= 12, 'Invalid similarity')


def validate(manifest_path, cache=CACHE, baseline='public/data/atlas', config=CONFIG):
    path = Path(manifest_path).resolve()
    manifest = json.loads(path.read_bytes())
    strict_keys(manifest, {'schema_version', 'release_id', 'publication_state', 'generated_at', 'geometry_binding', 'artifacts', 'summary_gzip_bytes', 'max_detail_gzip_bytes', 'area_count', 'metric_count', 'details_by_municipality'})
    require(manifest['schema_version'] == 1 and manifest['publication_state'] == 'development', 'Wrong release state/version')
    require(bool(re.fullmatch('atlas-extended-[a-f0-9]{20}', manifest['release_id'])), 'Invalid release identity')
    require(2900 <= manifest['area_count'] <= 3150, 'Postal count outside acceptance bound')
    rules = json.loads(Path(config).read_bytes())
    files, refs = {}, {}
    for artifact in manifest['artifacts']:
        strict_keys(artifact, {'url', 'bytes', 'sha256'})
        filename = artifact['url']
        target = (path.parent / filename).resolve()
        require(target.is_relative_to(path.parent) and filename not in refs and not Path(filename).is_absolute(), 'Duplicate/escaping artifact')
        content = target.read_bytes()
        require(len(content) == artifact['bytes'] <= rules['artifact_max_bytes'] and digest(content) == artifact['sha256'], 'Artifact checksum/size mismatch')
        refs[filename] = artifact
        if filename.endswith('.json'):
            files[filename] = json.loads(content, parse_constant=lambda v: (_ for _ in ()).throw(ValueError('Non-finite JSON number')))
            numeric_tree(files[filename])
    book, summary, geo = files['codebook.json'], files['summary.json'], files['hierarchy.json']
    strict_keys(book, {'schema_version', 'metrics', 'quality_policy'})
    strict_keys(summary, {'schema_version', 'boundary_year', 'statistical_year', 'areas'})
    require(book['schema_version'] == summary['schema_version'] == 1 and summary['boundary_year'] == 2026 and summary['statistical_year'] == 2024, 'Wrong payload vintage/version')
    metrics = {m['id']: m for m in book['metrics']}
    require(len(metrics) == len(book['metrics']) == manifest['metric_count'], 'Duplicate/missing metrics')
    for metric in metrics.values():
        validate_metric(metric)
        require(metric['direction'] == 'neutral' and metric['default_weight'] == 0, 'Neutral Paavo context entered normative quality index')
    summary_metrics = {m['id'] for m in metrics.values() if m['include_in_summary']}
    identities = {row['pno']: row for row in summary['areas']}
    require(len(identities) == len(summary['areas']) == manifest['area_count'], 'Duplicate/missing postal identities')
    base_rows, binding = load_baseline(baseline)
    require(binding == manifest['geometry_binding'] and set(identities) == {r['pno'] for r in base_rows}, 'Baseline geometry identity/vintage mismatch')
    require(not {'00002', '00010'} & set(identities), 'Corporate/PO-box postal code invented as polygon')
    from shapely.geometry import shape
    for feature in base_rows:
        geometry = shape(feature['geometry'])
        require(not geometry.is_empty and geometry.is_valid, 'Invalid bound baseline display geometry')
        lo_x, lo_y, hi_x, hi_y = geometry.bounds
        require(19 <= lo_x <= hi_x <= 31.6 and 59.4 <= lo_y <= hi_y <= 70.2, 'Bound geometry escapes Finland')
    official = hierarchy(read_retained(files['sources.json']['hierarchy'], cache))
    for level in ['municipalities', 'subregions', 'regions']:
        require(len(geo[level]) == len(official[level]), 'Official hierarchy count differs')
        for exported, original in zip(geo[level], official[level]):
            require(all(exported[k] == value for k, value in original.items()), 'Official hierarchy names/parent/vintage differ')
    official_by_code = {n['code']: n for n in official['municipalities']}
    for area in summary['areas']:
        validate_area(area)
        require(set(area['metrics']) == summary_metrics and area['quality_index'] is None, 'Summary metrics/quality mismatch')
        muni = official_by_code[area['municipality_code']]
        require(area['subregion_code'] == muni['parent_code'] and area['region_code'] == muni['region_code'], 'Invalid hierarchy membership')
    details = {}
    for code, filename in manifest['details_by_municipality'].items():
        shard = files[filename]
        strict_keys(shard, {'schema_version', 'municipality_code', 'areas'})
        require(shard['schema_version'] == 1 and code == shard['municipality_code'], 'Shard municipality mismatch')
        for area in shard['areas']:
            validate_area(area, details=True)
            pno = area['pno']
            require(pno not in details and pno in identities and area['municipality_code'] == code, 'Duplicate/missing detail identity')
            known = identities[pno]
            require(all(area[k] == known[k] for k in AREA_KEYS - {'metrics'}), 'Summary/detail identity mismatch')
            require(set(area['metrics']) == set(metrics) == set(area['percentiles']), 'Detail metric/percentile mismatch')
            require(all(area['metrics'][key] == value for key, value in known['metrics'].items()), 'Summary/detail values differ')
            require(set(area['timeseries']) == summary_metrics, 'History metric set differs')
            for key, series in area['timeseries'].items():
                require(set(series) == {str(y) for y in metrics[key]['years_available']} and series['2024'] == area['metrics'][key], 'Historical year coverage/current mismatch')
            require(quality(area['metrics'], list(metrics.values()))['score'] is None, 'Unexpected demographic quality score')
            for key, value in area['metrics'].items():
                require(value is None or value >= 0, 'Paavo source suppression leaked as a measurement')
            details[pno] = area
    require(set(details) == set(identities), 'Missing postal details')
    rows = list(details.values())
    for key, metric in metrics.items():
        stats = distribution(rows, key)
        require(stats['p05'] == metric['p05'] and stats['p95'] == metric['p95'] and stats['available'] / len(rows) * 100 == metric['coverage_pct'], 'Metadata distributions/coverage differ')
        ranks = percentiles(rows, key)
        for row in rows:
            require(row['percentiles'][key]['national'] == ranks[row['pno']], 'Percentile/rank differs')
    model = files['similarity-model.json']
    for row in rows:
        seen = set()
        for similar in row['similar_areas']:
            require(similar['pno'] != row['pno'] and similar['pno'] in details and similar['pno'] not in seen, 'Invalid neighbor identity')
            pair = similarity_pair(row['metrics'], details[similar['pno']]['metrics'], model)
            require(pair and pair['score'] == similar['score'] and pair['shared_metrics'] == similar['shared_metrics'], 'Stored similarity differs from model')
            seen.add(similar['pno'])
    # Re-read retained upstream responses, not derived exports, to audit all nulls
    # and every baseline historical value. This also verifies raw-source hashes.
    aliases = {metric['source_field']: key for key, metric in metrics.items()}
    audited = 0
    for receipt in files['sources.json']['tables']['paavo']['responses']:
        for coords, value, _ in cells(retained(receipt, cache), paavo=True):
            pno, year, field = (coords[k] for k in ('postinumeroalue_4_20260101', 'timeperiod_y', 'contentscode'))
            if pno == 'SSS':
                continue
            area, key = details[pno], aliases[field]
            actual = area['metrics'][key] if year == '2024' else area['timeseries'][key][year]
            require(actual == value, 'Published observation differs from retained source/suppression')
            audited += 1
    for table in files['sources.json']['tables'].values():
        for receipt in [*table['responses'], *table['metadata'].values()]:
            read_retained(receipt, cache)
    for entry in files['native-catalogue.json']['datasets']:
        require(entry['join_policy'] == rules['native_join_policy'][entry['source_id']] and entry['path'].endswith('.px'), 'Native source geography contract differs')
        # Decoding all source cells catches truncated/sparse response errors while
        # retaining legitimate negative net migration, including exactly -1.
        counts = {m['source_field']: {'available': 0, 'total': 0} for m in entry['metrics']}
        for coordinates, value, _ in cells(files[entry['url']]):
            count = counts[coordinates['contentscode']]
            count['available'] += value is not None
            count['total'] += 1
        for metric in entry['metrics']:
            count = counts[metric['source_field']]
            require(metric['available'] == count['available'] and metric['total'] == count['total'] and metric['coverage_pct'] == count['available'] / count['total'] * 100, 'Native coverage differs from source nulls')
    actual_summary_gzip = len(gzip.compress((path.parent / 'summary.json').read_bytes(), mtime=0))
    actual_detail_gzip = max(len(gzip.compress((path.parent / filename).read_bytes(), mtime=0)) for filename in manifest['details_by_municipality'].values())
    require(actual_summary_gzip == manifest['summary_gzip_bytes'] <= rules['summary_max_gzip_bytes'], 'Summary gzip budget differs')
    require(actual_detail_gzip == manifest['max_detail_gzip_bytes'] <= rules['detail_max_gzip_bytes'], 'Detail gzip budget differs')
    return {'release_id': manifest['release_id'], 'area_count': len(rows), 'metric_count': len(metrics), 'source_cells_audited': audited,
            'artifact_count': len(refs), 'artifact_bytes': sum(r['bytes'] for r in refs.values()),
            'summary_gzip_bytes': actual_summary_gzip, 'max_detail_gzip_bytes': actual_detail_gzip,
            'manifest_sha256': digest(path.read_bytes()), 'manifest_bytes': path.stat().st_size}
