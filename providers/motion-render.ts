import {randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import express,{type Express,type Request,type Response} from 'express';
import type {ProductionAsset,ProductionLibrary} from '../src/models/assets';
import {motionDimensions,applyMotion,resolveMotion,type MotionPlacement} from '../src/models/motion';
import {fpsFfmpegString,frameToSeconds,type SequenceFps} from '../src/models/timebase';
import {sequenceIdentity} from '../src/models/namedSequences';
import {validateStudio} from '../src/models/production';
import {findMediaBinary} from './media-audio';

type Dependencies={
  route:(handler:(req:Request,res:Response,id:string)=>Promise<unknown>)=>(req:Request,res:Response)=>Promise<void>;
  reconcile:(id:string)=>Promise<ProductionLibrary>;
  write:(id:string,data:ProductionLibrary)=>Promise<void>;
  lock:<T>(id:string,task:()=>Promise<T>)=>Promise<T>;
  scratch?:()=>string|undefined;
  libraryDir:(id:string)=>string;
  libraryUrl:(id:string,name:string)=>string;
};
type Job=MotionPlacement&{
  token:string;project:string;revision:number;dir:string;width:number;height:number;fps:SequenceFps;
  frames:number;received:number;bytes:number;controller:AbortController;timer?:NodeJS.Timeout;
  busy:boolean;stage:'frames'|'encoded'|'saving';
};
const fail=(message:string,status=400)=>Object.assign(Error(message),{status});
const run=promisify(execFile);
const movie=(j:Job)=>path.join(j.dir,'motion.mov');
const images=(j:Job)=>path.join(j.dir,'frames.pngs');
const cap=250*1024*1024;
const magic=Buffer.from([137,80,78,71,13,10,26,10]);

// Each PNG has a big-endian length prefix. Reject extra frames, animation and
// image size changes before starting a decoder. The client never selects a path.
function unpack(body:Buffer,job:Job){
  if(!Buffer.isBuffer(body)||!body.length)throw fail('Missing Motion frames.');
  const parts:Buffer[]=[];
  for(let i=0;i<body.length;){
    if(i+4>body.length||parts.length>=12||job.received+parts.length>=job.frames)throw fail('Invalid Motion batch.');
    const n=body.readUInt32BE(i);
    i+=4;
    if(n<57||n>4*1024*1024||i+n>body.length)throw fail('Incomplete Motion frame.');
    const p=body.subarray(i,i+n);
    i+=n;
    if(!p.subarray(0,8).equals(magic)||p.readUInt32BE(8)!==13||p.toString('ascii',12,16)!=='IHDR'||
       p.readUInt32BE(16)!==job.width||p.readUInt32BE(20)!==job.height||p[24]!==8||p[25]!==6)
      throw fail('Expected a transparent PNG at the Motion frame size.');
    let data=false,ended=false;
    for(let k=8;k<p.length;){
      if(k+12>p.length)throw fail('Invalid Motion frame.');
      const key=p.toString('ascii',k+4,k+8);
      const next=k+12+p.readUInt32BE(k);
      if(next>p.length||key==='acTL'||key==='IHDR'&&k!==8||key==='IEND'&&next!==p.length)throw fail('Invalid Motion frame.');
      if(key==='IDAT')data=true;
      if(key==='IEND')ended=true;
      k=next;
    }
    if(!data||!ended)throw fail('Incomplete Motion frame.');
    parts.push(p);
  }
  return parts;
}

async function encode(j:Job){
  const options={timeout:240_000,signal:j.controller.signal,maxBuffer:256*1024};
  const rate=fpsFfmpegString(j.fps);
  try{
    await run(await findMediaBinary('ffmpeg'),[
      '-nostdin','-loglevel','error','-xerror','-protocol_whitelist','file,pipe',
      '-f','image2pipe','-framerate',rate,'-c:v','png','-i',images(j),'-an',
      '-c:v','prores_ks','-profile:v','4444','-pix_fmt','yuva444p10le','-alpha_bits','16',
      '-threads','4','-fs',String(cap),movie(j),
    ],options);
    const {stdout}=await run(await findMediaBinary('ffprobe'),[
      '-v','error','-protocol_whitelist','file,pipe','-count_frames','-show_streams','-of','json',movie(j),
    ],options);
    const {streams}=JSON.parse(stdout),v=streams?.[0];
    if(streams?.length!==1||v.codec_name!=='prores'||!v.pix_fmt?.startsWith('yuva444')||
      v.width!==j.width||v.height!==j.height||Number(v.nb_read_frames)!==j.frames||
      Number(v.start_time)!==0||v.avg_frame_rate!==(rate.includes('/')?rate:rate+'/1')||(await fs.stat(movie(j))).size>cap)
      throw Error('Invalid encoded overlay.');
    await fs.unlink(images(j));
  }catch(e:any){
    if(j.controller.signal.aborted)throw fail('Motion cancelled.',409);
    if(e.code==='ENOENT')throw fail('Motion needs FFmpeg and FFprobe.',422);
    throw fail('Could not verify the Motion render. Check free space or try a shorter shot.',422);
  }
}

function check(data:ProductionLibrary,revision:number,sequenceId:string){
  if(!data.studio||data.revision!==revision||sequenceIdentity(data.studio).id!==sequenceId)
    throw fail('The edit changed. Reopen Motion and try again.',409);
  return data.studio;
}

export function installMotion(app:Express,d:Dependencies){
  const prefix='/api/projects/:projectId/motion';
  const jobs=new Map<string,Job>();
  async function remove(j:Job){
    clearTimeout(j.timer);
    jobs.delete(j.token);
    await fs.rm(j.dir,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
  }
  function expire(j:Job){
    clearTimeout(j.timer);
    j.timer=setTimeout(()=>void remove(j),180_000);
    j.timer.unref();
  }
  function find(id:string,token:string){
    const j=jobs.get(token);
    if(!j||j.project!==id)throw fail('Motion render expired. Try again.',404);
    return j;
  }
  // Check again under the shared catalog lock at publish time. Rendering and
  // cancellation do not hold that lock or publish a partial asset.
  app.post(prefix,d.route(async(req,res,id)=>{
    const {revision,sequenceId,target,cues}=req.body??{};
    const data=await d.lock(id,()=>d.reconcile(id));
    const q=check(data,revision,sequenceId).sequence;
    let placement:ReturnType<typeof resolveMotion>;
    try{placement=resolveMotion(q,target,cues);}catch(e){throw fail(e.message,422);}
    if(jobs.size>=3)throw fail('Motion render queue is full.',429);
    const dir=await fs.mkdtemp(path.join(d.scratch?.()||os.tmpdir(),'kai-motion-'));
    if(jobs.size>=3){
      await fs.rmdir(dir);
      throw fail('Motion render queue is full.',429);
    }
    const j:Job={token:randomUUID(),project:id,dir,revision,sequenceId,target,cues,...motionDimensions(q),
      fps:q.fps,frames:placement.source.frames,received:0,bytes:0,stage:'frames',busy:false,controller:new AbortController()};
    jobs.set(j.token,j);expire(j);
    if(res.destroyed)return remove(j);
    res.json({token:j.token,width:j.width,height:j.height,frames:j.frames,fps:j.fps});
  }));
  app.delete(prefix+'/:token',d.route(async(req,res,id)=>{
    const j=find(id,req.params.token);
    if(j.stage==='saving')throw fail('Motion is being saved.',409);
    j.controller.abort();
    if(!j.busy)await remove(j);
    res.json({cancelled:true});
  }));
  const step=(stage:Job['stage'],fn:(j:Job,req:Request,res:Response)=>Promise<void>)=>
    d.route(async(req,res,id)=>{
      const j=find(id,req.params.token);
      if(j.busy||j.stage!==stage)throw fail('Motion request out of order.',409);
      j.busy=true;clearTimeout(j.timer);
      try{
        await fn(j,req,res);
        if(j.controller.signal.aborted||!jobs.has(j.token))await remove(j);
        else expire(j);
      }catch(e){await remove(j);throw e;}
      finally{j.busy=false;}
    });
  app.post(prefix+'/:token/frames/:start',express.raw({type:'application/octet-stream',limit:'12mb',inflate:false}),
    step('frames',async(j,req,res)=>{
      if(req.params.start!==String(j.received))throw fail('Motion frame order changed.',409);
      const parts=unpack(req.body,j);
      j.bytes+=req.body.length;
      if(j.bytes>cap)throw fail('Shorten the Motion clip.',413);
      await fs.appendFile(images(j),Buffer.concat(parts),{mode:0o600});
      j.received+=parts.length;
      res.json({received:j.received});
    }));
  app.post(prefix+'/:token/encode',step('frames',async(j,_req,res)=>{
    if(j.received!==j.frames)throw fail('Complete the Motion clip first.',409);
    await encode(j);
    j.stage='encoded';
    res.json({encoded:true});
  }));
  app.post(prefix+'/:token/apply',step('encoded',async(j,_req,res)=>{
    const id=j.project;
    const result=await d.lock(id,async()=>{
      const data=await d.reconcile(id);
      const studio=check(data,j.revision,j.sequenceId);
      if(j.controller.signal.aborted||res.destroyed)throw fail('Motion cancelled.',409);
      j.stage='saving';
      const name=randomUUID()+'.mov';
      const file=path.join(d.libraryDir(id),name);
      const asset:ProductionAsset={
        id:'a_'+randomUUID(),name:'Motion · '+(j.cues[0].text.trim()||'Arrow').slice(0,80),kind:'video',
        role:'video',source:'imported',tags:['Motion',j.cues[0].kind],url:d.libraryUrl(id,name),createdAt:new Date().toISOString(),
        metadata:{mimeType:'video/quicktime',codec:'prores',bytes:(await fs.stat(movie(j))).size,width:j.width,height:j.height,
          duration:frameToSeconds(j.frames,j.fps),fps:j.fps},
      };
      const {sequence,clip}=applyMotion(studio.sequence,j.target,j.cues,asset.id,randomUUID());
      const next={...data,revision:data.revision+1,assets:[asset,...data.assets],studio:{...studio,sequence}};
      validateStudio(next.studio,next.assets);
      await fs.copyFile(movie(j),file,fs.constants.COPYFILE_EXCL);
      try{await d.write(id,next);}catch(e){await fs.unlink(file).catch(()=>{});throw e;}
      return {library:next,clipId:clip.id};
    });
    jobs.delete(j.token);
    res.json(result);
  }));
}
