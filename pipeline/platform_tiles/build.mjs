import { readFile, writeFile, mkdir, rename, open, readdir } from 'node:fs/promises';
import { resolve, join, dirname } from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { GeoJSONVT } from '@maplibre/geojson-vt';
import { fromGeojsonVt } from '@maplibre/vt-pbf';

export const encode = value => Buffer.from(JSON.stringify(value) + '\n');
export const hash = value => createHash('sha256').update(value).digest('hex');
export function tileProperties(feature, city) {
  const props = { id: feature.id, h3: feature.id.split(':').at(-1), city: city.slug, tier: feature.tier, res: Number(feature.spatial_resolution.at(-1)) };
  for (const [key, value] of Object.entries(feature.metrics)) {
    if (value === null) continue; // MVT has no null; omission is explicitly unavailable.
    if (!Number.isFinite(value)) throw new Error('Non-finite metric');
    props[key] = value;
  }
  return props;
}
const xy = (lon, lat, z) => [Math.floor((lon + 180) / 360 * 2 ** z), Math.floor((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * 2 ** z)];
export async function immutable(path, bytes) {
  await mkdir(dirname(path), { recursive: true });
  try { if (!(await readFile(path)).equals(bytes)) throw new Error(`Immutable conflict: ${path}`); return; }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  await writeFile(path, bytes, { flag: 'wx' });
}

export async function buildCity(city, sourceRoot, cacheRoot, outputRoot, options = {}) {
  const metaBytes = await readFile(join(sourceRoot, `${city.slug}_meta.json`)), meta = JSON.parse(metaBytes);
  const compression = options.zopfliReceipt ? {fallback_receipt:hash(await readFile(options.zopfliReceipt)),packer:hash(await readFile(new URL('./__main__.py',import.meta.url))),fallback:hash(await readFile(new URL('./compression.py',import.meta.url)))} : undefined;
  const sourceIdentity = hash(encode({ meta: hash(metaBytes), encoder: 'maplibre-6.3.3-vtpbf-4.3.3-pmtiles-3.8.1-v2', ...(compression ? {compression} : {}) }));
  const releaseRoot = join(outputRoot, 'releases', sourceIdentity.slice(0, 20)), cache = join(cacheRoot, city.slug, sourceIdentity);
  await mkdir(cache, { recursive: true });
  const refs = [], bounds = [Infinity, Infinity, -Infinity, -Infinity], counts = {}, coverage = {};
  let bytesInput = 0, maxTileBytes = 0, tiles = 0, attributions = [], limitations = [];
  const spoolPath = join(cache, 'tiles.bin'), spool = await open(spoolPath, 'w');
  try {
    for (const res of [8, 9]) {
      const features = []; let definitions, generatedAt;
      for (const ref of meta.artifacts.filter(a => a.spatial_resolution === `h3_r${res}`)) {
        const bytes = await readFile(join(sourceRoot, ref.url));
        if (hash(bytes) !== ref.sha256 || bytes.length !== ref.bytes) throw new Error('Source hash mismatch');
        bytesInput += bytes.length;
        const data = JSON.parse(bytes); definitions = data.metrics; generatedAt = data.generated_at;
        attributions = data.attribution; limitations = data.limitations;
        features.push(...data.features);
      }
      if (!features.length || new Set(features.map(f => f.id)).size !== features.length) throw new Error('Empty/duplicate source');
      counts[`h3_r${res}`] = features.length;
      coverage[`h3_r${res}`] = Object.fromEntries(definitions.map(m => [m.id, features.filter(f => f.metrics[m.id] != null).length]));
      const rows = [], geo = features.map(feature => {
        const positions = feature.geometry.type === 'Polygon' ? feature.geometry.coordinates.flat() : feature.geometry.coordinates.flat(2);
        const b = [Infinity, Infinity, -Infinity, -Infinity];
        for (const [lon, lat] of positions) { b[0] = Math.min(b[0], lon); b[1] = Math.min(b[1], lat); b[2] = Math.max(b[2], lon); b[3] = Math.max(b[3], lat); }
        bounds[0] = Math.min(bounds[0], b[0]); bounds[1] = Math.min(bounds[1], b[1]); bounds[2] = Math.max(bounds[2], b[2]); bounds[3] = Math.max(bounds[3], b[3]);
        rows.push([feature.id, [Number(((b[0] + b[2]) / 2).toFixed(6)), Number(((b[1] + b[3]) / 2).toFixed(6))], Object.fromEntries(definitions.filter(m => feature.metrics[m.id] != null).map(m => [m.id, feature.metrics[m.id]]))]);
        return { type: 'Feature', geometry: feature.geometry, properties: tileProperties(feature, city) };
      });
      const metadata = { schema_version: 1, kind: 'platform_vector_index', domain: 'livability', municipality_code: city.kunta, names: city.names, tier: city.tier, spatial_resolution: `h3_r${res}`, generated_at: generatedAt, publication_state: 'development', metrics: definitions, limitations, attribution: attributions };
      let chunks = [[]], size = 0;
      for (const row of rows) { const bytes = encode(row).length; if (size + bytes > 4_000_000) { chunks.push([]); size = 0; } chunks.at(-1).push(row); size += bytes; }
      for (const [part, chunk] of chunks.entries()) {
        const body = encode({ ...metadata, rows: chunk });
        if (body.length > 5_000_000) throw new Error('Text index exceeds 5 MB');
        const url = `${city.slug}-r${res}${chunks.length > 1 ? `-${part}` : ''}.json`; await immutable(join(releaseRoot, url), body);
        refs.push({ url, sha256: hash(body), bytes: body.length, spatial_resolution: `h3_r${res}` });
      }
      const min = res === 8 ? 8 : 12, max = res === 8 ? 11 : 14;
      const index = new GeoJSONVT({ type: 'FeatureCollection', features: geo }, { maxZoom: max, tolerance: 0, buffer: 64, extent: 4096, indexMaxZoom: 5 });
      async function visit(z, x, y) {
        const tile = index.getTile(z, x, y);
        if (!tile?.features.length) return;
        const bytes = Buffer.from(fromGeojsonVt({ livability: tile }, { version: 2, extent: 4096 }));
        maxTileBytes = Math.max(maxTileBytes, bytes.length); tiles++;
        if (bytes.length > 2_000_000) throw new Error('MVT exceeds per-tile budget');
        const frame = Buffer.alloc(16); [z, x, y, bytes.length].forEach((v, i) => frame.writeUInt32LE(v, i * 4));
        await spool.write(frame); await spool.write(bytes);
        if (z < max) for (const dx of [0, 1]) for (const dy of [0, 1]) await visit(z + 1, x * 2 + dx, y * 2 + dy);
      }
      const a = xy(bounds[0], bounds[3], min), b = xy(bounds[2], bounds[1], min);
      for (let x = a[0] - 1; x <= b[0] + 1; x++) for (let y = a[1] - 1; y <= b[1] + 1; y++) await visit(min, x, y);
    }
  } finally { await spool.close(); }
  const metadata = { name: `${city.slug} populated H3 backbone`, format: 'pbf', bounds, minzoom: 8, maxzoom: 14, vector_layers: [{ id: 'livability', minzoom: 8, maxzoom: 14, fields: { id: 'String', h3: 'String', city: 'String', tier: 'String', res: 'Number' } }], source_receipt_sha256: hash(metaBytes), no_data: 'Absent metric fields are unavailable, never zero. No livability score is calculated for the unmeasured backbone.', resolution: { '8-11': 'h3_r8', '12-14': 'h3_r9' }, attribution: attributions, limitations, counts, coverage };
  const metadataPath = join(cache, 'metadata.json'); await writeFile(metadataPath, encode(metadata));
  const archivePath = join(cache, `${city.slug}.pmtiles`);
  const python = process.platform === 'win32' ? '.venv/Scripts/python.exe' : '.venv/bin/python';
  const result = spawnSync(python, ['-m', 'pipeline.platform_tiles', spoolPath, metadataPath, archivePath, ...(options.zopfliReceipt ? ['--zopfli-receipt',options.zopfliReceipt] : [])], { encoding: 'utf8' });
  if (result.status !== 0) throw new Error(result.stderr || result.stdout);
  const archive = await readFile(archivePath); await immutable(join(releaseRoot, `${city.slug}.pmtiles`), archive);
  const report = { city: city.slug, municipality_code: city.kunta, counts, bytes_input: bytesInput, archive_bytes: archive.length, tiles, max_tile_bytes: maxTileBytes, coverage, offline_sha256: hash(archive) };
  await immutable(join(releaseRoot, `${city.slug}-report.json`), encode(report));
  const evidenceIndex = {};
  for (const [key, ref] of Object.entries(meta.evidence_index ?? {})) {
    const bytes = await readFile(join(sourceRoot, ref.url)); if (hash(bytes) !== ref.sha256 || bytes.length !== ref.bytes) throw new Error('Evidence hash mismatch');
    await immutable(join(releaseRoot, ref.url), bytes); evidenceIndex[key] = { ...ref, url: `releases/${sourceIdentity.slice(0, 20)}/${ref.url}` };
  }
  return { ...report, reference: { url: `releases/${sourceIdentity.slice(0, 20)}/${city.slug}.pmtiles`, sha256: hash(archive), bytes: archive.length, municipality_code: city.kunta, source_layer: 'livability', minzoom: 8, maxzoom: 14, bounds, indexes: refs.map(ref => ({ ...ref, url: `releases/${sourceIdentity.slice(0, 20)}/${ref.url}` })), ...(meta.evidence_index ? { evidence_index: evidenceIndex } : {}) } };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  const cities = JSON.parse(await readFile('config/livability-cities.json', 'utf8')).cities;
  const args = process.argv.slice(2);
  function option(name) {
    const index = args.indexOf(name);
    if (index < 0) return undefined;
    const value = args[index + 1];
    if (!value || value.startsWith('--')) throw new Error(`Missing value for ${name}`);
    args.splice(index, 2); return value;
  }
  const corePath = option('--core-manifest'), transitManifest = option('--transit-manifest'), mergePath = option('--merge-tiles');
  const zopfliReceipt = option('--zopfli-receipt');
  const supplementManifests = []; while (args.includes('--data-supplement')) supplementManifests.push(option('--data-supplement'));
  if (supplementManifests.length && !corePath) throw new Error('Data supplement adaptation requires an explicit core manifest');
  if (transitManifest && !corePath) throw new Error('Transit adaptation requires an explicit core manifest');
  const adapterRoot = corePath ? await (await import('./adapt-core.mjs')).adaptCore(corePath, { transitManifest, supplementManifests }) : undefined;
  const coreCities = adapterRoot ? new Set((await readdir(adapterRoot)).filter(n => n.endsWith('_meta.json')).map(n => n.slice(0, -10))) : new Set();
  const requested = args, selected = requested.length ? cities.filter(c => requested.includes(c.slug)) : cities;
  if (!selected.length) throw new Error('Unknown cities');
  const results = [];
  for (const city of selected) {
    const result = await buildCity(city, coreCities.has(city.slug) ? adapterRoot : resolve('public/data/livability'), resolve('data/platform-cache/tiles'), resolve('public/data/platform-tiles'), {zopfliReceipt});
    results.push(result); console.log(JSON.stringify({ city: result.city, bytes: result.archive_bytes, tiles: result.tiles, counts: result.counts }));
  }
  if (mergePath) {
    const base = JSON.parse(await readFile(resolve(mergePath)));
    if (base.kind !== 'platform_tiles' || !Array.isArray(base.cities) || new Set(base.cities.map(city => city.municipality_code)).size !== base.cities.length) throw new Error('Invalid tile merge manifest');
    const changed = new Map(results.map(city => [city.municipality_code, city]));
    for (const city of base.cities) if (!changed.has(city.municipality_code)) {
      for (const ref of [city.reference, ...city.reference.indexes, ...Object.values(city.reference.evidence_index ?? {})]) {
        const content = await readFile(resolve(dirname(mergePath), ref.url));
        if (content.length !== ref.bytes || hash(content) !== ref.sha256) throw new Error('Tile merge source pin mismatch');
      }
      results.push(city);
    }
    results.sort((a, b) => cities.findIndex(city => city.kunta === a.municipality_code) - cities.findIndex(city => city.kunta === b.municipality_code));
  }
  const manifest = { schema_version: 1, kind: 'platform_tiles', cities: results }, bytes = encode(manifest), id = hash(bytes).slice(0, 20);
  await immutable(resolve('public/data/platform-tiles', `manifest-${id}.json`), bytes);
  console.log(JSON.stringify({ manifest: `public/data/platform-tiles/manifest-${id}.json`, bytes: results.reduce((n, r) => n + r.archive_bytes, 0) }));
}
