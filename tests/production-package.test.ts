import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, mkdir, readFile, writeFile, rm, readdir, unlink } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { get } from 'node:http';
import { brotliCompressSync, brotliDecompressSync, constants, gzipSync } from 'node:zlib';
// @ts-expect-error Standalone Node tooling deliberately has no runtime TS dependency.
import { buildInventory, writePackage, evaluateBudgets, resolveReference, validateObjectKey, candidateKeyFromInput, sha256 } from '../scripts/package-production-data.mjs';
// @ts-expect-error Standalone Node tooling deliberately has no runtime TS dependency.
import { verifyPackage, createInventoryServer } from '../scripts/check-production-data.mjs';

async function fixture(t: { after: (fn: () => Promise<void>) => void }) {
  const root = await mkdtemp(resolve(tmpdir(), 'amenity-production-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const publicRoot = resolve(root, 'public'), outputRoot = resolve(root, 'output'), policyPath = resolve(root, 'policy.json');
  const policy = { storage: { active_map_data_max_bytes: 100_000, retained_map_data_max_bytes: 200_000, cloudflare_account_target_max_bytes: 300_000 } };
  await writeFile(policyPath, JSON.stringify(policy));
  const put = async (key: string, value: unknown) => {
    const bytes = Buffer.isBuffer(value) ? value : Buffer.from(JSON.stringify(value));
    const path = resolve(publicRoot, key); await mkdir(dirname(path), { recursive: true }); await writeFile(path, bytes);
    return { bytes: bytes.length, sha256: sha256(bytes) as string };
  };
  const regional = 'data/regions/releases/v1/manifest.json', pilot = 'data/walking-pilot/releases/v1/manifest.json';
  const payload = await put('data/shared/rows.json', { observed: 0, unavailable: null });
  const archive = await put('data/vector/city.pmtiles', Buffer.from('PMTiles-fixture-byte-range-data'));
  const rows = { url: '../../../shared/rows.json', ...payload };
  const catalogue = await put('data/regions/releases/v1/municipalities.json', []);
  const municipal = await put('data/regions/releases/v1/city/manifest.json', { kind: 'walking_pilot', release_id: 'municipal-v1', artifacts: { rows: { ...rows, url: '../../../../shared/rows.json' } } });
  await put(regional, { kind: 'regional_catalog', release_id: 'region-v1', municipalities: { url: 'municipalities.json', ...catalogue }, regions: [{ manifest: { url: 'city/manifest.json', ...municipal } }] });
  await put(pilot, { kind: 'walking_pilot', release_id: 'pilot-v1', artifacts: { rows } });
  for (const name of ['regions', 'walking-pilot']) await put(`data/${name}/current.json`, { schema_version: 1, manifest_url: 'releases/v1/manifest.json' });
  const sidecar = await put('data/atlas-extended/releases/v1/manifest.json', { artifacts: [rows] });
  const manifest = (release: string) => ({ kind: 'platform_release', release_id: release, domains: [{ domain: 'livability', artifacts: [rows], vector_tiles: [{ url: '../../../vector/city.pmtiles', ...archive, indexes: [rows], evidence_index: { all: rows } }] }], evidence: [rows], atlas_workspace: { manifest: { url: '../../../atlas-extended/releases/v1/manifest.json', ...sidecar } } });
  for (const [filename, release] of [['candidate', 'vector-v2'], ['current', 'json-v1']]) {
    const pin = await put(`data/platform-live/releases/${release}/manifest.json`, manifest(release));
    await put(`data/platform-live/${filename}.json`, { schema_version: 1, manifest_url: `releases/${release}/manifest.json`, ...pin });
  }
  await put('data/unreferenced/cache.json', { shouldNeverBeUploaded: true });
  return { root, publicRoot, outputRoot, policyPath, policy, put, options: { publicRoot, outputRoot, policyPath } };
}

test('production package follows explicit runtime reachability, checks pins and reproduces without payload copies', async t => {
  const f = await fixture(t), first = await writePackage(f.options), second = await writePackage(f.options);
  assert.equal(first.folder, second.folder);
  const inventory = first.inventory;
  assert.equal(inventory.format_revision, 1);
  assert.equal(inventory.objects.filter((o: any) => o.key === 'data/shared/rows.json').length, 1);
  assert.deepEqual(inventory.objects.find((o: any) => o.key === 'data/shared/rows.json').groups, ['amenity', 'legacy_pilot', 'platform_candidate', 'platform_previous']);
  assert.equal(inventory.objects.some((o: any) => o.key.includes('unreferenced')), false);
  assert.ok(inventory.objects.every((o: any) => o.stored.encoding === 'identity' && o.stored.sha256 === o.decoded.sha256 && !('Content-Encoding' in o.headers)));
  assert.deepEqual((await readdir(first.folder)).sort(), ['inventory.json', 'receipt.json', 'snapshots', 'upload-plan.json']);
  assert.equal((await readdir(resolve(first.folder, 'snapshots'))).length, 3, 'identical amenity/pilot pointers share one local snapshot');
  const checked = await verifyPackage(first.folder, f.options);
  assert.equal(checked.budget.stored_bytes, inventory.objects.reduce((n: number, o: any) => n + o.stored.bytes, 0));
  assert.equal(checked.budget.object_versions_including_activation, inventory.objects.length + 1);
  assert.equal(checked.budget.checks.account.passed, null);
  assert.equal(checked.budget.live_account_verified, false);
});

test('an explicitly pinned rollback graph counts retained bytes without inflating active data or crawling opaque provenance', async t => {
  const f=await fixture(t), baseline=await writePackage(f.options);
  const opaque=await f.put('data/retention/releases/r1/old/manifest.json',{source:{url:'../../../../cache/private.zip',bytes:5,sha256:'0'.repeat(64)}});
  const rows=await f.put('data/retention/releases/r1/old/rows.json',{old:Array.from({length:100},(_,i)=>i)});
  const key='data/retention/releases/r1/manifest.json';
  const pin=await f.put(key,{objects:[{url:'old/manifest.json',...opaque,kind:'artifact'},{url:'old/rows.json',...rows,kind:'artifact'}]});
  const selected=await writePackage({...f.options,supplements:[{key,...pin,kind:'manifest',scope:'rollback'}]});
  assert.equal(selected.budget.active_graph_bytes,baseline.budget.active_graph_bytes);
  assert.ok(selected.budget.stored_bytes>baseline.budget.stored_bytes);
  assert.deepEqual(selected.inventory.objects.find((item:any)=>item.key.endsWith('/old/manifest.json')).groups,['rollback']);
  assert.equal(selected.inventory.objects.some((item:any)=>item.key.includes('/cache/')),false);
  await verifyPackage(selected.folder,f.options);
  await f.put('data/retention/releases/r1/old/rows.json',{});
  await assert.rejects(verifyPackage(selected.folder,f.options),/mismatch/);
  await assert.rejects(buildInventory({...f.options,supplements:[{key,...pin,kind:'manifest',scope:'unmeasured'}]}),/scope/);
});

test('alternate named candidate is recorded and preflight rebuilds that selection while current stays separate', async t => {
  const f = await fixture(t), alternate = 'data/platform-live/candidate-next.json';
  const pointer = JSON.parse(await readFile(resolve(f.publicRoot, 'data/platform-live/candidate.json'), 'utf8'));
  await f.put(alternate, pointer);
  const selected = await writePackage({ ...f.options, candidate: alternate });
  const candidateSelection = selected.inventory.selections.find((s: any) => s.group === 'platform_candidate');
  assert.equal(candidateSelection.key, alternate);
  assert.equal(selected.inventory.objects.some((o: any) => o.key === 'data/platform-live/candidate.json'), false);
  assert.equal(selected.inventory.selections.find((s: any) => s.group === 'platform_previous').key, 'data/platform-live/current.json');
  assert.equal(candidateKeyFromInput(resolve(f.publicRoot, alternate), f.publicRoot), alternate);
  assert.equal((await writePackage({ ...f.options, candidate: resolve(f.publicRoot, alternate) })).folder, selected.folder);
  // A broken default candidate must have no effect on verification of the recorded alternate.
  await f.put('data/platform-live/candidate.json', { invalid: true });
  assert.equal((await verifyPackage(selected.folder, f.options)).inventory.package_id, selected.inventory.package_id);
  await mkdir(resolve(f.root, 'config'));
  await writeFile(resolve(f.root, 'config/production-budget.v1.json'), JSON.stringify(f.policy));
  const script = resolve('scripts/package-production-data.mjs');
  const cli = await promisify(execFile)(process.execPath, [script, '--candidate', resolve(f.publicRoot, alternate)], { cwd: f.root });
  const cliResult = JSON.parse(cli.stdout);
  assert.equal((await verifyPackage(cliResult.folder, f.options)).inventory.package_id, selected.inventory.package_id);
  await assert.rejects(promisify(execFile)(process.execPath, [script, '--candidate', 'data/platform-live/current.json'], { cwd: f.root }), (error: any) => error.code === 2 && /current.json cannot be selected/.test(error.stderr));
  await assert.rejects(writePackage({ ...f.options, candidate: 'data/platform-live/current.json' }), /current.json cannot be selected/);
  assert.throws(() => candidateKeyFromInput(resolve(f.publicRoot, 'data/platform-live/current.json'), f.publicRoot), /current.json cannot be selected/);
  assert.throws(() => candidateKeyFromInput(resolve(f.root, 'outside.json'), f.publicRoot), /Unsafe object key/);
});

test('preflight rejects same-size payload tampering, removed pins and injected unreferenced objects', async t => {
  const f = await fixture(t), pack = await writePackage(f.options);
  const path = resolve(f.publicRoot, 'data/shared/rows.json'), original = await readFile(path);
  const changed = Buffer.from(original); changed[changed.length - 2] ^= 1; await writeFile(path, changed);
  await assert.rejects(verifyPackage(pack.folder, f.options), /Checksum\/size pin mismatch/);
  await writeFile(path, original);
  const inventoryPath = resolve(pack.folder, 'inventory.json'), saved = await readFile(inventoryPath);
  const edited = JSON.parse(saved.toString()); edited.objects.push({ key: 'data/unreferenced/cache.json' });
  await writeFile(inventoryPath, JSON.stringify(edited));
  await assert.rejects(verifyPackage(pack.folder, f.options), /differs from current manifest-reachable/);
  await writeFile(inventoryPath, saved);
  const manifestPath = resolve(f.publicRoot, 'data/platform-live/releases/vector-v2/manifest.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8')); delete manifest.domains[0].artifacts[0].sha256;
  await writeFile(manifestPath, JSON.stringify(manifest));
  await assert.rejects(buildInventory(f.options), /Checksum\/size pin mismatch/);
});

test('preflight rejects a corrupted rollback snapshot and changed pointer without overwriting packages', async t => {
  const f = await fixture(t), pack = await writePackage(f.options);
  const oldPointer = pack.inventory.objects.find((o: any) => o.key === 'data/platform-live/current.json');
  const snapshotPath = resolve(pack.folder, oldPointer.source.key), saved = await readFile(snapshotPath);
  await writeFile(snapshotPath, Buffer.alloc(saved.length));
  await assert.rejects(verifyPackage(pack.folder, f.options), /Pointer snapshot mismatch/);
  await assert.rejects(writePackage(f.options), /Refusing to overwrite production package/);
  await writeFile(snapshotPath, saved);
  await f.put('data/platform-live/current.json', { schema_version: 1, manifest_url: 'releases/vector-v2/manifest.json', ...pack.inventory.objects.find((o: any) => o.key.endsWith('vector-v2/manifest.json')).decoded });
  await assert.rejects(verifyPackage(pack.folder, f.options), /differs from current manifest-reachable/);
});

test('excluded data, image binaries, archives and encoded URL escapes cannot enter upload inventory', () => {
  for (const key of ['data/raw/scene.json', 'data/cache/source.json', 'data/photos/derived.json', 'data/a/image.jpg', 'data/a/scene.tif', 'data/a/source.sqlite', 'data/a/development.tar.gz', 'data/a/photo.png', 'data/a/../other.json']) assert.throws(() => validateObjectKey(key), /Excluded|Unsafe/);
  for (const url of ['https://external.invalid/data/x.json', '//external.invalid/data/x.json', '../../../../secret.json', '%2fdata/x.json', 'https%3A//external.invalid/data/x.json', '..%5csecret.json', 'x.json?cache=1', 'x.json#fragment']) assert.throws(() => resolveReference('data/regions/current.json', url), /Expected|Unsafe/);
  assert.equal(validateObjectKey('data/a/surface-access.png'), 'data/a/surface-access.png');
  assert.equal(validateObjectKey('data/atlas/downloads/current.csv.gz'), 'data/atlas/downloads/current.csv.gz');
});

test('all explicit account categories and conservative pointer staging count against budgets', async t => {
  const f = await fixture(t), { inventory } = await buildInventory(f.options);
  const account = { schema_version: 1, measurement: { as_of: '2026-11-21T00:00:00Z', source: 'isolated test fixture, not a real measurement' }, scope: 'all-account-objects-excluding-proposed-map-keys', other_account_objects: [{ bucket: 'site', key: 'index.html', stored_bytes: 10 }], unreferenced_map_objects: [{ bucket: 'map', key: 'old.json', stored_bytes: 20 }], temporary_staging_objects: [{ bucket: 'map', key: 'staged.json', stored_bytes: 30 }] };
  const budget = evaluateBudgets(inventory, f.policy, account);
  assert.equal(budget.checks.account.bytes, budget.stored_bytes + budget.activation_extra_version_bytes + 60);
  assert.equal(budget.checks.account.passed, true);
  assert.equal(budget.live_account_verified, false);
  const low = { storage: { ...f.policy.storage, retained_map_data_max_bytes: budget.stored_bytes } };
  assert.equal(evaluateBudgets(inventory, low).checks.retained_map_and_activation_peak.passed, false);
  account.temporary_staging_objects[0].stored_bytes = 300_000;
  assert.equal(evaluateBudgets(inventory, f.policy, account).checks.account.passed, false);
  const pack = await writePackage(f.options);
  await assert.rejects(verifyPackage(pack.folder, { ...f.options, accountInventory: account }), /Production storage preflight failed/);
  account.temporary_staging_objects[0] = account.unreferenced_map_objects[0];
  assert.throws(() => evaluateBudgets(inventory, f.policy, account), /Duplicate account inventory/);
  assert.throws(() => evaluateBudgets(inventory, f.policy, { ...account, scope: 'some bucket' }), /explicit excluding-proposed/);
  await writeFile(f.policyPath, JSON.stringify({ storage: { ...f.policy.storage, active_map_data_max_bytes: 1 } }));
  await assert.rejects(writePackage(f.options), /Production map storage budget exceeded/);
});

test('supplements are opt-in and pinned; opaque provenance does not accidentally publish source caches', async t => {
  const f = await fixture(t);
  const observed = await f.put('data/transit-expansion/releases/v1/observed.json', { routes: 0 });
  const opaque = await f.put('data/transit-expansion/releases/v1/provenance.json', { source: { url: '../../../raw/not-hosted.json', bytes: 10, sha256: 'a'.repeat(64) } });
  const rootPin = await f.put('data/transit-expansion/releases/v1/manifest.json', { artifacts: [{ url: 'observed.json', ...observed }, { url: 'provenance.json', ...opaque }] });
  const base = await buildInventory(f.options);
  assert.equal(base.inventory.objects.some((o: any) => o.key.includes('transit-expansion')), false);
  const supplement = { key: 'data/transit-expansion/releases/v1/manifest.json', ...rootPin, kind: 'manifest' };
  const extended = await buildInventory({ ...f.options, supplements: [supplement] });
  assert.equal(extended.inventory.objects.filter((o: any) => o.groups.includes('supplement')).length, 3);
  assert.ok(evaluateBudgets(extended.inventory, f.policy).active_graph_bytes > evaluateBudgets(base.inventory, f.policy).active_graph_bytes);
  await assert.rejects(buildInventory({ ...f.options, supplements: [{ ...supplement, sha256: '0'.repeat(64) }] }), /Checksum\/size pin mismatch/);
});

test('inventory HTTP origin serves exact identity ranges and headers and refuses unreferenced keys', async t => {
  const f = await fixture(t), pack = await writePackage(f.options);
  const { server } = createInventoryServer(pack.inventory, pack.folder, f.publicRoot);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); });
  const address = server.address(); assert.ok(address && typeof address === 'object');
  const origin = `http://127.0.0.1:${address.port}`;
  const response = await fetch(`${origin}/data/vector/city.pmtiles`, { headers: { Range: 'bytes=2-9', 'Accept-Encoding': 'gzip' } });
  assert.equal(response.status, 206); assert.equal(response.headers.get('content-range'), 'bytes 2-9/31');
  assert.equal(response.headers.get('content-length'), '8'); assert.equal(response.headers.get('content-encoding'), null);
  assert.equal(response.headers.get('cache-control'), 'public, max-age=31536000, immutable, no-transform');
  assert.equal(await response.text(), 'Tiles-fi');
  assert.equal((await fetch(`${origin}/data/vector/city.pmtiles`, { headers: { Range: 'bytes=0-999999' } })).status, 416);
  const head = await fetch(`${origin}/data/platform-live/current.json`, { method: 'HEAD' });
  assert.equal(head.status, 200); assert.equal(head.headers.get('cache-control'), 'no-cache, no-transform'); assert.equal(await head.text(), '');
  assert.equal((await fetch(`${origin}/data/unreferenced/cache.json`)).status, 404);
  assert.equal((await fetch(`${origin}/data/vector/city.pmtiles`, { method: 'POST' })).status, 405);
  await f.put('data/vector/city.pmtiles', Buffer.from('tampered'));
  assert.equal((await fetch(`${origin}/data/vector/city.pmtiles`, { headers: { Range: 'bytes=0-3' } })).status, 500);
});

