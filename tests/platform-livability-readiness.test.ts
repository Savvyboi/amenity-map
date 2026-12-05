import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PlatformMetric, PlatformRelease } from '../src/platform/contracts.ts';
import type { LoadedPlatformDataset, PlatformRow } from '../src/platform/data.ts';
import { summarizeLivability } from '../src/platform/livability-readiness.ts';

const names = { en: 'Turku', fi: 'Turku', sv: 'Åbo' };
const metric: PlatformMetric = {
  id: 'walk', domain: 'livability', labels: names, unit: 'min', direction: 'lower_is_better',
  default_weight: 0, p05: 0, p95: 15, source: { name: 'Test source', url: 'https://example.com/', license: 'CC0' },
};
const cell: PlatformRow = {
  id: '853:1', domain: 'livability', municipality_code: '853', names, spatial_resolution: 'h3_r8',
  tier: 'core', metrics: { walk: 0, lighting: null, photos: null },
};
const domain: PlatformRelease['domains'][number] = {
  domain: 'livability', publication_state: 'development', feature_count: 600, municipality_codes: ['853', '091'],
  limitations: [], artifacts: [],
};
const release = 'test-livability';
const generatedAt = '2026-11-24T00:00:00Z';
const dataset: LoadedPlatformDataset = {
  schema_version: 1, publication_state: 'development', generated_at: generatedAt, limitations: [],
  domainCoverage: { livability: domain },
  catalog: {
    manifestUrl: 'https://example.com/manifest.json', cache: new Map(),
    manifest: { schema_version: 1, kind: 'platform_release', release_id: release, generated_at: generatedAt, domains: [domain] },
  },
  loadedMunicipalityCode: '853', loadedResolution: 'h3_r8',
  features: [cell, { ...cell, id: '853:2', metrics: { walk: null, lighting: null, photos: null } }],
  metrics: [metric, { ...metric, id: 'lighting' }, { ...metric, id: 'photos', enriched_only: true, default_weight: 1 }],
};

test('reports measured zero, missing fields and tier limits without a default score', () => {
  const summary = summarizeLivability(dataset, '853', 'h3_r8');
  assert.equal(summary.release, release);
  assert.equal(summary.municipalityCount, 2);
  assert.equal(summary.cells, 2);
  assert.deepEqual(summary.available.map(({ metric, count }) => [metric.id, count]), [['walk', 1]]);
  assert.deepEqual(summary.missing.map(({ metric }) => metric.id), ['lighting']);
  assert.deepEqual(summary.ineligible.map(({ metric }) => metric.id), ['photos']);
  assert.equal(summary.hasDefaultWeights, false);
  assert.equal(summary.scored, 0);
});

test('withholds old municipality and resolution counts while keeping release footprint', () => {
  assert.equal(summarizeLivability(dataset, null, 'h3_r8').scope, 'select');
  assert.equal(summarizeLivability(dataset, '049', 'h3_r8').scope, 'outside');
  for (const summary of [summarizeLivability(dataset, '091', 'h3_r8'), summarizeLivability(dataset, '853', 'h3_r9')]) {
    assert.equal(summary.scope, 'pending');
    assert.equal(summary.cells, 0);
    assert.equal(summary.available.length, 0);
    assert.equal(summary.municipalityCount, 2);
  }
});
