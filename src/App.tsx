import {checkUpdates,useUpdates} from './models/updateStore';
import {isPerformanceSource,performanceDraftError,performanceImageKey,performanceVideoKey,
  performanceImageMB,performanceVideoMB,performanceImageTypes} from './models/performanceVideo';
import {ThemeButton} from './ui/ThemeButton';
import {useStudioMenu,type HelpRequest,type HelpTopic} from './ui/useStudioMenu';
import {EditorMenuContext,NavigationOverlayContext} from './ui/editorActions';
import {bindingFromEvent,shortcutHint} from './models/shortcutCatalog';
import {ManualDialog} from './components/manual/ManualDialog';
import {ui,useLanguage} from './i18n';
import {MusicScoreResult} from './components/MusicScoreResult';
import {archiveScoreMidi,isScoreModel,parseMusicScore} from './models/music';
import {isDec28Model,isDec28Transcription,dec28UploadRule} from './models/dec28';
import {museVideoId} from './models/museVideo';
import {verifyGapBytes,verifyGapUpload,verifyReferenceUpload} from './models/gapFrameBinding';
import {workspaceDialog} from './ui/workspaceDialog';
import {ProjectManager} from './components/ProjectManager';
import {usePhoneLayout} from './ui/mobile/layout';
import {MobileNavigation} from './ui/mobile/MobileNavigation';
import {createLocalId} from './lib/localId';
import {captureRemixFrame,resultRemixTarget,resultRemixSettings,type ResultRemixRole} from './models/resultRemix';
import {appVersion} from './models/appVersion';
import {isPixverse7,pixverse7Kind,pixverse7FileType,pixverse7Media} from './models/pixverse7';
import {validateReferenceClips} from './models/mediaMetadata';
import {soundModels} from './models/shootingModels';
import {isWan30,wan30Media} from './models/wan30';
import {happyWanFileType,happyWanKind,isHappyWan} from './models/happywan';
import {decompositionModelId,veoTierIsRetired} from './models/december';
import {draftPricing,pricingMediaMetadata,readMediaMetadata,validateHappyWanMedia} from './models/mediaMetadata';
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import {LayerEditor} from './components/LayerEditor';
import {ImageEditor} from './components/ImageEditor';
import {Seed3dPreview} from './components/Seed3dPreview';
import { MediaWorkspace } from './components/MediaWorkspace';
import {MediaSourcePicker, ImageDestinationDialog, type VideoFrameSource} from './components/MediaSourcePicker';
import {imageDestination, imageInputRole, type ImageInputRole} from './models/imageInputs';
import { AudioWorkspace } from './components/AudioWorkspace';
import { ActivityLog } from './components/ActivityLog';
import {CreditBalanceButton} from './ui/CreditBalanceButton';
import { SettingsModal } from './components/SettingsModal';
import { MobileAccessModal, LanApprovalToast } from './components/MobileAccessModal';
import { GenerationLog, AIModel, Project } from './types';
import {useModelManager,enabledModels,modelIsEnabled} from './models/modelManager';
import { MODEL_REGISTRY as SUPPORTED_MODELS, resolveModel, parametersFor } from './models/registry';
import { isStaleGeneration, jsonRequest, pollGeneration } from './generation/client';
import {LibraryGallery} from './components/LibraryGallery';
import {ProductionLibrary} from './components/ProductionLibrary';
import {AgentButton,AgentContext,useAgentHost,type Actions} from './components/agent/agentBridge';
import {prepareProductionSoundHandoff,type ProductionSoundDraft} from './models/productionSoundHandoff';
import {prepareMotionHandoff,type MotionHandoffDraft} from './models/productionMotionHandoff';
import {prepareBloodshotDraft,prepareStudy} from './models/productionBloodshot';
import {CinemaReview,verifySceneReference} from './components/bloodshot/CinemaReference';
import type {ProductionHandoff} from './models/productionToolDispatch';
import ProductionBloodshotDialog from './components/bloodshot/ProductionBloodshotDialog';
import {notifyLibraryChanged} from './lib/libraryEvents';
import {prepareProductionHandoff,productionHandoffError,type ProductionMediaProposal} from './models/productionToolDispatch';
import {destinations,type Destination} from './models/agentActions';
import {ProductionStudio} from './components/ProductionStudio';
import {RevealInFinder} from './components/RevealInFinder';
import type {ProductionAsset} from './models/assets';
import {localMediaUrls} from './models/assets';
import {isSeed3d,isKling45} from './models/dec17';
import {archiveGenerationSettings,legacyGenerationSettings} from './models/generationRecipe';
import {remixWorkflow} from './models/creationDraft';
import {WORKFLOWS,primaryWorkflow,supportsWorkflow,firstImageParameter,type Workflow} from './models/workflows';
import { ModelBrowser } from './ui/drawers/ModelBrowser';
import {modelKey,rememberSelection,savedSelection,sectionForModel,type StudioSection} from './models/preferences';
import {creationSection,workspacePage,useWorkspaceNavigation,isDeleteKey,isWritableText,type WorkspacePage} from './models/workspaceNavigation';
import {readWorkspaceDraft,writeWorkspaceDraft} from './models/workspaceDraft';
import type { AppTheme } from './types';
import { createHistoryApi } from './lib/historyApi';
import { pollKieTask } from './lib/kieTaskPolling';
import {
  Activity,
  AudioLines,
  BookOpen,
  Music2,
  Box,
  Aperture,
  Clapperboard,
  Bell,
  Download,
  Edit3,
  Film,
  FolderKanban,
  FolderOpen,
  Home,
  Image as ImageIcon,
  Layers as LayersIcon,
  Paintbrush,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  Plus,
  Scissors,
  Settings as SettingsIcon,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';

const arrayUrlParams = new Set(['image_urls', 'input_urls', 'image_input', 'mask_url', 'image_references', 'reference_image_urls', 'reference_video_urls', 'reference_audio_urls', 'video_urls', 'keyframe_urls']);
type SourceAsset = { id: string; type: 'image' | 'video' | 'audio'; url: string; label?: string; parameterKey?: string; imageRole?: ImageInputRole; replaceInputs?: boolean };
type CreationState={model:AIModel;workflow:Workflow;revision:number;remix:{id:string;prompt:string;settings:Record<string,any>}|null;source:SourceAsset|null;activeLogId:string|null};
const creationSections:StudioSection[]=['image','video','audio','music','3d'];
const newCreation=(model:AIModel):CreationState=>({model,workflow:primaryWorkflow(model),revision:0,remix:null,source:null,activeLogId:null});
type PaneSide = 'left' | 'right';

const logKey = (projectId: string, id: string) => `${projectId}:${id}`;

const compactInput = (input: Record<string, any>) => {
  return Object.fromEntries(
    Object.entries(input).filter(([, value]) => {
      if (value === '' || value === null || value === undefined) return false;
      if (Array.isArray(value)) return value.length > 0 && value.some(Boolean);
      return true;
    })
  );
};

const isKieSuccessResponse = (response: Response, data: any) => {
  return response.ok && (data.code === 200 || data.msg === 'success' || Boolean(data.data));
};

const normalizeResultUrls = (result: any): string[] => {
  if (!result) return [];

  let parsed = result;
  if (typeof parsed === 'string') {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      return parsed.startsWith('http') || parsed.startsWith('/library/') || parsed.startsWith('/projects/') ? [parsed] : [];
    }
  }

  if (Array.isArray(parsed)) {
    return parsed.flatMap((item) => normalizeResultUrls(item));
  }

  if (typeof parsed === 'object') {
    const directUrl = parsed.url || parsed.fileUrl || parsed.downloadUrl;
    if (typeof directUrl === 'string') return [directUrl];

    for (const key of ['resultUrls', 'urls', 'imageUrls', 'images', 'videoUrls', 'videos', 'output']) {
      const urls = normalizeResultUrls(parsed[key]);
      if (urls.length > 0) return urls;
    }
  }

  return [];
};

const normalizeTextResult = (result: any): string => {
  if (result === null || result === undefined || result === '') return '';

  if (typeof result === 'string') {
    try {
      return normalizeTextResult(JSON.parse(result));
    } catch {
      return result;
    }
  }

  if (Array.isArray(result)) {
    return result.map((item) => normalizeTextResult(item)).filter(Boolean).join('\n');
  }

  if (typeof result === 'object') {
    const directValue = result.character_id || result.characterId || result.audio_id || result.audioId || result.id || result.text || result.output;
    if (directValue !== undefined && directValue !== null && typeof directValue !== 'object') {
      return String(directValue);
    }
    return JSON.stringify(result, null, 2);
  }

  return String(result);
};

const isVeoModel = (modelId: string) => modelId === 'veo-3.1' || modelId.startsWith('veo/');

const signatureValue = (value: any): any => {
  if (typeof value === 'string') {
    if (value.length > 256) {
      return `${value.length}:${value.slice(0, 96)}:${value.slice(-96)}`;
    }
    return value;
  }
  if (Array.isArray(value)) return value.map(signatureValue);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, signatureValue(value[key])])
    );
  }
  return value;
};

const buildGenerationSignature = (
  model: AIModel,
  prompt: string,
  imageBase64?: string,
  videoBase64?: string,
  params?: Record<string, any>
) => JSON.stringify({
  modelId: model.id,
  category: model.category,
  prompt: prompt.trim(),
  image: signatureValue(imageBase64 || ''),
  video: signatureValue(videoBase64 || ''),
  params: signatureValue(params || {}),
});

const getSavedModel = () => {
  const saved = localStorage.getItem('kie_selected_model');
  return SUPPORTED_MODELS.find((model) => `${model.category}:${model.id}` === saved) || SUPPORTED_MODELS[0];
};

const VideoCanvas=React.lazy(()=>import('./components/videoCanvas/VideoCanvas'));

function WorkspacePanel({active,name,children,scroll=false}:{active:boolean;name:string;children:any;scroll?:boolean;key?:string}){
  const agent=React.useContext(AgentContext);
  const panel=useRef<HTMLDivElement>(null);
  useEffect(()=>{if(!active)panel.current?.querySelectorAll('video,audio').forEach(media=>(media as HTMLMediaElement).pause());},[active]);
  return <div ref={panel} data-workspace={name} hidden={!active} className={active?(scroll?'flex-1 overflow-y-auto p-3':'flex flex-col flex-1 min-h-0'):'hidden'}><AgentContext.Provider value={active?agent:null}>{children}</AgentContext.Provider></div>;
}

