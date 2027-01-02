import {checkPoolDrafts,moveToTrash,purgePool,trashNotice} from '../lib/poolRecovery';
import {isMediaDrop,readMediaDrop,pickedMedia,mediaAccept,type PoolInput} from '../lib/mediaPoolImport';
import {importPoolFiles,usePoolImport} from '../lib/mediaPoolQueue';
import {PoolImportReview,PoolJob} from './pool/PoolImport';
import {PoolControls,usePoolView} from './pool/PoolControls';
import {PoolInspector} from './pool/PoolInspector';
import {poolButton,poolField} from './pool/PoolBins';
import {PoolSurface} from './pool/PoolSurface';
import {filterPool,formatPoolBytes as formatBytes,indexAsset,initialPoolView,masterOf,sharedPoolRows,type SharedRow} from '../models/mediaPoolView';
import {useVisibleAssetSelection} from '../lib/useVisibleAssetSelection';
import {useAgentTools} from './agent/agentBridge';
import {applyMediaFilter,parseMediaInstruction} from '../models/mediaPoolAgent';
import {ui,uiDate} from '../i18n';
import {LibraryFeedback} from '../ui/LibraryFeedback';
import {notifyLibraryChanged, useLibraryRevision} from '../lib/libraryEvents';
import type {GenerationLog} from '../types';
import {inProject as isInProject} from '../models/librarySort';
import {workspaceDialog} from '../ui/workspaceDialog';
import {useHiddenAssets} from '../ui/useHiddenAssets';
import {RevealInFinder} from './RevealInFinder';
import React, { useEffect, useState, useRef, useMemo } from 'react';
import { Check, Maximize2, Plus, RefreshCw, Search, Trash2, Upload, X } from 'lucide-react';
import {
  ASSET_ROLES,
  type ProductionLibrary,
  type SharedLibrary,
  type SharedAsset,
} from '../models/assets';
import { MediaThumbnail } from './MediaThumbnail';
import { SelectionToggle, ToggleSwitch } from '../ui/ToggleSwitch';
import { AssetPreviewModal } from './AssetPreviewModal';

type UnusedSharedAsset = SharedAsset & { sizeBytes: number; fileExists: boolean };
type UnusedSharedReport = {
  scannedAt: string;
  scanVersion:string;
  missingCount:number;
  activeProjectCount: number;
  activeProjects: { id: string; name: string }[];
  totalSharedCount: number;
  inUseCount: number;
  unusedCount: number;
  totalUnusedBytes: number;
  orphanFilesCount: number;
  orphanFilesBytes: number;
  orphanFiles:{filename:string;sizeBytes:number}[];
  unused: UnusedSharedAsset[];
};

type GridDensity = 'large' | 'medium' | 'compact';

const KIND_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'image', label: 'Images' },
  { id: 'video', label: 'Video' },
  { id: 'audio', label: 'Audio' },
  { id: 'archive', label: '3D' },
] as const;

