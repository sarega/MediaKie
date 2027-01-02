import assert from 'node:assert/strict';
import {Box3,Group,Scene,Vector3} from 'three';
import {sha256} from '../providers/engine-files';
import {validateStaticGlb} from '../providers/scene-glb';
import {glbByteLimit,validSceneModel,staticModelError} from '../src/models/sceneModel';
import {clearLoaded,parseProp,propLibrary} from '../src/components/workshop/props';
import {readModel,setRenderer} from '../src/components/workshop/setRenderer';
import {stageSpec} from '../src/components/workshop/stageSpec';
import {makeCameraScene,validateCameraScene} from '../src/models/cameraLab';
import {placeItem} from '../src/models/setPresets';
import {MAIN_PROP,sizeOf} from '../src/models/objectTransform';
import {baseAt,centreAt} from '../src/models/stageMotion';
import {testGlb} from './engine-test-model';
import {resolveScene,sceneRevision,validateSceneSources} from '../providers/scene-sources';
import {defaultPreset} from '../src/models/productionScene';
import type {ProductionAsset,ProductionLibrary} from '../src/models/assets';

const {model,clean}=validateStaticGlb(testGlb());
assert.deepEqual(validateStaticGlb(clean).model,model);
assert.deepEqual(model,{version:1,units:'m',up:'Y',placement:'bottom-center',min:[.5,0,1.75],max:[1.5,2,2.25],
  nodes:2,meshes:1,triangles:12,materials:1,textures:0});
