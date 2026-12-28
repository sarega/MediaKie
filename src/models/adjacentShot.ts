import type { ProductionAsset, ProductionSequence, SequenceAudio, SequenceClip, SequenceOverlay } from './assets';
import { createLocalId } from '../lib/localId';
import { automationSlice } from './automation';
import { gapFrame, type LiveScales } from './gapFrames';
import { sample, seconds } from './productionSession';
import { audioTrackKey } from './sessionPlayback';
import {
  audioDuration,
  clipDuration,
  clipSpeed,
  insertGapAtPlayhead,
  isTrackLocked,
  overlayTrackIndex,
  sequenceLayout,
  splitWithSound,
  videoTrackKey,
} from './sequence';

export type ShotSide = 'before' | 'after';
export type AdjacentTarget = {
  sequenceId: string;
  clipId: string;
  side: ShotSide;
  fps: number;
  frameKey: string;
};

export function adjacentAnchor(q: ProductionSequence, side: ShotSide, time: number, clipId?: string) {
  const items = sequenceLayout(q.clips, q.fps).filter((i) => !i.clip.disabled);
  const explicit = items.find((i) => i.clip.id === clipId);
  if (explicit) return explicit;
  const t = Math.round(time * q.fps) / q.fps;
  const active = items.find((i) => t >= i.offset - 1e-6 && t < i.offset + i.duration - 1e-6);
  if (active) return active;
  return side === 'before'
    ? (items.find((i) => i.offset >= t) ?? items.at(-1))
    : (items.filter((i) => i.offset + i.duration <= t + 1e-6).at(-1) ?? items[0]);
}

export function adjacentTarget(
  q: ProductionSequence,
  assets: ProductionAsset[],
  sequenceId: string,
  clipId: string,
  side: ShotSide,
  scales?: LiveScales,
): AdjacentTarget {
  const anchor = sequenceLayout(q.clips, q.fps).find((i) => i.clip.id === clipId && !i.clip.disabled);
  if (!anchor) throw Error('Choose an enabled V1 shot.');
  const frame = gapFrame(q, assets, anchor.clip, anchor.offset, side === 'after', scales);
  return { sequenceId, clipId, side, fps: q.fps, frameKey: JSON.stringify(frame) };
}

export function adjacentPlan(q: ProductionSequence, clipId: string, side: ShotSide, duration: number) {
  const { fps } = q;
  const layout = sequenceLayout(q.clips, fps);
  const index = layout.findIndex((i) => i.clip.id === clipId && !i.clip.disabled);
  if (index < 0) throw Error('The original V1 shot is unavailable. Choose a new anchor in the Library.');
  if (isTrackLocked('V1', q.trackStates)) throw Error('Unlock V1 before inserting.');
  if (!Number.isFinite(duration) || duration <= 0) throw Error('Wait for the media duration to load.');
  const count = Math.max(1, Math.round(duration * fps));
  const insertAt = side === 'before' ? index : index + 1;
  const prev = layout[insertAt - 1],
    next = layout[insertAt];
  if (next?.clip.transitionIn) throw Error('Remove the transition at this cut before inserting.');
  const left = prev ? Math.round((prev.offset + prev.duration) * fps) : 0;
  const right = next ? Math.round(next.offset * fps) : left + count;
  const missing = Math.max(0, count - (right - left));
  const offset = side === 'before' ? right + missing - count : left;
  return { insertAt, offset: offset / fps, boundary: right / fps, shift: missing / fps, duration: count / fps };
}

