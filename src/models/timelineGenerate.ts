import {generationRatioChoice,generationRatioParam} from './generationRatio';
import {projectDimensions} from './projectFormat';
import {gapFrameKeys} from './gapFrameBinding';
import {compSequence, insertFinalVideo, placeFreeVideo} from './takeStack';
import {isShootingTarget} from './videoTracks';
import {shotSequence} from './soundPlan';
import { createLocalId } from '../lib/localId';
import type { AIModel } from '../types';
import type { ProductionAsset, ProductionStudio, SequenceClip, SequenceOverlay } from './assets';
import type { RegistryModel } from './registry';
import { modelIsEnabled } from './modelManager';
import { clipDuration, clipSourceTime, sequenceGaps, sequenceLayout, type TimelineGap } from './sequence';

export type TimelineGenMode = 'start-frame' | 'start-end' | 'fill-gap' | 'ref-images' | 'ref-videos' | 'mixed';
export type TimelineGenTarget = string;

export interface CapturedRefFrame {
  id: string;
  url: string;
  previewUrl: string;
  label: string;
  timelineTime?: number;
  width?: number;
  height?: number;
}

export interface TimelineVideoRef {
  assetId: string;
  url: string;
  name: string;
  duration: number;
}

export interface TimelineGenJob {
  newTrack?:boolean;
  framePair?: { sequenceId: string; fps: number; ratio: string; frameSize?: string };
  adjacent?: import('./adjacentShot').AdjacentTarget;
  insertedId?: string;
  requestId: string;
  anchorTime: number;
  targetTrack: TimelineGenTarget;
  mode: TimelineGenMode;
  modelId: string;
  modelName: string;
  prompt: string;
  durationHint: number;
  autoInsert: boolean;
  gapStart?: number;
  gapEnd?: number;
  status: 'generating' | 'ready' | 'inserted' | 'failed';
  assetId?: string;
  error?: string;
}

export interface ResolvedTimelineFrame {
  clip: SequenceClip | SequenceOverlay;
  asset: ProductionAsset;
  sourceTime: number;
  timelineTime: number;
  label: string;
}

export interface ResolvedGapFrames {
  gap: TimelineGap | null;
  startFrame: ResolvedTimelineFrame | null;
  endFrame: ResolvedTimelineFrame | null;
  gapStart: number;
  gapEnd?: number;
  gapDuration: number;
}

// Resolve on the same flattened frame grid as preview and export, but retain
// the original clip identity for the editor, including after a split.
export function compFrame(q:ProductionStudio['sequence'],clip:SequenceClip,relative:number){
 const layout=sequenceLayout(compSequence(shotSequence(q,clip)).clips,q.fps);
 const frame=Math.max(0,Math.floor(relative*q.fps+1e-6));
 const selected=layout.find(x=>frame<Math.round((x.offset+x.duration)*q.fps))??layout.at(-1);
 if(!selected)return;
 return {assetId:selected.clip.assetId, sourceTime:clipSourceTime(selected.clip,frame/q.fps-selected.offset,q.fps)};
}
export function resolveGapFrames(
  sequence: ProductionStudio['sequence'],
  assets: ProductionAsset[],
  playhead: number,
  explicitGap?: TimelineGap | null,
): ResolvedGapFrames {
  const fps = Math.max(1, sequence.fps || 24);
  const eps = 0.5 / fps;
  const layout = sequenceLayout(sequence.clips, fps).filter(item => item.duration > 0);
  const gaps = sequenceGaps(sequence.clips, fps);
  const activeGap = explicitGap
    ? gaps.find(g => g.id === explicitGap.id) || explicitGap
    : gaps.find(g => playhead >= g.start - eps && playhead <= g.end + eps) || null;

  const toFrame = (clip: SequenceClip, offset: number, dur: number, atEnd: boolean): ResolvedTimelineFrame | null => {
    const rel = atEnd ? Math.max(0, dur - 1 / fps) : 0;
    const pos=compFrame(sequence,clip,rel);
    const asset = assets.find(a=>a.id===pos?.assetId);
    if (!asset || (asset.kind !== 'video' && asset.kind !== 'image')) return null;
    const sourceTime=asset.kind==='image'?0:pos.sourceTime;
    return {
      clip,
      asset,
      sourceTime,
      timelineTime: offset + rel,
      label: `${asset.name} · ${atEnd ? 'End frame' : 'Start frame'}`,
    };
  };

  if (activeGap) {
    const beforeItem = layout.find(l => l.clip.id === activeGap.beforeClip.id);
    const afterItem = layout.find(l => l.clip.id === activeGap.afterClip.id);
    return {
      gap: activeGap,
      startFrame: beforeItem ? toFrame(beforeItem.clip, beforeItem.offset, beforeItem.duration, true) : null,
      endFrame: afterItem ? toFrame(afterItem.clip, afterItem.offset, afterItem.duration, false) : null,
      gapStart: activeGap.start,
      gapEnd: activeGap.end,
      gapDuration: activeGap.duration,
    };
  }

  // Fallback: if playhead sits at or between two clips on V1
  const beforeItem = [...layout].reverse().find(item => item.offset + item.duration <= playhead + eps)
    || layout.find(item => playhead >= item.offset - eps && playhead < item.offset + item.duration - eps);
  const afterItem = beforeItem
    ? layout.find(item => item.offset >= beforeItem.offset + beforeItem.duration - eps && item.clip.id !== beforeItem.clip.id)
    : layout[0];
  return {
    gap: null,
    startFrame: beforeItem ? toFrame(beforeItem.clip, beforeItem.offset, beforeItem.duration, true) : null,
    endFrame: afterItem ? toFrame(afterItem.clip, afterItem.offset, afterItem.duration, false) : null,
    gapStart: beforeItem ? beforeItem.offset + beforeItem.duration : Math.max(0, playhead),
    gapEnd: afterItem ? afterItem.offset : undefined,
    gapDuration: beforeItem && afterItem ? Math.max(0, afterItem.offset - (beforeItem.offset + beforeItem.duration)) : 0,
  };
}

