import {prepareKieInput} from '../../providers/kie-input';
import type {MediaManifestEntry} from './shootingCompiler';
import type {RegistryModel} from './registry';
import type {ShootingModelCapability} from './shootingModels';
import {videoField} from './shootingVideoRoutes';

// Use distinct stand-ins even when two windows reference the same asset.
// This runs the same field transformations as Kie without any file I/O.
export function videoWirePreview(cap:ShootingModelCapability,model:RegistryModel,
  manifest:MediaManifestEntry[],params:Record<string,unknown>,prompt:string) {
  const media=manifest.filter(m=>m.status==='included');
  const inputs:Record<string,unknown>=Object.fromEntries(Object.entries(params)
    .filter(([k,v])=>!k.startsWith('__')&&v!=null&&v!==''&&(!Array.isArray(v)||v.length>0)));
  if(!cap.mediaOnly)inputs.prompt=prompt;
  const placeholders=new Map<string,string>();
  for(const kind of ['first','last','image','video','audio'] as const){
    const slots=media.filter(m=>(m.roleSlot==='reference'?m.kind:m.roleSlot)===kind);
    const {key,single}=videoField(cap,kind);
    const raw=inputs[key];
    const urls=raw===undefined?[]:single?[raw]:raw;
    if(!Array.isArray(urls)||urls.length!==slots.length||urls.some((u,i)=>u!==slots[i].url))
      throw Error('Reference list changed. Check the selected media.');
    if(!slots.length)continue;
    const values=slots.map(slot=>{
      const value='https://shooting.invalid/'+slot.slotId;
      placeholders.set(value,slot.slotId);
      return value;
    });
    inputs[key]=single?values[0]:values;
    if(kind==='video')inputs.__sourceVideoMetadata=slots.map(m=>({duration:m.clipDurationSec}));
  }
  const body=prepareKieInput(model,inputs);
  const found:string[]=[];
  const preview=JSON.parse(JSON.stringify(body,(_key,value)=>{
    if(typeof value!=='string'||!placeholders.has(value))return value;
    const slot=placeholders.get(value)!;
    found.push(slot);
    return '<'+slot+'>';
  }));
  if(found.length!==media.length||new Set(found).size!==media.length)
    throw Error('The provider mapping dropped or duplicated an input.');
  // Object keys have no positional meaning. Seedance 2.5 declares the
  // last-frame field before the first. Veo uses a positional array instead.
  if (media.some(m=>m.roleSlot!=='reference') && cap.registryModelId!=='veo-3.1') {
    for (const m of media) {
      if(preview[m.roleSlot+'_frame_url']!=='<'+m.slotId+'>')
        throw Error('Check the start and end frames.');
    }
    return {model:model.mappings[0].modelId,input:preview};
  }
  for(const kind of ['image','video','audio']){
    const want=media.filter(m=>m.kind===kind).map(m=>m.slotId);
    if(found.filter(id=>want.includes(id)).some((id,i)=>id!==want[i]))
      throw Error('The provider mapping changed the reference order.');
  }
  return {model:model.mappings[0].modelId,input:preview};
}
