import assert from 'node:assert/strict';
import { Quaternion, Vector3 } from 'three';
import {
  cameraPoints,
  focusPoint,
  makeCameraScene,
  startAt,
  timelineAt,
  validateCameraScene,
  type CameraScene,
} from '../src/models/cameraLab';
import {
  ACTOR,
  MAIN_PROP,
  POSTER,
  alignPositionKeys,
  centreAt,
  positionAt,
  positionFrames,
  putPosition,
  removePosition,
  retimePosition,
  type XYZ,
} from '../src/models/stageMotion';
import { bake, cameraAt, readSceneFile } from '../src/components/workshop/camera';
import {
  axisPoint,
  dragPoint,
  freeRig,
  keyFrames,
  moveInPlan,
  planeSlide,
  planPoint,
  project,
  translateRig,
} from '../src/components/workshop/planMotion';

const format = { fps: 24, ratio: '16:9', resolution: '1080p' } as const;
const scene = makeCameraScene(format);
const near = (a: number, b: number, eps = 1e-7) => assert.ok(Math.abs(a - b) < eps, a + ' differs from ' + b);
const same = (a: number[], b: number[], eps = 1e-7) => {
  assert.equal(a.length, b.length);
  a.forEach((n, i) => near(n, b[i], eps));
};
const view = (s: CameraScene, frame: number) => {
  const { k, t } = timelineAt(s, frame);
  return cameraAt(s, k, t);
};
const point: XYZ = [4, 5, -3];
assert.deepEqual(project(point, 'top'), [4, -3]);
assert.deepEqual(project(point, 'front'), [4, -5]);
assert.deepEqual(project(point, 'side'), [-3, -5]);
assert.deepEqual(dragPoint(point, 'top', 2, 3, []), [6, 5, 0]);
assert.deepEqual(dragPoint(point, 'front', 2, 3, []), [6, 2, -3]);
assert.deepEqual(dragPoint(point, 'side', 2, 3, []), [4, 2, -1]);
assert.deepEqual(dragPoint(point, 'top', 2, 3, [true]), [4, 5, 0]);
assert.deepEqual(dragPoint(point, 'side', 2, 3, [false, true]), [4, 5, -1]);
assert.deepEqual(dragPoint(point, 'front', 2, 3, [], true), [4, 2, -3]);
assert.deepEqual(dragPoint(point, 'side', 2, 3, [false, true, true]), point);

// The first edit at the end also preserves the unkeyed start position.
for (const index of [ACTOR, MAIN_PROP, POSTER]) {
  const source = makeCameraScene(format, 'camera');
  const end = startAt(source) - 1;
  const initial = centreAt(source, index, 0);
  const last: XYZ = [2, 1.65, 4];
  const onlyEnd = putPosition(source, index, end, last);
  assert.deepEqual(positionFrames(onlyEnd, index), [0, end]);
  same(planPoint(onlyEnd, index, 0), initial);
  same(planPoint(onlyEnd, index, end), last);
  same(view(onlyEnd, end).at, view(source, end).at);
  const first: XYZ = [-3, 1.1, -2];
  const both = putPosition(onlyEnd, index, 0, first);
  const mid = first.map((v, i) => v + ((last[i] - v) * 71) / end);
  same(planPoint(both, index, 71), mid);
  same(
    planPoint(both, index, 72),
    first.map((v, i) => v + ((last[i] - v) * 72) / end),
  );
  const inserted = moveInPlan(both, index, 71, [1, 2, 3]);
  assert.deepEqual(keyFrames(inserted, index, 72), [0, 71, end]);
  const shifted = retimePosition(inserted, index, 71, 89);
  same(planPoint(shifted, index, 89), [1, 2, 3]);
  assert.equal(retimePosition(shifted, index, 89, end), shifted);
  same(planPoint(removePosition(shifted, index, 89), index, 71), mid);
  assert.deepEqual(positionFrames(source, index), []);
  validateCameraScene(shifted);
  const file = bake(shifted);
  assert.equal(file.version, 4);
  same(planPoint(readSceneFile(JSON.parse(JSON.stringify(file))), index, 89), [1, 2, 3]);
}

const crowded = [0, 35, 36, 71].reduce((s, f, i) => putPosition(s, ACTOR, f, [i, 1.5, 2]), scene);
const compressed = alignPositionKeys({ ...crowded, shots: [{ ...crowded.shots[0], frameCount: 4 }] });
assert.deepEqual(positionFrames(compressed, ACTOR), [0, 1, 2, 3]);
for (let i = 0; i < 4; i++) same(planPoint(compressed, ACTOR, i), [i, 1.5, 2]);
const veryShort = alignPositionKeys({ ...crowded, shots: [{ ...crowded.shots[0], frameCount: 2 }] });
assert.equal(veryShort.actorMotion.length, 4);
assert.deepEqual(alignPositionKeys({ ...veryShort, shots: scene.shots }).actorMotion, crowded.actorMotion);
const raised = putPosition(scene, ACTOR, 0, [1, 2, 3]);
same(positionAt(raised, ACTOR, 0), [1, 1.135, 3]);
same(focusPoint(raised, 'actor', 0), [1.068, 2.701, 3.054]);
near(positionAt(putPosition(raised, ACTOR, 10, [0, -2, 1]), ACTOR, 10 / 71)[1], 0);
assert.equal(putPosition(scene, ACTOR, 80, point), scene);
assert.equal(putPosition(scene, ACTOR, 0, [NaN, 0, 1]), scene);
assert.deepEqual(removePosition(raised, ACTOR, 0), scene);

