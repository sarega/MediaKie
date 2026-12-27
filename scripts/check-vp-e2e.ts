import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { emptyStudio, type ProductionAsset, type ProductionLibrary, type ProductionStudio } from '../src/models/assets';
import { applySession, planSession, type SessionCommand } from '../src/models/sessionCommands';
import { compileContinuation, continuityModels } from '../src/models/continuity';
import { AUDIO_RATE, sample } from '../src/models/productionSession';
import { agentApply, agentPlan, readProductionLibrary } from '../providers/agent-runtime';
import {
  drillDownToShot,
  flattenHierarchy,
  navigateUp,
  placeCompound,
  registerHierarchyNode,
} from '../src/models/storyHierarchy';
import {
  createPortablePostArchive,
  openPortablePostArchive,
  renderPostDelivery,
} from '../providers/post-delivery';
import { media, span } from './production-session-fixture';

const execFileAsync = promisify(execFile);

async function resolveBin(name: string) {
  const envVal = process.env[`${name.toUpperCase()}_PATH`];
  if (envVal) return envVal;
  const brew = `/opt/homebrew/bin/${name}`;
  return fs
    .access(brew)
    .then(() => brew)
    .catch(() => name);
}

async function makeToneWav(ffmpeg: string, file: string, freqHz: number, durSec: number) {
  await execFileAsync(ffmpeg, [
    '-nostdin',
    '-v',
    'error',
    '-y',
    '-f',
    'lavfi',
    '-i',
    `sine=frequency=${freqHz}:sample_rate=48000:duration=${durSec}`,
    '-af',
    'volume=0.25,aformat=channel_layouts=stereo',
    '-ar',
    '48000',
    '-ac',
    '2',
    '-c:a',
    'pcm_f32le',
    file,
  ]);
}

async function makeStillPng(ffmpeg: string, file: string) {
  await execFileAsync(ffmpeg, [
    '-nostdin',
    '-v',
    'error',
    '-y',
    '-f',
    'lavfi',
    '-i',
    'color=c=0x115577:s=320x180:d=0.1',
    '-frames:v',
    '1',
    file,
  ]);
}

async function makeVideoMp4(ffmpeg: string, file: string, color: string, durSec: number) {
  await execFileAsync(ffmpeg, [
    '-nostdin',
    '-v',
    'error',
    '-y',
    '-f',
    'lavfi',
    '-i',
    `color=c=${color}:s=320x180:r=24:d=${durSec}`,
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    file,
  ]);
}

const ffmpeg = await resolveBin('ffmpeg');
const ffprobe = await resolveBin('ffprobe');
const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'mediakie-e2e-'));

