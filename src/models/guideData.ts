import {isPictureTrack,isShootingTarget} from './videoTracks';
import { validPlan, referenceIds, type ShootingPlan } from './shooting';
import type { ProductionAsset, ProductionSequence, ProductionStudio, SequenceClip } from './assets';
import { cameraNote, validateCameraScene, type CameraPass, type CameraScene, type CameraShot, passes } from './cameraLab';
import type { DesignRole } from './workshopDesign';
import { designRoles, shotDesigns } from './workshopDesign';
import { createLocalId } from '../lib/localId';
import { frameToAudioSample } from './timebase';

export type DesignPin = { itemId:string; name:string; versionId:string; number:number; role:DesignRole; approvalId:string; assetId:string };
export type Guide = {
  id:string; cameraId:string; storyId?:string;
  clipId:string; bundleId:string; video:string; start:string; end:string;
  originalFrame:number; frames:number; head:number; length:number; pins:DesignPin[]; temporary:string[];
  camera:string;
};
export type Render = { id:string; createdAt:string; scene:CameraScene; pass:CameraPass; guides:Guide[] };
export type GuideSlot = {
  clipId:string; guideId:string; refId:string; from:number; frames:number; sourceIn:number;
  track:string; picture:boolean;
};
export type Intent = {keep:string;vary:string;check:string};
export type GuideApproval = Intent & {
  id:string; guideId:string; at:string; clipId:string; from:number; frames:number; version:number; pictureKey:string;
};
export type GuideDelivery = {
  id:string; clipId:string; approvalId:string; target:'V1'|'V2'|'V3'|'V4'|'V5'; refId:string;
  mode:'ends'|'video'|'refs'; send:string[]; at:string; sequenceId:string; plan:ShootingPlan; maxCredits:number; modelId:string;
};
export type PictureDecision = {
  id:string; clipId:string; deliveryId:string; overlayId:string; assetId:string; at:string; active:boolean; sourceIn:number; test:boolean; overlayKey:string;
};
export type GuideBook = {
  version:1; renders:Render[]; slots:GuideSlot[];
  approvals:GuideApproval[]; deliveries:GuideDelivery[]; decisions:PictureDecision[];
};
export const newBook=():GuideBook=>({version:1,renders:[],slots:[],approvals:[],deliveries:[],decisions:[]});
export const guideMedia=(q:ProductionSequence)=>q?.animatic?[
  ...q.animatic.renders.flatMap(r=>r.guides.flatMap(g=>[g.video,g.start,g.end,...g.pins.map(p=>p.assetId)])),
  ...q.animatic.deliveries.flatMap(d=>[...d.send,...referenceIds(d.plan)]),
  ...q.animatic.decisions.map(d=>d.assetId),
]:[];
export function findGuide(q:ProductionSequence,id:string) {
  for(const render of q.animatic?.renders??[]) {
    const guide=render.guides.find(g=>g.id===id);
    if(guide)return {guide,render,camera:render.scene.shots.find(k=>k.id===guide.cameraId)};
  }
}
export function activeGuide(q:ProductionSequence,clipId:string) {
  const slot=q.animatic?.slots.find(p=>p.clipId===clipId);
  if(!slot)return;
  const record=findGuide(q,slot.guideId);
  return record?{...record,slot}:undefined;
}
// Workshop review needs shot context even when Editing is empty. Derive it
// from the Shooting region only. This view never enters the picture sequence.
export function referenceLocation(q:ProductionSequence, clipId:string) {
  const data=activeGuide(q,clipId);
  if(data?.slot.track!=='Reference')return;
  const {slot,guide}=data;
  const hits=q.shooting?.tracks.flatMap(track=>track.regions.flatMap(r=>
    r.kind==='media'&&r.assetIds.includes(guide.video)&&
      (r.refBundle?.id===slot.refId||r.id==='lab-0-'+guide.cameraId)?[{track,r}]:[]))??[];
  const entry=hits.find(h=>h.r.inFrame===slot.from&&h.r.outFrame===slot.from+slot.frames) ??
    (hits.length===1?hits[0]:undefined);
  if(!entry)return;
  const {track,r}=entry;
  const duration=(r.outFrame-r.inFrame)/q.fps;
  const beat=q.session?.beats.find(b=>b.script?.shotId===guide.cameraId);
  const clip:SequenceClip={
    id:clipId,assetId:guide.video,offset:r.inFrame/q.fps,start:r.sourceIn,end:r.sourceIn+duration,
    volume:0,locked:track.locked,bundle:{schema:1,id:guide.bundleId,shotId:guide.bundleId,versions:[],
      draft:{beatId:beat?.id,media:[],audio:[],prompts:[],context:{camera:guide.camera},muteOriginal:true}},
  };
  return {clip,offset:clip.offset,duration,track:'Reference',region:r,referenceTrack:track};
}

