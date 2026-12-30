import assert from 'node:assert/strict';
import { Box3, BoxGeometry, Group, Mesh, PerspectiveCamera, Vector3 } from 'three';
import { agentSchema } from '../providers/workshop-agent-prompt';
import { objectSchema } from '../providers/blockout-prompt';
import { cliArgs } from '../providers/workshop-agent-cli';
import { makeCameraScene, startAt, timelineAt, validateCameraScene, type CameraScene } from '../src/models/cameraLab';
import { fpsExact, SUPPORTED_FPS } from '../src/models/timebase';
import { kit, placeItem, swapItem } from '../src/models/setPresets';
import { ACTOR, MAIN_PROP, POSTER, alignPositionKeys, baseAt, centreAt, groundObject, objectAngles,
  positionFrames, putBase, verticalAction, type XYZ } from '../src/models/stageMotion';
import { controlFrames, controlOf, faceEye, followCamera, moveControlKey, orient, poseAt, poseSize,
  putControlKey, rotationAt, scaleObject, showObject, sizeObject, sizeOf, visibleObject } from '../src/models/objectTransform';
import { applyObjectPlan, validObjectPlan } from '../src/models/objectDirection';
import { localBlockout } from '../src/models/blockoutLocal';
import { parseBlockout, validBlockoutRequest, type BlockoutRequest } from '../src/models/blockout';
import { blockoutContext, prepareBlockout } from '../src/components/workshop/blockoutCamera';
import { adjustObject } from '../src/components/workshop/objectGizmo';
import { placeRoot } from '../src/components/workshop/objectPlacement.js';
import { bake, cameraAt, readSceneFile, setCamera } from '../src/components/workshop/camera';

const fmt={fps:24,ratio:'16:9',resolution:'720p'} as const;
const old=makeCameraScene(fmt,'motion');
const near=(n:number,x:number,e=1e-6)=>assert.ok(Math.abs(n-x)<e,n+' != '+x);
const same=(a:number[],b:number[])=>{assert.equal(a.length,b.length);a.forEach((v,i)=>near(v,b[i]));};
const view=(s:CameraScene,f:number)=>{const {k,t}=timelineAt(s,f);return cameraAt(s,k,t);};
const end=startAt(old)-1;
const keys=structuredClone(old.shots);
const empty=bake(old);
assert.equal(empty.version,3);
assert.deepEqual(bake(readSceneFile(empty)).cuts,empty.cuts);

let s=putBase(old,ACTOR,end,[2.5,1.2,4.1]);
assert.equal(bake(s).version,4);
assert.deepEqual(positionFrames(s,ACTOR),[0,end]);
same(baseAt(s,ACTOR,0),[old.ax,0,old.az]);
same(baseAt(s,ACTOR,1),[2.5,1.2,4.1]);
s=putControlKey(s,ACTOR,0,'rotation',[0,0,0]);
s=putControlKey(s,ACTOR,end,'rotation',[60,360,-40]);
same(rotationAt(s,ACTOR,.5),[30,180,-20]);
assert.deepEqual(controlFrames(s,ACTOR,'rotation'),[0,end]);
assert.equal(moveControlKey(s,ACTOR,'rotation',0,end),s);
const retimed=moveControlKey(s,ACTOR,'rotation',end,77);
same(rotationAt(retimed,ACTOR,77/end),[60,360,-40]);
assert.deepEqual(controlFrames(moveControlKey(retimed,ACTOR,'rotation',77),ACTOR,'rotation'),[0]);
assert.equal(putControlKey(s,MAIN_PROP,8,'pose','sit'),s);
s=putControlKey(s,ACTOR,21,'pose','sit');
s=putControlKey(s,ACTOR,46,'pose','lie');
s=putControlKey(s,ACTOR,72,'pose','run');
assert.deepEqual(controlFrames(s,ACTOR,'pose'),[0,21,46,72]);
assert.deepEqual([0,20,21,45,46,71,72,end].map(f=>poseAt(s,ACTOR,f/end)),
  ['stand','stand','sit','sit','lie','lie','run','run']);
