// Quantify corrected regional output against the pinned pre-fix catalogue.
import { readFile, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { createHash } from 'node:crypto';
const read = async path => JSON.parse(await readFile(path, 'utf8'));
const root = resolve('public/data/regions');
const before = await read('artifacts/review-2026-11-19/before-fix-catalog.json');
const pointer = await read(resolve(root, 'current.json'));
const currentPath = resolve(root, pointer.manifest_url);
const current = await read(currentPath);
if (current.release_id === before.manifest.release_id) throw new Error('Corrected catalogue has not been published');
async function artifact(base, descriptor) {
  const bytes = await readFile(resolve(base, descriptor.url));
  if (bytes.length !== descriptor.bytes || createHash('sha256').update(bytes).digest('hex') !== descriptor.sha256) throw new Error('Comparison input failed integrity');
  return JSON.parse(bytes.toString('utf8'));
}
async function cells(catalogPath, entry) {
  const manifest = await artifact(dirname(catalogPath), entry.manifest);
  const base = dirname(resolve(dirname(catalogPath), entry.manifest.url));
  const features = (await artifact(base, manifest.artifacts.cells)).features;
  for (const shard of manifest.collection_shards?.cells ?? []) features.push(...(await artifact(base, manifest.artifacts[shard])).features);
  return new Map(features.map(f => [f.properties.cell_id, f.properties]));
}
const rows = [];
for (const entry of current.regions) {
  const previousEntry = before.manifest.regions.find(r => JSON.stringify([...r.municipality_codes].sort()) === JSON.stringify([...entry.municipality_codes].sort()));
  if (!previousEntry) throw new Error('Review baseline does not have the same regional scope');
  const previous = await cells(resolve(root, before.pointer.manifest_url), previousEntry);
  const next = await cells(currentPath, entry);
  for (const code of entry.municipality_codes) {
    const oldCells = [...previous.values()].filter(c => c.municipality_code === code);
    const newCells = [...next.values()].filter(c => c.municipality_code === code);
    let matched = 0, changed = 0, withheldChanges = 0, candidateChanges = 0, maxDelta = 0;
    for (const cell of newCells) {
      const old = previous.get(cell.cell_id);
      if (!old) continue;
      matched++;
      if (cell.quality !== old.quality) withheldChanges++;
      if (cell.oasis_candidate !== old.oasis_candidate) candidateChanges++;
      if (cell.score !== null && old.score !== null) {
        const delta = Math.abs(cell.score - old.score);
        if (delta > .0001) changed++;
        maxDelta = Math.max(maxDelta, delta);
      }
    }
    rows.push({code,old_fragments:oldCells.length,new_fragments:newCells.length,matched,
      added:newCells.length-matched,removed:oldCells.length-matched,changed_numeric_scores:changed,
      quality_changes:withheldChanges,candidate_changes:candidateChanges,max_score_delta:Math.round(maxDelta*1e4)/1e4});
  }
}
const sum = key => rows.reduce((n,r)=>n+r[key],0);
const result = {state:'passed',before_catalog:before.manifest.release_id,after_catalog:current.release_id,
  municipalities:rows.length,old_fragments:sum('old_fragments'),new_fragments:sum('new_fragments'),
  matched_fragments:sum('matched'),added_fragments:sum('added'),removed_fragments:sum('removed'),
  changed_numeric_scores:sum('changed_numeric_scores'),quality_changes:sum('quality_changes'),candidate_changes:sum('candidate_changes'),
  max_score_delta:Math.max(...rows.map(r=>r.max_score_delta)),rows,
  scope:'Numerical impact of the corrected recipe against the retained pre-fix catalogue; not an independent field audit'};
await writeFile('artifacts/review-2026-11-19/fix-release-comparison.json',JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify({...result,rows:undefined},null,2));
