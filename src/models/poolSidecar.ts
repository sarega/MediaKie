import {ASSET_ROLES,type ProductionAsset} from './assets';

export const sidecarLimit=256*1024;
type DescriptiveFields=Pick<ProductionAsset,'name'|'tags'|'role'|'createdAt'|'modelName'|'generationPrompt'>;
const short=(value:unknown,limit:number)=>typeof value==='string'&&value.trim()&&value.length<=limit&&!value.includes('\0');
const text=(value:unknown)=>short(value,48000)?value as string:'';

// Only portable descriptive fields cross this boundary. Never trust a sidecar
// for IDs, file paths, usage, permissions, media properties or provenance.
export function readSidecar(value:unknown,hash:string):DescriptiveFields|undefined{
  if(!value||typeof value!=='object')return;
  const raw=value as Record<string,any>;
  if(raw.format!=='mediakie-media'||raw.version!==1||!hash||raw.sha256!==hash||
      !short(raw.name,255)||!ASSET_ROLES.includes(raw.role)||!Array.isArray(raw.tags)||
      raw.tags.length>30||raw.tags.some((t:unknown)=>!short(t,60))||!short(raw.createdAt,50)||!Number.isFinite(Date.parse(raw.createdAt)))return;
  const fields:DescriptiveFields={name:raw.name,role:raw.role,tags:[...new Set<string>(raw.tags)],createdAt:raw.createdAt};
  if(short(raw.modelName,300))fields.modelName=raw.modelName;
  const original=text(raw.prompt?.original),submitted=text(raw.prompt?.submitted),direction=text(raw.prompt?.direction);
  if(original||submitted||direction)fields.generationPrompt={original,...(submitted&&{submitted}),...(direction&&{direction})};
  return fields;
}
export function writeSidecar(asset:DescriptiveFields,sha256:string){
  return {format:'mediakie-media',version:1,sha256,name:asset.name,role:asset.role,tags:asset.tags,
    createdAt:asset.createdAt,modelName:asset.modelName,prompt:asset.generationPrompt};
}
