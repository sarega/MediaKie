import {shootingTargets} from './videoTracks';
import type {AudioEdges,AudioRoute,CrossCurve,MixRamp,ProductionAsset,ProductionSequence as Sequence,SequenceAudio,SequenceClip,TrackState} from './assets';
import {audioSlice} from './automation';
import {clipSpeed,isTrackLocked,sequenceLayout,overlayTrackIndex,videoTrackKey,audioTrackIndex} from './sequence';
import {fpsExact,frameToAudioSample,secondsToFrame} from './timebase';

const hz=48000;
const ticks=(n:number)=>Math.round(n*hz);
const check=(ok:unknown,message:string)=>{if(!ok)throw Error(message);};
export const routes:AudioRoute[]=['Dialogue','SFX','Ambience','Music'];
export const trimGain=(c:Pick<SequenceClip,'clipGainDb'>)=>10**((c.clipGainDb??0)/20);
export const gainAt=(c:Pick<SequenceClip,'clipGainDb'>,track?:TrackState)=>trimGain(c)*(track?.fader??1);
// Multiply left and right balance factors independently. For example,
// panning one stage left and a later one right can attenuate both channels.
export function combineStrips(a?:SequenceClip['submix'],b?:TrackState):SequenceClip['submix']{
  if(!a&&!b?.pan&&b?.fader===undefined&&!b?.department)return;
  if(!a?.pan||!b?.pan)return {fader:(a?.fader??1)*(b?.fader??1),pan:a?.pan||b?.pan||0,department:b?.department??a?.department};
  const panA=(a?.pan??0)/100,panB=(b?.pan??0)/100;
  const left=(1-Math.max(0,panA))*(1-Math.max(0,panB));
  const right=(1+Math.min(0,panA))*(1+Math.min(0,panB));
  const level=Math.max(left,right);
  return {fader:level*(a?.fader??1)*(b?.fader??1),pan:level?(right-left)/level*100:0,
    department:b?.department??a?.department};
}
export function rampGain(r:MixRamp,n:number){
  const progress=Math.min(1,Math.max(0,(n-r.at)/r.count));
  const value=r.out?1-progress:progress;
  return r.curve==='Linear'?value:Math.sin(value*Math.PI/2);
}
export function validSound(c:SequenceClip){
  const e=c.audioEdges,j=c.audioJoin,m=c.submix;
  if(m!==undefined&&(!m||!Number.isFinite(m.pan)||Math.abs(m.pan)>100||
    !Number.isFinite(m.fader)||m.fader<0||m.fader>16||
    (m.department!==undefined&&!routes.includes(m.department))))return false;
  const offset=(n:number)=>Number.isInteger(n)&&Math.abs(n)<=3600;
  return (c.clipGainDb===undefined||Number.isFinite(c.clipGainDb)&&c.clipGainDb>=-36&&c.clipGainDb<=12)&&
    (e===undefined||!!e&&offset(e.head)&&offset(e.tail)&&[e.headPeer,e.tailPeer].every(id=>id===undefined||typeof id==='string'&&id.length<=100&&id!==c.id))&&
    (j===undefined||!!j&&typeof j.from==='string'&&j.from.length>0&&j.from.length<=100&&j.from!==c.id&&offset(j.frames)&&j.frames>0&&['Linear','Equal Power'].includes(j.curve))&&
    (c.mixRamps===undefined||Array.isArray(c.mixRamps)&&c.mixRamps.length<=2&&c.mixRamps.every(r=>!!r&&
      Number.isSafeInteger(r.at)&&Math.abs(r.at)<=hz*86400&&Number.isSafeInteger(r.count)&&r.count>0&&r.count<=hz*3600&&
      typeof r.out==='boolean'&&['Linear','Equal Power'].includes(r.curve)));
}
export type SoundSlot={
  clip:SequenceClip;track:string;audio:boolean;lo:number;hi:number;
  start:number;end:number;ramps:MixRamp[];incoming?:string;outgoing?:string;
};
export function soundSlots(q:Sequence):SoundSlot[]{
  // Use absolute integer sample positions. Frame-rate conversions happen only at the edit boundaries.
  function slot(clip:SequenceClip,track:string,time:number,audio:boolean):SoundSlot{
    const startFrame=secondsToFrame(time,q.fps);
    const lo=audio?ticks(time):frameToAudioSample(startFrame,q.fps);
    const duration=(clip.end-clip.start)/clipSpeed(clip);
    const hi=audio?lo+ticks(duration):frameToAudioSample(startFrame+Math.max(1,secondsToFrame(duration,q.fps)),q.fps);
    const start=lo+frameToAudioSample(clip.audioEdges?.head??0,q.fps);
    const end=hi+frameToAudioSample(clip.audioEdges?.tail??0,q.fps);
    return {clip,track,audio,lo,hi,start,end,ramps:[]};
  }
  const all=[...sequenceLayout(q.clips,q.fps).map(s=>slot(s.clip,'V1',s.offset,false)),
    ...(q.overlays??[]).map(c=>slot(c,videoTrackKey(overlayTrackIndex(c)),c.offset,false)),
    ...q.audio.map(c=>slot(c,'A'+(1+audioTrackIndex(c)),c.offset,true))];
  const byId=new Map(all.map(s=>[s.clip.id,s]));
  for(const b of all){
    const j=b.clip.audioJoin,a=j&&byId.get(j.from);
    if(!j||!a||a.track!==b.track||a.outgoing||a.lo>=b.lo||Math.abs(a.hi-b.lo)>2||Math.abs(a.end-b.start)>2)continue;
    const count=frameToAudioSample(j.frames,q.fps);
    const from=b.start-Math.floor(count/2),to=from+count;
    a.end=to;b.start=from;a.outgoing=b.clip.id;b.incoming=a.clip.id;
    a.ramps.push({at:from,count,curve:j.curve,out:true});
    b.ramps.push({at:from,count,curve:j.curve,out:false});
  }
  return all;
}
export function editedSound(q:Sequence){
  const map=new Map<string,SoundSlot>();
  if(q.clips.some(c=>c.audioEdges||c.audioJoin)||q.overlays?.some(c=>c.audioEdges||c.audioJoin)||q.audio.some(c=>c.audioEdges||c.audioJoin)){
    for(const s of soundSlots(q))if(s.clip.audioEdges||s.ramps.length)map.set(s.clip.id,s);
  }
  return map;
}
export function localRamps(s:SoundSlot,offset:number){
  return s.ramps.length?s.ramps.map(r=>({...r,at:r.at-ticks(offset)})):undefined;
}
export function soundTiming<T extends SequenceClip>(c:T,s:SoundSlot){
  const rate=clipSpeed(c);
  const head=(s.start-s.lo)/hz,tail=(s.end-s.hi)/hz;
  const start=c.start+head*rate;
  const end=c.end+tail*rate;
  return {...c,...audioSlice(c,head),start:Math.max(0,start),end,offset:s.start/hz,
    audioEdges:undefined,audioJoin:undefined,mixRamps:localRamps(s,s.start/hz)};
}
export function neighbour(slots:SoundSlot[],s:SoundSlot,edge:'head'|'tail'){
  return slots.find(o=>o!==s&&o.track===s.track&&Math.abs(edge==='head'?o.hi-s.lo:s.hi-o.lo)<=2);
}
export function cameraWindow(c:SequenceClip){
  const src=c.cameraAudio;
  if(!src)return c;
  const start=src.start+(c.start-src.anchor)*src.speed/clipSpeed(c);
  return {...c,assetId:src.assetId,takeStack:src.takeStack,start,
    end:Math.min(src.end,start+(c.end-c.start)*src.speed/clipSpeed(c)),speed:src.speed};
}
export function soundLimits(s:SoundSlot,media:ProductionAsset[]){
  const source=cameraWindow(s.clip);
  const asset=media.find(a=>a.id===source.assetId);
  check(asset?.kind===(s.audio?'audio':'video'),'Choose a video or audio source with sound.');
  const stack=source.takeStack??(s.clip as SequenceAudio).cue?.stack;
  const length=stack?.duration??(stack?stack.frames/stack.fps:asset.metadata.duration);
  const rate=clipSpeed(source);
  let pre=source.start,post=(length??source.end)-source.end;
  if(stack){
    const segments=stack.comps.find(x=>x.id===stack.active)?.segments??[];
    const fps=stack.fps===hz?hz:fpsExact(stack.fps);
    const head=segments.find(x=>x.endFrame>source.start*fps+1e-5);
    const tail=segments.find(x=>x.endFrame>=source.end*fps-1e-5);
    if(head)pre=Math.min(pre,source.start+(head.sourceInFrame-head.startFrame)/fps);
    if(tail)post=Math.min(post,(tail.sourceFrames-tail.sourceInFrame+tail.startFrame)/fps-source.end);
  }
  return {start:Math.max(0,s.lo-ticks(pre/rate)),end:s.hi+ticks(post/rate)};
}

