import type { ProductionSequence } from './assets';
import { ACTOR, MAIN_PROP, POSTER, alignPositionKeys, centreAt, positionAt, validTrack, validXYZ, type PositionTrack, type XYZ } from './stageMotion';
import { orient, personAt, poseAt, poseSize, rotationAt, sizeOf, validControl, type ObjectControl } from './objectTransform';
import { targetIndex, validateCasting, validateSavedPresets, type Casting, type SetPreset } from './setPresets';
import { designRoles, type DesignRole } from './workshopDesign';
import { createLocalId } from '../lib/localId';
import { projectDimensions, projectFormatError } from './projectFormat';
import { fpsExact, frameToSeconds, SUPPORTED_FPS } from './timebase';

// Keep editable camera keys, not a sampled track or a copy of the rendered video,
// in the project. Each clip has its own lens path, all props share scene time.
export const modes = { zoom: 'Zoom', dolly: 'Dolly', compensate: 'Dolly Zoom', manual: 'Free' } as const;
export const types = {
  box: 'กล่อง',
  cylinder: 'ทรงกระบอก',
  ball: 'ทรงกลม',
  cone: 'กรวย',
  projector: 'เครื่องฉายฟิล์ม',
  case: 'กระเป๋าเดินทาง',
  bench: 'ม้านั่ง',
  glb: 'GLB',
} as const;
export const subjects = { prop: 'พร็อพ', actor: 'ตัวละคร', sign: 'โปสเตอร์', moving: 'วัตถุ 01' } as const;
export const gates = [36, 24.89, 17.3];
export const passes = {
  guide: 'Blockout',
  wire: 'Wire',
  depth: 'Depth',
  ids: 'IDs',
  clean: 'Clean',
  look: 'Look',
} as const;
export type CameraPass = keyof typeof passes;
export type CameraFormat = Pick<
  ProductionSequence,
  'fps' | 'ratio' | 'frameSize' | 'resolution' | 'dropFrame'
>;
export const cameraCurves = {
  ease: 'Ease in / out',
  linear: 'Linear',
  smooth: 'Smooth',
  in: 'Ease in',
  out: 'Ease out',
  hold: 'Hold',
} as const;
export type CameraCurve = keyof typeof cameraCurves;
export type CameraKey = {
  mm: number;
  d: number;
  orbit: number;
  elevation: number;
  pan: number;
  tilt: number;
  roll: number;
  // Translation in metres on the rig's horizontal and vertical rails. No
  // offsets on scenes authored before the camera timeline.
  truck?: number;
  pedestal?: number;
  railDepth?: number; // Independent displacement along the horizontal depth rail.
  aimDistance?: number; // Distance to the centre-line handle. Independent of lens focus.
  curve?: CameraCurve; // outgoing segment, falls back to the shot default
  focus: 'target' | 'prop' | 'actor' | 'sign' | 'manual';
  focusM: number;
  fstop: number;
};
export type CameraPoint = { frame: number; key: CameraKey };
type CameraTarget = {
  subject: keyof typeof subjects;
  targetId?: string;
  targetIndex?: number; // Prototype shots without an index tracked the first object.
};
// Keep the original rig pivot independent of the subject framed by the head.
export type AimLock = CameraTarget & { anchor: 'left' | 'center' | 'right' };
export type CameraShot = CameraTarget & {
  id: string;
  name: string;
  action: string;
  mode: keyof typeof modes;
  aimLock?: AimLock;
  fixedPivot?: XYZ; // Keep a free camera independent of a moving subject.
  smooth: 'linear' | 'ease';
  frameCount: number;
  start: CameraKey;
  end: CameraKey;
  keys?: CameraPoint[]; // ordered, interior frames only
};
export type Primitive = Casting & {
  shape: number;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  group?: number;
  yaw: number;
  color: number;
  dx: number;
  dy: number;
  dz: number;
  motion?: PositionTrack;
  control?: ObjectControl;
};
export type CameraScene = CameraFormat & {
  id: string;
  title: string;
  place?: string;
  idea?: string;
  set: 'cinema' | 'empty';
  night: boolean;
  actor: string;
  ax: number;
  az: number;
  px: number;
  actorMotion?: PositionTrack;
  propMotion?: PositionTrack;
  posterMotion?: PositionTrack;
  actorControl?: ObjectControl;
  propControl?: ObjectControl;
  posterControl?: ObjectControl;
  prop: { type: keyof typeof types; x: number; z: number; yaw: number; height: number };
  glbUrl?: string;
  glbDims?: number[];
  gate: number;
  posterItemId?:string;
  posterRole?:DesignRole;
  planLabels?:boolean;
  guideLabels?:boolean;
  extras: Primitive[];
  shots: CameraShot[];
};
export type Workshop = { version: 1; presets?:SetPreset[]; activeId: string; scenes: CameraScene[] };
export const MAX_CAMERA_SHOTS = 500; // Same capacity as a local script.
export const MAX_WORKSHOP_SCENES = 100;
export const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(x, hi));
export const round = (x: number, n = 2) => Number(x.toFixed(n)) || 0;
export const frames = (k: CameraShot) => k.frameCount;
export const startAt = (s: CameraScene, i = s.shots.length) =>
  s.shots.slice(0, i).reduce((n, k) => n + frames(k), 0);
