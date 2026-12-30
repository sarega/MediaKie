import * as T from 'three';
import { targetIndex } from '../../models/setPresets';
import { createLocalId } from '../../lib/localId';
import { projectDimensions } from '../../models/projectFormat';
import { fpsRational } from '../../models/timebase';
import { cameraSegment } from '../../models/cameraMotion';
import {
  round,
  cameraPoints,
  focusPoint, pivotPoint,
  solveKey,
  clamp,
  frames,
  startAt,
  validateCameraScene,
  cameraNote,
  modes,
  guideDimensions,
  cameraFormat,
  MAX_CAMERA_SHOTS,
  type CameraScene,
  type CameraShot,
  type CameraKey,
} from '../../models/cameraLab';

const rad = T.MathUtils.degToRad,
  deg = T.MathUtils.radToDeg;
const headRotation = (pan: number, tilt: number, roll: number) =>
  new T.Quaternion().setFromEuler(new T.Euler(rad(tilt), -rad(pan), -rad(roll), 'YXZ'));

// Same axes as the spherical rig before the head turns or the rails translate.
export const rigRotation = (orbit: number, elevation: number) => headRotation(-orbit, -elevation, 0);

function bearing(ray: T.Vector3, polePan: number) {
  const horizontal = Math.hypot(ray.x, ray.z);
  return {
    pan: horizontal < 1e-12 ? polePan : deg(Math.atan2(ray.x, -ray.z)),
    tilt: deg(Math.atan2(ray.y, horizontal)),
  };
}

export {focusPoint} from '../../models/cameraLab';
export function cameraAt(s: CameraScene, k: CameraShot, t: number) {
  const { a, b, get, interpolate, t: local, curve } = cameraSegment(k, t);
  const filmFrame =
    startAt(
      s,
      s.shots.findIndex((o) => o.id === k.id),
    ) +
    t * (frames(k) - 1);
  const u = filmFrame / (startAt(s) - 1);
  const target = pivotPoint(s,k,u);
  const lock = k.aimLock;
  const lockPoint = lock && focusPoint(s, lock.subject, u, targetIndex(s, lock));
  const orbit = get('orbit'),
    elevation = get('elevation'),
    focal = get('mm'),
    d = get('d');
  const base = new T.Vector3(...target);
  const origin = new T.Vector3().setFromSphericalCoords(d, rad(90 - elevation), rad(orbit)).add(base);
  const aim = new T.Matrix4().lookAt(origin, base, new T.Vector3(0, 1, 0));
  const rot = new T.Quaternion().setFromRotationMatrix(aim);
  // Translate the rig without re-aiming the head. Truck runs across the
  // base rail, pedestal runs straight up. Orbit still aims at the subject.
  const truck = get('truck'),
    pedestal = get('pedestal');
  const railDepth = get('railDepth');
  origin.x += truck * Math.cos(rad(orbit)) + railDepth * Math.sin(rad(orbit));
  origin.y += pedestal;
  origin.z += railDepth * Math.cos(rad(orbit)) - truck * Math.sin(rad(orbit));
  const pan = get('pan'),
    tilt = get('tilt'),
    roll = get('roll');
  const ray = lockPoint && new T.Vector3(...lockPoint).sub(origin);
  if (lock && ray && ray.lengthSq() > 1e-18) {
    // Roll about the sight line first. Then turn about *screen* Y so the
    // subject projects onto the chosen third, even during a zoom or bank.
    const aim = bearing(ray, -orbit);
    const x = lock.anchor === 'left' ? -1/3 : lock.anchor === 'right' ? 1/3 : 0;
    const angle = Math.atan(x * s.gate / (2 * focal));
    rot.copy(headRotation(aim.pan, aim.tilt, roll))
      .multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), angle));
  } else {
    // With coincident eye and subject there is no direction to solve.
    rot.multiply(headRotation(pan, tilt, roll));
  }
  const opticalAxis = new T.Vector3(0, 0, -1).applyQuaternion(rot);
  const depthOf = (pt: number[]) => new T.Vector3(...pt).sub(origin).dot(opticalAxis);
  const focusDepth = (key: CameraKey) =>
    key.focus === 'manual' ? key.focusM : depthOf(key.focus === 'target'
      ? lockPoint ?? (k.fixedPivot ? target : focusPoint(s,k.subject,u,targetIndex(s,k)))
      : focusPoint(s, key.focus, u));
  const focus = Math.max(0.2, interpolate(focusDepth));
  const focusMode =
    local === 0 || (curve === 'hold' && local < 1) || a.focus === b.focus
      ? a.focus
      : local === 1
        ? b.focus
        : 'manual';
  const fstop = get('fstop'),
    gate = s.gate;
  const key: CameraKey = {
    mm: focal,
    d,
    orbit,
    elevation,
    pan,
    tilt,
    roll,
    truck,
    pedestal,
    ...(railDepth!==0&&{railDepth}),
    ...((a.aimDistance!=null||b.aimDistance!=null)&&{aimDistance:interpolate(p=>p.aimDistance??clamp(p.d,.05,100))}),
    fstop,
    focus: focusMode,
    focusM: focusMode === 'manual' ? clamp(focus, 0.2, 30) : get('focusM'),
    curve: local === 1 ? (b.curve ?? k.smooth) : curve,
  };
  const { width, height } = projectDimensions(s),
    aspect = width / height;
  const hfov = deg(2 * Math.atan(gate / 2 / focal)),
    vfov = deg(2 * Math.atan(gate / 2 / aspect / focal));
  return {
    key,
    at: origin.toArray(),
    target,
    lockPoint,
    forward: opticalAxis.toArray(),
    rot: rot.toArray(),
    d,
    focal,
    gate,
    hfov,
    vfov,
    orbit,
    elevation,
    pan,
    tilt,
    roll,
    focus,
    fstop,
    aspect,
    subjectDepth: depthOf(target),
    frameWidth: (d * gate) / focal,
    warnings: [
      origin.y < 0.08 ? 'Camera below floor' : null,
      s.set === 'cinema' && origin.z < 0.81 ? 'Camera behind cinema wall' : null,
      d > 20 || d < 0.37 ? 'Outside the stage' : null,
    ].filter(Boolean),
  };
}

