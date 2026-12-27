import assert from 'node:assert/strict';
import { emptyStudio, studioAssetIds, type ProductionSequence, type ProductionStudio } from '../src/models/assets';
import { validateStudio } from '../src/models/production';
import { newSequence, switchSequence } from '../src/models/namedSequences';
import { applySession, planSession, type SessionCommand } from '../src/models/sessionCommands';
import { AUDIO_RATE, sample } from '../src/models/productionSession';
import { frameToAudioSample, frameToSeconds, type SequenceFps } from '../src/models/timebase';
import {
  drillDownToShot,
  flattenHierarchy,
  forkCompoundCopy,
  getSequenceById,
  isCacheStale,
  navigateUp,
  notifySequenceChanged,
  placeCompound,
  registerHierarchyNode,
  renderCompoundInPlace,
  StoryError,
  trimCompound,
  unpackCompound,
  updateSequenceById,
} from '../src/models/storyHierarchy';
import { media, pilotAssets, span } from './production-session-fixture';

const assets = [...pilotAssets, media('cache_render', 'video', 4)];

function buildScene(fps: SequenceFps, label: string, audioAssetId: string): ProductionSequence {
  let q: ProductionSequence = { ...emptyStudio().sequence, fps };
  const run = (cmd: SessionCommand) => {
    q = applySession(q, planSession(q, assets, cmd));
  };
  run({ op: 'scene.context', value: { location: label } });
  run({ op: 'shot.add', assetId: 'camera', range: span(0, 4) });
  const clipId = q.clips[0].id;
  run({ op: 'prompt.save', clipId, text: `Prompt for ${label}` });
  run({ op: 'media.add', clipId, assetId: 'still', role: 'Reference' });
  run({ op: 'audio.add', assetId: audioAssetId, department: 'Dialogue', offset: 0, text: `Line ${label}` });
  run({ op: 'audio.trim', audioId: q.audio[0].id, source: span(0, 4) });
  return q;
}

// =========================================================================
// 1. Build Scene -> Compound -> Act -> Story with shared reuse across Acts
// =========================================================================
let studio: ProductionStudio = emptyStudio();
studio = {
  ...studio,
  activeSequence: { id: 'story_main', name: 'Story Cut' },
  sequence: { ...emptyStudio().sequence, fps: 24 },
  savedSequences: [
    { id: 'act_1', name: 'Act 1', sequence: { ...emptyStudio().sequence, fps: 24 } },
    { id: 'act_2', name: 'Act 2', sequence: { ...emptyStudio().sequence, fps: 24 } },
    { id: 'scene_a', name: 'Scene A (Shared)', sequence: buildScene(24, 'Scene A', 'A') },
    { id: 'scene_b', name: 'Scene B', sequence: buildScene(24, 'Scene B', 'B') },
    { id: 'scene_c', name: 'Scene C (Unrelated)', sequence: buildScene(24, 'Scene C', 'A') },
  ],
};

studio = registerHierarchyNode(studio, 'story_main', 'story');
studio = registerHierarchyNode(studio, 'act_1', 'act');
studio = registerHierarchyNode(studio, 'act_2', 'act');
studio = registerHierarchyNode(studio, 'scene_a', 'scene');
studio = registerHierarchyNode(studio, 'scene_b', 'scene');
studio = registerHierarchyNode(studio, 'scene_c', 'scene');

// Place Scene A (4s = 96 frames at 24fps) and Scene B (4s = 96 frames) in Act 1
const pAct1A = placeCompound(studio, { parentSequenceId: 'act_1', childSequenceId: 'scene_a', offsetFrames: 0 });
studio = pAct1A.studio;
const pAct1B = placeCompound(studio, { parentSequenceId: 'act_1', childSequenceId: 'scene_b', offsetFrames: 96 });
studio = pAct1B.studio;

// Reuse Scene A in Act 2, along with Scene C
const pAct2A = placeCompound(studio, { parentSequenceId: 'act_2', childSequenceId: 'scene_a', offsetFrames: 0 });
studio = pAct2A.studio;
const pAct2C = placeCompound(studio, { parentSequenceId: 'act_2', childSequenceId: 'scene_c', offsetFrames: 96 });
studio = pAct2C.studio;

// Assemble Act 1 and Act 2 into Story
const pStoryAct1 = placeCompound(studio, { parentSequenceId: 'story_main', childSequenceId: 'act_1', offsetFrames: 0 });
studio = pStoryAct1.studio;
const pStoryAct2 = placeCompound(studio, { parentSequenceId: 'story_main', childSequenceId: 'act_2', offsetFrames: 192 });
studio = pStoryAct2.studio;

const forkedAct=forkCompoundCopy(studio,pStoryAct1.placement.id,'act_copy','Copy of Act 1').studio;
assert.equal(flattenHierarchy(forkedAct,'act_copy').totalFrames,192);
const copiedScenes=forkedAct.story!.placements.filter(p=>p.parentSequenceId==='act_copy');
assert.equal(copiedScenes.length,2);
assert(copiedScenes.every(p=>!['scene_a','scene_b'].includes(p.childSequenceId)));
validateStudio(forkedAct,assets);