export function validateSoundSlots(slots:SoundSlot[],media:ProductionAsset[]){
  for(const s of slots){
    if(s.clip.audioJoin)check(s.incoming,'The audio cut moved. Remove the old crossfade or align the two audio edges.');
    if(!s.clip.audioEdges&&!s.ramps.length)continue;
    const limits=soundLimits(s,media);
    check(s.start>=limits.start-1&&s.start>=0,'Not enough audio before this edit. Shorten the lead or crossfade.');
    check(s.end<=limits.end+1,'Not enough audio after this edit. Shorten the tail or crossfade.');
    check(s.end-s.start>=1&&s.ramps.every(r=>r.at>=s.start&&r.at+r.count<=s.end)&&
      s.ramps.reduce((n,r)=>n+r.count,0)<=s.end-s.start,'The audio edit is longer than the available clip.');
  }
}
function change(q:Sequence,media:ProductionAsset[],patches:Map<string,Partial<SequenceClip>>){
  const slots=soundSlots(q);
  for(const s of slots)if(patches.has(s.clip.id)){
    check(!s.clip.locked&&!isTrackLocked(s.track,q.trackStates),'Unlock the affected clip and track.');
    check(validSound({...s.clip,...patches.get(s.clip.id)}),'Invalid sound edit.');
  }
  const apply=<T extends SequenceClip>(c:T)=>patches.has(c.id)?{...c,...patches.get(c.id)}:c;
  const next={...q,clips:q.clips.map(apply),overlays:q.overlays?.map(apply),audio:q.audio.map(apply)};
  const after=soundSlots(next);
  for(let i=0;i<after.length;i++){
    const s=after[i];
    if(slots[i].start!==s.start||slots[i].end!==s.end||JSON.stringify(s.ramps)!==JSON.stringify(slots[i].ramps))
      check(!s.clip.locked&&!isTrackLocked(s.track,q.trackStates),'Unlock both sides of the audio cut.');
  }
  validateSoundSlots(after,media);
  return next;
}
const edges=(s:SoundSlot,edge:'head'|'tail',n:number,peer?:string):AudioEdges|undefined=>{
  const e={head:0,tail:0,...s.clip.audioEdges,[edge]:n,[edge+'Peer']:n?peer:undefined};
  return e.head||e.tail?e:undefined;
};
export function editAudioEdge(q:Sequence,media:ProductionAsset[],id:string,edge:'head'|'tail',frames:number,paired=true){
  const slots=soundSlots(q),s=slots.find(s=>s.clip.id===id);
  if(!s)throw Error('Choose a clip first.');
  const other=neighbour(slots,s,edge);
  const patches=new Map<string,Partial<SequenceClip>>();
  patches.set(id,{audioEdges:edges(s,edge,frames,paired?other?.clip.id:undefined)});
  if(paired&&other)patches.set(other.clip.id,{audioEdges:edges(other,edge==='head'?'tail':'head',frames,id)});
  return change(q,media,patches);
}
export function crossfade(q:Sequence,media:ProductionAsset[],rightId:string,frames:number,curve:CrossCurve){
  const slots=soundSlots(q),right=slots.find(s=>s.clip.id===rightId);
  if(!right)throw Error('Choose the right-hand clip.');
  const left=neighbour(slots,right,'head');
  if(!left&&frames)throw Error('Choose adjoining clips on the same track.');
  if(frames&&left)check(!left.clip.disabled&&!right.clip.disabled,'Enable both clips to add an audio crossfade.');
  const audioJoin=frames?{from:left.clip.id,frames,curve}:undefined;
  return change(q,media,new Map([[rightId,{audioJoin}]]));
}
export function syncSound(q:Sequence,media:ProductionAsset[],id:string){
  const slots=soundSlots(q),s=slots.find(s=>s.clip.id===id);
  if(!s)throw Error('Select a clip first.');
  const patches=new Map<string,Partial<SequenceClip>>([[id,{audioEdges:undefined,audioJoin:undefined}]]);
  for(const edge of ['head','tail'] as const){
    const other=neighbour(slots,s,edge);
    if(!other)continue;
    const key=edge==='head'?'tail':'head',patch:Partial<SequenceClip>={};
    if(other.clip.audioEdges?.[key==='head'?'headPeer':'tailPeer']===id&&
      s.clip.audioEdges?.[edge==='head'?'headPeer':'tailPeer']===other.clip.id&&other.clip.audioEdges[key]===s.clip.audioEdges[edge])
      patch.audioEdges=edges(other,key,0);
    if(other.clip.audioJoin?.from===id)patch.audioJoin=undefined;
    if(Object.keys(patch).length)patches.set(other.clip.id,patch);
  }
  return change(q,media,patches);
}
export function cutWarning(a:SoundSlot,b:SoundSlot,curve:CrossCurve){
  const left=cameraWindow(a.clip),right=cameraWindow(b.clip);
  const same=left.assetId===right.assetId&&Math.abs(left.end-right.start)<1/hz&&clipSpeed(left)===clipSpeed(right);
  if(same)return curve==='Equal Power'?'Same source in phase · midpoint may peak +3.01 dB. Linear keeps unity gain.':
    'Same source in phase · Linear keeps unity gain.';
  return curve==='Equal Power'?'Check phase and peaks on correlated sound.':'Uncorrelated audio may dip at the centre.';
}

