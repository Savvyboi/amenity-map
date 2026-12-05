import { PMTiles, Protocol, ResolvedValueCache } from 'pmtiles';
import type { RangeResponse, Source } from 'pmtiles';
import type { ExpressionSpecification, AddProtocolAction, AddProtocolResponseData } from 'maplibre-gl';
import type { PlatformMetric, PlatformVectorSource } from './contracts.ts';
import { qualityIndexMetrics } from './engine.ts';

/** Strict ranges: never buffer a 200 full-file fallback. The SHA is an offline pin,
 * not a claim that a partial browser range authenticates the entire archive. */
export class PinnedRangeSource implements Source {
  readonly controller = new AbortController();
  requests = 0;
  bytes = 0;
  readonly ref: Pick<PlatformVectorSource, 'url' | 'bytes' | 'sha256'>;
  private fetcher: typeof fetch;
  constructor(ref: Pick<PlatformVectorSource, 'url' | 'bytes' | 'sha256'>, fetcher: typeof fetch = fetch) {
    this.ref = ref; this.fetcher = fetcher;
    const url = new URL(ref.url);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw new Error('Unsupported archive URL');
  }
  getKey() { return this.ref.url; }
  destroy() { this.controller.abort(); }
  private async requestRange(range: string, signal: AbortSignal): Promise<Response> {
    const fetcher = this.fetcher;
    for (let attempt = 0; ; attempt++) {
      signal.throwIfAborted();
      try {
        return await fetcher(this.ref.url, { headers: { Range: range }, credentials: 'omit', signal });
      } catch (error) {
        // Retry only a pre-response network failure, once. HTTP, integrity and
        // body errors are checked outside this loop and still fail closed.
        if (attempt === 1 || signal.aborted || !(error instanceof TypeError)) throw error;
        await new Promise<void>((resolve, reject) => {
          const abort = () => { clearTimeout(timer); reject(signal.reason); };
          const timer = setTimeout(() => { signal.removeEventListener('abort', abort); resolve(); }, 150);
          signal.addEventListener('abort', abort, { once: true });
        });
      }
    }
  }
  async getBytes(offset: number, length: number, signal?: AbortSignal, etag?: string): Promise<RangeResponse> {
    if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(length) || offset < 0 || length < 1 || length > 1_000_000 || offset >= this.ref.bytes) throw new Error('Invalid archive range/budget');
    const end = Math.min(offset + length, this.ref.bytes) - 1;
    const combined = signal ? AbortSignal.any([signal, this.controller.signal]) : this.controller.signal;
    const response = await this.requestRange(`bytes=${offset}-${end}`, combined);
    const fail = async (message: string): Promise<never> => { await response.body?.cancel(); throw new Error(message); };
    if (response.status !== 206) return fail('Archive origin must serve HTTP 206 byte ranges');
    if (response.headers.get('content-range') !== `bytes ${offset}-${end}/${this.ref.bytes}` || Number(response.headers.get('content-length')) !== end - offset + 1) return fail('Archive range size differs from pinned release');
    const encoding = response.headers.get('content-encoding');
    if (encoding && encoding !== 'identity') return fail('Archive must not use HTTP content encoding');
    const nextEtag = response.headers.get('etag') ?? undefined;
    if (etag && nextEtag && etag !== nextEtag) return fail('Archive changed during range loading');
    const reader = response.body?.getReader();
    if (!reader) return fail('Archive range has no body');
    const bytes = new Uint8Array(end - offset + 1); let size = 0;
    try {
      for (;;) { const part = await reader.read(); if (part.done) break; if (size + part.value.byteLength > bytes.length) { await reader.cancel(); throw new Error('Archive range exceeds budget'); } bytes.set(part.value, size); size += part.value.byteLength; }
    } finally { reader.releaseLock(); }
    if (size !== bytes.length) throw new Error('Truncated archive range');
    this.requests++; this.bytes += size;
    return { data: bytes.buffer, etag: nextEtag, cacheControl: response.headers.get('cache-control') ?? undefined };
  }
}