export const shotTitle = (k: CameraShot, i: number) =>
  k.name.trim() || 'Shot ' + String(i + 1).padStart(2, '0');
export const shotSeconds = (s: CameraScene, k: CameraShot) => frameToSeconds(frames(k), s.fps);
export function timelineAt(s: CameraScene, absolute: number) {
  let first = 0;
  for (const [i, k] of s.shots.entries()) {
    const n = frames(k);
    if (absolute < first + n || i === s.shots.length - 1) {
      const frame = clamp(absolute - first, 0, n - 1);
      return { i, k, frame, t: frame / (n - 1), first, last: first + n - 1 };
    }
    first += n;
  }
  throw Error('Select a camera shot.');
}
export function focusPoint(s: CameraScene, key: string, u = 0, idx = 0): XYZ {
  if (key === 'moving' && s.extras[idx]) return centreAt(s,idx,u);
  if (key === 'actor') {
    if (s.actorControl) {
      const p=centreAt(s,ACTOR,u), pose=poseAt(s,ACTOR,u);
      const [,h,d]=poseSize(s,ACTOR,u);
      const offset=orient(pose==='lie'?[0,h*.17,-d*.41]:[0,h*(pose==='sit'?.37:.405),pose==='run'?d*.15:0],
        rotationAt(s,ACTOR,u));
      return [p[0]+offset[0],p[1]+offset[1],p[2]+offset[2]];
    }
    const [x,y,z]=positionAt(s,ACTOR,u);
    return [x+.068,y+1.566,z+.054];
  }
  if (key === 'sign') return positionAt(s,POSTER,u);
  const p=centreAt(s,MAIN_PROP,u);
  const fraction={ projector: .185, case: -.04, bench: .08 }[s.prop.type] ?? 0;
  const offset=orient([0,sizeOf(s,MAIN_PROP)[1]*fraction,0],rotationAt(s,MAIN_PROP,u));
  return [p[0]+offset[0],p[1]+offset[1],p[2]+offset[2]];
}
// A camera aimed at the stand-in or main prop has a stationary base.
// Authored tracking shots still follow the original continuous travel.
export function pivotPoint(s:CameraScene,k:CameraShot,u:number):XYZ {
  if(k.fixedPivot)return k.fixedPivot;
  if(k.subject==='moving')return focusPoint(s,k.subject,u,targetIndex(s,k));
  if(!s.actorMotion&&!s.propMotion&&!s.posterMotion&&!s.actorControl&&!s.propControl)return focusPoint(s,k.subject);
  return focusPoint({...s,actorMotion:undefined,propMotion:undefined,posterMotion:undefined,
    actorControl:undefined,propControl:undefined},k.subject);
}
export function solveKey(k: CameraShot, key: CameraKey) {
  const a = k.start,
    b = { ...key };
  if (k.mode !== 'manual') {
    b.orbit = a.orbit;
    b.elevation = a.elevation;
    if (a.truck != null || b.truck != null) b.truck = a.truck ?? 0;
    if (a.pedestal != null || b.pedestal != null) b.pedestal = a.pedestal ?? 0;
    if (a.railDepth != null || b.railDepth != null) b.railDepth = a.railDepth ?? 0;
    if (k.mode === 'zoom') b.d = a.d;
    if (k.mode === 'dolly') b.mm = a.mm;
    if (k.mode === 'compensate') b.d = (a.d * b.mm) / a.mm;
  }
  return b;
}
export const solveEnd = (k: CameraShot) => solveKey(k, k.end);
export function cameraPoints(k: CameraShot): CameraPoint[] {
  return [{ frame: 0, key: k.start }, ...(k.keys ?? []), { frame: k.frameCount - 1, key: k.end }];
}

