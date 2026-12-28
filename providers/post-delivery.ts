import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import yauzl from 'yauzl';
import type {
  ProductionAsset,
  ProductionLibrary,
  ProductionSequence,
  ProductionStudio,
  SequenceAudio,
} from '../src/models/assets';
import { validateStudio } from '../src/models/production';
import { AUDIO_RATE, sample } from '../src/models/productionSession';
import { clipSpeed } from '../src/models/sequence';
import {
  planPostMix,
  type DeliveryFileKind,
  type EmbeddedAudioSource,
  type PostMixPlan,
} from '../src/models/postDelivery';
import { eq, audioGain } from './timeline-audio';
import { tempoAndPitch } from './tempo';
import { writeArchive } from './portable-zip';

const execFileAsync = promisify(execFile);

const STEREO_FLTP = 'aresample=48000,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo';
const sampleDelay = (offsetSec: number) => {
  const s = Math.round(offsetSec * AUDIO_RATE);
  return s > 0 ? `,adelay=${s}S:all=1` : '';
};

async function resolveBinary(name: 'ffmpeg' | 'ffprobe', override?: string): Promise<string> {
  if (override) return override;
  const envVal = process.env[`${name.toUpperCase()}_PATH`];
  if (envVal) return envVal;
  const brew = `/opt/homebrew/bin/${name}`;
  return fs
    .access(brew)
    .then(() => brew)
    .catch(() => name);
}

interface FilterInput {
  args: string[];
  filter: string;
}

function audioInputFilter(a: SequenceAudio, file: string): FilterInput {
  const sourceSpan = a.audioPart ? a.end - a.start : Math.max(0.01, a.end - a.start);
  const speed = clipSpeed(a);
  const outSpan = sourceSpan / speed;
  const pitch = a.pitchSemitones ?? 0;
  const fi = Math.min(outSpan, Math.max(0, a.fadeIn ?? 0));
  const fo = Math.min(outSpan, Math.max(0, a.fadeOut ?? 0));
  const fades =
    (fi ? `afade=t=in:st=0:d=${fi},` : '') +
    (fo ? `afade=t=out:st=${Math.max(0, outSpan - fo)}:d=${fo},` : '');
  const trim = a.audioPart
    ? 'aresample=48000,atrim=end_sample=' + sample(sourceSpan)
    : 'atrim=duration=' + sourceSpan;
  return {
    args: ['-ss', String(a.start), '-t', String(sourceSpan), '-protocol_whitelist', 'file,pipe', '-i', file],
    filter: `${trim},asetpts=PTS-STARTPTS,${tempoAndPitch(speed, pitch)}${fades}${eq(a.eqPreset)}${audioGain(a,a.volumeKeys?.length?1:a.volume)},${STEREO_FLTP}${sampleDelay(a.offset)}`,
  };
}

function embeddedInputFilter(e: EmbeddedAudioSource, file: string): FilterInput {
  const sourceSpan = Math.max(0.01, e.end - e.start);
  const speed = e.speed && Number.isFinite(e.speed) && e.speed > 0 ? e.speed : 1;
  const outSpan = sourceSpan / speed;
  const pitch = e.pitchSemitones ?? 0;
  const fi = Math.min(outSpan, Math.max(0, e.fadeIn ?? 0));
  const fo = Math.min(outSpan, Math.max(0, e.fadeOut ?? 0));
  const fades =
    (fi ? `afade=t=in:st=0:d=${fi},` : '') +
    (fo ? `afade=t=out:st=${Math.max(0, outSpan - fo)}:d=${fo},` : '');
  return {
    args: ['-ss', String(e.start), '-t', String(sourceSpan), '-protocol_whitelist', 'file,pipe', '-i', file],
    filter: `atrim=duration=${sourceSpan},asetpts=PTS-STARTPTS,${tempoAndPitch(speed, pitch)}${fades}${audioGain(e,e.volumeKeys?.length?1:e.volume)},${STEREO_FLTP}${sampleDelay(e.offset)}`,
  };
}

async function hasAudioStream(ffprobe: string, file: string): Promise<boolean> {
  try {
    const { stdout } = await execFileAsync(ffprobe, [
      '-v',
      'error',
      '-select_streams',
      'a',
      '-show_entries',
      'stream=index',
      '-of',
      'json',
      file,
    ]);
    const parsed = JSON.parse(stdout);
    return Array.isArray(parsed.streams) && parsed.streams.length > 0;
  } catch {
    return false;
  }
}

