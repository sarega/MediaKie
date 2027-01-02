import fs from 'node:fs/promises';
import path from 'node:path';
import type {ProductionLibrary} from '../src/models/assets';
import type {ProductionMediaProposal} from '../src/models/productionTools';
import {prepareStudy} from '../src/models/productionBloodshot';
import {fields,integer} from '../src/models/motionData';
import {fpsRational} from '../src/models/timebase';
import {controlNames,sceneControls,defaultPreset,validPresetSpec,sceneProfiles,sceneTitle,sceneLength,
  type PresetSpec,type SceneProfile,type SceneOutput,type SceneRef} from '../src/models/productionScene';
import {hashFile} from './engine-files';
import {presetDigest,templateDigest,presetsPack} from './bloodshot-packs';
import {enabledPack,type PackAdapter,type InstalledPack} from './engine-packs';
import {type engineRoutes,type EngineStore,type RenderResult} from './engine-jobs';
import {failure,runEngine,trustedMediaTools,type Work} from './engine-worker';
import {validateMovie,encode,type Tools} from './engine-media';
import {resolveScene,sceneRevision} from './scene-sources';
import {glbByteLimit} from '../src/models/sceneModel';
import {validateStaticGlb} from './scene-glb';

export type VerifyScene=(id:string,jobId:string,proposal:ProductionMediaProposal)=>Promise<boolean>;
export type ScenePlan={source:ReturnType<typeof resolveScene>;profile:SceneProfile;frame:number};
const mb=1024*1024;
const linear=(value:string)=>{
  const x=parseInt(value,16)/255;
  return x<=.04045?x/12.92:Math.pow((x+.055)/1.055,2.4);
};
export function presetArgs(spec:PresetSpec,isolated=false){
  if(!validPresetSpec(spec))throw failure('Invalid preset parameters.');
  const {color}=spec;
  const params:Record<string,number>={scene:spec.preset==='room'?1:0,isolated:Number(isolated),
    red:linear(color.slice(1,3)),green:linear(color.slice(3,5)),blue:linear(color.slice(5,7))};
  for(const k of controlNames)params[k]=spec[k];
  return Object.entries(params).flatMap(([name,n])=>['--set',name+'='+Number(n.toFixed(6))]);
}
async function presetFile(pack:InstalledPack,work:Work){
  const exe=path.join(work.dir,'previs');
  await fs.copyFile(path.join(pack.root,'previs'),exe,fs.constants.COPYFILE_EXCL);
  if(await hashFile(exe,12*mb)!==presetDigest)throw failure('Runtime verification failed.',409);
  await fs.chmod(exe,0o700);
  return exe;
}
async function checkedControls(exe:string,work:Work){
  const {params}=JSON.parse((await runEngine(exe,['--params','--json'],work,{timeout:10000})).toString());
  const test={min:0,max:1};
  const limits={scene:test,isolated:test,red:test,green:test,blue:test,...sceneControls};
  if(!Array.isArray(params)||params.length!==Object.keys(limits).length||!Object.entries(limits).every(([k,r])=>
    params.some(p=>p.name===k&&p.min===r.min&&p.max===r.max&&p.type===(['scene','isolated'].includes(k)?'integer':'float'))))
    throw failure('Incompatible scene controls.',503);
}
export async function lintScene(exe:string,args:string[],work:Work,frames:number){
  const report=JSON.parse((await runEngine(exe,['--lint','--json',...args],work,{timeout:30000})).toString());
  if(report.clean!==true||report.frames!==frames)throw failure('Scene verification failed.');
}
export async function still(exe:string,args:string[],work:Work,tools:Tools,frame:number,width:number,height:number,spp:number){
  const file=path.join(work.dir,'preview.png');
  await runEngine(exe,['--still',file,'--at','f'+frame,'--size',width+'x'+height,'--scale','1','--json',...args],work,
    {timeout:90000,env:{BLOODSHOT_SPP:String(spp)},maxDisk:1100*mb});
  const b=await fs.readFile(file);
  if(b.length<80||b.length>16*mb||b.readUInt32BE(0)!==0x89504e47||b.readUInt32BE(16)!==width||b.readUInt32BE(20)!==height)
    throw failure('Invalid preview image.');
  const pixels=await encode(tools,['-i',file,'-vf','scale=64:36,format=rgb24','-frames:v','1','-f','rawvideo','pipe:1'],work);
  if(pixels.length!==64*36*3||!pixels.some(n=>n>3))throw failure('No visible output. Check camera and lights.');
  return {file,metadata:{width,height,mimeType:'image/png',bytes:b.length,codec:'png'}};
}
export const studyAdapter:PackAdapter={
  releases:[presetsPack],
  dependencies:async()=>(await trustedMediaTools()).stamp,
  async smoke(rt,work){
    const exe=await presetFile(rt,work),tools=await trustedMediaTools();
    await checkedControls(exe,work);
    for(const name of ['room','runabout'] as const)await lintScene(exe,presetArgs(defaultPreset(name)),work,48);
    await still(exe,presetArgs(defaultPreset('runabout')),work,tools,24,640,360,2);
  }
};
async function planStudy(id:string,data:ProductionLibrary,b:any,engine:string,verify?:VerifyScene):Promise<ScenePlan>{
  if(!fields(b,['spec','profile','source','frame','confirmed',...(verify?['receipt']:[]),
    ...(b?.upgradeFrom===undefined?[]:['upgradeFrom'])])||b.confirmed!==true||
    !validPresetSpec(b.spec)||!validSceneProfile(b.profile,b.frame,48))throw failure('Check the scene and render profile.');
  let origin;
  if(verify){
    const r=b.receipt;
    if(!fields(r,['jobId','proposal'])||typeof r.jobId!=='string'||!/^[a-f0-9-]{36}$/.test(r.jobId)||b.source!==null||
       prepareStudy(r.proposal,id,data)?.preset!==b.spec.preset||!await verify(id,r.jobId,r.proposal))
      throw failure('The proposal is no longer current. Review it again.',409);
    origin={jobId:r.jobId,proposalId:r.proposal.id};
  }
  return {source:resolveScene(data,b.spec,b.source,templateDigest,engine,b.upgradeFrom,origin),profile:b.profile,frame:b.frame};
}
export function validSceneProfile(profile:any,frame:any,frames:number):profile is SceneProfile{
  return typeof profile==='string'&&Object.hasOwn(sceneProfiles,profile)&&
    integer(frame,0,frames-1)&&(profile==='still'||profile==='glb'||frame===0);
}
export async function renderScene(plan:ScenePlan,rt:InstalledPack,work:Work,jobId:string,exe:string,args:string[],binaryDigest:string):Promise<RenderResult>{
  const {profile,frame,source}=plan,{spec}=source,{width,height,spp,ext}=sceneProfiles[profile];
  const {fps,frames}=sceneLength(spec);
  const tools=await trustedMediaTools();
  work.progress('Checking scene',32);
  await lintScene(exe,args,work,frames);
  const {ref,sceneSource}=sceneRevision(source);
  const name=sceneTitle(spec)+' · v'+ref.revision+' · '+profile;
  const sceneRender:SceneOutput={source:ref,version:1,digest:source.digest,jobId,engine:rt.version,stamp:rt.stamp,
    binaryDigest,profile,role:ext==='glb'?'model':ext==='png'?'still':profile==='final'?'final':'previs',frame,
    fps,frames:ext==='mp4'?frames:1,spp};
  const base={name,sceneRender,tags:['Bloodshot',profile]};
  if(ext==='glb'){
    work.progress('Exporting static model',50);
    const file=path.join(work.dir,'model.glb');
    const exportArgs=validPresetSpec(spec)?presetArgs(spec,true):args;
    await runEngine(exe,['--export-glb',file,'--at','f'+frame,'--json',...exportArgs],work,{timeout:60000,maxDisk:250*mb});
    await hashFile(file,glbByteLimit);
    const bytes=await fs.readFile(file);
    const {model}=validateStaticGlb(bytes);
    return {file,preview:file,previewType:'model/gltf-binary',extension:'glb',sceneSource,info:{model},
      asset:{...base,sceneModel:model,kind:'archive',role:'object',
        metadata:{mimeType:'model/gltf-binary',bytes:bytes.length,codec:'glb'}}};
  }
  work.progress('Rendering on Metal',40);
  if(ext==='png'){
    const {file,metadata}=await still(exe,args,work,tools,frame,width,height,spp);
    return {file,preview:file,previewType:'image/png',extension:'png',sceneSource,asset:{...base,kind:'image',role:'other',metadata}};
  }
  if(ext!=='mp4')throw failure('Check the render format.');
  const rate=fpsRational(fps);
  const file=path.join(work.dir,'previs.mp4'),cost=width*height*spp*frames/(960*540*2*48);
  const raw=rate.den===1?file:path.join(work.dir,'nominal.mp4');
  const started=performance.now(),timer=setInterval(()=>work.progress('Rendering on Metal',
    40+Math.min(53,(performance.now()-started)/Math.max(8000,cost*14000)*48)),1000);
  try{
    await runEngine(exe,['--render',raw,'--size',width+'x'+height,'--scale','1','--fps',String(rate.nominal),'--no-audio',
      '--backend','ffmpeg','--crf',profile==='final'?'14':'19','--json',...args],work,
      {timeout:profile==='final'?1200000:420000,env:{PATH:path.dirname(tools.ffmpeg)+':/usr/bin:/bin',BLOODSHOT_SPP:String(spp)},maxDisk:1250*mb});
  }finally{clearInterval(timer);}
  work.progress('Verifying output',96);
  // This Bloodshot release clocks frames with an integer. Preserve every
  // sample and set an exact MP4 timescale for NTSC-family projects.
  if(raw!==file)await encode(tools,['-i',raw,'-map','0:v:0','-c:v','copy','-video_track_timescale',String(rate.num),
    '-bsf:v','setts=pts=round(PTS/1000)*1001:dts=round(DTS/1000)*1001:duration=1001:time_base=1/'+rate.num+':prescale=1',
    '-movflags','+faststart',file],work);
  const metadata=await validateMovie(tools,work,file,{width,height,frames,rate,codec:'h264'});
  return {file,preview:file,extension:'mp4',sceneSource,asset:{...base,kind:'video',role:'video',metadata}};
}
export function installStudies(d:EngineStore,install:ReturnType<typeof engineRoutes>,verify:VerifyScene){
  for(const name of ['scene-render','scene-proposal']){
    install({name,runtime:()=>enabledPack(d.dataDir,studyAdapter),
      plan:(id,data,b,rt)=>planStudy(id,data,b,rt.version,name==='scene-proposal'?verify:undefined),
      render:async(_id,plan,rt,work,jobId)=>{
        const exe=await presetFile(rt,work);
        if(!validPresetSpec(plan.source.spec))throw failure('Invalid preset parameters.');
        return renderScene(plan,rt,work,jobId,exe,presetArgs(plan.source.spec),presetDigest);
      }});
  }
}
