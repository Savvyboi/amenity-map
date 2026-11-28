import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { PMTiles, ResolvedValueCache } from 'pmtiles';
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { hash } from '../pipeline/platform_tiles/build.mjs';

const path = resolve(process.argv[2] ?? 'public/data/platform-tiles/manifest-6643108ba1bcb8fb2f26.json'), manifest = JSON.parse(await readFile(path)), reports = [];
for (const city of manifest.cities) {
  const ref = city.reference, file = await readFile(resolve(dirname(path), ref.url));
  if (file.length !== ref.bytes || hash(file) !== ref.sha256 || file.length >= 15_000_000) throw new Error('Offline archive integrity/size mismatch');
  const seen = { h3_r8: new Set(), h3_r9: new Set() }, inventories = {};
  const observed = new Map();
  for (const index of ref.indexes) { const bytes = await readFile(resolve(dirname(path), index.url)); if (hash(bytes) !== index.sha256 || bytes.length !== index.bytes) throw new Error('Index integrity mismatch'); const rows = JSON.parse(bytes).rows; inventories[index.spatial_resolution] ??= new Set(); for (const row of rows) { inventories[index.spatial_resolution].add(row[0]); observed.set(row[0], row[2]); } }
  const archive = new PMTiles({ getKey: () => ref.url, async getBytes(offset, length) { const bytes = file.subarray(offset, offset + length); return { data: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length) }; } }, new ResolvedValueCache(32));
  const header = await archive.getHeader(), metadata = await archive.getMetadata();
  if (header.minZoom !== 8 || header.maxZoom !== 14 || metadata.counts.h3_r9 !== city.counts.h3_r9) throw new Error('Native zoom/metadata mismatch');
  // The retained encoder spool enumerates every addressed tile, not just sampled locations.
  const releasePrefix = ref.url.split('/')[1], sourceIdentity = (await readdir(resolve('data/platform-cache/tiles', city.city))).find(name => name.startsWith(releasePrefix));
  if (!sourceIdentity) throw new Error('Missing retained encoder spool');
  const spool = await readFile(resolve('data/platform-cache/tiles', city.city, sourceIdentity, 'tiles.bin'));
  let offset = 0, tiles = 0;
  while (offset < spool.length) {
    const z = spool.readUInt32LE(offset), x = spool.readUInt32LE(offset + 4), y = spool.readUInt32LE(offset + 8), length = spool.readUInt32LE(offset + 12); offset += 16;
    const tile = await archive.getZxy(z, x, y);
    if (!tile || !Buffer.from(tile.data).equals(spool.subarray(offset, offset + length))) throw new Error('Archive differs from encoded MVT');
    const layer = new VectorTile(new PbfReader(tile.data)).layers.livability, resolution = z < 12 ? 'h3_r8' : 'h3_r9';
    for (let i = 0; i < layer.length; i++) {
      const feature = layer.feature(i), props = feature.properties;
      const values = observed.get(props.id);
      if (!inventories[resolution].has(props.id) || props.res !== Number(resolution.at(-1)) || Object.keys(props).length !== 5 + Object.keys(values).length || !feature.loadGeometry().length || Object.entries(values).some(([key, value]) => props[key] !== value)) throw new Error('Tile identity/resolution/no-data/geometry failure');
      seen[resolution].add(props.id);
    }
    offset += length; tiles++;
  }
  if (tiles !== city.tiles) throw new Error('Tile count mismatch');
  const report = { city: city.city, archive_bytes: file.length, sha256: hash(file), offline_entire_archive_verified: true, tiles_decoded: tiles, source_counts: city.counts, decoded_unique_feature_ids: Object.fromEntries(Object.entries(seen).map(([r, ids]) => [r, ids.size])), source_fragments_missing_from_tiles: Object.fromEntries(Object.entries(seen).map(([r, ids]) => [r, city.counts[r] - ids.size])) };
  reports.push(report); console.log(JSON.stringify(report));
}
await mkdir('artifacts/platform-delivery', { recursive: true });
const reportPos = process.argv.indexOf('--report');
await writeFile(reportPos >= 0 ? resolve(process.argv[reportPos + 1]) : 'artifacts/platform-delivery/offline-tiles.json', JSON.stringify({ archives: reports, archive_bytes: reports.reduce((n, r) => n + r.archive_bytes, 0), tiles_decoded: reports.reduce((n, r) => n + r.tiles_decoded, 0) }, null, 2) + '\n');
