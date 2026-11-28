/** Read-only exact-identity join for the source-specific HSL supplement. */
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, resolve, relative, isAbsolute } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

const fields = ['hsl_transit_walk_min', 'hsl_morning_departures_h', 'hsl_evening_departures_h'];
const labels = {
  hsl_transit_walk_min: ['Kävely HSL-pysäkille', 'Walk to an HSL stop', 'Gång till HRT-hållplats'],
  hsl_morning_departures_h: ['HSL:n aamun aikataululähdöt', 'HSL scheduled morning departures', 'HRT:s tidtabellsenliga morgonavgångar'],
  hsl_evening_departures_h: ['HSL:n illan aikataululähdöt', 'HSL scheduled evening departures', 'HRT:s tidtabellsenliga kvällsavgångar'],
};
const hash = value => createHash('sha256').update(value).digest('hex');
function localReference(base, url) {
  if (typeof url !== 'string' || /^[a-z]+:/i.test(url) || url.includes('?') || url.includes('#')) throw new Error('Transit references must be local data paths');
  const path = resolve(dirname(base), url), offset = relative(resolve('public/data'), path);
  if (isAbsolute(offset) || offset === '..' || offset.startsWith('../') || offset.startsWith('..\\')) throw new Error('Transit reference escapes public data');
  return path;
}

export function joinTransitRows(features, rows, serviceDate) {
  if (features.length !== rows.length || new Set(features.map(f => f.id)).size !== features.length) throw new Error('Transit join count mismatch');
  const joined = new Map();
  for (const row of rows) {
    if (joined.has(row.id)) throw new Error('Duplicate transit identity');
    if (JSON.stringify(Object.keys(row.raw ?? {}).sort()) !== JSON.stringify([...fields].sort())) throw new Error('Unexpected transit metric fields');
    for (const field of fields) if (row.raw[field] !== null && (!Number.isFinite(row.raw[field]) || row.raw[field] < 0 || field === fields[0] && row.raw[field] > 15)) throw new Error('Invalid transit observation');
    if (row.evidence?.operator !== 'hsl') throw new Error('Unexpected transit operator');
    if (row.evidence.network_origin_node !== null && !Number.isSafeInteger(row.evidence.network_origin_node)) throw new Error('Invalid transit network origin');
    if (row.evidence.network_origin_node === null && fields.some(field => row.raw[field] !== null)) throw new Error('Transit observations require a network origin');
    joined.set(row.id, row);
  }
  return features.map(feature => {
    const row = joined.get(feature.id);
    if (!row || row.municipality_code !== feature.municipality_code || row.spatial_resolution !== feature.spatial_resolution) throw new Error('Transit join identity mismatch');
    if (feature.evidence?.network_origin_node !== row.evidence.network_origin_node) throw new Error('Transit network origin differs from pinned core');
    return { ...feature, raw: { ...feature.raw, ...row.raw }, evidence: { ...feature.evidence, transit: { ...row.evidence, service_date: serviceDate } } };
  });
}

