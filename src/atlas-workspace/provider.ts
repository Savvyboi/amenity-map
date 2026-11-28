import { artifactSchema, codebookSchema, hierarchySchema, manifestSchema, pnoSchema, shardSchema, similarityModelSchema, summarySchema } from './contracts.ts';
import type { ArtifactPin, DetailArea, Manifest, SummaryArea } from './contracts.ts';
import { validateNativeDataset } from './native.ts';
import type { NativeDataset } from './native.ts';

export interface AtlasProviderOptions {
  /** Immutable manifest URL with SHA-256/byte pin supplied by the platform release. */
  manifest: ArtifactPin;
  fetch?: typeof fetch;
  /** Host must match this binding to its existing geometry before mounting. */
  expectedGeometryRelease: string;
}
export interface AtlasDataProvider {
  readonly manifest: Manifest;
  getSummary(): Promise<ReturnType<typeof summarySchema.parse>>;
  getCodebook(): Promise<ReturnType<typeof codebookSchema.parse>>;
  getHierarchy(): Promise<ReturnType<typeof hierarchySchema.parse>>;
  getSimilarityModel(): Promise<ReturnType<typeof similarityModelSchema.parse>>;
  getDetail(pno: string): Promise<DetailArea>;
  /** Native JSON-stat retains original source dimensions; no implicit geographic join. */
  getNative(sourceId: 'prices_postal' | 'prices_municipal' | 'rents' | 'vital'): Promise<NativeDataset[]>;
  getNativeCatalogue(): Promise<unknown>;
  getPolicy(): Promise<unknown>;
  destroy(): void;
}

