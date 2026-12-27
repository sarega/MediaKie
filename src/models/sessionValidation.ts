import type { ProductionAsset, ProductionSequence, SequenceAudio } from './assets';
import { AUDIO_EQ_PRESETS } from './assets';
import { clipSpeed } from './sequence';
import {
  AUDIO_RATE,
  contextKeys,
  departments,
  linkRoles,
  pictureClips,
  sample,
  type BundleContent,
  type Direction,
  type Span,
} from './productionSession';
import type { Stack } from './takeStack';

const text = (s: unknown, n = 10000) => typeof s === 'string' && s.length <= n;
const id = (s: unknown) => text(s, 200) && !!s;
const optionalId = (s: unknown) => s === undefined || id(s);
const tick = (v: number) => Number.isSafeInteger(v) && v >= 0 && v <= 14400 * AUDIO_RATE;
const span = (s: Span) => tick(s.from) && tick(s.to) && s.to > s.from;
const list = <T extends { id: string }>(arr: T[], limit = 600) =>
  Array.isArray(arr) &&
  arr.length <= limit &&
  arr.every((v) => v && id(v.id)) &&
  new Set(arr.map((v) => v.id)).size === arr.length;
const direction = (d: Direction) =>
  d &&
  typeof d === 'object' &&
  !Array.isArray(d) &&
  Object.entries(d).every(([k, v]) => contextKeys.includes(k as keyof Direction) && text(v, 1000));
const within = (v: number, lo: number, hi: number) => Number.isFinite(v) && v >= lo && v <= hi;
const track = (t: number) => Number.isInteger(t) && within(t, 0, 15);

