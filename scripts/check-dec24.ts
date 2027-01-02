import assert from 'node:assert/strict';
import { MODEL_REGISTRY, defaultsFor } from '../src/models/registry';
import { dec24Models } from '../src/models/dec24';
import { estimateModelCredits } from '../src/types';
import { prepareKieInput } from '../providers/kie-input';
import { kieAdapter } from '../providers/kie';
import {museVideoId,museWorkflows,museDraftError} from '../src/models/museVideo';
import {supportsWorkflow,firstImageParameter} from '../src/models/workflows';
import {remixDraft,remixWorkflow} from '../src/models/creationDraft';
import {imageDestination} from '../src/models/imageInputs';
import {dec28UploadRule} from '../src/models/dec28';
import {enabledModels} from '../src/models/modelManager';

const image = 'https://example.com/sample.png';
const video = 'https://example.com/sample.mp4';
const audio = 'https://example.com/sample.mp3';

const expectedIds = [
  'bytedance/seed-audio-1-5-audio-separation',
  'bytedance/seed-audio-1-5-text-to-audio',
  'bytedance/seed-audio-1-5-video-dubbing',
  'bytedance/seed-audio-1-5-video-to-audio',
  'bytedance/seedance-2-6',
  'bytedance/seedance-2-6-flash',
  'bytedance/seedance-2-fast',
  'bytedance/v1-pro-fast-image-to-video',
  'elevenlabs/text-to-dialogue-v3',
  'elevenlabs/text-to-speech-multilingual-v2',
  'elevenlabs/text-to-speech-v4',
  'elevenlabs/text-to-speech-v4-turbo',
  'kling-4.5-preview/draft-to-video',
  'kling/ai-avatar-pro',
  'kling/ai-avatar-standard',
  'muse/video-2-0',
  'nano-banana-3-segment',
  'omnihuman-1-5/human-identification',
  'omnihuman-1-5/subject-detection',
  'seedream/5-flash-image-to-image',
  'seedream/5-flash-layer-decomposition',
  'seedream/5-flash-text-to-image',
  'seedream/5-pro-layer-decomposition',
];

assert.equal(dec24Models.length, 23, 'Expected exactly 23 dec24 models');
for (const id of expectedIds) {
  assert.ok(dec24Models.some((m) => m.id === id), `Missing dec24 model: ${id}`);
}

const getModel = (id: string) => {
  const m = MODEL_REGISTRY.find((item) => item.id === id);
  assert.ok(m, `Model missing from MODEL_REGISTRY: ${id}`);
  assert.equal(m.mappings[0].modelId, id, `Wire modelId mismatch for ${id}`);
  return m;
};

const prepare = (id: string, p: Record<string, unknown>) => {
  const m = getModel(id);
  return prepareKieInput(m, { ...defaultsFor(m), ...p });
};

const cost = (id: string, p: Record<string, unknown>, sourceType?: 'image' | 'video', seconds?: number) =>
  estimateModelCredits(getModel(id), { ...defaultsFor(getModel(id)), ...p }, sourceType, seconds);

// --- 1. Seed Audio 1.5 Suite ---
assert.equal(cost('bytedance/seed-audio-1-5-audio-separation', { audio_url: audio, prompt: 'separate vocals' }), null);
assert.equal(cost('bytedance/seed-audio-1-5-text-to-audio', { prompt: 'ocean waves' }), null);
assert.equal(cost('bytedance/seed-audio-1-5-video-dubbing', { video_url: video }, 'video', 10), 18);
assert.equal(cost('bytedance/seed-audio-1-5-video-dubbing', { video_url: video }), null);
assert.equal(cost('bytedance/seed-audio-1-5-video-to-audio', { video_url: video, prompt: 'foley' }, 'video', 10), 27);
assert.throws(() => prepare('bytedance/seed-audio-1-5-audio-separation', { prompt: 'vocals' }));
assert.throws(() => prepare('bytedance/seed-audio-1-5-text-to-audio', { prompt: 'a'.repeat(10001) }));
assert.throws(() => prepare('bytedance/seed-audio-1-5-text-to-audio', { prompt: 'sfx', reference_audio_urls: Array(7).fill(audio) }));
assert.throws(() => prepare('bytedance/seed-audio-1-5-video-dubbing', { target_language: 'Thai' }));
assert.equal(prepare('bytedance/seed-audio-1-5-video-dubbing', { video_url: video, target_language: 'Thai', prompt: 'ignored' }).prompt, undefined);
assert.throws(() => prepare('bytedance/seed-audio-1-5-video-to-audio', { video_url: video }));

