import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { loadDataset, loadDetailBlock, loadMunicipality, resolveDataUrl } from '../src/data.ts';
import { normaliseSearch, readSelection, writeSelection } from '../src/state.ts';

const publicRoot = new URL('../public/', import.meta.url);
const fetcher: typeof fetch = async input => {
  const url = new URL(String(input));
  const path = new URL(`.${url.pathname}`, publicRoot);
  try { return new Response(new Uint8Array(await readFile(fileURLToPath(path))), { status: 200 }); }
  catch { return new Response('', { status: 404 }); }
};

test('lazy evidence rejects a checksum-valid block missing the requested cell', async () => {
  const data = await loadDataset('https://test.local/data/regions/current.json', new AbortController().signal, fetcher, '091');
  const id = data.cells.features[0].properties.cell_id;
  const name = data.detailIndex![id];
  const body = '{}';
  data.manifest.artifacts[name] = { ...data.manifest.artifacts[name], bytes: Buffer.byteLength(body), sha256: createHash('sha256').update(body).digest('hex') };
  await assert.rejects(loadDetailBlock(data, id, new AbortController().signal, async () => new Response(body)), /missing the requested cell/);
  assert.equal(data.details[id], undefined);
});

test('lazy evidence rejects category drift and withheld sampling even with matching checksums', async () => {
  const data = await loadDataset('https://test.local/data/regions/current.json', new AbortController().signal, fetcher, '851');
  for (const limited of [false, true]) {
    const cell = data.cells.features.find(f => (f.properties.quality === 'limited') === limited)!;
    const id = cell.properties.cell_id, name = data.detailIndex![id];
    const artifact = data.manifest.artifacts[name];
    const original = await (await fetcher(new URL(artifact.url, data.manifestUrl))).json();
    if (limited) original[id].sampling = { count: 1, score_min: 0, score_max: 0, representative_coordinates: [25, 65], residential_building_evidence: 0, method: 'Invalid withheld sample' };
    else original[id].categories.community.score = original[id].categories.community.score === 0 ? 1 : 0;
    const body = JSON.stringify(original);
    data.manifest.artifacts[name] = { ...artifact, bytes: Buffer.byteLength(body), sha256: createHash('sha256').update(body).digest('hex') };
    await assert.rejects(loadDetailBlock(data, id, new AbortController().signal, async () => new Response(body)), limited ? /Limited details/ : /Category details/);
    assert.equal(data.details[id], undefined);
    data.manifest.artifacts[name] = artifact;
  }
});

test('source preview loads 100 ranked municipalities without access scores', async () => {
  const data = await loadDataset('https://test.local/data/source-preview/current.json', new AbortController().signal, fetcher);
  assert.equal(data.municipalities.length, 100);
  assert.equal(data.manifest.kind, 'source_preview');
  assert.equal(data.cells.features.length, 0);
  assert.ok(data.places.length > 0);
  assert.equal(data.municipalities.find(m => m.code === '853')?.names.sv, 'Åbo');
  assert.equal(data.context.features.length, 100);
});

test('fixture has bridge-aware scores, context states and withheld unknown cell', async () => {
  const data = await loadDataset('https://test.local/data/fixture/current.json', new AbortController().signal, fetcher);
  assert.equal(data.cells.features.length, 48);
  assert.equal(data.details['fixture-7-3'].score, null);
  assert.ok(data.details['fixture-2-2'].score! > data.details['fixture-7-2'].score!);
});

test('artifact corruption is rejected before presenting results', async () => {
  const broken: typeof fetch = async (url, init) => {
    const response = await fetcher(url, init);
    if (String(url).endsWith('details.json')) return new Response((await response.text()).replace('fixture-0-0', 'fixture-0-X'));
    return response;
  };
  await assert.rejects(loadDataset('https://test.local/data/fixture/current.json', new AbortController().signal, broken), /checksum/);
});

test('unsupported manifests fail clearly', async () => {
  const incompatible: typeof fetch = async () => new Response('{"schema_version":99}');
  await assert.rejects(loadDataset('https://test.local/current.json', new AbortController().signal, incompatible));
});