export function storyForCamera(s:ProductionStudio,sceneId:string,cameraId:string) {
  for(const board of s.storyboard?.scenes??[]) {
    const link=board.cameras.find(l=>l.sceneId===sceneId&&l.cameraId===cameraId);
    if(link)return {board,shot:s.shots.find(p=>p.id===link.shotId)};
  }
}
export function designSnapshot(s:ProductionStudio,scene:CameraScene,k:CameraShot) {
  const link=storyForCamera(s,scene.id,k.id);
  const storyId=link?.shot?.id;
  const panel=link?.board.cuts[link.board.active].find(p=>p.shotId===storyId);
  const temporary=panel?.draftId?[panel.draftId]:[];
  const pins:DesignPin[]=[];
  if(link?.shot)for(const {item,approval,version} of shotDesigns(s,link.shot)){
    pins.push({itemId:item.id,name:item.name,role:approval.role,approvalId:approval.id,
      assetId:approval.assetId,versionId:version.id,number:version.number});
  }
  for(const obj of scene.extras) {
    if(!obj.versionId)continue;
    const item=s.development?.items.find(i=>i.id===obj.itemId);
    const version=item?.versions.find(v=>v.id===obj.versionId), approval=version?.approval;
    if(!approval)temporary.push(obj.versionId);
    else if(!pins.some(p=>p.approvalId===approval.id))pins.push({itemId:item.id,name:item.name,role:approval.role,
      approvalId:approval.id,assetId:approval.assetId,versionId:version.id,number:version.number});
  }
  return {storyId,pins,temporary:[...new Set(temporary)]};
}
export function boardMaster(s:ProductionStudio,scene:CameraScene,assets:ProductionAsset[]) {
  const boards=s.storyboard?.scenes.filter(b=>b.master&&b.cameras.some(c=>c.sceneId===scene.id))??[];
  if(boards.length>1)throw Error('Several master tracks are linked. Choose one scene or publish without sound.');
  const b=boards[0];
  if(!b)return;
  const asset=assets.find(a=>a.id===b.master.assetId);
  const start=b.master.startSample, frames=scene.shots.reduce((n,k)=>n+k.frameCount,0);
  const end=start+frameToAudioSample(frames,scene.fps);
  if(!asset?.metadata.duration||Math.round(asset.metadata.duration*48000)<end)
    throw Error('The master ends before the picture. Select a longer recording or publish without sound.');
  return {asset,start,end,board:b};
}
export type RenderMedia = {shotId:string;clip:ProductionAsset;start:ProductionAsset;end:ProductionAsset};
export function describeGuide(studio:ProductionStudio,scene:CameraScene,k:CameraShot,source:RenderMedia,
  clipId:string,bundleId:string,originalFrame:number):Guide {
  return { id:createLocalId(),cameraId:k.id,clipId,bundleId,originalFrame,
    frames:k.frameCount,head:0,length:k.frameCount,video:source.clip.id,start:source.start.id,end:source.end.id,
    camera:cameraNote(scene,k),...designSnapshot(studio,scene,k) };
}
export const renderSnapshot=(scene:CameraScene,pass:CameraPass,guides:Guide[]):Render=>({
  id:createLocalId(),scene:structuredClone(scene),pass,guides,createdAt:new Date().toISOString(),
});

