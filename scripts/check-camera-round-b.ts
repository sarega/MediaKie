// Local fixtures only. The route under test is the application's real export.
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {basename,join} from 'node:path';
import {once} from 'node:events';
import {Readable} from 'node:stream';
import {setTimeout as tick} from 'node:timers/promises';
import express from 'express';
import {createCameraInbox} from '../providers/camera-originals';
import {installCameraTakes} from '../providers/camera-takes';
import {installProductionExport} from '../providers/production-export';
import {inspectCameraFrames,compareCameraFrames} from '../providers/camera-alignment';
import {cameraEdit,cameraProblem,editFrame} from '../src/models/cameraTiming';
import {cameraSlate,useCameraTake} from '../src/models/cameraTake';
import {newShot,pickSource,sourceChoices,takeIssue} from '../src/models/hybridShot';
import {emptyHybrid} from '../src/models/hybridData';
import {emptyStudio,type ProductionLibrary} from '../src/models/assets';
import {SUPPORTED_FPS} from '../src/models/timebase';
import {validateStudio} from '../src/models/production';
const run=promisify(execFile);
const dir=await mkdtemp(join(tmpdir(),'mk-round-b-check-'));
const file=(name:string)=>join(dir,basename(name));
let data:ProductionLibrary={schemaVersion:1,revision:1,studio:emptyStudio(),assets:[]};
data.studio.sequence.binAssetIds=[];
const deps={projectId:(id:unknown)=>id==='test'?'test':'',projectDir:()=>dir,
  libraryDir:()=>dir,libraryUrl:(_:string,name:string)=>'/library/'+name,resolveFile:file,
  lock:async<T,>(_:string,fn:()=>Promise<T>)=>fn(),reconcile:async()=>data,write:async(_:string,next:ProductionLibrary)=>{data=next;}};