export function validSession(
  q: ProductionSequence,
  media: Map<string, ProductionAsset>,
  validPicture: (s: Stack, media: Map<string, ProductionAsset>) => boolean,
) {
  const scene = q.session;
  if (
    scene !== undefined &&
    (!scene ||
      scene.schema !== 1 ||
      !id(scene.id) ||
      !direction(scene.context) ||
      !list(scene.beats, 1000) ||
      !scene.beats.every((b) => span(b) && text(b.label, 200) && b.label.trim() && text(b.intent)) ||
      !list(scene.voices, 16) ||
      new Set(scene.voices.map((v) => v.track)).size !== scene.voices.length ||
      !scene.voices.every(
        (v) =>
          text(v.name, 100) &&
          v.name.trim() &&
          text(v.language, 100) &&
          text(v.notes) &&
          track(v.track) &&
          ['local', 'provider'].includes(v.permission) &&
          (v.referenceId === undefined || media.get(v.referenceId)?.kind === 'audio'),
      ))
  )
    return false;

  function audio(a: SequenceAudio) {
    if (!a || a.bundle !== undefined || a.takeStack !== undefined) return false;
    if (a.audioPart !== undefined) {
      const p = a.audioPart;
      return (
        !!p &&
        !a.cue &&
        id(p.clipId) &&
        departments.includes(p.department) &&
        (p.ownerTrack === undefined || /^V[1-9]$|^B[12]$/.test(p.ownerTrack))
      );
    }
    if (a.cue === undefined) return true;
    const c = a.cue,
      st = c?.stack;
    if (
      !c ||
      !id(c.id) ||
      !optionalId(c.speakerId) ||
      !optionalId(c.beatId) ||
      !departments.includes(c.department) ||
      typeof c.guide !== 'boolean' ||
      !text(c.text) ||
      !text(c.performance) ||
      !list(c.takes) ||
      !c.takes.length ||
      !st ||
      st.shotId !== c.id ||
      st.fps !== AUDIO_RATE ||
      !tick(st.frames) ||
      !st.frames ||
      st.imports !== undefined ||
      !list(st.comps, 100) ||
      !st.comps.some((comp) => comp.id === st.active) ||
      a.assetId !== c.takes[0].assetId ||
      st.frames !== c.takes[0].samples ||
      sample(a.end) > st.frames ||
      sample(a.start) >= sample(a.end)
    )
      return false;
    const takes = new Map(c.takes.map((t) => [t.id, t]));
    for (const t of c.takes) {
      const asset = media.get(t.assetId);
      if (
        asset?.kind !== 'audio' ||
        !tick(t.samples) ||
        !t.samples ||
        (asset.metadata.duration && t.samples > sample(asset.metadata.duration))
      )
        return false;
    }
    for (const comp of st.comps) {
      if (!Array.isArray(comp.segments) || comp.segments.length > 600) return false;
      let cursor = 0;
      for (const s of comp.segments) {
        const take = takes.get(s?.takeId);
        if (
          !take ||
          s.assetId !== take.assetId ||
          !tick(s.sourceInFrame) ||
          s.sourceFrames !== take.samples ||
          s.startFrame !== cursor ||
          !tick(s.endFrame) ||
          s.endFrame <= cursor ||
          s.sourceInFrame + s.endFrame - cursor > take.samples
        )
          return false;
        cursor = s.endFrame;
      }
      if (cursor !== st.frames) return false;
    }
    return true;
  }
  function content(b: BundleContent) {
    if (
      !b ||
      !direction(b.context) ||
      !optionalId(b.beatId) ||
      typeof b.muteOriginal !== 'boolean' ||
      !list(b.media) ||
      !list(b.prompts, 100) ||
      !list(b.audio)
    )
      return false;
    for (const m of b.media) {
      const asset = media.get(m.assetId),
        r = m.range;
      if (!asset || asset.kind === 'archive' || !linkRoles.includes(m.role)) return false;
      if (
        r !== undefined &&
        (!r ||
          asset.kind !== 'audio' ||
          !id(r.sceneId) ||
          !span(r) ||
          !tick(r.before) ||
          !tick(r.after) ||
          r.before > r.from ||
          typeof r.localOnly !== 'boolean' ||
          (r.localOnly && m.role === 'Reference') ||
          !Array.isArray(r.cueIds) ||
          !r.cueIds.every(id) ||
          !Array.isArray(r.sources) ||
          !r.sources.every((s) => media.get(s)?.kind === 'audio'))
      )
        return false;
    }
    for (const p of b.prompts) {
      if (!linkRoles.includes(p.role) || !list(p.revisions) || !p.revisions.some((v) => v.id === p.active))
        return false;
      const seen = new Set<string>();
      for (const r of p.revisions) {
        if (!text(r.text, 50000) || !r.text.trim() || (r.parentId !== undefined && !seen.has(r.parentId))) return false;
        seen.add(r.id);
      }
    }
    return b.audio.every(
      (a) =>
        a.cue &&
        audio(a) &&
        text(a.id, 100) &&
        within(a.start, 0, 14400) &&
        within(a.end, 0, 14400) &&
        within(a.offset, 0, 14400) &&
        typeof a.muted === 'boolean' &&
        within(a.volume, 0, 2) &&
        (a.track === undefined || track(a.track)) &&
        within(clipSpeed(a), 0.1, 8) &&
        within(a.pitchSemitones ?? 0, -12, 12) &&
        within(a.audioPan ?? 0, -100, 100) &&
        within(a.fadeIn ?? 0, 0, 5) &&
        within(a.fadeOut ?? 0, 0, 5) &&
        AUDIO_EQ_PRESETS.includes(a.eqPreset ?? 'flat'),
    );
  }
  if (!q.audio.every(audio)) return false;
  for (const v of pictureClips(q)) {
    if (!v || (v as SequenceAudio).cue !== undefined || (v as SequenceAudio).audioPart !== undefined) return false;
    if (v.bundle === undefined) continue;
    const b = v.bundle;
    if (
      !b ||
      b.schema !== 1 ||
      !id(b.id) ||
      !id(b.shotId) ||
      !optionalId(b.parentTakeId) ||
      !content(b.draft) ||
      !list(b.versions, 100) ||
      !b.versions.every(
        (rev) =>
          ['image', 'video'].includes(media.get(rev.pictureId)?.kind) &&
          content(rev.content) &&
          (rev.picture === undefined || validPicture(rev.picture, media)),
      ) ||
      b.draft.audio.some((a) => !within(clipSpeed(v) * clipSpeed(a), 0.1, 8))
    )
      return false;
  }
  return true;
}
