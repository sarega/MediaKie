import {generationRatioChoice} from './generationRatio';
import type { GenerationLog } from '../types';
import { SUPPORTED_MODELS } from '../types';
import type { ProductionAsset, ProductionSequence, SequenceClip } from './assets';
import {
  audioTrackIndex,
  isTrackLocked,
  overlayTrackIndex,
  sequenceLayout,
  videoTrackKey,
} from './sequence';

export type ExtendMode = 'native' | 'bridge';

export interface NativeExtendCandidate {
  modelId: 'grok-imagine/video-extend' | 'veo/extend' | 'google/gemini-omni-flash-1-2-extend';
  label: string;
  sourceTaskId: string;
}

export interface ExtendContext {
  clip: SequenceClip;
  clipIndex: number;
  isV1: boolean;
  asset: ProductionAsset;
  sourceLog?: GenerationLog;
  sourcePrompt: string;
  sourceModelId: string;
  sourceTaskId: string;
  /** Timestamp inside source video to grab the tail frame from (just before clip.end). */
  tailSourceTime: number;
  /** Next V1 clip immediately following this clip (if any). */
  nextClip?: SequenceClip;
  nextAsset?: ProductionAsset;
  nextLog?: GenerationLog;
  nextPrompt: string;
  nextHeadSourceTime: number;
  nativeCandidate: NativeExtendCandidate | null;
}

export const BRIDGE_EXTEND_MODEL_IDS = [
  'bytedance/seedance-2-6-flash',
  'bytedance/seedance-2-fast',
  'bytedance/seedance-2-6',
  'kling-4.5-preview/image-to-video',
  'wan/3-0-video',
  'happywan/video',
  'pixverse-v7/image-to-video',
] as const;

export function getBridgeExtendModels() {
  return BRIDGE_EXTEND_MODEL_IDS
    .map((id) => SUPPORTED_MODELS.find((m) => m.id === id))
    .filter((m): m is NonNullable<typeof m> => Boolean(m));
}

export function detectNativeExtendCandidate(
  modelId?: string,
  providerTaskId?: string,
): NativeExtendCandidate | null {
  const taskId = String(providerTaskId || '').trim();
  const id = String(modelId || '').toLowerCase();
  if (!taskId || !id) return null;
  if (id.startsWith('grok-imagine/')) {
    return { modelId: 'grok-imagine/video-extend', label: 'Grok Video Extend (Native)', sourceTaskId: taskId };
  }
  if (id.startsWith('veo')) {
    return { modelId: 'veo/extend', label: 'Veo 3.1 Extend (Native)', sourceTaskId: taskId };
  }
  if (id.startsWith('google/gemini-omni-flash-1-2')) {
    return { modelId: 'google/gemini-omni-flash-1-2-extend', label: 'Gemini Omni 1.2 Extend (Native)', sourceTaskId: taskId };
  }
  return null;
}

export function inspectExtendContext(
  sequence: ProductionSequence,
  clipId: string,
  assets: ProductionAsset[],
  logs: GenerationLog[],
): ExtendContext | null {
  const v1Index = sequence.clips.findIndex((c) => c.id === clipId);
  const overlayClip = v1Index < 0 ? (sequence.overlays || []).find((o) => o.id === clipId) : undefined;
  const clip = v1Index >= 0 ? sequence.clips[v1Index] : overlayClip;
  if (!clip) return null;
  const asset = assets.find((a) => a.id === clip.assetId);
  if (!asset || asset.kind !== 'video') return null;

  const findLog = (a?: ProductionAsset) => {
    if (!a) return undefined;
    if (a.generationLogId) {
      const byId = logs.find((l) => l.id === a.generationLogId);
      if (byId) return byId;
    }
    return logs.find((l) => l.mediaUrl === a.url || l.mediaUrls?.includes(a.url));
  };

  const sourceLog = findLog(asset);
  const sourcePrompt = (sourceLog?.prompt || '').trim();
  const sourceModelId = sourceLog?.modelId || '';
  const sourceTaskId = sourceLog?.providerTaskId || '';

  const nextClip = v1Index >= 0 && v1Index + 1 < sequence.clips.length ? sequence.clips[v1Index + 1] : undefined;
  const nextAsset = nextClip ? assets.find((a) => a.id === nextClip.assetId && a.kind === 'video') : undefined;
  const nextLog = findLog(nextAsset);
  const nextPrompt = (nextLog?.prompt || '').trim();

  const fps = sequence.fps || 24;
  const tailSourceTime = Math.max(clip.start, clip.end - 1 / fps);
  const nextHeadSourceTime = nextClip ? Math.max(0, nextClip.start) : 0;

  return {
    clip,
    clipIndex: v1Index,
    isV1: v1Index >= 0,
    asset,
    sourceLog,
    sourcePrompt,
    sourceModelId,
    sourceTaskId,
    tailSourceTime,
    nextClip,
    nextAsset,
    nextLog,
    nextPrompt,
    nextHeadSourceTime,
    nativeCandidate: detectNativeExtendCandidate(sourceModelId, sourceTaskId),
  };
}

