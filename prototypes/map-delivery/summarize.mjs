import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { active, inventory, isCompatibility, output, writeJson } from './inventory.mjs';

const get = name => readFile(join(output, name + '.json')).then(JSON.parse);
const [audit, measured, compact, raster] = await Promise.all([
  get('inventory-benchmark'), get('inventory-objects'), get('compact-benchmark'), get('raster-benchmark'),
]);
assert.equal(audit.verified_original_pins, inventory.objects.length);
const bytes = keys => [...keys].reduce((sum, key) => sum + measured[key].stored, 0);
const activeKeys = new Set(inventory.objects.filter(active).map(row => row.key));
const previous = new Set(inventory.objects.filter(row => row.groups.some(group =>
  group === 'platform_previous' || group === 'legacy_pilot')).map(row => row.key));
const duplicates = inventory.objects.filter(isCompatibility).map(row => row.key);
const rasterKeys = Object.keys(raster.objects);
const regionKeys = compact.regions.flatMap(row => row.removed);
const rawRollout = audit.totals.union.source;

function scenario(label, removed, added, objects) {
  const shared = new Set([...activeKeys].filter(key => !removed.includes(key)));
  const all = new Set([...shared, ...previous]);
  const currentStored = bytes(shared) + added;
  const reserved = bytes(all) + added;
  const overlap = [...shared].filter(key => measured[key].encoding === 'identity').reduce((sum, key) => sum + measured[key].stored, 0);
  return { label, active_bytes: currentStored, active_objects: shared.size + objects, previous_union_bytes: reserved,
    previous_union_objects: all.size + objects, full_compressed_rollback_bytes: audit.totals.union.compressed + added,
    full_compressed_rollback_objects: inventory.objects.length + objects,
    peak_with_full_raw_union_bytes: rawRollout + currentStored - overlap,
    reduction_percent: (1 - currentStored / audit.totals.active.source) * 100 };
}

const options = [
  scenario('brotli', [], 0, 0),
  scenario('baked-webp-existing-lookup', rasterKeys, raster.smallest_bytes, rasterKeys.length),
  scenario('baked-webp-without-vector-city-legacy', [...rasterKeys, ...duplicates], raster.smallest_bytes, rasterKeys.length),
];
for (const variant of ['hybrid', 'baked', 'nearest']) {
  const added = compact.regions.reduce((sum, row) => sum + row.stored[variant].bytes, raster.smallest_bytes);
  const objects = compact.regions.reduce((sum, row) => sum + row.stored[variant].objects, rasterKeys.length);
  options.push(scenario(variant, [...rasterKeys, ...duplicates, ...regionKeys], added, objects));
}
const recommended = options.find(row => row.label === 'hybrid');
const target = 1342034;
const future = [
  { photoBytes: 48, aggregate: 25e6, layers: 50e6 },
  { photoBytes: 96, aggregate: 50e6, layers: 100e6 },
  { photoBytes: 300, aggregate: 50e6, layers: 200e6 },
].map(s => ({ ...s, estimated_total: recommended.active_bytes + target * s.photoBytes + s.aggregate + s.layers }));
const result = {
  measured_input: audit.totals,
  options, future_street_target: target, real_photos_analyzed: 0, future_unmeasured_scenarios: future,
  limitations: [
    'Compressed-byte totals are measured on all actual objects; variant release totals combine those measurements with measured replacement bodies and regional manifests.',
    'Whole host, revised platform and catalog signing, revised pointer versions, HTTP headers, new datasets and future editions are outside the data benchmark.',
    'Rollback estimates share immutable identical bodies. A raw overlap conservatively counts copied compact keys when the bytes differ. These are storage scenarios, not a rollout.',
  ],
};
await writeJson(join(output, 'comparison.json'), result);
console.table(options);
console.table(future);
