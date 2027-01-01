import assert from 'node:assert/strict';
import {kieAdapter} from '../providers/kie';
import {prepareKieInput} from '../providers/kie-input';
import type {ProductionAsset,ProductionSequence} from '../src/models/assets';
import {emptyPlan,type ReferenceTrack} from '../src/models/shooting';
import {compileShootingPlan,type CompileShootingInput,type GenerationPlan} from '../src/models/shootingCompiler';
import {rankChoices,reviewedTakes,routeDisabled,videoChoices} from '../src/models/shootingComparison';
import {buildShootingSubmitParams,listShootingCapabilities,resolveShootingRegistryModel} from '../src/models/shootingModels';
import {prepareTakeMedia} from '../src/models/shootingMedia';
import {createTakeFromPlan,type ShootingTakeStore} from '../src/models/shootingTakes';
import {videoWirePreview} from '../src/models/shootingWire';
import {archiveGenerationSettings} from '../src/models/generationRecipe';
import {validateParameters} from '../src/models/registry';
import {performanceDraftError} from '../src/models/performanceVideo';
import {previewLanguage} from '../src/i18n';
import {issueText} from '../src/components/shootingVideoLabel';

const fps=24,prime='happywan/video-prime',horse='happyhorse/video-edit',kling='kling-3.0/motion-control',
  replace='wan/2-2-animate-replace',veo='veo-3.1',move='wan/2-2-animate-move';
const catalog=listShootingCapabilities('video');
const asset=(id:string):ProductionAsset=>{
  const image=id.startsWith('i'),sound=id.startsWith('a');
  return {id,kind:image?'image':sound?'audio':'video',role:image?'character':sound?'voice':'video',
    name:id,source:'imported',tags:[],createdAt:'',url:'/projects/fixture/'+id+(image?'.png':sound?'.wav':'.mp4'),
    metadata:{width:1280,height:720,bytes:820000,...(image?{}:{duration:120,fps}),mimeType:image?'image/png':sound?'audio/wav':'video/mp4'}};
};
function shot(modelId:string,ids=['i1','v1'],seconds=5):CompileShootingInput {
  const frames=seconds*fps;
  const assets=Array.from(new Set([...ids,'i1','i2'])).map(asset);
  const tracks=ids.map((id,i):ReferenceTrack=>({
    id:'track-'+i,label:'Track '+id,role:id.startsWith('i')?'Character':id.startsWith('a')?'Sound':'Motion',
    color:'#fff',mute:false,solo:false,locked:false,
    regions:[{id:'region-'+i,kind:'media',assetIds:[id],sourceIn:id.startsWith('i')?0:1,...(id.startsWith('i')?{}:{sourceDuration:120}),
      inFrame:0,outFrame:frames,usage:'reference'}],
  }));
  return {plan:{...emptyPlan(fps),durationFrames:frames,tracks},assets,sequenceId:'seq',
    requestRange:[0,frames],ratio:'16:9',resolution:'720p',modelId,directionText:'Keep the original gestures.'};
}
const freeze=(plan:GenerationPlan)=>createTakeFromPlan({plan,requestId:'review-'+plan.capability.logicalId,
  projectId:'fixture',directionText:'Test',target:'V1'}).snapshot;
