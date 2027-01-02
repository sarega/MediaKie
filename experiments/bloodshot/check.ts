import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {checkMesh,checkFraming} from './geometry';
import {exampleTake,sampleSource,templatePath,sampleNote,extraWidth,withModels} from './sample';
import {checkFilm} from './media';
import {prepare} from './prepare';
import {fromAgentCamera,devicePlan,fromCamera,fromPlan,reframe,shotSource,example,sha256} from './shot';

const template=await readFile(templatePath,'utf8');
const shot=await sampleSource();
const {scene,plan,sourceHash,camera}=shot;
assert.equal(shot.frames,96);
assert.equal(sourceHash,'9817ea6298011a37a347e96f56b451af47d50cdf7c88baad3152a45c33433856');
assert.equal(sourceHash,shotSource(exampleTake().scene,template).sourceHash);
assert.equal(sourceHash,shotSource(fromCamera(structuredClone(camera)),template).sourceHash);
assert.equal(sourceHash,shotSource(reframe(fromPlan(plan),sampleNote,extraWidth),template).sourceHash);
assert.equal(shot.source.match(/Key \{ eye:/g)?.length,96);
const revised=reframe(scene,'กว้าง 28 มม.');
assert.notEqual(shotSource(revised,template).sourceHash,sourceHash);
assert.equal(scene.shots[0].id,revised.shots[0].id);
assert.deepEqual(scene.extras,revised.extras);
const reviewed=fromAgentCamera(scene,JSON.stringify({
  mm:32,from:{width:17,orbit:-30,height:11,anchor:'left'},to:{width:16,orbit:-23,height:10}
}));
assert.notEqual(shotSource(reviewed,template).sourceHash,sourceHash);
assert.deepEqual(reviewed.extras,scene.extras);
assert.equal(reviewed.shots[0].frameCount,96);
assert.throws(()=>fromAgentCamera(scene,'{"command":"invalid"}'));
await assert.rejects(()=>prepare(['--camera','../other.json']),/regular JSON/);
await assert.rejects(()=>prepare(['--camera','a.json','--brief','duplicate']),/Choose one/);
await assert.rejects(()=>prepare(['--shell','untrusted']));
const untrusted='unreviewed_system_call()';
const altered=fromPlan({...plan,title:untrusted,idea:untrusted});
assert.ok(!shotSource(altered,template).source.includes(untrusted));
assert.throws(()=>shotSource(scene,template+untrusted),/Review changes/);
assert.throws(()=>devicePlan(''));
assert.throws(()=>devicePlan('a'.repeat(501)));
assert.throws(()=>fromPlan({...plan,shell:'run'}));
assert.throws(()=>fromCamera({...camera,objectsGLB:[]}),/Embedded/);
assert.throws(()=>reframe(scene,sampleNote,NaN));
assert.throws(()=>reframe(scene,sampleNote,1));
assert.throws(()=>shotSource({...scene,night:true},template),/daylight/);
assert.throws(()=>shotSource({...scene,ratio:'9:16'},template));
assert.throws(()=>shotSource({...scene,fps:30},template));
assert.throws(()=>shotSource(fromPlan(devicePlan('รถสองคันไล่กัน 1 ช็อต 4 วินาที')),template));
assert.throws(()=>shotSource(fromPlan(devicePlan(example.replace('4 วินาที','7 วินาที'))),template));
assert.throws(()=>shotSource(fromPlan(devicePlan(example.replace('1 ช็อต','2 ช็อต'))),template));
await assert.rejects(()=>checkMesh(new Uint8Array(32)));
await assert.rejects(()=>checkMesh(new Uint8Array(16777217)));
console.log('Passed Device plan, camera edit, timing, reproducible source, unsupported inputs and template guard.');
if(process.argv.includes('--sample')){
  const dir='build/Bloodshot-Pilot/Island-Run-r1';
  const file=(name:string)=>readFile(join(dir,name));
  const base=fromCamera(JSON.parse((await file('Island-Run.previs.json')).toString()));
  const mesh=await Promise.all(['Lead.glb','Chaser.glb'].map(file));
  const build=JSON.parse((await file('Build.json')).toString());
  assert.equal(sha256(await file('Island-Run.blood')),sourceHash);
  assert.equal(shotSource(base,template).sourceHash,sourceHash);
  for(const [i,bytes] of mesh.entries()){
    assert.deepEqual(await checkMesh(bytes),build.glb[i]);
    await assert.rejects(()=>checkMesh(bytes.subarray(0,-1)));
  }
  const modelScene=withModels(base,mesh.map(b=>'/library/reference-'+sha256(b)+'.glb'));
  assert.notEqual(base.id,modelScene.id);
  assert.deepEqual(base.shots,modelScene.shots);
  for(const [i,p] of modelScene.extras.entries()){
    assert.equal(p.kit,'glb');
    assert.equal(base.extras[i].kit,'plane');
    assert.deepEqual(p.motion,base.extras[i].motion);
    assert.deepEqual(p.control,base.extras[i].control);
  }
  const framing=await checkFraming(base,mesh[0],mesh[1]);
  assert.ok(framing.margin>.05);
  await assert.rejects(()=>checkFraming(reframe(fromPlan(plan),sampleNote),mesh[0],mesh[1]),/clips/);
  console.log('Passed GLB, non-destructive replacement and frame-by-frame crop check.',framing);
  const receipt=JSON.parse((await file('Quality.json')).toString());
  assert.equal(receipt.sourceHash,sourceHash);
  assert.ok(Math.abs(framing.margin-receipt.shutterOpen.margin)<1e-6);
  for(const name of ['Previs','Final'] as const){
    const item=receipt.renders[name];
    const filename=name==='Previs'?'Island-Run-Previs-540p.mp4':'Island-Run-Final-1080p.mp4';
    assert.equal(filename,item.file);
    assert.deepEqual(await checkFilm(join(dir,filename),name,build.frames),item.video);
  }
  assert.equal(receipt.project.sha256,sha256(await file('Island-Run.kaiproject.zip')));
  console.log('Passed both 96-frame decodes, 24 fps timestamps, dimensions, BT.709, file and project checksums.');
}
