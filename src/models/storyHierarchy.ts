import {combineStrips} from './audioEdit';
import {automationSlice,audioSlice} from './automation';
import { createLocalId as uid } from '../lib/localId';
import type {
  ProductionAsset,
  ProductionSequence,
  ProductionStudio,
  SequenceAudio,
  SequenceClip,
  SequenceOverlay,
} from './assets';
import { sequenceIdentity, switchSequence } from './namedSequences';
import { AUDIO_RATE, seconds } from './productionSession';
import { compSequence } from './takeStack';
import { audioTrackKey } from './sessionPlayback';
import { isTrackAudible, overlayTrackIndex, videoTrackKey, audioDuration,clipDuration, sequenceLayout, timelineTotalDuration } from './sequence';
import {
  frameToAudioSample,
  frameToSeconds,
  migrateSequenceFps,
  secondsToFrame,
  type SequenceFps,
} from './timebase';
import { stableHash } from './sessionAgent';

export type HierarchyLevel = 'scene' | 'compound' | 'act' | 'story';

export interface StoryNodeMeta {
  sequenceId: string;
  level: HierarchyLevel;
  revision: number;
  contentHash: string;
  forkedFrom?: string;
}

export interface CompoundCacheEntry {
  assetId: string;
  sourceSequenceId: string;
  sourceRevision: number;
  sourceHash: string;
  trimInFrame: number;
  trimOutFrame: number;
  fps: SequenceFps;
  renderedAt: string;
  playbackFps?: SequenceFps;
}

export interface CompoundPlacement {
  id: string;
  parentSequenceId: string;
  childSequenceId: string;
  label: string;
  /** Exact integer frame offset on parent timeline (at parent fps) */
  offsetFrames: number;
  /** Nested trim range on child sequence in exact child frames [trimInFrame, trimOutFrame) */
  trimInFrame: number;
  trimOutFrame: number;
  /** 'shared' follows edits to childSequenceId; 'copy' was forked to an independent sequence */
  mode: 'shared' | 'copy';
  renderInPlace?: CompoundCacheEntry;
}

export interface BreadcrumbStep {
  sequenceId: string;
  placementId?: string;
  clipId?: string;
}

export interface StoryGraph {
  schema: 1;
  nodes: Record<string, StoryNodeMeta>;
  placements: CompoundPlacement[];
  breadcrumb?: BreadcrumbStep[];
}

export class StoryError extends Error {
  constructor(
    public code: 'invalid' | 'cycle' | 'not-found' | 'range' | 'stale-revision',
    message: string,
  ) {
    super(message);
    this.name = 'StoryError';
  }
}

export function getSequenceById(studio: ProductionStudio, id: string): { id: string; name: string; sequence: ProductionSequence } | undefined {
  const active = sequenceIdentity(studio);
  if (active.id === id) return { id: active.id, name: active.name, sequence: studio.sequence };
  return studio.savedSequences?.find((s) => s.id === id);
}

export function updateSequenceById(
  studio: ProductionStudio,
  id: string,
  nextSeq: ProductionSequence,
): ProductionStudio {
  const active = sequenceIdentity(studio);
  if (active.id === id) {
    return { ...studio, sequence: nextSeq };
  }
  const idx = studio.savedSequences?.findIndex((s) => s.id === id) ?? -1;
  if (idx < 0) throw new StoryError('not-found', `Sequence "${id}" not found.`);
  const savedSequences = [...(studio.savedSequences ?? [])];
  savedSequences[idx] = { ...savedSequences[idx], sequence: nextSeq };
  return { ...studio, savedSequences };
}

export function sequenceContentHash(seq: ProductionSequence): string {
  return stableHash(JSON.stringify(seq));
}

export function sequenceDurationFrames(studio: ProductionStudio, seqId: string, visited = new Set<string>()): number {
  if (visited.has(seqId)) return 0;
  visited.add(seqId);
  const entry = getSequenceById(studio, seqId);
  if (!entry) return 0;
  const fps = migrateSequenceFps(entry.sequence.fps);
  let maxFrames = secondsToFrame(timelineTotalDuration(entry.sequence), fps);
  const placements = studio.story?.placements.filter((p) => p.parentSequenceId === seqId) ?? [];
  for (const p of placements) {
    const childFps = getSequenceById(studio,p.childSequenceId)?.sequence.fps ?? fps;
    const childEnd = p.offsetFrames + secondsToFrame(frameToSeconds(p.trimOutFrame - p.trimInFrame, childFps), fps);
    if (childEnd > maxFrames) maxFrames = childEnd;
  }
  return maxFrames;
}

