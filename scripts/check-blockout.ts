import assert from 'node:assert/strict';
import {blockoutPrompt,blockoutSchema,reframeSchema} from '../providers/blockout-prompt';
import {cliArgs} from '../providers/workshop-agent-cli';
import {agentSchema} from '../providers/workshop-agent-prompt';
import {localBlockout} from '../src/models/blockoutLocal';
import {compileBlockout,reviseBlockout,parseBlockout,validBlockoutRequest,
  type BlockoutPlan,type BlockoutRequest} from '../src/models/blockout';
import {startAt,validateCameraScene,makeCameraScene,type CameraFormat} from '../src/models/cameraLab';
import {bake,readSceneFile} from '../src/components/workshop/camera';
import {blockoutContext,prepareBlockout} from '../src/components/workshop/blockoutCamera';
import {fpsExact,SUPPORTED_FPS} from '../src/models/timebase';

const format:CameraFormat={fps:24,ratio:'16:9',resolution:'720p'};
const req:BlockoutRequest={kind:'blockout',fps:24,ratio:'16:9'};
const text='ผู้หญิงยืนรอหน้าโรงหนังพร้อมกระเป๋า รถสีแดงแล่นผ่าน 4 ช็อต 10 วินาที';
const draft=localBlockout(text,req,'th');
assert.ok(draft?.kind==='blockout');
const plan=draft.plan;
assert.equal(plan.title,'ผู้หญิงยืนรอหน้าโรงหนังพร้อมกระเป๋า รถสีแดงแล่นผ่าน');
assert.equal(plan.idea,text);
const initial=makeCameraScene(format);
const untouched=structuredClone(initial);
const scene=prepareBlockout(initial,0,draft).scene;
assert.deepEqual(initial,untouched);
assert.equal(scene.extras.length,4);
assert.equal(scene.shots[1].aimLock.targetId,scene.extras[0].id);
assert.notEqual(scene.extras[0].id,plan.objects[0].id);
assert.notEqual(scene.id,initial.id);
const a=bake(scene);
assert.deepEqual(a.cuts.map(k=>k.outFrame),[48,114,168,240]);
assert.deepEqual(bake(readSceneFile(a)).cuts,a.cuts);
for(const fps of SUPPORTED_FPS){
  const base=makeCameraScene({...format,fps,ratio:'9:16',resolution:'1080p',frameSize:{width:1080,height:1920}});
  const s=compileBlockout(plan,base);
  assert.equal(startAt(s),Math.round(fpsExact(fps)*10));
  assert.equal(s.ratio,base.ratio);
  assert.deepEqual(s.frameSize,base.frameSize);
  assert.equal(s.fps,fps);validateCameraScene(s);
}
for(const [f,n] of [[0,1],[47,1],[48,2],[113,2],[114,3],[167,3],[168,4],[239,4]]){
  assert.equal(blockoutContext(scene,f,1).selected.shot,n);
}
assert.ok(!blockoutContext(scene,84,100).canAdd);
const request:BlockoutRequest={...req,kind:'reframe',selected:blockoutContext(scene,84,1).selected};
assert.equal(request.selected.subject,'car');
assert.ok(validBlockoutRequest(request));
const note='ลดกล้องลงระดับล้อ ตามรถไป';
const proposal=localBlockout(note,request,'th');
assert.ok(proposal?.kind==='reframe');
const original=structuredClone(scene);
const scoped=prepareBlockout(scene,84,proposal);
assert.deepEqual([scoped.first,scoped.last,scoped.frame],[48,113,84]);
assert.deepEqual(scene,original);
const b=bake(scoped.scene);
assert.equal(scoped.scene.shots[1].start.mm,24);
assert.deepEqual(bake(readSceneFile(b)).cuts,b.cuts);
assert.deepEqual(a.scene.extras,b.scene.extras);
assert.deepEqual(a.scene.shots.map(k=>[k.id,k.frameCount]),b.scene.shots.map(k=>[k.id,k.frameCount]));
for(const i of [0,2,3])assert.deepEqual(a.cuts[i],b.cuts[i]);
const after=b.cuts.flatMap(c=>c.samples);
const changes=a.cuts.flatMap(c=>c.samples).filter((sample,i)=>JSON.stringify(sample)!==JSON.stringify(after[i]));
assert.deepEqual(changes.map(x=>x.frame),Array.from({length:66},(_,i)=>48+i));
assert.ok(!localBlockout('???',req,'en'));
assert.ok(!localBlockout('A car 74 shots',req,'en'));
assert.ok(!localBlockout('Shoot an actor 121 seconds',req,'en'));
assert.ok(!localBlockout('300 mm',request,'en'));
assert.ok(!localBlockout('unknown task',request,'en'));
for(const sample of ['two people talking outside a house, 3 shots, 8s','รถสีขาวจากขวา ๕ ช็อต ๑๒ วินาที','ผู้ชายยืนข้างม้านั่ง กลางคืน','เด็กกับกล่อง']){
  const d=localBlockout(sample,req,'en');
  assert.ok(d?.kind==='blockout');
  validateCameraScene(prepareBlockout(initial,0,d).scene);
}
const move=proposal.camera;
const reply=parseBlockout(JSON.stringify(plan),req);
assert.deepEqual(reply,draft);
assert.deepEqual(parseBlockout(JSON.stringify(move),request),proposal);
for(const key of ['id','command','script','modelUrl','url','keys','targetId','subject','duration','seconds','__proto__','constructor']){
  assert.throws(()=>parseBlockout(JSON.stringify({...move,[key]:'bad'}),request));
  assert.throws(()=>parseBlockout(JSON.stringify({...plan,[key]:'bad'}),req));
}
for(const modify of [
  p=>p.objects.push(p.objects[0]),p=>p.objects[0].kind='glb',p=>p.objects[0].at=[NaN,0,0],
  p=>p.objects[0].at.pop(),p=>p.objects[0].at.push(1),
  p=>p.objects[0].size=[0,1,1],p=>p.objects[0].end=[10,1,1],p=>p.shots[0].subject='unknown',
  p=>p.shots[1].mm=200,p=>p.shots[0].from.height=45,p=>p.shots[1].seconds=60,p=>p.shots=[],
  p=>p.shots[0].to.anchor='right',p=>p.prop.x=22,p=>p.shots=Array(25).fill(p.shots[0]),
] as ((p:BlockoutPlan)=>unknown)[]){
  const bad=structuredClone(plan);modify(bad);assert.throws(()=>compileBlockout(bad,format));
}
for(const frame of [-1,.4,240])assert.throws(()=>reviseBlockout(scene,frame,move));
assert.throws(()=>parseBlockout('not json',req));
assert.throws(()=>parseBlockout('{"mm":30}',request));
assert.throws(()=>parseBlockout(JSON.stringify({...move,mm:1000}),request));
assert.ok(!validBlockoutRequest({...request,selected:{...request.selected,frame:114}}));
assert.ok(!validBlockoutRequest({...request,selected:{...request.selected,hidden:'private'}} as BlockoutRequest));
const input=JSON.parse(blockoutPrompt(request,note,'th').input);
assert.deepEqual(input,{direction:note,context:request});
for(const value of [scene.title,scene.id,scene.extras[0].id,scene.shots[1].id,scene.shots[1].action])assert.ok(!JSON.stringify(input.context).includes(value));
for(const [mode,schema] of [['blockout',blockoutSchema],['reframe',reframeSchema]] as const){
  assert.equal(agentSchema(mode),schema);
  assert.equal(schema.additionalProperties,false);
  const codex=cliArgs('codex',mode,'rules',0),claude=cliArgs('claude',mode,'rules',0);
  assert.ok(codex.includes('--output-schema')&&codex.includes('read-only')&&codex.includes('--no-subagents'));
  assert.ok(claude.includes('--restricted')&&claude[claude.indexOf('--tools')+1]==='');
  assert.deepEqual(JSON.parse(claude[claude.indexOf('--json-schema')+1]),schema);
}
console.log('3D direction passed · all project rates, portrait format, scoped F84 edit, 174 identical frames, privacy, invalid actions and isolated CLI schemas');
