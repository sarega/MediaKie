import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { installProductionExport } from '../providers/production-export';
import { emptyStudio, type ProductionLibrary } from '../src/models/assets';
import { compSequence, swipe, type Stack } from '../src/models/takeStack';
import { sequenceFrameAt } from '../src/models/sequence';

const run = promisify(execFile);
const ffmpeg =
  process.env.FFMPEG_PATH ||
  (await fs.access('/opt/homebrew/bin/ffmpeg').then(
    () => '/opt/homebrew/bin/ffmpeg',
    () => 'ffmpeg',
  ));
const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mediakie-comp-test-'));
try {
  const colors = ['red', 'green', 'blue', 'white', 'yellow'];
  const tones = [440, 660, 880, 1100, 1320];
  const ids = ['t1', 't2', 't3', 't4', 't5'];
  let data: ProductionLibrary = { schemaVersion: 1, revision: 1, studio: emptyStudio(), assets: [] };
  for (const [i, id] of ids.entries()) {
    const filename = id + '.mp4';
    await run(ffmpeg, [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=c=' + colors[i] + ':s=160x90:r=24:d=10',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=' + tones[i] + ':sample_rate=48000:duration=10',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-shortest',
      path.join(root, filename),
    ]);
    data.assets.push({
      id,
      name: id,
      kind: 'video',
      role: 'video',
      source: 'generated',
      tags: [],
      createdAt: '',
      url: '/library/' + filename,
      metadata: { duration: 10, width: 160, height: 90, fps: 24 },
    });
  }
  let stack: Stack = {
    shotId: 'shot',
    active: '1',
    fps: 24,
    frames: 240,
    comps: [
      {
        id: '1',
        segments: [{ startFrame: 0, endFrame: 240, sourceInFrame: 0, sourceFrames: 240, takeId: 't1', assetId: 't1' }],
      },
    ],
  };
  stack = swipe(stack, 't3', 't3', 240, 48, 144);
  stack = swipe(stack, 't5', 't5', 240, 144, 192);
  stack = swipe(stack, 't2', 't2', 240, 192, 240);
  const q = data.studio!.sequence;
  q.clips = [{ id: 'single', assetId: 't1', start: 0, end: 10, volume: 1, takeStack: stack }];
  const playback = compSequence(q);
  const expected = (f: number) => (f < 48 ? 0 : f < 144 ? 2 : f < 192 ? 4 : 1);
  for (let f = 0; f < 240; f++) {
    const at = sequenceFrameAt(playback.clips, f / 24, 24)!;
    assert.equal(at.clip.assetId, ids[expected(f)]);
    assert.equal(Math.round(at.sourceTime * 24), f);
  }
  const routes = new Map<string, Function>();
  const app = {
    locals: {},
    get: (r: string, h: Function) => routes.set('GET ' + r, h),
    post: (rs: string | string[], h: Function) => {
      for (const r of [rs].flat()) routes.set('POST ' + r, h);
    },
  };
  installProductionExport(app as any, {
    scratch: root,
    cacheDir: path.join(root, 'cache'),
    projectId: () => 'test',
    libraryDir: () => root,
    libraryUrl: (_, f) => '/library/' + f,
    resolveFile: (url) => path.join(root, path.basename(url)),
    lock: (_, task) => task(),
    reconcile: async () => data,
    write: async (_, next) => {
      data = next;
    },
  });
  async function call(method: string, route: string, body: any = {}, jobId?: string) {
    let status = 200,
      result: any;
    const res = {
      status(n: number) {
        status = n;
        return this;
      },
      json(v: any) {
        result = v;
        return this;
      },
      setHeader() {},
      sendFile(file: string) {
        result = file;
      },
    };
    await routes.get(method + ' /api/projects/:projectId/sequence/' + route)!(
      { path: '/api/projects/test/sequence/' + route, params: { projectId: 'test', jobId }, query: {}, body },
      res,
    );
    assert.ok(status < 400, JSON.stringify(result));
    return result;
  }
  for (const kind of ['preview', 'export']) {
    let job = await call('POST', kind, {
      revision: data.revision,
      hardware: false,
      ...(kind === 'preview' ? { sequence: playback } : {}),
    });
    for (let i = 0; job.status === 'rendering' && i < 1200; i++) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      job = await call('GET', 'export/:jobId', {}, job.id);
    }
    assert.equal(job.status, 'completed', job.error);
    const file =
      kind === 'preview'
        ? await call('GET', 'export/:jobId/media', {}, job.id)
        : path.join(root, path.basename(job.url));
    const decode = async (args: string[]) =>
      (await run(ffmpeg, ['-v', 'error', '-i', file, ...args, 'pipe:1'], { encoding: 'buffer', maxBuffer: 4000000 }))
        .stdout;
    const rgb = await decode(['-an', '-vf', 'scale=1:1', '-pix_fmt', 'rgb24', '-f', 'rawvideo']);
    const pcm = await decode(['-vn', '-ac', '1', '-ar', '48000', '-f', 'f32le']);
    assert.equal(rgb.length / 3, 240, kind + ' frame count');
    assert.ok(pcm.length >= 480000 * 4 - 4, 'missing audio');
    const palette = [
      [255, 0, 0],
      [0, 128, 0],
      [0, 0, 255],
      [255, 255, 255],
      [255, 255, 0],
    ];
    for (let f = 0; f < 240; f++) {
      const samples = rgb.subarray(f * 3, f * 3 + 3);
      assert.ok(
        palette[expected(f)].every((v, k) => Math.abs(samples[k] - v) < 36),
        kind + ' RGB at ' + f + ': ' + samples.join(','),
      );
    }
    // Inspect the interior of each frame before and after a cut. Avoid encoder transients on frame edges.
    for (const f of [1, 47, 48, 143, 144, 191, 192, 238]) {
      const energies = tones.map((hz) => {
        let re = 0,
          im = 0;
        for (let n = 250; n < 1750; n++) {
          const x = pcm.readFloatLE(4 * (2000 * f + n)),
            angle = (2 * Math.PI * n * hz) / 48000;
          re += x * Math.cos(angle);
          im += x * Math.sin(angle);
        }
        return Math.hypot(re, im);
      });
      assert.ok(
        energies[expected(f)] > 1 && energies.indexOf(Math.max(...energies)) === expected(f),
        kind + ' tone at ' + f + ': ' + energies.map((x) => x.toFixed(2)),
      );
    }
    assert.equal(data.studio!.sequence.clips.length, 1);
    console.log(kind + ' passed: 240 pictures and audio across T1 / T3 / T5 / T2 at 48, 144, 192.');
  }
} finally {
  await fs.rm(root, { recursive: true, force: true });
}
