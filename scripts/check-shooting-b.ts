// B1-B4 Shooting Mode contract, compiler, and TakeSnapshot/recovery tests (100% mock, 0 credits).
import assert from 'node:assert/strict';
import type { ProductionAsset, ProductionSequence } from '../src/models/assets';
import type { GenerationLog } from '../src/types';
import { emptyPlan, type ShootingPlan } from '../src/models/shooting';
import { getShootingCapability, listShootingCapabilities } from '../src/models/shootingModels';
import { shotDisplayName } from '../src/models/editorLabels';
import { previewBinding, shotInputs } from '../src/models/shotInputs';
import { compileShootingPlan } from '../src/models/shootingCompiler';
import {
  compileRetakeFromSnapshot,
  createTakeFromPlan,
  reconcileTakeJobs,
  transitionTakeJob,
  validateTakeInsertion,
} from '../src/models/shootingTakes';

function makeAsset(id: string, kind: 'image' | 'video' | 'audio', duration?: number, bytes = 100_000): ProductionAsset {
  return {
    id,
    name: `${id}.${kind === 'image' ? 'png' : kind === 'video' ? 'mp4' : 'wav'}`,
    kind,
    role: kind === 'image' ? 'character' : kind === 'video' ? 'video' : 'music',
    tags: [],
    source: 'imported',
    createdAt: '2026-12-24T00:00:00Z',
    url: `/library/${id}.${kind === 'image' ? 'png' : kind === 'video' ? 'mp4' : 'wav'}`,
    metadata: { ...(duration !== undefined ? { duration } : {}), bytes },
  };
}

// --- B1: Capability Matrix & Boundary Enforcement ---
assert.ok(listShootingCapabilities('video').length >= 5);
assert.ok(listShootingCapabilities('image').length >= 1);
assert.equal(getShootingCapability('happywan/video-prime')?.maxImages, 50);
assert.equal(getShootingCapability('wan/3-0-video')?.maxImages, 10);
assert.equal(getShootingCapability('nano-banana-2.1')?.maxImages, 10);

// 11 images on Wan 3.0 -> blocked (never silently truncated!)
const imgAssets = Array.from({ length: 12 }, (_, i) => makeAsset(`img${i + 1}`, 'image'));
const elevenPlan: ShootingPlan = {
  ...emptyPlan(30),
  tracks: [
    {
      id: 't-imgs',
      label: 'Cast',
      role: 'Character',
      color: '#2dd4bf',
      mute: false,
      solo: false,
      locked: false,
      regions: [{ id: 'r1', inFrame: 0, outFrame: 300, kind: 'media', assetIds: imgAssets.slice(0, 11).map((a) => a.id), sourceIn: 0, usage: 'reference' }],
    },
  ],
};
const wanBlocked = compileShootingPlan({
  plan: elevenPlan,
  assets: imgAssets,
  sequenceId: 'seq-main',
  ratio: '16:9',
  resolution: '1080p',
  requestRange: [0, 150],
  modelId: 'wan/3-0-video',
});
assert.equal(wanBlocked.status, 'blocked');
assert.ok(wanBlocked.issues.some((i) => i.code === 'MAX_IMAGES_EXCEEDED'));

// Excluding 1 image unblocks Wan 3.0 without modifying the plan!
const wanUnblocked = compileShootingPlan({
  plan: elevenPlan,
  assets: imgAssets,
  sequenceId: 'seq-main',
  ratio: '16:9',
  resolution: '1080p',
  requestRange: [0, 150],
  modelId: 'wan/3-0-video',
  excludedAssetIds: ['img11'],
});
assert.notEqual(wanUnblocked.status, 'blocked');
assert.equal((wanUnblocked.payload.reference_image_urls as string[]).length, 10);

