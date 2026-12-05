import { platformDatasetSchema, platformReleaseSchema, platformReleasePointerSchema, platformSearchIndexSchema, platformVectorIndexSchema } from './contracts.ts';
import type { DomainCoverage, PlatformDataset, PlatformDomain, PlatformFeature, PlatformRelease, PlatformSearchIndex, PlatformVectorSource } from './contracts.ts';
import { bindLivabilityIndex } from './engine.ts';

const MAX_BYTES = 5_000_000;
type Artifact = { sha256: string; bytes: number };
export type PlatformRow = Omit<PlatformFeature, 'geometry'> & { geometry?: PlatformFeature['geometry']; center?: [number, number]; sourceContext?: Record<string, unknown>; sourceEvidence?: Record<string, unknown> };
type PlatformPayload = Pick<PlatformDataset, 'metrics' | 'limitations' | 'attribution' | 'publication_state'> & { features: PlatformRow[] };
type CatalogContext = { manifestUrl: string; manifest: PlatformRelease; cache: Map<string, PlatformPayload>; searchIndex?: PlatformSearchIndex };
export type LoadedPlatformDataset = Omit<PlatformDataset, 'features'> & {
  features: PlatformRow[];
  vectorSources?: PlatformVectorSource[];
  atlasWorkspace?: { manifest: { url: string; sha256: string; bytes: number }; geometry_release_id: string };
  domainCoverage?: Partial<Record<'atlas' | 'livability', DomainCoverage>>;
  catalog?: CatalogContext;
  loadedMunicipalityCode?: string | null;
  loadedResolution?: 'h3_r8' | 'h3_r9';
  searchIndex?: PlatformSearchIndex;
};
export async function readJson(url: string, signal: AbortSignal | undefined, fetcher: typeof fetch, expected?: Artifact): Promise<unknown> {
  const parsedUrl = new URL(url);
  if (!['http:', 'https:'].includes(parsedUrl.protocol) || parsedUrl.username || parsedUrl.password) throw new Error('Unsupported platform data URL');
  const response = await fetcher(parsedUrl.href, { signal, credentials: 'omit' });
  if (!response.ok) throw new Error(`Platform data request failed (${response.status})`);
  const limit = Math.min(MAX_BYTES, expected?.bytes ?? MAX_BYTES);
  if (Number(response.headers.get('content-length')) > limit) { await response.body?.cancel(); throw new Error('Platform artifact exceeds transfer budget'); }
  let content: Uint8Array;
  if (response.body) {
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = []; let size = 0;
    try {
      for (;;) {
        const part = await reader.read();
        if (part.done) break;
        size += part.value.byteLength;
        if (size > limit) { await reader.cancel(); throw new Error('Platform artifact exceeds transfer budget'); }
        chunks.push(part.value);
      }
    } finally { reader.releaseLock(); }
    content = new Uint8Array(size); let offset = 0;
    for (const chunk of chunks) { content.set(chunk, offset); offset += chunk.byteLength; }
  } else {
    content = new Uint8Array(await response.arrayBuffer());
    if (content.byteLength > limit) throw new Error('Platform artifact exceeds transfer budget');
  }
  if (expected) {
    if (content.byteLength !== expected.bytes) throw new Error('Platform artifact size differs from pinned release');
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', content as Uint8Array<ArrayBuffer>)), n => n.toString(16).padStart(2, '0')).join('');
    if (hash !== expected.sha256) throw new Error('Platform artifact checksum differs from pinned release');
  }
  return JSON.parse(new TextDecoder().decode(content));
}

/** Static, hash-pinned releases, with the original fixture payload kept compatible. */
export async function loadPlatformDataset(url: string, signal?: AbortSignal, fetcher: typeof fetch = fetch, municipalityCode?: string | null, resolution: 'h3_r8' | 'h3_r9' = 'h3_r8'): Promise<LoadedPlatformDataset> {
  const initial = await readJson(url, signal, fetcher);
  const pointer = platformReleasePointerSchema.safeParse(initial);
  const manifestUrl = pointer.success ? new URL(pointer.data.manifest_url, url).href : url;
  const raw = pointer.success ? await readJson(manifestUrl, signal, fetcher, pointer.data) : initial;
  if (raw && typeof raw === 'object' && 'kind' in raw && raw.kind === 'platform_release') {
    return loadCatalog({ manifestUrl, manifest: platformReleaseSchema.parse(raw), cache: new Map() }, municipalityCode ?? null, signal, fetcher, resolution);
  }
  return platformDatasetSchema.parse(raw);
}

