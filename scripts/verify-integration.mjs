import { readFile, readdir, writeFile } from 'node:fs/promises';
import { resolve, relative, isAbsolute, join } from 'node:path';
import { createHash } from 'node:crypto';
const pkg = JSON.parse(await readFile('package.json', 'utf8'));
const regionalPointer = JSON.parse(await readFile('public/data/regions/current.json', 'utf8'));
const regional = JSON.parse(await readFile(resolve('public/data/regions', regionalPointer.manifest_url), 'utf8'));
const root = resolve('artifacts/integration', `amenity-map-${pkg.version}-${regional.release_id}`);
const hashes = JSON.parse(await readFile(join(root, 'TRANSFER-HASHES.json'), 'utf8'));
let bytes = 0;
for (const [path, expected] of Object.entries(hashes)) {
  const source = resolve(root, path), offset = relative(root, source);
  if (isAbsolute(offset) || offset === '..' || offset.startsWith('..\\') || offset.startsWith('../')) throw new Error('Transfer path escaped root');
  const content = await readFile(source), sha = createHash('sha256').update(content).digest('hex');
  if (sha !== expected.sha256 || content.length !== expected.bytes) throw new Error(`Transfer mismatch: ${path}`);
  bytes += content.length;
}
async function inventory(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) throw new Error('Unexpected transfer symlink');
    const path = join(dir, entry.name);
    if (entry.isDirectory()) await inventory(path);
    else { const key = relative(root, path).replaceAll('\\', '/'); if (key !== 'TRANSFER-HASHES.json' && !hashes[key]) throw new Error(`Unlisted transfer file: ${key}`); }
  }
}
await inventory(root);
for (const required of ['dist/widget/map-platform.js', 'dist/widget/platform/index.d.ts', 'docs/PRODUCTION-DATA.md', 'docs/KOTIHIIRI-HOST-AUDIT.md', 'data/platform-live/current.json']) if (!hashes[required]) throw new Error(`Missing transfer member: ${required}`);
const pointer = JSON.parse(await readFile(join(root, 'data/platform-live/current.json'), 'utf8'));
const manifest = JSON.parse(await readFile(resolve(root, 'data/platform-live', pointer.manifest_url), 'utf8'));
const report = { package_version: pkg.version, root, files: Object.keys(hashes).length, bytes, release_id: manifest.release_id, domains: manifest.domains.map(d => ({ domain: d.domain, features: d.feature_count, municipalities: d.municipality_codes.length })), all_transfer_hashes_verified: true, unlisted_files: 0 };
await writeFile('artifacts/platform-transfer-verification.json', JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report));