export default function App() {
  // Refresh all mounted workspaces in place, preserving unsaved editor state.
  useLanguage();
  const {disabledIds}=useModelManager();
  const availableModels=enabledModels(disabledIds);
  const {page,visited,navigate}=useWorkspaceNavigation();
  const [section,setSection]=useState<StudioSection>(()=>creationSection(page)||sectionForModel(getSavedModel()));
  const sectionRef=useRef(section);
  const [creations,setCreations]=useState<Record<StudioSection,CreationState>>(()=>Object.fromEntries(creationSections.map(area=>{
    const saved=getSavedModel();
    return [area,newCreation(sectionForModel(saved)===area?saved:SUPPORTED_MODELS.find(m=>sectionForModel(m)===area)!)];
  })) as Record<StudioSection,CreationState>);
  const activateSection=(area:StudioSection)=>{sectionRef.current=area;setSection(area);};
  const setPage=(next:WorkspacePage)=>{const area=creationSection(next);if(area)activateSection(area);if(next!==page){setLeftPaneOpen(false);setRightPaneOpen(false);setInspected(null);}navigate(next);};
  useEffect(()=>{const area=creationSection(page);if(area)activateSection(area);},[page]);
  useEffect(()=>{const dismiss=()=>{setLeftPaneOpen(false);setRightPaneOpen(false);setInspected(null);setTransferImage(null);setFrameGrabber(null);};window.addEventListener('popstate',dismiss);return()=>window.removeEventListener('popstate',dismiss);},[]);
  const updateCreation=(area:StudioSection,change:(current:CreationState)=>CreationState)=>setCreations(current=>({...current,[area]:change(current[area])}));
  const {model:selectedModel,workflow,source:sourceAsset,activeLogId}=creations[section];
  const setSourceAsset=(source:SourceAsset|null)=>updateCreation(sectionRef.current,current=>({...current,source}));
  const setRemix=(remix:CreationState['remix'])=>updateCreation(sectionRef.current,current=>({...current,remix}));
  const clearCreationResults=(ids?:Set<string>)=>setCreations(current=>Object.fromEntries(creationSections.map(area=>[area,{...current[area],activeLogId:!ids||ids.has(current[area].activeLogId||'')?null:current[area].activeLogId}])) as Record<StudioSection,CreationState>);
  const [editorJobs,setEditorJobs]=useState<Partial<Record<WorkspacePage,string>>>({});
  const [inspected, setInspected] = useState<GenerationLog | null>(null);
  const [mediaRevision,setMediaRevision]=useState(0);
  const [projects, setProjects] = useState<Project[]>([]);
  const [currentProjectId, setCurrentProjectId] = useState<string | null>(null);
  const [loadedProjectId, setLoadedProjectId] = useState<string | null>(null);
  const [logs, setLogs] = useState<GenerationLog[]>([]);
  const [shortcutArea,setShortcutArea]=useState<'editor'|'camera'|'agent'>('editor');
  const [help,setHelp] = useState<HelpRequest|null>(null);
  const openHelp=(topic:HelpTopic='manual')=>{setSidebarOverlayOpen(false);setHelp({topic});};
  const [settingsPage,openSettings] = useState<'general'|'shortcuts'|'models'|null>(null);
  const [showMobileQr, setShowMobileQr] = useState(false);
  useEffect(() => {
    if ((window as any).__MEDIAKIE_OPEN_QR__) {
      (window as any).__MEDIAKIE_OPEN_QR__ = false;
      setShowMobileQr(true);
    }
    const onOpenQr = () => setShowMobileQr(true);
    window.addEventListener('mediakie:open-qr', onOpenQr);
    return () => window.removeEventListener('mediakie:open-qr', onOpenQr);
  }, []);
  const {count:catalogPending}=useUpdates();
  useEffect(()=>{
    const interval=600000;
    let last=0;
    const check=()=>{last=Date.now();void checkUpdates();};
    check();
    const resume=()=>{if(!document.hidden&&Date.now()-last>=interval)check();};
    const timer=window.setInterval(()=>{if(!document.hidden)check();},interval);
    const changed=()=>{last=Date.now();void checkUpdates(true);};
    window.addEventListener('studio-providers-changed',changed);
    window.addEventListener('online',changed);
    document.addEventListener('visibilitychange',resume);
    return ()=>{
      clearInterval(timer);
      window.removeEventListener('studio-providers-changed',changed);
      window.removeEventListener('online',changed);
      document.removeEventListener('visibilitychange',resume);
    };
  },[]);
  const [autoplayVideos, setAutoplayVideos] = useState(() => localStorage.getItem('kie_autoplay_videos') === 'true');
  const [theme, setTheme] = useState<AppTheme>(() => localStorage.getItem('kie_theme') === 'light' ? 'light' : 'dark');
  const [projectDialog, setProjectDialog] = useState<{ mode: 'create' | 'rename'; name: string; projectId?: string } | null>(null);
  const [credits, setCredits] = useState<number | string | null>(null);
  const [creditError, setCreditError] = useState('');
  const [isLoadingCredits, setIsLoadingCredits] = useState(false);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [historyBackfilled, setHistoryBackfilled] = useState(false);
  const [historySaveError, setHistorySaveError] = useState('');
  const [historyRetryToken, setHistoryRetryToken] = useState(0);
  const [frameGrabber, setFrameGrabber] = useState<(VideoFrameSource & {remix?:{log:GenerationLog;role:ResultRemixRole}}) | null>(null);
  const [editImage,setEditImage]=useState<string|null>(null);
  const [imageEditorRevision,setImageEditorRevision]=useState(0);
  const openImageEditor=(url:string|null=null)=>{if(url){setEditImage(url);setImageEditorRevision(n=>n+1);setEditorJobs(current=>({...current,'Image Editor':undefined}));}setInspected(null);setRightPaneOpen(false);setPage('Image Editor');};
  const [transferImage, setTransferImage] = useState<{url: string; role?: ImageInputRole} | null>(null);
  const [isCreateTaskPending, setIsCreateTaskPending] = useState(false);
  const phoneLayout=usePhoneLayout();
  const [isCompactLayout, setIsCompactLayout] = useState(() => window.matchMedia('(max-width: 900px)').matches);
  const [leftPaneOpen, setLeftPaneOpen] = useState(false);
  const [rightPaneOpen, setRightPaneOpen] = useState(false);
  const [sidebarMode, setSidebarMode] = useState<'expanded' | 'rail'>(() => {
    try {
      return localStorage.getItem('mediakie-sidebar-mode') === 'rail' ? 'rail' : 'expanded';
    } catch {
      return 'expanded';
    }
  });
  const [sidebarOverlayOpen, setSidebarOverlayOpen] = useState(false);
  const [historyApi] = useState(createHistoryApi);
  const persistedLogSignaturesRef = useRef(new Map<string, string>());
  const currentProjectIdRef = useRef<string | null>(null);
  const activePollsRef = useRef(new Set<string>());
  // React may run an effect with the previous generating log after a poll settles.
  const settledPollsRef = useRef(new Set<string>());
  const cancelledLogKeysRef = useRef(new Set<string>());
  const createTaskInFlightRef = useRef(false);
  const lastSubmissionRef = useRef<{ signature: string; timestamp: number } | null>(null);
  const inspectorVideoRef = useRef<HTMLVideoElement>(null);
  const currentProject = projects.find((project) => project.id === currentProjectId) || null;
  const activeLog = logs.find((log) => log.id === activeLogId);
  useEffect(()=>{if(inspected){const updated=logs.find(log=>log.id===inspected.id);if(updated&&updated!==inspected)setInspected(updated);}},[logs,inspected]);
  useEffect(()=>{
    if(!creationSections.some(area=>visited.has(workspacePage(area)))&&!['Image Editor','Video Editor','Layers','Studio','Workshop'].some(p=>visited.has(p as WorkspacePage)))return;
    const protect=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue='';};
    window.addEventListener('beforeunload',protect);return()=>window.removeEventListener('beforeunload',protect);
  },[visited]);
  const runningWorkspace=(name:string)=>{
    const area=creationSection(name);
    const id=area?creations[area].activeLogId:editorJobs[name as WorkspacePage];
    return logs.some(log=>log.id===id&&log.status==='generating');
  };
  const hasGeneratingLogs = logs.some((log) => log.status === 'generating');
  const projectApiUrl = (path: string) => new URL(path, window.location.href).toString();
  const findSavedSelection = (projectId:string,section:StudioSection) => {
    const saved=savedSelection(localStorage,projectId,section);
    if(!saved)return null;
    const model=availableModels.find(item=>modelKey(item)===saved.modelKey);
    return model&&sectionForModel(model)===section&&supportsWorkflow(model,saved.workflow)?{model,workflow:saved.workflow}:null;
  };
  const resetCreation = (area:StudioSection=sectionRef.current) => {
    writeWorkspaceDraft(currentProjectId,area,'text','');writeWorkspaceDraft(currentProjectId,area,'job','');
    updateCreation(area,current=>({...current,revision:current.revision+1,remix:null,source:null,activeLogId:null}));
    setFrameGrabber(null);setTransferImage(null);setInspected(null);
  };
  const selectModel = (model:AIModel,nextWorkflow=primaryWorkflow(model)) => {
    const next=supportsWorkflow(model,nextWorkflow)&&nextWorkflow!=='all'?nextWorkflow:primaryWorkflow(model);
    const area=sectionForModel(model);
    activateSection(area);
    updateCreation(area,current=>({...current,model,workflow:next,remix:null}));
    if(currentProjectId)rememberSelection(localStorage,currentProjectId,area,{modelKey:modelKey(model),workflow:next});
  };
  const openCreationSection = (area:StudioSection) => {
    // Returning to an open workspace must not clear its composer or result.
    setPage(workspacePage(area));
  };

  useEffect(()=>{
    if(!currentProjectId||loadedProjectId!==currentProjectId||!historyLoaded)return;
    for(const area of creationSections)writeWorkspaceDraft(currentProjectId,area,'job',creations[area].activeLogId||'');
  },[creations,currentProjectId,loadedProjectId,historyLoaded]);

  useEffect(() => {
    currentProjectIdRef.current = currentProjectId;
    setCreations(current=>Object.fromEntries(creationSections.map(area=>{
      const saved=currentProjectId?findSavedSelection(currentProjectId,area):null;
      const fallback=availableModels.find(m=>sectionForModel(m)===area)||current[area].model;
      return [area,{...newCreation(saved?.model||fallback),workflow:saved?.workflow||primaryWorkflow(fallback),activeLogId:readWorkspaceDraft(currentProjectId,area,'job')||null,revision:current[area].revision+1}];
    })) as Record<StudioSection,CreationState>);
    setEditImage(null);setImageEditorRevision(n=>n+1);setEditorJobs({});
    setFrameGrabber(null);setTransferImage(null);setInspected(null);
  }, [currentProjectId]);

  useEffect(() => {
    const mediaQuery = window.matchMedia('(max-width: 900px)');
    const updateLayout = () => setIsCompactLayout(mediaQuery.matches);
    updateLayout();
    mediaQuery.addEventListener('change', updateLayout);
    return () => mediaQuery.removeEventListener('change', updateLayout);
  }, []);

  useEffect(() => {
    if (isCompactLayout && leftPaneOpen && rightPaneOpen) setRightPaneOpen(false);
  }, [isCompactLayout, leftPaneOpen, rightPaneOpen]);

  useEffect(() => {
    if (!leftPaneOpen && !rightPaneOpen) return;
    const closePaneOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (leftPaneOpen) setLeftPaneOpen(false);
      else setRightPaneOpen(false);
    };
    window.addEventListener('keydown', closePaneOnEscape);
    return () => window.removeEventListener('keydown', closePaneOnEscape);
  }, [isCompactLayout, leftPaneOpen, rightPaneOpen]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('kie_theme', theme);
  }, [theme]);
  useEffect(() => {
    const syncTheme = (e: StorageEvent) => {
      if (e.key === 'kie_theme' && (e.newValue === 'light' || e.newValue === 'dark')) setTheme(e.newValue);
    };
    window.addEventListener('storage', syncTheme);
    return () => window.removeEventListener('storage', syncTheme);
  }, []);

  const openPane = (side: PaneSide) => {
    if (side === 'left') {
      setRightPaneOpen(false);
      setLeftPaneOpen(true);
    } else {
      setLeftPaneOpen(false);
      setRightPaneOpen(true);
    }
  };

  const closePane = (side: PaneSide) => {
    if (side === 'left') setLeftPaneOpen(false);
    else setRightPaneOpen(false);
  };

  useEffect(() => {
    localStorage.setItem('kie_selected_model', `${selectedModel.category}:${selectedModel.id}`);
  }, [selectedModel]);

  useEffect(() => {
    const key = localStorage.getItem('kie_client_api_key');
    if (key) fetch('/api/providers', {method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({keys:{kie:key}})})
      .then(response => {if (response.ok) localStorage.removeItem('kie_client_api_key');});
  }, []);
  const getKieHeaders = () => ({'Content-Type':'application/json'});

  const fetchCredits = async () => {
    setIsLoadingCredits(true);
    setCreditError('');

    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };

      const res = await fetch('/api/kie/api/v1/chat/credit', {
        method: 'GET',
        headers,
      });
      const data = await res.json();

      if (!res.ok || data.code !== 200) {
        throw new Error(data.msg || data.error || 'Unable to fetch credits');
      }

      setCredits(data.data);
    } catch (error: any) {
      setCredits(null);
      setCreditError(error.message || 'Unable to fetch credits');
    } finally {
      setIsLoadingCredits(false);
    }
  };

  const refreshProjects = async () => {
    const res = await fetch(projectApiUrl('/api/projects'));
    const data = await res.json();
    const nextProjects = Array.isArray(data.projects) ? data.projects : [];
    setProjects(nextProjects);
    return { projects: nextProjects, defaultProjectId: data.defaultProjectId || 'default' };
  };

  useEffect(() => {
    const loadProjects = async () => {
      try {
        const { projects: loadedProjects, defaultProjectId } = await refreshProjects();
        const savedProjectId = localStorage.getItem('kie_current_project_id');
        const initialProjectId = loadedProjects.some((project) => project.id === savedProjectId)
          ? savedProjectId
          : loadedProjects[0]?.id || defaultProjectId;
        setCurrentProjectId(initialProjectId);
      } catch (error) {
        console.warn('Failed to load projects.', error);
        setCurrentProjectId(null);
        setHistoryLoaded(true);
      }
    };

    loadProjects();
    fetchCredits();
  }, []);

  useEffect(() => {
    if (!hasGeneratingLogs) return;

    fetchCredits();
    const timer = window.setInterval(fetchCredits, 15_000);
    return () => window.clearInterval(timer);
  }, [hasGeneratingLogs]);

  useEffect(() => {
    let cancelled = false;
    if (!currentProjectId) {
      setLogs([]);
      clearCreationResults();
      persistedLogSignaturesRef.current.clear();
      setLoadedProjectId(null);
      setHistoryLoaded(true);
      setHistorySaveError('');
      return;
    }

    const projectId = currentProjectId;
    const loadProjectHistory = async () => {
      setHistoryLoaded(false);
      setHistoryBackfilled(false);
      persistedLogSignaturesRef.current.clear();
      setHistorySaveError('');
      try {
        const res = await fetch(projectApiUrl(`/api/projects/${encodeURIComponent(projectId)}/history`));
        const data = await res.json();
        if(!res.ok)throw new Error(data.error||'Unable to load project history');
        if (cancelled) return;
        const serverLogs: GenerationLog[] = Array.isArray(data.logs) ? [...data.logs] : [];
        const queued = await jsonRequest('/api/generation/jobs');
        if (cancelled) return;
        for (const job of queued.jobs.filter((j:any)=>j.projectId===projectId && !j.hidden)) {
          const index=serverLogs.findIndex(l=>l.generationJobId===job.id || l.id===job.historyId);
          if (index>=0 && serverLogs[index].generationJobId && serverLogs[index].type!=='archive') continue;
          const model=SUPPORTED_MODELS.find(m=>m.logicalId===job.logicalModel);
          const recovered: GenerationLog={id:job.historyId || job.id,generationJobId:job.id,taskId:job.id,providerTaskId:job.taskId,logicalModel:job.logicalModel,normalizedStatus:job.archivePending?'saving-archive':job.status,modelId:model?.id || job.logicalModel,modelName:model?.name || job.logicalModel,provider:job.provider,prompt:job.prompt,settingsSnapshot:job.settings,sourceMediaUrls:job.sourceMediaUrls,productionShotId:job.productionShotId,estimatedCost:job.estimatedCost,finalCost:job.finalCost,timestamp:job.createdAt,type:model?.category.includes('video')?'video':model?.category==='text-to-audio'?'audio':model?.category==='text-to-text'?'text':model?.category==='image-to-3d'?'archive':'image',status:['failed','canceled','unknown'].includes(job.status)?'failed':'generating',error:job.error};
          if(recovered.type==='archive'&&job.status==='completed'&&!job.archivePending&&job.outputs?.length){recovered.status='success';recovered.mediaUrl=job.outputs[0];recovered.mediaUrls=job.outputs;recovered.completedAt=job.updatedAt;recovered.durationMs=Math.max(0,Date.parse(job.updatedAt)-Date.parse(job.createdAt));recovered.resultStorageError=job.archiveError;}
          if(index>=0)serverLogs[index]={...recovered,...(serverLogs[index].settingsSnapshot?{settingsSnapshot:serverLogs[index].settingsSnapshot,prompt:serverLogs[index].prompt,sourceMediaUrls:serverLogs[index].sourceMediaUrls}: {})};else serverLogs.unshift(recovered);
        }
        // A browser reload during preparation must not erase the attempt or leave an endless spinner.
        for(const log of serverLogs)if(log.type==='archive'&&log.status==='generating'&&!log.taskId){log.status='failed';log.normalizedStatus='not-confirmed';log.pollingState=undefined;log.error='Submission was interrupted before a task ID was confirmed. Check Activity and Kie history before retrying.';}
        persistedLogSignaturesRef.current = new Map((Array.isArray(data.logs)?data.logs:[]).map((log: GenerationLog) => [log.id, JSON.stringify(log)]));
        setLogs(serverLogs);
        setCreations(current=>Object.fromEntries(creationSections.map(area=>{
          const legacyArchive=serverLogs.find(l=>l.id===current.image.activeLogId&&l.type==='archive');
          const newest3D=area==='3d'?serverLogs.filter(l=>l.type==='archive').sort((a,b)=>b.timestamp.localeCompare(a.timestamp))[0]:undefined;
          const legacyMusic=serverLogs.find(l=>l.id===current.audio.activeLogId&&modelForGeneration(l)?.musicWorkflow);
          const draft=area==='music'&&legacyMusic&&!current.music.activeLogId?{...current.music,activeLogId:legacyMusic.id}:area==='audio'&&legacyMusic?{...current.audio,activeLogId:null}:area==='3d'&&newest3D&&!current['3d'].activeLogId?{...current['3d'],activeLogId:newest3D.id}:area==='image'&&legacyArchive?{...current.image,activeLogId:null}:area==='3d'&&legacyArchive&&!current['3d'].activeLogId?{...current['3d'],activeLogId:legacyArchive.id}:current[area];
          const log=serverLogs.find(l=>l.id===draft.activeLogId);
          const model=log&&modelForGeneration(log);
          if(!log||!model||sectionForModel(model)!==area||!log.settingsSnapshot?.__recipeVersion||area==='3d'&&!current['3d'].activeLogId)return [area,draft];
          const settings=legacyGenerationSettings(log,model);
          return [area,{...draft,model,workflow:remixWorkflow(model,settings),remix:{id:createLocalId(),prompt:readWorkspaceDraft(projectId,area,'text')||(area==='music'&&legacyMusic?.id===log.id?readWorkspaceDraft(projectId,'audio','text'):'')||log.enhancedPrompt||log.prompt,settings}}];
        })) as Record<StudioSection,CreationState>);
        setLoadedProjectId(projectId);
        localStorage.setItem('kie_current_project_id', projectId);
      } catch (error) {
        if (cancelled) return;
        console.warn('Failed to load project history.', error);
        setHistorySaveError('Unable to load project history.');
        setLogs([]);
        clearCreationResults();
        setLoadedProjectId(projectId);
      } finally {
        if (!cancelled) setHistoryLoaded(true);
      }
    };

    loadProjectHistory();
    return () => { cancelled = true; };
  }, [currentProjectId,mediaRevision]);

  useEffect(() => {
    if (!historyLoaded || !currentProjectId || loadedProjectId !== currentProjectId) return;
    const persisted = persistedLogSignaturesRef.current;
    const currentSignatures = new Map(logs.map((log) => [log.id, JSON.stringify(log)]));
    const changedLogs = logs.filter((log) => persisted.get(log.id) !== currentSignatures.get(log.id));
    const deletedIds = [...persisted.keys()].filter((id) => !currentSignatures.has(id));
    if (changedLogs.length === 0 && deletedIds.length === 0) return;

    changedLogs.forEach((log) => {
      const signature = currentSignatures.get(log.id)!;
      historyApi.saveLog(currentProjectId, log)
        .then(() => {
          if (currentProjectIdRef.current === currentProjectId) {
            persistedLogSignaturesRef.current.set(log.id, signature);
          }
          if (currentProjectIdRef.current === currentProjectId) setHistorySaveError('');
        })
        .catch((error) => {
          if (currentProjectIdRef.current === currentProjectId) {
            setHistorySaveError(error.message || 'Unable to save project history.');
          }
        });
    });

    deletedIds.forEach((id) => {
      historyApi.deleteLog(currentProjectId, id)
        .then(() => {
          if (currentProjectIdRef.current === currentProjectId) {
            persistedLogSignaturesRef.current.delete(id);
            setHistorySaveError('');
          }
        })
        .catch((error) => {
          if (currentProjectIdRef.current === currentProjectId) {
            setHistorySaveError(error.message || 'Unable to remove history item.');
          }
        });
    });
  }, [logs, historyLoaded, currentProjectId, loadedProjectId, historyRetryToken]);

  useEffect(() => {
    if (!historyLoaded || loadedProjectId !== currentProjectId) return;

    setLogs((prev) => prev.map((log) => {
      if (log.status !== 'generating') return log;
      if (log.taskId && !isStaleGeneration(log.timestamp)) return log;
      if (!log.taskId && !isStaleGeneration(log.timestamp, Date.now(), 60_000)) return log;
      return {
        ...log,
        status: 'failed',
        normalizedStatus: 'stalled',
        pollingState: log.taskId ? 'timed-out' : undefined,
        completedAt: new Date().toISOString(),
        durationMs: Date.now() - new Date(log.timestamp).getTime(),
        error: log.taskId
          ? 'No completion was reported for over 2 hours. Check the provider once more or stop tracking this task.'
          : 'Generation was interrupted before the task ID was saved. Please generate it again.',
      };
    }));
  }, [historyLoaded, loadedProjectId, currentProjectId]);

  const saveGeneratedMedia = async (url: string, type: GenerationLog['type']|'midi', projectId = currentProjectId) => {
    try {
      const endpoint = projectId
        ? projectApiUrl(`/api/projects/${encodeURIComponent(projectId)}/library/save-url`)
        : projectApiUrl('/api/library/save-url');
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, type }),
      });
      const data = await res.json();
      return res.ok && data.url ? data.url : url;
    } catch (error) {
      console.warn('Failed to save generated media locally.', error);
      return url;
    }
  };

  useEffect(() => {
    if (!historyLoaded || loadedProjectId !== currentProjectId || historyBackfilled || logs.length === 0) return;

    const projectId = currentProjectId;
    let cancelled = false;
    const backfillRemoteMedia = async () => {
      let changed = false;
      const updatedLogs = await Promise.all(logs.map(async (log) => {
        if (log.status !== 'success') return log;
        if(isScoreModel(log.modelId)&&log.textResult){
          const archived=await archiveScoreMidi(log.textResult,log.scoreFiles,url=>saveGeneratedMedia(url,'midi',projectId));
          if(JSON.stringify(archived.scoreFiles)!==JSON.stringify(log.scoreFiles||{})||archived.resultStorageError!==log.resultStorageError){
            changed=true;return {...log,...archived};
          }
          return log;
        }
        const urls = (log.mediaUrls && log.mediaUrls.length > 0 ? log.mediaUrls : [log.mediaUrl]).filter(Boolean) as string[];
        if (urls.length === 0 || urls.every((url) => url.startsWith('/library/') || url.startsWith('/projects/') || url.startsWith('data:'))) return log;

        const localUrls = await Promise.all(urls.map((url) => saveGeneratedMedia(url, log.type, projectId)));
        if (localUrls.some((url, index) => url !== urls[index])) {
          changed = true;
          return { ...log, mediaUrl: localUrls[0], mediaUrls: localUrls };
        }
        return log;
      }));

      if (cancelled || currentProjectIdRef.current !== projectId) return;
      if (changed) {
        setLogs(current=>current.map(log=>{
          const updated=updatedLogs.find(candidate=>candidate.id===log.id);
          const original=logs.find(candidate=>candidate.id===log.id);
          return updated&&original&&updated!==original&&log===original?updated:log;
        }));
      }
      setHistoryBackfilled(true);
    };

    backfillRemoteMedia();
    return () => { cancelled = true; };
  }, [historyLoaded, loadedProjectId, currentProjectId, historyBackfilled, logs]);

  const useAsSource = (asset: { type: 'image' | 'video'; url: string; label?: string }) => {
    if (asset.type === 'image') {setTransferImage({url: asset.url}); setRightPaneOpen(false); return;}
    setPage(asset.type==='video'?'Video':workspacePage(sectionForModel(selectedModel)));
    setSourceAsset({ ...asset, id: createLocalId() });
    setRightPaneOpen(false);
  };

  const handleGrabVideoFrame = (url: string, time = 0) => {
    setFrameGrabber({url, time}); setInspected(null); setRightPaneOpen(false);
  };

  const handleRevealFile = async (url: string) => {
    try {
      const res = await fetch(projectApiUrl('/api/reveal-file'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, projectId: currentProjectId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Unable to reveal file in Finder.');
    } catch (error: any) {
      alert(error.message || ui('Unable to reveal file in Finder.'));
    }
  };

  const handleDeleteLogs = async (ids: string[]) => {
    const projectId = currentProjectId;
    const selectedIds = new Set(ids);
    const selectedLogs = logs.filter((item) => selectedIds.has(item.id));
    if (!projectId || !selectedLogs.length) return false;
    const message = selectedLogs.length === 1
      ? ui('Delete this item and its saved local media? This cannot be undone.')
      : ui('Delete {0} selected items and their saved local media? This cannot be undone.', selectedLogs.length);
    const title = selectedLogs.length === 1 ? ui('Delete generation?') : ui('Delete {0} generations?',selectedLogs.length);
    if (!(await workspaceDialog(title, message, 'Delete', undefined, 'Cancel'))) return false;
    selectedLogs.forEach((log) => cancelledLogKeysRef.current.add(logKey(projectId, log.id)));

    try {
      await historyApi.deleteMany(projectId, [...selectedIds]);
      if (currentProjectIdRef.current !== projectId) return true;
      selectedIds.forEach((id) => persistedLogSignaturesRef.current.delete(id));
      setLogs((prev) => prev.filter((item) => !selectedIds.has(item.id)));
      clearCreationResults(selectedIds);
      setInspected((current) => current && selectedIds.has(current.id) ? null : current);
      return true;
    } catch (error: any) {
      selectedLogs.forEach((log) => cancelledLogKeysRef.current.delete(logKey(projectId, log.id)));
      setHistorySaveError(error.message || 'Unable to remove history item.');
      return false;
    }
  };

  const handleDeleteLog = async (id: string) => {
    await handleDeleteLogs([id]);
  };

  const handleExportLogs = (ids: string[]) => {
    if (!currentProjectId || !ids.length) return;
    const form = document.createElement('form');
    form.method = 'POST';
    form.action = projectApiUrl(`/api/projects/${encodeURIComponent(currentProjectId)}/export-selection`);
    form.hidden = true;
    const field = document.createElement('input');
    field.name = 'logIds';
    field.value = JSON.stringify(ids);
    form.appendChild(field);
    document.body.appendChild(form);
    form.submit();
    form.remove();
  };

  const handleStopTracking = async (id: string) => {
    const projectId = currentProjectId;
    const log = logs.find((item) => item.id === id);
    if (!projectId || !log) return;
    const key = logKey(projectId, id);
    cancelledLogKeysRef.current.add(key);
    try {
      if (log.generationJobId) await jsonRequest(`/api/generation/jobs/${log.generationJobId}/stop`, {});
      setLogs((current) => current.map((item) => item.id === id ? {
        ...item,
        status: 'failed',
        normalizedStatus: 'canceled',
        pollingState: undefined,
        completedAt: new Date().toISOString(),
        durationMs: Date.now() - new Date(item.timestamp).getTime(),
        error: 'Stopped tracking locally. The provider may still finish a task that could not be canceled remotely.',
      } : item));
    } catch (error: any) {
      cancelledLogKeysRef.current.delete(key);
      setHistorySaveError(error.message || 'Unable to stop tracking this task.');
    }
  };

  const updateLogForProject = (
    projectId: string,
    logId: string,
    detachedLog: GenerationLog,
    update: (log: GenerationLog) => GenerationLog,
  ) => {
    if (cancelledLogKeysRef.current.has(logKey(projectId, logId))) return;
    if (currentProjectIdRef.current === projectId) {
      setLogs((prev) => prev.map((log) => (log.id === logId ? update(log) : log)));
      return;
    }

    void historyApi.saveLog(projectId, update(detachedLog)).catch((error) => {
      console.warn('Failed to persist background task update.', error);
    });
  };

  const updateCurrentLog = (projectId: string, logId: string, update: (log: GenerationLog) => GenerationLog) => {
    if (cancelledLogKeysRef.current.has(logKey(projectId, logId))) return;
    if (currentProjectIdRef.current !== projectId) return;
    setLogs((prev) => prev.map((log) => (log.id === logId ? update(log) : log)));
  };

  const pollTaskResult = async (
    logId: string,
    taskId: string,
    modelId: string,
    type: GenerationLog['type'],
    projectId: string,
    initialLog: GenerationLog,
  ) => {
    const pollKey = logKey(projectId, logId);
    if (activePollsRef.current.has(pollKey) || settledPollsRef.current.has(pollKey)) return;
    activePollsRef.current.add(pollKey);

    try {
      const headers = getKieHeaders();
      const isVeo = isVeoModel(modelId);
      let mediaUrl = '';
      let mediaUrls: string[] = [];
      let textResult = '';

      updateCurrentLog(projectId, logId, (log) => ({
        ...log,
        status: 'generating',
        pollingState: 'active',
        error: undefined,
      }));

      const pollResult = initialLog.generationJobId ? await pollGeneration(initialLog.generationJobId, undefined, job=>updateCurrentLog(projectId,logId,log=>({...log,providerTaskId:job.taskId,normalizedStatus:job.archivePending?'saving-archive':job.status,finalCost:job.finalCost}))) : await pollKieTask({
        taskId,
        isVeo,
        headers,
        onTransientError: (message) => updateCurrentLog(projectId, logId, (log) => ({
          ...log,
          status: 'generating',
          pollingState: 'retrying',
          error: `Unable to check task status. Will retry automatically. ${message}`,
        })),
      });

      if (!pollResult.completed) {
        updateLogForProject(projectId, logId, initialLog, (log) => ({
          ...log,
          status: 'failed',
          normalizedStatus: 'stalled',
          pollingState: 'timed-out',
          completedAt: new Date().toISOString(),
          durationMs: Date.now() - new Date(log.timestamp).getTime(),
          error: 'Automatic status checks timed out. Check the provider once more or stop tracking this task.',
        }));
        return;
      }

      const resultData = pollResult.resultData;
      if (type === 'text') {
        textResult = normalizeTextResult((isDec28Transcription(modelId)?pollResult.taskData?.text:undefined) || resultData || pollResult.taskData || initialLog.textResult || '');
      } else {
        mediaUrls = normalizeResultUrls(resultData);
        mediaUrl = mediaUrls[0] || '';
      }

      if (type === 'text') {
        if (!textResult) {
          throw new Error('No ID or text result returned after generation success');
        }

        const scoreArchive=isScoreModel(modelId)&&parseMusicScore(textResult)?await archiveScoreMidi(textResult,initialLog.scoreFiles,url=>saveGeneratedMedia(url,'midi',projectId)):{};
        updateLogForProject(projectId, logId, initialLog, (log) => ({
          ...log,
          status: 'success',
          completedAt: new Date().toISOString(),
          durationMs: Date.now() - new Date(log.timestamp).getTime(),
          textResult,...scoreArchive,
          pollingState: undefined,
          error: undefined,
        }));
        fetchCredits();
        return;
      }

      if (!mediaUrl) {
        throw new Error('No media URL returned after generation success');
      }

      if (cancelledLogKeysRef.current.has(pollKey)) return;
      fetchCredits();
      const localMediaUrls = type==='archive'&&initialLog.generationJobId?mediaUrls:await Promise.all(mediaUrls.map((url) => saveGeneratedMedia(url, type, projectId)));
      if (cancelledLogKeysRef.current.has(pollKey)) return;

      updateLogForProject(projectId, logId, initialLog, (log) => ({
        ...log,
        status: 'success',
        completedAt: new Date().toISOString(),
        durationMs: Date.now() - new Date(log.timestamp).getTime(),
        mediaUrl: localMediaUrls[0],
        mediaUrls: localMediaUrls,
        ...(type==='archive'?{resultStorageError:localMediaUrls.some(url=>/^https?:/.test(url))?(pollResult.taskData?.archiveError||'ZIP is not saved locally. Download before the link expires.'):undefined}:{}),
        ...(pollResult.taskData?.stemKinds?{stemKinds:pollResult.taskData.stemKinds}:{}),
        ...(pollResult.taskData?.lastFrameUrl?{lastFrameUrl:pollResult.taskData.lastFrameUrl}:{}),
        pollingState: undefined,
        error: undefined,
      }));
    } catch (error: any) {
      updateLogForProject(projectId, logId, initialLog, (log) => ({
        ...log,
        status: 'failed',
        pollingState: undefined,
        completedAt: new Date().toISOString(),
        durationMs: Date.now() - new Date(log.timestamp).getTime(),
        error: error.message || 'Generation task failed',
      }));
    } finally {
      settledPollsRef.current.add(pollKey);
      activePollsRef.current.delete(pollKey);
    }
  };

  const resumeTask = (logId: string) => {
    const log = logs.find((item) => item.id === logId);
    if (!currentProjectId || !log?.taskId || (log.status !== 'generating' && log.pollingState !== 'timed-out')) return;
    settledPollsRef.current.delete(logKey(currentProjectId,log.id));
    void pollTaskResult(log.id, log.taskId, log.modelId, log.type, currentProjectId, log);
  };

  useEffect(() => {
    if (!historyLoaded || loadedProjectId !== currentProjectId) return;
    const projectId = currentProjectId;
    logs.forEach((log) => {
      if (log.status === 'generating' && log.taskId && log.pollingState !== 'timed-out') {
        pollTaskResult(log.id, log.taskId, log.modelId, log.type, projectId, log);
      }
    });
  }, [historyLoaded, loadedProjectId, currentProjectId, logs]);

  const handleGenerate = async (prompt: string, imageBase64?: string, videoBase64?: string, params?: Record<string, any>,composerModel?:AIModel,composerRevision?:number,editorPage?:WorkspacePage): Promise<void> => {
    const generationModel = params?.__studioModel ? SUPPORTED_MODELS.find(m => m.logicalId === params.__studioModel) : composerModel||selectedModel;
    if (!generationModel || generationModel.unavailableReason) throw new Error('Selected production model is unavailable');
    if(!modelIsEnabled(generationModel,disabledIds)){const message=ui('Model disabled. Enable it in Settings → Model Manager.');if(params?.__studioModel)throw new Error(message);alert(message);return;}
    if (veoTierIsRetired(generationModel.id,params?.model)) throw new Error('This Veo tier was retired. Select Lite explicitly before submitting.');
    if (!currentProjectId) {
      alert(ui('Open or create a project before generating media.'));
      return;
    }
    const projectId = currentProjectId;
    if(isSeed3d(generationModel.id)&&(!historyLoaded||loadedProjectId!==projectId))throw new Error('Project history is still loading. Wait before submitting a task.');
    const generationArea=sectionForModel(generationModel);
    const generationRevision=composerRevision??creations[generationArea].revision;

    const composerParams = parametersFor(generationModel,params?.__policy==='manual'?params?.__provider:undefined);
    const fileParamKeys = new Set<string>((composerParams || []).filter(param => param.type === 'file').map(param => param.key));
    if (generationModel.supportsImageUpload) fileParamKeys.add(generationModel.imageInputKey || 'image_urls');
    if (generationModel.supportsVideoUpload) fileParamKeys.add(generationModel.videoInputKey || 'video_urls');
    const metadata = await pricingMediaMetadata(generationModel.id,params || {});
    params = {...params,...metadata};
    if (generationModel.id === 'bytedance/seedance-2-5-draft' || generationModel.id === 'kling-4.5-preview/draft-to-video') {
      const sourceModel=generationModel.id.startsWith('kling')?'kling-4.5-preview/reference-to-video':'bytedance/seedance-2-5';
      const draft = logs.find(log => log.providerTaskId === params?.draft_task_id && (log.modelId === sourceModel || (sourceModel.startsWith("kling") && isKling45(log.modelId))));
      params.__draftPricing = await draftPricing(draft);
    }
    if (videoBase64 && params.__sourceDuration == null && /omni/.test(generationModel.id))
      params.__sourceDuration = (await readMediaMetadata(videoBase64,'video'))?.duration;
    const performanceSource=isPerformanceSource(generationModel.id);
    if(performanceSource){
      if(videoBase64 && !params.__sourceDuration) params.__sourceDuration=(await readMediaMetadata(videoBase64,'video'))?.duration;
      const error=performanceDraftError(generationModel.id,{...params,prompt},videoBase64,params.__sourceDuration);
      if(error)throw Error(ui(error));
      if(!params.__sourceDuration)throw Error(ui('Check the source video duration.'));
    }
    const sourceType = params?.__sourceType || (videoBase64 ? 'video' : imageBase64 ? 'image' : undefined);
    const submissionSignature = buildGenerationSignature(generationModel, prompt, imageBase64, videoBase64, params);
    const now = Date.now();
    if (createTaskInFlightRef.current) {
      if (params?.__studioShotId || params?.__layerRequestId) throw new Error('Another generation is being submitted. Wait before starting this batch.');
      console.warn('Ignored duplicate generate request while a task create request is already in flight.');
      return;
    }
    if (
      lastSubmissionRef.current?.signature === submissionSignature &&
      now - lastSubmissionRef.current.timestamp < 30_000
    ) {
      if (params?.__studioShotId || params?.__layerRequestId) throw new Error('This take was submitted recently. Review its status before generating again.');
      console.warn('Ignored duplicate generate request with the same payload.');
      return;
    }

    createTaskInFlightRef.current = true;
    setIsCreateTaskPending(true);
    lastSubmissionRef.current = { signature: submissionSignature, timestamp: now };

    const h3PromptMode=params?.__h3PromptMode as GenerationLog['h3PromptMode'];
    const originalPrompt=typeof params?.__h3OriginalPrompt==='string'?params.__h3OriginalPrompt:prompt;
    let logEntry: GenerationLog = {
      id: params?.__layerRequestId || createLocalId(),
      timestamp: new Date().toISOString(),
      modelId: generationModel.id,
      modelName: generationModel.name,
      provider: generationModel.provider,
      productionShotId: params?.__studioShotId,
      prompt: originalPrompt,
      sourceMediaUrls: [...new Set(localMediaUrls([imageBase64, videoBase64, [...fileParamKeys].map(key => params?.[key])]))],
      h3PromptMode,
      h3PairId: typeof params?.__h3PairId==='string'?params.__h3PairId:undefined,
      enhancedPrompt: h3PromptMode==='enhanced'?prompt:undefined,
      status: 'generating',
      normalizedStatus:isSeed3d(generationModel.id)?'preparing':undefined,
      pollingState: 'active',
      type: generationModel.category === 'text-to-text'
        ? 'text'
        : generationModel.category === 'text-to-audio' ? 'audio'
        : generationModel.category.includes('video') ? 'video' : generationModel.category==='image-to-3d'?'archive':'image',
    };

    const initialLog=logEntry;
    setLogs((prev) => [initialLog, ...prev]);
    if(editorPage&&currentProjectIdRef.current===projectId)setEditorJobs(current=>({...current,[editorPage]:logEntry.id}));
    if(!params?.__studioModel && currentProjectIdRef.current===projectId)updateCreation(generationArea,current=>current.revision===generationRevision?{...current,activeLogId:logEntry.id}:current);

    try {
      // Record Seed3D before any file or network operation, including pre-submission failures.
      if(isSeed3d(generationModel.id)){
        logEntry={...logEntry,normalizedStatus:'preparing'};
        await historyApi.saveLog(projectId,logEntry);
      }
      // Archive inputs and commit their recipe to local history before any billable job is created.
      const archive = async (url:string, kind?:string) => {
        const base = '/api/projects/' + encodeURIComponent(projectId);
        const response = /^(data:|blob:|\/shared-library\/)/.test(url)
          ? await fetch(base + '/generation-reference', {method:'POST', body:await (await fetch(url)).blob()})
          : await fetch(base + '/generation-reference-url', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url,type:kind})});
        const result = await response.json().catch(()=>({}));
        if (!response.ok || !result.url) throw new Error(result.error || 'Unable to archive generation reference. No generation was submitted.');
        return result.url as string;
      };
      const settingsSnapshot = await archiveGenerationSettings({...generationModel,params:composerParams},params,originalPrompt,imageBase64,videoBase64,params?.__workflow||workflow,archive);
      logEntry = {...logEntry,settingsSnapshot,sourceMediaUrls:[...new Set(localMediaUrls(settingsSnapshot))],logicalModel:resolveModel(generationModel).logicalId};
      if(cancelledLogKeysRef.current.has(logKey(projectId,logEntry.id)))return;
      await historyApi.saveLog(projectId,{...logEntry});
      if(currentProjectIdRef.current===projectId)setLogs(prev=>prev.map(log=>log.id===logEntry.id?{...logEntry}:log));
      if(cancelledLogKeysRef.current.has(logKey(projectId,logEntry.id)))return;
      const headers = getKieHeaders();
      const routing = {policy:params?.__policy || 'auto',provider:params?.__provider};
      const wan3 = isWan30(generationModel.id);
      const happyWan = isHappyWan(generationModel.id);
      const pv7=isPixverse7(generationModel.id);
      if(generationModel.id==="magi-2/reference-to-video")await validateReferenceClips({...params,reference_video_urls:[...(params.reference_video_urls||[]),...(videoBase64?[videoBase64]:[])]},true);
      if(pv7&&generationModel.id.endsWith('/reference-to-video'))await validateReferenceClips(params);
      if (happyWan) {
        const wire = params || {};
        const references = wire.reference_image_urls?.length || wire.reference_video_urls?.length || wire.reference_audio_urls?.length;
        if (references && (wire.first_frame_url || wire.last_frame_url))
          throw new Error('Use first/last frames or reference media in one task.');
        await validateHappyWanMedia(params,params.__sourceVideoMetadata);
      }
      const selection = await jsonRequest('/api/generation/estimate',{logicalModel:resolveModel(generationModel).logicalId,input:{prompt:prompt.trim(),...params},sourceType,sourceDuration:params?.__sourceDuration,...routing});

      const verifiedDigests: (string|undefined)[]=[];
      const verifyFrame=async(key:string|undefined,blob:Blob)=>{
        const index=key && key===params?.__referenceFrameKey?0:params?.__gapFrameKeys?.indexOf(key)??-1;
        if(index<0)return;
        const expected=params.__gapDigests?.[index];
        await verifyGapBytes(blob,expected);
        verifiedDigests[index]=expected;
      };
      // Resolve local references through the provider upload routes.
      const checkedUpload=generationModel.id.startsWith("magi-2/")||isDec28Model(generationModel.id)||generationModel.id===museVideoId;
      const getPublicUrl = async (dataUrl: string, paramKey?:string) => {
        if (!dataUrl) return dataUrl;
        if(checkedUpload&&paramKey&&/^(blob:|data:|\/library\/|\/projects\/|\/shared-library\/)/.test(dataUrl)){
          const response=await fetch(dataUrl);if(!response.ok)throw Error('Unable to read reference media.');
          const blob=await response.blob();const kind=blob.type.split('/')[0] as 'audio'|'video'|'image';
          const rule=dec28UploadRule(generationModel.id,paramKey,kind);
          const mime=blob.type==='audio/x-wav'?'audio/wav':blob.type==='audio/x-flac'?'audio/flac':blob.type;
          if(!rule||!Object.values(rule.mimes).includes(mime)||blob.size>rule.maxMB*1_000_000||!blob.size)throw Error('Reference file format or size is not supported.');
          const upload=await fetch('/api/uploads/dec28/'+kind+'?model='+encodeURIComponent(generationModel.id)+'&field='+encodeURIComponent(paramKey),{method:'POST',headers:{'Content-Type':mime},body:blob});
          const result=await upload.json();if(!upload.ok||!result.url)throw Error(result.error||'Kie upload failed.');return result.url;
        }
        const specialized=isSeed3d(generationModel.id)||isKling45(generationModel.id);
        const specialKind=specialized&&paramKey?(paramKey==='mesh_url'?'mesh':'image'):undefined;
        if(specialKind&&/^(blob:|data:|\/library\/|\/projects\/)/.test(dataUrl)){
          const result=await fetch(dataUrl);if(!result.ok)throw new Error('Unable to read reference.');
          const blob=await result.blob();await verifyFrame(paramKey,blob);const type=specialKind==='mesh'?'model/gltf-binary':blob.type;
          const response=await fetch('/api/uploads/'+(isSeed3d(generationModel.id)?'seed3d':'kling45')+'/'+specialKind,{method:'POST',headers:{'Content-Type':type},body:blob});
          const payload=await response.json();if(!response.ok||!payload.url)throw new Error(payload.error||'Reference upload failed');return payload.url;
        }
        const soundFile = params?.__layerRequestId && [soundModels.soundtrack.model,soundModels.stems.model,soundModels.lips.model].some(id=>id===generationModel.id)
          && (paramKey==='video_url'||paramKey==='audio_url'||paramKey==='reference_audio_urls');
        const performanceKind=performanceSource&&paramKey===performanceImageKey(generationModel.id)?'image':
          performanceSource&&paramKey===performanceVideoKey(generationModel.id)?'video':undefined;
        const veoImage=generationModel.id==='veo-3.1' && params?.__studioModel &&
          ['veo_start_frame_url','veo_end_frame_url','veo_reference_image_urls'].includes(paramKey);
        const kind = veoImage?'image':performanceKind??(soundFile?(paramKey==='video_url'?'video':'audio'):pv7&&paramKey?pixverse7Kind(paramKey):(happyWan||wan3) && paramKey ? happyWanKind(paramKey) : undefined);
        if (kind && /^(blob:|data:|\/library\/|\/shared-library\/|\/projects\/)/.test(dataUrl)) {
          const source = await fetch(dataUrl);
          if (!source.ok) throw new Error('Unable to read reference media.');
          const file = await source.blob();
          await verifyFrame(paramKey,file);
          if (soundFile && paramKey==='reference_audio_urls' && file.size > 15000000)
            throw Error('A Seed voice reference must be 15 MB or smaller.');
          const type = pv7?pixverse7FileType(kind,file.type,new URL(dataUrl,window.location.href).pathname):happyWanFileType(kind,file.type,new URL(dataUrl,window.location.href).pathname);
          if (!type) throw new Error(`Unsupported reference ${kind} format.`);
          if (performanceKind){
            const limit=performanceKind==='image'?performanceImageMB(generationModel.id):performanceVideoMB(generationModel.id);
            if(!file.size||file.size>limit*1e6)throw Error(ui('File exceeds {0} MB.',limit));
            if(performanceKind==='image'&&!performanceImageTypes(generationModel.id).includes(type))
              throw Error(ui('Unsupported subject image format.'));
          }
          if (wan3 && (!Object.values(wan30Media[kind].mimes).includes(type) || !file.size ||
              file.size > wan30Media[kind].maxMB*1_000_000))
            throw Error(`Wan 3.0 requires a supported ${kind} file up to ${wan30Media[kind].maxMB} MB.`);
          if(pv7&&file.size>(kind==='image'&&generationModel.id.endsWith('/reference-to-video')?10:pixverse7Media[kind].maxMB)*1024*1024)throw new Error('PixVerse V7 reference file exceeds the size limit.');
          const response = await fetch('/api/uploads/'+(soundFile?'sound':pv7?'pixverse7':wan3?'wan3':'happywan')+'/'+kind,{method:'POST',headers:{'Content-Type':type},body:file});
          if (response.status !== 404) {
            const result = await response.json();
            if (!response.ok || !result.url) throw new Error(result.error || 'Reference upload failed.');
            return result.url as string;
          }
          if (performanceKind||veoImage) throw Error(ui('Restart the app to enable direct uploads.'));
          if (wan3) throw Error('Restart Kai Media Studio to enable direct Wan 3.0 uploads.');
          if (soundFile) throw Error('Restart Kai Media Studio to enable direct Kie sound uploads.');
          // An older local server can still upload a captured frame through its Base64 route.
          if (file.size > 30*1024*1024) throw new Error('Restart Kai Media Studio to enable large reference uploads.');
        }
        let uploadDataUrl = dataUrl;

        if (!uploadDataUrl.startsWith('data:') && (uploadDataUrl.startsWith('/library/') || uploadDataUrl.startsWith('/shared-library/') || uploadDataUrl.startsWith('/projects/') || uploadDataUrl.startsWith('blob:'))) {
          try {
            const response = await fetch(uploadDataUrl);
            if (!response.ok) {
              throw new Error(`Unable to read source media: ${response.statusText}`);
            }
            const blob = await response.blob();
            await verifyFrame(paramKey,blob);
            uploadDataUrl = await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(reader.result as string);
              reader.onerror = () => reject(reader.error);
              reader.readAsDataURL(blob);
            });
          } catch (error) {
            console.error('Failed to read local source media', error);
            throw new Error('Unable to read reference media. Add the file again.');
          }
        }

        if (!uploadDataUrl.startsWith('data:')) return uploadDataUrl;

        try {
          const res = await fetch(selection.provider === 'higgsfield' ? '/api/providers/higgsfield/upload' : '/api/upload-temp', {
             method: 'POST',
             headers,
             body: JSON.stringify({ dataUrl: uploadDataUrl })
          });
          if (res.ok) {
            const data = await res.json();
            if (!data.url) throw new Error('Upload returned no public URL');
            return data.url;
          }
        } catch(e) {
          throw new Error('Reference upload failed. Check provider credentials and file type.');
        }
        throw new Error('Reference upload failed. Check provider credentials and file type.');
      };

      // Ensure we have public URLs for services that reject base64 (e.g., KIE missing base64 support for grok-imagine)
      const seed=isSeed3d(generationModel.id);
      if(seed){
        logEntry={...logEntry,normalizedStatus:'uploading'};
        await historyApi.saveLog(projectId,logEntry);
        updateCurrentLog(projectId,logEntry.id,log=>({...log,normalizedStatus:'uploading'}));
      }
      const finalVideoStr = videoBase64 ? await getPublicUrl(videoBase64,performanceSource||checkedUpload?generationModel.videoInputKey:undefined) : '';
      const finalImageStr = imageBase64 ? await getPublicUrl(seed?(settingsSnapshot.__sourceImage||imageBase64):imageBase64,seed?'front_image_url':checkedUpload?generationModel.imageInputKey:undefined) : '';

      const normalizedParams: Record<string, any> = {};
      for (const [key, original] of Object.entries(params || {})) {
        const value=seed&&fileParamKeys.has(key)?settingsSnapshot[key]??original:original;
        if (key.startsWith('__') || value === '' || value === null || value === undefined) continue;
        const shouldResolveMediaUrl = fileParamKeys.has(key);
        const resolve = (item:unknown) => typeof item === 'string' ? getPublicUrl(item,key) : item;
        let batch:unknown[] | undefined;
        if ((happyWan||pv7||wan3||generationModel.id===museVideoId) && shouldResolveMediaUrl && Array.isArray(value)) {
          batch = [];
          for (let start=0; start<value.length; start+=3) batch.push(...await Promise.all(value.slice(start,start+3).map(resolve)));
        }
        const normalizedValue = shouldResolveMediaUrl && Array.isArray(value)
          ? batch ?? await Promise.all(value.map(resolve))
          : typeof value === 'string' && (value.startsWith('data:') || shouldResolveMediaUrl)
            ? await getPublicUrl(value,key)
            : value;
        normalizedParams[key] = arrayUrlParams.has(key) && !(key === 'mask_url' && (generationModel.id==='nano-banana-3'||generationModel.id==='qwen2-1/image-to-image'||generationModel.id.startsWith('ideogram/')||generationModel.id.startsWith('gpt-image-2-6/'))) && !Array.isArray(normalizedValue)
          ? [normalizedValue]
          : normalizedValue;
      }

      // Step 1: Create Task
      const inputPayload: any = {
        prompt: prompt.trim(),
      };

      Object.assign(inputPayload, normalizedParams);

      inputPayload.__sourceImage = finalImageStr;
      inputPayload.__sourceVideo = finalVideoStr;
      inputPayload.__sourceWidth = params?.__sourceWidth;
      inputPayload.__sourceHeight = params?.__sourceHeight;
      inputPayload.__sourceAudioDuration = params?.__sourceAudioDuration;
      inputPayload.__sourceVideoMetadata = params?.__sourceVideoMetadata;
      inputPayload.__inheritedResolution = params?.__inheritedResolution;
      inputPayload.__draftPricing = params?.__draftPricing;

      if(seed){
        logEntry={...logEntry,normalizedStatus:'submitting'};
        await historyApi.saveLog(projectId,logEntry);
        updateCurrentLog(projectId,logEntry.id,log=>({...log,normalizedStatus:'submitting'}));
      }
      const submittedInput=compactInput(inputPayload);
      if(params?.__gapFrameKeys||params?.__referenceFrameKey){
        const audit=params.__gapFrameKeys?verifyGapUpload(params.__gapFrameKeys,submittedInput,params)
          :verifyReferenceUpload(params.__referenceFrameKey,submittedInput);
        if(params.__gapDigests?.some((digest:string,i:number)=>digest&&verifiedDigests[i]!==digest))
          throw Error('Could not verify the preview images. No generation submitted.');
        logEntry={...logEntry,settingsSnapshot:{...logEntry.settingsSnapshot,__gapFrameAudit:{...audit,sha256:verifiedDigests}}};
        await historyApi.saveLog(projectId,logEntry);
      }
      const job = await jsonRequest('/api/generation/jobs', {
        logicalModel: resolveModel(generationModel).logicalId, input: submittedInput,
        policy:'manual', provider:selection.provider, projectId, historyId:logEntry.id,
        sourceMediaUrls: logEntry.sourceMediaUrls,
        productionShotId: logEntry.productionShotId,
        sourceType,
        sourceDuration:params?.__sourceDuration,
      });
      params?.__onJobCreated?.(job.id);
      const taskId = job.id;
      const taskLog = {...logEntry,taskId,generationJobId:job.id,logicalModel:job.logicalModel,provider:job.provider,normalizedStatus:job.status,settingsSnapshot:{...normalizedParams,...logEntry.settingsSnapshot,__policy:'manual',__provider:job.provider,
        ...(generationModel.id === 'bytedance/seedance-2-5' && normalizedParams.draft === true
          ? {__sourceDuration:params?.__sourceDuration,__draftInputVideo:!!finalVideoStr} : {}),
        ...(generationModel.id.endsWith('/segment-map') && finalImageStr ? {image_url:logEntry.settingsSnapshot?.__sourceImage || finalImageStr} : {}),
        ...(params?.__inheritedResolution ? {__inheritedResolution:params.__inheritedResolution,
          __resultDuration:Number(params.__inheritedDuration)+Number(normalizedParams.duration)} : {}),
        ...(h3PromptMode?{h3PromptMode,h3PairId:params?.__h3PairId,h3Plan:params?.__h3Plan}:{}),...(h3PromptMode==='enhanced'?{enhancedPrompt:prompt}:{})},estimatedCost:job.estimatedCost};
      if(seed)await historyApi.saveLog(projectId,taskLog).catch(error=>setHistorySaveError(error.message||'Unable to save Seed3D task ID; server queue retained.'));
      if (currentProjectIdRef.current === projectId) {
        setLogs((prev) => prev.map((l) => (l.id === logEntry.id ? taskLog : l)));
      } else if (!cancelledLogKeysRef.current.has(logKey(projectId, logEntry.id))) {
        void historyApi.saveLog(projectId, taskLog).catch((error) => {
          console.warn('Failed to persist background task id.', error);
        });
      }
      if (!cancelledLogKeysRef.current.has(logKey(projectId, logEntry.id))) {
        void pollTaskResult(logEntry.id, taskId, generationModel.id, logEntry.type, projectId, taskLog);
      }
    } catch (error: any) {
      updateLogForProject(projectId, logEntry.id, logEntry, (log) => ({
        ...log,
        status: 'failed',
        normalizedStatus:isSeed3d(generationModel.id)?'submission-error':log.normalizedStatus,
        pollingState: undefined,
        completedAt: new Date().toISOString(),
        durationMs: Date.now() - new Date(log.timestamp).getTime(),
        error: error.message || 'Unable to create generation task',
      }));
      if(isSeed3d(generationModel.id)&&!cancelledLogKeysRef.current.has(logKey(projectId,logEntry.id)))await historyApi.saveLog(projectId,{...logEntry,status:'failed',pollingState:undefined,normalizedStatus:'submission-error',completedAt:new Date().toISOString(),error:error.message||'Unable to create Seed3D task'}).catch(e=>setHistorySaveError(e.message||'Could not save Seed3D attempt.'));
      if (params?.__studioShotId || params?.__layerRequestId) throw error;
    }
    finally {
      createTaskInFlightRef.current = false;
      setIsCreateTaskPending(false);
    }
  };

  const modelForGeneration = (log:GenerationLog) => {
    const snapshot=log.settingsSnapshot||{};
    const model=SUPPORTED_MODELS.find(m=>m.logicalId===log.logicalModel)
      || (log.type==='archive'?SUPPORTED_MODELS.find(m=>m.id===log.modelId&&m.category==='image-to-3d'):undefined)
      ||SUPPORTED_MODELS.find(m=>m.id===log.modelId&&sectionForModel(m)===log.type&&
        (m.category.startsWith('image-to-')||m.category==='image-edit')&&Boolean(snapshot.image_urls?.length||snapshot.input_urls?.length||snapshot.image_input?.length||snapshot.image_url||snapshot.first_frame_url||snapshot.__sourceImage))
      ||SUPPORTED_MODELS.find(m=>m.id===log.modelId&&sectionForModel(m)===log.type)
      ||SUPPORTED_MODELS.find(m=>m.id===log.modelId&&(m.category==='text-to-audio'&&log.type==='audio'||m.category==='text-to-text'&&log.type==='text'));
    return model;
  };
  const restoreGeneration = (log:GenerationLog) => {
    const model=modelForGeneration(log);
    if(!model||resolveModel(model).unavailableReason||!modelIsEnabled(model,disabledIds)){alert(ui('The original generation model is unavailable or disabled. Enable it in Settings before regenerating.'));return;}
    const settings=legacyGenerationSettings(log,model);
    const area=sectionForModel(model);
    resetCreation(area);selectModel(model,remixWorkflow(model,settings));setPage(workspacePage(area));
    lastSubmissionRef.current=null;
    updateCreation(area,current=>({...current,activeLogId:log.id,remix:{id:createLocalId(),prompt:log.enhancedPrompt||log.prompt,settings}}));
    setInspected(null);setRightPaneOpen(false);
  };

  const applyResultRemix=(log:GenerationLog,url:string,role:ResultRemixRole)=>{
    const area=role==='image'?'image':'video';
    const target=resultRemixTarget(availableModels.filter(m=>!m.unavailableReason),role,modelForGeneration(log),creations[area].model);
    if(!target){alert(ui('No enabled model accepts this remix input. Enable a compatible model in Settings.'));return;}
    const settings=resultRemixSettings(log,target,url);
    resetCreation(area);selectModel(target.model,target.workflow);setPage(workspacePage(area));
    lastSubmissionRef.current=null;
    updateCreation(area,current=>({...current,source:{id:createLocalId(),type:'image',url,label:role==='first'?'Remix start frame':'Remix reference image',parameterKey:target.param?.key,imageRole:role==='first'?'first':'reference',replaceInputs:true},activeLogId:null,remix:{id:createLocalId(),prompt:log.enhancedPrompt||log.prompt,settings}}));
    setInspected(null);setRightPaneOpen(false);
  };

  const remixResult=(log:GenerationLog,url:string,role:ResultRemixRole,video?:HTMLVideoElement|null)=>{
    if(log.status!=='success'||!url)return;
    if(role==='image'){applyResultRemix(log,url,role);return;}
    if(video){
      video.pause();
      try{applyResultRemix(log,captureRemixFrame(video),role);return;}catch{/* Select the same frame in the frame picker if direct capture fails. */}
    }
    setFrameGrabber({url,time:video?.currentTime||0,remix:{log,role}});
    setInspected(null);setRightPaneOpen(false);
  };

  const createProject = async (name: string) => {
    try {
      const res = await fetch(projectApiUrl('/api/projects'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      });
      const data = await res.json();
      if (!res.ok || !data.project?.id) {
        throw new Error(data.error || 'Failed to create project');
      }
      setProjects((current) => [data.project, ...current.filter((project) => project.id !== data.project.id)]);
      setCurrentProjectId(data.project.id);
    } catch (error: any) {
      alert(error.message || ui('Unable to create project.'));
    }
  };

  const renameProject = async (projectId: string, name: string) => {
    try {
      const res = await fetch(projectApiUrl(`/api/projects/${encodeURIComponent(projectId)}`), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      });
      const data = await res.json();
      if (!res.ok || !data.project?.id) {
        throw new Error(data.error || 'Failed to rename project');
      }
      await refreshProjects();
    } catch (error: any) {
      alert(error.message || ui('Unable to rename project.'));
    }
  };

  const handleProjectDialogSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!projectDialog) return;
    const name = projectDialog.name.trim() || 'Untitled Project';
    if (projectDialog.mode === 'create') {
      await createProject(name);
    } else if (projectDialog.projectId) {
      await renameProject(projectDialog.projectId, name);
    }
    setProjectDialog(null);
  };


  const handleClearProject = async (project = currentProject) => {
    if (!project) return;
    const projectId = project.id;
    if (!await workspaceDialog('Clear generations?',ui('Remove generation history and unused generated media from “{0}”? Imported media and the project remain. This cannot be undone.',project.name),'Clear generations')) return;
    const projectLogs = projectId === currentProjectId ? logs : [];
    const cancelledKeys = projectLogs.map((log) => logKey(projectId, log.id));
    cancelledKeys.forEach((key) => cancelledLogKeysRef.current.add(key));

    try {
      await historyApi.clear(projectId);
      if (currentProjectIdRef.current === projectId) {
        persistedLogSignaturesRef.current.clear();
        setLogs([]);
        clearCreationResults();
        setHistorySaveError('');
      }
      await refreshProjects();
    } catch (error: any) {
      cancelledKeys.forEach((key) => cancelledLogKeysRef.current.delete(key));
      alert(error.message || ui('Unable to clear project.'));
    }
  };

  const handleExportProject = (project: Project) => {
    if([localStorage,sessionStorage].some(store=>store.getItem('mediakie-studio-draft:'+project.id))){
      alert(ui('Save your Video Editor or Shooting draft before exporting this project.'));
      return;
    }
    const link = document.createElement('a');
    link.href = projectApiUrl(`/api/projects/${encodeURIComponent(project.id)}/export`);
    link.download = `${project.name}-${new Date().toISOString().slice(0,10)}.kaiproject.zip`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const handleCloseProject = () => {
    setCurrentProjectId(null);
    setLoadedProjectId(null);
    localStorage.removeItem('kie_current_project_id');
    setLogs([]);
    persistedLogSignaturesRef.current.clear();
    setHistorySaveError('');
  };

  const chooseWorkflow = (next:Workflow, openBrowser = false) => {
    const candidates=availableModels.filter(m=>supportsWorkflow(m,next)&&!m.unavailableReason&&(next!=='tools'||sectionForModel(m)===sectionForModel(selectedModel)));
    const currentCompatible = candidates.find(m=>modelKey(m)===modelKey(selectedModel));
    const candidate=currentCompatible||candidates.find(m=>m.familyId&&m.familyId===selectedModel.familyId)||candidates.find(m=>m.provider===selectedModel.provider)||candidates[0];
    if(!candidate)return;
    if(candidate){selectModel(candidate,next);setPage(workspacePage(sectionForModel(candidate)));}
    if(next==='text-to-video'||next==='text-to-image')setSourceAsset(null);
    else if(candidate&&!currentCompatible&&sourceAsset?.type==='image') {
      const role = next === 'reference' ? 'reference' : sourceAsset.imageRole === 'last' || imageInputRole(sourceAsset.parameterKey || '') === 'last' ? 'last' : 'first';
      const target = imageDestination(candidate, role);
      setSourceAsset(target && target.workflow===next ? {...sourceAsset, id:createLocalId(), parameterKey:target.param?.key, imageRole:role, replaceInputs:false} : null);
    }
    if(openBrowser)openPane('left');
  };
  const animateImage = (log:GenerationLog, asReference=false) => {
    const next:Workflow=asReference?'reference':'image-to-video';
    const candidate=availableModels.find(m=>supportsWorkflow(m,next)&&!m.unavailableReason&&(m.supportsImageUpload||firstImageParameter(m,next)));
    if(!candidate || !log.mediaUrl)return;
    resetCreation(sectionForModel(candidate));selectModel(candidate,next);setPage('Video');
    setSourceAsset({id:createLocalId(),type:'image',url:log.mediaUrl,label:asReference?'Reference image':'Starting image',parameterKey:firstImageParameter(candidate,next)?.key});
    setInspected(null);setLeftPaneOpen(true);
  };
  const useProductionAsset = (asset: ProductionAsset, action: 'animate' | 'reference' | 'input' | 'send' | 'edit') => {
    if(asset.kind==='archive'){alert(ui('Download and extract the ZIP first. Use a GLB in Mesh to Texture.'));return;}
    if (action==='edit' && asset.kind==='image'){openImageEditor(asset.url);return;}
    if (action === 'send') {if (asset.kind === 'video') handleGrabVideoFrame(asset.url); else if (asset.kind === 'image') setTransferImage({url: asset.url}); return;}
    if (asset.kind === 'image' && action !== 'input') {
      animateImage({mediaUrl: asset.url} as GenerationLog, action === 'reference');
      return;
    }
    const accepts = (model: AIModel) => modelIsEnabled(model,disabledIds) && model.id!==decompositionModelId && !resolveModel(model)?.unavailableReason && model.category !== 'text-to-audio' &&
      (asset.kind === 'image' && model.supportsImageUpload || asset.kind === 'video' && model.supportsVideoUpload ||
        (model.params || []).some(p => p.type === 'file' && p.accept?.includes(asset.kind)));
    const candidate = accepts(selectedModel) ? selectedModel : availableModels.find(m=>sectionForModel(m)===sectionRef.current&&accepts(m)) || availableModels.find(accepts);
    if (!candidate) {alert(ui('No enabled model accepts {0} inputs.', asset.kind)); return;}
    const parameter = candidate.params?.find(p => p.type === 'file' && p.accept?.includes(asset.kind));
    const museMode=candidate.id===museVideoId?(asset.kind==='image'?'image-to-video':asset.kind==='video'?'video-to-video':'reference'):undefined;
    resetCreation(sectionForModel(candidate));selectModel(candidate,museMode); setPage(workspacePage(sectionForModel(candidate)));
    setSourceAsset({id:createLocalId(), type:asset.kind, url:asset.url, label:asset.name,
      parameterKey: asset.kind === 'audio' || !(asset.kind === 'image' ? candidate.supportsImageUpload : candidate.supportsVideoUpload) ? parameter?.key : undefined});
    setInspected(null);
  };
  const transcribeSong = (url:string) => {
    const model=availableModels.find(m=>m.musicWorkflow==='score-transcription'&&!m.unavailableReason);
    if(!model){alert(ui('No score transcription model is enabled. Enable one in Model Manager.'));return;}
    const parameter=model.params?.find(p=>p.type==='file'&&p.accept?.includes('audio'));
    if(!parameter){alert(ui('The selected transcription model does not accept audio.'));return;}
    resetCreation('music');selectModel(model,'score-transcription');setPage('Music');
    setSourceAsset({id:createLocalId(),type:'audio',url,label:'Generated song',parameterKey:parameter.key,replaceInputs:true});
    setInspected(null);
  };
  const chooseModelFromPicker = (model:AIModel,nextWorkflow:Workflow) => {
    if(!modelIsEnabled(model,disabledIds)||!supportsWorkflow(model,nextWorkflow))return false;
    const changed=modelKey(model)!==modelKey(selectedModel)||nextWorkflow!==workflow;
    if(changed){
      const role=sourceAsset?.imageRole || (sourceAsset?.parameterKey ? imageInputRole(sourceAsset.parameterKey) : undefined);
      const target=role ? imageDestination(model,role) : undefined;
      const canTransfer=sourceAsset?.type==='image' && (target ? target.workflow===nextWorkflow : !role && ['image-to-image','image-edit','image-to-video','reference','frames','image-to-3d','mesh-to-texture'].includes(nextWorkflow) && !!(firstImageParameter(model,nextWorkflow)||model.supportsImageUpload));
      updateCreation(sectionForModel(model),current=>({...current,activeLogId:null,source:canTransfer&&sourceAsset?{...sourceAsset,id:createLocalId(),parameterKey:target?.param?.key||firstImageParameter(model,nextWorkflow)?.key,replaceInputs:false}:null}));
    }
    selectModel(model,nextWorkflow);
    setPage(workspacePage(sectionForModel(model)));
    closePane('left');
    return true;
  };

  const syncServerHistory = (serverLogs: GenerationLog[], changedIds: string[]) => {
    const projectId = currentProjectId;
    const changed = new Set(changedIds);
    const updates = new Map(serverLogs.filter(log => changed.has(log.id)).map(log => [log.id, log]));
    for (const id of changed) {
      if (updates.has(id)) persistedLogSignaturesRef.current.set(id, JSON.stringify(updates.get(id)));
      else { persistedLogSignaturesRef.current.delete(id); if (projectId) cancelledLogKeysRef.current.add(logKey(projectId, id)); }
    }
    setLogs(current => current.flatMap(log => !changed.has(log.id) ? [log] : updates.has(log.id) ? [updates.get(log.id)!] : []));
    clearCreationResults(new Set(changedIds.filter(id => !updates.has(id))));
  };

  const [sketchInput,setSketchInput]=useState<{projectId:string;ids:string[]}>();
  const navigateWorkspace=(item:WorkspacePage)=>{
    setSidebarOverlayOpen(false);
    if(item==='Image Editor'){openImageEditor();return;}
    const area=creationSection(item);
    if(area)openCreationSection(area);else setPage(item);
  };
  const isFocusWorkspace = page === 'Video Editor' || page === 'Studio' || page === 'Workshop';
  const showDesktopSidebar = !phoneLayout && (!isFocusWorkspace || sidebarOverlayOpen);
  const isRailSidebar = !isFocusWorkspace && sidebarMode === 'rail';
  const toggleSidebar = () => {
    if (isFocusWorkspace) {
      setSidebarOverlayOpen((open) => !open);
    } else {
      setSidebarMode((mode) => {
        const next = mode === 'expanded' ? 'rail' : 'expanded';
        try { localStorage.setItem('mediakie-sidebar-mode', next); } catch {}
        return next;
      });
    }
  };
  useEffect(() => {
    setSidebarOverlayOpen(false);
  }, [page]);
  useEffect(() => {
    const preventAccidentalBrowserNav = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return;
      const target = event.target ?? document.activeElement;
      if (isWritableText(target)) return;
      // Prevent macOS WKWebView / browser Back/Forward navigation on Backspace, Alt+Arrows, Cmd+[ / ], or Cmd+Arrows in Studio/Editor.
      if (
        isDeleteKey(event) ||
        ((event.metaKey || event.ctrlKey) && (event.key === '[' || event.key === ']')) ||
        (event.altKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) ||
        ((page === 'Video Editor' || page === 'Studio' || page === 'Workshop') && (event.metaKey || event.ctrlKey) && (event.key === 'ArrowLeft' || event.key === 'ArrowRight'))
      ) {
        event.preventDefault();
      }
    };
    // Timeline shortcuts run at window capture first. Block WebKit navigation
    // before a read-only prompt or source player can swallow the bubbling event.
    const guardDelete = (event: KeyboardEvent) => {
      if (isDeleteKey(event)) preventAccidentalBrowserNav(event);
    };
    document.addEventListener('keydown', guardDelete, true);
    window.addEventListener('keydown', preventAccidentalBrowserNav);
    return () => {
      document.removeEventListener('keydown', guardDelete, true);
      window.removeEventListener('keydown', preventAccidentalBrowserNav);
    };
  }, [page]);
  useEffect(() => {
    if (phoneLayout) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.keyCode===229) return;
      if (bindingFromEvent(event)==='Mod+Backslash') {
        if (agent.host.blocked()) return;
        event.preventDefault();
        if(!event.repeat)toggleSidebar();
      } else if (event.key === 'Escape' && sidebarOverlayOpen) {
        setSidebarOverlayOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phoneLayout, isFocusWorkspace, sidebarOverlayOpen]);

  // Hidden panels stay mounted to preserve work. Only the visible panel is
  // connected to the AgentContext and can offer actions or receive commands.
  const [agentTarget,setAgentTarget]=useState<Destination>();
  const [productionSoundDraft,setProductionSoundDraft]=useState<ProductionSoundDraft>();
  const [productionMotionDraft,setProductionMotionDraft]=useState<MotionHandoffDraft>();
  const openCinema=(id:string,draft:ProductionHandoff)=>{
    if(currentProjectIdRef.current!==id||draft.area!=='video')throw Error('Project changed. Review the source again.');
    if(runningWorkspace(workspacePage('video')))throw Error('Finish the current generation before opening a production draft.');
    resetCreation('video');activateSection('video');
    setPage(workspacePage('video'));lastSubmissionRef.current=null;
    updateCreation('video',current=>({...current,model:draft.model,workflow:draft.workflow,remix:draft.remix}));
  };
  const [productionBloodshot,setProductionBloodshot]=useState<{proposal:ProductionMediaProposal;projectId:string;jobId:string}>();
  useEffect(()=>{
    setProductionSoundDraft(old=>old?.projectId===currentProjectId?old:undefined);
    setProductionMotionDraft(old=>old?.projectId===currentProjectId?old:undefined);
    setProductionBloodshot(old=>old?.projectId===currentProjectId?old:undefined);
  },[currentProjectId]);
  const actions:Actions={
    settings:()=>openSettings('general'),
    shortcuts:()=>{setShortcutArea('agent');openSettings('shortcuts');},
    showActivity:()=>openPane('right'),
  };
  for(const id of Object.keys(destinations) as Destination[]){
    const target=destinations[id];
    const studio=['goStory','goReferences','goScenes'].includes(id);
    const workshop=['goDraft','goBoard','goCamera','goProduction'].includes(id);
    const editor=id==='goEditing'||id==='goShooting';
    if((studio||workshop||editor)&&(!currentProjectId||!historyLoaded||loadedProjectId!==currentProjectId))continue;
    if(target===page)continue;
    actions[id]=()=>{
      setAgentTarget(studio||workshop||editor?id:undefined);
      navigateWorkspace(workshop?'Workshop':studio?'Studio':editor?'Video Editor':target as WorkspacePage);
    };
  }
  const menuBlocked=!!(help||settingsPage||projectDialog||frameGrabber||transferImage||agentTarget||inspected||productionBloodshot||productionSoundDraft||productionMotionDraft);
  async function handoffProduction(proposal:ProductionMediaProposal,stillCurrent:()=>boolean,jobId:string):Promise<string|undefined>{
    const id=currentProjectId;
    if(!id||proposal.projectId!==id||loadedProjectId!==id||!historyLoaded||!stillCurrent())
      return ui('The project changed. Review the production proposal again.');
    if(isCreateTaskPending)return ui('Finish the current generation before opening a production draft.');
    try{
      // Only read the existing library and Model Manager APIs for the current
      // project. The model's proposal never supplies a route, path or URL.
      const signal=AbortSignal.timeout(5000);
      const get=async(route:string)=>{
        const response=await fetch(route,{signal,cache:'no-store',headers:{'X-MediaKie-Workshop':'1'}});
        if(!response.ok)throw Error('Could not open the production draft. Check the project and model settings.');
        return response.json();
      };
      const base='/api/projects/'+encodeURIComponent(id);
      const [library,job]=await Promise.all([get(base+'/production'),get(base+'/workshop-agent/jobs/'+encodeURIComponent(jobId))]);
      if(job?.state!=='done'||!job.production||JSON.stringify(job.reply?.productionProposal)!==JSON.stringify(proposal))
        return ui('Review the production proposal again.');
      if(!stillCurrent()||currentProjectIdRef.current!==id)return ui('The project changed. Review the production proposal again.');
      if(proposal.mediaKind==='sound'||proposal.mediaKind==='motion'){
        if(proposal.mediaKind==='sound')setProductionSoundDraft(prepareProductionSoundHandoff(proposal,id,library));
        else{
          const draft=prepareMotionHandoff(proposal,id,library);
          const {authorRows}=await import('./models/motionComposition');
          const rows=await authorRows(draft.rows,library.studio?.sequence.fps??24);
          if(!stillCurrent()||currentProjectIdRef.current!==id)return ui('The project changed. Review the production proposal again.');
          setProductionMotionDraft({...draft,rows,receipt:{jobId,proposal}});
        }
        setAgentTarget(undefined);navigateWorkspace('Video Editor');return;
      }
      if(proposal.mediaKind==='3d'){
        const study=prepareStudy(proposal,id,library);
        if(!study&&!prepareBloodshotDraft(proposal,id,library))return ui('Review the production proposal again.');
        const status=await get(base+'/production/bloodshot/status');
        if(!stillCurrent()||currentProjectIdRef.current!==id)return ui('The project changed. Review the production proposal again.');
        if(status?.available!==true||study&&!status.studies)return ui('Bloodshot runtime is not available on this computer.');
        setProductionBloodshot({proposal,projectId:id,jobId});return;
      }
      const manager=await get('/api/model-manager');
      if(!stillCurrent()||currentProjectIdRef.current!==id)return ui('The project changed. Review the production proposal again.');
      if(!Array.isArray(manager?.disabledIds)||manager.disabledIds.some((v:unknown)=>typeof v!=='string'))
        return ui('Could not open the production draft. Check the project and model settings.');
      const area=proposal.mediaKind==='voice'?'audio':proposal.mediaKind;
      const preferred=creationSections.includes(area as StudioSection)?resolveModel(creations[area as StudioSection].model)?.logicalId:undefined;
      const draft=prepareProductionHandoff(proposal,id,library,enabledModels(manager.disabledIds),preferred);
      if(draft.area==='video'&&draft.remix.settings.reference_video_urls?.length){
        const clip=library.assets.find(a=>a.id===proposal.assetIds[0]);
        await verifySceneReference(id,library.revision,clip,'reference');
        if(!stillCurrent()||currentProjectIdRef.current!==id)return ui('The project changed. Review the production proposal again.');
      }
      if(runningWorkspace(workspacePage(draft.area)))return ui('Finish the current generation before opening a production draft.');
      if(!stillCurrent())return ui('The project changed. Review the production proposal again.');
      // Explicit Review in Create click: replace only the editable composer
      // draft, not a saved asset or timeline, and do not change model prefs.
      resetCreation(draft.area);activateSection(draft.area);
      setPage(workspacePage(draft.area));lastSubmissionRef.current=null;
      updateCreation(draft.area,current=>({...current,model:draft.model,workflow:draft.workflow,remix:draft.remix}));
    }catch(e){return ui(productionHandoffError(e));}
  }
  const agent=useAgentHost({
    area:page,projectId:currentProjectId||'',projectName:currentProject?.name||'',actions,productionHandoff:handoffProduction,
    blocked:menuBlocked,
    revision:[loadedProjectId,historyLoaded,isCreateTaskPending],
  });

  const newProject=()=>setProjectDialog({mode:'create',name:`Project ${projects.length+1}`});
  const {nativeMenu,publishEditor}=useStudioMenu({
    ...actions,
    newProject,
    sidebar:toggleSidebar,
    appearance:()=>setTheme(theme==='dark'?'light':'dark'),
    agent:()=>void agent.host.toggle(),
    shortcuts:()=>{
      setShortcutArea(agent.host.area()==='Camera Lab'?'camera':page==='Video Editor'?'editor':'agent');
      openSettings('shortcuts');
    },
    manual:()=>openHelp(),
    projectGuides:()=>openHelp('projectGuides'),
    searchManual:()=>openHelp('searchManual'),
  },theme,menuBlocked,agent.host.blocked);

  const creationLinks = [
    {id:'Image', icon:ImageIcon, hint:ui('Explore a visual idea, edit or build a reference.')},
    {id:'Video', icon:Film, hint:ui('Bring a scene or still image to life.')},
    {id:'Explainer Video',icon:Clapperboard,hint:ui('Turn a brief into an animated explanation.')},
    {id:'3D Video',icon:Box,hint:ui('Direct a 3D scene and render a clip.')},
    {id:'Audio', icon:AudioLines, hint:ui('Turn a script into directed speech.')},
    {id:'Music', icon:Music2, hint:ui('Create a song or transcribe a recording into ABC and MIDI.')},
    {id:'3D', icon:Box, hint:ui('Generate a 3D model from photos or texture a GLB mesh.')},
  ] as const;
  const themeButton = <ThemeButton theme={theme} onChange={setTheme}/>;
  const navGroups: Array<{ label?: string; items: Array<{ id: WorkspacePage | 'Settings' | 'Help'; icon: React.ComponentType<{ className?: string }> }> }> = [
    {
      items: [{ id: 'Home', icon: Home }],
    },
    {
      label: 'Create',
      items: [...creationLinks],
    },
    {
      label: 'Studio & Edit',
      items: [
        { id: 'Workshop', icon: Aperture },
        { id: 'Studio', icon: Clapperboard },
        { id: 'Video Editor', icon: Scissors },
        { id: 'Image Editor', icon: Paintbrush },
        { id: 'Layers', icon: LayersIcon },
      ],
    },
    {
      label: 'Assets',
      items: [
        { id: 'Library', icon: FolderKanban },
        { id: 'Projects', icon: FolderOpen },
      ],
    },
    {
      items: [{ id: 'Help', icon: BookOpen }, { id: 'Settings', icon: SettingsIcon }],
    },
  ];
  const activeJobCount = logs.filter((l) => l.status === 'generating').length;

  return (
    <EditorMenuContext.Provider value={publishEditor}>
    <NavigationOverlayContext.Provider value={showDesktopSidebar&&isFocusWorkspace}>
    <AgentContext.Provider value={agent.host}>
    <CinemaReview.Provider value={{models:availableModels,open:openCinema}}>
    {agent.error}
    <div data-testid="app-shell" data-native-menu={nativeMenu} data-mobile-layout={phoneLayout?'true':'false'} className={'flex bg-neutral-950 text-neutral-100 font-sans overflow-hidden '+(phoneLayout?'mobile-app flex-col':'h-screen')}>
      {phoneLayout&&<MobileNavigation onHelp={()=>openHelp()} themeButton={themeButton} page={page} projectName={currentProject?.name||ui('Creative workspace')} version={appVersion} credits={creditError?'—':String(credits??(isLoadingCredits?'…':'—'))} activeJobs={activeJobCount} onNavigate={navigateWorkspace} onSettings={()=>openSettings('general')} updates={catalogPending} onUpdates={()=>openSettings('models')} onActivity={()=>openPane('right')} onRefreshCredits={fetchCredits}/>}
      {!phoneLayout && isFocusWorkspace && sidebarOverlayOpen && (
        <button
          type="button"
          aria-label={ui('Close navigation sidebar')}
          onClick={() => setSidebarOverlayOpen(false)}
          className="fixed inset-0 z-30 bg-black/50 backdrop-blur-[1px]"
        />
      )}
      {showDesktopSidebar && (
        <aside
          aria-label={ui('Sidebar navigation')}
          className="studio-nav" data-rail={isRailSidebar} data-overlay={isFocusWorkspace}
        >
          <div className="studio-nav-head">
            {!isRailSidebar && <span>Kai Media Studio</span>}
            <button type="button" onClick={toggleSidebar} data-testid="toggle-sidebar"
              aria-label={isFocusWorkspace ? ui('Close navigation sidebar') : isRailSidebar ? ui('Expand sidebar') : ui('Collapse sidebar')}
              {...shortcutHint(['Mod+Backslash'],ui('Main Menu'))}>
              {isRailSidebar ? <PanelLeftOpen size={17}/> : <PanelLeftClose size={17}/>}
            </button>
          </div>
          <nav aria-label={ui('Workspaces')} className="studio-scroll">
            {navGroups.map((group, groupIdx) => (
              <div key={group.label || groupIdx} role="group" aria-label={group.label && ui(group.label)}>
                {group.items.map(({id:item, icon:Icon})=>{
                  const running = runningWorkspace(item);
                  const open = visited.has(item as WorkspacePage) && page!==item;
                  const status = running ? ui('Generating') : open ? ui('Workspace open') : '';
                  const hint = status;
                  return (
                    <React.Fragment key={item}>
                    {item==='Settings'&&<button type="button" data-testid="open-updates"
                      aria-label={ui('Updates')+(catalogPending?' · '+catalogPending+' '+ui('Notifications'):'')}
                      data-tip={ui('Model & engine updates')+(catalogPending?' · '+ui('Notifications')+' '+catalogPending:'')}
                      onClick={()=>{setSidebarOverlayOpen(false);openSettings('models');}}>
                      <Bell className="studio-nav-icon" aria-hidden="true"/>
                      <span className={isRailSidebar?'sr-only':'truncate'}>{ui('Updates')}</span>
                      {!!catalogPending&&<span aria-hidden="true" className="studio-pending">{catalogPending}</span>}
                    </button>}
                    <button type="button" data-workspace-page={item}
                      aria-current={page===item ? 'page' : undefined} aria-description={hint || undefined}
                      data-tip={hint ? ui(item)+' · '+hint : isRailSidebar ? ui(item) : undefined}
                      onClick={()=>{
                        if(item==='Help') {openHelp();return;}
                        if(item==='Settings') {
                          setSidebarOverlayOpen(false);
                          openSettings('general');
                          return;
                        }
                        navigateWorkspace(item);
                      }}>
                      <Icon className="studio-nav-icon" aria-hidden="true"/>
                      <span className={isRailSidebar ? 'sr-only' : 'truncate'}>{ui(item)}</span>
                      {running && <i className="studio-running" aria-hidden="true"/>}
                    </button>
                    </React.Fragment>
                  );
                })}
              </div>
            ))}
          </nav>
          <div className="studio-nav-footer">
            <button type="button" className="studio-version" aria-label={ui('Application version')}
              data-tip={ui('Version and server status')+' · v'+appVersion}
              onClick={()=>openSettings('general')}>v{appVersion}</button>
            <button type="button" onClick={()=>openPane('right')} aria-label={ui('Activity')}
              data-tip={ui('Activity Log ·')+' '+activeJobCount+' '+ui('running')}>
              <Activity size={17}/>{hasGeneratingLogs && <i className="studio-running" aria-hidden="true"/>}
            </button>
            <button type="button" onClick={fetchCredits} aria-label={ui('Refresh Kie credit balance')}
              data-tip={ui(creditError) || (credits!=null?ui('{0} cr',credits)+' · ':'')+ui('Refresh Kie credit balance')}>
              <Wallet size={17}/>
            </button>
            {!nativeMenu&&themeButton}
          </div>
        </aside>
      )}
      {leftPaneOpen && <ModelBrowser modality={creationSection(page)} initialWorkflow={workflow} hasReference={!!sourceAsset} onClose={()=>closePane('left')} onSelect={chooseModelFromPicker}/>}
      {/* Main Workspace */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-neutral-950 relative" data-testid="main-workspace">
        {!phoneLayout && (!isFocusWorkspace || !currentProjectId || loadedProjectId !== currentProjectId || !historyLoaded) && (
          <div className="studio-topbar flex h-11 shrink-0 items-center justify-between gap-3 border-b border-neutral-800/80 bg-neutral-900/40 px-3">
            <div className="flex min-w-0 items-center gap-2">
              {(!showDesktopSidebar || isFocusWorkspace) && (
                <button
                  type="button"
                  onClick={toggleSidebar}
                  aria-label={ui('Toggle navigation sidebar')}
                  {...shortcutHint(['Mod+Backslash'],ui('Main Menu'))}
                  className="inline-flex h-7 items-center gap-1.5 rounded-md border border-neutral-800 bg-neutral-900 px-2 text-xs text-neutral-300 hover:bg-neutral-800 hover:text-white"
                >
                  <PanelLeftOpen className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{ui('Menu')}</span>
                </button>
              )}
              <div className="flex items-center gap-1.5 rounded-lg border border-neutral-800/90 bg-neutral-900/80 px-2 py-1">
                <FolderOpen className="h-3.5 w-3.5 shrink-0 text-violet-300" />
                <select
                  aria-label={ui('Current project')}
                  value={currentProjectId || ''}
                  onChange={(event) => setCurrentProjectId(event.target.value || null)}
                  className="max-w-[180px] truncate bg-transparent text-xs font-medium text-neutral-200 focus:outline-none"
                >
                  <option value="">{ui('No project open')}</option>
                  {projects.map((project) => (
                    <option key={project.id} value={project.id} className="bg-neutral-900">
                      {project.name}
                    </option>
                  ))}
                </select>
                {!nativeMenu&&<button
                  type="button"
                  onClick={newProject}
                  data-tip={ui('New project')}
                  aria-label={ui('Create new project')}
                  className="grid h-5 w-5 place-items-center rounded text-neutral-400 hover:bg-neutral-800 hover:text-violet-200"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>}
              </div>
              <span className="hidden text-xs text-neutral-500 sm:inline">/</span>
              <span className="hidden truncate text-xs font-medium text-neutral-300 sm:inline">{ui(page)}</span>
            </div>
            <div className="flex items-center gap-2">
              <CreditBalanceButton className="hidden md:inline-flex" credits={credits} isLoadingCredits={isLoadingCredits}
                creditError={creditError} onRefreshCredits={fetchCredits}/>
              <button
                type="button"
                onClick={() => openPane('right')}
                data-tip={ui('Activity Log ·')+' '+activeJobCount+' '+ui('running')}
                data-ui-role="open-activity-drawer" aria-label={ui('Open activity drawer')}
                className="inline-flex items-center gap-1.5 rounded-md border border-neutral-800 bg-neutral-900/70 px-2.5 py-1 text-xs text-neutral-300 hover:bg-neutral-800"
              >
                <Activity size={16}/>
                <span className="tabular-nums">{activeJobCount>99?'99+':activeJobCount}</span>
              </button>
              <AgentButton/>
              {!nativeMenu&&<button
                type="button"
                onClick={() => openSettings('general')}
                aria-label={ui('Open settings')}
                data-tip={ui('Settings')}
                className="grid h-7 w-7 place-items-center rounded-md border border-neutral-800 bg-neutral-900/70 text-neutral-400 hover:bg-neutral-800 hover:text-neutral-100"
              >
                <SettingsIcon className="h-3.5 w-3.5" />
              </button>}
            </div>
          </div>
        )}
        {(['Explainer Video','3D Video'] as const).map(kind=>visited.has(kind)&&
          <WorkspacePanel name={kind} key={kind+':'+currentProjectId} active={page===kind}>
            {currentProjectId&&loadedProjectId===currentProjectId&&historyLoaded?
              <React.Suspense fallback={<p role="status">{ui('Loading…')}</p>}>
                <VideoCanvas kind={kind} active={page===kind} projectId={currentProjectId} logs={logs}
                  generate={(prompt,i,v,params)=>handleGenerate(prompt,i,v,params,undefined,undefined,kind)}/>
              </React.Suspense>:<p className="p-4">{ui(currentProjectId?'Loading…':'Open a project to use its library.')}</p>}
          </WorkspacePanel>)}
        {visited.has('Image Editor') && currentProjectId&&loadedProjectId===currentProjectId && <WorkspacePanel key={currentProjectId+':'+imageEditorRevision} name="Image Editor" active={page==='Image Editor'}><ImageEditor preserveDraft projectId={currentProjectId} logs={logs} onGenerate={(p,i,v,params)=>handleGenerate(p,i,v,params,undefined,undefined,'Image Editor')} isSubmitting={isCreateTaskPending} initialSource={editImage}/></WorkspacePanel>}
        {(visited.has('Video Editor')||visited.has('Studio')||visited.has('Workshop')) && currentProjectId&&loadedProjectId===currentProjectId&&historyLoaded && <WorkspacePanel key={'production:'+currentProjectId} name="Production" active={page==='Studio'||page==='Video Editor'||page==='Workshop'}><ProductionStudio soundDraft={productionSoundDraft?.projectId===currentProjectId?productionSoundDraft:undefined} consumeSoundDraft={()=>setProductionSoundDraft(old=>old?.id===productionSoundDraft?.id?undefined:old)} motionHandoff={productionMotionDraft?.projectId===currentProjectId?productionMotionDraft:undefined} consumeMotionHandoff={()=>setProductionMotionDraft(old=>old?.proposalId===productionMotionDraft?.proposalId?undefined:old)} onImageTo3D={url=>setTransferImage({url,role:'3d'})} agentTarget={agentTarget} consumeAgentTarget={()=>setAgentTarget(undefined)} sketchInput={sketchInput?.projectId===currentProjectId?sketchInput.ids:undefined} clearSketchInput={()=>setSketchInput(undefined)} workshopPage={page==='Workshop'} onWorkspace={navigateWorkspace} onOpenShortcuts={(area='editor')=>{setShortcutArea(area);openSettings('shortcuts');}} active={page==='Studio'||page==='Video Editor'||page==='Workshop'} projectId={currentProjectId} logs={logs} onHistoryChanged={syncServerHistory} onGenerate={(p,i,v,params)=>handleGenerate(p,i,v,params,undefined,undefined,page==='Video Editor'?'Video Editor':'Studio')} editOnly={page==='Video Editor'} appBar={!phoneLayout?{projects,currentProjectId,onSelectProject:setCurrentProjectId,nativeMenu,onNewProject:newProject,onToggleSidebar:toggleSidebar,updateButton:isFocusWorkspace&&!showDesktopSidebar?<button type="button" data-testid="open-updates" className="relative inline-flex h-8 min-w-8 shrink-0 items-center justify-center rounded-lg" onClick={()=>openSettings('models')} aria-label={ui('Updates')+' · '+catalogPending} data-tip={ui('Model & engine updates')+' · '+catalogPending}><Bell size={16}/>{!!catalogPending&&<span aria-hidden="true" className="studio-pending absolute -right-1 -top-1">{catalogPending}</span>}</button>:undefined,themeButton,credits,isLoadingCredits,creditError,onRefreshCredits:fetchCredits,activeJobCount,hasGeneratingLogs,onOpenActivity:()=>openPane('right'),onOpenSettings:()=>openSettings('general')}:undefined}/></WorkspacePanel>}
        {visited.has('Layers') && currentProjectId&&loadedProjectId===currentProjectId && <WorkspacePanel key={'layers:'+currentProjectId} name="Layers" active={page==='Layers'}><LayerEditor preserveDraft projectId={currentProjectId} logs={logs} onGenerate={(p,i,v,params)=>handleGenerate(p,i,v,params,undefined,undefined,'Layers')} isSubmitting={isCreateTaskPending}/></WorkspacePanel>}
        {['Image Editor','Video Editor','Layers','Studio','Workshop'].includes(page)&&(!currentProjectId||loadedProjectId!==currentProjectId||((page==='Studio'||page==='Video Editor'||page==='Workshop')&&!historyLoaded))&&<p className="p-5">{currentProjectId?ui('Loading project…'):ui('Open a project to use this editor.')}</p>}
        {['Home','Library','Projects'].includes(page) && <div data-testid="collection-page" data-collection={page} className="studio-scroll overflow-y-auto overflow-x-hidden min-h-0 flex-1 p-4 sm:p-6">
          {page!=='Projects' && <h1 className="collection-heading">{page === 'Home' ? ui('What will you create today?') : ui(page)}</h1>}
          {page === 'Home' && <>
            <div className="home-create">
              {creationLinks.map(({id,icon:Icon,hint})=><button key={id} type="button"
                data-tip={hint} aria-description={hint} onClick={()=>navigateWorkspace(id)}>
                <Icon size={22} aria-hidden="true"/>
                <span><span className="sr-only">{visited.has(id)?ui('Resume'):ui('Create')} </span>{ui(id)}</span>
              </button>)}
            </div>
            <section className="home-projects">
              <div className="home-section">
                <h2>{ui('Your projects')}</h2>
                <button type="button" data-tip="" aria-label={ui('Manage · Import / Export →')} onClick={()=>navigateWorkspace('Projects')}>
                  <FolderOpen size={17}/>
                </button>
                <button type="button" data-tip="" aria-label={ui('New project')} onClick={()=>setProjectDialog({mode:'create',name:'New project'})}>
                  <Plus size={18}/>
                </button>
              </div>
              <div className="home-project-list">
                {projects.map(p=><button type="button" key={p.id} aria-pressed={p.id===currentProjectId}
                  onClick={()=>setCurrentProjectId(p.id)}>{p.name}</button>)}
              </div>
            </section>
          </>}
          {page==='Projects'&&<ProjectManager projects={projects} current={currentProjectId||''}
            create={()=>setProjectDialog({mode:'create',name:'New project'})}
            open={id=>{setCurrentProjectId(id);navigateWorkspace('Home');}}
            rename={project=>setProjectDialog({mode:'rename',name:project.name,projectId:project.id})}
            backup={handleExportProject} clear={handleClearProject}
            consolidated={async id=>{
              if(currentProjectIdRef.current===id)setMediaRevision(v=>v+1);
              await refreshProjects();
            }}
            changed={async(id,removed)=>{
            const next=await refreshProjects();
            if(removed&&currentProjectIdRef.current!==id)return;
            if(removed&&id==='default'){window.location.reload();return;}
            setCurrentProjectId(removed?next.projects.find((p:Project)=>p.id!==id)?.id||'default':id);
          }}/>}
          {page === 'Library' && <>{currentProjectId && loadedProjectId === currentProjectId && historyLoaded ? <div key={currentProjectId}><ProductionLibrary projectName={currentProject?.name} onSketch={ids=>{setSketchInput({projectId:currentProjectId,ids});navigateWorkspace('Workshop')}} onRemix={remixResult} onRegenerate={restoreGeneration} projectId={currentProjectId} logs={logs} onUse={useProductionAsset} onUseVideoFrame={handleGrabVideoFrame} onHistoryChanged={syncServerHistory}/></div> : <p className="text-neutral-500">{currentProjectId ? ui('Loading project…') : ui('Open a project to use its library.')}</p>}</>}
          {page === 'Home' && logs.length>0 && <><div className="home-section"><h2>{ui('Recent generations')}</h2></div><LibraryGallery projectId={currentProjectId || 'default'} onRemix={remixResult} onRegenerate={restoreGeneration} logs={logs} onInspect={log=>setInspected(log)} onAnimate={log=>animateImage(log)} onReference={log=>animateImage(log,true)} onDelete={handleDeleteLogs} onExport={handleExportLogs}/></>}
        </div>}
        {creationSections.map(area=>{
          const draft=creations[area], areaPage=workspacePage(area), active=page===areaPage;
          if(!visited.has(areaPage))return null;
          const latest=logs.find(log=>log.id===draft.activeLogId);
          return <WorkspacePanel key={area+':'+currentProjectId+':'+draft.revision} name={areaPage} active={active}>
          {area==='audio'&&!isDec28Model(draft.model.id)?<AudioWorkspace onChooseModel={m=>chooseModelFromPicker(m,'text-to-speech')} phoneLayout={phoneLayout} remix={draft.remix} projectId={currentProjectId} creditBalance={credits} model={draft.model} latestLog={latest} isSubmitting={isCreateTaskPending} onGenerate={(p,i,v,params)=>handleGenerate(p,i,v,params,draft.model,draft.revision)} onOpenModelPane={()=>openPane('left')} onOpenActivityPane={()=>openPane('right')} onStartNew={()=>resetCreation(area)}/>:<MediaWorkspace
          projectId={currentProjectId}
          projectLogs={logs}
          onEditSegment={(taskId,index) => {
            const model = availableModels.find(item => item.id === 'grok-imagine-image-2-0/segment-edit');
            if (!model) return;
            resetCreation('image');selectModel(model);setPage('Image');
            setRemix({id:createLocalId(),prompt:'',settings:{task_id:taskId,mask_indexs:index}});
          }}
          onUseVideoFrame={handleGrabVideoFrame}
          onRemix={remixResult} onRegenerate={restoreGeneration}
          onUseImage={url=>setTransferImage({url})}
          onEditImage={openImageEditor}
          workflow={draft.workflow}
          creditBalance={credits}
          onWorkflowChange={chooseWorkflow}
          selectedModel={draft.model}
          autoplayVideos={active&&autoplayVideos}
          visible={active} workspaceKey={area}
          onGenerate={(p,i,v,params)=>handleGenerate(p,i,v,params,draft.model,draft.revision)}
          isSubmitting={isCreateTaskPending}
          latestLog={latest}
          sourceAsset={draft.source}
          isCompactLayout={isCompactLayout} phoneLayout={phoneLayout}
          onOpenModelPane={()=>openPane('left')}
          onSelectModel={chooseModelFromPicker}
          onOpenActivityPane={()=>openPane('right')}
          onRevealFile={handleRevealFile}
          remix={draft.remix}
          onRemixApplied={id=>updateCreation(area,current=>current.remix?.id===id?{...current,remix:null}:current)}
          onInspect={()=>latest&&setInspected(latest)}
          onInspectLog={setInspected}
          onTranscribeMusic={transcribeSong}
          onStartNew={()=>resetCreation(area)}
          />}</WorkspacePanel>;
        })}

      </div>

      {rightPaneOpen && <button onClick={()=>closePane('right')} className="fixed inset-0 z-30 bg-black/40" aria-label={ui('Close activity drawer')}/>}
      {/* Right Sidebar - Activity Log */}
      {rightPaneOpen ? (
        <div
          className={isCompactLayout
            ? 'fixed inset-y-0 right-0 z-40 flex shrink-0 flex-col border-l border-neutral-800 bg-neutral-900 shadow-2xl'
            : 'fixed inset-y-0 right-0 z-40 flex shrink-0 flex-col border-l border-neutral-800 bg-neutral-900 shadow-2xl'}
          style={{ width: phoneLayout?'100%':'min(90vw, 390px)' }} data-testid="activity-drawer"
        >
          <div className="p-4 border-b border-neutral-800 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => closePane('right')}
                className="grid h-8 w-8 shrink-0 place-items-center rounded-md text-neutral-500 transition hover:bg-neutral-800 hover:text-neutral-100"
                data-tip="" aria-label={ui('Collapse activity pane')}
              >
                <PanelRightClose className="h-4 w-4" />
              </button>
              <h2 className="min-w-0 flex-1 truncate font-medium text-sm text-neutral-400 uppercase tracking-wider">{ui('Activity Log')}</h2>
              <button
                onClick={() => setProjectDialog({ mode: 'create', name: `Project ${projects.length + 1}` })}
                className="h-8 w-8 rounded-md bg-indigo-500 text-white grid place-items-center hover:bg-indigo-400 transition-colors"
                data-tip="" aria-label={ui('New project')}
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
            <div className="rounded-lg border border-neutral-800 bg-neutral-950/60 p-3 space-y-2">
              <div className="flex items-center gap-2 text-xs text-neutral-500">
                <FolderOpen className="w-3.5 h-3.5 text-indigo-300" />
                <span>{ui('Project')}</span>
              </div>
              <select
                value={currentProjectId || ''}
                onChange={(event) => setCurrentProjectId(event.target.value || null)}
                className="w-full bg-neutral-950 border border-neutral-800 rounded-md px-2 py-2 text-sm text-neutral-100 focus:outline-none focus:border-indigo-500"
              >
                <option value="">{ui('No project open')}</option>
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-3 gap-2">
                <button
                  onClick={() => currentProject && setProjectDialog({ mode: 'rename', name: currentProject.name, projectId: currentProject.id })}
                  disabled={!currentProject}
                  className="h-8 rounded-md border border-neutral-800 text-neutral-400 hover:bg-neutral-800 hover:text-neutral-100 disabled:opacity-40 disabled:hover:bg-transparent"
                  data-tip="" aria-label={ui('Rename project')}
                >
                  <Edit3 className="w-3.5 h-3.5 mx-auto" />
                </button>
                <button
                  onClick={() => handleClearProject()}
                  disabled={!currentProject || logs.length === 0}
                  className="h-8 rounded-md border border-neutral-800 text-neutral-400 hover:bg-red-500/10 hover:text-red-300 disabled:opacity-40 disabled:hover:bg-transparent"
                  data-tip="" aria-label={ui('Clear generations and unused generated files')}
                >
                  <Trash2 className="w-3.5 h-3.5 mx-auto" />
                </button>
                <button
                  onClick={handleCloseProject}
                  disabled={!currentProject}
                  className="h-8 rounded-md border border-neutral-800 text-neutral-400 hover:bg-neutral-800 hover:text-neutral-100 disabled:opacity-40 disabled:hover:bg-transparent"
                  data-tip="" aria-label={ui('Close project')}
                >
                  <X className="w-3.5 h-3.5 mx-auto" />
                </button>
              </div>
            </div>
          </div>
          {historySaveError && (
            <div className="mx-4 mt-3 flex items-start gap-2 rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-2 text-xs text-red-300" role="alert">
              <span className="min-w-0 flex-1">{ui(historySaveError)}</span>
              <button
                type="button"
                onClick={() => {
                  setHistorySaveError('');
                  setHistoryRetryToken((value) => value + 1);
                }}
                className="shrink-0 font-medium text-red-200 underline underline-offset-2 hover:text-white"
              >
                {ui('Retry')}
              </button>
            </div>
          )}
          <div className="flex-1 overflow-y-auto">
            {currentProject ? (
              <ActivityLog
                logs={logs}
                activeLogId={activeLog?.id}
                autoplayVideos={autoplayVideos}
                onSelectLog={id=>{const log=logs.find(l=>l.id===id);if(!log)return;const owner=creationSections.find(area=>creations[area].activeLogId===id);const editor=Object.keys(editorJobs).find(key=>editorJobs[key as WorkspacePage]===id) as WorkspacePage|undefined;if(log.type==='archive')setInspected(log);else if(owner)setPage(workspacePage(owner));else if(editor)setPage(editor);else setInspected(log);setRightPaneOpen(false);}}
                onUseAsSource={useAsSource}
                onGrabVideoFrame={handleGrabVideoFrame}
                onRevealFile={handleRevealFile}
                onDeleteLog={handleDeleteLog}
                onCancelLog={handleStopTracking}
                onResumeLog={resumeTask}
              />
            ) : (
              <div className="p-8 text-center text-sm text-neutral-500">
                {ui('Open or create a project to view activity.')}
              </div>
            )}
          </div>
        </div>
      ) : null}

      {projectDialog && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-6">
          <form
            onSubmit={handleProjectDialogSubmit}
            className="w-full max-w-sm rounded-xl border border-neutral-800 bg-neutral-950 shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-neutral-800 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-neutral-100">
                  {projectDialog.mode === 'create' ? ui('New Project') : ui('Rename Project')}
                </h3>
                <p className="text-xs text-neutral-500 mt-1">{ui('Project logs and library media stay separate.')}</p>
              </div>
              <button
                type="button"
                onClick={() => setProjectDialog(null)}
                className="p-2 rounded-md text-neutral-500 hover:text-white hover:bg-neutral-800"
                title={ui('Close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <label className="space-y-2 block">
                <span className="text-xs font-semibold uppercase tracking-wider text-neutral-500">{ui('Project Name')}</span>
                <input
                  autoFocus
                  value={projectDialog.name}
                  onChange={(event) => setProjectDialog((current) => current ? { ...current, name: event.target.value } : current)}
                  className="w-full rounded-lg border border-neutral-800 bg-neutral-950 px-3 py-2 text-sm text-neutral-100 focus:outline-none focus:border-indigo-500"
                  placeholder={ui('Untitled Project')}
                />
              </label>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setProjectDialog(null)}
                  className="px-4 py-2 rounded-lg border border-neutral-800 text-sm text-neutral-400 hover:bg-neutral-900 hover:text-neutral-200"
                >
                  {ui('Cancel')}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-indigo-500 text-sm font-medium text-white hover:bg-indigo-400"
                >
                  {projectDialog.mode === 'create' ? ui('Create') : ui('Save')}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {inspected && <div className="fixed inset-0 z-50 bg-black/90 flex flex-col p-5" role="dialog" aria-modal="true" data-ui-role="result-inspector" aria-label={ui('Result inspector')} onKeyDown={e=>{if(e.key==='Escape')setInspected(null);}}>
        <div className="flex justify-between items-center mb-3"><h2>{inspected.modelName}</h2><button autoFocus onClick={()=>setInspected(null)} aria-label={ui('Close result inspector')}>{ui('✕ Close')}</button></div>
        <div className="min-h-0 flex-1 flex justify-center items-center">{inspected.status==='success'&&isScoreModel(inspected.modelId)?<MusicScoreResult key={inspected.id} log={inspected}/>:inspected.mediaUrl ? inspected.type==='video'?<video ref={inspectorVideoRef} controls playsInline src={inspected.mediaUrl} className="max-h-full max-w-full"/>:inspected.type==='audio'?<audio controls src={inspected.mediaUrl} className="w-full max-w-2xl"/>:inspected.type==='archive'?<Seed3dPreview url={inspected.mediaUrl} format={inspected.settingsSnapshot?.file_format} storageError={inspected.resultStorageError}/>:<img src={inspected.mediaUrl} alt={inspected.prompt} className="max-h-full max-w-full object-contain"/>:<p>{inspected.error || ui('Generation in progress')}</p>}</div>
        <p className="text-sm text-neutral-400 my-3 inspected-prompt">{inspected.prompt}</p>
        <div className="flex gap-3 flex-wrap text-sm">
          {inspected.mediaUrl && inspected.type!=='text' && <a className="px-3 py-2 rounded bg-neutral-800 hover:bg-neutral-700" href={`/api/download?url=${encodeURIComponent(inspected.mediaUrl)}&filename=${inspected.id}.${inspected.type==='video'?'mp4':inspected.type==='audio'?'mp3':inspected.type==='archive'?'zip':'png'}`}>{ui('Download')}</a>}
          {inspected.mediaUrl && <RevealInFinder url={inspected.mediaUrl} projectId={currentProjectId || 'default'} className="inline-flex items-center gap-1.5 rounded bg-neutral-800 px-3 py-2 text-neutral-200 hover:bg-neutral-700" />}
          {inspected.status==='success'&&inspected.type==='audio'&&inspected.mediaUrl&&modelForGeneration(inspected)?.musicWorkflow==='text-to-music'&&<button className="px-3 py-2 rounded bg-violet-500/20 text-violet-200" onClick={()=>transcribeSong(inspected.mediaUrl!)}>{ui('Transcribe to score')}</button>}
          {(inspected.type!=='text'||isScoreModel(inspected.modelId))&&<button className="px-3 py-2 rounded bg-violet-500/20 text-violet-200" onClick={()=>restoreGeneration(inspected)}>{ui('Regenerate')}</button>}
          {inspected.status==='success'&&inspected.mediaUrl&&inspected.type==='image'&&<button className="rounded bg-violet-600 px-3 py-2" onClick={()=>remixResult(inspected,inspected.mediaUrl!,'image')}>{ui('Remix Image')}</button>}
          {inspected.status==='success'&&inspected.mediaUrl&&inspected.type==='video'&&<><button className="rounded bg-violet-600 px-3 py-2" onClick={()=>remixResult(inspected,inspected.mediaUrl!,'first',inspectorVideoRef.current)}>{ui('Remix Video · Start frame')}</button><button className="rounded bg-violet-500/20 px-3 py-2 text-violet-200" onClick={()=>remixResult(inspected,inspected.mediaUrl!,'reference',inspectorVideoRef.current)}>{ui('Remix Video · Reference')}</button></>}
          {!inspected.settingsSnapshot?.__recipeVersion&&<span className="self-center text-xs text-amber-300">{ui('Older generation: original references may be incomplete.')}</span>}
          {inspected.mediaUrl && inspected.type === 'video' && <button className="rounded bg-violet-500/20 px-3 py-2 text-violet-200" onClick={() => {inspectorVideoRef.current?.pause(); handleGrabVideoFrame(inspected.mediaUrl!, inspectorVideoRef.current?.currentTime || 0);}}>{ui('Use video frame…')}</button>}
          {inspected.mediaUrl && inspected.type==='image' && <button className="rounded bg-violet-500/20 px-3 py-2 text-violet-200" onClick={()=>openImageEditor(inspected.mediaUrl!)}>{ui('Edit selected area…')}</button>}
          {inspected.mediaUrl && inspected.type === 'image' && <button className="rounded bg-violet-500/20 px-3 py-2 text-violet-200" onClick={() => {setTransferImage({url: inspected.mediaUrl!}); setInspected(null);}}>{ui('Send image to model…')}</button>}
        </div>
      </div>}
      {showMobileQr && <MobileAccessModal onClose={() => setShowMobileQr(false)} />}
      <LanApprovalToast />
      {productionBloodshot&&productionBloodshot.projectId===currentProjectId&&<ProductionBloodshotDialog {...productionBloodshot} onClose={()=>setProductionBloodshot(undefined)} onSaved={()=>{notifyLibraryChanged(productionBloodshot.projectId);setMediaRevision(v=>v+1);}}/>}
      {help&&<ManualDialog request={help} onClose={()=>setHelp(null)}
        onImported={async()=>{await refreshProjects();}}
        onProjects={()=>{setHelp(null);navigateWorkspace('Projects');}}/>}
      <SettingsModal
        isOpen={!!settingsPage}
        initialTab={settingsPage??'general'}
        shortcutArea={settingsPage==='shortcuts'?shortcutArea:settingsPage&&agent.host.area()==='Camera Lab'?'camera':'editor'}
        autoplayVideos={autoplayVideos}
        theme={theme}
        onClose={() => openSettings(null)}
        onSaveSettings={(nextAutoplayVideos, nextTheme) => {
          setAutoplayVideos(nextAutoplayVideos);
          setTheme(nextTheme);
          fetchCredits();
        }}
      />

      {frameGrabber && <MediaSourcePicker projectId={currentProjectId} title={frameGrabber.remix?(frameGrabber.remix.role==='first'?ui('Remix Video · Start frame'):ui('Remix Video · Reference')):ui('Pick a video frame')} initialVideo={frameGrabber} onClose={() => setFrameGrabber(null)} onChoose={url => {const pending=frameGrabber.remix;setFrameGrabber(null);if(pending)applyResultRemix(pending.log,url,pending.role);else setTransferImage({url});}}/>}
      {transferImage && <ImageDestinationDialog url={transferImage.url} initialRole={transferImage.role} models={availableModels.filter(model => model.id !== decompositionModelId)} selectedModel={selectedModel} onClose={() => setTransferImage(null)} onChoose={(model, role) => {
        const target = imageDestination(model, role);
        if (!target) return;
        if(modelKey(model)!==modelKey(selectedModel)||target.workflow!==workflow)resetCreation(sectionForModel(model));
        selectModel(model, target.workflow); setPage(workspacePage(sectionForModel(model)));
        setSourceAsset({id: createLocalId(), type: 'image', url: transferImage.url, parameterKey: target.param?.key, imageRole: role, label: role,
          replaceInputs: role === '3d' || (isHappyWan(model.id)||model.id==='wan/3-0-video'||model.id==='wan/3-0-video-prime') && role === 'first'});
        updateCreation(sectionForModel(model),current=>({...current,activeLogId:null,remix:null}));
        setTransferImage(null); setInspected(null); setRightPaneOpen(false);
      }}/>}
    </div>
    </CinemaReview.Provider>
    </AgentContext.Provider>
    </NavigationOverlayContext.Provider>
    </EditorMenuContext.Provider>
  );
}
