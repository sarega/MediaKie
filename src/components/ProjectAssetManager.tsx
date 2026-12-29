import React, {useEffect, useMemo, useRef, useState} from 'react';
import {ArrowLeftRight, ArrowRight, Check, Copy, FolderInput, FolderMinus, Maximize2, RefreshCw, X} from 'lucide-react';
import {ui} from '../i18n';
import {workspaceDialog} from '../ui/workspaceDialog';
import {notifyLibraryChanged, useLibraryRevision} from '../lib/libraryEvents';
import type {ProductionAsset} from '../models/assets';
import {matchesAsset, sortAssets} from '../models/librarySort';
import {AssetPreviewModal} from './AssetPreviewModal';
import {MediaThumbnail} from './MediaThumbnail';

type Project = {id:string; name:string; revision:number};
type Item = ProductionAsset & {globalAssetId:string; projectIds:string[]; usedBy:string[]};
type Catalog = {projects:Project[]; assets:Item[]; usageIncomplete:boolean};
type Action = 'copy' | 'move' | 'remove';
type Props = {
  projectId:string;
  currentProjectId?:string;
  initialAssetIds?:string[];
  onClose:()=>void;
  onChanged?:()=>void;
};

const button = 'inline-flex min-h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-neutral-700 px-3 py-1.5 text-xs font-medium hover:bg-neutral-800 focus-visible:outline-2 focus-visible:outline-violet-400 disabled:opacity-40 disabled:cursor-not-allowed';
const field = 'min-h-9 min-w-0 rounded-lg border border-neutral-700 bg-neutral-900 px-2.5 py-2 text-sm text-neutral-100 focus:border-violet-400 focus:outline-none';
const maxAssets = 500;
const missing = (asset:Item) => asset.usedBy.includes('Media unavailable') || asset.usedBy.includes('Restore shared link');
const base = (projectId:string) => '/api/projects/' + encodeURIComponent(projectId) + '/assets/';

function checkDrafts(projects:Project[]) {
  for (const project of projects) {
    if ([localStorage,sessionStorage].some(store=>store.getItem('mediakie-studio-draft:'+project.id))) {
      throw Error(ui('Save the unsaved Studio draft in “{0}” first.',project.name));
    }
  }
}

