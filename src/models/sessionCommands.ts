import {clipSpeedRange, validClipParameter} from './clipControls';
import {fpsExact} from './timebase';
import { slicePoints, valueAt } from './automation';
import {
  cueRange, currentSoundSheet, makeSoundSheet, readCueReply, soundProxy,
  type CueReply, type CueReport, type SoundSheet,
} from './soundCues';
import { shiftShotPlan } from './shootingBundles';
import { applyProductionImport, relinkScript, bindScript, scriptEntry, type EditScript } from './scriptImport';
import { assertContinuation, placeContinuation, type Continuation } from './continuity';
import { cueStamp } from './soundPlan';
import { planSound, soundOutputs, soundStale, type SoundRequest } from './soundPlan';
import { createLocalId as uid } from '../lib/localId';
import {
  emptyStudio,
  type ProductionAsset,
  type ProductionSequence,
  type SequenceAudio,
  type SequenceClip,
} from './assets';
import { validateStudio } from './production';
import { clipSpeed, isTrackLocked, sequenceLayout } from './sequence';
import { audioSampleToFrame } from './timebase';
import { referenceIds } from './shooting';
import { activeComp, newImport, occupied, swipe, type Stack } from './takeStack';
import type { ShootingTakeStore, TakeSnapshot } from './shootingTakes';
import { audioTrackKey, rangeInputs, windowAudio } from './sessionPlayback';
import {
  AUDIO_RATE,
  cueSpan,
  pictureClips,
  pictureLocation,
  sample,
  seconds,
  inspectSession,
  sceneEnd,
  type Beat,
  type BundleContent,
  type Department,
  type Direction,
  type LinkRole,
  type PromptAsset,
  type SceneReference,
  type ShotBundle,
  type Span,
  type VoiceProfile,
} from './productionSession';

interface CueEdit {
  department?: Department;
  text?: string;
  performance?: string;
  guide?: boolean;
  speakerId?: string;
  beatId?: string;
  offset?: number;
  volume?: number;
  muted?: boolean;
}
type ClipTarget = { clipId: string };
type AudioTarget = { clipId?: string; audioId: string };
export type SessionCommand =
  | EditScript
  | { op: 'continuity.request'; request: Continuation }
  | { op: 'continuity.place'; id: string; assetId: string }
  | { op: 'continuity.discard'; id: string }
  | { op: 'direction.set'; level: 'story' | 'act' | 'beat'; id?: string; value: Direction }
  | { op: 'sound.request'; request: SoundRequest }
  | { op: 'sound.prepare'; sheet: SoundSheet }
  | { op: 'sound.cues'; reply: CueReply; report?: CueReport; edit?: boolean }
  | { op: 'sound.forget'; id: string }
  | { op: 'sound.discard'; id: string }
  | { op: 'sound.place'; id: string; assetId: string; department: Department; asTake: boolean; replaceCamera?: boolean; fit?: boolean }
  | { op: 'sound.attach'; sheetId: string; assetId: string; cueIndex?: number; department: Department; replaceCamera?: boolean; fit?: boolean }
  | { op: 'scene.context'; value: Direction }
  | { op: 'voice.save'; voice: Omit<VoiceProfile, 'track' | 'id'> & { id?: string } }
  | { op: 'beat.save'; beat: Omit<Beat, 'id'> & { id?: string } }
  | { op: 'beat.remove'; id: string }
  | { op: 'shot.add'; assetId: string; beatId?: string; range: Span }
  | (ClipTarget &
      (
        | { op: 'bundle.make'; audioIds?: string[]; takeId?: string }
        | { op: 'bundle.unpack' }
        | { op: 'bundle.version' }
        | { op: 'bundle.fork'; offset: number }
        | { op: 'bundle.restore'; versionId: string }
        | { op: 'bundle.context'; value: Direction; locked?: (keyof Direction)[]; excluded?: (keyof Direction)[] }
        | { op: 'bundle.original'; muted: boolean }
        | { op: 'media.add'; assetId: string; role: LinkRole }
        | { op: 'media.range'; assetId: string; range: Span; before: number; after: number }
        | { op: 'media.role'; id: string; role: LinkRole }
        | { op: 'media.remove'; id: string }
        | { op: 'picture.add'; assetId: string }
        | { op: 'prompt.save'; text: string; id?: string; role?: LinkRole }
        | { op: 'prompt.reuse'; sourceClipId: string; id: string }
        | { op: 'prompt.select'; id: string; revisionId: string }
        | { op: 'prompt.role'; id: string; role: LinkRole }
        | { op: 'prompt.remove'; id: string }
      ))
  | ({ op: 'audio.add'; clipId?: string; assetId: string; department: Department; offset: number } & CueEdit)
  | ({ op: 'audio.adopt'; audioId: string; department: Department } & CueEdit)
  | (AudioTarget &
      (
        | ({ op: 'audio.edit' } & CueEdit)
        | { op: 'audio.trim'; source: Span }
        | { op: 'audio.remove' }
        | { op: 'take.add'; assetId: string }
        | { op: 'take.remove'; id: string }
        | { op: 'comp.use'; takeId: string; range: Span; sourceIn?: number }
        | { op: 'comp.duplicate' }
        | { op: 'comp.select'; id: string }
      ));