assert.deepEqual(s.shots,keys);
const resized=alignPositionKeys({...s,shots:s.shots.map(k=>({...k,frameCount:240}))});
for(const k of resized.actorControl.pose)near(k.u*239,Math.round(k.u*239));
same(rotationAt(resized,ACTOR,1),[60,360,-40]);
same(baseAt(resized,ACTOR,1),[2.5,1.2,4.1]);

const actor=sizeOf(s,ACTOR);
s=scaleObject(s,ACTOR,1.9/actor[1]);
same(sizeOf(s,ACTOR),actor.map(n=>n*1.9/actor[1]));
same(baseAt(s,ACTOR,1),[2.5,1.2,4.1]);
s=sizeObject(s,MAIN_PROP,[2,1.5,3]);
same(sizeOf(s,MAIN_PROP),[2,1.5,3]);
assert.equal(sizeObject(s,MAIN_PROP,[.004,1,1]),s);
s=groundObject(s,ACTOR,end);
near(baseAt(s,ACTOR,1)[1],0);
s=putBase(s,POSTER,0,[1,1,2]);
near(baseAt(s,POSTER,0)[1],1);
s=showObject(s,MAIN_PROP,false);
assert.ok(!visibleObject(s,MAIN_PROP));
const doc=bake(s);
assert.equal(doc.version,5);
const loaded=readSceneFile(JSON.parse(JSON.stringify(doc)));
assert.deepEqual(loaded.actorControl,s.actorControl);
assert.deepEqual(loaded.actorMotion,s.actorMotion);
assert.deepEqual(loaded.propControl,s.propControl);
assert.deepEqual(bake(loaded).cuts,doc.cuts);
assert.deepEqual(old.shots,keys);
assert.equal(old.actorControl,undefined);
for(const bad of [{rotation:[]},{rotation:[{u:0,value:[90,0,1e8]}]},{pose:[{u:0,value:'rocket'}]},
  {faceCamera:'yes'},{hidden:1},{size:[1,0,1]},{url:'not an action'}])
  assert.throws(()=>readSceneFile({...doc,scene:{...doc.scene,actorControl:bad}}));

const casts=['man','woman','plane','car'];
const extras=casts.map((kind,i)=>placeItem(kit.find(k=>k.kind===kind),'Private name '+i,i));
let a:CameraScene={...old,extras};
a=putControlKey(a,0,0,'pose','run');
assert.equal(swapItem(a.extras[0],'car').control?.pose,undefined);
a=adjustObject(a,0,26,view(a,26).at,'rotation',0,15);
a=adjustObject(a,0,26,view(a,26).at,'rotation',1,90);
a=adjustObject(a,0,26,view(a,26).at,'rotation',2,-37);
same(rotationAt(a,0,26/end),[15,90,-37]);
a=adjustObject(a,0,26,view(a,26).at,'position',1,5);
near(baseAt(a,0,26/end)[1],5);
a=adjustObject(a,0,26,view(a,26).at,'size',undefined,.5);
same(sizeOf(a,0),[.295,.895,.18]);
a=adjustObject(a,0,26,view(a,26).at,'size',0,2);
same(sizeOf(a,0),[.59,.895,.18]);
a=followCamera(a,0,true);
for(const f of [0,10,26,40,90,end]){
  const eye=view(a,f).at,p=baseAt(a,0,f/end),angles=objectAngles(a,0,f/end,eye);
  const dz=eye[2]-p[2],dx=eye[0]-p[0],r=angles[1]*Math.PI/180;
  near(Math.sin(r),dx/Math.hypot(dx,dz));near(Math.cos(r),dz/Math.hypot(dx,dz));
}
same(faceEye([11,22,33],[0,0,0],[0,1,0]),[11,22,33]);
a=adjustObject(a,0,32,view(a,32).at,'rotation',0,2);
assert.equal(controlOf(a,0).faceCamera,true);
a=adjustObject(a,0,32,view(a,32).at,'rotation',1,2);
assert.ok(!controlOf(a,0).faceCamera);
validateCameraScene(a);
console.log('XYZ, held poses, size, auto keys, retime, camera-facing, visibility and v3/v4/v5 round trips passed');

