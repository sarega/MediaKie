import {performanceDraftError} from '../models/performanceVideo';
import {museDraftError,museMedia,museVideoId} from '../models/museVideo';
import {useAgentTools,appendText} from './agent/agentBridge';
import {ui,uiDate} from '../i18n';
import {MusicScoreResult} from './MusicScoreResult';
import {VoiceModelSelect} from './VoiceControls';
import {isScoreModel} from '../models/music';
import {isDec28Model,isDec28Transcription,isDec28Tts,isAceSong,dec28DraftError,dec28UploadRule} from '../models/dec28';
import {MobilePanelTabs,type MobilePanel} from '../ui/mobile/MobilePanelTabs';
import type {ResultRemixRole} from '../models/resultRemix';
import {useWorkspaceText} from '../models/workspaceDraft';
import {sectionForModel} from '../models/preferences';
import {Seed3dPreview} from './Seed3dPreview';
import {isSeed3d,isKling45,seed3dMeshId,seedViews} from '../models/dec17';
import {isPixverse7,pixverse7Kind,pixverse7Media,pixverse7FileType} from '../models/pixverse7';
import {ToggleSwitch} from '../ui/ToggleSwitch';
import {isWan30,wan30MediaForWorkflow,wan30WorkflowInput} from '../models/wan30';
import {useModelManager,modelIsEnabled,enabledModels} from '../models/modelManager';
import {creditShortfall} from '../models/creditBalance';
import {happyWanFileType,happyWanKind,happyWanMedia,happyWanMediaForWorkflow,happyWanWorkflowInput,isHappyWan,restoreHappyWanFormat} from '../models/happywan';
import {modelVendor} from '../models/vendors';
import {draftPricing,pricingMediaMetadata,readMediaMetadata} from '../models/mediaMetadata';
import {veoTierIsRetired} from '../models/december';
import React, { useState, useRef, useEffect, useMemo } from 'react';
import { AIModel, GenerationLog, ModelParamConfig, estimateModelCredits } from '../types';
import { Images, Plus, SlidersHorizontal, AlertCircle, Sparkles, Upload, Download, FolderOpen, Loader2, Wallet, Link2, Copy, Search, Check, PanelLeftOpen, PanelRightOpen, PanelBottomClose, PanelBottomOpen, Maximize2 } from 'lucide-react';
import { cn } from '../lib/utils';
import { motion, AnimatePresence } from 'motion/react';
import {WORKFLOWS,firstImageParameter,supportsWorkflow,type Workflow} from '../models/workflows';
import { ComposerControls } from '../ui/composer/Controls';
import { MODEL_REGISTRY, compactParams, resolveModel, parametersFor, type RoutingPolicy, type ProviderId } from '../models/registry';
import { jsonRequest } from '../generation/client';
import {MediaSourcePicker} from './MediaSourcePicker';
import {MediaThumbnail} from './MediaThumbnail';
import {appendImageValues} from '../models/imageInputs';
import {freshDraft,remixDraft} from '../models/creationDraft';
import {applyNoMusicNegativePrompt,applySceneRulesToPrompt} from '../models/sceneRules';

interface Props {
  projectId: string | null;
  onUseVideoFrame: (url: string, time: number) => void;
  onUseImage: (url: string) => void;
  onRemix?: (log:GenerationLog,url:string,role:ResultRemixRole,video?:HTMLVideoElement|null)=>void;
  onRegenerate?: (log:GenerationLog)=>void;
  onEditImage?: (url:string)=>void;
  workflow:Workflow;
  creditBalance?:number|string|null;
  projectLogs?: GenerationLog[];
  onEditSegment?: (taskId:string,index:number) => void;
  onWorkflowChange:(workflow:Workflow)=>void;
  onInspect?: () => void;
  onInspectLog?: (log:GenerationLog)=>void;
  onTranscribeMusic?: (url:string)=>void;
  onStartNew?: () => void;
  visible?: boolean;
  workspaceKey?: string;
  remix?: {id:string;prompt:string;settings:Record<string,any>} | null;
  onRemixApplied?: (id:string)=>void;
  selectedModel: AIModel;
  autoplayVideos: boolean;
  onGenerate: (prompt: string, imageBase64?: string, videoBase64?: string, params?: Record<string, any>) => Promise<void>;
  isSubmitting: boolean;
  latestLog?: GenerationLog;
  sourceAsset?: { id: string; type: 'image' | 'video' | 'audio'; url: string; label?: string; parameterKey?: string; replaceInputs?: boolean } | null;
  isCompactLayout?: boolean;
  phoneLayout?: boolean;
  onOpenModelPane?: () => void;
  onSelectModel: (model:AIModel,workflow:Workflow)=>boolean;
  onOpenActivityPane?: () => void;
  onRevealFile?: (url: string) => void;
}

type H3PromptMode = 'original' | 'enhanced' | 'compare';
type H3Compilation = {id:string;prompt:string;status:string;presentation?:unknown;plan?:{shots?:Array<{n:number;from:number;to:number;what_happens:string;camera:string;sound?:string}>};diagnostics?:Array<{severity:string;message:string}>};

const formatSeconds = (value: number) => {
  if (!Number.isFinite(value)) return '0.0s';
  return `${Math.max(0, value).toFixed(1)}s`;
};

const previewJsonValue = (value: any): any => {
  if (typeof value === 'string' && value.startsWith('data:')) {
    const separator = value.indexOf(';');
    return `[${separator > 5 ? value.slice(5, separator) : 'uploaded file'}]`;
  }
  if (Array.isArray(value)) return value.map(previewJsonValue);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, previewJsonValue(item)]));
  }
  return value;
};

const isLocalLibraryUrl = (url: string) => url.startsWith('/library/') || url.startsWith('/projects/');

