import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { test } from 'node:test';
import { compare, filterAreas, fitSimilarityModel, metricPercentiles, normalize, quality, quantile, rankAreas, similarityPair } from '../src/atlas-workspace/analytics.ts';
import type { Metric, SummaryArea } from '../src/atlas-workspace/contracts.ts';
import { messages } from '../src/atlas-workspace/i18n.ts';

const raw = readFileSync('config/atlas-extended-parity.v1.json', 'utf8');
const fixture = JSON.parse(raw) as {
  metrics: Metric[];
  quality_cases: Array<{ values: Record<string, number | null>; weights: Record<string, number>; expected: { score: number | null; coverage: number } }>;
  compare_cases: Array<[number | null, number | null, Metric['direction'], 'a' | 'b' | 'tie']>;
  rows: SummaryArea[];
};
test('Python and TypeScript scoring, percentiles and similarity have numerical parity', () => {
  const python = path.resolve('.venv/Scripts/python.exe');
  const expected = JSON.parse(execFileSync(python, ['-m', 'pipeline.atlas_extended.parity'], { input: raw, encoding: 'utf8' }));
  const model = fitSimilarityModel(fixture.rows, ['aa', 'bb', 'cc', 'nn']);
  const actual = {
    quality: fixture.quality_cases.map(c => quality(c.values, fixture.metrics, c.weights)),
    normalize: fixture.metrics.map(m => [null, -100, 0, .05, 5, 50, 100, 1000].map(v => normalize(v, m))),
    compare: fixture.compare_cases.map(c => compare(c[0], c[1], c[2])),
    percentiles: metricPercentiles(fixture.rows, 'bb'), quantiles: [0, .05, .5, .95, 1].map(q => quantile([null, 1, 1, 3], q)),
    similarity_model: model,
    similarity_pairs: fixture.rows.flatMap(a => fixture.rows.map(b => similarityPair(a.metrics, b.metrics, model))),
  };
  const near = (a: unknown, b: unknown): void => {
    if (typeof a === 'number' && typeof b === 'number') { assert.ok(Math.abs(a - b) <= 1e-12, `${a} differs from ${b}`); return; }
    if (a !== null && b !== null && typeof a === 'object' && typeof b === 'object') {
      assert.deepEqual(Object.keys(a).sort(), Object.keys(b).sort());
      for (const k of Object.keys(a)) near((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]); return;
    }
    assert.deepEqual(a, b);
  };
  near(actual, expected);
  fixture.quality_cases.forEach(c => assert.deepEqual(quality(c.values, fixture.metrics, c.weights), c.expected));
  assert.deepEqual(actual.compare, fixture.compare_cases.map(c => c[3]));
});
test('quality rejects invalid weights and normalization retains nulls', () => {
  for (const weight of [-.1, 1.1, NaN, Infinity]) assert.throws(() => quality({ aa: 20 }, fixture.metrics, { aa: weight }));
  assert.equal(normalize(Infinity, fixture.metrics[0]), null);
  assert.equal(normalize(null, fixture.metrics[0]), null);
  assert.equal(normalize(5, { ...fixture.metrics[0], p05: 9, p95: 1 }), null);
});
test('filters exclude null, preserve zero and reject invalid ranges; ranks use stable ties', () => {
  assert.deepEqual(filterAreas(fixture.rows, { aa: { min: 0, max: 0 } }).map(a => a.pno), ['00100']);
  assert.throws(() => filterAreas(fixture.rows, { aa: { min: 5, max: 4 } }));
  assert.throws(() => filterAreas(fixture.rows, { aa: { min: Infinity } }));
  const ranked = rankAreas(fixture.rows, { id: 'bb', direction: 'neutral' });
  assert.deepEqual(ranked.map(r => [r.area.pno, r.rank]), [['00120', 1], ['00130', 2], ['00140', 2], ['00100', 4]]);
  assert.equal(rankAreas(fixture.rows, { id: 'bb', direction: 'lower_is_better' })[0].area.pno, '00100');
  assert.equal(similarityPair(fixture.rows[0].metrics, fixture.rows[4].metrics, fitSimilarityModel(fixture.rows, ['aa', 'bb'])), null);
});
test('FI EN SV workspace text has key parity and no missing messages', () => {
  for (const locale of ['en', 'sv'] as const) assert.deepEqual(Object.keys(messages[locale]).sort(), Object.keys(messages.fi).sort());
  for (const dictionary of Object.values(messages)) for (const value of Object.values(dictionary)) assert.ok(value.trim());
});
