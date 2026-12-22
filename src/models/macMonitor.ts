import {needsConform} from './timelineClock';
export type MonitorPosition = {
  time: number;
  pts: number;
  muted?: boolean;
  label?: number;
  profile?: number[];
  rgb?: number[];
  grid?: number[];
  peaks?:number[];
  droppedFrames?: number | null;
};
export function macMonitor() {
  const token = crypto.randomUUID();
  return async (op: string, payload: Record<string, unknown> = {}): Promise<MonitorPosition> => {
    const response = await (window as any).__TAURI_INTERNALS__.invoke('monitor', {
      token,
      message: { op, ...payload },
    });
    if (response.time === -3) throw Error('AVFoundation could not open the timeline');
    return response;
  };
}

import type { PlaybackLayer } from './directPlayback';
import { hasClipColor, normalizeClipColor } from './colorPresets';

function basicSegments(layers: PlaybackLayer[], fps: number) {
  if (!layers.length || layers.length > 300) return null;
  let end = 0;
  const clips = [];
  for (const layer of layers) {
    const { source, clip, at, volume, incoming, z } = layer;
    if (
      (layer.autoScale ?? 1) !== 1 ||
      source.kind !== 'video' ||
      z !== 0 ||
      incoming ||
      Math.abs(at - end) > 0.00001 ||
      !/^\/(library|projects|shared-library)\/.*\.(mp4|mov|m4v)$/.test(source.url)
    )
      return null;
    if (
      (volume !== 1 && volume !== 0) ||
      clip.fadeIn ||
      clip.fadeOut ||
      clip.flipX ||
      clip.flipY ||
      clip.x ||
      clip.y ||
      (clip.scale ?? 1) !== 1 ||
      (clip.speed ?? 1) !== 1 ||
      hasClipColor(clip.color) ||
      clip.keyframes?.length ||
      (clip.motion && clip.motion !== 'none')
    )
      return null;
    if (
      Math.abs(layer.end - at - (clip.end - clip.start)) > 0.00001 ||
      Math.abs(clip.start * fps - Math.round(clip.start * fps)) > 0.00001
    )
      return null;
    clips.push({ url: source.url, start: clip.start, duration: layer.end - at, offset: at, audible: volume === 1 });
    end = layer.end;
  }
  return clips;
}

// A plain AVComposition follows source timestamps. Request a fixed-rate
// composition for differing cadences and a shared AVAudioMix for audio beds.
// Keep expensive effects and unsupported edits on the rendered path.
export function nativeLiveSegments(layers: PlaybackLayer[], fps: number, ratio?:string) {
  if(layers.some(layer=>layer.match))return null;
  const simple=basicSegments(layers,fps);
  if(!ratio)return simple;
  const video=layers.filter(l=>l.source.kind==='video');
  const audio=layers.filter(l=>l.source.kind==='audio');
  if(simple&&!video.some(l=>needsConform(l.source.metadata?.fps,fps)))return simple;
  if(!video.length||video.length+audio.length!==layers.length||layers.length>300)return null;
  if(!basicSegments(video.map(l=>({...l,volume:1})),fps))return null;
  const end=video[video.length-1].end;
  if(audio.some(l=>l.end>end+.00001||l.volume>1||(l.clip.speed??1)!==1||
    (l.clip.fadeIn??0)+(l.clip.fadeOut??0)>l.end-l.at))return null;
  return nativeSegments(layers,fps,ratio,false,true);
}

