import {
  cameraPoints,
  clamp,
  putCameraKey,
  round,
  setCameraMode,
  solveKey,
  type CameraKey,
  type CameraShot,
} from './cameraLab';

// The inspector and graph share precision, limits and rig constraints.
export const cameraChannels = {
  pan: { label: 'Pan', min: -360, max: 360, step: 0.1, unit: '°' },
  tilt: { label: 'Tilt', min: -90, max: 90, step: 0.1, unit: '°' },
  roll: { label: 'Roll', min: -360, max: 360, step: 0.1, unit: '°' },
  mm: { label: 'Lens', min: 14, max: 135, step: 1, unit: 'mm' },
  d: { label: 'Distance to aim', min: 0.4, max: 20, step: 0.01, unit: 'm' },
  truck: { label: 'Truck', min: -20, max: 20, step: 0.01, unit: 'm' },
  pedestal: { label: 'Pedestal', min: -20, max: 20, step: 0.01, unit: 'm' },
  orbit: { label: 'Orbit', min: -360, max: 360, step: 0.1, unit: '°' },
  elevation: { label: 'Elevation', min: -89, max: 89, step: 0.1, unit: '°' },
  fstop: { label: 'Aperture', min: 1.4, max: 16, step: 0.1, unit: 'ƒ' },
} as const;
export type CameraChannel = keyof typeof cameraChannels;

export function channelLocked(k: CameraShot, at: number, field: CameraChannel) {
  if (k.aimLock && (field === 'pan' || field === 'tilt')) return true;
  if (at === 0 || k.mode === 'manual') return false;
  if (field === 'mm') return k.mode === 'dolly';
  if (field === 'd') return k.mode === 'zoom' || k.mode === 'compensate';
  return ['truck', 'pedestal', 'orbit', 'elevation'].includes(field);
}

export function editCameraChannel(k: CameraShot, at: number, field: CameraChannel, value: number) {
  if (!Number.isFinite(value) || channelLocked(k, at, field)) return k;
  const p = cameraPoints(k).find((p) => p.frame === at);
  if (!p) return k;
  const { min, max, step } = cameraChannels[field];
  const next = round(Math.round(clamp(value, min, max) / step) * step, 2);
  if ((p.key[field] ?? 0) === next) return k;
  return putCameraKey(k, at, { ...p.key, [field]: next });
}

// Limit the slope at a key to the harmonic mean of the two adjacent
// velocities. Smooth passes through the key without overshooting a stop,
// even with uneven key spacing or a reversal of direction.
function tangent(left: number, right: number, before: number, after: number) {
  if (left * right <= 0) return 0;
  const a = 2 * after + before,
    b = after + 2 * before;
  return (a + b) / (a / left + b / right);
}
export function cameraSegment(k: CameraShot, time: number) {
  const keys = k.keys ?? [];
  const last = k.frameCount - 1;
  const frame = clamp(time, 0, 1) * last;
  let lo = 0,
    hi = keys.length;
  while (lo < hi) {
    const i = (lo + hi) >>> 1;
    if (keys[i].frame <= frame + 1e-8) lo = i + 1;
    else hi = i;
  }
  const start = keys[lo - 1]?.frame ?? 0;
  const end = keys[lo]?.frame ?? last;
  const span = end - start;
  const t = clamp((frame - start) / span, 0, 1);
  const at = (i: number) => (i < 0 ? k.start : solveKey(k, keys[i]?.key ?? k.end));
  const a = at(lo - 1),
    b = at(lo);
  const curve = a.curve ?? k.smooth;
  const u =
    curve === 'ease'
      ? t * t * (3 - 2 * t)
      : curve === 'in'
        ? t * t
        : curve === 'out'
          ? t * (2 - t)
          : curve === 'hold'
            ? t >= 1
              ? 1
              : 0
            : t;
  const prev = curve === 'smooth' && lo > 0 ? at(lo - 2) : null;
  const next = curve === 'smooth' && lo < keys.length ? at(lo + 1) : null;
  const before = start - (keys[lo - 2]?.frame ?? 0);
  const after = (keys[lo + 1]?.frame ?? last) - end;
  function interpolate(read: (key: CameraKey) => number) {
    if (t <= 0) return read(a);
    if (t >= 1) return read(b);
    const x = read(a),
      y = read(b);
    if (curve !== 'smooth') return clamp(x + (y - x) * u, Math.min(x, y), Math.max(x, y));
    const slope = (y - x) / span;
    const m0 = prev ? tangent((x - read(prev)) / before, slope, before, span) : 0;
    const m1 = next ? tangent(slope, (read(next) - y) / after, span, after) : 0;
    const ease = t * t * (3 - 2 * t);
    return clamp(
      x + (y - x) * ease + t * (1 - t) * span * ((1 - t) * m0 - t * m1),
      Math.min(x, y),
      Math.max(x, y),
    );
  }
  const get = (field: Exclude<keyof CameraKey, 'focus' | 'curve'>) => interpolate((p) => p[field] ?? 0);
  return { a, b, t, curve, start, end, interpolate, get };
}

