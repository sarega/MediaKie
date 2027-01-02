import {enabledPack,readPack} from './engine-packs';
import {studyAdapter} from './bloodshot-render';
import {engineManifest} from '../src/models/productionEngines';
import type {Express,Request,Response} from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import type {ProductionLibrary} from '../src/models/assets';
import type {ProductionMediaProposal} from '../src/models/productionTools';
import {bloodshotPreset,isBloodshotPresetProposal,prepareBloodshotDraft} from '../src/models/productionBloodshot';

// This explicit version+digest pins the previously verified local Metal
// coast scene. It is deliberately not an agent-controlled code generator.
const digest=engineManifest.preset.sha256;
const runtimeVersion='bloodshot-'+engineManifest.preset.bloodshot;
const maxBinary=12*1024*1024,maxVideo=32*1024*1024;
const PATH='/usr/bin:/bin:/opt/homebrew/bin:/usr/local/bin';
type RuntimeDeps={desktop:boolean;dataDir:string;runtimeBinary?:string};
type Dependencies=RuntimeDeps&{
  projectId:(raw:unknown)=>string|null;
  projectDir:(id:string)=>string;
  read:(id:string)=>Promise<ProductionLibrary>;
  lock:<T>(id:string,task:()=>Promise<T>)=>Promise<T>;
  verifyProposal:(projectId:string,jobId:string,proposal:ProductionMediaProposal)=>Promise<boolean>;
};
export type BloodshotReadiness=Readonly<{available:boolean;reason:string;studies?:boolean}>;
const failure=(message:string,status=400)=>Object.assign(Error(message),{status});
const failClosed='Bloodshot is unavailable. Install the verified Bloodshot 0.1.2 Coast pilot and FFmpeg on this Apple Silicon Mac.';
const busyReason='A Bloodshot preview is already rendering.';
const hash=(b:Buffer)=>createHash('sha256').update(b).digest('hex');
const env=(folder:string)=>({PATH,HOME:folder,TMPDIR:folder,LANG:'C',LC_ALL:'C',BLOODSHOT_SPP:'2'});

async function trustedBinary(file:string){
  const stat=await fs.lstat(file);
  if(!stat.isFile()||stat.size<1||stat.size>maxBinary||!(stat.mode&0o111))throw Error('Invalid runtime');
  const data=await fs.readFile(file);
  if(data.length>maxBinary||hash(data)!==digest)throw Error('Invalid runtime');
  return data;
}
async function resolveRuntime(d:RuntimeDeps){
  if(!d.desktop||process.platform!=='darwin'||process.arch!=='arm64')return null;
  // An optional path can only be set by the local server process, not HTTP.
  // An installed app must provision its runtime explicitly. Do not discover
  // arbitrary executables or use a path supplied by a proposal.
  let managed:string|undefined;
  try{
    if(await readPack(d.dataDir,'bloodshot'))managed=path.join((await enabledPack(d.dataDir,studyAdapter)).root,'coast');
  }catch{return null;}
  const provision=managed||d.runtimeBinary||process.env.MEDIAKIE_BLOODSHOT_RUNTIME;
  const candidates=provision?[provision]:[
    path.join(d.dataDir,'bloodshot-runtime',runtimeVersion,'target','coast'),
    path.join(process.cwd(),'build','Bloodshot-Pilot','runtime',runtimeVersion,'target','coast'),
  ];
  for(const file of candidates)try{
    if(!path.isAbsolute(file))continue;
    const binary=await trustedBinary(file);
    const utilities=await Promise.all(['ffmpeg','ffprobe'].map(async name=>{
      for(const dir of PATH.split(':'))try{const f=path.join(dir,name);await fs.access(f,fs.constants.X_OK);return f;}catch{}
      return null;
    }));
    if(utilities[0]&&utilities[1])return {binary,ffprobe:utilities[1],managed:!!managed};
  }catch{}
  return null;
}
export async function bloodshotReadiness(d:RuntimeDeps):Promise<BloodshotReadiness>{
  if(!d.desktop)return {available:false,reason:'Bloodshot is available only in the local desktop app.'};
  if(process.platform!=='darwin'||process.arch!=='arm64')return {available:false,reason:'The audited Bloodshot pilot requires an Apple Silicon Mac.'};
  const runtime=await resolveRuntime(d);
  if(runtime?.managed)return {available:true,studies:true,reason:'Review Bloodshot Coast, Bloodshot Runabout or Bloodshot Reading Room. Local presets only.'};
  return runtime?
    {available:true,reason:'Fixed Island Run pilot: propose exactly Bloodshot Coast (4 seconds; 540p; silent). No custom scenes or references.'}:
    {available:false,reason:failClosed};
}