export class SessionError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
function check(condition: unknown, message: string, code = 'invalid'): asserts condition {
  if (!condition) throw new SessionError(code, message);
}
function assetFor(assets: ProductionAsset[], id: string, kind?: ProductionAsset['kind']) {
  const asset = assets.find((a) => a.id === id && a.kind !== 'archive');
  check(
    asset && (!kind || asset.kind === kind),
    'Select an available ' + (kind ?? 'media') + ' asset.',
    'missing-asset',
  );
  return asset;
}
function lengthOf(asset: ProductionAsset) {
  const duration = asset.metadata.duration;
  check(
    Number.isFinite(duration) && duration > 0 && duration <= 14400,
    'Source duration unavailable or over four hours.',
  );
  return duration;
}
function requireSpan(range: Span, max = 14400 * AUDIO_RATE) {
  check(
    range &&
      Number.isSafeInteger(range.from) &&
      Number.isSafeInteger(range.to) &&
      range.from >= 0 &&
      range.to > range.from &&
      range.to <= max,
    'Select a positive range within the source.',
    'range',
  );
}
function unlocked(q: ProductionSequence, track: string, c?: SequenceClip) {
  check(
    !c?.locked && !isTrackLocked(track, q.trackStates),
    'Unlock the selected clip and ' + track + ' before editing.',
    'locked',
  );
}
function stackFor(shotId: string, takeId: string, assetId: string, fps: number, frames: number): Stack {
  return {
    shotId,
    fps,
    frames,
    active: '1',
    comps: [
      {
        id: '1',
        segments: [{ startFrame: 0, endFrame: frames, sourceInFrame: 0, sourceFrames: frames, takeId, assetId }],
      },
    ],
  };
}
export function newPrompt(text: string, role: LinkRole = 'Source'): PromptAsset {
  check(text.trim(), 'Enter a prompt first.');
  const active = uid();
  return { id: uid(), role, active, revisions: [{ id: active, text }] };
}
export function newBundle(clip: SequenceClip, asset: ProductionAsset, fps: number, take?: TakeSnapshot, beatId?: string) {
  const shotId = clip.takeStack?.shotId ?? take?.shotId ?? uid();
  const prompt = take?.directionText || take?.compiledPrompt || asset.generationPrompt?.original;
  const references = [
    ...new Set([...(take?.manifest ?? []).map((m) => m.assetId), ...referenceIds(take?.bundle?.plan)]),
  ];
  // Keep preview-only and omitted media out of provider bindings when
  // making an editable session from an existing take.
  const inherited = structuredClone(take?.bundle?.session?.draft);
  const links = references.map((assetId) => {
    const matches = take.manifest.filter((m) => m.assetId === assetId);
    const role: LinkRole = matches.length && !matches.some((m) => m.status === 'included') ? 'Guide' : 'Reference';
    return { id: uid(), assetId, role };
  });
  const bundle: ShotBundle = {
    schema: 1,
    id: uid(),
    shotId,
    parentTakeId: take?.snapshotId,
    draft: {
      media: [
        { id: uid(), assetId: asset.id, role: take ? 'Output' : asset.kind === 'image' ? 'Reference' : 'Source' },
        ...links,
      ],
      prompts: prompt?.trim() && prompt.length<=50000 ? [newPrompt(prompt)] : [],
      audio: [],
      context: {},
      muteOriginal: false,
      beatId,
    },
    versions: [],
  };
  if (inherited) {
    inherited.media = [
      ...inherited.media,
      ...bundle.draft.media.filter((m) => !inherited.media.some((old) => old.assetId === m.assetId)),
    ];
    inherited.beatId = beatId ?? inherited.beatId;
    bundle.draft = inherited;
  }
  let takeStack = clip.takeStack;
  if (!takeStack && asset.kind === 'video' && asset.metadata.duration) {
    const duration = lengthOf(asset),
      id = take?.snapshotId ?? uid();
    takeStack = {
      ...stackFor(shotId, id, asset.id, fps, Math.max(1, Math.round(duration * fpsExact(fps)))),
      duration,
      imports: take ? [] : [{ id, assetId: asset.id }],
    };
  }
  return { bundle, takeStack };
}

export function sceneReference(q: ProductionSequence, span: Span, before: number, after: number): SceneReference {
  requireSpan(span, sceneEnd(q));
  check(
    Number.isSafeInteger(before) &&
      Number.isSafeInteger(after) &&
      before >= 0 &&
      after >= 0 &&
      before <= span.from &&
      span.to + after <= sceneEnd(q),
    'Handles must fit inside the scene.',
    'range',
  );
  const inputs = rangeInputs(q, { from: span.from - before, to: span.to + after }, 'dialogue');
  check(inputs.length, 'No audible Scene dialogue or voice in this range.', 'empty-range');
  const cues = q.audio.filter((a) => inputs.some((i) => i.audioPart?.clipId === a.id));
  return {
    ...span,
    sceneId: q.session.id,
    before,
    after,
    cueVersions: cues.map(cueStamp),
    cueIds: [...new Set(cues.map((a) => a.cue.id))],
    sources: [...new Set(inputs.map((i) => i.assetId))],
    localOnly: cues.some((a) => q.session.voices.find((v) => v.id === a.cue.speakerId)?.permission !== 'provider'),
  };
}

