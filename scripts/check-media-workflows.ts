import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {MODEL_REGISTRY} from '../src/models/registry';
import {primaryWorkflow,supportsWorkflow,firstImageParameter,workflowDefaults} from '../src/models/workflows';
import {thumbnailUrl} from '../src/components/MediaThumbnail';
import {createThumbnailer} from '../providers/thumbnails';
import {prepareKieInput} from '../providers/kie-input';
import {favoriteModels,modelKey,rememberSelection,savedSelection,toggleFavoriteModel} from '../src/models/preferences';
import {modelVendor} from '../src/models/vendors';
const get=(id:string)=>MODEL_REGISTRY.find(m=>m.id===id)!;
assert.equal(primaryWorkflow(get('veo/extend')),'extend');
assert.equal(supportsWorkflow(get('veo/extend'),'text-to-video'),false);
assert.equal(supportsWorkflow(get('pixverse-v6/transition'),'frames'),true);
assert.equal(supportsWorkflow(get('minimax-h3/reference-to-video'),'reference'),true);
assert.equal(supportsWorkflow(get('kling/2-5-turbo-image-to-video-pro'),'image-to-video'),true);
for (const id of ['wan/3-0-video','happywan/video','happywan/video-prime','happyhorse/image-to-video','happyhorse-1-1/reference-to-video'])
  assert.equal(modelVendor(get(id)),'Alibaba');
assert.equal(modelVendor(get('omnihuman-2-0')),'ByteDance');
assert.equal(modelVendor(get('bytedance/seedance-2-5')),'ByteDance');
assert.equal(modelVendor(get('veo-3.1')),'Google');
for (const id of ['happywan/video','happywan/video-prime']) {
  const model = get(id);
  for (const workflow of ['text-to-video','image-to-video','reference','frames','video-to-video','extend'] as const)
    assert.ok(supportsWorkflow(model,workflow),id + ' supports ' + workflow);
  assert.equal(firstImageParameter(model,'image-to-video')?.key,'first_frame_url');
  assert.deepEqual(workflowDefaults(model,'video-to-video'),{reference_task_type:'edit',aspect_ratio:'adaptive',duration:-1});
  const extend = prepareKieInput(model,{prompt:'Continue',...workflowDefaults(model,'extend'),
    reference_video_urls:['https://example.com/source.mp4']});
  assert.equal(extend.reference_task_type,'extend');
}
const reference=get('minimax-h3/reference-to-video');
assert.equal(firstImageParameter(reference,'reference')?.key,'reference_image_urls');
const frames=get('minimax-h3/image-to-video');
assert.equal(firstImageParameter(frames,'frames')?.key,'first_frame_url');
assert.doesNotThrow(()=>prepareKieInput(frames,{prompt:'test',first_frame_url:'https://example.com/source.png'}));
assert.equal(thumbnailUrl('/library/a.mp4','video'),'/api/media/thumbnail?url=%2Flibrary%2Fa.mp4');
assert.equal(thumbnailUrl('https://example.com/a.mp4','video'),null);
assert.equal(thumbnailUrl('/library/a.png','image'),null);
const memory=new Map<string,string>();
const storage={getItem:(key:string)=>memory.get(key)||null,setItem:(key:string,value:string)=>{memory.set(key,value);}};
rememberSelection(storage,'project-a','video',{modelKey:modelKey(get('minimax-h3/text-to-video')),workflow:'text-to-video'});
assert.equal(savedSelection(storage,'project-a','video')?.modelKey,'text-to-video:minimax-h3/text-to-video');
assert.equal(savedSelection(storage,'project-b','video'),undefined,'Projects must not share their last model');
assert.ok(toggleFavoriteModel(storage,'text-to-video:minimax-h3/text-to-video').has('text-to-video:minimax-h3/text-to-video'));
assert.ok(favoriteModels(storage).has('text-to-video:minimax-h3/text-to-video'));
assert.equal(toggleFavoriteModel(storage,'text-to-video:minimax-h3/text-to-video').size,0);
const run=promisify(execFile);
const binary=process.env.FFMPEG_PATH||await fs.access('/opt/homebrew/bin/ffmpeg').then(()=>'/opt/homebrew/bin/ffmpeg').catch(()=>'ffmpeg');
const directory=await fs.mkdtemp(path.join(os.tmpdir(),'studio-thumbnails-'));
try{
 try{await run(binary,['-version']);}catch{console.log('Workflow checks passed; ffmpeg thumbnail integration skipped (binary unavailable).');process.exitCode=0;}
 if(process.exitCode!==0){
 const video=path.join(directory,'fixture.mp4');
 await run(binary,['-hide_banner','-loglevel','error','-f','lavfi','-i','color=c=violet:s=320x180:d=1','-pix_fmt','yuv420p',video]);
 const thumbnail=createThumbnailer(path.join(directory,'cache'));
 const [first,second]=await Promise.all([thumbnail(video),thumbnail(video)]);
 assert.equal(first,second);const image=await fs.readFile(first);assert.equal(image[0],0xff);assert.equal(image[1],0xd8);assert.ok(image.length>100);
 const time=(await fs.stat(first)).mtimeMs;await thumbnail(video);assert.equal((await fs.stat(first)).mtimeMs,time,'Cached thumbnail must be reused');
 await assert.rejects(()=>thumbnail(path.join(directory,'missing.mp4')));
 console.log('Workflow filters, reference mapping, real video thumbnail extraction and cache checks passed.');
 }
}finally{await fs.rm(directory,{recursive:true,force:true});}

