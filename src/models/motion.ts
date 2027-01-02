import {validLayerKeys,type MotionEnd,type LayerKey} from './motionKeys';
import {validTrackData,type FollowTrack} from './motionTrack';
import {validSync,type MotionSync} from './motionSync';
import {dataKinds,dataIssue,exampleData,fields,integer,isData,line,validImage,type MotionData,type MotionImage} from './motionData';
import {maxOverlayTracks,maxOverlayClips} from './videoTracks';
import type {ProductionSequence,SequenceOverlay} from './assets';
import {isProjectRatio,projectDimensions,type ProjectRatio} from './projectFormat';
import {clipDuration,overlayTrackIndex,sequenceLayout,videoTrackKey} from './sequence';
import {SUPPORTED_FPS,type SequenceFps,frameToSeconds} from './timebase';

export const classicKinds=['text','title','lower-third','arrow','callout'] as const;
export const motionKinds=[...classicKinds,...dataKinds] as const;
export type MotionKind=typeof motionKinds[number];
export const MAX_CUES=6;
export const MAX_MOTION_SECONDS=12;
export const motionNames:Record<MotionKind,string>={
  text:'Animated text', title:'Title', 'lower-third':'Lower third', arrow:'Arrow', callout:'Callout',
  steps:'Steps',bars:'Bar chart',diagram:'Flow diagram',
};
// Integer frame intervals [start, start + duration), positions in percent from top left.
// Labels are data for Canvas.fillText. The project and model never supply markup.
export type MotionCue={
  end?:MotionEnd;keys?:LayerKey[];alpha?:number;
  data?:MotionData;image?:MotionImage;sync?:MotionSync;follow?:FollowTrack;
  kind:MotionKind;text:string;detail:string;color:string;size:number;
  x:number;y:number;toX:number;toY:number;start:number;duration:number;
};
export type MotionRequest={ratio:ProjectRatio;fps:SequenceFps;frames:number;cues:MotionCue[];selectedCue?:number};
type Revision={revision:number;cues:MotionCue[]};
export type MotionSource=Revision&{version:1|2;fps:SequenceFps;frames:number;history:Revision[]};
export type MotionTarget={clipId:string;edit:boolean;offsetFrame:number};
export type MotionContext=MotionTarget&{request:MotionRequest};
export type MotionPlacement={target:MotionTarget;cues:MotionCue[];sequenceId:string};

const validSpan=(v:any)=>SUPPORTED_FPS.includes(v?.fps)&&integer(v.frames,1,Math.round(v.fps*MAX_MOTION_SECONDS));
export function validCues(cues:unknown,frames:number,mode:'project'|'classic'|'agent'='project'):cues is MotionCue[]{
  return Array.isArray(cues)&&cues.length>=1&&cues.length<=MAX_CUES&&cues.every(c=>
    fields(c,['kind','text','detail','color','size','x','y','toX','toY','start','duration',
      ...(mode!=='classic'&&isData(c?.kind)?['data']:[]),
      ...(mode==='project'&&c?.alpha!==undefined?['alpha']:[]),
      ...(mode==='project'&&c?.keys!==undefined?['keys']:[]),
      ...(mode==='project'&&c?.end!==undefined?['end']:[]),
      ...(mode==='project'&&c?.follow!==undefined?['follow']:[]),
      ...(mode==='project'&&c?.sync!==undefined?['sync']:[]),
      ...(mode==='project'&&c?.image!==undefined?['image']:[])])&&
    validLayerKeys(c)&&
    (c.follow===undefined||hasPointer(c.kind)&&validTrackData(c.follow,frames))&&
    (c.sync===undefined||validSync(c.sync))&&!dataIssue(c.kind,c.data)&&(c.image===undefined||isData(c.kind)&&validImage(c.image))&&
    motionKinds.includes(c.kind)&&line(c.text,100)&&line(c.detail,120)&&(c.kind==='arrow'||!!c.text.trim())&&
    typeof c.color==='string'&&/^#[\da-f]{6}$/i.test(c.color)&&integer(c.size,40,200)&&
    [c.x,c.y,c.toX,c.toY].every(v=>integer(v,0,100))&&
    (!hasPointer(c.kind)||Math.hypot(c.toX-c.x,c.toY-c.y)>=3)&&
    integer(c.start,0,frames-1)&&integer(c.duration,1,frames-c.start));
}
export const hasPointer=(kind:MotionKind)=>kind==='arrow'||kind==='callout';
export function validMotionRequest(v:any):v is MotionRequest{
  return fields(v,['ratio','fps','frames','cues',...(v?.selectedCue===undefined?[]:['selectedCue'])])&&
    isProjectRatio(v.ratio)&&validSpan(v)&&Array.isArray(v.cues)&&(!v.cues.length||validCues(v.cues,v.frames,'agent'))&&
    (v.selectedCue===undefined||integer(v.selectedCue,0,v.cues.length-1));
}
export function validMotionSource(v:any):v is MotionSource{
  const mode=v?.version===1?'classic':'project';
  return fields(v,['version','fps','frames','revision','cues','history'])&&(v.version===1||v.version===2)&&validSpan(v)&&
    integer(v.revision,1,Number.MAX_SAFE_INTEGER)&&validCues(v.cues,v.frames,mode)&&
    Array.isArray(v.history)&&v.history.length<=5&&v.history.every((h:any,i:number)=>
      fields(h,['revision','cues'])&&h.revision===v.revision-v.history.length+i&&h.revision>0&&validCues(h.cues,v.frames,mode));
}
export function defaultCue(kind:MotionKind,frames:number,text:string,detail=''):MotionCue{
  const [x,y]=kind==='lower-third'?[8,80]:hasPointer(kind)?[24,29]:[50,50];
  return {kind,text,detail,...(isData(kind)&&{data:exampleData(kind)}),x,y,toX:60,toY:54,size:100,color:'#f7bd57',start:0,duration:frames};
}
export function motionDimensions(q:ProductionSequence){
  const {width,height}=projectDimensions(q);
  // Keep the canvas below WebView limits, including portrait and panoramic timelines.
  const scale=Math.min(1,1920/Math.max(width,height),Math.sqrt(1920*1080/(width*height)));
  const even=(v:number)=>Math.max(2,2*Math.round(v*scale/2));
  return {width:even(width),height:even(height)};
}
export function motionContext(q:ProductionSequence,selectedId:string|undefined,time:number):MotionContext|undefined{
  const edit=q.overlays?.find(o=>o.id===selectedId&&o.motionSource);
  const {fps,ratio}=q;
  if(edit){
    const src=edit.motionSource;
    if(!validMotionSource(src)||edit.locked||q.trackStates?.[videoTrackKey(overlayTrackIndex(edit))]?.locked||
      edit.takeStack||edit.stackOrigin||edit.disabled||src.fps!==fps)return;
    return {clipId:edit.id,edit:true,offsetFrame:Math.round(edit.offset*fps),
      request:{fps,ratio,frames:src.frames,cues:src.cues}};
  }
  const frame=Math.max(0,Math.round(time*fps));
  const rows=sequenceLayout(q.clips,fps);
  const covers=(r:typeof rows[number])=>Math.round(r.offset*fps)<=frame&&frame<Math.round((r.offset+r.duration)*fps);
  const row=rows.find(r=>r.clip.id===selectedId)??rows.slice().reverse().find(r=>covers(r)&&!r.clip.disabled);
  if(!row||row.clip.disabled)return;
  const offsetFrame=covers(row)?frame:Math.round(row.offset*fps);
  const frames=Math.min(Math.round(fps*MAX_MOTION_SECONDS),Math.round((row.offset+row.duration)*fps)-offsetFrame);
  if(frames<=0)return;
  return {clipId:row.clip.id,offsetFrame,edit:false,request:{fps,ratio,frames,cues:[]}};
}
export function motionTarget({clipId,edit,offsetFrame}:MotionContext):MotionTarget{return {clipId,edit,offsetFrame};}

