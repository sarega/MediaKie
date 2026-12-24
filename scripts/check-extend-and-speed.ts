import assert from 'node:assert/strict';
import type { GenerationLog } from '../src/types';
import type { ProductionAsset, ProductionSequence } from '../src/models/assets';
import { directPlaybackPlan } from '../src/models/directPlayback';
import { nativeLiveSegments } from '../src/models/macMonitor';
import { applyClipSpeedWithRipple } from '../src/models/sequence';
import {
  buildDefaultExtendPrompt,
  buildExtendGenerationPayload,
  inspectExtendContext,
  insertExtendedClipAfter,
} from '../src/models/clipExtend';

const v1Asset: ProductionAsset = {
  id: 'a1', kind: 'video', role: 'video', name: 'Shot A.mp4',
  url: '/projects/p1/library/a1.mp4', createdAt: '2026-12-24T00:00:00Z',
  source: 'generated', generationLogId: 'log-a', tags: [],
  metadata: { duration: 6, width: 1280, height: 720, fps: 24 },
};
const v2Asset: ProductionAsset = {
  id: 'a2', kind: 'video', role: 'video', name: 'Shot B.mp4',
  url: '/projects/p1/library/a2.mp4', createdAt: '2026-12-24T00:00:00Z',
  source: 'generated', generationLogId: 'log-b', tags: [],
  metadata: { duration: 4, width: 1280, height: 720, fps: 24 },
};
const audioAsset: ProductionAsset = {
  id: 'aud1', kind: 'audio', role: 'music', name: 'Score.mp3',
  url: '/projects/p1/library/score.mp3', createdAt: '2026-12-24T00:00:00Z',
  source: 'imported', tags: [],
  metadata: { duration: 20 },
};
const extAsset: ProductionAsset = {
  id: 'ext1', kind: 'video', role: 'video', name: 'Shot A (Extended).mp4',
  url: '/projects/p1/library/ext1.mp4', createdAt: '2026-12-24T00:00:00Z',
  source: 'generated', tags: [],
  metadata: { duration: 5, width: 1280, height: 720, fps: 24 },
};

const logs: GenerationLog[] = [
  {
    id: 'log-a', provider: 'kie', modelId: 'grok-imagine/text-to-video', modelName: 'Grok Video',
    prompt: 'A lone cyclist rides along a neon wet street at night, dolly forward',
    providerTaskId: 'grok-task-123', type: 'video', status: 'success',
    mediaUrl: v1Asset.url, timestamp: '2026-12-24T00:00:00Z',
    settingsSnapshot: { resolution: '720p' },
  },
  {
    id: 'log-b', provider: 'kie', modelId: 'bytedance/seedance-2-6-flash', modelName: 'Seedance 2.6 Flash',
    prompt: 'The cyclist stops under a flickering streetlamp and looks up',
    type: 'video', status: 'success',
    mediaUrl: v2Asset.url, timestamp: '2026-12-24T00:01:00Z',
  },
];

const seq: ProductionSequence = {
  fps: 24,
  ratio: '16:9',
  resolution: '720p',
  clips: [
    { id: 'c1', assetId: 'a1', start: 0, end: 4, volume: 1, speed: 1 },
    { id: 'c2', assetId: 'a2', start: 0, end: 4, volume: 1, speed: 1 },
  ],
  overlays: [
    { id: 'ov1', assetId: 'a2', start: 0, end: 2, offset: 4, volume: 0, track: 1, opacity: 1 },
  ],
  audio: [
    { id: 'm1', assetId: 'aud1', start: 0, end: 4, offset: 4, volume: 1, muted: false, track: 1 },
    { id: 'm2', assetId: 'aud1', start: 0, end: 4, offset: 5, volume: 1, muted: false, track: 2, locked: true },
  ],
  titles: [
    { id: 't1', text: 'Act II', offset: 4, duration: 2, style: 'lower-third' },
  ],
};

