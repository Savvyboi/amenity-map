import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { PMTiles, ResolvedValueCache } from 'pmtiles';
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { createExpression } from '@maplibre/maplibre-gl-style-spec';
import { PinnedRangeSource, acquireVectorProtocol, vectorScoreExpression } from '../src/platform/vector.ts';
import { qualityIndex, normalizeMetric } from '../src/platform/engine.ts';
import { loadPlatformDataset, loadPlatformMunicipality, loadPlatformRowEvidence } from '../src/platform/data.ts';
import { createDataServer } from '../scripts/serve-platform-data.mjs';
import type { PlatformMetric, PlatformVectorSource } from '../src/platform/contracts.ts';
import { createAtlasDataProvider } from '../src/atlas-workspace/provider.ts';
import { applyAtlasHistory } from '../src/platform/atlas-history.ts';

test('range fetches call the supplied fetch function without a source-object receiver', async () => {
  const fetcher = async function(this: unknown): Promise<Response> {
    assert.equal(this, undefined, 'Browser fetch rejects a non-Window receiver');
    return new Response(new Uint8Array(10), { status: 206, headers: { 'content-range': 'bytes 0-9/100', 'content-length': '10' } });
  } as typeof fetch;
  const source = new PinnedRangeSource({ url: 'https://test.example/a.pmtiles', bytes: 100, sha256: 'a'.repeat(64) }, fetcher);
  const result = await source.getBytes(0, 10);
  assert.equal(result.data.byteLength, 10);
  source.destroy();
});

test('a transient range network failure retries once without relaxing range pins', async () => {
  let attempts = 0;
  const fetcher = (async (_input: unknown, init: RequestInit) => {
    attempts++;
    assert.equal(new Headers(init.headers).get('range'), 'bytes=0-9');
    if (attempts === 1) throw new TypeError('Failed to fetch');
    return new Response(new Uint8Array(10), { status: 206, headers: { 'content-range': 'bytes 0-9/100', 'content-length': '10' } });
  }) as typeof fetch;
  const source = new PinnedRangeSource({ url: 'https://test.example/a.pmtiles', bytes: 100, sha256: 'a'.repeat(64) }, fetcher);
  assert.equal((await source.getBytes(0, 10)).data.byteLength, 10);
  assert.equal(attempts, 2);
  assert.equal(source.requests, 1);
  source.destroy();
});

test('persistent range network failures stop after two attempts and abort cancels retry backoff', async () => {
  let attempts = 0;
  const fetcher = (async () => { attempts++; throw new TypeError('Failed to fetch'); }) as typeof fetch;
  const pin = { url: 'https://test.example/a.pmtiles', bytes: 100, sha256: 'a'.repeat(64) };
  const failed = new PinnedRangeSource(pin, fetcher);
  await assert.rejects(failed.getBytes(0, 10), /Failed to fetch/);
  assert.equal(attempts, 2);
  failed.destroy();
  attempts = 0;
  const aborted = new PinnedRangeSource(pin, fetcher);
  const pending = aborted.getBytes(0, 10);
  const assertion = assert.rejects(pending, /abort/i);
  await new Promise<void>(resolve => setImmediate(resolve));
  aborted.destroy();
  await assertion;
  assert.equal(attempts, 1);
  assert.equal(aborted.requests, 0);
});

test('strict range source cancels ignored ranges and rejects malformed partial responses', async () => {
  for (const [status, headers] of [[200, {}], [206, { 'content-range': 'bytes 0-9/999', 'content-length': '10' }], [206, { 'content-range': 'bytes 0-9/100', 'content-length': '10', 'content-encoding': 'gzip' }]] as const) {
    let cancelled = false;
    let attempts = 0;
    const fetcher = (async () => { attempts++; return new Response(new ReadableStream({ cancel() { cancelled = true; } }), { status, headers }); }) as typeof fetch;
    const source = new PinnedRangeSource({ url: 'https://test.example/a.pmtiles', bytes: 100, sha256: 'a'.repeat(64) }, fetcher);
    await assert.rejects(source.getBytes(0, 10)); assert.equal(cancelled, true); assert.equal(source.bytes, 0); assert.equal(attempts, 1, 'Invalid HTTP/range responses must never be retried');
  }
});

