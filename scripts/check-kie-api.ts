import assert from 'node:assert/strict';
import {MODEL_REGISTRY, defaultsFor, type RegistryModel} from '../src/models/registry';
import {prepareKieInput} from '../providers/kie-input';
import {kieAdapter} from '../providers/kie';
const model=(id:string,category?:string)=>{
  const found=MODEL_REGISTRY.find(m=>m.id===id&&(!category||m.category===category));
  assert.ok(found,id);return found;
};
const prepare=(m:RegistryModel,input:Record<string,unknown>)=>prepareKieInput(m,{...defaultsFor(m),...input});
const image='https://example.com/input.png',video='https://example.com/input.mp4';
const aliases:Record<string,string>={
  'kling/2-6-text-to-video':'kling-2.6/text-to-video',
  'kling/2-5-turbo-image-to-video-pro':'kling/v2-5-turbo-image-to-video-pro',
  'kling/2-1-master-image-to-video':'kling/v2-1-master-image-to-video',
  'hailuo/2-3-pro-image-to-video':'hailuo/2-3-image-to-video-pro',
  'wan/2-7-video-edit':'wan/2-7-videoedit',
  'volcengine-video-to-video-lip-sync':'volcengine/video-to-video-lip-sync',
};
for(const [local,remote] of Object.entries(aliases))assert.equal(model(local).mappings[0].modelId,remote);
assert.equal(model('grok-imagine-image-2-0','text-to-image').mappings[0].modelId,'grok-imagine-image-2-0/text-to-image');
assert.equal(model('grok-imagine-image-2-0','image-to-image').mappings[0].modelId,'grok-imagine-image-2-0/image-edit');
assert.ok(model('kling/2-1-pro').unavailableReason,'Unsupported T2V must not be sent to an image-only endpoint');
const kling=prepare(model('kling/2-5-turbo-image-to-video-pro'),{prompt:'test',__sourceImage:image});
assert.equal(kling.image_url,image);assert.equal(kling.image_urls,undefined);
assert.equal(kling.mode,undefined);assert.equal(kling.aspect_ratio,undefined);
const kling26=prepare(model('kling/2-6-image-to-video'),{prompt:'test',__sourceImage:image});
assert.deepEqual(kling26.image_urls,[image]);
assert.deepEqual(prepare(model('kling/2-6-image-to-video'),{prompt:'test',image_url:image}).image_urls,[image]);assert.equal(kling26.image_url,undefined);assert.equal(kling26.aspect_ratio,undefined);
assert.equal(prepare(model('hailuo/2-3-pro-image-to-video'),{prompt:'test',__sourceImage:image}).image_url,image);
assert.equal(prepare(model('happyhorse/video-edit'),{prompt:'edit',__sourceVideo:video,duration:5}).duration,undefined);
const wanEdit=prepare(model('wan/2-7-video-edit'),{prompt:'test',video_urls:[video],duration:'5'});
assert.equal(wanEdit.video_url,video);assert.equal(wanEdit.duration,5);
assert.equal(prepare(model('grok-imagine/text-to-video'),{prompt:'test',duration:'6'}).duration,6);
const seedance=model('bytedance/seedance-2-5');
assert.throws(()=>prepare(seedance,{prompt:'test',first_frame_url:image,reference_video_urls:[video]}),/cannot be combined/);
assert.throws(()=>prepare(seedance,{prompt:'test',duration:3}),/4–30/);
assert.equal(prepare(seedance,{prompt:'test',duration:-1}).duration,-1);
assert.throws(()=>prepare(model('gpt-image-2-text-to-image'),{prompt:'test',background:'transparent',resolution:'2K'}),/1K/);
const upscale=model('grok-imagine/video-upscale');
assert.throws(()=>prepare(upscale,{__sourceVideo:video}),/task ID/);
assert.equal(prepare(upscale,{task_id:'old-task'}).task_id,'old-task');
const extended=prepare(model('grok-imagine/video-extend'),{prompt:'test',task_id:'old-task',extend_times:'10',extend_at:2});
assert.equal(extended.extend_times,'10');assert.equal(extended.resolution,undefined);
assert.throws(()=>prepare(model('grok-imagine/video-extend'),{prompt:'test',task_id:'old-task',extend_at:1}),/at least 2/);
const veo=model('veo-3.1','image-to-video');
const input=prepare(veo,{prompt:'test',__sourceImage:image,duration:'8',aspectRatio:'auto',callBackUrl:'https://example.com/callback'});
assert.deepEqual(input.image_urls,[image]);assert.equal(input.generation_type,'FIRST_AND_LAST_FRAMES_2_VIDEO');
assert.equal(input.aspect_ratio,'Auto');assert.equal(input.duration,8);assert.equal(input.seeds,undefined);assert.equal(input.generationType,undefined);
assert.throws(()=>prepare(veo,{prompt:'test',generationType:'REFERENCE_2_VIDEO',duration:6,veo_reference_image_urls:[image]}),/8 seconds/);
assert.throws(()=>prepare(veo,{prompt:'test',model:'veo3',generationType:'REFERENCE_2_VIDEO',duration:8,veo_reference_image_urls:[image]}),/retired.*Select Lite/);
assert.equal(prepare(model('veo/extend'),{prompt:'continue',taskId:'old-task'}).task_id,'old-task');
assert.equal(prepare(model('veo/get-4k-video'),{taskId:'old-task'}).task_id,'old-task');
assert.equal(prepare(model('veo/get-1080p-video'),{taskId:'old-task'}).taskId,'old-task');
const originalFetch=globalThis.fetch;
const calls:{url:string;body:any}[]=[];
let response:any={code:200,data:{taskId:'new-task'}};
globalThis.fetch=async(url,options)=>{
  assert.ok(String(url).startsWith('https://api.kie.ai/api/v1/'),'Only mocked Kie calls are allowed');
  calls.push({url:String(url),body:options?.body?JSON.parse(String(options.body)):undefined});
  return new Response(JSON.stringify(response));
};
const adapter=kieAdapter(()=>'fixture');
try {
  await adapter.submit(veo.mappings[0],input);
  assert.equal(calls.at(-1)!.url,'https://api.kie.ai/api/v1/jobs/createTask');
  assert.equal(calls.at(-1)!.body.model,'veo-3-1');
  assert.equal(calls.at(-1)!.body.callBackUrl,'https://example.com/callback');
  assert.equal(calls.at(-1)!.body.input.callBackUrl,undefined);
  assert.equal(calls.at(-1)!.body.input.duration,8);
  const extension=model('veo/extend');
  await adapter.submit(extension.mappings[0],prepare(extension,{prompt:'continue',taskId:'old-task'}));
  assert.equal(calls.at(-1)!.url,'https://api.kie.ai/api/v1/jobs/createTask');
  assert.equal(calls.at(-1)!.body.input.task_id,'old-task');
  // A saved mapping without apiVersion still belongs to the legacy Veo API.
  await adapter.submit({provider:'kie',modelId:'veo-3.1'},{prompt:'old payload',imageUrls:[image]});
  assert.equal(calls.at(-1)!.url,'https://api.kie.ai/api/v1/veo/generate');
  assert.deepEqual(calls.at(-1)!.body.imageUrls,[image]);
  response={code:200,data:{successFlag:1,response:{resultUrls:[video]}}};
  assert.equal((await adapter.poll({taskId:'legacy-task',status:'running',outputs:[]},{provider:'kie',modelId:'veo-3.1'})).status,'completed');
  assert.match(calls.at(-1)!.url,/veo\/record-info/);
  response={code:200,data:{state:'success',creditsConsumed:180,resultJson:JSON.stringify({data:{result_urls:[video],origin_urls:['https://example.com/720-preview.mp4']}})}};
  const job={taskId:'market-task',status:'running' as const,outputs:[],settings:{resolution:'4k'}};
  const completed=await adapter.poll(job,veo.mappings[0]);
  assert.match(calls.at(-1)!.url,/jobs\/recordInfo/);assert.deepEqual(completed.outputs,[video]);
  assert.equal(completed.finalCost?.credits,180);assert.equal(completed.finalCost?.kind,'final');
  response.data.resultJson=JSON.stringify({data:{result_urls:[],origin_urls:[video]}});
  assert.equal((await adapter.poll(job,veo.mappings[0])).status,'running','Do not complete a paid HD job with its 720p preview');
  response={code:200,data:{resultUrl:video}};
  const direct=await adapter.submit(model('veo/get-1080p-video').mappings[0],{taskId:'old-task'});
  assert.equal(direct.status,'completed');assert.deepEqual(direct.outputs,[video]);
} finally {globalThis.fetch=originalFetch;}
console.log('Kie API migration: wire IDs, validation, callbacks, legacy job recovery, HD outputs and reported charges passed (mocked; no paid calls).');