// Order matches the fixed-size, allocation-free strip buffers in timeline-mixer.m.
// Preserve existing meter slots for V1–9, B1–2 and A1–16.
export const meterTracks=[...shootingTargets.slice(0,9),'B1','B2',...Array.from({length:16},(_,i)=>'A'+(i+1)),...shootingTargets.slice(9)];
export type StripReading={peak:number|null;lufs:number|null};
export type MixReading={from:number;to:number;ducked:boolean;strips:Record<string,StripReading>};
export type LiveMeters={strips:number[];master:number[];stamp:number};


// An ordinary timeline move can separate formerly touching clips. Keep the
// owner's custom trim, but never apply a stale join to a new neighbour.
export function reconcileSound(previous:Sequence,next:Sequence,assets:ProductionAsset[]){
  const changed=(q:Sequence)=>[...q.clips,...q.audio,...(q.overlays??[])].some(c=>c.audioJoin||c.audioEdges);
  if(!changed(next)&&!changed(previous))return next;
  const slots=soundSlots(next),byId=new Map(slots.map(s=>[s.clip.id,s]));
  const old=soundSlots(previous);
  for(const a of old){
    const b=byId.get(a.clip.id);
    if(!a.ramps.length&&!b?.ramps.length)continue;
    if(!a.clip.locked&&!isTrackLocked(a.track,previous.trackStates))continue;
    check(b&&b.start===a.start&&b.end===a.end&&JSON.stringify(a.ramps)===JSON.stringify(b.ramps),
      'Unlock both sides of the audio cut before moving it.');
  }
  const detached=new Set<string>();
  for(const s of slots){
    if(!s.clip.audioJoin||s.incoming)continue;
    detached.add(s.clip.id);
  }
  if(detached.size){
    const strip=<T extends SequenceClip>(c:T)=>detached.has(c.id)?{...c,audioJoin:undefined}:c;
    next={...next,clips:next.clips.map(strip),overlays:next.overlays?.map(strip),audio:next.audio.map(strip)};
  }
  validateSoundSlots(detached.size?soundSlots(next):slots,assets);
  return next;
}

