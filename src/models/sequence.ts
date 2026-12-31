import {maxOverlayTracks} from './videoTracks';
import {automationSlice,valueAt} from './automation';
import {createLocalId} from '../lib/localId';
import type {ClipTransitionType, ProductionAsset, ProductionSequence, SequenceAudio, SequenceClip, SequenceOverlay, SequenceTitle, TrackState, TransformKeyframe} from './assets';
import {frameToTimecode, secondsToFrame, supportsDropFrame} from './timebase';

export function timelineTimecode(time:number,fps?:number,dropFrame?:boolean) {
  const value=Math.max(0,Number.isFinite(time)?time:0);
  if(fps && (dropFrame && supportsDropFrame(fps) || value >= 3600)){
    return frameToTimecode(secondsToFrame(value, fps), fps, Boolean(dropFrame));
  }
  const frames=fps?Math.floor(value*fps+1e-6):0;
  const nominal=fps?Math.round(fps):0;
  const seconds=fps?Math.floor(frames/nominal):Math.floor(value);
  const base=`${String(Math.floor(seconds/60)).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`;
  return fps?`${base}:${String(frames%nominal).padStart(2,'0')}`:base;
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
// Sound is cut at a sample, including a partial last picture frame.
export const audioDuration=(a:SequenceAudio)=>Math.round(Math.max(0,a.end-a.start)*48000/clipSpeed(a))/48000;
export function clipDuration(clip:SequenceClip,fps=24){
  if(clip.takePart)return clip.takePart.frames/fps;
  if(clip.mixRamps?.length||(clip as SequenceAudio).cue||(clip as SequenceAudio).audioPart)return Math.max(0,clip.end-clip.start)/clipSpeed(clip);
  const span=Math.max(0,clip.end-clip.start);
  return span?Math.max(1,Math.round(span/clipSpeed(clip)*fps+1e-6))/fps:0;
}
export function effectiveTransitionDuration(prev:SequenceClip,next:SequenceClip,fps=24){
  if(!next.transitionIn||!Number.isFinite(next.transitionIn.duration)||next.transitionIn.duration<=0)return 0;
  // A comp is one edit even when playback expands it into smaller pieces.
  const span=(c:SequenceClip)=>c.takePart?c.takePart.fullFrames/fps:clipDuration(c,fps);
  const maxSpan=Math.min(span(prev),span(next))*0.45;
  const quantized=Math.round(Math.min(next.transitionIn.duration,maxSpan)*fps)/fps;
  return quantized>=1/fps?quantized:0;
}
export function sequenceDuration(clips:SequenceClip[],fps=24){
  const layout=sequenceLayout(clips,fps);
  const last=layout.at(-1);
  return last?last.offset+last.duration:0;
}
export function timelineTotalDuration(sequence:Pick<ProductionSequence,'clips'|'audio'|'overlays'|'titles'|'fps'>){
  const video=sequenceDuration(sequence.clips,sequence.fps);
  const audioEnd=sequence.audio.reduce((max,clip)=>{
    if(clip.cue?.guide)return max;
    const span=audioDuration(clip);
    const end=Math.ceil((clip.offset+span-1/48000)*sequence.fps)/sequence.fps;
    return Math.max(max,end);
  },0);
  const overlayEnd=(sequence.overlays||[]).reduce((max,ov)=>{
    const end=Math.round((ov.offset+clipDuration(ov,sequence.fps))*sequence.fps)/sequence.fps;
    return Math.max(max,end);
  },0);
  const titleEnd=(sequence.titles||[]).reduce((max,t)=>{
    const end=Math.round((t.offset+t.duration)*sequence.fps)/sequence.fps;
    return Math.max(max,end);
  },0);
  return Math.max(video,audioEnd,overlayEnd,titleEnd);
}
export function isTrackLocked(trackKey:string,trackStates?:Record<string,TrackState>){
  return Boolean(trackStates?.[trackKey]?.locked);
}
export function isTrackVisible(key:string,states?:Record<string,TrackState>){
  return !states?.[key]?.hidden;
}
// Visibility is projected only into playback. Keep the full source, audio,
// timing, and clip enable state. A track eye overrides opacity automation.
export const transparentPicture=(clip:SequenceClip)=>clip.opacity===0&&!clip.visualKeys?.opacity?.length;
export function projectTrackVisibility(q:ProductionSequence):ProductionSequence{
  if(!Object.values(q.trackStates??{}).some(s=>s.hidden))return q;
  const project=<T extends SequenceClip>(c:T,key:string):T=>isTrackVisible(key,q.trackStates)||transparentPicture(c)
    ? c : {...c,opacity:0,visualKeys:undefined};
  return {...q,clips:q.clips.map(c=>project(c,'V1')),
    overlays:q.overlays?.map(c=>project(c,videoTrackKey(overlayTrackIndex(c))))};
}
export function isTrackAudible(trackKey:string,trackStates?:Record<string,TrackState>){
  if(!trackStates)return true;
  const anySolo=Object.values(trackStates).some(state=>Boolean(state?.solo));
  const state=trackStates[trackKey];
  if(anySolo)return Boolean(state?.solo)&&!state?.muted;
  return !state?.muted;
}
export const audioTrackIndex=(clip:SequenceAudio)=>Math.max(0,Math.min(15,clip.track??0));
export function audioTrackCountFor(sequence:Pick<ProductionSequence,'audio'|'audioTrackCount'>){
  return Math.max(0,Math.min(16,Math.max(sequence.audioTrackCount??1,...sequence.audio.map(a=>audioTrackIndex(a)+1))));
}
export const overlayTrackIndex=(clip:SequenceOverlay)=>Math.max(-2,Math.min(maxOverlayTracks-1,Math.trunc(clip.track??0)));
export const videoTrackKey=(track:number)=>track>=0?`V${track+2}`:`B${-track}`;
export function overlayTrackCountFor(sequence:Pick<ProductionSequence,'overlays'|'overlayTrackCount'>){
  const maxAbove=(sequence.overlays||[]).reduce((m,ov)=>{const t=overlayTrackIndex(ov);return t>=0?Math.max(m,t+1):m;},0);
  return Math.max(0,Math.min(maxOverlayTracks,Math.max(sequence.overlayTrackCount??1,maxAbove)));
}
export function underlayTrackCountFor(sequence:Pick<ProductionSequence,'overlays'|'underlayTrackCount'>){
  const maxBelow=(sequence.overlays||[]).reduce((m,ov)=>{const t=overlayTrackIndex(ov);return t<0?Math.max(m,-t):m;},0);
  return Math.max(0,Math.min(2,Math.max(sequence.underlayTrackCount??0,maxBelow)));
}
export function findSnapTime(rawTime:number,targets:number[],zoom:number,fps:number,enabled:boolean,span=0):{time:number;snappedTo:number|null}{
  const safe=Math.max(0,Number.isFinite(rawTime)?rawTime:0);
  if(!enabled)return {time:Math.max(0,Math.round(safe*fps)/fps),snappedTo:null};
  const threshold=Math.max(0.06,10/Math.max(1,zoom));
  let best=safe, bestDist=threshold, snappedTo:number|null=null;
  for(const t of targets){
    if(!Number.isFinite(t))continue;
    const dStart=Math.abs(safe-t);
    if(dStart<bestDist){best=t;bestDist=dStart;snappedTo=t;}
    if(span>0){
      const dEnd=Math.abs((safe+span)-t);
      if(dEnd<bestDist){best=Math.max(0,t-span);bestDist=dEnd;snappedTo=t;}
    }
  }
  return {time:Math.max(0,Math.round(best*fps)/fps),snappedTo};
}
export function clipSourceTime(clip:SequenceClip,relative:number,fps:number){
  const last=Math.max(0,clipDuration(clip,fps)-1/fps);
  return clip.start+Math.max(0,Math.min(Math.min(relative,last)*clipSpeed(clip),clip.end-clip.start-1e-6));
}
export const clipFlipTransform=(clip:SequenceClip)=>{
  const scale=clip.scale??1,x=clip.x??0,y=clip.y??0;
  if(scale===1&&x===0&&y===0)return `scale(${clip.flipX?-1:1}, ${clip.flipY?-1:1})`;
  return `translate(${x}%, ${y}%) scale(${(clip.flipX?-1:1)*scale}, ${(clip.flipY?-1:1)*scale})`;
};
export function clipOpacityAt(clip:SequenceClip,relativeTime:number,totalDuration:number){
  const fi=Math.max(0,clip.fadeIn??0),fo=Math.max(0,clip.fadeOut??0);
  let alpha=1;
  if(fi>0&&relativeTime<fi)alpha=Math.min(alpha,Math.max(0,relativeTime/fi));
  if(fo>0&&totalDuration-relativeTime<fo)alpha=Math.min(alpha,Math.max(0,(totalDuration-relativeTime)/fo));
  return alpha;
}
export function sequenceLayout(clips:SequenceClip[],fps=24) {
  let cursor=0;
  return clips.map((clip,index)=>{
    const duration=clipDuration(clip,fps);
    const rawTransition=index>0?effectiveTransitionDuration(clips[index-1],clip,fps):0;
    const explicitOffset=clip.offset!==undefined&&Number.isFinite(clip.offset)?Math.max(0,Math.round(clip.offset*fps)/fps):undefined;
    const hasGap=explicitOffset!==undefined&&explicitOffset>cursor+0.5/fps;
    const transitionInDuration=hasGap?0:rawTransition;
    const offset=hasGap?explicitOffset!:Math.max(0,cursor-transitionInDuration);
    const item={clip,offset,duration,transitionInDuration};
    cursor=offset+duration;
    return item;
  });
}
export interface TimelineGap {
  id: string;
  start: number;
  end: number;
  duration: number;
  beforeClip: SequenceClip;
  afterClip: SequenceClip;
  insertIndex: number;
}
export function sequenceGaps(clips:SequenceClip[],fps=24):TimelineGap[] {
  const layout=sequenceLayout(clips,fps);
  const gaps:TimelineGap[]=[];
  for(let i=1;i<layout.length;i++){
    const prev=layout[i-1], next=layout[i];
    const prevEnd=prev.offset+prev.duration;
    const gapDur=next.offset-prevEnd;
    if(gapDur>=0.5/fps){
      gaps.push({
        id:`gap:${prev.clip.id}:${next.clip.id}`,
        start:Math.round(prevEnd*fps)/fps,
        end:Math.round(next.offset*fps)/fps,
        duration:Math.round(gapDur*fps)/fps,
        beforeClip:prev.clip,
        afterClip:next.clip,
        insertIndex:i,
      });
    }
  }
  return gaps;
}
// A gap owns its first frame on the timeline. Only a parked monitor borrows
// the outgoing image so edits, playback and exported media keep that boundary.
export function parkedGapPreviewTime(gaps:readonly TimelineGap[],time:number,fps:number) {
  if(!gaps.some(g=>Math.abs(time-g.start)<1e-6))return time;
  return Math.max(0,(Math.round(time*fps)-1)/fps);
}
export function moveV1ClipOffset(clips:SequenceClip[],clipId:string,targetOffset:number,fps=24):SequenceClip[] {
  const idx=clips.findIndex(c=>c.id===clipId);
  if(idx<0||clips[idx].locked)return clips;
  const layout=sequenceLayout(clips,fps);
  const minOffset=idx>0?layout[idx-1].offset+layout[idx-1].duration:0;
  const newOffset=Math.max(minOffset,Math.round(Math.max(0,targetOffset)*fps)/fps);
  const oldOffset=layout[idx].offset;
  if(Math.abs(newOffset-oldOffset)<0.5/fps)return clips;
  const hasGapBefore=newOffset>minOffset+0.5/fps;
  const next=clips.map((c,i)=>i===idx?{...c,offset:hasGapBefore?newOffset:undefined,transitionIn:hasGapBefore?undefined:c.transitionIn}:{...c});
  // Push any trailing clips that would now be overlapped
  let cursor=newOffset+layout[idx].duration;
  for(let j=idx+1;j<next.length;j++){
    const prevLayoutOffset=layout[j].offset;
    if(prevLayoutOffset<cursor-0.5/fps){
      // Push right to avoid overlap
      const pushed=Math.round(cursor*fps)/fps;
      next[j]={...next[j],offset:j===idx+1&&next[j].offset===undefined?undefined:pushed};
      cursor=pushed+layout[j].duration;
    }else if(next[j].offset!==undefined){
      // Keep explicit offset if no overlap
      cursor=Math.max(cursor,next[j].offset!)+layout[j].duration;
    }else{
      // Was packed right after previous clip
      cursor=cursor+layout[j].duration;
    }
  }
  return next;
}
export function reorderV1Clip(clips:SequenceClip[],clipId:string,targetIndex:number):SequenceClip[] {
  const fromIdx=clips.findIndex(c=>c.id===clipId);
  if(fromIdx<0||clips[fromIdx].locked)return clips;
  const clamped=Math.max(0,Math.min(clips.length-1,targetIndex));
  if(clamped===fromIdx)return clips;
  const list=clips.map(c=>({...c}));
  const [moved]=list.splice(fromIdx,1);
  // Clear explicit gap offset and transition on the moved clip so reordered clips pack cleanly
  delete moved.offset;
  delete moved.transitionIn;
  list.splice(clamped,0,moved);
  // Clear stale explicit offsets/transitions that would invert order or sit on index 0
  if(list[0]){
    delete list[0].transitionIn;
    if(list[0].offset!==undefined&&fromIdx===0)delete list[0].offset;
  }
  // Ensure no clip after the swap keeps a stale explicit offset earlier than its predecessor
  for(let i=1;i<list.length;i++){
    if(i===clamped||i===clamped+1||i===fromIdx){
      delete list[i].offset;
    }
  }
  return list;
}
export function moveV1ClipToOverlay(sequence:ProductionSequence,clipId:string,targetOffset:number,targetTrack:number,keepGap=false):ProductionSequence {
  const index=sequence.clips.findIndex(c=>c.id===clipId);
  const clip=sequence.clips[index];
  if(!clip||clip.locked||sequence.trackStates?.V1?.locked||sequence.trackStates?.[videoTrackKey(targetTrack)]?.locked)return sequence;
  const fps=sequence.fps||24;
  const snappedOffset=Math.max(0,Math.round(targetOffset*fps)/fps);
  const {offset:_o,transitionIn:_t,...base}=clip;
  const nextOverlay:SequenceOverlay={
    ...base,
    offset:snappedOffset,
    track:targetTrack,
    opacity:clip.opacity??1,
  };
  const nextClips=sequence.clips.filter(c=>c.id!==clipId);
  // Anchor the successor at its old frame. Only the removed clip's non-overlapping span becomes empty.
  if(keepGap&&nextClips[index]){
    const layout=sequenceLayout(sequence.clips,fps);
    const offset=layout[index+1].offset;
    const successor=nextClips[index];
    if(!successor.locked)nextClips[index]={...successor,offset,transitionIn:undefined};
    const after=sequenceLayout(nextClips,fps);
    if(after.slice(index).some((p,i)=>Math.abs(p.offset-layout[index+i+1].offset)>.001))return sequence;
  }
  if(nextClips[0]?.transitionIn){
    nextClips[0]={...nextClips[0],transitionIn:undefined};
  }
  return {
    ...sequence,
    clips:nextClips,
    ...(targetTrack<0?{underlayTrackCount:Math.max(underlayTrackCountFor(sequence),-targetTrack)}:{}),
    overlays:[...(sequence.overlays||[]),nextOverlay],
  };
}
export function liftForGap(q:ProductionSequence,id:string){
  const layout=sequenceLayout(q.clips,q.fps);
  const i=layout.findIndex(l=>l.clip.id===id);
  const before=layout[i-1],current=layout[i],after=layout[i+1];
  if(!before||!after)return {error:'Select a V1 clip between two shots.'};
  if(Math.abs(before.offset+before.duration-current.offset)>.001||
    Math.abs(current.offset+current.duration-after.offset)>.001)
    return {error:'Lift & Fit Gap requires two straight cuts. Check adjacent gaps and transitions.'};
  const track=[-1,-2].find(t=>!q.trackStates?.[videoTrackKey(t)]?.locked&&!(q.overlays??[]).some(ov=>
    overlayTrackIndex(ov)===t&&ov.offset<after.offset-1e-6&&ov.offset+clipDuration(ov,q.fps)>current.offset+1e-6));
  if(track===undefined)return {error:'Free or unlock B1 or B2 at this time first.'};
  const moved=moveV1ClipToOverlay(q,id,current.offset,track,true);
  if(moved===q)return {error:'Check the V1 track and clip locks before lifting.'};
  const gap=sequenceGaps(moved.clips,q.fps).find(g=>g.beforeClip.id===before.clip.id&&g.afterClip.id===after.clip.id);
  if(!gap)return {error:'Cannot preserve this gap.'};
  const sequence={...moved,overlays:moved.overlays.map(ov=>ov.id===id?{...ov,disabled:true}:ov)};
  return {sequence,gap,track:videoTrackKey(track)};
}

export function moveOverlayClipToV1(sequence:ProductionSequence,overlayId:string,insertIndex:number,targetOffset?:number):ProductionSequence {
  const ov=(sequence.overlays||[]).find(c=>c.id===overlayId);
  if(!ov||ov.locked)return sequence;
  const fps=sequence.fps||24;
  const {offset:_o,track:_tr,...base}=ov;
  const nextClip:SequenceClip={...base};
  const nextClips=sequence.clips.map(c=>({...c}));
  const idx=Math.max(0,Math.min(nextClips.length,insertIndex));
  if(targetOffset!==undefined&&idx===nextClips.length){
    const layout=sequenceLayout(nextClips,fps);
    const tailEnd=layout.length?layout[layout.length-1].offset+layout[layout.length-1].duration:0;
    const snapped=Math.max(tailEnd,Math.round(Math.max(0,targetOffset)*fps)/fps);
    if(snapped>tailEnd+0.5/fps)nextClip.offset=snapped;
  }
  nextClips.splice(idx,0,nextClip);
  return {
    ...sequence,
    clips:nextClips,
    overlays:(sequence.overlays||[]).filter(c=>c.id!==overlayId),
  };
}
export function expandLinkedSelection(sequence:Pick<ProductionSequence,'clips'|'overlays'|'audio'|'titles'>,ids:Iterable<string>):string[] {
  const set=new Set(ids);
  const allItems:Array<{id:string;groupId?:string}>=[...sequence.clips,...(sequence.overlays||[]),...sequence.audio,...(sequence.titles||[])];
  const groups=new Set<string>();
  for(const item of allItems){if(set.has(item.id)&&item.groupId)groups.add(item.groupId);}
  if(groups.size){for(const item of allItems){if(item.groupId&&groups.has(item.groupId))set.add(item.id);}}
  return [...set];
}
export function selectClipsFromTime(sequence:Pick<ProductionSequence,'clips'|'overlays'|'audio'|'titles'|'fps'|'trackStates'>,fromTime:number):string[] {
  const fps=Math.max(1,sequence.fps||24);
  const eps=0.5/fps;
  const ids:string[]=[];
  const v1Locked=isTrackLocked('V1',sequence.trackStates);
  if(!v1Locked){
    for(const item of sequenceLayout(sequence.clips,fps)){if(!item.clip.locked&&item.offset>=fromTime-eps)ids.push(item.clip.id);}
  }
  for(const ov of (sequence.overlays||[])){
    const key=videoTrackKey(ov.track);
    if(!ov.locked&&!isTrackLocked(key,sequence.trackStates)&&ov.offset>=fromTime-eps)ids.push(ov.id);
  }
  for(const a of sequence.audio){
    const key=`A${audioTrackIndex(a)+1}`;
    if(!a.locked&&!isTrackLocked(key,sequence.trackStates)&&a.offset>=fromTime-eps)ids.push(a.id);
  }
  for(const t of (sequence.titles||[])){if(t.offset>=fromTime-eps)ids.push(t.id);}
  return expandLinkedSelection(sequence,ids);
}
export function linkClips(sequence:ProductionSequence,ids:Iterable<string>):ProductionSequence {
  const expanded=new Set(expandLinkedSelection(sequence,ids));
  if(expanded.size<2)return sequence;
  const groupId=createLocalId();
  return {
    ...sequence,
    clips:sequence.clips.map(c=>expanded.has(c.id)?{...c,groupId}:c),
    overlays:sequence.overlays?.map(o=>expanded.has(o.id)?{...o,groupId}:o),
    audio:sequence.audio.map(a=>expanded.has(a.id)?{...a,groupId}:a),
    titles:sequence.titles?.map(t=>expanded.has(t.id)?{...t,groupId}:t),
  };
}
export function unlinkClips(sequence:ProductionSequence,ids:Iterable<string>):ProductionSequence {
  const expanded=new Set(expandLinkedSelection(sequence,ids));
  if(!expanded.size)return sequence;
  const clear=<T extends {id:string;groupId?:string}>(item:T):T=>{
    if(!expanded.has(item.id)||!item.groupId)return item;
    const {groupId:_g,...rest}=item;
    return rest as T;
  };
  return {
    ...sequence,
    clips:sequence.clips.map(clear),
    overlays:sequence.overlays?.map(clear),
    audio:sequence.audio.map(clear),
    titles:sequence.titles?.map(clear),
  };
}
export function computeMultiMoveMinDelta(sequence:Pick<ProductionSequence,'clips'|'overlays'|'audio'|'titles'|'fps'>,selectedIds:Set<string>):number {
  const fps=Math.max(1,sequence.fps||24);
  let minDelta=-Infinity;
  const v1Layout=sequenceLayout(sequence.clips,fps);
  for(let i=0;i<v1Layout.length;i++){
    const item=v1Layout[i];
    if(!selectedIds.has(item.clip.id))continue;
    minDelta=Math.max(minDelta,-item.offset);
    if(i>0&&!selectedIds.has(v1Layout[i-1].clip.id)){
      const prevEnd=v1Layout[i-1].offset+v1Layout[i-1].duration;
      minDelta=Math.max(minDelta,prevEnd-item.offset);
    }
  }
  for(const ov of (sequence.overlays||[])){if(selectedIds.has(ov.id))minDelta=Math.max(minDelta,-ov.offset);}
  for(const a of sequence.audio){if(selectedIds.has(a.id))minDelta=Math.max(minDelta,-a.offset);}
  for(const t of (sequence.titles||[])){if(selectedIds.has(t.id))minDelta=Math.max(minDelta,-t.offset);}
  return Number.isFinite(minDelta)?Math.round(minDelta*fps)/fps:0;
}
export function moveSelectedClips(sequence:ProductionSequence,selectedIds:Iterable<string>,rawDelta:number):ProductionSequence {
  const fps=Math.max(1,sequence.fps||24);
  const eps=0.5/fps;
  const set=new Set(expandLinkedSelection(sequence,selectedIds));
  if(!set.size)return sequence;
  // Abort if any selected item is locked
  const anyLocked=[...sequence.clips,...(sequence.overlays||[]),...sequence.audio,...(sequence.titles||[])].some(item=>set.has(item.id)&&item.locked);
  if(anyLocked)return sequence;
  const minDelta=computeMultiMoveMinDelta(sequence,set);
  const delta=Math.max(minDelta,Math.round(rawDelta*fps)/fps);
  if(Math.abs(delta)<eps)return sequence;
  const v1Layout=sequenceLayout(sequence.clips,fps);
  const nextClips=sequence.clips.map(c=>({...c}));
  let cursor=0;
  for(let i=0;i<v1Layout.length;i++){
    const item=v1Layout[i];
    const isSel=set.has(item.clip.id);
    const desired=isSel?Math.max(0,Math.round((item.offset+delta)*fps)/fps):item.offset;
    const actual=Math.max(cursor,desired);
    const hasGap=actual>cursor+eps;
    nextClips[i]={
      ...nextClips[i],
      offset:hasGap?actual:undefined,
      transitionIn:hasGap?undefined:nextClips[i].transitionIn,
    };
    cursor=actual+item.duration;
  }
  const shift=(off:number)=>Math.max(0,Math.round((off+delta)*fps)/fps);
  return {
    ...sequence,
    clips:nextClips,
    overlays:sequence.overlays?.map(o=>set.has(o.id)?{...o,offset:shift(o.offset)}:o),
    audio:sequence.audio.map(a=>set.has(a.id)?{...a,offset:shift(a.offset)}:a),
    titles:sequence.titles?.map(t=>set.has(t.id)?{...t,offset:shift(t.offset)}:t),
  };
}
export function sequenceTransitionAt(clips:SequenceClip[],time:number,fps=24){
  const layout=sequenceLayout(clips,fps);
  for(let i=1;i<layout.length;i++){
    const prev=layout[i-1], next=layout[i];
    if(next.transitionInDuration>0 && time>=next.offset-1e-6 && time<next.offset+next.transitionInDuration-1e-6){
      const progress=Math.max(0,Math.min(1,(time-next.offset)/next.transitionInDuration));
      return {
        outgoing:prev.clip,
        incoming:next.clip,
        type:(next.clip.transitionIn?.type||'crossfade') as Exclude<ClipTransitionType,'none'>,
        progress,
        outgoingSourceTime:clipSourceTime(prev.clip,time-prev.offset,fps),
        incomingSourceTime:clipSourceTime(next.clip,Math.max(0,time-next.offset),fps),
      };
    }
  }
  return null;
}
export function overlayFramesAt(overlays:SequenceOverlay[]|undefined,time:number,fps=24){
  if(!overlays?.length||!Number.isFinite(time))return [];
  const active:Array<{clip:SequenceOverlay;offset:number;duration:number;sourceTime:number;track:number}>=[];
  for(const ov of overlays){
    if(ov.disabled)continue;
    const duration=clipDuration(ov,fps);
    if(duration>0 && time>=ov.offset-1e-6 && time<ov.offset+duration-1e-6){
      active.push({clip:ov,offset:ov.offset,duration,sourceTime:clipSourceTime(ov,Math.max(0,time-ov.offset),fps),track:overlayTrackIndex(ov)});
    }
  }
  return active.sort((a,b)=>a.track-b.track);
}
export function overlayFrameAt(overlays:SequenceOverlay[]|undefined,time:number,fps=24){
  const active=overlayFramesAt(overlays,time,fps).filter(item=>item.track>=0);
  if(active.length)return active[active.length-1];
  const anyActive=overlayFramesAt(overlays,time,fps);
  return anyActive.length?anyActive[anyActive.length-1]:null;
}
export function clipMotionTransformAt(clip:SequenceClip,relativeTime:number,totalDuration:number){
  const baseScale=clip.scale??1, baseX=clip.x??0, baseY=clip.y??0;
  if(!clip.motion||clip.motion==='none')return {scale:baseScale,x:baseX,y:baseY};
  const p=Math.max(0,Math.min(1,relativeTime/Math.max(0.01,totalDuration)));
  if(clip.motion==='zoom-in')return {scale:baseScale*(1+0.18*p),x:baseX,y:baseY};
  if(clip.motion==='zoom-out')return {scale:baseScale*(1.18-0.18*p),x:baseX,y:baseY};
  if(clip.motion==='pan-left')return {scale:baseScale*1.16,x:baseX+(-8+16*p),y:baseY};
  return {scale:baseScale*1.16,x:baseX+(8-16*p),y:baseY};
}
export function clipTransformAt(clip:SequenceClip,relativeTime:number,totalDuration:number){
  if(!clip.keyframes?.length)return clipMotionTransformAt(clip,relativeTime,totalDuration);
  const t=Math.max(0,Number.isFinite(relativeTime)?relativeTime:0);
  return {scale:valueAt(clip,'scale',t),x:valueAt(clip,'x',t),y:valueAt(clip,'y',t)};
}
export function upsertTransformKeyframe(keyframes:TransformKeyframe[]|undefined,kf:TransformKeyframe,fps=24):TransformKeyframe[]{
  const qTime=Math.max(0,Math.round(kf.time*fps)/fps);
  const normalized:TransformKeyframe={
    time:qTime,
    scale:Math.max(0.25,Math.min(3,Math.round(kf.scale*100)/100)),
    x:Math.max(-100,Math.min(100,Math.round(kf.x*10)/10)),
    y:Math.max(-100,Math.min(100,Math.round(kf.y*10)/10)),
  };
  const filtered=(keyframes||[]).filter(item=>Math.abs(item.time-qTime)>0.5/fps);
  return [...filtered,normalized].sort((a,b)=>a.time-b.time);
}
export function removeTransformKeyframeAt(keyframes:TransformKeyframe[]|undefined,relativeTime:number,fps=24):TransformKeyframe[]|undefined{
  if(!keyframes?.length)return undefined;
  const qTime=Math.max(0,Math.round(relativeTime*fps)/fps);
  const next=keyframes.filter(item=>Math.abs(item.time-qTime)>0.5/fps);
  return next.length?next:undefined;
}
export function activeTitlesAt(titles:SequenceTitle[]|undefined,time:number){
  if(!titles?.length||!Number.isFinite(time))return [];
  return titles
    .filter(t=>time>=t.offset-1e-6&&time<t.offset+t.duration-1e-6)
    .map(t=>{
      const rel=Math.max(0,time-t.offset);
      const fi=Math.max(0,t.fadeIn??0), fo=Math.max(0,t.fadeOut??0);
      let opacity=1;
      if(fi>0&&rel<fi)opacity=Math.min(opacity,Math.max(0,rel/fi));
      if(fo>0&&t.duration-rel<fo)opacity=Math.min(opacity,Math.max(0,(t.duration-rel)/fo));
      return {title:t,opacity};
    });
}
export function exportTitlesToSrt(titles:SequenceTitle[]|undefined){
  if(!titles?.length)return '';
  const fmt=(sec:number)=>{
    const ms=Math.max(0,Math.round(sec*1000));
    const h=Math.floor(ms/3600000);
    const m=Math.floor((ms%3600000)/60000);
    const s=Math.floor((ms%60000)/1000);
    return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')},${String(ms%1000).padStart(3,'0')}`;
  };
  return [...titles]
    .sort((a,b)=>a.offset-b.offset)
    .map((t,i)=>`${i+1}\n${fmt(t.offset)} --> ${fmt(t.offset+t.duration)}\n${t.text.trim()}`)
    .join('\n\n')+'\n';
}
export function sequenceFrameAt(clips:SequenceClip[],time:number,fps:number) {
  const layout=sequenceLayout(clips,fps).filter(item=>item.duration>0);
  const last=layout.at(-1);if(!last)return null;
  const totalEnd=last.offset+last.duration;
  const raw=Number.isFinite(time)?time:0;
  if(raw<0)return null;
  const at=Math.max(0,Math.min(totalEnd,raw));
  const item=layout.find(x=>at>=x.offset-1e-6&&at<x.offset+x.duration-1e-6)
    ||(Math.abs(at-totalEnd)<=1e-6?last:undefined);
  if(!item)return null;
  return {...item,sourceTime:clipSourceTime(item.clip,at-item.offset,fps)};
}
export function trimClip(clip:SequenceClip,edge:'start'|'end',value:number,sourceDuration:number,fps:number) {
  if(!Number.isFinite(value))return clip;
  const frame=clipSpeed(clip)/fps;
  const snapped=clip[edge]+Math.round((value-clip[edge])/frame)*frame;
  if(edge==='end')return {...clip,end:Math.min(sourceDuration,Math.max(clip.start+frame,snapped))};
  const start=Math.max(0,Math.min(Math.max(0,clip.end-frame),snapped));
  const shift=(start-clip.start)/clipSpeed(clip);
  return {...clip,...automationSlice(clip,shift),start};
}
// Keep outside sound handles at the original cuts. A new split is neutral,
// and the next neighbour follows the new right-hand id, even on A/V overlays.
export function splitWithSound<T extends SequenceClip>(clips:T[],left:T,right:T):T[]{
  const e=left.audioEdges;
  left={...left,audioEdges:e?.head?{head:e.head,headPeer:e.headPeer,tail:0}:undefined};
  right={...right,audioJoin:undefined,audioEdges:e?.tail?{head:0,tail:e.tail,tailPeer:e.tailPeer}:undefined};
  return clips.flatMap(c=>{
    if(c.id===left.id)return [left,right];
    if(c.audioEdges?.headPeer===left.id)c={...c,audioEdges:{...c.audioEdges,headPeer:right.id}};
    if(c.audioJoin?.from===left.id)c={...c,audioJoin:{...c.audioJoin,from:right.id}};
    return [c];
  });
}
export function splitSequence(clips:SequenceClip[],playhead:number,fps:number) {
  const item=sequenceLayout(clips,fps).find(x=>playhead>x.offset+1e-6 && playhead<x.offset+x.duration-1e-6);
  if(!item||item.clip.locked)return clips;
  const at=item.clip.start+Math.round((playhead-item.offset)*fps)/fps*clipSpeed(item.clip);
  if(at<=item.clip.start || at>=item.clip.end)return clips;
  const splitRel=Math.round((playhead-item.offset)*fps)/fps;
  const c=item.clip;
  return splitWithSound(clips,{...c,...automationSlice(c,0,splitRel),end:at,fadeOut:undefined},
    {...c,...automationSlice(c,splitRel),id:createLocalId(),start:at,offset:undefined,fadeIn:undefined,transitionIn:undefined});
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

export function insertClipIntoGap(sequence:ProductionSequence,asset:ProductionAsset,gapStart:number,gapEnd?:number):{sequence:ProductionSequence;insertedId:string} {
  const fps=Math.max(1,sequence.fps||24);
  const dur=asset.kind==='image'?4:Math.max(0.5,Number(asset.metadata?.duration)||5);
  const insertedId=createLocalId();
  const layout=sequenceLayout(sequence.clips,fps);
  const eps=0.5/fps;
  const qStart=Math.max(0,Math.round(gapStart*fps)/fps);
  // Find where qStart sits among V1 clips
  let insertIdx=layout.findIndex(item=>item.offset>=qStart-eps);
  if(insertIdx<0)insertIdx=sequence.clips.length;
  const prevEnd=insertIdx>0?layout[insertIdx-1].offset+layout[insertIdx-1].duration:0;
  const newClip:SequenceClip={
    id:insertedId,
    assetId:asset.id,
    start:0,
    end:dur,
    volume:1,
    ...(qStart>prevEnd+eps?{offset:qStart}:{}),
  };
  const nextClips=[...sequence.clips];
  nextClips.splice(insertIdx,0,newClip);
  // Ensure following clip stays at gapEnd if it's still beyond newClip's end, or shifts if newClip is longer
  const newEnd=Math.round((Math.max(prevEnd,qStart)+dur)*fps)/fps;
  if(insertIdx+1<nextClips.length){
    const afterLayout=layout[insertIdx];
    const desiredAfterOffset=gapEnd!==undefined?Math.max(newEnd,Math.round(gapEnd*fps)/fps):Math.max(newEnd,afterLayout.offset);
    if(desiredAfterOffset>newEnd+eps){
      nextClips[insertIdx+1]={...nextClips[insertIdx+1],offset:desiredAfterOffset,transitionIn:undefined};
    }else{
      nextClips[insertIdx+1]={...nextClips[insertIdx+1],offset:undefined};
    }
    // Cascade any further clips if pushed
    let cursor=desiredAfterOffset+afterLayout.duration;
    for(let j=insertIdx+2;j<nextClips.length;j++){
      const orig=layout[j-1];
      if(orig.offset<cursor-eps){
        const pushed=Math.round(cursor*fps)/fps;
        nextClips[j]={...nextClips[j],offset:nextClips[j].offset!==undefined?pushed:undefined};
        cursor=pushed+orig.duration;
      }else{
        cursor=Math.max(cursor,orig.offset)+orig.duration;
      }
    }
  }
  return {sequence:{...sequence,clips:nextClips},insertedId};
}

export function insertClipAtPlayhead(sequence:ProductionSequence,asset:ProductionAsset,anchorTime:number,target:string='V1'):{sequence:ProductionSequence;insertedId:string} {
  const fps=Math.max(1,sequence.fps||24);
  const dur=asset.kind==='image'?4:Math.max(0.5,Number(asset.metadata?.duration)||5);
  const insertedId=createLocalId();
  if(target!=='V1'){
    const matchV=/^V(\d+)$/.exec(target);
    const matchB=/^B(\d+)$/.exec(target);
    const track=matchV?Math.max(0,Math.min(maxOverlayTracks-1,Number(matchV[1])-2)):matchB?-Math.max(1,Math.min(2,Number(matchB[1]))):0;
    const offset=Math.max(0,Math.round(Math.max(0,anchorTime)*fps)/fps);
    const overlay:SequenceOverlay={id:insertedId,assetId:asset.id,start:0,end:dur,volume:1,offset,opacity:1,track};
    return {
      sequence:{
        ...sequence,
        overlays:[...(sequence.overlays||[]),overlay],
        ...(track>=0?{overlayTrackCount:Math.max(overlayTrackCountFor(sequence),track+1)}:{underlayTrackCount:Math.max(underlayTrackCountFor(sequence),-track)}),
      },
      insertedId,
    };
  }
  const newClip:SequenceClip={id:insertedId,assetId:asset.id,start:0,end:dur,volume:1};
  const layout=sequenceLayout(sequence.clips,fps);
  const vidDur=sequenceDuration(sequence.clips,fps);
  const eps=0.5/fps;
  const clampedTime=Math.max(0,Number.isFinite(anchorTime)?anchorTime:0);
  // If anchorTime is inside a V1 gap, insert into that gap cleanly
  const gap=sequenceGaps(sequence.clips,fps).find(g=>clampedTime>=g.start-eps&&clampedTime<=g.end+eps);
  if(gap){
    return insertClipIntoGap(sequence,asset,gap.start,gap.end);
  }
  let nextClips:SequenceClip[];
  if(!layout.length||clampedTime>=vidDur-eps){
    nextClips=[...sequence.clips,newClip];
  }else if(clampedTime<=eps){
    nextClips=[newClip,...sequence.clips];
  }else{
    const mid=layout.find(item=>clampedTime>item.offset+eps&&clampedTime<item.offset+item.duration-eps);
    if(mid){
      if(!mid.clip.locked){
        const split=splitSequence(sequence.clips,clampedTime,fps);
        const idx=split.findIndex(c=>c.id===mid.clip.id);
        nextClips=[...split];
        nextClips.splice(idx>=0?idx+1:nextClips.length,0,newClip);
      }else{
        const idx=sequence.clips.findIndex(c=>c.id===mid.clip.id);
        nextClips=[...sequence.clips];
        nextClips.splice(idx>=0?idx+1:nextClips.length,0,newClip);
      }
    }else{
      const nextItem=layout.find(item=>item.offset>=clampedTime-eps);
      const idx=nextItem?sequence.clips.findIndex(c=>c.id===nextItem.clip.id):-1;
      nextClips=[...sequence.clips];
      if(idx>=0)nextClips.splice(idx,0,newClip);
      else nextClips.push(newClip);
    }
  }
  return {sequence:{...sequence,clips:nextClips},insertedId};
}

export interface RippleGapResult {
  sequence: ProductionSequence;
  gapStart: number;
  gapEnd: number;
  gapSeconds: number;
  movedCount: number;
  skippedLockedCount: number;
}

/**
 * Pro-NLE Ripple Insert Gap at Playhead:
 * Splits unlocked clips crossing the playhead (when splitCrossing=true) and shifts all unlocked
 * V1 clips, Overlays, Titles, Audio (A1–A16), Markers, and Shooting Reference Regions forward
 * by exact +gapSeconds in one atomic Undo step. Locked tracks/clips (e.g. BGM) remain untouched.
 */
export function insertGapAtPlayhead(
  sequence: ProductionSequence,
  playheadSec: number,
  gapSeconds: number,
  splitCrossing = true,
): RippleGapResult {
  const fps = Math.max(1, sequence.fps || 24);
  const eps = 0.5 / fps;
  const qPlayhead = Math.max(0, Math.round(playheadSec * fps) / fps);
  const qGap = Math.max(1 / fps, Math.round(gapSeconds * fps) / fps);
  const trackStates = sequence.trackStates;
  let movedCount = 0;
  let skippedLockedCount = 0;

  // 1. V1 Clips
  const v1Locked = isTrackLocked('V1', trackStates);
  let workingV1 = [...sequence.clips];
  if (!v1Locked) {
    if (splitCrossing) {
      const crossing = sequenceLayout(workingV1, fps).find(
        (item) => !item.clip.locked && qPlayhead > item.offset + eps && qPlayhead < item.offset + item.duration - eps,
      );
      if (crossing) {
        workingV1 = splitSequence(workingV1, qPlayhead, fps);
      }
    }
    const v1Layout = sequenceLayout(workingV1, fps);
    let prevEnd = 0;
    let firstShifted = true;
    workingV1 = v1Layout.map((item) => {
      if (item.offset < qPlayhead - eps) {
        prevEnd = item.offset + item.duration;
        return item.clip;
      }
      if (item.clip.locked) {
        skippedLockedCount++;
        prevEnd = Math.max(prevEnd, item.offset + item.duration);
        return item.clip;
      }
      movedCount++;
      const desiredOffset = Math.round((item.offset + qGap) * fps) / fps;
      const nextClip: SequenceClip = {
        ...item.clip,
        ...(firstShifted ? { transitionIn: undefined } : {}),
        ...(desiredOffset > prevEnd + eps ? { offset: desiredOffset } : { offset: undefined }),
      };
      firstShifted = false;
      prevEnd = desiredOffset + item.duration;
      return nextClip;
    });
  } else {
    skippedLockedCount += sequence.clips.length;
  }

  // 2. Overlays
  const nextOverlays: typeof sequence.overlays = sequence.overlays
    ? sequence.overlays.flatMap((ov) => {
        const key = videoTrackKey(ov.track);
        const locked = Boolean(ov.locked) || isTrackLocked(key, trackStates);
        const dur = clipDuration(ov, fps);
        if (locked) {
          if (ov.offset + dur > qPlayhead + eps) skippedLockedCount++;
          return [ov];
        }
        if (splitCrossing && qPlayhead > ov.offset + eps && qPlayhead < ov.offset + dur - eps) {
          const splitSource = clipSourceTime(ov, qPlayhead - ov.offset, fps);
          movedCount++;
          return [
            { ...ov, end: splitSource },
            { ...ov, id: createLocalId(), start: splitSource, offset: Math.round((qPlayhead + qGap) * fps) / fps },
          ];
        }
        if (ov.offset >= qPlayhead - eps) {
          movedCount++;
          return [{ ...ov, offset: Math.round((ov.offset + qGap) * fps) / fps }];
        }
        return [ov];
      })
    : undefined;

  // 3. Titles
  const nextTitles: typeof sequence.titles = sequence.titles
    ? sequence.titles.flatMap((t) => {
        const dur = Math.max(0.1, t.duration);
        if (splitCrossing && qPlayhead > t.offset + eps && qPlayhead < t.offset + dur - eps) {
          const leftDur = Math.max(0.1, Math.round((qPlayhead - t.offset) * fps) / fps);
          const rightDur = Math.max(0.1, Math.round((t.offset + dur - qPlayhead) * fps) / fps);
          movedCount++;
          return [
            { ...t, duration: leftDur },
            { ...t, id: createLocalId(), offset: Math.round((qPlayhead + qGap) * fps) / fps, duration: rightDur },
          ];
        }
        if (t.offset >= qPlayhead - eps) {
          movedCount++;
          return [{ ...t, offset: Math.round((t.offset + qGap) * fps) / fps }];
        }
        return [t];
      })
    : undefined;

  // 4. Audio (A1–A16) — locked tracks (e.g. BGM) stay untouched!
  const nextAudio = sequence.audio.flatMap((a) => {
    // Scene performances only move when their own timing is edited. The
    // picture insert may cross a word without splitting that word.
    if (a.cue) return [a];
    const key = `A${audioTrackIndex(a) + 1}`;
    const locked = Boolean(a.locked) || isTrackLocked(key, trackStates);
    const dur = Math.max(0.01, a.end - a.start);
    if (locked) {
      if (a.offset + dur > qPlayhead + eps) skippedLockedCount++;
      return [a];
    }
    if (splitCrossing && qPlayhead > a.offset + eps && qPlayhead < a.offset + dur - eps) {
      const splitSource = a.start + (qPlayhead - a.offset);
      movedCount++;
      return [
        { ...a, end: splitSource, fadeOut: undefined },
        {
          ...a,
          id: createLocalId(),
          start: splitSource,
          offset: Math.round((qPlayhead + qGap) * fps) / fps,
          fadeIn: undefined,
        },
      ];
    }
    if (a.offset >= qPlayhead - eps) {
      movedCount++;
      return [{ ...a, offset: Math.round((a.offset + qGap) * fps) / fps }];
    }
    return [a];
  });

  // 5. Markers & Adjustment Layers
  const nextMarkers = sequence.markers
    ? sequence.markers.map((m) => (m.time >= qPlayhead - eps ? { ...m, time: Math.round((m.time + qGap) * fps) / fps } : m))
    : undefined;
  const nextAdjustments = sequence.adjustments
    ? sequence.adjustments.flatMap((adj) => {
        if (adj.locked) {
          if (adj.offset + adj.duration > qPlayhead + eps) skippedLockedCount++;
          return [adj];
        }
        if (splitCrossing && qPlayhead > adj.offset + eps && qPlayhead < adj.offset + adj.duration - eps) {
          const leftDur = Math.max(0.1, Math.round((qPlayhead - adj.offset) * fps) / fps);
          const rightDur = Math.max(0.1, Math.round((adj.offset + adj.duration - qPlayhead) * fps) / fps);
          movedCount++;
          return [
            { ...adj, duration: leftDur },
            { ...adj, id: createLocalId(), offset: Math.round((qPlayhead + qGap) * fps) / fps, duration: rightDur },
          ];
        }
        if (adj.offset >= qPlayhead - eps) {
          movedCount++;
          return [{ ...adj, offset: Math.round((adj.offset + qGap) * fps) / fps }];
        }
        return [adj];
      })
    : undefined;

  // 6. Shooting Reference Tracks (if present)
  let nextShooting = sequence.shooting;
  if (sequence.shooting) {
    const sFps = sequence.shooting.fps || fps;
    const qFrame = Math.round(qPlayhead * sFps);
    const qGapFrames = Math.max(1, Math.round(qGap * sFps));
    let maxFrame = sequence.shooting.durationFrames;
    const nextTracks = sequence.shooting.tracks.map((track) => {
      if (track.locked) {
        skippedLockedCount++;
        return track;
      }
      const nextRegions = track.regions.flatMap((r) => {
        if (r.inFrame >= qFrame) {
          const outFrame = r.outFrame + qGapFrames;
          if (outFrame > maxFrame) maxFrame = outFrame;
          movedCount++;
          return [{ ...r, inFrame: r.inFrame + qGapFrames, outFrame }];
        }
        if (splitCrossing && r.inFrame < qFrame && r.outFrame > qFrame) {
          const rightOut = r.outFrame + qGapFrames;
          if (rightOut > maxFrame) maxFrame = rightOut;
          movedCount++;
          const rightRegion =
            r.kind === 'media'
              ? {
                  ...r,
                  id: createLocalId(),
                  inFrame: qFrame + qGapFrames,
                  outFrame: rightOut,
                  sourceIn: r.sourceIn + (qFrame - r.inFrame) / sFps,
                }
              : { ...r, id: createLocalId(), inFrame: qFrame + qGapFrames, outFrame: rightOut };
          return [{ ...r, outFrame: qFrame }, rightRegion];
        }
        return [r];
      });
      return { ...track, regions: nextRegions };
    });
    nextShooting = { ...sequence.shooting, durationFrames: maxFrame, tracks: nextTracks };
  }

  return {
    sequence: {
      ...sequence,
      clips: workingV1,
      ...(nextOverlays !== undefined ? { overlays: nextOverlays } : {}),
      ...(nextTitles !== undefined ? { titles: nextTitles } : {}),
      audio: nextAudio,
      ...(nextMarkers !== undefined ? { markers: nextMarkers } : {}),
      ...(nextAdjustments !== undefined ? { adjustments: nextAdjustments } : {}),
      ...(nextShooting !== undefined ? { shooting: nextShooting } : {}),
    },
    gapStart: qPlayhead,
    gapEnd: Math.round((qPlayhead + qGap) * fps) / fps,
    gapSeconds: qGap,
    movedCount,
    skippedLockedCount,
  };
}

/**
 * Pro-NLE Ripple Close Gap:
 * Pulls all unlocked V1 clips, Overlays, Titles, Audio (A1–A16), Markers, and Shooting Reference Regions
 * starting at or after gapEndSec left by -(gapEndSec - gapStartSec) in one atomic Undo step.
 */
export function rippleCloseGap(
  sequence: ProductionSequence,
  gapStartSec: number,
  gapEndSec: number,
): RippleGapResult {
  const fps = Math.max(1, sequence.fps || 24);
  const eps = 0.5 / fps;
  const qStart = Math.max(0, Math.round(gapStartSec * fps) / fps);
  const qEnd = Math.max(qStart, Math.round(gapEndSec * fps) / fps);
  const delta = Math.max(0, Math.round((qEnd - qStart) * fps) / fps);
  if (delta < eps) {
    return { sequence, gapStart: qStart, gapEnd: qEnd, gapSeconds: 0, movedCount: 0, skippedLockedCount: 0 };
  }
  const trackStates = sequence.trackStates;
  let movedCount = 0;
  let skippedLockedCount = 0;

  // 1. V1 Clips
  const v1Locked = isTrackLocked('V1', trackStates);
  let nextV1 = sequence.clips;
  if (!v1Locked) {
    const v1Layout = sequenceLayout(sequence.clips, fps);
    let prevEnd = 0;
    nextV1 = v1Layout.map((item) => {
      if (item.offset < qEnd - eps) {
        prevEnd = item.offset + item.duration;
        return item.clip;
      }
      if (item.clip.locked) {
        skippedLockedCount++;
        prevEnd = Math.max(prevEnd, item.offset + item.duration);
        return item.clip;
      }
      movedCount++;
      const desiredOffset = Math.max(prevEnd, Math.round((item.offset - delta) * fps) / fps);
      const nextClip: SequenceClip = {
        ...item.clip,
        ...(desiredOffset > prevEnd + eps ? { offset: desiredOffset } : { offset: undefined }),
      };
      prevEnd = desiredOffset + item.duration;
      return nextClip;
    });
  } else {
    skippedLockedCount += sequence.clips.length;
  }

  // 2. Overlays
  const nextOverlays = sequence.overlays?.map((ov) => {
    const key = videoTrackKey(ov.track);
    if (ov.offset < qEnd - eps) return ov;
    if (ov.locked || isTrackLocked(key, trackStates)) {
      skippedLockedCount++;
      return ov;
    }
    movedCount++;
    return { ...ov, offset: Math.max(0, Math.round((ov.offset - delta) * fps) / fps) };
  });

  // 3. Titles
  const nextTitles = sequence.titles?.map((t) => {
    if (t.offset < qEnd - eps) return t;
    movedCount++;
    return { ...t, offset: Math.max(0, Math.round((t.offset - delta) * fps) / fps) };
  });

  // 4. Audio
  const nextAudio = sequence.audio.map((a) => {
    const key = `A${audioTrackIndex(a) + 1}`;
    if (a.cue || a.offset < qEnd - eps) return a;
    if (a.locked || isTrackLocked(key, trackStates)) {
      skippedLockedCount++;
      return a;
    }
    movedCount++;
    return { ...a, offset: Math.max(0, Math.round((a.offset - delta) * fps) / fps) };
  });

  // 5. Markers & Adjustment Layers
  const nextMarkers = sequence.markers?.map((m) =>
    m.time >= qEnd - eps ? { ...m, time: Math.max(0, Math.round((m.time - delta) * fps) / fps) } : m,
  );
  const nextAdjustments = sequence.adjustments?.map((adj) => {
    if (adj.offset < qEnd - eps) return adj;
    if (adj.locked) {
      skippedLockedCount++;
      return adj;
    }
    movedCount++;
    return { ...adj, offset: Math.max(0, Math.round((adj.offset - delta) * fps) / fps) };
  });

  // 6. Shooting Tracks
  let nextShooting = sequence.shooting;
  if (sequence.shooting) {
    const sFps = sequence.shooting.fps || fps;
    const qEndFrame = Math.round(qEnd * sFps);
    const deltaFrames = Math.round(delta * sFps);
    const nextTracks = sequence.shooting.tracks.map((track) => {
      if (track.locked) {
        skippedLockedCount++;
        return track;
      }
      const nextRegions = track.regions.map((r) => {
        if (r.inFrame < qEndFrame) return r;
        movedCount++;
        const shift = Math.min(r.inFrame, deltaFrames);
        return { ...r, inFrame: r.inFrame - shift, outFrame: r.outFrame - shift };
      });
      return { ...track, regions: nextRegions };
    });
    nextShooting = { ...sequence.shooting, tracks: nextTracks };
  }

  return {
    sequence: {
      ...sequence,
      clips: nextV1,
      ...(nextOverlays !== undefined ? { overlays: nextOverlays } : {}),
      ...(nextTitles !== undefined ? { titles: nextTitles } : {}),
      audio: nextAudio,
      ...(nextMarkers !== undefined ? { markers: nextMarkers } : {}),
      ...(nextAdjustments !== undefined ? { adjustments: nextAdjustments } : {}),
      ...(nextShooting !== undefined ? { shooting: nextShooting } : {}),
    },
    gapStart: qStart,
    gapEnd: qEnd,
    gapSeconds: delta,
    movedCount,
    skippedLockedCount,
  };
}

export interface RippleTrimResult {
  ok: boolean;
  sequence: ProductionSequence;
  trimmedSec: number;
  newPlayhead: number;
  movedCount: number;
  skippedLockedCount: number;
  reason?: string;
}

/**
 * Pro-NLE Q / W Ripple Trim at Playhead:
 * - 'head' (Q): trims the head of the V1 clip under playhead to playhead and ripples unlocked downstream tracks left.
 * - 'tail' (W): trims the tail of the V1 clip under playhead to playhead and ripples unlocked downstream tracks left.
 * Locked tracks (e.g. continuous BGM) remain untouched.
 */
export function rippleTrimClipAtPlayhead(
  sequence: ProductionSequence,
  playheadSec: number,
  edge: 'head' | 'tail',
): RippleTrimResult {
  const fps = Math.max(1, sequence.fps || 24);
  const eps = 0.5 / fps;
  const qPlayhead = Math.max(0, Math.round(playheadSec * fps) / fps);

  if (isTrackLocked('V1', sequence.trackStates)) {
    return { ok: false, sequence, trimmedSec: 0, newPlayhead: qPlayhead, movedCount: 0, skippedLockedCount: 1, reason: 'V1 track is locked.' };
  }

  const layout = sequenceLayout(sequence.clips, fps);
  const hitIdx = layout.findIndex((item) => qPlayhead > item.offset + eps && qPlayhead < item.offset + item.duration - eps);
  if (hitIdx < 0) {
    return { ok: false, sequence, trimmedSec: 0, newPlayhead: qPlayhead, movedCount: 0, skippedLockedCount: 0, reason: 'Place playhead inside a V1 clip to ripple trim.' };
  }

  const hit = layout[hitIdx];
  if (hit.clip.locked) {
    return { ok: false, sequence, trimmedSec: 0, newPlayhead: qPlayhead, movedCount: 0, skippedLockedCount: 1, reason: 'Clip is locked.' };
  }

  const speed = clipSpeed(hit.clip);
  const rel = qPlayhead - hit.offset;
  const splitSource = clipSourceTime(hit.clip, rel, fps);
  const minClipDur = 1 / fps;

  if (edge === 'head') {
    const trimmedSec = Math.round(rel * fps) / fps;
    const remainingSec = hit.duration - trimmedSec;
    if (trimmedSec < minClipDur || remainingSec < minClipDur) {
      return { ok: false, sequence, trimmedSec: 0, newPlayhead: qPlayhead, movedCount: 0, skippedLockedCount: 0, reason: 'Trim range too short.' };
    }
    const trimmedClip: SequenceClip = {
      ...trimClip(hit.clip,'start',splitSource,hit.clip.end,fps),
      transitionIn: undefined,
    };
    const clipsWithTrim = sequence.clips.map((c, idx) => (idx === hitIdx ? trimmedClip : c));
    // Shift downstream non-V1 tracks starting at >= qPlayhead left by trimmedSec so synced overlays/audio/titles
    // inside the retained half of the trimmed clip stay locked to the picture.
    const postLayout = sequenceLayout(clipsWithTrim, fps);
    const actualTailDelta = Math.max(0, Math.round((hit.offset + hit.duration - (postLayout[hitIdx].offset + postLayout[hitIdx].duration)) * fps) / fps);
    const closed = rippleCloseGap({ ...sequence, clips: clipsWithTrim }, postLayout[hitIdx].offset, postLayout[hitIdx].offset + actualTailDelta);
    return {
      ok: true,
      sequence: closed.sequence,
      trimmedSec,
      newPlayhead: postLayout[hitIdx].offset,
      movedCount: closed.movedCount + 1,
      skippedLockedCount: closed.skippedLockedCount,
    };
  }

  // edge === 'tail' (W)
  const trimmedSec = Math.round((hit.offset + hit.duration - qPlayhead) * fps) / fps;
  const remainingSec = hit.duration - trimmedSec;
  if (trimmedSec < minClipDur || remainingSec < minClipDur || splitSource <= hit.clip.start + minClipDur * speed) {
    return { ok: false, sequence, trimmedSec: 0, newPlayhead: qPlayhead, movedCount: 0, skippedLockedCount: 0, reason: 'Trim range too short.' };
  }
  const trimmedClip: SequenceClip = {
    ...hit.clip,
    end: splitSource,
    ...automationSlice(hit.clip,0,remainingSec),
  };
  const clipsWithTrim = sequence.clips.map((c, idx) => (idx === hitIdx ? trimmedClip : c));
  const closed = rippleCloseGap({ ...sequence, clips: clipsWithTrim }, qPlayhead, hit.offset + hit.duration);
  return {
    ok: true,
    sequence: closed.sequence,
    trimmedSec,
    newPlayhead: qPlayhead,
    movedCount: closed.movedCount + 1,
    skippedLockedCount: closed.skippedLockedCount,
  };
}

export interface SpeedRippleResult {
  sequence: ProductionSequence;
  deltaSec: number;
  movedDownstream: number;
  skippedLocked: number;
}

/**
 * Updates a clip's playback speed and optionally ripples downstream unlocked
 * tracks (V1 explicit offsets, overlays, audio, titles, adjustments) by the
 * exact duration delta so audio/overlays stay in sync when a V1 clip stretches
 * or shrinks.
 */
export function applyClipSpeedWithRipple(
  sequence: ProductionSequence,
  clipId: string,
  nextSpeed: number,
  ripple = true,
): SpeedRippleResult {
  const fps = sequence.fps || 24;
  const safeSpeed = Math.max(0.1, Math.min(8, Number.isFinite(nextSpeed) ? nextSpeed : 1));
  const v1Idx = sequence.clips.findIndex((c) => c.id === clipId);
  if (v1Idx < 0) {
    return {
      sequence: {
        ...sequence,
        overlays: (sequence.overlays || []).map((o) => (o.id === clipId ? { ...o, speed: safeSpeed } : o)),
        audio: sequence.audio.map((a) => (a.id === clipId ? { ...a, speed: safeSpeed } : a)),
      },
      deltaSec: 0,
      movedDownstream: 0,
      skippedLocked: 0,
    };
  }
  const layout = sequenceLayout(sequence.clips, fps);
  const oldItem = layout[v1Idx];
  const oldClip = sequence.clips[v1Idx];
  const oldDur = oldItem.duration;
  const oldEnd = oldItem.offset + oldDur;
  const updatedClip: SequenceClip = { ...oldClip, speed: safeSpeed };
  const newDur = clipDuration(updatedClip, fps);
  const deltaSec = Math.round((newDur - oldDur) * 10000) / 10000;
  const eps = 0.5 / fps;

  let movedDownstream = 0;
  let skippedLocked = 0;

  const nextClips = sequence.clips.map((c, idx) => {
    if (idx === v1Idx) return updatedClip;
    if (!ripple || Math.abs(deltaSec) <= 1e-4) return c;
    if (idx > v1Idx && typeof c.offset === 'number') {
      if (c.locked || isTrackLocked('V1', sequence.trackStates)) {
        skippedLocked++;
        return c;
      }
      movedDownstream++;
      return { ...c, offset: Math.max(0, Math.round((c.offset + deltaSec) * fps) / fps) };
    }
    return c;
  });

  if (!ripple || Math.abs(deltaSec) <= 1e-4) {
    return { sequence: { ...sequence, clips: nextClips }, deltaSec, movedDownstream, skippedLocked };
  }

  const nextOverlays = (sequence.overlays || []).map((o) => {
    if (o.offset < oldEnd - eps) return o;
    const key = videoTrackKey(overlayTrackIndex(o));
    if (o.locked || isTrackLocked(key, sequence.trackStates)) {
      skippedLocked++;
      return o;
    }
    movedDownstream++;
    return { ...o, offset: Math.max(0, Math.round((o.offset + deltaSec) * fps) / fps) };
  });

  const nextAudio = sequence.audio.map((a) => {
    if (a.cue || a.offset < oldEnd - eps) return a;
    const key = `A${audioTrackIndex(a) + 1}`;
    if (a.locked || isTrackLocked(key, sequence.trackStates)) {
      skippedLocked++;
      return a;
    }
    movedDownstream++;
    return { ...a, offset: Math.max(0, Math.round((a.offset + deltaSec) * fps) / fps) };
  });

  const nextTitles = (sequence.titles || []).map((t) => {
    if (t.offset < oldEnd - eps) return t;
    if (isTrackLocked('T1', sequence.trackStates)) {
      skippedLocked++;
      return t;
    }
    movedDownstream++;
    return { ...t, offset: Math.max(0, Math.round((t.offset + deltaSec) * fps) / fps) };
  });

  const nextAdjustments = (sequence.adjustments || []).map((adj) => {
    if (adj.offset < oldEnd - eps) return adj;
    if (adj.locked || isTrackLocked('ADJ', sequence.trackStates)) {
      skippedLocked++;
      return adj;
    }
    movedDownstream++;
    return { ...adj, offset: Math.max(0, Math.round((adj.offset + deltaSec) * fps) / fps) };
  });

  return {
    sequence: {
      ...sequence,
      clips: nextClips,
      overlays: nextOverlays,
      audio: nextAudio,
      ...(sequence.titles ? { titles: nextTitles } : {}),
      ...(sequence.adjustments ? { adjustments: nextAdjustments } : {}),
    },
    deltaSec,
    movedDownstream,
    skippedLocked,
  };
}
