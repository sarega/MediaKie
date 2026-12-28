import assert from 'node:assert/strict';
import { emptyStudio, studioAssetIds } from '../src/models/assets';
import { applySession, planSession, type SessionCommand } from '../src/models/sessionCommands';
import { planSound, soundStale, soundShotSequence, buildSoundPayload, type SoundDraft } from '../src/models/soundPlan';
import { submitSound } from '../src/models/sessionSubmit';
import { pictureStamp } from '../src/models/soundPlan';
import { prepareKieInput } from '../providers/kie-input';
import { kieAdapter } from '../providers/kie';
import { elevenSound } from '../providers/session-sound';
import { validateParameters, parametersFor, MODEL_REGISTRY } from '../src/models/registry';
import { media, pilotAssets, span } from './production-session-fixture';
const assets = [...pilotAssets, media('speech', 'audio', 4)];
let q = emptyStudio().sequence;
function run(cmd: SessionCommand) {
  q = applySession(q, planSession(q, assets, cmd));
}
run({ op: 'shot.add', assetId: 'camera', range: span(0, 4) });
const clipId = q.clips[0].id;
run({ op: 'voice.save', voice: { name: 'A', language: 'th', notes: '', permission: 'local', referenceId: 'A' } });
run({ op: 'audio.add', clipId, assetId: 'speech', department: 'Dialogue', offset: 0, text: 'อะไรนะ' });
const audioId = q.clips[0].bundle.draft.audio[0].id;
const draft: SoundDraft = {
  mode: 'dialogue',
  clipId,
  audioId,
  department: 'Dialogue',
  voice: 'TX3LPaxmHKxFdv7VOQHJ',
  text: 'จริงหรือ',
  offset: 0,
  duration: 4,
};
const plan = (d: Partial<SoundDraft>) => planSound(q, assets, { ...draft, ...d });
assert.throws(() => plan({ mode: 'soundtrack' }), /quotes/);
assert.throws(() => plan({ mode: 'voice', sourceId: 'A' }), /local only/);
assert.throws(() => plan({ speakerId: q.session.voices[0].id }), /local only/);
assert.throws(() => plan({ mode: 'lips', sourceId: 'word' }), /length/);
assert.throws(() => plan({ mode: 'stems', sourceId: 'word' }), /2–360/);
const localCue = planSession(q, assets, { op: 'audio.edit', audioId, clipId, speakerId: q.session.voices[0].id });
q = applySession(q, localCue);
assert.throws(() => plan({ speakerId: undefined }), /local only/);
assert.throws(() => plan({ speakerId: 'other' }), /another performer/);
q = applySession(q, localCue, true);
const r = plan({});
run({ op: 'sound.request', request: r });
const save = async () => ({
  schemaVersion: 1 as const,
  revision: 4,
  assets,
  studio: { ...emptyStudio(), sequence: structuredClone(q) },
});
let sent = 0;
const ctx = {
  project: 'demo',
  request: r,
  save,
  current: () => q,
  refresh: () => {},
  generate: async (p, i, v, params) => {
    assert.equal(p, draft.text);
    assert.equal(params.__layerRequestId, r.id);
    sent++;
  },
};
await assert.rejects(submitSound({ ...ctx, confirmed: false }), /Confirm/);
await assert.rejects(submitSound({ ...ctx, confirmed: true, current: () => ({ ...q, ratio: '1:1' }) }), /changed/);
assert.equal(sent, 0);
await submitSound({ ...ctx, confirmed: true });
assert.equal(sent, 1);
assert.throws(() => run({ op: 'sound.request', request: r }), /already/);
for (const request of [
  r,
  plan({ mode: 'soundtrack', text: 'She says "ฮัลโหล"' }),
  plan({ mode: 'lips', sourceId: 'speech' }),
  plan({ mode: 'stems', sourceId: 'speech' }),
]) {
  const { params, prompt } = buildSoundPayload(request, {
    video: 'https://fixture.invalid/comp.mp4',
    audio: 'https://fixture.invalid/audio.wav',
  });
  const model = MODEL_REGISTRY.find((m) => m.logicalId === params.__studioModel);
  validateParameters({ ...model, params: parametersFor(model, 'kie') }, { ...params, prompt });
  const wire = prepareKieInput(model, {
    ...(prompt ? { prompt } : {}),
    ...Object.fromEntries(Object.entries(params).filter(([key]) => !key.startsWith('__'))),
  });
  if (request.mode === 'dialogue') assert.deepEqual(wire.dialogue, [{ voice: draft.voice, text: draft.text }]);
  if (request.picture) assert.equal(wire.video_url, 'https://fixture.invalid/comp.mp4');
  if (request.sourceId) assert.equal(wire.audio_url, 'https://fixture.invalid/audio.wav');
}
const stems = plan({ mode: 'stems', sourceId: 'speech' });
run({ op: 'sound.request', request: stems });
assert(studioAssetIds({ ...emptyStudio(), sequence: q }).includes('speech'));
const resultJson = JSON.stringify({
  resultUrls: ['https://fixture.invalid/a.wav', 'https://fixture.invalid/b.wav'],
  resultObject: { layers_data: ['speaker', 'sfx'] },
});
const normalized = kieAdapter(() => '').normalize(
  { data: { state: 'success', resultJson } },
  { modelId: stems.model, provider: 'kie' },
);
assert.deepEqual(normalized.stemKinds, ['speaker', 'sfx']);
const badLayers = kieAdapter(() => '').normalize(
  { data: { state: 'success', resultJson: resultJson.replace('"sfx"', '"unknown"') } },
  { modelId: stems.model, provider: 'kie' },
);
assert.equal(badLayers.stemKinds, undefined);
for (const mode of ['voice', 'effects'] as const) {
  const req = plan({ mode, sourceId: mode === 'voice' ? 'speech' : undefined });
  const output = await elevenSound(req, 'fake', Buffer.from('audio'), async (url, init) => {
    assert.equal(init.method, 'POST');
    if (mode === 'voice') {
      assert(url.toString().endsWith('/voice-changer/' + req.voice));
      assert.equal((init.body as FormData).get('model_id'), req.model);
    } else assert.equal(JSON.parse(String(init.body)).duration_seconds, 4);
    return new Response('result', { headers: { 'Content-Type': 'audio/mpeg' } });
  });
  assert.equal(output.toString(), 'result');
}
const picture = pictureStamp(q, q.clips[0]);
assets.push({ ...media('alt', 'audio', 2), generationLogId: r.id });
run({ op: 'sound.place', id: r.id, assetId: 'alt', department: 'Dialogue', asTake: true });
assert.equal(pictureStamp(q, q.clips[0]), picture);
assert(!soundStale(q, r));
run({ op: 'audio.edit', audioId, clipId, text: 'แก้บท' });
assert(soundStale(q, r));
assert.throws(
  () => run({ op: 'sound.place', id: r.id, assetId: 'alt', department: 'Dialogue', asTake: true }),
  /outdated/,
);
const rangeMedia = [...assets, media('range-camera', 'video', 12)].map(a => a.id === 'A'
  ? {...a, metadata:{...a.metadata,bytes:768044}} : a);
