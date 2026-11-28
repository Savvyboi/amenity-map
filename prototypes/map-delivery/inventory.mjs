import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { brotliCompressSync, brotliDecompressSync, constants } from 'node:zlib';

export const inventoryPath = 'artifacts/production-data/production-171c43dfe44d4f06908f134f/inventory.json';
export const output = resolve('artifacts/map-delivery-prototypes');
export const inventory = JSON.parse(await readFile(inventoryPath));
export const active = object => object.groups.some(group => group === 'amenity' || group === 'platform_candidate');
export const sha = data => createHash('sha256').update(data).digest('hex');
export const brotli = data => brotliCompressSync(data, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } });
export const isText = key => /\.(json|geojson)$/.test(key);
export const encode = data => Buffer.from(JSON.stringify(data));
export const writeJson = (path, value) => writeFile(path, JSON.stringify(value, null, 2) + '\n');
export const suffix = /\/surface-[^/]+\.png$/;
export const isCompatibility = object => object.groups.includes('platform_candidate') &&
  /\/artifacts\/livability-/.test(object.key);

export async function original(object) {
  assert(['public', 'snapshot'].includes(object.source.kind), object.key);
  const bytes = await readFile(join('public', object.key));
  if (object.source.kind === 'snapshot') {
    const snapshot = await readFile(join(resolve(inventoryPath, '..'), object.source.key));
    assert(snapshot.equals(bytes), object.key);
  }
  assert.equal(bytes.length, object.stored.bytes, object.key);
  assert.equal(sha(bytes), object.stored.sha256, object.key);
  assert.deepEqual(object.stored, { ...object.decoded, encoding: 'identity' }, object.key);
  return bytes;
}

function family(object) {
  const key = object.key;
  if (!active(object)) return 'retained-only';
  if (isCompatibility(object)) return 'platform: unused vector-city JSON fallback';
  if (key.startsWith('data/regions/')) {
    if (key.includes('/details/')) return 'amenity: evidence';
    if (/\/(?:cells\.geojson|cells\/)/.test(key)) return 'amenity: analytical GeoJSON';
    if (/\/(?:context\.geojson|context\/)/.test(key)) return 'amenity: contextual GeoJSON';
    if (suffix.test(key)) return 'amenity: baked PNG';
    if (key.endsWith('/detail-index.json')) return 'amenity: evidence index';
    return 'amenity: other';
  }
  if (key.endsWith('.pmtiles')) return 'livability: PMTiles';
  if (/\/platform-tiles\/.*-evidence-/.test(key)) return 'livability: lazy evidence';
  if (key.startsWith('data/platform-tiles/')) return 'livability: text indexes';
  return 'platform: other';
}

async function audit() {
  const start = performance.now();
  const files = new Map(inventory.objects.map(object => [object.key, object]));
  const candidate = inventory.selections.find(item => item.group === 'platform_candidate');
  const pin = files.get(candidate.manifest_key);
  assert.equal(pin.stored.sha256, candidate.manifest_sha256);
  const manifest = JSON.parse(await original(pin));
  const pointer = JSON.parse(await original(files.get(candidate.key)));
  const keyFor = url => new URL(url, 'https://local/' + candidate.manifest_key).pathname.slice(1);
  assert.equal(new URL(pointer.manifest_url, 'https://local/' + candidate.key).pathname.slice(1), candidate.manifest_key);
  assert.equal(pointer.sha256, candidate.manifest_sha256);
  const livability = manifest.domains.find(domain => domain.domain === 'livability');
  const vectorCities = new Map(livability.vector_tiles.map(source => [source.municipality_code, source]));
  for (const legacy of livability.artifacts) {
    assert(legacy.municipality_codes?.length && legacy.municipality_codes.every(code =>
      vectorCities.get(code)?.indexes.some(index => index.spatial_resolution === legacy.spatial_resolution)));
    assert(isCompatibility(files.get(keyFor(legacy.url))));
  }
  assert.equal(livability.artifacts.length, inventory.objects.filter(isCompatibility).length);
  const artifacts = {};
  const groups = {};
  const totals = { active: { objects: 0, source: 0, compressed: 0 }, union: { objects: 0, source: 0, compressed: 0 } };
  for (const object of inventory.objects) {
    const raw = await original(object);
    const compressed = isText(object.key) ? brotli(raw) : raw;
    if (compressed !== raw) assert(brotliDecompressSync(compressed).equals(raw), object.key);
    const stored = Math.min(raw.length, compressed.length);
    const group = groups[family(object)] ??= { objects: 0, source: 0, compressed: 0 };
    for (const row of [group, totals.union, ...(active(object) ? [totals.active] : [])]) {
      row.objects++;
      row.source += raw.length;
      row.compressed += stored;
    }
    artifacts[object.key] = { source: raw.length, stored, encoding: compressed.length < raw.length ? 'br' : 'identity', digest: sha(compressed.length < raw.length ? compressed : raw) };
  }
  await mkdir(output, { recursive: true });
  await writeJson(join(output, 'inventory-benchmark.json'), {
    package: inventory.package_id, inventory_sha256: sha(await readFile(inventoryPath)), node: process.version,
    zlib: process.versions.zlib, quality: 5, verified_original_pins: inventory.objects.length,
    codec_roundtrips: inventory.objects.filter(object => isText(object.key)).length,
    candidate: candidate.release_id, vector_cities: vectorCities.size,
    milliseconds: Math.round(performance.now() - start), totals, groups,
  });
  await writeFile(join(output, 'inventory-objects.json'), JSON.stringify(artifacts) + '\n');
  console.log(JSON.stringify({ totals, groups }, null, 2));
}

if (resolve(process.argv[1] ?? '.') === import.meta.filename) await audit();


