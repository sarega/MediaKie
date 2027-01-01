import type {ProductionAsset,ProductionSequence} from './assets';
import {createLocalId} from '../lib/localId';
import {cameraBounds,cameraEdit,editFrame,cameraCueAt,cameraProblem} from './cameraTiming';
import {edition,resolveLook,type HybridShot,type HybridProduction,type HybridSource,type CueAnchor} from './hybridData';
import {getShootingCapability} from './shootingModels';
import {videoTask} from './shootingVideoRoutes';

export function selectModel(model:string){
  const cap=getShootingCapability(model);
  if(!cap||cap.modality!=='video')throw Error('Shooting model unavailable.');
  const task=videoTask(cap);
  if(task==='frames')throw Error('Shooting model unavailable.');
  return {model,task,resolution:cap.defaultResolution};
}
export function newShot(h:HybridProduction,q:ProductionSequence,sequenceId:string,time:number):HybridShot{
  const anchor=Math.max(0,Math.round(time*q.fps));
  const target={sequenceId,range:[anchor,anchor+Math.round(5*q.fps)] as [number,number],fps:q.fps};
  return {...edition(h.shots),...target,name:'',intent:'keep',subject:'',protect:'',
    ...selectModel('happywan/video-prime/edit'),crowd:false,occlusion:false,reidentified:false,performance:{},
    direction:'',look:resolveLook(h.looks,target),useTracks:true,frameOnly:false,frameAt:0};
}
export function sourceChoices(q:ProductionSequence,sequenceId:string,assets:ProductionAsset[]){
  const cameras=assets.filter(a=>a.cameraTake?.sequenceId===sequenceId);
  const choices=cameras.map(a=>{
    const edit=cameraEdit(a),take=a.cameraTake;
    const {media,lead}=cameraBounds(a,edit,assets);
    if(!media)return;
    const source:HybridSource={assetId:media.id,takeId:take.id,sourceIn:(lead+edit.inFrame)/take.fps,
      duration:(edit.outFrame-edit.inFrame)/take.fps,...(edit.cueId?{cueId:edit.cueId,cueStart:edit.cueStart,
        cueAssetId:edit.cueAssetId,cueRate:edit.cueRate,cueTime:edit.zeroFrame/take.fps}:{})};
    const issue=cameraProblem(a,edit,assets,q)||(edit.angle==='phone'&&!edit.reviewed?
      'Open Connect Camera and review the phone alignment before using this original.':undefined);
    return {id:a.id,label:(edit.favorite?'★ ':'')+a.name,source,anchor:editFrame(edit,take,q),issue,
      review:edit.angle==='live'&&!!(take.gaps.length||take.interrupted)};
  }).filter(Boolean);
  return [...choices,...assets.filter(a=>a.kind==='video'&&a.metadata.duration>0&&!a.cameraTake&&
    !assets.some(c=>c.cameraTake?.master?.assetId===a.id)).map(a=>({
      id:a.id,label:a.name,source:{assetId:a.id,sourceIn:0,duration:a.metadata.duration} as HybridSource,
      anchor:undefined as number,review:false,issue:undefined as string,
    }))];
}
export function takeIssue(s:HybridShot,assets:ProductionAsset[]){
  if(!s.source?.takeId)return;
  const a=assets.find(v=>v.cameraTake?.id===s.source.takeId);
  const t=a?.cameraTake;
  if(!t||t.sequenceId!==s.sequenceId)return 'The camera source is unavailable.';
  if(t.master?.assetId===s.source.assetId){
    if(!s.sourceReviewed&&!(t.edit?.angle==='phone'&&t.edit.reviewed))
      return 'Open Connect Camera and review the phone alignment before using this original.';
  }else if(a.id!==s.source.assetId)return 'The camera source is unavailable.';
  else if(!s.sourceReviewed&&(t.interrupted||t.gaps.length))return 'Review the interrupted take or phone alignment first.';
}
export function cueMatches(q:ProductionSequence,a?:Partial<CueAnchor>){
  if(!a?.cueId)return true;
  const guide=cameraCueAt(q,a.cueId,a.cueTime);
  return !!guide&&guide.cueAssetId===a.cueAssetId&&guide.cueRate===a.cueRate&&Math.abs(guide.cueStart-a.cueStart)<0.001;
}
export function pickSource(s:HybridShot,c:ReturnType<typeof sourceChoices>[number]|undefined){
  const source=c?.source,from=Math.max(0,c?.anchor??s.range[0]);
  const count=source?Math.max(1,Math.floor(Math.min(source.duration,45)*s.fps+1e-6)):s.range[1]-s.range[0];
  return {...s,source,range:[from,from+count] as [number,number],frameAt:Math.floor(count*0.5),
    reidentified:false,performance:{},audioId:undefined,sourceReviewed:!!c&&!c.review&&!c.issue,stillId:undefined};
}
export function saveShot(h:HybridProduction,s:HybridShot):HybridShot{
  if(!s.name.trim())throw Error('Name the shot first.');
  if(s.range[1]<=s.range[0]||s.range[1]/s.fps>14400||s.frameAt>=s.range[1]-s.range[0])
    throw Error('Check the source and track timing.');
  if(s.intent!=='ai'&&!s.source)throw Error('Choose a performance or location take.');
  if(s.intent==='replace'&&!s.character)throw Error('Choose a replacement character.');
  const shot={...s,name:s.name.trim(),...edition(h.shots,s.series||createLocalId()),look:resolveLook(h.looks,s)};
  return shot;
}
export function stillTime(s:HybridShot){return (s.source?.sourceIn??0)+s.frameAt/s.fps;}
export function shotPrice(store:ProductionTakeStore,shotId:string){
  const related=store.snapshots.filter(s=>s.hybrid?.owner===shotId&&s.hybrid.kind!=='build');
  const costs=related.map(s=>({snapshot:s,job:store.jobs.find(j=>j.snapshotId===s.snapshotId)}));
  const paid=costs.filter(c=>Number.isFinite(c.job?.actualCredits));
  return {total:costs.length,actual:paid.reduce((n,c)=>n+c.job.actualCredits,0),reported:paid.length,
    quoted:costs.every(c=>Number.isFinite(c.snapshot.estimatedCredits))?costs.reduce((n,c)=>n+c.snapshot.estimatedCredits,0):null};
}
type ProductionTakeStore=import('./shootingTakes').ShootingTakeStore;
