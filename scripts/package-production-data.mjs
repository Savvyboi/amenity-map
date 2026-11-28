/** Verified, deterministic upload inventory with optional local Brotli payloads. */
import { readFile, writeFile, mkdir, realpath, stat, mkdtemp, link, rm, rmdir } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, relative, dirname, isAbsolute, extname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { brotliCompress, constants } from 'node:zlib';

const encodeBrotli = promisify(brotliCompress);

export const DEFAULT_ROOTS = [
  { key: 'data/regions/current.json', kind: 'amenity', group: 'amenity' },
  { key: 'data/platform-live/candidate.json', kind: 'platform', group: 'platform_candidate' },
  { key: 'data/platform-live/current.json', kind: 'platform', group: 'platform_previous' },
  { key: 'data/walking-pilot/current.json', kind: 'amenity', group: 'legacy_pilot' },
];
export const sha256 = value => createHash('sha256').update(value).digest('hex');
export const canonical = value => JSON.stringify(value);
const sorted = values => [...values].sort();
export function candidateKeyFromInput(input, publicRoot = resolve('public')) {
  if (typeof input !== 'string' || !input.trim()) throw new Error('Candidate pointer path is required');
  const normalized = input.replaceAll('\\', '/');
  const key = normalized.startsWith('data/') ? normalized : relative(resolve(publicRoot), resolve(input)).replaceAll('\\', '/');
  validateObjectKey(key);
  if (!key.endsWith('.json') || /\/current\.json$/i.test(key)) throw new Error('Candidate must be a distinct JSON pointer; current.json cannot be selected as candidate');
  return key;
}
export function validateObjectKey(key) {
  if (typeof key !== 'string' || !/^data\/[a-zA-Z0-9_./-]+$/.test(key) || key.split('/').some(p => !p || p === '.' || p === '..')) throw new Error(`Unsafe object key: ${key}`);
  if (/(?:^|\/)(?:raw|cache|caches|source-cache|source-caches|spatial-index|spatial-indexes|spool|spools|build|dist|node_modules|photos|street-photos|thumbnails|imagery|satellite)(?:\/|$)/i.test(key)) throw new Error(`Excluded hosted path: ${key}`);
  const extension = extname(key);
  if (!['.json', '.geojson', '.pmtiles'].includes(extension) && !/\/downloads\/[a-zA-Z0-9_-]+\.csv\.gz$/.test(key) && !(extension === '.png' && /\/surface-[a-z_]+\.png$/.test(key))) throw new Error(`Excluded hosted type: ${key}`);
  return key;
}
export async function safeSource(publicRoot, key) {
  validateObjectKey(key);
  const root = await realpath(publicRoot), path = await realpath(resolve(root, key)), offset = relative(root, path);
  if (isAbsolute(offset) || offset === '..' || offset.startsWith('..' + (process.platform === 'win32' ? '\\' : '/'))) throw new Error(`Source escapes public root: ${key}`);
  if (!(await stat(path)).isFile()) throw new Error(`Source is not a regular file: ${key}`);
  return path;
}
export function resolveReference(baseKey, url) {
  if (typeof url !== 'string' || !url || /[\\?#]/.test(url) || /^\/|^[a-z][a-z0-9+.-]*:/i.test(url)) throw new Error(`Expected relative local reference: ${url}`);
  const decoded = decodeURIComponent(url);
  if (/[\\?#]/.test(decoded) || /^\/|^[a-z][a-z0-9+.-]*:/i.test(decoded)) throw new Error(`Unsafe local reference: ${url}`);
  const result = new URL(decoded, `https://inventory.invalid/${baseKey}`);
  return validateObjectKey(result.pathname.slice(1));
}
export async function hashFile(path) {
  const hash = createHash('sha256'); let bytes = 0;
  for await (const chunk of createReadStream(path)) { bytes += chunk.length; hash.update(chunk); }
  return { bytes, sha256: hash.digest('hex') };
}
export function objectHeaders(key, bytes, mutable = false, encoding = 'identity') {
  const type = { '.json': 'application/json; charset=utf-8', '.geojson': 'application/geo+json', '.png': 'image/png', '.pmtiles': 'application/vnd.pmtiles', '.gz': 'application/gzip' }[extname(key)];
  return { 'Content-Type': type, 'Content-Length': String(bytes), 'Cache-Control': mutable ? 'no-cache, no-transform' : 'public, max-age=31536000, immutable, no-transform', ...(key.endsWith('.pmtiles') ? { 'Accept-Ranges': 'bytes' } : {}), ...(encoding === 'br' ? { 'Content-Encoding': 'br' } : {}) };
}
function validPin(pin) {
  return pin && Number.isSafeInteger(pin.bytes) && pin.bytes >= 0 && /^[a-f0-9]{64}$/.test(pin.sha256);
}
export async function buildInventory(options = {}) {
  return buildInventoryWithPayloads(options);
}

async function buildInventoryWithPayloads({ publicRoot = resolve('public'), policyPath = resolve('config/production-budget.v1.json'), roots = DEFAULT_ROOTS, candidate, supplements = [], encoding = 'identity' } = {}, onPayload) {
  if (!['identity', 'br'].includes(encoding)) throw new Error(`Unsupported production encoding: ${encoding}`);
  if (candidate !== undefined) roots = roots.map(root => root.group === 'platform_candidate' ? { ...root, key: candidateKeyFromInput(candidate, publicRoot) } : root);
  const policyBytes = await readFile(policyPath), policy = JSON.parse(policyBytes), objects = new Map(), visited = new Set(), selections = [], snapshots = new Map();
  if (roots.length !== 4 || new Set(roots.map(r => r.group)).size !== 4 || !['amenity', 'platform_candidate', 'platform_previous', 'legacy_pilot'].every(g => roots.some(r => r.group === g))) throw new Error('Exactly one active amenity, candidate, previous platform and legacy pilot root required');
  if (new Set(roots.map(root => root.key)).size !== roots.length) throw new Error('Candidate pointer and all selected roots must be distinct');
  for (const root of roots) {
    if (root.kind !== (root.group.startsWith('platform_') ? 'platform' : 'amenity')) throw new Error(`Invalid selection kind for ${root.group}`);
    if (root.group === 'platform_candidate') candidateKeyFromInput(root.key, publicRoot);
  }
  async function add(key, group, pin, parse = false, mutable = false) {
    validateObjectKey(key);
    if (pin !== undefined && !validPin(pin)) throw new Error(`Invalid checksum/size pin: ${key}`);
    let entry = objects.get(key);
    if (!entry) {
      const source = await safeSource(publicRoot, key), measured = await hashFile(source);
      entry = { key, source: { kind: 'public', key }, decoded: measured, stored: { ...measured, encoding: 'identity' }, headers: objectHeaders(key, measured.bytes, mutable), mutable, groups: [] };
      objects.set(key, entry);
    }
    if (pin && (entry.decoded.bytes !== pin.bytes || entry.decoded.sha256 !== pin.sha256)) throw new Error(`Checksum/size pin mismatch: ${key}`);
    if (!entry.groups.includes(group)) entry.groups.push(group);
    if (!parse) return;
    const bytes = await readFile(await safeSource(publicRoot, key));
    if (sha256(bytes) !== entry.decoded.sha256 || bytes.length !== entry.decoded.bytes) throw new Error(`Source changed during inventory: ${key}`);
    if (mutable) {
      entry.source = { kind: 'snapshot', key: `snapshots/${entry.decoded.sha256}.json`, original_key: key };
      snapshots.set(entry.source.key, bytes);
      if (encoding === 'br' && !entry.mutable) {
        entry.mutable = true;
        entry.headers = objectHeaders(key, entry.stored.bytes, true);
      }
    }
    return JSON.parse(bytes);
  }
  async function ref(base, pin, group, parse = false) {
    if (!validPin(pin) || typeof pin.url !== 'string') throw new Error(`Missing pinned manifest reference in ${base}`);
    const key = resolveReference(base, pin.url);
    return [key, await add(key, group, pin, parse)];
  }
  async function amenity(key, group, pin) {
    const visitKey = group + ':' + key;
    if (visited.has(visitKey)) throw new Error(`Cyclic or duplicate amenity manifest: ${key}`);
    visited.add(visitKey);
    const data = await add(key, group, pin, true);
    if (data.kind === 'regional_catalog') {
      await ref(key, data.municipalities, group);
      for (const region of data.regions) {
        if (!validPin(region.manifest)) throw new Error(`Invalid regional manifest pin: ${key}`);
        await amenity(resolveReference(key, region.manifest.url), group, region.manifest);
      }
    } else if (data.kind === 'walking_pilot' && data.artifacts && typeof data.artifacts === 'object') {
      for (const pin of Object.values(data.artifacts)) await ref(key, pin, group);
    } else throw new Error(`Unsupported amenity manifest: ${key}`);
    return data;
  }
  for (const selection of roots) {
    const pointer = await add(selection.key, selection.group, undefined, true, true);
    const key = resolveReference(selection.key, pointer.manifest_url);
    let data;
    if (selection.kind === 'amenity') data = await amenity(key, selection.group);
    else if (selection.kind === 'platform') {
      if (!validPin(pointer)) throw new Error(`Platform pointer needs manifest pins: ${selection.key}`);
      data = await add(key, selection.group, pointer, true);
      if (data.kind !== 'platform_release' || !Array.isArray(data.domains)) throw new Error(`Unsupported platform manifest: ${key}`);
      for (const pin of [...data.domains.flatMap(d => d.artifacts), ...(data.evidence ?? []), ...(data.search_index ? [data.search_index] : [])]) await ref(key, pin, selection.group);
      for (const domain of data.domains) for (const source of domain.vector_tiles ?? []) for (const pin of [source, ...source.indexes, ...Object.values(source.evidence_index ?? {})]) await ref(key, pin, selection.group);
      if (data.atlas_workspace) {
        const [sidecarKey, sidecar] = await ref(key, data.atlas_workspace.manifest, selection.group, true);
        for (const pin of sidecar.artifacts) await ref(sidecarKey, pin, selection.group);
      }
    } else throw new Error(`Unknown selection kind: ${selection.kind}`);
    selections.push({ ...selection, manifest_key: key, manifest_sha256: objects.get(key).decoded.sha256, release_id: data.release_id });
  }
  if (!Array.isArray(supplements) || supplements.length > 16) throw new Error('At most 16 explicitly pinned supplemental roots allowed');
  const supplementSeen = new Set();
  async function supplement(key, pin, manifest, group = 'supplement') {
    if (/\/(?:current|candidate)\.json$/.test(key)) throw new Error('Supplement must use immutable keys');
    const data = await add(key, group, pin, manifest);
    const visit = `${group}:${key}`;
    if (!manifest || supplementSeen.has(visit)) return;
    supplementSeen.add(visit);
    async function walk(value) {
      if (!value || typeof value !== 'object') return;
      if ('url' in value && ('bytes' in value || 'sha256' in value)) {
        if (!validPin(value)) throw new Error(`Invalid supplemental reference in ${key}`);
        const child = resolveReference(key, value.url);
        await supplement(child, value, value.kind === 'artifact' ? false : value.kind === 'manifest' ? true : /\/(?:manifest(?:-[a-zA-Z0-9_-]+)?\.json)$/.test(child), group);
      } else for (const child of Object.values(value)) await walk(child);
    }
    await walk(data);
  }
  for (const item of supplements) {
    if (!validPin(item) || !['artifact', 'manifest'].includes(item.kind) || item.scope !== undefined && !['active','rollback'].includes(item.scope)) throw new Error('Supplement requires key, bytes, sha256, kind artifact/manifest and optional scope active/rollback');
    await supplement(item.key, item, item.kind === 'manifest', item.scope === 'rollback' ? 'rollback' : 'supplement');
  }
  const ordered = [...objects.values()].sort((a, b) => a.key.localeCompare(b.key, 'en'));
  for (const object of ordered) {
    object.groups.sort();
    if (encoding !== 'br' || object.source.kind === 'snapshot' || object.mutable || !/\.(?:json|geojson)$/.test(object.key)) continue;
    const decoded = await readFile(await safeSource(publicRoot, object.key));
    if (decoded.length !== object.decoded.bytes || sha256(decoded) !== object.decoded.sha256) throw new Error(`Source changed during inventory: ${object.key}`);
    const payload = await encodeBrotli(decoded, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } });
    if (payload.length >= decoded.length) continue;
    object.stored = { bytes: payload.length, sha256: sha256(payload), encoding: 'br' };
    object.payload_key = `payloads/br/${object.stored.sha256}.br`;
    object.headers = objectHeaders(object.key, payload.length, false, 'br');
    if (onPayload) await onPayload(object, payload);
  }
  const inventory = { schema_version: 1, format_revision: encoding === 'br' ? 2 : 1, format: 'verified-production-upload-inventory', storage_mode: encoding === 'br' ? 'brotli' : 'identity; no content encoding or duplicate payload copies', policy_sha256: sha256(policyBytes), selections, supplements, objects: ordered };
  const packageId = 'production-' + sha256(canonical(inventory)).slice(0, 24);
  return { inventory: { ...inventory, package_id: packageId }, snapshots, policy };
}
export function evaluateBudgets(inventory, policy, accountInventory) {
  const sum = objects => objects.reduce((n, o) => n + o.stored.bytes, 0);
  const active = inventory.objects.filter(o => o.groups.some(g => ['amenity', 'platform_candidate', 'supplement'].includes(g)));
  const candidate = inventory.objects.find(o => o.groups.includes('platform_candidate') && o.mutable), previous = inventory.objects.find(o => o.groups.includes('platform_previous') && o.mutable);
  // Keep an additional version while current is atomically replaced; conservative even on stores without versioning.
  const activationBytes = candidate.stored.bytes;
  const retained = sum(inventory.objects), activeBytes = sum(active) + candidate.stored.bytes;
  const limit = policy.storage;
  for (const name of ['active_map_data_max_bytes', 'retained_map_data_max_bytes', 'cloudflare_account_target_max_bytes']) if (!Number.isSafeInteger(limit[name]) || limit[name] <= 0) throw new Error(`Invalid production storage limit: ${name}`);
  const check = (bytes, max_bytes) => ({ bytes, max_bytes, passed: bytes <= max_bytes, headroom_bytes: max_bytes - bytes });
  let other = null;
  if (accountInventory !== undefined) {
    if (accountInventory.schema_version !== 1 || typeof accountInventory.measurement?.as_of !== 'string' || !Number.isFinite(Date.parse(accountInventory.measurement.as_of)) || typeof accountInventory.measurement?.source !== 'string' || !accountInventory.measurement.source.trim() || accountInventory.scope !== 'all-account-objects-excluding-proposed-map-keys') throw new Error('Account inventory needs measurement source/date and explicit excluding-proposed-map-keys scope');
    const seen = new Set(); other = 0;
    for (const field of ['other_account_objects', 'unreferenced_map_objects', 'temporary_staging_objects']) {
      if (!Array.isArray(accountInventory[field])) throw new Error(`Account inventory missing ${field}`);
      for (const object of accountInventory[field]) {
        if (typeof object.bucket !== 'string' || !object.bucket || typeof object.key !== 'string' || !object.key || !Number.isSafeInteger(object.stored_bytes) || object.stored_bytes < 0) throw new Error('Malformed account object');
        const id = object.bucket + '\0' + object.key;
        if (seen.has(id)) throw new Error(`Duplicate account inventory object: ${object.key}`);
        seen.add(id); other += object.stored_bytes;
        if (!Number.isSafeInteger(other)) throw new Error('Account inventory exceeds safe integer range');
      }
    }
  }
  const checks = { active_map: check(activeBytes, limit.active_map_data_max_bytes), retained_map_and_activation_peak: check(retained + activationBytes, limit.retained_map_data_max_bytes), account: other === null ? { bytes: null, max_bytes: limit.cloudflare_account_target_max_bytes, passed: null, status: 'unverified: measured whole-account inventory not supplied' } : { ...check(retained + activationBytes + other, limit.cloudflare_account_target_max_bytes), other_measured_bytes: other, measurement: accountInventory.measurement, status: 'arithmetic against caller-supplied inventory; not a live cloud audit' } };
  return { checks, passed: Object.values(checks).every(c => c.passed !== false), caller_supplied_account_inventory: other !== null, live_account_verified: false, free_tier_operations_verified: false, objects: inventory.objects.length, object_versions_including_activation: inventory.objects.length + 1, stored_bytes: retained, decoded_bytes: inventory.objects.reduce((n, o) => n + o.decoded.bytes, 0), active_graph_objects: active.length, active_graph_bytes: sum(active), activation_extra_version_bytes: activationBytes, previous_pointer_bytes: previous.stored.bytes };
}
export function uploadPlan(inventory) {
  const candidate = inventory.objects.find(o => o.groups.includes('platform_candidate') && o.mutable), previous = inventory.objects.find(o => o.groups.includes('platform_previous') && o.mutable);
  const plan = {
    schema_version: 1, package_id: inventory.package_id, mode: 'dry-run only; no credentials, network mutations or deployment',
    cors: { allowed_methods: ['GET', 'HEAD'], allowed_origins: ['*'], allowed_headers: ['Range', 'If-Match', 'If-None-Match'], exposed_headers: ['Content-Range', 'Content-Length', 'Accept-Ranges', 'ETag', 'Cache-Control'], credentials: false },
    stored_content_encoding: 'absent for every object; PMTiles must never be recompressed or transformed',
    integrity: 'Upload stored.sha256/bytes; verify decoded.sha256/bytes after HTTP retrieval. Provider ETag must be stable and strong for ranges; it is not assumed to equal SHA-256. Preserve sha256 as uploader metadata.',
    steps: [
      { order: 1, action: 'Re-run check-production-data immediately before upload; measure all account buckets plus unreferenced and staging objects. Stop on budget/pin failure.' },
      { order: 2, action: 'For each immutable object, HEAD existing key and verify hash metadata/size; refuse a conflicting key. Upload absent objects before pointers, preserving exact keys/headers.', objects: inventory.objects.filter(o => !o.mutable).length },
      { order: 3, action: 'Verify all uploaded object sizes/checksums, JSON loaders, CORS, cache policy and exact PMTiles 206 byte ranges over the proposed production HTTPS origin. Run browser/device/data acceptance.' },
      { order: 4, action: 'Publish or verify candidate and amenity/pilot pointers only after their graph exists. Keep platform current unchanged.', keys: inventory.objects.filter(o => o.mutable && o !== previous).map(o => o.key) },
      { order: 5, action: 'After acceptance, replace current in one atomic object PUT. Require expected current hash below; use a provider-supported conditional write if available, otherwise require a single-writer lock and compare immediately before PUT.', target_key: previous.key, expected_before_sha256: previous.decoded.sha256, source_snapshot: candidate.source.key, after_sha256: candidate.decoded.sha256, bytes: candidate.stored.bytes },
      { order: 6, action: 'Rollback with the saved previous pointer in one atomic object PUT after verifying its immutable graph. Retain only the bounded union enumerated here; inventory other existing objects separately. This tool never deletes.', target_key: previous.key, source_snapshot: previous.source.key, after_sha256: previous.decoded.sha256 },
    ],
    proposed_puts_upper_bound: inventory.objects.length + 1,
    note: 'PUT/HEAD/verification counts are one planned release, not monthly Class A/B usage or proof of account free-tier compliance. No temporary duplicate prefix is proposed.',
  };
  if (inventory.storage_mode === 'brotli') {
    plan.cors.exposed_headers.push('Content-Encoding');
    plan.destination = 'Stage in a fresh separate bucket or URL prefix, preserving every relative object key. Leave the existing production destination and pointers untouched.';
    plan.stored_content_encoding = 'Serve encoded payload_key bytes with Content-Encoding: br and stored Content-Length. Serve identity objects directly from source with Content-Encoding absent. PMTiles must never be recompressed or transformed.';
    plan.steps[1].action = 'For each immutable object in the isolated destination, HEAD any existing object and verify stored SHA-256 metadata, stored size and Content-Encoding before reuse. Refuse any conflicting representation, including identity versus br. Upload absent objects before pointers with exact keys and headers.';
    plan.steps[2].action = 'Verify stored sizes/checksums, Content-Encoding, HTTP-decoded hashes, JSON loaders, CORS, cache policy and exact PMTiles 206 byte ranges over the isolated HTTPS origin. Run browser/device/data acceptance.';
    plan.steps[3].action = 'Publish or verify candidate and amenity/pilot pointers only in the isolated destination after their graph exists. Keep both platform current and the live production destination unchanged during review.';
    plan.steps[4].action = 'Only after separate authorization and acceptance, initialize the isolated platform current from the verified previous snapshot if absent. Atomically replace that isolated pointer using the expected hash below and a conditional write or a single-writer lock. Any move of public traffic requires separate authorization.';
    plan.steps[5].action = 'Rollback in the isolated destination using the saved previous pointer and an atomic object PUT after verifying its graph. Inventory all existing production objects separately. This tool never deletes.';
    plan.note = 'Count the full isolated destination as additional storage until an authorized cutover and explicit retirement. Planned PUT/HEAD/verification counts do not measure monthly Class A/B use or verify free-tier compliance.';
  }
  return plan;
}
export async function writePackage({ outputRoot = resolve('artifacts/production-data'), ...options } = {}) {
  const payloads = new Map();
  let staging;
  try {
    const { inventory, snapshots, policy } = await buildInventoryWithPayloads(options, async (object, bytes) => {
      if (payloads.has(object.payload_key)) return;
      if (!staging) {
        await mkdir(outputRoot, { recursive: true });
        staging = await mkdtemp(resolve(outputRoot, '.brotli-'));
      }
      const path = resolve(staging, `${object.stored.sha256}.br`);
      payloads.set(object.payload_key, { path, stored: object.stored });
      await writeFile(path, bytes, { flag: 'wx' });
    });
    const budget = evaluateBudgets(inventory, policy);
    if (!budget.passed) throw new Error('Production map storage budget exceeded');
    const folder = resolve(outputRoot, inventory.package_id);
    await mkdir(folder, { recursive: true });
    async function immutableWrite(key, bytes) {
      const path = resolve(folder, key); await mkdir(dirname(path), { recursive: true });
      try {
        if (inventory.storage_mode === 'brotli') {
          if (!staging) staging = await mkdtemp(resolve(outputRoot, '.brotli-'));
          const staged = resolve(staging, `metadata-${sha256(key)}`);
          try {
            await writeFile(staged, bytes, { flag: 'wx' });
            await link(staged, path);
          } finally {
            await rm(staged, { force: true });
          }
        } else await writeFile(path, bytes, { flag: 'wx' });
      }
      catch (error) { if (error.code !== 'EEXIST') throw error; if (!(await readFile(path)).equals(Buffer.from(bytes))) throw new Error(`Refusing to overwrite production package: ${path}`); }
    }
    for (const [key, { path, stored }] of payloads) {
      const target = resolve(folder, key);
      await mkdir(dirname(target), { recursive: true });
      try { await link(path, target); }
      catch (error) { if (error.code !== 'EEXIST') throw error; }
      const measured = await hashFile(target);
      if (measured.bytes !== stored.bytes || measured.sha256 !== stored.sha256) throw new Error(`Refusing conflicting production payload: ${target}`);
    }
    for (const [key, bytes] of snapshots) await immutableWrite(key, bytes);
    const serializedInventory = JSON.stringify(inventory, null, 2) + '\n';
    if (inventory.storage_mode !== 'brotli') await immutableWrite('inventory.json', serializedInventory);
    await immutableWrite('upload-plan.json', JSON.stringify(uploadPlan(inventory), null, 2) + '\n');
    await immutableWrite('receipt.json', JSON.stringify({ package_id: inventory.package_id, inventory_sha256: sha256(canonical(inventory)), budget, payload_copies: payloads.size, all_payload_hashes_checked: true, remote_actions: 0 }, null, 2) + '\n');
    if (inventory.storage_mode === 'brotli') await immutableWrite('inventory.json', serializedInventory);
    return { folder, inventory, budget };
  } finally {
    if (staging) {
      await Promise.all([...payloads.values()].map(({ path }) => rm(path, { force: true })));
      await rmdir(staging);
    }
  }
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    let supplements = [], candidate, encoding; const args = process.argv.slice(2), seen = new Set();
    while (args.length) {
      const flag = args.shift();
      if (!['--candidate', '--supplements', '--encoding'].includes(flag) || seen.has(flag) || !args.length || args[0].startsWith('--')) throw new Error('Usage: node scripts/package-production-data.mjs [--candidate public-relative-key-or-pointer-path] [--supplements pinned-roots.json] [--encoding identity|br]');
      seen.add(flag);
      if (flag === '--candidate') candidate = args.shift();
      else if (flag === '--encoding') encoding = args.shift();
      else supplements = JSON.parse(await readFile(args.shift(), 'utf8'));
    }
    const { folder, budget } = await writePackage({ supplements, candidate, encoding }); console.log(JSON.stringify({ folder, ...budget }, null, 2));
  } catch (error) { console.error(error.message); process.exitCode = 2; }
}
