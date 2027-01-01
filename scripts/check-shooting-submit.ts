import assert from 'node:assert/strict';
import type { ProductionAsset } from '../src/models/assets';
import { emptyPlan, type ShootingPlan } from '../src/models/shooting';
import {
  SHOOTING_CAPABILITIES,
  buildShootingSubmitParams,
  resolveShootingRegistryModel,
} from '../src/models/shootingModels';
import { compileShootingPlan } from '../src/models/shootingCompiler';
import { MODEL_REGISTRY, validateParameters } from '../src/models/registry';
import { prepareKieInput } from '../providers/kie-input';
import { extractLlmText } from '../providers/prompt-enhancer';

const imgAsset: ProductionAsset = {
  id: 'img-1',
  kind: 'image',
  role: 'character',
  name: 'Hero Portrait.png',
  url: '/projects/p1/library/hero.png',
  createdAt: '2026-12-24T00:00:00Z',
  source: 'imported',
  tags: ['hero'],
  metadata: { width: 1024, height: 1024 },
};

const plan: ShootingPlan = {
  ...emptyPlan(24),
  tracks: [
    {
      id: 'trk-char',
      label: 'Hero',
      role: 'Character',
      color: '#2dd4bf',
      mute: false,
      solo: false,
      locked: false,
      regions: [
        {
          id: 'reg-1',
          kind: 'media',
          assetIds: ['img-1'],
          sourceIn: 0,
          inFrame: 0,
          outFrame: 240,
          usage: 'reference',
        },
      ],
    },
  ],
};

// Source used to exercise the video-only and paired image/video routes.
const vidAsset: ProductionAsset = {
  id: 'vid-1',
  kind: 'video',
  role: 'video',
  name: 'Action Ref.mp4',
  url: 'https://example.com/action.mp4',
  createdAt: '2026-12-24T00:00:00Z',
  source: 'imported',
  tags: ['ref'],
  metadata: { width: 1280, height: 720, duration: 5, fps: 24 },
};
const motionInput: Parameters<typeof compileShootingPlan>[0] = {
  plan: {
    ...emptyPlan(24),
    tracks: [
      {
        id: 'trk-vid',
        label: 'Action',
        role: 'Motion',
        color: '#38bdf8',
        mute: false,
        solo: false,
        locked: false,
        regions: [{ id: 'reg-v1', kind: 'media', assetIds: ['vid-1'], sourceIn: 0, sourceDuration: 5, inFrame: 0, outFrame: 120, usage: 'reference' }],
      },
    ],
  },
  assets: [vidAsset],
  sequenceId: 'seq-1',
  ratio: '16:9',
  resolution: '720p',
  requestRange: [0, 120],
  modelId: 'happywan/video-prime',
  directionText: 'Continue action sequence',
};
const mixed = {...motionInput, assets:[imgAsset,vidAsset],
  plan:{...motionInput.plan,tracks:[...plan.tracks,...motionInput.plan.tracks]}};