async function brotliFixture(t: Parameters<typeof fixture>[0]) {
  const f = await fixture(t);
  const json = 'data/compact/rows.json';
  const duplicate = 'data/compact/duplicate.json';
  const geojson = 'data/compact/cells.geojson';
  const tiny = 'data/compact/tiny.json';
  const png = 'data/compact/surface-access.png';
  const csv = 'data/compact/downloads/current.csv.gz';
  const rows = Array.from({ length: 30 }, (_, i) => ({ id: `cell-${i}`, observed: 0, unavailable: null, source: 'example-source' }));
  const collection = { type: 'FeatureCollection', features: rows.map(properties => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [24, 60] }, properties })) };
  const entries = [[json, rows], [duplicate, rows], [geojson, collection], [tiny, 0], [png, Buffer.alloc(512)], [csv, gzipSync('id,observed\ncell-0,0\n')]] as const;
  const sourceBytes = new Map(entries.map(([key, value]) => [key, Buffer.isBuffer(value) ? value : Buffer.from(JSON.stringify(value))]));
  const references = await Promise.all(entries.map(async ([key]) => ({ url: key.slice('data/compact/'.length), ...await f.put(key, sourceBytes.get(key)) })));
  const key = 'data/compact/manifest.json';
  const pin = await f.put(key, { artifacts: references });
  const options = { ...f.options, encoding: 'br', supplements: [{ key, ...pin, kind: 'manifest' }] };
  const pack = await writePackage(options);
  return { f, options, pack, sourceBytes, json, duplicate, geojson, tiny, png, csv };
}