export function ensureStoryGraph(studio: ProductionStudio): StoryGraph {
  const existing = studio.story;
  const nodes: Record<string, StoryNodeMeta> = existing ? structuredClone(existing.nodes) : {};
  const active = sequenceIdentity(studio);
  const all = [
    { id: active.id, sequence: studio.sequence },
    ...(studio.savedSequences ?? []).map((s) => ({ id: s.id, sequence: s.sequence })),
  ];
  for (const item of all) {
    if (!nodes[item.id]) {
      nodes[item.id] = {
        sequenceId: item.id,
        level: item.id.startsWith('master_') ? 'story' : item.id.startsWith('act_') ? 'act' : 'scene',
        revision: 1,
        contentHash: sequenceContentHash(item.sequence),
      };
    }
  }
  return {
    schema: 1,
    nodes,
    placements: existing ? structuredClone(existing.placements) : [],
    breadcrumb: existing?.breadcrumb ? structuredClone(existing.breadcrumb) : [],
  };
}

export function hasCycle(
  placements: readonly CompoundPlacement[],
  parentSequenceId: string,
  childSequenceId: string,
): boolean {
  if (parentSequenceId === childSequenceId) return true;
  // Walk downwards from childSequenceId; if we can reach parentSequenceId, adding parent->child creates a cycle.
  const visited = new Set<string>();
  const stack = [childSequenceId];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (cur === parentSequenceId) return true;
    if (visited.has(cur)) continue;
    visited.add(cur);
    for (const p of placements) {
      if (p.parentSequenceId === cur) stack.push(p.childSequenceId);
    }
  }
  return false;
}

export function registerHierarchyNode(
  studio: ProductionStudio,
  sequenceId: string,
  level: HierarchyLevel,
): ProductionStudio {
  const entry = getSequenceById(studio, sequenceId);
  if (!entry) throw new StoryError('not-found', `Sequence "${sequenceId}" not found.`);
  const story = ensureStoryGraph(studio);
  const prev = story.nodes[sequenceId];
  const hash = sequenceContentHash(entry.sequence);
  story.nodes[sequenceId] = {
    sequenceId,
    level,
    revision: prev ? (prev.contentHash === hash ? prev.revision : prev.revision + 1) : 1,
    contentHash: hash,
    ...(prev?.forkedFrom ? { forkedFrom: prev.forkedFrom } : {}),
  };
  return { ...studio, story };
}

export function placeCompound(
  studio: ProductionStudio,
  input: {
    parentSequenceId: string;
    childSequenceId: string;
    offsetFrames?: number;
    trimInFrame?: number;
    trimOutFrame?: number;
    label?: string;
    mode?: 'shared' | 'copy';
  },
): { studio: ProductionStudio; placement: CompoundPlacement } {
  const parent = getSequenceById(studio, input.parentSequenceId);
  const child = getSequenceById(studio, input.childSequenceId);
  if (!parent) throw new StoryError('not-found', `Parent sequence "${input.parentSequenceId}" not found.`);
  if (!child) throw new StoryError('not-found', `Child sequence "${input.childSequenceId}" not found.`);

  const story = ensureStoryGraph(studio);
  if (hasCycle(story.placements, input.parentSequenceId, input.childSequenceId)) {
    throw new StoryError(
      'cycle',
      `Circular reference detected: placing "${input.childSequenceId}" inside "${input.parentSequenceId}" would form a cycle.`,
    );
  }

  const childTotalFrames = Math.max(1, sequenceDurationFrames({ ...studio, story }, input.childSequenceId));
  const trimInFrame = input.trimInFrame ?? 0;
  const trimOutFrame = input.trimOutFrame ?? childTotalFrames;
  if (
    !Number.isSafeInteger(trimInFrame) ||
    !Number.isSafeInteger(trimOutFrame) ||
    trimInFrame < 0 ||
    trimOutFrame <= trimInFrame ||
    trimOutFrame > childTotalFrames
  ) {
    throw new StoryError(
      'range',
      `Invalid nested trim [${trimInFrame}, ${trimOutFrame}) for child duration ${childTotalFrames} frames.`,
    );
  }

  const defaultOffset = sequenceDurationFrames({ ...studio, story }, input.parentSequenceId);
  const offsetFrames = input.offsetFrames ?? defaultOffset;
  if (!Number.isSafeInteger(offsetFrames) || offsetFrames < 0) {
    throw new StoryError('range', 'offsetFrames must be a non-negative integer.');
  }

  const placement: CompoundPlacement = {
    id: 'cmp_' + uid(),
    parentSequenceId: input.parentSequenceId,
    childSequenceId: input.childSequenceId,
    label: (input.label ?? child.name).trim() || child.name,
    offsetFrames,
    trimInFrame,
    trimOutFrame,
    mode: input.mode ?? 'shared',
  };
  story.placements.push(placement);
  return { studio: { ...studio, story }, placement };
}

