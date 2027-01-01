import {tileQueue,type TileMetrics} from './desktop-tiles';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const run=promisify(execFile);
export const ffmpeg=async()=>process.env.FFMPEG_PATH || (await fs.access('/opt/homebrew/bin/ffmpeg').then(()=>'/opt/homebrew/bin/ffmpeg').catch(()=>'ffmpeg'));
async function videoKey(source:string,mode:string) {
 const stat=await fs.stat(source);
 if(!stat.isFile() || !(mode.startsWith('pool-image-')?/\.(png|jpg|jpeg|gif|webp|avif|bmp|heic|heif|tiff?)$/i:/\.(mp4|mov|webm|avi|mkv|m4v)$/i).test(source))throw new Error('Unsupported local video');
 return createHash('sha256').update(`${source}:${stat.size}:${stat.mtimeMs}${mode==='poster'?'':':'+mode}`).digest('hex');
}

// Separate poster and timestamp caches. Bound concurrent ffmpeg work on laptop CPUs.
export function createThumbnailer(cacheDirectory:string,metrics?:TileMetrics) {
 const pending=new Map<string,Promise<string>>();
 let queue=Promise.resolve();
 const tiles=tileQueue(cacheDirectory,ffmpeg,metrics);
 const subscribers=new Map<string,Set<()=>boolean>>();
 return async (source:string,time?:number,tile:boolean|'frame'=false,live=()=>true,review=false,poolWidth?:192|480) => {
  if(time!==undefined&&(!Number.isFinite(time)||time<0||time>3600))throw new Error('Invalid frame time');
  const stamp=time===undefined?undefined:Math.round(time*1e6)/1e6;
  const still=!!poolWidth&&/\.(png|jpeg|jpg|gif|webp|avif|bmp|heic|heif|tiff?)$/i.test(source);
  const key=await videoKey(source,poolWidth?'pool-'+(still?'image-':'video-')+poolWidth:stamp===undefined?'poster':review?'cut-v1:'+stamp:tile==='frame'?'tile-pts-v1:'+stamp:tile?'tile-v1:'+stamp:`frame-v1:${stamp}`);
  const extension=review||still?'png':'jpg';
  const target=path.join(cacheDirectory,`${key}.${extension}`);
  if(tile&&metrics)metrics.requested++;
  const joinPending=()=>{if(tile&&metrics)metrics.joined++;subscribers.get(key)?.add(live);return pending.get(key)!;};
  if(pending.has(key))return joinPending();
  try {await fs.access(target);if(tile&&metrics)metrics.hit++;return target;} catch {}
  if(pending.has(key))return joinPending();
  if(pending.size>=128)throw new Error('Frame preview queue busy');
  if(tile&&stamp!==undefined){
    const listeners=new Set([live]);subscribers.set(key,listeners);
    const promise=tiles(source,target,stamp,()=>Array.from(listeners).some(test=>test()),tile==='frame');
    pending.set(key,promise);
    try{return await promise;}finally{pending.delete(key);subscribers.delete(key);}
  }
  const listeners=new Set([live]);subscribers.set(key,listeners);
  const operation=queue.then(async()=>{
   if(!Array.from(listeners).some(test=>test()))throw Error('Thumbnail request closed');
   await fs.mkdir(cacheDirectory,{recursive:true});
   const binary=await ffmpeg();
   // Exact timestamp seek (no representative-frame filter). Subtract a few microseconds
   // to avoid skipping a frame at rounded fractional timestamps.
   const ss=stamp===undefined?'0.1':Math.max(0,stamp-0.00001).toFixed(6);
   const filter=poolWidth?"scale='min("+poolWidth+",iw)':'min("+poolWidth+",ih)':force_original_aspect_ratio=decrease":stamp===undefined?'thumbnail=30,scale=480:-2':review?"scale='min(1920,iw)':-2":'scale=192:-2';
   const temporary=path.join(cacheDirectory,`${key}-${randomUUID()}.${extension}`);
   try{
    await run(binary,['-nostdin','-hide_banner','-loglevel','error','-protocol_whitelist','file,pipe','-threads','1',...(still||poolWidth?[]:['-ss',ss]),'-i',source,'-frames:v','1','-filter_threads','1','-vf',filter,'-q:v','4','-y',temporary],{timeout:20000,maxBuffer:512*1024});
    await fs.rename(temporary,target);return target;
   }finally{await fs.unlink(temporary).catch(()=>{});}
  });
  queue=operation.then(()=>{},()=>{});pending.set(key,operation);
  try{return await operation;}finally{pending.delete(key);subscribers.delete(key);}
 };
}

