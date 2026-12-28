import { createLocalId } from '../lib/localId';
import { editRegion, type ReferenceBundle, type ReferenceRegion, type ReferenceTrack, type ShootingPlan } from './shooting';

export type BundleSpan = ReferenceBundle & {
  members: string[];
  inFrame: number;
  outFrame: number;
  locked: boolean;
  row: number;
};

export function referenceBundles(tracks: ReferenceTrack[]): BundleSpan[] {
  const groups = new Map<string, BundleSpan>();
  for (const t of tracks) for (const r of t.regions) {
    const b = r.refBundle;
    if (!b) continue;
    let g = groups.get(b.id);
    if (!g) {
      g = { id: b.id, name: b.name, inFrame: r.inFrame, outFrame: r.outFrame, members: [], locked: false, row: 0 };
      groups.set(b.id, g);
    }
    g.members.push(r.id);
    g.inFrame = Math.min(r.inFrame, g.inFrame);
    g.outFrame = Math.max(r.outFrame, g.outFrame);
    g.locked ||= t.locked;
  }
  // Overlapping shots on different tracks must each have a reachable handle.
  const result = [...groups.values()].sort((a, b) => a.inFrame - b.inFrame || a.outFrame - b.outFrame);
  const ends: number[] = [];
  for (const g of result) {
    const free = ends.findIndex(end => end <= g.inFrame);
    g.row = free < 0 ? ends.length : free;
    ends[g.row] = g.outFrame;
  }
  return result;
}

export function newReferenceBundle(groups: ReferenceBundle[]): ReferenceBundle {
  const names = new Set(groups.map(g => g.name));
  let n = 1;
  while (names.has('Bundle ' + n)) n++;
  return { id: createLocalId(), name: 'Bundle ' + n };
}

export function bundleMembers(groups: BundleSpan[], ids: Set<string>): Set<string> {
  const all = new Set(ids);
  for (const g of groups) if (g.members.some(id => ids.has(id))) for (const id of g.members) all.add(id);
  return all;
}

export function shotReferences(plan: ShootingPlan, group: BundleSpan): ShootingPlan {
  // A continuous ungrouped guide can cover several shots. Hide only the other bundles.
  return { ...plan, tracks: plan.tracks.map(t => ({
    ...t, regions: t.regions.filter(r => !r.refBundle || r.refBundle.id === group.id),
  })).filter(t => t.regions.length) };
}

export function withoutBundle(r: ReferenceRegion): ReferenceRegion {
  const { refBundle, ...region } = r;
  return region;
}

function requireUnlocked(track: ReferenceTrack) {
  if (track.locked) throw Error('Unlock “' + track.label + '” before changing these references.');
}

function cleanRemovedMembers(tracks: ReferenceTrack[], affected: Set<string>): ReferenceTrack[] {
  if (!affected.size) return tracks;
  const lone = new Set(referenceBundles(tracks).filter(g => affected.has(g.id) && g.members.length === 1).map(g => g.id));
  if (!lone.size) return tracks;
  return tracks.map(t => {
    if (!t.regions.some(r => lone.has(r.refBundle?.id))) return t;
    requireUnlocked(t);
    return { ...t, regions: t.regions.map(r => lone.has(r.refBundle?.id) ? withoutBundle(r) : r) };
  });
}

/** Set membership, detach selected members, or remove regions/tracks in one validated edit. */
export function editReferences(
  tracks: ReferenceTrack[], ids: Set<string>,
  action: ReferenceBundle | 'detach' | 'delete' | 'deleteTracks',
): ReferenceTrack[] {
  const changed = new Set<string>();
  const target = typeof action === 'object' ? { id: action.id, name: action.name.trim() } : undefined;
  if (target && (!target.name || target.name.length > 100)) throw Error('Use a bundle name between 1 and 100 characters.');
  const next: ReferenceTrack[] = [];
  let found = 0;
  for (const t of tracks) {
    const removeTrack = action === 'deleteTracks' && ids.has(t.id);
    if (!removeTrack && (action === 'deleteTracks' || !t.regions.some(r => ids.has(r.id)))) {
      next.push(t);
      continue;
    }
    requireUnlocked(t);
    if (removeTrack) found++;
    const regions: ReferenceRegion[] = [];
    for (const r of t.regions) {
      if (!removeTrack && !ids.has(r.id)) {
        regions.push(r);
        continue;
      }
      if (!removeTrack) found++;
      if (r.refBundle && r.refBundle.id !== target?.id) changed.add(r.refBundle.id);
      if (target) regions.push({ ...r, refBundle: target });
      else if (action === 'detach') regions.push(withoutBundle(r));
    }
    if (!removeTrack) next.push({ ...t, regions });
  }
  if (!found || found !== ids.size) throw Error('Select references on the current timeline.');
  if (target) {
    const members = referenceBundles(next).find(g => g.id === target.id);
    if (!members || members.members.length < 2) throw Error('Select two or more references to bundle.');
    if (members.locked) throw Error('Unlock all tracks in the destination bundle first.');
  }
  return cleanRemovedMembers(next, changed);
}

