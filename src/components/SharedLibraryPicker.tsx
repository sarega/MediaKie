import React,{useEffect,useState,useRef} from 'react';
import {ASSET_ROLES,type ProductionLibrary,type SharedLibrary,type SharedAsset} from '../models/assets';
import {MediaThumbnail} from './MediaThumbnail';
import {SelectionToggle} from '../ui/ToggleSwitch';

export function SharedLibraryPicker({projectId,onAttached,onClose,inline=false}:{projectId:string;onAttached?:(data:ProductionLibrary)=>void;onClose?:()=>void;inline?:boolean}) {
  const [data,setData]=useState<SharedLibrary>();
  const [query,setQuery]=useState('');
  const [kind,setKind]=useState('all');
  const [role,setRole]=useState('all');
  const [origin,setOrigin]=useState('all');
  const [selected,setSelected]=useState<string[]>([]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [status,setStatus]=useState('');
  const dialog=useRef<HTMLDialogElement>(null);
  const files=useRef<HTMLInputElement>(null);
  const [detail,setDetail]=useState<SharedAsset|null>(null);
  const [name,setName]=useState('');
  const [editRole,setEditRole]=useState<SharedAsset['role']>('other');
  const [tags,setTags]=useState('');
  const open=(asset:SharedAsset)=>{setDetail(asset);setName(asset.name);setEditRole(asset.role);setTags(asset.tags.join(', '));};
  const request=async(url:string,options?:RequestInit)=>{
    const res=await fetch(url,options);const json=await res.json();
    if(!res.ok)throw new Error(json.error||'Shared Library request failed');return json;
  };
  const load=async()=>{setBusy(true);setError('');try{setData(await request('/api/shared-library'));}catch(error:any){setError(error.message);}finally{setBusy(false);}};
  useEffect(()=>{if(!inline)dialog.current?.showModal();void load();},[]);
  const attach=async(ids:string[])=>{
    if(!ids.length)return;
    setBusy(true);setError('');setStatus('');
    try{
      const next=await request('/api/projects/'+encodeURIComponent(projectId)+'/assets/attach-shared',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({assetIds:ids})});
      setSelected([]);setStatus(ids.length+' asset(s) available in this project.');
      onAttached?.(next);
    }catch(error:any){setError(error.message);}finally{setBusy(false);}
  };
  const importFiles=async(input:FileList|null)=>{
    if(!input||busy)return;
    setBusy(true);setError('');setStatus('');
    try{
      const base='/api/projects/'+encodeURIComponent(projectId);
      let current=await request(base+'/production');
      for(const file of Array.from(input)){
        if(!file.size||file.size>250*1024*1024)throw new Error(file.name+': file must be between 1 byte and 250 MB');
        const formats:Record<string,string>={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif',mp4:'video/mp4',mov:'video/quicktime',webm:'video/webm',mp3:'audio/mpeg',wav:'audio/wav',ogg:'audio/ogg',flac:'audio/flac',m4a:'audio/mp4'};
        const mime=formats[file.name.split('.').pop()?.toLowerCase()||'']||file.type;
        current=await request(base+'/assets/import',{method:'POST',headers:{'Content-Type':mime,'X-File-Name':encodeURIComponent(file.name),'X-Library-Revision':String(current.revision)},body:file});
        onAttached?.(current);
      }
      setData(await request('/api/shared-library'));setStatus('Imported media into project and Shared Library');
    }catch(error:any){setError(error.message);}finally{setBusy(false);if(files.current)files.current.value='';}
  };
  const saveDetail=async()=>{
    if(!detail||busy)return;
    setBusy(true);setError('');
    try{
      const next:SharedAsset=await request('/api/shared-library/'+detail.id,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,role:editRole,tags:tags.split(',').map(t=>t.trim()).filter(Boolean)})});
      setData(current=>current?{...current,assets:current.assets.map(a=>a.id===next.id?{...next,originProjectName:a.originProjectName}:a)}:current);
      setDetail(null);setStatus('Shared asset details saved');
    }catch(error:any){setError(error.message);}finally{setBusy(false);}
  };
  const projects=[...new Map((data?.assets||[]).map(a=>[a.originProjectId,a.originProjectName]))];
  const matches=(data?.assets||[]).filter(a=>(kind==='all'||a.kind===kind)&&(role==='all'||a.role===role)&&(origin==='all'||a.originProjectId===origin)&&[a.name,a.role,a.originProjectName,...a.tags].join(' ').toLowerCase().includes(query.toLowerCase()));
  const button='rounded-lg border border-neutral-700 px-3 py-2 text-sm hover:bg-neutral-800 disabled:opacity-40';
  const content=<div className="space-y-3" onDragOver={e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault();}} onDrop={e=>{if(e.dataTransfer.files.length){e.preventDefault();void importFiles(e.dataTransfer.files);}}}>
    <header className="flex items-center gap-2"><h2 className="mr-auto text-lg font-semibold">Shared Asset Library</h2><input ref={files} type="file" multiple accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/quicktime,video/webm,audio/mpeg,audio/wav,audio/ogg,audio/flac,audio/mp4" className="hidden" onChange={e=>void importFiles(e.target.files)}/><button disabled={busy} className={button} onClick={()=>files.current?.click()}>Import from Finder</button><button disabled={busy} className={button} onClick={()=>void load()}>Refresh</button>{onClose&&<button className={button} disabled={busy} onClick={onClose}>Close</button>}</header>
    <p className="text-xs text-neutral-400">Browse every project. Add assets to this project's working bin without modifying the original media. Drop files from Finder here to import.</p>
    <div className="flex flex-wrap gap-2">
      <input className="min-w-40 flex-1 rounded bg-neutral-900 p-2 text-sm" aria-label="Search shared assets" placeholder="Search name, role, tag or project…" value={query} onChange={e=>setQuery(e.target.value)}/>
      <select aria-label="Filter source project" className="rounded bg-neutral-900 p-2 text-sm" value={origin} onChange={e=>setOrigin(e.target.value)}><option value="all">All projects</option>{projects.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select>
      <select aria-label="Filter shared media type" className="rounded bg-neutral-900 p-2 text-sm" value={kind} onChange={e=>setKind(e.target.value)}>{['all','image','video','audio','archive'].map(v=><option key={v} value={v}>{v==='all'?'All media':v}</option>)}</select>
      <select aria-label="Filter shared asset role" className="rounded bg-neutral-900 p-2 text-sm" value={role} onChange={e=>setRole(e.target.value)}><option value="all">All roles</option>{ASSET_ROLES.map(v=><option key={v}>{v}</option>)}</select>
    </div>
    <div className="flex flex-wrap items-center gap-2"><span className="mr-auto text-xs text-neutral-400">{matches.length} assets · {selected.length} selected</span><button className={button} disabled={busy} onClick={()=>setSelected(matches.filter(a=>a.available).slice(0,500).map(a=>a.id))}>Select visible</button><button className={button} disabled={busy||!selected.length} onClick={()=>setSelected([])}>Clear</button><button className={button+' bg-violet-600'} disabled={busy||!selected.length||selected.length>500} onClick={()=>void attach(selected)}>Add to project ({selected.length})</button></div>
    {data?.warnings?.length? <p role="alert" className="text-sm text-amber-300">{data.warnings.join(' · ')}</p>:null}
    {error&&<p role="alert" className="text-sm text-red-300">{error}</p>}
    {status&&<p role="status" className="text-sm text-emerald-300">{status}</p>}
    {detail&&<div className="rounded-lg border border-neutral-700 p-3 space-y-2">
      <div className="flex gap-2 items-center"><strong className="mr-auto">Asset details · {detail.originProjectName}</strong><button className={button} disabled={busy} onClick={()=>setDetail(null)}>Close details</button></div>
      {detail.kind==='image'?<img src={detail.url} alt={detail.name} className="mx-auto max-h-56 object-contain"/>:detail.kind==='video'?<video src={detail.url} controls className="mx-auto max-h-56"/>:detail.kind==='audio'?<audio src={detail.url} controls/>:null}
      <label className="block text-xs">Name<input className="block w-full rounded bg-neutral-900 p-2" value={name} onChange={e=>setName(e.target.value)}/></label>
      <label className="block text-xs">Asset role<select className="block w-full rounded bg-neutral-900 p-2" value={editRole} onChange={e=>setEditRole(e.target.value as SharedAsset['role'])}>{ASSET_ROLES.map(v=><option key={v}>{v}</option>)}</select></label>
      <label className="block text-xs">Tags<input className="block w-full rounded bg-neutral-900 p-2" value={tags} onChange={e=>setTags(e.target.value)}/></label>
      <button className={button+' bg-violet-600'} disabled={busy||!name.trim()} onClick={()=>void saveDetail()}>Save shared details</button>
    </div>}
    {!data?<p className="text-sm text-neutral-400">{busy?'Indexing asset library…':'No library data'}</p>:!matches.length?<p className="text-neutral-400">No matching assets.</p>:
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">{matches.map(a=><article key={a.id} className={'relative rounded-lg border overflow-hidden '+(selected.includes(a.id)?'border-violet-400':'border-neutral-800')}>
        <SelectionToggle className="absolute left-2 top-2 z-10" label={'Select '+a.name} checked={selected.includes(a.id)} disabled={busy||!a.available} onChange={next=>setSelected(s=>next?[...s,a.id]:s.filter(id=>id!==a.id))}/>
        <button className="block w-full" aria-label={'Preview '+a.name} onClick={()=>open(a)}><MediaThumbnail url={a.url} type={a.kind} alt={a.name} className="aspect-video w-full"/></button>
        <div className="space-y-1 p-2 text-xs"><p className="truncate text-sm font-medium" title={a.name}>{a.name}</p><p className="truncate text-neutral-400">{a.originProjectName} · {a.role}</p><p className="truncate text-neutral-500">{a.tags.join(' · ')}</p>
        <button className="w-full rounded bg-violet-500/20 px-2 py-2 text-violet-200 disabled:opacity-40" disabled={!a.available||busy} onClick={()=>void attach([a.id])}>{a.available?'Add to project':'Source not saved locally'}</button></div>
      </article>)}</div>}
  </div>;
  if(inline)return content;
  return <dialog ref={dialog} className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-24px)] max-w-5xl overflow-auto rounded-xl border border-neutral-700 bg-neutral-950 p-4 text-neutral-100 backdrop:bg-black/80" onCancel={e=>{e.preventDefault();if(!busy)onClose?.();}} aria-label="Shared Asset Library">{content}</dialog>;
}
