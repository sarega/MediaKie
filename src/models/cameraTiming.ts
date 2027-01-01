import type {ProductionAsset,ProductionSequence,SequenceClip} from './assets';
import type {CameraTake} from './cameraTake';
import {clipDuration,clipSpeed,isTrackLocked,overlayTrackIndex,sequenceLayout,videoTrackKey} from './sequence';
import {audioTrackKey} from './sessionPlayback';

export type CameraCheck={
  at:number; deltaFrames:number; reliable:boolean;
};
export type CameraClock={
  frames:number; firstMs:number; lastMs:number; maxGapMs:number; variable:boolean;
};
export type CameraOriginal={
  assetId:string; digest:string; audio:boolean; bytes:number;
  only:boolean; leadFrames:number; live?:CameraClock; phone?:CameraClock;
  checks:CameraCheck[]; matched:boolean; receivedAt:string; transferMs:number;
};
export type CameraTransfer={
  id:string; received:number; total:number;
  phase:'armed'|'recording'|'uploading'|'checking'|'received'|'failed'|'cancelled';
};
export type CameraArm={id:string; ticket:string; receiver:string; maxMs:number};

// All edits are integer frames at the take's original sequence rate. The
// camera slate stays immutable even when the director chooses a different cue.
// The phone file may contain handles before and after the live recording.
export type CameraEdit={
  angle:'live'|'phone'; inFrame:number; outFrame:number;
  leadFrames:number; offsetFrames:number; zeroFrame:number;
  cueId?:string; cueStart?:number; cueRate?:number; cueAssetId?:string;
  lockCue:boolean; cameraSound:boolean; favorite:boolean; reviewed:boolean;
};
export function cameraBounds(asset:ProductionAsset,edit:CameraEdit,assets:ProductionAsset[]){
  const take=asset.cameraTake;
  const phone=edit.angle==='phone';
  const media=phone?assets.find(a=>a.id===take.master?.assetId):asset;
  const lead=phone?edit.leadFrames:0;
  const limit=take.source==='import'?Infinity:take.limit;
  const max=Math.max(0,Math.floor(Math.min(limit,(media?.metadata.duration??0)-lead/take.fps)*take.fps+1e-6));
  return {media,lead,min:Math.max(0,-lead),max};
}
export function cameraEdit(asset:ProductionAsset):CameraEdit{
  const t=asset.cameraTake;
  if(t.edit)return t.edit;
  const only=t.master?.only;
  const leadFrames=t.master?.leadFrames??0;
  const duration=Math.min(t.source==='import'?Infinity:t.limit,asset.metadata.duration-(only?leadFrames/t.fps:0));
  return {angle:only?'phone':'live',inFrame:0,outFrame:Math.max(1,Math.floor(duration*t.fps+1e-6)),
    zeroFrame:t.anchorFrame,offsetFrames:0,leadFrames,cueId:t.cueId,cueStart:t.cueStart,cueAssetId:t.cueAssetId,
    cueRate:t.cueRate,lockCue:false,cameraSound:!t.cueId&&t.audio,favorite:false,reviewed:false};
}
export function editFrame(edit:CameraEdit,take:CameraTake,seq:ProductionSequence){
  // When cutting to music, trimming the head must not pull the rest of the
  // performance out of sync. Free takes drop the chosen section at the mark.
  return Math.round((edit.zeroFrame+edit.offsetFrames+(edit.cueId?edit.inFrame:0))*seq.fps/take.fps);
}
export function cameraCueAt(seq:ProductionSequence,cueId:string,seconds:number){
  const clip=seq.audio.find(a=>a.id===cueId);
  if(!clip||seconds<clip.offset-1e-6||seconds>=clip.offset+clipDuration(clip,seq.fps))return;
  const cueRate=clipSpeed(clip);
  return {cueId:clip.id,cueAssetId:clip.assetId,cueRate,cueStart:clip.start+Math.max(0,seconds-clip.offset)*cueRate};
}
export function cameraProblem(asset:ProductionAsset,e:CameraEdit,assets:ProductionAsset[],seq:ProductionSequence){
  const t=asset.cameraTake;
  if(!e||!['live','phone'].includes(e.angle)||t.master?.only&&e.angle!=='phone'||
    ![e.leadFrames,e.zeroFrame,e.offsetFrames,e.inFrame,e.outFrame].every(Number.isSafeInteger)||
    ![e.lockCue,e.cameraSound,e.favorite,e.reviewed].every(value=>typeof value==='boolean')||
    Math.abs(e.leadFrames)>t.fps*60||Math.abs(e.offsetFrames)>t.fps*14400||e.zeroFrame<0||e.zeroFrame>t.fps*14400)
    return 'Check the source and track timing.';
  const {media,min,max}=cameraBounds(asset,e,assets);
  if(!media||media.kind!=='video')return 'The camera source is unavailable.';
  if(e.inFrame<min||e.outFrame<=e.inFrame||e.outFrame>max||(e.outFrame-e.inFrame)*seq.fps/t.fps<1-1e-6)
    return 'The source does not cover this range. Adjust In, Out or the phone alignment.';
  const frame=editFrame(e,t,seq);
  if(frame<0||frame/seq.fps+(e.outFrame-e.inFrame)/t.fps>14400)return 'Check the source and track timing.';
  if(e.cueId){
    const cue=cameraCueAt(seq,e.cueId,e.zeroFrame/t.fps);
    if(!cue||cue.cueAssetId!==e.cueAssetId||!Number.isFinite(e.cueStart)||
      Math.abs(e.cueStart-cue.cueStart)>0.001||cue.cueRate!==e.cueRate)
      return 'The guide changed. Choose its start again or select a free take.';
  }else if(e.lockCue||e.cueId!==undefined||e.cueAssetId!==undefined||e.cueRate!==undefined||e.cueStart!==undefined){
    return 'Check the source and track timing.';
  }
}
export function lockCameraCue(seq:ProductionSequence,e:CameraEdit){
  if(!e.lockCue||!e.cueId)return seq;
  const guide=seq.audio.find(a=>a.id===e.cueId);
  if(!guide)throw Error('The guide changed. Choose its start again or select a free take.');
  const key=audioTrackKey(guide);
  return {...seq,trackStates:{...seq.trackStates,[key]:{...seq.trackStates?.[key],locked:true}}};
}
function placements(q:ProductionSequence){
  return [...sequenceLayout(q.clips,q.fps).map(({clip,offset})=>({clip,offset,track:'V1'})),
    ...(q.overlays??[]).map(clip=>({clip,offset:clip.offset,track:videoTrackKey(overlayTrackIndex(clip))}))];
}
export function cameraPlacement(q:ProductionSequence,asset:ProductionAsset,edit=cameraEdit(asset)){
  const t=asset.cameraTake;
  const frame=editFrame(edit,t,q);
  return placements(q).filter(({clip,offset})=>{
    const isPhone=clip.assetId===t.master?.assetId;
    if(!isPhone&&clip.assetId!==asset.id||Math.round(offset*q.fps)!==frame)return false;
    const lead=isPhone?edit.leadFrames:0;
    return Math.round(clip.start*t.fps)===edit.inFrame+lead;
  });
}