// Transfers must target the requested input, including array-valued references.
const {imageDestination, appendImageValues, lastFrameTime} = await import('../src/models/imageInputs');
const seed = get('bytedance/seed3d-3-0-image-to-3d');
assert.equal(imageDestination(seed, '3d')?.param?.key, 'front_image_url');
assert.equal(imageDestination(seed, '3d')?.workflow, 'image-to-3d');
assert.equal(imageDestination(get('bytedance/seed3d-3-0-mesh-to-texture'), '3d'), null, 'Do not send a picture to a workflow requiring a mesh');
const h3 = get('minimax-h3/image-to-video');
assert.equal(imageDestination(h3, '3d'), null);
assert.equal(imageDestination(h3, 'first')?.param?.key, 'first_frame_url');
assert.equal(imageDestination(h3, 'last')?.param?.key, 'last_frame_url');
assert.equal(imageDestination(h3, 'last')?.workflow, 'frames');
assert.equal(imageDestination(get('minimax-h3/reference-to-video'), 'reference')?.param?.key, 'reference_image_urls');
assert.equal(imageDestination(get('minimax-h3/text-to-video'), 'last'), null, 'Never silently send an end frame to the first-frame input');
const referenceParam = get('minimax-h3/reference-to-video').params!.find(p => p.key === 'reference_image_urls')!;
assert.deepEqual(appendImageValues({...referenceParam, maxFiles: 2}, ['one'], ['two', 'three']), ['one', 'two']);
assert.deepEqual(appendImageValues(referenceParam, ['one'], ['one', 'two']), ['one', 'two']);
assert.equal(appendImageValues(imageDestination(h3, 'last')!.param!, 'old', ['new']), 'new');
assert.equal(lastFrameTime(Infinity), 0);
assert.equal(lastFrameTime(0), 0);
assert.equal(lastFrameTime(10), 9.999);
assert.ok(lastFrameTime(0.0001) >= 0);
console.log('First/end/reference routing, reference limits, replacement and end-of-clip time checks passed.');
assert.equal(imageDestination(get('minimax-h3/reference-to-video'), 'first'), null, 'Reference-only models cannot anchor a first frame');
assert.equal(imageDestination(get('happyhorse/reference-to-video'), 'reference')?.workflow, 'reference', 'Reference models with generic image inputs remain available');
assert.equal(imageDestination(get('happyhorse/video-edit'), 'reference')?.workflow, 'video-to-video', 'A reference must not hide the required source-video workflow');

