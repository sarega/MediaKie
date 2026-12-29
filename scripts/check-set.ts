import assert from 'node:assert/strict';
import {emptyStudio} from '../src/models/assets';
import {kit,placeItem,saveItem,swapItem,validateSavedPresets} from '../src/models/setPresets';
import {makeCameraScene,validateCameraScene,removePrimitive,arrangeShots} from '../src/models/cameraLab';
import {cameraAt,bake,readSceneFile} from '../src/components/workshop/camera';
import {blocks} from '../src/components/workshop/blocks.js';
import {partList} from '../src/components/workshop/setPieces.js';
const scene=makeCameraScene(emptyStudio().sequence);
const originals=structuredClone(kit);
for(const preset of kit){
  const p=placeItem(preset,preset.name,scene.extras.length);
  p.dx=.42;p.dz=-.15;
  scene.extras.push(p);
  assert.ok(partList(p).length);
  assert.ok(partList(p).every(o=>[o.w,o.h,o.d].every(n=>n>0&&Number.isFinite(n))));
  const twin=placeItem(preset,preset.name,0);
  assert.notEqual(twin.id,p.id);
  twin.color=0xff0000;twin.tags.push('new');twin.h*=.8;
  assert.notEqual(twin.h,p.h);assert.notEqual(twin.color,p.color);assert.ok(!p.tags.includes('new'));
  const item=saveItem(p,p.name);
  for(const key of ['itemId','versionId','x','dx','dy','dz'])assert.ok(!(key in item));
  validateSavedPresets({version:1,activeId:scene.id,scenes:[scene],presets:[item]});
}
assert.deepEqual(kit,originals);
validateCameraScene(scene);
const data=blocks(scene);
for(const [i,p] of scene.extras.entries()){
  const parts=data.filter(o=>o.extra===i);
  assert.equal(parts.length,partList(p).length);
  assert.ok(parts.every(o=>o.travel[0]===p.dx&&o.travel[2]===p.dz&&o.p.every(Number.isFinite)));
}
const actor=scene.extras[1],k=scene.shots[0];
Object.assign(k,{subject:'moving',targetId:actor.id,targetIndex:1});
const old=[0,.2,.5,1].map(t=>cameraAt(scene,k,t));
const moved=removePrimitive(scene,0);
assert.equal(moved.shots[0].targetIndex,0);
assert.equal(moved.shots[0].targetId,actor.id);
moved.extras[0]=swapItem(actor,'glb','/library/reference-'+'b'.repeat(64)+'.glb');
validateCameraScene(moved);
for(const [idx,t] of [0,.2,.5,1].entries()) {
  const fresh=cameraAt(moved,moved.shots[0],t);
  assert.deepEqual(fresh.at,old[idx].at);assert.deepEqual(fresh.target,old[idx].target);
}
assert.equal(arrangeShots(moved,0,'add').scene.shots[1].targetId,actor.id);
assert.throws(()=>validateCameraScene({...moved,extras:[...moved.extras,moved.extras[0]]}));
assert.throws(()=>validateCameraScene({...moved,extras:[{...moved.extras[0],modelUrl:'https://example.invalid'}]}));
assert.throws(()=>validateCameraScene({...moved,shots:[{...moved.shots[0],targetId:'missing'}]}));
const portable=bake(scene);
assert.deepEqual(readSceneFile(JSON.parse(JSON.stringify(portable))).extras,scene.extras);
assert.equal(bake(moved).scene.extras[0]['modelUrl'],undefined);
console.log('Set library passed · independent identities, all kit meshes, presets, GLB swap, tracking, camera bake and validation.');
