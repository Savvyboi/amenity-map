"""Failure-mode checks for road coverage, metadata choice and transient bytes."""
import copy
import hashlib
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from shapely import LineString

from pipeline.osm_geo import GEOGRAPHIC, PROJECT
from pipeline.street_vision.analysis import METRICS, process_image, result_identity
from pipeline.street_vision.io import ROOT, read, rows, write, write_rows, entry, checked, digest
from pipeline.street_vision.plan import corridors, stations, allocate_tails, validate_plan
from pipeline.street_vision.select import candidate, load_metadata, select_candidates, build_selection
from pipeline.street_vision.report import build_report


CONFIG = read(ROOT / 'config/street-vision.v1.json')
X, Y = PROJECT.transform(22.2666, 60.4518)


def road(length=100):
    return {'corridor_id': 'test-road', 'geometry': LineString([(X, Y), (X, Y+length)]), 'length_m': length,
            'grade': ['0', 'no', 'no'], 'source_way_ids': [1]}


def metadata(identity='one', offset=12.5, **extra):
    lon, lat = GEOGRAPHIC.transform(X, Y+offset)
    return {'provider': 'test-fixture', 'image_id': identity, 'source_url': 'https://example.org/image/' + identity,
            'attribution': 'Synthetic metadata fixture; not a real photograph', 'license': 'test-only',
            'captured_at': '2026-06-01T12:00:00Z', 'lon': lon, 'lat': lat, 'quality_score': .9,
            'sharpness_score': .9, 'unobstructed_score': .9, 'on_foot': True, 'heading_degrees': 0, **extra}


CONTRACT = {'analysis_version': 'test-1', 'model_id': 'test-fixture', 'model_version': '1',
            'prompt_version': '1', 'prompt_sha256': hashlib.sha256(b'test prompt').hexdigest()}


class RoadPlanTests(unittest.TestCase):
    def test_reverse_and_partial_exact_overlap_removed_without_parallel_merge(self):
        ways = [{'osm_id': 1, 'tags': {}, 'geometry': LineString([(0, 0), (100, 0)])},
                {'osm_id': 2, 'tags': {}, 'geometry': LineString([(75, 0), (25, 0)])},
                {'osm_id': 3, 'tags': {}, 'geometry': LineString([(0, 2), (100, 2)])}]
        result = corridors(ways)
        self.assertAlmostEqual(sum(r['length_m'] for r in result), 200)
        self.assertEqual(len(result), 2)
        self.assertEqual(corridors(list(reversed(ways))), result)
        self.assertTrue(any(r['source_way_ids'] == [1, 2] for r in result))

    def test_different_grades_are_never_collapsed(self):
        line = LineString([(0, 0), (100, 0)])
        result = corridors([{'osm_id': 1, 'tags': {}, 'geometry': line},
                            {'osm_id': 2, 'tags': {'bridge': 'yes'}, 'geometry': line}])
        self.assertEqual(sum(r['length_m'] for r in result), 200)

    def test_metric_four_per_full_hundred_and_partial_tail(self):
        result = list(stations(road(110), CONFIG))
        self.assertEqual([r['offset_m'] for r in result], [12.5, 37.5, 62.5, 87.5, 105])
        self.assertEqual([r['section_index'] for r in result], [0, 0, 0, 0, 1])
        self.assertAlmostEqual(sum(r['support_length_m'] for r in result), 110)
        self.assertEqual(result[-1]['support_length_m'], 10)

    def test_city_quota_many_short_tails_is_40_per_km_independent_of_order(self):
        network = [{**road(10), 'corridor_id': f'road-{index:03d}'} for index in range(100)]
        selected, counts = allocate_tails(network, CONFIG)
        self.assertEqual(counts['target_samples'], 40)
        self.assertEqual(counts['omitted_tail_bins'], 60)
        self.assertEqual(counts['unsampled_tail_length_m'], 600)
        self.assertEqual((selected, counts), allocate_tails(list(reversed(network)), CONFIG))
        targets = [s for r in network for s in stations(r, CONFIG, r['corridor_id'] in selected)]
        self.assertEqual(len(targets), 40)

    def test_full_bins_never_dropped_and_tail_quota_matches_nearest_total(self):
        network = [{**road(100), 'corridor_id': 'full'}, {**road(110), 'corridor_id': 'ten-tail'}, {**road(115), 'corridor_id': 'fifteen-tail'}]
        selected, counts = allocate_tails(network, CONFIG)
        self.assertEqual(counts['full_bin_samples'], 12)
        self.assertEqual(counts['selected_tail_bins'], 1)
        self.assertEqual(counts['target_samples'], 13)
        self.assertEqual(sum(len(list(stations(r, CONFIG, r['corridor_id'] in selected))) for r in network), 13)
        self.assertEqual(len(list(stations(network[0], CONFIG, False))), 4)

    def test_equal_tail_priority_ties_use_corridor_ids_and_nearest_half_up(self):
        network = [{**road(10), 'corridor_id': f'road-{index}'} for index in range(10)]
        with patch('pipeline.street_vision.plan.digest', return_value='a'*64):
            selected, counts = allocate_tails(list(reversed(network)), CONFIG)
        self.assertEqual(selected, {'road-0', 'road-1', 'road-2', 'road-3'})
        self.assertEqual(counts['target_samples'], 4)
        self.assertEqual(allocate_tails([road(12.5)], CONFIG)[1]['target_samples'], 1)


