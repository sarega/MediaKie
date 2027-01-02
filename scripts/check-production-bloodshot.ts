import assert from 'node:assert/strict';
import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {randomUUID,createHash} from 'node:crypto';
import {once} from 'node:events';
import type {AddressInfo} from 'node:net';
import {installProductionLibrary} from '../providers/production-library';
import {bloodshotReadiness,installProductionBloodshot} from '../providers/production-bloodshot';
import {bloodshotPreset,isBloodshotPresetProposal,prepareBloodshotDraft} from '../src/models/productionBloodshot';
import type {ProductionMediaProposal} from '../src/models/productionTools';

const project='bloodshot-test',jobId=randomUUID();
const proposal:ProductionMediaProposal={
  id:'proposal-'+ 'a'.repeat(64),projectId:project,baseRevision:0,mediaKind:'3d',
  prompt:bloodshotPreset.prompt,assetIds:[],status:'review-required',budget:'review-required',
};
const empty={schemaVersion:1 as const,revision:0,assets:[]};
assert.ok(prepareBloodshotDraft(proposal,project,empty));
assert.equal(prepareBloodshotDraft(proposal,'other-project',empty),null);
assert.equal(prepareBloodshotDraft(proposal,project,{...empty,revision:1}),null);
for(const invalid of [
  {...proposal,prompt:'Build a spaceship'}, {...proposal,prompt:'Bloodshot Coast; rm -rf /'},
  {...proposal,assetIds:['reference']}, {...proposal,duration:4},{...proposal,shotId:'shot'},
  {...proposal,modelId:'unknown'}, {...proposal,path:'/tmp/model.blood'}, {...proposal,mediaKind:'video'},
])assert.equal(isBloodshotPresetProposal(invalid),false);

const scratch=await fs.mkdtemp(path.join(os.tmpdir(),'mk-bloodshot-test-'));
const dir=path.join(scratch,'project'),media=path.join(dir,'media');
await fs.mkdir(media,{recursive:true});
await fs.writeFile(path.join(dir,'project.json'),JSON.stringify({id:project,name:'Isolated test',createdAt:'2026-01-01'}));
const app=express();
app.use(express.json({limit:'32kb'}));
app.use((req,res,next)=>{if(req.get('x-test-browser'))res.locals.browserAccess=true;next();});
let gate=Promise.resolve();
const lock=<T>(_id:string,task:()=>Promise<T>)=>{
  const pending=gate.then(task);gate=pending.then(()=>{},()=>{});return pending;
};
const projectId=(raw:unknown)=>raw===project?project:null;
const projectDir=()=>dir;
const runtimeBinary=path.resolve('build/Bloodshot-Pilot/runtime/bloodshot-0.1.2/target/coast');
const lib=installProductionLibrary(app,{
  projectId,projectDir,sharedDir:path.join(scratch,'shared'),libraryDir:()=>media,
  libraryUrl:(_id,n)=>'/media/'+n,
  listProjects:async()=>[{id:project,name:'Isolated test'}],
  readHistory:async()=>[],writeHistoryFile:async()=>{},hideJobs:async()=>{},inputReferences:async()=>[],
  resolveFile:(url)=>/^\/media\/[a-z0-9-]+\.mp4$/.test(url)?path.join(media,path.basename(url)):null,lock,
});
const deps={desktop:true,dataDir:scratch,runtimeBinary};
const verifyProposal=async(id:string,job:string,p:ProductionMediaProposal)=>
  id===project&&job===jobId&&JSON.stringify(p)===JSON.stringify(proposal);