export function SharedLibraryPicker({
  projectId,
  onAttached,
  onHistoryChanged,
  onClose,
  inline = false,
  density = 'medium', destination,onAgent,
  attachedIds,
}: {
  projectId: string;
  onAttached?: (data: ProductionLibrary) => void;
  onHistoryChanged?: (logs:GenerationLog[],changedIds:string[])=>void;
  onClose?: () => void;
  inline?: boolean;
  density?: GridDensity;
  onAgent?:(value:unknown,shared:{ids:string[];memberships?:Record<string,string[]>;origin:string})=>Promise<void>;
  destination?:{binId:string;revision?:number;label:string};
  attachedIds?: string[];
}) {
  const revision=useLibraryRevision();
  const loading=useRef(0);
  const [data, setData] = useState<SharedLibrary>();
  const [localAttachedIds, setLocalAttachedIds] = useState<Set<string>>(
    () => new Set(attachedIds || []),
  );
  const storageKey='mediakie:shared-pool';
  const [view,setView]=usePoolView(storageKey,density==='compact'?104:density==='medium'?192:240);
  const [inspecting,setInspecting]=useState(false);
  const cancelAttachment=useRef(false);
  const [attaching,setAttaching]=useState(false);
  const [query, setQuery] = useState('');
  const visibility=useHiddenAssets('shared');
  const [kind, setKind] = useState('all');
  const [role, setRole] = useState('all');
  const [origin, setOrigin] = useState('all');
  const [saving, setBusy] = useState(false);
  const [jobProject,setJobProject]=useState(projectId);
  const queue=usePoolImport(jobProject);
  const busy=!!(saving||queue?.running);
  const [folderReview,setFolderReview]=useState<{input:PoolInput;data:ProductionLibrary}>();
  const [importData,setImportData]=useState<ProductionLibrary>();
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const files = useRef<HTMLInputElement>(null);
  const [detail, setDetail] = useState<SharedAsset | null>(null);
  const [name, setName] = useState('');
  const [editRole, setEditRole] = useState<SharedAsset['role']>('other');
  const [tags, setTags] = useState('');
  const [cleanupOpen, setCleanupOpen] = useState(false);
  const [cleanupScanning, setCleanupScanning] = useState(false);
  const [cleanupDeleting, setCleanupDeleting] = useState(false);
  const [cleanupReport, setCleanupReport] = useState<UnusedSharedReport | null>(null);
  const [cleanupQuery,setCleanupQuery]=useState('');
  const cleanupRows=useMemo(()=>cleanupReport?.unused.map(a=>indexAsset(a,{usage:'unassigned',projects:[a.originProjectName]}))??[],[cleanupReport]);
  const [cleanupView,setCleanupView]=useState(()=>({...initialPoolView,list:true,listSize:44}));
  const cleanupItems=useMemo(()=>filterPool(cleanupRows,cleanupQuery,cleanupView),[cleanupRows,cleanupQuery,cleanupView]);
  const [cleanupSelected,setCleanupSelected,cleanupIds]=useVisibleAssetSelection(cleanupItems.matches);
  const [cleanupIncludeOrphans, setCleanupIncludeOrphans] = useState(false);

  useEffect(() => {
    if (attachedIds) setLocalAttachedIds(new Set(attachedIds));
  }, [attachedIds?.join(',')]);

  const open = (asset: SharedAsset) => {
    setDetail(asset);
    setName(asset.name);
    setEditRole(asset.role);
    setTags(asset.tags.join(', '));
  };

  const request = async (url: string, options?: RequestInit) => {
    const res = await fetch(url, options);
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || 'Shared Library request failed');
    return json;
  };

  const load = async () => {
    const token=++loading.current;
    setBusy(true);
    setError('');
    try {
      const shared:SharedLibrary = await request('/api/shared-library');
      if(token!==loading.current)return;
      setData(shared);
      if (shared.usageIncomplete) {
        setOrigin(value=>value===':unassigned'?'all':value);
        setCleanupReport(null);
        setCleanupOpen(false);
      }
      const visible=new Set(shared.assets.map(asset=>asset.id));
      setDetail(asset=>asset&&visible.has(asset.id)?asset:null);
      if (!attachedIds) {
        const prod:ProductionLibrary=await request('/api/projects/'+encodeURIComponent(projectId)+'/production');
        if(token===loading.current)setLocalAttachedIds(new Set(prod.assets.map(a=>a.globalAssetId||a.id)));
      }
    } catch (error: any) {
      if(token===loading.current)setError(error.message);
    } finally {
      if(token===loading.current)setBusy(false);
    }
  };

  useEffect(()=>{if(!inline)dialog.current?.showModal();},[inline]);
  useEffect(() => {
    void load();
    return ()=>{++loading.current;};
  }, [projectId, revision]);

  const attach = async (ids:string[])=>{
    if(!ids.length||busy)return;
    cancelAttachment.current=false;
    setBusy(true);setAttaching(ids.length>500);setError('');setStatus('');
    let next:ProductionLibrary|undefined;
    let done=0;
    const revision=destination?.revision;
    try{
      while(done<ids.length&&!cancelAttachment.current){
        const batch=ids.slice(done,done+500);
        next=await request('/api/projects/'+encodeURIComponent(projectId)+'/assets/attach-shared',{
          method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({assetIds:batch,revision:next?.revision??revision,binId:destination?.binId??''}),
        });
        done+=batch.length;
        setStatus(ui('{0} of {1} available in this project',done,ids.length));
      }
    }catch(e:any){setError(e.message);}
    finally{
      if(next){
        const completed=new Set(ids.slice(0,done));
        clearMasters(completed);
        setLocalAttachedIds(old=>new Set([...old,...completed]));
        notifyLibraryChanged(projectId);onAttached?.(next);
      }
      setAttaching(false);setBusy(false);
    }
  };

  const importPicked=async(input:PoolInput,data:ProductionLibrary,skip=true,target=projectId,binId=destination?.binId??'')=>{
    setJobProject(target);setImportData(data);
    await importPoolFiles(target,binId,data.revision,input,skip);
    const next=await request('/api/projects/'+encodeURIComponent(target)+'/production');
    setImportData(next);if(target===projectId)onAttached?.(next);
  };
  const importFiles=async(input:DataTransfer|File[])=>{
    if(busy||detail||cleanupOpen||folderReview)return;
    if(files.current)files.current.value='';
    setBusy(true);setError('');setStatus('');
    try{
      const selected=Array.isArray(input)?pickedMedia(input):await readMediaDrop(input);
      const current=await request('/api/projects/'+encodeURIComponent(projectId)+'/production');
      if(inline&&selected.files.length||selected.folders.length||selected.unreadable.length)setFolderReview({input:selected,data:current});
      else if(selected.files.length)await importPicked(selected,current);
      else setError(ui('No readable files found.'));
    }catch(e:any){setError(e.message);}
    finally{setBusy(false);}
  };

  const saveDetail = async (event?: React.FormEvent) => {
    event?.preventDefault();
    if (!detail || busy) return;
    setBusy(true);
    setError('');
    try {
      const next: SharedAsset = await request('/api/shared-library/' + detail.id, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          role: editRole,
          tags: tags
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean),
        }),
      });
      setData((current) =>
        current
          ? {
              ...current,
              assets: current.assets.map((a) =>
                a.id === next.id ? { ...next, originProjectName: a.originProjectName } : a,
              ),
            }
          : current,
      );
      setDetail(null);
      setStatus('Shared asset details saved');
      notifyLibraryChanged(projectId);
    } catch (error: any) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  };

  const removeMasters=async(ids:string[],permanent=false,quick=false)=>{
    if(!data||data.usageIncomplete||!ids.length||busy)return;
    const keys=new Set(ids);
    const masters=data.assets.filter(a=>keys.has(a.id));
    if(masters.length!==keys.size)return;
    setDetail(null);
    if(masters.some(a=>data.memberships?.[a.id]?.length || isInProject(a,projectId,localAttachedIds))){
      setError(ui('Media is still in a project. Remove it from all projects first.'));
      return;
    }
    const base='/api/projects/'+encodeURIComponent(projectId);
    setBusy(true);setError('');setStatus('');
    try{
      const revision=(await request(base+'/production')).revision;
      const result=permanent?await purgePool(base,'shared',masters,revision):await moveToTrash(base,'shared',masters,revision,quick);
      if(!result)return;
      clearMasters(keys);
      setStatus(permanent?result:trashNotice(result,ids.length));
      notifyLibraryChanged(projectId);
    }catch(e:any){setError(ui(e.message));}finally{setBusy(false);}
  };

  const scanUnused = async (keepStatus = false) => {
    if (data?.usageIncomplete) return;
    setCleanupReport(null);
    setCleanupOpen(true);
    setCleanupScanning(true);
    setError('');
    if (!keepStatus) setStatus('');
    try {
      checkPoolDrafts();
      const report: UnusedSharedReport = await request('/api/shared-library/unused');
      setCleanupReport(report);setCleanupQuery('');
      setCleanupSelected([]);
      setCleanupIncludeOrphans(false);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setCleanupScanning(false);
    }
  };


  const cleanupSelectedBytes = (cleanupReport?.unused || [])
    .filter((a) => cleanupIds.has(a.id))
    .reduce((sum, a) => sum + (a.sizeBytes || 0), 0)
    + (cleanupIncludeOrphans ? cleanupReport?.orphanFilesBytes || 0 : 0);

  const trashUnused=async()=>{
    if(!cleanupReport||data?.usageIncomplete||cleanupIncludeOrphans||!cleanupSelected.length||cleanupDeleting)return;
    const base='/api/projects/'+encodeURIComponent(projectId);
    setCleanupDeleting(true);setError('');setStatus('');
    try{
      const {revision}=await request(base+'/production');
      const moved=await moveToTrash(base,'shared',cleanupItems.matches.filter(a=>cleanupIds.has(a.id)),revision);
      if(!moved)return;
      clearMasters(cleanupIds);
      setStatus(ui('Moved {0} items to Trash.',moved.removed));
      notifyLibraryChanged(projectId);await scanUnused(true);
    }catch(e:any){setCleanupReport(null);setError(ui(e.message));}
    finally{setCleanupDeleting(false);}
  };
  const runCleanup = async () => {
    if (data?.usageIncomplete || !cleanupReport) return;
    const includeOrphans = cleanupIncludeOrphans && cleanupReport.orphanFilesCount > 0;
    if (!cleanupSelected.length && !includeOrphans) return;
    const parts: string[] = [];
    if (cleanupSelected.length) parts.push(cleanupSelected.length===1?ui('1 unused shared asset'):ui('{0} unused shared assets',cleanupSelected.length));
    if (includeOrphans) parts.push(cleanupReport.orphanFilesCount===1?ui('1 stray media file'):ui('{0} stray media files',cleanupReport.orphanFilesCount));
    const confirmed = await workspaceDialog(
      'Delete unused shared assets?',
      [cleanupItems.matches.filter(a=>cleanupIds.has(a.id)).slice(0,6).map(a=>a.name).join(' · '),
        includeOrphans?cleanupReport.orphanFiles.slice(0,3).map(f=>f.filename).join(' · '):'',
        ui('Permanently remove {0} ({1}) from Shared Asset Library? Assets used by any currently active project are protected and will not be touched.',parts.join(' '+ui('and')+' '),formatBytes(cleanupSelectedBytes)),ui('No undo. Archives and backups stay unchanged.')].filter(Boolean).join(' '),
      'Delete permanently',
    );
    if (!confirmed) return;
    setCleanupDeleting(true);
    setError('');
    try {
      checkPoolDrafts();
      const result = await request('/api/shared-library/cleanup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          assetIds: cleanupSelected,scanVersion:cleanupReport.scanVersion,
          includeOrphanFiles: includeOrphans,orphanNames:includeOrphans?cleanupReport.orphanFiles.map(f=>f.filename):[],
        }),
      });
      const removedTotal = (result.removedCount || 0) + (result.removedOrphanFilesCount || 0);
      const skippedNote = result.skippedInUseIds?.length
        ? ` (${result.skippedInUseIds.length} skipped because they are now in use)`
        : '';
      setStatus(
        `Cleaned up ${removedTotal} unused item${removedTotal === 1 ? '' : 's'} · freed ${formatBytes(result.freedBytes || 0)}${skippedNote}.`,
      );
      clearMasters(new Set<string>(result.removedIds));
      notifyLibraryChanged(projectId);
      await scanUnused(true);
    } catch (e: any) {
      setCleanupReport(null);
      setError(e.message);
    } finally {
      setCleanupDeleting(false);
    }
  };
  const projects=useMemo(()=>data?.projects?.map(p=>[p.id,p.name] as const) ??
    [...new Map((data?.assets||[]).map(a=>[a.originProjectId,a.originProjectName]))],[data]);
  const sharedRows=useMemo(()=>data?sharedPoolRows(data,new Map(projects),origin,view.group,ui('Project root')):[],[data,projects,origin,view.group]);
  const byId=useMemo(()=>new Map(sharedRows.map(r=>[r.asset.id,r])),[sharedRows]);
  const {matches,groupNames}=useMemo(()=>filterPool<SharedRow>(sharedRows,query,view,row=>{
    const a=masterOf(row);
    return visibility.matches(a.id)&&(kind==='all'||a.kind===kind)&&(role==='all'||a.role===role)&&
      (origin==='all'||(data?.memberships?origin===':unassigned'?!data.usageIncomplete&&!data.memberships[a.id]?.length:
        !!data.memberships[a.id]?.includes(origin):a.originProjectId===origin));
  }),[sharedRows,query,view,kind,role,origin,data,visibility.hidden,visibility.showing]);
  const selectable=useMemo(()=>matches.filter(a=>a.available),[matches]);
  const [selection,setSelected,selectedIds]=useVisibleAssetSelection(selectable);
  const selected=useMemo(()=>[...new Set(selection.map(id=>byId.get(id)!.masterId))],[byId,selection]);
  const previewItems=useMemo(()=>[...new Map(matches.map(row=>[masterOf(row).id,masterOf(row)])).values()],[matches]);
  const clearMasters=(masters:Set<string>)=>setSelected(old=>old.filter(id=>!masters.has(byId.get(id)?.masterId??id)));
  const inspected=inspecting&&selection.length===1?byId.get(selection[0]):undefined;
  const selectedProjects=new Set(selection.map(id=>byId.get(id)!.asset.memberProject).filter(Boolean));
  const agentOrigin=selectedProjects.size===1?[...selectedProjects][0]!:origin;

  const button =
    'inline-flex items-center gap-1.5 rounded-lg border border-neutral-700/80 bg-neutral-900 px-3 py-1.5 text-xs font-medium text-neutral-200 hover:bg-neutral-800 disabled:opacity-40';
  const selectStyle =
    'rounded-lg border border-neutral-700/80 bg-neutral-900/90 px-2.5 py-2 text-xs text-neutral-200 focus:border-violet-500 focus:outline-none';

  const technical = (asset: SharedAsset) =>
    [
      asset.metadata?.mimeType,
      formatBytes(asset.metadata?.bytes),
      asset.metadata?.width && asset.metadata?.height
        ? `${asset.metadata.width} × ${asset.metadata.height}`
        : null,
      asset.metadata?.duration != null ? `${asset.metadata.duration.toFixed(2)} s` : null,
    ]
      .filter(Boolean)
      .join(' · ');

  const agentMedia=(value:unknown)=>{
    const request=parseMediaInstruction(String(value));
    // "Unused" needs the timeline of a particular project. Other global
    // searches can use the current catalogue without opening a project picker.
    if(data&&request&&!request.from&&!request.bin&&['find','select'].includes(request.action)
      &&!['free','used'].includes(request.filter.usage??'')){
      const next=applyMediaFilter(view,request);
      const rows=sharedPoolRows(data,new Map(projects),'all',next.group,ui('Project root'));
      const {matches}=filterPool<SharedRow>(rows,request.query,next,row=>
        !visibility.hidden.has(masterOf(row).id)&&(request.kind==='all'||request.kind===row.kind));
      setView(next);setQuery(request.query);setKind(request.kind);setOrigin('all');setRole('all');
      visibility.setShowing(false);
      setSelected(request.action==='select'?matches.filter(a=>a.available).map(a=>a.id):[]);
      return;
    }
    return onAgent?.(value,{ids:selected,memberships:data?.memberships,origin:agentOrigin});
  };
  useAgentTools(inline?{
    blocked:!!(busy||detail||cleanupOpen||folderReview),revision:[data,selected,query,view,kind,role,origin,visibility.hidden,visibility.showing],priority:2,label:ui('Shared Library'),
    summary:ui('{0} assets · {1} selected',previewItems.length,selected.length),
    actions:{
      ...(onAgent&&data&&{poolFind:agentMedia,poolSelect:agentMedia,poolMove:agentMedia,poolCopy:agentMedia}),
      search:value=>setQuery(String(value)),
      ...(selectable.length&&{selectAll:()=>setSelected(selectable.map(a=>a.id))}),
      ...(query&&{clearSearch:()=>setQuery('')}),
      ...(selected.length>0&&{clearSelection:()=>setSelected([])}),
    },
  }:undefined);
  const acceptDrop=(event:React.DragEvent)=>{
    if(!isMediaDrop(event.dataTransfer))return;
    const allow=!busy&&!detail&&!cleanupOpen&&!folderReview;
    event.preventDefault();
    event.dataTransfer.dropEffect=allow?'copy':'none';
    setDragActive(allow);
  };
  const content = (
    <div
      className={`space-y-4 rounded-2xl transition-colors ${
        dragActive ? 'bg-violet-500/5 ring-2 ring-violet-500/60' : ''
      }`}
      onDragEnter={acceptDrop} onDragOver={acceptDrop}
      onDragLeave={(e) => {
        if (!(e.relatedTarget instanceof Node&&e.currentTarget.contains(e.relatedTarget))) setDragActive(false);
      }}
      onDrop={(e) => {
        setDragActive(false);
        if (isMediaDrop(e.dataTransfer)) {
          e.preventDefault();e.stopPropagation();
          void importFiles(e.dataTransfer);
        }
      }}
    >
      {queue&&<div className="space-y-1">
        <p className="text-xs text-violet-200">{ui('Destination project')} · {new Map(projects).get(jobProject)??jobProject}</p>
        <PoolJob projectId={jobProject} data={importData??null}/>
      </div>}
      {folderReview&&<PoolImportReview data={folderReview.data} input={folderReview.input} destination={destination?.label||ui('Project root')}
        destinations={inline?{current:projectId,binId:destination?.binId??'',projects:projects.some(([id])=>id===projectId)?projects:[[projectId,projectId],...projects]}:undefined}
        onClose={()=>setFolderReview(undefined)} onConfirm={(input,skip,target)=>{
          setFolderReview(undefined);void importPicked(input,target.data,skip,target.projectId||projectId,inline?target.binId:destination?.binId).catch(e=>setError(e.message));
        }}/>}
      <header className="flex flex-wrap items-center gap-2">
        <div className="mr-auto">
          <h2 className="text-base font-semibold text-neutral-100">{ui('Shared Asset Library')}</h2>
          <p className="text-xs text-neutral-400">
            {ui('Browse every project. Add assets to this project\'s working bin without modifying original media.')}
          </p>
        </div>
        <input
          ref={files}
          type="file"
          multiple
          accept={mediaAccept}
          onChange={(e) => void importFiles(Array.from(e.target.files||[]))}
        />
        <button
          type="button"
          disabled={busy}
          className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-violet-500 disabled:opacity-40"
          onClick={() => files.current?.click()}
        >
          <Upload size={14} />
          {ui('Import from Finder')}
        </button>
        <button type="button" className={button} aria-pressed={visibility.showing} onClick={()=>{setSelected([]);visibility.setShowing(!visibility.showing);}}>{visibility.showing?ui('Back to assets'):ui('Hidden assets')}</button>
        <button
          type="button"
          data-testid="shared-cleanup-scan-btn"
          disabled={busy || data?.usageIncomplete || cleanupScanning || cleanupDeleting}
          className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-500/20 disabled:opacity-40"
          onClick={() => void scanUnused()}
        >
          <Trash2 size={13} />
          {cleanupScanning ? ui('Scanning…') : ui('Cleanup Unused')}
        </button>
        <button type="button" disabled={busy} className={button} onClick={() => void load()}>
          <RefreshCw size={13} />
          {ui('Refresh')}
        </button>
        {onClose && (
          <button type="button" className={button} disabled={busy} onClick={onClose}>
            {ui('Close')}
          </button>
        )}
      </header>

      {data?.usageIncomplete && <p role="alert" className="rounded-lg bg-amber-950/60 p-3 text-xs text-amber-200">
        {ui('Usage check incomplete. Check project files and refresh. Cleanup and deletion are disabled.')}
      </p>}
      {cleanupOpen && !data?.usageIncomplete && (
        <section
          data-testid="shared-cleanup-panel"
          aria-label={ui('Unused shared assets cleanup')}
          className="space-y-3 rounded-xl border border-amber-500/35 bg-neutral-900/90 p-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-amber-200">{ui('Unused Shared Assets Cleanup')}</h3>
              <p className="mt-0.5 text-xs text-neutral-400">
                {ui('Scans Shared Asset Library against currently available projects only (archived projects are excluded). Assets referenced by any active project are protected and never deleted.')}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={cleanupScanning || cleanupDeleting}
                className={button}
                onClick={() => void scanUnused()}
              >
                <RefreshCw size={12} />
                {cleanupScanning ? ui('Scanning…') : ui('Rescan')}
              </button>
              <button
                type="button"
                disabled={cleanupDeleting}
                className={button}
                aria-label={ui('Close cleanup panel')}
                onClick={() => setCleanupOpen(false)}
              >
                <X size={13} />
                {ui('Close')}
              </button>
            </div>
          </div>

          {cleanupScanning && !cleanupReport ? (
            <p className="py-4 text-center text-xs text-neutral-400">
              {ui('Scanning active projects and shared media…')}
            </p>
          ) : cleanupReport ? (
            <>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-md border border-neutral-700/80 bg-neutral-950/70 px-2.5 py-1 text-neutral-300">
                  {ui('Active projects:')} <strong className="text-neutral-100">{cleanupReport.activeProjectCount}</strong>
                </span>
                <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-emerald-200">
                  {ui('Protected (in use):')} <strong>{cleanupReport.inUseCount}</strong>
                </span>
                <span className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-amber-200">
                  {ui('Unused:')} <strong>{cleanupReport.unusedCount}</strong> ({formatBytes(cleanupReport.totalUnusedBytes)})
                </span>
                {cleanupReport.orphanFilesCount > 0 && (
                  <span className="rounded-md border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-rose-200">
                    {ui('Stray media files:')} <strong>{cleanupReport.orphanFilesCount}</strong> ({formatBytes(cleanupReport.orphanFilesBytes)})
                  </span>
                )}
              </div>

              {!!cleanupReport.missingCount&&<p className="text-xs text-amber-200">{ui('{0} missing files excluded from cleanup.',cleanupReport.missingCount)}</p>}
              {cleanupReport.unusedCount === 0 && cleanupReport.orphanFilesCount === 0 ? (
                <p className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-200">
                  {ui('All shared assets are currently used by active projects. Nothing to clean up.')}
                </p>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-2 rounded-lg border border-neutral-800 bg-neutral-950/60 p-2.5 text-xs">
                    <input type="search" className={poolField+' flex-1'} aria-label={ui('Search unused media')} placeholder={ui('Search unused media')}
                      disabled={cleanupDeleting} value={cleanupQuery} onChange={e=>setCleanupQuery(e.target.value)}/>
                    <button
                      type="button"
                      disabled={cleanupDeleting || !cleanupItems.matches.length}
                      className={button}
                      onClick={() => setCleanupSelected(cleanupItems.matches.map((a) => a.id))}
                    >
                      {ui('Select all ({0})',cleanupItems.matches.length)}
                    </button>
                    <button
                      type="button"
                      disabled={cleanupDeleting || !cleanupSelected.length}
                      className={button}
                      onClick={() => setCleanupSelected([])}
                    >
                      {ui('Clear')}
                    </button>
                    {cleanupReport.orphanFilesCount > 0 && (
                      <div className="ml-1 flex items-center gap-2">
                        <span className="text-neutral-300">
                          {ui('Include')} {cleanupReport.orphanFilesCount} {cleanupReport.orphanFilesCount===1?ui('stray file'):ui('stray files')}
                        </span>
                        <ToggleSwitch
                          checked={cleanupIncludeOrphans}
                          onChange={setCleanupIncludeOrphans}
                          disabled={cleanupDeleting}
                          label={cleanupReport.orphanFilesCount === 1 ? ui('Include {0} stray file',1) : ui('Include {0} stray files',cleanupReport.orphanFilesCount)}
                        />
                      </div>
                    )}
                    <button type="button" className={poolButton+' ml-auto bg-violet-600'} disabled={cleanupDeleting||!cleanupSelected.length||cleanupIncludeOrphans}
                      onClick={()=>void trashUnused()}>{ui('Move to Trash')} ({cleanupSelected.length})</button>
                    <button
                      type="button"
                      data-testid="shared-cleanup-delete-btn"
                      disabled={
                        cleanupDeleting ||
                        cleanupScanning ||
                        (!cleanupSelected.length && !(cleanupIncludeOrphans && cleanupReport.orphanFilesCount > 0))
                      }
                      onClick={() => void runCleanup()}
                      className={poolButton+' text-red-300'}
                    >
                      <Trash2 size={13} />
                      {cleanupDeleting?ui('Deleting…'):ui('Delete permanently')+' ('+(cleanupSelected.length+(cleanupIncludeOrphans?cleanupReport.orphanFilesCount:0))+' · '+formatBytes(cleanupSelectedBytes)+')'}
                    </button>
                  </div>

                  {cleanupIncludeOrphans&&<div className="rounded-lg border border-amber-700 p-2 text-xs text-amber-200">
                    {ui('Stray files have no catalog entry. They can only be deleted permanently.')}
                    <div className="max-h-24 overflow-auto">{cleanupReport.orphanFiles.map(f=><p key={f.filename} className="break-all">{f.filename} · {formatBytes(f.sizeBytes)}</p>)}</div>
                  </div>}
                  {!!cleanupItems.matches.length&&<PoolSurface<UnusedSharedAsset> compact prefix="cleanup-" scope="cleanup" sortKey={cleanupQuery}
                    view={cleanupView} setView={setCleanupView} items={cleanupItems.matches} groups={cleanupItems.groupNames} busy={cleanupDeleting}
                    selected={cleanupIds} setSelected={setCleanupSelected} open={open} active={!detail&&!cleanupDeleting}
                    badge={asset=>formatBytes(asset.sizeBytes)} location={a=>a.originProjectName} usage={()=>'unassigned'}/>}
                </>
              )}
            </>
          ) : null}
        </section>
      )}

      {/* Filter Bar */}
      <div className="flex flex-col gap-2.5 rounded-xl border border-neutral-800/80 bg-neutral-900/50 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-44 flex-1">
            <Search
              size={14}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500"
            />
            <input
              className="w-full rounded-lg border border-neutral-700/80 bg-neutral-900/90 py-2 pl-9 pr-3 text-sm text-neutral-100 placeholder:text-neutral-500 focus:border-violet-500 focus:outline-none"
              aria-label={ui('Search shared assets')}
              placeholder={ui('Search name, file, model, prompt or project…')}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <select
            aria-label={ui('Filter source project')}
            className={selectStyle}
            value={origin}
            onChange={(e) => { setOrigin(e.target.value); }}
          >
            <option value="all">{ui('All projects')}</option>
            {data?.memberships && !data.usageIncomplete && <option value=":unassigned">{ui('No project')}</option>}
            {projects.map(([id, projectName]) => (
              <option key={id} value={id}>
                {projectName}
              </option>
            ))}
          </select>
          <select
            aria-label={ui('Filter shared asset role')}
            className={selectStyle}
            value={role}
            onChange={(e) => setRole(e.target.value)}
          >
            <option value="all">{ui('All roles')}</option>
            {ASSET_ROLES.map((v) => (
              <option key={v} value={v}>
                {ui(v)}
              </option>
            ))}
          </select>
        </div>

        <PoolControls shared view={view} set={setView} storageKey={storageKey} query={query} scope={{origin,role,kind}}
          restore={(q,s)=>{setQuery(q);setRole(s.role||'all');setKind(s.kind||'all');setOrigin(s.origin||'all');}}/>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div role="group" aria-label={ui('Filter shared media type')} className="flex flex-wrap items-center gap-1.5">
            {KIND_FILTERS.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={kind === item.id}
                onClick={() => setKind(item.id)}
                className={`rounded-lg px-3 py-1 text-xs font-medium transition-colors ${
                  kind === item.id
                    ? 'border border-violet-500/40 bg-violet-500/20 text-violet-200'
                    : 'border border-neutral-800 bg-neutral-950/60 text-neutral-400 hover:text-neutral-200'
                }`}
              >
                {ui(item.label)}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-neutral-400">
              {previewItems.length} {ui('assets ·')} {selected.length} {ui('selected')}
              {matches.length!==previewItems.length&&' · '+ui('{0} locations · {1} selected',matches.length,selection.length)}
            </span>
            <button
              type="button"
              className={button}
              disabled={busy}
              onClick={() =>
                setSelected(
                  matches
                    .filter((a) => a.available)
                    .map((a) => a.id),
                )
              }
            >
              {ui('Select visible')}
            </button>
            <button
              type="button"
              className={button}
              disabled={busy || !selected.length}
              onClick={() => setSelected([])}
            >
              {ui('Clear')}
            </button>
            <button type="button" className={poolButton+(inspecting?' bg-violet-500/20':'')} aria-pressed={inspecting} onClick={()=>setInspecting(!inspecting)}>{ui('Inspector')}</button>
            {attaching&&<button type="button" className={button} onClick={()=>{cancelAttachment.current=true;}}>{ui('Stop after this batch')}</button>}
            {destination?.binId&&<span className="text-xs text-violet-200">{ui('Destination')} · {destination.label}</span>}
            {selected.length>0&&<button type="button" className={button} disabled={busy} onClick={()=>{
              visibility.setHiddenFor(selected,!visibility.showing);setSelected([]);
            }}>{visibility.showing?ui('Unhide selected'):ui('Hide selected')}</button>}
            {selected.length>0&&<button type="button" className={button+' text-red-300'} disabled={busy || data?.usageIncomplete}
              onClick={()=>void removeMasters(selected)}><Trash2 size={14}/>{ui('Move to Trash')}</button>}
            {selected.length>0&&!data?.usageIncomplete&&<button type="button" className={button+' text-red-200'} disabled={busy}
              onClick={()=>void removeMasters(selected,true)}>{ui('Delete permanently')}</button>}
            <button
              type="button"
              className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-violet-500 disabled:opacity-40"
              disabled={busy || !selected.length}
              onClick={() => void attach(selected)}
            >
              {ui('Add to project (')}{selected.length})
            </button>
          </div>
        </div>
      </div>

      {data?.warnings?.length ? (
        <p role="alert" className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
          {data.warnings.join(' · ')}
        </p>
      ) : null}
      <LibraryFeedback error={error} status={status} dismiss={()=>{setError('');setStatus('');}}
            reload={busy?undefined:()=>void load()}/>

      {!data ? (
        <p className="p-10 text-center text-sm text-neutral-400">
          {busy ? ui('Indexing asset library…') : ui('No library data')}
        </p>
      ) : !matches.length ? (
        <p className="rounded-2xl border border-dashed border-neutral-800 p-10 text-center text-sm text-neutral-400">
          {ui('No matching assets.')}
        </p>
      ) : (
        <div className={inspecting?'grid min-w-0 items-start gap-3 xl:grid-cols-[minmax(0,1fr)_262px]':'min-w-0'}>
        <PoolSurface<SharedRow> setView={setView} scope="shared" items={matches} groups={groupNames} sortKey={JSON.stringify([query,origin,kind,role,visibility.showing,view])} view={view}
          projectId={projectId} assetKey={row=>masterOf(row).id}
          deleteAssets={rows=>void removeMasters(rows.map(row=>masterOf(row).id),false,true)}
          selected={selectedIds} setSelected={setSelected} busy={busy} open={row=>open(masterOf(row))} active={!detail&&!cleanupOpen&&!folderReview}
          canChoose={a=>a.available} location={a=>String(byId.get(a.id)?.values.path||byId.get(a.id)?.projects?.join(' · ')||'')}
          usage={a=>byId.get(a.id)?.usage} render={row=>{
            const a=masterOf(row);
            const isSelected = selectedIds.has(row.id);
            const inProject = data.memberships?.[a.id]?.includes(projectId) || isInProject(a,projectId,localAttachedIds);
            const memberCount=data.memberships?.[a.id]?.length || 0;
            return (
              <article
                key={a.id}
                className={`group relative flex flex-col overflow-hidden rounded-xl border bg-neutral-900/80 transition-all hover:border-neutral-600 ${
                  isSelected ? 'border-violet-400 ring-1 ring-violet-400/50' : 'border-neutral-800'
                }`}
              >
                <div className="relative">
                  <SelectionToggle
                    className="absolute left-2.5 top-2.5 z-10 shadow-md"
                    label={ui('Select') + ' ' + row.name}
                    checked={isSelected}
                    disabled={busy || !a.available}
                    onChange={(next) =>
                      setSelected((s) => (next ? [...s, row.id] : s.filter((id) => id !== row.id)))
                    }
                  />
                  {(inProject || memberCount>0) && (
                    <span className="pointer-events-none absolute right-2.5 top-2.5 z-10 inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-950/85 px-2 py-0.5 text-[10px] font-medium text-emerald-200 backdrop-blur-sm">
                      <Check size={10} />
                      {inProject ? ui('In project') : ui('In {0} projects',memberCount)}
                    </span>
                  )}
                  {a.available && (
                    <RevealInFinder
                      compact
                      projectId={projectId}
                      url={a.url}
                      className="absolute bottom-2 left-2 z-10 flex h-7 w-7 items-center justify-center rounded-md border border-neutral-700/80 bg-black/75 text-neutral-200 shadow-md backdrop-blur-sm hover:border-violet-400 hover:text-violet-200"
                    />
                  )}
                  <button
                    type="button"
                    className="block w-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-400"
                    aria-label={ui('Preview') + ' ' + row.name}
                    data-pool-open onClick={() => open(a)}
                  >
                    <MediaThumbnail poolSize={view.size}
                      url={a.url}
                      type={a.kind}
                      alt={row.name}
                      duration={a.metadata?.duration}
                      className="aspect-video w-full [&_img]:object-contain [&_video]:object-contain"
                    />
                  </button>
                  <button type="button" onClick={()=>open(a)} aria-label={ui('Open {0}',row.name)}
                    className="absolute bottom-2 right-2 grid h-9 w-9 place-items-center rounded-lg bg-black/70 text-white hover:bg-violet-600">
                    <Maximize2 size={14}/>
                  </button>
                </div>

                <div className="flex flex-1 flex-col gap-2 p-3 text-xs">
                  <button type="button" className="text-left" data-pool-open onClick={() => open(a)}>
                    <p className="truncate text-sm font-medium text-neutral-100" title={row.name}>
                      {row.name}
                    </p>
                    <p className="mt-0.5 truncate text-neutral-400">
                      {row.memberProject?byId.get(row.id)?.values.path:a.originProjectName} · {a.role}
                    </p>
                    <p className="truncate text-[11px] tabular-nums text-neutral-400">
                      {ui(a.kind)} · {uiDate(a.createdAt)}
                    </p>
                  </button>

                  {a.tags.length > 0 && (
                    <div className="flex h-5 gap-1 overflow-hidden [&>span]:truncate">
                      {a.tags.slice(0, 3).map((tag) => (
                        <span
                          key={tag}
                          className="rounded-md bg-neutral-800/90 px-1.5 py-0.5 text-[11px] text-neutral-300"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-1">
                    <button type="button" className={button} onClick={()=>{clearMasters(new Set([a.id]));visibility.toggle(a.id);}}>{visibility.showing?ui('Unhide'):ui('Hide')}</button>
                    <button type="button" className={button+' text-red-300'} disabled={busy || data.usageIncomplete} onClick={()=>void removeMasters([a.id])}>{ui('Move to Trash')}</button>
                  </div>
                  <button
                    type="button"
                    className="mt-auto inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-violet-500/20 px-2.5 py-2 text-xs font-medium text-violet-200 hover:bg-violet-500/30 disabled:opacity-40"
                    disabled={!a.available || busy}
                    onClick={() => void attach([a.id])}
                  >
                    {a.available ? (
                      <>
                        <Plus size={13} />
                        {ui('Add to project')}
                      </>
                    ) : (
                      ui('Source not saved locally')
                    )}
                  </button>
                </div>
              </article>
            );
          }}/>
        {inspecting&&(inspected?<PoolInspector asset={inspected.asset} open={()=>open(masterOf(inspected.asset))} close={()=>setInspecting(false)}
          projects={inspected.projects} where={String(inspected.values.path||'')} usage={inspected.usage} highlight={view.prompt||query}/>
          :<p className="p-3 text-xs text-neutral-400">{ui('Select one item to inspect its media and prompts.')}</p>)}
        </div>
      )}

      {detail && (
        <AssetPreviewModal
          projectId={projectId}
          asset={detail}
          assets={previewItems}
          onSelectAsset={(next) => open(next as SharedAsset)}
          onClose={() => setDetail(null)}
          busy={busy}
          error={error}
          onReload={() => void load()}
          originLabel={detail.originProjectName}
          technicalText={technical(detail)}
          name={name}
          onNameChange={setName}
          role={editRole}
          onRoleChange={setEditRole}
          tags={tags}
          onTagsChange={setTags}
          saveLabel="Save shared details"
          onSave={(event) => void saveDetail(event)}
          deleteLabel={ui('Move to Trash')} onDelete={data?.usageIncomplete ? undefined : ()=>void removeMasters([detail.id])}
          renderActions={() => (
            <>
              <RevealInFinder projectId={projectId} url={detail.url} className={button}/>
              <button
                type="button"
                disabled={!detail.available || busy}
                onClick={() => void attach([detail.id])}
                className="rounded-lg bg-violet-600 px-3 py-2 text-xs font-medium text-white hover:bg-violet-500 disabled:opacity-40"
              >
                {detail.available ? ui('Add to project') : ui('Source not saved locally')}
              </button>
              <a
                className="rounded-lg bg-neutral-800 px-3 py-2 text-xs text-neutral-200 hover:bg-neutral-700"
                href={`/api/download?url=${encodeURIComponent(detail.url)}&filename=${encodeURIComponent(
                  detail.name.includes('.')
                    ? detail.name
                    : `${detail.name}.${detail.url.split('?')[0].split('.').pop() || detail.kind}`,
                )}`}
              >
                {ui('Download')}
              </a>
            </>
          )}
        />
      )}
    </div>
  );

  if (inline) return content;
  return (
    <dialog
      ref={dialog}
      className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-24px)] max-w-5xl overflow-auto rounded-2xl border border-neutral-700 bg-neutral-950 p-4 text-neutral-100 shadow-2xl backdrop:bg-black/80 sm:p-5"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy && !detail) onClose?.();
      }}
      aria-label={ui('Shared Asset Library')}
    >
      {content}
    </dialog>
  );
}
