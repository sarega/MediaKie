import {ui} from '../i18n';
import {generationRatioParam,generationRatioChoice} from '../models/generationRatio';
import {projectDimensions,projectRatioLabel} from '../models/projectFormat';
import { StartEndFrames, type FramePair } from './StartEndFrames';
import { videoDestination } from '../models/takeStack';
import {isShootingTarget} from '../models/videoTracks';
import { adjacentAnchor, adjacentPlan, assertAdjacentTarget, type AdjacentTarget, type ShotSide } from '../models/adjacentShot';
import { frameContext } from '../models/framePrompt';
import { maxFrameContext, type PanelPrompt } from '../models/framePromptTypes';
import { FramePromptButton } from './FramePromptDialog';
import { EarlierImage } from './EarlierImage';
import { AssetPreviewModal } from './AssetPreviewModal';
import {rememberVideoResolution, videoResolution, videoResolutionPreference} from '../models/videoGenPreferences';
import {gapFrameKeys,referenceFrameKey} from '../models/gapFrameBinding';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera, Check, Film, ImagePlus, Lock, Play, Plus, RefreshCw,
  Sliders, Sparkles, Unlock, Wand2, X,
} from 'lucide-react';
import {gapFrame,type LiveScales} from '../models/gapFrames';
import {useGapFrame} from './useGapFrame';
import { createLocalId } from '../lib/localId';
import type { ProductionAsset, ProductionStudio } from '../models/assets';
import { MODEL_REGISTRY, estimateCost } from '../models/registry';
import { useModelManager } from '../models/modelManager';
import { clipDuration, overlayTrackCountFor, sequenceLayout, timelineTimecode, underlayTrackCountFor, type TimelineGap } from '../models/sequence';
import {
  autoPickTimelineFrames, buildTimelineGenInput, captureFullResFrame,
  createTimelineGenJob, minPositiveDurationFor, resolveGapFrames, resolveTimelineFrameAt, supportsAudioToggle,
  timelineGenModels, usesNamedRefTags,
  type CapturedRefFrame, type ResolvedTimelineFrame, type TimelineGenJob, type TimelineGenMode,
  type TimelineGenTarget, type TimelineVideoRef,
} from '../models/timelineGenerate';
import { ToggleSwitch } from '../ui/ToggleSwitch';
import { MediaSourcePicker } from './MediaSourcePicker';
import { TimelineFrameImage } from './TimelineFrameImage';
import { CinemaPresetPicker } from './CinemaPresetPicker';
import { formatCinemaTechnicalPrompt, summarizeCinemaSettings, type CinemaSettings } from '../models/cinemaPresets';
import { SceneRulesCard } from './SceneRulesCard';
import {
  applyNoMusicNegativePrompt,
  applySceneRulesToPrompt,
  type SceneRules,
} from '../models/sceneRules';

const field = 'rounded-lg border border-neutral-700/80 bg-neutral-950 px-2 py-1.5 text-xs text-neutral-100 focus:border-violet-500 focus:outline-none';
const btn = 'inline-flex items-center justify-center gap-1 rounded-lg border border-neutral-700/80 bg-neutral-900/90 px-2 py-1.5 text-xs text-neutral-200 hover:bg-neutral-800 disabled:opacity-40';

function framePreviewEndpoint(resolved: ResolvedTimelineFrame, isTail = false): string | undefined {
  if (resolved.asset.kind !== 'video' || !resolved.asset.url.startsWith('/')) return undefined;
  const assetDur = resolved.asset.metadata?.duration;
  const useExactLast = Boolean(isTail && assetDur && assetDur > 0.2 && resolved.sourceTime >= assetDur - 0.12);
  return `/api/media/frame?url=${encodeURIComponent(resolved.asset.url)}&time=${Math.max(0, resolved.sourceTime).toFixed(6)}&full=1${useExactLast ? '&last=1' : ''}`;
}

type PanelMode = TimelineGenMode | ShotSide;
type Props = {
  key?: number;
  studio?: ProductionStudio;
  sequenceId?: string;
  selectedClipId?: string;
  panelPrompt?: PanelPrompt;
  consumePrompt?: () => void;
  savePrompt?: (prompt: string) => void;
  liveScales?:LiveScales;
  projectId: string;
  assets: ProductionAsset[];
  sequence: ProductionStudio['sequence'];
  playhead: number;
  selectedGap?: TimelineGap | null;
  jobs: TimelineGenJob[];
  canGenerate: boolean;
  onSubmitJob: (job: TimelineGenJob, prompt: string, params: Record<string, any>) => Promise<void>;
  onInsertJob: (requestId: string, targetOverride?: TimelineGenTarget) => void;
  onSeek: (time: number) => void;
  onDismissJob: (requestId: string) => void;
  onContinuity?: () => void;
  onClearGap?: () => void;
  onSwitchToInspector?: () => void;
  onClose: () => void;
  embeddedInShooting?: boolean;
  initialMode?: TimelineGenMode;
  shootingMode?: TimelineGenMode;
  onShootingModeChange?: (mode: TimelineGenMode) => void;
  initialTrack?: TimelineGenTarget;
  referenceImages?: ProductionAsset[];
  referenceShot?: { id: string; start: number };
  sceneRules?: SceneRules;
  onChangeSceneRules?: (next: SceneRules) => void;
  externalDurationSec?: number;
  onDurationSecChange?: (sec: number) => void;
};