/** Split only the chosen intervals. Source offsets must advance on the middle and right pieces. */
export function bundlePortion(plan: ShootingPlan, ids: Set<string>, from: number, to: number) {
  if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || from < 0 || to <= from)
    throw Error('Mark an In point before Out.');
  const group = newReferenceBundle(referenceBundles(plan.tracks));
  const selected = new Set<string>();
  const tracks = plan.tracks.map(t => {
    if (!t.regions.some(r => ids.has(r.id))) return t;
    requireUnlocked(t);
    const regions = t.regions.flatMap(r => {
      if (!ids.has(r.id)) return [r];
      if (r.refBundle || r.kind === 'state') throw Error('Select unbundled references. State changes apply beyond their markers.');
      const start = Math.max(from, r.inFrame), end = Math.min(to, r.outFrame);
      if (end <= start) throw Error('Every selected reference must touch the marked range.');
      const parts: ReferenceRegion[] = [];
      if (start > r.inFrame) parts.push({ ...r, outFrame: start, id: createLocalId() });
      parts.push({ ...editRegion(r, 'left', start - r.inFrame, plan.fps), outFrame: end, refBundle: group });
      selected.add(r.id);
      if (end < r.outFrame) parts.push({ ...editRegion(r, 'left', end - r.inFrame, plan.fps), id: createLocalId() });
      return parts;
    });
    return { ...t, regions };
  });
  if (selected.size !== ids.size || selected.size < 2) throw Error('Select at least two references across the range.');
  return { tracks, selected };
}

export type ReferenceClip = { trackId: string; region: ReferenceRegion };
export function selectedReferences(tracks: ReferenceTrack[], ids: Set<string>): ReferenceClip[] {
  if (!ids.size) return [];
  return tracks.flatMap(t => t.regions.filter(r => ids.has(r.id)).map(region => ({ trackId: t.id, region })));
}

export function referenceBounds(clips: ReferenceClip[]) {
  return clips.reduce((span, { region: r }) => ({
    inFrame: Math.min(span.inFrame, r.inFrame),
    outFrame: Math.max(span.outFrame, r.outFrame),
  }), { inFrame: Infinity, outFrame: 0 });
}

export function translatedRegion(r: ReferenceRegion, delta: number): ReferenceRegion {
  return { ...r, inFrame: r.inFrame + delta, outFrame: r.outFrame + delta };
}

/** Move only in time. A single clamped delta preserves staggering, source trims and track roles. */
export function moveReferences(tracks: ReferenceTrack[], ids: Set<string>, delta: number) {
  const all = bundleMembers(referenceBundles(tracks), ids);
  const clips = selectedReferences(tracks, all);
  if (!clips.length || clips.length !== all.size || !Number.isSafeInteger(delta)) throw Error('References changed. Select them again.');
  return translateReferences(tracks, clips, delta, false);
}

/** A copied set belongs to its original lanes, with independent region and bundle IDs. */
export function placeReferences(tracks: ReferenceTrack[], clips: ReferenceClip[], delta: number) {
  return translateReferences(tracks, clips, delta, true);
}

function translateReferences(tracks: ReferenceTrack[], clips: ReferenceClip[], delta: number, copy: boolean) {
  if (!clips.length || !Number.isSafeInteger(delta)) throw Error('Select references first.');
  const shift = Math.max(-referenceBounds(clips).inFrame, delta);
  const from = new Map(tracks.map(t => [t.id, t]));
  const existing = referenceBundles(tracks);
  const clones = new Map<string, ReferenceBundle>();
  const keep = new Set<string>();
  const additions = new Map<string, ReferenceRegion[]>();
  const selected = new Set<string>();
  for (const { trackId, region } of clips) {
    const track = from.get(trackId);
    if (!track) throw Error('A copied track is missing. Copy the references again.');
    requireUnlocked(track);
    if (!copy) keep.add(region.id);
    let next = translatedRegion(region, shift);
    if (copy) {
      next.id = createLocalId();
      const b = next.refBundle;
      if (b) {
        if (!clones.has(b.id)) clones.set(b.id, newReferenceBundle([...existing, ...clones.values()]));
        next.refBundle = clones.get(b.id);
      }
    }
    selected.add(next.id);
    if (!additions.has(trackId)) additions.set(trackId, []);
    additions.get(trackId)!.push(next);
  }
  const result = tracks.map(t => {
    const placed = additions.get(t.id);
    if (!placed) return t;
    const rest = t.regions.filter(r => !keep.has(r.id));
    if (placed.some(r => rest.some(x => x.inFrame < r.outFrame && x.outFrame > r.inFrame))) {
      throw Error('Another reference occupies “' + t.label + '”. Choose a free range.');
    }
    return { ...t, regions: [...rest, ...placed].sort((a, b) => a.inFrame - b.inFrame) };
  });
  // Shift-select can copy a single member alongside unrelated clips.
  const created = new Set([...clones.values()].map(g => g.id));
  return { tracks: cleanRemovedMembers(result, created), selected, copies: clones };
}