// Verify EVERY model in SHOOTING_CAPABILITIES resolves to a real MODEL_REGISTRY entry and produces valid submit params.
for (const cap of SHOOTING_CAPABILITIES) {
  // Skip reference attachment for First/Last-only models (maxImages === 0)
  const testPlan = cap.minVideos ? mixed.plan : cap.maxImages === 0 ? emptyPlan(24) : plan;
  const targetRes = cap.supportedResolutions?.[0] || '720p';
  const compiled = compileShootingPlan({
    plan: testPlan,
    assets: [imgAsset,vidAsset],
    sequenceId: 'seq-1',
    ratio: '16:9',
    resolution: targetRes,
    requestRange: [0, 120],
    modelId: cap.logicalId,
    directionText: 'Hero walks slowly toward the camera under neon rain',
  });
  const regModel = resolveShootingRegistryModel(cap, compiled.payload);
  assert.ok(
    MODEL_REGISTRY.some((m) => m.logicalId === regModel.logicalId),
    `Expected ${cap.logicalId} to resolve to a valid MODEL_REGISTRY.logicalId`,
  );

  const submitParams = buildShootingSubmitParams({
    capability: compiled.capability,
    payload: compiled.payload,
    requestId: 'shoot-test-' + cap.logicalId,
  });

  // Must carry __studioModel so App.handleGenerate NEVER falls back to LTX or another active tab model!
  assert.equal(submitParams.__studioModel, regModel.logicalId);
  assert.equal(submitParams.__policy, 'manual');
  assert.equal(submitParams.__provider, 'kie');
  assert.equal(submitParams.endpoint, undefined, 'Raw endpoint must not leak into provider params');
  assert.equal(submitParams.model, cap.logicalId==='veo-3.1'?'veo3_lite':undefined, 'Raw logical model must not leak into provider params');
  assert.equal(submitParams.requestId, undefined, 'Bare requestId must not leak into Kie input payload (use __layerRequestId)');

  if (cap.logicalId === 'wan/3-0-video') {
    assert.equal(submitParams.resolution, '480p');
    assert.deepEqual(submitParams.reference_image_urls, ['/projects/p1/library/hero.png']);
    assert.equal(submitParams.duration, 5);
  }
  if (cap.logicalId === 'happywan/video-prime') {
    assert.equal(submitParams.resolution, '480P');
    assert.equal(submitParams.reference_task_type, 'reference');
    assert.deepEqual(submitParams.reference_image_urls, ['/projects/p1/library/hero.png']);
  }
  if (cap.logicalId === 'pixverse/v7-fusion') {
    assert.equal(submitParams.quality, '480p');
    assert.deepEqual(submitParams.reference_image_urls, ['/projects/p1/library/hero.png']);
  }
  if (cap.logicalId === 'bytedance/seedance-2-fast') {
    assert.equal(submitParams.resolution, '480p');
    assert.deepEqual(submitParams.reference_image_urls, ['/projects/p1/library/hero.png']);
  }
  if (cap.logicalId === 'bytedance/seedance-2-6-flash' || cap.logicalId === 'bytedance/seedance-2-6') {
    assert.equal(submitParams.resolution, '720p');
    assert.deepEqual(submitParams.reference_image_urls, ['/projects/p1/library/hero.png']);
  }

  if (cap.logicalId === 'nano-banana-2.1') {
    assert.equal(regModel.category, 'image-to-image');
    assert.deepEqual(submitParams.image_input, ['/projects/p1/library/hero.png']);
    assert.equal(submitParams.image_urls, undefined);
  }
  if (cap.logicalId === 'kling/4-5-preview') {
    assert.equal(compiled.status, 'blocked');
    assert.ok(compiled.issues.some((i) => i.code === 'MISSING_FIRST_FRAME'));
  }

  // Validate against MODEL_REGISTRY's exact parameter validator (throws if any param is invalid)
  assert.doesNotThrow(
    () => validateParameters(regModel, submitParams),
    `validateParameters failed for ${cap.logicalId} | params=${JSON.stringify(submitParams)}`,
  );

  // Also verify exact wire JSON via prepareKieInput (stripping __* keys exactly like App.tsx does)
  const wireSettings = Object.fromEntries(
    Object.entries(submitParams).filter(([k, v]) => !k.startsWith('__') && v !== '' && v !== null && v !== undefined),
  );
  if (cap.logicalId === 'wan/3-0-video') {
    const kieWire = prepareKieInput(regModel, { prompt: 'Hero walks slowly toward the camera under neon rain', ...wireSettings });
    assert.equal(kieWire.resolution, '480P');
    assert.equal(kieWire.aspect_ratio, '16:9');
    assert.equal(kieWire.duration, 5);
    assert.equal(kieWire.requestId, undefined);
    assert.deepEqual(kieWire.reference_image_urls, ['/projects/p1/library/hero.png']);
  }
  if (cap.logicalId === 'nano-banana-2.1') {
    const kieWire = prepareKieInput(regModel, { prompt: 'Hero portrait in neon rain', ...wireSettings });
    assert.deepEqual(kieWire.image_input, ['/projects/p1/library/hero.png']);
    assert.equal(kieWire.image_urls, undefined);
  }
}

// A model switch must not silently discard either track in a mixed shot.
const incompatibleShot = compileShootingPlan({...mixed,modelId:'kling/4-5-preview',resolution:'1080p',firstFrameAssetId:imgAsset.id});
assert.equal(incompatibleShot.status,'blocked');
assert.deepEqual(incompatibleShot.manifest.filter(m=>m.status==='omitted').map(m=>m.trackLabels[0]).sort(),['Action','Hero']);
assert.equal(incompatibleShot.issues.filter(i=>i.code==='UNSUPPORTED_REFERENCE').length,2);
assert.equal(compileShootingPlan(mixed).manifest.filter(m=>m.status==='included').length,2);
const skipped = compileShootingPlan({...mixed,modelId:'kling/4-5-preview',resolution:'1080p',
  firstFrameAssetId:imgAsset.id,excludedAssetIds:[vidAsset.id],plan:{...mixed.plan,
    tracks:mixed.plan.tracks.map(t=>({...t,mute:t.label==='Hero'}))}});
