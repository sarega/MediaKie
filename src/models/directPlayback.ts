import type { ProductionAsset, ProductionSequence, SequenceClip } from './assets';
import {audioTrackKey} from './sessionPlayback';
import { activeAdjustmentsAt, mergeClipColors } from './colorPresets';
import {
  audioDuration,clipDuration,
  isTrackAudible,projectTrackVisibility,transparentPicture,
  overlayTrackIndex,
  sequenceLayout,
  videoTrackKey,
} from './sequence';
export interface PlaybackLayer {
  id: string;
  source: ProductionAsset;
  clip: SequenceClip;
  at: number;
  end: number;
  z: number;
  volume: number;
  opacity: number;
  match?: boolean;
  autoScale?: number;
  incoming: number;
  outgoing: number;
  outType?: string;
}
export function directPlaybackPlan(q: ProductionSequence, assets: ProductionAsset[], retainSilent=false) {
  q=projectTrackVisibility(q);
  const map = new Map(assets.map((a) => [a.id, a]));
  const layers: PlaybackLayer[] = [];
  let fallback = '';
  const layout = sequenceLayout(q.clips, q.fps);
  const add = (
    clip: SequenceClip,
    at: number,
    duration: number,
    key: string,
    z: number,
    incoming = 0,
    outgoing = 0,
    outType?: string,
    opacity = 1,
  ) => {
    if(clip.disabled)return;
    const source = map.get(clip.assetId);
    if (!source || source.kind === 'archive') {
      fallback = 'Missing media';
      return;
    }

    // A WebView video element cannot reliably decode ProRes 4444 with alpha.
    // Keep native layers available, use the composited preview on other players.
    if (!retainSilent && clip.motionSource) fallback = 'Motion';
    if (!retainSilent && (clip.color?.grain || clip.color?.vignette || clip.color?.sharpen)) fallback = 'Detailed color effects';
    if(!retainSilent&&(clip.clipGainDb||clip.mixRamps?.length||clip.submix||q.trackStates?.[key]?.pan||
        (q.trackStates?.[key]?.fader??1)!==1))fallback='Track mix';
    if (!retainSilent && (clip.volumeKeys?.length||clip.panKeys?.length)) fallback='Audio automation';
    if (!retainSilent && clip.volume > 1 && !clip.muted && isTrackAudible(key, q.trackStates)) fallback = 'Audio boost';
    const minRate = retainSilent ? 0.1 : 0.25;
    const maxRate = retainSilent ? 8 : 4;
    if ((clip.speed ?? 1) < minRate || (clip.speed ?? 1) > maxRate) fallback = 'Extended speed';
    const mergedColor = q.adjustments?.length
      ? mergeClipColors(clip.color, activeAdjustmentsAt(q.adjustments, at + duration / 2))
      : clip.color;
    layers.push({
      id: key + '-' + clip.id,
      source,
      clip: mergedColor === clip.color ? clip : { ...clip, color: mergedColor },
      opacity: transparentPicture(clip)?0:opacity,
      at,
      end: at + duration,
      z,
      volume: clip.muted || !isTrackAudible(key, q.trackStates) ? 0 : clip.volume,
      incoming,
      outgoing,
      outType,
    });
  };
  layout.forEach(({ clip, offset, duration, transitionInDuration }, i) => {
    const prev = layout[i - 1];
    const match = Boolean(
      prev &&
      !clip.disabled && !prev.clip.disabled && !prev.clip.gapBridge && clip.matchPrevious !== false &&
      prev.clip.assetId !== clip.assetId &&
      Math.abs(offset - prev.offset - prev.duration + transitionInDuration) < 1 / q.fps &&
      map.get(clip.assetId)?.kind === 'video' &&
      map.get(prev.clip.assetId)?.kind === 'video',
    );
    add(
      clip,
      offset,
      duration,
      'V1',
      0,
      transitionInDuration,
      layout[i + 1]?.transitionInDuration,
      layout[i + 1]?.clip.transitionIn?.type,
    );
    if (match && layers.length) layers[layers.length - 1].match = true;
  });
  for (const c of q.overlays ?? []) {
    const track = overlayTrackIndex(c);
    add(
      c,
      c.offset,
      clipDuration(c, q.fps),
      videoTrackKey(track),
      track < 0 ? track : track + 1,
      0,
      0,
      undefined,
      c.opacity,
    );
  }
  for (const c of q.audio) {
    const key = audioTrackKey(c);
    if(c.audioPart?.embedded){
      if(!retainSilent&&!c.muted&&isTrackAudible(key,q.trackStates))fallback='Independent camera audio';
      continue;
    }
    if (!retainSilent && (c.muted || !isTrackAudible(key, q.trackStates))) continue;
    if (!retainSilent && c.eqPreset && c.eqPreset !== 'flat') fallback = 'Audio EQ';
    if (!retainSilent && (c.pitchSemitones ?? 0) !== 0) fallback = 'Audio pitch';
    add(c, c.offset, audioDuration(c), key, 0);
  }
  if (!retainSilent && q.titles?.length) fallback = 'Titles';
  if (!retainSilent && (q.audioMix?.duckMusicUnderVoice || q.audioMix?.normalizeLoudness)) fallback = 'Master mix';
  const counted = retainSilent ? layers.filter((l) => l.source.kind === 'video') : layers;
  const edges = counted
    .flatMap((l) => [
      [l.at, 1],
      [l.end, -1],
    ])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let count = 0;
  for (const [, delta] of edges) if ((count += delta) > 8) fallback = 'Layer limit';
  return { layers: layers.sort((a, b) => a.z - b.z || a.at - b.at), fallback };
}
