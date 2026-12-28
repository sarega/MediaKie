import assert from 'node:assert/strict';
import { pilot, pilotAssets, media, span } from './production-session-fixture';
import { emptyStudio, studioAssetIds, bundleAssetIds } from '../src/models/assets';
import { applySession, planSession, sceneReference, type SessionCommand } from '../src/models/sessionCommands';
import { keepSessionPlan, sessionShooting } from '../src/models/sessionShooting';
import { validateStudio } from '../src/models/production';
import { compSequence, swipe } from '../src/models/takeStack';
import {
  sample,
  sceneEnd,
  affectedShots,
  inspectSession,
  promptText,
  resolvedDirection,
} from '../src/models/productionSession';
import { projectSession } from '../src/models/sessionPlayback';
import {
  sequenceDuration,
  splitSequence,
  rippleTrimClipAtPlayhead,
  applyClipSpeedWithRipple,
  insertGapAtPlayhead,
} from '../src/models/sequence';
import { pictureSequence, realtimeMix } from '../src/models/realtimeMix';
import { previewRecipeSignature } from '../src/models/sequencePreview';
import { switchSequence, newSequence } from '../src/models/namedSequences';

const assets = [...pilotAssets, media('extra', 'image'), media('ref', 'audio', 3), media('dialogue', 'audio', 4)];
const legacy = {
  ...emptyStudio(),
  sequence: { ...emptyStudio().sequence, clips: [{ id: 'x', assetId: 'camera', start: 0, end: 4, volume: 1 }] },
};
const old = JSON.stringify(legacy);
validateStudio(legacy, assets);
assert.equal(compSequence(legacy.sequence), legacy.sequence);
assert.equal(JSON.stringify(legacy), old);
let q = legacy.sequence as ReturnType<typeof emptyStudio>['sequence'];
function run(cmd: SessionCommand) {
  const previous = JSON.stringify(q);
  const plan = planSession(q, assets, cmd);
  const next = applySession(q, plan);
  assert.equal(JSON.stringify(q), previous);
  assert.equal(JSON.stringify(applySession(next, plan, true)), previous);
  assert.equal(plan.externalCalls, 0);
  if (JSON.stringify(next) !== previous) assert.throws(() => applySession(next, plan), /changed/);
  q = next;
  validateStudio({ ...emptyStudio(), sequence: q }, assets);
  return q;
}
const clipId = 'x';
const legacyMedia=assets.map(a=>a.id==='camera'?{...a,generationPrompt:{original:'old direction'}}:a);
const restored=applySession(q,planSession(q,legacyMedia,{op:'bundle.make',clipId}));
assert.equal(promptText(restored.clips[0].bundle.draft.prompts[0]),'old direction');
run({ op: 'bundle.make', clipId });
run({ op: 'scene.context', value: { lighting: 'dusk', mood: 'quiet' } });
run({ op: 'bundle.context', clipId, value: { mood: 'uneasy' } });
const bundle = () => q.clips[0].bundle;
assert.deepEqual(resolvedDirection(q, bundle().draft), { lighting: 'dusk', mood: 'uneasy' });
run({ op: 'media.add', clipId, assetId: 'extra', role: 'Reference' });
run({ op: 'prompt.save', clipId, text: 'มองกุญแจ' });
const prompt = () => bundle().draft.prompts[0],
  first = prompt().active;
