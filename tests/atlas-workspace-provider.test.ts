import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { createAtlasDataProvider } from '../src/atlas-workspace/provider.ts';
import { createAtlasWorkspace } from '../src/atlas-workspace/workspace.ts';
import { memoryStorageAdapter, exportState, emptyState } from '../src/atlas-workspace/storage.ts';
import { nativeObservation, validateNativeDataset } from '../src/atlas-workspace/native.ts';
import { codebookSchema, detailAreaSchema, metricSchema } from '../src/atlas-workspace/contracts.ts';
import { similarityPair } from '../src/atlas-workspace/analytics.ts';
import { valuesAtYear, industryProfile } from '../src/atlas-workspace/analytics.ts';

const directory = path.resolve('public/data/atlas-extended/releases/atlas-extended-ffbe7ca2afd3ab528d0d');
const manifestBody = readFileSync(path.join(directory, 'manifest.json'));
const manifest = JSON.parse(manifestBody.toString('utf8'));
const digest = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
function source() {
  const requests: string[] = [];
  const fetcher = async (input: string | URL | Request) => {
    const url = new URL(String(input)); requests.push(url.pathname);
    return new Response(readFileSync(path.join(directory, decodeURIComponent(url.pathname.split('/release/')[1]))));
  };
  const options = { manifest: { url: 'https://atlas.test/release/manifest.json', bytes: manifestBody.length, sha256: digest(manifestBody) }, expectedGeometryRelease: manifest.geometry_binding.release_id, fetch: fetcher as typeof fetch };
  return { options, requests };
}
test('real release loads all 3018 postal identities with strict 104-field metadata', async () => {
  const { options, requests } = source(); const provider = await createAtlasDataProvider(options);
  const [summary, book, hierarchy] = await Promise.all([provider.getSummary(), provider.getCodebook(), provider.getHierarchy()]);
  assert.equal(summary.areas.length, 3018); assert.equal(book.metrics.length, 104); assert.equal(hierarchy.subregions.length, 69);
  assert.ok(book.metrics.every(m => m.direction === 'neutral' && m.default_weight === 0));
  const [detail, again] = await Promise.all([provider.getDetail('20100'), provider.getDetail('20100')]);
  assert.deepEqual(detail, again); assert.equal(detail.metrics.atlas_population, 31156); assert.equal(detail.timeseries.atlas_population['2024'], 31156);
  assert.deepEqual(Object.keys(detail.timeseries.atlas_population), Array.from({ length: 15 }, (_, i) => String(2010 + i)));
  assert.equal(requests.filter(p => p.endsWith('/municipalities/853.json')).length, 1);
  assert.equal(detail.quality_index, null);
  const historical = valuesAtYear(detail, 2010, book.metrics);
  assert.equal(historical.atlas_population, detail.timeseries.atlas_population['2010']);
  assert.equal(historical.paavo_he_miehet, null);
  assert.ok(Object.values(valuesAtYear(detail, 2009, book.metrics)).every(v => v === null));
  const industries = industryProfile(detail, book.metrics);
  assert.equal(industries.length, 22);
  assert.ok(industries.every(i => i.share_pct === null || i.share_pct >= 0 && i.share_pct <= 100));
  const model = await provider.getSimilarityModel();
  for (const similar of detail.similar_areas) {
    const other = await provider.getDetail(similar.pno), pair = similarityPair(detail.metrics, other.metrics, model);
    assert.equal(pair?.score, similar.score); assert.equal(pair?.shared_metrics, similar.shared_metrics);
  }
  await assert.rejects(provider.getDetail('00002'), /Unknown/); await assert.rejects(provider.getDetail('100'), /five|Invalid|string|pattern/i);
  const pendingCachedRead = provider.getCodebook(); provider.destroy();
  await assert.rejects(pendingCachedRead, /destroyed/);
  await assert.rejects(provider.getSummary(), /destroyed/);
});
test('all detail shards satisfy mirrored schemas and preserve summary observations', async () => {
  const book = codebookSchema.parse(JSON.parse(readFileSync(path.join(directory, 'codebook.json'), 'utf8')));
  let areas = 0;
  for (const file of Object.values(manifest.details_by_municipality) as string[]) {
    const shard = JSON.parse(readFileSync(path.join(directory, file), 'utf8'));
    for (const value of shard.areas) { const area = detailAreaSchema.parse(value); areas++; assert.equal(Object.keys(area.metrics).length, book.metrics.length); }
  }
  assert.equal(areas, 3018);
  for (const bad of [{ ...book.metrics[0], extra: true }, { ...book.metrics[0], p05: Infinity }, { ...book.metrics[0], coverage_pct: -1 }, { ...book.metrics[0], boundary_year: 2022 }]) assert.equal(metricSchema.safeParse(bad).success, false);
});
test('manifest and artifact hash, byte and geometry pins reject incompatible inputs', async () => {
  const { options } = source();
  await assert.rejects(createAtlasDataProvider({ ...options, manifest: { ...options.manifest, sha256: '0'.repeat(64) } }), /SHA-256/);
  await assert.rejects(createAtlasDataProvider({ ...options, expectedGeometryRelease: 'other' }), /geometry/);
  await assert.rejects(createAtlasDataProvider({ ...options, manifest: { ...options.manifest, bytes: options.manifest.bytes - 1 } }), /byte/);
  const provider = await createAtlasDataProvider({ ...options, fetch: (async (input: string | URL | Request) => String(input).endsWith('manifest.json') ? new Response(manifestBody) : new Response('{}')) as typeof fetch });
  await assert.rejects(provider.getCodebook(), /byte/); provider.destroy();
  const malformed = { ...manifest, artifacts: [{ ...manifest.artifacts[0], url: '../escape.json' }, ...manifest.artifacts.slice(1)] };
  const bytes = Buffer.from(JSON.stringify(malformed));
  await assert.rejects(createAtlasDataProvider({ ...options, manifest: { ...options.manifest, bytes: bytes.length, sha256: digest(bytes) }, fetch: (async () => new Response(bytes)) as typeof fetch }), /escapes/);
});
test('native source queries preserve classifications, all facets, suppression and negative migration', async () => {
  const { options } = source(), provider = await createAtlasDataProvider(options);
  const [price] = await provider.getNative('prices_postal'); assert.ok(price.id.includes('postinumeroalue_4_20220101'));
  assert.throws(() => nativeObservation(price, { postinumeroalue_4_20220101: '20100', timeperiod_y: '2024' }), /every/);
  const [vital] = await provider.getNative('vital');
  const observation = nativeObservation(vital, { timeperiod_y: '2025', alue_23_20260101: 'KU853', contentscode: 'muutl-vaesto' });
  assert.ok(observation && observation.value! > 200000);
  const tiny = { class: 'dataset', id: ['contentscode'], size: [2], dimension: { contentscode: { category: { index: ['negative', 'missing'] } } }, value: [-1, null] };
  assert.equal(nativeObservation(tiny, { contentscode: 'negative' })?.value, -1); assert.equal(nativeObservation(tiny, { contentscode: 'missing' })?.value, null);
  assert.throws(() => validateNativeDataset({ ...tiny, value: [1] }), /Truncated/);
  provider.destroy();
});
test('headless workspace searches both official languages, persists and callbacks use the existing map identity', async () => {
  const { options } = source(), provider = await createAtlasDataProvider(options), adapter = memoryStorageAdapter(), selections: unknown[] = [];
  const workspace = await createAtlasWorkspace({ provider, locale: 'en', storageAdapter: adapter, onSelect: value => selections.push(value) });
  assert.ok(workspace.search('Åbo').some(a => a.pno === '20100'));
  assert.equal(workspace.search('20100')[0].pno, '20100');
  assert.ok(workspace.search('Mariehamn').some(a => a.pno === '22100'));
  workspace.select('20100'); assert.deepEqual(selections[0], { domain: 'atlas', featureId: 'atlas:20100', municipalityCode: '853' });
  await workspace.toggleFavorite('20100'); await workspace.setNote('20100', 'Åbo'); await workspace.toggleShortlist('20100');
  await workspace.savePreset({ id: 'zero', name: 'Zero', filters: { atlas_population: { min: 0 } } });
  const exported = workspace.export(); workspace.destroy();
  const reloaded = await createAtlasWorkspace({ provider, locale: 'sv', storageAdapter: adapter });
  assert.equal(reloaded.getState().notes['20100'], 'Åbo'); assert.deepEqual(reloaded.getState().favorites, ['20100']);
  assert.ok(reloaded.rank('atlas_population', { atlas_population: { min: 0, max: 0 } }).every(r => r.area.metrics.atlas_population === 0));
  const comparison = await reloaded.compare(['00100', '20100']); assert.ok(comparison.pairs[0].metrics.every(m => m.winner === 'tie'));
  const bad = { ...emptyState(), favorites: ['00002'] }; assert.throws(() => reloaded.import(exportState(bad)), /Unknown/);
  assert.throws(() => reloaded.import(exported.replace('"version": 1', '"version": 9')));
  reloaded.destroy(); provider.destroy();
});