export function resolveTimelineFrameAt(
  sequence: ProductionStudio['sequence'],
  assets: ProductionAsset[],
  playhead: number,
  bias: 'before' | 'after' = 'before',
): ResolvedTimelineFrame | null {
  const fps = Math.max(1, sequence.fps || 24);
  const eps = 0.5 / fps;
  const raw = Math.max(0, Number.isFinite(playhead) ? playhead : 0);
  const layout = sequenceLayout(sequence.clips, fps).filter(item => item.duration > 0);
  if (layout.length) {
    const t = bias === 'before' ? Math.max(0, raw - eps) : raw + eps;
    let chosen = layout.find(item => t >= item.offset - 1e-6 && t < item.offset + item.duration - 1e-6);
    if (!chosen && bias === 'before') {
      chosen = [...layout].reverse().find(item => item.offset <= raw + eps) || layout[0];
    }
    if (!chosen && bias === 'after') {
      chosen = layout.find(item => item.offset >= raw - eps) || layout.at(-1);
    }
    if (chosen) {
      const pos = compFrame(sequence, chosen.clip, Math.max(0, Math.min(chosen.duration - 1 / fps, t - chosen.offset)));
      const asset = assets.find(a => a.id === pos?.assetId);
      if (asset && (asset.kind === 'video' || asset.kind === 'image')) {
        const clampedT = Math.max(chosen.offset, Math.min(chosen.offset + chosen.duration, t));
        const sourceTime = asset.kind === 'image' ? 0 : pos.sourceTime;
        return { clip: chosen.clip, asset, sourceTime, timelineTime: clampedT, label: `${asset.name} · V1` };
      }
    }
  }
  const overlays = (sequence.overlays || []).filter(ov => {
    const d = clipDuration(ov, fps);
    return raw >= ov.offset - eps && raw <= ov.offset + d + eps;
  });
  for (const ov of overlays) {
    const d = clipDuration(ov, fps);
    const local = Math.max(0, Math.min(d - 1 / fps, raw - ov.offset));
    const pos = compFrame(sequence, ov, local);
    const asset = assets.find(a => a.id === pos?.assetId);
    if (!asset || (asset.kind !== 'video' && asset.kind !== 'image')) continue;
    return {
      clip: ov,
      asset,
      sourceTime: asset.kind === 'image' ? 0 : pos.sourceTime,
      timelineTime: raw,
      label: `${asset.name} · V2`,
    };
  }
  return null;
}

