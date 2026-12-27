import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { emptyStudio, type ProductionAsset, type ProductionSequence, type ProductionStudio } from '../src/models/assets';
import { applySession, planSession, type SessionCommand } from '../src/models/sessionCommands';
import { AUDIO_RATE, sample } from '../src/models/productionSession';
import { planPostMix } from '../src/models/postDelivery';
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

/**
 * Generates a pure sine wave stereo 48 kHz 32-bit float WAV using FFmpeg.
 */
async function makeToneWav(ffmpeg: string, file: string, freqHz: number, durationSec: number, amp = 0.25) {
  await execFileAsync(ffmpeg, [
    '-nostdin',
    '-v',
    'error',
    '-y',
    '-f',
    'lavfi',
    '-i',
    `sine=frequency=${freqHz}:sample_rate=48000:duration=${durationSec}`,
    '-af',
    `volume=${amp},aformat=channel_layouts=stereo`,
    '-ar',
    '48000',
    '-ac',
    '2',
    '-c:a',
    'pcm_f32le',
    file,
  ]);
}

/**
 * Generates a synthetic MP4 video with an embedded 2500 Hz camera audio stream.
 */
async function makeCameraMp4(ffmpeg: string, file: string, freqHz: number, durationSec: number) {
  await execFileAsync(ffmpeg, [
    '-nostdin',
    '-v',
    'error',
    '-y',
    '-f',
    'lavfi',
    '-i',
    `color=c=0x224466:s=320x180:r=24:d=${durationSec}`,
    '-f',
    'lavfi',
    '-i',
    `sine=frequency=${freqHz}:sample_rate=48000:duration=${durationSec}`,
    '-af',
    'volume=0.2,aformat=channel_layouts=stereo',
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    '-ar',
    '48000',
    '-shortest',
    file,
  ]);
}

/**
 * Reads a stereo 32-bit float WAV into interleaved Float32Array samples.
 */
async function readFloat32Wav(ffmpeg: string, file: string): Promise<Float32Array> {
  const { stdout } = await execFileAsync(
    ffmpeg,
    ['-nostdin', '-v', 'error', '-i', file, '-f', 'f32le', '-ac', '2', '-ar', '48000', 'pipe:1'],
    { encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 },
  );
  const aligned = Buffer.from(stdout);
  return new Float32Array(aligned.buffer, aligned.byteOffset, aligned.byteLength / 4);
}

/**
 * Goertzel DFT magnitude at a target frequency (on left channel) to detect presence/bleed of test tones.
 */
function toneEnergyDb(interleavedStereo: Float32Array, freqHz: number, startSec = 0.5, durSec = 2.0): number {
  const startIdx = Math.floor(startSec * AUDIO_RATE);
  const N = Math.min(Math.floor(durSec * AUDIO_RATE), Math.floor(interleavedStereo.length / 2) - startIdx);
  if (N <= 0) return -Infinity;
  const k = Math.round((N * freqHz) / AUDIO_RATE);
  const w = (2 * Math.PI * k) / N;
  const cosW = Math.cos(w);
  const coeff = 2 * cosW;
  let s0 = 0,
    s1 = 0,
    s2 = 0;
  for (let i = 0; i < N; i++) {
    const x = interleavedStereo[(startIdx + i) * 2]; // Left channel
    s0 = x + coeff * s1 - s2;
    s2 = s1;
    s1 = s0;
  }
  const power = s1 * s1 + s2 * s2 - coeff * s1 * s2;
  const rms = Math.sqrt(Math.max(0, power)) / (N / 2);
  if (rms <= 1e-10) return -200;
  return 20 * Math.log10(rms);
}

const ffmpeg = await resolveBin('ffmpeg');
const ffprobe = await resolveBin('ffprobe');
const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'mediakie-p8-'));

