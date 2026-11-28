import { readFile, writeFile, mkdir, readdir, stat, realpath } from 'node:fs/promises';
import { resolve, dirname, relative, sep, isAbsolute } from 'node:path';
import { createHash } from 'node:crypto';

const pkg = JSON.parse(await readFile('package.json', 'utf8'));
const dataRoot = await realpath('public/data');
const workspaceRoot = await realpath(process.cwd());
const catalogPointer = JSON.parse(await readFile('public/data/regions/current.json', 'utf8'));
const catalogPath = requireInside(await realpath(resolve('public/data/regions', catalogPointer.manifest_url)), dataRoot, 'Catalogue manifest');
const catalog = JSON.parse(await readFile(catalogPath, 'utf8'));
const audit = JSON.parse(await readFile('artifacts/regional-audit.json', 'utf8'));
if (audit.catalog_release !== catalog.release_id) throw new Error('Run scripts/audit-regions.mjs for the current catalogue before packaging');
const root = resolve('artifacts/integration', `amenity-map-${pkg.version}-${catalog.release_id}`);
const hashes = {};
function requireInside(path, parent, label) {
  const resolved = resolve(path);
  const offset = relative(parent, resolved);
  if (isAbsolute(offset) || offset === '..' || offset.startsWith(`..${sep}`)) throw new Error(`${label} escapes its project directory`);
  return resolved;
}
async function copy(source, destination, expected) {
  source = requireInside(await realpath(source), workspaceRoot, 'Transfer source');
  destination = requireInside(destination, root, 'Transfer destination');
  const content = await readFile(source);
  const hash = createHash('sha256').update(content).digest('hex');
  if (expected && (expected.sha256 !== hash || expected.bytes !== content.length)) throw new Error(`Release integrity mismatch: ${source}`);
  await mkdir(dirname(destination), { recursive: true });
  await writeFile(destination, content);
  hashes[relative(root, destination).split(sep).join('/')] = { sha256: hash, bytes: content.length };
}
async function data(path, expected) {
  const source = requireInside(await realpath(path), await realpath(dataRoot), 'Referenced data');
  await copy(source, resolve(root, 'data', relative(dataRoot, source)), expected);
  return JSON.parse(await readFile(source, 'utf8'));
}
async function release(path, expected) {
  const manifest = await data(path, expected);
  if (manifest.kind === 'regional_catalog') {
    await data(resolve(dirname(path), manifest.municipalities.url), manifest.municipalities);
    for (const region of manifest.regions) await release(resolve(dirname(path), region.manifest.url), region.manifest);
  } else {
    for (const artifact of Object.values(manifest.artifacts)) {
      const source = requireInside(await realpath(resolve(dirname(path), artifact.url)), await realpath(dataRoot), 'Referenced artifact');
      if ((await stat(source)).size > 5_000_000) throw new Error('Per-artifact transfer budget exceeded');
      await copy(source, resolve(root, 'data', relative(dataRoot, source)), artifact);
    }
  }
}
await mkdir(root, { recursive: true });
async function copyTree(path, destination = resolve(root, relative(process.cwd(), resolve(path)))) {
  for (const entry of await readdir(path, { withFileTypes: true })) {
    const source = resolve(path, entry.name);
    if (entry.isSymbolicLink()) throw new Error(`Transfer tree contains a symbolic link: ${source}`);
    if (entry.isDirectory()) await copyTree(source, resolve(destination, entry.name));
    else await copy(source, resolve(destination, entry.name));
  }
}
await copyTree('dist/widget');
await copyTree('docs/specifications');
await copyTree('public/data/platform', resolve(root, 'data/platform'));
const livePointerPath = resolve(dataRoot, 'platform-live/current.json');
const livePointer = await data(livePointerPath);
const liveManifestPath = resolve(dirname(livePointerPath), livePointer.manifest_url);
const liveManifest = await data(liveManifestPath, livePointer);
for (const artifact of [...liveManifest.domains.flatMap(domain => domain.artifacts), ...(liveManifest.evidence ?? []), ...(liveManifest.search_index ? [liveManifest.search_index] : [])]) await data(resolve(dirname(liveManifestPath), artifact.url), artifact);
for (const domain of liveManifest.domains) for (const source of domain.vector_tiles ?? []) {
  for (const ref of [source, ...source.indexes, ...Object.values(source.evidence_index ?? {})]) {
    const path = resolve(dirname(liveManifestPath), ref.url);
    if (path.endsWith('.pmtiles')) await copy(path, resolve(root, 'data', relative(dataRoot, path)), ref);
    else await data(path, ref);
  }
}
if (liveManifest.atlas_workspace) {
  const path = resolve(dirname(liveManifestPath), liveManifest.atlas_workspace.manifest.url), workspace = await data(path, liveManifest.atlas_workspace.manifest);
  for (const ref of workspace.artifacts) { const source = resolve(dirname(path), ref.url); await copy(source, resolve(root, 'data', relative(dataRoot, source)), ref); }
}
for (const path of ['package.json', 'THIRD_PARTY_NOTICES.md', 'docs/INTEGRATION.md', 'docs/PLATFORM-WORKSTREAMS.md', 'docs/PRODUCTION-DATA.md', 'docs/KOTIHIIRI-HOST-AUDIT.md', 'docs/RUNBOOK.md', 'docs/STATUS.md', 'docs/NATIONAL-EXPANSION.md', 'docs/COVERAGE.md', 'docs/CHANGELOG.md']) await copy(path, resolve(root, path));
await copy('artifacts/platform-data-verification.json', resolve(root, 'evidence/platform-data-verification.json'));
for (const path of ['config/cohort-2025.json','config/model.v0.1.json','config/library-eligibility.v1.json','config/livability-cities.json','src/map-theme.json']) await copy(path, resolve(root,path));
const cohortLock = JSON.parse(await readFile('config/cohort-2025.json','utf8'));
const cohortSnapshot = requireInside(await realpath(cohortLock.snapshot), workspaceRoot, 'Cohort snapshot');
await copy(cohortSnapshot, resolve(root,'evidence/top-100.json'), {sha256:cohortLock.sha256,bytes:(await stat(cohortSnapshot)).size});
await copy('artifacts/regional-audit.json',resolve(root,'evidence/regional-audit.json'));
await copy('artifacts/boundary-seam-verification.json',resolve(root,'evidence/boundary-seam-verification.json'));
await copy('artifacts/regional-route-verification.json',resolve(root,'evidence/regional-route-verification.json'));
await copy('artifacts/library-eligibility-audit.json',resolve(root,'evidence/library-eligibility-audit.json'));
await copy('artifacts/regional-loader-check.json',resolve(root,'evidence/regional-loader-check.json'));
for (const name of ['regions', 'walking-pilot']) {
  const pointerPath = resolve(dataRoot, name, 'current.json');
  const pointer = name === 'regions' ? catalogPointer : JSON.parse(await readFile(pointerPath, 'utf8'));
  const destination = resolve(root, 'data', relative(dataRoot, pointerPath));
  const content = Buffer.from(JSON.stringify(pointer, null, 2) + '\n');
  await mkdir(dirname(destination), { recursive: true }); await writeFile(destination, content);
  hashes[relative(root, destination).split(sep).join('/')] = { sha256: createHash('sha256').update(content).digest('hex'), bytes: content.length };
  await release(resolve(dirname(pointerPath), pointer.manifest_url));
}
await writeFile(resolve(root, 'TRANSFER-HASHES.json'), JSON.stringify(hashes, null, 2) + '\n');
console.log(`Prepared local integration package: ${root} (${Object.keys(hashes).length} verified data/document files)`);
