import assert from 'node:assert/strict';
import {
  SCENE_BIN_CATEGORIES,
  assetMatchesSceneCategory,
  tagForSceneCategory,
} from '../src/models/sceneBin';
import type { ProductionAsset } from '../src/models/assets';

const mk = (id: string, kind: ProductionAsset['kind'], role: ProductionAsset['role'], tags: string[] = []): ProductionAsset => ({
  id,
  name: id,
  kind,
  url: `/library/${id}.png`,
  source: 'imported',
  role,
  tags,
  createdAt: '2026-12-24T00:00:00Z',
  metadata: {},
});

const hero = mk('anna', 'image', 'character', []);
const capturedHero = mk('anna_frame', 'image', 'other', ['captured-frame', 'scene:character']);
const alley = mk('alley', 'image', 'location', []);
const sword = mk('sword', 'image', 'style', ['scene:prop']);
const refVid = mk('motion_ref', 'video', 'video', []);

assert.equal(SCENE_BIN_CATEGORIES.length, 5);
assert.equal(assetMatchesSceneCategory(hero, 'character'), true);
assert.equal(assetMatchesSceneCategory(capturedHero, 'character'), true);
assert.equal(assetMatchesSceneCategory(alley, 'character'), false);
assert.equal(assetMatchesSceneCategory(alley, 'location'), true);
assert.equal(assetMatchesSceneCategory(sword, 'prop'), true);
assert.equal(assetMatchesSceneCategory(refVid, 'ref-media'), true);
assert.equal(assetMatchesSceneCategory(hero, 'all'), true);
assert.equal(tagForSceneCategory('character'), 'scene:character');
assert.equal(tagForSceneCategory('all'), null);

console.log('Director Scene Bin category matching & tagging passed.');
