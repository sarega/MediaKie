import type {ProductionAsset,ProductionSequence,ProductionStudio} from './assets';
import {sequenceIdentity} from './namedSequences';
import {sequenceGaps,isTrackLocked,preservesLockedClips,type TimelineGap} from './sequence';
import {applyFitToGap} from './shootingPhaseC';
import {applySession,planSession} from './sessionCommands';
import {crossesTakeCut} from './takeStack';
import type {ShootingTakeStore} from './shootingTakes';

export type GapTarget = {
  requestId:string;
  sequenceId:string;
  continuity:boolean;
  gapId:string;
  fps:number;
  start:number;
  end:number;
  left:string;
  right:string;
};

export function gapTarget(q:ProductionSequence,sequenceId:string,requestId:string,start:number,end:number,continuity=false):GapTarget {
  const gap=sequenceGaps(q.clips,q.fps).find(g=>g.start===start&&g.end===end);
  if(!gap)throw Error('Gap changed. Review the frames again.');
  return {sequenceId,requestId,continuity,gapId:gap.id,start,end,fps:q.fps,left:gap.beforeClip.assetId,right:gap.afterClip.assetId};
}

export function fitLibraryGap(q:ProductionSequence,asset:ProductionAsset,gap:TimelineGap){
  if(isTrackLocked('V1',q.trackStates))throw Error('Unlock V1 before filling the gap.');
  const fit=applyFitToGap({sequence:q,asset,gapStartSec:gap.start,gapEndSec:gap.end,mode:'fit'});
  if(!fit.ok||!fit.insertedClip)throw Error(fit.reason||'Cannot fit this clip.');
  // Keep both neighbors intact, including explicit offsets on locked clips.
  const clips=q.clips.slice();
  clips.splice(gap.insertIndex,0,{...fit.insertedClip,offset:gap.start});
  return {...q,clips};
}

export function placeGapResult(studio:ProductionStudio,target:GapTarget,assets:ProductionAsset[],store?:ShootingTakeStore){
  const active=sequenceIdentity(studio).id===target.sequenceId;
  const q=active?studio.sequence:studio.savedSequences?.find(s=>s.id===target.sequenceId)?.sequence;
  const asset=assets.find(a=>a.generationLogId===target.requestId&&a.kind==='video');
  if(!q||!asset||q.fps!==target.fps||isTrackLocked('V1',q.trackStates))throw Error('Sequence unavailable, changed or locked.');
  const gap=sequenceGaps(q.clips,q.fps).find(g=>g.id===target.gapId&&g.start===target.start&&g.end===target.end&&g.beforeClip.assetId===target.left&&g.afterClip.assetId===target.right);
  if(!gap)throw Error('Gap changed. Review the result in Library.');
  const next=target.continuity
    ?applySession(q,planSession(q,assets,{op:'continuity.place',id:target.requestId,assetId:asset.id},store))
    :fitLibraryGap(q,asset,gap);
  if(crossesTakeCut(next)||!preservesLockedClips(q.clips,next.clips,q.fps))throw Error('A locked edit or take cut blocks insertion.');
  if(next.binAssetIds)next.binAssetIds=[...new Set([...next.binAssetIds,asset.id])];
  return active?{...studio,sequence:next}:{...studio,savedSequences:studio.savedSequences.map(s=>s.id===target.sequenceId?{...s,sequence:next}:s)};
}