// Existing linear travels and groups remain editable across cuts.
const story = makeCameraScene(format, 'story');
const total = startAt(story) - 1,
  cut = startAt(story, 1),
  f = cut + 22;
const start = planPoint(story, 0, f);
const moved = moveInPlan(story, 0, f, [start[0] + 1, start[1] + 0.4, start[2] - 1]);
for (let j = 0; j < story.extras.length; j++) {
  assert.deepEqual(keyFrames(moved, j, f), [0, f, total]);
  same(planPoint(moved, j, 0), planPoint(story, j, 0));
  same(planPoint(moved, j, total), planPoint(story, j, total));
  const delta = planPoint(moved, j, f).map((v, i) => v - planPoint(story, j, f)[i]);
  same(delta, [1, 0.4, -1]);
}
const retimed = retimePosition(moved, 1, f, f + 7);
same(planPoint(retimed, 0, f + 7), planPoint(moved, 0, f));
validateCameraScene(retimed);
same(planPoint(readSceneFile(bake(retimed)), 0, f + 7), planPoint(moved, 0, f));

for (const kind of ['camera', 'story'] as const) {
  const source = makeCameraScene(format, kind);
  const k = source.shots[1],
    first = startAt(source, 1),
    local = 27,
    frame = first + local;
  Object.assign(k.start, { pan: 13, tilt: -3, roll: 33, truck: 1.2, pedestal: 2 });
  Object.assign(k.end, { pan: -10, tilt: 4, roll: -10 });
  const before = view(source, frame);
  const dest = dragPoint(planPoint(source, 'camera', frame), 'side', 0.77, -0.4, []);
  const changed = moveInPlan(source, 'camera', frame, dest);
  validateCameraScene(changed);
  same(planPoint(changed, 'camera', frame), dest);
  same(view(changed, frame).rot, before.rot);
  same(view(changed, first).at, view(source, first).at);
  same(view(changed, first + k.frameCount - 1).at, view(source, first + k.frameCount - 1).at);
  assert.deepEqual(keyFrames(changed, 'camera', frame), [first, frame, first + k.frameCount - 1]);
  assert.deepEqual(
    cameraPoints(source.shots[1]).map((p) => p.frame),
    [0, k.frameCount - 1],
  );
  assert.deepEqual(changed.shots[0], source.shots[0]);
  const aim = dragPoint(axisPoint(view(changed, frame)), 'front', 0.8, -0.3, []);
  const eye = moveInPlan(changed, 'aim', frame, aim);
  same(planPoint(eye, 'aim', frame), aim);
  same(view(eye, frame).at, dest);
  const saved = readSceneFile(bake(eye));
  same(view(saved, frame).at, dest);
  same(axisPoint(view(saved, frame)), aim);
  near(view(saved, frame).focal, before.focal);
  assert.equal(moveInPlan(source, 'aim', frame, before.at as XYZ), source);

  k.aimLock = { subject: 'actor', anchor: 'right' };
  const locked = view(source, frame);
  const free = freeRig(source, k, local);
  const detached = cameraAt(source, free, local / (k.frameCount - 1));
  assert.equal(free.aimLock, undefined);
  near(Math.abs(new Quaternion().fromArray(locked.rot).dot(new Quaternion().fromArray(detached.rot))), 1);
  same(detached.at, locked.at);
  same(axisPoint(detached), axisPoint(locked));
  near(detached.focus, locked.focus);
  const stepped = moveInPlan(source, 'camera', frame, dest);
  assert.deepEqual(stepped.shots[1].aimLock, k.aimLock);
  const reAimed = moveInPlan(source, 'aim', frame, aim);
  assert.equal(reAimed.shots[1].aimLock, undefined);
  same(planPoint(reAimed, 'aim', frame), aim);
  same(view(reAimed, frame).at, locked.at);
  const screen = planeSlide(detached, 0.1, -0.13);
  const shifted = cameraAt(
    source,
    { ...free, keys: free.keys.map((p) => (p.frame === local ? { ...p, key: { ...p.key, ...screen } } : p)) },
    local / (k.frameCount - 1),
  );
  same(shifted.rot, detached.rot);
  const displacement = new Vector3(...shifted.at).sub(new Vector3(...detached.at));
  const cameraDelta = displacement.applyQuaternion(new Quaternion().fromArray(detached.rot).invert());
  near(cameraDelta.z, 0);
  near(cameraDelta.x / cameraDelta.y, (0.1 * detached.aspect) / 0.13);
}
const extreme = view(scene, 0);
const rails = translateRig(extreme, [0, 0, 300]);
const out = view({ ...scene, shots: [{ ...scene.shots[0], start: { ...extreme.key, ...rails } }] }, 0);
near(out.at[0], extreme.at[0]);
near(out.at[1], extreme.at[1]);
const manual = structuredClone(scene);
manual.shots[0].start.focus = 'manual';
manual.shots[0].start.focusM = 2.16;
near(view(moveInPlan(manual, 'aim', 0, point), 0).focus, 2.16);
for (const track of [
  null,
  [{ u: 1.1, offset: point }],
  [{ u: 0, offset: [1, 2] }],
  [{ u: 0, offset: [1, 2, Infinity] }],
  [
    { u: 0.5, offset: point },
    { u: 0.5, offset: point },
  ],
  [{ u: 0.1, offset: point, url: 'private' }],
]) {
  assert.throws(() => readSceneFile({ ...bake(scene), version: 4, scene: { ...scene, actorMotion: track } }));
}
assert.equal(bake(scene).version, 3);
console.log(
  'Plan geometry passed · projection, keyed positions, cuts, rig limits, aim, roll, moving locks and scene files.',
);