export function buildDefaultExtendPrompt(ctx: ExtendContext, bridgeToNext: boolean): string {
  const prev = ctx.sourcePrompt;
  const next = ctx.nextPrompt;
  if (bridgeToNext && ctx.nextAsset) {
    if (prev && next) {
      return `Seamless continuous shot extending from the previous action (${prev}) and smoothly transitioning into the next beat (${next}). Maintain identical subject identity, lighting, camera momentum, and lens depth.`;
    }
    if (prev) {
      return `Seamless continuation of: ${prev}. Smoothly bridge motion and camera trajectory into the target end frame while keeping consistent lighting and character identity.`;
    }
    return 'Seamless continuous camera and subject motion bridging smoothly from the opening frame into the target ending frame with consistent lighting and natural pacing.';
  }
  if (prev) {
    return `Seamless natural continuation of: ${prev}. Continue the ongoing motion, camera movement, lighting, and atmosphere smoothly without any cut or abrupt reset.`;
  }
  return 'Continue the exact scene, subject motion, camera momentum, and lighting smoothly and naturally without any cut.';
}

export interface ExtendRequestOptions {
  mode: ExtendMode;
  ctx: ExtendContext;
  prompt: string;
  durationSec: number;
  ratio: string;
  bridgeModelId: string;
  firstFrameUrl?: string;
  lastFrameUrl?: string;
  bridgeToNext?: boolean;
  resolution?: string;
}

export function buildExtendGenerationPayload(opts: ExtendRequestOptions): {
  modelId: string;
  prompt: string;
  settings: Record<string, unknown>;
} {
  const cleanPrompt = opts.prompt.trim() || buildDefaultExtendPrompt(opts.ctx, Boolean(opts.bridgeToNext));

  if (opts.mode === 'native' && opts.ctx.nativeCandidate) {
    const candidate = opts.ctx.nativeCandidate;
    if (candidate.modelId === 'grok-imagine/video-extend') {
      const extendTimes = opts.durationSec >= 8 ? '10' : '6';
      const extendAt = Math.max(2, Number(opts.ctx.tailSourceTime.toFixed(1)));
      const sourceRes = String(opts.ctx.sourceLog?.settingsSnapshot?.resolution || '480p').toLowerCase() === '720p' ? '720p' : '480p';
      return {
        modelId: candidate.modelId,
        prompt: cleanPrompt,
        settings: {
          task_id: candidate.sourceTaskId,
          extend_at: extendAt,
          extend_times: extendTimes,
          resolution: sourceRes,
        },
      };
    }
    if (candidate.modelId === 'veo/extend') {
      return {
        modelId: candidate.modelId,
        prompt: cleanPrompt,
        settings: {
          taskId: candidate.sourceTaskId,
          model: 'lite',
        },
      };
    }
    return {
      modelId: candidate.modelId,
      prompt: cleanPrompt,
      settings: {
        task_id: candidate.sourceTaskId,
        duration: Math.max(3, Math.min(10, Math.round(opts.durationSec))),
      },
    };
  }

  const modelId = opts.bridgeModelId || BRIDGE_EXTEND_MODEL_IDS[0];
  const settings: Record<string, unknown> = {
    duration: Math.max(3, Math.min(15, Math.round(opts.durationSec))),
  };
  if (opts.firstFrameUrl) settings.first_frame_url = opts.firstFrameUrl;
  if (opts.bridgeToNext && opts.lastFrameUrl) settings.last_frame_url = opts.lastFrameUrl;
  const model=SUPPORTED_MODELS.find(m=>m.id===modelId&&m.category==='image-to-video')??SUPPORTED_MODELS.find(m=>m.id===modelId);
  const choice=generationRatioChoice(model?.params,opts.ratio,!!opts.firstFrameUrl);
  if(choice)settings[choice.key]=choice.value;
  if (opts.resolution) settings.resolution = opts.resolution;
  if (modelId === 'happywan/video') {
    settings.reference_task_type = 'extend';
  }
  return { modelId, prompt: cleanPrompt, settings };
}

