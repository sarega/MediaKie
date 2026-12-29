import { createLocalId } from '../lib/localId';
import {sourceMedia,validGrants,validReferences,type DesignReference,type SourceGrant} from './workshopSources';
import type { Assistant } from './workshopAgent';
import type { ProductionAsset, ProductionShot, ProductionStudio } from './assets';

// Workshop drawings are project data. Only an explicitly approved raster is a Library
// output. Camera scenes and the original reference sheets keep their existing schemas.
export const itemKinds = ['character', 'wardrobe', 'place', 'map', 'prop', 'other'] as const;
export const designRoles = ['design', 'face', 'profile', 'wardrobe', 'surface', 'plan'] as const;
export const referenceUses = ['picture', 'palette', 'reference'] as const;
export const arrangements = ['single', 'grid', 'inset'] as const;
export const treatments = ['natural', 'warm', 'cool', 'pencil'] as const;
export const studyKinds = ['layout', 'light', 'drawing', 'moon'] as const;
export type DesignKind = typeof itemKinds[number];
export type DesignRole = typeof designRoles[number];
export type StudyKind = typeof studyKinds[number];
export const DESIGN_WIDTH = 1200, DESIGN_HEIGHT = 800;
export const MAX_SOURCES = 12, MAX_POINTS = 1500, MAX_STROKES = 250, MAX_VERSIONS = 100;
export const MAX_DESIGNS = 300;
const MAX_PROJECT_POINTS = 500000;
export type DesignSource = { assetId: string; role: typeof referenceUses[number]; enabled: boolean };
export type DesignStroke = {
  tabletId?:string;
  color: string;
  size: number;
  // Integer x, y pairs in board coordinates. Never store raster data in production.json.
  points: number[];
};
export type DesignCrop = { x: number; y: number; width: number; height: number };
export type DesignMoon = { x: number; y: number; radius: number };
export type DesignApproval = { id: string; assetId: string; role: DesignRole; approvedAt: string };
export type WorkshopUse = {
  approvalId: string;
  send: boolean;
  scope?: { kind: 'scene'|'beat'|'shot'; id?: string; from?: number; to?: number };
};
export function withdrawn(s: ProductionStudio, approvalId: string) {
  const decisions=s.storyboard?.decisions;
  if (decisions) for(let i=decisions.length-1;i>=0;--i) {
    if (decisions[i].approvalId===approvalId) return decisions[i].withdrawn;
  }
  return false;
}
export interface DesignVersion {
  references?:DesignReference[];
  id: string;
  number: number;
  parentId?: string;
  sources: DesignSource[];
  note: string;
  direction: string;
  layout: typeof arrangements[number];
  look: typeof treatments[number];
  strokes: DesignStroke[];
  moon?: DesignMoon;
  crop?: DesignCrop;
  proposal?: {
    grants?:SourceGrant[];
    requestId: string;
    agent: 'fixture-local' | Assistant;
    model?: string;
    revision?: number;
    variant: 'A' | 'B';
    kind: StudyKind | 'agent';
    direction: string;
    note: string;
    sources: DesignSource[];
  };
  approval?: DesignApproval;
}
export interface DesignItem {
  id: string;
  name: string;
  kind: DesignKind;
  activeVersionId: string;
  nextNumber: number;
  versions: DesignVersion[];
}
export interface Development {
  version: 1;
  activeItemId: string;
  items: DesignItem[];
}
export const activeDesign = (d?: Development) => d?.items.find(i => i.id === d.activeItemId);
export const designVersion = (item?: DesignItem) => item?.versions.find(v => v.id === item.activeVersionId);
export const designAssetIds = (d?: Development) => d?.items.flatMap(i => i.versions.flatMap(v => [
  ...v.sources.map(s => s.assetId),
  ...(v.references?.flatMap(sourceMedia)??[]),
  ...(v.proposal?.sources.map(s => s.assetId) ?? []),
  ...(v.approval ? [v.approval.assetId] : []),
])) ?? [];

export function designApprovals(d?: Development) {
  const index = new Map<string, { item: DesignItem; version: DesignVersion; approval: DesignApproval }>();
  for (const item of d?.items ?? []) for (const version of item.versions) {
    if (version.approval) index.set(version.approval.id, { item, version, approval: version.approval });
  }
  return index;
}
export function shotDesigns(studio: ProductionStudio, shot: ProductionShot) {
  if (!shot.workshopUses?.length) return [];
  const map = designApprovals(studio.development);
  return shot.workshopUses.map(use => {
    const ref = map.get(use.approvalId);
    if (!ref) throw Error('This shot has an unavailable Workshop approval.');
    return { ...ref, send: use.send };
  });
}

