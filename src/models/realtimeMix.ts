import type {ProductionSequence,ProductionAsset,SequenceClip,SequenceAudio} from './assets';
import {audioBus,audioTrackKey} from './sessionPlayback';
import {clipDuration,clipSpeed,isTrackAudible,overlayTrackIndex,sequenceLayout,videoTrackKey} from './sequence';

// A fixed picture recipe keeps preview jobs stable while the mixer changes.
export function pictureSequence(q:ProductionSequence):ProductionSequence{
  const neutral=<T extends SequenceClip>(c:T)=>({...c,volume:1,muted:false,audioPan:0});
  // Standalone audio (including its tail) belongs to the native transport.
  // No asset, channel, position or trim from A1..A8 enters the picture job.
  return {...q,trackStates:undefined,audioMix:undefined,clips:q.clips.map(neutral),
    overlays:q.overlays?.map(neutral),audio:[]};
}
export function realtimeMix(q:ProductionSequence,assets:ProductionAsset[]){
  const sources=new Map(assets.map(a=>[a.id,a]));
  const stems:{url:string;start:number;duration:number;rate:number;pitch:number;offset:number;eq:string;bus:number;fadeIn:number;fadeOut:number;incoming:number;outgoing:number}[]=[];
  const controls:number[][]=[];
  function add(c:SequenceClip,offset:number,duration:number,track:string,bus=0,incoming=0,outgoing=0){
    const asset=sources.get(c.assetId);
    if(!asset||asset.kind==='image')return;
    stems.push({url:asset.url,start:c.start,rate:clipSpeed(c),pitch:c.pitchSemitones??0,duration,offset,bus,incoming,outgoing,
      fadeIn:Math.min(duration,c.fadeIn??0),fadeOut:Math.min(duration,c.fadeOut??0),eq:(c as SequenceAudio).eqPreset??'flat'});
    controls.push([c.muted||!isTrackAudible(track,q.trackStates)?0:c.volume,c.audioPan??0]);
  }
  const layout=sequenceLayout(q.clips,q.fps);
  layout.forEach((v,i)=>add(v.clip,v.offset,v.duration,'V1',0,v.transitionInDuration,layout[i+1]?.transitionInDuration));
  for(const c of q.overlays??[])add(c,c.offset,clipDuration(c,q.fps),videoTrackKey(overlayTrackIndex(c)));
  for(const c of q.audio){
    add(c,c.offset,clipDuration(c,q.fps),audioTrackKey(c),audioBus(c));
  }
  return {stems:JSON.stringify(stems),controls:JSON.stringify({values:controls,duck:!!q.audioMix?.duckMusicUnderVoice})};
}
export function pictureWithAudition(q:ProductionSequence,draft:{id:string;volume:number}|null){
  if(!draft)return q;
  const update=<T extends SequenceClip>(c:T)=>c.id===draft.id?{...c,volume:draft.volume}:c;
  return {...q,clips:q.clips.map(update),audio:q.audio.map(update),overlays:q.overlays?.map(update)};
}