export async function createAtlasDataProvider(options: AtlasProviderOptions): Promise<AtlasDataProvider> {
  const fetcher = options.fetch ?? globalThis.fetch;
  const abort = new AbortController();
  let destroyed = false;
  function alive<T>(value: T): T { if (destroyed) throw new Error('Atlas provider is destroyed'); return value; }
  const cache = new Map<string, Promise<unknown>>();
  const pending = new Map<string, Promise<unknown>>();
  const manifestPin = artifactSchema.parse(options.manifest);
  const manifestUrl = new URL(manifestPin.url);
  if (!['http:', 'https:'].includes(manifestUrl.protocol) || manifestUrl.username || manifestUrl.password) throw new Error('Atlas manifest must have an HTTP(S) URL without credentials');
  async function read(url: string, pin: ArtifactPin): Promise<unknown> {
    if (destroyed) throw new Error('Atlas provider is destroyed');
    const response = await fetcher(url, { signal: abort.signal });
    if (!response.ok) throw new Error(`Atlas fetch failed (${response.status})`);
    const claimed = response.headers.get('content-length');
    if (claimed && Number(claimed) > pin.bytes) throw new Error('Atlas response exceeds pinned byte size');
    const reader = response.body?.getReader();
    if (!reader) throw new Error('Atlas response has no body');
    const chunks: Uint8Array[] = []; let length = 0;
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        length += value.byteLength;
        if (length > pin.bytes || length > 5_000_000) throw new Error('Atlas response exceeds pinned byte size');
        chunks.push(value);
      }
    } catch (error) { await reader.cancel().catch(() => undefined); throw error; }
    if (length !== pin.bytes) throw new Error('Atlas response byte size mismatch');
    const bytes = new Uint8Array(length); let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), n => n.toString(16).padStart(2, '0')).join('');
    if (hash !== pin.sha256) throw new Error('Atlas response SHA-256 mismatch');
    if (destroyed) throw new Error('Atlas provider is destroyed');
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  }
  const manifest = manifestSchema.parse(await read(manifestUrl.href, manifestPin));
  if (manifest.geometry_binding.release_id !== options.expectedGeometryRelease) throw new Error('Atlas sidecar and map geometry release differ');
  const refs = new Map<string, ArtifactPin>();
  for (const pin of manifest.artifacts) {
    const url = new URL(pin.url, manifestUrl);
    if (url.origin !== manifestUrl.origin || !url.pathname.startsWith(new URL('.', manifestUrl).pathname) || /^[a-z][a-z0-9+.-]*:/i.test(pin.url) || pin.url.startsWith('/') || pin.url.includes('..') || pin.url.includes('\\') || url.search || url.hash || url.username || url.password) throw new Error('Atlas artifact escapes pinned release');
    if (refs.has(pin.url)) throw new Error('Duplicate Atlas artifact');
    refs.set(pin.url, pin);
  }
  for (const required of ['summary.json', 'codebook.json', 'hierarchy.json', 'similarity-model.json', 'boundary-policy.json']) if (!refs.has(required)) throw new Error(`Missing Atlas artifact ${required}`);
  function load(path: string): Promise<unknown> {
    if (destroyed) return Promise.reject(new Error('Atlas provider is destroyed'));
    const existing = cache.get(path) ?? pending.get(path);
    if (existing) { if (cache.has(path)) { cache.delete(path); cache.set(path, existing); } return existing; }
    const pin = refs.get(path);
    if (!pin) return Promise.reject(new Error('Atlas artifact is not pinned'));
    const task = read(new URL(path, manifestUrl).href, pin).then(value => {
      cache.set(path, Promise.resolve(value));
      while (cache.size > 16) cache.delete(cache.keys().next().value!);
      return value;
    }).finally(() => pending.delete(path));
    pending.set(path, task);
    return task;
  }
  let identities: Map<string, SummaryArea> | undefined;
  const getCodebook = async () => {
    const book = codebookSchema.parse(alive(await load('codebook.json')));
    if (book.metrics.length !== manifest.metric_count || new Set(book.metrics.map(m => m.id)).size !== book.metrics.length) throw new Error('Atlas codebook metric identity mismatch');
    if (book.metrics.some(m => m.direction !== 'neutral' || m.default_weight !== 0)) throw new Error('Paavo context cannot enter a normative quality index');
    return book;
  };
  const getSummary = async () => {
    const [raw, codebook] = await Promise.all([load('summary.json'), getCodebook()]);
    const summary = summarySchema.parse(alive(raw));
    const expectedMetrics = codebook.metrics.filter(m => m.include_in_summary).map(m => m.id).sort().join(',');
    identities = new Map(summary.areas.map(a => [a.pno, a]));
    if (identities.size !== manifest.area_count || summary.areas.length !== manifest.area_count) throw new Error('Atlas summary postal coverage mismatch');
    for (const area of summary.areas) if (area.quality_index !== null || Object.keys(area.metrics).sort().join(',') !== expectedMetrics || !manifest.details_by_municipality[area.municipality_code]) throw new Error('Atlas summary metric/municipality/neutral-quality identity mismatch');
    return summary;
  };
  return {
    manifest, getSummary, getCodebook,
    async getHierarchy() { return hierarchySchema.parse(alive(await load('hierarchy.json'))); },
    async getSimilarityModel() { return similarityModelSchema.parse(alive(await load('similarity-model.json'))); },
    async getPolicy() { return structuredClone(alive(await load('boundary-policy.json'))); },
    async getNativeCatalogue() { return structuredClone(alive(await load('native-catalogue.json'))); },
    async getDetail(pno) {
      pnoSchema.parse(pno);
      if (!identities) await getSummary();
      const summary = identities!.get(pno);
      if (!summary) throw new Error('Unknown Atlas postal area');
      const [raw, codebook] = await Promise.all([load(manifest.details_by_municipality[summary.municipality_code]), getCodebook()]);
      const shard = shardSchema.parse(alive(raw));
      if (shard.municipality_code !== summary.municipality_code || new Set(shard.areas.map(a => a.pno)).size !== shard.areas.length) throw new Error('Atlas detail shard identity mismatch');
      const keys = codebook.metrics.map(m => m.id).sort().join(',');
      for (const area of shard.areas) {
        const known = identities!.get(area.pno);
        if (!known || area.municipality_code !== shard.municipality_code || area.quality_index !== known.quality_index || JSON.stringify(area.names) !== JSON.stringify(known.names) || area.subregion_code !== known.subregion_code || area.region_code !== known.region_code || Object.keys(area.metrics).sort().join(',') !== keys || Object.keys(area.percentiles).sort().join(',') !== keys || Object.keys(area.timeseries).sort().join(',') !== codebook.metrics.filter(m => m.include_in_summary).map(m => m.id).sort().join(',')) throw new Error('Atlas detail geographic/metric identity mismatch');
        for (const [id, value] of Object.entries(known.metrics)) if (area.metrics[id] !== value) throw new Error('Atlas detail differs from summary');
        for (const metric of codebook.metrics.filter(m => m.include_in_summary)) {
          const series = area.timeseries[metric.id];
          if (!series || Object.keys(series).sort().join(',') !== metric.years_available.map(String).sort().join(',') || series['2024'] !== area.metrics[metric.id]) throw new Error('Atlas historical measurement-year mismatch');
        }
        if (new Set(area.similar_areas.map(a => a.pno)).size !== area.similar_areas.length || area.similar_areas.some(a => a.pno === area.pno || !identities!.has(a.pno))) throw new Error('Invalid Atlas similar-area identity');
      }
      const area = shard.areas.find(a => a.pno === pno);
      if (!area) throw new Error('Atlas detail is absent');
      return area;
    },
    async getNative(sourceId) {
      if (!['prices_postal', 'prices_municipal', 'rents', 'vital'].includes(sourceId)) throw new Error('Unknown native source');
      return alive(await Promise.all([...refs.keys()].filter(path => path.startsWith(`native/${sourceId}-`)).map(path => load(path).then(value => validateNativeDataset(alive(value))))));
    },
    destroy() { destroyed = true; abort.abort(); cache.clear(); pending.clear(); identities = undefined; },
  };
}
