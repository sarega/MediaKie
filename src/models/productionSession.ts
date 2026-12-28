import { referenceIds, type ShootingPlan } from './shooting';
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
export const contextKeys = [
  'location',
  'time',
  'lighting',
  'camera',
  'mood',
  'sound',
  'wardrobe',
  'props',
  'blocking',
  'breath',
] as const;
export type Direction = Partial<Record<(typeof contextKeys)[number], string>>;
export interface VoiceProfile {
  id: string;
  name: string;
  track: number;
  language: string;
  notes: string;
  permission: 'local' | 'provider';
  soundVoice?: string;
  referenceId?: string;
}
export interface Beat extends Span {
  script?: import('./scriptImport').ScriptTarget;
  id: string;
  label: string;
  intent: string;
  context?: Direction;
}
export interface SceneSession {
  schema: 1;
  id: string;
  context: Direction;
  beats: Beat[];
  voices: VoiceProfile[];
  script?: import('./scriptImport').ScriptDocument;
  story?: Direction;
  act?: Direction;
  continuity?: import('./continuity').Continuation[];
  soundRequests?: import('./soundPlan').SoundRequest[];
  soundSheets?: import('./soundCues').SoundSheet[];
}
export interface AudioCue {
  script?: import('./scriptImport').ScriptLine;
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
  cueVersions?: string[];
}
export interface MediaLink {
  id: string;
  assetId: string;
  role: LinkRole;
  range?: SceneReference;
}
export interface BundleContent {
  shootingDraft?: { plan:ShootingPlan; anchorFrame:number; directionBase:string };
  script?: import('./scriptImport').ScriptBinding;
  media: MediaLink[];
  prompts: PromptAsset[];
  audio: SequenceAudio[];
  context: Direction;
  muteOriginal: boolean;
  continuationId?: string;
  frameIds?: string[];
  excludedContext?: (keyof Direction)[];
  lockedContext?: (keyof Direction)[];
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
export function resolvedDirection(q: ProductionSequence, b?: Partial<Pick<BundleContent, 'context' | 'excludedContext' | 'beatId'>>): Direction {
  const d = {
    ...q.session?.story,
    ...q.session?.act,
    ...q.session?.context,
    ...q.session?.beats.find((v) => v.id === b?.beatId)?.context,
    ...b?.context,
  };
  for (const k of b?.excludedContext ?? []) delete d[k];
  return d;
}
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
// A Take added from the Library has no generation job. Count the actual sources
// in video and camera Comps, including dormant versions and parked layers,
// without inflating totals when two sequences share the same decision.
export function archiveEditCounts(sequences:ProductionSequence[]){
  const sources=new Set<string>(),current=new Set<string>(),comps=new Set<string>();
  const prompts=new Set<string>(),drafts=new Set<string>(),versions=new Set<string>();
  function stack(s?:Stack,active=false){
    if(!s)return;
    const add=(id:string)=>{sources.add(id);if(active)current.add(id);};
    for(const t of s.imports??[])add(t.assetId);
    for(const comp of s.comps){
      // Comp numbers are local to a stack. Picture and camera can both be
      // Comp 2 yet use different performances. A saved copy may repeat both.
      comps.add(JSON.stringify([s.shotId,s.fps,s.frames,comp.id,
        comp.segments.map(p=>[p.takeId,p.assetId,p.sourceInFrame,p.startFrame,p.endFrame])]));
      for(const part of comp.segments)add(part.assetId);
    }
  }
  function collect(content:BundleContent){
    for(const p of content.prompts)if(p.revisions.some(v=>v.text.trim()))prompts.add(p.id);
  }
  sequences.forEach((q,index)=>{
    for(const clip of pictureClips(q)){
      const parked=clip.stackOrigin;
      for(const c of parked?[clip,parked.base,...parked.layers.map(l=>l.clip)]:[clip]){
        const active=index===0&&clip===c;
        stack(c.takeStack,active);
        stack(c.cameraAudio?.takeStack,active);
        for(const take of c.takeDrafts??[]){
          drafts.add(take.takeId);
          collect(take.content);
        }
        if(!c.bundle)continue;
        collect(c.bundle.draft);
        for(const version of c.bundle.versions){
          versions.add(version.id);
          collect(version.content);
          stack(version.picture);
        }
      }
    }
  });
  return {currentSources:current.size,takeSources:sources.size,comps:comps.size,
    bundlePrompts:prompts.size,takeDrafts:drafts.size,bundleVersions:versions.size};
}

const audioIds = (a: SequenceAudio) => [a.assetId, ...(a.cue?.takes ?? []).map((t) => t.assetId)];
export const contentIds = (c: BundleContent) => [
  ...referenceIds(c.shootingDraft?.plan),
  ...(c.frameIds ?? []),
  ...c.media.flatMap((m) => [m.assetId, ...(m.range?.sources ?? [])]),
  ...c.audio.flatMap(audioIds),
];
export function sessionAssetIds(q: ProductionSequence) {
  return [
    ...(q.session?.script?.links ?? []).map((l) => l.assetId),
    ...(q.session?.continuity ?? []).flatMap((v) => [...v.frameIds, ...v.edges.map((e) => e.assetId)]),
    ...(q.session?.soundRequests ?? []).flatMap((r) => r.sourceIds),
    ...(q.session?.voices ?? []).flatMap((v) => (v.referenceId ? [v.referenceId] : [])),
    ...q.audio.filter((a) => a.cue).flatMap(audioIds),
    ...pictureClips(q).flatMap(c=>c.stackOrigin?[c.stackOrigin.base,...c.stackOrigin.layers.map(l=>l.clip)]
      .flatMap(v=>[v.assetId,v.upscale?.originalAssetId,v.upscale?.upscaledAssetId,
        ...(v.takeStack?.comps??[]).flatMap(comp=>comp.segments.map(s=>s.assetId))].filter(Boolean) as string[]):[]),
    ...pictureClips(q).flatMap(c=>[c,...(c.stackOrigin?[c.stackOrigin.base,...c.stackOrigin.layers.map(l=>l.clip)]:[])])
    .flatMap((c) => [
      ...(c.takeDrafts??[]).flatMap(d=>contentIds(d.content)),
      ...(c.takeStack?.imports ?? []).map((t) => t.assetId),
      ...(c.cameraAudio ? [c.cameraAudio.assetId,
        ...(c.cameraAudio.takeStack?.imports??[]).map(t=>t.assetId),
        ...(c.cameraAudio.takeStack?.comps??[]).flatMap(comp=>comp.segments.map(s=>s.assetId))] : []),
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
  const source = q.audio.find((a) => a.cue?.id === cueId);
  const plans = new Set(
    q.session?.continuity?.filter((r) => r.cues.some((x) => x.id === source?.id)).map((r) => r.id),
  );
  return pictureClips(q)
    .filter(
      (c) =>
        c.bundle?.draft.media.some((m) => m.range?.cueIds.includes(cueId)) ||
        plans.has(c.bundle?.draft.continuationId),
    )
    .map((c) => c.id);
}
export function inspectSession(q: ProductionSequence) {
  return {
    scene: q.session?.id,
    script: q.session?.script && {
      id: q.session.script.id,
      packageId: q.session.script.source.packageId,
      revision: q.session.script.revision,
      shots: q.session.script.slots,
      missing: q.session.script.source.assets
        .filter((a) => !q.session.script.links.some((l) => l.refId === a.id))
        .map((a) => a.id),
    },
    sampleRate: AUDIO_RATE,
    fps: q.fps,
    samples: sceneEnd(q),
    assets: [...new Set(sessionAssetIds(q))],
    beats: q.session?.beats ?? [],
    shots: pictureClips(q).map((c) => ({
      clipId: c.id,
      bundleId: c.bundle?.id,
      script: c.bundle?.draft.script?.slot,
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
