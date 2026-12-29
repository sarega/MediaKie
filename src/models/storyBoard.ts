import { createLocalId } from '../lib/localId';
import type { ProductionAsset, ProductionScene, ProductionShot, ProductionStudio } from './assets';
import { assignDesign, designApprovals, type WorkshopUse } from './workshopDesign';
import {
  frameToAudioSample, frameToSeconds, secondsToFrame, SUPPORTED_FPS, type SequenceFps,
} from './timebase';

// Picture edits live in frame space. A cue belongs to the scene's sound clock,
// even when an edit moves its first or last word into another shot.
export type SoundRange = { from: number; to: number };
export type Beat = SoundRange & { id: string; title: string; shotIds: string[] };
export type Panel = { shotId: string; frames: number; stillId?: string; draftId?: string };
export type Cut = 'A' | 'B';
export type Dependency = 'appearance' | 'position' | 'eyeline' | 'unknown';
export type Relation = { shotId: string; itemId: string; reason: Dependency };
export type Placement = { sceneId: string; cameraId: string; shotId: string };
export type SceneBoard = {
  sceneId: string;
  fps: SequenceFps;
  active: Cut;
  cuts: Record<Cut, Panel[]>;
  beats: Beat[];
  links: Relation[];
  cameras: Placement[];
  master?: { assetId: string; startSample: number; guide?: boolean };
};
export type StoryBoard = {
  version: 1;
  scenes: SceneBoard[];
  decisions: { approvalId: string; withdrawn: boolean; at: string }[];
};
export type StoryPatch = Partial<Pick<ProductionStudio, 'scenes'|'shots'|'storyboard'|'workshop'>>;
export const storyData = (s: ProductionStudio): StoryBoard =>
  s.storyboard ?? { version: 1, scenes: [], decisions: [] };
