import { createLocalId } from '../lib/localId';
import type { ProductionStudio } from './assets';
import { makeCameraScene, MAX_CAMERA_SHOTS, MAX_WORKSHOP_SCENES, retimeCameraShot, validateCameraScene, type CameraScene } from './cameraLab';
import { putBoard, type SceneBoard, type StoryPatch } from './storyBoard';
import { secondsToFrame } from './timebase';

const clean=(value:string,limit:number)=>value.replace(/[\r\n\0]/g,' ').slice(0,limit);
export function sceneForBoard(studio:ProductionStudio,b:SceneBoard) {
  const bindings=new Map(b.cameras.map(c=>[c.shotId,c]));
  const placements=b.cuts[b.active].map(p=>bindings.get(p.shotId));
  const scene=studio.workshop?.scenes.find(s=>s.id===placements[0]?.sceneId);
  if(!scene||!placements.every(c=>c?.sceneId===scene.id&&scene.shots.some(k=>k.id===c.cameraId))) return;
  return scene;
}
export function matchesBoard(scene:CameraScene,b:SceneBoard) {
  const cut=b.cuts[b.active];
  return b.fps===scene.fps&&cut.length===scene.shots.length&&cut.every((p,i)=>
    p.frames===scene.shots[i].frameCount&&b.cameras.some(c=>c.shotId===p.shotId&&c.sceneId===scene.id&&c.cameraId===scene.shots[i].id));
}
export function bindCamera(studio:ProductionStudio, b:SceneBoard, shotId:string, sceneId?:string, cameraId?:string) {
  const cameras=b.cameras.filter(c=>c.shotId!==shotId);
  if (sceneId&&cameraId) {
    if(studio.storyboard?.scenes.some(o=>o.cameras.some(c=>c.sceneId===sceneId&&c.cameraId===cameraId&&c.shotId!==shotId)))
      throw Error('This camera is already linked to another shot.');
    if(!studio.workshop?.scenes.some(s=>s.id===sceneId&&s.shots.some(k=>k.id===cameraId))) throw Error('Choose a camera shot.');
    cameras.push({shotId,sceneId,cameraId});
  }
  return {...b,cameras};
}
// Keep an existing camera scene available when the director tries a different
// cut. Only inherit keys from stable bindings, never from titles or indices.
export function blockBoard(studio:ProductionStudio,b:SceneBoard):StoryPatch {
  const scene=studio.scenes.find(s=>s.id===b.sceneId);
  const cut=b.cuts[b.active], w=studio.workshop;
  if(!scene||!cut.length||cut.length>MAX_CAMERA_SHOTS||cut.some(p=>p.frames>secondsToFrame(60,b.fps)))
    throw Error('Choose 1–500 shots with up to 60 seconds each.');
  if((w?.scenes.length??0)>=MAX_WORKSHOP_SCENES) throw Error('This project has reached the Workshop scene limit.');
  const origin=sceneForBoard(studio,b);
  const fallback=makeCameraScene({...studio.sequence,fps:b.fps,dropFrame:false});
  const next:CameraScene={...(origin??fallback),id:createLocalId(),fps:b.fps,
    title:clean(scene.title,94)+' · '+b.active,idea:clean(scene.notes,500),shots:cut.map(p=>{
      const link=b.cameras.find(c=>c.shotId===p.shotId);
      const shot=studio.shots.find(v=>v.id===p.shotId);
      const camera=origin?.shots.find(k=>k.id===link?.cameraId);
      if(camera&&(camera.keys?.length??0)>p.frames-2) throw Error('The cut is too short to preserve the camera keys.');
      return {...retimeCameraShot(camera??fallback.shots[0],p.frames),
        id:createLocalId(),name:clean(shot.title,80),action:clean(shot.action,300)};
    })};
  validateCameraScene(next);
  const cameras=cut.map((p,i)=>({sceneId:next.id,cameraId:next.shots[i].id,shotId:p.shotId}));
  return {workshop:{...w,version:1,activeId:next.id,scenes:[...(w?.scenes??[]),next]},
    storyboard:putBoard(studio,{...b,cameras:[...b.cameras.filter(c=>!cut.some(p=>p.shotId===c.shotId)),...cameras]})};
}
