import assert from 'node:assert/strict';
import { Quaternion, Vector3 } from 'three';
import { cameraAt, bake, readSceneFile } from '../src/components/workshop/camera';
import {
  alignCamera,
  axesFor,
  axisMove,
  cameraFrame,
  candidateFrame,
  directionInView,
  frameScene,
  frameTarget,
  handleArrows,
  monitorCorner,
  observerCamera,
  opposite,
  orbitBy,
  orbitFromCamera,
  panBy,
  projectView,
  reverseView,
  viewSide,
  worldHandle,
  zoomBy,
  type Observer,
  type Side,
} from '../src/components/workshop/worldView';
import { axisPoint, moveInPlan, planPoint } from '../src/components/workshop/planMotion';
import {
  cameraPoints,
  makeCameraScene,
  startAt,
  timelineAt,
  validateCameraScene,
  type CameraScene,
} from '../src/models/cameraLab';
import { ACTOR, centreAt, type XYZ } from '../src/models/stageMotion';

const near = (a: number, b: number, e = 1e-6) => assert.ok(Math.abs(a - b) < e, a + ' differs from ' + b);
function same(a: number[], b: number[], eps = 1e-6) {
  assert.equal(a.length, b.length);
  a.forEach((n, j) => near(n, b[j], eps));
}
const format = { fps: 24, ratio: '16:9', resolution: '1080p' } as const;
const data = makeCameraScene(format);
// A right-side shot may put the camera under the bottom-left monitor.
// Prefer the usual corner, then keep the active axes and aim accessible.
const corner = (...points: { x: number; y: number }[]) => monitorCorner(points, 250, 140, 688, 240);
assert.deepEqual(corner({ x: 520, y: 210 }), { x: 0, y: 1 });
assert.deepEqual(corner({ x: 245, y: 251 }), { x: 1, y: 1 });
assert.deepEqual(corner({ x: 245, y: 251 }, { x: 245, y: 251 }, { x: 685, y: 272 }), { x: 1, y: 0 });
const normal = frameScene(data, 0, 2.55);
const pose = (s: CameraScene, f: number) => {
  const p = timelineAt(s, f);
  return cameraAt(s, p.k, p.t);
};
const axes = {
  right: [1, 0, 0],
  left: [-1, 0, 0],
  top: [0, 1, 0],
  bottom: [0, -1, 0],
  front: [0, 0, 1],
  back: [0, 0, -1],
};
const blender = [1.1, -2.2, 3.3];
for (const up of ['Y', 'Z'] as const) {
  const values = axesFor(up).map((a) => a.sign * blender[a.index]);
  same(values, up === 'Z' ? [1.1, -3.3, -2.2] : blender);
  const directions = axesFor(up).map((a) => new Vector3().setComponent(a.index, a.sign));
  same(directions[0].cross(directions[1]).toArray(), directions[2].toArray());
  for (const a of axesFor(up)) {
    const q = observerCamera(viewSide(normal, a.side), 1.5).quaternion;
    const projected = directionInView(q.toArray(), a.index, a.sign);
    same(projected.toArray(), [0, 0, 1]);
  }
}
for (const side of Object.keys(axes) as Side[]) {
  const snapped = viewSide(normal, side);
  assert.equal(snapped.ortho, true);
  assert.equal(viewSide(snapped, side, true).side, opposite[side]);
  assert.equal(viewSide(snapped, side, false).side, side);
  assert.deepEqual(reverseView(reverseView(snapped)), snapped);
  const cam = observerCamera(snapped, 1.9);
  same(cam.getWorldDirection(new Vector3()).negate().toArray(), axes[side]);
  same(new Vector3().fromArray(snapped.pivot).project(cam).toArray().slice(0, 2), [0, 0]);
  assert.equal(orbitBy(snapped, 0.1, 0.1).ortho, false);
  const o = projectView(normal);
  assert.equal(orbitBy(o, 0.2, 0.1).ortho, true);
  assert.equal(alignCamera(data, 1, snapped), null);
}
const c = pose(data, 0);
const from = orbitFromCamera(data, 0, 1.6, c);
same(observerCamera(from, 1.6).getWorldDirection(new Vector3()).toArray(), c.forward);
for (const o of [normal, projectView(normal), viewSide(normal, 'front'), viewSide(normal, 'top')]) {
  const before = observerCamera(o, 2);
  const p = worldHandle(before, o.pivot, 800, 400);
  near(p.x, 400);
  near(p.y, 200);
  const pan = panBy(o, 39, -27, 400);
  const after = worldHandle(observerCamera(pan, 2), o.pivot, 800, 400);
  near(after.x - p.x, 39);
  near(after.y - p.y, -27);
  const zoom = zoomBy(o, Math.log(2));
  const closer = worldHandle(observerCamera(zoom, 2), o.pivot, 800, 400);
  near(closer.unit / p.unit, 2);
  const centre = frameTarget(o, data, 7, ACTOR);
  same(centre.pivot, centreAt(data, ACTOR, 7 / 71));
  assert.equal(centre.fitted, false);
}

// Every snapped orientation must frame both the active lens and the action.
// Round-trip long drags using the perspective divide, including the orthographic poles.
let handles = 0,
  crops = 0;