export function ProjectAssetManager({projectId, currentProjectId=projectId, initialAssetIds, onClose, onChanged}:Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const lastPreview = useRef<HTMLButtonElement>(null);
  const anchor = useRef<string | null>(null);
  const [sourceId,setSourceId] = useState(projectId);
  const [targetId,setTargetId] = useState(currentProjectId);
  const [projects,setProjects] = useState<Project[]>([]);
  const [assets,setAssets] = useState<Item[]>([]);
  const [selected,setSelected] = useState(()=>new Set(initialAssetIds));
  const [query,setQuery] = useState('');
  const [unused,setUnused] = useState(false);
  const [usageIncomplete,setUsageIncomplete] = useState(false);
  const [kind,setKind] = useState('all');
  const [previewId,setPreviewId] = useState('');
  const [action,setAction] = useState<Action | null>(null);
  const [loading,setLoading] = useState(true);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');
  const [reload,setReload] = useState(0);
  const revision = useLibraryRevision();

  useEffect(()=>{
    const element = dialog.current!;
    element.showModal();
    return ()=>element.close();
  },[]);

  // During review the list, destination and both project revisions are frozen.
  // The server checks those exact revisions again when applying the transfer.
  useEffect(()=>{
    if (action) return;
    const controller = new AbortController();
    setLoading(true);
    setAssets([]);
    setPreviewId('');
    anchor.current = null;
    const load = async () => {
      const response = await fetch(base(sourceId)+'manager',{signal:controller.signal});
      const result = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok) throw Error(result.error || ui('Unable to load project assets.'));
      const data:Catalog = result;
      if (!data.projects.some(p=>p.id===sourceId)) throw Error(ui('Unable to load project assets.'));
      setProjects(data.projects);
      setUsageIncomplete(!!data.usageIncomplete);
      if (data.usageIncomplete) setUnused(false);
      setAssets(sortAssets(data.assets));
      setSelected(old=>new Set(data.assets.filter(a=>!missing(a)&&old.has(a.id)).map(a=>a.id)));
      setTargetId(id=>data.projects.some(p=>p.id===id && id!==sourceId)
        ? id : data.projects.find(p=>p.id!==sourceId)?.id || '');
    };
    load().catch(e=>{
      if (!controller.signal.aborted) setError(e.message);
    }).finally(()=>{ if (!controller.signal.aborted) setLoading(false); });
    return ()=>controller.abort();
  },[sourceId,revision,reload,action]);

  const source = projects.find(p=>p.id===sourceId);
  const target = projects.find(p=>p.id===targetId && p.id!==sourceId);
  const projectNames = new Map(projects.map(p=>[p.id,p.name]));
  const members = (asset:Item) => asset.projectIds.map(id=>projectNames.get(id) || id).join(' · ');
  const visible = useMemo(()=>assets.filter(a=>
    (kind==='all' || a.kind===kind) && (!unused || !a.usedBy.length) && matchesAsset(a,query)
  ),[assets,query,unused,kind]);
  const chosen = visible.filter(a=>selected.has(a.id));
  const existing = chosen.filter(a=>a.projectIds.includes(targetId)).length;
  const inUse = usageIncomplete || chosen.some(a=>a.usedBy.length>0);
  const unavailable = chosen.some(missing);
  const selectable=visible.filter(a=>!missing(a));
  const canSelect = !!chosen.length && chosen.length<=maxAssets && !!source && !busy && !loading;
  const preview = visible.find(a=>a.id===previewId);
  const clear = () => {
    anchor.current = null;
    setSelected(new Set());
    setNotice('');
    setError('');
  };
  const resetFilter = () => {
    clear();
    if (grid.current) grid.current.scrollTop=0;
  };
  const browse = (id:string,destination:string) => {
    resetFilter();
    setQuery('');
    setUnused(false);
    setKind('all');
    setLoading(true);
    setAssets([]);
    setSourceId(id);
    setTargetId(destination);
  };
  const toggle = (id:string,shift:boolean) => {
    const next = new Set(selected);
    const start = visible.findIndex(a=>a.id===anchor.current);
    const end = visible.findIndex(a=>a.id===id);
    if (shift && start>=0) {
      visible.slice(Math.min(start,end),Math.max(start,end)+1).filter(a=>!missing(a)).forEach(a=>next.add(a.id));
    } else {
      if (next.has(id)) next.delete(id);
      else next.add(id);
      anchor.current=id;
    }
    setSelected(next);
    setNotice('');
    setError('');
  };
  const closePreview = () => {
    setPreviewId('');
    requestAnimationFrame(()=>lastPreview.current?.focus({preventScroll:true}));
  };
  const restoreLink = async (asset:Item) => {
    if(!source||busy)return;
    if(!await workspaceDialog(ui('Restore shared link'),ui('Show “{0}” in All projects again using the existing local file?',asset.name),'Restore shared link'))return;
    setBusy(true);
    try {
      const response=await fetch(base(source.id)+'restore-link',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({assetId:asset.id,revision:source.revision}),
      });
      const result=await response.json();
      if(!response.ok)throw Error(result.error||ui('Unable to update project assets.'));
      clear();
      notifyLibraryChanged(source.id);
    } catch(e) {setError(e instanceof Error ? e.message : ui('Unable to update project assets.'));}
    finally {setBusy(false);}
  };
  const apply = async () => {
    if (!action || !canSelect || !source || unavailable || (action!=='copy' && inUse)) return;
    const destination = action==='remove' ? undefined : target;
    if (action!=='remove' && !destination) return;
    setBusy(true);
    setError('');
    try {
      checkDrafts(destination ? [source,destination] : [source]);
      const response = await fetch(base(source.id)+'transfer',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({
          action, assetIds:chosen.map(a=>a.id), revision:source.revision,
          targetProjectId:destination?.id, targetRevision:destination?.revision,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw Error(result.error || ui('Unable to update project assets.'));
      clear();
      setNotice(ui('Added {0} · Removed {1} · Already present {2}',result.added,result.removed,result.alreadyPresent)
        + (result.cleanupPending ? ' '+ui('Some temporary files could not be cleared.') : ''));
      if (result.removed) notifyLibraryChanged(source.id);
      if (destination && result.added) notifyLibraryChanged(destination.id);
      onChanged?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : ui('Unable to update project assets.'));
    } finally {
      setBusy(false);
      setAction(null);
    }
  };
  const labels = {copy:ui('Copy'),move:ui('Move'),remove:ui('Remove from project')};
  const projectLabel = (p:Project) => p.name + (p.id===currentProjectId ? ' '+ui('(current)') : '');
  const options = (list:Project[]) => list.map(p=><option key={p.id} value={p.id}>{projectLabel(p)}</option>);

  return <dialog ref={dialog} data-testid="asset-manager" aria-label={ui('Manage assets')}
    className="fixed inset-0 m-auto h-[92dvh] max-h-[98dvh] w-[96vw] max-w-[1380px] overflow-hidden rounded-2xl border border-neutral-700 bg-neutral-950 p-0 text-neutral-100 shadow-2xl backdrop:bg-black/80"
    onCancel={e=>{
      e.preventDefault();
      if (busy) return;
      if (preview) closePreview();
      else if (action) setAction(null);
      else onClose();
    }}>
    <div className="flex h-full min-h-0 flex-col text-sm" inert={!!preview}>
      <header className="flex shrink-0 items-center gap-2 border-b border-neutral-800 px-3 py-2 sm:px-5">
        <FolderInput className="shrink-0 text-violet-300" size={20}/>
        <h2 className="mr-auto text-base font-semibold">{ui('Manage assets')}</h2>
        {!action && <button type="button" className={button} disabled={loading} aria-label={ui('Refresh')}
          onClick={()=>{clear();setReload(n=>n+1);}}><RefreshCw size={15} className={loading?'animate-spin':''}/></button>}
        <button type="button" className={button} data-testid="manager-close" disabled={busy} aria-label={ui('Close')}
          onClick={onClose}><X size={17}/></button>
      </header>
      {error && <p role="alert" className="max-h-24 overflow-y-auto bg-red-950/60 px-4 py-2 text-xs text-red-200">{ui(error)}</p>}
      {!loading && usageIncomplete && <p role="alert" className="bg-amber-950/60 px-4 py-2 text-xs text-amber-200">
        {ui('Usage check incomplete. Check project files and refresh. You can still preview and copy available media.')}
      </p>}
      {notice && <p role="status" data-testid="manager-status" className="bg-emerald-950/60 px-4 py-2 text-xs text-emerald-200">{notice}</p>}
      {action ? <>
        <div className="studio-scroll mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col gap-3 overflow-auto p-4 sm:p-6">
          <h3 className="text-lg font-semibold">{ui('Review selection ({0})',chosen.length)}</h3>
          <div className="flex flex-wrap items-center gap-3 break-all rounded-xl border border-neutral-700 bg-neutral-900 p-3">
            <span>{source?.name}</span>
            {action!=='remove' && <><ArrowRight size={18} className="text-violet-300"/><strong>{target?.name}</strong></>}
          </div>
          <p className="text-sm text-neutral-300">{action==='copy'
            ? ui('Add these assets to the destination. They also stay in the source project.')
            : action==='move' ? ui('Add these assets to the destination and remove them from the source project.')
            : ui('Remove these assets from this project only. The media and other projects are kept.')}</p>
          {action!=='remove' && <p className="text-xs text-violet-200">{ui('The projects share one media file. Editing it in place outside the app affects every link.')}</p>}
          {action!=='remove' && existing>0 && <p className="text-amber-200">{action==='copy'
            ? ui('{0} already in the destination will be skipped.',existing)
            : ui('{0} already in the destination will only be removed from the source.',existing)}</p>}
          <ul className="divide-y divide-neutral-800">
            {chosen.map(a=><li key={a.id} className="flex items-center gap-3 py-2">
              <MediaThumbnail type={a.kind} url={a.url} alt={a.name} className="h-14 w-20 shrink-0 rounded-md"/>
              <div className="min-w-0"><div className="break-all">{a.name}</div>
                <p className="break-all text-xs text-neutral-400">{members(a)}</p></div>
              {action!=='remove' && a.projectIds.includes(targetId) && <span className="ml-auto text-xs text-amber-200">{ui('Already in destination')}</span>}
            </li>)}
          </ul>
        </div>
        <footer className="flex shrink-0 justify-end gap-2 border-t border-neutral-800 p-3">
          <button type="button" className={button} autoFocus disabled={busy} data-testid="manager-cancel" onClick={()=>setAction(null)}>{ui('Cancel')}</button>
          <button type="button" className={button+(action==='remove'?' bg-red-900':' bg-violet-600')} disabled={busy} data-testid="manager-confirm"
            onClick={()=>void apply()}>{busy ? ui('Updating…') : labels[action]}</button>
        </footer>
      </> : <>
        <div className="flex shrink-0 items-end gap-2 px-3 pt-3 sm:px-5">
          <label className="min-w-0 flex-1 text-xs text-neutral-300">{ui('Source project')}
            <select value={sourceId} data-testid="manager-source" className={field+' mt-1 block w-full'} disabled={loading}
              onChange={e=>browse(e.target.value,e.target.value===currentProjectId?sourceId:currentProjectId)}>
              {options(projects)}
            </select>
          </label>
          <button type="button" className={button} disabled={loading || !target} aria-label={ui('Swap projects')}
            onClick={()=>browse(targetId,sourceId)}><ArrowLeftRight size={17}/></button>
          <label className="min-w-0 flex-1 text-xs text-neutral-300">{ui('Destination project')}
            <select value={targetId} data-testid="manager-target" className={field+' mt-1 block w-full'} disabled={loading || !target}
              onChange={e=>setTargetId(e.target.value)}>
              {!target && <option value="">{ui('No other projects')}</option>}
              {options(projects.filter(p=>p.id!==sourceId))}
            </select>
          </label>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2 px-3 py-3 sm:px-5">
          <input type="search" data-testid="manager-search" className={field+' basis-40 grow'} value={query}
            aria-label={ui('Search assets')} placeholder={ui('Search assets')} onChange={e=>{resetFilter();setQuery(e.target.value);}}/>
          <select className={field} value={kind} aria-label={ui('Media type')} data-testid="manager-kind"
            onChange={e=>{resetFilter();setKind(e.target.value);}}>
            <option value="all">{ui('All')}</option>
            <option value="image">{ui('Images')}</option>
            <option value="video">{ui('Video')}</option>
            <option value="audio">{ui('Audio')}</option>
            <option value="archive">{ui('3D')}</option>
          </select>
          <button type="button" data-testid="manager-unused" disabled={usageIncomplete} aria-pressed={unused} className={button+(unused?' bg-violet-700':'')}
            onClick={()=>{resetFilter();setUnused(!unused);}}>{unused && <Check size={14}/>}{ui('Unused here')}</button>
          <button type="button" className={button} data-testid="manager-select-all" disabled={!selectable.length||busy}
            onClick={()=>{clear();if (chosen.length!==selectable.length) setSelected(new Set(selectable.map(a=>a.id)));}}>
            {chosen.length && chosen.length===selectable.length ? ui('Clear selection') : ui('Select all ({0})',selectable.length)}
          </button>
        </div>
        <div ref={grid} className="studio-scroll min-h-0 flex-1 overflow-y-auto px-3 pb-4 sm:px-5">
          {!visible.length && <p className="py-10 text-center text-neutral-400">{loading ? ui('Loading assets…') : ui('No matching assets')}</p>}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
            {visible.map(a=>{
              const active = selected.has(a.id);
              const used = a.usedBy.map(reason=>ui(reason)).join(' · ');
              const present = a.projectIds.includes(targetId);
              return <article key={a.id} className={'flex min-w-0 flex-col rounded-xl border p-1.5 '+(active?'border-violet-400 bg-violet-950/60':'border-neutral-800 bg-neutral-900')}>
                <button type="button" data-testid={'manager-preview-'+a.id} aria-label={ui('Preview {0}',a.name)}
                  className="relative w-full overflow-hidden rounded-lg focus-visible:outline-2 focus-visible:outline-violet-300"
                  onClick={e=>{lastPreview.current=e.currentTarget;setPreviewId(a.id);}}>
                  <MediaThumbnail url={a.url} type={a.kind} alt={a.name} duration={a.metadata.duration}/>
                  <Maximize2 size={24} className="absolute left-1 top-1 rounded-md bg-black/70 p-1"/>
                </button>
                <div className="flex flex-1 flex-col gap-1 p-1 text-xs">
                  <h3 className="truncate font-semibold text-neutral-100" title={a.name}>{a.name}</h3>
                  <p className="truncate text-neutral-400" title={members(a)}>{members(a)}</p>
                  <p className={'truncate '+(used?'text-amber-200':'text-emerald-300')} title={used}>{used || ui('Unused here')}</p>
                  {present && <p className="text-violet-200">{ui('Already in destination')}</p>}
                </div>
                {a.usedBy.includes('Restore shared link') && <button type="button" className={button} disabled={busy}
                  onClick={()=>void restoreLink(a)}>{ui('Restore shared link')}</button>}
                <button type="button" disabled={busy||missing(a)} className={button+(active?' bg-violet-600':'')} data-testid={'manager-item-'+a.id}
                  aria-label={ui('Select {0}',a.name)} aria-pressed={active} onClick={e=>toggle(a.id,e.shiftKey)}>
                  {active && <Check size={14}/>}{active?ui('Selected'):ui('Select')}
                </button>
              </article>;
            })}
          </div>
        </div>
        <footer className="flex shrink-0 flex-wrap items-center gap-2 border-t border-neutral-800 bg-neutral-900/70 px-3 py-3 sm:px-5">
          <div className="mr-auto min-w-0 flex-1 basis-48">
            <p className="font-semibold">{ui('{0} selected',chosen.length)}</p>
            <p className="text-xs text-neutral-300">{chosen.length>maxAssets ? ui('Select up to {0} assets at once.',maxAssets)
              : unavailable ? ui('Remove unavailable media from the selection.')
              : usageIncomplete ? ui('Usage check incomplete')
              : inUse ? ui('In-use assets can be copied only.')
              : chosen.length && existing===chosen.length ? ui('Already in destination')
              : ui('Copy and Move link the same media without duplicating files.')}</p>
          </div>
          <div className="studio-scroll flex max-w-full gap-2 overflow-x-auto">
            <button type="button" className={button+' text-red-200'} data-testid="manager-remove" disabled={!canSelect || inUse}
              onClick={()=>setAction('remove')}><FolderMinus size={15}/>{labels.remove}</button>
            <button type="button" className={button} data-testid="manager-move" disabled={!canSelect || !target || inUse}
              onClick={()=>setAction('move')}><FolderInput size={15}/>{labels.move}</button>
            <button type="button" className={button+' bg-violet-600'} data-testid="manager-copy"
              disabled={!canSelect || !target || unavailable || existing===chosen.length}
              onClick={()=>setAction('copy')}><Copy size={15}/>{labels.copy}</button>
          </div>
        </footer>
      </>}
    </div>
    {preview && <AssetPreviewModal asset={preview} projectId={sourceId} assets={visible} onSelectAsset={a=>setPreviewId(a.id)}
      onClose={closePreview} originLabel={members(preview)} technicalText={preview.usedBy.map(reason=>ui(reason)).join(' · ') || ui('Unused here')}
      renderActions={()=> <button type="button" className={button} disabled={missing(preview)} aria-pressed={selected.has(preview.id)} onClick={()=>toggle(preview.id,false)}>
        {selected.has(preview.id) ? ui('Selected') : ui('Select')}
      </button>}/>}
  </dialog>;
}