installProductionBloodshot(app,{...deps,projectId,projectDir,read:lib.read,lock,verifyProposal});
const server=app.listen(0,'127.0.0.1');
await once(server,'listening');
try{
  const host='http://127.0.0.1:'+(server.address() as AddressInfo).port;
  const base=host+'/api/projects/'+project;
  const endpoint=base+'/production/bloodshot';
  const headers={'X-MediaKie-Workshop':'1','Content-Type':'application/json'};
  const body={proposal,jobId,confirmed:true};
  const request=(data:unknown,extra:Record<string,string>={})=>fetch(endpoint+'/render',{method:'POST',headers:{...headers,...extra},body:JSON.stringify(data)});
  assert.equal((await fetch(endpoint+'/status')).status,403);
  assert.equal((await fetch(endpoint+'/status',{headers:{...headers,'x-test-browser':'1'}})).status,403);
  assert.equal((await request({...body,confirmed:false})).status,400);
  assert.equal((await request({...body,path:'/tmp/file'})).status,400);
  assert.equal((await request({...body,proposal:{...proposal,prompt:'Coast; arbitrary'}})).status,400);
  assert.equal((await request({...body,proposal:{...proposal,prompt:'Island Run'}})).status,409);
  assert.equal((await request({...body,jobId:randomUUID()})).status,409);
  assert.equal((await request(body,{'x-test-browser':'1'})).status,403);
  assert.equal((await bloodshotReadiness({...deps,desktop:false})).available,false);
  assert.equal((await bloodshotReadiness({...deps,runtimeBinary:path.join(scratch,'not-installed')})).available,false);
  const bad=path.join(scratch,'bad');
  await fs.writeFile(bad,'#!/bin/sh\nexit 0\n',{mode:0o700});
  assert.equal((await bloodshotReadiness({...deps,runtimeBinary:bad})).available,false);
  const status=await (await fetch(endpoint+'/status',{headers})).json();
  assert.equal(typeof status.available,'boolean');
  assert.deepEqual(await lib.read(project),empty);
  if(process.argv.includes('--render')){
    assert.equal(status.available,true,status.reason);
    // Start a real job then cancel via HTTP, exercising the private process
    // group and one-job GPU limit before the full render.
    const controller=new AbortController();
    const cancelled=fetch(endpoint+'/render',{method:'POST',headers,body:JSON.stringify(body),signal:controller.signal}).catch(()=>null);
    const wait=()=>new Promise(resolve=>setTimeout(resolve,100));
    for(let n=0;n<50&&!app.locals.bloodshotRenderCount();n++)await wait();
    assert.equal(app.locals.bloodshotRenderCount(),1);
    assert.equal(app.locals.bloodshotRenderingProject(project),true);
    assert.equal((await request(body)).status,409);
    controller.abort();
    await cancelled;
    for(let n=0;n<100&&app.locals.bloodshotRenderCount();n++)await wait();
    assert.equal(app.locals.bloodshotRenderCount(),0);
    assert.deepEqual(await lib.read(project),empty);
    console.log('PASS concurrent render rejected and cancelled job cleaned.');
    console.log('Rendering a real verified 4 s Bloodshot preset in private scratch...');
    const started=Date.now();
    const res=await request(body);
    if(!res.ok)throw Error('Render '+res.status+' '+await res.text());
    assert.equal(res.headers.get('content-type'),'video/mp4');
    const video=Buffer.from(await res.arrayBuffer());
    assert.equal(video.toString('ascii',4,8),'ftyp');
    assert.deepEqual(await lib.read(project),empty,'Render alone must never insert media');
    const filename='Bloodshot - Island Run - Previs.mp4';
    const importHeaders={'Content-Type':'video/mp4','x-library-revision':'0','x-file-name':encodeURIComponent(filename),
      'x-asset-tags':encodeURIComponent(JSON.stringify(['Bloodshot','Island Run','Previs']))};
    const upload=()=>fetch(base+'/assets/import',{method:'POST',headers:importHeaders,body:video});
    const imported=await upload();
    if(!imported.ok)throw Error('Import '+imported.status+' '+await imported.text());
    const saved=await imported.json();
    assert.equal(saved.revision,1);
    assert.equal(saved.assets.length,1);
    const asset=saved.assets[0];
    assert.equal(asset.name,filename);assert.equal(asset.kind,'video');assert.equal(asset.metadata.width,960);
    assert.equal(asset.metadata.height,540);assert.equal(asset.metadata.fps,24);assert.equal(asset.metadata.duration,4);
    assert.equal(asset.metadata.codec,'h264');
    assert.equal(asset.metadata.bytes,video.length);
    assert.equal(asset.contentDigest,createHash('sha256').update(video).digest('hex'));
    assert.deepEqual(await fs.readFile(path.join(media,path.basename(asset.url))),video);
    assert.equal((await upload()).status,409);
    assert.equal((await request(body)).status,409);
    assert.equal((await lib.read(project)).assets.length,1);
    console.log('PASS Bloodshot render + separate real Production Library import ('+video.length+' bytes, '+Math.round((Date.now()-started)/100)/10+' s); stale save/render rejected.');
  }else console.log('PASS Bloodshot fixed preset, readiness, explicit approval and scope/revision guard checks (use --render on provisioned Apple Silicon Mac for actual render).');
}finally{
  await app.locals.stopProductionBloodshot();
  await new Promise<void>(resolve=>server.close(()=>resolve()));
  await fs.rm(scratch,{recursive:true,force:true});
}