try {
  const srcProjDir = path.join(tmpRoot, 'source-project');
  await fs.mkdir(srcProjDir, { recursive: true });

  // Synthesize distinct pure-tone assets:
  // DX = 330 Hz, FX = 880 Hz, MX = 220 Hz, Guide = 1200 Hz, Camera embedded = 2500 Hz
  const dxFile = path.join(srcProjDir, 'dx.wav');
  const fxFile = path.join(srcProjDir, 'fx.wav');
  const mxFile = path.join(srcProjDir, 'mx.wav');
  const guideFile = path.join(srcProjDir, 'guide.wav');
  const camFile = path.join(srcProjDir, 'camera.mp4');

  await Promise.all([
    makeToneWav(ffmpeg, dxFile, 330, 4, 0.25),
    makeToneWav(ffmpeg, fxFile, 880, 4, 0.2),
    makeToneWav(ffmpeg, mxFile, 220, 4, 0.15),
    makeToneWav(ffmpeg, guideFile, 1200, 4, 0.3),
    makeCameraMp4(ffmpeg, camFile, 2500, 4),
  ]);

  const assets: ProductionAsset[] = [
    media('dx', 'audio', 4),
    media('fx', 'audio', 4),
    media('mx', 'audio', 4),
    media('guide', 'audio', 4),
    media('cam', 'video', 4),
  ];
  const files = new Map<string, string>([
    ['dx', dxFile],
    ['fx', fxFile],
    ['mx', mxFile],
    ['guide', guideFile],
    ['cam', camFile],
  ]);

  // Build sequence with DX, FX, MX, Guide (must be excluded!), and muted Camera clip
  let q: ProductionSequence = { ...emptyStudio().sequence, fps: 24 };
  const run = (cmd: SessionCommand) => {
    q = applySession(q, planSession(q, assets, cmd));
  };
  run({ op: 'shot.add', assetId: 'cam', range: span(0, 4) });
  const clipId = q.clips[0].id;
  // Mute original camera audio for clean Case 1
  run({ op: 'bundle.original', clipId, muted: true });
  run({ op: 'audio.add', assetId: 'dx', department: 'Dialogue', offset: 0, text: 'บทสนทนา', volume: 0.9 });
  run({ op: 'audio.add', assetId: 'fx', department: 'SFX', offset: 0, volume: 0.8 });
  run({ op: 'audio.add', assetId: 'mx', department: 'Music', offset: 0, volume: 0.7 });
  run({ op: 'audio.add', assetId: 'guide', department: 'Voice', offset: 0, guide: true, volume: 1.0, text: 'ไกด์ห้ามหลุด' });
  // Add fade & pan on DX to verify mix processing matches between stem and full mix
  q = {
    ...q,
    audio: q.audio.map((a) =>
      a.assetId === 'dx' ? { ...a, fadeIn: 0.1, fadeOut: 0.1, audioPan: -15 } : a,
    ),
  };

  // =========================================================================
  // Case 1: Clean DX / FX / MX / M&E / Full Mix (Original camera audio muted)
  // =========================================================================
  const outDir1 = path.join(tmpRoot, 'delivery-clean');
  const res1 = await renderPostDelivery({
    projectId: 'p8-clean',
    sequence: q,
    assets,
    files,
    outputDir: outDir1,
    includeMaster: true,
    ffmpegPath: ffmpeg,
    ffprobePath: ffprobe,
  });

  assert.equal(res1.plan.excludedGuides.length, 1, 'Guide track must be recorded as excluded');
  assert.equal(res1.plan.hasUnseparatedEmbeddedAudio, false);
  assert.equal(res1.stems.length, 6);

  // Verify sample rate (48000), channels (2), and identical sampleCount across EVERY rendered file
  const expectedSamples = sample(4); // 192,000 samples
  for (const s of res1.stems) {
    assert.equal(s.sampleRate, 48000, `${s.fileName} must be 48000 Hz`);
    assert.equal(s.channels, 2, `${s.fileName} must be stereo`);
    assert.equal(s.sampleCount, expectedSamples, `${s.fileName} sample count must equal ${expectedSamples}`);
  }

  // Decode float32 PCM for null test and bleed verification
  const [pcmDX, pcmFX, pcmMX, pcmME, pcmPreMaster] = await Promise.all([
    readFloat32Wav(ffmpeg, path.join(outDir1, 'stem-DX.wav')),
    readFloat32Wav(ffmpeg, path.join(outDir1, 'stem-FX.wav')),
    readFloat32Wav(ffmpeg, path.join(outDir1, 'stem-MX.wav')),
    readFloat32Wav(ffmpeg, path.join(outDir1, 'stem-ME.wav')),
    readFloat32Wav(ffmpeg, path.join(outDir1, 'full-mix-pre-master.wav')),
  ]);

  assert.equal(pcmDX.length, expectedSamples * 2);
  assert.equal(pcmPreMaster.length, expectedSamples * 2);

  // 1) Null Test: (DX + FX + MX) vs Full Mix Pre-Master
  // Tolerance: <= 1e-4 peak absolute error in 32-bit float linear PCM
  let maxAbsErr = 0;
  let sumSqErr = 0;
  for (let i = 0; i < pcmPreMaster.length; i++) {
    const sum = pcmDX[i] + pcmFX[i] + pcmMX[i];
    const diff = Math.abs(sum - pcmPreMaster[i]);
    if (diff > maxAbsErr) maxAbsErr = diff;
    sumSqErr += diff * diff;
  }
  const rmsErr = Math.sqrt(sumSqErr / pcmPreMaster.length);
  const TOLERANCE_PEAK = 1e-4;
  assert(
    maxAbsErr <= TOLERANCE_PEAK,
    `Stem sum vs pre-master max error ${maxAbsErr} exceeded tolerance ${TOLERANCE_PEAK}`,
  );

  // 2) M&E Verification: FX (880 Hz) & MX (220 Hz) present; DX (330 Hz) & Guide (1200 Hz) & Camera (2500 Hz) ABSENT!
  const meFxDb = toneEnergyDb(pcmME, 880);
  const meMxDb = toneEnergyDb(pcmME, 220);
  const meDxDb = toneEnergyDb(pcmME, 330);
  const meGuideDb = toneEnergyDb(pcmME, 1200);
  const meCamDb = toneEnergyDb(pcmME, 2500);
  assert(meFxDb > -45, `FX (880 Hz) must be audible in M&E (got ${meFxDb.toFixed(1)} dB)`);
  assert(meMxDb > -45, `MX (220 Hz) must be audible in M&E (got ${meMxDb.toFixed(1)} dB)`);
  assert(meDxDb < -90, `DX (330 Hz) must NOT bleed into M&E (got ${meDxDb.toFixed(1)} dB)`);
  assert(meGuideDb < -90, `Guide (1200 Hz) must NOT bleed into M&E (got ${meGuideDb.toFixed(1)} dB)`);
  assert(meCamDb < -90, `Muted camera audio (2500 Hz) must NOT bleed into M&E (got ${meCamDb.toFixed(1)} dB)`);

  // 3) Guide Exclusion Verification in Full Mix & DX
  const fullGuideDb = toneEnergyDb(pcmPreMaster, 1200);
  const dxToneDb = toneEnergyDb(pcmDX, 330);
  assert(dxToneDb > -45, `DX (330 Hz) must be audible in DX stem (got ${dxToneDb.toFixed(1)} dB)`);
  assert(fullGuideDb < -90, `Guide (1200 Hz) must NOT leak into Full Mix (got ${fullGuideDb.toFixed(1)} dB)`);

  // =========================================================================
  // Case 2: Unmuted embedded camera audio -> emits warning & NEVER leaks into M&E!
  // =========================================================================
  const qUnmuted = applySession(q, planSession(q, assets, { op: 'bundle.original', clipId, muted: false }));
  const planWarn = planPostMix(qUnmuted, assets);
  assert.equal(planWarn.hasUnseparatedEmbeddedAudio, true);
  assert(planWarn.warnings.some((w) => /Embedded production audio/.test(w)), 'Must warn about unseparated camera audio');
  assert(planWarn.limitations.length > 0, 'Must document unseparated audio limitation');

  const outDir2 = path.join(tmpRoot, 'delivery-unmuted-cam');
  await renderPostDelivery({
    projectId: 'p8-unmuted',
    sequence: qUnmuted,
    assets,
    files,
    outputDir: outDir2,
    includeMaster: false,
    ffmpegPath: ffmpeg,
    ffprobePath: ffprobe,
  });
  const pcmME2 = await readFloat32Wav(ffmpeg, path.join(outDir2, 'stem-ME.wav'));
  const pcmDX2 = await readFloat32Wav(ffmpeg, path.join(outDir2, 'stem-DX.wav'));
  assert(toneEnergyDb(pcmDX2, 2500) > -45, 'Unmuted camera audio routed to DX');
  assert(toneEnergyDb(pcmME2, 2500) < -80, 'Unmuted camera audio MUST NOT bleed into M&E');

  // =========================================================================
  // Case 3: Portable Post Delivery Archive -> Delete Source Dir -> Open in Isolated Project!
  // =========================================================================
  const studio: ProductionStudio = { ...emptyStudio(), sequence: q };
  const archivePath = path.join(tmpRoot, 'portable-delivery.zip');
  await createPortablePostArchive({
    projectId: 'p8-clean',
    studio,
    assets,
    files,
    stems: res1.stems,
    manifest: res1.manifest,
    archivePath,
  });

  // Physically DELETE the entire original source directory so original host paths are 100% unreachable!
  await fs.rm(srcProjDir, { recursive: true, force: true });
  await assert.rejects(fs.access(dxFile), 'Original source path must be deleted/unreachable');

  const isolatedDir = path.join(tmpRoot, 'isolated-reopen-project');
  const reopened = await openPortablePostArchive(archivePath, isolatedDir);
  assert.equal(reopened.library.assets.length, assets.length);
  assert.equal(reopened.manifest.stems.length, 6);
  assert.equal(reopened.manifest.totalSamples, expectedSamples);
  assert.equal(reopened.manifest.sampleRate, 48000);

  console.log(
    `Post Delivery (P8) passed · 48kHz/${expectedSamples} samples aligned across 6 WAVs, stem-sum vs pre-master maxErr=${maxAbsErr.toExponential(2)} rmsErr=${rmsErr.toExponential(2)} (tol=${TOLERANCE_PEAK}), M&E DX=${meDxDb.toFixed(1)}dB Guide=${meGuideDb.toFixed(1)}dB FX=${meFxDb.toFixed(1)}dB MX=${meMxDb.toFixed(1)}dB, unseparated camera warning & M&E isolation, portable archive reopened after deleting source dir.`,
  );
} finally {
  await fs.rm(tmpRoot, { recursive: true, force: true });
}
