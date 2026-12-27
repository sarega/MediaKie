import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { installProductionExport } from '../providers/production-export';
import { emptyStudio, type ProductionLibrary, type ProductionSequence } from '../src/models/assets';
import { pilot, pilotAssets, span, tones } from './production-session-fixture';
import { applySession, planSession, type SessionCommand } from '../src/models/sessionCommands';
import { planSound } from '../src/models/soundPlan';
import { sample } from '../src/models/productionSession';
import { compSequence, swipe } from '../src/models/takeStack';
const run = promisify(execFile);
const ffmpeg =
  process.env.FFMPEG_PATH ||
  (await fs.access('/opt/homebrew/bin/ffmpeg').then(
    () => '/opt/homebrew/bin/ffmpeg',
    () => 'ffmpeg',
  ));
const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mediakie-radio-'));

function energy(pcm: Buffer, start: number, hz: number) {
  let re = 0,
    im = 0;
  for (let i = 0; i < 4800; i++) {
    const x = pcm.readInt16LE(4 * (sample(start) + i)),
      phase = (2 * Math.PI * i * hz) / 48000;
    re += x * Math.cos(phase);
    im += x * Math.sin(phase);
  }
  return Math.hypot(re, im) / 4800;
}
try {
  let data: ProductionLibrary = {
    schemaVersion: 1,
    revision: 1,
    studio: emptyStudio(),
    assets: structuredClone(pilotAssets),
  };
  for (const asset of data.assets) {
    if (asset.kind === 'audio')
      await run(ffmpeg, [
        '-v',
        'error',
        '-f',
        'lavfi',
        '-i',
        'sine=frequency=' + tones[asset.id] + ':sample_rate=48000:duration=' + asset.metadata.duration,
        path.join(root, asset.id + '.wav'),
      ]);
  }
  await run(ffmpeg, [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'color=red:s=160x90:r=24:d=4',
    '-f',
    'lavfi',
    '-i',
    'sine=frequency=2500:sample_rate=48000:duration=4',
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    path.join(root, 'camera.mp4'),
  ]);
  const routes = new Map<string, Function>();
  const app = {
    locals: {},
    get: (r: string, h: Function) => routes.set('GET ' + r, h),
    post: (r: string | string[], h: Function) => {
      for (const x of [r].flat()) routes.set('POST ' + x, h);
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
  async function call(method: string, route: string, body: any, jobId?: string) {
    let status = 200,
      result: any;
    const res = {
      once() {},
      set() {
        return this;
      },
      setHeader() {},
      type() {
        return this;
      },
      status(n: number) {
        status = n;
        return this;
      },
      send(v: any) {
        result = v;
      },
      json(v: any) {
        result = v;
      },
      sendFile(v: string) {
        result = v;
      },
    };
    await routes.get(method + ' /api/projects/:projectId/sequence/' + route)!(
      { path: '/api/projects/test/sequence/' + route, params: { projectId: 'test', jobId }, query: {}, body },
      res,
    );
    if (status >= 400) throw Error(status + ' ' + JSON.stringify(result));
    return result;
  }
  async function listen(sequence: ProductionSequence, monitor = 'dialogue', range = span(0, 72)) {
    const wav: Buffer = await call('POST', 'radio-play', { revision: data.revision, sequence, monitor, ...range });
    const dataIndex = wav.indexOf(Buffer.from('data'));
    assert(dataIndex > 0);
    const pcm = wav.subarray(dataIndex + 8);
    assert.equal(pcm.length, (range.to - range.from) * 4);
    return pcm;
  }
  const { animatic, audioOnly } = pilot();
  const dx = await listen(audioOnly);
  const saved = path.join(root, 'session.json');
  await fs.writeFile(saved, JSON.stringify(animatic));
  const reopened: ProductionSequence = JSON.parse(await fs.readFile(saved, 'utf8'));
  assert(dx.equals(await listen(reopened)));
  reopened.clips[1].end -= 1;
  reopened.clips[2].offset -= 1;
  reopened.clips[2].end += 1;
  assert(dx.equals(await listen(reopened)), 'DX changed across a retimed reaction cut');
  const full = await listen(animatic, 'radio'),
    final = await listen(animatic, 'final');
  assert(energy(full, 1, tones.guide) > 100);
  assert(energy(final, 1, tones.guide) < 1);
  assert(energy(final, 1, tones.rain) > 100);
  const one = await listen(animatic, 'dialogue', span(20.5, 25.5));
  assert(one.equals(dx.subarray(sample(20.5) * 4, sample(25.5) * 4)));
  let q = animatic;
  const edit = (cmd: SessionCommand) => {
    q = applySession(q, planSession(q, data.assets, cmd));
  };
  const actor = q.audio[1];
  edit({ op: 'audio.edit', audioId: actor.id, offset: sample(21.5) });
  const moved = await listen(q);
  assert(moved.subarray(0, sample(21) * 4).equals(dx.subarray(0, sample(21) * 4)));
  assert(moved.subarray(sample(21.5) * 4, sample(25) * 4).equals(dx.subarray(sample(21) * 4, sample(24.5) * 4)));
  assert(energy(moved, 21.2, tones.B) < 1);
  await assert.rejects(
    call('POST', 'radio-play', { revision: 0, sequence: q, monitor: 'radio', ...span(0, 1) }),
    /409/,
  );
  await assert.rejects(listen(q, 'dialogue', span(-1, 2)), /400/);
  assert.equal((await fs.readdir(root)).filter((f) => f.startsWith('studio-radio-')).length, 0);
  q = emptyStudio().sequence;
  edit({ op: 'shot.add', assetId: 'camera', range: span(0, 4) });
  const clipId = q.clips[0].id;
  edit({ op: 'bundle.original', clipId, muted: true });
  edit({ op: 'audio.add', clipId, assetId: 'B', offset: 0, department: 'Dialogue' });
  const audioId = q.clips[0].bundle.draft.audio[0].id;
  edit({ op: 'take.add', clipId, audioId, assetId: 'word' });
  const takeId = q.clips[0].bundle.draft.audio[0].cue.takes[1].id;
  edit({ op: 'comp.use', clipId, audioId, takeId, range: span(1, 1.5), sourceIn: 0 });
  edit({ op: 'audio.add', clipId, assetId: 'fx', offset: sample(2), department: 'SFX' });
  edit({ op: 'audio.add', assetId: 'guide', offset: 0, department: 'Voice', guide: true });
  data.studio = { ...emptyStudio(), sequence: q };
  const pcm = await listen(q, 'final', span(0, 4));
  assert(energy(pcm, 1.1, tones.word) > 100 && energy(pcm, 1.1, tones.B) < 1);
  for (const kind of ['preview', 'export']) {
    let job = await call('POST', kind, {
      revision: data.revision,
      hardware: false,
      ...(kind === 'preview' ? { sequence: compSequence(q) } : {}),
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
    const audio = (
      await run(ffmpeg, ['-v', 'error', '-i', file, '-vn', '-ac', '2', '-ar', '48000', '-f', 's16le', 'pipe:1'], {
        encoding: 'buffer',
        maxBuffer: 2000000,
      })
    ).stdout;
    assert(Math.abs(audio.length / 4 - sample(4)) < 1500, kind + ' leaked guide tail');
    for (const time of [0.2, 1.2, 1.7, 2.1, 3.7]) {
      assert(energy(audio, time, 2500) < 3, kind + ' embedded audio leaked');
      assert(energy(audio, time, tones.guide) < 3, kind + ' guide leaked');
      assert(
        energy(audio, time, time === 1.2 ? tones.word : tones.B) > 100,
        kind + ' wrong dialogue take at ' + time,
      );
      assert(energy(audio, time, time === 1.2 ? tones.B : tones.word) < 3, kind + ' doubled speech at ' + time);
    }
    assert(energy(audio, 2.1, tones.fx) > 100, kind + ' missing SFX');
  }
  const source = async (material: string) =>
    call('POST', 'shot-source', { material, clipId, sequence: q, revision: data.revision });
  const before = data.revision;
  const picture = await source('video');
  const movie = path.join(root, 'picture.mp4');
  await fs.writeFile(movie, picture);
  assert.equal(
    (
      await run(process.env.FFPROBE_PATH || 'ffprobe', [
        '-v',
        'error',
        '-show_entries',
        'stream=codec_type',
        '-of',
        'csv=p=0',
        movie,
      ])
    ).stdout.trim(),
    'video',
  );
  const embedded = await source('audio');
  const original = embedded.subarray(embedded.indexOf(Buffer.from('data')) + 8);
  assert(energy(original, 1.1, 2500) > 100 && energy(original, 1.1, tones.word) < 2);
  await run(ffmpeg, [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'color=blue:s=160x90:r=24:d=4',
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    path.join(root, 'angle.mp4'),
  ]);
  edit({ op: 'picture.add', clipId, assetId: 'angle' });
  const camera = q.clips[0],
    stack = camera.takeStack;
  camera.takeStack = swipe(stack, stack.imports.at(-1).id, 'angle', 96, 95, 96, 0);
  for (const end of ['first', 'last']) {
    const png = await source(end);
    assert.equal(png.subarray(1, 4).toString(), 'PNG');
    const file = path.join(root, end + '.png');
    await fs.writeFile(file, png);
    const { stdout: color } = await run(
      ffmpeg,
      ['-v', 'error', '-i', file, '-vf', 'scale=1:1', '-pix_fmt', 'rgb24', '-f', 'rawvideo', 'pipe:1'],
      { encoding: 'buffer' },
    );
    assert(
      end === 'first' ? color[0] > 190 && color[2] < 40 : color[0] < 40 && color[2] > 190,
      'Wrong comp frame ' + end + ' ' + color.toString('hex'),
    );
  }
  await assert.rejects(
    call('POST', 'shot-source', { material: 'first', clipId, sequence: q, revision: data.revision - 1 }),
    /409/,
  );
  console.log('Boundary PNGs passed · red first frame and blue one-frame comp at the tail.');
  assert.equal(data.revision, before);
  if (process.platform === 'darwin') {
    const { voices } = await call('GET', 'sound-options', {});
    const voice = voices.find((v) => v.locale === 'th_TH') ?? voices[0];
    if (voice) {
      const request = planSound(q, data.assets, {
        mode: 'guide',
        text: voice.locale === 'th_TH' ? 'สวัสดีครับ' : 'Testing guide',
        voice: voice.name,
        offset: 0,
        department: 'Voice',
        duration: 0,
      });
      edit({ op: 'sound.request', request });
      data.studio.sequence = q;
      const updated = await call('POST', 'sound', { requestId: request.id, revision: data.revision });
      const guide = updated.assets[0];
      assert(guide.metadata.duration > 0);
      edit({ op: 'sound.place', id: request.id, assetId: guide.id, department: 'Voice', asTake: false });
      assert(!compSequence(q).audio.some((a) => a.assetId === guide.id));
      console.log('Local speech guide passed', voice.name, guide.metadata.duration);
    }
  }
  console.log(
    'Radio Play and export passed · 72 s at 48 kHz, PCM-identical DX after picture trim and reload, 24000 sample move, exact guide bounce, picture mute, alternate word, effects, guide excluded in preview/export.',
  );
} finally {
  await fs.rm(root, { recursive: true, force: true });
}
