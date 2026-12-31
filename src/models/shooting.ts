import type { ProductionAsset } from './assets';
import { validSceneRules, type SceneRules } from './sceneRules';

export const referenceRoles = [
  'Character',
  'Location',
  'Wardrobe',
  'Appearance',
  'Object',
  'Style',
  'Storyboard',
  'Composition',
  'Motion',
  'Camera',
  'Lighting',
  'Dialogue',
  'Sound',
  'Story',
  'Direction',
  'State',
  'Other',
] as const;
export type ReferenceRole = (typeof referenceRoles)[number];
export const trackColors = ['#2dd4bf', '#c4b5fd', '#fbbf24', '#7dd3fc', '#fda4af'] as const;
// Lives on the timed region so cutting a plan down to a take never leaves external member IDs.
export type ReferenceBundle = { id: string; name: string };
export type ReferenceRegion = {
  id: string;
  refBundle?: ReferenceBundle;
  inFrame: number;
  outFrame: number;
} & (
  | {
      kind: 'media';
      assetIds: string[];
      sheetId?: string;
      sourceIn: number;
      sourceDuration?: number;
      usage: 'preview' | 'reference';
      previewOnly?: boolean;
    }
  | { kind: 'text'; text: string }
  | { kind: 'state'; field: string; value: string | null }
  | { kind: 'settings'; values: Settings }
);
type Settings = Record<string, string | number | boolean>;
export interface ReferenceTrack {
  id: string;
  label: string;
  role: ReferenceRole;
  subjectId?: string;
  color: string;
  mute: boolean;
  solo: boolean;
  locked: boolean;
  regions: ReferenceRegion[];
}
export const shootingTargets = ['V1', 'V2', 'V3', 'V4', 'V5'] as const;
export type ShootingTarget = (typeof shootingTargets)[number];
export function isShootingTarget(target: unknown): target is ShootingTarget {
  return shootingTargets.some(key => key === target);
}
export interface ShootingDirectorState {
  firstFrameAssetId?:string;
  lastFrameAssetId?:string;
  modality?: 'video' | 'image';
  draftVideo?: boolean;
  boardSettings?: Settings;
  modelId?: string;
  resolution?: string;
  spanSec?: number;
  fineSpan?: boolean;
  target?: ShootingTarget;
  directionText?: string;
  promptOverride?: string | null;
  cinemaOverride?: Settings;
  excludedIds?: string[];
  enhanceEngine?: 'kie-deepseek' | 'kie-gemini' | 'local';
  enhanceStyle?: 'tight' | 'cinematic' | 'vivid';
  sceneRules?: SceneRules;
}
export interface ShootingPlan {
  version: 1;
  fps: number;
  durationFrames: number;
  tracks: ReferenceTrack[];
  defaults?: Settings;
  directorState?: ShootingDirectorState;
}
export const emptyPlan = (fps: number): ShootingPlan => ({ version: 1, fps, durationFrames: 300 * fps, tracks: [] });
export const referenceIds = (plan?: ShootingPlan) =>
  [...(plan?.tracks.flatMap(t=>t.regions.flatMap(r=>r.kind==='media'?r.assetIds:[]))??[]),
    ...[plan?.directorState?.firstFrameAssetId,plan?.directorState?.lastFrameAssetId].filter((v):v is string=>!!v)];

const validId = (s: unknown): s is string => typeof s === 'string' && !!s.trim() && s.length <= 100;
const settingsOK = (s: Settings) =>
  s &&
  typeof s === 'object' &&
  !Array.isArray(s) &&
  Object.entries(s).every(
    ([k, v]) =>
      validId(k) && (Number.isFinite(v) || typeof v === 'boolean' || (typeof v === 'string' && v.length <= 1000)),
  );
