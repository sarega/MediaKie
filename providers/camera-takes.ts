import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createHash,randomUUID} from 'node:crypto';
import {mkdtemp,rm,readFile,writeFile,copyFile,stat,unlink} from 'node:fs/promises';
import {constants} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import express,{type Request,type Response,type Express} from 'express';
import type {ProductionAsset,ProductionLibrary} from '../src/models/assets';
import {getSequenceById,updateSequenceById} from '../src/models/storyHierarchy';
import {SUPPORTED_FPS} from '../src/models/timebase';
import {cameraInBin,cameraMaxBytes,type CameraSlate} from '../src/models/cameraTake';
import {cameraProblem,type CameraEdit} from '../src/models/cameraTiming';
import {findMediaBinary} from './media-audio';

const run=promisify(execFile);
const fail=(message:string,status=400):never=>{throw Object.assign(Error(message),{status});};
export type CameraDependencies={
  projectId:(raw:unknown)=>string; projectDir:(id:string)=>string;
  libraryDir:(id:string)=>string;libraryUrl:(id:string,name:string)=>string;
  lock:<T>(id:string,fn:()=>Promise<T>)=>Promise<T>;
  reconcile:(id:string)=>Promise<ProductionLibrary>;
  write:(id:string,data:ProductionLibrary)=>Promise<void>;
};

export function localCameraRequest(req:Request,res:Response){
  return !res.locals.remoteAccess && !res.locals.browserAccess &&
    ['127.0.0.1','::ffff:127.0.0.1','::1'].includes(req.socket.remoteAddress) &&
    /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(req.headers.host||'') &&
    req.get('X-MediaKie-Camera')==='1';
}
export function cameraError(res:Response,e:any){
  const status=Number.isInteger(e?.status)&&e.status>=400&&e.status<600?e.status:500;
  res.status(status).json({error:status===413?'Media exceeds the 250 MB import limit':
    status<500?e.message:'Could not save the take. Check available disk space and try again.'});
}

export function parseSlate(header:string):CameraSlate{
  let v:any;
  try{v=JSON.parse(decodeURIComponent(header));}catch{}
  const key=(s:any)=>typeof s==='string'&&s.length>0&&s.length<=100&&!/[\u0000-\u001f]/.test(s);
  if(!v||typeof v.id!=='string'||!/^[a-f0-9-]{36}$/.test(v.id)||!key(v.sequenceId)||
    !Number.isSafeInteger(v.anchorFrame)||v.anchorFrame<0||v.anchorFrame>v.fps*86400||
    !SUPPORTED_FPS.includes(v.fps)||![30,45].includes(v.limit)||!['phone','camera','import'].includes(v.source)||
    typeof v.startedAt!=='string'||!Number.isFinite(Date.parse(v.startedAt))||v.cueId!==undefined&&!key(v.cueId)||
    v.cueStart!==undefined&&(!v.cueId||!Number.isFinite(v.cueStart)||v.cueStart<0)||
    !Array.isArray(v.gaps)||v.gaps.length>24||v.gaps.some((g:any)=>!g||!Number.isInteger(g.startMs)||
      !Number.isInteger(g.endMs)||g.startMs<0||g.endMs<=g.startMs||g.endMs>60000))
    fail('Invalid camera take.');
  const details:Partial<CameraSlate>={};
  if(v.hybrid===true){
    if(v.source!=='phone')fail('Invalid camera take.');
    details.hybrid=true;
  }
  if(v.cueAssetId!==undefined){
    if(!v.cueId||!key(v.cueAssetId)||!(v.cueRate>0&&v.cueRate<=100)||!Number.isFinite(v.cueRate))fail('Invalid camera take.');
    details.cueAssetId=v.cueAssetId;details.cueRate=v.cueRate;
  }
  for(const key of ['rangeFrames','elapsedMs','guideDelayMs','dropped','rttMs'] as const){
    if(v[key]===undefined)continue;
    if(!Number.isSafeInteger(v[key])||v[key]<0||v[key]>1000000||
      key==='rangeFrames'&&(v[key]<1||v[key]>Math.ceil(v.fps*v.limit)))fail('Invalid camera take.');
    details[key]=v[key];
  }
  return {...details,id:v.id,sequenceId:v.sequenceId,fps:v.fps,anchorFrame:v.anchorFrame,source:v.source,limit:v.limit,
    startedAt:new Date(v.startedAt).toISOString(),...(v.cueId?{cueId:v.cueId}:{}),interrupted:v.interrupted===true,
    ...(v.cueStart!==undefined?{cueStart:v.cueStart}:{}),
    gaps:v.gaps.map(({startMs,endMs})=>({startMs,endMs}))};
}

