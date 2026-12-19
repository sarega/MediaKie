import fs from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);

export async function findMediaBinary(name: 'ffmpeg' | 'ffprobe'): Promise<string> {
  const envKey = name === 'ffmpeg' ? process.env.FFMPEG_PATH : process.env.FFPROBE_PATH;
  if (envKey) return envKey;
  return fs
    .access(`/opt/homebrew/bin/${name}`)
    .then(() => `/opt/homebrew/bin/${name}`)
    .catch(() => name);
}

export async function extractAudioFromVideo(videoPath: string, outPath: string): Promise<void> {
  const [ffmpeg, ffprobe] = await Promise.all([findMediaBinary('ffmpeg'), findMediaBinary('ffprobe')]);
  const probe = await run(ffprobe, [
    '-v',
    'error',
    '-select_streams',
    'a',
    '-show_entries',
    'stream=codec_type',
    '-of',
    'json',
    videoPath,
  ]);
  const info = JSON.parse(probe.stdout || '{}');
  if (!Array.isArray(info.streams) || info.streams.length === 0) {
    throw new Error('This video does not have an audio track.');
  }
  await run(
    ffmpeg,
    [
      '-y',
      '-v',
      'error',
      '-nostdin',
      '-i',
      videoPath,
      '-vn',
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-ar',
      '48000',
      '-ac',
      '2',
      '-movflags',
      '+faststart',
      outPath,
    ],
    { timeout: 120000, maxBuffer: 4 * 1024 * 1024 },
  );
}

async function decodeMonoPcm(
  filePath: string,
  sampleRate: number,
  startSec?: number,
  maxDurationSec?: number,
): Promise<Float32Array> {
  const ffmpeg = await findMediaBinary('ffmpeg');
  const args = ['-v', 'error', '-nostdin'];
  if (typeof startSec === 'number' && Number.isFinite(startSec) && startSec > 0) {
    args.push('-ss', String(startSec));
  }
  args.push('-i', filePath);
  if (typeof maxDurationSec === 'number' && Number.isFinite(maxDurationSec) && maxDurationSec > 0) {
    args.push('-t', String(maxDurationSec));
  }
  args.push('-vn', '-ac', '1', '-ar', String(sampleRate), '-f', 'f32le', 'pipe:1');
  const { stdout } = await run(ffmpeg, args, {
    encoding: 'buffer',
    timeout: 60000,
    maxBuffer: 40 * 1024 * 1024,
  });
  const count = Math.floor(stdout.byteLength / 4);
  const out = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    out[i] = stdout.readFloatLE(i * 4);
  }
  return out;
}

function onsetEnvelope(pcm: Float32Array, hop: number, win: number): Float32Array {
  const frames = Math.max(0, Math.floor((pcm.length - win) / hop) + 1);
  const env = new Float32Array(frames);
  let prev = 0;
  for (let i = 0; i < frames; i++) {
    const start = i * hop;
    let sumSq = 0;
    for (let j = 0; j < win; j++) {
      const v = pcm[start + j];
      sumSq += v * v;
    }
    const rms = Math.sqrt(sumSq / win);
    const flux = Math.max(0, rms - prev);
    env[i] = rms + 1.5 * flux;
    prev = rms;
  }
  return env;
}

function pearsonAtLag(
  ref: Float32Array,
  clip: Float32Array,
  lagBins: number,
  minOverlapBins: number,
): number {
  const refFrom = Math.max(0, lagBins);
  const clipFrom = Math.max(0, -lagBins);
  const len = Math.min(ref.length - refFrom, clip.length - clipFrom);
  if (len < minOverlapBins) return -1;

  let sumR = 0;
  let sumC = 0;
  for (let i = 0; i < len; i++) {
    sumR += ref[refFrom + i];
    sumC += clip[clipFrom + i];
  }
  const meanR = sumR / len;
  const meanC = sumC / len;

  let num = 0;
  let denR = 0;
  let denC = 0;
  for (let i = 0; i < len; i++) {
    const dr = ref[refFrom + i] - meanR;
    const dc = clip[clipFrom + i] - meanC;
    num += dr * dc;
    denR += dr * dr;
    denC += dc * dc;
  }
  const denom = Math.sqrt(denR * denC);
  if (denom < 1e-9) return 0;
  return num / denom;
}