export function trimCompound(
  studio: ProductionStudio,
  placementId: string,
  trimInFrame: number,
  trimOutFrame: number,
): ProductionStudio {
  const story = ensureStoryGraph(studio);
  const idx = story.placements.findIndex((p) => p.id === placementId);
  if (idx < 0) throw new StoryError('not-found', `Placement "${placementId}" not found.`);
  const p = story.placements[idx];
  const childTotalFrames = Math.max(1, sequenceDurationFrames({ ...studio, story }, p.childSequenceId));
  if (
    !Number.isSafeInteger(trimInFrame) ||
    !Number.isSafeInteger(trimOutFrame) ||
    trimInFrame < 0 ||
    trimOutFrame <= trimInFrame ||
    trimOutFrame > childTotalFrames
  ) {
    throw new StoryError(
      'range',
      `Trim range [${trimInFrame}, ${trimOutFrame}) exceeds child sequence frames (${childTotalFrames}).`,
    );
  }
  const updated: CompoundPlacement = {
    id: p.id,
    parentSequenceId: p.parentSequenceId,
    childSequenceId: p.childSequenceId,
    label: p.label,
    offsetFrames: p.offsetFrames,
    trimInFrame,
    trimOutFrame,
    mode: p.mode,
    ...(p.renderInPlace && p.renderInPlace.trimInFrame === trimInFrame && p.renderInPlace.trimOutFrame === trimOutFrame
      ? { renderInPlace: p.renderInPlace }
      : {}),
  };
  story.placements[idx] = updated;
  return { ...studio, story };
}

/**
 * Forks a shared compound placement into an independent copy sequence, preserving all
 * Shot Bundles, takeStacks, Comps, references, and audio cues. Edits to the copy never
 * affect the original shared Scene or other Acts using it.
 */
export function forkCompoundCopy(
  studio: ProductionStudio,
  placementId: string,
  newSequenceId: string,
  newName: string,
): { studio: ProductionStudio; newSequenceId: string } {
  const story = ensureStoryGraph(studio);
  const idx = story.placements.findIndex((p) => p.id === placementId);
  if (idx < 0) throw new StoryError('not-found', `Placement "${placementId}" not found.`);
  const p = story.placements[idx];
  const child = getSequenceById(studio, p.childSequenceId);
  if (!child) throw new StoryError('not-found', `Child sequence "${p.childSequenceId}" not found.`);
  if (getSequenceById(studio, newSequenceId)) {
    throw new StoryError('invalid', `Sequence ID "${newSequenceId}" already exists.`);
  }

  // Placements live outside the sequence itself. Clone the reachable graph
  // once per child so repeated shots stay linked within the independent copy.
  const savedSequences = [...(studio.savedSequences ?? [])];
  const copies = new Map<string,string>();
  const cloneTree = (sourceId:string, copyId:string, name?:string) => {
    const known=copies.get(sourceId);
    if(known)return known;
    const source=getSequenceById(studio,sourceId);
    if(!source)throw new StoryError('not-found','Missing nested sequence.');
    if(savedSequences.length>=99)throw new StoryError('range','Copy would exceed the sequence limit.');
    copies.set(sourceId,copyId);
    const sequence=structuredClone(source.sequence);
    savedSequences.push({id:copyId,name:(name||source.name+' (Copy)').slice(0,200),sequence});
    story.nodes[copyId]={sequenceId:copyId,level:story.nodes[sourceId]?.level??'scene',
      revision:1,contentHash:sequenceContentHash(sequence),forkedFrom:sourceId};
    for(const edge of studio.story?.placements??[]){
      if(edge.parentSequenceId!==sourceId)continue;
      const {renderInPlace:discarded,...placement}=edge;
      const nestedId=cloneTree(edge.childSequenceId,'seq_'+uid());
      story.placements.push({...placement,id:'cmp_'+uid(),parentSequenceId:copyId,childSequenceId:nestedId});
    }
    return copyId;
  };
  cloneTree(p.childSequenceId,newSequenceId,newName.trim());
  const { renderInPlace: _oldCache, ...restPlacement } = p;
  story.placements[idx] = {
    ...restPlacement,
    childSequenceId: newSequenceId,
    label: newName.trim() || p.label,
    mode: 'copy',
  };

  return {
    studio: { ...studio, savedSequences, story },
    newSequenceId,
  };
}

/**
 * Computes effective recursive content hash of a sequence including all nested child placements.
 */
export function effectiveSequenceHash(
  studio: ProductionStudio,
  seqId: string,
  visited = new Set<string>(),
): string {
  if (visited.has(seqId)) return 'cycle';
  visited.add(seqId);
  const entry = getSequenceById(studio, seqId);
  if (!entry) return 'missing';
  const ownHash = sequenceContentHash(entry.sequence);
  const children = (studio.story?.placements ?? [])
    .filter((p) => p.parentSequenceId === seqId)
    .map((p) => ({
      id: p.id,
      child: p.childSequenceId,
      off: p.offsetFrames,
      in: p.trimInFrame,
      out: p.trimOutFrame,
      hash: effectiveSequenceHash(studio, p.childSequenceId, new Set(visited)),
    }));
  return stableHash(JSON.stringify({ ownHash, children }));
}

