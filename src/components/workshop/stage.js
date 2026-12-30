import { positionAt } from '../../models/stageMotion';
import { poseAt, sizeOf, visibleObject } from '../../models/objectTransform';
import { placeRoot, sizeRoot } from './objectPlacement';
import { cameraAt, setCamera } from './camera';
import { ACTOR, MAIN_PROP, POSTER } from './cameraPicking';
import { propLibrary } from './props.js';
import * as T from 'three';
import { group, box, oval, pipe, curve, combine, mat, makeActor, texture, put } from './forms.js';
import { labelCanvas, paper, poster } from './art.js';

const amber = mat(0xffdc88, false),
  white = mat(0xffe7b4, false),
  red = mat(0xff6943, false);
const iron = 0x203440,
  walnut = 0x87422b,
  cream = 0xe9c186,
  vermilion = 0xc43d2b,
  jade = 0x236360;
function panel(p, s, w, h, x, y, z, fg = '#ffdf9e', bg = '#311f22', size = 1200) {
  return put(
    p,
    new T.PlaneGeometry(w, h),
    texture(labelCanvas(s, fg, bg, size, Math.round((size * h) / w))),
    x,
    y,
    z,
  );
}
function gradient() {
  const c = paper(8, 512),
    g = c.getContext('2d'),
    p = g.createLinearGradient(0, 0, 0, 512);
  p.addColorStop(0, '#142c5a');
  p.addColorStop(0.66, '#526b85');
  p.addColorStop(0.87, '#e19876');
  p.addColorStop(1, '#413749');
  g.fillStyle = p;
  g.fillRect(0, 0, 8, 512);
  return c;
}
function glowMap() {
  const c = paper(128, 128),
    ctx = c.getContext('2d'),
    f = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [p, a] of [
    [0, 1],
    [0.12, 0.6],
    [0.4, 0.16],
    [0.8, 0.03],
    [1, 0],
  ])
    f.addColorStop(p, 'rgba(255,184,80,' + a + ')');
  ctx.fillStyle = f;
  ctx.fillRect(0, 0, 128, 128);
  return new T.CanvasTexture(c);
}
function buildSet(scene) {
  const set = group(scene),
    surroundings = group(set),
    facade = group(set),
    shadow = mat(0x111e2a),
    glowTexture = glowMap();
  const glow = (x, y, z, size, opacity = 0.35) => {
    const m = new T.SpriteMaterial({
      map: glowTexture,
      opacity,
      depthWrite: false,
      transparent: true,
      blending: T.AdditiveBlending,
    });
    const o = new T.Sprite(m);
    scene.add(o);
    o.position.set(x, y, z);
    o.scale.setScalar(size);
  };
  // Keep the physical set separate from the sky, street and floor. The
  // outside view can then see behind the walls and underneath the stage.
  let p = surroundings;
  const floor = 0x51606b;
  box(p, 0x2a3949, 0, -0.19, 1, 60, 0.1, 38);
  for (let i = -10; i <= 10; i++)
    for (let m = 0; m < 5; m++) {
      box(
        p,
        [floor, 0x546674, 0x566775, 0x485f69][Math.abs(i * 23 + m * 17) % 4],
        i * 0.83 + 0.415 * (m % 2),
        -0.08,
        0.39 + 0.79 * m,
        0.82,
        0.16,
        0.78,
      );
    }
  for (let i = -8; i < 8; i++) {
    box(p, 0x808786, i * 1.25, -0.06, 3.97, 1.243, 0.12, 0.22);
    box(p, cream, i * 3, -0.136, 5.95, 1.8, 0.015, 0.09);
  }
  p = facade;
  box(p, 0x334b51, -0.15, 2.5, -1.9, 8.65, 5, 4);
  box(p, jade, -0.15, 1.55, 0.13, 8.52, 3.05, 0.095);
  for (const x of [-4.2, -2.8, -0.47, 2.33, 3.91]) {
    box(p, 0x185453, x, 1.63, 0.305, 0.22, 3.3, 0.335, 0.02);
    box(p, cream, x, 1.5, 0.49, 0.08, 2.89, 0.016);
    box(p, iron, x, 0.19, 0.33, 0.33, 0.38, 0.43);
    box(p, cream, x, 2.838, 0.33, 0.36, 0.18, 0.435);
  }
  for (let i = -16; i <= 14; i++)
    for (let y = 0; y <= 2; y++)
      box(p, i % 3 ? 0x265153 : 0x1f484f, i * 0.267, y * 0.18 + 0.09, 0.204, 0.26, 0.174, 0.05);
  box(p, cream, -0.15, 0.555, 0.224, 8.53, 0.05, 0.064);
  // Folded wooden lobby doors, windows and ticket counter.
  for (let n = 0; n < 2; n++) {
    const x = -2.17 + 1.061 * n;
    box(p, walnut, x, 1.25, 0.283, 1.04, 2.52, 0.18, 0.012);
    box(p, 0x3a241f, x, 0.432, 0.38, 0.83, 0.675, 0.05);
    box(p, 0xb16036, x, 0.43, 0.415, 0.76, 0.6, 0.04);
    box(p, 0x312c33, x, 1.596, 0.394, 0.872, 1.484, 0.07);
    for (let ix = 0; ix < 3; ix++)
      for (let iy = 0; iy < 4; iy++) {
        box(
          p,
          mat([0x7c5240, 0x895940, 0xaa6b43, 0x955939][(ix + iy * 3 + n) % 4], false),
          x + (ix - 1) * 0.282,
          1.066 + 0.35 * iy,
          0.437,
          0.245,
          0.326,
          0.018,
        );
      }
    box(p, 0x794835, x, 1.22, 0.46, 0.95, 0.07, 0.02);
    const h = n ? x - 0.387 : x + 0.387;
    pipe(p, 0xe7af52, [h, 1.056, 0.528], [h, 1.456, 0.528], 0.021);
    for (let v of [1.056, 1.456]) box(p, cream, h, v, 0.486, 0.032, 0.032, 0.08);
  }
  box(p, 0x532c29, -1.64, 2.61, 0.32, 2.05, 0.19, 0.18);
  panel(p, 'ENTRANCE', 0.93, 0.15, -1.64, 2.61, 0.412, '#f7d093', '#512926');
  box(p, 0xb33e27, 3.13, 1.196, 0.415, 1.31, 2.39, 0.64, 0.02);
  box(p, 0x15292d, 3.13, 1.619, 0.741, 1.19, 1.15, 0.04);
  for (let k = 0; k < 7; k++)
    pipe(p, 0xc48544, [2.621 + k * 0.17, 1.04, 0.776], [2.621 + k * 0.17, 2.184, 0.776], 0.008);
  box(p, cream, 3.13, 0.99, 0.685, 1.38, 0.08, 0.54);
  panel(p, 'ตั๋ว • TICKETS', 1.24, 0.285, 3.13, 2.373, 0.753, '#5d2e28', '#ffcf83');
  for (let i = 0; i < 13; i++) box(p, 0x9d2b25, 2.539 + i * 0.099, 0.46, 0.736, 0.024, 0.87, 0.021);
  // Cantilevered art-deco marquee.
  box(p, 0x561e2a, -0.07, 3.188, 0.69, 8.89, 0.68, 1.69, 0.056);
  box(p, 0xffd690, -0.07, 3.214, 1.546, 8.625, 0.37, 0.032);
  for (let y of [2.9, 3.53]) {
    box(p, vermilion, -0.07, y, 0.711, 8.99, 0.137, 1.834, 0.04);
    box(p, red, -0.07, y, 1.635, 8.92, 0.023, 0.025);
  }
  for (let i = 0; i <= 36; i++) {
    const x = (i - 18) * 0.24 - 0.07;
    oval(p, i % 2 ? amber : white, x, 3.002, 1.573, 0.036, 0.036, 0.036, 10);
    if (i % 3 === 0) glow(x, 3.002, 1.59, 0.44, 0.22);
  }
  for (let n = 0; n < 5; n++) {
    const x = -3.37 + 1.65 * n;
    box(p, white, x, 2.82, 0.965, 1.25, 0.026, 0.078);
  }
  panel(p, 'ร อ บ สุ ด ท้ า ย     •     1 9 : 3 0', 4.42, 0.346, -0.09, 3.212, 1.568, '#652426', '#ffe2a3');
  for (const x of [-3.24, 3.1])
    panel(p, '✦   ✦   ✦', 1.42, 0.346, x, 3.212, 1.568, '#d85932', '#ffe2a3', 550);
  for (let n = 0; n < 22; n++) box(p, 0x23605b, -4.1 + n * 0.379, 4.27, 0.166, 0.105, 1.47, 0.113);
  for (let n = 0; n < 3; n++)
    box(p, [0xb94430, cream, jade][n], -0.1, 4.71 + 0.21 * n, 0.23, 8.7 - 0.18 * n, 0.188, 0.25);
  box(p, vermilion, -0.1, 4.125, 0.46, 4.92, 0.977, 0.26, 0.084);
  box(p, red, -0.1, 4.57, 0.599, 4.72, 0.029, 0.032);
  const theatre = panel(p, 'แสงดาวรามา', 4.5, 0.744, -0.1, 4.098, 0.61, '#ffde93', '#972d2b').material.map;
  for (let n = 0; n < 5; n++) {
    const x = (n - 2) * 0.168 - 0.1;
    box(p, 0xc54131, x, 4.856, 0.417, 0.139, 0.86 - Math.abs(n - 2) * 0.198, 0.159);
    box(p, amber, x, 4.94, 0.505, 0.024, 0.553 - Math.abs(n - 2) * 0.148, 0.016);
  }
  p = surroundings;
  // Background street, shutters and hanging overhead wires.
  for (let i = 0; i < 14; i++) {
    const x = (i < 7 ? -1 : 1) * (5.98 + (i % 7) * 3.15),
      h = 3.9 + ((i * 33.32) % 4),
      z = -1.45 - 0.34 * (i % 3);
    const wood = [0x364758, 0x7f443a, 0x2e525b, 0x394153, 0x735441][i % 5];
    box(p, wood, x, h / 2, z, 3.12, h, 3.4);
    box(p, 0x243946, x, h + 0.04, z, 3.16, 0.12, 3.54);
    box(p, iron, x, 2.68, z + 1.789, 3.1, 0.13, 1.22);
    box(p, 0x172e38, x, 1.234, z + 1.707, 2.78, 2.48, 0.08);
    for (let k = 0; k < 15; k++) box(p, wood, x, 0.087 + k * 0.156, z + 1.805, 2.736, 0.129, 0.056);
    for (let jx = -1; jx <= 1; jx++)
      for (let k = 3.35; k < h - 0.4; k += 1.43) {
        box(p, iron, x + jx * 0.89, k, z + 1.716, 0.716, 1.03, 0.11);
        box(
          p,
          (i + jx + Math.ceil(k)) % 3 === 0 ? amber : mat(0x465e68),
          x + jx * 0.89,
          k,
          z + 1.78,
          0.609,
          0.944,
          0.011,
        );
      }
  }
  for (const x of [-5.01, 5.23, -13, 12]) {
    pipe(p, iron, [x, 0, 2.79], [x, 6.43, 2.79], 0.061);
    for (let i = 0; i < 3; i++) box(p, iron, x, 5.96 - 0.46 * i, 2.79, 0.14, 0.08, 0.71);
    pipe(p, iron, [x, 3.3, 2.79], [x, 3.74, 3.62], 0.038);
    oval(p, amber, x, 3.632, 3.62, 0.179, 0.08, 0.179);
    pipe(p, iron, [x, 3.672, 3.62], [x, 3.84, 3.62], 0.195, 0.067);
    glow(x, 3.584, 3.62, 1.48, 0.75);
  }
  for (const x of [-18, -12, -6]) {
    for (let n = 0; n < 3; n++)
      curve(
        p,
        0x171c2c,
        [
          [x, 5.96 - 0.24 * n, 2.9],
          [x + 3.6, 4.8 - 0.22 * n, 2.95],
          [x + 8.6, 5.96 - 0.24 * n, 2.94],
        ],
        0.012,
      );
  }
  for (let i = 0; i < 9; i++) {
    let x = -16 - i * 0.17;
    box(p, 0x1a3944, x, 0.4, 2 + i * 0.63, 0.88, 0.87, 0.6);
    pipe(p, iron, [x, 0, 1 + i * 1.18], [x, 2.25, 1 + i * 1.18], 0.135);
    for (let j = 0; j < 8; j++) {
      oval(
        p,
        [0x1f5250, 0x243e45, 0x175555, 0x254e38][(i + j) % 4],
        x + 0.5 * Math.sin(j * 8),
        1.91 + 0.62 * Math.cos(3.48 * j + i),
        1 + i * 1.18 + 0.81 * Math.cos(j * 7.4),
        0.89,
        0.82 + 0.24 * Math.sin(j + i),
        0.9,
        9,
      );
    }
  }
  p = facade;
  for (const x of [-3.51, 3.98]) {
    pipe(p, 0x854632, [x, 0, 1.013], [x, 0.42, 1.013], 0.168, 0.245, 18);
    for (let i = 0; i < 16; i++) {
      const a = i * 2.38;
      const o = oval(
        p,
        i % 2 ? 0x407056 : 0x21504c,
        x + 0.17 * Math.cos(a),
        0.62 + 0.09 * Math.sin(i),
        1 + 0.164 * Math.sin(a),
        0.077,
        0.23 + (i % 5) * 0.049,
        0.047,
        12,
      );
      o.rotation.order = 'YXZ';
      o.rotation.y = -a;
      o.rotation.z = -0.35 - (i % 5) * 0.172;
    }
  }
  combine(facade);
  combine(surroundings);
  const sign = group(scene),
    frame = group(sign);
  box(frame, 0x142f35, 0, 1.566, 0.316, 2.061, 1.49, 0.25, 0.027);
  box(frame, 0xda9957, 0, 1.566, 0.46, 1.974, 1.393, 0.06, 0.017);
  box(frame, 0x281929, 0, 1.566, 0.505, 1.924, 1.344, 0.045);
  for (const s of [-1, 1]) {
    box(frame, white, s * 0.995, 1.572, 0.473, 0.032, 1.389, 0.014);
    for (let i = 0; i < 8; i++) oval(frame, amber, s * 0.994, 0.96 + i * 0.173, 0.49, 0.026, 0.028, 0.024, 9);
  }
  box(frame, 0x122731, 0, 2.409, 0.4, 1.54, 0.07, 0.49, 0.024);
  box(frame, white, 0, 2.367, 0.57, 1.388, 0.014, 0.075);
  combine(frame);
  const ref = paper(900, 600),
    art = texture(ref);
  put(sign, new T.PlaneGeometry(1.835, 1.223), art, 0, 1.565, 0.533);
  const sky = texture(gradient());
  sky.side = T.BackSide;
  sky.fog = false;
  put(scene, new T.SphereGeometry(38, 24, 16), sky, 0, -22, 0);
  return { set, facade, sign, ref, art, theatre };
}
export function studio(el, renderer, extras, draw) {
  const scene = new T.Scene(),
    cam = new T.PerspectiveCamera(45, 16 / 9, 0.08, 75);
  cam.filmGauge = 36;
  scene.fog = new T.FogExp2(0x536687, 0.036);
  const fill = new T.HemisphereLight(0xfff2dd, 0x53749a, 1.24);
  scene.add(fill);
  const sun = new T.DirectionalLight(0xffbc81, 1.33);
  sun.position.set(-3, 6, 6);
  scene.add(sun);
  const beam = new T.DirectionalLight(0x8cb1ff, 1.0);
  beam.position.set(-4, 2, -4);
  scene.add(beam);
  const lamp = new T.PointLight(0xffb068, 4.9, 5, 2);
  lamp.position.set(0.95, 2.34, 1.33);
  scene.add(lamp);
  const rim = new T.PointLight(0xff845b, 3.8, 4.22, 2);
  rim.position.set(-2.3, 2, 1);
  scene.add(rim);
  let lastPlace = 'แสงดาวรามา';
  const { set, facade, sign, ref, art, theatre } = buildSet(scene),
    actor = makeActor(scene);
  const props = propLibrary(scene);
  scene.add(extras);
  const propKey = new T.PointLight(0xffca88, 5.1, 6.6, 2);
  scene.add(propKey);
  const fill2 = new T.DirectionalLight(0xb5dfff, 0.63);
  fill2.position.set(4, 6, 6);
  scene.add(fill2);
  const dark = paper(128, 128),
    ctx = dark.getContext('2d'),
    grad = ctx.createRadialGradient(64, 64, 3, 64, 64, 63);
  grad.addColorStop(0, 'rgba(3,5,8,.9)');
  grad.addColorStop(0.46, 'rgba(5,8,11,.45)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const base = texture(dark);
  base.transparent = true;
  base.depthWrite = false;
  const shade = put(scene, new T.PlaneGeometry(0.95, 1.35), base);
  shade.rotation.x = -Math.PI / 2;
  function changeArt(a, img) {
    poster(ref, a, img);
    art.map.needsUpdate = true;
  }
  const propShadow = put(scene, new T.PlaneGeometry(1, 1), base);
  propShadow.rotation.x = -Math.PI / 2;
  const signCentre=new T.Vector3(0,1.565,.533);
  function render(s, shot, t = 0, u = 0, view = cameraAt(s,shot,t)) {
    const place = s.place?.trim() || 'แสงดาวรามา';
    if (place !== lastPlace) {
      theatre.image = labelCanvas(place, '#ffde93', '#972d2b', 1200, 198);
      theatre.needsUpdate = true;
      lastPlace = place;
    }
    setCamera(cam, view);
    const [x,y,z]=positionAt(s,MAIN_PROP,u),[ax,,az]=positionAt(s,ACTOR,u);
    const [sx]=positionAt(s,POSTER,u);
    const dims = props.show(s,sizeOf(s,MAIN_PROP));
    propKey.visible=props.root.visible=propShadow.visible=visibleObject(s,MAIN_PROP);
    propShadow.position.set(x, 0.006, z);
    propShadow.rotation.z = placeRoot(props.root,s,MAIN_PROP,u,view.at);
    propShadow.scale.set(dims[0] * 1.78, dims[2] * 2.15, 1);
    propKey.position.set(x + 1.3, y+2.12, z + 0.75);
    lamp.visible=sign.visible=visibleObject(s,POSTER);
    sizeRoot(sign,s,POSTER);
    placeRoot(sign,s,POSTER,u,view.at,signCentre);
    lamp.position.x = sx;
    actor.root.visible=shade.visible=visibleObject(s,ACTOR)&&poseAt(s,ACTOR,u)==='stand';
    sizeRoot(actor.root,s,ACTOR);
    shade.scale.copy(actor.root.scale);
    shade.position.set(ax, 0.009, az + 0.13);
    actor.upper.rotation.x = s.actorControl ? 0 : 0.015;
    actor.head.rotation.set(...(s.actorControl?[0,0,0]:[0.143,-0.125,-0.035]));
    if(actor.root.visible)placeRoot(actor.root,s,ACTOR,u,view.at);
    if(!s.actorControl)actor.root.rotation.y+=.09;
    fill.intensity = s.night ? 0.47 : 1.32;
    sun.intensity = s.night ? 0.42 : 1.83;
    scene.fog.color.setHex(s.night ? 0x1e2b49 : 0x776879);
    scene.fog.density = s.night ? 0.041 : 0.023;
    lamp.intensity = 4.37;
    art.color.setScalar(0.93);
    draw(scene, cam, view);
    return { view, dims };
  }
  function dispose() {
    scene.remove(extras);
    props.dispose();
    scene.traverse((obj) => {
      obj.geometry?.dispose();
      for (const m of [obj.material].flat())
        if (m) {
          m.map?.dispose();
          m.dispose();
        }
    });
  }
  const subjects = [
    { root: set, index: null },
    { root: actor.root, index: ACTOR },
    { root: sign, index: POSTER },
    { root: props.root, index: MAIN_PROP },
  ];
  return { render, changeArt, loadProp: props.loadProp, dispose, subjects, facade, actor:actor.root, camera: cam };
}
