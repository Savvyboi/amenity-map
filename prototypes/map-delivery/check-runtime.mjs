import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { join } from 'node:path';
import { loadDataset, loadDetailBlock } from '../../src/data.ts';
import { loadPlatformDataset, loadPlatformRowEvidence } from '../../src/platform/data.ts';
import { createAtlasDataProvider } from '../../src/atlas-workspace/provider.ts';
import { PinnedRangeSource } from '../../src/platform/vector.ts';
import { brotli, inventory, isText, original, output, writeJson } from './inventory.mjs';

const objects = new Map(inventory.objects.map(item => [item.key, item]));
const log = [];
const server = createServer(async (request, response) => {
  const item = objects.get(new URL(request.url, 'http://127.0.0.1').pathname.slice(1));
  if (!item) { response.writeHead(404).end(); return; }
  try {
    const raw = await original(item);
    const compact = isText(item.key) ? brotli(raw) : raw;
    let body = compact.length < raw.length ? compact : raw;
    const headers = { ...item.headers, 'Access-Control-Allow-Origin': '*',
      'ETag': '"' + item.stored.sha256 + (body === raw ? '-identity' : '-br') + '"' };
    if (body !== raw) headers['Content-Encoding'] = 'br';
    let status = 200;
    if (request.headers.range) {
      const match = /^bytes=(\d+)-(\d+)$/.exec(request.headers.range);
      assert(match && item.key.endsWith('.pmtiles') && body === raw);
      const [start, end] = match.slice(1).map(Number);
      assert(end < raw.length && start <= end);
      body = raw.subarray(start, end + 1);
      headers['Content-Range'] = `bytes ${start}-${end}/${raw.length}`;
      status = 206;
    }
    headers['Content-Length'] = String(body.length);
    log.push({ key: item.key, status, encoding: headers['Content-Encoding'] ?? 'identity', stored_response_bytes: body.length });
    response.writeHead(status, headers).end(body);
  } catch (error) {
    response.writeHead(500).end(error.message);
  }
}).listen(0, '127.0.0.1');
await once(server, 'listening');
const origin = `http://127.0.0.1:${server.address().port}/`;
const entry = group => origin + inventory.selections.find(item => item.group === group).key;
try {
  const cases = [];
  for (const code of ['091', '853', '599']) {
    const signal = AbortSignal.timeout(120000);
    const data = await loadDataset(entry('amenity'), signal, fetch, code);
    const selections = [data.cells.features.find(cell => cell.properties.municipality_code === code && (cell.properties.score ?? 0) > 0),
      data.cells.features.find(cell => cell.properties.municipality_code === code && cell.properties.score === 0),
      data.cells.features.find(cell => cell.properties.municipality_code === code && cell.properties.score === null)].filter(Boolean);
    for (const { properties } of selections) {
      await loadDetailBlock(data, properties.cell_id, signal);
      assert.equal(data.details[properties.cell_id].score, properties.score);
    }
    cases.push({ code, cells: data.cells.features.length, selections: selections.map(item => [item.id, item.properties.score]) });
  }
  const platform = [];
  for (const [code, metric] of [['091', 'hsl_morning_departures_h'], ['853', 'morning_departures_h']]) {
    const data = await loadPlatformDataset(entry('platform_candidate'), undefined, fetch, code, 'h3_r9');
    const rows = data.features.filter(row => row.domain === 'livability');
    assert(rows.length && rows.some(row => row.metrics[metric] === 0) && rows.some(row => row.metrics[metric] === null));
    const row = rows.find(row => row.metrics[metric] === 0);
    await loadPlatformRowEvidence(data, row.id);
    assert(row.sourceEvidence?.network_origin_node != null);
    if (code === '091') assert.equal(row.sourceEvidence.transit?.operator, 'hsl');
    platform.push({ code, metric, rows: rows.length, zero_cell: row.id, transit: row.sourceEvidence.transit ?? null, source_context: row.sourceContext });
    if (code === '091') {
      const atlas = await createAtlasDataProvider({ manifest: data.atlasWorkspace.manifest, expectedGeometryRelease: data.atlasWorkspace.geometry_release_id, fetch });
      try {
        const detail = await atlas.getDetail('00100');
        assert.equal(Object.keys(detail.timeseries ?? {}).length, 11);
      } finally { atlas.destroy(); }
    }
  }
  const previous = await loadPlatformDataset(entry('platform_previous'), undefined, fetch, '853');
  assert(previous.features.some(row => row.domain === 'livability'));
  let archives = 0;
  for (const item of inventory.objects.filter(object => object.key.endsWith('.pmtiles'))) {
    const range = new PinnedRangeSource({ url: origin + item.key, ...item.decoded });
    try { await range.getBytes(0, 16384); } finally { range.destroy(); }
    archives++;
  }
  assert(log.some(row => row.encoding === 'br') && log.filter(row => row.status === 206).length === archives);
  const now = { passed: true, cases, platform, atlas_history_fields: 11, archives, requests: log.length,
    transferred_body_bytes: log.reduce((sum, item) => sum + item.stored_response_bytes, 0), log };
  await writeJson(join(output, 'original-runtime-brotli.json'), now);
  console.log({ cases, platform, archives, requests: log.length, transferred_body_bytes: now.transferred_body_bytes });
} finally {
  server.closeAllConnections();
  server.close();
}


