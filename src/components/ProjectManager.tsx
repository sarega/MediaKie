import React,{useEffect,useState} from 'react';
import {LayoutGrid,List,Search,Folder,MoreHorizontal} from 'lucide-react';
import type {Project} from '../types';
import {ProjectArchives} from './ProjectArchives';

type Stats={id:string;assets:number;generations:number;sessions:number;external:number;error?:boolean};
type Props={
  projects:Project[];current:string;create:()=>void;open:(id:string)=>void;
  rename:(p:Project)=>void;backup:(p:Project)=>void;clear:(p:Project)=>void;
  changed:(id:string,removed:boolean)=>Promise<void>;consolidated:(id:string)=>Promise<void>;
};
const button='rounded-lg border border-neutral-700 px-3 py-2 text-xs font-medium hover:bg-neutral-800 disabled:opacity-50';
export function ProjectManager(p:Props){
  const [query,setQuery]=useState('');
  const [sort,setSort]=useState('recent');
  const [grid,setGrid]=useState(()=>localStorage.getItem('kai-project-view')==='grid');
  const [stats,setStats]=useState<Record<string,Stats>>({});
  const [error,setError]=useState('');
  const [target,setTarget]=useState<Project|null>(null);
  const [busy,setBusy]=useState('');
  const [notice,setNotice]=useState('');
  const [more,setMore]=useState('');
  useEffect(()=>{
    const controller=new AbortController();
    fetch('/api/project-overview',{signal:controller.signal}).then(r=>r.json()).then(data=>{
      setStats(Object.fromEntries(data.items.map((s:Stats)=>[s.id,s])));setError('');
    }).catch(()=>{if(!controller.signal.aborted)setError('Unable to read project details.');});
    return()=>controller.abort();
  },[p.projects]);
  async function consolidate(project:Project){
    if(busy)return;
    setBusy(project.id);setError('');setNotice('Checking linked media in '+project.name+'…');
    try{
      if([localStorage,sessionStorage].some(store=>store.getItem('mediakie-studio-draft:'+project.id)))
        throw Error('Save the editor draft first, then consolidate again.');
      const response=await fetch('/api/projects/'+encodeURIComponent(project.id)+'/consolidate',{method:'POST'});
      const result=await response.json();
      if(!response.ok)throw Error(result.error||'Unable to consolidate project.');
      if(result.copied)await p.consolidated(project.id);
      setNotice(project.name+' · '+(result.copied?'Copied and verified '+result.copied+(result.copied===1?' linked file.':' linked files.'):'No links to other projects or Shared Library.'));
    }catch(e:any){setNotice('');setError(e.message);}
    finally{setBusy('');}
  }
  const term=query.trim().toLowerCase();
  const visible=p.projects.filter(item=>item.name.toLowerCase().includes(term)).sort((a,b)=>{
    const name=a.name.localeCompare(b.name,undefined,{numeric:true});
    if(sort==='name')return name;
    if(sort==='reverse')return -name;
    if(sort==='oldest')return a.updatedAt.localeCompare(b.updatedAt);
    if(sort==='created')return b.createdAt.localeCompare(a.createdAt);
    return b.updatedAt.localeCompare(a.updatedAt);
  });
  return <section className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-lg font-semibold">Projects &amp; archives</h2>
      <button className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-medium text-white hover:bg-violet-500" onClick={p.create}>+ New project</button>
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <label className="flex min-w-44 flex-1 items-center gap-2 rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2">
        <Search size={16} className="text-neutral-400"/><input type="search" aria-label="Search projects and archives" placeholder="Search projects and archives…" value={query} onChange={e=>setQuery(e.target.value)} className="min-w-0 flex-1 bg-transparent text-sm"/>
      </label>
      <select aria-label="Sort projects and archives" className={button+' bg-neutral-900'} value={sort} onChange={e=>setSort(e.target.value)}>
        <option value="recent">Recently updated</option><option value="created">Newest created</option><option value="oldest">Oldest updated</option><option value="name">Name A–Z</option><option value="reverse">Name Z–A</option>
      </select>
      {['List','Grid'].map((v,i)=><button key={v} aria-pressed={grid===!!i} onClick={()=>{setGrid(!!i);localStorage.setItem('kai-project-view',v.toLowerCase());}} className={button+' flex items-center gap-2 '+(grid===!!i?'bg-violet-500/20 text-violet-200 border-violet-400':'')}>{i?<LayoutGrid size={15}/>:<List size={15}/>}{v}</button>)}
    </div>
    <ProjectArchives target={target} clearTarget={()=>setTarget(null)} onChanged={p.changed} term={term} sort={sort} grid={grid}/>
    <div><h3 className="font-medium">Workspace · {visible.length} / {p.projects.length}</h3>
      <p className="text-xs text-neutral-400 mt-1">Consolidate copies linked media into this project. Imported copies stay independent of the original.</p></div>
    {notice&&<p role="status" className="text-sm text-violet-200">{notice}</p>}
    {error&&<p role="alert" className="text-sm text-red-300">{error}</p>}
    {!visible.length&&<p className="py-6 text-center text-neutral-400">No matching projects</p>}
    <div className={grid?'grid gap-3 sm:grid-cols-2 2xl:grid-cols-3':'space-y-2'}>
      {visible.map(item=>{
        const info=stats[item.id],current=item.id===p.current;
        return <article key={item.id} className={'rounded-xl border p-4 '+(current?'border-violet-500/60 bg-violet-500/5':'border-neutral-800 bg-neutral-900/60')}>
          <div className={grid?'space-y-4':'flex flex-wrap items-center gap-4'}>
            <div className="min-w-0 flex-1 basis-48">
              <h4 className="flex items-center gap-2 font-medium"><Folder size={16} className="shrink-0 text-violet-300"/><span className="truncate" title={item.name}>{item.name}</span>{current&&<span className="shrink-0 text-xs text-violet-300">Open now</span>}</h4>
              <p className="mt-1 text-xs text-neutral-400" title={'Created '+new Date(item.createdAt).toLocaleString()}>Updated {new Date(item.updatedAt).toLocaleString()}</p>
            </div>
            <div className="text-xs leading-5 text-neutral-300 flex-1 basis-56">{info&&!info.error?<><p>{info.assets} assets · {info.generations} generations · {info.sessions} sessions</p>
              <span className={info.external?'text-amber-300':'text-emerald-400'}>{info.external?info.external+(info.external===1?' linked file':' linked files'):'No external library links'}</span></>:'Details unavailable'}</div>
            <div className="flex flex-wrap items-center gap-2">
              <button className={button+' text-violet-200'} onClick={()=>p.open(item.id)}>Open</button>
              <button className={button} disabled={!!busy} onClick={()=>void consolidate(item)}>{busy===item.id?'Checking…':'Consolidate'}</button>
              <button className={button} disabled={!!busy} onClick={()=>setTarget(item)}>Archive project…</button>
              <button aria-label={'More actions for '+item.name} aria-expanded={more===item.id} className={button} onClick={()=>setMore(more===item.id?'':item.id)}><MoreHorizontal size={16}/></button>
            </div>
          </div>
          {more===item.id&&<div className="mt-3 flex flex-wrap justify-end gap-2 border-t border-neutral-800 pt-3">
            <button className={button} onClick={()=>p.rename(item)}>Rename</button>
            <button className={button} onClick={()=>p.backup(item)}>Export backup</button>
            <button className={button+' text-red-300'} disabled={!!busy} onClick={()=>p.clear(item)}>Clear generations</button>
          </div>}
        </article>;
      })}
    </div>
  </section>;
}