for (const kind of ['empty', 'camera', 'story', 'motion'] as const) {
  let s = makeCameraScene(format, kind);
  s = moveInPlan(s, ACTOR, 21, [-1.6, 1.15, 3.1]);
  const frozen = JSON.stringify(s);
  for (const aspect of [1.32, 1.65, 2.77, 3.8]) {
    const w = aspect * 342,
      h = 342;
    for (const angle of [undefined, ...(Object.keys(axes) as Side[])]) {
      const o = frameScene(s, 21, aspect, angle ? viewSide(normal, angle) : undefined);
      const cam = observerCamera(o, aspect);
      const subjects = ['camera', 'aim', ACTOR] as const;
      const locations = subjects.map((who) => worldHandle(cam, planPoint(s, who, 21), w, h));
      const iw = Math.min(0.26 * w, (0.36 * h * 16) / 9, 260),
        ih = (iw * 9) / 16;
      const rx = w - iw - 24 - Math.min(108, 0.2 * w),
        ry = h - ih - 24;
      for (const who of subjects) {
        const pos = planPoint(s, who, 21),
          handle = worldHandle(cam, pos, w, h);
        assert.ok(
          handle && handle.x > 0 && handle.x < w && handle.y > 0 && handle.y < h,
          'Clipped ' + kind + ' ' + angle + ' ' + who,
        );
        const box = monitorCorner([handle, ...locations], iw, ih, rx, ry);
        const x = 12 + rx * box.x,
          y = 12 + ry * box.y;
        assert.ok(
          handle.x < x || handle.x > x + iw || handle.y < y || handle.y > y + ih,
          'Camera monitor covers ' + kind + ' ' + angle + ' ' + who,
        );
        const arrows = handleArrows(handle, 'Z', w, h);
        assert.ok(arrows.length >= 2);
        for (const a of arrows) {
          assert.ok(
            handle.x + a.x > 12 && handle.x + a.x < w - 12 && handle.y + a.y > 12 && handle.y + a.y < h - 12,
          );
          const intended: XYZ = [...pos];
          intended[a.index] += 0.42;
          const end = worldHandle(cam, intended, w, h);
          same(axisMove(pos, a.index, handle.axes[a.index], end.x - handle.x, end.y - handle.y), intended);
          handles++;
        }
      }
    }
    const o = orbitBy(frameScene(s, 21, aspect), 0.44, -0.31);
    for (const mm of [14, 35, 90, 135]) {
      const k = s.shots[0];
      const withLens = {
        ...s,
        shots: [{ ...k, mode: 'manual' as const, start: { ...k.start, mm } }, ...s.shots.slice(1)],
      };
      const source = pose(withLens, 0);
      const crop = candidateFrame(o, aspect, source);
      assert.ok(crop && crop.width <= 0.86001 && crop.height <= 0.86001);
      const shot = alignCamera(withLens, 0, o);
      assert.ok(shot);
      const v = cameraAt(withLens, shot, 0);
      near(v.focal, mm);
      same(v.at, crop.camera.position.toArray());
      for (const corner of cameraFrame(v, 2)) {
        const projected = corner.project(crop.camera);
        near(Math.abs(projected.x), crop.width);
        near(Math.abs(projected.y), crop.height);
      }
      crops++;
    }
  }
  assert.equal(JSON.stringify(s), frozen);
}

// Align from a banked camera, moving lock and an interior frame. Preserve all
// other keys, the selected lens and the exact view after the file round-trip.
for (const kind of ['camera', 'story'] as const) {
  const s = makeCameraScene(format, kind);
  const k = s.shots[1],
    own = startAt(s, 1),
    local = 23,
    frame = own + local;
  k.aimLock = { subject: 'actor', anchor: 'right' };
  Object.assign(k.start, { roll: 34, pan: 18, tilt: 2, orbit: 38 });
  const orig = JSON.stringify(s);
  const before = pose(s, frame);
  for (const pitch of [0, 1.2, Math.PI / 2, -Math.PI / 2]) {
    const o: Observer = { pivot: [0.5, 1.1, 3.4], distance: 5.5, yaw: -0.78, pitch, ortho: false };
    const cam = observerCamera(o, 1.5);
    const shot = alignCamera(s, frame, o);
    assert.ok(shot);
    assert.equal(shot.aimLock, undefined);
    const result = { ...s, shots: s.shots.map((x) => (x === k ? shot : x)) };
    validateCameraScene(result);
    const v = pose(result, frame);
    same(v.at, cam.position.toArray());
    same(v.forward, cam.getWorldDirection(new Vector3()).toArray());
    near(Math.abs(new Quaternion().fromArray(v.rot).dot(cam.quaternion)), 1);
    same(axisPoint(v), o.pivot);
    near(v.focal, before.focal);
    const checked = readSceneFile(JSON.parse(JSON.stringify(bake(result))));
    same(pose(checked, frame).at, v.at);
    assert.deepEqual(
      cameraPoints(shot).map((p) => p.frame),
      [0, local, k.frameCount - 1],
    );
    for (const f of [own, own + k.frameCount - 1]) {
      same(pose(result, f).at, pose(s, f).at);
      same(pose(result, f).forward, pose(s, f).forward);
    }
  }
  assert.equal(alignCamera(s, frame, { ...normal, distance: 350 }), null);
  assert.equal(JSON.stringify(s), orig);
}
console.log(
  'World geometry passed · ' +
    handles +
    ' handles, ' +
    crops +
    ' gate checks, six views, both bases, pan, zoom, poles, shot isolation and lock release.',
);