export function validateDevelopment(studio: ProductionStudio, assets: ProductionAsset[]) {
  const { development: d, shots } = studio;
  if (d === undefined && !shots.some(s => s.workshopUses !== undefined)) return;
  const check = (condition: unknown) => {
    if (!condition) throw Error('Invalid Workshop design data. Check the versions, images and shot assignments.');
  };
  const number = (n: number, min: number, max: number) => Number.isSafeInteger(n) && n >= min && n <= max;
  const text = (s: string, max: number) => typeof s === 'string' && s.length <= max;
  const id = (s: string) => text(s, 100) && /^[\w-]+$/.test(s);
  const kinds=new Map(assets.map(a=>[a.id,a.kind]));
  const images = new Set(assets.filter(a => a.kind === 'image').map(a => a.id));
  const validSources = (list: DesignSource[]) => Array.isArray(list) && list.length <= MAX_SOURCES &&
    list.every(s => s && images.has(s.assetId) && referenceUses.includes(s.role) && typeof s.enabled === 'boolean') &&
    new Set(list.map(s => s.assetId)).size === list.length;
  const approvals = new Map<string, string>();
  if (d !== undefined) {
    check(d && d.version === 1 && Array.isArray(d.items) && d.items.length > 0 && d.items.length <= MAX_DESIGNS);
    const itemIds = new Set<string>(), versionIds = new Set<string>();
    const requests = new Map<string, { parent: string; origin: string; variants: Set<string> }>();
    let totalPoints = 0;
    for (const item of d.items) {
      check(item && id(item.id) && !itemIds.has(item.id) && text(item.name, 100) && itemKinds.includes(item.kind));
      itemIds.add(item.id);
      check(Array.isArray(item.versions) && item.versions.length > 0 && item.versions.length <= MAX_VERSIONS);
      let last = 0;
      const earlier = new Set<string>();
      for (const v of item.versions) {
        check(v && id(v.id) && !versionIds.has(v.id) && number(v.number, last + 1, 1e7));
        check(v.parentId === undefined || earlier.has(v.parentId));
        earlier.add(v.id); versionIds.add(v.id); last = v.number;
        check(text(v.note, 4000) && text(v.direction, 2000) && arrangements.includes(v.layout) &&
          treatments.includes(v.look) && validSources(v.sources) &&
          (v.references===undefined||validReferences(v.references,kinds)));
        const p = v.proposal;
        if (p !== undefined) check(p && v.parentId && id(p.requestId) && ['A', 'B'].includes(p.variant) &&
          (p.kind==='agent' ? ['mediakie','codex','claude'].includes(p.agent) && text(p.model,120) && !!p.model.trim() &&
            number(p.revision,0,Number.MAX_SAFE_INTEGER) : p.agent==='fixture-local' && studyKinds.includes(p.kind)) &&
          text(p.direction, 2000) && text(p.note, 4000) &&
          validSources(p.sources) && p.sources.every(s => s.enabled) && (p.grants===undefined||validGrants(p.grants)));
        if (p) {
          const origin = JSON.stringify([p.agent,p.model,p.revision,p.kind]);
          const request = requests.get(p.requestId) ?? {parent: v.parentId, origin, variants: new Set<string>()};
          check(request.parent === v.parentId && request.origin === origin && !request.variants.has(p.variant));
          request.variants.add(p.variant);
          requests.set(p.requestId, request);
        }
        const m = v.moon;
        if (m !== undefined) check(m && number(m.radius, 10, 240) &&
          number(m.x, m.radius, DESIGN_WIDTH - m.radius) && number(m.y, m.radius, DESIGN_HEIGHT - m.radius));
        const r = v.crop;
        if (r !== undefined) check(r && number(r.x, 0, DESIGN_WIDTH - 1) && number(r.y, 0, DESIGN_HEIGHT - 1) &&
          number(r.width, 8, DESIGN_WIDTH - r.x) && number(r.height, 8, DESIGN_HEIGHT - r.y));
        check(Array.isArray(v.strokes) && v.strokes.length <= MAX_STROKES);
        const tabletIds=new Set<string>();
        for (const stroke of v.strokes) {
          if(stroke?.tabletId!==undefined){
            check(typeof stroke.tabletId==='string'&&/^[0-9a-f]{32}-\d{1,2}$/.test(stroke.tabletId)&&!tabletIds.has(stroke.tabletId));
            tabletIds.add(stroke.tabletId);
          }
          check(stroke && text(stroke.color, 7) && /^#[\da-f]{6}$/i.test(stroke.color) &&
            number(stroke.size, 1, 80) && Array.isArray(stroke.points) && stroke.points.length >= 2 &&
            stroke.points.length % 2 === 0 && stroke.points.length <= MAX_POINTS * 2 &&
            stroke.points.every((n,i) => number(n, 0, i % 2 ? DESIGN_HEIGHT : DESIGN_WIDTH)));
          totalPoints += stroke.points.length / 2;
          check(totalPoints <= MAX_PROJECT_POINTS);
        }
        const a = v.approval;
        if (a !== undefined) {
          check(a && id(a.id) && !approvals.has(a.id) && designRoles.includes(a.role) && images.has(a.assetId) &&
            text(a.approvedAt, 40) && Number.isFinite(Date.parse(a.approvedAt)) &&
            hasArtwork(v));
          approvals.set(a.id, item.id + '/' + a.role);
        }
      }
      check(earlier.has(item.activeVersionId) && number(item.nextNumber, last + 1, 1e7 + 1));
    }
    check(itemIds.has(d.activeItemId));
  }
  for (const shot of shots) {
    check(shot.lockDesigns===undefined||typeof shot.lockDesigns==='boolean');
    if (shot.workshopUses === undefined) continue;
    const uses = shot.workshopUses;
    check(Array.isArray(uses) && uses.length <= 100 && uses.every(u =>
      u && approvals.has(u.approvalId) && typeof u.send === 'boolean'));
    check(new Set(uses.map(u => approvals.get(u.approvalId))).size === uses.length);
  }
}

