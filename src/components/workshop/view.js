import * as T from 'three';
import { setRenderer } from './setRenderer.js';
import { blocks } from './blocks.js';
import { cameraAt, setCamera } from './camera';
import { pickSubject, subjectBounds, ACTOR, MAIN_PROP, POSTER } from './cameraPicking';
import { positionAt } from '../../models/stageMotion';
import { startAt, frames } from '../../models/cameraLab';
import { studio } from './stage.js';
import { optics } from './optics.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

const ids = { 0: 0x000000, 1: 0x1a2633, 2: 0xdb472b, 4: 0xffcb6c, 8: 0x29d9d4 };
export function player(el) {
  const renderer = new T.WebGLRenderer({
    canvas: el,
    antialias: true,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  });
  renderer.setSize(1280, 720, false);
  renderer.outputColorSpace = T.SRGBColorSpace;
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(45, 16 / 9, 0.035, 120);
  const proxy = new T.Group(),
    materials = new Map();
  const meshes = [],
    lookItems = new T.Group();
  scene.add(proxy);
  const ray = new T.Raycaster();
  const props=setRenderer();
  const geom = [
    new T.BoxGeometry(),
    new T.CylinderGeometry(0.5, 0.5, 1, 16),
    new T.SphereGeometry(0.5, 16, 8),
    new T.ConeGeometry(0.5, 1, 16),
  ];
  const base = new T.HemisphereLight(0xffffff, 0xb4c5d4, 1.36),
    key = new T.DirectionalLight(0xffefd8, 1.95);
  key.position.set(-5, 10, 6.6);
  scene.add(base, key);
  // Floor projection is only for orientation. No ray-tracing or external generation.
  const shadow = new T.MeshBasicMaterial({ color: 0x44434c, side: T.DoubleSide });
  const plane = new T.Matrix4().set(1, 0.5, 0, 0, 0, 0, 0, 0.004, 0, -0.66, 1, 0, 0, 0, 0, 1);
  const draw = optics(renderer);
  let rich = null,
    lastMode,
    lastData,
    nodes,
    src;
  const depth = new T.ShaderMaterial({
    uniforms: { z0: { value: 4 } },
    vertexShader:
      'varying float z;void main(){vec4 p=modelViewMatrix*vec4(position,1.);z=-p.z;gl_Position=projectionMatrix*p;}',
    fragmentShader:
      'varying float z;uniform float z0;void main(){float d=1./(1.+pow(z/(1.07*z0),2.4));gl_FragColor=vec4(vec3(d),1.);}',
  });
  function material(c, mode, g) {
    if (mode === 'depth') return depth;
    const id = mode + '-' + c + '-' + g;
    if (!materials.has(id)) {
      const m =
        mode === 'ids'
          ? new T.MeshBasicMaterial({ color: ids[g] })
          : mode === 'wire'
            ? new T.MeshBasicMaterial({
                color: g === 4 ? 0xf9ca7d : g === 2 ? 0xef8f77 : g === 8 ? 0x6debd4 : 0x456479,
                wireframe: true,
              })
            : new T.MeshLambertMaterial({ color: c, flatShading: true });
      materials.set(id, m);
    }
    return materials.get(id);
  }
  const getRich = () => {
    if (!rich) {
      rich = studio(el, renderer, lookItems, draw);
      rich.changeArt({ base: 'demo', theme: 0, strokes: [] });
    }
    return rich;
  };
  function setup(s, pass) {
    if (lastData === s && pass === lastMode) return;
    nodes = blocks(s);
    src = s;
    lastData = s;
    lastMode = pass;
    const mode = pass === 'clean' ? 'guide' : pass;
    proxy.clear();
    lookItems.clear();
    props.setup(s,pass==='look'?lookItems:proxy,pass);
    nodes.forEach((b, i) => {
      const m = (meshes[i] ??= { main: new T.Mesh(geom[0], shadow), shadow: new T.Mesh(geom[0], shadow) });
      const o = m.main;
      o.geometry = m.shadow.geometry = geom[b.kind];
      o.material = material(b.color, mode, b.role);
      o.rotation.set(...b.rot, 'YXZ');
      o.scale.fromArray(b.size);
      o.position.fromArray(b.p);
      o.visible = !(pass === 'clean' && b.role > 1) && !props.detailed(b.extra);
      if (pass === 'look' && b.extra !== undefined) lookItems.add(o);
      else proxy.add(o);
      if ((mode === 'guide' && b.role > 1 && o.visible) || (pass === 'look' && b.extra !== undefined)) {
        m.shadow.matrixAutoUpdate = false;
        m.shadow.frustumCulled = false;
        o.parent.add(m.shadow);
      }
    });
    scene.background = new T.Color(
      mode === 'wire' ? 0x0d161d : mode === 'ids' || mode === 'depth' ? 0 : s.night ? 0x202a42 : 0x829eae,
    );
    base.intensity = s.night ? 0.63 : 1.34;
    key.intensity = s.night ? 1.14 : 2.11;
  }
  function render(s, k, t, pass = 'guide') {
    const v = cameraAt(s, k, t);
    setup(s, pass);
    setCamera(camera, v);
    depth.uniforms.z0.value = v.d;
    const absolute = startAt(s, s.shots.indexOf(k)) + t * (frames(k) - 1);
    const u = absolute / (startAt(s) - 1);
    props.update(u);
    const delta=(index,base)=>positionAt(s,index,u).map((v,j)=>v-base[j]);
    const actor=delta(ACTOR,[s.ax,0,s.az]), prop=delta(MAIN_PROP,[s.prop.x,0,s.prop.z]);
    const poster=delta(POSTER,[s.px,1.565,.533]);
    const extra=s.extras.map((p,j)=>delta(j,[p.x,p.y,p.z]));
    const picture=pass==='guide'?props.picture(k):undefined;
    nodes.forEach((b, i) => {
      const { main, shadow } = meshes[i];
      if(b.poster&&pass==='guide')main.material=picture?.material??material(b.color,'guide',b.role);
      if(b.decoration&&pass==='guide')main.visible=!picture;
      const offset=b.sign?poster:b.role===4?actor:b.role===2?prop:extra[b.extra];
      if(offset) main.position.set(b.p[0]+offset[0],b.p[1]+offset[1],b.p[2]+offset[2]);
      if (shadow.parent) {
        main.updateMatrix();
        shadow.matrix.multiplyMatrices(plane, main.matrix);
        shadow.matrixWorldNeedsUpdate = true;
      }
    });
    if (pass === 'look') {
      const stage=getRich();props.art(k,stage);
      return stage.render(s, k, t, u);
    }
    if (pass === 'guide' || pass === 'clean') draw(scene, camera, v);
    else renderer.render(scene, camera);
    return { view: v };
  }
  function frame(w = el.width) {
    const dst = document.createElement('canvas');
    dst.width = w;
    dst.height = Math.max(1, Math.round((w * el.height) / el.width));
    dst.getContext('2d').drawImage(el, 0, 0, dst.width, dst.height);
    return dst.toDataURL('image/jpeg', 0.96);
  }
  async function exportBlocks(s) {
    const group = new T.Group();
    for (const b of blocks(s)) {
      if (b.role !== 2) continue;
      const m = new T.Mesh(geom[b.kind], new T.MeshStandardMaterial({ color: b.color }));
      m.scale.fromArray(b.size);
      m.rotation.set(...b.rot, 'YXZ');
      m.position.fromArray(b.p);
      m.position.x -= s.prop.x;
      m.position.z -= s.prop.z;
      group.add(m);
    }
    group.rotation.y = (-s.prop.yaw * Math.PI) / 180;
    return new Uint8Array(await new GLTFExporter().parseAsync(group, { binary: true }));
  }
  // Keep the monitor decoration entirely outside the render scene. Use only
  // meshes in the current pass for picking (no shadows, grid labels or lights).
  function subjects() {
    const look = lastMode === 'look';
    const list = look ? rich.subjects.slice() : [];
    nodes.forEach((b, i) => {
      const root = meshes[i].main;
      if (!root.visible || (look && b.extra == null)) return;
      const index = b.sign ? POSTER : b.role === 4 ? ACTOR : b.role === 2 ? MAIN_PROP : b.extra ?? null;
      list.push({ root, index });
    });
    return list.concat(props.subjects());
  }
  // Expose renderable parts of the current pose to a second, independent
  // viewport. Neither its lights nor its helpers enter the export graph.
  function worldItems() {
    if (!src) return [];
    const look = lastMode === 'look';
    const list = look ? [{ root: rich.facade, index: null }, ...rich.subjects.filter(o => o.index != null)] : [];
    nodes.forEach((b, i) => {
      if (look && b.extra == null) return;
      if (b.role === 0 || (b.role === 1 && Math.abs(b.p[0]) > 5)) return;
      const root = meshes[i].main;
      if (!root.visible) return;
      const index = b.sign ? POSTER : b.role === 4 ? ACTOR : b.role === 2 ? MAIN_PROP : b.extra ?? null;
      const solid = ['wire', 'depth', 'ids'].includes(lastMode) ? material(b.color, 'guide', b.role) : undefined;
      list.push({ root, index, solid });
    });
    return list.concat(props.subjects());
  }
  function dispose() {
    props.dispose();
    rich?.dispose();
    draw.dispose();
    for (const g of geom) g.dispose();
    for (const m of materials.values()) m.dispose();
    shadow.dispose();
    depth.dispose();
    renderer.dispose();
  }
  return {
    render,
    frame,
    worldItems,
    dispose,
    lost: () => renderer.getContext().isContextLost(),
    resize: ({ width, height }) => {
      if (el.width !== width || el.height !== height) renderer.setSize(width, height, false);
    },
    floorPoint:(x,y)=>{
      ray.setFromCamera({x,y},camera);
      const point=ray.ray.intersectPlane(new T.Plane(new T.Vector3(0,1,0),0),new T.Vector3());
      return point&&Math.abs(point.x)<=10&&point.z>=-5&&point.z<=14?{x:point.x,z:point.z}:null;
    },
    prepareSet:async(...args)=>{await props.prepare(...args);lastData=undefined;},
    loadProp: (bytes, options) => getRich().loadProp(bytes, options),
    saveProp: (s) => exportBlocks(s),
    select: (nx, ny) => src && lastMode !== 'clean'
      ? pickSubject(lastMode === 'look' ? rich.camera : camera, subjects(), nx, ny) : undefined,
    bounds: (index) => src && lastMode !== 'clean' && index != null
      ? subjectBounds(lastMode === 'look' ? rich.camera : camera, subjects(), index) : undefined,
  };
}