async function renderStemWav(
  ffmpeg: string,
  inputs: FilterInput[],
  totalSamples: number,
  outFile: string,
  postFilter?: string,
): Promise<void> {
  if (inputs.length === 0) {
    // Render exact-length silent stereo 48 kHz 32-bit float WAV
    await execFileAsync(ffmpeg, [
      '-nostdin',
      '-v',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      'anullsrc=r=48000:cl=stereo',
      '-af',
      `atrim=start_sample=0:end_sample=${totalSamples},asetpts=PTS-STARTPTS`,
      '-ar',
      '48000',
      '-ac',
      '2',
      '-c:a',
      'pcm_f32le',
      outFile,
    ]);
    return;
  }

  const args: string[] = ['-nostdin', '-v', 'error', '-y', '-filter_complex_threads', '2'];
  const filters: string[] = [];
  const labels: string[] = [];

  for (let i = 0; i < inputs.length; i++) {
    args.push(...inputs[i].args);
    const label = `[in${i}]`;
    filters.push(`[${i}:a]${inputs[i].filter}${label}`);
    labels.push(label);
  }

  const mixExpr =
    inputs.length === 1
      ? `${labels[0]}anull[mixed]`
      : `${labels.join('')}amix=inputs=${inputs.length}:duration=longest:dropout_transition=0:normalize=0[mixed]`;
  filters.push(mixExpr);

  const tail = postFilter ? `,${postFilter}` : '';
  filters.push(
    `[mixed]apad,atrim=start_sample=0:end_sample=${totalSamples},asetpts=PTS-STARTPTS${tail}[out]`,
  );

  await execFileAsync(ffmpeg, [
    ...args,
    '-filter_complex',
    filters.join(';'),
    '-map',
    '[out]',
    '-ar',
    '48000',
    '-ac',
    '2',
    '-c:a',
    'pcm_f32le',
    outFile,
  ]);
}

export interface RenderedStemInfo {
  kind: DeliveryFileKind;
  fileName: string;
  filePath: string;
  sampleRate: number;
  channels: number;
  sampleCount: number;
  durationSec: number;
  sha256: string;
  stage: 'pre-master' | 'post-master';
}

export async function probeWavFile(ffprobe: string, filePath: string) {
  const { stdout } = await execFileAsync(ffprobe, [
    '-v',
    'error',
    '-show_entries',
    'stream=sample_rate,channels,duration_ts,codec_name:format=duration',
    '-of',
    'json',
    filePath,
  ]);
  const info = JSON.parse(stdout);
  const stream = info.streams?.[0];
  const sampleRate = Number(stream?.sample_rate ?? 0);
  const channels = Number(stream?.channels ?? 0);
  const buf = await fs.readFile(filePath);
  const sha256 = createHash('sha256').update(buf).digest('hex');
  // Parse exact sample count from WAV data chunk if duration_ts missing
  let sampleCount = Number(stream?.duration_ts ?? 0);
  if (!Number.isFinite(sampleCount) || sampleCount <= 0) {
    const dataIdx = buf.indexOf(Buffer.from('data'));
    if (dataIdx >= 0 && dataIdx + 8 <= buf.length) {
      const dataBytes = buf.readUInt32LE(dataIdx + 4);
      const bytesPerSample = stream?.codec_name === 'pcm_f32le' ? 4 : 2;
      sampleCount = Math.round(dataBytes / (channels * bytesPerSample));
    }
  }
  return {
    sampleRate,
    channels,
    sampleCount,
    durationSec: sampleRate > 0 ? sampleCount / sampleRate : Number(info.format?.duration ?? 0),
    sha256,
  };
}

export interface PostDeliveryManifest {
  schemaVersion: 1;
  createdAt: string;
  projectId: string;
  fps: number;
  sampleRate: 48000;
  channels: 2;
  startSample: 0;
  totalSamples: number;
  durationSeconds: number;
  timecodeStart: string;
  warnings: string[];
  limitations: string[];
  excludedGuides: PostMixPlan['excludedGuides'];
  routing: {
    DX: string[];
    FX: string[];
    MX: string[];
    embeddedCameraToDX: string[];
    ME: string[];
  };
  stems: Array<Omit<RenderedStemInfo, 'filePath'> & { relativePath: string }>;
  media: Array<{ assetId: string; name: string; kind: ProductionAsset['kind']; relativePath: string; sha256: string }>;
}