// --- 2. Seedance 2.6, 2.6 Flash, 2.0 Fast, 1.0 Pro-Fast ---
// Seedance 2.6: no video (66.5 / 167.5 / 267), with video (40.5 / 100.5 / 165.5) × (in + out)
assert.equal(cost('bytedance/seedance-2-6', { resolution: '720p', duration: 5 }), 332.5);
assert.equal(cost('bytedance/seedance-2-6', { resolution: '1080p', duration: 5 }), 837.5);
assert.equal(cost('bytedance/seedance-2-6', { resolution: '4k', duration: 5 }), 1335);
assert.equal(cost('bytedance/seedance-2-6', { resolution: '720p', duration: 5, reference_video_urls: [video] }, 'video', 4), 364.5);
assert.equal(cost('bytedance/seedance-2-6', { resolution: '1080p', duration: 5, reference_video_urls: [video] }, 'video', 4), 904.5);
assert.equal(cost('bytedance/seedance-2-6', { resolution: '4k', duration: 5, reference_video_urls: [video] }, 'video', 4), 1489.5);
assert.equal(cost('bytedance/seedance-2-6', { resolution: '720p', duration: -1 }), null);

// Seedance 2.6 Flash: no video (27.5 / 56.5), with video (16.5 / 34) × (in + out)
assert.equal(cost('bytedance/seedance-2-6-flash', { resolution: '720p', duration: 5 }), 137.5);
assert.equal(cost('bytedance/seedance-2-6-flash', { resolution: '1080p', duration: 5 }), 282.5);
assert.equal(cost('bytedance/seedance-2-6-flash', { resolution: '720p', duration: 5, reference_video_urls: [video] }, 'video', 3), 132);
assert.equal(cost('bytedance/seedance-2-6-flash', { resolution: '1080p', duration: 5, reference_video_urls: [video] }, 'video', 3), 272);

// Seedance 2.0 Fast: no video (11.7 / 24.8), with video (6.8 / 15) × (in + out)
assert.equal(cost('bytedance/seedance-2-fast', { resolution: '480p', duration: 5 }), 58.5);
assert.equal(cost('bytedance/seedance-2-fast', { resolution: '720p', duration: 5 }), 124);
assert.equal(cost('bytedance/seedance-2-fast', { resolution: '480p', duration: 5, reference_video_urls: [video] }, 'video', 5), 68);
assert.equal(cost('bytedance/seedance-2-fast', { resolution: '720p', duration: 5, reference_video_urls: [video] }, 'video', 5), 150);
assert.throws(() => prepare('bytedance/seedance-2-fast', { prompt: 'run', duration: 16 }));
assert.throws(() => prepare('bytedance/seedance-2-6', { duration: 5 }));

// Seedance 1.0 Pro-Fast I2V
assert.equal(cost('bytedance/v1-pro-fast-image-to-video', { resolution: '720p', duration: '5' }), 16);
assert.equal(cost('bytedance/v1-pro-fast-image-to-video', { resolution: '720p', duration: '10' }), 36);
assert.equal(cost('bytedance/v1-pro-fast-image-to-video', { resolution: '1080p', duration: '5' }), 36);
assert.equal(cost('bytedance/v1-pro-fast-image-to-video', { resolution: '1080p', duration: '10' }), 72);
assert.throws(() => prepare('bytedance/v1-pro-fast-image-to-video', { prompt: 'zoom' }));

// --- 3. ElevenLabs Suite ---
assert.equal(cost('elevenlabs/text-to-dialogue-v3', { prompt: 'x'.repeat(500) }), 7);
assert.equal(
  cost('elevenlabs/text-to-dialogue-v3', {
    dialogue: JSON.stringify([{ text: 'a'.repeat(500), voice: 'v1' }, { text: 'b'.repeat(500), voice: 'v2' }]),
  }),
  14,
);
assert.equal(cost('elevenlabs/text-to-speech-multilingual-v2', { prompt: 'short' }), 12);
assert.equal(cost('elevenlabs/text-to-speech-multilingual-v2', { prompt: 'x'.repeat(1001) }), 24);
assert.equal(cost('elevenlabs/text-to-speech-v4', { prompt: 'x'.repeat(500) }), 5.6);
assert.equal(cost('elevenlabs/text-to-speech-v4-turbo', { prompt: 'x'.repeat(500) }), 2.8);