// Kling 4.0 public contract and billing, verified 2026-11-03.
const k4text=model('kling-4.0/keyframe-to-video','text-to-video');
const k4frames=model('kling-4.0/keyframe-to-video','image-to-video');
const k4ref=model('kling-4.0/reference-to-video');
assert.equal(k4ref.mappings[0].modelId,'kling-4.0/reference-to-video');
assert.equal(prepare(k4text,{prompt:'A landscape',duration:'30'}).duration,30);
assert.equal(prepare(k4frames,{prompt:'@first_frame to @last_frame',__sourceImage:image,last_frame_url:image}).first_frame_url,image);
assert.deepEqual(prepare(k4ref,{prompt:'@image_1 in @video_1',__sourceImage:image,__sourceVideo:video}).video_urls,[video]);
assert.throws(()=>prepare(k4text,{prompt:'test',duration:31}),/3–30/);
assert.equal(prepare(k4text,{prompt:'test',resolution:'4k',hdr:true}).hdr,true);
assert.throws(()=>prepare(k4text,{prompt:'test',resolution:'8k'}),/resolution must be/);
assert.throws(()=>prepare(k4text,{prompt:'test',resolution:'720p',hdr:true}),/HDR/);
assert.throws(()=>prepare(k4ref,{prompt:'@image_2',image_urls:[image]}),/undeclared/);
assert.throws(()=>prepare(k4ref,{prompt:'test',image_urls:Array(11).fill(image)}),/10/);
assert.throws(()=>prepare(k4frames,{prompt:'test',last_frame_url:image}),/first frame/);
assert.throws(()=>prepare(k4frames,{prompt:'test',duration:3,first_frame_url:image,keyframe_urls:Array(4).fill(image)}),/frame count/);
assert.equal(prepare(k4text,{prompt:'test',sound:false}).sound,undefined);
const {estimateModelCredits: k4credits}=await import('../src/types');
for(const [resolution,normal,withVideo] of [['720p',28.5,17],['1080p',42.5,25.5]] as const) {
  assert.equal(k4credits(k4text,{duration:10,resolution}),10*normal);
  assert.equal(k4credits(k4ref,{duration:10,resolution,video_urls:[video]}),null);
  assert.equal(k4credits(k4ref,{duration:10,resolution},'video',5),20*withVideo);
  assert.equal(k4credits(k4ref,{duration:10,resolution},'video',15),25*withVideo);
}
console.log('Kling 4.0 request and pricing checks passed.');

