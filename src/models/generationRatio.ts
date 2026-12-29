import type {ModelParamConfig} from '../types';
import {parseProjectRatio} from './projectFormat';

// Use only choices explicitly declared in the active workflow's registry schema.
// Model defaults and explicit model choices remain separate from the project raster.
export function generationRatioParam(params:ModelParamConfig[]|undefined){
  return params?.find(p=>['aspect_ratio','aspectRatio','ratio','image_size'].includes(p.key)&&p.options?.length&&
    p.options.some(o=>parseProjectRatio(String(o.value))!==null));
}
export function generationRatioChoice(params:ModelParamConfig[]|undefined,ratio:string,reference:boolean,override?:unknown){
  const param=generationRatioParam(params);
  if(!param)return undefined;
  const options=param.options!;
  const target=parseProjectRatio(ratio);
  const explicit=override===undefined?undefined:options.find(o=>String(o.value)===String(override));
  const exact=options.find(o=>String(o.value)===ratio||target!==null&&parseProjectRatio(String(o.value))===target);
  const automatic=reference?options.find(o=>['adaptive','auto'].includes(String(o.value).toLowerCase())):undefined;
  const fallback=options.find(o=>String(o.value)===String(param.defaultValue))??options[0];
  const choice=explicit??exact??automatic??fallback;
  return {key:param.key,value:choice.value,matchesProject:target!==null&&parseProjectRatio(String(choice.value))===target};
}
