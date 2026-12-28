import { referenceFrameKey, verifyReferenceUpload } from '../src/models/gapFrameBinding';
import assert from 'node:assert/strict';
import { DEFAULT_PROMPT_LLM_CONFIG as cfg, runFramePrompt } from '../providers/prompt-enhancer';
import { frameContext } from '../src/models/framePrompt';
import type { FramePromptRequest } from '../src/models/framePromptTypes';
import { adjacentAnchor, adjacentPlan, adjacentTarget, insertAdjacentShot } from '../src/models/adjacentShot';
import { editedFrameAt, gapFrame } from '../src/models/gapFrames';
import { emptyStudio } from '../src/models/assets';
import { sequenceLayout } from '../src/models/sequence';
import { validateStudio } from '../src/models/production';
import { editingFixture } from './editing-fixture';
import { videoResolution } from '../src/models/videoGenPreferences';
import { emptyPlan } from '../src/models/shooting';
import { SUPPORTED_FPS } from '../src/models/timebase';

const { q, assets } = editingFixture();
const studio = {
  ...emptyStudio(),
  brief: 'A family returns home. /Users/kai/private.mov',
  look: 'Evening light',
  sequence: q,
};
q.session = {
  schema: 1,
  id: 'entry',
  voices: [],
  context: { location: 'lounge' },
  story: { mood: 'relief' },
  beats: [
    {
      id: 'beat',
      label: 'Home',
      intent: 'Unlock the door',
      from: 144000,
      to: 240000,
      context: { camera: '35mm' },
    },
  ],
};
q.markers = [{ id: 'cut', time: 3, label: 'Door opens' }];
q.titles = [{ id: 'title', offset: 3, duration: 1, text: 'Home', style: 'lower-third' }];
q.clips[1].scale = 1.2;
const context = frameContext({ studio, assets, time: 3.5, clipId: 'B' });
for (const text of [
  'A family returns',
  'relief',
  'Evening light',
  'Door opens',
  'lounge',
  '35mm',
  'Previous shot — Shot A',
  'B reference direction',
  'Next shot — Shot C',
])
  assert.ok(context.includes(text), text);
assert.doesNotMatch(context, /\/Users|\.mov|http:|data:|file:|\.mp4/);
assert.ok(frameContext({ studio: { ...studio, brief: 'z'.repeat(20000) }, assets }).length <= 6000);
assert.equal(editedFrameAt(q, assets, q.clips[1], 3, 0.55).time, 1 + 13 / 24);
assert.deepEqual(editedFrameAt(q, assets, q.clips[1], 3, 200), gapFrame(q, assets, q.clips[1], 3, true));
assert.equal(gapFrame(q, assets, q.clips[1], 3, false).scale, 1.2);
assert.equal(videoResolution(['480P', '720P'], '720P', '480p'), '480P');
assert.equal(videoResolution(['720p', '1080p'], '1080p', '480p'), '1080p');

// No real user frames, server keys or network calls.
const image = 'data:image/jpeg;base64,' + Buffer.from([255, 216, 255, 224, 0, 2, 255, 217]).toString('base64');
assert.equal(referenceFrameKey({ image_input: [image] }, image), 'image_input');
assert.throws(() => referenceFrameKey({ extra: image }, image), /bind/);
assert.throws(() => verifyReferenceUpload('image_input', { image_input: [image] }), /verify/);
assert.equal(
  verifyReferenceUpload('first_frame_url', { first_frame_url: 'https://example.test/frame' }).verified,
  true,
);
const request: FramePromptRequest = { image, intent: 'before', direction: 'กำลังเปิดประตู', context };
const calls: { url: string; body: any; headers: Headers }[] = [];
const send =
  (payload: unknown, status = 200): typeof fetch =>
  async (url, init) => {
    calls.push({ url: String(url), body: JSON.parse(String(init.body)), headers: new Headers(init.headers) });
    return new Response(typeof payload === 'string' ? payload : JSON.stringify(payload), { status });
  };
const deep = await runFramePrompt(
  request,
  cfg,
  'mock',
  send({ output: [{ type: 'reasoning', content: 'hidden' }, { content: [{ text: 'Hand on the doorknob.' }] }] }),
);
assert.ok(deep.ok);
assert.equal(deep.prompt, 'Hand on the doorknob.');
assert.equal(calls[0].url, 'https://api.kie.ai/openai/v1/responses');
assert.equal(calls[0].headers.get('authorization'), 'Bearer mock');
const db = calls[0].body;
assert.equal(db.input[0].content[0].image_url, image);
assert.match(db.instructions, /EARLIER/);
assert.match(db.input[0].content[1].text, /กำลังเปิดประตู/);
assert.match(db.input[0].content[1].text, /B reference direction/);
const chunk = (parts: unknown[]) =>
  'data: ' + JSON.stringify({ candidates: [{ content: { parts } }] }) + '\r\n\r\n';