export async function loadPlatformMunicipality(data: LoadedPlatformDataset, code: string, signal?: AbortSignal, fetcher: typeof fetch = fetch, resolution: 'h3_r8' | 'h3_r9' = data.loadedResolution ?? 'h3_r8', selectedDomain?: PlatformDomain): Promise<LoadedPlatformDataset> {
  return data.catalog ? loadCatalog(data.catalog, code, signal, fetcher, resolution, selectedDomain) : data;
}

async function loadCatalog(catalog: CatalogContext, code: string | null, signal: AbortSignal | undefined, fetcher: typeof fetch, resolution: 'h3_r8' | 'h3_r9', selectedDomain?: PlatformDomain): Promise<LoadedPlatformDataset> {
  async function loadSearchIndex() {
    const artifact = catalog.manifest.search_index;
    if (!artifact || catalog.searchIndex) return;
    const search = platformSearchIndexSchema.parse(await readJson(new URL(artifact.url, catalog.manifestUrl).href, signal, fetcher, artifact));
    const atlas = catalog.manifest.domains.find(d => d.domain === 'atlas');
    if (!atlas || search.areas.length !== atlas.feature_count || search.areas.some(a => !atlas.municipality_codes.includes(a.municipality_code))) throw new Error('Search index differs from platform coverage');
    catalog.searchIndex = search;
  }
  const [, loadedDomains] = await Promise.all([
    loadSearchIndex(),
    Promise.all(catalog.manifest.domains.map(async domain => {
      if (selectedDomain && domain.domain !== selectedDomain) return { domain, payloads: [] };
      const vector = domain.vector_tiles?.find(v => v.municipality_code === code);
      const selectedArtifacts = vector ? vector.indexes.filter(a => a.spatial_resolution === resolution) : domain.artifacts.filter(a => (!a.municipality_codes || !!code && a.municipality_codes.includes(code)) && (!a.spatial_resolution || a.spatial_resolution === resolution));
      const payloads: PlatformPayload[] = [];
      for (const artifact of selectedArtifacts) {
        const key = artifact.sha256, cached = catalog.cache.get(key);
        let payload = cached;
        if (!payload) {
          const raw = await readJson(new URL(artifact.url, catalog.manifestUrl).href, signal, fetcher, artifact);
          if (vector) {
            const index = platformVectorIndexSchema.parse(raw);
            if (index.municipality_code !== code || index.spatial_resolution !== resolution) throw new Error('Vector index differs from declared coverage');
            const metadata = platformDatasetSchema.parse({ schema_version: 1, publication_state: index.publication_state, generated_at: index.generated_at, metrics: index.metrics, features: [], limitations: index.limitations, attribution: index.attribution });
            if (catalog.manifest.livability_index) metadata.metrics = bindLivabilityIndex(metadata.metrics, catalog.manifest.livability_index, resolution);
            const names = Object.entries(index.names);
            payload = { ...metadata, features: index.rows.map(([id, center, observed]) => {
              const shortId = id.split(':').at(-1);
              return { id, domain: 'livability', municipality_code: index.municipality_code, names: Object.fromEntries(names.map(([locale, name]) => [locale, `${name} · ${shortId}`])) as PlatformFeature['names'], center, metrics: Object.fromEntries(index.metrics.map(m => [m.id, observed[m.id] ?? null])), tier: index.tier, spatial_resolution: resolution };
            }) };
          } else payload = platformDatasetSchema.parse(raw);
        }
        if (payload.publication_state !== domain.publication_state || payload.features.some(f => f.domain !== domain.domain) || payload.metrics.some(m => m.domain !== domain.domain)) throw new Error('Platform domain differs from pinned release');
        if (payload.features.some(f => !domain.municipality_codes.includes(f.municipality_code) || artifact.municipality_codes && !artifact.municipality_codes.includes(f.municipality_code))) throw new Error('Platform features escape declared municipality coverage');
        if (!cached) {
          catalog.cache.set(key, payload);
          while (catalog.cache.size > 16 || [...catalog.cache.values()].reduce((n, p) => n + p.features.length, 0) > 50_000 && catalog.cache.size > 1) catalog.cache.delete(catalog.cache.keys().next().value!);
        }
        payloads.push(payload);
      }
      return { domain, vector, payloads };
    })),
  ]);
  const metrics = new Map<string, PlatformDataset['metrics'][number]>(), features: PlatformRow[] = [], vectorSources: PlatformVectorSource[] = [];
  const domainCoverage: LoadedPlatformDataset['domainCoverage'] = {};
  const limitations: string[] = [];
  const attribution = new Map<string, NonNullable<PlatformDataset['attribution']>[number]>();
  for (const { domain, vector, payloads } of loadedDomains) {
    // Some releases carry older backbone notes beside newer municipal observations.
    const hasObservations = vector && payloads.some(p => p.features.some(f => Object.values(f.metrics).some(v => v !== null)));
    const hasSatellite = hasObservations && payloads.some(p => p.features.some(f => f.metrics.summer_ndvi_mosaic_mean != null));
    const notes = domain.limitations.filter(note =>
      !(hasObservations && note.startsWith('Real H3 populated-grid backbone only. All livability indicators are unavailable')) &&
      !(hasSatellite && note.includes('satellite measurements have not been acquired')));
    domainCoverage[domain.domain] = { publication_state: domain.publication_state, feature_count: domain.feature_count, municipality_codes: domain.municipality_codes, limitations: notes };
    limitations.push(...notes);
    if (vector) vectorSources.push({ ...vector, url: new URL(vector.url, catalog.manifestUrl).href, ...(vector.evidence_index ? { evidence_index: Object.fromEntries(Object.entries(vector.evidence_index).map(([key, ref]) => [key, { ...ref, url: new URL(ref.url, catalog.manifestUrl).href }])) } : {}) });
    for (const payload of payloads) {
      for (const metric of payload.metrics) {
        const existing = metrics.get(metric.id);
        if (existing && JSON.stringify(existing) !== JSON.stringify(metric)) throw new Error('Conflicting platform metric definitions');
        metrics.set(metric.id, metric);
      }
      features.push(...payload.features);
      for (const entry of payload.attribution ?? []) attribution.set(entry.url, entry);
      limitations.push(...payload.limitations);
    }
  }
  if (new Set(features.map(f => f.id)).size !== features.length) throw new Error('Duplicate platform feature identifiers across artifacts');
  return {
    schema_version: 1, publication_state: catalog.manifest.domains.some(d => d.publication_state === 'fixture') ? 'fixture' : 'development',
    generated_at: catalog.manifest.generated_at, metrics: [...metrics.values()], features,
    limitations: [...new Set(limitations)], attribution: [...attribution.values()], domainCoverage, catalog, loadedMunicipalityCode: code, loadedResolution: resolution, searchIndex: catalog.searchIndex, vectorSources,
    ...(catalog.manifest.atlas_workspace ? { atlasWorkspace: { ...catalog.manifest.atlas_workspace, manifest: { ...catalog.manifest.atlas_workspace.manifest, url: new URL(catalog.manifest.atlas_workspace.manifest.url, catalog.manifestUrl).href } } } : {}),
  };
}