export function moveVolumeKeys(keys:NonNullable<SequenceClip['volumeKeys']>,selected:number[],frames:number,
  gain:number,duration:number,fps:number){
  const movable=new Set(selected);
  const active=keys.filter((_,i)=>movable.has(i));
  if(!active.length)return keys;
  // Keep spacing, curve handles and order, including a group next to a fixed key.
  let lo=-Infinity,hi=Infinity;
  for(const [i,key] of keys.entries()){
    if(!movable.has(i))continue;
    const start=i===0?0:movable.has(i-1)?0:keys[i-1].time+1/fps;
    const end=i+1===keys.length||movable.has(i+1)?duration:keys[i+1].time-1/fps;
    lo=Math.max(lo,Math.min(0,Math.ceil((start-key.time)*fps-1e-6)));
    hi=Math.min(hi,Math.max(0,Math.floor((end-key.time)*fps+1e-6)));
  }
  const shift=Math.max(lo,Math.min(hi,Math.round(frames)))/fps;
  const delta=Math.max(-Math.min(...active.map(k=>k.value)),Math.min(2-Math.max(...active.map(k=>k.value)),gain));
  return keys.map((p,i)=>movable.has(i)?{...p,time:Math.max(0,p.time+shift),value:Math.min(2,Math.max(0,p.value+delta))}:p);
}
