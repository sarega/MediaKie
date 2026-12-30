import assert from 'node:assert/strict';
import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import {
  makeCameraScene, putCameraKey, startAt, validateCameraScene, type CameraShot,
} from '../src/models/cameraLab';
import { channelLocked } from '../src/models/cameraMotion';
import { cameraAt, setCamera } from '../src/components/workshop/camera';
import { aimIndex, aimPoint, cameraPosition, heightShot, lockFor, releaseAim } from '../src/components/workshop/cameraAim';
import { ACTOR, MAIN_PROP, POSTER } from '../src/components/workshop/cameraPicking';
import { dragCamera, toolLocked } from '../src/components/workshop/viewportMotion';

const scene = makeCameraScene({ fps:24, ratio:'16:9', resolution:'1080p' }, 'story');
const shot = scene.shots[1], frame = 23, absolute = startAt(scene, 1) + frame;
const item = scene.extras[3];
Object.assign(item, { id:'hero', dx:2.7, dy:1.9, dz:-1.2 });
Object.assign(shot.start, { roll:27, truck:.42, pedestal:1.3 });
const u = absolute / (startAt(scene) - 1);
const point = [item.x + u * item.dx, item.y + item.h / 2 + u * item.dy, item.z + u * item.dz];
const camera = new PerspectiveCamera();
const near = (a:number, b:number, tolerance=2e-5) =>
  assert.ok(Math.abs(a-b) <= tolerance, a + ' should be within ' + tolerance + ' of ' + b);
const distance = (a:number[], b:number[]) => new Vector3(...a).distanceTo(new Vector3(...b));

// Edit at a local playhead in shot 2 while both the pivot and the subject move in scene time.
function view(k:CameraShot) {
  const s = { ...scene, shots:scene.shots.map(previous => previous.id === k.id ? k : previous) };
  validateCameraScene(s);
  return cameraAt(s, k, frame / (k.frameCount - 1));
}
function checkPin(k:CameraShot, target=point) {
  const v = view(k);
  if (k.aimLock) assert.deepEqual(v.lockPoint, target);
  setCamera(camera, v);
  const p = new Vector3(...target).project(camera);
  const tolerance = k.aimLock ? 1e-10 : 1e-4;
  near(p.x, { left:-1/3, center:0, right:1/3 }[k.aimLock?.anchor ?? 'center'], tolerance);
  near(p.y, 0, tolerance);
  assert.ok(p.z > -1 && p.z < 1);
  if (k.aimLock && v.key.focus === 'target')
    near(v.focus, -new Vector3(...target).applyMatrix4(camera.matrixWorldInverse).z, 1e-10);
  return v;
}
function checkRelease(k:CameraShot) {
  const before = view(k);
  const free = releaseAim(scene, k, frame);
  assert.equal(free.aimLock, undefined);
  assert.equal(releaseAim(scene, free, frame), free);
  assert.deepEqual([free.start,free.end], [k.start,k.end]);
  const after = view(free);
  assert.equal(after.key.focus, 'manual');
  near(after.focus, before.focus, .00051);
  near(distance(before.at,after.at), 0, 1e-10);
  near(after.focal, before.focal, 1e-10);
  near(Math.abs(new Quaternion().fromArray(before.rot).dot(new Quaternion().fromArray(after.rot))), 1, 1e-12);
}