export function autoPickTimelineFrames(
  sequence: ProductionStudio['sequence'],
  assets: ProductionAsset[],
  playhead: number,
  maxCount = 3,
): { asset: ProductionAsset; sourceTime: number; timelineTime: number; label: string; flipX?: boolean; flipY?: boolean }[] {
  const fps = Math.max(1, sequence.fps || 24);
  const layout = sequenceLayout(sequence.clips, fps).filter(item => item.duration > 0);
  if (!layout.length) return [];
  const tLimit = Math.max(0, Number.isFinite(playhead) ? playhead : 0);
  const results: { asset: ProductionAsset; sourceTime: number; timelineTime: number; label: string; flipX?: boolean; flipY?: boolean }[] = [];
  const seen = new Set<string>();
  const addFrom = (item: (typeof layout)[number], relTime: number) => {
    const clampedRel = Math.max(0, Math.min(Math.max(0, item.duration - 1 / fps), relTime));
    const pos = compFrame(sequence, item.clip, clampedRel);
    const asset = assets.find(a => a.id === pos?.assetId);
    if (!asset || (asset.kind !== 'video' && asset.kind !== 'image')) return;
    const sourceTime = asset.kind === 'image' ? 0 : pos.sourceTime;
    const key = `${asset.id}:${Math.round(sourceTime * 10)}`;
    if (seen.has(key)) return;
    seen.add(key);
    results.push({
      asset,
      sourceTime,
      timelineTime: item.offset + clampedRel,
      label: asset.name,
      flipX: item.clip.flipX,
      flipY: item.clip.flipY,
    });
  };

  const candidates = layout.filter(item => item.offset <= tLimit + 1e-6);
  const active = candidates.at(-1) || layout[0];
  addFrom(active, tLimit <= active.offset ? 0 : tLimit - active.offset - 0.5 / fps);
  if (results.length < maxCount) addFrom(active, active.duration * 0.5);
  for (let i = candidates.length - 2; i >= 0 && results.length < maxCount; i--) {
    addFrom(candidates[i], candidates[i].duration * 0.5);
  }
  return results.slice(0, maxCount);
}