export function MediaWorkspace({ projectId, projectLogs = [], onEditSegment, onUseVideoFrame, onUseImage, onRemix, onRegenerate, onEditImage, workflow,creditBalance,onWorkflowChange,onInspect,onInspectLog,onTranscribeMusic, onStartNew, remix, onRemixApplied, selectedModel: baseModel, autoplayVideos, onGenerate, isSubmitting, latestLog, sourceAsset, isCompactLayout = false, phoneLayout=false, onOpenModelPane, onSelectModel, onOpenActivityPane, onRevealFile, visible = true, workspaceKey = '' }: Props) {
  const {disabledIds}=useModelManager();
  const controlsId='media-generation-controls'+(workspaceKey?'-'+workspaceKey:'');
  const inputSettingsId='composer-input-settings'+(workspaceKey?'-'+workspaceKey:'');
  const [policy,setPolicy] = useState<RoutingPolicy>('auto');
  const [provider,setProvider] = useState('kie');
  const selectedModel = useMemo(()=>({...baseModel,params:parametersFor(baseModel,policy==='manual'?provider as ProviderId:undefined)}),[baseModel,policy,provider]);
  const [showControls, setShowControls] = useState(true);
  const [noMusic, setNoMusic] = useState<boolean>(() => {
    try { return localStorage.getItem('mediakie:video-no-music') === 'true'; } catch { return false; }
  });
  const toggleNoMusic = (next: boolean) => {
    setNoMusic(next);
    try { localStorage.setItem('mediakie:video-no-music', String(next)); } catch {}
  };
  const isVideoSection = sectionForModel(selectedModel) === 'video';
  const [mobilePanel,setMobilePanel]=useState<MobilePanel>('create');
  const outputPanelRef=useRef<HTMLElement>(null);
  // Once the user submits a new job, show the result/progress tab on phones.
  // Do not interrupt manual edits when an existing job completes.
  useEffect(()=>{if(latestLog?.status==='generating'||latestLog?.type==='archive')setMobilePanel('results');},[latestLog?.id]);
  useEffect(()=>{if(phoneLayout&&mobilePanel==='create')outputPanelRef.current?.querySelectorAll('video,audio').forEach(media=>(media as HTMLMediaElement).pause());},[phoneLayout,mobilePanel]);
  const splitRef=useRef<HTMLDivElement>(null);
  const inputPanelRef=useRef<HTMLElement>(null);
  const [inputWidth,setInputWidth]=useState<number|undefined>(()=>{
    try{const width=Number(localStorage.getItem('mediakie:input-width'));return width>=300&&width<=620?width:undefined;}catch{return undefined;}
  });
  const resizeInput=(next:number)=>{
    const width=Math.round(Math.max(300,Math.min(620,(splitRef.current?.clientWidth||1200)*.52,next)));
    setInputWidth(width);
    try{localStorage.setItem('mediakie:input-width',String(width));}catch{}
  };

  const [showInputSettings, setShowInputSettings] = useState(true);
  const [referenceLinks,setReferenceLinks] = useState<Record<string,string>>({});
  const [referenceError,setReferenceError] = useState('');
  const referenceBlobs = useRef(new Set<string>());
  useEffect(() => () => {for (const url of referenceBlobs.current) URL.revokeObjectURL(url);},[]);
  const [libraryPicker, setLibraryPicker] = useState<ModelParamConfig | 'source' | null>(null);
  const [prompt, setPrompt] = useWorkspaceText(workspaceKey?projectId:null,workspaceKey);
  const [h3PromptMode,setH3PromptMode] = useState<H3PromptMode>('original');
  const [h3Creativity,setH3Creativity] = useState<'restrained'|'balanced'|'bold'|'extreme'>('balanced');
  const [h3Compilation,setH3Compilation] = useState<H3Compilation|null>(null);
  const [h3Error,setH3Error] = useState('');
  const [isCompilingH3,setIsCompilingH3] = useState(false);
  
  // Base64 files
  const [fileData, setFileData] = useState<{ type: 'image' | 'video', bgUrl: string, b64: string, duration?: number, width?: number, height?: number } | null>(null);
  
  // Custom Parameters
  const [paramValues, setParamValues] = useState<Record<string, any>>(()=>freshDraft(selectedModel,workflow));
  const happyWan = isHappyWan(selectedModel.id);
  const wan30 = isWan30(selectedModel.id);
  const magi = selectedModel.id.startsWith("magi-2/");
  const muse = selectedModel.id===museVideoId;
  const displayedParams = useMemo(()=>happyWan ? {...paramValues,output_format:restoreHappyWanFormat(paramValues.output_format)} : paramValues,[happyWan,paramValues]);
  const generationParams = useMemo(() => {
    if (wan30) return wan30WorkflowInput(paramValues,workflow);
    if(muse&&workflow!=='extend'){
      const next={...paramValues};
      delete next.previous_video;
      return next;
    }
    if(isSeed3d(selectedModel.id)){
      const next={...paramValues};
      if(next.texture===false)delete next.texture_resolution;
      if(!['high','xhigh','ultra'].includes(next.geometry_quality))delete next.geometry_detail;
      return next;
    }
    if (!happyWan) return paramValues;
    const keys = new Set(selectedModel.params.map(param => param.key));
    const modelParams = Object.fromEntries(Object.entries(displayedParams).filter(([key]) => keys.has(key)));
    return happyWanWorkflowInput(modelParams,workflow);
  },[happyWan,wan30,muse,selectedModel.params,paramValues,displayedParams,workflow]);
  const [showSettings, setShowSettings] = useState(()=>isDec28Tts(selectedModel.id)||isAceSong(selectedModel.id)||selectedModel.id.startsWith('nvidia/'));
  useEffect(()=>{if(isDec28Tts(selectedModel.id)||isAceSong(selectedModel.id)||selectedModel.id.startsWith('nvidia/'))setShowSettings(true);},[selectedModel.id]);
  const [providerRevision,setProviderRevision] = useState(0);
  const [estimate,setEstimate] = useState<any>(null);
  const [pricedMedia,setPricedMedia] = useState<{params:Record<string,any>;metadata:Record<string,any>}|null>(null);
  const [estimateError,setEstimateError] = useState('');
  const [settingsView, setSettingsView] = useState<'form' | 'json'>('form');
  const initializedModelRef = useRef('');
  const [openVoiceParamKey, setOpenVoiceParamKey] = useState<string | null>(null);
  const [voiceSearch, setVoiceSearch] = useState('');
  useEffect(() => {
    if (!showSettings || !visible) return;
    const closeSettingsOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShowSettings(false);
    };
    window.addEventListener('keydown', closeSettingsOnEscape);
    return () => window.removeEventListener('keydown', closeSettingsOnEscape);
  }, [isCompactLayout, showSettings, visible]);

  const lastAppliedSource = useRef<string | undefined>(undefined);
  const unifiedImageParam = selectedModel.params.find(p=>p.type==='file' && p.multiple && p.accept?.includes('image') && p.key===selectedModel.imageInputKey && (['image-to-image','image-edit'].includes(selectedModel.category) || workflow==='reference'||selectedModel.id==='pixverse-v7/image-to-video'));
  const activeModelKey = useRef('');
  activeModelKey.current = selectedModel.category+':'+selectedModel.id+':'+workflow+':'+projectId;
  const wanFirstParam = wan30 && ['image-to-video','frames'].includes(workflow) ? selectedModel.params.find(p=>p.key==='first_frame_url') : undefined;
  useEffect(()=>{if(!sourceAsset)setFileData(null);},[sourceAsset]);
  useEffect(()=>{setFileData(null);},[selectedModel.id,selectedModel.category]);
  useEffect(()=>{if(workflow==='text-to-video'||workflow==='text-to-image')setFileData(null);},[workflow]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const uploadAccept = selectedModel.supportsImageUpload && selectedModel.supportsVideoUpload
    ? 'image/*,video/*'
    : selectedModel.supportsVideoUpload
      ? 'video/*'
      : 'image/*';

  useEffect(() => {
    if (fileData?.type !== 'image') return;
    const url = fileData.b64;
    const img = new Image();
    let active = true;
    img.onload = () => { if (active) setFileData(current => current?.b64 === url ? {...current,width:img.naturalWidth,height:img.naturalHeight} : current); };
    img.src = fileData.bgUrl;
    return () => {active=false;};
  },[fileData?.b64,fileData?.type]);
  const readVideoDuration = (url: string) => new Promise<number | undefined>((resolve) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.onloadedmetadata = () => resolve(Number.isFinite(video.duration) ? video.duration : undefined);
    video.onerror = () => resolve(undefined);
    video.src = url;
  });

  useEffect(() => {
    const inputModelKey = selectedModel.category+':'+selectedModel.id+':'+(policy==='manual'?provider:'auto');
    const modelKey = inputModelKey+':'+workflow;
    if (initializedModelRef.current === modelKey) return;
    const sameModel = initializedModelRef.current.startsWith(inputModelKey+':');
    initializedModelRef.current = modelKey;
    setParamValues(current => {
      const next=freshDraft(selectedModel,workflow);
      // HappyWan's frame and reference modes can be toggled within the same draft.
      // Hidden media are retained for intentional mode toggles, never submitted in the wrong mode.
      if (sameModel) for (const param of selectedModel.params||[]) {
        if(param.type==='file' && happyWan)next[param.key]=current[param.key]??next[param.key];
        else if(current[param.key]!==undefined && param.key!=='reference_task_type' && !(['video-to-video','extend'].includes(workflow)&&['aspect_ratio','duration'].includes(param.key)))next[param.key]=current[param.key];
      }
      return next;
    });
    setReferenceError('');setReferenceLinks({});setLibraryPicker(null);
  }, [selectedModel,workflow,policy,provider]);

  useEffect(() => {
    if (!sourceAsset || lastAppliedSource.current===sourceAsset.id) return;
    const replaceInputs=sourceAsset.replaceInputs;
    lastAppliedSource.current=sourceAsset.id;
    setMobilePanel('create');setShowControls(true);
    const sourceKey=sourceAsset.type==='video'?(muse&&workflow==='extend'?'previous_video':selectedModel.videoInputKey):sourceAsset.type==='image'?selectedModel.imageInputKey:(muse||selectedModel.id==='magi-2/reference-to-video')?'reference_audio_urls':undefined;
    const mappedSource=magi||muse||isDec28Model(selectedModel.id)?selectedModel.params.find(p=>p.type==='file'&&p.key===sourceKey):undefined;
    const pv7VideoParam=selectedModel.id==='pixverse-v7/reference-to-video'&&sourceAsset.type==='video'?selectedModel.params.find(p=>p.key==='reference_video_urls'):undefined;
    if (sourceAsset.parameterKey || mappedSource || pv7VideoParam || sourceAsset.type==='image' && (wanFirstParam||unifiedImageParam)) {
      const param = sourceAsset.parameterKey ? selectedModel.params?.find(p => p.key === sourceAsset.parameterKey && p.type === 'file') : mappedSource||pv7VideoParam||wanFirstParam||unifiedImageParam;
      setFileData(null);
      setShowInputSettings(true);
      if (param) setParamValues(current => {
        const next = {...current};
        if (replaceInputs || wan30 && param.key==='first_frame_url' || selectedModel.id==='pixverse-v7/image-to-video'&&param.key==='image_urls') {
          for (const field of selectedModel.params) {
            if (field.type === 'file') next[field.key] = field.defaultValue;
          }
        }
        const existing = Array.isArray(next[param.key]) ? next[param.key] : next[param.key] ? [next[param.key]] : [];
        if (param.multiple && new Set([...existing,sourceAsset.url]).size > (param.maxFiles ?? Infinity)) {
          setReferenceError(param.name+' is full. Remove an image first.');
          return current;
        }
        next[param.key] = appendImageValues(param,next[param.key],[sourceAsset.url]);
        return next;
      });
      return;
    }
    if (sourceAsset.type === 'audio') return;
    if(wan30 && sourceAsset.type==='image') {setReferenceError('Choose First frame or Reference image for Wan 3.0.');return;}
    const isSupported = sourceAsset.type === 'image'
      ? selectedModel.supportsImageUpload
      : selectedModel.supportsVideoUpload;
    if (!isSupported) {setFileData(null);return;}
    setFileData({
      type: sourceAsset.type,
      bgUrl: sourceAsset.url,
      b64: sourceAsset.url,
    });
    if (sourceAsset.type === 'video') {
      void readVideoDuration(sourceAsset.url).then((duration) => {
        if (duration === undefined) return;
        setFileData((current) => current?.type === 'video' && current.b64 === sourceAsset.url ? { ...current, duration } : current);
      });
    }
  }, [sourceAsset, selectedModel]);

  const isMiniMaxH3 = selectedModel.familyId === 'minimax-h3';

  useEffect(()=>{setH3Compilation(null);setH3Error('');},[prompt,paramValues,fileData,selectedModel.id,h3Creativity]);

  const asDataUrl = async (value:string) => {
    if(value.startsWith('data:')) return value;
    const response=await fetch(value);
    if(!response.ok) throw new Error('Unable to read a reference for H3 enhancement. Add the file again.');
    const blob=await response.blob();
    return await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(reader.error);reader.readAsDataURL(blob);});
  };

  const compileH3Prompt = async () => {
    if(!prompt.trim()) throw new Error('Enter a prompt before enhancing it');
    setIsCompilingH3(true);setH3Error('');
    try{
      const assets:Array<{dataUrl:string;kind:'image'|'video'|'audio';role?:string}>=[];
      const seen=new Set<string>();
      const addAsset=async(value:unknown,kind:'image'|'video'|'audio',role?:string)=>{
        for(const item of (Array.isArray(value)?value:[value])){
          if(typeof item!=='string'||!item||seen.has(item))continue;
          seen.add(item);assets.push({dataUrl:await asDataUrl(item),kind,role});
        }
      };
      for(const param of selectedModel.params||[]){
        if(param.type!=='file')continue;
        const kind:'image'|'video'|'audio'=param.accept?.includes('video')?'video':param.accept?.includes('audio')?'audio':'image';
        const role=/last_frame|end_frame/.test(param.key)?'frame_anchor_last':/first_frame|start_frame/.test(param.key)?'frame_anchor_first':kind==='video'?'edit_source':kind==='audio'?'bgm':'subject';
        await addAsset(paramValues[param.key],kind,role);
      }
      if(fileData)await addAsset(fileData.b64,fileData.type,fileData.type==='video'?'edit_source':selectedModel.category==='image-to-video'?'frame_anchor_first':'subject');
      const result=await jsonRequest('/api/h3-ir/compile',{intent:prompt,seconds:Number(paramValues.duration)||6,aspect:paramValues.aspect_ratio||'16:9',creativity:h3Creativity,assets});
      setH3Compilation(result);return result as H3Compilation;
    }catch(error:any){setH3Error(error.message||'Unable to compile the H3 prompt');throw error;}
    finally{setIsCompilingH3(false);}
  };

  const handleGenerate = async () => {
    if (!canSubmit) return;
    if (veoTierIsRetired(selectedModel.id,paramValues.model)) return;
    if (!prompt.trim() && !fileData && !selectedModel.allowsPromptlessGeneration) return;
    
    const imageB64 = !happyWan && fileData?.type === 'image' ? fileData.b64 : undefined;
    const videoB64 = !happyWan && fileData?.type === 'video' ? fileData.b64 : undefined;
    
    const effectiveNoMusic = isVideoSection && noMusic;
    const baseCommon = applyNoMusicNegativePrompt(
      {...generationParams,__workflow:workflow,__policy:policy,__provider:provider,__sourceDuration:fileData?.duration,__sourceWidth:fileData?.width,__sourceHeight:fileData?.height,...(pricedMedia?.params === generationParams ? pricedMedia.metadata : {})},
      selectedModel,
      effectiveNoMusic,
    );
    const applyAudioGuard = (text: string) =>
      effectiveNoMusic ? applySceneRulesToPrompt(text, { noMusic: true }, { includePrefix: false }) : text;
    if(!isMiniMaxH3||h3PromptMode==='original'){
      try{await onGenerate(isSeed3d(selectedModel.id)||isDec28Transcription(selectedModel.id)?'':applyAudioGuard(prompt),imageB64,videoB64,{...baseCommon,...(isMiniMaxH3?{__h3PromptMode:'original'}:{})});}catch(error:any){setReferenceError(error.message||'Generation could not be started.');}return;
    }
    try{
      const compiled=await compileH3Prompt();
      if(h3PromptMode==='compare')await onGenerate(applyAudioGuard(prompt),imageB64,videoB64,{...baseCommon,__h3PromptMode:'original',__h3PairId:compiled.id});
      await onGenerate(applyAudioGuard(compiled.prompt),imageB64,videoB64,{...baseCommon,__h3PromptMode:'enhanced',__h3OriginalPrompt:prompt,__h3PairId:compiled.id,__h3Plan:compiled.plan});
    }catch{/* Error is shown beside the controls; no generation is submitted with a stale prompt. */}
  };

  const toBase64 = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = error => reject(error);
    });
  };

  const handleFileDrop = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []) as File[];
    e.target.value='';
    const file = files[0];
    if (!file) return;
    if ((wanFirstParam||unifiedImageParam) && file.type.startsWith('image/')) {await uploadParamFiles((wanFirstParam||unifiedImageParam)!,files);return;}

    try {
      const b64 = await toBase64(file);
      const isVideo = file.type.startsWith('video/');
      const bgUrl = URL.createObjectURL(file);
      const duration = isVideo ? await readVideoDuration(bgUrl) : undefined;
      setFileData({
        type: isVideo ? 'video' : 'image',
        bgUrl,
        b64,
        duration,
      });
    } catch (e) {
      console.error(e);
    }
  };

  const applySourceUrl = (type: 'image' | 'video', url: string) => {
    const isSupported = type === 'image' ? selectedModel.supportsImageUpload : selectedModel.supportsVideoUpload;
    if (!isSupported) return;
    if (type==='image' && (wanFirstParam||unifiedImageParam)) {appendParamFiles((wanFirstParam||unifiedImageParam)!,[url]);return;}
    if(type==='video'&&selectedModel.id==='pixverse-v7/reference-to-video'){const p=selectedModel.params.find(p=>p.key==='reference_video_urls');if(p)appendParamFiles(p,[url]);return;}
    setFileData({ type, bgUrl: url, b64: url });
    if (type === 'video') {
      void readVideoDuration(url).then((duration) => {
        if (duration === undefined) return;
        setFileData((current) => current?.type === 'video' && current.b64 === url ? { ...current, duration } : current);
      });
    }
  };

  const handleSourceDrop = (e: React.DragEvent<HTMLDivElement>) => {
    const raw = e.dataTransfer.getData('application/x-kie-media');
    if (!raw) return;
    e.preventDefault();

    try {
      const asset = JSON.parse(raw) as { type?: 'image' | 'video'; url?: string };
      if (asset.type && asset.url) {
        applySourceUrl(asset.type, asset.url);
      }
    } catch (error) {
      console.warn('Invalid dropped source asset.', error);
    }
  };

  const acceptsDroppedAsset = (accept: string | undefined, type: 'image' | 'video' | 'audio') => {
    if (!accept || accept === '*/*') return true;
    return accept.includes(type+'/');
  };

  const valuesAsArray = (value: unknown) => {
    if (Array.isArray(value)) return value.filter(Boolean);
    return value ? [value] : [];
  };

  const appendParamFiles = (param: ModelParamConfig, values: string[]) => {
    if (values.length === 0) return;
    setReferenceError('');
    setParamValues(current => {
      if(selectedModel.id==='pixverse-v7/image-to-video'&&param.key==='image_urls'&&values.length===1)return {...current,[param.key]:values};
      if (param.multiple && new Set([...valuesAsArray(current[param.key]),...values]).size > (param.maxFiles ?? Infinity)) {
        setReferenceError(param.name+' can contain at most '+param.maxFiles+' files. Remove files or select a smaller batch.');
        return current;
      }
      return {...current, [param.key]: appendImageValues(param, current[param.key], values)};
    });
  };

  async function uploadParamFiles(param:ModelParamConfig, files:File[]) {
    setReferenceError('');
    const modelKey = activeModelKey.current;
    const pv7=isPixverse7(selectedModel.id);
    const kind = pv7?pixverse7Kind(param.key):isHappyWan(selectedModel.id) ? happyWanKind(param.key) : undefined;
    try {
      if (param.accept?.includes('image') && files.some(file=>!file.type.startsWith('image/'))) throw new Error('Choose image files only.');
      if (!param.multiple && files.length>1) throw new Error('This input accepts one file.');
      if (param.multiple && (selectedModel.id==='pixverse-v7/image-to-video'?0:valuesAsArray(paramValues[param.key]).length)+files.length > (param.maxFiles ?? Infinity)) throw new Error(param.name+' can contain at most '+param.maxFiles+' files.');
      if(magi||muse||isDec28Model(selectedModel.id)){
        const blobs=await Promise.all(files.map(async f=>{
          const kind=f.type.split('/')[0] as 'image'|'audio'|'video';
          const rule=dec28UploadRule(selectedModel.id,param.key,kind);
          const type=f.type==='audio/x-wav'?'audio/wav':f.type==='audio/x-flac'?'audio/flac':f.type;
          if(!rule||!Object.values(rule.mimes).includes(type)||!f.size||f.size>rule.maxMB*1_000_000)throw Error('Unsupported format or file size for '+param.name);
          if(kind==='image'){
            const bmp=await createImageBitmap(f);const w=bmp.width,h=bmp.height;bmp.close();
            if((selectedModel.id.startsWith('happyhorse-1-1/')||selectedModel.id.startsWith('kling-4.5'))&&(w<300||h<300||Math.max(w/h,h/w)>2.5))throw Error('Image must be at least 300×300, ratio 2:5 to 5:2.');
            if(selectedModel.id==='wan/2-6-flash-image-to-video'&&(w<256||h<256))throw Error('Wan requires at least 256×256 px.');
            if(selectedModel.id.startsWith('ideogram/v4-6')&&Math.max(w/h,h/w)>6)throw Error('Ideogram input ratio may not exceed 6:1.');
          }
          if(kind==='audio'&&['reference_voice','reference_audio_urls','audio_url'].includes(param.key)){
            const u=URL.createObjectURL(f);try{
              const metadata=await readMediaMetadata(u,'audio');
              const duration=metadata?.duration;
              const range=selectedModel.id.startsWith('ace-')?[5,480]:selectedModel.id==='infinitalk/from-audio'?[0,15]:selectedModel.id.startsWith('nvidia/')?[0,3600]:param.key==='reference_voice'?[1,10]:selectedModel.id.startsWith('vidu-q4')?[3,12]:undefined;
              if(range&&duration!==undefined&&(duration<=0||duration<range[0]||duration>range[1]))throw Error('Audio duration exceeds the documented range.');
            }finally{URL.revokeObjectURL(u);}
          }
          return f.type===type?f:f.slice(0,f.size,type);
        }));
        const urls=blobs.map(b=>{const u=URL.createObjectURL(b);referenceBlobs.current.add(u);return u;});
        if(activeModelKey.current===modelKey)appendParamFiles(param,urls);return;
      }
      if(isSeed3d(selectedModel.id)||isKling45(selectedModel.id)){
        const mesh=param.key==='mesh_url';
        const blobs=await Promise.all(files.map(async f=>{
          if(!f.size||f.size>(isKling45(selectedModel.id)?30:250)*1024*1024)throw new Error('File exceeds the supported upload size.');
          if(mesh){const head=new Uint8Array(await f.slice(0,12).arrayBuffer());if(f.name.toLowerCase().endsWith('.glb')===false||head.length!==12||String.fromCharCode(...head.slice(0,4))!=='glTF')throw new Error('Choose a direct GLB file, not a ZIP.');return f.slice(0,f.size,'model/gltf-binary');}
          if(!['image/jpeg','image/png',...(isSeed3d(selectedModel.id)?['image/webp']:[])].includes(f.type))throw new Error('Choose a JPEG or PNG'+(isSeed3d(selectedModel.id)?' or WebP':'')+' image.');
          if(isKling45(selectedModel.id)){const bmp=await createImageBitmap(f);const w=bmp.width,h=bmp.height;bmp.close();if(w<300||h<300||w/h<.4||w/h>2.5)throw new Error('Kling frame dimensions must be at least 300 px and ratio 2:5–5:2.');}
          return f;
        }));
        const urls=blobs.map(b=>{const u=URL.createObjectURL(b);referenceBlobs.current.add(u);return u;});if(activeModelKey.current===modelKey)appendParamFiles(param,urls);return;
      }
      if (!kind) {
        const urls=await Promise.all(files.map(toBase64));
        if (activeModelKey.current===modelKey) appendParamFiles(param,urls);
        return;
      }
      const maxMB=pv7?(kind==='image'&&selectedModel.id.endsWith('/reference-to-video')?10:pixverse7Media[kind].maxMB):happyWanMedia[kind].maxMB;
      if (param.multiple && (selectedModel.id==='pixverse-v7/image-to-video'?0:valuesAsArray(paramValues[param.key]).length)+files.length > (param.maxFiles ?? Infinity))
        throw new Error(`${ui(param.name)} can contain at most ${param.maxFiles} files. Remove files or select a smaller batch.`);
      const blobs = await Promise.all(files.map(async file => {
        const format = pv7?pixverse7FileType(kind,file.type,file.name):happyWanFileType(kind,file.type,file.name);
        if (!format) throw new Error(`${file.name} is not a supported ${kind} format.`);
        if (!file.size || file.size > maxMB*1024*1024) throw new Error(`${file.name} must be between 1 byte and ${maxMB} MB.`);
        if(pv7&&kind==='image'){
          const bmp=await createImageBitmap(file);const limit=selectedModel.id.endsWith('/reference-to-video')?4096:10000;
          const tooLarge=bmp.width>limit||bmp.height>limit;bmp.close();if(tooLarge)throw new Error('PixVerse V7 image sides must not exceed '+limit+' px.');
        }
        return file.type === format ? file : file.slice(0,file.size,format);
      }));
      const urls = blobs.map(blob => {
        const url = URL.createObjectURL(blob);
        referenceBlobs.current.add(url);
        return url;
      });
      if(activeModelKey.current===modelKey)appendParamFiles(param,urls);
    } catch (error) {setReferenceError(error instanceof Error ? error.message : String(error));}
  }

  function addReferenceLinks(param:ModelParamConfig) {
    setReferenceError('');
    const urls = (referenceLinks[param.key] || '').split(/\s+/).filter(Boolean);
    if(!param.multiple&&urls.length>1){setReferenceError('This input accepts one file.');return;}
    try {
      for (const item of urls) if (!['http:','https:'].includes(new URL(item).protocol)) throw new Error();
      const unique = new Set([...valuesAsArray(paramValues[param.key]),...urls]);
      if (unique.size > (param.maxFiles ?? Infinity)) {
        setReferenceError(`${ui(param.name)} can contain at most ${param.maxFiles} files.`);
        return;
      }
      appendParamFiles(param,urls);
      setReferenceLinks(current => ({...current,[param.key]:''}));
    } catch {setReferenceError('Enter public HTTP or HTTPS media URLs, one per line.');}
  }

  const libraryButton = (param:ModelParamConfig) => {
    const media = param.accept?.match(/^(image|video|audio)\//)?.[1];
    if (!media) return null;
    const label = media === 'image' ? 'Library / Video frame' : 'Choose from Library';
    return <button type="button" aria-label={ui('Choose {0} from Library', ui(param.name))}
      className="rounded-lg border border-violet-500/40 px-3 py-2 text-xs text-violet-200 hover:bg-violet-500/10"
      disabled={selectedModel.id!=='pixverse-v7/image-to-video'&&!!param.multiple && valuesAsArray(paramValues[param.key]).length >= (param.maxFiles ?? Infinity)}
      data-tip={isSeed3d(selectedModel.id) ? ui(label) : undefined}
      onClick={() => setLibraryPicker(param)}>{isSeed3d(selectedModel.id) ? <span className="flex items-center gap-1.5"><Images size={15}/>{ui('Library')}</span> : ui(label)}</button>;
  };

  const removeParamFile = (param: ModelParamConfig, index: number) => {
    setParamValues((current) => {
      if (!param.multiple) return { ...current, [param.key]: '' };

      const next = valuesAsArray(current[param.key]).filter((_, itemIndex) => itemIndex !== index);
      return { ...current, [param.key]: next };
    });
  };

  const applyParamSourceDrop = (event: React.DragEvent<HTMLDivElement>, param: ModelParamConfig) => {
    const files=Array.from(event.dataTransfer.files || []) as File[];
    if (files.length) {event.preventDefault();event.stopPropagation();void uploadParamFiles(param,files);return;}
    const raw = event.dataTransfer.getData('application/x-kie-media');
    if (!raw) return;

    try {
      const asset = JSON.parse(raw) as { type?: 'image' | 'video' | 'audio'; url?: string };
      if (!asset.type || !asset.url || !acceptsDroppedAsset(param.accept, asset.type)) return;
      event.preventDefault();
      appendParamFiles(param, [asset.url]);
    } catch (error) {
      console.warn('Invalid dropped parameter source asset.', error);
    }
  };

  const moveParamFile = (param:ModelParamConfig,index:number,offset:number) => {
    setParamValues(current=>{
      const list=[...valuesAsArray(current[param.key])];
      const target=index+offset;
      if(target<0||target>=list.length)return current;
      [list[index],list[target]]=[list[target],list[index]];
      return {...current,[param.key]:list};
    });
  };

  const getParamPreviewKind = (accept: string | undefined, value: unknown) => {
    if (typeof value !== 'string' || !value) return null;
    if (accept?.includes('video/*')) return 'video';
    if (accept?.includes('image/*')) return 'image';
    if (value.startsWith('data:image/') || /\.(png|jpe?g|webp|gif)(?:$|\?)/i.test(value)) return 'image';
    if (value.startsWith('data:video/') || /\.(mp4|webm|mov)(?:$|\?)/i.test(value)) return 'video';
    return null;
  };

  const getVoiceValues = (param: ModelParamConfig) => {
    const value = paramValues[param.key];
    if (param.multiple) return valuesAsArray(value).map(String);
    return value ? [String(value)] : [];
  };

  const setVoiceValue = (param: ModelParamConfig, value: string) => {
    setParamValues((current) => {
      if (!param.multiple) {
        return { ...current, [param.key]: value };
      }

      const maxItems = param.maxItems ?? Number.POSITIVE_INFINITY;
      const currentValues = valuesAsArray(current[param.key]).map(String);
      const nextValues = currentValues.includes(value)
        ? currentValues.filter((item) => item !== value)
        : [...currentValues, value].slice(0, maxItems);
      return { ...current, [param.key]: nextValues };
    });
  };

  const downloadMedia = (url: string, filename: string) => {
    // Determine a basic extension from typical URLs or default to .mp4/.png
    let ext = '';
    if (latestLog?.type==='archive') ext='.zip';
    else if(latestLog?.type==='audio')ext='.'+(url.match(/\.(mp3|wav|flac|aac|ogg|m4a)(?:$|[?#])/i)?.[1]?.toLowerCase()||'mp3');
    else if (url.includes('.mp4')) ext = '.mp4';
    else if (url.includes('.webm')) ext = '.webm';
    else if (url.includes('.png')) ext = '.png';
    else if (url.includes('.jpg')) ext = '.jpg';
    else if (url.includes('.jpeg')) ext = '.jpeg';
    else if (url.includes('.webp')) ext = '.webp';
    else if (latestLog?.type === 'video') ext = '.mp4';
    else ext = '.png';

    const fullFilename = filename.includes('.') ? filename : `${filename}${ext}`;
    
    // Redirect through our backend proxy to trigger a clean download and bypass CORS
    const proxyUrl = `/api/download?url=${encodeURIComponent(url)}&filename=${encodeURIComponent(fullFilename)}`;
    window.location.href = proxyUrl;
  };

  const isActiveLogGenerating = latestLog?.status === 'generating';
  const showFileOutput = !isActiveLogGenerating && latestLog?.status === 'success' && latestLog.type!=='text' && latestLog.mediaUrl;
  const showTextOutput = !isActiveLogGenerating && latestLog?.status === 'success' && latestLog.textResult;
  useEffect(()=>{const refresh=()=>{jsonRequest('/api/providers').then(config=>{if(!appliedRemix.current){setPolicy(config.policy);setProvider(config.priority[0]);}setProviderRevision(value=>value+1);}).catch(()=>{});};refresh();window.addEventListener('studio-providers-changed',refresh);return()=>window.removeEventListener('studio-providers-changed',refresh);},[]);
  useEffect(()=>{const choices=resolveModel(selectedModel).mappings;if(!choices.some(p=>p.provider===provider) && choices[0])setProvider(choices[0].provider);},[selectedModel,provider]);
  const appliedRemix=useRef<string|undefined>(undefined);
  const [legacyRemix,setLegacyRemix]=useState(false);
  useEffect(()=>{
    if(!remix||appliedRemix.current===remix.id)return;
    appliedRemix.current=remix.id;
    setMobilePanel('create');setPrompt(remix.prompt);
    const settings=remix.settings;
    setLegacyRemix(!settings.__recipeVersion && !!latestLog);
    if(settings.__recipeVersion)setShowControls(true);
    const restoredProvider = resolveModel(baseModel).mappings.find(m=>m.provider===settings.__provider)?.provider;
    const restoredPolicy = restoredProvider && settings.__policy==='manual' ? 'manual' : policy;
    const restoreModel = {...baseModel,params:parametersFor(baseModel,restoredPolicy==='manual'?(restoredProvider||provider) as ProviderId:undefined)};
    if(restoredProvider){setProvider(restoredProvider);setPolicy(restoredPolicy);}
    initializedModelRef.current=selectedModel.category+':'+selectedModel.id+':'+(restoredPolicy==='manual'?(restoredProvider||provider):'auto')+':'+workflow;
    const url=settings.__sourceVideo || settings.__sourceImage;
    if(!muse&&typeof url==='string' && url){
      const type=settings.__sourceVideo?'video':'image';
      setFileData({type,bgUrl:url,b64:url,duration:settings.__sourceDuration,width:settings.__sourceWidth,height:settings.__sourceHeight});
      if(type==='video')void readVideoDuration(url).then(duration=>setFileData(current=>current?.b64===url?{...current,duration:duration??current.duration}:current));
    }else setFileData(null);
    setReferenceError('');setReferenceLinks({});setShowInputSettings(true);
    setParamValues(remixDraft(restoreModel,workflow,settings));
    onRemixApplied?.(remix.id);
  },[remix,selectedModel,workflow,onRemixApplied]);

  const draftSource = selectedModel.id === 'bytedance/seedance-2-5-draft' ? 'bytedance/seedance-2-5' : selectedModel.id==='kling-4.5-preview/draft-to-video'?'kling-4.5-preview/reference-to-video':undefined;
  const selectedDraft = draftSource ? projectLogs.find(log => log.providerTaskId === paramValues.draft_task_id && (log.modelId === draftSource || (draftSource?.startsWith("kling") && isKling45(log.modelId)))) : undefined;
  useEffect(() => {
    let active = true;
    void Promise.all([pricingMediaMetadata(selectedModel.id,generationParams),draftPricing(selectedDraft)]).then(([metadata,draft]) => {
      if (draft) Object.assign(metadata,{__draftPricing:draft});
      if (active) setPricedMedia({params:generationParams,metadata});
    });
    return () => {active = false;};
  },[selectedModel.id,generationParams,selectedDraft]);
  const taskKey = draftSource ? 'draft_task_id'
    : selectedModel.id === 'google/gemini-omni-flash-1-2-extend' || selectedModel.id.includes('/segment-') ? 'task_id' : '';
  const eligibleTasks = taskKey ? projectLogs.filter(log => {
    if (log.status !== 'success' || !log.providerTaskId) return false;
    if (taskKey === 'draft_task_id') return (log.modelId === draftSource || (draftSource?.startsWith("kling") && isKling45(log.modelId))) && log.settingsSnapshot?.draft === true &&
      Date.now() - Date.parse(draftSource?.startsWith('kling') ? log.completedAt || log.timestamp : log.timestamp) <= (draftSource?.startsWith('kling')?14:7)*24*60*60*1000;
    if (selectedModel.id === 'google/gemini-omni-flash-1-2-extend')
      return (log.modelId === 'google/gemini-omni-flash-1-2' || log.modelId === selectedModel.id) &&
        ['360p','720p'].includes(log.settingsSnapshot?.resolution || log.settingsSnapshot?.__inheritedResolution) &&
        Number(log.settingsSnapshot?.__resultDuration ?? log.settingsSnapshot?.duration) > 0 &&
        Number(log.settingsSnapshot?.__resultDuration ?? log.settingsSnapshot?.duration) <= 15;
    return log.modelId === 'grok-imagine-image-2-0' && log.logicalModel?.endsWith(':text-to-image') ||
      selectedModel.id.endsWith('/segment-edit') && log.modelId.endsWith('/segment-map') && Boolean(log.settingsSnapshot?.image_url);
  }) : [];
  const retiredVeo = veoTierIsRetired(selectedModel.id,paramValues.model);
  useEffect(()=>{
    let canceled=false;setEstimate(null);
    const timer=window.setTimeout(()=>{jsonRequest('/api/generation/estimate',{logicalModel:resolveModel(selectedModel).logicalId,input:{...generationParams,__sourceWidth:fileData?.width,__sourceHeight:fileData?.height,...(pricedMedia?.params === generationParams ? pricedMedia.metadata : {})},policy,provider,sourceType:fileData?.type,sourceDuration:fileData?.duration ?? (pricedMedia?.params === generationParams ? pricedMedia.metadata.__sourceDuration : undefined)})
      .then(value=>{if(!canceled){setEstimate(value);setEstimateError('');}}).catch(error=>{if(!canceled){setEstimate(null);setEstimateError(error.message);}});},200);
    return ()=>{canceled=true;clearTimeout(timer);};
  },[selectedModel,generationParams,policy,provider,fileData?.type,fileData?.duration,fileData?.width,fileData?.height,providerRevision,pricedMedia]);
  const estimatedCredits = estimate?.cost.credits;
  const batchMultiplier = h3PromptMode==='compare' && isMiniMaxH3 ? 2 : 1;
  const totalCredits = typeof estimatedCredits === 'number' ? Number((estimatedCredits*batchMultiplier).toFixed(6)) : undefined;
  const shortfall = creditShortfall(estimate?.provider,totalCredits,creditBalance);
  const estimatedUsd = estimate?.cost.usd == null ? null : Number(estimate.cost.usd).toFixed(4);
  const wan30InputReady = !wan30 || (workflow==='frames' ? Boolean(generationParams.first_frame_url&&generationParams.last_frame_url) : workflow==='image-to-video' ? Boolean(generationParams.first_frame_url) : workflow==='reference' ? Boolean(generationParams.reference_image_urls?.length||generationParams.reference_video_urls?.length||generationParams.reference_audio_urls?.length) : workflow==='video-to-video' ? Boolean(generationParams.reference_video_urls?.length) : true);
  const modelEnabled=modelIsEnabled(selectedModel,disabledIds);
  const pixverse7Ready=selectedModel.id==='pixverse-v7/image-to-video'?Boolean(generationParams.image_urls?.length===1||fileData?.type==='image'):selectedModel.id==='pixverse-v7/reference-to-video'?Boolean((generationParams.reference_image_urls?.length||generationParams.reference_video_urls?.length)&&prompt.trim()&&(!generationParams.reference_video_urls?.length||pricedMedia?.params===generationParams&&pricedMedia.metadata.__sourceDuration)):true;
  const reviewedReady=isSeed3d(selectedModel.id)?Boolean(generationParams.front_image_url&&(selectedModel.id!==seed3dMeshId||generationParams.mesh_url)):isKling45(selectedModel.id)&&selectedModel.category==='image-to-video'?Boolean(generationParams.first_frame_url):true;
  const draftError=(muse&&museDraftError(workflow,generationParams,prompt,pricedMedia?.params===generationParams?pricedMedia.metadata.__sourceDuration:undefined))||performanceDraftError(selectedModel.id,{...generationParams,prompt},
    fileData?.type==='video'?fileData.b64:undefined,fileData?.duration)||dec28DraftError(selectedModel,{...generationParams,prompt:isDec28Transcription(selectedModel.id)?'':prompt,__sourceImage:fileData?.type==='image'?fileData.b64:undefined,__sourceVideo:fileData?.type==='video'?fileData.b64:undefined,...(pricedMedia?.params===generationParams?pricedMedia.metadata:{})});
  const magiReady = !magi || Boolean(prompt.trim() && (selectedModel.id==='magi-2/image-to-video'
    ? generationParams.first_frame_url : selectedModel.id!=='magi-2/reference-to-video' ||
      ['reference_image_urls','reference_video_urls','reference_audio_urls'].some(key=>generationParams[key]?.length)));
  const klingReady = selectedModel.id==='kling-4.5-preview/draft-to-video'
    ? Boolean(generationParams.draft_task_id?.trim()) : !isKling45(selectedModel.id)||!generationParams.draft||generationParams.resolution==='480p';
  const canSubmit = magiReady && klingReady && !draftError && modelEnabled && reviewedReady && pixverse7Ready && wan30InputReady && initializedModelRef.current===selectedModel.category+':'+selectedModel.id+':'+(policy==='manual'?provider:'auto')+':'+workflow && !retiredVeo && Boolean(estimate && (prompt.trim() || fileData || selectedModel.allowsPromptlessGeneration));
  const inputJson = JSON.stringify({ prompt, ...previewJsonValue(generationParams) }, null, 2);
  
  useAgentTools(visible?{
    label:selectedModel.name,summary:[selectedModel.name,prompt].filter(Boolean).join('\n'),
    revision:[selectedModel.id,workflow,prompt],
    actions:{showModels:onOpenModelPane,...(isSeed3d(selectedModel.id)||isDec28Transcription(selectedModel.id)?{}:{
      [isDec28Tts(selectedModel.id)?'appendSpeech':'appendPrompt']:value=>{
        setMobilePanel('create');setShowControls(true);setPrompt(appendText(prompt,value));
      },
    })},
  }:undefined);
  const frontPreview = isSeed3d(selectedModel.id) && !latestLog && typeof paramValues.front_image_url === 'string' && paramValues.front_image_url;
  const renderOutput = () => {
    if (frontPreview) return <img src={frontPreview} alt={ui('Source image')} data-testid="seed-source-preview" className="h-full w-full object-contain p-4"/>;
    if (isActiveLogGenerating) {
      return (
        <div className="flex flex-col items-center justify-center h-full text-indigo-400">
          <Loader2 className="w-10 h-10 animate-spin mb-4" />
          <p className="font-medium">{latestLog?.normalizedStatus==='queued'?ui('Queued — waiting for an available slot'):latestLog?.normalizedStatus==='preparing'?ui('Saving reference…'):latestLog?.normalizedStatus==='uploading'?ui('Uploading reference to Kie…'):latestLog?.normalizedStatus==='submitting'?ui('Submitting task…'):latestLog?.normalizedStatus==='saving-archive'?ui('Saving 3D model ZIP…'):ui('Creating your media…')}</p>
          <p className="text-xs text-neutral-500 mt-2">{ui('Using')} {latestLog?.modelName}</p>{latestLog?.providerTaskId&&<p className="text-xs break-all text-neutral-500">{ui('Kie task:')} {latestLog.providerTaskId}</p>}
        </div>
      );
    }
    
    if (showFileOutput) {
      const urls = latestLog.mediaUrls && latestLog.mediaUrls.length > 0 ? latestLog.mediaUrls : [latestLog.mediaUrl!];
      
      return (
        <div className="relative w-full h-full overflow-y-auto custom-scrollbar p-2 sm:p-3">
          <div className={`grid gap-6 items-center justify-center ${urls.length > 1 ? 'min-h-full grid-cols-1 md:grid-cols-2 lg:grid-cols-3' : 'h-full min-h-0 grid-cols-1 grid-rows-1'}`}>
            {urls.map((url, idx) => (
              <div key={idx} className={cn('relative group/item flex flex-col items-center justify-center gap-2', urls.length === 1 && 'h-full min-h-0')}>
                {latestLog.type==='archive'?<Seed3dPreview url={url} format={latestLog.settingsSnapshot?.file_format} storageError={latestLog.resultStorageError}/>:latestLog.type === 'audio' ? <div className="w-full space-y-2">{selectedModel.musicWorkflow==='text-to-music'&&<p className="text-xs text-neutral-400">{url.match(/\.(mp3|wav|flac|aac|ogg|m4a)(?:$|[?#])/i)?.[1]?.toUpperCase()||ui('Audio format')}</p>}<audio controls src={url} className="w-full"/></div> : latestLog.type === 'video' ? (
                  <video 
                    src={url} 
                    className={cn('max-w-full rounded-lg shadow-2xl ring-1 ring-white/10 object-contain', urls.length === 1 ? 'flex-1 w-full min-h-0 max-h-full' : 'max-h-[65vh]')}
                    controls
                    playsInline
                    autoPlay={autoplayVideos&&(!phoneLayout||mobilePanel==='results')}
                    loop 
                  />
                ) : (
                  <img 
                    src={url} 
                    alt={ui('Generated Result')}
                    className={cn('max-w-full rounded-lg shadow-2xl ring-1 ring-white/10 object-contain', urls.length === 1 ? 'flex-1 min-h-0 max-h-full w-full' : 'max-h-[65vh]')}
                  />
                )}
                
                <div className="order-first flex w-full shrink-0 flex-wrap items-center justify-end gap-1.5">
                  {onRemix&&(latestLog.type==='image'||latestLog.type==='video')&&<><button type="button" className="rounded-lg bg-violet-600 px-3 py-2 text-xs text-white" onClick={e=>onRemix(latestLog,url,latestLog.type==='image'?'image':'first',e.currentTarget.parentElement?.parentElement?.querySelector('video'))}>{latestLog.type==='image'?ui('Remix Image'):ui('Remix Video · Start frame')}</button>{latestLog.type==='video'&&<button type="button" className="rounded-lg bg-violet-500/20 px-3 py-2 text-xs text-violet-200" onClick={e=>onRemix(latestLog,url,'reference',e.currentTarget.parentElement?.parentElement?.querySelector('video'))}>{ui('Remix Video · Reference')}</button>}</>}
                  {onTranscribeMusic&&selectedModel.musicWorkflow==='text-to-music'&&latestLog.type==='audio'&&<button type="button" className="rounded-lg bg-violet-500/20 px-3 py-2 text-xs text-violet-200" onClick={()=>onTranscribeMusic(url)}>{ui('Transcribe to score')}</button>}
                  {onRegenerate&&<button type="button" className="rounded-lg bg-neutral-800 px-3 py-2 text-xs" onClick={()=>onRegenerate(latestLog)}>{ui('Regenerate')}</button>}
                  {['image','video'].includes(latestLog.type)&&<button type="button" className="rounded-lg border border-violet-400/40 bg-neutral-900/90 px-3 py-2 text-xs text-violet-200 shadow" onClick={event => {
                    if (latestLog.type === 'video') {
                      const video = event.currentTarget.parentElement?.parentElement?.querySelector('video');
                      video?.pause();
                      onUseVideoFrame(url, video?.currentTime || 0);
                    } else onUseImage(url);
                  }}>{latestLog.type === 'video' ? ui('Use video frame…') : ui('Send image…')}</button>}
                  {latestLog.lastFrameUrl&&<a className="rounded-lg border border-neutral-700 px-2 py-2 text-xs" href={`/api/download?url=${encodeURIComponent(latestLog.lastFrameUrl)}&filename=last-frame.jpg`}>{ui('Download last frame')}</a>}
                  {onRevealFile && isLocalLibraryUrl(url) && (
                    <button
                      type="button"
                      onClick={() => onRevealFile(url)}
                      className="flex items-center gap-2 rounded-lg border border-white/10 bg-neutral-900/90 p-2 text-neutral-100 shadow backdrop-blur transition-colors hover:bg-neutral-800"
                      title={ui('Reveal file in Finder')}
                      aria-label={ui('Reveal file in Finder')}
                    >
                      <FolderOpen className="h-4 w-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => downloadMedia(url, `generated-${latestLog.type}-${Date.now()}-${idx}`)}
                    className="flex items-center gap-2 rounded-lg border border-white/10 bg-neutral-900/90 p-2 text-neutral-100 shadow backdrop-blur transition-colors hover:bg-neutral-800"
                    title={ui('Download')}
                    aria-label={ui('Download')}
                  >
                    <Download className="w-4 h-4" />{urls.length===1&&<span className="text-xs">{ui('Download')}</span>}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      );
    }

    if (showTextOutput && isScoreModel(latestLog.modelId)) return <MusicScoreResult key={latestLog.id} log={latestLog}/>;
    if (showTextOutput && isDec28Transcription(latestLog.modelId)) {
      let result:any;try{result=JSON.parse(latestLog.textResult||'').resultObject;}catch{/* display raw result */}
      const score=latestLog.modelId.startsWith('ace-'),value=score?result?.abc:result?.text;
      const downloads=score?[['Full MIDI',result?.full_mid_url,'full.mid'],['Melody MIDI',result?.melody_mid_url,'melody.mid']]:[['Full transcript JSON',result?.url,'transcript.json']];
      return <section className="space-y-3 overflow-auto p-4"><h2 className="font-medium">{score?ui('Transcribed ABC score'):ui('Transcription')}</h2>
        <pre className="whitespace-pre-wrap break-words rounded-lg border border-neutral-700 bg-neutral-950 p-3 text-sm">{value||latestLog.textResult}</pre>
        <div className="flex flex-wrap gap-3"><button className="rounded-lg border border-neutral-700 px-3 py-2 text-xs" onClick={()=>navigator.clipboard?.writeText(value||latestLog.textResult||'')}>{ui('Copy')} {score?'ABC':ui('text')}</button>
          {typeof value==='string'&&<button className="rounded-lg border border-neutral-700 px-3 py-2 text-xs" onClick={()=>{const u=URL.createObjectURL(new Blob([value],{type:'text/plain'}));const a=document.createElement('a');a.href=u;a.download=score?'score.abc':'transcript.txt';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);}}>{ui('Download')} {score?'ABC':ui('text')}</button>}
          {downloads.filter(x=>typeof x[1]==='string'&&/^https?:\/\//i.test(x[1])).map(([label,url,name])=><a key={label} className="rounded-lg border border-neutral-700 px-3 py-2 text-xs" href={'/api/download?url='+encodeURIComponent(url)+'&filename='+name}>{ui(label)}</a>)}
        </div><p className="text-xs text-neutral-400">{ui('Download provider files before their temporary links expire.')}</p>
      </section>;
    }
    if (showTextOutput) {
      let segments: {index:number;maskUrl:string;name:string}[] = [];
      if (latestLog.modelId.endsWith('/segment-map')) {
        try {
          const value = JSON.parse(latestLog.textResult || '').resultObject?.segments;
          if (Array.isArray(value)) segments = value.filter(item => Number.isInteger(item?.index) && /^https:\/\//.test(item?.maskUrl));
        } catch { /* Keep the raw provider result visible. */ }
      }
      if (segments.length) return <section className="space-y-3 overflow-auto p-4">
        <h2 className="font-semibold">{ui('Choose a segment to edit')}</h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{segments.map(segment => <button key={segment.index}
          className="rounded border border-neutral-700 p-2" onClick={() => {
            const taskId = latestLog.settingsSnapshot?.task_id || latestLog.providerTaskId;
            if (taskId) onEditSegment?.(taskId,segment.index);
          }}><img src={segment.maskUrl} alt="" className="aspect-square w-full object-contain"/>
          <span>{segment.name || ui('Segment') + ' '+segment.index}</span></button>)}</div>
      </section>;
      return (
        <div className="flex h-full items-center justify-center p-8">
          <div className="w-full max-w-2xl rounded-lg border border-neutral-800 bg-neutral-950/80 p-5 shadow-2xl">
            <div className="mb-3 flex items-center justify-between gap-3">
              <p className="text-sm font-medium text-neutral-200">{ui('Generated result')}</p>
              <button
                onClick={() => navigator.clipboard?.writeText(latestLog.textResult || '')}
                className="flex items-center gap-2 rounded-md border border-neutral-800 px-3 py-1.5 text-xs text-neutral-400 transition hover:bg-neutral-800 hover:text-neutral-100"
              >
                <Copy className="h-3.5 w-3.5" />
                {ui('Copy')}
              </button>
            </div>
            <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap break-words rounded-md bg-neutral-900 p-4 font-mono text-sm text-neutral-100">
              {latestLog.textResult}
            </pre>
          </div>
        </div>
      );
    }

    if (latestLog?.status === 'failed') {
      return (
        <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
          <AlertCircle className="h-10 w-10 text-amber-400" />
          <p className="font-medium text-neutral-200">{latestLog.normalizedStatus === 'stalled' ? ui('Generation stalled') : latestLog.normalizedStatus === 'canceled' ? ui('Tracking stopped') : ui('Generation failed')}</p>
          <p className="max-w-md text-sm text-neutral-500">{latestLog.error || ui('The provider did not return a result.')}</p>
          {latestLog.pollingState === 'timed-out' && <button onClick={onOpenActivityPane} className="rounded-lg bg-violet-500/15 px-4 py-2 text-sm text-violet-200 hover:bg-violet-500/25">{ui('Open Activity to check or stop')}</button>}
        </div>
      );
    }

    return (
      <div className="flex flex-col items-center justify-center h-full text-neutral-400 space-y-4 p-4 text-center">
        <Sparkles className="w-8 h-8 text-violet-400/60" />
        <p className="text-sm">{isScoreModel(selectedModel.id) ? ui('Attach a recording to transcribe its score and MIDI.') : ui('Ready to create')}</p>
      </div>
    );
  };

  const usesMediaInput = !['text-to-video','text-to-image'].includes(workflow);
  const pixverse7Reference=selectedModel.id==='pixverse-v7/reference-to-video';
  const usingHappyWanReferences = happyWan && ['reference','video-to-video','extend'].includes(workflow);
  const inlineFiles = usesMediaInput ? (selectedModel.params || []).filter(param => {
    if (param.type !== 'file') return false;
    if(muse)return param.key!=='previous_video'||workflow==='extend';
    if(isDec28Model(selectedModel.id)||isSeed3d(selectedModel.id)||isKling45(selectedModel.id))return true;
    if (happyWan) return !!happyWanKind(param.key) && happyWanMediaForWorkflow(param.key,workflow);
    if (wan30) return wan30MediaForWorkflow(param.key,workflow);
    if (magi)return true;
    if (pixverse7Reference)return /^reference_(image|video|audio)_urls$/.test(param.key);
    return param.accept?.includes('image') && (param.multiple || /reference|first_frame|last_frame|start_frame|end_frame|tail_image|keyframe/.test(param.key) ||
      selectedModel.id === 'kling-4.0/reference-to-video' && param.key === 'image_urls');
  }) : [];
  const seedInputs = isSeed3d(selectedModel.id);
  const extraViews = seedInputs ? inlineFiles.filter(p=>seedViews.indexOf(p.key)>0) : [];
  const renderInput = (param: ModelParamConfig) => (
    <div key={param.key} data-input-key={param.key} className="min-w-0 flex-1 basis-[145px] rounded-lg border border-neutral-700 p-2" onDragOver={e => {if (e.dataTransfer.types.includes('application/x-kie-media') || e.dataTransfer.types.includes('Files')) e.preventDefault();}} onDrop={e => applyParamSourceDrop(e, param)}>
      <p className="mb-2 text-xs font-medium text-neutral-200">{ui(param.name)}{param.multiple && ` · ${valuesAsArray(paramValues[param.key]).length}/${param.maxFiles}`}</p>
      <div className="flex flex-wrap gap-2">
        {libraryButton(param)}
        <label data-tip={seedInputs ? ui('Add from Finder') : undefined} className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-neutral-700 px-3 py-2 text-xs text-neutral-400 focus-within:ring-2 focus-within:ring-violet-400">{seedInputs ? <><Upload size={15}/>{ui('File')}</> : ui('Add from Finder')}<input aria-label={ui('Upload {0}', param.name)} className="sr-only" type="file" accept={param.accept} multiple={param.multiple} onChange={e => {const files=Array.from(e.target.files || []) as File[]; e.target.value=''; void uploadParamFiles(param,files);}}/></label>
      </div>
      {(muse||usingHappyWanReferences||isDec28Model(selectedModel.id)||isSeed3d(selectedModel.id)||isKling45(selectedModel.id)||pixverse7Reference||magi) && <details className="mt-2 text-xs text-neutral-300">
        <summary className="cursor-pointer">{ui('Add public URLs')}</summary>
        <textarea aria-label={ui('{0} URLs', ui(param.name))} placeholder={ui('One URL per line')} rows={2}
          className="mt-1 w-full rounded border border-neutral-700 bg-neutral-950 p-2"
          value={referenceLinks[param.key] || ''} onChange={event => setReferenceLinks(current => ({...current,[param.key]:event.target.value}))}/>
        <button type="button" className="rounded border border-neutral-700 px-2 py-1" onClick={() => addReferenceLinks(param)}>{ui('Add links')}</button>
      </details>}
      <div className="mt-2 flex flex-wrap gap-2">{valuesAsArray(paramValues[param.key]).map((url,index) => <div key={index} className="flex items-center gap-1">{param.key==='mesh_url'&&<span className="text-xs text-green-300">{ui('GLB attached')}</span>}{param.accept?.includes('image') && <img src={String(url)} alt={`${ui(param.name)} ${index+1}`} className={seedInputs ? 'max-h-40 w-full min-w-0 rounded object-contain' : 'h-14 w-20 rounded object-cover'}/>}{param.accept?.includes('audio')&&(isScoreModel(selectedModel.id)?<audio controls preload="metadata" className="w-full max-w-[250px]" src={String(url)} aria-label={ui('Source recording')}/>:<span className="text-xs text-neutral-300">{ui('Audio / media attached')}</span>)}{param.accept?.includes('video')&&!param.accept?.includes('audio')&&<MediaThumbnail url={String(url)} type="video" alt={param.name+' '+(index+1)} className="h-14 w-20 rounded"/>}
        {param.multiple && <span className="text-[10px] text-neutral-400">#{index+1}</span>}
        {param.multiple && <div className="flex flex-col"><button type="button" disabled={index===0} onClick={()=>moveParamFile(param,index,-1)} aria-label={ui('Move') + ' '+param.name+' '+(index+1)+' ' + ui('earlier')} className="text-xs disabled:opacity-30">←</button><button type="button" disabled={index===valuesAsArray(paramValues[param.key]).length-1} onClick={()=>moveParamFile(param,index,1)} aria-label={ui('Move') + ' '+param.name+' '+(index+1)+' ' + ui('later')} className="text-xs disabled:opacity-30">→</button></div>}
        {(usingHappyWanReferences||pixverse7Reference) && <span className="rounded bg-neutral-800 px-1.5 py-1 text-xs">{pixverse7Reference?'@':''}{param.key === 'reference_video_urls'?ui('Video'):param.key === 'reference_audio_urls'?ui('Audio'):ui('Image')}{index+1}</span>}<button type="button" onClick={() => removeParamFile(param,index)} data-remove-input aria-label={ui('Remove {0} {1}', ui(param.name), index+1)} data-tip="" className="min-h-8 min-w-8 rounded-lg text-neutral-400 hover:bg-neutral-800 hover:text-neutral-100">×</button></div>)}</div>
    </div>
  );
  const inlineKeys = new Set([...inlineFiles,...compactParams(selectedModel)].map(param => param.key));
  const advancedParams = (selectedModel.params || []).filter(param => !inlineKeys.has(param.key) && (!muse||param.key!=='previous_video') && (!wan30||wan30MediaForWorkflow(param.key,workflow)) &&
    (!happyWan || happyWanMediaForWorkflow(param.key,workflow) &&
      !(param.key === 'reference_task_type' && ['image-to-video','frames'].includes(workflow))));

  return (
    <div className="relative flex flex-col h-full min-h-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-neutral-900 to-neutral-950" data-testid="media-workspace" data-phone={phoneLayout}>
      
      {phoneLayout?<MobilePanelTabs panel={mobilePanel} onChange={setMobilePanel} onModels={onOpenModelPane} onNew={onStartNew?()=>{setMobilePanel('create');onStartNew();}:undefined} status={latestLog?.status}/>:(
      <div className="flex shrink-0 items-center justify-between flex-wrap gap-2 border-b border-neutral-800/50 px-3 py-2 z-10">
        <div className="flex min-w-0 items-start gap-2">
          {(
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={onOpenModelPane}
                className="grid h-8 w-8 place-items-center rounded-md text-neutral-500 transition hover:bg-neutral-800 hover:text-neutral-100"
                data-tip=""
                aria-label={ui('Open model pane')}
              >
                <PanelLeftOpen className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onOpenActivityPane}
                className="grid h-8 w-8 place-items-center rounded-md text-neutral-500 transition hover:bg-neutral-800 hover:text-neutral-100"
                data-tip=""
                aria-label={ui('Open activity pane')}
              >
                <PanelRightOpen className="h-4 w-4" />
              </button>
            </div>
          )}
          <div className="min-w-0">
          <h2 className="max-w-[48vw] truncate text-sm sm:text-base font-semibold tracking-tight text-neutral-100 sm:max-w-none">
            {showControls?(sectionForModel(selectedModel)==='music'?ui('Music Studio'):sectionForModel(selectedModel)==='audio'?ui('Audio Studio'):isSeed3d(selectedModel.id)?ui('3D workspace'):selectedModel.category.includes('video')?ui('Video workspace'):ui('Image workspace')):selectedModel.name}
          </h2>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowControls(value => !value)}
              aria-expanded={showControls}
              aria-controls={controlsId} data-tip=""
              aria-label={showControls ? ui('Hide inputs') : ui('Show inputs')}
              className="studio-tool"
            >
              {showControls ? <PanelBottomClose className="h-4 w-4" /> : <PanelBottomOpen className="h-4 w-4" />}
            </button>
          {onStartNew && <button type="button" onClick={() => {setShowControls(true); onStartNew();}} className="studio-tool" data-tip={ui('New creation')}><Plus size={18}/><span className="sr-only">{ui('New creation')}</span></button>}

        </div>
      </div>)}

      <div ref={splitRef} className={cn("flex min-h-0 flex-1 flex-col overflow-hidden",!phoneLayout&&"min-[850px]:flex-row")} data-testid="generation-split">
        <aside ref={inputPanelRef} data-ui-role="generation-input" aria-label={ui('Generation input')} style={{'--input-width':inputWidth?inputWidth+'px':'35%'} as React.CSSProperties} id={controlsId} hidden={phoneLayout?mobilePanel!=='create':!showControls} className={cn("relative z-10 flex min-h-0 min-w-0 flex-col overflow-hidden bg-neutral-900/65",phoneLayout?(mobilePanel==='create'?"w-full flex-1":"!hidden"):(showControls?"shrink-0 border-t border-neutral-800 min-[850px]:order-first min-[850px]:border-r min-[850px]:border-t-0 max-h-[56%] w-full min-[850px]:max-h-none min-[850px]:w-[clamp(300px,var(--input-width),min(52%,620px))]":"!hidden"))}>
          {!phoneLayout&&<div className="flex min-h-11 shrink-0 items-center justify-between border-b border-neutral-800 px-3 py-2"><h3 className="text-sm font-semibold text-neutral-200">{ui('Create')}</h3><span className="text-xs text-neutral-400">{selectedModel.provider || modelVendor(selectedModel)}</span></div>}
          <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain p-3 custom-scrollbar" data-testid="generation-input-scroll">
            <div className="flex flex-col gap-3">
          {sectionForModel(selectedModel)==='music'&&onInspectLog&&<label className="text-xs text-neutral-400">{ui('Music results')} <select aria-label={ui('Open previous music result')} value="" onChange={e=>{const log=projectLogs.find(l=>l.id===e.target.value);if(log)onInspectLog(log);}} className="mt-1 w-full rounded-lg border border-neutral-700 bg-neutral-950 p-2 text-neutral-200"><option value="">{ui('Open previous results…')}</option>{projectLogs.filter(l=>l.status==='success'&&enabledModels([]).some(m=>m.id===l.modelId&&m.musicWorkflow)).slice(0,30).map(l=><option key={l.id} value={l.id}>{l.prompt||l.modelName} · {uiDate(l.timestamp,true)}</option>)}</select></label>}
          {isSeed3d(selectedModel.id)&&<div role="group" aria-label={ui('3D workflows')} className="grid grid-cols-2 gap-2">
            {WORKFLOWS.filter(w=>w.modality==='3d').map(w=><button key={w.id} type="button" aria-pressed={workflow===w.id} disabled={!enabledModels(disabledIds).some(m=>supportsWorkflow(m,w.id))} onClick={()=>{onWorkflowChange(w.id);setShowInputSettings(true);}} className={cn('rounded-xl border px-3 py-3 text-left text-sm disabled:opacity-40',workflow===w.id?'border-violet-400/60 bg-violet-500/15 text-violet-200':'border-neutral-700 text-neutral-300 hover:bg-neutral-800')}>{ui(w.label)}</button>)}
          </div>}
          {isDec28Tts(selectedModel.id)&&onSelectModel&&<VoiceModelSelect model={selectedModel} choose={m=>onSelectModel(m,'text-to-speech')}/>}
          <ComposerControls part="model" visible={visible} showQuickParameters={showInputSettings} model={selectedModel} workflow={workflow} onSelectModel={onSelectModel} values={displayedParams} onChange={(key,value)=>setParamValues(current=>({...current,[key]:value}))} onModels={()=>onOpenModelPane?.()} onMore={()=>setShowSettings(true)} policy={policy} onPolicy={setPolicy} provider={provider} onProvider={setProvider}/>
              {!isSeed3d(selectedModel.id)&&!isDec28Transcription(selectedModel.id)&&<><label htmlFor={controlsId+'-prompt'} className="text-xs font-medium text-neutral-300">{isAceSong(selectedModel.id)?ui('Song description'):isDec28Tts(selectedModel.id)?ui('Speaker 1 text'):ui('Prompt')}</label>
            <div className="w-full min-h-[100px] relative rounded-xl border border-neutral-700/50 bg-neutral-950 flex focus-within:ring-2 ring-indigo-500/50 focus-within:border-indigo-500/50 transition-all">
              <textarea
                id={controlsId+'-prompt'} aria-label={isDec28Tts(selectedModel.id)?ui('Speech prompt'):ui('Prompt')}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder={isDec28Tts(selectedModel.id)?ui('Write the words Speaker 1 should speak…'):ui('Describe what you want to create with {0}...', selectedModel.name)}
                className="w-full min-h-[100px] max-h-64 resize-y bg-transparent p-3 text-sm text-neutral-100 placeholder:text-neutral-600 focus:outline-none"
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                     e.preventDefault();
                     handleGenerate();
                  }
                }}
              />
            </div>
            {selectedModel.description&&(magi||selectedModel.id.startsWith("kling-4.5-preview/")||isDec28Model(selectedModel.id))&&<p className="text-xs text-neutral-400">{ui(selectedModel.description)}</p>}
            {isVideoSection && (
              <div data-testid="video-no-music-row" className="flex items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-950/15 px-2.5 py-1.5 text-xs">
                <div className="min-w-0">
                  <span className="font-semibold text-amber-100">{ui('No Music')}</span>
                  <span className="ml-1.5 text-[11px] text-amber-300">{ui('Dialogue & foley only')}</span>
                </div>
                <ToggleSwitch label={ui('No Music (Dialogue and foley only)')} checked={noMusic} onChange={toggleNoMusic} />
              </div>
            )}</>}
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" aria-expanded={showInputSettings} aria-controls={inputSettingsId}
              data-tip={showInputSettings ? ui('Hide inputs & settings') : ui('Show inputs & settings')}
              className="studio-tool"
              onClick={() => setShowInputSettings(value => !value)}>
              <SlidersHorizontal size={17}/><span className="sr-only">{showInputSettings ? ui('Hide inputs & settings') : ui('Show inputs & settings')}</span>
            </button>
            {happyWan && ['text-to-video','image-to-video','frames','reference'].includes(workflow) &&
              <div className="flex flex-wrap gap-1" role="group" aria-label={ui('HappyWan media inputs')}>
                {([{label:'First / last frame',mode:'image-to-video',active:workflow==='image-to-video'||workflow==='frames'},
                  {label:'Reference media',mode:'reference',active:workflow==='reference'}] as const).map(option =>
                  <button key={option.mode} type="button" aria-pressed={option.active}
                    className={cn('rounded-lg border px-3 py-1.5 text-xs',option.active
                      ? 'border-violet-400/60 bg-violet-500/15 text-violet-200' : 'border-neutral-700 text-neutral-300 hover:bg-neutral-800')}
                    onClick={() => {
                      if (!option.active) onWorkflowChange(option.mode);
                      setShowInputSettings(true);
                    }}>{ui(option.label)}</button>)}
              </div>}
          </div>
          {!modelEnabled&&<p role="alert" className="text-xs text-amber-300">{ui('This model is disabled. Choose an enabled model or open Settings → Model Manager.')}</p>}
          {draftError && <p role="status" className="text-xs text-amber-300">{ui(draftError)}</p>}
          {referenceError && <p role="alert" className="text-xs text-red-300">{ui(referenceError)}</p>}
          <div id={inputSettingsId} hidden={!showInputSettings}>
          <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">{!isSeed3d(selectedModel.id)&&<label className="flex items-center justify-between gap-2 text-xs text-neutral-400">{ui('Workflow')} <select aria-label={ui('Generation workflow')} data-tip={ui(WORKFLOWS.find(w=>w.id===workflow)?.hint??'')} value={workflow} onChange={e=>onWorkflowChange(e.target.value as Workflow)} className="min-w-0 rounded-lg border border-violet-500/30 bg-neutral-950 px-2 py-2 text-violet-200">{WORKFLOWS.filter(w=>w.id!=='all'&&(w.modality==='all'||w.modality===sectionForModel(selectedModel))&&enabledModels(disabledIds).some(m=>sectionForModel(m)===sectionForModel(selectedModel)&&supportsWorkflow(m,w.id))).map(w=><option key={w.id} value={w.id}>{ui(w.label)}</option>)}</select></label>}</div>
          {isMiniMaxH3 && <div className="rounded-xl border border-violet-500/25 bg-violet-500/5 p-3">
            <div className="flex flex-wrap items-center gap-3">
              <span className="flex items-center gap-1.5 text-xs font-medium text-violet-200"><Sparkles className="h-3.5 w-3.5"/>{ui('H3 Prompt Director')}</span>
              <select aria-label={ui('H3 prompt mode')} value={h3PromptMode} onChange={e=>setH3PromptMode(e.target.value as H3PromptMode)} className="rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-xs">
                <option value="original">{ui('Off · Original prompt')}</option><option value="enhanced">{ui('On · H3 enhanced')}</option><option value="compare">{ui('A/B · Generate both')}</option>
              </select>
              {h3PromptMode!=='original'&&<><label className="text-xs text-neutral-400">{ui('Creativity')} <select aria-label={ui('H3 creativity')} value={h3Creativity} onChange={e=>setH3Creativity(e.target.value as typeof h3Creativity)} className="ml-2 rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-xs text-neutral-200"><option value="restrained">{ui('Restrained')}</option><option value="balanced">{ui('Balanced')}</option><option value="bold">{ui('Bold')}</option><option value="extreme">{ui('Extreme')}</option></select></label><button type="button" disabled={isCompilingH3||!prompt.trim()} onClick={()=>void compileH3Prompt().catch(()=>{})} className="rounded-lg border border-violet-500/30 px-3 py-2 text-xs text-violet-200 disabled:opacity-40">{isCompilingH3?ui('Compiling…'):ui('Preview shot plan')}</button></>}
              {h3PromptMode==='compare'&&<span className="text-[11px] text-amber-300">{ui('Creates 2 videos · estimated')} {estimatedCredits==null?ui('2× cost'):ui('{0} credits total', estimatedCredits*2)}</span>}
            </div>
            {h3Error&&<p className="mt-2 text-xs text-red-300">{h3Error} {ui('· Start open-h3-ir locally or switch this option off.')}</p>}
            {h3Compilation&&<details className="mt-3 rounded-lg border border-neutral-800 bg-neutral-950/70 p-3 text-xs"><summary className="cursor-pointer text-violet-200">{ui('Compiled shot plan ·')} {h3Compilation.plan?.shots?.length||0} {ui('shots')}</summary><div className="mt-3 space-y-2 text-neutral-400">{h3Compilation.plan?.shots?.map(shot=><div key={shot.n}><span className="text-neutral-200">{shot.from}{ui('s–')}{shot.to}{ui('s')}</span> · {shot.what_happens}<span className="text-neutral-500"> · {shot.camera}</span></div>)||<p>{ui('Context-IR is ready.')}</p>}<details><summary className="cursor-pointer text-neutral-300">{ui('View compiled Context-IR')}</summary><pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded bg-black p-3 text-[10px]">{h3Compilation.prompt}</pre></details></div></details>}
          </div>}
          {pixverse7Reference&&<p className="text-xs text-neutral-400">{ui('Refer to assets by the displayed @Image1, @Video1 or @Audio1 names followed by a space. Reference video seconds are also billed.')}</p>}
          {muse&&<div className="space-y-1 text-xs text-neutral-300" data-testid="muse-input-help">
            {workflow==='text-to-video'?<>
              <p>{ui('Use a prompt alone or add references in Advanced parameters.')}</p>
              <button type="button" className="min-h-9 rounded-lg border border-violet-400/50 px-3 text-violet-200"
                onClick={()=>{setShowSettings(false);onWorkflowChange('reference');}}>
                {ui('Reference media')} · {museMedia.reduce((n,p)=>n+(paramValues[p.local]?.length??0),0)}
              </button>
            </>:<p>{ui(workflow==='image-to-video'?'To start from the first image, specify “Use @Image1 as the first frame” in your prompt.':
              workflow==='extend'?'Describe what follows the previous shot. The result is a separate clip.':
              'Refer to files in order using @Image1, @Video1 and @Audio1.')}</p>}
          </div>}
          {inlineFiles.length > 0 && <div className="flex flex-wrap gap-3">
            {inlineFiles.filter(p => !extraViews.includes(p)).map(renderInput)}
            {extraViews.length > 0 && <details key={selectedModel.id} data-testid="extra-3d-views"
              className="w-full rounded-lg border border-neutral-800 text-xs text-neutral-300">
              <summary className="cursor-pointer p-3">
                {ui('Other views')} · {extraViews.filter(p=>valuesAsArray(paramValues[p.key]).length).length}/{extraViews.length}
              </summary>
              <div className="flex flex-wrap gap-2 px-2 pb-2">{extraViews.map(renderInput)}</div>
            </details>}
          </div>}

          </div>
          </div>

            {!muse && !isDec28Model(selectedModel.id) && !wan30 && !isPixverse7(selectedModel.id) && !isSeed3d(selectedModel.id)&&!isKling45(selectedModel.id)&& showInputSettings && usesMediaInput && (selectedModel.supportsImageUpload || selectedModel.supportsVideoUpload) && (!firstImageParameter(selectedModel,workflow) || selectedModel.supportsVideoUpload && !selectedModel.supportsImageUpload) && (
              <div
                className="flex shrink-0 flex-wrap gap-2 rounded-xl"
                onDragOver={(e) => {
                  if (e.dataTransfer.types.includes('application/x-kie-media')) {
                    e.preventDefault();
                  }
                }}
                onDrop={handleSourceDrop}
              >
                {fileData && (
                  <div className="relative group h-16 w-20 overflow-hidden rounded-xl border border-neutral-700 bg-neutral-800">
                    {fileData.type === 'video' ? (
                       <video src={fileData.bgUrl} className="w-full h-full object-cover" />
                    ) : (
                       <img src={fileData.bgUrl} alt={ui('Upload')} className="w-full h-full object-cover" />
                    )}
                    <button
                      onClick={() => setFileData(null)}
                      className="absolute inset-0 bg-black/60 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity text-xs font-semibold text-white"
                    >
                      {ui('Remove')}
                    </button>
                  </div>
                )}

                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="group flex h-16 w-20 flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-neutral-700 text-neutral-400 transition-all hover:border-neutral-500 hover:bg-neutral-800"
                >
                  <Upload className="w-5 h-5 group-hover:-translate-y-1 transition-transform" />
                  <span className="text-xs font-medium text-center leading-tight">{['image-to-video','frames'].includes(workflow)?ui('Add starting image'):workflow==='reference'?ui('Add reference'):selectedModel.supportsVideoUpload&&!selectedModel.supportsImageUpload?ui('Add video'):ui('Add image')}</span>
                </button>
                {selectedModel.supportsImageUpload && <button type="button" className="rounded-xl border border-violet-500/40 px-3 py-2 text-xs text-violet-200" onClick={() => setLibraryPicker('source')}>{ui('Library / Video frame')}</button>}
                <input
                  type="file"
                  ref={fileInputRef}
                  className="hidden"
                  accept={uploadAccept}
                  onChange={handleFileDrop}
                />
              </div>
            )}
          <ComposerControls part="parameters" visible={visible} showQuickParameters={showInputSettings} model={selectedModel} workflow={workflow} onSelectModel={onSelectModel} values={displayedParams} onChange={(key,value)=>setParamValues(current=>({...current,[key]:value}))} onModels={()=>onOpenModelPane?.()} onMore={()=>setShowSettings(true)} policy={policy} onPolicy={setPolicy} provider={provider} onProvider={setProvider}/>
              {showSettings && selectedModel.params && <section role="region" aria-label={ui('Advanced parameters')} className="min-w-0 rounded-lg border border-neutral-700 bg-neutral-950/50 p-3">
                <div className="mb-3 flex shrink-0 items-center justify-between gap-3">
                  <button onClick={()=>setShowSettings(false)} aria-label={ui('Close parameters')} className="text-xs text-neutral-400">{ui('✕ Advanced parameters')}</button>
                  <div className="grid grid-cols-2 gap-1 rounded-md border border-neutral-800 bg-neutral-950 p-1">
                    <button
                      type="button"
                      onClick={() => setSettingsView('form')}
                      className={cn(
                        'rounded px-2 py-1 text-[11px] font-semibold uppercase tracking-wider transition-colors',
                        settingsView === 'form' ? 'bg-neutral-700 text-neutral-100' : 'text-neutral-500 hover:text-neutral-200'
                      )}
                    >
                      {ui('Form')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSettingsView('json')}
                      className={cn(
                        'rounded px-2 py-1 text-[11px] font-semibold uppercase tracking-wider transition-colors',
                        settingsView === 'json' ? 'bg-indigo-500 text-white' : 'text-neutral-500 hover:text-neutral-200'
                      )}
                    >
                      JSON
                    </button>
                  </div>
                </div>
                {settingsView === 'json' ? (
                  <div className="flex min-h-0 flex-1 flex-col gap-3">
                    <div className="flex shrink-0 items-center justify-between gap-2">
                      <span className="text-xs text-neutral-500">{ui('Current input')}</span>
                      <button
                        type="button"
                        onClick={() => navigator.clipboard?.writeText(inputJson)}
                        className="flex items-center gap-1.5 rounded-md border border-neutral-800 px-2 py-1 text-xs text-neutral-400 transition hover:bg-neutral-800 hover:text-neutral-100"
                      >
                        <Copy className="h-3 w-3" />
                        {ui('Copy')}
                      </button>
                    </div>
                    <pre className="min-h-0 flex-1 overflow-auto rounded-lg border border-neutral-800 bg-neutral-950 p-3 font-mono text-[11px] leading-relaxed text-neutral-300 custom-scrollbar">
                      {inputJson}
                    </pre>
                  </div>
                ) : (
                  <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1 custom-scrollbar">
                {advancedParams.length === 0 && <p className="text-sm text-neutral-400">{ui('This model’s settings are in the composer. Use JSON to inspect the current input.')}</p>}
                {advancedParams.map((param) => (
                  <div key={param.key} className="space-y-2">
                    <label className="text-sm font-medium text-neutral-300 block">
                      {ui(param.name)}
                    </label>
                    {param.description && (
                      <p className="text-xs leading-relaxed text-neutral-500">
                        {ui(param.description)}
                      </p>
                    )}
                    {param.type === 'select' && param.options && (
                      <select
                        aria-label={ui(param.name)}
                        value={displayedParams[param.key] ?? param.defaultValue ?? ''}
                        onChange={(e) => setParamValues({...paramValues, [param.key]: e.target.value})}
                        className="w-full bg-neutral-950 border border-neutral-800 rounded-lg p-2 text-sm text-neutral-200 focus:outline-none focus:border-indigo-500 transition-colors cursor-pointer"
                      >
                        {param.key === 'model' && retiredVeo && <option value={paramValues.model} disabled>{ui('Retired Veo tier. Select Lite to continue.')}</option>}
                        {param.options.map(opt => (
                          <option key={opt.value} value={opt.value}>{ui(opt.label)}</option>
                        ))}
                      </select>
                    )}
                    {param.type === 'voice-select' && param.options && (
                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => {
                            setOpenVoiceParamKey(openVoiceParamKey === param.key ? null : param.key);
                            setVoiceSearch('');
                          }}
                          className="flex w-full items-center justify-between rounded-lg border border-neutral-800 bg-neutral-950 p-2 text-left text-sm text-neutral-200 transition-colors hover:border-neutral-700 focus:outline-none focus:border-indigo-500"
                        >
                          <span className="truncate">
                            {getVoiceValues(param).length > 0
                              ? getVoiceValues(param).map((value) => ui(param.options?.find((option) => String(option.value) === value)?.label || value)).join(', ')
                              : ui('Select voice')}
                          </span>
                          <span className="text-xs text-neutral-500">
                            {param.multiple ? `${getVoiceValues(param).length}/${param.maxItems || param.options.length}` : ''}
                          </span>
                        </button>

                        {openVoiceParamKey === param.key && (
                          <div className="absolute z-30 mt-2 w-full overflow-hidden rounded-lg border border-neutral-700 bg-neutral-900 shadow-2xl">
                            <div className="border-b border-neutral-800 p-2">
                              <div className="flex items-center gap-2 rounded-md border border-neutral-800 bg-neutral-950 px-2 py-1.5">
                                <Search className="h-3.5 w-3.5 text-neutral-500" />
                                <input
                                  value={voiceSearch}
                                  onChange={(event) => setVoiceSearch(event.target.value)}
                                  placeholder={ui('Search voices...')}
                                  className="w-full bg-transparent text-xs text-neutral-200 placeholder:text-neutral-600 focus:outline-none"
                                />
                              </div>
                            </div>
                            <div className="max-h-72 overflow-y-auto p-1">
                              {param.options
                                .filter((option) => {
                                  const haystack = `${option.label} ${ui(option.label)} ${option.value} ${option.description || ''} ${option.group || ''}`.toLowerCase();
                                  return haystack.includes(voiceSearch.trim().toLowerCase());
                                })
                                .map((option) => {
                                  const value = String(option.value);
                                  const selected = getVoiceValues(param).includes(value);
                                  return (
                                    <div
                                      key={value}
                                      className={cn(
                                        "flex items-center gap-2 rounded-md px-2 py-2 text-left transition-colors",
                                        selected ? "bg-indigo-500/10 text-indigo-200" : "text-neutral-300 hover:bg-neutral-800"
                                      )}
                                    >
                                      <button
                                        type="button"
                                        onClick={() => setVoiceValue(param, value)}
                                        className="flex min-w-0 flex-1 items-center gap-2 text-left"
                                      >
                                        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-neutral-800 text-xs text-neutral-400">
                                          {option.label.slice(0, 1)}
                                        </span>
                                        <span className="min-w-0">
                                          <span className="block truncate text-sm font-medium">{ui(option.label)}</span>
                                          <span className="block truncate text-xs text-neutral-500">{ui(option.description??'')}</span>
                                        </span>
                                      </button>
                                      {selected && <Check className="h-4 w-4 shrink-0 text-indigo-300" />}
                                    </div>
                                  );
                                })}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                    {param.type === 'number' && (
                      <input
                        aria-label={ui(param.name)}
                        type="number"
                        min={param.min}
                        max={param.max}
                        step={param.step}
                        value={paramValues[param.key] ?? ''}
                        onChange={(e) => setParamValues({...paramValues, [param.key]: e.target.value===''?'':parseFloat(e.target.value)})}
                        className="w-full bg-neutral-950 border border-neutral-800 rounded-lg p-2 text-sm text-neutral-200 focus:outline-none focus:border-indigo-500 transition-colors"
                      />
                    )}
                    {param.type === 'text' && param.key === taskKey && eligibleTasks.length > 0 && <select
                      aria-label={ui('Prior project task')} className="w-full bg-neutral-950 p-2" value={paramValues[taskKey] || ''}
                      onChange={e => {
                        const log = eligibleTasks.find(item => item.providerTaskId === e.target.value);
                        setParamValues({...paramValues,[taskKey]:e.target.value,
                          ...(selectedModel.id === 'google/gemini-omni-flash-1-2-extend' ?
                            {__inheritedResolution:log?.settingsSnapshot?.resolution || log?.settingsSnapshot?.__inheritedResolution,
                              __inheritedDuration:log?.settingsSnapshot?.__resultDuration ?? log?.settingsSnapshot?.duration} : {})});
                      }}><option value="">{ui('Choose a prior task')}</option>
                      {eligibleTasks.map(log => <option key={log.id} value={log.providerTaskId}>{log.prompt || log.modelName}</option>)}</select>}
                    {param.type === 'text' && (
                      <textarea
                        value={paramValues[param.key] || ''}
                        onChange={(e) => setParamValues({...paramValues, [param.key]: e.target.value,...(param.key === taskKey ? {__inheritedResolution:undefined,__inheritedDuration:undefined} : {})})}
                        className="w-full h-20 resize-none bg-neutral-950 border border-neutral-800 rounded-lg p-2 text-sm text-neutral-200 focus:outline-none focus:border-indigo-500 transition-colors"
                        placeholder={ui('Optional')}
                      />
                    )}
                    {param.type === 'slider' && (
                      <div className="space-y-1">
                        <div className="flex justify-between text-xs text-neutral-400">
                          <span>{param.min}</span>
                          <span>{paramValues[param.key]}</span>
                          <span>{param.max}</span>
                        </div>
                        <input
                          type="range"
                          min={param.min}
                          max={param.max}
                          step={param.step}
                          value={paramValues[param.key] ?? param.defaultValue}
                          onChange={(e) => setParamValues({...paramValues, [param.key]: e.target.value===''?'':parseFloat(e.target.value)})}
                          className="w-full accent-indigo-500"
                        />
                      </div>
                    )}
                    {param.type === 'boolean' && (
                      <ToggleSwitch label={ui(param.name)} checked={Boolean(paramValues[param.key] ?? false)} onChange={next=>setParamValues(current=>({...current,[param.key]:next,...(param.key==='draft'&&next&&selectedModel.id.startsWith('kling-4.5-preview/')?{resolution:'480p'}:{})}))}/>
                    )}
                    {param.type === 'file' && (
                      <div
                        className="rounded-lg border border-dashed border-neutral-800 bg-neutral-950/50 p-2 transition-colors hover:border-neutral-700"
                        onDragOver={(event) => {
                          if (!event.dataTransfer.types.includes('application/x-kie-media') && !event.dataTransfer.types.includes('Files')) return;
                          event.preventDefault();
                          event.dataTransfer.dropEffect = 'copy';
                        }}
                        onDrop={(event) => applyParamSourceDrop(event, param)}
                      >
                        {valuesAsArray(paramValues[param.key]).length > 0 && (
                          <div className={cn(
                            "mb-2 grid gap-2",
                            param.multiple ? "grid-cols-2" : "grid-cols-1"
                          )}>
                            {valuesAsArray(paramValues[param.key]).map((value, index) => (
                              <div key={`${String(value)}-${index}`} className="group relative overflow-hidden rounded-md border border-neutral-800 bg-neutral-900">
                                {getParamPreviewKind(param.accept, value) === 'video' ? (
                                  <video
                                    src={String(value)}
                                    className="h-16 w-full object-cover"
                                    muted
                                    loop
                                    playsInline
                                  />
                                ) : getParamPreviewKind(param.accept, value) === 'image' ? (
                                  <img
                                    src={String(value)}
                                    alt={ui('{0} preview {1}', ui(param.name), index + 1)}
                                    className="h-16 w-full object-cover"
                                  />
                                ) : (
                                  <div className="flex h-16 items-center px-3 text-xs text-neutral-400">
                                    {String(value).split('/').pop() || ui('Attached file')}
                                  </div>
                                )}
                                <button
                                  className="absolute inset-0 flex items-center justify-center bg-black/60 text-xs font-semibold text-white opacity-0 transition-opacity group-hover:opacity-100"
                                  onClick={() => removeParamFile(param, index)}
                                >
                                  {ui('Remove')}
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                        <div className="flex items-center gap-2">
                        <button
                          className="px-3 py-1.5 rounded-md bg-neutral-800 hover:bg-neutral-700 text-sm border border-neutral-700 transition"
                          onClick={() => {
                            const input = document.createElement('input');
                            input.type = 'file';
                            input.accept = param.accept || '*/*';
                            input.multiple = Boolean(param.multiple);
                            input.onchange = async (e: any) => {
                              const files = Array.from(e.target.files || []) as File[];
                              await uploadParamFiles(param,files);
                            };
                            input.click();
                          }}
                        >
                          {param.multiple ? ui('Upload files') : ui('Upload file')}
                        </button>
                        {libraryButton(param)}
                        {valuesAsArray(paramValues[param.key]).length > 0 && (
                          <div className="flex items-center gap-1">
                            <span className="text-xs text-green-400 truncate w-20">
                              {param.multiple ? ui('{0} loaded', valuesAsArray(paramValues[param.key]).length) : ui('Loaded')}
                            </span>
                            <button className="text-neutral-500 hover:text-red-400" onClick={() => setParamValues({...paramValues, [param.key]: param.multiple ? [] : ''})}>&times;</button>
                          </div>
                        )}
                        </div>
                        <div className="mt-2 flex items-center gap-1.5 text-[11px] text-neutral-500">
                          <Link2 className="h-3 w-3" />
                          <span>{ui('Drop matching media from Activity Log here')}</span>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
                  </div>
                )}

              </section>}
            </div>
          </div>
          <div data-testid="generate-footer" className="relative shrink-0 space-y-2 border-t border-neutral-800 bg-neutral-900 px-3 py-2.5">
          {shortfall !== null && <p role="status" className="text-left text-xs font-medium text-red-300">
            {ui('Short by')} {shortfall} {ui('Kie credits. Top up or adjust the generation settings.')}
          </p>}
          {estimate && estimatedUsd !== null ? (
            <div className="flex items-start justify-start gap-2 text-xs text-neutral-400">
              <Wallet className="w-3.5 h-3.5 text-emerald-400" />
              <span>
                {ui('Estimated ·')} {estimate.provider}: <span className="font-semibold text-neutral-200">${(Number(estimatedUsd)*batchMultiplier).toFixed(4)}</span>{totalCredits != null && <> · <span className={shortfall !== null?'font-semibold text-red-300':'font-semibold text-neutral-200'}>{totalCredits} {ui('credits')}</span></>}
                <span> {ui('· Final cost reported separately')}</span>
                {fileData?.type === 'video' && fileData.duration && selectedModel.creditEstimator?.billsSourceVideoDuration && (
                  <span> {ui('(includes')} {formatSeconds(fileData.duration)} {ui('source)')}</span>
                )}
              </span>
              {selectedModel.creditEstimator?.label && (
                <span className="text-neutral-600">({ui(selectedModel.creditEstimator.label)})</span>
              )}
            </div>
          ) : (
            <div className="flex items-start justify-start gap-2 text-xs text-amber-400">
              <Wallet className="w-3.5 h-3.5" />
              <span>{estimateError?.startsWith('Required input: ')?ui('Required input: {0}', estimateError.slice(16)):ui(estimateError || estimate?.cost.source || '') || ui('Checking estimated cost…')}</span>
            </div>
          )}            <button
              onClick={handleGenerate}
              disabled={isSubmitting || isCompilingH3 || !canSubmit}
              className={cn(
                "flex h-11 w-full shrink-0 justify-center items-center gap-2 rounded-lg px-3 font-medium shadow-lg transition-all",
                isSubmitting
                  ? "bg-indigo-500/50 text-white cursor-not-allowed"
                  : shortfall !== null ? "border border-red-400/60 bg-neutral-900 text-red-300 hover:bg-neutral-800" : "bg-indigo-500 hover:bg-indigo-400 text-white"
              )}
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  {ui('Submitting...')}
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  {totalCredits != null && <span className={shortfall !== null?'font-semibold text-red-300':undefined}>{totalCredits} {ui('cr')}</span>}
                  {h3PromptMode==='compare'&&isMiniMaxH3?ui('Generate A/B'):isSeed3d(selectedModel.id)?ui('Generate 3D'):workflow==='score-transcription'?ui('Transcribe score'):workflow==='text-to-music'?ui('Generate song'):ui('Generate')}
                </>
              )}
            </button>
          </div>
        </aside>
        {!phoneLayout&&showControls&&<div role="separator" tabIndex={0} aria-label={ui('Resize input panel')} aria-orientation="vertical" aria-valuemin={300} aria-valuemax={620} aria-valuenow={inputWidth??380} aria-valuetext={inputWidth?inputWidth+' ' + ui('pixels'):ui('Automatic width')}
          className="order-2 hidden w-1.5 shrink-0 cursor-col-resize touch-none bg-neutral-800/60 transition-colors hover:bg-violet-500 focus-visible:bg-violet-500 focus-visible:outline-none min-[850px]:block"
          onPointerDown={event=>{if(event.button!==0)return;event.currentTarget.setPointerCapture(event.pointerId);}}
          onPointerMove={event=>{if(event.currentTarget.hasPointerCapture(event.pointerId)&&splitRef.current)resizeInput(event.clientX-splitRef.current.getBoundingClientRect().left);}}
          onPointerUp={event=>{if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);}}
          onKeyDown={event=>{if(event.key==='ArrowLeft'||event.key==='ArrowRight'){event.preventDefault();resizeInput((inputPanelRef.current?.clientWidth||380)+(event.key==='ArrowRight'?24:-24));}}}/>}
        <section ref={outputPanelRef} data-ui-role="output-preview" aria-label={ui('Output preview')} hidden={phoneLayout&&mobilePanel!=='results'} className={cn("flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-neutral-950",phoneLayout?(mobilePanel==='results'?"w-full":"!hidden"):"order-first min-[850px]:order-last")}>
          <div className="flex min-h-11 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-neutral-800 px-3 py-2">
            <div className="flex items-center gap-2"><h3 className="text-sm font-semibold text-neutral-200">{frontPreview ? ui('Source image') : ui('Preview')}</h3>{legacyRemix&&<span className="text-xs text-amber-300" title={ui('Older results may contain expired links or missing references. Review inputs before generating.')}>{ui('Legacy recipe')}</span>}<span role="status" className="text-xs text-neutral-400">{isActiveLogGenerating?ui('Generating…'):latestLog?.status==='failed'?ui('Failed'):showFileOutput||showTextOutput?ui('Ready'):frontPreview?'':ui('Idle')}</span></div>
            <div className="flex flex-wrap items-center gap-1.5">
              {latestLog?.type==='image'&&latestLog.mediaUrl&&onEditImage&&<button type="button" className="rounded-lg border border-violet-500/30 px-2 py-1.5 text-xs text-violet-200" onClick={()=>onEditImage(latestLog.mediaUrl!)}>{ui('Edit image')}</button>}
              {(latestLog?.mediaUrl||showTextOutput) && <button type="button" onClick={onInspect} className="flex items-center gap-1 rounded-lg border border-neutral-700 px-2 py-1.5 text-xs text-neutral-200" title={ui('Open full-size result')}><Maximize2 className="h-3.5 w-3.5"/>{ui('Inspect')}</button>}
            </div>
          </div>
          <div className="flex min-h-0 w-full flex-1 items-center justify-center overflow-hidden relative">
            <AnimatePresence mode="wait">
              <motion.div
                key={isActiveLogGenerating ? 'generating' : (showFileOutput ? 'output' : 'empty')}
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="absolute inset-0 w-full h-full backdrop-blur-3xl"
              >
                {renderOutput()}
              </motion.div>
            </AnimatePresence>
          </div>
        </section>
      </div>
      {libraryPicker && <MediaSourcePicker projectId={projectId}
        kind={libraryPicker === 'source' ? 'image' : libraryPicker.accept?.startsWith('video/') ? 'video' :
          libraryPicker.accept?.startsWith('audio/') ? 'audio' : 'image'} title={ui('Choose {0}', libraryPicker === 'source' ? (['image-to-video','frames'].includes(workflow) ? 'First frame' : 'Reference image') : libraryPicker.name)} onClose={() => setLibraryPicker(null)}
        multiple={selectedModel.id!=='pixverse-v7/image-to-video'&&libraryPicker!=='source' && !!libraryPicker.multiple}
        maxSelection={libraryPicker==='source'||selectedModel.id==='pixverse-v7/image-to-video' ? 1 : Math.max(0,(libraryPicker.maxFiles ?? Infinity)-valuesAsArray(paramValues[libraryPicker.key]).length)}
        excludedUrls={libraryPicker==='source'||selectedModel.id==='pixverse-v7/image-to-video' ? [] : valuesAsArray(paramValues[libraryPicker.key]).map(String)}
        onChooseMany={urls=>{if(libraryPicker!=='source')appendParamFiles(libraryPicker,urls);setMobilePanel('create');setShowControls(true);setLibraryPicker(null);}}
        onChoose={url => {
        if (libraryPicker === 'source') applySourceUrl('image', url);
        else appendParamFiles(libraryPicker, [url]);
        setMobilePanel('create');setShowControls(true); setLibraryPicker(null);
      }}/>}
    </div>
  );
}
