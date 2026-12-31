import assert from 'node:assert/strict';
import { emptyStudio } from '../src/models/assets';
import { validateTakeInsertion, type TakeSnapshot, type TakeJobRecord } from '../src/models/shootingTakes';
const q = emptyStudio().sequence;
q.clips = [{ id: 'old', assetId: 'old', volume: 1, start: 0, end: 10 }];
const snap:TakeSnapshot = {
  projectId:'p',modelId:'test',provider:'test',endpoint:'test',directionText:'note',compilerVersion:'shooting-v1',
  compiledPrompt:'note',manifest:[],estimatedCredits:null,createdAt:new Date().toISOString(),
  snapshotId: 'a',
  requestId: 'a',
  sequenceId: 'main',
  target: 'V1',
  fps: 24,
  anchorFrame: 72,
  requestRange: [72, 192] as [number,number],
};
const job = {
  status: 'ready',
  snapshotId: 'a',
  requestId: 'a',
  outputAssetIds: ['red'],
  insertedClipIds: [],
} as TakeJobRecord;
assert.equal(validateTakeInsertion(snap, job, 'main', q).target, 'V2', 'no split or ripple into occupied V1');
assert.equal(
  validateTakeInsertion({ ...snap, target: 'Storyboard' }, job, 'main', { ...q, trackStates: { V2: { locked: true } } })
    .ok,
  false,
);

import { bundleAssetIds, type ProductionAsset, type ProductionSequence } from '../src/models/assets';
import {
  activeComp,
  moveCut,
  compSequence,
  placementKey,
  placeTakes,
  migrateTakes,
  swipe,
  linkTakeClips,
  availableFrames,
  crossesTakeCut,
  takeNumbers,
} from '../src/models/takeStack';
import {
  reconcileTakeJobs,
  failSubmission,
  transitionTakeJob,
  createTakeFromPlan,
  type ShootingTakeStore,
} from '../src/models/shootingTakes';
import { compileShootingPlan } from '../src/models/shootingCompiler';
import { emptyPlan, validPlan, type ShootingPlan } from '../src/models/shooting';
import {
  bundlePlan,
  forkBundle,
  independentShot,
  missingInputs,
  putVersion,
  relinkInput,
  sameRequest,
  snapshotParameters,
} from '../src/models/shootingBundles';
import { validateStudio } from '../src/models/production';
import { duplicateSequence } from '../src/models/namedSequences';
import {
  clipDuration,
  clipTransformAt,
  sequenceFrameAt,
  sequenceLayout,
  splitSequence,
  timelineTotalDuration,
} from '../src/models/sequence';
import { previewRecipeSignature } from '../src/models/sequencePreview';
import { realtimeMix } from '../src/models/realtimeMix';
import type { GenerationLog } from '../src/types';

const empty = emptyStudio().sequence;
function media(id: string, kind: ProductionAsset['kind'] = 'video', duration = 5): ProductionAsset {
  return {
    id,
    name: id,
    kind,
    source: 'imported',
    url: '/library/' + id,
    role: 'other',
    tags: [],
    createdAt: '',
    metadata: { duration, fps: 24 },
  };
}
const catalog = [
  media('red'),
  media('green'),
  media('blue'),
  media('cyan'),
  media('short', 'video', 2),
  media('old', 'video', 10),
];
function batch(ids: string[], frames: number[], base = empty): ShootingTakeStore {
  const snapshots = ids.map(
    (id, i): TakeSnapshot => ({
      ...snap,
      snapshotId: id,
      projectId: 'p',
      manifest: [],
      compiledPrompt: 'note',
      directionText: 'note',
      requestId: 'r-' + id,
      shotId: 'shot-' + frames[i],
      anchorFrame: frames[i],
      requestRange: [frames[i], frames[i] + 120],
      autoPlace: true,
      placement: placementKey(base),
    }),
  );
  return {
    snapshots,
    jobs: snapshots.map((s) => ({
      ...job,
      requestId: s.requestId,
      snapshotId: s.snapshotId,
      outputAssetIds: [s.snapshotId],
    })),
  };
}