export async function captureFullResFrame(
  projectId: string,
  asset: ProductionAsset,
  sourceTime: number,
  flip?: { flipX?: boolean; flipY?: boolean },
): Promise<{ url: string; previewUrl: string; width?: number; height?: number }> {
  const needsFlip = Boolean(flip?.flipX || flip?.flipY);
  if (asset.kind === 'image' && !needsFlip) {
    return {
      url: asset.url,
      previewUrl: asset.url,
      width: asset.metadata?.width,
      height: asset.metadata?.height,
    };
  }

  // Primary path for local video assets: exact server-side FFmpeg lossless full-resolution PNG extraction.
  if (asset.kind === 'video' && asset.url.startsWith('/') && typeof fetch === 'function') {
    const safeTime = Math.max(0, Number.isFinite(sourceTime) ? sourceTime : 0);
    const assetDur = asset.metadata?.duration;
    const isExactTail = Boolean(assetDur && assetDur > 0.2 && safeTime >= assetDur - 0.08);
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/capture-frame`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: asset.url,
          time: safeTime,
          flipX: Boolean(flip?.flipX),
          flipY: Boolean(flip?.flipY),
          lastFrame: isExactTail,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.url) {
          return { url: data.url as string, previewUrl: data.url as string, width: data.width, height: data.height };
        }
      }
    } catch { /* fall back to hardened DOM decoder below if backend route unavailable */ }
  }

  const { blob, dataUrl, width, height } = await new Promise<{ blob: Blob; dataUrl: string; width: number; height: number }>((resolve, reject) => {
    const cap = (w: number, h: number, draw: (ctx: CanvasRenderingContext2D, tw: number, th: number) => void) => {
      const scale = Math.min(1, 3840 / Math.max(w, h, 1));
      const cw = Math.max(2, Math.round(w * scale));
      const ch = Math.max(2, Math.round(h * scale));
      const canvas = document.createElement('canvas');
      canvas.width = cw;
      canvas.height = ch;
      const ctx = canvas.getContext('2d');
      if (!ctx) { reject(new Error('Canvas unavailable')); return; }
      ctx.save();
      ctx.translate(cw / 2, ch / 2);
      ctx.scale(flip?.flipX ? -1 : 1, flip?.flipY ? -1 : 1);
      draw(ctx, cw, ch);
      ctx.restore();
      const urlOut = canvas.toDataURL('image/png');
      canvas.toBlob(b => {
        if (!b) reject(new Error('Frame capture failed'));
        else resolve({ blob: b, dataUrl: urlOut, width: cw, height: ch });
      }, 'image/png');
    };

    if (asset.kind === 'image') {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => cap(img.naturalWidth, img.naturalHeight, (ctx, cw, ch) => ctx.drawImage(img, -cw / 2, -ch / 2, cw, ch));
      img.onerror = () => reject(new Error('Unable to read source image'));
      img.src = asset.url;
      return;
    }

    const vid = document.createElement('video');
    vid.crossOrigin = 'anonymous';
    vid.muted = true;
    vid.playsInline = true;
    vid.preload = 'auto';
    vid.style.cssText = 'position:fixed;left:-9999px;top:-9999px;width:2px;height:2px;opacity:0.01;pointer-events:none;';
    document.body?.append(vid);
    let done = false;
    const cleanup = () => {
      done = true;
      clearTimeout(timer);
      vid.onloadeddata = null;
      vid.onseeked = null;
      vid.oncanplay = null;
      vid.onerror = null;
      vid.removeAttribute('src');
      vid.load();
      vid.remove();
    };
    const timer = setTimeout(() => { if (!done) { cleanup(); reject(new Error('Video frame capture timed out')); } }, 12000);
    const drawAfterPaint = () => {
      const present = () => {
        if (done) return;
        const vw = vid.videoWidth, vh = vid.videoHeight;
        if (!vw || !vh) { cleanup(); reject(new Error('Video frame dimensions unavailable')); return; }
        cap(vw, vh, (ctx, cw, ch) => ctx.drawImage(vid, -cw / 2, -ch / 2, cw, ch));
        cleanup();
      };
      const waitReady = () => {
        if (done) return;
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => requestAnimationFrame(present));
        else present();
      };
      if (vid.readyState >= 2) waitReady();
      else vid.oncanplay = waitReady;
    };
    vid.onerror = () => { if (!done) { cleanup(); reject(new Error('Cannot decode video frame')); } };
    vid.onloadeddata = () => {
      if (done) return;
      const maxT = Number.isFinite(vid.duration) ? Math.max(0, vid.duration - 0.04) : sourceTime;
      const target = Math.max(0, Math.min(maxT, sourceTime));
      if (Math.abs(vid.currentTime - target) <= 0.001) {
        drawAfterPaint();
      } else {
        vid.onseeked = drawAfterPaint;
        vid.currentTime = target;
      }
    };
    vid.src = asset.url;
  });

  if (typeof fetch === 'function') {
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/generation-reference`, {
        method: 'POST',
        headers: { 'Content-Type': 'image/png' },
        body: blob,
      });
      if (res.ok) {
        const uploaded = await res.json();
        if (uploaded?.url) return { url: uploaded.url as string, previewUrl: dataUrl, width, height };
      }
    } catch { /* fallback to dataUrl in standalone unit environments */ }
  }
  return { url: dataUrl, previewUrl: dataUrl, width, height };
}

const EXCLUDED_MODEL_IDS = new Set([
  'video/upscale', 'grok-imagine/video-upscale', 'grok-imagine/video-extend',
  'veo/extend', 'veo/get-1080p-video', 'veo/get-4k-video',
  'bytedance/seedance-2-5-draft', 'kling-4.5-preview/draft-to-video',
  'google/gemini-omni-flash-1-2-extend',
  'omnihuman-1-5', 'omnihuman-2-0', 'longcat/avatar-1-6',
  'kling/ai-avatar-pro', 'kling/ai-avatar-standard',
  'ltx/2-5-fast-audio-to-video', 'volcengine-video-to-video-lip-sync',
]);

const PURE_REF_ONLY_IDS = new Set([
  'pixverse-v7/reference-to-video', 'magi-2/reference-to-video',
  'kling-4.0/flash-reference-to-video', 'happyhorse/reference-to-video',
]);