// Keep the editable keys within the file schema even when the derived
// dolly-zoom distance lies beyond the manual rail.
export function editableKey(key: CameraKey): CameraKey {
  return { ...key, d: clamp(key.d, 0.4, 20) };
}
export function setCameraMode(k: CameraShot, mode: CameraShot['mode']): CameraShot {
  if (mode === k.mode) return k;
  const bakeLocked = (v: CameraKey) => editableKey(solveKey(k, v));
  return {
    ...k,
    mode,
    end: bakeLocked(k.end),
    ...(k.keys && { keys: k.keys.map(({ frame, key }) => ({ frame, key: bakeLocked(key) })) }),
  };
}
export function putCameraKey(k: CameraShot, frame: number, value: CameraKey): CameraShot {
  if (!Number.isInteger(frame) || frame < 0 || frame >= k.frameCount) return k;
  const key = editableKey(value);
  if (frame === 0) return { ...k, start: key };
  if (frame === k.frameCount - 1) return { ...k, end: key };
  const keys = (k.keys ?? []).filter((p) => p.frame !== frame);
  keys.push({ frame, key });
  return { ...k, keys: keys.sort((a, b) => a.frame - b.frame) };
}
export function deleteCameraKey(k: CameraShot, frame: number): CameraShot {
  if (!k.keys?.some((p) => p.frame === frame)) return k;
  const keys = k.keys.filter((p) => p.frame !== frame);
  const next = { ...k };
  if (keys.length) next.keys = keys;
  else delete next.keys;
  return next;
}
export function moveCameraKey(k: CameraShot, frame: number, to: number): CameraShot {
  const key = k.keys?.find((p) => p.frame === frame)?.key;
  if (
    !key ||
    frame === to ||
    !Number.isInteger(to) ||
    to <= 0 ||
    to >= k.frameCount - 1 ||
    k.keys.some((p) => p.frame === to)
  )
    return k;
  return putCameraKey(deleteCameraKey(k, frame), to, key);
}
export function retimeCameraShot(k: CameraShot, length: number): CameraShot {
  if (!Number.isInteger(length) || length === k.frameCount) return k;
  const count = k.keys?.length ?? 0;
  // Reserve one frame per key, including the endpoints. Never merge two
  // decisions because the seconds control rounded to the same video frame.
  const frameCount = Math.max(count + 2, length);
  if (!count) return { ...k, frameCount };
  let low = 1;
  const keys = k.keys.map(({ frame, key }, i) => {
    const at = clamp(
      Math.round((frame * (frameCount - 1)) / (k.frameCount - 1)),
      low,
      frameCount - 1 - count + i,
    );
    low = at + 1;
    return { frame: at, key };
  });
  return { ...k, frameCount, keys };
}
export function cameraNote(s: CameraScene, k: CameraShot) {
  const a = k.start,
    b = solveEnd(k);
  const pair = (x: number, y: number) =>
    String(round(x)) + (Math.abs(x - y) < 0.0001 ? '' : ' → ' + round(y));
  const values = cameraPoints(k);
  const rails = values.some(({ key }) => key.truck || key.pedestal);
  const targetName = (target: CameraTarget) => {
    if (target.subject === 'actor') return s.actor;
    if (target.subject !== 'moving') return subjects[target.subject];
    const index = targetIndex(s, target);
    return s.extras[index]?.name?.trim() || 'วัตถุ ' + String(index + 1).padStart(2, '0');
  };
  return [
    k.subject === 'moving' ? 'Tracking' : modes[k.mode],
    pair(a.mm, b.mm) + ' mm',
    pair(a.d, b.d) + ' m',
    'gate ' + s.gate + ' mm',
    ...(k.aimLock
      ? ['pivot ' + targetName(k), 'aim locked on ' + targetName(k.aimLock) + ' · screen ' + k.aimLock.anchor]
      : ['aim ' + targetName(k)]),
    'ƒ/' + pair(a.fstop, b.fstop),
    'orbit ' + pair(a.orbit, b.orbit) + '°',
    'elevation ' + pair(a.elevation, b.elevation) + '°',
    ...(k.aimLock ? [] : ['pan ' + pair(a.pan, b.pan) + '°', 'tilt ' + pair(a.tilt, b.tilt) + '°']),
    'roll ' + pair(a.roll, b.roll) + '°',
    ...(rails
      ? [
          'truck ' + pair(a.truck ?? 0, b.truck ?? 0) + ' m',
          'pedestal ' + pair(a.pedestal ?? 0, b.pedestal ?? 0) + ' m',
        ]
      : []),
    'focus ' + [a, b].map((v) => (v.focus === 'manual' ? round(v.focusM) + ' m' : v.focus)).join(' → '),
    ...(k.keys?.length || a.curve
      ? [
          values.length + ' keys',
          ...values.slice(0, 36).map(({ frame, key }) => {
            const p = solveKey(k, key);
            return (
              'F' +
              frame +
              ' ' +
              [
                round(p.mm) + 'mm',
                round(p.d) + 'm',
                ...(k.aimLock ? [] : ['pan ' + round(p.pan), 'tilt ' + round(p.tilt)]),
                'roll ' + round(p.roll),
                'orbit ' + round(p.orbit),
                'elev ' + round(p.elevation),
                ...(rails ? ['truck ' + round(p.truck ?? 0), 'pedestal ' + round(p.pedestal ?? 0)] : []),
                'ƒ/' + round(p.fstop),
                p.focus === 'manual' ? round(p.focusM) + 'm focus' : p.focus,
                frame === k.frameCount - 1 ? 'end' : (key.curve ?? k.smooth),
              ].join(' ')
            );
          }),
          ...(values.length > 36 ? ['… see Camera Lab'] : []),
        ]
      : []),
  ].join(' · ');
}
export function guideDimensions(s: CameraFormat, limit = 1280) {
  const { width, height } = projectDimensions(s),
    scale = Math.min(1, limit / Math.max(width, height));
  const even = (n: number) => Math.max(2, 2 * Math.round((scale * n) / 2));
  return { width: even(width), height: even(height) };
}
export function cameraFormat(q: CameraFormat): CameraFormat {
  return {
    fps: q.fps,
    ratio: q.ratio,
    resolution: q.resolution,
    ...(q.frameSize ? { frameSize: { ...q.frameSize } } : {}),
    ...(q.dropFrame !== undefined ? { dropFrame: q.dropFrame } : {}),
  };
}
export function makeCameraScene(
  q: CameraFormat,
  kind: 'empty' | 'camera' | 'story' | 'motion' = 'empty',
): CameraScene {
  const key = (mm: number, d: number): CameraKey => ({
    mm,
    d,
    orbit: 16,
    elevation: 0,
    pan: 0,
    tilt: 0,
    roll: 0,
    focus: 'target',
    focusM: 4,
    fstop: 4,
  });
  const length = (sec: number) => Math.round(sec * fpsExact(q.fps));
  const shot = (mode: CameraShot['mode'], end: CameraKey, name = ''): CameraShot => ({
    id: createLocalId(),
    mode,
    name,
    action: '',
    subject: 'prop',
    smooth: 'ease',
    frameCount: length(3),
    start: key(35, 4),
    end,
  });
  const blank = kind === 'empty';
  const s: CameraScene = {
    ...cameraFormat(q),
    id: createLocalId(),
    title: blank ? 'Scene 01' : kind === 'story' ? 'รถเข็นหน้าโรงหนัง' : 'เทียบเลนส์',
    actor: blank ? 'Actor 01' : 'มะลิ',
    ax: -1.04,
    az: 1.94,
    px: 0.97,
    night: false,
    set: blank ? 'empty' : 'cinema',
    gate: 36,
    extras: [],
    prop: { type: blank ? 'box' : 'projector', x: 0.32, z: 3.25, yaw: -19, height: blank ? 1.3 : 1.52 },
    shots: blank
      ? [shot('manual', key(35, 4))]
      : [
          shot('zoom', key(70, 4), 'Zoom'),
          shot('dolly', key(35, 2), 'Dolly'),
          shot('compensate', key(70, 8), 'Dolly Zoom'),
        ],
  };
  if (blank) {
    s.prop.x = 0.45;
    s.prop.height = 1.05;
    s.az = 3.03;
    s.ax = -0.85;
    const start = { ...key(35, 5.9), orbit: -12, elevation: 10, pan: -5, tilt: 3 };
    s.shots[0].start = start;
    s.shots[0].end = { ...start };
  }
  if (kind === 'motion') {
    s.title = 'Camera moves';
    const start: CameraKey = { ...key(32, 6), orbit: -12, elevation: 9, pan: -9, tilt: 5, curve: 'smooth' };
    s.shots = [
      {
        ...s.shots[0],
        name: 'Reveal',
        mode: 'manual',
        frameCount: length(5),
        start,
        keys: [
          {
            frame: length(1.5),
            key: { ...start, mm: 38, pan: -5, d: 5.1, truck: 0.3, pedestal: 0.14, tilt: 3 },
          },
          {
            frame: length(3),
            key: { ...start, mm: 45, pan: 1, d: 4.4, truck: 0.18, pedestal: 0.28, tilt: 1, orbit: 2 },
          },
        ],
        end: { ...start, mm: 60, pan: -2, tilt: 2, d: 3.6, orbit: 17, elevation: 5 },
      },
    ];
    return s;
  }
  if (kind !== 'story') return s;
  const add = (
    shape: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: number,
  ) =>
    s.extras.push({
      shape,
      x: x - 3,
      y,
      z: 3.835 + z,
      w,
      h,
      d,
      color,
      group: 1,
      dx: 6,
      dy: 0,
      dz: 0,
      yaw: 0,
    });
  add(0, 0, 0.16, 0, 1.06, 0.5, 0.46, 0xe45238);
  add(0, 0, 0.665, 0, 1.14, 0.07, 0.51, 0xffbd68);
  add(0, -0.509, 0.741, 0, 0.045, 0.47, 0.047, 0x4e3541);
  for (const x of [-0.394, 0.394])
    for (const z of [-0.16, 0.16]) add(2, x, 0.009, z, 0.186, 0.186, 0.186, 0x273544);
  for (const x of [-0.183, 0.185]) add(1, x, 0.7, 0, 0.33, 0.208, 0.33, 0x356176);
  const [a, b, c] = s.shots;
  a.mode = 'manual';
  a.smooth = 'linear';
  a.name = 'Wide';
  a.action = 'รถเข็นเคลื่อนผ่านหน้าโรงหนัง';
  Object.assign(a.start, { mm: 29, d: 7.3, orbit: -15, elevation: 15, pan: -3, tilt: 4.5, fstop: 8 });
  a.end = { ...a.start, d: 6, orbit: -7, pan: -5, tilt: 3 };
  b.mode = 'manual';
  b.smooth = 'linear';
  b.subject = 'moving';
  b.frameCount = length(2.5);
  b.name = 'Tracking';
  b.action = 'ตามรถเข็น';
  Object.assign(b.start, { mm: 40, d: 2.85, orbit: 20, elevation: 7, tilt: 3, fstop: 2.8 });
  b.end = { ...b.start, d: 2.7, orbit: 5, elevation: 10, tilt: 2.2 };
  c.mode = 'dolly';
  c.frameCount = length(3.5);
  c.subject = 'actor';
  c.name = 'Dolly';
  c.action = 'กลับมาที่มะลิ';
  Object.assign(c.start, { mm: 50, d: 4.2, orbit: 5, elevation: 0, pan: 5, tilt: -6, fstop: 2.8 });
  c.end = { ...c.start, d: 2.4, pan: 3, tilt: -3 };
  s.prop.z = 3.07;
  return s;
}