const range = span(3, 8);
const rangeSequence = {
  ...q,
  clips: [{ ...q.clips[0], assetId: 'range-camera', start: 2, end: 12, takeStack: undefined, bundle: undefined }],
};
const rangeDraft: SoundDraft = {
  ...draft,
  mode: 'soundtrack',
  clipId: undefined,
  audioId: undefined,
  text: 'She says "ฮัลโหล"',
  range,
  offset: range.from,
};
const rangeRequest = planSound(rangeSequence, rangeMedia, rangeDraft);
assert.equal(rangeRequest.duration, 5);
assert.deepEqual(rangeRequest.sourceIds, ['range-camera']);
const window = soundShotSequence(rangeSequence, rangeSequence.clips[0], range);
assert.equal(window.clips[0].start, 5);
assert.equal(window.clips[0].end, 10);
assert.equal(window.clips[0].muted, true);
assert.throws(() => planSound(rangeSequence, rangeMedia, { ...rangeDraft, range: span(3, 11) }), /inside one/);
assert(soundStale({ ...rangeSequence, clips: [{ ...rangeSequence.clips[0], start: 1 }] }, rangeRequest));

const speaker = rangeSequence.session.voices[0];
const withReference = { ...rangeDraft, speakerId: speaker.id, sourceId: speaker.referenceId };
assert.throws(() => planSound(rangeSequence, rangeMedia, withReference), /local only/);
const cleared = applySession(rangeSequence, planSession(rangeSequence, rangeMedia, {
  op:'voice.save', voice:{...speaker,permission:'provider'},
}));
assert.throws(() => planSound(cleared, rangeMedia, {...withReference,sourceId:'speech'}), /profile/);
assert.throws(() => planSound(cleared, rangeMedia, {...withReference,speakerId:undefined}), /profile/);
for (const [duration,bytes] of [[1.9,2000],[31,2000],[5,15000001],[5,undefined]])
  assert.throws(() => planSound(cleared,rangeMedia.map(a => a.id==='A' ? {...a,metadata:{duration,bytes}}:a),
    withReference), /2–30s/);
