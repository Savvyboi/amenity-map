/** Measure what the production Brotli policy would store for this supplement alone. */
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { brotliCompressSync, brotliDecompressSync, constants } from 'node:zlib';

const manifestPath = resolve(process.argv[2]);
const manifestBytes = await readFile(manifestPath);
const manifest = JSON.parse(manifestBytes);
if (manifest.contract !== 'scheduled-transit-supplement-v2') throw new Error('Expected a matched-day schedule manifest');
const hash = (blob) => createHash('sha256').update(blob).digest('hex');
const refs = [
  ...manifest.artifacts,
  ...manifest.cities,
  { url: 'manifest.json', bytes: manifestBytes.length, sha256: hash(manifestBytes) },
];
const objects = [];
const keys = new Set();
for (const ref of refs) {
  if (!/^[a-z0-9_]+\.json$/.test(ref.url) || keys.has(ref.url)) throw new Error('Invalid or duplicate supplement object key');
  keys.add(ref.url);
  const decoded = await readFile(join(dirname(manifestPath), ref.url));
  if (decoded.length !== ref.bytes || hash(decoded) !== ref.sha256) throw new Error(`Decoded pin mismatch: ${ref.url}`);
  const encoded = brotliCompressSync(decoded, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } });
  const encoding = encoded.length < decoded.length ? 'br' : 'identity';
  const stored = encoding === 'br' ? encoded : decoded;
  if (encoding === 'br' && !brotliDecompressSync(stored).equals(decoded)) throw new Error(`Encoding round trip failed: ${ref.url}`);
  objects.push({ name: ref.url, decoded: { bytes: ref.bytes, sha256: ref.sha256 },
    stored: { bytes: stored.length, sha256: hash(stored), encoding } });
}
const totals = objects.reduce((total, object) => ({
  decoded: total.decoded + object.decoded.bytes,
  stored: total.stored + object.stored.bytes,
}), { decoded: 0, stored: 0 });
console.log(JSON.stringify({ release: manifest.release_id, object_count: objects.length,
  decoded_bytes: totals.decoded, stored_bytes: totals.stored, objects }, null, 2));