// Recover one editable YXZ head pose without moving the orbit pivot. At
// vertical tilt pan and roll share an axis; keep pan and solve the remaining
// twist. Decomposing the forward and right vectors avoids an Euler tolerance
// that can otherwise snap the image just before the pole.
export function unlockPose(s: CameraScene, k: CameraShot, t: number) {
  const v = cameraAt(s, k, t);
  if (!v.lockPoint || new T.Vector3(...v.lockPoint).distanceToSquared(new T.Vector3(...v.at)) <= 1e-18)
    return {pan: v.pan, tilt: v.tilt, roll: v.roll};
  return cameraHead(v, v.rot);
}

// Express any world-space viewing direction on the current rail. Keeping the
// same decomposition for an unlock and for Align to View avoids a roll jump.
export function cameraHead(v: ReturnType<typeof cameraAt>, rotation: number[]) {
  const local = rigRotation(v.orbit, v.elevation).invert().multiply(new T.Quaternion().fromArray(rotation));
  const {pan, tilt} = bearing(new T.Vector3(0, 0, -1).applyQuaternion(local), v.pan);
  const twist = headRotation(pan, tilt, 0).invert().multiply(local);
  const right = new T.Vector3(1, 0, 0).applyQuaternion(twist);
  const nearest = (angle: number, previous: number) => {
    const n = angle + 360 * Math.round((previous - angle) / 360);
    return Math.abs(n) <= 360 ? n : angle;
  };
  return {
    pan: nearest(pan, v.pan),
    tilt,
    roll: nearest(deg(Math.atan2(-right.y, right.x)), v.roll),
  };
}

export function setCamera(camera: T.PerspectiveCamera, v: ReturnType<typeof cameraAt>) {
  camera.position.fromArray(v.at);
  camera.quaternion.fromArray(v.rot);
  camera.aspect = v.aspect;
  camera.filmGauge = v.gate / Math.min(1, v.aspect);
  camera.zoom = 1;
  camera.setFocalLength(v.focal);
  camera.updateMatrixWorld(true);
}
export const sizes = {
  box: 1,
  cylinder: 1,
  ball: 1,
  cone: 1,
  projector: 1.52,
  case: 0.6,
  bench: 0.85,
  glb: 1.25,
};

