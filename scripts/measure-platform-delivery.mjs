/** Local HTTP/Node budget receipt; explicitly not a browser/mobile memory claim. */
import { writeFile, mkdir } from 'node:fs/promises';
import { PMTiles, ResolvedValueCache } from 'pmtiles';
import { createDataServer } from './serve-platform-data.mjs';
import { loadPlatformDataset, loadPlatformMunicipality } from '../src/platform/data.ts';
import { PinnedRangeSource } from '../src/platform/vector.ts';

const { server, requests } = createDataServer();
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`, steps = [];
try {
  let data = await loadPlatformDataset(`${origin}/data/platform-live/candidate.json`, undefined, fetch, '853');
  const codes = data.catalog.manifest.domains.find(d => d.domain === 'livability').municipality_codes;
  for (let pass = 0; pass < 2; pass++) for (const code of codes) for (const resolution of ['h3_r8', 'h3_r9']) {
    const start = requests.length, time = performance.now();
    data = await loadPlatformMunicipality(data, code, undefined, fetch, resolution);
    const ref = data.vectorSources[0], source = new PinnedRangeSource(ref), cache = new ResolvedValueCache(32), archive = new PMTiles(source, cache);
    const row = data.features.find(f => f.domain === 'livability'), center = row.center;
    const z = resolution === 'h3_r8' ? 10 : 13, x = Math.floor((center[0] + 180) / 360 * 2 ** z), y = Math.floor((1 - Math.asinh(Math.tan(center[1] * Math.PI / 180)) / Math.PI) / 2 * 2 ** z);
    await archive.getZxy(z, x, y); source.destroy();
    global.gc?.();
    const memory = process.memoryUsage(), rows = [...data.catalog.cache.values()].reduce((n, value) => n + value.features.length, 0);
    if (rows > 50_000 || data.catalog.cache.size > 16 || cache.cache.size > 32) throw new Error('Delivery cache bound exceeded');
    steps.push({ pass, municipality_code: code, resolution, milliseconds: Math.round(performance.now() - time), wire_bytes: requests.slice(start).reduce((n, request) => n + request.bytes, 0), archive_range_bytes: source.bytes, cached_rows: rows, cached_artifacts: data.catalog.cache.size, directory_entries: cache.cache.size, node_heap_used_bytes: memory.heapUsed, combined_server_client_rss_bytes: memory.rss });
  }
  const report = { release_id: data.catalog.manifest.release_id, environment: 'Node24 local HTTP client + local origin in one process; GC after each step. Not browser or device memory.', cities: codes.length, passes: 2, steps: steps.length, wire_bytes: requests.reduce((n, r) => n + r.bytes, 0), archive_range_requests: requests.filter(r => r.path.endsWith('.pmtiles')).length, all_archive_requests_partial: requests.filter(r => r.path.endsWith('.pmtiles')).every(r => r.status === 206 && r.range), legacy_h3_json_requests: requests.filter(r => /artifacts\/livability-/.test(r.path)).length, max_step_wire_bytes: Math.max(...steps.map(s => s.wire_bytes)), max_cached_rows: Math.max(...steps.map(s => s.cached_rows)), max_cached_artifacts: Math.max(...steps.map(s => s.cached_artifacts)), max_node_heap_used_bytes: Math.max(...steps.map(s => s.node_heap_used_bytes)), max_combined_rss_bytes: Math.max(...steps.map(s => s.combined_server_client_rss_bytes)), observations: steps };
  await mkdir('artifacts/platform-delivery', { recursive: true }); await writeFile('artifacts/platform-delivery/http-budget.json', JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({ ...report, observations: undefined }));
} finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
