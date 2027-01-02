import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import express from 'express';
import {installMotionSources,validateMotionSources} from '../providers/motion-sources';
import {emptyStudio,type ProductionLibrary} from '../src/models/assets';
import {briefSection} from '../src/models/motionBrief';
import {motionFormat,savedMotionAssets} from '../src/models/motionDocument';
import {engineManifest} from '../src/models/productionEngines';
import {authorRows} from '../src/models/motionComposition';
import {validCues} from '../src/models/motion';
import {changePosition,layerAt,withTiming} from '../src/models/motionKeys';
import {SUPPORTED_FPS} from '../src/models/timebase';

for(const fps of SUPPORTED_FPS){
  const brief='Create a blue title for “After rain” with “Old town” then “Dawn”';
  for(const frames of [4,73,Math.round(fps*12)]){
    const row=briefSection(brief,fps,'16:9',frames);
    assert.deepEqual(row.cues.map(c=>c.text),['After rain','Old town','Dawn']);
    assert.deepEqual(await authorRows([row],fps),[row]);
  }
}
const studio=emptyStudio();
let lib:ProductionLibrary={schemaVersion:1,revision:1,studio,assets:[
  {id:'photo',url:'/projects/p/library/a.png',name:'A',kind:'image',tags:[],role:'other',createdAt:'',source:'imported',metadata:{}},
  {id:'foreign',url:'/projects/q/library/b.png',name:'B',kind:'image',tags:[],role:'other',createdAt:'',source:'imported',metadata:{}}
]};
const row=briefSection('เชียงใหม่ | แม่น้ำปิง',24,'16:9',48);
row.picture={kind:'media',assetId:'photo',inFrame:0};
const c=row.cues[0];
row.cues[0]={...c,...changePosition(c,12,{x:41,alpha:60})};
assert.deepEqual(layerAt(row.cues[0],12),{x:41,y:row.cues[0].keys[0].y,alpha:60});
assert.equal(withTiming(row.cues[0],{duration:24}).keys[0].frame,6);
assert.throws(()=>withTiming(row.cues[0],{duration:2}));
for(const keys of [[],[{...row.cues[0].keys[0],frame:0}],Array(2).fill(row.cues[0].keys[0]),[{...row.cues[0].keys[0],alpha:101}]]){
  assert.ok(!validCues([{...row.cues[0],keys}],48));
}
const document={version:1,...motionFormat(studio.sequence),name:'Northern light',rows:[row]};
const root=await mkdtemp(join(tmpdir(),'mk-motion-doc-'));
await writeFile(join(root,'project.json'),JSON.stringify({id:'p'}));
const app=express();app.use(express.json());
let chain=Promise.resolve();
installMotionSources(app,{read:async()=>structuredClone(lib),write:async(_,x)=>{lib=x;},projectDir:()=>root,
  lock:async(_,task)=>{const p=chain.then(task);chain=p.then(()=>{},()=>{});return p;},projectId:id=>id==='p'?'p':null,
  verifyProposal:async()=>false});
const server=app.listen(0,'127.0.0.1');
try{
  await once(server,'listening');
  const url='http://127.0.0.1:'+(server.address() as any).port+'/api/projects/p/production/motion-sources';
  const body={revision:1,projectId:'p',sequenceId:'main',source:null,document};
  const put=async(b:unknown,headers={})=>fetch(url,{method:'PUT',headers:{'content-type':'application/json','x-mediakie-workshop':'1',...headers},body:JSON.stringify(b)});
  assert.equal((await put(body,{origin:'https://wrong.invalid'})).status,403);
  assert.equal((await put(body,{'x-mediakie-workshop':'0'})).status,403);
  for(const mod of [{projectId:'q'},{sequenceId:'stale'},{revision:0},{script:'x'},{receipt:{jobId:'fake',proposal:{}}},
    {document:{...document,html:'x'}},{document:{...document,rows:[{...row,picture:{...row.picture,assetId:'foreign'}}]}},
    {document:{...document,rows:[{...row,title:'<script>wrong</script>'}]}},{document:{...document,rows:[{...row,cues:[{...c,x:101}]}]}}]){
    assert.ok([409,422].includes((await put({...body,...mod})).status));
  }
  assert.equal(lib.revision,1);
  const race=await Promise.all([put(body),put(body)]);
  assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);
  const v1=structuredClone(lib.motionSources[0]);
  const request={...body,revision:2,source:{id:v1.id,revision:1},document:{...document,name:'Revised'}};
  assert.equal((await put(request)).status,200);
  assert.equal((await put({...request,revision:3})).status,409);
  assert.deepEqual(lib.motionSources[0],v1);assert.deepEqual(lib.studio,studio);
  assert.deepEqual([...savedMotionAssets(lib)],['photo']);
  assert.equal(lib.motionSources[1].revision,2);
  const tampered=structuredClone(lib);tampered.motionSources[0].document.name='Rewritten';
  assert.throws(()=>validateMotionSources(tampered));
  assert.throws(()=>validateMotionSources({...lib,motionSources:null}));
  const old=lib.motionSources[1];
  old.sdk='0.10.81';
  validateMotionSources(lib);
  const migration={...request,revision:3,source:{id:v1.id,revision:2}};
  const original=structuredClone(lib);
  assert.equal((await put(migration)).status,409);
  assert.equal((await put({...migration,upgradeFrom:'0.10.80'})).status,409);
  assert.deepEqual(lib,original);
  assert.equal((await put({...migration,upgradeFrom:old.sdk})).status,200);
  assert.equal(lib.revision,4);
  assert.equal(lib.motionSources[2].sdk,engineManifest.motion.sdk);
  assert.deepEqual(lib.motionSources[2].document,old.document);
  assert.deepEqual(lib.motionSources.slice(0,2),original.motionSources);
  assert.deepEqual(lib.studio,original.studio);
  console.log('PASS explicit SDK migration from a simulated earlier source, all earlier revisions retained');
  console.log('PASS SDK across 8 frame rates, keyframes, source revisions, concurrent saves, stale, unverified and cross-project inputs, write isolation.');
}finally{server.closeAllConnections();server.close();await rm(root,{recursive:true,force:true});}