// Spawn only fixed app-owned arguments. Run the pinned executable in its own
// disposable process group with no inherited credentials or working project.
async function run(file:string,args:string[],folder:string,signal:AbortSignal,timeout:number){
  if(signal.aborted)throw failure('Bloodshot render cancelled.',409);
  return new Promise<string>((resolve,reject)=>{
    const child=spawn(file,args,{cwd:folder,env:env(folder),detached:true,stdio:['ignore','pipe','pipe']});
    let out='',bytes=0,stopped=false,problem:Error|undefined;
    const kill=()=>{
      try{if(child.pid)process.kill(-child.pid,'SIGKILL');else child.kill('SIGKILL');}catch{}
    };
    const stop=(message:string)=>{if(!problem){problem=failure(message,409);kill();}};
    const onAbort=()=>stop('Bloodshot render cancelled.');
    const timer=setTimeout(()=>stop('Bloodshot preview exceeded its time limit.'),timeout);
    const finish=(error?:Error)=>{
      if(stopped)return;
      stopped=true;clearTimeout(timer);signal.removeEventListener('abort',onAbort);
      if(error)reject(error);else resolve(out);
    };
    signal.addEventListener('abort',onAbort,{once:true});
    if(signal.aborted)onAbort();
    child.stdout.on('data',(b:Buffer)=>{bytes+=b.length;if(bytes>2*1024*1024)stop('Bloodshot output exceeded its limit.');else out+=b;});
    child.stderr.on('data',(b:Buffer)=>{bytes+=b.length;if(bytes>2*1024*1024)stop('Bloodshot output exceeded its limit.');});
    child.on('error',()=>{kill();finish(problem||failure('Bloodshot could not launch.',503));});
    child.on('close',code=>finish(problem||(code===0?undefined:failure('Bloodshot preview failed.',503))));
  });
}
async function render(runtime:NonNullable<Awaited<ReturnType<typeof resolveRuntime>>>,signal:AbortSignal){
  const folder=await fs.mkdtemp(path.join(os.tmpdir(),'mediakie-bloodshot-'));
  try{
    await fs.chmod(folder,0o700);
    const executable=path.join(folder,'coast'),movie=path.join(folder,'Previs.mp4');
    await fs.writeFile(executable,runtime.binary,{mode:0o700,flag:'wx'});
    if(hash(await fs.readFile(executable))!==digest)throw failure(failClosed,503);
    await run(executable,['--render',movie,'--size','960x540','--scale','1','--fps','24','--no-audio','--backend','ffmpeg','--crf','19','--json'],folder,signal,180_000);
    const stat=await fs.lstat(movie);
    if(!stat.isFile()||stat.size<16||stat.size>maxVideo)throw failure('Bloodshot generated an invalid preview.',502);
    const stdout=await run(runtime.ffprobe,['-v','error','-threads','2','-protocol_whitelist','file','-show_entries',
      'stream=codec_type,codec_name,width,height,pix_fmt,avg_frame_rate,nb_frames,duration:frame=best_effort_timestamp_time',
      '-of','json','-i',movie],folder,signal,15_000);
    const {streams,frames}=JSON.parse(stdout);
    const v=streams?.[0],p=bloodshotPreset;
    if(streams?.length!==1||v.codec_type!=='video'||v.codec_name!=='h264'||v.pix_fmt!=='yuv420p'||
      v.width!==p.width||v.height!==p.height||v.avg_frame_rate!=='24/1'||+v.nb_frames!==p.frames||
      Math.abs(+v.duration-p.seconds)>1e-6||frames?.length!==p.frames||
      !frames.every((f:any,i:number)=>Math.abs(+f.best_effort_timestamp_time-i/p.fps)<1e-6))
      throw failure('Bloodshot output did not match the verified preview profile.',502);
    const bytes=await fs.readFile(movie);
    if(bytes.length!==stat.size||bytes.toString('ascii',4,8)!=='ftyp')throw failure('Bloodshot generated an invalid preview.',502);
    return bytes;
  }finally{await fs.rm(folder,{recursive:true,force:true});}
}