try {
  const projDir = path.join(tmpRoot, 'e2e-source-project');
  await fs.mkdir(projDir, { recursive: true });

  // Synthesize local fixture media (zero external provider calls, zero credits)
  const files = new Map<string, string>();
  const mk = (id: string, name: string) => {
    const p = path.join(projDir, name);
    files.set(id, p);
    return p;
  };
  await Promise.all([
    makeToneWav(ffmpeg, mk('guide', 'guide.wav'), 1200, 4),
    makeToneWav(ffmpeg, mk('dx', 'dx.wav'), 330, 4),
    makeToneWav(ffmpeg, mk('fx', 'fx.wav'), 880, 4),
    makeToneWav(ffmpeg, mk('mx', 'mx.wav'), 220, 4),
    makeStillPng(ffmpeg, mk('still', 'still.png')),
    makeStillPng(ffmpeg, mk('edge1', 'edge1.png')),
    makeStillPng(ffmpeg, mk('edge2', 'edge2.png')),
    makeVideoMp4(ffmpeg, mk('shot1', 'shot1.mp4'), '0xaa2222', 4),
    makeVideoMp4(ffmpeg, mk('shot2', 'shot2.mp4'), '0x2222aa', 4),
    makeVideoMp4(ffmpeg, mk('bridge', 'bridge.mp4'), '0x22aa22', 4),
  ]);

  const assets: ProductionAsset[] = [
    media('guide', 'audio', 4),
    media('dx', 'audio', 4),
    media('fx', 'audio', 4),
    media('mx', 'audio', 4),
    media('still', 'image'),
    media('edge1', 'image'),
    media('edge2', 'image'),
    media('shot1', 'video', 4),
    media('shot2', 'video', 4),
    media('bridge', 'video', 4),
  ];

  // 1. P5 + P6: Import PromptPrim v1 script & build Guide + Animatic via Agent Runtime (0 external calls, 0 credits)
  const initLib: ProductionLibrary = {
    schemaVersion: 1,
    revision: 1,
    assets,
    studio: emptyStudio(),
  };
  await fs.writeFile(path.join(projDir, 'production.json'), JSON.stringify(initLib, null, 2));

  const pkgText = await fs.readFile(
    path.resolve('docs/virtual-production/production-package.example.json'),
    'utf8',
  );
  const plan1 = await agentPlan(
    projDir,
    {
      kind: 'guide-and-animatic',
      pack: pkgText,
      stillAssetId: 'still',
      guideAudioAssetId: 'guide',
      slotDurationSec: 4,
    },
    { actor: 'e2e-agent', persistPlan: true },
  );
  assert.equal(plan1.externalCalls, 0);
  assert.equal(plan1.maxCost.credits, 0);

  await agentApply(projDir, {
    planId: plan1.planId,
    approval: { planId: plan1.planId, planHash: plan1.planHash, baseRevision: 1 },
    idempotencyKey: 'e2e-guide-animatic',
    policy: { actor: 'e2e-agent', permissions: ['read', 'plan', 'draft.edit'] },
  });

  // 2. P1–P4: Upgrade Scene with real Dialogue/FX/MX stems, Shot Bundles, and a muted Bridge Shot
  const afterAnimatic = await readProductionLibrary(projDir);
  let sceneSeq = afterAnimatic.studio!.sequence;
  const runScene = (cmd: SessionCommand) => {
    sceneSeq = applySession(sceneSeq, planSession(sceneSeq, assets, cmd));
  };
  // Add Dialogue, FX, MX cues alongside the existing Guide cues
  runScene({ op: 'audio.add', assetId: 'dx', department: 'Dialogue', offset: 0, text: 'บทพูดจริง' });
  runScene({ op: 'audio.add', assetId: 'fx', department: 'SFX', offset: 0 });
  runScene({ op: 'audio.add', assetId: 'mx', department: 'Music', offset: 0 });

  // Build a second scene with two video shots separated by a 3s gap and place a muted Continuity Bridge (P4)
  let bridgeScene = emptyStudio().sequence;
  const runBridge = (cmd: SessionCommand) => {
    bridgeScene = applySession(bridgeScene, planSession(bridgeScene, assets, cmd));
  };
  runBridge({ op: 'shot.add', assetId: 'shot1', range: span(0, 4) });
  runBridge({ op: 'shot.add', assetId: 'shot2', range: span(7, 11) });
  const leftId = bridgeScene.clips[0].id;
  const compiledBridge = compileContinuation(
    bridgeScene,
    {
      leftId,
      bridge: true,
      seconds: 5,
      modelId: continuityModels()[0].logicalId,
      direction: 'smooth transition across gap',
      choices: {},
    },
    ['edge1', 'edge2'],
  );
  runBridge({ op: 'continuity.request', request: compiledBridge });
  const bridgeAsset = assets.find((a) => a.id === 'bridge')!;
  bridgeAsset.generationLogId = compiledBridge.id;
  runBridge({ op: 'continuity.place', id: compiledBridge.id, assetId: 'bridge' });
  assert.equal(bridgeScene.clips.length, 3, 'Left + muted Bridge + Right on V1');
  assert.equal(bridgeScene.clips[1].bundle?.draft.muteOriginal, true, 'Bridge placed muted');

  // 3. P7: Assemble Scene 1 (Animatic + Audio) & Scene 2 (Bridge) -> Act 1 -> Story
  let studio: ProductionStudio = {
    ...emptyStudio(),
    activeSequence: { id: 'story_e2e', name: 'E2E Story' },
    sequence: { ...emptyStudio().sequence, fps: 24 },
    savedSequences: [
      { id: 'act_e2e', name: 'Act 1', sequence: { ...emptyStudio().sequence, fps: 24 } },
      { id: 'scene_script', name: 'Scene 1 (Script)', sequence: sceneSeq },
      { id: 'scene_bridge', name: 'Scene 2 (Bridge)', sequence: bridgeScene },
    ],
  };
  studio = registerHierarchyNode(studio, 'story_e2e', 'story');
  studio = registerHierarchyNode(studio, 'act_e2e', 'act');
  studio = registerHierarchyNode(studio, 'scene_script', 'scene');
  studio = registerHierarchyNode(studio, 'scene_bridge', 'scene');

  const p1 = placeCompound(studio, { parentSequenceId: 'act_e2e', childSequenceId: 'scene_script', offsetFrames: 0 });
  studio = p1.studio;
  const p2 = placeCompound(studio, { parentSequenceId: 'act_e2e', childSequenceId: 'scene_bridge', offsetFrames: 96 });
  studio = p2.studio;
  const pTop = placeCompound(studio, { parentSequenceId: 'story_e2e', childSequenceId: 'act_e2e', offsetFrames: 0 });
  studio = pTop.studio;

  // Flatten Story and verify Drill-down from Story -> Scene -> Shot Bundle & Back Up
  const flatStory = flattenHierarchy(studio, 'story_e2e', 24);
  assert(flatStory.lineage.length >= 5, 'Flattened story contains all shots from both scenes');
  const drilled = drillDownToShot(studio, 'story_e2e', flatStory.lineage[0].flattenedClipId);
  assert.equal(drilled.sceneSequenceId, 'scene_script');
  const backUp = navigateUp(navigateUp(drilled.studio).studio);
  assert.equal(backUp.studio.activeSequence?.id, 'story_e2e');

  // 4. P8: Render DX, FX, MX, M&E, Full Mix stems from the flattened Story -> Portable Archive -> Delete Source -> Reopen!
  const deliveryDir = path.join(tmpRoot, 'e2e-stems');
  const delivered = await renderPostDelivery({
    projectId: 'e2e-story',
    sequence: flatStory.sequence,
    assets,
    files,
    outputDir: deliveryDir,
    includeMaster: true,
    ffmpegPath: ffmpeg,
    ffprobePath: ffprobe,
  });
  assert.equal(delivered.stems.length, 6);
  assert(delivered.stems.every((s) => s.sampleRate === AUDIO_RATE && s.sampleCount === delivered.plan.totalSamples));
  assert(delivered.plan.excludedGuides.length >= 2, 'All script guide tracks excluded from Final delivery');

  const archivePath = path.join(tmpRoot, 'e2e-delivery.zip');
  await createPortablePostArchive({
    projectId: 'e2e-story',
    studio: { ...studio, sequence: flatStory.sequence },
    assets,
    files,
    stems: delivered.stems,
    manifest: delivered.manifest,
    archivePath,
  });

  // Delete source project completely so original paths are unreachable
  await fs.rm(projDir, { recursive: true, force: true });

  const isolatedDir = path.join(tmpRoot, 'e2e-reopened');
  const reopened = await openPortablePostArchive(archivePath, isolatedDir);
  assert.equal(reopened.manifest.stems.length, 6);
  assert.equal(reopened.library.assets.length, assets.length);

  console.log(
    `Full E2E Pipeline (P3–P8) passed · Script -> Guide+Animatic (CLI) -> Bundle -> Muted Bridge -> Scene->Act->Story (${flatStory.totalFrames}f) -> 6 aligned 48kHz stems -> Portable Archive reopened in isolated project.`,
  );
} finally {
  await fs.rm(tmpRoot, { recursive: true, force: true });
}
