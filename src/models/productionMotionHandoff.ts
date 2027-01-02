import {emptyStudio,type ProductionAsset,type ProductionLibrary} from './assets';
import {explainerPictures,newSection,pictureProblem,sectionParts,type ExplainerRow} from './explainer';
import {briefSection,explicitMotion} from './motionBrief';
import {unsafeMotionText} from './motionBriefPlan';
import {validCues} from './motion';
import {validProductionMediaProposal,type ProductionMediaProposal} from './productionTools';
import {durationPresets,type ProductionDirectorBrief} from './productionDirector';
import {maxDirectedShots} from './explainerDirector';
import {secondsToFrame} from './timebase';
import {stableHash} from './sessionAgent';

export type MotionHandoffDraft={
  kind:'motion';proposalId:string;projectId:string;baseRevision:number;
  receipt?:{jobId:string;proposal:ProductionMediaProposal};
  prompt:string;name:string;rows:ExplainerRow[];brief:ProductionDirectorBrief;
};

const invalid='Review the production proposal again.';
const stale='The project changed. Review the production proposal again.';
const unsupported='The proposal references unavailable or unsupported project media.';
const durationIssue='Shorten the shot or change its source.';
export function localMotionMedia(asset:ProductionAsset,projectId:string){
  if(asset.kind!=='image'&&asset.kind!=='video')return false;
  const url=asset.url;
  if(typeof url!=='string'||url.length>500)return false;
  const ext=asset.kind==='image'?'(?:png|jpg|jpeg|webp|gif)':'(?:mp4|mov|webm|m4v)';
  const prefixes=['/projects/'+projectId+'/library/',...(projectId==='default'?['/library/']:[])];
  const prefix=prefixes.find(p=>url.startsWith(p));
  const file=prefix?url.slice(prefix.length):'';
  if(prefix&&!file.includes('..')&&new RegExp('^[a-zA-Z0-9_-][a-zA-Z0-9._-]{0,240}\\.'+ext+'$','i').test(file))return true;
  return new RegExp('^/shared-library/shared_[a-f0-9]{64}\\.'+ext+'$','i').test(url);
}

export function prepareMotionHandoff(value:unknown,projectId:string,library:ProductionLibrary):MotionHandoffDraft{
  if(!validProductionMediaProposal(value)||value.mediaKind!=='motion'||value.modelId!==undefined||
    unsafeMotionText.test(value.prompt))throw Error(invalid);
  const proposal:ProductionMediaProposal=value;
  if(!library||library.schemaVersion!==1||!Array.isArray(library.assets)||
    proposal.projectId!==projectId||proposal.baseRevision!==library.revision)throw Error(stale);
  const studio=library.studio??emptyStudio(),q=studio.sequence,{fps}=q;
  const shot=proposal.shotId?studio.shots.find(s=>s.id===proposal.shotId):undefined;
  if(proposal.shotId&&(!shot||!studio.scenes.some(s=>s.id===shot.sceneId)))throw Error(stale);
  const allowed=new Set(explainerPictures(studio,library.assets).map(a=>a.id));
  const references=proposal.assetIds.map(id=>{
    const matches=library.assets.filter(a=>a.id===id);
    if(matches.length!==1||!allowed.has(id)||!localMotionMedia(matches[0],projectId))throw Error(unsupported);
    const asset=matches[0];
    if(asset.kind==='video'&&(!Number.isFinite(asset.metadata?.duration)||secondsToFrame(asset.metadata.duration!,fps)<2))
      throw Error(unsupported);
    return asset;
  });
  const count=Math.max(1,references.length);
  const total=proposal.duration===undefined?undefined:secondsToFrame(proposal.duration,fps);
  if(total!==undefined&&(!Number.isSafeInteger(total)||total<2*count))throw Error(durationIssue);
  const rows:ExplainerRow[]=[];
  const prompt=proposal.prompt.trim();
  const explicit=explicitMotion.test(prompt);
  if(explicit&&proposal.motionPlan)throw Error(invalid);
  for(let i=0;i<count;i++){
    const asset=references[i];
    const availableFrames=asset?.kind==='video'?secondsToFrame(asset.metadata.duration!,fps):Infinity;
    const frames=total===undefined?Math.min(secondsToFrame(4,fps),availableFrames):
      Math.floor(total/count)+Number(i<total%count);
    if(frames<2||frames>availableFrames)throw Error(durationIssue);
    for(const {first,length} of sectionParts(frames,fps)){
      const row=length<4&&!explicit&&!proposal.motionPlan?newSection(prompt,fps,length):
        briefSection(prompt,fps,q.ratio,length,proposal.motionPlan);
      if(asset)row.picture={kind:'media',assetId:asset.id,inFrame:asset.kind==='video'?first:0,...(asset.kind==='video'&&{muted:true})};
      if(shot)row.origin={sceneId:shot.sceneId,shotId:shot.id,revision:stableHash(JSON.stringify(shot)),...(first&&{panelOffset:first})};
      if(!validCues(row.cues,row.frames)||pictureProblem(studio,row,new Map(library.assets.map(a=>[a.id,a])),fps))throw Error(unsupported);
      rows.push(row);
    }
  }
  const targetSeconds=durationPresets.find(n=>n===proposal.duration)??0;
  const brief:ProductionDirectorBrief={version:1,article:prompt,direction:'',targetSeconds,
    shotCount:rows.length<=maxDirectedShots?rows.length:0};
  return {kind:'motion',proposalId:proposal.id,projectId,baseRevision:proposal.baseRevision,prompt,
    name:rows[0].title.slice(0,100),rows,brief};
}
