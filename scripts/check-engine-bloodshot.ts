import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import path from 'node:path';
import fs from 'node:fs/promises';
import os from 'node:os';
import {presetsPack,presetDigest,templateDigest} from '../providers/bloodshot-packs';
import {verifiedTree} from '../providers/engine-packs';
import {hashFile} from '../providers/engine-files';
import {workerEnv} from '../providers/engine-worker';
const root=path.resolve('build/ProductionEngines',presetsPack.folder),exe=path.join(root,'previs');
await verifiedTree(root,presetsPack);
assert.equal(await hashFile('engines/bloodshot/previs.blood'),templateDigest);
assert.equal(await hashFile(exe),presetDigest);
const dir=await fs.mkdtemp(path.join(os.tmpdir(),'mk-bloodshot-smoke-'));
const exec=promisify(execFile);
const run=async(...args:string[])=>exec(exe,args,{cwd:dir,env:{...workerEnv(dir),BLOODSHOT_SPP:'2',BLOODSHOT_GPU_INFO:'1'},timeout:90000});
try{
  for(const scene of ['0','1']){
    const set=['--set','scene='+scene];
    const summary=JSON.parse((await run('--lint','--json',...set)).stdout);
    assert.ok(summary.clean&&summary.frames===48);
    const start=performance.now();
    const output=path.join(dir,'study-'+scene+'.png');
    const result=await run('--still',output,'--at','f24','--size','960x540','--scale','1',...set,'--json');
    assert.ok((await fs.stat(output)).size>4096);
    console.log('Verified',scene,Math.round(performance.now()-start)+' ms',result.stdout.slice(0,140),result.stderr.slice(-240));
    const preview=path.resolve('build/ProductionEngines/inspections');
    await fs.mkdir(preview,{recursive:true});
    await fs.copyFile(output,path.join(preview,path.basename(output)));
  }
}finally{await fs.rm(dir,{recursive:true,force:true,maxRetries:3});}

