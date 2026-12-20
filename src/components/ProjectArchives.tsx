import React, {useEffect, useRef, useState} from 'react';
import {workspaceDialog} from '../ui/workspaceDialog';

type Project = {id:string;name:string};
type Archive = {file:string;name:string;createdAt:string;files:number;bytes:number};
const button='rounded-lg border border-neutral-700 px-3 py-2 text-sm hover:bg-neutral-800 disabled:opacity-50';
const base='/api/project-archives';
async function request(url:string,options?:RequestInit){
  const response=await fetch(url,options);
  const data=await response.json();
  if(!response.ok)throw Error(data.error||'Project archive failed');
  return data;
}
export function ProjectArchives({target,clearTarget,onChanged}:{
  target:Project|null;clearTarget:()=>void;onChanged:(id:string,removed:boolean)=>Promise<void>;
}){
  const [items,setItems]=useState<Archive[]>([]);
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState('');
  const [error,setError]=useState('');
  const file=useRef<HTMLInputElement>(null);
  const active=useRef(false);
  const load=async()=>setItems((await request(base)).items);
  useEffect(()=>{void load().catch(e=>setError(e.message));},[]);
  async function run(message:string,work:()=>Promise<string>){
    if(active.current)return;
    active.current=true;setBusy(true);setError('');setStatus(message);
    try{setStatus(await work());await load();}
    catch(e:any){setError(e.message);setStatus('');}
    finally{active.current=false;setBusy(false);}
  }
  useEffect(()=>{
    if(!target)return;
    clearTarget();
    if(active.current){setError('Wait for the current archive operation to finish.');return;}
    void run('Creating and checking ZIP…',async()=>{
      const {id,name}=target;
      const draft=()=>[localStorage,sessionStorage].some(store=>store.getItem('mediakie-studio-draft:'+id));
      if(draft())throw Error('Save your Video Editor or Shooting draft before archiving.');
      const saved:Archive=await request('/api/projects/'+encodeURIComponent(id)+'/archive',{method:'POST'});
      await load();
      if(!await workspaceDialog('Archive verified', 'Saved “'+name+'” with '+saved.files+' files in Project archives. Remove it from your workspace? Shared Library masters remain.'+(id==='default'?' A fresh Default Project will replace it.':''),'Remove original',undefined,'Keep original'))
        return 'Archive verified. Original kept.';
      if(draft())throw Error('A new draft exists. Original kept.');
      await request(base+'/'+saved.file+'/remove-original',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({projectId:id})});
      await onChanged(id,true);
      return 'Original removed. Restore from the verified ZIP below.';
    });
  },[target]);
  const restore=(item:File|Archive)=>run('Checking and importing project…',async()=>{
    const result=item instanceof File
      ?await request(base+'/import',{method:'POST',headers:{'Content-Type':'application/zip'},body:item})
      :await request(base+'/'+item.file+'/restore',{method:'POST'});
    await onChanged(result.project.id,false);
    return 'Imported “'+result.project.name+'” as a separate project.';
  });
  return <section className="mb-5 rounded-xl border border-neutral-800 bg-neutral-900/60 p-4" aria-label="Project archives">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-medium">Project archives ({items.length})</h2>
      <input hidden ref={file} type="file" accept=".zip" onChange={e=>{const zip=e.target.files?.[0];e.target.value='';if(zip)void restore(zip);}}/>
      <button type="button" className={button} disabled={busy} onClick={()=>file.current?.click()}>Import project ZIP…</button>
    </div>
    <p className="text-xs text-neutral-400">Stored locally in data/archives. Download a ZIP to keep a separate backup. Restore creates a new project.</p>
    {status&&<p role="status" className="mt-2 text-sm text-violet-200">{status}</p>}
    {error&&<p role="alert" className="mt-2 text-sm text-red-300">{error}</p>}
    <div className="mt-2 max-h-56 overflow-auto">{items.map(item=><div key={item.file} className="flex flex-wrap items-center gap-2 border-t border-neutral-800 py-2">
      <span className="mr-auto text-sm">{item.name} · {new Date(item.createdAt).toLocaleString()} · {(item.bytes/1048576).toFixed(1)} MB</span>
      <button disabled={busy} className={button} onClick={()=>void restore(item)}>Restore</button>
      <a href={base+'/'+item.file+'/download'} download className={button}>Download ZIP</a>
      <button disabled={busy} className={button} onClick={()=>void run('Locating archive…',async()=>{await request(base+'/'+item.file+'/reveal',{method:'POST'});return '';})}>{/Win/.test(navigator.platform)?'Show in Explorer':'Reveal in Finder'}</button>
    </div>)}</div>
  </section>;
}
