import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import { dirname, resolve, relative, isAbsolute } from 'node:path';
import { platformReleaseSchema } from '../src/platform/contracts.ts';
import { encode, hash, immutable } from '../pipeline/platform_tiles/build.mjs';
import { loadTransitSupplement, verifyTransitTileBinding } from '../pipeline/platform_tiles/adapt-transit.mjs';
import { loadDataSupplement, verifySupplementTileBinding, supplementReference } from '../pipeline/platform_tiles/adapt-supplements.mjs';

const tilePath = resolve(process.argv[2] ?? 'public/data/platform-tiles/manifest-6643108ba1bcb8fb2f26.json');
const pointerPath = resolve('public/data/platform-live/current.json'), pointerBytes = await readFile(pointerPath), pointer = JSON.parse(pointerBytes);
const basePos = process.argv.indexOf('--base-pointer');
const basePointerPath = basePos >= 0 ? resolve(process.argv[basePos + 1]) : pointerPath;
if (dirname(basePointerPath) !== dirname(pointerPath)) throw new Error('Base pointer must stay in the platform pointer directory');
const basePointer = basePos >= 0 ? JSON.parse(await readFile(basePointerPath)) : pointer;
const basePath = resolve(dirname(basePointerPath), basePointer.manifest_url), baseBytes = await readFile(basePath);
if (hash(baseBytes) !== basePointer.sha256 || baseBytes.length !== basePointer.bytes) throw new Error('Base pointer mismatch');
const base = platformReleaseSchema.parse(JSON.parse(baseBytes)), tiles = JSON.parse(await readFile(tilePath));
const absolute = (ref, path) => ({ ...ref, url: resolve(dirname(path), ref.url) });
const draft = { ...base, domains: base.domains.map(domain => ({ ...domain, artifacts: domain.artifacts.map(ref => absolute(ref, basePath)), ...(domain.domain === 'livability' ? { vector_tiles: tiles.cities.map(city => ({ ...absolute(city.reference, tilePath), indexes: city.reference.indexes.map(ref => absolute(ref, tilePath)), ...(city.reference.evidence_index ? { evidence_index: Object.fromEntries(Object.entries(city.reference.evidence_index).map(([key, ref]) => [key, absolute(ref, tilePath)])) } : {}) })) } : {}) })), evidence: base.evidence?.map(ref => absolute(ref, basePath)), search_index: base.search_index && absolute(base.search_index, basePath), ...(base.atlas_workspace ? {atlas_workspace:{...base.atlas_workspace,manifest:absolute(base.atlas_workspace.manifest,basePath)}} : {}) };
const workspacePos = process.argv.indexOf('--atlas-workspace');
if (workspacePos >= 0) {
  const path = resolve(process.argv[workspacePos + 1]), content = await readFile(path), workspace = JSON.parse(content);
  const atlasPointer = JSON.parse(await readFile('public/data/atlas/current.json')), geometry = await readFile(resolve('public/data/atlas', atlasPointer.manifest_url));
  if (workspace.geometry_binding.manifest_sha256 !== hash(geometry) || workspace.geometry_binding.release_id !== JSON.parse(geometry).release_id) throw new Error('Atlas workspace geometry binding mismatch');
  for (const ref of workspace.artifacts) { const body = await readFile(resolve(dirname(path), ref.url)); if (body.length !== ref.bytes || hash(body) !== ref.sha256) throw new Error('Atlas workspace artifact integrity mismatch'); }
  draft.atlas_workspace = { manifest: { url: path, sha256: hash(content), bytes: content.length }, geometry_release_id: workspace.geometry_binding.release_id };
}
const bundlePos = process.argv.indexOf('--livability-bundle');
let coreComponentPath;
if (bundlePos >= 0) {
  const path = resolve(process.argv[bundlePos + 1]), bytes = await readFile(path), bundle = JSON.parse(bytes);
  draft.evidence ??= [];
  draft.evidence.push({ url: path, sha256: hash(bytes), bytes: bytes.length });
  for (const component of bundle.components) {
    const file = resolve(dirname(path), component.url), body = await readFile(file);
    if (component.contract === 'livability-core-v1') coreComponentPath = file;
    if (body.length !== component.bytes || hash(body) !== component.sha256) throw new Error('Livability bundle component mismatch');
    draft.evidence.push({ url: file, bytes: body.length, sha256: hash(body) });
    const componentManifest = JSON.parse(body);
    if (componentManifest.calibration?.url) {
      const ref = componentManifest.calibration, calPath = resolve(dirname(file), ref.url), calibration = await readFile(calPath);
      if (calibration.length !== ref.bytes || hash(calibration) !== ref.sha256) throw new Error('Calibration pin mismatch');
      draft.evidence.push({ url: calPath, bytes: ref.bytes, sha256: ref.sha256 });
    }
  }
}
const transitPos = process.argv.indexOf('--transit-manifest');
if (transitPos >= 0) {
  const path = resolve(process.argv[transitPos + 1]), content = await readFile(path), supplement = JSON.parse(content);
  if (supplement.contract !== 'transit-supplement-v1' || !/^\d{4}-\d{2}-\d{2}$/.test(supplement.service_date)) throw new Error('Invalid transit supplement');
  if (!coreComponentPath) throw new Error('Transit staging requires its pinned core bundle');
  const adapted = await loadTransitSupplement(path, coreComponentPath);
  await verifyTransitTileBinding(tiles, tilePath, adapted);
  draft.generated_at = `${supplement.service_date}T00:00:00Z`;
  draft.evidence ??= [];
  draft.evidence.push({ url: path, sha256: hash(content), bytes: content.length });
  for (const ref of [...supplement.artifacts, ...supplement.cities]) {
    const file = resolve(dirname(path), ref.url), bytes = await readFile(file);
    if (bytes.length !== ref.bytes || hash(bytes) !== ref.sha256) throw new Error('Transit handoff pin mismatch');
    draft.evidence.push({ url: file, sha256: ref.sha256, bytes: ref.bytes });
  }
}
for (let index = 0; index < process.argv.length; index++) if (process.argv[index] === '--data-supplement') {
  if (!coreComponentPath) throw new Error('Data supplement staging requires its pinned core bundle');
  const supplement = await loadDataSupplement(resolve(process.argv[index + 1]), coreComponentPath);
  await verifySupplementTileBinding(tiles, tilePath, supplement);
  draft.evidence ??= [];
  for (const ref of supplement.references) if (!draft.evidence.some(item=>item.url === ref.url)) draft.evidence.push(ref);
  if (supplement.manifest.service_date) draft.generated_at = `${supplement.manifest.service_date}T00:00:00Z`;
}
const reviewPos = process.argv.indexOf('--review-evidence');
if (reviewPos >= 0) {
  const path = resolve(process.argv[reviewPos + 1]), items = JSON.parse(await readFile(path));
  if (!Array.isArray(items) || items.length > 16) throw new Error('Review evidence requires a bounded explicit pin list');
  draft.evidence ??= [];
  for (const ref of items) {
    const file = supplementReference(path, ref.url), bytes = await readFile(file);
    if (bytes.length > 5_000_000 || bytes.length !== ref.bytes || hash(bytes) !== ref.sha256) throw new Error('Review evidence pin mismatch');
    if (!draft.evidence.some(item=>item.url === file)) draft.evidence.push({url:file,bytes:ref.bytes,sha256:ref.sha256});
  }
}
// Verify all archive and compact index bytes offline before writing a candidate.
if (draft.atlas_workspace) {
  const ref=draft.atlas_workspace.manifest, content=await readFile(ref.url);
  if (hash(content)!==ref.sha256 || content.length!==ref.bytes || JSON.parse(content).geometry_binding.release_id!==draft.atlas_workspace.geometry_release_id) throw new Error('Inherited Atlas workspace binding mismatch');
}
for (const domain of draft.domains) for (const ref of [...domain.artifacts, ...domain.vector_tiles?.flatMap(v => [v, ...v.indexes, ...Object.values(v.evidence_index ?? {})]) ?? []]) {
  const content = await readFile(ref.url);
  if (hash(content) !== ref.sha256 || content.length !== ref.bytes) throw new Error(`Staging integrity failure: ${ref.url}`);
}
const identity = JSON.stringify(draft, (key, value) => key === 'url' && typeof value === 'string' && isAbsolute(value) ? relative(resolve('public/data'), value).replaceAll('\\', '/') : value);
const id = `platform-vector-${hash(identity).slice(0, 20)}`, manifestPath = resolve('public/data/platform-live/releases', id, 'manifest.json');
const rebase = ref => ({ ...ref, url: relative(dirname(manifestPath), ref.url).replaceAll('\\', '/') });
const manifest = platformReleaseSchema.parse({ ...draft, release_id: id, domains: draft.domains.map(d => ({ ...d, artifacts: d.artifacts.map(rebase), ...(d.vector_tiles ? { vector_tiles: d.vector_tiles.map(v => ({ ...rebase(v), indexes: v.indexes.map(rebase), ...(v.evidence_index ? { evidence_index: Object.fromEntries(Object.entries(v.evidence_index).map(([key, ref]) => [key, rebase(ref)])) } : {}) })) } : {}) })), evidence: draft.evidence?.map(rebase), search_index: draft.search_index && rebase(draft.search_index), ...(draft.atlas_workspace ? { atlas_workspace: { ...draft.atlas_workspace, manifest: rebase(draft.atlas_workspace.manifest) } } : {}) });
const bytes = encode(manifest); await immutable(manifestPath, bytes);
await mkdir('artifacts/platform-delivery', { recursive: true });
await writeFile('artifacts/platform-delivery/previous-pointer.json', pointerBytes);
const candidatePos = process.argv.indexOf('--candidate-path');
const candidatePath = candidatePos >= 0 ? resolve(process.argv[candidatePos + 1]) : resolve('public/data/platform-live/candidate.json');
if (dirname(candidatePath) !== dirname(pointerPath) || candidatePath === pointerPath || candidatePos >= 0 && process.argv.includes('--publish')) throw new Error('Named candidates must stay separate from current and cannot publish');
const candidate = encode({ schema_version: 1, manifest_url: relative(dirname(candidatePath), manifestPath).replaceAll('\\', '/'), sha256: hash(bytes), bytes: bytes.length });
await writeFile(candidatePath, candidate);
if (process.argv.includes('--publish')) { await writeFile(`${pointerPath}.tmp`, candidate); await rename(`${pointerPath}.tmp`, pointerPath); }
console.log(JSON.stringify({ release_id: id, candidate: relative(resolve(), candidatePath), published: process.argv.includes('--publish') }));