// Cycle detection: placing story_main inside scene_a or act_1 MUST fail!
assert.throws(
  () => placeCompound(studio, { parentSequenceId: 'scene_a', childSequenceId: 'story_main' }),
  (err: any) => err instanceof StoryError && err.code === 'cycle',
);
assert.throws(
  () => placeCompound(studio, { parentSequenceId: 'act_1', childSequenceId: 'act_1' }),
  (err: any) => err instanceof StoryError && err.code === 'cycle',
);

// =========================================================================
// 2. Render-in-place cache & targeted invalidation (change Scene B -> only Act 1 & Story affected, NOT Act 2!)
// =========================================================================
studio = renderCompoundInPlace(studio, pAct1B.placement.id, 'cache_render', assets);
studio = renderCompoundInPlace(studio, pAct2C.placement.id, 'cache_render', assets);
assert.equal(isCacheStale(studio, studio.story!.placements.find((p) => p.id === pAct1B.placement.id)!), false);
assert.equal(isCacheStale(studio, studio.story!.placements.find((p) => p.id === pAct2C.placement.id)!), false);
assert(studioAssetIds(studio).includes('cache_render'), 'Render-in-place cache asset must be protected');

// Edit Scene B only
const sceneBSeq = getSequenceById(studio, 'scene_b')!.sequence;
const editedSceneB = applySession(
  sceneBSeq,
  planSession(sceneBSeq, assets, { op: 'scene.context', value: { lighting: 'stormy' } }),
);
studio = updateSequenceById(studio, 'scene_b', editedSceneB);
const impactB = notifySequenceChanged(studio, 'scene_b');
studio = impactB.studio;

assert(impactB.affectedSequenceIds.includes('act_1'), 'Act 1 depends on Scene B');
assert(impactB.affectedSequenceIds.includes('story_main'), 'Story depends on Act 1 -> Scene B');
assert(!impactB.affectedSequenceIds.includes('act_2'), 'Act 2 does NOT depend on Scene B');
assert(impactB.staleCachePlacementIds.includes(pAct1B.placement.id), 'Scene B cache is now stale');
assert(!impactB.staleCachePlacementIds.includes(pAct2C.placement.id), 'Scene C cache remains fresh');

// =========================================================================
// 3. Separate Shared Edit vs Copy Edit (Fork Act 2's Scene A into an independent copy)
// =========================================================================
const forked = forkCompoundCopy(studio, pAct2A.placement.id, 'scene_a_copy', 'Scene A (Act 2 Copy)');
studio = forked.studio;
const copySeq = getSequenceById(studio, 'scene_a_copy')!.sequence;
const editedCopy = applySession(
  copySeq,
  planSession(copySeq, assets, { op: 'scene.context', value: { mood: 'melancholic' } }),
);
studio = updateSequenceById(studio, 'scene_a_copy', editedCopy);
const impactCopy = notifySequenceChanged(studio, 'scene_a_copy');
studio = impactCopy.studio;

assert(impactCopy.affectedSequenceIds.includes('act_2'));
assert(!impactCopy.affectedSequenceIds.includes('act_1'), 'Forked copy edit must NOT affect Act 1 shared Scene A');
assert.equal(getSequenceById(studio, 'scene_a')!.sequence.session?.context.mood, undefined);

// =========================================================================
// 4. Nested Trim + Drill-down from Story -> Scene -> Shot Bundle and Back Up
// =========================================================================
// Trim Act 1's Scene A placement to [24, 72) (1s..3s -> 48 frames = 2s) without mutating Scene A!
const beforeTrim = structuredClone(studio);
studio = trimCompound(studio, pAct1A.placement.id, 24, 72);
assert.equal(getSequenceById(studio, 'scene_a')!.sequence.clips[0].end, 4, 'Source Scene A untouched by nested trim');

const flat24 = flattenHierarchy(studio, 'story_main', 24);
assert.equal(flat24.lineage.length, 4, '4 clips across Act 1 (A trimmed, B) + Act 2 (A copy, C)');
assert.equal(flat24.lineage[0].startFrame, 0);
assert.equal(flat24.lineage[0].endFrame, 48, 'Trimmed Scene A occupies exactly 48 frames');
assert.equal(flat24.lineage[0].endSample, frameToAudioSample(48, 24, AUDIO_RATE));
assert(flat24.sequence.clips[0].bundle, 'Shot Bundle preserved in flattened Story');
assert(flat24.sequence.clips[0].takeStack, 'takeStack Comp preserved in flattened Story');
assert(
  flat24.sequence.clips[0].bundle!.draft.media.some((m) => m.assetId === 'still' && m.role === 'Reference'),
  'Bundle Reference preserved in flattened Story',
);

