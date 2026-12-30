import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { cameraFrame } from './worldView';
import { axisPoint } from './planMotion';
import { pickSubject, POSTER } from './cameraPicking';

// A floor that can be inspected from either side. The metre lines fade into
// the distance and never turn into a dense moire pattern near the horizon.
function grid() {
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    uniforms: {
      light: { value: false },
      xColor: { value: new T.Vector3() },
      yColor: { value: new T.Vector3() },
    },
    vertexShader: `
      varying vec2 floorXZ;
      void main(){
        vec4 p=modelMatrix*vec4(position,1.);
        floorXZ=position.xy;
        gl_Position=projectionMatrix*viewMatrix*p;
      }`,
    fragmentShader: `
      varying vec2 floorXZ;
      uniform bool light;
      uniform vec3 xColor, yColor;
      float line(vec2 p){
        vec2 d=max(fwidth(p),vec2(.0001));
        vec2 g=abs(fract(p-.5)-.5)/d;
        return (1.-min(min(g.x,g.y),1.))*(1.-smoothstep(.18,.65,max(d.x,d.y)));
      }
      void main(){
        vec2 p=floorXZ;
        float g=line(p)*.39+line(p/5.)*.35;
        vec2 axis=1.-smoothstep(vec2(.35),vec2(1.6),abs(p)/max(fwidth(p),vec2(.00001)));
        vec3 c=light?vec3(.26,.32,.40):vec3(.62,.70,.77);
        c=mix(c,xColor,axis.y);
        c=mix(c,yColor,axis.x);
        float alpha=max(g*.45,max(axis.x,axis.y)*.56)*(1.-smoothstep(16.,85.,length(p)));
        gl_FragColor=vec4(c,alpha);
      }`,
  });
  const floor = new T.Mesh(new T.PlaneGeometry(180, 180), material);
  floor.rotation.x = -Math.PI / 2;
  floor.renderOrder = -5;
  return floor;
}
// Soft ground contacts help show which objects are elevated. Draw them in one
// pass on the observer's grid, without changing any of the shot's materials.
function groundContacts() {
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec2 offset;
      void main(){
        offset = uv * 2. - 1.;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 offset;
      void main(){
        float r2 = dot(offset,offset);
        gl_FragColor = vec4(.025,.041,.062, .54 * exp(-4.5 * r2)*(1. - smoothstep(.55,1.,r2)));
      }`,
  });
  // A scene supports 48 extras plus the actor and the hero prop.
  const mesh = new T.InstancedMesh(new T.PlaneGeometry().rotateX(-Math.PI / 2), material, 50);
  mesh.frustumCulled = false;
  mesh.renderOrder = -3;
  const transform = new T.Matrix4(),
    box = new T.Box3();
  const bounds = new Map();
  function add(node, index) {
    if (index == null || index === POSTER) return;
    const geometry = node.geometry;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    if (!geometry.boundingBox || geometry.boundingBox.isEmpty()) return;
    if (!bounds.has(index)) bounds.set(index, new T.Box3());
    bounds.get(index).union(box.copy(geometry.boundingBox).applyMatrix4(node.matrixWorld));
  }
  function flush() {
    mesh.count = 0;
    for (const { min, max } of bounds.values()) {
      if (mesh.count >= mesh.instanceMatrix.count) break;
      const x = Math.max(0.55, (max.x - min.x) * 1.8),
        z = Math.max(0.55, (max.z - min.z) * 1.8);
      transform.makeScale(x, 1, z).setPosition((max.x + min.x) / 2, 0, (max.z + min.z) / 2);
      mesh.setMatrixAt(mesh.count++, transform);
    }
    mesh.instanceMatrix.needsUpdate = true;
    bounds.clear();
  }
  return { mesh, add, flush };
}
function cameraModel() {
  const body = new T.Group();
  const metal = new T.MeshStandardMaterial({ color: 0x4a5c70, roughness: 0.47, metalness: 0.17 });
  const brass = new T.MeshStandardMaterial({ color: 0xffbb51, roughness: 0.32, emissive: 0x573510 });
  const lens = new T.MeshStandardMaterial({ color: 0x225563, roughness: 0.22, metalness: 0.27 });
  function part(g, m, x, y, z) {
    const obj = new T.Mesh(g, m);
    obj.position.set(x, y, z);
    body.add(obj);
    return obj;
  }
  const box = (w, h, d, ...args) => part(new RoundedBoxGeometry(w, h, d, 2, 0.018), ...args);
  box(0.42, 0.285, 0.395, metal, 0, 0, 0.374);
  box(0.435, 0.3, 0.095, brass, 0, 0, 0.259);
  box(0.37, 0.25, 0.032, brass, 0, 0, 0.572);
  box(0.34, 0.222, 0.078, metal, 0, 0, 0.606);
  box(0.079, 0.07, 0.24, brass, 0, 0.233, 0.37);
  for (const z of [0.28, 0.46]) box(0.078, 0.112, 0.064, metal, 0, 0.178, z);
  for (const [r, h, z, m] of [
    [0.145, 0.23, 0.12, metal],
    [0.153, 0.032, 0.042, brass],
    [0.117, 0.02, 0.005, lens],
  ]) {
    part(new T.CylinderGeometry(r, r, h, 28), m, 0, 0, z).rotation.x = Math.PI / 2;
  }
  return body;
}
function line(color, count, dashed = false) {
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.BufferAttribute(new Float32Array(count * 3), 3));
  const opts = { color, transparent: true, depthWrite: false, opacity: dashed ? 0.83 : 0.94 };
  const material = dashed
    ? new T.LineDashedMaterial({ ...opts, dashSize: 0.12, gapSize: 0.08 })
    : new T.LineBasicMaterial(opts);
  const wire = new T.LineSegments(geometry, material);
  wire.frustumCulled = false;
  wire.renderOrder = 3;
  return wire;
}
function writeLine(line, points) {
  const position = line.geometry.attributes.position;
  points.forEach((p, i) => position.setXYZ(i, p.x, p.y, p.z));
  position.needsUpdate = true;
  if (line.material.isLineDashedMaterial) {
    const lengths = line.geometry.attributes.lineDistance;
    if (!lengths) line.computeLineDistances();
    else {
      for (let i = 0; i < points.length; i += 2) {
        lengths.setX(i, 0);
        lengths.setX(i + 1, points[i].distanceTo(points[i + 1]));
      }
      lengths.needsUpdate = true;
    }
  }
}
// All decorations and the observing camera belong to this canvas alone. The
// camera monitor remains a normal full-resolution export surface, even in PiP.
export function worldRenderer(canvas) {
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
  const scene = new T.Scene(),
    content = new T.Group(),
    rig = cameraModel(),
    floor = grid();
  const contacts = groundContacts();
  const gate = line(0xffc35e, 16),
    sight = line(0x7bf3cd, 2, true),
    plumb = line(0xffc35e, 2, true);
  const key = new T.DirectionalLight(0xffead3, 2.1);
  key.position.set(-4, 8, 5);
  const rim = new T.DirectionalLight(0xaccdff, 1.4);
  rim.position.set(4, 3, -6);
  scene.add(
    content,
    floor,
    contacts.mesh,
    new T.HemisphereLight(0xffffff, 0xa4bad4, 1.52),
    key,
    rim,
    rig,
    gate,
    sight,
    plumb,
  );
  const cache = new WeakMap();
  const objects = [];
  const ray = new T.Raycaster();
  const plane = new T.Plane(new T.Vector3(0, 1, 0), 0);
  let projection;
  // Borrow geometry and materials from the actual shot including posed and
  // loaded assets. Only transforms and draw order are local to the overview.
  function sync(items, camera) {
    const behind = new T.Vector3(0, 0, 1).applyQuaternion(camera.quaternion).z < -0.001;
    content.clear();
    objects.length = 0;
    for (const { root, index, solid } of items) {
      if (behind && index === null) continue;
      root.updateWorldMatrix(true, true);
      root.traverseVisible((node) => {
        if (!node.isMesh) return;
        contacts.add(node, index);
        let copy = cache.get(node);
        if (!copy) {
          copy = node.clone(false);
          copy.matrixAutoUpdate = false;
          cache.set(node, copy);
        }
        copy.geometry = node.geometry;
        copy.material = solid ?? node.material;
        copy.matrix.copy(node.matrixWorld);
        copy.matrixWorldNeedsUpdate = true;
        content.add(copy);
        objects.push({ root: copy, index });
      });
    }
    contacts.flush();
  }
  function render(items, camera, v, width, height, zUp, light, preview = false) {
    projection = camera;
    rig.visible = gate.visible = sight.visible = plumb.visible = !preview;
    const resolution = Math.min(window.devicePixelRatio || 1, 2, 1900 / width, 1400 / height);
    const w = Math.round(width * resolution),
      h = Math.round(height * resolution);
    if (canvas.width !== w || canvas.height !== h) renderer.setSize(w, h, false);
    sync(items, camera);
    const direction = camera.getWorldDirection(new T.Vector3());
    const vertical =
      camera.isOrthographicCamera && Math.max(Math.abs(direction.x), Math.abs(direction.z)) > 0.999999;
    const side = vertical && Math.abs(direction.x) > 0.999999;
    floor.rotation.set(vertical ? 0 : -Math.PI / 2, side ? Math.PI / 2 : 0, 0);
    if (vertical) floor.position.copy(direction).multiplyScalar(200);
    else floor.position.set(0, 0, 0);
    const { light: brightness, xColor, yColor } = floor.material.uniforms;
    brightness.value = light;
    const x = [0.95, 0.34, 0.43],
      y = [0.46, 0.74, 0.25],
      z = [0.29, 0.6, 0.97];
    xColor.value.fromArray(side ? (zUp ? y : z) : x);
    yColor.value.fromArray(vertical === zUp ? z : y);
    const eye = new T.Vector3().fromArray(v.at);
    const aim = new T.Vector3().fromArray(axisPoint(v));
    rig.position.copy(eye);
    rig.quaternion.fromArray(v.rot);
    const d = camera.isOrthographicCamera ? 1 : -eye.clone().applyMatrix4(camera.matrixWorldInverse).z;
    const pixelsPerMetre = (camera.projectionMatrix.elements[5] * height * 0.5) / Math.max(0.01, d);
    rig.scale.setScalar(T.MathUtils.clamp(61 / pixelsPerMetre, 0.45, 3));
    const depth = Math.min(eye.distanceTo(aim) * 0.75, Math.max(0.4, Math.min(2.6, (2 * v.focal) / v.gate)));
    const points = cameraFrame(v, depth),
      wire = [];
    for (let i = 0; i < 4; i++) wire.push(eye, points[i], points[i], points[i + 1]);
    writeLine(gate, wire);
    writeLine(sight, [eye, aim]);
    writeLine(plumb, [eye, new T.Vector3(eye.x, 0, eye.z)]);
    gate.material.color.setHex(light ? 0xbf6b09 : 0xffcc74);
    sight.material.color.setHex(light ? 0x087860 : 0x8affdd);
    plumb.material.color.copy(gate.material.color);
    renderer.render(scene, camera);
  }
  function hit(x, y) {
    if (!projection) return;
    ray.setFromCamera({ x, y }, projection);
    if (ray.intersectObject(rig, true).length) return 'camera';
    return pickSubject(projection, objects, x, y)?.index;
  }
  function floorPoint(x, y) {
    if (!projection) return;
    ray.setFromCamera({ x, y }, projection);
    return ray.ray.intersectPlane(plane, new T.Vector3());
  }
  function dispose() {
    scene.remove(content);
    contacts.mesh.dispose();
    scene.traverse((n) => {
      n.geometry?.dispose();
      n.material?.dispose();
    });
    renderer.dispose();
  }
  return { render, hit, floorPoint, dispose };
}
