import { emptyStudio, type ProductionSequence, type ProductionStudio, type SequenceAudio, type SequenceClip, type SequenceOverlay, type SequenceTitle, type TimelineMarker } from './assets';
import { sequenceLayout, timelineTotalDuration } from './sequence';

export const MASTER_SEQUENCE_ID = 'master_cut';
export const sceneSequenceId = (sceneId: string) => `scene_${sceneId}`.slice(0, 100);
export const sequenceIdentity = (studio: ProductionStudio) => studio.activeSequence || { id: 'main', name: 'Main edit' };

export type SequenceKind = 'scene' | 'master' | 'edit';

export interface StudioSequenceEntry {
  id: string;
  name: string;
  kind: SequenceKind;
  sceneId?: string;
  clipCount: number;
  durationSec: number;
  isActive: boolean;
  sequence: ProductionSequence;
}

export function sequenceKindFor(id: string, studio: ProductionStudio): { kind: SequenceKind; sceneId?: string } {
  if (id === MASTER_SEQUENCE_ID || id.startsWith('master_')) return { kind: 'master' };
  const matchedScene = studio.scenes.find((s) => sceneSequenceId(s.id) === id);
  if (matchedScene) return { kind: 'scene', sceneId: matchedScene.id };
  return { kind: 'edit' };
}

export function switchSequence(studio: ProductionStudio, id: string): ProductionStudio {
  const active = sequenceIdentity(studio);
  if (active.id === id) return studio;
  const target = studio.savedSequences?.find((item) => item.id === id);
  if (!target) return studio;
  return {
    ...studio,
    activeSequence: { id: target.id, name: target.name },
    sequence: target.sequence,
    savedSequences: [
      ...(studio.savedSequences || []).filter((item) => item.id !== id),
      { ...active, sequence: studio.sequence },
    ],
  };
}

export function newSequence(studio: ProductionStudio, id: string, name: string): ProductionStudio {
  const active = sequenceIdentity(studio);
  if (!name.trim() || !id || id === active.id || studio.savedSequences?.some((v) => v.id === id) || (studio.savedSequences?.length || 0) >= 99) {
    return studio;
  }
  const { ratio, resolution, fps, frameSize } = studio.sequence;
  return {
    ...studio,
    activeSequence: { id, name: name.trim().slice(0, 200) },
    sequence: { ...emptyStudio().sequence, binAssetIds: [], ratio, resolution, fps, frameSize },
    savedSequences: [...(studio.savedSequences || []), { ...active, sequence: studio.sequence }],
  };
}

/**
 * Generates a clean versioned copy name, e.g. "Scene 1" -> "Scene 1 (v2)",
 * or "Main edit (v2)" -> "Main edit (v3)", avoiding collisions with existing names.
 */
export function suggestDuplicateName(sourceName: string, existingNames: string[]): string {
  const clean = (sourceName || 'Edit').trim();
  const base = clean.replace(/\s*\(v(\d+)\)\s*$/i, '').trim() || clean;
  const taken = new Set(existingNames.map((n) => n.trim().toLowerCase()));
  let version = 2;
  const m = clean.match(/\s*\(v(\d+)\)\s*$/i);
  if (m) version = Math.max(2, Number(m[1]) + 1);
  while (taken.has(`${base} (v${version})`.toLowerCase()) && version < 999) {
    version++;
  }
  return `${base} (v${version})`.slice(0, 200);
}

/**
 * Deep-clones an existing scene or timeline (Main edit, Scene, Master Cut, or
 * standalone edit) into a brand-new independent version so edits on the copy
 * never affect the original. When duplicating a Studio Scene, also duplicates
 * the linked Board scene entry & shots right after the source scene.
 */
export function duplicateSequence(
  studio: ProductionStudio,
  sourceId: string,
  newId: string,
  newName: string,
  options?: { asScene?: boolean; newSceneId?: string; makeShotId?: () => string },
): ProductionStudio {
  const cleanName = newName.trim().slice(0, 200);
  if (!cleanName || !newId || (studio.savedSequences?.length || 0) >= 99) return studio;

  const active = sequenceIdentity(studio);
  const sourceEntry =
    active.id === sourceId
      ? { id: active.id, name: active.name, sequence: studio.sequence }
      : studio.savedSequences?.find((item) => item.id === sourceId);
  if (!sourceEntry) return studio;

  const clonedSequence: ProductionSequence = JSON.parse(JSON.stringify(sourceEntry.sequence));
  const { kind, sceneId: sourceSceneId } = sequenceKindFor(sourceEntry.id, studio);

  let nextScenes = studio.scenes;
  let nextShots = studio.shots;
  let targetId = newId;

  if (kind === 'scene' && sourceSceneId && options?.asScene !== false && options?.newSceneId) {
    targetId = sceneSequenceId(options.newSceneId);
    const srcSceneIdx = studio.scenes.findIndex((s) => s.id === sourceSceneId);
    const srcScene = srcSceneIdx >= 0 ? studio.scenes[srcSceneIdx] : undefined;
    const dupScene = {
      id: options.newSceneId,
      title: cleanName,
      notes: srcScene?.notes || '',
    };
    nextScenes = [...studio.scenes];
    if (srcSceneIdx >= 0) nextScenes.splice(srcSceneIdx + 1, 0, dupScene);
    else nextScenes.push(dupScene);

    const srcShots = studio.shots.filter((sh) => sh.sceneId === sourceSceneId);
    if (srcShots.length > 0 && options.makeShotId) {
      const clonedShots = srcShots.map((sh) => ({
        ...JSON.parse(JSON.stringify(sh)),
        // A new shot can reuse the guide, but sending it to a model is a
        // separate choice for that shot.
        ...(sh.workshopUses && { workshopUses: sh.workshopUses.map(u => ({ ...u, send: false })) }),
        id: options.makeShotId!(),
        sceneId: options.newSceneId!,
      }));
      nextShots = [...studio.shots, ...clonedShots];
    }
  }

  if (targetId === active.id || studio.savedSequences?.some((v) => v.id === targetId)) {
    return studio;
  }

  return {
    ...studio,
    scenes: nextScenes,
    shots: nextShots,
    activeSequence: { id: targetId, name: cleanName },
    sequence: clonedSequence,
    savedSequences: [...(studio.savedSequences || []), { ...active, sequence: studio.sequence }],
  };
}

