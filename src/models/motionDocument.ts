import {emptyStudio,type ProductionAsset,type ProductionLibrary,type ProductionSequence} from './assets';
import {pictureProblem,validExplainerRows,type ExplainerRow} from './explainer';
import {fields,integer,line,cueAssetIds} from './motionData';
import {unsafeMotionText} from './motionBriefPlan';
import {localMotionMedia} from './productionMotionHandoff';
import {frameSizeError,isProjectRatio,projectDimensions,type ProjectRatio} from './projectFormat';
import {validProductionDirector,type ProductionDirectorBrief} from './productionDirector';
import {SUPPORTED_FPS,type SequenceFps} from './timebase';

// This is the editable source. It has no timeline jobs, URLs, provider options,
// executable markup or audio generation settings. The enclosing Library owns it.
export type MotionDocument={
  version:1;name:string;fps:SequenceFps;ratio:ProjectRatio;width:number;height:number;
  rows:ExplainerRow[];brief?:ProductionDirectorBrief;
};
export type MotionRef={id:string;revision:number};
export type MotionRevision=MotionRef&{
  baseRevision:number;sequenceId:string;savedAt:string;sdk:string;digest:string;
  origin?:{jobId:string;proposalId:string};document:MotionDocument;
};
export const sourceChanged='Motion source changed. Reopen the latest revision before saving.';
export const sourceIncompatible='Open a timeline with the same dimensions and frame rate as this source.';
export const sourceInvalid='Check the Motion layers, timing and local media.';
export const motionFormat=(q:ProductionSequence)=>({fps:q.fps,ratio:q.ratio,...projectDimensions(q)});
export function sameMotionFormat(doc:MotionDocument,q:ProductionSequence){
  const size=projectDimensions(q);
  return doc.fps===q.fps&&doc.width===size.width&&doc.height===size.height&&doc.ratio===q.ratio;
}
export function sourceAssetIds(rows:ExplainerRow[]):string[]{
  return [...new Set(rows.flatMap(r=>[...(r.picture.kind==='media'?[r.picture.assetId]:[]),...cueAssetIds(r.cues)]))];
}
export function savedMotionAssets(library:ProductionLibrary){
  return new Set((library.motionSources??[]).flatMap(s=>sourceAssetIds(s.document.rows)));
}
export function supportsMotionSource(rows:ExplainerRow[]){
  return rows.length>0&&rows.some(r=>r.included&&r.cues.length)&&rows.every(r=>
    (r.picture.kind==='media'||r.picture.kind==='matte')&&!r.voice&&!r.cues.some(c=>c.sync||c.follow));
}
export function validMotionDocument(v:any,media:Map<string,ProductionAsset>):v is MotionDocument{
  if(!fields(v,['version','name','fps','ratio','width','height','rows',...(v?.brief===undefined?[]:['brief'])])||
    v.version!==1||!line(v.name,180)||!v.name.trim()||unsafeMotionText.test(v.name)||
    !SUPPORTED_FPS.includes(v.fps)||!isProjectRatio(v.ratio)||frameSizeError(v)||
    v.brief!==undefined&&(!validProductionDirector(v.brief)||unsafeMotionText.test(v.brief.article)||unsafeMotionText.test(v.brief.direction))||
    !validExplainerRows({rows:v.rows,fps:v.fps,completed:[]},media)||!supportsMotionSource(v.rows))return false;
  return v.rows.every((r:ExplainerRow)=>!unsafeMotionText.test(r.title)&&!unsafeMotionText.test(r.narration??'')&&
    (!r.origin||[r.origin.sceneId,r.origin.shotId,r.origin.revision].every(k=>/^[\w-]{1,200}$/.test(k)))&&
    r.cues.every(c=>[c.text,c.detail,c.image?.name,c.data?.unit,c.data?.source,...c.data?.rows.map(x=>x.label)??[]]
      .every(s=>!s||!unsafeMotionText.test(s))));
}
// Check local membership again when opening, publishing or taking a render
// snapshot. Never dereference asset URLs during structural archive validation.
export function checkMotionDocument(doc:MotionDocument,projectId:string,library:ProductionLibrary){
  const studio=library.studio??emptyStudio();
  const media=new Map(library.assets.map(a=>[a.id,a]));
  if(!validMotionDocument(doc,media)||media.size!==library.assets.length)throw Error(sourceInvalid);
  if(!sameMotionFormat(doc,studio.sequence))throw Error(sourceIncompatible);
  for(const id of sourceAssetIds(doc.rows)){
    const asset=media.get(id);
    if(!asset||!localMotionMedia(asset,projectId)||asset.kind==='video'&&
      (!Number.isFinite(asset.metadata?.duration)||asset.metadata.duration<=0))throw Error(sourceInvalid);
  }
  for(const r of doc.rows){
    if(pictureProblem(studio,r,media,doc.fps))throw Error(sourceInvalid);
  }
}
