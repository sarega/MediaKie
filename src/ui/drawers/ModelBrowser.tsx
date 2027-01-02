import {ui} from '../../i18n';
import {phoneLayoutMatches} from '../mobile/layout';
import {useModelManager,enabledModels} from '../../models/modelManager';
import React, {useState} from 'react';
import {Star} from 'lucide-react';
import {MODEL_REGISTRY,defaultsFor,estimateCost,type RegistryModel} from '../../models/registry';
import {WORKFLOWS,primaryWorkflow,supportsWorkflow,type Workflow} from '../../models/workflows';
import {modelVendor} from '../../models/vendors';
import {modelSearch} from '../../models/modelSearch';
import {favoriteModels,modelKey,toggleFavoriteModel,sectionForModel} from '../../models/preferences';
export function ModelBrowser({onSelect,onClose,modality,initialWorkflow='all',hasReference=false}:{onSelect:(model:RegistryModel,workflow:Workflow)=>void;onClose:()=>void;modality?:string;initialWorkflow?:Workflow;hasReference?:boolean}) {
 const [query,setQuery]=useState('');
 const [provider,setProvider]=useState('all');
 const [vendor,setVendor]=useState('all');
 const [workflow,setWorkflow]=useState<Workflow>(modality==='3d'?'all':initialWorkflow);
 const [favorites,setFavorites]=useState(()=>favoriteModels(localStorage));
 const [favoritesOnly,setFavoritesOnly]=useState(false);
 const choices=WORKFLOWS.filter(w=>w.modality==='all'||!modality||w.modality===modality);
 const {disabledIds}=useModelManager();
 const inModality=enabledModels(disabledIds).filter(m=>!modality||sectionForModel(m)===modality);
 const vendors=[...new Set(inModality.filter(m=>supportsWorkflow(m,'all')).map(modelVendor))].sort();
 const matches=modelSearch(query);
 const models=inModality.filter(m=>(!favoritesOnly||favorites.has(modelKey(m)))&&supportsWorkflow(m,workflow)&&(provider==='all'||m.mappings.some(p=>p.provider===provider))&&(vendor==='all'||modelVendor(m)===vendor)&&matches([m.name,m.id,m.familyName,m.provider,modelVendor(m),m.category,...WORKFLOWS.filter(w=>w.id!=='all'&&supportsWorkflow(m,w.id)).map(w=>w.label),...m.mappings.map(p=>p.provider+' '+p.modelId)])).sort((a,b)=>modelVendor(a).localeCompare(modelVendor(b))||Number(favorites.has(modelKey(b)))-Number(favorites.has(modelKey(a)))||(a.familyName||a.name).localeCompare(b.familyName||b.name));
 return <div className="model-browser fixed inset-0 z-50 bg-black/70 p-3 sm:p-10 flex items-center justify-center" role="dialog" aria-modal="true" aria-label={ui('Choose a model')} onKeyDown={e=>{if(e.key==='Escape')onClose();}}>
  <div className="model-browser-content w-full max-w-5xl max-h-[90dvh] min-h-0 flex flex-col rounded-2xl bg-neutral-900 border border-neutral-700 shadow-2xl p-4 sm:p-5">
   <div className="flex justify-between gap-4 mb-4"><div><h2 className="text-xl font-semibold">{ui('Choose a workflow and model')}</h2><p className="text-neutral-400 text-sm mt-1">{hasReference?ui('Your image is attached. Choose a compatible model to continue.'):ui('Filter by what you want to create, then choose a model.')}</p></div><button onClick={onClose} aria-label={ui('Close model browser')}>✕</button></div>
   <div className="flex flex-wrap gap-2 mb-4" role="group" aria-label={ui('Workflow filters')}>{choices.map(w=><button key={w.id} aria-pressed={workflow===w.id} onClick={()=>setWorkflow(w.id)} className={`rounded-lg px-3 py-2 text-xs border ${workflow===w.id?'border-violet-400 bg-violet-500/20 text-violet-200':'border-neutral-700 text-neutral-400 hover:border-neutral-500'}`}>{ui(w.label)}</button>)}</div>
   <div className="flex flex-wrap gap-2 mb-3"><input autoFocus={!phoneLayoutMatches()} aria-label={ui('Search models')} placeholder={ui('Search company, model or family…')} className="flex-1 min-w-40 rounded-lg bg-neutral-950 border border-neutral-700 p-3 text-sm" value={query} onChange={e=>setQuery(e.target.value)}/><button type="button" aria-pressed={favoritesOnly} onClick={()=>setFavoritesOnly(value=>!value)} className={`flex items-center gap-1.5 rounded-lg border px-3 text-sm ${favoritesOnly?'border-amber-400/70 bg-amber-400/10 text-amber-200':'border-neutral-700 text-neutral-400'}`}><Star className={`h-4 w-4 ${favoritesOnly?'fill-current':''}`}/>{ui('Favorites')}</button><select aria-label={ui('Filter model vendor')} className="bg-neutral-950 rounded-lg p-2 text-sm" value={vendor} onChange={e=>setVendor(e.target.value)}><option value="all">{ui('All companies')}</option>{vendors.map(v=><option key={v}>{v}</option>)}</select><select aria-label={ui('Filter API providers')} className="bg-neutral-950 rounded-lg p-2 text-sm" value={provider} onChange={e=>setProvider(e.target.value)}><option value="all">{ui('All API providers')}</option><option value="kie">Kie.ai</option><option value="higgsfield">Higgsfield</option></select></div>
   <p className="mb-3 text-xs text-neutral-400">{ui('For new or missing model endpoints, open Settings → Model Manager.')}</p>
   <p className="text-xs text-neutral-500 mb-4">{models.length} {ui('models ·')} {ui(WORKFLOWS.find(w=>w.id===workflow)?.hint??'')}</p>
   <div className="min-h-0 overflow-y-auto grid sm:grid-cols-2 gap-3">{models.map((m,index)=>{const key=modelKey(m),favorite=favorites.has(key),company=modelVendor(m);return <React.Fragment key={key}>{(index===0||modelVendor(models[index-1])!==company)&&<h3 className="sm:col-span-2 pt-2 text-sm font-semibold text-neutral-300">{company}</h3>}<article className="relative rounded-xl border border-neutral-800 bg-neutral-950 hover:border-violet-500"><button type="button" onClick={()=>setFavorites(toggleFavoriteModel(localStorage,key))} className={`absolute right-3 top-3 z-10 rounded-md p-1.5 ${favorite?'text-amber-300':'text-neutral-600 hover:text-amber-300'}`} aria-label={ui('{0} {1} {2} favorites', favorite?'Remove':'Add', m.name, favorite?'from':'to')} aria-pressed={favorite}><Star className={`h-4 w-4 ${favorite?'fill-current':''}`}/></button><button type="button" disabled={!!m.unavailableReason} onClick={()=>onSelect(m,workflow==='all'?primaryWorkflow(m):workflow)} className="w-full rounded-xl p-4 pr-12 text-left disabled:opacity-50"><div className="text-xs text-violet-400 mb-2">{m.familyName && m.familyName!==m.name ? m.familyName : null}</div><h3 className="font-semibold">{m.name}</h3><p className="text-xs text-neutral-300 mt-2">{WORKFLOWS.find(w=>w.id===(workflow==='all'?primaryWorkflow(m):workflow))?.label}</p><p className="text-xs text-neutral-500 mt-3">{ui(m.unavailableReason??'')||m.mappings.map(p=>{const c=estimateCost(m,p.provider,defaultsFor(m));return `${p.provider==='kie'?'Kie.ai':'Higgsfield'} · ${c.usd==null?c.source:`Est. $${c.usd.toFixed(4)}`}`;}).join(' / ')}</p></button></article></React.Fragment>;})}{!models.length&&<p className="p-6 text-neutral-400">{ui('No models match. Try another workflow or clear a filter.')}</p>}</div>
  </div>
 </div>;
}