const approved = planSound(cleared,rangeMedia,withReference);
assert.equal(approved.duration,5,'Video duration determines the cost even with an eight-second voice reference');
assert.equal(approved.cost,rangeRequest.cost);
assert.deepEqual(approved.sourceIds,['A','range-camera']);
assert(soundStale(rangeSequence,approved),'Revoking voice permission should invalidate the reference');
assert.throws(() => buildSoundPayload(approved,{video:'movie'}), /voice reference/);
const video = 'https://fixture.invalid/selected.mp4', audio = 'https://fixture.invalid/approved.wav';
const bound = buildSoundPayload(approved,{video,audio});
const seedModel = MODEL_REGISTRY.find(m => m.id===approved.model);
validateParameters({...seedModel,params:parametersFor(seedModel,'kie')},{...bound.params,prompt:bound.prompt});
const seedWire = prepareKieInput(seedModel,{prompt:bound.prompt,
  ...Object.fromEntries(Object.entries(bound.params).filter(([k])=>!k.startsWith('__')))});
assert.deepEqual(seedWire.reference_audio_urls,[audio]);
assert(!seedWire.audio_url && seedWire.video_url===video && seedWire.prompt.includes('reference audio 1'));
assert(!buildSoundPayload(planSound(cleared,rangeMedia,{...rangeDraft,speakerId:speaker.id}),{video,audio})
  .params.reference_audio_urls,'Selecting a performer alone must not send a reference');
const savedReference = applySession(cleared,planSession(cleared,rangeMedia,{op:'sound.request',request:approved}));
const savedRange = applySession(rangeSequence, planSession(rangeSequence, rangeMedia, { op: 'sound.request', request: rangeRequest }));
const fetchBefore = globalThis.fetch;
try {
  globalThis.fetch = async (url, init) => {
    assert.match(String(url), /shot-source$/);
    const body = JSON.parse(String(init.body));
    assert.equal(body.clipId, rangeSequence.clips[0].id);
    assert.deepEqual(body.range, range);
    return new Response('fixture picture', { headers: { 'Content-Type': 'video/mp4' } });
  };
  let generated = false;
  await submitSound({
    project: 'demo',
    request: rangeRequest,
    confirmed: true,
    current: () => savedRange,
    save: async () => ({ ...(await save()), assets: rangeMedia, studio: { ...emptyStudio(), sequence: savedRange } }),
    refresh: () => {},
    generate: async (_prompt, _image, _video, params) => {
      assert.equal(params.__sourceDuration, 5);
      assert.match(params.video_url, /^blob:/);
      generated = true;
    },
  });
  assert(generated);
  generated = false;
  await submitSound({
    project:'demo',request:approved,confirmed:true,current:()=>savedReference,
    save:async()=>({...(await save()),assets:rangeMedia,studio:{...emptyStudio(),sequence:savedReference}}),
    refresh:()=>{},
    generate:async(prompt,_i,_v,params)=>{
      assert.equal(prompt,bound.prompt);
      assert.deepEqual(params.reference_audio_urls,['/library/A.wav']);
      assert.match(params.video_url,/^blob:/);
      assert.equal(params.__sourceDuration,5);
      generated=true;
    },
  });
  assert(generated);
} finally {
  globalThis.fetch = fetchBefore;
}
const result = { ...media('range-result', 'audio', 9), generationLogId: rangeRequest.id };
const place = planSession(savedRange, [...rangeMedia, result], {
  op: 'sound.place', id: rangeRequest.id, assetId: result.id, department: 'SFX', asTake: false,
});
const placed = applySession(savedRange, place);
assert.equal(placed.audio.at(-1).offset, 3);
assert.equal(placed.audio.at(-1).end, 5);
assert.deepEqual(placed.clips, savedRange.clips);
assert.deepEqual(applySession(placed, place, true).audio, savedRange.audio);

console.log(
  'Sound plans passed · consent, stale scene, 4 Kie payloads, 2 direct mocks, stem order, scoped picture and placement, picture independence.',
);
