import { guideRecipe } from '../src/models/macMonitor';
import assert from 'node:assert/strict';
import { emptyStudio, studioAssetIds, type ProductionAsset } from '../src/models/assets';
import {
  convertPlan,
  editRegion,
  emptyPlan,
  indexPlan,
  validPlan,
  type ReferenceRegion,
  type ReferenceTrack,
} from '../src/models/shooting';
import { newSequence, switchSequence } from '../src/models/namedSequences';
import { validateStudio } from '../src/models/production';
import { previewRecipeSignature } from '../src/models/sequencePreview';

const assets: ProductionAsset[] = ['Anna', 'David', 'Mary', 'A', 'B', 'Motion'].map((name) => ({
  name,
  id: name,
  kind: name === 'Motion' ? 'video' : 'image',
  role: 'other',
  source: 'imported',
  url: '/library/' + name,
  metadata: {},
  tags: [],
  createdAt: '',
}));
for (const fps of [24, 25, 30] as const) {
  const p = emptyPlan(fps);
  function track(name: string, from: number, to: number, extra?: ReferenceRegion) {
    const t: ReferenceTrack = {
      id: name,
      label: name,
      color: '#ffffff',
      role: 'Other',
      mute: false,
      solo: false,
      locked: false,
      regions: [
        extra ?? {
          kind: 'media',
          id: 'r' + name,
          inFrame: from * fps,
          outFrame: to * fps,
          assetIds: [name],
          sourceIn: 0,
          sourceDuration: name === 'Motion' ? 10 : undefined,
          usage: 'reference',
        },
      ],
    };
    p.tracks.push(t);
    return t;
  }
  track('Anna', 0, 300).locked = true;
  const david = track('David', 30, 120);
  track('Mary', 120, 240);
  track('A', 0, 120);
  track('B', 120, 240);
  const guide = track('Motion', 115, 125).regions[0];
  const media = new Map(assets.map(a => [a.id, {...a, url:a.url+'.mp4'}]));
  const native = () => guideRecipe(p, media, '16:9');
  assert.equal(native()!.end,125);
  assert.equal(JSON.parse(native()!.json)[0].offset,115);
  david.solo=true;
  assert.equal(native(),null);
  david.solo=false;
  const overlap = track('second',115,125,{...guide,id:'duplicate'});
  assert.equal(native()!.tileCount,2);
  assert.deepEqual(JSON.parse(native()!.json).map(c=>[c.style.guideTile,c.style.guideTiles]),[[0,2],[1,2]]);
  overlap.mute=true;
  assert.equal(native()!.tileCount,1);
  overlap.mute=false;
  overlap.regions[0].inFrame=125*fps;
  overlap.regions[0].outFrame=135*fps;
  assert.equal(native()!.tileCount,1,'Adjacent motion guides reuse a tile');
  p.tracks.pop();
  p.defaults = { lens: 50 };
  track('lens', 0, 0, { kind: 'settings', id: '85', inFrame: 120 * fps, outFrame: 130 * fps, values: { lens: 85 } });
  const glass = track('glass', 0, 0, {
    kind: 'state',
    id: 'full',
    inFrame: 0,
    outFrame: 1,
    field: 'wine',
    value: 'Full',
  });
  glass.regions.push(
    { kind: 'state', id: 'half', inFrame: 125 * fps, outFrame: 125 * fps + 1, field: 'wine', value: 'Half' },
    { kind: 'state', id: 'clear', inFrame: 200 * fps, outFrame: 200 * fps + 1, field: 'wine', value: null },
  );
  const idx = indexPlan(p);
  const parts = idx.resolveRange(118 * fps, 123 * fps);
  assert.deepEqual(
    parts.map((s) => s.bindings.filter((b) => b.region.kind === 'media').map((b) => b.track.id)),
    [
      ['Anna', 'David', 'A', 'Motion'],
      ['Anna', 'Mary', 'B', 'Motion'],
    ],
  );
  assert.deepEqual(
    parts.map((s) => s.settings.lens),
    [50, 85],
  );
  assert.deepEqual(
    parts.map((s) => s.bindings.filter((b) => b.track.id === 'Motion').map((b) => [b.sourceIn, b.sourceOut])),
    [[[3, 5]], [[5, 8]]],
  );
  assert.equal(idx.resolveAt(125 * fps).settings.wine, 'Half');
  assert.equal(idx.resolveAt(201 * fps).settings.wine, undefined);
  assert.equal(idx.resolveAt(130 * fps).settings.lens, 50);
  assert.equal(idx.resolveAt(121 * fps, { override: { lens: 0 } }).settings.lens, 0);
  assert.equal(idx.resolveAt(300 * fps).bindings.length, 0);
  david.solo = true;
  assert.equal(indexPlan(p).resolveAt(119 * fps).bindings.length, 1);
  david.mute = true;
  assert.equal(indexPlan(p).resolveAt(119 * fps).bindings.length, 0);
  david.mute = david.solo = false;
  const right = editRegion(guide, 'left', 3 * fps, fps);
  assert.ok(right.kind === 'media' && right.sourceIn === 3);
  assert.deepEqual(editRegion(right, 'left', -10 * fps, fps), guide);
  assert.deepEqual(editRegion(guide, 'right', 100 * fps, fps), guide);
  assert.ok(validPlan(convertPlan(p, 25), 25, assets));
  const studio = emptyStudio();
  studio.sequence.fps = fps;
  const before = previewRecipeSignature(studio.sequence);
  studio.sequence.shooting = p;
  assert.equal(before, previewRecipeSignature(studio.sequence));
  const next = newSequence(studio, 'second', 'Second');
  assert.equal(next.sequence.shooting, undefined);
  assert.ok(studioAssetIds(next).includes('Motion'));
  validateStudio(next, assets);
  assert.deepEqual(
    JSON.parse(JSON.stringify(switchSequence(next, 'main').sequence.shooting)),
    JSON.parse(JSON.stringify(p)),
  );
  assert.throws(() => validateStudio(next, assets.slice(1)));
  assert.equal(validPlan({ ...p, version: 2 as 1 }, fps, assets), false);
  assert.equal(validPlan({ ...p, tracks: [...p.tracks, david] }, fps, assets), false);
  guide.outFrame++;
  assert.throws(() => validateStudio(next, assets));
}
console.log('Shooting: frame boundaries, guides, state, scope, FPS, persistence and preview isolation passed.');
const large = emptyPlan(30);
large.tracks = Array.from({ length: 40 }, (_, i) => ({
  id: 't' + i,
  label: 'Character ' + i,
  color: '#aaaaaa',
  role: 'Character',
  mute: false,
  solo: false,
  locked: false,
  regions: Array.from({ length: 25 }, (_, j) => ({
    kind: 'media',
    id: i + '-' + j,
    inFrame: j * 360,
    outFrame: (j + 1) * 360,
    assetIds: ['Anna'],
    sourceIn: 0,
    usage: 'reference',
  })),
}));
const resolver = indexPlan(large);
const latency = Array.from({ length: 200 }, (_, i) => {
  const start = performance.now();
  const active = resolver.resolveAt(i * 45);
  const ms = performance.now() - start;
  assert.equal(active.bindings.length, 40);
  return ms;
}).sort((a, b) => a - b);
console.log('Resolver only, 40 tracks / 1000 regions / 200 seeks, p95 (ms):', latency[189].toFixed(3));