export const emptyBoard = (sceneId: string, fps: SequenceFps): SceneBoard => ({
  sceneId, fps, active: 'A', cuts: { A: [], B: [] }, beats: [], links: [], cameras: [],
});
export function putBoard(s: ProductionStudio, board: SceneBoard): StoryBoard {
  const doc = storyData(s);
  return { ...doc, scenes: [...doc.scenes.filter(b=>b.sceneId!==board.sceneId), board] };
}
export const totalFrames = (cut: Panel[]) => cut.reduce((n,p)=>n+p.frames,0);
export function intervals(cut: Panel[]) {
  let first = 0;
  return cut.map(p=>{
    const start = first;
    first += p.frames;
    return { ...p, first:start, end:first };
  });
}
export function panelForShot(s: ProductionShot, fps: SequenceFps): Panel {
  return { shotId:s.id, frames:Math.max(2,secondsToFrame(s.duration,fps)) };
}
// Read-only projection for old projects. Creating a board or including a new
// Studio shot is explicit; reopening a project never appends to a director's cut.
export function readBoard(s: ProductionStudio, sceneId: string) {
  const current = s.storyboard?.scenes.find(b=>b.sceneId===sceneId);
  if (current) return current;
  const b = emptyBoard(sceneId,s.sequence.fps);
  const order = s.shots.filter(v=>v.sceneId===sceneId).map(v=>panelForShot(v,b.fps));
  return { ...b, cuts:{A:order,B:order.map(p=>({...p}))} };
}
export function changeCut(b: SceneBoard, cut: Panel[]): SceneBoard {
  return { ...b, cuts:{ ...b.cuts, [b.active]:cut } };
}
export function rollCut(b: SceneBoard, index: number, frame: number) {
  const cut=b.cuts[b.active], row=intervals(cut);
  const left=row[index], right=row[index+1];
  if (!Number.isSafeInteger(frame)||!left||!right||frame<left.first+2||frame>right.end-2||
      Math.max(frame-left.first,right.end-frame)>secondsToFrame(300,b.fps))
    throw Error('Keep at least two frames on each side of the cut.');
  return changeCut(b,cut.map((p,i)=>i===index ? {...p,frames:frame-left.first} :
    i===index+1 ? {...p,frames:right.end-frame} : p));
}
export function movePanel(b: SceneBoard, from: number, to: number) {
  const order = [...b.cuts[b.active]];
  if (!order[from] || !order[to]) return b;
  order.splice(to,0,...order.splice(from,1));
  return changeCut(b,order);
}
export function cueOverlap(b: SceneBoard, range: SoundRange) {
  return intervals(b.cuts[b.active]).filter(p=>frameToAudioSample(p.first,b.fps)<range.to &&
    frameToAudioSample(p.end,b.fps)>range.from).map(p=>p.shotId);
}
export function setRelation(b: SceneBoard, shotId:string, itemId:string, reason?:Dependency) {
  const links=b.links.filter(r=>r.shotId!==shotId||r.itemId!==itemId);
  if (reason) links.push({shotId,itemId,reason});
  return {...b,links};
}
export function reviewImpact(s: ProductionStudio, itemId: string, change:'appearance'|'position', approvalId?:string) {
  const index=designApprovals(s.development), proposed=index.get(approvalId);
  const boards=new Map(s.storyboard?.scenes.map(b=>[b.sceneId,b]));
  return s.shots.flatMap(shot=>{
    const pins=shot.workshopUses?.map(u=>index.get(u.approvalId)).filter(r=>r?.item.id===itemId)??[];
    const link=boards.get(shot.sceneId)?.links.find(l=>l.shotId===shot.id&&l.itemId===itemId);
    const visible=proposed&&change==='appearance' ? pins.find(r=>r.approval.role===proposed.approval.role) : pins[0];
    const unknown=link?.reason==='unknown';
    if (!unknown && (change==='position' ? !link&&!pins.length : !visible&&link?.reason!=='appearance')) return [];
    return [{shot, reason:unknown ? 'unknown' as const : change==='appearance'&&visible ? 'appearance' as const :
      link?.reason??'appearance' as const, pinned:visible, locked:!!shot.lockDesigns}];
  });
}
export function setDecision(s:ProductionStudio,approvalId:string,withdrawn:boolean):StoryPatch {
  const doc=storyData(s);
  if (!designApprovals(s.development).has(approvalId)||doc.decisions.length>=10000)
    throw Error('Review the selected shots and approval.');
  return {
    storyboard:{...doc,decisions:[...doc.decisions,{approvalId,withdrawn,at:new Date().toISOString()}]},
    shots:withdrawn ? s.shots.map(shot=>shot.workshopUses?.some(u=>u.approvalId===approvalId&&u.send)
      ? {...shot,workshopUses:shot.workshopUses.map(u=>u.approvalId===approvalId?{...u,send:false}:u)} : shot) : s.shots,
  };
}
// A scope is a snapshot of the chosen shots. Adding a shot to a beat later
// must never silently grant it permission to use or transmit old artwork.
export function pinSelection(s:ProductionStudio, b:SceneBoard, approvalId:string, targets:string[],
  scope?:WorkshopUse['scope']):StoryPatch {
  if (targets.some(id=>!s.shots.some(shot=>shot.id===id&&shot.sceneId===b.sceneId)))
    throw Error('Review the selected shots and approval.');
  const selected=new Set(targets);
  const shots=assignDesign(s,approvalId,targets).map(shot=>{
    if (!selected.has(shot.id)) return shot;
    return {...shot,workshopUses:shot.workshopUses.map(use=>use.approvalId!==approvalId?use:{...use,scope})};
  });
  return {storyboard:putBoard(s,b),shots};
}
export function removeFromStory(s: ProductionStudio, sceneId: string, shotId?: string): StoryPatch {
  const keep=(id:string)=>id!==shotId;
  const shots=s.shots.filter(shot=>shotId?keep(shot.id):shot.sceneId!==sceneId);
  const scenes=s.scenes.filter(scene=>shotId||scene.id!==sceneId);
  if (!s.storyboard) return {shots,scenes};
  const boards=s.storyboard.scenes.filter(b=>shotId||b.sceneId!==sceneId).map(b=>{
    if (b.sceneId!==sceneId) return b;
    const visible=(p:{shotId:string})=>keep(p.shotId);
    return { ...b, beats:b.beats.map(c=>({...c,shotIds:c.shotIds.filter(keep)})),
      cuts:{ A:b.cuts.A.filter(visible), B:b.cuts.B.filter(visible) },
      cameras:b.cameras.filter(visible), links:b.links.filter(visible) };
  });
  return {scenes,shots,storyboard:{...s.storyboard,scenes:boards}};
}
export const storyMedia = (doc?:StoryBoard)=>doc?.scenes.flatMap(b=>[
  ...(b.master?[b.master.assetId]:[]),
  ...[...b.cuts.A,...b.cuts.B].flatMap(p=>p.stillId?[p.stillId]:[]),
])??[];