// Kie December jobs/createTask fixtures. All submissions and polls use the fake fetch above.
const house = 'https://example.com/house.png';
const audio = 'https://example.com/speech.wav';
const decemberFixtures: {id:string;category?:Parameters<typeof model>[1];settings:Record<string,any>;wire:Record<string,any>}[] = [
  {id:'nano-banana-3',category:'text-to-image',settings:{prompt:'house',resolution:'8K',background:'opaque'},wire:{prompt:'house',resolution:'8K',background:'opaque'}},
  {id:'nano-banana-3',category:'image-to-image',settings:{prompt:'house',__sourceImage:house,image_input:[image],background:'transparent'},wire:{prompt:'house',image_input:[house,image],background:'transparent'}},
  {id:'nano-banana-3-layer-decomposition',settings:{__sourceImage:house,resolution:'2K'},wire:{image_url:house,resolution:'2K'}},
  {id:'nano-banana-3-upscale',settings:{__sourceImage:house,resolution:'4K',output_format:'png',prompt:'unused'},
    wire:{image_url:house,resolution:'4K',output_format:'png'}},
  {id:'nano-banana-3',category:'image-to-image',settings:{__sourceImage:house,prompt:'Edit the window',mask_url:image,output_format:'png'},
    wire:{image_input:[house],prompt:'Edit the window',mask_url:image,output_format:'png'}},
  {id:'nano-banana-3',category:'text-to-image',settings:{prompt:'Frame',video_url:video,output_format:'webp'},
    wire:{prompt:'Frame',video_url:video,output_format:'webp'}},
  {id:'nano-banana-2-1',category:'image-to-image',settings:{prompt:'house',__sourceImage:house,image_input:[image],output_format:'png'},wire:{prompt:'house',image_input:[house,image],output_format:'png'}},
  {id:'minimax-h3/text-to-image',settings:{prompt:'house',width:1920,height:1080,resolution:'2K',aspect_ratio:'16:9'},wire:{prompt:'house',width:1920,height:1080}},
  {id:'minimax-h3/image-edit',settings:{prompt:'house',__sourceImage:house,image_urls:[image],resolution:'4K'},wire:{prompt:'house',image_urls:[house,image],resolution:'4K'}},
  {id:'qwen3/pro-text-to-image',settings:{prompt:'house',image_size:'16:9',output_format:'png'},wire:{prompt:'house',image_size:'16:9',output_format:'png'}},
  {id:'pixverse-v6-max/text-to-video',settings:{prompt:'move',duration:15,quality:'1080p',generate_audio_switch:true},wire:{prompt:'move',duration:15,quality:'1080p',generate_audio_switch:true}},
  {id:'pixverse-v6-max/image-to-video',settings:{prompt:'move',__sourceImage:house,quality:'720p'},wire:{prompt:'move',image_urls:[house],quality:'720p'}},
  {id:'longcat/avatar-1-6',settings:{__sourceImage:house,audio_url:audio,resolution:'480p',__sourceAudioDuration:5},wire:{image_url:house,audio_url:audio,resolution:'480p'}},
  {id:'omnihuman-2-0',settings:{__sourceImage:house,audio_url:audio,enable_watermark:true},wire:{image_urls:[house],audio_url:audio,enable_watermark:true}},
  {id:'happywan/video',settings:{prompt:'move',first_frame_url:house,last_frame_url:image,duration:5,audio:false},
    wire:{prompt:'move',first_frame_url:house,last_frame_url:image,duration:5,audio:false}},
  {id:'happywan/video-prime',settings:{reference_video_urls:[video],reference_task_type:'edit',duration:-1,aspect_ratio:'adaptive'},
    wire:{reference_video_urls:[video],reference_task_type:'edit',duration:-1,aspect_ratio:'adaptive'}},
  {id:'bytedance/seedance-2-5-draft',settings:{prompt:'',draft_task_id:'37',resolution:'1080p',output_format:'mp4'},wire:{draft_task_id:'37',resolution:'1080p',output_format:'mp4'}},
  {id:'google/gemini-omni-flash-1-2-extend',settings:{task_id:'task_xxxxxxxx',prompt:'Continue',duration:5,image_urls:[image],__inheritedResolution:'720p'},
    wire:{task_id:'task_xxxxxxxx',prompt:'Continue',duration:5,image_urls:[image]}},
  {id:'grok-imagine-image-2-0/segment-map',settings:{image_url:house},wire:{image_url:house}},
  {id:'grok-imagine-image-2-0/segment-map',settings:{task_id:'task_original'},wire:{task_id:'task_original'}},
  {id:'grok-imagine-image-2-0/segment-edit',settings:{task_id:'task_original',mask_indexs:0,prompt:'Change the window'},wire:{task_id:'task_original',mask_indexs:[0],prompt:'Change the window'}},
];
response={code:200,data:{taskId:'fixture-december'}};
globalThis.fetch=async (url,options) => {
  assert.equal(String(url),'https://api.kie.ai/api/v1/jobs/createTask');
  calls.push({url:String(url),body:JSON.parse(String(options?.body))});
  return new Response(JSON.stringify(response));
};
try {
  for (const fixture of decemberFixtures) {
    const registered=model(fixture.id,fixture.category);
    assert.equal((await adapter.submit(registered.mappings[0],prepareKieInput(registered,fixture.settings))).taskId,'fixture-december');
    assert.deepEqual(calls.at(-1)?.body,{model:fixture.id,input:fixture.wire},fixture.id);
  }
} finally {globalThis.fetch=originalFetch;}
assert.throws(() => prepare(model('pixverse-v6-max/image-to-video'),{__sourceImage:house,aspect_ratio:'1:1'}),/Unsupported parameter/);
assert.throws(() => prepare(model('happywan/video'),{first_frame_url:house,reference_video_urls:[video]}),/frames or reference/);
assert.throws(() => prepare(model('nano-banana-3-layer-decomposition'),{image_url:[house,image]}),/one source image/);
assert.throws(() => prepare(model('grok-imagine-image-2-0/segment-map'),{image_url:house,task_id:'another'}),/one source/);
assert.throws(() => prepare(model('veo/extend'),{taskId:'old',prompt:'Continue',model:'fast'}),/retired/);
assert.deepEqual(prepareKieInput(model('veo/get-1080p-video'),{taskId:'parent',index:1}),{taskId:'parent',index:1});
assert.deepEqual(prepareKieInput(model('veo/get-4k-video'),{taskId:'parent',index:1}),{task_id:'parent',index:1});
const segments={resultObject:{segments_count:1,segments:[{index:0,name:'Window',maskUrl:image}]}};
const mapResult=adapter.normalize({data:{taskId:'map',state:'success',resultJson:JSON.stringify(segments),creditsConsumed:0}});
assert.deepEqual(mapResult.outputs,[]);
assert.deepEqual(JSON.parse(mapResult.text!),segments);
assert.equal(mapResult.finalCost?.credits,0);
const splitResult=adapter.normalize({data:{taskId:'split',state:'success',resultJson:JSON.stringify({resultUrls:[house,image]}),creditsConsumed:12}});
assert.deepEqual(splitResult.outputs,[house,image]);
assert.equal(splitResult.finalCost?.credits,12);
console.log('December provider contracts, structured masks and decomposition outputs passed.');

