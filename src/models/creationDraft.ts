import type {AIModel, ModelParamConfig} from '../types';
import {workflowDefaults,primaryWorkflow,supportsWorkflow,type Workflow} from './workflows';
import {isHappyWan,restoreHappyWanFormat} from './happywan';
import {museVideoId,museMedia} from './museVideo';

export function freshDraft(model:AIModel,workflow:Workflow) {
  const overrides=workflowDefaults(model,workflow);
  return Object.fromEntries((model.params||[]).map(p=>[p.key,structuredClone(overrides[p.key] ?? p.defaultValue)]));
}
function restoreValue(p:ModelParamConfig,value:unknown) {
  if(value===undefined || value===null) return undefined;
  if(p.type==='file') {
    if(p.multiple) {
      const items=Array.isArray(value)?value:typeof value==='string'&&value?[value]:[];
      if(items.some(v=>typeof v!=='string'||!v.trim())||items.length>(p.maxFiles??Infinity))return undefined;
      return [...new Set(items)];
    }
    return typeof value==='string'?value:undefined;
  }
  if(p.options) {
    if(p.multiple) return Array.isArray(value)&&value.length<=(p.maxItems??Infinity)&&value.every(v=>p.options!.some(o=>String(o.value)===String(v)))?value:undefined;
    return p.options.find(o=>String(o.value)===String(value))?.value;
  }
  if(p.type==='boolean')return typeof value==='boolean'?value:undefined;
  if(p.type==='number'||p.type==='slider') {
    if(value==='')return '';
    const number=Number(value);
    return Number.isFinite(number)&&number>=(p.min??-Infinity)&&number<=(p.max??Infinity)?number:undefined;
  }
  return typeof value==='string'?value:undefined;
}
export function remixDraft(model:AIModel,workflow:Workflow,settings:Record<string,unknown>) {
  const draft=freshDraft(model,workflow);
  for(const p of model.params||[]) {
    const raw=['wan/3-0-video','wan/3-0-video-prime'].includes(model.id)&&p.key==='resolution'&&typeof settings[p.key]==='string'?String(settings[p.key]).trim().toLowerCase():settings[p.key];
    const refKind=model.id==='pixverse-v7/reference-to-video'?p.key.match(/^reference_(image|video|audio)_urls$/)?.[1]:undefined;
    const wireRefs=refKind&&settings[refKind+'_references'];
    const muse=model.id===museVideoId&&museMedia.find(field=>field.local===p.key);
    const restored=muse?raw??settings[muse.wire]:refKind&&raw===undefined&&Array.isArray(wireRefs)?wireRefs.map(v=>v?.[refKind+'_url']):raw;
    const value=isHappyWan(model.id)&&p.key==='output_format'?restoreHappyWanFormat(restored):restoreValue(p,restored);
    if(value!==undefined)draft[p.key]=value;
  }
  for(const key of ['__inheritedResolution','__inheritedDuration'])if(settings[key]!==undefined)draft[key]=settings[key];
  if(model.id===museVideoId){
    for(const [source,key] of [['__sourceImage','reference_image_urls'],['__sourceVideo','reference_video_urls']]){
      const value=settings[source];
      if(typeof value==='string'&&value)draft[key]=[...new Set([value,...(draft[key]||[])])];
    }
  }
  return draft;
}
export function remixWorkflow(model:AIModel,settings:Record<string,any>):Workflow {
  const saved=settings.__workflow;
  if(model.id===museVideoId&&settings.previous_video)return 'extend';
  if(typeof saved==='string'&&supportsWorkflow(model,saved as Workflow)&&saved!=='all')return saved as Workflow;
  if(model.id===museVideoId){
    if(settings.reference_videos?.length||settings.reference_video_urls?.length||settings.__sourceVideo)return 'video-to-video';
    if(settings.reference_images?.length||settings.reference_image_urls?.length||settings.__sourceImage)return 'image-to-video';
    if(settings.reference_audios?.length||settings.reference_audio_urls?.length)return 'reference';
  }
  if(isHappyWan(model.id)) {
    const mode=settings.reference_task_type;
    if(mode==='edit')return 'video-to-video';
    if(mode==='extend')return 'extend';
    if(mode==='reference'||['reference_image_urls','reference_video_urls','reference_audio_urls'].some(k=>settings[k]?.length))return 'reference';
    if(settings.last_frame_url)return 'frames';
    if(settings.first_frame_url)return 'image-to-video';
  }
  return primaryWorkflow(model);
}
