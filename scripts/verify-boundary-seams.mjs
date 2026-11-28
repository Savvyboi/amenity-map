import { readFile,writeFile } from 'node:fs/promises';
import { resolve,dirname } from 'node:path';
import { createHash } from 'node:crypto';
const read=async path=>JSON.parse(await readFile(path,'utf8'));
const root=resolve('public/data/regions');
const pointer=await read(resolve(root,'current.json'));
const path=resolve(root,pointer.manifest_url);
const catalog=await read(path);
const seen=new Map(), failures=[];
let comparisons=0,regions=0,maxDelta=0;
for(const entry of catalog.regions){
  const manifestPath=resolve(dirname(path),entry.manifest.url);
  const manifest=await read(manifestPath);
  const artifact=async key=>{
    const descriptor=manifest.artifacts[key];
    const raw=await readFile(resolve(dirname(manifestPath),descriptor.url));
    if(createHash('sha256').update(raw).digest('hex')!==descriptor.sha256)throw new Error('Seam verification checksum failed');
    return JSON.parse(raw.toString('utf8'));
  };
  const quality=await artifact('quality_report');
  // The preserved original pilot predates shared full-grid regional sampling.
  if(quality.destination_and_library_halo_m!==3600)continue;
  regions++;
  const cells=(await artifact('cells')).features;
  for(const key of manifest.collection_shards?.cells??[])cells.push(...(await artifact(key)).features);
  for(const feature of cells){
    const cell=feature.properties;
    if(cell.quality!=='provisional')continue;
    const grid=cell.cell_id.split(':').slice(0,4).join(':');
    const previous=seen.get(grid);
    if(previous){
      comparisons++;
      const delta=Math.max(Math.abs(previous.score-cell.score),...Object.keys(cell.category_scores).map(g=>100*Math.abs(previous.category_scores[g]-cell.category_scores[g])));
      maxDelta=Math.max(maxDelta,delta);
      if(delta>.0002)failures.push({grid,codes:[previous.municipality_code,cell.municipality_code],scores:[previous.score,cell.score],max_score_delta:delta});
    }else seen.set(grid,cell);
  }
}
const result={catalog_release:catalog.release_id,regional_releases:regions,shared_cell_comparisons:comparisons,max_score_delta:maxDelta,failures,
  state:failures.length?'failed':'passed',scope:'Same-source shared grid-cell score consistency across regional municipality borders; independent field audits remain pending.'};
await writeFile('artifacts/boundary-seam-verification.json',JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify({...result,failures:failures.slice(0,10)},null,2));
process.exitCode=failures.length?1:0;