// Re-resolve in the saved sequence. Neither the assistant nor an HTTP client can
// supply a track, asset path, source version or arbitrary timeline mutation.
export function resolveMotion(q:ProductionSequence,target:MotionTarget,cues:MotionCue[],spanFrames?:number){
  const stale='Select the original shot again.';
  if(!fields(target,['clipId','edit','offsetFrame'])||typeof target.clipId!=='string'||
    !integer(target.offsetFrame,0,14400*q.fps))throw Error(stale);
  const at=motionContext(q,target.clipId,target.offsetFrame/q.fps);
  if(!at||at.clipId!==target.clipId||at.edit!==target.edit||at.offsetFrame!==target.offsetFrame)throw Error(stale);
  const {fps}=at.request;
  if(spanFrames!==undefined&&(at.edit||!integer(spanFrames,1,at.request.frames)))throw Error(stale);
  const frames=spanFrames??at.request.frames;
  if(!validCues(cues as unknown,frames)){
    const issue=Array.isArray(cues)&&cues.slice(0,MAX_CUES).map(c=>dataIssue(c?.kind,c?.data)).find(Boolean);
    throw Error(issue||'Check Motion text, timing and positions.');
  }
  const old=at.edit?q.overlays.find(o=>o.id===at.clipId):undefined;
  const prior=old?.motionSource;
  const version=prior?.version===2||!validCues(cues,frames,'classic')?2:1;
  const source:MotionSource={version,revision:(prior?.revision??0)+1,fps,frames,cues,
    history:prior?[...prior.history,{revision:prior.revision,cues:prior.cues}].slice(-5):[]};
  if(old)return {source,track:overlayTrackIndex(old),old};
  const start=at.offsetFrame,end=start+frames;
  const track=Array.from({length:maxOverlayTracks},(_,i)=>i).find(index=>{
    const state=q.trackStates?.[videoTrackKey(index)];
    return !state?.locked&&!state?.hidden&&!(q.overlays??[]).some(o=>overlayTrackIndex(o)===index&&
      Math.round(o.offset*fps)<end&&Math.round((o.offset+clipDuration(o,fps))*fps)>start);
  });
  if(track===undefined||(q.overlays?.length??0)>=maxOverlayClips)throw Error('Free an unlocked overlay track for Motion.');
  return {source,track,old};
}

export function applyMotion(q:ProductionSequence,target:MotionTarget,cues:MotionCue[],assetId:string,id:string,spanFrames?:number){
  const {source,track,old}=resolveMotion(q,target,cues,spanFrames);
  const clip:SequenceOverlay=old?{...old,assetId,motionSource:source}:{
    id,assetId,offset:target.offsetFrame/q.fps,track,start:0,end:frameToSeconds(source.frames,q.fps),
    muted:true,volume:0,motionSource:source,
  };
  const overlays=old?q.overlays.map(o=>o.id===old.id?clip:o):[...(q.overlays??[]),clip];
  return {clip,sequence:{...q,overlays,...(!old&&{overlayTrackCount:Math.max(q.overlayTrackCount??1,track+1)}),
    ...(q.binAssetIds&&{binAssetIds:[...new Set([...q.binAssetIds,assetId])]})}};
}
