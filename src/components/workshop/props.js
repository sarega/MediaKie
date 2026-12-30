import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { group, box, pipe, oval, combine, mat, put, curve } from './forms.js';

const petrol = 0x145557,
  metal = 0x2d424a,
  black = 0x142026,
  ivory = 0xf5d593,
  gold = 0xd89648,
  copper = 0xa1552d,
  red = 0xe45235,
  wood = 0x84482b;
function ring(p, c, x, y, z, r, w) {
  return put(p, new T.TorusGeometry(r, w, 8, 48), c, x, y, z);
}
function disk(p, c, x, y, z, r, thick) {
  return pipe(p, c, [x, y, z - thick / 2], [x, y, z + thick / 2], r, r, 42);
}
function projector() {
  const root = new T.Group(),
    body = group(root);
  // Low wheeled trolley, two shelves, spare cans and a power lead.
  for (const x of [-0.32, 0.32])
    for (const z of [-0.17, 0.17]) {
      disk(body, black, x, 0.049, z, 0.048, 0.04);
      disk(body, gold, x, 0.049, z, 0.024, 0.044);
      box(body, metal, x, 0.39, z, 0.033, 0.66, 0.033, 0.005);
      box(body, gold, x, 0.238, z, 0.042, 0.047, 0.042, 0.003);
    }
  for (const y of [0.19, 0.724]) {
    box(body, wood, 0, y, 0, 0.77, 0.068, 0.455, 0.009);
    box(body, 0xc7854d, 0, y + 0.025, 0, 0.784, 0.023, 0.472, 0.003);
    for (const x of [-0.34, -0.18, 0, 0.18, 0.34]) disk(body, gold, x, y - 0.008, 0.23, 0.006, 0.013);
  }
  for (let i = 0; i < 3; i++) {
    const x = -0.123 + 0.008 * i,
      z = 0.023,
      y = 0.259 + i * 0.067;
    pipe(body, i === 1 ? 0x945034 : 0x55696c, [x, y - 0.031, z], [x, y + 0.031, z], 0.156, 0.156, 36);
    pipe(body, i === 1 ? gold : ivory, [x, y + 0.012, z], [x, y + 0.023, z], 0.16, 0.16, 36);
  }
  for (let i = 0; i < 4; i++) {
    const x = 0.08 + i * 0.053;
    box(body, [0xda6333, petrol, wood, metal][i], x, 0.387, 0.043, 0.045, 0.31, 0.245, 0.003);
    box(body, ivory, x, 0.442, 0.169, 0.033, 0.135, 0.006);
  }
  curve(
    body,
    black,
    [
      [-0.24, 0.89, -0.12],
      [-0.423, 0.72, -0.094],
      [-0.408, 0.401, 0.1],
      [-0.26, 0.312, -0.04],
      [-0.12, 0.228, -0.1],
    ],
    0.009,
  );
  for (const x of [-0.17, 0.17]) box(body, black, x, 0.786, 0, 0.104, 0.062, 0.211, 0.012);
  box(body, metal, 0, 0.818, 0, 0.59, 0.054, 0.314, 0.014);
  box(body, gold, 0, 0.851, 0, 0.565, 0.014, 0.293, 0.003);
  box(body, petrol, -0.036, 0.998, 0, 0.475, 0.313, 0.266, 0.028);
  box(body, 0x267477, -0.06, 1.153, -0.065, 0.397, 0.034, 0.157, 0.01);
  box(body, black, -0.24, 1.007, 0.136, 0.042, 0.214, 0.024, 0.005);
  for (let i = 0; i < 9; i++) box(body, metal, -0.232, 0.926 + i * 0.02, 0.155, 0.032, 0.007, 0.013);
  box(body, 0x28696b, -0.101, 0.998, 0.135, 0.18, 0.227, 0.021, 0.012);
  disk(body, metal, -0.1, 1.008, 0.151, 0.078, 0.019);
  ring(body, ivory, -0.1, 1.008, 0.168, 0.068, 0.004);
  disk(body, gold, -0.1, 1.008, 0.165, 0.043, 0.027);
  disk(body, copper, -0.1, 1.008, 0.183, 0.03, 0.015);
  for (const x of [-0.174, -0.035])
    for (const y of [0.916, 1.08]) disk(body, gold, x, y, 0.149, 0.007, 0.016);
  for (let n = 0; n < 2; n++) {
    const y = 1.06 - n * 0.122;
    disk(body, black, 0.063, y, 0.151, 0.041, 0.046);
    disk(body, ivory, 0.063, y, 0.177, 0.028, 0.02);
    disk(body, copper, 0.063, y, 0.191, 0.013, 0.007);
  }
  box(body, 0xb87439, 0.157, 1.006, 0.134, 0.04, 0.238, 0.04, 0.004);
  box(body, ivory, 0.157, 1.006, 0.157, 0.014, 0.17, 0.005);
  for (let i = 0; i < 4; i++)
    disk(body, i === 1 ? red : ivory, -0.052 + i * 0.043, 0.88, 0.146, 0.012, 0.018);
  // Lens barrel with independent rings and a convex front element.
  const barrel = (x, x2, r, col) => pipe(body, col, [x, 1.03, 0], [x2, 1.03, 0], r, r, 40);
  barrel(0.185, 0.253, 0.094, metal);
  barrel(0.235, 0.386, 0.064, black);
  for (let i = 0; i < 11; i++) barrel(0.249 + i * 0.008, 0.252 + i * 0.008, 0.068, i === 2 ? ivory : metal);
  barrel(0.336, 0.372, 0.074, gold);
  barrel(0.366, 0.406, 0.081, black);
  barrel(0.396, 0.413, 0.08, ivory);
  barrel(0.412, 0.418, 0.071, black);
  oval(body, 0x1b6375, 0.415, 1.03, 0, 0.013, 0.058, 0.058);
  oval(body, mat(0x94eeed, false), 0.427, 1.052, 0.013, 0.002, 0.008, 0.013);
  // Two independent reels. Cutouts between spokes remain open.
  const wheels = [];
  for (const side of [-1, 1]) {
    const x = -0.015 + 0.196 * side;
    pipe(body, metal, [side * 0.062, 1.127, -0.055], [x, 1.33, -0.055], 0.026);
    disk(body, black, x, 1.333, 0.009, 0.027, 0.211);
    const wheel = group(root, x, 1.333, 0.074);
    wheels.push(wheel);
    for (const z of [-0.034, 0.034]) {
      ring(wheel, gold, 0, 0, z, 0.172, 0.01);
      ring(wheel, ivory, 0, 0, z + 0.004, 0.158, 0.006);
      ring(wheel, metal, 0, 0, z, 0.045, 0.01);
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        box(
          wheel,
          ivory,
          0.099 * Math.sin(a),
          0.099 * Math.cos(a),
          z,
          0.034,
          0.133,
          0.012,
          0.005,
        ).rotation.z = -a;
      }
    }
    disk(wheel, metal, 0, 0, 0, 0.046, 0.086);
    disk(wheel, copper, 0, 0, 0.045, 0.029, 0.012);
    disk(wheel, ivory, 0, 0, 0.054, 0.011, 0.014);
    ring(wheel, 0x593327, 0, 0, 0.008, 0.14, 0.011);
    combine(wheel);
  }
  for (const side of [-1, 1])
    pipe(body, black, [-0.015 + side * 0.06, 1.322, 0.072], [side * 0.077, 1.092, 0.091], 0.006);
  combine(body);
  return { root, wheels };
}
function suitcase() {
  const p = new T.Group();
  box(p, 0x984a2e, 0, 0.224, 0, 0.724, 0.438, 0.26, 0.035);
  for (const z of [-0.133, 0.133]) {
    for (const y of [0.031, 0.407]) box(p, gold, 0, y, z, 0.675, 0.013, 0.009, 0.004);
    for (const x of [-0.231, 0.231]) {
      box(p, 0x482b23, x, 0.223, z, 0.06, 0.422, 0.014, 0.007);
      box(p, gold, x, 0.32, z * 1.07, 0.066, 0.071, 0.014, 0.007);
      box(p, 0x482b23, x, 0.32, z * 1.14, 0.043, 0.042, 0.007);
    }
    box(p, gold, 0, 0.352, z, 0.136, 0.068, 0.011, 0.007);
    box(p, ivory, 0, 0.352, z * 1.059, 0.115, 0.049, 0.009, 0.003);
  }
  curve(
    p,
    black,
    [
      [-0.118, 0.435, 0],
      [-0.1, 0.523, 0],
      [0.1, 0.523, 0],
      [0.118, 0.435, 0],
    ],
    0.017,
  );
  for (const x of [-0.123, 0.123]) box(p, gold, x, 0.451, 0, 0.066, 0.031, 0.09, 0.01);
  for (const x of [-0.32, 0.32])
    for (const y of [0.043, 0.404]) box(p, 0x522925, x, y, 0, 0.083, 0.081, 0.275, 0.017);
  combine(p);
  return { root: p };
}
function bench() {
  const p = new T.Group();
  for (const x of [-0.644, 0.644]) {
    for (const z of [-0.185, 0.185]) box(p, metal, x, 0.212, z, 0.051, 0.427, 0.049, 0.012);
    box(p, metal, x, 0.393, 0, 0.065, 0.064, 0.554, 0.008);
    box(p, metal, x, 0.629, -0.233, 0.05, 0.445, 0.051, 0.008).rotation.x = -0.13;
  }
  for (let i = 0; i < 4; i++) {
    box(p, [wood, copper][i % 2], 0, 0.45, -0.185 + 0.127 * i, 1.71, 0.041, 0.118, 0.011);
    if (i !== 3)
      box(
        p,
        i % 2 ? copper : wood,
        0,
        0.581 + i * 0.122,
        -0.206 - i * 0.017,
        1.71,
        0.108,
        0.045,
        0.011,
      ).rotation.x = -0.13;
  }
  combine(p);
  return { root: p };
}
export function buildShape(result) {
  const { root } = result;
  root.updateMatrixWorld(true);
  const bbox = new T.Box3().setFromObject(root, true);
  const center = bbox.getCenter(new T.Vector3()),
    sz = bbox.getSize(new T.Vector3());
  if (!Number.isFinite(sz.length()) || sz.y < 1e-6 || sz.length() / sz.y > 28)
    throw Error('GLB must have a measurable size and height.');
  const pivot = new T.Group(),
    base = group(pivot);
  base.position.set(-center.x, -bbox.min.y, -center.z);
  base.add(root);
  return { ...result, pivot, sz };
}
export function clearLoaded(m) {
  const textures = new Set();
  m?.root.traverse((o) => {
    if (!o.isMesh) return;
    o.geometry.dispose();
    for (const mat of [o.material].flat()) {
      for (const v of Object.values(mat)) if (v?.isTexture) textures.add(v);
      mat?.dispose();
    }
  });
  for (const tx of textures) {
    tx.dispose();
    tx.image?.close?.();
  }
}
export function propLibrary(scene) {
  const cache = new Map(),
    root = group(scene);
  let item, active;
  function simple(kind) {
    const root = new T.Group();
    const geom =
      kind === 'cylinder'
        ? new T.CylinderGeometry(0.5, 0.5, 1, 16)
        : kind === 'cone'
          ? new T.ConeGeometry(0.5, 1, 16)
          : kind === 'ball'
            ? new T.SphereGeometry(0.5, 16, 8)
            : new T.BoxGeometry();
    put(root, geom, 0xef7247, 0, 0.5, 0);
    return { root };
  }
  const makers = {
    projector,
    case: suitcase,
    bench,
    ...Object.fromEntries(['box', 'cylinder', 'cone', 'ball'].map((k) => [k, () => simple(k)])),
  };
  function show(s, k, t) {
    const p = s.prop;
    if (!cache.has(p.type)) {
      if (!Object.hasOwn(makers, p.type)) throw Error('No GLB file yet.');
      cache.set(p.type, buildShape(makers[p.type]()));
    }
    item = cache.get(p.type);
    if (active !== item) {
      root.clear();
      root.add(item.pivot);
      active = item;
    }
    root.position.set(p.x, 0, p.z);
    root.rotation.y = (p.yaw * Math.PI) / 180;
    item.pivot.scale.setScalar(p.height / item.sz.y);
    // The prop is static across cuts so only the camera changes the projection.
    root.updateMatrixWorld(true);
    return item.sz.clone().multiplyScalar(item.pivot.scale.y).toArray();
  }
  async function loadProp(bytes, { inspectOnly = false, signal } = {}) {
    const shape = await parseProp(bytes);
    if (inspectOnly || signal?.aborted) {
      const dims = shape.sz.toArray();
      clearLoaded(shape);
      return dims;
    }
    clearLoaded(cache.get('glb'));
    cache.set('glb', shape);
    return shape.sz.toArray();
  }
  return {
    root,
    show,
    loadProp,
    dispose: () => {
      root.clear();
      for (const model of cache.values()) clearLoaded(model);
      cache.clear();
    },
  };
}

