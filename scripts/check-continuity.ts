import {gapTarget,placeGapResult,fitLibraryGap} from '../src/models/gapPlacement';
import {gapFrameKeys,verifyGapUpload} from '../src/models/gapFrameBinding';
import {sequenceGaps} from '../src/models/sequence';
import assert from 'node:assert/strict';
import { emptyStudio, studioAssetIds } from '../src/models/assets';
import { applySession, planSession, type SessionCommand } from '../src/models/sessionCommands';
import {
  compileContinuation,
  continuityChanges,
  continuityModels,
  inspectContinuity,
  type ContinuationDraft,
} from '../src/models/continuity';
import { resolveGapFrames, resolveTimelineFrameAt, autoPickTimelineFrames } from '../src/models/timelineGenerate';
import { sessionShooting } from '../src/models/sessionShooting';
import { sequenceLayout } from '../src/models/sequence';
import { validateParameters, parametersFor } from '../src/models/registry';
import { prepareKieInput } from '../providers/kie-input';
import { swipe } from '../src/models/takeStack';
import { sample } from '../src/models/productionSession';
import { media, pilotAssets, span } from './production-session-fixture';
const assets = [...pilotAssets, media('first', 'image'), media('last', 'image')];
let q = emptyStudio().sequence;
function run(cmd: SessionCommand) {
  const plan = planSession(q, assets, cmd);
  q = applySession(q, plan);
  return plan;
}
run({ op: 'direction.set', level: 'story', value: { wardrobe: 'linen', props: 'watch' } });
run({ op: 'direction.set', level: 'act', value: { wardrobe: 'denim' } });
run({ op: 'scene.context', value: { sound: 'rain', time: 'evening' } });
run({ op: 'shot.add', assetId: 'camera', range: span(0, 4) });
run({ op: 'shot.add', assetId: 'angle', range: span(7, 11) });
const [leftId, rightId] = q.clips.map((c) => c.id);
run({ op: 'bundle.context', clipId: leftId, value: { lighting: 'warm', camera: '35 mm' }, locked: ['camera'] });
run({ op: 'bundle.context', clipId: rightId, value: { lighting: 'cool', props: 'watch', mood: 'future detail' } });
run({ op: 'prompt.save', clipId: rightId, text: 'future dialogue' });
run({ op: 'audio.add', assetId: 'A', department: 'Dialogue', offset: sample(3.75), text: 'secret line' });
run({ op: 'audio.add', assetId: 'word', department: 'Dialogue', offset: sample(13), text: 'distant line' });
const { fps } = q;
for (const [i, assetId] of ['angle', 'camera'].entries()) {
  const clipId = q.clips[i].id;
  run({ op: 'picture.add', clipId, assetId });
  const c = q.clips[i],
    s = c.takeStack;
  c.takeStack = swipe(s, s.imports.at(-1).id, assetId, 4 * fps, i ? 0 : 3 * fps, i ? fps : 4 * fps, i ? fps : 0);
}
const frames = resolveGapFrames(q, assets, 5);
assert.equal(frames.startFrame.asset.id, 'angle');
assert.equal(frames.endFrame.asset.id, 'camera');
assert(Math.abs(frames.startFrame.sourceTime - (1 - 1 / fps)) < 0.00001);
assert.equal(frames.endFrame.sourceTime, 1);
assert.equal(resolveTimelineFrameAt(q, assets, 4).asset.id, 'angle');
assert.equal(autoPickTimelineFrames(q, assets, 4)[0].asset.id, 'angle');
const info = inspectContinuity(q, leftId, true, 5);
assert(info.fields.some((f) => f.conflict && f.key === 'lighting'));
assert.equal(info.cues.length, 1);
const draft: ContinuationDraft = {
  leftId,
  bridge: true,
  seconds: 5,
  modelId: continuityModels()[0].logicalId,
  direction: 'turn gently',
  choices: {},
};
assert.throws(() => compileContinuation(q, draft), /lighting/);
assert.throws(() => compileContinuation(q, { ...draft, bridge: false }), /would move/);
assert.throws(() => compileContinuation(q, { ...draft, modelId: 'invented' }), /model/);
assert.throws(
  () => compileContinuation(q, { ...draft, choices: { lighting: { use: 'exclude' }, camera: { use: 'exclude' } } }),
  /Unlock/,
);
draft.choices = { lighting: { use: 'override', value: 'gradually cool' }, props: { use: 'exclude' } };
for (const model of continuityModels()) {
  const compiled = compileContinuation(q, { ...draft, modelId: model.logicalId });
  assert.equal(compiled.params.last_frame_url, '$last');
  assert.equal(compiled.params.first_frame_url, '$first');
  assert(compiled.credits > 0);
  const input = {
    ...compiled.params,
    first_frame_url: 'https://fixture.invalid/first.png',
    last_frame_url: 'https://fixture.invalid/last.png',
    prompt: compiled.prompt,
  };
  validateParameters({ ...model, params: parametersFor(model, 'kie') }, input);
  const payload = prepareKieInput(model, input);
  assert.equal(payload.first_frame_url, 'https://fixture.invalid/first.png');
  assert.equal(payload.last_frame_url, 'https://fixture.invalid/last.png');
  assert(!/(secret|future|watch)/.test(compiled.prompt));
  assert.match(compiled.prompt, /gradually cool/);
  assert.match(compiled.prompt, /denim/);
  assert.equal(compiled.edges[0].assetId, 'angle');
  assert.equal(compiled.edges[1].assetId, 'camera');
}
const req = compileContinuation(q, draft, ['first', 'last']);
const currentTake = q.clips[0].takeStack.imports.at(-1).id;
assert.equal(req.edges[0].takeId, currentTake);
const takeStore = {
  snapshots: [
    {
      snapshotId: currentTake,
      anchorFrame: 12,
      requestRange: [12, 108],
      directionText: 'selected take',
      bundle: {
        plan: {
          fps: 24,
          durationFrames: 108,
          tracks: [
            {
              role: 'Wardrobe',
              regions: [
                { kind: 'text', text: 'linen', inFrame: 12, outFrame: 24 },
                { kind: 'text', text: 'satin', inFrame: 24, outFrame: 48 },
              ],
            },
            {
              role: 'State',
              regions: [{ id: 'a', kind: 'state', field: 'breath', value: 'held', inFrame: 21, outFrame: 22 }],
            },
            {
              role: 'Lighting',
              mute: true,
              regions: [{ kind: 'text', text: 'muted setup', inFrame: 12, outFrame: 108 }],
            },
            { role: 'Dialogue', regions: [{ kind: 'text', text: 'do not copy', inFrame: 12, outFrame: 108 }] },
          ],
        },
      },
    },
  ],
  jobs: [],
} as unknown as import('../src/models/shootingTakes').ShootingTakeStore;
const fromTake = inspectContinuity(q, leftId, true, 5, takeStore);
assert.equal(fromTake.previousPrompt, 'selected take');
assert.deepEqual(
  fromTake.fields.find((f) => f.key === 'wardrobe').candidates.find((c) => c.origin === 'Left take'),
  { value: 'satin', origin: 'Left take' },
);
assert(!JSON.stringify(fromTake.fields).includes('muted setup'));
assert(!JSON.stringify(fromTake.fields).includes('do not copy'));
assert.throws(() => compileContinuation(q, draft, [], undefined, takeStore), /wardrobe/);
const withTake = compileContinuation(
  q,
  { ...draft, choices: { ...draft.choices, wardrobe: { use: 'lock', value: 'satin' } } },
  ['first', 'last'],
  undefined,
  takeStore,
);
assert.equal(withTake.context.breath, 'held');
assert.deepEqual(continuityChanges(q, withTake, takeStore), []);
assert.throws(() => run({ op: 'continuity.request', request: { ...req, frameIds: [] } }), /frame/);
run({ op: 'continuity.request', request: req });
assert(studioAssetIds({ ...emptyStudio(), sequence: q }).includes('last'));
const result = { ...media('bridge', 'video', 4.75), generationLogId: req.id };
assets.push(result);
{
  const gap=sequenceGaps(q.clips,q.fps).find(g=>g.beforeClip.id===req.leftId);
  const target=gapTarget(q,'cut',req.id,gap.start,gap.end,true);
  const project={...emptyStudio(),savedSequences:[{id:'cut',name:'Cut',sequence:q}],pendingGapFills:[target]};
  const restored=JSON.parse(JSON.stringify(project));
  const filled=placeGapResult(restored,restored.pendingGapFills[0],assets);
  assert.equal(filled.sequence.clips.length,0);
  assert.equal(filled.savedSequences[0].sequence.clips[gap.insertIndex].bundle.draft.continuationId,req.id);
  assert.throws(()=>placeGapResult(filled,target,assets),/Gap changed/);
  assert.throws(()=>placeGapResult(project,{...target,right:'replaced'},assets),/Gap changed/);
  const manual=fitLibraryGap(q,result,gap);
  assert.equal(manual.clips[gap.insertIndex].end,result.metadata.duration);
  assert.equal(sequenceLayout(manual.clips,q.fps)[gap.insertIndex+1].offset,gap.end);
  const auto=placeGapResult({...emptyStudio(),sequence:q},{...target,sequenceId:'main',continuity:false},assets);
  assert.equal(auto.sequence.clips[gap.insertIndex].assetId,result.id);
  const frames={first_frame_url:'left',last_frame_url:'right'};
  const keys=gapFrameKeys(frames,'left','right');
  assert.throws(()=>gapFrameKeys(frames,'right','left'));
  assert.throws(()=>verifyGapUpload(keys,{first_frame_url:'https://test/1'},frames));
  assert.equal(verifyGapUpload(keys,{first_frame_url:'https://test/1',last_frame_url:'https://test/2'},frames).verified,true);
}
const place = { op: 'continuity.place' as const, id: req.id, assetId: result.id };
run({ op: 'audio.edit', audioId: q.audio[1].id, text: 'far away' });
assert.deepEqual(continuityChanges(q, req), []);
const near = run({ op: 'audio.edit', audioId: q.audio[0].id, text: 'new line' });
assert(continuityChanges(q, req).some((v) => v.includes('cue')));
assert.throws(() => run(place), /changed/);
q = applySession(q, near, true);
const changeDirection = run({ op: 'direction.set', level: 'act', value: { wardrobe: 'velvet' } });
assert(continuityChanges(q, req).includes('direction'));
q = applySession(q, changeDirection, true);
const changeExcluded = run({
  op: 'direction.set',
  level: 'story',
  value: { wardrobe: 'linen', props: 'no watch' },
});
assert.deepEqual(continuityChanges(q, req), []);
q = applySession(q, changeExcluded, true);
const newLine = run({ op: 'audio.add', assetId: 'word', offset: sample(5), department: 'Voice', guide: true });
assert(continuityChanges(q, req).some((k) => k.includes('new cue')));
q = applySession(q, newLine, true);
const local = run({ op: 'audio.add', assetId: 'fx', clipId: leftId, offset: sample(3), department: 'SFX' });
assert(continuityChanges(q, req).some((k) => k.includes('new cue')));
q = applySession(q, local, true);
const prev = q;
const plan = run(place);
assert.equal(q.clips.length, 3);
assert.deepEqual([q.clips[0], q.clips[2]], prev.clips);
assert.deepEqual(q.audio, prev.audio);
assert.deepEqual(
  sequenceLayout(q.clips, fps).map((s) => s.offset),
  [0, 4, 7],
);
assert.equal(q.clips[1].speed, 4.75 / 3);
assert(q.clips[1].bundle.draft.muteOriginal);
const shot = sessionShooting(q, q.clips[1].id, assets);
assert.equal(shot.plan.directorState.spanSec, req.seconds);
assert.equal(shot.plan.directorState.firstFrameAssetId, 'first');
assert.equal(shot.plan.directorState.lastFrameAssetId, 'last');
assert.deepEqual(continuityChanges(q, req), []);
const changedEnd = run({ op: 'scene.context', value: { sound: 'heavy rain', time: 'evening' } });
assert(continuityChanges(q, req).includes('direction'));
q = applySession(q, changedEnd, true);
assert.throws(() => run(place));
assert.deepEqual(applySession(q, plan, true), prev);
const end = compileContinuation(q, { ...draft, leftId: rightId, bridge: false, choices: {} }, ['first']);
assert.equal(end.edges.length, 1);
assert(!end.params.last_frame_url);
assert.equal(end.startFrame, 11 * fps);
run({ op: 'continuity.request', request: end });
assets.push({ ...media('extra', 'video', 5), generationLogId: end.id });
run({ op: 'continuity.place', id: end.id, assetId: 'extra' });
assert.equal(sequenceLayout(q.clips, fps)[3].offset, 11);
console.log(
  'Continuity passed · selected comp edges, conflicting light, locks, targeting, muted bridge, fixed edits, retry & undo.',
);