const PREFERRED_ORDER: Record<Exclude<TimelineGenMode, 'start-end'>, string[]> = {
  'start-frame': ['wan/3-0-video', 'bytedance/seedance-2-6-flash', 'bytedance/seedance-2-6', 'bytedance/seedance-2-fast', 'kling-4.5-preview/image-to-video', 'pixverse-v7/image-to-video', 'happywan/video', 'kling/2-6-image-to-video', 'magi-2/image-to-video', 'veo-3.1'],
  'fill-gap': ['wan/3-0-video', 'bytedance/seedance-2-6-flash', 'bytedance/seedance-2-6', 'bytedance/seedance-2-fast', 'kling-4.5-preview/image-to-video', 'pixverse-v7/image-to-video', 'happywan/video', 'kling/2-6-image-to-video', 'magi-2/image-to-video', 'veo-3.1'],
  'ref-images': ['bytedance/seedance-2-6-flash', 'bytedance/seedance-2-6', 'pixverse-v7/reference-to-video', 'happywan/video', 'wan/3-0-video', 'magi-2/reference-to-video', 'kling-4.0/flash-reference-to-video', 'veo-3.1'],
  'ref-videos': ['bytedance/seedance-2-6-flash', 'bytedance/seedance-2-6', 'happywan/video', 'pixverse-v7/reference-to-video', 'wan/3-0-video', 'magi-2/reference-to-video', 'kling-4.0/flash-reference-to-video', 'bytedance/seedance-2-5'],
  'mixed': ['bytedance/seedance-2-6-flash', 'bytedance/seedance-2-6', 'happywan/video', 'pixverse-v7/reference-to-video', 'wan/3-0-video', 'magi-2/reference-to-video', 'kling-4.0/flash-reference-to-video', 'bytedance/seedance-2-5'],
};

const hasParam = (model: AIModel, pattern: RegExp) => Boolean(model.params?.some(p => pattern.test(p.key)));

export function timelineGenModels(mode: TimelineGenMode, registry: RegistryModel[], disabledIds: string[] = []): RegistryModel[] {
  const candidates = registry.filter(m => {
    if (m.unavailableReason || !m.category.includes('video') || EXCLUDED_MODEL_IDS.has(m.id)) return false;
    if (!modelIsEnabled(m, disabledIds)) return false;
    if (mode === 'fill-gap' || mode === 'start-end') {
      if (PURE_REF_ONLY_IDS.has(m.id)) return false;
      if (!supportsEndFrame(m)) return false;
      if (mode === 'start-end') {
        try { buildTimelineGenInput(m, mode, { startFrameUrl: 'first', endFrameUrl: 'last' }); }
        catch { return false; }
      }
      if (['wan/3-0-video', 'wan/3-0-video-prime'].includes(m.id)) return m.category === 'image-to-video';
      if (['bytedance/seedance-2-5', 'bytedance/seedance-2-5-flash'].includes(m.id)) return m.category === 'image-to-video';
      if (['bytedance/seedance-2-6', 'bytedance/seedance-2-6-flash', 'bytedance/seedance-2-fast'].includes(m.id)) return true;
      return m.category === 'image-to-video' || ['happywan/video', 'happywan/video-prime'].includes(m.id);
    }
    if (mode === 'start-frame') {
      if (PURE_REF_ONLY_IDS.has(m.id) || m.id === 'pixverse-v6/transition') return false;
      if (['wan/3-0-video', 'wan/3-0-video-prime'].includes(m.id)) return m.category === 'image-to-video';
      if (['bytedance/seedance-2-5', 'bytedance/seedance-2-5-flash'].includes(m.id)) return m.category === 'image-to-video';
      if (['bytedance/seedance-2-6', 'bytedance/seedance-2-6-flash', 'bytedance/seedance-2-fast'].includes(m.id)) return true;
      return m.category === 'image-to-video' || ['happywan/video', 'happywan/video-prime'].includes(m.id);
    }
    if (mode === 'ref-images') {
      if (['wan/3-0-video', 'wan/3-0-video-prime'].includes(m.id)) return m.category === 'text-to-video';
      if (['bytedance/seedance-2-5', 'bytedance/seedance-2-5-flash'].includes(m.id)) return m.category === 'text-to-video';
      if (m.id === 'veo-3.1') return m.category === 'image-to-video';
      return hasParam(m, /^reference_image_urls$|^veo_reference_image_urls$/) ||
        ['kling-4.0/flash-reference-to-video', 'happyhorse/reference-to-video', 'google/gemini-omni-flash-1-2'].includes(m.id);
    }
    // ref-videos or mixed
    if (['wan/3-0-video', 'wan/3-0-video-prime'].includes(m.id)) return m.category === 'text-to-video';
    if (['bytedance/seedance-2-5', 'bytedance/seedance-2-5-flash'].includes(m.id)) return m.category === 'video-to-video';
    return hasParam(m, /^reference_video_urls$/) || m.id === 'kling-4.0/flash-reference-to-video';
  });

  const seen = new Set<string>();
  const unique = candidates.filter(m => {
    if (seen.has(m.id)) return false;
    seen.add(m.id);
    return true;
  });

  const rank = PREFERRED_ORDER[mode === 'start-end' ? 'fill-gap' : mode];
  return unique.sort((a, b) => {
    const ia = rank.indexOf(a.id);
    const ib = rank.indexOf(b.id);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.name.localeCompare(b.name);
  });
}

