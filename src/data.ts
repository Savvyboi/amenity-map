import { z } from 'zod';
import { catalogSchema, cellsSchema, contextSchema, detailsSchema, manifestSchema, municipalitiesSchema, placesSchema, pointerSchema, oasesSchema } from './contracts.ts';
import type { Catalog, Category, Dataset } from './contracts.ts';

export function resolveDataUrl(path: string, base: string): string {
  const url = new URL(path, base);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('Unsupported data URL');
  return url.href;
}

async function bytes(url: string, signal: AbortSignal, fetcher: typeof fetch, expected?: { sha256: string; bytes: number }): Promise<ArrayBuffer> {
  const response = await fetcher(url, { signal, credentials: 'omit' });
  if (!response.ok) throw new Error(`Data request failed (${response.status})`);
  const limit = Math.min(5_000_000, expected?.bytes ?? 5_000_000);
  if (Number(response.headers.get('content-length')) > 5_000_000) {
    await response.body?.cancel(); throw new Error('Preview artifact exceeds size budget');
  }
  let bytes: ArrayBuffer;
  if (response.body) {
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = []; let size = 0;
    try {
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        size += chunk.value.byteLength;
        if (size > limit) { await reader.cancel(); throw new Error('Preview artifact exceeds size budget'); }
        chunks.push(chunk.value);
      }
    } finally { reader.releaseLock(); }
    const joined = new Uint8Array(size); let offset = 0;
    for (const chunk of chunks) { joined.set(chunk, offset); offset += chunk.byteLength; }
    bytes = joined.buffer;
  } else bytes = await response.arrayBuffer();
  if (bytes.byteLength > limit) throw new Error('Preview artifact exceeds size budget');
  if (expected) {
    if (bytes.byteLength !== expected.bytes) throw new Error('Artifact size does not match this release');
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    const hash = Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('');
    if (hash !== expected.sha256) throw new Error('Artifact checksum does not match this release');
  }
  return bytes;
}
async function json(url: string, signal: AbortSignal, fetcher: typeof fetch, expected?: { sha256: string; bytes: number }): Promise<unknown> {
  return JSON.parse(new TextDecoder().decode(await bytes(url, signal, fetcher, expected)));
}
export async function loadImageArtifact(artifact: { url: string; sha256: string; bytes: number }, base: string, signal: AbortSignal, fetcher: typeof fetch = fetch): Promise<Blob> {
  return new Blob([await bytes(resolveDataUrl(artifact.url, base), signal, fetcher, artifact)], { type: 'image/png' });
}

export async function loadMunicipality(catalog: Catalog, code: string, signal: AbortSignal, fetcher: typeof fetch = fetch): Promise<Dataset> {
  const region = catalog.manifest.regions.find(r => r.municipality_codes.includes(code));
  if (!region) throw new Error('Municipality has no completed regional build');
  const manifestUrl = resolveDataUrl(region.manifest.url, catalog.manifestUrl);
  const raw = await json(manifestUrl, signal, fetcher, region.manifest);
  const manifest = manifestSchema.parse(raw);
  if (manifest.kind !== 'walking_pilot' || JSON.stringify([...(manifest.pilot_codes ?? [])].sort()) !== JSON.stringify([...region.municipality_codes].sort())) throw new Error('Regional manifest scope differs from catalog');
  const data = await loadManifest(manifestUrl, manifest, signal, fetcher);
  if (data.municipalities.length !== 100 || data.municipalities.some(m => {
    const expected = catalog.municipalities.find(row => row.code === m.code);
    return !expected || expected.population !== m.population || expected.rank !== m.rank || expected.population_reference_date !== m.population_reference_date || expected.boundary_reference_date !== m.boundary_reference_date;
  })) throw new Error('Region changed the frozen cohort');
  if (data.cells.features.some(f => !region.municipality_codes.includes(f.properties.municipality_code))) throw new Error('Regional cells escape declared scope');
  data.catalog = catalog;
  data.municipalities = catalog.municipalities.map(m => ({ ...m, bounds: data.municipalities.find(row => row.code === m.code)?.bounds ?? m.bounds }));
  return data;
}

