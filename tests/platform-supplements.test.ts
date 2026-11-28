import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { platformMetricSchema } from '../src/platform/contracts.ts';
const { joinSupplementRows, loadDataSupplement, supplementReference, sameSupplementObservations } = await import('../pipeline/platform_tiles/' + 'adapt-supplements.mjs');
const fields = ['scheduled_transit_walk_min','scheduled_morning_departures_h','scheduled_evening_departures_h'];
const contract = 'scheduled-transit-supplement-v2';
const raw = { scheduled_transit_walk_min:null,scheduled_morning_departures_h:0,scheduled_evening_departures_h:0 };
const evidence = {operator:'nysse',network_origin_node:123,distance_status:'no_connected_boardable_stop_within_15_min',morning_status:'observed_schedule',evening_status:'observed_schedule'};
const row = {id:'837:8808992c83fffff',municipality_code:'837',spatial_resolution:'h3_r8',raw,evidence};
const feature = {...row,raw:{old:null},evidence:{network_origin_node:123,transit:{operator:'hsl'}}};
const supplement = {manifest:{contract,metric_definitions:fields.map(id=>({id})),service_date:'2026-11-24'},fields};

test('a signed zero survives JSON transport as the same observation without numeric tolerances',()=>{
  const source={ndvi:-0,coverage:100,missing:null};
  assert.equal(sameSupplementObservations(JSON.parse(JSON.stringify(source)),source),true);
  assert.equal(sameSupplementObservations({...source,ndvi:1e-12},source),false);
  assert.equal(sameSupplementObservations({ndvi:0,coverage:100},source),false);
  assert.equal(sameSupplementObservations({...source,missing:0},source),false);
});

test('accepted increments preserve real zero/null, original evidence and immutable core',()=>{
  const [result] = joinSupplementRows([feature],[row],supplement);
  assert.equal(result.raw.scheduled_morning_departures_h,0);
  assert.equal(result.raw.scheduled_transit_walk_min,null);
  assert.equal(result.raw.old,null);
  assert.equal(result.evidence.transit.operator,'hsl');
  assert.equal(result.evidence.supplements[contract].operator,'nysse');
  assert.equal(result.evidence.supplements[contract].service_date,'2026-11-24');
  assert.deepEqual(feature.raw,{old:null});
  assert.equal(Object.hasOwn(feature.evidence,'supplements'),false);
});

test('exact joins reject missing/duplicate IDs, changed origins, field collisions and null status lies',()=>{
  assert.throws(()=>joinSupplementRows([feature],[],supplement),/count/);
  assert.throws(()=>joinSupplementRows([feature],[{...row,id:'049:wrong'}],supplement),/identity/);
  assert.throws(()=>joinSupplementRows([feature],[{...row,evidence:{...evidence,network_origin_node:456}}],supplement),/origin/);
  assert.throws(()=>joinSupplementRows([{...feature,raw:{...raw}}],[row],supplement),/overwrite/);
  assert.throws(()=>joinSupplementRows([feature],[{...row,raw:{...raw,scheduled_morning_departures_h:NaN}}],supplement),/observation/);
  assert.throws(()=>joinSupplementRows([feature],[{...row,evidence:{...evidence,morning_status:'no_origin'}}],supplement),/null status/);
  assert.throws(()=>joinSupplementRows([feature],[{...row,evidence:{...evidence,distance_status:'within_15_min'}}],supplement),/null status/);
});

test('supplement references reject encoded traversal, external URLs and query credentials',()=>{
  const root=resolve('public/data'), base=resolve(root,'enrichment/releases/x/manifest.json');
  assert.equal(supplementReference(base,'rows.json'),resolve(root,'enrichment/releases/x/rows.json'));
  for (const url of ['../../../../secret','https://example.com/x','rows.json?token=secret','%2e%2e/x','rows.json#x']) assert.throws(()=>supplementReference(base,url));
});

test('pinned matched-date supplements expose neutral localized runtime metrics and fail on tampering',async()=>{
  const root=await mkdtemp(join(tmpdir(),'atlas-supplement-'));
  async function save(file:string,value:unknown){const bytes=Buffer.from(JSON.stringify(value));await writeFile(join(root,file),bytes);return {url:file,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};}
  try {
    const core=await save('core.json',{contract:'livability-core-v1',artifacts:[{city:'tampere',spatial_resolution:'h3_r8'},{city:'tampere',spatial_resolution:'h3_r9'}]});
    const artifacts=[];
    for(const res of [8,9]) artifacts.push({...await save(`r${res}.json`,{schema_version:2,contract,features:[{...row,id:`837:8${res}08992c83fffff`,spatial_resolution:`h3_r${res}`}]}),city:'tampere',spatial_resolution:`h3_r${res}`,municipality_codes:['837'],feature_count:1});
    const value={schema_version:2,contract,publication_state:'development',service_date:'2026-11-24',service_weekday:'Tuesday',core_manifest:core,base:{core},artifacts,cities:[],attribution:[{id:'fintraffic',name:'Fintraffic',url:'https://www.fintraffic.fi/',license:'CC BY 4.0'}],metric_definitions:fields.map(id=>({id,labels:{fi:id,en:id,sv:id},description:'Unique scheduled trips',unit:id.endsWith('_min')?'min':'trips/h',measurement_type:'derived',source_id:'fintraffic',source_vintage:'2026-11-24'}))};
    await save('manifest.json',value);
    const loaded=await loadDataSupplement(join(root,'manifest.json'),join(root,'core.json'),{publicRoot:root});
    assert.equal(loaded.groups.size,2);
    for(const def of loaded.definitions('h3_r8',loaded.groups.get('tampere:h3_r8'))){platformMetricSchema.parse(def);assert.equal(def.direction,'neutral');assert.equal(def.default_weight,0);assert.match(def.description.en,/Tuesday/);}
    await writeFile(join(root,'r8.json'),'tampered');
    await assert.rejects(loadDataSupplement(join(root,'manifest.json'),join(root,'core.json'),{publicRoot:root}),/integrity/);
    await save('manifest.json',{...value,service_weekday:'Friday'});
    await assert.rejects(loadDataSupplement(join(root,'manifest.json'),join(root,'core.json'),{publicRoot:root}),/date\/weekday/);
  }finally{assert.ok(root.startsWith(resolve(tmpdir(),'atlas-supplement-')));await rm(root,{recursive:true,force:true});}
});
