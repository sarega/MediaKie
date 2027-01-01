import {ShootingComparison} from './ShootingComparison';
import {rankChoices,reviewedTakes,videoChoices} from '../models/shootingComparison';
import {videoWirePreview} from '../models/shootingWire';
import {tasks,issueText,shootingVideoLabel, videoOption,taskName,taskHint} from './shootingVideoLabel';
import {ui} from '../i18n';
import {prepareTakeMedia} from '../models/shootingMedia';
import {restrictedAudio} from '../models/soundPlan';
import {ShotInputs} from './ShotInputs';
import {videoReferencePlan} from '../models/shootingReferences';
import {shotInputs} from '../models/shotInputs';
import type {MediaManifestEntry} from '../models/shootingCompiler';
import {Bookmark, BookmarkCheck, ChevronDown, Eraser, SlidersHorizontal, History} from 'lucide-react';
import {rememberVideoResolution, videoResolution,videoResolutionPreference} from '../models/videoGenPreferences';
import {BoardModelPicker} from './BoardModelPicker';
import {PromptShelf,ShootingNavigation,type ShootingPage} from './ShootingNavigation';
import {boardGroup,boardModels,boardCapability,type BoardSettings} from '../models/shootingImages';
import {useModelManager} from '../models/modelManager';
import {ShootingVoice} from './ShootingVoice';
import { ShotContext, TakeContext } from './TakeProject';
import { bundlePlan, missingInputs, relinkInput, sameRequest, snapshotParameters } from '../models/shootingBundles';
import { rightsIssue, submissionIssue } from '../models/guideProduction';
import { referenceStackAt, videoDestination, takeNumbers, takePlacement, usesTake } from '../models/takeStack';
import { isShootingTarget,referenceIds,shootingTargets,validPlan } from '../models/shooting';
// B4: Shooting Director Panel — Text/Settings/State authoring, Live Compiled Plan,
// Media Manifest with per-take exclusion, Cost Estimate, Generate, Retake, and Use Take.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, CheckCircle2, Loader2, RotateCcw, Sparkles } from 'lucide-react';
import { ToggleSwitch } from '../ui/ToggleSwitch';
import { createLocalId } from '../lib/localId';
import { overlayTrackCountFor, overlayTrackIndex, videoTrackKey, timelineTimecode, type TimelineGap } from '../models/sequence';
import type { ProductionAsset, ProductionSequence } from '../models/assets';
import type { GenerationLog } from '../types';
import type { ReferenceRegion, ReferenceTrack, ShootingDirectorState, ShootingPlan } from '../models/shooting';
import { buildShootingSubmitParams, listShootingCapabilities, resolveShootingRegistryModel, type ShootingModality } from '../models/shootingModels';
import { compileShootingPlan, type CompileShootingInput } from '../models/shootingCompiler';
import { summarizeCinemaSettings, type CinemaSettings } from '../models/cinemaPresets';
import { CinemaPresetPicker } from './CinemaPresetPicker';
import { SceneRulesCard, type TrackChip } from './SceneRulesCard';
import { applySceneRulesToPrompt, resolveTrackMentions, type SceneRules } from '../models/sceneRules';
import { TimelineGeneratePanel } from './TimelineGeneratePanel';
import type { TimelineGenJob, TimelineGenMode, TimelineGenTarget } from '../models/timelineGenerate';
import {
  createTakeFromPlan,
  failSubmission,
  transitionTakeJob,
  type TakeSnapshot,
} from '../models/shootingTakes';

// Keep the compiler's original cost string in the take and provider preview.
function displayEstimate(text:string) {
  return text.split(' · ').map(part=>{
    const fixed=part.match(/^(\d+(?:\.\d+)?) cr \(fixed\)$/);
    if(fixed)return ui('{0} cr (fixed)',fixed[1]);
    const amount=part.match(/^Estimated \$(\d+(?:\.\d+)?)$/);
    if(amount)return ui('Estimated ${0}',amount[1]);
    const video=part.match(/^([\d.]+)s out \+ ([\d.]+)s ref video$/);
    if(video)return ui('{0}s out + {1}s ref video',video[1],video[2]);
    return ui(part).replace(/^(\d+(?:\.\d+)?) cr\b/,(_,n)=>n+' '+ui('cr'));
  }).join(' · ');
}

const btn =
  'min-h-7 rounded-md border border-neutral-700 bg-neutral-800 px-2 py-1 text-[12px] font-medium text-neutral-100 hover:bg-neutral-700 disabled:opacity-40';
const inp = 'min-h-7 min-w-0 w-full rounded-md border border-neutral-700 bg-neutral-950 px-2 py-1 text-xs text-neutral-100';

type Props = {
  liveScales?: import('../models/gapFrames').LiveScales;
  capturedReference?:string;
  trackEditor?:React.ReactNode;
  onEditInput?:(entry: MediaManifestEntry, start:number, end:number)=>void;
  prompts?:string[];
  savePrompt?:(text:string)=>void;
  projectId: string;
  sequenceId: string;
  sequence: ProductionSequence;
  plan: ShootingPlan;
  shotPlan?: ShootingPlan;
  referenceShot?: { id: string; start: number };
  referenceImages?: ProductionAsset[];
  assets: ProductionAsset[];
  frame: number;
  selectedTrack?: ReferenceTrack;
  logs?: GenerationLog[];
  onAddRegion: (trackRole: ReferenceTrack['role'], region: ReferenceRegion) => void;
  onUpdateDirectorState?: (state: ShootingDirectorState) => void;
  onFitTracksToSpan?: (startFrame: number, endFrame: number) => void;
  onUpsertPromptRegion?: (text: string, inFrame: number, outFrame: number) => void;
  onGenerate?: (prompt: string, image?: string, video?: string, params?: Record<string, any>) => Promise<void>;
  selectedGap?: TimelineGap | null;
  v1GapsCount?: number;
  onContinuity?: () => void;
  onClearGap?: () => void;
  aiGenJobs?: TimelineGenJob[];
  onSubmitGapJob?: (job: TimelineGenJob, prompt: string, params: Record<string, any>) => Promise<void>;
  onInsertGapJob?: (requestId: string, targetOverride?: TimelineGenTarget) => void;
  onDismissGapJob?: (requestId: string) => void;
  onSeek?: (time: number) => void;
};

