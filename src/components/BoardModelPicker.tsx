import {ui} from '../i18n';
import React,{useState} from 'react';
import {ToggleSwitch} from '../ui/ToggleSwitch';
import {boardFields,boardGroup,boardGroups,boardSlots,type BoardSettings} from '../models/shootingImages';
import type {RegistryModel} from '../models/registry';

const field='block min-h-8 w-full min-w-0 rounded-md border border-neutral-700 bg-neutral-950 px-2 text-xs text-neutral-100';
export function BoardModelPicker({models,model,choose,settings,update,count}:{
  models:RegistryModel[];model?:RegistryModel;choose:(id:string)=>void;settings:BoardSettings;update:(s:BoardSettings)=>void;count:number;
}){
  const [query,search]=useState('');
  const matches=models.filter(m=>[m.name,m.id,m.provider,m.familyName,m.modeName].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  const slots=model?boardSlots(model):[];
  const fields=model?boardFields(model):[];
  const change=(key:string,value:string|number|boolean)=>update({...settings,[key]:value});
  return <div className="space-y-2 rounded-lg border border-violet-700/50 bg-violet-500/10 p-2">
    <div className="flex items-center justify-between"><strong>{ui('Image model')}</strong><span>{matches.length} {ui('available')}</span></div>
    <input type="search" className={field} aria-label={ui('Find image model')} placeholder={ui('Search models or providers…')} value={query} onChange={e=>search(e.target.value)}/>
    <select className={field} aria-label={ui('Shooting model')} value={model?.logicalId??''} onChange={e=>{choose(e.target.value);search('')}}>
      {!model&&<option value="" disabled>{ui('Enable an image model in Settings')}</option>}
      {model&&!matches.includes(model)&&<option value={model.logicalId}>{model.name} {ui('(current)')}</option>}
      {boardGroups.map(group=>{
        const groupModels=matches.filter(m=>boardGroup(m)===group);
        return groupModels.length>0&&<optgroup key={group} label={group+' · '+groupModels.length}>
          {groupModels.map(m=><option key={m.logicalId} value={m.logicalId}>{m.name}</option>)}
        </optgroup>;
      })}
    </select>
    {model&&<>
      <p className="text-violet-200">{model.provider} · {ui(boardGroup(model))} · {slots.length>1?slots.map(v=>ui(v)).join(' → '):slots.length?count+' ' + ui('image refs selected'):ui('No image refs sent')}</p>
      {model.description&&<p className="text-[12px] text-neutral-400">{ui(model.description)}</p>}
      {fields.length>0&&<details open={model.id.endsWith('/segment-edit')||undefined}>
        <summary className="cursor-pointer py-1">{ui('Model settings')}</summary>
        <div className="mt-1 grid min-w-0 gap-2">
          {fields.map(p=>{
            const value=settings[p.key]??p.defaultValue??'';
            if(p.type==='boolean')return <div key={p.key} className="flex items-center justify-between">{ui(p.name)}<ToggleSwitch label={ui(p.name)} checked={value===true} onChange={v=>change(p.key,v)}/></div>;
            const numeric=p.type==='number'||p.type==='slider';
            return <label className="min-w-0" key={p.key}>{ui(p.name)}
              {p.options?.length?<select className={field} value={String(value)} onChange={e=>change(p.key,p.options.find(o=>String(o.value)===e.target.value).value)}>
                {p.options.map(o=><option key={String(o.value)} value={String(o.value)}>{ui(o.label)}</option>)}
              </select>:<input className={field} type={numeric?'number':'text'} value={String(value)} min={p.min} max={p.max} step={p.step??'any'} maxLength={1000}
                onChange={e=>change(p.key,numeric&&e.target.value!==''?Number(e.target.value):e.target.value)}/>}
            </label>;
          })}
          <button type="button" className="min-h-8 rounded border border-neutral-700" onClick={()=>update({})}>{ui('Reset model settings')}</button>
        </div>
      </details>}
    </>}
  </div>;
}
