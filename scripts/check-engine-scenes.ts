import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {Box3,PerspectiveCamera,Vector3} from 'three';
import {fixture} from './engine-fixture';
import {installStudies,studyAdapter} from '../providers/bloodshot-render';
import {validateStaticGlb} from '../providers/scene-glb';
import {sha256} from '../providers/engine-files';
import {compilerAdapter,installSceneCompiler} from '../providers/scene-compiler';
import {validateSceneSources} from '../providers/scene-sources';
import {bloodSource,verticalFov} from '../providers/blood-source';
import {trustedMediaTools} from '../providers/engine-worker';
import {makeCameraScene,type CameraScene} from '../src/models/cameraLab';
import {stageSpec} from '../src/components/workshop/stageSpec';
import {clearLoaded,parseProp} from '../src/components/workshop/props';
import {fitModel,placeRoot} from '../src/components/workshop/objectPlacement';
import {sizeOf} from '../src/models/objectTransform';
import {cameraAt} from '../src/components/workshop/camera';
import {centreAt,MAIN_PROP} from '../src/models/stageMotion';
import {defaultPreset,type SceneRef} from '../src/models/productionScene';
import {fpsExact} from '../src/models/timebase';
import type {StageSpec} from '../src/models/stageSpec';

const route='stage-render',jobs=route+'/jobs',inspections=path.resolve('build/ProductionEngines/inspections');
const f=await fixture(),{app,d,register,json,request,read,wait,provision,scratch,media}=f;
installSceneCompiler(app,d,register);
installStudies(d,register,async()=>false);
const exec=promisify(execFile);
const scene=makeCameraScene({ratio:'16:9',fps:24,resolution:'720p'});
scene.actorControl={hidden:true};
const k=scene.shots[0];
k.frameCount=12;
k.end.mm=42;
const first=stageSpec(scene,k.id,[]);
const moved:CameraScene=structuredClone(scene);
moved.propMotion=[{u:0,offset:[0,0,0]},{u:1,offset:[.75,.15,0]}];
moved.shots[0].end.pan=2;
moved.fps=29.97;
const second=stageSpec(moved,k.id,[]);
const label=(name:string)=>path.join(inspections,'camera-'+name+'.png');
async function framed(file:string,s:CameraScene,frame:number){
  const {ffmpeg}=await trustedMediaTools();
  const {stdout:rgb}=await exec(ffmpeg,['-v','error','-i',file,'-vf','scale=480:270,format=rgb24','-frames:v','1','-f','rawvideo','pipe:1'],{encoding:'buffer'});
  assert.equal(rgb.length,480*270*3);
  const xs:number[]=[],ys:number[]=[];
  for(let i=0;i<rgb.length;i+=3){
    if(rgb[i]<90||rgb[i]<1.26*rgb[i+1]||rgb[i]<1.41*rgb[i+2])continue;
    xs.push(i/3%480);ys.push(Math.floor(i/3/480));
  }
  const u=frame/(k.frameCount-1),v=cameraAt(s,s.shots[0],u);
  assert.ok(Math.abs(v.vfov-verticalFov(s.gate,v.focal))<1e-6);
  const lens=new PerspectiveCamera(v.vfov,v.aspect,.01,500);
  lens.position.fromArray(v.at);lens.quaternion.fromArray(v.rot);lens.updateMatrixWorld();
  const half=s.prop.height/2;
  const corners=Array.from({length:8},(_,a)=>new Vector3(a&1?half:-half,a&2?half:-half,a&4?half:-half)
    .applyAxisAngle(new Vector3(0,1,0),s.prop.yaw*Math.PI/180).add(new Vector3(...centreAt(s,MAIN_PROP,u))).project(lens));
  const x=corners.map(p=>(p.x+1)*240),y=corners.map(p=>(1-p.y)*135);
  const expected=[Math.min(...x),Math.min(...y),Math.max(...x),Math.max(...y)];
  const actual=[Math.min(...xs),Math.min(...ys),Math.max(...xs)+1,Math.max(...ys)+1];
  const offset=Math.max(...expected.map((v,i)=>Math.abs(v-actual[i])));
  console.log('Camera Lab frame',frame,actual,'vs',expected,'max edge difference',offset);
  return {rgb,n:xs.length,offset};
}