// Check floor contact against actual vertices after rotation, not a scalar
// height / 2. A turn around Y must not make the model float or sink.
const block=new Group();
const mesh=new Mesh(new BoxGeometry(2,3,4));
mesh.position.y=1.5;
block.add(mesh);
let tilted=sizeObject(old,MAIN_PROP,[2,3,4]);
tilted=putControlKey(tilted,MAIN_PROP,0,'rotation',[35,45,-42]);
tilted=putBase(tilted,MAIN_PROP,0,[2.7,4,-2]);
tilted=putControlKey(tilted,MAIN_PROP,end,'rotation',[35,405,-42]);
tilted=groundObject(tilted,MAIN_PROP,end);
for(const f of [0,1,48,90,end]){
  const u=f/end;
  placeRoot(block,tilted,MAIN_PROP,u,view(tilted,f).at);
  const box=new Box3().setFromObject(block,true);
  near(box.min.y,4*(1-u));
  same(box.getCenter(new Vector3()).toArray(),centreAt(tilted,MAIN_PROP,u));
  same(orient([.2,.4,.1],rotationAt(tilted,MAIN_PROP,u)),
    new Vector3(.2,.4,.1).applyQuaternion(block.quaternion).toArray());
}
mesh.geometry.dispose();
const pair:CameraScene={...old,extras:extras.slice(0,2).map((p,i)=>({...p,y:2+i,group:1,dx:4,dy:1}))};
const grounded=groundObject(pair,1,0);
near(baseAt(grounded,0,0)[1],0);
near(baseAt(grounded,1,0)[1],1);
const hop=verticalAction(pair,0,10,'jump',1.5,24);
assert.deepEqual(positionFrames(hop,0),[0,10,22,34,end]);
assert.deepEqual(positionFrames(hop,1),positionFrames(hop,0));
for(const f of [0,10,16,22,28,34,56,end]){
  const u=f/end, p=baseAt(hop,0,u);
  near(p[0],pair.extras[0].x+4*u);
  near(baseAt(hop,1,u)[1]-p[1],1);
}
near(baseAt(hop,0,16/end)[1],2+10/end+1.5*.75);
near(baseAt(hop,0,22/end)[1],2+10/end+1.5);
near(baseAt(hop,0,34/end)[1],2+34/end);
assert.equal(verticalAction(hop,0,0,'fall',1,36),hop,'Overwrote existing jump');
assert.equal(verticalAction(hop,0,end,'jump',1,1),hop);
const fall=verticalAction(old,ACTOR,0,'fall',4,24);
assert.deepEqual(positionFrames(fall,ACTOR),[0,24]);
near(baseAt(fall,ACTOR,0)[1],4);
near(baseAt(fall,ACTOR,12/end)[1],3);
near(baseAt(fall,ACTOR,24/end)[1],0);
const airborne=verticalAction(pair,1,0,'fall',9,24);
near(baseAt(airborne,0,0)[1],2);
near(baseAt(airborne,0,24/end)[1],0);
near(baseAt(airborne,1,24/end)[1],1);
assert.deepEqual(readSceneFile(bake(hop)).extras[0].motion,hop.extras[0].motion);
console.log('Tilted mesh floor, moving group, independent horizontal motion, jump and gravity curves passed');

const req:BlockoutRequest={kind:'object',fps:24,ratio:'16:9',selected:blockoutContext(a,0,1,0,'Z').object};
assert.ok(validBlockoutRequest(req));
for(const secret of [a.id,a.title,a.actor,a.extras[0].name,a.extras[0].id,a.shots[0].id])
  assert.ok(!JSON.stringify(req).includes(secret));
