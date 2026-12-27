import { bounceChanged, restrictedAudio } from './soundPlan';
import { findModel } from './registry';
import { createLocalId } from '../lib/localId';
import type { ProductionAsset, ProductionSequence } from './assets';
import { pictureLocation, promptText, resolvedDirection, type ShotBundle } from './productionSession';
import { emptyPlan, trackColors, validPlan, type ReferenceRole, type ShootingPlan } from './shooting';
import { independentShot } from './shootingBundles';
import type { ShootingTakeStore } from './shootingTakes';

export interface SessionShot {
  clipId: string;
  anchorFrame: number;
  bundle: ShotBundle;
}
function roleFor(asset: ProductionAsset): ReferenceRole {
  if (asset.kind === 'audio') return asset.role === 'voice' ? 'Dialogue' : 'Sound';
  if (asset.kind === 'video') return 'Motion';
  const roles = {
    character: 'Character',
    location: 'Location',
    style: 'Style',
    object: 'Object',
    storyboard: 'Storyboard',
  } as const;
  return roles[asset.role] ?? 'Composition';
}

// Make a separate Shooting work copy. Retain saved camera, lighting, motion,
// wardrobe and timed states from the source take, including their solo/mute
// choices. The live scene-wide Shooting plan and old submissions stay intact.
export function sessionShooting(
  q: ProductionSequence,
  clipId: string,
  assets: ProductionAsset[],
  store?: ShootingTakeStore,
) {
  const loc = pictureLocation(q, clipId);
  if (!loc?.clip.bundle) throw Error('Choose a Bundle first.');
  const b = loc.clip.bundle,
    d = b.draft;
  const parent = store?.snapshots.find((s) => s.snapshotId === b.parentTakeId);
  const branch =
    parent?.bundle && parent.shotId !== b.shotId
      ? independentShot(parent, parent.sequenceId, loc.offset)
      : undefined;
  const plan: ShootingPlan =
    branch?.plan ?? (parent?.bundle ? structuredClone(parent.bundle.plan) : emptyPlan(q.fps));
  const fps = plan.fps;
  const anchorFrame = branch?.anchorFrame ?? parent?.anchorFrame ?? Math.round(loc.offset * fps);
  const continuation = q.session?.continuity?.find((v) => v.id === d.continuationId);
  const duration = parent?.bundle
    ? (parent.requestRange[1] - parent.anchorFrame) / fps
    : (continuation?.seconds ?? loc.duration);
  if (duration > 300) throw Error('Trim the shot to at most five minutes before opening in Shooting.');
  const end = anchorFrame + Math.max(1, Math.round(duration * fps));
  plan.durationFrames = Math.ceil(Math.max(plan.durationFrames, end));
  const inputs = d.media.filter((m) => m.role === 'Reference' || m.role === 'Guide');
  for (const link of inputs)
    if (
      link.role === 'Reference' &&
      ((link.range && bounceChanged(q, link.range)) || restrictedAudio(q, link.assetId))
    )
      throw Error('This audio reference is outdated or local only. Re-bounce it or mark it as Guide.');
  const remaining = new Set(inputs.map((m) => m.assetId));
  const dir = plan.directorState ?? {
    ...q.shooting?.directorState,
    firstFrameAssetId: undefined,
    lastFrameAssetId: undefined,
    excludedIds: [],
  };
  if (d.frameIds?.length) {
    dir.firstFrameAssetId = d.frameIds[0];
    dir.lastFrameAssetId = d.frameIds[1];
    if (continuation) {
      dir.modelId = findModel(continuation.modelId)?.id;
      dir.modality = 'video';
      if (typeof continuation.params.resolution === 'string') dir.resolution = continuation.params.resolution;
    }
  }
  for (const key of ['firstFrameAssetId', 'lastFrameAssetId'] as const) {
    if (!inputs.some((m) => m.assetId === dir[key] && m.role === 'Reference')) delete dir[key];
    if (dir[key]) remaining.delete(dir[key]);
  }
  plan.tracks = plan.tracks
    .filter((t) => !(t.role === 'Direction' && t.label === 'Prompt'))
    .map((t) => ({
      ...t,
      regions: t.regions.filter((r) => {
        if (r.kind !== 'media') return true;
        r.assetIds = r.assetIds.filter((id) =>
          inputs.some((m) => m.assetId === id && m.role === (r.usage === 'preview' ? 'Guide' : 'Reference')),
        );
        r.assetIds.forEach((id) => remaining.delete(id));
        return !!r.assetIds.length;
      }),
    }))
    .filter((t) => t.regions.length > 0);
  for (const id of remaining) {
    const asset = assets.find((a) => a.id === id);
    if (!asset || asset.kind === 'archive') throw Error('Missing reference. Relink or remove it before Shooting.');
    const ref =
      inputs.find((m) => m.assetId === id && m.role === 'Reference') ?? inputs.find((m) => m.assetId === id);
    const sourceDuration = asset.kind === 'image' ? undefined : asset.metadata.duration;
    const frames = asset.kind === 'image' ? end - anchorFrame : Math.floor((sourceDuration ?? 0) * fps + 1e-6);
    if (frames < 1) throw Error(asset.name + ' is shorter than one frame or missing duration.');
    const usage = ref.role === 'Guide' || ref.range?.localOnly ? 'preview' : 'reference';
    plan.tracks.push({
      id: createLocalId(),
      role: ref.range ? 'Dialogue' : roleFor(asset),
      label: asset.name.slice(0, 200),
      color: trackColors[plan.tracks.length % trackColors.length],
      solo: false,
      mute: false,
      locked: false,
      regions: [
        {
          id: createLocalId(),
          kind: 'media',
          assetIds: [asset.id],
          usage,
          sourceIn: 0,
          sourceDuration,
          inFrame: anchorFrame,
          outFrame: Math.min(end, anchorFrame + frames),
        },
      ],
    });
  }
  const context = resolvedDirection(q, d);
  const text = [
    ...d.prompts.filter((p) => p.role !== 'Guide' && p.role !== 'Output').map(promptText),
    ...Object.entries(context)
      .filter(([, v]) => v)
      .map(([k, v]) => k + ' · ' + v),
  ].join('\n');
  if (text.length > 20000) throw Error('Shorten the combined direction to 20,000 characters.');
  plan.directorState = {
    ...dir,
    spanSec: duration,
    directionText: text,
    promptOverride: null,
    target: loc.track === 'V1' ? 'V1' : 'V2',
  };
  if (!validPlan(plan, fps, assets)) throw Error('Review source media and duration before opening in Shooting.');
  return {
    plan,
    shot: { anchorFrame, clipId, bundle: structuredClone({ ...b, versions: [] }) } satisfies SessionShot,
  };
}
