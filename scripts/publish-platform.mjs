import { readFile, writeFile, mkdir, rename, rm } from 'node:fs/promises';
import { resolve, relative, join, dirname, isAbsolute } from 'node:path';
import { createHash } from 'node:crypto';
import { platformDatasetSchema, platformReleaseSchema, platformSearchIndexSchema } from '../src/platform/contracts.ts';

const args = process.argv.slice(2), inputs = { atlas: [], livability: [] };
let out = resolve('public/data/platform-live');
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--out-dir' && args[i + 1]) out = resolve(args[++i]);
  else if ((args[i] === '--atlas' || args[i] === '--livability') && args[i + 1]) inputs[args[i].slice(2)].push(resolve(args[++i]));
  else throw new Error('Usage: publish-platform.mjs [--atlas payload.json] [--livability payload.json] [--out-dir public/data/platform-live]');
}
const dataRoot = resolve('public/data');
function inside(path, parent) { const offset = relative(parent, path); if (isAbsolute(offset) || offset === '..' || offset.startsWith('..\\') || offset.startsWith('../')) throw new Error('Platform release paths must stay inside public/data'); }
inside(out, dataRoot);
const stable = value => value && typeof value === 'object' ? Array.isArray(value) ? value.map(stable) : Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])])) : value;
const encode = value => Buffer.from(JSON.stringify(stable(value)) + '\n');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
async function immutable(path, bytes) {
  await mkdir(dirname(path), { recursive: true });
  try { if (!(await readFile(path)).equals(bytes)) throw new Error(`Immutable release conflict: ${path}`); return; }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  const temp = `${path}.${process.pid}.tmp`;
  try { await writeFile(temp, bytes, { flag: 'wx' }); await rename(temp, path); }
  finally { await rm(temp, { force: true }); }
}
const domains = [], artifacts = [], dates = [], evidence = [];
let searchIndex, searchIndexData;
const atlasAreas = new Map();
async function expandInput(file, domain) {
  inside(file, dataRoot);
  const rawBytes = await readFile(file), raw = JSON.parse(rawBytes);
  if (raw.manifest_url) {
    const target = resolve(dirname(file), raw.manifest_url); inside(target, dataRoot);
    const content = await readFile(target);
    if (raw.sha256 && (hash(content) !== raw.sha256 || content.length !== raw.bytes)) throw new Error('Source release pointer integrity mismatch');
    return expandInput(target, domain);
  }
  if (raw.features) return [platformDatasetSchema.parse(raw)];
  if (!Array.isArray(raw.artifacts) || raw.domain && raw.domain !== domain) throw new Error(`Unsupported ${domain} source manifest`);
  const receiptUrl = `evidence/${domain}-${hash(rawBytes).slice(0, 20)}.json`;
  artifacts.push({ url: receiptUrl, bytes: rawBytes }); evidence.push({ url: receiptUrl, sha256: hash(rawBytes), bytes: rawBytes.length });
  if (domain === 'atlas') for (const filename of ['sources.json', 'report.json']) {
    try {
      const body = await readFile(join(dirname(file), filename)), url = `evidence/${domain}-${filename.slice(0, -5)}-${hash(body).slice(0, 20)}.json`;
      JSON.parse(body); artifacts.push({ url, bytes: body }); evidence.push({ url, sha256: hash(body), bytes: body.length });
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  if (raw.search_index) {
    const source = resolve(dirname(file), raw.search_index.url ?? raw.search_index); inside(source, dataRoot);
    const body = await readFile(source), url = `artifacts/search-${hash(body).slice(0, 20)}.json`;
    if (raw.search_index.sha256 && (hash(body) !== raw.search_index.sha256 || body.length !== raw.search_index.bytes)) throw new Error('Source search index integrity mismatch');
    searchIndexData = platformSearchIndexSchema.parse(JSON.parse(body));
    artifacts.push({ url, bytes: body }); searchIndex = { url, sha256: hash(body), bytes: body.length };
  }
  const result = [];
  for (const ref of raw.artifacts) {
    const source = resolve(dirname(file), ref.url); inside(source, dataRoot);
    const body = await readFile(source);
    if (hash(body) !== ref.sha256 || body.length !== ref.bytes) throw new Error(`Source artifact integrity mismatch: ${source}`);
    result.push(platformDatasetSchema.parse(JSON.parse(body)));
  }
  return result;
}
for (const domain of ['atlas', 'livability']) {
  const payloads = [];
  for (const file of inputs[domain]) {
    for (const payload of await expandInput(file, domain)) {
      if (payload.publication_state !== 'development') throw new Error('The development release accepts real development inputs only');
      if (payload.features.some(f => f.domain !== domain) || payload.metrics.some(m => m.domain !== domain)) throw new Error(`Invalid ${domain} payload domain`);
      dates.push(payload.generated_at); payloads.push(payload);
    }
  }
  const featureIds = payloads.flatMap(p => p.features.map(f => f.id));
  if (new Set(featureIds).size !== featureIds.length) throw new Error(`Duplicate ${domain} features across inputs`);
  const definitions = new Map();
  for (const payload of payloads) {
    for (const metric of payload.metrics) { const previous = definitions.get(metric.id), encoded = JSON.stringify(stable(metric)); if (previous && previous !== encoded) throw new Error(`Conflicting ${domain} metric: ${metric.id}`); definitions.set(metric.id, encoded); }
    if (domain === 'atlas') for (const f of payload.features) atlasAreas.set(f.id, { id: f.id, pno: f.pno, names: f.names, municipality_code: f.municipality_code });
  }
  domains.push({ domain, publication_state: payloads.length ? 'development' : 'unavailable', feature_count: featureIds.length,
    municipality_codes: [...new Set(payloads.flatMap(p => p.features.map(f => f.municipality_code)))].sort(),
    limitations: [...new Set(payloads.flatMap(p => p.limitations))],
    artifacts: payloads.map(payload => {
      const bytes = encode(payload), digest = hash(bytes), url = `artifacts/${domain}-${digest.slice(0, 20)}.json`;
      artifacts.push({ url, bytes });
      const resolutions = [...new Set(payload.features.map(f => f.spatial_resolution))];
      return { url, sha256: digest, bytes: bytes.length, ...(domain === 'livability' || payloads.length > 1 ? { municipality_codes: [...new Set(payload.features.map(f => f.municipality_code))].sort() } : {}), ...(resolutions.length === 1 && ['h3_r8', 'h3_r9'].includes(resolutions[0]) ? { spatial_resolution: resolutions[0] } : {}) };
    }),
  });
}
if (!dates.length) throw new Error('Supply at least one real domain payload');
if (searchIndexData) {
  if (searchIndexData.areas.length !== atlasAreas.size || searchIndexData.areas.some(area => JSON.stringify(stable(area)) !== JSON.stringify(stable(atlasAreas.get(area.id))))) throw new Error('Postal search index differs from the supplied geometry payloads');
  if (searchIndexData.municipalities && [...atlasAreas.values()].some(area => !searchIndexData.municipalities.some(m => m.code === area.municipality_code))) throw new Error('Municipality index does not cover the postal areas');
}
const identity = encode({ domains, generated_at: dates.sort().at(-1), ...(searchIndex ? { search_index: searchIndex } : {}), evidence });
const releaseId = `platform-${hash(identity).slice(0, 20)}`;
const manifest = platformReleaseSchema.parse({ schema_version: 1, kind: 'platform_release', release_id: releaseId, generated_at: dates.at(-1), domains, ...(searchIndex ? { search_index: searchIndex } : {}), evidence });
const releaseRoot = join(out, 'releases', releaseId);
for (const artifact of artifacts) await immutable(join(releaseRoot, artifact.url), artifact.bytes);
const manifestBytes = encode(manifest);
await immutable(join(releaseRoot, 'manifest.json'), manifestBytes);
// Expose the pointer only after every immutable file has been validated and written.
const pointer = encode({ schema_version: 1, manifest_url: `releases/${releaseId}/manifest.json`, sha256: hash(manifestBytes), bytes: manifestBytes.length });
await mkdir(out, { recursive: true });
const temp = join(out, `current.${process.pid}.tmp`);
try { await writeFile(temp, pointer, { flag: 'wx' }); await rename(temp, join(out, 'current.json')); }
finally { await rm(temp, { force: true }); }
console.log(JSON.stringify({ release_id: releaseId, pointer: relative(process.cwd(), join(out, 'current.json')), domains: domains.map(({ domain, feature_count, publication_state }) => ({ domain, feature_count, publication_state })) }));
