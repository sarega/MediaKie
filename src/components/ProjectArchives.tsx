import {poolImportRunning} from '../lib/mediaPoolQueue';
import {ui,uiDate} from '../i18n';
import React, {useEffect, useRef, useState} from 'react';
import {Archive as ArchiveIcon, ChevronDown, ChevronRight} from 'lucide-react';
import {workspaceDialog} from '../ui/workspaceDialog';

type Project = {id:string;name:string};
type Archive = {file:string;name:string;createdAt:string;files:number;bytes:number;beforeUpdate?:boolean};
const button='rounded-lg border border-neutral-700 px-3 py-2 text-sm hover:bg-neutral-800 disabled:opacity-50';
const base='/api/project-archives';
async function request(url:string,options?:RequestInit){
  const response=await fetch(url,options);
  const data=await response.json();
  if(!response.ok)throw Error(data.error||'Project archive failed');
  return data;
}
export function ProjectArchives({target,clearTarget,onChanged,term="",sort="recent",grid=false,refresh=0}:{
  term?:string;sort?:string;grid?:boolean;refresh?:number;
  target:Project|null;clearTarget:()=>void;onChanged:(id:string,removed:boolean)=>Promise<void>;
}){
  const [items,setItems]=useState<Archive[]>([]);
  const [expanded,setExpanded]=useState(false);
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState('');
  const [error,setError]=useState('');
  const active=useRef(false);
  const load=async()=>{
    const list:Archive[]=(await request(base)).items;
    setItems(list);
    if(list.length>0)setExpanded(true);
  };
  useEffect(()=>{void load().catch(e=>setError(e.message));},[refresh]);
  async function run(message:string,work:()=>Promise<string>){
    if(active.current)return;
    active.current=true;setBusy(true);setExpanded(true);setError('');setStatus(message);
    try{setStatus(await work());await load();}
    catch(e:any){setError(e.message);setStatus('');}
    finally{active.current=false;setBusy(false);}
  }
  useEffect(()=>{
    if(!target)return;
    clearTarget();
    if(active.current){setError(ui('Wait for the current archive operation to finish.'));return;}
    void run('Creating and verifying local archive…',async()=>{
      const {id,name}=target;
      const draft=()=>[localStorage,sessionStorage].some(store=>store.getItem('mediakie-studio-draft:'+id));
      if(draft())throw Error('Save your Video Editor or Shooting draft before archiving.');
      if(poolImportRunning(id))throw Error(ui('Finish importing media before continuing.'));
      const saved:Archive=await request('/api/projects/'+encodeURIComponent(id)+'/archive',{method:'POST'});
      await load();
      if(!await workspaceDialog('Archive verified', ui('Saved “{0}” with {1} files in Local Archives (Cold Storage). Remove it from your active workspace? Shared Library masters remain.',name,saved.files)+(id==='default'?' '+ui('A fresh Default Project will replace it.'):''),'Remove original',undefined,'Keep original'))
        return 'Archive verified. Original kept.';
      if(draft())throw Error('A new draft exists. Original kept.');
      if(poolImportRunning(id))throw Error(ui('Finish importing media before continuing.'));
      await request(base+'/'+saved.file+'/remove-original',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({projectId:id})});
      await onChanged(id,true);
      return 'Original removed. Restore from the verified ZIP below.';
    });
  },[target]);
  const restore=(item:Archive)=>run('Restoring archived project…',async()=>{
    const result=await request(base+'/'+item.file+'/restore',{method:'POST'});
    await onChanged(result.project.id,false);
    return ui('Restored “{0}” into Workspace.',result.project.name);
  });
  const visible=items.filter(i=>i.name.toLowerCase().includes(term)).sort((a,b)=>{
    const name=a.name.localeCompare(b.name,undefined,{numeric:true});
    return sort==='name'?name:sort==='reverse'?-name:sort==='oldest'?a.createdAt.localeCompare(b.createdAt):b.createdAt.localeCompare(a.createdAt);
  });
  return <section className="rounded-xl border border-neutral-800 bg-neutral-900/50 p-4" aria-label={ui('Project archives')}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <button type="button" onClick={()=>setExpanded(v=>!v)} aria-expanded={expanded} className="flex items-center gap-2 text-left font-medium text-neutral-200 hover:text-white">
        {expanded?<ChevronDown size={15} className="text-neutral-400"/>:<ChevronRight size={15} className="text-neutral-400"/>}
        <ArchiveIcon size={15} className="text-neutral-400"/>
        <span>{ui('Local Archives · Cold Storage (')}{visible.length} / {items.length})</span>
      </button>
    </div>
    {expanded&&<p className="mt-1 text-xs text-neutral-400">{ui('Stored locally in')} <code>data/archives</code></p>}
    {status&&<p role="status" className="mt-2 text-sm text-violet-200">{ui(status)}</p>}
    {error&&<p role="alert" className="mt-2 text-sm text-red-300">{ui(error)}</p>}
    {expanded&&<div className={"mt-3 max-h-56 overflow-auto "+(grid?"grid gap-3 lg:grid-cols-2":"")}>
      {!visible.length&&<p className="py-2 text-xs text-neutral-500">{ui('No local archives stored yet. Use')} <strong>{ui('••• → Archive to cold storage…')}</strong> {ui('on any project to retire it here.')}</p>}
      {visible.map(item=><div key={item.file} className={"flex flex-wrap items-center gap-2 border-neutral-800 py-2 "+(grid?"rounded-lg border p-3":"border-t")}>
        <span className={"mr-auto break-words text-sm "+(grid?"w-full":"")}>{item.beforeUpdate&&<span className="mr-2 text-amber-200">{ui('Before update')}</span>}{item.name} · {item.files} {ui('files ·')} {uiDate(item.createdAt)} · {(item.bytes/1048576).toFixed(1)} MB</span>
        <button disabled={busy} className={button} onClick={()=>void restore(item)}>{ui('Restore')}</button>
        <a href={base+'/'+item.file+'/download'} download className={button}>{ui('Download ZIP')}</a>
        <button disabled={busy} className={button} onClick={()=>void run('Locating archive…',async()=>{await request(base+'/'+item.file+'/reveal',{method:'POST'});return '';})}>{/Win/.test(navigator.platform)?ui('Show in Explorer'):ui('Reveal in Finder')}</button>
      </div>)}
    </div>}
  </section>;
}
