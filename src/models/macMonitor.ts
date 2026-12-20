export type MonitorPosition = {
  time: number;
  pts: number;
  label?: number;
  profile?: number[];
  rgb?: number[];
  grid?: number[];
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

// Preserve the AVPlayerLayer fast path for straight cuts. Use one timebase for
// layered video and audio, leaving unsupported effects to the WebView monitor.
export function nativeSegments(layers: PlaybackLayer[], fps: number, ratio: string) {
  const simple = basicSegments(layers, fps);
  if (simple) return simple;
  if (!layers.length || layers.length > 300 || !layers.some((l) => l.source.kind === 'video')) return null;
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