const digest=(bytes:Buffer)=>createHash('sha256').update(bytes).digest('hex');
const mediaArgs=(webm:boolean)=>['-protocol_whitelist','file,pipe','-f',webm?'matroska':'mov'];
export async function inspectCameraMedia(file:string,webm:boolean){
  const {stdout}=await run(await findMediaBinary('ffprobe'),['-v','error',...mediaArgs(webm),
    '-show_entries','stream=codec_type,codec_name,width,height,avg_frame_rate,duration:stream_disposition=attached_pic:stream_side_data=rotation:format=duration',
    '-of','json',file],{timeout:15000,maxBuffer:128*1024});
  const info=JSON.parse(stdout);
  const v=info.streams?.find((s:any)=>s.codec_type==='video'&&!s.disposition?.attached_pic);
  if(!v||!(v.width>=2&&v.height>=2&&v.width<=8192&&v.height<=8192&&v.width*v.height<=34e6))
    fail('Choose a playable MP4, MOV or WebM video.');
  const [a,b]=String(v.avg_frame_rate).split('/').map(Number);
  const turned=Math.abs(Number(v.side_data_list?.find((item:any)=>item.rotation)?.rotation))%180===90;
  const duration=Number(info.format?.duration??v.duration);
  const sound=info.streams.find((s:any)=>s.codec_type==='audio');
  return {audio:!!sound,soundCodec:sound?.codec_name,duration,codec:v.codec_name,
    width:turned?v.height:v.width,height:turned?v.width:v.height,...(a/b>0&&a/b<500?{fps:a/b}:{})};
}

// Retain imported masters byte-for-byte. Live browser recordings often omit
// duration, so finalize the container before exposing it to the editor.
async function prepare(bytes:Buffer,slate:CameraSlate,dir:string,mime:string){
  const webm=bytes.length>4&&bytes.readUInt32BE(0)===0x1a45dfa3;
  if(!webm && !['ftyp','moov','wide','mdat','free'].includes(bytes.toString('ascii',4,8)))
    fail('Choose a playable MP4, MOV or WebM video.');
  let ext=webm?'webm':mime==='video/quicktime'?'mov':'mp4';
  let file=join(dir,'input.'+ext);
  await writeFile(file,bytes,{flag:'wx'});
  try{
    let info=await inspectCameraMedia(file,webm);
    if(slate.source!=='import'){
      const target=join(dir,'take.mp4');
      const transcode=webm||info.codec!=='h264';
      await run(await findMediaBinary('ffmpeg'),['-v','error','-nostdin',...mediaArgs(webm),'-i',file,
        '-map','0:V:0','-map','0:a:0?','-t',String(slate.limit),'-map_metadata','-1',
        ...(transcode?['-c:v','libx264','-preset','veryfast','-crf','18','-pix_fmt','yuv420p','-vf','pad=ceil(iw/2)*2:ceil(ih/2)*2']:
          ['-c:v','copy']),...(info.soundCodec==='aac'?['-c:a','copy']:['-c:a','aac','-b:a','192k']),
        '-movflags','+faststart',target],{timeout:125000,maxBuffer:128*1024});
      file=target;ext='mp4';info=await inspectCameraMedia(file,false);
    }
    const size=(await stat(file)).size;
    if(size>cameraMaxBytes)fail('Media exceeds the 250 MB import limit',413);
    if(!Number.isFinite(info.duration)||info.duration*slate.fps<1||info.duration>86400||
       slate.source!=='import'&&info.duration>slate.limit+0.5)fail('Choose a playable MP4, MOV or WebM video.');
    const {audio,soundCodec,...props}=info;
    return {file,ext,audio,metadata:{...props,bytes:size,mimeType:ext==='mov'?'video/quicktime':'video/'+ext},
      contentDigest:slate.source==='import'?digest(bytes):digest(await readFile(file))};
  }catch(e){if(e.status)throw e;fail('Could not read this video. Keep the source and try a different format.');}
}