// These two legacy adapters strip last_frame_url during provider normalization.
export const supportsEndFrame = (model: AIModel) =>
  !['wan/2-5-image-to-video','wan/2-6-image-to-video'].includes(model.id) &&
  hasParam(model, /^(last_frame_image_url|last_frame_url|end_frame_url|veo_end_frame_url|end_image_url|tail_image_url)$/);
export const usesNamedRefTags = (model: AIModel) => model.id === 'pixverse-v7/reference-to-video';
export const supportsAudioToggle = (model: AIModel) => hasParam(model, /^(audio|generate_audio|generate_audio_switch|sound|keep_original_sound)$/);

export function minPositiveDurationFor(model: AIModel): number {
  const durParam = model.params?.find(p => p.key === 'duration');
  if (durParam?.min !== undefined && durParam.min >= 1) return durParam.min;
  if (model.id.includes('seedance')) return 4;
  if (model.id.startsWith('happywan/') || model.id === 'wan/3-0-video') return 2;
  if (model.id.startsWith('kling') || model.id.startsWith('pixverse-v7/')) return 3;
  return 1;
}

export function buildTimelineGenInput(
  model: AIModel,
  mode: TimelineGenMode,
  opts: {
    startFrameUrl?: string;
    endFrameUrl?: string;
    refImageUrls?: string[];
    refVideos?: TimelineVideoRef[];
    duration?: number | string;
    resolution?: string;
    aspectRatio?: string;
    audio?: boolean;
    extraParams?: Record<string, any>;
  },
): Record<string, any> {
  if (mode === 'start-end') {
    if (!opts.startFrameUrl || !opts.endFrameUrl) throw Error('Choose both Start and End frames.');
    if (!supportsEndFrame(model)) throw Error('Choose a model with first and last frame inputs.');
    // Reuse the model-specific two-image mapping only. Duration, anchor and placement are independent.
    const params = buildTimelineGenInput(model, 'fill-gap', opts);
    gapFrameKeys(params, opts.startFrameUrl, opts.endFrameUrl);
    return params;
  }
  const defaults = Object.fromEntries(
    (model.params || []).filter(p => p.type !== 'file' && p.defaultValue !== undefined && p.defaultValue !== '' && !(p.key === 'seed' && (p.defaultValue === 0 || p.defaultValue === -1))).map(p => [p.key, p.defaultValue]),
  );
  // Keep provider-side silent prompt rewriting OFF by default in Timeline Gen so the
  // model follows the user's exact written prompt (can still be enabled via extraParams).
  for (const rewriteKey of ['enable_prompt_expansion', 'prompt_extend', 'prompt_optimizer']) {
    if (rewriteKey in defaults) defaults[rewriteKey] = false;
  }
  const cleanExtra = Object.fromEntries(
    Object.entries(opts.extraParams || {}).filter(([k, v]) => v !== '' && v !== undefined && !(k === 'seed' && (v === 0 || v === -1))),
  );
  const params: Record<string, any> = { ...defaults, ...cleanExtra };

  // Parameter choices matching model options/types
  const resParam = model.params?.find(p => p.key === 'resolution' || p.key === 'quality');
  if (resParam && opts.resolution) {
    const opt = resParam.options?.find(o => String(o.value).toLowerCase() === String(opts.resolution).toLowerCase());
    if (opt) params[resParam.key] = opt.value;
    else if (resParam.options?.length) params[resParam.key] = resParam.defaultValue ?? resParam.options[0].value;
    else params[resParam.key] = opts.resolution;
  }

  const durParam = model.params?.find(p => p.key === 'duration');
  if (durParam && opts.duration !== undefined && opts.duration !== '') {
    if (durParam.options?.length) {
      const opt = durParam.options.find(o => String(o.value) === String(opts.duration));
      params.duration = opt ? opt.value : durParam.options[0].value;
    } else {
      const rawDur = Number(opts.duration);
      const min = minPositiveDurationFor(model), max = durParam.max ?? 60;
      params.duration = Number.isFinite(rawDur)
        ? (rawDur === -1 && durParam.min === -1 ? -1 : Math.max(min, Math.min(max, Math.round(rawDur))))
        : durParam.defaultValue;
    }
  }

  const ratioParam = generationRatioParam(model.params);
  if (ratioParam && opts.aspectRatio) {
    const choice=generationRatioChoice(model.params,opts.aspectRatio,true,cleanExtra[ratioParam.key]);
    if(choice)params[choice.key]=choice.value;
  }

  const audioParam = model.params?.find(p => /^(audio|generate_audio|generate_audio_switch|sound|keep_original_sound)$/.test(p.key));
  if (audioParam && opts.audio !== undefined) params[audioParam.key] = opts.audio;

  const refImgs = (opts.refImageUrls || []).filter(Boolean);
  const refVids = (opts.refVideos || []).filter(v => Boolean(v?.url));

  if (model.id === 'veo-3.1') {
    params.model = 'veo3_lite';
    params.aspectRatio = params.aspectRatio || '16:9';
    params.duration = mode === 'ref-images' ? '8' : String(params.duration || '8');
    if (mode === 'ref-images') {
      params.generationType = 'REFERENCE_2_VIDEO';
      params.veo_reference_image_urls = refImgs.slice(0, 3);
      delete params.veo_start_frame_url;
      delete params.veo_end_frame_url;
    } else {
      params.generationType = 'FIRST_AND_LAST_FRAMES_2_VIDEO';
      if (opts.startFrameUrl) params.veo_start_frame_url = opts.startFrameUrl;
      if (opts.endFrameUrl) params.veo_end_frame_url = opts.endFrameUrl;
      delete params.veo_reference_image_urls;
    }
    return params;
  }

  if (model.id.startsWith('happywan/') || model.id.startsWith('wan/3-0-video')) {
    const isFrameMode = mode === 'start-frame' || mode === 'fill-gap';
    if (model.id.startsWith('happywan/')) {
      params.reference_task_type = isFrameMode ? 'auto' : 'reference';
    }
    if (isFrameMode) {
      if (opts.startFrameUrl) params.first_frame_url = opts.startFrameUrl;
      if (opts.endFrameUrl) params.last_frame_url = opts.endFrameUrl;
      delete params.reference_image_urls;
      delete params.reference_video_urls;
      delete params.reference_audio_urls;
    } else {
      delete params.first_frame_url;
      delete params.last_frame_url;
      if (refImgs.length) params.reference_image_urls = refImgs;
      if (refVids.length) {
        params.reference_video_urls = refVids.map(v => v.url);
        params.__sourceVideoMetadata = refVids.map(v => ({ duration: Math.max(2, Math.min(15, v.duration || 5)) }));
      }
    }
    return params;
  }

  if (['pixverse-v7/reference-to-video', 'magi-2/reference-to-video'].includes(model.id)) {
    if (refImgs.length) params.reference_image_urls = refImgs;
    if (refVids.length) {
      params.reference_video_urls = refVids.map(v => v.url);
      if (model.id === 'pixverse-v7/reference-to-video') params.__sourceVideoMetadata = refVids.map(v => ({ duration: Math.max(3, v.duration || 5) }));
    }
    return params;
  }

  if (['bytedance/seedance-2-5', 'bytedance/seedance-2-5-flash', 'bytedance/seedance-2-6', 'bytedance/seedance-2-6-flash', 'bytedance/seedance-2-fast'].includes(model.id)) {
    const isFrameMode = mode === 'start-frame' || mode === 'fill-gap';
    if (isFrameMode) {
      if (opts.startFrameUrl) params.first_frame_url = opts.startFrameUrl;
      if (opts.endFrameUrl) params.last_frame_url = opts.endFrameUrl;
      delete params.reference_image_urls;
      delete params.reference_video_urls;
      delete params.reference_audio_urls;
    } else {
      delete params.first_frame_url;
      delete params.last_frame_url;
      if (refImgs.length) params.reference_image_urls = refImgs;
      if (refVids.length) {
        params.reference_video_urls = refVids.map(v => v.url);
        params.__sourceVideoMetadata = refVids.map(v => ({ duration: Math.max(3, v.duration || 5) }));
      }
    }
    return params;
  }

  if (model.id === 'kling-4.0/flash-reference-to-video') {
    if (refImgs.length) params.image_urls = refImgs;
    if (refVids.length) params.video_urls = refVids.map(v => v.url);
    return params;
  }

  // Generic Start Frame & Fill Gap (First + Last Frame) models
  if ((mode === 'start-frame' || mode === 'fill-gap') && opts.startFrameUrl) {
    const startKey = model.params?.some(p => p.key === 'first_frame_url')
      ? 'first_frame_url'
      : model.params?.some(p => p.key === 'start_frame_url')
        ? 'start_frame_url'
        : model.imageInputKey || 'image_urls';
    const isArray = model.imageInputMode === 'array' && startKey !== 'first_frame_url' && startKey !== 'start_frame_url';
    params[startKey] = isArray ? [opts.startFrameUrl] : opts.startFrameUrl;

    if (opts.endFrameUrl) {
      const endKey = model.params?.find(p => /^(last_frame_image_url|last_frame_url|end_frame_url|end_image_url|tail_image_url)$/.test(p.key))?.key;
      if (endKey) params[endKey] = opts.endFrameUrl;
    }
  } else if (mode === 'ref-images' && refImgs.length) {
    const imgKey = model.imageInputKey || 'image_urls';
    params[imgKey] = model.imageInputMode === 'single' ? refImgs[0] : refImgs;
  }

  return params;
}