test('the pinned Atlas sidecar joins real history to existing map areas without current-value backfill', async () => {
  const fetcher = (async (input: string | URL | Request) => new Response(await readFile(resolve('public', '.' + new URL(String(input)).pathname)))) as typeof fetch;
  const data = await loadPlatformDataset('https://platform.test/data/platform-live/candidate.json', undefined, fetcher, '853');
  const pin = data.atlasWorkspace!;
  const provider = await createAtlasDataProvider({ manifest: pin.manifest, expectedGeometryRelease: pin.geometry_release_id, fetch: fetcher });
  try {
    const row = data.features.find(f => f.pno === '20100')!, detail = await provider.getDetail('20100');
    applyAtlasHistory(row, detail);
    assert.equal(Object.keys(row.years!).length, 15);
    assert.deepEqual(Object.keys(row.years!).sort(), Array.from({ length: 15 }, (_, i) => String(2010 + i)));
    assert.equal(row.years!['2010'].atlas_population, detail.timeseries.atlas_population['2010']);
    assert.notEqual(row.years!['2010'].atlas_population, row.metrics.atlas_population);
    assert.equal(row.years!['1990'], undefined);
    assert.throws(() => applyAtlasHistory({ ...row, pno: '00100' }, detail), /identity/);
  } finally { provider.destroy(); }
});

test('vector expressions preserve real zero, missing values, direction, core exclusion and text-engine parity', () => {
  const m = (id: string, direction: PlatformMetric['direction'] = 'higher_is_better', extra = {}): PlatformMetric => ({ id, domain: 'livability', labels: { fi: id, en: id, sv: id }, unit: '', direction, default_weight: 1, p05: 0, p95: 100, source: { name: 'Test', url: 'https://example.org', license: 'Test' }, ...extra });
  const metrics = [m('aa'), m('bb', 'lower_is_better'), m('cc', 'neutral'), m('dd', 'higher_is_better', { enriched_only: true })];
  for (const core of [true, false]) for (const values of [{}, { aa: 0 }, { aa: 0, bb: 0 }, { aa: 32, bb: 93, dd: 75 }, { cc: 50 }]) for (const selected of [null, 'aa', 'bb', 'cc', 'dd']) {
    const expression = createExpression(vectorScoreExpression(metrics, selected, {}, core), 'layers[0].paint.fill-opacity');
    assert.equal(expression.result, 'success', JSON.stringify(expression.value));
    if (expression.result !== 'success') continue;
    const active = metrics.filter(m => !core || !m.enriched_only), metric = active.find(m => m.id === selected);
    const expected = selected ? metric ? normalizeMetric(values[selected as keyof typeof values], metric.direction === 'neutral' ? { ...metric, direction: 'higher_is_better' } : metric) : null : qualityIndex(values as Record<string, number>, active);
    const actual = expression.value.evaluate({ zoom: 12 }, { type: 3, properties: values });
    if (expected === null) assert.equal(actual, -1);
    else assert.ok(Math.abs(actual - expected) < 1e-9, JSON.stringify({ actual, expected, core, values, selected }));
  }
});

test('vector composite cannot be activated by weighting an observed Livability measure', () => {
  const metric: PlatformMetric = {
    id: 'walk_distance', domain: 'livability', labels: { fi: 'Distance', en: 'Distance', sv: 'Distance' },
    unit: 'm', direction: 'lower_is_better', default_weight: 0, p05: 0, p95: 100,
    source: { name: 'Test', url: 'https://example.org', license: 'Test' },
  };
  const weights = { walk_distance: 1 };
  const feature = { type: 3 as const, properties: { walk_distance: 10 } };
  for (const [selected, expected] of [[null, -1], [metric.id, 90]] as const) {
    const expression = createExpression(vectorScoreExpression([metric], selected, weights, true), 'layers[0].paint.fill-opacity');
    assert.equal(expression.result, 'success', JSON.stringify(expression.value));
    if (expression.result === 'success') assert.equal(expression.value.evaluate({ zoom: 12 }, feature), expected);
  }
});

test('the vector beta score requires each source even at zero custom weight', () => {
  const metric = (id: string, default_weight: number): PlatformMetric => ({
    id, domain: 'livability', labels: { fi: id, en: id, sv: id }, unit: '',
    direction: 'higher_is_better', default_weight, index_required: true, p05: 0, p95: 15,
    source: { name: 'Test', url: 'https://example.org', license: 'Test' },
  });
  const metrics = [metric('walking', .5), metric('morning', .25), metric('evening', .25)];
  const overrides: Record<string, number>[] = [{}, { evening: 0 }];
  const samples: Record<string, number>[] = [{ walking: 8, morning: 0, evening: 12 }, { walking: 8, morning: 0 }, { walking: 0, morning: 0, evening: 0 }];
  for (const weights of overrides) {
    const expression = createExpression(vectorScoreExpression(metrics, null, weights, true), 'layers[0].paint.fill-opacity');
    assert.equal(expression.result, 'success', JSON.stringify(expression.value));
    if (expression.result !== 'success') continue;
    for (const observed of samples) {
      assert.equal(expression.value.evaluate({ zoom: 12 }, { type: 3, properties: observed }), qualityIndex(observed, metrics, weights) ?? -1);
    }
  }
});

