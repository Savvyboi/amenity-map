import { readFile,writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { loadDataset,loadMunicipality,loadDetailBlock } from '../src/data.ts';
const configuredOrigin=process.argv.find(arg=>arg.startsWith('--origin='))?.slice('--origin='.length);
const http=process.argv.includes('--http')||configuredOrigin!==undefined;
const origin=configuredOrigin??(http?'http://127.0.0.1:5173':'https://atlas.test');
const publicRoot=new URL('../public/',import.meta.url);
const fetcher=http?fetch:async input=>{
  try{
    const path=fileURLToPath(new URL(`.${new URL(String(input)).pathname}`,publicRoot));
    return new Response(new Uint8Array(await readFile(path)));
  }
  catch{return new Response('',{status:404});}
};
const signal=new AbortController().signal;
const first=await loadDataset(origin+'/data/regions/current.json',signal,fetcher,'091');
const catalog=first.catalog;
if(!catalog||catalog.municipalities.length!==100)throw new Error('Missing frozen cohort catalogue');
const results=[];const started=performance.now();
for(const municipality of catalog.municipalities){
  const data=await loadMunicipality(catalog,municipality.code,signal,fetcher);
  const cells=data.cells.features.filter(f=>f.properties.municipality_code===municipality.code);
  if(!cells.length)throw new Error('Empty municipal heatmap: '+municipality.code);
  const cell=cells.find(f=>f.properties.quality==='provisional')??cells[0];
  await loadDetailBlock(data,cell.properties.cell_id,signal,fetcher);
  if(!data.details[cell.properties.cell_id])throw new Error('Selected-cell evidence unavailable');
  results.push({code:municipality.code,fragments:cells.length,release_id:data.manifest.release_id,detail_cell:cell.properties.cell_id});
  if(results.length%10===0)console.log(`Validated ${results.length}/100 municipal loads and selected-cell blocks`);
}
const report={catalog_release:catalog.manifest.release_id,municipalities:results.length,mode:http?'live local HTTP':'filesystem fetch adapter',
  state:'passed',wall_time_s:Math.round((performance.now()-started)/10)/100,browser_render_and_accessibility:'pending',results};
await writeFile('artifacts/regional-loader-check.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({...report,results:undefined},null,2));