test('oversized responses are cancelled while streaming before an unbounded body is consumed', async () => {
  let chunks = 0, cancelled = false;
  const huge: typeof fetch = async () => new Response(new ReadableStream<Uint8Array>({
    pull(controller) { chunks++; if (chunks > 20) controller.close(); else controller.enqueue(new Uint8Array(1_000_000)); },
    cancel() { cancelled = true; },
  }));
  await assert.rejects(loadDataset('https://test.local/huge.json',new AbortController().signal,huge),/size budget/);
  assert.ok(cancelled);
  assert.ok(chunks < 10);
});

test('permalinks preserve host queries, hash and nested paths', () => {
  const url = new URL('https://kotihiiri.eu/nested/page?listing=42#photos');
  const selection = { municipalityCode: '091', cellId: 'fixture-2-3', category: 'community' as const };
  const changed = writeSelection(url, selection);
  assert.equal(changed.pathname, '/nested/page');
  assert.equal(changed.searchParams.get('listing'), '42');
  assert.equal(changed.hash, '#photos');
  assert.equal(url.searchParams.has('amenity.cell'), false);
  assert.deepEqual(readSelection(changed), selection);
});

test('clearing selection removes only map parameters', () => {
  const next = writeSelection(new URL('https://example.com/?amenity.cell=x&theme=dark'), { cellId: null, municipalityCode: null, category: null });
  assert.equal(next.search, '?theme=dark');
});

test('search supports Finnish, Swedish and diacritic-free names', () => {
  assert.equal(normaliseSearch('ÅBO'), 'abo');
  assert.equal(normaliseSearch('HÄMEENLINNA'), 'hameenlinna');
});

test('release paths resolve under a nested asset base', () => {
  assert.equal(resolveDataUrl('releases/v1/manifest.json', 'https://cdn.example.com/maps/data/current.json'), 'https://cdn.example.com/maps/data/releases/v1/manifest.json');
  assert.throws(() => resolveDataUrl('javascript:alert(1)', 'https://example.com'));
});

test('regional catalog pins its cohort and fetches only the selected region, without details', async () => {
  const requested: string[] = [];
  const tracked: typeof fetch = async (input, init) => { requested.push(String(input)); return fetcher(input, init); };
  const data = await loadDataset('https://test.local/data/regions/current.json', new AbortController().signal, tracked, '853');
  assert.equal(data.catalog?.municipalities.length, 100);
  assert.equal(data.catalog?.manifest.population_reference_date, '2025-12-31');
  assert.equal(Object.keys(data.details).length, 0);
  assert.ok(requested.every(url => !url.includes('/details/')));
  assert.ok(requested.every(url => !url.includes('/municipalities/091/')));
  assert.ok(data.cells.features.every(f => ['853','680'].includes(f.properties.municipality_code)));
  const pinned = data.catalog!.manifestUrl;
  requested.length = 0;
  const second = await loadMunicipality(data.catalog!, '680', new AbortController().signal, tracked);
  assert.equal(second.catalog?.manifestUrl, pinned);
  assert.ok(requested.every(url => !url.endsWith('/current.json')));
});

test('regional manifest checksum is enforced before regional artifacts load', async () => {
  const corrupt: typeof fetch = async (input, init) => {
    const response = await fetcher(input, init);
    if (String(input).includes('/regions/releases/') && String(input).endsWith('/manifest.json')) {
      const raw = await response.json(); raw.regions.find((region: { municipality_codes: string[] }) => region.municipality_codes.includes('853')).manifest.sha256 = '0'.repeat(64);
      return new Response(JSON.stringify(raw));
    }
    return response;
  };
  await assert.rejects(loadDataset('https://test.local/data/regions/current.json', new AbortController().signal, corrupt, '853'), /checksum/);
});