// Switching same 11-image plan to HappyWan Prime -> ready immediately (limit 50)
const hwReady = compileShootingPlan({
  plan: elevenPlan,
  assets: imgAssets,
  sequenceId: 'seq-main',
  ratio: '16:9',
  resolution: '1080p',
  requestRange: [0, 150],
  modelId: 'happywan/video-prime',
});
assert.equal(hwReady.status, 'ready');
assert.equal((hwReady.payload.reference_image_urls as string[]).length, 11);

// PixVerse V7 uses @Image1 tag syntax
const pixPlan = compileShootingPlan({
  plan: elevenPlan,
  assets: imgAssets,
  sequenceId: 'seq-main',
  ratio: '16:9',
  resolution: '1080p',
  requestRange: [0, 150],
  modelId: 'pixverse/v7-fusion',
});
assert.ok(pixPlan.compiledPrompt.includes('@Image1'));

// --- B2: PRD 5-Minute Restaurant Scene [3540, 3690) at 30 fps ---
const anna = makeAsset('anna', 'image');
const david = makeAsset('david', 'image');
const mary = makeAsset('mary', 'image');
const locA = makeAsset('locA', 'image');
const locB = makeAsset('locB', 'image');
const guide = makeAsset('guide', 'video', 10);
const music = makeAsset('music', 'audio', 300);
const sceneAssets = [anna, david, mary, locA, locB, guide, music];

const prdPlan: ShootingPlan = {
  version: 1,
  fps: 30,
  durationFrames: 300 * 30,
  defaults: { lensMm: 50, lighting: 'warm restaurant tungsten' },
  tracks: [
    { id: 'tr-anna', label: 'Anna', role: 'Character', subjectId: 'anna', color: '#2dd4bf', mute: false, solo: false, locked: false,
      regions: [{ id: 'r-anna', inFrame: 0, outFrame: 9000, kind: 'media', assetIds: ['anna'], sourceIn: 0, usage: 'reference' }] },
    { id: 'tr-david', label: 'David', role: 'Character', subjectId: 'david', color: '#c4b5fd', mute: false, solo: false, locked: false,
      regions: [{ id: 'r-david', inFrame: 900, outFrame: 3600, kind: 'media', assetIds: ['david'], sourceIn: 0, usage: 'reference' }] },
    { id: 'tr-mary', label: 'Mary', role: 'Character', subjectId: 'mary', color: '#fbbf24', mute: false, solo: false, locked: false,
      regions: [{ id: 'r-mary', inFrame: 3600, outFrame: 7200, kind: 'media', assetIds: ['mary'], sourceIn: 0, usage: 'reference' }] },
    { id: 'tr-loc', label: 'Location', role: 'Location', color: '#7dd3fc', mute: false, solo: false, locked: false,
      regions: [
        { id: 'r-locA', inFrame: 0, outFrame: 3600, kind: 'media', assetIds: ['locA'], sourceIn: 0, usage: 'reference' },
        { id: 'r-locB', inFrame: 3600, outFrame: 7200, kind: 'media', assetIds: ['locB'], sourceIn: 0, usage: 'reference' },
      ] },
    { id: 'tr-cam', label: 'Camera', role: 'Camera', color: '#fda4af', mute: false, solo: false, locked: false,
      regions: [{ id: 'r-85', inFrame: 3600, outFrame: 3900, kind: 'settings', values: { lensMm: 85 } }] },
    { id: 'tr-guide', label: 'Motion Guide', role: 'Motion', color: '#2dd4bf', mute: false, solo: false, locked: false,
      regions: [{ id: 'r-guide', inFrame: 3450, outFrame: 3750, kind: 'media', assetIds: ['guide'], sourceIn: 0, sourceDuration: 10, usage: 'reference' }] },
    { id: 'tr-music', label: 'Music Guide', role: 'Sound', color: '#c4b5fd', mute: false, solo: false, locked: false,
      regions: [{ id: 'r-music', inFrame: 0, outFrame: 9000, kind: 'media', assetIds: ['music'], sourceIn: 0, sourceDuration: 300, usage: 'preview' }] },
  ],
};

