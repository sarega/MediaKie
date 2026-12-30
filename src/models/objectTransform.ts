import type { CameraScene } from './cameraLab';
import type { XYZ } from './stageMotion';

// All saved coordinates use metres and Y up. Angles are unwrapped degrees,
// applied in YXZ order. A 360° turn is intentional, even between two keys.
export const MAIN_PROP = -1, ACTOR = -2, POSTER = -3;
export const poses = ['stand', 'sit', 'lie', 'run'] as const;
export type BodyPose = typeof poses[number];
export type ObjectChannel = 'position' | 'rotation' | 'pose';
type Key<T> = { u: number; value: T };
export type ObjectControl = {
  rotation?: Key<XYZ>[];
  pose?: Key<BodyPose>[];
  faceCamera?: boolean;
  hidden?: boolean;
  size?: XYZ; // Built-ins only. Extra objects already own editable w,h,d.
};
const rad = Math.PI / 180;
export const angleLimit = 36000;
export const maxSize = 8;
const end = (s: CameraScene) => s.shots.reduce((n,k) => n + k.frameCount, 0) - 1;
const validVector = (p: unknown, lo: number, hi: number): p is XYZ =>
  Array.isArray(p) && p.length === 3 && p.every(n => Number.isFinite(n) && n >= lo && n <= hi);
export const validSize = (size: unknown): size is XYZ => validVector(size, .01, maxSize);
export const validRotation = (p: unknown): p is XYZ => validVector(p, -angleLimit, angleLimit);
const fields = (o: unknown, names: string[]) => o && typeof o === 'object' && !Array.isArray(o)
  && Object.keys(o).every(k => names.includes(k));
export function validControl(c: ObjectControl | undefined, person: boolean, builtin: boolean) {
  if (c === undefined) return true;
  const track = (keys: Key<unknown>[], valid: (v: any) => boolean) => keys === undefined ||
    (Array.isArray(keys) && keys.length > 0 && keys.length <= 4096 &&
      keys.every((k,i) => fields(k,['u','value']) && Number.isFinite(k.u) && k.u >= 0 && k.u <= 1 &&
        (!i || k.u > keys[i-1].u) && valid(k.value)));
  return fields(c,['rotation','pose','faceCamera','size','hidden']) &&
    (c.size === undefined || builtin && validSize(c.size)) &&
    (c.hidden === undefined || typeof c.hidden === 'boolean') &&
    (c.faceCamera === undefined || typeof c.faceCamera === 'boolean') &&
    track(c.rotation,validRotation) && track(c.pose,p => person && poses.includes(p));
}
const field = (index: number) => index === ACTOR ? 'actorControl' : index === MAIN_PROP ? 'propControl' : 'posterControl';
export const controlOf = (s: CameraScene, index: number): ObjectControl | undefined =>
  index < 0 ? s[field(index)] : s.extras[index]?.control;
export const personAt = (s: CameraScene,index: number) => index === ACTOR ||
  ['man','woman','child','figure','gnm'].includes(s.extras[index]?.kit);