export async function syncAudioOffset(
  referencePath: string,
  clipPath: string,
  options?: { refStart?: number; refDuration?: number; clipStart?: number; clipDuration?: number },
): Promise<{ offsetSeconds: number; confidence: number }> {
  const sr = 4000;
  const [refPcm, clipPcm] = await Promise.all([
    decodeMonoPcm(referencePath, sr, options?.refStart, Math.min(600, options?.refDuration ?? 600)),
    decodeMonoPcm(clipPath, sr, options?.clipStart, Math.min(180, options?.clipDuration ?? 180)),
  ]);

  if (refPcm.length < sr * 0.25 || clipPcm.length < sr * 0.25) {
    throw new Error('Both clips need at least 0.25 seconds of audio to sync.');
  }

  // Stage 1: coarse 50 Hz (20 ms per bin)
  const coarseHop = 80;
  const coarseRate = sr / coarseHop;
  const refCoarse = onsetEnvelope(refPcm, coarseHop, 160);
  const clipCoarse = onsetEnvelope(clipPcm, coarseHop, 160);
  const minOverlapCoarse = Math.max(10, Math.round(Math.min(refCoarse.length, clipCoarse.length) * 0.5));

  const minLag = -(clipCoarse.length - minOverlapCoarse);
  const maxLag = refCoarse.length - minOverlapCoarse;
  const candidates: Array<{ lag: number; corr: number }> = [];

  for (let lag = minLag; lag <= maxLag; lag++) {
    const corr = pearsonAtLag(refCoarse, clipCoarse, lag, minOverlapCoarse);
    if (corr > 0) candidates.push({ lag, corr });
  }

  candidates.sort((a, b) => b.corr - a.corr);
  const peaks: number[] = [];
  for (const cand of candidates) {
    if (peaks.every((p) => Math.abs(p - cand.lag) >= coarseRate * 0.4)) {
      peaks.push(cand.lag);
      if (peaks.length >= 3) break;
    }
  }
  if (!peaks.length) peaks.push(0);

  // Stage 2: fine 400 Hz (2.5 ms per bin) within ±0.4s around top coarse peaks
  const fineHop = 10;
  const fineRate = sr / fineHop;
  const scale = coarseHop / fineHop;
  const refFine = onsetEnvelope(refPcm, fineHop, 40);
  const clipFine = onsetEnvelope(clipPcm, fineHop, 40);
  const minOverlapFine = Math.max(40, Math.round(Math.min(refFine.length, clipFine.length) * 0.5));
  const radius = Math.round(fineRate * 0.4);

  let bestCorr = -1;
  let bestLag = 0;
  for (const coarseLag of peaks) {
    const center = Math.round(coarseLag * scale);
    for (let lag = center - radius; lag <= center + radius; lag++) {
      const corr = pearsonAtLag(refFine, clipFine, lag, minOverlapFine);
      if (corr > bestCorr) {
        bestCorr = corr;
        bestLag = lag;
      }
    }
  }

  const offsetSeconds = Math.round((bestLag / fineRate) * 1000) / 1000;
  const confidence = Number(Math.max(0, Math.min(1, bestCorr)).toFixed(3));
  return { offsetSeconds, confidence };
}

export async function detectAudioBeats(
  audioPath: string,
  options?: { minGapSeconds?: number; maxBeats?: number },
): Promise<{ bpm: number; beats: number[] }> {
  const sr = 11025;
  const hop = 110;
  const win = 220;
  const pcm = await decodeMonoPcm(audioPath, sr, 0, 600);
  if (pcm.length < win * 4) {
    throw new Error('Audio track is too short to detect beats.');
  }

  const frames = Math.floor((pcm.length - win) / hop) + 1;
  const energy = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    const start = i * hop;
    let sumSq = 0;
    for (let j = 0; j < win; j++) {
      const v = pcm[start + j];
      sumSq += v * v;
    }
    energy[i] = Math.log1p(25 * Math.sqrt(sumSq / win));
  }

  const flux = new Float32Array(frames);
  let meanFlux = 0;
  for (let i = 1; i < frames; i++) {
    const f = Math.max(0, energy[i] - energy[i - 1]);
    flux[i] = f;
    meanFlux += f;
  }
  meanFlux /= Math.max(1, frames - 1);

  const halfWin = 20;
  const minGapSeconds = Math.max(0.15, Math.min(2, options?.minGapSeconds ?? 0.38));
  const maxBeats = Math.max(1, Math.min(500, options?.maxBeats ?? 120));
  const hopSec = hop / sr;
  const minGapFrames = Math.round(minGapSeconds / hopSec);

  const peaks: Array<{ idx: number; strength: number }> = [];
  let lastIdx = -minGapFrames;

  for (let i = 2; i < frames - 2; i++) {
    const cur = flux[i];
    if (cur <= flux[i - 1] || cur < flux[i + 1] || cur <= flux[i - 2] || cur < flux[i + 2]) continue;
    const from = Math.max(0, i - halfWin);
    const to = Math.min(frames - 1, i + halfWin);
    let localSum = 0;
    for (let k = from; k <= to; k++) localSum += flux[k];
    const localMean = localSum / (to - from + 1);
    const threshold = Math.max(localMean * 1.45 + 0.015, meanFlux * 0.8 + 0.015);
    if (cur <= threshold) continue;

    if (i - lastIdx < minGapFrames) {
      const prev = peaks[peaks.length - 1];
      if (prev && cur > prev.strength) {
        peaks[peaks.length - 1] = { idx: i, strength: cur };
        lastIdx = i;
      }
      continue;
    }
    peaks.push({ idx: i, strength: cur });
    lastIdx = i;
  }

  let selected = peaks;
  if (peaks.length > maxBeats) {
    selected = [...peaks]
      .sort((a, b) => b.strength - a.strength)
      .slice(0, maxBeats)
      .sort((a, b) => a.idx - b.idx);
  }
  const beats = selected.map((p) => Math.round(p.idx * hopSec * 1000) / 1000);

  const bpms: number[] = [];
  for (let i = 1; i < beats.length; i++) {
    const dt = beats[i] - beats[i - 1];
    if (dt <= 0.1) continue;
    let bpm = 60 / dt;
    while (bpm < 70) bpm *= 2;
    while (bpm > 180) bpm /= 2;
    bpms.push(bpm);
  }
  bpms.sort((a, b) => a - b);
  const bpm = bpms.length ? Math.round(bpms[Math.floor(bpms.length / 2)]) : 120;

  return { bpm, beats };
}
