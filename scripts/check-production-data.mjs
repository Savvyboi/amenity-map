/** Preflight an exact upload inventory; optional local HTTP checks use real loaders. */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from 'node:http';
import { brotliDecompress } from 'node:zlib';
import { promisify } from 'node:util';
import { buildInventory, canonical, sha256, evaluateBudgets, safeSource, uploadPlan } from './package-production-data.mjs';

const decompress = promisify(brotliDecompress);
const identityMode = 'identity; no content encoding or duplicate payload copies';

function checkObjectEncoding(object, encoding) {
  if (!object?.stored || !object?.decoded || !object?.source || !object?.headers) throw new Error('Production inventory differs from current manifest-reachable, verified sources or policy');
  const { key, stored, decoded, source, headers, payload_key: payloadKey } = object;
  if (headers['Content-Length'] !== String(stored.bytes)) throw new Error(`Invalid stored Content-Length: ${key}`);
  if (stored.encoding === 'br') {
    if (encoding !== 'br' || object.mutable || source.kind !== 'public' || !/\.(?:json|geojson)$/.test(key) ||
        stored.bytes >= decoded.bytes || headers['Content-Encoding'] !== 'br' || headers['Accept-Ranges'] ||
        !/^[a-f0-9]{64}$/.test(stored.sha256) || payloadKey !== `payloads/br/${stored.sha256}.br`) {
      throw new Error(`Invalid Brotli object: ${key}`);
    }
  } else if (stored.encoding !== 'identity' || payloadKey !== undefined || headers['Content-Encoding'] !== undefined ||
             stored.bytes !== decoded.bytes || stored.sha256 !== decoded.sha256) {
    throw new Error(`Invalid identity object: ${key}`);
  }
}

async function readStoredObject(object, folder, publicRoot) {
  const { source, stored } = object;
  let path;
  if (stored.encoding === 'br') {
    checkObjectEncoding(object, 'br');
    path = resolve(folder, object.payload_key);
  } else if (source.kind === 'snapshot') {
    if (!/^snapshots\/[a-f0-9]{64}\.json$/.test(source.key)) throw new Error('Unsafe snapshot source');
    path = resolve(folder, source.key);
  } else path = await safeSource(publicRoot, source.key);
  const bytes = await readFile(path);
  if (bytes.length !== stored.bytes || sha256(bytes) !== stored.sha256) throw new Error(`Stored bytes differ from inventory: ${object.key}`);
  return bytes;
}

export async function verifyPackage(folder, { publicRoot = resolve('public'), policyPath = resolve('config/production-budget.v1.json'), roots, accountInventory } = {}) {
  folder = resolve(folder);
  const inventory = JSON.parse(await readFile(resolve(folder, 'inventory.json'), 'utf8'));
  if (inventory.schema_version !== 1 || inventory.format !== 'verified-production-upload-inventory') throw new Error('Unsupported production inventory');
  const encoding = inventory.format_revision === 2 && inventory.storage_mode === 'brotli' ? 'br' : 'identity';
  if (encoding === 'identity' && (inventory.format_revision !== 1 || inventory.storage_mode !== identityMode)) throw new Error('Unsupported production storage mode and revision');
  if (!Array.isArray(inventory.selections)) throw new Error('Production inventory is missing recorded selections');
  if (!Array.isArray(inventory.objects)) throw new Error('Production inventory is missing objects');
  const recordedRoots = inventory.selections.map(({ key, kind, group }) => ({ key, kind, group }));
  for (const object of inventory.objects) checkObjectEncoding(object, encoding);
  const rebuilt = await buildInventory({ publicRoot, policyPath, roots: roots ?? recordedRoots, supplements: inventory.supplements, encoding });
  if (canonical(rebuilt.inventory) !== canonical(inventory)) throw new Error('Production inventory differs from current manifest-reachable, verified sources or policy');
  const verifiedPayloads = new Set();
  for (const object of inventory.objects) {
    if (object.stored.encoding !== 'br') continue;
    // Identical payloads may be staged once for several public keys.
    const pin = `${object.payload_key}:${object.stored.bytes}:${object.decoded.bytes}:${object.decoded.sha256}`;
    if (verifiedPayloads.has(pin)) continue;
    const bytes = await readStoredObject(object, folder, publicRoot);
    const decoded = await decompress(bytes, { maxOutputLength: object.decoded.bytes });
    if (decoded.length !== object.decoded.bytes || sha256(decoded) !== object.decoded.sha256) throw new Error(`Decoded payload differs from inventory: ${object.key}`);
    verifiedPayloads.add(pin);
  }
  for (const [key, bytes] of rebuilt.snapshots) if (!(await readFile(resolve(folder, key))).equals(bytes)) throw new Error(`Pointer snapshot mismatch: ${key}`);
  const plan = JSON.parse(await readFile(resolve(folder, 'upload-plan.json'), 'utf8'));
  if (canonical(plan) !== canonical(uploadPlan(inventory))) throw new Error('Upload plan differs from verified inventory');
  const receipt = JSON.parse(await readFile(resolve(folder, 'receipt.json'), 'utf8'));
  if (receipt.inventory_sha256 !== sha256(canonical(inventory)) || receipt.package_id !== inventory.package_id) throw new Error('Package receipt mismatch');
  const budget = evaluateBudgets(inventory, rebuilt.policy, accountInventory);
  if (!budget.passed) throw new Error('Production storage preflight failed: ' + canonical(budget.checks));
  return { inventory, budget, folder, publicRoot };
}

