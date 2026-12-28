import { currentSoundSheet, proxyStamp, soundCameraInputs, soundProxy, soundSheetStale, validSoundRange } from './soundCues';
import { lineChanged, type ScriptLine } from './scriptImport';
import { createLocalId } from '../lib/localId';
import type { ProductionAsset, ProductionSequence, SequenceAudio, SequenceClip } from './assets';
import { emptyStudio } from './assets';
import { pictureLocation, pictureClips, sample, seconds, type Department, type Span } from './productionSession';
import { rangeInputs } from './sessionPlayback';
import { activeComp } from './takeStack';
import { clipSpeed, isTrackLocked, sequenceLayout } from './sequence';
import { soundModels, soundVoices, type SoundMode } from './shootingModels';
import { MODEL_REGISTRY } from './registry';

export interface SoundDraft {
  mode: SoundMode;
  script?: ScriptLine;
  clipId?: string;
  audioId?: string;
  speakerId?: string;
  sourceId?: string;
  text: string;
  voice: string;
  duration: number;
  offset: number;
  department: Department;
  range?: Span;
  sheetId?: string;
}
export interface SoundRequest extends SoundDraft {
  id: string;
  model: string;
  cost: string;
  sourceIds: string[];
  picture?: string;
  rangePicture?: string;
  cue?: string;
  profile?: string;
}
export function shotSequence(q: ProductionSequence, clip: SequenceClip, originalAudio = false): ProductionSequence {
  // Only the shot's own picture comp. No guides, overlays, scene dialogue or titles.
  const { bundle, transitionIn, groupId, matchPrevious, audioPan, pitchSemitones, ...base } = clip;
  return {
    ...emptyStudio().sequence,
    fps: q.fps,
    ratio: q.ratio,
    clips: [{ ...base, offset: 0, volume: 1, muted: !originalAudio }],
  };
}
export function soundRangePicture(q: ProductionSequence, range: Span) {
  return sequenceLayout(q.clips, q.fps).find(({ clip, offset, duration }) =>
    !clip.disabled && range.from >= sample(offset) && range.to <= sample(offset + duration),
  );
}

export function soundShotSequence(q: ProductionSequence, clip: SequenceClip, range: Span) {
  const loc = soundRangePicture(q, range);
  if (loc?.clip.id !== clip.id || clipSpeed(clip) !== 1 || range.to <= range.from)
    throw Error('Choose In / Out inside one normal-speed V1 clip.');
  return soundProxy(q, range);
}

export function pictureStamp(q: ProductionSequence, clip: SequenceClip, offset?: number) {
  const { takeStack, locked, ...part } = shotSequence(q, clip).clips[0];
  return JSON.stringify([
    q.fps, q.ratio, part, takeStack && [takeStack.fps, activeComp(takeStack)],
    ...(offset === undefined ? [] : [offset]),
  ]);
}
export function cueStamp(a: SequenceAudio) {
  const c = a.cue;
  return JSON.stringify([
    a.assetId,
    a.offset,
    a.start,
    a.end,
    a.speed,
    a.volume,
    ...(a.volumeKeys||a.panKeys?[a.volumeKeys,a.panKeys]:[]),
    a.muted,
    a.audioPan,
    a.fadeIn,
    a.fadeOut,
    a.eqPreset,
    a.pitchSemitones,
    c?.department,
    c?.id,
    c?.speakerId,
    c?.text,
    c?.performance,
    c?.guide,
    c && activeComp(c.stack),
  ]);
}
function rangeStamp(q: ProductionSequence, range: Span) {
  try {
    return proxyStamp(soundProxy(q, range));
  } catch {
    // A manual sound can also be positioned in a gap or an audio-only sequence.
    return undefined;
  }
}
export function soundStale(q: ProductionSequence, r: SoundRequest) {
  if (r.sheetId) {
    const sheet = q.session?.soundSheets?.find(s => s.id === r.sheetId);
    if (!sheet || soundSheetStale(q, sheet)) return true;
  }
  if (r.rangePicture && r.rangePicture !== rangeStamp(q, r.range)) return true;
  const c = r.clipId ? pictureLocation(q, r.clipId)?.clip : undefined;
  const rangeLoc = r.range && r.mode === 'soundtrack' ? soundRangePicture(q, r.range) : undefined;
  const picture = rangeLoc?.clip ?? c;
  const stamp = r.rangePicture ? r.rangePicture : picture && pictureStamp(q, picture, rangeLoc?.offset);
  const a = (r.clipId ? c?.bundle?.draft.audio : q.audio)?.find((a) => a.id === r.audioId);
  return Boolean(
    lineChanged(q.session?.script, r.script) ||
      (r.clipId && !c?.bundle) ||
      (r.picture && r.picture !== stamp) ||
      (r.cue && (!a || r.cue !== cueStamp(a))) ||
      (r.profile && r.profile !== JSON.stringify(q.session?.voices.find((v) => v.id === r.speakerId))),
  );
}
export function restrictedAudio(q: ProductionSequence, id: string) {
  const denied = (speaker?: string) =>
    !q.session?.voices.some((v) => v.id === speaker && v.permission === 'provider');
  return (
    q.session?.voices.some((v) => v.referenceId === id && v.permission !== 'provider') ||
    pictureClips(q).some(
      (c) =>
        c.bundle &&
        [c.bundle.draft, ...c.bundle.versions.map((v) => v.content)].some((b) =>
          b.media.some(
            (m) =>
              m.assetId === id &&
              m.range &&
              (m.range.localOnly ||
                m.range.cueIds.some((cid) => denied(q.audio.find((a) => a.cue?.id === cid)?.cue.speakerId))),
          ),
        ),
    ) ||
    [...q.audio, ...pictureClips(q).flatMap((c) => c.bundle?.draft.audio ?? [])].some(
      (a) =>
        a.cue?.takes.some((t) => t.assetId === id) && (a.cue.speakerId ? denied(a.cue.speakerId) : a.cue.guide),
    )
  );
}
export function soundPrompt(r: Pick<SoundDraft, 'mode' | 'sourceId' | 'text'>) {
  if (r.mode === 'lips') return '';
  if (r.mode === 'soundtrack' && r.sourceId)
    return 'Use reference audio 1 for the first speaker only. Speak only the quoted lines.\n' + r.text;
  return r.text;
}

