import {ui} from '../i18n';
import {ToggleSwitch} from '../ui/ToggleSwitch';
import React,{useEffect,useState} from 'react';
import {MODEL_REGISTRY,type RegistryModel} from '../models/registry';
import {modelVendor} from '../models/vendors';
import {sectionForModel} from '../models/preferences';
import {useModelManager,refreshModelManager,changeModelAvailability,type ModelChange} from '../models/modelManager';
import {jsonRequest} from '../generation/client';
import {compareKieCatalog,type KieCatalogCheck} from '../models/kieCatalog';
import {KieCatalogUpdates} from '../ui/drawers/KieCatalogUpdates';
const button='rounded-lg border border-neutral-700 px-3 py-2 text-xs disabled:opacity-40';
export function ModelManager(){
 const state=useModelManager();
 const [view,setView]=useState<'installed'|'updates'>('installed');
 const [query,setQuery]=useState(''),[modality,setModality]=useState('all'),[status,setStatus]=useState('all'),[vendor,setVendor]=useState('all');
 const [highlights,setHighlights]=useState<KieCatalogCheck|null>(null);
 useEffect(()=>{let live=true;void jsonRequest('/api/providers/kie/catalog-updates').then(data=>{if(live&&Array.isArray(data.models))setHighlights(data);}).catch(()=>{});return()=>{live=false;};},[view]);
 const missing=highlights?.models.filter(m=>!highlights.supportedIds.includes(m.id))||[];
 const changed=(()=>{if(!highlights)return [];try{const saved=JSON.parse(localStorage.getItem('mediakie_kie_catalog_changes')||'[]');const prior=JSON.parse(localStorage.getItem('mediakie_kie_catalog_snapshot')||'null');const ids=new Set([...(Array.isArray(saved)?saved:[]),...compareKieCatalog(highlights,Array.isArray(prior?.models)?prior:undefined).changed.map(m=>m.id)]);return highlights.models.filter(m=>highlights.supportedIds.includes(m.id)&&ids.has(m.id));}catch{return [];}})();
 const updates=[...missing,...changed];
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{void refreshModelManager();},[]);
 const disabled=new Set(state.disabledIds);
 const available=MODEL_REGISTRY.filter(m=>!m.unavailableReason&&m.mappings.length);
 const vendors=[...new Set(MODEL_REGISTRY.map(modelVendor))].sort();
 const filtered=MODEL_REGISTRY.filter(m=>(modality==='all'||sectionForModel(m)===modality)&&(vendor==='all'||modelVendor(m)===vendor)&&
 (status==='all'||(status==='unavailable'?!!m.unavailableReason:!m.unavailableReason&&(status==='disabled'?disabled.has(m.logicalId):!disabled.has(m.logicalId))))&&
 [m.name,m.familyName,m.id,m.logicalId,modelVendor(m),m.category,ui(m.category),...m.mappings.map(p=>p.modelId)].join(' ').toLowerCase().includes(query.toLowerCase().trim()));
 const groups=new Map<string,RegistryModel[]>();
 for(const m of filtered){const key=modelVendor(m)+' / '+(m.familyName||m.name);const g=groups.get(key)||[];g.push(m);groups.set(key,g);}
 async function apply(changes:ModelChange[]){
   if(!changes.length||busy||!state.loaded)return;
   setBusy(true);setError('');
   try{await changeModelAvailability(changes);}catch(e:any){setError(e.message);}finally{setBusy(false);}
 }
 const changeGroup=(models:RegistryModel[],enabled:boolean)=>void apply(models.filter(m=>!m.unavailableReason&&m.mappings.length).map(m=>({logicalId:m.logicalId,enabled})));
 const locked=busy||!state.loaded;
 return <section aria-label={ui('Model Manager')} className="space-y-3 text-[13px]">
   <div className="flex flex-wrap gap-2" role="group" aria-label={ui('Model Manager sections')}>
     <button className={button+(view==='installed'?' bg-violet-500/20 text-violet-200':'')} aria-pressed={view==='installed'} onClick={()=>setView('installed')}>{ui('Installed models')}</button>
     <button className={button+(view==='updates'?' bg-violet-500/20 text-violet-200':'')} aria-pressed={view==='updates'} onClick={()=>setView('updates')}>{ui('Catalog & updates')}</button>
   </div>
   {view==='updates'?<KieCatalogUpdates/>:<>
   {!!updates.length&&<section className="rounded-lg border border-amber-500/25 bg-amber-500/5 p-3 text-xs"><div className="flex items-center justify-between gap-2"><h3 className="font-semibold text-amber-300">{ui('Catalog updates ·')} {missing.length} {ui('not integrated ·')} {changed.length} {ui('changed')}</h3><button className={button} onClick={()=>setView('updates')}>{ui('View all updates')}</button></div><ul className="mt-2 max-h-36 overflow-y-auto space-y-1">{updates.map(m=><li key={m.id} className="truncate text-amber-300" title={m.title+' · '+m.id}>{highlights?.supportedIds.includes(m.id)?ui('Updated'):ui('New')} · {m.title} <span className="text-amber-300/70">· {m.id}</span></li>)}</ul></section>}
   <div><h3 className="font-semibold text-sm">{ui('Manage available models')}</h3><p className="text-xs text-neutral-400 mt-1">{ui('Turn off unused models to hide them from creation menus and block new submissions. Existing jobs, projects, favorites and history are kept. Settings apply to this local Kai Media Studio server.')}</p></div>
   <dl className="flex flex-wrap gap-x-6 gap-y-1">{[['Enabled',available.filter(m=>!disabled.has(m.logicalId)).length],['Disabled',available.filter(m=>disabled.has(m.logicalId)).length],['Unavailable',MODEL_REGISTRY.length-available.length]].map(([label,count])=><div key={label} className="flex items-baseline gap-2"><dt className="text-xs text-neutral-400">{ui(String(label))}</dt><dd className="font-semibold tabular-nums">{state.loaded?count:'—'}</dd></div>)}</dl>
   {(error||state.error)&&<p role="alert" className="text-red-300 text-xs">{ui(error||state.error)} <button className={button} onClick={()=>void refreshModelManager()}>{ui('Retry')}</button></p>}
   <div className="flex flex-wrap gap-2">
    <input aria-label={ui('Search installed models')} placeholder={ui('Search model or endpoint…')} className="flex-1 min-w-40 rounded-lg bg-neutral-950 border border-neutral-700 p-2" value={query} onChange={e=>setQuery(e.target.value)}/>
    <select aria-label={ui('Model modality')} className="rounded bg-neutral-950 p-2" value={modality} onChange={e=>setModality(e.target.value)}>{['all','image','video','audio','music','3d'].map(v=><option key={v} value={v}>{v==='all'?ui('All types'):v==='3d'?ui('3D'):ui(v)}</option>)}</select>
    <select aria-label={ui('Model company')} className="rounded bg-neutral-950 p-2" value={vendor} onChange={e=>setVendor(e.target.value)}><option value="all">{ui('All companies')}</option>{vendors.map(v=><option key={v}>{v}</option>)}</select>
    <select aria-label={ui('Model availability')} className="rounded bg-neutral-950 p-2" value={status} onChange={e=>setStatus(e.target.value)}>{['all','enabled','disabled','unavailable'].map(v=><option key={v} value={v}>{ui(v)}</option>)}</select>
   </div>
   <div className="flex flex-wrap items-center gap-2"><span className="text-xs text-neutral-400 mr-auto">{filtered.length} {ui('workflow entries ·')} {groups.size} {ui('groups')}</span><button className={button} disabled={locked||!filtered.length} onClick={()=>changeGroup(filtered,true)}>{ui('Enable filtered')}</button><button className={button} disabled={locked||!filtered.length} onClick={()=>{if(window.confirm(ui('Disable all matching model entries? Existing jobs and history will be kept.')))changeGroup(filtered,false);}}>{ui('Disable filtered')}</button></div>
   {busy&&<p role="status" className="text-xs text-neutral-400">{ui('Saving model preferences…')}</p>}
   <div className="space-y-2">{[...groups].sort(([a],[b])=>a.localeCompare(b)).map(([group,models])=>{
    const supported=models.filter(m=>!m.unavailableReason&&m.mappings.length),count=supported.filter(m=>!disabled.has(m.logicalId)).length;
    return <details key={group} open={query.trim()?true:undefined} className="rounded-lg border border-neutral-800">
      <summary className="cursor-pointer px-3 py-2.5"><span className="font-medium">{group}</span><span className="ml-2 text-xs text-neutral-400">{count}/{supported.length} {ui('enabled')}</span></summary>
      <div className="flex flex-wrap gap-2 px-3 pb-2"><button className={button} disabled={locked||!supported.length||count===supported.length} onClick={()=>changeGroup(models,true)}>{ui('Enable group')}</button><button className={button} disabled={locked||!count} onClick={()=>changeGroup(models,false)}>{ui('Disable group')}</button></div>
      <div className="divide-y divide-neutral-800">{models.map(m=><div key={m.logicalId} className="flex items-start justify-between gap-3 p-3"><div className="min-w-0"><p>{m.name}</p><p className="text-xs text-neutral-400">{ui(m.category)} · {m.mappings.map(p=>p.provider).join(' / ')}</p><p className="text-[11px] break-all text-neutral-500">{m.mappings.map(p=>p.modelId).join(' · ')}</p>{m.unavailableReason&&<p className="text-xs text-amber-300">{ui(m.unavailableReason)}</p>}</div>
      {!m.unavailableReason&&m.mappings.length>0?<ToggleSwitch label={ui('Enable') + ' '+m.logicalId} checked={!disabled.has(m.logicalId)} disabled={locked} onChange={enabled=>void apply([{logicalId:m.logicalId,enabled}])}/>:<span className="text-xs text-neutral-500">{ui('Unavailable')}</span>}</div>)}</div>
    </details>;
   })}</div>
   {!filtered.length&&<p className="text-neutral-400">{ui('No matching models.')}</p>}
   <p className="text-xs text-neutral-500">{ui('Each workflow entry can be controlled independently. A group toggle applies to the entries visible under the current filters. No extra AI account or API key is required.')}</p>
   </>}
 </section>;
}