export function renderCompoundInPlace(
  studio: ProductionStudio,
  placementId: string,
  assetId: string,
  assets: ProductionAsset[],
): ProductionStudio {
  const asset = assets.find((a) => a.id === assetId && (a.kind === 'video' || a.kind === 'audio'));
  if (!asset) throw new StoryError('not-found', `Cache asset "${assetId}" not found in library.`);
  const story = ensureStoryGraph(studio);
  const idx = story.placements.findIndex((p) => p.id === placementId);
  if (idx < 0) throw new StoryError('not-found', `Placement "${placementId}" not found.`);
  const p = story.placements[idx];
  const child = getSequenceById(studio, p.childSequenceId);
  if (!child) throw new StoryError('not-found', `Child sequence "${p.childSequenceId}" not found.`);
  const node = story.nodes[p.childSequenceId];
  story.placements[idx] = {
    ...p,
    renderInPlace: {
      assetId: asset.id,
      sourceSequenceId: p.childSequenceId,
      sourceRevision: node?.revision ?? 1,
      sourceHash: effectiveSequenceHash({ ...studio, story }, p.childSequenceId),
      trimInFrame: p.trimInFrame,
      trimOutFrame: p.trimOutFrame,
      fps: migrateSequenceFps(child.sequence.fps),
      renderedAt: new Date().toISOString(),
    },
  };
  return { ...studio, story };
}

export function isCacheStale(studio: ProductionStudio, placement: CompoundPlacement): boolean {
  if (!placement.renderInPlace) return false;
  const cache = placement.renderInPlace;
  if(cache.playbackFps!==undefined && cache.playbackFps!==getSequenceById(studio,placement.parentSequenceId)?.sequence.fps)return true;
  if (cache.sourceSequenceId !== placement.childSequenceId) return true;
  if (cache.trimInFrame !== placement.trimInFrame || cache.trimOutFrame !== placement.trimOutFrame) return true;
  const currentHash = effectiveSequenceHash(studio, placement.childSequenceId);
  return currentHash !== cache.sourceHash;
}

/**
 * Records that `sequenceId` was edited, bumps its revision, updates its contentHash,
 * and returns ONLY the ancestor sequences/placements/caches that transitively depend on it.
 */
export function notifySequenceChanged(
  studio: ProductionStudio,
  sequenceId: string,
): {
  studio: ProductionStudio;
  affectedSequenceIds: string[];
  affectedPlacementIds: string[];
  staleCachePlacementIds: string[];
} {
  const entry = getSequenceById(studio, sequenceId);
  if (!entry) throw new StoryError('not-found', `Sequence "${sequenceId}" not found.`);
  const story = ensureStoryGraph(studio);
  const prev = story.nodes[sequenceId];
  const nextHash = sequenceContentHash(entry.sequence);
  story.nodes[sequenceId] = {
    sequenceId,
    level: prev?.level ?? 'scene',
    revision: (prev?.revision ?? 0) + 1,
    contentHash: nextHash,
    ...(prev?.forkedFrom ? { forkedFrom: prev.forkedFrom } : {}),
  };
  const nextStudio: ProductionStudio = { ...studio, story };

  // Reverse BFS up the dependency graph
  const affectedSequences = new Set<string>();
  const affectedPlacements = new Set<string>();
  const staleCaches = new Set<string>();
  const queue = [sequenceId];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const p of story.placements) {
      if (p.childSequenceId === cur) {
        affectedPlacements.add(p.id);
        if (isCacheStale(nextStudio, p)) staleCaches.add(p.id);
        if (!affectedSequences.has(p.parentSequenceId)) {
          affectedSequences.add(p.parentSequenceId);
          queue.push(p.parentSequenceId);
        }
      }
    }
  }

  return {
    studio: nextStudio,
    affectedSequenceIds: [...affectedSequences],
    affectedPlacementIds: [...affectedPlacements],
    staleCachePlacementIds: [...staleCaches],
  };
}

export interface FlattenedClipLineage {
  flattenedClipId: string;
  originalClipId: string;
  sourceSequenceId: string;
  bundleId?: string;
  path: BreadcrumbStep[];
  startFrame: number;
  endFrame: number;
  startSample: number;
  endSample: number;
}

export interface FlattenedHierarchyResult {
  sequence: ProductionSequence;
  fps: SequenceFps;
  totalFrames: number;
  totalSamples: number;
  totalSeconds: number;
  lineage: FlattenedClipLineage[];
}

// Edge and join references live in the same namespace as their neighbouring
// clips. A reused scene gets a separate namespace at every placement.
function rekeySound<T extends SequenceClip>(c:T,key:(id:string)=>string):T{
  const e=c.audioEdges,j=c.audioJoin;
  return {...c,id:key(c.id),...(j?{audioJoin:{...j,from:key(j.from)}}:{}),
    ...(e?{audioEdges:{...e,headPeer:e.headPeer&&key(e.headPeer),tailPeer:e.tailPeer&&key(e.tailPeer)}}:{})};
}

/**
 * Recursively flattens a Story / Act / Compound / Scene hierarchy onto a single rational
 * frame grid (24 fps or 30000/1001 = 29.97 fps, etc.) and 48 kHz audio sample clock
 * with ZERO cumulative rounding drift. Preserves Shot Bundles, takeStack Comps, and refs.
 */
