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

test('map presentation settings share independent opacity and preserve existing link defaults', () => {
  const original = new URL('https://example.com/?host.filter=active#map');
  const state = normalizePlatformState({
    domain: 'atlas', overlays: ['amenity', 'livability'], layerOpacity: { amenity: 0, atlas: .47, places: 1 },
    renderMode: 'cells', showPrimaryLayer: false, showPlaces: true, scrollZoom: true,
  });
  const shared = writePlatformState(original, state);
  assert.deepEqual(readPlatformState(shared), state);
  assert.equal(shared.searchParams.get('host.filter'), 'active');
  assert.equal(shared.hash, '#map');
  const defaults = writePlatformState(shared, readPlatformState(original));
  for (const param of ['overlays', 'opacity', 'render', 'primary', 'places', 'scrollZoom']) assert.equal(defaults.searchParams.has(`map.${param}`), false);

  const malformed = new URL('https://example.com/?map.scrollZoom=yes&map.primary=no');
  malformed.searchParams.set('map.opacity', JSON.stringify({ amenity: -1, atlas: 2, livability: '0.6', places: 0, water: .7 }));
  assert.deepEqual(readPlatformState(malformed).layerOpacity, { places: 0 });
  assert.equal(readPlatformState(malformed).scrollZoom, false);
  assert.equal(readPlatformState(malformed).showPrimaryLayer, true);
});

test('permalinks round trip layer order and separate pinned evidence, including a null municipality', () => {
  const state = normalizePlatformState({
    domain: 'atlas', municipalityCode: null, layerOrder: ['amenity', 'places', 'atlas', 'amenity'],
    pin: { layer: 'amenity', id: '3067:250:123:456:853', metricId: 'groceries', year: null },
  });
  const url = writePlatformState(new URL('https://example.com/?host=ready'), state);
  assert.deepEqual(readPlatformState(url), state);
  assert.deepEqual(state.layerOrder, ['amenity', 'places', 'atlas']);
  url.searchParams.set('map.camera', '24,60,,0,0');
  url.searchParams.set('map.pin', '{"layer":"unknown","id":"test"}');
  assert.equal(readPlatformState(url).camera, undefined);
  assert.equal(readPlatformState(url).pin, null);
});
