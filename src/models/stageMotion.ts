import type { CameraScene, Primitive } from './cameraLab';
import { ACTOR, MAIN_PROP, POSTER, alignControlKeys, controlOf, faceEye, restHeight, rotationAt } from './objectTransform';
export { ACTOR, MAIN_PROP, POSTER } from './objectTransform';

// Shared by the plan, camera solver, picking, real-time monitor and exports.
// Coordinates are metres, Y up. Object keys are displacements from the
// original staging and linear travel so the existing placement controls can
// still move a whole path. Scene time runs continuously across camera cuts.
export const stageLimit = 60;
export type XYZ = [number, number, number];
export type PositionKey = { u: number; offset: XYZ; vertical?: 'rise' | 'fall' };
export type PositionTrack = PositionKey[];
const zero = (): XYZ => [0, 0, 0];
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const axes = [0, 1, 2] as const;
const add = (a: XYZ, b: XYZ): XYZ => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const validXYZ = (v: unknown, limit = 100): v is XYZ =>
  Array.isArray(v) && v.length === 3 && v.every((n) => Number.isFinite(n) && Math.abs(n) <= limit);
export function validTrack(track: PositionTrack | undefined) {
  return (
    track === undefined ||
    (Array.isArray(track) &&
      track.length <= 4096 &&
      track.every(
        (key, i) =>
          key &&
          Number.isFinite(key.u) &&
          key.u >= 0 &&
          key.u <= 1 &&
          (!i || key.u > track[i - 1].u) &&
          validXYZ(key.offset, 90) &&
          (key.vertical === undefined || key.vertical === 'rise' || key.vertical === 'fall') &&
          Object.keys(key).every((field) => ['u','offset','vertical'].includes(field)),
      ))
  );
}

export function motionOf(s: CameraScene, index: number): PositionTrack | undefined {
  return index === ACTOR
    ? s.actorMotion
    : index === MAIN_PROP
      ? s.propMotion
      : index === POSTER
        ? s.posterMotion
        : s.extras[index]?.motion;
}
export function offsetAt(track: PositionTrack | undefined, u: number, dy = 0): XYZ {
  if (!track?.length) return zero();
  if (u <= track[0].u) return track[0].offset;
  if (u >= track.at(-1).u) return track.at(-1).offset;
  let lo = 0,
    hi = track.length - 1;
  while (hi - lo > 1) {
    const mid = (hi + lo) >>> 1;
    if (track[mid].u <= u) lo = mid;
    else hi = mid;
  }
  const a = track[lo],
    b = track[hi],
    t = (u - a.u) / (b.u - a.u);
  const result = axes.map((i) => a.offset[i] + t * (b.offset[i] - a.offset[i])) as XYZ;
  if (a.vertical) {
    const height = b.offset[1] - a.offset[1] + (b.u-a.u)*dy;
    result[1] += height * t * (1-t) * (a.vertical === 'rise' ? 1 : -1);
  }
  return result;
}

export function extraAt(p: Primitive, u: number): XYZ {
  const [x, y, z] = offsetAt(p.motion, u, p.dy);
  return [p.x + p.dx * u + x, Math.max(0, p.y + p.dy * u + y), p.z + p.dz * u + z];
}
export function positionAt(s: CameraScene, index: number, u: number): XYZ {
  if (index >= 0) return extraAt(s.extras[index], u);
  const base: XYZ =
    index === ACTOR ? [s.ax, 0, s.az] : index === MAIN_PROP ? [s.prop.x, 0, s.prop.z] : [s.px, 1.565, 0.533];
  const p = add(base, offsetAt(motionOf(s, index), u));
  p[1] = Math.max(0, p[1]);
  return p;
}

// Side and front handles sit at the visual centre. Save ordinary floor-based
// coordinates, so swapping an asset or changing its height keeps its feet put.
export const centreHeight = (s: CameraScene, index: number,u=0) =>
  index === POSTER ? 0 : restHeight(s,index,u);
