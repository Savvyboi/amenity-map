import assert from 'node:assert/strict';
import test from 'node:test';
import type { Catalog, Dataset, Municipality } from '../src/contracts.ts';
import { addressMunicipalities, auditWalkingCoverage, createPhotonAddressSearch, locateWalkingCell, polygonContains, resolveAddressCoverage, scaleWalkingSeconds, walkingPlaces } from '../src/platform/walking.ts';

type Cell = Dataset['cells']['features'][number];
type Ring = [number, number][];
const box = (west: number, south: number, east: number, north: number): Ring => [[west, south], [east, south], [east, north], [west, north], [west, south]];

function municipality(code: string, name: string, bounds: Municipality['bounds']): Municipality {
  return { code, names: { fi: name }, bounds, population: null, rank: null, population_reference_date: null, boundary_reference_date: null, coverage: 'walking_pilot' };
}

function cell(code: string, coordinates: Ring[], quality: Cell['properties']['quality'] = 'provisional'): Cell {
  return { type: 'Feature', id: `${code}-${quality}`, geometry: { type: 'Polygon', coordinates }, properties: {
    cell_id: `${code}-${quality}`, municipality_code: code, score: quality === 'limited' ? null : 75, quality, band: 'strong', land_context: 'residential_mixed', oasis_eligible: false,
  } };
}

const municipalities = [municipality('680', 'Raisio', [20, 60, 24, 61]), municipality('853', 'Turku', [20, 60, 24, 61])];
const artifact = { url: 'manifest.json', sha256: 'a'.repeat(64), bytes: 1 };
const catalog: Catalog = { manifestUrl: 'https://test.invalid/catalog.json', municipalities, manifest: {
  schema_version: 1, kind: 'regional_catalog', publication_state: 'development', release_id: 'test', cohort_sha256: artifact.sha256,
  population_reference_date: '2025-12-31', boundary_reference_date: '2026-01-01', municipalities: artifact,
  regions: municipalities.map(row => ({ municipality_codes: [row.code], manifest: artifact })),
} };

function region(code: string, features: Cell[], boundary: Ring): Dataset {
  return {
    manifestUrl: 'https://test.invalid/manifest.json', municipalities, details: {}, places: [], catalog,
    manifest: { schema_version: 1, release_id: code, kind: 'walking_pilot', publication_state: 'development', model_id: null, pilot_codes: [code], sources: [], limitations: [], attribution: [], artifacts: { municipalities: artifact, places: artifact, cells: artifact, details: artifact, context: artifact } },
    cells: { type: 'FeatureCollection', features }, context: { type: 'FeatureCollection', features: [
      { type: 'Feature', properties: { kind: 'boundary', municipality_code: code }, geometry: { type: 'Polygon', coordinates: [boundary] } },
    ] },
  };
}

test('Photon adapter only accepts numbered Finnish addresses and forwards an abort signal', async () => {
  const addressFeature = (countrycode: string, housenumber: string, coordinates: number[]) => ({
    type: 'Feature', geometry: { type: 'Point', coordinates }, properties: { street: 'Yliopistonkatu', housenumber, postcode: '20100', city: 'Turku', countrycode },
  });
  const signal = new AbortController().signal;
  const provider = createPhotonAddressSearch(async (input, init) => {
    const url = new URL(String(input));
    assert.equal(url.hostname, 'photon.komoot.io');
    assert.equal(url.searchParams.get('q'), 'Yliopistonkatu 27, Turku');
    assert.equal(url.searchParams.get('layer'), 'house');
    assert.equal(url.searchParams.get('countrycode'), 'FI');
    assert.equal(init?.signal, signal);
    assert.equal(init?.credentials, 'omit');
    const address = addressFeature('FI', '27', [22.26, 60.45]);
    return Response.json({ features: [address, address, addressFeature('SE', '27', [18, 60]), addressFeature('FI', '', [22, 60]), addressFeature('FI', '270', [22, 60]), addressFeature('FI', '27', [200, 60])] });
  });
  const matches = await provider.lookup('Yliopistonkatu 27, Turku', 'fi', signal);
  assert.equal(matches.length, 1);
  assert.equal(matches[0].label, 'Yliopistonkatu 27, 20100 Turku');
  assert.deepEqual(matches[0].coordinates, [22.26, 60.45]);
});

test('address selection respects clipped fragments, holes and matching municipality hints on a shared edge', () => {
  const raisio = cell('680', [box(20, 60, 22, 61)]);
  const turku = cell('853', [box(22, 60, 24, 61), box(23, 60.2, 23.3, 60.5)]);
  const data = region('853', [raisio, turku], box(22, 60, 24, 61));
  const address = { label: 'Shared edge', coordinates: [22, 60.4] as [number, number], locality: 'Turku' };
  assert.deepEqual(addressMunicipalities(data, address), ['853', '680']);
  assert.equal(locateWalkingCell(data, address), turku);
  assert.equal(polygonContains([23.1, 60.3], turku.geometry), false);
  assert.equal(polygonContains([23, 60.3], turku.geometry), true);
  assert.equal(locateWalkingCell(data, { ...address, coordinates: [24.1, 60.2] }), undefined);
});

test('walking coverage distinguishes withheld and unsampled fragments and loads other regions on demand', async () => {
  const home = region('680', [cell('680', [box(20, 60, 21, 61)])], box(20, 60, 22, 61));
  const target = region('853', [cell('853', [box(22, 60, 23, 61)], 'limited')], box(22, 60, 24, 61));
  const signal = new AbortController().signal, visited: string[] = [];
  const load = async (_catalog: Catalog, code: string, receivedSignal: AbortSignal) => {
    assert.equal(receivedSignal, signal);
    visited.push(code);
    return target;
  };
  assert.equal((await resolveAddressCoverage(home, { label: 'Near border', coordinates: [22.5, 60.5], locality: 'Turku' }, signal, load)).state, 'withheld');
  assert.equal((await resolveAddressCoverage(home, { label: 'No cell', coordinates: [23.5, 60.5], locality: 'Turku' }, signal, load)).state, 'unsampled');
  assert.equal((await resolveAddressCoverage(home, { label: 'Outside', coordinates: [26, 60.4] }, signal, load)).state, 'outside');
  assert.deepEqual(visited, ['853', '853']);
  assert.deepEqual(auditWalkingCoverage(target, '853'), { published: 1, provisional: 0, withheld: 1, hasBoundary: true });
  assert.equal(auditWalkingCoverage(target, '680'), undefined);
});

test('slower walking times use the original route order and preserve unavailable alternatives', () => {
  const first = { name: 'First', place_id: '1', time_s: 480 }, second = { name: 'Second', place_id: '2', time_s: 600 };
  assert.deepEqual(walkingPlaces({ score: 1, nearest_time_s: 480, within_15_min: 2, status: 'reachable', places: [second, first] }), [first, second]);
  assert.deepEqual(walkingPlaces(undefined), []);
  assert.deepEqual(walkingPlaces({ score: 0, nearest_time_s: null, within_15_min: 0, status: 'no_place_within_cutoff', places: [] }), []);
  assert.equal(scaleWalkingSeconds(first.time_s, 'standard'), 480);
  assert.equal(scaleWalkingSeconds(first.time_s, 'slower'), 640);
  assert.equal(scaleWalkingSeconds(first.time_s, 'winter'), 768);
});