type Registry = { addProtocol: (name: string, handler: AddProtocolAction) => void; removeProtocol: (name: string) => void };
let shared: { protocol: Protocol; users: number; archives: Map<string, { source: PinnedRangeSource; archive: PMTiles; users: number }> } | undefined;
/** Acquired only by the lazily mounted map route; teardown removes protocol and archives. */
export function acquireVectorProtocol(registry: Registry) {
  if (!shared) {
    const current = shared = { protocol: new Protocol(), users: 0, archives: new Map() };
    registry.addProtocol('pmtiles', async (params, controller) => {
      const key = params.url.slice(10).replace(/\/\d+\/\d+\/\d+$/, '');
      if (!current.archives.has(key)) return Promise.reject(new Error('Archive is not in the pinned active release'));
      const result = await current.protocol.tilev4(params, controller);
      return { ...result, data: result.data instanceof Uint8Array ? result.data.slice().buffer : result.data as AddProtocolResponseData };
    });
  }
  const current = shared; current.users++;
  let active: string | undefined, disposed = false;
  function clear() {
    if (!active) return;
    const entry = current.archives.get(active)!;
    if (--entry.users === 0) { entry.source.destroy(); current.archives.delete(active); current.protocol.tiles.delete(active); }
    active = undefined;
  }
  return {
    use(ref?: PlatformVectorSource) {
      if (disposed || ref?.url === active) return;
      clear(); if (!ref) return;
      let entry = current.archives.get(ref.url);
      if (!entry) {
        const source = new PinnedRangeSource(ref), archive = new PMTiles(source, new ResolvedValueCache(32));
        entry = { source, archive, users: 0 }; current.archives.set(ref.url, entry); current.protocol.add(archive);
      } else if (entry.source.ref.sha256 !== ref.sha256 || entry.source.ref.bytes !== ref.bytes) throw new Error('Conflicting archive pins');
      entry.users++; active = ref.url;
    },
    destroy() { if (disposed) return; disposed = true; clear(); if (--current.users === 0) { registry.removeProtocol('pmtiles'); shared = undefined; } },
  };
}

/** Same >=50% configured-weight coverage rule as the text engine. Missing fields
 * are guarded before arithmetic; a genuine observed zero remains available.
 * -1 is an expression-only no-data sentinel, never written into a data field. */
export function vectorScoreExpression(metrics: PlatformMetric[], metricId: string | null, weights: Record<string, number>, core: boolean): ExpressionSpecification {
  const active = metrics.filter(m => !core || !m.enriched_only);
  function normalized(m: PlatformMetric): unknown[] | null {
    if (m.p05 === null || m.p95 === null) return null;
    const score: unknown[] = m.p05 === m.p95 ? ['literal', 50] : ['*', 100, ['/', ['-', ['min', m.p95, ['max', m.p05, ['get', m.id]]], m.p05], m.p95 - m.p05]];
    return ['case', ['has', m.id], m.direction === 'lower_is_better' ? ['-', 100, score] : score, -1];
  }
  if (metricId) return (active.find(m => m.id === metricId) && normalized(active.find(m => m.id === metricId)!) || ['literal', -1]) as ExpressionSpecification;
  const eligible = qualityIndexMetrics(active);
  const configured = eligible.filter(m => Number.isFinite(weights[m.id] ?? m.default_weight) && (weights[m.id] ?? m.default_weight) > 0);
  const total = configured.reduce((sum, m) => sum + (weights[m.id] ?? m.default_weight), 0);
  const valid = configured.filter(m => normalized(m));
  if (!total || !valid.length) return ['literal', -1];
  const available: unknown[] = ['+', 0, ...valid.map(m => ['case', ['has', m.id], weights[m.id] ?? m.default_weight, 0])];
  const sum: unknown[] = ['+', 0, ...valid.map(m => ['case', ['has', m.id], ['*', weights[m.id] ?? m.default_weight, normalized(m)![2]], 0])];
  const required = eligible.filter(metric => metric.index_required).map(metric => ['has', metric.id]);
  return ['case', ['all', ['>=', available, total * .5], ...required], ['/', ['round', ['*', 10, ['/', sum, ['max', available, 0.000001]]]], 10], -1] as unknown as ExpressionSpecification;
}