/** Only inventory keys are exposed, never arbitrary public files or a directory glob. */
export function createInventoryServer(inventory, folder, publicRoot = resolve('public')) {
  const objects = new Map(inventory.objects.map(o => [o.key, o])), requests = [];
  const encoding = inventory.format_revision === 2 && inventory.storage_mode === 'brotli' ? 'br' : 'identity';
  const exposedHeaders = 'Content-Range, Content-Length, Accept-Ranges, ETag, Cache-Control';
  const server = createServer(async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Expose-Headers', encoding === 'br' ? `${exposedHeaders}, Content-Encoding` : exposedHeaders);
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD');
      res.setHeader('Access-Control-Allow-Headers', 'Range, If-Match, If-None-Match');
      res.writeHead(204).end(); return;
    }
    if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405).end(); return; }
    try {
      const url = new URL(req.url, 'http://localhost'), key = decodeURIComponent(url.pathname.slice(1)), object = objects.get(key);
      if (!object || url.search || url.hash) { res.writeHead(404).end(); return; }
      checkObjectEncoding(object, encoding);
      const bytes = await readStoredObject(object, folder, publicRoot);
      for (const [name, value] of Object.entries(object.headers)) res.setHeader(name, value);
      res.setHeader('ETag', '"sha256-' + object.stored.sha256 + '"');
      let body = bytes, status = 200;
      if (req.headers.range) {
        const range = /^bytes=(\d+)-(\d+)$/.exec(req.headers.range), start = Number(range?.[1]), end = Number(range?.[2]);
        if (object.stored.encoding !== 'identity' || !range || !Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start || end >= bytes.length) {
          res.setHeader('Content-Range', `bytes */${bytes.length}`);
          res.removeHeader('Content-Length');
          res.removeHeader('Content-Encoding');
          res.writeHead(416).end(); return;
        }
        body = bytes.subarray(start, end + 1); status = 206;
        res.setHeader('Content-Range', `bytes ${start}-${end}/${bytes.length}`);
        res.setHeader('Content-Length', String(body.length));
      }
      requests.push({ key, method: req.method, status, range: req.headers.range ?? null, bytes: req.method === 'HEAD' ? 0 : body.length, headers: { ...object.headers, 'Content-Length': String(body.length), 'Content-Encoding': res.getHeader('Content-Encoding') ?? null } });
      res.writeHead(status).end(req.method === 'HEAD' ? undefined : body);
    } catch (error) { res.removeHeader('Content-Length'); res.removeHeader('Content-Encoding'); res.writeHead(500).end(error.message); }
  });
  return { server, requests };
}

