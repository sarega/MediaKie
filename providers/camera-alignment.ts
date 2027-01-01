import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {findMediaBinary} from './media-audio';
import type {CameraClock,CameraCheck} from '../src/models/cameraTiming';

const run=promisify(execFile);
const area=24*16;
type Frames={clock:CameraClock; pts:number[]; pixels:Buffer; duration:number};
const median=(v:number[])=>[...v].sort((a,b)=>a-b)[v.length>>1];

// Camera recorders may emit VFR or start audio before video. Keep decoded
// display timestamps relative to the file clock, never frameCount / nominalFPS.
export async function inspectCameraFrames(path:string,webm=false):Promise<Frames>{
  const format=['-protocol_whitelist','file,pipe','-f',webm?'matroska':'mov'];
  const {stdout}=await run(await findMediaBinary('ffprobe'),['-v','error',...format,
    '-read_intervals','%+53','-select_streams','V:0','-show_entries',
    'format=start_time:frame=best_effort_timestamp_time,duration_time,pkt_duration_time',
    '-of','json',path],{timeout:70000,maxBuffer:3*1024*1024});
  const info=JSON.parse(stdout);
  const start=Number(info.format?.start_time)||0;
  const pts:number[]=(info.frames??[]).map((f:any)=>Number(f.best_effort_timestamp_time)-start);
  if(!pts.length||pts.length>8000||pts.some((t,i)=>!Number.isFinite(t)||t< -0.1||i&&t<=pts[i-1]))
    throw Error('Cannot establish a frame clock.');
  const steps=pts.slice(1).map((t,i)=>t-pts[i]);
  const step=median(steps)||1/30;
  const last=info.frames.at(-1);
  const duration=pts.at(-1)+(Number(last.duration_time??last.pkt_duration_time)||step);
  const clock={frames:pts.length,firstMs:Math.round(pts[0]*1000),lastMs:Math.round(pts.at(-1)*1000),
    maxGapMs:Math.round(1000*Math.max(step,...steps)),variable:steps.some(s=>Math.abs(s-step)>0.002)};
  const {stdout:pixels}=await run(await findMediaBinary('ffmpeg'),['-v','error','-nostdin',...format,'-i',path,
    '-map','0:V:0','-an','-t','53','-vf','scale=24:16:flags=area,format=gray','-fps_mode','passthrough','-frames:v','8000',
    '-f','rawvideo','pipe:1'],{encoding:'buffer',timeout:70000,maxBuffer:area*8001});
  if(pixels.length!==area*pts.length)throw Error('Incomplete frame clock.');
  return {pts,clock,pixels,duration};
}
function nearest(pts:number[],time:number){
  let start=0,end=pts.length-1;
  while(start<end){
    const mid=(start+end)>>1;
    if(pts[mid]<time)start=mid+1;else end=mid;
  }
  return start>0&&time-pts[start-1]<pts[start]-time?start-1:start;
}
function distance(a:Frames,i:number,b:Frames,j:number){
  let total=0;
  for(let k=0;k<area;k++)total+=Math.abs(a.pixels[i*area+k]-b.pixels[j*area+k]);
  return total/area;
}

// Compare neighborhoods, not single frames. A still shot, repeated motion
// or a tie between distinct offsets cannot certify a one-frame match.
function match(live:Frames,phone:Frames,seconds:number,hint:number){
  const index=nearest(live.pts,seconds),at=live.pts[index];
  const samples=[...new Set(Array.from({length:11},(_,k)=>nearest(live.pts,at+(k-5)*0.047)))];
  const scores:{offset:number;score:number}[]=[];
  for(const t of phone.pts){
    const offset=t-at;
    if(Math.abs(offset-hint)>1.5)continue;
    let score=0;
    for(const i of samples)score+=distance(live,i,phone,nearest(phone.pts,live.pts[i]+offset));
    scores.push({offset,score:score/samples.length});
  }
  scores.sort((a,b)=>a.score-b.score);
  const best=scores[0];
  const other=best&&scores.find(v=>Math.abs(v.offset-best.offset)>=0.13);
  const motion=median(samples.map(i=>distance(live,i,live,index)));
  const reliable=!!(other&&samples.length>=5&&motion>0.8&&best.score<14&&other.score>best.score*1.08+0.35);
  return {at,offset:best?.offset??hint,reliable};
}

export function compareCameraFrames(live:Frames|undefined,phone:Frames|undefined,hintMs:number,fps:number,interrupted:boolean){
  const hint=hintMs/1000;
  const tests=live&&phone?[0.1,0.5,0.9].map(f=>match(live,phone,live.duration*f,hint)):[];
  const estimates=tests.filter(p=>p.reliable).map(p=>p.offset);
  const leadFrames=Math.round((estimates.length===3?median(estimates):hint)*fps);
  const checks:CameraCheck[]=tests.map(p=>({at:Math.round(p.at*fps),
    deltaFrames:Math.round(p.offset*fps)-leadFrames,reliable:p.reliable}));
  const tail=phone&&live?phone.duration-live.duration-leadFrames/fps:0;
  const matched=!!(live&&phone&&!interrupted&&live.duration>=1&&leadFrames>=0&&
    Math.max(live.clock.maxGapMs,phone.clock.maxGapMs)<=Math.max(125,3000/fps)&&
    tail>=-0.001&&tail<1.8&&checks.length===3&&checks.every(p=>p.reliable&&Math.abs(p.deltaFrames)<=1));
  return {leadFrames,matched,checks,live:live?.clock,phone:phone?.clock};
}
