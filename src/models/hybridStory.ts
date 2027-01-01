import type {ProductionAsset,ProductionSequence,ProductionStudio,SequenceClip} from './assets';
import {sequenceIdentity} from './namedSequences';
import {clipDuration,clipSpeed,isTrackLocked,isTrackVisible,overlayTrackIndex,sequenceLayout,videoTrackKey} from './sequence';
import {insertFinalVideo} from './takeStack';
import {cameraCueAt} from './cameraTiming';
import {audioTrackKey} from './sessionPlayback';
import {createLocalId} from '../lib/localId';
import {emptyHybrid,stampHybrid,type HybridProduction,type HybridShot,type SongCue,type TakeDecision} from './hybridData';
import {cueMatches} from './hybridShot';
import type {ShootingTakeStore} from './shootingTakes';

export function takesFor(store:ShootingTakeStore,shot:string){
  return store.snapshots.filter(s=>s.hybrid?.kind==='clip'&&s.hybrid.owner===shot)
    .flatMap(s=>{
      const job=store.jobs.find(j=>j.snapshotId===s.snapshotId);
      if(!job||!['ready','inserted'].includes(job.status))return [];
      return job.outputAssetIds.map(assetId=>({assetId,job,snapshot:s}));
    });
}
export function latestReviews(decisions:TakeDecision[]){
  // Decisions are stored newest first. A second review of an output
  // should not count as another generated take.
  const reviewed=new Map<string,TakeDecision>();
  for(const d of decisions)if(d.requestId&&!reviewed.has(d.requestId))reviewed.set(d.requestId,d);
  return reviewed;
}
type ModelTotals={
  model:string;provider:string;total:number;selected:number;rejected:number;failed:number;
  reported:number;credits:number;timed:number;elapsed:number;
  issues:{shot:string;message:string}[];
};
// Include the cost of unsuccessful attempts, keeping unknown bills and
// durations distinct from a measured zero. Stills have their own budget.
export function modelOutcomes(h:HybridProduction,store:ShootingTakeStore,sequenceId:string){
  const reviews=latestReviews(h.decisions);
  const shots=new Map(h.shots.filter(s=>s.sequenceId===sequenceId).map(s=>[s.id,s]));
  const jobs=new Map(store.jobs.map(j=>[j.snapshotId,j]));
  const totals=new Map<string,ModelTotals>();
  for(const s of store.snapshots){
    if(s.hybrid?.kind!=='clip'||s.sequenceId!==sequenceId||!shots.has(s.hybrid.owner))continue;
    const key=JSON.stringify([s.provider,s.modelId]);
    const row:ModelTotals=totals.get(key)??{model:s.modelId,provider:s.provider,total:0,selected:0,rejected:0,failed:0,
      reported:0,credits:0,timed:0,elapsed:0,issues:[]};
    const j=jobs.get(s.snapshotId),d=reviews.get(s.requestId);
    row.total++;
    if(Number.isFinite(j?.actualCredits)){row.reported++;row.credits+=j.actualCredits;}
    if(Number.isFinite(j?.durationMs)){row.timed++;row.elapsed+=j.durationMs;}
    if(j?.status==='failed')row.failed++;
    else if(d?.shot===s.hybrid.owner&&j?.outputAssetIds.includes(d.assetId))row[d.status]++;
    const message=j?.errorMessage||(d?.status==='rejected'&&d.note);
    if(message)row.issues.push({shot:s.hybrid.owner,message});
    totals.set(key,row);
  }
  return [...totals.values()].map(row=>({...row,
    costPerSelected:row.selected&&row.reported===row.total?row.credits/row.selected:null,
    secondsPerSelected:row.selected&&row.timed===row.total?row.elapsed/1000/row.selected:null,
  }));
}
export function pictureCuts(q:ProductionSequence){
  return [...sequenceLayout(q.clips,q.fps).map(({clip,offset})=>({clip,offset,track:'V1'})),
    ...(q.overlays??[]).map(clip=>({clip,offset:clip.offset,track:videoTrackKey(overlayTrackIndex(clip))}))]
    .map(c=>({...c,from:Math.round(c.offset*q.fps),to:Math.round((c.offset+clipDuration(c.clip,q.fps))*q.fps)}))
    .sort((a,b)=>a.from-b.from||a.track.localeCompare(b.track));
}
export function takeRange(s:HybridShot,asset:ProductionAsset,sourceIn=0){
  const live=asset.id===s.source?.assetId;
  const start=live?s.source.sourceIn:sourceIn;
  const from=!live&&s.task==='extend'?s.range[1]:s.range[0];
  const available=Math.floor(((asset.metadata.duration??0)-start)*s.fps+1e-5);
  const wanted=s.range[1]-s.range[0];
  const frames=Math.max(0,Math.min(wanted,available));
  return {from,frames,wanted,short:frames<wanted,start,end:start+frames/s.fps,live};
}
export function makeDecision(s:HybridShot,asset:ProductionAsset,store:ShootingTakeStore,input:{
  status:TakeDecision['status'];note:string;checks:string[];sourceIn:number;trialId?:string;
}):TakeDecision{
  const {live,start}=takeRange(s,asset,input.sourceIn);
  const result=live?undefined:takesFor(store,s.id).find(t=>t.assetId===asset.id);
  const ticket=result?.snapshot.hybrid;
  return {...stampHybrid(),status:input.status,note:input.note.trim(),checks:[...new Set(input.checks)],shot:s.id,
    assetId:asset.id,source:live?'live':s.intent==='ai'?'ai':'converted',sourceIn:start,
    requestId:result?.snapshot.requestId,trialId:live?undefined:ticket?.kind==='clip'?ticket.trialId:input.trialId};
}
export function cueValid(q:ProductionSequence,c:SongCue){
  const clip=q.audio.find(a=>a.id===c.audioId);
  return q.fps===c.fps&&!!clip&&cueMatches(q,c.anchor)&&
    c.to<=Math.floor((clip.offset+clipDuration(clip,q.fps))*q.fps+1e-5);
}