export function createSceneAnalyzer(cacheDirectory:string) {
 const pending=new Map<string,Promise<number[]>>();
 let queue=Promise.resolve();
 return async(source:string):Promise<number[]>=>{
  const key=await videoKey(source,'scene-v1-0.30');
  const target=path.join(cacheDirectory,key+'.json');
  if(pending.has(key))return pending.get(key)!;
  try{const result=JSON.parse(await fs.readFile(target,'utf8'));if(Array.isArray(result))return result;}catch{}
  if(pending.has(key))return pending.get(key)!;
  if(pending.size>=16)throw new Error('Scene analysis queue busy');
  const operation=queue.then(async()=>{
   await fs.mkdir(cacheDirectory,{recursive:true});
   const {stderr}=await run(await ffmpeg(),['-nostdin','-hide_banner','-loglevel','info','-protocol_whitelist','file,pipe','-threads','1','-i',source,'-map','0:v:0','-an','-sn','-dn','-filter_threads','1','-vf',"scale=320:-2,select='gt(scene,0.30)',showinfo",'-f','null','-'],{timeout:120000,maxBuffer:8*1024*1024});
   const cuts=[...new Set([...stderr.matchAll(/pts_time:([\d.eE+-]+)/g)].map(match=>Number(match[1])).filter(time=>Number.isFinite(time)&&time>0&&time<=3600))].sort((a,b)=>a-b);
   await fs.writeFile(target,JSON.stringify(cuts));return cuts;
  });
  queue=operation.then(()=>{},()=>{});pending.set(key,operation);
  try{return await operation;}finally{pending.delete(key);}
 };
}

// Extract an exact full-resolution lossless PNG frame at `time` (no downscaling).
// When `options.lastFrame` is true (or when `time` is at/past EOF), uses
// `-sseof -1.5 -vf reverse -frames:v 1` to guarantee the literal final decoded
// frame of the video with zero frames skipped.
export async function extractFullResFramePng(
  source:string,
  time:number,
  flip?:{flipX?:boolean;flipY?:boolean;lastFrame?:boolean},
):Promise<{buffer:Buffer;width:number;height:number}> {
  if(!Number.isFinite(time)||time<0||time>3600)throw new Error('Invalid frame timestamp');
  const stat=await fs.stat(source);
  if(!stat.isFile()||!/\.(mp4|mov|webm|mkv|m4v)$/i.test(source))throw new Error('Unsupported local video');
  const binary=await ffmpeg();
  const baseVf=[flip?.flipX?'hflip':'',flip?.flipY?'vflip':''].filter(Boolean);
  const vfArgs=baseVf.length?['-vf',baseVf.join(',')]:[];
  const execOpts={encoding:'buffer' as const,timeout:20000,maxBuffer:64*1024*1024};

  const extractExactLastFrame=async():Promise<Buffer>=>{
    const revFilter=[...baseVf,'reverse'].join(',');
    for(const windowSec of ['-1.5','-4.0']){
      try{
        const {stdout}=await run(binary,[
          '-nostdin','-hide_banner','-loglevel','error','-protocol_whitelist','file,pipe',
          '-sseof',windowSec,'-i',source,'-vf',revFilter,'-frames:v','1',
          '-f','image2pipe','-vcodec','png','pipe:1',
        ],execOpts);
        if(stdout&&stdout.length>=24&&stdout[0]===0x89&&stdout[1]===0x50&&stdout[2]===0x4e&&stdout[3]===0x47){
          return stdout;
        }
      }catch{ /* try wider window */ }
    }
    return Buffer.alloc(0);
  };

  let stdout:Buffer=Buffer.alloc(0);
  if(flip?.lastFrame){
    stdout=await extractExactLastFrame();
  }
  if(!stdout||stdout.length<24){
    const preSeek=Math.max(0,time-1);
    const postSeek=Math.max(0,time-preSeek);
    try{
      ({stdout}=await run(binary,[
        '-nostdin','-hide_banner','-loglevel','error','-protocol_whitelist','file,pipe',
        '-ss',preSeek.toFixed(6),'-i',source,'-ss',postSeek.toFixed(6),
        '-frames:v','1',...vfArgs,'-f','image2pipe','-vcodec','png','pipe:1',
      ],execOpts));
    }catch{ stdout=Buffer.alloc(0); }
  }
  if(!stdout||stdout.length<24){
    // Requested timestamp is at or past the final frame PTS: grab the exact literal last frame.
    stdout=await extractExactLastFrame();
  }
  if(!stdout||stdout.length<24){
    ({stdout}=await run(binary,[
      '-nostdin','-hide_banner','-loglevel','error','-protocol_whitelist','file,pipe',
      '-ss','0','-i',source,'-frames:v','1',...vfArgs,'-f','image2pipe','-vcodec','png','pipe:1',
    ],execOpts));
  }
  if(!stdout||stdout.length<24||stdout[0]!==0x89||stdout[1]!==0x50||stdout[2]!==0x4e||stdout[3]!==0x47){
    throw new Error('Full-resolution frame extraction failed');
  }
  return {buffer:stdout,width:stdout.readUInt32BE(16),height:stdout.readUInt32BE(20)};
}