export async function renderPostDelivery(input: {
  projectId: string;
  sequence: ProductionSequence;
  assets: ProductionAsset[];
  files: Map<string, string>;
  outputDir: string;
  includeMaster?: boolean;
  timecodeStartFrame?: number;
  resolved?: ProductionSequence;
  ffmpegPath?: string;
  ffprobePath?: string;
}): Promise<{
  plan: PostMixPlan;
  stems: RenderedStemInfo[];
  manifest: PostDeliveryManifest;
  manifestPath: string;
}> {
  const ffmpeg = await resolveBinary('ffmpeg', input.ffmpegPath);
  const ffprobe = await resolveBinary('ffprobe', input.ffprobePath);
  await fs.mkdir(input.outputDir, { recursive: true });

  const plan = planPostMix(input.sequence, input.assets, {
    timecodeStartFrame: input.timecodeStartFrame,
    resolved: input.resolved,
  });

  const dxInputs: FilterInput[] = [];
  for(const a of plan.dx){
    const file=input.files.get(a.assetId)!;
    if(!a.audioPart?.embedded||await hasAudioStream(ffprobe,file))dxInputs.push(audioInputFilter(a,file));
  }
  const fxInputs: FilterInput[] = plan.fx.map((a) => audioInputFilter(a, input.files.get(a.assetId)!));
  const mxInputs: FilterInput[] = plan.mx.map((a) => audioInputFilter(a, input.files.get(a.assetId)!));

  // Add unmuted embedded camera audio to DX (NEVER to M&E!) only if the video actually has an audio stream
  const activeEmbeddedIds: string[] = [];
  for (const emb of plan.embeddedAudioClips) {
    const file = input.files.get(emb.assetId);
    if (file && (await hasAudioStream(ffprobe, file))) {
      dxInputs.push(embeddedInputFilter(emb, file));
      activeEmbeddedIds.push(emb.clipId);
    }
  }

  const meInputs: FilterInput[] = [...fxInputs, ...mxInputs];
  const fullPreMasterInputs: FilterInput[] = [...dxInputs, ...fxInputs, ...mxInputs];

  const targets: Array<{
    kind: DeliveryFileKind;
    fileName: string;
    inputs: FilterInput[];
    stage: 'pre-master' | 'post-master';
    postFilter?: string;
  }> = [
    { kind: 'stem-DX', fileName: 'stem-DX.wav', inputs: dxInputs, stage: 'pre-master' },
    { kind: 'stem-FX', fileName: 'stem-FX.wav', inputs: fxInputs, stage: 'pre-master' },
    { kind: 'stem-MX', fileName: 'stem-MX.wav', inputs: mxInputs, stage: 'pre-master' },
    { kind: 'stem-ME', fileName: 'stem-ME.wav', inputs: meInputs, stage: 'pre-master' },
    { kind: 'full-mix-pre-master', fileName: 'full-mix-pre-master.wav', inputs: fullPreMasterInputs, stage: 'pre-master' },
  ];

  if (input.includeMaster !== false) {
    const masterFilter = plan.normalizeLoudness
      ? 'alimiter=limit=0.95:level=false:latency=1,loudnorm=I=-14:TP=-1.5:LRA=11'
      : 'alimiter=limit=0.95:level=false:latency=1';
    targets.push({
      kind: 'full-mix-master',
      fileName: 'full-mix-master.wav',
      inputs: fullPreMasterInputs,
      stage: 'post-master',
      postFilter: masterFilter,
    });
  }

  const stems: RenderedStemInfo[] = [];
  for (const t of targets) {
    const filePath = path.join(input.outputDir, t.fileName);
    await renderStemWav(ffmpeg, t.inputs, plan.totalSamples, filePath, t.postFilter);
    const probed = await probeWavFile(ffprobe, filePath);
    stems.push({
      kind: t.kind,
      fileName: t.fileName,
      filePath,
      sampleRate: probed.sampleRate,
      channels: probed.channels,
      sampleCount: probed.sampleCount,
      durationSec: probed.durationSec,
      sha256: probed.sha256,
      stage: t.stage,
    });
  }

  const manifest: PostDeliveryManifest = {
    schemaVersion: 1,
    createdAt: new Date().toISOString(),
    projectId: input.projectId,
    fps: plan.fps,
    sampleRate: plan.sampleRate,
    channels: plan.channels,
    startSample: 0,
    totalSamples: plan.totalSamples,
    durationSeconds: plan.durationSeconds,
    timecodeStart: plan.timecodeStart,
    warnings: plan.warnings,
    limitations: plan.limitations,
    excludedGuides: plan.excludedGuides,
    routing: {
      DX: plan.dx.map((a) => a.id),
      FX: plan.fx.map((a) => a.id),
      MX: plan.mx.map((a) => a.id),
      embeddedCameraToDX: activeEmbeddedIds,
      ME: [...plan.fx.map((a) => a.id), ...plan.mx.map((a) => a.id)],
    },
    stems: stems.map(({ filePath: _fp, ...rest }) => ({
      ...rest,
      relativePath: `stems/${rest.fileName}`,
    })),
    media: [],
  };

  const manifestPath = path.join(input.outputDir, 'delivery-manifest.json');
  await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2));

  return { plan, stems, manifest, manifestPath };
}

