import { Quaternion, Vector3 } from 'three';
import {
  cameraPoints,
  clamp,
  putCameraKey,
  setCameraMode,
  startAt,
  timelineAt,
  type CameraScene,
  type CameraShot,
  type CameraKey,
} from '../../models/cameraLab';
import { centreAt, positionFrames, putPosition, type XYZ } from '../../models/stageMotion';
import { cameraAt, unlockPose } from './camera';
import { centerOn } from './cameraPicking';

export type PlanPlane = 'top' | 'front' | 'side';
export type PlanTarget = 'camera' | 'aim' | number;
export const projections = {
  top: { horizontal: 0, vertical: 2, sign: 1 },
  front: { horizontal: 0, vertical: 1, sign: -1 },
  side: { horizontal: 2, vertical: 1, sign: -1 },
} as const;
type View = ReturnType<typeof cameraAt>;
export function project(point: number[], plane: PlanPlane): [number, number] {
  const { horizontal, vertical, sign } = projections[plane];
  return [point[horizontal], point[vertical] * sign];
}
export function dragPoint(
  start: XYZ,
  plane: PlanPlane,
  dx: number,
  dy: number,
  locks: boolean[],
  straight = false,
): XYZ {
  const { horizontal, vertical, sign } = projections[plane];
  const result: XYZ = [...start];
  if (locks[horizontal]) dx = 0;
  if (locks[vertical]) dy = 0;
  if (straight) {
    if (Math.abs(dx) >= Math.abs(dy)) dy = 0;
    else dx = 0;
  }
  result[horizontal] += dx;
  result[vertical] += sign * dy;
  return result;
}
export function axisPoint(v: View): XYZ {
  // Intersect the optical axis with a plane through the target, even if a
  // locked composition places that target off-centre on a third.
  const depth = v.lockPoint
    ? new Vector3(...v.lockPoint).sub(new Vector3(...v.at)).dot(new Vector3(...v.forward))
    : (v.key.aimDistance ?? v.subjectDepth);
  const range = depth > 0.05 ? depth : v.d;
  return v.at.map((x, i) => x + range * v.forward[i]) as XYZ;
}
export function planPoint(scene: CameraScene, target: PlanTarget, frame: number): XYZ {
  if (typeof target === 'number') return centreAt(scene, target, frame / (startAt(scene) - 1));
  const { k, t } = timelineAt(scene, frame);
  const v = cameraAt(scene, k, t);
  return target === 'camera' ? (v.at as XYZ) : axisPoint(v);
}
export function keyFrames(scene: CameraScene, target: PlanTarget, frame: number) {
  if (typeof target === 'number') return positionFrames(scene, target);
  const { k, first } = timelineAt(scene, frame);
  return cameraPoints(k).map((key) => key.frame + first);
}

// Decompose a translation on the fixed rig axes. Changing orbit or elevation
// here would rotate the lens as the operator tries to slide the camera.
export function translateRig(v: View, delta: number[]): Partial<CameraKey> {
  const yaw = (v.orbit * Math.PI) / 180;
  const x = delta[0],
    y = delta[1],
    z = delta[2];
  const truck = v.key.truck ?? 0,
    pedestal = v.key.pedestal ?? 0,
    depth = v.key.railDepth ?? 0;
  const across = x * Math.cos(yaw) - z * Math.sin(yaw);
  const along = x * Math.sin(yaw) + z * Math.cos(yaw);
  // Stop the horizontal vector as a whole at a rail limit. Clamping truck
  // independently would cause a locked world X or Z to drift on an angled rig.
  const fraction = (from: number, by: number, limit: number) =>
    by > 0 ? (limit - from) / by : by < 0 ? (-limit - from) / by : 1;
  const f = clamp(Math.min(fraction(truck, across, 20), fraction(depth, along, 40)), 0, 1);
  return {
    truck: clamp(truck + across * f, -20, 20),
    pedestal: clamp(pedestal + y, -20, 20),
    railDepth: clamp(depth + along * f, -40, 40),
  };
}
export function planeSlide(v: View, x: number, y: number) {
  const width = (Math.max(0.05, Math.hypot(...axisPoint(v).map((x, j) => x - v.at[j]))) * v.gate) / v.focal;
  const delta = new Vector3(x * width, (-y * width) / v.aspect, 0).applyQuaternion(
    new Quaternion().fromArray(v.rot),
  );
  return translateRig(v, delta.toArray());
}

// Convert the solved composition at every existing key before the user
// directly takes over the camera head. No hidden lock may override the drag.
export function freeRig(scene: CameraScene, shot: CameraShot, local: number): CameraShot {
  const manual = setCameraMode(shot, 'manual');
  if (!shot.aimLock && (shot.subject !== 'moving' || shot.fixedPivot)) return manual;
  const current = cameraAt(scene, shot, local / (shot.frameCount - 1));
  const { aimLock, ...rest } = manual;
  const fixedPivot = shot.subject === 'moving' ? current.target : shot.fixedPivot;
  const pose = (frame: number, key: CameraKey): CameraKey => {
    const t = frame / (shot.frameCount - 1);
    const v = cameraAt(scene, shot, t);
    const rebase =
      fixedPivot &&
      translateRig(
        v,
        v.target.map((n, j) => n - fixedPivot[j]),
      );
    return {
      ...key,
      ...rebase,
      ...(aimLock && unlockPose(scene, shot, t)),
      aimDistance: clamp(Math.hypot(...axisPoint(v).map((x, i) => x - v.at[i])), 0.05, 100),
      ...(key.focus === 'target' && { focus: 'manual', focusM: clamp(v.focus, 0.2, 30) }),
    };
  };
  const free = {
    ...rest,
    ...(fixedPivot && { fixedPivot }),
    start: pose(0, manual.start),
    end: pose(shot.frameCount - 1, manual.end),
    ...(manual.keys && { keys: manual.keys.map(({ frame, key }) => ({ frame, key: pose(frame, key) })) }),
  };
  // Interpolating two solved endpoints cannot reproduce an off-centre
  // moving lock between them. Capture the exact pose at the playhead too.
  return putCameraKey(free, local, pose(local, current.key));
}

export function moveInPlan(
  scene: CameraScene,
  target: PlanTarget,
  frame: number,
  to: XYZ,
  force = false,
): CameraScene {
  if (typeof target === 'number') return putPosition(scene, target, frame, to, force);
  if (!Number.isInteger(frame) || frame < 0 || frame >= startAt(scene) || !to.every(Number.isFinite)) return scene;
  const { i, k, t, frame: local } = timelineAt(scene, frame);
  const v = cameraAt(scene, k, t);
  const initial = target === 'camera' ? v.at : axisPoint(v);
  const delta = to.map((x, j) => x - initial[j]);
  if (!force && Math.hypot(...delta) < 1e-7) return scene;
  let shot = k;
  let key = v.key;
  if (target === 'camera') {
    shot = k.aimLock ? setCameraMode(k, 'manual') : freeRig(scene, k, local);
    const source = shot === k ? v.key : cameraAt(scene, shot, t).key;
    key = { ...source, ...translateRig(v, delta) };
  } else {
    const range = Math.hypot(...to.map((n, j) => n - v.at[j]));
    if (range < 0.05 || range > 100) return scene;
    const { pan, tilt } = centerOn(v, to);
    // Moving the centre of the picture must not override a manual focus pull.
    shot = freeRig(scene, k, local);
    key = { ...cameraAt(scene, shot, t).key, pan, tilt, aimDistance: range };
  }
  const next = putCameraKey(shot, local, key);
  return { ...scene, shots: scene.shots.map((s, j) => (j === i ? next : s)) };
}