const validDirectorState = (d: ShootingDirectorState): boolean => {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return false;
  if ([d.firstFrameAssetId,d.lastFrameAssetId].some(id=>id!==undefined&&!validId(id)))return false;
  if (d.draftVideo!==undefined&&typeof d.draftVideo!=='boolean')return false;
  if (d.boardSettings!==undefined&&!settingsOK(d.boardSettings))return false;
  if (d.modality !== undefined && d.modality !== 'video' && d.modality !== 'image') return false;
  if (d.modelId !== undefined && (typeof d.modelId !== 'string' || d.modelId.length > 200)) return false;
  if (d.resolution !== undefined && (typeof d.resolution !== 'string' || d.resolution.length > 40)) return false;
  if (d.spanSec !== undefined && (typeof d.spanSec !== 'number' || !Number.isFinite(d.spanSec) || d.spanSec <= 0 || d.spanSec > 300)) return false;
  if (d.fineSpan !== undefined && typeof d.fineSpan !== 'boolean') return false;
  if (d.target !== undefined && !isShootingTarget(d.target)) return false;
  if (d.directionText !== undefined && (typeof d.directionText !== 'string' || d.directionText.length > 20000)) return false;
  if (d.promptOverride !== undefined && d.promptOverride !== null && (typeof d.promptOverride !== 'string' || d.promptOverride.length > 20000)) return false;
  if (d.cinemaOverride !== undefined && !settingsOK(d.cinemaOverride)) return false;
  if (d.excludedIds !== undefined && (!Array.isArray(d.excludedIds) || d.excludedIds.length > 500 || !d.excludedIds.every((id) => typeof id === 'string' && id.length <= 200))) return false;
  if (d.enhanceEngine !== undefined && !['kie-deepseek', 'kie-gemini', 'local'].includes(d.enhanceEngine)) return false;
  if (d.enhanceStyle !== undefined && !['tight', 'cinematic', 'vivid'].includes(d.enhanceStyle)) return false;
  if (d.sceneRules !== undefined && !validSceneRules(d.sceneRules)) return false;
  return true;
};
export function validPlan(p: ShootingPlan, fps: number, assets: ProductionAsset[], allowMissing = false) {
  if (
    !p ||
    p.version !== 1 ||
    p.fps !== fps ||
    !Number.isSafeInteger(p.durationFrames) ||
    p.durationFrames < 1 ||
    !Array.isArray(p.tracks) ||
    (p.defaults !== undefined && !settingsOK(p.defaults)) ||
    (p.directorState !== undefined && !validDirectorState(p.directorState))
  )
    return false;
  const seen = new Set<string>();
  const bundleNames = new Map<string, string>();
  const unique = (id: string) => validId(id) && !seen.has(id) && seen.add(id);
  const byId = new Map(assets.map((a) => [a.id, a]));
  for(const id of [p.directorState?.firstFrameAssetId,p.directorState?.lastFrameAssetId]){
    if(id&&byId.get(id)?.kind!=='image'&&!(allowMissing&&!byId.has(id)))return false;
  }
  return p.tracks.every(
    (t) =>
      t &&
      unique(t.id) &&
      referenceRoles.includes(t.role) &&
      typeof t.label === 'string' &&
      !!t.label.trim() &&
      t.label.length <= 200 &&
      (t.subjectId === undefined || validId(t.subjectId)) &&
      typeof t.color === 'string' &&
      /^#[\da-f]{6}$/i.test(t.color) &&
      [t.mute, t.solo, t.locked].every((v) => typeof v === 'boolean') &&
      Array.isArray(t.regions) &&
      t.regions.every((r) => {
        if (
          !r ||
          !unique(r.id) ||
          !Number.isSafeInteger(r.inFrame) ||
          r.inFrame < 0 ||
          !Number.isSafeInteger(r.outFrame) ||
          r.outFrame <= r.inFrame ||
          r.outFrame > p.durationFrames
        )
          return false;
        if (r.refBundle !== undefined) {
          const b = r.refBundle;
          if (!b || !validId(b.id) || !validId(b.name) || (bundleNames.has(b.id) && bundleNames.get(b.id) !== b.name))
            return false;
          bundleNames.set(b.id, b.name);
        }
        if (r.kind === 'text') return typeof r.text === 'string' && r.text.length <= 10000;
        if (r.kind === 'settings') return !!settingsOK(r.values);
        if (r.kind === 'state')
          return validId(r.field) && (r.value === null || (typeof r.value === 'string' && r.value.length <= 1000));
        if (
          r.kind !== 'media' ||
          !Array.isArray(r.assetIds) ||
          !r.assetIds.length ||
          new Set(r.assetIds).size !== r.assetIds.length ||
          !['preview', 'reference'].includes(r.usage) ||
          (r.previewOnly!==undefined && typeof r.previewOnly!=='boolean') ||
          !Number.isFinite(r.sourceIn) ||
          r.sourceIn < 0 ||
          (r.sheetId !== undefined && !validId(r.sheetId))
        )
          return false;
        return r.assetIds.every((id) => {
          const a = byId.get(id);
          if (!a)return allowMissing&&validId(id);
          if (a.kind === 'archive') return false;
          if (a.kind === 'image') return r.sourceIn === 0 && r.sourceDuration === undefined;
          const d = r.sourceDuration;
          return (
            !r.sheetId &&
            r.assetIds.length === 1 &&
            d !== undefined &&
            Number.isFinite(d) &&
            d > 0 &&
            (!a.metadata.duration || d <= a.metadata.duration + 0.001) &&
            r.sourceIn + (r.outFrame - r.inFrame) / fps <= d + 1e-6
          );
        });
      }),
  );
}

