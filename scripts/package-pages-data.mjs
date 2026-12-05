import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import { resolveReference, safeSource, sha256 } from './package-production-data.mjs';

const [inventoryPath, outputPath, ...options] = process.argv.slice(2);
const previewFlag = '--include-livability-preview';
const indexFlag = '--publish-livability-index';
const includeLivabilityIndex = options[0] === indexFlag;
if (!inventoryPath || !outputPath || options.length > 1 || (options.length && ![previewFlag, indexFlag].includes(options[0]))) {
  throw new Error(`Usage: node scripts/package-pages-data.mjs <verified inventory.json> <new output directory> [${previewFlag}|${indexFlag}]`);
}

const publicRoot = resolve('public');
const output = resolve(outputPath);
const inventory = JSON.parse(await readFile(inventoryPath, 'utf8'));
const groups = new Set(['amenity', 'platform_previous', 'legacy_pilot']);
const currentPlatform = 'data/platform-live/current.json';
const requiredKeys = ['data/regions/current.json', currentPlatform, 'data/walking-pilot/current.json'];
const candidateKey = includeLivabilityIndex ? 'data/platform-live/livability-beta.json' : 'data/platform-live/candidate-noise-20261124.json';
if (options.length) {
  const previewGroup = 'platform_candidate';
  const selection = inventory.selections.find(({ group }) => group === previewGroup);
  if (selection?.key !== candidateKey) {
    throw new Error(`Livability Pages data requires an inventory built with --candidate ${candidateKey}`);
  }
  const previewObjects = new Set(inventory.objects
    .filter(({ groups }) => groups.includes(previewGroup))
    .map(({ key }) => key));
  for (const key of [candidateKey, selection.manifest_key]) {
    if (!previewObjects.has(key)) throw new Error(`Inventory missing Livability object ${key}`);
  }
  groups.add(previewGroup);
}
const pins = new Map(inventory.objects
  .filter(object => object.groups.some(group => groups.has(group)))
  .map(object => [object.key, object.decoded]));

for (const key of requiredKeys) {
  if (!pins.has(key)) throw new Error(`Inventory missing ${key}`);
}

async function readSource(key, pin) {
  const body = await readFile(await safeSource(publicRoot, key));
  if (pin && (body.length !== pin.bytes || sha256(body) !== pin.sha256)) {
    throw new Error(`Source changed since validation: ${key}`);
  }
  return body;
}

if (includeLivabilityIndex) {
  const pointer = JSON.parse(await readSource(candidateKey, pins.get(candidateKey)));
  const manifestKey = resolveReference(candidateKey, pointer.manifest_url);
  const pinnedManifest = pins.get(manifestKey);
  if (pinnedManifest?.sha256 !== pointer.sha256 || pinnedManifest?.bytes !== pointer.bytes) {
    throw new Error('Livability pointer does not match the verified Pages manifest');
  }
  const manifest = JSON.parse(await readSource(manifestKey, pinnedManifest));
  if (manifest.livability_index?.version !== 'beta-1') throw new Error('Pages current requires the scored Livability manifest');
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

const profiles = JSON.parse(await readFile(new URL('../config/area-profiles.v1.json', import.meta.url), 'utf8'));
const workspaceKey = `data/${profiles.workspace.url}`;
const workspace = JSON.parse(await readSource(workspaceKey, profiles.workspace));
if (workspace.geometry_binding.release_id !== profiles.geometry_release_id || workspace.geometry_binding.manifest_sha256 !== profiles.geometry_sha256) {
  throw new Error('Postal profile sources differ from the pinned geometry');
}
pins.set(workspaceKey, profiles.workspace);
pins.set(`data/${profiles.spatial.url}`, profiles.spatial);
for (const pin of workspace.artifacts) {
  if (['codebook.json', 'summary.json'].includes(pin.url) || /^(municipalities\/\d{3}|native\/prices_postal-\d+)\.json$/.test(pin.url)) {
    pins.set(resolveReference(workspaceKey, pin.url), pin);
  }
}

const compress = promisify(gzip);
await mkdir(output);
const entries = pins.entries();
let storedBytes = 0;
await Promise.all(Array.from({ length: 8 }, async () => {
  for (const [key, pin] of entries) {
    const source = includeLivabilityIndex && key === currentPlatform
      ? await readSource(candidateKey, pins.get(candidateKey))
      : await readSource(key, pin);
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
