import { Euler, OrthographicCamera, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import {
  cameraPoints,
  clamp,
  putCameraKey,
  startAt,
  timelineAt,
  type CameraScene,
} from '../../models/cameraLab';
import { ACTOR, MAIN_PROP, POSTER, centreAt, type XYZ } from '../../models/stageMotion';
import { cameraAt, cameraHead } from './camera';
import { axisPoint, freeRig, planPoint, translateRig, type PlanTarget } from './planMotion';

type View = ReturnType<typeof cameraAt>;
export type UpAxis = 'Y' | 'Z';
export type Side = 'front' | 'back' | 'right' | 'left' | 'top' | 'bottom';
export type Observer = {
  pivot: XYZ;
  yaw: number;
  pitch: number;
  distance: number;
  ortho: boolean;
  side?: Side;
  fitted?: boolean;
};
export const axisPreference = 'mediakie-stage-up-axis-v1';
// Display coordinates only. The scene, GLBs and camera files always have +Y up.
// Turning the basis by 90 degrees about X preserves handedness and screen right.
const nativeAxes = [
  { name: 'X', index: 0, sign: 1, side: 'right' },
  { name: 'Y', index: 1, sign: 1, side: 'top' },
  { name: 'Z', index: 2, sign: 1, side: 'front' },
] as const;
const blenderAxes = [
  nativeAxes[0],
  { name: 'Y', index: 2, sign: -1, side: 'back' },
  { name: 'Z', index: 1, sign: 1, side: 'top' },
] as const;
export const axesFor = (up: UpAxis) => (up === 'Z' ? blenderAxes : nativeAxes);
export const opposite: Record<Side, Side> = {
  front: 'back',
  back: 'front',
  right: 'left',
  left: 'right',
  top: 'bottom',
  bottom: 'top',
};
const half = Math.PI / 2;
const angles: Record<Side, [number, number]> = {
  front: [0, 0],
  back: [Math.PI, 0],
  right: [half, 0],
  left: [-half, 0],
  top: [0, half],
  bottom: [0, -half],
};
const vector = (arr: number[]) => new Vector3().fromArray(arr);
const basis = (yaw: number, pitch: number) => new Quaternion().setFromEuler(new Euler(-pitch, yaw, 0, 'YXZ'));
const fov = 44;
const tanHalf = Math.tan((Math.PI * fov) / 360);
const distanceLimit = (n: number) => clamp(n, 0.18, 420);
const location = (o: Observer) =>
  new Vector3(0, 0, o.distance).applyQuaternion(basis(o.yaw, o.pitch)).add(vector(o.pivot));

export function observerCamera(o: Observer, aspect: number) {
  const h = o.distance * tanHalf;
  const camera = o.ortho
    ? new OrthographicCamera(-h * aspect, h * aspect, h, -h, 0.025, 1200)
    : new PerspectiveCamera(fov, aspect, 0.025, 1200);
  camera.quaternion.copy(basis(o.yaw, o.pitch));
  // An orthographic zoom changes scale only. Keep points in front of its
  // near plane even when an edit happens far from the orbit pivot.
  camera.position
    .set(0, 0, o.ortho ? 500 : o.distance)
    .applyQuaternion(camera.quaternion)
    .add(vector(o.pivot));
  camera.updateMatrixWorld(true);
  return camera;
}
// Start an orbit from Camera in the direction the operator is looking.
// Pull back far enough to see the camera itself, without touching its pose.
export function orbitFromCamera(s: CameraScene, frame: number, aspect: number, v: View) {
  const [x, y, z] = v.forward;
  const yaw = Math.hypot(x, z) > 1e-6 ? Math.atan2(-x, -z) : 0;
  const pitch = Math.atan2(-y, Math.hypot(x, z));
  return frameScene(s, frame, aspect, { yaw, pitch, distance: 1, ortho: false, pivot: [0, 0, 0] });
}

// The observer has its own field of view. Before aligning, display the
// exact crop of the shot lens. An ultra-wide lens may require overscan.
export function candidateFrame(o: Observer, aspect: number, v: View) {
  if (o.ortho) return null;
  const horizontal = v.gate / (2 * v.focal);
  const vertical = horizontal / v.aspect;
  const span = Math.max(tanHalf, vertical / 0.86, horizontal / (aspect * 0.86));
  const camera = observerCamera(o, aspect) as PerspectiveCamera;
  camera.fov = (2 * Math.atan(span) * 180) / Math.PI;
  camera.updateProjectionMatrix();
  return { camera, width: horizontal / (aspect * span), height: vertical / span };
}
export function viewSide(o: Observer, side: Side, toggle = false): Observer {
  if (toggle && o.side === side) side = opposite[side];
  const [yaw, pitch] = angles[side];
  return { ...o, yaw, pitch, side, ortho: true };
}
export function orbitBy(o: Observer, yaw: number, pitch: number): Observer {
  // Snap views are temporary ortho views. An explicitly chosen orthographic
  // projection stays orthographic while orbiting.
  return {
    ...o,
    yaw: o.yaw + yaw,
    pitch: clamp(o.pitch + pitch, -half, half),
    side: undefined,
    ortho: o.side ? false : o.ortho,
  };
}
export function reverseView(o: Observer): Observer {
  return o.side ? viewSide(o, opposite[o.side]) : { ...o, yaw: o.yaw + Math.PI, pitch: -o.pitch };
}
export function projectView(o: Observer): Observer {
  return { ...o, ortho: !o.ortho, side: undefined };
}
export function panBy(o: Observer, dx: number, dy: number, height: number): Observer {
  const delta = new Vector3(-dx, dy, 0)
    .multiplyScalar((2 * o.distance * tanHalf) / height)
    .applyQuaternion(basis(o.yaw, o.pitch));
  return { ...o, fitted: false, pivot: vector(o.pivot).add(delta).toArray() };
}
export function zoomBy(o: Observer, amount: number): Observer {
  return { ...o, fitted: false, distance: distanceLimit(o.distance * Math.exp(-amount)) };
}
export function frameTarget(o: Observer, s: CameraScene, frame: number, which: PlanTarget): Observer {
  const item = typeof which === 'number' ? s.extras[which] : null;
  const span = item
    ? Math.max(item.h, item.w, item.d)
    : which === MAIN_PROP
      ? s.prop.height
      : which === POSTER
        ? 2.1
        : 1.8;
  return {
    ...o,
    fitted: false,
    pivot: planPoint(s, which, frame),
    distance: distanceLimit(Math.max(1, span * 2.35)),
  };
}
export function frameScene(s: CameraScene, frame: number, aspect: number, previous?: Observer): Observer {
  const { k, t } = timelineAt(s, frame);
  const u = frame / (startAt(s) - 1);
  const points: Vector3[] = [];
  function box(p: number[], x: number, y: number, z: number) {
    for (const i of [-x, x])
      for (const j of [-y, y])
        for (const l of [-z, z]) {
          points.push(vector(p).add(new Vector3(i, j, l)));
        }
  }
  box(centreAt(s, ACTOR, u), 0.32, 0.87, 0.32);
  box(centreAt(s, MAIN_PROP, u), s.prop.height * 0.5, s.prop.height * 0.5, s.prop.height * 0.5);
  if (s.set === 'cinema') {
    box([0, 2.5, 0.22], 4.35, 2.5, 0.19);
    box(centreAt(s, POSTER, u), 1.05, 0.74, 0.09);
  }
  s.extras.forEach((p, j) => box(centreAt(s, j, u), p.w * 0.5, p.h * 0.5, p.d * 0.5));
  for (const time of [t, ...cameraPoints(k).map((kp) => kp.frame / (k.frameCount - 1))]) {
    const v = cameraAt(s, k, time);
    box(v.at, 0.36, 0.38, 0.52);
    points.push(vector(axisPoint(v)));
  }
  const yaw = previous?.yaw ?? -0.7,
    pitch = previous?.pitch ?? 0.42;
  const q = basis(yaw, pitch);
  const min = new Vector3(Infinity, Infinity, Infinity),
    max = min.clone().negate();
  const inverse = q.clone().invert();
  for (const p of points) {
    p.applyQuaternion(inverse);
    min.min(p);
    max.max(p);
  }
  const middle = min.add(max).multiplyScalar(0.5);
  let distance = 1.6;
  for (const p of points) {
    p.sub(middle);
    const depth = previous?.ortho ? 0 : p.z;
    distance = Math.max(
      distance,
      depth + Math.max(Math.abs(p.x) / aspect / 0.77, Math.abs(p.y) / 0.8) / tanHalf,
    );
  }
  return {
    yaw,
    pitch,
    fitted: true,
    pivot: middle.applyQuaternion(q).toArray(),
    distance: distanceLimit(distance),
    side: previous?.side,
    ortho: previous?.ortho ?? false,
  };
}

// Projected, constant-size handles stay easy to grab at any zoom. A direction
// nearly parallel to the line of sight has no usable on-screen drag distance.
export function worldHandle(
  cam: PerspectiveCamera | OrthographicCamera,
  at: XYZ,
  width: number,
  height: number,
) {
  const local = vector(at).applyMatrix4(cam.matrixWorldInverse);
  if (-local.z < cam.near || -local.z > cam.far) return null;
  const p = vector(at).project(cam);
  const perspective = cam instanceof PerspectiveCamera;
  const unit = (cam.projectionMatrix.elements[5] * height * 0.5) / (perspective ? -local.z : 1);
  const axes = [0, 1, 2].map((index) => {
    const ray = new Vector3().setComponent(index, 1).transformDirection(cam.matrixWorldInverse);
    const slope = perspective ? ray.z / local.z : 0;
    return { x: (ray.x - local.x * slope) * unit, y: -(ray.y - local.y * slope) * unit, slope };
  });
  return { x: ((p.x + 1) * width) / 2, y: ((1 - p.y) * height) / 2, axes, unit };
}
export function axisMove(
  start: XYZ,
  index: number,
  dir: { x: number; y: number; slope: number },
  dx: number,
  dy: number,
): XYZ {
  const result: XYZ = [...start];
  const d = dir.x ** 2 + dir.y ** 2;
  if (d > 1e-8) {
    // Invert the perspective divide along the line, instead of repeatedly
    // applying a pixel approximation. Never flip across its vanishing point.
    const distance = (dx * dir.x + dy * dir.y) / d;
    result[index] += distance / Math.max(0.06, 1 - distance * dir.slope);
  }
  return result;
}

// A handle near an edge can be grabbed from the opposite end of the
// same line. Prefer the positive end, then a shorter or reversed arrow.
// The displacement remains signed in world space whichever end is visible.
export function handleArrows(
  handle: ReturnType<typeof worldHandle>,
  up: UpAxis,
  width: number,
  height: number,
) {
  const result: { index: number; name: string; x: number; y: number; length: number; reverse: boolean }[] =
    [];
  if (!handle) return result;
  const size = Math.min(63, Math.max(36, height * 0.145));
  for (const { name, index, sign } of axesFor(up)) {
    const d = handle.axes[index];
    const len = Math.hypot(d.x, d.y);
    if (len < handle.unit * 0.12) continue;
    const candidates = [
      size,
      size * 0.82,
      size * 0.64,
      size + 15,
      -size,
      -size * 0.82,
      -size * 0.64,
      size + 27,
      -size - 27,
    ];
    for (const end of candidates) {
      const x = (end * sign * d.x) / len,
        y = (end * sign * d.y) / len;
      const px = handle.x + x,
        py = handle.y + y;
      if (px < 15 || py < 16 || px > width - 15 || py > height - 15) continue;
      if (result.some((b) => Math.hypot(x - b.x, y - b.y) < 25)) continue;
      result.push({ index, name, x, y, length: Math.abs(end), reverse: end < 0 });
      break;
    }
  }
  return result;
}

// Prefer the lower left unless it covers a working handle. Score alternative
// corners against the projected points, reserving space for the top-left title.
export function monitorCorner(
  points: Array<{ x: number; y: number } | null>,
  insetWidth: number,
  insetHeight: number,
  roomX: number,
  roomY: number,
) {
  const corners = [
    { x: 0, y: 1 },
    { x: 1, y: 1 },
    { x: 1, y: 0 },
    { x: 0, y: Math.min(1, 36 / roomY) },
  ];
  const penalty = ({ x, y }: { x: number; y: number }) => {
    const left = 12 + x * roomX,
      top = 12 + y * roomY;
    return points.reduce((score, p, i) => {
      if (!p) return score;
      const gapX = Math.max(left - p.x, p.x - left - insetWidth, 0);
      const gapY = Math.max(top - p.y, p.y - top - insetHeight, 0);
      const gap = Math.hypot(gapX, gapY);
      const padding = i === 0 ? 82 : i <= 2 ? 55 : 32;
      return score + (gap === 0 ? (i === 0 ? 800 : 160) : 0) + Math.max(0, padding - gap);
    }, 0);
  };
  return corners.reduce((best, p) => (penalty(p) < penalty(best) ? p : best));
}

export function alignCamera(s: CameraScene, frame: number, o: Observer) {
  if (o.ortho) return null;
  const { k, frame: local } = timelineAt(s, frame);
  const free = freeRig(s, k, local);
  const v = cameraAt(s, free, local / (k.frameCount - 1));
  const target = location(o);
  const delta = target.clone().sub(vector(v.at));
  const next = putCameraKey(free, local, {
    ...v.key,
    ...translateRig(v, delta.toArray()),
    ...cameraHead(v, basis(o.yaw, o.pitch).toArray()),
    aimDistance: clamp(o.distance, 0.05, 100),
  });
  const result = cameraAt(s, next, local / (k.frameCount - 1));
  // Never silently clamp a composition to an unrelated pose at the rig limit.
  if (target.distanceTo(vector(result.at)) > 1e-5) return null;
  return next;
}

export function directionInView(rotation: number[], index: number, sign: number) {
  const d = new Vector3();
  d.setComponent(index, sign);
  return d.applyQuaternion(new Quaternion().fromArray(rotation).invert());
}
export function cameraFrame(v: View, depth: number) {
  const halfWidth = (depth * v.gate) / (2 * v.focal);
  const halfHeight = halfWidth / v.aspect;
  const q = new Quaternion().fromArray(v.rot);
  const corner = (x: number, y: number) =>
    new Vector3(x * halfWidth, y * halfHeight, -depth).applyQuaternion(q).add(vector(v.at));
  return [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1), corner(-1, -1)];
}