export function editRegion(
  r: ReferenceRegion,
  edge: 'move' | 'left' | 'right',
  delta: number,
  fps: number,
): ReferenceRegion {
  const timed = r.kind === 'media' && r.sourceDuration !== undefined;
  if (edge === 'move') {
    const shift = Math.max(-r.inFrame, delta);
    return { ...r, inFrame: r.inFrame + shift, outFrame: r.outFrame + shift };
  }
  if (edge === 'left') {
    const shift = Math.min(
      r.outFrame - r.inFrame - 1,
      Math.max(-r.inFrame, delta, timed ? -Math.floor(r.sourceIn * fps + 1e-6) : -Infinity),
    );
    const inFrame = r.inFrame + shift;
    return timed ? { ...r, inFrame, sourceIn: Math.max(0, r.sourceIn + shift / fps) } : { ...r, inFrame };
  }
  const max = timed ? r.inFrame + Math.floor((r.sourceDuration! - r.sourceIn) * fps + 1e-6) : Infinity;
  return { ...r, outFrame: Math.min(max, Math.max(r.inFrame + 1, r.outFrame + delta)) };
}

export function convertPlan(p: ShootingPlan, fps: number): ShootingPlan {
  const convert = (v: number) => Math.round((v * fps) / p.fps);
  return {
    ...p,
    fps,
    durationFrames: convert(p.durationFrames),
    tracks: p.tracks.map((t) => ({
      ...t,
      regions: t.regions.map((r) => ({
        ...r,
        inFrame: convert(r.inFrame),
        outFrame: convert(r.outFrame),
      })),
    })),
  };
}

export type Binding = { track: ReferenceTrack; region: ReferenceRegion; sourceIn: number; sourceOut: number };
// Segment edges belong to the whole timeline. A single media region can span
// several segments (e.g. a still starts on the last frame of a long video).
// Resolve its requested source window once, retaining distinct cuts and tracks.
export function mediaBindings(segments: {bindings: Binding[]}[]): Binding[] {
  const windows = new Map<ReferenceRegion, Binding>();
  for (const segment of segments) for (const binding of segment.bindings) {
    const {region, sourceOut} = binding;
    if (region.kind !== 'media') continue;
    const window = windows.get(region);
    if (window) window.sourceOut = sourceOut;
    else windows.set(region, {...binding});
  }
  return [...windows.values()];
}

type ContextOptions = { project?: Settings; override?: Settings };
export function indexPlan(plan: ShootingPlan) {
  const solo = plan.tracks.some((t) => t.solo);
  // State events end at the next change of the same field, including explicit clears.
  const entries = plan.tracks
    .filter((t) => !t.mute && (!solo || t.solo))
    .flatMap((track) => {
      const states = new Map<string, number>();
      return [...track.regions]
        .sort((a, b) => b.inFrame - a.inFrame || b.id.localeCompare(a.id))
        .map((region) => {
          let end = region.outFrame;
          if (region.kind === 'state') {
            end = states.get(region.field) ?? plan.durationFrames;
            states.set(region.field, region.inFrame);
          }
          return { track, region, end };
        })
        .reverse();
    });
  const edges = [...new Set(entries.flatMap((e) => [e.region.inFrame, e.end]))].sort((a, b) => a - b);
  function segment(start: number, end: number, opts: ContextOptions) {
    const bindings: Binding[] = [],
      conflicts = new Set<string>();
    const fields = new Map<string, Settings[string]>();
    for (const e of entries) {
      const { region: r, track } = e;
      if (start < r.inFrame || start >= e.end) continue;
      if (r.kind === 'state' && r.value === null) continue;
      const values = r.kind === 'settings' ? r.values : r.kind === 'state' ? { [r.field]: r.value! } : {};
      for (const [field, value] of Object.entries(values)) {
        const k = track.subjectId ? track.subjectId + '.' + field : field;
        if (fields.has(k) && fields.get(k) !== value) conflicts.add(k);
        fields.set(k, value);
      }
      const at = (f: number) =>
        r.kind === 'media' && r.sourceDuration !== undefined ? r.sourceIn + (f - r.inFrame) / plan.fps : 0;
      bindings.push({ track, region: r, sourceIn: at(start), sourceOut: at(end) });
    }
    return {
      start,
      end,
      bindings,
      conflicts: [...conflicts],
      settings: { ...opts.project, ...plan.defaults, ...Object.fromEntries(fields), ...opts.override },
    };
  }
  return {
    resolveAt: (frame: number, opts: ContextOptions = {}) => segment(frame, frame + 1, opts),
    resolveRange: (start: number, end: number, opts: ContextOptions = {}) => {
      if (end <= start) return [];
      const points = [start, ...edges.filter((f) => f > start && f < end), end];
      return points.slice(1).map((f, i) => segment(points[i], f, opts));
    },
  };
}
