import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { detectAudioBeats, extractAudioFromVideo, findMediaBinary, syncAudioOffset } from '../providers/media-audio';
import { extractFullResFramePng } from '../providers/thumbnails';

const run = promisify(execFile);
const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mediakie-media-audio-'));

try {
  const ffmpeg = await findMediaBinary('ffmpeg');
  const videoWithAudio = path.join(root, 'with-audio.mp4');
  const silentVideo = path.join(root, 'silent.mp4');
  const extractedM4a = path.join(root, 'extracted.m4a');

  await run(ffmpeg, [
    '-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=black:s=160x90:r=24:d=1.5',
    '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=1.5',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', videoWithAudio,
  ]);
  await run(ffmpeg, [
    '-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=black:s=160x90:r=24:d=1',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', silentVideo,
  ]);

  await extractAudioFromVideo(videoWithAudio, extractedM4a);
  const stat = await fs.stat(extractedM4a);
  assert.ok(stat.size > 500, 'Extracted .m4a audio must be non-empty');

  await assert.rejects(
    () => extractAudioFromVideo(silentVideo, path.join(root, 'fail.m4a')),
    /does not have an audio track/i,
  );
  console.log('Audio extraction + silent-video rejection passed.');

  const writeMonoWav = async (filePath: string, sampleRate: number, durationSec: number, sampleAt: (t: number) => number) => {
    const n = Math.round(sampleRate * durationSec);
    const buf = Buffer.alloc(44 + n * 2);
    buf.write('RIFF', 0);
    buf.writeUInt32LE(36 + n * 2, 4);
    buf.write('WAVEfmt ', 8);
    buf.writeUInt32LE(16, 16);
    buf.writeUInt16LE(1, 20);
    buf.writeUInt16LE(1, 22);
    buf.writeUInt32LE(sampleRate, 24);
    buf.writeUInt32LE(sampleRate * 2, 28);
    buf.writeUInt16LE(2, 32);
    buf.writeUInt16LE(16, 34);
    buf.write('data', 36);
    buf.writeUInt32LE(n * 2, 40);
    for (let i = 0; i < n; i++) {
      const val = Math.max(-1, Math.min(1, sampleAt(i / sampleRate)));
      buf.writeInt16LE(Math.round(val * 32000), 44 + i * 2);
    }
    await fs.writeFile(filePath, buf);
  };

  // Non-periodic pulsed signature in 6s reference track; extract [2.4s..4.4s] slice and verify sync recovers ~2.4s.
  const refTrack = path.join(root, 'ref-sync.wav');
  const brollClip = path.join(root, 'broll-slice.wav');
  const pulseCenters = [0.7, 1.6, 2.6, 3.2, 3.95, 5.1];
  await writeMonoWav(refTrack, 16000, 6, (t) => {
    let env = 0;
    for (const c of pulseCenters) env += Math.exp(-30 * (t - c) ** 2);
    return 0.8 * Math.sin(2 * Math.PI * 440 * t) * env;
  });
  await run(ffmpeg, ['-y', '-v', 'error', '-ss', '2.4', '-t', '2.0', '-i', refTrack, brollClip]);

  const synced = await syncAudioOffset(refTrack, brollClip);
  assert.ok(Math.abs(synced.offsetSeconds - 2.4) <= 0.08, `Expected ~2.4s offset, got ${synced.offsetSeconds}s`);
  assert.ok(synced.confidence > 0.7, `Expected high correlation confidence, got ${synced.confidence}`);
  console.log(`Audio sync-to-master passed (offset=${synced.offsetSeconds}s, confidence=${synced.confidence}).`);

  // 120 BPM click track (every 0.5s over 4 seconds)
  const clickTrack = path.join(root, 'clicks-120bpm.wav');
  await writeMonoWav(clickTrack, 16000, 4, (t) => {
    const phase = t % 0.5;
    return 0.9 * Math.sin(2 * Math.PI * 1000 * t) * Math.exp(-25 * phase);
  });
  const beats = await detectAudioBeats(clickTrack);
  assert.ok(beats.beats.length >= 5, `Expected >=5 beats in 4s 120 BPM track, got ${beats.beats.length}`);
  assert.ok(beats.bpm >= 114 && beats.bpm <= 126, `Expected ~120 BPM, got ${beats.bpm}`);
  console.log(`Beat detection passed (bpm=${beats.bpm}, beats=${beats.beats.length}).`);

  // Full-res FFmpeg PNG frame capture at multiple timestamps + EOF + flipX (must keep full 640x360 resolution and never black)
  const colorClip = path.join(root, 'fullres-colors.mp4');
  await run(ffmpeg, [
    '-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=black:s=640x360:r=24:d=3',
    '-vf', "drawbox=x=0:y=0:w=320:h=360:color=red:t=fill:enable='lt(t,1)',drawbox=x=0:y=0:w=320:h=360:color=green:t=fill:enable='between(t,1,2)',drawbox=x=0:y=0:w=320:h=360:color=blue:t=fill:enable='gte(t,2)'",
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', colorClip,
  ]);
  const samplePngPixel = async (pngBuf: Buffer, x: number, y: number) => {
    const tmpPng = path.join(root, 'sample-frame.png');
    await fs.writeFile(tmpPng, pngBuf);
    const out = (await run(ffmpeg, ['-v', 'error', '-i', tmpPng, '-vf', `crop=1:1:${x}:${y}`, '-frames:v', '1', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'], { encoding: 'buffer' })).stdout;
    return [out[0], out[1], out[2]];
  };
  for (const [ts, check, msg] of [
    [0.2, ([r, g, b]: number[]) => r > 200 && g < 40 && b < 40, '0.2s red'],
    [1.4, ([r, g, b]: number[]) => g > 100 && r < 40 && b < 40, '1.4s green'],
    [2.5, ([r, g, b]: number[]) => b > 200 && r < 40 && g < 40, '2.5s blue'],
    [3.0, ([r, g, b]: number[]) => b > 200 && r < 40 && g < 40, '3.0s EOF blue'],
  ] as const) {
    const frame = await extractFullResFramePng(colorClip, ts);
    assert.equal(frame.width, 640, `Expected full width 640 at ${ts}s`);
    assert.equal(frame.height, 360, `Expected full height 360 at ${ts}s`);
    const rgb = await samplePngPixel(frame.buffer, 80, 180);
    assert.ok(check(rgb), `Expected ${msg} at (80,180), got RGB=${rgb.join(',')}`);
  }
  const flippedFrame = await extractFullResFramePng(colorClip, 0.2, { flipX: true });
  const flipRight = await samplePngPixel(flippedFrame.buffer, 560, 180);
  const flipLeft = await samplePngPixel(flippedFrame.buffer, 80, 180);
  assert.ok(flipRight[0] > 200 && flipLeft[0] < 40, 'flipX must mirror full-res captured frame horizontally');
  console.log('Full-res lossless PNG frame capture (multi-seek, EOF & flipX) passed.');
} finally {
  await fs.rm(root, { recursive: true, force: true });
}