test('Brotli packages stage deterministic quality-5 bytes while preserving decoded pins and identity formats', async t => {
  const { f, options, pack, sourceBytes, json, duplicate, geojson, tiny, png, csv } = await brotliFixture(t);
  const inventory = pack.inventory;
  assert.equal(inventory.format_revision, 2);
  assert.equal(inventory.storage_mode, 'brotli');
  assert.deepEqual((await buildInventory(options)).inventory, inventory);
  assert.equal((await writePackage(options)).folder, pack.folder);
  const object = (key: string) => inventory.objects.find((item: any) => item.key === key);
  for (const [key, bytes] of sourceBytes) assert.deepEqual(await readFile(resolve(f.publicRoot, key)), bytes);
  for (const key of [json, duplicate, geojson]) {
    const entry = object(key);
    const original = await readFile(resolve(f.publicRoot, key));
    const encoded = await readFile(resolve(pack.folder, entry.payload_key));
    assert.equal(entry.payload_key, `payloads/br/${sha256(encoded)}.br`);
    assert.deepEqual(entry.stored, { bytes: encoded.length, sha256: sha256(encoded), encoding: 'br' });
    assert.deepEqual(entry.decoded, { bytes: original.length, sha256: sha256(original) });
    assert.equal(entry.headers['Content-Encoding'], 'br');
    assert.equal(entry.headers['Content-Length'], String(encoded.length));
    assert.ok(encoded.length < original.length);
    assert.deepEqual(brotliDecompressSync(encoded), original);
    assert.deepEqual(encoded, brotliCompressSync(original, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }));
  }
  assert.equal(object(json).payload_key, object(duplicate).payload_key);
  for (const key of [tiny, png, csv, 'data/vector/city.pmtiles', ...inventory.selections.map((selection: any) => selection.key)]) {
    const entry = object(key);
    assert.equal(entry.stored.encoding, 'identity');
    assert.equal(entry.stored.sha256, entry.decoded.sha256);
    assert.equal(entry.payload_key, undefined);
    assert.equal(entry.headers['Content-Encoding'], undefined);
  }
  const checked = await verifyPackage(pack.folder, f.options);
  assert.equal(checked.budget.stored_bytes, inventory.objects.reduce((n: number, item: any) => n + item.stored.bytes, 0));
  assert.ok(checked.budget.stored_bytes < inventory.objects.reduce((n: number, item: any) => n + item.decoded.bytes, 0));
});

