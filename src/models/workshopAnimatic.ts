import type { ProductionAsset, ProductionStudio, ProductionSequence } from './assets';
import {
  cameraFormat,
  cameraNote,
  shotSeconds,
  shotTitle,
  types,
  validateCameraScene,
  type CameraScene,
  type CameraPass,
} from './cameraLab';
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
export type WorkshopTarget = 'shooting';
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

// Camera Lab creates a timed Shooting board. The render book retains the
// endpoint stills for explicit frame handoffs. Editing starts with no picture.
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
  const video: ReferenceTrack = {
    id:'lab-track-0',role:'Storyboard',label:'Animatic',color:'#2dd4bf',
    locked:false,mute:false,solo:false,regions:[],
  };
  const tracks = [video];
  const pack = scriptFor(scene, sequenceId);
  let cursor = 0;
  const entries = scene.shots.map((k, i) => {
    const inFrame = cursor,
      outFrame = (cursor += k.frameCount);
    const refBundle = { id: 'lab-' + k.id, name: shotTitle(k, i) };
    video.regions.push({
      id:'lab-0-'+k.id,inFrame,outFrame,refBundle,kind:'media',
      assetIds:[media[i].clip.id],usage:'reference',sourceIn:0,sourceDuration:k.frameCount/scene.fps,
    });
    return {
      shotId: k.id,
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
  sequence.binAssetIds = media.map(m=>m.clip.id);
  const spanSec = Math.min(45,scene.shots[0].frameCount / scene.fps);
  sequence.shooting = { version:1, fps:scene.fps, durationFrames:cursor, tracks,
    directorState:{modality:'video',modelId:'wan/3-0-video',target:'V1',spanSec,fineSpan:!Number.isInteger(spanSec)} };
  const guides=scene.shots.map((k,i)=>describeGuide(studio,scene,k,media[i],createLocalId(),createLocalId(),video.regions[i].inFrame));
  sequence.animatic={...newBook(),renders:[renderSnapshot(scene,pass,guides)],slots:guides.map(g=>({
    clipId:g.clipId,guideId:g.id,refId:'lab-'+g.cameraId,from:g.originalFrame,frames:g.frames,
    sourceIn:0,track:'Reference',picture:false,
  }))};
  const master=includeSound&&boardMaster(studio,scene,assets);
  if(master) {
    const {asset,start,end}=master;
    if(master.board.master.guide) {
      tracks.push({
        id:'lab-master',label:'Master',role:'Dialogue',color:'#c4b5fd',locked:false,mute:false,solo:false,
        regions:[{id:createLocalId(),kind:'media',assetIds:[asset.id],usage:'reference',
          sourceIn:start/48000,sourceDuration:asset.metadata.duration,inFrame:0,outFrame:cursor}],
      });
    } else {
      // An explicitly selected final master remains a single sample-accurate cue.
      sequence.audio=[asCue({id:createLocalId(),track:1,assetId:asset.id,offset:0,
        start:start/48000,end:end/48000,volume:1,muted:false},asset,'Dialogue')];
      sequence.audioTrackCount=2;
      sequence.trackStates={A2:{label:'Master · Dialogue',department:'Dialogue'}};
    }
    sequence.binAssetIds.push(asset.id);
  }
  next.sequence = sequence;
  const combined = [...rendered, ...assets];
  validateStudio(next, combined);
  return { studio: next, assets: combined };
}
