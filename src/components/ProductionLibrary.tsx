import {PoolLinks} from './pool/PoolLinks';
import {PoolRecovery} from './pool/PoolRecovery';
import {PoolRemovalReview,type RemovalPlan} from './pool/PoolRemovalReview';
import {checkPoolDrafts,moveToTrash,purgePool,trashNotice} from '../lib/poolRecovery';
import {resolveMediaInstruction,type AgentSearch} from '../lib/mediaPoolAgent';
import {applyMediaFilter} from '../models/mediaPoolAgent';
import {putPoolClipboard,usePoolClipboard,type PlanSeed} from '../lib/mediaPoolExchange';
import {PoolControls,usePoolView} from './pool/PoolControls';
import {PoolInspector,usePoolUsage} from './pool/PoolInspector';
import {PoolSurface} from './pool/PoolSurface';
import {filterPool,formatPoolBytes,indexAsset} from '../models/mediaPoolView';
import {generationPrompt} from '../models/assetPrompt';
import {poolDesktop,finderAvailable,chooseFinderMedia} from '../lib/mediaPoolDesktop';
import {PoolExport,type ExportPlan} from './pool/PoolExport';
import {isMediaDrop,mediaAccept,pickedMedia,readMediaDrop,type PoolInput} from '../lib/mediaPoolImport';
import {importPoolFiles,poolPost,usePoolImport,clearPoolImport,releaseFinderMedia} from '../lib/mediaPoolQueue';
import {binIndex,type PoolEdit} from '../models/mediaBins';
import {PoolBins,poolButton,rootLabel} from './pool/PoolBins';
import {PoolImportReview,PoolJob} from './pool/PoolImport';
import {workspaceDialog} from '../ui/workspaceDialog';
import {useVisibleAssetSelection} from '../lib/useVisibleAssetSelection';
import {useAgentTools} from './agent/agentBridge';
import {ui,uiDate} from '../i18n';
import {LibraryFeedback} from '../ui/LibraryFeedback';
import {notifyLibraryChanged, useLibraryRevision} from '../lib/libraryEvents';
import {confirmLibraryDelete, deleteLibraryAssets, deletionStatus} from '../ui/libraryDelete';
import {useHiddenAssets} from '../ui/useHiddenAssets';
import { ProjectAssetManager } from './ProjectAssetManager';
import { SharedLibraryPicker } from './SharedLibraryPicker';
import type { ResultRemixRole } from '../models/resultRemix';
import {assetDate} from '../models/librarySort';
import { SelectionToggle } from '../ui/ToggleSwitch';
import { localImage } from './workshop/designRender';
import { MAX_SOURCES } from '../models/workshopDesign';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CircleHelp,PanelLeft,
  Download,
  Upload,
  Trash2,
  Search,
  Maximize2,
  Sparkles,
  RefreshCw,
  Send,
  Eye,
  EyeOff,
  Frame,
  FolderSync,
} from 'lucide-react';
import {CinemaReference} from './bloodshot/CinemaReference';
import { ASSET_ROLES, bundleAssetIds, studioAssetIds, type ProductionAsset, type ProductionLibrary as LibraryData } from '../models/assets';
import { RevealInFinder } from './RevealInFinder';
import type { GenerationLog } from '../types';
import { MediaThumbnail } from './MediaThumbnail';
import { AssetPreviewModal } from './AssetPreviewModal';

type Props = {
  onSketch?: (ids: string[]) => void;
  projectId: string;
  projectName?: string;
  logs: GenerationLog[];
  onRemix?: (log: GenerationLog, url: string, role: ResultRemixRole, video?: HTMLVideoElement | null) => void;
  onRegenerate?: (log: GenerationLog) => void;
  onUseVideoFrame?: (url: string, time: number) => void;
  onUse: (asset: ProductionAsset, action: 'animate' | 'reference' | 'input' | 'send' | 'edit') => void;
  onHistoryChanged: (logs: GenerationLog[], changedIds: string[]) => void;
};

const inputStyle =
  'w-full rounded-lg border border-neutral-700/80 bg-neutral-900/90 px-3 py-2 text-sm text-neutral-100 placeholder:text-neutral-500 focus:border-violet-500 focus:outline-none';
const selectStyle =
  'rounded-lg border border-neutral-700/80 bg-neutral-900/90 px-2.5 py-2 text-xs text-neutral-200 focus:border-violet-500 focus:outline-none';

const KIND_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'image', label: 'Images' },
  { id: 'video', label: 'Video' },
  { id: 'audio', label: 'Audio' },
  { id: 'archive', label: '3D' },
] as const;

