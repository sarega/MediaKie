import * as T from 'three';
import { clamp, round, type CameraKey } from '../../models/cameraLab';
import { rigRotation, type cameraAt } from './camera';

// Negative indices match the object inspector. The set (null) still occludes
// anything behind it, but is never a selectable object.
export { MAIN_PROP, ACTOR, POSTER } from '../../models/stageMotion';
type Subject = { root: T.Object3D; index: number | null };
type View = ReturnType<typeof cameraAt>;

export function pickSubject(camera: T.PerspectiveCamera | T.OrthographicCamera, subjects: Subject[], x: number, y: number) {
  if (!Number.isFinite(x + y) || Math.abs(x) > 1 || Math.abs(y) > 1) return;
  const ray = new T.Raycaster();
  ray.setFromCamera(new T.Vector2(x, y), camera);
  const owners = new Map<T.Object3D, number | null>();
  for (const { root, index } of subjects) {
    root.traverseVisible(node => {
      if ((node as T.Mesh).isMesh) owners.set(node, index);
    });
  }
  for (const hit of ray.intersectObjects([...owners.keys()], false)) {
    // Focus is axial Z, not the length of the ray to an off-axis pixel.
    const depth = -hit.point.clone().applyMatrix4(camera.matrixWorldInverse).z;
    if (depth < camera.near || depth > camera.far) continue;
    const index = owners.get(hit.object);
    if (index == null) return;
    return { index, depth, point: hit.point.toArray() };
  }
}

// Project the individual parts in the current rendered pose, not a world-axis
// bounding box around a whole figure. Clip edges at the near plane before
// perspective division so a close foreground prop never flips across the image.
export function subjectBounds(camera: T.PerspectiveCamera | T.OrthographicCamera, subjects: Subject[], selected: number) {
  if (selected == null) return;
  const corners = Array.from({ length: 8 }, () => new T.Vector3());
  const projected = new T.Vector3(), cut = new T.Vector3(), worldToView = new T.Matrix4();
  const screen = new T.Box2();
  const include = (p: T.Vector3) => {
    projected.copy(p).applyMatrix4(camera.projectionMatrix);
    screen.min.x = Math.min(screen.min.x, projected.x);
    screen.min.y = Math.min(screen.min.y, projected.y);
    screen.max.x = Math.max(screen.max.x, projected.x);
    screen.max.y = Math.max(screen.max.y, projected.y);
  };
  for (const { root, index } of subjects) {
    if (index !== selected) continue;
    root.traverseVisible(object => {
      const mesh = object as T.Mesh;
      if (!mesh.isMesh) return;
      const geo = mesh.geometry;
      if (!geo.boundingBox) geo.computeBoundingBox();
      const box = geo.boundingBox;
      if (!box || box.isEmpty()) return;
      worldToView.multiplyMatrices(camera.matrixWorldInverse, mesh.matrixWorld);
      const near = -camera.near;
      let visible = 0, beyond = 0;
      for (let i = 0; i < 8; i++) {
        const p = corners[i].set(
          (i & 1 ? box.max : box.min).x,
          (i & 2 ? box.max : box.min).y,
          (i & 4 ? box.max : box.min).z,
        ).applyMatrix4(worldToView);
        if (p.z <= near) visible++;
        if (p.z < -camera.far) beyond++;
      }
      if (!visible || beyond === 8) return;
      for (let i = 0; i < 8; i++) {
        const a = corners[i];
        if (a.z > near) continue;
        include(a);
        if (visible < 8) for (const bit of [1, 2, 4]) {
          const b = corners[i ^ bit];
          if (b.z > near) include(cut.lerpVectors(a, b, (near - a.z) / (b.z - a.z)));
        }
      }
    });
  }
  screen.intersect(new T.Box2(new T.Vector2(-1, -1), new T.Vector2(1, 1)));
  if (screen.isEmpty()) return;
  return {
    left: (screen.min.x + 1) / 2, top: (1 - screen.max.y) / 2,
    width: (screen.max.x - screen.min.x) / 2, height: (screen.max.y - screen.min.y) / 2,
  };
}

export function focusAt(depth: number): Pick<CameraKey, 'focus' | 'focusM'> {
  return { focus: 'manual', focusM: round(clamp(depth, 0.2, 30), 3) };
}

// Reframe only the head at the playhead. Changing the shot's subject would
// move the entire orbit and every other key as well.
export function centerOn(view: View, point: number[]) {
  const direction = new T.Vector3(...point).sub(new T.Vector3(...view.at));
  if (direction.lengthSq() <= 1e-18) return { pan:view.pan, tilt:view.tilt, ...focusAt(0) };
  const { radToDeg } = T.MathUtils;
  // The displayed image may be locked onto an entirely different subject.
  // Always turn relative to the original rail, not the solved screen pose.
  const base = rigRotation(view.orbit, view.elevation);
  const local = direction.clone().applyQuaternion(base.invert()).normalize();
  const turn = Math.hypot(local.x,local.z) < 1e-12 ? view.pan : radToDeg(Math.atan2(local.x, -local.z));
  const nearest = turn + 360 * Math.round((view.pan - turn) / 360);
  return {
    pan: Math.abs(nearest) <= 360 ? nearest : turn,
    tilt: radToDeg(Math.asin(clamp(local.y, -1, 1))),
    aimDistance: clamp(direction.length(), .05, 100),
    ...focusAt(direction.length()),
  };
}
