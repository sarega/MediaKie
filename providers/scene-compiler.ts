import type {Express} from 'express';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type {ProductionLibrary} from '../src/models/assets';
import {fields} from '../src/models/motionData';
import {defaultLook,stageAssets,stagePlanError,unsupportedModel,validStageSpec,type StageSpec} from '../src/models/stageSpec';
import {bloodSource,type ImportedMesh} from './blood-source';
import {glbByteLimit} from '../src/models/sceneModel';
import {validateStaticGlb} from './scene-glb';
import {projectInput} from './engine-media';
import {compilerDigest,compilerPack,compilerScratchBytes} from './bloodshot-packs';
import {lintScene,renderScene,still,validSceneProfile} from './bloodshot-render';
import {enabledPack,verifiedTree,type InstalledPack,type PackAdapter} from './engine-packs';
import {hashFile,sha256} from './engine-files';
import type {EngineStore,engineRoutes} from './engine-jobs';
import {failure,requireSpace,runEngine,trustedMediaTools,type Work} from './engine-worker';
import {resolveScene} from './scene-sources';

const mb=1024*1024;
const developer='/Library/Developer/CommandLineTools';
const clt={
  clang:'4c458256bcdf913774de1bb4a37768244d3b41f32ad55afb2dfec3432f46f4fe',
  ld:'648a8aac7f6f829a42305d24dddd7a3cfa48ee0bd9d4e7ec1ded5c51edea372b'
};
async function dependencies(){
  const media=await trustedMediaTools();
  for(const [tool,digest] of Object.entries(clt)){
    const file=path.join(developer,'usr/bin',tool);
    if(await hashFile(await fs.realpath(file))!==digest)throw failure('Unverified Apple command line tools.',503);
  }
  return sha256(JSON.stringify([media.stamp,clt,compilerDigest,'stage-v1']));
}
type Film={digest:string;bytes:Buffer};
// Include all approved model identities, digests and ordered poses. Field
// order in the editor's JSON has no bearing on the compiled program.
function buildKey(project:string,stamp:string,code:string,spec:StageSpec){
  return sha256(JSON.stringify([project,stamp,code,spec],(_,v)=>
    v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v));
}
async function buildRoot(dir:string){
  // Blood refuses caches inside a repository, including when a developer
  // runs the desktop sidecar from the checkout. Keep the normal scratch
  // selection unless an ancestor actually has a Git worktree marker.
  let folder=await fs.realpath(dir);
  for(;;){
    const marker=await fs.lstat(path.join(folder,'.git')).catch(e=>{
      if(e.code!=='ENOENT')throw e;
    });
    if(marker)return os.tmpdir();
    const parent=path.dirname(folder);
    if(parent===folder)return dir;
    folder=parent;
  }
}
async function compile(rt:InstalledPack,work:Work,program:ReturnType<typeof bloodSource>){
  const {dir,signal}=work;
  const root=await buildRoot(dir);
  await requireSpace(root,compilerScratchBytes);
  const scratch=await fs.mkdtemp(path.join(root,'mk-blood-'));
  const cwd=path.join(scratch,'source'),output=path.join(scratch,'film');
  try{
    await fs.cp(rt.root,cwd,{recursive:true,dereference:false,force:false,errorOnExist:true});
    await verifiedTree(cwd,rt);
    signal.throwIfAborted();
    const compiler=path.join(cwd,'.toolchain','blood-'+rt.version,'bin/blood');
    if(await hashFile(compiler)!==compilerDigest||sha256(program.source)!==program.codeDigest)
      throw failure('Compiler verification failed.',409);
    await fs.chmod(compiler,0o700);
    await fs.writeFile(path.join(cwd,'src/examples/flagship/mediakie.blood'),program.source,{mode:0o600,flag:'wx'});
    work.progress('Compiling scene',15);
    await runEngine(compiler,['build','bloodshot.mediakie.main','-o',output],{...work,dir:scratch},{
      timeout:360000,maxDisk:1400*mb,cwd,env:{DEVELOPER_DIR:developer,PATH:'/usr/bin:/bin',
        HOME:scratch,TMPDIR:scratch,BLOOD_CACHE_DIR:path.join(scratch,'cache')}
    });
    const digest=await hashFile(output,16*mb);
    const bytes=await fs.readFile(output);
    if(bytes.length<32||bytes.readUInt32LE(0)!==0xfeedfacf||bytes.readUInt32LE(4)!==0x0100000c||
      bytes.readUInt32LE(12)!==2||digest!==sha256(bytes))throw failure('Invalid compiled scene.');
    return {bytes,digest};
  }finally{await fs.rm(scratch,{recursive:true,force:true,maxRetries:3});}
}
// Only keep successfully tested native bytes in this process. Never reopen a
// disk cache as code, including after a project restore or app restart.
async function filmFile(work:Work,film:Film){
  work.signal.throwIfAborted();
  const exe=path.join(work.dir,'film');
  await fs.writeFile(exe,film.bytes,{mode:0o700,flag:'wx'});
  if(await hashFile(exe,16*mb)!==film.digest)throw failure('Compiled scene changed.',409);
  return exe;
}
export const compilerAdapter:PackAdapter={
  releases:[compilerPack],dependencies,
  async smoke(rt,work){
    const spec:StageSpec={version:1,preset:'camera',sceneId:'test',shotId:'test',sensorMm:36,night:false,
      frames:3,fps:24,look:defaultLook,camera:Array.from({length:3},()=>({pose:[0,.5,4,0,0,0,1],mm:40,focus:4,stop:4})),
      objects:[{id:'cube',poses:[[0,0,0,0,0,0,1]],scale:[1,1,1],parts:[{
        pose:[0,.5,0,0,0,0,1],shape:0,color:0xf47331,size:[1,1,1]}]}]};
    const exe=await filmFile(work,await compile(rt,work,bloodSource(spec)));
    await lintScene(exe,[],work,spec.frames);
    await still(exe,[],work,await trustedMediaTools(),0,640,360,2);
  }
};
async function stagePlan(d:EngineStore,id:string,library:ProductionLibrary,b:any,engine:string){
  if(!fields(b,['spec','profile','source','frame','confirmed',...(b?.upgradeFrom===undefined?[]:['upgradeFrom'])])||
    b.confirmed!==true||!validStageSpec(b.spec)||
    !validSceneProfile(b.profile,b.frame,b.spec.frames))throw failure(stagePlanError);
  const models=new Map<string,ImportedMesh>();
  const files:{slot:number;clean:Buffer}[]=[];
  let triangles=0;
  for(const assetId of stageAssets(b.spec)){
    const asset=library.assets.find(a=>a.id===assetId);
    const objects=b.spec.objects.filter(o=>o.assetId===assetId);
    if(!asset||asset.kind!=='archive'||!asset.url.endsWith('.glb')||
      objects.some(o=>o.assetDigest!==asset.contentDigest))throw failure(unsupportedModel);
    const input=await projectInput(d,id,asset,glbByteLimit);
    const bytes=await fs.readFile(input.file);
    if(input.digest!==sha256(bytes))throw failure('Source media changed.',409);
    const {model,clean}=validateStaticGlb(bytes);
    triangles+=model.triangles*objects.length;
    if(triangles>250000)throw failure('Model too complex. Use a lower-detail GLB.');
    const slot=models.size;
    models.set(assetId,{slot,min:model.min,max:model.max,digest:input.digest});
    files.push({slot,clean});
  }
  const program=bloodSource(b.spec,models);
  const source=resolveScene(library,b.spec,b.source,program.codeDigest,engine,b.upgradeFrom);
  return {source,program,files,profile:b.profile,frame:b.frame};
}
export function installSceneCompiler(app:Express,d:EngineStore,install:ReturnType<typeof engineRoutes>){
  const cache=new Map<string,Film>();
  app.locals.clearCompilerCache=()=>cache.clear();
  app.locals.compilerCacheBytes=()=>[...cache.values()].reduce((n,f)=>n+f.bytes.length,0);
  install({
    name:'stage-render',runtime:()=>enabledPack(d.dataDir,compilerAdapter),
    plan:(id,library,b,rt)=>stagePlan(d,id,library,b,rt.version),
    cacheKey:({source,profile,frame})=>({source,profile,frame}),
    render:async(id,plan,rt,work,jobId)=>{
      const start=performance.now();
      const key=buildKey(id,rt.stamp,plan.program.codeDigest,plan.source.spec as StageSpec);
      const cached=cache.get(key);
      work.progress(cached?'Cached build':'Preparing scene',6);
      const film=cached??await compile(rt,work,plan.program);
      for(const {slot,clean} of plan.files){
        await fs.writeFile(path.join(work.dir,'asset'+slot+'.glb'),clean,{mode:0o600,flag:'wx'});
      }
      const exe=await filmFile(work,film),prepared=performance.now();
      const result=await renderScene(plan,rt,work,jobId,exe,[],film.digest);
      work.signal.throwIfAborted();
      cache.delete(key);cache.set(key,film);
      if(cache.size>4)cache.delete(cache.keys().next().value);
      await fs.unlink(exe);
      for(const {slot} of plan.files)await fs.unlink(path.join(work.dir,'asset'+slot+'.glb'));
      return {...result,info:{...result.info,cache:!!cached,buildMs:Math.round(prepared-start),renderMs:Math.round(performance.now()-prepared)}};
    }
  });
}
