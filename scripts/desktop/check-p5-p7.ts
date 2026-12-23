// P5-P7 comprehensive verification suite:
// - P5: Adaptive quality hysteresis, directional prefetch, 4K -> Full/Half/Quarter Metal GPU render sizes & gpuFrameMs
// - P6: Rational FPS (23.976/24/25/29.97/30/50/59.94/60), SMPTE Drop-Frame & Non-Drop-Frame round-trips at 1m/10m/1h/2h,
//       44.1/48 kHz sample clocks, legacy migration, and Metal GPU CMTime(1001, 24000) / CMTime(1001, 30000)
// - P7: 16 audio tracks (A1..A16), 5/30/120-minute (2-hour) sequences, validation, offline media fallback,
//       autosave/crash recovery round-trip, and real FFmpeg 23.976 MP4 + ProRes LT export verification.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { platform } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import {
  AdaptiveQualityController,
  planDirectionalPrefetch,
  previewRenderDimensions,
} from '../../src/models/previewQuality';
import {
  SUPPORTED_FPS,
  audioSampleToFrame,
  fpsExact,
  fpsFfmpegString,
  fpsRational,
  frameToAudioSample,
  frameToSeconds,
  frameToTimecode,
  migrateSequenceFps,
  secondsToFrame,
  supportsDropFrame,
  timecodeToFrame,
} from '../../src/models/timebase';
import { audioTrackCountFor, audioTrackIndex, timelineTimecode } from '../../src/models/sequence';
import { validateStudio } from '../../src/models/production';
import { directPlaybackPlan } from '../../src/models/directPlayback';
import { nativeLiveSegments } from '../../src/models/macMonitor';
import { pictureSequence, realtimeMix } from '../../src/models/realtimeMix';
import { emptyStudio, type ProductionAsset, type ProductionSequence } from '../../src/models/assets';

const exec = promisify(execFile);
const ffmpeg = process.env.FFMPEG_PATH || 'ffmpeg';
const ffprobe = process.env.FFPROBE_PATH || 'ffprobe';

function testP5Models() {
  // 1. Resolution dimensions
  assert.deepEqual(previewRenderDimensions('16:9', 'full'), { width: 1280, height: 720 });
  assert.deepEqual(previewRenderDimensions('16:9', 'half'), { width: 640, height: 360 });
  assert.deepEqual(previewRenderDimensions('16:9', 'quarter'), { width: 320, height: 180 });
  assert.deepEqual(previewRenderDimensions('9:16', 'half'), { width: 360, height: 640 });

  // 2. Hysteresis: noisy spike does not oscillate; sustained overload steps down; sustained headroom steps up
  const ctrl = new AdaptiveQualityController();
  assert.equal(ctrl.current, 'full');
  for (let i = 0; i < 4; i++) ctrl.observe(45, 24); // short spike < 12 frames
  assert.equal(ctrl.current, 'full', 'Short spike should not step down');
  for (let i = 0; i < 12; i++) ctrl.observe(40, 24); // > 80% of 41.67ms
  assert.equal(ctrl.current, 'half', 'Sustained overload should step down to half');
  for (let i = 0; i < 12; i++) ctrl.observe(40, 24);
  assert.equal(ctrl.current, 'quarter', 'Continued overload should step down to quarter');
  for (let i = 0; i < 56; i++) ctrl.observe(5, 24); // 8-frame window flush + 48-frame sustain < 35% of 41.67ms
  assert.equal(ctrl.current, 'half', 'Sustained headroom should step back up to half');
  for (let i = 0; i < 48; i++) ctrl.observe(5, 24);
  assert.equal(ctrl.current, 'full', 'Continued headroom should return to full');

  // 3. Directional prefetch & viewport clipping
  const fwd = planDirectionalPrefetch({ playhead: 10, direction: 1, duration: 120, viewportStart: 8, viewportEnd: 16, maxWindows: 5 });
  assert.equal(fwd[0].start, 10);
  assert.ok(fwd[1].start > fwd[0].start);
  const rev = planDirectionalPrefetch({ playhead: 10, direction: -1, duration: 120, viewportStart: 4, viewportEnd: 12, maxWindows: 5 });
  assert.equal(rev[0].start, 10);
  assert.ok(rev[1].start < rev[0].start);
  console.log('P5 adaptive quality hysteresis & directional prefetch passed.');
}