export function installProductionBloodshot(app:Express,d:Dependencies){
  const prefix='/api/projects/:projectId/production/bloodshot';
  const guard=(req:Request,res:Response)=>{
    if(!d.desktop||res.locals.remoteAccess||res.locals.browserAccess||
      !['::1','::ffff:127.0.0.1','127.0.0.1'].includes(req.socket.remoteAddress)||
      !/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(req.headers.host||'')||
      req.get('X-MediaKie-Workshop')!=='1'||(req.method!=='GET'&&!req.is('application/json')))
      throw failure('Use Bloodshot in the local desktop app on this computer.',403);
    const id=d.projectId(req.params.projectId);
    if(!id)throw failure('Project not found.',404);
    return id;
  };
  async function scope(id:string){
    const dir=d.projectDir(id);
    const [meta,stat]=await Promise.all([
      fs.readFile(path.join(dir,'project.json'),'utf8').then(s=>JSON.parse(s)).catch(()=>null),
      fs.stat(dir).catch(()=>null),
    ]);
    if(!stat?.isDirectory()||meta?.id!==id)throw failure('Project not found.',404);
    return JSON.stringify([id,meta.createdAt,stat.ino,stat.birthtimeMs]);
  }
  const err=(res:Response,e:any)=>{if(!res.destroyed&&!res.headersSent)res.status(e.status||500).json({error:e.status?e.message:'Bloodshot preview failed.'});};
  let active:{projectId:string;controller:AbortController;done:Promise<void>}|null=null;
  let shuttingDown=false;
  app.locals.bloodshotRenderCount=()=>active?1:0;
  app.locals.bloodshotRenderingProject=(id:string)=>active?.projectId===id;
  app.locals.stopProductionBloodshot=async()=>{
    shuttingDown=true;
    const work=active;
    if(work){work.controller.abort();await work.done;}
  };
  app.get(prefix+'/status',async(req,res)=>{
    res.set('Cache-Control','no-store');
    try{const id=guard(req,res);await scope(id);res.json(await bloodshotReadiness(d));}catch(e){err(res,e);}
  });
  app.post(prefix+'/render',async(req,res)=>{
    res.set('Cache-Control','no-store');
    let finish:undefined|(()=>void);
    const controller=new AbortController();
    const onClose=()=>{if(!res.writableEnded)controller.abort();};
    res.once('close',onClose);
    try{
      const id=guard(req,res),identity=await scope(id);
      const body=req.body,proposal=body?.proposal,jobId=body?.jobId;
      if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).sort().join(',')!=='confirmed,jobId,proposal'||
        body.confirmed!==true||typeof jobId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(jobId)||
        !isBloodshotPresetProposal(proposal)||proposal.projectId!==id)
        throw failure('Review the fixed Bloodshot Coast proposal before rendering.');
      const review=async()=>{
        if(await scope(id)!==identity||!await d.verifyProposal(id,jobId,proposal)||
          !await d.lock(id,async()=>prepareBloodshotDraft(proposal,id,await d.read(id))))
          throw failure('The proposal is no longer current. Review it again.',409);
      };
      await review();
      if(shuttingDown)throw failure('Bloodshot is shutting down.',503);
      if(active||app.locals.productionEngineBusy?.()||app.locals.engineMaintenance)throw failure(busyReason,409);
      const done=new Promise<void>(resolve=>{finish=resolve;});
      active={projectId:id,controller,done};
      const runtime=await resolveRuntime(d);
      if(!runtime)throw failure(failClosed,503);
      const bytes=await render(runtime,controller.signal);
      await review();
      if(!controller.signal.aborted&&!res.destroyed)res.type('video/mp4').send(bytes);
    }catch(e){err(res,e);}
    finally{if(finish){active=null;finish();}res.off('close',onClose);}
  });
}