export const moveNames = {
  panLeft: 'Pan left',
  panRight: 'Pan right',
  tiltUp: 'Tilt up',
  tiltDown: 'Tilt down',
  push: 'Dolly in',
  pull: 'Dolly out',
  left: 'Truck left',
  right: 'Truck right',
  up: 'Pedestal up',
  down: 'Pedestal down',
  craneUp: 'Crane up',
  craneDown: 'Crane down',
  orbitLeft: 'Orbit left',
  orbitRight: 'Orbit right',
  rollLeft: 'Roll left',
  rollRight: 'Roll right',
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  dollyZoom: 'Dolly zoom',
  rack: 'Rack focus',
  still: 'Lock off',
} as const;

// A cue changes just the relevant channels at the next key. The current
// playhead becomes the start of the gesture if it was between keys.
export function applyCameraMove(k: CameraShot, frame: number, pose: CameraKey, move: keyof typeof moveNames) {
  const to = k.keys?.find((p) => p.frame > frame) ?? { frame: k.frameCount - 1, key: k.end };
  if (frame < 0 || frame >= to.frame || !Number.isInteger(frame) || !Object.hasOwn(moveNames, move)) return k;
  if (k.aimLock) {
    if (move === 'panLeft') move = 'orbitLeft';
    if (move === 'panRight') move = 'orbitRight';
    if (move === 'tiltUp') move = 'craneUp';
    if (move === 'tiltDown') move = 'craneDown';
  }
  const needsRail = [
    'left',
    'right',
    'up',
    'down',
    'craneUp',
    'craneDown',
    'orbitLeft',
    'orbitRight',
  ].includes(move);
  const needsDistance = move === 'push' || move === 'pull' || move === 'dollyZoom';
  const needsLens = move === 'zoomIn' || move === 'zoomOut' || move === 'dollyZoom';
  const manual =
    needsRail ||
    (needsDistance && k.mode !== 'dolly') ||
    (needsLens && k.mode !== 'zoom') ||
    move === 'still';
  let shot = manual ? setCameraMode(k, 'manual') : k;
  if (frame > 0 && !k.keys?.some((p) => p.frame === frame)) shot = putCameraKey(shot, frame, pose);
  const b = { ...solveKey(k, to.key) };
  const sign = /Left$|Down$/.test(move) || move === 'left' || move === 'down' ? -1 : 1;
  const offset = (v: number, delta: number, limit: number) =>
    round(clamp(v + sign * delta, -limit, limit), 3);
  switch (move) {
    case 'panLeft':
    case 'panRight':
      b.pan = offset(pose.pan, 15, 360);
      break;
    case 'tiltUp':
    case 'tiltDown':
      b.tilt = offset(pose.tilt, 10, 90);
      break;
    case 'rollLeft':
    case 'rollRight':
      b.roll = offset(pose.roll, 12, 360);
      break;
    case 'orbitLeft':
    case 'orbitRight':
      b.orbit = offset(pose.orbit, 30, 360);
      break;
    case 'left':
    case 'right':
      b.truck = offset(pose.truck ?? 0, 1, 20);
      break;
    case 'up':
    case 'down':
      b.pedestal = offset(pose.pedestal ?? 0, 0.6, 20);
      break;
    case 'craneUp':
    case 'craneDown':
      b.elevation = offset(pose.elevation, 15, 89);
      break;
    case 'push':
    case 'pull':
      b.d = round(clamp(pose.d * (move === 'push' ? 0.7 : 1.4), 0.4, 20), 3);
      break;
    case 'zoomIn':
    case 'zoomOut':
      b.mm = round(clamp(pose.mm * (move === 'zoomIn' ? 1.5 : 0.7), 14, 135));
      break;
    case 'dollyZoom': {
      const factor = pose.d * 1.5 <= 20 && pose.mm * 1.5 <= 135 ? 1.5 : 1 / 1.5;
      const ratio = clamp(factor, Math.max(0.4 / pose.d, 14 / pose.mm), Math.min(20 / pose.d, 135 / pose.mm));
      b.d = pose.d * ratio;
      b.mm = pose.mm * ratio;
      break;
    }
    case 'rack':
      b.focus =
        pose.focus === 'actor' || (pose.focus === 'target' && (k.aimLock ?? k).subject === 'actor') ? 'prop' : 'actor';
      break;
    case 'still': {
      const frozen = { ...pose };
      if (to.key.curve) frozen.curve = to.key.curve;
      else delete frozen.curve;
      return putCameraKey(shot, to.frame, frozen);
    }
  }
  return putCameraKey(shot, to.frame, b);
}
