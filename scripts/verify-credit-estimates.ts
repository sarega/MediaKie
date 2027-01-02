import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import { estimateModelCredits, SUPPORTED_MODELS } from '../src/types';

const model = (id: string, category: 'text-to-video' | 'image-to-video' | 'video-to-video' | 'text-to-image' | 'image-to-image') => {
  const found = SUPPORTED_MODELS.find((item) => item.id === id && item.category === category);
  assert.ok(found, `Missing ${id} (${category})`);
  return found;
};

assert.equal(estimateModelCredits(model('google/gemini-omni-flash-1-1', 'text-to-video'), { resolution: '1080p', duration: '10' }), 100);
assert.equal(estimateModelCredits(model('google/gemini-omni-flash-1-1', 'video-to-video'), { resolution: '4k', duration: '4' }, 'video'), null);
assert.equal(estimateModelCredits(model('google/gemini-omni-flash-1-1', 'video-to-video'), {resolution:'4k',duration:'4'},'video',6),132);
assert.equal(estimateModelCredits(model('wan/3-0-video', 'video-to-video'), { resolution: '720p', duration: 5 }, 'video', 10), 240);
assert.equal(estimateModelCredits(model('kling-3.0-omni/text-to-video', 'text-to-video'), { resolution: '1080p', audio: true, duration: 5 }), 126);
assert.equal(estimateModelCredits(model('minimax-h3/text-to-video', 'text-to-video'), { resolution: '768P', duration: 15 }), 120);
assert.equal(estimateModelCredits(model('minimax-h3/text-to-video', 'text-to-video'), { resolution: '2K', duration: 15 }), 195);
assert.equal(estimateModelCredits(model('minimax-h3/reference-to-video', 'image-to-video'), { resolution: '768P', duration: 15, reference_video_urls: ['https://example.com/source.mp4'] }, 'video', 10), 200);
assert.equal(estimateModelCredits(model('grok-imagine-image-2-0', 'text-to-image'), {}), 4);
assert.equal(estimateModelCredits(model('nano-banana-2-lite', 'text-to-image'), {}), 4);
assert.equal(estimateModelCredits(model('qwen3/pro-image-to-image', 'image-to-image'), { resolution: '2K', image_urls: ['a', 'b'] }), 13);
assert.equal(estimateModelCredits(model('hailuo/02-image-to-video-standard', 'image-to-video'), { resolution: '512P', duration: '10' }), 20);
assert.equal(estimateModelCredits(model('hailuo/2-3-pro-image-to-video', 'image-to-video'), { resolution: '1080P', duration: '6' }), 80);
assert.equal(estimateModelCredits(model('kling/2-1-master-text-to-video', 'text-to-video'), { duration: '5' }), 160);
assert.equal(estimateModelCredits(model('kling/2-5-turbo-image-to-video-pro', 'image-to-video'), { duration: '10' }), 84);
assert.equal(estimateModelCredits(model('wan/2-6-text-to-video', 'text-to-video'), { resolution: '1080p', duration: '5' }), 105);
assert.equal(estimateModelCredits(model('wan/2-7-image', 'text-to-image'), { n: 1 }), 4.8);
assert.equal(estimateModelCredits(model('wan/2-7-image-pro', 'text-to-image'), { n: 2 }), 24);
assert.equal(estimateModelCredits(model('qwen3/text-to-image', 'text-to-image'), { resolution: '2K' }), 4.8);
assert.equal(estimateModelCredits(model('gpt-image/1.5-text-to-image', 'text-to-image'), { quality: 'high' }), 22);
assert.equal(estimateModelCredits(model('bytedance/seedream', 'text-to-image'), {}), 3.5);