export function asCue(a: SequenceAudio, asset: ProductionAsset, department: Department): SequenceAudio {
  const id = uid(),
    takeId = uid(),
    samples = sample(lengthOf(asset));
  return {
    ...a,
    cue: {
      id,
      department,
      text: '',
      performance: '',
      guide: false,
      stack: stackFor(id, takeId, asset.id, AUDIO_RATE, samples),
      takes: [{ id: takeId, assetId: asset.id, samples }],
    },
  };
}
function availableTrack(q: ProductionSequence, department: Department) {
  const preferred = department === 'Music' ? 0 : department === 'Dialogue' || department === 'Voice' ? 1 : 2;
  const track = Array.from({ length: 16 }, (_, i) => (preferred + i) % 16).find(
    (i) =>
      !q.session.voices.some((v) => v.track === i) &&
      !q.trackStates?.['A' + (i + 1)]?.locked &&
      q.audio.every((a) => (a.track ?? 0) !== i || (a.cue?.department === department && !a.cue.speakerId)),
  );
  check(track !== undefined, 'No free audio track. Choose a speaker or free an audio track.');
  return track;
}
function editCue(q: ProductionSequence, a: SequenceAudio, patch: CueEdit, local: boolean): SequenceAudio {
  const cue = { ...a.cue };
  for (const key of ['department', 'text', 'performance', 'guide', 'speakerId', 'beatId'] as const) {
    if (key in patch) Object.assign(cue, { [key]: patch[key] });
  }
  const speaker = q.session.voices.find((v) => v.id === cue.speakerId);
  if ('speakerId' in patch && cue.speakerId) check(speaker, 'Choose a voice in this scene.');
  if ('beatId' in patch && cue.beatId)
    check(
      q.session.beats.some((b) => b.id === cue.beatId),
      'Choose a beat in this scene.',
    );
  const track =
    speaker?.track ?? (!local && a.cue.speakerId && !cue.speakerId ? availableTrack(q, cue.department) : a.track);
  if (!local) unlocked(q, 'A' + (1 + (track ?? 0)));
  if (patch.offset !== undefined)
    check(Number.isSafeInteger(patch.offset) && patch.offset >= 0, 'Time must be positive.', 'range');
  return {
    ...a,
    cue,
    track,
    offset: patch.offset === undefined ? a.offset : seconds(patch.offset),
    volume: patch.volume ?? a.volume,
    muted: patch.muted ?? a.muted,
  };
}
function changeCue(
  q: ProductionSequence,
  a: SequenceAudio,
  cmd: Extract<SessionCommand, AudioTarget>,
  assets: ProductionAsset[],
  local: boolean,
) {
  if (!local) unlocked(q, audioTrackKey(a), a);
  if (cmd.op === 'audio.adopt') {
    check(!a.cue, 'This clip is already a cue.');
    return editCue(q, asCue(a, assetFor(assets, a.assetId, 'audio'), cmd.department), cmd, local);
  }
  check(a.cue, 'Make this audio a cue first.');
  if (cmd.op === 'audio.remove') return;
  if (cmd.op === 'audio.edit') return editCue(q, a, cmd, local);
  const cue = { ...a.cue },
    stack = cue.stack;
  switch (cmd.op) {
    case 'audio.trim':
      requireSpan(cmd.source, stack.frames);
      return { ...a, start: seconds(cmd.source.from), end: seconds(cmd.source.to) };
    case 'take.add': {
      const asset = assetFor(assets, cmd.assetId, 'audio');
      check(!cue.takes.some((t) => t.assetId === asset.id), 'This take is already in the lane.');
      cue.takes = [...cue.takes, { id: uid(), assetId: asset.id, samples: sample(lengthOf(asset)) }];
      break;
    }
    case 'take.remove':
      check(
        cue.takes.some((t) => t.id === cmd.id) &&
          cue.takes[0].id !== cmd.id &&
          !stack.comps.some((c) => c.segments.some((s) => s.takeId === cmd.id)),
        'Keep the original and any takes still used by a comp.',
        'in-use',
      );
      cue.takes = cue.takes.filter((t) => t.id !== cmd.id);
      break;
    case 'comp.use': {
      const take = cue.takes.find((t) => t.id === cmd.takeId);
      check(take, 'Choose an audio take.');
      requireSpan(cmd.range, stack.frames);
      const sourceIn = cmd.sourceIn ?? cmd.range.from;
      requireSpan({ from: sourceIn, to: sourceIn + cmd.range.to - cmd.range.from }, take.samples);
      cue.stack = swipe(stack, take.id, take.assetId, take.samples, cmd.range.from, cmd.range.to, sourceIn);
      break;
    }
    case 'comp.select':
      check(
        stack.comps.some((c) => c.id === cmd.id),
        'Choose an existing comp.',
      );
      cue.stack = { ...stack, active: cmd.id };
      break;
    case 'comp.duplicate': {
      const id = uid();
      cue.stack = { ...stack, active: id, comps: [...stack.comps, { ...activeComp(stack), id }] };
      break;
    }
  }
  return { ...a, cue };
}