/**
 * Lists every sequence in the project (active + saved), ordered as:
 * 1. Master Cut(s)
 * 2. Scene timelines (following studio.scenes story order)
 * 3. Standalone edits / sessions
 */
export function listStudioSequences(studio: ProductionStudio): StudioSequenceEntry[] {
  const active = sequenceIdentity(studio);
  const raw: { id: string; name: string; sequence: ProductionSequence; isActive: boolean }[] = [
    { id: active.id, name: active.name, sequence: studio.sequence, isActive: true },
    ...(studio.savedSequences || []).map((s) => ({ id: s.id, name: s.name, sequence: s.sequence, isActive: false })),
  ];
  const sceneOrder = new Map(studio.scenes.map((s, i) => [sceneSequenceId(s.id), i]));
  const entries: StudioSequenceEntry[] = raw.map((item) => {
    const { kind, sceneId } = sequenceKindFor(item.id, studio);
    const clipCount = item.sequence.clips.length + (item.sequence.overlays?.length || 0);
    return {
      ...item,
      kind,
      sceneId,
      clipCount,
      durationSec: timelineTotalDuration(item.sequence),
    };
  });
  return entries.sort((a, b) => {
    const rank = (k: SequenceKind) => (k === 'master' ? 0 : k === 'scene' ? 1 : 2);
    if (rank(a.kind) !== rank(b.kind)) return rank(a.kind) - rank(b.kind);
    if (a.kind === 'scene' && b.kind === 'scene') {
      return (sceneOrder.get(a.id) ?? 999) - (sceneOrder.get(b.id) ?? 999);
    }
    return a.name.localeCompare(b.name, undefined, { numeric: true });
  });
}

/**
 * Opens (or creates if missing) the timeline session linked to a Studio Scene.
 * Syncs the timeline display name with the Scene title.
 */
export function openSceneSequence(studio: ProductionStudio, sceneId: string): ProductionStudio {
  const scene = studio.scenes.find((s) => s.id === sceneId);
  if (!scene) return studio;
  const targetId = sceneSequenceId(scene.id);
  const title = (scene.title || 'Untitled Scene').trim().slice(0, 200);
  const active = sequenceIdentity(studio);
  if (active.id === targetId) {
    return active.name === title ? studio : { ...studio, activeSequence: { id: targetId, name: title } };
  }
  const exists = studio.savedSequences?.some((s) => s.id === targetId);
  if (exists) {
    const switched = switchSequence(studio, targetId);
    return { ...switched, activeSequence: { id: targetId, name: title } };
  }
  return newSequence(studio, targetId, title);
}

/**
 * Renames a Studio Scene and keeps its linked timeline session name in sync.
 */
export function renameSceneWithSequence(studio: ProductionStudio, sceneId: string, nextTitle: string): ProductionStudio {
  const targetId = sceneSequenceId(sceneId);
  const cleanName = (nextTitle.trim() || 'Untitled Scene').slice(0, 200);
  const scenes = studio.scenes.map((s) => (s.id === sceneId ? { ...s, title: nextTitle } : s));
  const active = sequenceIdentity(studio);
  const activeSequence = active.id === targetId ? { id: active.id, name: cleanName } : studio.activeSequence;
  const savedSequences = studio.savedSequences?.map((item) =>
    item.id === targetId ? { ...item, name: cleanName } : item,
  );
  return { ...studio, scenes, ...(activeSequence ? { activeSequence } : {}), ...(savedSequences ? { savedSequences } : {}) };
}

/**
 * Creates a brand-new Scene in Studio Board AND creates/switches to its linked
 * empty timeline session in one step.
 */
