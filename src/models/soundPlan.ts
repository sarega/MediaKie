import { lineChanged, type ScriptLine } from './scriptImport';
import { createLocalId } from '../lib/localId';
import type { ProductionAsset, ProductionSequence, SequenceAudio, SequenceClip } from './assets';
import { emptyStudio } from './assets';
import { pictureLocation, pictureClips, sample, type Department } from './productionSession';
import { rangeInputs } from './sessionPlayback';
import { activeComp } from './takeStack';
import { clipSpeed, isTrackLocked } from './sequence';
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
}
export interface SoundRequest extends SoundDraft {
  id: string;
  model: string;
  cost: string;
  sourceIds: string[];
  picture?: string;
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
export function pictureStamp(q: ProductionSequence, clip: SequenceClip) {
  const { takeStack, locked, ...part } = shotSequence(q, clip).clips[0];
  return JSON.stringify([q.fps, q.ratio, part, takeStack && [takeStack.fps, activeComp(takeStack)]]);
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
export function soundStale(q: ProductionSequence, r: SoundRequest) {
  const c = r.clipId ? pictureLocation(q, r.clipId)?.clip : undefined;
  const a = (r.clipId ? c?.bundle?.draft.audio : q.audio)?.find((a) => a.id === r.audioId);
  return Boolean(
    lineChanged(q.session?.script, r.script) ||
      (r.clipId && !c?.bundle) ||
      (r.picture && (!c || r.picture !== pictureStamp(q, c))) ||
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
export function planSound(
  q: ProductionSequence,
  assets: ProductionAsset[],
  draft: SoundDraft,
  id = createLocalId(),
): SoundRequest {
  const { mode, clipId, audioId, sourceId, voice, department, offset } = draft;
  const model = soundModels[mode];
  if (!Object.hasOwn(soundModels, mode)) throw Error('Unknown sound model.');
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
  const picture = mode === 'soundtrack' || mode === 'lips' || (mode === 'stems' && !sourceId);
  const needsAudio = mode === 'voice' || mode === 'lips' || (mode === 'stems' && !picture);
  if (needsAudio && !audio) throw Error('Choose a source recording.');
  if (!needsAudio && sourceId) throw Error('Remove the unused source.');
  if (picture && (!loc || assets.find((x) => x.id === loc.clip.assetId)?.kind !== 'video'))
    throw Error('Open a video Bundle for this operation.');
  if (picture && clipSpeed(loc.clip) !== 1)
    throw Error('Use a normal-speed copy for picture-based sound. This keeps time alignment explicit.');
  if (
    model.provider !== 'Mac' &&
    ((speaker && speaker.permission !== 'provider') || (audio && restrictedAudio(q, audio.id)))
  )
    throw Error('This voice or recording is local only. Review voice permissions first.');
  const duration =
    mode === 'effects' ? draft.duration : audio ? audio.metadata.duration : picture ? loc.duration : 0;
  if (!Number.isFinite(duration) || duration < 0 || (audio && !duration))
    throw Error('Source duration unavailable.');
  if (['dialogue', 'guide', 'soundtrack', 'stems', 'effects'].includes(mode) && (!text || text.length > 5000))
    throw Error('Enter up to 5,000 characters.');
  if (mode === 'guide' && (!/^[\p{L}\p{M} .'()-]{1,80}$/u.test(voice) || text.includes('[[')))
    throw Error('Choose a local voice and plain spoken text.');
  if (mode === 'dialogue' && !soundVoices.some(([, id]) => id === voice)) throw Error('Select a supported voice.');
  if (mode === 'voice' && !/^[a-zA-Z0-9_-]{1,80}$/.test(voice)) throw Error('Enter a Voice ID you can use.');
  if (mode === 'soundtrack' && (!/["“][^"”\n]*\S[^"”\n]*["”]/.test(text) || duration < 4 || duration > 360))
    throw Error('Use 4–360s of picture and include exact dialogue in double quotes. For effects alone use Foley.');
  if (mode === 'effects' && (duration < 0.5 || duration > 30 || text.length > 450))
    throw Error('Sound effects need 0.5–30s and up to 450 characters.');
  if (mode === 'voice' && (duration > 300 || audio.metadata.bytes >= 50000000))
    throw Error('Voice conversion requires ≤300s and under 50 MB.');
  if (mode === 'stems' && (duration < 2 || duration > 360 || audio?.metadata.bytes > 90000000))
    throw Error('Separation requires 2–360s and at most 90 MB.');
  if (
    (mode === 'stems' || mode === 'lips') &&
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
  if (picture) {
    sourceIds.add(loc.clip.assetId);
    if (loc.clip.takeStack) for (const part of activeComp(loc.clip.takeStack).segments) sourceIds.add(part.assetId);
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
    picture: picture ? pictureStamp(q, loc.clip) : undefined,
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
  if (r.mode === 'stems' || r.mode === 'soundtrack') params.output_format = 'wav';
  return { prompt: r.mode === 'lips' ? '' : r.text, params };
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