const v3Wire = prepare('elevenlabs/text-to-dialogue-v3', { prompt: 'Hello [laughs]', voice: 'TX3LPaxmHKxFdv7VOQHJ' });
assert.deepEqual(v3Wire.dialogue, [{ text: 'Hello [laughs]', voice: 'TX3LPaxmHKxFdv7VOQHJ' }]);
assert.equal(v3Wire.prompt, undefined);
assert.equal(v3Wire.voice, undefined);
assert.throws(() => prepare('elevenlabs/text-to-dialogue-v3', { dialogue: '[broken json' }));

const v4Wire = prepare('elevenlabs/text-to-speech-v4', { prompt: 'Speak clearly' });
assert.equal(v4Wire.text, 'Speak clearly');
assert.equal(v4Wire.prompt, undefined);
assert.throws(() => prepare('elevenlabs/text-to-speech-v4-turbo', {}));

// --- 4. Kling 4.5 Draft-to-Video & AI Avatar ---
assert.equal(cost('kling-4.5-preview/draft-to-video', { draft_task_id: 'task-1' }), null);
assert.equal(
  cost('kling-4.5-preview/draft-to-video', {
    draft_task_id: 'task-1',
    __draftPricing: { hasVideo: false, outputDuration: 5 },
  }),
  221,
);
assert.deepEqual(
  prepare('kling-4.5-preview/draft-to-video', { draft_task_id: '  draft-123  ', prompt: 'should strip', extra: 1 }),
  { draft_task_id: 'draft-123' },
);
assert.throws(() => prepare('kling-4.5-preview/draft-to-video', {}));

assert.equal(cost('kling/ai-avatar-pro', { __sourceAudioDuration: 10 }), 202);
assert.equal(cost('kling/ai-avatar-standard', { __sourceAudioDuration: 10 }), 101);
assert.equal(cost('kling/ai-avatar-pro', {}), null);
assert.throws(() => prepare('kling/ai-avatar-pro', { image_url: image, audio_url: audio, __sourceAudioDuration: 301 }));
assert.throws(() => prepare('kling/ai-avatar-standard', { image_url: image }));

// --- 5. Muse Video 2.0 ---
assert.equal(cost('muse/video-2-0', { duration: 10 }), 60);
assert.equal(cost('muse/video-2-0', { duration: 30 }), 180);
assert.equal(cost('muse/video-2-0', { duration: 3 }), null);
assert.throws(() => prepare('muse/video-2-0', { prompt: 'test', duration: 31 }));
const muse=getModel(museVideoId);
assert.equal(muse.logicalId,'muse-video-2-0:text-to-video');
for(const workflow of museWorkflows){
  assert.equal(enabledModels([]).filter(m=>m.id===museVideoId&&supportsWorkflow(m,workflow)).length,1);
  assert(!enabledModels([muse.logicalId]).some(m=>m.id===museVideoId&&supportsWorkflow(m,workflow)));
}
assert(!supportsWorkflow(muse,'frames'));
assert.equal(firstImageParameter(muse,'image-to-video')?.key,'reference_image_urls');
assert.equal(imageDestination(muse,'first')?.param?.maxFiles,20);
assert.equal(imageDestination(muse,'last'),null);
assert(museDraftError('image-to-video',{},'pan'));
assert(!museDraftError('image-to-video',{reference_image_urls:[image]},'pan'));
assert(museDraftError('video-to-video',{reference_image_urls:[image]},'pan'));
assert(museDraftError('extend',{reference_video_urls:[video]},'pan'));
assert.equal(dec28UploadRule(muse.id,'reference_image_urls','image')?.maxMB,50);
assert(!dec28UploadRule(muse.id,'reference_video_urls','image'));
const museInput={prompt:'Use @Image1 as the first frame.',__sourceImage:image,reference_image_urls:[image,image+'?second'],
  reference_video_urls:[video],reference_audio_urls:[audio],ratio:'21:9',aspect_ratio:'4:3',watermark:true};
