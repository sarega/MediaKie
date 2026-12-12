import type {SequenceClip} from './assets';

export function timelineTimecode(time:number,fps?:number) {
  const value=Math.max(0,Number.isFinite(time)?time:0);
  const frames=fps?Math.floor(value*fps+1e-6):0;
  const seconds=fps?Math.floor(frames/fps):Math.floor(value);
  const base=`${String(Math.floor(seconds/60)).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`;
  return fps?`${base}:${String(frames%fps).padStart(2,'0')}`:base;
}
export function timelineRuler(duration:number,zoom:number) {
  const step=[0.25,0.5,1,2,5,10,15,30,60,120,300,600].find(s=>s*zoom>=72&&duration/s<=400)||Math.max(600,Math.ceil(duration/400));
  return {step,ticks:Array.from({length:Math.floor(Math.max(0,duration)/step)+1},(_,i)=>i*step)};
}

export function sequenceLayout(clips:SequenceClip[]) {
  let offset=0;
  return clips.map(clip=>{const duration=Math.max(0,clip.end-clip.start);const item={clip,offset,duration};offset+=duration;return item;});
}
export function sequenceFrameAt(clips:SequenceClip[],time:number,fps:number) {
  const layout=sequenceLayout(clips).filter(item=>item.duration>0);
  const last=layout.at(-1);if(!last)return null;
  const at=Math.max(0,Math.min(last.offset+last.duration,Number.isFinite(time)?time:0));
  const item=layout.find(item=>at<item.offset+item.duration-1e-6)||last;
  return {...item,sourceTime:item.clip.start+Math.max(0,Math.min(at-item.offset,item.duration-1/fps))};
}
export function trimClip(clip:SequenceClip,edge:'start'|'end',value:number,sourceDuration:number,fps:number) {
  if(!Number.isFinite(value))return clip;
  const frame=1/fps;
  const snapped=Math.round(value*fps)/fps;
  return edge==='start'?{...clip,start:Math.max(0,Math.min(clip.end-frame,snapped))}
    :{...clip,end:Math.min(sourceDuration,Math.max(clip.start+frame,snapped))};
}
export function splitSequence(clips:SequenceClip[],playhead:number,fps:number) {
  const item=sequenceLayout(clips).find(x=>playhead>x.offset && playhead<x.offset+x.duration);
  if(!item||item.clip.locked)return clips;
  const at=Math.round((item.clip.start+playhead-item.offset)*fps)/fps;
  if(at<=item.clip.start || at>=item.clip.end)return clips;
  return clips.flatMap(c=>c.id===item.clip.id?[{...c,end:at},{...c,id:crypto.randomUUID(),start:at}]:[c]);
}

// Keep locked clips at the same timeline position, including during ripple edits before them.
export function preservesLockedClips(before:SequenceClip[],after:SequenceClip[]) {
  const next=sequenceLayout(after);
  return sequenceLayout(before).filter(x=>x.clip.locked).every(({clip,offset})=>{
    const found=next.find(x=>x.clip.id===clip.id);
    return found&&Math.abs(found.offset-offset)<1e-6&&JSON.stringify({...clip,locked:false})===JSON.stringify({...found.clip,locked:false});
  });
}