function changeAudio(
  q: ProductionSequence,
  items: SequenceAudio[],
  cmd: Extract<SessionCommand, AudioTarget | { op: 'audio.add' }>,
  assets: ProductionAsset[],
  local: boolean,
) {
  if (cmd.op === 'audio.add') {
    const asset = assetFor(assets, cmd.assetId, 'audio');
    const track =
      q.session.voices.find((v) => v.id === cmd.speakerId)?.track ??
      (local ? 0 : availableTrack(q, cmd.department));
    const a = asCue(
      { id: uid(), assetId: asset.id, track, start: 0, end: lengthOf(asset), volume: 1, muted: false, offset: 0 },
      asset,
      cmd.department,
    );
    return [...items, editCue(q, a, cmd, local)];
  }
  const a = items.find((a) => a.id === cmd.audioId);
  check(a, 'Select a cue first.', 'missing-cue');
  const changed = changeCue(q, a, cmd, assets, local);
  return items.flatMap((item) => (item === a ? (changed ? [changed] : []) : [item]));
}
function addShot(
  q: ProductionSequence,
  cmd: Extract<SessionCommand, { op: 'shot.add' }>,
  assets: ProductionAsset[],
  store?: ShootingTakeStore,
  template?: SequenceClip,
) {
  unlocked(q, 'V1');
  const asset = assetFor(assets, cmd.assetId);
  check(asset.kind === 'image' || asset.kind === 'video', 'Choose a picture or storyboard still.');
  requireSpan(cmd.range);
  const from = audioSampleToFrame(cmd.range.from, q.fps),
    to = audioSampleToFrame(cmd.range.to, q.fps);
  check(to > from, 'Select at least one picture frame.');
  const offset = from / q.fps,
    duration = (to - from) / q.fps;
  check(!occupied(q, 'V1', offset, to / q.fps), 'V1 is occupied. Shorten the beat or choose a gap.', 'occupied');
  if (asset.kind === 'video' && !template)
    check(Math.round(lengthOf(asset) * q.fps) >= to - from, 'The source does not cover this beat.');
  const clip: SequenceClip = {
    id: uid(),
    assetId: asset.id,
    offset,
    start: template?.start ?? 0,
    end: template?.end ?? Math.min(duration, asset.metadata.duration || duration),
    volume: template?.volume ?? 1,
    muted: template?.muted,
    speed: template?.speed,
  };
  const source = store?.snapshots.find(
    (s) => store.jobs.find((j) => j.snapshotId === s.snapshotId)?.outputAssetIds[0] === asset.id,
  );
  Object.assign(clip, newBundle(clip, asset, q.fps, source?.bundle ? source : undefined, cmd.beatId));
  const old = sequenceLayout(q.clips, q.fps);
  const index = old.findIndex((c) => c.offset > offset);
  const clips = q.clips.slice();
  clips.splice(index < 0 ? clips.length : index, 0, clip);
  const layout = sequenceLayout(clips, q.fps);
  check(
    old.every((c) => Math.abs(c.offset - layout.find((v) => v.clip.id === c.clip.id).offset) < 1e-6) &&
      Math.abs(layout.find((v) => v.clip.id === clip.id).offset - offset) < 1e-6,
    'This would shift another edit.',
    'occupied',
  );
  return { ...q, clips };
}
// Keep the source file, Comp and mix outside the replacement intact. The
// short fades sit inside the selection, including on a cut between shots.
function placeInRange(q: ProductionSequence, range: Span, {replaceCamera, fit}: {replaceCamera?: boolean; fit?: boolean}) {
  const placed = q.audio.at(-1);
  const length = seconds(range.to - range.from);
  if (fit) {
    const speed = (placed.end - placed.start) / length;
    check(validClipParameter(speed, clipSpeedRange), 'This take cannot be fitted to the chosen duration.');
    placed.speed = speed;
  } else placed.end = Math.min(placed.end, length);
  if (!replaceCamera) return q;
  check(!placed.cue.guide, 'A guide cannot replace final camera audio.');
  soundProxy(q, range);
  const clips = sequenceLayout(q.clips, q.fps).map(({ clip, offset, duration }) => {
    const from = Math.max(0, range.from - sample(offset));
    const to = Math.min(sample(duration), range.to - sample(offset));
    if (to <= from) return clip;
    unlocked(q, 'V1', clip);
    check(!clip.audioEdges && !clip.audioJoin, 'Clear J/L edits and audio joins before replacing camera sound.');
    const start = seconds(from), end = seconds(to);
    const fade = Math.min(.005, (end - start) / 4);
    const before = slicePoints(clip.volumeKeys ?? [], 0, start).filter(p => p.time < start);
    const after = slicePoints(clip.volumeKeys ?? [], end).map(p => ({ ...p, time: p.time + end }));
    if (to < sample(duration) && after[0]?.time !== end)
      after.unshift({time: end, value: valueAt(clip, 'volume', end)});
    const volumeKeys = [
      ...before,
      ...(from > 0 ? [{time: start, value: valueAt(clip, 'volume', start)}] : []),
      {time: start + fade, value: 0},
      {time: end - fade, value: 0},
      ...(to < sample(duration) ? after : []),
    ];
    check(volumeKeys.length <= 100, 'Make room for a camera volume edit first.');
    return { ...clip, volumeKeys };
  });
  const fade = Math.min(.005, (placed.end - placed.start) / (placed.speed ?? 1) / 4);
  placed.fadeIn = fade;
  placed.fadeOut = fade;
  return { ...q, clips };
}