export function flattenHierarchy(
  studio: ProductionStudio,
  rootSequenceId: string,
  targetFps?: SequenceFps,
  projection?: { caches?: ProductionAsset[]; monitor?:'final'|'radio' },
): FlattenedHierarchyResult {
  const root = getSequenceById(studio, rootSequenceId);
  if (!root) throw new StoryError('not-found', `Root sequence "${rootSequenceId}" not found.`);
  const fps = migrateSequenceFps(targetFps ?? root.sequence.fps);

  const titles: NonNullable<ProductionSequence['titles']> = [];
  const outClips: SequenceClip[] = [];
  const outAudio: SequenceAudio[] = [];
  const outOverlays: SequenceOverlay[] = [];
  const lineage: FlattenedClipLineage[] = [];

  function walk(
    seqId: string,
    parentOriginFrame: number,
    windowInFrame: number,
    windowOutFrame: number | null,
    trail: BreadcrumbStep[],
    visited: Set<string>,
  ) {
    if (visited.has(seqId)) {
      throw new StoryError('cycle', `Circular reference detected while flattening "${seqId}".`);
    }
    const nextVisited = new Set(visited);
    nextVisited.add(seqId);

    const entry = getSequenceById(studio, seqId);
    if (!entry) throw new StoryError('not-found', `Referenced sequence "${seqId}" not found.`);
    const seq = projection ? compSequence(entry.sequence,projection.monitor) : entry.sequence;
    const nested = trail.length > 0;
    const prefix = trail.map(t=>t.placementId).join('/');
    const key = (id:string) => nested ? 'flat_'+stableHash(JSON.stringify([prefix,id])) : id;
    function nestedClip<T extends SequenceClip>(c:T,track:string,head:boolean,tail:boolean){
      const copy=structuredClone(c);
      if(!nested)return copy;
      const stage=combineStrips(copy.submix,seq.trackStates?.[track]);
      if(stage)copy.submix=stage;
      if(head)delete copy.audioJoin;
      const e=copy.audioEdges;
      if(e){
        if(head){e.head=0;delete e.headPeer;}
        if(tail){e.tail=0;delete e.tailPeer;}
        if(!e.head&&!e.tail)delete copy.audioEdges;
      }
      return rekeySound(copy,key);
    }
    const mute = (track:string) => nested && !isTrackAudible(track,seq.trackStates);
    for (const title of seq.titles ?? []) {
      const begin = Math.max(title.offset,frameToSeconds(windowInFrame,fps));
      const end = Math.min(title.offset+title.duration,windowOutFrame===null?Infinity:frameToSeconds(windowOutFrame,fps));
      if(end>begin) titles.push({...title,id:key(title.id),offset:frameToSeconds(parentOriginFrame,fps)+begin-frameToSeconds(windowInFrame,fps),duration:end-begin});
    }
    const localFps = migrateSequenceFps(seq.fps);

    // 1. Flatten direct picture clips in this sequence
    const layout = sequenceLayout(seq.clips, localFps);
    for (const item of layout) {
      const clipStartFrame = secondsToFrame(item.offset, fps);
      const clipEndFrame = secondsToFrame(item.offset + item.duration, fps);
      const effIn = Math.max(clipStartFrame, windowInFrame);
      const effOut = windowOutFrame !== null ? Math.min(clipEndFrame, windowOutFrame) : clipEndFrame;
      if (effOut <= effIn) continue;

      const trimHeadFrames = effIn - clipStartFrame;
      const visibleFrames = effOut - effIn;
      const destStartFrame = parentOriginFrame + (effIn - windowInFrame);
      const destEndFrame = destStartFrame + visibleFrames;

      const destStartSec = frameToSeconds(destStartFrame, fps);
      const trimHeadSec = frameToSeconds(trimHeadFrames, fps);
      const visibleSec = frameToSeconds(visibleFrames, fps);
      const speed = item.clip.speed ?? 1;

      const flatId = key(item.clip.id);
      const cloned: SequenceClip = {
        ...nestedClip(item.clip,'V1',effIn>clipStartFrame,effOut<clipEndFrame),
        ...automationSlice(item.clip,trimHeadSec,trimHeadSec+visibleSec),
        id: flatId,
        ...(mute('V1') ? {muted:true} : {}),
        ...(projection ? {takePart:undefined} : {}),
        offset: destStartSec,
        start: item.clip.start + trimHeadSec * speed,
        end: item.clip.start + (trimHeadSec + visibleSec) * speed,
      };
      outClips.push(cloned);
      lineage.push({
        flattenedClipId: flatId,
        originalClipId: item.clip.id,
        sourceSequenceId: seqId,
        bundleId: item.clip.bundle?.id,
        path: [...trail, { sequenceId: seqId, clipId: item.clip.id }],
        startFrame: destStartFrame,
        endFrame: destEndFrame,
        startSample: frameToAudioSample(destStartFrame, fps, AUDIO_RATE),
        endSample: frameToAudioSample(destEndFrame, fps, AUDIO_RATE),
      });
    }

    // 2. Flatten direct overlays
    for (const ov of seq.overlays ?? []) {
      const ovStartFrame = secondsToFrame(ov.offset, fps);
      const ovEndFrame = secondsToFrame(ov.offset + clipDuration(ov, localFps), fps);
      const effIn = Math.max(ovStartFrame, windowInFrame);
      const effOut = windowOutFrame !== null ? Math.min(ovEndFrame, windowOutFrame) : ovEndFrame;
      if (effOut <= effIn) continue;
      const trimHeadSec = frameToSeconds(effIn - ovStartFrame, fps);
      const visibleSec = frameToSeconds(effOut - effIn, fps);
      const destStartFrame = parentOriginFrame + (effIn - windowInFrame);
      const speed = ov.speed ?? 1;
      outOverlays.push({
        ...nestedClip(ov,videoTrackKey(overlayTrackIndex(ov)),effIn>ovStartFrame,effOut<ovEndFrame),
        ...automationSlice(ov,trimHeadSec,trimHeadSec+visibleSec),
        id: key(ov.id),
        ...(mute(videoTrackKey(overlayTrackIndex(ov))) ? {muted:true} : {}),
        ...(projection ? {takePart:undefined} : {}),
        offset: frameToSeconds(destStartFrame, fps),
        start: ov.start + trimHeadSec * speed,
        end: ov.start + (trimHeadSec + visibleSec) * speed,
      });
    }

    // 3. Flatten direct audio clips on exact integer 48 kHz sample clock
    const winInSample = frameToAudioSample(windowInFrame, fps, AUDIO_RATE);
    const winOutSample = windowOutFrame !== null ? frameToAudioSample(windowOutFrame, fps, AUDIO_RATE) : null;
    const originSample = frameToAudioSample(parentOriginFrame, fps, AUDIO_RATE);

    for (const a of seq.audio) {
      const aStartSample = Math.round(a.offset * AUDIO_RATE);
      const aDurSample = Math.round(audioDuration(a) * AUDIO_RATE);
      const aEndSample = aStartSample + aDurSample;
      const effIn = Math.max(aStartSample, winInSample);
      const effOut = winOutSample !== null ? Math.min(aEndSample, winOutSample) : aEndSample;
      if (effOut <= effIn) continue;

      const trimHeadSamples = effIn - aStartSample;
      const visibleSamples = effOut - effIn;
      const destStartSample = originSample + (effIn - winInSample);
      const speed = a.speed ?? 1;

      outAudio.push({
        ...nestedClip(a,audioTrackKey(a),effIn>aStartSample,effOut<aEndSample),
        ...audioSlice(a,seconds(trimHeadSamples),seconds(trimHeadSamples+visibleSamples)),
        id: key(a.id),
        muted: mute(audioTrackKey(a)) || a.muted,
        offset: seconds(destStartSample),
        start: a.start + seconds(trimHeadSamples) * speed,
        end: a.start + seconds(trimHeadSamples + visibleSamples) * speed,
      });
    }

    // 4. Recurse into nested compound placements inside this sequence
    const placements = (studio.story?.placements ?? [])
      .filter((p) => p.parentSequenceId === seqId)
      .sort((a, b) => a.offsetFrames - b.offsetFrames);

    for (const p of placements) {
      const childFps = getSequenceById(studio,p.childSequenceId)?.sequence.fps ?? fps;
      const pStart = secondsToFrame(frameToSeconds(p.offsetFrames,localFps),fps);
      const pDur = secondsToFrame(frameToSeconds(p.trimOutFrame-p.trimInFrame,childFps),fps);
      const pEnd = pStart + pDur;
      const effIn = Math.max(pStart, windowInFrame);
      const effOut = windowOutFrame !== null ? Math.min(pEnd, windowOutFrame) : pEnd;
      if (effOut <= effIn) continue;

      const subTrimIn = secondsToFrame(frameToSeconds(p.trimInFrame,childFps),fps) + (effIn - pStart);
      const subTrimOut = subTrimIn + (effOut - effIn);
      const destOrigin = parentOriginFrame + (effIn - windowInFrame);

      // Only local, zero-based caches from the current renderer can replace a placement.
      const cache = p.renderInPlace;
      const asset = projection?.caches && cache?.playbackFps === fps && !isCacheStale(studio,p)
        ? projection?.caches?.find(a=>a.id===cache.assetId && a.tags?.includes('compound-cache')) : undefined;
      if(asset && (asset.kind==='video'||asset.kind==='audio')) {
        const part = {id:key(p.id),assetId:asset.id,volume:1,muted:false,offset:frameToSeconds(destOrigin,fps),
          start:frameToSeconds(effIn-pStart,fps),end:frameToSeconds(effOut-pStart,fps)};
        if(asset.kind==='video') outClips.push(part);
        else outAudio.push(part);
        continue;
      }
      walk(
        p.childSequenceId,
        destOrigin,
        subTrimIn,
        subTrimOut,
        [...trail, { sequenceId: seqId, placementId: p.id }],
        nextVisited,
      );
    }
  }

  walk(rootSequenceId, 0, 0, null, [], new Set());

  if(!projection){
    const placed=[...outClips,...outAudio,...outOverlays],included=new Set(placed.map(c=>c.id));
    for(const c of placed){
      if(c.audioJoin&&!included.has(c.audioJoin.from))delete c.audioJoin;
      const e=c.audioEdges;
      if(!e)continue;
      if(e.headPeer&&!included.has(e.headPeer)){delete e.headPeer;e.head=0;}
      if(e.tailPeer&&!included.has(e.tailPeer)){delete e.tailPeer;e.tail=0;}
      if(!e.head&&!e.tail)delete c.audioEdges;
    }
  }
  outClips.sort((a, b) => (a.offset ?? 0) - (b.offset ?? 0));
  outAudio.sort((a, b) => a.offset - b.offset);

  const maxClipFrame = secondsToFrame(timelineTotalDuration({clips:outClips,overlays:outOverlays,audio:[],titles,fps}),fps);
  const maxAudioSample = outAudio.filter(a=>!a.cue?.guide).reduce(
    (m, a) => Math.max(m, Math.round((a.offset + audioDuration(a)) * AUDIO_RATE)),
    0,
  );
  const totalSamples = Math.max(frameToAudioSample(maxClipFrame, fps, AUDIO_RATE), maxAudioSample);
  const totalFrames = Math.max(maxClipFrame,secondsToFrame(seconds(maxAudioSample),fps));

  const sequence: ProductionSequence = {
    ...structuredClone(root.sequence),
    ...(projection ? {session:undefined,shooting:undefined} : {}),
    titles: titles.length ? titles : undefined,
    fps,
    clips: outClips,
    audio: outAudio,
    overlays: outOverlays.length ? outOverlays : undefined,
  };

  return {
    sequence,
    fps,
    totalFrames,
    totalSamples,
    totalSeconds: frameToSeconds(totalFrames, fps),
    lineage,
  };
}

