import {shootingBoards} from '../models/shootingReferences';
import {AgentButton,adjacent,appendText,useAgentTools,type Actions} from './agent/agentBridge';
import type {AgentArea,Destination} from '../models/agentActions';
import {ui} from '../i18n';
import {notifyLibraryChanged,useLibraryRevision} from '../lib/libraryEvents';
import {placeGapResult,type GapTarget} from '../models/gapPlacement';
import {getSequenceById,storyPlayback,updateSequenceById} from '../models/storyHierarchy';
import {cameraInBin,type CameraWork} from '../models/cameraTake';
import {emptyHybrid} from '../models/hybridData';
import {TakeContext,type TakeProject} from './TakeProject';
import {loadShootingTakeStore,reconcileTakeJobs} from '../models/shootingTakes';
import {applySequenceEdit,deliverTakes,missingTakeMedia} from '../models/takeDelivery';
import {compSequence,migrateTakes} from '../models/takeStack';
import {workspaceDialog} from '../ui/workspaceDialog';
import {createLocalId} from '../lib/localId';
import {SharedLibraryPicker} from './SharedLibraryPicker';
import {
  MASTER_SEQUENCE_ID,
  assembleMasterCut,
  createSceneAndSequence,
  duplicateSequence,
  listStudioSequences,
  newSequence,
  openSceneSequence,
  renameSceneWithSequence,
  sceneSequenceId,
  sequenceIdentity,
  suggestDuplicateName,
  switchSequence,
} from '../models/namedSequences';
import {ToggleSwitch,SelectionToggle} from '../ui/ToggleSwitch';
import {decompositionModelId} from '../models/december';
import {shortcutHint} from '../models/shortcutCatalog';
import React, {useEffect, useRef, useState} from 'react';
import {emptyStudio, SHEET_KINDS, type ReferenceSheet, type SheetKind, type ProductionLibrary, type ProductionAsset, type ProductionShot, type ProductionStudio as StudioData} from '../models/assets';
import {useModelManager,enabledModels,modelIsEnabled} from '../models/modelManager';
import {MODEL_REGISTRY, defaultsFor, estimateCost} from '../models/registry';
import {shotRequest,batchEstimate} from '../models/production';
import {jsonRequest} from '../generation/client';
import type {GenerationLog, Project} from '../types';
import type {ProductionSoundDraft} from '../models/productionSoundHandoff';
import type {MotionHandoffDraft} from '../models/productionMotionHandoff';
import {SequenceEditor} from './SequenceEditor';
import {findLowResolutionClips, resolutionLabel, type LowResClipEntry} from '../models/clipUpscale';
import {MediaThumbnail} from './MediaThumbnail';
import {StudioReferenceGrid} from './StudioReferenceGrid';
import {RevealInFinder} from './RevealInFinder';
import {CreditBalanceButton} from '../ui/CreditBalanceButton';
import {Aperture, ArrowDown, ArrowUp, ChevronDown, Clapperboard, Copy, Film, FolderOpen, Layers, PanelLeftOpen, Pencil, Plus, RotateCw, Save, Settings as SettingsIcon, Sparkles, Trash2, X} from 'lucide-react';

import { activeDesign, attachSources, designApprovals, designVersion, newDesign, putDesign, shotDesigns, MAX_DESIGNS, type DesignRole } from '../models/workshopDesign';
import { ShotDesigns } from './workshop/ShotDesigns';

import {exportGuideReport} from '../models/guideProduction';
import {removeFromStory} from '../models/storyBoard';
const ExplainerDialog = React.lazy(()=>import('./motion/ExplainerDialog'));
const WorkshopProduction = React.lazy(()=>import('./workshop/WorkshopProduction'));
const StoryWorkspace = React.lazy(()=>import('./workshop/StoryWorkspace'));
const DraftWorkshop = React.lazy(()=>import('./workshop/DraftWorkshop'));
const CameraLab = React.lazy(()=>import('./workshop/CameraLab'));
const field = 'w-full rounded-lg border border-neutral-700/80 bg-neutral-950 px-3 py-2 text-sm text-neutral-100 placeholder:text-neutral-500 focus:border-violet-500 focus:outline-none';
const button = 'inline-flex items-center justify-center gap-1.5 rounded-lg border border-neutral-700/80 bg-neutral-900/80 px-2.5 py-1.5 text-xs font-medium text-neutral-200 hover:bg-neutral-800 disabled:opacity-40';
type AppBarBridge = {
  nativeMenu?: boolean;
  projects: Project[];
  currentProjectId: string | null;
  onSelectProject: (id: string | null) => void;
  onNewProject: () => void;
  onToggleSidebar: () => void;
  updateButton?: React.ReactNode;
  themeButton?: React.ReactNode;
  credits: number | string | null;
  isLoadingCredits: boolean;
  creditError: string | null;
  onRefreshCredits: () => void;
  activeJobCount: number;
  hasGeneratingLogs: boolean;
  onOpenActivity: () => void;
  onOpenSettings: () => void;
};
type Props = {soundDraft?:ProductionSoundDraft;consumeSoundDraft?:()=>void;motionHandoff?:MotionHandoffDraft;consumeMotionHandoff?:()=>void;onImageTo3D?:(url:string)=>void;agentTarget?:Destination;consumeAgentTarget?:()=>void;sketchInput?:string[];clearSketchInput?:()=>void;workshopPage?:boolean;onWorkspace?:(page:'Studio'|'Video Editor'|'Workshop')=>void;onOpenShortcuts?:(area?:'editor'|'camera'|'agent')=>void;active?:boolean;editOnly?:boolean; projectId:string; logs:GenerationLog[]; onGenerate:(prompt:string, image?:string, video?:string, params?:Record<string,any>) => Promise<void>; onHistoryChanged?: (logs: GenerationLog[], changedIds: string[]) => void; appBar?: AppBarBridge};

const STYLE_PRESETS = [
  'Cinematic realistic',
  'Editorial music video',
  'Hand-painted animation',
  'Stylized 3D animation',
  'Black and white noir',
  'Documentary natural light',
  'Retro analog film',
];

const STATUS_BADGE: Record<string, string> = {
  Approved: 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300',
  Generating: 'border-amber-500/30 bg-amber-500/15 text-amber-300',
  'Needs review': 'border-sky-500/30 bg-sky-500/15 text-sky-300',
  Ready: 'border-violet-500/30 bg-violet-500/15 text-violet-300',
  Draft: 'border-neutral-700 bg-neutral-800/80 text-neutral-400',
};

function TimelineWorkshop({busy,back,content}:{busy:boolean;back:()=>void;content:React.ReactNode}){
  const dialog=useRef<HTMLDialogElement>();
  React.useLayoutEffect(()=>{
    const node=dialog.current;node.showModal();
    return ()=>node.close();
  },[]);
  return <dialog ref={dialog} aria-label={ui('Draft from timeline')} data-testid="timeline-workshop"
    onCancel={e=>{e.preventDefault();if(!busy&&e.target===dialog.current)back();}}
    className="m-auto h-[96dvh] max-h-[96dvh] w-[97vw] max-w-[97vw] overflow-hidden rounded-xl border border-neutral-700 bg-neutral-950 p-0 text-neutral-100 backdrop:bg-black/75">
    <div className="flex h-full min-h-0 flex-col">{content}</div>
  </dialog>;
}

