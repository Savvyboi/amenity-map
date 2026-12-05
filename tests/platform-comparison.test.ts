import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { Dataset } from '../src/contracts.ts';
import {
  amenityComparisonValue, comparisonRange, comparisonScale, comparisonYears,
  matchingComparisonMeasures, platformComparisonMeasures, platformComparisonValue,
} from '../src/platform/comparison-data.ts';
import { platformDatasetSchema } from '../src/platform/contracts.ts';

const fixture = platformDatasetSchema.parse(JSON.parse(readFileSync('public/data/platform/platform.json', 'utf8')));

test('map comparison shares numeric bounds and gives missing data no colour value', () => {
  assert.deepEqual(comparisonScale(comparisonRange([null, 0, 12]), comparisonRange([-5, 20, null]), 'persons'), [-5, 20]);
  assert.deepEqual(comparisonScale(comparisonRange([17, null]), comparisonRange([83]), '%'), [0, 100]);
  assert.deepEqual(comparisonScale(null, comparisonRange([2000, 2000]), '€/year'), [2000, 2000]);
  assert.equal(comparisonScale(null, null, '/100'), null);
});

test('map comparison offers only measures with the same raw unit across panes', () => {
  const options = [
    { id: 'employment', unit: '%', label: 'Employment' },
    { id: 'green', unit: '%', label: 'Green area' },
    { id: 'income', unit: '€/year', label: 'Income' },
    { id: 'employment', unit: '/100', label: 'Employment score' },
    { id: 'unknown', unit: '', label: 'Unknown unit' },
  ];
  assert.deepEqual(matchingComparisonMeasures(options[0], options), options.slice(0, 2));
  assert.deepEqual(matchingComparisonMeasures(options[4], options), [options[4]]);
});

test('map comparison uses raw historic observations and leaves missing years empty', () => {
  const area = fixture.features.find(feature => feature.domain === 'atlas')!;
  const metrics = fixture.metrics.filter(metric => metric.domain === 'atlas');
  const income = platformComparisonMeasures(metrics, [area], 'en', 'Quality').find(metric => metric.id === 'atlas_income');
  assert.ok(income);
  assert.deepEqual(comparisonYears([area], income), [2024, 2022, 2020]);
  assert.equal(platformComparisonValue(area, income, null, metrics, {}), area.metrics.atlas_income);
  assert.equal(platformComparisonValue(area, income, 2020, metrics, {}), area.years!['2020'].atlas_income);
  assert.equal(platformComparisonValue(area, income, 2019, metrics, {}), null);
  assert.equal(platformComparisonValue({ ...area, years: { '2020': { atlas_income: 0 } } }, income, 2020, metrics, {}), 0);
});

test('Livability comparison leaves observed standalone measures in native units without a composite', () => {
  const area = fixture.features.find(feature => feature.tier === 'core')!;
  const input = fixture.metrics.find(metric => metric.id === 'jj_mix')!;
  const metrics = [
    { ...input, id: 'walk_distance', default_weight: 0, unit: 'm' },
    { ...input, coverage_pct: 0 },
  ];
  const row = { ...area, metrics: { walk_distance: 0, jj_mix: null } };
  const measures = platformComparisonMeasures(metrics, [row], 'en', 'Quality');
  assert.deepEqual(measures.map(measure => measure.id), ['walk_distance', 'jj_mix']);
  assert.equal(platformComparisonValue(row, measures[0], null, metrics, {}), 0);
  assert.equal(platformComparisonValue(row, { id: '', label: 'Quality', unit: '/100' }, null, metrics, { walk_distance: 1 }), null);
});

test('map comparison retains coverage tiers and distinguishes zero access from unmeasured land', () => {
  const metrics = fixture.metrics.filter(metric => metric.domain === 'livability');
  const core = fixture.features.find(feature => feature.tier === 'core')!;
  const enriched = fixture.features.find(feature => feature.tier === 'enriched')!;
  assert.ok(platformComparisonMeasures(metrics, [enriched], 'en', 'Quality').some(measure => measure.metric?.enriched_only));
  assert.ok(platformComparisonMeasures(metrics, [core], 'en', 'Quality').every(measure => !measure.metric?.enriched_only));
  const cell = {
    type: 'Feature' as const, id: 'area', geometry: { type: 'Polygon' as const, coordinates: [] },
    properties: {
      cell_id: 'area', municipality_code: '853', score: 0, band: 'poor' as const, land_context: 'residential_mixed' as const,
      quality: 'complete' as const, oasis_eligible: false, category_scores: { groceries: 0, errands: .65 },
    },
  };
  const dataset = { details: {} } as Dataset;
  assert.equal(amenityComparisonValue(cell, dataset, ''), 0);
  assert.equal(amenityComparisonValue(cell, dataset, 'groceries'), 0);
  assert.equal(amenityComparisonValue(cell, dataset, 'errands'), 65);
  assert.equal(amenityComparisonValue(cell, dataset, 'health'), null);
  assert.equal(amenityComparisonValue({ ...cell, properties: { ...cell.properties, land_context: 'water' } }, dataset, ''), null);
});
