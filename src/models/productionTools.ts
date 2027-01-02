import {validPresetSpec,type PresetSpec} from './productionScene';
import {validBriefPlan,type MotionBriefPlan} from './motionBriefPlan';
export const productionMediaKinds=['image','video','voice','sound','music','motion','3d'] as const;
export type ProductionMediaKind=typeof productionMediaKinds[number];
export type ProductionToolId='project.inspect'|'library.list'|'shot.inspect'|'media.capabilities'|'media.propose';
export type ProductionToolDefinition=Readonly<{id:ProductionToolId;label:string;description:string;mode:'read'|'propose';available:boolean;reason?:string}>;
export const productionToolCatalog:readonly ProductionToolDefinition[]=Object.freeze([
  Object.freeze({id:'project.inspect',label:'Inspect project',description:'Read the current project brief, scenes, shot summaries and sequence information.',mode:'read',available:true}),
  Object.freeze({id:'library.list',label:'List project media',description:'Search bounded media metadata and use opaque asset IDs; no file paths.',mode:'read',available:true}),
  Object.freeze({id:'shot.inspect',label:'Inspect shot',description:'Read one shot and its project reference asset IDs.',mode:'read',available:true}),
  Object.freeze({id:'media.capabilities',label:'Check production capabilities',description:'Check which production workflows can accept proposals or have a verified adapter.',mode:'read',available:true}),
  Object.freeze({id:'media.propose',label:'Propose media creation',description:'Create a review-only proposal for media with a prompt and optional references. No generation or write occurs.',mode:'propose',available:true}),
] as const);

export type ProductionCapability=Readonly<{kind:ProductionMediaKind;state:'available'|'unavailable'|'review-only';reason:string;studies?:boolean}>;
export type ProductionMediaProposal=Readonly<{
  id:string;projectId:string;baseRevision:number;mediaKind:ProductionMediaKind;
  scenePlan?:PresetSpec;motionPlan?:MotionBriefPlan;prompt:string;assetIds:readonly string[];shotId?:string;modelId?:string;duration?:number;
  status:'review-required';budget:'review-required';
}>;
export type ProductionToolResult=
  | Readonly<{kind:'read';tool:Exclude<ProductionToolId,'media.propose'>;projectId:string;revision:number;data:unknown}>
  | Readonly<{kind:'proposal';tool:'media.propose';proposal:ProductionMediaProposal}>;

// Shape validation for durable receipt/UI handoff, not a permission token. The
// trusted broker rechecks project scope and current revision before use.
export function validProductionMediaProposal(value:unknown):value is ProductionMediaProposal {
  if(!value||typeof value!=='object'||Array.isArray(value)||![Object.prototype,null].includes(Object.getPrototypeOf(value)))return false;
  const p=value as Record<string,unknown>;
  const fields=['id','projectId','baseRevision','mediaKind','prompt','scenePlan','motionPlan','assetIds','shotId','modelId','duration','status','budget'];
  const safeId=(v:unknown):v is string=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(v)&&!['__proto__','prototype','constructor'].includes(v);
  return Object.keys(p).every(k=>fields.includes(k))&&
    typeof p.id==='string'&&/^proposal-[0-9a-f]{64}$/.test(p.id)&&safeId(p.projectId)&&
    typeof p.baseRevision==='number'&&Number.isSafeInteger(p.baseRevision)&&p.baseRevision>=0&&
    typeof p.mediaKind==='string'&&(productionMediaKinds as readonly string[]).includes(p.mediaKind)&&
    (p.scenePlan===undefined||p.mediaKind==='3d'&&validPresetSpec(p.scenePlan))&&
    (p.motionPlan===undefined||p.mediaKind==='motion'&&validBriefPlan(p.motionPlan))&&
    typeof p.prompt==='string'&&p.prompt.length<=4000&&!!p.prompt.trim()&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(p.prompt)&&
    Array.isArray(p.assetIds)&&p.assetIds.length<=8&&p.assetIds.every(safeId)&&new Set(p.assetIds).size===p.assetIds.length&&
    (p.shotId===undefined||safeId(p.shotId))&&(p.modelId===undefined||typeof p.modelId==='string'&&/^[a-zA-Z0-9_-]{1,100}(?::[a-zA-Z0-9_-]{1,48})?$/.test(p.modelId)&&!['__proto__','prototype','constructor'].includes(p.modelId))&&
    (p.duration===undefined||p.mediaKind!=='image'&&p.mediaKind!=='3d'&&typeof p.duration==='number'&&Number.isFinite(p.duration)&&p.duration>0&&p.duration<=300)&&
    p.status==='review-required'&&p.budget==='review-required';
}
