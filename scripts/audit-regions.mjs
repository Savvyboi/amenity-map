import { readFile, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { createHash } from 'node:crypto';

const root = resolve('public/data/regions');
const pointer = JSON.parse(await readFile(resolve(root, 'current.json'), 'utf8'));
const catalogPath = resolve(root, pointer.manifest_url);
const catalog = JSON.parse(await readFile(catalogPath, 'utf8'));
async function artifact(base, descriptor, binary = false) {
  const content = await readFile(resolve(base, descriptor.url));
  if (content.length !== descriptor.bytes || content.length > 5_000_000 || createHash('sha256').update(content).digest('hex') !== descriptor.sha256) throw new Error(`Artifact integrity failure: ${descriptor.url}`);
  return binary ? null : JSON.parse(content.toString('utf8'));
}
const municipalities = await artifact(dirname(catalogPath), catalog.municipalities);
if (municipalities.length !== 100 || new Set(municipalities.map(m => m.code)).size !== 100) throw new Error('Cohort identity failure');
const rows = [], covered = new Set();
for (const region of catalog.regions) {
  const manifest = await artifact(dirname(catalogPath), region.manifest);
  const base = dirname(resolve(dirname(catalogPath), region.manifest.url));
  const values = {};
  for (const [key, desc] of Object.entries(manifest.artifacts)) {
    if (key.startsWith('detail_block_')) continue;
    values[key] = await artifact(base, desc, key.startsWith('surface_'));
  }
  for (const [key, shards] of Object.entries(manifest.collection_shards ?? {})) {
    if (key === 'places') values.places.push(...shards.flatMap(s => values[s]));
    else for (const shard of shards) values[key].features.push(...values[shard].features);
  }
  for (const code of region.municipality_codes) {
    if (covered.has(code) || !municipalities.some(m => m.code === code)) throw new Error('Regional scope overlap or unknown code');
    covered.add(code);
  }
  for (const item of values.municipalities) {
    const expected = municipalities.find(m => m.code === item.code);
    if (!expected || ['population','rank','population_reference_date','boundary_reference_date'].some(key => expected[key] !== item[key])) throw new Error('Regional cohort drift');
  }
  const cells = new Map(values.cells.features.map(f => [f.properties.cell_id, f.properties]));
  if (cells.size !== values.cells.features.length) throw new Error('Duplicate cell fragment');
  let limited = 0;
  for (const cell of cells.values()) {
    if (!region.municipality_codes.includes(cell.municipality_code) || cell.oasis_eligible) throw new Error('Scope or accepted-oasis claim failure');
    if (cell.quality === 'limited') {
      limited++;
      if (cell.score !== null || Object.keys(cell.category_scores).length || cell.oasis_candidate) throw new Error('Limited evidence leaked a score');
    } else if (cell.quality !== 'provisional' || !Number.isFinite(cell.score) || cell.score < 0 || cell.score > 100) throw new Error('Invalid provisional score');
  }
  const places = new Map(values.places.map(p => [p.id, p]));
  if (values.places.some(p=>['kirjastot:86363','kirjastot:86368'].includes(p.id))) throw new Error('Academic library leaked into general community coverage');
  const seenDetails = new Set();
  let crossMunicipalEvidence = 0, categoryEvidence = 0;
  for (const block of new Set(Object.values(values.detail_index))) {
    const details = await artifact(base, manifest.artifacts[block]);
    for (const [id, detail] of Object.entries(details)) {
      const cell = cells.get(id);
      if (!cell || values.detail_index[id] !== block || detail.score !== cell.score || detail.quality !== cell.quality || seenDetails.has(id)) throw new Error('Mismatched detail block');
      seenDetails.add(id);
      if (detail.population.residents !== null || detail.population.source_resolution_m !== 1000) throw new Error('Unsupported population precision');
      if (cell.quality === 'limited' && (Object.keys(detail.categories).length || detail.sampling)) throw new Error('Withheld border cell exposed incomplete score evidence');
      for (const [group, result] of Object.entries(detail.categories)) {
        if (result.score !== cell.category_scores[group] || result.count_is_lower_bound !== true) throw new Error('Category evidence mismatch');
        for (const evidence of result.places) {
          const place = places.get(evidence.place_id);
          if (!place || !place.categories.includes(group) || evidence.time_s > 1800 || evidence.time_s < 0) throw new Error('Unknown, ineligible or over-cutoff evidence');
          categoryEvidence++;
          if (place.municipality_code !== cell.municipality_code) crossMunicipalEvidence++;
        }
      }
    }
  }
  if (seenDetails.size !== cells.size) throw new Error('Incomplete detail coverage');
  for (const feature of values.oases.features) if (!cells.get(feature.properties.cell_id)?.oasis_candidate) throw new Error('Marker is not an actual candidate anchor');
  const quality = values.quality_report;
  if (quality.cell_fragment_count !== cells.size || quality.public_release_approved !== false || (quality.withheld_border_cells ?? 0) !== limited) throw new Error('Quality report differs from artifacts');
  for (const code of region.municipality_codes) {
    const subset = [...cells.values()].filter(c => c.municipality_code === code);
    rows.push({code,name:municipalities.find(m=>m.code===code).names.fi,fragments:subset.length,withheld:subset.filter(c=>c.quality==='limited').length,
      build_wall_time_s:quality.wall_time_s,region_nodes:quality.node_count,category_evidence:categoryEvidence,cross_municipal_evidence:crossMunicipalEvidence,
      total_artifact_bytes:Object.values(manifest.artifacts).reduce((sum,a)=>sum+a.bytes,0),
      initial_region_artifact_bytes:['municipalities','places','cells','details','context','detail_index','oases','surface_access',...Object.values(manifest.collection_shards??{}).flat()].reduce((sum,key)=>sum+(manifest.artifacts[key]?.bytes??0),0),
      max_artifact_bytes:Math.max(...Object.values(manifest.artifacts).map(a=>a.bytes)),
      process_peak_working_set_bytes:quality.resources?.peak_working_set_bytes ?? null,release:manifest.release_id});
  }
}
rows.sort((a,b)=>municipalities.find(m=>m.code===a.code).rank - municipalities.find(m=>m.code===b.code).rank);
const report = {catalog_release:catalog.release_id,covered_municipalities:covered.size,selected_municipalities:100,
  display_fragments:rows.reduce((n,r)=>n+r.fragments,0),withheld_fragments:rows.reduce((n,r)=>n+r.withheld,0),
  artifact_integrity:'passed',internal_consistency:'passed',independent_source_audit:'pending',independent_route_audit:'pending',
  national_ready:false,kotihiiri_integration:'not_performed',municipalities:rows};
await writeFile('artifacts/regional-audit.json',JSON.stringify(report,null,2)+'\n');
const lines = ['# Frozen-cohort coverage', '', `Catalogue: \`${catalog.release_id}\`. **${covered.size}/100** selected municipalities have provisional walking builds. Population reference 2025-12-31; statistical boundary reference 2026-01-01.`, '',
  `Internal artifact and evidence checks pass for ${report.display_fragments.toLocaleString('en')} display fragments, including ${report.withheld_fragments.toLocaleString('en')} withheld fragments. Independent source/route audits remain pending. National/public readiness and actual Kotihiiri integration are not established.`, '',
  'Timings and graph counts are per regional release; the new PBF Turku–Raisio region is shared by its two municipalities. Memory is the cumulative peak of its build process, not an isolated per-municipality measurement. Source acquisition and extraction add time beyond the listed analysis build.', '',
  '| Rank | Code | Municipality | Coverage | Fragments | Withheld | Build seconds |', '|---:|---|---|---|---:|---:|---:|'];
for (const m of municipalities) {
  const row=rows.find(r=>r.code===m.code);
  lines.push(`| ${m.rank} | ${m.code} | ${m.names.fi} | ${row?'provisional':'not mapped'} | ${row?.fragments??'—'} | ${row?.withheld??'—'} | ${row?.build_wall_time_s??'—'} |`);
}
await writeFile('docs/COVERAGE.md',lines.join('\n')+'\n');
console.log(`Audited ${covered.size}/100 municipalities, ${report.display_fragments} fragments, ${report.withheld_fragments} withheld; ${report.catalog_release}`);