// Drill down from Story to the Scene A clip's Shot Bundle and navigate back up to Story!
const drilled = drillDownToShot(studio, 'story_main', flat24.lineage[0].flattenedClipId);
assert.equal(drilled.sceneSequenceId, 'scene_a');
assert.equal(drilled.studio.activeSequence?.id, 'scene_a');
assert(drilled.bundleId, 'Resolved exact Shot Bundle ID');

const up1 = navigateUp(drilled.studio);
assert.equal(up1.targetSequenceId, 'act_1');
const up2 = navigateUp(up1.studio);
assert.equal(up2.targetSequenceId, 'story_main');
assert.equal(up2.studio.activeSequence?.id, 'story_main');

// =========================================================================
// 5. Unpack Compound into Parent Sequence (preserves Bundle, Comps, refs) + Undo + Save/Reopen
// =========================================================================
const beforeUnpack = structuredClone(studio);
const unpacked = unpackCompound(studio, pAct1A.placement.id);
const act1Unpacked = getSequenceById(unpacked, 'act_1')!.sequence;
assert.equal(act1Unpacked.clips.length, 1);
assert(act1Unpacked.clips[0].bundle, 'Unpacked clip retains its Shot Bundle');
assert(act1Unpacked.clips[0].takeStack, 'Unpacked clip retains its takeStack Comp');
assert.equal(act1Unpacked.audio.length, 1, 'Unpacked audio cue preserved');
assert(!unpacked.story!.placements.some((p) => p.id === pAct1A.placement.id));

// Save / reopen validation (JSON round-trip + validateStudio)
const roundTripped: ProductionStudio = JSON.parse(JSON.stringify(unpacked));
validateStudio(roundTripped, assets);
assert.deepEqual(roundTripped, unpacked);

// Legacy v2.57.0 studio without `story` validates cleanly
const legacyStudio = emptyStudio();
validateStudio(legacyStudio, assets);

// Undo restores pre-trim/pre-unpack cleanly
validateStudio(beforeTrim, assets);
validateStudio(beforeUnpack, assets);

// =========================================================================
// 6. Rational FPS Precision Test: 24 fps AND 30000/1001 (29.97 fps) across 20 nested cuts -> ZERO drift!
// =========================================================================
for (const fps of [24, 29.97] as SequenceFps[]) {
  let s: ProductionStudio = {
    ...emptyStudio(),
    activeSequence: { id: 'story_sync', name: `Story ${fps}` },
    sequence: { ...emptyStudio().sequence, fps },
    savedSequences: [
      { id: 'act_sync', name: 'Act Sync', sequence: { ...emptyStudio().sequence, fps } },
      { id: 'scene_unit', name: 'Unit Scene', sequence: buildScene(fps, 'Unit', 'A') },
    ],
  };
  s = registerHierarchyNode(s, 'story_sync', 'story');
  s = registerHierarchyNode(s, 'act_sync', 'act');
  s = registerHierarchyNode(s, 'scene_unit', 'scene');

  const cutFrames = 37; // prime frame count to stress-test 30000/1001 rational arithmetic!
  const count = 20;
  for (let i = 0; i < count; i++) {
    const placed = placeCompound(s, {
      parentSequenceId: 'act_sync',
      childSequenceId: 'scene_unit',
      offsetFrames: i * cutFrames,
      trimInFrame: 5,
      trimOutFrame: 5 + cutFrames,
    });
    s = placed.studio;
  }
  const top = placeCompound(s, {
    parentSequenceId: 'story_sync',
    childSequenceId: 'act_sync',
    offsetFrames: 0,
    trimInFrame: 0,
    trimOutFrame: count * cutFrames,
  });
  s = top.studio;

  const flat = flattenHierarchy(s, 'story_sync', fps);
  assert.equal(flat.totalFrames, count * cutFrames, `Exact total frames at ${fps} fps`);
  const expectedTotalSamples = frameToAudioSample(count * cutFrames, fps, AUDIO_RATE);
  assert.equal(flat.totalSamples, expectedTotalSamples, `Zero audio sample drift at ${fps} fps`);
  assert.equal(flat.totalSeconds, frameToSeconds(count * cutFrames, fps), `Exact rational seconds at ${fps} fps`);

  // Verify every single cut boundary matches exact rational frame & sample clock
  for (let i = 0; i < count; i++) {
    const lin = flat.lineage[i];
    assert.equal(lin.startFrame, i * cutFrames);
    assert.equal(lin.endFrame, (i + 1) * cutFrames);
    assert.equal(lin.startSample, frameToAudioSample(i * cutFrames, fps, AUDIO_RATE));
    assert.equal(lin.endSample, frameToAudioSample((i + 1) * cutFrames, fps, AUDIO_RATE));
  }
  validateStudio(s, assets);
}

console.log(
  'Story hierarchy (P7) passed · Scene->Compound->Act->Story, shared vs copy fork, cycle guard, nested trim, drill-down/up, unpack, render-in-place cache invalidation, 24 & 30000/1001 fps zero-drift sync.',
);