function setControl(s: CameraScene,index: number,patch: ObjectControl): CameraScene {
  const c = {...controlOf(s,index),...patch};
  for (const k of Object.keys(c)) if (c[k] === undefined || c[k] === false) delete c[k];
  const next = {...s};
  if (index < 0) {
    if (Object.keys(c).length) next[field(index)] = c;
    else delete next[field(index)];
  } else {
    next.extras = s.extras.slice();
    const item = next.extras[index] = {...s.extras[index]};
    if (Object.keys(c).length) item.control = c;
    else delete item.control;
  }
  return next;
}
export function naturalSize(s: CameraScene,index: number): XYZ {
  if (index === ACTOR) return [.59,1.73,.36];
  if (index === POSTER) return [2.11,1.56,.37];
  if (index === MAIN_PROP) {
    const {type,height:h} = s.prop;
    const [w,y,d] = (type === 'glb' && s.glbDims) ||
      ({projector:[.791,1.52,.471],bench:[3.04,1.52,.86],case:[2.01,1.52,.712]})[type] || [1,1,1];
    return [Math.max(.01,h*w/y),h,Math.max(.01,h*d/y)];
  }
  const p = s.extras[index];
  return [p.w,p.h,p.shape === 0 || p.shape === 4 ? p.d : p.w];
}
export function sizeOf(s: CameraScene,index: number): XYZ {
  return controlOf(s,index)?.size ?? naturalSize(s,index);
}
export function sizeObject(s: CameraScene,index: number,size: XYZ): CameraScene {
  if (!validSize(size)) return s;
  const [w,h,d] = size;
  if (index < 0) return setControl(s,index,{size:[w,h,d]});
  const extras = s.extras.slice(), p = extras[index];
  extras[index] = {...p,w,h,d:p.shape === 0 || p.shape === 4 ? d : w};
  return {...s,extras};
}
export function scaleObject(s: CameraScene,index: number,factor: number) {
  const size = sizeOf(s,index);
  if (!Number.isFinite(factor) || factor <= 0) return s;
  const by = Math.min(maxSize/Math.max(...size),Math.max(.01/Math.min(...size),factor));
  return sizeObject(s,index,size.map(n => Math.min(maxSize,Math.max(.01,n*by))) as XYZ);
}
function before<T>(keys: Key<T>[], u: number) {
  let l=0, r=keys.length;
  while(l+1 < r) {
    const mid = (l+r) >>> 1;
    if(keys[mid].u <= u + 1e-10) l=mid;
    else r=mid;
  }
  return l;
}
export function poseAt(s: CameraScene,index: number,u: number): BodyPose {
  const keys=controlOf(s,index)?.pose;
  return keys?.length ? keys[before(keys,u)].value : 'stand';
}
export function rotationAt(s: CameraScene,index: number,u: number): XYZ {
  const keys = controlOf(s,index)?.rotation;
  if (!keys?.length) {
    const heading = index === ACTOR ? Math.atan2(s.prop.x-s.ax,s.prop.z-s.az)/rad :
      index === MAIN_PROP ? s.prop.yaw : s.extras[index]?.yaw ?? 0;
    return [0,heading,0];
  }
  const i=before(keys,u), a=keys[i], b=keys[i+1];
  if (!b || u <= a.u) return [...a.value];
  const t=(u-a.u)/(b.u-a.u);
  return a.value.map((v,j) => v+(b.value[j]-v)*t) as XYZ;
}
// A camera straight above the pivot has no azimuth. Keep the previous heading.
export function faceEye(angles: XYZ,point: number[],eye: number[]): XYZ {
  const x=eye[0]-point[0],z=eye[2]-point[2];
  if (Math.hypot(x,z) < 1e-8) return [...angles];
  const yaw=Math.atan2(x,z)/rad;
  const nearest=yaw+360*Math.round((angles[1]-yaw)/360);
  return [angles[0],Math.abs(nearest)>angleLimit?yaw:nearest,angles[2]];
}
export function controlFrames(s: CameraScene,index: number,channel: 'rotation'|'pose') {
  const last=end(s);
  return [...new Set((controlOf(s,index)?.[channel] ?? []).map(k => Math.round(k.u*last)))];
}
export function putControlKey(s: CameraScene,index: number,frame: number,channel:'rotation'|'pose',
  value: XYZ | BodyPose): CameraScene {
  const last=end(s);
  if (!Number.isInteger(frame) || frame<0 || frame>last ||
    (channel==='rotation' ? !validRotation(value) : !personAt(s,index) || !poses.includes(value as BodyPose))) return s;
  const keys: Key<XYZ | BodyPose>[] = (controlOf(s,index)?.[channel] ?? []).filter(k=>Math.round(k.u*last)!==frame);
  if (keys.length >= 4096) return s;
  // Adding an end pose first must never overwrite the unkeyed start.
  if (!controlOf(s,index)?.[channel]?.length && frame>0)
    keys.push({u:0,value:channel==='rotation'?rotationAt(s,index,0):'stand'});
  keys.push({u:frame/last,value});
  keys.sort((a,b)=>a.u-b.u);
  return setControl(s,index,{[channel]:keys});
}
export const visibleObject = (s:CameraScene,index:number) => !controlOf(s,index)?.hidden;
export function showObject(s:CameraScene,index:number,show:boolean) {
  return setControl(s,index,{hidden:!show});
}
export function followCamera(s: CameraScene,index: number,on: boolean) {
  return setControl(s,index,{faceCamera:on});
}
export function moveControlKey(s: CameraScene,index: number,channel:'rotation'|'pose',from: number,to?: number) {
  const last=end(s), frames=controlFrames(s,index,channel);
  if (!frames.includes(from) || (to !== undefined &&
    (!Number.isInteger(to) || to<0 || to>last || frames.includes(to)))) return s;
  const keys: Key<XYZ|BodyPose>[] = controlOf(s,index)[channel];
  const next=keys.flatMap(k=>Math.round(k.u*last)!==from?[k]:to===undefined?[]:[{...k,u:to/last}]);
  return setControl(s,index,{[channel]:next.length?next.sort((a,b)=>a.u-b.u):undefined});
}
export function alignControlKeys(s: CameraScene) {
  let next=s;
  const last=end(s);
  for (const i of [ACTOR,MAIN_PROP,POSTER,...s.extras.map((_,j)=>j)]) {
    const c=controlOf(s,i);
    if (!c) continue;
    for (const channel of ['rotation','pose'] as const) {
      const keys: Key<XYZ|BodyPose>[] = c[channel];
      if (!keys?.length || keys.length>last+1) continue;
      let prev=-1;
      const aligned=keys.map((k,j)=>{
        prev=Math.min(last-(keys.length-j-1),Math.max(prev+1,Math.round(k.u*last)));
        return {...k,u:prev/last};
      });
      next=setControl(next,i,{[channel]:aligned});
    }
  }
  return next;
}
// A posed mannequin retains its standing dimensions in the inspector. The
// projected box, focus and move handles follow the current silhouette instead.
export function poseSize(s: CameraScene,index: number,u: number): XYZ {
  const [w,h,d]=sizeOf(s,index);
  switch(poseAt(s,index,u)) {
    case 'sit': return [w,h*.74,d+h*.255];
    case 'lie': return [w,d,h];
    case 'run': return [w,h*.935,d+h*.44];
    default: return [w,h,d];
  }
}
// YXZ orientation of a local direction. No dependency on the viewport or GPU.
export function orient([x,y,z]: XYZ,rotation: XYZ): XYZ {
  const [a,b,c]=rotation.map(n=>n*rad);
  const rx=x*Math.cos(c)-y*Math.sin(c), ry=x*Math.sin(c)+y*Math.cos(c);
  const py=ry*Math.cos(a)-z*Math.sin(a), pz=ry*Math.sin(a)+z*Math.cos(a);
  return [rx*Math.cos(b)+pz*Math.sin(b),py,pz*Math.cos(b)-rx*Math.sin(b)];
}
export function rotatedSize(size: XYZ,rotation: XYZ): XYZ {
  const x=orient([size[0],0,0],rotation), y=orient([0,size[1],0],rotation), z=orient([0,0,size[2]],rotation);
  return x.map((n,j)=>Math.abs(n)+Math.abs(y[j])+Math.abs(z[j])) as XYZ;
}
export function restHeight(s: CameraScene,index: number,u: number) {
  const size=poseSize(s,index,u);
  const r=rotationAt(s,index,u);
  if (!r[0] && !r[2]) return size[1]/2;
  const kind=index===MAIN_PROP ? s.prop.type : ['box','cylinder','ball','cone'][s.extras[index]?.shape];
  const [a, ,c]=r.map(n=>n*rad);
  const x=Math.sin(c)*Math.cos(a)*size[0],y=Math.cos(c)*Math.cos(a)*size[1],z=-Math.sin(a)*size[2];
  if (kind==='ball') return Math.hypot(x,y,z)/2;
  if (kind==='cylinder') return (Math.hypot(x,z)+Math.abs(y))/2;
  if (kind==='cone') return Math.max(y+Math.hypot(x,z),-y)/2;
  return (Math.abs(x)+Math.abs(y)+Math.abs(z))/2;
}
