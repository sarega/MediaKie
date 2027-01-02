import assert from 'node:assert/strict';
import {dec28Models,dec28Sources,dec28PriceSources,prepareDec28,dec28DraftError,dec28UploadRule,isDec28Transcription,isDec28Tts} from '../src/models/dec28';
import {MODEL_REGISTRY,defaultsFor,estimateCost,resolveModel} from '../src/models/registry';
import {prepareKieInput} from '../providers/kie-input';
import {kieAdapter} from '../providers/kie';
import {primaryWorkflow,supportsWorkflow} from '../src/models/workflows';
import {sectionForModel,modelKey,rememberSelection,savedSelection} from '../src/models/preferences';
const I='https://example.com/image.png',V='https://example.com/video.mp4',A='https://example.com/recording.mp3';
const exactIds=['ace-music-v1-flash/score-transcribe','ace-music-v1-flash/song-generate','flux-3/klein-edit-image','flux-3/klein-text-to-image','flux1-kontext','google/gemini-2-5-pro-tts','google/gemini-3-1-flash-tts','google/gemini-3-8-flash-lite-tts','gpt-image-2-5-flare-image-to-image','gpt-image-2-5-flare-text-to-image','gpt-image-2-5-sunburst-image-to-image','gpt-image-2-5-sunburst-text-to-image','happyhorse-1-1/image-to-video','happyhorse-1-1/text-to-video','ideogram/character','ideogram/v4-6-dev-edit','ideogram/v4-6-dev-text-to-image','infinitalk/from-audio','kling-4.5-preview/reference-to-video','muse/image-2-0','nvidia/nemotron-3-5-transcribe','qwen2-1/text-to-image','vidu-q4/image-to-video','vidu-q4/reference-to-video','wan/2-6-flash-image-to-video','wan/2-7-r2v'];
assert.deepEqual([...new Set(dec28Models.map(m=>m.id))].sort(),exactIds.sort());
assert.equal(dec28Models.length,28); // dual workflow variants for Kontext/Muse
const get=(id:string,category?:string)=>{const m=MODEL_REGISTRY.find(m=>m.id===id&&(!category||m.category===category));assert.ok(m,id);return m;};
const wire=(id:string,settings:Record<string,any>,category?:string)=>prepareKieInput(get(id,category),settings);
const cost=(id:string,settings:Record<string,any>,category?:string)=>estimateCost(get(id,category),'kie',settings).credits??null;
for(const m of dec28Models){
 const registered=resolveModel(m);assert.equal(registered.mappings[0].modelId,m.id);assert.equal(registered.mappings[0].source,'https://docs.kie.ai/'+dec28Sources[m.id]);
 assert.ok(dec28PriceSources[m.id].startsWith('https://kie.ai/'));assert.equal(registered.mappings[0].verifiedAt,['muse/image-2-0','kling-4.5-preview/reference-to-video'].includes(m.id)?'2027-01-02':'2026-12-28');
 assert.ok(supportsWorkflow(m,primaryWorkflow(m)));assert.equal(modelKey(m),m.category+':'+m.id);
}
assert.equal(new Set(dec28Models.map(m=>resolveModel(m).logicalId)).size,28);
assert.equal(sectionForModel(get('ace-music-v1-flash/score-transcribe')),'music');
assert.equal(primaryWorkflow(get('nvidia/nemotron-3-5-transcribe')),'speech-to-text');
assert.equal(primaryWorkflow(get('ace-music-v1-flash/song-generate')),'text-to-music');
assert.equal(primaryWorkflow(get('wan/2-7-r2v')),'reference');
assert.equal(primaryWorkflow(get('infinitalk/from-audio')),'lip-sync');
const store=new Map<string,string>(),storage={getItem:(k:string)=>store.get(k)??null,setItem:(k:string,v:string)=>void store.set(k,v)};
const old=get('happyhorse-1-1/reference-to-video');rememberSelection(storage,'p','video',{modelKey:modelKey(old),workflow:'reference'});
assert.equal(savedSelection(storage,'p','video')?.modelKey,modelKey(old));
assert.equal(cost('ace-music-v1-flash/score-transcribe',{}),2.5);
assert.equal(cost('ace-music-v1-flash/song-generate',{}),5);
assert.deepEqual(wire('ace-music-v1-flash/score-transcribe',{audio_url:A,__sourceAudioDuration:12}),{audio_url:A});
assert.throws(()=>wire('ace-music-v1-flash/score-transcribe',{audio_url:A,__sourceAudioDuration:4}));
const song=wire('ace-music-v1-flash/song-generate',{prompt:'Original instrumental sketch',instrumental:true,extra_format:'wav+flac',duration_sec:30,abc:'X:1\nT:Fixture\n'});
assert.equal(song.caption,'Original instrumental sketch');assert.deepEqual(song.formats,['mp3','wav','flac']);assert.equal(song.prompt,undefined);
assert.throws(()=>wire('ace-music-v1-flash/song-generate',{prompt:'x'.repeat(4075),lyrics:'y'}));
assert.equal(cost('flux-3/klein-text-to-image',{resolution:'2K',num_images:4}),10);
assert.equal(cost('flux-3/klein-edit-image',{resolution:'4K',num_images:2}),13);
assert.equal(cost('flux-3/klein-text-to-image',{width:1024,height:768}),null);
assert.equal(wire('flux-3/klein-text-to-image',{prompt:'Still',width:1024,height:768}).resolution,undefined);
assert.throws(()=>wire('flux-3/klein-edit-image',{prompt:'Still',image_urls:Array(11).fill(I)}));
assert.throws(()=>wire('flux-3/klein-text-to-image',{prompt:'Still',width:512}));
assert.equal(cost('flux1-kontext',{model:'flux-kontext-max'}),10);
assert.equal(wire('flux1-kontext',{prompt:'Still',__sourceImage:I},'image-to-image').input_image,I);
assert.equal(wire('flux1-kontext',{prompt:'Still'},'text-to-image').model,'flux-kontext-pro');
for(const m of dec28Models.filter(m=>isDec28Tts(m.id))){
 assert.equal(cost(m.id,{}),null);
 const speech=wire(m.id,{prompt:'Test sentence',voice_name:'Zephyr',voice_name_2:'Kore',text_2:'Second line',style:'Gentle'});
 assert.equal(speech.speakers.length,2);assert.equal(speech.dialogue_turns[0].text,'Test sentence');
 assert.equal(speech.prompt,undefined);assert.equal(speech.voice_name,undefined);
 if(m.id.endsWith('lite-tts'))assert.equal(speech.dialogue_turns[0].style,'Gentle');else assert.equal(speech.sample_context,'Gentle');
 assert.throws(()=>wire(m.id,{prompt:'Test',voice_name:'nonexistent'}));
 assert.throws(()=>wire(m.id,{prompt:'Test',voice_name_2:'Kore'}));
}
for(const m of dec28Models.filter(m=>m.id.startsWith('gpt-image-2-5'))){
 assert.equal(cost(m.id,{resolution:'4K'}),16);
 assert.throws(()=>wire(m.id,{prompt:'Still',aspect_ratio:'9:8',resolution:'2K',...(m.requiresImageInput?{input_urls:[I]}:{})}));
 assert.throws(()=>wire(m.id,{prompt:'Still',background:'transparent',resolution:'4K',...(m.requiresImageInput?{input_urls:[I]}:{})}));
}
assert.equal(cost('happyhorse-1-1/image-to-video',{duration:10,resolution:'720p'}),225);
assert.equal(wire('happyhorse-1-1/image-to-video',{image_urls:[I]}).aspect_ratio,undefined);
assert.equal(cost('ideogram/character',{rendering_speed:'QUALITY',num_images:'4'}),96);
assert.equal(cost('ideogram/v4-6-dev-text-to-image',{width:4096,height:2048}),10);
assert.equal(cost('ideogram/v4-6-dev-edit',{}),null);
assert.equal(cost('ideogram/v4-6-dev-edit',{__sourceWidth:1024,__sourceHeight:1024}),5);
assert.deepEqual(wire('ideogram/v4-6-dev-text-to-image',{prompt:'Poster',width:4096,height:2048}).image_size,{width:4096,height:2048});
assert.throws(()=>wire('ideogram/v4-6-dev-text-to-image',{prompt:'Poster',width:1025,height:1024}));
assert.equal(cost('infinitalk/from-audio',{__sourceAudioDuration:10,resolution:'720p'}),120);
assert.throws(()=>wire('infinitalk/from-audio',{prompt:'Talk',image_url:I,audio_url:A,__sourceAudioDuration:16}));
const kling='kling-4.5-preview/reference-to-video';
assert.equal(cost(kling,{duration:5,resolution:'480p'}),59);
assert.equal(cost(kling,{draft:true,resolution:'480p'}),118);
assert.equal(cost(kling,{draft:true}),118);
assert.equal(wire(kling,{prompt:'@image_1',image_urls:[I],draft:true}).resolution,'480p');
assert.equal(cost(kling,{}),null);
assert.throws(()=>wire(kling,{prompt:'@image_1',image_urls:[I],draft:true,resolution:'1080p'}));
assert.throws(()=>wire(kling,{prompt:'No tag',image_urls:[I],draft:true,resolution:'480p'}));
assert.equal(wire(kling,{prompt:'@image_1',image_urls:[I],draft:true,resolution:'480p'}).duration,undefined);
assert.equal(cost('muse/image-2-0',{resolution:'2K'}),1);
assert.equal(cost('muse/image-2-0',{resolution:'1K'}),1);
assert.deepEqual(wire('muse/image-2-0',{prompt:'Edit @Image1',images:[I],aspect_ratio:'auto'},'image-to-image'),
 {prompt:'Edit @Image1',images:[I],aspect_ratio:'auto',output_format:'webp'});