const shape=await parseProp(clean);
assert.deepEqual(shape.sz.toArray(),[1,2,.5]);
const placed=new Box3().setFromObject(shape.pivot,true);
assert.deepEqual(placed.min.toArray(),[-.5,0,-.25]);assert.deepEqual(placed.max.toArray(),[.5,2,.25]);
clearLoaded(shape);
// The default empty set only has Blockout. It must show the same model as
// Look even when another instance is moving at a different scale.
{
  let url='/projects/p/library/reference-'+sha256(clean)+'.glb';
  const s=makeCameraScene({ratio:'16:9',fps:24,resolution:'720p'});
  s.prop={...s.prop,type:'glb',yaw:0};s.glbUrl=url;s.glbDims=[1,2,.5];
  s.propControl={size:[2,1,.875]};
  s.propMotion=[{u:0,offset:[0,0,0]},{u:1,offset:[1,.5,0]}];
  const extra=placeItem({id:'copy',kind:'glb',group:'saved',name:'Copy',tags:[],
    size:[1.25,.75,.5],color:0xffab55,modelUrl:url},'Copy',0);
  extra.dx=-1;s.extras.push(extra);validateCameraScene(s);
  const original=structuredClone(s),fetchOriginal=globalThis.fetch;
  const renderer=setRenderer(),parent=new Group(),library=propLibrary(new Scene());
  const controller=new AbortController();
  let requests=0,bytes=clean;
  globalThis.fetch=async (path,init)=>{
    assert.equal(path,url);assert.equal(init.redirect,'error');requests++;
    // Exercise the real Fetch integrity check without using a remote host.
    return fetchOriginal('data:model/gltf-binary;base64,'+bytes.toString('base64'),init);
  };
  const setup=(pass:string)=>{
    parent.clear();renderer.setup(s,parent,pass,.5);renderer.update(s,.5,[0,1,6]);
  };
  try {
    await assert.rejects(readModel(url,'other',controller.signal),/outside this project/);
    await renderer.prepare(s,{},'p',controller.signal);
    await renderer.prepare(s,{},'p',controller.signal);
    assert.equal(requests,1);
    setup('guide');
    assert.deepEqual(renderer.subjects().map(o=>o.index).sort(),[MAIN_PROP,0]);
    assert.notEqual(renderer.subjects()[0].root,renderer.subjects()[1].root);
    for(const {root,index} of renderer.subjects()){
      const box=new Box3().setFromObject(root,true);
      assert.ok(box.getSize(new Vector3()).distanceTo(new Vector3(...sizeOf(s,index)))<1e-7);
      assert.ok(box.getCenter(new Vector3()).distanceTo(new Vector3(...centreAt(s,index,.5)))<1e-7);
      assert.ok(Math.abs(box.min.y-baseAt(s,index,.5)[1])<1e-7);
    }
    setup('look');
    assert.deepEqual(renderer.subjects().map(o=>o.index),[0]);
    const model=renderer.model(url);
    assert.deepEqual(library.show(s,sizeOf(s,MAIN_PROP),model),sizeOf(s,MAIN_PROP));
    assert.equal(library.root.children[0],model.pivot);
    for(const mode of ['ids','depth','wire','clean']){
      setup(mode);assert.deepEqual(renderer.subjects(),[]);
    }
    s.propControl.hidden=true;setup('guide');
    assert.ok(!renderer.detailed(MAIN_PROP)&&renderer.detailed(0));
    delete s.propControl.hidden;setup('guide');
    assert.ok(renderer.detailed(MAIN_PROP)&&renderer.detailed(0));
    assert.deepEqual(s,original);
    bytes=testGlb(d=>d.nodes[0].translation[0]=3);
    await assert.rejects(readModel(url,'p',controller.signal),/Could not load the project GLB/);
    assert.equal(requests,2);
    // This diagonal mesh only touches its bounding box at the edges. With
    // animated roll a proxy corner would lift it by up to 0.565 metres.
    bytes=testGlb(d=>d.nodes[1].rotation=[0,0,Math.sin(Math.PI/8),Math.cos(Math.PI/8)]);
    const digest=sha256(bytes),{model:bounds}=validateStaticGlb(bytes);
    url='/projects/p/library/reference-'+digest+'.glb';
    const assets=[{id:'tilt',kind:'archive',contentDigest:digest,url:'/projects/p/library/tilt.glb'} as ProductionAsset];
    s.glbUrl=extra.modelUrl=url;s.glbDims=bounds.max.map((n,i)=>n-bounds.min[i]);
    s.shots[0].frameCount=3;
    s.propControl.rotation=[{u:0,value:[0,0,12]},{u:1,value:[0,0,52]}];
    extra.control={rotation:[{u:0,value:[0,-15,0]},{u:1,value:[26,32,-33]}]};
    await renderer.prepare(s,{},'p',controller.signal);
    assert.equal(requests,3);
    assert.throws(()=>stageSpec(s,s.shots[0].id,assets),/Wait for the GLB/);
    const plan=stageSpec(s,s.shots[0].id,assets,renderer.model);
    setup('guide');
    for(const frame of [0,1,2]){
      renderer.update(s,frame/2,[0,1,6]);
      for(const {root,index} of renderer.subjects()){
        const key=index===MAIN_PROP?'prop':extra.id;
        const pose=plan.objects.find(o=>o.id===key).poses[frame];
        const actual=[...root.position.toArray(),...root.quaternion.toArray()];
        assert.ok(pose.every((v,i)=>Math.abs(v-actual[i])<1e-6),key+' at frame '+frame);
        const box=new Box3().setFromObject(root,true);
        assert.ok(Math.abs(box.min.y-baseAt(s,index,frame/2)[1])<1e-6);
      }
    }
    assert.ok(Math.abs(plan.objects.find(o=>o.id==='prop').poses[1][1]-.21455387)<1e-6);
  } finally {
    globalThis.fetch=fetchOriginal;library.dispose();renderer.dispose();
  }
  console.log('PASS Blockout and Look share verified primary GLB data with independent extra transforms, visibility, selection and floor pivots.');
}
assert.throws(()=>validateSceneSources({schemaVersion:1,revision:1,assets:[],sceneSources:null}));
for(const changes of [{triangles:250001},{triangles:0},{min:[-10,0,Number.NaN]},{nodes:1201},{units:'cm'},
  {textures:1},{placement:'center'},{extra:true},{max:[.5,0,1.75]}])assert.ok(!validSceneModel({...model,...changes}));