export async function parseProp(bytes) {
  const bad = () => new Error('Use a self-contained GLB 2.0 file up to 16 MB.');
  if (bytes.length < 32 || bytes.length > 16 * 1024 * 1024) throw bad();
  const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length);
  const d = new DataView(buf);
  if (
    d.getUint32(0, true) !== 0x46546c67 ||
    d.getUint32(4, true) !== 2 ||
    d.getUint32(8, true) !== buf.byteLength ||
    d.getUint32(16, true) !== 0x4e4f534a
  )
    throw bad();
  const size = d.getUint32(12, true);
  if (size > buf.byteLength - 20 || size > 4e6) throw bad();
  const doc = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, size)));
  if (
    !doc.meshes?.length ||
    doc.buffers?.length !== 1 ||
    doc.buffers[0]?.uri !== undefined ||
    doc.images?.some((img) => img.uri !== undefined)
  )
    throw bad();
  if (
    doc.nodes?.length > 1200 ||
    doc.accessors?.reduce((n, a) => n + (a.count || 0), 0) > 5200000 ||
    doc.images?.length > 32
  )
    throw Error('Model too complex. Use a lower-detail GLB.');
  if (
    doc.extensionsRequired?.some((x) =>
      ['KHR_draco_mesh_compression', 'EXT_meshopt_compression', 'KHR_texture_basisu'].includes(x),
    )
  )
    throw Error('Export a preview GLB without Draco, Meshopt or KTX2 compression.');
  const manager = new T.LoadingManager();
  manager.setURLModifier((value) => {
    if (value.startsWith('blob:')) return value;
    throw bad();
  });
  const imported = await new GLTFLoader(manager).parseAsync(buf, '');
  const detach = [];
  imported.scene.traverse((o) => {
    if (o.isCamera || o.isLight || o.isLine || o.isPoints) detach.push(o);
  });
  for (const o of detach) o.removeFromParent();
  const shape = buildShape({ root: imported.scene });
  return shape;
}