export function placeDecision(studio:ProductionStudio,decision:TakeDecision,asset:ProductionAsset,options:{
  sound:boolean;allowShort:boolean;replaceId?:string;
}){
  const {sequence:q,hybrid:h}=studio;
  const s=h?.shots.find(v=>v.id===decision.shot);
  const sequenceId=sequenceIdentity(studio).id;
  if(!s||sequenceId!==s.sequenceId||s.fps!==q.fps||decision.status!=='selected')
    throw Error('Sequence format changed. Review the shot again.');
  if(asset.kind!=='video'||asset.id!==decision.assetId)throw Error('Choose a take or video');
  const {from,start,end,frames,short,live}=takeRange(s,asset,decision.sourceIn);
  if(!Number.isFinite(start)||start<0||!Number.isFinite(end)||frames<1||from+frames>14400*q.fps||
    short&&(live||!options.allowShort))throw Error('The source does not cover this range. Adjust In, Out or the phone alignment.');
  if(!cueMatches(q,s.source)||h.cues.some(c=>c.sequenceId===sequenceId&&c.from/c.fps<(from+frames)/q.fps&&
    c.to/c.fps>from/q.fps&&!cueValid(q,c)))throw Error('The guide changed. Choose its start again or select a free take.');
  const cuts=pictureCuts(q);
  if(cuts.some(c=>c.from===from&&c.clip.assetId===asset.id&&Math.abs(c.clip.start-start)<1e-5&&
    c.clip.id!==options.replaceId&&!c.clip.disabled&&isTrackVisible(c.track,q.trackStates)))
    throw Error('This take is already at its recording position.');
  const clipId=options.replaceId||createLocalId();
  const media={assetId:asset.id,start,end,muted:!options.sound,hybridDecisionId:decision.id};
  let sequence:ProductionSequence,destination:string;
  if(options.replaceId){
    const old=cuts.find(c=>c.clip.id===options.replaceId);
    const clip=old?.clip;
    // Avoid altering a grouped take, audio edit, retimed shot or transition.
    // A replacement always occupies the identical frame interval.
    if(!clip||!h.decisions.some(d=>d.id===clip.hybridDecisionId&&d.assetId===clip.assetId)||
      old.from!==from||old.to!==from+frames||clip.locked||isTrackLocked(old.track,q.trackStates)||
      clip.disabled||!isTrackVisible(old.track,q.trackStates)||clipSpeed(clip)!==1||clip.bundle||clip.takeStack||
      clip.cameraAudio||clip.upscale||clip.groupId||clip.motionSource||clip.stackOrigin||clip.audioJoin||clip.audioEdges||
      clip.transitionIn||clip.gapBridge||clip.visualKeys||clip.keyframes||clip.volumeKeys||clip.panKeys||
      (old.track==='V1'&&q.clips[q.clips.indexOf(clip)+1]?.transitionIn))
      throw Error('This cut changed or is locked. Place on a free track instead.');
    const swap=<T extends SequenceClip>(v:T):T=>v===clip?{...v,...media}:v;
    sequence={...q,clips:q.clips.map(swap),overlays:q.overlays?.map(swap)};
    destination=old.track;
  }else{
    const result=insertFinalVideo(q,'V1',{...media,id:clipId,offset:from/q.fps,volume:1});
    if(!result.destination)throw Error('No unlocked video track is available here. The take is in the Scene Bin.');
    sequence=result.sequence;destination=result.destination;
  }
  const placement={...stampHybrid(),clipId,sequenceId,decisionId:decision.id,originalAssetId:asset.id};
  return {studio:{...studio,sequence,hybrid:{...h,decisions:[decision,...h.decisions],placements:[placement,...h.placements]}},
    clipId,frame:from,destination};
}