// Scene files remain portable. Only embed an optional self-contained model,
// and never honour a project URL supplied by a file.
export function readSceneFile(data: any): CameraScene {
  if (
    data?.format !== 'MediaKie.CameraLab' ||
    ![1, 2, 3, 4, 5].includes(data.version) ||
    !Array.isArray(data.scene?.shots) ||
    data.scene.shots.length > MAX_CAMERA_SHOTS ||
    !Array.isArray(data.scene?.extras) ||
    data.scene.extras.length > 48
  )
    throw Error('Choose a Camera Lab .previs.json file.');
  if (data.sceneGLB !== undefined && (typeof data.sceneGLB !== 'string' || data.sceneGLB.length > 22_370_000))
    throw Error('The GLB file must be 16 MB or smaller.');
  // Discard sampled cuts, project paths and fields outside the editable schema.
  const source = data.scene;
  const pick = (value: any, fields: string) =>
    Object.fromEntries(
      fields
        .split(' ')
        .filter((k) => Object.hasOwn(value, k))
        .map((k) => [k, value[k]]),
    );
  const camera = (v: any) =>
    pick(v, 'mm d orbit elevation pan tilt roll truck pedestal railDepth aimDistance focus focusM fstop curve');
  const points = (k: any) => {
    if (k.keys === undefined) return {};
    if (!Array.isArray(k.keys) || k.keys.length > 60 * 60 || k.keys.length > k.frameCount - 2)
      throw Error('Invalid camera keyframes.');
    return { keys: k.keys.map((p: any) => ({ frame: p.frame, key: camera(p.key) })) };
  };
  const scene = {
    ...cameraFormat(source),
    id: createLocalId(),
    ...pick(source, 'title place idea set night actor ax az px gate glbDims planLabels guideLabels actorMotion propMotion posterMotion actorControl propControl posterControl'),
    ...(source.frameSize ? { frameSize: pick(source.frameSize, 'width height') } : {}),
    prop: pick(source.prop, 'type x z yaw height'),
    extras: source.extras.map((v) => pick(v, 'shape x y z w h d group yaw color dx dy dz id name tags kit shoulders legs motion control')),
    shots: source.shots.map((k) => ({
      ...pick(k, 'id name action mode subject targetIndex targetId smooth frameCount fixedPivot'),
      ...(k.aimLock === undefined ? {} : { aimLock: pick(k.aimLock ?? {}, 'subject targetIndex targetId anchor') }),
      start: camera(k.start),
      end: camera(k.end),
      ...points(k),
    })),
  } as CameraScene;
  if (data.version === 1) {
    Object.assign(scene, { ratio: '16:9', fps: 24, resolution: '720p' });
    scene.shots = scene.shots.map((k, i) => ({
      ...k,
      name: modes[k.mode],
      action: '',
      frameCount: Math.round(source.shots[i].duration * 24),
    }));
    if (scene.prop.type !== 'glb') delete scene.glbDims;
  }
  validateCameraScene(scene, true);
  if (scene.prop.type === 'glb' && !data.sceneGLB)
    throw Error('The scene is missing its embedded GLB model.');
  if (!data.sceneGLB) delete scene.glbDims;
  return scene;
}

export function bake(s: CameraScene) {
  // Imported scene files cannot grant access to a project's assets.
  const { glbUrl, posterItemId, posterRole, ...rest } = s;
  const scene={...rest,extras:s.extras.map(({modelUrl,itemId,versionId,...v})=>v)};
  const fps = fpsRational(s.fps);
  const { width, height } = projectDimensions(s);
  const compact = (a: number[]) => a.map((n) => round(n, 7));
  return {
    format: 'MediaKie.CameraLab',
    // Older apps must not silently discard choreography or a detached rail.
    version: s.actorControl||s.propControl||s.posterControl||s.extras.some(o=>o.control||o.kit==='plane')||
      [s.actorMotion,s.propMotion,s.posterMotion,...s.extras.map(p=>p.motion)].some(t=>t?.some(k=>k.vertical)) ? 5 :
      s.actorMotion||s.propMotion||s.posterMotion||s.extras.some(o=>o.motion)||
      s.shots.some(k=>k.fixedPivot||cameraPoints(k).some(p=>p.key.railDepth!=null||p.key.aimDistance!=null)) ? 4 : 3,
    units: {
      world: 'm',
      lens: 'mm',
      angle: 'deg',
      space: 'right-handed +Y up, camera forward -Z, rotation XYZW, lower centre prop pivot',
      time: 'frames, [inFrame, outFrame)',
    },
    sensor: {
      widthMm: s.gate,
      heightMm: (s.gate * height) / width,
      fit: 'horizontal',
      projection: 'rectilinear',
    },
    ...guideDimensions(s),
    fps: [fps.num, fps.den],
    scene,
    cuts: s.shots.map((k, i) => {
      const n = frames(k),
        first = startAt(s, i);
      return {
        shotId: k.id,
        bundleId: 'lab-' + k.id,
        inFrame: first,
        outFrame: first + n,
        info: cameraNote(s, k),
        keys: cameraPoints(k).map(({ frame, key }) => ({
          ...solveKey(k, key),
          frame,
          curve: key.curve ?? k.smooth,
        })),
        samples: Array.from({ length: n }, (_, j) => {
          const v = cameraAt(s, k, j / (n - 1));
          return {
            frame: first + j,
            positionM: compact(v.at),
            quaternion: compact(v.rot),
            lensMm: round(v.focal, 6),
            focusM: round(v.focus, 6),
            fStop: round(v.fstop, 6),
            fovX: round(v.hfov, 6),
            fovY: round(v.vfov, 6),
          };
        }),
      };
    }),
  };
}
