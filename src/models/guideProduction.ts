import {routeDisabled} from './shootingComparison';
import {workshopVideos} from './shootingReferences';
import { createLocalId } from '../lib/localId';
import type { ProductionAsset, ProductionSequence, ProductionStudio, SequenceClip } from './assets';
import { shotTitle } from './cameraLab';
import { activeGuide, referenceLocation, type Guide, type GuideApproval, type GuideDelivery, type Intent, type PictureDecision } from './guideData';
import { guideRegions, tracksFor } from './guideUpdates';
import { isTrackVisible } from './sequence';
import { sequenceIdentity } from './namedSequences';
import { pictureLocation, resolvedDirection } from './productionSession';
import type { SessionShot } from './sessionShooting';
import { type ReferenceRole, type ReferenceTrack, type ShootingPlan, validPlan } from './shooting';
import { compileShootingPlan, type GenerationPlan } from './shootingCompiler';
import { getShootingCapability } from './shootingModels';
import { activeComp, occupied, placeFreeVideo } from './takeStack';
import { fpsExact } from './timebase';
import { designApprovals, withdrawn } from './workshopDesign';

export type GuideOptions=Pick<GuideDelivery,'target'|'mode'|'maxCredits'|'modelId'> & {pins:string[]};
export const guideTargets=['V1','V2','V3','V4','V5'] as const;
const error=(msg:string):never=>{throw Error(msg);};
const iso=()=>new Date().toISOString();
const last=<T,>(arr:T[]|undefined,fn:(x:T)=>boolean)=>arr?.filter(fn).at(-1);
const keyFor=(q:ProductionSequence,c:SequenceClip)=>JSON.stringify([
  q.fps,q.ratio,q.frameSize,c.assetId,c.start,c.end,c.speed,c.disabled,c.transitionIn,c.bundle?.id,
  c.takeStack&&activeComp(c.takeStack),c.bundle?.draft.lockedContext,c.bundle&&resolvedDirection(q,c.bundle.draft),
]);

export function guideState(q:ProductionSequence,clipId:string) {
  const data=activeGuide(q,clipId);
  const loc=referenceLocation(q,clipId)??pictureLocation(q,clipId);
  if(!loc||!data?.camera||!loc.clip.bundle) return;
  const {guide,render,slot}=data;
  const from=Math.round(loc.offset*q.fps),frames=Math.round(loc.duration*q.fps);
  const clip=loc.clip;
  const issue=slot.from!==from||slot.frames!==frames||slot.track!==loc.track||slot.track==='Reference'&&slot.sourceIn!==Math.round(clip.start*q.fps)||render.scene.fps!==q.fps||
    (clip.speed??1)!==1||clip.disabled?'Picture timing changed. Update the selected guide first.':
    clip.locked||q.trackStates?.[loc.track]?.locked?'The destination clip or video track is locked.':'';
  const pictureKey=keyFor(q,clip);
  const previous=last(q.animatic.approvals,a=>a.clipId===clipId);
  const approval=previous?.guideId===guide.id&&previous.from===from&&previous.frames===frames&&
    previous.pictureKey===pictureKey&&!issue?previous:undefined;
  const delivery=approval&&last(q.animatic.deliveries,d=>d.approvalId===approval.id);
  const accepted=last(q.animatic.decisions,d=>d.clipId===clipId&&d.active);
  return {...data,loc,clip,from,frames,issue,pictureKey,approval,previous,delivery,accepted};
}
export function approveGuide(q:ProductionSequence,clipId:string,intent:Intent):ProductionSequence {
  const state=guideState(q,clipId);
  if(!state||state.issue)error(state?.issue||'Select a linked guide.');
  const {keep,vary,check}=intent;
  if(![keep,vary,check].every(v=>v?.trim()&&v.length<=2000))error('Write what to keep, vary and check.');
  const entry:GuideApproval={id:createLocalId(),at:iso(),clipId,guideId:state.guide.id,from:state.from,frames:state.frames,
    version:(state.previous?.version??0)+1,pictureKey:state.pictureKey,keep:keep.trim(),vary:vary.trim(),check:check.trim()};
  return {...q,animatic:{...q.animatic,approvals:[...q.animatic.approvals,entry]}};
}
export function rightsIssue(studio:ProductionStudio,guide:Guide) {
  if(guide.temporary.length)return 'Temporary drawings are for local review. Approve and render the shot again.';
  const index=designApprovals(studio.development);
  for(const pin of guide.pins){
    const source=index.get(pin.approvalId);
    if(!source||source.version.id!==pin.versionId||source.item.id!==pin.itemId||source.approval.role!==pin.role||
      source.approval.assetId!==pin.assetId||withdrawn(studio,pin.approvalId))
      return 'A pinned design is missing or withdrawn. Update the guide before sending.';
  }
  return '';
}
export function destinationIssue(q:ProductionSequence,target:string,from:number,frames:number) {
  if(!guideTargets.some(k=>k===target))return 'Choose a video track above the guide.';
  if(q.trackStates?.[target]?.locked)return 'The target video track is locked.';
  if(!isTrackVisible(target,q.trackStates))return 'The target video track is hidden.';
  if(occupied(q,target,from/q.fps,(from+frames)/q.fps))return 'The target range is occupied. Try another track.';
  return '';
}
const roleFor=(role:string):ReferenceRole=>role==='face'||role==='profile'?'Character':
  role==='wardrobe'?'Wardrobe':role==='plan'?'Location':'Object';