const up4k=model('veo/get-4k-video');
let hdResponse:Record<string,any> = {code:422,msg:'4k is processing. It should be ready in 5-10 minutes.',
  data:{taskId:'hd-task',resultUrls:null}};
globalThis.fetch=async (url,options) => {
  assert.match(String(url),/\/jobs\/(createTask|recordInfo)/);
  assert.ok(options);
  return Response.json(hdResponse);
};
try {
  assert.equal((await adapter.submit(up4k.mappings[0],{task_id:'old-task',index:0})).taskId,'hd-task');
  hdResponse={code:422,msg:'The video has been generated successfully',data:{taskId:'hd-task',resultUrls:[video],imageUrls:[image]}};
  assert.deepEqual((await adapter.submit(up4k.mappings[0],{task_id:'old-task',index:0})).outputs,[video]);
  hdResponse={code:200,data:{state:'success',resultJson:JSON.stringify({data:{result_urls:[video],imageUrls:[image]}})}};
  assert.deepEqual((await adapter.poll({taskId:'hd-task',status:'running',outputs:[]},up4k.mappings[0])).outputs,[video]);
  await assert.rejects(adapter.submit(veo.mappings[0],{prompt:'old preset',model:'veo3_fast'}),/retired/);
} finally {globalThis.fetch=originalFetch;}
const omni12=model('google/gemini-omni-flash-1-2','video-to-video');
assert.deepEqual(prepareKieInput(omni12,{prompt:'Edit the stage',__sourceVideo:video,resolution:'720p',duration:4}),
  {prompt:'Edit the stage',resolution:'720p',video_list:[video]});
