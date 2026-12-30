import * as T from 'three';
import { setRenderer } from './setRenderer.js';
import { blocks } from './blocks.js';
import { cameraAt, setCamera } from './camera';
import { pickSubject, subjectBounds, ACTOR, MAIN_PROP, POSTER } from './cameraPicking';
import { poseAt, visibleObject } from '../../models/objectTransform';
import { placeRoot, sizeRoot } from './objectPlacement';
import { startAt, frames } from '../../models/cameraLab';
import { studio } from './stage.js';
import { optics } from './optics.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

const ids = { 0: 0x000000, 1: 0x1a2633, 2: 0xdb472b, 4: 0xffcb6c, 8: 0x29d9d4 };
// One tapered prism per wing. Unit dimensions let the ordinary proxy
// transform, shadows, wireframe and ID paths use the very same mesh.
function sweptWing(side) {
  const geometry=new T.BoxGeometry();
  const p=geometry.attributes.position;
  for(let i=0;i<p.count;i++){
    const tip=.5+p.getX(i)*side;
    p.setY(i,p.getY(i)*(1-.38*tip)+.76*tip);
    p.setZ(i,p.getZ(i)*(1-.73*tip)-.57*tip);
  }
  geometry.computeVertexNormals();
  return geometry;
}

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
  const groups = new Map();
  let lastPoses;
  scene.add(proxy);
  const ray = new T.Raycaster();
  const props=setRenderer();
  const geom = [
    new T.BoxGeometry(),
    new T.CylinderGeometry(0.5, 0.5, 1, 16),
    new T.SphereGeometry(0.5, 16, 8),
    new T.ConeGeometry(0.5, 1, 16),
    sweptWing(-1), sweptWing(1),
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
  function setup(s, pass,u) {
    const posed = poseAt(s,ACTOR,u)!=='stand';
    const poses = [poseAt(s,ACTOR,u),...s.extras.map((p,i)=>poseAt(s,i,u))].join('/');
    if (lastData === s && pass === lastMode && lastPoses === poses) return;
    lastPoses = poses;
    nodes = blocks(s,u,true);
    src = s;
    lastData = s;
    lastMode = pass;
    const mode = pass === 'clean' ? 'guide' : pass;
    proxy.clear();
    lookItems.clear();
    groups.clear();
    props.setup(s,pass==='look'?lookItems:proxy,pass,u);
    nodes.forEach((b, i) => {
      const m = (meshes[i] ??= { main: new T.Mesh(geom[0], shadow), shadow: new T.Mesh(geom[0], shadow) });
      const o = m.main;
      o.geometry = m.shadow.geometry = geom[b.kind];
      o.material = material(b.color, mode, b.role);
      o.rotation.set(...b.rot, 'YXZ');
      o.scale.fromArray(b.size);
      o.position.fromArray(b.p);
      o.visible = !(pass === 'clean' && b.role > 1) && !props.detailed(b.extra);
      const index=b.sign?POSTER:b.role===4?ACTOR:b.role===2?MAIN_PROP:b.extra;
      if(index!=null && !visibleObject(s,index))o.visible=false;
      const container=pass==='look' && (b.extra!==undefined || (index===ACTOR && posed))?lookItems:proxy;
      if (index!==undefined) {
        if (!groups.has(index)) {
          const root=new T.Group();
          sizeRoot(root,s,index);
          groups.set(index,root);
          container.add(root);
        }
        const p=s.extras[index];
        const start=index===POSTER?[s.px,1.565,.533]:index===ACTOR?[s.ax,0,s.az]:
          index===MAIN_PROP?[s.prop.x,0,s.prop.z]:[p.x,p.y,p.z];
        o.position.set(b.p[0]-start[0],b.p[1]-start[1],b.p[2]-start[2]);
        groups.get(index).add(o);
      } else container.add(o);
      if (o.visible && ((mode === 'guide' && b.role > 1) || container===lookItems)) {
        m.shadow.matrixAutoUpdate = false;
        m.shadow.frustumCulled = false;
        container.add(m.shadow);
      }
    });
    scene.background = new T.Color(
      mode === 'wire' ? 0x0d161d : mode === 'ids' || mode === 'depth' ? 0 : s.night ? 0x202a42 : 0x829eae,
    );
    base.intensity = s.night ? 0.63 : 1.34;
    key.intensity = s.night ? 1.14 : 2.11;
  }
  function render(s, k, t, pass = 'guide', inspection = undefined) {
    const v = cameraAt(s, k, t);
    const absolute = startAt(s, s.shots.indexOf(k)) + t * (frames(k) - 1);
    const u = absolute / (startAt(s) - 1);
    setup(s, pass,u);
    camera.near=.035;
    camera.far=120;
    setCamera(camera, v);
    if(inspection && pass==='guide'){
      const {centre,radius,rotation}=inspection;
      camera.quaternion.fromArray(rotation);
      camera.fov=44;
      const half=Math.atan(Math.tan(camera.fov*Math.PI/360)*Math.min(1,camera.aspect));
      const distance=1.12*radius/Math.sin(half);
      camera.position.fromArray(centre);
      camera.translateZ(distance);
      camera.far=Math.max(120,distance+radius+10);
      camera.near=Math.min(.035,.1*radius);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld(true);
    }
    depth.uniforms.z0.value = v.d;
    props.update(s,u,v.at);
    for(const [index,root] of groups) {
      placeRoot(root,s,index,u,v.at);
      root.updateMatrixWorld(true);
    }
    const picture=pass==='guide'?props.picture(k):undefined;
    nodes.forEach((b, i) => {
      const { main, shadow } = meshes[i];
      if(b.poster&&pass==='guide')main.material=picture?.material??material(b.color,'guide',b.role);
      if(b.decoration&&pass==='guide')main.visible=!picture && visibleObject(s,POSTER);
      if (shadow.parent) {
        shadow.matrix.multiplyMatrices(plane, main.matrixWorld);
        shadow.matrixWorldNeedsUpdate = true;
      }
    });
    if (pass === 'look') {
      const stage=getRich();props.art(k,stage);
      return stage.render(s, k, t, u, v);
    }
    if (!inspection && (pass === 'guide' || pass === 'clean')) draw(scene, camera, v);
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
    for (const b of blocks(s,0,true)) {
      if (b.role !== 2) continue;
      const m = new T.Mesh(geom[b.kind], new T.MeshStandardMaterial({ color: b.color }));
      m.scale.fromArray(b.size);
      m.rotation.set(...b.rot, 'YXZ');
      m.position.fromArray(b.p);
      m.position.x -= s.prop.x;
      m.position.z -= s.prop.z;
      group.add(m);
    }
    sizeRoot(group,s,MAIN_PROP);
    return new Uint8Array(await new GLTFExporter().parseAsync(group, { binary: true }));
  }
  // Keep the monitor decoration entirely outside the render scene. Use only
  // meshes in the current pass for picking (no shadows, grid labels or lights).
  function subjects() {
    const look = lastMode === 'look';
    const list = look ? rich.subjects.filter(item=>item.root.visible) : [];
    nodes.forEach((b, i) => {
      const root = meshes[i].main;
      if (!root.visible || (look && b.extra == null && !(b.role===4 && !rich.actor.visible))) return;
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
    const list = look ? [{ root: rich.facade, index: null }, ...rich.subjects.filter(o => o.root.visible && o.index != null)] : [];
    nodes.forEach((b, i) => {
      if (look && b.extra == null && !(b.role===4 && !rich.actor.visible)) return;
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