/**
 * Unpacks a compound placement into concrete clips, audio, and overlays on the parent sequence,
 * respecting nested trim, exact frame/sample offsets, and preserving all Shot Bundles & Comps.
 */
export function unpackCompound(studio: ProductionStudio, placementId: string): ProductionStudio {
  const story = ensureStoryGraph(studio);
  const idx = story.placements.findIndex((p) => p.id === placementId);
  if (idx < 0) throw new StoryError('not-found', `Placement "${placementId}" not found.`);
  const p = story.placements[idx];
  const parent = getSequenceById(studio, p.parentSequenceId);
  if (!parent) throw new StoryError('not-found', `Parent sequence "${p.parentSequenceId}" not found.`);

  const parentFps = migrateSequenceFps(parent.sequence.fps);
  // Build a temporary virtual parent containing ONLY this placement so flattenHierarchy computes exact trimmed/offset items
  const tempGraph: StoryGraph = {
    ...story,
    placements: [
      ...story.placements.filter((x) => x.parentSequenceId !== p.parentSequenceId),
      p,
    ],
  };
  const tempParentSeq: ProductionSequence = {
    ...structuredClone(parent.sequence),
    clips: [],
    audio: [],
    overlays: [],
    titles: [],
  };
  const tempStudio = updateSequenceById({ ...studio, story: tempGraph }, p.parentSequenceId, tempParentSeq);
  const flat = flattenHierarchy(tempStudio, p.parentSequenceId, parentFps);

  // Merge unpacked clips/audio/overlays into the real parent sequence with fresh unique IDs
  const newIds=new Map<string,string>();
  for(const c of [...flat.sequence.clips,...flat.sequence.audio,...(flat.sequence.overlays??[])])newIds.set(c.id,'unp_'+uid());
  const rename=(id:string)=>newIds.get(id)??id;
  const nextParent: ProductionSequence = {
    ...structuredClone(parent.sequence),
    clips: [
      ...parent.sequence.clips,
      ...flat.sequence.clips.map(c=>rekeySound(c,rename)),
    ],
    audio: [
      ...parent.sequence.audio,
      ...flat.sequence.audio.map(a=>rekeySound(a,rename)),
    ],
    overlays: [
      ...(parent.sequence.overlays ?? []),
      ...(flat.sequence.overlays ?? []).map(o=>rekeySound(o,rename)),
    ],
  };
  if(flat.sequence.titles?.length)nextParent.titles=[
    ...(parent.sequence.titles??[]), ...flat.sequence.titles.map(t=>({...t,id:'unp_t_'+uid()})),
  ];
  if (nextParent.overlays?.length === 0) delete nextParent.overlays;

  story.placements.splice(idx, 1);
  return updateSequenceById({ ...studio, story }, p.parentSequenceId, nextParent);
}