export function placeFramePair(
  q: ProductionStudio['sequence'], job: TimelineGenJob, asset: ProductionAsset, sequenceId: string, target = job.targetTrack,
) {
  const context = job.framePair;
  if (job.mode !== 'start-end' || !context || context.sequenceId !== sequenceId ||
    context.fps !== q.fps || context.ratio !== q.ratio || (context.frameSize!==undefined&&context.frameSize!==JSON.stringify(projectDimensions(q))))
    throw Error('Sequence, frame rate or aspect ratio changed. Review this result in the original sequence.');
  if ((!job.autoInsert || !isShootingTarget(target)) && q.trackStates?.[target]?.locked) throw Error(target + ' is locked. Choose a free track.');
  const duration = asset.metadata.duration;
  if (asset.kind !== 'video' || !Number.isFinite(duration) || Math.round(duration * q.fps) < 1)
    throw Error('Video duration unavailable. Review the result in Library.');
  const insertedId = createLocalId();
  const clip = {
    id: insertedId, assetId: asset.id, start: 0, end: duration, volume: 1,
    offset: Math.round(job.anchorTime * q.fps) / q.fps,
  };
  const placed = job.autoInsert && isShootingTarget(target)
    ? insertFinalVideo(q,target,clip,job.durationHint,job.newTrack)
    : {sequence:placeFreeVideo(q,target,clip,job.durationHint),destination:target};
  if (placed.sequence === q) throw Error(target + ' needs a free range at the pinned time. Choose another track.');
  return { sequence:placed.sequence, insertedId, target:placed.destination };
}

export function createTimelineGenJob(
  partial: Omit<TimelineGenJob, 'requestId' | 'status'>,
): TimelineGenJob {
  return { ...partial, requestId: createLocalId(), status: 'generating' };
}
