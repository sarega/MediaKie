import assert from 'node:assert/strict';
import {
  ALL_CINEMA_PRESETS,
  CINEMA_BUNDLES,
  formatCinemaTechnicalPrompt,
  summarizeCinemaSettings,
} from '../src/models/cinemaPresets';
import { compileShootingPlan } from '../src/models/shootingCompiler';
import { emptyPlan } from '../src/models/shooting';

assert.ok(ALL_CINEMA_PRESETS.length >= 28, 'Expected full cinema presets catalog');
assert.ok(CINEMA_BUNDLES.length >= 4, 'Expected quick cinema bundles');

// Natural-language cinematography formatting
const portrait = formatCinemaTechnicalPrompt(CINEMA_BUNDLES[0].settings);
assert.ok(portrait.cameraLine?.includes('85mm portrait telephoto prime lens'), portrait.cameraLine || '');
assert.ok(portrait.cameraLine?.includes('f/1.4'), portrait.cameraLine || '');
assert.ok(portrait.cameraLine?.includes('dolly-in'), portrait.cameraLine || '');
assert.ok(portrait.lookLine?.includes('golden hour'), portrait.lookLine || '');
assert.equal(portrait.customTechLine, null);

// Anamorphic lens + custom key passthrough
const ana = formatCinemaTechnicalPrompt({
  lensMm: 40,
  lensType: 'anamorphic',
  shotSize: 'MS',
  iso: 800,
});
assert.ok(ana.cameraLine?.includes('40mm anamorphic cinema lens'), ana.cameraLine || '');
assert.equal(ana.customTechLine, 'Technical: iso: 800.');

// Compact badges for Director Panel
const badges = summarizeCinemaSettings(CINEMA_BUNDLES[0].settings);
assert.deepEqual(
  badges.map((b) => b.label),
  ['85mm', 'CU', 'f/1.4', 'Dolly In', 'Golden Hour'],
);

// End-to-end compileShootingPlan integration with overrideSettings
const plan = emptyPlan(24);
const compiled = compileShootingPlan({
  plan,
  assets: [],
  sequenceId: 'seq-1',
  ratio: '16:9',
  resolution: '1080p',
  requestRange: [0, 120],
  modelId: 'happywan/video-prime',
  directionText: 'Hero steps into the rain.',
  overrideSettings: CINEMA_BUNDLES[1].settings,
});
assert.ok(compiled.compiledPrompt.includes('40mm anamorphic cinema lens'), compiled.compiledPrompt);
assert.ok(compiled.compiledPrompt.includes('backlit rim lighting'), compiled.compiledPrompt);
assert.ok(compiled.compiledPrompt.includes('Hero steps into the rain.'), compiled.compiledPrompt);

console.log('Cinema Presets catalog, natural-language prompt compiler, and Shooting Mode integration passed.');
