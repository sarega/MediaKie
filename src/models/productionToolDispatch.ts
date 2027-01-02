import type {ProductionLibrary,ProductionAsset} from './assets';
import {validProductionMediaProposal,type ProductionMediaProposal,type ProductionCapability,type ProductionMediaKind} from './productionTools';
import {freshDraft} from './creationDraft';
import {primaryWorkflow,firstImageParameter,type Workflow} from './workflows';
import {parametersFor,type RegistryModel} from './registry';
import {cinemaModels,localSceneVideo,sceneCinemaDraft} from './sceneCinema';
import {sectionForModel,type StudioSection} from './preferences';

export type {ProductionMediaProposal} from './productionTools';
export type ProductionHandoff = {
  area:StudioSection; model:RegistryModel; workflow:Workflow;
  remix:{id:string;prompt:string;settings:Record<string,any>};
};
export const handoffUnavailable='This media tool needs a manual production workflow.';
const invalid='Review the production proposal again.';
const stale='The project changed. Review the production proposal again.';
const modelUnavailable='No enabled model supports this production draft. Review the model and inputs.';
const refUnavailable='The proposal references unavailable or unsupported project media.';
export const handoffFailed='Could not open the production draft. Check the project and model settings.';
export function productionHandoffError(e:unknown){
  return e instanceof Error&&[handoffUnavailable,invalid,stale,modelUnavailable,refUnavailable,'Sound effects need 0.5–30s and up to 450 characters.','Shorten the shot or change its source.','Check the Motion command and its data rows.','Bloodshot supports only the verified Coast preset.'].includes(e.message)?e.message:handoffFailed;
}
function productionCreateKind(kind:unknown):kind is 'image'|'video'|'voice'|'music'{
  return kind==='image'||kind==='video'||kind==='voice'||kind==='music';
}
export function productionHandoffKind(kind:unknown):kind is ProductionMediaKind{
  return productionCreateKind(kind)||kind==='sound'||kind==='motion'||kind==='3d';
}
// The floating window can request an editable draft only. Never trust a URL,
// provider parameter, path, project patch or executable instruction from it.
export function isProductionHandoffProposal(value:unknown):value is ProductionMediaProposal {
  return validProductionMediaProposal(value)&&productionHandoffKind(value.mediaKind);
}
export const productionHandoffCapabilities:readonly ProductionCapability[]=Object.freeze([
  {kind:'image',state:'review-only',reason:'Open the normal editable Image form; explicit model, reference and cost review remain required.'},
  {kind:'video',state:'review-only',reason:'Open the normal editable Video form; explicit model, reference and cost review remain required.'},
  {kind:'voice',state:'review-only',reason:'Open the normal editable Audio script form; explicit voice and cost review remain required.'},
  {kind:'music',state:'review-only',reason:'Open the normal editable Music form; explicit model and cost review remain required.'},
  {kind:'sound',state:'review-only',reason:'Open the editable Sound Studio effects form; separate ElevenLabs provider and cost approval required.'},
  {kind:'motion',state:'review-only',reason:'Open an editable typed HyperFrames Explainer draft; explicit render and timeline approval required.'},
  {kind:'3d',state:'unavailable',reason:'No verified direct 3D/Bloodshot proposal handoff. Use the existing manual 3D workspace.'},
] as const);
function areaFor(kind:ProductionMediaProposal['mediaKind']):StudioSection{
  if(!productionCreateKind(kind))throw Error(handoffUnavailable);
  return kind==='voice'?'audio':kind;
}
// Persisted library metadata may contain legacy URLs. Allow only canonical local
// asset endpoints and the attached shared content-addressed image, not another
// project's file, remote URL, encoded path, query string, or arbitrary filename.
function imageUrl(asset:ProductionAsset,projectId:string):string{
  const url=asset.url;
  if(asset.kind!=='image'||typeof url!=='string'||url.length>500)throw Error(refUnavailable);
  const prefixes=['/projects/'+projectId+'/library/',...(projectId==='default'?['/library/']:[])];
  const prefix=prefixes.find(p=>url.startsWith(p));
  const file=prefix?url.slice(prefix.length):'';
  const image=/\.(?:png|jpg|jpeg|webp)$/i;
  if(prefix&&/^[a-zA-Z0-9_-][a-zA-Z0-9._-]{0,240}$/.test(file)&&!file.includes('..')&&image.test(file))return url;
  if(/^\/shared-library\/shared_[a-f0-9]{64}\.(?:png|jpg|jpeg|webp)$/i.test(url))return url;
  throw Error(refUnavailable);
}
function workflowFor(model:RegistryModel,area:StudioSection,refs:number):Workflow|undefined{
  if(!model.mappings?.length||model.unavailableReason||sectionForModel(model)!==area)return;
  const workflow=primaryWorkflow(model);
  if(model.allowsPromptlessGeneration||model.requiresVideoInput||/decompos|upscale|segment|remove.bg|remove-background|draft-to-video|audio-to-video/i.test(model.id))return;
  if(area==='image'&&(!refs?workflow==='text-to-image'&&!model.requiresImageInput:['image-to-image','image-edit'].includes(workflow)))return workflow;
  if(area==='video'&&(!refs?workflow==='text-to-video'&&!model.requiresImageInput:workflow==='image-to-video'||workflow==='reference'))return workflow;
  if(!refs&&area==='audio'&&workflow==='text-to-speech')return workflow;
  if(!refs&&area==='music'&&workflow==='text-to-music')return workflow;
}
function exactDuration(params:RegistryModel['params'],seconds:number|undefined,settings:Record<string,any>){
  if(seconds===undefined)return true;
  const param=(params||[]).find(p=>p.key==='duration'||p.key==='duration_sec');
  if(!param)return false;
  if(param.options){
    const match=param.options.find(o=>String(o.value)===String(seconds));
    if(!match)return false;
    settings[param.key]=match.value;
    return true;
  }
  if(!['number','slider'].includes(param.type)||seconds<(param.min??0)||seconds>(param.max??300))return false;
  const step=param.step??1;
  if(step>0&&Math.abs((seconds-(param.min??0))/step-Math.round((seconds-(param.min??0))/step))>1e-8)return false;
  settings[param.key]=seconds;return true;
}
function toDraft(model:RegistryModel,area:StudioSection,urls:string[],proposal:ProductionMediaProposal):ProductionHandoff|undefined {
  const scoped={...model,params:parametersFor(model)};
  const workflow=workflowFor(scoped,area,urls.length);
  if(!workflow)return;
  const settings:Record<string,any>={...freshDraft(scoped,workflow),__workflow:workflow,__recipeVersion:1};
  if(!exactDuration(scoped.params,proposal.duration,settings))return;
  if(urls.length){
    const slot=firstImageParameter(scoped,workflow);
    if(slot){
      if(slot.multiple){if(urls.length>(slot.maxFiles??1))return;settings[slot.key]=urls;}
      else{if(urls.length!==1)return;settings[slot.key]=urls[0];}
    }else if(scoped.supportsImageUpload&&urls.length===1&&workflow!=='reference'){
      // Legacy source-file control is exactly what a normal manual upload uses.
      settings.__sourceImage=urls[0];
    }else return;
  }
  // Existing legacy speech workflow distinguishes a writing idea from the
  // literal narration script. Agent text here is the reviewed script.
  if(scoped.id==='ai-music-api/speech')settings.customMode=true;
  return {area,model,workflow,remix:{id:proposal.id,prompt:proposal.prompt.trim(),settings}};
}
// No writes, network, generation, credit estimation or provider selection.
// The Studio host calls its normal production API separately before opening
// this draft; the normal Create button subsequently performs cost/submit flow.
export function prepareProductionHandoff(
 value:unknown,projectId:string,library:ProductionLibrary,models:readonly RegistryModel[],
 preferred?:string,
):ProductionHandoff{
  const p=value as Partial<ProductionMediaProposal> | null;
  if(!p||!productionCreateKind(p.mediaKind))throw Error(handoffUnavailable);
  if(!isProductionHandoffProposal(value))throw Error(invalid);
  const proposal=value;
  if(proposal.projectId!==projectId||!library||library.schemaVersion!==1||library.revision!==proposal.baseRevision||!Array.isArray(library.assets))throw Error(stale);
  if(proposal.shotId&&!library.studio?.shots?.some(s=>s.id===proposal.shotId))throw Error(stale);
  const area=areaFor(proposal.mediaKind);
  const choices=proposal.modelId?models.filter(m=>m.logicalId===proposal.modelId):
    [...models.filter(m=>m.logicalId===preferred),...models.filter(m=>m.logicalId!==preferred)];
  if(area==='video'&&proposal.assetIds.length===1){
    const matches=library.assets.filter(a=>a.id===proposal.assetIds[0]);
    if(matches.length===1&&localSceneVideo(matches[0],projectId)){
      for(const model of cinemaModels(choices,matches[0],'reference')){
        try{return sceneCinemaDraft(projectId,matches[0],model,'reference',proposal.prompt,proposal.id,undefined,proposal.duration);}
        catch{/* A different enabled model may support the requested duration. */}
      }
      throw Error(modelUnavailable);
    }
  }
  const urls=proposal.assetIds.map(id=>{
    const matches=library.assets.filter(a=>a.id===id);
    if(matches.length!==1)throw Error(refUnavailable);
    return imageUrl(matches[0],projectId);
  });
  if((area==='audio'||area==='music')&&urls.length)throw Error(refUnavailable);
  for(const model of choices){const draft=toDraft(model,area,urls,proposal);if(draft)return draft;}
  throw Error(modelUnavailable);
}