function makeDelivery(s:ProductionStudio,clipId:string,options:GuideOptions):GuideDelivery {
  const q=s.sequence,state=guideState(q,clipId);
  if(!state?.approval)error('Approve this guide first.');
  const {approval,guide,slot,render,camera,clip,from,frames}=state;
  const {target,mode,maxCredits,modelId,pins}=options;
  const occupied=destinationIssue(q,target,from,frames);
  if(occupied)error(occupied);
  if(state.accepted)error('Return to the guide before choosing another picture.');
  if(!Number.isFinite(maxCredits)||maxCredits<0||maxCredits>1000000)error('Enter a valid credit limit.');
  const cap=getShootingCapability(modelId);
  if(!cap||cap.modality!=='video')error('Select a video model.');
  if(!['ends','video','refs'].includes(mode)||pins.some(id=>!guide.pins.some(p=>p.approvalId===id)))
    error('Review the selected references.');
  if(mode==='ends'&&!cap.supportsFirstLast)error('This model does not support start and end frames.');
  if(mode==='video'&&!cap.maxVideos)error('This model cannot use a video guide.');
  if(mode==='ends'&&pins.length)
    error('Use start and end frames alone for this model.');
  const scope=new Set([...(mode==='ends'?[guide.start,guide.end]:mode==='video'?[guide.video]:[]),
    ...guide.pins.filter(p=>pins.includes(p.approvalId)).map(p=>p.assetId)]);
  const restricted=rightsIssue(s,guide);
  if(restricted&&scope.size)error(restricted);
  const scene=render.scene;
  const title=shotTitle(camera,scene.shots.indexOf(camera)).slice(0,100);
  const members=guideRegions(guide,scene,camera,slot,title,()=>createLocalId());
  const tracks=mode==='video'?tracksFor(members):[];
  const base=()=>({id:createLocalId(),inFrame:from,outFrame:from+frames,refBundle:{id:slot.refId,name:title}});
  for(const p of guide.pins){
    if(!pins.includes(p.approvalId))continue;
    const t:ReferenceTrack={id:createLocalId(),label:(p.name+' · '+p.role+' v'+p.number).slice(0,200),
      role:roleFor(p.role),color:'#c4b5fd',mute:false,solo:false,locked:false,
      regions:[{...base(),kind:'media',assetIds:[p.assetId],sourceIn:0,usage:'reference'}]};
    tracks.push(t);
  }
  // Keep intent notes in the scoped shot. A separate, optional provider
  // request uses exactly this shot and never the neighbouring reference rows.
  const context=resolvedDirection(q,clip.bundle.draft);
  const directionText=['Keep: '+approval.keep,'Vary: '+approval.vary,'Check: '+approval.check,
    ...Object.entries(context).filter(([k,v])=>v&&k!=='camera'||
      k==='camera'&&clip.bundle.draft.lockedContext?.includes('camera')).map(([k,v])=>k+': '+v)].join('\n');
  tracks.push({id:createLocalId(),label:'Prompt',role:'Direction',color:'#2dd4bf',locked:false,mute:false,solo:false,
    regions:[{...base(),kind:'text',text:directionText}]});
  const plan:ShootingPlan={version:1,fps:q.fps,durationFrames:from+frames,tracks,directorState:{
    modality:'video',draftVideo:false,modelId,resolution:cap.defaultResolution,target,
    spanSec:frames/q.fps,fineSpan:!Number.isInteger(frames/q.fps),directionText,
    ...(mode==='ends'?{firstFrameAssetId:guide.start,lastFrameAssetId:guide.end}:{}),
    ...(q.shooting?.directorState?.sceneRules?{sceneRules:structuredClone(q.shooting.directorState.sceneRules)}:{}),
  }};
  return {id:createLocalId(),at:iso(),target,mode,send:[...scope],plan,maxCredits,modelId,refId:slot.refId,
    clipId,approvalId:approval.id,sequenceId:sequenceIdentity(s).id};
}
export function previewDelivery(s:ProductionStudio,assets:ProductionAsset[],clipId:string,options:GuideOptions) {
  const delivery=makeDelivery(s,clipId,options);
  const q=s.sequence,{approval}=guideState(q,clipId);
  const {plan,modelId,sequenceId}=delivery, dir=plan.directorState;
  if(!validPlan(plan,q.fps,assets))error('Check the bundle media and timing.');
  const preview=compileShootingPlan({plan,assets,sequenceId,modelId,ratio:q.ratio,resolution:dir.resolution,
    directionText:dir.directionText,requestRange:[approval.from,approval.from+approval.frames],
    firstFrameAssetId:dir.firstFrameAssetId,lastFrameAssetId:dir.lastFrameAssetId,sceneRules:dir.sceneRules});
  return {delivery,preview};
}
export function prepareDelivery(s:ProductionStudio,assets:ProductionAsset[],clipId:string,options:GuideOptions) {
  const {delivery,preview}=previewDelivery(s,assets,clipId,options);
  const q=s.sequence;
  return {sequence:{...q,animatic:{...q.animatic,deliveries:[...q.animatic.deliveries,delivery]}},delivery,preview};
}
export function openDelivery(q:ProductionSequence,id:string,sequenceId:string) {
  const d=q.animatic?.deliveries.find(r=>r.id===id);
  const state=d&&guideState(q,d.clipId);
  if(!state||state.delivery?.id!==id||d.sequenceId!==sequenceId)
    error('This handoff is outdated. Prepare the current shot again.');
  const {clip,from}=state;
  // Editable shooting draft is isolated from the primary edit and from other
  // deliveries. Preserve the context and locks for retakes of this delivery.
  const draft=clip.bundle.draft;
  const send=new Set(d.send);
  const media=[...new Set([...send,...d.plan.tracks.flatMap(t=>t.regions.flatMap(r=>r.kind==='media'?r.assetIds:[]))])];
  const bundle={...clip.bundle,id:d.id,shotId:d.id,parentTakeId:undefined,versions:[],draft:{
    ...draft,shootingDraft:undefined,frameIds:undefined,media:media.map(assetId=>({
      id:createLocalId(),assetId,role:send.has(assetId)?'Reference' as const:'Guide' as const})),
  }};
  const shot:SessionShot={bundle,anchorFrame:from,clipId:d.clipId,guideDeliveryId:id};
  return {shot,plan:d.plan};
}
export function editDelivery(q:ProductionSequence,id:string,plan:ShootingPlan) {
  const d=q.animatic?.deliveries.find(r=>r.id===id);
  if(!d||guideState(q,d.clipId)?.delivery?.id!==id)error('This handoff is outdated. Prepare the current shot again.');
  return {...q,animatic:{...q.animatic,deliveries:q.animatic.deliveries.map(row=>row.id===id?{...row,plan}:row)}};
}