export interface InsertExtendedResult {
  sequence: ProductionSequence;
  insertedClipId: string;
  insertAtSec: number;
  insertedDuration: number;
  movedDownstream: number;
}

/**
 * Inserts a newly extended video clip immediately after `sourceClipId` on V1
 * and ripples downstream unlocked overlays/audio/titles/adjustments by the
 * inserted clip's duration so nothing goes out of sync.
 */
export function insertExtendedClipAfter(
  sequence: ProductionSequence,
  sourceClipId: string,
  newAsset: ProductionAsset,
  opts?: { durationSec?: number; ripple?: boolean },
): InsertExtendedResult {
  const fps = sequence.fps || 24;
  const ripple = opts?.ripple !== false;
  const sourceIdx = sequence.clips.findIndex((c) => c.id === sourceClipId);
  const layout = sequenceLayout(sequence.clips, fps);
  const rawDur = Number(opts?.durationSec ?? newAsset.metadata?.duration ?? 5);
  const safeDur = Math.max(1 / fps, Math.round(rawDur * fps) / fps);
  const insertedClipId = `ext_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const newClip: SequenceClip = {
    id: insertedClipId,
    assetId: newAsset.id,
    start: 0,
    end: safeDur,
    volume: 1,
    speed: 1,
    matchPrevious: false,
  };

  if (sourceIdx < 0) {
    return {
      sequence: { ...sequence, clips: [...sequence.clips, newClip] },
      insertedClipId,
      insertAtSec: layout.length ? layout[layout.length - 1].offset + layout[layout.length - 1].duration : 0,
      insertedDuration: safeDur,
      movedDownstream: 0,
    };
  }

  const insertAtSec = layout[sourceIdx].offset + layout[sourceIdx].duration;
  const eps = 0.5 / fps;
  let movedDownstream = 0;

  const nextClips: SequenceClip[] = [];
  sequence.clips.forEach((c, idx) => {
    if (idx === sourceIdx) {
      nextClips.push(c, newClip);
    } else if (ripple && idx > sourceIdx && typeof c.offset === 'number' && !c.locked && !isTrackLocked('V1', sequence.trackStates)) {
      movedDownstream++;
      nextClips.push({ ...c, offset: Math.round((c.offset + safeDur) * fps) / fps });
    } else {
      nextClips.push(c);
    }
  });

  if (!ripple) {
    return {
      sequence: { ...sequence, clips: nextClips },
      insertedClipId,
      insertAtSec,
      insertedDuration: safeDur,
      movedDownstream,
    };
  }

  const nextOverlays = (sequence.overlays || []).map((o) => {
    if (o.offset < insertAtSec - eps) return o;
    const key = videoTrackKey(overlayTrackIndex(o));
    if (o.locked || isTrackLocked(key, sequence.trackStates)) return o;
    movedDownstream++;
    return { ...o, offset: Math.round((o.offset + safeDur) * fps) / fps };
  });

  const nextAudio = sequence.audio.map((a) => {
    if (a.cue || a.offset < insertAtSec - eps) return a;
    const key = `A${audioTrackIndex(a) + 1}`;
    if (a.locked || isTrackLocked(key, sequence.trackStates)) return a;
    movedDownstream++;
    return { ...a, offset: Math.round((a.offset + safeDur) * fps) / fps };
  });

  const nextTitles = (sequence.titles || []).map((t) => {
    if (t.offset < insertAtSec - eps || isTrackLocked('T1', sequence.trackStates)) return t;
    movedDownstream++;
    return { ...t, offset: Math.round((t.offset + safeDur) * fps) / fps };
  });

  const nextAdjustments = (sequence.adjustments || []).map((adj) => {
    if (adj.offset < insertAtSec - eps || adj.locked || isTrackLocked('ADJ', sequence.trackStates)) return adj;
    movedDownstream++;
    return { ...adj, offset: Math.round((adj.offset + safeDur) * fps) / fps };
  });

  return {
    sequence: {
      ...sequence,
      clips: nextClips,
      overlays: nextOverlays,
      audio: nextAudio,
      ...(sequence.titles ? { titles: nextTitles } : {}),
      ...(sequence.adjustments ? { adjustments: nextAdjustments } : {}),
    },
    insertedClipId,
    insertAtSec,
    insertedDuration: safeDur,
    movedDownstream,
  };
}