export async function checkHttpLoaders(verified) {
  const { server, requests } = createInventoryServer(verified.inventory, verified.folder, verified.publicRoot);
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  try {
    const { loadDataset, loadDetailBlock } = await import('../src/data.ts');
    const { evidenceBucket, loadPlatformDataset, loadPlatformMunicipality, loadPlatformRowEvidence } = await import('../src/platform/data.ts');
    const { PinnedRangeSource } = await import('../src/platform/vector.ts');
    const { createAtlasDataProvider } = await import('../src/atlas-workspace/provider.ts');
    const { qualityIndex } = await import('../src/platform/engine.ts');
    const find = group => verified.inventory.selections.find(s => s.group === group);
    const entry = group => `${origin}/${find(group).key}`;
    const signal = new AbortController().signal;
    const amenity = await loadDataset(entry('amenity'), signal, fetch, '853');
    const amenityCell = amenity.cells.features.find(({ properties }) => properties.quality !== 'limited' && amenity.detailIndex?.[properties.cell_id]);
    if (amenity.detailIndex && !amenityCell) throw new Error('No amenity detail available for the representative municipality');
    const amenityCellId = amenityCell?.properties.cell_id ?? null;
    if (amenityCellId !== null) await loadDetailBlock(amenity, amenityCellId, signal, fetch);
    const pilot = await loadDataset(entry('legacy_pilot'), signal);
    let candidate = await loadPlatformDataset(entry('platform_candidate'), undefined, fetch, '853');
    candidate = await loadPlatformMunicipality(candidate, '853', undefined, fetch, 'h3_r9');
    const previous = await loadPlatformDataset(entry('platform_previous'), undefined, fetch, '853');
    const platformEvidenceRows = {};
    const helsinki = candidate.catalog?.manifest.domains.some(d => d.vector_tiles?.some(v => v.municipality_code === '091'))
      ? await loadPlatformMunicipality(candidate, '091', undefined, fetch, 'h3_r9') : null;
    for (const [name, data] of Object.entries({ candidate, previous, helsinki })) {
      const vector = data?.vectorSources?.find(v => v.municipality_code === data.loadedMunicipalityCode);
      if (!vector?.evidence_index || !Object.keys(vector.evidence_index).length) continue;
      const row = data.features.find(f => f.domain === 'livability' && f.municipality_code === vector.municipality_code && vector.evidence_index[evidenceBucket(f.id)] && !f.sourceEvidence);
      if (!row) throw new Error(`No selected ${name} platform evidence row`);
      await loadPlatformRowEvidence(data, row.id, undefined, fetch);
      if (!row.sourceEvidence) throw new Error(`Selected ${name} platform evidence did not load`);
      platformEvidenceRows[name] = row.id;
    }
    const dataIncrementChecks = {};
    if (helsinki?.metrics.some(metric=>metric.id === 'scheduled_morning_departures_h')) {
      async function observation(data, field, predicate, contract, label, status) {
        const row=data.features.find(row=>row.domain==='livability' && predicate(row.metrics[field]));
        if (!row) throw new Error(`Missing representative increment observation: ${label}`);
        await loadPlatformRowEvidence(data,row.id,undefined,fetch);
        const evidence=row.sourceEvidence?.supplements?.[contract];
        if (!evidence || status && evidence[status[0]]!==status[1]) throw new Error(`Increment evidence/status mismatch: ${label}`);
        const metric=data.metrics.find(metric=>metric.id===field);
        if (metric?.default_weight!==0 || metric.direction!=='neutral' || row.metrics.s_core!=null || row.metrics.s_full!=null || qualityIndex(row.metrics,data.metrics)!==null) throw new Error('Unaccepted increment became a Livability score');
        dataIncrementChecks[label]={id:row.id,value:row.metrics[field],source_contract:contract};
        return evidence;
      }
      for (const [name,predicate] of [['scheduled_positive',value=>Number.isFinite(value)&&value>0],['scheduled_zero',value=>value===0],['scheduled_null',value=>value===null]]) {
        const evidence=await observation(helsinki,'scheduled_morning_departures_h',predicate,'scheduled-transit-supplement-v2',name,['morning_status',name==='scheduled_null'?'no_origin':'observed_schedule']);
        if (evidence.service_date!=='2026-11-24') throw new Error('Matched timetable date changed');
      }
      await observation(helsinki,'registered_comprehensive_school_walk_s',value=>Number.isFinite(value)&&value>0,'service-enrichment-v1','official_school');
      const absent=await observation(candidate,'official_daycare_walk_s',value=>value===null,'service-enrichment-v1','outside_daycare_source_domain');
      if (absent.official_daycare_walk_s.status!=='outside_source_domain') throw new Error('Uncovered service became an observed absence');
      await observation(helsinki,'summer_ndvi_mosaic_mean',value=>Number.isFinite(value)&&value>=-1&&value<=1,'environment-enrichment-v1','summer_ndvi');
      await observation(helsinki,'national_day_transport_contour_overlap_pct',value=>Number.isFinite(value)&&value>0,'environment-enrichment-v1','helsinki_day_noise');
      if (helsinki.metrics.some(metric=>metric.id==='vayla_la_eq_day_road_contour_pct')) {
        await observation(helsinki,'vayla_la_eq_day_road_contour_pct',value=>Number.isFinite(value)&&value>0,'noise-enrichment-v1','vayla_day_road_noise');
        await observation(helsinki,'vayla_la_eq_night_rail_contour_pct',value=>Number.isFinite(value)&&value>0,'noise-enrichment-v1','vayla_night_rail_noise');
        await observation(helsinki,'vayla_la_eq_day_road_point_band_lower_db',value=>value===null,'noise-enrichment-v1','vayla_unknown_point_noise');
      }
    }
    const atlasReviewRef=candidate.catalog?.manifest.evidence?.find(ref=>/environment-enrichment\/atlas\/releases\/.*\/manifest\.json$/.test(ref.url));
    if (atlasReviewRef) {
      const url=new URL(atlasReviewRef.url,candidate.catalog.manifestUrl), bytes=Buffer.from(await (await fetch(url)).arrayBuffer());
      if (bytes.length!==atlasReviewRef.bytes || sha256(bytes)!==atlasReviewRef.sha256) throw new Error('Atlas enrichment HTTP manifest pin mismatch');
      const manifest=JSON.parse(bytes), artifacts={};
      for (const ref of manifest.artifacts) {
        const content=Buffer.from(await (await fetch(new URL(ref.url,url))).arrayBuffer());
        if (content.length!==ref.bytes || sha256(content)!==ref.sha256) throw new Error('Atlas enrichment HTTP artifact pin mismatch');
        artifacts[ref.role]=JSON.parse(content);
      }
      const ids=new Set(candidate.searchIndex.areas.map(area=>area.pno));
      if (artifacts.postal?.areas.length!==3018 || artifacts.postal.areas.some(row=>!ids.has(row.pno)) || new Set(artifacts.postal.areas.map(row=>row.pno)).size!==3018) throw new Error('Atlas enrichment HTTP postal identity mismatch');
      dataIncrementChecks.atlas_review={postal_areas:artifacts.postal.areas.length,compatible_price_geographies:manifest.coverage.prices_postal.identical_source_geometry,planning_items:artifacts.planning.plans.length};
    }
    let atlasRows = null;
    let atlasNativeShards = null;
    if (candidate.atlasWorkspace) {
      const provider = await createAtlasDataProvider({ manifest: candidate.atlasWorkspace.manifest, expectedGeometryRelease: candidate.atlasWorkspace.geometry_release_id, fetch });
      try {
        const detail = await provider.getDetail('20100');
        atlasRows = Object.keys(detail.timeseries ?? {}).length;
        atlasNativeShards = (await provider.getNative('rents')).length;
      } finally { provider.destroy(); }
    }
    const archives = verified.inventory.objects.filter(o => o.key.endsWith('.pmtiles'));
    for (const archive of archives) {
      const source = new PinnedRangeSource({ url: `${origin}/${archive.key}`, ...archive.decoded }, fetch);
      try { await source.getBytes(0, Math.min(16384, archive.decoded.bytes)); } finally { source.destroy(); }
    }
    const candidatePointer = verified.inventory.objects.find(o => o.key === find('platform_candidate').key);
    const head = await fetch(entry('platform_candidate'), { method: 'HEAD' });
    if (head.headers.get('content-length') !== String(candidatePointer.stored.bytes) || head.headers.get('content-encoding')) throw new Error('Pointer HEAD metadata mismatch');
    const options = await fetch(entry('platform_candidate'), { method: 'OPTIONS', headers: { Origin: 'https://example.invalid', 'Access-Control-Request-Headers': 'Range' } });
    if (options.status !== 204 || options.headers.get('access-control-allow-origin') !== '*') throw new Error('CORS preflight mismatch');
    const encoded = verified.inventory.objects.find(o => o.stored.encoding === 'br');
    if (encoded) {
      if (!requests.some(r => r.method === 'GET' && r.headers['Content-Encoding'] === 'br')) throw new Error('Real loaders did not fetch Brotli content');
      const encodedUrl = `${origin}/${encoded.key}`;
      const encodedHead = await fetch(encodedUrl, { method: 'HEAD' });
      if (encodedHead.status !== 200 || encodedHead.headers.get('content-length') !== String(encoded.stored.bytes) || encodedHead.headers.get('content-encoding') !== 'br' || encodedHead.headers.get('etag') !== `"sha256-${encoded.stored.sha256}"` || encodedHead.headers.has('accept-ranges')) throw new Error('Brotli HEAD metadata mismatch');
      const encodedRange = await fetch(encodedUrl, { headers: { Range: 'bytes=0-1' } });
      if (encodedRange.status !== 416 || encodedRange.headers.has('content-encoding')) throw new Error('Brotli range was not rejected');
    }
    const objects = new Map(verified.inventory.objects.map(o => [o.key, o]));
    for (const request of requests) {
      const object = objects.get(request.key);
      const expectedEncoding = object.stored.encoding === 'identity' ? null : object.stored.encoding;
      if (request.headers['Content-Encoding'] !== expectedEncoding || (request.status === 206 && expectedEncoding !== null)) throw new Error(`Unexpected response encoding: ${request.key}`);
    }
    return { passed: true, origin: 'local inventory-only HTTP origin; not a production acceptance', amenity_cells: amenity.cells.features.length, amenity_detail_cell: amenityCellId, pilot_cells: pilot.cells.features.length, candidate_rows: candidate.features.length, previous_rows: previous.features.length, platform_evidence_rows: platformEvidenceRows, data_increment_checks:dataIncrementChecks, atlas_timeseries_fields: atlasRows, atlas_native_rent_shards: atlasNativeShards, pmtiles_archives_ranged: archives.length, requests: requests.length, response_bytes: requests.reduce((n, r) => n + r.bytes, 0), statuses: [...new Set(requests.map(r => r.status))], content_encoding: encoded ? 'Brotli for staged objects; loaders verify decoded release pins' : 'absent; fetched bytes preserve decoded pin bytes', limitations: ['Local Node fetch/loaders; no production CDN, live account, browser/GPU, device or monthly operation measurement'], request_log: requests };
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const args = process.argv.slice(2); let folder, accountPath, http = false;
    while (args.length) {
      const flag = args.shift();
      if (flag === '--package') folder = args.shift();
      else if (flag === '--account-inventory') accountPath = args.shift();
      else if (flag === '--http') http = true;
      else throw new Error(`Unknown argument: ${flag}`);
    }
    if (!folder) throw new Error('Usage: node --experimental-strip-types scripts/check-production-data.mjs --package artifacts/production-data/production-ID [--http] [--account-inventory measured.json]');
    const accountInventory = accountPath ? JSON.parse(await readFile(accountPath, 'utf8')) : undefined;
    const verified = await verifyPackage(folder, { accountInventory });
    const result = { package_id: verified.inventory.package_id, all_reachable_sources_rehashed: true, exact_inventory_and_pointer_snapshots_verified: true, ...verified.budget, ...(http ? { http: await checkHttpLoaders(verified) } : {}) };
    const suffix = sha256(canonical({ package_id: result.package_id, accountInventory: accountInventory ?? null, http })).slice(0, 16);
    const reportPath = resolve(dirname(folder), `preflight-${suffix}.json`);
    await mkdir(dirname(reportPath), { recursive: true }); await writeFile(reportPath, JSON.stringify(result, null, 2) + '\n');
    console.log(JSON.stringify({ report: reportPath, ...result, ...(result.http ? { http: { ...result.http, request_log: `${reportPath}#http.request_log` } } : {}) }, null, 2));
  } catch (error) { console.error(error.stack); process.exitCode = 2; }
}