export function installCameraTakes(app:Express,d:CameraDependencies){
  const route='/api/projects/:projectId/camera-takes';
  app.post(route+'/timing',async(req,res)=>{
    if(!localCameraRequest(req,res)||!req.is('application/json'))return res.sendStatus(403);
    try{
      const project=d.projectId(req.params.projectId);
      const {id,version,edit}=req.body??{};
      if(!project||typeof id!=='string'||!edit||typeof edit!=='object'||Array.isArray(edit))fail('Check the source and track timing.');
      const result=await d.lock(project,async()=>{
        const data=await d.reconcile(project);
        const asset=data.assets.find(a=>a.cameraTake?.id===id),take=asset?.cameraTake;
        const scene=take&&data.studio&&getSequenceById(data.studio,take.sequenceId);
        if(!asset||!scene)fail('Return to the original sequence to use this take.',409);
        if(version!==(take.editVersion??0))fail('This take changed. Reopen it to review the new settings.',409);
        const keys:(keyof CameraEdit)[]=['angle','inFrame','outFrame','leadFrames','offsetFrames','zeroFrame',
          'cueId','cueAssetId','cueStart','cueRate','lockCue','cameraSound','favorite','reviewed'];
        const value=Object.fromEntries(keys.map(k=>[k,edit[k]])) as CameraEdit;
        const issue=cameraProblem(asset,value,data.assets,scene.sequence);
        if(issue)fail(issue);
        const updated={...asset,cameraTake:{...take,edit:value,editVersion:version+1}};
        const next={...data,revision:data.revision+1,assets:data.assets.map(a=>a===asset?updated:a)};
        await d.write(project,next);return next;
      });
      res.set('Cache-Control','no-store').json(result);
    }catch(e){cameraError(res,e);}
  });
  app.post(route,(req,res,next)=>{
    if(!localCameraRequest(req,res))return res.sendStatus(403);
    if(!req.is(['video/mp4','video/webm','video/quicktime']))return res.sendStatus(415);
    next();
  },express.raw({type:'video/*',limit:cameraMaxBytes,inflate:false}),async(req,res)=>{
    let dir='';
    try{
      const project=d.projectId(req.params.projectId);
      if(!project||!Buffer.isBuffer(req.body)||!req.body.length)fail('Invalid camera take.');
      const slate=parseSlate(req.get('X-Camera-Slate'));
      const key=d.projectDir(project);
      const identity=async()=>{const s=await stat(key);return [s.ino,s.birthtimeMs].join('-');};
      const original=await identity();
      const requestDigest=digest(req.body);
      let label='';
      try{label=decodeURIComponent(req.get('X-File-Name')||'').replace(/[\x00-\x1F/\\]/g,' ').trim().slice(0,160);}catch{}
      dir=await mkdtemp(join(tmpdir(),'mk-camera-take-'));
      const result=await prepare(req.body,slate,dir,req.get('content-type')?.split(';')[0]);
      const saved=await d.lock(project,async()=>{
        if(await identity()!==original)fail('The project changed. Save the take and reopen the project.',409);
        const data=await d.reconcile(project);
        const existing=data.assets.find(a=>a.cameraTake?.id===slate.id);
        if(existing){
          const take=existing.cameraTake;
          const recovered=take.master?.only&&slate.hybrid&&take.hybrid;
          if(!recovered&&take.inputDigest!==requestDigest||take.sequenceId!==slate.sequenceId||take.source!==slate.source||
            take.anchorFrame!==slate.anchorFrame||take.fps!==slate.fps||take.limit!==slate.limit||
            !!take.hybrid!==!!slate.hybrid||take.cueId!==slate.cueId||take.cueStart!==slate.cueStart||take.startedAt!==slate.startedAt)
            fail('This recording ID is already in use.',409);
          return data;
        }
        const scene=data.studio&&getSequenceById(data.studio,slate.sequenceId);
        if(!scene||scene.sequence.fps!==slate.fps)fail('Return to the original sequence to use this take.',409);
        const filename=randomUUID()+'.'+result.ext;
        const number=1+data.assets.filter(a=>a.cameraTake?.sequenceId===slate.sequenceId).length;
        const localTime=new Date(slate.startedAt).toTimeString().slice(0,8);
        const asset:ProductionAsset={id:'a_'+randomUUID(),kind:'video',role:'video',source:'imported',createdAt:new Date().toISOString(),
          tags:['Camera',slate.source],url:d.libraryUrl(project,filename),metadata:result.metadata,
          name:label||'Take '+String(number).padStart(2,'0')+' · '+localTime,
          contentDigest:result.contentDigest,cameraTake:{...slate,inputDigest:requestDigest,audio:result.audio}};
        const q=cameraInBin(scene.sequence,asset.id);
        const next={...data,revision:data.revision+1,assets:[asset,...data.assets],
          studio:q===scene.sequence?data.studio:updateSequenceById(data.studio,slate.sequenceId,q)};
        const destination=join(d.libraryDir(project),filename);
        await copyFile(result.file,destination,constants.COPYFILE_EXCL);
        try{await d.write(project,next);}catch(e){await unlink(destination).catch(()=>{});throw e;}
        return next;
      });
      res.set('Cache-Control','no-store').json(saved);
    }catch(e){cameraError(res,e);}finally{if(dir)await rm(dir,{force:true,recursive:true}).catch(()=>{});}
  });
  app.use(route,(err:any,_req:Request,res:Response,_next:any)=>cameraError(res,err));
}