export async function loadDataset(entry: string, signal: AbortSignal, fetcher: typeof fetch = fetch, municipalityCode?: string | null): Promise<Dataset> {
  const start = await json(entry, signal, fetcher);
  const pointer = pointerSchema.safeParse(start);
  const manifestUrl = pointer.success ? resolveDataUrl(pointer.data.manifest_url, entry) : entry;
  const raw = pointer.success ? await json(manifestUrl, signal, fetcher) : start;
  const parsedCatalog = catalogSchema.safeParse(raw);
  if (parsedCatalog.success) {
    const manifest = parsedCatalog.data;
    const municipalities = municipalitiesSchema.parse(await json(resolveDataUrl(manifest.municipalities.url, manifestUrl), signal, fetcher, manifest.municipalities));
    const codes = new Set(municipalities.map(m => m.code));
    const regionCodes = manifest.regions.flatMap(r => r.municipality_codes);
    if (municipalities.length !== 100 || codes.size !== 100 || new Set(regionCodes).size !== regionCodes.length || regionCodes.some(c => !codes.has(c)) || municipalities.some(m => m.population_reference_date !== manifest.population_reference_date || m.boundary_reference_date !== manifest.boundary_reference_date || (m.coverage === 'walking_pilot') !== regionCodes.includes(m.code))) throw new Error('Invalid regional cohort or coverage');
    const code = municipalityCode && regionCodes.includes(municipalityCode) ? municipalityCode : regionCodes[0];
    if (!code) throw new Error('Regional catalog has no completed build');
    return loadMunicipality({ manifestUrl, manifest, municipalities }, code, signal, fetcher);
  }
  const manifest = manifestSchema.parse(raw);
  return loadManifest(manifestUrl, manifest, signal, fetcher);
}

async function loadManifest(manifestUrl: string, manifest: Dataset['manifest'], signal: AbortSignal, fetcher: typeof fetch): Promise<Dataset> {
  const schemas = { municipalities: municipalitiesSchema, places: placesSchema, cells: cellsSchema, details: detailsSchema, context: contextSchema };
  function readArtifact(name: string, schema: z.ZodType) {
    const artifact = manifest.artifacts[name];
    if (!artifact) throw new Error('Missing collection artifact');
    return json(resolveDataUrl(artifact.url, manifestUrl), signal, fetcher, artifact).then(raw => schema.parse(raw));
  }
  const optional = {
    detail_index: z.record(z.string(), z.string().regex(/^detail_block_\d+_\d+$/)),
    oases: oasesSchema,
  };
  async function readCollection(key: keyof typeof schemas) {
    const schema = schemas[key];
    const data = await readArtifact(key, schema);
    if (key !== 'places' && key !== 'cells' && key !== 'context') return [key, data] as const;
    const shards = manifest.collection_shards?.[key] ?? [];
    if (shards.length > 128 || new Set(shards).size !== shards.length) throw new Error('Invalid regional shard list');
    for (const name of shards) {
      const shard = await readArtifact(name, schema);
      if (key === 'places') (data as Dataset['places']).push(...shard as Dataset['places']);
      else if (key === 'cells' || key === 'context') {
        (data as GeoJSON.FeatureCollection).features.push(...(shard as GeoJSON.FeatureCollection).features);
      }
    }
    return [key, data] as const;
  }
  const [collections, detailIndex, oases] = await Promise.all([
    Promise.all((Object.keys(schemas) as (keyof typeof schemas)[]).map(readCollection)),
    manifest.artifacts.detail_index && readArtifact('detail_index', optional.detail_index),
    manifest.artifacts.oases && readArtifact('oases', optional.oases),
  ]);
  const dataset = { manifest, manifestUrl, ...Object.fromEntries(collections), detailIndex, oases } as Dataset;
  const codes = new Set(dataset.municipalities.map(m => m.code));
  if (codes.size !== dataset.municipalities.length) throw new Error('Duplicate municipality codes');
  if (new Set(dataset.places.map(p => p.id)).size !== dataset.places.length) throw new Error('Duplicate place IDs');
  if (new Set(dataset.cells.features.map(f => f.properties.cell_id)).size !== dataset.cells.features.length) throw new Error('Duplicate analytical fragment IDs');
  if (dataset.places.some(p => p.municipality_code !== null && !codes.has(p.municipality_code))) throw new Error('Unknown place municipality');
  if (manifest.kind === 'source_preview' && (dataset.cells.features.length || Object.keys(dataset.details).length)) throw new Error('Source preview cannot contain access scores');
  for (const cell of dataset.cells.features) {
    const detail = dataset.details[cell.properties.cell_id];
    const block = dataset.detailIndex?.[cell.properties.cell_id];
    if (!codes.has(cell.properties.municipality_code) || (!detail && (!block || !manifest.artifacts[block])) || (detail && (detail.score !== cell.properties.score || detail.quality !== cell.properties.quality))) throw new Error('Inconsistent cell details');
    if (cell.properties.quality === 'limited' && (cell.properties.score !== null || Object.keys(cell.properties.category_scores ?? {}).length || cell.properties.oasis_candidate || cell.properties.oasis_eligible)) throw new Error('Limited input cannot present a score or candidate');
    if (cell.properties.quality === 'provisional' && manifest.kind !== 'walking_pilot') throw new Error('Provisional scores require a walking-pilot release');
  }
  return dataset;
}