export type CueInput=Omit<SongCue,'id'|'fps'|'anchor'>;
export function saveSongCue(studio:ProductionStudio,input:CueInput,lock:boolean){
  const q=studio.sequence;
  const h=studio.hybrid??emptyHybrid();
  const clip=q.audio.find(a=>a.id===input.audioId);
  const time=input.from/q.fps;
  const anchor=cameraCueAt(q,input.audioId,time);
  const cue:SongCue={...input,id:createLocalId(),fps:q.fps,anchor:{...anchor,cueTime:time}};
  if(!clip||!anchor||sequenceIdentity(studio).id!==input.sequenceId||!Number.isSafeInteger(input.from)||
    !Number.isSafeInteger(input.to)||input.from<0||input.to<=input.from||!cueValid(q,cue))
    throw Error('The cue must fit inside the selected audio clip.');
  const key=audioTrackKey(clip);
  const sequence=lock?{...q,trackStates:{...q.trackStates,[key]:{...q.trackStates?.[key],locked:true}}}:q;
  return {...studio,sequence,hybrid:{...h,cues:[cue,...h.cues]}};
}

// The receipt follows the real edit, including trims, splits and upper layers.
// Older decisions remain in the project history, outside the active cut list.
export function hybridProvenance(studio:ProductionStudio,assets:ProductionAsset[],cameraOriginals=new Map<string,string>()){
  const h=studio.hybrid,q=studio.sequence;
  const sequenceId=sequenceIdentity(studio).id;
  const store=studio.shootingTakes;
  const media=new Map(assets.map(a=>[a.id,a]));
  const decisions=new Map(h?.decisions.map(d=>[d.id,d]));
  const shots=new Map(h?.shots.map(s=>[s.id,s]));
  const designs=new Map(h?.art.map(a=>[a.id,a]));
  const cuts=pictureCuts(q).map(({clip,from,to,track})=>{
    const asset=media.get(clip.assetId);
    const original=cameraOriginals.get(clip.assetId);
    const decision=decisions.get(clip.hybridDecisionId);
    const shot=shots.get(decision?.shot);
    const job=store?.jobs.find(j=>j.outputAssetIds.includes(clip.assetId)&&(!decision?.requestId||j.requestId===decision.requestId));
    const snap=job&&store.snapshots.find(v=>v.snapshotId===job.snapshotId);
    const art=shot?[shot.actor,shot.character,shot.wardrobe,shot.environment,shot.prop].map(id=>designs.get(id))
      .filter(Boolean).map(({kind,name,id,version})=>({kind,name,id,version})):undefined;
    return {clipId:clip.id,track,from,to,assetId:clip.assetId,assetName:asset?.name,sourceIn:clip.start,sourceOut:clip.end,
      speed:clipSpeed(clip),silent:!!clip.muted||!clip.volume,disabled:!!clip.disabled,hidden:!isTrackVisible(track,q.trackStates),
      origin:decision?.assetId===clip.assetId?decision.source:asset?.cameraTake||original?'live':asset?.source??'other',
      decisionId:decision?.id,mediaChanged:decision?decision.assetId!==clip.assetId:undefined,
      cameraTakeId:original??asset?.cameraTake?.id??shot?.source?.takeId,
      cameraSource:original?'phone-original':asset?.cameraTake?.source,
      shot:shot&&{id:shot.id,version:shot.version,name:shot.name,intent:shot.intent,task:shot.task,range:shot.range,
        fps:shot.fps,source:shot.source,art,environmentView:shot.environmentView,looks:shot.look.ids,trialId:decision.trialId},
      generation:snap?{requestId:snap.requestId,model:snap.modelId,provider:snap.provider,quoted:snap.estimatedCredits,
        reported:job.actualCredits,durationMs:job.durationMs,refs:snap.manifest.filter(m=>m.status==='included').map(m=>m.assetId)}:undefined};
  });
  const cues=h?.cues.filter(c=>c.sequenceId===sequenceId).map(c=>({...c,aligned:cueValid(q,c)}))??[];
  if(!h&&!cuts.some(c=>c.cameraTakeId))return;
  return {version:1,sequenceId,fps:q.fps,cuts,cues};
}