export function validateGuides(q:ProductionSequence,media:Map<string,ProductionAsset>) {
  const book=q.animatic;
  if(book===undefined)return;
  const check=(v:unknown)=>{if(!v)throw Error('Invalid Animatic revision or handoff. Check the guide and its media.');};
  const id=(v:string)=>typeof v==='string'&&v.length>0&&v.length<=100;
  const text=(v:string,max=10000)=>typeof v==='string'&&v.length<=max;
  const date=(v:string)=>typeof v==='string'&&Number.isFinite(Date.parse(v));
  const frame=(v:number,min=0)=>Number.isSafeInteger(v)&&v>=min&&v<=100000000;
  const array=(v:unknown[],max=5000)=>Array.isArray(v)&&v.length<=max;
  const unique=(v:string[])=>new Set(v).size===v.length;
  const guides=new Map<string,Guide>();
  check(book?.version===1&&array(book.renders,1000)&&array(book.slots,2500)&&array(book.approvals)&&
    array(book.deliveries)&&array(book.decisions));
  check(unique(book.renders.map(r=>r.id))&&unique(book.slots.map(p=>p.clipId)));
  for(const r of book.renders) {
    check(id(r.id)&&date(r.createdAt)&&Object.hasOwn(passes,r.pass)&&array(r.guides,500)&&r.guides.length>0);
    validateCameraScene(r.scene);
    for(const g of r.guides) {
      check(id(g.id)&&!guides.has(g.id)&&id(g.clipId)&&id(g.bundleId)&&frame(g.originalFrame)&&
        frame(g.head)&&frame(g.length,1)&&g.head+g.length<=g.frames&&
        (g.storyId===undefined||id(g.storyId))&&text(g.camera)&&
        r.scene.shots.some(k=>k.id===g.cameraId&&g.frames===k.frameCount)&&
        media.get(g.video)?.kind==='video'&&media.get(g.start)?.kind==='image'&&media.get(g.end)?.kind==='image');
      check(array(g.pins,200)&&array(g.temporary,100)&&g.temporary.every(id)&&
        g.pins.every(p=>id(p.approvalId)&&id(p.versionId)&&id(p.itemId)&&frame(p.number,1)&&text(p.name,100)&&
          designRoles.includes(p.role)&&media.get(p.assetId)?.kind==='image')&&unique(g.pins.map(p=>p.approvalId)));
      guides.set(g.id,g);
    }
  }
  for(const p of book.slots)check(id(p.clipId)&&id(p.refId)&&guides.has(p.guideId)&&frame(p.from)&&frame(p.frames,1)&&
    frame(p.sourceIn)&&p.sourceIn===guides.get(p.guideId).head&&p.frames===guides.get(p.guideId).length&&
    p.clipId===guides.get(p.guideId).clipId&&typeof p.picture==='boolean'&&(p.track==='Reference'?!p.picture:isPictureTrack(p.track)));
  check(unique(book.approvals.map(p=>p.id))&&unique(book.deliveries.map(p=>p.id))&&unique(book.decisions.map(p=>p.id)));
  for(const p of book.approvals)check(id(p.id)&&id(p.clipId)&&guides.has(p.guideId)&&frame(p.from)&&frame(p.frames,1)&&
    frame(p.version,1)&&text(p.pictureKey,200000)&&guides.get(p.guideId).clipId===p.clipId&&
    guides.get(p.guideId).length===p.frames&&date(p.at)&&[p.keep,p.vary,p.check].every(v=>text(v,2000)));
  for(const p of book.deliveries) {
    const approval=book.approvals.find(a=>a.id===p.approvalId&&a.clipId===p.clipId);
    const g=approval&&guides.get(approval.guideId);
    const allowed=g&&new Set([...(p.mode==='ends'?[g.start,g.end]:p.mode==='video'?[g.video]:[]),...g.pins.map(i=>i.assetId)]);
    check(id(p.id)&&id(p.refId)&&approval&&id(p.sequenceId)&&id(p.modelId)&&
      Number.isFinite(p.maxCredits)&&p.maxCredits>=0&&p.maxCredits<=1000000&&
      validPlan(p.plan,p.plan?.fps,[...media.values()])&&p.plan.fps===book.renders.find(r=>r.guides.includes(g))?.scene.fps&&isShootingTarget(p.target)&&date(p.at)&&['ends','video','refs'].includes(p.mode)&&
      array(p.send,150)&&unique(p.send)&&p.send.every(id=>media.has(id)&&allowed.has(id)));
  }
  for(const p of book.decisions)check(id(p.id)&&id(p.overlayId)&&media.get(p.assetId)?.kind==='video'&&date(p.at)&&
    frame(p.sourceIn)&&text(p.overlayKey,20000)&&typeof p.test==='boolean'&&
    typeof p.active==='boolean'&&book.deliveries.some(d=>d.id===p.deliveryId&&d.clipId===p.clipId));
}

// Sequence copies share render IDs. Undo may remove a decision or select an
// earlier guide, but the camera and artwork behind a historical ID are fixed.
export function assertGuideHistory(previous:ProductionStudio|undefined,next:ProductionStudio) {
  const books=(s:ProductionStudio|undefined)=>s?
    [s.sequence,...(s.savedSequences??[]).map(p=>p.sequence)].flatMap(q=>q.animatic?[q.animatic]:[]):[];
  const old=books(previous);
  const records=new Map(old.flatMap(b=>b.renders.map(r=>[r.id,r] as const)));
  const known=new Map(old.flatMap(b=>b.renders.flatMap(r=>r.guides.map(g=>[g.id,r.id] as const))));
  const approvals=new Map(old.flatMap(b=>b.approvals.map(a=>[a.id,a] as const)));
  for(const b of books(next)){
    for(const r of b.renders){
      const before=records.get(r.id);
      if((before&&JSON.stringify(before)!==JSON.stringify(r))||r.guides.some(g=>known.has(g.id)&&known.get(g.id)!==r.id))
        throw Error('Render a new guide to change its camera or artwork.');
      records.set(r.id,r);
      for(const g of r.guides)known.set(g.id,r.id);
    }
    for(const a of b.approvals){
      const before=approvals.get(a.id);
      if(before&&JSON.stringify(before)!==JSON.stringify(a))
        throw Error('Approve a new guide version to change its direction.');
      approvals.set(a.id,a);
    }
  }
}