class MetadataTests(unittest.TestCase):
    def test_unknown_quality_and_winter_do_not_fill_gaps(self):
        for key, value in [('sharpness_score', None), ('unobstructed_score', .1), ('captured_at', '2026-01-01T00:00:00Z'), ('heading_degrees', None), ('quality_score', float('nan')), ('on_foot', 1)]:
            with self.subTest(key=key), self.assertRaises(ValueError):
                candidate(metadata(**{key: value}), CONFIG)

    def test_heading_is_bidirectional_but_cross_street_view_rejected(self):
        sample = list(stations(road(25), CONFIG))
        images = [candidate(metadata('wrong', heading_degrees=90), CONFIG), candidate(metadata('right', heading_degrees=180), CONFIG)]
        chosen, _ = select_candidates(sample, images, CONFIG)
        self.assertEqual(chosen[0]['image']['image_id'], 'right')

    def test_leaf_on_pedestrian_then_quality_tie_break_and_order_stability(self):
        sample = list(stations(road(25), CONFIG))
        images = [candidate(metadata('z'), CONFIG), candidate(metadata('a'), CONFIG),
                  candidate(metadata('shoulder', captured_at='2026-10-01T00:00:00Z'), CONFIG)]
        chosen, _ = select_candidates(sample, images, CONFIG)
        reversed_chosen, _ = select_candidates(sample, list(reversed(images)), CONFIG)
        self.assertEqual(chosen, reversed_chosen)
        self.assertEqual(chosen[0]['image']['image_id'], 'a')

    def test_panorama_crops_cannot_fill_two_locations_and_gaps_are_explicit(self):
        samples = list(stations(road(100), CONFIG))
        images = [candidate(metadata('a', 12.5, panorama_id='same', is_pano=True), CONFIG),
                  candidate(metadata('b', 37.5, panorama_id='same', is_pano=True), CONFIG)]
        chosen, counts = select_candidates(samples, images, CONFIG)
        self.assertEqual(counts['selected_samples'], 1)
        self.assertEqual(sum(r['image'] is None for r in chosen), 3)

    def test_capture_locations_must_be_distinct_and_candidates_bounded(self):
        samples = list(stations(road(50), CONFIG))
        images = [candidate(metadata('a', 24.9), CONFIG), candidate(metadata('b', 25.1), CONFIG)]
        chosen, counts = select_candidates(samples, images, CONFIG)
        self.assertEqual(counts['selected_samples'], 1)
        bounded = {**CONFIG, 'max_candidates_per_station': 1}
        _, counts = select_candidates(samples[:1], [candidate(metadata('a', 12.5), CONFIG), candidate(metadata('b', 12.6), CONFIG)], bounded)
        self.assertEqual(counts['stations_with_truncated_candidates'], 1)

    def test_metadata_requires_authorization_checksum_and_rejects_conflicting_ids(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            path, receipt_path = root/'metadata.jsonl', root/'receipt.json'
            write_rows(path, [metadata(), metadata(quality_score=.8)])
            receipt = {**entry(path), 'provider': 'test-fixture', 'license': 'test-only', 'terms_url': 'https://example.org/terms',
                       'reviewed_at': '2026-11-21', 'reviewed_by': 'fixture', 'analysis_permission_basis': 'Synthetic test data',
                       'authorized_for_analysis': True}
            write(receipt_path, receipt)
            values, _, rejected = load_metadata(path, receipt_path, CONFIG)
            self.assertEqual(values, [])
            self.assertEqual(rejected['conflicting_image_id'], 1)
            path.write_text('{}\n')
            with self.assertRaisesRegex(ValueError, 'checksum'):
                load_metadata(path, receipt_path, CONFIG)

    def test_signed_urls_never_retained_and_future_dates_rejected(self):
        with self.assertRaises(ValueError):
            candidate(metadata(source_url='https://example.org/a?access_token=secret'), CONFIG)
        with self.assertRaises(ValueError):
            candidate(metadata(captured_at='2027-06-01T00:00:00Z'), CONFIG)
        value = candidate(metadata(thumbnail_url='https://example.org/binary'), CONFIG)
        self.assertNotIn('thumbnail_url', value)
        allowed = 'https://www.mapillary.com/app/?pKey=123456789'
        self.assertEqual(candidate(metadata('123456789', source_url=allowed), CONFIG)['source_url'], allowed)
        with self.assertRaisesRegex(ValueError, 'identity_mismatch'):
            candidate(metadata('different-id', source_url=allowed), CONFIG)
        with self.assertRaises(ValueError):
            candidate(metadata(source_url=allowed+'&access_token=secret'), CONFIG)

    def test_prior_city_capture_reservations_prevent_cross_city_reuse(self):
        samples = list(stations(road(25), CONFIG))
        images = [candidate(metadata(), CONFIG)]
        chosen, _ = select_candidates(samples, images, CONFIG, reserved_images=images)
        self.assertIsNone(chosen[0]['image'])


class AnalysisTests(unittest.TestCase):
    def image(self):
        return {**candidate(metadata(), CONFIG), 'analysis_view_heading_degrees': 0}

    def derived(self):
        return {'observations': dict.fromkeys(METRICS, None), 'confidence': .4}

    def test_transient_success_cleanup_resumes_without_fetch_and_retains_only_derived(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            work = root/'temporary'
            work.mkdir()
            seen = []
            def analyze(path, context):
                seen.append(path)
                self.assertEqual(path.read_bytes(), b'synthetic bytes for interface test')
                return self.derived()
            result = process_image(self.image(), CONTRACT, lambda image: b'synthetic bytes for interface test', analyze, cache=root/'results', temp_root=work)
            self.assertFalse(seen[0].exists())
            self.assertEqual(list(work.iterdir()), [])
            self.assertFalse(result['binary_retained'])
            self.assertEqual(result['derived']['observations']['active_frontage'], None)
            self.assertEqual(result, process_image(self.image(), CONTRACT, lambda image: self.fail('refetched'), analyze, cache=root/'results'))
            self.assertEqual([p.suffix for p in (root/'results').iterdir()], ['.json'])
            self.assertNotIn('synthetic bytes', next((root/'results').iterdir()).read_text())

    def test_failure_and_invalid_result_clean_up_and_never_cache(self):
        for fail_mode in ('exception', 'invalid', 'oversize'):
            with self.subTest(fail_mode=fail_mode), tempfile.TemporaryDirectory() as temp:
                root = Path(temp)
                seen = []
                def analyze(path, context):
                    seen.append(path)
                    if fail_mode == 'exception':
                        raise RuntimeError('fixture failure')
                    return {'observations': dict.fromkeys(METRICS, float('nan')), 'confidence': .2}
                with self.assertRaises((ValueError, RuntimeError)):
                    process_image(self.image(), CONTRACT, lambda image: b'fixture', analyze, cache=root/'results', temp_root=root,
                                  max_bytes=1 if fail_mode == 'oversize' else 100)
                self.assertEqual(list(root.iterdir()), [])
                self.assertTrue(all(not p.exists() for p in seen))

    def test_analysis_prompt_and_panorama_view_versions_change_cache_key(self):
        key = result_identity(self.image(), CONTRACT)
        self.assertNotEqual(key, result_identity(self.image(), {**CONTRACT, 'prompt_version': '2'}))
        self.assertNotEqual(key, result_identity({**self.image(), 'analysis_view_heading_degrees': 180}, CONTRACT))

    def test_cached_result_tamper_detected(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            process_image(self.image(), CONTRACT, lambda image: b'fixture', lambda path, context: self.derived(), cache=root)
            path = next(root.iterdir())
            value = read(path)
            value['derived']['confidence'] = .8
            path.write_text(__import__('json').dumps(value))
            with self.assertRaisesRegex(ValueError, 'checksum'):
                process_image(self.image(), CONTRACT, lambda image: self.fail(), lambda *args: self.fail(), cache=root)


class EndToEndTests(unittest.TestCase):
    def plan(self, root, length=100):
        sample_road = road(length)
        selected_tails, sampling = allocate_tails([sample_road], CONFIG)
        write_rows(root/'corridors.jsonl', [{**{key: value for key, value in sample_road.items() if key != 'geometry'}, 'coordinates': list(sample_road['geometry'].coords)}])
        write_rows(root/'stations.jsonl', stations(sample_road, CONFIG, sample_road['corridor_id'] in selected_tails))
        write_rows(root/'unsampled-tails.jsonl', [s for s in stations(sample_road, CONFIG) if s['support_length_m'] < 25 and sample_road['corridor_id'] not in selected_tails])
        path = root/'manifest.json'
        write(path, {'schema_version': 1, 'city': 'turku', 'crs': 'EPSG:3067', 'fingerprint': 'fixture', 'method_hash': 'fixture',
                     'config': CONFIG, 'corridors': entry(root/'corridors.jsonl'), 'stations': entry(root/'stations.jsonl'),
                     'unsampled_tails': entry(root/'unsampled-tails.jsonl'),
                     'counts': {'corridors': 1, **sampling, 'deduplicated_road_length_m': length},
                     'attribution': 'Synthetic road fixture', 'limitations': []})
        return path

    def test_unavailable_metadata_report_has_real_plan_targets_but_zero_analysis_null_metrics(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            plan = self.plan(root/'plan')
            selection = build_selection(plan, output=root/'selection')
            report = read(build_report(plan, selection, output=root/'public'))
            self.assertEqual(report['status'], 'sampling_plan_only_no_analysis')
            self.assertEqual(report['coverage']['target_samples'], 4)
            self.assertEqual(report['coverage']['gap_samples'], 4)
            self.assertEqual(report['coverage']['analyzed_samples'], 0)
            self.assertEqual(report['coverage']['analyzed_sample_supported_length_m'], 0)
            self.assertEqual(report['coverage']['observations'], dict.fromkeys(METRICS, None))
            self.assertIsNone(report['coverage']['confidence'])
            self.assertIsNone(report['coverage']['observed_visual_length_m'])

    def test_unsampled_short_tail_stays_in_road_denominator_and_is_not_a_fake_target(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            plan = self.plan(root/'plan', length=10)
            selection = build_selection(plan, output=root/'selection')
            report = read(build_report(plan, selection, output=root/'public'))
            self.assertEqual(report['coverage']['road_length_m'], 10)
            self.assertEqual(report['coverage']['target_samples'], 0)
            self.assertEqual(report['coverage']['unsampled_tail_length_m'], 10)
            self.assertEqual(report['coverage']['target_support_length_m'], 0)
            self.assertEqual(report['coverage']['analyzed_sample_supported_length_m'], 0)

    def test_one_derived_fixture_supports_only_its_road_bin_and_retains_null_dimensions(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            plan = self.plan(root/'plan')
            path = root/'metadata.jsonl'
            write_rows(path, [metadata()])
            receipt_path = root/'receipt.json'
            write(receipt_path, {**entry(path), 'provider': 'test-fixture', 'license': 'test-only', 'terms_url': 'https://example.org/terms',
                       'reviewed_at': '2026-11-21', 'reviewed_by': 'fixture', 'analysis_permission_basis': 'Synthetic test data',
                       'authorized_for_analysis': True})
            selection_path = build_selection(plan, path, receipt_path, output=root/'selection')
            selection = read(selection_path)
            image = next(r['image'] for r in rows(selection_path.parent/selection['selection']['file']) if r['image'])
            process_image(image, CONTRACT, lambda image: b'synthetic fixture',
                          lambda path, context: {'observations': {**dict.fromkeys(METRICS, None), 'eye_level_greenery': 60}, 'confidence': .7},
                          cache=root/'results')
            report = read(build_report(plan, selection_path, CONTRACT, results=root/'results', output=root/'public'))
            self.assertEqual(report['coverage']['analyzed_samples'], 1)
            self.assertEqual(report['coverage']['analyzed_sample_supported_length_m'], 25)
            self.assertEqual(report['coverage']['analyzed_support_fraction'], .25)
            self.assertEqual(report['coverage']['observations']['eye_level_greenery'], 60)
            self.assertIsNone(report['coverage']['observations']['active_frontage'])
            self.assertEqual(len(report['imagery_provenance']), 1)

    def test_bounded_batch_advances_past_validated_cached_results(self):
        from pipeline.street_vision.analysis import run_batch
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            plan = self.plan(root/'plan')
            path = root/'metadata.jsonl'
            write_rows(path, [metadata('one', 12.5), metadata('two', 37.5)])
            receipt_path = root/'receipt.json'
            write(receipt_path, {**entry(path), 'provider': 'test-fixture', 'license': 'test-only', 'terms_url': 'https://example.org/terms',
                       'reviewed_at': '2026-11-21', 'reviewed_by': 'fixture', 'analysis_permission_basis': 'Synthetic test data',
                       'authorized_for_analysis': True})
            selection = build_selection(plan, path, receipt_path, output=root/'selection')
            fetched = []
            class Adapter:
                def fetch_bytes(self, image):
                    fetched.append(image['image_id'])
                    return b'synthetic batch fixture'
                def analyze(self, path, context):
                    return {'observations': dict.fromkeys(METRICS, None), 'confidence': .2}
            first = run_batch(plan, selection, CONTRACT, Adapter, 1, cache=root/'results')
            second = run_batch(plan, selection, CONTRACT, Adapter, 1, cache=root/'results')
            third = run_batch(plan, selection, CONTRACT, lambda: self.fail('adapter loaded for cached-only batch'), 1, cache=root/'results')
            self.assertEqual((first['new_analyses'], second['new_analyses'], third['new_analyses']), (1, 1, 0))
            self.assertEqual(third['validated_cached_results'], 2)
            self.assertEqual(fetched, ['one', 'two'])

    def test_actual_cli_two_bounded_runs_advance_without_refetch(self):
        import os
        import subprocess
        import sys
        import json
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            plan = self.plan(root/'plan')
            path = root/'metadata.jsonl'
            write_rows(path, [metadata('one', 12.5), metadata('two', 37.5)])
            receipt_path = root/'receipt.json'
            write(receipt_path, {**entry(path), 'provider': 'test-fixture', 'license': 'test-only', 'terms_url': 'https://example.org/terms',
                       'reviewed_at': '2026-11-21', 'reviewed_by': 'fixture', 'analysis_permission_basis': 'Synthetic test data',
                       'authorized_for_analysis': True})
            selection = build_selection(plan, path, receipt_path, output=root/'selection')
            contract_path = root/'contract.json'
            write(contract_path, CONTRACT)
            (root/'synthetic_test_adapter.py').write_text('class Adapter:\n def fetch_bytes(self, image): return b"synthetic CLI regression fixture"\n def analyze(self, path, context): return '+repr({'observations': dict.fromkeys(METRICS, None), 'confidence': .3})+'\ndef factory(): return Adapter()\n')
            command = [sys.executable, '-m', 'pipeline.street_vision', 'analyze', '--plan', str(plan), '--selection', str(selection),
                       '--contract', str(contract_path), '--adapter', 'synthetic_test_adapter:factory', '--max-images', '1', '--results-dir', str(root/'results')]
            env = {**os.environ, 'PYTHONPATH': str(root)+os.pathsep+str(ROOT)}
            results = [json.loads(subprocess.check_output(command, cwd=ROOT, env=env, text=True)) for _ in range(3)]
            self.assertEqual([r['new_analyses'] for r in results], [1, 1, 0])
            self.assertEqual(results[-1]['validated_cached_results'], 2)
            self.assertEqual(len(list((root/'results').glob('*.json'))), 2)

    def test_semantically_changed_stations_rejected_even_with_updated_file_receipt(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            path = self.plan(root)
            value = read(path)
            data = list(rows(root/'stations.jsonl'))
            data[0]['bin_end_m'] = 100
            (root/'stations.jsonl').unlink()
            write_rows(root/'stations.jsonl', data)
            value['stations'] = entry(root/'stations.jsonl')
            path.unlink()
            write(path, value)
            with self.assertRaisesRegex(ValueError, 'Station'):
                validate_plan(path)


if __name__ == '__main__':
    unittest.main()