test('real coastal, inland and international-border builds load as separate regions', async () => {
  for (const code of ['091', '698', '851']) {
    const requested: string[] = [];
    const tracked: typeof fetch = async (input, init) => { requested.push(String(input)); return fetcher(input, init); };
    const data = await loadDataset('https://test.local/data/regions/current.json', new AbortController().signal, tracked, code);
    assert.deepEqual(data.manifest.pilot_codes, [code]);
    assert.ok(data.cells.features.length > 1000);
    assert.ok(data.cells.features.every(f => f.properties.municipality_code === code));
    assert.equal(Object.keys(data.details).length, 0);
    assert.ok(requested.every(url => !url.includes('/details/')));
    for (const other of ['091','698','851'].filter(c=>c!==code)) assert.ok(requested.every(url=>!url.includes(`/municipalities/${other}/`)));
    if (code === '698') assert.ok((data.manifest.collection_shards?.cells?.length ?? 0) > 1);
    const scored = data.cells.features.find(f => f.properties.quality === 'provisional')!;
    await loadDetailBlock(data, scored.properties.cell_id, new AbortController().signal, tracked);
    assert.equal(data.details[scored.properties.cell_id].population.residents, null);
    if (code === '851') {
      const withheld = data.cells.features.filter(f => f.properties.quality === 'limited');
      assert.ok(withheld.length > 100);
      assert.ok(withheld.every(f=>f.properties.score===null && !Object.keys(f.properties.category_scores!).length && !f.properties.oasis_candidate));
      const id = withheld[0].properties.cell_id;
      await loadDetailBlock(data,id,new AbortController().signal,tracked);
      assert.equal(data.details[id].sampling,undefined);
      assert.deepEqual(data.details[id].categories,{});
    }
  }
});

test('real walking pilot retains 100 municipalities, provisional scores and lazy details', async () => {
  const data = await loadDataset('https://test.local/data/walking-pilot/current.json', new AbortController().signal, fetcher);
  assert.equal(data.manifest.kind, 'walking_pilot');
  assert.equal(data.municipalities.length, 100);
  assert.deepEqual(data.manifest.pilot_codes, ['853', '680']);
  assert.ok(data.cells.features.length > 1000);
  assert.equal(Object.keys(data.details).length, 0);
  assert.ok(data.manifest.sources.some(s => s.provider === 'Suomi.fi PTV' && s.state === 'unavailable'));
  for (const code of ['853', '680']) {
    const cell = data.cells.features.find(f => f.properties.municipality_code === code)!;
    assert.equal(cell.properties.quality, 'provisional');
    assert.equal(cell.properties.oasis_eligible, false);
    await loadDetailBlock(data, cell.properties.cell_id, new AbortController().signal, fetcher);
    const detail = data.details[cell.properties.cell_id];
    assert.equal(detail.score, cell.properties.score);
    assert.ok(detail.sampling!.count >= 1 && detail.sampling!.count <= 4);
    for (const [category, score] of Object.entries(cell.properties.category_scores!)) assert.equal(detail.categories[category as keyof typeof detail.categories]?.score, score);
    assert.equal(detail.population.residents, null);
  }
});

test('real pilot source artifacts preserve exact score bounds and candidate distinction', async () => {
  const data = await loadDataset('https://test.local/data/walking-pilot/current.json', new AbortController().signal, fetcher);
  assert.ok(data.oases!.features.length > 0);
  assert.ok(data.cells.features.some(f => f.properties.score! < 25 && f.properties.land_context === 'residential_mixed'));
  assert.ok(data.cells.features.every(f => f.properties.score !== null && f.properties.score >= 0 && f.properties.score <= 100));
  assert.ok(data.oases!.features.every(o => data.cells.features.some(f => f.properties.cell_id === o.properties.cell_id && f.properties.oasis_candidate)));
});

test('real pilot explanations include destinations across municipal borders', async () => {
  const data = await loadDataset('https://test.local/data/walking-pilot/current.json', new AbortController().signal, fetcher);
  const representatives = new Map<string,string>();
  for (const [cell, block] of Object.entries(data.detailIndex!)) if (!representatives.has(block)) representatives.set(block,cell);
  await Promise.all([...representatives.values()].map(cell => loadDetailBlock(data, cell, new AbortController().signal, fetcher)));
  const places = new Map(data.places.map(p => [p.id,p]));
  const borderEvidence = Object.values(data.details).some(detail => Object.values(detail.categories).some(category => category.places.some(p => {
    const place = places.get(p.place_id);
    return place && place.municipality_code !== detail.municipality_code;
  })));
  assert.ok(borderEvidence);
  assert.ok(Object.values(data.details).every(d => d.population.residents === null));
});