export function centreAt(s: CameraScene, index: number, u: number): XYZ {
  const point = positionAt(s, index, u);
  point[1] += centreHeight(s, index,u);
  return point;
}
export function baseAt(s: CameraScene,index: number,u: number): XYZ {
  const p=positionAt(s,index,u);
  if(index===POSTER)p[1]=Math.max(0,p[1]-restHeight(s,index,u));
  return p;
}
export function objectAngles(s: CameraScene,index: number,u: number,eye: number[]) {
  const r=rotationAt(s,index,u);
  return controlOf(s,index)?.faceCamera ? faceEye(r,positionAt(s,index,u),eye) : r;
}
const groupOf = (s: CameraScene, index: number) => {
  const group = s.extras[index]?.group;
  return group ? s.extras.flatMap((p, j) => (p.group === group ? [j] : [])) : [index];
};
const endFrame = (s: CameraScene) => s.shots.reduce((n, k) => n + k.frameCount, 0) - 1;
export function positionFrames(s: CameraScene, index: number): number[] {
  const end = endFrame(s);
  return [...new Set((motionOf(s, index) ?? []).map((p) => Math.round(p.u * end)))];
}
function replaceTracks(s: CameraScene, indices: number[], fn: (index: number) => PositionTrack): CameraScene {
  const result = { ...s };
  if (indices.some((i) => i >= 0)) result.extras = s.extras.slice();
  for (const j of indices) {
    const track = fn(j);
    if (j < 0) {
      const field = j === ACTOR ? 'actorMotion' : j === MAIN_PROP ? 'propMotion' : 'posterMotion';
      if (track.length) result[field] = track;
      else delete result[field];
    } else {
      const item = (result.extras[j] = { ...s.extras[j] });
      if (track.length) item.motion = track;
      else delete item.motion;
    }
  }
  return result;
}
export function putPosition(s: CameraScene, index: number, frame: number, point: XYZ, force = false): CameraScene {
  const end = endFrame(s);
  if (
    !Number.isInteger(frame) ||
    frame < 0 ||
    frame > end ||
    !validXYZ(point) ||
    !Number.isInteger(index) ||
    index < POSTER ||
    index >= s.extras.length
  )
    return s;
  const u = frame / end,
    indices = groupOf(s, index);
  const original = centreAt(s, index, u);
  const items = indices.map((j) => positionAt(s, j, u));
  const delta = axes.map((i) => {
    const low = i === 1 ? 0 : -stageLimit, high = stageLimit;
    return clamp(
      point[i] - original[i],
      Math.max(...items.map((p) => low - p[i])),
      Math.min(...items.map((p) => high - p[i])),
    );
  }) as XYZ;
  if (!force && delta.every((n) => Math.abs(n) < 1e-7)) return s;
  const tracks = indices.map((j) => motionOf(s, j) ?? []);
  if (tracks.some((t) => t.length >= 4096 && !t.some((p) => Math.round(p.u * end) === frame))) return s;
  return replaceTracks(s, indices, (j) => {
    const old = motionOf(s, j) ?? [];
    const p = s.extras[j];
    const next = old.filter((key) => Math.round(key.u * end) !== frame);
    // A first drag in the middle/end must not rewrite the start. Preserve a
    // pre-existing moving preset's far endpoint when inserting an interior key.
    if (!old.length) {
      if (frame > 0) next.push({ u: 0, offset: zero() });
      if (frame < end && p && (p.dx || p.dy || p.dz)) next.push({ u: 1, offset: zero() });
    }
    const offset = add(offsetAt(old, u,p?.dy), delta);
    const vertical=old.find(key=>Math.round(key.u*end)===frame)?.vertical;
    next.push({ u, offset, ...(vertical && {vertical}) });
    return next.sort((a, b) => a.u - b.u);
  });
}
export function removePosition(s: CameraScene, index: number, frame: number) {
  const end = endFrame(s);
  if (!positionFrames(s, index).includes(frame)) return s;
  return replaceTracks(s, groupOf(s, index), (j) =>
    (motionOf(s, j) ?? []).filter((k) => Math.round(k.u * end) !== frame),
  );
}
function shiftKey(p: Primitive | undefined, key: PositionKey, u: number): PositionKey {
  if (key.u === u) return key;
  const dt = key.u - u;
  // Subtract linear movement at the new time, so the spatial handle stays put.
  const offset = p ? add(key.offset, [p.dx * dt, p.dy * dt, p.dz * dt]) : key.offset;
  return { ...key,u,offset };
}