assert.equal(validBlockoutRequest({...req,selected:{...req.selected,name:'private'}} as BlockoutRequest),false);
const direct=(brief:string)=>{
  const proposal=localBlockout(brief,req,'th');
  assert.ok(proposal?.kind==='object',brief);
  assert.deepEqual(parseBlockout(JSON.stringify(proposal.direction),req),proposal);
  const result=prepareBlockout(a,0,proposal,0);
  assert.equal(result.base,a);
  assert.deepEqual(result.scene.shots,a.shots);
  assert.deepEqual(result.scene.extras.slice(1),a.extras.slice(1));
  assert.equal(result.object,0);
  return result.scene;
};
const previous=structuredClone(a);
const lifted=direct('หมุน X ๒๕ องศา ยกขึ้น 1 เมตร');
near(rotationAt(lifted,0,0)[0],25);
near(baseAt(lifted,0,0)[1],1);
const face=direct('ทำท่าวิ่ง หันหากล้อง');
assert.equal(poseAt(face,0,0),'run');
same(rotationAt(face,0,0),faceEye(rotationAt(a,0,0),baseAt(face,0,0),view(face,0).at));
assert.equal(controlOf(direct('หันตามกล้อง'),0).faceCamera,true);
assert.equal(visibleObject(direct('ซ่อนวัตถุ'),0),false);
near(sizeOf(direct('สูง 180 ซม.'),0)[1],1.8);
near(sizeOf(direct('ย่อ 20%'),0)[1],sizeOf(a,0)[1]*.8);
near(baseAt(direct('กระโดด 1 เมตร'),0,10/end)[1],1);
const delayed=direct('เฟรม 62 กระโดด 1 เมตร 1 วินาที');
near(baseAt(delayed,0,74/end)[1],baseAt(a,0,62/end)[1]+1);
near(baseAt(delayed,0,86/end)[1],baseAt(a,0,86/end)[1]);
near(baseAt(direct('เฟรม 70 ลงพื้น'),0,70/end)[1],0);
near(baseAt(direct('move Y 1 m'),0,0)[2],baseAt(a,0,0)[2]-1);
const flight=direct('เฟรมที่ ๐ ลอย 2 เมตร เฟรม 48 เลื่อน X 5 เมตร บินสูง 8 เมตร เอียง 30 องศา เฟรม 96 ลงพื้น');
assert.deepEqual(positionFrames(flight,0),[0,26,48,96]);
near(baseAt(flight,0,0)[1],2);
near(baseAt(flight,0,26/end)[1],5); // Existing key survives.
near(baseAt(flight,0,37/end)[1],6.5);
near(baseAt(flight,0,48/end)[1],8);
near(baseAt(flight,0,96/end)[1],0);
near(baseAt(flight,0,96/end)[0],baseAt(a,0,0)[0]+5);
near(rotationAt(flight,0,48/end)[2],30);
const from=baseAt(a,0,0);
const pass=direct('Frame 0 float 3 m above ground, F12 move X 3 m move Y -2 m, F24 move X -1 m roll 30 pitch -20');
same(baseAt(pass,0,24/end),[from[0]+2,3,from[2]+2]);
near(rotationAt(pass,0,24/end)[0],-20);
near(rotationAt(pass,0,24/end)[2],30);
const tracking=followCamera(a,0,true);
for(const [note,follow] of [['เอียง 25 องศา',true],['หมุน Z 30 องศา',false]] as const) {
  const p=localBlockout(note,{...req,selected:{...req.selected,following:true}},'th');
  assert.ok(p?.kind==='object');
  assert.equal(!!controlOf(prepareBlockout(tracking,0,p,0).scene,0).faceCamera,follow);
}
for(const invalid of ['write an executable','f0 run f15 nonsense f24 lie','f0 sit f2 run f1 stand',
  'frame -1 roll 23','f0 sit f0 stand','เฟรม 2 นั่ง เฟรม 20 กระโดด เฟรม 90 วิ่ง',
  'f0 move X 4 f500 pitch 40','เฟรม 48 หันหากล้อง','f1.5 roll 20'])
  assert.equal(localBlockout(invalid,req,'en'),undefined,invalid);
