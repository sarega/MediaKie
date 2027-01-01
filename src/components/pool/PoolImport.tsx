import React,{useEffect,useRef,useState} from 'react';
import {ui} from '../../i18n';
import {ToggleSwitch} from '../../ui/ToggleSwitch';
import type {ProductionLibrary} from '../../models/assets';
import type {PoolInput} from '../../lib/mediaPoolImport';
import {usePoolImport,retryPoolImport,clearPoolImport} from '../../lib/mediaPoolQueue';
import {poolButton,poolField,rootLabel} from './PoolBins';
import {binIndex} from '../../models/mediaBins';
import {formatPoolBytes} from '../../models/mediaPoolView';
import {useImportChoices} from './PoolImportChoices';
import {LibraryFeedback} from '../../ui/LibraryFeedback';

type Target={projectId:string;binId:string;data:ProductionLibrary};
type Destinations={current:string;binId:string;projects:readonly (readonly [string,string])[]};
export function PoolImportReview({input:source,data,destination,destinations,stale=false,onClose,onConfirm}:{
  input:PoolInput;data:ProductionLibrary;destination:string;destinations?:Destinations;stale?:boolean;
  onClose:()=>void;onConfirm:(input:PoolInput,skip:boolean,target:Target)=>void;
}){
  const {subset:input,controls}=useImportChoices(source);
  const [projectId,project]=useState(destinations?.current??'');
  const [binId,bin]=useState(destinations?.binId??'');
  const [catalog,setCatalog]=useState<ProductionLibrary|undefined>(data);
  const queue=usePoolImport(projectId);
  const [error,setError]=useState('');
  const tree=binIndex(catalog?.bins);
  const targetBin=tree.byId.has(binId)?binId:'';
  useEffect(()=>{
    if(!destinations||projectId===destinations.current){setCatalog(data);return;}
    const controller=new AbortController();
    const load=async()=>{
      const response=await fetch('/api/projects/'+encodeURIComponent(projectId)+'/production',{signal:controller.signal});
      const next=await response.json();
      if(!response.ok)throw Error(next.error||'Unable to update project assets.');
      if(!controller.signal.aborted)setCatalog(next);
    };
    void load().catch(e=>{if(!controller.signal.aborted)setError(ui(e.message));});
    return ()=>controller.abort();
  },[projectId,destinations?.current,data]);
  const ref=useRef<HTMLDialogElement>(null);
  const [preserve,setPreserve]=useState(true);
  const [skip,setSkip]=useState(true);
  useEffect(()=>{const d=ref.current!;d.showModal();return ()=>d.close();},[]);
  const keys=new Set((catalog?.assets??[]).map(a=>JSON.stringify([a.originalFilename??a.name,a.metadata.bytes])));
  const companions=input.files.filter(row=>row.sidecar||row.companion).length;
  let bytes=0,possible=0;
  for(const {file} of input.files){
    bytes+=file.size;
    const key=JSON.stringify([file.name,file.size]);
    if(keys.has(key))possible++;
    keys.add(key);
  }
  return <dialog ref={ref} aria-label={ui('Review import')} onCancel={onClose}
    className="studio-scroll m-auto max-h-[94vh] w-[min(92vw,570px)] space-y-3 overflow-auto rounded-2xl border border-neutral-700 bg-neutral-900 p-5 text-sm text-neutral-200 backdrop:bg-black/75">
    <h3 className="text-lg font-semibold">{ui('Review import')}</h3>
    {destinations?<div className="grid gap-2">
      <label className="grid gap-1">{ui('Destination project')}
        <select aria-label={ui('Destination project')} value={projectId} className={poolField} onChange={e=>{
          const target=e.target.value;
          bin(target===destinations.current?destinations.binId:'');setCatalog(undefined);setError('');project(target);
        }}>
          {destinations.projects.map(([id,name])=><option key={id} value={id}>{name}{destinations.projects.some(([other,label])=>other!==id&&label===name)?' · '+id:''}{id===destinations.current?' · '+ui('Current project'):''}</option>)}
        </select>
      </label>
      <label className="grid gap-1">{ui('Destination bin')}
        <select aria-label={ui('Destination bin')} className={poolField} disabled={!catalog} value={targetBin} onChange={e=>bin(e.target.value)}>
          <option value="">{rootLabel()}</option>
          {[...tree.byId.keys()].map(id=><option key={id} value={id}>{tree.label(id)}</option>)}
        </select>
      </label>
      {error&&<p role="alert" className="text-amber-200">{error}</p>}
      {queue?.running&&<p role="status">{ui('Importing…')}</p>}
    </div>:<p className="break-all text-violet-200">{destination}</p>}
    {controls}
    <p role="status">{ui('Files')} {input.files.length} · {ui('Folders')} {preserve?input.folders.length:0} · {formatPoolBytes(bytes)}</p>
    {!!companions&&<p className="text-xs text-violet-200">{ui('Companion files ({0}). Matching prompts and tags will be restored.',companions)}</p>}
    <p className="text-xs text-neutral-400">{ui('Possible duplicates by name and size ({0}). Contents are checked during import.',possible)}</p>
    {!!input.unreadable.length&&<p className="break-all text-amber-200">{ui('Unreadable items ({0})',input.unreadable.length)} · {input.unreadable.slice(0,4).join(', ')}</p>}
    <div className="flex items-center justify-between gap-2">{ui('Keep folder structure')}<ToggleSwitch label={ui('Keep folder structure')} checked={preserve} onChange={setPreserve}/></div>
    <div className="flex items-center justify-between gap-2">{ui('Skip identical media in the same bin')}<ToggleSwitch label={ui('Skip identical media in the same bin')} checked={skip} onChange={setSkip}/></div>
    {stale&&<p role="alert" className="text-amber-200">{ui('Selection has changed. Refresh the library.')}</p>}
    <div className="sticky -bottom-5 flex items-center justify-end gap-2 bg-neutral-900 py-2">
      <span className="mr-auto text-violet-200">{ui('Files')} {input.files.length} · {formatPoolBytes(bytes)}</span>
      <button className={poolButton} type="button" onClick={onClose}>{ui('Cancel')}</button>
      <button className={poolButton+' bg-violet-600'} type="button" disabled={stale||!catalog||!!queue?.running||!input.files.length&&(!!source.files.length||!preserve||!input.folders.length)}
        onClick={()=>onConfirm(preserve?input:{...input,files:input.files.map(row=>({...row,path:[]})),folders:[]},skip,{projectId,binId:targetBin,data:catalog!})}>
        {ui('Import media')}
      </button>
    </div>
  </dialog>;
}

