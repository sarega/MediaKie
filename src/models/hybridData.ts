import {createLocalId} from '../lib/localId';
import type {ProductionAsset,ProductionStudio} from './assets';
import type {SequenceFps} from './timebase';

export const artKinds=['character','wardrobe','environment','prop','actor'] as const;
export const characterParts=['base','face','body','outfit','turn'] as const;
export type ArtKind=typeof artKinds[number];
export type CharacterPart=typeof characterParts[number];
export type ArtMedia=Partial<Record<CharacterPart,string>>;
export type ActorGrants={image:boolean;voice:boolean;performance:boolean};
export type Edition={id:string;series:string;version:number;createdAt:string};
export type ArtEdition=Edition&{
  kind:ArtKind;name:string;note:string;files:ArtMedia;
  generated:CharacterPart[];grants?:ActorGrants;from?:string;buildId?:string;angles?:string[];
};
export type CharacterBuild={
  id:string;name:string;description:string;baseId?:string;createdAt:string;series:string;
  imageModel:string;textModel:string;turnModel:string;
};
export const lookFields=['palette','lighting','materials','atmosphere','lens','direction'] as const;
export type LookField=typeof lookFields[number];
export const scopes=['project','sequence','scene','shot','range'] as const;
export type LookScope={kind:typeof scopes[number];sequenceId?:string;sceneId?:string;shotId?:string;
  range?:[number,number];fps?:SequenceFps};
export type LookEdition=Edition&{name:string;scope:LookScope;values:Partial<Record<LookField,string>>;images?:string[]};
export type LookTarget={sequenceId:string;fps:SequenceFps;sceneId?:string;shotId?:string;series?:string;range:[number,number]};
export type LookSelection={values:LookEdition['values'];origins:Partial<Record<LookField|'images',string>>;images:string[];ids:string[]};

export const hybridTasks=['reference','edit','extend','motion','replace'] as const;
export type HybridTask=typeof hybridTasks[number];
export type CueAnchor={cueId:string;cueAssetId:string;cueStart:number;cueRate:number;cueTime:number};
export type HybridSource={assetId:string;sourceIn:number;duration:number;takeId?:string}&Partial<CueAnchor>;
export type HybridShot=Edition&LookTarget&{
  name:string;intent:'keep'|'replace'|'ai'|'location';task:HybridTask;
  source?:HybridSource;actor?:string;character?:string;wardrobe?:string;environment?:string;environmentView?:string;prop?:string;
  characterView?:'base'|'face'|'body';includeTurn?:boolean;compositionId?:string;
  subject:string;protect:string;crowd:boolean;occlusion:boolean;reidentified:boolean;
  performance:Partial<Record<'pose'|'expression'|'hands'|'camera',string>>;
  direction:string;look:LookSelection;model:string;resolution:string;
  audioId?:string;useTracks:boolean;frameOnly:boolean;frameAt:number;stillId?:string;
  sourceReviewed?:boolean;
};
export type Trial={id:string;shot:string;stillId?:string;approvedId:string;requestId?:string;createdAt:string};
export type HybridTicket=
  |{kind:'build';owner:string;part:CharacterPart}
  |{kind:'frame'|'clip';owner:string;trialId?:string;stillId?:string};
export type TakeDecision={id:string;shot:string;assetId:string;requestId?:string;createdAt:string;
  trialId?:string;sourceIn?:number;
  source:'live'|'converted'|'ai';note:string;checks:string[];status:'selected'|'rejected'};
export type HybridPlacement={id:string;decisionId:string;clipId:string;sequenceId:string;createdAt:string;originalAssetId:string};
export type SongCue={id:string;sequenceId:string;audioId:string;from:number;to:number;fps:SequenceFps;anchor:CueAnchor;
  part:'solo'|'duet'|'dialogue'|'instrumental';singer:string;character:string;offscreen:boolean};
export type HybridProduction={version:1;art:ArtEdition[];looks:LookEdition[];builds:CharacterBuild[];
  shots:HybridShot[];trials:Trial[];decisions:TakeDecision[];placements:HybridPlacement[];cues:SongCue[]};
