import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { compareValues, normalizeMetric, qualityIndex } from '../src/platform/engine.ts';
import { platformDatasetSchema } from '../src/platform/contracts.ts';
import type { PlatformMetric } from '../src/platform/contracts.ts';
import { loadPlatformDataset } from '../src/platform/data.ts';

const metric = (id: string, options: Partial<PlatformMetric> = {}): PlatformMetric => ({
  id, domain: 'atlas', labels: { fi: id, en: id, sv: id }, unit: '%',
  direction: 'higher_is_better', default_weight: 1, p05: 10, p95: 90,
  source: { name: 'Fixture', url: 'https://example.com/', license: 'CC0' }, ...options,
});
const fixture = () => JSON.parse(readFileSync('public/data/platform/platform.json', 'utf8'));

test('normalization clips extremes, respects direction, and avoids invalid ranges', () => {
  assert.equal(normalizeMetric(-100, metric('test')), 0);
  assert.equal(normalizeMetric(1000, metric('test')), 100);
  assert.equal(normalizeMetric(30, metric('test', { direction: 'lower_is_better' })), 75);
  assert.equal(normalizeMetric(1, metric('test', { p05: 1, p95: 1 })), 50);
  assert.equal(normalizeMetric(null, metric('test')), null);
  assert.equal(normalizeMetric(40, metric('test', { p05: null })), null);
  assert.equal(normalizeMetric(Infinity, metric('test')), null);
});

test('quality index requires 50% weight coverage and renormalizes missing values', () => {
  const metrics = [metric('aa'), metric('bb'), metric('cc', { default_weight: 2 })];
  assert.equal(qualityIndex({ aa: 90, bb: null, cc: null }, metrics), null);
  assert.equal(qualityIndex({ aa: 90, bb: 50, cc: null }, metrics), 75);
  assert.equal(qualityIndex({ aa: 90, bb: 50, cc: null }, metrics, { cc: 0 }), 75);
  assert.equal(qualityIndex({ aa: 90 }, metrics, { aa: 0, bb: 0, cc: 0 }), null);
  assert.equal(qualityIndex({ aa: 0 }, [metric('aa', { direction: 'neutral' })]), null);
});

test('enriched metrics are excluded before core-tier scoring, preserving comparability', () => {
  const core = metric('aa', { domain: 'livability', p05: 0, p95: 100 });
  const extra = metric('bb', { domain: 'livability', enriched_only: true, default_weight: 10 });
  const active = [core, extra].filter(m => !m.enriched_only);
  assert.equal(qualityIndex({ aa: 72, bb: null }, active), 72);
});

test('comparison respects 0.5% tolerance, missing data and metric direction', () => {
  assert.equal(compareValues(100, 100.4, 'higher_is_better'), 'tie');
  assert.equal(compareValues(100, 101, 'higher_is_better'), 'b');
  assert.equal(compareValues(100, 101, 'lower_is_better'), 'a');
  assert.equal(compareValues(100, null, 'higher_is_better'), 'tie');
  assert.equal(compareValues(0, 1, 'higher_is_better'), 'b');
  assert.equal(compareValues(100, 101, 'neutral'), 'tie');
});

test('generated fixture validates and preserves postal IDs, provenance and nulls', () => {
  const data = platformDatasetSchema.parse(fixture());
  assert.equal(data.publication_state, 'fixture');
  assert.equal(data.features.filter(f => f.domain === 'atlas').length, 50);
  assert.equal(data.features.filter(f => f.domain === 'livability').length, 60);
  assert.equal(data.features.find(f => f.pno === '20100')?.names.sv, 'Åbo centrum');
  assert.equal(data.features.find(f => f.pno === '00002')?.metrics.atlas_population, null);
  assert.ok(data.features.filter(f => f.tier === 'core').every(f => data.metrics.filter(m => m.enriched_only).every(m => f.metrics[m.id] === null)));
});

test('cross-domain metrics, duplicate IDs, non-finite numbers and open rings fail validation', () => {
  for (const mutate of [
    (data: ReturnType<typeof fixture>) => { data.features[0].metrics.jj_mix = 4; },
    (data: ReturnType<typeof fixture>) => { data.features[1].id = data.features[0].id; },
    (data: ReturnType<typeof fixture>) => { data.features[0].metrics.atlas_income = Infinity; },
    (data: ReturnType<typeof fixture>) => { data.features[0].geometry.coordinates[0].pop(); },
    (data: ReturnType<typeof fixture>) => { data.features.find((f: { tier: string }) => f.tier === 'core').metrics.vis_fr = 0; },
  ]) {
    const data = fixture(); mutate(data);
    assert.equal(platformDatasetSchema.safeParse(data).success, false);
  }
});

test('static loader validates contents and omits credentials', async () => {
  let init: RequestInit | undefined;
  const data = await loadPlatformDataset('https://example.com/data/platform.json', undefined, (async (_url, options) => {
    init = options;
    return new Response(JSON.stringify(fixture()));
  }) as typeof fetch);
  assert.equal(data.publication_state, 'fixture');
  assert.equal(init?.credentials, 'omit');
  await assert.rejects(loadPlatformDataset('file:///tmp/private.json'), /Unsupported/);
  await assert.rejects(loadPlatformDataset('https://example.com/data.json', undefined, (async () => new Response('{}')) as typeof fetch));
  await assert.rejects(loadPlatformDataset('https://example.com/data.json', undefined, (async () => new Response('{}', { headers: { 'content-length': '5000001' } })) as typeof fetch), /budget/);
});