for (const invalid of [
  {},{marks:[]},{marks:[{frame:end+1,at:[0,0,0]}]},{marks:[{frame:0,at:[0,-1,0]}]},
  {marks:[{frame:0,pose:'run'},{frame:0,pose:'sit'}]},{marks:[{frame:0,rotation:[0,1]}]},
  {marks:[],size:[1,9,1]},{marks:[],action:{kind:'jump',duration:end+1,height:4}},
  {marks:[],action:{kind:'jump',frame:end-1,duration:2,height:1}},
  {marks:[],action:{kind:'fall',frame:-1,duration:1,height:1}},
  {marks:[],action:{kind:'floor',frame:10,duration:1,height:0}},
  {marks:[],facing:'manual',url:'file'},{marks:[{frame:5,at:[0,0,0],script:'forbidden'}]},
]) assert.throws(()=>parseBlockout(JSON.stringify(invalid),req));
assert.equal(validObjectPlan({marks:[{frame:0,pose:'sit'}]},{...req.selected,human:false}),false);
assert.throws(()=>applyObjectPlan(a,0,0,{marks:[{frame:0,rotation:[5,6,7]}],action:{kind:'fall',height:3,duration:50}}));
assert.deepEqual(a,previous);
assert.equal(agentSchema('object'),objectSchema);
const claude=cliArgs('claude','object','rules',0);
const codex=cliArgs('codex','object','rules',0);
assert.ok(codex.includes('--output-schema')&&codex.includes('read-only')&&codex.includes('--no-subagents'));
assert.equal(claude[claude.indexOf('--tools')+1],'');
assert.deepEqual(JSON.parse(claude[claude.indexOf('--json-schema')+1]),objectSchema);
console.log('Scoped object Agent, offline Thai / English, private selection, invalid actions and CLI schemas passed');

// All three locally generated examples must put BOTH subjects in the shot,
// including frames between the generated marks. Project the full rotated
// proxy box instead of merely checking a ray to the subject's pivot.
const cam=new PerspectiveCamera();
let framesChecked=0;
const cases=[
  ...SUPPORTED_FPS.map(fps=>({fps,ratio:'16:9',count:3} as const)),
  ...(['16:9','9:16','1:1','239:100'] as const).flatMap(ratio=>
    Array.from({length:8},(_,i)=>({fps:24,ratio,count:i+1} as const))),
];
for(const {fps,ratio,count} of cases)for(const [text,kind] of [
  ['เครื่องบินสองลำบินไล่ยิงกัน','plane'], ['รถวิ่งไล่กัน','car'], ['คนวิ่งหนี','woman'],
]){
  const request={kind:'blockout',fps,ratio} as const;
  const proposal=localBlockout(text+(count===3?'':' '+count+' ช็อต'),request,'th');
  assert.ok(proposal?.kind==='blockout');
  const {scene}=prepareBlockout(makeCameraScene({...fmt,fps,ratio}),0,proposal);
  assert.equal(startAt(scene),Math.round(6*fpsExact(fps)));
  assert.equal(scene.shots.length,count);
  assert.equal(scene.extras[0].kit,kind);
  assert.equal(visibleObject(scene,ACTOR),false);
  assert.equal(visibleObject(scene,MAIN_PROP),false);
  const doc=bake(scene), loaded=readSceneFile(JSON.parse(JSON.stringify(doc)));
  assert.deepEqual(bake(loaded).cuts,doc.cuts);
  const last=startAt(loaded)-1;
  assert.equal(positionFrames(loaded,0).length,{woman:5,car:13,plane:17}[kind]);
  for(let f=0;f<=last;f++) {
    setCamera(cam,view(loaded,f));
    const u=f/last;
    const projected=(j:number)=>new Vector3(...centreAt(loaded,j,u)).project(cam).x;
    assert.ok(projected(0)>projected(1),kind+' chase direction reversed at '+f);
    for(const i of [0,1]) {
      const p=centreAt(loaded,i,u),r=rotationAt(loaded,i,u);
      const [w,h,d]=poseSize(loaded,i,u);
      for(const x of [-w/2,w/2])for(const y of [-h/2,h/2])for(const z of [-d/2,d/2]) {
        const q=new Vector3(...p).add(new Vector3(...orient([x,y,z],r))).project(cam);
        assert.ok(Math.max(Math.abs(q.x),Math.abs(q.y))<1&&q.z>0&&q.z<1,
          kind+' / '+fps+' / '+ratio+' / '+count+' / '+f+' / '+i+' out of frame '+q.toArray().join(','));
      }
    }
    framesChecked++;
  }
  if(kind==='plane'){
    assert.ok(baseAt(loaded,0,.5)[1]>6);
    assert.ok(controlFrames(loaded,0,'rotation').length>3);
    assert.notEqual(rotationAt(loaded,0,0)[2],rotationAt(loaded,0,.5)[2]);
  }
  if(kind==='woman')assert.equal(poseAt(loaded,0,.5),'run');
}
console.log('Air, road and runner paths verified across '+framesChecked+' frames, eight rates, 1–8 cuts and four aspect ratios');
