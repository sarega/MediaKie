import { createLocalId as uid } from '../lib/localId';
import type { ProductionSequence, ProductionAsset } from './assets';
import { pictureClips, type BundleContent, type Direction, type PromptAsset } from './productionSession';
import {
  indexed,
  inspectProductionPackage,
  manualPackage,
  refKind,
  sameData,
  validKey,
  type ProductionPackage,
  type ScriptScene,
  type ScriptShot,
} from './productionPackage';

export type ScriptSlot = { id: string; shotId: string; version: number };
export type ScriptDocument = {
  schema: 1;
  id: string;
  origin: 'manual' | 'promptprim';
  revision: number;
  source: ProductionPackage;
  slots: ScriptSlot[];
  links: { refId: string; assetId: string }[];
};
export type ScriptTarget = {
  document: string;
  slot: string;
  version: number;
  shotId: string;
  packageId: string;
  revision: string;
};
export type ScriptLine = ScriptTarget & { line: 'dialogue' | 'narration' | 'sound' | 'music'; text: string };
export function lineChanged(doc: ScriptDocument, link: ScriptLine) {
  if (!link) return false;
  const slot = doc?.id === link.document && doc?.slots.find((s) => s.id === link.slot);
  if (!slot) return true;
  const shot = doc.source.scenes
    .find((s) => s.shots.some((sh) => sh.shotId === slot.shotId))
    ?.shots.find((sh) => sh.shotId === slot.shotId);
  return !shot || shot[link.line] !== link.text;
}
export function validScriptLine(link: ScriptLine) {
  return (
    validScriptTarget(link) &&
    ['dialogue', 'narration', 'sound', 'music'].includes(link.line) &&
    typeof link.text === 'string' &&
    link.text.length <= 50000
  );
}
export type ScriptBinding = ScriptTarget & {
  prompts: { field: string; id: string; revision: string }[];
  media: { refId: string; id: string }[];
  context: Direction;
};
export type ScriptInput = { manual: string } | { pack: ProductionPackage };
export type Remap = { before: string; after: string };
export type ScriptImport = { op: 'script.import'; input: ScriptInput; mapping?: Remap[]; acceptConflict?: boolean };
export type EditScript =
  | ScriptImport
  | { op: 'script.relink'; refId: string; assetId?: string }
  | { op: 'script.bind'; slot: string; clipId: string; direction: boolean }
  | {
      op: 'script.storyboard';
      slot: string;
      assetId: string;
      range: import('./productionSession').Span;
      direction: boolean;
    }
  | { op: 'script.beat'; slot: string; range: import('./productionSession').Span }
  | {
      op: 'script.cue';
      slot: string;
      line: 'dialogue' | 'narration' | 'sound' | 'music';
      assetId: string;
      speakerId?: string;
      offset: number;
      guide: boolean;
    };
