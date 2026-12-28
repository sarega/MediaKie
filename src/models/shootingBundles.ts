import type { ProductionAsset, ProductionSequence } from './assets';
import { createLocalId } from '../lib/localId';
import { referenceIds, type ShootingDirectorState, type ShootingPlan } from './shooting';
import type { GenerationPlan } from './shootingCompiler';
import type { ShootingTakeStore, TakeSnapshot } from './shootingTakes';

// A version is an editable branch. The exact plan used on each submission is a
// separate immutable snapshot, even if no setting changed between two takes.
export interface BundleVersion {
  id: string;
  shotId: string;
  parentTakeId: string;
  sequenceId: string;
  ratio: ProductionSequence['ratio'];
  anchorFrame: number;
  plan: ShootingPlan;
}

export function bundlePlan(plan: ShootingPlan, range: [number, number], director: ShootingDirectorState): ShootingPlan {
  const [start, end] = range;
  // Preserve source trims, muted and preview-only inputs, solo flags and state
  // events that still apply. Do not pin unrelated shots in a long sequence.
  const tracks = plan.tracks
    .map((t) => ({
      ...t,
      regions: t.regions.filter((r) => r.inFrame < end && (r.outFrame > start || r.kind === 'state')),
    }))
    .filter((t) => t.regions.length || t.solo);
  return structuredClone({ ...plan, tracks, directorState: director });
}

export function forkBundle(source: TakeSnapshot, sequenceId: string): BundleVersion {
  if (!source.bundle) throw Error('This legacy take has no saved setup.');
  return {
    id: createLocalId(),
    parentTakeId: source.snapshotId,
    sequenceId,
    shotId: source.shotId ?? source.snapshotId,
    ratio: source.bundle.ratio,
    anchorFrame: source.anchorFrame,
    plan: structuredClone(source.bundle.plan),
  };
}

// Start an independent shot at the playhead without modifying the source.
// Keep each media region's time within its file when moving earlier than zero.
export function independentShot(source: TakeSnapshot, sequenceId: string, seconds: number): BundleVersion {
  const version = forkBundle(source, sequenceId);
  shiftShotPlan(version, seconds);
  version.shotId = createLocalId();
  return version;
}

export function shiftShotPlan(version:Pick<BundleVersion,'plan'|'anchorFrame'>,seconds:number) {
  const fps = version.plan.fps;
  const start = Math.max(0, Math.round(seconds * fps));
  const delta = start - version.anchorFrame;
  version.anchorFrame = start;
  version.plan.durationFrames = Math.max(version.plan.durationFrames, version.plan.durationFrames + delta);
  for (const track of version.plan.tracks) {
    track.regions = track.regions.map((r) => {
      const shifted = r.inFrame + delta;
      const inFrame = Math.max(0, shifted);
      const outFrame = Math.max(inFrame + 1, r.outFrame + delta);
      if (r.kind === 'media' && r.sourceDuration !== undefined && shifted < 0)
        return { ...r, inFrame, outFrame, sourceIn: r.sourceIn - shifted / fps };
      return { ...r, inFrame, outFrame };
    });
  }
}

export function putVersion(store: ShootingTakeStore, version: BundleVersion): ShootingTakeStore {
  const versions = store.versions ?? [];
  return {
    ...store,
    versions: versions.some((v) => v.id === version.id)
      ? versions.map((v) => (v.id === version.id ? version : v))
      : [...versions, version],
  };
}

export function missingInputs(plan: ShootingPlan, assets: ProductionAsset[]) {
  const ids = new Set(assets.map((a) => a.id));
  return [...new Set(referenceIds(plan))].filter((id) => !ids.has(id));
}
export function relinkInput(plan: ShootingPlan, oldId: string, newAsset: ProductionAsset): ShootingPlan {
  const replace = (ids: string[]) => [...new Set(ids.map((id) => (id === oldId ? newAsset.id : id)))];
  const tracks = plan.tracks.map((t) => ({
    ...t,
    regions: t.regions.map((r) => {
      if (r.kind !== 'media' || !r.assetIds.includes(oldId)) return r;
      return {
        ...r,
        assetIds: replace(r.assetIds),
        sourceDuration: r.sourceDuration === undefined ? undefined : (newAsset.metadata.duration ?? r.sourceDuration),
      };
    }),
  }));
  const d = plan.directorState;
  const directorState = d && {
    ...d,
    firstFrameAssetId: d.firstFrameAssetId === oldId ? newAsset.id : d.firstFrameAssetId,
    lastFrameAssetId: d.lastFrameAssetId === oldId ? newAsset.id : d.lastFrameAssetId,
    excludedIds: d.excludedIds && replace(d.excludedIds),
  };
  return { ...plan, tracks, directorState };
}

// A request contains media URLs (sometimes expiring or access-bearing). Persist
// references by stable identity, never by the URL, in the parameter inspector.
export function snapshotParameters(params: Record<string, unknown>, plan: GenerationPlan) {
  const byUrl = new Map(plan.manifest.map((m) => [m.url, m.assetId]));
  return JSON.parse(
    JSON.stringify(params, (key, value) => {
      if (key === '__layerRequestId' || /token|secret|password|api[_-]?key|authorization/i.test(key)) return undefined;
      if (typeof value !== 'string') return value;
      if (value && byUrl.has(value)) return { assetId: byUrl.get(value) };
      return /^(?:https?:|data:|blob:|file:|\/library\/|\/projects\/|\/shared-library\/)/i.test(value)
        ? undefined
        : value;
    }),
  ) as Record<string, unknown>;
}

export function sameRequest(
  s: TakeSnapshot,
  shotId: string,
  plan: GenerationPlan,
  resolution: string,
  ratio: string,
  prompt: string,
  params: Record<string, unknown>,
) {
  return (
    s.shotId === shotId &&
    s.modelId === plan.capability.logicalId &&
    s.bundle?.director.resolution === resolution &&
    s.bundle?.ratio === ratio &&
    s.compiledPrompt.trim() === prompt.trim() &&
    s.requestRange[0] === plan.requestRange[0] &&
    s.requestRange[1] === plan.requestRange[1] &&
    JSON.stringify(s.bundle.parameters) === JSON.stringify(params) &&
    JSON.stringify(s.manifest) === JSON.stringify(plan.manifest.map(({ url, ...m }) => m))
  );
}