export function TimelineGeneratePanel({
  projectId, assets, sequence, playhead, selectedGap, jobs, canGenerate, liveScales,
  studio, sequenceId = 'main', selectedClipId, panelPrompt, consumePrompt, savePrompt,
  onSubmitJob, onInsertJob, onSeek, onDismissJob, onClearGap, onContinuity, onSwitchToInspector, onClose,
  embeddedInShooting = false, initialMode, shootingMode, onShootingModeChange, initialTrack, sceneRules: externalSceneRules, onChangeSceneRules,
  externalDurationSec, onDurationSecChange, referenceImages, referenceShot,
}: Props) {
  const { disabledIds } = useModelManager();
  const [localMode, setLocalMode] = useState<PanelMode>(() => {
    if (panelPrompt?.clipId && (panelPrompt.intent === 'before' || panelPrompt.intent === 'after')) return panelPrompt.intent;
    if (panelPrompt?.image) return 'start-frame';
    return selectedGap ? 'fill-gap' : (initialMode || 'start-frame');
  });
  const mode = shootingMode ?? localMode;
  const setMode = (next: PanelMode) => {
    if (onShootingModeChange && next !== 'before' && next !== 'after') onShootingModeChange(next);
    else setLocalMode(next);
  };
  const pairMode = mode === 'start-end';
  const [pairScope, setPairScope] = useState(referenceShot?.id ?? '');
  const [pairs, setPairs] = useState<Map<string, FramePair>>(() => new Map());
  const pair = pairs.get(pairScope) ?? {};
  const setPair = (next: React.SetStateAction<FramePair>) => setPairs(old =>
    new Map(old).set(pairScope, typeof next === 'function' ? next(old.get(pairScope) ?? {}) : next));
  const [anchorId, setAnchorId] = useState(panelPrompt?.clipId ?? '');
  const [earlierPrompt, setEarlierPrompt] = useState('');
  const motionField = React.useRef<HTMLTextAreaElement>(null);
  const [previewJob, setPreviewJob] = useState<TimelineGenJob>();
  const side = mode === 'before' || mode === 'after' ? mode : undefined;
  const anchor = side && adjacentAnchor(sequence, side, playhead, anchorId || selectedClipId);
  const adjacentFrame = useMemo(() => {
    if (!anchor) return null;
    try { return gapFrame(sequence,assets,anchor.clip,anchor.offset,side === 'after',liveScales); }
    catch { return null; }
  }, [anchor?.clip, anchor?.offset, sequence, assets, side, liveScales]);
  const target: AdjacentTarget | undefined = adjacentFrame && {
    sequenceId, clipId: anchor.clip.id, side, fps: sequence.fps, frameKey: JSON.stringify(adjacentFrame),
  };
  const [localSceneRules, setLocalSceneRules] = useState<SceneRules>(() => {
    try {
      const savedNoMusic = localStorage.getItem('mediakie:video-no-music') === 'true';
      return savedNoMusic ? { noMusic: true } : {};
    } catch {
      return {};
    }
  });
  const activeSceneRules = externalSceneRules ?? localSceneRules;
  const updateSceneRules = (next: SceneRules) => {
    try {
      if (next.noMusic !== undefined) localStorage.setItem('mediakie:video-no-music', String(Boolean(next.noMusic)));
    } catch {}
    if (onChangeSceneRules) onChangeSceneRules(next);
    else setLocalSceneRules(next);
  };
  const [targetTrack, setTargetTrack] = useState<TimelineGenTarget>(initialTrack ?? 'V1');
  const [newTrack,setNewTrack]=useState(false);
  const [autoInsert, setAutoInsert] = useState(true);
  const [anchorLocked, setAnchorLocked] = useState(pairMode);
  const [lockedTime, setLockedTime] = useState(playhead);

  // Scrubbing to find the two source frames must not change the output anchor.
  useEffect(() => {
    if (pairMode) setLockedTime(playhead);
    setAnchorLocked(pairMode);
  }, [pairMode]);
  // Only an explicit Use for shot switches drafts. Looking for an end frame
  // outside the shot clears the director filter but keeps the pair and anchor.
  useEffect(() => {
    if (!pairMode || !referenceShot) return;
    setPairScope(referenceShot.id);
    setLockedTime(referenceShot.start);
    setAnchorLocked(true);
  }, [pairMode, referenceShot]);
  const [capturedStart, setCapturedStart] = useState<(CapturedRefFrame & {digest?:string}) | null>(null);
  const [capturedEnd, setCapturedEnd] = useState<(CapturedRefFrame & {digest?:string}) | null>(null);
  const [skipEndFrame, setSkipEndFrame] = useState(false);

  const anchorTime = anchor ? anchor.offset + (side === 'after' ? anchor.duration - 1 / sequence.fps : 0)
    : mode === 'fill-gap' && selectedGap ? selectedGap.start : (anchorLocked ? lockedTime : playhead);
  const gapResolved = useMemo(
    () => resolveGapFrames(sequence, assets, anchorTime, selectedGap),
    [sequence, assets, anchorTime, selectedGap],
  );
  const startResolved = useMemo(
    () => side || pairMode ? null : mode === 'fill-gap' ? gapResolved.startFrame : resolveTimelineFrameAt(sequence, assets, anchorTime, 'before'),
    [mode, gapResolved.startFrame, sequence, assets, anchorTime],
  );
  const endResolved = useMemo(
    () => mode === 'fill-gap' ? gapResolved.endFrame : null,
    [mode, gapResolved.endFrame],
  );
  const editedFrame=(r:ResolvedTimelineFrame|null,tail:boolean)=>{
    if(mode!=='fill-gap'||!r)return null;
    const rel=tail?Math.max(0,clipDuration(r.clip,sequence.fps)-1/sequence.fps):0;
    try{return gapFrame(sequence,assets,r.clip,r.timelineTime-rel,tail,liveScales);}
    catch{return null;}
  };
  const startImage=useGapFrame(projectId,mode === 'after' ? adjacentFrame : editedFrame(startResolved,true));
  const endImage=useGapFrame(projectId,mode === 'before' ? adjacentFrame : editedFrame(endResolved,false));
  const viewFrame=(frame:typeof startImage,label:string)=>frame.url?
    <button type="button" className="block w-full cursor-zoom-in" aria-label={ui('Inspect') + ' '+ui(label)}
      onClick={e=>e.currentTarget.nextElementSibling instanceof HTMLDialogElement&&e.currentTarget.nextElementSibling.showModal()}>
      <img src={frame.url} alt={ui(label)} className="h-16 w-full object-contain"/>
    </button>:<p role="status" className="p-1 text-[10px]">{frame.error||(!frame.key?ui('Missing V1 media'):ui('Rendering V1…'))}</p>;
  const fullFrame=(frame:typeof startImage,label:string)=><dialog className="m-auto max-h-[90vh] max-w-[90vw] bg-black p-2 text-white backdrop:bg-black/80"
    onClick={e=>e.currentTarget.close()}><button type="button" className="p-2 text-xs">{ui(label)} {ui('· Close ×')}</button>
    {frame.url&&<img src={frame.url} alt={ui(label)} className="max-h-[80vh] max-w-full object-contain"/>}</dialog>;
  const effectiveEndResolved = skipEndFrame ? null : endResolved;
  const hasEndFrame = mode === 'before' || pairMode || (mode === 'fill-gap' && Boolean(capturedEnd || effectiveEndResolved));
  const modelListMode: TimelineGenMode = mode === 'before' ? 'fill-gap' : mode === 'after' ? 'start-frame' :
    mode === 'fill-gap' && !hasEndFrame ? 'start-frame' : mode;
  const models = useMemo(() => timelineGenModels(modelListMode, MODEL_REGISTRY, disabledIds), [modelListMode, disabledIds]);
  const [modelId, setModelId] = useState(() => models[0]?.logicalId || '');
  const model = models.find(m => m.logicalId === modelId) || models[0];

  const [prompt, setPrompt] = useState('');
  const [cinemaSettings, setCinemaSettings] = useState<CinemaSettings>({});
  const [cinemaPickerOpen, setCinemaPickerOpen] = useState(false);
  const [promptOverride, setPromptOverride] = useState<string | null>(null);
  const [showFinalPrompt, setShowFinalPrompt] = useState(false);
  const [enhanceEngine, setEnhanceEngine] = useState<'kie-deepseek' | 'kie-gemini' | 'local'>();
  const [enhancing, setEnhancing] = useState(false);
  const [enhanceNotice, setEnhanceNotice] = useState<{ kind: 'ok' | 'blocked' | 'error'; text: string } | null>(null);
  const [preferredResolution, setPreferredResolution] = useState(videoResolutionPreference);
  const resP = model?.params?.find(p => p.key === 'resolution' || p.key === 'quality');
  const resOptions = resP?.options ?? [];
  const resolution = videoResolution(resOptions.map(o=>String(o.value)), String(resP?.defaultValue ?? ''), preferredResolution);
  const [duration, setDuration] = useState<string>('5');
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [extraParams, setExtraParams] = useState<Record<string, any>>({});
  const ratioParam=generationRatioParam(model?.params);
  const ratioChoice=generationRatioChoice(model?.params,sequence.ratio,true,ratioParam?extraParams[ratioParam.key]:undefined);
  const [showModelParams, setShowModelParams] = useState(false);
  const [showPayloadJson, setShowPayloadJson] = useState(false);

  const extraModelParams = useMemo(() => {
    const handled = new Set([
      'resolution', 'quality', 'duration', 'aspect_ratio', 'aspectRatio', 'ratio', 'image_size',
      'audio', 'generate_audio', 'generate_audio_switch', 'sound', 'keep_original_sound',
      'reference_task_type', 'return_last_frame', 'nsfw_checker', 'enable_safety_checker',
      'watermark', 'model', 'generationType', 'generation_type',
    ]);
    return (model?.params || []).filter((p) => p.type !== 'file' && !handled.has(p.key));
  }, [model?.logicalId]);

  useEffect(() => {
    setPromptOverride(null);
    setEnhanceNotice(null);
    const init: Record<string, any> = {};
    for (const p of extraModelParams) {
      if (['enable_prompt_expansion', 'prompt_extend', 'prompt_optimizer'].includes(p.key)) {
        init[p.key] = false;
      } else if (p.key === 'seed' && (p.defaultValue === 0 || p.defaultValue === -1)) {
        // Leave seed unset (random) unless user explicitly enters a number
      } else if (p.defaultValue !== undefined) {
        init[p.key] = p.defaultValue;
      }
    }
    setExtraParams(init);
  }, [model?.logicalId, mode]);

  const [refImages, setRefImages] = useState<CapturedRefFrame[]>([]);
  const [selectedVideoIds, setSelectedVideoIds] = useState<string[]>([]);
  const [pickerOpen, setPickerOpen] = useState<'ref-image' | 'start-frame' | 'end-frame' | false>(false);
  const [capturing, setCapturing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Auto-switch to Fill Gap mode when user selects a gap on the timeline
  useEffect(() => {
    if (!selectedGap || panelPrompt || pairMode) return;
    setMode('fill-gap');
    setTargetTrack('V1');
    setCapturedStart(null);
    setCapturedEnd(null);
    setSkipEndFrame(false);
    setError('');
  }, [selectedGap?.id]);

  // Load default prompt enhancer engine from server settings
  useEffect(() => {
    fetch('/api/prompt-enhancer/config')
      .then((r) => r.json())
      .then((d) => {
        if (d?.engine && ['kie-deepseek', 'kie-gemini', 'local'].includes(d.engine)) {
          setEnhanceEngine(prev=>prev??d.engine);
        }
      })
      .catch(() => {});
  }, []);

  const cinemaBadges = useMemo(() => summarizeCinemaSettings(cinemaSettings), [cinemaSettings]);
  const compiledFinalPrompt = useMemo(() => {
    const parts: string[] = [];
    if (prompt.trim()) parts.push(prompt.trim());
    const tech = formatCinemaTechnicalPrompt(cinemaSettings);
    if (tech.cameraLine) parts.push(tech.cameraLine);
    if (tech.lookLine) parts.push(tech.lookLine);
    if (tech.customTechLine) parts.push(tech.customTechLine);
    return applySceneRulesToPrompt(parts.join('\n'), activeSceneRules, { includePrefix: true });
  }, [prompt, cinemaSettings, activeSceneRules]);
  const effectivePrompt = useMemo(
    () =>
      promptOverride !== null
        ? applySceneRulesToPrompt(promptOverride, activeSceneRules, { includePrefix: false })
        : compiledFinalPrompt.trim(),
    [promptOverride, compiledFinalPrompt, activeSceneRules],
  );

  async function runEnhancePrompt() {
    if (enhancing || !compiledFinalPrompt.trim()) return;
    setEnhancing(true);
    setEnhanceNotice(null);
    try {
      const requiredTags: string[] = [];
      if (model && usesNamedRefTags(model)) {
        refImages.forEach((_, i) => requiredTags.push(`@Image${i + 1}`));
        selectedVideos.forEach((_, i) => requiredTags.push(`@Video${i + 1}`));
      }
      const res = await fetch('/api/prompt-enhancer/enhance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: compiledFinalPrompt.trim(),
          engine: enhanceEngine,
          modelName: model?.name,
          requiredTags,
          style: 'cinematic',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.ok && typeof data.enhancedPrompt === 'string') {
        setPromptOverride(data.enhancedPrompt);
        setShowFinalPrompt(true);
        setEnhanceNotice({
          kind: 'ok',
          text: `Enhanced with ${data.model || enhanceEngine}${data.missingTags?.length ? ` (preserved: ${data.missingTags.join(', ')})` : ''}`,
        });
      } else if (data.blocked) {
        setPromptOverride(null);
        setShowFinalPrompt(true);
        setEnhanceNotice({
          kind: 'blocked',
          text: 'LLM safety filter refused enhancement — using your exact Direct + Technical prompt instead.',
        });
      } else {
        setPromptOverride(null);
        setEnhanceNotice({
          kind: 'error',
          text: data.error || 'Prompt enhancer failed. Using your exact prompt.',
        });
      }
    } catch (e: any) {
      setEnhanceNotice({ kind: 'error', text: e?.message || 'Unable to reach prompt enhancer.' });
    } finally {
      setEnhancing(false);
    }
  }

  // Keep selected model & default params in sync when mode switches
  useEffect(() => {
    if (!models.length) return;
    if (!models.some(m => m.logicalId === modelId)) {
      setModelId(models[0].logicalId);
    }
  }, [models, modelId]);

  useEffect(() => {
    if (!model) return;
    const durP = model.params?.find(p => p.key === 'duration');
    let nextDurStr = durP ? String(durP.defaultValue ?? durP.options?.[0]?.value ?? 5) : '5';
    if (mode === 'fill-gap' && gapResolved.gapDuration >= 1 && durP) {
      if (durP.options?.length) {
        const nearest = [...durP.options].sort((a, b) => Math.abs(Number(a.value) - gapResolved.gapDuration) - Math.abs(Number(b.value) - gapResolved.gapDuration))[0];
        nextDurStr = String(nearest.value);
      } else {
        const min = minPositiveDurationFor(model), max = durP.max ?? 45;
        nextDurStr = String(Math.max(min, Math.min(max, Math.round(gapResolved.gapDuration))));
      }
    } else if (embeddedInShooting && externalDurationSec && durP) {
      if (durP.options?.length) {
        const nearest = [...durP.options].sort((a, b) => Math.abs(Number(a.value) - externalDurationSec) - Math.abs(Number(b.value) - externalDurationSec))[0];
        nextDurStr = String(nearest.value);
      } else {
        const min = minPositiveDurationFor(model), max = durP.max ?? 45;
        nextDurStr = String(Math.max(min, Math.min(max, Math.round(externalDurationSec))));
      }
    }
    setDuration(nextDurStr);
    const parsedDur = Number(nextDurStr);
    if (embeddedInShooting && Number.isFinite(parsedDur) && parsedDur > 0 && mode === 'fill-gap' && gapResolved.gapDuration >= 1) {
      onDurationSecChange?.(parsedDur);
    }
    const audP = model.params?.find(p => /^(audio|generate_audio|generate_audio_switch|sound|keep_original_sound)$/.test(p.key));
    if (audP) setAudioEnabled(Boolean(audP.defaultValue));
  }, [model?.logicalId, mode, selectedGap?.id]);

  // Two-way sync: when user drags the purple Shoot bracket on the Shooting timeline, update Duration here
  useEffect(() => {
    if (!embeddedInShooting || !externalDurationSec || !model) return;
    const durP = model.params?.find(p => p.key === 'duration');
    if (!durP) return;
    let matched = String(Math.max(minPositiveDurationFor(model), Math.min(durP.max ?? 45, Math.round(externalDurationSec))));
    if (durP.options?.length) {
      const nearest = [...durP.options].sort((a, b) => Math.abs(Number(a.value) - externalDurationSec) - Math.abs(Number(b.value) - externalDurationSec))[0];
      if (nearest) matched = String(nearest.value);
    }
    if (matched !== duration) setDuration(matched);
  }, [embeddedInShooting, externalDurationSec, model?.logicalId]);

  // Clear stale start/end frame previews when anchor or gap changes
  useEffect(() => {
    setCapturedStart(null);
  }, [mode,startImage.key,side && target?.clipId,side && target?.frameKey,startResolved?.clip.id, Math.round((startResolved?.sourceTime || 0) * sequence.fps)]);
  useEffect(() => {
    setCapturedEnd(null);
    setSkipEndFrame(false);
  }, [mode,endImage.key,endResolved?.clip.id, Math.round((endResolved?.sourceTime || 0) * sequence.fps)]);

  const usePrompt = (text: string) => {
    setPrompt(text); setPromptOverride(null); setEnhanceNotice(null);
  };
  useEffect(() => {
    if (!panelPrompt) return;
    if (mode === 'before') setEarlierPrompt(panelPrompt.text);
    else {
      usePrompt(panelPrompt.text);
      if (!side && panelPrompt.image) setCapturedStart({
        id: createLocalId(), url: panelPrompt.image, previewUrl: panelPrompt.image, label: 'Analyzed frame',
      });
    }
    consumePrompt?.();
  }, [panelPrompt]);
  const getContext = () => frameContext({
    studio, sequence, assets, time: anchorTime, rules: activeSceneRules,
    clipId: anchor?.clip.id ?? startResolved?.clip.id,
  });

  // Unique video clips currently on timeline (V1 + V2) for Ref Videos / Mixed
  const timelineVideos = useMemo<TimelineVideoRef[]>(() => {
    const out: TimelineVideoRef[] = [];
    const seen = new Set<string>();
    const addClip = (assetId: string, dur: number) => {
      if (seen.has(assetId)) return;
      const asset = assets.find(a => a.id === assetId);
      if (!asset || asset.kind !== 'video') return;
      seen.add(assetId);
      out.push({ assetId: asset.id, url: asset.url, name: asset.name, duration: Number(asset.metadata?.duration) || dur });
    };
    for (const item of sequenceLayout(sequence.clips, sequence.fps)) addClip(item.clip.assetId, item.duration);
    for (const ov of sequence.overlays || []) addClip(ov.assetId, clipDuration(ov, sequence.fps));
    return out;
  }, [sequence.clips, sequence.overlays, sequence.fps, assets]);

  useEffect(() => {
    setSelectedVideoIds(prev => {
      const valid = prev.filter(id => timelineVideos.some(v => v.assetId === id));
      if (valid.length) return valid;
      if ((mode === 'ref-videos' || mode === 'mixed') && timelineVideos.length) {
        const before = startResolved?.asset.kind === 'video' ? startResolved.asset.id : timelineVideos[0].assetId;
        return [before];
      }
      return [];
    });
  }, [mode, timelineVideos, startResolved?.asset.id]);

  const durParam = model?.params?.find(p => p.key === 'duration');
  const selectedVideos = timelineVideos.filter(v => selectedVideoIds.includes(v.assetId));

  async function captureResolvedFrame(resolved: ReturnType<typeof resolveTimelineFrameAt>, slot: 'start' | 'end' | 'ref') {
    if (!resolved) {
      setError(ui('Add a video or image clip to the timeline first.'));
      return null;
    }
    setCapturing(true);
    setError('');
    try {
      const captured = mode==='fill-gap'&&slot!=='ref'?await (slot==='start'?startImage:endImage).save():
        await captureFullResFrame(projectId, resolved.asset, resolved.sourceTime, {
        flipX: resolved.clip.flipX,
        flipY: resolved.clip.flipY,
      });
      const entry: CapturedRefFrame = {
        id: createLocalId(),
        url: captured.url,
        previewUrl: captured.previewUrl,
        label: `${resolved.asset.name} (${timelineTimecode(resolved.timelineTime, sequence.fps)})`,
        timelineTime: resolved.timelineTime,
        width: captured.width,
        height: captured.height,
      };
      const frame={...entry,digest:'digest' in captured?captured.digest:undefined};
      if (slot === 'start') setCapturedStart(frame);
      else if (slot === 'end') setCapturedEnd(frame);
      else setRefImages(old => [...old.slice(-9), entry]);
      return entry;
    } catch (e: any) {
      setError(e.message || ui('Could not capture full-res frame.'));
      return null;
    } finally {
      setCapturing(false);
    }
  }

  async function captureFrameAt(targetPlayhead: number, bias: 'before' | 'after', slot: 'start' | 'end' | 'ref') {
    const resolved = resolveTimelineFrameAt(sequence, assets, targetPlayhead, bias);
    return captureResolvedFrame(resolved, slot);
  }

  async function runAutoPick() {
    const picks = autoPickTimelineFrames(sequence, assets, anchorTime, 3);
    if (!picks.length) {
      setError(ui('Add clips before the playhead to auto-pick reference frames.'));
      return;
    }
    setCapturing(true);
    setError('');
    try {
      const built: CapturedRefFrame[] = [];
      for (const p of picks) {
        const res = await captureFullResFrame(projectId, p.asset, p.sourceTime, { flipX: p.flipX, flipY: p.flipY });
        built.push({
          id: createLocalId(),
          url: res.url,
          previewUrl: res.previewUrl,
          label: `${p.label} (${timelineTimecode(p.timelineTime, sequence.fps)})`,
          timelineTime: p.timelineTime,
          width: res.width,
          height: res.height,
        });
      }
      setRefImages(built);
    } catch (e: any) {
      setError(e.message || ui('Auto-pick frame capture failed.'));
    } finally {
      setCapturing(false);
    }
  }

  async function submit() {
    if (!model || !effectivePrompt.trim() || !canGenerate || submitting || capturing) return;
    setSubmitting(true);
    setError('');
    try {
      if (side && !target) throw Error('Choose an enabled V1 anchor.');
      if (pairMode && (!pair.start || !pair.end)) throw Error('Choose both the Start and End frames.');
      let startUrl = pairMode ? pair.start?.url : capturedStart?.url;
      let endUrl = pairMode ? pair.end?.url : mode === 'fill-gap' ? capturedEnd?.url : undefined;
      let startDigest = pairMode ? pair.start?.digest : capturedStart?.digest;
      let endDigest = pairMode ? pair.end?.digest : capturedEnd?.digest;
      if (mode === 'before') {
        if (!startUrl) throw Error('Choose or create an earlier image for the opening frame.');
        ({url:endUrl,digest:endDigest} = await endImage.save());
      } else if (mode === 'after') {
        ({url:startUrl,digest:startDigest} = await startImage.save());
        endUrl = undefined;
      }
      if ((mode === 'start-frame' || mode === 'fill-gap') && !startUrl) {
        if (!startResolved) throw new Error('Place the playhead on or after a video/image clip to use Start Frame.');
        if(mode==='fill-gap')({url:startUrl,digest:startDigest}=await startImage.save());
        else if (startResolved.asset.kind === 'image' && !startResolved.clip.flipX && !startResolved.clip.flipY) {
          startUrl = startResolved.asset.url;
        } else {
          const cap = await captureFullResFrame(projectId, startResolved.asset, startResolved.sourceTime, {
            flipX: startResolved.clip.flipX,
            flipY: startResolved.clip.flipY,
          });
          startUrl = cap.url;
        }
      }
      if (mode === 'fill-gap' && !endUrl && effectiveEndResolved) {
        ({url:endUrl,digest:endDigest}=await endImage.save());
      }
      if ((mode === 'start-frame' || mode === 'fill-gap') && !startUrl) throw new Error('Start frame unavailable.');
      if (mode === 'ref-images' && !refImages.length) throw new Error('Capture or add at least one reference image.');
      if (mode === 'ref-videos' && !selectedVideos.length) throw new Error('Select at least one video clip from the timeline.');
      if (mode === 'mixed' && !refImages.length && !selectedVideos.length) throw new Error('Add reference images or select timeline video clips.');

      if(mode==='fill-gap'&&!skipEndFrame&&(gapResolved.gap||hasEndFrame)&&!endUrl)
        throw Error('End frame unavailable. Capture or select the first frame of the next clip.');
      const effectiveGenMode: TimelineGenMode = mode === 'fill-gap' && !endUrl ? 'start-frame' : modelListMode;
      const params = applyNoMusicNegativePrompt(
        buildTimelineGenInput(model, effectiveGenMode, {
          startFrameUrl: startUrl,
          endFrameUrl: endUrl,
          refImageUrls: mode === 'ref-images' || mode === 'mixed' ? refImages.map(r => r.url) : undefined,
          refVideos: mode === 'ref-videos' || mode === 'mixed' ? selectedVideos : undefined,
          duration: durParam ? (durParam.options ? duration : Number(duration) || 5) : undefined,
          resolution: resolution || undefined,
          aspectRatio: sequence.ratio,
          audio: supportsAudioToggle(model) ? audioEnabled : undefined,
          extraParams,
        }),
        model,
        activeSceneRules.noMusic,
      );

      const isRealGap = mode === 'fill-gap' && Boolean(gapResolved.gap);
      if((pairMode || effectiveGenMode==='fill-gap')&&endUrl){
        params.__gapFrameKeys=gapFrameKeys(params,startUrl,endUrl);
        params.__gapDigests=[startDigest,endDigest];
      } else if(mode==='after'){
        params.__referenceFrameKey=referenceFrameKey(params,startUrl);
        params.__gapDigests=[startDigest];
      }
      const job = createTimelineGenJob({
        anchorTime: mode === 'fill-gap' ? gapResolved.gapStart : anchorTime,
        targetTrack: side ? 'V1' : targetTrack,
        ...(side ? {adjacent:target} : {}),
        ...(pairMode ? { newTrack,framePair: { sequenceId, fps: sequence.fps, ratio: sequence.ratio, frameSize:JSON.stringify(projectDimensions(sequence)) } } : {}),
        mode: isRealGap ? 'fill-gap' : effectiveGenMode,
        modelId: model.logicalId,
        modelName: model.name,
        prompt: effectivePrompt,
        durationHint: Math.max(1, Number(pairMode ? params.duration ?? duration : duration) || (isRealGap && gapResolved.gapDuration > 0 ? gapResolved.gapDuration : 5)),
        autoInsert: side ? false : autoInsert,
        ...(isRealGap ? { gapStart: gapResolved.gapStart, gapEnd: gapResolved.gapEnd } : {}),
      });

      await onSubmitJob(job, effectivePrompt, {
        ...params,
        __studioModel: model.logicalId,
        __layerRequestId: job.requestId,
        __policy: 'manual',
        __provider: 'kie',
      });
    } catch (e: any) {
      setError(e.message || ui('Generation failed.'));
    } finally {
      setSubmitting(false);
    }
  }

  const previewParams = useMemo(() => {
    if (!model || (pairMode && (!pair.start || !pair.end))) return null;
    const effectiveMode = modelListMode;
    return applyNoMusicNegativePrompt(
      buildTimelineGenInput(model, effectiveMode, {
        startFrameUrl: pairMode ? pair.start.url : mode === 'after' ? '<edited last frame>' : capturedStart?.url || (startResolved ? `<exact frame @ ${timelineTimecode(startResolved.timelineTime, sequence.fps)}>` : undefined),
        endFrameUrl: pairMode ? pair.end.url : mode === 'before' ? '<edited first frame>' : capturedEnd?.url || (mode === 'fill-gap' && effectiveEndResolved ? `<exact frame @ ${timelineTimecode(effectiveEndResolved.timelineTime, sequence.fps)}>` : undefined),
        refImageUrls: mode === 'ref-images' || mode === 'mixed' ? refImages.map(r => r.url) : undefined,
        refVideos: mode === 'ref-videos' || mode === 'mixed' ? selectedVideos : undefined,
        duration: durParam ? (durParam.options ? duration : Number(duration) || 5) : undefined,
        resolution: resolution || undefined,
        aspectRatio: sequence.ratio,
        audio: supportsAudioToggle(model) ? audioEnabled : undefined,
        extraParams,
      }),
      model,
      activeSceneRules.noMusic,
    );
  }, [model, mode, pair, hasEndFrame, capturedStart?.url, startResolved, capturedEnd?.url, effectiveEndResolved, refImages, selectedVideos, duration, durParam, resolution, sequence.ratio, sequence.fps, audioEnabled, extraParams, activeSceneRules.noMusic]);

  const previewCost = useMemo(() => {
    if (!model || !previewParams) return null;
    const totalVideoDur = mode === 'ref-videos' || mode === 'mixed' ? selectedVideos.reduce((sum, v) => sum + (v.duration || 0), 0) : 0;
    return estimateCost(model, 'kie', previewParams, totalVideoDur > 0 ? 'video' : undefined, totalVideoDur > 0 ? totalVideoDur : undefined);
  }, [model, previewParams, selectedVideos, mode]);

  const previewApiPayload = useMemo(() => {
    if (!model || !previewParams) return null;
    const kieModelId = model.mappings?.find(m => m.provider === 'kie')?.modelId || model.id;
    const cleanInput: Record<string, unknown> = { prompt: effectivePrompt };
    for (const [k, v] of Object.entries(previewParams)) {
      if (!k.startsWith('__') && v !== undefined && v !== '') cleanInput[k] = v;
    }
    return {
      endpoint: 'POST /api/v1/jobs/createTask',
      model: kieModelId,
      input: cleanInput,
    };
  }, [model, previewParams, effectivePrompt]);

  const pairTarget=pairMode && autoInsert && isShootingTarget(targetTrack)
    ? videoDestination(sequence,targetTrack,anchorTime,Number(duration)||5,newTrack) : targetTrack;
  const submitDisabled = (pairMode && (!pair.start || !pair.end || !pairTarget))
    || (mode === 'before' && (!target || !capturedStart || !endImage.url))
    || (mode === 'after' && (!target || !startImage.url))
    || (mode==='fill-gap'&&((!capturedStart&&!startImage.url)||(!capturedEnd&&!skipEndFrame&&!!(gapResolved.gap||effectiveEndResolved)&&!endImage.url)))
    || !canGenerate || !model || !effectivePrompt || submitting || capturing
    || ((mode === 'start-frame' || mode === 'fill-gap') && !capturedStart && !startResolved)
    || (mode === 'ref-images' && !refImages.length)
    || (mode === 'ref-videos' && !selectedVideos.length)
    || (mode === 'mixed' && !refImages.length && !selectedVideos.length);

  const overlayTracks = Math.max(pairMode?4:0,overlayTrackCountFor(sequence), targetTrack.startsWith('V') ? Number(targetTrack.slice(1)) - 1 : 0);
  const underlayTracks = underlayTrackCountFor(sequence);
  const trackChoices: [string, string][] = [
    ['V1', ui('V1 Main')],
    ...Array.from({ length: overlayTracks }, (_, i) => [`V${i + 2}`, i===0?ui('V2 B-Roll'):`V${i+2}`] as [string, string]),
    ...Array.from({ length: underlayTracks }, (_, i) => [`B${i + 1}`, ui('B{0} Below',i+1)] as [string, string]),
  ];

  const pairActions=(j:TimelineGenJob)=>{
    const upper=videoDestination(sequence,'V1',j.anchorTime,j.durationHint,true);
    const targets=trackChoices.filter(([id])=>isShootingTarget(id));
    const unavailable=(id:string)=>!!(sequence.trackStates?.[id]?.locked||sequence.trackStates?.[id]?.hidden);
    return <>
      <button type="button" data-testid="pair-place-above" className={btn+' text-violet-200'}
        disabled={!upper} title={upper?ui('Place on a new track at the original frame')+' · '+upper:ui('Video track limit reached')}
        onClick={()=>{if(upper)onInsertJob(j.requestId,upper);}}>+ {ui('New video track')}</button>
      {targets.length>5 ? <select aria-label={ui('Video take target')} value="" className={field}
        onChange={e=>{if(e.target.value)onInsertJob(j.requestId,e.target.value);}}>
        <option value="" disabled>{ui('Video take target')}</option>
        {targets.map(([id])=><option key={id} disabled={unavailable(id)} value={id}>{id}</option>)}
      </select> : targets.map(([id])=><button key={id} type="button" className={btn+' text-violet-200'}
        disabled={unavailable(id)} onClick={()=>onInsertJob(j.requestId,id)}>+{id}</button>)}
    </>;
  };
  const jobAsset = (j?: TimelineGenJob) => j?.assetId && assets.find(a => a.id === j.assetId);
  const previewAsset = jobAsset(previewJob);
  const chooseStart = (asset: ProductionAsset) => {
    setCapturedStart({id:createLocalId(), url:asset.url, previewUrl:asset.url, label:asset.name});
    setPreviewJob(undefined);
    requestAnimationFrame(() => {
      motionField.current?.scrollIntoView({block:'center'});
      motionField.current?.focus({preventScroll:true});
    });
  };
  const matchesTarget = (j: TimelineGenJob) => !!target && j.adjacent?.clipId === target.clipId &&
    j.adjacent.side === side && j.adjacent.fps === sequence.fps && j.adjacent.sequenceId === sequenceId && j.adjacent.frameKey === target.frameKey;
  const resultActions = (j: TimelineGenJob, preview = false) => {
    const asset = jobAsset(j);
    if (!j.adjacent || !asset) return null;
    const before = j.adjacent.side === 'before';
    let message = '', blocked = false;
    try {
      assertAdjacentTarget(sequence,assets,sequenceId,j.adjacent,liveScales);
      const plan = adjacentPlan(sequence, j.adjacent.clipId, j.adjacent.side, asset.kind === 'image' ? 4 : asset.metadata.duration);
      message = plan.shift ? ui('Picture + audio move by {0}s',plan.shift.toFixed(2)) : ui('Fits without moving other clips');
    } catch (e) { message = e.message; blocked = true; }
    return <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
      {!preview && <button type="button" className={btn} onClick={() => setPreviewJob(j)}>{ui('Preview')}</button>}
      {asset.kind === 'image' && before && matchesTarget(j) && <button type="button" className={btn} onClick={() => chooseStart(asset)}>{ui('Use as first frame')}</button>}
      {j.status === 'ready' && <>
        <button type="button" className={btn + ' text-violet-200'} disabled={blocked} onClick={() => {
          setPreviewJob(undefined); onInsertJob(j.requestId);
        }}>{before ? ui('Insert Before') : ui('Insert After')}</button>
        <span className={blocked ? 'text-amber-300' : 'text-neutral-400'}>{asset.kind === 'image' && ui('Still · 4s ·') + ' '}{ui(message)}</span>
      </>}
    </div>;
  };
  const framePromptSource = () => {
    if (pairMode && pair.start) return {image: pair.start.previewUrl, context: getContext()};
    const picked = mode === 'ref-images' || mode === 'mixed' ? refImages[0]?.previewUrl : capturedStart?.previewUrl;
    if (picked) return {image:picked, context:getContext()};
    if (mode === 'fill-gap' || mode === 'after') return {image:startImage.url, context:getContext()};
    if (startResolved) {
      const image = startResolved.asset.kind === 'image' ? startResolved.asset.url : framePreviewEndpoint(startResolved);
      if (image) return {image, context:getContext()};
    }
    throw Error('Select a visible frame or add a reference image first.');
  };
  const latestStill = mode === 'before' && jobs.find(j => matchesTarget(j) && j.mode === 'ref-images' && j.status !== 'inserted');
  const modeButtons: [PanelMode, string][] = [
    ['fill-gap','Fill Gap'], ['start-frame','Start'], ['start-end','Start + End'], ['ref-images','Ref Img'], ['ref-videos','Ref Vid'], ['mixed','Mixed'],
  ];
  if (!embeddedInShooting) {
    modeButtons.unshift(['before', 'Before']);
    modeButtons.splice(2,0,['after','After']);
  }
  return (
    <aside
      aria-label={pairMode ? ui('Start and end frame generator') : embeddedInShooting ? ui('Shooting Fit Gap Generator') : ui('AI Generate at Playhead')}
      data-testid={embeddedInShooting ? 'shooting-fit-gap-panel' : 'timeline-ai-gen-panel'}
      className={
        embeddedInShooting
          ? 'flex flex-col gap-2.5 text-xs'
          : 'studio-scroll flex h-full min-h-0 flex-col gap-2.5 overflow-y-auto rounded-xl border border-violet-500/35 bg-neutral-900/80 p-3 text-xs'
      }
    >
      {/* Header & Switcher (hidden when embedded inside Shooting Mode Fit Gap tab) */}
      {!embeddedInShooting && (
        <div className="flex items-center justify-between gap-2 border-b border-neutral-800 pb-2">
          <div className="inline-flex rounded-lg border border-neutral-800 bg-neutral-950 p-0.5" role="tablist" aria-label={ui('Right panel mode')}>
            {onSwitchToInspector && (
              <button type="button" role="tab" aria-selected={false} onClick={onSwitchToInspector} className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-neutral-400 hover:text-neutral-200">
                <Sliders size={11} />{ui('Details')}
              </button>
            )}
            <button type="button" role="tab" aria-selected={true} className="inline-flex items-center gap-1 rounded-md bg-violet-600 px-2 py-1 text-[11px] font-semibold text-white">
              <Sparkles size={11} />{ui('AI Gen')}
            </button>
          </div>
          <button type="button" aria-label={ui('Close AI Generate panel')} onClick={onClose} className="rounded-md p-1 text-neutral-400 hover:bg-neutral-800 hover:text-white">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Mode Selector */}
      {!(pairMode && embeddedInShooting) && <div className={'grid shrink-0 gap-1 ' + (embeddedInShooting ? 'grid-cols-3' : 'grid-cols-4')} role="group" aria-label={ui('Generation mode')}>
        {modeButtons.map(([id, label]) => (
          <button
            key={id}
            type="button"
            data-testid={`ai-gen-mode-${id}`}
            aria-pressed={mode === id}
            onClick={() => {
              if (id === mode) return;
              if (id === 'before' || id === 'after') {
                const source = selectedGap ? (id === 'before' ? selectedGap.afterClip : selectedGap.beforeClip)?.id : selectedClipId;
                setAnchorId(adjacentAnchor(sequence,id,playhead,source)?.clip.id ?? '');
              }
              if (id === 'start-end') onClearGap?.();
              setMode(id); setError('');
            }}
            className={`min-h-8 rounded-md border px-1 py-1.5 text-[11px] font-medium transition ${mode === id ? 'border-violet-400 bg-violet-500/20 text-violet-100' : 'border-neutral-800 bg-neutral-950/60 text-neutral-400 hover:text-neutral-200'}`}
          >
            {ui(label)}
          </button>
        ))}
      </div>}

      {pairMode && <StartEndFrames projectId={projectId} sequence={sequence} assets={assets} scales={liveScales}
        playhead={playhead} referenceImages={referenceImages} pair={pair} change={setPair} busy={submitting || capturing} capturing={setCapturing} error={setError}/>}

      {/* Playhead Anchor & Track Target */}
      {!side && (
      <div className="space-y-2 rounded-lg border border-neutral-800 bg-neutral-950/70 p-2">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-neutral-400">{ui('Anchor')}</span>
            <span data-testid="ai-gen-anchor-time" className="rounded bg-violet-500/15 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-violet-200">
              {timelineTimecode(anchorTime, sequence.fps)}
            </span>
          </div>
          <div className="flex items-center gap-1">
            {anchorLocked && Math.round(lockedTime * sequence.fps) !== Math.round(playhead * sequence.fps) && (
              <button type="button" className="rounded border border-neutral-700 px-1.5 py-0.5 text-[10px] text-neutral-300 hover:bg-neutral-800" onClick={() => setLockedTime(playhead)}>
                {ui('Sync')}
              </button>
            )}
            <button
              type="button"
              aria-pressed={anchorLocked}
              title={anchorLocked ? ui('Unlock to follow playhead') : ui('Pin this timestamp')}
              onClick={() => { if (!anchorLocked) setLockedTime(playhead); setAnchorLocked(v => !v); }}
              className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] ${anchorLocked ? 'border-amber-500/50 bg-amber-500/15 text-amber-200' : 'border-neutral-700 text-neutral-400 hover:text-white'}`}
            >
              {anchorLocked ? <Lock size={10} /> : <Unlock size={10} />}
              {anchorLocked ? ui('Pinned') : ui('Follow')}
            </button>
          </div>
        </div>

        {overlayTracks>4 ? (
          <select className={field+' w-full'} aria-label={ui('Video take target')}
            value={pairMode && newTrack ? 'new' : targetTrack}
            onChange={e=>{setTargetTrack(e.target.value);setNewTrack(false);}}>
            {pairMode && newTrack && <option value="new" disabled>{ui('New video track')}</option>}
            {trackChoices.map(([t,label])=><option key={t} value={t}>{label}</option>)}
          </select>
        ) : <div className={pairMode ? 'grid grid-cols-5 gap-1' : 'flex flex-wrap gap-1'}>
          {trackChoices.map(([t, label]) => (
            <button
              key={t}
              type="button"
              data-testid={'ai-gen-target-' + t}
              aria-pressed={(!pairMode||!newTrack)&&targetTrack === t}
              onClick={() => {setTargetTrack(t);setNewTrack(false);}}
              className={`min-h-8 flex-1 ${pairMode ? 'min-w-0' : 'min-w-[48px]'} rounded-md border px-1.5 py-1 text-[11px] font-medium transition ${(!pairMode||!newTrack)&&targetTrack === t ? 'border-violet-400 bg-violet-500/20 text-violet-100' : 'border-neutral-800 bg-neutral-900 text-neutral-400 hover:text-neutral-200'}`}
            >
              {pairMode ? t : label}
            </button>
          ))}
        </div>}
        {pairMode && <button type="button" data-testid="ai-gen-new-video-track" aria-pressed={newTrack}
          onClick={()=>{setNewTrack(true);setAutoInsert(true);if(!isShootingTarget(targetTrack))setTargetTrack('V1');}}
          className="min-h-8 rounded-md border border-neutral-700 px-2 text-xs aria-pressed:border-violet-400 aria-pressed:bg-violet-500/20">
          + {ui('New video track')}
        </button>}

        <div className="flex items-center justify-between pt-0.5 text-[11px] text-neutral-300">
          <span>{ui('Auto-insert when ready')}</span>
          <ToggleSwitch label={ui('Auto-insert when ready')} checked={autoInsert} onChange={setAutoInsert} />
        </div>
      </div>

      )}
      {side && <div data-testid="adjacent-shot" className="shrink-0 space-y-2 rounded-lg border border-violet-500/30 bg-neutral-950/70 p-2">
        <label className="block text-[11px] font-medium text-violet-200">{side === 'before' ? ui('Lead into') : ui('Continue from')} · V1
          <select className={field + ' mt-1 w-full'} aria-label={ui('Anchor shot')} value={anchor?.clip.id ?? ''}
            onChange={e => {setAnchorId(e.target.value); setError('');}}>
            {!anchor && <option value="">{ui('Add an enabled shot to V1')}</option>}
            {sequenceLayout(sequence.clips,sequence.fps).filter(i => !i.clip.disabled).map(i =>
              <option key={i.clip.id} value={i.clip.id}>{timelineTimecode(i.offset,sequence.fps)} · {assets.find(a => a.id === i.clip.assetId)?.name || ui('Missing shot')}</option>)}
          </select>
        </label>
        <div className="grid grid-cols-2 items-start gap-2">
          {side === 'before' && <div className="space-y-1">
            <p className="text-[11px]">{ui('Earlier · Start')}</p>
            {capturedStart ? <img alt={ui('Earlier opening frame')} src={capturedStart.previewUrl} className="h-16 w-full rounded bg-black object-contain"/> :
              <div className="grid h-16 place-items-center rounded border border-dashed border-neutral-700 text-neutral-400"><ImagePlus size={20}/></div>}
            <button type="button" className={btn + ' w-full'} onClick={() => setPickerOpen('start-frame')}>{ui('Library')}</button>
          </div>}
          <div className={side === 'after' ? 'col-span-2 space-y-1' : 'space-y-1'}>
            <p className="flex items-center gap-1 text-[11px]"><Lock size={10}/>{side === 'before' ? ui('First → End') : ui('Last → Start')}</p>
            <div className="overflow-hidden rounded bg-black">
              {viewFrame(side === 'before' ? endImage : startImage,'Anchor frame')}
              {fullFrame(side === 'before' ? endImage : startImage,'Anchor frame')}
            </div>
            <p className="text-center font-mono text-[10px] text-violet-200">{timelineTimecode(anchorTime,sequence.fps)}</p>
          </div>
        </div>
        <p className="text-[11px] text-neutral-400">{side === 'before' ? ui('Motion runs from the earlier still into this first edited frame.') : ui('Motion starts from this last edited frame.')} {ui('Review in Library before inserting.')}</p>
        {side === 'before' && <>
          <EarlierImage projectId={projectId} engine={enhanceEngine} anchorTime={anchorTime} target={target} frame={endImage}
            ratio={sequence.ratio} context={getContext} prompt={earlierPrompt} change={setEarlierPrompt} canGenerate={canGenerate && !submitting}
            onSubmit={onSubmitJob} setError={setError} onSave={savePrompt}/>
          {latestStill && <div className="space-y-1 rounded-lg bg-neutral-900 p-2">
            <p className="text-[11px] text-violet-200">{latestStill.status === 'generating' ? ui('Creating earlier image…') : latestStill.error || ui('Earlier image · Library')}</p>
            {jobAsset(latestStill) && <button type="button" className="block w-full" onClick={() => setPreviewJob(latestStill)}>
              <img alt={ui('Generated earlier still')} src={jobAsset(latestStill).url} className="h-24 w-full rounded object-contain"/></button>}
            {resultActions(latestStill)}
          </div>}
        </>}
      </div>}

      {/* Scene Rules & No Music Switch (standalone Editing Mode; in Shooting Mode this card sits above the tabs) */}
      {!embeddedInShooting && (
        <SceneRulesCard rules={activeSceneRules} onChange={updateSceneRules} compact />
      )}

      {!side&&onContinuity&&sequence.clips.length>0&&<button type="button" onClick={onContinuity} className="min-h-9 rounded-md border border-teal-700 bg-teal-950 px-2 py-1 font-semibold text-teal-100">{ui('Continue Shot / Fit the Gap · Bundle')}</button>}
      {/* FILL GAP (START + END FRAME) CONTEXT */}
      {mode === 'fill-gap' && (
        <div data-testid="ai-gen-fill-gap-box" className="space-y-2 rounded-lg border border-violet-500/35 bg-neutral-950/70 p-2">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-violet-200">
              {gapResolved.gap
                ? ui('Gap · {0} → {1} ({2}s)', timelineTimecode(gapResolved.gap.start, sequence.fps), timelineTimecode(gapResolved.gap.end, sequence.fps), gapResolved.gap.duration.toFixed(2))
                : ui('Start → End Frame Bridge')}
            </span>
            {selectedGap && onClearGap && (
              <button type="button" onClick={onClearGap} className="text-[10px] text-neutral-400 hover:text-white">{ui('Clear')}</button>
            )}
          </div>
          <p className="text-[11px] text-neutral-400">{ui('Click an edited V1 frame to inspect it. A video fitted between both clips will be checked at both cuts.')}</p>
          <div className="grid grid-cols-2 gap-1.5">
            {/* Start Frame (Last frame of opening clip) */}
            <div className="space-y-1 rounded border border-neutral-800 bg-neutral-900/60 p-1.5">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] font-semibold text-emerald-300">{ui('Start Frame')}</span>
                <div className="flex gap-0.5">
                  <button type="button" title={ui('Capture start frame')} className="rounded border border-neutral-700 px-1 py-0.5 text-[9px] text-neutral-300 hover:bg-neutral-800" disabled={!startResolved || capturing} onClick={() => void captureResolvedFrame(startResolved, 'start')}>{ui('Cap')}</button>
                  <button type="button" title={ui('Pick start frame from Library')} className="rounded border border-neutral-700 px-1 py-0.5 text-[9px] text-neutral-300 hover:bg-neutral-800" onClick={() => setPickerOpen('start-frame')}>{ui('Lib')}</button>
                </div>
              </div>
              {capturedStart ? (
                <div className="relative overflow-hidden rounded border border-emerald-500/40 bg-black">
                  <img src={capturedStart.previewUrl} alt={ui('Captured start frame')} className="h-16 w-full object-contain" />
                  <button type="button" onClick={() => setCapturedStart(null)} className="absolute right-0.5 top-0.5 rounded bg-black/80 px-1 text-[9px] text-neutral-300 hover:text-white">×</button>
                </div>
              ) : startResolved ? (
                <div className="overflow-hidden rounded border border-neutral-800 bg-black">
                  {viewFrame(startImage,'Start frame')}
                  {fullFrame(startImage,'Start frame')}
                  <div className="truncate bg-neutral-900/90 px-1 py-0.5 text-[9px] text-neutral-400">{ui('Tail ·')} {startResolved.sourceTime.toFixed(2)}{ui('s')}</div>
                </div>
              ) : (
                <p className="flex h-16 items-center justify-center rounded border border-dashed border-neutral-800 p-1 text-center text-[9px] text-neutral-500">{ui('No preceding clip')}</p>
              )}
            </div>

            {/* End Frame (Optional — First frame of following clip, or omit for open-ended continuation) */}
            <div className="space-y-1 rounded border border-neutral-800 bg-neutral-900/60 p-1.5">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] font-semibold text-sky-300">{ui('End')} <span className="font-normal text-neutral-400">{ui('(opt)')}</span></span>
                <div className="flex gap-0.5">
                  <button type="button" title={ui('Capture end frame')} className="rounded border border-neutral-700 px-1 py-0.5 text-[9px] text-neutral-300 hover:bg-neutral-800" disabled={!endResolved || capturing} onClick={() => { setSkipEndFrame(false); void captureResolvedFrame(endResolved, 'end'); }}>{ui('Cap')}</button>
                  <button type="button" title={ui('Pick end frame from Library')} className="rounded border border-neutral-700 px-1 py-0.5 text-[9px] text-neutral-300 hover:bg-neutral-800" onClick={() => { setSkipEndFrame(false); setPickerOpen('end-frame'); }}>{ui('Lib')}</button>
                </div>
              </div>
              {capturedEnd ? (
                <div className="relative overflow-hidden rounded border border-sky-500/40 bg-black">
                  <img src={capturedEnd.previewUrl} alt={ui('Captured end frame')} className="h-16 w-full object-contain" />
                  <button type="button" title={ui('Remove end frame')} onClick={() => { setCapturedEnd(null); setSkipEndFrame(true); }} className="absolute right-0.5 top-0.5 rounded bg-black/80 px-1 text-[9px] text-neutral-300 hover:text-white">×</button>
                </div>
              ) : effectiveEndResolved ? (
                <div className="relative overflow-hidden rounded border border-neutral-800 bg-black">
                  {viewFrame(endImage,'End frame')}
                  {fullFrame(endImage,'End frame')}
                  <button
                    type="button"
                    data-testid="skip-end-frame-btn"
                    title={ui('Skip end frame (generate from Start Frame only)')}
                    onClick={() => setSkipEndFrame(true)}
                    className="absolute right-0.5 top-0.5 rounded bg-black/80 px-1 text-[9px] text-neutral-300 hover:text-white"
                  >
                    {ui('Skip')}
                  </button>
                  <div className="truncate bg-neutral-900/90 px-1 py-0.5 text-[9px] text-neutral-400">{ui('Head ·')} {effectiveEndResolved.sourceTime.toFixed(2)}{ui('s')}</div>
                </div>
              ) : skipEndFrame && endResolved ? (
                <div className="flex h-16 flex-col items-center justify-center gap-1 rounded border border-dashed border-teal-500/40 bg-teal-950/20 p-1 text-center text-[9px] text-teal-200">
                  <span>{ui('Start-frame only')}</span>
                  <button type="button" onClick={() => setSkipEndFrame(false)} className="rounded border border-teal-500/40 px-1.5 py-0.5 text-[9px] text-teal-100 hover:bg-teal-500/20">
                    {ui('Restore End')}
                  </button>
                </div>
              ) : (
                <p className="flex h-16 items-center justify-center rounded border border-dashed border-teal-500/35 bg-teal-950/15 p-1 text-center text-[9px] text-teal-200/90">
                  {gapResolved.gap?ui('End frame unavailable · Choose an image'):ui('No End Frame · Continue from Start ✓')}
                </p>
              )}
            </div>
          </div>
          {!gapResolved.gap && (
            <p className="text-[10px] text-neutral-400">
              {hasEndFrame
                ? ui('Start → End bridge ready. Click Skip on End Frame to continue freely from Start Frame only.')
                : ui('Ready to continue/extend from the last frame (no End Frame needed). Drag a trailing clip right anytime to create a gap with an End Frame.')}
            </p>
          )}
        </div>
      )}

      {/* START FRAME CONTEXT */}
      {mode === 'start-frame' && (
        <div data-testid="ai-gen-start-frame-box" className="space-y-2 rounded-lg border border-neutral-800 bg-neutral-950/60 p-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-neutral-300">{ui('Start frame before playhead')}</span>
            <div className="flex gap-1">
              <button type="button" className="rounded border border-neutral-700 px-1.5 py-0.5 text-[10px] text-neutral-300 hover:bg-neutral-800" disabled={!startResolved || capturing} onClick={() => void captureFrameAt(anchorTime, 'before', 'start')}>
                <RefreshCw size={10} className="inline mr-0.5" />{ui('Capture')}
              </button>
              <button type="button" className="rounded border border-neutral-700 px-1.5 py-0.5 text-[10px] text-neutral-300 hover:bg-neutral-800" onClick={() => setPickerOpen('start-frame')}>
                {ui('Library')}
              </button>
            </div>
          </div>

          {capturedStart ? (
            <div className="relative overflow-hidden rounded border border-violet-500/40 bg-black">
              <img src={capturedStart.previewUrl} alt={ui('Captured start frame')} className="h-24 w-full object-contain" />
              <div className="flex items-center justify-between gap-1 bg-neutral-900/90 px-2 py-1 text-[10px] text-neutral-300">
                <span className="truncate">{capturedStart.label}</span>
                {capturedStart.width && capturedStart.height && <span className="shrink-0 font-mono text-[9px] text-violet-300">{capturedStart.width}×{capturedStart.height}</span>}
                <button type="button" onClick={() => setCapturedStart(null)} className="shrink-0 text-neutral-400 hover:text-white">{ui('Reset')}</button>
              </div>
            </div>
          ) : startResolved ? (
            <div className="overflow-hidden rounded border border-neutral-800 bg-black">
              {startResolved.asset.kind === 'image' ? (
                <img src={startResolved.asset.url} alt={startResolved.label} className="h-24 w-full object-contain" />
              ) : (
                <div className="relative h-24 w-full overflow-hidden">
                  <TimelineFrameImage
                    endpoint={framePreviewEndpoint(startResolved, true)}
                    videoUrl={startResolved.asset.url}
                    time={startResolved.sourceTime}
                  />
                </div>
              )}
              <div className="flex items-center justify-between bg-neutral-900/90 px-2 py-1 text-[10px] text-neutral-300">
                <span className="truncate">{startResolved.label}</span>
                <span className="font-mono text-neutral-400">{startResolved.sourceTime.toFixed(2)}{ui('s')}</span>
              </div>
            </div>
          ) : (
            <p className="rounded border border-dashed border-neutral-800 p-2 text-center text-[11px] text-neutral-500">
              {ui('No clip on timeline yet — add media or pick from Library.')}
            </p>
          )}

          <button type="button" className={btn + ' w-full'} onClick={() => {
            if (capturedStart) setPair(old => ({ ...old, start: capturedStart }));
            setMode('start-end');
          }}>{ui('Add end frame → Start + End')}</button>
        </div>
      )}

      {/* REFERENCE IMAGES CONTEXT */}
      {(mode === 'ref-images' || mode === 'mixed') && (
        <div data-testid="ai-gen-ref-images-box" className="space-y-2 rounded-lg border border-neutral-800 bg-neutral-950/60 p-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-neutral-300">{ui('Reference images (')}{refImages.length})</span>
            <div className="flex gap-1">
              <button type="button" disabled={capturing || !sequence.clips.length} onClick={() => void captureFrameAt(playhead, 'before', 'ref')} className="rounded border border-violet-500/40 bg-violet-500/15 px-1.5 py-0.5 text-[10px] font-medium text-violet-200 hover:bg-violet-500/25 disabled:opacity-40">
                <Camera size={10} className="inline mr-0.5" />{ui('+ Capture')}
              </button>
              <button type="button" disabled={capturing || !sequence.clips.length} onClick={() => void runAutoPick()} className="rounded border border-neutral-700 px-1.5 py-0.5 text-[10px] text-neutral-300 hover:bg-neutral-800 disabled:opacity-40" title={ui('Auto-pick frames from previous clips')}>
                <Wand2 size={10} className="inline mr-0.5" />{ui('Auto Pick')}
              </button>
              <button type="button" onClick={() => setPickerOpen('ref-image')} className="rounded border border-neutral-700 px-1.5 py-0.5 text-[10px] text-neutral-300 hover:bg-neutral-800">
                <ImagePlus size={10} className="inline mr-0.5" />{ui('Lib')}
              </button>
            </div>
          </div>

          {refImages.length > 0 ? (
            <div className="grid grid-cols-3 gap-1.5">
              {refImages.map((img, i) => (
                <div key={img.id} title={`${img.label}${img.width && img.height ? ` · ${img.width}×${img.height} px` : ''}`} className="group relative overflow-hidden rounded border border-neutral-700 bg-black">
                  <img src={img.previewUrl} alt={img.label} className="h-14 w-full object-cover" />
                  <span className="absolute left-0.5 top-0.5 rounded bg-black/75 px-1 font-mono text-[9px] text-violet-200">#{i + 1}</span>
                  {img.width && img.height && <span className="absolute bottom-0.5 left-0.5 rounded bg-black/75 px-1 font-mono text-[8px] text-neutral-200">{img.width}×{img.height}</span>}
                  <button type="button" aria-label={ui('Remove reference image {0}', i + 1)} onClick={() => setRefImages(old => old.filter(x => x.id !== img.id))} className="absolute right-0.5 top-0.5 rounded bg-black/75 p-0.5 text-neutral-300 hover:text-red-300">
                    <X size={10} />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="rounded border border-dashed border-neutral-800 p-2 text-center text-[10px] text-neutral-500">
              {ui('Scrub timeline and click + Capture or Auto Pick.')}
            </p>
          )}
        </div>
      )}

      {/* REFERENCE VIDEOS CONTEXT */}
      {(mode === 'ref-videos' || mode === 'mixed') && (
        <div data-testid="ai-gen-ref-videos-box" className="space-y-1.5 rounded-lg border border-neutral-800 bg-neutral-950/60 p-2">
          <span className="block text-[11px] font-medium text-neutral-300">{ui('Timeline video clips (')}{selectedVideos.length} {ui('selected)')}</span>
          {timelineVideos.length > 0 ? (
            <div className="max-h-28 space-y-1 overflow-y-auto">
              {timelineVideos.map(v => {
                const picked = selectedVideoIds.includes(v.assetId);
                return (
                  <button
                    key={v.assetId}
                    type="button"
                    aria-pressed={picked}
                    onClick={() => setSelectedVideoIds(old => picked ? old.filter(id => id !== v.assetId) : [...old, v.assetId])}
                    className={`flex w-full items-center justify-between gap-2 rounded-md border px-2 py-1 text-left text-[11px] transition ${picked ? 'border-violet-400 bg-violet-500/20 text-violet-100' : 'border-neutral-800 bg-neutral-900/70 text-neutral-400 hover:text-neutral-200'}`}
                  >
                    <span className="flex min-w-0 items-center gap-1.5 truncate"><Film size={11} className="shrink-0" /><span className="truncate">{v.name}</span></span>
                    <span className="flex shrink-0 items-center gap-1 font-mono text-[10px]">
                      {v.duration.toFixed(1)}{ui('s')}{picked && <Check size={11} className="text-violet-300" />}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="text-[10px] text-neutral-500">{ui('No video clips on timeline yet.')}</p>
          )}
        </div>
      )}

      {/* MODEL, PROMPT & PARAMS */}
      <label className="block space-y-1">
        <span className="text-[11px] font-medium text-neutral-400">{ui('Model')}</span>
        <select aria-label={ui('AI generation model')} className={`${field} w-full`} value={model?.logicalId || ''} onChange={e => setModelId(e.target.value)}>
          {models.map(m => <option key={m.logicalId} value={m.logicalId}>{m.name}</option>)}
        </select>
      </label>

      {!pairMode && model && usesNamedRefTags(model) && (refImages.length > 0 || selectedVideos.length > 0) && (
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-[10px] text-neutral-400">{ui('Insert tag:')}</span>
          {refImages.map((_, i) => (
            <button key={`img-${i}`} type="button" onClick={() => setPrompt(p => `${p}${p && !p.endsWith(' ') ? ' ' : ''}@Image${i + 1} `)} className="rounded border border-violet-500/40 bg-violet-500/15 px-1.5 py-0.5 font-mono text-[10px] text-violet-200 hover:bg-violet-500/25">
              @Image{i + 1}
            </button>
          ))}
          {selectedVideos.map((_, i) => (
            <button key={`vid-${i}`} type="button" onClick={() => setPrompt(p => `${p}${p && !p.endsWith(' ') ? ' ' : ''}@Video${i + 1} `)} className="rounded border border-indigo-500/40 bg-indigo-500/15 px-1.5 py-0.5 font-mono text-[10px] text-indigo-200 hover:bg-indigo-500/25">
              @Video{i + 1}
            </button>
          ))}
        </div>
      )}

      {/* MODEL-SPECIFIC PARAMETERS (same schema as Video Gen) */}
      {extraModelParams.length > 0 && (
        <div className="space-y-1.5 rounded-lg border border-neutral-800 bg-neutral-950/60 p-2">
          <button
            type="button"
            onClick={() => setShowModelParams((v) => !v)}
            aria-expanded={showModelParams}
            className="flex w-full items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-neutral-300 hover:text-white"
          >
            <span>{showModelParams ? '▾' : '▸'} {ui('Model Parameters (')}{extraModelParams.length})</span>
            <span className="font-normal normal-case text-neutral-500">{ui('Same as Video Gen')}</span>
          </button>
          {showModelParams && (
            <div className="space-y-2 pt-1">
              {extraModelParams.map((p) => {
                const val = extraParams[p.key] ?? p.defaultValue ?? '';
                if (p.type === 'boolean') {
                  return (
                    <div key={p.key} className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-neutral-300">{p.name}</span>
                      <ToggleSwitch
                        label={p.name}
                        checked={Boolean(val)}
                        onChange={(checked) => setExtraParams((old) => ({ ...old, [p.key]: checked }))}
                      />
                    </div>
                  );
                }
                if (p.options?.length) {
                  return (
                    <label key={p.key} className="block space-y-0.5 text-[11px]">
                      <span className="text-neutral-400">{p.name}</span>
                      <select
                        className={`${field} w-full`}
                        value={String(val)}
                        onChange={(e) => {
                          const opt = p.options?.find((o) => String(o.value) === e.target.value);
                          setExtraParams((old) => ({ ...old, [p.key]: opt ? opt.value : e.target.value }));
                        }}
                      >
                        {p.options.map((o) => (
                          <option key={String(o.value)} value={String(o.value)}>{ui(o.label)}</option>
                        ))}
                      </select>
                    </label>
                  );
                }
                if (p.type === 'number') {
                  return (
                    <label key={p.key} className="block space-y-0.5 text-[11px]">
                      <span className="text-neutral-400">{p.name}</span>
                      <input
                        type="number"
                        className={`${field} w-full`}
                        min={p.min}
                        max={p.max}
                        step={p.step ?? 1}
                        value={val === '' || val === undefined ? '' : Number(val)}
                        onChange={(e) => setExtraParams((old) => ({ ...old, [p.key]: e.target.value === '' ? '' : Number(e.target.value) }))}
                      />
                    </label>
                  );
                }
                return (
                  <label key={p.key} className="block space-y-0.5 text-[11px]">
                    <span className="text-neutral-400">{p.name}</span>
                    <input
                      type="text"
                      className={`${field} w-full`}
                      placeholder={p.description || ''}
                      value={String(val)}
                      onChange={(e) => setExtraParams((old) => ({ ...old, [p.key]: e.target.value }))}
                    />
                  </label>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* CINEMA TECHNICAL PRESETS */}
      <div className="space-y-1.5 rounded-lg border border-neutral-800 bg-neutral-950/60 p-2">
        <div className="flex items-center justify-between gap-1.5">
          <span className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-neutral-400">
            <Camera size={11} className="text-violet-300" /> {ui('Cinema Presets')}
          </span>
          <div className="flex items-center gap-1">
            {cinemaBadges.length > 0 && (
              <button
                type="button"
                onClick={() => { setCinemaSettings({}); setPromptOverride(null); }}
                className="rounded border border-neutral-700 px-1.5 py-0.5 text-[10px] text-neutral-400 hover:bg-neutral-800 hover:text-neutral-200"
              >
                {ui('Clear')}
              </button>
            )}
            <button
              type="button"
              onClick={() => setCinemaPickerOpen(true)}
              className="rounded border border-violet-500/40 bg-violet-500/15 px-2 py-0.5 text-[10px] font-medium text-violet-200 hover:bg-violet-500/25"
            >
              {cinemaBadges.length ? ui('Edit Lens / Lighting') : ui('+ Lens / Camera / Lighting')}
            </button>
          </div>
        </div>
        {cinemaBadges.length > 0 ? (
          <div className="flex flex-wrap gap-1">
            {cinemaBadges.map((b) => (
              <span key={b.key} className="rounded-md border border-violet-500/30 bg-violet-500/10 px-1.5 py-0.5 text-[10px] text-violet-200">
                {ui(b.label)}
              </span>
            ))}
          </div>
        ) : (
          <p className="text-[10px] text-neutral-500">{ui('Optional: add lens, framing, camera move & lighting into the final prompt.')}</p>
        )}
      </div>

      {/* PROMPT + AI ENHANCER */}
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-1">
          <span className="text-[11px] font-medium text-neutral-400">{ui('Prompt')}</span>
          <div className="flex items-center gap-1">
            <select
              aria-label={ui('Prompt enhancer engine')}
              value={enhanceEngine ?? ''}
              onChange={(e) => setEnhanceEngine(e.target.value as 'kie-deepseek' | 'kie-gemini' | 'local')}
              className="rounded border border-neutral-700 bg-neutral-950 px-1.5 py-0.5 text-[10px] text-neutral-300"
            >
              {!enhanceEngine && <option value="">{ui('Use Settings')}</option>}
              <option value="kie-deepseek">DeepSeek</option>
              <option value="kie-gemini">Gemini Flash</option>
              <option value="local">{ui('Local LLM')}</option>
            </select>
            <button
              type="button"
              disabled={enhancing || !effectivePrompt}
              onClick={() => void runEnhancePrompt()}
              className="inline-flex items-center gap-1 rounded border border-violet-500/50 bg-violet-500/15 px-2 py-0.5 text-[10px] font-medium text-violet-200 hover:bg-violet-500/25 disabled:opacity-40"
              title={ui('Enhance prompt with cinematic detail while preserving @Image/@Video tags')}
            >
              <Wand2 size={10} />
              {enhancing ? ui('Enhancing…') : ui('Enhance')}
            </button>
          </div>
        </div>
        {mode === 'before' ? <>
          <p className="text-[11px] font-medium text-violet-200">{ui('Video motion · earlier still → anchor')}</p>
          {capturedStart && <FramePromptButton projectId={projectId} intent="bridge" label={ui('Draft motion from still')}
            engine={enhanceEngine} direction={prompt} onApply={usePrompt} onSave={savePrompt} applyLabel="Use for video"
            getSource={()=>({image:capturedStart.previewUrl,context:('The current shot is the destination. Move forward into its opening frame.\\n'+getContext()).slice(0,maxFrameContext)})}/>}
        </> :
          <FramePromptButton projectId={projectId} engine={enhanceEngine} direction={prompt}
            intent={mode === 'after' ? 'after' : (pairMode || mode === 'fill-gap' && hasEndFrame) ? 'bridge' : 'describe'}
            disabled={pairMode ? !pair.start : (mode === 'after' || mode === 'fill-gap') && !capturedStart && !startImage.url}
            getSource={framePromptSource} onSave={savePrompt} onApply={usePrompt} applyLabel="Use prompt"/>}
        <textarea ref={motionField}
          aria-label={ui('Timeline generation prompt')}
          rows={3}
          className={`${field} w-full resize-y`}
          placeholder={ui('Describe motion, camera angle, and what happens next at this cut...')}
          value={prompt}
          onChange={(e) => { setPrompt(e.target.value); if (promptOverride !== null) setPromptOverride(null); }}
        />
        {enhanceNotice && (
          <p
            role="status"
            className={`rounded px-2 py-1 text-[10px] ${
              enhanceNotice.kind === 'ok'
                ? 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                : enhanceNotice.kind === 'blocked'
                  ? 'border border-amber-500/30 bg-amber-500/10 text-amber-200'
                  : 'border border-red-500/30 bg-red-500/10 text-red-200'
            }`}
          >
            {enhanceNotice.text}
          </p>
        )}

        {/* FINAL PROMPT PREVIEW */}
        <div className="rounded-lg border border-neutral-800 bg-neutral-950/70 p-2">
          <div className="flex items-center justify-between gap-1">
            <button
              type="button"
              onClick={() => setShowFinalPrompt((v) => !v)}
              aria-expanded={showFinalPrompt}
              className="text-[10px] font-semibold text-neutral-300 hover:text-white"
            >
              {showFinalPrompt ? '▾' : '▸'} {ui('Final Prompt (')}{effectivePrompt.length} {ui('chars)')}{promptOverride !== null ? ' ' + ui('· Enhanced/Edited') : cinemaBadges.length ? ' ' + ui('· +Technical') : ''}
            </button>
            {promptOverride !== null && (
              <button
                type="button"
                onClick={() => { setPromptOverride(null); setEnhanceNotice(null); }}
                className="text-[10px] text-amber-300 hover:text-amber-200"
              >
                {ui('Reset to auto')}
              </button>
            )}
          </div>
          {showFinalPrompt && (
            <textarea
              aria-label={ui('Final compiled prompt')}
              rows={4}
              value={promptOverride ?? compiledFinalPrompt}
              onChange={(e) => setPromptOverride(e.target.value)}
              placeholder={ui('Final prompt sent to the model (combines your prompt + Cinema Presets)...')}
              className={`${field} mt-1.5 w-full resize-y font-mono text-[11px] text-violet-100`}
            />
          )}
        </div>
      </div>

      {cinemaPickerOpen && (
        <CinemaPresetPicker
          initialSettings={cinemaSettings}
          spanSec={Math.max(1, Number(duration) || 5)}
          onClose={() => setCinemaPickerOpen(false)}
          onApplyOverride={(next) => {
            setCinemaSettings(next);
            setPromptOverride(null);
            setShowFinalPrompt(true);
            setCinemaPickerOpen(false);
          }}
          onAddToTimeline={(next) => {
            setCinemaSettings(next);
            setPromptOverride(null);
            setShowFinalPrompt(true);
            setCinemaPickerOpen(false);
          }}
        />
      )}

      <div className="grid grid-cols-2 gap-2">
        {durParam && (
          <label className="space-y-1">
            <span className="text-[10px] text-neutral-400">{ui('Duration (s)')}</span>
            {durParam.options?.length ? (
              <select
                aria-label={ui('Duration')}
                className={`${field} w-full`}
                value={duration}
                onChange={e => {
                  const val = e.target.value;
                  setDuration(val);
                  const n = Number(val);
                  if (Number.isFinite(n) && n > 0) onDurationSecChange?.(n);
                }}
              >
                {durParam.options.map(o => <option key={String(o.value)} value={String(o.value)}>{ui(o.label)}</option>)}
              </select>
            ) : (
              <input
                aria-label={ui('Duration')}
                type="number"
                className={`${field} w-full`}
                min={Math.max(1, durParam.min ?? 2)}
                max={durParam.max ?? 45}
                value={duration}
                onChange={e => {
                  const val = e.target.value;
                  setDuration(val);
                  const n = Number(val);
                  if (Number.isFinite(n) && n > 0) onDurationSecChange?.(n);
                }}
              />
            )}
          </label>
        )}
        {resOptions.length > 0 && (
          <label className="space-y-1">
            <span className="text-[10px] text-neutral-400">{ui('Resolution')}</span>
            <select aria-label={ui('Resolution')} className={`${field} w-full`} value={resolution} onChange={e => {setPreferredResolution(e.target.value);rememberVideoResolution(e.target.value);}}>
              {resOptions.map(o => <option key={String(o.value)} value={String(o.value)}>{ui(o.label)}</option>)}
            </select>
            {preferredResolution && preferredResolution.toLowerCase()!==resolution.toLowerCase() &&
              <span className="block text-[10px] text-amber-200">{preferredResolution} {ui('unavailable on this model. Using')} {resolution}.</span>}
          </label>
        )}
      </div>

      {ratioParam&&ratioChoice&&<label className="block space-y-1 text-xs text-neutral-300">
        <span>{ui('Generation aspect ratio')}</span>
        <select className={field+' w-full'} value={extraParams[ratioParam.key]===undefined?'__project':String(extraParams[ratioParam.key])} onChange={e=>setExtraParams(prev=>{
          const next={...prev};if(e.target.value==='__project')delete next[ratioParam.key];else next[ratioParam.key]=e.target.value;return next;
        })}>
          <option value="__project">{ui('Match project ·')} {String(ratioChoice.value)}</option>
          {ratioParam.options?.map(o=><option key={String(o.value)} value={String(o.value)}>{o.label?ui(o.label):String(o.value)}</option>)}
        </select>
        {!ratioChoice.matchesProject&&<span className="block text-[10px] text-amber-200">{ui('Project')} {projectRatioLabel(sequence.ratio)} {ui('· Model')} {String(ratioChoice.value)||ui('default')}{ui('. Generated footage will be fitted to the project.')}</span>}
      </label>}
      {model && supportsAudioToggle(model) && (
        <div className="flex items-center justify-between text-[11px] text-neutral-300">
          <span>{ui('Generate audio')}</span>
          <ToggleSwitch label={ui('Generate audio')} checked={audioEnabled} onChange={setAudioEnabled} />
        </div>
      )}

      {error && <p role="alert" className="rounded bg-red-500/10 p-1.5 text-[11px] text-red-300">{ui(error)}</p>}

      {previewApiPayload && (
        <div className="space-y-1 rounded-lg border border-neutral-800 bg-neutral-950/70 p-2">
          <button
            type="button"
            data-testid="timeline-gen-inspect-payload"
            onClick={() => setShowPayloadJson(v => !v)}
            className="flex w-full items-center justify-between text-[10px] font-medium text-neutral-300 hover:text-white"
          >
            <span>{ui('Inspect Exact API Payload (JSON)')}</span>
            <span className="font-mono text-[9px] text-violet-300">{showPayloadJson ? ui('Hide') : ui('Show')}</span>
          </button>
          {showPayloadJson && (
            <pre
              data-testid="timeline-gen-payload-json"
              className="studio-scroll max-h-48 overflow-auto rounded border border-neutral-800 bg-black/70 p-2 font-mono text-[10px] leading-relaxed text-emerald-200 whitespace-pre-wrap break-all"
            >
              {JSON.stringify(previewApiPayload, null, 2)}
            </pre>
          )}
        </div>
      )}

      <button
        type="button"
        data-testid="timeline-gen-submit"
        disabled={submitDisabled}
        onClick={() => void submit()}
        className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-violet-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-violet-500 disabled:opacity-40"
      >
        <Sparkles size={13} />
        {submitting
          ? ui('Submitting…')
          : capturing
            ? ui('Capturing frame…')
            : side ? (side === 'before' ? ui('Generate Before video') : ui('Generate After video'))
            : pairMode ? ui('Generate Start + End ·') + ' ' + (autoInsert ? (pairTarget??ui('Track limit')) : ui('Library')) + ' ' + ui('at') + ' ' + timelineTimecode(anchorTime, sequence.fps)
            : mode === 'fill-gap'
              ? hasEndFrame
                ? ui('Fill Gap (Start → End) at {0}', timelineTimecode(gapResolved.gapStart, sequence.fps))
                : ui('Continue from Last Frame at {0}', timelineTimecode(gapResolved.gapStart, sequence.fps))
              : ui('Generate at {0}', timelineTimecode(anchorTime, sequence.fps))}
      </button>

      {previewCost && (
        <p className="text-center text-[10px] text-neutral-400">
          {previewCost.credits != null ? ui('Estimated ~{0} credits', previewCost.credits) : ui('Check Activity for final credit charge')}
        </p>
      )}

      {/* JOB QUEUE */}
      {jobs.length > 0 && (
        <div className="space-y-1.5 border-t border-neutral-800 pt-2">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400">{ui('Timeline Generations (')}{jobs.length})</p>
          {jobs.map(j => (
            <div key={j.requestId} data-testid="timeline-gen-job-card" className="space-y-1 rounded-lg border border-neutral-800 bg-neutral-950/80 p-2">
              <div className="flex items-center justify-between gap-1">
                <span className="truncate font-medium text-neutral-200">{j.modelName}</span>
                <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                  j.status === 'inserted' ? 'bg-emerald-500/20 text-emerald-300'
                    : j.status === 'ready' ? 'bg-violet-500/20 text-violet-200'
                      : j.status === 'failed' ? 'bg-red-500/20 text-red-300'
                        : 'bg-amber-500/20 text-amber-200'
                }`}>
                  {j.status === 'generating' ? ui('Generating…') : j.status === 'inserted' ? ui('Inserted ✓') : j.status === 'ready' ? ui('Ready') : ui('Failed')}
                </span>
              </div>
              <div className="flex items-center justify-between text-[10px] text-neutral-400">
                <span>{j.adjacent ? (j.adjacent.side === 'before' ? ui('Before') : ui('After')) : ui('At')} {timelineTimecode(j.anchorTime, sequence.fps)} · {j.targetTrack}</span>
                <div className="flex items-center gap-1">
                  <button type="button" onClick={() => onSeek(j.anchorTime)} className="hover:text-white"><Play size={10} className="inline mr-0.5" />{ui('Go')}</button>
                  {!j.adjacent && !j.framePair && (j.status === 'ready' || j.status === 'inserted') && j.assetId && (
                    <>
                      <button type="button" onClick={() => onInsertJob(j.requestId, 'V1')} className="text-violet-300 hover:text-violet-200">+V1</button>
                      <button type="button" onClick={() => onInsertJob(j.requestId, 'V2')} className="text-indigo-300 hover:text-indigo-200">+V2</button>
                    </>
                  )}
                  <button type="button" onClick={() => onDismissJob(j.requestId)} aria-label={ui('Dismiss job')} className="text-neutral-500 hover:text-white"><Plus className="rotate-45" size={11} /></button>
                </div>
              </div>
              {j.framePair && j.assetId && <div className="flex flex-wrap items-center gap-1">
                <button type="button" className={btn} onClick={() => setPreviewJob(j)}>{ui('Preview')}</button>
                {j.status === 'ready' && pairActions(j)}
              </div>}
              {j !== latestStill && resultActions(j)}
              {j.prompt && (
                <p className="line-clamp-2 rounded bg-neutral-900/80 px-1.5 py-1 font-mono text-[10px] text-neutral-300" title={j.prompt}>
                  {j.prompt}
                </p>
              )}
              {j.error && <p className="text-[10px] text-red-300">{j.error}</p>}
            </div>
          ))}
        </div>
      )}

      {previewAsset && <AssetPreviewModal asset={previewAsset} projectId={projectId} onClose={() => setPreviewJob(undefined)}
        originLabel="Project Library" framePrompt={{onSave:savePrompt}} renderActions={() => resultActions(previewJob,true)}/>}
      {pickerOpen && (
        <MediaSourcePicker
          projectId={projectId}
          title={pickerOpen === 'start-frame' ? ui('Pick start frame image') : pickerOpen === 'end-frame' ? ui('Pick end frame image') : ui('Add reference image')}
          kind="image"
          onClose={() => setPickerOpen(false)}
          onChoose={url => {
            const entry: CapturedRefFrame = { id: createLocalId(), url, previewUrl: url, label: 'Library image' };
            if (pickerOpen === 'start-frame') setCapturedStart(entry);
            else if (pickerOpen === 'end-frame') setCapturedEnd(entry);
            else setRefImages(old => [...old.slice(-9), entry]);
            setPickerOpen(false);
          }}
        />
      )}
    </aside>
  );
}