const prdCompiled = compileShootingPlan({
  plan: prdPlan,
  assets: sceneAssets,
  sequenceId: 'seq-restaurant',
  ratio: '16:9',
  resolution: '1080p',
  requestRange: [3540, 3690],
  modelId: 'happywan/video-prime',
  directionText: 'Anna looks up as Mary enters the booth.',
});
assert.equal(prdCompiled.segments.length, 2);
assert.deepEqual(prdCompiled.segments[0].people, ['anna', 'david']);
assert.deepEqual(prdCompiled.segments[1].people, ['anna', 'mary']);
assert.equal(prdCompiled.segments[0].settings.lensMm, 50);
assert.equal(prdCompiled.segments[1].settings.lensMm, 85);
assert.ok(prdCompiled.warnings.includes('SUBJECT_CHANGE'));
assert.ok(prdCompiled.warnings.includes('LENS_CHANGE'));
// Preview-only music guide must NOT be included in provider audio payload!
assert.equal(prdCompiled.payload.reference_audio_urls, undefined);
const musicEntry = prdCompiled.manifest.find((m) => m.assetId === 'music');
assert.equal(musicEntry?.status, 'preview-only');
// Image route (Nano Banana 2.1) at 02:01 (frame 3630) omits video guide cleanly
const stillCompiled = compileShootingPlan({
  plan: prdPlan,
  assets: sceneAssets,
  sequenceId: 'seq-restaurant',
  ratio: '16:9',
  resolution: '1080p',
  requestRange: [3630, 3631],
  modelId: 'nano-banana-2.1',
});
assert.equal(stillCompiled.status, 'ready');
assert.equal(stillCompiled.payload.workflow, 'image-to-image');
assert.equal(stillCompiled.manifest.find((m) => m.assetId === 'guide')?.status, 'omitted');

// --- B3: Immutable TakeSnapshot, Reload Recovery, Duplicate Guard & Retake Diff ---
assert.throws(() => createTakeFromPlan({ plan: wanBlocked, projectId: 'p1', directionText: '', target: 'V1', requestId: 'req-blocked' }));

const { snapshot, job } = createTakeFromPlan({
  plan: prdCompiled,
  projectId: 'p1',
  directionText: 'Anna looks up as Mary enters the booth.',
  target: 'V1',
  requestId: 'req-001',
});
// Ensure no URLs leaked into immutable snapshot manifest
assert.equal('url' in snapshot.manifest[0], false);

const submitting = transitionTakeJob(job, 'submitting');
// Missing server ack -> unknown (never auto-retries)
assert.equal(reconcileTakeJobs([submitting], [])[0].status, 'unknown');

// Delayed server completion -> ready
const fakeLogs: GenerationLog[] = [
  {
    id: 'log-1',
    timestamp: '2026-12-24T00:00:00Z',
    modelId: 'happywan/video-prime',
    modelName: 'HappyWan Video Prime',
    provider: 'Kie',
    prompt: snapshot.compiledPrompt,
    status: 'success',
    type: 'video',
    mediaUrl: '/library/take1.mp4',
    settingsSnapshot: { requestId: 'req-001' },
    finalCost: { usd: null, credits: 25, kind: 'actual', source: 'mock' },
  },
];
const reconciled = reconcileTakeJobs([submitting], fakeLogs)[0];
assert.equal(reconciled.status, 'ready');
assert.equal(reconciled.actualCredits, 25);

// Validate insertion checks sequence identity & track lock
const dummySeq: ProductionSequence = { fps: 30, ratio: '16:9', resolution: '1080p', clips: [], audio: [], trackStates: { V1: { locked: true } } };
assert.equal(validateTakeInsertion(snapshot, reconciled, 'other-seq', dummySeq).ok, false);
assert.equal(validateTakeInsertion(snapshot, reconciled, 'seq-restaurant', dummySeq).target, 'V2');
assert.equal(validateTakeInsertion(snapshot, reconciled, 'seq-restaurant', { ...dummySeq, trackStates: {} }).ok, true);