// Re-check the current clip, intent, exact files, destination and cost at
// submission, even if the director has edited the draft since preparation.
export function submissionIssue(s:ProductionStudio,d:GuideDelivery,plan:GenerationPlan,target:string,
  disabledIds:string[]=[]) {
  const q=s.sequence;
  const state=guideState(q,d.clipId);
  if(!state?.delivery||state.delivery.id!==d.id||sequenceIdentity(s).id!==d.sequenceId||
    plan.sequenceId!==d.sequenceId||plan.fps!==q.fps||
    plan.requestRange[0]!==state.from||plan.requestRange[1]!==state.from+state.frames)
    return 'This handoff is outdated. Prepare the current shot again.';
  const restricted=rightsIssue(s,state.guide);
  if(restricted)return restricted;
  if(target!==d.target||plan.capability.logicalId!==d.modelId||routeDisabled(plan.capability,disabledIds,plan.payload))
    return 'Review the model and target in Workshop Production.';
  const issue=destinationIssue(q,target,state.from,state.frames);
  if(issue)return issue;
  const included=plan.manifest.filter(m=>m.status==='included');
  if(included.length!==d.send.length||d.send.some(id=>!included.some(m=>m.assetId===id))||
    included.some(m=>!d.send.includes(m.assetId)||m.kind==='audio')||
    (d.mode==='ends'&&(!included.some(m=>m.roleSlot==='first'&&m.assetId===state.guide.start)||
      !included.some(m=>m.roleSlot==='last'&&m.assetId===state.guide.end)))||
    (d.mode!=='ends'&&included.some(m=>m.roleSlot!=='reference')))
    return 'Files differ from the approved list. Review the handoff in Production.';
  if(plan.status==='blocked')return 'Fix the model requirements before sending.';
  if(!d.maxCredits)return 'Local rehearsal. Set a credit limit in Production before generating.';
  if(plan.costEstimate.unknown||!Number.isFinite(plan.costEstimate.credits))return 'Price unavailable. Keep this rehearsal local.';
  if(plan.costEstimate.credits>d.maxCredits)return 'The estimate exceeds the approved limit.';
  return '';
}