const museWire=prepare(muse.id,museInput);
assert.deepEqual(museWire,{prompt:museInput.prompt,reference_images:[image,image+'?second'],reference_videos:[video],
  reference_audios:[audio],ratio:'21:9',resolution:'720p',duration:5});
assert.deepEqual(prepare(muse.id,{prompt:'Pan'}),{prompt:'Pan',ratio:'16:9',resolution:'720p',duration:5});
assert.deepEqual(prepare(muse.id,museWire),museWire);
assert.equal(remixWorkflow(muse,{reference_images:[image]}),'image-to-video');
assert.equal(remixWorkflow(muse,{previous_video:video}),'extend');
assert.deepEqual(remixDraft(muse,'image-to-video',museInput).reference_image_urls,museWire.reference_images);
assert.deepEqual(remixDraft(muse,'reference',museWire).reference_audio_urls,[audio]);
assert.equal(prepare(muse.id,{prompt:'Continue',previous_video:video,ratio:'auto'}).previous_video,video);
assert.equal(prepare(muse.id,{prompt:'Pan',reference_image_urls:Array(20).fill(image)}).reference_images.length,20);
for(const invalid of [{reference_image_urls:Array(21).fill(image)},{reference_video_urls:Array(6).fill(video)},
  {reference_audio_urls:Array(6).fill(audio)},{reference_image_urls:['blob:unresolved']},{reference_image_urls:[image],prompt:'  '},
  {reference_video_urls:[video,video],__sourceVideoMetadata:[{duration:20},{duration:11}]},
  {previous_video:[video]},{ratio:'2:1'},{duration:4.5},{resolution:'1080p'},{prompt:'x'.repeat(32001)}]){
  assert.throws(()=>prepare(muse.id,{prompt:'Pan',...invalid}));
}

// --- 6. Nano Banana 3 Segment & OmniHuman 1.5 ---
assert.equal(cost('nano-banana-3-segment', { resolution: '1K', objects: 'cat, dog' }), 8);
assert.equal(cost('nano-banana-3-segment', { resolution: '2K', objects: 'cat, dog' }), 12);
assert.equal(cost('nano-banana-3-segment', { resolution: '4K', objects: 'cat' }), 9);
assert.equal(cost('nano-banana-3-segment', { resolution: '8K', objects: 'cat' }), 18);
assert.equal(cost('nano-banana-3-segment', { resolution: '1K', marked_image_url: image }), null);
const segWire = prepare('nano-banana-3-segment', { image_url: image, objects: 'cat, dog', resolution: '2K' });
assert.deepEqual(segWire.objects, ['cat', 'dog']);
assert.equal(segWire.prompt, undefined);
assert.throws(() => prepare('nano-banana-3-segment', { image_url: image }));

// OmniHuman 1.5: pricing NOT listed -> MUST return null
assert.equal(cost('omnihuman-1-5/human-identification', { image_url: image }), null);
assert.equal(cost('omnihuman-1-5/subject-detection', { image_url: image }), null);
assert.throws(() => prepare('omnihuman-1-5/human-identification', {}));
assert.throws(() => prepare('omnihuman-1-5/subject-detection', {}));

// --- 7. Seedream 5 Flash & 5 Pro Layer Decomposition ---
assert.equal(cost('seedream/5-flash-text-to-image', { size: '1K' }), 3.24);
assert.equal(cost('seedream/5-flash-text-to-image', { size: '2K' }), 3.24);
assert.equal(cost('seedream/5-flash-image-to-image', { size: '2K', image_urls: [image] }), 3.24);
assert.equal(cost('seedream/5-flash-layer-decomposition', { size: '2K', image_url: image }), null);
assert.equal(cost('seedream/5-pro-layer-decomposition', { size: '2K', image_url: image }), null);
assert.throws(() => prepare('seedream/5-flash-image-to-image', { prompt: 'edit' }));
assert.throws(() => prepare('seedream/5-pro-layer-decomposition', {}));