for (const i of [ACTOR, MAIN_PROP, POSTER, 0, 3]) assert.equal(aimIndex(scene,lockFor(scene,i,'right')), i);
assert.equal(lockFor({ ...scene, set:'empty' },POSTER,'left'), undefined);
assert.equal(aimPoint(scene,absolute,scene.extras.length), undefined);
assert.equal(aimIndex(scene,shot), 0);
assert.deepEqual(aimPoint(scene,absolute,3), point);
assert.equal(lockFor(scene,3,'left').targetId, item.id);
const initial = view(shot);
for (const anchor of ['left','center','right'] as const) {
  const locked = { ...shot, aimLock:lockFor(scene,3,anchor) };
  const v = checkPin(locked);
  assert.deepEqual(v.at, initial.at);
  assert.deepEqual(v.target, initial.target);
  assert.notDeepEqual(v.target, point);
  assert.ok(channelLocked(locked,frame,'pan') && channelLocked(locked,frame,'tilt'));
  assert.ok(!toolLocked(locked,frame,'head'));
  checkRelease(locked);

  const range = distance(v.at,point);
  const offset = (at: number[]) => new Vector3(...at).sub(new Vector3(...point));
  const from = offset(v.at);
  for (const mode of ['head','orbit','slide','dolly'] as const) {
    const moved = putCameraKey(locked,frame,{ ...v.key, ...dragCamera(mode,v,.16,-.11) });
    const after = checkPin(moved);
    assert.deepEqual(after.target, v.target);
    assert.ok(distance(after.at,v.at) > .1, mode + ' should move the camera');
    const to = offset(after.at);
    if (mode === 'slide') {
      const width = range * v.gate / v.focal;
      const delta = to.sub(from);
      near(delta.y,.11 * width / v.aspect);
      near(Math.hypot(delta.x,delta.z),.16 * width);
      near(delta.x * from.x + delta.z * from.z,0);
    } else if (mode === 'dolly') {
      near(to.distanceTo(from.clone().multiplyScalar(Math.exp(-.11))),0);
    } else {
      near(to.length(),range);
      const turn = Math.atan2(to.x,to.z) - Math.atan2(from.x,from.z);
      near(turn,.16 * (mode === 'orbit' ? 180 : v.hfov) * Math.PI / 180);
    }
    checkRelease(moved);
  }
  const manual = putCameraKey(locked,frame,{ ...v.key, ...dragCamera('focus',v,0,.2) });
  const pulled = checkPin(manual);
  assert.equal(pulled.key.focus,'manual');
  near(pulled.focus,v.focus * Math.exp(-.4),.00051);
  checkRelease(manual);
  const retargeted = { ...manual, aimLock:lockFor(scene,ACTOR,anchor) };
  const turned = checkPin(retargeted,aimPoint(scene,absolute,ACTOR));
  near(turned.focus,pulled.focus);
  assert.deepEqual(turned.at,v.at);
  const follow = putCameraKey(manual,frame,{ ...pulled.key, focus:'target' });
  near(checkPin(follow).focus,v.focus);

  const midPull: CameraShot = { ...locked, start:{ ...locked.start, focus:'manual', focusM:1.8 } };
  const blended = checkPin(midPull);
  assert.equal(blended.key.focus,'manual');
  near(blended.focus,1.8 + (v.focus - 1.8) * frame / (shot.frameCount-1));
  checkRelease(midPull);
}

// Include close, overhead and long placements that require a pedestal or truck offset.
for (const offset of [[.03,0,-.12], [0,5,.09], [.01,8,0], [0,8,0], [-8,-.2,-6], [17,14,4], [22,4,-6], [22,29,0]]) {
  const position = initial.target.map((n,i) => n + offset[i]);
  const placed = putCameraKey(shot,frame,{ ...initial.key, ...cameraPosition(initial,position) });
  // A 40 cm minimum boom at 89° leaves 7 mm of horizontal offset at the pole.
  const vertical = offset[0] === 0 && offset[2] === 0;
  near(distance(view(placed).at,position),0,vertical ? .0071 : 2e-5);
}

// Fully extended, even at the pole, the pedestal adds to the boom's rise.
const top = cameraPosition(initial, initial.target.map((n,i) => n + (i === 1 ? 40 : 0)));
assert.equal(top.d,20);
assert.ok(view(putCameraKey(shot,frame,{ ...initial.key, ...top })).at[1] - initial.target[1] > 39.99);

// A constrained Dolly can still be raised or lowered at the current key.
const rail = scene.shots[2];
const actor = aimPoint(scene,startAt(scene,2)+frame,ACTOR);
const railLock = { ...rail, aimLock:lockFor(scene,ACTOR,'right') };
assert.ok(!toolLocked(railLock,frame,'head') && !toolLocked(railLock,frame,'dolly'));
assert.ok(toolLocked(railLock,frame,'orbit'));
assert.deepEqual(Object.keys(dragCamera('dolly',view(railLock),0,-.2,false)), ['d']);
const tracking = { ...shot, aimLock:lockFor(scene,3,'left') };
for (const [k,subject] of [[rail,actor],[railLock,actor],[shot,point],[tracking,point]] as const) {
  const before = view(k);
  const high = Math.max(4.5,subject[1]+3);
  for (const [level,y] of [['ground',.1],['eye',1.6],['high',high],['overhead',subject[1]+5],[2.37,2.37]] as const) {
    const placed = heightShot(scene,k,frame,subject,level);
    assert.equal(placed.mode,'manual');
    assert.deepEqual(placed.aimLock,k.aimLock);
    const after = checkPin(placed,subject);
    near(after.at[1],y);
    if (level === 'overhead') near(Math.hypot(after.at[0]-subject[0],after.at[2]-subject[2]),.09);
    else near(Math.hypot(after.at[0]-before.at[0],after.at[2]-before.at[2]),0);
    if (k.aimLock) checkRelease(placed);
  }
}
console.log('Camera aiming passed · independent targets, pinning during drags, world placement, height presets, focus and release.');
