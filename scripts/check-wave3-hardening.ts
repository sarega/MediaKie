import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import {
  NO_MUSIC_PROMPT_CLAUSE,
  applyNoMusicNegativePrompt,
  applySceneRulesToPrompt,
  composeSceneRuleLines,
  resolveTrackMentions,
  validSceneRules,
} from '../src/models/sceneRules';
import { MODEL_REGISTRY } from '../src/models/registry';
import { installProductionExport } from '../providers/production-export';
import { emptyStudio, type ProductionLibrary } from '../src/models/assets';

const run = promisify(execFile);
const ffmpeg =
  process.env.FFMPEG_PATH ||
  (await fs.access('/opt/homebrew/bin/ffmpeg').then(() => '/opt/homebrew/bin/ffmpeg').catch(() => 'ffmpeg'));

// 1. Dead Clypra code removed
for (const deadPath of ['src/components/ClypraEditorHost.tsx', 'src/editor/clypra']) {
  const exists = await fs.access(path.resolve(deadPath)).then(() => true).catch(() => false);
  assert.equal(exists, false, `Expected dead code ${deadPath} to be removed`);
}
console.log('Wave3: Dead Clypra code cleanup verified.');

// 2. sceneRules: compose, apply, negative prompt, validation, and single-pass resolveTrackMentions
assert.equal(validSceneRules({ noMusic: true, oneShot: true, customRules: 'Keep rain' }), true);
assert.equal(validSceneRules({ noMusic: 'yes' }), false);

const composed = composeSceneRuleLines({
  noMusic: true,
  oneShot: true,
  firstPersonPov: true,
  strictContinuity: true,
  customRules: 'Neon reflections on wet asphalt',
});
assert.ok(composed.prefixLines.length >= 4);
assert.equal(composed.audioLine, NO_MUSIC_PROMPT_CLAUSE);

const applied = applySceneRulesToPrompt('Hero walks through alley', { noMusic: true, oneShot: true });
assert.ok(applied.includes('Hero walks through alley'));
assert.ok(applied.includes(NO_MUSIC_PROMPT_CLAUSE));

const negModel = MODEL_REGISTRY.find((m) => m.params?.some((p) => p.key === 'negative_prompt'));
if (negModel) {
  const withNeg = applyNoMusicNegativePrompt({ negative_prompt: 'blurry' }, negModel, true);
  assert.ok(String(withNeg.negative_prompt).toLowerCase().includes('music'));
}

// Single-pass mention resolution: colliding track names ("Pam" -> @Image1 and "Image1" -> @Image2) must NOT double-replace!
const manifest = [
  { status: 'included', roleSlot: 'reference', tag: '@Image1', trackLabels: ['Pam'], roles: ['Character'] },
  { status: 'included', roleSlot: 'reference', tag: '@Image2', trackLabels: ['Image1'], roles: ['Object'] },
  { status: 'included', roleSlot: 'reference', tag: '@Image3', trackLabels: ['Hotel Room'], roles: ['Location'] },
];
const resolved = resolveTrackMentions('@Pam enters @Hotel_Room holding @Image1.', manifest);
assert.equal(
  resolved,
  '@Image1 (Pam) enters @Image3 (Hotel Room) holding @Image2 (Image1).',
  `Single-pass mention resolution failed: ${resolved}`,
);
console.log('Wave3: sceneRules + single-pass resolveTrackMentions (no double-replacement) passed.');

// 3. Keyframe transform export with scale=3.0 (zoom-in >= 1.0x uses 1x pad, never hits zoompan z=10 clamp)
const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mediakie-wave3-kf-'));
try {
  const libDir = path.join(root, 'lib');
  await fs.mkdir(libDir, { recursive: true });
  const srcVid = path.join(libDir, 'src.mp4');
  await run(ffmpeg, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc=s=320x180:r=24:d=2', '-pix_fmt', 'yuv420p', srcVid]);

  let data: ProductionLibrary = {
    schemaVersion: 1,
    revision: 1,
    assets: [
      { id: 'v1', name: 'src', kind: 'video', role: 'video', source: 'imported', tags: [], createdAt: '', url: '/library/src.mp4', metadata: { width: 320, height: 180, duration: 2, fps: 24 } },
    ],
    studio: {
      ...emptyStudio(),
      sequence: {
        ...emptyStudio().sequence,
        fps: 24,
        ratio: '16:9',
        resolution: '720p',
        clips: [
          {
            id: 'c1',
            assetId: 'v1',
            start: 0,
            end: 2,
            volume: 1,
            matchPrevious: false,
            keyframes: [
              { time: 0, scale: 1.0, x: 0, y: 0 },
              { time: 2, scale: 3.0, x: 10, y: -10 },
            ],
          },
        ],
      },
    },
  };

  const routes = new Map<string, Function>();
  const mockApp = {
    locals: {},
    post: (rs: string | string[], h: Function) => { for (const r of Array.isArray(rs) ? rs : [rs]) routes.set('POST ' + r, h); },
    get: (r: string, h: Function) => routes.set('GET ' + r, h),
  };
  installProductionExport(mockApp as any, {
    cacheDir: path.join(root, 'cache'),
    projectId: (x) => (x === 'test' ? 'test' : null),
    libraryDir: () => libDir,
    libraryUrl: (_id, f) => '/library/' + f,
    resolveFile: (u) => path.join(libDir, path.basename(u)),
    lock: async (_id, task) => task(),
    reconcile: async () => data,
    write: async (_id, next) => { data = next; },
  });

  const callExp = async (method: string, route: string, body: any = {}, jobId?: string) => {
    let status = 200;
    let resBody: any;
    const res = { status(c: number) { status = c; return this; }, json(v: any) { resBody = v; return this; }, setHeader() {} };
    await routes.get(method + ' /api/projects/:projectId/sequence/' + route)!(
      { path: '/api/projects/test/sequence/' + route, params: { projectId: 'test', jobId }, body, query: {} },
      res,
    );
    return { status, body: resBody };
  };

  const started = await callExp('POST', 'export', { revision: 1, profile: 'standard', hardware: false });
  assert.equal(started.status, 202);
  let job: any;
  for (let i = 0; i < 300; i++) {
    job = (await callExp('GET', 'export/:jobId', {}, started.body.id)).body;
    if (job.status !== 'rendering') break;
    await new Promise((r) => setTimeout(r, 50));
  }
  assert.equal(job.status, 'completed', `3.0x keyframe export failed: ${job.error}`);
  console.log('Wave3: Optimized 1x-pad 3.0x keyframe export passed.');
} finally {
  await fs.rm(root, { recursive: true, force: true });
}
