import React,{useEffect,useMemo,useRef,useState} from 'react';
import {RefreshCw,X} from 'lucide-react';
import {ui,uiDate} from '../../i18n';
import type {RecoveryList,RecoveryRow} from '../../models/poolRecovery';
import type {ProductionLibrary} from '../../models/assets';
import {binIndex} from '../../models/mediaBins';
import {filterPool,indexAsset} from '../../models/mediaPoolView';
import {notifyLibraryChanged,useLibraryRevision} from '../../lib/libraryEvents';
import {poolPost,poolRequest} from '../../lib/mediaPoolQueue';
import {checkPoolDrafts,purgePool} from '../../lib/poolRecovery';
import {useVisibleAssetSelection} from '../../lib/useVisibleAssetSelection';
import {workspaceDialog} from '../../ui/workspaceDialog';
import {ToggleSwitch} from '../../ui/ToggleSwitch';
import {AssetPreviewModal} from '../AssetPreviewModal';
import {poolButton as button,poolField,rootLabel} from './PoolBins';
import {PoolControls,usePoolView} from './PoolControls';
import {PoolSurface} from './PoolSurface';

export function PoolRecovery({projectId,data,close,recent=false}:{
  projectId:string;data:ProductionLibrary;close:()=>void;recent?:boolean;
}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [result,setResult]=useState<RecoveryList>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [status,setStatus]=useState('');
  const [mode,setMode]=useState(recent?'removed':'trash');
  const [project,setProject]=useState('*');
  const [query,setQuery]=useState('');
  const [reload,refresh]=useState(0);
  const [rename,setRename]=useState(false);
  const [folder,setFolder]=useState('');
  const [preview,open]=useState<RecoveryRow>();
  const storageKey='mediakie:pool-recovery';
  const [view,setView]=usePoolView(storageKey,132);
  const revision=useLibraryRevision();
  const base='/api/projects/'+encodeURIComponent(projectId);
  const tree=useMemo(()=>binIndex(data.bins),[data.bins]);
  useEffect(()=>{const el=dialog.current!;el.showModal();return ()=>el.close();},[]);
  useEffect(()=>{
    const abort=new AbortController();
    setResult(undefined);
    poolRequest(base,'recovery',{signal:abort.signal}).then(data=>{if(!abort.signal.aborted)setResult(data);})
      .catch(e=>{if(!abort.signal.aborted)setError(ui(e.message));});
    return ()=>abort.abort();
  },[base,revision,reload]);
  const rows=useMemo(()=>result?.rows.map(a=>indexAsset(a,{
    folder:a.recovery.path,projects:[a.recovery.sourceName||ui('No project')],addedAt:a.recovery.at,
    usage:a.recovery.missing?'missing':a.recovery.protectedElsewhere?'protected':'unassigned',
  }))??[],[result]);
  const {matches,groupNames}=useMemo(()=>filterPool<RecoveryRow>(rows,query,view,a=>a.recovery.mode===mode&&
    (project==='*'||a.recovery.sourceId===project)),[rows,query,view,mode,project]);
  const [selected,setSelected,ids]=useVisibleAssetSelection(matches);
  const chosen=matches.filter(a=>ids.has(a.id));
  const first=chosen[0]?.recovery;
  const original=first?.sourceExists&&chosen.every(a=>a.recovery.sourceId===first.sourceId);
  const unassigned=chosen.length>0&&chosen.every(a=>!a.recovery.sourceExists);
  const missing=chosen.some(a=>a.recovery.missing);
  const projects=new Map(result?.rows.map(a=>[a.recovery.sourceId,a.recovery.sourceName||ui('No project')]));
  const purgeAllowed=chosen.length>0&&!missing&&!chosen.some(a=>a.recovery.memberships.length);
  const describe=(a:RecoveryRow)=>[a.recovery.sourceName||ui('No project'),a.recovery.path,uiDate(a.recovery.at),
    a.recovery.missing?ui('Missing media'):a.recovery.memberships.join(', ')].filter(Boolean).join(' · ');
  const apply=async(action:'original'|'here'|'unassigned'|'forget'|'purge')=>{
    if(!result||!chosen.length||busy)return;
    const target=action==='original'?first.sourceId:projectId;
    const version=result.version;
    const revision=result.projects.find(p=>p.id===target)?.revision;
    if(revision===undefined){setError(ui('Selection has changed. Refresh the library.'));return;}
    setBusy(true);setError('');setStatus('');
    try{
      checkPoolDrafts();
      if(action==='purge'){
        const text=await purgePool(base,'trash',chosen,revision,version);
        if(!text)return;
        setStatus(text);
      }else{
        if(action==='forget'&&!await workspaceDialog(ui('Dismiss undo for {0} items?',chosen.length),
          'The media stays in All projects. The original placement will no longer be recoverable.','Dismiss'))return;
        if(action==='here'&&!await workspaceDialog('Restore here',ui('Restore {0} items to {1}?',chosen.length,tree.label(folder)||rootLabel()),'Restore'))return;
        const response=await poolPost(base,'restore',{destination:action,revision,version,receiptIds:selected,binId:folder,rename});
        setStatus(action==='forget'?ui('Dismissed.'):ui('Restored {0} · Already present {1}',response.restored,response.alreadyPresent??0));
      }
      setSelected([]);notifyLibraryChanged(target);
    }catch(e:any){setError(ui(e.message));}
    finally{setBusy(false);}
  };
  return <dialog ref={dialog} aria-label={ui('Trash and recent removals')}
    className="studio-scroll m-auto max-h-[94dvh] w-[min(96vw,1200px)] overflow-auto rounded-2xl border border-neutral-700 bg-neutral-950 p-4 text-sm text-neutral-100 backdrop:bg-black/80"
    onCancel={e=>{e.preventDefault();if(busy)return;if(preview)open(undefined);else close();}}>
    <div className="space-y-3" inert={!!preview}>
      <header className="flex flex-wrap items-center gap-2">
        {(['trash','removed'] as const).map(id=><button type="button" key={id} aria-pressed={mode===id} className={button+(mode===id?' bg-violet-600':'')}
          onClick={()=>{setMode(id);setProject('*');setSelected([]);setError('');}}>{id==='trash'?ui('Trash'):ui('Recent removals')} ({result?.rows.filter(a=>a.recovery.mode===id).length??0})</button>)}
        <button type="button" className={button+' ml-auto'} disabled={busy} aria-label={ui('Refresh')} onClick={()=>{setError('');refresh(n=>n+1);}}><RefreshCw size={15}/></button>
        <button type="button" className={button} disabled={busy} aria-label={ui('Close')} onClick={close}><X size={16}/></button>
      </header>
      <div className="flex flex-wrap gap-2">
        <input type="search" className={poolField+' flex-1'} placeholder={ui('Search media')} aria-label={ui('Search media')} value={query} onChange={e=>setQuery(e.target.value)}/>
        <select aria-label={ui('Source')} className={poolField} value={project} onChange={e=>setProject(e.target.value)}>
          <option value="*">{ui('All projects')}</option>
          {[...projects].map(([id,name])=><option key={id} value={id}>{name}</option>)}
        </select>
        <button type="button" className={button} disabled={!matches.length||busy} onClick={()=>setSelected(matches.map(a=>a.id))}>{ui('Select all ({0})',matches.length)}</button>
      </div>
      <PoolControls shared view={view} set={setView} query={query} storageKey={storageKey} scope={{mode,project}}
        restore={(q,s)=>{setQuery(q);setProject(s.project);setMode(s.mode);}}/>
      <p className="text-xs text-neutral-400">{mode==='trash'?ui('No automatic deletion. Other projects keep their copies.'):ui('Media stays in All projects. Restore returns its original placement.')}</p>
      {error&&<p className="text-red-200" role="alert">{error}</p>}
      {status&&<p className="text-emerald-200" role="status">{status}</p>}
      {!result?<p>{!error&&ui('Loading library…')}</p>:!matches.length?<p className="p-6 text-center text-neutral-500">{ui('No assets match these filters.')}</p>:
        <PoolSurface setView={setView} scope="recovery" compact busy={busy} active={!preview} items={matches} selected={ids} setSelected={setSelected}
          sortKey={JSON.stringify([mode,project,query,view])} view={view} groups={groupNames} open={open}
          location={a=>a.recovery.path} badge={describe} usage={a=>a.recovery.missing?'missing':a.recovery.protectedElsewhere?'protected':'unassigned'}/>}
      {first&&<div className="space-y-2">
        <p className="break-words text-xs">{ui('{0} selected',chosen.length)} · {describe(chosen[0])}</p>
        {chosen.some(a=>a.recovery.protectedElsewhere)&&<p className="text-xs text-amber-200">{ui('Shared media is protected while other projects or recovery records need it.')}</p>}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button type="button" className={button+' bg-violet-600'} disabled={busy||missing||!original} onClick={()=>apply('original')}>{ui('Restore original location')}</button>
          {unassigned&&<button type="button" className={button} disabled={busy||missing} onClick={()=>apply('unassigned')}>{ui('Restore to All projects')}</button>}
          <select aria-label={ui('Destination')} className={poolField} value={folder} onChange={e=>setFolder(e.target.value)}>
            <option value="">{rootLabel()}</option>{[...tree.byId.keys()].map(id=><option key={id} value={id}>{tree.label(id)}</option>)}
          </select>
          <button type="button" className={button} disabled={busy||missing} onClick={()=>apply('here')}>{ui('Restore here')}</button>
          {ui('Rename conflicts')}<ToggleSwitch label={ui('Rename conflicts')} checked={rename} onChange={setRename}/>
          {mode==='trash'?<button type="button" className={button+' text-red-200'} disabled={busy||!purgeAllowed} onClick={()=>apply('purge')}>{ui('Delete permanently')}</button>:
            <button type="button" className={button} disabled={busy} onClick={()=>apply('forget')}>{ui('Dismiss')}</button>}
        </div>
      </div>}
    </div>
    {preview&&<AssetPreviewModal asset={preview} assets={matches} onSelectAsset={a=>open(a as RecoveryRow)} onClose={()=>open(undefined)}
      originLabel={describe(preview)} technicalText={ui('Removed manually')}/>}
  </dialog>;
}