const omniRates:Record<string,number> = {'720p':9,'1080p':10,'4k':22};
const snapshot = JSON.parse(readFileSync(new URL('./fixtures/kie-pricing-2026-10-24.json',import.meta.url),'utf8'));
for (const item of snapshot.cases) {
  const found = SUPPORTED_MODELS.find(m=>m.id===item.model && m.category===item.category);
  assert.ok(found, `Missing pricing fixture model ${item.model}:${item.category}`);
  const defaults = Object.fromEntries((found.params||[]).map(p=>[p.key,p.defaultValue]));
  // Keep the October snapshot for historical comparison while checking current Omni rates for every duration/tier.
  // HappyHorse Edit now explicitly bills both sides of the 10s fixture.
  const expected = item.model === 'happyhorse/video-edit' ? 560 : item.model === 'gemini-omni-video' ? omniRates[item.params.resolution] * Number(item.params.duration) : item.credits;
  assert.equal(estimateModelCredits(found,{...defaults,...item.params},item.sourceType,item.sourceDuration),expected,item.sourceDescription);
}
const seedance=model('bytedance/seedance-2-5','text-to-video');
assert.equal(estimateModelCredits(seedance,{duration:-1,resolution:'720p'}),null,'Auto duration must not produce a made-up quote');
assert.equal(estimateModelCredits(seedance,{duration:5,resolution:'720p',reference_video_urls:['https://example.com/input.mp4']}),null,'Source duration is required for input+output billing');
assert.equal(estimateModelCredits(model('grok-imagine-video-1-5-preview','image-to-video'),{duration:5,resolution:'1080p'}),null,'Unpublished Preview price must remain unknown');
const eleven=SUPPORTED_MODELS.find(m=>m.id==='elevenlabs/text-to-speech-turbo-2-5')!;
assert.equal(estimateModelCredits(eleven,{prompt:'ก'.repeat(1000)}),6);
assert.equal(estimateModelCredits(eleven,{prompt:'Hello'}),0.03);
console.log(`Credit estimates passed, including ${snapshot.cases.length} public-price fixtures (${snapshot.verifiedAt}).`);

 // November pricing regression: arithmetic and missing metadata (not live API verification).