const bounced=placeTakes(q,batch(['red'],[72],q),catalog,'main').sequence;
assert.deepEqual(bounced.clips,q.clips);
assert.equal(bounced.overlays[0].offset,3);
assert.equal(bounced.overlays[0].track,0);
const locked = { ...empty, trackStates: { V1: { locked: true }, V2: { locked: true } } };
const lockedStore = batch(['red'], [0]);
assert.equal(placeTakes(locked, lockedStore, catalog, 'main').sequence.overlays[0].track,1);
lockedStore.snapshots[0].target = 'V2';
assert.equal(placeTakes(locked, lockedStore, catalog, 'main', 'red').sequence.overlays[0].track,1);
lockedStore.snapshots[0].target = 'Storyboard';
assert.equal(placeTakes(empty, lockedStore, catalog, 'main', 'red').sequence, empty);
const overlayStore = batch(['red', 'blue'], [0, 72]);
overlayStore.snapshots.forEach((s) => (s.target = 'V2'));
const placedOverlays = placeTakes(empty, overlayStore, catalog, 'main');
assert.equal(placedOverlays.sequence.overlays?.length, 2);
assert.equal(placedOverlays.sequence.overlays![0].offset, 3);
assert.equal(placedOverlays.store.jobs[0].status,'inserted');
const third = batch(['green'], [72], placedOverlays.sequence);
third.snapshots[0].target = 'V3';
const incomplete = placeTakes(empty,third,[media('green','video',0.001)],'main','green');
assert.equal(incomplete.sequence,empty,'A result shorter than half a frame must stay in review');
assert.equal(incomplete.store.jobs[0].held,true);
assert.equal(placeTakes(placedOverlays.sequence, third, catalog, 'main').sequence.overlays.at(-1).track,2,'same shot gets a distinct clip above the prior takes');
third.snapshots[0].shotId = 'another-shot-at-72';
const v3 = placeTakes(placedOverlays.sequence, third, catalog, 'main');
assert.deepEqual(v3.sequence.overlays.map(o=>[o.track,o.offset]),[[0,3],[1,0],[2,3]]);
assert.equal(v3.sequence.overlayTrackCount,3);
assert.equal(validateTakeInsertion(third.snapshots[0],third.jobs[0],'main',v3.sequence).target,'V5');
assert.equal(validateTakeInsertion(third.snapshots[0],third.jobs[0],'main',{...empty,trackStates:{V3:{locked:true}}}).target,'V4');
validateStudio({...emptyStudio(),shootingTakes:v3.store},catalog);
const moved = { ...q, clips: [{ ...q.clips[0], offset: 15 }] };
assert.deepEqual(sequenceLayout(placeTakes(moved,batch(['red'],[0],q),catalog,'main').sequence.clips,24).map(x=>x.offset),[0,15]);
assert.equal(placeTakes(empty, batch(['red'], [0]), catalog, 'other').sequence, empty);
const gap = placeTakes(moved, batch(['red'], [120], moved), catalog, 'main').sequence;
assert.deepEqual(
  sequenceLayout(gap.clips, 24).map((x) => x.offset),
  [5, 15],
  'gap insertion uses exact anchor',
);

const queued = batch(['red', 'green', 'blue'], [0, 120, 240]);
queued.jobs = queued.jobs.map((j) => ({
  ...j,
  status: 'submitting',
  outputAssetIds: [],
  updatedAt: new Date().toISOString(),
}));
assert.equal(reconcileTakeJobs(queued.jobs, [], [], 15000)[0].status, 'submitting');
assert.equal(reconcileTakeJobs(queued.jobs, [])[0].status, 'unknown');
const logs = queued.jobs
  .slice(0, 2)
  .map((j) => ({ id: j.requestId, status: 'success', mediaUrl: '/library/' + j.snapshotId }) as GenerationLog);
const linkedOutputs=catalog.map(a=>({...a,source:'generated' as const,generationLogId:'r-'+a.id}));
const resolved = { ...queued, jobs: reconcileTakeJobs(queued.jobs, logs, linkedOutputs.slice(0,2), 15000) };
const finished = placeTakes(empty, resolved, catalog, 'main');
const afterFailure = failSubmission(finished.store, 'r-blue', 'delayed rejection');
assert.deepEqual(
  afterFailure.jobs.map((j) => j.status),
  ['inserted', 'inserted', 'failed'],
);
assert.deepEqual(
  finished.sequence.clips.map((c) => c.assetId),
  ['red', 'green'],
);
assert.equal(failSubmission(afterFailure, 'r-red', 'late'), afterFailure);
assert.equal(transitionTakeJob(afterFailure.jobs[0], 'failed'), afterFailure.jobs[0]);
assert.equal(placeTakes(finished.sequence, afterFailure, catalog, 'main').sequence, finished.sequence);
assert.equal(reconcileTakeJobs(afterFailure.jobs, logs, catalog)[0], afterFailure.jobs[0]);