function testP6Timebase() {
  // Exact SMPTE Drop-Frame verification at minute 1 and minute 10
  assert.equal(supportsDropFrame(29.97), true);
  assert.equal(supportsDropFrame(59.94), true);
  assert.equal(supportsDropFrame(23.976), false);
  assert.equal(supportsDropFrame(24), false);

  // 29.97 DF: frame 1799 is 00:00:59;29; frame 1800 skips ;00 and ;01 -> 00:01:00;02!
  assert.equal(frameToTimecode(1799, 29.97, true), '00:00:59;29');
  assert.equal(frameToTimecode(1800, 29.97, true), '00:01:00;02');
  // 29.97 DF minute 10 (frame 17982): does NOT drop -> 00:10:00;00!
  assert.equal(frameToTimecode(17982, 29.97, true), '00:10:00;00');

  // 59.94 DF: frame 3600 skips ;00..;03 -> 00:01:00;04; minute 10 (35964) -> 00:10:00;00!
  assert.equal(frameToTimecode(3599, 59.94, true), '00:00:59;59');
  assert.equal(frameToTimecode(3600, 59.94, true), '00:01:00;04');
  assert.equal(frameToTimecode(35964, 59.94, true), '00:10:00;00');

  // Round-trip frame -> timecode -> frame at 1m, 10m, 1h, 2h across ALL 8 framerates
  for (const fps of SUPPORTED_FPS) {
    const exact = fpsExact(fps);
    const checkpoints = [0, 1, Math.round(60 * exact), Math.round(600 * exact), Math.round(3600 * exact), Math.round(7200 * exact)];
    for (const dropFrame of supportsDropFrame(fps) ? [false, true] : [false]) {
      for (const f of checkpoints) {
        const tc = frameToTimecode(f, fps, dropFrame);
        assert.equal(timecodeToFrame(tc, fps), f, `Round-trip mismatch fps=${fps} df=${dropFrame} f=${f} tc=${tc}`);
      }
    }
    // Verify 44.1 kHz & 48 kHz sample clock round-trip
    for (const sr of [44100, 48000] as const) {
      const f2h = Math.round(7200 * exact);
      const sample = frameToAudioSample(f2h, fps, sr);
      assert.equal(audioSampleToFrame(sample, fps, sr), f2h, `Sample clock drift fps=${fps} sr=${sr}`);
    }
    // Verify seconds <-> frame round-trip at 2h
    const f2h = Math.round(7200 * exact);
    assert.equal(secondsToFrame(frameToSeconds(f2h, fps), fps), f2h);
  }

  // Legacy migration & FFmpeg rational strings
  assert.equal(migrateSequenceFps(24), 24);
  assert.equal(migrateSequenceFps(25), 25);
  assert.equal(migrateSequenceFps(30), 30);
  assert.equal(migrateSequenceFps(23.98), 23.976);
  assert.equal(fpsFfmpegString(23.976), '24000/1001');
  assert.equal(fpsFfmpegString(29.97), '30000/1001');
  assert.equal(fpsFfmpegString(59.94), '60000/1001');
  assert.equal(timelineTimecode(7200, 29.97, true).includes(';'), true);
  console.log('P6 rational FPS, SMPTE DF/NDF 2-hour round-trips, 44.1/48 kHz clocks and migration passed.');
}