const app=express();
app.use(express.json());
installCameraTakes(app,deps);installProductionExport(app,deps);
const server=app.listen(0,'127.0.0.1');
await once(server,'listening');
const root='http://127.0.0.1:'+(server.address() as any).port+'/api/projects/test';
const json=async(path:string,body?:unknown,status=200)=>{
  const res=await fetch(root+path,body?{method:'POST',headers:{'Content-Type':'application/json','X-MediaKie-Camera':'1'},
    body:JSON.stringify(body)}:undefined);
  const value=await res.json();assert.equal(res.status,status,value.error||path);return value;
};
const ffmpeg=(args:string[])=>run('ffmpeg',['-v','error','-nostdin',...args]);
try{
  const fps=24;
  await ffmpeg(['-f','lavfi','-i','testsrc2=s=640x360:r=24:d=7','-vf',
    "drawbox=x=20:y=20:w=600:h=310:t=fill:color=white:enable='eq(n,24)+eq(n,84)+eq(n,144)'",
    '-c:v','libx264','-pix_fmt','yuv420p','-crf','14',file('master.mp4')]);
  await ffmpeg(['-ss','0.5','-i',file('master.mp4'),'-t','6','-vf','scale=320:180','-c:v','libx264',file('preview.mp4')]);
  const [phone,live]=await Promise.all(['master.mp4','preview.mp4'].map(s=>inspectCameraFrames(file(s))));
  const match=compareCameraFrames(live,phone,340,fps,false);
  assert.equal(match.matched,true,JSON.stringify(match));
  assert.equal(match.leadFrames,12);
  assert.equal(compareCameraFrames(live,phone,500,fps,true).matched,false);
  assert.equal(compareCameraFrames({...live,pixels:Buffer.alloc(live.pixels.length)},phone,500,fps,false).matched,false);
  await ffmpeg(['-i',file('master.mp4'),'-vf',"select='not(between(n,60,69))'",'-fps_mode','vfr','-c:v','libx264',file('gap.mp4')]);
  const vfr=await inspectCameraFrames(file('gap.mp4'));
  assert.ok(vfr.clock.variable&&vfr.clock.maxGapMs>=400);
  assert.equal(compareCameraFrames(live,vfr,500,fps,false).matched,false);

  const inbox=await createCameraInbox(deps)('test');
  const slate={...cameraSlate(data.studio.sequence,'main',0,'phone',30),hybrid:true};
  assert.equal(await inbox.savedPort(true),undefined);
  const {id,ticket}=await inbox.arm(slate,{local:true,port:48368});
  const reloaded=await createCameraInbox(deps)('test');
  assert.equal(await reloaded.savedPort(true),48368);
  assert.equal(await reloaded.savedPort(false),undefined);
  const source=await readFile(file('master.mp4')),digest=createHash('sha256').update(source).digest('hex');
  const info={id,ticket,total:source.length,digest,headMs:340};
  let latest='';
  const send=(action:string,patch:object={},bytes?:Buffer)=>inbox.transfer(action,{...info,...patch},
    Object.assign(Readable.from(bytes?[bytes]:[]),{headers:{'content-length':String(bytes?.length)}}) as any,v=>{latest=v.phase;});
  await assert.rejects(()=>send('status',{ticket:'0'.repeat(64)}),/Invalid transfer/);
  await assert.rejects(()=>send('status',{total:251*1048576}),/Invalid transfer/);
  assert.equal((await send('status')).received,0);
  const first=source.subarray(0,61111);
  await send('chunk',{offset:0},first);
  await assert.rejects(()=>send('chunk',{offset:0},first),/offset/);
  assert.equal((await send('status')).received,first.length);
  await assert.rejects(()=>send('status',{digest:'1'.repeat(64)}),/changed/);
  for(let offset=first.length;offset<source.length;offset+=524288)
    await send('chunk',{offset},source.subarray(offset,offset+524288));
  assert.equal((await send('finish')).phase,'checking');
  const submit=await fetch(root+'/camera-takes',{method:'POST',headers:{'X-MediaKie-Camera':'1','Content-Type':'video/mp4',
    'X-Camera-Slate':encodeURIComponent(JSON.stringify(slate))},body:new Uint8Array(await readFile(file('preview.mp4')))});
  assert.equal(submit.status,200,await submit.text());
  for(let i=0;i<300&&latest==='checking';i++)await tick(100);
  assert.equal(latest,'received');
  assert.equal((await send('finish')).digest,digest);
  assert.equal(data.assets.length,2);
  const a=data.assets.find(v=>v.cameraTake?.id===id);
  const m=a.cameraTake.master;
  assert(m.matched&&m.leadFrames===12);
  const master=data.assets.find(v=>v.id===m.assetId);
  assert.deepEqual(source,await readFile(file(master.url)));
  const q=data.studio.sequence;
  const inserted=useCameraTake(q,'main',a,'original',data.assets);
  const clipped=inserted.sequence;
  const edit={...cameraEdit(a),angle:'phone' as const,reviewed:true,favorite:true};
  await json('/camera-takes/timing',{id,version:0,edit:{...edit,outFrame:500}},400);
  await json('/camera-takes/timing',{id,version:0,edit});
  await json('/camera-takes/timing',{id,version:0,edit},409);
  const approved=data.assets.find(v=>v.id===a.id);
  // Dropped preview packets do not invalidate a reviewed phone master.
  // An unreviewed alignment cannot bypass the guard via Performance.
  for(const reviewed of [false,true]){
    const copy={...approved,cameraTake:{...approved.cameraTake,interrupted:true,edit:{...edit,reviewed}}};
    const files=[copy,master];
    const choice=sourceChoices(q,'main',files)[0];
    const s=pickSource(newShot(emptyHybrid(),q,'main',0),choice);
    assert.equal(s.source.assetId,master.id);
    assert.equal(s.source.sourceIn,0.5);
    assert.equal(!!takeIssue(s,files),!reviewed);
    assert.equal(!!choice.issue,!reviewed);
  }
  const conform=(sequence:typeof q)=>useCameraTake(sequence,'main',approved,'conform',data.assets);
  assert.throws(()=>conform({...clipped,trackStates:{V1:{locked:true}}}),/locked/);
  assert.throws(()=>conform({...clipped,clips:clipped.clips.map(c=>({...c,end:c.end-0.5}))}),/changed/);
  const swapped=conform(clipped);
  assert.equal(swapped.id,inserted.id);
  assert.equal(swapped.sequence.clips[0].start,0.5);assert.equal(swapped.sequence.clips[0].end,6.5);
  assert.equal(swapped.sequence.clips[0].assetId,master.id);
  assert.equal(clipped.clips[0].assetId,a.id);
  assert.equal(swapped.sequence.clips[0].offset,clipped.clips[0].offset);
  assert.equal(swapped.sequence.clips[0].volume,clipped.clips[0].volume);
  const selected={...approved,cameraTake:{...approved.cameraTake,edit:{...edit,inFrame:24,outFrame:72,offsetFrames:9}}};
  const motion=useCameraTake(q,'main',selected,'Motion',data.assets).sequence.shooting.tracks[0].regions[0];
  assert.equal(motion.inFrame,9);assert.equal(motion.outFrame,57);
  assert.equal(motion.kind==='media'&&motion.sourceIn,1.5);
  for(const rate of SUPPORTED_FPS){
    const seq={...q,fps:rate};
    const adjusted={...selected.cameraTake.edit,zeroFrame:48};
    assert.equal(cameraProblem(selected,adjusted,data.assets,seq),undefined);
    assert.equal(editFrame(adjusted,selected.cameraTake,seq),Math.round(57*rate/24));
  }
  // A short, non-musical alignment pulse on an independent guide track.
  await ffmpeg(['-f','lavfi','-i',"aevalsrc='if(lt(mod(t+2\u005c\u002c2.5)\u005c\u002c0.015)\u005c\u002c0.55\u005c\u002c0)':s=48000:d=6",file('clicks.wav')]);
  const guide={id:'a_'+randomUUID(),kind:'audio' as const,role:'other' as const,name:'Clock',url:'/library/clicks.wav',
    metadata:{duration:6,mimeType:'audio/wav'},source:'imported' as const,tags:[],createdAt:new Date().toISOString()};
  data.assets.push(guide);
  for(const guided of [false,true]){
    const seq=swapped.sequence;
    const audio=guided?[{id:'clock',assetId:guide.id,start:0,end:6,offset:0,volume:1,muted:false}]:[];
    data.studio={...data.studio,sequence:{...seq,audio}};
    validateStudio(data.studio,data.assets);
    let job=await json('/sequence/export',{revision:data.revision},202);
    for(let i=0;i<450&&job.status==='rendering';i++){
      await tick(100);job=await json('/sequence/export/'+job.id);
    }
    assert.equal(job.status,'completed',job.error);
    const receipt=JSON.parse(await readFile(file('sequence-'+job.id+'.json'),'utf8')).hybridProvenance.cuts[0];
    assert.deepEqual([receipt.cameraTakeId,receipt.cameraSource,receipt.origin,receipt.sourceIn],[id,'phone-original','live',0.5]);
    const output=await inspectCameraFrames(file(job.url));
    const flashes=output.pts.flatMap((secs,i)=>{
      const pixels=output.pixels.subarray(i*384,(i+1)*384);
      const average=pixels.reduce((a,v)=>a+v,0)/384;
      return average>185?[Math.round(secs*fps)]:[];
    });
    assert.equal(flashes.length,3);
    const offsets=flashes.map((f,i)=>f-[12,72,132][i]);
    assert(offsets.every(v=>Math.abs(v)<=1));
    let pulses:number[]=[];
    if(guided){
      const {stdout}=await run('ffmpeg',['-v','error','-i',file(job.url),'-map','0:a:0','-ar','48000','-ac','1','-f','s16le','pipe:1'],{encoding:'buffer'});
      let last=-48000;
      for(let i=0;i<stdout.length/2;i++)if(Math.abs(stdout.readInt16LE(i*2))>3500&&i-last>12000){
        last=i;pulses.push(Math.round(i*fps/48000));
      }
      assert.equal(pulses.length,3);
      assert(pulses.every((f,i)=>Math.abs(f-flashes[i])<=1));
    }
    console.log('Exported 24 fps',guided?'with guide':'free','flashes',flashes,'error (frames)',offsets,'audio',pulses);
  }
  console.log('Round B · resumed chunks, exact bytes, VFR gap, static hold, explicit conform and locked/trimmed cuts passed.');
}finally{
  server.close();server.closeAllConnections();
  await rm(dir,{recursive:true,force:true});
}
