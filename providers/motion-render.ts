import {completeExplainer,resolveExplainer,type ExplainerAction} from '../src/models/explainer';
import {validMotionMedia} from '../src/models/motionData';
import {randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import express,{type Express,type Request,type Response} from 'express';
import type {ProductionAsset,ProductionLibrary} from '../src/models/assets';
import {motionDimensions,applyMotion,resolveMotion,type MotionPlacement} from '../src/models/motion';
import {frameToAudioSample,SUPPORTED_FPS,fpsFfmpegString,frameToSeconds,type SequenceFps} from '../src/models/timebase';
import {sequenceIdentity} from '../src/models/namedSequences';
import {validateStudio} from '../src/models/production';
import {findMediaBinary} from './media-audio';

type Dependencies={
  resolveFile:(url:string,id:string)=>string|null|undefined;
  route:(handler:(req:Request,res:Response,id:string)=>Promise<unknown>)=>(req:Request,res:Response)=>Promise<void>;
  reconcile:(id:string)=>Promise<ProductionLibrary>;
  write:(id:string,data:ProductionLibrary)=>Promise<void>;
  lock:<T>(id:string,task:()=>Promise<T>)=>Promise<T>;
  scratch?:()=>string|undefined;
  libraryDir:(id:string)=>string;
  libraryUrl:(id:string,name:string)=>string;
};
type CanvasExport={title:string;width:number;height:number;fps:SequenceFps;voices:{file:string;start:number;length:number;offset:number}[]};
type Job=MotionPlacement&{
  canvas?:CanvasExport;
  task?:ExplainerAction;token:string;project:string;revision:number;dir:string;width:number;height:number;fps:SequenceFps;
  frames:number;received:number;bytes:number;controller:AbortController;timer?:NodeJS.Timeout;
  busy:boolean;stage:'frames'|'encoded'|'saving';
};
const fail=(message:string,status=400)=>Object.assign(Error(message),{status});
const run=promisify(execFile);
const movie=(j:Job)=>path.join(j.dir,j.canvas||j.task?.plate?'plate.mp4':'motion.mov');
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
  const voices=j.canvas?.voices??[];
  const audio=voices.length?[
    ...voices.flatMap(v=>['-protocol_whitelist','file,pipe','-i',v.file]),
    '-filter_complex',voices.map((v,i)=>
      '['+(i+1)+':a:0]aresample=48000,atrim=start_sample='+v.offset+':end_sample='+(v.offset+v.length)+',asetpts=PTS-STARTPTS,adelay='+v.start+'S:all=1[a'+i+']'
    ).join(';')+';'+voices.map((_,i)=>'[a'+i+']').join('')+'amix=inputs='+voices.length+':normalize=0,apad=whole_len='+frameToAudioSample(j.frames,j.fps)+'[voice]',
    '-map','0:v:0','-map','[voice]','-c:a','aac','-b:a','192k'
  ]:['-an'];
  try{
    await run(await findMediaBinary('ffmpeg'),[
      '-nostdin','-loglevel','error','-xerror','-protocol_whitelist','file,pipe',
      '-f','image2pipe','-framerate',rate,'-c:v','png','-i',images(j),...audio,
      ...(j.canvas||j.task?.plate?['-c:v','libx264','-preset','fast','-crf','16','-pix_fmt','yuv420p','-movflags','+faststart']:
        ['-c:v','prores_ks','-profile:v','4444','-pix_fmt','yuva444p10le','-alpha_bits','16']),
      '-threads','4','-fs',String(cap),movie(j),
    ],options);
    const {stdout}=await run(await findMediaBinary('ffprobe'),[
      '-v','error','-protocol_whitelist','file,pipe','-count_frames','-show_streams','-of','json',movie(j),
    ],options);
    const {streams}=JSON.parse(stdout),v=streams?.[0];
    if(streams?.length!==(voices.length?2:1)||voices.length&&streams[1]?.codec_name!=='aac'||(j.canvas||j.task?.plate?v.codec_name!=='h264'||v.pix_fmt!=='yuv420p':
      v.codec_name!=='prores'||!v.pix_fmt?.startsWith('yuva444'))||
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
    const {revision,sequenceId,target,actionId}=req.body??{};
    const data=await d.lock(id,()=>d.reconcile(id));
    // Standalone canvas jobs may only add a movie. No timeline or editor state is required.
    const standalone=req.body?.canvas!==undefined;
    const q=standalone?undefined:check(data,revision,sequenceId).sequence;
    let canvas:CanvasExport;
    let task:ExplainerAction,frames:number,cues=req.body?.cues;
    try{
      if(standalone){
        const {title,shots,width,height,fps}=req.body.canvas;
        if(!SUPPORTED_FPS.includes(fps)||![width,height].every(n=>Number.isInteger(n)&&n>=2&&n<=1920&&n%2===0)||
           req.headers['x-mediakie-workshop']!=='1'||revision!==data.revision||
           Object.keys(req.body).some(k=>!['revision','canvas'].includes(k))||
           typeof title!=='string'||!title.trim()||title.length>120||/[\x00-\x1f]/.test(title)||
           !Array.isArray(shots)||!shots.length||shots.length>24)throw Error('Invalid canvas export.');
        canvas={title,width,height,fps,voices:[]};frames=0;cues=[];
        for(const shot of shots){
          if(!Number.isInteger(shot.frames)||shot.frames<1||shot.frames>Math.round(12*fps))throw Error('Invalid shot duration.');
          if(shot.voice!==undefined){
            const asset=data.assets.find(a=>a.kind==='audio'&&a.id===shot.voice);
            const file=asset&&d.resolveFile(asset.url,id);
            if(!file||!(await fs.lstat(file)).isFile())throw Error('Narration unavailable.');
            if(!Number.isSafeInteger(shot.offset)||shot.offset<0||shot.offset>4147200000)throw Error('Invalid audio offset.');
            const start=frameToAudioSample(frames,fps);
            canvas.voices.push({file,start,length:frameToAudioSample(frames+shot.frames,fps)-start,offset:shot.offset});
          }
          frames+=shot.frames;
        }
      }else if(actionId!==undefined){
        if(typeof actionId!=='string'||Object.keys(req.body).some(k=>!['revision','sequenceId','actionId'].includes(k)))
          throw Error('Invalid Motion request.');
        // Resolve the next approved row from disk. No client-supplied destination,
        // path, cue override or skipped receipt is accepted in queue mode.
        task=resolveExplainer(data.studio,actionId).task;
        frames=task.row.frames;
        cues=task.row.cues;
      }else frames=resolveMotion(q,target,cues).source.frames;
    }catch(e){throw fail(e.message,422);}
    if(!validMotionMedia(cues,new Map(data.assets.map(a=>[a.id,a]))))throw fail('Check Motion reference media.',422);
    if(jobs.size>=3)throw fail('Motion render queue is full.',429);
    const dir=await fs.mkdtemp(path.join(d.scratch?.()||os.tmpdir(),'kai-motion-'));
    if(jobs.size>=3){
      await fs.rmdir(dir);
      throw fail('Motion render queue is full.',429);
    }
    const j:Job={token:randomUUID(),project:id,dir,revision,sequenceId,target,cues,canvas,...(canvas?{width:canvas.width,height:canvas.height}:motionDimensions(q)),
      fps:canvas?canvas.fps:q.fps,frames,task,received:0,bytes:0,stage:'frames',busy:false,controller:new AbortController()};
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
      if(j.canvas&&j.revision!==data.revision)throw fail('The project changed. Export again.',409);
      const studio=j.canvas?data.studio:check(data,j.revision,j.sequenceId);
      if(j.controller.signal.aborted||res.destroyed)throw fail('Motion cancelled.',409);
      j.stage='saving';
      const plate=!!j.canvas||j.task?.plate;
      const name=randomUUID()+(plate?'.mp4':'.mov');
      const file=path.join(d.libraryDir(id),name);
      const caption=j.canvas?j.canvas.title:plate?j.task.row.title:j.cues[0].text.trim()||'Arrow';
      const asset:ProductionAsset={
        id:'a_'+randomUUID(),name:(plate?'Explainer · ':'Motion · ')+caption.slice(0,80),kind:'video',
        role:'video',source:'imported',tags:j.canvas?['Explainer','Canvas']:plate?['Explainer',j.task.row.picture.kind]:['Motion',j.cues[0].kind],
        url:d.libraryUrl(id,name),createdAt:new Date().toISOString(),
        metadata:{mimeType:plate?'video/mp4':'video/quicktime',codec:plate?'h264':'prores',
          bytes:(await fs.stat(movie(j))).size,width:j.width,height:j.height,duration:frameToSeconds(j.frames,j.fps),fps:j.fps},
      };
      const placed=j.canvas||j.task?undefined:applyMotion(studio.sequence,j.target,j.cues,asset.id,randomUUID());
      const updated=j.canvas?studio:j.task?completeExplainer(studio,j.task.id,asset.id):{...studio,sequence:placed.sequence};
      const next={...data,revision:data.revision+1,assets:[asset,...data.assets],studio:updated};
      if(next.studio)validateStudio(next.studio,next.assets);
      await fs.copyFile(movie(j),file,fs.constants.COPYFILE_EXCL);
      try{await d.write(id,next);}catch(e){await fs.unlink(file).catch(()=>{});throw e;}
      return {library:next,clipId:j.canvas?asset.id:j.task?.id??placed.clip.id};
    });
    jobs.delete(j.token);
    res.json(result);
  }));
}