const four = batch(['cyan', 'blue', 'green', 'red'], [120, 120, 120, 120]);
const delayed = structuredClone(four);
delayed.jobs[3].status = 'pending';
delayed.jobs[3].outputAssetIds = [];
delayed.jobs[1].status = 'failed';
assert.equal(takeNumbers(delayed).get('green'), 2);
assert.equal(takeNumbers(delayed).get('cyan'), 4);
assert.deepEqual(takeNumbers(delayed), takeNumbers(four));
const result = placeTakes(empty, four, catalog, 'main');
const original = result.sequence.clips[0];
assert.equal(result.sequence.clips.length, 1);
assert.equal(result.sequence.overlays.length,3);
assert.deepEqual(result.sequence.overlays.map(c=>[c.assetId,c.offset,c.track]),[['green',5,0],['blue',5,1],['cyan',5,2]]);
assert.equal(new Set(result.store.jobs.map(j=>j.insertedClipIds[0])).size,4);
assert.ok(result.store.jobs.every(j=>[original,...result.sequence.overlays].some(c=>c.id===j.insertedClipIds[0]&&c.assetId===j.outputAssetIds[0])));
assert.equal(original.offset, 5);
assert.equal(original.assetId, 'red');
assert.equal(timelineTotalDuration(result.sequence), 10);
const stack = original.takeStack!;
const fractional = media('fractional', 'video', 5.016);
const fractionalClip = placeTakes(empty, batch(['fractional'], [0]), [fractional], 'main').sequence.clips[0];
assert.equal(availableFrames(fractionalClip.takeStack!, 5.016), 120);
assert.equal(availableFrames(fractionalClip.takeStack!, 5), 119);
for (const speed of [0.1, 0.25, 1, 2, 8]) {
  const q = { ...empty, fps: 60 as const, clips: [{ ...fractionalClip, speed }] };
  const resolved = compSequence(q);
  validateStudio({ ...emptyStudio(), sequence: resolved }, [fractional]);
  assert.equal(timelineTotalDuration(q), timelineTotalDuration(resolved));
  assert.ok(resolved.clips[0].end <= 5.016);
}
const withTransition: ProductionSequence = {
  ...empty,
  clips: [
    { ...original, offset: 0, takeStack: swipe(stack, 'green', 'green', 120, 0, 90) },
    { ...q.clips[0], transitionIn: { type: 'crossfade', duration: 1 } },
  ],
};
assert.equal(crossesTakeCut(withTransition), false);
assert.equal(sequenceLayout(compSequence(withTransition).clips, 24).at(-1)!.offset, 4);
assert.equal(
  crossesTakeCut({
    ...withTransition,
    clips: [{ ...original, takeStack: swipe(stack, 'green', 'green', 120, 0, 110) }, withTransition.clips[1]],
  }),
  true,
);
const alt = swipe(stack, 'green', 'green', 120, 24, 96);
const savedAlt = structuredClone(alt);
const duplicate = { ...alt, active: '2', comps: [...alt.comps, { id: '2', segments: activeComp(alt).segments }] };
const extended = swipe(duplicate, 'green', 'green', 120, 96, 110);
assert.equal(activeComp(extended).segments[1].endFrame, 110);
assert.deepEqual(extended.comps[0], activeComp(savedAlt), 'merging adjacent swipes mutated the original comp');
assert.deepEqual(alt, savedAlt, 'merging adjacent swipes mutated history');
const sub = swipe(alt, 'blue', 'blue', 120, 48, 72);
assert.deepEqual(
  activeComp(sub).segments.map((x) => [x.assetId, x.startFrame, x.sourceInFrame, x.endFrame]),
  [
    ['red', 0, 0, 24],
    ['green', 24, 24, 48],
    ['blue', 48, 48, 72],
    ['green', 72, 72, 96],
    ['red', 96, 96, 120],
  ],
);
assert.equal(activeComp(stack).segments.length, 1);
const short = swipe(stack, 'short', 'short', 48, 0, 120);
assert.equal(activeComp(short).segments[1].startFrame, 48);
assert.equal(activeComp(moveCut(short, 1, 75)).segments[0].endFrame, 48);
assert.equal(activeComp(moveCut(short, 1, 24)).segments[1].sourceInFrame, 24);
assert.equal(swipe(short, 'short', 'short', 48, 55, 70), short);
const clip = { ...original, takeStack: sub, start: 1, end: 4, offset: 0, scale: 1.2, flipX: true, volume: 0.7 };
const edited = { ...empty, clips: [clip] };
const playback = compSequence(edited);
assert.equal(timelineTotalDuration(playback), 3);
assert.equal(playback.clips.length, 3);
assert.ok(playback.clips.every((c) => c.scale === 1.2 && c.flipX && c.volume === 0.7));
assert.equal(compSequence(playback), playback);
assert.notEqual(
  previewRecipeSignature(playback),
  previewRecipeSignature(compSequence({ ...edited, clips: [original] })),
);
assert.deepEqual(
  JSON.parse(realtimeMix(playback, catalog).stems).map((s: any) => s.url),
  ['/library/green', '/library/blue', '/library/green'],
);
const v2 = compSequence({ ...empty, overlays: [{ ...clip, offset: 4, opacity: 0.75, track: 0 }] });
assert.deepEqual(
  v2.overlays!.map((c) => c.offset),
  [4, 5, 6],
);
assert.equal(v2.overlays![1].opacity, 0.75);
const pieces = splitSequence(edited.clips, 1.5, 24);
assert.equal(pieces[1].takeStack?.shotId, stack.shotId);
pieces[1] = { ...pieces[1], takeStack: short };
assert.equal(pieces[0].takeStack, sub);
assert.equal(timelineTotalDuration(compSequence({ ...empty, clips: pieces })), 3);
const clone = duplicateSequence({ ...emptyStudio(), sequence: edited }, 'main', 'clone', 'Copy');
assert.deepEqual(clone.sequence.clips[0].takeStack, sub);
assert.notEqual(clone.sequence.clips[0].takeStack, sub);
for (const fps of [23.976, 24, 25, 30, 60] as const)
  for (const speed of [0.25, 0.5, 0.7, 1, 1.5, 2, 3, 4]) {
    const seq: ProductionSequence = {
      ...empty,
      fps,
      clips: [{ ...clip, start: 0.125, end: 4.67, speed, motion: 'zoom-in' }],
    };
    const seqOut = compSequence(seq);
    validateStudio({ ...emptyStudio(), sequence: seqOut }, catalog);
    const count = Math.round(timelineTotalDuration(seq) * fps);
    assert.equal(Math.round(timelineTotalDuration(seqOut) * fps), count, 'speed drift ' + fps + ' / ' + speed);
    for (let f = 0; f < count; f++) {
      const sample = sequenceFrameAt(seqOut.clips, f / fps, fps)!;
      const t = 0.125 + (f * speed) / fps;
      const expected = activeComp(sub).segments.find((s) => s.endFrame > t * 24 + 1e-6)!;
      assert.equal(sample.clip.assetId, expected.assetId, 'wrong frame ' + f + ' at ' + fps + ' / ' + speed);
      assert.ok(Math.abs(sample.sourceTime - t) < 0.00001);
      const scale = clipTransformAt(sample.clip, f / fps - sample.offset, clipDuration(sample.clip, fps)).scale;
      assert.ok(Math.abs(scale - 1.2 * (1 + (0.18 * f) / count)) < 0.011);
    }
  }