// 1. Metal GPU live routing must NOT fall back to FFmpeg for multi-clip match, extended speed (0.1x-8x), or audio speed.
const fastSeq: ProductionSequence = {
  ...seq,
  clips: [
    { ...seq.clips[0], speed: 0.2 }, // slow-mo < 0.25x
    { ...seq.clips[1], speed: 6 },   // fast > 4x
  ],
  audio: [{ ...seq.audio[0], speed: 1.5, offset: 0 }],
};
const plan = directPlaybackPlan(fastSeq, [v1Asset, v2Asset, audioAsset], true);
assert.equal(plan.fallback, '', `Expected zero fallback on Metal GPU, got: ${plan.fallback}`);
const metalRecipe = nativeLiveSegments(plan.layers, fastSeq.fps, fastSeq.ratio, fastSeq.titles);
assert.ok(metalRecipe && metalRecipe.length >= 2, 'Expected Metal GPU nativeLiveSegments recipe for multi-clip + speed');

// Straight-cut (no ratio) path still respects match guard for desktop/check.ts invariant.
assert.equal(nativeLiveSegments(plan.layers, fastSeq.fps), null);

// 2. Speed auto-ripple shifts unlocked downstream overlays, audio, titles by exact delta and skips locked clips.
const rippled = applyClipSpeedWithRipple(seq, 'c1', 0.5, true);
assert.equal(rippled.deltaSec, 4); // 4s / 0.5 = 8s -> +4s delta
assert.equal(rippled.sequence.overlays?.[0].offset, 8);
assert.equal(rippled.sequence.audio[0].offset, 8);
assert.equal(rippled.sequence.audio[1].offset, 5, 'Locked audio clip must not move');
assert.equal(rippled.sequence.titles?.[0].offset, 8);
assert.equal(rippled.movedDownstream, 3);
assert.equal(rippled.skippedLocked, 1);

// 3. Extend Clip context extraction, native Grok extend, bridge prompt, and ripple insertion.
const ctx = inspectExtendContext(seq, 'c1', [v1Asset, v2Asset], logs);
assert.ok(ctx, 'Expected valid extend context');
assert.equal(ctx.nativeCandidate?.modelId, 'grok-imagine/video-extend');
assert.equal(ctx.nativeCandidate?.sourceTaskId, 'grok-task-123');
assert.equal(ctx.nextAsset?.id, 'a2');
assert.ok(ctx.nextPrompt.includes('streetlamp'));

const bridgePrompt = buildDefaultExtendPrompt(ctx, true);
assert.ok(bridgePrompt.includes('neon wet street') && bridgePrompt.includes('streetlamp'));

const nativePayload = buildExtendGenerationPayload({
  mode: 'native', ctx, prompt: 'Continue dolly forward', durationSec: 6, ratio: '16:9', bridgeModelId: 'bytedance/seedance-2-6-flash',
});
assert.equal(nativePayload.modelId, 'grok-imagine/video-extend');
assert.equal(nativePayload.settings.task_id, 'grok-task-123');
assert.equal(nativePayload.settings.extend_times, '6');

const bridgePayload = buildExtendGenerationPayload({
  mode: 'bridge', ctx, prompt: bridgePrompt, durationSec: 5, ratio: '16:9',
  bridgeModelId: 'bytedance/seedance-2-6-flash',
  firstFrameUrl: '/projects/p1/library/tail.png',
  lastFrameUrl: '/projects/p1/library/next.png',
  bridgeToNext: true,
});
assert.equal(bridgePayload.modelId, 'bytedance/seedance-2-6-flash');
assert.equal(bridgePayload.settings.first_frame_url, '/projects/p1/library/tail.png');
assert.equal(bridgePayload.settings.last_frame_url, '/projects/p1/library/next.png');

const inserted = insertExtendedClipAfter(seq, 'c1', extAsset, { durationSec: 5, ripple: true });
assert.equal(inserted.sequence.clips.length, 3);
assert.equal(inserted.sequence.clips[1].assetId, 'ext1');
assert.equal(inserted.insertAtSec, 4);
assert.equal(inserted.sequence.overlays?.[0].offset, 9);
assert.equal(inserted.sequence.audio[0].offset, 9);
assert.equal(inserted.sequence.audio[1].offset, 5, 'Locked audio clip must stay fixed on extend insert');

console.log('Metal GPU real-time speed, auto-ripple speed, and Extend Clip context/bridge checks passed');
