import assert from 'node:assert/strict';
import {
  DEFAULT_PROMPT_LLM_CONFIG,
  detectPromptRefusal,
  resolveLlmEndpoint,
  runPromptEnhancement,
} from '../providers/prompt-enhancer';
import {
  applyFitToGap,
  planFitToGapDuration,
  resolveHybridGuideAudioBus,
  resolveHybridPlaybackFrame,
  stripShootingGuidesForExport,
} from '../src/models/shootingPhaseC';
import { emptyPlan } from '../src/models/shooting';
import { sequenceLayout } from '../src/models/sequence';
import type { ProductionAsset, ProductionSequence } from '../src/models/assets';

// =========================================================================
// 1. Multi-Engine Prompt Enhancer + Refusal Guard (Mocked — zero paid calls)
// =========================================================================

// Endpoint routing checks
assert.equal(resolveLlmEndpoint(DEFAULT_PROMPT_LLM_CONFIG, 'kie-deepseek').url, 'https://api.kie.ai/openai/v1/responses');
assert.equal(
  resolveLlmEndpoint(DEFAULT_PROMPT_LLM_CONFIG, 'kie-gemini').url,
  'https://api.kie.ai/gemini-3-8-flash-openai/v1/chat/completions',
);
assert.equal(resolveLlmEndpoint(DEFAULT_PROMPT_LLM_CONFIG, 'local').url, 'http://127.0.0.1:11434/v1/chat/completions');
assert.equal(resolveLlmEndpoint(DEFAULT_PROMPT_LLM_CONFIG, 'local').model, 'gemma3');

// Refusal detection
assert.ok(detectPromptRefusal("I'm sorry, I cannot assist with violent scenes."));
assert.ok(detectPromptRefusal('ขออภัย ไม่สามารถสร้างเนื้อหานี้ได้เนื่องจากผิดนโยบาย'));
assert.equal(detectPromptRefusal('Dramatic 85mm close-up in rain with neon rim light.'), null);

// Mocked Kie DeepSeek (Responses API) enhancement + tag preservation
{
  let capturedUrl = '';
  let capturedBody: any = null;
  const mockFetch = (async (url: any, init: any) => {
    capturedUrl = String(url);
    capturedBody = JSON.parse(String(init.body));
    return new Response(
      JSON.stringify({
        output_text: 'Intimate 85mm close-up of @Image1 stepping through neon rain, shallow f/1.4 bokeh.',
      }),
    );
  }) as typeof fetch;

  const res = await runPromptEnhancement(
    {
      prompt: 'Hero @Image1 walks in rain. 85mm f/1.4',
      engine: 'kie-deepseek',
      requiredTags: ['@Image1'],
      maxChars: 500,
    },
    DEFAULT_PROMPT_LLM_CONFIG,
    () => 'mock-kie-key',
    mockFetch,
  );
  assert.equal(capturedUrl, 'https://api.kie.ai/openai/v1/responses');
  assert.equal(capturedBody.model, 'deepseek-v4-1-flash');
  assert.equal(res.ok, true);
  assert.ok(res.enhancedPrompt.includes('@Image1'));
}

// Mocked Refusal Guard: blocked cloud response MUST NOT overwrite original prompt
{
  const original = 'Intense gritty sword battle in dark rain, 35mm handheld.';
  const mockFetch = (async () =>
    new Response(
      JSON.stringify({
        choices: [{ message: { content: "I'm sorry, I can't assist with generating violent content." } }],
      }),
    )) as typeof fetch;

  const res = await runPromptEnhancement(
    { prompt: original, engine: 'kie-gemini' },
    DEFAULT_PROMPT_LLM_CONFIG,
    () => 'mock-kie-key',
    mockFetch,
  );
  assert.equal(res.ok, false);
  assert.equal(res.blocked, true);
  assert.equal(res.enhancedPrompt, original);
}