const invalid = structuredClone(edited);
invalid.clips[0].takeStack!.comps[0].segments[0].startFrame = 1;
assert.throws(() => validateStudio({ ...emptyStudio(), sequence: invalid }, catalog));
const many = batch(
  Array.from({ length: 124 }, (_, i) => 'take' + i),
  Array.from({ length: 124 }, () => 0),
);
const migrated = migrateTakes(undefined, many, 'p');
assert.equal(migrated.snapshots.length, 124);
assert.equal(migrateTakes(migrated, many, 'p'), migrated);
assert.equal(migrateTakes(undefined, many, 'other').jobs.length, 0);
validateStudio({ ...emptyStudio(), shootingTakes: JSON.parse(JSON.stringify(migrated)) }, catalog);
assert.equal(placeTakes(empty, migrated, catalog, 'main').sequence, empty);

const refs = [
  media('anna', 'image'),
  media('voice', 'audio', 10),
  media('motion', 'video', 10),
  media('later', 'image'),
];
const plan: ShootingPlan = {
  ...emptyPlan(24),
  tracks: refs.map((a, i) => ({
    id: 'track' + i,
    label: a.id,
    role: i === 0 ? 'Character' : i === 1 ? 'Sound' : 'Motion',
    color: '#2dd4bf',
    solo: false,
    locked: false,
    mute: false,
    regions: [
      {
        id: 'region' + i,
        kind: 'media',
        inFrame: i === 3 ? 260 : 0,
        outFrame: i === 3 ? 380 : 120,
        assetIds: [a.id],
        sourceIn: i === 1 || i === 2 ? 1 : 0,
        ...(i === 1 || i === 2 ? { sourceDuration: 10 } : {}),
        usage: i === 1 ? 'preview' : 'reference',
      },
    ],
  })),
};
const config = {
  directionText: 'waves',
  modelId: 'happywan/video-prime',
  resolution: '720P',
  spanSec: 5,
  sceneRules: { noMusic: true },
};
const compiled = compileShootingPlan({
  plan,
  assets: refs,
  sequenceId: 'main',
  requestRange: [0, 120],
  ratio: '16:9',
  ...config,
});
assert.notEqual(compiled.status, 'blocked', JSON.stringify(compiled.issues));
const frozen = createTakeFromPlan({
  plan: compiled,
  projectId: 'p',
  target: 'V1',
  requestId: 'test',
  directionText: 'waves',
}).snapshot;
const parameters = snapshotParameters(
  { image_input: [refs[0].url], api_key: 'secret', resolution: '720P', bad: 'https://example.invalid/?private=secret' },
  compiled,
);
assert.deepEqual(parameters.image_input, [{ assetId: 'anna' }]);
assert.ok(!JSON.stringify(parameters).includes('secret'));
frozen.shotId = 'shot';
frozen.bundle = {
  plan: bundlePlan(plan, [0, 120], config),
  director: config,
  compiled: compiled.compiledPrompt,
  parameters,
  ratio: '16:9',
};
assert.equal(sameRequest(frozen, 'shot', compiled, '720P', '16:9', compiled.compiledPrompt, parameters), true);
assert.equal(sameRequest(frozen, 'shot', compiled, '1080P', '16:9', compiled.compiledPrompt, parameters), false);
const branch = forkBundle(frozen, 'copy');
const newShot = independentShot(frozen, 'second', 7);
assert.notEqual(newShot.shotId, frozen.shotId);
assert.equal(newShot.anchorFrame, 168);
assert.equal(newShot.plan.tracks[0].regions[0].inFrame, 168);
assert.equal(frozen.bundle.plan.tracks[0].regions[0].inFrame, 0);
const bin = { ...empty, clips: [{ ...original, takeStack: undefined, start: 1, end: 3 }] };
const manual = linkTakeClips(
  empty,
  bin,
  { snapshots: [frozen], jobs: [{ ...job, snapshotId: frozen.snapshotId }] },
  catalog,
);
assert.equal(manual.clips[0].takeStack!.shotId, frozen.shotId);
assert.equal(manual.clips[0].takeStack!.frames, 120);
assert.equal(manual.clips[0].start, 1);
assert.equal(
  linkTakeClips(bin, bin, { snapshots: [frozen], jobs: [{ ...job, snapshotId: frozen.snapshotId }] }, catalog),
  bin,
);
branch.plan.directorState!.directionText = 'new';
assert.equal(frozen.bundle.plan.directorState?.directionText, 'waves');
assert.equal(branch.plan.tracks.length, 3);
assert.equal(frozen.manifest.find((m) => m.assetId === 'voice')!.status, 'preview-only');
assert.deepEqual(missingInputs(branch.plan, refs.slice(1)), ['anna']);
const relinked = relinkInput(branch.plan, 'anna', refs[3]);
assert.deepEqual(missingInputs(relinked, refs.slice(1)), []);
const frameSetup = bundlePlan(emptyPlan(24), [0, 120], {
  firstFrameAssetId: 'anna',
  lastFrameAssetId: 'later',
  excludedIds: ['anna'],
});
assert.deepEqual(missingInputs(frameSetup, []), ['anna', 'later']);
const alternate = media('replacement', 'image');
const changed = relinkInput(frameSetup, 'anna', alternate);
assert.equal(changed.directorState?.firstFrameAssetId, 'replacement');
assert.deepEqual(changed.directorState?.excludedIds, ['replacement']);
assert.deepEqual(missingInputs(changed, [alternate]), ['later']);
assert.equal(frameSetup.directorState?.firstFrameAssetId, 'anna');
const enough = media('shorter', 'video', 6);
const tooShort = media('shorter', 'video', 5);
assert.ok(validPlan(relinkInput(branch.plan, 'motion', enough), 24, [enough], true));
assert.ok(!validPlan(relinkInput(branch.plan, 'motion', tooShort), 24, [tooShort], true));
const history = putVersion({ snapshots: [frozen], jobs: [] }, branch);
const used = bundleAssetIds({ ...emptyStudio(), shootingTakes: history });
assert.deepEqual([...used].sort(), ['anna', 'motion', 'voice']);
validateStudio({ ...emptyStudio(), shootingTakes: history }, refs.slice(1));
console.log(
  'ST01–06: placement, concurrent completion, late failure, migration, versions, trims, cuts, speed, audio, reference identity passed.',
);