export function validateBoard(s: ProductionStudio, assets: ProductionAsset[]) {
  const doc=s.storyboard;
  if (doc===undefined) return;
  const check=(ok:unknown)=>{ if (!ok) throw Error('Invalid Story Board. Review the shots, media, timing and design links.'); };
  const integer=(n:number,min=0,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
  const unique=(values:string[])=>new Set(values).size===values.length;
  const list=(values:unknown[],max:number)=>Array.isArray(values)&&values.length<=max;
  const id=(v:string)=>typeof v==='string'&&v.length>0&&v.length<=100;
  const index=designApprovals(s.development);
  const media=new Map(assets.map(a=>[a.id,a.kind]));
  const designs=new Set(s.development?.items.map(i=>i.id));
  const drafts=new Set(s.development?.items.flatMap(i=>i.versions.map(v=>v.id)));
  check(doc?.version===1&&list(doc.scenes,100)&&list(doc.decisions,10000));
  check(unique(doc.scenes.map(b=>b.sceneId)));
  const inactive=new Set<string>();
  for (const d of doc.decisions) {
    check(index.has(d.approvalId)&&typeof d.withdrawn==='boolean'&&typeof d.at==='string'&&Number.isFinite(Date.parse(d.at)));
    if(d.withdrawn)inactive.add(d.approvalId);else inactive.delete(d.approvalId);
  }
  for(const shot of s.shots) for(const use of shot.workshopUses??[]) {
    check(!use.send||!inactive.has(use.approvalId));
    if (use.scope) check(['beat','scene','shot'].includes(use.scope.kind)&&
      (use.scope.kind!=='beat'||id(use.scope.id))&&
      (use.scope.from===undefined&&use.scope.to===undefined||integer(use.scope.from)&&integer(use.scope.to,use.scope.from+1)));
  }
  const usedCameras=new Set<string>();
  for (const b of doc.scenes) {
    check(s.scenes.some(c=>c.id===b.sceneId)&&SUPPORTED_FPS.includes(b.fps)&&['A','B'].includes(b.active));
    const shots=new Set(s.shots.filter(shot=>shot.sceneId===b.sceneId).map(shot=>shot.id));
    if (b.master!==undefined) check(media.get(b.master?.assetId)==='audio'&&integer(b.master.startSample)&&
      (b.master.guide===undefined||typeof b.master.guide==='boolean'));
    for (const cut of [b.cuts.A,b.cuts.B]) {
      check(list(cut,1000)&&unique(cut.map(p=>p.shotId)));
      for (const p of cut) check(shots.has(p.shotId)&&integer(p.frames,2,secondsToFrame(300,b.fps))&&
        (p.stillId===undefined||media.get(p.stillId)==='image')&&
        (p.draftId===undefined||drafts.has(p.draftId))&&!(p.draftId&&p.stillId));
    }
    check(list(b.beats,2000)&&unique(b.beats.map(c=>c.id)));
    for (const c of b.beats) check(id(c.id)&&typeof c.title==='string'&&c.title.length<=2000&&
      integer(c.from)&&integer(c.to,c.from+1)&&list(c.shotIds,1000)&&unique(c.shotIds)&&c.shotIds.every(v=>shots.has(v)));
    check(list(b.links,10000)&&unique(b.links.map(l=>JSON.stringify([l.itemId,l.shotId]))));
    for (const l of b.links) check(shots.has(l.shotId)&&designs.has(l.itemId)&&
      ['eyeline','position','appearance','unknown'].includes(l.reason));
    check(list(b.cameras,1000)&&unique(b.cameras.map(c=>c.shotId)));
    for (const c of b.cameras) {
      const key=JSON.stringify([c.sceneId,c.cameraId]);
      check(id(c.sceneId)&&id(c.cameraId)&&shots.has(c.shotId)&&!usedCameras.has(key));
      usedCameras.add(key);
    }
  }
}

export function createRehearsal(s:ProductionStudio, createShot:(id:string)=>ProductionShot, scene:ProductionScene,
  descriptions:{title:string; action:string; camera:string}[], poster?:string) {
  const b=emptyBoard(scene.id,24);
  const shots=descriptions.map((description,i)=>({
    ...createShot(scene.id), ...description, sceneId:scene.id, id:createLocalId(), duration:i===0?4:3,
    dialogue:i===1?'ยังเก็บไว้เหรอ':'',
  }));
  b.cuts.A=shots.map(p=>panelForShot(p,b.fps));
  b.cuts.B=b.cuts.A.map((p,i)=>({...p,frames:[96,60,84][i]}));
  b.beats=[{id:createLocalId(),title:scene.title,from:0,to:288000,shotIds:shots.slice(0,2).map(p=>p.id)},
    {id:createLocalId(),title:shots[1].dialogue,from:288000,to:384000,shotIds:shots.slice(1).map(p=>p.id)}];
  const next={...s, scenes:[...s.scenes,scene], shots:[...s.shots,...shots]};
  if (poster) {
    const source=designApprovals(s.development).get(poster);
    if (!source) throw Error('Review the selected shots and approval.');
    b.links.push({shotId:shots[1].id,itemId:source.item.id,reason:'eyeline'});
    next.shots=assignDesign(next,poster,[shots[0].id,shots[2].id]);
  }
  return {scenes:next.scenes,shots:next.shots,storyboard:putBoard(s,b)};
}
export const boardSeconds = (b:SceneBoard) => frameToSeconds(totalFrames(b.cuts[b.active]),b.fps);