// Mocked Local Ollama (Gemma3) succeeds with zero Kie key required
{
  let capturedAuth = '';
  const mockFetch = (async (_url: any, init: any) => {
    capturedAuth = init.headers?.Authorization || '';
    return new Response(
      JSON.stringify({
        choices: [{ message: { content: 'Gritty 35mm handheld shot of a tense sword duel in pouring rain.' } }],
      }),
    );
  }) as typeof fetch;

  const res = await runPromptEnhancement(
    { prompt: 'Sword duel in rain', engine: 'local' },
    DEFAULT_PROMPT_LLM_CONFIG,
    () => '',
    mockFetch,
  );
  assert.equal(capturedAuth, '');
  assert.equal(res.ok, true);
  assert.equal(res.model, 'gemma3');
}

// =========================================================================
// 2. Phase C1 (S13): Rhythm-Preserving Fit to Gap
// =========================================================================

// Duration selection: default snaps to whole seconds (5s -> 150 frames at 30fps); finePrecision=true keeps 4.8s = 144 frames
const d30Snapped = planFitToGapDuration({ gapStartSec: 0, gapEndSec: 4.8, fps: 30, supportedDurations: [4, 5, 10] });
assert.equal(d30Snapped.snappedToWholeSecond, true);
assert.equal(d30Snapped.gapDurationSec, 5);
assert.equal(d30Snapped.gapFrames, 150);
assert.equal(d30Snapped.recommendedDurationSec, 5);

const d30 = planFitToGapDuration({ gapStartSec: 0, gapEndSec: 4.8, fps: 30, supportedDurations: [4, 5, 10], finePrecision: true });
assert.equal(d30.snappedToWholeSecond, false);
assert.equal(d30.gapFrames, 144);
assert.equal(d30.recommendedDurationSec, 5);
assert.equal(d30.needsStretchOrSplit, false);

// Exact speed math from SHOOTING_PLAN.md:
// 30 fps at 4.8s = 144 frames, 5s clip -> speed = 25/24
const mkAsset = (id: string, kind: ProductionAsset['kind'], duration?: number): ProductionAsset => ({
  id,
  name: id,
  kind,
  url: `/library/${id}.${kind === 'image' ? 'png' : kind === 'audio' ? 'mp3' : 'mp4'}`,
  source: 'imported',
  role: 'video',
  tags: [],
  createdAt: '2026-12-24T00:00:00Z',
  metadata: duration !== undefined ? { duration } : {},
});

const clipA = mkAsset('clipA', 'video', 4);
const clipB = mkAsset('clipB', 'video', 4);
const fill5s = mkAsset('fill5s', 'video', 5);

const seq30: ProductionSequence = {
  fps: 30,
  ratio: '16:9',
  resolution: '1080p',
  clips: [
    { id: 'c1', assetId: 'clipA', start: 0, end: 4, volume: 1 },
    { id: 'c2', assetId: 'clipB', start: 0, end: 4, volume: 1, offset: 8.8 },
  ],
  audio: [],
};

const fitRes = applyFitToGap({
  sequence: seq30,
  asset: fill5s,
  gapStartSec: 4,
  gapEndSec: 8.8,
  mode: 'fit',
});
assert.equal(fitRes.ok, true);
assert.equal(fitRes.gapFrames, 144);
assert.ok(Math.abs((fitRes.exactSpeed ?? 0) - 25 / 24) < 1e-9);
// Downstream clip c2 MUST stay at exact 8.8s (zero drift!)
const afterLayout = sequenceLayout(fitRes.sequence!.clips, 30);
assert.ok(Math.abs(afterLayout[2].offset - 8.8) < 1e-6, `Downstream drifted to ${afterLayout[2].offset}`);

// 24 fps: 115 frames with 5s (120 frames) clip -> speed = 120/115
const seq24: ProductionSequence = {
  fps: 24,
  ratio: '16:9',
  resolution: '1080p',
  clips: [{ id: 'c2', assetId: 'clipB', start: 0, end: 4, volume: 1, offset: 115 / 24 }],
  audio: [],
};
const fit24 = applyFitToGap({
  sequence: seq24,
  asset: fill5s,
  gapStartSec: 0,
  gapEndSec: 115 / 24,
  mode: 'fit',
});
assert.equal(fit24.ok, true);
assert.ok(Math.abs((fit24.exactSpeed ?? 0) - 120 / 115) < 1e-9);

