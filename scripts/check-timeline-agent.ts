import assert from 'node:assert/strict';
import {
  applyAgentPlan,
  planDeterministicAgentActions,
  sanitizeLlmAgentActions,
} from '../src/models/timelineAgent';
import type { ProductionAsset, ProductionSequence } from '../src/models/assets';

const mkVideo = (id: string, width: number, height: number): ProductionAsset => ({
  id,
  name: `${id}.mp4`,
  kind: 'video',
  url: `/library/${id}.mp4`,
  source: 'generated',
  role: 'video',
  tags: [],
  createdAt: '2026-12-24T00:00:00Z',
  metadata: { duration: 5, width, height },
});

const assets = [mkVideo('a', 854, 480), mkVideo('b', 3840, 2160)];
const seq: ProductionSequence = {
  fps: 30,
  ratio: '16:9',
  resolution: '2160p',
  clips: [
    { id: 'c1', assetId: 'a', start: 0, end: 5, volume: 1 },
    { id: 'c2', assetId: 'b', start: 0, end: 5, volume: 1 },
  ],
  audio: [],
};

// 1. Instant deterministic Thai prompt: Zoom Blur + Kodak LUT
const plan1 = planDeterministicAgentActions('ใส่ zoom blur 0.4s ทุกรอยต่อ และใส่ Kodak 2383 ทั้งเรื่อง', seq, 2);
assert.ok(plan1, 'Expected instant plan');
assert.equal(plan1.source, 'local-instant');
assert.equal(plan1.actions.length, 2);

const res1 = applyAgentPlan(seq, assets, plan1.actions, 2);
assert.equal(res1.appliedCount, 2);
assert.equal(res1.sequence.clips[1].transitionIn?.type, 'zoomblur');
assert.equal(res1.sequence.clips[1].transitionIn?.duration, 0.4);
assert.equal(res1.sequence.adjustments?.length, 1);
assert.equal(res1.sequence.adjustments?.[0].color.lutName, 'Kodak 2383 Print');

// 2. Instant 4K low-res audit (read-only, 0 credits)
const plan2 = planDeterministicAgentActions('เช็คคลิปที่ยังไม่ถึง 4K', seq, 0);
assert.ok(plan2);
const res2 = applyAgentPlan(seq, assets, plan2.actions, 0);
assert.equal(res2.appliedCount, 0);
assert.deepEqual(res2.lowResClipIds, ['c1']);
assert.ok(res2.auditNotes[0].includes('480p'));

// 3. Instant Insert Gap + Title
const plan3 = planDeterministicAgentActions('เปิดช่องว่าง 5 วิ และใส่ไตเติล "Chapter 2"', seq, 3);
assert.ok(plan3);
const res3 = applyAgentPlan(seq, assets, plan3.actions, 3);
assert.equal(res3.appliedCount, 2);
assert.equal(res3.sequence.titles?.[0].text, 'Chapter 2');

// 4. LLM action sanitizer strips unknown / malformed actions safely
const safe = sanitizeLlmAgentActions([
  { type: 'unknown_destructive_op' },
  { type: 'add_transition', target: 'all', transition: 'zoomblur', duration: 99 },
  { type: 'insert_gap', atSec: -5, durationSec: 5 },
]);
assert.equal(safe.length, 2);
assert.equal((safe[0] as any).duration, 3); // clamped to 3s max
assert.equal((safe[1] as any).atSec, 0); // clamped to >= 0

console.log('Group 3 (Agentic Timeline Co-Pilot: Thai/EN instant planner, LLM sanitizer, 1-Undo apply, and 4K audit) passed.');