const ok=(input:CompileShootingInput)=>{
  const plan=compileShootingPlan(input);
  assert.notEqual(plan.status,'blocked',input.modelId+' '+JSON.stringify(plan.issues));
  return plan;
};
const blocked=(input:CompileShootingInput,code:string)=>{
  const plan=compileShootingPlan(input);
  assert.equal(plan.status,'blocked',input.modelId+' '+code);
  const issue=plan.issues.find(i=>i.code===code);
  assert.ok(issue,input.modelId+' '+JSON.stringify(plan.issues));
  assert.throws(()=>freeze(plan),/Cannot freeze/);
  return issue;
};
const build=(plan:GenerationPlan)=>buildShootingSubmitParams({capability:plan.capability,payload:plan.payload,requestId:'review'});
// Intercept every request. Neither the URL resolver nor the adapter can reach a provider.
const original=globalThis.fetch;
let requests=0,wire:{model:string;input:Record<string,any>};
globalThis.fetch=async(url,options)=>{
  assert.equal(String(url),'https://api.kie.ai/api/v1/jobs/createTask');
  requests++;
  wire=JSON.parse(String(options?.body));
  return Response.json({code:200,data:{taskId:'mock'}});
};
const simulated=kieAdapter(()=>'no-key');
async function inspect(input:CompileShootingInput) {
  const plan=ok(input);
  const cap=plan.capability;
  const model=resolveShootingRegistryModel(cap,plan.payload);
  const params=build(plan);
  validateParameters(model,params);
  const snap=freeze(plan);
  assert.ok(snap.manifest.every(row=>!('url' in row)));
  const preview=videoWirePreview(cap,model,plan.manifest,params,plan.compiledPrompt);
  assert.doesNotMatch(JSON.stringify(preview),/https?:|\/projects\//);
  const refs=snap.manifest.filter(m=>m.status==='included');
  const cuts:string[]=[];
  const prepared=await prepareTakeMedia(snap,input.assets,params,async slotId=>{
    const slot=refs.find(m=>m.slotId===slotId);
    assert.ok(slot);
    assert.equal(slot.sourceIn,1);
    assert.equal(slot.sourceOut,1+slot.clipDurationSec);
    cuts.push(slotId);
    return '/projects/fixture/cut-'+slotId+(slot.kind==='video'?'.mp4':'.wav');
  });
  assert.deepEqual(cuts,refs.filter(m=>m.kind!=='image').map(m=>m.slotId));
  const settings=await archiveGenerationSettings(model,prepared,plan.compiledPrompt,undefined,undefined,
    String(prepared.__workflow),async url=>url);
  assert.equal(settings.__workflow,prepared.__workflow);
  const fileKeys=new Set(model.params.filter(p=>p.type==='file').map(p=>p.key));
  if(model.supportsImageUpload)fileKeys.add(model.imageInputKey||'image_urls');
  if(model.supportsVideoUpload)fileKeys.add(model.videoInputKey||'video_urls');
  const sent:Record<string,unknown>={};
  const upload=(local:string)=>{
    assert.ok(local.startsWith('/projects/fixture/'));
    return 'https://upload.invalid/'+local.split('/').pop();
  };
  for(const [key,v] of Object.entries(prepared)){
    if(key.startsWith('__')||v===''||v==null||Array.isArray(v)&&!v.length)continue;
    if(fileKeys.has(key))assert.deepEqual(settings[key],v);
    sent[key]=!fileKeys.has(key)?v:Array.isArray(v)?v.map(upload):upload(String(v));
  }
  const video=refs.filter(m=>m.kind==='video');
  if(video.length)sent.__sourceVideoMetadata=video.map(m=>({duration:m.clipDurationSec,width:1280,height:720}));
  if(plan.compiledPrompt)sent.prompt=plan.compiledPrompt;
  const body=prepareKieInput(model,sent);
  const count=requests;
  await simulated.submit(model.mappings[0],body);
  assert.equal(requests,count+1);
  assert.equal(wire.model,model.mappings[0].modelId);
  assert.doesNotMatch(JSON.stringify(wire.input),/\/projects\/|__source|__studio|__workflow|__layer|shooting\.invalid/);
  const expected=JSON.stringify(preview.input,(_k,val)=>{
    if(typeof val!=='string')return val;
    const m=refs.find(m=>val==='<'+m.slotId+'>');
    if(!m)return val;
    return upload(m.kind==='image'?asset(m.assetId).url:'/projects/fixture/cut-'+m.slotId+(m.kind==='video'?'.mp4':'.wav'));
  });
  assert.deepEqual(wire.input,JSON.parse(expected),'Preview and final request differ · '+cap.logicalId);
  if(cap.mediaOnly)assert.equal(wire.input.prompt,undefined);
  if(cap.logicalId.startsWith('happywan/')&&video.length)assert.equal(wire.input.reference_task_type,cap.videoTask??'reference');
  if(cap.durationPolicy==='auto'){
    assert.equal(wire.input.duration,-1);
    assert.equal(wire.input.aspect_ratio,'adaptive');
    assert.equal(plan.costEstimate.credits,null);
  }
  return {plan,wire:wire.input};
}
try{
  assert.equal(new Set(catalog.map(c=>c.logicalId)).size,20);
  for(const c of catalog){
    const request=shot(c.logicalId,c.maxVideos?['i1','v1']:c.maxImages?['i1']:[]);
    request.resolution=c.defaultResolution!;
    if(!c.maxImages)request.firstFrameAssetId='i1';
    const {wire,plan}=await inspect(request);
    if(wire.duration!==undefined&&wire.duration!==-1)assert.equal(+wire.duration,plan.durationSec,c.name);
    console.log(c.logicalId,request.resolution,wire.duration??plan.durationSec,plan.costEstimate.credits??'unknown');
    for (const resolution of c.supportedResolutions) {
      const candidate=await inspect({...request,resolution});
      const chosen=candidate.wire.resolution??candidate.wire.mode??candidate.wire.quality;
      assert.equal(String(chosen).toLowerCase(),resolution.toLowerCase(),c.logicalId+' · '+resolution);
    }
    if(c.supportsFirstLast){
      const frames={...shot(c.logicalId,[]),resolution:c.defaultResolution!,firstFrameAssetId:'i1',lastFrameAssetId:'i2'};
      const both=await inspect(frames);
      if(c.logicalId===veo)assert.equal(both.wire.generation_type,'FIRST_AND_LAST_FRAMES_2_VIDEO');
      await inspect({...frames,lastFrameAssetId:undefined});
    }
    if(c.maxVideos&&c.maxAudio)await inspect(shot(c.logicalId,['i1','v1','a1']));
  }
  const ref=await inspect(shot(veo,['i1','i2','i3']));
  assert.equal(ref.wire.generation_type,'REFERENCE_2_VIDEO');
  assert.equal(ref.wire.duration,8);
  assert.equal((await inspect(shot(veo,[],4))).wire.generation_type,'TEXT_2_VIDEO');
  const edit=await inspect(shot(horse,['v1']));
  assert.equal(edit.wire.audio_setting,'origin');
  assert.equal(edit.plan.costEstimate.credits,280);
  const rearranged=await inspect(shot(prime,['i2','i1','v1','v2','a1']));
  assert.deepEqual(rearranged.wire.reference_image_urls,['https://upload.invalid/i2.png','https://upload.invalid/i1.png']);
  assert.deepEqual(rearranged.wire.reference_video_urls,['https://upload.invalid/cut-video_1.mp4','https://upload.invalid/cut-video_2.mp4']);
}finally{globalThis.fetch=original;}
console.log('Hybrid request checks passed',requests,'mocked submissions');

// Every rejection below happens before a snapshot can reach a provider.
for(const c of catalog){
  const make=(ids:string[])=>({...shot(c.logicalId,ids),resolution:c.defaultResolution!});
  if(!c.maxVideos)blocked(make(['i1','v1']),'UNSUPPORTED_REFERENCE');
  if(c.minVideos)blocked(make(['i1']),'SOURCE_VIDEO_REQUIRED');
  if(c.minImages)blocked(make(['v1']),'SUBJECT_IMAGE_REQUIRED');
  if(c.maxVideos===1)blocked(make(['i1','v1','v2']),'MAX_VIDEOS_EXCEEDED');
  if(!c.maxAudio)blocked(make(['i1','v1','a1']),'UNSUPPORTED_REFERENCE');
  if(!c.supportsFirstLast)blocked({...make([]),firstFrameAssetId:'i1'},'UNSUPPORTED_FRAMES');
  if(c.supportsFirstLast)blocked({...make([]),lastFrameAssetId:'i2'},'MISSING_FIRST_FRAME');
  if(c.maxImages>0)blocked(make([...Array.from({length:c.maxImages+1},(_,i)=>'i'+i),'v1']),'MAX_IMAGES_EXCEEDED');
}
blocked(shot(prime+'/edit',['v1'],1),'CLIP_TOO_SHORT');
blocked(shot(prime+'/extend',['v1'],46),'CLIP_TOO_LONG');
blocked(shot(prime,['v1','v2'],23),'TOTAL_VIDEO_EXCEEDED');
blocked(shot(prime,['a1','a2','v1'],24),'TOTAL_AUDIO_EXCEEDED');
blocked(shot(horse,['v1'],16),'CLIP_TOO_LONG');
blocked(shot(kling,undefined,2),'CLIP_TOO_SHORT');
blocked(shot(replace,undefined,31),'CLIP_TOO_LONG');
blocked({...shot(veo,['i1']),firstFrameAssetId:'i2'},'FIRST_LAST_CONFLICT');
blocked({...shot(veo,['i1']),firstFrameAssetId:'missing'},'MISSING_SOURCE');
blocked({...shot(kling),resolution:'4k'},'INVALID_RESOLUTION');
blocked({...shot(prime),directionText:'x'.repeat(20_001)},'PROMPT_TOO_LONG');
blocked({...shot(prime),requestRange:[0,120],assets:[asset('i1'),{...asset('v1'),metadata:{duration:4}}]},'REFERENCE_RANGE');
const changed=(id:string,index:number,update:Partial<ProductionAsset['metadata']>)=>{
  const input=shot(id);
  Object.assign(input.assets[index].metadata,update);
  return input;
};
blocked(changed(kling,0,{mimeType:'image/webp'}),'IMAGE_FORMAT');
blocked(changed('wan/3-0-video',0,{mimeType:'image/heic'}),'IMAGE_FORMAT');
ok(changed(prime,0,{mimeType:'image/heic'}));
blocked(changed('pixverse/v7-fusion',0,{mimeType:'image/tiff'}),'IMAGE_FORMAT');
assert.ok(ok(changed(replace,1,{bytes:25e6})).issues.some(i=>i.code==='PREPARE_COPY'));
blocked(changed(move,0,{bytes:5000001}),'IMAGE_BYTES_EXCEEDED');
blocked(changed(horse,0,{width:150}),'MEDIA_SIZE');
blocked(changed(horse,1,{fps:8}),'VIDEO_FPS');
blocked(changed(horse,1,{width:3840,height:2160}),'MEDIA_SIZE');
const invalid=shot(kling);
invalid.assets[0].url='';
blocked(invalid,'MISSING_SOURCE');
const muted=shot(veo);
muted.plan.tracks[1].mute=true;
assert.deepEqual(ok(muted).manifest.map(m=>m.assetId),['i1']);
const solo=shot(veo);
solo.plan.tracks[0].solo=true;
assert.equal(ok(solo).manifest.length,1);
const before=shot(veo);
before.plan.tracks[1].regions[0].inFrame=120;
before.plan.tracks[1].regions[0].outFrame=240;
assert.equal(ok(before).manifest.length,1);
const local=shot(veo);
const guide=local.plan.tracks[1].regions[0];
assert.ok(guide.kind==='media');
guide.usage='preview';
assert.equal(ok(local).manifest[1].status,'preview-only');
assert.equal(ok({...shot(veo),excludedAssetIds:['v1']}).manifest[1].status,'excluded');
blocked({...shot(horse),excludedAssetIds:['v1']},'SOURCE_VIDEO_REQUIRED');
const wrong=shot(prime,['v1','v2','i1']);
const plan=ok(wrong),params=build(plan);
const reversed={...params,reference_video_urls:[asset('v2').url,asset('v1').url]};
assert.throws(()=>videoWirePreview(plan.capability,resolveShootingRegistryModel(plan.capability),plan.manifest,reversed,plan.compiledPrompt));
let prepared=0;
const noCut=async()=>{prepared++;return 'invalid';};
await assert.rejects(prepareTakeMedia(freeze(plan),wrong.assets,{...params,reference_task_type:'edit'},noCut),/task changed/);
await assert.rejects(prepareTakeMedia(freeze(plan),wrong.assets,{...params,__studioModel:'other'},noCut),/model changed/);
await assert.rejects(prepareTakeMedia(freeze(plan),wrong.assets,reversed,noCut),/references/);
const one=ok(shot(horse));
await assert.rejects(prepareTakeMedia(freeze(one),shot(horse).assets,{...build(one),video_url:'different'},noCut),/references/);
assert.equal(prepared,0);
const happy=resolveShootingRegistryModel(plan.capability);
const two=['https://example.invalid/a.mp4','https://example.invalid/b.mp4'];
for(const task of ['edit','extend'])assert.throws(()=>prepareKieInput(happy,
  {prompt:'test',reference_video_urls:two,aspect_ratio:'adaptive',duration:-1,reference_task_type:task}),/reference video/);
assert.equal(performanceDraftError(kling,{input_urls:['person.png']},'source.mp4',5),'');
assert.ok(performanceDraftError(kling,{input_urls:['person.png'],character_orientation:'image'},'source.mp4',12));
assert.ok(performanceDraftError(replace,{image_url:'person.png',prompt:'not supported'},'source.mp4',5));
const mark=freeze(ok(shot(kling))),discard=freeze(ok(shot(move)));
const store={snapshots:[mark,discard],jobs:[]} as ShootingTakeStore;
const clip={takeStack:{ratings:[{id:mark.snapshotId,mark:'Favorite'},{id:'an-import',mark:'Favorite'},
  {id:discard.snapshotId,mark:'Reject'}]}};
const reviews=reviewedTakes({clips:[clip],overlays:[clip]} as unknown as ProductionSequence,store);
assert.equal(reviews.size,2);
assert.equal(reviews.get(kling)?.favorites,1);
assert.equal(reviews.get(move)?.rejects,1);
assert.equal(reviews.get(kling)?.billed,0);
const bills=reviewedTakes({clips:[clip]} as unknown as ProductionSequence,
  {...store,jobs:[{snapshotId:mark.snapshotId,actualCredits:95}]} as ShootingTakeStore);
assert.equal(bills.get(kling)?.credits,95);
assert.equal(bills.get(kling)?.billed,1);
const choices=videoChoices(shot(kling),[],false,'720p');
assert.equal(rankChoices(choices,'motion','720p',reviews)[0].plan.capability.logicalId,kling);
assert.equal(rankChoices(choices,'motion','720p',new Map())[0].plan.capability.logicalId,move);
assert.equal(rankChoices(choices,'edit','720p',reviews)[0].plan.capability.logicalId,horse);
const disabled=videoChoices(shot(kling),[happy.logicalId],false,'720p');
assert.equal(disabled.filter(c=>c.disabled&&c.plan.capability.registryModelId===prime).length,3);
assert.ok(disabled.find(c=>c.plan.capability.logicalId===veo)?.blocked);
const veoImage=ok(shot(veo,['i1']));
const model=resolveShootingRegistryModel(veoImage.capability,veoImage.payload);
assert.equal(model.category,'image-to-video');
assert.ok(routeDisabled(veoImage.capability,[model.logicalId],veoImage.payload));
assert.equal(routeDisabled(veoImage.capability,[model.logicalId]),false);
previewLanguage('th');
assert.match(issueText(blocked(shot(veo),'UNSUPPORTED_REFERENCE')),/Track v1.*ไม่รับคลิป/);
assert.match(issueText(blocked(shot(horse,['v1'],16),'CLIP_TOO_LONG')),/สูงสุด 15/);
previewLanguage('en');
console.log('Hybrid limits, active tracks, disabled models, comparison, rating history, translations and no-drop checks passed.');
