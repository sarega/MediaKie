import {poolImportRunning} from '../lib/mediaPoolQueue';
import {useAgentTools} from './agent/agentBridge';
import {ui,uiDate} from '../i18n';
import React,{useEffect,useRef,useState} from 'react';
import {LayoutGrid,List,Search,Folder,FolderSync,MoreHorizontal,Upload,Download,ShieldCheck,AlertTriangle,Archive as ArchiveIcon} from 'lucide-react';
import type {archiveEditCounts} from '../models/productionSession';
import type {Project} from '../types';
import {ProjectAssetManager} from './ProjectAssetManager';
import {ProjectArchives} from './ProjectArchives';

type Stats={id:string;assets:number;generations:number;sessions:number;external:number;error?:boolean};
type InspectResult={
  name:string;originProjectId:string;exportedAt:string|null;hasChecksum:boolean;
  packageKind:'portable'|'legacy-backup';files:number;assets:number;generations:number;sessions:number;
  editing?:ReturnType<typeof archiveEditCounts>;
  pool?:{bins:number;collections:number;protected:number;prompts:number;cameraTakes:number};
  shooting?:{tracks:number;referenceBundles?:number;bundles:number;drafts:number;takes:number;versions:number;prompts:number;
    hybrid?:{shots:number;designs:number;looks:number;cues:number}};
  warnings:string[];missingMedia:string[];
  existingMatch:{id:string;name:string;updatedAt:string;matchBy:'origin'|'name';reviewVersion?:string|null}|null;
};
function archiveSummary({shooting,editing,pool}:Pick<InspectResult,'shooting'|'editing'|'pool'>){
  const labels=(rows:[number,string,string?][])=>rows.filter(([n])=>n>0)
    .map(([n,name,plural])=>n+' '+(n===1?name:plural??name+'s')).join(' · ');
  const hybrid=shooting?.hybrid;
  const history=shooting?[labels([
    [shooting.tracks,'scene track'],[shooting.referenceBundles??0,'Reference Bundle'],
    [shooting.bundles,'Shot Bundle'],[shooting.drafts,'Shooting draft'],
    [shooting.takes,'generated take setup'],[shooting.versions,'Shooting version'],[shooting.prompts,'extracted prompt'],
  ]),hybrid&&ui('Hybrid · {0} shot editions · {1} designs · {2} moodboards · {3} cues',
    hybrid.shots,hybrid.designs,hybrid.looks,hybrid.cues)].filter(Boolean).join(' · '):'';
  const decisions=editing?labels([
    [editing.currentSources,'Take source in current timeline','Take sources in current timeline'],
    [editing.takeSources>editing.currentSources?editing.takeSources:0,'Take source across timelines','Take sources across timelines'],
    [editing.comps,'Comp'],[editing.takeDrafts,'Take draft'],[editing.bundlePrompts,'Bundle prompt'],[editing.bundleVersions,'Bundle version'],
  ]):'';
  const media=pool?ui('Media Pool · {0} bins · {1} collections · {2} protected · {3} with prompts · {4} camera takes',
    pool.bins,pool.collections,pool.protected,pool.prompts,pool.cameraTakes):'';
  return [media,history,decisions].filter(Boolean);
}
type Props={
  projects:Project[];current:string;create:()=>void;open:(id:string)=>void;
  rename:(p:Project)=>void;backup:(p:Project)=>void;clear:(p:Project)=>void;
  changed:(id:string,removed:boolean)=>Promise<void>;consolidated:(id:string)=>Promise<void>;
};
const button='inline-flex items-center gap-1.5 rounded-lg border border-neutral-700 px-3 py-2 text-xs font-medium hover:bg-neutral-800 disabled:opacity-50';
export function ProjectManager(p:Props){
  const [query,setQuery]=useState('');
  const [sort,setSort]=useState('recent');
  const [grid,setGrid]=useState(()=>localStorage.getItem('kai-project-view')==='grid');
  const [manageId,setManageId]=useState<string|null>(null);
  const [overviewRevision,setOverviewRevision]=useState(0);
  const [stats,setStats]=useState<Record<string,Stats>>({});
  const [error,setError]=useState('');
  const [target,setTarget]=useState<Project|null>(null);
  const [busy,setBusy]=useState('');
  const [notice,setNotice]=useState('');
  const [archiveRefresh,refreshArchives]=useState(0);
  const [more,setMore]=useState('');
  const [pendingImport,setPendingImport]=useState<{file:File;info:InspectResult;mode:'new'|'replace'}|null>(null);
  const importInputRef=useRef<HTMLInputElement>(null);
  useEffect(()=>{
    const controller=new AbortController();
    fetch('/api/project-overview',{signal:controller.signal}).then(r=>r.json()).then(data=>{
      if(controller.signal.aborted)return;
      setStats(Object.fromEntries(data.items.map((s:Stats)=>[s.id,s])));setError('');
    }).catch(()=>{if(!controller.signal.aborted)setError(ui('Unable to read project details.'));});
    return()=>controller.abort();
  },[p.projects,overviewRevision]);
  async function consolidate(project:Project){
    if(busy)return;
    setBusy(project.id);setError('');setNotice(ui('Checking linked media in') + ' '+project.name+'…');
    try{
      if([localStorage,sessionStorage].some(store=>store.getItem('mediakie-studio-draft:'+project.id)))
        throw Error('Save the editor draft first, then consolidate again.');
      const response=await fetch('/api/projects/'+encodeURIComponent(project.id)+'/consolidate',{method:'POST'});
      const result=await response.json();
      if(!response.ok)throw Error(result.error||'Unable to consolidate project.');
      if(result.copied)await p.consolidated(project.id);
      setNotice(project.name+' · '+(result.copied?ui('Copied and verified') + ' '+result.copied+(result.copied===1?' ' + ui('linked file.'):' ' + ui('linked files.')):ui('No links to other projects or Shared Library.')));
    }catch(e:any){setNotice('');setError(e.message);}
    finally{setBusy('');}
  }
  async function exportPackage(project:Project){
    if(busy)return;
    setBusy('export:'+project.id);setError('');setNotice(ui('Packaging “{0}” (consolidating media & verifying checksums)…', project.name));
    try{
      if([localStorage,sessionStorage].some(store=>store.getItem('mediakie-studio-draft:'+project.id)))
        throw Error('Save your Video Editor or Shooting draft before exporting the project package.');
      if(poolImportRunning(project.id))throw Error(ui('Finish importing media before continuing.'));
      const url='/api/projects/'+encodeURIComponent(project.id)+'/export';
      const response=await fetch(url+'?prepare=1');
      if(!response.ok){
        const payload=await response.json().catch(()=>({}));
        throw Error(payload.error||'Unable to export project package.');
      }
      const {ticket,filename,bytes}=await response.json();
      const a=document.createElement('a');
      a.href=url+'/'+encodeURIComponent(ticket);
      a.download=filename;document.body.appendChild(a);a.click();a.remove();
      setNotice(ui('Verified “{0}” ({1} MB). Download started.',filename,(bytes/1048576).toFixed(1)));
    }catch(e:any){setNotice('');setError(e.message);}
    finally{setBusy('');}
  }
  async function commitImport(file:File,info:InspectResult,mode:'new'|'replace',targetProjectId?:string,allowMissing=false){
    setBusy('import');setError('');setNotice(mode==='replace'?ui('Updating existing project from package…'):ui('Importing project package…'));
    try{
      if(mode==='replace'&&targetProjectId&&[localStorage,sessionStorage].some(store=>store.getItem('mediakie-studio-draft:'+targetProjectId)))
        throw Error('Save or close the unsaved draft in the target project before updating it.');
      const params=new URLSearchParams({mode});
      if(mode==='replace'&&targetProjectId){
        if(poolImportRunning(targetProjectId))throw Error(ui('Finish importing media before continuing.'));
        if(!info.existingMatch?.reviewVersion)throw Error(ui('The target changed after review. Inspect the package again.'));
        params.set('targetProjectId',targetProjectId);
        params.set('reviewVersion',info.existingMatch.reviewVersion);
      }
      if(allowMissing)params.set('allowMissing','1');
      const response=await fetch('/api/project-archives/import?'+params.toString(),{
        method:'POST',headers:{'Content-Type':'application/zip'},body:file,
      });
      const result=await response.json();
      if(!response.ok)throw Error(result.error||'Unable to import project package.');
      setPendingImport(null);
      if(result.backup)refreshArchives(n=>n+1);
      await p.changed(result.project.id,false);
      const extra=result.missingMedia?.length?` (${result.missingMedia.length} external file(s) missing from legacy backup)`:'';
      const summary=[...archiveSummary(info),result.backup&&ui('The previous version is in Local Archives.')].filter(Boolean).join(' · ');
      setNotice((result.replaced
        ?ui('Updated existing project “{0}” from package.{1}', result.project.name, extra)
        :ui('Imported “{0}” into Workspace.{1}', result.project.name, extra))+(summary?' '+summary:''));
    }catch(e:any){setNotice('');setError(e.message);}
    finally{setBusy('');}
  }
  async function handleSelectImportFile(file:File){
    if(busy)return;
    setBusy('inspect');setError('');setNotice(ui('Inspecting project package…'));
    try{
      const response=await fetch('/api/project-archives/inspect',{
        method:'POST',headers:{'Content-Type':'application/zip'},body:file,
      });
      const info:InspectResult=await response.json();
      if(!response.ok)throw Error((info as any).error||'This ZIP is not a valid Kai Media Studio project package.');
      if(info.existingMatch||info.warnings.length>0){
        setPendingImport({file,info,mode:'new'});
        setNotice('');
        setBusy('');
        return;
      }
      await commitImport(file,info,'new',undefined,false);
    }catch(e:any){setNotice('');setError(e.message);setBusy('');}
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
  useAgentTools({
    blocked:!!busy,revision:[p.projects,query],
    label:ui('{0} projects',visible.length),
    actions:{searchProjects:value=>setQuery(String(value)),...(query&&{clearSearch:()=>setQuery('')})},
  });
  return <section className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="collection-heading">{ui('Projects')}</h1>
      <div className="flex flex-wrap items-center gap-2">
        <input hidden ref={importInputRef} type="file" accept=".zip,.kaiproject.zip,application/zip" onChange={e=>{const zip=e.target.files?.[0];e.target.value='';if(zip)void handleSelectImportFile(zip);}}/>
        <button type="button" className={button+' border-violet-500/50 bg-violet-500/10 text-violet-200 hover:bg-violet-500/20'} disabled={!!busy} data-tip={ui('Import Project')+' · .kaiproject.zip'} onClick={()=>importInputRef.current?.click()}>
          <Upload size={14}/>{busy==='inspect'||busy==='import'?ui('Importing…'):ui('Import Project…')}
        </button>
        <button type="button" className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-medium text-white hover:bg-violet-500" onClick={p.create}>{ui('+ New project')}</button>
      </div>
    </div>

    {pendingImport&&<div className="rounded-xl border border-violet-500/50 bg-violet-500/10 p-4 space-y-3" role="region" aria-label={ui('Import project package options')}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
            {pendingImport.info.hasChecksum?<ShieldCheck size={16} className="text-emerald-400"/>:<AlertTriangle size={16} className="text-amber-400"/>}
            <span>{ui('Import “')}{pendingImport.info.name}”</span>
            <span className="rounded-full border border-neutral-700 bg-neutral-900/80 px-2 py-0.5 text-[11px] font-normal text-neutral-300">
              {pendingImport.info.hasChecksum?ui('Verified Portable Package'):ui('Legacy Backup ZIP')}
            </span>
          </h3>
          <p className="mt-1 text-xs text-neutral-300">
            {pendingImport.info.files} {ui('files ·')} {pendingImport.info.assets} {ui('assets ·')} {pendingImport.info.generations} {ui('generations ·')} {pendingImport.info.sessions} {ui('timeline session(s)')}
            {pendingImport.info.exportedAt?' ' + ui('· Exported {0}', uiDate(pendingImport.info.exportedAt)):''}
          </p>
          {archiveSummary(pendingImport.info).map(line=>
            <p className="mt-1 text-xs text-teal-200" key={line}>{line}</p>)}
        </div>
      </div>
      {pendingImport.info.warnings.length>0&&<ul className="space-y-1 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-200">
        {pendingImport.info.warnings.map((w,idx)=><li key={idx}>• {w}</li>)}
      </ul>}
      {pendingImport.info.existingMatch&&<div className="space-y-2">
        <p className="text-xs text-neutral-200">
          {ui('This computer already has a matching project:')} <strong>“{pendingImport.info.existingMatch.name}”</strong>
          {pendingImport.info.existingMatch.matchBy==='origin'?' ' + ui('(same project origin)'):' ' + ui('(same name)')}{ui('. Choose how to import:')}
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" aria-pressed={pendingImport.mode==='new'} onClick={()=>setPendingImport({...pendingImport,mode:'new'})}
            className={`rounded-lg border px-3 py-2 text-xs font-medium disabled:opacity-40 ${pendingImport.mode==='new'?'border-violet-400 bg-violet-600 text-white':'border-neutral-700 bg-neutral-900 text-neutral-300 hover:bg-neutral-800'}`}>
            {ui('Import as New Project (keep existing)')}
          </button>
          <button type="button" disabled={!!pendingImport.info.missingMedia.length||!pendingImport.info.existingMatch.reviewVersion} aria-pressed={pendingImport.mode==='replace'} onClick={()=>setPendingImport({...pendingImport,mode:'replace'})}
            className={`rounded-lg border px-3 py-2 text-xs font-medium disabled:opacity-40 ${pendingImport.mode==='replace'?'border-amber-400 bg-amber-600 text-white':'border-neutral-700 bg-neutral-900 text-neutral-300 hover:bg-neutral-800'}`}>
            {ui('Update Existing “')}{pendingImport.info.existingMatch.name}”
          </button>
        </div>
        {(pendingImport.info.missingMedia.length>0||!pendingImport.info.existingMatch.reviewVersion)?
          <p className="text-xs text-amber-200">{ui('Some media or project information is unavailable. Import as a new project to keep the original.')}</p>:
          pendingImport.mode==='replace'&&<p className="text-xs text-amber-200">{ui('A verified copy of the current project will be saved in Local Archives before the update. Linked folders will be copied into that archive.')}</p>}
      </div>}
      <div className="flex flex-wrap justify-end gap-2 pt-1">
        <button type="button" className={button} disabled={!!busy} onClick={()=>setPendingImport(null)}>{ui('Cancel')}</button>
        <button type="button" className="rounded-lg bg-violet-600 px-4 py-2 text-xs font-medium text-white hover:bg-violet-500 disabled:opacity-50" disabled={!!busy}
          onClick={()=>void commitImport(pendingImport.file,pendingImport.info,pendingImport.mode,pendingImport.info.existingMatch?.id,pendingImport.info.missingMedia.length>0)}>
          {pendingImport.mode==='replace'?ui('Confirm Update'):ui('Confirm Import')}
        </button>
      </div>
    </div>}

    <div className="flex flex-wrap items-center gap-2">
      <label className="flex min-w-44 flex-1 items-center gap-2 rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2">
        <Search size={16} className="text-neutral-400"/><input type="search" aria-label={ui('Search projects and archives')} placeholder={ui('Search projects and archives…')} value={query} onChange={e=>setQuery(e.target.value)} className="min-w-0 flex-1 bg-transparent text-sm"/>
      </label>
      <select aria-label={ui('Sort projects and archives')} className={button+' bg-neutral-900'} value={sort} onChange={e=>setSort(e.target.value)}>
        <option value="recent">{ui('Recently updated')}</option><option value="created">{ui('Newest created')}</option><option value="oldest">{ui('Oldest updated')}</option><option value="name">{ui('Name A–Z')}</option><option value="reverse">{ui('Name Z–A')}</option>
      </select>
      {['List','Grid'].map((v,i)=><button key={v} data-tip="" aria-label={ui(v)} aria-pressed={grid===!!i} onClick={()=>{setGrid(!!i);localStorage.setItem('kai-project-view',v.toLowerCase());}} className={button+(grid===!!i?' bg-violet-500/20 text-violet-200 border-violet-400':'')}>{i?<LayoutGrid size={15}/>:<List size={15}/>}<span className="sr-only">{ui(v)}</span></button>)}
    </div>

    <h3 className="text-sm font-medium">{ui('Workspace ·')} {visible.length} / {p.projects.length}</h3>
    {notice&&<p role="status" className="text-sm text-violet-200">{ui(notice)}</p>}
    {error&&<p role="alert" className="text-sm text-red-300">{ui(error)}</p>}
    {!visible.length&&<p className="py-6 text-center text-neutral-400">{ui('No matching projects')}</p>}
    <div className={grid?'grid gap-3 sm:grid-cols-2 2xl:grid-cols-3':'space-y-2'}>
      {visible.map(item=>{
        const info=stats[item.id],current=item.id===p.current;
        return <article key={item.id} className={'rounded-xl border p-4 '+(current?'border-violet-500/60 bg-violet-500/5':'border-neutral-800 bg-neutral-900/60')}>
          <div className={grid?'space-y-4':'flex flex-wrap items-center gap-4'}>
            <div className="min-w-0 flex-1 basis-48">
              <h4 className="flex items-center gap-2 font-medium"><Folder size={16} className="shrink-0 text-violet-300"/><span className="truncate" title={item.name}>{item.name}</span>{current&&<span className="shrink-0 text-xs text-violet-300">{ui('Open now')}</span>}</h4>
              <p className="mt-1 text-xs text-neutral-400" title={ui('Created') + ' '+uiDate(item.createdAt)}>{ui('Updated')} {uiDate(item.updatedAt)}</p>
            </div>
            <div className="text-xs leading-5 text-neutral-300 flex-1 basis-56">{info&&!info.error?<><p>{info.assets} {ui('assets ·')} {info.generations} {ui('generations ·')} {info.sessions} {ui('sessions')}</p>
              <span className={info.external?'text-amber-300':'text-emerald-400'}>{info.external?info.external+(info.external===1?' ' + ui('linked file'):' ' + ui('linked files')):ui('Self-contained (no external links)')}</span></>:ui('Details unavailable')}</div>
            <div className="flex flex-wrap items-center gap-2">
              <button className={button+' text-violet-200'} onClick={()=>p.open(item.id)}>{ui('Open')}</button>
              <button type="button" className={button} data-tip={ui('Manage assets')} data-testid="project-manage-assets" data-project-id={item.id}
                disabled={!!busy} onClick={()=>setManageId(item.id)}>
                <FolderSync size={16}/><span className="sr-only">{ui('Manage assets')}</span>
              </button>
              <button className={button} disabled={!!busy} data-tip={ui('Export a self-contained .kaiproject.zip to move to another computer')} onClick={()=>void exportPackage(item)}>
                <Download size={16}/>{busy==='export:'+item.id?ui('Packaging…'):<span className="sr-only">{ui('Export Package')}</span>}
              </button>
              <button className={button} disabled={!!busy} data-tip={ui('Export Package automatically bundles linked media into a single portable file. Consolidate copies linked media directly into this project.')} onClick={()=>void consolidate(item)}>{busy===item.id?ui('Checking…'):ui('Consolidate')}</button>
              <button data-tip="" aria-label={ui('More actions for') + ' '+item.name} aria-expanded={more===item.id} className={button} onClick={()=>setMore(more===item.id?'':item.id)}><MoreHorizontal size={16}/></button>
            </div>
          </div>
          {more===item.id&&<div className="mt-3 flex flex-wrap justify-end gap-2 border-t border-neutral-800 pt-3">
            <button className={button} onClick={()=>p.rename(item)}>{ui('Rename')}</button>
            <button className={button} disabled={!!busy} title={ui('Compress into data/archives and optionally remove from active workspace')} onClick={()=>{setMore('');setTarget(item);}}>
              <ArchiveIcon size={13}/>{ui('Archive to cold storage…')}
            </button>
            <button className={button+' text-red-300'} disabled={!!busy} onClick={()=>p.clear(item)}>{ui('Clear generations')}</button>
          </div>}
        </article>;
      })}
    </div>

    {manageId&&<ProjectAssetManager projectId={manageId} currentProjectId={p.current}
      onChanged={()=>setOverviewRevision(n=>n+1)} onClose={()=>setManageId(null)}/>}
    <ProjectArchives refresh={archiveRefresh} target={target} clearTarget={()=>setTarget(null)} onChanged={p.changed} term={term} sort={sort} grid={grid}/>
  </section>;
}