run({ op: 'bundle.version', clipId });
run({ op: 'prompt.save', clipId, id: prompt().id, text: 'มองประตู' });
assert.equal(promptText(bundle().versions[0].content.prompts[0]), 'มองกุญแจ');
run({ op: 'prompt.select', clipId, id: prompt().id, revisionId: first });
assert.equal(promptText(prompt()), 'มองกุญแจ');
run({ op: 'media.remove', clipId, id: bundle().draft.media.at(-1).id });
const studio = { ...emptyStudio(), sequence: q };
assert(studioAssetIds(studio).includes('extra'));
assert(bundleAssetIds(studio).has('extra'));
run({ op: 'bundle.restore', clipId, versionId: bundle().versions[0].id });
assert.equal(bundle().draft.media.at(-1).assetId, 'extra');
run({ op: 'bundle.original', clipId, muted: true });
run({ op: 'audio.add', clipId, assetId: 'dialogue', department: 'Dialogue', offset: 0 });
run({ op: 'audio.add', clipId, assetId: 'fx', department: 'SFX', offset: sample(2) });
run({ op: 'audio.add', clipId, assetId: 'guide', department: 'Voice', offset: 0, guide: true });
const audioId = bundle().draft.audio[0].id;
run({ op: 'take.add', clipId, audioId, assetId: 'word' });
const cue = () => bundle().draft.audio[0].cue;
const takeId = cue().takes[1].id;
const picture = () => previewRecipeSignature(pictureSequence(compSequence(q)));
const pixels = picture();
run({ op: 'comp.duplicate', clipId, audioId });
assert.throws(() => run({ op: 'comp.use', clipId, audioId, takeId, range: span(1, 1.6), sourceIn: 0 }), /range/);
run({ op: 'comp.use', clipId, audioId, takeId, range: span(1, 1.5), sourceIn: 0 });
assert.equal(pixels, picture());
const audible = () => compSequence(q).audio.map((a) => [a.assetId, a.offset, a.start, a.end]);
assert.deepEqual(audible(), [
  ['dialogue', 0, 0, 1],
  ['word', 1, 0, 0.5],
  ['dialogue', 1.5, 1.5, 4],
  ['fx', 2, 0, 1],
]);
assert.equal(compSequence(q).clips[0].muted, true);
assert.equal(projectSession(q, 'radio').audio.at(-1).assetId, 'guide');
assert.equal(compSequence(compSequence(q)).audio.length, 4);
assert.throws(() => run({ op: 'take.remove', clipId, audioId, id: takeId }), /still used/);
run({ op: 'picture.add', clipId, assetId: 'angle' });
const stack = q.clips[0].takeStack,
  alt = stack.imports[1];