export function ProductionStudio({soundDraft,consumeSoundDraft,motionHandoff,consumeMotionHandoff,onImageTo3D,agentTarget,consumeAgentTarget,sketchInput,clearSketchInput,workshopPage=false,onWorkspace,projectId,logs,onGenerate,onHistoryChanged,editOnly=false,active=true,appBar,onOpenShortcuts}:Props) {
  const {disabledIds}=useModelManager();
  const [data,setData] = useState<ProductionLibrary>();
  const [studio,setStudio] = useState<StudioData>(emptyStudio);
  const [tab,setTab] = useState('Board');
  const activeTab = workshopPage ? 'Workshop' : editOnly ? 'Edit' : tab;
  // One project owns these buffers. Persist drafts across tabs in memory only.
  const [starterDesign]=useState(()=>newDesign(ui('Design {0}',1)));
  const unsentMessages=useRef(new Map<string,string>());
  const [explainerOpen,showExplainer]=useState(false);
  const [initialMotionHandoff,setInitialMotionHandoff]=useState<MotionHandoffDraft>();
  const [editorDraft,showDraft]=useState<import('../models/workshopSources').SampleRequest>();
  const [workshopView,setWorkshopView] = useState<'draft'|'story'|'camera'|'production'>();
  const [guideClip,setGuideClip]=useState<string>();
  const showProduction=(clipId?:string)=>{
    setGuideClip(clipId);
    setWorkshopView('production');
    onWorkspace?.('Workshop');
    if(!onWorkspace)setTab('Workshop');
  };
  const [cameraSelection,setCameraSelection]=useState<{id:string;shot:string}>();
  const [storyScene,setStoryScene]=useState<string>();
  const workshopMode=workshopView ?? (studio.workshop&&!studio.development?'camera':'draft');
  const cameraView=workshopMode==='camera';
  const workshopViews = <div className="workshop-views" role="group" aria-label={ui('Workshop')}>
    {(['draft','story','camera','production'] as const).map(view=>{
      const name=view==='draft' ? ui('Draft & Sketch') : view==='story' ? ui('Story Board') : view==='camera' ? ui('Camera Lab') : ui('Production');
      return <button type="button" key={view} aria-pressed={workshopMode===view}
        aria-label={name} data-tip="" data-workshop-view={view} onClick={()=>setWorkshopView(view)}>
        {view==='draft' ? <Pencil size={15}/> : view==='story'? <Film size={15}/> : view==='camera' ? <Aperture size={16}/> : <Clapperboard size={16}/>}<span>{name}</span>
      </button>;
    })}
  </div>;
  const [editorHeaderSlot,setEditorHeaderSlot]=useState<HTMLDivElement|null>(null);
  const [sequenceMenuOpen,setSequenceMenuOpen]=useState(false);
  const sequenceMenuRef=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(!sequenceMenuOpen)return;
    const onPointerDown=(e:PointerEvent)=>{if(!sequenceMenuRef.current?.contains(e.target as Node))setSequenceMenuOpen(false);};
    const onKeyDown=(e:KeyboardEvent)=>{if(e.key==='Escape')setSequenceMenuOpen(false);};
    window.addEventListener('pointerdown',onPointerDown);
    window.addEventListener('keydown',onKeyDown);
    return()=>{window.removeEventListener('pointerdown',onPointerDown);window.removeEventListener('keydown',onKeyDown);};
  },[sequenceMenuOpen]);
  const [sharedOpen,setSharedOpen]=useState(false);
  const [sheetKind,setSheetKind]=useState<SheetKind>('character');
  const [sheetSearch,setSheetSearch]=useState('');
  const [currentSheet,setCurrentSheet]=useState('');
  const sheets=studio.referenceSheets||[];
  const sheet=sheets.find(v=>v.id===currentSheet) ?? sheets[0];
  const sheetGroups=React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(()=>{
    const list=sheetGroups.current;
    const row=list?.querySelector('[aria-pressed=true]');
    if(!list||!row)return;
    // Reveal the new sheet within the list, without scrolling the entire studio.
    const outer=list.getBoundingClientRect(), inner=row.getBoundingClientRect();
    if(inner.bottom>outer.bottom)list.scrollTop+=inner.bottom-outer.bottom;
    else if(inner.top<outer.top)list.scrollTop+=inner.top-outer.top;
  },[activeTab,sheet?.id]);
  const [selected,setSelected] = useState('');
  const [inspectorTab,setInspectorTab] = useState<'direction'|'references'|'takes'>('direction');
  const [checked,setChecked] = useState<string[]>([]);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [dirty,setDirty] = useState(false);
  const [assembleModalOpen,setAssembleModalOpen] = useState(false);
  const [assembleOrder,setAssembleOrder] = useState<string[]>([]);
  const [status,setStatus] = useState('');
  const desktopStorage=()=> (window as any).__MEDIAKIE_DESKTOP__?localStorage:sessionStorage;
  const [hardware,setHardware]=useState(()=>{
    if(!(window as any).__MEDIAKIE_DESKTOP__)return false;
    try{const saved=localStorage.getItem('mediakie_hw_export');return saved===null?true:saved==='1';}catch{return true;}
  });
  const toggleHardware=(next:boolean)=>{
    setHardware(next);
    try{localStorage.setItem('mediakie_hw_export',next?'1':'0');}catch{}
  };
  const [exportJob,setExportJob] = useState<any>(()=>{try{return JSON.parse(desktopStorage().getItem(`mediakie-render:${projectId}`)||'null');}catch{return null;}});
  const [cancelingExport,setCancelingExport] = useState(false);
  const [exportElapsedSec,setExportElapsedSec] = useState(0);
  const canceledExportIdRef = useRef<string>('');
  const exportMenuRef = useRef<HTMLDetailsElement>(null);
  const closeExportMenu = () => { if (exportMenuRef.current) exportMenuRef.current.open = false; };
  const dirtyRef = useRef(false);
  // An asset import can advance the library while a scene is being reviewed.
  // Only retry that case. A changed timeline in a second editor needs review.
  const sceneBase=useRef<{revision:number;studio:StudioData|null}>();
  const editCounter=useRef(0);
  const alive = useRef(true);
  const running = useRef(false);
  const loadCounter = useRef(0);
  const base = `/api/projects/${encodeURIComponent(projectId)}`;
  const draftKey = `mediakie-studio-draft:${projectId}`;
  const request = async (route:string, body?:unknown) => {
    const res = await fetch(base + route,body === undefined ? undefined : {method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    const result = await res.json();
    if (!res.ok) {
      const err:any = new Error(result.error || 'Studio request failed');
      err.status = res.status;
      throw err;
    }
    return result;
  };
  const load = async () => {
    const token = ++loadCounter.current;
    try {const next = await request('/production'); if(alive.current && token === loadCounter.current){
      let draft:any;try{draft=JSON.parse(desktopStorage().getItem(draftKey)||'null');}catch{}
      sceneBase.current=draft?.studio&&'savedStudio' in draft?{revision:draft.revision,studio:draft.savedStudio}:{revision:next.revision,studio:next.studio??null};
      setData(next);
      setStudio(shootingBoards(draft?.studio||next.studio||emptyStudio()));setDirty(!!draft?.studio);dirtyRef.current=!!draft?.studio;
      setError('');setStatus(draft?.studio?'Unsaved draft restored':next.studio?'Saved project loaded':'');
    }}
    catch(e:any){if(alive.current && token === loadCounter.current)setError(e.message);}
  };
  useEffect(()=>{alive.current=true;void load();return()=>{alive.current=false;};},[]);
  const libraryRevision=useLibraryRevision(projectId);
  const logSignature=JSON.stringify(logs.map(l=>[l.id,l.status,l.completedAt,l.mediaUrl,l.mediaUrls]));
  useEffect(()=>{
    if(!data || running.current)return;
    const token=++loadCounter.current;
    void request('/production').then(next=>{
      if(!alive.current || token!==loadCounter.current || next.revision<Math.max(data.revision,sceneBase.current?.revision??0))return;
      if(!dirtyRef.current && next.revision!==data.revision){
        sceneBase.current={revision:next.revision,studio:next.studio??null};
        setData(next);setStudio(shootingBoards(next.studio||emptyStudio()));
      }else{
        // An asset refresh must preserve the working scene and any unsaved changes.
        setData(next);
      }
    }).catch(e=>{if(alive.current && token===loadCounter.current)setError(e.message);});
  },[logSignature,active,libraryRevision]);
  // The editor may have remained mounted behind Create while the Library
  // advanced. Refresh a clean cached editor, never overwrite an unsaved draft.
  useEffect(()=>{
    const draft=motionHandoff??soundDraft;
    if(!draft||!active||activeTab!=='Edit'||!data)return;
    const reject=()=>{setError(ui('The project changed. Review the production proposal again.'));motionHandoff?consumeMotionHandoff?.():consumeSoundDraft?.();};
    if(dirtyRef.current||busy||running.current||explainerOpen||editorDraft||draft.projectId!==projectId){reject();return;}
    if(draft.baseRevision!==data.revision){
      let canceled=false;
      void request('/production').then(next=>{
        if(canceled||!alive.current)return;
        if(dirtyRef.current||running.current||next.revision!==draft.baseRevision||next.revision<(sceneBase.current?.revision??0)){reject();return;}
        ++loadCounter.current; // do not let an older refresh replace this checked snapshot
        sceneBase.current={revision:next.revision,studio:next.studio??null};
        setData(next);setStudio(shootingBoards(next.studio||emptyStudio()));
      }).catch(()=>{if(!canceled&&alive.current)reject();});
      return ()=>{canceled=true;};
    }
    if(motionHandoff){setInitialMotionHandoff(motionHandoff);showExplainer(true);consumeMotionHandoff?.();}
  },[active,activeTab,data?.revision,dirty,busy,explainerOpen,editorDraft,motionHandoff,soundDraft,projectId]);
  useEffect(()=>{
    dirtyRef.current=dirty;
    if(dirty&&data){try{desktopStorage().setItem(draftKey,JSON.stringify({revision:sceneBase.current?.revision??data.revision,savedStudio:sceneBase.current?.studio??null,studio}));}catch{setError(ui('Browser draft storage unavailable. Save before navigating away.'));}}
  },[dirty,studio,data?.revision]);
  useEffect(()=>{try{if(exportJob)desktopStorage().setItem(`mediakie-render:${projectId}`,JSON.stringify(exportJob));else desktopStorage().removeItem(`mediakie-render:${projectId}`);}catch{}},[exportJob]);
  useEffect(()=>{
    if(exportJob?.status!=='rendering'){setExportElapsedSec(0);setCancelingExport(false);return;}
    const started=exportJob.createdAt||Date.now();
    const tick=()=>setExportElapsedSec(Math.max(0,Math.floor((Date.now()-started)/1000)));
    tick();
    const iv=setInterval(tick,1000);
    return()=>clearInterval(iv);
  },[exportJob?.id,exportJob?.status,exportJob?.createdAt]);
  useEffect(()=>{
    if(exportJob?.status!=='rendering')return;
    const jobId = exportJob.id;
    let active=true;let timer:ReturnType<typeof setTimeout>;
    let consecutiveNetErrors=0;
    const poll=async()=>{
      if(!active || canceledExportIdRef.current===jobId)return;
      try {
        const res=await fetch(`${base}/sequence/export/${jobId}${(window as any).__MEDIAKIE_DESKTOP__?'?restore=1':''}`);
        const next=await res.json();
        if(!res.ok){
          const err=Object.assign(new Error(next.error||'Export stopped'),{fatal:res.status>=400&&res.status<500});
          throw err;
        }
        consecutiveNetErrors=0;
        if(!active || canceledExportIdRef.current===jobId)return;
        const current=next.status==='completed'?await request('/production'):null;
        if(!active || canceledExportIdRef.current===jobId)return;
        if(current){setData(current);setStatus('Export saved in Library');}
        setExportJob(next);
        if(next.status==='rendering')timer=setTimeout(poll,600);
        else if(next.status!=='completed')setError(next.error||ui('Export stopped'));
      }catch(e:any){
        if(!active || canceledExportIdRef.current===jobId)return;
        if(!e?.fatal && consecutiveNetErrors<8){
          consecutiveNetErrors++;
          timer=setTimeout(poll,Math.min(3000,600*consecutiveNetErrors));
          return;
        }
        setError(e.message);setExportJob({...exportJob,status:'failed',stage:'Failed'});
      }
    };
    timer=setTimeout(poll,600);return()=>{active=false;clearTimeout(timer);};
  },[exportJob?.id,exportJob?.status]);
  const cancelExport = async () => {
    if (!exportJob || cancelingExport) return;
    const jobId = exportJob.id;
    canceledExportIdRef.current = jobId;
    setCancelingExport(true);
    closeExportMenu();
    try {
      await Promise.allSettled([
        fetch(`${base}/sequence/export/${jobId}/cancel`, { method: 'POST' }),
        fetch(`${base}/sequence/export/cancel-active`, { method: 'POST' }),
      ]);
    } catch {}
    if (alive.current) {
      setExportJob({ ...exportJob, status: 'canceled', stage: 'Canceled', error: 'Export canceled; no partial output was added.' });
      setCancelingExport(false);
      setStatus('Export canceled');
    }
  };
  useEffect(()=>{const handler=(e:BeforeUnloadEvent)=>{if(dirty){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',handler);return()=>window.removeEventListener('beforeunload',handler);},[dirty]);
  // Synchronous draft for callbacks that finish in the same React batch.
  // A pre-submit save must include the last prompt edit and every earlier job.
  const latestStudio=useRef(studio);
  latestStudio.current=studio;
  const change = (next:StudioData | ((prev:StudioData)=>StudioData)) => {
    const prev=latestStudio.current;
    const value=typeof next==='function'?next(prev):{...next,shootingTakes:prev.shootingTakes};
    if(value===prev)return;
    ++editCounter.current;
    dirtyRef.current=true;
    latestStudio.current=value;
    setStudio(value);
    setDirty(true);
    setStatus('Unsaved changes');
  };
  const saveQueue=useRef(Promise.resolve());
  const save = () => {
    const result=saveQueue.current.then(()=>persist(latestStudio.current));
    saveQueue.current=result.then(()=>{},()=>{});
    return result;
  };
  const persist = async (studio:StudioData) => {
    if(!data)throw new Error('Load a project first');
    const edit=editCounter.current;
    setStatus('Saving…');
    let next: ProductionLibrary;
    const checkBase=(snapshot:ProductionLibrary)=>{
      const base=sceneBase.current;
      const protectedEdit=(s?:StudioData|null)=>s&&(s.hybrid||s.storyboard||s.development||s.workshop||s.story||s.sequence?.session||
        s.sequence?.explainer||s.sequence?.overlays?.some(o=>o.motionSource)||
        s.savedSequences?.some(item=>item.sequence.explainer||item.sequence.overlays?.some(o=>o.motionSource)));
      if(base&&snapshot.revision>base.revision&&[studio,base.studio,snapshot.studio].some(protectedEdit)
        &&JSON.stringify(base.studio)!==JSON.stringify(snapshot.studio??null)
        &&JSON.stringify(studio)!==JSON.stringify(snapshot.studio??null))
        throw new Error('The saved scene changed in another editor. Draft retained. Review the other edits before reloading.');
    };
    checkBase(data);
    try {
      next = await request('/studio',{revision:Math.max(data.revision,sceneBase.current?.revision??0),studio});
    } catch (e:any) {
      if (e?.status === 409) {
        const fresh = await request('/production');
        checkBase(fresh);
        next = await request('/studio',{revision:fresh.revision,studio});
      } else {
        throw e;
      }
    }
    if(alive.current){
      sceneBase.current={revision:next.revision,studio:next.studio??null};
      setData(next);
      setError('');
      if(edit===editCounter.current){setDirty(false);dirtyRef.current=false;try{desktopStorage().removeItem(draftKey);}catch{}setStatus('Saved to project');}
    }
    return next as ProductionLibrary;
  };
  const activeSequenceId = sequenceIdentity(studio).id;
  useEffect(()=>{showDraft(undefined);},[activeSequenceId,activeTab,active,projectId]);
  const storyPositions=useRef(new Map<string,number>());
  const [storyTarget,setStoryTarget]=useState<{project:string;id:string;clipId?:string;time:number;guideDeliveryId?:string;pictureOnly?:boolean}|null>(null);
  const changeStory=(next:StudioData, time:number, clipId?:string)=>{
    // A long render may finish after navigation or further edits. Merge
    // only its cache reference into the current graph, preserving the draft.
    if(latestStudio.current!==studio){
      const fresh=next.story?.placements.find(p=>p.renderInPlace &&
        p.renderInPlace.assetId!==studio.story?.placements.find(old=>old.id===p.id)?.renderInPlace?.assetId);
      if(fresh)change(prev=>prev.story?{...prev,story:{...prev.story,placements:prev.story.placements.map(p=>
        p.id===fresh.id&&p.childSequenceId===fresh.childSequenceId?{...p,renderInPlace:fresh.renderInPlace}:p)}}:prev);
      return;
    }
    const id=sequenceIdentity(next).id;
    if(id!==activeSequenceId){
      storyPositions.current.set(projectId+'/'+activeSequenceId,time);
      setStoryTarget({project:projectId,id,clipId,time:storyPositions.current.get(projectId+'/'+id)??0});
    }
    change(()=>next);
  };
  const legacy = React.useMemo(() => loadShootingTakeStore(projectId), [projectId]);
  const takeStore = React.useMemo(
    () => migrateTakes(studio.shootingTakes, legacy, projectId),
    [studio.shootingTakes, legacy, projectId],
  );
  const generateForGap=async(target:GapTarget,prompt:string,params:Record<string,any>)=>{
    if(!alive.current||sequenceIdentity(latestStudio.current).id!==target.sequenceId)throw Error('Sequence changed before submission.');
    change(prev=>({...prev,pendingGapFills:[...(prev.pendingGapFills||[]),target]}));
    try{
      await save();
      await onGenerate(prompt,undefined,undefined,params);
    }catch(error){
      if(alive.current)change(prev=>({...prev,pendingGapFills:prev.pendingGapFills?.filter(t=>t.requestId!==target.requestId)}));
      throw error;
    }
  };
  useEffect(()=>{
    if(!data||busy||!latestStudio.current.pendingGapFills?.length)return;
    const prev=latestStudio.current;
    let next=prev;
    const pending=prev.pendingGapFills.filter(target=>{
      if(logs.some(l=>l.id===target.requestId&&l.status==='failed'))return false;
      if(!data.assets.some(a=>a.generationLogId===target.requestId&&a.kind==='video'&&a.metadata?.duration))return true;
      try{next=placeGapResult(next,target,data.assets,takeStore);}
      catch(e){setStatus(ui('Gap held ·')+' '+e.message);}
      return false;
    });
    if(pending.length===prev.pendingGapFills.length)return;
    change(()=>({...next,pendingGapFills:pending}));
    void save().catch(e=>{if(alive.current)setError(e.message);});
  },[data,studio,logs,takeStore,busy]);
  const updateTakes: TakeProject['update'] = async (fn, flush = false) => {
    if (!alive.current) {
      if (flush) throw new Error('Project closed before submission.');
      return;
    }
    const prev = migrateTakes(latestStudio.current.shootingTakes, legacy, projectId);
    const next = fn(prev);
    if (next === prev) return;
    change((old) => ({ ...old, shootingTakes: next }));
    if (flush) {
      await save();
      if (!alive.current) throw new Error('Project closed before submission.');
    }
  };
  const refreshTakes = async () => {
    try {
      const [next, history] = await Promise.all([request('/production'), request('/history')]);
      if (!alive.current) return;
      setData(next);
      await updateTakes((current) => ({
        ...current,
        jobs: reconcileTakeJobs(current.jobs, history.logs ?? [], next.assets, 15000),
      }));
    } catch (e: any) {
      setError(e.message);
    }
  };
  useEffect(() => {
    if (!data || busy || !takeStore.snapshots.length) return;
    const reconcile = () => {
      if(!alive.current || running.current)return;
      const before=latestStudio.current;
      const current=migrateTakes(before.shootingTakes,legacy,projectId);
      const jobs=reconcileTakeJobs(current.jobs,logs,data.assets,15000);
      const store=jobs.some((j,i)=>j!==current.jobs[i])?{...current,jobs}:current;
      try {
        const next=deliverTakes(before,store,data.assets,projectId);
        if(next!==before)change(()=>next);
      } catch(e:any) {
        setError(e.message);
      }
    };
    reconcile();
    if (takeStore.jobs.some(j => j.status === 'submitting')) {
      const timer = setInterval(reconcile, 1000);
      return () => clearInterval(timer);
    }
  }, [takeStore, logs, data, busy, legacy, projectId]);
  const waitingForMedia=React.useMemo(()=>data?missingTakeMedia(takeStore,data.assets).join(','):'',[takeStore,data]);
  useEffect(()=>{
    if(!waitingForMedia||busy)return;
    let cancelled=false, attempts=0;
    let timer:ReturnType<typeof setTimeout>;
    // Retry the local Library only. Never re-submit a generation. Do not
    // reload the working studio, move the playhead or discard pending edits.
    const retry=async()=>{
      if(cancelled||!alive.current)return;
      try {
        if(!running.current){
          const next:ProductionLibrary=await request('/production');
          if(cancelled||!alive.current)return;
          if(!running.current && next.revision>=(sceneBase.current?.revision??0))
            setData(current=>current&&current.revision>next.revision?current:next);
        }
      } catch { /* Check status stays available after the automatic retries. */ }
      if(!cancelled && ++attempts<12)timer=setTimeout(retry,Math.min(10000,500*2**attempts));
    };
    timer=setTimeout(retry,500);
    return ()=>{cancelled=true;clearTimeout(timer);};
  },[projectId,waitingForMedia,busy,active]);
  const act = async (task:()=>Promise<unknown>) => {
    if(running.current)return;running.current=true;++loadCounter.current;setBusy(true);setError('');
    try{await task();}catch(e:any){if(alive.current){setError(e.message);if(dirtyRef.current)setStatus('Not saved · draft retained');}}finally{running.current=false;if(alive.current)setBusy(false);}
  };
  const autoSaveInFlight = useRef(false);
  useEffect(()=>{
    if((!editOnly&&!workshopPage&&!studio.shootingTakes&&!studio.workshop&&!studio.development&&!sceneBase.current?.studio?.development)||!dirty||!data||error||busy)return;
    const timer=setTimeout(()=>{
      if(running.current||autoSaveInFlight.current)return;
      autoSaveInFlight.current=true;
      void save().catch((e:any)=>{if(alive.current){setError(e.message);if(dirtyRef.current)setStatus('Not saved · draft retained');}}).finally(()=>{autoSaveInFlight.current=false;});
    },1500);
    return()=>clearTimeout(timer);
  },[editOnly,workshopPage,dirty,studio,data?.revision,error,busy]);
  type GuideChoice={source:StudioData;copy:boolean;includeAudio:boolean};
  const [guidePrompt,setGuidePrompt]=useState<{profile:string;report:ReturnType<typeof exportGuideReport>;source:StudioData;includeAudio:boolean}|null>(null);
  const [lowResPrompt,setLowResPrompt]=useState<{delivery:boolean;profile:string;items:LowResClipEntry[];review?:GuideChoice}|null>(null);
  const [externalSelection,setExternalSelection]=useState<{ids:string[];nonce:number}|null>(null);
  const exportSequence = async (delivery=false,profile='standard',force=false,review?:GuideChoice) => {
    closeExportMenu();
    if(review?.source!==latestStudio.current)review=undefined;
    if(!delivery&&!review) {
      const report=exportGuideReport(studio);
      if(report.rows.length||report.voices){
        setGuidePrompt({profile,report,source:studio,includeAudio:false});
        return;
      }
    }
    if(!force&&!delivery){
      const lowRes=findLowResolutionClips(storyPlayback(studio),assets);
      if(lowRes.length>0){
        setLowResPrompt({delivery,profile,items:lowRes,review});
        return;
      }
    }
    const saved=await save();
    const response=await fetch(base+(delivery?'/sequence/delivery':'/sequence/export'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:saved.revision,profile,...(!delivery?{hardware,guideCopy:review?.copy,includeGuideAudio:!!(review?.copy&&review.includeAudio)}:{})})});
    if(!response.ok){const body=await response.json();throw new Error(body.error||'Export failed');}
    if(delivery){const blob=await response.blob();const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='production-delivery.zip';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);setStatus('Delivery ZIP downloaded');}
    else {
      canceledExportIdRef.current = '';
      setExportJob(await response.json());
    }
  };
  const assets = data?.assets || [];
  const activeSequence=sequenceIdentity(studio);
  const [startShooting,setStartShooting]=useState(false);
  React.useLayoutEffect(()=>{
    if(!agentTarget||!active)return;
    switch(agentTarget){
      case 'goDraft':setWorkshopView('draft');break;
      case 'goBoard':setWorkshopView('story');break;
      case 'goCamera':setWorkshopView('camera');break;
      case 'goProduction':setWorkshopView('production');break;
      case 'goStory':setTab('Overview');break;
      case 'goReferences':setTab('References');break;
      case 'goScenes':setTab('Board');break;
      case 'goEditing':case 'goShooting':setStartShooting(agentTarget==='goShooting');setTab('Edit');break;
    }
    setSequenceMenuOpen(false);
    consumeAgentTarget?.();
  },[active,agentTarget]);
  const changeWorkshop=(workshop:StudioData['workshop'])=>change(prev=>({...prev,workshop}));
  const prepareWorkshop=async(workshop:StudioData['workshop'])=>{
    if(!latestStudio.current.workshop)changeWorkshop(workshop);
    if(latestStudio.current.workshop!==workshop)throw Error('Review the current Workshop scene before sending.');
    return await flushSaveBeforeLibraryEdit();
  };
  const openAnimatic=(next:ProductionLibrary,_target:'shooting',placement?:import('../models/guideUpdates').GuideTarget)=>{
    if(!alive.current||!next.studio)return;
    if((sceneBase.current?.revision??0)>next.revision)return;
    ++loadCounter.current;
    const previous=sceneBase.current?.studio;
    if(placement&&dirtyRef.current){
      const current=latestStudio.current;
      const locate=(value:StudioData)=>value&&(sequenceIdentity(value).id===placement.sequenceId?value.sequence:
        value.savedSequences?.find(t=>t.id===placement.sequenceId)?.sequence);
      if(!locate(previous)||JSON.stringify(locate(current))!==JSON.stringify(locate(previous))){
        // Keep the prior revision as a conflict barrier. The ordinary save
        // path will refuse to overwrite a newer cut with a stale local draft.
        setError(ui('The saved scene changed in another editor. Draft retained. Review the other edits before reloading.'));
        return;
      }
      sceneBase.current={revision:next.revision,studio:next.studio};
      setData(next);
      change(prev=>sequenceIdentity(prev).id===placement.sequenceId?{...prev,sequence:next.studio.sequence}:
        {...prev,savedSequences:prev.savedSequences?.map(t=>t.id===placement.sequenceId?{...t,sequence:next.studio.sequence}:t)});
      notifyLibraryChanged(projectId,{localProjectUpdated:true});
      return;
    }
    sceneBase.current={revision:next.revision,studio:next.studio};
    if(dirtyRef.current){
      // A background take may have arrived after the snapshot was committed.
      // Keep the current edit active, with the rendered cut in the timeline list.
      const published={...sequenceIdentity(next.studio),sequence:next.studio.sequence};
      setData(next);
      change(prev=>({...prev,savedSequences:[...(prev.savedSequences??[]),published]}));
      setStatus('Animatic saved in the timeline list. Newer edits kept open.');
      notifyLibraryChanged(projectId,{localProjectUpdated:true});
      return;
    }
    latestStudio.current=next.studio;
    dirtyRef.current=false;setDirty(false);
    try{desktopStorage().removeItem(draftKey);}catch{}
    setData(next);setStudio(shootingBoards(next.studio));setError('');
    setStartShooting(true);
    if(placement){
      setGuideClip(placement.clipId);
      setStoryTarget({project:projectId,id:placement.sequenceId,clipId:placement.clipId,time:placement.from/next.studio.sequence.fps,pictureOnly:true});
    }else setGuideClip(undefined);
    setTab('Edit');setSequenceMenuOpen(false);
    setStatus(ui('Saved {0}',sequenceIdentity(next.studio).name));
    notifyLibraryChanged(projectId,{localProjectUpdated:true});
    onWorkspace?.('Studio');
  };
  const openTab=(key:string)=>{
    if(key==='Workshop'&&onWorkspace){onWorkspace('Workshop');return}
    setTab(key);
    if(workshopPage)onWorkspace?.('Studio');
  };
  const setSequenceName=async()=>{
    const name=await workspaceDialog('Rename session','Session name','Rename',activeSequence.name);
    if(name)change({...studio,activeSequence:{...activeSequence,name}});
  };
  const createSequence=async(shooting=false)=>{
    const mode=shooting?'Shooting':'Edit';
    const name=await workspaceDialog(shooting?ui('New Shooting session'):ui('New Edit session'),'Start with an empty timeline, reference tracks and session bin. Your current session stays in the session list.','Create',mode+' '+((studio.savedSequences?.length||0)+2));
    if(!name)return;
    setStartShooting(shooting);
    change(newSequence(studio,createLocalId(),name));
  };
  const createSceneSession=async(shooting=false)=>{
    const defaultTitle=`Scene ${studio.scenes.length+1}`;
    const title=await workspaceDialog('New Scene','Creates a Scene on the Studio Board with its own empty timeline, reference tracks, and session bin.','Create Scene',defaultTitle);
    if(!title)return;
    setStartShooting(shooting);
    change(createSceneAndSequence(studio,createLocalId(),title));
    setTab('Edit');
  };
  const duplicateSequenceSession=async(sourceId:string,sourceName:string,sourceKind:'scene'|'master'|'edit',baseStudio?:StudioData)=>{
    const working=baseStudio||studio;
    const existingNames=listStudioSequences(working).map(e=>e.name);
    const suggested=suggestDuplicateName(sourceName,existingNames);
    const chosen=await workspaceDialog(
      ui('Duplicate "{0}"',sourceName),
      'Creates an independent new version with all clips, audio, titles, shooting reference tracks, and Scene Rules. The original version stays untouched.',
      'Duplicate',
      suggested,
    );
    if(!chosen)return;
    const newId=createLocalId();
    const next=duplicateSequence(working,sourceId,newId,chosen,{
      asScene:sourceKind==='scene',
      newSceneId:sourceKind==='scene'?createLocalId():undefined,
      makeShotId:createLocalId,
    });
    if(next===working)return;
    setStartShooting(false);
    change(next);
    setTab('Edit');
    setStatus(ui('Duplicated "{0}" → "{1}"',sourceName,chosen));
  };
  const openSceneInWorkspace=(sceneId:string,shooting=false)=>{
    setStartShooting(shooting);
    change(openSceneSequence(studio,sceneId));
    setTab('Edit');
  };
  const allSequences=listStudioSequences(studio);
  const activeSeqEntry=allSequences.find(e=>e.isActive);
  const openAssembleModal=()=>{
    const candidates=allSequences.filter(e=>e.id!==MASTER_SEQUENCE_ID);
    const defaultOrder=candidates.filter(e=>e.kind==='scene'&&e.clipCount>0).map(e=>e.id);
    const fallbackOrder=defaultOrder.length?defaultOrder:candidates.filter(e=>e.clipCount>0).map(e=>e.id);
    setAssembleOrder(fallbackOrder.length?fallbackOrder:candidates.map(e=>e.id));
    setAssembleModalOpen(true);
    setSequenceMenuOpen(false);
  };
  const runAssembleMaster=()=>{
    if(!assembleOrder.length)return;
    const result=assembleMasterCut(studio,assembleOrder,'Master Cut');
    setStartShooting(false);
    change(result.studio);
    setAssembleModalOpen(false);
    setTab('Edit');
    setStatus(ui('Assembled {0} scene(s) into Master Cut ({1}s)',result.assembledCount,result.totalDurationSec.toFixed(1)));
  };
  const addSheet=()=>{
    if(sheets.length>=200)return;
    const item:ReferenceSheet={id:createLocalId(),kind:sheetKind,name:sheetKind+' '+(sheets.filter(v=>v.kind===sheetKind).length+1),notes:'',assetIds:[]};
    change({...studio,referenceSheets:[...sheets,item]});setCurrentSheet(item.id);
  };
  const updateSheet=(patch:Partial<ReferenceSheet>)=>{if(sheet)change({...studio,referenceSheets:sheets.map(v=>v.id===sheet.id?{...v,...patch}:v)});};
  const removeSheet=()=>{if(sheet&&window.confirm(ui('Remove this reference group? Its media files will remain in the Library.'))){
    change({...studio,referenceSheets:sheets.filter(v=>v.id!==sheet.id),defaultReferenceSheetIds:(studio.defaultReferenceSheetIds||[]).filter(id=>id!==sheet.id),shots:studio.shots.map(s=>({...s,referenceSheetIds:(s.referenceSheetIds||[]).filter(id=>id!==sheet.id)}))});setCurrentSheet('');
  }};
  const sheetPicker=(ids:string[],onChange:(ids:string[])=>void)=><div className="space-y-1.5">{sheets.map(v=>{
    const thumb=assets.find(a=>v.assetIds.includes(a.id));
    return <div key={v.id} className="flex items-center gap-2 rounded-lg border border-neutral-800/80 bg-neutral-950/60 p-2 text-xs">
      <SelectionToggle label={ui('Select') + ' '+v.name+' ' + ui('reference sheet')} checked={ids.includes(v.id)} onChange={next=>onChange(next?[...ids,v.id]:ids.filter(id=>id!==v.id))}/>
      {thumb&&<MediaThumbnail url={thumb.url} type={thumb.kind} alt="" className="h-8 w-8 shrink-0 rounded object-cover"/>}
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium text-neutral-200">{v.name}</p>
        <p className="text-[11px] text-neutral-500">{ui(v.kind)} · {v.assetIds.length} {v.assetIds.length===1?ui('image'):ui('images')}</p>
      </div>
    </div>;
  })}{!sheets.length&&<p className="text-xs text-neutral-500">{ui('Create reference groups in the References tab.')}</p>}</div>;
  const onSharedAttached=(next:ProductionLibrary)=>{
    notifyLibraryChanged(projectId,{localProjectUpdated:true});
    ++loadCounter.current;
    if(!data)return;
    setData(next);
    // Deletion also prunes obsolete bin entries in saved sequences.
    if('removedCount' in next && next.removedCount && next.studio && !dirtyRef.current){
      sceneBase.current={revision:next.revision,studio:next.studio};
      setStudio(shootingBoards(next.studio));
    }
    setError('');
    setStatus('Project library updated');
  };
  const flushSaveBeforeLibraryEdit=async()=>{
    if(!dirtyRef.current)return data??undefined;
    return await save();
  };
  const editHybrid=async(fn:(s:StudioData)=>StudioData)=>{
    if(!alive.current||sequenceIdentity(latestStudio.current).id!==activeSequenceId)throw Error('Project closed before submission.');
    change(fn);
    await save();
    if(!alive.current)throw Error('Project closed before submission.');
  };
  // Serialize ingest with autosave. Only the new bin membership belongs
  // on the live draft. A take never replaces pending edits or moves a cut.
  const receiveCameraTake=(action:CameraWork)=>{
    const result=saveQueue.current.then(async()=>{
      if(!alive.current)throw Error('Project closed before submission.');
      if(dirtyRef.current||!sceneBase.current?.studio)await persist(latestStudio.current);
      if(action.kind==='prepare')return;
      const before=sceneBase.current;
      let next:ProductionLibrary;
      if(action.kind==='refresh')next=await request('/production');
      else{
        const upload=action.kind==='receive';
        const response=await fetch(base+'/camera-takes'+(upload?'':'/timing'),{method:'POST',headers:{
          'X-MediaKie-Camera':'1',...(upload?{'X-Camera-Slate':encodeURIComponent(JSON.stringify(action.slate)),
            'X-File-Name':encodeURIComponent(action.name||''),'Content-Type':action.blob.type.split(';')[0]||'video/mp4'}:
            {'Content-Type':'application/json'}),
        },body:upload?action.blob:JSON.stringify(action)});
        const output=await response.json();
        if(!response.ok)throw Error(output.error||'Could not save the take. Check available disk space and try again.');
        next=output;
      }
      const id=action.kind==='receive'?action.slate.id:action.id;
      const asset=next.assets.find(a=>a.cameraTake?.id===id);
      if(!asset)throw Error('The take is not available in the Library.');
      const slate=asset.cameraTake;
      if(alive.current){
        ++loadCounter.current;
        const withTake=(s:StudioData)=>{
          const scene=getSequenceById(s,slate.sequenceId);
          if(!scene)return s;
          const q=cameraInBin(scene.sequence,asset.id);
          return q===scene.sequence?s:updateSequenceById(s,slate.sequenceId,q);
        };
        const live=latestStudio.current;
        let updated=withTake(live);
        if((sceneBase.current?.revision??0)<=next.revision){
          // The recording belongs to the sequence at REC. Another editor
          // may have saved a different active cut while we encoded the take.
          const changed=before?.studio&&JSON.stringify(withTake(before.studio))!==JSON.stringify(next.studio);
          if(changed&&!dirtyRef.current)updated=shootingBoards(next.studio);
          if(!changed||!dirtyRef.current)sceneBase.current={revision:next.revision,studio:next.studio};
        }
        if(updated!==live){latestStudio.current=updated;setStudio(updated);}
        setData(prev=>prev&&prev.revision>next.revision?prev:next);
        notifyLibraryChanged(projectId,{localProjectUpdated:true});
      }
      return asset;
    });
    saveQueue.current=result.then(()=>{},()=>{});
    return result;
  };
  // Motion publishes the overlay and the media in the same project revision.
  // Let SequenceEditor's normal external-change history add exactly one Undo.
  const motionSaved=(next:ProductionLibrary,original:StudioData['sequence'])=>{
    if(!alive.current||!next.studio||(sceneBase.current?.revision??0)>next.revision)return;
    ++loadCounter.current;
    const current=latestStudio.current;
    if(sequenceIdentity(current).id!==sequenceIdentity(next.studio).id||
      JSON.stringify(current.sequence)!==JSON.stringify(original)){
      setError(ui('The saved scene changed in another editor. Draft retained. Review the other edits before reloading.'));
      return;
    }
    sceneBase.current={revision:next.revision,studio:next.studio};
    setData(next);
    if(dirtyRef.current)change(prev=>({...prev,sequence:next.studio.sequence}));
    else{
      latestStudio.current=next.studio;
      setStudio(shootingBoards(next.studio));
      setStatus(ui('Saved {0}',sequenceIdentity(next.studio).name));
    }
    setError('');
    notifyLibraryChanged(projectId,{localProjectUpdated:true});
  };
  // An Explainer switches to a new named sequence and commits one render at a time.
  // Keep the dialog mounted across the keyed editor switch. Never replace intervening edits.
  const explainerSaved=(next:ProductionLibrary,previous:ProductionLibrary)=>{
    const saved=next.studio&&shootingBoards(next.studio);
    const current=JSON.stringify(latestStudio.current);
    if(!alive.current||!saved||dirtyRef.current||(sceneBase.current?.revision??0)>next.revision||
      (current!==JSON.stringify(shootingBoards(previous.studio??emptyStudio()))&&current!==JSON.stringify(saved))){
      throw Error('The saved scene changed in another editor. Draft retained. Review the other edits before reloading.');
    }
    ++loadCounter.current;
    sceneBase.current={revision:next.revision,studio:next.studio};
    latestStudio.current=saved;
    setData(next);setStudio(saved);setStatus(ui('Saved {0}',sequenceIdentity(saved).name));setError('');
    notifyLibraryChanged(projectId,{localProjectUpdated:true});
  };
  const prepareAgent=async(item:ReturnType<typeof newDesign>)=>{
    const current=latestStudio.current.development;
    if (!alive.current || current && activeDesign(current)!==item) throw Error('The design or assistant changed. Review this request again.');
    if(!current)change(prev=>({...prev,development:putDesign(undefined,item)}));
    await saveQueue.current;
    if(dirtyRef.current)await save();
    if (!alive.current || dirtyRef.current || activeDesign(latestStudio.current.development)!==item)
      throw Error('The design or assistant changed. Review this request again.');
    return Math.max(data.revision,sceneBase.current?.revision??0);
  };
  const incomingSketch = useRef<string[]>();
  useEffect(()=>{
    if (!data || activeTab!=='Workshop' || !sketchInput || incomingSketch.current===sketchInput || busy) return;
    incomingSketch.current=sketchInput;
    setWorkshopView('draft');
    clearSketchInput?.();
    const attach = (library:ProductionLibrary) => {
      if(!alive.current)return;
      if(latestStudio.current.development?.items.length>=MAX_DESIGNS) {
        setError(ui('This project has reached its design limit.'));
        return;
      }
      if(!sketchInput.every(id=>library.assets.some(a=>a.id===id && a.kind==='image'))) {
        setError(ui('Some source images are missing. Reopen the Library and select them again.'));
        return;
      }
      const next=attachSources(newDesign(ui('Design {0}',(latestStudio.current.development?.items.length??0)+1)),sketchInput);
      change(prev=>({...prev,development:putDesign(prev.development,next)}));
    };
    if (sketchInput.every(id=>data.assets.some(a=>a.id===id))) attach(data);
    else void act(async()=>{
      const fresh=await request('/production');
      if (!alive.current) return;
      setData(fresh);
      attach(fresh);
    });
  },[data,activeTab,sketchInput,busy]);
  const storeDesignFiles=async(files:File[], approval?:{versionId:string;role:DesignRole})=>{
    if (running.current || !alive.current || !files.length) throw Error('Wait for the current operation to finish.');
    running.current=true;
    ++loadCounter.current;
    setBusy(true);
    setError('');
    const expected=latestStudio.current.development;
    const ids:string[]=[];
    try{
      await saveQueue.current;
      let library=await flushSaveBeforeLibraryEdit();
      // An autosave may have completed since this event handler captured
      // "data". Use that committed revision without adopting a different
      // editor's draft just because its version ID still matches.
      const saved = sceneBase.current;
      if (library.revision < (saved?.revision ?? 0)) {
        const fresh:ProductionLibrary=await request('/production');
        if(JSON.stringify(fresh.studio??null)!==JSON.stringify(saved.studio))
          throw Error('The saved scene changed in another editor. Draft retained. Review the other edits before reloading.');
        library=fresh;
      }
      if(!alive.current || latestStudio.current.development!==expected ||
         (approval && (files.length!==1 || designVersion(activeDesign(expected))?.id!==approval.versionId ||
           JSON.stringify(library.studio?.development)!==JSON.stringify(expected))))
        throw Error('The draft changed. Review it before approving.');
      for (const file of files) {
        if (!alive.current) throw Error('Project closed before submission.');
        const response=await fetch(base+'/assets/import',{
          method:'POST',body:file,
          headers:{
            'Content-Type':file.type || 'application/octet-stream',
            'X-File-Name':encodeURIComponent(file.name),
            'X-Library-Revision':String(library.revision),
            ...(approval?{'X-Workshop-Version':approval.versionId,'X-Workshop-Role':approval.role,
              'X-Asset-Tags':encodeURIComponent(JSON.stringify(['Workshop',approval.role]))}:{}),
          },
        });
        const next=await response.json();
        if(!response.ok) throw Error(next.error||'Unable to import this image.');
        library=next;
        ids.push(library.assets[0].id);
        if (!alive.current) throw Error('Project closed before submission.');
        setData(library);
      }
      if (approval) {
        sceneBase.current={revision:library.revision,studio:library.studio};
        if (latestStudio.current.development!==expected) throw Error('The draft changed. Review it before approving.');
        const next={...latestStudio.current,development:library.studio.development};
        latestStudio.current=next;
        setStudio(next);
        setStatus('Saved to project');
      }
      return {ids,assets:library.assets};
    } finally {
      if(ids.length)notifyLibraryChanged(projectId,{localProjectUpdated:true});
      running.current=false;
      if(alive.current)setBusy(false);
    }
  };
  const orderedShots = studio.scenes.flatMap(scene=>studio.shots.filter(s=>s.sceneId===scene.id));
  const shot = studio.shots.find(s=>s.id===selected);
  const updateShot = (patch:Partial<ProductionShot>) => shot && change({...studio,shots:studio.shots.map(s=>s.id===shot.id?{...s,...patch}:s)});
  const models = enabledModels(disabledIds).filter(m=>m.id!==decompositionModelId && !m.unavailableReason && ['text-to-image','image-to-image','text-to-video','image-to-video','video-to-video'].includes(m.category));
  const model = shot && MODEL_REGISTRY.find(m=>m.id===shot.modelId && m.category===shot.category);
  const addScene = () => change({...studio,scenes:[...studio.scenes,{id:createLocalId(),title:`Scene ${studio.scenes.length+1}`,notes:''}]});
  const buildShot = (sceneId:string,forDesign=false):ProductionShot|undefined => {
    const m=(forDesign && models.find(m=>m.id==='minimax-h3/reference-to-video')) ||
      models.find(m=>m.id==='minimax-h3/text-to-video') || models[0];
    if(!m&&forDesign)return {id:createLocalId(),sceneId,title:ui('Shot {0}',studio.shots.filter(s=>s.sceneId===sceneId).length+1),action:'',camera:'',lighting:'',dialogue:'',duration:6,referenceAssetIds:[],modelId:'',category:'',settings:{}};
    if(!m){setError(ui('Enable a model in Settings → Model Manager before adding a shot.'));return;}
    return {id:createLocalId(),sceneId,title:`Shot ${studio.shots.filter(s=>s.sceneId===sceneId).length+1}`,action:'',camera:'',lighting:'',dialogue:'',duration:6,referenceAssetIds:[],modelId:m.id,category:m.category,settings:{...defaultsFor(m),duration:6}};
  };
  const addShot = (sceneId:string) => {
    const s=buildShot(sceneId);
    if(!s)return;
    change({...studio,shots:[...studio.shots,s]});setSelected(s.id);
  };
  const move = <T extends {id:string;sceneId?:string}>(list:T[],id:string,delta:number) => {const next=[...list];const index=next.findIndex(v=>v.id===id);if(index<0)return next;const siblings=next.map((v,i)=>({v,i})).filter(({v})=>!next[index].sceneId||v.sceneId===next[index].sceneId);const position=siblings.findIndex(({i})=>i===index);const target=siblings[position+delta]?.i;if(target!==undefined)[next[index],next[target]]=[next[target],next[index]];return next;};
  const state = (s:ProductionShot) => s.approvedAssetId?'Approved':logs.some(l=>l.productionShotId===s.id&&l.status==='generating')?'Generating':logs.some(l=>l.productionShotId===s.id&&l.status==='success')?'Needs review':s.action.trim()?'Ready':'Draft';
  const generate = async (ids:string[]) => {
    const targets=orderedShots.filter(s=>ids.includes(s.id));
    if(!targets.length)throw new Error('Select shots to generate');
    const requests=targets.map(s=>({shot:s,...shotRequest(studio,s,assets)}));
    if(requests.some(p=>!modelIsEnabled(p.model,disabledIds)))throw new Error('A selected shot uses a disabled model. Enable it or choose another model.');
    const plans=await Promise.all(requests.map(async p=>({...p,...await jsonRequest('/api/generation/estimate',{logicalModel:p.model.logicalId,input:p.input,sourceType:p.sourceType,sourceDuration:p.sourceDuration})})));
    if(!alive.current)return;
    const designs=targets.flatMap(s=>shotDesigns(studio,s).filter(use=>use.send)
      .map(({item,version})=>ui('{0} · {1} · Version {2}',s.title,item.name,version.number)));
    const summary=[batchEstimate(plans),...(designs.length?[ui('Workshop designs'),...designs]:[])].join('\n');
    if(!window.confirm(ui('Generate {0} shot(s)? {1} Existing approved takes remain unchanged. This may spend provider credits.', plans.length, summary)))return;
    await save();
    for(const p of plans){if(!alive.current)break;await onGenerate(p.input.prompt,p.input.__sourceImage,p.input.__sourceVideo,{...p.input,__studioModel:p.model.logicalId,__studioShotId:p.shot.id,__sourceDuration:p.sourceDuration,__sourceType:p.sourceType,__policy:'manual',__provider:p.provider});}
    if(alive.current){setStatus('Submitted. Review results in Takes / Activity.');const next=await request('/production');setData(next);}
  };
  const addApproved = () => {
    if(orderedShots.some(s=>s.approvedAssetId&&!assets.some(a=>a.id===s.approvedAssetId))){setError(ui('An approved take is unavailable. Reassign it before adding clips.'));return;}
    const clips=orderedShots.filter(s=>s.approvedAssetId).map(s=>{const a=assets.find(a=>a.id===s.approvedAssetId)!;return{id:createLocalId(),assetId:a.id,shotId:s.id,start:0,end:a.metadata.duration || s.duration,volume:1};});
    if(!clips.length){setError(ui('Approve image or video takes first'));return;}
    if(!window.confirm(ui('Append approved takes to the saved sequence? Later approvals will not change these clips.')))return;
    change({...studio,sequence:{...studio.sequence,clips:[...studio.sequence.clips,...clips]}});
  };
  let preview:any;let previewError='';
  if(shot){try{const p=shotRequest(studio,shot,assets);preview={model:p.model.logicalId,input:p.input,sourceDuration:p.sourceDuration,sourceType:p.sourceType};}catch(e:any){previewError=e.message;}}
  const referencePicker = (selectedIds:string[],onChange:(ids:string[])=>void) => <div className="studio-scroll grid max-h-60 grid-cols-2 gap-2 overflow-y-auto rounded-xl border border-neutral-800 bg-neutral-950/60 p-2.5">
    {assets.filter(a=>a.kind==='image'||a.kind==='video').map(a=>{
      const checkedRef=selectedIds.includes(a.id);
      return <div key={a.id} className={`flex flex-col overflow-hidden rounded-lg border bg-neutral-900/80 ${checkedRef?'border-violet-400 ring-1 ring-violet-400/40':'border-neutral-800'}`}>
        <div className="relative">
          <SelectionToggle className="absolute left-1.5 top-1.5 z-10" label={ui('Select reference {0}', a.name)} checked={checkedRef} onChange={next=>onChange(next?[...selectedIds,a.id]:selectedIds.filter(id=>id!==a.id))}/>
          <MediaThumbnail url={a.url} type={a.kind} alt={a.name} className="aspect-video w-full"/>
        </div>
        <div className="p-1.5 text-[11px]">
          <p className="truncate font-medium text-neutral-200">{a.name}</p>
          <p className="truncate text-neutral-500">{a.role}</p>
        </div>
      </div>;
    })}
    {!assets.length&&<p className="col-span-full p-2 text-xs text-neutral-500">{ui('Import references in Library first.')}</p>}
  </div>;
  const hasSequenceMedia = !!studio.story?.placements.some(p=>p.parentSequenceId===activeSequenceId) || studio.sequence.clips.length > 0 || studio.sequence.audio.length > 0 || (studio.sequence.overlays?.length ?? 0) > 0 || (studio.sequence.titles?.length ?? 0) > 0;
  const exportButtons=<>
    {exportJob?.status==='rendering'&&(
      <div className="mb-1 space-y-1.5 rounded-lg border border-violet-500/40 bg-violet-950/40 p-2 text-[11px]">
        <div className="flex items-center justify-between text-violet-200">
          <span className="font-medium">{ui('Exporting ·')} {exportJob.progress ?? 0}%</span>
          <span className="font-mono text-neutral-400">{String(Math.floor(exportElapsedSec/60)).padStart(2,'0')}:{String(exportElapsedSec%60).padStart(2,'0')}</span>
        </div>
        <p className="truncate text-neutral-300">{exportJob.stage||ui('Rendering…')}</p>
        <button type="button" disabled={cancelingExport} onClick={()=>void cancelExport()} className="w-full rounded-lg border border-rose-500/50 bg-rose-500/20 px-2.5 py-1.5 text-xs font-semibold text-rose-100 hover:bg-rose-500/30 disabled:opacity-50">
          {cancelingExport?ui('Canceling…'):ui('Cancel Current Export')}
        </button>
      </div>
    )}
    {(window as any).__MEDIAKIE_DESKTOP__&&<div className="flex items-center justify-between gap-2 text-xs text-neutral-300" title={ui('Uses Apple VideoToolbox GPU Media Engine (auto-falls back to CPU if unavailable)')}><span>{ui('GPU Hardware Encode')}</span><ToggleSwitch label={ui('GPU Hardware Encode')} checked={hardware} onChange={toggleHardware}/></div>}
    {[['standard','Export MP4 + audio'],['high','Export MP4 High Quality'],['prores-lt','Export ProRes LT (.mov)']].map(([profile,label])=><button key={profile} type="button" className={button} disabled={busy||!data||!hasSequenceMedia||exportJob?.status==='rendering'} onClick={()=>void act(()=>exportSequence(false,profile))}>{ui(label)}</button>)}
  </>;
  const videoExportMenu=<div data-monitor-popup className="absolute right-0 top-full z-40 mt-1.5 grid w-60 gap-1.5 rounded-xl border border-neutral-700 bg-neutral-900 p-2.5 shadow-2xl">
    <p className="px-0.5 text-[10px] font-semibold uppercase tracking-wide text-neutral-400">{ui('Render edited video')}</p>
    {exportButtons}
    {studio.sequence.animatic&&<button type="button" className={button} onClick={()=>{closeExportMenu();showProduction(guideClip);}}>{ui('Review in Production')}</button>}
    <div className="my-0.5 border-t border-neutral-800"/>
    <button type="button" className={button} disabled={busy||!data||!hasSequenceMedia} title={ui('Download original clip, overlay, and audio source files with edit manifest JSON')} onClick={()=>void act(()=>exportSequence(true))}>{ui('Delivery ZIP (assets + manifest)')}</button>
  </div>;

  const shotTakes = shot ? assets.filter(a=>a.generationLogId&&logs.some(l=>l.id===a.generationLogId&&l.productionShotId===shot.id)) : [];
  const boardDesigns = React.useMemo(()=>activeTab==='Board' ? designApprovals(studio.development) : undefined,
    [activeTab,studio.development]);
  const boardThumb = (s:ProductionShot) => {
    const id=s.approvedAssetId || s.storyboardAssetId || boardDesigns?.get(s.workshopUses?.[0]?.approvalId)?.approval.assetId;
    return id ? assets.find(a=>a.id===id) : undefined;
  };
  const shotThumb = shot && boardThumb(shot);
  const agentArea:AgentArea=activeTab==='Workshop'?({
    draft:'Draft & Sketch',camera:'Camera Lab',story:'Story Board',production:'Production',
  } as const)[workshopMode]:activeTab==='Overview'?'Story':activeTab==='References'?'References':
    activeTab==='Board'?'Scenes':'Video Editor';
  const shotScene=shot?.sceneId??(studio.scenes.length===1?studio.scenes[0].id:undefined);
  const studioActions:Actions=activeTab==='Overview'?{
    appendStory:value=>change({...studio,brief:appendText(studio.brief,value)}),
    appendDirection:value=>change({...studio,look:appendText(studio.look,value)}),
  }:activeTab==='References'?{
    ...(sheet&&{referenceNotes:value=>updateSheet({notes:appendText(sheet.notes,value)})}),
    ...adjacent(sheets,sheet?.id,setCurrentSheet),
  }:activeTab==='Board'?{
    ...(studio.scenes.length<100&&{newScene:addScene}),
    ...(shotScene&&models.length>0&&studio.shots.length<1000&&{addShot:()=>addShot(shotScene)}),
    ...(shot&&{shotNotes:value=>{setInspectorTab('direction');updateShot({action:appendText(shot.action,value)});}}),
    ...adjacent(orderedShots,shot?.id,setSelected),
  }:{};
  useAgentTools(active?{
    area:agentArea,actions:data?studioActions:{},blocked:busy||!!agentTarget,
    revision:[activeTab,studio,selected,sheet?.id],priority:1,
    label:activeTab==='References'?sheet?.name:activeTab==='Board'?shot?.title:'',
    summary:activeTab==='Overview'?[studio.brief,studio.look].filter(Boolean).join('\n'):
      activeTab==='References'&&sheet?[sheet.name,sheet.notes].join('\n'):
      activeTab==='Board'&&shot?[shot.title,shot.action,shot.camera,shot.lighting].filter(Boolean).join('\n'):
      ui('{0} scenes · {1} shots',studio.scenes.length,studio.shots.length),
  }:undefined);

  return <section className="flex min-h-0 flex-1 flex-col">
    {/* Keep the editor controls together when a narrow workspace needs a second row. */}
    <header data-testid="production-toolbar" data-mode={editOnly?'editor':activeTab==='Edit'?'studio-edit':'studio'} data-desktop={!!appBar} className="production-bar flex h-11 shrink-0 items-center justify-between gap-2 border-b border-neutral-800/90 bg-neutral-900/70 px-2.5">
      <div className="production-project flex min-w-0 items-center gap-1.5">
        {appBar && (
          <>
            <button
              type="button"
              onClick={appBar.onToggleSidebar}
              aria-label={ui('Toggle navigation sidebar')}
              {...shortcutHint(['Mod+Backslash'],ui('Main Menu'))}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-neutral-800 bg-neutral-950/70 px-2 text-xs text-neutral-300 hover:bg-neutral-800 hover:text-white"
            >
              <PanelLeftOpen className="h-3.5 w-3.5" />
            </button>
            <div className="flex items-center gap-1 rounded-lg border border-neutral-800/90 bg-neutral-950/70 px-2 py-1">
              <FolderOpen className="h-3.5 w-3.5 shrink-0 text-violet-300" />
              <select
                aria-label={ui('Current project')}
                value={appBar.currentProjectId || ''}
                onChange={(event) => appBar.onSelectProject(event.target.value || null)}
                className="max-w-[125px] truncate bg-transparent text-xs font-medium text-neutral-200 focus:outline-none"
              >
                <option value="">{ui('No project open')}</option>
                {appBar.projects.map((project) => (
                  <option key={project.id} value={project.id} className="bg-neutral-900">
                    {project.name}
                  </option>
                ))}
              </select>
              {!appBar.nativeMenu&&<button
                type="button"
                onClick={appBar.onNewProject}
                data-tip={ui('New project')}
                aria-label={ui('Create new project')}
                className="grid h-5 w-5 place-items-center rounded text-neutral-400 hover:bg-neutral-800 hover:text-violet-200"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>}
            </div>
          </>
        )}
        <h2 className={appBar ? (editOnly ? 'hidden xl:inline truncate text-xs font-semibold text-neutral-300' : 'sr-only') : 'text-sm font-semibold text-neutral-100'}>
          {editOnly ? ui('Video Editor') : ui('Production studio')}
        </h2>
      </div>

      {!editOnly && (
        <nav className="flex shrink-0 items-center gap-0.5 rounded-lg border border-neutral-800 bg-neutral-950/70 p-0.5" data-ui-role="project-workspace" aria-label={ui('Project workspace')}>
          {([['Workshop','Workshop'],['Overview','Story'],['References','References'],['Board','Scenes'],['Edit','Edit']] as const).map(([key,label])=><button key={key} type="button" className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${activeTab===key?'bg-violet-600 text-white shadow-sm':'text-neutral-400 hover:text-neutral-100'}`} onClick={()=>openTab(key)} aria-pressed={activeTab===key} data-tab={key}>{key==='Edit'?ui('Timeline'):ui(label)}{key==='Board'&&studio.scenes.length>0?` (${studio.scenes.length})`:''}</button>)}
        </nav>
      )}

      <div className="production-actions flex min-w-0 items-center gap-1.5">
        {data && activeTab==='Edit' && (
          <div ref={sequenceMenuRef} className="production-sequence relative">
            <button
              type="button"
              aria-expanded={sequenceMenuOpen}
              aria-label={ui('Switch scene or timeline')} title={ui('Switch scene/timeline, create a new scene, or assemble Master Cut')}
              onClick={()=>setSequenceMenuOpen(v=>!v)}
              className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-violet-500/40 bg-neutral-950/90 px-2 text-xs font-medium text-neutral-100 hover:bg-neutral-800"
            >
              <Film size={12} className="shrink-0 text-violet-300"/>
              <span data-sequence-kind={activeSeqEntry?.kind||'edit'} className={`rounded px-1 py-0.5 text-[9px] font-bold uppercase tracking-wider ${activeSeqEntry?.kind==='master'?'bg-amber-500/20 text-amber-200':activeSeqEntry?.kind==='scene'?'bg-teal-500/20 text-teal-200':'bg-violet-500/20 text-violet-200'}`}>
                {activeSeqEntry?.kind==='master'?ui('Master'):activeSeqEntry?.kind==='scene'?ui('Scene'):ui('Edit')}
              </span>
              <span className="sequence-name max-w-[120px] truncate" title={activeSequence.name}>{activeSequence.name}</span>
              {allSequences.length>1&&<span className="rounded-full bg-neutral-800 px-1.5 text-[10px] font-mono text-neutral-400">{allSequences.length}</span>}
              <ChevronDown size={12} className="shrink-0 text-neutral-400"/>
            </button>
            <div data-monitor-popup className={sequenceMenuOpen ? 'absolute right-0 top-full z-40 mt-1.5 w-72 space-y-2.5 rounded-xl border border-neutral-700 bg-neutral-900 p-2.5 shadow-2xl' : 'hidden'}>
              <div className="space-y-1">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400">{ui('Project Scenes & Timelines (')}{allSequences.length})</p>
                <div className="max-h-44 space-y-1 overflow-y-auto pr-0.5">
                  {allSequences.map(entry=><div key={entry.id} className={`flex items-center gap-1 rounded-lg border transition-colors ${entry.isActive?'border-violet-400 bg-violet-500/20 text-white':'border-neutral-800 bg-neutral-950/60 text-neutral-300 hover:bg-neutral-800'}`}>
                    <button type="button" disabled={busy||exportJob?.status==='rendering'}
                      onClick={()=>{setStartShooting(false);change(switchSequence(studio,entry.id));setSequenceMenuOpen(false);}}
                      className="flex min-w-0 flex-1 items-center justify-between gap-2 px-2 py-1.5 text-left text-xs">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span className={`shrink-0 rounded px-1 py-0.5 text-[9px] font-bold uppercase ${entry.kind==='master'?'bg-amber-500/20 text-amber-200':entry.kind==='scene'?'bg-teal-500/20 text-teal-200':'bg-neutral-800 text-neutral-400'}`}>
                          {entry.kind==='master'?ui('Master'):entry.kind==='scene'?ui('Scene'):ui('Edit')}
                        </span>
                        <span className="truncate font-medium">{entry.name}</span>
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-neutral-400">{entry.clipCount}{ui('c ·')} {entry.durationSec.toFixed(1)}{ui('s')}</span>
                    </button>
                    <button type="button" data-testid={`duplicate-sequence-${entry.id}`}
                      aria-label={ui('Duplicate {0}', entry.name)}
                      title={ui('Duplicate "{0}" as a new version', entry.name)}
                      disabled={busy||exportJob?.status==='rendering'||(studio.savedSequences?.length||0)>=99}
                      onClick={e=>{e.stopPropagation();setSequenceMenuOpen(false);void duplicateSequenceSession(entry.id,entry.name,entry.kind);}}
                      className="mr-1 shrink-0 rounded p-1 text-neutral-400 hover:bg-neutral-700/80 hover:text-white disabled:opacity-40">
                      <Copy size={11}/>
                    </button>
                  </div>)}
                </div>
              </div>
              <label className="sr-only">
                {ui('Editing timeline')}
                <select aria-label={ui('Editing timeline')} value={activeSequence.id} disabled={busy||exportJob?.status==='rendering'} onChange={e=>{setStartShooting(false);change(switchSequence(studio,e.target.value));}}>
                  <option value={activeSequence.id}>{activeSequence.name}</option>
                  {studio.savedSequences?.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-1.5 border-t border-neutral-800 pt-2">
                <button type="button" className={`${button} border-teal-500/40 bg-teal-500/10 text-teal-200 hover:bg-teal-500/20`} disabled={busy||exportJob?.status==='rendering'||(studio.savedSequences?.length||0)>=99} onClick={()=>{void createSceneSession(false);setSequenceMenuOpen(false);}}>{ui('+ New Scene')}</button>
                <button type="button" className={`${button} border-amber-500/40 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20`} disabled={busy||exportJob?.status==='rendering'||allSequences.filter(e=>e.id!==MASTER_SEQUENCE_ID).length<1} onClick={openAssembleModal}><Layers size={12}/>{ui('Assemble Master')}</button>
                <button type="button" className={button} disabled={busy||exportJob?.status==='rendering'||(studio.savedSequences?.length||0)>=99} onClick={()=>{createSequence();setSequenceMenuOpen(false);}}>{ui('+ New edit')}</button>
                <button type="button" className={button} disabled={busy||exportJob?.status==='rendering'||(studio.savedSequences?.length||0)>=99} onClick={()=>{createSequence(true);setSequenceMenuOpen(false);}}>{ui('+ New shooting')}</button>
                <button type="button" data-testid="duplicate-current-sequence-btn" className={`${button} border-violet-500/40 bg-violet-500/10 text-violet-200 hover:bg-violet-500/20`} disabled={busy||exportJob?.status==='rendering'||(studio.savedSequences?.length||0)>=99} onClick={()=>{setSequenceMenuOpen(false);void duplicateSequenceSession(activeSequence.id,activeSequence.name,activeSeqEntry?.kind||'edit');}}><Copy size={11}/>{ui('Duplicate current')}</button>
                <button type="button" className={button} disabled={busy||exportJob?.status==='rendering'} onClick={()=>{setSequenceName();setSequenceMenuOpen(false);}}>{ui('Rename current')}</button>
              </div>
            </div>
          </div>
        )}

        {activeTab==='Edit' && <div ref={setEditorHeaderSlot} className="production-controls flex items-center gap-1" />}

        <button
          type="button"
          aria-label={ui('Browse Shared Library')} data-tip="" data-bar-action="library"
          className={`inline-flex h-7 items-center gap-1 rounded-lg border border-neutral-700/80 bg-neutral-950/70 text-xs font-medium text-neutral-200 hover:bg-neutral-800 disabled:opacity-40 ${appBar && activeTab==='Edit' ? 'w-7 justify-center px-0' : 'px-2'}`}
          disabled={!data||busy}
          onClick={()=>setSharedOpen(true)}
        >
          <FolderOpen size={13} className="shrink-0 text-violet-300"/>
          <span className={appBar && activeTab==='Edit' ? 'sr-only' : 'hidden xl:inline'}>{ui('Browse Shared Library')}</span>
        </button>

        <span className="production-status hidden w-32 shrink-0 truncate text-[11px] text-neutral-400 2xl:inline" title={ui(status)} role="status">{ui(status)}</span>

        <button type="button" aria-label={ui('Save project')} data-bar-action="save" data-tip={status?ui('Save project ·') + ' '+ui(status):ui('Save project')} className={dirty?`${button} h-7 border-violet-500 bg-violet-600 text-white hover:bg-violet-500`:`${button} h-7`} disabled={busy||!data} onClick={()=>void act(save)}>
          <Save size={12}/>
          <span className={activeTab==='Edit'?'save-label hidden lg:inline':'save-label'}>{ui('Save project')}</span>
        </button>

        {activeTab==='Edit' ? (
          exportJob?.status==='rendering' ? (
            <div className="export-progress flex items-center gap-1">
              <span role="status" className="inline-flex h-7 items-center justify-center gap-1.5 rounded-lg border border-violet-500/50 bg-violet-600/25 px-2.5 text-xs font-medium text-violet-100">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-violet-300"/>
                <span className="tabular-nums" aria-label={ui('Exporting') + ' '+(exportJob.progress ?? 0)+'%'}><span className="export-label">{ui('Export')} </span>{exportJob.progress ?? 0}%</span>
              </span>
              <button type="button" disabled={cancelingExport} onClick={()=>void cancelExport()} className="inline-flex h-7 items-center gap-1 rounded-lg border border-rose-500/60 bg-rose-600/25 px-2.5 text-xs font-semibold text-rose-100 hover:bg-rose-600/40 disabled:opacity-50" aria-label={cancelingExport?ui('Stopping…'):ui('Cancel export')} title={ui('Stop current video export')}>
                <X size={12}/>
                <span className="sr-only">{cancelingExport?ui('Stopping…'):ui('Cancel')}</span>
              </button>
            </div>
          ) : (
            <details ref={exportMenuRef} className="relative" onKeyDown={e=>{if(e.key==='Escape'){e.currentTarget.open=false;e.currentTarget.querySelector('summary')?.focus();}}}>
              <summary data-ui-role="export-video" aria-label={ui('Export Video')} className="inline-flex h-7 cursor-pointer list-none items-center gap-1 rounded-lg bg-violet-600 px-2.5 text-xs font-medium text-white hover:bg-violet-500" title={ui('Render and export the edited movie')}>
                <Film size={12}/>
                <span className="export-label">{ui('Export Video')}</span>
                <ChevronDown size={12}/>
              </summary>
              {videoExportMenu}
            </details>
          )
        ) : (
          <button type="button" aria-label={ui('Reload')} data-tip="" data-bar-action="reload" className={`${button} h-7`} disabled={busy} onClick={()=>{if(!dirty||window.confirm(ui('Discard unsaved studio edits and reload?'))){desktopStorage().removeItem(draftKey);void load();}}}><RotateCw size={16}/></button>
        )}

        {appBar && (
          <>
            <CreditBalanceButton credits={appBar.credits} isLoadingCredits={appBar.isLoadingCredits}
              creditError={appBar.creditError} onRefreshCredits={appBar.onRefreshCredits}/>
            <button
              type="button"
              onClick={appBar.onOpenActivity}
              data-ui-role="open-activity-drawer" aria-label={ui('Open activity drawer')}
              data-tip={ui('Activity Log ·') + ' '+appBar.activeJobCount+' ' + ui('running')}
              className="inline-flex h-7 w-12 shrink-0 items-center justify-center gap-1 rounded-md border border-neutral-800 bg-neutral-950/70 px-2 text-xs text-neutral-300 hover:bg-neutral-800"
            >
              <span className={`h-1.5 w-1.5 rounded-full ${appBar.hasGeneratingLogs ? 'bg-amber-400 animate-pulse' : 'bg-emerald-400/70'}`} />
              <span className="font-mono tabular-nums">{appBar.activeJobCount>99?'99+':appBar.activeJobCount}</span>
            </button>
            {appBar.updateButton}
            <AgentButton/>
            {!appBar.nativeMenu&&<>
            {appBar.themeButton}
            <button
              type="button"
              onClick={appBar.onOpenSettings}
              aria-label={ui('Open settings')}
              data-tip={ui('Settings')}
              className="grid h-7 w-7 place-items-center rounded-md border border-neutral-800 bg-neutral-950/70 text-neutral-400 hover:bg-neutral-800 hover:text-neutral-100"
            >
              <SettingsIcon className="h-3.5 w-3.5" />
            </button>
            </>}
          </>
        )}
      </div>
    </header>

    {/* Conditional Export Progress / Result Strip (0px when idle) */}
    {exportJob && (
      <div data-testid="export-status-bar" className="flex shrink-0 flex-wrap items-center gap-2.5 border-b border-neutral-800/80 bg-neutral-900/85 px-3 py-2 text-xs">
        {exportJob.status==='rendering'?(
          <>
            <span className="inline-flex items-center gap-1.5 rounded-md bg-violet-500/20 px-2 py-0.5 text-[11px] font-medium text-violet-200" role="status">
              <span className="h-2 w-2 animate-pulse rounded-full bg-violet-400"/>
              {exportJob.encoder&&exportJob.encoder+' · '}{exportJob.profile==='high'?ui('High Quality'):exportJob.profile==='prores-lt'?'ProRes LT':ui('Standard')} · {exportJob.progress ?? 0}%
            </span>
            <div className="h-2 w-40 overflow-hidden rounded-full bg-neutral-800 sm:w-56" aria-hidden="true">
              <div className="h-full rounded-full bg-violet-500 transition-[width] duration-300" style={{width:`${Math.max(2,Math.min(100,exportJob.progress||0))}%`}}/>
            </div>
            <span className="truncate text-[11px] text-neutral-300">{cancelingExport?ui('Canceling render…'):(exportJob.stage||ui('Rendering…'))}</span>
            <span className="font-mono text-[11px] tabular-nums text-neutral-500">{String(Math.floor(exportElapsedSec/60)).padStart(2,'0')}:{String(exportElapsedSec%60).padStart(2,'0')}</span>
            <button type="button" disabled={cancelingExport} onClick={()=>void cancelExport()} className="ml-auto inline-flex items-center gap-1 rounded-lg border border-rose-500/50 bg-rose-500/20 px-3 py-1 text-xs font-semibold text-rose-100 hover:bg-rose-500/35 disabled:opacity-50">
              {cancelingExport?ui('Canceling…'):ui('Cancel render')}
            </button>
          </>
        ):(
          <>
            <span className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${exportJob.status==='completed'?'bg-emerald-500/20 text-emerald-200':exportJob.status==='canceled'?'bg-amber-500/20 text-amber-200':'bg-rose-500/20 text-rose-200'}`} role="status">
              {exportJob.status==='completed'&&exportJob.url?(exportJob.profile==='prores-lt'?ui('ProRes LT saved to Project Library'):ui('MP4 saved to Project Library')):exportJob.status==='canceled'?ui('Render canceled'):ui('Render failed · {0}%', exportJob.progress ?? 0)}
            </span>
            {exportJob.status==='completed'&&exportJob.url&&<><RevealInFinder url={exportJob.url} projectId={projectId} className={button}/><a href={exportJob.url} download className="text-xs text-violet-300 underline hover:text-violet-200">{ui('Download a copy')}</a></>}
            {exportJob.encoder&&<span className="text-neutral-400">{exportJob.encoder}</span>}
            <button type="button" onClick={()=>{setExportJob(null);setError('');}} className="ml-auto rounded px-2 py-0.5 text-[11px] text-neutral-400 hover:bg-neutral-800 hover:text-white">{ui('Dismiss')}</button>
          </>
        )}
      </div>
    )}

    {guidePrompt&&<div data-monitor-popup className="fixed inset-0 z-[102] grid place-items-center bg-black/70 p-4" onKeyDown={e=>{if(e.key==='Escape')setGuidePrompt(null);}}>
      <div role="dialog" aria-modal="true" aria-label={ui('Before final export')} data-testid="guide-export-check" className="max-h-[86vh] w-full max-w-lg space-y-4 overflow-auto rounded-xl border border-neutral-700 bg-neutral-900 p-5 text-sm text-neutral-200">
        <h3 className="text-base font-semibold text-amber-200">{ui('Before final export')}</h3>
        {!!guidePrompt.report.rows.length&&<>
          <p>{ui('Review {0} guides, test takes or changed clips, including linked edits.',guidePrompt.report.rows.length)}</p>
          <ul className="max-h-48 space-y-1 overflow-auto rounded-lg bg-black/30 p-3">
            {guidePrompt.report.rows.map((row,i)=><li key={i}>{row.name} · {row.frame} f · {ui(row.reason)}</li>)}
          </ul>
        </>}
        {!!guidePrompt.report.voices&&<>
          <p>{ui('{0} guide audio cues are excluded from the final mix.',guidePrompt.report.voices)}</p>
          <div className="flex items-center justify-between gap-3" data-testid="guide-mix">
            <span>{ui('Include rehearsal audio in this guide copy')}</span>
            <ToggleSwitch label={ui('Include rehearsal audio in this guide copy')} checked={guidePrompt.includeAudio}
              onChange={includeAudio=>setGuidePrompt({...guidePrompt,includeAudio})}/>
          </div>
        </>}
        <div className="flex flex-wrap gap-2">
          <button type="button" autoFocus className={button} onClick={()=>setGuidePrompt(null)}>{ui('Cancel')}</button>
          <button type="button" className={button} onClick={()=>{const row=guidePrompt.report.rows[0];setGuidePrompt(null);
            if(row)change(switchSequence(studio,row.id));showProduction(row?.clipId);}}>{ui('Review in Production')}</button>
          {([true,false] as const).map(copy=><button type="button" className={button} key={String(copy)} data-export-guide={String(copy)}
            onClick={()=>{const p=guidePrompt;setGuidePrompt(null);void act(()=>exportSequence(false,p.profile,false,{source:p.source,copy,includeAudio:copy&&p.includeAudio}));}}>
            {copy?ui('Export as guide'):ui('Reviewed · export picture')}</button>)}
        </div>
      </div>
    </div>}
    {lowResPrompt&&<div data-monitor-popup role="dialog" aria-modal="true" aria-label={ui('Low-resolution clips before export')} data-testid="low-res-export-dialog" className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md space-y-3 rounded-2xl border border-amber-500/40 bg-neutral-900 p-4 text-xs shadow-2xl">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-amber-200">{ui('Clips below')} {(studio.sequence.frameSize?studio.sequence.frameSize.width+'×'+studio.sequence.frameSize.height:resolutionLabel(studio.sequence.resolution))} {ui('detected')}</h3>
            <p className="mt-1 text-neutral-300">
              {lowResPrompt.items.length} {lowResPrompt.items.length===1?ui('clip is'):ui('clips are')} {ui('lower than your')} {(studio.sequence.frameSize?studio.sequence.frameSize.width+'×'+studio.sequence.frameSize.height:resolutionLabel(studio.sequence.resolution))} {ui('export target. Upscale and approve them first, or export keeping their original resolution?')}
            </p>
          </div>
        </div>
        <ul className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-neutral-800 bg-neutral-950/70 p-2 font-mono text-[11px] text-neutral-300">
          {lowResPrompt.items.slice(0,8).map(item=><li key={item.clipId} className="flex items-center justify-between gap-2">
            <span className="truncate">{item.assetName}</span>
            <span className="shrink-0 text-amber-300">{item.sourceHeight}p{item.upscaleStatus==='pending'?' ' + ui('· Review ready'):''}</span>
          </li>)}
          {lowResPrompt.items.length>8&&<li className="text-neutral-500">+{lowResPrompt.items.length-8} {ui('more…')}</li>}
        </ul>
        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <button type="button" onClick={()=>setLowResPrompt(null)} className="rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-1.5 font-medium text-neutral-300 hover:bg-neutral-700 hover:text-white">
            {ui('Cancel')}
          </button>
          <button type="button" data-testid="export-keep-original-btn" onClick={()=>{const req=lowResPrompt;setLowResPrompt(null);void act(()=>exportSequence(req.delivery,req.profile,true,req.review));}} className="rounded-lg border border-neutral-600 bg-neutral-800 px-3 py-1.5 font-medium text-neutral-100 hover:bg-neutral-700">
            {ui('Export Anyway')}
          </button>
          <button type="button" data-testid="export-select-upscale-btn" onClick={()=>{const ids=lowResPrompt.items.map(i=>i.clipId);setLowResPrompt(null);setTab('Edit');setExternalSelection({ids,nonce:Date.now()});}} className="rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-500">
            {ui('Upscale Before Export')}
          </button>
        </div>
      </div>
    </div>}
    {sharedOpen&&<SharedLibraryPicker projectId={projectId} onAttached={onSharedAttached} onHistoryChanged={onHistoryChanged} onClose={()=>setSharedOpen(false)}/>}
    {error&&<p role="alert" className="mx-3 mt-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">{ui(error)}</p>}

    {!data?<p data-agent-block className="p-6 text-sm text-neutral-400">{ui('Loading studio…')}</p>:<fieldset disabled={busy} className="flex min-h-0 min-w-0 flex-1 flex-col">
    {activeTab==='Workshop' && active && <>
      <React.Suspense fallback={<p data-agent-block className="p-6 text-sm text-neutral-400">{ui('Loading Workshop…')}</p>}>
        {cameraView ? <CameraLab onOpenShortcuts={onOpenShortcuts?()=>onOpenShortcuts('camera'):undefined} initialShot={cameraSelection?.id===studio.workshop?.activeId?cameraSelection?.shot:undefined}
          onSelected={()=>setCameraSelection(undefined)} views={workshopViews} studio={studio} assets={assets} projectId={projectId} sequence={studio.sequence} workshop={studio.workshop} onChange={changeWorkshop}
          full={(studio.savedSequences?.length??0)>=99} rendering={exportJob?.status==='rendering'} onSave={prepareWorkshop} onSent={openAnimatic}/>
        : workshopMode==='production' ? <WorkshopProduction key={projectId} views={workshopViews} projectId={projectId} revision={data.revision}
            studio={studio} assets={assets} disabledIds={disabledIds} status={ui(status)} clipId={guideClip} choose={setGuideClip}
            rendering={exportJob?.status==='rendering'} onChange={next=>change(next)}
            camera={(id,shot)=>{
              if(id&&studio.workshop?.scenes.some(c=>c.id===id)){
                changeWorkshop({...studio.workshop,activeId:id});
                setCameraSelection({id,shot});
              }
              setWorkshopView('camera');
            }}
            openStory={id=>{setStoryScene(id);setWorkshopView('story');}}
            openEdit={(next,clipId,time,guideDeliveryId)=>{
              change(next);
              setStoryTarget({project:projectId,id:sequenceIdentity(next).id,clipId,time,guideDeliveryId,pictureOnly:!guideDeliveryId});
              setStartShooting(!!guideDeliveryId);setTab('Edit');setSequenceMenuOpen(false);
              onWorkspace?.(guideDeliveryId?'Studio':'Video Editor');
            }}/>
        : workshopMode==='story' ? <StoryWorkspace key={projectId} projectId={projectId} views={workshopViews} assets={assets} studio={studio}
            sceneId={storyScene} onScene={setStoryScene} status={ui(status)} onChange={patch=>change(prev=>({...prev,...patch}))}
            buildShot={id=>buildShot(id,true)} openDesign={()=>setWorkshopView('draft')}
            openCamera={()=>setWorkshopView('camera')}
            openShot={id=>{setSelected(id);setInspectorTab('references');openTab('Board');}}/>
        : <DraftWorkshop onImageTo3D={onImageTo3D} starterDesign={starterDesign} unsentMessages={unsentMessages.current} views={workshopViews} status={ui(status)} studio={studio} assets={assets} storeFiles={storeDesignFiles} busy={busy}
            projectId={projectId} revision={data.revision} prepareAgent={prepareAgent} openSettings={appBar?.onOpenSettings}
            buildShot={id=>buildShot(id,true)}
            onChange={patch=>change(prev=>({...prev,...patch}))}
            openShot={id=>{setSelected(id);setInspectorTab('references');openTab('Board');}}/>}
      </React.Suspense>
    </>}
    {activeTab!=='Edit' && activeTab!=='Workshop' && <div key={activeTab} className={`studio-scroll min-h-0 flex-1 overflow-y-auto p-3 sm:p-4 ${activeTab==='Overview'||activeTab==='References'?'production-pages':'space-y-3'}`}>
    {activeTab==='Overview'&&<div className="story-layout" data-testid="studio-story">
      <div className="story-writing studio-scroll rounded-xl border border-neutral-800 bg-neutral-900/50">
        <div className="flex items-center justify-between gap-2"><h3 className="text-sm font-semibold text-neutral-200">{ui('Story & Visual Direction')}</h3>
          <button type="button" className={button} onClick={()=>{setWorkshopView('story');openTab('Workshop');}}><Film size={16}/>{ui('Story Board')}</button></div>
        <label className="story-text text-xs font-medium text-neutral-300">{ui('Project brief')}<textarea className={field} aria-label={ui('Project brief')} rows={4} placeholder={ui('Describe the premise, tone, and arc…')} value={studio.brief} onChange={e=>change({...studio,brief:e.target.value})}/></label>
        <div className="story-styles">
          <label className="text-xs font-medium text-neutral-300">{ui('Visual style preset')}
            <select aria-label={ui('Visual style preset')} className={field} value={STYLE_PRESETS.includes(studio.look)?studio.look:''} onChange={e=>{if(e.target.value)change({...studio,look:e.target.value});}}>
              <option value="">{ui('Choose a starting style…')}</option>
              {STYLE_PRESETS.map(style=><option key={style} value={style}>{ui(style)}</option>)}
            </select>
          </label>
          <div className="story-style-options" role="group" aria-label={ui('Visual style preset')}>
            {STYLE_PRESETS.map(style=><button key={style} type="button" aria-pressed={studio.look===style} onClick={()=>change({...studio,look:style})} className={`rounded-md border px-2 py-1 text-[11px] transition-colors ${studio.look===style?'border-violet-500 bg-violet-500/20 text-violet-200':'border-neutral-800 bg-neutral-950/60 text-neutral-400 hover:text-neutral-200'}`}>{ui(style)}</button>)}
          </div>
        </div>
        <label className="story-text text-xs font-medium text-neutral-300">{ui('Visual direction')}<textarea className={field} aria-label={ui('Visual direction')} rows={3} placeholder={ui('Color palette, lens feel, lighting atmosphere…')} value={studio.look} onChange={e=>change({...studio,look:e.target.value})}/></label>
      </div>
      <div className="story-defaults studio-scroll rounded-xl border border-neutral-800 bg-neutral-900/50">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-neutral-200">{ui('Project Default References')}</h3>
          <button type="button" className={button} onClick={()=>setSharedOpen(true)}>{ui('+ Shared Library')}</button>
        </div>
        <div className="story-sheets">
          <h4 className="flex items-center justify-between gap-2 text-xs font-medium text-neutral-400">
            {ui('Default reference sheets')}
            {!!sheets.length&&<span className="text-neutral-500">{ui('{0} of {1} selected',studio.defaultReferenceSheetIds?.length??0,sheets.length)}</span>}
          </h4>
          {sheetPicker(studio.defaultReferenceSheetIds||[],ids=>change({...studio,defaultReferenceSheetIds:ids}))}
        </div>
        <div className="story-gallery">
          <h4 className="text-xs font-medium text-neutral-400">{ui('Default references')}</h4>
          <StudioReferenceGrid assets={assets.filter(a=>a.kind==='image'||a.kind==='video')} selected={studio.defaultReferenceAssetIds}
            change={ids=>change({...studio,defaultReferenceAssetIds:ids})}/>
        </div>
      </div>
    </div>}

    {activeTab==='References'&&<div className={sheet?'sheets-layout':'sheet-start'} data-testid="studio-sheets">
      <aside className="sheet-list rounded-xl border border-neutral-800 bg-neutral-900/50 p-3">
        <div className="flex items-center justify-between"><h3 className="text-sm font-semibold text-neutral-200">{ui('Reference sheets')}</h3><span className="text-xs text-neutral-500">{sheets.length}</span></div>
        <div className="flex gap-1.5">
          <select aria-label={ui('Reference sheet type')} className={`${field} py-1.5 text-xs`} value={sheetKind} onChange={e=>setSheetKind(e.target.value as SheetKind)}>{SHEET_KINDS.map(kind=><option key={kind} value={kind}>{ui(kind)}</option>)}</select>
          <button type="button" className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-violet-500 disabled:opacity-40" data-tip={ui('Create a character, location, object or style sheet to organize consistent references.')} onClick={addSheet} disabled={sheets.length>=200}>{ui('+ Add')}</button>
        </div>
        <div ref={sheetGroups} className="studio-scroll sheet-groups space-y-3">
          {SHEET_KINDS.map(kind=>{
            const group=sheets.filter(v=>v.kind===kind);
            if(!group.length)return null;
            return <div key={kind}>
              <p className="mb-1 text-[12px] font-semibold text-neutral-500">{ui(kind)}</p>
              {group.map(v=>{
                const thumbs=assets.filter(a=>v.assetIds.includes(a.id)).slice(0,3);
                return <button key={v.id} type="button" aria-pressed={sheet?.id===v.id} className={`mb-1 flex w-full items-center gap-2 rounded-lg border p-2 text-left text-xs transition-colors ${v.id===sheet?.id?'border-violet-500/60 bg-violet-500/15 text-violet-100':'border-transparent hover:bg-neutral-800/70 text-neutral-300'}`} onClick={()=>setCurrentSheet(v.id)}>
                  <div className="flex -space-x-1.5 shrink-0">
                    {thumbs.length?thumbs.map(t=><span key={t.id} className="inline-block h-7 w-7 overflow-hidden rounded border border-neutral-900"><MediaThumbnail url={t.url} type={t.kind} alt="" className="h-full w-full object-cover"/></span>):<div className="h-7 w-7 rounded border border-neutral-800 bg-neutral-950"/>}
                  </div>
                  <span className="min-w-0 flex-1 truncate font-medium">{v.name}</span>
                  <span className="rounded bg-neutral-800 px-1.5 py-0.5 font-mono text-[10px] text-neutral-400">{v.assetIds.length}</span>
                </button>;
              })}
            </div>;
          })}
        </div>
      </aside>
      {sheet?<div key={sheet.id} className="studio-scroll sheet-details rounded-xl border border-neutral-800 bg-neutral-900/50">
        <div className="flex flex-wrap items-end gap-3 border-b border-neutral-800 pb-3">
          <label className="min-w-48 flex-1 text-xs font-medium text-neutral-300">{ui('Name')}<input className={`${field} mt-1`} value={sheet.name} onChange={e=>updateSheet({name:e.target.value})}/></label>
          <button type="button" className={button} onClick={()=>setSharedOpen(true)}>{ui('Add images from Shared Library')}</button>
          <button type="button" className={`${button} border-red-500/30 text-red-300 hover:bg-red-500/10`} onClick={removeSheet}><Trash2 size={12}/>{ui('Remove sheet')}</button>
        </div>
        <label className="block text-xs font-medium text-neutral-300">{ui('Continuity notes / view descriptions')}<textarea className={`${field} mt-1`} rows={2} placeholder={ui('Describe wardrobe, lighting rules, or view angles…')} value={sheet.notes} onChange={e=>updateSheet({notes:e.target.value})}/></label>
        {sheet.assetIds.length>0&&<div className="space-y-2 rounded-xl border border-violet-500/25 bg-violet-500/5 p-3">
          <p className="text-xs font-medium text-violet-200">{ui('Selected images')} · {sheet.assetIds.length}</p>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {assets.filter(a=>sheet.assetIds.includes(a.id)).map(a=><div key={a.id} className="relative w-28 shrink-0 overflow-hidden rounded-lg border border-violet-400/50 bg-neutral-950">
              <MediaThumbnail url={a.url} type={a.kind} alt={a.name} className="aspect-video w-full"/>
              <div className="flex items-center gap-1 pl-1.5">
                <p className="min-w-0 flex-1 truncate text-[10px] text-neutral-300" title={a.name}>{a.name}</p>
                <button type="button" aria-label={ui('Remove {0} from sheet', a.name)} onClick={()=>updateSheet({assetIds:sheet.assetIds.filter(id=>id!==a.id)})} className="grid size-7 shrink-0 place-items-center rounded text-neutral-300 hover:bg-neutral-800 hover:text-white"><X size={13}/></button>
              </div>
            </div>)}
          </div>
        </div>}
        <div className="sheet-gallery">
          <input className={field} value={sheetSearch} onChange={e=>setSheetSearch(e.target.value)} placeholder={ui('Search working-bin images…')} aria-label={ui('Search reference images')}/>
          <StudioReferenceGrid sheet selected={sheet.assetIds} change={assetIds=>updateSheet({assetIds})} searching={!!sheetSearch.trim()}
            assets={assets.filter(a=>a.kind==='image'&&[a.name,a.role,...a.tags].join(' ').toLowerCase().includes(sheetSearch.toLowerCase()))}/>
        </div>
      </div>:null}
    </div>}

    {activeTab==='Board'&&<>
      <div className={studio.scenes.length?'flex flex-wrap items-center justify-between gap-2':'scenes-start'}>
        {!studio.scenes.length&&<><Clapperboard size={28}/><h3>{ui('Scenes')}</h3></>}
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={`${button} border-teal-500/40 bg-teal-500/15 text-teal-100 hover:bg-teal-500/25`} onClick={addScene}><Plus size={13}/>{ui('New Scene')}</button>
          <button type="button" className={`${button} border-amber-500/40 bg-amber-500/15 text-amber-100 hover:bg-amber-500/25`} data-tip={ui('Each scene opens its own Edit / Shooting timeline. Use')+' '+ui('Assemble Master Cut')+' '+ui('to combine scenes into one story.')} disabled={allSequences.filter(e=>e.id!==MASTER_SEQUENCE_ID).length<1} onClick={openAssembleModal}><Layers size={13}/>{ui('Assemble Master Cut')}</button>
          {!!studio.shots.length&&<><button type="button" className={checked.length?`${button} border-violet-500 bg-violet-600 text-white hover:bg-violet-500`:button} onClick={()=>void act(()=>generate(checked))}><Sparkles size={13}/>{ui('Generate selected (')}{checked.length})</button>
          <button type="button" className={button} onClick={()=>void act(()=>generate(studio.shots.filter(s=>!s.approvedAssetId&&!logs.some(l=>l.productionShotId===s.id&&['generating','success'].includes(l.status))).map(s=>s.id)))}>{ui('Generate missing takes')}</button></>}
        </div>
      </div>
      <div className={`grid items-start gap-4 ${shot?'xl:grid-cols-[minmax(0,1fr)_360px]':''}`}>
        <div className="space-y-4">
          {studio.scenes.map((scene,sceneIdx)=>{
            const sceneShots=studio.shots.filter(s=>s.sceneId===scene.id);
            const linkedSeq=allSequences.find(e=>e.id===sceneSequenceId(scene.id));
            return <section key={scene.id} className="rounded-xl border border-neutral-800 bg-neutral-900/40 p-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md bg-neutral-800 px-2 py-0.5 font-mono text-[11px] font-semibold text-neutral-400">S{String(sceneIdx+1).padStart(2,'0')}</span>
                <input aria-label={ui('Scene title')} className="min-w-32 flex-1 rounded-lg border border-transparent bg-transparent px-2 py-1 text-sm font-semibold text-neutral-100 hover:border-neutral-800 focus:border-violet-500 focus:bg-neutral-950 focus:outline-none" value={scene.title} onChange={e=>change(renameSceneWithSequence(studio,scene.id,e.target.value))}/>
                <span className="rounded-full border border-neutral-800 bg-neutral-950/80 px-2 py-0.5 font-mono text-[10px] text-neutral-400">
                  {linkedSeq&&linkedSeq.clipCount>0?ui('{0} clips · {1}s', linkedSeq.clipCount, linkedSeq.durationSec.toFixed(1)):ui('Empty timeline')}
                </span>
                <button type="button" className="inline-flex items-center gap-1 rounded-lg border border-teal-500/40 bg-teal-500/15 px-2.5 py-1.5 text-xs font-medium text-teal-100 hover:bg-teal-500/30" onClick={()=>openSceneInWorkspace(scene.id,true)} title={ui('Open this scene in Shooting Mode with its own Reference Tracks & Scene Bin')}><Clapperboard size={12}/>{ui('Shoot Scene')}</button>
                <button type="button" className="inline-flex items-center gap-1 rounded-lg border border-violet-500/40 bg-violet-500/15 px-2.5 py-1.5 text-xs font-medium text-violet-100 hover:bg-violet-500/30" onClick={()=>openSceneInWorkspace(scene.id,false)} title={ui('Open this scene in Video Editor')}><Film size={12}/>{ui('Edit Scene')}</button>
                <button type="button" className={button} disabled={(studio.savedSequences?.length||0)>=99} onClick={()=>{const prepared=linkedSeq?studio:openSceneSequence(studio,scene.id);const targetSeqId=sceneSequenceId(scene.id);void duplicateSequenceSession(targetSeqId,scene.title,'scene',prepared);}} title={ui('Duplicate this scene & timeline as a new version')}><Copy size={12}/>{ui('Duplicate')}</button>
                <button type="button" className={button} onClick={()=>change({...studio,scenes:move(studio.scenes,scene.id,-1)})} aria-label={ui('Move scene up')}><ArrowUp size={12}/></button>
                <button type="button" className={button} onClick={()=>change({...studio,scenes:move(studio.scenes,scene.id,1)})} aria-label={ui('Move scene down')}><ArrowDown size={12}/></button>
                <button type="button" className="inline-flex items-center gap-1 rounded-lg bg-violet-600/20 px-2.5 py-1.5 text-xs font-medium text-violet-200 hover:bg-violet-600/35" onClick={()=>addShot(scene.id)}><Plus size={12}/>{ui('Shot')}</button>
                <button type="button" className={button} onClick={()=>{if(window.confirm(ui('Remove scene and its shots? Media and saved timeline clips are retained.')))change({...studio,...removeFromStory(studio,scene.id)});}}>{ui('Remove')}</button>
              </div>
              <textarea aria-label={ui('Scene notes')} className="mt-1.5 w-full resize-none rounded-lg border border-neutral-800/70 bg-neutral-950/50 px-2.5 py-1.5 text-xs text-neutral-300 placeholder:text-neutral-600 focus:border-violet-500 focus:outline-none" rows={1} placeholder={ui('Scene notes…')} value={scene.notes} onChange={e=>change({...studio,scenes:studio.scenes.map(s=>s.id===scene.id?{...s,notes:e.target.value}:s)})}/>
              <div className={`mt-3 grid gap-3 ${shot?'sm:grid-cols-2 lg:grid-cols-3':'sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'}`}>
                {sceneShots.map((s,idx)=>{
                  const pinned=s.workshopUses??[];
                  const a=boardThumb(s);
                  const shotState=state(s);
                  const takeCount=assets.filter(item=>item.generationLogId&&logs.some(l=>l.id===item.generationLogId&&l.productionShotId===s.id)).length;
                  return <article key={s.id} className={`group flex flex-col overflow-hidden rounded-xl border bg-neutral-950/80 transition-all ${selected===s.id?'border-violet-500 ring-1 ring-violet-500/50':'border-neutral-800 hover:border-neutral-600'}`}>
                    <div className="flex items-center gap-2 px-2.5 py-2">
                      <SelectionToggle label={ui('Select {0}', s.title)} checked={checked.includes(s.id)} onChange={next=>setChecked(next?[...checked,s.id]:checked.filter(id=>id!==s.id))}/>
                      <button type="button" className="min-w-0 flex-1 truncate text-left text-xs font-semibold text-neutral-100" onClick={()=>setSelected(s.id)}>
                        <span className="mr-1.5 font-mono text-neutral-500">{String(idx+1).padStart(2,'0')}</span>
                        {s.title}
                      </button>
                      <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium ${STATUS_BADGE[shotState]||STATUS_BADGE.Draft}`}>{ui(shotState)}</span>
                    </div>
                    <button type="button" className="block w-full text-left" onClick={()=>setSelected(s.id)}>
                      {a?<MediaThumbnail alt={a.name} url={a.url} type={a.kind} duration={a.metadata.duration} className="aspect-video w-full"/>:<div className="flex aspect-video items-center justify-center bg-neutral-900 text-xs text-neutral-500">{ui('Storyboard')}</div>}
                      <div className="px-2.5 pt-2">
                        {pinned.length>0 && <span className="mb-1 block text-xs text-emerald-300">{ui('Workshop guides · {0}',pinned.length)}</span>}
                        <p className="line-clamp-2 text-xs text-neutral-400">{s.action||ui('Add shot direction')}</p>
                      </div>
                    </button>
                    <div className="mt-auto flex items-center justify-between gap-2 px-2.5 py-2 text-[11px] text-neutral-500">
                      <span className="font-mono">{s.duration}{ui('s ·')} {takeCount} {takeCount===1?ui('take'):ui('takes')}</span>
                      <div className="flex gap-1 opacity-75 group-hover:opacity-100">
                        <button type="button" className="rounded border border-neutral-800 px-1.5 py-0.5 hover:bg-neutral-800 hover:text-white" aria-label={ui('Move {0} up', s.title)} onClick={()=>change({...studio,shots:move(studio.shots,s.id,-1)})}>↑</button>
                        <button type="button" className="rounded border border-neutral-800 px-1.5 py-0.5 hover:bg-neutral-800 hover:text-white" aria-label={ui('Move {0} down', s.title)} onClick={()=>change({...studio,shots:move(studio.shots,s.id,1)})}>↓</button>
                      </div>
                    </div>
                  </article>;
                })}
              </div>
            </section>;
          })}
        </div>

        {/* Tabbed Shot Inspector with Sticky Generate Footer */}
        {shot&&<aside className="flex max-h-[calc(100vh-116px)] flex-col overflow-hidden rounded-xl border border-neutral-800 bg-neutral-900/70 xl:sticky xl:top-2">
          <div className="flex items-center gap-2.5 border-b border-neutral-800 px-3.5 py-2.5">
            {shotThumb?<MediaThumbnail url={shotThumb.url} type={shotThumb.kind} alt="" className="h-9 w-14 shrink-0 rounded object-cover"/>:<div className="h-9 w-14 shrink-0 rounded bg-neutral-950"/>}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-neutral-100">{shot.title}</p>
              <span className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-medium ${STATUS_BADGE[state(shot)]||STATUS_BADGE.Draft}`}>{ui(state(shot))}</span>
            </div>
            <button type="button" aria-label={ui('Close shot inspector')} onClick={()=>setSelected('')} className="rounded p-1 text-neutral-400 hover:bg-neutral-800 hover:text-white"><X size={15}/></button>
          </div>

          <div role="tablist" aria-label={ui('Shot inspector sections')} className="grid grid-cols-3 border-b border-neutral-800 bg-neutral-950/60 p-1 text-xs">
            {([['direction','Direction'],['references','References'],['takes',ui('Takes ({0})',shotTakes.length)]] as const).map(([key,label])=>(
              <button key={key} type="button" role="tab" aria-selected={inspectorTab===key} onClick={()=>setInspectorTab(key)} className={`rounded-lg py-1.5 font-medium transition-colors ${inspectorTab===key?'bg-violet-600 text-white':'text-neutral-400 hover:text-neutral-100'}`}>{ui(label)}</button>
            ))}
          </div>

          <div className="studio-scroll min-h-0 flex-1 space-y-3 overflow-y-auto p-3.5">
            {inspectorTab==='direction' && <>
              <label className="block text-xs font-medium text-neutral-300">{ui('Shot title')}<input className={`${field} mt-1`} value={shot.title} onChange={e=>updateShot({title:e.target.value})}/></label>
              {(['action','camera','lighting','dialogue'] as const).map(key=><label className="block text-xs font-medium capitalize text-neutral-300" key={key}>{ui(key)}<textarea rows={key==='action'?3:2} className={`${field} mt-1`} value={shot[key]} onChange={e=>updateShot({[key]:e.target.value})}/></label>)}
              <label className="block text-xs font-medium text-neutral-300">{ui('Camera preset (prompt only)')}<select className={`${field} mt-1`} value="" onChange={e=>updateShot({camera:e.target.value})}><option value="">{ui('Choose preset…')}</option>{['Wide establishing shot, static camera','Close-up, shallow depth of field','Slow dolly in','Tracking shot','Over-the-shoulder shot'].map(v=><option key={v} value={v}>{ui(v)}</option>)}</select></label>
              <label className="block text-xs font-medium text-neutral-300">{ui('Model')}<select className={`${field} mt-1`} value={model?.logicalId||''} onChange={e=>{const m=models.find(m=>m.logicalId===e.target.value)!;updateShot({modelId:m.id,category:m.category,settings:defaultsFor(m)});}}>{model&&!modelIsEnabled(model,disabledIds)&&<option value={model.logicalId} disabled>{model.name} {ui('(disabled)')}</option>}{!model&&<option value="" disabled>{ui('Choose an enabled model')}</option>}{models.map(m=><option key={m.logicalId} value={m.logicalId}>{m.name} · {m.category}</option>)}</select></label>
              <details open className="rounded-lg border border-neutral-800 bg-neutral-950/40 p-2.5"><summary className="cursor-pointer text-xs font-semibold text-neutral-200">{ui('Parameters')}</summary><div className="mt-2 grid gap-2 sm:grid-cols-2">{model?.params?.filter(p=>p.type!=='file').map(p=><label className="text-xs text-neutral-300" key={p.key}>{ui(p.name)}{p.options?<select className={`${field} mt-1`} multiple={p.multiple} value={p.multiple?(Array.isArray(shot.settings[p.key])?shot.settings[p.key] as string[]:[]):String(shot.settings[p.key]??p.defaultValue??'')} onChange={e=>updateShot({settings:{...shot.settings,[p.key]:p.multiple?Array.from(e.target.selectedOptions,(o:HTMLOptionElement)=>p.options!.find(v=>String(v.value)===o.value)!.value):p.options!.find(o=>String(o.value)===e.target.value)!.value}})}>{p.options.map(o=><option key={String(o.value)} value={String(o.value)}>{ui(o.label)}</option>)}</select>:p.type==='boolean'?<div className="mt-1"><ToggleSwitch label={ui(p.name)} checked={Boolean(shot.settings[p.key]??p.defaultValue)} onChange={next=>updateShot({settings:{...shot.settings,[p.key]:next}})}/></div>:<input className={`${field} mt-1`} type={['number','slider'].includes(p.type)?'number':'text'} min={p.min} max={p.max} step={p.step} value={String(shot.settings[p.key]??p.defaultValue??'')} onChange={e=>updateShot({settings:{...shot.settings,[p.key]:['number','slider'].includes(p.type)&&e.target.value!==''?Number(e.target.value):e.target.value}})}/>}</label>)}</div></details>
              <details className="rounded-lg border border-neutral-800 bg-neutral-950/40 p-2.5"><summary className="cursor-pointer text-xs font-semibold text-neutral-200">{ui('Request JSON')}</summary><pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap break-all font-mono text-[11px] text-neutral-400">{previewError||JSON.stringify(preview,null,2)}</pre><p className="mt-1 text-[11px] text-neutral-500">{ui('Local references are uploaded before submission. The saved take keeps final provider settings.')}</p></details>
            </>}

            {inspectorTab==='references' && <>
              <ShotDesigns studio={studio} assets={assets} shot={shot} onChange={updateShot} open={(itemId,versionId)=>{
                const item=studio.development.items.find(i=>i.id===itemId);
                change(prev=>({...prev,development:putDesign(prev.development,{...item,activeVersionId:versionId})}));
                setWorkshopView('draft');openTab('Workshop');
              }}/>
              <div className="flex items-center justify-between rounded-lg border border-neutral-800 bg-neutral-950/50 px-3 py-2 text-xs">
                <span className="text-neutral-200">{ui('Use project references')}</span>
                <ToggleSwitch label={ui('Use project references')} checked={shot.inheritReferences!==false} onChange={inheritReferences=>updateShot({inheritReferences})}/>
              </div>
              <div>
                <h4 className="mb-1.5 text-xs font-medium text-neutral-400">{ui('Reference sheets')}</h4>
                {sheetPicker(shot.referenceSheetIds||[],ids=>updateShot({referenceSheetIds:ids}))}
              </div>
              <div>
                <h4 className="mb-1.5 text-xs font-medium text-neutral-400">{ui('Individual references')}</h4>
                {referencePicker(shot.referenceAssetIds,ids=>updateShot({referenceAssetIds:ids}))}
              </div>
              <label className="block text-xs font-medium text-neutral-300">{ui('Storyboard still')}<select className={`${field} mt-1`} value={shot.storyboardAssetId||''} onChange={e=>updateShot({storyboardAssetId:e.target.value||undefined})}><option value="">{ui('None')}</option>{assets.filter(a=>a.kind==='image').map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
            </>}

            {inspectorTab==='takes' && <>
              <div className="space-y-3">
                {shotTakes.map(a=><article key={a.id} className={`space-y-2 rounded-xl border p-2.5 ${shot.approvedAssetId===a.id?'border-emerald-500/60 bg-emerald-500/5':'border-neutral-800 bg-neutral-950/60'}`}>
                  {a.kind==='image'?<img alt={a.name} src={a.url} className="max-h-40 w-full rounded object-contain bg-black"/>:a.kind==='video'?<video src={a.url} controls className="max-h-44 w-full rounded bg-black"/>:<audio src={a.url} controls className="w-full"/>}
                  <p className="truncate text-xs font-medium text-neutral-200">{a.name}</p>
                  <label className="block text-[11px] text-neutral-400">{ui('Take notes')}<textarea className={`${field} mt-1 text-xs`} rows={2} value={shot.takeNotes?.[a.id]||""} onChange={e=>updateShot({takeNotes:Object.fromEntries(Object.entries({...shot.takeNotes,[a.id]:String(e.target.value)}).filter(([,v])=>v)) as Record<string,string>})}/></label>
                  <details className="text-[11px] text-neutral-400"><summary className="cursor-pointer">{ui('Prompt / settings')}</summary><pre className="mt-1 max-h-32 overflow-auto whitespace-pre-wrap break-all font-mono">{JSON.stringify(logs.find(l=>l.id===a.generationLogId)?.settingsSnapshot,null,2)}</pre></details>
                  <button type="button" className={`w-full rounded-lg px-3 py-1.5 text-xs font-medium ${shot.approvedAssetId===a.id?'bg-emerald-600 text-white':'border border-neutral-700 bg-neutral-900 text-neutral-200 hover:bg-neutral-800'}`} onClick={()=>updateShot({approvedAssetId:a.id})}>{shot.approvedAssetId===a.id?ui('Approved'):ui('Approve take')}</button>
                </article>)}
                {logs.filter(l=>l.productionShotId===shot.id&&l.status!=='success').map(l=><p className="rounded-lg border border-neutral-800 bg-neutral-950/60 p-2 text-xs text-neutral-300" key={l.id}>{l.status}: {l.error||l.modelName}</p>)}
                {!shotTakes.length&&<p className="rounded-lg border border-dashed border-neutral-800 p-4 text-center text-xs text-neutral-500">{ui('No generated takes for this shot yet.')}</p>}
                <label className="block text-xs text-neutral-300">{ui('Assign existing library take')}<select className={`${field} mt-1`} value={shot.approvedAssetId||''} onChange={e=>updateShot({approvedAssetId:e.target.value||undefined})}><option value="">{ui('Not approved')}</option>{assets.filter(a=>a.kind!=='audio').map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
              </div>
              <button type="button" className="w-full rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs font-medium text-red-300 hover:bg-red-500/20" onClick={()=>{if(window.confirm(ui('Remove this shot? Takes and saved sequence clips remain in Library.'))){change({...studio,...removeFromStory(studio,shot.sceneId,shot.id)});setSelected('');}}}>{ui('Remove shot')}</button>
            </>}
          </div>

          <div className="border-t border-neutral-800 bg-neutral-900/90 p-3">
            {previewError&&<p className="mb-2 text-xs text-amber-300">{ui(previewError)}</p>}
            <button type="button" className="flex w-full items-center justify-center gap-2 rounded-lg bg-violet-600 px-3 py-2 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-40" disabled={!!previewError} onClick={()=>void act(()=>generate([shot.id]))}>
              <Sparkles size={13}/>
              {ui('Generate take ·')} {preview?(()=>{const c=estimateCost(model!,model!.mappings[0].provider,preview.input,preview.sourceType,preview.sourceDuration);return c.credits?`${c.credits} cr`:c.usd!==null?`~$${c.usd.toFixed(3)}`:'Price unknown';})():ui('Unavailable')}
            </button>
          </div>
        </aside>}
      </div>
    </>}
    </div>}

    {explainerOpen&&activeTab==='Edit'&&<React.Suspense fallback={null}>
      <ExplainerDialog library={data} savedSource={next=>{
        if(!alive.current||next.revision<(sceneBase.current?.revision??0))return;
        ++loadCounter.current;
        // A source save must not flush, switch, replace or clear a timeline draft.
        if(!dirtyRef.current)sceneBase.current={revision:next.revision,studio:next.studio??null};
        setData(next);notifyLibraryChanged(projectId,{localProjectUpdated:true});
      }} initialHandoff={initialMotionHandoff} logs={logs} generate={onGenerate} studio={studio} assets={assets} projectId={projectId} close={()=>{showExplainer(false);setInitialMotionHandoff(undefined);}}
        flush={async()=>{
          if(dirtyRef.current)await save();
          // Exports and imports can advance the catalog while the storyboard stays unchanged.
          // The dialog compares the fresh studio with the one reviewed before any write.
          return await request('/production');
        }} save={(next,revision)=>request('/studio',{studio:next,revision})}
        publish={explainerSaved}/>
    </React.Suspense>}
    {activeTab==='Edit' && <div key={activeSequence.id} className="flex min-h-0 flex-1 flex-col overflow-hidden p-2"><TakeContext.Provider value={{store:takeStore,update:updateTakes,refresh:refreshTakes}}><SequenceEditor soundDraft={!dirty&&!busy&&!explainerOpen&&!editorDraft&&soundDraft?.baseRevision===data.revision?soundDraft:undefined} consumeSoundDraft={consumeSoundDraft} onProduction={showProduction} onWorkshop={showDraft} onOpenShortcuts={onOpenShortcuts} generateForGap={generateForGap} startShooting={agentTarget==='goShooting'||(agentTarget!=='goEditing'&&startShooting)} requestedMode={agentTarget==='goShooting'?'shooting':agentTarget==='goEditing'?'editing':undefined} editorActive={active&&!editorDraft&&!explainerOpen} sheets={studio.referenceSheets} headerSlot={editorHeaderSlot} shortcutsActive={active&&!busy&&!editorDraft&&!explainerOpen} externalSelection={externalSelection} exporting={exportJob?.status==='rendering'} projectId={projectId} sequenceId={activeSequence.id} revision={data.revision} assets={assets} sequence={studio.sequence} studio={studio} onChangeStudio={changeStory} storyTarget={storyTarget?.project===projectId&&storyTarget.id===activeSequenceId?storyTarget:undefined} consumeStoryTarget={()=>setStoryTarget(null)} logs={logs} onGenerate={onGenerate}
      onChange={sequence=>change(prev=>sequenceIdentity(prev).id===activeSequence.id
        ? {...prev,sequence:applySequenceEdit(studio.sequence,prev.sequence,sequence)} : prev)}
      onAssetsChanged={onSharedAttached}
      onCameraTake={receiveCameraTake}
      hybridHost={{editStudio:editHybrid,importFiles:storeDesignFiles,
        update:fn=>editHybrid(s=>({...s,hybrid:fn(s.hybrid??emptyHybrid())}))}}
      onMotionSaved={motionSaved} onExplainer={()=>{setInitialMotionHandoff(undefined);showExplainer(true);}}
      onFlushSave={flushSaveBeforeLibraryEdit}
      onHistoryChanged={onHistoryChanged}
      onAppendApproved={orderedShots.some(s=>s.approvedAssetId) ? addApproved : undefined}/></TakeContext.Provider></div>}
    {activeTab==='Edit'&&active&&editorDraft&&<TimelineWorkshop busy={busy} back={()=>showDraft(undefined)} content={
      <React.Suspense fallback={<p className="p-4">{ui('Loading Workshop…')}</p>}>
        <DraftWorkshop onImageTo3D={onImageTo3D} starterDesign={starterDesign} unsentMessages={unsentMessages.current} incoming={editorDraft}
          views={<button type="button" className="dw-approve" data-testid="workshop-back-editor" onClick={()=>showDraft(undefined)}>{ui('Back to timeline')}</button>}
          status={ui(status)} studio={studio} assets={assets} storeFiles={storeDesignFiles} busy={busy} projectId={projectId}
          revision={data.revision} prepareAgent={prepareAgent} buildShot={id=>buildShot(id,true)}
          onChange={patch=>change(prev=>({...prev,...patch}))}
          openShot={id=>{showDraft(undefined);setSelected(id);setInspectorTab('references');openTab('Board');onWorkspace?.('Studio');}}/>
      </React.Suspense>
    }/>}
    </fieldset>}

    {assembleModalOpen && (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label={ui('Assemble Master Cut')}>
        <div className="w-full max-w-lg space-y-4 rounded-2xl border border-neutral-700 bg-neutral-900 p-5 shadow-2xl">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-2 text-base font-semibold text-white"><Layers size={16} className="text-amber-300"/>{ui('Assemble Master Cut')}</h3>
              <p className="mt-0.5 text-xs text-neutral-400">{ui('Combine your individual scene timelines in order into one Master Cut. Individual scenes remain intact.')}</p>
            </div>
            <button type="button" onClick={()=>setAssembleModalOpen(false)} aria-label={ui('Close assemble modal')} className="rounded-lg p-1.5 text-neutral-400 hover:bg-neutral-800 hover:text-white"><X size={16}/></button>
          </div>
          <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
            {(() => {
              const candidates = allSequences.filter(e => e.id !== MASTER_SEQUENCE_ID);
              const ordered = [
                ...assembleOrder.map(id => candidates.find(c => c.id === id)).filter((x): x is NonNullable<typeof x> => Boolean(x)),
                ...candidates.filter(c => !assembleOrder.includes(c.id)),
              ];
              return ordered.map((entry) => {
                const idx = assembleOrder.indexOf(entry.id);
                const included = idx >= 0;
                return (
                  <div key={entry.id} className={`flex items-center gap-2 rounded-xl border p-2.5 text-xs ${included ? 'border-amber-500/50 bg-amber-500/10' : 'border-neutral-800 bg-neutral-950/60 opacity-70'}`}>
                    <button
                      type="button"
                      aria-pressed={included}
                      onClick={() => setAssembleOrder(prev => included ? prev.filter(id => id !== entry.id) : [...prev, entry.id])}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${included ? 'border-amber-400 bg-amber-500 text-neutral-950' : 'border-neutral-700 bg-neutral-900 text-neutral-300 hover:bg-neutral-800'}`}
                    >
                      {included ? ui('#{0} Included', idx + 1) : ui('Include')}
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className={`rounded px-1 py-0.5 text-[9px] font-bold uppercase ${entry.kind === 'scene' ? 'bg-teal-500/20 text-teal-200' : 'bg-neutral-800 text-neutral-400'}`}>{entry.kind === 'scene' ? ui('Scene') : ui('Edit')}</span>
                        <span className="truncate font-medium text-neutral-100">{entry.name}</span>
                      </div>
                      <p className="mt-0.5 font-mono text-[10px] text-neutral-400">{entry.clipCount} {ui('clip(s) ·')} {entry.durationSec.toFixed(1)}{ui('s')}</p>
                    </div>
                    {included && (
                      <div className="flex items-center gap-1">
                        <button type="button" disabled={idx === 0} aria-label={ui('Move {0} up', entry.name)} onClick={() => setAssembleOrder(prev => { const n = [...prev]; [n[idx - 1], n[idx]] = [n[idx], n[idx - 1]]; return n; })} className={button}><ArrowUp size={12}/></button>
                        <button type="button" disabled={idx === assembleOrder.length - 1} aria-label={ui('Move {0} down', entry.name)} onClick={() => setAssembleOrder(prev => { const n = [...prev]; [n[idx + 1], n[idx]] = [n[idx], n[idx + 1]]; return n; })} className={button}><ArrowDown size={12}/></button>
                      </div>
                    )}
                  </div>
                );
              });
            })()}
          </div>
          <div className="flex items-center justify-between gap-2 border-t border-neutral-800 pt-3">
            <span className="font-mono text-xs text-neutral-300">
              {assembleOrder.length} {ui('selected · Total')} {allSequences.filter(e => assembleOrder.includes(e.id)).reduce((sum, e) => sum + e.durationSec, 0).toFixed(1)}{ui('s')}
            </span>
            <div className="flex items-center gap-2">
              <button type="button" className={button} onClick={()=>setAssembleModalOpen(false)}>{ui('Cancel')}</button>
              <button type="button" disabled={!assembleOrder.length} onClick={runAssembleMaster} className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-neutral-950 hover:bg-amber-400 disabled:opacity-40">
                <Layers size={13}/>{ui('Assemble into Master Cut')}
              </button>
            </div>
          </div>
        </div>
      </div>
    )}
  </section>;
}