console.log('Veo HD result variants and Omni 1.2 edit wire format passed.');

assert.throws(() => prepareKieInput(model('nano-banana-3','image-to-image'),
  {__sourceImage:house,mask_url:image,video_url:video}),/masks require/);
assert.throws(() => prepareKieInput(model('nano-banana-3','image-to-image'),
  {__sourceImage:house,background:'transparent',output_format:'jpeg'}),/transparent background/);
assert.throws(() => prepareKieInput(model('nano-banana-3-upscale'),{image_url:[house,image]}),/one source image/);

// Local editor adapters use the documented provider-specific wire format.
{
 const {editInput}=await import('../src/models/localImageEdit');
 const {MODEL_REGISTRY}=await import('../src/models/registry');
 const source='https://example.com/source.png',mask='https://example.com/mask.png';
 for(const id of ['wan/2-7-image','wan/2-7-image-pro']){
  const m=MODEL_REGISTRY.find(m=>m.id===id&&m.category==='image-edit')!;
  const input=editInput(m,'box',source,[[10,20,100,200]],'2K');
  const wire=prepareKieInput(m,{prompt:'Local edit',...input});
  assert.deepEqual(wire.bbox_list,[[[10,20,100,200]]]);assert.deepEqual(wire.input_urls,[source]);
  assert.throws(()=>prepareKieInput(m,{prompt:'Local edit',...input,bbox_list:[[[0,0,1,1],[0,0,2,2],[0,0,3,3]]]}),/two valid/);
 }
 for(const id of ['nano-banana-3','qwen2-1/image-to-image','gpt-image-2-6/flare-image-to-image','gpt-image-2-6/sunburst-image-to-image','ideogram/v3-edit','ideogram/character-edit']){
  const m=MODEL_REGISTRY.find(m=>m.id===id&&['image-to-image','image-edit'].includes(m.category))!;
  const input=editInput(m,id.startsWith('ideogram')?'black-mask':'white-mask',source,mask,'1K');
  assert.equal(prepareKieInput(m,{prompt:'Local edit',...input}).mask_url,mask);
 }
 const m=MODEL_REGISTRY.find(m=>m.id==='grok-imagine-image-2-0/segment-edit')!;
 assert.deepEqual(prepareKieInput(m,{prompt:'Local edit',task_id:'source-task',mask_indexs:[0,2]}).mask_indexs,[0,2]);
 console.log('Local image edit API adapters passed.');
}

