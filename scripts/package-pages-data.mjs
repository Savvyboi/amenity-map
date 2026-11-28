import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import { resolveReference, safeSource, sha256 } from './package-production-data.mjs';

const [inventoryPath, outputPath] = process.argv.slice(2);
if (!inventoryPath || !outputPath) {
  throw new Error('Usage: node scripts/package-pages-data.mjs <verified inventory.json> <new output directory>');
}

const publicRoot = resolve('public');
const output = resolve(outputPath);
const inventory = JSON.parse(await readFile(inventoryPath, 'utf8'));
const groups = new Set(['amenity', 'platform_previous', 'legacy_pilot']);
const pins = new Map(inventory.objects
  .filter(object => object.groups.some(group => groups.has(group)))
  .map(object => [object.key, object.decoded]));

for (const key of ['data/regions/current.json', 'data/platform-live/current.json', 'data/walking-pilot/current.json']) {
  if (!pins.has(key)) throw new Error(`Inventory missing ${key}`);
}

async function readSource(key, pin) {
  const body = await readFile(await safeSource(publicRoot, key));
  if (pin && (body.length !== pin.bytes || sha256(body) !== pin.sha256)) {
    throw new Error(`Source changed since validation: ${key}`);
  }
  return body;
}

for (const dataset of ['fixture', 'source-preview']) {
  const pointerKey = `data/${dataset}/current.json`;
  const pointerBytes = await readSource(pointerKey);
  const manifestKey = resolveReference(pointerKey, JSON.parse(pointerBytes).manifest_url);
  const manifestBytes = await readSource(manifestKey);
  pins.set(pointerKey, { bytes: pointerBytes.length, sha256: sha256(pointerBytes) });
  pins.set(manifestKey, { bytes: manifestBytes.length, sha256: sha256(manifestBytes) });
  for (const pin of Object.values(JSON.parse(manifestBytes).artifacts)) {
    pins.set(resolveReference(manifestKey, pin.url), pin);
  }
}
pins.set('data/platform/platform.json', undefined);

const compress = promisify(gzip);
await mkdir(output);
const entries = pins.entries();
let storedBytes = 0;
await Promise.all(Array.from({ length: 8 }, async () => {
  for (const [key, pin] of entries) {
    const source = await readSource(key, pin);
    const text = /\.(?:json|geojson)$/.test(key);
    const body = text ? await compress(source) : source;
    const destination = resolve(output, text ? `${key}.gz` : key);
    await mkdir(dirname(destination), { recursive: true });
    await writeFile(destination, body);
    storedBytes += body.length;
  }
}));

if (storedBytes > 990_000_000) throw new Error(`Packed data exceeds the Pages budget: ${storedBytes} bytes`);
console.log(`Packed ${pins.size} files (${storedBytes} bytes) in ${output}`);
