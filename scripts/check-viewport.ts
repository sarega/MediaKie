import assert from 'node:assert/strict';
import { BoxGeometry, Group, Mesh, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { makeCameraScene, putCameraKey, startAt, validateCameraScene, type CameraFormat, type CameraScene, type CameraShot } from '../src/models/cameraLab';
import { panelGap, readCameraLayout, resolveCameraLayout } from '../src/models/cameraLayout';
import { bake, cameraAt, focusPoint, readSceneFile, setCamera, unlockPose } from '../src/components/workshop/camera';
import { ACTOR, MAIN_PROP, centerOn, focusAt, pickSubject, subjectBounds } from '../src/components/workshop/cameraPicking';
import { dragCamera, shortcutTool, toolLocked, viewportTools, zoomLens } from '../src/components/workshop/viewportMotion';

for (const [i, tool] of ['head','zoom','slide','orbit','dolly','roll','focus'].entries()) {
  const key=String(i+1);
  assert.equal(shortcutTool({code:'Digit'+key, key:'ๅ/-ภถุึ'[i]}),tool,'Thai layout uses the same physical keys');
  assert.equal(shortcutTool({code:'Numpad'+key, key}),undefined,'Keypad is reserved for viewport navigation');
  assert.equal(shortcutTool({code:'', key}),tool);
}
for (const [code,key] of [['Digit0','0'],['Digit8','8'],['Numpad9','9'],['Numpad1','End'],['KeyF','f'],['KeyK','k']]) {
  assert.equal(shortcutTool({code,key}),undefined);
}

assert.deepEqual(readCameraLayout({ hidden: { keys:'true' }, sizes:{ inspector: -1, keys: NaN, curves: Infinity } }), readCameraLayout());
const prefs = readCameraLayout({ sizes: { inspector: 590, keys: 120, curves: 330, animatic: 241 } });
const beforeResize = JSON.stringify(prefs);
for (const width of [288, 720, 835, 1080, 1410, 2500]) {
  for (const height of [295, 472, 630, 728, 1060, 1520]) {
    for (const graph of [false,true]) for (let mask = 0; mask < 8; mask++) {
      const hidden = { inspector: !!(mask&1), keys: !!(mask&2), animatic: !!(mask&4) };
      const stacked = width < 835;
      const { minHeight, editorHeight, inspector, keys, animatic } =
        resolveCameraLayout({ width, height, stacked }, { ...prefs, hidden }, graph, false, false);
      for (const p of [inspector, keys, animatic]) {
        if (p.visible) assert.ok(p.value >= p.min && p.value <= p.max);
      }
      const lower = keys.value + animatic.value + panelGap*(Number(keys.visible)+Number(animatic.visible));
      assert.ok(Math.max(minHeight, editorHeight) - lower >= 195, 'Bound smaller windows without losing the preview');
      if (!stacked && inspector.visible) assert.ok(width - inspector.value - panelGap >= 480);
    }
  }
}
assert.equal(JSON.stringify(prefs),beforeResize);
const wide={width:1880,height:1100,stacked:false};
const full=resolveCameraLayout(wide,prefs,false,true,false);
assert.ok(full.keys.visible && !full.animatic.visible && !full.inspector.visible);
assert.equal(resolveCameraLayout(wide,prefs,false,false,true).keys.visible,false);
assert.equal(resolveCameraLayout(wide,prefs,true,false,false).keys.value,330);
assert.equal(resolveCameraLayout(wide,prefs,false,false,false).keys.value,120);
console.log('Camera layout passed · saved sizes, malformed preferences, compact screens, curves and clean/expanded view.');

const camera = new PerspectiveCamera(90, 1, 0.1, 20);
camera.updateMatrixWorld();
const group = new Group();
const cube = new Mesh(new BoxGeometry());
group.add(cube);
group.position.set(1, 0, -3);
group.updateMatrixWorld(true);
const back = new Mesh(new BoxGeometry(4,4,1));
back.position.z = -6;
back.updateMatrixWorld();
const subjects = [{root:back, index:ACTOR}, {root:group,index:0}];
const hit = pickSubject(camera, subjects, 0.4, 0);
assert.equal(hit.index, 0, 'Frontmost child should select extra 0');
assert.ok(Math.abs(hit.depth - 2.5) < 1e-8, 'Use axial focus, not ray length');
assert.equal(pickSubject(camera, subjects, 0, 0).index, ACTOR);
assert.equal(pickSubject(camera, subjects, -0.97, -0.94), undefined);
assert.equal(pickSubject(camera, subjects, 1.1, 0), undefined);
assert.equal(pickSubject(camera, subjects, NaN, 0), undefined);
assert.equal(pickSubject(camera, [{root:group,index:null}, subjects[0]], 0.28, 0), undefined,
  'The wall must block objects behind it');
const box = subjectBounds(camera, subjects, 0);
assert.ok(Math.abs(box.left - (1+0.5/3.5)/2)<1e-7 && Math.abs(box.top-0.4)<1e-7 &&
  Math.abs(box.height-0.2)<1e-7 && Math.abs(box.left+box.width-0.8)<1e-7);
group.visible = false;
assert.equal(subjectBounds(camera, subjects, 0), undefined);
assert.equal(pickSubject(camera, subjects, 0.28, 0).index, ACTOR);
group.visible = true;
for (const [x,z] of [[-8,-1],[0,2],[0,-25]]) {
  group.position.set(x,0,z);
  group.updateMatrixWorld(true);
  assert.equal(subjectBounds(camera, subjects, 0), undefined);
}
group.position.set(0,0,-0.4);
group.rotation.y = 0.37;
group.updateMatrixWorld(true);
assert.deepEqual(subjectBounds(camera, subjects, 0), {left:0,top:0,width:1,height:1});
group.position.set(0,0,-3);
group.updateMatrixWorld(true);
const off = subjectBounds(camera, subjects, 0);
assert.ok(off.left < 0.5 && off.left+off.width > 0.5);
assert.deepEqual(focusAt(0.1),{focus:'manual',focusM:0.2});
assert.deepEqual(focusAt(98),{focus:'manual',focusM:30});
assert.deepEqual(focusAt(3.00068),{focus:'manual',focusM:3.001});

const format: CameraFormat = {fps:24, ratio:'16:9', resolution:'1080p'};
for (const ratio of ['16:9','9:16','1:1'] as const) {
  const scene=makeCameraScene({...format,ratio});
  const shot=scene.shots[0];
  for (const [pan,tilt,roll,orbit,elevation] of [[-5,3,0,-12,10],[355,12,26,60,-11],[-359,-80,-60,120,50]]) {
    Object.assign(shot.start,{pan,tilt,roll,orbit,elevation,truck:0.26,pedestal:0.4});
    const before=cameraAt(scene,shot,0);
    const subject=focusPoint(scene,'actor');
    const aiming=centerOn(before,subject);
    const replaced = putCameraKey(shot,0,{...before.key,...aiming});
    const moved = {...scene,shots:[replaced]};
    validateCameraScene(moved);
    const after=cameraAt(moved,replaced,0);
    assert.deepEqual(after.at,before.at);
    assert.equal(after.roll,roll);
    assert.equal(after.focal,before.focal);
    setCamera(camera,after);
    const dot=new Vector3(...subject).project(camera);
    assert.ok(Math.abs(dot.x)+Math.abs(dot.y)<0.0001,'Reframe center, including roll and the pan wrap');
    const front = new Mesh(new BoxGeometry(.2,.2,.2));
    front.position.set(...subject as [number,number,number]);
    front.updateMatrixWorld(true);
    const items=[{root:front,index:MAIN_PROP}];
    assert.equal(pickSubject(camera,items,0,0)?.index,MAIN_PROP);
    const depth=pickSubject(camera,items,0,0).depth;
    const focused=putCameraKey(replaced,0,{...after.key,...focusAt(depth)});
    const focus=cameraAt({...scene,shots:[focused]},focused,0);
    assert.deepEqual(focus.rot,after.rot);
    assert.ok(Math.abs(focus.focus-depth)<=0.00051);
    assert.ok(Math.abs(after.focus-new Vector3(...subject).distanceTo(camera.position))<=0.00051);
    for (const mode of viewportTools) {
      for (const delta of [-50,0.25,60]) {
        const key={...before.key,...dragCamera(mode,before,delta,-delta)};
        validateCameraScene({...scene,shots:[putCameraKey(shot,36,key)]});
      }
    }
  }
}
const sample=makeCameraScene(format,'camera');
for (const shot of sample.shots) {
  assert.ok(!toolLocked(shot,0,'slide'));
  assert.ok(toolLocked(shot,1,'slide') && toolLocked(shot,1,'orbit'));
  assert.ok(!toolLocked(shot,1,'head') && !toolLocked(shot,1,'focus'));
  assert.equal(toolLocked(shot,1,'zoom'),shot.mode==='dolly');
  assert.equal(toolLocked(shot,1,'dolly'),shot.mode!=='dolly');
}
assert.equal(zoomLens(35,250),135);
assert.equal(zoomLens(35,-250),14);
console.log('Viewport geometry passed · surface focus, depth occlusion, clip planes, moving frames, framing, ratios, rig locks and drag ranges.');

// Measure the actual Three.js projection at every frame, not the displayed
// channel values. A shot lock can follow a different object from the rig.
let lockError = 0, lockFrames = 0;
function checkLock(s: CameraScene, shot: CameraShot, frame: number, expected: number[]) {
  const t = frame / (shot.frameCount - 1);
  const before = cameraAt(s, {...shot, aimLock:undefined}, t);
  const locked = cameraAt(s, shot, t);
  assert.deepEqual(locked.lockPoint, expected);
  assert.deepEqual(locked.at, before.at);
  assert.deepEqual(locked.target, before.target);
  assert.deepEqual(locked.key, before.key);
  setCamera(camera,locked);
  const p = new Vector3(...expected).project(camera);
  const x = { left:-1/3, center:0, right:1/3 }[shot.aimLock.anchor];
  lockError = Math.max(lockError, Math.abs(p.x-x), Math.abs(p.y));
  lockFrames++;
  assert.ok(lockError < 1e-10 && p.z > -1 && p.z < 1, 'Subject outside the selected screen anchor');
  const axial = -new Vector3(...expected).applyMatrix4(camera.matrixWorldInverse).z;
  assert.ok(Math.abs(axial-locked.focus) < 1e-10, 'Follow aim must focus on the locked subject');
  const pose = unlockPose(s,shot,t);
  const released = putCameraKey({...shot,aimLock:undefined},frame,{...locked.key,...pose});
  const after = cameraAt(s,released,t);
  assert.ok(new Vector3(...after.at).distanceTo(new Vector3(...locked.at))<1e-12);
  assert.ok(Math.abs(Math.abs(new Quaternion().fromArray(after.rot).dot(camera.quaternion))-1)<1e-12);
  setCamera(camera,after);
  assert.ok(new Vector3(...expected).project(camera).distanceTo(p)<1e-10,'Unlock must not jump at the playhead');
}
for (const [ratio,gate] of [['16:9',36],['9:16',24.89],['1:1',17.3]] as const) {
  const scene = makeCameraScene({...format,ratio},'story');
  scene.gate = gate;
  const shot = scene.shots[1];
  Object.assign(shot.start,{mm:14,truck:1,pedestal:-2,orbit:-77,elevation:-10,roll:-172,pan:343});
  Object.assign(shot.end,{mm:135,truck:-2,pedestal:4.5,orbit:118,elevation:89,roll:259,pan:-339});
  Object.assign(scene.extras[3],{id:'tracked',dx:3.5,dy:1.5,dz:-1.8});
  for (const anchor of ['left','center','right'] as const) {
    shot.aimLock = {subject:'moving',targetId:'tracked',anchor};
    validateCameraScene(scene);
    for (let frame=0;frame<shot.frameCount;frame++) {
      const u=(startAt(scene,1)+frame)/(startAt(scene)-1);
      checkLock(scene,shot,frame,focusPoint(scene,'moving',u,3));
    }
  }
  const file=JSON.parse(JSON.stringify(bake(scene)));
  file.scene.shots[1].aimLock.modelUrl='https://example.invalid';
  const restored=readSceneFile(file);
  assert.deepEqual(restored.shots,scene.shots);
  assert.deepEqual(bake(restored).cuts[1].samples,file.cuts[1].samples);
  for(const sample of file.cuts[1].samples) {
    const v=cameraAt(scene,shot,(sample.frame-startAt(scene,1))/(shot.frameCount-1));
    assert.ok(sample.quaternion.every((n,i)=>Math.abs(n-v.rot[i])<1e-7));
    assert.ok(Math.abs(sample.focusM-v.focus)<1e-6);
  }
  file.scene.shots[1].aimLock.anchor='outside';
  assert.throws(()=>readSceneFile(file));
}
const pole=makeCameraScene(format,'story');
const aim=pole.shots[0];
Object.assign(aim.start,{orbit:0,elevation:0,pan:0,tilt:0,roll:37,d:2,pedestal:2});
const unlocked=cameraAt(pole,aim,0);
const [x,y,z]=unlocked.at;
aim.aimLock={subject:'moving',targetIndex:0,anchor:'center'};
for (const [rise,offset] of [[2,0],[-2,0],[2,1e-5],[0,2]]) {
  Object.assign(pole.extras[0],{x,y:y+rise-.5,h:1,z:z+offset});
  checkLock(pole,aim,0,[x,y+rise,z+offset]);
}
Object.assign(pole.extras[0],{y:y-.5,z});
const coincident=cameraAt(pole,aim,0);
assert.deepEqual(coincident.rot,unlocked.rot);
assert.equal(coincident.focus,.2);
assert.deepEqual(unlockPose(pole,aim,0),{pan:0,tilt:0,roll:37});
aim.aimLock={subject:'actor',anchor:'left'};
const turned=cameraAt(pole,aim,0);
const partner=focusPoint(pole,'sign');
const turn=centerOn(turned,partner);
const once=putCameraKey({...aim,aimLock:undefined},0,{...turned.key,...turn});
const centered=cameraAt(pole,once,0);
setCamera(camera,centered);
const partnerFrame=new Vector3(...partner).project(camera);
assert.ok(Math.hypot(partnerFrame.x,partnerFrame.y)<1e-4);
assert.deepEqual(centered.at,turned.at);
assert.deepEqual(once.end,aim.end);
assert.ok(Math.abs(centered.focus-new Vector3(...partner).distanceTo(camera.position))<.00051);
const rolled=cameraAt(pole,{...aim,start:{...aim.start,roll:127}},0);
assert.ok(Math.abs(new Quaternion().fromArray(turned.rot).angleTo(new Quaternion().fromArray(rolled.rot))-Math.PI/2)<1e-10);
const manual=cameraAt(pole,{...aim,start:{...aim.start,focus:'manual',focusM:8}},0);
assert.equal(manual.focus,8);
const rack=cameraAt(pole,{...aim,start:{...aim.start,focus:'sign'}},0);
setCamera(camera,rack);
assert.ok(Math.abs(rack.focus+new Vector3(...partner).applyMatrix4(camera.matrixWorldInverse).z)<1e-10);
console.log('Aim lock passed · '+lockFrames+' projections, worst NDC error '+lockError.toExponential(2)+', unlock, single-key turn, roll, focus and portable bake.');
