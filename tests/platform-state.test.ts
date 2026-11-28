import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizePlatformState, readPlatformState, writePlatformState } from '../src/platform/state.ts';

test('shared map URLs round trip all layers, weights and historical selection without losing host parameters', () => {
  const state = normalizePlatformState({ domain: 'atlas', presentation: 'professional', municipalityCode: '853', featureId: '20100', metricId: 'income', overlays: ['livability', 'atlas'], weights: { income: .75 }, year: 2024, camera: [22.26, 60.45, 13, 0, 0] });
  const url = writePlatformState(new URL('https://kotihiiri.eu/map?listing=42&amenity.cell=old#details'), state);
  assert.deepEqual(readPlatformState(url), state);
  assert.equal(url.searchParams.get('listing'), '42');
  assert.equal(url.searchParams.has('amenity.cell'), false);
  assert.equal(url.hash, '#details');
});
test('old amenity deep links migrate and malformed URL values cannot enter shared state', () => {
  const legacy = readPlatformState(new URL('https://example.com/?amenity.municipality=091&amenity.cell=cell-1&amenity.category=health'));
  assert.equal(legacy.domain, 'amenity'); assert.equal(legacy.municipalityCode, '091'); assert.equal(legacy.featureId, 'cell-1');
  const bad = readPlatformState(new URL('https://example.com/?map.domain=bad&map.municipality=abc&map.year=NaN&map.weights=%7B%22income%22%3A-1%7D&map.overlays=atlas,atlas,no'));
  assert.equal(bad.domain, 'amenity'); assert.equal(bad.year, null); assert.deepEqual(bad.weights, {}); assert.deepEqual(bad.overlays, ['atlas']);
  assert.deepEqual(normalizePlatformState({ weights: { income: 75, housing: .4 } }).weights, { housing: .4 });
});