const gem = await runFramePrompt(
  { ...request, engine: 'kie-gemini', intent: 'after' },
  cfg,
  'mock',
  send(
    chunk([{ thought: true, text: 'hidden' }, { text: 'The door ' }]) +
      chunk([{ text: 'opens.' }]) +
      'data: [DONE]\n',
  ),
);
assert.ok(gem.ok);
assert.equal(gem.prompt, 'The door opens.');
assert.match(calls[1].url, /gemini\/v1\/models\/gemini-3-8-flash:streamGenerateContent$/);
assert.equal(calls[1].body.contents[0].parts[1].inline_data.data, image.split(',')[1]);
assert.match(calls[1].body.contents[0].parts[0].text, /Continue the action/);
const local = await runFramePrompt(
  { image, intent: 'describe' },
  { ...cfg, engine: 'local' },
  'not-sent',
  send({ choices: [{ message: { content: '<think>ignore</think> Room.' } }] }),
);
assert.ok(local.ok);
assert.equal(local.prompt, 'Room.');
assert.equal(calls[2].headers.get('authorization'), null);
assert.equal(calls[2].body.messages[1].content[1].image_url.url, image);
assert.equal(calls[2].url, 'http://127.0.0.1:11434/v1/chat/completions');
for (const bad of [
  { image: 'https://example.org/a.jpg' },
  { image: 'data:image/jpeg;base64,AAAA' },
  { intent: 'invalid' },
  { engine: 'invalid' },
  { context: 'a'.repeat(6001) },
  { direction: 42 },
]) {
  assert.equal(
    (await runFramePrompt({ ...request, ...bad } as FramePromptRequest, cfg, 'mock', send({}))).status,
    400,
  );
}
assert.equal((await runFramePrompt(request, cfg, '', send({}))).status, 400);
assert.equal(
  (
    await runFramePrompt(
      { ...request, engine: 'kie-gemini' },
      { ...cfg, kieGeminiModel: 'bad/path' },
      'mock',
      send({}),
    )
  ).status,
  400,
);
const abort = new AbortController();
abort.abort();
assert.equal((await runFramePrompt(request, cfg, 'mock', send({}), abort.signal)).status, 499);
assert.equal(calls.length, 3);
for (const bad of [
  { output_text: 'I cannot assist with that.' },
  { output: [{ content: [{ type: 'refusal' }] }] },
  {},
])
  assert.equal((await runFramePrompt(request, cfg, 'mock', send(bad))).status, 422);
const refused = 'data: {"candidates":[{"finishReason":"SAFETY"}]}\n';
assert.equal(
  (
    await runFramePrompt(
      { ...request, engine: 'kie-gemini' },
      cfg,
      'mock',
      send(chunk([{ text: 'Partial' }]) + refused),
    )
  ).status,
  422,
);
const failed = await runFramePrompt(request, cfg, 'mock', send({ error: 'private-echo' }, 500));
assert.equal(failed.status, 502);
assert.doesNotMatch(JSON.stringify(failed), /private-echo|mock|data:image/);

