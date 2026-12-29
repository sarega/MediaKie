import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import body from './actor.json';

const materials = new Map();
export function mat(color, lit = true) {
  if (color?.isMaterial) return color;
  const key = String(color) + '_' + lit;
  if (!materials.has(key))
    materials.set(key, lit ? new T.MeshLambertMaterial({ color }) : new T.MeshBasicMaterial({ color }));
  return materials.get(key);
}
export function put(parent, geo, color, x = 0, y = 0, z = 0) {
  const o = new T.Mesh(geo, mat(color));
  parent.add(o);
  o.position.set(x, y, z);
  return o;
}
export function group(parent, x = 0, y = 0, z = 0) {
  const p = new T.Group();
  parent.add(p);
  p.position.set(x, y, z);
  return p;
}
export function box(p, c, x, y, z, w, h, d, rad = 0) {
  return put(p, rad ? new RoundedBoxGeometry(w, h, d, 2, rad) : new T.BoxGeometry(w, h, d), c, x, y, z);
}
export function oval(p, c, x, y, z, w, h, d, n = 20) {
  const o = put(p, new T.SphereGeometry(1, n, Math.max(9, Math.round(n * 0.75))), c, x, y, z);
  o.scale.set(w, h, d);
  return o;
}
export function pipe(p, c, a, b, r = 0.01, rr = r, n = 12) {
  const A = new T.Vector3(...a),
    B = new T.Vector3(...b),
    v = B.clone().sub(A);
  const m = put(p, new T.CylinderGeometry(rr, r, v.length(), n), c, ...A.lerp(B, 0.5).toArray());
  m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), v.normalize());
  return m;
}
export function curve(p, c, points, r = 0.006) {
  return put(
    p,
    new T.TubeGeometry(new T.CatmullRomCurve3(points.map((pt) => new T.Vector3(...pt))), 18, r, 8, false),
    c,
  );
}
export function combine(root) {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert(),
    sets = new Map();
  root.traverse((m) => {
    if (!m.isMesh) return;
    let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    if (!m.material.map) g.deleteAttribute('uv');
    g.applyMatrix4(inv.clone().multiply(m.matrixWorld));
    const arr = sets.get(m.material) || [];
    arr.push(g);
    sets.set(m.material, arr);
    m.geometry.dispose();
  });
  root.clear();
  for (const [material, arr] of sets) {
    const g = mergeGeometries(arr);
    if (!g) throw Error('Geometry attributes mismatch');
    put(root, g, material);
    for (const a of arr) a.dispose();
  }
}
export function texture(canvas, lit = false) {
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  return lit ? new T.MeshLambertMaterial({ map: tex }) : new T.MeshBasicMaterial({ map: tex });
}
export const vec = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
const unpack = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer;
// Positions and selected surfaces from Google GNM Body v4 preview. Clothing and pose are constructed locally.
function surface(parent, key, color) {
  const { xyz, tri } = body[key],
    g = new T.BufferGeometry();
  const v = Float32Array.from(new Int16Array(unpack(xyz)), (x) => x / 10000);
  g.setAttribute('position', new T.BufferAttribute(v, 3));
  g.setIndex(new T.BufferAttribute(new Uint16Array(unpack(tri)), 1));
  g.computeVertexNormals();
  return put(parent, g, color);
}
function coat(p, color, rows) {
  const coords = [],
    idx = [],
    N = 32;
  for (let i = 0; i < rows.length; i++) {
    const [y, w, d, z] = rows[i];
    for (let j = 0; j < N; j++) {
      const t = (j / N) * 2 * Math.PI,
        k = i * N + j,
        next = i * N + ((j + 1) % N);
      coords.push(Math.cos(t) * w, y, z + Math.sin(t) * d);
      if (i) idx.push(k - N, k, next, next, next - N, k - N);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(coords, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  put(p, g, color);
}
export function makeActor(scene) {
  const root = group(scene),
    j = body.joint,
    lower = group(root),
    upper = group(root, 0, 0.95, 0);
  const clothes = group(upper, 0, -0.95, 0);
  const skin = 0xc88662,
    hair = 0x271f28,
    uniform = 0xf0a744,
    fold = 0xbb622e,
    ink = 0x223343;
  const head = group(upper, 0, 1.504 - 0.95, 0.015),
    face = group(head, 0, -1.504, -0.015);
  surface(face, 'face', skin);
  surface(face, 'eyes', 0xe2c6a7);
  for (const s of [-1, 1]) {
    oval(face, 0x432934, 0.031 * s, 1.604, 0.1266, 0.0062, 0.005, 0.0027);
    oval(face, 0x170f1a, 0.031 * s, 1.604, 0.129, 0.0037, 0.0037, 0.0013);
    oval(face, mat(0xffebbd, false), 0.031 * s + 0.0017, 1.606, 0.13, 0.0013, 0.0013, 0.0006);
    curve(
      face,
      hair,
      [
        [0.012 * s, 1.622, 0.134],
        [0.033 * s, 1.628, 0.131],
        [0.052 * s, 1.626, 0.118],
        [0.061 * s, 1.622, 0.105],
      ],
      0.0021,
    );
    curve(
      face,
      0x39242a,
      [
        [0.017 * s, 1.603, 0.126],
        [0.029 * s, 1.608, 0.13],
        [0.039 * s, 1.607, 0.127],
        [0.048 * s, 1.605, 0.117],
      ],
      0.0011,
    );
    oval(face, hair, 0.073 * s, 1.635, 0.046, 0.015, 0.055, 0.059).rotation.x = 0.35;
    oval(face, 0xffcd75, 0.08 * s, 1.546, 0.045, 0.005, 0.008, 0.005);
  }
  curve(
    face,
    0x8b3b34,
    [
      [-0.022, 1.533, 0.128],
      [-0.012, 1.531, 0.139],
      [0, 1.531, 0.144],
      [0.012, 1.531, 0.139],
      [0.022, 1.533, 0.128],
    ],
    0.0018,
  );
  // Sweep a hairline from the high forehead to the nape.
  const scalpv = [],
    scalpi = [];
  for (let v = 0; v <= 18; v++)
    for (let q = 0; q <= 48; q++) {
      const phi = (q * Math.PI) / 24,
        front = (Math.cos(phi) + 1) * 0.5;
      const th = (v / 18) * (2.87 - 1.845 * front ** 1.16 + 0.052 * Math.sin(3 * phi));
      scalpv.push(
        Math.sin(th) * Math.sin(phi) * 0.089,
        1.593 + 0.136 * Math.cos(th),
        0.039 + Math.sin(th) * Math.cos(phi) * 0.12,
      );
      const k = v * 49 + q;
      if (v && q) scalpi.push(k - 50, k - 1, k, k, k - 49, k - 50);
    }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(scalpv, 3));
  g.setIndex(scalpi);
  g.computeVertexNormals();
  put(face, g, new T.MeshLambertMaterial({ color: hair, side: T.DoubleSide }));
  oval(face, hair, 0, 1.633, -0.074, 0.063, 0.061, 0.058, 28);
  oval(face, 0x9f5432, 0, 1.624, -0.071, 0.065, 0.011, 0.057, 24).rotation.x = 0.24;
  oval(face, hair, -0.032, 1.685, 0.084, 0.057, 0.022, 0.048, 26).rotation.z = 0.36;
  oval(face, hair, 0.045, 1.684, 0.079, 0.046, 0.022, 0.048, 26).rotation.z = -0.32;
  combine(face);
  // The shoulder, wrist, knee and ankle positions come from the same GNM template.
  for (const [side, sign] of [
    ['left', 1],
    ['right', -1],
  ]) {
    const elbow = j[side + '_elbow'],
      hand = j[side + '_hand'],
      arm = j[side + '_arm'];
    const leg = j[side + '_leg'],
      knee = j[side + '_knee'],
      foot = j[side + '_foot'];
    const pivot = group(clothes, ...arm),
      sleeve = group(pivot, ...arm.map((a) => -a));
    pipe(sleeve, uniform, arm, elbow, 0.078, 0.064, 24);
    oval(sleeve, uniform, ...arm, 0.084, 0.084, 0.085, 28);
    oval(sleeve, uniform, ...elbow, 0.067, 0.067, 0.069);
    pipe(sleeve, uniform, elbow, hand, 0.069, 0.051, 16);
    pipe(sleeve, fold, vec(elbow, hand, 0.82), hand, 0.058, 0.056, 16);
    surface(sleeve, side, skin);
    pivot.rotation.z = -sign * 0.64;
    pivot.rotation.x = -0.055;
    pipe(lower, ink, leg, knee, 0.105, 0.081, 16);
    pipe(lower, ink, knee, foot, 0.082, 0.061, 16);
    oval(lower, ink, ...knee, 0.082, 0.08, 0.082);
    box(lower, 0x36242a, foot[0], 0.063, foot[2] + 0.048, 0.142, 0.122, 0.26, 0.047).rotation.y = sign * 0.12;
    box(lower, 0xb09a79, foot[0], 0.022, foot[2] + 0.048, 0.149, 0.036, 0.267, 0.014).rotation.y =
      sign * 0.12;
  }
  oval(lower, ink, 0, 0.874, 0.013, 0.193, 0.121, 0.139);
  coat(clothes, uniform, [
    [0.765, 0.246, 0.177, 0.015],
    [0.79, 0.246, 0.175, 0.014],
    [0.94, 0.223, 0.16, 0.018],
    [1.11, 0.178, 0.132, 0.02],
    [1.26, 0.212, 0.145, 0.025],
    [1.37, 0.205, 0.112, 0],
    [1.418, 0.146, 0.1, 0],
    [1.435, 0.077, 0.069, 0],
  ]);
  coat(clothes, fold, [
    [0.757, 0.247, 0.18, 0.015],
    [0.788, 0.247, 0.179, 0.015],
  ]);
  pipe(clothes, skin, [0, 1.365, 0], [0, 1.51, 0.025], 0.066, 0.056);
  oval(clothes, 0xa43d32, 0, 1.432, 0.002, 0.14, 0.054, 0.121);
  curve(
    clothes,
    fold,
    [
      [0, 0.78, 0.172],
      [0, 0.96, 0.159],
      [0, 1.11, 0.154],
      [0, 1.26, 0.172],
      [0, 1.37, 0.115],
      [0, 1.432, 0.113],
    ],
    0.006,
  );
  for (let i = 0; i < 4; i++)
    oval(clothes, 0x5d4739, 0.017, 0.88 + i * 0.128, 0.16 + (i === 1 ? -0.008 : 0.003), 0.008, 0.008, 0.007);
  for (const sign of [-1, 1])
    box(clothes, fold, sign * 0.123, 0.894, 0.135, 0.105, 0.021, 0.022, 0.009).rotation.z = sign * 0.48;
  // Canvas satchel with a diagonal strap.
  curve(
    clothes,
    0x563936,
    [
      [0.18, 0.88, 0.125],
      [0.106, 1.04, 0.14],
      [-0.045, 1.266, 0.17],
      [-0.153, 1.394, 0.083],
      [-0.154, 1.436, 0],
      [-0.122, 1.358, -0.105],
      [0.028, 1.12, -0.124],
      [0.185, 0.88, -0.115],
    ],
    0.017,
  );
  box(clothes, 0x743c2a, 0.155, 0.867, -0.151, 0.245, 0.192, 0.123, 0.027).rotation.z = -0.12;
  box(clothes, 0xa65833, 0.155, 0.896, -0.219, 0.244, 0.11, 0.022, 0.01).rotation.z = -0.12;
  box(clothes, 0xe4b361, 0.15, 0.852, -0.234, 0.037, 0.036, 0.012, 0.005);
  combine(clothes);
  combine(lower);
  return { root, head, upper };
}