// An existing approved image cannot silently acquire a different source, role or appearance.
export function assertApprovalsUnchanged(previous?: Development, next?: Development) {
  const protectedVersions = new Map<string, { itemId: string; version: DesignVersion }>();
  for (const item of previous?.items ?? []) for (const version of item.versions)
    if (version.approval) protectedVersions.set(version.id, { itemId: item.id, version });
  for (const item of next?.items ?? []) for (const version of item.versions) {
    const old = protectedVersions.get(version.id);
    if (version.approval && !old) throw Error('Approve the design from Workshop.');
    if (old && (old.itemId !== item.id || JSON.stringify(old.version) !== JSON.stringify(version)))
      throw Error('Start a new draft to edit an approved version.');
    protectedVersions.delete(version.id);
  }
  if (protectedVersions.size) throw Error('Start a new draft to edit an approved version.');
}
export function hasArtwork(v: DesignVersion) {
  return !!v.moon || !!v.strokes.length || v.sources.some(s => s.enabled && s.role === 'picture');
}
export function suggestedStudy(direction: string): StudyKind {
  if (/moon|จันทร์|พระจัน/i.test(direction)) return 'moon';
  if (/grid|layout|arrange|จัดวาง|จัดภาพ|ตาราง|องค์ประกอบ/i.test(direction)) return 'layout';
  if (/pencil|sketch|draw|ดินสอ|เส้น|สเก็ตช์/i.test(direction)) return 'drawing';
  return 'light';
}

export function newDesign(name: string, kind: DesignKind = 'prop'): DesignItem {
  const version: DesignVersion = {
    id: createLocalId(), number: 1, sources: [], note: '', direction: '', layout: 'grid', look: 'natural', strokes: [],
  };
  return { id: createLocalId(), name, kind, activeVersionId: version.id, nextNumber: 2, versions: [version] };
}

export function putDesign(d: Development | undefined, item: DesignItem): Development {
  const list = d?.items ?? [];
  const items = list.some(v => v.id === item.id) ? list.map(v => v.id === item.id ? item : v) : [...list, item];
  if (items.length > MAX_DESIGNS) throw Error('This project has reached its design limit.');
  let total = 0;
  for (const entry of items) for (const v of entry.versions) for (const stroke of v.strokes) {
    total += stroke.points.length / 2;
    if (total > MAX_PROJECT_POINTS) throw Error('There is no room for more lines. Remove unused drafts or strokes.');
  }
  return { version: 1, activeItemId: item.id, items };
}
export function changeVersion(item: DesignItem, patch: Partial<Pick<DesignVersion,
  'note' | 'direction' | 'sources' | 'references' | 'strokes' | 'crop' | 'layout' | 'look' | 'moon'
>>): DesignItem {
  const draft = designVersion(item);
  if (!draft || draft.approval) throw Error('Start a new draft to edit an approved version.');
  return { ...item, versions: item.versions.map(v => v === draft ? { ...v, ...patch } : v) };
}

