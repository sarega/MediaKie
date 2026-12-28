import type {
  ProductionAsset,
  ProductionSequence,
  SequenceAudio,
  SequenceClip,
} from './assets';
import { AUDIO_RATE, sample } from './productionSession';
import {compSequence} from './takeStack';
import { audioBus, audible, departmentFor } from './sessionPlayback';
import {
  clipDuration,
  isTrackAudible,
  overlayTrackIndex,
  sequenceLayout,
  timelineTotalDuration,
  videoTrackKey,
} from './sequence';
import { frameToTimecode, migrateSequenceFps, type SequenceFps } from './timebase';

export type StemBus = 'DX' | 'FX' | 'MX';

export type DeliveryFileKind =
  | 'stem-DX'
  | 'stem-FX'
  | 'stem-MX'
  | 'stem-ME'
  | 'full-mix-pre-master'
  | 'full-mix-master';

export interface EmbeddedAudioSource {
  clipId: string;
  assetId: string;
  track: string;
  offset: number;
  start: number;
  end: number;
  volume: number;
  clipGainDb?:number;
  submix?:SequenceClip['submix'];
  volumeKeys?:SequenceClip['volumeKeys'];
  panKeys?:SequenceClip['panKeys'];
  speed?: number;
  audioPan?: number;
  pitchSemitones?: number;
  fadeIn?: number;
  fadeOut?: number;
}

export interface ExcludedGuideInfo {
  audioId: string;
  assetId: string;
  text?: string;
}

export interface PostMixPlan {
  schemaVersion: 1;
  fps: SequenceFps;
  sampleRate: 48000;
  channels: 2;
  startSample: 0;
  totalSamples: number;
  durationSeconds: number;
  timecodeStart: string;
  dx: SequenceAudio[];
  fx: SequenceAudio[];
  mx: SequenceAudio[];
  embeddedAudioClips: EmbeddedAudioSource[];
  excludedGuides: ExcludedGuideInfo[];
  warnings: string[];
  limitations: string[];
  hasUnseparatedEmbeddedAudio: boolean;
  normalizeLoudness: boolean;
}

export function classifyStemBus(a: SequenceAudio,q?:ProductionSequence): { bus: StemBus; inferred: boolean } {
  const role = departmentFor(a,q);
  if (role === 'Dialogue' || role === 'Voice') return { bus: 'DX', inferred: false };
  if (role === 'Foley' || role === 'SFX' || role === 'Ambience') return { bus: 'FX', inferred: false };
  if (role === 'Music') return { bus: 'MX', inferred: false };
  // Untyped legacy audio track: infer via existing audioBus (1=Music, 2=Voice, 0=FX)
  const b = audioBus(a);
  return { bus: b === 1 ? 'MX' : b === 2 ? 'DX' : 'FX', inferred: true };
}

export function planPostMix(
  sequence: ProductionSequence,
  assets: ProductionAsset[],
  options?: { timecodeStartFrame?: number; resolved?:ProductionSequence },
): PostMixPlan {
  const fps = migrateSequenceFps(sequence.fps);
  const warnings: string[] = [];
  const limitations: string[] = [];

  // Record all Guide audio tracks excluded from Final delivery
  const excludedGuides: ExcludedGuideInfo[] = [];
  for (const a of sequence.audio) {
    if (a.cue?.guide) {
      excludedGuides.push({ audioId: a.id, assetId: a.assetId, text: a.cue.text });
    }
  }
  for (const c of [...sequence.clips, ...(sequence.overlays ?? [])]) {
    for (const local of c.bundle?.draft.audio ?? []) {
      if (local.cue?.guide) {
        excludedGuides.push({ audioId: local.id, assetId: local.assetId, text: local.cue.text });
      }
    }
  }

  // Project through final monitor (automatically excludes guides, flattens audio Comps, prevents duplicate Scene/Bundle audio)
  // Keep original cues for the exclusion report. Nested takes must be
  // resolved before the parent placement trims or moves their source window.
  const projected = options?.resolved ?? compSequence(sequence);
  const totalSec = Math.max(timelineTotalDuration(projected), 0);
  const totalSamples = Math.max(1, sample(totalSec));

  const dx: SequenceAudio[] = [];
  const fx: SequenceAudio[] = [];
  const mx: SequenceAudio[] = [];

  for (const a of projected.audio) {
    if (!audible(a, projected) || a.offset >= totalSec) continue;
    const { bus, inferred } = classifyStemBus(a,projected);
    if (inferred) {
      warnings.push(
        `Audio clip "${a.id}" has no explicit department; routed to ${bus} by track index.`,
      );
    }
    if (bus === 'DX') dx.push(a);
    else if (bus === 'FX') fx.push(a);
    else mx.push(a);
  }

  // Inspect embedded original production audio on unmuted video clips
  const embeddedAudioClips: EmbeddedAudioSource[] = [];
  const assetMap = new Map(assets.map((a) => [a.id, a]));
  const checkVideoClip = (c: SequenceClip, offset: number, track: string) => {
    const asset = assetMap.get(c.assetId);
    if (!asset || asset.kind !== 'video') return;
    if (c.muted || (c.volumeKeys?.length?!c.volumeKeys.some(p=>p.value>0):c.volume<=0) || !isTrackAudible(track, projected.trackStates)) return;
    if (offset >= totalSec) return;
    embeddedAudioClips.push({
      clipId: c.id,
      assetId: c.assetId,
      track,
      offset,
      start: c.start,
      end: c.end,
      clipGainDb:c.clipGainDb,submix:c.submix,volume: c.volume,volumeKeys:c.volumeKeys,panKeys:c.panKeys,
      speed: c.speed,
      audioPan: c.audioPan,
      pitchSemitones: c.pitchSemitones,
      fadeIn: c.fadeIn,
      fadeOut: c.fadeOut,
    });
  };

  for (const item of sequenceLayout(projected.clips, fps)) {
    checkVideoClip(item.clip, item.offset, 'V1');
  }
  for (const ov of projected.overlays ?? []) {
    checkVideoClip(ov, ov.offset, videoTrackKey(overlayTrackIndex(ov)));
  }

  const allEmbedded=[...embeddedAudioClips.map(e=>e.clipId),...dx.filter(a=>a.audioPart?.embedded).map(a=>a.audioPart!.clipId)];
  const hasUnseparatedEmbeddedAudio = allEmbedded.length > 0;
  if (hasUnseparatedEmbeddedAudio) {
    warnings.push(
      `Embedded production audio is active on ${allEmbedded.length} video clip(s): ${allEmbedded.join(', ')}. Because camera audio may contain baked-in dialogue, it is routed to DX and Full Mix only, and EXCLUDED from M&E to prevent dialogue bleed.`,
    );
    limitations.push(
      'Unseparated embedded camera audio cannot be split into DX/FX/MX automatically during export; use Separate Stems (P3) or mute Original Audio if clean M&E ambience is needed.',
    );
  }

  const startFrame = options?.timecodeStartFrame ?? 0;
  const timecodeStart = frameToTimecode(startFrame, fps, Boolean(sequence.dropFrame));

  return {
    schemaVersion: 1,
    fps,
    sampleRate: AUDIO_RATE,
    channels: 2,
    startSample: 0,
    totalSamples,
    durationSeconds: totalSamples / AUDIO_RATE,
    timecodeStart,
    dx,
    fx,
    mx,
    embeddedAudioClips,
    excludedGuides,
    warnings,
    limitations,
    hasUnseparatedEmbeddedAudio,
    normalizeLoudness: Boolean(sequence.audioMix?.normalizeLoudness),
  };
}