function rippleLayer<T extends SequenceAudio | SequenceOverlay>(
  clips: T[],
  q: ProductionSequence,
  boundary: number,
  shift: number,
  audio: boolean,
) {
  const result = clips.slice();
  const splitClips: [T, T][] = [];
  const at = sample(boundary),
    delta = sample(shift);
  for (const [index, c] of clips.entries()) {
    const key = audio ? audioTrackKey(c as SequenceAudio) : videoTrackKey(overlayTrackIndex(c as SequenceOverlay));
    const start = sample(c.offset);
    const duration = audio ? audioDuration(c as SequenceAudio) : clipDuration(c, q.fps);
    if (start + sample(duration) <= at) continue;
    if (c.locked || isTrackLocked(key, q.trackStates))
      throw Error('Unlock the affected clip or ' + key + ' to keep picture and sound in sync.');
    const move = (v: number) => (audio ? seconds(sample(v) + delta) : Math.round((v + shift) * q.fps) / q.fps);
    if (start >= at) {
      result[index] = { ...result[index], offset: move(c.offset) };
      continue;
    }
    // A timed performance has one cue identity. Never cut a word or clone a cue/shot session silently.
    if ((c as SequenceAudio).cue || c.bundle || c.takeStack || c.stackOrigin)
      throw Error('A cue or take crosses the insert point. Move or split it first to keep it intact.');
    const rel = audio ? seconds(at - start) : Math.round((boundary - c.offset) * q.fps) / q.fps;
    const split = c.start + rel * clipSpeed(c);
    splitClips.push([
      { ...c, ...automationSlice(c, 0, rel), end: split, fadeOut: undefined },
      {
        ...c,
        ...automationSlice(c, rel),
        id: createLocalId(),
        start: split,
        offset: move(boundary),
        fadeIn: undefined,
        transitionIn: undefined,
      },
    ]);
  }
  return splitClips.reduce((items, [left, right]) => splitWithSound<T>(items, left, right), result);
}

export function assertAdjacentTarget(
  q: ProductionSequence,
  assets: ProductionAsset[],
  sequenceId: string,
  target: AdjacentTarget,
  scales?: LiveScales,
) {
  if (
    target.sequenceId !== sequenceId ||
    target.fps !== q.fps ||
    adjacentTarget(q, assets, sequenceId, target.clipId, target.side, scales).frameKey !== target.frameKey
  )
    throw Error('The sequence or anchor frame changed. Review the result in Library and choose a new anchor.');
}

// Compute a complete immutable edit before the editor commits one undo step.
// Use free space first. Downstream layers only move by the missing duration.
export function insertAdjacentShot(
  q: ProductionSequence,
  assets: ProductionAsset[],
  sequenceId: string,
  target: AdjacentTarget,
  asset: ProductionAsset,
  scales?: LiveScales,
) {
  assertAdjacentTarget(q, assets, sequenceId, target, scales);
  if (asset.kind !== 'image' && asset.kind !== 'video') throw Error('Choose a picture or a video.');
  const end = asset.kind === 'image' ? 4 : asset.metadata.duration;
  const { insertAt, offset, boundary, shift } = adjacentPlan(q, target.clipId, target.side, end);
  let next = { ...q };
  if (shift > 0) {
    if (
      q.clips.slice(insertAt).some((c) => c.locked) ||
      q.titles?.some((t) => t.locked && t.offset + t.duration > boundary) ||
      q.adjustments?.some((a) => a.locked && a.offset + a.duration > boundary) ||
      q.shooting?.tracks.some(
        (t) => t.locked && t.regions.some((r) => r.outFrame > Math.round(boundary * q.shooting.fps)),
      )
    )
      throw Error('Unlock the affected picture, title, adjustment or Shooting track before inserting.');
    const audio = rippleLayer(q.audio, q, boundary, shift, true);
    const overlays = q.overlays && rippleLayer(q.overlays, q, boundary, shift, false);
    // Reuse reference, title, marker and adjustment splitting. Audio must be sample-accurate
    // and V1 must retain the original ids, bundles, internal transitions and explicit gaps.
    const other = insertGapAtPlayhead(
      { ...q, clips: [], audio: [], overlays: undefined },
      boundary,
      shift,
    ).sequence;
    const clips = sequenceLayout(q.clips, q.fps).map(({ clip, offset: start }, i) =>
      i < insertAt ? clip : { ...clip, offset: Math.round((start + shift) * q.fps) / q.fps },
    );
    next = { ...other, clips, audio, overlays };
    if (q.session) {
      const at = sample(boundary),
        delta = sample(shift);
      next.session = {
        ...q.session,
        beats: q.session.beats.map((b) =>
          b.to <= at ? b : { ...b, from: b.from >= at ? b.from + delta : b.from, to: b.to + delta },
        ),
      };
    }
  }
  const clip: SequenceClip = { id: createLocalId(), assetId: asset.id, offset, start: 0, end, volume: 1 };
  const clips = next.clips.slice();
  clips.splice(insertAt, 0, clip);
  const sequence = { ...next, clips };
  if (q.binAssetIds) sequence.binAssetIds = [...new Set([...q.binAssetIds, asset.id])];
  return { sequence, insertedId: clip.id, offset, shift };
}