export function ShootingDirectorPanel({
  liveScales,capturedReference,trackEditor,onEditInput,prompts=[],savePrompt,
  projectId,
  sequenceId,
  sequence,
  plan,
  shotPlan = plan,
  referenceShot,
  referenceImages,
  assets,
  frame,
  selectedTrack,
  logs = [],
  onAddRegion,
  onUpdateDirectorState,
  onFitTracksToSpan,
  onUpsertPromptRegion,
  onGenerate,
  selectedGap,
  v1GapsCount = 0,
  onClearGap, onContinuity,
  aiGenJobs = [],
  onSubmitGapJob,
  onInsertGapJob,
  onDismissGapJob,
  onSeek,
}: Props) {
  const project = React.useContext(TakeContext);
  const referenceBundleId = referenceShot?.id;
  const shot = React.useContext(ShotContext);
  const store = project?.store ?? { jobs: [], snapshots: [], versions: [] };
  const deliveryId=shot.session?.guideDeliveryId??shot.source?.guideDeliveryId;
  const delivery=deliveryId&&sequence.animatic?.deliveries.find(d=>d.id===deliveryId);
  const parentTakeId = shot.session?.bundle.parentTakeId ?? shot.source?.snapshotId;
  const independent = !!shot.version && shot.version.shotId !== shot.source?.shotId;
  const bundleHeader = useRef<HTMLDivElement>(null);
  useEffect(() => {
    bundleHeader.current?.scrollIntoView({ block: 'nearest' });
  }, [parentTakeId]);
  const ratio = shot.source?.bundle?.ratio ?? sequence.ratio;
  const savedDir = plan.directorState;
  const [firstFrameAssetId, setFirstFrame] = useState(savedDir?.firstFrameAssetId);
  const [lastFrameAssetId, setLastFrame] = useState(savedDir?.lastFrameAssetId);
  const [notice, setNotice] = useState('');
  const [permittedRepeat, setPermittedRepeat] = useState(false);
  const submitting = useRef(false);
  const [liveShot, setLiveShot] = useState<{ id?: string; frame: number; target: string; referenceBundleId?: string }>();
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const [frameComposer,setFrameComposer] = useState(!!(savedDir?.firstFrameAssetId || savedDir?.lastFrameAssetId || delivery?.mode==='ends'));
  const [panelTab,setPanelTab]=useState<ShootingPage>(()=>savedDir?.modality==='image'?'image':savedDir?.draftVideo?'motion':frameComposer?'start-end':savedDir?.modality==='video'||shot.source||shot.session?'final':'image');
  const [timelineMode, setTimelineMode] = useState<TimelineGenMode>('fill-gap');
  function selectTimelineMode(mode: TimelineGenMode) {
    setTimelineMode(mode);
    setPanelTab(mode === 'start-end' ? 'start-end' : 'fit-gap');
    if (mode !== 'fill-gap') onClearGap?.();
  }
  const [draftVideo,setDraftVideo]=useState(!!savedDir?.draftVideo);
  const [boardSettings,setBoardSettings]=useState<BoardSettings>(savedDir?.boardSettings??{});
  const {disabledIds}=useModelManager();
  const images=useMemo(()=>boardModels().filter(m=>!disabledIds.includes(m.logicalId)),[disabledIds]);
  const lastImage=useRef(savedDir?.modality==='image'?savedDir.modelId:undefined);
  const lastVideo=useRef(savedDir?.modality==='video'?savedDir.modelId:undefined);
  const returnPage=useRef<ShootingPage>(panelTab);
  const lastGenerator=useRef<ShootingPage>(panelTab);
  React.useLayoutEffect(()=>{
    if(panelTab!=='tracks'&&panelTab!=='prompts'){
      lastGenerator.current=panelTab;
      return;
    }
    // Return to the same generator without resetting the current frame pair.
    shot.onGeneratorReturn?.({show:()=>setPanelTab(lastGenerator.current)});
    return ()=>shot.onGeneratorReturn?.(undefined);
  },[shot.onGeneratorReturn,panelTab]);
  const root = useRef<HTMLElement>(null);
  const scrollArea = useRef<HTMLDivElement>(null);
  const takesList = useRef<HTMLDivElement>(null);
  const promptTools = useRef<HTMLDetailsElement>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [sceneRules, setSceneRules] = useState<SceneRules>(() => savedDir?.sceneRules ?? {});
  useEffect(() => {
    if (selectedGap) selectTimelineMode('fill-gap');
  }, [selectedGap?.id]);
  const [modality, setModality] = useState<ShootingModality>(() => savedDir?.modality || (panelTab==='image'?'image':'video'));
  const capabilities = useMemo(() => modality==='image'?images.map(boardCapability):listShootingCapabilities('video'), [modality,images]);
  const [modelId, setModelId] = useState(() => savedDir?.modelId || (modality==='image'&&shotPlan.tracks.some(t=>!t.mute&&t.regions.some(r=>r.kind==='media'&&r.usage==='reference'&&r.inFrame<=frame&&r.outFrame>frame)) ? images.find(m=>boardGroup(m)==='Image → Image')?.logicalId : undefined) || capabilities[0]?.logicalId || 'happywan/video-prime');
  const boardModel=images.find(m=>m.logicalId===modelId);
  function selectImage(id:string){
    if(id!==lastImage.current)setBoardSettings({});
    lastImage.current=id;
    setModelId(id);
    setResolution(images.find(m=>m.logicalId===id)?boardCapability(images.find(m=>m.logicalId===id)).defaultResolution:'Default');
  }
  function selectVideo(id:string) {
    const cap=listShootingCapabilities('video').find(c=>c.logicalId===id);
    setModelId(id);
    if(cap)setResolution(videoResolution(cap.supportedResolutions,cap.defaultResolution,modality==='video'?preferredResolution:undefined));
  }
  function go(page:ShootingPage){
    setNotice('');
    if(page==='start-end'||page==='fit-gap')selectTimelineMode(page==='start-end'?'start-end':'fill-gap');
    if(page==='prompts')returnPage.current=panelTab==='tracks'||panelTab==='prompts'?(modality==='image'?'image':draftVideo?'motion':'final'):panelTab;
    if(page==='image'||page==='motion'||page==='final'||page==='start-end'){
      if(page!=='start-end'){
        setFrameComposer(false);
        setFirstFrame(undefined);
        setLastFrame(undefined);
      }
      if((page==='final'||page==='start-end')&&(modality==='image'||draftVideo||frameComposer))setExcludedIds([]);
      const next=page==='image'?'image':'video';
      if(modality!==next){
        if(next==='image'){
          lastVideo.current=modelId;
          const ref=shotPlan.tracks.some(t=>!t.mute&&t.regions.some(r=>r.kind==='media'&&r.usage==='reference'&&r.inFrame<=frame&&r.outFrame>frame&&r.assetIds.some(id=>assets.some(a=>a.id===id&&a.kind==='image'))));
          const preferred=images.find(m=>m.logicalId===lastImage.current)??images.find(m=>m.category===(ref?'image-to-image':'text-to-image'))??images[0];
          if(preferred)selectImage(preferred.logicalId);
        }else{
          lastImage.current=modelId;
          selectVideo(lastVideo.current||listShootingCapabilities('video')[0].logicalId);
        }
        setModality(next);
      }
      setDraftVideo(page==='motion');
    }
    setPanelTab(page);
    setSettingsOpen(false);
    scrollArea.current?.scrollTo(0,0);
  }
  const [selectedOutputs,selectOutput]=useState<Record<string,string>>({});
  const lastCapture=useRef(capturedReference);
  useEffect(()=>{
    if(!capturedReference||lastCapture.current===capturedReference)return;
    lastCapture.current=capturedReference;
    go('image');
    setPromptOverride(null);
    const sourceModels=images.filter(m=>boardGroup(m)==='Image → Image');
    const preferred=sourceModels.find(m=>m.logicalId===lastImage.current)??sourceModels[0];
    if(preferred)selectImage(preferred.logicalId);
    else setNotice(ui('Enable an Image → Image model to use this frame as a reference.'));
  },[capturedReference]);
  const activeCap = capabilities.find((c) => c.logicalId === modelId) || capabilities[0];
  const resolutionChoices = activeCap?.supportedResolutions?.length ? activeCap.supportedResolutions : [sequence.resolution];
  const [resolution, setResolution] = useState<string>(() => savedDir?.resolution || videoResolution(resolutionChoices,activeCap?.defaultResolution,modality==='image'?'':undefined) || sequence.resolution);
  useEffect(() => {
    if (!capabilities.some((c) => c.logicalId === modelId) && capabilities[0]) {
      if(modality==='image'){
        const ref=shotPlan.tracks.some(t=>!t.mute&&t.regions.some(r=>r.kind==='media'&&r.usage==='reference'&&r.inFrame<=frame&&r.outFrame>frame));
        selectImage((images.find(m=>m.id==='nano-banana-2-1'&&m.category===(ref?'image-to-image':'text-to-image'))??images[0]).logicalId);
      }else setModelId(capabilities[0].logicalId);
    }
  }, [capabilities, modelId]);
  useEffect(() => {
    if (!activeCap?.supportedResolutions?.length) return;
    if (!activeCap.supportedResolutions.includes(resolution)) {
      setResolution(videoResolution(activeCap.supportedResolutions,activeCap.defaultResolution,modality==='image'?'':undefined));
    }
  }, [activeCap, resolution]);

  const [spanSec, setSpanSec] = useState(() => savedDir?.spanSec ?? 5);
  const [fineSpan, setFineSpan] = useState(() => savedDir?.fineSpan ?? false);
  const [directionText, setDirectionText] = useState(() => savedDir?.directionText ?? '');
  const [target, setTarget] = useState<TakeSnapshot['target']>(() => savedDir?.target ?? 'V1');
  const [excludedIds, setExcludedIds] = useState<string[]>(() => savedDir?.excludedIds ?? []);

  const [showPrompt, setShowPrompt] = useState(() => Boolean(savedDir?.promptOverride));
  const [showPayloadJson, setShowPayloadJson] = useState(false);
  const [showCinemaModal, setShowCinemaModal] = useState(false);
  const [cinemaOverride, setCinemaOverride] = useState<CinemaSettings>(() => savedDir?.cinemaOverride ?? {});
  const [promptOverride, setPromptOverride] = useState<string | null>(() => savedDir?.promptOverride ?? null);
  const [enhanceEngine, setEnhanceEngine] = useState<'kie-deepseek' | 'kie-gemini' | 'local'>(() => savedDir?.enhanceEngine ?? 'kie-deepseek');
  const [enhanceStyle, setEnhanceStyle] = useState<'tight' | 'cinematic' | 'vivid'>(() => savedDir?.enhanceStyle ?? 'tight');
  const [newVideoTrack,setNewVideoTrack]=useState(!!savedDir?.newVideoTrack);
  const [insertTakes, setInsertTakes] = useState(true);
  // Extensions do not include the source. Leave them in Takes by default
  // so that auto-placement cannot cover the selected performance.
  const [insertContinuation, setInsertContinuation] = useState(false);
  const continuation = activeCap?.videoTask==='extend';
  const autoInsertTakes = continuation ? insertContinuation : insertTakes;
  const setAutoInsertTakes = continuation ? setInsertContinuation : setInsertTakes;
  const [justQueued, setJustQueued] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [enhancing, setEnhancing] = useState(false);
  const [enhanceNotice, setEnhanceNotice] = useState<{ kind: 'ok' | 'blocked' | 'error'; text: string } | null>(null);
  const [promptResetNotice, setPromptResetNotice] = useState<{ previousText: string; fromRange: string } | null>(null);
  const overrideContextRef = useRef<string>('');
  const lastSubmittedShotRef = useRef<{ startFrame: number; endFrame: number; directionText: string } | null>(null);

  // Re-hydrate from saved project plan whenever projectId or sequenceId switches
  const hydratedKeyRef = useRef(`${projectId}:${sequenceId}`);
  const lastSavedJsonRef = useRef(JSON.stringify(plan.directorState || null));
  useEffect(() => {
    const key = `${projectId}:${sequenceId}`;
    if (hydratedKeyRef.current === key) return;
    hydratedKeyRef.current = key;
    const d = plan.directorState;
    const nextMod = d?.modality || (shot.source||shot.session?'video':'image');
    lastImage.current=nextMod==='image'?d?.modelId:undefined;
    lastVideo.current=nextMod==='video'?d?.modelId:undefined;
    const nextCaps = listShootingCapabilities(nextMod);
    const nextModel = d?.modelId && nextCaps.some((c) => c.logicalId === d.modelId) ? d.modelId : nextCaps[0]?.logicalId || 'happywan/video-prime';
    const nextCap = nextCaps.find((c) => c.logicalId === nextModel) || nextCaps[0];
    const restoreFrames = !!(d?.firstFrameAssetId || d?.lastFrameAssetId || delivery?.mode==='ends');
    setFrameComposer(restoreFrames);
    setPanelTab(nextMod==='image'?'image':d?.draftVideo?'motion':restoreFrames?'start-end':'final');
    setDraftVideo(!!d?.draftVideo);setBoardSettings(d?.boardSettings??{});
    setModality(nextMod);
    setModelId(nextModel);
    setResolution(d?.resolution || videoResolution(nextCap?.supportedResolutions??[],nextCap?.defaultResolution,nextMod==='image'?'':undefined) || sequence.resolution);
    setSpanSec(d?.spanSec ?? 5);
    setFineSpan(d?.fineSpan ?? false);
    setDirectionText(d?.directionText ?? '');
    setTarget(d?.target ?? 'V1');
    setNewVideoTrack(!!d?.newVideoTrack);
    setFirstFrame(d?.firstFrameAssetId);
    setLastFrame(d?.lastFrameAssetId);
    setLiveShot(undefined);
    setExcludedIds(d?.excludedIds ?? []);
    setCinemaOverride(d?.cinemaOverride ?? {});
    setPromptOverride(d?.promptOverride ?? null);
    setShowPrompt(Boolean(d?.promptOverride));
    if (d?.enhanceEngine) setEnhanceEngine(d.enhanceEngine);
    setEnhanceStyle(d?.enhanceStyle ?? 'tight');
    setSceneRules(d?.sceneRules ?? {});
    lastSavedJsonRef.current = JSON.stringify(d || null);
  }, [projectId, sequenceId, plan.directorState, sequence.resolution]);

  // Sync spanSec back when user drags the purple Shoot bracket on the timeline or changes the top range input
  useEffect(() => {
    const ext = plan.directorState?.spanSec;
    if (ext !== undefined && Number.isFinite(ext) && Math.abs(ext - spanSec) > 1e-4) {
      setSpanSec(ext);
    }
  }, [plan.directorState?.spanSec]);

  // Persist every Shooting Director setting into project's sequence.shooting.directorState
  const frameMode = modality==='video' && !draftVideo && (panelTab==='start-end' || (frameComposer && (panelTab==='tracks'||panelTab==='prompts')));
  const currentDirectorState: ShootingDirectorState = useMemo(() => {
    const cleanCinema: Record<string, string | number | boolean> = {};
    for (const [k, v] of Object.entries(cinemaOverride || {})) {
      if ((typeof v === 'number' && Number.isFinite(v)) || typeof v === 'boolean' || typeof v === 'string') {
        cleanCinema[k] = v;
      }
    }
    return {
      modality,firstFrameAssetId:frameMode?firstFrameAssetId:undefined,lastFrameAssetId:frameMode?lastFrameAssetId:undefined,
      draftVideo:modality==='video'&&draftVideo,
      boardSettings:modality==='image'?boardSettings:undefined,
      modelId,
      resolution,
      spanSec,
      fineSpan,
      target: target === 'Storyboard' ? 'V1' : target,
      ...(newVideoTrack?{newVideoTrack:true}:{}),
      directionText,
      promptOverride,
      cinemaOverride: cleanCinema,
      excludedIds,
      enhanceEngine,
      enhanceStyle,
      sceneRules,
    };
  }, [modality,draftVideo,frameMode,boardSettings, firstFrameAssetId,lastFrameAssetId,modelId, resolution, spanSec, fineSpan, target, newVideoTrack, directionText, promptOverride, cinemaOverride, excludedIds, enhanceEngine, enhanceStyle, sceneRules]);
  const latestDirectorRef = useRef(currentDirectorState);
  latestDirectorRef.current = currentDirectorState;
  const onUpdateDirectorRef = useRef(onUpdateDirectorState);
  onUpdateDirectorRef.current = onUpdateDirectorState;

  useEffect(() => {
    if (!onUpdateDirectorRef.current) return;
    const serialized = JSON.stringify(currentDirectorState);
    if (serialized === lastSavedJsonRef.current) return;
    const timer = setTimeout(() => {
      if (serialized === lastSavedJsonRef.current) return;
      lastSavedJsonRef.current = serialized;
      onUpdateDirectorRef.current?.(currentDirectorState);
    }, 80);
    return () => clearTimeout(timer);
  }, [currentDirectorState]);

  useEffect(() => {
    return () => {
      const serialized = JSON.stringify(latestDirectorRef.current);
      if (serialized !== lastSavedJsonRef.current) {
        lastSavedJsonRef.current = serialized;
        onUpdateDirectorRef.current?.(latestDirectorRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (savedDir?.enhanceEngine) return;
    fetch('/api/prompt-enhancer/config')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.engine && ['kie-deepseek', 'kie-gemini', 'local'].includes(d.engine)) {
          setEnhanceEngine(d.engine);
        }
      })
      .catch(() => {});
  }, []);

  // Quick authoring inputs for text / settings / state regions
  const [authorMode, setAuthorMode] = useState<'none' | 'text' | 'settings' | 'state'>('none');
  const [textDraft, setTextDraft] = useState('');
  const [settingKey, setSettingKey] = useState('lensMm');
  const [settingVal, setSettingVal] = useState('85');
  const [stateField, setStateField] = useState('glass');
  const [stateVal, setStateVal] = useState('half-full');

  // Tick elapsed seconds while any take is actively generating
  const hasActiveJobs = store.jobs.some((j) => j.status === 'submitting' || j.status === 'pending');
  useEffect(() => {
    if (!hasActiveJobs) return;
    const timer = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [hasActiveJobs]);

  const startFrame = Math.max(0, Math.min(plan.durationFrames - 1, shot.session?.anchorFrame??shot.version?.anchorFrame??shot.source?.anchorFrame??frame));
  const endFrame = Math.min(plan.durationFrames, startFrame + Math.max(1, Math.round(spanSec * plan.fps)));

  // Resolve the active Prompt Track region at the current playhead.
  const promptTrack = useMemo(
    () =>
      shotPlan.tracks.find((t) => t.role === 'Direction' && t.label === 'Prompt') ??
      shotPlan.tracks.find((t) => t.role === 'Direction' && t.regions.every((r) => r.kind === 'text')),
    [shotPlan.tracks],
  );
  const activePromptRegion = useMemo(() => {
    if (!promptTrack) return undefined;
    const hit = promptTrack.regions.find((r) => r.kind === 'text' && r.inFrame <= startFrame && r.outFrame > startFrame);
    return hit && hit.kind === 'text' ? hit : undefined;
  }, [promptTrack, startFrame]);

  // Live-sync Shot Direction box with the Prompt Track whenever playhead enters
  // a different prompt clip or moves into an empty gap.
  const lastPromptRegionKeyRef = useRef<string>('__init__');
  const promptSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // A director autosave can complete before the debounced Prompt track write.
  // Always use the track callback bound to the latest plan, not the typing render.
  const upsertRef=useRef(onUpsertPromptRegion);
  upsertRef.current=onUpsertPromptRegion;
  useEffect(() => {
    const nextKey = activePromptRegion ? `${activePromptRegion.id}:${activePromptRegion.text}` : `empty:${promptTrack ? 'hasTrack' : 'noTrack'}`;
    if (lastPromptRegionKeyRef.current === '__init__') {
      lastPromptRegionKeyRef.current = nextKey;
      if (!shot.source && activePromptRegion && activePromptRegion.text !== directionText) {
        setDirectionText(activePromptRegion.text);
      }
      return;
    }
    const prevRegionId = lastPromptRegionKeyRef.current.split(':')[0];
    const nextRegionId = activePromptRegion ? activePromptRegion.id : 'empty';
    if (prevRegionId !== nextRegionId) {
      if (promptSyncTimerRef.current) {
        clearTimeout(promptSyncTimerRef.current);
        promptSyncTimerRef.current = null;
      }
      lastPromptRegionKeyRef.current = nextKey;
      if (activePromptRegion) {
        setDirectionText(activePromptRegion.text);
        setPromptOverride(null);
        setEnhanceNotice(null);
        setPromptResetNotice(null);
      } else if (promptTrack) {
        // Playhead moved off a Prompt Track clip into an empty gap -> clear for next shot!
        setDirectionText('');
        setPromptOverride(null);
        setEnhanceNotice(null);
      }
    } else if (activePromptRegion && nextKey !== lastPromptRegionKeyRef.current) {
      lastPromptRegionKeyRef.current = nextKey;
    }
  }, [activePromptRegion, promptTrack]);

  useEffect(() => {
    return () => {
      if (promptSyncTimerRef.current) clearTimeout(promptSyncTimerRef.current);
    };
  }, []);

  const syncPromptToTrack = (text: string) => {
    if (!onUpsertPromptRegion) return;
    if (promptSyncTimerRef.current) clearTimeout(promptSyncTimerRef.current);
    promptSyncTimerRef.current = setTimeout(() => {
      promptSyncTimerRef.current = null;
      upsertRef.current?.(text, startFrame, endFrame);
    }, 150);
  };

  const finalVideo = modality === 'video' && !draftVideo && !deliveryId;
  const session = shot.session?.bundle ?? shot.source?.bundle?.session;
  const inputPlan = useMemo(() => {
    if (modality !== 'video') return shotPlan;
    if (frameMode) return {...shotPlan, tracks:shotPlan.tracks.map(t=>({
      ...t, regions:t.regions.filter(r=>r.kind!=='media'),
    })).filter(t=>t.regions.length)};
    if (deliveryId) return shotPlan;
    // A legacy take may call an Animatic a Guide because it was never
    // sent. Only an explicit preview, or a restricted local recording,
    // overrides today's Reference track.
    const local = new Set<string>(session?.draft.media.filter(link=>link.range?.localOnly).map(link=>link.assetId));
    return videoReferencePlan(shotPlan,local);
  }, [shotPlan, modality, frameMode, deliveryId, session]);
  const compileInput = useMemo<CompileShootingInput>(
    () => ({
        plan: inputPlan,
        assets,
        sequenceId,
        ratio,
        ...(frameMode?{firstFrameAssetId,lastFrameAssetId}:{}),
        resolution,
        requestRange: [startFrame, endFrame],
        modelId,
        boardSettings:modality==='image'?boardSettings:undefined,
        directionText,
        excludedAssetIds: frameMode ? [] : excludedIds,
        overrideSettings: Object.keys(cinemaOverride).length ? cinemaOverride : undefined,
        sceneRules,
      }),
    [inputPlan, assets, sequenceId, ratio, modality,frameMode,boardSettings,firstFrameAssetId,lastFrameAssetId,resolution, startFrame, endFrame, modelId, directionText, excludedIds, cinemaOverride, sceneRules],
  );
  const preferredResolution=videoResolutionPreference()||resolution;
  const choices=useMemo(()=>modality==='video'?videoChoices(compileInput,disabledIds,frameMode,preferredResolution):[],
    [modality,compileInput,disabledIds,frameMode,preferredResolution]);
  const currentChoice=choices.find(c=>c.plan.capability.logicalId===modelId);
  const compiled = useMemo(() => currentChoice?.plan??compileShootingPlan(compileInput), [currentChoice,compileInput]);
  const reviews=useMemo(()=>reviewedTakes(sequence,store),[sequence,store.snapshots,store.jobs]);
  const omitted = compiled.manifest.filter(m => m.status === 'omitted');
  const videoBlocked = modality==='video' && (currentChoice?.blocked || compiled.status==='blocked');
  // An I2V-only route selected on a reference timeline can be rescued by a
  // reference route. Never replace an edit, extension or transfer with one.
  const intent=currentChoice?.task==='frames'&&!frameMode?'reference':currentChoice?.task;
  const alternative=videoBlocked&&!deliveryId&&intent&&rankChoices(choices,intent,resolution,reviews)
    .find(c=>!c.blocked && c.plan.capability.logicalId!==modelId)?.plan.capability;
  const outputLabel=compiled.capability.durationPolicy==='auto'?ui('Auto'):compiled.durationSec+ui('s');
  const activeSettings = compiled.segments[0]?.settings ?? {};
  const cinemaBadges = useMemo(() => summarizeCinemaSettings(activeSettings), [activeSettings]);
  const activeTrackChips = useMemo<TrackChip[]>(() => {
    const seen = new Map<string, TrackChip>();
    for (const m of compiled.manifest) {
      if (m.status !== 'included' || m.roleSlot !== 'reference' || !m.tag) continue;
      for (const rawLabel of m.trackLabels) {
        const label = rawLabel.trim();
        if (!label) continue;
        const key = label.toLowerCase();
        if (!seen.has(key)) {
          seen.set(key, { label, tag: m.tag, role: m.roles[0] || 'Ref' });
        }
      }
    }
    return [...seen.values()];
  }, [compiled.manifest]);
  const insertTrackMentionIntoPrompt = (label: string) => {
    const mention = label.includes(' ') ? `@${label.replace(/\s+/g, '_')}` : `@${label}`;
    const sep = directionText && !directionText.endsWith(' ') && !directionText.endsWith('\n') ? ' ' : '';
    const nextVal = `${directionText}${sep}${mention} `;
    setDirectionText(nextVal);
    setPromptOverride(null);
    setEnhanceNotice(null);
    setPromptResetNotice(null);
    syncPromptToTrack(nextVal);
  };

  const toggleExclude = (assetId: string) =>
    setExcludedIds((old) => (old.includes(assetId) ? old.filter((id) => id !== assetId) : [...old, assetId]));

  const compiledContextKey = `${startFrame}:${endFrame}:${compiled.compiledPrompt}`;
  useEffect(() => {
    // A promptless comparison has no prompt context of its own. Recheck
    // the previous context when returning to a text-capable model.
    if (compiled.capability.mediaOnly) return;
    // Auto-clear stale enhanced/custom override whenever the playhead moves or
    // references/direction/cinema settings change, so an old shot's prompt never
    // haunts a new shot.
    if (promptOverride !== null) {
      if (!overrideContextRef.current) {
        overrideContextRef.current = compiledContextKey;
      } else if (overrideContextRef.current !== compiledContextKey) {
        overrideContextRef.current = '';
        setPromptOverride(null);
        setEnhanceNotice(null);
      }
    }
  }, [compiledContextKey, promptOverride, compiled.capability.mediaOnly]);

  useEffect(() => {
    // Once a shot has been submitted for [startFrame, endFrame] and the user moves
    // the playhead past that take's range, clear the already-used direction text
    // automatically so the next shot starts clean.
    const last = lastSubmittedShotRef.current;
    if (!last || !last.directionText.trim()) return;
    const movedOutside = startFrame >= last.endFrame || startFrame < last.startFrame - Math.round(plan.fps);
    if (movedOutside && directionText === last.directionText) {
      lastSubmittedShotRef.current = null;
      setDirectionText('');
      setPromptOverride(null);
      setEnhanceNotice(null);
      setPromptResetNotice({
        previousText: last.directionText,
        fromRange: `${timelineTimecode(last.startFrame / plan.fps, plan.fps)}–${timelineTimecode(last.endFrame / plan.fps, plan.fps)}`,
      });
    }
  }, [startFrame, directionText, plan.fps]);

  const effectivePrompt = useMemo(
    () =>
      compiled.capability.mediaOnly?'':promptOverride !== null
        ? resolveTrackMentions(applySceneRulesToPrompt(promptOverride, sceneRules, { includePrefix: false }), compiled.manifest)
        : compiled.compiledPrompt,
    [promptOverride, compiled, sceneRules],
  );

  const inputs = useMemo(() => shotInputs(compiled.manifest, compiled.capability.mediaOnly?'':directionText + ' ' + effectivePrompt,
    shotPlan.tracks.filter(t => t.regions.some(r => r.kind === 'media')).map(t => t.label)),
    [compiled, directionText, effectivePrompt, shotPlan]);
  const referenceVideos = inputs.included.filter(m=>m.kind==='video').map(m=>m.assetId);
  const guideRestriction = shot.studio && sequence.animatic?.renders.flatMap(r=>r.guides)
    .filter(g=>referenceVideos.includes(g.video)).map(g=>rightsIssue(shot.studio,g)).find(Boolean);
  const missingAnimatic = finalVideo && !frameMode && inputs.skipped.some(m => /^@animatic(?:$|[ _]·)/i.test(m));

  const enhanceCompiledPrompt = async (engineOverride?: 'kie-deepseek' | 'kie-gemini' | 'local') => {
    const engine = engineOverride || enhanceEngine;
    setEnhancing(true);
    setEnhanceNotice(null);
    try {
      const requiredTags = compiled.manifest
        .filter((m) => m.status === 'included' && m.tag)
        .map((m) => m.tag);
      const res = await fetch('/api/prompt-enhancer/enhance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: compiled.compiledPrompt,
          engine,
          modelName: compiled.capability.name,
          maxChars: compiled.capability.maxPromptChars,
          requiredTags,
          style: enhanceStyle,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.ok && typeof data.enhancedPrompt === 'string') {
        overrideContextRef.current = compiledContextKey;
        setPromptOverride(data.enhancedPrompt);
        setShowPrompt(true);
        setEnhanceNotice({
          kind: 'ok',
          text: `Enhanced with ${data.model}${data.missingTags?.length ? ` (preserved tags: ${data.missingTags.join(', ')})` : ''}`,
        });
      } else if (data.blocked) {
        // Immediately drop any old override so the user's fresh Direct + Technical
        // prompt (direction + camera/lens + refs) is sent cleanly without LLM censoring.
        setPromptOverride(null);
        setShowPrompt(true);
        setEnhanceNotice({
          kind: 'blocked',
          text: 'LLM safety filter refused enhancement — switched to your Direct + Technical prompt (camera/lens + refs intact). You can Generate directly without Enhance.',
        });
      } else {
        setPromptOverride(null);
        setEnhanceNotice({
          kind: 'error',
          text: data.reason || data.error || 'Prompt enhancement unavailable. Using Direct + Technical prompt.',
        });
      }
    } catch (e: any) {
      setEnhanceNotice({ kind: 'error', text: e?.message || 'Prompt enhancement failed.' });
    } finally {
      setEnhancing(false);
    }
  };

  const placement = useMemo(() => takePlacement(sequence, target === 'Storyboard' ? 'V1' : target,
    [startFrame, endFrame], plan.fps), [sequence, target, startFrame, endFrame, plan.fps]);
  const live = liveShot?.frame === startFrame && liveShot.target === target && liveShot.referenceBundleId === referenceBundleId;
  const activeShotId =
    shot.session?.bundle.shotId ??
    shot.version?.shotId ??
    shot.source?.shotId ??
    (live ? liveShot.id : finalVideo && target !== 'Storyboard'
      ? referenceStackAt(sequence, store, sequenceId, referenceVideos, startFrame, endFrame, target) : undefined);
  const linkedLayer = activeShotId && sequence.overlays?.find(c => c.takeStack?.shotId === activeShotId);
  const currentTrack = linkedLayer ? videoTrackKey(overlayTrackIndex(linkedLayer)) :
    activeShotId && sequence.clips.some(c => c.takeStack?.shotId === activeShotId) ? 'V1' : undefined;
  const outputTarget = finalVideo && autoInsertTakes
    ? videoDestination(sequence,placement.target,placement.offset,placement.duration,newVideoTrack) : undefined;
  const targetCount = finalVideo ? Math.max(5,overlayTrackCountFor(sequence)+1,
    isShootingTarget(target)?Number(target.slice(1)):1) : 5;
  const missing = useMemo(() => missingInputs(bundlePlan(inputPlan,[startFrame,endFrame],currentDirectorState), assets), [inputPlan, assets, startFrame, endFrame, currentDirectorState]);
  const submission = useMemo(() => {
    if (compiled.status === 'blocked'||videoBlocked) return;
    try {
      if(compiled.capability.modality==='video'&&effectivePrompt.length>compiled.capability.maxPromptChars) throw Error(ui('Shorten the video prompt.'));
      const value=buildShootingSubmitParams({
        capability: compiled.capability,
        payload: compiled.payload,
        requestId: 'preview',
        noMusic: sceneRules.noMusic,
      });
      const wire=compiled.capability.modality==='video'?
        videoWirePreview(compiled.capability,resolveShootingRegistryModel(compiled.capability,compiled.payload),
          compiled.manifest,value,effectivePrompt):undefined;
      return {value,wire};
    } catch (error) {
      return {error:error instanceof Error ? error.message : 'Check these reference details and selected media.'};
    }
  }, [compiled, sceneRules.noMusic,videoBlocked,effectivePrompt]);
  const params = submission?.value;
  const safeParams = useMemo(() => (params ? snapshotParameters(params, compiled) : {}), [params, compiled]);
  const jobsById = useMemo(
    () => new Map<string, import('../models/shootingTakes').TakeJobRecord>(store.jobs.map((j) => [j.snapshotId, j])),
    [store.jobs],
  );
  const duplicate =
    !!activeShotId &&
    store.snapshots.some((snap) => {
      const job = jobsById.get(snap.snapshotId);
      return (
        job &&
        ['pending', 'submitting', 'unknown'].includes(job.status) &&
        sameRequest(snap, activeShotId, compiled, resolution, ratio, effectivePrompt, safeParams)
      );
    });
  const isDuplicateActive = duplicate && !permittedRepeat;
  const frameConflict =
    frameMode && (!firstFrameAssetId || !activeCap?.supportsFirstLast);
  // A voice may also have been dragged directly from the Library, without
  // a session link. Check its current permission again on the live sequence.
  const restricted = compiled.manifest.some(m=>m.status==='included' && (
    (m.kind==='audio' && restrictedAudio(sequence,m.assetId)) ||
    session?.draft.media.some(link=>link.assetId===m.assetId && link.range?.localOnly)
  ));
  const deliveryProblem=deliveryId?(!delivery||!shot.studio?'This handoff is outdated. Prepare the current shot again.':
    modality!=='video'||draftVideo?'Choose Final Video for this handoff.':submissionIssue(shot.studio,delivery,compiled,target,disabledIds)):'';
  const noDestination = finalVideo && autoInsertTakes && !outputTarget;
  const blocked =
    noDestination || missingAnimatic || !!guideRestriction || !!deliveryProblem||(modality==='image'&&!boardModel)||compiled.capability.modality!==modality||
    restricted || frameConflict || !onGenerate || !project || !params || compiled.status === 'blocked' || !!missing.length;
  const submitPlan = async () => {
    if (blocked || isDuplicateActive || justQueued || submitting.current || !params || !project || !onGenerate) return;
    submitting.current = true;
    setJustQueued(true);
    setNotice('');
    setPermittedRepeat(false);
    const requestId = 'shoot-' + createLocalId();
    const shotId = activeShotId ?? createLocalId();
    setLiveShot({ id: shotId, frame: startFrame, target, referenceBundleId });
    const { snapshot, job } = createTakeFromPlan({
      plan: { ...compiled, compiledPrompt: effectivePrompt },
      projectId,
      directionText,
      target: modality === 'image'||draftVideo ? 'Storyboard' : target,
      requestId,
      parentTakeId,
    });
    snapshot.shotId = shotId;
    snapshot.versionId = shot.version?.id;
    if(deliveryId)snapshot.guideDeliveryId=deliveryId;
    snapshot.autoPlace = finalVideo && autoInsertTakes;
    if(snapshot.autoPlace && newVideoTrack)snapshot.newTrack=true;
    const frozenPlan = bundlePlan(inputPlan, snapshot.requestRange, currentDirectorState);
    const pinned = new Set(referenceIds(frozenPlan));
    snapshot.bundle = {
      ...(session?{session:structuredClone({...session,shotId,versions:[]})}:{}),
      plan: frozenPlan,
      sharedAssetIds: assets.flatMap((a) => (a.globalAssetId && pinned.has(a.id) ? [a.globalAssetId] : [])),
      director: structuredClone(currentDirectorState),
      ratio,
      compiled: compiled.compiledPrompt,
      parameters: safeParams,
    };
    try {
      if (promptSyncTimerRef.current) clearTimeout(promptSyncTimerRef.current);
      if (directionText.trim()) {
        onUpsertPromptRegion?.(directionText.trim(), startFrame, endFrame);
        lastSubmittedShotRef.current = { startFrame, endFrame, directionText };
      }
      // Persist before invoking the paid callback. Never replace jobs added
      // during the wait and never retry a request from a polling effect.
      await project.update(
        (current) => ({
          ...current,
          snapshots: [snapshot, ...current.snapshots],
          jobs: [transitionTakeJob(job, 'submitting'), ...current.jobs],
        }),
        true,
      );
      const prepared = await prepareTakeMedia(snapshot, assets, params, async slotId => {
        const response = await fetch('/api/projects/' + encodeURIComponent(projectId) + '/take-media-reference', {
          method: 'POST', headers: {'Content-Type':'application/json'},
          body: JSON.stringify({snapshotId:snapshot.snapshotId,slotId}),
        });
        const result = await response.json().catch(()=>({}));
        if (!response.ok) throw Error(result.error || ui('Could not prepare the selected reference.'));
        return result.url;
      });
      await onGenerate(effectivePrompt, undefined, undefined, { ...prepared, __layerRequestId: requestId });
    } catch (e: any) {
      const errorMessage = String(e?.message || 'Submit failed').replace(/https?:\/\/\S+/g, '[URL]');
      await project.update((current) => failSubmission(current, requestId, errorMessage));
      if (mounted.current) setNotice(errorMessage);
    } finally {
      setTimeout(() => {
        submitting.current = false;
        if (mounted.current) setJustQueued(false);
      }, 750);
    }
  };
  const onTimeline = [...sequence.clips, ...(sequence.overlays ?? [])];
  const seqSnapshots = store.snapshots.filter(
    (s) => !s.hybrid&&(s.sequenceId === sequenceId || (s.shotId === shot.source?.shotId && !!s.shotId))&&
      (panelTab==='final'||panelTab==='start-end'?s.target!=='Storyboard':s.target==='Storyboard'&&!!s.bundle?.director.draftVideo===(panelTab==='motion')),
  );
  const versions = (store.versions ?? []).filter((v) => v.sequenceId === sequenceId);
  const source = shot.source;
  const numbers = useMemo(() => takeNumbers(store), [store]);
  const takeLabel = (snap: TakeSnapshot) =>
    snap.target === 'Storyboard' ? snap.bundle?.director.draftVideo?'Video Ref':'Board' : numbers.has(snap.snapshotId) ? 'T' + numbers.get(snap.snapshotId) : 'Take';
  function startFromStill(id:string,start:number){
    const caps=listShootingCapabilities('video').filter(c=>c.supportsFirstLast);
    const cap=caps.find(c=>c.logicalId===(modality==='video'?modelId:lastVideo.current))??caps[0];
    if(!cap){setNotice(ui('No video model supports a first frame.'));return;}
    go('start-end');
    setFrameComposer(true);
    selectVideo(cap.logicalId);
    setFirstFrame(id);
    setLastFrame(undefined);
    onSeek?.(start);
  }
  const addBoard = (snap: TakeSnapshot, id: string, usage: 'preview' | 'reference',only=false) => {
    const asset=assets.find(a=>a.id===id);
    if(!asset||!['video','image'].includes(asset.kind)){setNotice(ui('The take is not available in the Library.'));return;}
    const video=asset.kind==='video';
    const duration=Number(asset.metadata?.duration);
    if(video&&!(duration*plan.fps>=1)){setNotice(ui('Video duration is unavailable. Check the Library.'));return;}
    const start = Math.round((snap.anchorFrame * plan.fps) / snap.fps);
    const spanEnd=Math.max(start+1,Math.round(snap.requestRange[1]*plan.fps/snap.fps));
    const end=video?Math.min(spanEnd,start+Math.floor(duration*plan.fps)):spanEnd;
    const next: ShootingPlan = {
      ...plan,
      durationFrames: Math.max(plan.durationFrames, end),
      tracks: [
        ...plan.tracks,
        {
          id: createLocalId(),
          role: video?'Motion':'Storyboard',
          label: video?(usage==='preview'?'Video draft':'Video reference'):usage === 'preview' ? 'Board' : 'Reference',
          mute: false,
          solo: plan.tracks.some(t=>t.solo),
          locked: false,
          color: '#2dd4bf',
          regions: [
            { id: createLocalId(), kind: 'media', usage, ...(usage==='preview'?{previewOnly:true}:{}), inFrame: start, outFrame: end, sourceIn: 0, assetIds: [id],...(video?{sourceDuration:duration}:{}) },
          ],
        },
      ],
    };
    if(!validPlan(next,plan.fps,assets)){setNotice(ui('Check the source and track timing.'));return;}
    shot.savePlan(next);
    if(only){
      setExcludedIds([...new Set([...excludedIds,...plan.tracks.flatMap(t=>t.regions.flatMap(r=>r.kind==='media'&&r.usage==='reference'&&r.outFrame>start&&r.inFrame<spanEnd?r.assetIds:[]))])].filter(a=>a!==id));
      if(!boardModel||boardModel.category==='text-to-image'){
        const edit=images.find(m=>m.familyId&&m.familyId===boardModel?.familyId&&m.category==='image-to-image')??images.find(m=>m.category==='image-to-image');
        if(edit)selectImage(edit.logicalId);
      }
      setPromptOverride(null);
    }
    onSeek?.(start/plan.fps);
    setNotice(only?ui('Next image uses this reference. Prior tracks are preserved and excluded.'):ui('Added a') + ' '+usage+' ' + ui('track at the original shot.'));

  };


  const showComposer = (frameComposer && panelTab==='start-end') || panelTab === 'image' || panelTab === 'motion' || panelTab === 'final' ||
    ((panelTab==='start-end'||panelTab==='fit-gap') && !(onSubmitGapJob && onInsertGapJob && onDismissGapJob && onSeek));
  const runningCount = seqSnapshots.filter(s=>['pending','submitting'].includes(jobsById.get(s.snapshotId)?.status || '')).length;
  const span = Number(spanSec.toFixed(2));
  const takeName = modality === 'image' ? ui('Image Draft') : draftVideo ? ui('Video Draft') : activeShotId ? ui('New Take') : ui('Take');
  const promptSaved = !!directionText.trim() && prompts.includes(directionText.trim());
  const useTake = (snap:TakeSnapshot,newTrack=false) => {
    const placed = shot.place(snap,newTrack);
    setNotice(placed ? ui('Take placed.') : ui('Take kept. Check free space, media duration and track locks.'));
    if (!placed) requestAnimationFrame(() => scrollArea.current?.querySelector('[data-placement-notice]')?.scrollIntoView({block:'nearest'}));
  };
  // Offer only the newest completed alternate for this exact shot. After
  // switching, earlier takes remain available in the regular history.
  const latest = currentTrack && activeShotId && finalVideo && seqSnapshots.find(s =>
    s.shotId === activeShotId && s.sequenceId === sequenceId && !s.guideDeliveryId &&
    ['inserted','ready'].includes(jobsById.get(s.snapshotId)?.status ?? '') && jobsById.get(s.snapshotId)?.outputAssetIds.length);
  const matching = latest ? onTimeline.filter(c => c.takeStack?.shotId === activeShotId) : [];
  const quickTake = showComposer && latest && currentTrack && matching.length === 1 && !matching[0].locked && !matching[0].disabled &&
    !sequence.trackStates?.[currentTrack]?.locked && !usesTake(matching[0], latest.snapshotId) ? latest : undefined;
  // Derive links from the current edit. A stored receipt may refer to an
  // earlier comp, a deleted instance, or a track that has since moved.
  const takeRows = seqSnapshots.map(snap => {
    const job = jobsById.get(snap.snapshotId);
    const linked = onTimeline.filter(c => c.takeStack?.shotId === (snap.shotId ?? snap.snapshotId));
    const used = linked.find(c => usesTake(c, snap.snapshotId)) ??
      onTimeline.find(c=>!c.takeStack && c.assetId===job?.outputAssetIds[0]);
    const overlay = used && sequence.overlays?.find(c => c.id === used.id);
    const usedTrack = used && (overlay ? videoTrackKey(overlayTrackIndex(overlay)) : 'V1');
    return {snap,job,linked,used,usedTrack};
  });
  const recent = !quickTake && shot.reveal && (panelTab==='final'||panelTab==='start-end')
    ? takeRows.find(({snap,used})=>used && snap.sequenceId===sequenceId && !snap.guideDeliveryId &&
        (!activeShotId || snap.shotId===activeShotId || (panelTab==='start-end' && snap.framePair))) : undefined;
  const revealTitle = recent ? [ui('Show in Editing'),takeLabel(recent.snap),recent.usedTrack,
    timelineTimecode(recent.snap.anchorFrame/recent.snap.fps,recent.snap.fps)].join(' · ') : '';
  const historyButton = (showComposer || panelTab==='start-end') && seqSnapshots.length > 0 && <>
    {recent?.used && <button type="button" className="ed-use-latest" data-testid="shooting-reveal-latest"
      title={revealTitle} aria-label={revealTitle} onClick={()=>shot.reveal?.(recent.used!.id)}>
      <CheckCircle2 size={14} aria-hidden="true"/>{recent.usedTrack}
    </button>}
    {quickTake && <button type="button" className="ed-use-latest" data-testid="shooting-use-latest"
      title={ui('Use Take') + ' · ' + currentTrack} onClick={()=>useTake(quickTake)}>
      {ui('Use {0}', takeLabel(quickTake))}
    </button>}
    {showComposer && <button type="button" className="ed-history-link" aria-label={ui('Takes')} data-running={runningCount>0}
      title={runningCount ? ui('{0} running',runningCount) : ui('Takes')}
      onClick={()=>{
        const list=takesList.current;
        if(!list)return;
        list.focus({preventScroll:true});
        list.scrollIntoView({block:'start'});
      }}>
      {runningCount ? <Loader2 className="animate-spin" size={15}/> : <History size={15}/>}
      {runningCount || seqSnapshots.length}
    </button>}
  </>;
  return (
    <section
      ref={root} data-testid="shooting-director-panel"
      className="ed-director-panel text-xs"
    >
      <ShootingNavigation page={panelTab} go={go} gaps={v1GapsCount} historyButton={historyButton}/>
      <div ref={scrollArea} className="ed-director-body studio-scroll">
      <div hidden={panelTab!=='tracks'} className="space-y-3">{trackEditor}</div>
      {panelTab==='prompts'&&<PromptShelf prompts={prompts} current={directionText} save={savePrompt} use={text=>{
        setDirectionText(text);setPromptOverride(null);syncPromptToTrack(text);go(returnPage.current==='voice'?'image':returnPage.current);
      }}/>}
      {panelTab!=='prompts'&&panelTab!=='tracks'&&<>
      {deliveryId&&<div data-testid="guide-shooting" className="ed-context space-y-2">
        <strong className="text-teal-200">{ui('Approved guide')} · {startFrame}–{endFrame-1} · {target}</strong>
        <p>{ui('Results wait for picture review in Production. Your master audio stays in place.')}</p>
        {deliveryProblem&&<p className="text-amber-200" role="status">{ui(deliveryProblem)}</p>}
        <button className={btn} data-testid="back-production" onClick={()=>shot.onProduction?.(delivery?.clipId)}>{ui('Back to Production')}</button>
      </div>}
      {restricted&&<p role="alert" className="text-amber-300">{ui('Local voice guide. Return it to Preview before submitting.')}</p>}
      {session&&!deliveryId&&<div data-testid="session-shooting"  className="ed-context space-y-2">
        <details>
          <summary>{ui('Shot Bundle')} · {session.draft.prompts.length} {ui('prompts')}</summary>
        <p className="text-neutral-300">{shot.session?ui('Reference edits save with this Bundle. Generation freezes a separate take.'):ui('Saved with this take.')}</p>
        {session.draft.audio.map(a=><p key={a.id} className="truncate">{a.cue.department} · {a.cue.takes.length} {ui('takes ·')} {a.cue.guide?ui('Guide'):ui('Mix')}</p>)}
        {shot.session&&<div className="flex flex-wrap gap-1">
          <button className={btn} disabled={!directionText.trim()} onClick={()=>{if(shot.keepPrompt?.(directionText))setNotice(ui('Saved a new prompt in the Bundle.'))}}>{ui('Keep direction as prompt')}</button>
          <button className={btn} onClick={shot.close}>{ui('Back to Bundle')}</button>
        </div>}
        </details>
      </div>}
      {source && (
        <div
          ref={bundleHeader}
          data-testid="open-bundle"
          className="ed-context"
        >
          <details>
            <summary><strong>{takeLabel(source)}</strong> · {shot.version ? ui('Bundle v') + (versions.findIndex(v => v.id===shot.version?.id)+1) : ui('Working copy')}</summary>
            <div className="space-y-2">
          <p>
            {ui('Original')} {source.anchorFrame}–{source.requestRange[1]}{ui('f ·')} {source.fps} fps · {ratio} ·{' '}
            {source.bundle?.director.resolution}
          </p>
          <p className="text-neutral-300">
            {independent
              ? ui('New shot at frame') + ' ' + shot.version?.anchorFrame + '.'
              : ui('Generation stays at the original shot.')}{' '}
            {shot.version ? ui('Edits save to this version.') : ui('Editing references or direction creates a separate version.')}
          </p>
          <div className="flex flex-wrap gap-1">
            <button className={btn} onClick={() => shot.open(source.snapshotId, 'new')}>
              {ui('New Bundle')}
            </button>
            <button className={btn} onClick={() => shot.open(source.snapshotId)}>
              {ui('Restore Setup')}
            </button>
            <button className={btn} onClick={() => shot.open(source.snapshotId, 'independent')}>
              {ui('New shot at playhead')}
            </button>
            <button className={btn} onClick={shot.close}>
              {ui('Live tracks')}
            </button>
          </div>
          <details>
            <summary className="cursor-pointer">{ui('Original prompt & inputs')}</summary>
            <pre className="max-h-60 overflow-auto whitespace-pre-wrap break-all text-[12px]">
              {JSON.stringify(
                {
                  direction: source.directionText,
                  compiled: source.bundle?.compiled,
                  sent: source.compiledPrompt,
                  refs: source.manifest,
                  settings: source.bundle?.parameters,
                },
                null,
                2,
              )}
            </pre>
          </details>
            </div>
          </details>
        </div>
      )}
      {versions.length>0 && <details className="ed-versions">
        <summary>{ui('Bundle versions')} · {versions.length}</summary>
        <select
          className={inp}
          aria-label={ui('Bundle versions')}
          value={shot.version?.id ?? ''}
          onChange={(e) => {
            const v = versions.find((v) => v.id === e.target.value);
            if (v) shot.open(v.parentTakeId, 'restore', v.id);
          }}
        >
          <option value="" disabled>
            {ui('Open a Bundle version…')}
          </option>
          {versions.map((v, i) => (
            <option key={v.id} value={v.id}>
              v{i + 1} · {v.plan.directorState?.directionText || v.parentTakeId}
            </option>
          ))}
        </select>
      </details>}
      {missing.map((id) => (
        <label key={id} className="block text-amber-200">
          {ui('Missing reference ·')} {id}
          <select
            aria-label={ui('Relink') + ' ' + id}
            className={inp}
            value=""
            onChange={(e) => {
              const asset = assets.find((a) => a.id === e.target.value);
              if (!asset) return;
              const next = relinkInput(plan, id, asset);
              if (!validPlan(next, next.fps, assets, true)) {
                setNotice(ui('Choose compatible media with sufficient duration.'));
                return;
              }
              if (firstFrameAssetId === id) setFirstFrame(asset.id);
              if (lastFrameAssetId === id) setLastFrame(asset.id);
              setNotice('');
              setExcludedIds(next.directorState?.excludedIds ?? []);
              shot.savePlan(next);
            }}
          >
            <option value="">{ui('Relink…')}</option>
            {assets
              .filter(
                (a) =>
                  a.kind === (source?.manifest.find((m) => m.assetId === id)?.kind ?? a.kind) && a.kind !== 'archive',
              )
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
          </select>
        </label>
      ))}
      {notice && (
        <p role="status" data-placement-notice className="text-amber-200">
          {ui(notice)}
        </p>
      )}
      {!showComposer && panelTab!=='voice'&&<details><summary className="cursor-pointer py-1 text-neutral-300">{ui('Scene rules & sound')}</summary>
        <SceneRulesCard rules={sceneRules} onChange={setSceneRules} trackChips={activeTrackChips}/>
      </details>}

      {panelTab==='voice'?<ShootingVoice key={projectId+':'+sequenceId} projectId={projectId} sequenceId={sequenceId} plan={plan} frame={frame}
        assets={assets} logs={logs} save={shot.savePlan} seek={onSeek} generate={onGenerate}
        video={(id,start,seconds)=>{
          startFromStill(id,start/plan.fps);
          setSpanSec(Math.min(45,seconds));setFineSpan(!Number.isInteger(seconds));
        }}/> : !showComposer && (panelTab === 'fit-gap' || panelTab === 'start-end') && onSubmitGapJob && onInsertGapJob && onDismissGapJob && onSeek ? (
        <TimelineGeneratePanel
          liveScales={liveScales}
          embeddedInShooting
          referenceImages={referenceImages}
          referenceShot={referenceShot}
          shootingMode={timelineMode}
          onShootingModeChange={selectTimelineMode}
          sequenceId={sequenceId}
          initialTrack={target === 'Storyboard' ? 'V1' : target}
          projectId={projectId}
          assets={assets}
          sequence={sequence}
          playhead={frame / plan.fps}
          selectedGap={selectedGap}
          onClearGap={onClearGap} onContinuity={onContinuity}
          jobs={aiGenJobs}
          canGenerate={Boolean(onGenerate)}
          onSubmitJob={onSubmitGapJob}
          onInsertJob={onInsertGapJob}
          onDismissJob={onDismissGapJob}
          onSeek={onSeek}
          onClose={() => go('final')}
          sceneRules={sceneRules}
          onChangeSceneRules={setSceneRules}
          externalDurationSec={spanSec}
          onDurationSecChange={(sec) => {
            const clamped = Math.max(0.5, Math.min(45, sec));
            if (Math.abs(clamped - spanSec) > 1e-4) setSpanSec(clamped);
          }}
        />
      ) : (
      <>
      {/* B2/B4: Live Compiled Generation Plan */}
      <div className="ed-composer">
        {frameMode && <div className="grid grid-cols-2 gap-2">
            {[true, false].map((first) => (
              <label key={String(first)} className="block">
                {first ? ui('First frame') : ui('Last frame')}
                <select
                  className={inp}
                  value={(first ? firstFrameAssetId : lastFrameAssetId) ?? ''}
                  onChange={(e) => (first ? setFirstFrame : setLastFrame)(e.target.value || undefined)}
                >
                  <option value="">{ui('None')}</option>
                  {assets
                    .filter((a) => a.kind === 'image')
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                </select>
              </label>
            ))}
        </div>}
        <div className="ed-model-line">
          {modality==='image'
            ? <button type="button" className="ed-model-name" title={ui('Image model')}
                onClick={()=>setSettingsOpen(v=>!v)} aria-expanded={settingsOpen}>
                <span>{boardModel?.name || ui('Image model')}</span><ChevronDown size={13}/>
              </button>
            : <select aria-label={ui('Shooting model')} title={activeCap && shootingVideoLabel(activeCap)} className={inp} value={modelId} onChange={e=>selectVideo(e.target.value)}>
                {tasks.map(t=>{
                  const group=choices.filter(c=>c.task===t);
                  return group.length>0&&<optgroup key={t} label={taskName(t)}>{group.map(row=>{
                    const c=row.plan.capability;
                    return <option key={c.logicalId} value={c.logicalId} disabled={row.disabled}
                      title={taskHint(c)}>{videoOption(c,row.blocked)}</option>;
                  })}</optgroup>;
                })}
              </select>}
          <button type="button" className="ed-shot-settings" aria-label={ui('Shot settings')}
            onClick={()=>setSettingsOpen(v=>!v)} aria-expanded={settingsOpen} title={ui('Shot settings')}>
            <SlidersHorizontal size={14}/>
            <span>{modality==='video' && span+ui('s')+' · '}{ui(resolution)}</span>
          </button>
        </div>
        {currentChoice&&<>
          <p className="ed-model-hint">{taskHint(compiled.capability)}</p>
          {!deliveryId&&<ShootingComparison choices={choices} current={currentChoice} reviews={reviews} select={selectVideo}/>}
        </>}
        {(videoBlocked || omitted.length > 0) && (
          <div role="alert" className="mb-2 rounded border border-amber-500/40 bg-amber-500/10 p-2 text-xs text-amber-100">
            <strong>{videoBlocked ? ui('Cannot send this shot with {0}', compiled.capability.name)
              : ui('These tracks will not be sent to {0}', compiled.capability.name)}</strong>
            {omitted.map((m,i) => <div key={i} className="break-words">
              {[...new Set([...m.trackLabels,m.assetName])].join(' · ')} — {m.kind==='video' ? ui('Video references unsupported')
                : m.kind==='audio' ? ui('Audio references unsupported') : ui('Image references unsupported')}
            </div>)}
            {currentChoice?.disabled&&<div>{ui('Model disabled. Enable it in Settings → Model Manager.')}</div>}
            {videoBlocked&&compiled.issues.filter(i=>i.severity==='blocker'&&i.code!=='UNSUPPORTED_REFERENCE')
              .map((issue,i)=><div key={i}>{issueText(issue)}</div>)}
            {alternative && <button type="button" className={btn} onClick={()=>selectVideo(alternative.logicalId)}>
              {ui('Switch to {0}',alternative.name)}
            </button>}
          </div>
        )}
        <div className="ed-shot-fields" hidden={!settingsOpen && !!(modality!=='image'||boardModel)}>
          {modality==='image' && <BoardModelPicker models={images} model={boardModel} choose={selectImage}
            settings={boardSettings} update={setBoardSettings} count={compiled.manifest.filter(m=>m.kind==='image'&&m.status==='included').length}/>}
        <div className="grid grid-cols-2 gap-1.5">
          <label className="text-[12px] text-neutral-400">
            <span className="flex items-center justify-between gap-1">
              <span>{ui('Duration (s)')}</span>
              <button
                type="button"
                aria-pressed={fineSpan}
                title={ui('Synced with the purple Shoot bracket on the timeline (drag its right edge or edit here). Default snaps to 1s; toggle 0.1s for fine precision.')}
                onClick={() => {
                  setFineSpan((v) => {
                    const next = !v;
                    if (!next) setSpanSec((s) => Math.max(1, Math.round(s)));
                    return next;
                  });
                }}
                className={`rounded border px-1 text-[9px] font-semibold ${fineSpan ? 'border-amber-400/60 bg-amber-500/20 text-amber-200' : 'border-neutral-700 bg-neutral-900 text-neutral-400 hover:text-neutral-200'}`}
              >
                {fineSpan ? ui('0.1s') : ui('1s')}
              </button>
            </span>
            <input
              type="number"
              min={fineSpan ? 0.5 : 1}
              max={45}
              step={fineSpan ? 0.1 : 1}
              className={inp}
              value={spanSec}
              onKeyDown={(e) => {
                if (e.altKey && !fineSpan) setFineSpan(true);
              }}
              onChange={(e) => {
                const raw = Number(e.target.value);
                if (!Number.isFinite(raw)) return;
                const val = fineSpan ? Math.max(0.5, Math.min(45, +raw.toFixed(2))) : Math.max(1, Math.min(45, Math.round(raw)));
                setSpanSec(val);
              }}
            />
          </label>
          <label className="text-[12px] text-neutral-400">
            {ui('Resolution')}
            <select aria-label={ui('Generation resolution')} className={inp} value={resolution} onChange={(e) => {setResolution(e.target.value);if(modality==='video')rememberVideoResolution(e.target.value);}}>
              {resolutionChoices.map((resOpt) => (
                <option key={resOpt} value={resOpt}>{ui(resOpt)}</option>
              ))}
            </select>
          </label>
        </div>

        {onFitTracksToSpan && plan.tracks.length > 0 && (
          <div className="flex items-center justify-between gap-2 text-[12px] text-neutral-400">
            <span>
              {ui('Output:')} <strong className="font-mono text-violet-200">{outputLabel}</strong> · {ui(resolution)}
            </span>
            <button
              type="button"
              onClick={() => onFitTracksToSpan(startFrame, endFrame)}
              title={ui('Extend unlocked reference/lens tracks active at the playhead to cover the exact Shoot Span')}
              className="rounded border border-teal-500/40 bg-teal-500/15 px-2 py-0.5 text-[12px] font-medium text-teal-200 hover:bg-teal-500/25"
            >
              {ui('Align refs to')} {spanSec}{ui('s span')}
            </button>
          </div>
        )}
        {finalVideo && (
          <div className="flex items-center justify-between gap-2 text-[12px] text-neutral-400">
            <span>{ui('Auto-insert takes')}</span>
            <ToggleSwitch label={ui('Auto-insert takes')} checked={autoInsertTakes} onChange={setAutoInsertTakes} />
          </div>
        )}
        </div>
        <div className="ed-prompt" hidden={compiled.capability.mediaOnly}>
          <div className="ed-prompt-label">
            <span title={activePromptRegion
              ? ui('Prompt Track · {0}–{1}', timelineTimecode(activePromptRegion.inFrame / plan.fps, plan.fps), timelineTimecode(activePromptRegion.outFrame / plan.fps, plan.fps))
              : ui('New Prompt · {0}–{1}', timelineTimecode(startFrame / plan.fps, plan.fps), timelineTimecode(endFrame / plan.fps, plan.fps))}>
              {ui('Prompt')}
            </span>
            {promptOverride !== null && <button type="button" className="ed-custom"
              title={ui('Prompt: Enhanced / Custom')}
              onClick={()=>{
                setShowPrompt(true);
                if (promptTools.current) promptTools.current.open=true;
                requestAnimationFrame(()=>root.current?.querySelector<HTMLTextAreaElement>('[data-testid="shooting-compiled-prompt"]')?.focus());
              }}>{ui('Custom')}</button>}
            <div className="flex items-center gap-1">
              <button type="button" title={promptSaved?ui('Prompt saved'):ui('Save prompt')}
                aria-label={promptSaved?ui('Prompt saved'):ui('Save prompt')} disabled={!savePrompt||!directionText.trim()||promptSaved}
                onClick={()=>savePrompt?.(directionText.trim())}>{promptSaved?<BookmarkCheck size={15}/>:<Bookmark size={15}/>}</button>
              {directionText.trim() && (
                <button
                  type="button"
                  onClick={() => {
                    if (promptSyncTimerRef.current) {
                      clearTimeout(promptSyncTimerRef.current);
                      promptSyncTimerRef.current = null;
                    }
                    setDirectionText('');
                    setPromptOverride(null);
                    setEnhanceNotice(null);
                    onUpsertPromptRegion?.('', startFrame, endFrame);
                  }}
                  title={ui('Clear')} aria-label={ui('Clear')}>
                  <Eraser size={15}/>
                </button>
              )}
            </div>
          </div>
          <textarea
            rows={3}
            aria-label={ui('Director note for take')}
            className={inp}
            placeholder={ui('Describe this shot…')}
            value={directionText}
            onChange={(e) => {
              const val = e.target.value;
              setDirectionText(val);
              setPromptOverride(null);
              setEnhanceNotice(null);
              setPromptResetNotice(null);
              syncPromptToTrack(val);
            }}
          />
          {activeTrackChips.length > 0 && (
            <div className="flex flex-wrap items-center gap-1 pt-0.5" data-testid="shooting-track-mention-chips">
              {activeTrackChips.map((tc) => (
                <button
                  key={tc.label}
                  type="button"
                  onClick={() => insertTrackMentionIntoPrompt(tc.label)}
                  title={ui('Click to insert @{0} — auto-resolves to {1} ({2})', tc.label, tc.tag, tc.label)}
                  className="inline-flex items-center gap-1 rounded border border-teal-500/40 bg-teal-500/15 px-1.5 py-0.5 font-mono text-[12px] text-teal-200 hover:bg-teal-500/30"
                >
                  <span>@{tc.label}</span>
                </button>
              ))}
            </div>
          )}
          {promptResetNotice && (
            <div className="flex items-center justify-between gap-2 rounded border border-teal-500/35 bg-teal-500/10 px-2 py-1 text-[12px] text-teal-200">
              <span>{ui('Cleared previous take prompt (')}{promptResetNotice.fromRange}{ui(') for new shot.')}</span>
              <button
                type="button"
                onClick={() => {
                  setDirectionText(promptResetNotice.previousText);
                  setPromptResetNotice(null);
                }}
                className="shrink-0 rounded border border-teal-400/40 px-1.5 py-0.5 text-[12px] font-medium text-teal-100 hover:bg-teal-500/20"
              >
                {ui('Restore')}
              </button>
            </div>
          )}
        </div>
        {!!excludedIds.length && <button type="button" className={btn} onClick={()=>setExcludedIds([])}>{ui('Include all refs')}</button>}
        {!frameConflict && submission?.error && <p role="alert" className="text-amber-200">{ui(submission.error)}</p>}
        {frameConflict && (
          <p role="alert" className="text-amber-200">
            {ui(!firstFrameAssetId ? 'Select a first frame.' : 'Choose a model that supports first / last frame, or remove those frames.')}
          </p>
        )}
        {/* Issues & Mid-Range Change Warnings */}
        {compiled.issues.length > 0 && (
          <ul className="space-y-1 text-[12px]">
            {compiled.issues.filter(i=>!videoBlocked||i.severity!=='blocker').map((issue, idx) => (
              <li
                key={idx}
                className={`rounded border px-2 py-1 ${issue.severity === 'blocker' ? 'border-rose-500/40 bg-rose-500/10 text-rose-200' : 'border-amber-500/40 bg-amber-500/10 text-amber-200'}`}
              >
                {issueText(issue)}
              </li>
            ))}
          </ul>
        )}
        <details hidden={compiled.capability.mediaOnly} ref={promptTools} className="ed-tools" open={promptOverride!==null || !!enhanceNotice}>
          <summary>{promptOverride!==null?ui('Prompt: Enhanced / Custom'):ui('Enhance & edit prompt')}</summary>
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-1">
            <select
              aria-label={ui('Prompt enhancer engine')}
              className="min-h-7 min-w-0 flex-1 rounded-md border border-neutral-700 bg-neutral-900 px-1.5 py-0.5 text-[12px] text-neutral-200"
              value={enhanceEngine}
              onChange={(e) => setEnhanceEngine(e.target.value as 'kie-deepseek' | 'kie-gemini' | 'local')}
            >
              <option value="kie-deepseek">Kie · DeepSeek</option>
              <option value="kie-gemini">Kie · Gemini Flash</option>
              <option value="local">{ui('Local (Ollama / Gemma)')}</option>
            </select>
            <select
              aria-label={ui('Prompt enhancer style')}
              className="min-h-7 rounded-md border border-neutral-700 bg-neutral-900 px-1.5 py-0.5 text-[12px] text-neutral-200"
              value={enhanceStyle}
              onChange={(e) => setEnhanceStyle(e.target.value as 'tight' | 'cinematic' | 'vivid')}
              title={ui('Tight = 1–2 short sentences · Cinematic = 2–4 sentences · Vivid = rich detail')}
            >
              <option value="tight">{ui('Tight')}</option>
              <option value="cinematic">{ui('Cinematic')}</option>
              <option value="vivid">{ui('Vivid')}</option>
            </select>
            <button
              type="button"
              data-testid="shooting-enhance-btn"
              disabled={enhancing}
              onClick={() => void enhanceCompiledPrompt()}
              className="inline-flex min-h-7 items-center gap-1 rounded-md border border-violet-400/50 bg-violet-500/20 px-2 py-0.5 text-[12px] font-medium text-violet-100 hover:bg-violet-500/35 disabled:opacity-40"
            >
              <Sparkles className="h-3 w-3" />
              {enhancing ? ui('Enhancing…') : ui('Enhance')}
            </button>
          </div>
          <div className="flex items-center justify-between gap-2 px-0.5 text-[12px]">
            <span className={promptOverride !== null ? 'font-medium text-violet-300' : 'font-medium text-teal-300'}>
              {promptOverride !== null ? ui('Prompt: Enhanced / Custom') : ui('Prompt: Direct + Technical (No LLM)')}
            </span>
            {promptOverride !== null && (
              <button
                type="button"
                onClick={() => {
                  setPromptOverride(null);
                  setEnhanceNotice(null);
                }}
                className="rounded border border-neutral-700 px-1.5 py-0.5 text-[12px] text-neutral-300 hover:text-white"
              >
                {ui('Use Direct + Technical')}
              </button>
            )}
          </div>
          {enhanceNotice && (
            <div
              role="status"
              className={`rounded border px-2 py-1 text-[12px] ${
                enhanceNotice.kind === 'ok'
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                  : enhanceNotice.kind === 'blocked'
                    ? 'border-amber-500/50 bg-amber-500/15 text-amber-200'
                    : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
              }`}
            >
              <div>{enhanceNotice.text}</div>
              {enhanceNotice.kind === 'blocked' && enhanceEngine !== 'local' && (
                <button
                  type="button"
                  onClick={() => {
                    setEnhanceEngine('local');
                    void enhanceCompiledPrompt('local');
                  }}
                  className="mt-1 rounded border border-amber-400/50 bg-amber-500/20 px-1.5 py-0.5 text-[12px] font-semibold text-amber-100 hover:bg-amber-500/30"
                >
                  {ui('Retry with Local (Gemma / Ollama)')}
                </button>
              )}
            </div>
          )}
          <div className="flex items-center gap-1">
            <button type="button" className={`${btn} flex-1`} onClick={() => setShowPrompt((v) => !v)}>
              {showPrompt ? ui('Hide prompt') : promptOverride !== null ? ui('Edit custom prompt') : ui('Preview / Edit prompt')}
            </button>
            {promptOverride !== null && (
              <button
                type="button"
                title={ui('Reset prompt override to compiled timeline prompt')}
                onClick={() => {
                  setPromptOverride(null);
                  setEnhanceNotice(null);
                }}
                className="inline-flex min-h-7 items-center gap-1 rounded-md border border-neutral-700 bg-neutral-900 px-2 text-[12px] text-neutral-300 hover:text-white"
              >
                <RotateCcw className="h-3 w-3" /> {ui('Reset')}
              </button>
            )}
          </div>
          {showPrompt && (
            <textarea
              rows={4}
              data-testid="shooting-compiled-prompt"
              aria-label={ui('Compiled prompt for this take')}
              className="w-full rounded border border-neutral-800 bg-neutral-950 p-2 font-mono text-[12px] text-neutral-200 focus:border-teal-400 focus:outline-none"
              value={promptOverride ?? effectivePrompt}
              onChange={(e) => {
                overrideContextRef.current = compiledContextKey;
                setPromptOverride(e.target.value);
              }}
            />
          )}
        </div>
        </details>
        <details><summary className="cursor-pointer py-1 text-neutral-300">{ui('Camera, lens & track notes')}</summary>
      {/* Visual Cinema Camera & Lens Presets Bar */}
      <div className="space-y-1.5 rounded-lg border border-teal-500/35 bg-teal-500/10 p-2">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wider text-teal-200">
            <Camera className="h-3.5 w-3.5 text-teal-300" />
            {ui('Cinema Camera & Lens')}
          </span>
          <button
            type="button"
            data-testid="open-cinema-presets-btn"
            onClick={() => setShowCinemaModal(true)}
            className="min-h-7 rounded-md border border-teal-400/60 bg-teal-500/20 px-2 py-0.5 text-[12px] font-semibold text-teal-100 hover:bg-teal-500/35"
          >
            {ui('Choose Lens / Look')}
          </button>
        </div>
        {cinemaBadges.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1">
            {cinemaBadges.map((b) => (
              <span
                key={b.key}
                className="rounded-md border border-teal-500/40 bg-neutral-950/80 px-1.5 py-0.5 font-mono text-[12px] font-medium text-teal-200"
              >
                {ui(b.label)}
              </span>
            ))}
            {Object.keys(cinemaOverride).length > 0 && (
              <button
                type="button"
                onClick={() => setCinemaOverride({})}
                className="ml-auto text-[12px] text-neutral-400 hover:text-white"
              >
                {ui('Reset')}
              </button>
            )}
          </div>
        ) : (
          <p className="text-[12px] text-neutral-400">
            {ui('No lens or camera set. Select Choose Lens / Look to see the illustrated options.')}
          </p>
        )}
      </div>

      {/* Quick Region Authoring (Text / Technical Settings / Continuity State) */}
      <div className="space-y-1.5 rounded-lg border border-neutral-800 bg-neutral-950/70 p-2">
        <div className="flex items-center justify-between">
          <span className="text-[12px] font-semibold uppercase tracking-wider text-neutral-400">{ui('Add Note / Setting / State')}</span>
          {authorMode !== 'none' && (
            <button type="button" className="text-[12px] text-neutral-400 hover:text-white" onClick={() => setAuthorMode('none')}>
              {ui('Close')}
            </button>
          )}
        </div>
        <div className="grid grid-cols-3 gap-1">
          {(['text', 'settings', 'state'] as const).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={authorMode === m}
              onClick={() => setAuthorMode((cur) => (cur === m ? 'none' : m))}
              className={`rounded border px-1.5 py-1 text-[12px] capitalize ${authorMode === m ? 'border-teal-400 bg-teal-500/20 text-teal-100' : 'border-neutral-700 bg-neutral-900 text-neutral-300 hover:text-white'}`}
            >
              + {ui(m)}
            </button>
          ))}
        </div>
        {authorMode === 'text' && (
          <div className="space-y-1.5 pt-1">
            <textarea
              rows={2}
              className={inp}
              placeholder={ui('Direction, story beat, or dialogue…')}
              value={textDraft}
              onChange={(e) => setTextDraft(e.target.value)}
            />
            <button
              type="button"
              className={`${btn} w-full border-teal-500/50 bg-teal-500/15 text-teal-100`}
              disabled={!textDraft.trim()}
              onClick={() => {
                onAddRegion(selectedTrack?.role || 'Direction', {
                  id: createLocalId(),
                  inFrame: startFrame,
                  outFrame: endFrame,
                  kind: 'text',
                  text: textDraft.trim(),
                });
                setTextDraft('');
                setAuthorMode('none');
              }}
            >
              {ui('Add text region (')}{spanSec}{ui('s)')}
            </button>
          </div>
        )}
        {authorMode === 'settings' && (
          <div className="space-y-1.5 pt-1">
            <div className="grid grid-cols-2 gap-1">
              <input className={inp} value={settingKey} onChange={(e) => setSettingKey(e.target.value)} placeholder={ui('Field (e.g. lensMm)')} />
              <input className={inp} value={settingVal} onChange={(e) => setSettingVal(e.target.value)} placeholder={ui('Value (e.g. 85)')} />
            </div>
            <button
              type="button"
              className={`${btn} w-full border-teal-500/50 bg-teal-500/15 text-teal-100`}
              disabled={!settingKey.trim() || !settingVal.trim()}
              onClick={() => {
                const num = Number(settingVal);
                onAddRegion(selectedTrack?.role || 'Camera', {
                  id: createLocalId(),
                  inFrame: startFrame,
                  outFrame: endFrame,
                  kind: 'settings',
                  values: { [settingKey.trim()]: Number.isFinite(num) && settingVal.trim() !== '' ? num : settingVal.trim() },
                });
                setAuthorMode('none');
              }}
            >
              {ui('Add setting (')}{settingKey}={settingVal})
            </button>
          </div>
        )}
        {authorMode === 'state' && (
          <div className="space-y-1.5 pt-1">
            <div className="grid grid-cols-2 gap-1">
              <input className={inp} value={stateField} onChange={(e) => setStateField(e.target.value)} placeholder={ui('State field (e.g. glass)')} />
              <input className={inp} value={stateVal} onChange={(e) => setStateVal(e.target.value)} placeholder={ui('Value (empty = clear)')} />
            </div>
            <button
              type="button"
              className={`${btn} w-full border-teal-500/50 bg-teal-500/15 text-teal-100`}
              disabled={!stateField.trim()}
              onClick={() => {
                onAddRegion(selectedTrack?.role || 'State', {
                  id: createLocalId(),
                  inFrame: startFrame,
                  outFrame: endFrame,
                  kind: 'state',
                  field: stateField.trim(),
                  value: stateVal.trim() ? stateVal.trim() : null,
                });
                setAuthorMode('none');
              }}
            >
              {stateVal.trim() ? ui('Set state {0}={1}', stateField, stateVal) : ui('Clear state {0}', stateField)}
            </button>
          </div>
        )}
      </div>

        </details>
      <details><summary className="cursor-pointer py-1 text-neutral-300">{ui('Scene rules & sound')}</summary>
        <SceneRulesCard rules={sceneRules} onChange={setSceneRules} trackChips={activeTrackChips}/>
      </details>
        <div className="ed-inspect">
          <button
            type="button"
            data-testid="shooting-inspect-payload"
            onClick={() => setShowPayloadJson((v) => !v)}
            className="flex w-full items-center justify-between text-[12px] font-medium text-neutral-300 hover:text-white"
          >
            <span>{ui('Inspect request with media placeholders')}</span>
            <span className="font-mono text-[9px] text-teal-300">{showPayloadJson ? ui('Hide') : ui('Show')}</span>
          </button>
          {showPayloadJson && (
            <pre
              data-testid="shooting-payload-json"
              className="studio-scroll max-h-48 overflow-auto rounded border border-neutral-800 bg-black/70 p-2 font-mono text-[12px] leading-relaxed text-emerald-200 whitespace-pre-wrap break-all"
            >
              {JSON.stringify(
                (() => {
                  if(!params)return {blocked:true,issues:compiled.issues.map(issueText)};
                  if(submission?.wire)return submission.wire;
                  const rawParams = safeParams;
                  const cleanInput: Record<string, unknown> = { prompt: effectivePrompt };
                  for (const [k, v] of Object.entries(rawParams)) {
                    if (!k.startsWith('__') && v !== undefined && v !== '') cleanInput[k] = v;
                  }
                  const regModel = (() => {
                    try {
                      return resolveShootingRegistryModel(compiled.capability, compiled.payload);
                    } catch {
                      return null;
                    }
                  })();
                  const wireModelId =
                    regModel?.mappings?.find((m) => m.provider === 'kie')?.modelId ||
                    regModel?.id ||
                    compiled.capability.registryModelId;
                  return {
                    endpoint: rawParams.__provider==='higgsfield'?'Higgsfield':'POST /api/v1/jobs/createTask',
                    model: wireModelId,
                    input: cleanInput,
                  };
                })(),
                null,
                2,
              )}
            </pre>
          )}
        </div>
        {!source && activeShotId && (
          <div className="flex items-center justify-between gap-2 text-teal-200">
            <span>{ui('Same shot · new take')}</span>
            <button className={btn} onClick={() => setLiveShot({ frame:startFrame, target, referenceBundleId })}>
              {ui('New shot')}
            </button>
          </div>
        )}
      </div>
      {/* B3: Takes History, Retake & Use Take */}
      {seqSnapshots.length > 0 && (
        <div ref={takesList} tabIndex={-1} className="ed-takes">
          <div className="flex items-center justify-between text-[12px] font-semibold uppercase tracking-wider text-neutral-400">
            <span>{panelTab==='final'||panelTab==='start-end'?ui('Takes'):ui('Drafts')} ({seqSnapshots.length})</span>
            {runningCount > 0 && (
              <span className="inline-flex items-center gap-1 text-[12px] font-medium text-violet-300">
                <Loader2 className="h-3 w-3 animate-spin" />
                {runningCount} {ui('running')}
              </span>
            )}
          </div>
          <ul className="space-y-1">
            {takeRows.map(({snap,job,linked,used,usedTrack}) => {
              const status = used ? 'inserted' : job?.status==='inserted' ? 'ready' : job?.status??'unknown';
              const inStack = !used && status==='ready' && !!linked.length && !!job?.outputAssetIds.length;
              const output = assets.find(a=>a.id===job?.outputAssetIds[0]);
              const waiting = status==='ready' && (!output || (output.kind==='video' && !output.metadata.duration));
              const candidates=snap.target==='Storyboard'&&!snap.bundle?.director.draftVideo
                ? assets.filter(a=>a.kind==='image'&&a.generationLogId===snap.requestId) : [];
              const readyAssetId = candidates.find(a=>a.id===selectedOutputs[snap.snapshotId])?.id??job?.outputAssetIds[0];
              const isRunning = status === 'submitting' || status === 'pending';
              const elapsedSec = isRunning
                ? Math.max(0, Math.floor((nowTick - Date.parse(snap.createdAt)) / 1000))
                : 0;
              return (
                <li
                  key={snap.snapshotId} data-running={isRunning}
                  className={`space-y-1 rounded border p-1.5 text-[12px] ${isRunning ? 'border-violet-500/40 bg-violet-500/10' : status === 'inserted' ? 'border-emerald-500/30 bg-neutral-900/80' : 'border-neutral-800 bg-neutral-900/80'}`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="shrink-0 font-mono text-teal-300">{takeLabel(snap)}</span>
                    <span className="min-w-0 flex-1 truncate font-medium text-neutral-200">
                      {snap.directionText || snap.modelId}
                    </span>
                    {isRunning ? (
                      <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[12px] text-violet-300">
                        <Loader2 className="h-3 w-3 animate-spin" />
                        {status === 'submitting' ? ui('Sending…') : ui('Generating · {0}s', elapsedSec)}
                      </span>
                    ) : usedTrack ? (
                      <button type="button" className="inline-flex shrink-0 items-center gap-1 text-[12px] text-emerald-300 hover:underline"
                        title={ui('Show in Editing')} data-testid="show-take-in-editing" onClick={()=>shot.reveal?.(used!.id)}>
                        <CheckCircle2 className="h-3 w-3" /> {ui('In Timeline') + ' · ' + usedTrack}
                      </button>
                    ) : (
                      <span
                        className={`shrink-0 font-mono text-[12px] uppercase ${status === 'failed' ? 'text-rose-300' : 'text-teal-300'}`}
                      >
                        {waiting ? ui('Importing…') : job?.held && snap.autoPlace ? ui('Not placed') : inStack ? ui('In stack') : ui(status)}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="text-neutral-400">
                      {timelineTimecode(snap.anchorFrame / snap.fps, snap.fps)}{snap.bundle?.director.resolution && ' · '+snap.bundle.director.resolution}
                      {typeof snap.estimatedCredits==='number'&&' · '+ui('Estimate · {0} credits',snap.estimatedCredits)}
                      {typeof job?.actualCredits==='number'&&' · '+ui('Billed · {0} credits',job.actualCredits)}
                      {source?.snapshotId === snap.snapshotId ? ' ' + ui('· Open') : ''}
                    </span>
                    {snap.bundle ? (
                      <>
                        <button type="button" className={btn} onClick={() => shot.open(snap.snapshotId)}>
                          {ui('Retake')}
                        </button>
                        <button className={btn} onClick={() => shot.open(snap.snapshotId, 'new')}>
                          {ui('New Bundle')}
                        </button>
                      </>
                    ) : (
                      <details>
                        <summary>{snap.framePair ? ui('Start + End') : ui('Legacy · incomplete setup')}</summary>
                        <p>{snap.compiledPrompt}</p>
                        {snap.manifest.map((m) => (
                          <p key={m.assetId + m.tag}>
                            {m.assetName} · {ui(m.status)}
                          </p>
                        ))}
                      </details>
                    )}
                    {(status === 'unknown' || waiting) && (
                      <button className={btn} onClick={() => void project?.refresh()}>
                        {ui('Check status')}
                      </button>
                    )}
                    {job?.errorMessage && <p className="w-full text-amber-200">{job.errorMessage}</p>}
                    {candidates.length>0&&<div className="flex w-full gap-1 overflow-x-auto">
                      {candidates.map((a,i)=><button key={a.id} type="button" aria-label={ui('Select draft image') + ' '+(i+1)} aria-pressed={readyAssetId===a.id}
                        onClick={()=>selectOutput(old=>({...old,[snap.snapshotId]:a.id}))}
                        className="shrink-0 rounded border-2 border-neutral-700 aria-pressed:border-teal-300">
                        <img alt="" className="h-14 w-20 object-contain" loading="lazy" src={a.url}/>
                      </button>)}
                    </div>}
                    {status === 'ready' && !waiting &&
                      readyAssetId &&
                      (snap.target === 'Storyboard' ? (
                        <>
                          {!snap.bundle?.director.draftVideo&&<button className={btn+' text-teal-200'} onClick={()=>addBoard(snap,readyAssetId,'reference',true)}>{ui('Use as next Ref')}</button>}
                          <button className={btn} onClick={() => addBoard(snap, readyAssetId, 'preview')}>
                            {snap.bundle?.director.draftVideo?ui('Use as video guide'):ui('Use as Board')}
                          </button>
                          <button className={btn} onClick={() => addBoard(snap, readyAssetId, 'reference')}>
                            {ui('Use as Reference')}
                          </button>
                          {!snap.bundle?.director.draftVideo&&<button className={btn} onClick={()=>{
                            startFromStill(readyAssetId,snap.anchorFrame/snap.fps);
                          }}>{ui('Use as First Frame')}</button>}
                        </>
                      ) : snap.guideDeliveryId ? (
                        <button className={btn} onClick={()=>shot.onProduction?.(sequence.animatic?.deliveries.find(d=>d.id===snap.guideDeliveryId)?.clipId)}>
                          {ui('Review in Production')}
                        </button>
                      ) : (
                        <>
                          {linked.length<=1 && <button className={btn} data-testid="shooting-use-take"
                            disabled={snap.sequenceId !== sequenceId} onClick={() => useTake(snap)}>
                            {ui('Use Take')}
                          </button>}
                          <button className={btn} data-testid="shooting-place-above"
                            title={ui('Place on a new track at the original frame')}
                            disabled={snap.sequenceId !== sequenceId} onClick={() => useTake(snap,true)}>
                            + {ui('New video track')}
                          </button>
                        </>
                      ))}
                    {readyAssetId && (
                      <details className="w-full">
                        <summary className="cursor-pointer">{ui('Preview')}</summary>
                        {snap.target === 'Storyboard'&&!snap.bundle?.director.draftVideo ? (
                          <img
                            loading="lazy"
                            alt={ui('Board candidate')}
                            src={assets.find((a) => a.id === readyAssetId)?.url}
                          />
                        ) : (
                          <video
                            className="w-full"
                            controls
                            preload="none"
                            src={assets.find((a) => a.id === readyAssetId)?.url}
                          />
                        )}
                      </details>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {showCinemaModal && (
        <CinemaPresetPicker
          initialSettings={activeSettings}
          spanSec={spanSec}
          onClose={() => setShowCinemaModal(false)}
          onApplyOverride={(next) => setCinemaOverride(next)}
          onAddToTimeline={(next) => {
            onAddRegion('Camera', {
              id: createLocalId(),
              inFrame: startFrame,
              outFrame: endFrame,
              kind: 'settings',
              values: next,
            });
            setCinemaOverride({});
          }}
        />
      )}
      </>
      )}
      </>}
      </div>
      {showComposer && <footer className="ed-send">
        {guideRestriction && <p role="alert" className="ed-input-warning">{ui(guideRestriction)}</p>}
        <ShotInputs summary={inputs}
          toggle={toggleExclude} excluded={excludedIds} blocked={!!blocked}
          estimate={displayEstimate(compiled.costEstimate.breakdown)}
          edit={onEditInput && (entry=>{
            go('tracks');
            onEditInput(entry, startFrame, endFrame);
            requestAnimationFrame(()=>{
              const mode = root.current?.querySelector<HTMLElement>('[data-testid="track-input-mode"]');
              mode?.scrollIntoView({block:'center'});
              mode?.focus({preventScroll:true});
            });
          })}/>
        <span className="sr-only" data-testid="shooting-plan-status">{ui(compiled.status)}</span>
        {isDuplicateActive && (
          <button className={btn} onClick={() => setPermittedRepeat(true)}>
            {ui('Allow another identical take')}
          </button>
        )}
        <div className="ed-generate-row">
          <span className="ed-output-spec" title={displayEstimate(compiled.costEstimate.breakdown)}>
            {modality === 'video' && <>{compiled.capability.durationPolicy!=='auto'&&span!==compiled.durationSec && <span className="ed-length-change"
              title={ui('Selected range → model output')}>{span}{ui('s')} → </span>}{outputLabel} · </>}
            {ui(resolution)}
          </span>
          {modality==='video' && !draftVideo && (
            <label className="ed-take-target" title={finalVideo
              ? autoInsertTakes ? outputTarget ? ui('Place at the original frame, above occupied tracks') : ui('Video track limit reached')
              : ui('Keep in Takes and Scene Bin') : ui('Video take target')}>
              <span aria-hidden="true" data-testid="take-destination">
                {finalVideo ? autoInsertTakes ? outputTarget ? (newVideoTrack?'+ ':'→ ')+outputTarget : ui('Track limit')
                  : currentTrack?ui('In stack'):ui('Takes') : target}
              </span>
              <ChevronDown size={13} aria-hidden="true"/>
              <select aria-label={ui('Video take target')} data-testid="video-take-target"
                value={finalVideo && !autoInsertTakes?'off':finalVideo && newVideoTrack?'new':target}
                onChange={e=>{
                  const value=e.target.value;
                  if(finalVideo)setAutoInsertTakes(value!=='off');
                  if(value==='off')return;
                  setNewVideoTrack(value==='new');
                  if(isShootingTarget(value))setTarget(value);
                }}>
                {finalVideo && <option value="new">{ui('New video track')}</option>}
                {shootingTargets.slice(0,targetCount).map(key => <option key={key} value={key}>
                  {key + (sequence.trackStates?.[key]?.locked ? ' ' + ui('· Locked') :
                    sequence.trackStates?.[key]?.hidden ? ' · '+ui('Hidden') : '')}
                </option>)}
                {finalVideo && <option value="off">{ui('Takes only')}</option>}
              </select>
            </label>
          )}
        <button
          type="button"
          data-testid="shooting-generate-btn"
          aria-label={ui('Generate {0} · {1}{2}{3}', takeName, modality==='video'?outputLabel+' · ':'',ui(resolution),compiled.costEstimate.credits!==null?' (~'+compiled.costEstimate.credits+' '+ui('cr')+')':'')}
          disabled={blocked || isDuplicateActive || justQueued}
          onClick={() => void submitPlan()}
          title={noDestination?ui('Video track limit reached. Choose Takes only or free a track.'):modality==='image'||draftVideo?ui('Draft → Reference tracks only'):deliveryId?ui('Compare the result in Production before using the picture.'):
            autoInsertTakes?ui('Place at the original frame, above occupied tracks'):ui('Keep in Takes and Scene Bin')}
          className="ed-generate"
        >
          {noDestination ? ui('Video track limit reached') : isDuplicateActive ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>{ui('Check existing request before repeating')}</span>
            </>
          ) : justQueued ? (
            <>
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" />
              <span>{ui('Queued! Ready for next take…')}</span>
            </>
          ) : compiled.status === 'blocked' || videoBlocked ? (
            ui('Blocked — resolve issues above')
          ) : (
            <>{ui('Generate')}<span className="ed-cost">{compiled.costEstimate.credits !== null ? ' ~'+compiled.costEstimate.credits+' '+ui('cr') : ui('Cost unknown')}</span></>
          )}
        </button>
        </div>
      </footer>}
    </section>
  );
}