{
 const {editInput,editAspect,sameImageAspect,coordinateEditPrompt,coordinateTags,editMethods}=await import('../src/models/localImageEdit');
 const m=model('seedream/5-5-image-to-image','image-to-image');
 const dimensions=[{w:768,h:1024,ratio:'3:4'},{w:1920,h:1080,ratio:'16:9'},{w:1024,h:1024,ratio:'1:1'},{w:1024,h:768,ratio:'4:3'},{w:1080,h:1920,ratio:'9:16'}];
 for(const {w,h,ratio} of dimensions){
  const input=editInput(m,'coordinates',image,[[10,20,100,200]],'2K',{w,h});
  assert.equal(input.aspect_ratio,ratio);assert.deepEqual(input.image_urls,[image]);assert.equal(input.mask_url,undefined);
  assert.equal(prepareKieInput(m,{prompt:'Recolor a vase',...input}).aspect_ratio,ratio);
 }
 assert.equal(editAspect(m,'coordinates',{w:1000,h:1370}).unsupported,true);
 assert.throws(()=>editInput(m,'coordinates',image,[[10,20,100,200]],'2K',{w:1000,h:1370}),/not supported/);
 assert.equal(sameImageAspect({w:768,h:1024},{w:1536,h:2048}),true);
 assert.equal(sameImageAspect({w:768,h:1024},{w:1024,h:1024}),false);
 const tags=coordinateTags([[0,0,300,400],[30,40,150,200]],{w:300,h:400});
 assert.equal(tags,'<bbox>0 0 999 999</bbox> <bbox>100 100 500 500</bbox>');
 const instruction=coordinateEditPrompt('Recolor a vase',[[30,40,150,200]],{w:300,h:400});
 assert.ok(instruction.includes('<bbox>100 100 500 500</bbox>'));
 assert.equal(prepareKieInput(m,{prompt:instruction,...editInput(m,'coordinates',image,[[30,40,150,200]],'1.5K',{w:300,h:400})}).prompt,instruction);
 assert.deepEqual(editMethods(m),['coordinates']);
 assert.deepEqual(editMethods(model('qwen3/image-to-image')),[]);
 console.log('Image editor source aspect ratio and unsupported geometry safeguards passed.');
}


// Wan 3.0 request regression: actual I2V failure used lowercase 480p.
for(const id of ['wan/3-0-video','wan/3-0-video-prime']){
 const m=model(id,'image-to-video');
 for(const r of ['480p','720p','1080p','480P']){
  const wire=prepareKieInput(m,{prompt:'A kite moves in the breeze',resolution:r,duration:10,aspect_ratio:'16:9',seed:0,__sourceImage:image});
  assert.equal(wire.first_frame_url,image);assert.equal(wire.resolution,r.toUpperCase());assert.equal(wire.duration,10);assert.equal(wire.audio,true);assert.equal(wire.image_url,undefined);
 }
 const first=prepareKieInput(m,{prompt:'Clouds move',first_frame_url:image,resolution:'720p',duration:'5',audio:false});
 assert.equal(first.aspect_ratio,'adaptive');assert.equal(first.audio,false);assert.equal(first.duration,5);
 assert.throws(()=>prepareKieInput(m,{first_frame_url:image,reference_image_urls:[image]}),/cannot be combined/);
 assert.throws(()=>prepareKieInput(m,{last_frame_url:image}),/requires a first frame/);
 assert.throws(()=>prepareKieInput(m,{first_frame_url:image,duration:1}),/2–30/);
 assert.throws(()=>prepareKieInput(m,{first_frame_url:image,__sourceWidth:100,__sourceHeight:100}),/240–8000/);
 assert.equal(prepareKieInput(m,{first_frame_url:image,duration:-1}).duration,-1);
}
console.log('Wan 3.0 / Prime first-frame payload, resolution casing and media constraints passed.');