// Only an explicit command may conform an existing preview. Refuse to
// reinterpret an edited, locked, ambiguous or incompletely covered shot.
export function conformCameraClip(q:ProductionSequence,asset:ProductionAsset,assets:ProductionAsset[]){
  const e=cameraEdit(asset),t=asset.cameraTake;
  const issue=cameraProblem(asset,e,assets,q);
  if(issue)throw Error(issue);
  const picks=cameraPlacement(q,asset,e);
  if(e.angle!=='phone'||!e.reviewed||!t.master||t.master.only||picks.length!==1||picks[0].clip.assetId!==asset.id)
    throw Error('Select one reviewed phone original for this preview.');
  const {clip,track}=picks[0];
  if(clip.locked||isTrackLocked(track,q.trackStates)||clip.takeStack||clip.bundle||clip.cameraAudio||
    clip.motionSource||clip.groupId||clipSpeed(clip)!==1||clip.upscale||
    Math.abs(clip.start-e.inFrame/t.fps)>1e-5||Math.abs(clip.end-e.outFrame/t.fps)>=1/t.fps-1e-6)
    throw Error('This cut changed or is locked. The preview has been kept.');
  const start=clip.start+e.leadFrames/t.fps,end=start+(clip.end-clip.start);
  const original=assets.find(a=>a.id===t.master.assetId);
  if(start<0||end>original.metadata.duration+1e-6||(!t.master.audio&&t.audio&&clip.volume&&!clip.muted))
    throw Error('The original does not cover the existing cut and sound.');
  const swap=<T extends SequenceClip>(c:T):T=>c.id!==clip.id?c:{...c,assetId:original.id,start,end};
  const sequence={...q,clips:q.clips.map(swap),overlays:q.overlays?.map(swap)};
  return {sequence,id:clip.id,frame:editFrame(e,t,q)};
}
