import {createFramePairTake,failSubmission} from '../models/shootingTakes';
import {CameraDesk} from './camera/CameraDesk';
import type {HybridProps} from './hybrid/shared';
import {useCameraTake,type CameraSave} from '../models/cameraTake';
import {isShootingTarget,maxOverlayTracks} from '../models/videoTracks';
import {addsGuidePicture, shootingReferencePlan, workshopVideos} from '../models/shootingReferences';
import {MonitorModes, type MonitorLayout} from './EditorMonitor';
import {shotDisplayName} from '../models/editorLabels';
import {PanelLeftClose, PanelLeftOpen, ListFilter, MonitorPlay, Blend, Images, FolderInput, ListPlus, ZoomIn} from 'lucide-react';
import {editorReference} from '../models/workshopEntry';
import {ui,uiDate} from '../i18n';
import {ProjectFormatControls} from './ProjectFormatControls';
import {projectRatioLabel} from '../models/projectFormat';
import {workspaceDialog} from '../ui/workspaceDialog';
import {useTrackHeight} from './TrackHeight';
import {TimelineTrackHeader} from './TimelineTrackHeader';
import {timelineTracks,editTimelineTrack,freeAudioTrack,type TrackAction} from '../models/timelineTracks';
import {TimelineToolbarScroll,TimelineToolbarPopover} from './TimelineToolbar';
import {MediaSourcePicker} from './MediaSourcePicker';
import {assetFilename as filename, inProject, matchesAsset, sortAssets} from '../models/librarySort';
import {useLibraryRevision} from '../lib/libraryEvents';
import {confirmLibraryDelete, deleteLibraryAssets, deletionStatus} from '../ui/libraryDelete';
import {AssetPreviewModal} from './AssetPreviewModal';
import {isDeleteKey, isWritableText} from '../models/workspaceNavigation';
import {gapTarget,fitLibraryGap} from '../models/gapPlacement';
import {AuditionPanel,StackDialog} from './AuditionPanel';
import {activateShootingTake,chooseTakes,keep,markTake,sourceLabel,stackTracks,swapPicture,unstackTracks,type Choice,type Mark,type Timing} from '../models/audition';
import {CutViewer,CutControls} from './CutViewer';
import {cutPair,around,type ReviewTarget} from '../models/cutReview';
import {GeometryControls,KeyframeEditor,KeyMarkers,type KeyCopy,type KeySelection} from './KeyframeEditor';
import {frameStyle,changeAnchor,needsGeometry} from '../models/geometry';
import {PrecisionDialog,type EditDialog,type CopiedAttributes} from './PrecisionDialog';
import {adjacentCut,editSpan,matchSource,nudgeClips} from '../models/editing';
import {audioTrackKey} from '../models/sessionPlayback';
import {lanes,laneNames,extraLanes,axes,editLane,points,valueAt,audioSlice,automationSlice,type Lane,type Axis} from '../models/automation';
import {matchBridge,editedFrameAt} from '../models/gapFrames';
import {FramePromptButton,sourceSnapshot,type FramePromptActions} from './FramePromptDialog';
import {frameContext} from '../models/framePrompt';
import type {PanelPrompt} from '../models/framePromptTypes';
import {pictureLocation} from '../models/productionSession';
import {adjacentAnchor,adjacentTarget,insertAdjacentShot,type AdjacentTarget,type ShotSide} from '../models/adjacentShot';
import {storyPlayback,getSequenceById} from '../models/storyHierarchy';
import {submitSound,submitContinuation} from '../models/sessionSubmit';
import {validProductionSoundDraft,type ProductionSoundDraft} from '../models/productionSoundHandoff';
import {ProductionSessionPanel} from './session/ProductionSessionPanel';
import type { SessionProps } from './session/controls';
import {AssetPromptDetails} from './AssetPromptDetails';
import {newPrompt,planSession,applySession,type SessionCommand} from '../models/sessionCommands';
import {openDelivery,editDelivery} from '../models/guideProduction';
import {keepSessionPlan,keepImportedPrompt,liveShotBundle,sessionShooting,type SessionShot} from '../models/sessionShooting';
import {promptText,sessionAssetIds,seconds,sceneEnd,pictureClips} from '../models/productionSession';
import {TakeContext,ShotContext} from './TakeProject';
import {placeTakes,usesTake,compSequence,activeComp,linkTakeClips,crossesTakeCut} from '../models/takeStack';
import {TakeLanes,SwipeLane,stackRows} from './TakeLanes';
import {forkBundle,independentShot,putVersion,type BundleVersion} from '../models/shootingBundles';
import {AudioVolumeLine} from './AudioVolumeLine';
import {AudioFades,audioFadeLimit} from './AudioFades';
import {pictureSequence,realtimeMix,pictureWithAudition} from '../models/realtimeMix';
import {useLiveMatches} from './useLiveMatches';
import {reconcileSound,type LiveMeters} from '../models/audioEdit';
import {splitWithSound} from '../models/sequence';
import {TrackMixer,SoundNumber} from './TrackMixer';
import {SoundPanel,SoundLabel,SoundLane,useSoundEdit} from './AudioTools';
import type {TrackState} from '../models/assets';
import {MacMonitor} from './MacMonitor';
import {usePlayheadDrag} from './usePlayheadDrag';
import {ScrubVideo} from './ScrubVideo';
import {seekPreviewMedia,cancelMediaScrub,hasPendingMediaScrub} from '../models/scrubMedia';
import {inspectCadence,timelineRates} from '../models/timelineClock';
import {PREVIEW_QUALITIES, normalizePreviewQuality, type PreviewQuality} from '../models/previewQuality';
import {supportsDropFrame} from '../models/timebase';
import {
  approveAllPendingUpscales,
  approveClipUpscale,
  clipSourceShortSide,
  countPendingUpscales,
  discardClipUpscale,
  estimateSingleUpscaleCost,
  planBatchUpscale,
  reapplyClipUpscale,
  resolutionLabel,
  revertClipUpscale,
  stageAssetUpscaleReview,
  stageClipUpscaleReview,
  topazFactorForTarget,
  upscaleApiParamFor,
  type UpscaleTargetResolution,
  type VideoUpscaleModelId,
} from '../models/clipUpscale';
import {UpscaleCompareCanvas} from './UpscaleCompareCanvas';
import {MODEL_REGISTRY,defaultsFor} from '../models/registry';
import {ExtendClipPanel} from './ExtendClipPanel';
import {inspectExtendContext,insertExtendedClipAfter} from '../models/clipExtend';
import {TimelineAgentPanel} from './TimelineAgentPanel';
import {SCENE_BIN_CATEGORIES,assetMatchesSceneCategory,tagForSceneCategory,type SceneBinCategory} from '../models/sceneBin';
import {nativeLiveSegments} from '../models/macMonitor';
import {DirectMonitor} from './DirectMonitor';
import {directPlaybackPlan} from '../models/directPlayback';
import {useShootingTracks} from './ShootingTracks';
import {convertPlan,emptyPlan,validPlan,referenceIds,trackColors,type ShootingPlan} from '../models/shooting';
import {createLocalId} from '../lib/localId';
import {ClipValueSlider} from './ClipValueSlider';
import {clipBlurRange,clipColorBipolarRange,clipColorPositiveRange,clipFadeRange,clipHueRange,clipPanRange,clipScaleRange,clipSpeedRange,clipVolumeRange} from '../models/clipControls';
import {COLOR_PRESETS,activeAdjustmentsAt,clipColorCssFilter,clipVignetteCss,hasClipColor,mergeClipColors} from '../models/colorPresets';
import {BUILTIN_FILM_LUTS,parseCubeLut} from '../models/cubeLut';
import {AudioWaveform} from './AudioWaveform';
import {EditorPanelDivider} from './EditorPanelDivider';
import {defaultEditorLayout,editorLayoutKey,editorLibraryMin,editorInspectorMin,editorUpperMin,readEditorLayout,resolveEditorLayout} from '../models/editorLayout';
import {editorShortcut,shortcutHint,shortcutText} from '../models/editorShortcuts';
import {ShortcutGuide} from './EditorShortcutsPanel';
import {useAgentTools} from './agent/agentBridge';
import {motionContext,motionDimensions,type MotionCue} from '../models/motion';
import type {MotionDraft} from './motion/MotionDialog';
import {WandSparkles} from 'lucide-react';
import {useEditorShortcuts} from './useEditorShortcuts';
import {NavigationOverlayContext,useEditorMenu,type EditorActions} from '../ui/editorActions';
import {TimelineFilmstrip} from './TimelineFilmstrip';
import {previewRecipe,previewContractError,previewDurationMatches,previewRestartMessage,sequencePreviewProtocol} from '../models/sequencePreview';
import {ToggleSwitch} from '../ui/ToggleSwitch';
import React, {useEffect,useState,useRef,useLayoutEffect} from 'react';
import {createPortal} from 'react-dom';
import {AUDIO_EQ_PRESETS, CLIP_MOTIONS, CLIP_TRANSITIONS, MARKER_COLORS, TITLE_STYLES, type AssetKind, type AudioEqPreset, type ClipColor, type ClipMotionType, type ClipTransitionType, type MarkerColor, type ProductionAsset, type ProductionLibrary, type ProductionStudio, type SequenceAudio, type SequenceClip, type SequenceOverlay, type SequenceTitle, type SharedAsset, type TimelineMarker, type TitleStyle} from '../models/assets';
import {MediaThumbnail} from './MediaThumbnail';
import {readMediaMetadata} from '../models/mediaMetadata';
import {RevealInFinder} from './RevealInFinder';
import type {GenerationLog} from '../types';
import {TimelineGeneratePanel} from './TimelineGeneratePanel';
import {activeTitlesAt,applyClipSpeedWithRipple,audioTrackCountFor,audioTrackIndex,clipDuration,clipMotionTransformAt,clipOpacityAt,clipSpeed,clipSourceTime,clipFlipTransform,clipTransformAt,computeMultiMoveMinDelta,expandLinkedSelection,exportTitlesToSrt,findSnapTime,insertClipAtPlayhead,insertGapAtPlayhead,isTrackAudible,transparentPicture,linkClips,liftForGap,moveOverlayClipToV1,moveSelectedClips,moveV1ClipOffset,moveV1ClipToOverlay,overlayFramesAt,overlayTrackCountFor,overlayTrackIndex,reorderV1Clip,rippleCloseGap,rippleTrimClipAtPlayhead,selectClipsFromTime,sequenceDuration,parkedGapPreviewTime,sequenceGaps,sequenceLayout,sequenceFrameAt,sequenceTransitionAt,timelineTotalDuration,trimClip,splitSequence,timelineTimecode,timelineRuler,preservesLockedClips,sequenceSceneMarkers,underlayTrackCountFor,unlinkClips,upsertTransformKeyframe,videoTrackKey,type TimelineGap} from '../models/sequence';
import {applyFitToGap} from '../models/shootingPhaseC';
import {placeFramePair, type TimelineGenJob,type TimelineGenTarget} from '../models/timelineGenerate';
import {
  ScrollText, Radio, Network, PackageCheck, Bot,
  ArrowRightFromLine,
  ChevronLeft, ChevronRight, StepBack, StepForward, SlidersVertical, ScanLine, Video as VideoIcon,
  Camera,
  Check,
  ClipboardPaste,
  Copy,
  Download,
  Film,
  Flag,
  FolderOpen,
  Keyboard,
  Layers,
  LayoutGrid,
  Link2,
  List,
  Lock,
  Magnet,
  MoreHorizontal,
  Maximize2,
  Minimize2,
  Minus,
  Move,
  AudioLines,
  Music,
  Palette,
  PanelLeft,
  PanelRight,
  Pause,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  Scissors,
  Search,
  Sliders,
  Sparkles,
  Trash2,
  Type,
  Undo2,
  Unlink,
  Unlock,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';

type Sequence = ProductionStudio['sequence'];
const MotionDialog=React.lazy(()=>import('./motion/MotionDialog'));
const MotionLayer=React.lazy(()=>import('./motion/MotionLayer'));
type Props = {
  soundDraft?:ProductionSoundDraft;
  consumeSoundDraft?:()=>void;
  startShooting?:boolean;
  requestedMode?:'shooting'|'editing';
  sheets?:ProductionStudio['referenceSheets'];
  projectId:string;
  sequenceId?:string;
  revision:number;
  assets: ProductionAsset[];
  sequence: Sequence;
  studio?: ProductionStudio;
  onChangeStudio?: (studio: ProductionStudio,time:number,clipId?:string) => void;
  storyTarget?:{clipId?:string;time:number;guideDeliveryId?:string;pictureOnly?:boolean};
  onProduction?:(clipId?:string)=>void;
  onWorkshop?:(sample:ReturnType<typeof editorReference>)=>void;
  consumeStoryTarget?:()=>void;
  onChange: (sequence:Sequence) => void;
  onAssetsChanged?: (library: ProductionLibrary) => void;
  onExplainer?:()=>void;
  onMotionSaved?: (library: ProductionLibrary,original:Sequence) => void;
  onAppendApproved?: () => void;
  exporting?:boolean;
  shortcutsActive?:boolean;
  onOpenShortcuts?:()=>void;
  externalSelection?:{ids:string[];nonce:number}|null;
  editorActive?:boolean;
  headerSlot?: HTMLElement | null;
  onFlushSave?: () => Promise<ProductionLibrary | undefined>;
  onCameraTake?: CameraSave;
  hybridHost?:Pick<HybridProps,'update'|'importFiles'|'editStudio'>;
  onHistoryChanged?: (logs: GenerationLog[], changedIds: string[]) => void;
  logs?: GenerationLog[];
  generateForGap?:(target:import('../models/gapPlacement').GapTarget,prompt:string,params:Record<string,any>)=>Promise<void>;
  onGenerate?: (prompt:string, image?:string, video?:string, params?:Record<string,any>) => Promise<void>;
};

const HybridStudio=React.lazy(()=>import('./hybrid/HybridStudio').then(m=>({default:m.HybridStudio})));
const field = 'rounded-lg border border-neutral-700/80 bg-neutral-950 px-2 py-1.5 text-xs text-neutral-100 focus:border-violet-500 focus:outline-none';
const button = 'inline-flex items-center justify-center gap-1 rounded-lg border border-neutral-700/80 bg-neutral-900/90 px-2 py-1.5 text-xs text-neutral-200 hover:bg-neutral-800 disabled:opacity-40';
const timelineTool = button+' h-8 min-w-8 shrink-0 px-1.5!';
const iconBtn = 'inline-flex h-7 w-7 items-center justify-center rounded-md text-neutral-300 hover:bg-neutral-800 hover:text-white disabled:opacity-35';

export function SequenceEditor({soundDraft,consumeSoundDraft,onProduction,onWorkshop,startShooting=false,requestedMode,editorActive=true,sheets=[],projectId,sequenceId,revision,assets,sequence,studio,onChangeStudio,storyTarget,consumeStoryTarget,onChange,onAssetsChanged,onMotionSaved,onExplainer,onCameraTake,hybridHost,onFlushSave,onHistoryChanged,onAppendApproved,exporting=false,shortcutsActive:allowShortcuts=true,onOpenShortcuts,externalSelection=null,headerSlot,logs=[],onGenerate,generateForGap}:Props) {
  const shortcuts=useEditorShortcuts();
  const navigationOpen=React.useContext(NavigationOverlayContext);
  const [cameraOpen,setCameraOpen]=useState(false);
  const [hybridOpen,setHybridOpen]=useState<boolean|HybridProps['fromTake']>(false);
  const shortcutsActive=allowShortcuts&&!cameraOpen&&!hybridOpen;
  useEffect(()=>{if(!editorActive)setHybridOpen(false);},[editorActive]);
  useEffect(()=>{if(!editorActive)setCameraOpen(false);},[editorActive]);
  const [libraryOpen,setLibraryOpen]=useState(()=>{try{return localStorage.getItem('mediakie-editor-library-collapsed')!=='1';}catch{return true;}});
  const [compactBinOpen, setCompactBinOpen] = useState(false);
  const [monitorFocus, setMonitorFocus] = useState(false);
  const [focusHeight, setFocusHeight] = useState(0.73);
  const [directorOpen, setDirectorOpen] = useState(true);
  const [returnToGenerator,setReturnToGenerator]=useState<{show:()=>void}>();
  const [binFilters, setBinFilters] = useState(false);
  const [outputOpen,setOutputOpen]=useState(false);
  const [moreOpen,setMoreOpen]=useState(false);
  const [previewSettingsOpen,setPreviewSettingsOpen]=useState(false);
  const previewSettingsRef=useRef<HTMLDivElement>(null);
  const previewSettingsButton=useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    if(!previewSettingsOpen)return;
    const closeOutside=(event:PointerEvent)=>{if(!previewSettingsRef.current?.contains(event.target as Node))setPreviewSettingsOpen(false);};
    const closeOnEscape=(event:KeyboardEvent)=>{if(event.key==='Escape'){setPreviewSettingsOpen(false);previewSettingsButton.current?.focus();}};
    window.addEventListener('pointerdown',closeOutside);
    window.addEventListener('keydown',closeOnEscape);
    return()=>{window.removeEventListener('pointerdown',closeOutside);window.removeEventListener('keydown',closeOnEscape);};
  },[previewSettingsOpen]);
  const headerControlsRef=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(!outputOpen&&!moreOpen)return;
    const onPointerDown=(e:PointerEvent)=>{if(!headerControlsRef.current?.contains(e.target as Node)){setOutputOpen(false);setMoreOpen(false);}};
    const onKeyDown=(e:KeyboardEvent)=>{if(e.key==='Escape'){setOutputOpen(false);setMoreOpen(false);}};
    window.addEventListener('pointerdown',onPointerDown);
    window.addEventListener('keydown',onKeyDown);
    return()=>{window.removeEventListener('pointerdown',onPointerDown);window.removeEventListener('keydown',onKeyDown);};
  },[outputOpen,moreOpen]);
  const [binScope,setBinScope]=useState<'session'|'project'|'shared'>('session');
  const [binView,setBinView]=useState<'grid'|'list'|'large'>(()=>{
    try{const view=localStorage.getItem('mediakie-editor-bin-view');return view==='list'||view==='large'?view:'grid';}catch{return 'grid';}
  });
  const nextBinView=binView==='grid'?'large':binView==='large'?'list':'grid';
  const binGrid=binView==='grid'?'grid grid-cols-2 content-start gap-2':'space-y-2';
  const binScroll=useRef<HTMLDivElement>(null);
  const libraryRevision=useLibraryRevision();
  const [browseTimeline,setBrowseTimeline]=useState(false);
  const [inspectSource,setInspectSource]=useState(false);
  const [sharedAssets,setSharedAssets]=useState<SharedAsset[]>([]);
  const [sharedLoading,setSharedLoading]=useState(false);
  const [sharedError,setSharedError]=useState('');
  const [binBusy,setBinBusy]=useState(false);
  const binUploadRef=useRef<HTMLInputElement>(null);
  const binFolderRef=useRef<HTMLInputElement>(null);
  const [query,setQuery] = useState('');
  const [sourceFilter,setSourceFilter]=useState('all');
  const [sort,setSort]=useState<'newest'|'oldest'|'filename'>('newest');
  const [kind,setKind] = useState<AssetKind|'all'>('all');

  const [libraryPreview,setLibraryPreview]=useState<ProductionAsset|null>(null);
  const [previewFullscreen,setPreviewFullscreen]=useState(false);
  const previewPanel=useRef<HTMLElement>(null);
  const fullscreenCommand=useRef<Promise<unknown>>(Promise.resolve());
  const timelinePosition=useRef<{left:number;top:number;panels:number[]}|null>(null);
  const [panelPrefs,setPanelPrefs]=useState(()=>{try{return readEditorLayout(JSON.parse(localStorage.getItem(editorLayoutKey)||'null'));}catch{return defaultEditorLayout;}});
  const [layoutMetrics,setLayoutMetrics]=useState(()=>({width:Math.max(320,window.innerWidth-180),height:Math.max(360,window.innerHeight-100),toolbar:0,timelineHeader:44}));
  const editorRoot=useRef<HTMLDivElement>(null);
  const editorToolbar=useRef<HTMLDivElement>(null);
  const timelineHeader=useRef<HTMLElement>(null);
  useEffect(()=>{try{localStorage.setItem(editorLayoutKey,JSON.stringify(panelPrefs));}catch{}},[panelPrefs]);
  useLayoutEffect(()=>{
    const root=editorRoot.current;if(!root)return;
    const workspace=root.closest<HTMLElement>('[data-workspace]')||root.parentElement;
    const measure=()=>{
      const rect=root.getBoundingClientRect();if(rect.width<=0)return;
      const panel=workspace?.matches('[data-workspace]')?workspace:null;
      const bottom=panel?panel.getBoundingClientRect().bottom-panel.scrollTop-10:window.innerHeight-10;
      const next={width:Math.round(rect.width),height:Math.max(0,Math.round(bottom-rect.top)),toolbar:editorToolbar.current?.offsetHeight||0,timelineHeader:timelineHeader.current?.offsetHeight||44};
      setLayoutMetrics(old=>old.width===next.width&&old.height===next.height&&old.toolbar===next.toolbar&&old.timelineHeader===next.timelineHeader?old:next);
    };
    const observer=new ResizeObserver(measure);
    for(const el of [root,workspace,editorToolbar.current,timelineHeader.current])if(el)observer.observe(el);
    window.addEventListener('resize',measure);measure();
    return()=>{observer.disconnect();window.removeEventListener('resize',measure);};
  },[Boolean(headerSlot),previewFullscreen]);
  const [probed,setProbed]=useState<{id:string;data:ProductionAsset['metadata']}|null>(null);
  const [clipboard,setClipboard]=useState<{kind:'v1'|'overlay'|'audio';clip:SequenceClip}|null>(null);
  const [stackDialog,setStackDialog]=useState<'Stack'|'Unstack'>();
  const [trialState,setTrial]=useState<{base:string;id:string;choice:Choice;compare:'A'|'B';draft:SequenceClip;
    candidate:SequenceClip;start:number;end:number;error?:string}>();
  const resumeTrial=useRef(false);
  const [editDialog,setEditDialog]=useState<EditDialog>();
  const [keySelection,setKeySelection]=useState<KeySelection>();
  const [keyCopy,setKeyCopy]=useState<KeyCopy>();
  const [focusedLane,setFocusedLane]=useState<Lane>();
  const [copiedAttributes,setCopiedAttributes]=useState<CopiedAttributes>();
  const matchTime=useRef<number>();
  const [contextMenu,setContextMenu]=useState<{x:number;y:number}|null>(null);
  const [editNotice,setEditNotice]=useState('');
  const [inspectorOpen,setInspectorOpen]=useState(true);
  const [rightPanelMode,setRightPanelMode]=useState<'inspector'|'ai-gen'>('inspector');
  const [panelPrompt,setPanelPrompt]=useState<PanelPrompt>();
  const [panelKey,setPanelKey]=useState(0);
  const [aiGenJobs,setAiGenJobs]=useState<TimelineGenJob[]>([]);
  const [inspectorTab,setInspectorTab]=useState<'edit'|'color'>('edit');
  const [bypassColorPreview,setBypassColorPreview]=useState(false);
  const [playhead,setPlayhead] = useState(0);
  const [nativeSeekRevision,setNativeSeekRevision] = useState(0);
  const [settledPlayhead,setSettledPlayhead]=useState(0);
  const [previewJob,setPreviewJob] = useState<any>(null);
  const [previewError,setPreviewError] = useState('');
  const [preparing,setPreparing] = useState(false);
  const [waitingToPlay,setWaitingToPlay]=useState(false);
  const [backgroundPreview,setBackgroundPreview]=useState(()=>{try{return localStorage.getItem('mediakie-background-preview')!=='0';}catch{return true;}});
  const [previewQuality,setPreviewQuality]=useState<PreviewQuality>(()=>{try{return normalizePreviewQuality(localStorage.getItem('mediakie-preview-quality'));}catch{return 'auto';}});
  const selectPreviewQuality=(q:PreviewQuality)=>{setPreviewQuality(q);try{localStorage.setItem('mediakie-preview-quality',q);}catch{}};
  const [compareClipId,setCompareClipId]=useState<string|null>(null);
  const [speedPreview,setSpeedPreview]=useState<{clipId:string;speed:number}|null>(null);
  const [rippleSpeed,setRippleSpeed]=useState(true);
  const [extendClipId,setExtendClipId]=useState<string|null>(null);
  const [upscaleTarget,setUpscaleTarget]=useState<UpscaleTargetResolution>('2160p');
  const [upscaleVideoModel,setUpscaleVideoModel]=useState<VideoUpscaleModelId>('video/upscale');
  const [upscaleJobs,setUpscaleJobs]=useState<Record<string,{requestId:string;model:string;resolution:UpscaleTargetResolution;status:'upscaling'|'failed';error?:string}>>({});
  type BatchUpscaleQueueItem={
    id:string;
    assetId:string;
    assetName:string;
    assetUrl:string;
    clipIds:string[];
    kind:'video'|'image';
    modelId:string;
    resolution:UpscaleTargetResolution;
    durationSec:number;
    status:'queued'|'upscaling'|'ready'|'failed'|'canceled';
    requestId?:string;
    error?:string;
  };
  const [upscaleBatch,setUpscaleBatch]=useState<BatchUpscaleQueueItem[]>([]);
  const [upscaleBatchStartedAt,setUpscaleBatchStartedAt]=useState<number|null>(null);
  const [upscaleBatchElapsedSec,setUpscaleBatchElapsedSec]=useState(0);
  const latestSequenceRef=useRef(sequence);
  latestSequenceRef.current=sequence;
  const pendingBridge=useRef(new Set<string>());
  const [reviewTrim,setReviewTrim]=useState<SequenceClip>();
  const [review,setReview]=useState<ReviewTarget>();
  const [preRoll,setPreRoll]=useState(1),[postRoll,setPostRoll]=useState(1);
  const reviewHome=useRef<{time:number;zoom:number;left:number;top:number;inPoint:number|null;outPoint:number|null;loop:boolean}>();
  const [proposed,setProposed]=useState<{base:string;clip:SequenceClip;choice:'A'|'B'}>();
  const [bridgeNote,setBridgeNote]=useState<{id:string;text:string;busy?:boolean}>();
  const latestCommitRef=useRef<(next:Sequence,discrete?:boolean,operation?:string)=>boolean>(()=>false);
  const lastCommitMetaRef=useRef<{at:number;structKey:string}>({at:0,structKey:''});
  const handledUpscaleRequests=useRef(new Set<string>());
  const dispatchUpscaleRequest=async(assetUrl:string,kind:'video'|'image',modelId:string,target:UpscaleTargetResolution,requestId:string)=>{
    if(!onGenerate)throw new Error('Generation handler unavailable');
    const regModel=MODEL_REGISTRY.find(m=>m.id===modelId);
    if(!regModel)throw new Error(`Model ${modelId} unavailable`);
    const params=kind==='video'
      ?(modelId==='topaz/video-upscale'
        ?{...defaultsFor(regModel),video_url:assetUrl,upscale_factor:topazFactorForTarget(target),__layerRequestId:requestId,__studioModel:regModel.logicalId,__policy:'manual',__provider:'kie'}
        :{...defaultsFor(regModel),video_url:assetUrl,resolution:upscaleApiParamFor(target),__layerRequestId:requestId,__studioModel:regModel.logicalId,__policy:'manual',__provider:'kie'})
      :{...defaultsFor(regModel),image_url:assetUrl,upscale_factor:topazFactorForTarget(target),__layerRequestId:requestId,__studioModel:regModel.logicalId,__policy:'manual',__provider:'kie'};
    await onGenerate('',undefined,undefined,params);
  };
  useEffect(()=>{
    if(!externalSelection?.ids.length)return;
    setSelectedIds(externalSelection.ids);
    setInspectorOpen(true);
    setRightPanelMode('inspector');
    setEditNotice(`Selected ${externalSelection.ids.length} clip${externalSelection.ids.length===1?'':'s'} below ${(sequence.frameSize?sequence.frameSize.width+'×'+sequence.frameSize.height:resolutionLabel(sequence.resolution))} for upscaling.`);
  },[externalSelection?.nonce]);
  const startClipUpscale=async(clip:SequenceClip,asset:ProductionAsset,target:UpscaleTargetResolution)=>{
    if(!onGenerate||clip.locked||(asset.kind!=='video'&&asset.kind!=='image'))return;
    const requestId='upscale-'+createLocalId();
    const model=asset.kind==='video'?upscaleVideoModel:'topaz/image-upscale';
    setUpscaleJobs(old=>({...old,[clip.id]:{requestId,model,resolution:target,status:'upscaling'}}));
    setEditNotice(`Upscaling ${asset.name} → ${resolutionLabel(target)} (${model})…`);
    try{
      await dispatchUpscaleRequest(asset.url,asset.kind,model,target,requestId);
    }catch(e:any){
      setUpscaleJobs(old=>({...old,[clip.id]:{requestId,model,resolution:target,status:'failed',error:e?.message||'Upscale failed'}}));
    }
  };
  const startBatchUpscale=(targetIds:Iterable<string>)=>{
    if(!onGenerate)return;
    const planObj=planBatchUpscale(sequence,assets,targetIds,upscaleTarget,upscaleVideoModel);
    if(!planObj.uniqueItems.length){
      setEditNotice(planObj.skippedAlreadyAtTarget>0?`All selected clips are already at or above ${resolutionLabel(upscaleTarget)}.`:'No eligible unlocked video/image clips selected.');
      return;
    }
    const modelLabel=upscaleVideoModel==='topaz/video-upscale'?'Topaz Video Upscale':'Kie Video Upscaler';
    const costLine=planObj.unknownCostCount>0
      ?`~${planObj.estimatedCredits} credits ($${planObj.estimatedUsd.toFixed(2)}) + ${planObj.unknownCostCount} file(s) with unprobed duration`
      :`~${planObj.estimatedCredits} credits ($${planObj.estimatedUsd.toFixed(2)})`;
    const ok=window.confirm(
      ui('Start Background Batch Upscale?') + '\n\n' +
      ui('• Target: {0} ({1})', resolutionLabel(upscaleTarget), modelLabel) + '\n' +
      ui('• Clips covered: {0} clip(s) → {1} unique file(s) (deduplicated)', planObj.eligibleClipCount, planObj.uniqueItems.length) + '\n' +
      ui('• Total video duration: {0}s{1}', planObj.totalVideoSec.toFixed(1), planObj.imageCount?` + ${planObj.imageCount} image(s)`:'') + '\n' +
      ui('• Estimated cost: {0}', costLine) + '\n' +
      ui('• Estimated time: ~{0}–{1} min (runs 2 jobs in parallel in background)', planObj.estimatedMinutesLow, planObj.estimatedMinutesHigh) + '\n\n' +
      ui('You can keep editing while this runs. Originals stay safe for rollback.')
    );
    if(!ok)return;
    const newItems:BatchUpscaleQueueItem[]=planObj.uniqueItems.map(item=>({
      id:'batch-'+createLocalId(),
      assetId:item.assetId,
      assetName:item.asset.name,
      assetUrl:item.asset.url,
      clipIds:item.clipIds,
      kind:item.kind,
      modelId:item.modelId,
      resolution:item.resolution,
      durationSec:item.durationSec,
      status:'queued',
    }));
    setUpscaleBatch(old=>[...old.filter(i=>i.status==='queued'||i.status==='upscaling'),...newItems]);
    setUpscaleBatchStartedAt(old=>old??Date.now());
    setEditNotice(`Queued ${newItems.length} file(s) for background upscale → ${resolutionLabel(upscaleTarget)} (${costLine}).`);
  };
  // Tick elapsed timer while batch upscale is running
  const batchActiveRunning=upscaleBatch.some(i=>i.status==='queued'||i.status==='upscaling');
  useEffect(()=>{
    if(!batchActiveRunning||!upscaleBatchStartedAt)return;
    const tick=()=>setUpscaleBatchElapsedSec(Math.max(0,Math.floor((Date.now()-upscaleBatchStartedAt)/1000)));
    tick();
    const t=setInterval(tick,1000);
    return()=>clearInterval(t);
  },[batchActiveRunning,upscaleBatchStartedAt]);
  // Concurrency pump (max 2 parallel remote AI upscale tasks)
  useEffect(()=>{
    const runningCount=upscaleBatch.filter(i=>i.status==='upscaling').length;
    if(runningCount>=2)return;
    const nextToStart=upscaleBatch.filter(i=>i.status==='queued').slice(0,2-runningCount);
    if(!nextToStart.length)return;
    for(const item of nextToStart){
      const requestId='batchup-'+createLocalId();
      setUpscaleBatch(old=>old.map(x=>x.id===item.id?{...x,status:'upscaling',requestId,error:undefined}:x));
      setUpscaleJobs(old=>{
        const copy={...old};
        for(const cid of item.clipIds)copy[cid]={requestId,model:item.modelId,resolution:item.resolution,status:'upscaling'};
        return copy;
      });
      void dispatchUpscaleRequest(item.assetUrl,item.kind,item.modelId,item.resolution,requestId).catch((e:any)=>{
        const msg=e?.message||'Upscale failed';
        setUpscaleBatch(old=>old.map(x=>x.id===item.id?{...x,status:'failed',error:msg}:x));
        setUpscaleJobs(old=>{
          const copy={...old};
          for(const cid of item.clipIds)copy[cid]={requestId,model:item.modelId,resolution:item.resolution,status:'failed',error:msg};
          return copy;
        });
      });
    }
  },[upscaleBatch]);
  // Reconcile completed batch upscale items from logs
  useEffect(()=>{
    const activeItems=upscaleBatch.filter(i=>i.status==='upscaling'&&i.requestId);
    if(!activeItems.length||!logs.length)return;
    for(const item of activeItems){
      const reqId=item.requestId!;
      const match=logs.find(l=>l.settingsSnapshot?.requestId===reqId||l.id===reqId);
      if(!match)continue;
      if(match.status==='failed'){
        const errMsg=match.error||'Upscale failed';
        setUpscaleBatch(old=>old.map(x=>x.id===item.id?{...x,status:'failed',error:errMsg}:x));
        setUpscaleJobs(old=>{
          const copy={...old};
          for(const cid of item.clipIds)copy[cid]={requestId:reqId,model:item.modelId,resolution:item.resolution,status:'failed',error:errMsg};
          return copy;
        });
        continue;
      }
      const url=match.mediaUrl||match.mediaUrls?.[0];
      if(match.status==='success'&&url&&!handledUpscaleRequests.current.has(reqId)){
        handledUpscaleRequests.current.add(reqId);
        void (async()=>{
          try{
            const res=await fetch(`/api/projects/${encodeURIComponent(projectId)}/assets/import-url`,{
              method:'POST',
              headers:{'Content-Type':'application/json'},
              body:JSON.stringify({url,name:`${item.assetName} (${resolutionLabel(item.resolution)})`,role:item.kind,source:'generated',revision}),
            });
            if(!res.ok)throw new Error('Failed to import upscaled asset');
            const body=await res.json();
            const imported:ProductionAsset|undefined=body.asset||body.assets?.at(-1);
            if(body.assets&&body.revision!==undefined)onAssetsChanged?.(body);
            if(!imported)throw new Error('Missing imported upscale asset');
            latestCommitRef.current(stageAssetUpscaleReview(latestSequenceRef.current,item.clipIds,imported.id,item.modelId,item.resolution));
            setUpscaleBatch(old=>old.map(x=>x.id===item.id?{...x,status:'ready'}:x));
            setUpscaleJobs(old=>{
              const copy={...old};
              for(const cid of item.clipIds)delete copy[cid];
              return copy;
            });
          }catch(e:any){
            const msg=e?.message||'Import failed';
            setUpscaleBatch(old=>old.map(x=>x.id===item.id?{...x,status:'failed',error:msg}:x));
            setUpscaleJobs(old=>{
              const copy={...old};
              for(const cid of item.clipIds)copy[cid]={requestId:reqId,model:item.modelId,resolution:item.resolution,status:'failed',error:msg};
              return copy;
            });
          }
        })();
      }
    }
  },[logs,upscaleBatch,projectId,revision]);
  useEffect(()=>{
    type UpscaleJob={requestId:string;model:string;resolution:UpscaleTargetResolution;status:'upscaling'|'failed';error?:string};
    const batchReqIds=new Set(upscaleBatch.map(b=>b.requestId).filter(Boolean));
    const pendingEntries=(Object.entries(upscaleJobs) as [string,UpscaleJob][]).filter(([,j])=>j.status==='upscaling'&&!batchReqIds.has(j.requestId));
    if(!pendingEntries.length||!logs.length)return;
    for(const [clipId,job] of pendingEntries){
      const match=logs.find(l=>l.settingsSnapshot?.requestId===job.requestId||l.id===job.requestId);
      if(!match)continue;
      if(match.status==='failed'){
        setUpscaleJobs(old=>({...old,[clipId]:{...job,status:'failed',error:match.error||'Upscale failed'}}));
        continue;
      }
      const url=match.mediaUrl||match.mediaUrls?.[0];
      if(match.status==='success'&&url&&!handledUpscaleRequests.current.has(job.requestId)){
        handledUpscaleRequests.current.add(job.requestId);
        void (async()=>{
          try{
            const res=await fetch(`/api/projects/${encodeURIComponent(projectId)}/assets/import-url`,{
              method:'POST',
              headers:{'Content-Type':'application/json'},
              body:JSON.stringify({url,name:`Upscaled ${resolutionLabel(job.resolution)}`,role:job.model.includes('image')?'image':'video',source:'generated',revision}),
            });
            if(!res.ok)throw new Error('Failed to import upscaled asset');
            const body=await res.json();
            const imported:ProductionAsset|undefined=body.asset||body.assets?.at(-1);
            if(body.assets&&body.revision!==undefined)onAssetsChanged?.(body);
            if(!imported)throw new Error('Missing imported upscale asset');
            latestCommitRef.current(stageClipUpscaleReview(latestSequenceRef.current,clipId,imported.id,job.model,job.resolution));
            setUpscaleJobs(old=>{const next={...old};delete next[clipId];return next;});
            setEditNotice(`Upscale ready (${resolutionLabel(job.resolution)}). Click Review to wipe-compare & approve.`);
          }catch(e:any){
            setUpscaleJobs(old=>({...old,[clipId]:{...job,status:'failed',error:e?.message||'Import failed'}}));
          }
        })();
      }
    }
  },[logs,upscaleJobs,upscaleBatch,projectId,revision]);
  const [playing,setPlaying]=useState(false);
  useEffect(()=>{if(playing)return;const timer=setTimeout(()=>setSettledPlayhead(playhead),100);return()=>clearTimeout(timer);},[playhead,playing]);
  const [previewMode,setPreviewMode] = useState<'source'|'timeline'>('timeline');
  const [zoom,setZoom] = useState(()=>Math.max(10,Math.min(600,600/Math.max(1,sequenceDuration(sequence.clips,sequence.fps)))));
  const shortcutHandler=useRef<(event:KeyboardEvent)=>void>(()=>{});
  const player=useRef<HTMLVideoElement>(null);
  const sourcePlayer=useRef<HTMLMediaElement>(null);
  const timelineCanvas=useRef<HTMLDivElement>(null);
  const timelineScroll=useRef<HTMLDivElement>(null);
  const playheadGrid=useRef<HTMLDivElement>(null);
  // Tracks own horizontal scrolling. A focus change, overscroll or scrollbar
  // must never be able to pan the ruler and the playhead independently.
  const syncGrid=(track:HTMLElement)=>{
    playheadGrid.current?.style.setProperty('--timeline-scroll',track.scrollLeft+'px');
  };
  const [viewport,setViewport]=useState({left:0,width:800});
  const zoomScroll=useRef<number|null>(null);
  const [sceneResults,setSceneResults]=useState<Record<string,{url:string;cuts:number[]}>>({});
  const [sceneStatus,setSceneStatus]=useState('');
  const [analyzing,setAnalyzing]=useState(false);
  const sceneRequest=useRef<AbortController|null>(null);

  const sharedPreview=!!libraryPreview&&'originProjectId' in libraryPreview;
  useEffect(() => {
    if (!editorActive || !(binScope==='shared'||sharedPreview))return;
    const controller=new AbortController();
    setSharedLoading(true);
    setSharedError('');
    void fetch('/api/shared-library',{signal:controller.signal}).then(async response=>{
      const body=await response.json();
      if(!response.ok)throw Error(body.error||'Unable to load Shared Library');
      if(!controller.signal.aborted)setSharedAssets(Array.isArray(body.assets)?body.assets:[]);
    }).catch(error=>{
      if(!controller.signal.aborted)setSharedError(error.message||'Unable to load Shared Library');
    }).finally(()=>{if(!controller.signal.aborted)setSharedLoading(false);});
    return ()=>controller.abort();
  },[projectId,editorActive,binScope==='shared'||sharedPreview,libraryRevision]);

  useEffect(()=>{
    if(!libraryPreview){setInspectSource(false);return;}
    const current=(sharedPreview?sharedAssets:assets).find(a=>a.id===libraryPreview.id);
    if(!current){setLibraryPreview(null);setPreviewMode('timeline');}
    else if(current!==libraryPreview)setLibraryPreview(current);
  },[assets,sharedAssets,libraryPreview,sharedPreview]);

  const attachSharedAsset = async (shared: SharedAsset): Promise<ProductionAsset | null> => {
    const existing = assets.find(
      (a) => a.globalAssetId === shared.id || (shared.originProjectId === projectId && a.id === shared.originAssetId),
    );
    if (existing) return existing;
    setBinBusy(true);
    setEditNotice('');
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/assets/attach-shared`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({assetIds: [shared.id]}),
      });
      const next: ProductionLibrary & {attached?: Record<string, string>; error?: string} = await res.json();
      if (!res.ok) throw new Error(next.error || 'Unable to attach shared asset');
      onAssetsChanged?.(next);
      const attachedId = next.attached?.[shared.id];
      const attached = next.assets.find((a) => a.id === attachedId) || next.assets.find((a) => a.globalAssetId === shared.id) || null;
      if (attached) setEditNotice(`Added "${attached.name}" from ${shared.originProjectName} to project.`);
      return attached;
    } catch (error: any) {
      setEditNotice(error.message || 'Unable to attach shared asset');
      return null;
    } finally {
      setBinBusy(false);
    }
  };

  const importFilesToBin = async (input: FileList | null) => {
    if (!input || !input.length || binBusy) return;
    setBinBusy(true);
    setEditNotice('');
    try {
      const base = `/api/projects/${encodeURIComponent(projectId)}`;
      const prodRes = await fetch(base + '/production');
      let current: ProductionLibrary = await prodRes.json();
      if (!prodRes.ok) throw new Error((current as any).error || 'Unable to read project library');
      const formats: Record<string, string> = {
        png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif',
        mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm',
        mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', flac: 'audio/flac', m4a: 'audio/mp4',
      };
      const files = Array.from(input);
      let imported = 0, skipped = 0;
      for (const file of files) {
        if (file.name.startsWith('.')) { skipped++; continue; }
        const ext = file.name.split('.').pop()?.toLowerCase() || '';
        const mime = formats[ext] || (formats[Object.keys(formats).find(k => formats[k] === file.type) || ''] ? file.type : '');
        if (!mime) { skipped++; continue; }
        const relPath = (file as unknown as { webkitRelativePath?: string }).webkitRelativePath || '';
        const folderName = relPath.includes('/') ? relPath.split('/')[0].trim() : '';
        const headers: Record<string, string> = {
          'Content-Type': mime,
          'X-File-Name': encodeURIComponent(file.name),
          'X-Library-Revision': String(current.revision),
        };
        const tags: string[] = [];
        if (folderName) tags.push(`folder:${folderName}`);
        const catTag = tagForSceneCategory(sceneBinCategory);
        if (catTag) tags.push(catTag);
        if (tags.length) headers['X-Asset-Tags'] = encodeURIComponent(JSON.stringify(tags));
        const res = await fetch(base + '/assets/import', {
          method: 'POST',
          headers,
          body: file,
        });
        const next = await res.json();
        if (!res.ok) throw new Error(next.error || 'Import failed');
        for(const a of next.assets)if(!current.assets.some(item=>item.id===a.id))pendingImports.current.add(a.id);
        current = next;
        onAssetsChanged?.(current);
        imported++;
      }
      setEditNotice(imported ? `Imported ${imported} file(s) into Project Bin.${skipped ? ` (${skipped} unsupported skipped)` : ''}` : 'No supported media files found (use PNG/JPG/WebP/GIF, MP4/MOV/WebM, MP3/WAV/M4A/OGG/FLAC).');
    } catch (error: any) {
      setEditNotice(error.message || 'Unable to import media');
    } finally {
      setBinBusy(false);
      if (binUploadRef.current) binUploadRef.current.value = '';
      if (binFolderRef.current) binFolderRef.current.value = '';
    }
  };

  const timelineAssetIds = new Set([
    ...sessionAssetIds(sequence),
    ...referenceIds(sequence.shooting),
    ...sequence.clips.map(c => c.assetId),
    ...(sequence.overlays || []).map(c => c.assetId),
    ...sequence.audio.map(c => c.assetId),
  ]);

  const [sceneBinCategory, setSceneBinCategory] = useState<SceneBinCategory>('all');
  const [shootingCanvasMode, setShootingCanvasMode] = useState<MonitorLayout>('program-refs');
  const [directorProgramMuted, setDirectorProgramMuted] = useState(false);
  const [capturedReference,setCapturedReference]=useState('');
  const [capturingFrame, setCapturingFrame] = useState(false);
  const [matchingSeam, setMatchingSeam] = useState(false);
  const [seamMatchNote, setSeamMatchNote] = useState('');
  const runManualSeamMatch = async (clipIndex: number) => {
    if (matchingSeam || clipIndex <= 0) return;
    const prevClip = sequence.clips[clipIndex - 1];
    const currClip = sequence.clips[clipIndex];
    if (!prevClip || !currClip) return;
    setMatchingSeam(true);
    setSeamMatchNote('');
    try {
      const miniSeq = {
        ratio: sequence.ratio,
        resolution: sequence.resolution,
        fps: sequence.fps,
        clips: [prevClip, currClip],
        audio: [],
      };
      const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/sequence/match-seam`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sequence: miniSeq, revision }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Seam match failed');
      if (!data.confident) {
        setSeamMatchNote('Cut frames differ too much to auto-zoom safely (no zoom applied). Adjust Scale manually if needed.');
        return;
      }
      if (!data.applyScale || Math.abs(data.applyScale - 1) < 0.002) {
        setSeamMatchNote('Seam already aligned (< 0.2% difference).');
        return;
      }
      if (data.target === 'previous') {
        if (prevClip.locked) {
          setSeamMatchNote(`Clip ${clipIndex} needs zoom to ${(Math.round((prevClip.scale ?? 1) * data.applyScale * 1000) / 10)}% but is locked.`);
          return;
        }
        const nextScale = Math.min(2.5, Math.max(1, +((prevClip.scale ?? 1) * data.applyScale).toFixed(4)));
        const curSeq = latestSequenceRef.current;
        const nextClips = curSeq.clips.map((c) =>
          c.id === prevClip.id
            ? { ...c, scale: nextScale }
            : c.id === currClip.id
              ? { ...c, matchPrevious: false }
              : c,
        );
        latestCommitRef.current({ ...curSeq, clips: nextClips });
        setSeamMatchNote(`Zoomed Prev Clip (#${clipIndex}) IN → ${(nextScale * 100).toFixed(1)}% to match Clip #${clipIndex + 1} (no black borders, ${data.improvementPct}% tighter).`);
      } else {
        if (currClip.locked) {
          setSeamMatchNote(`Clip #${clipIndex + 1} is locked.`);
          return;
        }
        const nextScale = Math.min(2.5, Math.max(1, +((currClip.scale ?? 1) * data.applyScale).toFixed(4)));
        const curSeq = latestSequenceRef.current;
        const nextClips = curSeq.clips.map((c) =>
          c.id === currClip.id ? { ...c, scale: nextScale, matchPrevious: false } : c,
        );
        latestCommitRef.current({ ...curSeq, clips: nextClips });
        setSeamMatchNote(`Zoomed This Clip (#${clipIndex + 1}) IN → ${(nextScale * 100).toFixed(1)}% to match Clip #${clipIndex} (${data.improvementPct}% tighter).`);
      }
    } catch (e: any) {
      setSeamMatchNote(e?.message || 'Could not match seam.');
    } finally {
      setMatchingSeam(false);
    }
  };
  const sourceVideoRef = useRef<HTMLVideoElement>(null);
  const directorVideoRef = useRef<HTMLVideoElement>(null);

  const captureFrameToSceneBin = async (
    sourceUrl: string,
    timeSec: number,
    baseName: string,
    category: SceneBinCategory = sceneBinCategory,
    options?: { addToRefTrack?: boolean; lastFrame?: boolean },
  ) => {
    if (capturingFrame || binBusy) return;
    setCapturingFrame(true);
    setEditNotice('');
    try {
      const frameRes = await fetch(`/api/media/frame?url=${encodeURIComponent(sourceUrl)}&time=${Math.max(0, timeSec).toFixed(6)}&full=1${options?.lastFrame ? '&last=1' : ''}`);
      if (!frameRes.ok) throw new Error('Could not extract frame from video.');
      const blob = await frameRes.blob();
      const safeName = `${baseName.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 40)}_${Math.round(timeSec * sequence.fps)}f.png`;
      const base = `/api/projects/${encodeURIComponent(projectId)}`;
      const prodRes = await fetch(base + '/production');
      const current: ProductionLibrary = await prodRes.json();
      if (!prodRes.ok) throw new Error((current as any).error || 'Unable to read project library');
      const tags = ['captured-frame'];
      const catTag = tagForSceneCategory(category === 'all' ? 'character' : category);
      if (catTag) tags.push(catTag);
      const res = await fetch(base + '/assets/import', {
        method: 'POST',
        headers: {
          'Content-Type': 'image/png',
          'X-File-Name': encodeURIComponent(safeName),
          'X-Library-Revision': String(current.revision),
          'X-Asset-Tags': encodeURIComponent(JSON.stringify(tags)),
        },
        body: blob,
      });
      const next = await res.json();
      if (!res.ok) throw new Error(next.error || 'Could not save captured frame');
      const createdAssets = (next.assets as ProductionAsset[]).filter((a) => !current.assets.some((item) => item.id === a.id));
      for (const a of createdAssets) pendingImports.current.add(a.id);
      onAssetsChanged?.(next);
      const created = createdAssets[0];
      if (options?.addToRefTrack && created) {
        const context=captureContext.current;
        if(context.sequenceId!==sequenceId||context.version!==opened?.draft.id){
          setEditNotice('Shot changed during capture. Frame saved to the Library.');
          return;
        }
        const basePlan = context.plan;
        const fps = basePlan.fps || sequence.fps;
        const inFrame = Math.max(0, Math.round(playhead * fps));
        const spanSec = Math.max(1, basePlan.directorState?.spanSec ?? 15);
        const outFrame = inFrame + Math.max(fps, Math.round(spanSec * fps));
        const newRegion = {
          id: createLocalId(),
          kind: 'media' as const,
          assetIds: [created.id],
          sourceIn: 0,
          usage: 'reference' as const,
          inFrame,
          outFrame,
        };
        const overlaps = (t: (typeof basePlan.tracks)[number]) =>
          t.regions.some((r) => r.inFrame < outFrame && r.outFrame > inFrame);
        const solo = basePlan.tracks.some(t=>t.solo);
        const targetTrack = basePlan.tracks.find(t=>t.role==='Other' && !t.mute && (!solo||t.solo) &&
          !t.locked && !overlaps(t) && t.regions.every(r=>r.kind==='media'&&r.usage==='reference'));
        let targetLabel = '';
        let nextTracks: typeof basePlan.tracks;
        if (targetTrack) {
          targetLabel = targetTrack.label;
          nextTracks = basePlan.tracks.map((t) =>
            t.id === targetTrack.id
              ? { ...t, regions: [...t.regions, newRegion].sort((a, b) => a.inFrame - b.inFrame) }
              : t,
          );
        } else {
          targetLabel = `Reference ${basePlan.tracks.length + 1}`;
          nextTracks = [
            ...basePlan.tracks,
            {
              id: createLocalId(),
              label: targetLabel,
              role: 'Other' as const,
              color: trackColors[basePlan.tracks.length % trackColors.length],
              mute: false,
              solo,
              locked: false,
              regions: [newRegion],
            },
          ];
        }
        const nextPlan = {
          ...basePlan,
          durationFrames: Math.max(basePlan.durationFrames, outFrame + 10 * fps),
          tracks: nextTracks,
        };
        const latest=latestSequenceRef.current;
        const nextBinIds = latest.binAssetIds ? [...new Set([...latest.binAssetIds, created.id])] : sequence.binAssetIds;
        if(opened)savePlan(nextPlan);else latestCommitRef.current({ ...latest, shooting: nextPlan, ...(nextBinIds ? { binAssetIds: nextBinIds } : {}) });
        setCapturedReference(created.id);
        setEditNotice(`Captured frame "${safeName}" → placed on "${targetLabel}" (${timelineTimecode(inFrame / fps, fps)}–${timelineTimecode(outFrame / fps, fps)}).`);
      } else {
        setEditNotice(`Captured frame "${safeName}" into Scene Bin (${category === 'all' ? 'Cast' : category}).`);
      }
    } catch (e: any) {
      setEditNotice(e?.message || 'Frame capture failed.');
    } finally {
      setCapturingFrame(false);
    }
  };

  const sessionIds:Set<string> = React.useMemo(()=>new Set(sequence.binAssetIds ?? assets.map(a=>a.id)),[sequence.binAssetIds,assets]);
  const pendingImports = useRef(new Set<string>());
  useEffect(()=>{
    if(!pendingImports.current.size)return;
    const added=assets.filter(a=>pendingImports.current.has(a.id));
    if(!added.length)return;
    for(const asset of added)pendingImports.current.delete(asset.id);
    if(sequence.binAssetIds)commit({...sequence,binAssetIds:[...new Set([...sequence.binAssetIds,...added.map(a=>a.id)])]});
    setBinScope('session');
  },[assets]);
  const toggleSessionAsset=(asset:ProductionAsset)=>{
    const remove=sessionIds.has(asset.id);
    const ids=new Set(sessionIds);
    if(remove)ids.delete(asset.id);else ids.add(asset.id);
    if(!commit({...sequence,binAssetIds:[...ids]}))return;
    if(remove&&libraryPreview?.id===asset.id){setLibraryPreview(null);setPreviewMode('timeline');}
    setEditNotice(remove?'Removed from session bin. Timeline and Library unchanged.':'Added to session bin.');
  };

  useLayoutEffect(()=>{
    const element=timelineScroll.current;if(!element)return;
    const saved=timelinePosition.current;
    if(saved){
      const tracks=editorRoot.current?.querySelector<HTMLElement>('[data-testid="timeline-track-viewport"]');
      element.scrollLeft=saved.left;
      syncGrid(element);
      if(tracks)tracks.scrollTop=saved.top;
      editorRoot.current?.querySelectorAll<HTMLElement>('[data-testid="editor-library-panel"] .studio-scroll, [data-testid="editor-inspector-panel"] .studio-scroll').forEach((panel,index)=>{panel.scrollTop=saved.panels[index]??0;});
      timelinePosition.current=null;
    }
    const update=()=>{syncGrid(element);if(element.clientWidth>0)setViewport({left:element.scrollLeft,width:element.clientWidth});};
    const observer=new ResizeObserver(update);observer.observe(element);update();
    return ()=>observer.disconnect();
  },[previewFullscreen]);
  useLayoutEffect(()=>{
    if(zoomScroll.current===null||!timelineScroll.current)return;
    const element=timelineScroll.current;element.scrollLeft=zoomScroll.current;zoomScroll.current=null;
    syncGrid(element);
    setViewport({left:element.scrollLeft,width:element.clientWidth||800});
  },[zoom]);
  useEffect(()=>{setSceneResults({});setSceneStatus('');setAnalyzing(false);return()=>sceneRequest.current?.abort();},[projectId]);
  const trimDrag=useRef<{x:number;scroll:number}|null>(null);
  const [trimGuide,setTrimGuide]=useState<number|null>(null);
  const trimPreviewTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const [trimPreview,setTrimPreview]=useState<{signature:string;projectId:string;recipe:string;duration:number}|null>(null);
  const clearTrimPreview=()=>{
    if(trimPreviewTimer.current!==null)clearTimeout(trimPreviewTimer.current);
    trimPreviewTimer.current=null;
    setTrimPreview(null);
  };
  useEffect(()=>()=>{if(trimPreviewTimer.current!==null)clearTimeout(trimPreviewTimer.current);},[]);
  const generation=useRef(0);
  const previewEpoch=useRef(0);
  const activePreview=useRef('');
  const readyKey=useRef('');
  const previewTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const request=useRef<AbortController>();
  const canceledRequests=useRef(new WeakSet<AbortController>());
  const pendingJob=useRef('');
  const autoplay=useRef(false);
  const history=useRef<{past:Sequence[];future:Sequence[]}>({past:[],future:[]});
  const [,setHistoryVersion]=useState(0);
  const previousSequence=useRef(sequence);
  const recordedSequence=useRef('');
  useEffect(()=>{setClipboard(null);setLibraryPreview(null);setContextMenu(null);history.current={past:[],future:[]};},[projectId]);
  const signature=React.useMemo(()=>JSON.stringify(sequence),[sequence]);
  const desktop=Boolean((window as any).__MEDIAKIE_DESKTOP__);
  const [directEnabled,setDirectEnabled]=useState(true);
  const [directFailure,setDirectFailure]=useState('');

  const mac=desktop&&Boolean((window as any).__MK_AV__);
  const [nativeOverride,setNativeOverride]=useState<boolean|null>(null);
  const [nativeProxyFailure,setNativeProxyFailure]=useState<string|null>(null);

  const [audioFallback,setAudioFallback]=useState('');
  const resumeFallback=useRef(false);
  const useNative=mac&&nativeOverride!==false;

  const realtime=useNative&&!nativeProxyFailure;
  const placements=React.useMemo(()=>studio?.story?.placements.filter(p=>p.parentSequenceId===(sequenceId??'main'))??[],[studio,sequenceId]);
  const proposal=review&&proposed?.base===signature&&proposed.clip.id===review.id?proposed:undefined;
  const trial=trialState?.base===signature?trialState:undefined;
  const [sessionPanel,setSessionPanel]=useState<SessionProps['mode']>();
  const [activeSoundDraft,setActiveSoundDraft]=useState<ProductionSoundDraft>();
  const lastSoundDraft=useRef<ProductionSoundDraft>();
  const [soundTrial,setSoundTrial]=useState<{key:string; base:string; sequence:Sequence; start:number; end:number}>();
  const soundPreview=sessionPanel==='sound'&&soundTrial?.base===signature?soundTrial:undefined;
  const monitorSequence=React.useMemo(()=>{
    if (soundPreview) return soundPreview.sequence;
    if (trial?.compare==='B') return swapPicture(sequence,trial.candidate);
    if (proposal?.choice==='B') return {...sequence,clips:sequence.clips.map(c=>c.id===proposal.clip.id?proposal.clip:c)};
    return sequence;
  },[sequence,proposal,trial,soundPreview]);
  const playback=React.useMemo(()=>studio&&placements.length?storyPlayback({...studio,sequence:monitorSequence},assets):compSequence(monitorSequence),[studio,placements,assets,monitorSequence]);
  const hasPlayback=!!(playback.clips.length||playback.audio.length||playback.overlays?.length||playback.titles?.length);
  const picture=React.useMemo(()=>realtime?pictureSequence(playback):playback,[playback,realtime]);
  const [audition,setAudition]=useState<{id:string;volume:number}|null>(null);
  const [mixOpen,setMixOpen]=useState(false);
  const liveMeter=useRef<LiveMeters>({strips:[],master:[],stamp:0});
  const meterTick=(strips:number[],master:number[])=>{liveMeter.current={strips,master,stamp:performance.now()};};
  const [stripDraft,setStripDraft]=useState<{key:string;state:TrackState}>();
  const mixer=React.useMemo(()=>{
    if(!realtime)return;
    let mix=audition?(placements.length&&studio?storyPlayback({...studio,sequence:pictureWithAudition(sequence,audition)},assets):
      compSequence(pictureWithAudition(sequence,audition))):playback;
    if(stripDraft)mix={...mix,trackStates:{...mix.trackStates,[stripDraft.key]:{...mix.trackStates?.[stripDraft.key],...stripDraft.state}}};
    return realtimeMix(mix,assets);
  },[realtime,playback,assets,audition,stripDraft]);
  const previewSignature=React.useMemo(()=>{
    const inputIds=new Set([...picture.clips,...(picture.overlays||[]),...picture.audio.filter(c=>!c.muted)].map(c=>c.assetId));
    return JSON.stringify([previewRecipe(picture),assets.filter(a=>inputIds.has(a.id)).map(a=>[a.id,a.url,a.metadata.bytes]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])))]);
  },[picture,assets]);
  const previewInput=useRef({projectId,revision,sequence:picture,signature:previewSignature});
  previewInput.current={projectId,revision,sequence:picture,signature:previewSignature};
  const allClips = [...sequence.clips,...(sequence.overlays||[]),...sequence.audio];
  const [selectedIds,setSelectedIds]=useState<string[]>([]);
  const allTimelineIds = new Set([
    ...sequence.clips.map(c => c.id),
    ...(sequence.overlays || []).map(o => o.id),
    ...sequence.audio.map(a => a.id),
    ...(sequence.titles || []).map(t => t.id),
  ]);
  const validSelectedIds = selectedIds.filter(id => allTimelineIds.has(id));
  const activeSelectedSet=new Set<string>(validSelectedIds);
  const primaryId=validSelectedIds[0];
  const selectedTitle=sequence.titles?.find(t=>t.id===primaryId)??null;
  const selectedTitleId=selectedTitle?.id;
  const [selectedAdjId,setSelectedAdjId]=useState<string|null>(null);
  const selectedAdjustment=sequence.adjustments?.find(a=>a.id===selectedAdjId)??null;
  useEffect(()=>setAudition(null),[primaryId,projectId]);
  const selected=allClips.find(c=>c.id===primaryId);
  useEffect(()=>{setSelectedIds([]);setSelectedGapId(null);setSelectedAdjId(null);},[projectId]);
  const addAdjustmentAt=(atTime:number)=>{
    const t=Math.max(0,Math.round(atTime*sequence.fps)/sequence.fps);
    const next={id:createLocalId(),name:`Grade ${(sequence.adjustments?.length||0)+1}`,offset:t,duration:5,color:{contrast:16,saturation:8,temperature:10,preset:'cinematic'},opacity:1};
    if(commit({...sequence,adjustments:[...(sequence.adjustments||[]),next]})){clearSelection();setSelectedAdjId(next.id);setInspectorOpen(true);setRightPanelMode('inspector');setEditNotice(`Added Adjustment Layer at ${timelineTimecode(t,sequence.fps)}.`);}
  };
  const patchAdjustment=(id:string,patchObj:Partial<NonNullable<typeof sequence.adjustments>[number]>)=>{
    commit({...sequence,adjustments:(sequence.adjustments||[]).map(a=>a.id===id?{...a,...patchObj}:a)});
  };
  const removeAdjustment=(id:string)=>{
    commit({...sequence,adjustments:(sequence.adjustments||[]).filter(a=>a.id!==id)});
    if(selectedAdjId===id)setSelectedAdjId(null);
  };
  const handleCubeLutUpload=async(file:File,applyColor:(c:ClipColor)=>void)=>{
    try{
      const text=await file.text();
      const parsed=parseCubeLut(text,file.name);
      applyColor(parsed.previewColor);
      setEditNotice(`Applied .cube LUT "${parsed.title}" (${parsed.size}³ ${parsed.kind.toUpperCase()}).`);
    }catch(e:any){
      setEditNotice(e?.message||'Could not parse .cube LUT file.');
    }
  };
  useEffect(()=>{if(validSelectedIds.length!==selectedIds.length)setSelectedIds(validSelectedIds);},[selectedIds,sequence]);
  const preview = assets.find(asset=>asset.id===selected?.assetId);
  const [shooting,setShooting]=useState(startShooting);
  const trackHeight=useTrackHeight(shooting,[ui('Track height'),shortcutText(shortcuts.tallerTracks),shortcutText(shortcuts.shorterTracks),ui('Option + wheel on track headers')].filter(Boolean).join(' · '));
  const {laneHeight}=trackHeight;
  const audioInset=laneHeight===28?3:8;
  const [nativeGuideEnabled,setNativeGuideEnabled]=useState(true);
  const [guidePlaying,setGuidePlaying]=useState(false);
  const takes = React.useContext(TakeContext);
  const [opened, setOpened] = useState<{ draft: BundleVersion; persistent: boolean; session?:SessionShot }>();
  // A fork of a Take lives in the version store, outside sequence history.
  // Its reference edits must not undo the picture timeline underneath the draft.
  const draftHistory = React.useMemo(() => ({ past: [] as ShootingPlan[], future: [] as ShootingPlan[] }), [opened?.draft.id]);
  const editingVersion = shooting && opened && !opened.session;
  const activeHistory = editingVersion ? draftHistory : history.current;
  const guideMonitor=shooting&&!soundPreview;
  const sessionVisual=pictureClips(sequence).find(c=>activeSelectedSet.has(c.id));
  const savedShots=React.useMemo(()=>pictureClips(sequence).filter(c=>c.bundle),[sequence]);
  const [expanded, setExpanded] = useState(false);
  const stack = selected?.takeStack;
  const sourceTake = takes?.store.snapshots.find((s) => s.snapshotId === opened?.draft.parentTakeId);
  const plan = React.useMemo(
    () => opened?.draft.plan ?? sequence.shooting ?? emptyPlan(sequence.fps),
    [opened, sequence.shooting, sequence.fps],
  );
  const captureContext=useRef({plan,version:opened?.draft.id,sequenceId});
  captureContext.current={plan,version:opened?.draft.id,sequenceId};
  const editingStack = !!stack && !!takes && expanded && !shooting && !trial;
  const takeCounts = React.useMemo(() => {
    const counts = new Map<string, number>();
    if (takes) {
      const ready = new Set(takes.store.jobs.filter((j) => j.outputAssetIds.length).map((j) => j.snapshotId));
      for (const s of takes.store.snapshots)
        if (s.shotId && s.target !== 'Storyboard' && ready.has(s.snapshotId))
          counts.set(s.shotId, (counts.get(s.shotId) ?? 0) + 1);
    }
    return counts;
  }, [takes?.store]);
  const stackRowsForClip = React.useMemo(
    () => (stack ? stackRows(stack, takes?.store??{snapshots:[],jobs:[]}, assets) : []),
    [stack, takes?.store, assets],
  );
  useEffect(()=>{setExpanded(false);},[selected?.id]);
  // Selection changes the inspector contents, never the space reserved for it.
  const showMixer=mixOpen&&!shooting&&!trial&&!review&&!libraryPreview&&!sessionPanel&&!editingStack&&rightPanelMode==='inspector';
  useEffect(()=>{if(!showMixer)setMixOpen(false);},[showMixer,projectId]);
  const [soundOpen,setSoundOpen]=useState(false);
  const canSound=!!selected&&!!preview&&(preview.kind!=='image'||!!selected.cameraAudio)&&!shooting&&!trial&&!review;
  const showSound=soundOpen&&canSound&&!libraryPreview&&!sessionPanel&&!editingStack&&rightPanelMode==='inspector';
  useEffect(()=>{if(!showSound)setSoundOpen(false);},[showSound]);
  useEffect(()=>{setMixOpen(false);setSoundOpen(false);},[projectId,sequenceId]);
  useEffect(()=>{
    if(!showSound)return;
    const area=editorRoot.current?.querySelector<HTMLElement>('[data-testid="timeline-track-viewport"]');
    const lane=timelineCanvas.current?.querySelector<HTMLElement>('[data-testid="sound-lane"]');
    if(!area||!lane)return;
    const before=area.scrollTop;
    const delta=lane.getBoundingClientRect().bottom-area.getBoundingClientRect().bottom;
    const up=lane.getBoundingClientRect().top-area.getBoundingClientRect().top;
    if(delta>0||up<0)area.scrollTop+=delta>0?delta+4:up;
    const shown=area.scrollTop;
    return ()=>{if(Math.abs(area.scrollTop-shown)<2)area.scrollTop=before;};
  },[showSound]);
  const showInspector=showSound||showMixer||!!trial||!!review||shooting||!!sessionPanel||editingStack||!!libraryPreview||inspectorOpen;
  const panelSizing=sessionPanel==='sound'&&panelPrefs.inspectorWidth===defaultEditorLayout.inspectorWidth
    ? {...panelPrefs,inspectorWidth:348}:panelPrefs;
  const showDirector = shooting && !libraryPreview && !sessionPanel;
  const showSidePanel = !monitorFocus && showInspector && (!showDirector || directorOpen);
  // A laptop in split screen needs room for the picture and the prompt.
  // An explicit reveal in this layout must not rewrite the desktop preference.
  const compactShooting = shooting && layoutMetrics.width < 980;
  const showBin = !monitorFocus && (compactShooting ? compactBinOpen : libraryOpen);
  const sizing = shooting && panelSizing.inspectorWidth === defaultEditorLayout.inspectorWidth
    ? {...panelSizing, inspectorWidth:Math.max(280,Math.min(360,Math.round(layoutMetrics.width*.25)))} : panelSizing;
  useEffect(()=>{
    if (showMixer || showSound || trial || review || sessionPanel || rightPanelMode==='ai-gen' && inspectorOpen) setMonitorFocus(false);
  },[showMixer,showSound,!!trial,!!review,sessionPanel,rightPanelMode,inspectorOpen]);
  const panelLayout=resolveEditorLayout(layoutMetrics.width, layoutMetrics.height, layoutMetrics.toolbar, layoutMetrics.timelineHeader,
    monitorFocus ? {...sizing, upperFraction:focusHeight} : sizing, showBin, showSidePanel);
  const resizePanel=(key:keyof typeof panelPrefs,value:number)=>setPanelPrefs(current=>readEditorLayout({...current,[key]:value}));
  const resetPanel=(key:keyof typeof panelPrefs)=>resizePanel(key,defaultEditorLayout[key]);

  const selectedPart=selected?.takeStack&&sequenceFrameAt(playback.clips,playhead,sequence.fps)?.clip;
  const inspected=libraryPreview||(selectedPart?.takePart?.clipId===selected?.id&&selectedPart
    ?assets.find(a=>a.id===selectedPart.assetId):preview);
  const promptShelf=React.useMemo(()=>new Set(studio?.promptAssets?.map(promptText)),[studio?.promptAssets]);
  const saveFramePrompt=studio&&onChangeStudio?(text:string)=>{
    if(promptShelf.has(text.trim()))return;
    if(promptShelf.size>=1000)throw Error('Project prompt library is full.');
    onChangeStudio({...studio,promptAssets:[...(studio.promptAssets??[]),newPrompt(text.trim())]},playhead);
  }:undefined;
  const frameActions:FramePromptActions={
    onSave:saveFramePrompt,
    context:()=>frameContext({studio,sequence,assets,source:inspected,clipId:libraryPreview?undefined:selected?.id,
      time:playhead,rules:plan.directorState?.sceneRules}),
    onApply:shooting||!onGenerate?undefined:(text,intent,jpeg)=>{
      const clipId=libraryPreview?sequence.clips.find(c=>c.assetId===inspected?.id&&!c.disabled)?.id:
        sequence.clips.find(c=>c.id===selected?.id&&!c.disabled)?.id;
      const image=libraryPreview?.kind==='image'?libraryPreview.url:jpeg;
      stopSessionPlayback();setSelectedGapId(null);setInspectSource(false);setLibraryPreview(null);
      setPreviewMode('timeline');setSessionPanel(undefined);setExpanded(false);setInspectorOpen(true);
      setPanelPrompt({text,intent,clipId,image});setPanelKey(k=>k+1);setRightPanelMode('ai-gen');
    },
  };
  const promptDetails=inspected&&<>
    {(inspected.kind==='image'||inspected.kind==='video')&&<FramePromptButton projectId={projectId}
      label={inspected.kind==='image'?ui('Image to Prompt'):ui('Frame to Prompt')}
      onSave={frameActions.onSave} onApply={frameActions.onApply}
      getSource={()=>{
        if(libraryPreview)return {...sourceSnapshot(libraryPreview,sourceVideoRef.current),context:frameActions.context()};
        stopSessionPlayback();
        const item=selected&&pictureLocation(sequence,selected.id);
        if(!item)throw Error('Select a picture clip first.');
        return {frame:editedFrameAt(sequence,assets,item.clip,item.offset,playhead-item.offset,liveScales),context:frameActions.context()};
      }}/>}
    <AssetPromptDetails key={inspected.id} asset={inspected} logs={logs}
      takes={takes?.store} saved={promptShelf} extract={saveFramePrompt?text=>{
        try{saveFramePrompt(text);}catch(e){setEditNotice(e.message);}
      }:undefined}/>
  </>;
  useEffect(()=>{
    if(!inspected||inspected.kind==='image'||inspected.metadata.fps)return;
    const controller=new AbortController();
    void fetch(`/api/projects/${encodeURIComponent(projectId)}/production/assets/${encodeURIComponent(inspected.id)}/metadata`,{signal:controller.signal})
      .then(async response=>{if(response.ok&&!controller.signal.aborted)setProbed({id:inspected.id,data:await response.json()});}).catch(()=>{});
    return ()=>controller.abort();
  },[projectId,inspected?.id,inspected?.metadata.fps]);
  const source=inspected?{...inspected.metadata,...(probed?.id===inspected.id?probed.data:{})}:null;
  const sourceDetails=inspected&&source&&<dl className="grid grid-cols-2 gap-x-2 gap-y-1 text-xs text-neutral-300">
    <dt className="text-neutral-500">{ui('Resolution')}</dt><dd className="text-right font-mono">{source.width&&source.height?`${source.width} × ${source.height}`:'—'}</dd>
    <dt className="text-neutral-500">{ui('Source FPS')}</dt><dd className="text-right font-mono">{source.fps?ui('{0} avg', Number(source.fps.toFixed(3))):'—'}</dd>
    <dt className="text-neutral-500">{ui('Format')}</dt><dd className="text-right">{[source.mimeType?.split('/').at(-1)||inspected.url.split('?')[0].match(/\.([a-z0-9]+)$/i)?.[1],source.codec].filter(Boolean).join(' · ')||'—'}</dd>
    <dt className="text-neutral-500">{ui('Duration')}</dt><dd className="text-right font-mono">{source.duration!=null?ui('{0} s', source.duration.toFixed(2)):'—'}</dd>
  </dl>;
  const attachedGlobalIds=React.useMemo(()=>new Set(assets.map(a=>a.globalAssetId||a.id)),[assets]);
  const folderTags=React.useMemo(()=>[...new Set(assets.flatMap(a=>a.tags.filter(t=>t.startsWith('folder:'))))].sort(),[assets]);
  const matches=React.useMemo(()=>{
    const byLog=new Map(logs.map(l=>[l.id,l]));
    return sortAssets(assets.filter(asset=>(binScope!=='session'||sessionIds.has(asset.id)&&assetMatchesSceneCategory(asset,sceneBinCategory)) &&
      (kind==='all'||asset.kind===kind) && (sourceFilter==='all'||asset.source===sourceFilter||sourceFilter.startsWith('folder:')&&asset.tags.includes(sourceFilter)) &&
      matchesAsset(asset,query,byLog.get(asset.generationLogId||''))),sort,byLog);
  },[logs,assets,binScope,sessionIds,sceneBinCategory,kind,sourceFilter,query,sort]);
  const sharedMatches=React.useMemo(()=>sortAssets(sharedAssets.filter(asset=>asset.available&&(kind==='all'||asset.kind===kind)&&matchesAsset(asset,query)),sort),[sharedAssets,kind,query,sort]);
  const firstBinId=(binScope==='shared'?sharedMatches:matches)[0]?.id;
  useLayoutEffect(()=>{if(binScroll.current)binScroll.current.scrollTop=0;},[firstBinId,binScope,sceneBinCategory,query,sort,kind,sourceFilter]);
  const outputDuration = timelineTotalDuration(playback);
  const editEnd=React.useMemo(()=>sequence.session?Math.max(outputDuration,seconds(sceneEnd(sequence))):outputDuration,[sequence,outputDuration]);
  const duration = shooting?Math.max(editEnd,plan.durationFrames/plan.fps):editEnd;
  const trackCount = audioTrackCountFor(sequence);
  const radioScroll=useRef<number>();
  const radioTrack=sequence.audio.find(a=>a.id===primaryId)?.track??sequence.session?.voices[0]?.track??0;
  useLayoutEffect(()=>{
    const tracks=editorRoot.current?.querySelector<HTMLElement>('[data-testid="timeline-track-viewport"]');
    if(!tracks)return;
    if(sessionPanel==='radio'){
      if(radioScroll.current===undefined)radioScroll.current=tracks.scrollTop;
      const lane=tracks.querySelector<HTMLElement>('[data-testid="audio-track-'+radioTrack+'"]');
      if(lane)tracks.scrollTop+=lane.getBoundingClientRect().top-tracks.getBoundingClientRect().top-Math.max(0,(tracks.clientHeight-lane.offsetHeight)/2);
    }else if(radioScroll.current!==undefined){
      tracks.scrollTop=radioScroll.current;
      radioScroll.current=undefined;
    }
  },[sessionPanel,radioTrack,trackCount]);
  const overlayTracks = overlayTrackCountFor(sequence);
  const underlayTracks = underlayTrackCountFor(sequence);
  const pendingTracks=React.useMemo(()=>{
    const pending=new Set<string>();
    for(const j of aiGenJobs)if(j.status==='generating'&&j.targetTrack)pending.add(j.targetTrack);
    if(takes){
      const active=new Set(takes.store.jobs.filter(j=>['prepared','submitting','pending','unknown'].includes(j.status)).map(j=>j.snapshotId));
      for(const s of takes.store.snapshots)if(s.sequenceId===(sequenceId||projectId)&&active.has(s.snapshotId))pending.add(s.target);
    }
    return pending;
  },[aiGenJobs,takes?.store,sequenceId,projectId]);
  const trackLayout=React.useMemo(()=>timelineTracks(sequence,pendingTracks),[sequence,pendingTracks]);
  const trackContext=useRef({pendingTracks,sequenceId,projectId});
  trackContext.current={pendingTracks,sequenceId,projectId};
  const v1Gaps=React.useMemo(()=>sequenceGaps(sequence.clips,sequence.fps),[sequence.clips,sequence.fps]);
  const markers = [...(sequence.markers || [])].sort((a, b) => a.time - b.time);
  const [activeMarkerId, setActiveMarkerId] = useState<string | null>(null);
  const [mvToolBusy, setMvToolBusy] = useState('');
  const [keepGap,setKeepGap]=useState(false);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [snapGuideTime, setSnapGuideTime] = useState<number | null>(null);
  const [selectedGapId, setSelectedGapId] = useState<string | null>(null);
  const [gapPopoverOpen, setGapPopoverOpen] = useState(false);
  const gapToolbarButton=useRef<HTMLButtonElement>(null);
  useEffect(()=>{if(shooting||previewFullscreen)setGapPopoverOpen(false);},[shooting,previewFullscreen]);
  const [agentOpen, setAgentOpen] = useState(false);
  const [gapInsertSec, setGapInsertSec] = useState(5);
  const [gapSplitCrossing, setGapSplitCrossing] = useState(true);
  const [shuttleSpeed, setShuttleSpeed] = useState<number>(0);
  const [inPoint, setInPoint] = useState<number | null>(null);
  const [outPoint, setOutPoint] = useState<number | null>(null);
  const [loopInOut, setLoopInOut] = useState(true);
  const playheadRef = useRef(0);
  playheadRef.current = playhead;
  const selectedGap: TimelineGap | null = selectedGapId ? v1Gaps.find(g => g.id === selectedGapId) || null : null;

  // J / K / L Shuttle driver (handles reverse -1×/-2×/-4× and fast-forward 2×/4× smoothly)
  useEffect(() => {
    if (shuttleSpeed === 0 || shuttleSpeed === 1) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const cur = playheadRef.current;
      let next = cur + dt * shuttleSpeed;
      const hasLoop = loopInOut && inPoint !== null && outPoint !== null && outPoint > inPoint + 0.05;
      if (hasLoop && shuttleSpeed > 0 && next >= outPoint!) {
        next = inPoint!;
      } else if (hasLoop && shuttleSpeed < 0 && next <= inPoint!) {
        next = outPoint!;
      } else if (next <= 0) {
        seek(0, true);
        setShuttleSpeed(0);
        return;
      } else if (next >= duration) {
        seek(duration, true);
        setShuttleSpeed(0);
        return;
      }
      seek(next, true);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [shuttleSpeed, duration, inPoint, outPoint, loopInOut]);

  const reviewSequence=reviewTrim&&review?{...sequence,clips:sequence.clips.map(c=>c.id===reviewTrim.id?reviewTrim:c)}:monitorSequence;
  const cut=review&&cutPair(reviewSequence,review);
  const loopWindow=soundPreview??trial??(cut?around(cut.cut,preRoll,postRoll,duration,sequence.fps):
    loopInOut&&inPoint!==null&&outPoint!==null&&outPoint>inPoint+.05?{start:inPoint,end:outPoint}:undefined);
  // Normal seek deliberately pauses. Loop seeks keep the transport running.
  const cycleLoop=()=>{
    if(!loopWindow)return;
    const start=loopWindow.start;
    setPlayhead(start);setNativeSeekRevision(n=>n+1);
    if(player.current){player.current.currentTime=start;if(player.current.paused)void player.current.play().catch(()=>setPlaying(false));}
  };
  useEffect(()=>{
    const media=player.current;
    if(!playing||!media||!loopWindow)return;
    let raf=0;
    const check=()=>{
      if(!media.seeking&&!media.paused&&media.currentTime>=loopWindow.end-.33/sequence.fps)cycleLoop();
      raf=requestAnimationFrame(check);
    };
    raf=requestAnimationFrame(check);return ()=>cancelAnimationFrame(raf);
  },[playing,loopWindow?.start,loopWindow?.end,sequence.fps]);
  const finishTransport=()=>{if(!loopWindow)setPlaying(false);else cycleLoop();};
  useEffect(()=>{
    if(playing&&loopWindow&&playhead>=loopWindow.end-.5/sequence.fps)cycleLoop();
  },[playing,playhead,loopWindow?.start,loopWindow?.end,sequence.fps]);

  const stopShuttle = () => setShuttleSpeed(0);
  const stepShuttle = (dir: -1 | 1) => {
    if (dir === 1) {
      if (shuttleSpeed === 0) {
        setShuttleSpeed(1);
        if (!playing) void playTimeline();
      } else if (shuttleSpeed < 0) {
        const next = shuttleSpeed === -4 ? -2 : shuttleSpeed === -2 ? -1 : 0;
        setShuttleSpeed(next);
      } else {
        player.current?.pause();
        setPlaying(false);
        setShuttleSpeed(shuttleSpeed === 1 ? 2 : 4);
      }
    } else {
      player.current?.pause();
      setPlaying(false);
      if (shuttleSpeed > 1) {
        const next = shuttleSpeed === 4 ? 2 : 1;
        setShuttleSpeed(next);
        if (next === 1) void playTimeline();
      } else if (shuttleSpeed === 1) {
        setShuttleSpeed(0);
      } else {
        setShuttleSpeed(shuttleSpeed === 0 ? -1 : shuttleSpeed === -1 ? -2 : -4);
      }
    }
  };

  const runRippleTrim = (edge: 'head' | 'tail') => {
    stopShuttle();
    player.current?.pause();
    setPlaying(false);
    const res = rippleTrimClipAtPlayhead(sequence, playhead, edge);
    if (!res.ok) {
      if (res.reason) setEditNotice(res.reason);
      return;
    }
    if (!commit(res.sequence)) return;
    seek(res.newPlayhead, true);
    setEditNotice(
      `Ripple trimmed ${edge} (${res.trimmedSec.toFixed(2)}s)${res.skippedLockedCount ? ` · ${res.skippedLockedCount} locked track stayed put` : ''}.`,
    );
  };

  const runInsertGapAtPlayhead = (seconds: number, openAiFill = false) => {
    const res = insertGapAtPlayhead(sequence, playhead, seconds, gapSplitCrossing);
    if (!commit(res.sequence)) return;
    setGapPopoverOpen(false);
    clearSelection();
    const newGaps = sequenceGaps(res.sequence.clips, res.sequence.fps);
    const created = newGaps.find((g) => Math.abs(g.start - res.gapStart) < 1 / res.sequence.fps);
    if (created) setSelectedGapId(created.id);
    seek(res.gapStart, true);
    if (openAiFill) {
      setInspectorOpen(true);
      setRightPanelMode('ai-gen');
    }
    setEditNotice(
      `Inserted ${res.gapSeconds.toFixed(res.gapSeconds % 1 === 0 ? 0 : 1)}s gap at ${timelineTimecode(res.gapStart, res.sequence.fps)} (${res.movedCount} shifted${res.skippedLockedCount ? `, ${res.skippedLockedCount} locked stayed put` : ''}).`,
    );
  };

  const openGapFill=(gap:TimelineGap)=>{
    clearSelection();
    setSessionPanel(undefined);setExpanded(false);setLibraryPreview(null);
    setSelectedGapId(gap.id);
    setInspectorOpen(true);
    setRightPanelMode('ai-gen');
  };
  const moveOffV1=(clip:SequenceClip,offset:number,track:number)=>{
    const next=moveV1ClipToOverlay(sequence,clip.id,offset,track,keepGap);
    if(next===sequence){setEditNotice('Cannot move clip. Check source, destination and downstream locks.');return;}
    if(commit(next,true))select(clip.id);
  };
  const refitGap=(id:string)=>{
    const result=liftForGap(sequence,id);
    if(!result.sequence){setEditNotice(result.error);return;}
    if(!commit(result.sequence,true))return;
    player.current?.pause();setPlaying(false);
    openGapFill(result.gap);seek(result.gap.start,true);
    setEditNotice('Original on '+result.track+' (disabled). '+(shortcuts.toggleClip.length?'Press '+shortcutText(shortcuts.toggleClip)+' to restore. ':'')+'Review V1 frames before generating.');
  };
  const runRippleCloseGap = (gap: TimelineGap) => {
    const res = rippleCloseGap(sequence, gap.start, gap.end);
    if (!commit(res.sequence)) return;
    setSelectedGapId(null);
    seek(gap.start, true);
    setEditNotice(
      `Closed ${res.gapSeconds.toFixed(res.gapSeconds % 1 === 0 ? 0 : 1)}s gap (ripple: ${res.movedCount} shifted${res.skippedLockedCount ? `, ${res.skippedLockedCount} locked stayed put` : ''}).`,
    );
  };
  const [canvasEditMode, setCanvasEditMode] = useState(false);
  const [transformDraft, setTransformDraft] = useState<{ id: string; scale: number; x: number; y: number; snapX?: boolean; snapY?: boolean } | null>(null);
  const canvasDrag = useRef<{ mode: 'move' | 'scale'; id: string; startX: number; startY: number; origScale: number; origX: number; origY: number; cx: number; cy: number; startDist: number; w: number; h: number; moved: boolean } | null>(null);
  const transformStageRef = useRef<HTMLDivElement>(null);
  const [audioDrag, setAudioDrag] = useState<{ id: string; offset: number; track: number } | null>(null);
  const audioDragStart = useRef<{ id: string; clientX: number; clientY: number; origOffset: number; origTrack: number; moved: boolean } | null>(null);
  const [overlayDrag, renderOverlayDrag] = useState<{ id: string; offset: number; track: number; dy?: number; toV1Index?: number | null; v1SeamTime?: number | null } | null>(null);
  const overlayDragStart = useRef<{ id: string; clientX: number; clientY: number; origOffset: number; origTrack: number; moved: boolean } | null>(null);
  const [v1Drag, renderV1Drag] = useState<{ dy:number; id: string; offset: number; reorderIndex: number | null; seamTime: number | null; targetOverlayTrack: number | null } | null>(null);
  const v1DragStart = useRef<{ id: string; origIndex: number; clientX: number; clientY: number; origOffset: number; minOffset: number; moved: boolean } | null>(null);
  // Pointer-up can precede the React render for the final move in WebKit.
  const latestV1Drag=useRef<typeof v1Drag>(null),latestOverlayDrag=useRef<typeof overlayDrag>(null);
  // Coalesce pointer samples without dropping the final placement.
  const dragFrame=useRef<number|null>(null);
  const drawVideoDrag=()=>{
    dragFrame.current=null;
    renderV1Drag(latestV1Drag.current);
    renderOverlayDrag(latestOverlayDrag.current);
  };
  const scheduleDrag=(end:boolean)=>{
    if(end){
      if(dragFrame.current!==null)cancelAnimationFrame(dragFrame.current);
      drawVideoDrag();
    }else if(dragFrame.current===null)dragFrame.current=requestAnimationFrame(drawVideoDrag);
  };
  useEffect(()=>()=>{if(dragFrame.current!==null)cancelAnimationFrame(dragFrame.current);},[]);
  const setV1Drag=(drag:typeof v1Drag)=>{latestV1Drag.current=drag;scheduleDrag(!drag);};
  const setOverlayDrag=(drag:typeof overlayDrag)=>{latestOverlayDrag.current=drag;scheduleDrag(!drag);};
  const suppressDragClick=(target:HTMLElement)=>{
    const swallow=(event:MouseEvent)=>event.stopPropagation();
    target.addEventListener('click',swallow,{capture:true,once:true});
    setTimeout(()=>target.removeEventListener('click',swallow,true),0);
  };
  const findVideoLaneAtY = (clientY: number): { kind: 'V1' } | { kind: 'overlay'; trackIndex: number } | null => {
    const nodes = Array.from(document.querySelectorAll<HTMLElement>('[data-video-track-key]'));
    for (const node of nodes) {
      const rect = node.getBoundingClientRect();
      if (clientY >= rect.top && clientY <= rect.bottom) {
        const key = node.dataset.videoTrackKey;
        if (key === 'V1') return { kind: 'V1' };
        const rawIdx = node.dataset.overlayTrackIndex;
        if (rawIdx !== undefined && rawIdx !== '') return { kind: 'overlay', trackIndex: Number(rawIdx) };
      }
    }
    return null;
  };

  const [multiDrag, setMultiDrag] = useState<{ ids: Set<string>; delta: number } | null>(null);
  const multiDragStart = useRef<{ anchorId: string; anchorOrigOffset: number; anchorSpan: number; clientX: number; ids: Set<string>; minDelta: number; moved: boolean } | null>(null);
  const [marquee, setMarquee] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const marqueeStart = useRef<{ x: number; y: number; additive: boolean; baseIds: string[]; moved: boolean } | null>(null);
  const [titleDrag, setTitleDrag] = useState<{ id: string; offset: number; duration: number } | null>(null);
  const titleDragStart = useRef<{ id: string; mode: 'move' | 'start' | 'end'; clientX: number; origOffset: number; origDuration: number; moved: boolean } | null>(null);
  const audioLanesRef = useRef<HTMLDivElement>(null);
  const canvasWidth=Math.max(760,duration*zoom+120);
  const ruler=timelineRuler(canvasWidth/zoom,zoom,sequence.fps,viewport);
  const minZoom=Math.min(shooting?1:10,Math.max(.01,((timelineScroll.current?.clientWidth||600)-20)/Math.max(1,duration)));
  const fitTimeline=()=>{
    const width=timelineScroll.current?.clientWidth||600;
    changeZoom((width-20)/Math.max(1,duration));zoomScroll.current=0;
    if(timelineScroll.current)timelineScroll.current.scrollLeft=0;
  };
  const maxZoom=sequence.fps*80;
  const changeZoom=(value:number)=>{
    const next=Math.max(minZoom,Math.min(maxZoom,value));
    if(Math.abs(next-zoom)<0.001)return;
    const element=timelineScroll.current;
    if(element){
      const position=playhead*zoom-element.scrollLeft;
      const anchor=position>=0&&position<element.clientWidth?position:element.clientWidth/2;
      zoomScroll.current=Math.max(0,playhead*next-anchor);
    }
    setZoom(next);
  };
  const sceneMarkers=sequenceSceneMarkers(sequence.clips,Object.fromEntries(Object.entries(sceneResults as Record<string,{url:string;cuts:number[]}>).filter(([id,result])=>assets.some(a=>a.id===id&&a.url===result.url)).map(([id,result])=>[id,result.cuts])),sequence.fps);
  const videoSources=assets.filter(asset=>asset.kind==='video'&&sequence.clips.some(clip=>clip.assetId===asset.id));
  const analyzeCuts=async()=>{
    if(analyzing||!videoSources.length)return;
    const controller=new AbortController();sceneRequest.current=controller;setAnalyzing(true);
    let failed=0;let completed=0;
    try{
      for(const asset of videoSources){
        if(controller.signal.aborted)return;
        setSceneStatus(`Analyzing ${completed+1}/${videoSources.length}…`);
        try{
          const response=await fetch('/api/media/scenes?url='+encodeURIComponent(asset.url),{signal:controller.signal});
          if(!response.ok)throw new Error('Scene analysis failed');
          const data=await response.json();
          if(!Array.isArray(data.cuts))throw new Error('Invalid scene analysis');
          if(!controller.signal.aborted)setSceneResults(current=>({...current,[asset.id]:{url:asset.url,cuts:data.cuts.filter((t:unknown)=>typeof t==='number'&&Number.isFinite(t))}}));
        }catch{if(controller.signal.aborted)return;failed++;}
        completed++;
      }
      setSceneStatus(failed?`Analyzed ${completed-failed}/${completed} videos · ${failed} unavailable`:'Analysis complete');
    }finally{if(!controller.signal.aborted)setAnalyzing(false);}
  };
  const snapTargetsFor=(excludeIds?:string|Set<string>,includePlayhead=false)=>{
    const excluded=typeof excludeIds==='string'?new Set([excludeIds]):excludeIds;
    const targets=[0,duration,...markers.map(m=>m.time),...sceneMarkers.map(m=>m.time)];
    for(const beat of sequence.session?.beats??[])targets.push(seconds(beat.from),seconds(beat.to));
    if(shooting)for(const t of plan.tracks)for(const r of t.regions){
      if(!excluded?.has(r.id))targets.push(r.inFrame/sequence.fps,r.outFrame/sequence.fps);
    }
    if(includePlayhead)targets.push(playhead);
    for(const item of sequenceLayout(sequence.clips,sequence.fps)){
      if(!excluded?.has(item.clip.id))targets.push(item.offset,item.offset+item.duration);
    }
    for(const ov of (sequence.overlays||[])){
      if(!excluded?.has(ov.id)){const d=clipDuration(ov,sequence.fps);targets.push(ov.offset,ov.offset+d);}
    }
    for(const a of sequence.audio){
      if(!excluded?.has(a.id))targets.push(a.offset,a.offset+(a.end-a.start));
    }
    for(const t of (sequence.titles||[])){
      if(!excluded?.has(t.id))targets.push(t.offset,t.offset+t.duration);
    }
    return targets;
  };
  const {scrubbing,playheadEvents,finishPlayheadDrag,cancelPlayheadDrag}=usePlayheadDrag((x,dragging)=>{
    if(!timelineCanvas.current)return;
    if(shuttleSpeed)stopShuttle();
    if(player.current&&!player.current.paused)player.current.pause();
    const raw=(x-timelineCanvas.current.getBoundingClientRect().left)/zoom;
    const snapped=findSnapTime(raw,snapEnabled?snapTargetsFor():[],zoom,sequence.fps,snapEnabled);
    setSnapGuideTime(dragging?snapped.snappedTo:null);
    seek(snapped.time,false,dragging);
  },projectId+'/'+(sequenceId??''),editorActive,shooting);
  const pictureGaps=React.useMemo(()=>sequenceGaps(playback.clips,sequence.fps),[playback.clips,sequence.fps]);
  const parkedTime=(time:number)=>shooting?time:parkedGapPreviewTime(pictureGaps,time,sequence.fps);
  const monitorTime=playing?playhead:parkedTime(playhead);
  const parkedGap=monitorTime!==playhead?v1Gaps.find(g=>Math.abs(g.start-playhead)<1e-6):undefined;
  const frameAtCursor=sequenceFrameAt(playback.clips,monitorTime,sequence.fps);
  const timelineFrame=frameAtCursor&&(frameAtCursor.clip.disabled||transparentPicture(frameAtCursor.clip))?null:frameAtCursor;
  const timelineAsset=assets.find(a=>a.id===timelineFrame?.clip.assetId);
  const overlayFrames=overlayFramesAt(playback.overlays,monitorTime,sequence.fps).filter(f=>!transparentPicture(f.clip));
  // The Shooting monitor follows a generated take above a guide, including
  // edits of its active comp. Ordinary graphics remain part of Editing.
  const programLayers=guideMonitor && outputDuration>0 && Math.abs(monitorTime-outputDuration)<1e-6
    ? overlayFramesAt(playback.overlays,Math.max(0,outputDuration-1/sequence.fps),sequence.fps) : overlayFrames;
  const programTake=guideMonitor && programLayers.filter(f=>f.track>=0 && f.clip.takePart &&
    !transparentPicture(f.clip)).at(-1);
  const programTrack=programTake?videoTrackKey(programTake.track):'V1';
  const programFrame=programTake||timelineFrame;
  const programAsset=programTake?assets.find(a=>a.id===programTake.clip.assetId):timelineAsset;
  const shootingCaptureSource=React.useMemo(()=>{
    const v1End=sequenceDuration(playback.clips,sequence.fps);
    const pastV1End=v1End>0&&playhead>=v1End-0.5/sequence.fps;
    if((programTake || !pastV1End)&&programAsset?.kind==='video'&&programFrame){
      return {asset:programAsset,sourceTime:programFrame.sourceTime,isLastFrame:false};
    }
    const layout=sequenceLayout(playback.clips,sequence.fps);
    let candidate: (typeof layout)[number] | undefined;
    for(const item of layout){
      const a=assets.find(x=>x.id===item.clip.assetId);
      if(a?.kind!=='video'||item.clip.disabled||transparentPicture(item.clip))continue;
      if(item.offset<=playhead+0.05)candidate=item;
    }
    if(!candidate)return null;
    const asset=assets.find(x=>x.id===candidate!.clip.assetId);
    if(!asset||asset.kind!=='video')return null;
    const assetDur=asset.metadata?.duration;
    const isUntrimmedTail=Boolean(assetDur&&assetDur>0.2&&candidate.clip.end>=assetDur-0.08);
    return {asset,sourceTime:Math.max(candidate.clip.start,candidate.clip.end-1/sequence.fps),isLastFrame:true,exactLastFrame:isUntrimmedTail};
  },[programAsset,programFrame,programTake,playback.clips,sequence.fps,playhead,assets]);
  const directorProgramAudible = shootingCanvasMode !== 'refs' && !directorProgramMuted && !programFrame?.clip.muted && isTrackAudible(programTrack, sequence.trackStates);
  const lastDirectorClipRef = useRef<{ clipId: string; playing: boolean }>({ clipId: '', playing: false });
  useEffect(() => {
    const el = directorVideoRef.current;
    if (!shooting || !el || !programFrame) {
      lastDirectorClipRef.current = { clipId: '', playing: false };
      return;
    }
    el.muted = !directorProgramAudible;
    el.volume = Math.min(1, Math.max(0, programFrame.clip.volume ?? 1));
    const rate = clipSpeed(programFrame.clip);
    const clipChanged = lastDirectorClipRef.current.clipId !== programFrame.clip.id;
    const startedPlaying = guidePlaying && !lastDirectorClipRef.current.playing;
    lastDirectorClipRef.current = { clipId: programFrame.clip.id, playing: guidePlaying };

    if (guidePlaying) {
      if (el.playbackRate !== rate) el.playbackRate = rate;
      // Only seek once on playback start / clip switch, or if drift is genuinely huge (>1.2s) and decoder is idle.
      if (clipChanged || startedPlaying) {
        if (el.readyState >= 1 && Math.abs(el.currentTime - programFrame.sourceTime) > 0.08) {
          el.currentTime = programFrame.sourceTime;
        }
        void el.play().catch(() => {});
      } else if (!el.seeking && el.readyState >= 3 && Math.abs(el.currentTime - programFrame.sourceTime) > 1.2) {
        el.currentTime = programFrame.sourceTime;
      } else if (el.paused && !el.seeking && el.readyState >= 2) {
        void el.play().catch(() => {});
      }
    } else {
      if (!el.paused) el.pause();
      if (el.readyState >= 1 && !el.seeking && Math.abs(el.currentTime - programFrame.sourceTime) > 0.02) {
        el.currentTime = programFrame.sourceTime;
      }
    }
  }, [guideMonitor, guidePlaying, directorProgramAudible, programFrame?.sourceTime, programFrame?.clip.id, programFrame?.clip.speed, programFrame?.clip.volume, programAsset?.url]);
  const transitionAtCursor=sequenceTransitionAt(playback.clips,monitorTime,sequence.fps);
  const timelineTransition=transitionAtCursor && (transitionAtCursor.incoming.disabled||transitionAtCursor.outgoing.disabled||
    (transparentPicture(transitionAtCursor.incoming)&&transparentPicture(transitionAtCursor.outgoing)))?null:transitionAtCursor;
  const underlayFrames=overlayFrames.filter(f=>f.track<0);
  const topOverlayFrames=overlayFrames.filter(f=>f.track>=0);
  const overlayFrame=overlayFrames.at(-1)??null;
  const overlayAsset=assets.find(a=>a.id===overlayFrame?.clip.assetId);
  const activeTitles=activeTitlesAt(sequence.titles,monitorTime);
  const cadence=React.useMemo(()=>inspectCadence(playback,assets),[playback,assets]);
  useEffect(()=>{setDirectFailure('');},[previewSignature,projectId]);
  useEffect(()=>{
    setNativeProxyFailure(null);setAudioFallback('');resumeFallback.current=false;
  },[projectId,nativeOverride,signature]);
  const previewPicture=React.useMemo(
    ()=>bypassColorPreview
      ?{...picture,clips:picture.clips.map(c=>({...c,color:undefined})),overlays:picture.overlays?.map(o=>({...o,color:undefined})),adjustments:[]}
      :picture,
    [picture,bypassColorPreview],
  );
  const directPlan=React.useMemo(()=>desktop?directPlaybackPlan(previewPicture,assets,useNative):{layers:[],fallback:''},[desktop,previewPicture,assets,useNative]);
  const liveEligible=desktop&&directEnabled&&(!!directPlan.layers.length||Boolean(picture.titles?.length))&&!directPlan.fallback&&!directFailure;
  // Native audio parameters stay independent from picture routing.
  const matched=useLiveMatches(directPlan.layers,playback,timelineFrame?.clip.id,projectId,revision,liveEligible&&editorActive&&!guideMonitor);
  const nativeRecipe=React.useMemo(()=>useNative&&liveEligible?nativeLiveSegments(matched.layers,sequence.fps,sequence.ratio,picture.titles):null,[useNative,liveEligible,matched.layers,sequence.fps,sequence.ratio,picture.titles]);
  const liveTitles=React.useMemo(()=>JSON.stringify((picture.titles??[]).map(t=>({
    text:t.text,offset:t.offset,duration:t.duration,style:t.style,
    ...(t.fontSize!==undefined?{fontSize:t.fontSize}:{}),
    ...(t.color?{color:t.color}:{}),
    ...(t.bgColor?{bgColor:t.bgColor}:{}),
    ...(t.bgOpacity!==undefined?{bgOpacity:t.bgOpacity}:{}),
    ...(t.x!==undefined?{x:t.x}:{}),
    ...(t.y!==undefined?{y:t.y}:{}),
    ...(t.fadeIn!==undefined?{fadeIn:t.fadeIn}:{}),
    ...(t.fadeOut!==undefined?{fadeOut:t.fadeOut}:{}),
  }))),[picture.titles]);
  const [liveRecipe,liveGains]=React.useMemo(()=>{
    if(!nativeRecipe)return ['',''];
    if(!nativeRecipe.length||!nativeRecipe.every(c=>'style' in c))return [JSON.stringify(nativeRecipe),''];
    const gains:number[]=[];
    const structure=nativeRecipe.map(c=>{
      if(!('style' in c))return c;
      gains.push(c.style.gain);
      return {...c,audible:!c.style.image,style:{...c.style,gain:1}};
    });
    return [JSON.stringify(structure),JSON.stringify(gains)];
  },[nativeRecipe]);
  const previousLive=useRef({projectId,liveRecipe});
  const pictureDuration=timelineTotalDuration(picture);
  const audioOnly=realtime&&pictureDuration===0&&playback.audio.length>0;
  const direct=audioOnly||(!nativeProxyFailure&&liveEligible&&(!useNative||nativeRecipe!==null));
  const native=editorActive&&direct&&useNative&&(audioOnly||nativeRecipe!==null);
  useEffect(()=>{if(direct&&(!editorActive||guideMonitor||libraryPreview||canvasEditMode||previewMode!=='timeline'))setPlaying(false);},[direct,editorActive,guideMonitor,libraryPreview,canvasEditMode,previewMode]);
  // For a paused straight-cut head trim, decode the prospective in-point
  // while the pointer settles. The timeline itself is committed only on release.
  const canPreviewHeadTrim=!sequence.clips[0]?.takeStack&&!!native&&!playing&&!shooting&&!libraryPreview&&!canvasEditMode&&previewMode==='timeline'&&playhead===0&&
    nativeRecipe?.every(segment=>!('style' in segment))&&!directPlan.layers.some(layer=>layer.match);
  const activeTrimPreview=canPreviewHeadTrim&&trimPreview?.signature===signature&&trimPreview.projectId===projectId?trimPreview:null;
  const previewHeadTrim=(clip:SequenceClip,next:SequenceClip)=>{
    if(trimPreviewTimer.current!==null)clearTimeout(trimPreviewTimer.current);
    trimPreviewTimer.current=null;
    if(!canPreviewHeadTrim||sequence.clips[0]?.id!==clip.id)return;
    if(next.start===clip.start){setTrimPreview(null);return;}
    trimPreviewTimer.current=setTimeout(()=>{
      trimPreviewTimer.current=null;
      const candidate={...sequence,clips:sequence.clips.map(item=>item.id===clip.id?next:item)};
      if(!preservesLockedClips(sequence.clips,candidate.clips,sequence.fps)){setTrimPreview(null);return;}
      const plan=directPlaybackPlan(compSequence(candidate),assets,useNative);
      const segments=!plan.fallback?nativeLiveSegments(plan.layers,sequence.fps,sequence.ratio):null;
      if(!segments||segments.some(segment=>'style' in segment)){setTrimPreview(null);return;}
      setTrimPreview({signature,projectId,recipe:JSON.stringify(segments),duration:timelineTotalDuration(candidate)});
    },45);
  };
  const exitPreviewFullscreen=()=>{
    setPreviewFullscreen(false);
    if(document.fullscreenElement===previewPanel.current)void document.exitFullscreen().catch(()=>{});
  };
  const togglePreviewFullscreen=()=>{
    if(previewFullscreen){exitPreviewFullscreen();return;}
    const tracks=editorRoot.current?.querySelector<HTMLElement>('[data-testid="timeline-track-viewport"]');
    const panels=Array.from<HTMLElement,number>(editorRoot.current?.querySelectorAll<HTMLElement>('[data-testid="editor-library-panel"] .studio-scroll, [data-testid="editor-inspector-panel"] .studio-scroll')??[],panel=>panel.scrollTop);
    timelinePosition.current={left:timelineScroll.current?.scrollLeft??0,top:tracks?.scrollTop??0,panels};
    setContextMenu(null);setOutputOpen(false);setMoreOpen(false);setPreviewSettingsOpen(false);setCanvasEditMode(false);
    if(libraryPreview||previewMode==='source'){sourcePlayer.current?.pause();setLibraryPreview(null);setPreviewMode('timeline');}
    setPreviewFullscreen(true);
    // Keep the same player mounted. The desktop host owns its native window;
    // in browsers request the display fullscreen when the API is available.
    if(!desktop&&previewPanel.current?.requestFullscreen)void previewPanel.current.requestFullscreen().catch(()=>{});
  };
  useEffect(()=>{
    if(!previewFullscreen)return;
    if(!editorActive){exitPreviewFullscreen();return;}
    const panel=previewPanel.current;
    const setDesktopFullscreen=(enabled:boolean)=>{
      const invoke=(window as any).__TAURI_INTERNALS__?.invoke;
      if(!desktop||!invoke)return;
      fullscreenCommand.current=fullscreenCommand.current.catch(()=>{}).then(()=>invoke('preview_fullscreen',{enabled})).catch(()=>{});
    };
    setDesktopFullscreen(true);
    const handleExit=()=>{if(!document.fullscreenElement)setPreviewFullscreen(false);};
    document.addEventListener('fullscreenchange',handleExit);
    return()=>{
      document.removeEventListener('fullscreenchange',handleExit);
      setDesktopFullscreen(false);
      if(document.fullscreenElement===panel)void document.exitFullscreen().catch(()=>{});
    };
  },[previewFullscreen,editorActive,desktop]);
  const readyPreview=!direct&&previewJob?.status==='completed'&&previewJob.signature===previewSignature&&!previewContractError(previewJob,picture,pictureDuration);
  const nativeProxy=editorActive&&mac&&nativeOverride!==false&&readyPreview&&typeof previewJob.nativePreviewUrl==='string'&&nativeProxyFailure!==previewJob.id;
  const proxyDuration=nativeProxy&&!realtime?Math.min(duration,previewJob.renderedDuration):duration;
  const nativeProxyRecipe=nativeProxy?JSON.stringify([{url:previewJob.nativePreviewUrl,start:0,duration:previewJob.renderedDuration,offset:0,audible:true}]):'';
  useEffect(()=>{
    if(!nativeProxy||!autoplay.current||guideMonitor||libraryPreview||canvasEditMode||previewMode!=='timeline')return;
    autoplay.current=false;setWaitingToPlay(false);setPlaying(true);
  },[nativeProxy,guideMonitor,libraryPreview,canvasEditMode,previewMode]);
  useEffect(()=>{
    if(readyPreview&&(!editorActive||guideMonitor||libraryPreview||canvasEditMode||previewMode!=='timeline')){player.current?.pause();setPlaying(false);}
  },[readyPreview,editorActive,guideMonitor,libraryPreview,canvasEditMode,previewMode]);
  useEffect(()=>{
    const video=player.current;
    if(video)return ()=>cancelMediaScrub(video);
  },[previewMode,readyPreview,previewJob?.id,libraryPreview,canvasEditMode,nativeProxy]);
  useEffect(()=>{
    const media=sourcePlayer.current;
    if(previewMode==='source'&&selected&&media){media.pause();media.currentTime=selected.start;media.volume=Math.min(1,selected.volume);}
  },[previewMode,selected?.id,selected?.start,selected?.end,selected?.volume]);
  const cancelJob=(id:string,project=projectId)=>{if(id)void fetch(`/api/projects/${encodeURIComponent(project)}/sequence/export/${id}/cancel`,{method:'POST'}).catch(()=>{});};
  const cancelPreview=(stopRender=true)=>{
    if(previewTimer.current!==null)clearTimeout(previewTimer.current);previewTimer.current=null;
    ++previewEpoch.current;
    if(request.current){if(stopRender)canceledRequests.current.add(request.current);request.current.abort();}
    if(stopRender)cancelJob(pendingJob.current);
    pendingJob.current='';activePreview.current='';autoplay.current=false;setWaitingToPlay(false);setPreparing(false);
  };
  useEffect(()=>{
    setPlayhead(t=>Math.min(t,duration));
    return()=>{++generation.current;};
  },[signature,projectId]);
  useEffect(()=>{
    const gainOnly=!!native&&!!liveGains&&previousLive.current.projectId===projectId&&previousLive.current.liveRecipe===liveRecipe;
    previousLive.current={projectId,liveRecipe};
    readyKey.current='';setPreviewJob(null);setPreviewError('');player.current?.pause();
    if(!gainOnly)setPlaying(false);
    // Moving to another project or closing this editor detaches the UI. A
    // server job already submitted can finish and be recovered by its recipe.
    // Editing the current timeline still cancels its now-obsolete job.
    return()=>cancelPreview(previewInput.current.projectId===projectId&&previewInput.current.signature!==previewSignature);
  },[previewSignature,projectId]);
  useEffect(()=>{
    if(exporting){cancelPreview();return;}
    if(direct||guideMonitor||!backgroundPreview||!hasPlayback||readyKey.current===previewSignature)return;
    previewTimer.current=setTimeout(()=>{previewTimer.current=null;void startPreview();},800);
    return()=>{if(previewTimer.current!==null)clearTimeout(previewTimer.current);previewTimer.current=null;};
  },[direct,guideMonitor,backgroundPreview,previewSignature,projectId,exporting]);
  useEffect(()=>{
    if(previewMode!=='timeline'||libraryPreview){autoplay.current=false;setWaitingToPlay(false);}
  },[previewMode,libraryPreview]);
  useEffect(()=>{
    let previous=previousSequence.current;
    if(recordedSequence.current!==signature && previous.binAssetIds && sequence.binAssetIds && takes){
      // Receiving media is independent of a timeline edit. Undo may remove
      // the new instance, but its file must still be available in Scene.
      const old=new Set(previous.binAssetIds);
      const incoming=sequence.binAssetIds.filter(id=>!old.has(id));
      if(incoming.length){
        const received=new Set(takes.store.jobs.filter(j=>j.binAdded).flatMap(j=>j.outputAssetIds));
        for(const asset of assets)if(asset.cameraTake?.sequenceId===(sequenceId??'main'))received.add(asset.id);
        const additions=incoming.filter(id=>received.has(id));
        if(additions.length){
          const withMedia=(q:Sequence)=>q.binAssetIds
            ? {...q,binAssetIds:[...new Set([...additions,...q.binAssetIds])]} : q;
          previous=withMedia(previous);
          history.current.past=history.current.past.map(withMedia);
          history.current.future=history.current.future.map(withMedia);
        }
      }
    }
    if(recordedSequence.current!==signature && JSON.stringify(previous)!==signature){
      history.current.past=[...history.current.past.slice(-49),structuredClone(previous)];history.current.future=[];setHistoryVersion(v=>v+1);
    }
    previousSequence.current=structuredClone(sequence);recordedSequence.current='';
  },[signature]);

  const guideVideos=React.useMemo(()=>workshopVideos(sequence,studio),[sequence.animatic,studio?.savedSequences]);
  const commit=(next:Sequence,discrete=false,operation="")=>{
    if(addsGuidePicture(sequence,next,guideVideos)){
      setEditNotice(ui('Animatic belongs on a Shooting reference track.'));
      return false;
    }
    if(takes)next=linkTakeClips(sequence,next,takes.store,assets);
    try{next=reconcileSound(sequence,next,assets);}
    catch(error){setEditNotice((error as Error).message);return false;}
    if(crossesTakeCut(next)){
      setEditNotice('A transition overlaps a take cut. Shorten the transition or move the cut farther from the clip edge.');
      return false;
    }
    if(next.binAssetIds){
      const added=[...next.clips,...next.audio,...(next.overlays||[])].map(c=>c.assetId).concat(referenceIds(next.shooting)).filter(id=>!timelineAssetIds.has(id));
      if(added.length)next={...next,binAssetIds:[...new Set([...next.binAssetIds,...added])]};
    }
    if(JSON.stringify(next)===signature)return false;
    const lockedOverlayBlocked=(sequence.overlays||[]).some(c=>c.locked&&!(next.overlays||[]).some(n=>n.id===c.id&&JSON.stringify({...n,locked:false})===JSON.stringify({...c,locked:false})));
    if(!preservesLockedClips(sequence.clips,next.clips,sequence.fps,next.fps)||sequence.audio.some(c=>c.locked&&!next.audio.some(n=>n.id===c.id&&JSON.stringify({...n,locked:false})===JSON.stringify({...c,locked:false})))||lockedOverlayBlocked){setEditNotice('Unlock the affected clip first. This edit would change or move a locked clip.');return false;}
    setEditNotice('');
    const nowMs=Date.now();
    const structKey=(s:Sequence)=>`${s.clips.map(c=>c.id).join(',')}|${(s.overlays||[]).map(c=>c.id).join(',')}|${s.audio.map(c=>c.id).join(',')}|${(s.titles||[]).map(c=>c.id).join(',')}|${(s.adjustments||[]).map(c=>c.id).join(',')}`;
    const sameStructure=structKey(sequence)===structKey(next);
    // A swipe, a track addition and two different controls need distinct undo
    // entries even when they happen within one slider debounce window.
    const mergeKey=discrete||!sameStructure?'':JSON.stringify([structKey(next),operation]);
    const shouldCoalesce=!!mergeKey&&history.current.past.length>0&&nowMs-lastCommitMetaRef.current.at<350&&lastCommitMetaRef.current.structKey===mergeKey;
    if(!shouldCoalesce){
      history.current.past=[...history.current.past.slice(-49),structuredClone(sequence)];
    }
    history.current.future=[];
    lastCommitMetaRef.current={at:nowMs,structKey:mergeKey};
    recordedSequence.current=JSON.stringify(next);
    if(!sameStructure)for(const c of next.clips){
      if(!c.gapBridge||c.keyframes?.length||sequence.clips.some(old=>old.id===c.id))continue;
      const index=next.clips.indexOf(c);
      if(sequenceGaps(sequence.clips,sequence.fps).some(g=>g.beforeClip.id===next.clips[index-1]?.id&&g.afterClip.id===next.clips[index+1]?.id))
        pendingBridge.current.add(c.id);
    }
    latestSequenceRef.current=next;setHistoryVersion(v=>v+1);onChange(next);return true;
  };
  latestCommitRef.current=commit;

  const placeReady = (manual:string,newTrack=false) => {
    if (!takes) return false;
    const before = latestSequenceRef.current;
    const id = sequenceId || projectId;
    const result = placeTakes(before, takes.store, assets, id, manual,newTrack,projectId);
    if (!newTrack && result.sequence === before) {
      try {
        result.sequence = activateShootingTake(before, takes.store, assets, id, manual);
        if(result.sequence!==before){
          const clipIds=[...result.sequence.clips,...(result.sequence.overlays??[])].filter(c=>usesTake(c,manual)).map(c=>c.id);
          result.store={...takes.store,jobs:takes.store.jobs.map(j=>j.snapshotId===manual?{...j,status:'inserted',held:undefined,insertedClipIds:clipIds}:j)};
        }
      }
      catch (error) { setEditNotice(error.message); return false; }
    }
    if (result.sequence !== before && !commit(result.sequence, true)) return false;
    if (manual && result.sequence !== before) {
      const clip = [...result.sequence.clips, ...(result.sequence.overlays ?? [])].find(c => usesTake(c, manual));
      if (clip) seek(editSpan(result.sequence, clip.id).lo / result.sequence.fps, true);
    }
    if (result.store !== takes.store)
      void takes.update((current) => ({
        ...current,
        jobs: current.jobs.map((job) => {
          const updated = result.store.jobs.find((j) => j.snapshotId === job.snapshotId);
          return updated && (job.status === 'ready' || (manual === job.snapshotId && job.status === 'inserted'))
            ? updated
            : job;
        }),
      }));
    if (manual && result.sequence === before)
      setEditNotice('Take retained. Check media duration, target lock and free space at the original time.');
    return result.sequence !== before;
  };
  const stopSessionPlayback=()=>{
    player.current?.pause();sourcePlayer.current?.pause();setPlaying(false);setGuidePlaying(false);
  };
  const showSession=(mode:SessionProps['mode'])=>{
    setMonitorFocus(false);
    stopSessionPlayback();setExpanded(false);
    if(mode!=='sound'){setShooting(false);setOpened(undefined);}
    setPreviewMode('timeline');setLibraryPreview(null);setCanvasEditMode(false);setSessionPanel(mode);
  };
  useEffect(()=>{
    if(!soundDraft||!editorActive||lastSoundDraft.current===soundDraft)return;
    lastSoundDraft.current=soundDraft;
    if(!validProductionSoundDraft(soundDraft,projectId,revision,sequenceId??'main',sequence)||trial||review||cameraOpen||hybridOpen){
      setEditNotice(ui('The project changed. Review the production proposal again.'));consumeSoundDraft?.();return;
    }
    setInPoint(null);setOutPoint(null);setSelectedGapId(null);setSoundOpen(false);setMixOpen(false);
    showSession('sound');
    if(soundDraft.clipId){setSelectedIds([soundDraft.clipId]);seek(soundDraft.offset??0,true);}
    setActiveSoundDraft(soundDraft);
  },[soundDraft,editorActive,projectId,revision,sequenceId,sequence]);
  useEffect(()=>{
    if(activeSoundDraft&&(!editorActive||sessionPanel!=='sound')){setActiveSoundDraft(undefined);consumeSoundDraft?.();}
  },[activeSoundDraft,sessionPanel,editorActive]);
  useEffect(()=>{
    if(!storyTarget)return;
    const item=sequenceLayout(sequence.clips,sequence.fps).find(c=>c.clip.id===storyTarget.clipId);
    if(item)setSelectedIds([item.clip.id]);
    if(storyTarget.guideDeliveryId){
      try {
        const {plan,shot}=openDelivery(sequence,storyTarget.guideDeliveryId,sequenceId);
        setOpened({draft:{id:createLocalId(),sequenceId,shotId:shot.bundle.shotId,parentTakeId:'',
          ratio:sequence.ratio,anchorFrame:shot.anchorFrame,plan},persistent:false,session:shot});
        switchMode(true);
        setSelectedGapId(null);setInspectorOpen(true);setExpanded(false);
      }catch(e){setEditNotice(e.message);switchMode(false);}
    }else if(storyTarget.pictureOnly){
      setSessionPanel(undefined);setPreviewMode('timeline');setLibraryPreview(null);
    }else showSession(item?'bundle':'story');
    seek(item?.offset??storyTarget.time,true);
    consumeStoryTarget?.();
  },[storyTarget]);
  const runSession=(command:SessionCommand,extra:ProductionAsset[]=[])=>{
    const current=latestSequenceRef.current;
    if(JSON.stringify(current)!==signature)throw Error('Timeline changed. Select the target and try again.');
    const plan=planSession(current,[...assets,...extra],command,takes?.store);
    const next=applySession(current,plan);
    if(!latestCommitRef.current(next,true))throw Error('No change applied. Check clip locks, transitions and current values.');
    return next;
  };
  const sessionAlive=useRef(true);
  const liveScales=Object.fromEntries(matched.layers.filter(l=>l.autoScale).map(l=>[l.clip.id,l.autoScale!]));
  const matchSerial=useRef(0);
  const [comparison,setComparison]=useState<{mode:import('../models/cutReview').CompareMode;amount:number;composite:boolean}>({mode:'Two-up',amount:50,composite:false});
  const rememberView=()=>{
    if(!reviewHome.current)reviewHome.current={time:playhead,zoom,left:timelineScroll.current?.scrollLeft??0,
      top:editorRoot.current?.querySelector('[data-testid="timeline-track-viewport"]')?.scrollTop??0,inPoint,outPoint,loop:loopInOut};
  };
  const openReview=(target:ReviewTarget)=>{
    if(!cutPair(sequence,target))return;
    if(trial){resumeTrial.current=false;setTrial(undefined);}
    rememberView();
    stopSessionPlayback();stopShuttle();setContextMenu(null);setLibraryPreview(null);
    setPreviewMode('timeline');setCanvasEditMode(false);setReview(target);
    autoplay.current=false;setWaitingToPlay(false);
  };
  const closeReview=()=>{
    ++matchSerial.current;
    setBridgeNote(note=>note?.busy?undefined:note);
    stopSessionPlayback();stopShuttle();setReviewTrim(undefined);setReview(undefined);setProposed(undefined);
    setComparison({mode:'Two-up',amount:50,composite:false});
    autoplay.current=false;setWaitingToPlay(false);
    restoreView();
  };
  const restoreView=()=>{
    const home=reviewHome.current;reviewHome.current=undefined;
    if(!home)return;
    setInPoint(home.inPoint);setOutPoint(home.outPoint);setLoopInOut(home.loop);seek(home.time);
    setZoom(home.zoom);zoomScroll.current=home.left;
    requestAnimationFrame(()=>{
      if(timelineScroll.current)timelineScroll.current.scrollLeft=home.left;
      const tracks=editorRoot.current?.querySelector('[data-testid="timeline-track-viewport"]');
      if(tracks)tracks.scrollTop=home.top;
    });
  };
  useEffect(()=>{
    if(review&&(!cut||shooting||sessionPanel||libraryPreview||!editorActive))closeReview();
  },[review,!!cut,shooting,sessionPanel,libraryPreview,editorActive]);
  const acceptMatch=()=>{
    if(!proposal||proposal.choice!=='B'||sequence.trackStates?.V1?.locked)return;
    if(commit(monitorSequence,true)){setBridgeNote({id:proposal.clip.id,text:'Matched keyframes applied.'});closeReview();}
  };
  const alignCuts=async(id:string,automatic=false)=>{
    if(sequence.trackStates?.V1?.locked)return;
    if(!automatic)openReview({id,side:review?.id===id?review.side:'In'});
    const snapshot=latestSequenceRef.current;
    const serial=++matchSerial.current;
    setBridgeNote({id,text:'Comparing both cuts…',busy:true});
    try{
      const {corrected,note}=await matchBridge(projectId,snapshot,assets,id,liveScales);
      if(!sessionAlive.current||serial!==matchSerial.current)return;
      const q=latestSequenceRef.current;
      if(JSON.stringify(q)!==JSON.stringify(snapshot))throw Error('Edit changed. Retry Match both cuts.');
      if(corrected)setProposed({base:JSON.stringify(snapshot),clip:corrected,choice:'A'});
      setBridgeNote({id,text:note+(corrected?' · Review before accepting.':'')});
    }catch(e){if(sessionAlive.current&&serial===matchSerial.current)setBridgeNote({id,text:e instanceof Error?e.message:'Match failed.'});}
  };
  useEffect(()=>{
    if(bridgeNote?.busy)return;
    for(const id of pendingBridge.current){
      pendingBridge.current.delete(id);
      if(sequence.clips.some(c=>c.id===id&&c.gapBridge)){
        void alignCuts(id,true);
        break;
      }
    }
  },[sequence,bridgeNote]);
  useEffect(()=>{sessionAlive.current=true;return()=>{sessionAlive.current=false}},[]);
  const pendingSound=useRef(false);
  const directBundle=(clipId:string,takeId?:string)=>{
    try{
      const {plan,shot}=sessionShooting(sequence,clipId,assets,takes?.store,takeId);
      setOpened({draft:{id:createLocalId(),sequenceId:sequenceId||projectId,shotId:shot.bundle.shotId,
        parentTakeId:'',ratio:sequence.ratio,anchorFrame:shot.anchorFrame,plan},persistent:false,session:shot});
      switchMode(true);setExpanded(false);setSelectedGapId(null);setPlayhead(shot.anchorFrame/plan.fps);
      if(timelineScroll.current)timelineScroll.current.scrollLeft=Math.max(0,(shot.anchorFrame/plan.fps)*zoom-50);
    }catch(e){setEditNotice(e.message)}
  };
  const openBundle = (id: string, mode: 'new' | 'restore' | 'independent' = 'restore', versionId?: string) => {
    const source = takes?.store.snapshots.find((s) => s.snapshotId === id);
    if(!source&&sessionVisual?.bundle&&sessionVisual.takeStack?.imports?.some(t=>t.id===id)){
      directBundle(sessionVisual.id,id);return;
    }
    if (!source?.bundle || !takes) {
      setEditNotice('Legacy take · original settings unavailable.');
      return;
    }
    const saved = takes.store.versions?.find((v) => v.id === versionId);
    const sourceDraft =
      saved ??
      (mode === 'independent'
        ? independentShot(source, sequenceId || projectId, playhead)
        : forkBundle(source, sequenceId || projectId));
    const draft = {...sourceDraft,plan:shootingReferencePlan(sequence,sourceDraft.plan)};
    if (mode !== 'restore') void takes.update((prev) => putVersion(prev, draft));
    setOpened({ draft, persistent: !!saved || mode !== 'restore' });
    setExpanded(false);
    setSelectedGapId(null);
    switchMode(true);
    setGuidePlaying(false);
    setPlayhead(draft.anchorFrame / draft.plan.fps);
    if (timelineScroll.current)
      timelineScroll.current.scrollLeft = Math.max(0, (draft.anchorFrame / draft.plan.fps) * zoom - 50);
  };
  const savePlan = (updated: ShootingPlan, discrete = false) => {
    // Adding a reference then splitting it can happen inside one slider debounce.
    const current=latestSequenceRef.current;
    const structure=(p?:ShootingPlan)=>JSON.stringify(p?.tracks.map(t=>[t.id,...t.regions.map(r=>r.id)]));
    const separate=discrete||structure(opened?.draft.plan??current.shooting)!==structure(updated);
    if (!opened) return latestCommitRef.current({ ...current, shooting: updated },separate,'shooting');
    if(opened.session){
      try{
        const q=latestSequenceRef.current;
        const next=opened.session.guideDeliveryId?editDelivery(q,opened.session.guideDeliveryId,updated):keepSessionPlan(q,opened.session,updated);
        if(JSON.stringify(q)!==JSON.stringify(next)&&!latestCommitRef.current(next,separate,'shooting'))return false;
      }catch(e){setEditNotice(e.message);return false;}
    }
    const draft = { ...opened.draft, plan: updated };
    // Editing a restored take creates one editable version. Its frozen setup is never overwritten.
    const changedTracks=JSON.stringify(opened.draft.plan.tracks)!==JSON.stringify(updated.tracks);
    if (!opened.session && changedTracks) {
      draftHistory.past = [...draftHistory.past.slice(-49), opened.draft.plan];
      draftHistory.future = [];
    }
    const prior=opened.draft.plan.directorState;
    const changedDirection=(['directionText','promptOverride','firstFrameAssetId','lastFrameAssetId'] as const)
      .some(key=>(prior?.[key]??'')!==(updated.directorState?.[key]??''));
    const persistent=opened.persistent||(!opened.session&&!!sourceTake&&(changedTracks||changedDirection));
    setOpened((current) => (current?.draft.id === draft.id ? { ...current, draft, persistent } : current));
    if (persistent) void takes?.update((prev) => putVersion(prev, draft));
    return true;
  };
  useEffect(()=>{
    // Undo and Redo can remove or restore the exact inserted instance.
    const ids=new Set([...sequence.clips, ...(sequence.overlays ?? [])].map(c=>c.id));
    const tracked = (j: TimelineGenJob) => j.insertedId && (j.adjacent || j.framePair?.sequenceId === (sequenceId ?? 'main'));
    if(aiGenJobs.some(j=>tracked(j)&&(j.status==='inserted')!==ids.has(j.insertedId))){
      setAiGenJobs(old=>old.map(j=>tracked(j)?{...j,status:ids.has(j.insertedId)?'inserted':'ready'}:j));
      return;
    }
    const pendingJobs=aiGenJobs.filter(j=>j.status==='generating');
    if(!pendingJobs.length)return;
    let workingSeq=sequence;
    let insertedAny=false;
    let lastInsertedId='';
    let lastNotice='';
    const updates=new Map<string,Partial<TimelineGenJob>>();
    for(const job of pendingJobs){
      if(job.framePair && takes && isShootingTarget(job.targetTrack)){
        // The project owns delivery across navigation/reload. This card
        // observes its receipt and must never perform a second insertion.
        const receipt=takes.store.jobs.find(j=>j.requestId===job.requestId);
        if(!receipt || !['ready','inserted','failed'].includes(receipt.status))continue;
        if(receipt.status==='ready' && (!receipt.outputAssetIds.length || (job.autoInsert && !receipt.held)))continue;
        const insertedId=receipt.insertedClipIds[0];
        const layer=sequence.overlays?.find(o=>o.id===insertedId);
        updates.set(job.requestId,{status:insertedId?'inserted':receipt.status==='failed'?'failed':'ready',
          targetTrack:layer?videoTrackKey(overlayTrackIndex(layer)):job.targetTrack,
          insertedId,assetId:receipt.outputAssetIds[0],error:receipt.errorMessage});
        continue;
      }
      const log=logs.find(l=>l.id===job.requestId);
      if(!log||log.status==='generating')continue;
      if(log.status==='failed'){updates.set(job.requestId,{status:'failed',error:log.error||'Generation failed'});continue;}
      const asset=assets.find(a=>a.generationLogId===job.requestId)??assets.find(a=>log.mediaUrl&&a.url===log.mediaUrl);
      if(!asset)continue;
      if(job.adjacent){
        updates.set(job.requestId,{status:'ready',assetId:asset.id,error:undefined});
        continue;
      }
      if(generateForGap&&job.autoInsert&&job.mode==='fill-gap'&&job.targetTrack==='V1'){
        if(studio?.pendingGapFills?.some(t=>t.requestId===job.requestId))continue;
        const inserted=sequence.clips.some(c=>c.assetId===asset.id);
        updates.set(job.requestId,{status:inserted?'inserted':'ready',assetId:asset.id,error:inserted?undefined:'Review the gap before placing this result.'});
        continue;
      }
      if(job.autoInsert){
        let nextSeq:typeof sequence,insertedId:string,placedTrack=job.targetTrack;
        if(job.mode==='start-end'){
          try{
            const res=placeFramePair(workingSeq,job,asset,sequenceId??'main');
            nextSeq=res.sequence;insertedId=res.insertedId;placedTrack=res.target;
          }catch(e){updates.set(job.requestId,{status:'ready',assetId:asset.id,error:e.message});continue;}
        }else if(job.mode==='fill-gap'&&job.targetTrack==='V1'&&job.gapStart!==undefined){
          const fit=job.gapEnd!==undefined?applyFitToGap({sequence:workingSeq,asset,gapStartSec:job.gapStart,gapEndSec:job.gapEnd,mode:'fit'}):null;
          if(fit?.ok&&fit.sequence&&fit.insertedClip){nextSeq=fit.sequence;insertedId=fit.insertedClip.id;}
          else{updates.set(job.requestId,{status:'ready',assetId:asset.id,error:fit?.reason||'Gap no longer available. Review the take.'});continue;}
        }else{
          const res=insertClipAtPlayhead(workingSeq,asset,job.anchorTime,job.targetTrack);
          nextSeq=res.sequence;insertedId=res.insertedId;
        }
        workingSeq=nextSeq;insertedAny=true;lastInsertedId=insertedId;
        lastNotice=job.mode==='fill-gap'?`Filled gap on ${job.targetTrack} at ${timelineTimecode(job.anchorTime,sequence.fps)}`:`Inserted generated clip on ${placedTrack} at ${timelineTimecode(job.anchorTime,sequence.fps)}`;
        updates.set(job.requestId,{status:'inserted',targetTrack:placedTrack,assetId:asset.id,insertedId,error:undefined});
      }else{
        updates.set(job.requestId,{status:'ready',assetId:asset.id,error:undefined});
      }
    }
    if(!updates.size)return;
    if(insertedAny){
      if(commit(workingSeq)){
        if(lastInsertedId)select(lastInsertedId);
        if(lastNotice)setEditNotice(lastNotice);
      }else{
        for(const [reqId,patch] of updates){
          if(patch.status==='inserted')updates.set(reqId,{status:'ready',assetId:patch.assetId,error:'Insertion blocked. Review the target track and locked clips.'});
        }
      }
    }
    setAiGenJobs(old=>old.map(j=>updates.has(j.requestId)?{...j,...updates.get(j.requestId)!}:j));
  },[aiGenJobs,logs,assets,sequence,sequenceId,studio?.pendingGapFills,generateForGap,takes?.store]);
  const undo=(redo=false)=>{
    if (editingVersion) {
      const prior=(redo?draftHistory.future:draftHistory.past).pop();
      if (!prior) return;
      (redo?draftHistory.past:draftHistory.future).push(opened.draft.plan);
      const draft={...opened.draft,plan:{...opened.draft.plan,tracks:prior.tracks,durationFrames:prior.durationFrames}};
      setOpened({...opened,draft});
      if (opened.persistent) void takes?.update(prev=>putVersion(prev,draft));
      return;
    }
    const from=redo?history.current.future:history.current.past;
    const to=redo?history.current.past:history.current.future;
    const next=from.pop();if(!next)return;
    latestSequenceRef.current=next;
    if (shooting && opened?.session) {
      try {
        const {plan,shot}=opened.session.guideDeliveryId?openDelivery(next,opened.session.guideDeliveryId,sequenceId):
          sessionShooting(next,opened.session.clipId,assets,takes?.store,opened.session.takeId);
        setOpened({...opened,session:shot,draft:{...opened.draft,plan,anchorFrame:shot.anchorFrame}});
      } catch (error) {
        setOpened(undefined);
        setEditNotice((error as Error).message);
      }
    }
    lastCommitMetaRef.current={at:0,structKey:""};
    to.push(structuredClone(sequence));recordedSequence.current=JSON.stringify(next);setHistoryVersion(v=>v+1);onChange(next);
  };
  const seek=(time:number, reveal=false, dragging=false)=>{
    if(!dragging&&cancelPlayheadDrag())setSnapGuideTime(null);
    if(direct||nativeProxy)setPlaying(false);
    const next=Math.max(0,Math.min(duration,Math.round(time*sequence.fps)/sequence.fps));
    if((native||nativeProxy)&&(!dragging||!scrubbing||next!==playhead))setNativeSeekRevision(revision=>revision+1);
    setGuidePlaying(false);
    setLibraryPreview(null);
    if(reveal&&timelineScroll.current){
      const element=timelineScroll.current,position=next*zoom;
      if(position<element.scrollLeft||position>element.scrollLeft+element.clientWidth-16){
        element.scrollLeft=Math.max(0,position-element.clientWidth/2);
        syncGrid(element);
      }
    }setPlayhead(next);setPreviewMode('timeline');
    if(player.current&&readyPreview)seekPreviewMedia(player.current,player.current.paused?parkedTime(next):next,dragging);
  };
  const startPreview=async()=>{
    const input=previewInput.current;
    const key=input.signature;
    if(exporting||(!input.sequence.clips.length&&!input.sequence.audio.length&&!(input.sequence.overlays?.length)&&!(input.sequence.titles?.length))||activePreview.current===key||(readyKey.current===key&&readyPreview))return;
    if(previewTimer.current!==null)clearTimeout(previewTimer.current);previewTimer.current=null;
    const token=++previewEpoch.current;const controller=new AbortController();request.current=controller;
    activePreview.current=key;setPreparing(true);setPreviewError('');
    const base=`/api/projects/${encodeURIComponent(input.projectId)}/sequence`;
    const current=()=>token===previewEpoch.current&&previewInput.current.projectId===input.projectId&&previewInput.current.signature===key;
    const json=async(url:string,init?:RequestInit)=>{const res=await fetch(url,init);const data=await res.json();if(!res.ok)throw Object.assign(new Error(data.error||'Preview failed'),{status:res.status,retryAfter:data.retryAfter});return data;};
    try{
      const capability=await fetch(base+'/preview-capabilities',{cache:'no-store',signal:controller.signal});
      const capabilities=await capability.json().catch(()=>null);
      if(!current())return;
      if(!capability.ok||capabilities?.previewProtocol!==sequencePreviewProtocol)throw new Error(previewRestartMessage);
      let job:any;
      let revisionRetries=0;
      for(let attempt=0;attempt<450&&current();attempt++){
        try{job=await json(base+'/preview',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:previewInput.current.revision,sequence:input.sequence,playhead})});break;}
        catch(e:any){
          if(e.status!==409||attempt===449||(!e.retryAfter&&++revisionRetries>=20))throw e;
          await new Promise(resolve=>setTimeout(resolve,e.retryAfter?2000:500));
        }
      }
      if(!current()){
        if(job?.status==='rendering'&&canceledRequests.current.has(controller)&&!(previewInput.current.projectId===input.projectId&&previewInput.current.signature===key&&activePreview.current===key))cancelJob(job.id,input.projectId);
        return;
      }
      while(current()){
        const contractError=previewContractError(job,input.sequence,timelineTotalDuration(input.sequence));
        if(contractError){if(job?.status==='rendering')cancelJob(job.id,input.projectId);throw new Error(contractError);}
        if(job?.status==='completed'){pendingJob.current='';readyKey.current=key;setPreviewJob({...job,signature:key});return;}
        if(job?.status!=='rendering')throw new Error(job?.error||'Preview did not complete');
        pendingJob.current=job.id;setPreviewJob({...job,signature:key});
        await new Promise(resolve=>setTimeout(resolve,300));
        if(!current())return;
        job=await json(base+'/export/'+job.id,{signal:controller.signal});
      }
    }catch(e:any){if(current()){setPreviewError(e.message);setPreviewJob(null);autoplay.current=false;setWaitingToPlay(false);}}
    finally{if(current()){pendingJob.current='';activePreview.current='';setPreparing(false);}}
  };
  // Wait for pictureSequence to switch back to the actual mix. Starting a
  // job in the failure callback could publish a neutral (unmuted) soundtrack.
  const fallbackPlayback=(reason:string)=>{
    resumeFallback.current=playing||autoplay.current;
    setPlaying(false);
    setNativeProxyFailure(nativeProxy?previewJob.id:'direct');
    setAudioFallback(reason+' Using rendered audio.');
  };
  useEffect(()=>{
    if(!nativeProxyFailure||!resumeFallback.current)return;
    resumeFallback.current=false;
    if(exporting||!editorActive||guideMonitor||libraryPreview||previewMode!=='timeline')return;
    autoplay.current=true;setWaitingToPlay(true);
    if(!readyPreview)void startPreview();
  },[nativeProxyFailure]);
  const placeAdjacent=(target:AdjacentTarget,asset:ProductionAsset,requestId?:string)=>{
    try{
      const result=insertAdjacentShot(sequence,assets,sequenceId??'main',target,asset,liveScales);
      if(!commit(result.sequence,true))return;
      stopSessionPlayback();select(result.insertedId);seek(result.offset,true);
      if(requestId)setAiGenJobs(old=>old.map(j=>j.requestId===requestId?{...j,status:'inserted',insertedId:result.insertedId,error:undefined}:j));
      setEditNotice(`Inserted ${target.side} on V1 · ${result.shift?'Picture and audio moved '+result.shift.toFixed(2)+'s':'Existing timing kept'}`);
    }catch(e){
      setEditNotice(e.message);
      if(requestId)setAiGenJobs(old=>old.map(j=>j.requestId===requestId?{...j,error:e.message}:j));
    }
  };
  const handleInsertAiGenJob=(requestId:string,targetOverride?:TimelineGenTarget)=>{
    const job=aiGenJobs.find(j=>j.requestId===requestId);
    const asset=job?.assetId?assets.find(a=>a.id===job.assetId):undefined;
    if(!job||!asset)return;
    if(job.adjacent){
      if(job.status==='ready')placeAdjacent(job.adjacent,asset,job.requestId);
      return;
    }
    const tgt=targetOverride??job.targetTrack;
    let nextSeq:typeof sequence,insertedId:string;
    if(job.mode==='start-end'){
      if(job.status!=='ready')return;
      try{
        const res=placeFramePair(sequence,{...job,autoInsert:false},asset,sequenceId??'main',tgt);
        nextSeq=res.sequence;insertedId=res.insertedId;
      }catch(e){
        setEditNotice(e.message);
        setAiGenJobs(old=>old.map(j=>j.requestId===requestId?{...j,error:e.message}:j));
        return;
      }
    }else if(job.mode==='fill-gap'&&tgt==='V1'&&job.gapStart!==undefined){
      const fit=job.gapEnd!==undefined?applyFitToGap({sequence,asset,gapStartSec:job.gapStart,gapEndSec:job.gapEnd,mode:'fit'}):null;
      if(fit?.ok&&fit.sequence&&fit.insertedClip){nextSeq=fit.sequence;insertedId=fit.insertedClip.id;}
      else{setEditNotice(fit?.reason||'The gap changed. Review this take in Library.');return;}
    }else{
      const res=insertClipAtPlayhead(sequence,asset,job.anchorTime,tgt);nextSeq=res.sequence;insertedId=res.insertedId;
    }
    if(commit(nextSeq)){
      if(job.framePair && takes){
        // A manual choice after Undo may differ from the automatic target.
        // Keep the project receipt pointed at the instance just committed.
        void takes.update(store=>{
          const current=store.jobs.find(j=>j.requestId===requestId);
          if(!current || !['ready','inserted'].includes(current.status))return store;
          return {...store,jobs:store.jobs.map(j=>j===current
            ? {...j,status:'inserted',insertedClipIds:[insertedId],held:undefined,errorMessage:undefined} : j)};
        });
      }
      select(insertedId);setSelectedGapId(null);
      setEditNotice(`Inserted generated clip on ${tgt} at ${timelineTimecode(job.anchorTime,sequence.fps)}`);
      setAiGenJobs(old=>old.map(j=>j.requestId===requestId?{...j,status:'inserted',insertedId,targetTrack:tgt,error:undefined}:j));
    }
  };
  const handleSubmitAiGenJob=async(job:TimelineGenJob,genPrompt:string,params:Record<string,any>)=>{
    if(!onGenerate)return;
    if(job.adjacent)job={...job,autoInsert:false,targetTrack:'V1'};
    if(job.framePair)job={...job,framePair:{...job.framePair,sequenceId:sequenceId??'main'}};
    setAiGenJobs(old=>[job,...old]);
    try{
      if(job.framePair && takes && isShootingTarget(job.targetTrack)){
        const submitted=createFramePairTake(job,projectId);
        await takes.update(old=>({...old,snapshots:[submitted.snapshot,...old.snapshots],jobs:[submitted.job,...old.jobs]}),true);
      }
      if(generateForGap&&job.autoInsert&&job.mode==='fill-gap'&&job.targetTrack==='V1'){
        await generateForGap(gapTarget(sequence,sequenceId??'main',job.requestId,job.gapStart,job.gapEnd),genPrompt,params);
      }else await onGenerate(genPrompt,undefined,undefined,params);
    }
    catch(e:any){
      if(job.framePair&&takes)void takes.update(s=>failSubmission(s,job.requestId,e.message||'Generation failed'));
      setAiGenJobs(old=>old.map(j=>j.requestId===job.requestId?{...j,status:'failed',error:e?.message||'Generation failed'}:j));
    }
  };
  const updateSequenceSceneRules=(nextRules:NonNullable<NonNullable<ShootingPlan['directorState']>['sceneRules']>)=>{
    savePlan({...plan,directorState:{...(plan.directorState||{}),sceneRules:nextRules}});
  };
  const refs=useShootingTracks({enabled:shooting,trackHeight:trackHeight.referenceHeight,programOnly:shootingCanvasMode==='program',plan,assets,sheets,zoom,time:playhead,running:guidePlaying,
    timelineDuration:duration,
    clock:mac&&nativeGuideEnabled&&editorActive&&!libraryPreview?{ratio:sequence.ratio,
      tick:(time:number)=>{
        const t=Math.min(duration,Math.floor(time*sequence.fps+1e-6)/sequence.fps);
        setPlayhead(t);
        const el=timelineScroll.current;
        if(el&&t*zoom>el.scrollLeft+el.clientWidth)el.scrollLeft=t*zoom-el.clientWidth/4;
      },end:()=>setGuidePlaying(false)}:undefined,seek:t=>seek(t,true),
    context:JSON.stringify([projectId,sequenceId,opened?.draft.id]),fixedShot:!!opened,
    marked:inPoint!==null&&outPoint!==null&&outPoint>inPoint?{start:Math.round(inPoint*plan.fps),end:Math.round(outPoint*plan.fps)}:undefined,
    shortcutsActive:shortcutsActive&&!navigationOpen&&!libraryPreview,
    save:savePlan,snap:snapEnabled,targets:snapTargetsFor,
    attach:id=>{const item=sharedAssets.find(a=>a.id===id);return item?attachSharedAsset(item):Promise.resolve(null);},
    director:{
      liveScales,
      capturedReference,
      prompts:[...promptShelf],
      savePrompt:studio&&onChangeStudio?text=>{
        if(promptShelf.size>=1000){setEditNotice('Project prompt library is full.');return;}
        if(text.trim()&&!promptShelf.has(text.trim()))onChangeStudio({...studio,promptAssets:[...(studio.promptAssets??[]),newPrompt(text.trim())]},playhead);
      }:undefined,
      projectId,
      sequenceId:sequenceId||projectId,
      sequence,
      logs,
      onGenerate,
      selectedGap,
      v1GapsCount:v1Gaps.length,
      onClearGap:()=>setSelectedGapId(null),
      onContinuity:()=>showSession('continuity'),
      aiGenJobs,
      onSubmitGapJob:handleSubmitAiGenJob,
      onInsertGapJob:handleInsertAiGenJob,
      onDismissGapJob:id=>setAiGenJobs(old=>old.filter(j=>j.requestId!==id)),
    }});
  const revealTake=(id:string)=>{
    switchMode(false);
    setSelectedIds([id]);
    seek(editSpan(sequence,id).lo/sequence.fps,true);
    requestAnimationFrame(()=>timelineCanvas.current?.querySelector('[data-clip-id="'+CSS.escape(id)+'"]')
      ?.scrollIntoView({block:'nearest',inline:'nearest'}));
  };
  const firstShooting=useRef(true);
  const switchMode=(next:boolean)=>{
    setSessionPanel(undefined);
    if(next===shooting)return;
    player.current?.pause();sourcePlayer.current?.pause();setPlaying(false);setGuidePlaying(false);
    setLibraryPreview(null);setPreviewMode('timeline');setCanvasEditMode(false);
    if(next&&firstShooting.current&&!outputDuration&&zoom===600)setZoom(20);
    firstShooting.current=false;
    if(!next)setOpened(undefined);
    setMonitorFocus(false);setDirectorOpen(true);
    setShooting(next);
  };
  // The editor stays mounted between workspace visits. A new navigation
  // command must use the same transition as the Editing and Shooting buttons.
  useEffect(()=>{
    if(requestedMode)switchMode(requestedMode==='shooting');
  },[requestedMode]);
  useEffect(()=>{
    if(!guidePlaying||refs.nativeGuides)return;
    const requested=performance.now(),from=playhead;
    const master=editorRoot.current?.querySelector<HTMLVideoElement>('video[data-guide-start][data-guide-audio]') ??
      editorRoot.current?.querySelector<HTMLVideoElement>('video[data-guide-start]');
    const origin=Number(master?.dataset.guideStart);
    let raf=0,timer=0,last=from,progress=requested,following=!!master;
    // WebKit suspends animation frames in an obscured desktop window even
    // when its media is still playing. Keep the guide clock moving so a
    // short clip can hand off to the next one before the window returns.
    const schedule=()=>{
      if(document.hidden)timer=window.setTimeout(()=>tick(performance.now()),1000/Math.min(sequence.fps,15));
      else raf=requestAnimationFrame(tick);
    };
    const unschedule=()=>{cancelAnimationFrame(raf);window.clearTimeout(timer);};
    const visibility=()=>{unschedule();schedule();};
    const tick=(now:number)=>{
      let next=last+(now-progress)/1000;
      if(following&&master){
        const position=from+master.currentTime-origin;
        if(!master.isConnected||master.error||master.ended||now-progress>1500)following=false;
        else if(master.seeking||master.readyState<2||position<=last||position>next+0.25){
          schedule();
          return;
        }else next=position;
      }
      if(!following&&now-progress>1500&&!document.hidden)next=last;
      last=next;
      progress=now;
      const t=Math.min(duration,from+Math.floor(Math.max(0,next-from)*sequence.fps)/sequence.fps);
      setPlayhead(t);
      const el=timelineScroll.current;
      if(el&&t*zoom>el.scrollLeft+el.clientWidth)el.scrollLeft=t*zoom-el.clientWidth/4;
      if(t>=duration)setGuidePlaying(false);
      else schedule();
    };
    document.addEventListener('visibilitychange',visibility);
    schedule();
    return ()=>{unschedule();document.removeEventListener('visibilitychange',visibility);};
  },[guidePlaying,refs.nativeGuides,duration,sequence.fps,zoom]);
  useEffect(()=>{if(!editorActive||libraryPreview)setGuidePlaying(false);},[editorActive,libraryPreview]);
  const playTimeline=async()=>{
    finishPlayheadDrag();
    if(guideMonitor){
      setLibraryPreview(null);
      if(playhead>=duration){setPlayhead(0);if(timelineScroll.current)timelineScroll.current.scrollLeft=0;}
      setGuidePlaying(v=>!v);return;
    }
    if(!hasPlayback||(exporting&&!direct&&!readyPreview))return;
    if(trial&&!playing&&!autoplay.current&&(playhead<trial.start||playhead>=trial.end)){
      setPlayhead(trial.start);setNativeSeekRevision(n=>n+1);
      if(player.current)player.current.currentTime=trial.start;
    }
    if(review&&loopWindow&&!playing&&!autoplay.current){
      setPlayhead(loopWindow.start);setNativeSeekRevision(n=>n+1);
    }
    setCanvasEditMode(false);setLibraryPreview(null);setPreviewMode('timeline');setPreviewError('');
    if(direct||nativeProxy){if(!review&&!trial&&playhead>=(nativeProxy?proxyDuration:duration))setPlayhead(0);setPlaying(v=>!v);return;}
    if(readyPreview&&player.current){
      if(!player.current.paused){player.current.pause();return;}
      if(player.current.ended)player.current.currentTime=0;
      try{await player.current.play();}catch(e:any){setPreviewError(e.message);}return;
    }
    if(autoplay.current){autoplay.current=false;setWaitingToPlay(false);return;}
    autoplay.current=true;setWaitingToPlay(true);
    if(!readyPreview)void startPreview();
  };
  const compareSound: SessionProps['compareSound'] = choice => {
    let next = sequence;
    if (choice?.command) {
      const preview = planSession(sequence, assets, choice.command, takes?.store);
      next = applySession(sequence, preview);
      // Audition a new guide, but keep the saved guide out of final output.
      const added = next.audio.at(-1);
      if (added?.cue?.guide && next.audio.length > sequence.audio.length) added.cue.guide = false;
    }
    stopSessionPlayback();
    autoplay.current=false;
    setWaitingToPlay(false);
    if (!choice) {
      setSoundTrial(undefined);
      return;
    }
    const start=seconds(choice.range.from);
    seek(start,true);
    setSoundTrial({key:choice.key,base:signature,sequence:next,start,end:seconds(choice.range.to)});
  };
  useEffect(()=>{
    if (soundPreview) void playTimeline();
    else if (soundTrial) compareSound();
  },[soundPreview]);
  // A/B uses the current timeline clock. A proxy that must be rebuilt resumes only
  // when the matching recipe is ready, without advancing through the loading time.
  useEffect(()=>{
    if(!trial||!resumeTrial.current)return;
    resumeTrial.current=false;
    if(direct||nativeProxy){setPlaying(true);setNativeSeekRevision(n=>n+1);return;}
    if(readyPreview&&player.current){
      if(player.current.paused)void player.current.play().catch(()=>setPlaying(false));
      return;
    }
    setWaitingToPlay(true);autoplay.current=true;void startPreview();
  },[trial,previewSignature]);
  const rejectPlayback=(media:HTMLVideoElement,message:string)=>{
    media.pause();readyKey.current='';setPreviewJob(null);autoplay.current=false;setWaitingToPlay(false);setPlaying(false);setPreviewError(message);
  };
  const toggleBackground=(next:boolean)=>{
    setBackgroundPreview(next);try{localStorage.setItem('mediakie-background-preview',next?'1':'0');}catch{}
    if(!next&&!autoplay.current&&activePreview.current){cancelPreview();setPreviewJob(null);}
  };

  const selectedHasLinked = [...sequence.clips, ...(sequence.overlays || []), ...sequence.audio, ...(sequence.titles || [])]
    .some(item => activeSelectedSet.has(item.id) && Boolean(item.groupId));

  const clearSelection=()=>{
    if(review)closeReview();
    if(trial)endTrial();
    setSelectedIds([]);setSelectedGapId(null);setSelectedAdjId(null);setContextMenu(null);setCanvasEditMode(false);
    setPreviewMode('timeline');
  };
  const select=(id:string,event?:{metaKey?:boolean;ctrlKey?:boolean;shiftKey?:boolean;altKey?:boolean})=>{
    if(event&&suppressGroupClick.current)return;
    if(review&&review.id!==id)closeReview();
    if(trial&&trial.id!==id)endTrial();
    if(event?.shiftKey||event?.metaKey||event?.ctrlKey){
      try{window.getSelection()?.removeAllRanges();}catch{}
    }
    setContextMenu(null);setLibraryPreview(null);setPreviewMode('timeline');setSelectedGapId(null);setSelectedAdjId(null);
    if(!shooting){
      if(rightPanelMode==='ai-gen'||sessionPanel||editingStack){
        setInspectorOpen(true);setInspectorTab('edit');setSessionPanel(undefined);setExpanded(false);
      }
      setRightPanelMode('inspector');
    }
    const toggle=event?.metaKey||event?.ctrlKey;
    let ids=event?.altKey?[id]:expandLinkedSelection(sequence,[id]);
    if(toggle){
      const toggled=new Set(ids);
      const remaining=validSelectedIds.filter(key=>!toggled.has(key));
      ids=activeSelectedSet.has(id)?remaining:[...ids,...remaining];
    }else if(event?.shiftKey&&primaryId){
      // Range endpoints are clip positions on a single lane. Overlapping
      // layers and clips touching the ends of the range stay untouched.
      const lanes=new Map<string,{id:string;offset:number}[]>();
      const add=(lane:string,item:{id:string;offset:number})=>{
        if(!lanes.has(lane))lanes.set(lane,[]);
        lanes.get(lane)!.push(item);
      };
      for(const {clip,offset} of sequenceLayout(sequence.clips,sequence.fps))add('main',{id:clip.id,offset});
      for(const ov of sequence.overlays??[])add('v'+overlayTrackIndex(ov),ov);
      for(const au of sequence.audio)add('a'+audioTrackIndex(au),au);
      for(const t of sequence.titles??[])add('title',t);
      const lane=[...lanes.values()].find(items=>items.some(c=>c.id===primaryId)&&items.some(c=>c.id===id));
      if(lane){
        const order=lane.sort((a,b)=>a.offset-b.offset).map(c=>c.id);
        const a=order.indexOf(primaryId),b=order.indexOf(id);
        ids=expandLinkedSelection(sequence,[id,...order.slice(Math.min(a,b),Math.max(a,b)+1)]);
      }else ids=[...new Set([...ids,...validSelectedIds])];
    }
    if(!ids.length)clearSelection();else setSelectedIds(ids);
  };
  const selectTrackClips=(trackKey:string)=>{
    if(sequence.trackStates?.[trackKey]?.locked){setEditNotice(ui('Unlock this track first.'));return;}
    try{window.getSelection()?.removeAllRanges();}catch{}
    let ids:string[]=[];
    if(trackKey==='V1'){
      ids=sequence.clips.filter(c=>!c.locked).map(c=>c.id);
    }else if(trackKey.startsWith('A')){
      ids=sequence.audio.filter(c=>!c.locked&&`A${audioTrackIndex(c)+1}`===trackKey).map(c=>c.id);
    }else{
      ids=(sequence.overlays||[]).filter(c=>!c.locked&&videoTrackKey(overlayTrackIndex(c))===trackKey).map(c=>c.id);
    }
    if(!ids.length){
      setEditNotice(`No unlocked clips on ${trackKey}.`);
      return;
    }
    setContextMenu(null);setLibraryPreview(null);setPreviewMode('timeline');setSelectedGapId(null);
    setSelectedIds(ids);
    setInspectorOpen(true);
    setRightPanelMode('inspector');
    setEditNotice(`Selected ${ids.length} clip${ids.length>1?'s':''} on ${trackKey} — Inspector changes apply to all selected.`);
  };
  // Capture Option-drags before the regular move/trim handlers can move the source.
  const copyStart=useRef<{clip:SequenceClip;audio:boolean;x:number;y:number;offset:number;span:number;pointer:number;scroll:number}|null>(null);
  const [copyGhost,setCopyGhost]=useState<{offset:number;top:number;height:number;span:number;audio:boolean}|null>(null);
  const beginCopy=(e:React.PointerEvent<HTMLDivElement>)=>{
    if(shooting||!e.altKey||e.button!==0)return;
    const id=(e.target as Element).closest<HTMLElement>('button[data-clip-id]')?.dataset.clipId;
    if(!id)return;
    const audio=sequence.audio.find(c=>c.id===id);
    const overlay=sequence.overlays?.find(c=>c.id===id);
    const main=sequenceLayout(sequence.clips,sequence.fps).find(c=>c.clip.id===id);
    const clip=audio??overlay??main?.clip;
    if(!clip||clip.locked)return;
    e.stopPropagation();e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    copyStart.current={clip,audio:!!audio,x:e.clientX,y:e.clientY,offset:main?.offset??clip.offset??0,
      span:audio?audio.end-audio.start:clipDuration(clip,sequence.fps),pointer:e.pointerId,scroll:e.currentTarget.parentElement?.scrollLeft??0};
  };
  const cancelCopy=()=>{
    if(!copyStart.current)return;
    copyStart.current=null;setCopyGhost(null);setSnapGuideTime(null);
  };
  const updateCopy=(e:React.PointerEvent<HTMLDivElement>,finish=false)=>{
    const d=copyStart.current;
    if(!d||d.pointer!==e.pointerId)return;
    e.stopPropagation();
    const canvas:HTMLDivElement=e.currentTarget,rect=canvas.getBoundingClientRect();
    const dx=e.clientX-d.x+(canvas.parentElement?.scrollLeft??0)-d.scroll;
    const row=Array.from(canvas.querySelectorAll<HTMLElement>('[data-copy-lane]')).find(el=>{
      const r=el.getBoundingClientRect();
      return e.clientY>=r.top&&e.clientY<r.bottom&&e.clientX>=r.left&&e.clientX<r.right;
    });
    const lane=row?.dataset.copyLane;
    if(Math.hypot(dx,e.clientY-d.y)<4){
      if(finish){cancelCopy();select(d.clip.id,{altKey:true});}
      else {setCopyGhost(null);setSnapGuideTime(null);}
      return;
    }
    if(!row||!lane||lane.startsWith('a')!==d.audio){
      if(finish)cancelCopy();
      else {setCopyGhost(null);setSnapGuideTime(null);}
      return;
    }
    const snap=findSnapTime(d.offset+dx/zoom,snapTargetsFor(undefined,true),zoom,sequence.fps,snapEnabled,d.span);
    const offset=Math.min(3600,Math.max(0,snap.time));
    if(!finish){
      const r=row.getBoundingClientRect();
      setSnapGuideTime(snap.snappedTo);
      setCopyGhost({offset,span:d.span,top:r.top-rect.top+8,height:r.height-16,audio:d.audio});
      return;
    }
    cancelCopy();
    const clone={...structuredClone(d.clip),id:createLocalId(),offset,groupId:undefined,transitionIn:undefined};
    const track=Number(lane.slice(1));
    const targetKey=d.audio?`A${track+1}`:lane==='main'?'V1':videoTrackKey(track);
    if(sequence.trackStates?.[targetKey]?.locked){setEditNotice('Unlock the destination track first.');return;}
    let next:Sequence;
    if(d.audio){
      next={...sequence,audio:[...sequence.audio,{...clone,track,muted:!!clone.muted}]};
    }else if(lane!=='main'){
      next={...sequence,overlays:[...(sequence.overlays??[]),{...clone,track}]};
    }else{
      // V1 is a single storyline. Insert into gaps or ripple the material after the cut.
      const layout=sequenceLayout(sequence.clips,sequence.fps);
      const inside=layout.findIndex(c=>offset>c.offset+1e-6&&offset<c.offset+c.duration-1e-6);
      const clips=inside<0?[...sequence.clips]:splitSequence(sequence.clips,offset,sequence.fps);
      if(clips===sequence.clips){setEditNotice('Cannot insert inside a locked clip.');return;}
      const at=inside>=0?inside+1:layout.findIndex(c=>c.offset>=offset-1e-6);
      const {track:oldTrack,...primary}=clone as SequenceOverlay;
      clips.splice(at<0?clips.length:at,0,primary);
      next={...sequence,clips};
    }
    if(next.audio.length>100||next.clips.length>500||(next.overlays?.length??0)>200){
      setEditNotice('This copy would exceed the sequence clip limit.');return;
    }
    if(commit(next))select(clone.id);
  };
  const selectTitle=select;
  const selectForwardFromPlayhead = () => {
    const ids = selectClipsFromTime(sequence, playhead);
    if (!ids.length) { setEditNotice('No clips at or after the playhead.'); return; }
    setSelectedIds(ids);
    setEditNotice(`Selected ${ids.length} clip${ids.length > 1 ? 's' : ''} from ${timelineTimecode(playhead, sequence.fps)} forward — drag any selected clip to move all together.`);
  };
  const linkSelected = () => {
    if (activeSelectedSet.size < 2) return;
    const next = linkClips(sequence, activeSelectedSet);
    if (commit(next)) {
      setSelectedIds(expandLinkedSelection(next, activeSelectedSet));
      setEditNotice(`Linked ${activeSelectedSet.size} clips together — they will now move in sync.`);
    }
    setContextMenu(null);
  };
  const unlinkSelected = () => {
    if (!selectedHasLinked) return;
    const next = unlinkClips(sequence, activeSelectedSet);
    if (commit(next)) {
      setEditNotice('Unlinked selected clips.');
    }
    setContextMenu(null);
  };
  const tryStartMultiDrag = (clipId: string, origOffset: number, span: number, clientX: number): boolean => {
    const dragIds = activeSelectedSet.has(clipId) && activeSelectedSet.size > 1
      ? new Set(expandLinkedSelection(sequence, activeSelectedSet))
      : new Set(expandLinkedSelection(sequence, [clipId]));
    if (dragIds.size <= 1) return false;
    const anyLocked = [...sequence.clips, ...(sequence.overlays || []), ...sequence.audio, ...(sequence.titles || [])]
      .some(item => dragIds.has(item.id) && item.locked);
    if (anyLocked) {
      setEditNotice('Unlock locked clips in this selection before moving them.');
      return true;
    }
    multiDragStart.current = {
      anchorId: clipId,
      anchorOrigOffset: origOffset,
      anchorSpan: span,
      clientX,
      ids: dragIds,
      minDelta: computeMultiMoveMinDelta(sequence, dragIds),
      moved: false,
    };
    return true;
  };
  const updateMultiDrag = (clientX: number, fineDrag = false): boolean => {
    const d = multiDragStart.current;
    if (!d) return false;
    const dx = clientX - d.clientX;
    if (!d.moved && Math.abs(dx) < 4) return true;
    d.moved = true;
    const rawTarget = d.anchorOrigOffset + dx / zoom;
    const snapped = findSnapTime(rawTarget, snapTargetsFor(d.ids, true), zoom, sequence.fps, snapEnabled && !fineDrag, d.anchorSpan);
    let delta = Math.max(d.minDelta, Math.round(((fineDrag ? rawTarget : snapped.time) - d.anchorOrigOffset) * sequence.fps) / sequence.fps);
    // Default: snap dragged gap width from previous clip to whole seconds (1s, 2s, 3s, 5s...) for clean AI generation.
    // Hold ⌘ Command or ⌥ Option while dragging for fine frame-by-frame positioning.
    if (!fineDrag) {
      const gapFromPrev = delta - d.minDelta;
      if (gapFromPrev > 0.15) {
        delta = d.minDelta + Math.max(1, Math.round(gapFromPrev));
      } else if (gapFromPrev >= 0) {
        delta = d.minDelta;
      }
    }
    setSnapGuideTime(!fineDrag && delta > d.minDelta + 1e-6 ? snapped.snappedTo : null);
    setMultiDrag({ ids: d.ids, delta });
    return true;
  };
  const suppressGroupClick=useRef(false);
  const finishMultiDrag = (): boolean => {
    const d = multiDragStart.current;
    if (!d) return false;
    if(d.moved){suppressGroupClick.current=true;setTimeout(()=>{suppressGroupClick.current=false;},0);}
    const finalDrag = multiDrag;
    multiDragStart.current = null;
    setMultiDrag(null);
    setSnapGuideTime(null);
    if (d.moved && finalDrag && Math.abs(finalDrag.delta) >= 0.5 / sequence.fps) {
      const next = moveSelectedClips(sequence, d.ids, finalDrag.delta);
      if (next !== sequence) commit(next);
      return true;
    }
    return d.moved;
  };
  const addTitleAt = (time = playhead) => {
    const start = Math.max(0, Math.round(time * sequence.fps) / sequence.fps);
    const title: SequenceTitle = {
      id: createLocalId(),
      text: `Title ${(sequence.titles?.length ?? 0) + 1}`,
      offset: start,
      duration: 3,
      style: 'lyric-pill',
      fontSize: 36,
      color: '#ffffff',
      bgColor: '#000000',
      bgOpacity: 0.65,
      x: 0,
      y: 0,
      fadeIn: 0.2,
      fadeOut: 0.2,
    };
    if (commit({ ...sequence, titles: [...(sequence.titles || []), title] })) {
      selectTitle(title.id);
    }
  };
  const patchTitle = (id: string, changes: Partial<SequenceTitle>) => {
    commit({
      ...sequence,
      titles: (sequence.titles || []).map((t) => (t.id === id ? { ...t, ...changes } : t)),
    });
  };
  const removeTitle = (id: string) => {
    commit({ ...sequence, titles: (sequence.titles || []).filter((t) => t.id !== id) });
    if (selectedTitleId === id) clearSelection();
  };
  const downloadSrt = () => {
    const srt = exportTitlesToSrt(sequence.titles);
    if (!srt) return;
    const blob = new Blob([srt], { type: 'application/x-subrip;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `subtitles-${projectId}.srt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setEditNotice('Exported subtitles (.SRT).');
  };

  const patch = (clip:SequenceClip,changes:Partial<SequenceClip>&{opacity?:number;offset?:number;track?:number;eqPreset?:AudioEqPreset}) => {
    if(!('locked' in changes)&&editSpan(sequence,clip.id).locked){setEditNotice('Unlock the clip and track first.');return false;}
    const singleOnly = 'visualKeys' in changes || 'volumeKeys' in changes || 'panKeys' in changes || 'start' in changes || 'end' in changes || 'offset' in changes || 'track' in changes || 'keyframes' in changes || 'upscale' in changes;
    const isBatch = !singleOnly && activeSelectedSet.size > 1 && activeSelectedSet.has(clip.id);
    const targetIds = isBatch ? activeSelectedSet : new Set([clip.id]);
    const visualKeys = new Set(['visualKeys','keyframes',...extraLanes,'color','scale','x','y','flipX','flipY','opacity','motion','transitionIn','matchPrevious']);
    const audioOnlyKeys = new Set(['eqPreset']);
    const visualChanges: Record<string, any> = {};
    const audioChanges: Record<string, any> = {};
    for (const [k, v] of Object.entries(changes)) {
      if (!audioOnlyKeys.has(k)) visualChanges[k] = v;
      if (!visualKeys.has(k)) audioChanges[k] = v;
    }
    const hasVisualPatch = Object.keys(visualChanges).length > 0;
    const hasAudioPatch = Object.keys(audioChanges).length > 0;
    const shouldApply = (item: SequenceClip) => targetIds.has(item.id) && (!isBatch || 'locked' in changes || !editSpan(sequence,item.id).locked);
    const changed=commit({
      ...sequence,
      clips:hasVisualPatch?sequence.clips.map(item=>shouldApply(item)?{...item,...visualChanges}:item):sequence.clips,
      overlays:hasVisualPatch?(sequence.overlays||[]).map(item=>shouldApply(item)?{...item,...visualChanges}:item):(sequence.overlays||[]),
      audio:hasAudioPatch?sequence.audio.map(item=>shouldApply(item)?{...item,...audioChanges}:item):sequence.audio,
    },false,JSON.stringify([[...targetIds],Object.keys(changes)]));
    if(changed&&('speed' in changes||'pitchSemitones' in changes||'volume' in changes||'flipX' in changes||'flipY' in changes||'scale' in changes||'x' in changes||'y' in changes||'fadeIn' in changes||'fadeOut' in changes||'muted' in changes||'transitionIn' in changes||'opacity' in changes||'color' in changes||'motion' in changes||'keyframes' in changes||'eqPreset' in changes)){
      setLibraryPreview(null);setPreviewMode('timeline');
    }
    return changed;
  };
  const clipTimingAtPlayhead=(clip:SequenceClip)=>{
    const at=(offset:number,duration:number)=>Math.max(0,Math.min(Math.max(0,duration-1/sequence.fps),monitorTime-offset));
    const ov=[...(sequence.overlays||[]),...sequence.audio].find(o=>o.id===clip.id);
    if(ov){
      const dur=clipDuration(ov,sequence.fps);
      return {offset:ov.offset,duration:dur,relTime:at(ov.offset,dur)};
    }
    const item=sequenceLayout(sequence.clips,sequence.fps).find(l=>l.clip.id===clip.id);
    const dur=item?.duration??clipDuration(clip,sequence.fps);
    const offset=item?.offset??0;
    return {offset,duration:dur,relTime:at(offset,dur)};
  };
  const showTransformFrame=(clip:SequenceClip)=>{
    const {offset,relTime}=clipTimingAtPlayhead(clip);
    player.current?.pause();setPlaying(false);
    const time=offset+relTime;
    if(Math.abs(time-monitorTime)>1e-6)seek(time,true);
    setCanvasEditMode(true);
  };
  const selectionTiming=selected?clipTimingAtPlayhead(selected):undefined;
  const keyTime=(c:SequenceClip)=>{
    const timing=c===selected?selectionTiming:clipTimingAtPlayhead(c);
    return Math.round(timing.relTime*sequence.fps)/sequence.fps;
  };
  const setLane=(c:SequenceClip,lane:Lane,action:number|'toggle'|'clear')=>{
    setFocusedLane(lane);
    const updates=editLane(c,lane,keyTime(c),sequence.fps,action);
    if([updates.keyframes,updates.volumeKeys,updates.panKeys,...Object.values(updates.visualKeys??{})].some(keys=>keys&&keys.length>100)){
      setEditNotice('Keyframe limit reached. Remove a key first.');return false;
    }
    if(axes.includes(lane as Axis)&&!c.keyframes?.length&&c.motion&&c.motion!=='none'){
      setEditNotice('Set Camera motion to None before adding custom transform keys.');
      return false;
    }
    return patch(c,updates);
  };
  const changeAudio=(c:SequenceClip,lane:'volume'|'audioPan',value:number)=>
    points(c,lane).length?setLane(c,lane,value):patch(c,{[lane]:value});
  const diamond=(c:SequenceClip,lane:Lane)=>{
    const keys=points(c,lane),t=keyTime(c),epsilon=.5/sequence.fps;
    const name=laneNames[lane];
    const timing=selectionTiming;
    const here=keys.some(k=>Math.abs(k.time-t)<=epsilon);
    const previous=keys.filter(k=>k.time<t-epsilon).at(-1);
    const next=keys.find(k=>k.time>t+epsilon&&k.time<timing.duration-1e-6);
    const jump=(time:number)=>{player.current?.pause();setPlaying(false);seek(timing.offset+time,true);};
    const locked=selectedAudio?c.locked||sequence.trackStates?.[audioTrackKey(selectedAudio)]?.locked:stackLocked;
    const style='inline-flex h-7 min-w-6 items-center justify-center rounded hover:bg-white/10 disabled:opacity-30';
    return <span className="inline-flex items-center text-sm">
      {!!keys.length&&<button type="button" className={style} aria-label={ui('Previous') + ' '+name+' ' + ui('keyframe')} disabled={!previous} onClick={()=>jump(previous!.time)}>‹</button>}
      <button type="button" aria-label={ui('Toggle') + ' '+name+' ' + ui('keyframe')} aria-pressed={here}
        onContextMenu={e=>{e.preventDefault();e.stopPropagation();if(!locked)openKeys({id:c.id,lane,time:t});}}
        title={ui('Right-click for curves ·') + ' '+(here?ui('Remove') + ' ':ui('Add') + ' ')+name+' ' + ui('keyframe ·') + ' '+keys.length+' ' + ui('keys')}
        className={style+' '+(keys.length?'text-yellow-400':'text-neutral-400')} disabled={locked}
        onClick={()=>{jump(t);setLane(c,lane,'toggle');}}>{here?'◆':'◇'}</button>
      {!!keys.length&&<button type="button" className={style} aria-label={ui('Next') + ' '+name+' ' + ui('keyframe')} disabled={!next} onClick={()=>jump(next!.time)}>›</button>}
    </span>;
  };
  const commitClipTransform=(clip:SequenceClip,next:{scale:number;x:number;y:number},field?:Axis)=>{
    showTransformFrame(clip);
    const scale=Math.max(clipScaleRange.min,Math.min(clipScaleRange.max,Math.round(next.scale*100)/100));
    const x=Math.max(clipPanRange.min,Math.min(clipPanRange.max,Math.round(next.x*10)/10));
    const y=Math.max(clipPanRange.min,Math.min(clipPanRange.max,Math.round(next.y*10)/10));
    if(clip.keyframes?.length){
      const t=keyTime(clip),values={scale,x,y};
      const updates:Partial<SequenceClip>={};
      for(const axis of field?[field]:axes){
        const c={...clip,...updates};
        if(!field&&Math.abs(valueAt(c,axis,t)-next[axis])<1e-6)continue;
        if(points(c,axis).length)Object.assign(updates,editLane(c,axis,t,sequence.fps,values[axis]));
        else{
          updates[axis]=values[axis];
          updates.keyframes=c.keyframes.map(k=>({...k,[axis]:values[axis]}));
        }
      }
      if(updates.keyframes?.length>100){setEditNotice('Keyframe limit reached. Remove a key first.');return;}
      patch(clip,updates);
    }else{
      patch(clip,{scale,x,y});
    }
  };
  const toggleKeyframeAtPlayhead=(clip:SequenceClip)=>{
    if(!clip.keyframes?.length&&clip.motion&&clip.motion!=='none'){
      setEditNotice('Set Camera motion to None before adding custom transform keys.');
      return;
    }
    const time=keyTime(clip);
    const existing=clip.keyframes?.find(k=>Math.abs(k.time-time)<=.5/sequence.fps);
    const changes:Partial<SequenceClip>={};
    for(const lane of existing?.channels??axes){
      Object.assign(changes,editLane({...clip,...changes},lane,time,sequence.fps,'toggle'));
    }
    if(changes.keyframes?.length>100){setEditNotice('Keyframe limit reached. Remove a key first.');return;}
    patch(clip,changes);
  };
  const resetClipTransform=(clip:SequenceClip,clearAll=false)=>{
    if(clearAll){
      patch(clip,{...clipTransformAt(clip,keyTime(clip),clipDuration(clip,sequence.fps)),keyframes:undefined});
    }else if(!clip.keyframes?.length){
      patch(clip,{scale:1,x:0,y:0,keyframes:undefined});
    }else{
      const {relTime}=clipTimingAtPlayhead(clip);
      patch(clip,{keyframes:upsertTransformKeyframe(clip.keyframes,{time:relTime,scale:1,x:0,y:0},sequence.fps)});
    }
  };
  const applyColorPatch = (clip: SequenceClip, changes: Partial<ClipColor>) => {
    const isBatch = activeSelectedSet.size > 1 && activeSelectedSet.has(clip.id);
    const mergeFor = (item: SequenceClip): ClipColor | undefined => {
      const merged: ClipColor = { ...(item.color || {}), ...changes };
      if (!('preset' in changes) && merged.preset) merged.preset = undefined;
      return hasClipColor(merged) ? merged : undefined;
    };
    if (!isBatch) {
      patch(clip, { color: mergeFor(clip) });
      return;
    }
    const changed = commit({
      ...sequence,
      clips: sequence.clips.map((item) => (activeSelectedSet.has(item.id) && !item.locked ? { ...item, color: mergeFor(item) } : item)),
      overlays: (sequence.overlays || []).map((item) => (activeSelectedSet.has(item.id) && !item.locked ? { ...item, color: mergeFor(item) } : item)),
    });
    if (changed) {
      setLibraryPreview(null);
      setPreviewMode('timeline');
    }
  };
  const applyColorToAllV1 = (sourceColor?: ClipColor) => {
    const nextColor = sourceColor && hasClipColor(sourceColor) ? structuredClone(sourceColor) : undefined;
    const nextClips = sequence.clips.map((c) => (c.locked ? c : { ...c, color: nextColor }));
    if (commit({ ...sequence, clips: nextClips })) {
      setEditNotice(nextColor ? 'Applied color grade to all unlocked V1 clips.' : 'Cleared color grade on all unlocked V1 clips.');
    }
  };
  const toggleSound=()=>{
    setPreviewMode('timeline');setLibraryPreview(null);setCanvasEditMode(false);
    setSessionPanel(undefined);setRightPanelMode('inspector');setExpanded(false);setInspectorOpen(true);
    setMixOpen(false);setSoundOpen(!showSound||showMixer);
  };
  const toggleMixer=()=>{
    setLibraryPreview(null);setPreviewMode('timeline');setCanvasEditMode(false);
    setSessionPanel(undefined);setRightPanelMode('inspector');setExpanded(false);setMixOpen(!showMixer);
  };
  const toggleTrackState = (trackKey: string, key: 'hidden' | 'muted' | 'solo' | 'locked') => {
    const current = sequence.trackStates?.[trackKey] || {};
    const nextState = { ...current, [key]: !current[key] };
    commit({ ...sequence, trackStates: { ...(sequence.trackStates || {}), [trackKey]: nextState } },true);
  };
  const editTrack=async(id:string,command:TrackAction|'resetName')=>{
    const row=trackLayout.rows.get(id);
    const action=command==='resetName'?'rename':command;
    if(!row||trackLayout.reason(id,action))return;
    let name='';
    if(command==='rename'){
      const label=await workspaceDialog(ui('Rename {0}',id),'','Rename',{label:'Track name',value:row.state.label??'',maxLength:100});
      if(!label?.trim())return;
      name=label;
    }else if((action==='clear'||action==='remove')&&row.clips.length){
      const target=id+(row.state.label?' · '+row.state.label:'');
      const ok=await workspaceDialog(action==='clear'?ui('Clear {0}?',target):ui('Delete {0}?',target),
        ui('Remove {0} clip(s) from the timeline? Files stay in the Library.',row.clips.length),
        action==='clear'?'Clear clips':'Delete track');
      if(ok===null)return;
    }
    const ctx=trackContext.current;
    if(!editorRoot.current?.isConnected)return;
    if(latestSequenceRef.current!==sequence||ctx.sequenceId!==sequenceId||ctx.projectId!==projectId){
      setEditNotice(ui('The timeline changed. Try again.'));return;
    }
    try{
      const next=editTimelineTrack(sequence,id,action,ctx.pendingTracks,name);
      if(!latestCommitRef.current(next,true))return;
      if(action==='clear'||action==='remove'){
        const gone=new Set(row.clips.map(c=>c.id));
        setSelectedIds(ids=>ids.filter(i=>!gone.has(i)));
        setSelectedGapId(null);
      }
      setContextMenu(null);
    }catch(error){setEditNotice(ui((error as Error).message));}
  };
  const laneHeader=(id:string)=><TimelineTrackHeader key={id} id={id} height={id==='V1'?laneHeight+32:laneHeight}
    layout={trackLayout} select={selectTrackClips} toggle={toggleTrackState} edit={editTrack}/>;
  const addMarkerAt = (time = playhead) => {
    const snapped = Math.max(0, Math.round(time * sequence.fps) / sequence.fps);
    const existing = markers.find((m) => Math.abs(m.time - snapped) < 1 / sequence.fps);
    if (existing) {
      setActiveMarkerId(existing.id);
      return;
    }
    const marker: TimelineMarker = {
      id: createLocalId(),
      time: snapped,
      label: `Marker ${markers.length + 1}`,
      color: 'amber',
    };
    if (commit({ ...sequence, markers: [...(sequence.markers || []), marker] })) {
      setActiveMarkerId(marker.id);
    }
  };
  const updateMarker = (id: string, changes: Partial<TimelineMarker>) => {
    commit({
      ...sequence,
      markers: (sequence.markers || []).map((m) => (m.id === id ? { ...m, ...changes } : m)),
    });
  };
  const removeMarker = (id: string) => {
    commit({ ...sequence, markers: (sequence.markers || []).filter((m) => m.id !== id) });
    if (activeMarkerId === id) setActiveMarkerId(null);
  };
  const move = (index:number,offset:number) => {
    const clips = [...sequence.clips];
    const target = index+offset;
    if (target<0 || target>=clips.length) return;
    [clips[index],clips[target]] = [clips[target],clips[index]];
    commit({...sequence,clips});
  };
  const split = () => {
    const audio=sequence.audio.find(c=>c.id===selected?.id);
    if(audio){
      if(audio.locked)return;
      const rel=Math.round((playhead-audio.offset)*sequence.fps)/sequence.fps;
      const at=audio.start+rel*clipSpeed(audio);
      if(at<=audio.start||at>=audio.end)return;
      commit({...sequence,audio:splitWithSound(sequence.audio,{...audio,...audioSlice(audio,0,rel),end:at,fadeOut:undefined},
        {...audio,...audioSlice(audio,rel),id:createLocalId(),start:at,offset:audio.offset+rel,fadeIn:undefined})});
      return;
    }
    const overlay=(sequence.overlays||[]).find(c=>c.id===selected?.id);
    if(overlay){
      if(overlay.locked)return;
      const at=overlay.start+Math.round((playhead-overlay.offset)*sequence.fps)/sequence.fps*clipSpeed(overlay);
      if(at<=overlay.start||at>=overlay.end)return;
      const leftDur=Math.round(((at-overlay.start)/clipSpeed(overlay))*sequence.fps)/sequence.fps;
      commit({...sequence,overlays:splitWithSound(sequence.overlays||[],{...overlay,...automationSlice(overlay,0,leftDur),end:at,fadeOut:undefined},
        {...overlay,...trimClip(overlay,'start',at,overlay.end,sequence.fps),id:createLocalId(),offset:overlay.offset+leftDur,fadeIn:undefined})});
      return;
    }
    commit({...sequence,clips:splitSequence(sequence.clips,playhead,sequence.fps)});
  };
  const remove=()=>{
    if([...trackLayout.rows.values()].some(row=>row.state.locked&&row.clips.some(c=>activeSelectedSet.has(c.id)))){
      setEditNotice(ui('Unlock the affected tracks and clips first.'));return;
    }
    if(activeSelectedSet.size>1){
      const lockedSet=new Set([...sequence.clips,...(sequence.overlays||[]),...sequence.audio,...(sequence.titles||[])].filter(c=>c.locked).map(c=>c.id));
      const toRemove=new Set([...activeSelectedSet].filter(id=>!lockedSet.has(id)));
      if(toRemove.size){
        commit({
          ...sequence,
          clips:sequence.clips.filter(c=>!toRemove.has(c.id)),
          overlays:(sequence.overlays||[]).filter(c=>!toRemove.has(c.id)),
          audio:sequence.audio.filter(c=>!toRemove.has(c.id)),
          titles:(sequence.titles||[]).filter(c=>!toRemove.has(c.id)),
        });
        setSelectedIds([]);
      }
      setContextMenu(null);
      return;
    }
    if(selectedAdjustment&&!selectedAdjustment.locked){removeAdjustment(selectedAdjustment.id);setContextMenu(null);return;}
    if(selectedTitle&&!selectedTitle.locked){removeTitle(selectedTitle.id);return;}
    if(selected&&!selected.locked){
      commit({...sequence,clips:sequence.clips.filter(c=>c.id!==selected.id),overlays:(sequence.overlays||[]).filter(c=>c.id!==selected.id),audio:sequence.audio.filter(c=>c.id!==selected.id)});
      setSelectedIds([]);
    }
    setContextMenu(null);
  };
  const copy=()=>{
    if(selected){
      const kind=sequence.clips.some(c=>c.id===selected.id)?'v1':sequence.audio.some(c=>c.id===selected.id)?'audio':'overlay';
      setClipboard({kind,clip:structuredClone(selected)});
      setEditNotice('Clip copied. Paste inserts at the playhead.');
    }
    setContextMenu(null);
  };
  const paste=()=>{
    if(!clipboard||!assets.some(a=>a.id===clipboard.clip.assetId))return;
    const clip={...clipboard.clip,id:createLocalId(),locked:false};
    const clipAsset=assets.find(a=>a.id===clipboard.clip.assetId);
    let pasted=false;
    if(clipboard.kind==='audio'||clipAsset?.kind==='audio'){
      pasted=commit({...sequence,audio:[...sequence.audio,{...clip,offset:playhead,muted:Boolean((clip as any).muted)}]});
    }else if(clipboard.kind==='overlay'){
      pasted=commit({...sequence,overlays:[...(sequence.overlays||[]),{...(clip as SequenceOverlay),offset:playhead}]});
    }else{
      const {offset:_ignoredOffset,...v1Clip}=clip;
      const layout=sequenceLayout(sequence.clips,sequence.fps);
      const boundary=layout.findIndex(c=>Math.abs(c.offset-playhead)<1e-6);
      const inside=layout.findIndex(c=>playhead>c.offset&&playhead<c.offset+c.duration-1e-6);
      const clips=inside>=0&&boundary<0?splitSequence(sequence.clips,playhead,sequence.fps):[...sequence.clips];
      if(clips===sequence.clips&&inside>=0&&boundary<0){setEditNotice('Paste at a clip boundary, or unlock the clip before inserting inside it.');setContextMenu(null);return;}
      clips.splice(boundary>=0?boundary:inside>=0?inside+1:clips.length,0,{...v1Clip,transitionIn:undefined});
      pasted=commit({...sequence,clips});
    }
    if(pasted){setSelectedIds([clip.id]);setInspectorOpen(true);setLibraryPreview(null);}
    setContextMenu(null);
  };
  const addOverlayAt=async(asset:ProductionAsset,offset=playhead,track=0)=>{
    if(asset.kind!=='video'&&asset.kind!=='image'){setEditNotice('Video tracks only accept video or image assets.');return;}
    const token=generation.current;
    const dur=asset.kind==='image'?5:asset.metadata.duration??(await readMediaMetadata(asset.url,asset.kind))?.duration;
    if(token!==generation.current)return;
    if(!dur||!Number.isFinite(dur)){setEditNotice(`Cannot read the duration of ${asset.name}. The clip was not added.`);return;}
    const ov:SequenceOverlay={id:createLocalId(),assetId:asset.id,start:0,end:Math.min(dur,3600),volume:1,offset:Math.max(0,Math.round(offset*sequence.fps)/sequence.fps),opacity:1,track};
    const nextSeq:Sequence={
      ...sequence,
      overlays:[...(sequence.overlays||[]),ov],
      ...(track>=0?{overlayTrackCount:Math.max(overlayTracks,track+1)}:{underlayTrackCount:Math.max(underlayTracks,-track)}),
    };
    if(commit(nextSeq)){setSelectedIds([ov.id]);setInspectorOpen(true);setLibraryPreview(null);setPreviewMode('timeline');}
  };
  const addAt=async(asset:ProductionAsset,beforeId?:string,audioTrack=0,audioOffset?:number)=>{
    if(asset.kind==='archive'){setEditNotice('3D archives are not timeline clips.');return;}
    const token=generation.current;
    const duration=asset.kind==='image'?5:asset.metadata.duration??(await readMediaMetadata(asset.url,asset.kind))?.duration;
    if(token!==generation.current)return;
    if(!duration||!Number.isFinite(duration)){setEditNotice(`Cannot read the duration of ${asset.name}. The clip was not added.`);return;}
    const gap=asset.kind!=='audio'&&!beforeId&&audioOffset!==undefined&&v1Gaps.find(g=>audioOffset>=g.start&&audioOffset<g.end);
    if(gap){
      try{
        if(latestSequenceRef.current!==sequence)throw Error('Timeline changed. Drop into the gap again.');
        const next=fitLibraryGap(sequence,{...asset,metadata:{...asset.metadata,duration}},gap);
        if(commit(next,true)){select(next.clips[gap.insertIndex].id);setSelectedGapId(null);setLibraryPreview(null);setPreviewMode('timeline');}
      }catch(e){setEditNotice(e.message);}
      return;
    }
    const clip={id:createLocalId(),assetId:asset.id,start:0,end:Math.min(duration,3600),volume:1};
    let added=false;
    if(asset.kind==='audio')added=commit({...sequence,audio:[...sequence.audio,{...clip,offset:audioOffset??playhead,muted:false,track:audioTrack}]});
    else{const clips=[...sequence.clips];const at=clips.findIndex(c=>c.id===beforeId);clips.splice(at<0?clips.length:at,0,clip);added=commit({...sequence,clips});}
    if(added){setSelectedIds([clip.id]);setInspectorOpen(true);setLibraryPreview(null);setPreviewMode('timeline');}
  };
  const openEdit=(request:EditDialog)=>{
    stopSessionPlayback();setContextMenu(null);
    if(!activeSelectedSet.has(request.id))select(request.id);
    setEditDialog(request);
  };
  const matchFrame=()=>{
    if(!selected)return;
    const source=matchSource(sequence,selected.id,playhead);
    const asset=assets.find(a=>a.id===source.assetId);
    if(!asset)return;
    stopSessionPlayback();setContextMenu(null);
    matchTime.current=source.time;setLibraryPreview(asset);
    if(sourceVideoRef.current&&libraryPreview?.id===asset.id)sourceVideoRef.current.currentTime=source.time;
  };
  const addSharedAt=async(shared:SharedAsset,beforeId?:string,audioTrack=0,audioOffset?:number,toOverlay=false,overlayTrack=0)=>{
    if(shared.kind==='archive'){setEditNotice('3D archives are not timeline clips.');return;}
    const attached = await attachSharedAsset(shared);
    if(attached){
      if(beforeId&&attached.kind!=='audio')openEdit({id:beforeId,kind:'Replace',assetId:attached.id});
      else if(toOverlay) await addOverlayAt(attached, audioOffset??playhead, overlayTrack);
      else await addAt(attached, beforeId, audioTrack, audioOffset);
    }
  };
  const localSource=libraryPreview&&sharedPreview?assets.find(a=>a.globalAssetId===libraryPreview.id||
    ((libraryPreview as SharedAsset).originProjectId===projectId&&a.id===(libraryPreview as SharedAsset).originAssetId)):libraryPreview;
  const sourceAnchor=!shooting&&libraryPreview&&localSource&&(localSource.kind==='image'||localSource.kind==='video')
    ?adjacentAnchor(sequence,'before',playhead,selected?.id):undefined;
  const insertSource=(side:ShotSide)=>{
    try{
      if(!sourceAnchor||!localSource)return;
      const target=adjacentTarget(sequence,assets,sequenceId??'main',sourceAnchor.clip.id,side,liveScales);
      placeAdjacent(target,{...localSource,metadata:{...localSource.metadata,...source}});
    }catch(e){setEditNotice(e.message);}
  };
  const addSource=()=>{
    if(!libraryPreview)return;
    setInspectSource(false);
    if(shooting)refs.fromBin((sharedPreview?'shared:':'')+libraryPreview.id);
    else if(sharedPreview)void addSharedAt(libraryPreview as SharedAsset);
    else void addAt(libraryPreview);
  };
  const deleteSource=async(asset:ProductionAsset)=>{
    if(binBusy||!onAssetsChanged)return;
    const shared='originProjectId' in asset;
    const from=shared?'shared':'project';
    const scope=await confirmLibraryDelete(from,[asset.name]);
    if(!scope)return;
    const token=generation.current;
    setBinBusy(true);
    try{
      const saved=await onFlushSave?.();
      if(token!==generation.current)return;
      if(onFlushSave&&!saved)throw Error('Save the timeline before deleting media.');
      const next=await deleteLibraryAssets(projectId,from,[asset.id],scope,saved,shared?[asset as SharedAsset]:[]);
      if(token!==generation.current)return;
      onHistoryChanged?.(next.logs,next.changedLogIds);
      onAssetsChanged(next);
      if(shared)setSharedAssets(items=>items.filter(item=>item.id!==asset.id));
      setLibraryPreview(null);setPreviewMode('timeline');setEditNotice(deletionStatus(next));
    }catch(error:any){
      setPreviewError(error.message||'Unable to delete this asset.');
    }finally{setBinBusy(false);}
  };
  const drop=(event:React.DragEvent,beforeId?:string,audioTrack=0,toOverlay=false,overlayTrack=0)=>{
    event.preventDefault();event.stopPropagation();
    const dropOffset = timelineCanvas.current ? Math.max(0, Math.round(((event.clientX - timelineCanvas.current.getBoundingClientRect().left) / zoom) * sequence.fps) / sequence.fps) : playhead;
    const sharedId=event.dataTransfer.getData('application/x-mediakie-shared-asset');
    if(sharedId){
      const shared=sharedAssets.find(a=>a.id===sharedId);
      if(shared)void addSharedAt(shared,beforeId,audioTrack,dropOffset,toOverlay,overlayTrack);
      return;
    }
    const asset=assets.find(a=>a.id===event.dataTransfer.getData('application/x-mediakie-asset'));
    if(asset){
      if(beforeId&&(asset.kind==='video'||asset.kind==='image'))openEdit({id:beforeId,kind:'Replace',assetId:asset.id});
      else if(toOverlay)void addOverlayAt(asset,dropOffset,overlayTrack);
      else void addAt(asset,beforeId,audioTrack,dropOffset);
      return;
    }
    if(toOverlay)return;
    const id=event.dataTransfer.getData('application/x-mediakie-clip');const source=sequence.clips.find(c=>c.id===id);
    if(!source||source.locked||id===beforeId)return;
    const clips=sequence.clips.filter(c=>c.id!==id);const at=clips.findIndex(c=>c.id===beforeId);clips.splice(at<0?clips.length:at,0,source);commit({...sequence,clips});
  };
  const extractAudioForClip=async(clip:SequenceClip,asset:ProductionAsset)=>{
    if(mvToolBusy||asset.kind!=='video'||clip.locked)return;
    const ov=sequence.overlays?.find(o=>o.id===clip.id);
    const v1Item=sequenceLayout(sequence.clips,sequence.fps).find(l=>l.clip.id===clip.id);
    if(!ov&&!v1Item)return;
    const sourceTrack=ov?videoTrackKey(overlayTrackIndex(ov)):'V1';
    if(sequence.trackStates?.[sourceTrack]?.locked){setEditNotice(ui('Unlock this track first.'));return;}
    const clipOffset=ov?.offset??v1Item!.offset;
    const targetTrack=freeAudioTrack(sequence,clipOffset,(clip.end-clip.start)/clipSpeed(clip));
    if(targetTrack<0){setEditNotice(ui('No free audio track at this time.'));return;}
    setMvToolBusy('Extracting audio…');setEditNotice('');
    try{
      const res=await fetch(`/api/projects/${encodeURIComponent(projectId)}/assets/${encodeURIComponent(asset.id)}/extract-audio`,{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision}),
      });
      const next=await res.json();
      if(!res.ok)throw new Error(next.error||'Audio extraction failed');
      const ctx=trackContext.current;
      if(!editorRoot.current?.isConnected||ctx.projectId!==projectId)return;
      onAssetsChanged?.(next);
      if(ctx.sequenceId!==sequenceId||latestSequenceRef.current!==sequence){
        setEditNotice(ui('Timeline changed. Extracted audio is in the Library.'));return;
      }
      const newAudio:SequenceAudio={
        id:createLocalId(),assetId:next.extractedAssetId,start:clip.start,end:clip.end,offset:clipOffset,
        volume:clip.volume,volumeKeys:clip.volumeKeys,panKeys:clip.panKeys,audioPan:clip.audioPan,
        speed:clip.speed,pitchSemitones:clip.pitchSemitones,clipGainDb:clip.clipGainDb,
        fadeIn:clip.fadeIn,fadeOut:clip.fadeOut,muted:false,track:targetTrack,
      };
      if(commit({
        ...sequence,
        audioTrackCount:Math.max(trackCount,targetTrack+1),
        audio:[...sequence.audio,newAudio],
        clips:sequence.clips.map(c=>c.id===clip.id?{...c,muted:true}:c),
        overlays:(sequence.overlays||[]).map(o=>o.id===clip.id?{...o,muted:true}:o),
      },true)){
        select(newAudio.id);
        requestAnimationFrame(()=>timelineCanvas.current?.querySelector('[data-testid="audio-track-'+targetTrack+'"]')
          ?.scrollIntoView({block:'nearest',inline:'nearest'}));
        setEditNotice(ui('Audio → {0} · Source muted','A'+(targetTrack+1)));
      }
    }catch(error:any){setEditNotice(error?.message||'Unable to extract audio');}
    finally{setMvToolBusy('');}
  };
  const syncClipToMaster=async(clip:SequenceClip,asset:ProductionAsset)=>{
    const master=sequence.audio.find(a=>audioTrackIndex(a)===0)??sequence.audio[0];
    const masterAsset=master?assets.find(a=>a.id===master.assetId):undefined;
    if(mvToolBusy||!master||!masterAsset||asset.kind!=='video')return;
    setMvToolBusy('Syncing audio to master…');setEditNotice('');
    try{
      const res=await fetch('/api/media/sync-audio',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({referenceUrl:masterAsset.url,clipUrl:asset.url,refStart:master.start,refDuration:master.end-master.start,clipStart:clip.start,clipDuration:clip.end-clip.start}),
      });
      const body=await res.json();
      if(!res.ok)throw new Error(body.error||'Sync failed');
      const rawOffset=Math.round((master.offset+Number(body.offsetSeconds))*sequence.fps)/sequence.fps;
      let finalOffset=rawOffset, finalStart=clip.start;
      if(rawOffset<0){
        finalStart=Math.min(clip.end-1/sequence.fps,clip.start+(-rawOffset)*clipSpeed(clip));
        finalOffset=0;
      }
      const existingOverlay=(sequence.overlays||[]).find(o=>o.id===clip.id);
      if(existingOverlay){
        commit({...sequence,overlays:(sequence.overlays||[]).map(o=>o.id===clip.id?{...o,offset:finalOffset,start:finalStart,muted:true}:o)});
      }else{
        const promoted:SequenceOverlay={...clip,id:createLocalId(),transitionIn:undefined,locked:false,offset:finalOffset,start:finalStart,muted:true,opacity:1};
        commit({...sequence,overlays:[...(sequence.overlays||[]),promoted]});
        setSelectedIds([promoted.id]);
      }
      setEditNotice(`Synced clip on V2 at ${timelineTimecode(finalOffset,sequence.fps)} (${Math.round((body.confidence||0)*100)}% match) and muted clip audio.`);
    }catch(error:any){setEditNotice(error?.message||'Unable to sync clip audio');}
    finally{setMvToolBusy('');}
  };
  const detectBeatsForAudio=async(audioClip:SequenceAudio,asset:ProductionAsset)=>{
    if(mvToolBusy)return;
    setMvToolBusy('Detecting beats…');setEditNotice('');
    try{
      const res=await fetch('/api/media/beats?url='+encodeURIComponent(asset.url));
      const body=await res.json();
      if(!res.ok)throw new Error(body.error||'Beat detection failed');
      const beats:number[]=Array.isArray(body.beats)?body.beats:[];
      const existing=sequence.markers||[];
      const added:TimelineMarker[]=[];
      for(const beat of beats){
        if(beat<audioClip.start-1e-4||beat>audioClip.end+1e-4)continue;
        const timelineTime=Math.max(0,Math.round((audioClip.offset+(beat-audioClip.start))*sequence.fps)/sequence.fps);
        if(existing.some(m=>Math.abs(m.time-timelineTime)<0.15)||added.some(m=>Math.abs(m.time-timelineTime)<0.15))continue;
        added.push({id:createLocalId(),time:timelineTime,label:`Beat ${existing.length+added.length+1}`,color:'sky'});
      }
      if(!added.length){setEditNotice(`Detected ${body.bpm||'—'} BPM (markers already cover these beats).`);return;}
      commit({...sequence,markers:[...existing,...added]});
      setEditNotice(`Added ${added.length} beat markers (~${body.bpm||'—'} BPM).`);
    }catch(error:any){setEditNotice(error?.message||'Unable to detect beats');}
    finally{setMvToolBusy('');}
  };

  const editTools=(iconOnly = false)=> <>
    <button type="button" className={iconOnly?iconBtn:button} disabled={!selected} aria-label={ui('Copy clip')} {...shortcutHint(shortcuts.copy,ui('Copy clip'))} onClick={copy}>
      <Copy size={13}/>{!iconOnly && <span>{ui('Copy clip')}</span>}
    </button>
    <button type="button" className={iconOnly?iconBtn:button} disabled={!selected||selected.locked} aria-label={ui('Cut clip')} {...shortcutHint(shortcuts.cut,ui('Cut clip'))} onClick={()=>{copy();remove();}}>
      <Scissors size={13} className="opacity-80"/>{!iconOnly && <span>{ui('Cut clip')}</span>}
    </button>
    <button type="button" className={iconOnly?iconBtn:button} disabled={!clipboard} aria-label={ui('Paste clip')} {...shortcutHint(shortcuts.paste,ui('Paste clip'))} onClick={paste}>
      <ClipboardPaste size={13}/>{!iconOnly && <span>{ui('Paste clip')}</span>}
    </button>
    <button type="button" className={iconOnly?iconBtn:button} disabled={!selected} aria-label={selected?.locked?ui('Unlock clip'):ui('Lock clip')} title={selected?.locked?ui('Unlock clip'):ui('Lock clip')} onClick={()=>{if(selected)patch(selected,{locked:!selected.locked});setContextMenu(null);}}>
      {selected?.locked?<Unlock size={13}/>:<Lock size={13}/>}{!iconOnly && <span>{selected?.locked?ui('Unlock clip'):ui('Lock clip')}</span>}
    </button>
    <button type="button" className={`${iconOnly?iconBtn:button} hover:text-red-300`} disabled={!selected||selected.locked} aria-label={ui('Remove clip')} {...shortcutHint(shortcuts.remove,ui('Remove clip'))} onClick={remove}>
      <Trash2 size={13}/>{!iconOnly && <span>{ui('Remove clip')}</span>}
    </button>
  </>;

  const trimFields = (clip:SequenceClip) => (['start','end'] as const).map(key=>
    <label className="text-[11px] capitalize text-neutral-400" key={key}>{key}<input className={`${field} mt-1 block w-full font-mono`}
      type="number" disabled={clip.locked} min={0} step="any" value={clip[key]}
      onChange={event=>{if(event.target.value==='')return;const value=Number(event.target.value);patch(clip,trimClip(clip,key,value,assets.find(a=>a.id===clip.assetId)?.metadata.duration||3600,sequence.fps));}}/></label>);

  const selectedIndex=sequence.clips.findIndex(c=>c.id===selected?.id);
  const stackLocked=!selected||!!selected.locked||!!sequence.trackStates?.[selectedIndex>=0?'V1':videoTrackKey(overlayTrackIndex(selected as SequenceOverlay))]?.locked;
  const changeStack=(takeStack:NonNullable<SequenceClip['takeStack']>)=>{
    if(!selected||!stack||stackLocked||stack===takeStack)return;
    const patch=<T extends SequenceClip>(c:T)=>c.id===selected.id?{...c,takeStack}:c;
    commit({...sequence,clips:sequence.clips.map(patch),overlays:sequence.overlays?.map(patch)},true);
  };
  const selectedOverlay=(sequence.overlays||[]).find(c=>c.id===selected?.id);
  const beginTrial=()=>{
    if(!selected||!stack||stackLocked)return;
    const span=editSpan(sequence,selected.id),start=span.lo/sequence.fps,end=(span.lo+span.length)/sequence.fps;
    rememberView();
    stopSessionPlayback();stopShuttle();setContextMenu(null);setLibraryPreview(null);setSessionPanel(undefined);
    setCanvasEditMode(false);setPreviewMode('timeline');setExpanded(false);setReview(undefined);setProposed(undefined);
    autoplay.current=false;setWaitingToPlay(false);
    setTrial({base:signature,id:selected.id,choice:keep,compare:'A',draft:selected,candidate:selected,start,end});
    if(playhead<start||playhead>=end)seek(start,true);
  };
  const endTrial=()=>{
    resumeTrial.current=false;setTrial(undefined);stopSessionPlayback();stopShuttle();
    autoplay.current=false;setWaitingToPlay(false);restoreView();
  };
  useEffect(()=>{
    if(trialState&&(!trial||trial.id!==selected?.id||shooting||sessionPanel||libraryPreview||!editorActive))endTrial();
  },[trialState,trial,selected?.id,shooting,sessionPanel,libraryPreview,editorActive]);
  const tryChoice=(choice:Choice,compare:'A'|'B',rating?:{id:string;mark:Mark})=>{
    if(!trial)return;
    try{
      const draft=rating?{...trial.draft,takeStack:markTake(trial.draft.takeStack!,rating.id,rating.mark)}:trial.draft;
      const next=chooseTakes(swapPicture(sequence,draft),trial.id,choice,stackRowsForClip);
      const candidate=editSpan(next,trial.id).clip;
      resumeTrial.current=playing||waitingToPlay||autoplay.current;
      if(playing&&player.current&&!player.current.seeking)setPlayhead(player.current.currentTime);
      setTrial({...trial,choice,compare,candidate,draft,error:undefined});
    }catch(e){setTrial({...trial,error:(e as Error).message});}
  };
  const stackAction=(mode:Timing|'Keep'|'Original')=>{
    setStackDialog(undefined);
    try{
      if(!selected)return;
      if(mode==='Original'||mode==='Keep'){
        if(commit(unstackTracks(sequence,selected.id,mode==='Keep'),true))setExpanded(false);
      }else{
        const q=stackTracks(sequence,validSelectedIds,assets,mode,takes?.store);
        if(commit(q,true)){
          const id=pictureClips(q).find(c=>activeSelectedSet.has(c.id)&&c.stackOrigin)!.id;
          setSelectedIds([id]);setExpanded(true);
        }
      }
    }catch(e){setEditNotice((e as Error).message);}
  };
  const stackOffset=stack&&selectedIndex>=0?sequenceLayout(sequence.clips,sequence.fps)[selectedIndex].offset:selectedOverlay?.offset??0;
  const chosenTake=stack&&selected?activeComp(stack).segments.find(s=>s.endFrame>clipSourceTime(selected,playhead-stackOffset,sequence.fps)*stack.fps):undefined;
  const selectedAudio=sequence.audio.find(c=>c.id===selected?.id);
  const workshopInput=onWorkshop&&(contextMenu||moreOpen)
    ? editorReference(sequence,assets,selected?.id,playhead,inPoint,outPoint) : undefined;
  function openWorkshopSource(){
    if(!workshopInput)return;
    setContextMenu(null);setMoreOpen(false);
    stopSessionPlayback();stopShuttle();
    onWorkshop(workshopInput);
  }
  const isVisualClip=selectedIndex>=0||Boolean(selectedOverlay);
  const trimHandles=(clip:SequenceClip,left:number,width:number,sourceDuration:number)=>{
    if(clip.id!==selected?.id||clip.locked||width<16)return null;
    return (['start','end'] as const).map(edge=>{
      const boundary=left+(edge==='end'?width:0);
      const scroll=()=>timelineCanvas.current?.parentElement?.scrollLeft??0;
      const apply=(delta:number)=>{
        const next=trimClip(clip,edge,clip[edge]+delta*clipSpeed(clip),sourceDuration,sequence.fps);
        const audio=sequence.audio.find(c=>c.id===clip.id);
        const ov=(sequence.overlays||[]).find(c=>c.id===clip.id);
        if(audio&&edge==='start'){
          const start=Math.max(0,audio.start-audio.offset*clipSpeed(audio),next.start);
          commit({...sequence,audio:sequence.audio.map(c=>c.id===audio.id?{...c,...audioSlice(c,(start-c.start)/clipSpeed(c)),start,offset:audio.offset+(start-audio.start)/clipSpeed(c)}:c)});
        }else if(ov&&edge==='start'){
          const start=Math.max(0,ov.start-ov.offset*clipSpeed(ov),next.start);
          const dTimeline=Math.round(((start-ov.start)/clipSpeed(ov))*sequence.fps)/sequence.fps;
          commit({...sequence,overlays:(sequence.overlays||[]).map(c=>c.id===ov.id?{...c,...trimClip(c,'start',start,c.end,sequence.fps),offset:Math.max(0,ov.offset+dTimeline)}:c)});
        }else patch(clip,next);
      };
      return <button key={edge} type="button" data-trim-handle aria-label={ui('Drag trim {0} (arrow keys adjust one frame)', edge)}
        className="ed-trim-handle absolute inset-y-2 z-[21] w-2 cursor-ew-resize touch-none rounded bg-white/80 hover:bg-white focus-visible:bg-white"
        style={{left:boundary-(edge==='end'?8:0)}}
        onPointerDown={e=>{if(e.button!==0)return;e.currentTarget.setPointerCapture(e.pointerId);trimDrag.current={x:e.clientX,scroll:scroll()};clearTrimPreview();setTrimGuide(boundary);}}
        onPointerMove={e=>{const drag=trimDrag.current;if(!drag||!e.currentTarget.hasPointerCapture(e.pointerId))return;const next=trimClip(clip,edge,clip[edge]+(e.clientX-drag.x+scroll()-drag.scroll)/zoom*clipSpeed(clip),sourceDuration,sequence.fps);setTrimGuide(boundary+(next[edge]-clip[edge])/clipSpeed(clip)*zoom);if(review&&selectedIndex>=0)setReviewTrim(next);if(edge==='start')previewHeadTrim(clip,next);}}
        onPointerUp={e=>{const drag=trimDrag.current;if(!drag||!e.currentTarget.hasPointerCapture(e.pointerId))return;trimDrag.current=null;setReviewTrim(undefined);setTrimGuide(null);clearTrimPreview();const dx=e.clientX-drag.x+scroll()-drag.scroll;if(dx)apply(dx/zoom);}}
        onLostPointerCapture={()=>{trimDrag.current=null;setReviewTrim(undefined);setTrimGuide(null);clearTrimPreview();}}
        onPointerCancel={()=>{trimDrag.current=null;setReviewTrim(undefined);setTrimGuide(null);clearTrimPreview();}}
        onKeyDown={e=>{if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return;e.preventDefault();apply((e.key==='ArrowLeft'?-1:1)/sequence.fps);}}
      />;
    });
  };

  const hasClipEffects = Boolean(
    selected && (
      selected.flipX ||
      selected.flipY ||
      clipSpeed(selected) !== 1 ||
      (selected.scale ?? 1) !== 1 ||
      (selected.x ?? 0) !== 0 ||
      (selected.y ?? 0) !== 0 ||
      (selected.fadeIn ?? 0) > 0 ||
      (selected.fadeOut ?? 0) > 0 ||
      Boolean(selected.motion && selected.motion !== 'none') ||
      needsGeometry(selected)||Boolean(selected.keyframes?.length)
    )
  );
  const fadeFields = (clip: SequenceClip,limit=Number(clipFadeRange.max),step=0.1) => (
    <div className="grid grid-cols-2 gap-2">
      <label className="text-[11px] text-neutral-400">
        {ui('Fade in (s)')}
        <input
          aria-label={ui('Fade in')}
          className={`${field} mt-1 block w-full font-mono`}
          type="number"
          disabled={clip.locked}
          min={clipFadeRange.min}
          max={limit}
          step={step}
          value={clip.fadeIn ?? 0}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (Number.isFinite(v)) patch(clip, { fadeIn: Math.max(clipFadeRange.min, Math.min(limit, v)) });
          }}
        />
      </label>
      <label className="text-[11px] text-neutral-400">
        {ui('Fade out (s)')}
        <input
          aria-label={ui('Fade out')}
          className={`${field} mt-1 block w-full font-mono`}
          type="number"
          disabled={clip.locked}
          min={clipFadeRange.min}
          max={limit}
          step={step}
          value={clip.fadeOut ?? 0}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (Number.isFinite(v)) patch(clip, { fadeOut: Math.max(clipFadeRange.min, Math.min(limit, v)) });
          }}
        />
      </label>
    </div>
  );

  const switchable=allClips.filter(c=>activeSelectedSet.has(c.id)&&!c.locked&&!sequence.trackStates?.[
    sequence.clips.includes(c)?'V1':sequence.audio.some(a=>a.id===c.id)?audioTrackKey(c as SequenceAudio):videoTrackKey(overlayTrackIndex(c as SequenceOverlay))
  ]?.locked);
  const enabled=switchable.some(c=>!c.disabled);
  const toggleClips=()=>{
    if(!switchable.length){setEditNotice('Select an unlocked clip first.');return;}
    const ids=new Set(switchable.map(c=>c.id));
    const update=<T extends SequenceClip>(c:T):T=>ids.has(c.id)?{...c,disabled:enabled||undefined}:c;
    if(commit({...sequence,clips:sequence.clips.map(update),overlays:sequence.overlays?.map(update),audio:sequence.audio.map(update)},true)){
      setLibraryPreview(null);setPreviewMode('timeline');setContextMenu(null);
      setEditNotice((enabled?'Disabled ':'Enabled ')+ids.size+' clip(s)' + (shortcuts.toggleClip.length?' · '+shortcutText(shortcuts.toggleClip):''));
    }
  };
  const openKeys=(s:KeySelection)=>{
    stopSessionPlayback();setFocusedLane(s.lane);
    if(selected?.id!==s.id)select(s.id);
    setKeySelection(s);
  };
  const applyKeys=(clip:SequenceClip,updates:Partial<SequenceClip>)=>{
    if(editSpan(sequence,clip.id).locked)return;
    const updated={...clip,...updates};
    if(updated.keyframes?.length>100||lanes.some(k=>points(updated,k).length>100)){
      setEditNotice('Keyframe limit reached. Remove a key first.');return;
    }
    const change=<T extends SequenceClip>(c:T)=>c.id===clip.id?{...c,...updates}:c;
    commit({...sequence,clips:sequence.clips.map(change),overlays:sequence.overlays?.map(change),audio:sequence.audio.map(change)},true);
  };
  const sound=useSoundEdit({q:sequence,id:showSound?selected?.id:undefined,assets,
    source:showSound&&selected&&stackRowsForClip.length?sourceLabel(selected,stackRowsForClip,true):undefined,
    commit:next=>commit(next,true),patch:applyKeys,notice:setEditNotice,
    curves:time=>openKeys({id:selected.id,lane:'volume',time:time??keyTime(selected)}),
    close:()=>setSoundOpen(false)});
  const keyMarkers=(clip:SequenceClip,offset:number,track:string)=>
    <KeyMarkers clip={clip} fps={sequence.fps} zoom={zoom} offset={offset} focus={selected?.id===clip.id?focusedLane:undefined}
      locked={!!clip.locked||!!sequence.trackStates?.[track]?.locked} open={openKeys} apply={updates=>applyKeys(clip,updates)}
      seek={t=>{select(clip.id);seek(t,true);if(!track.startsWith('A'))setCanvasEditMode(true);}}/>;
  const inspector=selected&&<aside key={selected.id} aria-label={ui('Clip inspector')} className="studio-scroll select-none h-full min-h-0 min-w-0 space-y-2.5 overflow-y-auto rounded-xl border border-neutral-800/90 bg-neutral-900/60 p-3">
    <div className="flex items-center justify-between gap-2 border-b border-neutral-800 pb-2">
      <h3 className="truncate text-sm font-semibold text-neutral-100">{activeSelectedSet.size>1?ui('{0} clips selected', activeSelectedSet.size):(preview?.name||ui('Clip details'))}</h3>
      <button type="button" className="rounded p-1 text-neutral-400 hover:bg-neutral-800 hover:text-white" data-tip="" aria-label={ui('Close clip inspector')} onClick={()=>setInspectorOpen(false)}>×</button>
    </div>
    {!shooting&&!libraryPreview&&<div className="flex items-center justify-between text-xs text-neutral-300">
      <span>{ui('Clip enabled')} {shortcuts.toggleClip.length>0&&<kbd className="rounded bg-neutral-800 px-1.5">{shortcutText(shortcuts.toggleClip)}</kbd>}</span>
      <ToggleSwitch label={ui('Clip enabled')} checked={switchable.length?enabled:!selected.disabled} disabled={!switchable.length} onChange={toggleClips}/>
    </div>}
    {!libraryPreview&&promptDetails}
    {activeSelectedSet.size>1&&<div data-testid="batch-edit-banner" className="flex items-center justify-between gap-2 rounded-lg border border-violet-500/40 bg-violet-500/15 px-2.5 py-1.5 text-[11px] text-violet-100">
      <span>{ui('Batch editing')} <strong>{activeSelectedSet.size}</strong> {ui('selected clips')}</span>
      <button type="button" onClick={()=>setSelectedIds([selected.id])} className="shrink-0 rounded border border-violet-400/50 px-1.5 py-0.5 text-[10px] hover:bg-violet-500/25">{ui('Single clip')}</button>
    </div>}
    {isVisualClip&&<div role="group" aria-label={ui('Inspector section')} className="grid grid-cols-2 rounded-lg border border-neutral-800 bg-neutral-950/80 p-0.5 text-[11px]">
      <button type="button" aria-pressed={inspectorTab==='edit'} onClick={()=>setInspectorTab('edit')} className={`rounded-md py-1 font-medium transition-colors ${inspectorTab==='edit'?'bg-violet-600 text-white':'text-neutral-400 hover:text-neutral-200'}`}>{ui('Edit')}</button>
      <button type="button" aria-pressed={inspectorTab==='color'} onClick={()=>setInspectorTab('color')} className={`inline-flex items-center justify-center gap-1 rounded-md py-1 font-medium transition-colors ${inspectorTab==='color'?'bg-violet-600 text-white':'text-neutral-400 hover:text-neutral-200'}`}>
        <Palette size={11}/>{ui('Color')}{hasClipColor(selected.color)&&<span className="h-1.5 w-1.5 rounded-full bg-amber-300" aria-label={ui('Has color grade')}/>}
      </button>
    </div>}
    {isVisualClip&&inspectorTab==='color'?<div data-testid="color-inspector" className="space-y-3">
      <div className="space-y-2 rounded-lg border border-neutral-800/80 bg-neutral-950/50 p-2.5">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">{ui('Look Presets')}</h4>
          <button type="button" className={button} disabled={selected.locked||!hasClipColor(selected.color)} aria-label={ui('Reset color')} onClick={()=>patch(selected,{color:undefined})}>{ui('Reset color')}</button>
        </div>
        <div className="flex items-center justify-between gap-2 border-b border-neutral-800/80 pb-2 text-xs">
          <span className="text-neutral-300">{ui('Compare original')}</span>
          <ToggleSwitch label={ui('Compare original')} checked={bypassColorPreview} onChange={setBypassColorPreview}/>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {COLOR_PRESETS.map(preset=>{
            const active=(selected.color?.preset||'natural')===preset.id&&(!preset.values.preset||hasClipColor(selected.color));
            return <button key={preset.id} type="button" disabled={selected.locked} onClick={()=>patch(selected,{color:hasClipColor(preset.values)?{...preset.values}:undefined})}
              className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-left text-[11px] transition-colors ${active?'border-violet-400 bg-violet-500/20 text-violet-100':'border-neutral-800 bg-neutral-900/70 text-neutral-300 hover:border-neutral-600'}`}>
              <span className="h-4 w-4 shrink-0 rounded border border-white/20" style={{background:preset.swatch}}/>
              <span className="truncate font-medium">{preset.name}</span>
            </button>;
          })}
        </div>
        <div className="space-y-1.5 border-t border-neutral-800/80 pt-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-medium text-neutral-300">{ui('Film LUTs & .cube')}</span>
            <label className="cursor-pointer rounded border border-teal-500/40 bg-teal-500/15 px-1.5 py-0.5 text-[10px] font-medium text-teal-200 hover:bg-teal-500/25">
              {ui('Import .cube')}
              <input type="file" accept=".cube,.CUBE,text/plain" disabled={selected.locked} className="hidden" onChange={e=>{const f=e.target.files?.[0];if(f)void handleCubeLutUpload(f,c=>patch(selected,{color:c}));e.target.value='';}}/>
            </label>
          </div>
          {selected.color?.lutName&&<div className="rounded border border-teal-500/30 bg-teal-950/30 px-2 py-1 text-[10px] text-teal-200">{ui('Active LUT:')} <span className="font-semibold">{selected.color.lutName}</span></div>}
          <div className="grid grid-cols-2 gap-1">
            {BUILTIN_FILM_LUTS.map(lut=><button key={lut.id} type="button" disabled={selected.locked} onClick={()=>patch(selected,{color:{...lut.color}})}
              className={`flex items-center gap-1.5 rounded-md border px-2 py-1 text-left text-[10px] ${selected.color?.lutName===lut.name?'border-teal-400 bg-teal-500/20 text-teal-100':'border-neutral-800 bg-neutral-900/60 text-neutral-300 hover:border-neutral-600'}`}>
              <span className="h-3 w-3 shrink-0 rounded-sm border border-white/20" style={{background:lut.swatch}}/>
              <span className="truncate">{lut.name}</span>
            </button>)}
          </div>
        </div>
      </div>
      <div className="space-y-2 rounded-lg border border-neutral-800/80 bg-neutral-950/50 p-2.5">
        <h4 className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">{ui('Tone & Color')}</h4>
        {([
          ['exposure','Exposure',clipColorBipolarRange,''],
          ['contrast','Contrast',clipColorBipolarRange,''],
          ['saturation','Saturation',clipColorBipolarRange,''],
          ['temperature','Temperature',clipColorBipolarRange,''],
          ['tint','Tint',clipColorBipolarRange,''],
          ['hue','Hue',clipHueRange,'°'],
        ] as const).map(([key,label,range,unit])=>{
          const val=selected.color?.[key]??0;
          return <label key={key} className="block text-[11px] text-neutral-300">
            <span className="flex justify-between"><span>{ui(label)}</span><span className="font-mono text-violet-200">{val>0&&range.min<0?`+${val}`:val}{unit}</span></span>
            <input aria-label={ui(label)} className="mt-0.5 w-full accent-violet-500" type="range" disabled={selected.locked} min={range.min} max={range.max} step={range.step} value={val} onDoubleClick={()=>{if(!selected.locked)applyColorPatch(selected,{[key]:0});}} onChange={e=>applyColorPatch(selected,{[key]:Number(e.target.value)})}/>
          </label>;
        })}
      </div>
      <div className="space-y-2 rounded-lg border border-neutral-800/80 bg-neutral-950/50 p-2.5">
        <h4 className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">{ui('Visual FX')}</h4>
        {([
          ['vignette','Vignette',clipColorPositiveRange,''],
          ['sharpen','Sharpen',clipColorPositiveRange,''],
          ['blur','Blur',clipBlurRange,'px'],
          ['grain','Film Grain',clipColorPositiveRange,''],
        ] as const).map(([key,label,range,unit])=>{
          const val=selected.color?.[key]??0;
          return <label key={key} className="block text-[11px] text-neutral-300">
            <span className="flex justify-between"><span>{ui(label)}</span><span className="font-mono text-violet-200">{val}{unit}</span></span>
            <input aria-label={ui(label)} className="mt-0.5 w-full accent-violet-500" type="range" disabled={selected.locked} min={range.min} max={range.max} step={range.step} value={val} onDoubleClick={()=>{if(!selected.locked)applyColorPatch(selected,{[key]:0});}} onChange={e=>applyColorPatch(selected,{[key]:Number(e.target.value)})}/>
          </label>;
        })}
      </div>
      {sequence.clips.length>1&&<button type="button" className={`${button} w-full justify-center`} aria-label={ui('Apply color to all clips')} onClick={()=>applyColorToAllV1(selected.color)}>{ui('Apply grade to all V1 clips')}</button>}
    </div>:<>
    {isVisualClip&&<div className="space-y-2.5 rounded-lg border border-neutral-800/80 bg-neutral-950/50 p-2.5">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">{ui('Clip Effects')}</h4>
        <button type="button" className={button} disabled={selected.locked||!hasClipEffects} aria-label={ui('Reset clip effects')} onClick={()=>patch(selected,{speed:1,flipX:false,flipY:false,scale:1,x:0,y:0,fadeIn:0,fadeOut:0,motion:undefined,keyframes:undefined,visualKeys:undefined,...Object.fromEntries(extraLanes.map(k=>[k,undefined]))})}>{ui('Reset')}</button>
      </div>
      {preview?.kind==='video'?<div className="space-y-2">
        <ClipValueSlider key={selected.id+'-speed'} label={ui('Clip speed')} value={clipSpeed(selected)} range={clipSpeedRange} centerNormal unit="×" disabled={selected.locked}
          onPreview={spd=>setSpeedPreview(spd===null?null:{clipId:selected.id,speed:spd})}
          onCommit={spd=>{
            setSpeedPreview(null);
            const res=applyClipSpeedWithRipple(sequence,selected.id,spd,rippleSpeed);
            const ok=commit(res.sequence);
            if(ok){
              setLibraryPreview(null);setPreviewMode('timeline');
              if(res.movedDownstream)setEditNotice(`Speed ${spd}× · rippled ${res.movedDownstream} downstream item(s) (${res.deltaSec>=0?'+':''}${res.deltaSec.toFixed(2)}s).`);
            }
            return ok;
          }}
          detail={speed=>`Timeline duration · ${clipDuration({...selected,speed},sequence.fps).toFixed(2)} s`}/>
        <div className="flex flex-wrap items-center gap-1">
          {[0.5,0.75,1,1.5,2].map(preset=><button key={preset} type="button" disabled={selected.locked} aria-pressed={Math.abs(clipSpeed(selected)-preset)<0.005}
            onClick={()=>{
              const res=applyClipSpeedWithRipple(sequence,selected.id,preset,rippleSpeed);
              if(commit(res.sequence)){setLibraryPreview(null);setPreviewMode('timeline');}
            }}
            className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${Math.abs(clipSpeed(selected)-preset)<0.005?'border-violet-400 bg-violet-500/25 text-violet-100':'border-neutral-800 bg-neutral-900 text-neutral-400 hover:text-neutral-200'}`}>
            {preset}×
          </button>)}
        </div>
        {selectedIndex>=0&&<div className="flex items-center justify-between gap-2 text-[11px] text-neutral-400" title={ui('Automatically shift downstream overlays, audio, and titles when speed changes clip duration')}>
          <span>{ui('Ripple downstream on speed')}</span>
          <ToggleSwitch label={ui('Ripple downstream on speed')} checked={rippleSpeed} onChange={setRippleSpeed}/>
        </div>}
      </div>:<p className="text-xs text-neutral-400">{ui('Timeline duration ·')} {clipDuration(selected,sequence.fps).toFixed(2)} {ui('s')}</p>}
      {preview?.kind==='video'&&<div className="border-t border-neutral-800/80 pt-2">
        {extendClipId===selected.id?(()=>{
          const extCtx=inspectExtendContext(sequence,selected.id,assets,logs);
          return extCtx?<ExtendClipPanel ctx={extCtx} projectId={projectId} revision={revision} ratio={sequence.ratio} logs={logs} onGenerate={onGenerate} onAssetsChanged={onAssetsChanged}
            onInsertExtended={(newAsset,dur)=>{
              const inserted=insertExtendedClipAfter(sequence,selected.id,newAsset,{durationSec:dur,ripple:true});
              if(commit(inserted.sequence)){
                setSelectedIds([inserted.insertedClipId]);
                seek(inserted.insertAtSec);
                setEditNotice(`Extended clip inserted (+${inserted.insertedDuration.toFixed(1)}s)${inserted.movedDownstream?` · rippled ${inserted.movedDownstream} downstream item(s)`:''}.`);
              }
            }}
            onClose={()=>setExtendClipId(null)}/>:null;
        })():<button type="button" disabled={selected.locked||!onGenerate} onClick={()=>setExtendClipId(selected.id)}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-violet-500/50 bg-violet-500/15 px-3 py-1.5 text-xs font-medium text-violet-100 hover:bg-violet-500/25 disabled:opacity-40"
          title={ui('Extend this clip seamlessly using original prompt context, native extend, or bridge to next shot')}>
          <Sparkles size={13}/>{ui('Extend Clip →')}
        </button>}
      </div>}
      <div className="grid grid-cols-2 gap-1.5">
        <button type="button" className={`${button} ${selected.flipX?'border-violet-400 bg-violet-500/20 text-violet-100':''}`} aria-label={ui('Flip horizontal')} aria-pressed={!!selected.flipX} disabled={selected.locked} onClick={()=>patch(selected,{flipX:!selected.flipX})}>{ui('↔ Flip H')}</button>
        <button type="button" className={`${button} ${selected.flipY?'border-violet-400 bg-violet-500/20 text-violet-100':''}`} aria-label={ui('Flip vertical')} aria-pressed={!!selected.flipY} disabled={selected.locked} onClick={()=>patch(selected,{flipY:!selected.flipY})}>{ui('↕ Flip V')}</button>
      </div>
      <div className="space-y-2 border-t border-neutral-800/80 pt-2">
        {(()=>{
          const timing=clipTimingAtPlayhead(selected);
          const curTransform=selected.keyframes?.length?clipTransformAt(selected,timing.relTime,timing.duration):
            {scale:selected.scale??1,x:selected.x??0,y:selected.y??0};
          const kfs=selected.keyframes?[...selected.keyframes].sort((a,b)=>a.time-b.time):[];
          const hasKfHere=kfs.some(k=>Math.abs(k.time-timing.relTime)<=0.5/sequence.fps);
          const prevKf=[...kfs].reverse().find(k=>k.time<timing.relTime-0.5/sequence.fps);
          const nextKf=kfs.find(k=>k.time>timing.relTime+0.5/sequence.fps);
          return <>
            <div className="flex items-center justify-between gap-1 text-xs">
              <span className="font-medium text-neutral-300">{ui('Transform')}</span>
              <div className="flex gap-1">
                <button type="button" className={`rounded border px-1.5 py-0.5 text-[10px] ${canvasEditMode?'border-violet-400 bg-violet-500/25 text-violet-100':'border-neutral-700/80 text-neutral-300 hover:bg-neutral-800'}`} onClick={()=>{setCanvasEditMode(v=>!v);seek(timing.offset+timing.relTime);}} title={ui('Drag & resize directly on monitor canvas')}><Move size={10} className="inline mr-0.5"/>{ui('Canvas')}</button>
                <button type="button" className="rounded border border-neutral-700/80 px-1.5 py-0.5 text-[10px] text-neutral-300 hover:bg-neutral-800" disabled={selected.locked} onClick={()=>commitClipTransform(selected,{scale:1,x:0,y:0})}>{ui('Fit')}</button>
                <button type="button" className="rounded border border-neutral-700/80 px-1.5 py-0.5 text-[10px] text-neutral-300 hover:bg-neutral-800" disabled={selected.locked} onClick={()=>commitClipTransform(selected,{scale:1.35,x:curTransform.x,y:curTransform.y})}>{ui('Fill')}</button>
              </div>
            </div>
            {stack&&<div className="space-y-1 rounded-lg bg-neutral-950 p-2 text-[11px]">
              <p className="break-words text-sky-300">{ui('Picture ·')} {sourceLabel(selected,stackRowsForClip)}</p>
              <p className="break-words text-amber-300">{ui('Audio ·')} {sourceLabel(selected,stackRowsForClip,true)}</p>
              <button type="button" disabled={stackLocked} className={button} onClick={beginTrial}>{ui('Audition…')}</button>
            </div>}
            {selectedIndex>=0&&sequence.clips.length>1&&<button type="button" className={button} onClick={()=>openReview({id:selected.id,side:selectedIndex?'In':'Out'})}>{ui('Compare cuts…')}</button>}
            {selectedIndex>0&&selectedIndex<sequence.clips.length-1&&preview?.kind==='video'&&<div className="space-y-1">
              <button type="button" className={button} disabled={stackLocked||bridgeNote?.busy} onClick={()=>void alignCuts(selected.id)}>{ui('Match both cuts')}</button>
              {(selected.gapBridge||bridgeNote?.id===selected.id)&&<div className="grid grid-cols-4 gap-1" aria-label={ui('Compare cuts')}>
                {['Prev tail','Start','End','Next head'].map((name,i)=>{
                  const time=timing.offset+(i>=2?timing.duration:0)-(i%2?0:1/sequence.fps);
                  return <button type="button" key={name} aria-label={ui('Compare') + ' '+name}
                    aria-pressed={Math.abs(monitorTime-time)<.5/sequence.fps}
                    className="min-h-8 rounded bg-neutral-800 text-[11px] hover:bg-neutral-700 aria-pressed:bg-violet-700"
                    onClick={()=>{player.current?.pause();setPlaying(false);seek(time,true);}}>{name}</button>;
                })}
              </div>}
              {bridgeNote?.id===selected.id&&<p role="status" className="text-xs text-amber-200">{bridgeNote.text}</p>}
            </div>}
            <ClipValueSlider key={selected.id+'-scale'} label={ui('Clip scale')} controls={diamond(selected,'scale')} value={curTransform.scale} range={clipScaleRange}
              displayScale={100} unit="%" disabled={selected.locked}
              onPreview={scale=>{
                if(scale===null){setTransformDraft(null);return;}
                showTransformFrame(selected);
                setTransformDraft({id:selected.id,...curTransform,scale});
              }}
              onCommit={scale=>{commitClipTransform(selected,{...curTransform,scale},'scale');return true;}}/>
            <div className="grid grid-cols-2 gap-2">
              <div className="text-[11px] text-neutral-400"><div className="flex items-center justify-between">{ui('Pan X (%)')} {diamond(selected,'x')}</div><input aria-label={ui('Position X')} className={`${field} mt-1 block w-full font-mono`} type="number" disabled={selected.locked} min={clipPanRange.min} max={clipPanRange.max} step={1} value={curTransform.x} onChange={e=>{const v=Number(e.target.value);if(Number.isFinite(v))commitClipTransform(selected,{scale:curTransform.scale,x:v,y:curTransform.y},'x');}}/>
                <input type="range" aria-label={ui('Pan X slider')} disabled={selected.locked} className="w-full h-6 accent-violet-500" min={-100} max={100} step={.5}
                  value={curTransform.x} onChange={e=>commitClipTransform(selected,{...curTransform,x:Number(e.target.value)},'x')}/>
              </div>
              <div className="text-[11px] text-neutral-400"><div className="flex items-center justify-between">{ui('Pan Y (%)')} {diamond(selected,'y')}</div><input aria-label={ui('Position Y')} className={`${field} mt-1 block w-full font-mono`} type="number" disabled={selected.locked} min={clipPanRange.min} max={clipPanRange.max} step={1} value={curTransform.y} onChange={e=>{const v=Number(e.target.value);if(Number.isFinite(v))commitClipTransform(selected,{scale:curTransform.scale,x:curTransform.x,y:v},'y');}}/>
                <input type="range" aria-label={ui('Pan Y slider')} disabled={selected.locked} className="w-full h-6 accent-violet-500" min={-100} max={100} step={.5}
                  value={curTransform.y} onChange={e=>commitClipTransform(selected,{...curTransform,y:Number(e.target.value)},'y')}/>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-1 rounded-md border border-neutral-800/80 bg-neutral-900/60 px-2 py-1.5 text-[11px]">
              <button type="button" disabled={selected.locked} onClick={()=>toggleKeyframeAtPlayhead(selected)} aria-label={ui('Toggle transform keyframe')} aria-pressed={hasKfHere}
                className={`rounded px-1.5 py-0.5 font-medium ${hasKfHere?'bg-amber-500/25 text-amber-200 ring-1 ring-amber-400/60':'bg-neutral-800 text-neutral-300 hover:text-white'}`}>
                ◆ {hasKfHere?ui('Remove here'):ui('Key all transforms')} {kfs.length?`(${kfs.length})`:''}
              </button>
              <div className="flex items-center gap-1">
                {kfs.length>0&&<>
                  <button type="button" className="rounded bg-neutral-800 px-1.5 py-0.5 text-[10px] text-neutral-300 disabled:opacity-35 hover:text-white" disabled={!prevKf} onClick={()=>{if(prevKf)seek(timing.offset+prevKf.time,true);}}>‹ ◆</button>
                  <button type="button" className="rounded bg-neutral-800 px-1.5 py-0.5 text-[10px] text-neutral-300 disabled:opacity-35 hover:text-white" disabled={!nextKf} onClick={()=>{if(nextKf)seek(timing.offset+nextKf.time,true);}}>◆ ›</button>
                  <button type="button" className="rounded px-1.5 py-0.5 text-[10px] text-rose-300 hover:bg-rose-500/15" disabled={selected.locked} onClick={()=>resetClipTransform(selected,true)}>{ui('Clear transform keys')}</button>
                </>}
              </div>
            </div>
          </>;
        })()}
        <details className="text-xs text-neutral-400"><summary>{ui('Keyframes')}</summary>{ui('◇ Add a key, move the playhead and change the value. Right-click ◆ for curves.')}</details>
        <button className={button} type="button" disabled={stackLocked} onClick={()=>openKeys({id:selected.id,lane:focusedLane??'scale',time:keyTime(selected)})}>{ui('Keyframe curves…')}</button>
        <GeometryControls clip={selected} time={keyTime(selected)} diamond={diamond} locked={stackLocked} overlay={!!selectedOverlay}
          change={(lane,value)=>{
            showTransformFrame(selected);setFocusedLane(lane);
            if(lane==='anchorX'||lane==='anchorY'){
              try{patch(selected,changeAnchor(selected,sequence,lane,keyTime(selected),value));}catch(e){setEditNotice((e as Error).message);}
            }else if(points(selected,lane).length)setLane(selected,lane,value);
            else patch(selected,{[lane]:value});
          }}/>
        {fadeFields(selected)}
        <div className="border-t border-neutral-800/80 pt-2">
          <label className="block text-[11px] text-neutral-400">
            {ui('Camera motion')}
            <select aria-label={ui('Camera motion')} title={selected.keyframes?.length?ui('Clear transform keys to use a motion preset'):undefined} className={`${field} mt-1 block w-full`} disabled={selected.locked||!!selected.keyframes?.length} value={selected.motion||'none'} onChange={e=>patch(selected,{motion:e.target.value==='none'?undefined:(e.target.value as ClipMotionType)})}>
              <option value="none">{ui('None (Static)')}</option>
              <option value="zoom-in">{ui('Zoom In (Ken Burns)')}</option>
              <option value="zoom-out">{ui('Zoom Out')}</option>
              <option value="pan-left">{ui('Pan Left')}</option>
              <option value="pan-right">{ui('Pan Right')}</option>
            </select>
          </label>
        </div>
        {selectedOverlay&&<div className="space-y-2 border-t border-neutral-800/80 pt-2">
          <div className="grid grid-cols-2 gap-2">
            <label className="text-[11px] text-neutral-400">{ui('Offset (s)')}<input aria-label={ui('Overlay offset')} className={`${field} mt-1 block w-full font-mono`} type="number" disabled={selectedOverlay.locked} min={0} step={0.1} value={selectedOverlay.offset} onChange={e=>{const v=Number(e.target.value);if(Number.isFinite(v))patch(selectedOverlay,{offset:Math.max(0,v)});}}/></label>
            <label className="text-[11px] text-neutral-400">{ui('Video track')}
              <select aria-label={ui('Video track')} className={`${field} mt-1 block w-full`} disabled={selectedOverlay.locked} value={overlayTrackIndex(selectedOverlay)} onChange={e=>{
                const tr=Number(e.target.value);
                commit({
                  ...sequence,
                  overlays:(sequence.overlays||[]).map(o=>o.id===selectedOverlay.id?{...o,track:tr}:o),
                  ...(tr>=0?{overlayTrackCount:Math.max(overlayTracks,tr+1)}:{underlayTrackCount:Math.max(underlayTracks,-tr)}),
                });
              }}>
                {Array.from({length:overlayTracks},(_,i)=>overlayTracks-1-i).map(t=><option key={t} value={t}>{videoTrackKey(t)}{t===0?' ' + ui('(B-Roll)'):''} {ui('(Above V1)')}</option>)}
                {Array.from({length:underlayTracks},(_,i)=>-(i+1)).map(t=><option key={t} value={t}>{videoTrackKey(t)} {ui('(Below V1)')}</option>)}
              </select>
            </label>
          </div>
          <button type="button" className={button} disabled={selectedOverlay.locked} onClick={()=>{
            const {offset:_o,track:_t,...asV1}=selectedOverlay;
            commit({...sequence,overlays:(sequence.overlays||[]).filter(o=>o.id!==selectedOverlay.id),clips:[...sequence.clips,asV1]});
          }}><Layers size={12}/>{ui('Move to V1')}</button>
        </div>}
        {selectedIndex>0&&<div className="space-y-2 border-t border-neutral-800/80 pt-2">
          <div className="flex items-center justify-between text-[11px] text-neutral-300">
            <span className="font-medium">{ui('Transition In')}</span>
            <span className="font-mono text-neutral-500">{selected.transitionIn?ui('{0}s', selected.transitionIn.duration.toFixed(1)):ui('Cut')}</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <select aria-label={ui('Transition type')} className={field} disabled={selected.locked} value={selected.transitionIn?.type||'none'} onChange={e=>{
              const val=e.target.value as ClipTransitionType;
              patch(selected,{transitionIn:val==='none'?undefined:{type:val,duration:selected.transitionIn?.duration??0.5}});
            }}>
              <option value="none">{ui('Cut (None)')}</option>
              <option value="crossfade">{ui('Crossfade')}</option>
              <option value="fadeblack">{ui('Dip to Black')}</option>
              <option value="fadewhite">{ui('Dip to White')}</option>
              <option value="wipeleft">{ui('Wipe Left')}</option>
              <option value="slideleft">{ui('Slide / Whip Left')}</option>
              <option value="slideright">{ui('Slide / Whip Right')}</option>
              <option value="zoomblur">{ui('Zoom Blur (Long Take)')}</option>
            </select>
            <input aria-label={ui('Transition duration')} className={`${field} font-mono`} type="number" disabled={selected.locked||!selected.transitionIn} min={0.1} max={3} step={0.1} value={selected.transitionIn?.duration??0.5} onChange={e=>{
              const v=Number(e.target.value);
              if(selected.transitionIn&&Number.isFinite(v))patch(selected,{transitionIn:{...selected.transitionIn,duration:Math.max(0.1,Math.min(3,v))}});
            }}/>
          </div>
        </div>}
        {selectedIndex>=0&&<div className="flex flex-wrap gap-1.5 pt-1">
          <button type="button" className={button} disabled={stackLocked} onClick={()=>moveOffV1(selected,selectionTiming.offset,0)}><Layers size={12}/>{ui('Move to V2')}</button>
          <button type="button" className={button} disabled={stackLocked} onClick={()=>moveOffV1(selected,selectionTiming.offset,-1)}><Layers size={12}/>{ui('Move Below (B1)')}</button>
          {selectedIndex>0&&selectedIndex<sequence.clips.length-1&&<button type="button" className={button+' text-violet-200'} disabled={stackLocked}
            title={ui('Keep the original disabled below V1 and open Fill Gap without generating')}
            onClick={()=>refitGap(selected.id)}>{ui('Lift & Fit Gap')}</button>}
          {selected.offset!==undefined&&<button type="button" className={button} disabled={selected.locked} onClick={()=>patch(selected,{offset:undefined})}>{ui('Close gap')}</button>}
        </div>}
      </div>
    </div>}
    {(preview?.kind!=='image')&&<div className="space-y-2 rounded-lg border border-neutral-800/80 bg-neutral-950/50 p-2.5">
      <div className="flex items-center justify-between gap-1">
        <h4 className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">{ui('Audio')}</h4>
        {canSound&&<button type="button" className={button} onClick={toggleSound}>{ui('Edit waveform…')}</button>}
      </div>
      <div className="flex items-center justify-between gap-1 text-xs">
        {ui('Clip gain · dB')}
        <div className="w-20"><SoundNumber name="Clip gain dB" value={selected.clipGainDb??0} min={-36} max={12} step={.1}
          disabled={editSpan(sequence,selected.id).locked} change={clipGainDb=>applyKeys(selected,{clipGainDb})}/></div>
      </div>
      <p className="text-[11px] text-neutral-400">{realtime?(sequence.audioMix?.normalizeLoudness?ui('Live mixer · Loudness applied on export'):ui('Live mixer · 48 kHz')):sequence.audioMix?.normalizeLoudness?ui('Rendered mix · Loudness normalization'):ui('Rendered or WebView audio')}</p>
      {selectedAudio&&<button className={button} type="button" disabled={selected.locked||sequence.trackStates?.[audioTrackKey(selectedAudio)]?.locked}
        onClick={()=>openKeys({id:selected.id,lane:focusedLane==='audioPan'?'audioPan':'volume',time:keyTime(selected)})}>{ui('Keyframe curves…')}</button>}
      <ClipValueSlider key={selected.id+'-volume'} label={ui('Clip volume')} controls={diamond(selected,'volume')} value={valueAt(selected,'volume',keyTime(selected))} range={clipVolumeRange} displayScale={100} unit="%" disabled={selected.locked} onPreview={realtime?volume=>setAudition(volume===null?null:{id:selected.id,volume}):undefined} onCommit={volume=>changeAudio(selected,'volume',volume)}/>
      <div className="text-xs text-neutral-200">{diamond(selected,'audioPan')} {ui('Pan')} <span className="float-right tabular-nums">{(()=>{const p=Math.round(valueAt(selected,'audioPan',keyTime(selected)));return p?Math.abs(p)+(p<0?' L':' R'):'Center';})()}</span>
        <input className="block w-full h-6 accent-violet-500" aria-label={ui('Audio pan')} type="range" min={-100} max={100} step={1} value={valueAt(selected,'audioPan',keyTime(selected))} disabled={selected.locked} onDoubleClick={()=>changeAudio(selected,'audioPan',0)} onChange={e=>changeAudio(selected,'audioPan',Number(e.target.value))}/>
      </div>
      {selected.volumeKeys?.length||selected.panKeys?.length?<button type="button" className={button} disabled={selected.locked} onClick={()=>patch(selected,{...editLane(selected,'volume',keyTime(selected),sequence.fps,'clear'),...editLane(selected,'audioPan',keyTime(selected),sequence.fps,'clear')})}>{ui('Clear audio keys')}</button>:null}
      <div className="space-y-1.5 border-t border-neutral-800/80 pt-2">
        <label className="block text-xs text-neutral-200">
          {ui('Pitch shift')}
          <span className="float-right font-mono tabular-nums text-violet-200">
            {(selected.pitchSemitones??0)===0?ui('0 st (Original)'):`${(selected.pitchSemitones??0)>0?'+':''}${selected.pitchSemitones} st`}
          </span>
          <input
            aria-label={ui('Audio pitch shift')}
            data-testid="audio-pitch-slider"
            className="mt-0.5 block h-6 w-full accent-violet-500"
            type="range"
            min={-12}
            max={12}
            step={0.5}
            value={selected.pitchSemitones??0}
            disabled={selected.locked}
            onDoubleClick={()=>{if(!selected.locked)patch(selected,{pitchSemitones:0});}}
            onChange={e=>patch(selected,{pitchSemitones:Number(e.target.value)})}
          />
        </label>
        <div className="flex flex-wrap items-center gap-1">
          {[-12,-5,-2,0,2,5,12].map(st=><button key={st} type="button" disabled={selected.locked} aria-pressed={(selected.pitchSemitones??0)===st}
            onClick={()=>patch(selected,{pitchSemitones:st})}
            className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${(selected.pitchSemitones??0)===st?'border-violet-400 bg-violet-500/25 text-violet-100':'border-neutral-800 bg-neutral-900 text-neutral-400 hover:text-neutral-200'}`}>
            {st>0?`+${st}`:st}st
          </button>)}
        </div>
      </div>
      {isVisualClip&&<div className="space-y-2 pt-1">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="text-neutral-300">{ui('Mute clip')}</span>
          <ToggleSwitch label={ui('Mute clip')} disabled={selected.locked} checked={!!selected.muted} onChange={muted=>patch(selected,{muted})}/>
        </div>
        {preview?.kind==='video'&&<div className="grid grid-cols-1 gap-1.5 border-t border-neutral-800/80 pt-2">
          <button type="button" className={button} disabled={Boolean(mvToolBusy)||selected.locked} aria-label={ui('Extract audio')} onClick={()=>void extractAudioForClip(selected,preview)}>
            <Music size={12}/>{mvToolBusy==='Extracting audio…'?ui('Extracting…'):ui('Extract audio to Audio track')}
          </button>
          <button type="button" className={button} disabled={Boolean(mvToolBusy)||!sequence.audio.length||selected.locked} aria-label={ui('Sync clip to master audio')} title={sequence.audio.length?ui('Align clip to A1 Music using audio correlation'):ui('Add master music to A1 first')} onClick={()=>void syncClipToMaster(selected,preview)}>
            <Sparkles size={12}/>{mvToolBusy==='Syncing audio to master…'?ui('Syncing…'):ui('Sync to A1 Music (B-Roll)')}
          </button>
        </div>}
      </div>}
      {selectedAudio&&<>
        <div className="space-y-1.5 border-t border-neutral-800/80 pt-2">
          <ClipValueSlider
            key={selectedAudio.id+'-audio-speed'}
            label={ui('Audio speed')}
            value={clipSpeed(selectedAudio)}
            range={clipSpeedRange}
            centerNormal
            unit="×"
            disabled={selectedAudio.locked}
            onCommit={spd=>patch(selectedAudio,{speed:spd})}
            detail={spd=>`Timeline duration · ${clipDuration({...selectedAudio,speed:spd},sequence.fps).toFixed(2)} s`}
          />
          <div className="flex flex-wrap items-center gap-1">
            {[0.5,0.75,1,1.5,2].map(preset=><button key={preset} type="button" disabled={selectedAudio.locked} aria-pressed={Math.abs(clipSpeed(selectedAudio)-preset)<0.005}
              onClick={()=>patch(selectedAudio,{speed:preset})}
              className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${Math.abs(clipSpeed(selectedAudio)-preset)<0.005?'border-violet-400 bg-violet-500/25 text-violet-100':'border-neutral-800 bg-neutral-900 text-neutral-400 hover:text-neutral-200'}`}>
              {preset}×
            </button>)}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 pt-1">
          <label className="text-[11px] text-neutral-400">{ui('Offset (s)')}<input className={`${field} mt-1 block w-full font-mono select-text`} type="number" min={0} step={0.1} value={selectedAudio.offset} onChange={e=>commit({...sequence,audio:sequence.audio.map(c=>c.id===selected.id?{...c,offset:Math.max(0,Number(e.target.value))}:c)})}/></label>
          <label className="text-[11px] text-neutral-400">{ui('Track')}<select aria-label={ui('Audio track')} className={`${field} mt-1 block w-full`} value={audioTrackIndex(selectedAudio)} onChange={e=>commit({...sequence,audio:sequence.audio.map(c=>c.id===selected.id?{...c,track:Number(e.target.value)}:c)})}>{Array.from({length:trackCount},(_,i)=><option key={i} value={i}>A{i+1}{i===0?' ' + ui('(Master)'):''}</option>)}</select></label>
        </div>
        <label className="block text-[11px] text-neutral-400">
          {ui('Audio EQ')}
          <select aria-label={ui('Audio EQ')} className={`${field} mt-1 block w-full`} value={selectedAudio.eqPreset||'flat'} onChange={e=>patch(selectedAudio,{eqPreset:e.target.value as AudioEqPreset})}>
            <option value="flat">{ui('Flat (Original)')}</option>
            <option value="voice">{ui('Voice Clarity')}</option>
            <option value="bass">{ui('Warm Bass')}</option>
            <option value="radio">{ui('Radio / Lo-Fi')}</option>
          </select>
        </label>
        {fadeFields(selectedAudio,Math.max(0.01,clipDuration(selectedAudio,sequence.fps)),0.001)}
        <div className="flex items-center justify-between gap-2 pt-1 text-xs"><span>{ui('Mute')}</span><ToggleSwitch label={ui('Mute')} checked={!!selectedAudio.muted} onChange={muted=>patch(selectedAudio,{muted})}/></div>
        {preview&&<button type="button" className={`${button} w-full justify-center`} disabled={Boolean(mvToolBusy)} aria-label={ui('Detect beats')} onClick={()=>void detectBeatsForAudio(selectedAudio,preview)}>
          <Flag size={12}/>{mvToolBusy==='Detecting beats…'?ui('Detecting beats…'):ui('Detect beats → Markers')}
        </button>}
      </>}
    </div>}
    <div className="space-y-2 rounded-lg border border-neutral-800/80 bg-neutral-950/50 p-2.5">
      <h4 className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">{ui('Trim & Timing')}</h4>
      <div className="grid grid-cols-2 gap-2">{trimFields(selected)}</div>
      {(['start','end'] as const).map(edge=><label key={edge} className="block text-xs text-neutral-300">{ui('Trim')} {edge}<input aria-label={ui('Trim {0} of {1}', edge, preview?.name||'clip')} className="mt-1 w-full accent-violet-500" disabled={selected.locked} type="range" step={clipSpeed(selected)/sequence.fps}
        min={edge==='start'?0:selected.start+clipSpeed(selected)/sequence.fps} max={edge==='start'?Math.max(0,selected.end-clipSpeed(selected)/sequence.fps):preview?.metadata.duration||selected.end} value={selected[edge]}
        onChange={event=>patch(selected,trimClip(selected,edge,Number(event.target.value),preview?.metadata.duration||selected.end,sequence.fps))}/></label>)}
      {selectedIndex>0&&preview?.kind==='video'&&(()=>{const matchedLayer=matched.layers.find(l=>l.clip.id===selected.id);const autoPct=matchedLayer?.autoScale&&Math.abs(matchedLayer.autoScale-1)>0.0005?Math.round(matchedLayer.autoScale*1000)/10:null;return <div className="space-y-1.5 border-t border-neutral-800/80 pt-2 text-xs"><div className="flex items-center justify-between gap-2"><span className="text-neutral-300">{ui('Auto Match Previous Clip')}</span><ToggleSwitch label={ui('Auto Match Previous Clip')} disabled={selected.locked} checked={selected.matchPrevious!==false} onChange={matchPrevious=>patch(selected,{matchPrevious})}/></div><div className="flex items-center gap-1.5"><button type="button" data-testid="match-seam-now-btn" disabled={matchingSeam||selected.locked} onClick={()=>void runManualSeamMatch(selectedIndex)} className="inline-flex min-h-7 flex-1 items-center justify-center gap-1 rounded-md border border-teal-500/50 bg-teal-500/15 px-2 py-1 text-[11px] font-medium text-teal-100 hover:bg-teal-500/30 disabled:opacity-40">{matchingSeam?ui('Matching seam…'):ui('Match Seam Now (Auto-Zoom)')}</button></div><span className="block text-[11px] text-neutral-500">{seamMatchNote||(autoPct!==null?ui('Live auto-scale matched: {0}% (seam aligned with previous clip).', autoPct):ui('Compares cut frames (up to ±25%) and zooms the wider clip IN so neither clip gets black borders.'))}</span></div>;})()}
    </div>
    {!selectedAudio&&preview&&(preview.kind==='video'||preview.kind==='image')&&(()=>{
      const u=selected.upscale;
      const activeJob=upscaleJobs[selected.id];
      const srcH=clipSourceShortSide(preview);
      const origAsset=u?assets.find(a=>a.id===u.originalAssetId):undefined;
      const upAsset=u?assets.find(a=>a.id===u.upscaledAssetId):undefined;
      const canCompare=Boolean(u&&origAsset&&upAsset);
      const batchPlan=activeSelectedSet.size>1?planBatchUpscale(sequence,assets,activeSelectedSet,upscaleTarget,upscaleVideoModel):null;
      const singleEst=estimateSingleUpscaleCost(preview,upscaleTarget,upscaleVideoModel);
      const totalPendingCount=countPendingUpscales(sequence);
      return <div data-testid="clip-upscale-card" className="space-y-2 rounded-lg border border-emerald-500/25 bg-emerald-950/15 p-2.5 text-xs">
        <div className="flex items-center justify-between gap-2">
          <h4 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-300"><Sparkles size={12}/>{ui('AI Upscale')}</h4>
          <span className="rounded bg-neutral-900 px-1.5 py-0.5 font-mono text-[10px] text-neutral-300">{batchPlan&&batchPlan.selectedClipCount>1?ui('{0} selected', batchPlan.selectedClipCount):(srcH?`${srcH}p`:ui('Unknown'))}</span>
        </div>
        <label className="block text-[10px] text-neutral-400">
          {ui('Video Upscale Model')}
          <select aria-label={ui('Video upscale model')} value={upscaleVideoModel} onChange={e=>setUpscaleVideoModel(e.target.value as VideoUpscaleModelId)} className={`${field} mt-1 block w-full text-[11px]`}>
            <option value="video/upscale">{ui('Kie Video Upscaler (1.5–6 cr/s · Fast)')}</option>
            <option value="topaz/video-upscale">{ui('Topaz Video Upscale (8–14 cr/s · Pro)')}</option>
          </select>
        </label>
        <div className="grid grid-cols-3 gap-1" role="group" aria-label={ui('Upscale target resolution')}>
          {(['1080p','1440p','2160p'] as const).map(res=><button key={res} type="button" aria-pressed={upscaleTarget===res} onClick={()=>setUpscaleTarget(res)}
            className={`rounded border px-1.5 py-1 text-[11px] font-medium ${upscaleTarget===res?'border-emerald-400 bg-emerald-500/25 text-emerald-100':'border-neutral-700 bg-neutral-900/70 text-neutral-300 hover:border-neutral-600'}`}>{resolutionLabel(res)}</button>)}
        </div>
        {batchPlan&&batchPlan.selectedClipCount>1?(
          <div data-testid="batch-upscale-box" className="space-y-1.5 rounded-md border border-emerald-500/35 bg-neutral-950/70 p-2 text-[11px]">
            <div className="flex items-center justify-between gap-1 text-emerald-200">
              <span className="font-semibold">{ui('Batch ·')} {batchPlan.uniqueItems.length} {batchPlan.uniqueItems.length===1?ui('unique file'):ui('unique files')}</span>
              <span className="font-mono text-[10px] text-neutral-300">{batchPlan.totalVideoSec.toFixed(1)}{ui('s')}{batchPlan.imageCount?' ' + ui('+ {0} img', batchPlan.imageCount):''}</span>
            </div>
            {batchPlan.uniqueItems.length>0?(
              <>
                <div className="flex items-center justify-between text-[10px] text-neutral-300">
                  <span>{ui('Estimated cost:')}</span>
                  <span className="font-mono font-semibold text-amber-200">~{batchPlan.estimatedCredits} {ui('cr ($')}{batchPlan.estimatedUsd.toFixed(2)}){batchPlan.unknownCostCount?` +${batchPlan.unknownCostCount}?`:''}</span>
                </div>
                <div className="flex items-center justify-between text-[10px] text-neutral-400">
                  <span>{ui('Est. background time:')}</span>
                  <span className="font-mono">~{batchPlan.estimatedMinutesLow}–{batchPlan.estimatedMinutesHigh} {ui('min')}</span>
                </div>
                {batchPlan.skippedAlreadyAtTarget>0&&<p className="text-[10px] text-neutral-500">{ui('Skipping')} {batchPlan.skippedAlreadyAtTarget} {ui('clip(s) already ≥')} {resolutionLabel(upscaleTarget)}.</p>}
                <button type="button" data-testid="batch-upscale-start-btn" disabled={!onGenerate}
                  onClick={()=>startBatchUpscale(activeSelectedSet)}
                  className="inline-flex w-full items-center justify-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 font-semibold text-white hover:bg-emerald-500 disabled:opacity-40">
                  <Sparkles size={12}/>{ui('Batch Upscale')} {batchPlan.uniqueItems.length} {batchPlan.uniqueItems.length===1?ui('File'):ui('Files')} → {resolutionLabel(upscaleTarget)}
                </button>
              </>
            ):(
              <p className="text-[10px] text-emerald-300/90">{ui('All selected clips are already at or above')} {resolutionLabel(upscaleTarget)}.</p>
            )}
          </div>
        ):(
          <>
            {u?.status==='approved'&&<div className="flex items-center justify-between rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2 py-1 text-[11px] text-emerald-200">
              <span>{ui('Approved ·')} {resolutionLabel(u.resolution)} ✨</span>
              <span className="font-mono text-[10px] text-emerald-300/80">{u.model.split('/').pop()}</span>
            </div>}
            {u?.status==='pending'&&<div className="rounded-md border border-cyan-400/50 bg-cyan-500/15 px-2 py-1 text-[11px] text-cyan-100">
              {ui('Ready to review (')}{resolutionLabel(u.resolution)}{ui('). Compare before replacing.')}
            </div>}
            {u?.status==='reverted'&&<div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[11px] text-amber-200">
              {ui('Reverted to original ·')} {resolutionLabel(u.resolution)} {ui('cached')}
            </div>}
            {activeJob?.status==='upscaling'&&<div className="rounded-md border border-amber-400/40 bg-amber-500/10 px-2 py-1 text-[11px] text-amber-200 animate-pulse">
              {ui('Upscaling to')} {resolutionLabel(activeJob.resolution)}…
            </div>}
            {activeJob?.status==='failed'&&<div className="rounded-md border border-red-500/40 bg-red-500/10 px-2 py-1 text-[11px] text-red-200">
              {activeJob.error||ui('Upscale failed')}
            </div>}
            <div className="flex items-center justify-between text-[10px] text-neutral-400">
              <span>{preview.kind==='video'&&singleEst.durationSec>0?ui('Source {0}s', singleEst.durationSec.toFixed(1)):preview.kind==='image'?ui('Still image'):ui('Duration unprobed')}</span>
              <span className="font-mono text-amber-200">{singleEst.credits!=null?ui('~{0} cr (${1})', singleEst.credits, (singleEst.usd??singleEst.credits*0.005).toFixed(2)):ui('Cost on submit')}</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" data-testid="clip-upscale-btn" disabled={!onGenerate||selected.locked||activeJob?.status==='upscaling'}
                onClick={()=>void startClipUpscale(selected,preview,upscaleTarget)}
                className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 font-semibold text-white hover:bg-emerald-500 disabled:opacity-40">
                <Sparkles size={12}/>{activeJob?.status==='upscaling'?ui('Upscaling…'):ui('Upscale → {0}', resolutionLabel(upscaleTarget))}
              </button>
              {canCompare&&<button type="button" data-testid="clip-compare-wipe-btn"
                onClick={()=>{player.current?.pause();setPlaying(false);setCompareClipId(selected.id);}}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-cyan-400/60 bg-cyan-500/15 px-2.5 py-1.5 font-medium text-cyan-100 hover:bg-cyan-500/25">
                {ui('Compare Wipe')}
              </button>}
            </div>
            {u?.status==='pending'&&<div className="flex gap-1.5">
              <button type="button" data-testid="clip-approve-upscale-btn" onClick={()=>{commit(approveClipUpscale(sequence,selected.id));setCompareClipId(null);setEditNotice(`Approved ${resolutionLabel(u.resolution)} upscale on timeline.`);}}
                className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-600 px-2 py-1 font-semibold text-white hover:bg-emerald-500">{ui('Approve & Replace')}</button>
              <button type="button" data-testid="clip-discard-upscale-btn" onClick={()=>{commit(discardClipUpscale(sequence,selected.id));setCompareClipId(null);}}
                className="inline-flex items-center justify-center rounded-lg border border-neutral-700 bg-neutral-800 px-2 py-1 text-neutral-300 hover:text-white">{ui('Discard')}</button>
            </div>}
            {u?.status==='approved'&&<button type="button" data-testid="clip-rollback-upscale-btn" onClick={()=>{commit(revertClipUpscale(sequence,selected.id));setCompareClipId(null);setEditNotice('Rolled back clip to original resolution.');}}
              className="inline-flex w-full items-center justify-center gap-1 rounded-lg border border-amber-500/50 bg-amber-500/15 px-2 py-1 font-medium text-amber-200 hover:bg-amber-500/25">
              {ui('Rollback to Original')}
            </button>}
            {u?.status==='reverted'&&<div className="flex gap-1.5">
              <button type="button" data-testid="clip-reapply-upscale-btn" onClick={()=>{commit(reapplyClipUpscale(sequence,selected.id));setEditNotice(`Re-applied cached ${resolutionLabel(u.resolution)} upscale.`);}}
                className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-emerald-400/60 bg-emerald-500/20 px-2 py-1 font-medium text-emerald-100 hover:bg-emerald-500/30">
                {ui('Re-apply')} {resolutionLabel(u.resolution)} {ui('(Cached)')}
              </button>
              <button type="button" onClick={()=>{commit(discardClipUpscale(sequence,selected.id));setCompareClipId(null);}}
                className="inline-flex items-center justify-center rounded-lg border border-neutral-700 bg-neutral-800 px-2 py-1 text-neutral-300 hover:text-white">{ui('Clear')}</button>
            </div>}
          </>
        )}
        {totalPendingCount>1&&<button type="button" data-testid="approve-all-upscales-btn"
          onClick={()=>{
            const res=approveAllPendingUpscales(sequence);
            if(res.approvedCount>0&&commit(res.sequence)){
              setCompareClipId(null);
              setEditNotice(`Approved & replaced ${res.approvedCount} upscaled clips on timeline (originals kept for rollback).`);
            }
          }}
          className="inline-flex w-full items-center justify-center gap-1 rounded-lg border border-cyan-400/50 bg-cyan-500/20 px-2 py-1 text-[11px] font-semibold text-cyan-100 hover:bg-cyan-500/30">
          {ui('Approve All Pending (')}{totalPendingCount})
        </button>}
      </div>;
    })()}
    <div className="rounded-lg border border-neutral-800/80 bg-neutral-950/50 p-2.5">{sourceDetails}</div>
    <div className="flex flex-wrap gap-1.5">{selectedIndex>=0&&<><button type="button" className={button} disabled={selectedIndex===0} onClick={()=>move(selectedIndex,-1)} aria-label={ui('Move clip up')}>↑</button><button type="button" className={button} disabled={selectedIndex===sequence.clips.length-1} onClick={()=>move(selectedIndex,1)} aria-label={ui('Move clip down')}>↓</button><button type="button" className={button} onClick={()=>seek(sequenceLayout(sequence.clips,sequence.fps)[selectedIndex].offset)}>{ui('Go to start')}</button></>}
      <button type="button" className={`${button} ml-auto border-red-500/30 text-red-300 hover:bg-red-500/15`} disabled={selected.locked} onClick={remove}>{ui('Remove')}</button>
    </div>
    </>}
  </aside>;
  const adjustmentInspector=selectedAdjustment&&<aside aria-label={ui('Adjustment layer details')} data-testid="adjustment-inspector" className="studio-scroll h-full min-h-0 space-y-2.5 overflow-y-auto rounded-xl border border-teal-500/35 bg-neutral-900/60 p-3 text-xs">
    <div className="flex items-center justify-between gap-2">
      <h3 className="flex items-center gap-1.5 truncate text-sm font-semibold text-teal-200"><Palette size={13}/>{ui('Adjustment Layer')}</h3>
      <button type="button" className={button} onClick={()=>patchAdjustment(selectedAdjustment.id,{locked:!selectedAdjustment.locked})}>{selectedAdjustment.locked?ui('Unlock'):ui('Lock')}</button>
    </div>
    <div className="space-y-2 rounded-lg border border-neutral-800/80 bg-neutral-950/50 p-2.5">
      <label className="block text-[11px] text-neutral-400">{ui('Name')}<input className={`${field} mt-1 block w-full`} disabled={selectedAdjustment.locked} value={selectedAdjustment.name} onChange={e=>patchAdjustment(selectedAdjustment.id,{name:e.target.value})}/></label>
      <div className="grid grid-cols-2 gap-1.5">
        <label className="text-[11px] text-neutral-400">{ui('Offset (s)')}<input className={`${field} mt-1 block w-full font-mono`} type="number" disabled={selectedAdjustment.locked} min={0} step={0.5} value={selectedAdjustment.offset} onChange={e=>{const v=Number(e.target.value);if(Number.isFinite(v))patchAdjustment(selectedAdjustment.id,{offset:Math.max(0,v)});}}/></label>
        <label className="text-[11px] text-neutral-400">{ui('Duration (s)')}<input className={`${field} mt-1 block w-full font-mono`} type="number" disabled={selectedAdjustment.locked} min={0.5} max={600} step={0.5} value={selectedAdjustment.duration} onChange={e=>{const v=Number(e.target.value);if(Number.isFinite(v))patchAdjustment(selectedAdjustment.id,{duration:Math.max(0.5,Math.min(600,v))});}}/></label>
      </div>
      <label className="block text-[11px] text-neutral-300">
        <span className="flex justify-between"><span>{ui('Intensity')}</span><span className="font-mono text-teal-200">{Math.round((selectedAdjustment.opacity??1)*100)}%</span></span>
        <input type="range" className="mt-0.5 w-full accent-teal-400" disabled={selectedAdjustment.locked} min={0} max={1} step={0.05} value={selectedAdjustment.opacity??1} onChange={e=>patchAdjustment(selectedAdjustment.id,{opacity:Number(e.target.value)})}/>
      </label>
      <div className="flex items-center justify-between pt-1 text-[11px]">
        <span className="font-medium text-neutral-300">{ui('LUTs & .cube')}</span>
        <label className="cursor-pointer rounded border border-teal-500/40 bg-teal-500/15 px-1.5 py-0.5 text-[10px] font-medium text-teal-200 hover:bg-teal-500/25">
          {ui('Import .cube')}
          <input type="file" accept=".cube,.CUBE,text/plain" disabled={selectedAdjustment.locked} className="hidden" onChange={e=>{const f=e.target.files?.[0];if(f)void handleCubeLutUpload(f,c=>patchAdjustment(selectedAdjustment.id,{name:c.lutName||selectedAdjustment.name,color:c}));e.target.value='';}}/>
        </label>
      </div>
      <div className="grid grid-cols-2 gap-1">
        {BUILTIN_FILM_LUTS.map(lut=><button key={lut.id} type="button" disabled={selectedAdjustment.locked} onClick={()=>patchAdjustment(selectedAdjustment.id,{name:lut.name,color:{...lut.color}})}
          className={`flex items-center gap-1.5 rounded-md border px-2 py-1 text-left text-[10px] ${selectedAdjustment.color?.lutName===lut.name?'border-teal-400 bg-teal-500/20 text-teal-100':'border-neutral-800 bg-neutral-900/60 text-neutral-300 hover:border-neutral-600'}`}>
          <span className="h-3 w-3 shrink-0 rounded-sm border border-white/20" style={{background:lut.swatch}}/>
          <span className="truncate">{lut.name}</span>
        </button>)}
      </div>
      <div className="grid grid-cols-2 gap-1 pt-1">
        {COLOR_PRESETS.slice(1,7).map(p=><button key={p.id} type="button" disabled={selectedAdjustment.locked} onClick={()=>patchAdjustment(selectedAdjustment.id,{color:{...p.values}})}
          className={`flex items-center gap-1.5 rounded-md border px-2 py-1 text-left text-[10px] ${selectedAdjustment.color?.preset===p.id?'border-violet-400 bg-violet-500/20 text-violet-100':'border-neutral-800 bg-neutral-900/60 text-neutral-300 hover:border-neutral-600'}`}>
          <span className="h-3 w-3 shrink-0 rounded-sm border border-white/20" style={{background:p.swatch}}/>
          <span className="truncate">{p.name}</span>
        </button>)}
      </div>
    </div>
    <div className="flex gap-1.5">
      <button type="button" className={button} onClick={()=>{const dup={...selectedAdjustment,id:createLocalId(),locked:false,offset:selectedAdjustment.offset+selectedAdjustment.duration};if(commit({...sequence,adjustments:[...(sequence.adjustments||[]),dup]}))setSelectedAdjId(dup.id);}}><Copy size={12}/>{ui('Duplicate')}</button>
      <button type="button" className={`${button} ml-auto border-red-500/30 text-red-300 hover:bg-red-500/15`} disabled={selectedAdjustment.locked} onClick={()=>removeAdjustment(selectedAdjustment.id)}>{ui('Remove')}</button>
    </div>
  </aside>;

  const titleInspector=selectedTitle&&<aside aria-label={ui('Clip inspector')} data-testid="title-inspector" className="studio-scroll h-full min-h-0 min-w-0 space-y-2.5 overflow-y-auto rounded-xl border border-neutral-800/90 bg-neutral-900/60 p-3">
    <div className="flex items-center justify-between gap-2 border-b border-neutral-800 pb-2">
      <h3 className="flex items-center gap-1.5 truncate text-sm font-semibold text-amber-200"><Type size={14}/>{ui('Title & Lyrics')}</h3>
      <button type="button" className="rounded p-1 text-neutral-400 hover:bg-neutral-800 hover:text-white" data-tip="" aria-label={ui('Close clip inspector')} onClick={()=>setInspectorOpen(false)}>×</button>
    </div>
    <div className="space-y-2.5 rounded-lg border border-neutral-800/80 bg-neutral-950/50 p-2.5">
      <label className="block text-[11px] text-neutral-400">
        {ui('Text (Thai / English)')}
        <textarea aria-label={ui('Title text')} rows={2} className={`${field} mt-1 block w-full text-xs`} disabled={selectedTitle.locked} value={selectedTitle.text} onChange={e=>{if(e.target.value.trim())patchTitle(selectedTitle.id,{text:e.target.value});}}/>
      </label>
      <div>
        <span className="text-[11px] text-neutral-400">{ui('Style')}</span>
        <div className="mt-1 grid grid-cols-2 gap-1.5">
          {TITLE_STYLES.map(style=><button key={style} type="button" disabled={selectedTitle.locked} onClick={()=>patchTitle(selectedTitle.id,{style})}
            className={`rounded-md border px-2 py-1 text-[11px] font-medium capitalize ${selectedTitle.style===style?'border-amber-400 bg-amber-500/20 text-amber-100':'border-neutral-800 bg-neutral-900/70 text-neutral-300 hover:border-neutral-600'}`}>{style.replace('-',' ')}</button>)}
        </div>
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        <label className="text-[11px] text-neutral-400">{ui('Offset')}<input aria-label={ui('Title offset')} className={`${field} mt-1 block w-full font-mono`} type="number" disabled={selectedTitle.locked} min={0} step={0.1} value={selectedTitle.offset} onChange={e=>{const v=Number(e.target.value);if(Number.isFinite(v))patchTitle(selectedTitle.id,{offset:Math.max(0,v)});}}/></label>
        <label className="text-[11px] text-neutral-400">{ui('Dur (s)')}<input aria-label={ui('Title duration')} className={`${field} mt-1 block w-full font-mono`} type="number" disabled={selectedTitle.locked} min={0.1} max={600} step={0.1} value={selectedTitle.duration} onChange={e=>{const v=Number(e.target.value);if(Number.isFinite(v))patchTitle(selectedTitle.id,{duration:Math.max(0.1,Math.min(600,v))});}}/></label>
        <label className="text-[11px] text-neutral-400">{ui('Size')}<input aria-label={ui('Title font size')} className={`${field} mt-1 block w-full font-mono`} type="number" disabled={selectedTitle.locked} min={16} max={120} step={2} value={selectedTitle.fontSize??36} onChange={e=>{const v=Number(e.target.value);if(Number.isFinite(v))patchTitle(selectedTitle.id,{fontSize:Math.max(16,Math.min(120,v))});}}/></label>
      </div>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] text-neutral-400">{ui('Color')}</span>
        <div className="flex items-center gap-1.5">
          {['#ffffff','#fde047','#38bdf8','#f472b6','#a78bfa'].map(hex=><button key={hex} type="button" aria-label={ui('Title color {0}', hex)} disabled={selectedTitle.locked} onClick={()=>patchTitle(selectedTitle.id,{color:hex})}
            className={`h-5 w-5 rounded-full border ${(selectedTitle.color||'#ffffff').toLowerCase()===hex?'border-white ring-2 ring-amber-400':'border-neutral-600'}`} style={{backgroundColor:hex}}/>)}
        </div>
      </div>
      <label className="block text-[11px] text-neutral-300">
        <span className="flex justify-between"><span>{ui('Backdrop opacity')}</span><span className="font-mono text-amber-200">{Math.round((selectedTitle.bgOpacity??0.65)*100)}%</span></span>
        <input aria-label={ui('Title background opacity')} className="mt-0.5 w-full accent-amber-400" type="range" disabled={selectedTitle.locked} min={0} max={1} step={0.05} value={selectedTitle.bgOpacity??0.65} onChange={e=>patchTitle(selectedTitle.id,{bgOpacity:Number(e.target.value)})}/>
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-[11px] text-neutral-400">X (%)<input aria-label={ui('Title X')} className={`${field} mt-1 block w-full font-mono`} type="number" disabled={selectedTitle.locked} min={-50} max={50} step={1} value={selectedTitle.x??0} onChange={e=>{const v=Number(e.target.value);if(Number.isFinite(v))patchTitle(selectedTitle.id,{x:Math.max(-50,Math.min(50,v))});}}/></label>
        <label className="text-[11px] text-neutral-400">Y (%)<input aria-label={ui('Title Y')} className={`${field} mt-1 block w-full font-mono`} type="number" disabled={selectedTitle.locked} min={-50} max={50} step={1} value={selectedTitle.y??0} onChange={e=>{const v=Number(e.target.value);if(Number.isFinite(v))patchTitle(selectedTitle.id,{y:Math.max(-50,Math.min(50,v))});}}/></label>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-[11px] text-neutral-400">{ui('Fade in (s)')}<input aria-label={ui('Title fade in')} className={`${field} mt-1 block w-full font-mono`} type="number" disabled={selectedTitle.locked} min={0} max={5} step={0.1} value={selectedTitle.fadeIn??0} onChange={e=>{const v=Number(e.target.value);if(Number.isFinite(v))patchTitle(selectedTitle.id,{fadeIn:Math.max(0,Math.min(5,v))});}}/></label>
        <label className="text-[11px] text-neutral-400">{ui('Fade out (s)')}<input aria-label={ui('Title fade out')} className={`${field} mt-1 block w-full font-mono`} type="number" disabled={selectedTitle.locked} min={0} max={5} step={0.1} value={selectedTitle.fadeOut??0} onChange={e=>{const v=Number(e.target.value);if(Number.isFinite(v))patchTitle(selectedTitle.id,{fadeOut:Math.max(0,Math.min(5,v))});}}/></label>
      </div>
    </div>
    <div className="flex flex-wrap gap-1.5">
      <button type="button" className={button} onClick={downloadSrt}><Download size={12}/>{ui('Export .SRT')}</button>
      <button type="button" className={button} onClick={()=>{
        const copyT:SequenceTitle={...selectedTitle,id:createLocalId(),locked:false,offset:selectedTitle.offset+selectedTitle.duration};
        if(commit({...sequence,titles:[...(sequence.titles||[]),copyT]}))selectTitle(copyT.id);
      }}><Copy size={12}/>{ui('Duplicate')}</button>
      <button type="button" className={`${button} ml-auto border-red-500/30 text-red-300 hover:bg-red-500/15`} disabled={selectedTitle.locked} onClick={()=>removeTitle(selectedTitle.id)}>{ui('Remove')}</button>
    </div>
  </aside>;

  function markRange(side:'markIn'|'markOut'){
    const q=Math.round(playhead*sequence.fps)/sequence.fps;
    if(side==='markIn'){
      setInPoint(q);
      if(outPoint!==null&&outPoint<=q)setOutPoint(null);
      setEditNotice(`Marked In at ${timelineTimecode(q,sequence.fps)}${shortcuts.markOut.length?' · Mark Out with '+shortcutText(shortcuts.markOut):''}.`);
    }else{
      setOutPoint(q);
      if(inPoint!==null&&inPoint>=q)setInPoint(null);
      setEditNotice(`Marked Out at ${timelineTimecode(q,sequence.fps)} (looping I–O range).`);
    }
  }
  const stepFrame=(n:number)=>{
    stopShuttle();player.current?.pause();setPlaying(false);seek(playhead+n/sequence.fps,true);
  };
  const runningPreview=playing||guidePlaying;
  const agentPlay=()=>{stopShuttle();void playTimeline();};
  const [motionDraft,setMotionDraft]=useState<MotionDraft>();
  const motionAvailable=!!(editorActive&&shortcutsActive&&onMotionSaved&&onFlushSave&&sequenceId&&!shooting&&
    !exporting&&!review&&!trial&&!libraryPreview&&!sessionPanel&&!editingStack&&!previewFullscreen);
  const motion=React.useMemo(()=>motionAvailable&&!runningPreview?
    motionContext(sequence,primaryId,playhead):undefined,[motionAvailable,runningPreview,sequence,primaryId,playhead]);
  const openMotion=(initial?:MotionCue[],id?:string)=>{
    const context=id?motionContext(sequence,id,playhead):motion;
    if(!motionAvailable||!context||motionDraft)return;
    stopSessionPlayback();stopShuttle();setContextMenu(null);setCanvasEditMode(false);
    setMotionDraft({source:sequence,context,initial});
  };
  const changeMode=(next:boolean)=>{
    if(next&&!shooting&&sessionVisual?.bundle)directBundle(sessionVisual.id);
    else if(next&&!shooting&&chosenTake)openBundle(chosenTake.takeId);
    else switchMode(next);
  };
  const toggleLibrary=()=>{
    setMonitorFocus(false);
    const next = !showBin;
    if (compactShooting) { setCompactBinOpen(next); return; }
    setLibraryOpen(next);
    try { localStorage.setItem('mediakie-editor-library-collapsed', next ? '0' : '1'); } catch {}
  };
  const aiGenVisible=showSidePanel&&!sessionPanel&&!editingStack&&!libraryPreview&&!trial&&!review&&
    (shooting?showDirector&&!returnToGenerator:inspectorOpen&&rightPanelMode==='ai-gen');
  const toggleAiGen=()=>{
    setMonitorFocus(false);
    setSessionPanel(undefined);
    setExpanded(false);
    if(shooting){
      setDirectorOpen(!aiGenVisible);
      returnToGenerator?.show();
    }else{
      setInspectorOpen(!aiGenVisible);
      setRightPanelMode('ai-gen');
    }
  };
  const editorActions:EditorActions={
    fullscreen:{label:previewFullscreen?'Exit full screen preview':'Full screen preview',run:togglePreviewFullscreen},
    ...(!previewFullscreen&&{
      aiGen:{label:aiGenVisible?'Hide AI Gen':'Show AI Gen',run:toggleAiGen},
      switchMode:{label:shooting?'Switch to Editing':'Switch to Shooting',run:()=>changeMode(!shooting)},
      toggleLibrary:{label:showBin?'Hide Project Library':'Show Project Library',run:toggleLibrary},
      fitTimeline:{run:fitTimeline},
      ...(!shooting&&{timelineAgent:{run:()=>setAgentOpen(true)}}),
    }),
  };
  const actionsAvailable=editorActive&&shortcutsActive&&!navigationOpen&&!trial&&!review&&!exporting&&!libraryPreview&&!motionDraft&&!agentOpen;
  useEditorMenu(actionsAvailable?editorActions:undefined);
  useAgentTools(editorActive?{
    priority:3,area:shooting?'Shooting':'Editing',
    ...(motion&&!motionDraft&&{motion:{request:motion.request,preview:openMotion}}),
    label:runningPreview?ui('Playing'):timelineTimecode(playhead,sequence.fps),
    summary:runningPreview?'':[timelineTimecode(playhead,sequence.fps),sequence.fps+' fps',
      ui('{0} clips',allClips.length),ui('{0} selected',validSelectedIds.length+refs.selectionCount)].join(' · '),
    revision:[sequenceId,sequence,shooting,opened,refs.selectionKey,selectedIds,selectedGapId,runningPreview,
      runningPreview?undefined:playhead,inPoint,outPoint,agentOpen,previewFullscreen,zoom],
    blocked:!!(exporting||review||trial||libraryPreview||!shortcutsActive),
    actions:runningPreview?{play:agentPlay}:{
      fitTimeline,markIn:()=>markRange('markIn'),markOut:()=>markRange('markOut'),
      ...(duration>0&&{play:agentPlay,start:()=>seek(0,true),end:()=>seek(duration,true),
        previousFrame:()=>stepFrame(-1),nextFrame:()=>stepFrame(1)}),
      zoomIn:()=>changeZoom(zoom*1.25),zoomOut:()=>changeZoom(zoom*.8),
      ...(!shooting&&!agentOpen&&{coPilot:()=>setAgentOpen(true)}),
      ...(!editingVersion&&{marker:()=>addMarkerAt(playhead)}),
      ...(activeHistory.past.length>0&&{undo:()=>{stopShuttle();undo();}}),
      ...(shooting&&refs.referenceActions),
      ...((validSelectedIds.length>0||refs.selectionCount>0)&&{clearSelection:()=>{if(shooting)refs.clear();clearSelection();}}),
      switchMode:()=>switchMode(!shooting),goEditing:()=>switchMode(false),goShooting:()=>switchMode(true),
    },
  }:undefined);
  useLayoutEffect(()=>{
    shortcutHandler.current=(event)=>{
      const target=event.target instanceof Element?event.target:document.activeElement;
      if(!editorActive||navigationOpen||document.querySelector('[data-testid="timeline-track-menu"]'))return;
      if(target?.closest('[data-audio-volume]')&&
        (['Delete','Backspace','Escape','Enter','Home','End'].includes(event.key)||
          event.key.startsWith('Arrow')&&!event.metaKey&&!event.ctrlKey))return;
      // A source preview may cover a previous timeline selection. Delete must
      // never navigate away or remove that hidden clip, even over its prompt.
      if(shortcutsActive && libraryPreview && !event.isComposing && isDeleteKey(event) && !isWritableText(target)){
        event.preventDefault();event.stopPropagation();return;
      }
      const isEditableText=Boolean(target?.closest('textarea,input:not([type="range"]):not([type="button"]):not([type="checkbox"]):not([type="radio"]),[contenteditable]:not([contenteditable="false"]),[role="textbox"],[role="combobox"],[role="dialog"]'));
      const isSelect=Boolean(target?.closest('select'));
      if(!shortcutsActive||event.defaultPrevented||event.isComposing||event.key==='Process'||event.keyCode===229||
        Array.from(document.querySelectorAll('[aria-modal="true"], dialog[open]')).some(dialog=>!dialog.closest('[hidden]')&&dialog.getClientRects().length>0)||
        isEditableText||(isSelect&&event.key!=='Backspace'&&event.key!=='Delete'))return;
      if(isSelect&&(event.key==='Backspace'||event.key==='Delete')){event.preventDefault();event.stopPropagation();return;}
      if(target?.closest('[data-testid="sound-lane"],[data-testid="sound-edit-panel"],[data-testid="track-mixer"]')&&
        (['Backspace','Delete','Enter',' '].includes(event.key)||event.key.startsWith('Arrow')))return;
      if(shooting&&event.key===' '&&target?.closest('button'))return;
      if(event.key===' '&&target?.closest('[data-take-lane],aside[data-ui-role="take-comping"] button'))return;
      if(event.key==='Escape'&&trial){event.preventDefault();endTrial();return;}
      if(event.key==='Escape'&&review){event.preventDefault();closeReview();return;}
      if(event.key==='Escape'&&previewSettingsOpen){event.preventDefault();event.stopPropagation();setPreviewSettingsOpen(false);previewSettingsButton.current?.focus();return;}
      if(event.key==='Escape'&&previewFullscreen){event.preventDefault();event.stopPropagation();exitPreviewFullscreen();return;}
      if(event.key==='Escape'&&monitorFocus){event.preventDefault();event.stopPropagation();setMonitorFocus(false);return;}
      if(event.key==='Escape'){if(shooting)refs.clear();clearSelection();return;}
      const command=editorShortcut(event,shortcuts);
      if(!command||command==='duplicateRegion'||(shooting&&command==='timelineAgent'))return;
      if(!actionsAvailable&&['aiGen','switchMode','toggleLibrary'].includes(command))return;
      if(libraryPreview&&command==='remove'){event.preventDefault();event.stopPropagation();return;}
      const nudging=command.startsWith('nudge');
      if(shooting&&(command==='link'||command==='unlink')){
        event.preventDefault();event.stopPropagation();
        if(!event.repeat)(command==='link'?refs.bundle:refs.ungroup)();
        return;
      }
      if(shooting&&(nudging||['toggleClip','matchFrame','previousCut','nextCut'].includes(command)))return;
      if((nudging||command==='previousCut'||command==='nextCut')&&target?.closest('input[type="range"]:not([data-ui-role="timeline-playhead"]),[role="slider"],[role="separator"]'))return;
      if(previewFullscreen&&!['fullscreen','play','previousFrame','nextFrame','previousTenFrames','nextTenFrames','shuttleBack','shuttlePause','shuttleForward'].includes(command))return;
      if(shooting&&['split','remove','copy','paste','cut','rippleTrimHead','rippleTrimTail'].includes(command)){
        if(command==='split'||command==='remove'){
          event.preventDefault();event.stopPropagation();
          if(!event.repeat)(command==='split'?refs.split:refs.remove)();
        }else if(command==='cut'||command==='rippleTrimHead'||command==='rippleTrimTail'){
          event.preventDefault();event.stopPropagation();
        }
        return;
      }
      const stepping=command==='previousFrame'||command==='nextFrame'||command==='previousTenFrames'||command==='nextTenFrames';
      if(stepping&&target?.closest('input[type="range"]:not([data-ui-role="timeline-playhead"]),[role="slider"],[role="separator"],[data-trim-handle]'))return;
      event.preventDefault();event.stopPropagation();
      const zooming=command==='zoomIn'||command==='zoomOut'||command==='tallerTracks'||command==='shorterTracks';
      if(event.repeat&&!stepping&&!zooming&&!nudging)return;
      switch(command){
        case 'link':linkSelected();break;
        case 'unlink':unlinkSelected();break;
        case 'aiGen':case 'switchMode':case 'toggleLibrary':
        case 'timelineAgent':case 'fitTimeline':case 'fullscreen':
          editorActions[command]?.run();break;
        case 'matchFrame':if(isVisualClip)matchFrame();break;
        case 'nextCut':case 'previousCut':
          seek(adjacentCut(sequence,playhead,command==='nextCut'?1:-1),true);break;
        case 'nudgeForward':case 'nudgeBack':case 'nudgeForwardTen':case 'nudgeBackTen':{
          const n=(command.startsWith('nudgeForward')?1:-1)*(command.endsWith('Ten')?10:1);
          if(selected){
            try{commit(nudgeClips(sequence,validSelectedIds,n),true);}catch(err){setEditNotice((err as Error).message);}
          }else seek(playhead+n/sequence.fps,true);
          break;
        }
        case 'tallerTracks':case 'shorterTracks':trackHeight.step(command==='tallerTracks'?1:-1);break;
        case 'zoomIn':case 'zoomOut':changeZoom(zoom*(command==='zoomIn'?1.25:0.8));break;
        case 'play':agentPlay();break;
        case 'shuttleBack':stepShuttle(-1);break;
        case 'shuttlePause':stopShuttle();player.current?.pause();setPlaying(false);break;
        case 'shuttleForward':stepShuttle(1);break;
        case 'rippleTrimHead':runRippleTrim('head');break;
        case 'rippleTrimTail':runRippleTrim('tail');break;
        case 'markIn':case 'markOut':markRange(command);break;
        case 'clearInOut':
          setInPoint(null);setOutPoint(null);
          setEditNotice('Cleared In / Out range.');
          break;
        case 'undo':stopShuttle();undo();break;
        case 'redo':stopShuttle();undo(true);break;
        case 'split':stopShuttle();split();break;
        case 'marker':addMarkerAt(playhead);break;
        case 'copy':copy();break;
        case 'cut':if(selected&&!selected.locked){copy();remove();}break;
        case 'paste':paste();break;
        case 'toggleClip':toggleClips();break;
        case 'remove':stopShuttle();remove();break;
        case 'previousFrame':case 'nextFrame':
          stepFrame(command==='previousFrame'?-1:1);break;
        case 'previousTenFrames':case 'nextTenFrames':
          stepFrame(command==='previousTenFrames'?-10:10);break;
      }
    };
  });
  useEffect(()=>{
    if(!shortcutsActive)return;
    const handle=(event:KeyboardEvent)=>shortcutHandler.current(event);
    window.addEventListener('keydown',handle,true);
    return()=>window.removeEventListener('keydown',handle,true);
  },[shortcutsActive]);

  const isPlayingTimeline = guideMonitor?guidePlaying:playing && !libraryPreview && previewMode === 'timeline' && (direct||readyPreview);

  const headerControls = (
    <div ref={headerControlsRef} className="flex items-center gap-1 text-xs">
      <div className="relative">
        <button
          type="button"
          aria-expanded={outputOpen}
          title={ui('Output format (Aspect ratio, Resolution, FPS)')}
          onClick={() => { setOutputOpen(v => !v); setMoreOpen(false); }}
          className={`${button} h-7 px-2`}
        >
          <Sliders size={12} className="text-violet-300" />
          <span className="sr-only">{ui('Output · MP4 output ·')} </span>
          <span className="output-label font-mono text-[11px]">{sequence.frameSize?sequence.frameSize.width+'×'+sequence.frameSize.height:sequence.resolution} · {sequence.fps} fps · {projectRatioLabel(sequence.ratio)}</span>
        </button>
        <div data-monitor-popup className={outputOpen ? 'production-output absolute right-0 top-full z-40 mt-1.5 grid w-80 max-w-[94vw] max-h-[calc(100vh-100px)] overflow-y-auto gap-2.5 rounded-xl border border-neutral-700 bg-neutral-900 p-3 shadow-2xl' : 'hidden'}>
          <ProjectFormatControls sequence={sequence} onChange={commit}/>
          <label className="text-xs text-neutral-300">FPS <select className={`${field} mt-1 w-full`} value={sequence.fps} onChange={e=>{
            const fps=Number(e.target.value) as Sequence['fps'];
            if(!sequence.shooting){commit({...sequence,fps});return;}
            const converted=convertPlan(plan,fps);
            if(!validPlan(converted,fps,assets)){alert(ui('Frame conversion would lose a reference or exceed a source boundary. Adjust the region first.'));return;}
            if(confirm(ui('Convert reference boundaries from') + ' '+sequence.fps+' ' + ui('to') + ' '+fps+' ' + ui('fps? Times round to the nearest frame.')))commit({...sequence,fps,shooting:converted});
          }}>
            {timelineRates.map(value=><option key={value}>{value}</option>)}
          </select></label>
          {!!(cadence.conforming||cadence.unknown)&&<p className="text-xs leading-5 text-neutral-400">
            {cadence.rates.length>0&&<>{ui('Source')} {cadence.rates.join(' / ')} fps → {sequence.fps} fps. </>}
            {cadence.conforming>0&&<>{ui('Frame sampling on')} {cadence.conforming} {cadence.conforming===1?ui('clip'):ui('clips')}. </>}
            {cadence.unknown>0&&<>{ui('FPS unknown for')} {cadence.unknown} {cadence.unknown===1?ui('clip'):ui('clips')}. </>}
            {cadence.suggested&&cadence.suggested!==sequence.fps&&<>{ui('Suggested target')} {cadence.suggested} {ui('fps. Check cuts after changing FPS.')}</>}
          </p>}
          <div className="space-y-2 border-t border-neutral-800 pt-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-neutral-300">{ui('Auto-duck music (A1)')}</span>
              <ToggleSwitch label={ui('Auto-duck music')} checked={!!sequence.audioMix?.duckMusicUnderVoice} onChange={v=>commit({...sequence,audioMix:{...(sequence.audioMix||{}),duckMusicUnderVoice:v}})}/>
            </div>
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-neutral-300">{ui('Master loudness (-14 LUFS)')}{realtime?' ' + ui('· Export only'):''}</span>
              <ToggleSwitch label={ui('Master loudness')} checked={!!sequence.audioMix?.normalizeLoudness} onChange={v=>commit({...sequence,audioMix:{...(sequence.audioMix||{}),normalizeLoudness:v}})}/>
            </div>
            <button type="button" className={`${button} w-full justify-center`} disabled={!(sequence.titles?.length)} aria-label={ui('Export SRT captions')} onClick={()=>{downloadSrt();setOutputOpen(false);}}>
              <Download size={12}/>{ui('Export .SRT captions (')}{sequence.titles?.length??0})
            </button>
          </div>
        </div>
      </div>

      <button
        type="button"
        className={`inline-flex h-7 w-7 items-center justify-center rounded-lg border transition-colors ${showBin ? 'border-violet-500/40 bg-violet-500/15 text-violet-200' : 'border-neutral-700/80 bg-neutral-900/80 text-neutral-400 hover:bg-neutral-800 hover:text-neutral-100'}`}
        data-editor-panel="library"
        aria-label={showBin ? ui('Hide Project Library') : ui('Show Project Library')}
        {...shortcutHint(shortcuts.toggleLibrary,showBin ? ui('Hide Project Library') : ui('Show Project Library'))}
        aria-expanded={showBin}
        aria-controls={`sequence-library-${projectId}`}
        onClick={toggleLibrary}
      >
        <PanelLeft size={14} />
      </button>

      <button
        type="button"
        data-testid="toggle-ai-gen-panel" hidden={shooting}
        aria-label={ui('Toggle AI Generate panel')}
        aria-pressed={aiGenVisible}
        {...shortcutHint(shortcuts.aiGen,ui('Toggle AI Generate panel'))}
        onClick={toggleAiGen}
        className={`relative inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-xs font-medium transition-colors ${aiGenVisible ? 'border-violet-400 bg-violet-600 text-white' : 'border-neutral-700/80 bg-neutral-900/80 text-violet-200 hover:bg-neutral-800'}`}
      >
        <Sparkles size={13} />
        <span className="ai-gen-label hidden xl:inline">{ui('AI Gen')}</span>
        {aiGenJobs.some(j => j.status === 'generating') && (
          <span className="absolute -right-1 -top-1.5 min-w-3.5 rounded-full bg-amber-400 px-0.5 text-center text-[10px] font-bold leading-3.5 text-neutral-950">
            {aiGenJobs.filter(j => j.status === 'generating').length}
          </span>
        )}
      </button>

      <button
        type="button"
        className={`inline-flex h-7 w-7 items-center justify-center rounded-lg border transition-colors ${showSidePanel && (showDirector || rightPanelMode === 'inspector') ? 'border-violet-500/40 bg-violet-500/15 text-violet-200' : 'border-neutral-700/80 bg-neutral-900/80 text-neutral-400 hover:bg-neutral-800 hover:text-neutral-100'}`}
        data-editor-panel="inspector"
        aria-label={ui('Details')}
        {...(showDirector?shortcutHint(shortcuts.aiGen,ui('Shooting controls')):{title:ui('Clip details inspector')})}
        aria-expanded={showDirector?showSidePanel:!monitorFocus && inspectorOpen && rightPanelMode === 'inspector'}
        onClick={() => {
          if (showDirector) { setDirectorOpen(!showSidePanel); setMonitorFocus(false); return; }
          if (monitorFocus) { setMonitorFocus(false); setInspectorOpen(true); setRightPanelMode('inspector');return; }
          if (rightPanelMode === 'ai-gen') { setRightPanelMode('inspector'); setInspectorOpen(true); }
          else setInspectorOpen(v => !v);
        }}
      >
        <PanelRight size={14} />
      </button>

      <div className="relative">
        <button
          type="button"
          className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-neutral-700/80 bg-neutral-900/80 text-neutral-300 hover:bg-neutral-800 hover:text-white"
          aria-label={ui('Editor options')}
          title={ui('Shortcuts & Reset layout')}
          aria-expanded={moreOpen}
          onClick={() => { setMoreOpen(v => !v); setOutputOpen(false); }}
        >
          <MoreHorizontal size={14} />
        </button>
        <div data-monitor-popup className={moreOpen ? 'shortcut-popover absolute right-0 top-full z-40 mt-1.5 flex max-h-[calc(100dvh-70px)] w-80 flex-col gap-2.5 rounded-xl border border-neutral-700 bg-neutral-900 p-3 shadow-2xl' : 'hidden'}>
          <div className="flex items-center justify-between border-b border-neutral-800 pb-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-200"><Keyboard size={13} className="text-violet-300"/>{ui('Shortcuts')}</span>
            <button type="button" className={button} title={ui('Restore default panel sizes')} onClick={() => { setPanelPrefs(defaultEditorLayout); setMoreOpen(false); }}>
              <RotateCcw size={12} />{ui('Reset layout')}
            </button>
          </div>
          {workshopInput&&<button type="button" className={button+' min-h-9 w-full shrink-0 justify-center text-teal-200'}
            data-testid="editor-open-workshop" onClick={openWorkshopSource}>
            {ui('Open in Workshop')} · {workshopInput.origin==='cue'?ui('Audio'):workshopInput.origin==='v1'?ui('Timeline V1'):ui('Original clip')}
          </button>}
          <ShortcutGuide value={shortcuts}/>
          {onOpenShortcuts&&<button type="button" className={button+' min-h-9 w-full shrink-0 justify-center text-violet-300'}
            onClick={()=>{setMoreOpen(false);onOpenShortcuts();}}>{ui('Customize shortcuts…')}</button>}
        </div>
      </div>
    </div>
  );

  return <div ref={editorRoot} tabIndex={0} data-editor={shooting?'shooting':'editing'} data-focus={monitorFocus} aria-label={ui('Video editing workspace')} data-stacked={panelLayout.stacked} className="ed-workbench flex min-h-0 flex-1 min-w-0 flex-col gap-2 outline-none">
    {hybridOpen&&editorActive&&hybridHost&&studio&&<React.Suspense fallback={<span role="status">{ui('Loading…')}</span>}>
      <HybridStudio {...hybridHost} projectId={projectId} assets={assets} studio={studio} sequenceId={sequenceId??'main'}
        fromTake={typeof hybridOpen==='object'?hybridOpen:undefined}
        time={playhead} generate={onGenerate} close={()=>setHybridOpen(false)}
        openEdit={(clip,frame)=>{
          setSelectedIds([clip]);setPlayhead(frame/sequence.fps);setHybridOpen(false);switchMode(false);
          if(timelineScroll.current)timelineScroll.current.scrollLeft=Math.max(0,frame/sequence.fps*zoom-50);
        }}/>
    </React.Suspense>}
    {cameraOpen&&editorActive&&shooting&&onCameraTake&&<CameraDesk project={projectId} sequenceId={sequenceId??'main'} time={playhead}
      assets={assets} sequence={sequence} close={()=>setCameraOpen(false)}
      direct={hybridHost&&studio?(item,intent)=>{setCameraOpen(false);setHybridOpen({item,intent});}:undefined}
      save={async(action)=>{
        const asset=await onCameraTake(action);
        if(action.kind!=='receive')return asset;
        setBinScope('session');setSceneBinCategory('all');setSourceFilter('all');setQuery('');setKind('all');
        return asset;
      }}
      apply={async(asset,mode)=>{
        const current=latestSequenceRef.current;
        const edit=useCameraTake(current,sequenceId??'main',asset,mode,assets);
        if(!latestCommitRef.current(edit.sequence,true,'camera'))throw Error('Check the source and track timing.');
        if(onFlushSave&&!await onFlushSave())throw Error('Check the project save before leaving the editor.');
        setOpened(undefined);setSelectedGapId(null);setExpanded(false);setLibraryPreview(null);
        setSelectedIds(edit.id?[edit.id]:[]);switchMode(mode!=='original'&&mode!=='conform');
        setPlayhead(edit.frame/current.fps);setCameraOpen(false);
        if(timelineScroll.current)timelineScroll.current.scrollLeft=Math.max(0,edit.frame/current.fps*zoom-50);
      }}/>}
    {motionDraft&&<React.Suspense fallback={<span role="status">{ui('Loading Motion…')}</span>}>
      <MotionDialog {...motionDraft} studio={studio} projectId={projectId} sequenceId={sequenceId} assets={assets} picture={playback}
        stale={!motionAvailable||JSON.stringify(motionDraft.source)!==signature}
        flush={onFlushSave} close={()=>setMotionDraft(undefined)}
        done={({library,clipId})=>{
          setMotionDraft(undefined);
          onMotionSaved(library,motionDraft.source);
          const placed=library.studio.sequence.overlays.find(o=>o.id===clipId);
          setSelectedGapId(null);setSelectedIds([clipId]);setPreviewMode('timeline');
          if(placed)seek(placed.offset,true);
        }}/>
    </React.Suspense>}
    {browseTimeline&&editorActive&&<MediaSourcePicker projectId={projectId} title={ui('Add media to timeline')} kind="timeline"
      onClose={()=>setBrowseTimeline(false)}
      onChoose={(_,asset)=>{
        if(!asset)return;
        setBrowseTimeline(false);
        if('originProjectId' in asset)void addSharedAt(asset as SharedAsset);
        else void addAt(asset);
      }}/>}
    {inspectSource&&libraryPreview&&<AssetPreviewModal framePrompt={frameActions} projectId={projectId} asset={libraryPreview} assets={sharedPreview?sharedMatches:matches}
      onSelectAsset={asset=>{matchTime.current=undefined;setLibraryPreview(asset);setPreviewError('');}} onClose={()=>setInspectSource(false)}
      originLabel={sharedPreview?(libraryPreview as SharedAsset).originProjectName:'This project'}
      renderActions={()=><button type="button" className={button} disabled={binBusy} onClick={addSource}>
        <Plus size={15}/>{shooting?ui('Add reference'):ui('Add to timeline')}
      </button>}/>}
    {!previewFullscreen&&(headerSlot ? createPortal(headerControls, headerSlot) : (
      <div ref={editorToolbar} className="flex shrink-0 flex-wrap items-center justify-between gap-1.5 rounded-lg border border-neutral-800/80 bg-neutral-900/50 px-2 py-1 text-xs">
        {headerControls}
      </div>
    ))}

    {/* Persistent Background Batch Upscale Progress Bar */}
    {!previewFullscreen && upscaleBatch.length > 0 && (() => {
      const total = upscaleBatch.length;
      const readyN = upscaleBatch.filter(i => i.status === 'ready').length;
      const runningN = upscaleBatch.filter(i => i.status === 'upscaling').length;
      const queuedN = upscaleBatch.filter(i => i.status === 'queued').length;
      const failedN = upscaleBatch.filter(i => i.status === 'failed').length;
      const doneN = readyN + failedN + upscaleBatch.filter(i => i.status === 'canceled').length;
      const pct = Math.round((doneN / Math.max(1, total)) * 100);
      const pendingTimelineN = countPendingUpscales(sequence);
      const activeNames = upscaleBatch.filter(i => i.status === 'upscaling').map(i => i.assetName).join(', ');
      const mm = String(Math.floor(upscaleBatchElapsedSec / 60)).padStart(2, '0');
      const ss = String(upscaleBatchElapsedSec % 60).padStart(2, '0');
      return (
        <div data-testid="batch-upscale-progress-bar" role="status" className="flex shrink-0 flex-wrap items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-950/30 px-3 py-1.5 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-200">
            {runningN > 0 && <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />}
            <Sparkles size={12} className="text-emerald-300" />
            {ui('Batch Upscale ·')} {doneN}/{total} ({pct}%)
          </span>
          <div className="h-2 w-32 overflow-hidden rounded-full bg-neutral-800 sm:w-44" aria-hidden="true">
            <div className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-cyan-400 transition-[width] duration-300" style={{ width: `${Math.max(runningN > 0 ? 5 : 0, pct)}%` }} />
          </div>
          <span className="font-mono text-[10px] text-neutral-300">
            {runningN > 0 ? ui('{0} upscaling', runningN) : ''}{queuedN > 0 ? ui('{0}{1} queued', runningN > 0 ? ' · ' : '', queuedN) : ''}{readyN > 0 ? ui('{0}{1} ready', runningN + queuedN > 0 ? ' · ' : '', readyN) : ''}{failedN > 0 ? ' ' + ui('· {0} failed', failedN) : ''}
          </span>
          {activeNames && <span className="max-w-[200px] truncate text-[10px] text-emerald-300/80" title={activeNames}>{activeNames}</span>}
          <span className="font-mono text-[10px] tabular-nums text-neutral-400">{mm}:{ss}</span>
          <div className="ml-auto flex items-center gap-1.5">
            {pendingTimelineN > 0 && (
              <button type="button" onClick={() => {
                const res = approveAllPendingUpscales(sequence);
                if (res.approvedCount > 0 && commit(res.sequence)) {
                  setCompareClipId(null);
                  setEditNotice(`Approved & replaced ${res.approvedCount} upscaled clips on timeline.`);
                }
              }} className="rounded-md bg-emerald-600 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-emerald-500">
                {ui('Approve All Ready (')}{pendingTimelineN})
              </button>
            )}
            {failedN > 0 && (
              <button type="button" onClick={() => {
                setUpscaleBatch(old => old.map(i => i.status === 'failed' ? { ...i, status: 'queued', requestId: undefined, error: undefined } : i));
                setUpscaleBatchStartedAt(old => old ?? Date.now());
              }} className="rounded-md border border-amber-500/50 bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-200 hover:bg-amber-500/25">
                {ui('Retry Failed (')}{failedN})
              </button>
            )}
            {queuedN > 0 && (
              <button type="button" onClick={() => {
                setUpscaleBatch(old => old.map(i => i.status === 'queued' ? { ...i, status: 'canceled' } : i));
              }} className="rounded-md border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[11px] font-medium text-rose-200 hover:bg-rose-500/25">
                {ui('Cancel Queued (')}{queuedN})
              </button>
            )}
            {!batchActiveRunning && (
              <button type="button" onClick={() => { setUpscaleBatch([]); setUpscaleBatchStartedAt(null); setUpscaleBatchElapsedSec(0); }} className="rounded px-1.5 py-0.5 text-[11px] text-neutral-400 hover:bg-neutral-800 hover:text-white">
                {ui('Dismiss')}
              </button>
            )}
          </div>
        </div>
      );
    })()}

    {/* Upper 3-Pane NLE Studio: Media Bin | Preview + Transport | Inspector */}
    <div data-testid="editor-top-panels" className={panelLayout.stacked?'flex min-w-0 flex-col gap-2':'flex min-w-0 items-stretch'} style={panelLayout.stacked?undefined:{height:panelLayout.upperHeight}}>
    {!previewFullscreen&&showBin&&<aside id={`sequence-library-${projectId}`} data-testid="editor-library-panel"
      onDragOver={e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault();}}
      onDrop={e=>{if(e.dataTransfer.files.length){e.preventDefault();void importFilesToBin(e.dataTransfer.files);}}}
      className="ed-library flex min-h-0 min-w-0 shrink-0 flex-col gap-2 overflow-x-hidden overflow-y-auto rounded-xl border border-neutral-800/90 bg-neutral-900/60 p-2.5" style={panelLayout.stacked?{maxHeight:300}:{width:panelLayout.libraryWidth}}>
      <div className="ed-library-head flex shrink-0 items-center justify-between gap-1.5">
        <h3 className="min-w-0 text-xs font-semibold text-neutral-300">
          {shooting?(binScope==='session'?ui('Scene Bin'):ui('Library')):
            <button type="button" aria-label={ui('Browse timeline assets')} title={ui('Browse all media and add to timeline')}
              className="inline-flex min-h-7 max-w-full items-center gap-1 rounded-md px-1 text-violet-200 hover:bg-violet-500/15"
              disabled={binBusy} onClick={()=>{stopSessionPlayback();sourceVideoRef.current?.pause();setBrowseTimeline(true);}}>
              <Maximize2 size={14} className="shrink-0"/><span className="truncate">{panelLayout.libraryWidth<250?ui('Library'):ui('Project Library')}</span>
            </button>}
        </h3>
        <div className="flex items-center gap-1">
          <input ref={binUploadRef} type="file" multiple accept=".png,.jpg,.jpeg,.webp,.gif,.mp4,.mov,.webm,.mp3,.wav,.ogg,.flac,.m4a" className="hidden" onChange={e=>void importFilesToBin(e.target.files)}/>
          <input ref={binFolderRef} type="file" multiple {...({webkitdirectory:'',directory:''} as React.InputHTMLAttributes<HTMLInputElement>)} className="hidden" onChange={e=>void importFilesToBin(e.target.files)}/>
          <button type="button" disabled={binBusy} aria-label={ui('Import files from Finder')} title={ui('Import files from Finder')} onClick={()=>binUploadRef.current?.click()} className="inline-flex items-center gap-1 rounded-md bg-violet-600/20 px-2 py-1 text-[11px] font-medium text-violet-200 hover:bg-violet-600/35 disabled:opacity-40"><Upload size={15}/><span>{ui('Import')}</span></button>
          <button type="button" disabled={binBusy} aria-label={ui('Import folder')} title={ui('Import external folder of media')} onClick={()=>binFolderRef.current?.click()} className="inline-flex items-center gap-1 rounded-md border border-neutral-700/80 bg-neutral-800/70 px-1.5 py-1 text-[11px] font-medium text-neutral-200 hover:bg-neutral-800 disabled:opacity-40"><FolderOpen size={15}/></button>
          <button type="button" title={nextBinView==='large'?ui('Show large thumbnails'):ui('Switch to') + ' '+nextBinView+' ' + ui('view')} aria-label={ui('Toggle bin view')} onClick={()=>{const next=nextBinView;setBinView(next);try{localStorage.setItem('mediakie-editor-bin-view',next);}catch{}}} className={iconBtn}>
            {nextBinView==='large'?<Maximize2 size={13}/>:nextBinView==='list'?<List size={13}/>:<LayoutGrid size={13}/>}
          </button>
        </div>
      </div>

      {/* Session, Project and Shared bins */}
      <div role="group" aria-label={ui('Library scope in bin')} className="ed-scope grid grid-cols-3">
        <button type="button" aria-pressed={binScope==='session'} onClick={()=>setBinScope('session')} className={`rounded-md py-1 font-medium transition-colors ${binScope==='session'?'bg-violet-600 text-white':'text-neutral-400 hover:text-neutral-200'}`}>{shooting?ui('Scene'):ui('Session')}</button>
        <button type="button" aria-pressed={binScope==='project'} onClick={()=>setBinScope('project')} className={`rounded-md py-1 font-medium transition-colors ${binScope==='project'?'bg-violet-600 text-white':'text-neutral-400 hover:text-neutral-200'}`}>{ui('Project (')}{assets.length})</button>
        <button type="button" aria-pressed={binScope==='shared'} onClick={()=>setBinScope('shared')} className={`rounded-md py-1 font-medium transition-colors ${binScope==='shared'?'bg-violet-600 text-white':'text-neutral-400 hover:text-neutral-200'}`}>{ui('Shared')}</button>
      </div>
      {binScope==='session'&&<div hidden={!binFilters} role="group" aria-label={ui('Scene Bin categories')} data-testid="scene-bin-categories" className="flex flex-wrap items-center gap-1">
        {SCENE_BIN_CATEGORIES.map(cat=><button key={cat.id} type="button" aria-pressed={sceneBinCategory===cat.id} onClick={()=>setSceneBinCategory(cat.id)}
          className={`rounded-md border px-1.5 py-0.5 text-[10px] font-medium transition-colors ${sceneBinCategory===cat.id?'border-teal-400 bg-teal-500/20 text-teal-100':'border-neutral-800 bg-neutral-950/70 text-neutral-400 hover:text-neutral-200'}`}>
          {ui(cat.label)}
        </button>)}
        {!sequence.binAssetIds&&<button type="button" title={ui('Start a clean Scene Bin containing only assets used in this scene')} onClick={()=>{const used=[...timelineAssetIds];commit({...sequence,binAssetIds:used});setEditNotice(`Isolated Scene Bin to ${used.length} active scene asset(s).`);}} className="ml-auto rounded border border-neutral-700 px-1.5 py-0.5 text-[9px] text-neutral-400 hover:text-white">{ui('Isolate Scene')}</button>}
      </div>}

      <div className="ed-search flex shrink-0 gap-1">
        <div className="relative min-w-0 flex-1">
          <Search size={12} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-neutral-500"/>
          <input className={`${field} w-full pl-7`} aria-label={ui('Search project library')} type="search" placeholder={ui('Name, prompt, file, tag…')} value={query} onChange={event=>setQuery(event.target.value)}/>
        </div>
        <button type="button" aria-label={ui('Library filters')} aria-expanded={binFilters}
          title={ui('Library filters')} className={iconBtn} onClick={()=>setBinFilters(v=>!v)}
          data-active={kind!=='all'||sort!=='newest'||(binScope!=='shared'&&sourceFilter!=='all')||(binScope==='session'&&sceneBinCategory!=='all')}>
          <ListFilter size={16}/>
        </button>
      </div>
      <div className="ed-filters flex shrink-0 flex-wrap gap-1" hidden={!binFilters}>
        <select className={`${field} min-w-0 max-w-full flex-[1.08] px-1!`} aria-label={ui('Sort Project Library')} value={sort} onChange={e=>setSort(e.target.value as typeof sort)}><option value="newest">{ui('Newest')}</option><option value="oldest">{ui('Oldest')}</option><option value="filename">{ui('Name A–Z')}</option></select>
        <select className={`${field} min-w-0 max-w-full flex-[0.88] px-1!`} aria-label={ui('Filter library media')} value={kind} onChange={event=>setKind(event.target.value as typeof kind)}>
          <option value="all">{ui('All')}</option><option value="video">{ui('Video')}</option><option value="image">{ui('Image')}</option><option value="audio">{ui('Audio')}</option>
        </select>
        {binScope!=='shared'&&<select className={`${field} min-w-0 max-w-full flex-[1.16] px-1!`} aria-label={ui('Filter library source')} value={sourceFilter} onChange={e=>setSourceFilter(e.target.value)}>
          <option value="all">{ui('All sources')}</option>
          <option value="generated">{ui('Generated')}</option>
          <option value="imported">{ui('Imported')}</option>
          {folderTags.map(tag=><option key={tag} value={tag}>{tag.replace(/^folder:/,'📁 ')}</option>)}
        </select>}
      </div>

      {binScope!=='shared' ? (
        <div ref={binScroll} className="studio-scroll min-h-16 flex-1 overflow-y-auto pr-0.5">
        <ul className={binGrid}>
          {matches.map(asset=>{
            const isPreviewing = libraryPreview?.id===asset.id;
            const inTimeline = timelineAssetIds.has(asset.id);
            if (binView!=='list') {
              return <li key={asset.id} draggable onDragStart={e=>e.dataTransfer.setData('application/x-mediakie-asset',asset.id)} data-current={isPreviewing} className={`ed-asset-grid group relative flex min-w-0 flex-col overflow-hidden rounded-lg border bg-neutral-950/90 transition-colors ${isPreviewing?'border-violet-400 ring-1 ring-violet-400/50':'border-neutral-800 hover:border-neutral-600'}`}>
                <button type="button" aria-label={ui('Preview {0}', asset.name)} className="relative block w-full text-left" onClick={()=>{player.current?.pause();matchTime.current=undefined;setLibraryPreview(asset);setPreviewError('');}}>
                  <MediaThumbnail alt="" url={asset.url} type={asset.kind} duration={asset.metadata.duration} className="aspect-video w-full [&_img]:object-contain [&_video]:object-contain"/>
                  {inTimeline&&<span data-testid="bin-in-timeline-badge" className="ed-timeline-check absolute left-1 top-1" title={ui('In timeline')}><Check size={14}/><span className="sr-only">{ui('In timeline')}</span></span>}
                </button>
                <p className="line-clamp-2 break-words px-1.5 pt-1.5 text-[11px] text-neutral-200" title={[asset.name,asset.modelName].filter(Boolean).join(' · ')}>{shotDisplayName(asset.name)}</p>
                {binView==='large'&&<p className="truncate px-1.5 pt-1 text-[11px] capitalize tabular-nums text-neutral-400">{ui(asset.kind)} · {uiDate(asset.createdAt)}</p>}
                <div className="mt-auto flex items-center justify-end gap-1 p-1.5">
                  <button type="button" className="grid h-6 w-6 shrink-0 place-items-center rounded bg-violet-600/25 text-violet-200 hover:bg-violet-600 hover:text-white" title={shooting?ui('New reference at playhead'):ui('Add to timeline')} aria-label={ui('Add {0} to {1}', asset.name, shooting?"references":"timeline")} onClick={()=>shooting?refs.fromBin(asset.id):void addAt(asset)}><Plus size={12}/></button>
                  <RevealInFinder compact url={asset.url} projectId={projectId} className="grid h-6 w-6 shrink-0 place-items-center rounded border border-neutral-800 text-[11px] text-neutral-400 hover:bg-neutral-800 hover:text-white"/>
                <button type="button" data-testid="bin-remove-asset" disabled={binBusy} title={sessionIds.has(asset.id)?ui('Remove from session bin only'):ui('Add to session bin')} aria-label={(sessionIds.has(asset.id)?ui('Remove from session bin') + ' ':ui('Add to session bin') + ' ')+asset.name} onClick={()=>toggleSessionAsset(asset)} className={iconBtn}>{sessionIds.has(asset.id)?<Minus size={14}/>:<Plus size={14}/>}</button>
                </div>
              </li>;
            }
            return <li key={asset.id} draggable onDragStart={e=>e.dataTransfer.setData('application/x-mediakie-asset',asset.id)} data-current={isPreviewing} className={`ed-asset-row flex min-w-0 items-center gap-2 rounded-lg border p-1.5 ${isPreviewing?'border-violet-400 bg-violet-950/40':'border-neutral-800/80 bg-neutral-950/70 hover:border-neutral-700'}`}>
              <button type="button" aria-label={ui('Preview {0}', asset.name)} className="flex min-w-0 flex-1 items-center gap-2 text-left" onClick={()=>{player.current?.pause();matchTime.current=undefined;setLibraryPreview(asset);setPreviewError('');}}>
                <MediaThumbnail alt="" url={asset.url} type={asset.kind} duration={asset.metadata.duration} className="h-11 w-16 shrink-0 rounded object-cover"/>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium text-neutral-100" title={asset.name}>{shotDisplayName(asset.name)}</p>
                  <p className="flex items-center gap-1 truncate text-[10px] text-neutral-400" title={filename(asset)}><span>{ui(asset.kind)}{asset.metadata.duration?' ' + ui('· {0}s', asset.metadata.duration.toFixed(1)):''}</span>{inTimeline&&<span data-testid="bin-in-timeline-badge" title={ui('In timeline')} className="ed-timeline-check"><Check size={13}/><span className="sr-only">{ui('In timeline')}</span></span>}</p>
                </div>
              </button>
              <div className="flex shrink-0 items-center gap-1">
                <button type="button" className={iconBtn} title={shooting?ui('New reference at playhead'):ui('Add to timeline')} aria-label={ui('Add {0} to {1}', asset.name, shooting?"references":"timeline")} onClick={()=>shooting?refs.fromBin(asset.id):void addAt(asset)}><Plus size={13}/></button>
                <RevealInFinder compact url={asset.url} projectId={projectId} className={iconBtn}/>
                <button type="button" data-testid="bin-remove-asset" disabled={binBusy} title={sessionIds.has(asset.id)?ui('Remove from session bin only'):ui('Add to session bin')} aria-label={(sessionIds.has(asset.id)?ui('Remove from session bin') + ' ':ui('Add to session bin') + ' ')+asset.name} onClick={()=>toggleSessionAsset(asset)} className={iconBtn}>{sessionIds.has(asset.id)?<Minus size={14}/>:<Plus size={14}/>}</button>
              </div>
            </li>;
          })}
          {!matches.length&&<li className="col-span-full p-3 text-center text-xs text-neutral-400">{binScope==='session'&&!sessionIds.size?ui('Empty session. Import media or use + in Project.'):assets.length?ui('No matching media.'):ui('Import or generate media to start editing.')}</li>}
        </ul>
        </div>
      ) : (
        <div className="flex min-h-16 flex-1 flex-col overflow-hidden">
          {sharedError && <p className="mb-1 text-[11px] text-red-300">{ui(sharedError)}</p>}
          {sharedLoading ? (
            <p className="p-3 text-center text-xs text-neutral-400">{ui('Loading Shared Library…')}</p>
          ) : (
            <div ref={binScroll} className="studio-scroll min-h-0 flex-1 overflow-y-auto pr-0.5">
            <ul className={binGrid}>
              {sharedMatches.map(asset=>{
                const inProj = inProject(asset,projectId,attachedGlobalIds);
                return <li key={asset.id} draggable onDragStart={e=>e.dataTransfer.setData('application/x-mediakie-shared-asset',asset.id)} className="flex min-w-0 flex-col overflow-hidden rounded-lg border border-neutral-800 bg-neutral-950/90 hover:border-neutral-600">
                  <button type="button" aria-label={ui('Preview {0}', asset.name)} className="relative block w-full text-left" onClick={()=>{player.current?.pause();matchTime.current=undefined;setLibraryPreview(asset);setPreviewError('');}}>
                    <MediaThumbnail alt="" url={asset.url} type={asset.kind} duration={asset.metadata?.duration} className="aspect-video w-full [&_img]:object-contain [&_video]:object-contain"/>
                    {inProj&&<span className="absolute right-1 top-1 rounded bg-emerald-950/85 px-1 py-0.5 text-[9px] text-emerald-200"><Check size={9} className="inline"/> {ui('In')}</span>}
                  </button>
                  <div className="flex items-center gap-1 p-1.5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[11px] text-neutral-200" title={asset.name}>{asset.name}</p>
                      <p className="truncate text-[10px] text-neutral-400">{asset.originProjectName}</p>
                      {binView!=='grid'&&<p className="truncate text-[10px] capitalize tabular-nums text-neutral-400">{ui(asset.kind)} · {uiDate(asset.createdAt)}</p>}
                    </div>
                    <RevealInFinder compact url={asset.url} projectId={projectId} className="grid h-6 w-6 shrink-0 place-items-center rounded border border-neutral-800 text-[11px] text-neutral-400 hover:bg-neutral-800 hover:text-white" />
                    <button type="button" disabled={binBusy} className="grid h-6 w-6 shrink-0 place-items-center rounded bg-violet-600/25 text-violet-200 hover:bg-violet-600 hover:text-white disabled:opacity-40" title={shooting?ui('Attach & create reference'):ui('Attach & add to timeline')} aria-label={ui('Add {0} to {1}', asset.name, shooting?"references":"timeline")} onClick={()=>shooting?refs.fromBin("shared:"+asset.id):void addSharedAt(asset)}><Plus size={12}/></button>
                  </div>
                </li>;
              })}
              {!sharedMatches.length&&<li className="col-span-full p-3 text-center text-xs text-neutral-400">{ui('No matching shared assets.')}</li>}
            </ul>
            </div>
          )}
        </div>
      )}
    </aside>}

    {!previewFullscreen&&showBin&&!panelLayout.stacked&&<EditorPanelDivider label={ui('Resize Project Library')} orientation="vertical" value={panelLayout.libraryWidth} min={editorLibraryMin} max={panelLayout.maxLibrary} onChange={value=>{setPanelPrefs(current=>readEditorLayout({...current,libraryWidth:value,inspectorWidth:panelLayout.inspectorWidth||current.inspectorWidth}));}} onReset={()=>resetPanel('libraryWidth')}/>}

    {/* Center Monitor + Transport Bar */}
    <section ref={previewPanel} data-fullscreen={previewFullscreen} data-testid="editor-preview-panel" aria-label={previewFullscreen?ui('Full screen timeline preview'):ui('Timeline preview')} className={previewFullscreen?'fixed inset-0 z-[100] flex h-full w-full flex-col bg-black p-2':'flex min-h-0 min-w-0 flex-1 flex-col gap-1.5'} style={!previewFullscreen&&panelLayout.stacked?{height:panelLayout.upperHeight,flex:'none'}:undefined}>
      <div className="ed-screen flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-black">
        {(()=>{
          const cmpClip=compareClipId?[...sequence.clips,...(sequence.overlays||[])].find(c=>c.id===compareClipId):undefined;
          const cmpOrig=cmpClip?.upscale?assets.find(a=>a.id===cmpClip.upscale!.originalAssetId):undefined;
          const cmpUp=cmpClip?.upscale?assets.find(a=>a.id===cmpClip.upscale!.upscaledAssetId):undefined;
          if(cmpClip&&cmpClip.upscale&&cmpOrig&&cmpUp){
            return <UpscaleCompareCanvas
              original={cmpOrig}
              upscaled={cmpUp}
              upscale={cmpClip.upscale}
              initialTime={cmpClip.start}
              onApprove={()=>{commit(approveClipUpscale(sequence,cmpClip.id));setCompareClipId(null);setEditNotice(`Approved & replaced clip with ${resolutionLabel(cmpClip.upscale!.resolution)} upscale.`);}}
              onRevert={()=>{commit(revertClipUpscale(sequence,cmpClip.id));setCompareClipId(null);setEditNotice('Rolled back clip to original resolution.');}}
              onDiscard={()=>{commit(discardClipUpscale(sequence,cmpClip.id));setCompareClipId(null);}}
              onClose={()=>setCompareClipId(null)}
            />;
          }
          return null;
        })() || (review&&cut&&!playing&&!waitingToPlay&&!shooting?
          <CutViewer view={comparison} setView={setComparison} project={projectId} sequence={reviewSequence} assets={assets} target={review} scales={liveScales}
            compositeUrl={!reviewTrim&&previewJob?.status==='completed'&&previewJob.signature===previewSignature&&previewJob.url?.endsWith('/media')?previewJob.url:undefined}
            render={()=>void startPreview()} busy={preparing} error={previewError}/>
          :guideMonitor&&!libraryPreview?<div data-testid="director-monitor-canvas" className="flex h-full min-h-0 w-full flex-col bg-neutral-950">
          <div className="ed-monitor-bar">
            <MonitorModes mode={shootingCanvasMode} select={setShootingCanvasMode}/>
            <span className="ed-program-title" title={programAsset?.name}>{shootingCanvasMode!=='refs' && programAsset && shotDisplayName(programAsset.name)}</span>
            <div className="ed-monitor-actions">
              {refs.monitorTools}
              {shootingCanvasMode !== 'refs' && programAsset?.kind === 'video' && <button type="button"
                onClick={()=>setDirectorProgramMuted(m=>!m)}
                aria-label={directorProgramMuted?ui('Unmute Program audio'):ui('Mute Program audio')}
                title={directorProgramMuted?ui('Unmute Program audio'):ui('Mute Program audio')}>
                {directorProgramMuted?<VolumeX size={16}/>:<Volume2 size={16}/>}
              </button>}
              {shootingCaptureSource&&<>
                <button type="button" data-testid="capture-to-ref-track-btn" disabled={capturingFrame||binBusy} onClick={()=>void captureFrameToSceneBin(shootingCaptureSource.asset.url,shootingCaptureSource.sourceTime,shootingCaptureSource.asset.name,sceneBinCategory,{addToRefTrack:true,lastFrame:'exactLastFrame' in shootingCaptureSource && Boolean(shootingCaptureSource.exactLastFrame)})} title={shootingCaptureSource.isLastFrame?ui('Capture last frame of "{0}" and place on a Reference track at playhead', shootingCaptureSource.asset.name):ui('Capture current frame and place on a Reference track at playhead')} aria-label={shootingCaptureSource.isLastFrame?ui('Last Frame → Ref Track'):ui('Capture → Ref Track')}><Camera size={16}/><span className="sr-only">{capturingFrame?ui('Capturing…'):ui('Capture → Ref Track')}</span></button>
                <button type="button" data-testid="capture-timeline-frame-btn" disabled={capturingFrame||binBusy} onClick={()=>void captureFrameToSceneBin(shootingCaptureSource.asset.url,shootingCaptureSource.sourceTime,shootingCaptureSource.asset.name,sceneBinCategory,{lastFrame:'exactLastFrame' in shootingCaptureSource && Boolean(shootingCaptureSource.exactLastFrame)})} title={ui('Save frame to Scene Bin only')} aria-label={ui('Save frame to Scene Bin only')}><FolderInput size={16}/></button>
              </>}
            </div>
          </div>
          <div className="ed-monitor-view" data-layout={!programAsset&&refs.hasPictureGuides&&shootingCanvasMode==='program-refs'?'refs':shootingCanvasMode} data-media={refs.hasPictureGuides}>
              <div data-testid="director-program-pane" data-track={programTrack} className="relative flex min-h-0 min-w-0 items-center justify-center overflow-hidden bg-black">
                {programAsset&&programFrame?(
                  programAsset.kind==='image'
                    ?<img src={programAsset.url} alt={programAsset.name} className="h-full w-full object-contain"/>
                    :<video ref={directorVideoRef} key={'dir-'+programAsset.url} src={programAsset.url} muted={!directorProgramAudible} playsInline preload="auto" onLoadedMetadata={e=>{e.currentTarget.muted=!directorProgramAudible;e.currentTarget.volume=Math.min(1,Math.max(0,programFrame.clip.volume??1));e.currentTarget.currentTime=programFrame.sourceTime;if(guidePlaying){e.currentTarget.playbackRate=clipSpeed(programFrame.clip);void e.currentTarget.play().catch(()=>{});}}} className="h-full w-full object-contain"/>
                ):<div className="p-4 text-center text-xs text-slate-300">{ui('No shot at')} {timelineTimecode(playhead,sequence.fps)} {ui('· Ready to shoot')}</div>}
              </div>
              <div data-testid="director-refs-pane" className="min-h-0 min-w-0 overflow-hidden">{refs.monitor}</div>
          </div>
        </div>:libraryPreview?<div className="@container flex h-full min-h-0 w-full flex-col" data-testid="library-source-preview">
          <div className="flex items-center justify-between gap-1 bg-neutral-900 px-2 py-1.5 text-xs"><span className="truncate font-medium">{ui('Source ·')} {libraryPreview.name}</span><div className="flex shrink-0 items-center gap-1.5">
            <button type="button" className={button} aria-label={ui('Expand source preview')} title={ui('Expand and compare assets')} onClick={()=>{
              sourceVideoRef.current?.pause();editorRoot.current?.querySelector<HTMLAudioElement>('[data-testid="library-source-preview"] audio')?.pause();setInspectSource(true);
            }}><Maximize2 size={14}/></button>{libraryPreview.kind==='video'&&<button type="button" aria-label={ui('Capture Frame → Bin')} title={ui('Capture Frame → Bin')} data-testid="capture-source-frame-btn" disabled={capturingFrame||binBusy} onClick={()=>void captureFrameToSceneBin(libraryPreview.url,sourceVideoRef.current?.currentTime||0,libraryPreview.name)} className="inline-flex items-center gap-1 rounded-md border border-teal-500/50 bg-teal-500/15 px-2 py-1 text-[11px] font-medium text-teal-100 hover:bg-teal-500/30 disabled:opacity-40"><Camera size={12}/><span className="hidden @[430px]:inline">{capturingFrame?ui('Capturing…'):ui('Capture Frame → Bin')}</span></button>}<button type="button" className={button} onClick={()=>{setLibraryPreview(null);setPreviewMode('timeline');}}>{ui('Back to timeline')}</button></div></div>{libraryPreview.kind==='image'?<img src={libraryPreview.url} alt={libraryPreview.name} className="min-h-0 w-full flex-1 object-contain"/>:libraryPreview.kind==='audio'?<audio key={libraryPreview.id} src={libraryPreview.url} controls className="m-auto w-full max-w-md"/>:<video ref={sourceVideoRef} onLoadedMetadata={e=>{if(matchTime.current!==undefined){e.currentTarget.currentTime=matchTime.current;matchTime.current=undefined;}}} key={libraryPreview.id} src={libraryPreview.url} controls playsInline preload="metadata" className="min-h-0 w-full flex-1 object-contain" onError={()=>setPreviewError('Cannot play this source. Check that the media file is available.')}/>}</div>:previewMode==='timeline' ? nativeProxy&&!canvasEditMode?<MacMonitor meters={showMixer?meterTick:undefined} scrubbing={scrubbing} mixer={mixer} rendered recipe={nativeProxyRecipe} seekRevision={nativeSeekRevision} ratio={sequence.ratio} time={monitorTime} duration={proxyDuration} fps={sequence.fps} playing={playing} tick={setPlayhead} end={finishTransport} fail={fallbackPlayback}/>:native&&!canvasEditMode?<MacMonitor meters={showMixer?meterTick:undefined} scrubbing={scrubbing} mixer={activeTrimPreview?undefined:mixer} gains={liveGains} fullscreen={previewFullscreen} quality={previewQuality} recipe={audioOnly?'[]':activeTrimPreview?.recipe??liveRecipe} titles={audioOnly||activeTrimPreview?undefined:liveTitles} pictureDuration={audioOnly?0:activeTrimPreview?.duration??pictureDuration} seekRevision={nativeSeekRevision} ratio={sequence.ratio} time={monitorTime} duration={activeTrimPreview?.duration??duration} fps={sequence.fps} playing={playing} tick={setPlayhead} end={finishTransport} fail={fallbackPlayback}/>:direct&&!canvasEditMode?<DirectMonitor seekRevision={nativeSeekRevision} scrubbing={scrubbing} layers={matched.layers} time={monitorTime} playing={playing} fps={sequence.fps} duration={duration} ratio={sequence.ratio} tick={setPlayhead} end={finishTransport} fail={reason=>{setPlaying(false);setDirectFailure(reason);}}/>:(readyPreview&&!canvasEditMode)?<div className="relative h-full min-h-0 w-full">
          <video key={previewJob.id} ref={player} data-testid="sequence-player" className="h-full min-h-0 w-full object-contain" controls={!previewFullscreen} controlsList="nofullscreen" playsInline preload="auto" src={previewJob.url}
          onLoadedMetadata={event=>{const media=event.currentTarget;
            if(player.current!==media||previewInput.current.signature!==previewSignature){media.pause();return;}
            if(!previewDurationMatches(media.duration,pictureDuration,sequence.fps)){rejectPlayback(media,'Preview file duration differs from the timeline. Restart Kai Media Studio and rebuild the preview.');return;}
            media.playbackRate=1;
            const initial=autoplay.current&&playhead>=duration-1/sequence.fps?0:Math.min(playhead,Math.max(0,media.duration-1/sequence.fps));
            seekPreviewMedia(media,autoplay.current?initial:parkedTime(initial),scrubbing);
            if(autoplay.current){
              autoplay.current=false;
              // Keep the video mounted until onPlay takes over from queued playback.
              void media.play().catch(()=>{
                if(player.current===media){setWaitingToPlay(false);setPreviewError('Press Play on the preview to start playback.');}
              });
            }}}
          onPlay={event=>{
            if(player.current===event.currentTarget)setWaitingToPlay(false);
            cancelMediaScrub(event.currentTarget);
            if(monitorTime!==playhead&&Math.abs(event.currentTarget.currentTime-monitorTime)<1e-4)event.currentTarget.currentTime=playhead;
            if(player.current!==event.currentTarget||previewInput.current.signature!==previewSignature){event.currentTarget.pause();return;}if(event.currentTarget.readyState>=1&&!previewDurationMatches(event.currentTarget.duration,pictureDuration,sequence.fps)){rejectPlayback(event.currentTarget,'Preview file duration differs from the timeline. Restart Kai Media Studio and rebuild the preview.');return;}setPlaying(true);}}
          onRateChange={event=>{if(event.currentTarget.playbackRate!==1)event.currentTarget.playbackRate=1;}}
          onPause={e=>{if(!e.currentTarget.ended||!loopWindow)setPlaying(false);}} onEnded={finishTransport}
          onTimeUpdate={event=>{
            // The decoded out-frame is a visual aid, never a seek of the timeline clock.
            if(event.currentTarget.paused&&monitorTime!==playhead&&Math.abs(event.currentTarget.currentTime-monitorTime)<1e-4)return;
            if(!scrubbing&&!event.currentTarget.seeking&&!hasPendingMediaScrub(event.currentTarget)&&player.current===event.currentTarget&&previewInput.current.signature===previewSignature&&previewDurationMatches(event.currentTarget.duration,pictureDuration,sequence.fps))setPlayhead(Math.min(duration,event.currentTarget.currentTime));}}
          onError={()=>{readyKey.current='';setPreviewJob(null);autoplay.current=false;setWaitingToPlay(false);setPreviewError('Preview could not be decoded. Press Play to rebuild preview.');}}/>
          {!previewFullscreen&&!playing&&(timelineFrame||overlayFrame)&&<>
            <div className="absolute inset-x-0 top-0 bottom-12 cursor-grab" title={ui('Click to drag & resize directly on canvas')} onClick={()=>{const tgt=overlayFrame?.clip||timelineFrame?.clip;if(tgt)select(tgt.takePart?.clipId??tgt.id);setCanvasEditMode(true);}}/>
            <button type="button" aria-label={ui('Edit on canvas')} onClick={()=>{const tgt=overlayFrame?.clip||timelineFrame?.clip;if(tgt)select(tgt.takePart?.clipId??tgt.id);setCanvasEditMode(true);}} className="absolute right-2 top-2 z-10 inline-flex items-center gap-1 rounded-md border border-neutral-700/80 bg-black/75 px-2 py-1 text-[11px] font-medium text-white backdrop-blur-sm hover:border-violet-400 hover:text-white"><Move size={11}/>{ui('Transform')}</button>
          </>}
        </div>
          :(timelineAsset&&timelineFrame)||(overlayAsset&&overlayFrame)?(()=>{
            const baseFrame=timelineFrame;
            const baseAsset=timelineAsset;
            const baseRelTime=baseFrame?Math.max(0,monitorTime-baseFrame.offset):0;
            const baseAnimated=baseFrame?clipTransformAt(baseFrame.clip,baseRelTime,baseFrame.duration):{scale:1,x:0,y:0};
            const baseResolved=baseFrame?(transformDraft&&transformDraft.id===(baseFrame.clip.takePart?.clipId??baseFrame.clip.id)?{...baseFrame.clip,scale:transformDraft.scale,x:transformDraft.x,y:transformDraft.y}:baseFrame.clip.keyframes?.length||(baseFrame.clip.motion&&baseFrame.clip.motion!=='none')?{...baseFrame.clip,...baseAnimated}:baseFrame.clip):undefined;
            const inAsset=timelineTransition?assets.find(a=>a.id===timelineTransition.incoming.assetId):undefined;
            const outOpacity=baseFrame?clipOpacityAt(baseFrame.clip,baseRelTime,baseFrame.duration):1;
            const activeAdjLayers=activeAdjustmentsAt(sequence.adjustments,monitorTime);
            const effectiveBaseColor=mergeClipColors(baseResolved?.color,activeAdjLayers);
            const transOutMult=timelineTransition?(timelineTransition.type==='crossfade'||timelineTransition.type==='zoomblur'?1-timelineTransition.progress:(timelineTransition.type==='fadeblack'||timelineTransition.type==='fadewhite')?Math.max(0,1-timelineTransition.progress*2):1):1;
            const baseColorFilter=bypassColorPreview?undefined:clipColorCssFilter(effectiveBaseColor);
            const mediaStyle:React.CSSProperties|undefined=baseResolved?{
              ...frameStyle(baseResolved,baseRelTime),
              opacity:outOpacity*transOutMult*valueAt(baseResolved,'opacity',baseRelTime),
              ...(baseColorFilter?{filter:baseColorFilter}:{}),
            }:undefined;
            const transInOpacity=timelineTransition?(timelineTransition.type==='crossfade'||timelineTransition.type==='zoomblur'?timelineTransition.progress:(timelineTransition.type==='fadeblack'||timelineTransition.type==='fadewhite')?Math.max(0,(timelineTransition.progress-0.5)*2):1):0;
            const transRel=timelineTransition?timelineTransition.progress*(sequenceLayout(playback.clips,sequence.fps).find(x=>x.clip===timelineTransition.incoming)?.transitionInDuration??0):0;
            const transStyle=timelineTransition?frameStyle({...timelineTransition.incoming,...clipTransformAt(timelineTransition.incoming,transRel,clipDuration(timelineTransition.incoming,sequence.fps))},transRel):{};
            const transInClipPath=timelineTransition?.type==='wipeleft'?`inset(0 0 0 ${Math.round((1-timelineTransition.progress)*100)}%)`:undefined;
            const transInFilter=bypassColorPreview||!timelineTransition?undefined:clipColorCssFilter(mergeClipColors(timelineTransition.incoming.color,activeAdjLayers));
            const panTargetClip=overlayFrame?.clip ?? baseFrame?.clip;
            const panTiming=panTargetClip?clipTimingAtPlayhead(panTargetClip):{offset:0,duration:1,relTime:0};
            const activeOvRel=overlayFrame?Math.max(0,monitorTime-overlayFrame.offset):0;
            const ovAnimated=overlayFrame?clipTransformAt(overlayFrame.clip,activeOvRel,overlayFrame.duration):{scale:1,x:0,y:0};
            const ovResolved=overlayFrame?(transformDraft?.id===overlayFrame.clip.id?{...overlayFrame.clip,scale:transformDraft.scale,x:transformDraft.x,y:transformDraft.y}:overlayFrame.clip.keyframes?.length||(overlayFrame.clip.motion&&overlayFrame.clip.motion!=='none')?{...overlayFrame.clip,...ovAnimated}:overlayFrame.clip):undefined;
            const ovOpacity=overlayFrame&&ovResolved?(overlayFrame.clip.opacity??1)*clipOpacityAt(overlayFrame.clip,activeOvRel,overlayFrame.duration):1;
            const ovColorFilter=bypassColorPreview?undefined:clipColorCssFilter(ovResolved?.color);
            const vignetteCss=bypassColorPreview?undefined:clipVignetteCss(panTargetClip?.color);
            const targetCurT=panTargetClip?(transformDraft?.id===panTargetClip.id?transformDraft:clipTransformAt(panTargetClip,panTiming.relTime,panTiming.duration)):{scale:1,x:0,y:0};
            const targetKfs=panTargetClip?.keyframes?[...panTargetClip.keyframes].sort((a,b)=>a.time-b.time):[];
            const hasKfAtPlayhead=targetKfs.some(k=>Math.abs(k.time-panTiming.relTime)<=0.5/sequence.fps);
            const prevTargetKf=[...targetKfs].reverse().find(k=>k.time<panTiming.relTime-0.5/sequence.fps);
            const nextTargetKf=targetKfs.find(k=>k.time>panTiming.relTime+0.5/sequence.fps);
            const [rw,rh]=sequence.ratio.split(':').map(Number);
            return <div
              className="relative flex h-full min-h-0 w-full items-center justify-center overflow-hidden bg-neutral-950"
              style={{containerType:'size'}}
              data-testid="timeline-scrub-preview" data-asset-id={baseAsset?.id||overlayAsset?.id} data-source-time={baseFrame?.sourceTime??overlayFrame?.sourceTime}
            >
              <div ref={transformStageRef}
                className={`relative overflow-hidden bg-black ${panTargetClip?.locked?'':'cursor-grab active:cursor-grabbing'} ${canvasEditMode?'ring-1 ring-violet-500/60':''}`}
                style={{width:`min(100cqw, calc(100cqh * ${rw} / ${rh}))`,height:`min(100cqh, calc(100cqw * ${rh} / ${rw}))`}}
                onWheel={e=>{
                  if(!canvasEditMode||!panTargetClip||panTargetClip.locked)return;
                  e.preventDefault();
                  const nextScale=Math.max(clipScaleRange.min,Math.min(clipScaleRange.max,targetCurT.scale+(e.deltaY<0?0.05:-0.05)));
                  commitClipTransform(panTargetClip,{scale:nextScale,x:targetCurT.x,y:targetCurT.y});
                }}
                onPointerDown={e=>{
                  if(e.button!==0||!panTargetClip||panTargetClip.locked||(e.target as HTMLElement).closest('[data-canvas-ui]'))return;
                  const rect=e.currentTarget.getBoundingClientRect();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  canvasDrag.current={mode:'move',id:panTargetClip.id,startX:e.clientX,startY:e.clientY,origScale:targetCurT.scale,origX:targetCurT.x,origY:targetCurT.y,cx:0,cy:0,startDist:1,w:Math.max(1,rect.width),h:Math.max(1,rect.height),moved:false};
                }}
                onPointerMove={e=>{
                  const d=canvasDrag.current;if(!d||!panTargetClip||d.id!==panTargetClip.id||!e.currentTarget.hasPointerCapture(e.pointerId))return;
                  if(d.mode==='move'){
                    const dx=e.clientX-d.startX,dy=e.clientY-d.startY;
                    if(!d.moved&&Math.abs(dx)<3&&Math.abs(dy)<3)return;
                    d.moved=true;
                    let nx=Math.max(clipPanRange.min,Math.min(clipPanRange.max,d.origX+(dx/d.w)*100));
                    let ny=Math.max(clipPanRange.min,Math.min(clipPanRange.max,d.origY+(dy/d.h)*100));
                    const snapX=Math.abs(nx)<2.2, snapY=Math.abs(ny)<2.2;
                    if(snapX)nx=0;if(snapY)ny=0;
                    setTransformDraft({id:d.id,scale:d.origScale,x:Math.round(nx*10)/10,y:Math.round(ny*10)/10,snapX,snapY});
                  }else{
                    const curDist=Math.hypot(e.clientX-d.cx,e.clientY-d.cy);
                    const nextScale=Math.max(clipScaleRange.min,Math.min(clipScaleRange.max,d.origScale*(curDist/Math.max(8,d.startDist))));
                    d.moved=true;
                    setTransformDraft({id:d.id,scale:Math.round(nextScale*100)/100,x:d.origX,y:d.origY});
                  }
                }}
                onPointerUp={e=>{
                  const d=canvasDrag.current;if(!d||!panTargetClip||d.id!==panTargetClip.id)return;
                  canvasDrag.current=null;
                  if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);
                  if(d.moved&&transformDraft?.id===d.id){
                    commitClipTransform(panTargetClip,{scale:transformDraft.scale,x:transformDraft.x,y:transformDraft.y});
                  }else if(!d.moved&&panTargetClip){
                    select(panTargetClip.id);
                    if(!canvasEditMode)setCanvasEditMode(true);
                  }
                  setTransformDraft(null);
                }}
                onLostPointerCapture={()=>{canvasDrag.current=null;setTransformDraft(null);}}
              >
                {underlayFrames.map(uf=>{
                  const ua=assets.find(a=>a.id===uf.clip.assetId);if(!ua)return null;
                  const uRel=Math.max(0,monitorTime-uf.offset);
                  const uAnim=clipTransformAt(uf.clip,uRel,uf.duration);
                  const uRes=transformDraft?.id===uf.clip.id?{...uf.clip,scale:transformDraft.scale,x:transformDraft.x,y:transformDraft.y}:uf.clip.keyframes?.length||(uf.clip.motion&&uf.clip.motion!=='none')?{...uf.clip,...uAnim}:uf.clip;
                  const uOp=valueAt(uf.clip,'opacity',uRel)*clipOpacityAt(uf.clip,uRel,uf.duration);
                  const uCol=bypassColorPreview?undefined:clipColorCssFilter(uRes.color);
                  return <div key={'under-'+uf.clip.id} className="pointer-events-none absolute inset-0" data-testid="timeline-underlay-scrub" style={{opacity:uOp}}>
                    {ua.kind==='image'?<img src={ua.url} alt={ua.name} draggable={false} style={{...frameStyle(uRes,uRel),...(uCol?{filter:uCol}:{})}} className="h-full w-full select-none object-contain"/>:<ScrubVideo time={uf.sourceTime} scrubbing={scrubbing} key={'un-'+ua.url} src={ua.url} preload="metadata" style={{...frameStyle(uRes,uRel),...(uCol?{filter:uCol}:{})}} className="h-full w-full object-contain"/>}
                  </div>;
                })}
                {baseAsset&&baseFrame&&(baseAsset.kind==='image'?<img src={baseAsset.url} alt={baseAsset.name} draggable={false} style={mediaStyle} className="relative h-full min-h-0 w-full select-none object-contain"/>:<ScrubVideo time={baseFrame.sourceTime} scrubbing={scrubbing} key={baseAsset.url} src={baseAsset.url} style={mediaStyle} preload="auto" className="relative h-full min-h-0 w-full object-contain"
                  onError={()=>setPreviewError(current=>current||'Source cannot be decoded for scrubbing. Play timeline builds a converted preview.')}/>)}
                {timelineTransition&&inAsset&&<div className="pointer-events-none absolute inset-0" style={{opacity:transInOpacity*valueAt(timelineTransition.incoming,'opacity',transRel),clipPath:transInClipPath}}>
                  {inAsset.kind==='image'?<img src={inAsset.url} alt={inAsset.name} style={{...transStyle,...(transInFilter?{filter:transInFilter}:{})}} className="h-full w-full object-contain"/>:<ScrubVideo time={timelineTransition.incomingSourceTime} scrubbing={scrubbing} key={'in-'+inAsset.url} src={inAsset.url} preload="metadata" style={{...transStyle,...(transInFilter?{filter:transInFilter}:{})}} className="h-full w-full object-contain"/>}
                </div>}
                {topOverlayFrames.map(of=>{
                  const oa=assets.find(a=>a.id===of.clip.assetId);if(!oa)return null;
                  const oRel=Math.max(0,monitorTime-of.offset);
                  const oAnim=clipTransformAt(of.clip,oRel,of.duration);
                  const oRes=transformDraft?.id===of.clip.id?{...of.clip,scale:transformDraft.scale,x:transformDraft.x,y:transformDraft.y}:of.clip.keyframes?.length||(of.clip.motion&&of.clip.motion!=='none')?{...of.clip,...oAnim}:of.clip;
                  const oOp=valueAt(of.clip,'opacity',oRel)*clipOpacityAt(of.clip,oRel,of.duration);
                  const oCol=bypassColorPreview?undefined:clipColorCssFilter(oRes.color);
                  return <div key={'over-'+of.clip.id} className="pointer-events-none absolute inset-0" data-testid="timeline-overlay-scrub" style={{opacity:oOp}}>
                    {of.clip.motionSource?<React.Suspense fallback={null}>
                      <MotionLayer assets={assets} {...motionDimensions(sequence)} request={{...of.clip.motionSource,ratio:sequence.ratio}}
                        cues={of.clip.motionSource.cues} style={{...frameStyle(oRes,oRel),...(oCol?{filter:oCol}:{})}}
                        frame={Math.min(of.clip.motionSource.frames-1,Math.round(of.sourceTime*of.clip.motionSource.fps))}/>
                    </React.Suspense>:oa.kind==='image'?<img src={oa.url} alt={oa.name} draggable={false} style={{...frameStyle(oRes,oRel),...(oCol?{filter:oCol}:{})}} className="h-full w-full select-none object-contain"/>:<ScrubVideo time={of.sourceTime} scrubbing={scrubbing} key={'ov-'+oa.url} src={oa.url} preload="metadata" style={{...frameStyle(oRes,oRel),...(oCol?{filter:oCol}:{})}} className="h-full w-full object-contain"/>}
                  </div>;
                })}
                {vignetteCss&&<div className="pointer-events-none absolute inset-0" style={{background:vignetteCss}}/>}
                {transformDraft?.snapX&&<div aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-1/2 z-20 w-px bg-violet-400/90 shadow-[0_0_6px_rgba(167,139,250,0.9)]"/>}
                {transformDraft?.snapY&&<div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-1/2 z-20 h-px bg-violet-400/90 shadow-[0_0_6px_rgba(167,139,250,0.9)]"/>}
                {(canvasEditMode||transformDraft?.id===panTargetClip?.id)&&panTargetClip&&!panTargetClip.locked&&<div
                  data-testid="canvas-transform-box"
                  className="pointer-events-none absolute z-20 border-2 border-violet-400/90 shadow-[0_0_0_1px_rgba(0,0,0,0.65)]"
                  style={{
                    left:`${50+targetCurT.x-targetCurT.scale*50}%`,
                    top:`${50+targetCurT.y-targetCurT.scale*50}%`,
                    width:`${targetCurT.scale*100}%`,
                    height:`${targetCurT.scale*100}%`,
                  }}>
                  {([
                    ['nw','-left-1.5 -top-1.5 cursor-nwse-resize'],
                    ['ne','-right-1.5 -top-1.5 cursor-nesw-resize'],
                    ['sw','-left-1.5 -bottom-1.5 cursor-nesw-resize'],
                    ['se','-right-1.5 -bottom-1.5 cursor-nwse-resize'],
                  ] as const).map(([corner,cls])=><button key={corner} type="button" data-canvas-ui="1" data-testid={`canvas-handle-${corner}`} aria-label={ui('Resize corner {0}', corner)}
                    className={`pointer-events-auto absolute h-3.5 w-3.5 rounded-sm border border-violet-950 bg-white shadow ${cls}`}
                    onPointerDown={e=>{
                      e.stopPropagation();
                      const stage=transformStageRef.current;if(!stage)return;
                      const r=stage.getBoundingClientRect();
                      const cx=r.left+r.width*(0.5+targetCurT.x/100);
                      const cy=r.top+r.height*(0.5+targetCurT.y/100);
                      const startDist=Math.hypot(e.clientX-cx,e.clientY-cy);
                      stage.setPointerCapture(e.pointerId);
                      canvasDrag.current={mode:'scale',id:panTargetClip.id,startX:e.clientX,startY:e.clientY,origScale:targetCurT.scale,origX:targetCurT.x,origY:targetCurT.y,cx,cy,startDist,w:r.width,h:r.height,moved:false};
                    }}/>)}
                </div>}
                {activeTitles.map(({title:t,opacity})=>{
                  const posClass=t.style==='lower-third'?'bottom-[10%] left-[7%] text-left':t.style==='lyric-pill'?'bottom-[8%] inset-x-[8%] flex justify-center text-center':'inset-x-[8%] top-1/2 -translate-y-1/2 flex justify-center text-center';
                  const boxBg=t.style==='minimal'?'transparent':`${t.bgColor||'#000000'}${Math.round((t.bgOpacity??0.65)*255).toString(16).padStart(2,'0')}`;
                  return <div key={t.id} data-testid="timeline-title-overlay" className={`pointer-events-none absolute z-20 ${posClass}`} style={{opacity,transform:`translate(${t.x??0}%, ${t.y??0}%)`}}>
                    <div className={`inline-block whitespace-pre-wrap font-semibold leading-snug shadow-lg ${t.style==='lyric-pill'?'rounded-full px-4 py-1.5':t.style==='lower-third'?'rounded-lg border-l-4 border-violet-500 px-3.5 py-2':'rounded-xl px-4 py-2'}`}
                      style={{color:t.color||'#ffffff',backgroundColor:boxBg,fontSize:`${Math.round((t.fontSize??36)*0.55)}px`,textShadow:'0 1px 4px rgba(0,0,0,0.8)'}}>{t.text}</div>
                  </div>;
                })}
              </div>
              {canvasEditMode&&panTargetClip&&<div data-canvas-ui="1" data-testid="canvas-transform-hud" className="absolute left-2 right-2 top-2 z-30 flex flex-wrap items-center justify-between gap-1.5 rounded-lg border border-neutral-700/80 bg-neutral-950/85 px-2.5 py-1 text-[11px] text-neutral-200 backdrop-blur-sm">
                <span className="font-mono text-violet-200">{ui('Scale')} {Math.round(targetCurT.scale*100)}% · X {targetCurT.x>=0?'+':''}{targetCurT.x}% · Y {targetCurT.y>=0?'+':''}{targetCurT.y}%</span>
                <div className="flex items-center gap-1">
                  <button type="button" onClick={()=>toggleKeyframeAtPlayhead(panTargetClip)} className={`rounded px-1.5 py-0.5 font-medium ${hasKfAtPlayhead?'bg-amber-500/30 text-amber-200 ring-1 ring-amber-400/60':'bg-neutral-800 text-neutral-300 hover:text-white'}`}>{ui('◆ Keyframe')}</button>
                  {targetKfs.length>0&&<>
                    <button type="button" disabled={!prevTargetKf} onClick={()=>{if(prevTargetKf)seek(panTiming.offset+prevTargetKf.time,true);}} className="rounded bg-neutral-800 px-1.5 py-0.5 disabled:opacity-35 hover:text-white">‹ ◆</button>
                    <button type="button" disabled={!nextTargetKf} onClick={()=>{if(nextTargetKf)seek(panTiming.offset+nextTargetKf.time,true);}} className="rounded bg-neutral-800 px-1.5 py-0.5 disabled:opacity-35 hover:text-white">◆ ›</button>
                  </>}
                  <button type="button" aria-label={ui('Reset canvas transform')} onClick={()=>resetClipTransform(panTargetClip,false)} className="rounded bg-neutral-800 px-1.5 py-0.5 text-neutral-300 hover:bg-neutral-700 hover:text-white">{ui('Reset')}</button>
                  <button type="button" aria-label={ui('Exit canvas transform')} onClick={()=>setCanvasEditMode(false)} className="rounded bg-violet-600 px-2 py-0.5 font-medium text-white hover:bg-violet-500">{ui('Done')}</button>
                </div>
              </div>}
              {!canvasEditMode&&panTargetClip&&!panTargetClip.locked&&<button type="button" data-canvas-ui="1" aria-label={ui('Edit on canvas')} onClick={()=>{select(panTargetClip.id);setCanvasEditMode(true);}} className="absolute right-2 top-2 z-20 inline-flex items-center gap-1 rounded-md border border-neutral-700/80 bg-black/75 px-2 py-1 text-[11px] font-medium text-white backdrop-blur-sm hover:border-violet-400 hover:text-white"><Move size={11}/>{ui('Transform')}</button>}
              <div className="pointer-events-none absolute bottom-2 left-2 z-20 rounded-md bg-black/75 px-2.5 py-1 text-[12px] text-slate-200 backdrop-blur-sm">{preparing?ui('Background preview · {0}%', previewJob?.progress||0):ui('Timeline · {0} / {1} s · {2}{3}', playhead.toFixed(2), duration.toFixed(2), overlayAsset?.name||baseAsset?.name, bypassColorPreview?' · Original (Before)':'')}</div>
            </div>;
          })()
          :(()=>{
            const activeGap=v1Gaps.find(g=>playhead>=g.start-0.5/sequence.fps&&playhead<=g.end+0.5/sequence.fps);
            if(activeGap){
              return <div className="relative flex h-full min-h-0 w-full flex-col items-center justify-center gap-2.5 overflow-hidden bg-black p-6 text-center text-slate-200" data-testid="timeline-gap-canvas">
                <div className="relative z-10 flex flex-col items-center gap-2 rounded-xl bg-black/70 px-4 py-3 backdrop-blur-sm">
                <Sparkles className="h-7 w-7 text-violet-400"/>
                <p className="text-xs font-medium text-neutral-200">{ui('Gap ·')} {timelineTimecode(activeGap.start,sequence.fps)} → {timelineTimecode(activeGap.end,sequence.fps)} ({activeGap.duration.toFixed(2)}{ui('s)')}</p>
                <p className="max-w-xs text-[11px] text-neutral-400">{ui('Bridge this space automatically using the last frame of the previous clip and the first frame of the next clip.')}</p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button type="button" onClick={()=>openGapFill(activeGap)} className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-500"><Sparkles size={13}/>{ui('Fill Gap with AI')}</button>
                  <button type="button" data-testid="canvas-ripple-close-gap" onClick={()=>runRippleCloseGap(activeGap)} className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-1.5 text-xs font-medium text-neutral-200 hover:bg-neutral-800">{ui('Close Gap (Ripple)')}</button>
                </div>
                </div>
              </div>;
            }
            if(sequence.audio.length>0){
              return <div className="relative flex h-full min-h-0 w-full flex-col items-center justify-center gap-2 bg-black p-6 text-center text-slate-300" data-testid="timeline-audio-canvas">
                <Volume2 className="h-8 w-8 text-blue-400/70"/>
                <p className="text-xs font-medium text-slate-200">{ui('Audio timeline ·')} {playhead.toFixed(2)} / {duration.toFixed(2)} {ui('s')}</p>
                <div className="pointer-events-none absolute bottom-2 left-2 rounded-md bg-black/75 px-2.5 py-1 text-[12px] text-slate-200 backdrop-blur-sm">{preparing?ui('Background preview · {0}%', previewJob?.progress||0):sequence.audio.length===1?ui('Audio-only segment · {0} audio clip',1):ui('Audio-only segment · {0} audio clips',sequence.audio.length)}</div>
              </div>;
            }
            return <div className="flex flex-col items-center gap-2 p-6 text-center text-slate-300"><Film className="h-7 w-7 text-slate-400"/><p className="text-xs">{ui('Add clips from Library')}</p></div>;
          })()
        :preview && selected ? (
          preview.kind==='image' ? <img className="h-full min-h-0 w-full object-contain" src={preview.url} alt={preview.name}/>
            : preview.kind==='audio' ? <audio ref={sourcePlayer} key={selected.id} controls src={preview.url}
                onLoadedMetadata={event=>{event.currentTarget.currentTime=selected.start;event.currentTarget.volume=Math.min(1,selected.volume);}}
                onTimeUpdate={event=>{if(event.currentTarget.currentTime>=selected.end)event.currentTarget.pause();}}/>
              : <video ref={sourcePlayer} className="h-full min-h-0 w-full object-contain" controls playsInline
                key={selected.id} src={preview.url}
                onLoadedMetadata={event=>{event.currentTarget.currentTime=selected.start;event.currentTarget.volume=Math.min(1,selected.volume);}}
                onTimeUpdate={event=>{
                  if(event.currentTarget.currentTime<selected.end)return;
                  event.currentTarget.pause();
                }}/>
        ) : <p className="p-4 text-xs text-neutral-400">{ui('Add a clip from the Library to preview it here.')}</p>)}
      </div>

      {/* Dedicated NLE Transport Bar under Monitor */}
      <div className="ed-transport flex shrink-0 flex-wrap items-center justify-between gap-1.5 px-1.5 py-1 text-xs">
        <div className="flex items-center gap-2">
          {!previewFullscreen&&(guideMonitor?null:<button type="button" className={`${button} h-7 px-1.5 ${previewMode==='source'?'border-amber-500/40 bg-amber-500/15 text-amber-200':''}`} aria-label={previewMode==='source'?ui('Back to timeline'):ui('View source')} title={previewMode==='source'?ui('Back to timeline'):ui('View source')} onClick={()=>{player.current?.pause();setLibraryPreview(null);setPreviewMode(previewMode==='source'?'timeline':'source');}}><Film size={13}/><span className="hidden sm:inline">{previewMode==='source'?ui('Timeline'):ui('Source')}</span></button>)}
          {!previewFullscreen&&!shooting&&(timelineFrame||overlayFrame)&&previewMode==='timeline'&&!libraryPreview&&<button type="button" aria-label={ui('Transform on canvas')} aria-pressed={canvasEditMode} onClick={()=>{const tgt=overlayFrame?.clip||timelineFrame?.clip;if(tgt)select(tgt.id);setCanvasEditMode(v=>!v);}} className={`${button} h-7 w-7 p-0 ${canvasEditMode?'border-violet-400 bg-violet-500/25 text-violet-100':''}`} title={ui('Drag, resize and keyframe clip directly on canvas')}><Move size={13}/></button>}
          <output aria-label={ui('Playhead time')} className="font-mono text-xs tabular-nums text-violet-200">{timelineTimecode(playhead,sequence.fps,sequence.dropFrame)} <span className="text-neutral-500">/</span> {timelineTimecode(duration,sequence.fps,sequence.dropFrame)}<span className="sr-only"> · {playhead.toFixed(3)} {ui('s')}</span></output>
        </div>
        <div className="flex items-center gap-1.5">
          <button type="button" className={button} aria-label={ui('Previous frame')} {...shortcutHint(shortcuts.previousFrame,ui('Previous frame'))} onClick={()=>{player.current?.pause();seek(playhead-1/sequence.fps,true);}}>−1</button>
          <button type="button" className="inline-flex h-8 w-10 items-center justify-center rounded-lg bg-violet-600 text-white shadow-sm hover:bg-violet-500 disabled:opacity-40"
            aria-label={waitingToPlay&&preparing?ui('Cancel queued playback'):isPlayingTimeline?ui('Pause timeline'):ui('Play timeline')}
            {...shortcutHint(shortcuts.play,ui('Play / Pause'))} disabled={!guideMonitor&&(!hasPlayback||(exporting&&!direct&&!readyPreview))} onClick={()=>void playTimeline()}>
            {waitingToPlay&&preparing?<span aria-hidden>…</span>:isPlayingTimeline?<Pause size={15}/>:<Play size={15} className="ml-0.5"/>}
          </button>
          <button type="button" className={button} aria-label={ui('Next frame')} {...shortcutHint(shortcuts.nextFrame,ui('Next frame'))} onClick={()=>{player.current?.pause();seek(playhead+1/sequence.fps,true);}}>+1</button>
        </div>
        {preparing&&!guideMonitor&&<div className="flex items-center gap-1 text-neutral-400"><span role="status" className="tabular-nums" title={ui('Rendering timeline preview')}>{previewJob?.progress||0}%</span><button type="button" className={`${iconBtn} h-7 w-7`} aria-label={ui('Cancel preview')} title={ui('Cancel preview')} onClick={()=>{cancelPreview();setPreviewJob(null);}}>×</button></div>}
        {previewFullscreen&&<input type="range" className="min-w-20 flex-1 accent-violet-500" aria-label={ui('Full screen playhead')} min={0} max={duration} step={1/sequence.fps} value={Math.min(playhead,duration)} onChange={e=>{player.current?.pause();seek(Number(e.target.value));}}/>}
        <div className="flex items-center gap-2">
          {!previewFullscreen && <button type="button" data-testid="monitor-focus" className={button}
            aria-label={ui('Focus preview')} aria-pressed={monitorFocus} title={monitorFocus?ui('Restore panels'):ui('Focus preview')}
            onClick={() => setMonitorFocus(value => !value)}>{monitorFocus?<PanelLeftOpen size={16}/>:<PanelLeftClose size={16}/>}</button>}
          <button type="button" className={button} aria-label={previewFullscreen?ui('Exit full screen preview'):ui('Full screen preview')} {...shortcutHint(previewFullscreen?[...shortcuts.fullscreen,'Escape']:shortcuts.fullscreen,previewFullscreen?ui('Exit full screen'):ui('Full screen preview'))} title={previewFullscreen?ui('Exit full screen'):ui('Full screen preview')} onClick={togglePreviewFullscreen}>{previewFullscreen?<Minimize2 size={14}/>:<Maximize2 size={14}/>}<span className="sr-only">{previewFullscreen?ui('Exit'):ui('Full screen')}</span></button>
          {!previewFullscreen&&<div ref={previewSettingsRef} className="relative shrink-0">
            <button ref={previewSettingsButton} type="button" className={`${button} h-7 w-7 p-0 ${previewSettingsOpen?'border-violet-400 bg-violet-500/20 text-violet-100':''}`} aria-label={ui('Preview settings')} aria-expanded={previewSettingsOpen} aria-controls="preview-settings-menu" title={ui('Preview settings')} onClick={()=>setPreviewSettingsOpen(open=>!open)}><Sliders size={14}/></button>
            <div id="preview-settings-menu" data-monitor-popup className={previewSettingsOpen?'absolute right-0 top-full z-50 mt-1.5 grid w-64 gap-2 rounded-xl border border-neutral-700 bg-neutral-900 p-3 shadow-2xl':'hidden'}>
              <div className="text-xs font-semibold text-neutral-200">{ui('Preview settings')}</div>
              {shooting?<>
                <p role="status" className="text-[11px] text-neutral-400">{refs.nativeGuides?'AVFoundation':guidePlaying?'WebView':ui('Reference preview')}</p>
                {mac&&<div className="flex items-center justify-between gap-3"><span>{ui('Native guides')}</span><ToggleSwitch label={ui('Native guides')} checked={nativeGuideEnabled} onChange={setNativeGuideEnabled}/></div>}
              </>:<>
                {desktop&&<div className="flex items-center justify-between gap-3"><span title={ui('Straight cuts and compatible audio tracks play live. Effects and master mixes use rendered previews.')}>{ui('Live preview')}</span><ToggleSwitch label={ui('Live timeline preview')} checked={directEnabled} onChange={v=>{cancelPreview();player.current?.pause();setPlaying(false);setDirectFailure('');setDirectEnabled(v);}}/></div>}
                {mac&&<div className="flex items-center justify-between gap-3"><span>AVFoundation</span><ToggleSwitch label={ui('Native Mac video monitor')} checked={useNative} onChange={v=>{setPlaying(false);setNativeProxyFailure(null);setNativeOverride(v);}}/></div>}
                <div className="flex items-center justify-between gap-3"><span>{ui('Background preview')}</span><ToggleSwitch label={ui('Background preview')} checked={backgroundPreview} onChange={toggleBackground}/></div>
                <div className="space-y-1 border-t border-neutral-800 pt-2">
                  <div className="text-[11px] font-medium text-neutral-300">{ui('Preview quality')}</div>
                  <div className="grid grid-cols-4 gap-1" role="group" aria-label={ui('Preview quality')}>
                    {PREVIEW_QUALITIES.map(q=><button key={q} type="button" aria-pressed={previewQuality===q} className={`rounded-md border px-1.5 py-1 text-[11px] font-medium capitalize transition-colors ${previewQuality===q?'border-violet-400 bg-violet-500/25 text-violet-100':'border-neutral-700 bg-neutral-800/70 text-neutral-300 hover:border-neutral-600 hover:text-white'}`} onClick={()=>selectPreviewQuality(q)}>{q}</button>)}
                  </div>
                </div>
                {supportsDropFrame(sequence.fps)&&<div className="flex items-center justify-between gap-3 border-t border-neutral-800 pt-2"><span>{ui('Drop-frame TC')}</span><ToggleSwitch label={ui('Drop-frame timecode')} checked={Boolean(sequence.dropFrame)} onChange={v=>commit({...sequence,dropFrame:v})}/></div>}
                <div className="space-y-1 border-t border-neutral-700 pt-2 text-[11px] text-neutral-400">
                  <p role="status" className={readyPreview?'text-emerald-300':undefined}>{native?ui('AVFoundation · Live'):direct?ui('WebView · Live'):readyPreview?(nativeProxy?ui('AVFoundation · Preview ready'):ui('WebView · Preview ready')):exporting?ui('Export has priority'):preparing?ui('Rendering {0}%{1}', previewJob?.progress||0, waitingToPlay?' · Play queued':''):backgroundPreview?ui('Preview pending'):ui('Preview on demand')}</p>
                  {direct&&matched.error&&<p role="status">{ui('Auto Match unavailable in Live')}</p>}
                  {directEnabled&&!direct&&(directFailure||directPlan.fallback||useNative&&liveEligible&&!nativeRecipe)&&<p role="status">{directFailure||directPlan.fallback||ui('Composited timeline · rendered preview')}</p>}
                </div>
              </>}
            </div>
          </div>}
        </div>
      </div>

      {audioFallback&&<div role="status" data-testid="audio-fallback" className="flex shrink-0 items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-950/30 px-2.5 py-1 text-xs text-amber-200"><span className="truncate">{audioFallback}</span><button type="button" onClick={()=>{setNativeProxyFailure(null);setAudioFallback('');resumeFallback.current=false;}} className="shrink-0 rounded border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-100 hover:bg-amber-500/25">{ui('Retry Native')}</button></div>}
      {previewError&&<p role="alert" className="shrink-0 text-xs text-red-300">{ui(previewError)}</p>}
    </section>

    {!previewFullscreen&&showSidePanel&&!panelLayout.stacked&&<EditorPanelDivider label={ui('Resize Clip Inspector')} orientation="vertical" direction={-1} value={panelLayout.inspectorWidth} min={editorInspectorMin} max={panelLayout.maxInspector} onChange={value=>{setPanelPrefs(current=>readEditorLayout({...current,inspectorWidth:value,libraryWidth:panelLayout.libraryWidth||current.libraryWidth}));}} onReset={()=>resetPanel('inspectorWidth')}/>}
    {!previewFullscreen&&(showInspector||rightPanelMode==='ai-gen')&&<div hidden={!showSidePanel} data-testid="editor-inspector-panel" className="min-h-0 min-w-0 shrink-0" style={panelLayout.stacked?{height:Math.min(300,panelLayout.upperHeight)}:{width:panelLayout.inspectorWidth}}>
      {libraryPreview&&<aside aria-label={ui('Source details')} className="studio-scroll h-full min-h-0 space-y-2.5 overflow-y-auto rounded-xl border border-neutral-800/90 bg-neutral-900/60 p-3">
        <h3 className="truncate text-sm font-semibold text-neutral-100">{libraryPreview.name}</h3>
        <p className="text-xs tabular-nums text-neutral-400">{uiDate(libraryPreview.createdAt)}</p>
        {sourceDetails}{promptDetails}
        <div className="space-y-2 border-t border-neutral-800 pt-2">
          <button type="button" disabled={binBusy} className={button+' w-full justify-center'} onClick={addSource}>
            <Plus size={13}/>{shooting?ui('Add reference'):ui('Add to timeline')}
          </button>
          {sourceAnchor&&<div className="space-y-1 rounded-lg border border-neutral-800 p-2">
            <p className="truncate text-[11px] text-neutral-300">V1 · {timelineTimecode(sourceAnchor.offset,sequence.fps)} · {assets.find(a=>a.id===sourceAnchor.clip.assetId)?.name}</p>
            <div className="flex flex-wrap gap-1">
              <button type="button" className={button} disabled={binBusy||exporting} onClick={()=>insertSource('before')}>{ui('Insert Before')}</button>
              <button type="button" className={button} disabled={binBusy||exporting} onClick={()=>insertSource('after')}>{ui('Insert After')}</button>
            </div>
            <p className="text-[11px] text-neutral-400">{ui('Uses free space, then moves picture and audio together.')}</p>
          </div>}
          <button type="button" disabled={binBusy} onClick={()=>{
            if(localSource)toggleSessionAsset(localSource);
            else void attachSharedAsset(libraryPreview as SharedAsset).then(a=>{if(a&&!sessionIds.has(a.id))toggleSessionAsset(a);});
          }} className={button+' w-full justify-center'}>
            {localSource&&sessionIds.has(localSource.id)?<><Minus size={12}/>{ui('Remove from session bin')}</>:<><Plus size={12}/>{ui('Add to session bin')}</>}
          </button>
          {localSource&&timelineAssetIds.has(localSource.id)&&<p className="text-[11px] text-emerald-300">{ui('Timeline clips stay in place.')}</p>}
          {onAssetsChanged&&<button type="button" disabled={binBusy||exporting} onClick={()=>void deleteSource(libraryPreview)}
            className="flex min-h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-xs font-medium text-red-200 hover:bg-red-500/20 disabled:opacity-40">
            <Trash2 size={13}/>{ui('Delete asset…')}
          </button>}
        </div>
      </aside>}
      <div className={libraryPreview?'hidden':'h-full min-h-0'}>
      {trial&&selected&&!shooting?<AuditionPanel original={selected} active={trial.candidate} rows={stackRowsForClip}
        frame={Math.round(playhead*sequence.fps)} choice={trial.choice} compare={trial.compare} playing={playing||waitingToPlay} error={trial.error??previewError}
        toggle={()=>void playTimeline()} select={tryChoice} rate={(id,mark)=>tryChoice(trial.choice,'B',{id,mark})}
        open={id=>{endTrial();openBundle(id);}} close={endTrial}
        apply={()=>{if(trial.compare==='B'&&commit(swapPicture(sequence,trial.candidate),true))endTrial();}}/>
        :review&&cut&&!shooting?<CutControls sequence={reviewSequence} target={review} setTarget={openReview} pre={preRoll} post={postRoll}
        setPre={setPreRoll} setPost={setPostRoll} playing={playing||waitingToPlay} play={()=>void playTimeline()} close={closeReview}
        match={()=>void alignCuts(review.id)} busy={!!bridgeNote?.busy} note={bridgeNote?.id===review.id?bridgeNote.text:undefined}
        canMatch={!!cutPair(sequence,{id:review.id,side:'In'})&&!!cutPair(sequence,{id:review.id,side:'Out'})&&!editSpan(sequence,review.id).locked}
        suggestion={proposal?.choice} choose={choice=>{if(proposal)setProposed({...proposal,choice});}} accept={acceptMatch}
        trim={()=>openEdit({kind:'Precision Trim',id:review.id})}/>
        :showMixer?<TrackMixer project={projectId} revision={revision} sequence={sequence} playback={playback} realtime={realtime}
          live={liveMeter} close={()=>setMixOpen(false)}
          range={inPoint!==null&&outPoint!==null&&outPoint>inPoint?{from:Math.round(inPoint*48000),to:Math.round(outPoint*48000)}:undefined}
          preview={(key,state)=>setStripDraft(key?{key,state}:undefined)}
          change={(key,state)=>commit({...sequence,trackStates:{...sequence.trackStates,[key]:{...sequence.trackStates?.[key],...state}}},true)}
          duck={duckMusicUnderVoice=>commit({...sequence,audioMix:{...sequence.audioMix,duckMusicUnderVoice}},true)}/>
        :sound?<SoundPanel edit={sound}/>
        :sessionPanel&&(!shooting||sessionPanel==='sound')?<ProductionSessionPanel soundDraft={activeSoundDraft} consumeSoundDraft={()=>{setActiveSoundDraft(undefined);consumeSoundDraft?.();}} mode={sessionPanel} projectId={projectId} revision={revision} sequence={sequence}
          studio={studio} onChangeStudio={(next,id)=>onChangeStudio?.(next,playhead,id)}
          assets={assets} selectedIds={validSelectedIds} playhead={playhead} store={takes?.store} active={editorActive&&!playing}
          soundRange={inPoint!==null&&outPoint!==null&&outPoint>inPoint?{from:Math.round(inPoint*48000),to:Math.round(outPoint*48000)}:undefined}
          selectSoundRange={range=>{
            setInPoint(seconds(range.from));setOutPoint(seconds(range.to));
            seek(seconds(range.from),true);
          }}
          compareKey={soundPreview?.key} compareSound={compareSound}
          flush={onFlushSave} gapLeft={selectedGap?.beforeClip.id} submitContinuation={async(request,frames)=>{
           if(!onFlushSave||!onGenerate)throw Error('Generation is unavailable.');
           if(pendingSound.current)throw Error('Another request is being submitted.');
           pendingSound.current=true;
           try{await submitContinuation({project:projectId,request,frames,sequence,save:onFlushSave,
             generate:request.bridge&&generateForGap?(prompt,_image,_video,params)=>generateForGap(
               gapTarget(sequence,sequenceId??'main',request.id,request.startFrame/sequence.fps,request.endFrame/sequence.fps,true),prompt,params):onGenerate,
             current:()=>sessionAlive.current?latestSequenceRef.current:undefined,refresh:lib=>{if(sessionAlive.current)onAssetsChanged?.(lib)},
             record:(request,refs)=>runSession({op:'continuity.request',request},refs)})}
           finally{pendingSound.current=false}
          }}
          logs={logs} submitSound={async(request,confirmed)=>{
            if(pendingSound.current)throw Error('A sound request is being submitted.');
            if(!onFlushSave)throw Error('Save this sequence first.');
            if(request.mode!=='guide'&&!confirmed)throw Error('Confirm sending this request first.');
            pendingSound.current=true;
            try{
              runSession({op:'sound.request',request});
              await submitSound({project:projectId,request,confirmed,save:onFlushSave,generate:onGenerate,
                current:()=>sessionAlive.current?latestSequenceRef.current:undefined,
                refresh:lib=>{if(sessionAlive.current)onAssetsChanged?.(lib)}});
            }finally{pendingSound.current=false;}
          }}
          run={runSession} switchPanel={showSession} shoot={directBundle} close={()=>setSessionPanel(undefined)}
          stop={stopSessionPlayback} seek={t=>seek(t,true)} select={id=>{setSelectedIds([id]);setLibraryPreview(null);setPreviewMode('timeline');}}
          onImport={lib=>onAssetsChanged?.(lib)} attach={id=>{const a=sharedAssets.find(x=>x.id===id);return a?attachSharedAsset(a):Promise.resolve(null)}}
          picture={id=>{setSelectedIds([id]);setExpanded(true);setSessionPanel(undefined)}}/>
        :editingStack&&selected&&takes?<TakeLanes key={selected.id} clip={selected} rows={stackRowsForClip} open={openBundle}
        locked={stackLocked} close={()=>setExpanded(false)} change={changeStack}/>:shooting?<ShotContext.Provider
          key={opened?.draft.id??'live'} value={{studio,onProduction,onGeneratorReturn:setReturnToGenerator,source:sourceTake,session:opened?.session?{...opened.session,bundle:liveShotBundle(sequence,opened.session)}:undefined,version:opened?.persistent?opened.draft:undefined,
            keepPrompt:text=>{try{if(opened.session.takeId)return commit(keepImportedPrompt(sequence,opened.session,text),true);runSession({op:'prompt.save',clipId:opened.session.clipId,text});return true}catch(e){setEditNotice(e.message);return false}},
            open:openBundle,savePlan,reveal:revealTake,place:(s,newTrack)=>placeReady(s.snapshotId,newTrack),close:()=>opened?.session?.guideDeliveryId?onProduction?.(opened.session.clipId):opened?.session?showSession('bundle'):setOpened(undefined)}}>{refs.inspector}</ShotContext.Provider>:(inspectorOpen||rightPanelMode==='ai-gen')&&(rightPanelMode==='ai-gen'?<TimelineGeneratePanel key={panelKey} panelPrompt={panelPrompt} consumePrompt={()=>setPanelPrompt(undefined)} savePrompt={saveFramePrompt}
            selectedClipId={selected?.id} studio={studio} sequenceId={sequenceId??'main'} liveScales={liveScales} onContinuity={()=>showSession('continuity')} projectId={projectId} assets={assets} sequence={sequence} playhead={playhead} selectedGap={selectedGap} onClearGap={()=>setSelectedGapId(null)} jobs={aiGenJobs} canGenerate={Boolean(onGenerate)} onSeek={t=>{player.current?.pause();seek(t,true);}} onDismissJob={id=>setAiGenJobs(old=>old.filter(j=>j.requestId!==id))} onInsertJob={handleInsertAiGenJob} onSubmitJob={handleSubmitAiGenJob} sceneRules={plan.directorState?.sceneRules} onChangeSceneRules={updateSequenceSceneRules} onSwitchToInspector={()=>setRightPanelMode('inspector')} onClose={toggleAiGen}/>:(adjustmentInspector||titleInspector||inspector||
          <div data-testid="empty-inspector" className="flex h-full min-h-0 flex-col rounded-xl border border-neutral-800/90 bg-neutral-900/60 p-3">
            <div className="flex items-center justify-between text-sm font-semibold text-neutral-200">
              {ui('Details')}
              <button type="button" className="h-7 w-7 rounded text-neutral-400 hover:bg-neutral-800 hover:text-white" data-tip="" aria-label={ui('Close clip inspector')} onClick={()=>setInspectorOpen(false)}>×</button>
            </div>
            <p className="m-auto max-w-48 text-center text-xs leading-5 text-neutral-400">{ui('Select a clip')}</p>
          </div>))}
      </div>
    </div>}
    </div>

    {!previewFullscreen&&<EditorPanelDivider label={ui('Resize Preview and Timeline')} orientation="horizontal" value={panelLayout.upperHeight} min={editorUpperMin} max={panelLayout.maxUpper} onChange={value=>monitorFocus?setFocusHeight(value/panelLayout.verticalBudget):resizePanel('upperFraction',value/panelLayout.verticalBudget)} onReset={()=>monitorFocus?setFocusHeight(0.73):resetPanel('upperFraction')}/>}

    {/* Bottom NLE Visual Timeline */}
    {!previewFullscreen&&<section aria-label={ui('Visual timeline')} className="ed-timeline select-none relative min-w-0 overflow-hidden rounded-xl border border-neutral-800 bg-neutral-900/70">
      <header ref={timelineHeader} className="flex min-w-0 flex-col gap-1 border-b border-neutral-800 bg-neutral-900 px-2.5 py-1.5 text-xs">
        <div data-testid="timeline-primary-toolbar" className="flex h-10 min-w-0 flex-nowrap items-center gap-1">
        <div className="ed-mode flex shrink-0 rounded-lg bg-neutral-950 p-0.5" aria-label={ui('Editor mode')}>
          {['Editing','Shooting'].map((mode,i)=><button key={mode} type="button" aria-pressed={shooting===!!i} onClick={()=>changeMode(!!i)}
            {...(shooting!==!!i&&shortcutHint(shortcuts.switchMode,ui(shooting?'Switch to Editing':'Switch to Shooting')))}
            className="min-h-8 rounded-md px-3 font-semibold text-neutral-400 aria-pressed:bg-teal-800 aria-pressed:text-white">{ui(mode)}</button>)}
        </div>
        <TimelineToolbarScroll>
        {shooting&&onCameraTake&&<button type="button" data-testid="connect-camera" disabled={exporting}
          className={timelineTool+' text-teal-200 border-teal-700'} onClick={()=>{
            if(!desktop&&!['localhost','127.0.0.1','[::1]'].includes(window.location.hostname)){
              setEditNotice(ui('Open Connect Camera on the Mac, then scan its QR code on the phone.'));
              return;
            }
            player.current?.pause();sourcePlayer.current?.pause();autoplay.current=false;
            setPlaying(false);setGuidePlaying(false);setLibraryPreview(null);setCameraOpen(true);
          }}><Camera size={16}/>{ui('Connect Camera')}</button>}
        {hybridHost&&studio&&<button type="button" data-testid="open-hybrid" disabled={exporting}
          title={ui('Hybrid production')} className={timelineTool+' text-teal-200 border-teal-700'} onClick={()=>{
            player.current?.pause();sourcePlayer.current?.pause();autoplay.current=false;
            setPlaying(false);setGuidePlaying(false);setLibraryPreview(null);setHybridOpen(true);
          }}><Images size={16}/>{ui('Hybrid production')}</button>}
        {shooting&&savedShots.length>0&&<select aria-label={ui('Shooting Bundle')} className="h-8 max-w-36 rounded-md border border-neutral-700 bg-neutral-950 px-2"
          value={opened?.session?.clipId??''} onChange={e=>{
            const id=e.target.value;
            setLibraryPreview(null);
            if(!id){setOpened(undefined);return;}
            setSelectedIds([id]);directBundle(id);
          }}>
          <option value="">{ui('Scene tracks')}</option>
          {savedShots.map((clip,index)=><option key={clip.id} value={clip.id}>
            {index+1} · {assets.find(a=>a.id===clip.assetId)?.name??clip.id}
          </option>)}
        </select>}
        <button type="button" data-testid="open-timeline-sound" data-tip={ui('Sound Studio')} className={timelineTool+' aria-pressed:bg-teal-800'} aria-pressed={sessionPanel==='sound'}
          onClick={()=>sessionPanel==='sound'?setSessionPanel(undefined):showSession('sound')}><AudioLines size={16}/><span className="sr-only">{ui('Sound Studio')}</span></button>
        {!shooting&&<>
          <button type="button" data-testid="open-script" data-tip="" aria-label={ui('Script')} className={timelineTool+' aria-pressed:bg-teal-800'} aria-pressed={sessionPanel==='script'}
            onClick={()=>sessionPanel==='script'?setSessionPanel(undefined):showSession('script')}><ScrollText size={15}/><span className="hidden 2xl:inline">{ui('Script')}</span></button>
          <button type="button" data-testid="open-radio" data-tip="" aria-label={ui('Radio Play')} className={timelineTool+' aria-pressed:bg-teal-800'} aria-pressed={sessionPanel==='radio'}
            onClick={()=>sessionPanel==='radio'?setSessionPanel(undefined):showSession('radio')}><Radio size={15}/><span className="hidden 2xl:inline">{ui('Radio Play')}</span></button>
          <button type="button" data-testid="open-story" data-tip="" aria-label={ui('Story')} className={timelineTool+' aria-pressed:bg-teal-800'} aria-pressed={sessionPanel==='story'}
            onClick={()=>sessionPanel==='story'?setSessionPanel(undefined):showSession('story')}><Network size={15}/><span className="hidden 2xl:inline">{ui('Story')}</span></button>
          <button type="button" data-testid="open-delivery" data-tip="" aria-label={ui('Delivery')} className={timelineTool+' aria-pressed:bg-teal-800'} aria-pressed={sessionPanel==='delivery'}
            onClick={()=>sessionPanel==='delivery'?setSessionPanel(undefined):showSession('delivery')}><PackageCheck size={15}/><span className="hidden 2xl:inline">{ui('Delivery')}</span></button>
          <button type="button" className={timelineTool} aria-label={ui('Add title')} title={ui('Add title / lyric at playhead')} onClick={()=>addTitleAt(playhead)}><Type size={15}/></button>
          {onMotionSaved&&<button type="button" data-testid="open-motion" className={timelineTool}
            title={'Motion · '+(motion?ui('Motion graphics'):ui('Select a shot or an unlocked Motion clip.'))} aria-label={ui('Motion graphics')}
            disabled={!motion} onClick={()=>openMotion()}><WandSparkles size={15}/><span className="hidden xl:inline">{'Motion'}</span></button>}
          {onExplainer&&<button type="button" data-testid="open-explainer" className={timelineTool}
            title={'HyperFrames · '+ui('Explainer')} aria-label={ui('Explainer')} disabled={!motionAvailable||!!motionDraft}
            onClick={()=>{stopSessionPlayback();stopShuttle();setContextMenu(null);setCanvasEditMode(false);onExplainer();}}>
            <Film size={15}/><span className="hidden xl:inline">{ui('Explainer')}</span>
          </button>}
        </>}
        <div className="flex items-center gap-0.5">
          <button type="button" className={iconBtn} disabled={!activeHistory.past.length} aria-label={ui('Undo')} {...shortcutHint(shortcuts.undo,ui('Undo'))} onClick={()=>undo()}><Undo2 size={14}/></button>
          <button type="button" className={iconBtn} disabled={!activeHistory.future.length} aria-label={ui('Redo')} {...shortcutHint(shortcuts.redo,ui('Redo'))} onClick={()=>undo(true)}><Redo2 size={14}/></button>
        </div>
        <div className="h-4 w-px bg-neutral-800" aria-hidden="true"/>
        <button type="button" className={timelineTool} disabled={shooting?!refs.canSplit:!sequence.clips.length&&!selectedAudio&&!selectedOverlay} aria-label={ui('Split at playhead')} {...shortcutHint(shortcuts.split,ui('Split at playhead'))} onClick={shooting?refs.split:split}><Scissors size={15}/></button>
        <button type="button" data-testid="snap-toggle" aria-label={ui('Toggle timeline snap')} aria-pressed={snapEnabled} title={snapEnabled?ui('Snap ON — playhead & clips snap to markers and edges (click to turn OFF for free spacing)'):ui('Snap OFF — drag freely without snapping')} onClick={()=>setSnapEnabled(v=>!v)} className={`${button} ${snapEnabled?'border-cyan-400/70 bg-cyan-500/20 text-cyan-100':'border-neutral-700 text-neutral-400'}`}>
          <Magnet size={14}/><span className="text-[12px]">{snapEnabled?'ON':'OFF'}</span>
        </button>
        {shooting?<><button type="button" className={timelineTool} onClick={refs.addTrack} aria-label={ui('+ Reference track')}
          title={ui('+ Reference track')+' · '+plan.tracks.length+' '+ui('tracks ·')+' '+refs.count+' '+ui('active')}>
          <ListPlus size={17}/><span className="sr-only">{ui('+ Reference track')}</span>
        </button>
          {refs.tools}
        </>:<>
          {!shooting&&<div role="group" aria-label={ui('Selection actions')} className="ed-edit-actions flex h-9 shrink-0 items-center gap-1 whitespace-nowrap [&>*]:shrink-0">
            <div className="flex items-center gap-0.5">{editTools(true)}</div>
            <div className="h-4 w-px bg-neutral-800" aria-hidden="true"/>
            {parkedGap&&<>
              <button type="button" className={button} onClick={()=>openReview({id:parkedGap.beforeClip.id,side:'Out'})}>{ui('Compare gap')}</button>
              <button type="button" className={button} onClick={()=>openGapFill(parkedGap)}><Sparkles size={12}/>{ui('Fill Gap with AI')}</button>
              <button type="button" className={button} onClick={()=>runRippleCloseGap(parkedGap)}>{ui('Close Gap (Ripple)')}</button>
            </>}
            {canSound&&<button type="button" className={button+' aria-pressed:bg-teal-800'} aria-pressed={!!sound&&!showMixer} data-testid="edit-sound"
              title={ui('Expand waveform · J/L cuts, crossfades and volume automation')} onClick={toggleSound}>{ui('Sound edit')}</button>}
            {sessionVisual&&<button type="button" data-testid="edit-bundle" className={button+' aria-pressed:bg-teal-800'} aria-pressed={sessionPanel==='bundle'}
              onClick={()=>sessionPanel==='bundle'?setSessionPanel(undefined):showSession('bundle')}>{ui('Bundle')}</button>}
            {validSelectedIds.length>1&&<button type="button" className={button} onClick={()=>setStackDialog('Stack')}>{ui('Stack as Takes…')}</button>}
            {selected?.stackOrigin&&<button type="button" disabled={stackLocked} className={button} onClick={()=>setStackDialog('Unstack')}>{ui('Unstack…')}</button>}
            {stack&&!trial&&<button type="button" disabled={stackLocked} className={button} onClick={beginTrial}>{ui('Audition…')}</button>}
            {stack&&takes&&!trial&&<>
              <button className={button} aria-expanded={expanded} data-testid="expand-takes" onClick={()=>{setSessionPanel(undefined);setExpanded(!expanded)}}>{ui('Takes (')}{stackRowsForClip.length}{ui(') · Comp')} {stack.active} ▾</button>
              <button className={button} onClick={()=>openBundle((chosenTake??activeComp(stack).segments[0]).takeId)}>{ui('Open in Shooting')}</button>
            </>}
            {activeSelectedSet.size>=2&&<button type="button" data-testid="link-clips-btn" className={`${button} border-violet-400/70 bg-violet-500/20 text-violet-100`} aria-label={ui('Link selected clips')} {...shortcutHint(shortcuts.link,ui('Link selected video & audio clips together'))} onClick={linkSelected}>
              <Link2 size={12}/><span className="hidden sm:inline">{ui('Link (')}{activeSelectedSet.size})</span>
            </button>}
            {selectedHasLinked&&<button type="button" data-testid="unlink-clips-btn" className={`${button} border-amber-400/60 bg-amber-500/15 text-amber-100`} aria-label={ui('Unlink clips')} {...shortcutHint(shortcuts.unlink,ui('Unlink grouped clips'))} onClick={unlinkSelected}>
              <Unlink size={12}/><span className="hidden sm:inline">{ui('Unlink')}</span>
            </button>}
            {activeSelectedSet.size>=2&&<span className="inline-flex items-center gap-1 rounded-md border border-violet-500/40 bg-violet-500/15 px-1.5 py-0.5 text-[10px] font-medium text-violet-200">
              {activeSelectedSet.size} {ui('selected')}
              <button type="button" aria-label={ui('Clear multi-selection')} onClick={clearSelection} className="text-violet-300 hover:text-white">×</button>
            </span>}
            {selected&&!shooting&&<button type="button" className={button} disabled={!switchable.length} onClick={toggleClips}>{enabled?ui('Disable'):ui('Enable')} {ui('clip · V')}</button>}
      {selected&&preview?.kind==='video'&&<button type="button" className={button} disabled={Boolean(mvToolBusy)||selected.locked} aria-label={ui('Extract audio from selected clip')} title={ui('Extract audio to an independent Audio track')} onClick={()=>void extractAudioForClip(selected,preview)}>
              <Music size={12}/><span className="hidden md:inline">{mvToolBusy==='Extracting audio…'?ui('Extracting…'):ui('Extract Audio')}</span>
            </button>}
            {selected&&preview?.kind!=='image'&&<label className="hidden lg:inline-flex items-center gap-1.5 rounded-lg border border-neutral-800 bg-neutral-950/70 px-2 py-1 text-[11px] text-neutral-300" title={ui('Selected clip volume')}>
              <Volume2 size={12} className="text-violet-300"/>
              <input aria-label={ui('Quick clip volume')} type="range" disabled={selected.locked} min={0} max={2} step={0.05} value={valueAt(selected,'volume',keyTime(selected))} onChange={e=>changeAudio(selected,'volume',Number(e.target.value))} className="w-16 accent-violet-500"/>
              <span className="w-8 text-right font-mono text-[10px] text-violet-200">{Math.round(valueAt(selected,'volume',keyTime(selected))*100)}%</span>
            </label>}
          </div>}
        <button type="button" className={timelineTool} disabled={overlayTracks>=maxOverlayTracks} aria-label={ui('Add video track')}
          title={overlayTracks>=maxOverlayTracks?ui('Video track limit reached'):ui('Add V')+(overlayTracks+2)+' ' + ui('above the current video tracks')}
          onClick={()=>{if(commit({...sequence,overlayTrackCount:overlayTracks+1},true)){
            setEditNotice('Added V'+(overlayTracks+2));
            requestAnimationFrame(()=>timelineCanvas.current?.querySelector('[data-video-track-key="V'+(overlayTracks+2)+'"]')?.scrollIntoView({block:'nearest',inline:'nearest'}));
          }}}><VideoIcon size={15}/><Plus size={11}/></button>
        <div className="inline-flex shrink-0 items-center gap-1 text-xs text-neutral-200" title={ui('Keep later V1 clips in place when moving a clip to another track')}>
          {ui('Keep Gap')} <ToggleSwitch label={ui('Keep Gap')} checked={keepGap} onChange={setKeepGap}/>
        </div>
        <button type="button" data-testid="select-forward-btn" className={timelineTool} disabled={!sequence.clips.length&&!sequence.audio.length&&!(sequence.overlays?.length)&&!(sequence.titles?.length)} aria-label={ui('Select forward from playhead')} title={ui('Select all unlocked video & audio clips from playhead forward to move together')} onClick={selectForwardFromPlayhead}>
          <ArrowRightFromLine size={15}/>
        </button>
        <div className="relative">
          <button ref={gapToolbarButton} type="button" data-testid="insert-gap-btn" aria-expanded={gapPopoverOpen} aria-label={ui('Insert ripple gap at playhead')} title={ui('Insert a whole-second gap at playhead, rippling all unlocked tracks together (locked tracks like BGM stay put)')} onClick={()=>setGapPopoverOpen(v=>!v)} className={`${button} ${gapPopoverOpen?'border-teal-400 bg-teal-500/20 text-teal-100':''}`}>
            <Plus size={12}/><span className="hidden sm:inline">{ui('Gap')}</span>
          </button>
          {gapPopoverOpen&&<TimelineToolbarPopover anchor={gapToolbarButton} onClose={()=>setGapPopoverOpen(false)}>
            <div className="flex items-center justify-between">
              <span className="font-semibold text-teal-200">{ui('Insert Gap at Playhead')}</span>
              <button type="button" onClick={()=>setGapPopoverOpen(false)} className="text-neutral-400 hover:text-white">✕</button>
            </div>
            <div className="grid grid-cols-4 gap-1">
              {[3,5,8,10].map(sec=><button key={sec} type="button" aria-pressed={gapInsertSec===sec} onClick={()=>setGapInsertSec(sec)} className={`rounded-md border py-1 font-mono text-[11px] font-semibold ${gapInsertSec===sec?'border-teal-400 bg-teal-500/25 text-teal-100':'border-neutral-800 bg-neutral-900 text-neutral-300 hover:border-neutral-600'}`}>+{sec}{ui('s')}</button>)}
            </div>
            <label className="flex items-center justify-between gap-2 text-[11px] text-neutral-300">
              <span>{ui('Duration (seconds)')}</span>
              <input type="number" min={1} max={60} step={1} value={gapInsertSec} onChange={e=>setGapInsertSec(Math.max(1,Math.min(60,Math.round(Number(e.target.value)||5))))} className="w-16 rounded border border-neutral-700 bg-neutral-900 px-2 py-1 text-right font-mono text-neutral-100"/>
            </label>
            <div className="flex items-center justify-between gap-2 text-[11px] text-neutral-300">
              <span>{ui('Split clips at playhead')}</span>
              <ToggleSwitch label={ui('Split clips at playhead')} checked={gapSplitCrossing} onChange={setGapSplitCrossing}/>
            </div>
            <p className="text-[10px] leading-snug text-neutral-400">
              {ui('Shifts all unlocked tracks (V1, overlays, titles, audio & guides) right together. Lock (🔒) BGM tracks to keep them in place.')}
            </p>
            <div className="flex gap-1.5">
              <button type="button" data-testid="confirm-insert-gap-btn" onClick={()=>runInsertGapAtPlayhead(gapInsertSec,false)} className="flex-1 rounded-lg border border-teal-500/60 bg-teal-600/25 px-2 py-1.5 text-[11px] font-semibold text-teal-100 hover:bg-teal-600/40">
                {ui('Insert +')}{gapInsertSec}{ui('s')}
              </button>
              <button type="button" data-testid="confirm-insert-gap-ai-btn" onClick={()=>runInsertGapAtPlayhead(gapInsertSec,true)} className="flex-1 rounded-lg bg-violet-600 px-2 py-1.5 text-[11px] font-semibold text-white hover:bg-violet-500">
                +{gapInsertSec}{ui('s & AI Fill')}
              </button>
            </div>
          </TimelineToolbarPopover>}
        </div>
        <button type="button" data-testid="add-adjustment-btn" className={timelineTool} aria-label={ui('Add adjustment layer')} data-tip={ui('Add Adjustment Layer (color/LUT grade across all clips underneath)')} onClick={()=>addAdjustmentAt(playhead)}><Palette size={15} className="text-teal-300"/></button>
        <button type="button" className={`${button} ${aiGenVisible?'border-violet-400 bg-violet-500/20 text-violet-100':''}`} aria-label={ui('AI Generate at Playhead')} {...shortcutHint(shortcuts.aiGen,ui('Generate AI clip at playhead'))} aria-pressed={aiGenVisible} onClick={toggleAiGen}><Sparkles size={15} className="text-violet-300"/><span className="hidden xl:inline">{ui('AI Gen')}</span></button>
        <button type="button" data-testid="open-timeline-agent-btn" className={`${button} ${agentOpen?'border-teal-400 bg-teal-500/20 text-teal-100':''}`} aria-label={ui('AI Timeline Co-Pilot')} {...shortcutHint(shortcuts.timelineAgent,ui('AI Timeline Co-Pilot — plan transitions, LUTs, gaps & audits with 1-Undo preview'))} onClick={()=>setAgentOpen(true)}><Bot size={15} className="text-teal-300"/><span className="hidden xl:inline">{ui('Co-Pilot')}</span></button>
        </>}
        <div role="group" aria-label={ui('Markers')} className="inline-flex shrink-0 items-center gap-0.5 rounded-lg border border-neutral-700 bg-neutral-950 p-0.5">
          <button type="button" className={iconBtn} title={ui('Previous marker')} aria-label={ui('Previous marker')} disabled={!markers.some(m=>m.time<playhead-1/sequence.fps/2)} onClick={()=>{const m=markers.filter(x=>x.time<playhead-1/sequence.fps/2).at(-1);if(m){player.current?.pause();seek(m.time,true);setActiveMarkerId(m.id);}}}><ChevronLeft size={16}/></button>
          <button type="button" className={iconBtn} aria-label={ui('Add marker')} {...shortcutHint(shortcuts.marker,ui('Add marker at playhead'))} onClick={()=>addMarkerAt(playhead)}><Flag size={15} className="text-amber-300"/></button>
          <button type="button" className={iconBtn} title={ui('Next marker')} aria-label={ui('Next marker')} disabled={!markers.some(m=>m.time>playhead+1/sequence.fps/2)} onClick={()=>{const m=markers.find(x=>x.time>playhead+1/sequence.fps/2);if(m){player.current?.pause();seek(m.time,true);setActiveMarkerId(m.id);}}}><ChevronRight size={16}/></button>
        </div>
        {(inPoint!==null||outPoint!==null)&&<span data-testid="io-loop-badge" className="inline-flex items-center gap-1 rounded-md border border-teal-400/50 bg-teal-500/15 px-1.5 py-0.5 font-mono text-[10px] text-teal-100">
          <button type="button" aria-pressed={loopInOut} title={ui('Toggle I–O Loop playback')} onClick={()=>setLoopInOut(v=>!v)} className={loopInOut?'font-semibold text-teal-200':'text-neutral-400 line-through'}>
            I–O {inPoint!==null?timelineTimecode(inPoint,sequence.fps):'0:00'}→{outPoint!==null?timelineTimecode(outPoint,sequence.fps):ui('end')}
          </button>
          <button type="button" aria-label={ui('Clear In Out range')} {...shortcutHint(shortcuts.clearInOut,ui('Clear In / Out'))} onClick={()=>{setInPoint(null);setOutPoint(null);}} className="text-teal-300 hover:text-white">×</button>
        </span>}
        {!shooting&&<>
        <span className="hidden px-1 text-[11px] text-neutral-400 2xl:inline">{sequence.clips.length} {ui('clips')}{placements.length>0&&' ' + ui('· {0} nested', placements.length)}</span>
        <button type="button" data-testid="open-mixer" aria-label={ui('Mixer')} title={ui('Track mixer')} disabled={!!trial||!!review} className={timelineTool+' aria-pressed:bg-teal-800'} aria-pressed={showMixer}
          onClick={toggleMixer}><SlidersVertical size={15}/></button>
        {onAppendApproved&&<button type="button" className={timelineTool} aria-label={ui('Append approved takes')} title={ui('Append approved takes')} onClick={onAppendApproved}><Sparkles size={14}/><Plus size={10}/></button>}
        <button type="button" className={timelineTool} aria-label={ui('Analyze cuts')} title={analyzing?ui('Analyzing…'):ui('Analyze cuts')} disabled={analyzing||!videoSources.length} onClick={()=>void analyzeCuts()}><ScanLine size={15} className={analyzing?'animate-pulse':''}/></button>
        {sceneStatus&&<span role="status" className="text-[11px] text-neutral-400">{ui(sceneStatus)} · {sceneMarkers.length} {ui('possible cuts')}</span>}
        {sceneMarkers.length>0&&<><button type="button" className={timelineTool} title={ui('Previous detected cut')} aria-label={ui('Previous detected cut')} disabled={!sceneMarkers.some(m=>m.time<playhead-1/sequence.fps/2)} onClick={()=>{const marker=sceneMarkers.filter(m=>m.time<playhead-1/sequence.fps/2).at(-1);if(marker){player.current?.pause();select(marker.clipId);seek(marker.time,true);}}}><StepBack size={14}/></button><button type="button" className={timelineTool} title={ui('Next detected cut')} aria-label={ui('Next detected cut')} disabled={!sceneMarkers.some(m=>m.time>playhead+1/sequence.fps/2)} onClick={()=>{const marker=sceneMarkers.find(m=>m.time>playhead+1/sequence.fps/2);if(marker){player.current?.pause();select(marker.clipId);seek(marker.time,true);}}}><StepForward size={14}/></button></>}
        </>}
        </TimelineToolbarScroll>
          <div className="ed-zoom ml-auto flex shrink-0 items-center gap-1.5">
            <button type="button" className={button} onClick={fitTimeline} {...shortcutHint(shortcuts.fitTimeline,ui('Fit timeline'))}>{ui('Fit')}</button>
            {trackHeight.control}
            <button type="button" className={button} aria-label={ui('Zoom timeline out')} {...shortcutHint(shortcuts.zoomOut,ui('Zoom out'))} onClick={()=>changeZoom(zoom*0.8)}>−</button>
            <label className="flex items-center gap-1.5 text-neutral-400"><input aria-label={ui('Timeline zoom')} aria-valuetext={ui('{0} pixels per second', Math.round(zoom))} className="w-20 accent-violet-500" type="range" min="0" max="100" value={Math.min(100,Math.log(Math.max(minZoom,zoom)/minZoom)/Math.log(maxZoom/minZoom)*100)} onChange={e=>changeZoom(minZoom*Math.pow(maxZoom/minZoom,Number(e.target.value)/100))}/></label>
            <button type="button" className={button} aria-label={ui('Zoom timeline in')} {...shortcutHint(shortcuts.zoomIn,ui('Zoom in'))} onClick={()=>changeZoom(zoom*1.25)}>+</button>
            <button type="button" className={`${button} ${zoom/sequence.fps>=60?'border-violet-400 bg-violet-500/20 text-violet-100':''}`} aria-pressed={zoom/sequence.fps>=60} onClick={()=>changeZoom(maxZoom)} title={ui('1 frame')}><ZoomIn size={15}/><span>{ui('1 frame')}</span></button>
          </div>
        </div>
      </header>
      <div ref={playheadGrid} className="relative">
      {/* The head and stem share one positioned element, above both viewports. */}
      <div className="pointer-events-none absolute inset-y-0 left-24 right-0 -ml-1.5 overflow-clip sm:left-28">
        <div className="absolute inset-y-0 z-20 flex w-3 flex-col"
          style={{left:'calc('+(playhead*zoom)+'px - var(--timeline-scroll,0px))'}}>
          <div data-testid="timeline-playhead-handle" className="pointer-events-auto h-7 w-3 shrink-0 cursor-ew-resize touch-none" {...playheadEvents}>
            <div className="h-5 w-3 rounded-b border border-white bg-violet-400 shadow"/>
            <div className="mx-auto h-2 w-px bg-white"/>
          </div>
          <div data-testid="timeline-playhead-line" className="w-3 flex-1 cursor-ew-resize touch-none"
            style={{pointerEvents:shooting?'none':'auto'}} {...playheadEvents}>
            <div className="mx-auto h-full w-px bg-white"/>
          </div>
        </div>
      </div>
      {/* Pinned Time Ruler (stays fixed when scrolling tracks vertically) */}
      <div data-testid="timeline-ruler-bar" className="flex border-b border-neutral-800 bg-neutral-900/95">
        <div className="flex h-7 w-24 shrink-0 items-center justify-center gap-1 border-r border-neutral-800 px-2 font-mono text-[10px] tabular-nums text-violet-200 sm:w-28">
          <span>{timelineTimecode(playhead,sequence.fps)}</span>
          {shuttleSpeed!==0&&shuttleSpeed!==1&&<span data-testid="shuttle-badge" className="rounded bg-amber-500/25 px-1 text-[9px] font-bold text-amber-200">{shuttleSpeed<0?`◀◀${Math.abs(shuttleSpeed)}×`:`▶▶${shuttleSpeed}×`}</span>}
        </div>
        <div className="min-w-0 flex-1 overflow-clip">
          <div data-testid="timeline-ruler" className="relative h-7 select-none bg-neutral-900/80" style={{width:canvasWidth,left:'calc(0px - var(--timeline-scroll,0px))'}}
            {...playheadEvents}>
            {!shooting&&sequence.session?.beats.map((b,i)=><button type="button" key={b.id} title={b.label+' · '+b.intent}
              aria-label={ui('Go to beat') + ' '+(i+1)+' '+b.label} data-testid="scene-beat"
              onClick={()=>seek(seconds(b.from),true)}
              style={{left:seconds(b.from)*zoom,width:Math.max(2,seconds(b.to-b.from)*zoom-1)}}
              className="absolute bottom-0 z-10 h-3.5 truncate rounded-sm border-l border-teal-300 bg-teal-900/80 px-1 text-left text-[10px] text-teal-100 hover:bg-teal-700">
              {i+1} · {b.label}</button>)}
            {ruler.ticks.map(time=><div key={time} className="pointer-events-none absolute inset-y-0 border-l border-neutral-700" style={{left:time*zoom}}><span className="ml-1 whitespace-nowrap font-mono text-[10px] text-neutral-400">{timelineTimecode(time,ruler.step%1!==0?sequence.fps:undefined)}</span></div>)}
            {(inPoint!==null||outPoint!==null)&&<div data-testid="timeline-io-range" className="pointer-events-none absolute inset-y-0 z-[12] border-x-2 border-teal-400 bg-teal-400/20"
              style={{
                left:(inPoint??0)*zoom,
                width:Math.max(4,((outPoint??duration)-(inPoint??0))*zoom),
              }}/>}
            <input data-ui-role="timeline-playhead" aria-label={ui('Timeline playhead')} className="pointer-events-none absolute inset-y-0 left-0 z-10 h-full opacity-0" style={{width:Math.max(1,duration*zoom)}} type="range" min={0} max={duration||1} step={1/sequence.fps} value={playhead} onChange={e=>{const raw=Number(e.target.value);const snapped=findSnapTime(raw,snapTargetsFor(undefined,false),zoom,sequence.fps,snapEnabled);seek(snapped.time);}}/>
            {markers.map(marker=>{
              const pinColor=marker.color==='rose'?'bg-rose-400':marker.color==='emerald'?'bg-emerald-400':marker.color==='sky'?'bg-sky-400':marker.color==='violet'?'bg-violet-400':'bg-amber-400';
              return <button key={marker.id} type="button" data-testid="timeline-marker" aria-label={ui('Marker: {0} at {1}', marker.label, timelineTimecode(marker.time,sequence.fps))} title={`${marker.label} (${timelineTimecode(marker.time,sequence.fps)})`}
                onClick={e=>{e.stopPropagation();player.current?.pause();seek(marker.time);setActiveMarkerId(id=>id===marker.id?null:marker.id);}}
                className={`absolute top-1 z-20 -translate-x-1/2 p-0.5 ${activeMarkerId===marker.id?'ring-2 ring-white rounded-sm':''}`} style={{left:marker.time*zoom}}>
                <span className={`block h-2.5 w-2.5 rotate-45 rounded-[2px] border border-neutral-950 ${pinColor}`}/>
              </button>;
            })}
            {snapGuideTime!==null&&<div aria-hidden className="pointer-events-none absolute inset-y-0 z-[22] w-px bg-cyan-300 shadow-[0_0_6px_rgba(34,211,238,0.9)]" style={{left:snapGuideTime*zoom}}/>}
          </div>
        </div>
      </div>
      <div data-testid="timeline-track-viewport" className="select-none studio-scroll min-h-0 overflow-y-auto bg-neutral-950/60" style={{height:Math.max(120,panelLayout.trackHeight-28)}}>
      <div className="flex min-h-full">
        <div ref={trackHeight.column} className="w-24 sm:w-28 shrink-0 border-r border-neutral-800 bg-neutral-900/90 text-[11px] text-neutral-400">
          {shooting&&<div className="contents" onPointerDownCapture={()=>{if(libraryPreview)setLibraryPreview(null);}} onFocusCapture={()=>{if(libraryPreview)setLibraryPreview(null);}}>{refs.labels}</div>}
          <div className="flex h-12 items-center justify-between gap-1 border-b border-neutral-800 px-2">
            <div><span className="font-mono font-semibold text-amber-300">T1</span> <span className="text-[10px] text-neutral-500">{ui('Titles')}</span></div>
            <button type="button" aria-label={ui('Add title on T1')} title={ui('Add title at playhead')} onClick={()=>addTitleAt(playhead)} className="rounded bg-neutral-800 px-1.5 py-0.5 text-[10px] text-amber-200 hover:bg-neutral-700">+</button>
          </div>
          {(sequence.adjustments?.length||0)>0&&<div className="flex h-10 items-center justify-between gap-1 border-b border-neutral-800 px-2">
            <div><span className="font-mono font-semibold text-teal-300">ADJ</span> <span className="text-[10px] text-neutral-500">{ui('Grade')}</span></div>
            <button type="button" aria-label={ui('Add adjustment layer')} onClick={()=>addAdjustmentAt(playhead)} className="rounded bg-neutral-800 px-1.5 py-0.5 text-[10px] text-teal-200 hover:bg-neutral-700">+</button>
          </div>}
          <div className="flex h-7 items-center gap-1 border-b border-neutral-800 bg-neutral-900/95 px-1.5">
            {overlayTracks<maxOverlayTracks&&<button type="button" data-testid="add-video-track-above" aria-label={ui('Add video track above')} title={ui('Add new video track above V1')} onClick={()=>commit({...sequence,overlayTrackCount:Math.min(4,overlayTracks+1)},true)} className="inline-flex flex-1 items-center justify-center gap-0.5 rounded border border-indigo-500/40 bg-indigo-500/10 px-1 py-0.5 text-[9px] font-medium text-indigo-200 hover:bg-indigo-500/20"><Plus size={9}/>{ui('Above')}</button>}
            {underlayTracks<2&&<button type="button" data-testid="add-video-track-below" aria-label={ui('Add video track below')} title={ui('Add new video track below V1')} onClick={()=>commit({...sequence,underlayTrackCount:Math.min(2,underlayTracks+1)},true)} className="inline-flex flex-1 items-center justify-center gap-0.5 rounded border border-emerald-500/40 bg-emerald-500/10 px-1 py-0.5 text-[9px] font-medium text-emerald-200 hover:bg-emerald-500/20"><Plus size={9}/>{ui('Below')}</button>}
          </div>
          {Array.from({length:overlayTracks},(_,i)=>laneHeader(videoTrackKey(overlayTracks-i-1)))}
          {laneHeader('V1')}
          {editingStack&&stackRowsForClip.map(row=><div key={row.id} className="flex h-10 items-center border-b border-neutral-800 px-2">
            <button type="button" className="h-8 truncate text-left text-teal-200 hover:underline" title={row.prompt} onClick={()=>openBundle(row.id)}>{ui('Take')} {row.number} ↗</button>
          </div>)}
          {Array.from({length:underlayTracks},(_,i)=>laneHeader(videoTrackKey(-1-i)))}
          {sound&&<SoundLabel edit={sound}/>}
          {Array.from({length:trackCount},(_,i)=>laneHeader('A'+(i+1)))}
          {trackCount<16&&<div className="flex h-8 items-center border-b border-neutral-800/60 px-2"><button type="button" aria-label={ui('Add audio track')} className="inline-flex w-full items-center justify-center gap-1 rounded border border-neutral-700/80 bg-neutral-800/70 px-1.5 py-0.5 text-[10px] font-medium text-neutral-300 hover:border-neutral-600 hover:text-white" onClick={()=>commit({...sequence,audioTrackCount:Math.min(16,trackCount+1)},true)}><Plus size={10}/>{ui('Audio track')}</button></div>}
        </div>
        <div ref={timelineScroll}
          onWheel={e=>{
            const el=e.currentTarget;
            // Trackpad pinch-zoom (ctrlKey) or Option/Alt + wheel zooms anchored under cursor
            if(e.ctrlKey||e.altKey){
              e.preventDefault();
              const rect=el.getBoundingClientRect();
              const mouseX=Math.max(0,e.clientX-rect.left);
              const anchorTime=(el.scrollLeft+mouseX)/zoom;
              const factor=Math.exp(-e.deltaY*0.004);
              const nextZoom=Math.max(minZoom,Math.min(maxZoom,zoom*factor));
              if(Math.abs(nextZoom-zoom)>0.01){
                changeZoom(nextZoom);
                requestAnimationFrame(()=>{
                  if(!timelineScroll.current)return;
                  const targetLeft=Math.max(0,anchorTime*nextZoom-mouseX);
                  timelineScroll.current.scrollLeft=targetLeft;
                  syncGrid(timelineScroll.current);
                });
              }
              return;
            }
            // Shift + vertical wheel pans timeline horizontally
            if(e.shiftKey&&Math.abs(e.deltaY)>Math.abs(e.deltaX)){
              e.preventDefault();
              el.scrollLeft+=e.deltaY;
              syncGrid(el);
            }
          }}
          onScroll={e=>{const element=e.currentTarget;syncGrid(element);setViewport({left:element.scrollLeft,width:element.clientWidth});}} className="min-w-0 flex-1 overflow-x-auto">
          <div ref={timelineCanvas} data-testid="timeline-canvas"
            onPointerDownCapture={beginCopy} onPointerMoveCapture={e=>updateCopy(e)}
            onPointerUpCapture={e=>updateCopy(e,true)} onPointerCancelCapture={cancelCopy} className="relative min-h-52" style={{width:canvasWidth}}
            onPointerDown={e=>{
              if(e.button!==0||(e.target as HTMLElement).closest('button,[data-clip-id],[data-testid="timeline-gap"],[data-testid="timeline-playhead-line"]'))return;
              const rect=e.currentTarget.getBoundingClientRect();
              const x=e.clientX-rect.left, y=e.clientY-rect.top;
              e.currentTarget.setPointerCapture(e.pointerId);
              marqueeStart.current={x,y,additive:e.metaKey||e.ctrlKey||e.shiftKey,baseIds:[...activeSelectedSet],moved:false};
            }}
            onPointerMove={e=>{
              const m=marqueeStart.current;if(!m||!e.currentTarget.hasPointerCapture(e.pointerId))return;
              const rect=e.currentTarget.getBoundingClientRect();
              const x2=e.clientX-rect.left, y2=e.clientY-rect.top;
              if(!m.moved&&Math.hypot(x2-m.x,y2-m.y)<5)return;
              m.moved=true;
              setMarquee({x1:Math.min(m.x,x2),y1:Math.min(m.y,y2),x2:Math.max(m.x,x2),y2:Math.max(m.y,y2)});
              const boxLeft=rect.left+Math.min(m.x,x2), boxRight=rect.left+Math.max(m.x,x2);
              const boxTop=rect.top+Math.min(m.y,y2), boxBottom=rect.top+Math.max(m.y,y2);
              const hits:string[]=m.additive?[...m.baseIds]:[];
              Array.from(e.currentTarget.querySelectorAll('[data-clip-id]')).forEach(node=>{
                const el=node as HTMLElement;
                const r=el.getBoundingClientRect();
                if(r.right>=boxLeft&&r.left<=boxRight&&r.bottom>=boxTop&&r.top<=boxBottom){
                  const cid=el.dataset.clipId;if(cid)hits.push(cid);
                }
              });
              setSelectedGapId(null);setSelectedIds(expandLinkedSelection(sequence,hits));
            }}
            onPointerUp={e=>{
              const m=marqueeStart.current;if(!m)return;
              marqueeStart.current=null;setMarquee(null);
              if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);
              if(!m.moved&&!m.additive)clearSelection();
            }}
            onLostPointerCapture={()=>{cancelCopy();marqueeStart.current=null;setMarquee(null);}}>
            {shooting&&<div className="contents" onPointerDownCapture={()=>{if(libraryPreview)setLibraryPreview(null);}} onFocusCapture={()=>{if(libraryPreview)setLibraryPreview(null);}}>{refs.lanes}</div>}
            {markers.map(marker=>{
              const lineColor=marker.color==='rose'?'bg-rose-400/35':marker.color==='emerald'?'bg-emerald-400/35':marker.color==='sky'?'bg-sky-400/35':marker.color==='violet'?'bg-violet-400/35':'bg-amber-400/35';
              return <div key={'line-'+marker.id} aria-hidden="true" className={`pointer-events-none absolute top-0 bottom-0 z-[12] w-px ${lineColor}`} style={{left:marker.time*zoom}}/>;
            })}
            <div className="relative h-12 border-b border-neutral-800 bg-neutral-950/35" data-testid="title-track">
              {!(sequence.titles||[]).length&&<button type="button" data-tip="" aria-label={ui('+ Add title or MV lyric at playhead')} className="flex h-full items-center gap-1 px-3 text-[12px] text-neutral-500 hover:text-[color:var(--studio-warning)]" onClick={()=>addTitleAt(playhead)}><Plus size={14} aria-hidden="true" />{ui('Title / Lyric')}</button>}
              {(sequence.titles||[]).map(t=>{
                const multiDelta=multiDrag?.ids.has(t.id)?multiDrag.delta:0;
                const displayOffset=Math.max(0,(titleDrag?.id===t.id?titleDrag.offset:t.offset)+multiDelta);
                const displayDuration=titleDrag?.id===t.id?titleDrag.duration:t.duration;
                const widthPx=Math.max(18,displayDuration*zoom);
                const isSelectedTitle=selectedTitleId===t.id||activeSelectedSet.has(t.id);
                const snapTime=(raw:number)=>{
                  return findSnapTime(raw,snapTargetsFor(t.id,true),zoom,sequence.fps,snapEnabled,displayDuration).time;
                };
                return <React.Fragment key={t.id}>
                  <button data-testid="timeline-title-clip" data-clip-id={t.id} aria-pressed={activeSelectedSet.has(t.id)}
                    onClick={e=>{if(titleDragStart.current?.moved||multiDragStart.current?.moved){e.stopPropagation();return;}selectTitle(t.id,e);seek(t.offset);}}
                    onPointerDown={e=>{
                      if(e.button!==0||t.locked)return;
                      e.currentTarget.setPointerCapture(e.pointerId);
                      if(tryStartMultiDrag(t.id,t.offset,t.duration,e.clientX))return;
                      titleDragStart.current={id:t.id,mode:'move',clientX:e.clientX,origOffset:t.offset,origDuration:t.duration,moved:false};
                    }}
                    onPointerMove={e=>{
                      if(multiDragStart.current?.anchorId===t.id&&e.currentTarget.hasPointerCapture(e.pointerId)){updateMultiDrag(e.clientX,e.metaKey||e.altKey);return;}
                      const d=titleDragStart.current;if(!d||d.id!==t.id||!e.currentTarget.hasPointerCapture(e.pointerId))return;
                      const dx=e.clientX-d.clientX;
                      if(!d.moved&&Math.abs(dx)<4)return;
                      d.moved=true;
                      setTitleDrag({id:t.id,offset:snapTime(d.origOffset+dx/zoom),duration:d.origDuration});
                    }}
                    onPointerUp={e=>{
                      if(multiDragStart.current?.anchorId===t.id){
                        if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);
                        finishMultiDrag();return;
                      }
                      const d=titleDragStart.current;if(!d||d.id!==t.id)return;
                      const finalDrag=titleDrag?.id===t.id?titleDrag:null;
                      titleDragStart.current=null;setTitleDrag(null);
                      if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);
                      if(d.moved&&finalDrag){patchTitle(t.id,{offset:finalDrag.offset});selectTitle(t.id);}
                    }}
                    onLostPointerCapture={()=>{titleDragStart.current=null;setTitleDrag(null);multiDragStart.current=null;setMultiDrag(null);setSnapGuideTime(null);}}
                    aria-label={ui('Select title: {0}', t.text)}
                    style={{left:displayOffset*zoom,width:widthPx}}
                    className={`absolute inset-y-1.5 overflow-hidden rounded-md border bg-amber-950/75 px-2 text-left text-[11px] text-amber-100 touch-none ${isSelectedTitle?'border-white ring-1 ring-white':'border-amber-500/60'} ${t.locked?'':'cursor-grab active:cursor-grabbing'}`}>
                    <span className="flex items-center gap-1 truncate font-medium">{t.groupId&&<Link2 size={10} className="shrink-0 text-violet-300" aria-label={ui('Linked')}/>}<Type size={10} className="shrink-0 text-amber-300"/><span className="truncate">{t.text}</span></span>
                  </button>
                  {selectedTitleId===t.id&&!t.locked&&widthPx>=18&&<button type="button" data-trim-handle aria-label={ui('Drag trim title end')}
                    className="absolute inset-y-1.5 z-[21] w-2 cursor-ew-resize touch-none rounded bg-amber-200/85 hover:bg-white"
                    style={{left:displayOffset*zoom+widthPx-6}}
                    onPointerDown={e=>{if(e.button!==0)return;e.stopPropagation();e.currentTarget.setPointerCapture(e.pointerId);titleDragStart.current={id:t.id,mode:'end',clientX:e.clientX,origOffset:t.offset,origDuration:t.duration,moved:true};}}
                    onPointerMove={e=>{
                      const d=titleDragStart.current;if(!d||d.id!==t.id||d.mode!=='end'||!e.currentTarget.hasPointerCapture(e.pointerId))return;
                      const nextDur=Math.max(0.2,Math.round((d.origDuration+(e.clientX-d.clientX)/zoom)*sequence.fps)/sequence.fps);
                      setTitleDrag({id:t.id,offset:d.origOffset,duration:nextDur});
                    }}
                    onPointerUp={e=>{
                      const d=titleDragStart.current;if(!d||d.id!==t.id)return;
                      const finalDrag=titleDrag?.id===t.id?titleDrag:null;
                      titleDragStart.current=null;setTitleDrag(null);
                      if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);
                      if(finalDrag)patchTitle(t.id,{duration:finalDrag.duration});
                    }}
                    onLostPointerCapture={()=>{titleDragStart.current=null;setTitleDrag(null);}}
                  />}
                </React.Fragment>;
              })}
            </div>
            {(sequence.adjustments?.length||0)>0&&<div className="relative h-10 border-b border-neutral-800 bg-teal-950/20" data-testid="adjustment-track">
              {(sequence.adjustments||[]).map(adj=>{
                const widthPx=Math.max(24,adj.duration*zoom);
                const isSelectedAdj=selectedAdjId===adj.id;
                return <button key={adj.id} type="button" data-testid="timeline-adjustment-clip"
                  onClick={e=>{e.stopPropagation();clearSelection();setSelectedAdjId(adj.id);setInspectorOpen(true);setRightPanelMode('inspector');}}
                  style={{left:adj.offset*zoom,width:widthPx}}
                  className={`absolute inset-y-1 overflow-hidden rounded-md border bg-teal-900/75 px-2 text-left text-[11px] text-teal-100 ${isSelectedAdj?'border-white ring-1 ring-white':'border-teal-400/60 hover:border-teal-300'}`}>
                  <span className="flex items-center gap-1 truncate font-medium">
                    {adj.locked?'🔒 ':''}<Palette size={10} className="shrink-0 text-teal-300"/>
                    <span className="truncate">{adj.name}{adj.color.lutName?` · ${adj.color.lutName}`:''}</span>
                  </span>
                </button>;
              })}
            </div>}
            <div className="h-7 border-b border-neutral-800 bg-neutral-950/30"/>
            {(()=>{
              const previewV1Clips=speedPreview?sequence.clips.map(c=>c.id===speedPreview.clipId?{...c,speed:speedPreview.speed}:c):sequence.clips;
              const v1Layout=sequenceLayout(previewV1Clips,sequence.fps);
              const renderOverlayLane=(trackIdx:number)=>{
                const trackKey=videoTrackKey(trackIdx);
                const isBelow=trackIdx<0;
                // Keep dragged overlay mounted in its original lane so WebKit/Tauri
                // never drops pointer capture mid-drag; reparent only on pointerUp.
                const clipsOnTrack=(sequence.overlays||[]).filter(ov=>overlayTrackIndex(ov)===trackIdx);
                const isV1DropTarget=v1Drag?.targetOverlayTrack===trackIdx;
                const isOverlayDropTarget=overlayDrag!=null&&overlayDrag.toV1Index==null&&overlayDrag.track===trackIdx&&overlayDragStart.current?.origTrack!==trackIdx;
                return <div key={trackKey} className={`relative h-16 border-b border-neutral-800 transition ${isV1DropTarget?'bg-teal-500/20 ring-1 ring-inset ring-teal-400':isOverlayDropTarget?'bg-indigo-500/20 ring-1 ring-inset ring-indigo-400':'bg-neutral-950/40'}`} style={{height:laneHeight}} data-video-track-key={trackKey} data-overlay-track-index={trackIdx} data-copy-lane={`v${trackIdx}`} data-testid={trackIdx===0?'overlay-track':`video-track-${trackKey}`} onDragOver={e=>e.preventDefault()} onDrop={e=>drop(e,undefined,0,true,trackIdx)}>
                  {!clipsOnTrack.length&&!aiGenJobs.some(j=>!j.adjacent&&j.status==='generating'&&j.targetTrack===trackKey)&&<span className="pointer-events-none absolute left-3 top-5 text-[12px] text-neutral-500">{isBelow?ui('Drop background video or image onto {0} (Below V1)', trackKey):ui('Drop B-Roll video or image onto {0}', trackKey)}</span>}
                  {aiGenJobs.filter(j=>!j.adjacent&&j.status==='generating'&&j.targetTrack===trackKey).map(j=><div key={'ph-'+trackKey+'-'+j.requestId} data-testid="timeline-gen-placeholder" style={{left:j.anchorTime*zoom,width:Math.max(72,j.durationHint*zoom)}} className="pointer-events-none absolute inset-y-2 z-20 flex items-center gap-1 overflow-hidden rounded-md border border-dashed border-violet-400 bg-violet-950/75 px-2 text-[11px] text-violet-200 animate-pulse"><Sparkles size={11} className="shrink-0"/><span className="truncate">{ui('Generating…')} {timelineTimecode(j.anchorTime,sequence.fps)}</span></div>)}
                  {clipsOnTrack.map(ov=>{
                    const asset=assets.find(a=>a.id===ov.assetId);
                    const span=clipDuration(ov,sequence.fps);
                    const multiDelta=multiDrag?.ids.has(ov.id)?multiDrag.delta:0;
                    const draggingOv=overlayDrag?.id===ov.id;
                    const displayOffset=Math.max(0,(draggingOv?overlayDrag.offset:ov.offset)+multiDelta);
                    const widthPx=Math.max(1,span*zoom-2);
                    const isSelectedOv=draggingOv||selected?.id===ov.id||activeSelectedSet.has(ov.id);
                    return <React.Fragment key={ov.id}>
                      <button data-testid="timeline-overlay-clip" data-clip-id={ov.id} data-track-hidden={!!sequence.trackStates?.[trackKey]?.hidden}
                        data-motion-version={ov.motionSource?.revision}
                        title={ov.motionSource?ui('Double-click to edit Motion'):undefined}
                        onDoubleClick={ov.motionSource?e=>{e.stopPropagation();openMotion(undefined,ov.id);}:undefined}
                        onDragOver={e=>e.preventDefault()} onDrop={e=>drop(e,ov.id,0,true,trackIdx)} aria-pressed={activeSelectedSet.has(ov.id)}
                        onClick={e=>{if(overlayDragStart.current?.moved||multiDragStart.current?.moved){e.stopPropagation();return;}select(ov.id,e);
                          const frame=(e.target as HTMLElement).closest<HTMLElement>('[data-frame-time]');
                          if(frame&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey){player.current?.pause();seek(Number(frame.dataset.frameTime));}
                        }}
                        onContextMenu={e=>{e.preventDefault();if(!activeSelectedSet.has(ov.id))select(ov.id);setContextMenu({x:Math.max(8,Math.min(e.clientX,window.innerWidth-250)),y:Math.max(8,Math.min(e.clientY,window.innerHeight-420))});}}
                        onPointerDown={e=>{
                          if(e.shiftKey)e.preventDefault();
                          if(e.button!==0||ov.locked||sequence.trackStates?.[trackKey]?.locked)return;
                          e.currentTarget.setPointerCapture(e.pointerId);
                          if(tryStartMultiDrag(ov.id,ov.offset,span,e.clientX))return;
                          overlayDragStart.current={id:ov.id,clientX:e.clientX,clientY:e.clientY,origOffset:ov.offset,origTrack:overlayTrackIndex(ov),moved:false};
                        }}
                        onPointerMove={e=>{
                          if(multiDragStart.current?.anchorId===ov.id&&e.currentTarget.hasPointerCapture(e.pointerId)){updateMultiDrag(e.clientX,e.metaKey||e.altKey);return;}
                          const d=overlayDragStart.current;if(!d||d.id!==ov.id||!e.currentTarget.hasPointerCapture(e.pointerId))return;
                          const dx=e.clientX-d.clientX, dy=e.clientY-d.clientY;
                          if(!d.moved&&Math.abs(dx)<4&&Math.abs(dy)<4)return;
                          d.moved=true;
                          const vertical=Math.abs(dx)<10&&Math.abs(dy)>Math.abs(dx);
                          const snapped=vertical?{time:d.origOffset,snappedTo:null}:findSnapTime(d.origOffset+dx/zoom,snapTargetsFor(ov.id,true),zoom,sequence.fps,snapEnabled&&!e.altKey&&!e.metaKey,span);
                          setSnapGuideTime(snapped.snappedTo);
                          const hoveredLane=findVideoLaneAtY(e.clientY);
                          if(hoveredLane?.kind==='V1'){
                            const center=snapped.time+span/2;
                            let insertIdx=0;
                            for(const item of v1Layout){
                              if(item.offset+item.duration/2<center)insertIdx++;
                            }
                            const seamTime=insertIdx===0?0:v1Layout[insertIdx-1].offset+v1Layout[insertIdx-1].duration;
                            setOverlayDrag({id:ov.id,offset:snapped.time,track:d.origTrack,dy,toV1Index:insertIdx,v1SeamTime:seamTime});
                          }else{
                            const nextTrack=hoveredLane?.kind==='overlay'?hoveredLane.trackIndex:d.origTrack;
                            setOverlayDrag({id:ov.id,offset:snapped.time,track:nextTrack,dy,toV1Index:null,v1SeamTime:null});
                          }
                        }}
                        onPointerUp={e=>{
                          if(multiDragStart.current?.anchorId===ov.id){
                            if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);
                            finishMultiDrag();return;
                          }
                          const d=overlayDragStart.current;if(!d||d.id!==ov.id)return;
                          const finalDrag=latestOverlayDrag.current?.id===ov.id?latestOverlayDrag.current:null;
                          if(d.moved&&finalDrag)suppressDragClick(e.currentTarget);
                          overlayDragStart.current=null;setOverlayDrag(null);setSnapGuideTime(null);
                          if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);
                          if(d.moved&&finalDrag){
                            if(sequence.trackStates?.[finalDrag.toV1Index!=null?'V1':videoTrackKey(finalDrag.track)]?.locked){
                              setEditNotice('Unlock the destination track first.');return;
                            }
                            if(finalDrag.toV1Index!=null){
                              const nextSeq=moveOverlayClipToV1(sequence,ov.id,finalDrag.toV1Index,finalDrag.offset);
                              if(nextSeq!==sequence)commit(nextSeq);
                              select(ov.id);
                            }else{
                              patch(ov,{offset:finalDrag.offset,track:finalDrag.track});
                              select(ov.id);
                            }
                          }
                        }}
                        onLostPointerCapture={()=>{overlayDragStart.current=null;setOverlayDrag(null);multiDragStart.current=null;setMultiDrag(null);setSnapGuideTime(null);}}
                        aria-label={ui('Select {0} clip: {1}', trackKey, asset?.name||'Unavailable media')}
                        data-disabled={!!ov.disabled}
                        style={{left:displayOffset*zoom,width:widthPx,...(ov.disabled?{opacity:.48,filter:'grayscale(1)'}:{}),...(draggingOv?{transform:`translateY(${overlayDrag.dy??0}px)`,zIndex:25}:{})}}
                        className={`absolute inset-y-1 overflow-hidden rounded-md border text-left text-xs touch-none ${isBelow?'bg-emerald-950/90 text-emerald-100':'bg-indigo-950/90 text-indigo-100'} ${isSelectedOv?'border-white ring-1 ring-white':isBelow?'border-emerald-500/75':'border-indigo-500/75'} ${ov.locked?'':'cursor-grab active:cursor-grabbing'}`}>
                        <TimelineFilmstrip clip={ov} offset={displayOffset} zoom={zoom} fps={sequence.fps}
                          viewport={viewport} desktop={desktop} assets={assets} sources={playback.overlays??[]}/>
                        <span className="absolute inset-x-0 top-0 z-10 flex h-5 items-center gap-1 truncate px-2 text-[11px] font-medium text-white">
                          {ov.disabled&&<span className="shrink-0 rounded bg-black px-1 text-white">{ui('Disabled · V')}</span>}
                          {ov.takeStack&&<span className="rounded bg-violet-700 px-1">{(takeCounts.get(ov.takeStack.shotId)??0)+(ov.takeStack.imports?.length??0)||1} {ui('takes · Comp')} {ov.takeStack.active}</span>}{ov.groupId&&<Link2 size={10} className="shrink-0 text-violet-300" aria-label={ui('Linked')}/>}{ov.locked?'🔒 ':''}{(ov.muted||!isTrackAudible(trackKey,sequence.trackStates))&&<VolumeX size={11} className="shrink-0 text-amber-300"/>}{hasClipColor(ov.color)&&<Palette size={10} className="shrink-0 text-amber-300" aria-label={ui('Color graded')}/>}
                          {upscaleJobs[ov.id]?.status==='upscaling'&&<span className="shrink-0 rounded bg-amber-500/80 px-1 text-[9px] font-bold text-neutral-950 animate-pulse">{ui('Upscaling…')}</span>}
                          {ov.upscale?.status==='pending'&&<span role="button" tabIndex={0} data-testid="timeline-upscale-review" onClick={e=>{e.stopPropagation();select(ov.id);player.current?.pause();setPlaying(false);setCompareClipId(ov.id);}} className="shrink-0 cursor-pointer rounded bg-cyan-400 px-1 text-[9px] font-bold text-neutral-950 hover:bg-cyan-300">{ui('Review')} {resolutionLabel(ov.upscale.resolution)}</span>}
                          {ov.upscale?.status==='approved'&&<span data-testid="timeline-upscale-badge" className="shrink-0 rounded bg-emerald-400/90 px-1 text-[9px] font-bold text-neutral-950">{resolutionLabel(ov.upscale.resolution)} ✨</span>}
                          <span className="truncate">{asset?.name||trackKey}{(ov.opacity??1)<1?` · ${Math.round((ov.opacity??1)*100)}%`:''}{!ov.muted&&ov.volume!==1?` · 🔊${Math.round(ov.volume*100)}%`:''}</span>
                        </span>
                      </button>
                      {keyMarkers(ov,displayOffset,trackKey)}
                      {trimHandles(ov,displayOffset*zoom,widthPx,asset?.metadata.duration??Math.max(ov.end,asset?.kind==='image'?5:0))}
                    </React.Fragment>;
                  })}
                </div>;
              };
              const v1InsertionSeam=v1Drag?.seamTime??overlayDrag?.v1SeamTime??null;
              const isV1HoveredFromOverlay=overlayDrag?.toV1Index!=null;
              return <>
                {Array.from({length:overlayTracks},(_,i)=>overlayTracks-1-i).map(renderOverlayLane)}
                <div className={`relative h-24 border-b border-neutral-800 transition ${isV1HoveredFromOverlay?'bg-teal-500/20 ring-1 ring-inset ring-teal-400':'bg-neutral-950/50'}`} style={{height:laneHeight+32}} data-video-track-key="V1" data-copy-lane="main" data-testid="video-track" onDragOver={e=>e.preventDefault()} onDrop={e=>drop(e)}>
                  {v1InsertionSeam!==null&&<div aria-hidden="true" data-testid="v1-reorder-seam" style={{left:Math.max(0,v1InsertionSeam*zoom-1)}} className="pointer-events-none absolute inset-y-0 z-30 w-1 rounded-full bg-teal-300 shadow-[0_0_10px_rgba(45,212,191,0.9)]"/>}
                  {v1Gaps.map(gap=>{
                    const gapWidth=Math.max(8,gap.duration*zoom-2);
                    const isSelectedGap=selectedGapId===gap.id;
                    return <div key={gap.id} data-testid="timeline-gap" style={{left:gap.start*zoom+1,width:gapWidth}}
                      className={`absolute inset-y-2 z-[14] flex flex-col items-center justify-center gap-1 overflow-hidden rounded-md border border-dashed transition ${isSelectedGap?'border-violet-400 ring-1 ring-violet-400/70':'border-neutral-600/80 bg-neutral-900/50 hover:border-violet-400/70 hover:bg-violet-500/10'}`}
                      onClick={e=>{e.stopPropagation();openGapFill(gap);seek(gap.start);}}
                    >
                      <span className="truncate px-1 font-mono text-[10px] text-neutral-300">{ui('Gap ·')} {gap.duration.toFixed(1)}{ui('s')}</span>
                      {gapWidth>=54&&<div className="flex items-center gap-1">
                        <button type="button" data-testid="gap-fill-ai-btn"
                          aria-label={ui('Fill gap of {0}s with AI', gap.duration.toFixed(1))}
                          onClick={e=>{e.stopPropagation();openGapFill(gap);seek(gap.start);}}
                          className="inline-flex items-center gap-1 rounded bg-violet-600 px-1.5 py-0.5 text-[10px] font-semibold text-white shadow hover:bg-violet-500">
                          <Sparkles size={10}/>{ui('Fill')}
                        </button>
                        {gapWidth>=110&&<button type="button" data-testid="gap-ripple-close-btn"
                          aria-label={ui('Ripple close gap of {0}s', gap.duration.toFixed(1))}
                          title={ui('Close gap and pull all unlocked tracks back in sync')}
                          onClick={e=>{e.stopPropagation();runRippleCloseGap(gap);}}
                          className="inline-flex items-center rounded border border-neutral-600 bg-neutral-900/90 px-1.5 py-0.5 text-[10px] font-medium text-neutral-200 hover:bg-neutral-800">
                          {ui('Close')}
                        </button>}
                      </div>}
                    </div>;
                  })}
                  {v1Layout.map(({clip,offset,duration:span,transitionInDuration},index)=>{
                    const asset=assets.find(a=>a.id===clip.assetId);
                    const multiDelta=multiDrag?.ids.has(clip.id)?multiDrag.delta:0;
                    const displayOffset=Math.max(0,(v1Drag?.id===clip.id?v1Drag.offset:offset)+multiDelta);
                    const minOffset=index>0?v1Layout[index-1].offset+v1Layout[index-1].duration:0;
                    const hasGapBefore=index>0&&offset>minOffset+0.5/sequence.fps;
                    const isSelectedV1=selected?.id===clip.id||activeSelectedSet.has(clip.id);
                    return <React.Fragment key={clip.id}>
                      {index>0&&!hasGapBefore&&<button type="button" data-testid="clip-transition-btn"
                        title={clip.transitionIn?ui('Transition: {0} ({1}s) — edit in Inspector', clip.transitionIn.type, clip.transitionIn.duration):ui('Add crossfade transition')}
                        aria-label={clip.transitionIn?ui('Edit transition before clip {0}', index+1):ui('Add crossfade before clip {0}', index+1)}
                        onClick={e=>{e.stopPropagation();select(clip.id);if(!clip.transitionIn&&!clip.locked)patch(clip,{transitionIn:{type:'crossfade',duration:0.5}});}}
                        style={{left:displayOffset*zoom+(transitionInDuration*zoom)/2}}
                        className={`absolute bottom-1.5 z-[18] -translate-x-1/2 rounded-full border px-1.5 py-0.5 text-[9px] font-semibold shadow ${clip.transitionIn?'border-violet-300/70 bg-violet-600/90 text-white':'border-neutral-700 bg-neutral-900/90 text-neutral-400 opacity-75 hover:border-violet-400 hover:text-white hover:opacity-100'}`}>
                        {clip.transitionIn?ui('✦ {0}s', clip.transitionIn.duration.toFixed(1)):ui('+FX')}
                      </button>}
                      {index>0&&isSelectedV1&&span*zoom>92+transitionInDuration*zoom/2&&!shooting&&
                        <button type="button" aria-label={ui('Compare cut before clip {0}', index+1)} title={ui('Compare outgoing and incoming frames')}
                          onClick={e=>{e.stopPropagation();openReview({id:clip.id,side:'In'});}}
                          style={{left:displayOffset*zoom+transitionInDuration*zoom/2+24}}
                          className="absolute bottom-1 z-[18] inline-flex h-6 items-center gap-1 rounded-md border border-teal-500/60 bg-neutral-950/90 px-2 text-[10px] font-semibold text-teal-100 hover:bg-teal-900"><PanelLeft size={12}/>A/B</button>}
                      <button data-testid="timeline-clip" data-clip-id={clip.id} data-track-hidden={!!sequence.trackStates?.V1?.hidden} aria-pressed={activeSelectedSet.has(clip.id)}
                        onDragOver={event=>event.preventDefault()}
                        onDrop={event=>drop(event,clip.id)}
                        onContextMenu={e=>{e.preventDefault();if(!activeSelectedSet.has(clip.id))select(clip.id);setContextMenu({x:Math.max(8,Math.min(e.clientX,window.innerWidth-250)),y:Math.max(8,Math.min(e.clientY,window.innerHeight-420))});}}
                        onPointerDown={e=>{
                          if(e.shiftKey)e.preventDefault();
                          if(e.button!==0||clip.locked)return;
                          e.currentTarget.setPointerCapture(e.pointerId);
                          if(tryStartMultiDrag(clip.id,offset,span,e.clientX))return;
                          v1DragStart.current={id:clip.id,origIndex:index,clientX:e.clientX,clientY:e.clientY,origOffset:offset,minOffset,moved:false};
                        }}
                        onPointerMove={e=>{
                          if(multiDragStart.current?.anchorId===clip.id&&e.currentTarget.hasPointerCapture(e.pointerId)){updateMultiDrag(e.clientX,e.metaKey||e.altKey);return;}
                          const d=v1DragStart.current;if(!d||d.id!==clip.id||!e.currentTarget.hasPointerCapture(e.pointerId))return;
                          const dx=e.clientX-d.clientX, dy=e.clientY-d.clientY;
                          if(!d.moved&&Math.abs(dx)<5&&Math.abs(dy)<6)return;
                          d.moved=true;
                          const fineDrag=e.metaKey||e.altKey;
                          const vertical=Math.abs(dx)<10&&Math.abs(dy)>Math.abs(dx);
                          const rawTarget=vertical?d.origOffset:Math.max(0,d.origOffset+dx/zoom);
                          const snapped=vertical?{time:rawTarget,snappedTo:null}:findSnapTime(rawTarget,snapTargetsFor(clip.id,true),zoom,sequence.fps,snapEnabled&&!fineDrag,span);
                          const hoveredLane=findVideoLaneAtY(e.clientY);
                          if(hoveredLane?.kind==='overlay'){
                            setSnapGuideTime(fineDrag?null:snapped.snappedTo);
                            setV1Drag({id:clip.id,dy,offset:fineDrag?rawTarget:snapped.time,reorderIndex:null,seamTime:null,targetOverlayTrack:hoveredLane.trackIndex});
                            return;
                          }
                          if(vertical){
                            setSnapGuideTime(null);
                            setV1Drag({id:clip.id,dy,offset:d.origOffset,reorderIndex:null,seamTime:null,targetOverlayTrack:null});
                            return;
                          }
                          // Determine if the user dragged past another V1 clip's midpoint to reorder/swap clips!
                          const others=v1Layout.filter(item=>item.clip.id!==clip.id);
                          const dragCenter=rawTarget+span/2;
                          let insertIdx=0;
                          for(const item of others){
                            if(item.offset+item.duration/2<dragCenter)insertIdx++;
                          }
                          if(insertIdx!==d.origIndex){
                            const seamTime=insertIdx===0?0:others[insertIdx-1].offset+others[insertIdx-1].duration;
                            setSnapGuideTime(null);
                            setV1Drag({id:clip.id,dy,offset:rawTarget,reorderIndex:insertIdx,seamTime,targetOverlayTrack:null});
                            return;
                          }
                          let clamped=Math.max(d.minOffset,fineDrag?rawTarget:snapped.time);
                          // Default: snap V1 gap width to exact whole seconds (1s, 2s, 3s, 5s...) for clean AI generation fill.
                          // Hold ⌘ Command or ⌥ Option while dragging for fine frame-accurate gap sizing.
                          if(snapEnabled&&!fineDrag){
                            const gapLen=Math.max(0,clamped-d.minOffset);
                            if(gapLen>0.15){
                              clamped=d.minOffset+Math.max(1,Math.round(gapLen));
                            }else if(gapLen>0){
                              clamped=d.minOffset;
                            }
                          }
                          setSnapGuideTime(!fineDrag&&clamped===snapped.time?snapped.snappedTo:null);
                          setV1Drag({id:clip.id,dy,offset:clamped,reorderIndex:null,seamTime:null,targetOverlayTrack:null});
                        }}
                        onPointerUp={e=>{
                          if(multiDragStart.current?.anchorId===clip.id){
                            if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);
                            finishMultiDrag();return;
                          }
                          const d=v1DragStart.current;if(!d||d.id!==clip.id)return;
                          const finalDrag=latestV1Drag.current?.id===clip.id?latestV1Drag.current:null;
                          if(d.moved&&finalDrag)suppressDragClick(e.currentTarget);
                          v1DragStart.current=null;setV1Drag(null);setSnapGuideTime(null);
                          if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);
                          if(d.moved&&finalDrag){
                            if(finalDrag.targetOverlayTrack!==null){
                              moveOffV1(clip,finalDrag.offset,finalDrag.targetOverlayTrack);
                            }else if(finalDrag.reorderIndex!==null){
                              const nextClips=reorderV1Clip(sequence.clips,clip.id,finalDrag.reorderIndex);
                              if(nextClips!==sequence.clips)commit({...sequence,clips:nextClips});
                              select(clip.id);
                            }else{
                              const nextClips=moveV1ClipOffset(sequence.clips,clip.id,finalDrag.offset,sequence.fps);
                              if(nextClips!==sequence.clips)commit({...sequence,clips:nextClips});
                              select(clip.id);
                            }
                          }
                        }}
                        onLostPointerCapture={()=>{v1DragStart.current=null;setV1Drag(null);multiDragStart.current=null;setMultiDrag(null);setSnapGuideTime(null);}}
                        onClick={e=>{if(v1DragStart.current?.moved||multiDragStart.current?.moved){e.stopPropagation();return;}setSelectedGapId(null);select(clip.id,e);const frame=(e.target as HTMLElement).closest<HTMLElement>('[data-frame-time]');if(frame&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey){player.current?.pause();seek(Number(frame.dataset.frameTime));}}} aria-label={ui('Select clip {0}: {1}', index+1, asset?.name||'Unavailable media')}
                        aria-current={(timelineFrame?.clip.takePart?.clipId??timelineFrame?.clip.id)===clip.id?'time':undefined}
                        className={`absolute inset-y-2 overflow-hidden rounded-md border bg-teal-950 text-left touch-none ${isSelectedV1?'border-white ring-1 ring-white':clip.upscale?.status==='approved'?'border-emerald-400 ring-1 ring-emerald-400/40':clip.upscale?.status==='pending'?'border-cyan-400 ring-1 ring-cyan-400/40':'border-teal-700/80'} ${clip.locked?'':'cursor-grab active:cursor-grabbing'}`}
                        data-disabled={!!clip.disabled}
                        style={{left:displayOffset*zoom,width:Math.max(1,span*zoom-2),...(clip.disabled?{opacity:.48,filter:'grayscale(1)'}:{}),
                          ...(v1Drag?.id===clip.id?{transform:'translateY('+v1Drag.dy+'px)',zIndex:25}:{})}}>
                        {clip.disabled&&<span className="absolute left-1 top-6 z-20 rounded bg-black px-1 text-xs text-white">{ui('Disabled · V')}</span>}
                        <span className={`absolute inset-x-0 top-0 z-10 flex items-center gap-1 truncate px-2 py-0.5 text-[11px] font-medium ${clip.upscale?.status==='approved'?'bg-emerald-900/95 text-emerald-50':'bg-teal-900/95 text-teal-50'}`}>{clip.takeStack&&<span className="shrink-0 rounded bg-violet-700 px-1 text-[10px]">{(takeCounts.get(clip.takeStack.shotId)??0)+(clip.takeStack.imports?.length??0)||1} {ui('takes · Comp')} {clip.takeStack.active}</span>}{clip.groupId&&<Link2 size={10} className="shrink-0 text-violet-300" aria-label={ui('Linked')}/>}{clip.locked?'🔒 ':''}{(clip.muted||!isTrackAudible('V1',sequence.trackStates))&&<VolumeX size={11} className="shrink-0 text-amber-300" aria-label={ui('Muted')}/>}{hasClipColor(clip.color)&&<Palette size={10} className="shrink-0 text-amber-300" aria-label={ui('Color graded')}/>}{upscaleJobs[clip.id]?.status==='upscaling'&&<span className="shrink-0 rounded bg-amber-400 px-1 text-[9px] font-bold text-neutral-950 animate-pulse">{ui('Upscaling…')}</span>}{clip.upscale?.status==='pending'&&<span role="button" tabIndex={0} data-testid="timeline-upscale-review" onClick={e=>{e.stopPropagation();select(clip.id);player.current?.pause();setPlaying(false);setCompareClipId(clip.id);}} className="shrink-0 cursor-pointer rounded bg-cyan-400 px-1 text-[9px] font-bold text-neutral-950 hover:bg-cyan-300">{ui('Review')} {resolutionLabel(clip.upscale.resolution)}</span>}{clip.upscale?.status==='approved'&&<span data-testid="timeline-upscale-badge" className="shrink-0 rounded bg-emerald-400 px-1 text-[9px] font-bold text-neutral-950">{resolutionLabel(clip.upscale.resolution)} ✨</span>}<span className="truncate">{index+1}. {asset?.name||ui('Unavailable asset')}{clipSpeed(clip)!==1?` · ${clipSpeed(clip)}×`:''}{(clip.scale??1)!==1?` · ${Math.round((clip.scale??1)*100)}%`:''}{!clip.muted&&clip.volume!==1?` · 🔊${Math.round(clip.volume*100)}%`:''}{clip.flipX?' · ↔':''}{clip.flipY?' · ↕':''}</span></span>
                        <TimelineFilmstrip clip={clip} offset={displayOffset} zoom={zoom} fps={sequence.fps}
                          viewport={viewport} desktop={desktop} assets={assets} sources={playback.clips}
                          previewUrl={readyPreview&&previewJob.url?.endsWith('/media')?previewJob.url:undefined}/>
                      </button>
                      {keyMarkers(clip,displayOffset,'V1')}
                      {trimHandles(clip,displayOffset*zoom,Math.max(1,span*zoom-2),asset?.metadata.duration??Math.max(clip.end,asset?.kind==='image'?5:0))}
                    </React.Fragment>;
                  })}
                  {sceneMarkers.filter(marker=>marker.time*zoom>=viewport.left-12&&marker.time*zoom<=viewport.left+viewport.width+12).map(marker=><button key={marker.clipId+'-'+marker.sourceTime} className="absolute inset-y-0 z-[15] w-3 -translate-x-1/2 group" style={{left:marker.time*zoom}} title={ui('Possible scene cut · {0} (source {1}s)', timelineTimecode(marker.time,sequence.fps), marker.sourceTime.toFixed(3))} aria-label={ui('Go to detected cut at {0}', timelineTimecode(marker.time,sequence.fps))} onClick={()=>{player.current?.pause();select(marker.clipId);seek(marker.time);}}><span className="absolute left-1/2 top-0 h-full w-px bg-amber-400 group-hover:w-0.5"/><span className="absolute left-1/2 top-0 h-2.5 w-2.5 -translate-x-1/2 rotate-45 rounded-sm bg-amber-400"/></button>)}
                  {placements.map(p=>{
                    const child=studio&&getSequenceById(studio,p.childSequenceId);
                    if(!child)return null;
                    return <button type="button" key={p.id} data-testid="timeline-compound" title={p.label}
                      className="absolute inset-y-1 truncate rounded border border-indigo-400/60 bg-indigo-950 px-2 text-left text-xs text-indigo-100"
                      style={{left:p.offsetFrames/sequence.fps*zoom,width:(p.trimOutFrame-p.trimInFrame)/child.sequence.fps*zoom}}
                      onPointerDown={e=>e.stopPropagation()} onClick={()=>{showSession('story');seek(p.offsetFrames/sequence.fps);}}>
                      {p.label}
                    </button>;
                  })}
                  {!placements.length&&!sequence.clips.length&&!aiGenJobs.some(j=>!j.adjacent&&j.status==='generating'&&j.targetTrack==='V1')&&<span className="absolute left-4 top-8 text-xs text-neutral-500">{ui('Drop video or images here, or click + in Project Library')}</span>}
                  {aiGenJobs.filter(j=>!j.adjacent&&j.status==='generating'&&j.targetTrack==='V1').map(j=><div key={'ph-v1-'+j.requestId} data-testid="timeline-gen-placeholder" style={{left:j.anchorTime*zoom,width:Math.max(72,j.durationHint*zoom)}} className="pointer-events-none absolute inset-y-2 z-20 flex items-center gap-1 overflow-hidden rounded-md border border-dashed border-violet-400 bg-violet-950/75 px-2 text-[11px] text-violet-200 animate-pulse"><Sparkles size={11} className="shrink-0"/><span className="truncate">{j.mode==='fill-gap'?ui('Filling gap…'):ui('Generating…')} {timelineTimecode(j.anchorTime,sequence.fps)}</span></div>)}
                </div>
                {editingStack&&selected&&stack&&stackRowsForClip.map(row=>
                  <div key={row.id} className="relative h-10 border-b border-neutral-800 bg-neutral-950">
                    <div className="absolute top-0.5" style={{left:stackOffset*zoom,width:Math.max(1,clipDuration(selected,sequence.fps)*zoom-2)}}>
                      <SwipeLane row={row} range={{start:selected.start*stack.fps,end:selected.end*stack.fps}} stack={stack} locked={stackLocked} change={changeStack}/>
                    </div>
                  </div>)}
                {Array.from({length:underlayTracks},(_,i)=>-(i+1)).map(renderOverlayLane)}
              </>;
            })()}
            {sound&&<SoundLane key={sound.id} edit={sound} zoom={zoom} view={viewport} project={projectId} seek={t=>seek(t,true)}/>}
            {!!sequence.audio.length&&<span className="sr-only">{ui('Audio tracks')}</span>}
            {Array.from({length:trackCount},(_,trackIdx)=>{
              const trackKey=`A${trackIdx+1}`;
              const trackAudible=isTrackAudible(trackKey,sequence.trackStates);
              // Moving the button between lane parents drops its pointer capture
              // in WebKit. Translate it visually and reparent only on release.
              const clipsOnTrack=sequence.audio.filter(clip=>audioTrackIndex(clip)===trackIdx);
              const snapAudioOffset=(raw:number,clipLen:number,selfId:string)=>{
                const snapped=findSnapTime(raw,snapTargetsFor(selfId,true),zoom,sequence.fps,snapEnabled,clipLen);
                setSnapGuideTime(snapped.snappedTo);
                return snapped.time;
              };
              return <div key={trackKey} data-copy-lane={`a${trackIdx}`} data-testid={`audio-track-${trackIdx}`}
                style={{height:laneHeight,'--audio-inset':audioInset+'px'} as React.CSSProperties} className="relative h-16 border-b border-neutral-800 bg-neutral-950/50" onDragOver={e=>e.preventDefault()} onDrop={e=>drop(e,undefined,trackIdx)}>
                {!sequence.audio.length&&trackIdx===0&&<div className="flex h-full items-center px-4"><button type="button" className="text-xs text-neutral-500 hover:text-neutral-200" onClick={()=>{setLibraryOpen(true);setKind('audio');}}>{ui('+ Add voice or music from Library')}</button></div>}
                {clipsOnTrack.map(clip=>{
                  const asset=assets.find(a=>a.id===clip.assetId);
                  const multiDelta=multiDrag?.ids.has(clip.id)?multiDrag.delta:0;
                  const displayOffset=Math.max(0,(audioDrag?.id===clip.id?audioDrag.offset:clip.offset)+multiDelta);
                  const clipLen=Math.max(0.01,clipDuration(clip,sequence.fps));
                  const widthPx=Math.max(1,clipLen*zoom);
                  const audible=trackAudible&&!clip.muted;
                  const dragging=audioDrag?.id===clip.id;
                  const isSelectedAudio=dragging||activeSelectedSet.has(clip.id);
                  const locked=!!(clip.locked||sequence.trackStates?.[trackKey]?.locked);
                  const audioMenu=(e:React.MouseEvent)=>{e.preventDefault();if(!activeSelectedSet.has(clip.id))select(clip.id);setContextMenu({x:Math.max(8,Math.min(e.clientX,window.innerWidth-250)),y:Math.max(8,Math.min(e.clientY,window.innerHeight-420))});}
                  const startX=displayOffset*zoom,lo=Math.max(0,viewport.left-startX-24);
                  const hi=Math.min(widthPx,viewport.left+viewport.width-startX+24);
                  const sourceTime=(x:number)=>clip.start+(clip.end-clip.start)*x/widthPx;
                  return <React.Fragment key={clip.id}>
                    <button data-testid="timeline-audio-clip" data-clip-id={clip.id} aria-pressed={activeSelectedSet.has(clip.id)}
                      onClick={e=>{if(audioDragStart.current?.moved||multiDragStart.current?.moved){e.stopPropagation();return;}select(clip.id,e);}}
                      onContextMenu={audioMenu}
                      onPointerDown={e=>{
                        if(e.shiftKey)e.preventDefault();
                        if(e.button!==0||locked)return;
                        e.currentTarget.setPointerCapture(e.pointerId);
                        if(tryStartMultiDrag(clip.id,clip.offset,clipLen,e.clientX))return;
                        audioDragStart.current={id:clip.id,clientX:e.clientX,clientY:e.clientY,origOffset:clip.offset,origTrack:audioTrackIndex(clip),moved:false};
                      }}
                      onPointerMove={e=>{
                        if(multiDragStart.current?.anchorId===clip.id&&e.currentTarget.hasPointerCapture(e.pointerId)){updateMultiDrag(e.clientX,e.metaKey||e.altKey);return;}
                        const d=audioDragStart.current;if(!d||d.id!==clip.id||!e.currentTarget.hasPointerCapture(e.pointerId))return;
                        const dx=e.clientX-d.clientX,dy=e.clientY-d.clientY;
                        if(!d.moved&&Math.abs(dx)<4&&Math.abs(dy)<4)return;
                        d.moved=true;
                        const nextOffset=snapAudioOffset(d.origOffset+dx/zoom,clipLen,clip.id);
                        const nextTrack=Math.max(0,Math.min(trackCount-1,d.origTrack+Math.round(dy/laneHeight)));
                        setAudioDrag({id:clip.id,offset:nextOffset,track:nextTrack});
                      }}
                      onPointerUp={e=>{
                        if(multiDragStart.current?.anchorId===clip.id){
                          if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);
                          finishMultiDrag();return;
                        }
                        const d=audioDragStart.current;if(!d||d.id!==clip.id)return;
                        const finalDrag=audioDrag?.id===clip.id?audioDrag:null;
                        audioDragStart.current=null;
                        setAudioDrag(null);setSnapGuideTime(null);
                        if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);
                        if(d.moved&&finalDrag){
                          if(locked||sequence.trackStates?.['A'+(finalDrag.track+1)]?.locked){setEditNotice(ui('Unlock this track first.'));return;}
                          commit({...sequence,audio:sequence.audio.map(c=>c.id===clip.id?{...c,offset:finalDrag.offset,track:finalDrag.track}:c)});
                          select(clip.id);
                        }
                      }}
                      onLostPointerCapture={()=>{audioDragStart.current=null;setAudioDrag(null);multiDragStart.current=null;setMultiDrag(null);setSnapGuideTime(null);}}
                      aria-label={ui('Select audio: {0}', asset?.name)}
                      data-disabled={!!clip.disabled}
                      style={{left:displayOffset*zoom,width:widthPx,...(clip.disabled?{opacity:.48,filter:'grayscale(1)'}:{}),...(dragging?{transform:`translateY(${(audioDrag.track-trackIdx)*laneHeight}px)`,zIndex:25}:{})}}
                      className={`ed-audio-region absolute inset-y-2 overflow-hidden rounded-md border bg-blue-950/80 px-2 text-left text-xs text-blue-100 touch-none ${isSelectedAudio?'border-white ring-1 ring-white':'border-blue-600/80'} ${!audible?'opacity-40':''} ${locked?'':'cursor-grab active:cursor-grabbing'}`}>
                      {asset?.url&&hi>lo&&<span className="pointer-events-none absolute inset-y-0 opacity-75" style={{left:lo,width:hi-lo}}>
                        <AudioWaveform url={asset.url} start={sourceTime(lo)} end={sourceTime(hi)} sourceDuration={asset.metadata.duration} muted={!audible}/></span>}
                      <span className="ed-audio-caption" data-compact={laneHeight<52}>
                        {clip.groupId&&<Link2 size={10} className="shrink-0 text-violet-300" aria-label={ui('Linked')}/>}{clip.locked?'🔒 ':''}{!trackAudible||clip.muted?<VolumeX size={11} className="shrink-0 text-amber-300"/>:null}
                        {clip.disabled&&<span className="shrink-0 rounded bg-black px-1 text-white">{ui('Disabled · V')}</span>}
                        <span className="truncate">{clip.cue?(clip.cue.guide?ui('GUIDE ·') + ' ':'')+clip.cue.department+' · '+(clip.cue.text||asset?.name):asset?.name}{clipSpeed(clip)!==1?` · ${clipSpeed(clip)}×`:''}{(clip.pitchSemitones??0)!==0?` · ${(clip.pitchSemitones??0)>0?'+':''}${clip.pitchSemitones}st`:''}{!clip.muted&&!clip.volumeKeys?.length&&clip.volume!==1?` · 🔊${Math.round(clip.volume*100)}%`:''} {clip.muted?ui('(muted)'):''}</span>
                      </span>
                    </button>
                    {!dragging&&keyMarkers(widthPx>=28&&clip.volumeKeys?.length?{...clip,volumeKeys:undefined}:clip,displayOffset,trackKey)}
                    {!dragging&&!multiDrag&&<AudioVolumeLine clip={clip} name={asset?.name||trackKey} left={startX}
                      height={laneHeight-1-2*audioInset} length={clipLen} fps={sequence.fps} zoom={zoom} view={viewport}
                      locked={locked} playhead={playhead} apply={changes=>applyKeys(clip,changes)}
                      preview={realtime?v=>setAudition(v===null?null:{id:clip.id,volume:v}):undefined}
                      pick={e=>select(clip.id,e)} menu={audioMenu}
                      editKey={time=>openKeys({id:clip.id,lane:'volume',time})}/>}
                    {!dragging&&<AudioFades clip={clip} left={displayOffset*zoom} width={widthPx} selected={!locked&&selected?.id===clip.id} apply={changes=>patch(clip,changes)}/>}
                    {!dragging&&!locked&&trimHandles(clip,displayOffset*zoom,widthPx,asset?.metadata.duration??clip.end)}
                  </React.Fragment>;
                })}
              </div>;
            })}
            {trackCount<16&&<div className="h-8 border-b border-neutral-800/60 bg-neutral-950/30"/>}
            {copyGhost&&<div data-testid="copy-ghost" aria-hidden className={`pointer-events-none absolute z-30 overflow-hidden rounded-md border-2 border-dashed border-white px-2 py-1 text-xs text-white ${copyGhost.audio?'bg-blue-700/80':'bg-violet-700/80'}`}
              style={{top:copyGhost.top,height:copyGhost.height,left:copyGhost.offset*zoom,width:copyGhost.span*zoom}}>{ui('+ Copy ·')} {timelineTimecode(copyGhost.offset,sequence.fps)}</div>}
            {trimGuide!==null&&<div aria-hidden className="pointer-events-none absolute inset-y-0 z-[22] w-px bg-amber-300" style={{left:trimGuide}}/>}
            {snapGuideTime!==null&&<div aria-hidden data-testid="timeline-snap-guide" className="pointer-events-none absolute inset-y-0 z-[22] w-px bg-cyan-300 shadow-[0_0_6px_rgba(34,211,238,0.9)]" style={{left:snapGuideTime*zoom}}/>}
            {marquee&&<div aria-hidden data-testid="timeline-marquee" className="pointer-events-none absolute z-30 rounded-sm border border-dashed border-violet-300" style={{left:marquee.x1,top:marquee.y1,width:marquee.x2-marquee.x1,height:marquee.y2-marquee.y1}}/>}
          </div>
        </div>
      </div>
      </div>
      </div>
      {(()=>{
        const activeMarker=activeMarkerId?markers.find(m=>m.id===activeMarkerId):null;
        if(!activeMarker)return null;
        return <div data-testid="marker-editor" className="absolute right-3 top-11 z-30 flex flex-wrap items-center gap-2 rounded-lg border border-neutral-700 bg-neutral-900/95 px-2.5 py-2 text-xs shadow-2xl backdrop-blur-sm">
          <Flag size={12} className="text-amber-400"/>
          <span className="font-mono text-[11px] text-neutral-400">{timelineTimecode(activeMarker.time,sequence.fps)}</span>
          <input aria-label={ui('Marker label')} className="h-7 w-36 rounded border border-neutral-700 bg-neutral-950 px-2 text-xs text-neutral-100 focus:border-violet-400 focus:outline-none" value={activeMarker.label} onChange={e=>updateMarker(activeMarker.id,{label:e.target.value})}/>
          <div className="flex items-center gap-1" role="group" aria-label={ui('Marker color')}>
            {MARKER_COLORS.map(color=>{
              const swatch=color==='rose'?'bg-rose-400':color==='emerald'?'bg-emerald-400':color==='sky'?'bg-sky-400':color==='violet'?'bg-violet-400':'bg-amber-400';
              return <button key={color} type="button" aria-label={ui('Color {0}', color)} aria-pressed={(activeMarker.color||'amber')===color} onClick={()=>updateMarker(activeMarker.id,{color})} className={`h-4 w-4 rounded-full ${swatch} ${(activeMarker.color||'amber')===color?'ring-2 ring-white ring-offset-1 ring-offset-neutral-900':'opacity-65 hover:opacity-100'}`}/>;
            })}
          </div>
          <button type="button" className="rounded px-1.5 py-1 text-[11px] text-rose-300 hover:bg-rose-500/20" aria-label={ui('Delete marker')} onClick={()=>removeMarker(activeMarker.id)}>{ui('Delete')}</button>
          <button type="button" className="rounded px-1.5 py-1 text-[11px] text-neutral-400 hover:bg-neutral-800 hover:text-white" onClick={()=>setActiveMarkerId(null)}>{ui('Done')}</button>
        </div>;
      })()}
    </section>}
    {editNotice&&<p role="status" className="text-xs text-amber-200">{ui(editNotice)}</p>}
    {keySelection&&selected?.id===keySelection.id&&<KeyframeEditor clip={selected} fps={sequence.fps} selection={keySelection}
      audio={!!selectedAudio} copy={setKeyCopy} clipboard={keyCopy} apply={updates=>applyKeys(selected,updates)}
      close={()=>setKeySelection(undefined)}/>}
    {stackDialog&&selected&&<StackDialog ids={validSelectedIds} assets={assets} sequence={sequence} restore={stackDialog==='Unstack'?selected:undefined}
      close={()=>setStackDialog(undefined)} apply={stackAction}/>}
    {editDialog&&allClips.some(c=>c.id===editDialog.id)&&<PrecisionDialog project={projectId} scales={liveScales} request={editDialog} sequence={sequence} assets={assets}
      selection={activeSelectedSet} copied={copiedAttributes} takes={takes?.store} close={()=>setEditDialog(undefined)}
      apply={(q,expand)=>{if(commit(q,true)){setEditDialog(undefined);if(expand){setSessionPanel(undefined);setExpanded(true);}}}}/>}
    {contextMenu&&<div role="group"  aria-label={ui('Clip actions')} className="fixed z-50 grid max-h-[calc(100vh-16px)] w-60 gap-1.5 overflow-y-auto rounded-xl border border-neutral-700 bg-neutral-900 p-2.5 shadow-2xl" style={{left:contextMenu.x,top:contextMenu.y,maxHeight:window.innerHeight-contextMenu.y-8}}>
      {workshopInput&&<button type="button" className={button+' text-teal-200'} data-testid="clip-open-workshop"
        onClick={openWorkshopSource}>{ui('Open in Workshop')}</button>}
      {selected&&!shooting&&<>
        {selectedIndex>=0&&sequence.clips.length>1&&<button type="button" className={button} onClick={()=>openReview({id:selected.id,side:selectedIndex?'In':'Out'})}>{ui('Compare cuts…')}</button>}
        {stack&&<button type="button" className={button} disabled={stackLocked} onClick={beginTrial}>{ui('Audition…')}</button>}
        {selected.stackOrigin&&<button type="button" className={button} onClick={()=>{setContextMenu(null);setStackDialog('Unstack');}}>{ui('Unstack…')}</button>}
        {validSelectedIds.length>1&&<button type="button" className={button} onClick={()=>{setContextMenu(null);setStackDialog('Stack');}}>{ui('Stack as Takes…')}</button>}
        {isVisualClip&&<button type="button" className={button} disabled={stackLocked} onClick={()=>openEdit({kind:'Replace',id:selected.id})}>{ui('Replace…')}</button>}
        <button type="button" className={button} disabled={selected.locked} onClick={()=>openEdit({kind:'Precision Trim',id:selected.id})}>{ui('Precision Trim…')}</button>
        {isVisualClip&&<button type="button" className={button} onClick={matchFrame}>{ui('Match Frame')}</button>}
        <button type="button" className={button} onClick={()=>{setCopiedAttributes({clip:structuredClone(selected),audio:!!selectedAudio});setContextMenu(null);setEditNotice('Attributes copied. Select clips and choose Paste Attributes.');}}>{ui('Copy Attributes')}</button>
        <button type="button" className={button} disabled={!copiedAttributes} onClick={()=>openEdit({kind:'Paste Attributes',id:selected.id})}>{ui('Paste Attributes…')}</button>
      </>}
      {editTools(false)}
      <button type="button" className={button} onClick={()=>{split();setContextMenu(null);}}>{ui('Split at playhead')}</button>
      {activeSelectedSet.size>=2&&<button type="button" className={`${button} border-violet-500/50 text-violet-200`} onClick={linkSelected}><Link2 size={12}/>{ui('Link')} {activeSelectedSet.size} {ui('selected clips')}{shortcuts.link.length?' ('+shortcutText(shortcuts.link)+')':''}</button>}
      {selectedHasLinked&&<button type="button" className={`${button} border-amber-500/50 text-amber-200`} onClick={unlinkSelected}><Unlink size={12}/>{ui('Unlink group')}{shortcuts.unlink.length?' ('+shortcutText(shortcuts.unlink)+')':''}</button>}
      {selected&&preview?.kind==='video'&&<button type="button" className={button} disabled={Boolean(mvToolBusy)||selected.locked} onClick={()=>{setContextMenu(null);void extractAudioForClip(selected,preview);}}><Music size={12}/>{ui('Extract audio to Audio track')}</button>}
      {selected&&preview?.kind!=='image'&&<div className="space-y-1.5 rounded-lg border border-neutral-800 bg-neutral-950/70 p-2">
        <div className="flex items-center justify-between text-[11px] text-neutral-300">
          <span className="flex items-center gap-1"><Volume2 size={11} className="text-violet-300"/>{ui('Clip Volume')}</span>
          <span className="font-mono text-violet-200">{Math.round(valueAt(selected,'volume',keyTime(selected))*100)}%</span>
        </div>
        <input aria-label={ui('Context clip volume')} type="range" disabled={selected.locked} min={0} max={2} step={0.05} value={valueAt(selected,'volume',keyTime(selected))} onChange={e=>changeAudio(selected,'volume',Number(e.target.value))} className="w-full accent-violet-500"/>
        <div className="flex items-center justify-between pt-0.5 text-[11px] text-neutral-300">
          <span>{ui('Mute clip')}</span>
          <ToggleSwitch label={ui('Mute clip')} disabled={selected.locked} checked={!!selected.muted} onChange={muted=>patch(selected,{muted})}/>
        </div>
      </div>}
      <button type="button" className={button} onClick={()=>setContextMenu(null)}>{ui('Close menu')}</button>
    </div>}
    {agentOpen&&<TimelineAgentPanel
      sequence={sequence}
      assets={assets}
      playhead={playhead}
      onClose={()=>setAgentOpen(false)}
      onApplySequence={res=>{
        if(res.appliedCount>0){
          commit(res.sequence);
          setEditNotice(`Co-Pilot applied ${res.appliedCount} action${res.appliedCount===1?'':'s'}: ${res.summaries.join(' · ')}`);
        }else if(res.lowResClipIds.length){
          setSelectedIds(res.lowResClipIds);
          setInspectorOpen(true);
          setRightPanelMode('inspector');
          setEditNotice(`Co-Pilot selected ${res.lowResClipIds.length} low-res clip${res.lowResClipIds.length===1?'':'s'} for upscaling.`);
        }
      }}
    />}
  </div>;
}
