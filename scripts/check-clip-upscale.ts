// Verifies 2K (1440p) / 4K (2160p) resolution support, non-destructive per-clip
// upscale review/approve/rollback/reapply, validation, and low-res export warnings.
import assert from 'node:assert/strict';
import {
  approveClipUpscale,
  discardClipUpscale,
  findLowResolutionClips,
  reapplyClipUpscale,
  resolutionHeight,
  resolutionLabel,
  revertClipUpscale,
  stageClipUpscaleReview,
} from '../src/models/clipUpscale';
import { validateStudio } from '../src/models/production';
import { emptyStudio, type ProductionAsset, type ProductionSequence } from '../src/models/assets';

const assets: ProductionAsset[] = [
  { id: 'v480', name: 'shot1-480p.mp4', kind: 'video', role: 'video', tags: [], source: 'generated', createdAt: '2026-12-24T00:00:00Z', url: '/library/v480.mp4', metadata: { duration: 10, width: 854, height: 480, fps: 24, bytes: 1000 } },
  { id: 'v4k', name: 'shot1-4k.mp4', kind: 'video', role: 'video', tags: [], source: 'generated', createdAt: '2026-12-24T00:00:00Z', url: '/library/v4k.mp4', metadata: { duration: 10, width: 3840, height: 2160, fps: 24, bytes: 8000 } },
  { id: 'v2k', name: 'shot2-2k.mp4', kind: 'video', role: 'video', tags: [], source: 'imported', createdAt: '2026-12-24T00:00:00Z', url: '/library/v2k.mp4', metadata: { duration: 8, width: 2560, height: 1440, fps: 24, bytes: 4000 } },
];

assert.equal(resolutionHeight('1440p'), 1440);
assert.equal(resolutionHeight('2160p'), 2160);
assert.equal(resolutionLabel('1440p'), '2K');
assert.equal(resolutionLabel('2160p'), '4K');

let seq: ProductionSequence = {
  fps: 24,
  ratio: '16:9',
  resolution: '2160p',
  clips: [
    { id: 'c1', assetId: 'v480', start: 1, end: 5, volume: 0.8, fadeIn: 0.5, scale: 1.1, color: { exposure: 5 } },
    { id: 'c2', assetId: 'v4k', start: 0, end: 4, volume: 1 },
  ],
  overlays: [
    { id: 'ov1', assetId: 'v2k', start: 0, end: 3, offset: 1, volume: 0, track: 0, opacity: 0.9 },
  ],
  audio: [],
};

// 1. Export warning detects 480p and 2K clips when exporting at 4K (2160p), skipping already-4K c2.
const low4k = findLowResolutionClips(seq, assets, '2160p');
assert.deepEqual(low4k.map((x) => x.clipId), ['c1', 'ov1']);

// When exporting at 2K (1440p), only 480p c1 is flagged (2K ov1 and 4K c2 are fine).
const low2k = findLowResolutionClips(seq, assets, '1440p');
assert.deepEqual(low2k.map((x) => x.clipId), ['c1']);

// 2. Stage pending upscale review without replacing active asset yet.
seq = stageClipUpscaleReview(seq, 'c1', 'v4k', 'video/upscale', '2160p');
assert.equal(seq.clips[0].assetId, 'v480');
assert.equal(seq.clips[0].upscale?.status, 'pending');
validateStudio({ ...emptyStudio(), sequence: seq }, assets);

// 3. Approve & Replace: swaps assetId to v4k while preserving trim/fade/scale/color and originalAssetId.
seq = approveClipUpscale(seq, 'c1');
assert.equal(seq.clips[0].assetId, 'v4k');
assert.equal(seq.clips[0].upscale?.status, 'approved');
assert.equal(seq.clips[0].upscale?.originalAssetId, 'v480');
assert.equal(seq.clips[0].start, 1);
assert.equal(seq.clips[0].end, 5);
assert.equal(seq.clips[0].fadeIn, 0.5);
assert.equal(seq.clips[0].scale, 1.1);
assert.equal(seq.clips[0].color?.exposure, 5);
validateStudio({ ...emptyStudio(), sequence: seq }, assets);

// After approval, c1 is no longer flagged as low-res for 4K export!
assert.deepEqual(findLowResolutionClips(seq, assets, '2160p').map((x) => x.clipId), ['ov1']);

// 4. Rollback to original (non-destructive, keeps v4k cached).
seq = revertClipUpscale(seq, 'c1');
assert.equal(seq.clips[0].assetId, 'v480');
assert.equal(seq.clips[0].upscale?.status, 'reverted');
assert.equal(seq.clips[0].upscale?.upscaledAssetId, 'v4k');

// 5. Re-apply cached upscale without re-running model.
seq = reapplyClipUpscale(seq, 'c1');
assert.equal(seq.clips[0].assetId, 'v4k');
assert.equal(seq.clips[0].upscale?.status, 'approved');

// 6. Discard cleanly removes upscale metadata and restores original.
seq = discardClipUpscale(seq, 'c1');
assert.equal(seq.clips[0].assetId, 'v480');
assert.equal(seq.clips[0].upscale, undefined);

console.log('2K/4K resolution, clip upscale review/approve/rollback/reapply and low-res export warning passed.');