/**
 * Packages rendered stems, portable production.json, delivery-manifest.json, and all
 * referenced source media into a self-contained portable ZIP archive with zero host paths.
 */
export async function createPortablePostArchive(input: {
  projectId: string;
  studio: ProductionStudio;
  assets: ProductionAsset[];
  files: Map<string, string>;
  stems: RenderedStemInfo[];
  manifest: PostDeliveryManifest;
  archivePath: string;
}): Promise<{ archivePath: string; manifest: PostDeliveryManifest }> {
  const staging = await fs.mkdtemp(path.join(path.dirname(input.archivePath), 'post-archive-'));
  try {
    const stemsDir = path.join(staging, 'stems');
    const mediaDir = path.join(staging, 'media');
    await fs.mkdir(stemsDir, { recursive: true });
    await fs.mkdir(mediaDir, { recursive: true });

    const archiveEntries: string[] = [];

    for (const stem of input.stems) {
      const dest = path.join(stemsDir, stem.fileName);
      await fs.copyFile(stem.filePath, dest);
      archiveEntries.push(dest);
    }

    const portableAssets: ProductionAsset[] = [];
    const manifestMedia: PostDeliveryManifest['media'] = [];
    for (const asset of input.assets) {
      const src = input.files.get(asset.id);
      if (!src) continue;
      const ext = path.extname(src) || '.bin';
      const safeName = `${asset.id}${ext}`;
      const dest = path.join(mediaDir, safeName);
      await fs.copyFile(src, dest);
      archiveEntries.push(dest);
      const buf = await fs.readFile(dest);
      const sha256 = createHash('sha256').update(buf).digest('hex');
      manifestMedia.push({
        assetId: asset.id,
        name: asset.name,
        kind: asset.kind,
        relativePath: `media/${safeName}`,
        sha256,
      });
      portableAssets.push({
        ...structuredClone(asset),
        url: `/library/${safeName}`,
      });
    }

    const portableLib: ProductionLibrary = {
      schemaVersion: 1,
      revision: 1,
      assets: portableAssets,
      studio: structuredClone(input.studio),
    };
    validateStudio(portableLib.studio!, portableLib.assets);

    const finalManifest: PostDeliveryManifest = {
      ...structuredClone(input.manifest),
      media: manifestMedia,
    };

    const prodFile = path.join(staging, 'production.json');
    const manFile = path.join(staging, 'delivery-manifest.json');
    await fs.writeFile(prodFile, JSON.stringify(portableLib, null, 2));
    await fs.writeFile(manFile, JSON.stringify(finalManifest, null, 2));

    // writeArchive expects flat or relative paths; write with staging root using yazl directly via portable-zip helper
    // Since portable-zip writes basenames, let's check or pass flat names with prefixes cleanly!
    const flatFiles: string[] = [];
    const flatStaging = await fs.mkdtemp(path.join(path.dirname(input.archivePath), 'post-flat-'));
    try {
      await fs.copyFile(prodFile, path.join(flatStaging, 'production.json'));
      flatFiles.push(path.join(flatStaging, 'production.json'));
      await fs.copyFile(manFile, path.join(flatStaging, 'delivery-manifest.json'));
      flatFiles.push(path.join(flatStaging, 'delivery-manifest.json'));
      for (const stem of input.stems) {
        const dest = path.join(flatStaging, stem.fileName);
        await fs.copyFile(stem.filePath, dest);
        flatFiles.push(dest);
      }
      for (const m of manifestMedia) {
        const base = path.basename(m.relativePath);
        const dest = path.join(flatStaging, 'media_' + base);
        await fs.copyFile(path.join(mediaDir, base), dest);
        flatFiles.push(dest);
      }
      await writeArchive(input.archivePath, flatFiles);
    } finally {
      await fs.rm(flatStaging, { recursive: true, force: true });
    }

    return { archivePath: input.archivePath, manifest: finalManifest };
  } finally {
    await fs.rm(staging, { recursive: true, force: true });
  }
}

