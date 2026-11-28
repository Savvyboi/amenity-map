import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { platformMetricSchema } from '../src/platform/contracts.ts';
const { joinTransitRows, loadTransitSupplement, verifyTransitTileBinding } = await import('../pipeline/platform_tiles/' + 'adapt-transit.mjs');

test('transit join preserves observed zero, null and pinned network origins without mutating core', () => {
  const features = [{ id: '091:8808992c83fffff', municipality_code: '091', spatial_resolution: 'h3_r8', raw: { existing: 5 }, evidence: { network_origin_node: 123 } }];
  const row = { id: features[0].id, municipality_code: '091', spatial_resolution: 'h3_r8', raw: { hsl_transit_walk_min: null, hsl_morning_departures_h: 0, hsl_evening_departures_h: 0 }, evidence: { operator: 'hsl', network_origin_node: 123 } };
  const joined = joinTransitRows(features, [row], '2026-11-21');
  assert.equal(joined[0].raw.hsl_morning_departures_h, 0);
  assert.equal(joined[0].raw.hsl_transit_walk_min, null);
  assert.equal(joined[0].raw.existing, 5);
  assert.deepEqual(features[0].raw, { existing: 5 });
  assert.throws(() => joinTransitRows(features, [{ ...row, id: '049:8808992c83fffff' }], '2026-11-21'), /identity/);
  assert.throws(() => joinTransitRows(features, [{ ...row, evidence: { ...row.evidence, network_origin_node: 456 } }], '2026-11-21'), /origin/);
  assert.throws(() => joinTransitRows(features, [{ ...row, raw: { ...row.raw, hsl_evening_departures_h: NaN } }], '2026-11-21'), /observation/);
  assert.throws(() => joinTransitRows(features, [{ ...row, evidence: { ...row.evidence, network_origin_node: null } }], '2026-11-21'), /origin/);
});

test('real HSL supplement binds all three cities and separate native-resolution context measures', async () => {
  const path = 'public/data/transit-expansion/releases/transit-25bf6d72b523e95bde68/manifest.json';
  const descriptor = JSON.parse(await readFile(path, 'utf8'));
  const core = resolve(path, '..', descriptor.core_manifest.url);
  const supplement = await loadTransitSupplement(path, core);
  assert.equal(supplement.manifest.service_date, '2026-11-21');
  assert.equal(supplement.manifest.service_weekday, 'Saturday');
  assert.equal(supplement.groups.size, 6);
  assert.equal([...supplement.groups.values()].reduce((sum: number, rows: unknown[]) => sum + rows.length, 0), 13098);
  for (const [key, rows] of supplement.groups) {
    const resolution = key.split(':')[1];
    for (const metric of supplement.definitions(resolution, rows)) {
      platformMetricSchema.parse(metric);
      assert.equal(metric.direction, 'neutral');
      assert.equal(metric.default_weight, 0);
      assert.match(metric.description.en, /Saturday/);
      assert.match(metric.normalization.method, /Uncalibrated/);
      assert.equal(metric.vintage, '2026-11-21');
    }
  }
  await assert.rejects(loadTransitSupplement(path, core.replace('manifest.json', 'wrong.json')), /different core/);
  const stalePath = 'public/data/platform-tiles/manifest-d4e8561e35b2e6bfb168.json';
  await assert.rejects(verifyTransitTileBinding(JSON.parse(await readFile(stalePath, 'utf8')), stalePath, supplement), /metric\/date binding/);
  const boundPath = 'public/data/platform-tiles/manifest-2f1c5e8a4a2be5f09b9d.json';
  await verifyTransitTileBinding(JSON.parse(await readFile(boundPath, 'utf8')), boundPath, supplement);
});
