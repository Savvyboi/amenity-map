import copy
import json
import math
from pathlib import Path
import tempfile
import unittest

from pipeline.atlas_extended.acquire import query
from pipeline.atlas_extended.analytics import quality, quantile, similar_areas, similarity_model, similarity_pair
from pipeline.atlas_extended.build import load_baseline
from pipeline.atlas_extended.parity import results
from pipeline.atlas_extended.parse import cells, hierarchy, number
from pipeline.atlas_extended.sources import CACHE, retained
from pipeline.atlas_extended.validate import validate, validate_area, validate_metric
from pipeline.atlas_core import cached_request, read_retained


FIXTURE = json.loads(Path('config/atlas-extended-parity.v1.json').read_bytes())
RELEASE = Path('public/data/atlas-extended/releases/atlas-extended-ffbe7ca2afd3ab528d0d')


class AtlasExtendedAnalyticsTest(unittest.TestCase):
    def test_configured_coverage_and_direction_winsorization(self):
        for case in FIXTURE['quality_cases']:
            with self.subTest(case=case):
                self.assertEqual(quality(case['values'], FIXTURE['metrics'], case['weights']), case['expected'])
        for value in (-.1, 1.1, math.inf, True):
            with self.assertRaises(ValueError):
                quality({'aa': 10}, FIXTURE['metrics'], {'aa': value})

    def test_midrank_ties_nulls_and_quantiles(self):
        actual = results(FIXTURE)
        self.assertEqual(actual['compare'], [case[3] for case in FIXTURE['compare_cases']])
        self.assertEqual(actual['percentiles']['00130'], {'percentile': 50.0, 'rank': 2, 'total': 4})
        self.assertEqual(actual['percentiles']['00150'], {'percentile': None, 'rank': None, 'total': 4})
        self.assertEqual(quantile([None, 1, 1, 3], .5), 1)
        self.assertIsNone(quantile([None], .5))

    def test_similarity_has_no_fake_all_missing_neighbors(self):
        model = similarity_model(FIXTURE['rows'], ['aa', 'bb', 'cc', 'nn'])
        self.assertEqual(set(model['metrics']), {'aa', 'bb'})
        self.assertIsNone(similarity_pair(FIXTURE['rows'][0]['metrics'], FIXTURE['rows'][4]['metrics'], model))
        neighbors = similar_areas(FIXTURE['rows'], model)
        self.assertEqual(neighbors['00150'], [])
        for row in FIXTURE['rows']:
            self.assertNotIn(row['pno'], [n['pno'] for n in neighbors[row['pno']]])
            for neighbor in neighbors[row['pno']]:
                other = next(r for r in FIXTURE['rows'] if r['pno'] == neighbor['pno'])
                self.assertEqual(neighbor['score'], similarity_pair(row['metrics'], other['metrics'], model)['score'])

    def test_source_suppression_is_distinct_from_negative_migration(self):
        self.assertIsNone(number(-1, paavo=True))
        self.assertIsNone(number('...', paavo=True))
        self.assertEqual(number(-1), -1)
        self.assertEqual(number(0, paavo=True), 0)
        for value in (True, math.inf, '0', float('nan')):
            with self.assertRaises(ValueError):
                number(value)

    def test_json_stat_dense_sparse_and_truncation(self):
        dataset = {'id': ['area', 'contentscode'], 'size': [2, 2], 'dimension': {'area': {'category': {'index': {'00100': 0, '00120': 1}}}, 'contentscode': {'category': {'index': ['aa', 'bb']}}}, 'value': [0, None, -1, 3]}
        self.assertEqual([v for _, v, _ in cells(dataset)], [0, None, -1, 3])
        sparse = {**dataset, 'value': {'0': 0, '2': -1, '3': 3}}
        self.assertEqual(list(cells(sparse)), list(cells(dataset)))
        with self.assertRaises(ValueError): list(cells({**dataset, 'value': [0]}))
        with self.assertRaises(ValueError): list(cells({**dataset, 'value': {'4': 3}}))

    def test_queries_require_exact_discovered_dimensions_and_limits(self):
        meta = {'variables': [{'code': 'area', 'values': ['00100', '00120']}, {'code': 'year', 'values': ['2024']}]}
        self.assertEqual(query(meta, {'area': ['00100'], 'year': ['2024']})['response']['format'], 'json-stat2')
        for selection in [{'area': ['00100']}, {'area': ['00100', '00100'], 'year': ['2024']}, {'area': ['99999'], 'year': ['2024']}]:
            with self.assertRaises(ValueError): query(meta, selection)
        with self.assertRaises(ValueError): query(meta, {'area': ['00100', '00120'], 'year': ['2024']}, max_cells=1)

    def test_cached_response_rejects_tampering_offline(self):
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaises(FileNotFoundError):
                cached_request('https://stat.fi/never-requested', tmp, offline=True)
            acquired = json.loads(Path(CACHE, 'acquisition.json').read_bytes())
            receipt = acquired['tables']['rents']['responses'][0]
            raw = Path(tmp, 'raw'); raw.mkdir()
            (raw / f"{receipt['cache_key']}.body").write_bytes(b'modified')
            with self.assertRaises(ValueError): read_retained(receipt, tmp)


