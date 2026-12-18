import {createLocalId} from '../lib/localId';
import type {SequenceClip} from './assets';

export function timelineTimecode(time:number,fps?:number) {
  const value=Math.max(0,Number.isFinite(time)?time:0);
  const frames=fps?Math.floor(value*fps+1e-6):0;
  const seconds=fps?Math.floor(frames/fps):Math.floor(value);
  const base=`${String(Math.floor(seconds/60)).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`;
  return fps?`${base}:${String(frames%fps).padStart(2,'0')}`:base;
}
export function timelineRuler(duration:number,zoom:number,fps?:number,viewport?:{left:number;width:number}) {
  if(fps&&viewport){
    const frames=[...[1,2,3,5,6,10,12,15].filter(n=>n<fps),...[1,2,5,10,15,30,60,120,300,600].map(n=>n*fps)];
    const step=(frames.find(n=>n/fps*zoom>=70)||fps*600)/fps;
    const first=Math.max(0,Math.floor(viewport.left/zoom/step)-1);
    const last=Math.min(Math.floor(duration/step),Math.ceil((viewport.left+viewport.width)/zoom/step)+1);
    return {step,ticks:Array.from({length:Math.max(0,last-first+1)},(_,i)=>(first+i)*step)};
  }
  const step=[0.25,0.5,1,2,5,10,15,30,60,120,300,600].find(s=>s*zoom>=72&&duration/s<=400)||Math.max(600,Math.ceil(duration/400));
  return {step,ticks:Array.from({length:Math.floor(Math.max(0,duration)/step)+1},(_,i)=>i*step)};
}

export const clipSpeed=(clip:SequenceClip)=>clip.speed??1;
export function clipDuration(clip:SequenceClip,fps=24){
  const span=Math.max(0,clip.end-clip.start);
  return span?Math.max(1,Math.round(span/clipSpeed(clip)*fps+1e-6))/fps:0;
}
export const sequenceDuration=(clips:SequenceClip[],fps=24)=>clips.reduce((sum,c)=>sum+clipDuration(c,fps),0);
export function clipSourceTime(clip:SequenceClip,relative:number,fps:number){
  const last=Math.max(0,clipDuration(clip,fps)-1/fps);
  return clip.start+Math.max(0,Math.min(Math.min(relative,last)*clipSpeed(clip),clip.end-clip.start-1e-6));
}
export const clipFlipTransform=(clip:SequenceClip)=>`scale(${clip.flipX?-1:1}, ${clip.flipY?-1:1})`;
export function sequenceLayout(clips:SequenceClip[],fps=24) {
  let offset=0;
  return clips.map(clip=>{const duration=clipDuration(clip,fps);const item={clip,offset,duration};offset+=duration;return item;});
}
export function sequenceFrameAt(clips:SequenceClip[],time:number,fps:number) {
  const layout=sequenceLayout(clips,fps).filter(item=>item.duration>0);
  const last=layout.at(-1);if(!last)return null;
  const at=Math.max(0,Math.min(last.offset+last.duration,Number.isFinite(time)?time:0));
  const item=layout.find(item=>at<item.offset+item.duration-1e-6)||last;
  return {...item,sourceTime:clipSourceTime(item.clip,at-item.offset,fps)};
}
export function trimClip(clip:SequenceClip,edge:'start'|'end',value:number,sourceDuration:number,fps:number) {
  if(!Number.isFinite(value))return clip;
  const frame=clipSpeed(clip)/fps;
  const snapped=clip[edge]+Math.round((value-clip[edge])/frame)*frame;
  return edge==='start'?{...clip,start:Math.max(0,Math.min(Math.max(0,clip.end-frame),snapped))}
    :{...clip,end:Math.min(sourceDuration,Math.max(clip.start+frame,snapped))};
}
export function splitSequence(clips:SequenceClip[],playhead:number,fps:number) {
  const item=sequenceLayout(clips,fps).find(x=>playhead>x.offset+1e-6 && playhead<x.offset+x.duration-1e-6);
  if(!item||item.clip.locked)return clips;
  const at=item.clip.start+Math.round((playhead-item.offset)*fps)/fps*clipSpeed(item.clip);
  if(at<=item.clip.start || at>=item.clip.end)return clips;
  return clips.flatMap(c=>c.id===item.clip.id?[{...c,end:at},{...c,id:createLocalId(),start:at}]:[c]);
}

// Keep locked clips at the same timeline position, including during ripple edits before them.
export function preservesLockedClips(before:SequenceClip[],after:SequenceClip[],fps=24,nextFps=fps) {
  const next=sequenceLayout(after,nextFps);
  return sequenceLayout(before,fps).filter(x=>x.clip.locked).every(({clip,offset})=>{
    const found=next.find(x=>x.clip.id===clip.id);
    return found&&Math.abs(found.offset-offset)<1e-6&&JSON.stringify({...clip,locked:false})===JSON.stringify({...found.clip,locked:false});
  });
}

// The strip uses source timestamps, not output posters. Only build visible tiles.
export function timelineFilmstrip(clip:SequenceClip,offset:number,zoom:number,fps:number,viewport:{left:number;width:number}){
  const span=clipDuration(clip,fps),frameWidth=zoom/fps;
  const interval=Math.max(1,Math.round(72/frameWidth));
  const step=interval/fps,tileWidth=step*zoom;
  const left=offset*zoom,right=left+span*zoom;
  const visibleStart=Math.max(left,viewport.left-144),visibleEnd=Math.min(right,viewport.left+viewport.width+144);
  if(visibleEnd<=visibleStart||!span)return [];
  const first=Math.max(0,Math.floor((visibleStart-left)/tileWidth));
  const last=Math.min(Math.ceil(span/step)-1,Math.ceil((visibleEnd-left)/tileWidth)-1);
  return Array.from({length:Math.max(0,last-first+1)},(_,i)=>{
    const frame=(first+i)*interval;
    const relative=frame/fps;
    return {frame,sourceTime:clipSourceTime(clip,relative,fps),timelineTime:offset+relative,left:relative*zoom,width:Math.min(tileWidth,(span-relative)*zoom)};
  }).filter(tile=>tile.width>1e-4);
}

export function sequenceSceneMarkers(clips:SequenceClip[],cuts:Record<string,number[]>,fps=24){
  return sequenceLayout(clips,fps).flatMap(({clip,offset})=>(cuts[clip.assetId]||[])
    .filter(time=>Number.isFinite(time)&&time>clip.start+1e-6&&time<clip.end-1e-6)
    .map(sourceTime=>({clipId:clip.id,sourceTime,time:offset+(sourceTime-clip.start)/clipSpeed(clip)}))).sort((a,b)=>a.time-b.time);
}
