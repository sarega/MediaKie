import {fields,line} from './motionData';
import {isVoiceModel,voiceInput,voiceOptions,defaultVoice} from './voiceStudio';
import type {RegistryModel} from './registry';

export type Narrator={
  mode:'manual'|'agent'|'off';modelId:string;voice:string;language:string;style:string;speed:number;
};
export type SpeechModel={
  id:string;name:string;voices:{label:string;value:string}[];defaultVoice:string;
  speed?:{min:number;max:number};style:boolean;
};
export type NarrationSettings={profile:Narrator;models:SpeechModel[]};
export const localSpeech='macos';
export const defaultNarrator: Narrator={mode:'agent',modelId:'',voice:'',language:'',style:'',speed:1};

export function speechModels(registry:RegistryModel[],voices:{name:string;locale:string}[]):SpeechModel[]{
  const options=new Map<string,string>();
  for(const v of voices)if(line(v.name,96)&&v.name.trim()&&/^[a-z]{2,3}_[A-Z]{2}$/.test(v.locale))
    options.set(v.name,v.name+' · '+v.locale.replace('_','-'));
  const local:SpeechModel[] = options.size?[{id:localSpeech,name:'macOS',style:false,
    defaultVoice:options.has('Kanya')?'Kanya':options.keys().next().value,
    voices:[...options].map(([value,label])=>({label,value}))}]:[];
  return local.concat(registry.filter(isVoiceModel).map(m=>{
    const rate=m.params.find(p=>p.key==='speed');
    return {id:m.logicalId,name:m.name,voices:voiceOptions(m),defaultVoice:defaultVoice(m),
      style:m.familyId==='google-gemini-tts',...(rate&&{speed:{min:rate.min,max:rate.max}})};
  }));
}
export function validNarrator(n:any):n is Narrator{
  return fields(n,['mode','modelId','voice','language','style','speed'])&&['manual','agent','off'].includes(n.mode)&&
    line(n.modelId,150)&&line(n.voice,96)&&line(n.language,50)&&line(n.style,240)&&
    Number.isFinite(n.speed)&&n.speed>=0.5&&n.speed<=2&&
    (n.mode==='manual'?!!n.modelId&&!!n.voice:!n.voice&&(n.mode==='agent'||!n.modelId));
}
export function availableNarrator(n:Narrator,models:SpeechModel[]){
  if(!validNarrator(n))return false;
  if(n.mode==='off'||n.mode==='agent'&&!n.modelId)return true;
  const model=models.find(m=>m.id===n.modelId);
  return !!model&&(n.mode==='agent'||model.voices.some(v=>v.value===n.voice))&&
    (n.speed===1||!!model.speed&&n.speed>=model.speed.min&&n.speed<=model.speed.max);
}
export function narratorName(n:Narrator,models:SpeechModel[]){
  const m=models.find(m=>m.id===n.modelId);
  const speaker=m?.voices.find(v=>v.value===n.voice);
  return [m?.name||n.modelId,speaker?.label.split(' — ')[0]||n.voice].filter(Boolean).join(' · ');
}
// Only model parameters enter the existing provider queue. No markup or scene code.
export function speechInput(m:RegistryModel,n:Narrator,text:string):Record<string,any>{
  if(!isVoiceModel(m)||n.mode!=='manual'||m.logicalId!==n.modelId||!availableNarrator(n,speechModels([m],[]))||
    !line(text,500)||!text.trim())throw Error('Check the narration and selected voice.');
  const input=voiceInput(m,text,n.voice,[],{style:n.style,speed:n.speed});
  // Gemini Pro/3.1 use an enum for speaker_style. Free direction (including Thai)
  // belongs in overall context. Preserve it even when the agent suggests a preset.
  const preset=m.params.find(p=>p.key==='speaker_style')?.options?.find(o=>o.value===n.style.trim());
  if(preset?.value)input.speaker_style=preset.value;
  if(m.params.some(p=>p.key==='speed'))input.speed=n.speed;
  return {prompt:text.trim(),...input};
}
