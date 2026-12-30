import type { ProductionAsset, ProductionStudio, ProductionSequence } from './assets';
import {
  cameraFormat,
  cameraNote,
  passes,
  shotSeconds,
  shotTitle,
  types,
  validateCameraScene,
  type CameraScene,
  type CameraPass,
} from './cameraLab';
import { MAIN_PROP, sizeOf, visibleObject } from './objectTransform';
import { targetIndex } from './setPresets';
import { newSequence, sequenceIdentity, suggestDuplicateName } from './namedSequences';
import { frameToAudioSample } from './timebase';
import { manualPackage, inspectProductionPackage } from './productionPackage';
import { createLocalId } from '../lib/localId';
import { boardMaster, describeGuide, newBook, renderSnapshot } from './guideData';
import { asCue, createStoryboardSession } from './sessionCommands';
import { validateStudio } from './production';
import type { ReferenceTrack } from './shooting';

export type ShotMedia = {
  shotId: string;
  clip: ProductionAsset;
  start: ProductionAsset;
  end: ProductionAsset;
};
export type WorkshopTarget = 'shooting' | 'editing';
export type CameraOutput = WorkshopTarget | 'movie' | 'shot';

function scriptFor(s: CameraScene, version: string) {
  const actions = s.shots.map((k, i) => k.action.trim() || shotTitle(k, i));
  const pack = manualPackage(actions.map((a) => ' | | ' + a).join('\n'));
  pack.projectId = pack.project.id = 'mediakie:camera-lab';
  pack.documentId = pack.chapter.documentId = 'camera-' + s.id;
  pack.packageId = 'animatic-' + version;
  const section = pack.scenes[0];
  section.title = pack.chapter.title = s.title.trim() || 'Camera Lab';
  section.sourceDocumentId = pack.documentId;
  section.time = s.night ? 'Night' : 'Day';
  section.location = s.place?.trim() || (s.set === 'cinema' ? 'Cinema' : 'Studio');
  section.narrativePurpose = s.idea?.trim() || '';
  section.shots.forEach((shot, i) => {
    const k = s.shots[i];
    // Stable scene-local shot identities survive reordering between revisions.
    Object.assign(shot, {
      shotId: k.id,
      action: actions[i],
      description: actions[i],
      subject: k.subject==='moving' ? s.extras[targetIndex(s,k)]?.name||s.actor : s.actor,
      lighting: section.time,
      environment: section.location,
      cameraIntent: cameraNote(s, k),
      cameraMovement: k.subject === 'moving' ? 'Tracking' : k.mode,
      sourceDocumentId: pack.documentId,
      duration: shotSeconds(s, k),
      audioIntent: 'Silent animatic',
      sourceParagraphIds: [k.id],
    });
    for (const table of [pack.prompts, pack.sourceTraceability, pack.generationIntent]) {
      for (const key of Object.keys(table[i])) table[i][key] = shot[key];
    }
  });
  section.sourceParagraphIds = s.shots.map((k) => k.id);
  return inspectProductionPackage(pack);
}

export function animaticName(studio: ProductionStudio, s: CameraScene) {
  const taken = [sequenceIdentity(studio).name, ...(studio.savedSequences ?? []).map((v) => v.name)];
  const preferred = (s.title.trim() || 'Camera Lab') + ' · Animatic';
  return taken.includes(preferred) ? suggestDuplicateName(preferred, taken) : preferred;
}

