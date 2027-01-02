import fs from 'node:fs/promises';
import path from 'node:path';
import type {ProductionAsset} from '../src/models/assets';
import type {EngineStore} from './engine-jobs';
import {failure,runEngine,trustedMediaTools,type Work} from './engine-worker';
import {hashFile} from './engine-files';

export type Tools=Awaited<ReturnType<typeof trustedMediaTools>>;
export const probeArgs=['-v','error','-protocol_whitelist','file,pipe','-show_streams','-show_format','-of','json'];
export const ffArgs=['-nostdin','-v','error','-xerror','-filter_threads','2','-filter_complex_threads','2'];
const mb=1024*1024;
export function encode(tools:Tools,args:string[],work:Work,timeout=120000){
  return runEngine(tools.ffmpeg,[...ffArgs,...args],work,{timeout,maxDisk:750*mb});
}
export async function validateMovie(tools:Tools,work:Work,file:string,expected:{
  width:number;height:number;rate:{num:number;den:number};frames:number;codec:'prores'|'vp9'|'h264'
}):Promise<ProductionAsset['metadata']>{
  const {width,height,rate,frames,codec}=expected;
  const bytes=(await fs.lstat(file)).size;
  if(bytes<200||bytes>250*mb)throw failure('Invalid render size.');
  const output=await runEngine(tools.ffprobe,[...probeArgs,'-count_frames','-show_entries','frame=pts',file],work,{timeout:90000});
  const {streams,format,frames:decoded}=JSON.parse(output.toString('utf8'));
  const v=streams?.[0],fps=rate.num/rate.den,duration=frames/fps;
  const [num,den]=String(v?.avg_frame_rate).split('/').map(Number);
  const [tick,base]=String(v?.time_base).split('/').map(Number);
  // WebM stores a whole-nanosecond DefaultDuration and millisecond PTS.
  // FFprobe can thus report 19001/317 for 60000/1001. Permit at most one
  // nanosecond per frame there, and verify every actual presentation tick.
  const difference=Math.abs(den*rate.num-num*rate.den);
  const rateMatches=difference===0||codec==='vp9'&&tick===1&&base===1000&&difference*1e9<=num*rate.num;
  const exactFrames=Array.isArray(decoded)&&decoded.length===frames&&
    [tick,base,num,den].every(n=>Number.isSafeInteger(n)&&n>0)&&
    decoded.every((f,i)=>f.pts===Math.round(i*rate.den*base/(rate.num*tick)));
  if(streams?.length!==1||v.codec_type!=='video'||v.width!==width||v.height!==height||
     Number(v.nb_read_frames)!==frames||v.codec_name!==codec||!rateMatches||!exactFrames||
     !(Math.abs(Number(format.duration)-duration)<.005)||
     (codec==='prores'&&(!v.pix_fmt.startsWith('yuva444')||v.profile!=='4444'))||
     (codec==='vp9'&&v.tags?.alpha_mode!=='1'&&v.tags?.ALPHA_MODE!=='1'))
    throw failure('The render has a different length, frame rate or format.');
  if(codec!=='h264'){
    // Confirm the alpha plane survives decoding, including WebM, whose default
    // FFmpeg decoder discards it. Check at most one 8-bit sample per pixel.
    const alpha=await encode(tools,[...(codec==='vp9'?['-c:v','libvpx-vp9']:[]),'-i',file,
      '-vf','alphaextract,scale=32:18:flags=area,format=gray','-f','rawvideo','pipe:1'],work);
    if(alpha.length!==frames*32*18||!alpha.some(a=>a<250)||!alpha.some(a=>a>1))throw failure('Check layer visibility and alpha.');
  }
  return {mimeType:codec==='prores'?'video/quicktime':codec==='vp9'?'video/webm':'video/mp4',
    width,height,bytes,duration,fps,codec};
}

export async function projectInput(d:EngineStore,id:string,asset:ProductionAsset,maxBytes:number){
  const file=d.resolveFile(asset.url,id);
  const root=asset.url.startsWith('/shared-library/')?path.join(d.dataDir,'shared-library','media'):d.libraryDir(id);
  if(!file||path.dirname(file)!==root||!(await fs.lstat(root)).isDirectory())throw failure('Unverified local media.');
  const digest=await hashFile(file,maxBytes);
  if(asset.contentDigest&&asset.contentDigest!==digest||asset.url.startsWith('/shared-library/')&&
    !asset.url.startsWith('/shared-library/shared_'+digest+'.'))throw failure('Source media changed.',409);
  return {id:asset.id,file,digest,kind:asset.kind};
}
export type ProjectInput=Awaited<ReturnType<typeof projectInput>>;
// Decode only ordinary, local containers. Never pass an input URL, playlist,
// concat manifest or data-supplied demuxer to a renderer.
export async function mediaInput(tools:Tools,work:Work,input:ProjectInput){
  const formats=input.kind==='image'?'png_pipe,jpeg_pipe,webp_pipe,gif':'mov,matroska,webm';
  const safe=['-protocol_whitelist','file','-format_whitelist',formats];
  const bytes=await runEngine(tools.ffprobe,['-v','error',...safe,'-show_entries','stream=codec_type,width,height,codec_name',
    '-of','json',input.file],work,{timeout:10000,limit:128*1024});
  const v=JSON.parse(bytes.toString()).streams.find((s:any)=>s.codec_type==='video');
  if(!v||!(v.width>0&&v.height>0&&v.width<=8192&&v.height<=8192&&v.width*v.height<=40000000))
    throw failure('Unsupported picture size or format.');
  return [...safe,'-threads','2'];
}
