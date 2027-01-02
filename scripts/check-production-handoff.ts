import assert from 'node:assert/strict';
import {MODEL_REGISTRY} from '../src/models/registry';
import {type ProductionLibrary,type ProductionAsset,emptyStudio} from '../src/models/assets';
import {prepareProductionHandoff,productionHandoffKind,productionHandoffCapabilities,productionHandoffError,type ProductionMediaProposal} from '../src/models/productionToolDispatch';
import {remixDraft} from '../src/models/creationDraft';
import {cinemaModels,localSceneVideo,sceneCinemaDraft} from '../src/models/sceneCinema';
import {runProductionTool} from '../providers/production-tool-registry';

const asset=(id:string,url:string,kind:ProductionAsset['kind']='image'):ProductionAsset=>({id,url,kind,name:id,role:'other',tags:[],source:'generated',createdAt:'2027-01-02T00:00:00.000Z',metadata:{}});
const library:ProductionLibrary={schemaVersion:1,revision:5,studio:emptyStudio(),assets:[
  asset('a','/projects/film/library/a.png'),asset('b','/projects/film/library/b.jpg'),
  asset('linked','/shared-library/shared_'+'a'.repeat(64)+'.png'),
]};
const models=MODEL_REGISTRY.filter(m=>!m.unavailableReason);
const original=structuredClone(library);
const proposal=(mediaKind:ProductionMediaProposal['mediaKind'],overrides:Record<string,unknown>={}):ProductionMediaProposal=>{
  const result=runProductionTool({projectId:'film',library,capabilities:productionHandoffCapabilities},{tool:'media.propose',args:{mediaKind,prompt:'Original scene, no auto generation.',assetIds:[],...overrides}});
  assert.equal(result.kind,'proposal');
  if(result.kind!=='proposal')throw Error('Fixture did not propose media.');
  return result.proposal;
};
const resolve=(p:unknown,lib=library,list=models,preferred?:string)=>prepareProductionHandoff(p,'film',lib,list,preferred);
const p=proposal('image');
const image=resolve(p);
assert.equal(image.area,'image');assert.equal(image.workflow,'text-to-image');assert.equal(image.remix.prompt,p.prompt);
assert.equal(image.remix.settings.__provider,undefined);
const preferred=models.find(m=>m.category==='text-to-image'&&m.logicalId!==image.model.logicalId&&!m.allowsPromptlessGeneration);
assert.ok(preferred);
assert.equal(resolve(p,library,models,preferred.logicalId).model.logicalId,preferred.logicalId);
const explicit=proposal('image',{modelId:image.model.logicalId});
assert.throws(()=>resolve(explicit,library,models.filter(m=>m.logicalId!==image.model.logicalId)),/No enabled model/);
const photo=resolve(proposal('image',{assetIds:['a']}));
assert.ok(['image-to-image','image-edit'].includes(photo.workflow));
assert.ok(JSON.stringify(photo.remix.settings).includes('/projects/film/library/a.png'));
const restored=remixDraft(photo.model,photo.workflow,photo.remix.settings);
assert.ok(photo.remix.settings.__sourceImage||JSON.stringify(restored).includes('/projects/film/library/a.png'));
const attached=resolve(proposal('image',{assetIds:['linked']}));
assert.match(JSON.stringify(attached.remix.settings),/shared-library\/shared_/);
const video=resolve(proposal('video',{duration:5}));
assert.equal(video.area,'video');assert.equal(video.workflow,'text-to-video');
assert.equal(Number(video.remix.settings.duration??video.remix.settings.duration_sec),5);
const ivideo=resolve(proposal('video',{assetIds:['a']}));
assert.ok(['image-to-video','reference'].includes(ivideo.workflow));assert.match(JSON.stringify(ivideo.remix.settings),/\/projects\/film\/library\/a.png/);
const scene:ProductionAsset={...asset('shot','/projects/film/library/shot.mp4','video'),contentDigest:'a'.repeat(64),
  metadata:{bytes:200000,mimeType:'video/mp4',codec:'h264',duration:2,width:960,height:540,fps:24},
  sceneRender:{version:1,engine:'0.1.2-v1',role:'previs',frame:0,frames:48,fps:24,profile:'previs',spp:2,stamp:'b'.repeat(64),
    digest:'c'.repeat(64),binaryDigest:'a'.repeat(64),source:{id:'scene_'+'a'.repeat(36),revision:1},jobId:'b'.repeat(36)}};
