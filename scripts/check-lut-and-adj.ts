import assert from 'node:assert/strict';
import { BUILTIN_FILM_LUTS, parseCubeLut } from '../src/models/cubeLut';
import { activeAdjustmentsAt, clipColorFfmpegFilter, mergeClipColors } from '../src/models/colorPresets';
import { insertGapAtPlayhead, rippleCloseGap } from '../src/models/sequence';
import { CLIP_TRANSITIONS, type ProductionSequence } from '../src/models/assets';

// 1. New GPU transitions exist in catalog
for (const tr of ['fadewhite', 'slideleft', 'slideright', 'zoomblur'] as const) {
  assert.ok(CLIP_TRANSITIONS.includes(tr), `Missing transition: ${tr}`);
}

// 2. Parse a standard 2x2x2 Adobe/DaVinci .cube 3D LUT (warm shift)
const sampleCube = [
  '# Sample warm film LUT',
  'TITLE "Warm Cinema Test"',
  'LUT_3D_SIZE 2',
  'DOMAIN_MIN 0.0 0.0 0.0',
  'DOMAIN_MAX 1.0 1.0 1.0',
  '0.05 0.00 0.00',
  '1.00 0.05 0.00',
  '0.05 0.95 0.00',
  '1.00 0.95 0.00',
  '0.05 0.00 0.85',
  '1.00 0.05 0.85',
  '0.05 0.95 0.85',
  '1.00 0.95 0.85',
].join('\n');

const parsed = parseCubeLut(sampleCube);
assert.equal(parsed.title, 'Warm Cinema Test');
assert.equal(parsed.size, 2);
assert.equal(parsed.kind, '3d');
assert.equal(parsed.entriesCount, 8);
assert.ok((parsed.previewColor.temperature ?? 0) > 0, 'Warm LUT should produce positive temperature');
assert.equal(parsed.previewColor.lutName, 'Warm Cinema Test');
assert.throws(() => parseCubeLut('LUT_3D_SIZE 4\n0 0 0\n'));
assert.ok(BUILTIN_FILM_LUTS.length >= 4);

// 3. Adjustment Layers merge cleanly with clip color & respect opacity
const adjLayers = [
  {
    id: 'adj-1',
    name: 'Kodak Grade',
    offset: 2,
    duration: 6,
    color: { contrast: 20, temperature: 30, vignette: 20 },
    opacity: 0.5,
  },
];
assert.equal(activeAdjustmentsAt(adjLayers, 1).length, 0);
assert.equal(activeAdjustmentsAt(adjLayers, 4).length, 1);
const merged = mergeClipColors({ contrast: 10 }, activeAdjustmentsAt(adjLayers, 4));
assert.equal(merged?.contrast, 20); // 10 + 20 * 0.5
assert.equal(merged?.temperature, 15); // 0 + 30 * 0.5
assert.ok(clipColorFfmpegFilter(merged).includes('eq='));

// 4. Ripple Insert Gap & Close Gap split and shift unlocked Adjustment Layers
const seq: ProductionSequence = {
  fps: 30,
  ratio: '16:9',
  resolution: '1080p',
  clips: [{ id: 'c1', assetId: 'a', start: 0, end: 10, volume: 1 }],
  audio: [],
  adjustments: adjLayers,
};
const afterGap = insertGapAtPlayhead(seq, 4, 5, true);
assert.equal(afterGap.sequence.adjustments?.length, 2, 'Adjustment layer crossing 4s should split');
assert.equal(afterGap.sequence.adjustments?.[0].duration, 2);
assert.equal(afterGap.sequence.adjustments?.[1].offset, 9);
const afterClose = rippleCloseGap(afterGap.sequence, 4, 9);
assert.equal(afterClose.sequence.adjustments?.[1].offset, 4);

console.log('Group 2 (.cube LUT parser, Built-in Film LUTs, Adjustment Layers, and GPU Transitions) passed.');