// Trim mode warns about tail cut and preserves downstream
const trimRes = applyFitToGap({
  sequence: seq30,
  asset: fill5s,
  gapStartSec: 4,
  gapEndSec: 8.8,
  mode: 'trim',
});
assert.equal(trimRes.ok, true);
assert.ok(trimRes.warning?.includes('Trimmed'));
assert.ok(Math.abs(sequenceLayout(trimRes.sequence!.clips, 30)[2].offset - 8.8) < 1e-6);

// Adjust-gap refuses when downstream clip is locked
const lockedSeq: ProductionSequence = {
  ...seq30,
  clips: [seq30.clips[0], { ...seq30.clips[1], locked: true }],
};
const lockedRes = applyFitToGap({
  sequence: lockedSeq,
  asset: fill5s,
  gapStartSec: 4,
  gapEndSec: 8.8,
  mode: 'adjust-gap',
});
assert.equal(lockedRes.ok, false);
assert.equal(lockedRes.holdTake, true);

// =========================================================================
// 3. Phase C2 (S14): Animatic & Hybrid Playback + Export Guide Isolation
// =========================================================================

const boardImg = mkAsset('board1', 'image');
const guideAudio = mkAsset('guideVO', 'audio', 10);
const plan = emptyPlan(30);
plan.tracks.push(
  {
    id: 't-board',
    label: 'Storyboard',
    role: 'Storyboard',
    color: '#2dd4bf',
    mute: false,
    solo: false,
    locked: false,
    regions: [{ id: 'r1', inFrame: 0, outFrame: 300, kind: 'media', assetIds: ['board1'], sourceIn: 0, usage: 'preview' }],
  },
  {
    id: 't-audio',
    label: 'Guide VO',
    role: 'Dialogue',
    color: '#fbbf24',
    mute: false,
    solo: false,
    locked: false,
    regions: [{ id: 'r2', inFrame: 0, outFrame: 300, kind: 'media', assetIds: ['guideVO'], sourceIn: 0, usage: 'preview' }],
  },
);

const hybridAssets = [clipA, clipB, boardImg, guideAudio];
// Inside V1 clip (t=1s): hybrid plays V1 clip, animatic plays board
assert.equal(resolveHybridPlaybackFrame({ sequence: seq30, plan, assets: hybridAssets, timeSec: 1, mode: 'hybrid' }).source, 'v1-clip');
assert.equal(resolveHybridPlaybackFrame({ sequence: seq30, plan, assets: hybridAssets, timeSec: 1, mode: 'animatic' }).source, 'shooting-guide');
// Inside V1 gap (t=5s): hybrid fills with shooting-guide, editing stays gap
assert.equal(resolveHybridPlaybackFrame({ sequence: seq30, plan, assets: hybridAssets, timeSec: 5, mode: 'hybrid' }).assetId, 'board1');
assert.equal(resolveHybridPlaybackFrame({ sequence: seq30, plan, assets: hybridAssets, timeSec: 5, mode: 'editing' }).source, 'gap');

// Guide audio bus isolation & mute
assert.equal(resolveHybridGuideAudioBus({ plan, assets: hybridAssets, timeSec: 5, mode: 'hybrid' }).length, 1);
assert.equal(resolveHybridGuideAudioBus({ plan, assets: hybridAssets, timeSec: 5, mode: 'hybrid', guideAudioMuted: true }).length, 0);
assert.equal(resolveHybridGuideAudioBus({ plan, assets: hybridAssets, timeSec: 5, mode: 'editing' }).length, 0);

// Export isolation strips shooting guides completely
const exportSafe = stripShootingGuidesForExport({ ...seq30, shooting: plan });
assert.equal('shooting' in exportSafe, false);

console.log('Multi-engine Prompt Enhancer (Kie DeepSeek/Gemini + Local Gemma + Refusal Guard) and Phase C1/C2 passed.');
