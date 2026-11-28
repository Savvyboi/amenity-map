import { readFile, writeFile } from 'node:fs/promises';
import { resolve, relative, isAbsolute } from 'node:path';
import { loadPlatformDataset, loadPlatformMunicipality } from '../src/platform/data.ts';

const dataRoot = resolve('public'), requests = [];
const fetcher = async (input, init) => {
  const url = new URL(String(input));
  if (url.origin !== 'https://platform.test' || init?.credentials !== 'omit') throw new Error('Verification must stay offline and omit credentials');
  const path = resolve(dataRoot, '.' + decodeURIComponent(url.pathname)), offset = relative(dataRoot, path);
  if (isAbsolute(offset) || offset === '..' || offset.startsWith('..\\') || offset.startsWith('../')) throw new Error('Data URL escaped local artifacts');
  try { const bytes = await readFile(path); requests.push({ url: url.pathname, bytes: bytes.length }); return new Response(bytes); }
  catch (error) { if (error.code === 'ENOENT') return new Response(null, { status: 404 }); throw error; }
};
const pointerPos = process.argv.indexOf('--pointer');
let pointerKey = 'data/platform-live/' + (process.argv.includes('--candidate') ? 'candidate.json' : 'current.json');
if (pointerPos >= 0) {
  const input = process.argv[pointerPos + 1];
  if (!input) throw new Error('Missing pointer path');
  const file = input.startsWith('data/') ? resolve(dataRoot, input) : resolve(input), offset = relative(dataRoot, file);
  if (isAbsolute(offset) || offset.startsWith('..') || !offset.endsWith('.json')) throw new Error('Pointer must be a local public JSON artifact');
  pointerKey = offset.replaceAll('\\', '/');
}
let data = await loadPlatformDataset(`https://platform.test/${pointerKey}`, undefined, fetcher, '853');
if (!data.catalog) throw new Error('Expected a pinned platform release');
const ids = { atlas: new Set(), livability: new Set() }, counts = { h3_r8: 0, h3_r9: 0 }, codes = [...new Set(data.catalog.manifest.domains.flatMap(d => d.municipality_codes))].sort();
for (const resolution of ['h3_r8', 'h3_r9']) for (const code of codes) {
  if (resolution === 'h3_r9' && !data.domainCoverage?.livability?.municipality_codes.includes(code)) continue;
  data = await loadPlatformMunicipality(data, code, undefined, fetcher, resolution);
  for (const feature of data.features) if (!ids[feature.domain].has(feature.id)) {
    ids[feature.domain].add(feature.id);
    if (feature.spatial_resolution in counts) counts[feature.spatial_resolution]++;
  }
  if (data.catalog.cache.size > 16) throw new Error('Platform artifact cache exceeded its bound');
}
for (const domain of data.catalog.manifest.domains) if (ids[domain.domain].size !== domain.feature_count) throw new Error(`Incomplete ${domain.domain} coverage`);
const report = { release_id: data.catalog.manifest.release_id, municipalities: codes.length, atlas_features: ids.atlas.size, livability_features: ids.livability.size, resolutions: counts, postal_search_areas: data.searchIndex?.areas.length, offline_verified_requests: requests.length, bytes_read: requests.reduce((sum, r) => sum + r.bytes, 0) };
const reportPos = process.argv.indexOf('--report');
await writeFile(reportPos >= 0 ? resolve(process.argv[reportPos + 1]) : process.argv.includes('--candidate') ? 'artifacts/platform-delivery/platform-data-verification.json' : 'artifacts/platform-data-verification.json', JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report));