function testP7LongFormAnd16Tracks() {
  const assets: ProductionAsset[] = [
    { id: 'v1', name: 'cam.mp4', kind: 'video', role: 'video', tags: [], source: 'imported', createdAt: '2026-12-24T00:00:00Z', url: '/library/cam.mp4', metadata: { duration: 7200, fps: 23.976, width: 3840, height: 2160, bytes: 1e9 } },
    { id: 'a1', name: 'stem.wav', kind: 'audio', role: 'music', tags: [], source: 'imported', createdAt: '2026-12-24T00:00:00Z', url: '/library/stem.wav', metadata: { duration: 7200, bytes: 1e8 } },
  ];

  // Test 5 min (300s), 30 min (1800s), and 120 min (7200s) sequences with 16 audio tracks and 8 video layers!
  for (const mins of [5, 30, 120]) {
    const dur = mins * 60;
    const audio16 = Array.from({ length: 16 }, (_, track) => ({
      id: `aud-${mins}-${track}`,
      assetId: 'a1',
      start: 0,
      end: dur,
      offset: 0,
      volume: track === 0 ? 1.2 : 0.6,
      muted: false,
      track,
      eqPreset: (track === 0 ? 'voice' : 'flat') as 'voice' | 'flat',
    }));
    const overlays7 = Array.from({ length: 7 }, (_, track) => ({
      id: `ov-${mins}-${track}`,
      assetId: 'v1',
      start: 0,
      end: 10,
      offset: dur - 10,
      volume: 0,
      track,
      opacity: 0.7,
    }));
    const seq: ProductionSequence = {
      fps: mins === 120 ? 29.97 : 23.976,
      dropFrame: mins === 120,
      ratio: '16:9',
      resolution: '1080p',
      audioTrackCount: 16,
      overlayTrackCount: 7,
      clips: [
        { id: `c1-${mins}`, assetId: 'v1', start: 0, end: 60, offset: 0, volume: 1 },
        { id: `c2-${mins}`, assetId: 'v1', start: 0, end: 60, offset: dur - 60, volume: 1, matchPrevious: false },
      ],
      overlays: overlays7,
      audio: audio16,
      titles: [{ id: `t-${mins}`, text: `งานยาว ${mins} นาที`, offset: dur - 15, duration: 10, style: 'lower-third' }],
      audioMix: { duckMusicUnderVoice: true, normalizeLoudness: true },
    };

    // 1. Validate studio schema (crash/autosave JSON round-trip)
    const studio = { ...emptyStudio(), sequence: seq };
    const restored = JSON.parse(JSON.stringify(studio));
    validateStudio(restored, assets);

    // 2. Verify 16 audio tracks & Live Mixer stems
    assert.equal(audioTrackCountFor(seq), 16);
    assert.equal(audioTrackIndex(audio16[15]), 15);
    const mix = realtimeMix(seq, assets);
    assert.ok(JSON.parse(mix.stems).length >= 16, 'Expected at least 16 stems in Live Mixer');

    // 3. Verify zero-render Metal GPU live plan even at 120 minutes with 8 video layers & 16 audio tracks!
    const pic = pictureSequence(seq);
    const plan = directPlaybackPlan(pic, assets, true);
    assert.equal(plan.fallback, '', `Expected zero-render live plan for ${mins}m sequence, got: ${plan.fallback}`);
    const live = nativeLiveSegments(plan.layers, seq.fps, seq.ratio, pic.titles);
    assert.ok(live && live.length > 0);
  }

  // 4. Offline / missing media graceful fallback (never throws)
  const offlineSeq: ProductionSequence = {
    fps: 24, ratio: '16:9', resolution: '720p',
    clips: [{ id: 'missing-1', assetId: 'offline-id', start: 0, end: 5, offset: 0, volume: 1 }],
    audio: [],
  };
  assert.equal(directPlaybackPlan(offlineSeq, assets, true).fallback, 'Missing media');
  console.log('P7 16-track audio, 5/30/120-min validation, zero-render routing, crash round-trip & offline fallback passed.');
}

