import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { platformReleasePointerSchema, platformReleaseSchema, platformVectorIndexSchema } from '../src/platform/contracts.ts';
import { bindLivabilityIndex, qualityIndex } from '../src/platform/engine.ts';
import { encode, hash, immutable } from '../pipeline/platform_tiles/build.mjs';
import { resolveReference, safeSource } from './package-production-data.mjs';

const root = resolve('public');
const sourceKey = 'data/platform-live/candidate-noise-20261124.json';
const source = platformReleasePointerSchema.parse(JSON.parse(await readFile(await safeSource(root, sourceKey))));
const manifestKey = resolveReference(sourceKey, source.manifest_url);
async function readPinned(key, pin) {
  const body = await readFile(await safeSource(root, key));
  if (body.length !== pin.bytes || hash(body) !== pin.sha256) throw new Error(`Index source pin mismatch: ${key}`);
  return JSON.parse(body);
}
const base = platformReleaseSchema.parse(await readPinned(manifestKey, source));
const domain = base.domains.find(domain => domain.domain === 'livability');
if (base.release_id !== 'platform-vector-6aef9b80f37acf8bc868' || domain?.vector_tiles?.length !== 20) {
  throw new Error('Expected the verified 20-municipality November 24 data release');
}

const walking = 'walk_km_km2';
const morning = 'scheduled_morning_departures_h';
const evening = 'scheduled_evening_departures_h';
const inputs = [walking, morning, evening];
const native = { h3_r8: [], h3_r9: [] };
const groups = [];
const identities = new Set();
for (const city of domain.vector_tiles) {
  for (const ref of city.indexes) {
    const key = resolveReference(manifestKey, ref.url);
    const index = platformVectorIndexSchema.parse(await readPinned(key, ref));
    if (index.municipality_code !== city.municipality_code || index.spatial_resolution !== ref.spatial_resolution) throw new Error(`Index coverage mismatch: ${key}`);
    const { spatial_resolution: resolution, rows } = index;
    for (const [id, , values] of rows) {
      if (identities.has(id)) throw new Error(`Repeated H3 cell: ${id}`);
      identities.add(id);
      if (inputs.every(metric => values[metric] >= 0)) native[resolution].push(values[walking]);
    }
    groups.push(index);
  }
}
if (identities.size !== domain.feature_count) throw new Error('Index must account for every grid cell');

function p90(values) {
  values.sort((a, b) => a - b);
  const position = (values.length - 1) * 0.9;
  const lower = Math.floor(position);
  return Number((values[lower] + (values[Math.ceil(position)] - values[lower]) * (position - lower)).toFixed(4));
}
const livability_index = {
  version: 'beta-1',
  inputs: [
    { id: walking, weight: 0.5, h3_r8: [0, p90(native.h3_r8)], h3_r9: [0, p90(native.h3_r9)] },
    { id: morning, weight: 0.25, h3_r8: [0, 15], h3_r9: [0, 15] },
    { id: evening, weight: 0.25, h3_r8: [0, 15], h3_r9: [0, 15] },
  ],
};
const coverage = groups.map(index => {
  const definitions = bindLivabilityIndex(index.metrics, livability_index, index.spatial_resolution).filter(metric => metric.index_required);
  const scores = index.rows.flatMap(([, , values]) => {
    const score = qualityIndex(values, definitions);
    return score === null ? [] : [score];
  });
  const matching = index.rows.filter(([, , values]) => inputs.every(metric => values[metric] >= 0)).length;
  if (scores.length !== matching || scores.length === 0 || new Set(scores).size < 2) throw new Error(`Unexpected score coverage for ${index.municipality_code}/${index.spatial_resolution}`);
  return { code: index.municipality_code, resolution: index.spatial_resolution, scored: scores.length, total: index.rows.length };
});

domain.limitations = domain.limitations.filter(note => !/^(Real H3 populated-grid backbone only|The enriched tier describes intended source eligibility)/.test(note));
domain.limitations.unshift(
  'Livability index beta-1 covers mapped walking-network density (50%) and scheduled local transit departures (25% each for 07:00–09:00 and 19:00–23:00, November 24, 2026). All three values are required. Transit counts distinct boardable trips from stops within a 400 m network walk.',
  'Each input is scaled linearly from zero to its cap. The walking cap is the 90th percentile among cells with all inputs, calculated independently for each native resolution across the 20 municipalities. The transit cap is 15 departures/hour per window. Compare cells at the same native resolution.',
  'The score summarizes two aspects of mobility. Network density is a mapped supply proxy. Transit represents a single scheduled weekday. Noise, air quality, vegetation, destinations and demographic indicators carry no score weight.',
);
// Every inherited reference is already relative to the sibling source release directory.
const release_id = `platform-livability-${hash(encode({ ...base, livability_index })).slice(0, 20)}`;
const body = encode(platformReleaseSchema.parse({ ...base, release_id, livability_index }));
const output = `releases/${release_id}/manifest.json`;
await immutable(resolve(root, 'data/platform-live', output), body);
const pointer = encode({ schema_version: 1, manifest_url: output, bytes: body.length, sha256: hash(body) });
await immutable(resolve(root, 'data/platform-live/livability-beta.json'), pointer);
console.log(JSON.stringify({ release_id, livability_index, scored: coverage.reduce((sum, item) => sum + item.scored, 0), coverage }, null, 2));