export function PoolJob({projectId,data}:{projectId:string;data:ProductionLibrary|null}){
  const job=usePoolImport(projectId);
  if(!job)return null;
  if(job.running)return <div role="status" className="flex items-center gap-3 rounded-xl bg-violet-950/60 p-2 text-xs">
    {ui('Importing…')} {job.done} / {job.total}
    <progress value={job.done} max={job.total||1} className="flex-1 accent-violet-400"/>
    <button className={poolButton} type="button" onClick={()=>job.controller.abort()}>{ui('Stop')}</button>
  </div>;
  const summary=ui('Imported')+' '+job.added+' / '+job.total+(job.skipped?' · '+ui('Skipped {0}',job.skipped):'')+
    (job.ignored?' · '+ui('Ignored {0} unmatched metadata files.',job.ignored):'');
  return <div className="space-y-1">
    <LibraryFeedback status={summary} dismiss={()=>clearPoolImport(projectId)}
      error={job.error||job.failed.length?[summary,job.error,job.failed.length?ui('Failed')+' '+job.failed.length:'',
        ...job.failed.slice(0,3).map(f=>f.item.file.name+' · '+f.message)].filter(Boolean).join(' · '):''}/>
    {!!(job.remaining.files.length||job.remaining.folders.length)&&<button type="button" className={poolButton} disabled={!data}
      onClick={()=>data&&retryPoolImport(projectId,data.revision)}>{ui('Retry remaining ({0})',job.remaining.files.length)}</button>}
  </div>;
}