for(const id of ['wan/3-0-video','wan/3-0-video-prime']){
 const m=model(id,'image-to-video');
 const adapter=kieAdapter(()=> 'fixture');
 const prompt='Camera remains fixed.\nThe kite moves left, then right. Keep the background unchanged.';
 await assert.rejects(adapter.submit(m.mappings[0],{first_frame_url:'/library/local.png',resolution:'480P'}),/uploaded before submitting/);
 const orig=globalThis.fetch;
 try {
   globalThis.fetch=async (url,init)=>{
      assert.equal(String(url),'https://api.kie.ai/api/v1/jobs/createTask');
      const body=JSON.parse(String(init?.body));
      assert.equal(body.model,id);
      assert.equal(body.input.prompt,prompt);
      assert.equal(body.input.first_frame_url,image);
      assert.equal(body.input.resolution,'480P');
      assert.equal(body.input.reference_image_urls,undefined);
      return new Response(JSON.stringify({code:200,data:{taskId:'wan30-fixture'}}),{status:200});
   };
   for(const frame of [{__sourceImage:image},{first_frame_url:image}]){
     const input=prepareKieInput(m,{prompt,resolution:'480p',duration:10,...frame});
     assert.equal((await adapter.submit(m.mappings[0],input)).taskId,'wan30-fixture');
   }
 }finally{globalThis.fetch=orig;}
}
console.log('Wan 3.0 / Prime exact multiline prompt and first frame in the outgoing JSON passed.');

