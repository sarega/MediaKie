import React,{useEffect,useState} from 'react';
import {ui} from '../../i18n';
import {availableNarrator,type NarrationSettings,type Narrator,type SpeechModel} from '../../models/narration';
import './narrator.css';

export async function narrationSettings(profile?:Narrator):Promise<NarrationSettings>{
  const res=await fetch('/api/narration',{method:profile?'PUT':'GET',
    headers:{'X-MediaKie-Workshop':'1','Content-Type':'application/json'},...(profile&&{body:JSON.stringify(profile)})});
  const data=await res.json();
  if(!res.ok||!Array.isArray(data?.models))throw Error(data?.error||'Could not load narration settings.');
  return data;
}
export function useNarrationSettings(enabled=true){
  const [data,loaded]=useState<NarrationSettings>();
  const [issue,warn]=useState('');
  useEffect(()=>{
    if(!enabled)return;
    let alive=true;
    const refresh=()=>narrationSettings().then(r=>{if(alive){loaded(r);warn('');}},
      e=>{if(alive)warn(e.message);});
    void refresh();
    window.addEventListener('studio-providers-changed',refresh);
    return ()=>{alive=false;window.removeEventListener('studio-providers-changed',refresh);};
  },[enabled]);
  return {data,issue};
}

export function NarratorPicker({profile:n,models,change,disabled=false,hideLanguage=false,hideOff=false,manualOnly=false}:{
  profile:Narrator;models:SpeechModel[];change:(next:Narrator)=>void;disabled?:boolean;hideLanguage?:boolean;hideOff?:boolean;manualOnly?:boolean;
}){
  const current=models.find(m=>m.id===n.modelId);
  function patch(p:Partial<Narrator>){change({...n,...p});}
  const missing=!availableNarrator(n,models);
  const manual=n.mode==='manual';
  return <fieldset className="narrator-picker" disabled={disabled}>
    <label>{ui('Narrator')}
      <select data-testid="narrator-mode" className="settings-field" value={n.mode} onChange={e=>{
        const mode=e.target.value as Narrator['mode'];
        const m=mode==='manual'?(current??models[0]):undefined;
        patch({mode,modelId:m?.id??'',voice:m?.defaultVoice??'',speed:1});
      }}>
        {!manualOnly&&<option value="agent">{ui('Let Agent choose')}</option>}
        <option value="manual" disabled={!models.length}>{ui('Choose voice')}</option>
        {(!hideOff||n.mode==='off')&&<option value="off">{ui('No voice')}</option>}
      </select>
    </label>
    {n.mode!=='off'&&<>
      <label>{ui('Speech model')}
        <select className="settings-field" data-testid="narrator-model" value={n.modelId} onChange={e=>{
          const model=models.find(m=>m.id===e.target.value);
          patch({modelId:e.target.value,voice:manual?model?.defaultVoice??'':'',speed:1});
        }}>
          {!manual&&<option value="">{ui('Any enabled model')}</option>}
          {n.modelId&&!current&&<option value={n.modelId} disabled>{ui('Unavailable')}</option>}
          {models.map(m=><option value={m.id} key={m.id}>{m.name}</option>)}
        </select>
      </label>
      {manual&&<label>{ui('Voice')}
        <select className="settings-field" value={n.voice} data-testid="narrator-voice" onChange={e=>patch({voice:e.target.value})}>
          {missing&&<option disabled value={n.voice}>{n.voice}</option>}
          {current?.voices.map(v=><option value={v.value} key={v.value}>{v.label}</option>)}
        </select>
      </label>}
      {!hideLanguage&&<label>{ui('Script language')}
        <input className="settings-field" data-testid="narrator-language" value={n.language} maxLength={50}
          placeholder={ui('Same as article')} onChange={e=>patch({language:e.target.value})}/>
      </label>}
      {(!manual||current?.style)&&<label className="narrator-wide">{ui('Narration style')}
        <input className="settings-field" data-testid="narrator-style" value={n.style} maxLength={240}
          placeholder={ui('A warm documentary voice')} onChange={e=>patch({style:e.target.value})}/>
      </label>}
      {current?.speed&&<label>{ui('Speed')} · {n.speed.toFixed(2)}×
        <input type="range" min={current.speed.min} max={current.speed.max} value={n.speed} step=".05"
          onChange={e=>patch({speed:Number(e.target.value)})}/>
      </label>}
      {(!models.length||missing)&&<span role="alert" className="narrator-wide">
        {ui(!models.length?'No voices available. Check your provider or install a Mac voice.':'The chosen voice is unavailable. Review the narration settings.')}
      </span>}
    </>}
  </fieldset>;
}