assert.throws(()=>wire('muse/image-2-0',{prompt:'Still',images:[I]},'text-to-image'));
assert.equal(wire('muse/image-2-0',{prompt:'Still',image_size:'1280x720'},'text-to-image').resolution,undefined);
assert.throws(()=>wire('muse/image-2-0',{prompt:'@Image2',images:[I]},'image-to-image'));
assert.equal(cost('nvidia/nemotron-3-5-transcribe',{__sourceAudioDuration:60}),.3);
assert.equal(cost('nvidia/nemotron-3-5-transcribe',{}),null);
assert.throws(()=>wire('nvidia/nemotron-3-5-transcribe',{audio_url:A,timestamps:true,target_language:'th'}));
assert.equal(cost('qwen2-1/text-to-image',{resolution:'2K'}),8);
assert.throws(()=>wire('qwen2-1/text-to-image',{prompt:'Still',background:'transparent',output_format:'jpeg'}));
assert.equal(cost('vidu-q4/image-to-video',{resolution:'4k',duration:5}),312);
assert.equal(cost('vidu-q4/reference-to-video',{resolution:'540p',duration:5}),36);
assert.throws(()=>wire('vidu-q4/reference-to-video',{prompt:'Motion',reference_image_urls:[I],duration:17}));
assert.equal(cost('wan/2-6-flash-image-to-video',{duration:'15',resolution:'1080p',audio:true}),180);
assert.equal(cost('wan/2-6-flash-image-to-video',{duration:'15',resolution:'720p',audio:false}),60);
assert.equal(wire('wan/2-6-flash-image-to-video',{prompt:'Motion',image_urls:[I],duration:'10'}).duration,'10');
assert.equal(cost('wan/2-7-r2v',{duration:10,resolution:'720p'}),160);
assert.equal(wire('wan/2-7-r2v',{prompt:'Motion',reference_video:[V],first_frame:I}).aspect_ratio,undefined);
assert.throws(()=>wire('wan/2-7-r2v',{prompt:'Motion',reference_image:Array(3).fill(I),reference_video:Array(3).fill(V)}));
assert.throws(()=>wire('wan/2-7-r2v',{prompt:'Motion',first_frame:I}));
assert.ok(dec28DraftError(get('ace-music-v1-flash/score-transcribe'),{}));
assert.equal(dec28DraftError(get('ace-music-v1-flash/score-transcribe'),{audio_url:'blob:test'}),'');
assert.throws(()=>wire('ace-music-v1-flash/score-transcribe',{audio_url:'blob:test'}));
assert.equal(dec28UploadRule('ace-music-v1-flash/score-transcribe','audio_url','audio')?.maxMB,64);
assert.equal(dec28UploadRule('nvidia/nemotron-3-5-transcribe','audio_url','video')?.maxMB,200);
assert.equal(dec28UploadRule(kling,'image_urls','image')?.mimes.webp,undefined);
assert.equal(dec28UploadRule(kling,'audio_url','audio'),undefined);
const originalFetch=globalThis.fetch;let response:any,captured:any,calls=0;
globalThis.fetch=async (url,init)=>{
 assert.match(String(url),/^https:\/\/api\.kie\.ai\/api\/v1\/jobs\/(createTask|recordInfo)/);
 calls++;captured=init?.body?JSON.parse(String(init.body)):undefined;return new Response(JSON.stringify(response));
};
try{
 const adapter=kieAdapter(()=> 'mock-only-key');
 for(const m of dec28Models){
  const settings:Record<string,any>={...defaultsFor(m),prompt:m.id===kling?'@image_1 walks':'Original test fixture'};
  for(const p of m.params||[])if(p.type==='file'&&(p.key===m.imageInputKey||p.key==='audio_url'))settings[p.key]=p.multiple?[p.accept?.includes('image')?I:A]:p.accept?.includes('image')?I:A;
  if(m.id==='wan/2-7-r2v')settings.reference_image=[I];
  const input=prepareDec28(m,settings)!;
  response={code:200,data:{taskId:'mock-task'}};
  const submission=await adapter.submit(resolveModel(m).mappings[0],input);
  assert.equal(submission.taskId,'mock-task');assert.equal(captured.model,m.id);assert.deepEqual(captured.input,input);
  const transcription=isDec28Transcription(m.id);
  const output=m.category.includes('video')?V:m.category==='text-to-audio'?A:I;
  const result=transcription?{resultObject:m.id.startsWith('ace-')?{abc:'X:1\nT:Test',full_mid_url:'https://example.com/full.mid',melody_mid_url:'https://example.com/melody.mid'}:{text:'Mock transcript',duration:60,url:'https://example.com/transcript.json'}}:{resultUrls:[output]};
  response={code:200,data:{taskId:'mock-task',state:'success',resultJson:JSON.stringify(result),creditsConsumed:3}};
  const polled=await adapter.poll(submission,resolveModel(m).mappings[0]);
  assert.equal(polled.status,'completed');assert.deepEqual(polled.outputs,transcription?[]:[output]);assert.deepEqual(JSON.parse(polled.text!),result);assert.equal(polled.finalCost?.credits,3);
 }
 assert.equal(calls,56);
}finally{globalThis.fetch=originalFetch;}
console.log('Dec 28: 26 exact endpoints, 28 workflow variants, mocked submits/polls, validation, output and pricing passed.');
