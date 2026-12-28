import type { ProductionAsset, ProductionSequence, SequenceClip } from './assets';
import { createLocalId } from '../lib/localId';
import { sequenceLayout, sequenceGaps, isTrackLocked, clipDuration, clipSpeed } from './sequence';
import { activeComp } from './takeStack';
import { indexPlan, type ReferenceRole } from './shooting';
import type { ShootingTakeStore } from './shootingTakes';
import {
  contextKeys,
  cueSpan,
  overlaps,
  sample,
  promptText,
  resolvedDirection,
  type Direction,
} from './productionSession';
import { cueStamp, pictureStamp } from './soundPlan';
import { audible, windowAudio } from './sessionPlayback';
import { compFrame, buildTimelineGenInput, timelineGenModels } from './timelineGenerate';
import { getShootingCapability } from './shootingModels';
import { applySceneRulesToPrompt, applyNoMusicNegativePrompt } from './sceneRules';
import { estimateCost, MODEL_REGISTRY } from './registry';
import { applyFitToGap } from './shootingPhaseC';

type Key = keyof Direction;
export type Choice = { use: 'inherit' | 'override' | 'exclude' | 'lock'; value?: string };
export interface ContinuationDraft {
  resolution?: string;
  leftId: string;
  bridge: boolean;
  seconds: number;
  modelId: string;
  direction: string;
  choices: Partial<Record<Key, Choice>>;
}
export interface Continuation extends ContinuationDraft {
  id: string;
  startFrame: number;
  endFrame: number;
  edges: { id: string; assetId: string; sourceTime: number; picture: string; takeId?: string }[];
  frameIds: string[];
  context: Direction;
  origins: Partial<Record<Key, string>>;
  cues: { id: string; stamp: string }[];
  contextStamp: string;
  prompt: string;
  params: Record<string, string | boolean | number>;
  credits: number;
}
export const continuityModels = (disabled: string[] = []) =>
  timelineGenModels('fill-gap', MODEL_REGISTRY, disabled).filter(
    (m) =>
      ['happywan/video-prime', 'wan/3-0-video'].includes(m.id) && getShootingCapability(m.id)?.supportsFirstLast,
  );