export function arrangeShots(s: CameraScene, index: number, action: 'add' | 'duplicate' | 'remove' | number) {
  const shots = [...s.shots],
    k = shots[index];
  if (!k) throw Error('Select a shot first.');
  let selected = index;
  if (action === 'add' || action === 'duplicate') {
    if (shots.length >= MAX_CAMERA_SHOTS) throw Error('Start another scene to add more shots.');
    const id = createLocalId(),
      end = solveEnd(k);
    // A duplicate keeps the entire move. A new cut inherits only the solved pose.
    const start = editableKey(end);
    delete start.curve;
    const inserted: CameraShot =
      action === 'duplicate'
        ? { ...structuredClone(k), id, name: (shotTitle(k, index) + ' copy').slice(0, 80) }
        : {
            subject: k.subject,
            ...(k.targetId && {targetId:k.targetId}),
            ...(k.targetIndex !== undefined && { targetIndex: k.targetIndex }),
            ...(k.aimLock && { aimLock: { ...k.aimLock } }),
            ...(k.fixedPivot && { fixedPivot: k.fixedPivot }),
            smooth: k.smooth,
            id,
            name: '',
            action: '',
            mode: 'manual',
            start,
            end: { ...start },
            frameCount: Math.round(3 * fpsExact(s.fps)),
          };
    selected = index + 1;
    shots.splice(selected, 0, inserted);
  } else if (action === 'remove') {
    if (shots.length === 1) throw Error('Keep at least one shot.');
    shots.splice(index, 1);
    selected = Math.min(index, shots.length - 1);
  } else {
    if (!Number.isInteger(action) || action < 0 || action >= shots.length)
      throw Error('Invalid shot position.');
    shots.splice(index, 1);
    shots.splice(action, 0, k);
    selected = action;
  }
  const scene = typeof action === 'number' ? { ...s, shots } : alignPositionKeys({ ...s, shots });
  return { scene, frame: startAt(scene, selected) };
}
export function removePrimitive(s: CameraScene, index: number) {
  if (!s.extras[index]) return s;
  const extras = s.extras.filter((_, i) => i !== index);
  const shots = s.shots.map((k): CameraShot => {
    let next = k;
    if (k.subject === 'moving') {
      const tracked = targetIndex(s, k);
      if (tracked === index) next = { ...k, subject: 'prop', targetId: undefined, targetIndex: undefined };
      else if (tracked > index) next = { ...k, targetIndex: tracked - 1 };
    }
    if (k.aimLock?.subject === 'moving') {
      const locked = targetIndex(s, k.aimLock);
      if (locked === index) next = { ...next, aimLock: undefined };
      else if (locked > index && k.aimLock.targetIndex !== undefined)
        next = { ...next, aimLock: { ...k.aimLock, targetIndex: locked - 1 } };
    }
    return next;
  });
  return { ...s, extras, shots };
}
export function validateCameraScene(s: CameraScene, portable = false) {
  const ok = (value: unknown) => {
    if (!value) throw Error('Invalid Camera Lab scene. Check the shots, camera keys and object dimensions.');
  };
  const num = (x: number, min: number, max: number) => Number.isFinite(x) && x >= min && x <= max;
  const id = (x: string) => typeof x === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(x);
  const text = (x: string, n: number) => typeof x === 'string' && x.length <= n && !/[\r\n\0]/.test(x);
  ok(
    s &&
      id(s.id) &&
      text(s.title, 100) &&
      text(s.actor, 60) &&
      ['cinema', 'empty'].includes(s.set) &&
      typeof s.night === 'boolean',
  );
  ok((s.place === undefined || text(s.place, 100)) && (s.idea === undefined || text(s.idea, 500)));
  ok(
    SUPPORTED_FPS.includes(s.fps) &&
      !projectFormatError(s) &&
      (s.dropFrame === undefined || typeof s.dropFrame === 'boolean'),
  );
  ok(validTrack(s.actorMotion) && validTrack(s.propMotion) && validTrack(s.posterMotion));
  ok(validControl(s.actorControl,true,true) && validControl(s.propControl,false,true) &&
    validControl(s.posterControl,false,true));
  ok(gates.includes(s.gate) && num(s.ax, -2.7, 2.7) && num(s.az, 1, 3.92) && num(s.px, -5, 5));
  const p = s.prop;
  ok(
    p &&
      typeof p.type === 'string' &&
      Object.hasOwn(types, p.type) &&
      num(p.height, 0.25, 2.7) &&
      num(p.x, -2.4, 2.4) &&
      num(p.z, 1.15, 3.9) &&
      num(p.yaw, -180, 180),
  );
  if (p.type === 'glb' || s.glbUrl !== undefined || s.glbDims !== undefined) {
    ok(
      portable ||
        (typeof s.glbUrl === 'string' &&
          /^\/(?:projects\/[\w-]+\/)?library\/reference-[0-9a-f]{64}\.glb$/.test(s.glbUrl)),
    );
    const dims = s.glbDims;
    ok(
      Array.isArray(dims) &&
        dims.length === 3 &&
        dims.every((n) => num(n, 0, 1e9)) &&
        dims[1] >= 1e-6 &&
        Math.hypot(...dims) / dims[1] <= 28.00001,
    );
  }
  ok(Array.isArray(s.extras) && s.extras.length <= 48);
  const ids=s.extras.map(o=>o?.id).filter(Boolean);
  ok(new Set(ids).size===ids.length && (s.guideLabels===undefined||typeof s.guideLabels==='boolean') && (s.planLabels===undefined||typeof s.planLabels==='boolean') &&
    (s.posterItemId===undefined||typeof s.posterItemId==='string'&&/^[\w-]{1,100}$/.test(s.posterItemId)) &&
    (s.posterRole===undefined||designRoles.includes(s.posterRole)));
  for (const [i,b] of s.extras.entries())
    ok(
      b && validateCasting(b,portable) && validTrack(b.motion) && validControl(b.control,personAt(s,i),false) &&
        [0, 1, 2, 3, 4].includes(b.shape) &&
        num(b.x, -10, 10) &&
        num(b.y, 0, 6) &&
        num(b.z, -5, 14) &&
        [b.w, b.h, b.d].every((x) => num(x, 0.01, 8)) &&
        Number.isInteger(b.group ?? 0) &&
        num(b.group ?? 0, 0, 48) &&
        num(b.yaw, -180, 180) &&
        Number.isInteger(b.color) &&
        num(b.color, 0, 0xffffff) &&
        num(b.dx, -10, 10) &&
        num(b.dy, -6, 6) &&
        num(b.dz, -10, 10) &&
        b.y + b.dy >= -0.0001,
    );
  const key = (v: CameraKey) =>
    v &&
    num(v.mm, 14, 135) &&
    num(v.d, 0.4, 20) &&
    num(v.orbit, -360, 360) &&
    num(v.elevation, -89, 89) &&
    num(v.pan, -360, 360) &&
    num(v.tilt, -90, 90) &&
    num(v.roll, -360, 360) &&
    (v.truck === undefined || num(v.truck, -20, 20)) &&
    (v.pedestal === undefined || num(v.pedestal, -20, 20)) &&
    (v.railDepth === undefined || num(v.railDepth, -40, 40)) &&
    (v.aimDistance === undefined || num(v.aimDistance, .05, 100)) &&
    (v.curve === undefined || (typeof v.curve === 'string' && Object.hasOwn(cameraCurves, v.curve))) &&
    ['target', 'manual', 'prop', 'actor', 'sign'].includes(v.focus) &&
    num(v.focusM, 0.2, 30) &&
    num(v.fstop, 1.4, 16);
  const target = (v: CameraTarget, legacy: boolean) => {
    if (!v || typeof v.subject !== 'string' || !Object.hasOwn(subjects, v.subject)) return false;
    if (v.subject !== 'moving') return v.targetId === undefined && v.targetIndex === undefined;
    if (v.targetId !== undefined && !ids.includes(v.targetId)) return false;
    if (v.targetIndex === undefined) return v.targetId !== undefined || (legacy && s.extras.length > 0);
    return Number.isInteger(v.targetIndex) && num(v.targetIndex, 0, s.extras.length - 1) &&
      (v.targetId === undefined || s.extras[v.targetIndex].id === v.targetId);
  };
  ok(Array.isArray(s.shots) && s.shots.length > 0 && s.shots.length <= MAX_CAMERA_SHOTS);
  const seen = new Set<string>();
  for (const k of s.shots) {
    ok(
      k &&
        id(k.id) &&
        !seen.has(k.id) &&
        text(k.name, 80) &&
        text(k.action, 300) &&
        typeof k.mode === 'string' &&
        Object.hasOwn(modes, k.mode) &&
        target(k, true) && (k.fixedPivot===undefined||validXYZ(k.fixedPivot)) &&
        (k.aimLock === undefined || (
          target(k.aimLock, false) &&
          ['left', 'center', 'right'].includes(k.aimLock.anchor) &&
          (k.aimLock.subject !== 'sign' || s.set === 'cinema')
        )) &&
        ['ease', 'linear'].includes(k.smooth) &&
        Number.isInteger(k.frameCount) &&
        num(k.frameCount, 2, Math.round(60 * fpsExact(s.fps))) &&
        key(k.start) &&
        key(k.end),
    );
    if (k.keys !== undefined) {
      ok(Array.isArray(k.keys) && k.keys.length <= k.frameCount - 2);
      let previous = 0;
      for (const point of k.keys) {
        ok(
          point &&
            Number.isInteger(point.frame) &&
            point.frame > previous &&
            point.frame < k.frameCount - 1 &&
            key(point.key),
        );
        previous = point.frame;
      }
    }
    seen.add(k.id);
  }
  ok(startAt(s) <= 14400 * s.fps);
}
export function validateWorkshop(w: Workshop) {
  if (
    !w ||
    w.version !== 1 ||
    !Array.isArray(w.scenes) ||
    !w.scenes.length ||
    w.scenes.length > MAX_WORKSHOP_SCENES ||
    new Set(w.scenes.map((s) => s?.id)).size !== w.scenes.length ||
    !w.scenes.some((s) => s?.id === w.activeId)
  )
    throw Error('Invalid Workshop scene list.');
  validateSavedPresets(w);
  for (const s of w.scenes) validateCameraScene(s);
}
