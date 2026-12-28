import {audioSlice} from './automation';
import type { ProductionSequence, SequenceAudio, SequenceClip } from './assets';
import {
  clipSpeed,
  isTrackAudible,
  audioTrackIndex,
  sequenceLayout,
  videoTrackKey,
  overlayTrackIndex,
} from './sequence';
import { sample, seconds, type Span, cueSpan, overlaps } from './productionSession';

export type Monitor = 'final' | 'radio' | 'dialogue';
export function audioBus(a: SequenceAudio) {
  const role = a.audioPart?.department ?? a.cue?.department;
  if (!role) return audioTrackIndex(a) === 0 ? 1 : 2;
  return role === 'Music' ? 1 : role === 'Dialogue' || role === 'Voice' ? 2 : 0;
}
export function audioTrackKey(a: SequenceAudio) {
  return a.audioPart?.ownerTrack ?? 'A' + (audioTrackIndex(a) + 1);
}
export function audible(a: SequenceAudio, q: ProductionSequence) {
  return !a.disabled && !a.muted && (a.volumeKeys?.length?a.volumeKeys.some(p=>p.value>0):a.volume>0) && isTrackAudible(audioTrackKey(a), q.trackStates);
}

// Map the *visible* window of each shot onto its local audio, preserving
// the untrimmed performances in the edit. Scene cues bypass this mapping.
export function mappedWindow(clip:SequenceClip,clock:NonNullable<SequenceClip['bundleClock']>){
  const start=clock.start+(clip.start-clock.anchor)*clock.speed/clipSpeed(clip);
  return {...clip,start,end:Math.min(clock.end,start+(clip.end-clip.start)*clock.speed/clipSpeed(clip)),speed:clock.speed};
}
export function windowAudio(a: SequenceAudio, clip: SequenceClip, offset: number): SequenceAudio | undefined {
  const speed = clipSpeed(clip),
    rate = clipSpeed(a);
  const start = Math.max(sample(clip.start), sample(a.offset));
  const end = Math.min(sample(clip.end), cueSpan(a).to);
  if (end <= start) return;
  const source = (input: number) => seconds(sample(a.start) + Math.round((input - sample(a.offset)) * rate));
  return {
    ...a,
    offset: seconds(sample(offset) + Math.round((start - sample(clip.start)) / speed)),
    start: source(start),
    end: Math.min(source(end), a.end),
    speed: speed * rate,
  };
}
function parts(a: SequenceAudio, owner?: { id: string; track: string }): SequenceAudio[] {
  if (!a.cue) return [a];
  const stack = a.cue.stack,
    comp = stack.comps.find((c) => c.id === stack.active);
  const start = sample(a.start),
    end = sample(a.end);
  const resolved: SequenceAudio[] = [];
  for (const s of comp.segments) {
    const lo = Math.max(s.startFrame, start),
      hi = Math.min(s.endFrame, end);
    if (hi <= lo) continue;
    const source = s.sourceInFrame + lo - s.startFrame;
    const offset = sample(a.offset) + Math.round((lo - start) / clipSpeed(a));
    resolved.push({
      ...a,
      ...audioSlice(a,seconds(lo-start)/clipSpeed(a),seconds(hi-start)/clipSpeed(a)),
      cue: undefined,
      id: a.id,
      assetId: s.assetId,
      offset: seconds(offset),
      audioPart: { clipId: owner?.id ?? a.id, department: a.cue.department, ownerTrack: owner?.track },
      start: seconds(source),
      end: seconds(source + hi - lo),
      fadeIn: lo === start ? a.fadeIn : undefined,
      fadeOut: hi === end ? a.fadeOut : undefined,
    });
  }
  return resolved;
}

// Projection is disposable and idempotent. UI, range bounces, native transport,
// preview and final export never rewrite the saved take or create duplicate sound.
export function projectSession(q: ProductionSequence, monitor: Monitor = 'final'): ProductionSequence {
  // Keep disabled spans on the edit clock. Suppress bundled sound before expanding the session.
  if(q.clips.some(c=>c.disabled)||q.overlays?.some(c=>c.disabled)||q.audio.some(c=>c.disabled)){
    q={...q,clips:q.clips.map(c=>c.disabled?{...c,muted:true,bundle:undefined}:c),
      overlays:q.overlays?.map(c=>c.disabled?{...c,muted:true,opacity:0,visualKeys:undefined,bundle:undefined}:c),
      audio:q.audio.map(c=>c.disabled?{...c,muted:true}:c)};
  }
  if (!q.session && !q.audio.some((a) => a.cue) && !q.clips.some((c) => c.bundle) && !q.overlays?.some((c) => c.bundle))
    return q;
  const include = (a: SequenceAudio) =>
    monitor === 'dialogue' ? !!a.cue && audioBus(a) === 2 : monitor === 'radio' || !a.cue?.guide;
  const audio = q.audio.filter(include).flatMap((a) => (a.audioPart ? [{ ...a }] : parts(a)));
  const picture = <T extends SequenceClip>(c: T, offset: number, track: string): T => {
    if (!c.bundle) return c;
    const b = c.bundle.draft;
    for (const local of b.audio) {
      if (!include(local) || monitor === 'dialogue') continue;
      const a = windowAudio(local, c.bundleClock?mappedWindow(c,c.bundleClock):c, offset);
      if (a) audio.push(...parts(a, { id: c.id, track }));
    }
    return { ...c, muted: b.muteOriginal || c.muted, bundle: undefined, bundleClock:undefined };
  };
  const clips = sequenceLayout(q.clips, q.fps).map((x) => picture(x.clip, x.offset, 'V1'));
  const overlays = q.overlays?.map((c) => picture(c, c.offset, videoTrackKey(overlayTrackIndex(c))));
  const ids = new Set(q.audio.filter((a) => !a.cue).map((a) => a.id));
  let n = 0;
  for (const a of audio)
    if (a.audioPart) {
      let id: string;
      do {
        id = 'mix-' + ++n + '-' + a.audioPart.clipId.slice(0, 72);
      } while (ids.has(id));
      ids.add(id);
      a.id = id;
    }
  return { ...q, session: undefined, clips, overlays, audio };
}

// A scene guide is rendered from this exact mix, including the chosen comp.
// The sample range is cropped after processing to preserve fades across handles.
export function rangeInputs(q: ProductionSequence, span: Span, monitor: Monitor) {
  const resolved = projectSession(q, monitor);
  return resolved.audio.filter((a) => audible(a, resolved) && overlaps(cueSpan(a), span));
}