/**
 * Drills down from a Story/Act sequence to the underlying Scene sequence and Shot Bundle
 * containing `flattenedClipId`, recording the navigation breadcrumb so the director can step back up.
 */
export function drillDownToShot(
  studio: ProductionStudio,
  rootSequenceId: string,
  flattenedClipId: string,
): { studio: ProductionStudio; sceneSequenceId: string; clipId: string; bundleId?: string } {
  const flat = flattenHierarchy(studio, rootSequenceId);
  const hit = flat.lineage.find((l) => l.flattenedClipId === flattenedClipId);
  if (!hit) {
    throw new StoryError('not-found', `Flattened clip "${flattenedClipId}" not found under "${rootSequenceId}".`);
  }
  const switched = switchSequence(studio, hit.sourceSequenceId);
  const story = ensureStoryGraph(switched);
  story.breadcrumb = hit.path;
  return {
    studio: { ...switched, story },
    sceneSequenceId: hit.sourceSequenceId,
    clipId: hit.originalClipId,
    bundleId: hit.bundleId,
  };
}

/**
 * Navigates back up one level along the breadcrumb stack (e.g. Scene -> Act -> Story).
 */
export function navigateUp(studio: ProductionStudio): { studio: ProductionStudio; targetSequenceId?: string } {
  const story = ensureStoryGraph(studio);
  const crumbs = story.breadcrumb ?? [];
  if (crumbs.length <= 1) {
    story.breadcrumb = [];
    return { studio: { ...studio, story } };
  }
  const nextCrumbs = crumbs.slice(0, -1);
  const target = nextCrumbs[nextCrumbs.length - 1];
  const switched = switchSequence(studio, target.sequenceId);
  const updatedStory = ensureStoryGraph(switched);
  updatedStory.breadcrumb = nextCrumbs;
  return {
    studio: { ...switched, story: updatedStory },
    targetSequenceId: target.sequenceId,
  };
}