// --- 8. Mocked submit + poll across ALL 23 endpoints (zero paid calls) ---
const fixtures: Record<string, { input: Record<string, unknown>; output: string }> = {
  'bytedance/seed-audio-1-5-audio-separation': { input: { audio_url: audio, prompt: 'separate dialogue and bgm' }, output: audio },
  'bytedance/seed-audio-1-5-text-to-audio': { input: { prompt: 'rain on rooftop' }, output: audio },
  'bytedance/seed-audio-1-5-video-dubbing': { input: { video_url: video, target_language: 'Thai' }, output: audio },
  'bytedance/seed-audio-1-5-video-to-audio': { input: { video_url: video, prompt: 'footsteps foley' }, output: audio },
  'bytedance/seedance-2-6': { input: { prompt: 'cinematic drone shot', resolution: '1080p', duration: 5 }, output: video },
  'bytedance/seedance-2-6-flash': { input: { prompt: 'fast camera pan', resolution: '720p', duration: 5 }, output: video },
  'bytedance/seedance-2-fast': { input: { prompt: 'ocean sunset', resolution: '480p', duration: 5 }, output: video },
  'bytedance/v1-pro-fast-image-to-video': { input: { image_url: image, prompt: 'gentle breeze', resolution: '720p', duration: '5' }, output: video },
  'elevenlabs/text-to-dialogue-v3': { input: { prompt: 'Welcome to Kai Media Studio.' }, output: audio },
  'elevenlabs/text-to-speech-multilingual-v2': { input: { prompt: 'สวัสดีครับ' }, output: audio },
  'elevenlabs/text-to-speech-v4': { input: { prompt: 'Hello v4' }, output: audio },
  'elevenlabs/text-to-speech-v4-turbo': { input: { prompt: 'Hello v4 turbo' }, output: audio },
  'kling-4.5-preview/draft-to-video': { input: { draft_task_id: 'draft-480p-id' }, output: video },
  'kling/ai-avatar-pro': { input: { image_url: image, audio_url: audio }, output: video },
  'kling/ai-avatar-standard': { input: { image_url: image, audio_url: audio }, output: video },
  'muse/video-2-0': { input: { prompt: '@Image1 walks into frame', reference_image_urls: [image], duration: 6 }, output: video },
  'nano-banana-3-segment': { input: { image_url: image, objects: 'guitar, mic', resolution: '1K' }, output: image },
  'omnihuman-1-5/human-identification': { input: { image_url: image }, output: image },
  'omnihuman-1-5/subject-detection': { input: { image_url: image }, output: image },
  'seedream/5-flash-image-to-image': { input: { image_urls: [image], prompt: 'watercolor style' }, output: image },
  'seedream/5-flash-layer-decomposition': { input: { image_url: image, size: '2K' }, output: image },
  'seedream/5-flash-text-to-image': { input: { prompt: 'neon skyline' }, output: image },
  'seedream/5-pro-layer-decomposition': { input: { image_url: image, size: '2K' }, output: image },
};

const savedFetch = globalThis.fetch;
let reply: any = { code: 200, data: { taskId: 'mock-dec24-task' } };
let capturedBody: any = null;

globalThis.fetch = async (url, options) => {
  assert.ok(String(url).startsWith('https://api.kie.ai/api/v1/jobs/'), `Unexpected URL: ${url}`);
  capturedBody = options?.body ? JSON.parse(String(options.body)) : null;
  return new Response(JSON.stringify(reply));
};

try {
  const adapter = kieAdapter(() => 'mock-only-key');
  for (const [id, fixture] of Object.entries(fixtures)) {
    const m = getModel(id);
    const wire = prepare(id, fixture.input);
    reply = { code: 200, data: { taskId: `mock-${id}` } };
    await adapter.submit(m.mappings[0], wire);
    assert.equal(capturedBody.model, id, `Submitted model mismatch for ${id}`);
    assert.deepEqual(capturedBody.input, wire, `Submitted input mismatch for ${id}`);
    if(id===museVideoId)assert.deepEqual(capturedBody.input,{prompt:'@Image1 walks into frame',reference_images:[image],duration:6,ratio:'16:9',resolution:'720p'});

    reply = {
      code: 200,
      data: {
        state: 'success',
        taskId: `mock-${id}`,
        resultJson: JSON.stringify({ resultUrls: [fixture.output] }),
      },
    };
    const polled = await adapter.poll({ taskId: `mock-${id}`, status: 'running', outputs: [] }, m.mappings[0]);
    assert.deepEqual(polled.outputs, [fixture.output], `Poll output mismatch for ${id}`);
  }
} finally {
  globalThis.fetch = savedFetch;
}

console.log('All 23 December 24 Kie endpoints passed mocked submit/poll, validation, and verified pricing.');