export function createSceneAndSequence(studio: ProductionStudio, sceneId: string, title: string): ProductionStudio {
  const cleanTitle = (title.trim() || `Scene ${studio.scenes.length + 1}`).slice(0, 200);
  const withScene: ProductionStudio = {
    ...studio,
    scenes: [...studio.scenes, { id: sceneId, title: cleanTitle, notes: '' }],
  };
  return openSceneSequence(withScene, sceneId);
}

export interface AssembleMasterResult {
  studio: ProductionStudio;
  assembledCount: number;
  totalDurationSec: number;
  masterId: string;
}

/**
 * Assembles multiple scene/edit timelines in the given order into a single
 * non-destructive Master Cut timeline (preserving V1 clips/gaps, overlays,
 * audio, titles, adjustments, and adding scene boundary markers).
 */
export function assembleMasterCut(
  studio: ProductionStudio,
  sourceIds: string[],
  masterName = 'Master Cut',
): AssembleMasterResult {
  const all = listStudioSequences(studio);
  const byId = new Map(all.map((e) => [e.id, e]));
  const sources = sourceIds
    .map((id) => byId.get(id))
    .filter((e): e is StudioSequenceEntry => Boolean(e) && e.id !== MASTER_SEQUENCE_ID);

  const { ratio, resolution, fps, frameSize } = studio.sequence;
  const clips: SequenceClip[] = [];
  const overlays: SequenceOverlay[] = [];
  const audio: SequenceAudio[] = [];
  const titles: SequenceTitle[] = [];
  const adjustments: NonNullable<ProductionSequence['adjustments']> = [];
  const markers: TimelineMarker[] = [];
  const binSet = new Set<string>();

  let cursor = 0;
  let assembledCount = 0;

  sources.forEach((src, sIdx) => {
    const seq = src.sequence;
    const dur = timelineTotalDuration(seq);
    if (dur <= 0 && !seq.clips.length && !seq.audio.length && !(seq.overlays?.length)) return;
    assembledCount++;
    const prefix = `m${sIdx}_`;

    markers.push({
      id: `${prefix}marker`,
      time: Math.round(cursor * fps) / fps,
      label: src.name,
      color: 'violet',
    });

    const v1Layout = sequenceLayout(seq.clips, seq.fps || fps);
    v1Layout.forEach(({ clip, offset }, cIdx) => {
      clips.push({
        ...clip,
        id: `${prefix}v1_${cIdx}_${clip.id}`.slice(0, 96),
        offset: Math.round((cursor + offset) * fps) / fps,
        groupId: undefined,
      });
      binSet.add(clip.assetId);
    });

    (seq.overlays || []).forEach((ov, oIdx) => {
      overlays.push({
        ...ov,
        id: `${prefix}ov_${oIdx}_${ov.id}`.slice(0, 96),
        offset: Math.round((cursor + ov.offset) * fps) / fps,
        groupId: undefined,
      });
      binSet.add(ov.assetId);
    });

    seq.audio.forEach((a, aIdx) => {
      audio.push({
        ...a,
        id: `${prefix}aud_${aIdx}_${a.id}`.slice(0, 96),
        offset: Math.round((cursor + a.offset) * fps) / fps,
        groupId: undefined,
      });
      binSet.add(a.assetId);
    });

    (seq.titles || []).forEach((t, tIdx) => {
      titles.push({
        ...t,
        id: `${prefix}ttl_${tIdx}_${t.id}`.slice(0, 96),
        offset: Math.round((cursor + t.offset) * fps) / fps,
      });
    });

    (seq.adjustments || []).forEach((adj, jIdx) => {
      adjustments.push({
        ...adj,
        id: `${prefix}adj_${jIdx}_${adj.id}`.slice(0, 96),
        offset: Math.round((cursor + adj.offset) * fps) / fps,
      });
    });

    (seq.binAssetIds || []).forEach((id) => binSet.add(id));
    cursor = Math.round((cursor + dur) * fps) / fps;
  });

  const masterSeq: ProductionSequence = {
    ...emptyStudio().sequence,
    ratio,
    resolution,
    frameSize,
    fps,
    clips,
    overlays,
    audio,
    titles,
    adjustments,
    markers,
    binAssetIds: [...binSet],
  };

  const cleanMasterName = (masterName.trim() || 'Master Cut').slice(0, 200);
  const active = sequenceIdentity(studio);
  let nextStudio: ProductionStudio;
  if (active.id === MASTER_SEQUENCE_ID) {
    nextStudio = {
      ...studio,
      activeSequence: { id: MASTER_SEQUENCE_ID, name: cleanMasterName },
      sequence: masterSeq,
    };
  } else {
    const others = (studio.savedSequences || []).filter((s) => s.id !== MASTER_SEQUENCE_ID);
    nextStudio = {
      ...studio,
      activeSequence: { id: MASTER_SEQUENCE_ID, name: cleanMasterName },
      sequence: masterSeq,
      savedSequences: [...others, { ...active, sequence: studio.sequence }],
    };
  }

  return {
    studio: nextStudio,
    assembledCount,
    totalDurationSec: timelineTotalDuration(masterSeq),
    masterId: MASTER_SEQUENCE_ID,
  };
}
