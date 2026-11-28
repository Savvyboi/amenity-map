import assert from 'node:assert/strict';
import { test } from 'node:test';
import { evidenceCsv, evidenceGeoJson, type MapEvidence } from '../src/platform/evidence.ts';

const row: MapEvidence = {
  layer: 'atlas', area_id: 'atlas:20100', area_name: '=TEST("Åbo, Finland")', municipality_code: '853',
  measure_id: 'atlas_income', measure_name: 'Income', observation_year: 2020, value: 0, unit: '€/year',
  normalized_score: 0, coverage: 'observed', spatial_resolution: 'postal_code', source_vintages: ['2020'],
  release_id: 'platform-test', release_date: '2026-01-01', publication_state: 'development', coverage_notes: ['Test coverage'],
  sources: [{ name: 'Statistics Finland', url: 'https://stat.fi/', license: 'CC BY 4.0' }],
  representative_coordinates: [22.27, 60.45], geometry: null,
};

test('GeoJSON retains a real zero, provenance and explicit absent geometry without inventing a point', () => {
  const { features } = evidenceGeoJson(row);
  assert.equal(features[0].geometry, null); assert.equal(features[0].id, 'atlas:20100');
  assert.equal(features[0].properties?.value, 0);
  assert.equal(features[0].properties?.observation_year, 2020);
  assert.deepEqual(features[0].properties?.coverage_notes, ['Test coverage']);
  assert.deepEqual(features[0].properties?.representative_coordinates, [22.27, 60.45]);
  assert.equal(evidenceGeoJson({ ...row, value: null, coverage: 'missing' }).features[0].properties?.value, null);
});

test('CSV quotes Unicode and formula-like content, and encodes numeric zero separately from missing', () => {
  const csv = evidenceCsv(row);
  assert.match(csv, /area_id,area_name,municipality_code/);
  assert.ok(csv.includes(`"'=TEST(""Åbo, Finland"")"`));
  assert.ok(csv.includes('2020,0,"€/year",0,"observed"'));
  assert.ok(evidenceCsv({ ...row, value: null, normalized_score: null, coverage: 'missing' }).includes('2020,,"€/year",,"missing"'));
  assert.ok(!csv.split('\r\n')[0].includes(',geometry'));
});
