/** Package only the pinned platform runtime data, separate from npm/host/amenities. */
import { readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import { dirname, resolve, relative, isAbsolute } from 'node:path';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
const root = resolve('public'), pins = new Map(), digest = bytes => createHash('sha256').update(bytes).digest('hex');
async function add(path, pin) {
  path = resolve(path); const offset = relative(root, path);
  if (isAbsolute(offset) || offset.startsWith('..')) throw new Error('Transfer escapes public data root');
  const bytes = await readFile(path), hash = digest(bytes);
  if (pin && (bytes.length !== pin.bytes || hash !== pin.sha256)) throw new Error(`Transfer integrity mismatch: ${offset}`);
  pins.set(offset.replaceAll('\\', '/'), { sha256: hash, bytes: bytes.length });
  return path.endsWith('.json') ? JSON.parse(bytes) : undefined;
}
let candidate;
for (const filename of ['candidate.json', 'current.json']) {
  const path = resolve(root, 'data/platform-live', filename), pointer = await add(path), manifestPath = resolve(dirname(path), pointer.manifest_url), manifest = await add(manifestPath, pointer);
  if (filename === 'candidate.json') candidate = manifest;
  for (const ref of [...manifest.domains.flatMap(d => d.artifacts), ...manifest.evidence ?? [], ...manifest.search_index ? [manifest.search_index] : []]) await add(resolve(dirname(manifestPath), ref.url), ref);
  for (const domain of manifest.domains) for (const source of domain.vector_tiles ?? []) for (const ref of [source, ...source.indexes, ...Object.values(source.evidence_index ?? {})]) await add(resolve(dirname(manifestPath), ref.url), ref);
  if (manifest.atlas_workspace) {
    const ref = manifest.atlas_workspace.manifest, path = resolve(dirname(manifestPath), ref.url), workspace = await add(path, ref);
    for (const ref of workspace.artifacts) await add(resolve(dirname(path), ref.url), ref);
  }
}
const output = resolve('artifacts/platform-delivery'), prefix = `platform-data-${candidate.release_id}`;
await mkdir(output, { recursive: true });
await writeFile(resolve(output, `${prefix}-HASHES.json`), JSON.stringify(Object.fromEntries([...pins].sort()), null, 2) + '\n');
const list = resolve(output, `${prefix}-files.txt`), archive = resolve(output, `${prefix}.tar.gz`);
await writeFile(list, [...pins.keys()].sort().join('\n') + '\n');
try { await stat(archive); throw new Error('Transfer archive already exists; do not overwrite a release'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
await new Promise((resolve, reject) => { const child = spawn(process.platform === 'win32' ? 'tar.exe' : 'tar', ['-czf', archive, '-C', root, '-T', list], { stdio: 'inherit' }); child.on('error', reject); child.on('exit', code => code === 0 ? resolve() : reject(new Error(`tar exited ${code}`))); });
const hash = createHash('sha256'); for await (const chunk of createReadStream(archive)) hash.update(chunk);
const report = { release_id: candidate.release_id, files: pins.size, uncompressed_bytes: [...pins.values()].reduce((n, p) => n + p.bytes, 0), archive, archive_bytes: (await stat(archive)).size, sha256: hash.digest('hex'), excludes: ['npm package and host output', 'amenity catalogue: reuse separately pinned existing transfer', 'unreferenced development/fixture outputs and raw source caches'], includes: ['candidate pointer and all runtime references', 'previous current pointer and its immutable release for rollback', 'legacy platform JSON artifacts', 'native Atlas workspace artifacts'] };
await writeFile(resolve(output, `${prefix}-receipt.json`), JSON.stringify(report, null, 2) + '\n'); console.log(JSON.stringify(report));