function need(ok: unknown, why: string): asserts ok {
  if (!ok) throw Error('Script · ' + why);
}
function shotMap(pack?: ProductionPackage) {
  const rows = new Map<string, { shot: ScriptShot; scene: ScriptScene }>();
  for (const scene of pack?.scenes ?? []) for (const shot of scene.shots) rows.set(shot.shotId, { scene, shot });
  return rows;
}
function namespace(p: ProductionPackage) {
  return [p.projectId, p.chapterId, p.documentId];
}
function fields(a: object, b: object) {
  return Object.keys(b).filter((k) => !sameData(a[k], b[k]) && k !== 'sourceRevision');
}
function dependentRefs(pack: ProductionPackage) {
  const refs = new Map(pack.assets.map((a) => [a.id, a])),
    entities = new Map(pack.entities.map((e) => [e.id, e]));
  return ({ scene, shot }: { scene: ScriptScene; shot: ScriptShot }) => [
    ...shot.referenceAssets.map((r) => refs.get(r.assetId)),
    ...[
      ...scene.participatingCharacters,
      ...scene.locationRefs,
      ...shot.characterRefs,
      ...shot.locationRefs,
      ...shot.propRefs,
    ].map((id) => entities.get(id)),
  ];
}
export function planProductionImport(q: ProductionSequence, input: ScriptInput, mapping: Remap[] = []) {
  const prev = q.session?.script;
  const origin: ScriptDocument['origin'] = 'manual' in input ? 'manual' : 'promptprim';
  need(!prev || prev.origin === origin, 'Use a separate sequence for a different script source.');
  const pack = 'manual' in input ? manualPackage(input.manual, prev?.source) : inspectProductionPackage(input.pack);
  const before = prev?.source;
  need(
    !before || sameData(namespace(before), namespace(pack)),
    'Different project, chapter or document. Use another sequence.',
  );
  const identical = !!before && sameData(before, pack);
  const conflict =
    !!before &&
    !identical &&
    (before.packageId === pack.packageId || before.sourceRevision === pack.sourceRevision);
  const incoming = shotMap(pack),
    old = shotMap(before);
  const removed = Array.from(old.keys()).filter((id) => !incoming.has(id));
  const added = Array.from(incoming.keys()).filter((id) => !old.has(id));
  indexed(mapping, (m) => m.before, 'old shot');
  const mapped = indexed(mapping, (m) => m.after, 'new shot');
  for (const m of mapping)
    need(removed.includes(m.before) && added.includes(m.after), 'Only map a removed shot to a new one.');
  const saved = new Map(prev?.slots.map((s) => [s.shotId, s]));
  const oldRefs = before && dependentRefs(before),
    newRefs = dependentRefs(pack);
  const clips = pictureClips(q);
  const targets = (id: string) =>
    clips.filter((c) => c.bundle?.draft.script?.slot === saved.get(id)?.id && !!saved.get(id)).map((c) => c.id);
  const rows = Array.from(incoming, ([id, current]) => {
    const prior = mapped.get(id)?.before ?? id,
      original = old.get(prior);
    const changes = original ? fields(original.shot, current.shot) : [];
    if (original) {
      if (!sameData(oldRefs(original), newRefs(current))) changes.push('references');
      const changedScene = fields(original.scene, current.scene).filter(
        (k) =>
          k !== 'shots' &&
          (origin !== 'manual' ||
            !['summary', 'sourceParagraphIds', 'sourceParagraphChecksums', 'sourceTextRange'].includes(k)),
      );
      changes.push(...changedScene.map((k) => 'scene.' + k));
    }
    const state = !original ? 'new' : prior !== id ? 'remap' : changes.length ? 'changed' : 'same';
    return { id, prior, state, changes, bundles: targets(prior), current, original, slot: saved.get(prior) };
  });
  const removals = removed.map((id) => ({
    id,
    bundles: targets(id),
    target: mapping.find((m) => m.before === id)?.after,
    suggestions: added.filter((key) =>
      incoming.get(key).shot.sourceParagraphIds.some((pid) => old.get(id).shot.sourceParagraphIds.includes(pid)),
    ),
  }));
  const priorAssets = new Map(before?.assets.map((a) => [a.id, a])),
    nextAssets = new Map(pack.assets.map((a) => [a.id, a]));
  const links = (prev?.links ?? []).filter((link) =>
    sameData(priorAssets.get(link.refId), nextAssets.get(link.refId)),
  );
  const resolved = new Set(links.map((l) => l.refId));
  const missing = pack.assets.filter((a) => !resolved.has(a.id));
  const sceneChanges = before
    ? pack.scenes
        .filter(
          (s) => !before.scenes.some((b) => b.sceneId === s.sceneId && fields(b, s).every((k) => k === 'shots')),
        )
        .map((s) => s.title)
    : [];
  const deletedScenes =
    before?.scenes.filter((s) => !pack.scenes.some((a) => a.sceneId === s.sceneId)).map((s) => s.title) ?? [];
  return { origin, pack, identical, conflict, rows, removals, links, missing, sceneChanges, deletedScenes };
}
export function applyProductionImport(q: ProductionSequence, cmd: ScriptImport): ScriptDocument {
  const prev = q.session?.script;
  const plan = planProductionImport(q, cmd.input, cmd.mapping);
  if (plan.identical) return prev;
  need(
    !plan.conflict || cmd.acceptConflict === true,
    'Conflict. The same package ID or source revision contains different content. Review the changes.',
  );
  const slots = plan.rows.map((r) => ({
    id: r.slot?.id ?? uid(),
    shotId: r.id,
    version: (r.slot?.version ?? 0) + (r.state === 'same' ? 0 : 1),
  }));
  return {
    schema: 1,
    id: prev?.id ?? uid(),
    origin: plan.origin,
    revision: (prev?.revision ?? 0) + 1,
    source: plan.pack,
    links: plan.links,
    slots,
  };
}
export function relinkScript(doc: ScriptDocument, refId: string, asset?: ProductionAsset): ScriptDocument {
  const ref = doc?.source.assets.find((a) => a.id === refId);
  need(ref, 'Unknown source asset.');
  need(!asset || refKind(ref) === asset.kind, 'Match the reference media type.');
  const links = doc.links.filter((l) => l.refId !== refId);
  if (asset) links.push({ refId, assetId: asset.id });
  if (doc.links.find((l) => l.refId === refId)?.assetId === asset?.id) return doc;
  const affected = new Set(
    doc.source.scenes.flatMap((s) =>
      s.shots.filter((sh) => sh.referenceAssets.some((r) => r.assetId === refId)).map((s) => s.shotId),
    ),
  );
  return {
    ...doc,
    links,
    slots: doc.slots.map((s) => (affected.has(s.shotId) ? { ...s, version: s.version + 1 } : s)),
  };
}
export function scriptEntry(doc: ScriptDocument, id: string) {
  const slot = doc?.slots.find((s) => s.id === id);
  need(slot, 'Select an available script shot.');
  const { shot, scene } = shotMap(doc.source).get(slot.shotId);
  const target: ScriptTarget = {
    document: doc.id,
    slot: id,
    version: slot.version,
    shotId: shot.shotId,
    packageId: doc.source.packageId,
    revision: doc.source.sourceRevision,
  };
  const o = shot.shotOverrides;
  const values: Direction = {
    location: o.location || shot.environment || scene.location,
    time: scene.time,
    mood: o.mood || shot.mood || scene.mood,
    camera:
      shot.cameraIntent ||
      [shot.cameraShot, shot.cameraAngle, shot.cameraMovement, shot.composition].filter(Boolean).join(' · '),
    lighting: o.lighting || shot.lighting,
    sound: shot.audioIntent || shot.sound,
    wardrobe: [o.costume, o.appearance].filter(Boolean).join(' · '),
    props: o.props,
  };
  const context: Direction = Object.fromEntries(Object.entries(values).filter(([, v]) => v?.trim()));
  const refs = shot.referenceAssets.map((r) => ({
    ...r,
    local: doc.links.find((l) => l.refId === r.assetId)?.assetId,
  }));
  return { shot, scene, context, target, refs };
}
export function sourceStatus(doc: ScriptDocument, target: ScriptTarget) {
  const slot = doc?.id === target?.document && doc?.slots.find((s) => s.id === target?.slot);
  return !slot ? 'Detached' : slot.version !== target.version ? 'Outdated' : 'Current';
}
const promptFields = [
  'videoPrompt',
  'visualPrompt',
  'motionPrompt',
  'generationIntent',
  'description',
  'negativePrompt',
] as const;
export function bindScript(d: BundleContent, doc: ScriptDocument, id: string, includeDirection: boolean) {
  const { shot, context, target, refs } = scriptEntry(doc, id),
    prev = d.script;
  need(
    !prev || prev.slot === id || sourceStatus(doc, prev) === 'Detached',
    'This Bundle belongs to another shot. Make a new Bundle or map the source on import.',
  );
  const next: ScriptBinding = {
    ...target,
    prompts: [...(prev?.prompts ?? [])],
    media: [...(prev?.media ?? [])],
    context: { ...prev?.context },
  };
  // Import each string as a revision. Never replace the active revision of a
  // locally edited prompt, or promote a negative prompt to a positive one.
  const active = promptFields.find((k) => k !== 'negativePrompt' && shot[k].trim());
  const existing = d.prompts.some((p) => p.role !== 'Guide' && p.role !== 'Output');
  for (const field of promptFields) {
    const text = shot[field];
    if (!text.trim()) continue;
    const link = next.prompts.find((l) => l.field === field);
    const old = link && d.prompts.find((p) => p.id === link.id);
    if (link && !old) continue; // an explicitly removed local prompt stays removed
    if (old) {
      const source = old.revisions.find((r) => r.id === link.revision);
      if (source?.text === text) continue;
      const revision = uid(),
        follow = old.active === link.revision;
      old.revisions.push({ id: revision, parentId: source?.id, text });
      if (follow) old.active = revision;
      next.prompts = next.prompts.map((l) => (l === link ? { ...l, revision } : l));
    } else {
      const revision = uid();
      const p: PromptAsset = {
        id: uid(),
        role: field === active && !existing ? 'Source' : 'Guide',
        active: revision,
        revisions: [{ id: revision, text }],
      };
      d.prompts.push(p);
      next.prompts.push({ field, id: p.id, revision });
    }
  }
  if (includeDirection)
    for (const [key, value] of Object.entries(context)) {
      if (d.lockedContext?.includes(key as keyof Direction) || d.excludedContext?.includes(key as keyof Direction))
        continue;
      if (d.context[key] && d.context[key] !== prev?.context[key]) continue;
      d.context[key] = value;
      next.context[key] = value;
    }
  for (const ref of refs) {
    if (!ref.local) continue;
    const link = next.media.find((x) => x.refId === ref.assetId),
      old = link && d.media.find((m) => m.id === link.id);
    if ((link && !old) || old?.assetId === ref.local || d.media.some((m) => m.assetId === ref.local)) continue;
    // Keep an existing reference (it may have been used in approved takes).
    // A relink creates a new Guide, which the director can promote separately.
    const m = { id: uid(), assetId: ref.local, role: 'Guide' as const };
    d.media.push(m);
    next.media = [...next.media.filter((x) => x.refId !== ref.assetId), { refId: ref.assetId, id: m.id }];
  }
  d.script = next;
}

