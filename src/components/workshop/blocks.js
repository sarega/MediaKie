import { partList } from './setPieces.js';
import { ACTOR,poseAt } from '../../models/objectTransform';
// Renderer-neutral dimensions are full extents in metres. Origin of each primitive is its centre.
export const shapes = ['box', 'cylinder', 'ball', 'cone', 'panel'];
export const shapeNames = ['Box', 'Cylinder', 'Sphere', 'Cone', 'Panel'];
export const palette = [0x2dc8bc, 0xf69048, 0xffc063, 0x7e99ff, 0xeb6661, 0x7294a4, 0xe4e4d7, 0x263747];
export function addShape(shape, index = 0) {
  const [w, h, d] = [
    [1, 0.8, 0.75],
    [0.54, 1.2, 0.54],
    [0.5, 0.5, 0.5],
    [0.61, 0.9, 0.61],
    [1.85, 2.1, 0.09],
  ][shape];
  return {
    shape,
    x: 1.3 - (index % 6) * 0.43,
    z: 2.7 - (index % 3) * 0.4,
    y: 0,
    w,
    h,
    d,
    yaw: 0,
    color: palette[index % palette.length],
    dx: 0,
    dy: 0,
    dz: 0,
  };
}
const pi = Math.PI;
const flat = [0, 0, 0];
export function blocks(s,u=0,neutral=false) {
  const data = [];
  let role = 0;
  const add = (kind, color, x, y, z, w, h, d, rot = flat, travel = flat) =>
    data.push({ kind, role, color, p: [x, y, z], size: [w, h, d], rot, travel });
  const box = (...a) => add(0, ...a);
  const ball = (...a) => add(2, ...a);
  const tube = (...a) => add(1, ...a);
  // Simple studio. Grid is spaced at one metre for judging camera and prop distances.
  box(0x708493, 0, -0.08, 3, 60, 0.16, 54);
  for (let i = -12; i <= 12; i++) {
    box(0x8b9eac, i, 0.001, 3, 0.014, 0.002, 26);
    box(0x8b9eac, 0, 0.001, i, 26, 0.002, 0.014);
  }
  role = 1;
  const wall = 0x34545b,
    trim = 0x59838a;
  if (s.set === 'cinema') {
    box(wall, 0, 2.85, -0.32, 9, 5.7, 1);
    box(0x8c4e42, 0, 3.15, 0.8, 9, 0.56, 1.55);
    box(0xf8c177, 0, 3.17, 1.58, 8.89, 0.22, 0.04);
    for (const x of [-4.15, -2.95, -0.36, 2.29, 4.11]) box(trim, x, 1.4, 0.31, 0.2, 2.8, 0.28);
    for (const x of [-2.25, -1.1]) {
      box(0x94543d, x, 1.27, 0.3, 1.1, 2.54, 0.24);
      box(0x414355, x, 1.56, 0.433, 0.84, 1.31, 0.04);
      box(0xffc787, x + (x < -2 ? 0.37 : -0.37), 1.05, 0.47, 0.045, 0.34, 0.05);
    }
    const signStart = data.length;
    box(0x26343c, s.px, 1.56, 0.331, 2.11, 1.56, 0.29);
    box(0xedc16a, s.px, 1.56, 0.49, 1.99, 1.425, 0.05);
    box(0x36797f, s.px, 1.56, 0.523, 1.86, 1.3, 0.03);
    data.at(-1).poster = true;
    tube(0xffd489, s.px + 0.42, 1.697, 0.547, 0.58, 0.016, 0.58, [pi / 2, 0, 0]);
    data.at(-1).decoration = true;
    for (let j = signStart; j < data.length; j++) data[j].sign = true;
    box(0x9f4f37, 3.14, 1.08, 0.5, 1.25, 2.16, 0.89);
    box(0x192631, 3.14, 1.51, 0.957, 1.04, 0.91, 0.03);
    box(0xd89150, 3.14, 1.06, 1, 1.36, 0.065, 0.38);
    for (let i = 0; i < 8; i++) {
      const x = (i < 4 ? 1 : -1) * (6.16 + 3.08 * (i % 4));
      box(i % 2 ? 0x3b525e : 0x48646a, x, 2.05, -1, 3, 4.1, 2.18);
    }
  }
  role = 4;
  // A mannequin is enough to check height, eyeline and occlusions.
  const { ax, az } = s,
    dir = neutral ? 0 : Math.atan2(s.prop.x - ax, s.prop.z - az),
    body = [0, dir, 0];
  const bodyAt = (kind, c, x, y, z, w, h, d, r = 0) =>
    add(
      kind,
      c,
      ax + x * Math.cos(dir) + z * Math.sin(dir),
      y,
      az + z * Math.cos(dir) - x * Math.sin(dir),
      w,
      h,
      d,
      [0, dir, r],
    );
  const pose=poseAt(s,ACTOR,u);
  if(pose!=='stand'){
    for(const p of partList({w:.59,h:1.73,d:.36,color:0xffab35,kit:'woman'},pose)){
      add(p.kind,p.color,ax+p.x,p.y,az+p.z,p.w,p.h,p.d,[p.pitch,0,p.roll]);
    }
  }else{
  for (const n of [-1, 1]) {
    bodyAt(1, 0x233245, n * 0.102, 0.448, 0.01, 0.143, 0.791, 0.143);
    bodyAt(0, 0x192939, n * 0.102, 0.055, 0.052, 0.157, 0.11, 0.248);
    bodyAt(1, 0xffaf3f, n * 0.246, 1.108, 0.012, 0.115, 0.537, 0.115, n * 0.15);
    bodyAt(2, 0xd09868, n * 0.283, 0.801, 0.037, 0.104, 0.146, 0.104);
  }
  box(0xffab35, ax, 1.094, az, 0.395, 0.632, 0.263, body);
  tube(0xb94d39, ax, 1.407, az, 0.304, 0.1, 0.304);
  bodyAt(2, 0xf4c18c, 0, 1.56, 0, 0.227, 0.294, 0.249);
  bodyAt(2, 0x232638, 0, 1.656, -0.022, 0.251, 0.172, 0.266);
  bodyAt(2, 0x232638, 0.04, 1.68, -0.134, 0.134, 0.132, 0.123);
  bodyAt(0, 0xd8996b, 0, 1.563, 0.124, 0.041, 0.055, 0.052);
  for (const side of [-1, 1]) bodyAt(2, 0x242638, side * 0.045, 1.58, 0.116, 0.023, 0.023, 0.018);
  }
  role = 2;
  const p = neutral ? {...s.prop,yaw:0} : s.prop,
    co = Math.cos((p.yaw * pi) / 180),
    si = Math.sin((p.yaw * pi) / 180),
    ratio = p.height / 1.52;
  const part = (kind, col, x, y, z, w, h, d, pitch = 0) =>
    add(
      kind,
      col,
      p.x + (x * co + z * si) * ratio,
      y * ratio,
      p.z + (z * co - x * si) * ratio,
      w * ratio,
      h * ratio,
      d * ratio,
      [pitch, (p.yaw * pi) / 180, 0],
    );
  const dark = 0x1e3442,
    cream = 0xffd490,
    coral = 0xe45936;
  if (p.type === 'projector') {
    // The recognisable silhouette fits in a few boxes and cylinders.
    part(0, dark, 0, 0.348, 0, 0.6, 0.696, 0.31);
    part(0, 0xab6942, 0, 0.711, 0, 0.791, 0.081, 0.471);
    part(0, 0x193c49, 0, 0.812, 0, 0.568, 0.122, 0.323);
    part(0, 0x27aaa1, -0.033, 0.98, 0, 0.51, 0.293, 0.253);
    part(0, dark, 0.277, 1.024, 0, 0.22, 0.158, 0.163);
    for (const side of [-1, 1]) {
      part(0, dark, side * 0.202, 1.165, 0, 0.034, 0.277, 0.037);
      part(1, coral, side * 0.202, 1.338, 0.04, 0.364, 0.105, 0.364, pi / 2);
      part(1, cream, side * 0.202, 1.338, 0.103, 0.108, 0.033, 0.108, pi / 2);
    }
    part(1, cream, -0.102, 0.99, 0.135, 0.118, 0.033, 0.118, pi / 2);
  } else if (p.type === 'bench') {
    for (const side of [-1, 1]) part(0, dark, side * 1.18, 0.385, 0, 0.094, 0.77, 0.77);
    part(0, 0xbe7044, 0, 0.798, 0, 3.04, 0.1, 0.86);
    part(0, 0xbe7044, 0, 1.17, -0.401, 3.04, 0.7, 0.085);
  } else if (p.type === 'case') {
    part(0, 0xb55f3c, 0, 0.622, 0, 2.01, 1.244, 0.712);
    part(0, 0x333a42, 0, 1.38, 0, 0.731, 0.28, 0.131);
  } else {
    const kind = { box: 0, cylinder: 1, ball: 2, cone: 3, glb: 0 }[p.type];
    const w = p.type === 'glb' && s.glbDims ? (p.height * s.glbDims[0]) / s.glbDims[1] : p.height;
    const d = p.type === 'glb' && s.glbDims ? (p.height * s.glbDims[2]) / s.glbDims[1] : p.height;
    add(kind, 0xef7247, p.x, p.height / 2, p.z, Math.max(w, 0.01), p.height, Math.max(d, 0.01), [
      0,
      (p.yaw * pi) / 180,
      0,
    ]);
  }
  s.extras.forEach((v, i) => {
    role = 8;
    const yaw = neutral ? 0 : v.yaw*pi/180, co = Math.cos(yaw), si = Math.sin(yaw);
    for (const p of partList(v,poseAt(s,i,u))) {
      add(p.kind,p.color,v.x+p.x*co+p.z*si,v.y+p.y,v.z+p.z*co-p.x*si,p.w,p.h,p.d,
        [p.pitch,yaw,p.roll],[v.dx,v.dy,v.dz]);
      data.at(-1).extra=i;
    }
  });
  return data;
}