// Both workspaces open the same kind of cut. V1 is real, editable picture in a
// new animatic. Reference media is preview-only and never submitted to a model.
export function appendAnimatic(
  studio: ProductionStudio,
  assets: ProductionAsset[],
  scene: CameraScene,
  pass: CameraPass,
  media: ShotMedia[],
  sequenceId: string,
  includeSound=true,
) {
  validateCameraScene(scene);
  if (
    media.length !== scene.shots.length ||
    media.some(
      (source, i) =>
        source.shotId !== scene.shots[i].id ||
        source.clip.kind !== 'video' ||
        source.start.kind !== 'image' ||
        source.end.kind !== 'image',
    )
  )
    throw Error('Incomplete Camera Lab render.');
  const next = newSequence(studio, sequenceId, animaticName(studio, scene));
  if (next === studio)
    throw Error('Cannot create this animatic. The project may already have 100 timelines.');
  const tracks: ReferenceTrack[] = [
    ['Storyboard', 'Animatic · ' + passes[pass], '#2dd4bf'],
    ['Storyboard', 'Start', '#6ee7b7'],
    ['Storyboard', 'End', '#fca5a5'],
    ['Camera', 'Camera', '#7dd3fc'],
    ['Object', 'Blockout', '#fcd34d'],
    ['Story', 'Action', '#fda4af'],
  ].map(([role, label, color], i) => ({
    id: 'lab-track-' + i,
    role: role as ReferenceTrack['role'],
    label,
    color,
    locked: false,
    mute: false,
    solo: false,
    regions: [],
  }));
  const pack = scriptFor(scene, sequenceId);
  let cursor = 0;
  const entries = scene.shots.map((k, i) => {
    const inFrame = cursor,
      outFrame = (cursor += k.frameCount);
    const refBundle = { id: 'lab-' + k.id, name: shotTitle(k, i) };
    const { clip, start, end } = media[i];
    const base = (idx: number) => ({ id: 'lab-' + idx + '-' + k.id, inFrame, outFrame, refBundle });
    [clip, start, end].forEach((asset, j) =>
      tracks[j].regions.push({
        ...base(j),
        kind: 'media',
        assetIds: [asset.id],
        usage: 'preview',
        sourceIn: 0,
        // ReferenceRegion uses seconds on the editor's decimal FPS grid. Keep
        // actual file duration, camera samples and session ticks rational.
        ...(j === 0 ? { sourceDuration: k.frameCount / scene.fps } : {}),
      }),
    );
    const script = pack.scenes[0].shots[i];
    [
      script.cameraIntent,
      (visibleObject(scene,MAIN_PROP) ? types[scene.prop.type] + ' · ' +
        Number(sizeOf(scene,MAIN_PROP)[1].toFixed(3)) + ' m · ' : '') +
        scene.extras.filter(p=>!p.control?.hidden).length + ' shapes',
      script.action,
    ].forEach((text, j) => tracks[j + 3].regions.push({ ...base(j + 3), kind: 'text', text }));
    return {
      shotId: k.id,
      assetId: clip.id,
      range: { from: frameToAudioSample(inFrame, scene.fps), to: frameToAudioSample(outFrame, scene.fps) },
    };
  });
  const rendered = media.flatMap((m) => [m.clip, m.start, m.end]);
  const sequence: ProductionSequence = createStoryboardSession(
    { clips: [], audio: [], ...cameraFormat(scene) },
    rendered,
    { op: 'script.import', input: { pack } },
    entries,
  );
  sequence.binAssetIds = rendered.map((a) => a.id);
  sequence.shooting = { version: 1, fps: scene.fps, durationFrames: cursor, tracks };
  const guides=scene.shots.map((k,i)=>{
    const clip=sequence.clips[i];
    return describeGuide(studio,scene,k,media[i],clip.id,clip.takeStack?.shotId??clip.id,tracks[0].regions[i].inFrame);
  });
  sequence.animatic={...newBook(),renders:[renderSnapshot(scene,pass,guides)],slots:guides.map(g=>({
    clipId:g.clipId,guideId:g.id,refId:'lab-'+g.cameraId,from:g.originalFrame,frames:g.frames,
    sourceIn:0,track:'V1',picture:true,
  }))};
  const master=includeSound&&boardMaster(studio,scene,assets);
  if(master) {
    const {asset,start,end}=master;
    // One continuous, sample-accurate cue. Picture edits never slice it.
    const audio=asCue({id:createLocalId(),track:1,assetId:asset.id,offset:0,
      start:start/48000,end:end/48000,volume:1,muted:false},asset,'Dialogue');
    if(master.board.master.guide)audio.cue.guide=true;
    sequence.audio=[audio];
    sequence.audioTrackCount=2;
    sequence.trackStates={A2:{label:'Master · Dialogue',department:'Dialogue'}};
    sequence.binAssetIds.push(asset.id);
  }
  next.sequence = sequence;
  const combined = [...rendered, ...assets];
  validateStudio(next, combined);
  return { studio: next, assets: combined };
}