// Mixed Finder / Library inputs use the same ordered reference list.
for (const [id,limit] of [
 ['bytedance/seedream-v4-edit',10], ['seedream/4.5-edit',14],
 ['seedream/5-pro-image-to-image',10], ['seedream/5-5-image-to-image',10],
 ['nano-banana-pro',8], ['nano-banana-3',14], ['minimax-h3/image-edit',16],
 ['qwen3/image-to-image',3], ['gpt-image/1.5-image-to-image',16],
 ['gpt-image-2-6/flare-image-to-image',16], ['gpt-image-2-6/sunburst-image-to-image',16],
] as const) {
 const model=MODEL_REGISTRY.find(m=>m.id===id && ['image-to-image','image-edit'].includes(m.category))!;
 const slot=firstImageParameter(model,model.category as 'image-to-image'|'image-edit')!;
 assert.equal(slot.key,model.imageInputKey,id);assert.equal(slot.maxFiles,limit,id);
 const urls=['https://example.com/finder-a.png','https://example.com/library-b.png','https://example.com/finder-c.png'];
 const first=appendImageValues(slot,[],[urls[0]]);
 const mixed=appendImageValues(slot,first,urls.slice(1));
 assert.deepEqual(mixed,urls,id);
 assert.deepEqual(prepareKieInput(model,{prompt:'Combine these references', [slot.key]:mixed})[slot.key],urls,id);
 assert.throws(()=>prepareKieInput(model,{prompt:'Combine these references',[slot.key]:Array.from({length:limit+1},(_,i)=>'https://example.com/'+i+'.png')}),id);
}
console.log('Ordered mixed reference inputs and provider maximums passed.');

const {freshDraft,remixDraft,remixWorkflow}=await import('../src/models/creationDraft');
for(const id of ['happywan/video','happywan/video-prime']){
 const model=get(id);
 const old={output_format:'png',first_frame_url:'https://example.com/old.png',reference_image_urls:['old'],duration:'10',unknown_field:'leftover',__workflow:'image-to-video'};
 const restored=remixDraft(model,'image-to-video',old);
 assert.equal(restored.output_format,'mp4');
 assert.equal(restored.duration,10);
 assert.equal(restored.unknown_field,undefined);
 assert.equal(remixWorkflow(model,old),'image-to-video');
 const next=freshDraft(model,'text-to-video');
 assert.equal(next.first_frame_url,'');
 assert.deepEqual(next.reference_image_urls,[]);
 assert.equal(next.duration,10);
 const {happyWanWorkflowInput}=await import('../src/models/happywan');
 const blank=happyWanWorkflowInput(restored,'text-to-video');
 assert.equal(blank.first_frame_url,undefined);
 assert.equal(blank.reference_image_urls,undefined);
 assert.equal(blank.reference_task_type,'auto');
}
console.log('Fresh drafts, sanitized remix, and blank HappyWan text workflow isolation passed.');

{
 const {wan30WorkflowInput}=await import('../src/models/wan30');
 for(const id of ['wan/3-0-video','wan/3-0-video-prime']){
  const m=MODEL_REGISTRY.find(m=>m.id===id&&m.category==='image-to-video')!;
  assert.equal(imageDestination(m,'first')?.param?.key,'first_frame_url');
  assert.equal(firstImageParameter(m,'image-to-video')?.key,'first_frame_url');
  assert.equal(imageDestination(m,'last')?.param?.key,'last_frame_url');
  const p=wan30WorkflowInput({first_frame_url:'https://example.com/first.png',reference_image_urls:['https://example.com/reference.png'],duration:5},'image-to-video');
  assert.equal(p.first_frame_url,'https://example.com/first.png');assert.equal(p.reference_image_urls,undefined);
  assert.equal(wan30WorkflowInput(p,'text-to-video').first_frame_url,undefined);
  assert.equal(prepareKieInput(m,{...p,prompt:'A leaf moves'}).first_frame_url,p.first_frame_url);
 }
 console.log('Wan 3.0 captured frame destinations and workflow isolation passed.');
}

{
 const i=MODEL_REGISTRY.find(m=>m.id==='pixverse-v7/image-to-video')!,r=MODEL_REGISTRY.find(m=>m.id==='pixverse-v7/reference-to-video')!;
 assert.equal(imageDestination(i,'first')?.param?.key,'image_urls');
 assert.equal(firstImageParameter(i,'image-to-video')?.key,'image_urls');
 assert.equal(imageDestination(r,'reference')?.param?.key,'reference_image_urls');
 assert.equal(imageDestination(r,'first'),null);
 assert.equal(supportsWorkflow(r,'image-to-video'),false);
 assert.equal(supportsWorkflow(r,'reference'),true);
}