assert.equal(skipped.issues.some(i=>i.code==='UNSUPPORTED_REFERENCE'),false);
const happyWanCompiled = compileShootingPlan(motionInput);
for (const cap of SHOOTING_CAPABILITIES.filter(c => c.modality === 'video')) {
  const shot = compileShootingPlan({...(cap.minImages?mixed:motionInput), modelId: cap.logicalId, resolution: cap.defaultResolution || '720p'});
  if (!cap.maxVideos) {
    assert.equal(shot.status, 'blocked');
    assert.equal(shot.manifest[0].status, 'omitted');
    continue;
  }
  assert.notEqual(shot.status, 'blocked', JSON.stringify(shot.issues));
  const model = resolveShootingRegistryModel(cap, shot.payload);
  const params = buildShootingSubmitParams({capability:cap, payload:shot.payload, requestId:'motion-test'});
  const settings = Object.fromEntries(Object.entries(params).filter(([k]) => !k.startsWith('__')));
  const wire = prepareKieInput(model, {...settings, __sourceVideoMetadata:[vidAsset.metadata], prompt:shot.compiledPrompt});
  if (cap.logicalId === 'happywan/video-prime') assert.equal(wire.reference_task_type, 'reference');
  if (cap.logicalId === 'pixverse/v7-fusion') {
    assert.deepEqual(wire.video_references, [{video_url:vidAsset.url,ref_name:'Video1'}]);
  } else if (cap.logicalId.endsWith('/motion-control')) {
    assert.deepEqual(wire.input_urls,[imgAsset.url]);
    assert.deepEqual(wire.video_urls,[vidAsset.url]);
  } else if (cap.mediaOnly) {
    assert.equal(wire.video_url,vidAsset.url);
    assert.equal(wire.image_url,imgAsset.url);
    assert.equal(wire.prompt,undefined);
  } else if (cap.logicalId==='happyhorse/video-edit') {
    assert.equal(wire.video_url,vidAsset.url);
    assert.equal(wire.audio_setting,'origin');
  } else assert.deepEqual(wire.reference_video_urls, [vidAsset.url], cap.name);
}
assert.equal(happyWanCompiled.costEstimate.unknown, false, 'HappyWan Video Prime with ref video must compute known credits');
assert.ok((happyWanCompiled.costEstimate.credits ?? 0) > 0);

// Verify PixVerse V7 Fusion blocks when zero image/video refs are active
const pixNoRef = compileShootingPlan({
  plan: emptyPlan(24),
  assets: [],
  sequenceId: 'seq-1',
  ratio: '16:9',
  resolution: '720p',
  requestRange: [0, 120],
  modelId: 'pixverse/v7-fusion',
  directionText: 'No reference provided',
});
assert.equal(pixNoRef.status, 'blocked');
assert.ok(pixNoRef.issues.some((i) => i.code === 'MISSING_MEDIA_REF'));

// Verify DeepSeek Responses API reasoning blocks and <think> tags are stripped cleanly
const leakedDeepSeekResponse = {
  output: [
    { type: 'reasoning', content: [{ type: 'reasoning_text', text: 'We need answer only prompt text. Count maybe 267.' }] },
    { type: 'message', content: [{ type: 'output_text', text: 'One continuous POV shot toward Image1 under 35mm cinema lens.' }] },
  ],
};
assert.equal(extractLlmText(leakedDeepSeekResponse), 'One continuous POV shot toward Image1 under 35mm cinema lens.');
assert.equal(
  extractLlmText({ choices: [{ message: { content: '<think>internal reasoning</think>Clean cinematic prompt.' } }] }),
  'Clean cinematic prompt.',
);

console.log(`Shooting Mode submit routing, Kie wire payload & DeepSeek reasoning stripping passed for all ${SHOOTING_CAPABILITIES.length} models`);

import {listShootingCapabilities} from '../src/models/shootingModels';
import {boardModels,boardSlots} from '../src/models/shootingImages';
const imageCaps=listShootingCapabilities('image');
assert.deepEqual(imageCaps.map(c=>c.logicalId).sort(),boardModels().map(m=>m.logicalId).sort());
for(const cap of imageCaps){
  const m=boardModels().find(item=>item.logicalId===cap.logicalId)!;
  const slots=boardSlots(m);
  const assets=Array.from({length:Math.max(1,slots.length)},(_,i)=>({...imgAsset,id:'img-'+i,url:'https://example.org/'+i+'.png'}));
  const compile=(sources:ProductionAsset[])=>compileShootingPlan({
    plan:{...plan,tracks:sources.map(a=>({...plan.tracks[0],id:'track-'+a.id,regions:[{...plan.tracks[0].regions[0],id:'region-'+a.id,assetIds:[a.id]}]}))},
    assets,sequenceId:'test',ratio:'16:9',resolution:cap.defaultResolution,requestRange:[0,120],
    modelId:m.logicalId,directionText:'Hero portrait in neon rain',boardSettings:{task_id:'test',mask_indexs:'0'},
  });
  const result=compile(assets);
  assert.notEqual(result.status,'blocked',m.logicalId+JSON.stringify(result.issues));
  if(slots.length)assert.equal(compile(assets.slice(1)).status,'blocked',m.logicalId);
  const params=buildShootingSubmitParams({capability:cap,payload:result.payload,requestId:'test'});
  assert.equal(params.__studioModel,m.logicalId);
  assert.equal(params.__provider,m.mappings[0].provider);
  const settings=Object.fromEntries(Object.entries(params).filter(([k,v])=>!k.startsWith('__')&&v!==''&&v!=null&&(!Array.isArray(v)||v.length)));
  validateParameters(m,settings);
  const wire=params.__provider==='kie'?prepareKieInput(m,{prompt:'Hero portrait in neon rain',...settings}):settings;
  for(const a of assets)assert.equal(JSON.stringify(wire).includes(a.url),!!slots.length,m.logicalId);
}
console.log('Shooting image routes verified:',imageCaps.length);