q = { ...q, clips: [{ ...q.clips[0], takeStack: swipe(stack, alt.id, alt.assetId, 96, 24, 48) }] };
const stems = compSequence(q);
assert.deepEqual(
  stems.clips.map((c) => c.assetId),
  ['camera', 'angle', 'camera'],
);
assert.deepEqual(
  stems.audio.map((a) => a.assetId),
  ['dialogue', 'word', 'dialogue', 'fx'],
);
validateStudio({ ...emptyStudio(), sequence: stems }, assets);
assert.deepEqual(
  JSON.parse(realtimeMix(stems, assets).stems).map((s: any) => s.bus),
  [0, 0, 0, 2, 2, 2, 0],
);
const original = q;
const working=sessionShooting(q,clipId,assets);
const track=working.plan.tracks.find(t=>t.label==='extra');
track.mute=true;
track.locked=true;
track.regions[0].inFrame=11;
track.regions[0].outFrame=49;
working.plan.directorState.directionText='test edited direction';
q=JSON.parse(JSON.stringify(keepSessionPlan(q,working.shot,working.plan)));
validateStudio({...emptyStudio(),sequence:q},assets);
assert.deepEqual(sessionShooting(q,clipId,assets).plan,JSON.parse(JSON.stringify(working.plan)));
run({op:'bundle.fork',clipId,offset:sample(5)});
const forked=sessionShooting(q,q.clips[1].id,assets);
assert.equal(forked.shot.anchorFrame,120);
assert.equal(forked.plan.tracks.find(t=>t.label==='extra').regions[0].inFrame,131);
assert.equal(sessionShooting(q,clipId,assets).plan.tracks.find(t=>t.label==='extra').regions[0].inFrame,11);
q=original;
assert.throws(() => run({ op: 'bundle.fork', clipId, offset: sample(2) }), /occupied/);
run({ op: 'bundle.fork', clipId, offset: sample(5) });
assert.notEqual(q.clips[1].bundle.shotId, bundle().shotId);
assert.notEqual(q.clips[1].bundle.id, bundle().id);
assert.equal(q.clips[1].takeStack.shotId, q.clips[1].bundle.shotId);
assert.deepEqual(q.clips[1].bundle.draft, bundle().draft);
assert.equal(sessionShooting(q, q.clips[1].id, assets).shot.anchorFrame, 120);
assert.equal(
  sessionShooting(q, q.clips[1].id, assets).plan.directorState.directionText,
  'มองกุญแจ\nlighting · dusk\nmood · uneasy',
);
q = original;
q = { ...q, clips: [{ ...q.clips[0], start: 1.25, end: 3, offset: 4, speed: 2 }] };
assert.deepEqual(audible(), [
  ['word', 4, 0.25, 0.5],
  ['dialogue', 4.125, 1.5, 3],
  ['fx', 4.375, 0, 1],
]);
assert.equal(bundle().draft.audio[0].end, 4);
const trimmed = audible();
run({ op: 'bundle.unpack', clipId });
assert.equal(bundle().draft.audio.length, 0);
assert.deepEqual(audible(), trimmed);
assert(q.audio.some((a) => a.cue.guide));
q = original;
const split = splitSequence(q.clips, 2, 24);
assert.equal(split.length, 2);
q = { ...q, clips: split };
assert.equal(compSequence(q).audio.filter((a) => a.assetId === 'fx').length, 1);
run({ op: 'prompt.save', clipId: q.clips[1].id, id: prompt().id, text: 'Independent' });
assert.notEqual(promptText(prompt()), 'Independent');
const reopen = JSON.parse(JSON.stringify({ ...emptyStudio(), sequence: q }));
validateStudio(reopen, assets);
assert.deepEqual(inspectSession(reopen.sequence), inspectSession(q));
const saved = newSequence(reopen, 'second', 'Second');
assert(bundleAssetIds(saved).has('word'));
assert.deepEqual(inspectSession(switchSequence(saved, 'main').sequence), inspectSession(q));
const corrupt = structuredClone(reopen);
corrupt.sequence.clips[0].bundle.draft.audio[0].cue.stack.comps[0].segments[0].endFrame++;
assert.throws(() => validateStudio(corrupt, assets), /Invalid/);
assert.throws(
  () =>
    validateStudio(
      reopen,
      assets.filter((a) => a.id !== 'extra'),
    ),
  /Invalid/,
);
q = { ...original, trackStates: { V1: { locked: true } } };
assert.throws(() => run({ op: 'bundle.unpack', clipId }), /Unlock/);
q = {
  ...legacy.sequence,
  audio: [{ id: 'old', assetId: 'fx', offset: 1, start: 0, end: 1, volume: 0.8, muted: false }],
};
run({ op: 'bundle.make', clipId, audioIds: ['old'] });
assert.equal(q.audio.length, 0);
assert.deepEqual(audible(), [['fx', 1, 0, 1]]);
const { audioOnly, animatic } = pilot();
q = animatic;
assert.equal(sceneEnd(q), 3456000);
const ripple = rippleTrimClipAtPlayhead(q, 8, 'tail');
assert(ripple.ok);
assert.deepEqual(ripple.sequence.audio, q.audio);
assert.deepEqual(applyClipSpeedWithRipple(q, q.clips[0].id, 2, true).sequence.audio, q.audio);
assert.deepEqual(insertGapAtPlayhead(q, 5, 2, true).sequence.audio, q.audio);
assert.equal(sequenceDuration(q.clips) * 24, 1728);
assert.equal(q.session.voices.length, 2);
assert(q.audio.filter((a) => !a.cue.speakerId).every((a) => !q.session.voices.some((v) => v.track === a.track)));
assert.equal(q.session.beats.length, 5);
assert.deepEqual(projectSession(q, 'dialogue').audio, projectSession(audioOnly, 'dialogue').audio);
assert.throws(() => run({ op: 'shot.add', assetId: 'still', range: span(1, 4) }), /occupied/);
const actor = q.audio[1],
  before = q.audio[0];
run({ op: 'audio.edit', audioId: actor.id, offset: sample(21.5) });
assert.equal(sample(q.audio[1].offset - actor.offset), 24000);
assert.deepEqual(q.audio[0], before);
const range = span(22, 25);
assert(sceneReference(q, range, 0, 0).localOnly);
for (const c of q.clips.slice(1, 3))
  run({ op: 'media.range', clipId: c.id, assetId: 'ref', range, before: 0, after: 0 });
assert.equal(affectedShots(q, actor.cue.id).length, 2);
assert(!compSequence(q).audio.some((a) => ['ref', 'guide'].includes(a.assetId)));
assert.throws(
  () =>
    run({ op: 'media.role', clipId: q.clips[1].id, id: q.clips[1].bundle.draft.media.at(-1).id, role: 'Reference' }),
  /local voice/,
);
console.log(
  'Production sessions passed · legacy, undo, locks, roles, versions, sample comp, picture independence, trims, split, unpack, save/reopen, 72s pilot, 5 beats, 1728 frames, 3456000 samples.',
);
