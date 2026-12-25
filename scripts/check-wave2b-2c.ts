import assert from 'node:assert/strict';
import { emptyStudio } from '../src/models/assets';
import { parseCubeLut } from '../src/models/cubeLut';
import { previewRecipeSignature, sequencePreviewProtocol } from '../src/models/sequencePreview';
import {
  applyClipSpeedWithRipple,
  clipMotionTransformAt,
  rippleTrimClipAtPlayhead,
} from '../src/models/sequence';
import { insertExtendedClipAfter } from '../src/models/clipExtend';
import { audioFadeLimit } from '../src/components/AudioFades';
import { reconcileTakeJobs, type TakeJobRecord } from '../src/models/shootingTakes';
import type { ProductionAsset } from '../src/models/assets';

// 1. Identity 1D & 3D .cube LUTs must yield zero color bias (0 exposure/contrast/sat/temp/tint)
const id1d = [
  'TITLE "Identity 1D"',
  'LUT_1D_SIZE 5',
  '0.0 0.0 0.0',
  '0.25 0.25 0.25',
  '0.5 0.5 0.5',
  '0.75 0.75 0.75',
  '1.0 1.0 1.0',
].join('\n');
const parsed1d = parseCubeLut(id1d);
assert.equal(parsed1d.previewColor.exposure, 0);
assert.equal(parsed1d.previewColor.contrast, 0);
assert.equal(parsed1d.previewColor.saturation, 0);
assert.equal(parsed1d.previewColor.temperature, 0);
assert.equal(parsed1d.previewColor.tint, 0);

const id3d2x2 = [
  'TITLE "Identity 2x2x2"',
  'LUT_3D_SIZE 2',
  '0 0 0',
  '1 0 0',
  '0 1 0',
  '1 1 0',
  '0 0 1',
  '1 0 1',
  '0 1 1',
  '1 1 1',
].join('\n');
const parsed3d = parseCubeLut(id3d2x2);
assert.equal(parsed3d.previewColor.exposure, 0);
assert.equal(parsed3d.previewColor.contrast, 0);
assert.equal(parsed3d.previewColor.saturation, 0);
assert.equal(parsed3d.previewColor.temperature, 0);
assert.equal(parsed3d.previewColor.tint, 0);
console.log('Wave2B: Identity 1D & 2x2x2 3D .cube LUT zero-bias math passed.');

// 2. previewRecipeSignature invalidates when sequence.adjustments changes (protocol bumped to 13)
assert.ok(sequencePreviewProtocol >= 13);
const baseSeq = {
  ...emptyStudio().sequence,
  clips: [{ id: 'c1', assetId: 'a1', start: 0, end: 5, volume: 1 }],
};
const withAdj = {
  ...baseSeq,
  adjustments: [
    { id: 'adj1', name: 'Warm', offset: 1, duration: 2, opacity: 1, color: { temperature: 25 } },
  ],
};
assert.notEqual(
  previewRecipeSignature(baseSeq),
  previewRecipeSignature(withAdj),
  'Adding an Adjustment Layer must invalidate previewRecipeSignature',
);
console.log('Wave2B: Adjustment Layer previewRecipeSignature invalidation passed.');

// 3. Browser clipMotionTransformAt matches Native & Export direction and scale (1.18x zoom, 1.16x pan, pan-left -8->+8)
const motionClip = { id: 'm1', assetId: 'a1', start: 0, end: 4, volume: 1, motion: 'pan-left' as const };
const panStart = clipMotionTransformAt(motionClip, 0, 4);
const panEnd = clipMotionTransformAt(motionClip, 4, 4);
assert.equal(panStart.scale, 1.16);
assert.equal(panStart.x, -8);
assert.equal(panEnd.x, 8);
const zoomEnd = clipMotionTransformAt({ ...motionClip, motion: 'zoom-in' }, 4, 4);
assert.equal(zoomEnd.scale, 1.18);
console.log('Wave2B: Browser motion presets parity (zoom 1.18x, pan-left -8%->+8%) passed.');