export function storyAssetIds(studio?: ProductionStudio): string[] {
  if (!studio?.story) return [];
  const ids: string[] = [];
  for (const p of studio.story.placements) {
    if (p.renderInPlace?.assetId) ids.push(p.renderInPlace.assetId);
  }
  return ids;
}

export function validateStoryGraph(studio: ProductionStudio, assets: ProductionAsset[]): void {
  const story = studio.story;
  if (!story) return;
  if (story.schema !== 1 || !story.nodes || typeof story.nodes !== 'object' || !Array.isArray(story.placements)) {
    throw new StoryError('invalid', 'Invalid story hierarchy schema.');
  }
  const validIds = new Set<string>([
    sequenceIdentity(studio).id,
    ...(studio.savedSequences ?? []).map((s) => s.id),
  ]);
  const assetIds = new Set(assets.map((a) => a.id));
  const seenPlacements = new Set<string>();

  for (const p of story.placements) {
    if (!p || typeof p.id !== 'string' || seenPlacements.has(p.id)) {
      throw new StoryError('invalid', 'Duplicate or invalid compound placement ID.');
    }
    seenPlacements.add(p.id);
    if (!validIds.has(p.parentSequenceId) || !validIds.has(p.childSequenceId)) {
      throw new StoryError('not-found', `Placement "${p.id}" references a missing sequence.`);
    }
    if (!Number.isSafeInteger(p.offsetFrames) || p.offsetFrames < 0) {
      throw new StoryError('range', `Placement "${p.id}" has invalid offsetFrames.`);
    }
    if (
      !Number.isSafeInteger(p.trimInFrame) ||
      !Number.isSafeInteger(p.trimOutFrame) ||
      p.trimInFrame < 0 ||
      p.trimOutFrame <= p.trimInFrame
    ) {
      throw new StoryError('range', `Placement "${p.id}" has invalid trim range.`);
    }
    if (p.renderInPlace && !assetIds.has(p.renderInPlace.assetId)) {
      throw new StoryError('not-found', `Placement "${p.id}" render-in-place asset is missing.`);
    }
    // Verify no cycles
    const others = story.placements.filter((x) => x.id !== p.id);
    if (hasCycle(others, p.parentSequenceId, p.childSequenceId)) {
      throw new StoryError('cycle', `Story hierarchy contains a circular reference via "${p.id}".`);
    }
  }
}


// Keep edit data and the disposable playback/export projection separate.
// Final exports always resolve the source clips, never compressed preview media.
export function storyPlayback(studio:ProductionStudio, caches?:ProductionAsset[], monitor:'final'|'radio'='final') {
  const id = sequenceIdentity(studio).id;
  if (!studio.story?.placements.some(p=>p.parentSequenceId===id)) return compSequence(studio.sequence,monitor);
  // A final-picture cache may omit temporary dialogue. Rebuild a rehearsal
  // from its own cues without changing any of the director's saved flags.
  return flattenHierarchy(studio,id,undefined,{caches:monitor==='final'?caches:undefined,monitor}).sequence;
}
