import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
import { emptyStudio, type ProductionSequence } from '../../src/models/assets';
import { directPlaybackPlan } from '../../src/models/directPlayback';
import { nativeSegments } from '../../src/models/macMonitor';
import { tempo } from '../../providers/tempo';
const exec = promisify(execFile);

// Clicks are 20 ms long. Merge threshold crossings in the same click, including
// ringing introduced by AAC and the rate converter.
function onsets(pcm: Buffer) {
  const times: number[] = [];
  let last = -48000;
  for (let i = 0; i < pcm.length / 2; i++) {
    if (Math.abs(pcm.readInt16LE(i * 2)) < 1000) continue;
    if (i - last > 4800) times.push(Math.round(i / 48));
    last = i;
  }
  return times;
}
function compare(actual: number[], expected: number[]) {
  if (actual.length !== expected.length) return null;
  return Math.max(0, ...actual.map((n, i) => Math.abs(n - expected[i])));
}
export async function sync(root: string, bin: (cmd: string) => string, call: (...args: any[]) => Promise<any>) {
  if (process.platform !== 'darwin') throw Error('AVFoundation requires macOS');
  const probe = join(root, 'probe'),
    source = join(root, 'flash.mp4'),
    input = join(root, 'recipe.json'),
    out = join(root, 'native.s16');
  await exec('clang', [
    '-fobjc-arc',
    '-fblocks',
    '-Wno-deprecated-declarations',
    '-O2',
    'src-tauri/native/audio-probe.m',
    'src-tauri/native/compositor.m',
    ...[
      'Foundation',
      'AVFoundation',
      'CoreMedia',
      'CoreVideo',
      'CoreGraphics',
      'CoreImage',
      'Metal',
      'AudioToolbox',
    ].flatMap((n) => ['-framework', n]),
    '-o',
    probe,
  ]);
  await exec(bin('ffmpeg'), [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'color=black:s=1280x720:r=30:d=16',
    '-f',
    'lavfi',
    '-i',
    'aevalsrc=if(between(mod(t\\,1)\\,0.40\\,0.42)\\,0.45*sin(2*PI*1000*t)\\,0):s=48000:d=16',
    '-vf',
    "drawbox=c=white:t=fill:enable='between(mod(n,30),12,14)'",
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-c:a',
    'aac',
    source,
  ]);
  const initial = await call('/production');
  const lib = await call('/assets/import', await readFile(source), 'POST', {
    'X-File-Name': 'flash.mp4',
    'X-Library-Revision': String(initial.revision),
  });
  const a = { assetId: lib.assets[0].id, id: 'a', start: 0.2, end: 1.2, volume: 0.75 };
  const b = { ...a, id: 'b', start: 1.2, end: 3.2 };
  const base: ProductionSequence = { ...emptyStudio().sequence, fps: 30, resolution: '720p', clips: [a, b] };
  const cases: [string, ProductionSequence, number[]][] = [
    ['trim', base, [200, 1200, 2200]],
    ['gap', { ...base, clips: [a, { ...b, offset: 1.5 }] }, [200, 1700, 2700]],
    ['muted', { ...base, clips: [{ ...a, muted: true }, b] }, [1200, 2200]],
    [
      'overlay',
      { ...base, overlays: [{ ...b, offset: 0.5, opacity: 0.5, muted: false }] },
      [200, 700, 1200, 1700, 2200],
    ],
    [
      'crossfade',
      { ...base, clips: [a, { ...b, transitionIn: { type: 'crossfade', duration: 0.3 } }] },
      [200, 900, 1900],
    ],
    ['rate2', { ...base, clips: [{ ...a, start: 0, end: 4, speed: 2 }] }, [200, 700, 1200, 1700]],
    ['rateQuarter', { ...base, clips: [{ ...a, start: 0, end: 2, speed: 0.25 }] }, [1600, 5600]],
    ['rateThreeQuarter', { ...base, clips: [{ ...a, start: 0, end: 3, speed: 0.75 }] }, [533, 1867, 3200]],
    [
      'rateFour',
      { ...base, clips: [{ ...a, start: 0, end: 8, speed: 4 }] },
      [100, 350, 600, 850, 1100, 1350, 1600, 1850],
    ],
    ['rateHalf', { ...base, clips: [{ ...a, start: 0, end: 2, speed: 0.5 }] }, [800, 2800]],
    [
      'long',
      { ...base, clips: Array.from({ length: 20 }, (_, i) => ({ ...a, id: 'v' + i, start: 0, end: 15 })) },
      Array.from({ length: 300 }, (_, i) => 400 + i * 1000),
    ],
  ];
  const report: Record<string, unknown> = {};
  let failures = 0;
  for (const [name, sequence, expected] of cases) {
    const { layers, fallback } = directPlaybackPlan(sequence, lib.assets);
    const clips = nativeSegments(layers, sequence.fps, sequence.ratio);
    assert.ok(clips && !fallback && 'style' in clips[0]);
    const tracks = clips.map((c) => ({ ...c, file: source, audioFile: undefined as string | undefined }));
    for (const c of tracks) {
      if (!c.audible || !c.style || c.style.rate === 1) continue;
      const entries = [{ url: c.url, start: c.start, duration: c.duration, rate: c.style.rate }];
      const { keys } = await call('/api/desktop/retime', { entries });
      assert.ok(keys[0]);
      assert.deepEqual((await call('/api/desktop/retime', { entries })).keys, keys);
      c.audioFile = join(root, 'data/desktop-audio', keys[0]);
    }
    await writeFile(input, JSON.stringify(tracks));
    await exec(probe, [input, out], { timeout: 90000 });
    const native = onsets(await readFile(out));
    const nativeErrorMs = compare(native, expected);
    const result: any = { expected, native, nativeErrorMs };
    const errors = [nativeErrorMs];
    if (name !== 'long') {
      const { revision } = await call('/production');
      const saved = await call('/studio', { revision, studio: { ...emptyStudio(), sequence } }, 'PUT');
      let job = await call('/sequence/export', { revision: saved.revision, profile: 'standard' });
      for (let i = 0; i < 600 && job.status === 'rendering'; i++) {
        await wait(50);
        job = await call('/sequence/export/' + job.id);
      }
      assert.equal(job.status, 'completed', job.error);
      const file = join(root, 'data/projects/default', job.url);
      const decode = async (args: string[]) =>
        (
          await exec(bin('ffmpeg'), ['-v', 'error', '-i', file, ...args, 'pipe:1'], {
            encoding: 'buffer',
            maxBuffer: 4 * 1024 * 1024,
          })
        ).stdout;
      const exported = onsets(await decode(['-vn', '-ac', '1', '-ar', '48000', '-f', 's16le']));
      const gray = await decode(['-an', '-vf', 'scale=1:1', '-pix_fmt', 'gray', '-f', 'rawvideo']);
      const flashes = Array.from(gray).flatMap((n, i) =>
        n > 70 && (!i || gray[i - 1] <= 70) ? [Math.round((i * 1000) / 30)] : [],
      );
      const visualExpected = name === 'muted' ? [200, ...expected] : expected;
      const audibleFlashes = name === 'muted' ? flashes.slice(1) : flashes;
      Object.assign(result, {
        exported,
        flashes,
        exportErrorMs: compare(exported, expected),
        mixDifferenceMs: compare(native, exported),
        flashErrorMs: compare(flashes, visualExpected),
        flashNativeDifferenceMs: compare(native, audibleFlashes),
        flashExportDifferenceMs: compare(exported, audibleFlashes),
      });
      errors.push(result.exportErrorMs, result.mixDifferenceMs, result.flashErrorMs,
        result.flashNativeDifferenceMs, result.flashExportDifferenceMs);
    }
    if (name === 'rateFour') {
      const {stdout:tone} = await exec(bin('ffmpeg'), ['-v','error','-f','lavfi','-i','sine=frequency=440:sample_rate=48000:duration=4',
        '-af',tempo(4)+'apad','-t','1','-ac','1','-ar','48000','-f','s16le','pipe:1'], {encoding:'buffer'});
      let crossings=0;
      for(let i=4800;i<43200;i++)if(tone.readInt16LE((i-1)*2)<=0&&tone.readInt16LE(i*2)>0)crossings++;
      result.pitchHz=crossings/.8;
      assert.ok(Math.abs(result.pitchHz-440)<5,'4× tempo must preserve tone pitch');
    }
    result.pass = errors.every((n) => n !== null && n <= 1000 / 30);
    if (!result.pass) failures++;
    console.log(name, native.length, errors, result.pass);
    report[name] = result;
  }
  await writeFile(process.env.MK_REPORT || 'docs/benchmarks/A5_AUDIO.json', JSON.stringify(report, null, 2) + '\n');
  assert.equal(failures, 0, 'A/V alignment exceeds a frame or event count differs');
}
