import assert from 'node:assert/strict';
import {MODEL_REGISTRY, defaultsFor} from '../src/models/registry';
import {validateReferenceClips} from '../src/models/mediaMetadata';
import {dec28UploadRule} from '../src/models/dec28';
import {estimateModelCredits} from '../src/types';
import {prepareKieInput} from '../providers/kie-input';
import {kieAdapter} from '../providers/kie';
import {seed3dImageId,seed3dMeshId,speechId,speechVersions} from '../src/models/dec17';
const image='https://example.com/front.png', video='https://example.com/ref.mp4', audio='https://example.com/audio.mp3', zip='https://example.com/model.zip';
const model=(id:string)=>{const m=MODEL_REGISTRY.find(m=>m.id===id);assert.ok(m,id);assert.equal(m.mappings[0].modelId,id);return m;};
const prepare=(id:string,p:Record<string,unknown>)=>{const m=model(id);return prepareKieInput(m,{...defaultsFor(m),...p});};
const cost=(id:string,p:Record<string,unknown>,seconds?:number)=>estimateModelCredits(model(id),p,seconds?'video':undefined,seconds);
for(const version of speechVersions){
 assert.equal(cost(speechId,{model:version}),12);
 assert.deepEqual(prepare(speechId,{prompt:'Read aloud',model:version}),{customMode:false,model:version,prompt:'Read aloud'});
}
assert.deepEqual(prepare(speechId,{customMode:true,prompt:'A script',tone:'warm',variety:4,vocalGender:'f',backgroundMusic:true}),{customMode:true,model:'V6_MINI',script:'A script',tone:'warm',variety:4,vocalGender:'f',backgroundMusic:true});
assert.throws(()=>prepare(speechId,{prompt:'x'.repeat(3001)}));assert.throws(()=>prepare(speechId,{customMode:true,prompt:'x',variety:5}));
assert.throws(()=>prepare(speechId,{prompt:'x',tone:'not simple'}));
const levels=['low','medium','high','xhigh','ultra'];
const untextured=[30.24,38.88,73.44,90.72,393.12], textured=[82.08,90.72,125.28,142.56,444.96];
for(let i=0;i<levels.length;i++){
 const geometry_quality=levels[i];assert.equal(cost(seed3dImageId,{geometry_quality,texture:false}),untextured[i]);
 assert.equal(cost(seed3dImageId,{geometry_quality,texture:true,texture_resolution:'4k'}),textured[i]);
 assert.equal(cost(seed3dImageId,{geometry_quality,texture:true,texture_resolution:'8k'}),Number((textured[i]+25.92).toFixed(2)));
}
assert.deepEqual(prepare(seed3dImageId,{front_image_url:image,back_image_url:image,texture:false,file_format:'stl'}),{front_image_url:image,back_image_url:image,geometry_quality:'medium',texture:false,file_format:'stl'});
assert.throws(()=>prepare(seed3dImageId,{}));assert.throws(()=>prepare(seed3dImageId,{front_image_url:image,file_format:'stl'}));
assert.throws(()=>prepare(seed3dImageId,{front_image_url:image,geometry_quality:'low',face_count:500001}));
assert.equal(cost(seed3dMeshId,{texture_resolution:'4k'}),51.84);assert.equal(cost(seed3dMeshId,{texture_resolution:'8k'}),77.76);
assert.throws(()=>prepare(seed3dMeshId,{front_image_url:image,mesh_url:zip}));
assert.equal(prepare(seed3dMeshId,{front_image_url:image,mesh_url:'https://example.com/model.glb',preserve_uv:true}).preserve_uv,true);
const kt='kling-4.5-preview/text-to-video',ki='kling-4.5-preview/image-to-video';
for(const id of [kt,ki]){
 assert.equal(cost(id,{duration:3,resolution:'480p'}),35.4);assert.equal(cost(id,{duration:45,resolution:'1080p'}),1989);
 assert.equal(cost(id,{duration:'',resolution:'1080p'}),null);
 assert.throws(()=>prepare(id,{prompt:'move',...id===ki?{first_frame_url:image}:{},duration:46}));
}
assert.deepEqual(prepare(ki,{first_frame_url:image,last_frame_url:image,duration:''}),{resolution:'1080p',first_frame_url:image,last_frame_url:image});
assert.equal(prepare(kt,{prompt:'move',duration:'',aspect_ratio:'auto'}).duration,undefined);
assert.throws(()=>prepare(ki,{prompt:'move'}));assert.throws(()=>prepare(kt,{prompt:'move',resolution:'720p'}));
const hw='happywan/video-prime';
for(const [resolution,rate] of [['480P',13.6],['720P',28],['1080P',56],['4K',102]] as const)assert.equal(cost(hw,{duration:5,resolution}),rate*5);
assert.equal(cost(hw,{duration:5,resolution:'4K',dynamic_range:'hdr'}),590);
assert.equal(cost(hw,{duration:5,resolution:'4K',dynamic_range:'hdr',reference_video_urls:[video],__sourceVideoMetadata:[{duration:3,resolution:'4K'}]}),776);
assert.equal(cost(hw,{duration:5,resolution:'1080P',dynamic_range:'hdr'}),null);
assert.equal(cost(hw,{duration:4,resolution:'720P',reference_video_urls:[video],__sourceVideoMetadata:[{duration:3,resolution:'1080P'}]}),162.4);
assert.equal(cost(hw,{duration:4,resolution:'720P',reference_video_urls:[video],__sourceVideoMetadata:[{duration:3}]}),162.4);
const pix=['pixverse-v7/text-to-video','pixverse-v7/image-to-video','pixverse-v7/reference-to-video'];
for(const id of pix){for(const [quality,rate] of [['480p',7.2],['720p',14.2],['1080p',28.4],['2k',53.4]] as const){
 assert.equal(cost(id,{duration:10,quality,generate_audio_switch:true}),rate*10);
}}
assert.equal(cost(pix[2],{duration:10,quality:'720p',reference_video_urls:[video,video]},7.3),255.6);
const ref=prepare(pix[2],{prompt:'@Image1 with @Video1 and @Audio1 ',reference_image_urls:[image],reference_video_urls:[video],reference_audio_urls:[audio],__sourceVideoMetadata:[{duration:4}]});
assert.deepEqual(ref.image_references,[{image_url:image,ref_name:'Image1'}]);assert.deepEqual(ref.video_references,[{video_url:video,ref_name:'Video1'}]);assert.deepEqual(ref.audio_references,[{audio_url:audio,ref_name:'Audio1'}]);
const mt='magi-2/text-to-video',mi='magi-2/image-to-video',mr='magi-2/reference-to-video';
const kr='kling-4.5-preview/reference-to-video',kd='kling-4.5-preview/draft-to-video';
for(const id of [mt,mi,mr,kt,ki,kr,kd,'muse/image-2-0']){
 const mapping=model(id).mappings[0];
 assert.equal(mapping.verifiedAt,'2027-01-02');
 assert.equal(mapping.source,'https://docs.kie.ai/market/'+id.replace('kling-4.5-preview/','kling/v4-5-preview-'));
}
assert.deepEqual(Object.keys(dec28UploadRule(mr,'reference_audio_urls','audio')!.mimes),['mp3','wav']);
assert.equal(dec28UploadRule(mi,'first_frame_url','video'),undefined);
const clips=(...durations:number[])=>validateReferenceClips({
 reference_video_urls:durations.map(()=>video),__sourceVideoMetadata:durations.map(duration=>({duration}))
},true);
await clips(2,28);
await assert.rejects(clips(1.99));
await assert.rejects(clips(20,11));
for(const id of [kt,ki]){
 const args={prompt:'Move',...(id===ki?{first_frame_url:image}:{}),draft:true};
 assert.throws(()=>prepare(id,args),/480p/);
 assert.equal(prepare(id,{...args,resolution:'480p'}).draft,true);
 assert.throws(()=>prepare(id,{...args,resolution:'480p',prompt:'ก'.repeat(20001)}));
}
for(const id of [mt,mi,mr]){
 assert.equal(cost(id,{duration:30,generate_audio:false}),528);
 assert.equal(cost(id,{duration:3}),null);
 assert.equal(cost(id,{}),88);
}
assert.deepEqual(prepare(mr,{prompt:'Move',reference_audio_urls:[audio],seed:'0'}),
 {prompt:'Move',reference_audio_urls:[audio],seed:0,duration:5,resolution:'1080p',generate_audio:true,aspect_ratio:'16:9'});
