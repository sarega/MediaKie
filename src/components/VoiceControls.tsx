import {ui} from '../i18n';
import React,{useState} from 'react';
import type {AIModel} from '../types';
import {useModelManager,enabledModels} from '../models/modelManager';
import {dialogueId,isVoiceModel,presets,voiceOptions} from '../models/voiceStudio';

export const voiceField='block w-full min-w-0 rounded-lg border border-neutral-700 bg-neutral-950 px-2 py-2 text-xs text-neutral-100';
export function VoiceModelSelect({model,choose}:{model?:AIModel;choose:(m:AIModel)=>void}){
  const {disabledIds}=useModelManager();
  const models=enabledModels(disabledIds).filter(isVoiceModel);
  return <label className="block space-y-1 text-xs font-medium text-neutral-300"><span>{ui('Speech model · Kie')}</span>
    <select aria-label={ui('Speech model')} className={voiceField} value={model?.id??''} onChange={e=>{const m=models.find(m=>m.id===e.target.value);if(m)choose(m)}}>
      {!models.some(m=>m.id===model?.id)&&<option disabled value={model?.id??''}>{model?.name||ui('Enable a speech model in Settings')}</option>}
      {models.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}
    </select></label>;
}

export function VoiceControls({model,voice,choose,text,cast,setCast}:{key?:string;model:AIModel;voice:string;choose:(s:string)=>void;text:string;cast:string[];setCast:(s:string[])=>void}){
  const options=voiceOptions(model);
  const [preview,setPreview]=useState('');
  const [error,fail]=useState(false);
  const picker=(label:string,value:string,change:(s:string)=>void,inherit=false)=>{
    const id=value||voice;
    const sample=presets.find(p=>p[1]===id);
    return <div className="flex min-w-0 items-center gap-1">
      <select aria-label={ui(label)} className={voiceField} value={value} onChange={e=>change(e.target.value)}>
        {inherit&&<option value="">{ui('Default voice')}</option>}
        {value&&!options.some(o=>o.value===value)&&<option value={value}>{value}</option>}
        {options.map(o=><option key={o.value} value={o.value}>{ui(o.label)}</option>)}
      </select>
      {sample&&<button type="button" aria-label={ui('Preview') + ' '+sample[0]} className="shrink-0 rounded-lg border border-violet-500/50 px-2 py-2 text-xs text-violet-200" onClick={()=>{fail(false);setPreview(preview===id?'':id)}}>{preview===id?ui('Close'):ui('▶ Sample')}</button>}
    </div>;
  };
  const lines=text.split(/\r?\n/);
  return <div className="min-w-0 space-y-1 text-xs text-neutral-300">
    <span>{ui('Voice')}</span>{picker('Voice',voice,v=>{choose(v);setPreview('')})}
    {model.id===dialogueId&&<><p className="text-neutral-400">{ui('One turn per line. Choose a voice for each speaker.')}</p>
      {lines.length>1&&lines.map((line,i)=>line.trim()&&<div key={i} className="space-y-1 border-l-2 border-violet-500/60 pl-2">
        <p className="truncate">{i+1} · {line}</p>{picker(ui('Voice for line {0}',i+1),cast[i]||'',v=>{const next=[...cast];next[i]=v;setCast(next)},true)}</div>)}</>}
    {preview&&<div><p>{ui('Preset sample ·')} {presets.find(p=>p[1]===preview)?.[0]}</p>
      <audio key={preview} aria-label={ui('Voice sample')} className="w-full" controls autoPlay onError={()=>fail(true)} src={'https://static.aiquickdraw.com/elevenlabs/voice/'+preview+'.mp3'}/>
      {error&&<p role="alert">{ui('Sample unavailable. Check your connection or select another voice.')}</p>}</div>}
  </div>;
}
