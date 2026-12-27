import type { ProductionSequence, SequenceAudio, SequenceClip } from './assets';
import type { Stack } from './takeStack';
import { clipDuration, clipSpeed, sequenceLayout } from './sequence';
import { frameToAudioSample } from './timebase';

// Editing positions on legacy clips remain seconds. All audio command boundaries,
// comp decisions and references are half-open integer ranges on this clock.
export const AUDIO_RATE = 48000;
export const sample = (seconds: number) => Math.round(seconds * AUDIO_RATE);
export const seconds = (samples: number) => samples / AUDIO_RATE;
export type Span = { from: number; to: number };
export const departments = ['Dialogue', 'Voice', 'Foley', 'SFX', 'Ambience', 'Music'] as const;
export type Department = (typeof departments)[number];
export const linkRoles = ['Reference', 'Guide', 'Source', 'Output', 'Final'] as const;
export type LinkRole = (typeof linkRoles)[number];
export const contextKeys = ['location', 'time', 'lighting', 'camera', 'mood', 'sound'] as const;
export type Direction = Partial<Record<(typeof contextKeys)[number], string>>;
export interface VoiceProfile {
  id: string;
  name: string;
  track: number;
  language: string;
  notes: string;
  permission: 'local' | 'provider';
  referenceId?: string;
}
export interface Beat extends Span {
  id: string;
  label: string;
  intent: string;
}
export interface SceneSession {
  schema: 1;
  id: string;
  context: Direction;
  beats: Beat[];
  voices: VoiceProfile[];
}
export interface AudioCue {
  id: string;
  department: Department;
  guide: boolean;
  text: string;
  performance: string;
  speakerId?: string;
  beatId?: string;
  // Stack uses the same interval operations as picture, on a sample grid.
  stack: Stack;
  takes: { id: string; assetId: string; samples: number }[];
}
export interface PromptAsset {
  id: string;
  active: string;
  role: LinkRole;
  revisions: { id: string; parentId?: string; text: string }[];
}
export interface SceneReference extends Span {
  sceneId: string;
  cueIds: string[];
  before: number;
  after: number;
  sources: string[];
  localOnly: boolean;
}
export interface MediaLink {
  id: string;
  assetId: string;
  role: LinkRole;
  range?: SceneReference;
}
export interface BundleContent {
  media: MediaLink[];
  prompts: PromptAsset[];
  audio: SequenceAudio[];
  context: Direction;
  muteOriginal: boolean;
  beatId?: string;
}
export interface ShotBundle {
  schema: 1;
  id: string;
  shotId: string;
  parentTakeId?: string;
  draft: BundleContent;
  versions: { id: string; content: BundleContent; pictureId: string; picture?: Stack }[];
}
export const promptText = (p: PromptAsset) => p.revisions.find((r) => r.id === p.active)?.text ?? '';
export const resolvedDirection = (q: ProductionSequence, b?: BundleContent): Direction => ({
  ...q.session?.context,
  ...b?.context,
});
export const pictureClips = (q: ProductionSequence) => [...q.clips, ...(q.overlays ?? [])];
export function pictureLocation(q: ProductionSequence, id: string) {
  const v = sequenceLayout(q.clips, q.fps).find((x) => x.clip.id === id);
  if (v) return { clip: v.clip, offset: v.offset, duration: v.duration, track: 'V1' };
  const o = q.overlays?.find((x) => x.id === id);
  if (o)
    return {
      clip: o as SequenceClip,
      offset: o.offset,
      duration: clipDuration(o, q.fps),
      track: (o.track ?? 0) < 0 ? 'B' + -o.track : 'V' + ((o.track ?? 0) + 2),
    };
}
const audioIds = (a: SequenceAudio) => [a.assetId, ...(a.cue?.takes ?? []).map((t) => t.assetId)];
export const contentIds = (c: BundleContent) => [
  ...c.media.flatMap((m) => [m.assetId, ...(m.range?.sources ?? [])]),
  ...c.audio.flatMap(audioIds),
];
export function sessionAssetIds(q: ProductionSequence) {
  return [
    ...(q.session?.voices ?? []).flatMap((v) => (v.referenceId ? [v.referenceId] : [])),
    ...q.audio.filter((a) => a.cue).flatMap(audioIds),
    ...pictureClips(q).flatMap((c) => [
      ...(c.takeStack?.imports ?? []).map((t) => t.assetId),
      ...(c.bundle
        ? [
            ...contentIds(c.bundle.draft),
            ...c.bundle.versions.flatMap((v) => [
              v.pictureId,
              ...contentIds(v.content),
              ...(v.picture?.imports ?? []).map((t) => t.assetId),
              ...(v.picture?.comps ?? []).flatMap((comp) => comp.segments.map((s) => s.assetId)),
            ]),
          ]
        : []),
    ]),
  ];
}
export function cueSpan(a: SequenceAudio): Span {
  return { from: sample(a.offset), to: sample(a.offset) + sample((a.end - a.start) / clipSpeed(a)) };
}
export function sceneEnd(q: ProductionSequence) {
  return Math.max(
    0,
    ...q.audio.map((a) => cueSpan(a).to),
    ...(q.session?.beats ?? []).map((b) => b.to),
    ...sequenceLayout(q.clips, q.fps).map((c) =>
      frameToAudioSample(Math.round((c.offset + c.duration) * q.fps), q.fps),
    ),
    ...(q.overlays ?? []).map((c) => sample(c.offset + clipDuration(c, q.fps))),
  );
}
export function overlaps(a: Span, b: Span) {
  return a.from < b.to && a.to > b.from;
}
export function affectedShots(q: ProductionSequence, cueId: string) {
  return pictureClips(q)
    .filter((c) => c.bundle?.draft.media.some((m) => m.range?.cueIds.includes(cueId)))
    .map((c) => c.id);
}
export function inspectSession(q: ProductionSequence) {
  return {
    scene: q.session?.id,
    sampleRate: AUDIO_RATE,
    fps: q.fps,
    samples: sceneEnd(q),
    assets: [...new Set(sessionAssetIds(q))],
    beats: q.session?.beats ?? [],
    shots: pictureClips(q).map((c) => ({
      clipId: c.id,
      bundleId: c.bundle?.id,
      shotId: c.bundle?.shotId ?? c.takeStack?.shotId,
      context: resolvedDirection(q, c.bundle?.draft),
      versions: c.bundle?.versions.map((v) => v.id) ?? [],
      prompts: c.bundle?.draft.prompts.map((p) => ({ id: p.id, revision: p.active })) ?? [],
    })),
    cues: q.audio
      .filter((a) => a.cue)
      .map((a) => ({
        clipId: a.id,
        cueId: a.cue.id,
        department: a.cue.department,
        ...cueSpan(a),
        affectedShots: affectedShots(q, a.cue.id),
      })),
  };
}