const reject=(b:Buffer)=>assert.throws(()=>validateStaticGlb(b),{message:staticModelError});
for(const b of [Buffer.alloc(1),clean.subarray(0,clean.length-4),Buffer.alloc(glbByteLimit+1)])reject(b);
for(const pos of [0,4,8,12,16,20+clean.readUInt32LE(12),24+clean.readUInt32LE(12)]){
  const copy=Buffer.from(clean);copy.writeUInt32LE(0xffffffff,pos);reject(copy);
}
const corrupt:Parameters<typeof testGlb>[0][]=[
  d=>d.buffers[0].uri='https://invalid.invalid/data',d=>d.images=[{uri:'file:///etc/passwd'}],
  d=>d.buffers[0].uri='data:application/octet-stream;base64,AAA=',d=>d.asset.version='1.0',
  d=>d.textures=[{source:0}],d=>d.animations=[],d=>d.skins=[],d=>d.extensionsRequired=['KHR_draco_mesh_compression'],
  d=>d.materials[0].alphaMode='BLEND',d=>d.materials[0].pbrMetallicRoughness.baseColorTexture={index:0},
  d=>d.materials[0].pbrMetallicRoughness.roughnessFactor=2,d=>d.nodes[0].children=[0],
  d=>d.nodes[1].children=[0],d=>d.nodes[0].children=[1,1],d=>d.nodes[0].children=[3],
  d=>d.nodes[1].scale=[0,1,1],d=>d.nodes[0].rotation=[0,1,1,1],d=>d.nodes[1].matrix=Array(16).fill(0),
  d=>d.nodes[1].mesh=1,d=>d.nodes.push({}),d=>d.accessors[0].min[0]=0,d=>d.accessors[1].count++,
  d=>d.accessors[0].normalized=true,d=>d.accessors[2].componentType=5126,d=>d.bufferViews[0].byteOffset=1,
  d=>d.bufferViews[0].byteStride=4,d=>d.bufferViews[0].byteLength=1,d=>d.accessors[2].count--,
  d=>d.meshes[0].primitives[0].mode=1,d=>d.meshes[0].primitives[0].targets=[{}],
  (_,b)=>b.writeFloatLE(NaN,0),(_,b)=>b.writeFloatLE(Infinity,8),(_,b)=>b.writeUInt16LE(65535,b.length-2)
];
for(const edit of corrupt)reject(testGlb(edit));
console.log('PASS Camera Lab and native GLB validation agree on metres, world bounds and origin. Rejected',corrupt.length,'unsupported payloads plus malformed chunks and manifests.');

const spec=defaultPreset('runabout'),code='c'.repeat(64);
const data:ProductionLibrary={schemaVersion:1,revision:1,assets:[],sceneSources:[]};
const older=sceneRevision(resolveScene(data,spec,null,code,'0.1.2-v1'));
data.sceneSources.push(older.sceneSource);data.revision++;
const before=structuredClone(data);
for(const version of [undefined,'0.1.2-v2',true,'unknown']){
  assert.throws(()=>resolveScene(data,spec,older.ref,code,'0.1.2-v2',version));
}
assert.throws(()=>resolveScene(data,defaultPreset('room'),older.ref,code,'0.1.2-v1'));
const migrated=sceneRevision(resolveScene(data,spec,older.ref,code,'0.1.2-v2','0.1.2-v1'));
assert.deepEqual(migrated.ref,{id:older.ref.id,revision:2});
assert.deepEqual(data,before);
data.sceneSources.push(migrated.sceneSource);data.revision++;
validateSceneSources(data);
assert.equal(data.sceneSources[0].engine,'0.1.2-v1');
assert.equal(data.sceneSources[1].engine,'0.1.2-v2');
const current=sceneRevision(resolveScene(data,spec,migrated.ref,code,'0.1.2-v2'));
assert.deepEqual(current.ref,migrated.ref);assert.ok(!current.sceneSource);
const reordered=Object.fromEntries(Object.entries(spec).reverse()) as typeof spec;
const unchanged=resolveScene(data,reordered,migrated.ref,code,'0.1.2-v2');
assert.equal(unchanged.digest,migrated.sceneSource.digest);
assert.deepEqual(sceneRevision(unchanged).ref,migrated.ref);
assert.equal(sceneRevision(resolveScene(data,reordered,migrated.ref,'b'.repeat(64),'0.1.2-v2')).ref.revision,3);
const historical=sceneRevision(resolveScene(data,{...spec,turn:22},older.ref,code,'0.1.2-v1'));
assert.notEqual(historical.ref.id,older.ref.id);
assert.equal(historical.ref.revision,1);
delete before.sceneSources[0].engine;
validateSceneSources(before);
assert.throws(()=>resolveScene(before,spec,older.ref,code,'0.1.2-v2'));
assert.equal(sceneRevision(resolveScene(before,spec,older.ref,code,'0.1.2-v2','unversioned')).ref.revision,2);
console.log('PASS same-engine reuse, version review, migration into a new revision and detached historical edits.');