// Duplicate poll after insertion must NOT downgrade status or allow double-insert
const inserted = transitionTakeJob(reconciled, 'inserted', { insertedClipIds: ['clip-1'] });
assert.equal(transitionTakeJob(inserted, 'ready').status, 'inserted');
assert.equal(reconcileTakeJobs([inserted], fakeLogs)[0].status, 'inserted');

// Retake: changes ONLY direction text, manifest 100% identical!
const retake = compileRetakeFromSnapshot({
  parent: snapshot,
  newDirectionText: 'Anna hesitates before smiling at Mary.',
  compileInput: { plan: prdPlan, assets: sceneAssets, sequenceId: 'seq-restaurant', ratio: '16:9', resolution: '1080p' },
});
assert.equal(retake.diff.directionChanged, true);
assert.equal(retake.diff.manifestUnchanged, true);
assert.ok(retake.diff.promptAfter.includes('Anna hesitates before smiling at Mary.'));


// The director must report the submitted slots, even if the same source is
// present several times for preview or the note uses only a short track name.
{
  const preview = {...musicEntry!, trackLabels:['Animatic · Blockout'], sourceIn:0, sourceOut:3.792};
  const otherTrim = {...preview, sourceIn:3.792, sourceOut:3.833};
  const sent = prdCompiled.manifest.find(m=>m.status==='included' && m.kind==='image')!;
  const still = {...sent, trackLabels:['Photograph']};
  const slots = [preview, still, otherTrim];
  const before = JSON.stringify(slots);
  const result = shotInputs(slots, 'Use @Animatic and @Photograph. @animatic, @Untitled', []);
  assert.deepEqual(result.counts, {image:1, video:0, audio:0});
  assert.deepEqual(result.skipped, ['@Animatic']);
  assert.deepEqual(result.unused, [preview,otherTrim]);
  assert.deepEqual(result.included,[still]);
  assert.equal(JSON.stringify(slots), before);
  assert.deepEqual(shotInputs(slots,'mail@Animatic.org / @Animatics / @animatic_test',[]).skipped,[]);
  assert.deepEqual(shotInputs(slots,'@Animatic_·_Blockout',[]).skipped,['@Animatic_·_Blockout']);
  assert.deepEqual(shotInputs(slots,'@กล้อง @กล้องสอง @Group_A', ['กล้อง','Group A']).skipped,['@กล้อง','@Group_A']);
  assert.deepEqual(shotInputs([...slots,{...still,trackLabels:preview.trackLabels}], '@Animatic', []).skipped,[]);
  assert.deepEqual(shotInputs([{...still,status:'excluded'}], '@Photograph', []).skipped,['@Photograph']);
  assert.deepEqual(shotInputs([{...still,status:'omitted'}], '@Photograph', []).skipped,['@Photograph']);
  const track = {...prdPlan.tracks.find(t=>t.regions.some(r=>r.id==='r-music'))!,label:preview.trackLabels[0]};
  const first={track,region:track.regions[0],sourceIn:0,sourceOut:91/24};
  const last={track,region:{...first.region,id:'tail',inFrame:91},sourceIn:91/24,sourceOut:92/24};
  assert.equal(previewBinding(otherTrim,[first,last],0),last);
  assert.equal(previewBinding(preview,[first,last],91),first);
  assert.equal(previewBinding(still,[first],0),undefined);
  assert.equal(shotDisplayName('Scene 01 · 01 · Shot 01 · Start'),'Shot 01 · Start');
  assert.equal(shotDisplayName('ฉาก 12 · ช็อต 3 · จบ'),'ช็อต 3 · จบ');
  assert.equal(shotDisplayName('Scene 01 · Artist edit'),'Scene 01 · Artist edit');
  assert.equal(shotDisplayName('Original Timeline'),'Original Timeline');
}
console.log('Shooting Phase B (B1 capability matrix, B2 compiler & PRD scene, B3 TakeSnapshot/recovery/retake) passed.');