function changeSession(
  input: ProductionSequence,
  cmd: SessionCommand,
  assets: ProductionAsset[],
  store?: ShootingTakeStore,
): ProductionSequence {
  const scene: NonNullable<ProductionSequence['session']> = input.session ?? {
    schema: 1 as const,
    id: uid(),
    context: {},
    voices: [],
    beats: [],
  };
  let q = { ...input, session: scene };
  switch (cmd.op) {
    case 'script.import':
      return { ...q, session: { ...scene, script: applyProductionImport(q, cmd) } };
    case 'script.relink':
      return {
        ...q,
        session: {
          ...scene,
          script: relinkScript(scene.script, cmd.refId, cmd.assetId ? assetFor(assets, cmd.assetId) : undefined),
        },
      };
    case 'script.beat': {
      const { scene: source, shot, target, context } = scriptEntry(scene.script, cmd.slot);
      check(
        !scene.beats.some((b) => b.script?.slot === cmd.slot),
        'A Beat already exists for this shot. Edit it in Radio Play.',
      );
      return changeSession(
        q,
        {
          op: 'beat.save',
          beat: {
            ...cmd.range,
            script: target,
            context,
            label: (shot.description || shot.dialogue || source.title || shot.shotId).slice(0, 200),
            intent: shot.generationIntent || source.narrativePurpose || shot.action,
          },
        },
        assets,
        store,
      );
    }
    case 'script.cue': {
      const { shot, target } = scriptEntry(scene.script, cmd.slot);
      const department = ({ dialogue: 'Dialogue', narration: 'Voice', sound: 'SFX', music: 'Music' } as const)[
        cmd.line
      ];
      check(department && shot[cmd.line]?.trim(), 'Choose a script line.');
      const spoken = department === 'Dialogue' || department === 'Voice';
      if (spoken) check(cmd.speakerId, 'Confirm the voice before placing a line.');
      const beatId = scene.beats.find((b) => b.script?.slot === cmd.slot)?.id;
      const next = changeSession(
        q,
        {
          op: 'audio.add',
          text: shot[cmd.line],
          assetId: cmd.assetId,
          offset: cmd.offset,
          guide: cmd.guide,
          department,
          beatId,
          speakerId: spoken ? cmd.speakerId : undefined,
        },
        assets,
        store,
      );
      next.audio.at(-1).cue.script = { ...target, line: cmd.line, text: shot[cmd.line] };
      return next;
    }
    case 'script.storyboard': {
      const beatId = scene.beats.find((b) => b.script?.slot === cmd.slot)?.id;
      const next = addShot(q, { op: 'shot.add', assetId: cmd.assetId, range: cmd.range, beatId }, assets, store);
      const clipId = next.clips.find((c) => !q.clips.some((x) => x.id === c.id)).id;
      return changeSession(
        next,
        { op: 'script.bind', clipId, slot: cmd.slot, direction: cmd.direction },
        assets,
        store,
      );
    }
    case 'direction.set': {
      if (cmd.level === 'beat') {
        check(
          scene.beats.some((b) => b.id === cmd.id),
          'Missing beat.',
        );
        return {
          ...q,
          session: {
            ...scene,
            beats: scene.beats.map((b) => (b.id === cmd.id ? { ...b, context: cmd.value } : b)),
          },
        };
      }
      return { ...q, session: { ...scene, [cmd.level]: cmd.value } };
    }
    case 'continuity.request': {
      const r = cmd.request;
      assertContinuation(q, r, assets, store);
      check(!scene.continuity?.some((c) => c.id === r.id), 'Duplicate continuity request.');
      return { ...q, session: { ...scene, continuity: [r, ...(scene.continuity ?? [])] } };
    }
    case 'continuity.discard':
      check(!q.clips.some((c) => c.bundle?.draft.continuationId === cmd.id), 'This plan belongs to a placed shot.');
      return { ...q, session: { ...scene, continuity: scene.continuity?.filter((r) => r.id !== cmd.id) } };
    case 'continuity.place': {
      const r = scene.continuity?.find((c) => c.id === cmd.id);
      check(r, 'Choose a saved continuity plan.');
      const asset = assetFor(assets, cmd.assetId, 'video');
      const { sequence, clip } = placeContinuation(q, r, asset, assets, store);
      const { bundle, takeStack } = newBundle(clip, asset, q.fps);
      const d = bundle.draft;
      d.muteOriginal = true;
      d.continuationId = r.id;
      d.context = structuredClone(r.context);
      d.frameIds = [...r.frameIds];
      d.lockedContext = Object.keys(r.context).filter(
        (k) =>
          r.origins[k] === 'lock' ||
          q.clips.find((c) => c.id === r.leftId)?.bundle?.draft.lockedContext?.includes(k as keyof Direction),
      ) as (keyof Direction)[];
      d.excludedContext = Object.keys(r.choices).filter(
        (k) => r.choices[k].use === 'exclude',
      ) as (keyof Direction)[];
      d.media = [
        { id: uid(), assetId: asset.id, role: 'Output' },
        ...r.frameIds.map((assetId) => ({ id: uid(), assetId, role: 'Reference' as const })),
      ];
      d.prompts = [newPrompt(r.direction)];
      Object.assign(clip, { bundle, takeStack });
      return sequence;
    }
    case 'sound.prepare': {
      const sheets = scene.soundSheets ?? [];
      check(sheets.length < 100, 'Remove an old cue sheet before creating another.');
      check(!sheets.some(s => s.id === cmd.sheet.id), 'This request already exists.');
      const sheet = makeSoundSheet(q, assets, cmd.sheet, cmd.sheet.id);
      check(sheet.picture === cmd.sheet.picture, 'The selected picture changed. Review the range again.');
      return { ...q, session: { ...scene, soundSheets: [sheet, ...sheets] } };
    }
    case 'sound.cues': {
      const sheet = currentSoundSheet(q, cmd.reply?.jobId);
      check(!sheet.cues || cmd.edit === true, 'This reply has already been received.');
      const cues = readCueReply(cmd.reply, sheet);
      const next = { ...sheet, cues, report: sheet.report ?? cmd.report };
      return { ...q, session: { ...scene, soundSheets: scene.soundSheets.map(s => s.id === sheet.id ? next : s) } };
    }
    case 'sound.forget': {
      check(!scene.soundRequests?.some(r => r.sheetId === cmd.id), 'Remove linked request records first.');
      return { ...q, session: { ...scene, soundSheets: scene.soundSheets?.filter(s => s.id !== cmd.id) } };
    }
    case 'sound.attach': {
      const sheet = currentSoundSheet(q, cmd.sheetId);
      const cue = sheet.cues?.[cmd.cueIndex];
      check(cmd.cueIndex === undefined || !!cue, 'Select a cue on the current sheet.');
      const range = cue ? cueRange(sheet, cue) : sheet.range;
      check(!q.audio.some(a => a.assetId === cmd.assetId && sample(a.offset) === range.from),
        'This audio is already at the selected position.');
      const next = changeSession(q, {
        op: 'audio.add', assetId: cmd.assetId, offset: range.from, department: cmd.department,
        text: cue?.text ?? sheet.direction,
      }, assets, store);
      return placeInRange(next, range, cmd);
    }
    case 'sound.request': {
      const r = cmd.request;
      const verified = planSound(q, assets, r, r.id);
      check(JSON.stringify(r) === JSON.stringify(verified), 'Sound inputs changed. Review again.');
      check(!scene.soundRequests?.some((x) => x.id === r.id), 'This job already exists.');
      return { ...q, session: { ...scene, soundRequests: [verified, ...(scene.soundRequests ?? [])] } };
    }
    case 'sound.discard':
      return { ...q, session: { ...scene, soundRequests: scene.soundRequests?.filter((x) => x.id !== cmd.id) } };
    case 'sound.place': {
      const r = scene.soundRequests?.find((x) => x.id === cmd.id);
      check(r && !soundStale(q, r), 'This request is outdated. Open the result in Library to use it elsewhere.');
      const result = soundOutputs(r, assets).find((x) => x.id === cmd.assetId);
      check(result, 'No matching result in the Library.');
      const clipId = r.clipId,
        assetId = result.id;
      if (result.kind === 'video') return changeSession(q, { op: 'picture.add', clipId, assetId }, assets, store);
      const lanes = clipId ? pictureLocation(q, clipId).clip.bundle.draft.audio : q.audio;
      if (cmd.asTake) {
        check(r.audioId && r.mode !== 'guide', 'Choose an existing cue for a replacement take.');
        return changeSession(q, { op: 'take.add', clipId, audioId: r.audioId, assetId }, assets, store);
      }
      check(
        !lanes.some((a) => a.cue?.takes.some((t) => t.assetId === assetId)),
        'This result is already in the scene or shot.',
      );
      const next = changeSession(
        q,
        {
          op: 'audio.add',
          assetId,
          clipId,
          department: cmd.department,
          offset: r.offset,
          guide: r.mode === 'guide',
          speakerId: ['Dialogue', 'Voice'].includes(cmd.department) ? r.speakerId : undefined,
          text: r.text,
        },
        assets,
        store,
      );
      if (r.script)
        (clipId ? pictureLocation(next, clipId).clip.bundle.draft.audio : next.audio).at(-1).cue.script = r.script;
      if (r.range) return placeInRange(next, r.range, cmd);
      return next;
    }
    case 'scene.context':
      return { ...q, session: { ...scene, context: cmd.value } };
    case 'voice.save': {
      const old = scene.voices.find((v) => v.id === cmd.voice.id);
      check(!cmd.voice.id || old, 'Voice profile not found.');
      const free = Array.from({ length: 16 }, (_, i) => (i + 1) % 16).find(
        (n) =>
          !q.audio.some((a) => (a.track ?? 0) === n) &&
          !scene.voices.some((v) => v.track === n) &&
          !q.trackStates?.['A' + (n + 1)]?.locked &&
          !q.trackStates?.['A' + (n + 1)]?.label,
      );
      const track = old?.track ?? free;
      check(track !== undefined, 'No free voice track. Free an A track first.');
      const key = 'A' + (track + 1);
      unlocked(q, key);
      const voice = { ...cmd.voice, name: cmd.voice.name.trim(), id: old?.id ?? uid(), track };
      check(voice.name, 'Give the speaker a name.');
      return {
        ...q,
        session: {
          ...scene,
          voices: old ? scene.voices.map((v) => (v === old ? voice : v)) : [...scene.voices, voice],
        },
        audioTrackCount: Math.max(q.audioTrackCount ?? 1, track + 1),
        trackStates: { ...q.trackStates, [key]: { ...q.trackStates?.[key], label: voice.name.slice(0, 40) } },
      };
    }
    case 'beat.save': {
      requireSpan(cmd.beat);
      const beat = {
        ...scene.beats.find((x) => x.id === cmd.beat.id),
        ...cmd.beat,
        id: cmd.beat.id ?? uid(),
        label: cmd.beat.label.trim(),
      };
      check(beat.label, 'Name the beat.');
      check(!cmd.beat.id || scene.beats.some((b) => b.id === beat.id), 'Beat not found.');
      return {
        ...q,
        session: {
          ...scene,
          beats: [...scene.beats.filter((b) => b.id !== beat.id), beat].sort((a, b) => a.from - b.from),
        },
      };
    }
    case 'beat.remove':
      check(
        !q.audio.some((a) => a.cue?.beatId === cmd.id) &&
          !pictureClips(q).some(
            (c) => c.bundle?.draft.beatId === cmd.id || c.bundle?.draft.audio.some((a) => a.cue.beatId === cmd.id),
          ),
        'This beat still has cues or shots attached.',
        'in-use',
      );
      return { ...q, session: { ...scene, beats: scene.beats.filter((b) => b.id !== cmd.id) } };
    case 'shot.add':
      return addShot(q, cmd, assets, store);
  }
  const clipId = 'clipId' in cmd ? cmd.clipId : undefined;
  const loc = clipId ? pictureLocation(q, clipId) : undefined;
  if (clipId) check(loc, 'Select a picture on the timeline.', 'missing-shot');
  if (loc) unlocked(q, loc.track, loc.clip);
  if (!loc) {
    check('audioId' in cmd || cmd.op === 'audio.add', 'Select a shot first.', 'missing-shot');
    return { ...q, audio: changeAudio(q, q.audio, cmd, assets, false) };
  }
  const clip = { ...loc.clip };
  if (cmd.op === 'bundle.make') {
    check(!clip.bundle, 'This shot already has a Bundle.');
    const take = cmd.takeId ? store?.snapshots.find((s) => s.snapshotId === cmd.takeId) : undefined;
    if (cmd.takeId)
      check(
        take?.bundle &&
          (take.shotId === clip.takeStack?.shotId ||
            store.jobs.some((j) => j.snapshotId === take.snapshotId && j.outputAssetIds.includes(clip.assetId))),
        'The selected take is unavailable for this shot.',
      );
    Object.assign(clip, newBundle(clip, assetFor(assets, clip.assetId), q.fps, take));
    const toMove = new Set(cmd.audioIds);
    const audio = q.audio.filter((a) => toMove.has(a.id));
    check(audio.length === toMove.size, 'One of the selected cues is no longer available.');
    clip.bundle.draft.audio = [
      ...clip.bundle.draft.audio,
      ...audio.map((a) => {
        unlocked(q, audioTrackKey(a), a);
        const range = cueSpan(a);
        check(
          range.from >= sample(loc.offset) && range.to <= sample(loc.offset + loc.duration),
          'This sound crosses a picture cut. Keep it on the Scene or trim it before bundling.',
          'outside-shot',
        );
        const cue = a.cue ? a : asCue(a, assetFor(assets, a.assetId, 'audio'), a.track ? 'Dialogue' : 'Music');
        return {
          ...cue,
          groupId: undefined,
          offset: seconds(sample(clip.start) + Math.round((range.from - sample(loc.offset)) * clipSpeed(clip))),
          speed: clipSpeed(a) / clipSpeed(clip),
        };
      }),
    ];
    if (audio.length) q = { ...q, audio: q.audio.filter((a) => !toMove.has(a.id)) };
  } else {
    check(clip.bundle, 'Make a Bundle for this shot first.', 'missing-bundle');
    const b = { ...clip.bundle, draft: { ...clip.bundle.draft } };
    clip.bundle = b;
    const d = b.draft;
    const saveVersion = () => {
      b.versions = [
        ...b.versions,
        {
          id: uid(),
          content: structuredClone(loc.clip.bundle.draft),
          pictureId: loc.clip.assetId,
          picture: structuredClone(loc.clip.takeStack),
        },
      ];
    };
    switch (cmd.op) {
      case 'script.bind': {
        const work = structuredClone(d);
        bindScript(work, scene.script, cmd.slot, cmd.direction);
        b.draft = work;
        break;
      }
      case 'bundle.original':
        d.muteOriginal = cmd.muted;
        break;
      case 'bundle.context':
        for (const k of d.lockedContext ?? [])
          check(
            (cmd.locked && !cmd.locked.includes(k)) ||
              (cmd.value[k] === d.context[k] && !cmd.excluded?.includes(k)),
            'Unlock ' + k + ' before changing it.',
          );
        d.context = cmd.value;
        if (cmd.locked) d.lockedContext = cmd.locked;
        if (cmd.excluded) d.excludedContext = cmd.excluded;
        break;
      case 'bundle.version':
        saveVersion();
        break;
      case 'bundle.fork': {
        const next = addShot(
          q,
          {
            op: 'shot.add',
            assetId: clip.assetId,
            range: { from: cmd.offset, to: cmd.offset + sample(loc.duration) },
          },
          assets,
          undefined,
          clip,
        );
        const created = next.clips.find((c) => !q.clips.includes(c));
        const fork = created.bundle;
        fork.parentTakeId = b.parentTakeId;
        fork.draft = structuredClone(d);
        if(fork.draft.shootingDraft)shiftShotPlan(fork.draft.shootingDraft,seconds(cmd.offset));
        // The fork shares the immutable sources. Its first video is an
        // import, so later generated takes can only join the new stack.
        return next;
      }
      case 'bundle.restore': {
        const v = b.versions.find((v) => v.id === cmd.versionId);
        check(v, 'Saved version unavailable.');
        saveVersion();
        b.draft = structuredClone(v.content);
        const restored = assetFor(assets, v.pictureId);
        check(
          !restored.metadata.duration || clip.end <= restored.metadata.duration + 0.001,
          'Trim the shot to fit the saved picture first.',
        );
        clip.assetId = v.pictureId;
        clip.takeStack = structuredClone(v.picture);
        break;
      }
      case 'bundle.unpack': {
        check(d.audio.length, 'There are no audio lanes to unpack.');
        const assigned: SequenceAudio[] = [];
        const opened = d.audio.flatMap((a) => {
          const instance = windowAudio(a, clip, loc.offset);
          if (!instance) return [];
          const track =
            scene.voices.find((v) => v.id === a.cue.speakerId)?.track ??
            availableTrack({ ...q, audio: [...q.audio, ...assigned] }, a.cue.department);
          unlocked(q, 'A' + (track + 1));
          const cue = { ...instance, track, id: uid() };
          assigned.push(cue);
          return [cue];
        });
        check(opened.length, 'No audio inside the visible shot.');
        saveVersion();
        q = { ...q, audio: [...q.audio, ...opened] };
        d.audio = [];
        break;
      }
      case 'media.add':
        assetFor(assets, cmd.assetId);
        check(
          !d.media.some((m) => m.assetId === cmd.assetId && m.role === cmd.role),
          'This asset already has that role.',
        );
        d.media = [...d.media, { id: uid(), assetId: cmd.assetId, role: cmd.role }];
        break;
      case 'media.range': {
        const asset = assetFor(assets, cmd.assetId, 'audio');
        const r = sceneReference(q, cmd.range, cmd.before, cmd.after);
        check(
          Math.abs(sample(lengthOf(asset)) - (r.to - r.from + r.before + r.after)) <= 1,
          'The bounce length does not match this range.',
        );
        d.media = [
          ...d.media,
          { id: uid(), assetId: asset.id, role: r.localOnly ? 'Guide' : 'Reference', range: r },
        ];
        break;
      }
      case 'media.role':
      case 'media.remove': {
        const m = d.media.find((m) => m.id === cmd.id);
        check(m, 'Media link unavailable.');
        if (cmd.op === 'media.remove') d.media = d.media.filter((x) => x !== m);
        else {
          check(
            !m.range?.localOnly || cmd.role !== 'Reference',
            'This bounce uses a local voice. Check permission and bounce again.',
          );
          d.media = d.media.map((x) => (x === m ? { ...m, role: cmd.role } : x));
        }
        break;
      }
      case 'picture.add': {
        const asset = assetFor(assets, cmd.assetId, 'video');
        lengthOf(asset);
        const st = clip.takeStack;
        if (!st) {
          check(clip.end <= lengthOf(asset), 'The video does not cover the visible shot. Trim the picture first.');
          saveVersion();
          const take = store?.snapshots.find(
            (s) =>
              s.shotId === b.shotId &&
              store.jobs.some((j) => j.snapshotId === s.snapshotId && j.outputAssetIds.includes(asset.id)),
          );
          const id = take?.snapshotId ?? uid(),
            duration = lengthOf(asset);
          clip.assetId = asset.id;
          clip.takeStack = {
            ...stackFor(b.shotId, id, asset.id, q.fps, Math.max(1, Math.round(duration * fpsExact(q.fps)))),
            duration,
            imports: take ? [] : [{ id, assetId: asset.id }],
          };
          d.media = [...d.media, { id: uid(), assetId: asset.id, role: take ? 'Output' : 'Source' }];
          break;
        }
        check(!st.imports?.some((i) => i.assetId === asset.id), 'Picture take already present.');
        clip.takeStack = { ...st, imports: [...(st.imports ?? []), newImport(st,clip,asset,uid())] };
        break;
      }
      case 'prompt.save': {
        if (!cmd.id) d.prompts = [...d.prompts, newPrompt(cmd.text, cmd.role)];
        else {
          const p = d.prompts.find((p) => p.id === cmd.id);
          check(p && cmd.text.trim(), 'Select a prompt and enter text.');
          const active = uid();
          d.prompts = d.prompts.map((x) =>
            x === p
              ? { ...p, active, revisions: [...p.revisions, { id: active, parentId: p.active, text: cmd.text }] }
              : x,
          );
        }
        break;
      }
      case 'prompt.reuse': {
        const p = pictureLocation(q, cmd.sourceClipId)?.clip.bundle?.draft.prompts.find((p) => p.id === cmd.id);
        check(p && !d.prompts.some((x) => x.id === p.id), 'Choose another prompt.');
        d.prompts = [...d.prompts, structuredClone(p)];
        break;
      }
      case 'prompt.role':
      case 'prompt.select':
      case 'prompt.remove': {
        const p = d.prompts.find((p) => p.id === cmd.id);
        check(p, 'Prompt unavailable.');
        if (cmd.op === 'prompt.remove') d.prompts = d.prompts.filter((x) => x !== p);
        else
          d.prompts = d.prompts.map((x) =>
            x === p ? (cmd.op === 'prompt.role' ? { ...x, role: cmd.role } : { ...x, active: cmd.revisionId }) : x,
          );
        break;
      }
      default:
        d.audio = changeAudio(q, d.audio, cmd, assets, true);
    }
  }
  return {
    ...q,
    clips: q.clips.map((c) => (c === loc.clip ? clip : c)),
    overlays: q.overlays?.map((c) => (c === loc.clip ? { ...c, ...clip } : c)),
  };
}