export function planSound(
  q: ProductionSequence,
  assets: ProductionAsset[],
  draft: SoundDraft,
  id = createLocalId(),
): SoundRequest {
  const { mode, clipId, audioId, sourceId, voice, department, offset, range } = draft;
  const model = soundModels[mode];
  if (!Object.hasOwn(soundModels, mode)) throw Error('Unknown sound model.');
  if (range && (
    !validSoundRange(range) || range.from !== offset ||
    clipId || audioId || !['guide', 'dialogue', 'effects', 'soundtrack', 'voice', 'stems'].includes(mode)
  )) throw Error('Choose a valid In / Out range for a new sound.');
  if (draft.sheetId) {
    if (!range) throw Error('Choose a cue range.');
    currentSoundSheet(q, draft.sheetId, range);
  }
  const rangePictureStamp = range && rangeStamp(q, range);
  const rangeLoc = range && mode === 'soundtrack' ? soundRangePicture(q, range) : undefined;
  const rangePicture = rangeLoc?.clip;
  const loc = clipId ? pictureLocation(q, clipId) : undefined;
  if (clipId && (!loc?.clip.bundle || loc.clip.locked || isTrackLocked(loc.track, q.trackStates)))
    throw Error('Choose an unlocked Bundle.');
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > sample(14400))
    throw Error('Check the placement time.');
  const a = (clipId ? loc.clip.bundle.draft.audio : q.audio).find((a) => a.id === audioId);
  if (audioId && !a?.cue) throw Error('The cue is missing.');
  const script = a?.cue?.script ?? draft.script;
  if (lineChanged(q.session?.script, script))
    throw Error('The script line changed. Review the current line in Script first.');
  const speakerId = draft.speakerId || a?.cue?.speakerId;
  if (a?.cue?.speakerId && a.cue.speakerId !== speakerId)
    throw Error('This cue belongs to another performer. Choose a new sound instead.');
  const speaker = q.session?.voices.find((v) => v.id === speakerId);
  if (speakerId && !speaker) throw Error('This voice profile is missing.');
  const text = draft.text.trim();
  const audio = sourceId ? assets.find((a) => a.kind === 'audio' && a.id === sourceId) : undefined;
  const camera = !!range && !sourceId && (mode === 'voice' || mode === 'stems');
  const fromCamera = camera ? soundCameraInputs(q, range) : [];
  if (camera && (!fromCamera.length || fromCamera.some(part => assets.find(a => a.id === part.assetId)?.kind !== 'video')))
    throw Error('Choose a V1 video with original camera audio.');
  const picture = mode === 'soundtrack' || mode === 'lips' || (!range && mode === 'stems' && !sourceId);
  const reference = mode === 'soundtrack' && !!sourceId;
  const needsAudio = !camera && (reference || mode === 'voice' || mode === 'lips' || (mode === 'stems' && !picture));
  if (needsAudio && !audio) throw Error('Choose a source recording.');
  if (!needsAudio && sourceId) throw Error('Remove the unused source.');
  if (reference && (!range || !speaker || speaker.referenceId !== sourceId))
    throw Error('Choose the voice reference from the selected performer’s profile.');
  if (!reference && range && audio && (mode !== 'voice' || !matchingStems(q, assets, range).some(s => s.id === sourceId)))
    throw Error('Use a stem from this range, or leave the original camera audio selected.');
  const pictureClip = picture ? rangePicture ?? loc?.clip : undefined;
  if (picture && (!pictureClip || assets.find((x) => x.id === pictureClip.assetId)?.kind !== 'video'))
    throw Error(range ? 'Choose In / Out inside one V1 video clip.' : 'Open a video Bundle for this operation.');
  if (pictureClip && clipSpeed(pictureClip) !== 1)
    throw Error('Use a normal-speed copy for picture-based sound. This keeps time alignment explicit.');
  if (
    model.provider !== 'Mac' &&
    ((speaker && speaker.permission !== 'provider') || (audio && restrictedAudio(q, audio.id)))
  )
    throw Error('This voice or recording is local only. Review voice permissions first.');
  if (reference && (!Number.isFinite(audio.metadata.duration) || audio.metadata.duration < 2 ||
      audio.metadata.duration > 30 || !Number.isSafeInteger(audio.metadata.bytes) ||
      audio.metadata.bytes <= 0 || audio.metadata.bytes > 15000000))
    throw Error('Use a 2–30s voice reference up to 15 MB with a known file size.');
  const duration =
    mode === 'effects' ? draft.duration : audio && !reference ? audio.metadata.duration :
    camera || (picture && range) ? seconds(range.to - range.from) : picture ? loc.duration : 0;
  if (range && mode === 'effects' && sample(duration) > Math.max(sample(.5), range.to - range.from))
    throw Error('The effect must fit within In / Out.');
  if (!Number.isFinite(duration) || duration < 0 || (audio && !duration))
    throw Error('Source duration unavailable.');
  if (['dialogue', 'guide', 'soundtrack', 'stems', 'effects'].includes(mode) &&
      (!text || soundPrompt({mode,sourceId,text}).length > 5000))
    throw Error('Enter up to 5,000 characters.');
  if (mode === 'guide' && (!/^[\p{L}\p{M} .'()-]{1,80}$/u.test(voice) || text.includes('[[')))
    throw Error('Choose a local voice and plain spoken text.');
  if (mode === 'dialogue' && !soundVoices.some(([, id]) => id === voice)) throw Error('Select a supported voice.');
  if (mode === 'voice' && !/^[a-zA-Z0-9_-]{1,80}$/.test(voice)) throw Error('Enter a Voice ID you can use.');
  if (mode === 'soundtrack' && (!/["“][^"”\n]*\S[^"”\n]*["”]/.test(text) || duration < 4 || duration > 360))
    throw Error('Use 4–360s of picture and include exact dialogue in double quotes. For effects alone use Foley.');
  if (mode === 'effects' && (duration < 0.5 || duration > 30 || text.length > 450))
    throw Error('Sound effects need 0.5–30s and up to 450 characters.');
  if (mode === 'voice' && (duration > 300 || audio?.metadata.bytes >= 50000000))
    throw Error('Voice conversion requires ≤300s and under 50 MB.');
  if (mode === 'stems' && (duration < 2 || duration > 360 || audio?.metadata.bytes > 90000000))
    throw Error('Separation requires 2–360s and at most 90 MB.');
  if (
    (mode === 'stems' || mode === 'lips' || reference) &&
    audio &&
    !/\.(mp3|wav)$/i.test(audio.url.split('?')[0]) &&
    !/^audio\/(x-)?(mpeg|wav|mp3)$/.test(audio.metadata.mimeType ?? '')
  )
    throw Error('Choose WAV or MP3 audio.');
  if (mode === 'lips' && (Math.abs(duration - loc.duration) > 1 / q.fps || loc.clip.start !== 0))
    throw Error(
      'Use an untrimmed start and match audio to the displayed length within one frame. The provider would trim or loop.',
    );
  const cost =
    mode === 'guide'
      ? 'Local · free'
      : mode === 'dialogue'
        ? ((Array.from(text).length * 14) / 1000).toFixed(3) + ' cr'
        : mode === 'voice' || mode === 'effects'
          ? 'USD ' + ((duration * 0.12) / 60).toFixed(4)
          : mode === 'stems'
            ? ((duration * 9) / 60).toFixed(2) + ' cr per full-length stem · variable total'
            : (duration * (mode === 'lips' ? 8 : 2.7)).toFixed(2) + ' cr';
  const sourceIds = new Set<string>(audio ? [audio.id] : []);
  for (const part of fromCamera) sourceIds.add(part.assetId);
  if (pictureClip) {
    sourceIds.add(pictureClip.assetId);
    if (pictureClip.takeStack) for (const part of activeComp(pictureClip.takeStack).segments) sourceIds.add(part.assetId);
  }
  return {
    id,
    mode,
    script,
    model: model.model,
    clipId,
    audioId,
    speakerId,
    sourceId,
    department,
    offset,
    voice,
    text,
    duration,
    cost,
    sourceIds: [...sourceIds],
    picture: camera || (pictureClip && range) ? rangePictureStamp : pictureClip ? pictureStamp(q, pictureClip) : undefined,
    ...(rangePictureStamp ? { rangePicture: rangePictureStamp } : {}),
    ...(range ? { range: { from: range.from, to: range.to } } : {}),
    ...(draft.sheetId ? { sheetId: draft.sheetId } : {}),
    cue: a ? cueStamp(a) : undefined,
    profile: speaker ? JSON.stringify(speaker) : undefined,
  };
}
export function soundOutputs(r: SoundRequest, assets: ProductionAsset[]) {
  return assets
    .filter(
      (a) => (a.generationLogId === r.id || a.id === 'sound_' + r.id) && a.kind === soundModels[r.mode].output,
    )
    .sort((a, b) => (a.outputIndex ?? 0) - (b.outputIndex ?? 0));
}
export function matchingStems(q: ProductionSequence, assets: ProductionAsset[], range: Span) {
  return (q.session?.soundRequests ?? [])
    .filter(r => r.mode === 'stems' && r.range?.from === range.from && r.range.to === range.to && !soundStale(q, r))
    .flatMap(r => soundOutputs(r, assets))
    .filter(a => Math.abs(sample(a.metadata.duration) - (range.to - range.from)) <= sample(.1));
}
export function buildSoundPayload(r: SoundRequest, media: { audio?: string; video?: string }) {
  const model = MODEL_REGISTRY.find((m) => m.id === r.model);
  if (!model || soundModels[r.mode].provider !== 'Kie' || model.id !== soundModels[r.mode].model)
    throw Error('Missing sound model.');
  const params: Record<string, unknown> = {
    __studioModel: model.logicalId,
    __layerRequestId: r.id,
    __policy: 'manual',
    __provider: 'kie',
  };
  if (r.mode === 'dialogue') Object.assign(params, { voice: r.voice, stability: 0.5 });
  if (r.mode === 'lips' || r.mode === 'soundtrack') {
    if (!media.video) throw Error('Missing picture comp.');
    Object.assign(params, { video_url: media.video, __sourceDuration: r.duration, __sourceType: 'video' });
  }
  if (r.mode === 'stems' || r.mode === 'lips') {
    if (!media.audio) throw Error('Missing sound.');
    Object.assign(params, { audio_url: media.audio, __sourceAudioDuration: r.duration });
  }
  if (r.mode === 'lips') params.mode = 'lite';
  if (r.mode === 'soundtrack' && r.sourceId) {
    if (!media.audio) throw Error('Missing the approved voice reference.');
    params.reference_audio_urls = [media.audio];
  }
  if (r.mode === 'stems' || r.mode === 'soundtrack') params.output_format = 'wav';
  return { prompt: soundPrompt(r), params };
}
export function bounceChanged(q: ProductionSequence, r: import('./productionSession').SceneReference) {
  if (!r.cueVersions) return false;
  const ids = new Set(
    rangeInputs(q, { from: r.from - r.before, to: r.to + r.after }, 'dialogue').map((a) => a.audioPart?.clipId),
  );
  const cues = q.audio.filter((a) => ids.has(a.id));
  return (
    JSON.stringify(cues.map(cueStamp)) !== JSON.stringify(r.cueVersions) ||
    (!r.localOnly &&
      cues.some((a) => !q.session?.voices.some((v) => v.id === a.cue?.speakerId && v.permission === 'provider')))
  );
}