export async function loadDetailBlock(dataset: Dataset, cellId: string, signal: AbortSignal, fetcher: typeof fetch = fetch): Promise<void> {
  const block = dataset.detailIndex?.[cellId];
  if (!block || !dataset.manifest.artifacts[block]) throw new Error('No detail block for this cell');
  const artifact = dataset.manifest.artifacts[block];
  const details = detailsSchema.parse(await json(resolveDataUrl(artifact.url, dataset.manifestUrl), signal, fetcher, artifact));
  if (!Object.hasOwn(details, cellId)) throw new Error('Detail block is missing the requested cell');
  const cellLookup = new Map(dataset.cells.features.map(f => [f.properties.cell_id, f.properties]));
  const placeLookup = new Map(dataset.places.map(place => [place.id, place]));
  for (const [id, detail] of Object.entries(details)) {
    const cell = cellLookup.get(id);
    if (!cell || dataset.detailIndex?.[id] !== block || detail.cell_id !== id || cell.municipality_code !== detail.municipality_code || cell.score !== detail.score || cell.quality !== detail.quality) throw new Error('Details do not belong to this release and cell');
    if (cell.category_scores && (JSON.stringify(Object.keys(cell.category_scores).sort()) !== JSON.stringify(Object.keys(detail.categories).sort()) || Object.entries(cell.category_scores).some(([group, score]) => detail.categories[group as Category]?.score !== score))) throw new Error('Category details differ from the displayed cell');
    if (cell.quality === 'limited' && (Object.keys(detail.categories).length || Object.keys(detail.category_scores ?? {}).length || detail.sampling || detail.oasis_candidate || detail.oasis_eligible)) throw new Error('Limited details cannot expose scores, samples or candidates');
    for (const [group, result] of Object.entries(detail.categories)) {
      for (const evidence of result.places) {
        const place = placeLookup.get(evidence.place_id);
        if (!place || !(place.categories ?? [place.category]).includes(group as Category) || evidence.time_s > 1800) throw new Error('Detail evidence is outside this release, category or routing cutoff');
      }
    }
  }
  Object.assign(dataset.details, details);
}