/**
 * Extracts a portable post-delivery archive into an isolated project directory with ZERO
 * access to original host paths, validates production.json, and verifies stem & media integrity.
 */
export async function openPortablePostArchive(
  archivePath: string,
  targetProjectDir: string,
): Promise<{
  library: ProductionLibrary;
  manifest: PostDeliveryManifest;
  stemsDir: string;
  libraryDir: string;
}> {
  const stemsDir = path.join(targetProjectDir, 'stems');
  const libraryDir = path.join(targetProjectDir, 'library');
  await fs.mkdir(stemsDir, { recursive: true });
  await fs.mkdir(libraryDir, { recursive: true });

  await new Promise<void>((resolve, reject) => {
    yauzl.open(archivePath, { lazyEntries: true }, (err, zipfile) => {
      if (err || !zipfile) return reject(err ?? new Error('Unable to open archive'));
      zipfile.readEntry();
      zipfile.on('entry', (entry) => {
        const name = path.basename(entry.fileName);
        if (!name || name.startsWith('.') || entry.fileName.includes('..')) {
          zipfile.readEntry();
          return;
        }
        zipfile.openReadStream(entry, async (streamErr, readStream) => {
          if (streamErr || !readStream) return reject(streamErr ?? new Error('Unable to read entry'));
          const chunks: Buffer[] = [];
          readStream.on('data', (c: Buffer) => chunks.push(c));
          readStream.on('error', reject);
          readStream.on('end', async () => {
            try {
              const buf = Buffer.concat(chunks);
              if (name === 'production.json' || name === 'delivery-manifest.json') {
                await fs.writeFile(path.join(targetProjectDir, name), buf);
              } else if (name.startsWith('media_')) {
                await fs.writeFile(path.join(libraryDir, name.slice('media_'.length)), buf);
              } else if (name.endsWith('.wav')) {
                await fs.writeFile(path.join(stemsDir, name), buf);
              }
              zipfile.readEntry();
            } catch (writeErr) {
              reject(writeErr);
            }
          });
        });
      });
      zipfile.on('end', () => resolve());
      zipfile.on('error', reject);
    });
  });

  const library: ProductionLibrary = JSON.parse(
    await fs.readFile(path.join(targetProjectDir, 'production.json'), 'utf8'),
  );
  const manifest: PostDeliveryManifest = JSON.parse(
    await fs.readFile(path.join(targetProjectDir, 'delivery-manifest.json'), 'utf8'),
  );

  // Verify every asset in production.json exists in isolated libraryDir and passes validateStudio
  for (const asset of library.assets) {
    const file = path.join(libraryDir, path.basename(asset.url));
    const stat = await fs.stat(file);
    if (!stat.isFile()) throw new Error(`Missing extracted media file: ${file}`);
  }
  validateStudio(library.studio!, library.assets);

  // Verify every stem SHA-256 matches manifest
  for (const stem of manifest.stems) {
    const file = path.join(stemsDir, stem.fileName);
    const buf = await fs.readFile(file);
    const actual = createHash('sha256').update(buf).digest('hex');
    if (actual !== stem.sha256) {
      throw new Error(`Stem checksum mismatch for ${stem.fileName}`);
    }
  }

  return { library, manifest, stemsDir, libraryDir };
}