try{
  assert.equal((await json(route+'/status')).available,false);
  await fs.mkdir(inspections,{recursive:true});
  const start=performance.now();
  // An app launched from a source checkout can have scratch under .git.
  // Exercise the compiler's external cache path during install only.
  const marker=path.join(scratch,'.git');
  await fs.writeFile(marker,'fixture');
  try{await provision(compilerAdapter);}finally{await fs.unlink(marker);}
  console.log('Cold compiler install and smoke',Math.round(performance.now()-start));
  assert.equal((await json(route+'/status')).available,false);
  await provision(compilerAdapter,'enable');
  const {stamp}=await json(route+'/status');
  assert.ok(stamp);
  let revision=1,source:SceneRef|null=null;
  const body=(spec:StageSpec,profile='still',frame=0)=>({projectId:'p',revision,stamp,intent:{spec,profile,frame,confirmed:true,source}});
  const badModel={...first,objects:[{...first.objects[1],assetId:'not_in_project',assetDigest:'b'.repeat(64),parts:[]}]};
  for(const spec of [{...first,path:'/tmp/file'},badModel,{...first,shotId:'../x'},
    {...first,source:'arbitrary'},{...first,look:{...first.look,seed:1.5}},{...first,objects:[]},
    {...first,objects:[{...first.objects[1],poses:[[0,1,2,0,0,0,0]]}]},{...first,camera:[{mm:'raw'}]}]){
    assert.equal((await request(jobs,body(spec as StageSpec))).status,422);
  }
  assert.equal((await request(jobs,{...body(first),stamp:'old'})).status,409);
  assert.ok(!bloodSource(first).source.includes(first.shotId));
  async function cancel(spec:StageSpec,stage:string,profile='still'){
    let job=await json(jobs,body(spec,profile));
    const url=jobs+'/'+job.id,end=performance.now()+30000;
    while(job.detail!==stage&&job.stage==='working'&&performance.now()<end){
      await new Promise(r=>setTimeout(r,150));job=await json(url);
    }
    assert.equal(job.detail,stage);
    await new Promise(r=>setTimeout(r,500));
    await json(url,{},'DELETE');
    assert.equal((await request(url)).status,404);
    assert.equal((await read()).revision,revision);
    console.log('Cancelled',stage);
  }
  await cancel(second,'Compiling scene');
  assert.deepEqual(await fs.readdir(scratch),[]);
  const variants=[];
  for(const [i,s] of [scene,moved].entries()){
    const spec=i?second:first;
    const frame=spec.frames-1;
    const before=await read();
    const a=await wait(route,await json(jobs,body(spec,'still',frame)),420000);
    console.log('Cold build',i,a.info);
    assert.equal(a.info.cache,false);
    assert.ok(a.info.peaks.diskBytes>0&&a.info.peaks.residentBytes>0);
    assert.deepEqual(await read(),before);
    const file=label('shot-'+i);
    const raw=await request(jobs+'/'+a.id+'/preview');
    await fs.writeFile(file,new Uint8Array(await raw.arrayBuffer()));
    variants.push(await framed(file,s,frame));
    const saved=await json(jobs+'/'+a.id+'/save',{revision});
    revision++;source=saved.asset.sceneRender.source;
    assert.equal(source.revision,i+1);
    validateSceneSources(await read());
    const opened=(await read()).sceneSources.at(-1);
    assert.equal(opened.codeDigest,bloodSource(spec).codeDigest);
    assert.equal(opened.engine,compilerAdapter.releases[0].version);
    assert.deepEqual(opened.spec,spec);
    assert.equal((await request(jobs,body({...spec,shotId:'other-shot'}))).status,409);
    if(!i)await cancel(spec,'Rendering on Metal','final');
    const reopened=Object.fromEntries(Object.entries(opened.spec).reverse()) as StageSpec;
    const b=await wait(route,await json(jobs,body(reopened,'previs')));
    console.log('Cache reuse',i,b.info,b.metadata);
    assert.equal(b.info.cache,true);
    assert.ok(b.info.buildMs<a.info.buildMs);
    assert.equal(b.metadata.fps,fpsExact(s.fps));
    const clip=await json(jobs+'/'+b.id+'/save',{revision});revision++;
    assert.equal(clip.asset.sceneRender.frames,spec.frames);
    assert.equal(clip.asset.sceneRender.binaryDigest,saved.asset.sceneRender.binaryDigest);
    assert.equal(clip.library.sceneSources.length,i+1);
    assert.deepEqual(clip.library.studio,before.studio);
    assert.ok((await fs.stat(path.join(media,path.basename(clip.asset.url)))).size>5000);
  }
  const delta=variants[0].rgb.reduce((n,v,i)=>n+Math.abs(v-variants[1].rgb[i]),0)/variants[0].rgb.length;
  console.log('Changed shot',delta,'mean RGB difference');
  assert.ok(delta>1);
  for(const v of variants)assert.ok(v.n>300&&v.offset<3,'Check Camera Lab framing');
  console.log('PASS B2 shot matching, cold compilation, warm render, cancellation, revision and NTSC timing');
  const frames=[];
  for(const frame of [0,second.frames-1]){
    const job=await wait(route,await json(jobs,body(second,'glb',frame)));
    assert.equal(job.info.cache,true);
    const saved=await json(jobs+'/'+job.id+'/save',{revision});revision++;
    const bytes=await fs.readFile(path.join(media,path.basename(saved.asset.url)));
    const {model}=validateStaticGlb(bytes);
    assert.deepEqual(saved.asset.sceneModel,model);
    assert.equal(saved.asset.sceneRender.frame,frame);
    assert.equal(saved.asset.sceneRender.role,'model');
    assert.deepEqual(saved.asset.sceneRender.source,source);
    assert.equal(saved.asset.contentDigest,sha256(bytes));
    assert.equal(model.nodes,1);
    assert.equal(saved.library.sceneSources.length,2);
    console.log('Static export',frame,job.elapsed,'ms',bytes.length,'bytes',model.triangles,'tris',model.min);
    frames.push(model);
  }
  assert.ok(Math.abs(frames[1].min[0]-frames[0].min[0]-.75)<.001);
  assert.ok(Math.abs(frames[1].min[1]-frames[0].min[1]-.15)<.001);
  await provision(studyAdapter);await provision(studyAdapter,'enable');
  const presets='scene-render',ready=await json(presets+'/status');
  let car;
  for(const preset of ['runabout','room'] as const){
    const job=await wait(presets,await json(presets+'/jobs',{projectId:'p',revision,stamp:ready.stamp,
      intent:{source:null,spec:defaultPreset(preset),confirmed:true,frame:24,profile:'glb'}}));
    const saved=await json(presets+'/jobs/'+job.id+'/save',{revision});revision++;
    console.log(preset,'GLB',saved.asset.sceneModel);
    if(preset==='runabout')car=saved.asset;
  }
  const bytes=await fs.readFile(path.join(media,path.basename(car.url)));
  const {model}=validateStaticGlb(bytes);
  const glb=structuredClone(scene);
  glb.prop.type='glb';glb.glbDims=model.max.map((n,i)=>n-model.min[i]);
  glb.glbUrl='/projects/p/library/reference-'+car.contentDigest+'.glb';
  glb.propControl={rotation:[{u:0,value:[0,-19,0]},{u:1,value:[18,9,28]}]};
  const shape=await parseProp(bytes);
  const withObject=stageSpec(glb,k.id,(await read()).assets,url=>url===glb.glbUrl?shape:undefined);
  assert.equal(withObject.objects.find(o=>o.id==='prop').assetId,car.id);
  source=null;
  const original=await read();
  const imported=await wait(route,await json(jobs,body(withObject,'still',6)),420000);
  assert.deepEqual(await read(),original);
  const next=await json(jobs+'/'+imported.id+'/save',{revision});revision++;
  const target=path.join(media,path.basename(next.asset.url));
  await fs.copyFile(target,label('import'));
  assert.deepEqual(next.library.sceneSources.at(-1).spec,withObject);
  assert.deepEqual(next.library.studio,original.studio);
  // Compare the real compiled static snapshots against the detailed camera
  // mesh. A proxy box has a different support height during pitch and roll.
  source=next.asset.sceneRender.source;
  try{
    fitModel(shape.pivot,shape,sizeOf(glb,MAIN_PROP));
    for(const frame of [0,6,k.frameCount-1]){
      const u=frame/(k.frameCount-1);
      placeRoot(shape.pivot,glb,MAIN_PROP,u,cameraAt(glb,glb.shots[0],u).at,undefined);
      const box=new Box3().setFromObject(shape.pivot,true);
      const snapshot=await wait(route,await json(jobs,body(withObject,'glb',frame)));
      assert.equal(snapshot.info.cache,true);
      const raw=await request(jobs+'/'+snapshot.id+'/preview');
      const {model:actual}=validateStaticGlb(Buffer.from(await raw.arrayBuffer()));
      const expected=[...box.min.toArray(),...box.max.toArray()];
      const delta=Math.max(...[...actual.min,...actual.max].map((n,i)=>Math.abs(n-expected[i])));
      console.log('Camera vs compiled GLB',frame,'max error (metres)',delta,'base',actual.min[1]);
      assert.ok(delta<.001&&Math.abs(actual.min[1])<.001);
      await json(jobs+'/'+snapshot.id,{},'DELETE');
    }
  }finally{clearLoaded(shape);}
  assert.deepEqual(await read(),next.library);
  const edited=structuredClone(next.library);
  edited.assets.find(a=>a.id===car.id).contentDigest='a'.repeat(64);
  assert.throws(()=>validateSceneSources(edited));
  await fs.writeFile(path.join(media,path.basename(car.url)),Buffer.alloc(64));
  assert.equal((await request(jobs,body(withObject))).status,409);
  assert.deepEqual(await read(),next.library);
  assert.ok(app.locals.compilerCacheBytes()>0);
  await app.locals.stopProductionEngines();
  assert.equal(app.locals.compilerCacheBytes(),0);
  assert.deepEqual(await fs.readdir(scratch),[]);
  console.log('PASS B3 static GPU scene, animated snapshots, audited prop, approved GLB input, hashes and shutdown');
  await f.report('scenes');
}finally{await f.close();}