for(const bad of [{seed:-1},{seed:2147483648},{aspect_ratio:'auto'},{resolution:'720p'},{generate_audio:'false'},{duration:4.5},{prompt:' '},{prompt:'x'.repeat(15001)}])
 assert.throws(()=>prepare(mt,{prompt:'Move',...bad}));
for(const bad of [{},{reference_video_urls:Array(6).fill(video)},{reference_image_urls:Array(11).fill(image)},{reference_audio_urls:['blob:test']}])
 assert.throws(()=>prepare(mr,{prompt:'Move',...bad}));
assert.throws(()=>prepare(mi,{prompt:'Move',last_frame_url:image}));
assert.throws(()=>prepare(kd,{draft_task_id:' '.repeat(4)}));
assert.throws(()=>prepare(kd,{draft_task_id:'a'.repeat(101)}));
const fixtures:Record<string,Record<string,unknown>>={
 [speechId]:{prompt:'Narrate a scene'},[seed3dImageId]:{front_image_url:image},[seed3dMeshId]:{front_image_url:image,mesh_url:'https://example.com/model.glb'},
 [mt]:{prompt:'Move'},[mi]:{prompt:'Move',__sourceImage:image,last_frame_url:image},
 [mr]:{prompt:'Move',reference_audio_urls:[audio],reference_video_urls:[video],reference_image_urls:[image]},
 [kr]:{prompt:'@image_1 moves',image_urls:[image],draft:true,resolution:'480p'},[kd]:{draft_task_id:'mock-draft'},
 [kt]:{prompt:'Move',draft:true,resolution:'480p'},[ki]:{first_frame_url:image},[hw]:{prompt:'Move'},
 [pix[0]]:{prompt:'Move'},[pix[1]]:{image_urls:[image]},[pix[2]]:{prompt:'@Image1 moves',reference_image_urls:[image]}
};
const saved=globalThis.fetch;let reply:any={code:200,data:{taskId:'mock-task'}};
let body:any;
globalThis.fetch=async (url,options)=>{
 assert.ok(String(url).startsWith('https://api.kie.ai/api/v1/jobs/'));body=options?.body?JSON.parse(String(options.body)):null;
 return new Response(JSON.stringify(reply));
};
try{
 const adapter=kieAdapter(()=> 'mock-only');
 for(const [id,settings] of Object.entries(fixtures)){const m=model(id);const wire=prepare(id,settings);await adapter.submit(m.mappings[0],wire);assert.equal(body.model,id);assert.deepEqual(body.input,wire);}
 const poll=async(id:string,data:any)=>{reply={code:200,data:{state:'success',taskId:'mock-task',...data}};return adapter.poll({taskId:'mock-task',status:'running',outputs:[]},model(id).mappings[0]);};
 assert.deepEqual((await poll(speechId,{response:{data:[{audio_url:audio},{stream_audio_url:audio+'?take=2'}]}})).outputs,[audio,audio+'?take=2']);
 for(const id of [seed3dImageId,seed3dMeshId])assert.deepEqual((await poll(id,{resultJson:JSON.stringify({resultUrls:[zip]})})).outputs,[zip]);
 const happy=await poll(hw,{resultJson:JSON.stringify({resultUrls:[video],lastFrameUrl:image})});assert.deepEqual(happy.outputs,[video]);assert.equal(happy.lastFrameUrl,image);
 for(const id of [kt,ki,kr,kd,mt,mi,mr,...pix])assert.deepEqual((await poll(id,{resultJson:JSON.stringify({resultUrls:[video]})})).outputs,[video]);
}finally{globalThis.fetch=saved;}
console.log('December 17 and January 2 endpoints passed mocked submit/poll, validation and verified pricing.');
