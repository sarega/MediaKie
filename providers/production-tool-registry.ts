import {validBriefPlan,type MotionBriefPlan} from '../src/models/motionBriefPlan';
/**
 * MediaKie Production Agent capability boundary. The model supplies only a tool
 * name + typed arguments. The trusted caller supplies the scoped library (and
 * optionally a verified capability inventory). No fs, shell, network, provider
 * credentials, file paths, URL resolution or write callbacks exist here.
 */
import {createHash} from 'node:crypto';
import {ASSET_ROLES,type AssetKind,type ProductionAsset,type ProductionLibrary,type ProductionShot} from '../src/models/assets';

import {prepareProductionSoundHandoff} from '../src/models/productionSoundHandoff';
import {prepareMotionHandoff} from '../src/models/productionMotionHandoff';
import {validPresetSpec,type PresetSpec} from '../src/models/productionScene';
import {prepareBloodshotDraft,prepareStudy} from '../src/models/productionBloodshot';
import {isProjectRatio} from '../src/models/projectFormat';
import {productionMediaKinds,type ProductionMediaKind,type ProductionCapability,type ProductionToolId,type ProductionToolResult} from '../src/models/productionTools';
export * from '../src/models/productionTools';

const baseline:readonly ProductionCapability[]=Object.freeze([
  Object.freeze({kind:'image',state:'review-only',reason:'Existing image generation workflow. A model, cost and user approval must be reviewed separately.'}),
  Object.freeze({kind:'video',state:'review-only',reason:'Existing video generation workflow. A model, cost and user approval must be reviewed separately.'}),
  Object.freeze({kind:'voice',state:'review-only',reason:'Existing narration workflow. A voice and user approval must be reviewed separately.'}),
  Object.freeze({kind:'sound',state:'review-only',reason:'Editable ElevenLabs effects draft; separate provider and cost approval.'}),
  Object.freeze({kind:'music',state:'review-only',reason:'Existing music workflow. A model, cost and user approval must be reviewed separately.'}),
  Object.freeze({kind:'motion',state:'review-only',reason:'Editable HyperFrames motion draft; explicit render and timeline approval.'}),
  Object.freeze({kind:'3d',state:'unavailable',reason:'No verified Production Agent 3D/Bloodshot adapter. Do not dispatch.'}),
] as const);
export type ProductionToolContext={
  projectId:string;library:ProductionLibrary;
  // Only the app can set capability state. A model cannot supply this inventory.
  capabilities?:readonly ProductionCapability[];
};
const LIMIT=30;
const MAX_PROMPT=4000;
const textControls=/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/;
const identifier=(v:unknown):v is string=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(v)&&!['__proto__','prototype','constructor'].includes(v);
const logicalId=(v:unknown):v is string=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,100}(?::[a-zA-Z0-9_-]{1,48})?$/.test(v)&&!['__proto__','prototype','constructor'].includes(v);
const bounded=(v:unknown,n:number):v is string=>typeof v==='string'&&v.length<=n&&!textControls.test(v);
const knownKind=(v:unknown):v is ProductionMediaKind=>typeof v==='string'&&(productionMediaKinds as readonly string[]).includes(v);
const assetKinds:readonly AssetKind[]=['image','video','audio','archive'];
const problem=(s:string,status=400)=>Object.assign(Error(s),{status});
function check(ok:unknown,message='Invalid production tool arguments.',status=400):asserts ok{
  if(!ok)throw problem(message,status);
}
function object(v:unknown,names:readonly string[]):Record<string,unknown>{
  check(v&&typeof v==='object'&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v)));
  const o=v as Record<string,unknown>;
  check(Object.keys(o).every(k=>names.includes(k)));
  return o;
}
// The app never serializes arbitrary asset records. If a filename, label or
// note contains a URL or path-like token, withhold the whole field. This is
// deliberately conservative: truncating a path containing spaces can leak
// its remainder. This is not a general secret/DLP detector.
const referenceLike=/(?:[a-z][a-z0-9+.-]*:\/\/|\b(?:file|data):|(?:^|[\s"'(<>=:,])(?:(?:~|\.{1,2})?[\\/](?=\S)|[a-z]:[\\/](?=\S))|\b[A-Z]:\\|\\\\|(?:^|[\s"\'(])[^\s\\/]+[\\/][^\s\\/]+)/i;
export function productionSafeText(value:unknown,n:number){
  if(typeof value!=='string')return '';
  if(referenceLike.test(value))return '[redacted reference]'.slice(0,n);
  return value.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g,' ').slice(0,n);
}
function countWithin(v:unknown,max:number):v is number{
  return typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<=max;
}
function scalar(v:unknown,max:number){
  return typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=max?v:undefined;
}
function scopedAsset(ctx:ProductionToolContext,id:unknown){
  check(identifier(id));
  const a=ctx.library.assets.find(a=>a.id===id&&assetKinds.includes(a.kind));
  check(a,'Asset not found in this project scope.',404);
  return a;
}
function scopedShot(ctx:ProductionToolContext,id:unknown){
  check(identifier(id));
  const shot=ctx.library.studio?.shots.find(s=>s.id===id);
  check(shot,'Shot not found in this project scope.',404);
  return shot;
}
function visibleIds(ctx:ProductionToolContext,ids:unknown){
  const visible=new Set(ctx.library.assets.filter(a=>identifier(a.id)&&assetKinds.includes(a.kind)).map(a=>a.id));
  return Array.isArray(ids)?[...new Set(ids.filter(v=>identifier(v)&&visible.has(v)))].slice(0,20):[];
}
function previewAsset(a:ProductionAsset){
  const m=a.metadata??{};
  return {id:a.id,name:productionSafeText(a.name,120),kind:a.kind,role:(ASSET_ROLES as readonly unknown[]).includes(a.role)?a.role:undefined,
    tags:Array.isArray(a.tags)?a.tags.slice(0,8).map(t=>productionSafeText(t,50)):[],
    source:a.source==='generated'?'generated':'imported',
    ...(a.modelName&&{modelName:productionSafeText(a.modelName,80)}),
    metadata:{width:scalar(m.width,16384),height:scalar(m.height,16384),duration:scalar(m.duration,86400),fps:scalar(m.fps,1000)}};
}
function previewShot(ctx:ProductionToolContext,s:ProductionShot,full=false){
  return {id:s.id,sceneId:identifier(s.sceneId)?s.sceneId:undefined,title:productionSafeText(s.title,140),
    action:productionSafeText(s.action,full?800:240),camera:productionSafeText(s.camera,full?200:100),
    duration:scalar(s.duration,86400),...(full&&{lighting:productionSafeText(s.lighting,240),dialogue:productionSafeText(s.dialogue,600),
      referenceAssetIds:visibleIds(ctx,s.referenceAssetIds),storyboardAssetId:visibleIds(ctx,[s.storyboardAssetId])[0],
      approvedAssetId:visibleIds(ctx,[s.approvedAssetId])[0]})};
}
function readResult(ctx:ProductionToolContext,tool:Exclude<ProductionToolId,'media.propose'>,data:unknown):ProductionToolResult{
  return {kind:'read',tool,projectId:ctx.projectId,revision:ctx.library.revision,data};
}
export function productionCapabilities(ctx:ProductionToolContext):readonly ProductionCapability[]{
  // Keep this explicit; a missing or forged capability is not inferred from a
  // model's answer or credentials. Upstream binding must verify availability.
  return baseline.map(def=>{
    const supplied=ctx.capabilities?.find(c=>c.kind===def.kind&&
      ['available','unavailable','review-only'].includes(c.state)&&bounded(c.reason,400));
    return Object.freeze(supplied?{kind:def.kind,state:supplied.state,reason:productionSafeText(supplied.reason,400),...(def.kind==='3d'&&supplied.studies===true&&{studies:true})}:{...def});
  });
}
function proposal(ctx:ProductionToolContext,args:unknown):ProductionToolResult {
  const a=object(args,['mediaKind','prompt','scenePlan','motionPlan','assetIds','shotId','modelId','duration']);
  check(a.scenePlan===undefined||a.mediaKind==='3d'&&validPresetSpec(a.scenePlan));
  check(a.motionPlan===undefined||a.mediaKind==='motion'&&validBriefPlan(a.motionPlan));
  check(knownKind(a.mediaKind)&&bounded(a.prompt,MAX_PROMPT)&&a.prompt.trim()&&
    (a.assetIds===undefined||Array.isArray(a.assetIds)&&a.assetIds.length<=8&&a.assetIds.every(identifier)&&new Set(a.assetIds).size===a.assetIds.length)&&
    (a.shotId===undefined||identifier(a.shotId))&&(a.modelId===undefined||logicalId(a.modelId))&&
    (a.duration===undefined||typeof a.duration==='number'&&Number.isFinite(a.duration)&&a.duration>0&&a.duration<=300));
  check(a.mediaKind==='image'||a.mediaKind==='3d'?a.duration===undefined:true,'Duration is not a still-image/3D parameter.');
  // These are references by ID, never a caller-selected path, URL, project,
  // provider request body or command. Prompts are text only and never executed.
  const ids=(a.assetIds??[]) as string[];
  for(const id of ids)scopedAsset(ctx,id);
  if(a.shotId!==undefined)scopedShot(ctx,a.shotId);
  const capability=productionCapabilities(ctx).find(c=>c.kind===a.mediaKind)!;
  check(capability.state!=='unavailable','This production capability is not available.',409);
  const fields={projectId:ctx.projectId,baseRevision:ctx.library.revision,mediaKind:a.mediaKind as ProductionMediaKind,
    prompt:(a.prompt as string).trim(),assetIds:Object.freeze([...ids]),
    ...(a.shotId!==undefined&&{shotId:a.shotId as string}),
    ...(a.scenePlan!==undefined&&{scenePlan:Object.freeze({...a.scenePlan as PresetSpec})}),
    ...(a.motionPlan!==undefined&&{motionPlan:Object.freeze({...a.motionPlan as MotionBriefPlan})}),
    ...(a.modelId!==undefined&&{modelId:a.modelId as string}),
    ...(a.duration!==undefined&&{duration:a.duration as number}),
    status:'review-required' as const,budget:'review-required' as const};
  // Deterministic identifier for identical intent + project revision, not an
  // approval token. Approval and execution must be mediated separately.
  const id='proposal-'+createHash('sha256').update(JSON.stringify(fields)).digest('hex');
  const proposal=Object.freeze({id,...fields});
  // Validate against the actual editable adapters before exposing a proposal.
  try{
    if(fields.mediaKind==='sound')prepareProductionSoundHandoff(proposal,ctx.projectId,ctx.library);
    if(fields.mediaKind==='motion')prepareMotionHandoff(proposal,ctx.projectId,ctx.library);
    if(fields.mediaKind==='3d'&&!prepareBloodshotDraft(proposal,ctx.projectId,ctx.library)&&
      !(capability.studies&&prepareStudy(proposal,ctx.projectId,ctx.library)))throw Error('Unsupported Bloodshot preset');
  }catch{throw problem('The proposal is not supported by this production workflow.',409);}
  return Object.freeze({kind:'proposal',tool:'media.propose',proposal});
}

/** Run one allowlisted, synchronous domain tool. The trusted server must
 * supply a filtered library if references are consented per review. */
export function runProductionTool(ctx:ProductionToolContext,call:unknown):ProductionToolResult{
  check(identifier(ctx.projectId)&&ctx.library?.schemaVersion===1&&Number.isSafeInteger(ctx.library.revision)&&ctx.library.revision>=0&&Array.isArray(ctx.library.assets),'Production scope unavailable.',409);
  const envelope=object(call,['tool','args']);
  switch(envelope.tool){
    case 'project.inspect':{
      object(envelope.args,[]);
      const s=ctx.library.studio;
      const scenes=(s?.scenes??[]).filter(x=>identifier(x.id));
      const shots=(s?.shots??[]).filter(x=>identifier(x.id));
      return readResult(ctx,'project.inspect',{brief:productionSafeText(s?.brief,1800),look:productionSafeText(s?.look,1000),
        sceneCount:s?.scenes.length??0,shotCount:s?.shots.length??0,
        scenes:scenes.slice(0,12).map(x=>({id:x.id,title:productionSafeText(x.title,140),notes:productionSafeText(x.notes,350)})),
        shots:shots.slice(0,24).map(x=>previewShot(ctx,x)),mediaCount:ctx.library.assets.length,
        sequence:{name:productionSafeText(s?.activeSequence?.name,140),clips:s?.sequence.clips.length??0,audio:s?.sequence.audio.length??0,
          ratio:isProjectRatio(s?.sequence.ratio)?s?.sequence.ratio:undefined,fps:scalar(s?.sequence.fps,1000)},
        truncated:scenes.length>12||shots.length>24});
    }
    case 'library.list':{
      const a=object(envelope.args,['kind','role','query','limit','offset']);
      check((a.kind===undefined||assetKinds.includes(a.kind as AssetKind))&&
        (a.role===undefined||(ASSET_ROLES as readonly unknown[]).includes(a.role))&&
        (a.query===undefined||bounded(a.query,120))&&
        (a.limit===undefined||countWithin(a.limit,LIMIT)&&a.limit>0)&&
        (a.offset===undefined||countWithin(a.offset,100000)));
      const query=typeof a.query==='string'?a.query.trim().toLowerCase():'';
      const assets=ctx.library.assets.filter(v=>identifier(v.id)&&assetKinds.includes(v.kind)&&
        (a.kind===undefined||v.kind===a.kind)&&(a.role===undefined||v.role===a.role)&&
        (!query||[productionSafeText(v.name,120),...(Array.isArray(v.tags)?v.tags.slice(0,8):[]).map(x=>productionSafeText(x,50))].some(x=>x.toLowerCase().includes(query))));
      const offset=typeof a.offset==='number'?a.offset:0,limit=typeof a.limit==='number'?a.limit:LIMIT;
      return readResult(ctx,'library.list',{assets:assets.slice(offset,offset+limit).map(previewAsset),total:assets.length,offset,
        ...(offset+limit<assets.length&&{nextOffset:offset+limit})});
    }
    case 'shot.inspect':{
      const a=object(envelope.args,['shotId']);
      return readResult(ctx,'shot.inspect',previewShot(ctx,scopedShot(ctx,a.shotId),true));
    }
    case 'media.capabilities':{
      object(envelope.args,[]);
      return readResult(ctx,'media.capabilities',{capabilities:productionCapabilities(ctx)});
    }
    case 'media.propose':return proposal(ctx,envelope.args);
    default:throw problem('Unknown production tool.');
  }
}
