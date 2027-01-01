import {createLocalId} from '../lib/localId';
import type {ProductionSequence,ProductionAsset,SequenceAudio} from './assets';
import {clipDuration,clipSpeed} from './sequence';
import {cameraBounds,cameraEdit,cameraPlacement,cameraProblem,conformCameraClip,editFrame,lockCameraCue,
  type CameraEdit,type CameraOriginal,type CameraTransfer} from './cameraTiming';
import {insertFinalVideo} from './takeStack';
import {emptyPlan,validPlan,type ReferenceTrack} from './shooting';
import type {SequenceFps} from './timebase';

export type CameraOrigin='phone'|'camera'|'import';
export type CameraGap={startMs:number;endMs:number};
export type CameraSlate={
  id:string; sequenceId:string; anchorFrame:number; fps:SequenceFps;
  source:CameraOrigin; startedAt:string; limit:30|45;
  cueId?:string; cueStart?:number; cueRate?:number; cueAssetId?:string;
  interrupted?:boolean; gaps:CameraGap[]; hybrid?:boolean; rangeFrames?:number;
  guideDelayMs?:number; elapsedMs?:number; dropped?:number; rttMs?:number;
};
export type CameraTake=CameraSlate & {audio:boolean; inputDigest:string;master?:CameraOriginal;
  edit?:CameraEdit;editVersion?:number};
export type CameraSession={
  id:string; url?:string; expires:number; match?:string; device?:string;
  approved:boolean; status:'waiting'|'requesting'|'denied'|'live'|'error';
  offer?:{id:string;sdp:string}; seen:number;
  certificate?:{fingerprint:string;expires:string}; transfer?:CameraTransfer;
};
export const cameraMaxBytes=250*1024*1024;

// Capture at REC, never when the encoder or the upload finishes.
export function cameraSlate(seq:ProductionSequence,sequenceId:string,time:number,source:CameraOrigin,limit:30|45,cueId?:string):CameraSlate{
  return {id:createLocalId(),sequenceId,anchorFrame:Math.max(0,Math.round(time*seq.fps)),fps:seq.fps,
    source,startedAt:new Date().toISOString(),limit,gaps:[],...(cueId?{cueId}:{})};
}
export function cameraFrame(slate:CameraSlate,seq:ProductionSequence){
  return Math.round(slate.anchorFrame*seq.fps/slate.fps);
}
// Containers can include codec padding beyond the final captured frame.
// Keep actual file metadata, but never put that padding past a live cue.
export function cameraDuration(asset:ProductionAsset){
  const take=asset.cameraTake;
  return !take||take.source==='import'?asset.metadata.duration:Math.min(asset.metadata.duration,take.limit);
}
export function cameraCue(clip:SequenceAudio,time:number,fps:number){
  const remaining=clipDuration(clip,fps)-(time-clip.offset);
  if(time<clip.offset||remaining<=0||clip.muted||clip.disabled)return;
  const rate=clipSpeed(clip);
  return {start:clip.start+(time-clip.offset)*rate,remaining,rate,volume:Math.min(1,Math.max(0,clip.volume))};
}
export function cameraInBin(q:ProductionSequence,id:string):ProductionSequence{
  return !q.binAssetIds || q.binAssetIds.includes(id)?q:{...q,binAssetIds:[id,...q.binAssetIds]};
}
export function cameraPlaced(q:ProductionSequence,asset:ProductionAsset){
  return !!cameraPlacement(q,asset).length;
}

export type CameraUse='original'|'Motion'|'Location'|'conform';
export type CameraWork=
  |{kind:'prepare'}
  |{kind:'receive';slate:CameraSlate;blob:Blob;name?:string}
  |{kind:'refresh';id:string}
  |{kind:'timing';id:string;version:number;edit:CameraEdit};
export type CameraSave=(action:CameraWork)=>Promise<ProductionAsset|undefined>;
export function useCameraTake(q:ProductionSequence,sequenceId:string,asset:ProductionAsset,mode:CameraUse,assets:ProductionAsset[]){
  const take=asset.cameraTake;
  if(!take||take.sequenceId!==sequenceId||asset.kind!=='video'||!assets.some(a=>a.id===asset.id))
    throw Error('Return to the original sequence to use this take.');
  if(mode==='conform')return conformCameraClip(q,asset,assets);
  const edit=cameraEdit(asset);
  const issue=take.edit&&cameraProblem(asset,edit,assets,q);
  if(issue)throw Error(issue);
  if(edit.angle==='phone'&&!edit.reviewed)throw Error('Review the original before use.');
  const {media,lead}=cameraBounds(asset,edit,assets);
  const duration=take.edit?(edit.outFrame-edit.inFrame)/take.fps:cameraDuration(asset);
  if(!media||!(duration*q.fps>=1-1e-6))throw Error('The camera source is unavailable.');
  const sourceIn=(edit.inFrame+lead)/take.fps;
  const seq=cameraInBin(q,asset.id),start=editFrame(edit,take,q);
  if(start<0||start/q.fps+duration>14400)throw Error('This take exceeds the editing limit of four hours.');
  if(mode==='original'){
    if(cameraPlaced(seq,asset))throw Error('This take is already at its recording position.');
    const id=createLocalId();
    const result=insertFinalVideo(lockCameraCue(seq,edit),'V1',{id,assetId:media.id,offset:start/q.fps,start:sourceIn,
      end:sourceIn+duration,volume:edit.cameraSound?1:0});
    if(!result.destination)throw Error('No unlocked video track is available here. The take is in the Scene Bin.');
    return {sequence:result.sequence,id,frame:start};
  }
  const plan=seq.shooting??emptyPlan(seq.fps);
  const out=start+Math.max(1,Math.floor(duration*seq.fps+1e-6));
  if(plan.tracks.some(t=>t.role===mode&&t.regions.some(r=>r.kind==='media'&&r.inFrame===start&&r.assetIds.includes(media.id)&&
    Math.abs(r.sourceIn-sourceIn)<1e-6)))
    throw Error('This reference is already on the shot.');
  const track:ReferenceTrack={id:createLocalId(),role:mode,label:asset.name.slice(0,80),
    mute:false,solo:plan.tracks.some(t=>t.solo),locked:false,color:mode==='Motion'?'#2dd4bf':'#fbbf24',
    regions:[{id:createLocalId(),kind:'media',assetIds:[media.id],usage:'reference',inFrame:start,outFrame:out,
      sourceIn,sourceDuration:media.metadata.duration}]};
  const shooting={...plan,tracks:[...plan.tracks,track],durationFrames:Math.max(Math.round(plan.durationFrames),out)};
  if(!validPlan(shooting,q.fps,assets))throw Error('Check the source and track timing.');
  return {sequence:{...seq,shooting},id:undefined,frame:start};
}