export function pictureIssue(s:ProductionStudio,id:string,asset:ProductionAsset|undefined,sourceIn=0) {
  const q=s.sequence;
  const d=q.animatic?.deliveries.find(r=>r.id===id);
  const state=d&&guideState(q,d.clipId);
  if(!state||state.delivery?.id!==id||sequenceIdentity(s).id!==d.sequenceId)
    return 'This handoff is outdated. Prepare the current shot again.';
  if(state.accepted)return 'Return to the guide before choosing another picture.';
  if(workshopVideos(q,s).has(asset?.id))return 'Choose a finished take instead of a guide.';
  const issue=destinationIssue(q,d.target,state.from,state.frames);
  if(issue)return issue;
  if(!asset||asset.kind!=='video')return 'Choose a Library video to compare.';
  if(!Number.isInteger(sourceIn)||sourceIn<0||!asset.metadata.duration||
    Math.round(asset.metadata.duration*fpsExact(q.fps))<sourceIn+state.frames)
    return 'The take is too short for this cut. Select another video or change the start frame.';
  const snapshot=s.shootingTakes?.snapshots.find(p=>p.guideDeliveryId&&
    s.shootingTakes.jobs.some(job=>job.snapshotId===p.snapshotId&&job.outputAssetIds.includes(asset.id)));
  if(snapshot&&(snapshot.guideDeliveryId!==id||snapshot.sequenceId!==d.sequenceId||snapshot.target!==d.target||
    snapshot.anchorFrame!==state.from||snapshot.requestRange[1]!==state.from+state.frames))
    return 'This result is from another handoff. Compare it without replacing the picture.';
  return '';
}
export function acceptPicture(s:ProductionStudio,id:string,asset:ProductionAsset,sourceIn=0,test=true):ProductionSequence {
  const issue=pictureIssue(s,id,asset,sourceIn);
  if(issue)error(issue);
  const q=s.sequence,d=q.animatic.deliveries.find(r=>r.id===id);
  const state=guideState(q,d.clipId);
  if(!test&&rightsIssue(s,state.guide))error('Update temporary or withdrawn designs before choosing a final picture.');
  const clip:SequenceClip={id:createLocalId(),assetId:asset.id,offset:state.from/q.fps,
    start:sourceIn/q.fps,end:(sourceIn+state.frames)/q.fps,volume:0,muted:true};
  const next=placeFreeVideo(q,d.target,clip);
  if(q===next)error('Review the destination and track locks.');
  const isGuide=q.animatic.renders.some(r=>r.guides.some(g=>g.video===asset.id));
  const decision:PictureDecision={id:createLocalId(),at:iso(),deliveryId:id,clipId:d.clipId,
    overlayId:clip.id,assetId:asset.id,sourceIn,active:true,test:test||isGuide,
    overlayKey:JSON.stringify(pictureLocation(next,clip.id).clip)};
  return {...next,binAssetIds:[...new Set([...(q.binAssetIds??[]),asset.id])],
    animatic:{...q.animatic,decisions:[...q.animatic.decisions,decision]}};
}
export function restorePicture(q:ProductionSequence,id:string) {
  const record=q.animatic?.decisions.find(d=>d.id===id&&d.active);
  if(!record)error('This picture has already been restored.');
  const old=pictureLocation(q,record.overlayId);
  if(old&&(old.clip.locked||q.trackStates?.[old.track]?.locked))error('The target video track is locked.');
  if(old&&JSON.stringify(old.clip)!==record.overlayKey)
    error('The accepted picture has been edited. Review it in Editing before restoring.');
  return {...q,clips:q.clips.filter(c=>c.id!==record.overlayId),
    ...(q.overlays?{overlays:q.overlays.filter(c=>c.id!==record.overlayId)}:{}),
    animatic:{...q.animatic,decisions:q.animatic.decisions.map(d=>d.id===id?{...d,active:false}:d)}};
}
export function guideReport(q:ProductionSequence) {
  const book=q.animatic;
  const warning:{clipId:string;from:number;reason:string}[]=[];
  const clips=[...q.clips,...(q.overlays??[])];
  const voices=[...q.audio,...clips.flatMap(c=>c.bundle?.draft.audio??[])].filter(a=>a.cue?.guide&&!a.disabled);
  if(!book){
    if(q.session?.script?.source?.projectId==='mediakie:camera-lab')for(const c of clips){
      if(!c.disabled)warning.push({clipId:c.id,from:Math.round(pictureLocation(q,c.id).offset*q.fps),reason:'Guide or unverified picture'});
    }
    return {warning,voices};
  }
  const guides=new Set(book.renders.flatMap(r=>r.guides.map(g=>g.video)));
  const checked=new Set<string>();
  for(const slot of book.slots){
    const state=guideState(q,slot.clipId);
    if(!state)continue;
    if(slot.track==='Reference'&&!state.accepted)continue;
    checked.add(state.clip.id);
    const ref=state.accepted;
    const top=ref&&pictureLocation(q,ref.overlayId);
    const active=top&&JSON.stringify(top.clip)===ref.overlayKey&&isTrackVisible(top.track,q.trackStates);
    const changed=!state.approval||ref&&state.delivery?.id!==ref.deliveryId;
    const reason=!active?'Guide or unverified picture':ref.test?'Test take':changed?'Changed since approval':'';
    if(reason)warning.push({clipId:slot.clipId,from:state.from,reason});
    if(active)checked.add(ref.overlayId);
  }
  for(const c of clips){
    if(c.disabled||checked.has(c.id))continue;
    if(guides.has(c.assetId)||c.takeStack&&activeComp(c.takeStack).segments.some(z=>guides.has(z.assetId)))
      warning.push({clipId:c.id,from:Math.round(pictureLocation(q,c.id).offset*q.fps),reason:'Guide or unverified picture'});
  }
  return {warning,voices};
}

export function exportGuideReport(s:ProductionStudio) {
  const all=[{...sequenceIdentity(s),sequence:s.sequence},...(s.savedSequences??[])];
  const seen=new Set<string>();
  const rows:{name:string;id:string;frame:number;clipId:string;reason:string}[]=[];
  let voices=0;
  // A nested edit can contain guides even when the parent has no camera data.
  // Conservatively list each linked timeline once, including trimmed handles.
  function visit(id:string) {
    if(seen.has(id))return;
    seen.add(id);
    const entry=all.find(r=>r.id===id);
    if(!entry)return;
    const report=guideReport(entry.sequence);
    voices+=report.voices.length;
    for(const item of report.warning)rows.push({name:entry.name,id,frame:item.from,clipId:item.clipId,reason:item.reason});
    for(const p of s.story?.placements??[])if(p.parentSequenceId===id)visit(p.childSequenceId);
  }
  visit(sequenceIdentity(s).id);
  return {rows,voices};
}