// Camera and object keys both need to land on whole frames after a duration
// change. Keep the original subframes if there are more poses than frames,
// so extending the scene later can recover all of them.
export function alignPositionKeys(s: CameraScene): CameraScene {
  s = alignControlKeys(s);
  const end = endFrame(s);
  const indices = [ACTOR, MAIN_PROP, POSTER, ...s.extras.map((_, j) => j)].filter((j) => motionOf(s, j)?.length);
  if (!indices.length) return s;
  return replaceTracks(s, indices, (j) => {
    const track = motionOf(s, j);
    if (track.length > end + 1) return track;
    let previous = -1;
    const next = track.map((key, i) => {
      const frame = clamp(Math.round(key.u * end), previous + 1, end - (track.length - i - 1));
      previous = frame;
      return shiftKey(s.extras[j], key, frame / end);
    });
    return validTrack(next) ? next : track;
  });
}

export function retimePosition(s: CameraScene, index: number, from: number, to: number) {
  const end = endFrame(s),
    indices = groupOf(s, index);
  if (
    !Number.isInteger(to) ||
    to < 0 ||
    to > end ||
    !positionFrames(s, index).includes(from) ||
    indices.some((j) => positionFrames(s, j).includes(to))
  )
    return s;
  const next = replaceTracks(s, indices, (j) =>
    (motionOf(s, j) ?? [])
      .map((k) => (Math.round(k.u * end) === from ? shiftKey(s.extras[j], k, to / end) : k))
      .sort((a, b) => a.u - b.u),
  );
  return indices.every((j) => validTrack(motionOf(next, j))) ? next : s;
}

// Inspector and director operations refer to clearance above the floor.
// Viewport handles and Plan use the visual centre of the same object.
export function putBase(s: CameraScene,index: number,frame: number,base: XYZ,force=false) {
  const centre: XYZ = [...base];
  centre[1] += restHeight(s,index,frame/endFrame(s));
  return putPosition(s,index,frame,centre,force);
}
export function groundObject(s: CameraScene,index: number,frame: number) {
  const u=frame/endFrame(s), p=baseAt(s,index,u);
  // A linked set lands together, at its lowest member (e.g. the wheels).
  p[1]-=Math.min(...groupOf(s,index).map(j=>baseAt(s,j,u)[1]));
  return putBase(s,index,frame,p,true);
}
export function verticalAction(s: CameraScene,index: number,frame: number,kind: 'jump'|'fall',
  height: number,duration: number) {
  const last=endFrame(s), to=frame+duration, mid=frame+Math.round(duration/2);
  const jump=kind==='jump';
  const indices=groupOf(s,index);
  if (!Number.isInteger(frame) || frame<0 || !Number.isInteger(duration) || duration<(jump?2:1) || to>last ||
    !Number.isFinite(height) || height<=0 || height>stageLimit ||
    indices.some(j=>positionFrames(s,j).some(f=>f>frame && f<to))) return s;
  const at=baseAt(s,index,frame/last), land=baseAt(s,index,to/last);
  const low=(f:number)=>Math.min(...indices.map(j=>baseAt(s,j,f/last)[1]));
  if (!jump && low(frame)<1e-7) at[1]+=height;
  const apex=baseAt(s,index,mid/last);
  apex[1]=at[1]+height;
  if (!jump) land[1]-=low(to);
  const keys: [number,XYZ,PositionKey['vertical']][]=[[frame,at,jump?'rise':'fall']];
  if (jump) keys.push([mid,apex,'fall']);
  keys.push([to,land,undefined]);
  let result=s;
  for (const [f,p,vertical] of keys) {
    if (p[1]>stageLimit || indices.some(j=>baseAt(s,j,f/last)[1]+p[1]-baseAt(s,index,f/last)[1]>stageLimit)) return s;
    const next=putBase(result,index,f,p,true);
    if(next===result)return s;
    result=next;
    if (vertical) result=replaceTracks(next,indices,j=>motionOf(next,j).map(k=>
      Math.round(k.u*last)===f?{...k,vertical}:k));
  }
  return result;
}
