import {checkGuideProduction} from './check-guide-production';
import assert from 'node:assert/strict';
import {emptyStudio,studioAssetIds,type ProductionAsset,type ProductionStudio} from '../src/models/assets';
import {retimeCameraShot,shotSeconds,type CameraScene} from '../src/models/cameraLab';
import {appendAnimatic,type ShotMedia} from '../src/models/workshopAnimatic';
import {guideLocations,inspectUpdate,recallGuide,updateGuide} from '../src/models/guideUpdates';
import {activeGuide} from '../src/models/guideData';
import {splitSequence} from '../src/models/sequence';
import {validateStudio} from '../src/models/production';
import {activeComp,swipe} from '../src/models/takeStack';
import {switchSequence} from '../src/models/namedSequences';
import rehearsal from '../docs/virtual-production/v3/mali-cinema.previs.json';

function mediaFor(s: CameraScene, prefix = ''): ShotMedia[] {
  return s.shots.map(k=>{
    const asset = (label:string,video=false):ProductionAsset=>{
      const id=prefix+label+'-'+k.id;
      return {id,name:id,source:'imported',url:'/library/'+id+(video?'.mp4':'.jpg'),kind:video?'video':'image',
        role:video?'video':'storyboard',createdAt:'2026-01-01T00:00:00Z',tags:[],
        metadata:video?{duration:shotSeconds(s,k),fps:s.fps}:{}};
    };
    return {shotId:k.id,clip:asset('v',true),start:asset('start'),end:asset('end')};
  });
}
for (const fps of [24,29.97] as const) {
  const scene:CameraScene={...structuredClone(rehearsal.scene) as CameraScene,fps};
  const k=scene.shots[2];
  const initial=emptyStudio();
  const {studio:s,assets}=appendAnimatic(initial,[],scene,'guide',mediaFor(scene),'cut');
  checkGuideProduction(s,assets);
  const q=s.sequence;
  const c=q.clips[2];
  const slots=(v:ProductionStudio)=>guideLocations(v,scene,k);
  const {target:t}=slots(s)[0];
  assert.equal(t.frames,72);
  assert.equal(t.from,168);
  assert.equal(t.clipId,c.id);
  assert.equal(t.picture,true);
  assert.equal(slots(s).length,1);
  assert.equal(guideLocations(s,{...scene,id:'other'},k).length,0);
  validateStudio(s,assets);
  const before=structuredClone(s);
  const different=structuredClone(scene);
  different.shots[2].start.mm=85;
  const n=updateGuide(s,assets,different,'wire',mediaFor(different,'take')[2],t);
  validateStudio(n.studio,n.assets);
  const nq=n.studio.sequence;
  assert.deepEqual(s,before);
  assert.deepEqual(nq.clips.slice(0,2),q.clips.slice(0,2));
  assert.equal(nq.clips[2].assetId,'takev-mali-C');
  assert.equal(nq.animatic.renders[0].scene.shots[2].start.mm,50);
  assert.equal(nq.animatic.renders[1].scene.shots[2].start.mm,85);
  assert.ok(studioAssetIds(n.studio).includes(c.assetId));
  for(const [i,track] of nq.shooting.tracks.entries()){
    assert.deepEqual(track.regions.slice(0,2),q.shooting.tracks[i].regions.slice(0,2));
    assert.equal(track.regions.length,3);
    assert.equal(track.regions[2].id,q.shooting.tracks[i].regions[2].id);
  }
  assert.throws(()=>inspectUpdate(n.studio,scene,k,t),/changed/);
  const old=recallGuide(n.studio,slots(n.studio)[0].target,t.previous);
  assert.equal(old.sequence.clips[2].assetId,c.assetId);
  assert.deepEqual(old.sequence.animatic.renders,nq.animatic.renders);
  validateStudio(JSON.parse(JSON.stringify(old)),n.assets);
  for(const lock of ['track','clip','references','retime']) {
    const v=structuredClone(s),z=v.sequence;
    if(lock==='track')z.trackStates={V1:{locked:true}};
    if(lock==='clip')z.clips[2].locked=true;
    if(lock==='references')z.shooting.tracks[4].locked=true;
    if(lock==='retime')z.clips[2].speed=2;
    assert.throws(()=>inspectUpdate(v,scene,k,slots(v)[0].target),/locked|retimed/);
  }
  const manual=structuredClone(s);
  const cl=manual.sequence.clips[2];
  const imp={id:'imported',assetId:q.clips[0].assetId};
  cl.takeStack=swipe({...cl.takeStack,imports:[...cl.takeStack.imports,imp]},imp.id,imp.assetId,96,12,32,0);
  assert.throws(()=>inspectUpdate(manual,scene,k,t),/references/);
  const refs=updateGuide(manual,assets,scene,'wire',mediaFor(scene,'refs')[2],{...t,picture:false});
  assert.deepEqual(refs.studio.sequence.clips,manual.sequence.clips);
  validateStudio(refs.studio,refs.assets);
  assert.throws(()=>inspectUpdate(s,scene,retimeCameraShot(k,60),t),/enough/);
  const longer=structuredClone(scene);
  longer.shots[2]=retimeCameraShot(k,96);
  assert.throws(()=>inspectUpdate(s,longer,longer.shots[2],t),/trim/);
  const trimmed=updateGuide(s,assets,longer,'guide',mediaFor(longer,'long')[2],{...t,trim:true,sourceIn:9});
  const tq=trimmed.studio.sequence;
  assert.equal(activeGuide(tq,c.id).guide.head,9);
  assert.equal(activeComp(tq.clips[2].takeStack).segments[0].sourceInFrame,9);
  assert.equal(tq.clips[2].end,c.end);
  validateStudio(trimmed.studio,trimmed.assets);
  const split={...s,sequence:{...q,clips:splitSequence(q.clips,204/fps,fps)}};
  const narrow=slots(split);
  assert.equal(narrow.length,2);
  assert.ok(narrow.every(dest=>dest.needsChoice&&dest.isolated));
  assert.throws(()=>inspectUpdate(split,scene,k,t),/changed/);
  const selected={...narrow[1].target,trim:true};
  assert.equal(selected.sourceIn,36);
  const part=updateGuide(split,assets,scene,'wire',mediaFor(scene,'part')[2],selected);
  const pq=part.studio.sequence;
  assert.deepEqual(pq.clips.slice(0,3),split.sequence.clips.slice(0,3));
  assert.deepEqual(pq.shooting.tracks.slice(0,6),q.shooting.tracks);
  assert.equal(pq.shooting.tracks.length,12);
  assert.equal(pq.shooting.tracks[6].regions[0].inFrame,204);
  assert.equal(activeGuide(pq,selected.clipId).guide.length,36);
  validateStudio(part.studio,part.assets);
  const second=updateGuide(part.studio,part.assets,scene,'wire',mediaFor(scene,'part2')[2],{...slots(part.studio)[1].target,trim:true});
  assert.equal(second.studio.sequence.shooting.tracks.length,12);
  validateStudio(second.studio,second.assets);
  const duplicate=appendAnimatic(s,assets,scene,'look',mediaFor(scene,'alt'),'alt');
  assert.equal(slots(duplicate.studio).length,2);
  const focused=updateGuide(duplicate.studio,duplicate.assets,scene,'wire',mediaFor(scene,'third')[2],t);
  assert.deepEqual(switchSequence(focused.studio,'alt').sequence,duplicate.studio.sequence);
  const legacy=structuredClone(s);
  delete legacy.sequence.animatic;
  assert.equal(slots(legacy).length,1);
  const upgraded=updateGuide(legacy,assets,scene,'guide',mediaFor(scene,'legacy')[2],slots(legacy)[0].target);
  validateStudio(upgraded.studio,upgraded.assets);
  const invalid=structuredClone(n.studio);
  invalid.sequence.animatic.renders[0].guides[2].head=2;
  assert.throws(()=>validateStudio(invalid,n.assets));
}
console.log('Guide updates passed · preserved cut, locked tracks, saved takes, isolated split, stale revision, trim, recall, legacy and 24/29.97 fps.');
