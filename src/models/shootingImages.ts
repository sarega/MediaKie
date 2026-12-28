import {MODEL_REGISTRY,type RegistryModel} from './registry';
import type {ShootingModelCapability} from './shootingModels';

export type BoardSettings=Record<string,string|number|boolean>;
export type BoardGroup='Image → Image'|'Text → Image'|'Image Edit'|'Tools';
export const boardGroups:BoardGroup[]=['Image → Image','Text → Image','Image Edit','Tools'];
export function boardGroup(m:RegistryModel):BoardGroup{
  if(/upscale|remove-background|segment|decomposition|identification|detection/.test(m.id))return 'Tools';
  if(m.category==='text-to-image')return 'Text → Image';
  return m.category==='image-edit'?'Image Edit':'Image → Image';
}

// A registry id may be shared between text and edit modes. Always retain the logical id.
export const boardModels=()=>MODEL_REGISTRY.filter(m=>['image-to-image','text-to-image','image-edit'].includes(m.category)&&m.mappings.length&&!m.unavailableReason);
export function boardSlots(m:RegistryModel){
  if(m.id==='ideogram/character-edit')return ['Source','Mask','Character'];
  if(m.id==='ideogram/v3-edit')return ['Source','Mask'];
  return m.category==='text-to-image'?[]:['Source'];
}
export function boardSize(m:RegistryModel){
  return m.params.find(p=>p.key==='resolution'&&p.options?.length)??m.params.find(p=>p.key==='quality'&&p.options?.length);
}
export function boardFields(m:RegistryModel){
  const size=boardSize(m);
  return m.params.filter(p=>p.type!=='file'&&p!==size&&p.key!=='aspect_ratio');
}
export function boardCapability(m:RegistryModel):ShootingModelCapability{
  const slots=boardSlots(m);
  const primary=m.params.find(p=>p.key===m.imageInputKey);
  const size=boardSize(m);
  const mapping=m.mappings[0];
  return {
    logicalId:m.logicalId,registryModelId:m.id,provider:mapping.provider==='kie'?'Kie':'Higgsfield',
    name:m.name,endpoint:mapping.modelId,modality:'image',schemaRevision:mapping.verifiedAt||'registry',
    schemaStatus:'mock-verified',maxImages:slots.length===1&&m.imageInputMode==='array'?
      primary?.maxFiles??Number.MAX_SAFE_INTEGER:slots.length,
    maxVideos:0,maxAudio:0,supportsFirstLast:false,firstLastMutuallyExclusiveWithRefs:false,
    tagPrefix:'',tagNames:{image:'Image',video:'Video',audio:'Audio'},
    supportedResolutions:size?.options.map(o=>String(o.value))??['Default'],
    defaultResolution:String(size?.defaultValue??size?.options[0]?.value??'Default'),
    maxPromptChars:m.id==='nano-banana-2-1'?4000:10000,
    ...(m.id==='nano-banana-2-1'?{maxImageBytes:30*1024*1024}:{}),
    nativeFields:m.params.map(p=>p.key),
  };
}

export function boardInputs(m:RegistryModel,urls:string[],settings:BoardSettings={}){
  const result:Record<string,unknown>={};
  for(const p of boardFields(m)){
    if(Object.hasOwn(settings,p.key))result[p.key]=settings[p.key];
  }
  if(urls.length&&m.category!=='text-to-image'&&m.imageInputKey){
    result[m.imageInputKey]=m.imageInputMode==='single'?urls[0]:urls;
    const slots=boardSlots(m);
    if(slots.length>=2&&urls[1])result.mask_url=urls[1];
    if(slots.length===3&&urls[2])result.reference_image_urls=[urls[2]];
  }
  return result;
}
