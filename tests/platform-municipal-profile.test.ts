import { strict as assert } from 'node:assert';
import test from 'node:test';
import snapshot from '../src/platform/municipal-profile-data.json' with { type: 'json' };
import { getMunicipalProfile, municipalProfileFields } from '../src/platform/municipal-profile.ts';

test('municipal observations preserve their official geography and period', () => {
  assert.equal(Object.keys(snapshot.profiles).length, 308);
  assert.equal(new Set(municipalProfileFields.map(field => field.source_field)).size, 104);
  const turku = getMunicipalProfile('853');
  assert.ok(turku);
  assert.equal(turku.year, 2024);
  assert.equal(turku.statistics.hr_mtu, 24314);
  assert.ok(turku.statistics.ko_yl_kork);
  assert.equal(Object.keys(turku.statistics).length, 104);
  assert.equal(turku.history.length, 15);
  assert.equal(turku.history.at(-1)?.statistics.he_vakiy, turku.statistics.he_vakiy);
  assert.deepEqual(turku.crime?.at(-1), { year: 2025, count: 24777 });
  assert.deepEqual(turku.housingPrices?.at(-1), { year: 2025, eurPerM2: 2653, transactions: 3024 });
  assert.deepEqual(turku.rent, { period: '2026Q3', eurPerM2: 15.13, observations: 21793 });
  assert.deepEqual(turku.vital, { year: 2025, population: 209633, netMigration: 3924 });
  assert.deepEqual(turku.land, { year: 2025, areaKm2: 245.9, residentsPerKm2: 209633 / 245.9 });
  assert.equal(getMunicipalProfile('049')?.rent, undefined, 'combined Espoo–Kauniainen market');
  assert.equal(getMunicipalProfile('507')?.crime, undefined, 'Mäntyharju changed after the crime geography edition');
  assert.equal(getMunicipalProfile('297')?.housingPrices, undefined, 'Kuopio changed after the price geography edition');
  assert.equal(getMunicipalProfile('20100'), undefined);
  assert.equal(getMunicipalProfile('__proto__'), undefined);
});