const target = adjacentTarget(q, assets, 'main', 'B', 'before');
const shot = assets.find((a) => a.id === 'B2')!;
const add = (anchor = target) => insertAdjacentShot(q, assets, 'main', anchor, shot);
const snapshot = JSON.stringify(q);
const result = add();
assert.equal(result.offset, 3);
assert.equal(result.shift, 3);
const next = result.sequence;
const positions = (seq: typeof q) => sequenceLayout(seq.clips, seq.fps).map((i) => i.offset);
assert.deepEqual(positions(next), [0, 3, 6, 8]);
assert.equal(next.audio[0].offset, 8);
assert.equal(next.titles[0].offset, 6);
assert.equal(next.markers[0].time, 6);
assert.equal(next.session.beats[0].from, 288000);
assert.deepEqual(next.clips[2].bundle, q.clips[1].bundle);
assert.equal(JSON.stringify(q), snapshot);
validateStudio({ ...studio, sequence: next }, assets);
assert.throws(() => add({ ...target, sequenceId: 'elsewhere' }), /changed/);
assert.throws(() => add({ ...target, frameKey: 'stale' }), /changed/);
const first = add(adjacentTarget(q, assets, 'main', 'A', 'before')).sequence;
assert.deepEqual(positions(first), [0, 3, 6, 8]);
assert.equal(first.audio[0].offset, 8);
const after = add(adjacentTarget(q, assets, 'main', 'C', 'after'));
assert.equal(after.shift, 0);
assert.deepEqual(positions(after.sequence), [0, 3, 5, 10]);
const between = add(adjacentTarget(q, assets, 'main', 'A', 'after'));
assert.deepEqual(positions(between.sequence), [0, 3, 6, 8]);
q.clips[1].offset = 5;
assert.equal(adjacentAnchor(q, 'before', 4).clip.id, 'B');
assert.equal(adjacentAnchor(q, 'after', 4).clip.id, 'A');
assert.equal(adjacentAnchor(q, 'before', 0, 'B').clip.id, 'B');
assert.equal(add().shift, 1);
assert.deepEqual(positions(add().sequence), [0, 3, 6, 8]);
assert.equal(add().sequence.audio[0].offset, 6);
q.clips[1].offset = 9;
assert.equal(add().shift, 0);
assert.deepEqual(positions(add().sequence), [0, 6, 9, 11]);
assert.equal(add().sequence.audio[0].offset, 5);
assert.equal(adjacentPlan(q, 'A', 'after', 3).offset, 3);
q.clips[1].offset = undefined;
q.trackStates = { A1: { locked: true } };
assert.throws(() => add(), /Unlock/);
q.trackStates = { V1: { locked: true } };
assert.throws(() => add(), /Unlock/);
q.trackStates = {};
q.clips[2].locked = true;
assert.throws(() => add(), /Unlock/);
q.clips[2].locked = false;
q.audio.push({
  id: 'music',
  assetId: 'dx',
  track: 1,
  start: 0,
  end: 4,
  speed: 0.5,
  offset: 1,
  volume: 1,
  muted: false,
  volumeKeys: [
    { time: 0, value: 1 },
    { time: 6, value: 0 },
  ],
});
q.overlays = [{ id: 'ov', assetId: 'A', start: 0, end: 3, volume: 1, track: 0, offset: 2 }];
q.shooting = emptyPlan(24);
q.shooting.tracks.push({
  id: 'r',
  locked: false,
  mute: false,
  solo: false,
  label: 'Notes',
  color: '#2dd4bf',
  role: 'Story',
  regions: [{ id: 'n', inFrame: 80, outFrame: 100, kind: 'text', text: 'Action' }],
});
const cross = add().sequence;
assert.equal(cross.audio[1].end, 1);
assert.equal(cross.audio[2].start, 1);
assert.equal(cross.audio[2].offset, 6);
assert.equal(cross.audio[2].volumeKeys.at(-1).time, 4);
assert.equal(cross.overlays[1].offset, 6);
assert.equal(cross.shooting.tracks[0].regions[0].inFrame, 152);
validateStudio({ ...studio, sequence: cross }, assets);
q.audio[0].cue = { ...q.clips[1].bundle.draft.audio[0].cue, text: 'Welcome' };
assert.equal(add().sequence.audio[0].offset, 8);
q.audio[0].offset = 2.9;
assert.throws(() => add(), /cue/);

// Boundary and sub-frame audio checks. In the fixture, A ends on frame 72 and B lasts 48 frames.
let cases = 0;
for (const fps of SUPPORTED_FPS) {
  const fixture = editingFixture(fps);
  for (const gap of [0, 1, 2, 7, 23, 24, 25, 48, 71, 72, 73, 128]) {
    const seq = structuredClone(fixture.q);
    const offset = (72 + gap) / fps;
    seq.clips[1].offset = offset;
    seq.audio[0].offset = (120 + gap) / fps + 13 / 48000;
    seq.overlays = [{ id: 'alt', assetId: 'A', volume: 1, start: 0, end: 24 / fps, offset, track: 0 }];
    for (const frames of [1, 3, 6, 17, 24, 72]) {
      const asset = structuredClone(fixture.assets.find((a) => a.id === 'B2')!);
      asset.metadata.duration = frames / fps;
      const list = fixture.assets.map((a) => a.id === asset.id ? asset : a);
      for (const side of ['before', 'after'] as const) {
        const anchor = adjacentTarget(seq, list, 'main', side === 'before' ? 'B' : 'A', side);
        const { sequence } = insertAdjacentShot(seq, list, 'main', anchor, asset);
        const layout = sequenceLayout(sequence.clips, fps);
        const b = 72 + Math.max(gap, frames);
        const start = side === 'before' ? b - frames : 72;
        assert.deepEqual(layout.map((i) => Math.round(i.offset * fps)), [0, start, b, b + 48]);
        assert.equal(Math.round(sequence.overlays[0].offset * fps), b);
        const samples = (sequence.audio[0].offset - layout[3].offset) * 48000;
        assert.ok(Math.abs(samples - 13) <= 1.0001, 'Audio drift at ' + fps + ' fps');
        validateStudio({ ...emptyStudio(), sequence }, list);
        cases++;
      }
    }
  }
}
console.log(cases + ' Before/After edits across all supported frame rates preserved sub-frame audio timing.');
console.log(
  'Frame to Prompt, context, mocked provider contracts, shot anchors, ripple/locks and saved bundle checks passed.',
);
