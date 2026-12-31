import type {ProductionAsset,ProductionStudio} from './assets';
import type {ShootingTakeStore} from './shootingTakes';
import {getSequenceById,updateSequenceById} from './storyHierarchy';
import {placeTakes} from './takeStack';
import {reconcileSound} from './audioEdit';

// Deliver once to the sequence that submitted the job, even when another
// sequence or workspace is open. Store the receipt together with the edit.
// Undo and explicit removal from a Scene Bin must not trigger another import.
export function deliverTakes(studio:ProductionStudio, store:ShootingTakeStore, assets:ProductionAsset[], projectId:string){
  let next=studio;
  const snapshots=new Map(store.snapshots.map(s=>[s.snapshotId,s]));
  const media=new Map(assets.map(a=>[a.id,a]));
  const bins=new Map<string,Set<string>>();
  const destinations=new Set<string>();
  const jobs=store.jobs.map(job=>{
    if(job.status!=='ready'||!job.outputAssetIds.length)return job;
    const snap=snapshots.get(job.snapshotId);
    if(!snap||snap.projectId!==projectId||snap.guideDeliveryId||!getSequenceById(studio,snap.sequenceId))return job;
    const asset=media.get(job.outputAssetIds[0]);
    if(!asset)return job;
    if(snap.target!=='Storyboard' && snap.autoPlace && !job.held && asset.kind==='video' && asset.metadata?.duration>0)
      destinations.add(snap.sequenceId);
    if(job.binAdded!==false)return job;
    const bin=bins.get(snap.sequenceId)??new Set<string>();
    bin.add(asset.id);
    bins.set(snap.sequenceId,bin);
    destinations.add(snap.sequenceId);
    return {...job,binAdded:true};
  });
  if(jobs.some((j,i)=>j!==store.jobs[i]))store={...store,jobs};
  for(const id of destinations){
    const before=getSequenceById(next,id)!.sequence;
    const bin=bins.get(id);
    const q=bin && before.binAssetIds ?
      {...before,binAssetIds:[...new Set([...bin,...before.binAssetIds])]} : before;
    const result=placeTakes(q,store,assets,id,undefined,false,projectId);
    const sequence=result.sequence===q?q:reconcileSound(q,result.sequence,assets);
    if(sequence!==before)next=updateSequenceById(next,id,sequence);
    store=result.store;
  }
  return next.shootingTakes===store?next:{...next,shootingTakes:store};
}

// A success log may render before its write, download or video probe finishes.
// A stale Library response must never finish the job or cause another generation.
export function missingTakeMedia(store:ShootingTakeStore, assets:ProductionAsset[]){
  const media=new Map(assets.map(a=>[a.id,a]));
  return store.jobs.filter(j=>{
    if(j.status!=='ready'||j.held)return false;
    const asset=media.get(j.outputAssetIds[0]);
    return !asset || (asset.kind==='video' && !(asset.metadata?.duration>0));
  }).map(j=>j.requestId);
}