{
 const t=model('pixverse-v7/text-to-video'),i=model('pixverse-v7/image-to-video'),r=model('pixverse-v7/reference-to-video');
 const text=prepareKieInput(t,{prompt:'Ocean waves',duration:60,quality:'2k',aspect_ratio:'21:9',generate_audio_switch:false});
 assert.deepEqual(text,{prompt:'Ocean waves',duration:60,quality:'2k',aspect_ratio:'21:9',generate_audio_switch:false});
 const frame=prepareKieInput(i,{image_urls:[image],duration:3,quality:'480p'});
 assert.deepEqual(frame.image_urls,[image]);assert.equal(frame.aspect_ratio,undefined);assert.equal(frame.prompt,undefined);
 assert.throws(()=>prepareKieInput(i,{image_urls:[image,image]}),/exactly one/);
 assert.throws(()=>prepareKieInput(t,{prompt:'Ocean',duration:61}),/3 to 60/);
 const ref=prepareKieInput(r,{prompt:'@Image1 follows @Video1 with @Audio1 ',reference_image_urls:[image],reference_video_urls:['https://example.com/v.mp4'],reference_audio_urls:['https://example.com/a.m4a'],__sourceVideoMetadata:[{duration:4.2}],quality:'720p',duration:10,aspect_ratio:'auto'});
 assert.deepEqual(ref.image_references,[{image_url:image,ref_name:'Image1'}]);assert.deepEqual(ref.video_references,[{video_url:'https://example.com/v.mp4',ref_name:'Video1'}]);assert.deepEqual(ref.audio_references,[{audio_url:'https://example.com/a.m4a',ref_name:'Audio1'}]);assert.equal(ref.reference_video_urls,undefined);
 assert.throws(()=>prepareKieInput(r,{prompt:'Ocean',reference_audio_urls:['https://example.com/a.wav']}),/at least one/);
 assert.throws(()=>prepareKieInput(r,{prompt:'Ocean',reference_video_urls:['https://example.com/v.mp4']}),/duration metadata/);
 console.log('PixVerse V7 distinct endpoints, named references and input constraints passed.');
}
{
 const {wholeImageInput,quickToolInput,aspectCropBox}=await import('../src/models/localImageEdit');
 const rembg=model('recraft/remove-background','image-edit');
 assert.equal(rembg.allowsPromptlessGeneration,true);
 const remWire=prepareKieInput(rembg,{...quickToolInput(rembg,image),prompt:'ignored'});
 assert.deepEqual(remWire,{image});
 for(const upId of ['recraft/crisp-upscale','topaz/image-upscale']){
  const um=model(upId,'image-edit');
  assert.equal(um.allowsPromptlessGeneration,true);
  const uWire=prepareKieInput(um,{...quickToolInput(um,image,{upscaleFactor:'4'}),prompt:'ignored'});
  assert.equal(uWire.prompt,undefined);
 }
 const nb3=model('nano-banana-3','image-to-image');
 const nbWhole=wholeImageInput(nb3,image,'2K',{w:1024,h:1024},{background:'transparent',referenceUrls:[house]});
 assert.equal(nbWhole.mask_url,undefined);
 assert.equal(nbWhole.background,'transparent');
 assert.equal(nbWhole.output_format,'png');
 assert.deepEqual(nbWhole.image_input,[image,house]);
 assert.equal(prepareKieInput(nb3,{prompt:'Remove background',...nbWhole}).background,'transparent');
 const qwen21=model('qwen2-1/image-to-image','image-edit');
 const qwWhole=wholeImageInput(qwen21,image,'2K',{w:1280,h:720},{background:'transparent'});
 assert.equal(qwWhole.mask_url,undefined);
 assert.equal(qwWhole.background,'transparent');
 assert.equal(prepareKieInput(qwen21,{prompt:'Cut out subject',...qwWhole}).background,'transparent');
 assert.deepEqual(aspectCropBox(1000,1000,16/9),[0,218,1000,781]);
 console.log('Image Editor Pro whole-image, remove-background, upscale and crop math passed.');
}
{
 const {timelineGenModels,buildTimelineGenInput}=await import('../src/models/timelineGenerate');
 const startModels=timelineGenModels('start-frame',MODEL_REGISTRY);
 assert.ok(startModels.some(m=>m.id==='wan/3-0-video')&&startModels.some(m=>m.id==='pixverse-v7/image-to-video'));
 const wanStart=prepareKieInput(startModels.find(m=>m.id==='wan/3-0-video')!,{prompt:'Camera pushes in',...buildTimelineGenInput(startModels.find(m=>m.id==='wan/3-0-video')!,'start-frame',{startFrameUrl:image,duration:5,resolution:'720p',audio:true})});
 assert.equal(wanStart.first_frame_url,image);assert.equal(wanStart.resolution,'720P');
 const pixStart=prepareKieInput(startModels.find(m=>m.id==='pixverse-v7/image-to-video')!,{prompt:'Walk forward',...buildTimelineGenInput(startModels.find(m=>m.id==='pixverse-v7/image-to-video')!,'start-frame',{startFrameUrl:image,duration:5,resolution:'720p'})});
 assert.deepEqual(pixStart.image_urls,[image]);
 const refModels=timelineGenModels('ref-images',MODEL_REGISTRY);
 const pixRef=prepareKieInput(refModels.find(m=>m.id==='pixverse-v7/reference-to-video')!,{prompt:'@Image1 walks',...buildTimelineGenInput(refModels.find(m=>m.id==='pixverse-v7/reference-to-video')!,'ref-images',{refImageUrls:[image,house],duration:5,resolution:'720p'})});
 assert.equal(pixRef.image_references?.length,2);
 const veoRef=prepareKieInput(refModels.find(m=>m.id==='veo-3.1')!,{prompt:'Cinematic scene',...buildTimelineGenInput(refModels.find(m=>m.id==='veo-3.1')!,'ref-images',{refImageUrls:[image],duration:8,aspectRatio:'16:9'})});
 assert.equal(veoRef.generation_type,'REFERENCE_2_VIDEO');
 const mixModels=timelineGenModels('mixed',MODEL_REGISTRY);
 const hwMix=prepareKieInput(mixModels.find(m=>m.id==='happywan/video')!,{prompt:'Continue scene',...buildTimelineGenInput(mixModels.find(m=>m.id==='happywan/video')!,'mixed',{refImageUrls:[image],refVideos:[{assetId:'v1',url:'https://example.com/v1.mp4',name:'Clip 1',duration:4}],duration:5,resolution:'720P'})});
 assert.deepEqual(hwMix.reference_image_urls,[image]);
 assert.deepEqual(hwMix.reference_video_urls,['https://example.com/v1.mp4']);
 console.log('Timeline Generate at Playhead model filtering and wire payloads passed.');
}