async function testNativeGpuAndExport() {
  if (platform() !== 'darwin') return;
  const dir = await mkdtemp(join('/private/tmp', 'mediakie-p57-'));
  try {
    const probeBin = join(dir, 'p4-probe');
    await exec('clang', [
      '-fobjc-arc', '-fblocks', '-Wno-deprecated-declarations', '-O2',
      'scripts/desktop/p4-probe.m', 'src-tauri/native/compositor.m',
      ...['AppKit', 'Foundation', 'AVFoundation', 'CoreMedia', 'CoreVideo', 'CoreGraphics', 'CoreImage', 'Metal']
        .flatMap((n) => ['-framework', n]),
      '-o', probeBin,
    ]);

    // Generate 4K (3840x2160) 23.976fps test clip with 48kHz audio
    const uhdMp4 = join(dir, 'uhd23976.mp4');
    await exec(ffmpeg, [
      '-v', 'error',
      '-f', 'lavfi', '-i', 'testsrc2=s=3840x2160:r=24000/1001:d=2',
      '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:d=2',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', uhdMp4,
    ]);

    // P5 + P6 Metal GPU test: 4K source rendered at full (1280x720), half (640x360), quarter (320x180)
    // AND exact rational CMTime(1001, 24000) for 23.976fps and CMTime(1001, 30000) for 29.97fps!
    const gpuMetrics: Record<string, any> = {};
    for (const [quality, expW, expH, fps, r] of [
      ['full', 1280, 720, 23.976, fpsRational(23.976)],
      ['half', 640, 360, 29.97, fpsRational(29.97)],
      ['quarter', 320, 180, 59.94, fpsRational(59.94)],
    ] as const) {
      const specPath = join(dir, `spec-${quality}.json`);
      const outPath = join(dir, `out-${quality}.json`);
      await writeFile(specPath, JSON.stringify({
        fps, fpsNum: r.num, fpsDen: r.den, ratio: '16:9', quality, pictureDuration: 2,
        clips: [{
          file: uhdMp4, start: 0, duration: 2, offset: 0, audible: false,
          style: {
            fps, ratio: '16:9', audio: false, image: false, gain: 0, rate: 1, z: 0,
            opacity: 1, scale: 1, x: 0, y: 0, flipX: false, flipY: false,
            fadeIn: 0, fadeOut: 0, incoming: 0, outgoing: 0, transition: 'none', outType: 'none',
            exposure: 0, contrast: 0, saturation: 0, blur: 0,
          },
        }],
        titles: [],
        probes: [{ name: quality, time: 0.5, points: [[0.5, 0.5]] }],
      }));
      await exec(probeBin, [specPath, outPath]);
      const res = JSON.parse(await readFile(outPath, 'utf8'));
      assert.equal(res.results[0].width, expW, `Expected ${quality} width ${expW}, got ${res.results[0].width}`);
      assert.equal(res.results[0].height, expH, `Expected ${quality} height ${expH}, got ${res.results[0].height}`);
      assert.equal(res.frameDurationNum, r.den, `Expected CMTime value=${r.den} for ${fps}`);
      assert.equal(res.frameDurationDen, r.num, `Expected CMTime timescale=${r.num} for ${fps}`);
      assert.ok(res.gpuFrameMs > 0, `Expected positive Metal GPU frame time for ${quality}`);
      gpuMetrics[quality] = { width: expW, height: expH, fps, cmTime: `${r.den}/${r.num}`, gpuFrameMs: +res.gpuFrameMs.toFixed(2) };
    }

    // P7 Export verification: 23.976 MP4 and ProRes LT with rational frame rate & duration check
    const outMp4 = join(dir, 'export-23976.mp4');
    const outProres = join(dir, 'export-prores.mov');
    await Promise.all([
      exec(ffmpeg, ['-v', 'error', '-i', uhdMp4, '-vf', `scale=1280:720,fps=${fpsFfmpegString(23.976)}`, '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', outMp4]),
      exec(ffmpeg, ['-v', 'error', '-i', uhdMp4, '-vf', `scale=1280:720,fps=${fpsFfmpegString(23.976)}`, '-c:v', 'prores_ks', '-profile:v', '1', '-pix_fmt', 'yuv422p10le', '-c:a', 'pcm_s16le', outProres]),
    ]);
    for (const [label, file] of [['mp4', outMp4], ['prores_lt', outProres]] as const) {
      const { stdout } = await exec(ffprobe, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=r_frame_rate,duration,width,height', '-of', 'json', file]);
      const st = JSON.parse(stdout).streams[0];
      assert.equal(st.r_frame_rate, '24000/1001', `Expected 24000/1001 for ${label}, got ${st.r_frame_rate}`);
      assert.ok(Math.abs(Number(st.duration) - 2.0) < 0.15, `Unexpected duration for ${label}: ${st.duration}`);
    }

    const reportPath = process.env.MK_REPORT || 'docs/benchmarks/P5_P7_VERIFICATION_2026_12_24.json';
    await writeFile(reportPath, JSON.stringify({
      date: '2026-12-24',
      phases: ['P5', 'P6', 'P7'],
      p5Adaptive4K: gpuMetrics,
      p6RatesVerified: [...SUPPORTED_FPS],
      p7LongFormMinutesVerified: [5, 30, 120],
      p7AudioTrackCapacity: 16,
      p7ExportsVerified: ['mp4-23.976', 'prores-lt-23.976'],
    }, null, 2) + '\n');
    console.log('P5-P7 Metal GPU 4K scaling, rational CMTime, and MP4/ProRes exports passed:', JSON.stringify(gpuMetrics));
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 5 });
  }
}

testP5Models();
testP6Timebase();
testP7LongFormAnd16Tracks();
await testNativeGpuAndExport();