import {randomUUID} from 'node:crypto';
import {fixture} from './engine-fixture';
import {defaultPreset,sceneProfiles,type SceneProfile} from '../src/models/productionScene';
import {validateSceneSources} from '../providers/scene-sources';
import {studyAdapter,installStudies} from '../providers/bloodshot-render';
import {bloodshotReadiness} from '../providers/production-bloodshot';
import {runProductionTool} from '../providers/production-tool-registry';
const f=await fixture();
const {d,app,read,json,request,wait,provision,scratch}=f;
const route='scene-render',jobs=route+'/jobs',reviewed='scene-proposal',jobId=randomUUID();
try{
  const lib=await read();
  assert.equal((await bloodshotReadiness({...d,runtimeBinary:'/no/such/fixture'})).available,false);
  await provision(studyAdapter);
  await provision(studyAdapter,'enable');
  const status=await bloodshotReadiness(d);
  assert.ok(status.available&&status.studies);
  const spec=defaultPreset('runabout');
  const review=runProductionTool({projectId:'p',library:lib,capabilities:[{kind:'3d',state:'review-only',studies:true,reason:status.reason}]},
    {tool:'media.propose',args:{mediaKind:'3d',prompt:'Bloodshot Runabout',scenePlan:spec}});
  if(review.kind!=='proposal')throw Error('Missing proposal');
  const receipt={jobId,proposal:review.proposal};
  let approved=true;
  installStudies(d,f.register,async(id,job,value)=>approved&&id==='p'&&job===jobId&&JSON.stringify(value)===JSON.stringify(receipt.proposal));
  const {stamp}=await json(route+'/status');assert.ok(stamp);
  const body=(intent:any,revision=lib.revision)=>({projectId:'p',revision,stamp,intent});
  const intent={spec,profile:'still',frame:24,source:null,confirmed:true};
  for(const bad of [{...intent,confirmed:false},{...intent,profile:'path'},{...intent,frame:-1},{...intent,output:'/tmp/no'},
    {...intent,spec:{...spec,red:0}},{...intent,spec:{...spec,color:'http://remote.invalid'}},
    {...intent,spec:{...spec,fov:91}},{...intent,spec:{...spec,turn:'--render'}},{...intent,spec:{...spec,code:'bad'}}])
    assert.equal((await request(jobs,body(bad))).status,422);
  assert.equal((await request(reviewed+'/jobs',body({...intent,receipt:{...receipt,jobId:randomUUID()}}))).status,409);
  assert.equal((await request(reviewed+'/jobs',body({...intent,receipt,spec:defaultPreset('room')}))).status,409);
  assert.deepEqual(await read(),lib);assert.deepEqual(await fs.readdir(scratch),[]);
  const start=await json(jobs,body({...intent,profile:'final',frame:0}));
  assert.equal((await request(jobs,body(intent))).status,409);
  await new Promise(r=>setTimeout(r,850));
  await json(jobs+'/'+start.id,{},'DELETE');
  assert.deepEqual(await fs.readdir(scratch),[]);
  const first=await wait(reviewed,await json(reviewed+'/jobs',body({...intent,receipt})));
  assert.deepEqual(await read(),lib);
  approved=false;
  assert.equal((await request(reviewed+'/jobs/'+first.id+'/save',{revision:1})).status,409);
  assert.deepEqual(await read(),lib);
  approved=true;
  const initial=await json(reviewed+'/jobs/'+first.id+'/save',{revision:1});
  assert.equal(initial.library.sceneSources.length,1);
  assert.equal(initial.library.sceneSources[0].origin.jobId,jobId);
  assert.equal(initial.asset.sceneRender.binaryDigest,presetDigest);
  assert.equal(initial.library.sceneSources[0].engine,presetsPack.version);
  const older=structuredClone(initial.library);
  older.sceneSources[0].engine='0.1.2-stale';
  assert.throws(()=>validateSceneSources(older));
  delete older.sceneSources[0].engine;
  validateSceneSources(older);
  for(const change of [{spec:defaultPreset('room')},{upgradeFrom:'0.1.2-stale'}]){
    const invalid={...intent,source:initial.asset.sceneRender.source,...change};
    assert.equal((await request(jobs,body(invalid,initial.library.revision))).status,409);
  }
  assert.deepEqual(initial.library.studio,lib.studio);
  const pixels=async(a:any)=>Buffer.from((await exec('/opt/homebrew/bin/ffmpeg',['-v','error','-i',d.resolveFile(a.url,'p'),
    '-vf','scale=96:54','-f','rawvideo','-frames:v','1','-pix_fmt','rgb24','pipe:1'],{encoding:'buffer'})).stdout);
  const original=await pixels(initial.asset);
  let source=initial.asset.sceneRender.source;
  const changed={...spec,turn:47,height:2.45,x:-.46,width:.91,color:'#2581C5',key:2.4};
  for(const [i,profile] of (['still','still','previs','quality','final'] as SceneProfile[]).entries()){
    const current=await read();
    const selected=i===0?changed:defaultPreset('room');
    if(i===1)source=null;
    const b=body({...intent,source,spec:selected,profile,frame:profile==='still'?24:0},current.revision);
    const next=await wait(route,await json(jobs,b),1250000);
    const output=await json(jobs+'/'+next.id+'/save',{revision:current.revision});
    const {asset,library}=output;validateSceneSources(library);
    assert.deepEqual(library.studio,lib.studio);
    assert.equal(asset.sceneRender.binaryDigest,presetDigest);
    assert.equal(asset.metadata.height,sceneProfiles[profile].height);
    assert.equal(asset.sceneRender.frames,profile==='still'?1:48);
    source=asset.sceneRender.source;
    if(i===0){assert.equal(source.revision,2);assert.equal(source.id,initial.asset.sceneRender.source.id);}
    if(i>0){assert.equal(source.revision,1);assert.equal(library.sceneSources.length,3);}
    const other=await pixels(asset);
    const delta=original.reduce((v,n,i)=>v+Math.abs(n-other[i]),0)/original.length;
    assert.ok(delta>15);
    console.log(selected.preset,profile,next.elapsed+'ms',asset.metadata.bytes+' bytes',delta.toFixed(2)+' mean channel change');
    assert.equal((await request(jobs,b)).status,409);
  }
  const saved=await read();
  const last=await json(jobs,body({...intent,profile:'previs',frame:0},saved.revision));
  await app.locals.stopProductionEngines();
  assert.deepEqual(await fs.readdir(scratch),[]);
  assert.deepEqual(await read(),saved);
  await provision(studyAdapter,'disable');
  assert.equal((await bloodshotReadiness(d)).available,false);
  assert.ok(last.id);
  console.log('PASS B1 parameterized studies, receipts, real Metal, profile and source validation, cancellation and shutdown');
  await f.report('bloodshot');
}finally{await f.close();}
