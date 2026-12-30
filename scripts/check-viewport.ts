import assert from 'node:assert/strict';
import { BoxGeometry, Group, Mesh, PerspectiveCamera, Vector3 } from 'three';
import { makeCameraScene, putCameraKey, validateCameraScene, type CameraFormat } from '../src/models/cameraLab';
import { cameraAt, focusPoint, setCamera } from '../src/components/workshop/camera';
import { ACTOR, MAIN_PROP, centerOn, focusAt, pickSubject, subjectBounds } from '../src/components/workshop/cameraPicking';
import { dragCamera, toolLocked, zoomLens, type ViewportTool } from '../src/components/workshop/viewportMotion';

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
    for (const mode of ['head','slide','orbit','roll','dolly','zoom','focus'] as ViewportTool[]) {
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