const directionRoles: Partial<Record<ReferenceRole, Key>> = {
  Camera: 'camera',
  Lighting: 'lighting',
  Location: 'location',
  Sound: 'sound',
  Wardrobe: 'wardrobe',
  Appearance: 'wardrobe',
  Object: 'props',
  Motion: 'blocking',
};
function boundaryTake(q: ProductionSequence, clip: SequenceClip, at: number, store?: ShootingTakeStore) {
  const position = store && compFrame(q, clip, at);
  const stack = clip.takeStack;
  const sourceFrame = stack ? Math.floor((clip.start + at * clipSpeed(clip)) * stack.fps + 1e-6) : 0;
  const selected =
    stack && activeComp(stack).segments.find((s) => s.startFrame <= sourceFrame && s.endFrame > sourceFrame);
  const takeId = selected?.takeId ?? clip.bundle?.parentTakeId;
  const snap = takeId && store?.snapshots.find((s) => s.snapshotId === takeId);
  const values: Partial<Record<Key, string[]>> = {};
  const append = (key: Key, value: string) => {
    if (key && value?.trim() && value.length <= 1000 && !(values[key] ??= []).includes(value))
      values[key].push(value);
  };
  if (snap?.bundle && position) {
    const { plan, session } = snap.bundle;
    const frame = Math.min(
      snap.requestRange[1] - 1,
      snap.anchorFrame + Math.floor(position.sourceTime * plan.fps + 1e-6),
    );
    const active = indexPlan(plan).resolveAt(frame);
    for (const { track, region } of active.bindings) {
      if (region.kind === 'text') append(directionRoles[track.role], region.text);
      else if (region.kind === 'state' && region.value) {
        const key = contextKeys.find((k) => k === region.field.toLowerCase());
        if (key) append(key, region.value);
      }
    }
    for (const k of contextKeys) {
      const v = active.settings[k];
      if (typeof v === 'string') append(k, v);
      if (session?.draft.context[k]) append(k, session.draft.context[k]);
    }
  }
  return { takeId, values, previous: snap?.directionText };
}
export function inspectContinuity(
  q: ProductionSequence,
  leftId: string,
  bridge: boolean,
  seconds: number,
  store?: ShootingTakeStore,
) {
  const layout = sequenceLayout(q.clips, q.fps);
  const index = layout.findIndex((x) => x.clip.id === leftId);
  const left = layout[index] && { ...layout[index], index };
  if (!left) throw Error('Select a source shot on V1.');
  const gap = sequenceGaps(q.clips, q.fps).find((g) => g.beforeClip.id === leftId);
  if (bridge && !gap) throw Error('Fit the Gap needs an empty space between two V1 shots.');
  const right = bridge ? layout[left.index + 1] : undefined;
  const startFrame = Math.round((left.offset + left.duration) * q.fps);
  const endFrame = bridge ? Math.round(gap.end * q.fps) : startFrame + Math.round(seconds * q.fps);
  const review = reviewSources(q, left.clip, right?.clip, startFrame, endFrame, store);
  return { left, right, startFrame, endFrame, gap, ...review };
}
function reviewSources(
  q: ProductionSequence,
  left: SequenceClip,
  right: SequenceClip | undefined,
  startFrame: number,
  endFrame: number,
  store?: ShootingTakeStore,
) {
  const span = { from: sample(startFrame / q.fps), to: sample(endFrame / q.fps) };
  const beats = q.session?.beats.filter((b) => overlaps(span, b)) ?? [];
  const around = { from: span.from - sample(0.5), to: span.to + sample(0.5) };
  const cues = q.audio.filter((a) => a.cue && overlaps(cueSpan(a), around) && audible(a, q));
  for (const x of sequenceLayout(q.clips, q.fps)) {
    if (x.clip.id !== left.id && x.clip.id !== right?.id) continue;
    for (const source of x.clip.bundle?.draft.audio ?? []) {
      const a = windowAudio(source, x.clip, x.offset);
      if (!a || !overlaps(cueSpan(a), around)) continue;
      const item = {
        ...a,
        id: x.clip.id + '/' + a.id,
        audioPart: { clipId: x.clip.id, ownerTrack: 'V1', department: a.cue.department },
      };
      if (audible(item, q)) cues.push(item);
    }
  }
  const previous = left.bundle?.draft,
    following = right?.bundle?.draft;
  const from = resolvedDirection(q, previous),
    to = right ? resolvedDirection(q, following) : {};
  const exit = boundaryTake(q, left, Math.max(0, clipDuration(left, q.fps) - 1 / q.fps), store);
  const entry = right && boundaryTake(q, right, 0, store);
  const previousPrompt =
    exit.previous ??
    previous?.prompts
      .filter((p) => !['Guide', 'Output'].includes(p.role))
      .map(promptText)
      .join('\n') ??
    '';
  const fields = contextKeys.map((key) => {
    const candidates: { value: string; origin: string }[] = [];
    const add = (value: string | undefined, origin: string) => {
      if (value?.trim()) candidates.push({ value, origin });
    };
    add(
      from[key],
      previous?.context[key]
        ? 'Left shot'
        : q.session?.beats.find((b) => b.id === previous?.beatId)?.context?.[key]
          ? 'Left beat'
          : q.session?.context[key]
            ? 'Scene'
            : q.session?.act?.[key]
              ? 'Act'
              : 'Story',
    );
    if (!previous?.excludedContext?.includes(key))
      for (const value of exit.values[key] ?? []) add(value, 'Left take');
    for (const beat of beats) add(beat.context?.[key], 'Beat · ' + beat.label);
    // Right-hand direction is a continuity constraint. Never copy future dialogue or story text automatically.
    if (right && candidates.length) {
      add(to[key], 'Right shot');
      if (!following?.excludedContext?.includes(key))
        for (const value of entry.values[key] ?? []) add(value, 'Right take');
    }
    const lock = previous?.lockedContext?.includes(key);
    return { key, candidates, lock, conflict: new Set(candidates.map((x) => x.value)).size > 1 };
  });
  return { fields, cues, beats, previousPrompt };
}
function inheritedInputs(
  q: ProductionSequence,
  fields: ReturnType<typeof reviewSources>['fields'],
  choices: ContinuationDraft['choices'],
) {
  const selected = fields.filter((f) => !choices[f.key] || choices[f.key].use === 'inherit');
  return JSON.stringify([
    selected.map((f) => [f.key, f.lock, f.candidates]),
    q.shooting?.directorState?.sceneRules,
  ]);
}
function edge(q: ProductionSequence, clip: SequenceClip, at: number) {
  const pos = compFrame(q, clip, at);
  if (!pos) throw Error('Missing boundary frame.');
  return { id: clip.id, ...pos, picture: pictureStamp(q, clip), takeId: boundaryTake(q, clip, at).takeId };
}
export function compileContinuation(
  q: ProductionSequence,
  draft: ContinuationDraft,
  frameIds: string[] = [],
  id = createLocalId(),
  store?: ShootingTakeStore,
): Continuation {
  const { leftId, bridge, seconds, modelId, direction, choices } = draft;
  const { left, right, startFrame, endFrame, fields, cues } = inspectContinuity(q, leftId, bridge, seconds, store);
  if (isTrackLocked('V1', q.trackStates)) throw Error('Unlock V1 first.');
  const model = continuityModels().find((m) => m.logicalId === modelId);
  if (!model) throw Error('Choose a model that accepts first and last frames.');
  const cap = getShootingCapability(model.id);
  if (draft.resolution && !cap.supportedResolutions.includes(draft.resolution))
    throw Error('Choose a supported video resolution.');
  if (!direction.trim()) throw Error('Describe what happens in the next shot.');
  if (!Number.isInteger(seconds) || seconds < cap.durationRange.min || seconds > cap.durationRange.max)
    throw Error('Choose ' + cap.durationRange.min + '–' + cap.durationRange.max + ' whole seconds for this model.');
  if (
    !bridge &&
    q.clips[left.index + 1] &&
    Math.round(sequenceLayout(q.clips, q.fps)[left.index + 1].offset * q.fps) < endFrame
  )
    throw Error('The next shot would move. Shorten this shot or use Fit the Gap.');
  const speed = (seconds * q.fps) / (endFrame - startFrame);
  if (speed < 0.1 || speed > 8) throw Error('Change the source duration or edit the gap before generating.');
  const context: Direction = {},
    origins: Continuation['origins'] = {};
  for (const { key, lock, conflict, candidates } of fields) {
    const option = choices[key];
    if (lock && option && option.use !== 'inherit') throw Error('Unlock ' + key + ' on the left shot first.');
    if (!lock && conflict && (!option || option.use === 'inherit'))
      throw Error('Resolve the ' + key + ' conflict first.');
    if (option?.use === 'exclude') continue;
    const value = (option && option.use !== 'inherit' ? option.value : candidates[0]?.value)?.trim();
    if (!value && option && option.use !== 'inherit') throw Error('Enter ' + key + ' or choose Exclude.');
    if (value) {
      if (value.length > 1000) throw Error('Shorten ' + key + '.');
      context[key] = value;
      origins[key] = option && option.use !== 'inherit' ? option.use : candidates[0].origin;
    }
  }
  const rules = q.shooting?.directorState?.sceneRules;
  const prompt = applySceneRulesToPrompt(
    [direction.trim(), ...Object.entries(context).map(([k, v]) => k + ' · ' + v)].join('\n'),
    rules,
  );
  if (prompt.length > cap.maxPromptChars)
    throw Error('Shorten the prompt to ' + cap.maxPromptChars + ' characters.');
  const edges = [edge(q, left.clip, left.duration - 1 / q.fps)];
  if (right) edges.push(edge(q, right.clip, 0));
  const params = applyNoMusicNegativePrompt(
    buildTimelineGenInput(model, bridge ? 'fill-gap' : 'start-frame', {
      duration: seconds,
      aspectRatio: q.ratio,
      resolution: draft.resolution || cap.defaultResolution,
      audio: false,
      startFrameUrl: '$first',
      endFrameUrl: bridge ? '$last' : undefined,
    }),
    model,
    rules?.noMusic,
  );
  if (
    params.first_frame_url !== '$first' ||
    (bridge && params.last_frame_url !== '$last') ||
    Number(params.duration) !== seconds
  )
    throw Error('This model cannot bind the selected frames or duration.');
  const credits = estimateCost(model, 'kie', { ...params, prompt }).credits;
  if (!Number.isFinite(credits)) throw Error('Review model pricing before proceeding.');
  return {
    id,
    leftId,
    bridge,
    seconds,
    modelId,
    ...(draft.resolution ? {resolution: draft.resolution} : {}),
    direction,
    choices,
    startFrame,
    endFrame,
    edges,
    frameIds,
    context,
    origins,
    contextStamp: inheritedInputs(q, fields, choices),
    cues: cues.map((a) => ({ id: a.id, stamp: cueStamp(a) })),
    prompt,
    params,
    credits,
  };
}
export function continuityChanges(q: ProductionSequence, r: Continuation, store?: ShootingTakeStore) {
  const changes: string[] = [];
  for (const item of r.edges) {
    const shot = q.clips.find((c) => c.id === item.id);
    if (!shot || item.picture !== pictureStamp(q, shot)) changes.push('picture ' + item.id);
  }
  const layout = sequenceLayout(q.clips, q.fps);
  const left = layout.find((x) => x.clip.id === r.leftId);
  const right = r.bridge ? layout.find((x) => x.clip.id === r.edges[1].id) : undefined;
  if (
    !left ||
    Math.round((left.offset + left.duration) * q.fps) !== r.startFrame ||
    (r.bridge && (!right || Math.round(right.offset * q.fps) !== r.endFrame))
  )
    changes.push('edit point');
  if (left) {
    const { cues, fields } = reviewSources(q, left.clip, right?.clip, r.startFrame, r.endFrame, store);
    if (inheritedInputs(q, fields, r.choices) !== r.contextStamp) changes.push('direction');
    const current = new Map(cues.map((c) => [c.id, cueStamp(c)]));
    for (const c of r.cues) {
      if (c.stamp !== current.get(c.id)) changes.push('cue ' + c.id);
      current.delete(c.id);
    }
    for (const id of current.keys()) changes.push('new cue ' + id);
  }
  return changes;
}
export function assertContinuation(
  q: ProductionSequence,
  r: Continuation,
  assets: ProductionAsset[],
  store?: ShootingTakeStore,
) {
  if (
    r.frameIds.length !== r.edges.length ||
    !r.frameIds.every((id) => assets.some((a) => a.kind === 'image' && a.id === id))
  )
    throw Error('Capture both required frame references first.');
  if (JSON.stringify(compileContinuation(q, r, r.frameIds, r.id, store)) !== JSON.stringify(r))
    throw Error('Shot inputs changed. Review continuity again.');
}
export function placeContinuation(
  q: ProductionSequence,
  r: Continuation,
  asset: ProductionAsset,
  assets: ProductionAsset[],
  store?: ShootingTakeStore,
) {
  if (asset?.kind !== 'video' || asset.generationLogId !== r.id) throw Error('Choose the matching video result.');
  assertContinuation(q, r, assets, store);
  const fit = applyFitToGap({
    sequence: q,
    asset,
    gapStartSec: r.startFrame / q.fps,
    gapEndSec: r.endFrame / q.fps,
    mode: 'fit',
  });
  if (!fit.ok || !fit.insertedClip) throw Error(fit.reason || 'Cannot fit this take.');
  // Keep every original instance byte-for-byte. In particular, avoid clearing
  // the downstream offset, which may be a locked edit.
  const index = q.clips.findIndex((c) => c.id === r.leftId) + 1;
  const clip = { ...fit.insertedClip, offset: r.startFrame / q.fps };
  const clips = q.clips.slice();
  clips.splice(index, 0, clip);
  const after = sequenceLayout(clips, q.fps);
  if (
    sequenceLayout(q.clips, q.fps).some(
      (x) => Math.abs(x.offset - after.find((y) => y.clip.id === x.clip.id).offset) > 1e-6,
    ) ||
    Math.round((after[index].offset + after[index].duration) * q.fps) !== r.endFrame
  )
    throw Error('Placement would move another edit.');
  return { sequence: { ...q, clips }, clip };
}
