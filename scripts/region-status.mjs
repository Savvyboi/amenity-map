import { readFile, readdir, stat } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
const read = async p=>JSON.parse(await readFile(p,'utf8'));
const root=resolve('public/data/regions');
const pointer=await read(resolve(root,'current.json'));
const path=resolve(root,pointer.manifest_url);
const manifest=await read(path);
const municipalities=await read(resolve(dirname(path),manifest.municipalities.url));
const covered=new Set(manifest.regions.flatMap(r=>r.municipality_codes));
const records=[];
const checkpoints=await Promise.all((await readdir('data/intermediate/regions')).filter(n=>n.endsWith('.json')).map(async name=>({name,mtime:(await stat(resolve('data/intermediate/regions',name))).mtimeMs})));
checkpoints.sort((a,b)=>b.mtime-a.mtime);
const state=checkpoints[0]?await read(resolve('data/intermediate/regions',checkpoints[0].name)):null;
for(const [code,value]of Object.entries(state?.municipalities??{}))if(['building','failed'].includes(value.state))records.push({code,name:municipalities.find(m=>m.code===code)?.names.fi,...value});
console.log(JSON.stringify({catalog_release:manifest.release_id,completed:covered.size,selected:100,remaining:100-covered.size,
  current_recipe:state?.recipe_sha256,current_recipe_completed:Object.values(state?.municipalities??{}).filter(r=>r.state==='complete').length,pending:records},null,2));
