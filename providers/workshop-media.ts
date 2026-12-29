import {promisify} from 'node:util';
import {execFile} from 'node:child_process';
import {stat} from 'node:fs/promises';
import type {ProductionAsset,ProductionSequence} from '../src/models/assets';
import {frameToSeconds,fpsFfmpegString,secondsToFrame} from '../src/models/timebase';
import {cueSpan} from '../src/models/productionSession';
import {rangeInputs} from '../src/models/sessionPlayback';
import {soundProxy} from '../src/models/soundCues';
import {compSequence} from '../src/models/takeStack';
import {mediaSamples,validSample,type SampleRequest} from '../src/models/workshopSources';
import {radioArguments} from './timeline-audio';

const run=promisify(execFile);
const bad='Check the reference source and choose a range up to two minutes.';
export type SamplePart='head'|'tail'|'movie'|'audio';
export const partType={head:'image/png',tail:'image/png',movie:'video/mp4',audio:'audio/wav'};

export function assertSelection(sample:SampleRequest,part:SamplePart){
  if(!validSample(sample)||!(part==='head'&&(sample.mode==='frame'||sample.mode==='pair')||
     part==='tail'&&sample.mode==='pair'||part==='movie'&&sample.mode==='clip'||
     part==='audio'&&(sample.mode==='sound'||sample.camera)))throw Error(bad);
}
export function v1Selection(q:ProductionSequence,p:SampleRequest,part:SamplePart){
  if(!q?.clips?.length||p.origin!=='v1'||q.fps!==p.fps)throw Error(bad);
  // Isolate the saved V1 only. No J/L audio, other tracks, titles or bundles.
  // Derive both edges from absolute frame numbers, including 30000/1001 edits.
  const all=mediaSamples(p);
  const range=p.mode==='pair'?mediaSamples({...p,...(part==='head'?{to:p.from+1}:{from:p.to-1})}):all;
  const proxy=soundProxy(q,range);
  const ids=[...new Set(compSequence(proxy).clips.map(c=>c.assetId))];
  if(!ids.length||ids.length>120)throw Error(bad);
  return {proxy,ids,range};
}
export async function renderCue(ffmpeg:string,q:ProductionSequence,p:SampleRequest,
  fileFor:(id:string)=>Promise<string>,out:string,signal:AbortSignal){
  const cue=q?.audio?.find(a=>a.id===p.id);
  if(p.origin!=='cue'||!cue||p.from<cueSpan(cue).from||p.to>cueSpan(cue).to)throw Error(bad);
  const scope={...q,clips:[],overlays:[],audio:[cue],titles:[]};
  const range=mediaSamples(p);
  const audio=rangeInputs(scope,range,'radio');
  if(!audio.length)throw Error('No audible audio in the chosen range.');
  const files=new Map<string,string>();
  for(const a of audio)if(!files.has(a.assetId))files.set(a.assetId,await fileFor(a.assetId));
  if(files.size>120)throw Error(bad);
  await run(ffmpeg,radioArguments(audio,files,range,out,scope),{signal,timeout:120000});
  return [...files.keys()];
}

// A library source can be scrubbed natively, but always extract server-side:
// WebKit seeking can land a frame early and canvas may capture the poster.
export async function renderLibrarySample(ffmpeg:string,file:string,a:ProductionAsset,p:SampleRequest,
  part:SamplePart,out:string,signal:AbortSignal){
  assertSelection(p,part);
  if(!a||p.origin!=='library'||p.id!==a.id||a.kind!==(p.mode==='sound'?'audio':'video'))throw Error(bad);
  const {from,to}=mediaSamples(p),duration=a.metadata?.duration;
  if(duration&&(p.mode==='sound'?to>Math.round(duration*48000):p.to>secondsToFrame(duration,p.fps)))throw Error(bad);
  const args=['-hide_banner','-nostdin','-v','error','-threads','2','-filter_threads','2','-protocol_whitelist','file,pipe'];
  if(part==='audio'){
    const start=Math.max(0,from-48000);
    const filter='aresample=48000,atrim=start_sample='+(from-start)+':end_sample='+(to-start)+',asetpts=PTS-STARTPTS';
    args.push('-ss',(start/48000).toFixed(9),'-i',file,'-map','0:a:0','-vn','-af',filter,
      '-ac','2','-ar','48000','-c:a','pcm_s16le');
  }else{
    const first=part==='tail'?p.to-1:p.from;
    const count=part==='movie'?p.to-p.from:1;
    const seek=Math.max(0,first-60);
    const filter=['fps='+fpsFfmpegString(p.fps)+':start_time=0','trim=start_frame='+(first-seek)+':end_frame='+(first-seek+count),
      'setpts=PTS-STARTPTS',"scale='min(1920,iw)':'min(1920,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2"].join(',');
    args.push('-ss',frameToSeconds(seek,p.fps).toFixed(9),'-i',file,'-map','0:v:0','-an','-vf',filter,'-frames:v',String(count));
    if(part==='movie')args.push('-c:v','libx264','-threads','2','-pix_fmt','yuv420p','-crf','19','-preset','veryfast','-movflags','+faststart');
  }
  args.push('-map_metadata','-1','-map_chapters','-1',out);
  try{
    await run(ffmpeg,args,{signal,timeout:150000});
    const {size}=await stat(out);
    if(size<32)throw Error(bad);
  }catch{
    throw Error(part==='audio'&&p.camera?'No camera audio track in the selected range.':'No media at this time. Check the file and the selected range.');
  }
}