test('protocol is lazy, reference counted, bounded to active archives and aborts teardown', async () => {
  let added = 0, removed = 0;
  const registry = { addProtocol() { added++; }, removeProtocol() { removed++; } };
  assert.equal(added, 0);
  const first = acquireVectorProtocol(registry), second = acquireVectorProtocol(registry);
  assert.equal(added, 1);
  const ref = { url: 'https://test.example/one.pmtiles', bytes: 100, sha256: 'a'.repeat(64) } as PlatformVectorSource;
  first.use(ref); second.use(ref); first.destroy(); assert.equal(removed, 0);
  second.destroy(); assert.equal(removed, 1);
  second.destroy(); assert.equal(removed, 1);
});

test('all real city ranges decode both native resolutions with CORS/cache and no whole-archive transfer', async () => {
  const { server, requests } = createDataServer();
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as { port: number }).port, origin = `http://127.0.0.1:${port}`;
  try {
    let data = await loadPlatformDataset(`${origin}/data/platform-live/candidate.json`, undefined, fetch, '853');
    const domain = data.catalog!.manifest.domains.find(d => d.domain === 'livability')!;
    assert.equal(domain.vector_tiles!.length, 20);
    for (const ref of domain.vector_tiles!) {
      data = await loadPlatformMunicipality(data, ref.municipality_code, undefined, fetch, 'h3_r8');
      assert.ok(data.features.filter(f => f.domain === 'livability').every(f => !f.geometry && f.center));
      const source = new PinnedRangeSource({ ...ref, url: new URL(ref.url, data.catalog!.manifestUrl).href });
      const cache = new ResolvedValueCache(32), archive = new PMTiles(source, cache);
      for (const z of [8, 11, 12, 14]) {
        const resolution = z < 12 ? 'h3_r8' : 'h3_r9';
        data = await loadPlatformMunicipality(data, ref.municipality_code, undefined, fetch, resolution);
        const rows = data.features.filter(f => f.domain === 'livability'), center = rows[0].center!;
        const x = Math.floor((center[0] + 180) / 360 * 2 ** z), y = Math.floor((1 - Math.asinh(Math.tan(center[1] * Math.PI / 180)) / Math.PI) / 2 * 2 ** z);
        const tile = await archive.getZxy(z, x, y); assert.ok(tile);
        const layer = new VectorTile(new PbfReader(tile.data)).layers.livability;
        assert.ok(layer.length > 0);
        for (let i = 0; i < layer.length; i++) {
          const props = layer.feature(i).properties;
          assert.equal(props.res, z < 12 ? 8 : 9);
          if (!ref.evidence_index) assert.equal(Object.keys(props).length, 5); // all 17 unmeasured fields absent
          else { assert.equal(props.s_core, undefined); assert.equal(props.s_full, undefined); assert.equal(props.jj_dns, undefined); }
          assert.equal(props.id.toString().slice(0, 3), ref.municipality_code);
        }
        assert.ok(cache.cache.size <= 32); assert.ok(data.catalog!.cache.size <= 16);
      }
      assert.ok(source.bytes < ref.bytes, `${ref.municipality_code}: partial ranges only`);
      source.destroy(); await assert.rejects(source.getBytes(0, 127), /abort/i);
    }
    const archiveRequests = requests.filter(r => r.path.endsWith('.pmtiles'));
    assert.ok(archiveRequests.length >= 80); assert.ok(archiveRequests.every(r => r.status === 206 && r.range));
    assert.ok(!requests.some(r => /artifacts\/livability-/.test(r.path)), 'large legacy H3 JSON was bypassed');
    const one = data.vectorSources![0], response = await fetch(one.url, { headers: { Range: 'bytes=0-126', Origin: 'http://localhost:4321' } });
    assert.equal(response.status, 206); assert.equal(response.headers.get('content-type'), 'application/vnd.pmtiles');
    assert.equal(response.headers.get('access-control-allow-origin'), '*');
    assert.match(response.headers.get('cache-control')!, /immutable/); assert.match(response.headers.get('access-control-expose-headers')!, /Content-Range/);
    await response.body?.cancel();
    assert.equal((await fetch(one.url)).status, 416);
    data = await loadPlatformMunicipality(data, '853', undefined, fetch, 'h3_r9');
    if (data.vectorSources![0].evidence_index) {
      const row = data.features.find(f => f.domain === 'livability' && f.metrics.evening_departures_h === 0)!;
      assert.ok(row, 'real observed zero stays available');
      await loadPlatformRowEvidence(data, row.id);
      assert.equal(row.sourceContext!.allocated_to_h3, false);
      assert.match(String(row.sourceEvidence!.distance_missing), /censored/);
      assert.equal(data.metrics.find(m => m.id === 'evening_departures_h')!.normalization!.lower_percentile, 2);
      assert.equal(qualityIndex(row.metrics, data.metrics.filter(m => m.domain === 'livability')), null);
    }
  } finally { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); }
});