export const emptyHybrid=():HybridProduction=>({version:1,art:[],looks:[],builds:[],shots:[],trials:[],decisions:[],placements:[],cues:[]});
export type HybridUpdate=(fn:(state:HybridProduction)=>HybridProduction)=>Promise<void>;
export const stampHybrid=()=>({id:createLocalId(),createdAt:new Date().toISOString()});
export function edition(items:Edition[],series=createLocalId()):Edition{
  return {...stampHybrid(),series,version:1+Math.max(0,...items.filter(e=>e.series===series).map(e=>e.version))};
}
export function latestEditions<T extends Edition>(list:T[]){
  const latest=new Map<string,T>();
  for(const entry of list)if(!latest.has(entry.series)||entry.version>latest.get(entry.series).version)latest.set(entry.series,entry);
  return [...latest.values()];
}
export function addArt(state:HybridProduction,value:Omit<ArtEdition,keyof Edition>,series?:string){
  const prior=state.art.find(v=>v.series===series);
  if(prior&&prior.kind!==value.kind)throw Error('Choose an edition of the same kind.');
  const entry={...value,...edition(state.art,series)};
  return {...state,art:[entry,...state.art]};
}
export function addCharacter(state:HybridProduction,value:Omit<ArtEdition,keyof Edition|'kind'>,series:string,saveOutfit:boolean){
  let next=addArt(state,{...value,kind:'character'},series);
  if(saveOutfit&&value.files.outfit){
    const related=state.art.find(a=>a.kind==='wardrobe'&&a.from===series);
    next=addArt(next,{name:value.name,kind:'wardrobe',note:value.note,from:series,
      files:{outfit:value.files.outfit},generated:value.generated.includes('outfit')?['outfit']:[]},related?.series);
  }
  return next;
}
export function lookKey(scope:LookScope){
  const {kind,sequenceId,sceneId,shotId,range,fps}=scope;
  return JSON.stringify([kind,sequenceId,sceneId,shotId,range,fps]);
}
export function addLook(state:HybridProduction,value:Omit<LookEdition,keyof Edition>){
  const prior=state.looks.find(l=>lookKey(l.scope)===lookKey(value.scope));
  const look={...value,...edition(state.looks,prior?.series)};
  return {...state,looks:[look,...state.looks]};
}
function applies(s:LookScope,shot:LookTarget,frame:number){
  if(s.kind==='project')return true;
  if(s.sequenceId!==shot.sequenceId)return false;
  if(s.kind==='scene')return !!s.sceneId&&s.sceneId===shot.sceneId;
  // A shot started directly from the camera can have several editions
  // without a storyboard ID. Its series is stable across those editions.
  if(s.kind==='shot')return !!s.shotId&&s.shotId===(shot.shotId||shot.series);
  if(s.kind==='range'){
    const f=frame*s.fps/shot.fps;
    return f>=s.range[0]&&f<s.range[1];
  }
  return true;
}
// Highest priority last. For overlapping time windows the more specific
// interval wins. Equal spans use the most recently approved edition.
export function resolveLook(looks:LookEdition[],target:LookTarget,frame=target.range[0]):LookSelection{
  const result:LookSelection={images:[],origins:{},values:{},ids:[]};
  const span=(l:LookEdition)=>l.scope.range?(l.scope.range[1]-l.scope.range[0])/l.scope.fps:0;
  const list=latestEditions(looks).reverse().filter(l=>applies(l.scope,target,frame))
    .sort((a,b)=>scopes.indexOf(a.scope.kind)-scopes.indexOf(b.scope.kind)||span(b)-span(a));
  for(const entry of list){
    for(const field of lookFields){
      const value=entry.values[field]?.trim();
      if(value){result.values[field]=value;result.origins[field]=entry.id;}
    }
    if(entry.images!==undefined){result.images=[...entry.images];result.origins.images=entry.id;}
  }
  result.ids=[...new Set(Object.values(result.origins))];
  return result;
}
export function lookBoundaries(looks:LookEdition[],target:LookTarget){
  const points=latestEditions(looks).filter(l=>l.scope.kind==='range'&&l.scope.sequenceId===target.sequenceId)
    .flatMap(l=>l.scope.range.map(f=>Math.ceil(f*target.fps/l.scope.fps-1e-6)))
    .filter(f=>f>target.range[0]&&f<target.range[1]);
  return [...new Set(points)].sort((a,b)=>a-b).filter(f=>
    JSON.stringify(resolveLook(looks,target,f-1))!==JSON.stringify(resolveLook(looks,target,f)));
}
export function affectedLooks(before:HybridProduction,next:HybridProduction,targets:(LookTarget&{name:string})[]){
  return targets.filter(t=>{
    const frames=[t.range[0],...lookBoundaries(before.looks,t),...lookBoundaries(next.looks,t)];
    return frames.some(f=>JSON.stringify(resolveLook(before.looks,t,f))!==JSON.stringify(resolveLook(next.looks,t,f)));
  });
}
export function artSources(studio:ProductionStudio,assets:ProductionAsset[]){
  const ids=new Map(assets.map(a=>[a.id,a]));
  return studio.development?.items.flatMap(i=>i.versions.flatMap(v=>{
    const a=v.approval;
    if(!a||ids.get(a.assetId)?.kind!=='image'||[...(studio.storyboard?.decisions??[])].reverse()
      .find(d=>d.approvalId===a.id)?.withdrawn)return [];
    return [{id:a.assetId,name:i.name+' · v'+v.number,kind:i.kind}];
  }))??[];
}
export function hybridMedia(h?:HybridProduction):string[]{
  return h?[...new Set([
    ...h.art.flatMap(a=>[...Object.values(a.files),...(a.angles??[])]),...h.looks.flatMap(l=>l.images??[]),
    ...h.builds.map(b=>b.baseId),...h.shots.flatMap(s=>[s.source?.assetId,s.stillId,s.compositionId,...s.look.images]),
    ...h.trials.flatMap(t=>[t.stillId,t.approvedId]),...h.decisions.map(d=>d.assetId),
    ...h.placements.map(p=>p.originalAssetId),...h.cues.map(c=>c.anchor?.cueAssetId),...h.shots.map(s=>s.source?.cueAssetId),
  ].filter(Boolean))]:[];
}
export function editionLabel(v:{name:string;version:number}){
  return v.name+' · v'+v.version;
}
export function resolveArt(h:HybridProduction,shot:HybridShot){
  return [shot.actor,shot.character,shot.wardrobe,shot.environment,shot.prop].filter(Boolean).map(id=>h.art.find(a=>a.id===id));
}
export function currentGrants(h:HybridProduction,actor?:string){
  // A newer revocation must also protect a shot pinned to an older likeness.
  const saved=h.art.find(a=>a.id===actor&&a.kind==='actor');
  return saved&&latestEditions(h.art).find(v=>v.series===saved.series)?.grants;
}