// Build a fresh, unpublished sequence in a single transaction. Reuse the same
// slot, frame and bundle rules as an interactive storyboard edit without
// serialising a full undo plan twice per shot.
export function createStoryboardSession(
  input: ProductionSequence, assets: ProductionAsset[],
  script: Extract<SessionCommand,{op:'script.import'}>,
  entries: {shotId:string;range:Span;assetId?:string}[],
) {
  check(!input.clips.length && !input.session, 'Use a new timeline for this storyboard.');
  let q = changeSession(input, script, assets);
  const slots = new Map(q.session.script.slots.map(s=>[s.shotId,s.id]));
  for(const {shotId,range,assetId} of entries){
    const slot = slots.get(shotId);
    check(!!slot, 'Missing storyboard shot.');
    q = changeSession(q, {op:'script.beat',slot,range}, assets);
    if(assetId)q = changeSession(q, {op:'script.storyboard',slot,range,assetId,direction:true}, assets);
  }
  validateStudio({...emptyStudio(),sequence:q},assets);
  return q;
}

// A plan freezes all generated IDs. Applying the same plan twice, applying after
// another edit, or undoing across an intervening edit is a conflict, never a merge.
export function planSession(
  q: ProductionSequence,
  assets: ProductionAsset[],
  command: SessionCommand,
  store?: ShootingTakeStore,
) {
  const next = changeSession(q, structuredClone(command), assets, store);
  validateStudio({ ...emptyStudio(), sequence: next }, assets);
  const before = inspectSession(q),
    after = inspectSession(next);
  return {
    schema: 1 as const,
    requestId: uid(),
    op: command.op,
    base: JSON.stringify(q),
    result: JSON.stringify(next),
    cost: 0,
    externalCalls: 0,
    changes: {
      before,
      after,
      added: after.assets.filter((id) => !before.assets.includes(id)),
      removed: before.assets.filter((id) => !after.assets.includes(id)),
    },
  };
}
export function applySession(
  q: ProductionSequence,
  plan: ReturnType<typeof planSession>,
  reverse = false,
): ProductionSequence {
  check(
    JSON.stringify(q) === (reverse ? plan.result : plan.base),
    'Timeline has changed. Review and plan again.',
    'stale-revision',
  );
  return JSON.parse(reverse ? plan.base : plan.result);
}