assert.equal(estimateModelCredits(model('magi-2/text-to-video','text-to-video'),{duration:10}),176);
assert.equal(estimateModelCredits(model('ltx/2-5-fast-text-to-video','text-to-video'),{duration:10,resolution:'720p'}),108);
assert.equal(estimateModelCredits(model('ltx/2-5-pro-text-to-video','text-to-video'),{duration:10,resolution:'1080p'}),204);
assert.equal(estimateModelCredits(model('kling-4.0/keyframe-to-video','text-to-video'),{duration:10,resolution:'4k',hdr:true}),1130);
assert.equal(estimateModelCredits(model('kling-4.0/reference-to-video','image-to-video'),{duration:10,resolution:'4k'},'video',5),1180);
assert.equal(estimateModelCredits(model('kling-4.0/keyframe-to-video','text-to-video'),{duration:10,resolution:'720p',hdr:true}),null);
assert.equal(estimateModelCredits(model('seedream/5-5-image-to-image','image-to-image'),{size:'2K',image_urls:['a','b']},'image'),10.62);
assert.equal(estimateModelCredits(model('kling-4-0/long-image','image-to-image'),{length:'medium',resolution:'2k'},'image'),99.5);
assert.equal(estimateModelCredits(model('kie/image-upscale','image-to-image'),{upscale_factor:2,__sourceWidth:1024,__sourceHeight:1024}),1.5);
assert.equal(estimateModelCredits(model('kie/image-upscale','image-to-image'),{upscale_factor:4,__sourceWidth:1024,__sourceHeight:1024}),4);
assert.equal(estimateModelCredits(model('kie/image-upscale','image-to-image'),{upscale_factor:8,__sourceWidth:1024,__sourceHeight:1024}),12);
assert.equal(estimateModelCredits(model('kie/image-upscale','image-to-image'),{upscale_factor:8,__sourceWidth:2048,__sourceHeight:2048}),null);
assert.equal(estimateModelCredits(model('kie/image-upscale','image-to-image'),{upscale_factor:2}),null);
assert.equal(estimateModelCredits(model('video/upscale','video-to-video'),{resolution:'4K'},'video',10),60);
assert.equal(estimateModelCredits(model('video/upscale','video-to-video'),{resolution:'4K'},'video'),null);
assert.equal(estimateModelCredits(model('gpt-image-2-6/economy-text-to-image','text-to-image'),{}),5);
assert.equal(estimateModelCredits(model('gpt-image-2-6/flare-text-to-image','text-to-image'),{}),null);
console.log('November pricing regression: 17 cases passed.');
const cost = (id:string,params:Record<string,any>,duration?:number, category?:string) => {
  const found = SUPPORTED_MODELS.find(item => item.id === id && (!category || item.category === category));
  assert.ok(found,id);
  return estimateModelCredits(found,{...Object.fromEntries(found.params?.map(parameter => [parameter.key,parameter.defaultValue]) || []),...params},undefined,duration);
};
assert.equal(cost('nano-banana-3',{resolution:'8K'}),18);
assert.equal(cost('nano-banana-3-layer-decomposition',{resolution:'2K'}),null);
assert.equal(cost('nano-banana-2-1',{resolution:'4K'}),9);
assert.equal(cost('minimax-h3/image-edit',{__sourceImage:'a',image_urls:['b','c'],width:1920,height:1080}),3.3);
assert.equal(cost('minimax-h3/image-edit',{image_urls:['a'],resolution:'4K'}),6);
assert.equal(cost('minimax-h3/image-edit',{width:1920}),null);
assert.equal(cost('qwen3/pro-text-to-image',{resolution:'2K'}),12);
assert.equal(cost('pixverse-v6-max/text-to-video',{quality:'1080p',duration:15,generate_audio_switch:true}),336);
assert.equal(cost('happywan/video',{resolution:'720P',duration:4,reference_video_urls:['v']},3),140);
assert.equal(cost('happywan/video-prime',{resolution:'720P',duration:4,reference_video_urls:['v'],__sourceVideoMetadata:[{duration:3,resolution:'1080P'}]},3),162.4); // Kie specifies input rate by OUTPUT resolution, not source resolution.
assert.equal(cost('happywan/video-prime',{resolution:'720P',duration:4,reference_video_urls:['v']},3),null);
assert.equal(cost('happywan/video',{duration:-1}),null);
assert.equal(cost('longcat/avatar-1-6',{resolution:'480p',__sourceAudioDuration:3.144}),18.84);
assert.equal(cost('longcat/avatar-1-6',{}),null);
assert.equal(cost('omnihuman-2-0',{__sourceAudioDuration:7}),98);
assert.equal(cost('google/gemini-omni-flash-1-2-extend',{duration:5,__inheritedResolution:'720p'}),45);
assert.equal(cost('google/gemini-omni-flash-1-2-extend',{duration:5}),null);
assert.equal(cost('bytedance/seedance-2-5-draft',{}),null);
console.log('December pricing, reference counts, audio metadata and missing estimates passed.');
assert.equal(cost('bytedance/seedance-2-5-draft',{resolution:'1080p',__draftPricing:{hasVideo:false,outputDuration:5}}),790);
assert.equal(cost('bytedance/seedance-2-5-draft',{resolution:'4k',__draftPricing:{hasVideo:true,outputDuration:5,inputDuration:3}}),1240);
assert.equal(cost('bytedance/seedance-2-5-draft',{resolution:'4k',__draftPricing:{hasVideo:true,outputDuration:5}}),null);

assert.equal(cost('nano-banana-3-upscale',{resolution:'8K'}),18);

assert.equal(cost('pixverse-v7/text-to-video',{quality:'480p',duration:10,generate_audio_switch:true}),72);
assert.equal(cost('pixverse-v7/text-to-video',{quality:'480p',duration:10,generate_audio_switch:false}),72);
assert.equal(cost('pixverse-v7/image-to-video',{quality:'2k',duration:60}),3204);
assert.equal(cost('pixverse-v7/reference-to-video',{quality:'720p',duration:10,reference_video_urls:['v','v2']},7.3),255.6);
assert.equal(cost('pixverse-v7/reference-to-video',{quality:'720p',duration:10,reference_video_urls:['v']}),null);