export function evidenceBucket(id: string): string { let hash = 5381; for (const char of id) hash = (Math.imul(hash, 33) ^ char.charCodeAt(0)) >>> 0; return String(hash % 64); }
export async function loadPlatformRowEvidence(data: LoadedPlatformDataset, id: string, signal?: AbortSignal, fetcher: typeof fetch = fetch): Promise<void> {
  const row = data.features.find(f => f.id === id), vector = data.vectorSources?.find(v => v.municipality_code === row?.municipality_code);
  const ref = vector?.evidence_index?.[evidenceBucket(id)];
  if (!row || row.sourceEvidence || !ref) return;
  const raw = await readJson(ref.url, signal, fetcher, ref) as { schema_version: number; rows: [string, Record<string, unknown>, Record<string, unknown>][] };
  if (raw.schema_version !== 1 || !Array.isArray(raw.rows) || raw.rows.some(r => !Array.isArray(r) || r.length !== 3 || !r[0].startsWith(`${row.municipality_code}:`) || evidenceBucket(r[0]) !== evidenceBucket(id))) throw new Error('Invalid source evidence partition');
  const entry = raw.rows.find(r => r[0] === id);
  if (!entry) throw new Error('Source evidence is missing selected cell');
  row.sourceContext = entry[1]; row.sourceEvidence = entry[2];
}