const film={...library,assets:[scene]};
const cinema={...proposal('video',{duration:5}),assetIds:[scene.id]};
const chosen=resolve(cinema,film);
assert.equal(chosen.workflow,'reference');
assert.deepEqual(chosen.remix.settings.reference_video_urls,[scene.url]);
assert.equal(chosen.remix.settings.audio,false);assert.equal(chosen.remix.settings.duration,5);
assert.throws(()=>resolve(cinema,film,[]));
assert.throws(()=>resolve({...cinema,duration:46},film));
assert.throws(()=>resolve({...cinema,duration:2.5},film));
assert.ok(!localSceneVideo(scene,'other'));
for(const a of [{...scene,contentDigest:'bad'},{...scene,url:'/projects/film/library/../x.mp4'},
  {...scene,metadata:{...scene.metadata,duration:3}},{...scene,sceneRender:{...scene.sceneRender,fps:22}}]){
  assert.ok(!localSceneVideo(a,'film'));
  assert.throws(()=>resolve(cinema,{...film,assets:[a]}));
}
const refs=['a','b'].map(h=>'/projects/film/library/reference-'+h.repeat(64)+'.png');
const frameModels=cinemaModels(models,scene,'frames');
assert.ok(frameModels.length>0);
for(const model of frameModels){
  const draft=sceneCinemaDraft('film',scene,model,'frames','Test frame pair','fixture',refs);
  assert.equal(draft.remix.settings.first_frame_url,refs[0]);assert.equal(draft.remix.settings.last_frame_url,refs[1]);
  assert.ok(!draft.remix.settings.reference_video_urls?.length);
  for(const pair of [[],[refs[0]],[refs[0],refs[1].replace('film','other')],[refs[0],'https://wrong.invalid/a.png']])
    assert.throws(()=>sceneCinemaDraft('film',scene,model,'frames','Shot','fixture',pair));
}
console.log('PASS scoped Cinema handoff to eligible ref and endpoint drafts, disabled models, timing and foreign frames rejected.');
const voice=resolve(proposal('voice'));assert.equal(voice.area,'audio');assert.equal(voice.workflow,'text-to-speech');
const music=resolve(proposal('music',{duration:60}));assert.equal(music.area,'music');assert.equal(music.workflow,'text-to-music');assert.equal(Number(music.remix.settings.duration??music.remix.settings.duration_sec),60);
assert.throws(()=>resolve({...p,projectId:'other'}),/project changed/i);
assert.throws(()=>resolve({...p,baseRevision:4}),/project changed/i);
assert.throws(()=>resolve({...p,assetIds:['missing']}),/unsupported project media/);
assert.throws(()=>resolve({...p,shotId:'gone'}),/project changed/i);
assert.throws(()=>resolve({...p,url:'https://evil'}),/Review the production proposal/);
assert.throws(()=>resolve({...p,assetIds:['a'],modelId:image.model.logicalId}),/No enabled model/);
assert.throws(()=>resolve({...p,assetIds:['a']},{...library,assets:[asset('a','/projects/other/library/a.png')]}),/unsupported project media/);
for(const url of ['../../../system.png','https://evil.invalid/a.png','/projects/film/library/../a.png','/projects/film/library/%2e%2e/a.png','/library/a.png','file:///private/a.png','/projects/film/library/a.png?path=/etc','/projects/film/library/%2Fetc.png']){
  assert.throws(()=>resolve({...p,assetIds:['a']},{...library,assets:[asset('a',url)]}),/unsupported project media/);
}
assert.throws(()=>resolve({...p,assetIds:['a']},{...library,assets:[asset('a','/projects/film/library/a.png','video')]}),/unsupported project media/);
assert.throws(()=>resolve({...p,assetIds:['a']},{...library,assets:[asset('a','/projects/film/library/a.png'),asset('a','/projects/film/library/b.png')]}),/unsupported project media/);
for(const kind of ['sound','motion','3d'] as const){assert.equal(productionHandoffKind(kind),true);assert.equal(productionHandoffCapabilities.find(x=>x.kind===kind)?.state,kind==='3d'?'unavailable':'review-only');assert.throws(()=>resolve({...p,mediaKind:kind}),/manual production workflow/);}
assert.equal(productionHandoffError(Error('/private/path happened')),'Could not open the production draft. Check the project and model settings.');
assert.deepEqual(library,original);
console.log('Production handoff fixture: image/video/voice/music, compatible model/duration and trusted local refs; stale and malicious sources rejected. No inference or project changes.');