@unittest.skipUnless(RELEASE.exists(), 'Real Atlas extension release not present')
class AtlasExtendedReleaseTest(unittest.TestCase):
    def test_full_offline_release_acceptance(self):
        result = validate(RELEASE / 'manifest.json')
        self.assertEqual(result['source_cells_audited'], 778644)
        self.assertEqual(result['area_count'], 3018)
        self.assertEqual(result['metric_count'], 104)
        self.assertLess(result['summary_gzip_bytes'], 500000)

    def test_official_hierarchy_bilingual_names_and_vintage(self):
        acquired = json.loads(Path(CACHE, 'acquisition.json').read_bytes())
        geo = hierarchy(read_retained(acquired['hierarchy'], CACHE))
        self.assertEqual([len(geo[k]) for k in ['municipalities', 'subregions', 'regions']], [308, 69, 19])
        turku = next(n for n in geo['municipalities'] if n['code'] == '853')
        self.assertEqual((turku['names']['sv'], turku['parent_code'], turku['region_code']), ('Åbo', '023', '02'))
        sub = next(n for n in geo['subregions'] if n['code'] == '023')
        self.assertEqual(sub['names']['sv'], 'Åbo')

    def test_schema_rejects_extra_fields_nonfinite_and_numeric_postal_ids(self):
        book = json.loads((RELEASE / 'codebook.json').read_bytes())
        area = json.loads((RELEASE / 'summary.json').read_bytes())['areas'][0]
        validate_metric(book['metrics'][0]); validate_area(area)
        for bad in [{**book['metrics'][0], 'extra': True}, {**book['metrics'][0], 'p05': math.inf}, {**book['metrics'][0], 'coverage_pct': -1}, {**book['metrics'][0], 'boundary_year': 2022}]:
            with self.assertRaises(ValueError): validate_metric(bad)
        with self.assertRaises(ValueError): validate_area({**area, 'pno': 100})
        with self.assertRaises(ValueError): validate_area({**area, 'metrics': {'aa': False}})

    def test_native_prices_are_not_joined_to_2026_and_rent_combination_is_explicit(self):
        native = json.loads((RELEASE / 'native-catalogue.json').read_bytes())['datasets']
        prices = next(n for n in native if n['source_id'] == 'prices_postal')
        self.assertEqual(prices['classification_year'], 2022)
        self.assertIn('no identity join', prices['join_policy'])
        rents = next(n for n in native if n['source_id'] == 'rents')
        variable = rents['metadata']['en']['variables'][0]
        self.assertEqual(dict(zip(variable['values'], variable['valueTexts']))['049'], 'Espoo-Kauniainen')
        self.assertEqual(rents['measurement_type'], 'estimated')
        self.assertTrue(all(n['source']['license'] and n['periods'] and n['metrics'] for n in native))

    def test_all_baseline_values_are_preserved(self):
        rows, _ = load_baseline()
        summary = {a['pno']: a for a in json.loads((RELEASE / 'summary.json').read_bytes())['areas']}
        for row in rows:
            self.assertEqual(row['metrics'], summary[row['pno']]['metrics'])
        self.assertNotIn('00002', summary)
        self.assertNotIn('00010', summary)


if __name__ == '__main__': unittest.main()