test('Brotli verification rejects missing and corrupt payloads and forged decoded pins', async t => {
  const { f, pack, json } = await brotliFixture(t);
  const inventoryPath = resolve(pack.folder, 'inventory.json');
  const saved = await readFile(inventoryPath);
  const forged = JSON.parse(saved.toString());
  const entry = forged.objects.find((item: any) => item.key === json);
  const payloadPath = resolve(pack.folder, entry.payload_key);
  const encoded = await readFile(payloadPath);
  await unlink(payloadPath);
  await assert.rejects(verifyPackage(pack.folder, f.options), { code: 'ENOENT' });
  const corrupt = Buffer.from(encoded);
  corrupt[0] ^= 1;
  await writeFile(payloadPath, corrupt);
  await assert.rejects(verifyPackage(pack.folder, f.options), /Stored bytes differ from inventory/);
  await writeFile(payloadPath, encoded);
  entry.decoded.sha256 = '0'.repeat(64);
  await writeFile(inventoryPath, JSON.stringify(forged));
  await assert.rejects(verifyPackage(pack.folder, f.options), /differs from current manifest-reachable/);
  await writeFile(inventoryPath, saved);
  await verifyPackage(pack.folder, f.options);
});

test('Brotli HTTP origin sends the staged representation and keeps PMTiles byte ranges', async t => {
  const { f, pack, json } = await brotliFixture(t);
  const entry = pack.inventory.objects.find((item: any) => item.key === json);
  const original = await readFile(resolve(f.publicRoot, json));
  const encoded = await readFile(resolve(pack.folder, entry.payload_key));
  const { server } = createInventoryServer(pack.inventory, pack.folder, f.publicRoot);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); });
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const origin = `http://127.0.0.1:${address.port}`;
  const url = `${origin}/${json}`;
  const wire = await new Promise<Buffer>((resolve, reject) => {
    get(url, { headers: { 'Accept-Encoding': 'br' } }, async response => {
      try {
        assert.equal(response.statusCode, 200);
        assert.equal(response.headers['content-encoding'], 'br');
        assert.equal(response.headers['content-length'], String(encoded.length));
        const chunks: Buffer[] = [];
        for await (const chunk of response) chunks.push(chunk);
        resolve(Buffer.concat(chunks));
      } catch (error) { reject(error); }
    }).once('error', reject);
  });
  assert.deepEqual(wire, encoded);
  const decoded = await fetch(url, { headers: { 'Accept-Encoding': 'br' } });
  assert.deepEqual(Buffer.from(await decoded.arrayBuffer()), original);
  const range = await fetch(url, { headers: { Range: 'bytes=0-5' } });
  assert.equal(range.status, 416);
  assert.equal(range.headers.get('content-encoding'), null);
  await range.arrayBuffer();
  const archive = await fetch(`${origin}/data/vector/city.pmtiles`, { headers: { Range: 'bytes=2-9' } });
  assert.equal(archive.status, 206);
  assert.equal(archive.headers.get('content-encoding'), null);
  assert.equal(await archive.text(), 'Tiles-fi');
});