// Preserve the AVPlayerLayer fast path for straight cuts. Use one timebase for
// layered video and audio, leaving unsupported effects to the WebView monitor.
export function nativeSegments(layers: PlaybackLayer[], fps: number, ratio: string, guide?: boolean, fixedRate=false) {
  const simple = !guide && !fixedRate && basicSegments(layers, fps);
  if (simple) return simple;
  if (!layers.length || layers.length > 300 || (!guide && !layers.some((l) => l.source.kind === 'video'))) return null;
  const clips = [];
  for (const layer of layers) {
    const { source, clip, at, end, volume, incoming, outgoing, z } = layer;
    if (
      !['audio', 'video'].includes(source.kind) ||
      !/^\/(library|projects|shared-library)\/.*\.(mp4|mov|m4v|wav|m4a|mp3)$/.test(source.url)
    )
      return null;
    const c = normalizeClipColor(clip.color);
    if (
      c.temperature ||
      c.tint ||
      c.hue ||
      c.grain ||
      c.sharpen ||
      c.vignette ||
      clip.keyframes?.length ||
      (clip.motion && clip.motion !== 'none')
    )
      return null;
    const rate = clip.speed ?? 1;
    if (Math.abs((end - at) * rate - (clip.end - clip.start)) > 0.00001) return null;
    const style = {
      guide,
      fps,
      ratio,
      audio: source.kind === 'audio',
      gain: volume,
      rate,
      z,
      opacity: layer.opacity,
      scale: Math.min(3, Math.max(0.25, (clip.scale ?? 1) * (layer.autoScale ?? 1))),
      x: clip.x ?? 0,
      y: clip.y ?? 0,
      flipX: !!clip.flipX,
      flipY: !!clip.flipY,
      fadeIn: clip.fadeIn ?? 0,
      fadeOut: clip.fadeOut ?? 0,
      incoming,
      outgoing,
      transition: clip.transitionIn?.type ?? 'none',
      outType: layer.outType ?? 'none',
      exposure: c.exposure,
      contrast: c.contrast,
      saturation: c.saturation,
      blur: c.blur,
    };
    clips.push({ url: source.url, start: clip.start, duration: end - at, offset: at, audible: volume > 0, style });
  }
  return clips;
}

import type { ShootingPlan } from './shooting';
import type { ProductionAsset } from './assets';

// A shared composition clock drives all video guide tiles and audio guides.
// Reuse tile slots for non-overlapping regions to bound the native surface.
export function guideRecipe(plan: ShootingPlan, assets: Map<string, ProductionAsset>, ratio: string) {
  const layers: PlaybackLayer[] = [];
  const solo = plan.tracks.some(t => t.solo);
  for (const track of plan.tracks) {
    if (track.mute || (solo && !track.solo)) continue;
    for (const r of track.regions) {
      if (r.kind !== 'media' || r.sourceDuration === undefined) continue;
      const source = assets.get(r.assetIds[0]);
      if (!source || r.assetIds.length !== 1 || layers.length >= 300) return null;
      const at = r.inFrame / plan.fps, end = r.outFrame / plan.fps;
      layers.push({id:r.id, source, at, end, incoming:0, outgoing:0, volume:1, opacity:1, z:0,
        clip:{id:r.id, assetId:source.id, start:r.sourceIn, end:r.sourceIn + (end-at), volume:1}});
    }
  }
  const videoSlots = new Map<string, number>();
  const slotEnds: number[] = [];
  for (const layer of layers.filter(l => l.source.kind === 'video').sort((a, b) => a.at - b.at)) {
    let slot = slotEnds.findIndex(end => end <= layer.at);
    if (slot < 0) slot = slotEnds.length;
    if (slot >= 8) return null; // Native composition has eight video lanes.
    slotEnds[slot] = layer.end;
    videoSlots.set(layer.id, slot);
  }
  const segments = nativeSegments(layers, plan.fps, ratio, true);
  if (!segments) return null;
  const tileCount = slotEnds.length;
  const tiled = tileCount > 1 ? segments.map((segment, i) => ({
    ...segment,
    style: { ...segment.style, ...(layers[i].source.kind === 'video' ? {
      guideTile: videoSlots.get(layers[i].id), guideTiles: tileCount,
    } : {}) },
  })) : segments;
  const cols = Math.ceil(Math.sqrt(tileCount));
  const rows = cols ? Math.ceil(tileCount / cols) : 0;
  const [w, h] = ratio.split(':').map(Number);
  const displayRatio = tileCount > 1 ? `${w * cols}:${h * rows}` : ratio;
  return {json: JSON.stringify(tiled), end: Math.max(...layers.map(l=>l.end)), tileCount, videoSlots, displayRatio};
}