export async function loadTransitSupplement(path, expectedCorePath) {
  path = resolve(path);
  const bytes = await readFile(path), manifest = JSON.parse(bytes), references = [{ url: path, bytes: bytes.length, sha256: hash(bytes) }];
  if (manifest.schema_version !== 1 || manifest.contract !== 'transit-supplement-v1' || manifest.publication_state !== 'development' || manifest.calibration?.status !== 'uncalibrated') throw new Error('Unsupported transit supplement contract');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(manifest.service_date) || !Array.isArray(manifest.artifacts) || !Array.isArray(manifest.metric_definitions)) throw new Error('Missing transit metadata');
  const weekday = new Intl.DateTimeFormat('en', { weekday: 'long', timeZone: 'UTC' }).format(new Date(`${manifest.service_date}T12:00:00Z`));
  if (weekday !== manifest.service_weekday) throw new Error('Transit weekday differs from service date');
  async function checked(ref) {
    const file = localReference(path, ref.url), content = await readFile(file);
    if (content.length > 5_000_000 || content.length !== ref.bytes || hash(content) !== ref.sha256) throw new Error('Transit supplement integrity mismatch');
    references.push({ url: file, bytes: ref.bytes, sha256: ref.sha256 });
    return JSON.parse(content);
  }
  if (localReference(path, manifest.core_manifest?.url) !== resolve(expectedCorePath)) throw new Error('Transit supplement binds a different core release');
  await checked(manifest.core_manifest);
  const definitions = new Map(manifest.metric_definitions.map(def => [def.id, def]));
  if (manifest.metric_definitions.length !== fields.length || definitions.size !== fields.length || fields.some(field => !definitions.has(field))) throw new Error('Unexpected transit metric definitions');
  for (const ref of manifest.cities ?? []) await checked(ref);
  const groups = new Map(), allIds = new Set(), extents = new Map();
  for (const ref of manifest.artifacts) {
    const data = await checked(ref);
    if (data.contract !== 'transit-supplement-v1' || !Array.isArray(data.features) || data.features.length !== ref.feature_count) throw new Error('Transit shard contract/count mismatch');
    if (!['h3_r8', 'h3_r9'].includes(ref.spatial_resolution) || !ref.city || !Array.isArray(ref.municipality_codes) || ref.municipality_codes.length !== 1) throw new Error('Invalid transit shard geography');
    const key = `${ref.city}:${ref.spatial_resolution}`, rows = groups.get(key) ?? [];
    for (const row of data.features) {
      if (allIds.has(row.id) || row.spatial_resolution !== ref.spatial_resolution || row.municipality_code !== ref.municipality_codes[0] || !row.id.startsWith(`${row.municipality_code}:`)) throw new Error('Transit shard identity mismatch');
      allIds.add(row.id); rows.push(row);
      for (const field of fields) {
        const value = row.raw?.[field];
        if (value === null) continue;
        if (!Number.isFinite(value) || value < 0) throw new Error('Invalid transit observation');
        const key = `${ref.spatial_resolution}:${field}`, range = extents.get(key) ?? [value, value];
        extents.set(key, [Math.min(range[0], value), Math.max(range[1], value)]);
      }
    }
    groups.set(key, rows);
  }
  const attribution = (manifest.attribution ?? []).map(({ name, url, license }) => ({ name, url, license }));
  const source = attribution.find(item => /HSL|HRT/.test(item.name)) ?? attribution[0];
  if (!source?.name || !source?.url || !source?.license) throw new Error('Missing HSL source attribution');
  return {
    manifest, path, sha256: hash(bytes), references, groups, attribution,
    definitions(resolution, cityRows) {
      return fields.map(id => {
        const def = definitions.get(id), [fi, en, sv] = labels[id], range = extents.get(`${resolution}:${id}`);
        const description = `${def.description} Service date: ${manifest.service_date} (${manifest.service_weekday}), Europe/Helsinki. Uncalibrated schedule observations; colours show observed magnitude only. Not reliability, safety or a cross-operator quality score. Other operators may use different service dates.`;
        return { id, domain: 'livability', labels: { fi, en, sv }, description: { fi: description, en: description, sv: description }, unit: def.unit, direction: 'neutral', default_weight: 0, p05: range?.[0] ?? null, p95: range?.[1] ?? null, source: { ...source, name: `${source.name} · ${manifest.service_date} (${manifest.service_weekday})` }, vintage: manifest.service_date, resolution, measurement_type: def.measurement_type, coverage_pct: cityRows.filter(row => row.raw[id] !== null).length / cityRows.length * 100, years_available: [Number(manifest.service_date.slice(0, 4))], normalization: { lower_percentile: 0, upper_percentile: 100, footprint: [...new Set(manifest.artifacts.map(ref => ref.city))].sort(), method: 'Uncalibrated observed min/max display extent only; no normalized quality scores' } };
      });
    },
  };
}

/** Staging must not attach fresh provenance to older or unrelated tile indexes. */
export async function verifyTransitTileBinding(tiles, tilePath, supplement) {
  for (const [key, expectedRows] of supplement.groups) {
    const [city, resolution] = key.split(':'), reference = tiles.cities.find(item => item.city === city)?.reference;
    if (!reference) throw new Error('Transit tile city is missing');
    const expected = new Map(expectedRows.map(row => [row.id, row.raw])), actual = new Map();
    const expectedMetrics = supplement.definitions(resolution, expectedRows);
    for (const ref of reference.indexes.filter(ref => ref.spatial_resolution === resolution)) {
      const content = await readFile(localReference(resolve(tilePath), ref.url));
      if (content.length !== ref.bytes || hash(content) !== ref.sha256) throw new Error('Transit tile index pin mismatch');
      const index = JSON.parse(content);
      for (const metric of expectedMetrics) if (!isDeepStrictEqual(index.metrics.find(item => item.id === metric.id), metric)) throw new Error('Transit tile metric/date binding mismatch');
      for (const [id, , values] of index.rows) {
        if (actual.has(id)) throw new Error('Duplicate transit tile index identity');
        actual.set(id, Object.fromEntries(fields.map(field => [field, values[field] ?? null])));
      }
    }
    if (actual.size !== expected.size || [...expected].some(([id, raw]) => !isDeepStrictEqual(actual.get(id), raw))) throw new Error('Transit tile observations differ from supplement');
  }
}