export function validScriptTarget(t: ScriptTarget) {
  return (
    !!t &&
    [t.document, t.slot, t.packageId, t.revision, t.shotId].every(validKey) &&
    Number.isSafeInteger(t.version) &&
    t.version > 0
  );
}
export function validScriptDocument(doc: ScriptDocument, media: Map<string, ProductionAsset>) {
  try {
    if (
      !doc ||
      doc.schema !== 1 ||
      !validKey(doc.id) ||
      !['manual', 'promptprim'].includes(doc.origin) ||
      !Number.isSafeInteger(doc.revision) ||
      doc.revision < 1 ||
      !Array.isArray(doc.slots) ||
      !Array.isArray(doc.links)
    )
      return false;
    const pack = inspectProductionPackage(doc.source);
    const rows = shotMap(pack),
      refs = new Map(pack.assets.map((a) => [a.id, a]));
    if (doc.origin === 'manual' && (!pack.scenes[0]?.summary || pack.projectId !== 'mediakie:manual')) return false;
    if (
      indexed(doc.slots, (s) => s.id, 'local shot').size !== rows.size ||
      indexed(doc.slots, (s) => s.shotId, 'source shot').size !== rows.size
    )
      return false;
    indexed(doc.links, (l) => l.refId, 'link');
    return (
      doc.slots.every((s) => rows.has(s.shotId) && Number.isSafeInteger(s.version) && s.version > 0) &&
      doc.links.every((l) => refs.has(l.refId) && media.get(l.assetId)?.kind === refKind(refs.get(l.refId)))
    );
  } catch {
    return false;
  }
}
export function validBinding(b: ScriptBinding) {
  return (
    validScriptTarget(b) &&
    Array.isArray(b.prompts) &&
    b.prompts.length <= promptFields.length &&
    b.prompts.every(
      (p) => p && validKey(p.id) && validKey(p.revision) && promptFields.some((k) => k === p.field),
    ) &&
    Array.isArray(b.media) &&
    b.media.length <= 600 &&
    b.media.every((m) => m && validKey(m.id) && validKey(m.refId))
  );
}