export function attachSources(item: DesignItem, ids: string[]) {
  const draft = designVersion(item);
  const existing = new Set(draft.sources.map(s => s.assetId));
  const fresh = [...new Set(ids)].filter(id => !existing.has(id));
  if (existing.size + fresh.length > MAX_SOURCES) throw Error('Choose up to 12 source images.');
  if (!fresh.length) return item;
  return changeVersion(item, { sources: [
    ...draft.sources, ...fresh.map(assetId => ({ assetId, role: 'picture' as const, enabled: true })),
  ] });
}

// Both options are direct children of the same version. The local assistant only
// arranges the selected references and ink. Its result can be edited without a provider.
export function branchDesign(item: DesignItem, study?: StudyKind, requestId = createLocalId()): DesignItem {
  const base = designVersion(item);
  if (!base) throw Error('Choose a Workshop version.');
  if (study && item.versions.some(v => v.proposal?.requestId === requestId)) return item;
  const count = study ? 2 : 1;
  if (item.versions.length + count > MAX_VERSIONS) throw Error('This design has reached its version limit.');
  const variants = Array.from({ length: count }, (_, offset) => {
    const draft: DesignVersion = {
      ...base, id: createLocalId(), number: item.nextNumber + offset, parentId: base.id,
    };
    delete draft.approval;
    delete draft.proposal;
    if (study) {
      const sources = base.sources.filter(s => s.enabled);
      const pictures = sources.filter(s => s.role === 'picture');
      if (!hasArtwork(base)) throw Error('Choose a picture or sketch some lines first.');
      draft.proposal = { requestId, agent:'fixture-local', kind: study, variant: offset ? 'B' : 'A', sources, note: base.note, direction: base.direction };
      // A working copy may keep unselected sources nearby. They do not take part in the result.
      if (study === 'layout') {
        if (pictures.length < 2) throw Error('Select at least two pictures for a layout study.');
        draft.layout = offset ? 'inset' : 'grid';
      } else if (study === 'moon') {
        draft.moon = {x: offset ? 890 : 310, y: base.moon?.y ?? 192, radius: base.moon?.radius ?? 88};
      } else if (study === 'light') {
        draft.look = offset ? 'cool' : 'warm';
      } else draft.look = offset ? 'natural' : 'pencil';
    }
    return draft;
  });
  return { ...item, nextNumber: item.nextNumber + count, activeVersionId: variants[0].id, versions: [...item.versions, ...variants] };
}

export function approveDesign(d: Development, versionId: string, approval: DesignApproval): Development {
  const item = activeDesign(d);
  const version = designVersion(item);
  if (!version || version.id !== versionId || version.approval) throw Error('The draft changed. Review it before approving.');
  if (!hasArtwork(version)) {
    throw Error('Choose a picture or sketch some lines first.');
  }
  return putDesign(d, { ...item, versions: item.versions.map(v => v === version ? { ...v, approval } : v) });
}

export function assignDesign(studio: ProductionStudio, approvalId: string, shotIds: string[]): ProductionShot[] {
  const selected = new Set(shotIds);
  const index = designApprovals(studio.development);
  const proposed = index.get(approvalId);
  if (withdrawn(studio,approvalId)) throw Error('Review the withdrawn approval before using it again.');
  if (studio.shots.some(s=>selected.has(s.id)&&s.lockDesigns)) throw Error('Unlock the shot designs before replacing them.');
  if (!proposed || !selected.size || studio.shots.filter(s => selected.has(s.id)).length !== selected.size)
    throw Error('Review the selected shots and approval.');
  return studio.shots.map(shot => {
    if (!selected.has(shot.id)) return shot;
    const uses = shot.workshopUses ?? [];
    if (uses.some(u => u.approvalId === approvalId)) return shot;
    // A replacement gets its own permission. A previous version's permission never follows it.
    const other = uses.filter(u => {
      const old = index.get(u.approvalId);
      return old?.item.id !== proposed.item.id || old.approval.role !== proposed.approval.role;
    });
    if (other.length>=100) throw Error('One of the selected shots has reached its design limit.');
    return { ...shot, workshopUses: [...other, { approvalId, send: false }] };
  });
}