const cardAction = 'inline-flex min-h-8 min-w-8 items-center justify-center rounded-lg text-neutral-300 hover:bg-neutral-800 disabled:opacity-35';
export function ProductionLibrary({
  onSketch,
  projectId,
  projectName,
  logs,
  onRemix,
  onRegenerate,
  onUse,
  onUseVideoFrame,
  onHistoryChanged,
}: Props) {
  const visibility=useHiddenAssets(projectId);
  const [scope, setScope] = useState<'project' | 'shared'>('project');
  const clipboard=usePoolClipboard();
  const [agentSeed,setAgentSeed]=useState<AgentSearch>();
  const [agentSelection,setAgentSelection]=useState<AgentSearch>();
  const [planSeed,seedExchange]=useState<PlanSeed>();
  const [manageIds, setManageIds] = useState<string[] | null>(null);
  const [data, setData] = useState<LibraryData | null>(null);
  const [error, setError] = useState('');
  const [saving,setBusy]=useState(false);
  const importJob=usePoolImport(projectId);
  const [scanning,setScanning]=useState(false);
  const busy=!!(saving||importJob?.running||scanning);
  const [links,setLinks]=useState(false);
  const [recovery,setRecovery]=useState<'trash'|'removed'>();
  const [removal,setRemoval]=useState<RemovalPlan>();
  const [more,setMore]=useState(false);
  const [undoStatus,allowUndo]=useState('');
  const [exportPlan,setExportPlan]=useState<ExportPlan|null>(null);
  const [review,setReview]=useState<{input:PoolInput;binId:string;revision:number}|null>(null);
  const [bin,setBin]=useState(()=>{try{return localStorage.getItem('mediakie-pool:'+projectId)||'';}catch{return '';}});
  const [collection,setCollection]=useState('');
  const [recursive,setRecursive]=useState(true);
  const [showBins,setShowBins]=useState(true);
  const tree=useMemo(()=>binIndex(data?.bins),[data?.bins]);
  const binId=tree.byId.has(bin)?bin:'';
  const folderInput=useRef<HTMLInputElement>(null);
  const dragged=useRef<string[]>([]);
  const [importError,setImportError] = useState('');
  const [status,setStatus]=useState('');
  const revision=useLibraryRevision(projectId);
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState('all');
  const [role, setRole] = useState('all');
  const [source, setSource] = useState('all');
  const storageKey='mediakie:pool:'+projectId;
  const [view,setView]=usePoolView(storageKey,(data?.assets.length??0)>=24?136:184);
  const [inspecting,setInspecting]=useState(false);
  const [dragActive, setDragActive] = useState(false);
  const bundleUsedIds = useMemo(()=>bundleAssetIds(data?.studio),[data?.studio]);
  const studioUsedIds = useMemo(() => new Set(studioAssetIds(data?.studio)), [data?.studio]);
  const [detail, setDetail] = useState<ProductionAsset | null>(null);
  const [name, setName] = useState('');
  const [editRole, setEditRole] = useState<ProductionAsset['role']>('other');
  const [tags, setTags] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const mounted = useRef(true);
  const operation = useRef(false);
  const loadCounter = useRef(0);
  const base = `/api/projects/${encodeURIComponent(projectId)}`;
  const logSignature = JSON.stringify(logs.map((l) => [l.id, l.status, l.completedAt, l.mediaUrl, l.mediaUrls]));

  const request = async (route: string, options?: RequestInit) => {
    const response = await fetch(base + route, options);
    const body = await response.json();
    if (!response.ok) throw Object.assign(new Error(body.error || 'Library request failed'), {status:response.status});
    return body;
  };

  const load = async () => {
    const token = ++loadCounter.current;
    try {
      const next = await request('/production');
      if (mounted.current && token === loadCounter.current) {
        setData(next);
        const current=new Set(next.assets.map((a:ProductionAsset)=>a.id));
        setDetail(asset=>asset&&current.has(asset.id)?asset:null);
        setError('');
      }
    } catch (e: any) {
      if (mounted.current && token === loadCounter.current) setError(e.message);
    }
  };

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (!operation.current) void load();
  }, [projectId, logSignature, revision]);

  const mutate = async (task: () => Promise<LibraryData>) => {
    if (operation.current) return false;
    operation.current = true;
    setImportError('');
    setStatus('');
    setBusy(true);
    setError('');
    ++loadCounter.current;
    try {
      const next = await task();
      notifyLibraryChanged(projectId);
      if (mounted.current) {
        setData(next);
      }
      return true;
    } catch (e: any) {
      if (mounted.current) setError(e.message);
      return false;
    } finally {
      operation.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  const open = (asset: ProductionAsset) => {
    if (!detail) previousFocus.current = document.activeElement as HTMLElement;
    setDetail(asset);
    setName(asset.name);
    setEditRole(asset.role);
    setTags(asset.tags.join(', '));
  };

  useEffect(() => {
    if (!detail) previousFocus.current?.focus();
  }, [detail]);

  const editPool=async(edit:PoolEdit)=>mutate(()=>poolPost(base,'edit',{...edit,revision:data?.revision}));
  const navigateBin=(id:string,group='')=>{
    setBin(id);
    setCollection(group);
    setSelected([]);
    try{localStorage.setItem('mediakie-pool:'+projectId,id);}catch{}
  };
  const importFiles=async(source:File[]|DataTransfer|'finder',target=binId)=>{
    if(!data||busy||operation.current)return;
    setScanning(true);
    setError('');setImportError('');setStatus('');
    try{
      let input:PoolInput;
      if(source==='finder'){
        const ticket=await chooseFinderMedia();
        if(!ticket)return;
        input=await poolPost(base,'finder',{ticket});
      }else input=Array.isArray(source)?pickedMedia(source):await readMediaDrop(source);
      if(!mounted.current){releaseFinderMedia(projectId,input.files);return;}
      if(input.folders.length||input.unreadable.length||input.files.length>10||source==='finder'&&input.files.length){
        setReview({input,binId:target,revision:data.revision});
      }else if(input.files.length){
        clearPoolImport(projectId);
        navigateBin(target);
        void importPoolFiles(projectId,target,data.revision,input);
      }else setImportError(ui('No readable files found.'));
    }catch(e:any){if(mounted.current)setImportError(ui(e.message||String(e)));}
    finally{
      if(mounted.current)setScanning(false);
      if(fileInput.current)fileInput.current.value='';
      if(folderInput.current)folderInput.current.value='';
    }
  };

  const reviewRemoval=(ids:string[],action:RemovalPlan['action'])=>{
    if(!data||busy||operation.current||!ids.length)return;
    const wanted=new Set(ids);
    const items=data.assets.filter(a=>wanted.has(a.id));
    if(items.length!==wanted.size){setError(ui('Selection has changed. Refresh the library.'));return;}
    setRemoval({items,action,revision:data.revision});
  };
  const remove = async (ids: string[],reviewed=false) => {
    if(ids.length>1&&!reviewed){reviewRemoval(ids,'remove');return;}
    if(ids.some(id=>bundleUsedIds.has(id))){
      setError(ui('Selection includes media saved in a Shooting bundle.'));
      return;
    }
    if(!data||!ids.length||busy)return;
    try{checkPoolDrafts();}catch(e:any){setError(e.message);return;}
    const idSet=new Set(ids);
    const scope=reviewed?'project':await confirmLibraryDelete('project',data.assets.filter(a=>idSet.has(a.id)).map(a=>a.name));
    if(!scope)return;
    const ok = await mutate(async () => {
      checkPoolDrafts();
      const next=await deleteLibraryAssets(projectId,'project',ids,scope,data);
      if(mounted.current){
        onHistoryChanged(next.logs,next.changedLogIds);
        const notice=deletionStatus(next);
        setStatus(notice);allowUndo(notice);
      }
      return next;
    });
    if (ok) setDetail(null);
  };

  const discard=async(ids:string[],permanent=false,from:'toolbar'|'review'|'context'='toolbar')=>{
    if(!data||busy||!ids.length||operation.current)return;
    if(ids.length>1&&from==='toolbar'){reviewRemoval(ids,permanent?'purge':'trash');return;}
    const idSet=new Set(ids);
    const items=data.assets.filter(a=>idSet.has(a.id));
    if(items.length!==idSet.size)return;
    operation.current=true;setBusy(true);setError('');setStatus('');setDetail(null);
    try{
      const result=permanent?await purgePool(base,'project',items,data.revision):
        await moveToTrash(base,'project',items,data.revision,from!=='toolbar');
      if(!result)return;
      setStatus(permanent?result:trashNotice(result,items.length));
      setSelected(prev=>from==='context'?prev.filter(id=>!idSet.has(id)):[]);
      notifyLibraryChanged(projectId);await load();
    }catch(e:any){setError(ui(e.message));}
    finally{operation.current=false;setBusy(false);}
  };

  const exportSelected = async (ids: string[]) => {
    if (operation.current) return;
    operation.current = true;
    setBusy(true);
    setError('');
    try {
      const response = await fetch(base + '/assets/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ assetIds: ids, revision:data?.revision,prepare:true }),
      });
      if (!response.ok) {
        const body = await response.json();
        throw new Error(body.error || 'Export failed');
      }
      const {ticket}=await response.json();
      const link = document.createElement('a');
      link.href = base+'/pool/download/'+encodeURIComponent(ticket);
      link.download = 'selected-assets.zip';
      document.body.appendChild(link);link.click();link.remove();
    } catch (e: any) {
      if (mounted.current) setError(e.message);
    } finally {
      operation.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!data || !detail) return;
    const ok = await mutate(() =>
      request(`/assets/${encodeURIComponent(detail.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          revision: data.revision,
          name,
          role: editRole,
          tags: tags
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean),
        }),
      }),
    );
    if (ok) setDetail(null);
  };

  const logsById=useMemo(()=>new Map(logs.map(l=>[l.id,l])),[logs]);
  const usageEnabled=scope==='project'&&(inspecting||view.list||!!view.usage||['usage','project'].includes(view.group)||[view.primary,view.secondary].some(k=>k==='uses'||k==='usage'));
  const usage=usePoolUsage(projectId,data,usageEnabled,revision);
  const indexed=useMemo(()=>data?.assets.map(a=>indexAsset(a,{
    folder:tree.label(a.binId??''),folderDate:tree.byId.get(a.binId??'')?.createdAt,
    ...usage.entries.get(a.id),log:logsById.get(a.generationLogId??'')
  }))??[],[data,tree,logsById,usage.entries]);
  const groupIds=useMemo(()=>new Set(data?.collections?.find(c=>c.id===collection)?.assetIds),[collection,data?.collections]);
  const inBin=(asset:ProductionAsset)=>collection?collection==='keep'?asset.keep:groupIds.has(asset.id)
    :recursive?(!binId||tree.path(asset.binId??'').some(b=>b.id===binId)):(asset.binId??'')===binId;
  const sortKey=JSON.stringify([view.primary,view.desc,view.secondary,view.secondaryDesc,view.group,binId,collection,recursive,kind,role,source,visibility.showing,search,view.name,view.prompt,view.tag,view.usage,view.start,view.end,view.part,view.promptPresence,view.any,view.model]);
  const {matches,groupNames}=useMemo(()=>filterPool(indexed,search,view,asset=>
    !!inBin(asset)&&visibility.matches(asset.id)&&(kind==='all'||asset.kind===kind)&&
    (role==='all'||asset.role===role)&&(source==='all'||asset.source===source)),
    [indexed,view,search,visibility.hidden,visibility.showing,kind,role,source,groupIds,binId,collection,recursive]);
  const [selected,setSelected,selectedIds] = useVisibleAssetSelection(matches);
  const inspected=inspecting&&selected.length===1?matches.find(a=>a.id===selected[0]):undefined;
  const inspectedLog=inspected&&logsById.get(inspected.generationLogId??'');
  const inspectedUsage=inspected&&usage.entries.get(inspected.id);
  const placeBefore=(before:string)=>{
    if(!dragged.current.length||dragged.current.includes(before))return;
    void editPool({action:'order',assetIds:dragged.current,before});
  };

  const paste=async()=>{
    if(!clipboard||!data||busy||collection)return;
    if(clipboard.sourceId!==projectId){
      seedExchange({...clipboard,targetId:projectId,targetRevision:data.revision,targetBinId:binId});
      setManageIds(clipboard.assetIds);
      return;
    }
    if(data.revision!==clipboard.revision){setError(ui('Selection has changed. Refresh the library.'));return;}
    const {assetIds}=clipboard;
    const ids=new Set(assetIds);
    const items=data.assets.filter(a=>ids.has(a.id));
    if(items.length!==ids.size){setError(ui('Selection has changed. Refresh the library.'));return;}
    const size=items.every(a=>a.metadata.bytes!=null)?formatPoolBytes(items.reduce((n,a)=>n+a.metadata.bytes!,0)):ui('Unknown');
    const label=tree.label(binId)||rootLabel();
    const move=clipboard.action==='move';
    if(!await workspaceDialog(move?'Move to bin':'Duplicate as independent copy',
      move?ui('Move {0} items to {1}?',items.length,label):ui('Create {0} independent files in {1}? Estimated size {2}.',items.length,label,size),
      move?'Move':'Duplicate'))return;
    const ok=move?await editPool({action:'move',assetIds,binId}):
      await mutate(()=>poolPost(base,'duplicate',{assetIds,binId,revision:data.revision}));
    if(ok){putPoolClipboard();navigateBin(binId);}
  };
  const shortcut=(key:string,ids:string[])=>{
    if(!data||busy)return;
    if(key==='v'){void paste();return;}
    if(key==='remove'){void discard(ids);return;}
    putPoolClipboard({sourceId:projectId,action:key==='x'?'move':'copy',assetIds:ids,revision:data.revision,sourceBinId:collection?'':binId});
    setStatus(ui('Ready to paste {0} items. The source is unchanged.',ids.length));
  };
  const moveToBin=async()=>{
    const target=await workspaceDialog('Move to bin',ui('{0} selected',selected.length),'Move',undefined,'Cancel',{
      label:'Destination',items:[['',rootLabel()],...Array.from(tree.byId.keys(),id=>[id,tree.label(id)] as [string,string])]});
    if(target!==null)await editPool({action:'move',assetIds:selected,binId:target});
  };
  const collect=async()=>{
    const name=await workspaceDialog('Add to collection',ui('{0} selected',selected.length),'Add',{value:'',label:'Collection name'});
    if(name)await editPool({action:'collection',assetIds:selected,name});
  };
  const allProtected=!!selected.length&&data?.assets.filter(a=>selectedIds.has(a.id)).every(a=>a.keep);
  const toggle = (id: string) =>
    setSelected((ids) => (ids.includes(id) ? ids.filter((a) => a !== id) : [...ids, id]));

  const technical = (asset: ProductionAsset) =>
    [
      asset.metadata.mimeType,
      asset.metadata.bytes != null ? `${(asset.metadata.bytes / 1024 / 1024).toFixed(2)} MB` : null,
      asset.metadata.width && asset.metadata.height
        ? `${asset.metadata.width} × ${asset.metadata.height}`
        : null,
      asset.metadata.duration != null ? `${asset.metadata.duration.toFixed(2)} s` : null,
    ]
      .filter(Boolean)
      .join(' · ');

  const attachedGlobalIds = (data?.assets || [])
    .map((asset) => asset.globalAssetId || asset.id)
    .filter(Boolean);

  const canSketch=!busy&&!!selected.length&&selected.length<=MAX_SOURCES&&selected.every(id=>data?.assets.some(a=>a.id===id&&localImage(a)));
  const agentMedia=async(value:unknown,shared?:{ids:string[];memberships?:Record<string,string[]>;origin:string})=>{
    if(!data||busy||operation.current)return;
    setScanning(true);setError('');setStatus('');
    try{
      const prepared=await resolveMediaInstruction(String(value),{project:projectId,revision:data.revision,
        selected:shared?.ids??selected,shared:!!shared,memberships:shared?.memberships,origin:shared?.origin});
      if(!prepared||!mounted.current)return;
      const {search:result,plan}=prepared;
      if(plan||result.sourceId!==projectId){
        setAgentSeed(result);seedExchange(plan);setManageIds(result.request.action==='find'?[]:result.ids);
        return;
      }
      setScope('project');visibility.setShowing(false);navigateBin(result.binId);
      setKind(result.request.kind);setRole('all');setSource('all');setSearch(result.request.query);setRecursive(true);
      setView(v=>applyMediaFilter(v,result.request));
      if(result.request.action==='select')setAgentSelection(result);
    }catch(e:any){if(mounted.current){setError(ui(e.message));if(shared)setScope('project');}}
    finally{if(mounted.current)setScanning(false);}
  };
  useEffect(()=>{
    if(!agentSelection||!data)return;
    if(agentSelection.revision!==data.revision){setAgentSelection(undefined);setError(ui('Selection has changed. Refresh the library.'));return;}
    if(agentSelection.request.filter.usage&&usage.loading)return;
    const ids=new Set(agentSelection.ids);
    setSelected(matches.filter(a=>ids.has(a.id)).map(a=>a.id));setAgentSelection(undefined);
  },[agentSelection,data,matches,usage.loading]);
  useAgentTools(scope==='project'?{
    blocked:!!(busy||detail||manageIds||review||exportPlan||recovery||removal||links),revision:[data,selected,sortKey,view,visibility.hidden],
    label:ui('Project library'),summary:ui('{0} assets · {1} selected',matches.length,selected.length),
    actions:{
      ...(data&&{poolFind:agentMedia,poolSelect:agentMedia,poolMove:agentMedia,poolCopy:agentMedia}),
      search:value=>{setSearch(String(value));},
      ...(search&&{clearSearch:()=>{setSearch('');}}),
      ...(onSketch&&canSketch&&{sketchSelection:()=>onSketch(selected)}),
      ...(matches.length>0&&{selectAll:()=>setSelected(matches.map(a=>a.id))}),
      ...(selected.length>0&&{clearSelection:()=>setSelected([])}),
    },
  }:undefined);
  const detailLog = detail?.generationLogId ? logsById.get(detail.generationLogId) : undefined;

  // WKWebView may release a fast drag as soon as it enters a child.
  // Advertise the same operation on dragenter and dragover.
  const canDrop=!!data&&!busy&&!detail&&!manageIds&&!links&&!review&&!recovery&&!removal&&!exportPlan;
  const acceptDrop=(event:React.DragEvent)=>{
    if(scope!=='project'||!isMediaDrop(event.dataTransfer))return;
    event.preventDefault();
    event.dataTransfer.dropEffect=canDrop?'copy':'none';
    setDragActive(canDrop);
  };
  return (
    <section aria-label={ui('Production library')}
      className={'min-h-[68vh] space-y-2 rounded-2xl '+(dragActive?'ring-2 ring-violet-500 bg-violet-500/5':'')}
      onDragEnter={acceptDrop} onDragOver={acceptDrop}
      onDragLeave={event=>{
        if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) setDragActive(false);
      }}
      onDrop={event=>{
        setDragActive(false);
        if (scope!=='project'||!isMediaDrop(event.dataTransfer)) return;
        event.preventDefault();
        if (canDrop) void importFiles(event.dataTransfer);
      }}>
      {/* Scope Switcher Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-800/80 pb-2">
        <nav
          aria-label={ui('Library scope')}
          className="inline-flex rounded-xl border border-neutral-800 bg-neutral-900/70 p-1"
        >
          {(['project', 'shared'] as const).map((value) => (
            <button
              key={value}
              type="button"
              className={`rounded-lg px-4 py-1.5 text-sm font-medium transition-colors ${
                scope === value
                  ? 'bg-violet-600 text-white shadow-sm'
                  : 'text-neutral-400 hover:text-neutral-200'
              }`}
              aria-pressed={scope === value}
              onClick={() => {
                if (value === scope) return;
                setDragActive(false);
                setSelected([]);
                setScope(value);
                if (value === 'project') void load();
              }}
            >
              {value === 'shared' ? ui('All projects') : ui('This project')}
            </button>
          ))}
        </nav>
        {projectName&&<span className="mr-auto max-w-56 truncate text-sm font-semibold text-neutral-200" title={projectName}>{projectName}</span>}

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={poolButton} disabled={busy||!data} onClick={()=>setRecovery('trash')}><Trash2 size={14}/>{ui('Trash')}</button>
          {scope === 'project' && (
            <button
              type="button"
              data-testid="library-manage-assets"
              disabled={busy || !data}
              onClick={() => setManageIds(selected)}
              className="inline-flex items-center gap-2 rounded-lg border border-violet-500/50 bg-violet-500/10 px-3 py-2 text-xs font-medium text-violet-200 hover:bg-violet-500/20 disabled:opacity-40"
            >
              <FolderSync size={15} />
              {ui('Manage assets')}{selected.length > 0 && ' (' + selected.length + ')'}
            </button>
          )}
          <span className="text-xs text-neutral-500">
            {scope === 'project'
              ? data && matches.length!==data.assets.length
                ? ui('Showing {0} of {1} project assets',matches.length,data.assets.length)
                : (matches.length === 1 ? ui('{0} asset in project',matches.length) : ui('{0} assets in project',matches.length))
              : ui('Master catalog across all projects')}
          </span>
        </div>
      </div>

      {links&&data&&<PoolLinks projectId={projectId} data={data} binId={binId} reload={load} close={()=>setLinks(false)}/>}
      {recovery&&data&&<PoolRecovery projectId={projectId} data={data} close={()=>setRecovery(undefined)} recent={recovery==='removed'}/>}
      {removal&&data&&<PoolRemovalReview projectId={projectId} data={data} plan={removal} close={()=>setRemoval(undefined)}
        apply={ids=>{
          setRemoval(undefined);
          if(removal.revision!==data.revision){setError(ui('Selection has changed. Refresh the library.'));return;}
          if(removal.action==='remove')void remove(ids,true);
          else void discard(ids,removal.action==='purge','review');
        }}/>}
      {manageIds && <ProjectAssetManager
        projectId={projectId}
        initialAssetIds={manageIds} initialPlan={planSeed} initialSearch={agentSeed}
        onClose={()=>{setManageIds(null);seedExchange(undefined);setAgentSeed(undefined);}}
        onChanged={() => setSelected([])}
      />}

      {scope === 'shared' ? (
        <SharedLibraryPicker
          projectId={projectId}
          inline onAgent={agentMedia}
          destination={{binId,revision:data?.revision,label:tree.label(binId)||rootLabel()}}
          attachedIds={attachedGlobalIds}
          onAttached={next=>{++loadCounter.current;setData(next);}}
          onHistoryChanged={onHistoryChanged}
        />
      ) : (
        <div className="space-y-2">
          {exportPlan&&<PoolExport base={base} plan={exportPlan} onClose={status=>{setExportPlan(null);if(status)setStatus(status);}}/>}
          {review&&data&&<PoolImportReview data={data} input={review.input} destination={[projectName,tree.label(review.binId)||rootLabel()].filter(Boolean).join(' / ')}
            stale={review.revision!==data.revision}
            onClose={()=>{releaseFinderMedia(projectId,review.input.files);setReview(null);}}
            onConfirm={(input,skip)=>{
              const selectedFiles=new Set(input.files.map(row=>row.file));
              releaseFinderMedia(projectId,review.input.files.filter(row=>!selectedFiles.has(row.file)));
              setReview(null);navigateBin(review.binId);
              void importPoolFiles(projectId,review.binId,review.revision,input,skip);
            }}/>}
          {/* Filter & Action Toolbar */}
          <div className="flex flex-col gap-1.5 rounded-xl border border-neutral-800/80 bg-neutral-900/50 p-2">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInput}
                type="file"
                multiple
                accept={mediaAccept}
                className="hidden"
                onChange={(e) => void importFiles(Array.from(e.target.files || []))}
              />
              <button
                type="button"
                disabled={busy || !data}
                data-tip={ui('Drop files or folders from Finder')}
                onClick={() => fileInput.current?.click()}
                className="inline-flex items-center gap-2 rounded-lg bg-violet-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-violet-500 disabled:opacity-40"
              >
                <Upload size={15} />
                {busy ? ui('Saving…') : ui('Import media')}
              </button>

              <input ref={folderInput} type="file" className="hidden" multiple {...{webkitdirectory:''}}
                onChange={e=>void importFiles(Array.from(e.target.files||[]))}/>
              <button type="button" className={poolButton} disabled={busy||!data} onClick={()=>folderInput.current?.click()}>{ui('Import folder')}</button>
              {(poolDesktop()||!!data?.linkedFolders?.length)&&<button type="button" className={poolButton} disabled={busy||!data} onClick={()=>setLinks(true)}>
                {data?.linkedFolders?.length?ui('External folders')+' ('+data.linkedFolders.length+')':ui('Link external folder')}
              </button>}
              <button type="button" className={poolButton+(showBins?' bg-violet-500/15 text-violet-200':'')} aria-label={ui('Bins')} title={ui('Bins')} aria-pressed={showBins} onClick={()=>setShowBins(!showBins)}><PanelLeft size={16}/></button>
              <button type="button" aria-pressed={visibility.showing} className={poolButton+(visibility.showing?' bg-violet-500/20':'')}
                title={visibility.showing?ui('Back to assets'):ui('Hidden assets')} aria-label={visibility.showing?ui('Back to assets'):ui('Hidden assets')}
                onClick={()=>{setSelected([]);visibility.setShowing(!visibility.showing);}}>{visibility.showing?<><Eye size={16}/>{ui('Back to assets')}</>:<><EyeOff size={16}/><span className="sr-only">{ui('Hidden assets')}</span></>}</button>
              <div className="relative min-w-44 flex-1">
                <Search
                  size={14}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500"
                />
                <input
                  aria-label={ui('Search production library')}
                  placeholder={ui('Search by name or prompt…')}
                  title={ui('Search name, filename, tag, model or prompt…')}
                  value={search}
                  onChange={(e) => {setSearch(e.target.value);}}
                  className={`${inputStyle} pl-9`}
                />
              </div>

            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div role="group" aria-label={ui('Filter media type')} className="mr-auto flex flex-wrap items-center gap-1.5">
                {KIND_FILTERS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={kind === item.id}
                    onClick={() => {setKind(item.id);}}
                    className={`rounded-lg px-3 py-1 text-xs font-medium transition-colors ${
                      kind === item.id
                        ? 'bg-violet-500/20 text-violet-200 border border-violet-500/40'
                        : 'border border-neutral-800 bg-neutral-950/60 text-neutral-400 hover:text-neutral-200'
                    }`}
                  >
                    {ui(item.label)}
                  </button>
                ))}
              </div>
              <select
                aria-label={ui('Filter asset role')}
                className={selectStyle}
                value={role}
                onChange={(e) => {setRole(e.target.value);}}
              >
                <option value="all">{ui('All roles')}</option>
                {ASSET_ROLES.map((v) => (
                  <option key={v} value={v}>
                    {ui(v)}
                  </option>
                ))}
              </select>
              <select
                aria-label={ui('Filter asset source')}
                className={selectStyle}
                value={source}
                onChange={(e) => {setSource(e.target.value);}}
              >
                {['all', 'imported', 'generated'].map((v) => (
                  <option key={v} value={v}>
                    {v === 'all' ? ui('All sources') : ui(v)}
                  </option>
                ))}
              </select>
              <button type="button" aria-pressed={inspecting} className={poolButton+(inspecting?' bg-violet-500/20':'')} onClick={()=>setInspecting(!inspecting)}>{ui('Inspector')}</button>
            </div>
            <PoolControls view={view} set={setView} storageKey={storageKey} query={search} scope={{kind,role,source,binId,collection,recursive:String(recursive)}}
              restore={(q,scope)=>{
                setSearch(q);setKind(scope.kind||'all');setRole(scope.role||'all');setSource(scope.source||'all');
                navigateBin(tree.byId.has(scope.binId)?scope.binId:'',scope.collection==='keep'||data?.collections?.some(c=>c.id===scope.collection)?scope.collection:'');
                setRecursive(scope.recursive!=='false');
              }}/>
          </div>

          {usageEnabled&&(usage.loading||usage.failed)&&<p role="status" className="text-xs text-amber-200">{usage.loading?ui('Checking usage…'):ui('Usage check incomplete')}</p>}
          {scanning&&<p role="status" className="text-sm">{ui('Scanning…')}</p>}
          <PoolJob projectId={projectId} data={data}/>
          {status&&undoStatus===status&&<button type="button" className={poolButton} onClick={()=>setRecovery('removed')}>{ui('Recent removals')}</button>}
          <LibraryFeedback error={error||importError} status={status} dismiss={()=>{setError('');setImportError('');setStatus('');}}
            reload={busy?undefined:()=>void load()}/>

          <div className={showBins&&data?'grid min-w-0 gap-3 md:grid-cols-[188px_minmax(0,1fr)]':'min-w-0'}>
          {showBins&&data&&<PoolBins data={data} binId={binId} collection={collection} recursive={recursive} busy={busy}
            onNavigate={navigateBin} onRecursive={setRecursive} edit={editPool}
            onFiles={(transfer,id)=>{setDragActive(false);void importFiles(transfer,id);}}
            onMove={id=>{if(dragged.current.length)void editPool({action:'move',assetIds:dragged.current,binId:id});}}/>}
          <div className={inspecting?'grid min-w-0 items-start gap-3 xl:grid-cols-[minmax(0,1fr)_262px]':'min-w-0'}>
          <div className="min-w-0 space-y-2">
          {!selected.length&&<div className="flex h-11 min-w-0 items-center justify-between gap-2 text-xs">
            <span className="truncate font-medium text-neutral-200">{collection==='keep'?ui('Protected'):data?.collections?.find(c=>c.id===collection)?.name||tree.label(binId)||rootLabel()}</span>
            {clipboard&&<button type="button" className={poolButton+' shrink-0 bg-violet-600'} disabled={busy||!data||!!collection}
              onClick={paste}>{ui('Paste here')} ({clipboard.assetIds.length})</button>}
            {finderAvailable()?<button type="button" className="ml-auto flex min-h-9 min-w-0 items-center gap-1.5 rounded-lg px-2 text-violet-300 hover:bg-violet-600/20 disabled:opacity-40"
              title={ui('Paste from Finder')} disabled={busy||!data} onClick={()=>void importFiles('finder')}>
              <Upload size={14} className="shrink-0"/><span className="truncate">{ui('Drop files or folders from Finder')}</span>
            </button>:<span className="ml-auto truncate text-neutral-400">{ui('Drop files or folders from Finder')}</span>}
            <button type="button" className={poolButton+' shrink-0'} aria-label={ui('Selection help')} title={ui('Selection help')}
              onClick={()=>void workspaceDialog('Selection help','Click to select · Shift for a range · Drag empty space to select · Double-click to open','Close')}><CircleHelp size={15}/></button>
            <button type="button" className={poolButton+' shrink-0'} disabled={!matches.length||busy} onClick={()=>setSelected(matches.map(a=>a.id))}>{ui('Select all ({0})',matches.length)}</button>
          </div>}
          {selected.length > 0 && (
            <div className="studio-scroll flex h-11 items-center gap-1.5 overflow-x-auto whitespace-nowrap rounded-xl border border-violet-500/30 bg-violet-500/10 px-2 text-xs [&>*]:shrink-0">
              <span className="mr-auto font-medium text-violet-200">{ui('{0} selected',selected.length)}</span>
              <button type="button" className={poolButton} aria-expanded={more} onClick={()=>setMore(!more)}>{ui('More actions')}</button>
              <button type="button" className={poolButton} disabled={busy} onClick={moveToBin}>{ui('Move to bin')}</button>
              <button type="button" disabled={busy} className={poolButton} onClick={()=>void discard(selected)}>{ui('Move to Trash')}</button>
              {onSketch && <button type="button" data-testid="library-sketch"
                className="rounded-lg border border-emerald-500/40 px-3 py-2 text-xs text-emerald-200 hover:bg-emerald-500/10 disabled:opacity-40"
                title={ui('Select up to 12 local pictures for a new design.')}
                disabled={!canSketch}
                onClick={()=>onSketch(selected)}>{ui('Sketch in Workshop')}</button>}
              <button type="button" className={poolButton} disabled={busy} onClick={()=>setSelected([])}>{ui('Clear')}</button>
            </div>
          )}
          {selected.length>0&&more&&(
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-neutral-700 bg-neutral-900 p-2">
              <button type="button" className={poolButton} disabled={busy} onClick={()=>shortcut('c',selected)}>{ui('Copy')}</button>
              <button type="button" className={poolButton} disabled={busy} onClick={()=>shortcut('x',selected)}>{ui('Cut')}</button>
              <button type="button" className={poolButton} disabled={busy} onClick={()=>setManageIds(selected)}>{ui('Exchange')}</button>
              <button type="button" className={poolButton} disabled={busy} onClick={()=>setSelected(matches.map(a=>a.id))}>{ui('Select all ({0})',matches.length)}</button>
              <button type="button" className={poolButton} disabled={busy} onClick={collect}>{ui('Add to collection')}</button>
              <button type="button" className={poolButton} disabled={busy} onClick={()=>{
                visibility.setHiddenFor(selected,!visibility.showing);setSelected([]);setMore(false);
              }}>{visibility.showing?ui('Unhide selected'):ui('Hide selected')}</button>
              <button type="button" className={poolButton} disabled={busy} onClick={()=>void editPool({action:'keep',assetIds:selected,value:!allProtected})}>{allProtected?ui('Unprotect'):ui('Protect')}</button>
              {poolDesktop()&&<button type="button" disabled={busy} className={poolButton}
                onClick={()=>setExportPlan({revision:data!.revision,assetIds:selected})}>{ui('Export to folder')}</button>}
              <button
                type="button"
                disabled={busy}
                onClick={() => exportSelected(selected)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-1.5 text-xs hover:bg-neutral-800"
              >
                <Download size={14} />
                {ui('Export ZIP')}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void remove(selected)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/15 px-3 py-1.5 text-xs text-red-200 hover:bg-red-500/25"
              >
                <Trash2 size={14} />
                {ui('Remove from project')}
              </button>
              <button type="button" disabled={busy} className={poolButton+' text-red-200'} onClick={()=>void discard(selected,true)}>{ui('Delete permanently')}</button>
            </div>
          )}

          {!data ? (
            <p className="p-12 text-center text-sm text-neutral-500">
              {error ? ui('Library could not be loaded.') : ui('Loading library…')}
            </p>
          ) : !matches.length ? (
            <div className="rounded-2xl border border-dashed border-neutral-800 p-12 text-center">
              <p className="text-sm text-neutral-400">
                {data.assets.length
                  ? ui('No assets match these filters.')
                  : ui('Import references or generate media to begin.')}
              </p>
            </div>
          ) : (
            <PoolSurface setView={setView} scope={projectId} items={matches} groups={groupNames} sortKey={sortKey} view={view} selected={selectedIds}
              projectId={projectId} deleteAssets={items=>void discard(items.map(a=>a.id),false,'context')}
              setSelected={setSelected} busy={busy} active={!detail&&!manageIds&&!review&&!exportPlan&&!recovery&&!links&&!removal} open={open}
              shortcuts={shortcut} onDrag={ids=>{dragged.current=ids;}} onReorder={view.primary==='order'&&!view.desc&&!view.group?placeBefore:undefined}
              location={a=>tree.label(a.binId??'')||rootLabel()} usage={a=>usage.entries.get(a.id)?.usage}
              render={asset=>{
                const isSelected = selectedIds.has(asset.id);
                const inBundle = bundleUsedIds.has(asset.id);
                const inUse = inBundle || studioUsedIds.has(asset.id);
                const log = asset.generationLogId ? logsById.get(asset.generationLogId) : undefined;
                const timestamp = assetDate(asset, log);
                return (
                  <article
                    key={asset.id}
                    className={`group flex flex-col overflow-hidden rounded-xl border bg-neutral-900/80 transition-all hover:border-neutral-600 ${
                      isSelected ? 'border-violet-400 ring-1 ring-violet-400/50' : 'border-neutral-800'
                    }`}
                  >
                    <div className="relative">
                      <SelectionToggle
                        checked={isSelected}
                        onChange={() => toggle(asset.id)}
                        disabled={busy}
                        label={ui('Select {0}', asset.name)}
                        className="absolute left-2.5 top-2.5 z-10 shadow-md"
                      />
                      <button
                        type="button"
                        data-pool-open onClick={() => open(asset)}
                        className="block w-full text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-400"
                        aria-label={ui('Open {0}', asset.name)}
                      >
                        <MediaThumbnail poolSize={view.size}
                          url={asset.url}
                          type={asset.kind}
                          alt={asset.name}
                          duration={asset.metadata.duration}
                          className="aspect-video w-full [&_img]:object-contain [&_video]:object-contain"
                        />
                        {inUse && (
                          <span
                            data-testid="library-in-use-badge"
                            className="pointer-events-none absolute bottom-2 right-2 rounded bg-emerald-950/90 px-1.5 py-0.5 text-[12px] font-medium text-white ring-1 ring-emerald-500/40"
                          >
                            {inBundle ? ui('In Shooting bundle') : ui('In timeline')}
                          </span>
                        )}
                      </button>
                      <button type="button" onClick={()=>open(asset)} aria-label={ui('Preview')+' '+asset.name}
                        className="absolute right-2 top-2 grid h-9 w-9 place-items-center rounded-lg bg-black/70 text-white hover:bg-violet-600">
                        <Maximize2 size={14}/>
                      </button>
                    </div>

                    <div className="flex flex-1 flex-col gap-2 p-3">
                      <button
                        type="button"
                        data-pool-open onClick={() => open(asset)}
                        className="text-left"
                      >
                        <p className="truncate text-sm font-medium text-neutral-100" title={[asset.name,asset.modelName].filter(Boolean).join(" · ")}>
                          {asset.name}
                        </p>
                        <p className="mt-0.5 truncate text-xs text-neutral-400">
                          {ui(asset.role)} · {ui(asset.source)} · {uiDate(timestamp)}
                        </p>
                      </button>

                      {asset.tags.length > 0 && (
                        <div className="flex h-5 gap-1 overflow-hidden [&>span]:truncate">
                          {asset.tags.slice(0, 3).map((tag) => (
                            <span
                              key={tag}
                              className="rounded-md bg-neutral-800/90 px-1.5 py-0.5 text-[11px] text-neutral-300"
                            >
                              {tag}
                            </span>
                          ))}
                          {asset.tags.length > 3 && (
                            <span className="rounded-md bg-neutral-800/60 px-1.5 py-0.5 text-[11px] text-neutral-500">
                              +{asset.tags.length - 3}
                            </span>
                          )}
                        </div>
                      )}

                      <div className="mt-auto flex flex-wrap items-center gap-1 border-t border-neutral-800/80 pt-2">
                        {(asset.kind === 'image' || asset.kind === 'video') && (
                          <button type="button" className={cardAction + ' bg-violet-500/15 text-violet-200 hover:bg-violet-500/25'}
                            data-tip="" aria-label={asset.kind === 'video' ? ui('Use video frame…') : ui('Send image to model…')}
                            onClick={() => onUse(asset, 'send')}>
                            {asset.kind === 'video' ? <Frame size={16} /> : <Send size={16} />}
                          </button>
                        )}
                        {asset.kind === 'archive' && (
                          <button type="button" className={cardAction + ' bg-violet-500/15 text-violet-200'}
                            data-tip="" aria-label={ui('Inspect 3D')} onClick={() => open(asset)}>
                            <Maximize2 size={16} />
                          </button>
                        )}
                        {onRemix && log && (asset.kind === 'image' || asset.kind === 'video') && (
                          <button type="button" className={cardAction + ' text-violet-200'} data-tip=""
                            aria-label={asset.kind === 'image' ? ui('Remix Image') : ui('Remix Video')}
                            onClick={() => onRemix(log, asset.url, asset.kind === 'image' ? 'image' : 'first')}>
                            <Sparkles size={16} />
                          </button>
                        )}
                        {onRegenerate && log && (
                          <button type="button" className={cardAction} data-tip="" aria-label={ui('Regenerate')}
                            onClick={() => onRegenerate(log)}>
                            <RefreshCw size={16} />
                          </button>
                        )}
                        <button type="button" className={cardAction} data-tip={visibility.showing ? ui('Unhide') : ui('Hide')}
                          onClick={() => {setSelected(ids => ids.filter(id => id !== asset.id)); visibility.toggle(asset.id);}}>
                          {visibility.showing ? <Eye size={16} /> : <EyeOff size={16} />}
                          <span className="sr-only">{visibility.showing ? ui('Unhide') : ui('Hide')}</span>
                        </button>
                        <RevealInFinder compact url={asset.url} projectId={projectId} className={cardAction} />
                        <button
                          type="button"
                          data-testid="library-remove-asset"
                          disabled={busy || inUse || asset.keep}
                          data-tip={inBundle ? ui('Saved in a Shooting bundle') : inUse ? ui('Used in timeline or Studio — remove from timeline first') : ui('Remove from project')}
                          aria-label={ui('Remove {0} from project', asset.name)}
                          onClick={() => void remove([asset.id])}
                          className={cardAction + ' ml-auto text-red-300 hover:bg-red-500/15'}
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              }}/>
          )}
          </div>
          {inspecting&&(inspected?<PoolInspector asset={inspected.generationPrompt||!inspectedLog?inspected:{...inspected,generationPrompt:generationPrompt(inspectedLog)}}
            open={()=>open(inspected)} close={()=>setInspecting(false)} where={tree.label(inspected.binId??'')||rootLabel()}
            projects={inspectedUsage?.projects} reasons={inspectedUsage?.reasons} usage={inspectedUsage?.usage}
            highlight={view.prompt||search}/>:<p className="p-3 text-xs text-neutral-400">{ui('Select one item to inspect its media and prompts.')}</p>)}
          </div></div>
          {detail && (
            <AssetPreviewModal
              projectId={projectId}
              asset={detail}
              assets={matches}
              onSelectAsset={(next) => open(next as ProductionAsset)}
              onClose={() => setDetail(null)}
              busy={busy}
              error={error}
              onReload={() => void load()}
              technicalText={technical(detail)}
              generationInfo={
                detailLog
                  ? {
                      modelName: detailLog.modelName,
                      prompt: detailLog.prompt,
                      settingsSnapshot: detailLog.settingsSnapshot,
                      fileFormat:
                        typeof detailLog.settingsSnapshot?.file_format === 'string'
                          ? detailLog.settingsSnapshot.file_format
                          : undefined,
                    }
                  : null
              }
              name={name}
              onNameChange={setName}
              role={editRole}
              onRoleChange={setEditRole}
              tags={tags}
              onTagsChange={setTags}
              onSave={(event) => void save(event)}
              onUseVideoFrame={
                detail.kind === 'video' && onUseVideoFrame
                  ? (url, time) => {
                      onUseVideoFrame(url, time);
                      setDetail(null);
                    }
                  : undefined
              }
              deleteLabel={ui('Move to Trash')} onDelete={()=>void discard([detail.id])}
              renderActions={({ videoEl }) => (
                <>
                  {detail.sceneRender&&data&&<CinemaReference asset={detail} projectId={projectId} revision={data.revision} close={()=>setDetail(null)}/>}
                  {(detail.kind === 'image' || detail.kind === 'video') && (
                    <button
                      type="button"
                      disabled={busy}
                      className="rounded-lg bg-violet-500/20 px-3 py-2 text-xs font-medium text-violet-200 hover:bg-violet-500/30"
                      onClick={() => {
                        videoEl?.pause();
                        if (detail.kind === 'video' && onUseVideoFrame)
                          onUseVideoFrame(detail.url, videoEl?.currentTime || 0);
                        else onUse(detail, 'send');
                        setDetail(null);
                      }}
                    >
                      {detail.kind === 'video' ? ui('Use video frame…') : ui('Send image to model…')}
                    </button>
                  )}
                  {detail.kind === 'image' && (
                    <button
                      type="button"
                      disabled={busy}
                      className="rounded-lg bg-violet-500/20 px-3 py-2 text-xs font-medium text-violet-200 hover:bg-violet-500/30"
                      onClick={() => {
                        onUse(detail, 'edit');
                        setDetail(null);
                      }}
                    >
                      {ui('Edit selected area…')}
                    </button>
                  )}
                  {onRemix &&
                    detailLog &&
                    (detail.kind === 'image' || detail.kind === 'video') && (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            onRemix(
                              detailLog,
                              detail.url,
                              detail.kind === 'image' ? 'image' : 'first',
                              videoEl,
                            );
                            setDetail(null);
                          }}
                          className="rounded-lg bg-violet-600 px-3 py-2 text-xs font-medium text-white hover:bg-violet-500"
                        >
                          {detail.kind === 'image' ? ui('Remix Image') : ui('Remix Video · Start frame')}
                        </button>
                        {detail.kind === 'video' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              onRemix(detailLog, detail.url, 'reference', videoEl);
                              setDetail(null);
                            }}
                            className="rounded-lg bg-violet-500/20 px-3 py-2 text-xs font-medium text-violet-200 hover:bg-violet-500/30"
                          >
                            {ui('Remix Video · Reference')}
                          </button>
                        )}
                      </>
                    )}
                  {onRegenerate && detailLog && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        onRegenerate(detailLog);
                        setDetail(null);
                      }}
                      className="rounded-lg bg-neutral-800 px-3 py-2 text-xs text-neutral-200 hover:bg-neutral-700"
                    >
                      {ui('Regenerate')}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      onUse(detail, 'input');
                      setDetail(null);
                    }}
                    className="rounded-lg bg-neutral-800 px-3 py-2 text-xs text-neutral-200 hover:bg-neutral-700"
                  >
                    {ui('Use as input')}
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
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => exportSelected([detail.id])}
                    className="rounded-lg bg-neutral-800 px-3 py-2 text-xs text-neutral-200 hover:bg-neutral-700"
                  >
                    {ui('Export ZIP')}
                  </button>
                  <RevealInFinder
                    url={detail.url}
                    projectId={projectId}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-800 px-3 py-2 text-xs text-neutral-200 hover:bg-neutral-700"
                  />
                </>
              )}
            />
          )}
        </div>
      )}
    </section>
  );
}
