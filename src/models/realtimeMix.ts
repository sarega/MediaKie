import {gainAt,combineStrips} from './audioEdit';
import type {ProductionSequence,ProductionAsset,SequenceClip,SequenceAudio} from './assets';
import {audioBus,audioTrackKey} from './sessionPlayback';
import {audioDuration,clipDuration,clipSpeed,projectTrackVisibility,isTrackAudible,overlayTrackIndex,sequenceLayout,videoTrackKey} from './sequence';

// A fixed picture recipe keeps preview jobs stable while the mixer changes.
export function pictureSequence(q:ProductionSequence):ProductionSequence{
  q=projectTrackVisibility(q);
  const neutral=<T extends SequenceClip>(c:T)=>({...c,volume:1,muted:!!c.disabled,audioPan:0,clipGainDb:undefined,submix:undefined,pitchSemitones:undefined,mixRamps:undefined,audioEdges:undefined,audioJoin:undefined,volumeKeys:undefined,panKeys:undefined});
  // Standalone audio (including its tail) belongs to the native transport.
  // No asset, channel, position or trim from A1..A8 enters the picture job.
  return {...q,trackStates:undefined,audioMix:undefined,clips:q.clips.map(neutral),
    overlays:q.overlays?.map(neutral),audio:[]};
}
export function realtimeMix(q:ProductionSequence,assets:ProductionAsset[]){
  const sources=new Map(assets.map(a=>[a.id,a]));
  const stems:{track:string;mixRamps?:SequenceClip['mixRamps'];volumeKeys?:SequenceClip['volumeKeys'];panKeys?:SequenceClip['panKeys'];url:string;start:number;duration:number;rate:number;pitch:number;offset:number;eq:string;bus:number;fadeIn:number;fadeOut:number;incoming:number;outgoing:number}[]=[];
  const controls:number[][]=[];
  function add(c:SequenceClip,offset:number,duration:number,track:string,bus=0,incoming=0,outgoing=0){
    if(c.disabled)return;
    const asset=sources.get(c.assetId);
    if(!asset||asset.kind==='image')return;
    stems.push({track,mixRamps:c.mixRamps,volumeKeys:c.volumeKeys,panKeys:c.panKeys,url:asset.url,start:c.start,rate:clipSpeed(c),pitch:c.pitchSemitones??0,duration,offset,bus,incoming,outgoing,
      fadeIn:Math.min(duration,c.fadeIn??0),fadeOut:Math.min(duration,c.fadeOut??0),eq:(c as SequenceAudio).eqPreset??'flat'});
    const override=(c as SequenceClip&{auditionVolume?:number}).auditionVolume;
    const strip=combineStrips(c.submix,q.trackStates?.[track]);
    const gain=(override??(c.volumeKeys?.length?1:c.volume))*gainAt(c,strip);
    const pan=c.panKeys?.length?0:c.audioPan??0;
    const stage=combineStrips({fader:gain,pan},strip&&{pan:strip.pan});
    const value=stage.fader,balance=stage.pan;
    controls.push([c.muted||!isTrackAudible(track,q.trackStates)?0:value,balance,...(override!==undefined?[1]:[])]);
  }
  const layout=sequenceLayout(q.clips,q.fps);
  layout.forEach((v,i)=>add(v.clip,v.offset,v.duration,'V1',0,v.transitionInDuration,layout[i+1]?.transitionInDuration));
  for(const c of q.overlays??[])add(c,c.offset,clipDuration(c,q.fps),videoTrackKey(overlayTrackIndex(c)));
  for(const c of q.audio){
    add(c,c.offset,audioDuration(c),audioTrackKey(c),audioBus(c,q));
  }
  return {stems:JSON.stringify(stems),controls:JSON.stringify({values:controls,duck:!!q.audioMix?.duckMusicUnderVoice})};
}
export function pictureWithAudition(q:ProductionSequence,draft:{id:string;volume:number}|null){
  if(!draft)return q;
  const update=<T extends SequenceClip>(c:T)=>c.id===draft.id?{...c,volume:draft.volume,...(c.volumeKeys?.length?{auditionVolume:draft.volume}:{})}:c;
  return {...q,clips:q.clips.map(update),audio:q.audio.map(update),overlays:q.overlays?.map(update)};
}