// 4. Track-level Lock key A1 (1-indexed) protects A1 BGM during speed-ripple & clip extend
const lockSeq = {
  ...emptyStudio().sequence,
  fps: 24 as const,
  clips: [
    { id: 'c1', assetId: 'v1', start: 0, end: 4, volume: 1 },
    { id: 'c2', assetId: 'v2', start: 0, end: 4, volume: 1 },
  ],
  audio: [
    { id: 'bgm', assetId: 'a1', start: 0, end: 10, offset: 4, track: 0, muted: false, volume: 1 },
    { id: 'sfx', assetId: 'a2', start: 0, end: 2, offset: 4, track: 1, muted: false, volume: 1 },
  ],
  trackStates: { A1: { locked: true } },
};
const sped = applyClipSpeedWithRipple(lockSeq, 'c1', 0.5, true);
assert.equal(sped.sequence.audio.find((a) => a.id === 'bgm')?.offset, 4, 'Locked A1 must NOT shift on speed ripple');
assert.equal(sped.sequence.audio.find((a) => a.id === 'sfx')?.offset, 8, 'Unlocked A2 must shift on speed ripple');

const extAsset: ProductionAsset = {
  id: 'v3', name: 'Ext', kind: 'video', role: 'video', source: 'generated', tags: [], url: '/library/v3.mp4', createdAt: '', metadata: { duration: 3 },
};
const extended = insertExtendedClipAfter(lockSeq, 'c1', extAsset, { durationSec: 3, ripple: true });
assert.equal(extended.sequence.audio.find((a) => a.id === 'bgm')?.offset, 4, 'Locked A1 must NOT shift on extend clip');
assert.equal(extended.sequence.audio.find((a) => a.id === 'sfx')?.offset, 7, 'Unlocked A2 must shift on extend clip');
console.log('Wave2C: A1 Track-level Lock (1-indexed) in speed-ripple & clip-extend passed.');

// 5. Q (Head Ripple Trim) shifts overlays/audio inside the retained half of the trimmed clip in sync
const qSeq = {
  ...emptyStudio().sequence,
  fps: 24 as const,
  clips: [{ id: 'c1', assetId: 'v1', start: 0, end: 6, volume: 1 }],
  overlays: [{ id: 'ov1', assetId: 'v2', start: 0, end: 2, offset: 3, track: 0, volume: 0 }],
  audio: [{ id: 'au1', assetId: 'a1', start: 0, end: 2, offset: 3, track: 0, muted: false, volume: 1 }],
};
const trimmedQ = rippleTrimClipAtPlayhead(qSeq, 2, 'head');
assert.equal(trimmedQ.ok, true);
assert.equal(trimmedQ.sequence.overlays?.[0].offset, 1, 'Overlay inside retained half must shift left by 2s');
assert.equal(trimmedQ.sequence.audio[0].offset, 1, 'Audio inside retained half must shift left by 2s');
console.log('Wave2C: Q head ripple trim sync for overlays/audio inside retained clip passed.');

// 6. AudioFades audioFadeLimit respects clip.speed
const fastAudio = { id: 'a1', assetId: 'au1', start: 0, end: 4, offset: 0, muted: false, volume: 1, speed: 2 };
assert.equal(audioFadeLimit(fastAudio), 2, '4s source at 2x speed has 2s timeline span max fade');
console.log('Wave2C: AudioFades speed-aware duration limit passed.');

// 7. reconcileTakeJobs submitting grace window prevents immediate unknown flip
const nowIso = new Date().toISOString();
const freshJob: TakeJobRecord = {
  snapshotId: 'snap-1',
  requestId: 'req-1',
  status: 'submitting',
  outputAssetIds: [],
  insertedClipIds: [],
  updatedAt: nowIso,
};
const withinGrace = reconcileTakeJobs([freshJob], [], [], 15_000);
assert.equal(withinGrace[0].status, 'submitting', 'Fresh submitting job within grace window must stay submitting');
const noGrace = reconcileTakeJobs([freshJob], [], [], 0);
assert.equal(noGrace[0].status, 'unknown', 'Zero grace window still reconciles orphan submitting to unknown');
console.log('Wave2C: reconcileTakeJobs submitting grace window passed.');
