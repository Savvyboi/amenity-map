/** Explicit read-only livability-core-v1 -> vector delivery adapter. */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, dirname, join } from 'node:path';
import { createHash } from 'node:crypto';
import { loadTransitSupplement, joinTransitRows } from './adapt-transit.mjs';
import { loadDataSupplement, joinSupplementRows } from './adapt-supplements.mjs';
const encode = value => Buffer.from(JSON.stringify(value) + '\n');
const hash = value => createHash('sha256').update(value).digest('hex');

export const bucket = id => { let h = 5381; for (const c of id) h = (Math.imul(h, 33) ^ c.charCodeAt(0)) >>> 0; return String(h % 64); };
const translations = {
  intersection_km2: ['Kartoitettujen kävelyliittymien tiheys', 'Täthet av kartlagda gångkorsningar'],
  walk_km_km2: ['Kartoitetun kävelyverkon tiheys', 'Täthet av kartlagt gångnät'],
  pedestrian_pct: ['Erillisten kävelyväylien osuus', 'Andel separata gångvägar'],
  mapped_lit_pct: ['Kartoitettu valaistujen väylien osuus', 'Kartlagd andel belysta gångvägar'],
  lit_tag_coverage_pct: ['Valaistustietojen kattavuus', 'Täckning av belysningsuppgifter'],
  low_speed_pct: ['Kartoitettu hitaiden katujen osuus', 'Kartlagd andel långsamma gator'],
  speed_tag_coverage_pct: ['Nopeusrajoitustietojen kattavuus', 'Täckning av hastighetsuppgifter'],
  grocery_walk_min: ['Kävely kartoitettuun ruokakauppaan', 'Gång till kartlagd livsmedelsbutik'],
  health_walk_min: ['Kävely kartoitettuun apteekkiin tai hoitoon', 'Gång till kartlagt apotek eller vård'],
  osm_recreation_walk_min: ['Kävely kartoitettuun virkistyskohteeseen', 'Gång till kartlagt rekreationsmål'],
  lipas_walk_min: ['Kävely LIPAS-liikuntapaikkaan', 'Gång till LIPAS-idrottsplats'],
  transit_walk_min: ['Kävely Föli-pysäkille', 'Gång till Föli-hållplats'],
  morning_departures_h: ['Aamun aikataulunmukaiset lähdöt', 'Tidtabellsenliga morgonavgångar'],
  evening_departures_h: ['Illan aikataulunmukaiset lähdöt', 'Tidtabellsenliga kvällsavgångar'],
  water_euclidean_m: ['Etäisyys kartoitettuun veteen (maantieteellinen)', 'Avstånd till kartlagt vatten (geografiskt)'],
};
export async function adaptCore(path, options = {}) {
  path = resolve(path); const raw = await readFile(path), descriptor = JSON.parse(raw);
  let environment, environmentPath, bundle;
  async function readPin(ref, base) { const bytes = await readFile(resolve(dirname(base), ref.url)); if (bytes.length !== ref.bytes || hash(bytes) !== ref.sha256) throw new Error('Core handoff hash mismatch'); return JSON.parse(bytes); }
  if (descriptor.contract === 'livability-core-bundle-v1') {
    bundle = descriptor;
    const coreRef = bundle.components.find(c => c.contract === 'livability-core-v1'), envRef = bundle.components.find(c => c.contract === 'livability-environment-v1');
    await readPin(coreRef, path); environment = await readPin(envRef, path); environmentPath = resolve(dirname(path), envRef.url);
    path = resolve(dirname(path), coreRef.url);
  }
  const manifest = bundle ? JSON.parse(await readFile(path)) : descriptor;
  if (manifest.contract !== 'livability-core-v1' || manifest.publication_state !== 'development') throw new Error('Unsupported core adapter contract');
  const transit = options.transitManifest ? await loadTransitSupplement(options.transitManifest, path) : undefined;
  const supplements = [];
  for (const supplementPath of options.supplementManifests ?? []) supplements.push(await loadDataSupplement(supplementPath, path));
  if (new Set(supplements.map(item => item.manifest.contract)).size !== supplements.length) throw new Error('Duplicate supplement contracts');
  if (transit) for (const key of transit.groups.keys()) {
    const [city, resolution] = key.split(':');
    if (!manifest.cities.some(ref => ref.city === city) || !transit.groups.has(`${city}:${resolution === 'h3_r8' ? 'h3_r9' : 'h3_r8'}`)) throw new Error('Transit footprint is incompatible with core native resolutions');
  }
  async function pinned(ref) { return readPin(ref, path); }
  const calibration = await pinned(manifest.calibration);
  const identity = supplements.length ? encode({ core:hash(raw), transit:transit?.sha256 ?? null, supplements:supplements.map(item=>item.sha256), adapter_sha256:hash(await readFile(import.meta.filename)), supplement_adapter_sha256:hash(await readFile(new URL('./adapt-supplements.mjs',import.meta.url))) }) : transit ? encode({ core: hash(raw), transit: transit.sha256, adapter: 'source-specific-transit-v1' }) : raw;
  const root = resolve('data/platform-cache/tiles/core-adapter', hash(identity).slice(0, 20)); await mkdir(root, { recursive: true });
  const cities = JSON.parse(await readFile('config/livability-cities.json')).cities;
  for (const cityRef of manifest.cities) {
    await pinned(cityRef);
    const city = cities.find(c => c.slug === cityRef.city); if (!city) throw new Error('Unknown core city');
    const artifacts = [], evidence = {}, partitions = {};
    for (const res of [8, 9]) {
      const original = JSON.parse(await readFile(`public/data/livability/${city.slug}_r${res}_0.json`));
      let sourceFeatures = [];
      for (const ref of manifest.artifacts.filter(a => a.city === city.slug && a.spatial_resolution === `h3_r${res}`)) sourceFeatures.push(...(await pinned(ref)).features);
      if (!sourceFeatures.length) throw new Error('Core is missing a native resolution');
      const transitRows = transit?.groups.get(`${city.slug}:h3_r${res}`);
      if (transitRows) sourceFeatures = joinTransitRows(sourceFeatures, transitRows, transit.manifest.service_date);
      if (environment) {
        const joined = new Map();
        for (const ref of environment.artifacts.filter(a => a.city === city.slug && a.spatial_resolution === `h3_r${res}`)) for (const row of (await readPin(ref, environmentPath)).features) {
          if (joined.has(row.id)) throw new Error('Duplicate environmental identity'); joined.set(row.id, row);
        }
        if (joined.size !== sourceFeatures.length) throw new Error('Environmental join count mismatch');
        for (const feature of sourceFeatures) {
          const row = joined.get(feature.id);
          if (!row || row.municipality_code !== feature.municipality_code || row.spatial_resolution !== feature.spatial_resolution) throw new Error('Environmental join identity mismatch');
          feature.raw = { ...feature.raw, ...row.raw, corine_coverage_pct: row.corine_coverage_pct };
        }
      }
      const citySupplements = supplements.filter(item=>item.groups.has(`${city.slug}:h3_r${res}`));
      for (const supplement of citySupplements) sourceFeatures = joinSupplementRows(sourceFeatures, supplement.groups.get(`${city.slug}:h3_r${res}`), supplement);
      const bounds = calibration.calibration[`h3_r${res}`], footprint = manifest.cities.map(c => c.city);
      const definitions = manifest.metric_definitions.map(def => {
        const source = manifest.attribution.find(a => def.source_id === 'osm' ? a.name.includes('OpenStreetMap') : def.source_id === 'lipas' ? a.name.includes('LIPAS') : a.name.includes('Föli'));
        if (!source || !translations[def.id]) throw new Error('Unknown metric/source requires explicit adaptation');
        const [fi, sv] = translations[def.id], range = bounds[def.id];
        const vintage = /^\d{4}/.test(def.source_vintage) ? def.source_vintage.slice(0, 10) : '2026-11-20';
        const constant = def.direction !== 'neutral' && range?.p02 === range?.p98;
        return { id: def.id, domain: 'livability', labels: { fi, sv, en: def.name }, description: { fi: def.description, sv: def.description, en: def.description }, unit: def.unit, direction: def.direction === 'neutral' ? 'neutral' : def.direction === 'negative' ? 'lower_is_better' : 'higher_is_better', default_weight: 0, p05: constant ? null : range?.p02 ?? null, p95: constant ? null : range?.p98 ?? null, source, vintage, resolution: `h3_r${res}`, measurement_type: def.measurement_type, coverage_pct: sourceFeatures.filter(f => f.raw[def.id] != null).length / sourceFeatures.length * 100, years_available: [2026], normalization: { lower_percentile: 2, upper_percentile: 98, footprint, method: range?.method ?? 'unavailable' } };
      });
      if (environment) {
        const labels = { corine_artificial_pct: ['CORINE rakennetut alueet', 'CORINE artificial surfaces', 'CORINE bebyggda områden'], corine_forest_pct: ['CORINE metsäpeite', 'CORINE forest cover', 'CORINE skogstäcke'], corine_nature_pct: ['CORINE luontotausta', 'CORINE nature context', 'CORINE naturbakgrund'], corine_water_pct: ['CORINE vesipeite', 'CORINE water cover', 'CORINE vattentäcke'], corine_coverage_pct: ['CORINE lähdekattavuus', 'CORINE source coverage', 'CORINE källtäckning'], noise_contour_overlap_pct: ['Raportoitujen Lden-meluvyöhykkeiden peitto', 'Reported Lden noise contour overlap', 'Överlapp med rapporterade Lden-bullerzoner'], noise_point_band_lower_db: ['Raportoidun Lden-meluluokan alaraja', 'Reported Lden noise band lower bound', 'Nedre gräns för rapporterad Lden-bullerklass'] };
        for (const [id, names] of Object.entries(labels)) {
          const metadata = bundle.environment_metric_metadata[id], description = metadata ? `${metadata.description}. Source resolution: ${metadata.source_resolution}.` : 'Coverage of coarse CORINE 2024 source classification; 25 ha minimum mapping unit, 100 m minimum width.';
          const [fi, en, sv] = names;
          definitions.push({ id, domain: 'livability', labels: { fi, en, sv }, description: { fi: description, en: description, sv: description }, unit: metadata?.unit ?? '%', direction: 'neutral', default_weight: 0, p05: id === 'noise_point_band_lower_db' ? 55 : 0, p95: id === 'noise_point_band_lower_db' ? 75 : 100, source: { name: id.startsWith('noise') ? 'SYKE EU Environmental Noise Maps 2022 (modelled Lden)' : 'SYKE CORINE Land Cover 2024 (25 ha)', url: 'https://www.syke.fi/en/environmental-data/downloadable-spatial-datasets', license: 'CC BY 4.0' }, vintage: id.startsWith('noise') ? '2022' : '2024', resolution: `h3_r${res}`, measurement_type: id.startsWith('noise') ? 'estimated' : 'derived', coverage_pct: sourceFeatures.filter(f => f.raw[id] != null).length / sourceFeatures.length * 100, years_available: [id.startsWith('noise') ? 2022 : 2024] });
        }
      }
      // Keep intended, unimplemented dimensions visible; do not turn partial proxies into a composite.
      if (transitRows) definitions.push(...transit.definitions(`h3_r${res}`, transitRows));
      for (const supplement of citySupplements) definitions.push(...supplement.definitions(`h3_r${res}`, supplement.groups.get(`${city.slug}:h3_r${res}`)));
      const metrics = [...definitions, ...original.metrics.map(m => ({ ...m, default_weight: 0 }))];
      const features = sourceFeatures.map(feature => {
        const key = bucket(feature.id); (partitions[key] ??= []).push([feature.id, feature.context, feature.evidence]);
        return { id: feature.id, domain: 'livability', municipality_code: city.kunta, names: Object.fromEntries(Object.entries(city.names).map(([locale, name]) => [locale, `${name} · ${feature.id.split(':').at(-1)}`])), geometry: feature.geometry, tier: city.tier, spatial_resolution: `h3_r${res}`, metrics: Object.fromEntries(metrics.map(m => [m.id, feature.raw[m.id] ?? null])) };
      });
      // Adapter staging is local build input, never fetched by visitors.
      const coreLimitations = manifest.limitations.map(text => transitRows && /other operators are unavailable/i.test(text) ? `Original Föli/core fields only: ${text} Separately named HSL observations are supplied for this city with their own service date and coverage.` : text);
      const generatedDate = citySupplements.map(item=>item.manifest.service_date).filter(Boolean).sort().at(-1);
      const supplementLimitations = citySupplements.flatMap(item=>item.manifest.limitations ?? item.manifest.publication_limits ?? []);
      const url = `${city.slug}_r${res}.json`, bytes = encode({ schema_version: 1, publication_state: 'development', generated_at: generatedDate ? `${generatedDate}T00:00:00Z` : transitRows ? `${transit.manifest.service_date}T00:00:00Z` : '2026-11-20T00:00:00Z', metrics, features, limitations: [...coreLimitations, ...(environment?.limitations ?? []), ...(environment ? [`Environmental source geometry quality: ${JSON.stringify(environment.source_quality)}`] : []), `Calibration footprint: ${footprint.join(', ')}. Bounds use 2nd–98th percentiles per native resolution. No composite score is available.`, ...(transitRows ? [`HSL schedule observations use ${transit.manifest.service_date} (${transit.manifest.service_weekday}), differ from the earlier Föli service date, and remain uncalibrated context with zero scoring weight. HSL colours use observed min/max only.`, ...(transit.manifest.limitations ?? [])] : []), ...supplementLimitations], attribution: [...manifest.attribution, ...(environment?.attribution ?? []), ...(transitRows ? transit.attribution : []), ...citySupplements.flatMap(item=>item.attribution)] });
      await writeFile(join(root, url), bytes); artifacts.push({ url, sha256: hash(bytes), bytes: bytes.length, spatial_resolution: `h3_r${res}`, municipality_codes: [city.kunta] });
    }
    for (const [key, rows] of Object.entries(partitions)) {
      const url = `${city.slug}-evidence-${key}.json`, bytes = encode({ schema_version: 1, rows });
      if (bytes.length > 5_000_000) throw new Error('Core evidence partition exceeds budget');
      await writeFile(join(root, url), bytes); evidence[key] = { url, sha256: hash(bytes), bytes: bytes.length };
    }
    await writeFile(join(root, `${city.slug}_meta.json`), encode({ artifacts, evidence_index: evidence, source_contract: manifest.contract, source_manifest_sha256: hash(raw), source_release: manifest.release_id, calibration: manifest.calibration, ...(transit?.groups.has(`${city.slug}:h3_r8`) ? { transit_manifest_sha256: transit.sha256, transit_service_date: transit.manifest.service_date } : {}), ...(supplements.length ? { supplements:supplements.map(item=>({contract:item.manifest.contract,sha256:item.sha256})) } : {}) }));
  }
  return root;
}
if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) console.log(await adaptCore(process.argv[2]));
