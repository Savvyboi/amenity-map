/** Exact-identity, zero-weight integration for explicitly accepted data increments. */
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, resolve, relative, isAbsolute } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const supported = new Map([
  ['scheduled-transit-supplement-v2', 2],
  ['service-enrichment-v1', 1],
  ['environment-enrichment-v1', 1],
  ['noise-enrichment-v1', 1],
]);
const transitFields = ['scheduled_transit_walk_min', 'scheduled_morning_departures_h', 'scheduled_evening_departures_h'];

/** JSON transport canonicalizes -0 to 0; every other finite value is exact. */
export function sameSupplementObservations(actual, expected) {
  return !!actual && isDeepStrictEqual(Object.keys(actual).sort(),Object.keys(expected).sort())
    && Object.entries(expected).every(([key,value])=>actual[key] === value);
}

export function supplementReference(base, url, publicRoot = resolve('public/data')) {
  if (typeof url !== 'string' || !url || /^[a-z]+:/i.test(url) || /[?#%\0]/.test(url)) throw new Error('Supplement references must be plain local data paths');
  const file = resolve(dirname(base), url), offset = relative(publicRoot, file);
  if (isAbsolute(offset) || offset === '..' || offset.startsWith('../') || offset.startsWith('..\\')) throw new Error('Supplement reference escapes public data');
  return file;
}

function validateRaw(row, fields, contract, definitions = []) {
  if (!row.raw || !isDeepStrictEqual(Object.keys(row.raw).sort(), [...fields].sort())) throw new Error('Unexpected supplement fields');
  for (const [field, value] of Object.entries(row.raw)) {
    const definition = definitions.find(def=>def.id === field), minimum = definition?.minimum ?? definition?.min ?? (field === 'summer_ndvi_mosaic_mean' ? -1 : 0), maximum = definition?.maximum ?? definition?.max ?? (field === 'summer_ndvi_mosaic_mean' ? 1 : Infinity);
    if (value !== null && (typeof value !== 'number' || !Number.isFinite(value) || value < minimum || value > maximum)) throw new Error('Invalid supplement observation');
    if (value !== null && (field.endsWith('_pct') && value > 100 || field.endsWith('_walk_s') && value > 900 || field.endsWith('_walk_min') && value > 15)) throw new Error('Supplement observation exceeds its source/censor bounds');
  }
  if (!row.evidence || typeof row.evidence !== 'object') throw new Error('Missing supplement evidence');
  if (Object.hasOwn(row.evidence, 'network_origin_node') && row.evidence.network_origin_node !== null && !Number.isSafeInteger(row.evidence.network_origin_node)) throw new Error('Invalid supplement network origin');
  if (contract === 'scheduled-transit-supplement-v2') {
    if (!isDeepStrictEqual([...fields].sort(), [...transitFields].sort()) || !row.evidence.operator) throw new Error('Missing scheduled-transit operator/fields');
    if (!['within_15_min', 'no_origin', 'no_connected_boardable_stop_within_15_min'].includes(row.evidence.distance_status)) throw new Error('Invalid scheduled-transit distance status');
    if ((row.raw.scheduled_transit_walk_min !== null) !== (row.evidence.distance_status === 'within_15_min')) throw new Error('Scheduled-transit distance/null status mismatch');
    for (const [field, status] of [['scheduled_morning_departures_h','morning_status'], ['scheduled_evening_departures_h','evening_status']]) {
      if (!['observed_schedule', 'no_origin', 'frequency_phase_unknown'].includes(row.evidence[status]) || (row.raw[field] !== null) !== (row.evidence[status] === 'observed_schedule')) throw new Error('Scheduled-transit rate/null status mismatch');
    }
    if (row.evidence.network_origin_node === null && fields.some(field => row.raw[field] !== null)) throw new Error('Scheduled-transit observations require a network origin');
  }
  if (contract === 'service-enrichment-v1') {
    for (const field of fields) {
      const evidence = row.evidence[field];
      if (!evidence || !['observed','censored','no_origin','outside_source_domain'].includes(evidence.status) || (row.raw[field] !== null) !== (evidence.status === 'observed') || (evidence.facility_id !== null) !== (evidence.status === 'observed')) throw new Error('Service observation/null/evidence status mismatch');
    }
    if (row.evidence.network_origin_node === null && fields.some(field=>row.raw[field] !== null)) throw new Error('Service observations require a network origin');
  }
}

export function joinSupplementRows(features, rows, supplement) {
  const fields = supplement.fields ?? supplement.manifest.metric_definitions.map(def => def.id);
  const contract = supplement.manifest.contract;
  if (features.length !== rows.length || new Set(features.map(feature => feature.id)).size !== features.length) throw new Error('Supplement join count mismatch');
  const joined = new Map();
  for (const row of rows) {
    if (joined.has(row.id)) throw new Error('Duplicate supplement identity');
    validateRaw(row, fields, contract, supplement.manifest.metric_definitions);
    joined.set(row.id, row);
  }
  return features.map(feature => {
    const row = joined.get(feature.id);
    if (!row || row.municipality_code !== feature.municipality_code || row.spatial_resolution !== feature.spatial_resolution) throw new Error('Supplement join identity mismatch');
    if (Object.hasOwn(row.evidence, 'network_origin_node') && row.evidence.network_origin_node !== feature.evidence?.network_origin_node) throw new Error('Supplement origin differs from pinned core');
    if (fields.some(field => Object.hasOwn(feature.raw, field))) throw new Error('Supplement would overwrite an existing raw field');
    if (Object.hasOwn(feature.evidence?.supplements ?? {}, contract)) throw new Error('Duplicate supplement evidence contract');
    return { ...feature, raw: { ...feature.raw, ...row.raw }, evidence: { ...feature.evidence, supplements: { ...feature.evidence?.supplements,
      [contract]: { ...row.evidence, ...(supplement.manifest.service_date ? { service_date: supplement.manifest.service_date } : {}) } } } };
  });
}

export async function loadDataSupplement(path, expectedCorePath, { publicRoot = resolve('public/data') } = {}) {
  path = resolve(path);
  const body = await readFile(path), manifest = JSON.parse(body), fields = manifest.metric_definitions?.map(def => def.id);
  if (!supported.has(manifest.contract) || supported.get(manifest.contract) !== manifest.schema_version || manifest.publication_state !== 'development') throw new Error('Unsupported data supplement contract');
  if (!Array.isArray(fields) || !fields.length || new Set(fields).size !== fields.length || fields.some(id => !/^[a-z][a-z0-9_]{1,63}$/.test(id))) throw new Error('Invalid supplement metric definitions');
  if (manifest.calibration?.normalized_scores === true || manifest.calibration?.status && manifest.calibration.status !== 'uncalibrated') throw new Error('Unaccepted supplement calibration');
  const references = [{ url: path, bytes: body.length, sha256: hash(body) }];
  async function checked(ref, runtime = true) {
    if (!ref || !Number.isSafeInteger(ref.bytes) || ref.bytes <= 0 || !/^[a-f0-9]{64}$/.test(ref.sha256)) throw new Error('Missing supplement byte/hash pin');
    const file = supplementReference(path, ref.url, publicRoot), bytes = await readFile(file);
    if (bytes.length !== ref.bytes || hash(bytes) !== ref.sha256 || runtime && bytes.length > 5_000_000) throw new Error('Supplement integrity/size mismatch');
    if (runtime && !references.some(item => item.url === file)) references.push({ url: file, bytes: ref.bytes, sha256: ref.sha256 });
    return JSON.parse(bytes);
  }
  const coreRef = manifest.core_manifest;
  // Environment v1's explicit release registry uses a file within the named
  // core edition. Other manifests use normal manifest-relative URL pins.
  const registeredCore = coreRef?.url === 'manifest.json' && /^[a-z0-9-]+$/.test(coreRef.release_id ?? '')
    ? resolve(publicRoot, 'livability-core/releases', coreRef.release_id, coreRef.url) : undefined;
  const coreFile = registeredCore ?? supplementReference(path, coreRef?.url, publicRoot);
  if (coreFile !== resolve(expectedCorePath)) throw new Error('Supplement binds a different core release');
  const core = await checked({ ...coreRef, url:relative(dirname(path),coreFile) }, false);
  if (core.contract !== 'livability-core-v1') throw new Error('Supplement requires the frozen core contract');
  if (manifest.base?.core && !isDeepStrictEqual(manifest.base.core, manifest.core_manifest)) throw new Error('Supplement base/core pins differ');
  if (manifest.service_date) {
    const date = new Date(`${manifest.service_date}T12:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(manifest.service_date) || Number.isNaN(date.valueOf()) || date.toISOString().slice(0, 10) !== manifest.service_date || new Intl.DateTimeFormat('en', { weekday: 'long', timeZone: 'UTC' }).format(date) !== manifest.service_weekday) throw new Error('Supplement service date/weekday mismatch');
  }
  if (Array.isArray(manifest.cities)) for (const ref of manifest.cities) await checked(ref);
  if (manifest.facility_catalog) await checked(manifest.facility_catalog);
  const groups = new Map(), ids = new Set(), extents = new Map();
  for (const ref of manifest.artifacts ?? []) {
    const data = await checked(ref);
    if (data.contract !== manifest.contract || data.schema_version !== manifest.schema_version || !Array.isArray(data.features) || data.features.length !== ref.feature_count || !['h3_r8','h3_r9'].includes(ref.spatial_resolution) || !ref.city || ref.municipality_codes?.length !== 1) throw new Error('Supplement artifact geography/contract mismatch');
    const key = `${ref.city}:${ref.spatial_resolution}`, rows = groups.get(key) ?? [];
    for (const row of data.features) {
      if (ids.has(row.id) || row.spatial_resolution !== ref.spatial_resolution || row.municipality_code !== ref.municipality_codes[0] || !row.id.startsWith(`${row.municipality_code}:`)) throw new Error('Supplement shard identity mismatch');
      validateRaw(row, fields, manifest.contract, manifest.metric_definitions);
      ids.add(row.id); rows.push(row);
      for (const [field, value] of Object.entries(row.raw)) if (value !== null) {
        const extentKey = `${ref.spatial_resolution}:${field}`, extent = extents.get(extentKey) ?? [value,value];
        extents.set(extentKey, [Math.min(value,extent[0]), Math.max(value,extent[1])]);
      }
    }
    groups.set(key, rows);
  }
  if (!groups.size) throw new Error('Empty supplement data graph');
  const expectedGroups = new Set(core.artifacts.map(ref => `${ref.city}:${ref.spatial_resolution}`));
  for (const key of groups.keys()) {
    const [city,resolution] = key.split(':');
    if (!expectedGroups.has(key) || !groups.has(`${city}:${resolution === 'h3_r8' ? 'h3_r9' : 'h3_r8'}`)) throw new Error('Supplement footprint differs from core native resolutions');
  }
  if (['scheduled-transit-supplement-v2','service-enrichment-v1'].includes(manifest.contract) && (groups.size !== expectedGroups.size || [...expectedGroups].some(key => !groups.has(key)))) throw new Error('Full-footprint supplement omits a city/resolution');
  const sourceDefinitions = manifest.attribution ?? Object.values(manifest.sources ?? {});
  const attribution = sourceDefinitions.map(({name,url,license}) => ({name,url,license}));
  if (!attribution.length || attribution.some(item => !item.name || !/^https:\/\//.test(item.url) || !item.license)) throw new Error('Missing source attribution');
  return { manifest, path, fields, groups, references, attribution, sha256: hash(body),
    definitions(resolution, rows) {
      return manifest.metric_definitions.map(def => {
        const labels = def.labels;
        if (!labels || ['fi','en','sv'].some(locale => typeof labels[locale] !== 'string' || !labels[locale])) throw new Error(`Missing localized supplement label: ${def.id}`);
        const declaredSource = manifest.sources?.[def.source_id];
        const rawSource = declaredSource?.name && declaredSource?.license ? declaredSource : sourceDefinitions.find(source => source.id === def.source_id || source.source_id === def.source_id) ?? (sourceDefinitions.length === 1 ? sourceDefinitions[0] : undefined);
        if (!rawSource) throw new Error(`Ambiguous supplement source: ${def.id}`);
        const source = Object.fromEntries(['name','url','license'].map(key => [key,rawSource[key]]));
        const range = extents.get(`${resolution}:${def.id}`), sourceVintage = def.source_vintage ?? manifest.service_date ?? manifest.source_year;
        const sourceYears = typeof sourceVintage === 'string' ? sourceVintage.match(/\b\d{4}\b/g) : [];
        const vintage = typeof sourceVintage === 'string' && /^\d{4}(?:-\d{2}-\d{2}|-\d{4})?$/.test(sourceVintage) ? sourceVintage : sourceYears?.length === 1 ? sourceYears[0] : undefined;
        if (typeof vintage !== 'string' || !/^\d{4}(?:-\d{2}-\d{2}|-\d{4})?$/.test(vintage) || !['measured','estimated','derived'].includes(def.measurement_type) || typeof def.description !== 'string') throw new Error(`Missing source semantics: ${def.id}`);
        const description = `${def.description} Source vintage: ${sourceVintage}. ${manifest.service_date ? `Service date: ${manifest.service_date} (${manifest.service_weekday}), Europe/Helsinki. ` : ''}Uncalibrated source measurement with zero scoring weight. Display bounds are observed min/max; no complete Livability score is available.`;
        return { id:def.id, domain:'livability', labels, description:{fi:description,en:description,sv:description}, unit:def.unit,
          direction:'neutral',default_weight:0,p05:range?.[0] ?? null,p95:range?.[1] ?? null,source,vintage,resolution,
          measurement_type:def.measurement_type,coverage_pct: rows.filter(row => row.raw[def.id] !== null).length / rows.length * 100,
          years_available:[Number(vintage.slice(0,4))],normalization:{lower_percentile:0,upper_percentile:100,footprint:[...new Set(manifest.artifacts.map(ref=>ref.city))].sort(),method:'Uncalibrated observed min/max display extent only; no normalized quality scores'} };
      });
    },
  };
}

/** Reject stale indexes or evidence before a candidate receives new provenance. */
export async function verifySupplementTileBinding(tiles, tilePath, supplement) {
  for (const [key, expectedRows] of supplement.groups) {
    const [city,resolution] = key.split(':'), reference = tiles.cities.find(item => item.city === city)?.reference;
    if (!reference) throw new Error('Supplement tile city is missing');
    const expected = new Map(expectedRows.map(row => [row.id,row])), actual = new Map();
    for (const ref of reference.indexes.filter(ref=>ref.spatial_resolution === resolution)) {
      const bytes = await readFile(supplementReference(resolve(tilePath),ref.url));
      if (bytes.length !== ref.bytes || hash(bytes) !== ref.sha256) throw new Error('Supplement tile index pin mismatch');
      const index = JSON.parse(bytes);
      for (const metric of supplement.definitions(resolution,expectedRows)) if (!isDeepStrictEqual(index.metrics.find(item => item.id === metric.id),metric)) throw new Error('Supplement tile metric/date binding mismatch');
      for (const [id,,values] of index.rows) {
        if (actual.has(id)) throw new Error('Duplicate supplement tile index identity');
        actual.set(id,Object.fromEntries(supplement.fields.map(field => [field,values[field] ?? null])));
      }
    }
    if (actual.size !== expected.size || [...expected].some(([id,row]) => !sameSupplementObservations(actual.get(id),row.raw))) throw new Error(`Tile observations differ from accepted supplement: ${supplement.manifest.contract} ${key}`);
    const buckets = new Map();
    for (const ref of Object.values(reference.evidence_index ?? {})) {
      const bytes = await readFile(supplementReference(resolve(tilePath),ref.url));
      if (bytes.length !== ref.bytes || hash(bytes) !== ref.sha256) throw new Error('Supplement tile evidence pin mismatch');
      for (const [id,,evidence] of JSON.parse(bytes).rows) {
        if (expected.has(id)) {
          if (buckets.has(id)) throw new Error('Duplicate supplement tile evidence identity');
          buckets.set(id,evidence.supplements?.[supplement.manifest.contract]);
        }
      }
    }
    if (buckets.size !== expected.size || [...expected].some(([id,row])=> !isDeepStrictEqual(buckets.get(id),{...row.evidence,...(supplement.manifest.service_date ? {service_date:supplement.manifest.service_date} : {})}))) throw new Error('Tile evidence differs from accepted supplement');
  }
}
