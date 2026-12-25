import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { installProductionLibrary } from '../providers/production-library';
import { installProductionExport } from '../providers/production-export';
import { previewRanges } from '../providers/preview-ranges';
import { emptyStudio, studioAssetIds, type ProductionAsset, type ProductionLibrary } from '../src/models/assets';
import { inspectCadence } from '../src/models/timelineClock';
import { MODEL_REGISTRY } from '../src/models/registry';
import { buildTimelineGenInput, minPositiveDurationFor } from '../src/models/timelineGenerate';

const run = promisify(execFile);
const ffmpeg =
  process.env.FFMPEG_PATH ||
  (await fs.access('/opt/homebrew/bin/ffmpeg').then(() => '/opt/homebrew/bin/ffmpeg').catch(() => 'ffmpeg'));

// 1. inspectCadence: 30fps and 24fps must never mis-suggest 29.97 or 23.976
for (const rate of [23.976, 24, 25, 29.97, 30, 50, 59.94, 60] as const) {
  const seq = {
    ...emptyStudio().sequence,
    fps: 24 as const,
    clips: [{ id: 'c1', assetId: 'a1', start: 0, end: 5, volume: 1 }],
  };
  const assets = [{ id: 'a1', kind: 'video', url: '/library/v.mp4', metadata: { fps: rate } }] as ProductionAsset[];
  assert.equal(inspectCadence(seq, assets).suggested, rate, `Expected inspectCadence to suggest ${rate}`);
}
console.log('Wave1: inspectCadence exact FPS suggestions (23.976/24/29.97/30/59.94/60) passed.');

// 2. minPositiveDurationFor & buildTimelineGenInput clamping when durParam.min === -1
const findModel = (id: string) => {
  const m = MODEL_REGISTRY.find((x) => x.id === id);
  assert.ok(m, `Missing model ${id}`);
  return m;
};
assert.equal(minPositiveDurationFor(findModel('bytedance/seedance-2-6')), 4);
assert.equal(minPositiveDurationFor(findModel('bytedance/seedance-2-6-flash')), 4);
assert.equal(minPositiveDurationFor(findModel('wan/3-0-video')), 2);
assert.equal(minPositiveDurationFor(findModel('happywan/video-prime')), 2);
assert.equal(minPositiveDurationFor(findModel('pixverse-v7/reference-to-video')), 3);
assert.equal(buildTimelineGenInput(findModel('bytedance/seedance-2-6'), 'fill-gap', { duration: 2 }).duration, 4);
assert.equal(buildTimelineGenInput(findModel('bytedance/seedance-2-6'), 'fill-gap', { duration: -1 }).duration, -1);
assert.equal(buildTimelineGenInput(findModel('wan/3-0-video'), 'fill-gap', { duration: 1 }).duration, 2);
console.log('Wave1: Fit Gap positive min duration clamping (Seedance/Wan/HappyWan/PixVerse) passed.');

// 3. studioAssetIds protects upscale originalAssetId & upscaledAssetId
const studioWithUpscale = emptyStudio();
studioWithUpscale.sequence.clips = [
  {
    id: 'c-up',
    assetId: 'asset-4k',
    start: 0,
    end: 4,
    volume: 1,
    upscale: {
      originalAssetId: 'asset-720',
      upscaledAssetId: 'asset-4k',
      model: 'video/upscale',
      resolution: '2160p',
      status: 'approved',
    },
  },
];
const usedIds = new Set(studioAssetIds(studioWithUpscale));
assert.ok(usedIds.has('asset-4k'), 'studioAssetIds must include active upscaledAssetId');
assert.ok(usedIds.has('asset-720'), 'studioAssetIds must protect originalAssetId for rollback');
console.log('Wave1: studioAssetIds protects upscale originalAssetId & upscaledAssetId passed.');

// 4. NTSC previewRanges integer GOP windowing (23.976 & 29.97)
for (const fps of [23.976, 29.97, 59.94] as const) {
  const q = {
    ...emptyStudio().sequence,
    fps,
    clips: [{ id: 'c1', assetId: 'a1', start: 0, end: 3, volume: 1 }],
  };
  const ranges = previewRanges(q, { a1: 'fp1' }, [1], 320, 180);
  assert.ok(ranges.length >= 3);
  for (const r of ranges) {
    assert.ok(Number.isInteger(r.start), `range.start must be integer at ${fps}fps, got ${r.start}`);
    assert.ok(Number.isInteger(r.stop), `range.stop must be integer at ${fps}fps, got ${r.stop}`);
    assert.ok(r.stop > r.start, `range must be non-empty at ${fps}fps`);
  }
}
console.log('Wave1: NTSC fractional FPS integer GOP range windowing passed.');

// 5. Server route POST /api/projects/:projectId/assets/import-url + Real FFmpeg Export (offset fadeOut + PiP alpha)
const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mediakie-wave1-p0-'));
try {
  const projectDir = path.join(root, 'projects', 'p1');
  const libraryDir = path.join(projectDir, 'library');
  const sharedDir = path.join(root, 'shared-library');
  await fs.mkdir(libraryDir, { recursive: true });
  await fs.mkdir(sharedDir, { recursive: true });
  await fs.writeFile(path.join(projectDir, 'project.json'), JSON.stringify({ id: 'p1', name: 'Wave1' }));

  // Create valid 1x1 PNG in library (simulating generated upscale output saved locally)
  const png1x1 = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==',
    'base64',
  );
  const localUpscaledFile = path.join(libraryDir, 'upscaled-local.png');
  await fs.writeFile(localUpscaledFile, png1x1);

  const libHandlers = new Map<string, Function>();
  const mockLibApp = {
    use: () => {},
    get: (r: string, ...fns: Function[]) => libHandlers.set('GET ' + r, fns[fns.length - 1]),
    put: (r: string, ...fns: Function[]) => libHandlers.set('PUT ' + r, fns[fns.length - 1]),
    post: (r: string, ...fns: Function[]) => libHandlers.set('POST ' + r, fns[fns.length - 1]),
    patch: (r: string, ...fns: Function[]) => libHandlers.set('PATCH ' + r, fns[fns.length - 1]),
    delete: (r: string, ...fns: Function[]) => libHandlers.set('DELETE ' + r, fns[fns.length - 1]),
  };
  installProductionLibrary(mockLibApp as any, {
    projectDir: () => projectDir,
    sharedDir,
    listProjects: async () => [{ id: 'p1', name: 'Wave1' }],
    libraryDir: () => libraryDir,
    libraryUrl: (_id, name) => `/projects/p1/library/${name}`,
    projectId: (raw) => (raw === 'p1' ? 'p1' : null),
    readHistory: async () => [],
    writeHistoryFile: async () => {},
    lock: async (_id, task) => task(),
    resolveFile: (url) => {
      if (url.startsWith('/projects/p1/library/')) return path.join(libraryDir, path.basename(url));
      return null;
    },
    hideJobs: async () => {},
    inputReferences: async () => [],
    fetchRemote: async () => ({ buffer: png1x1, contentType: 'image/png' }),
  });

  const importUrlHandler = libHandlers.get('POST /api/projects/:projectId/assets/import-url');
  assert.ok(importUrlHandler, 'POST /api/projects/:projectId/assets/import-url route must exist');

  const callImportUrl = async (body: Record<string, unknown>) => {
    let status = 200;
    let payload: any;
    const res = {
      status(code: number) {
        status = code;
        return this;
      },
      json(v: any) {
        payload = v;
        return this;
      },
    };
    await importUrlHandler({ params: { projectId: 'p1' }, body }, res);
    return { status, body: payload };
  };

  // Case A: local project URL with role='image' (sent by SequenceEditor upscale) -> sanitized cleanly & returns { asset, assets, revision }
  const localImport = await callImportUrl({
    url: '/projects/p1/library/upscaled-local.png',
    name: 'Hero Shot (4K)',
    role: 'image',
    source: 'generated',
    revision: 0,
  });
  assert.equal(localImport.status, 200);
  assert.equal(localImport.body.asset.name, 'Hero Shot (4K)');
  assert.equal(localImport.body.asset.kind, 'image');
  assert.equal(localImport.body.asset.role, 'other');
  assert.equal(localImport.body.revision, 1);

  // Case B: remote URL import with stale revision (0) still succeeds without 409
  const remoteImport = await callImportUrl({
    url: 'https://cdn.example.com/upscaled-remote.png',
    name: 'Remote Upscale (2K)',
    role: 'image',
    source: 'generated',
    revision: 0,
  });
  assert.equal(remoteImport.status, 200);
  assert.equal(remoteImport.body.asset.name, 'Remote Upscale (2K)');
  assert.equal(remoteImport.body.revision, 2);
  assert.equal(remoteImport.body.assets.length, 2);
  console.log('Wave1: POST /api/projects/:projectId/assets/import-url (local + remote + role sanitization) passed.');

  // 6. Real FFmpeg Full Export: Green V1 + Red V2 PiP (scale 0.5) at offset=2.0s with fadeIn=0.25, fadeOut=0.25
  const exportLibDir = path.join(root, 'export-lib');
  await fs.mkdir(exportLibDir, { recursive: true });
  const greenV1 = path.join(exportLibDir, 'green.mp4');
  const redV2 = path.join(exportLibDir, 'red.mp4');
  await run(ffmpeg, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=0x00ff00:s=160x90:r=24:d=4', '-pix_fmt', 'yuv420p', greenV1]);
  await run(ffmpeg, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=0xff0000:s=160x90:r=24:d=2', '-pix_fmt', 'yuv420p', redV2]);

  let exportData: ProductionLibrary = {
    schemaVersion: 1,
    revision: 1,
    assets: [
      { id: 'v1', name: 'green', kind: 'video', role: 'video', source: 'imported', tags: [], createdAt: '', url: '/library/green.mp4', metadata: { width: 160, height: 90, duration: 4, fps: 24 } },
      { id: 'v2', name: 'red', kind: 'video', role: 'video', source: 'imported', tags: [], createdAt: '', url: '/library/red.mp4', metadata: { width: 160, height: 90, duration: 2, fps: 24 } },
    ],
    studio: {
      ...emptyStudio(),
      sequence: {
        ...emptyStudio().sequence,
        fps: 24,
        ratio: '16:9',
        resolution: '720p',
        clips: [{ id: 'c1', assetId: 'v1', start: 0, end: 4, volume: 1, matchPrevious: false }],
        overlays: [
          {
            id: 'ov1',
            assetId: 'v2',
            start: 0,
            end: 1.5,
            offset: 2.0,
            track: 0,
            scale: 0.5,
            x: 0,
            y: 0,
            opacity: 1,
            fadeIn: 0.25,
            fadeOut: 0.25,
            volume: 0,
          },
        ],
      },
    },
  };

  const expHandlers = new Map<string, Function>();
  const mockExpApp = {
    locals: {},
    post: (routes: string | string[], handler: Function) => {
      for (const r of Array.isArray(routes) ? routes : [routes]) expHandlers.set('POST ' + r, handler);
    },
    get: (r: string, handler: Function) => expHandlers.set('GET ' + r, handler),
  };
  installProductionExport(mockExpApp as any, {
    cacheDir: path.join(root, 'export-cache'),
    projectId: (x) => (x === 'test' ? 'test' : null),
    libraryDir: () => exportLibDir,
    libraryUrl: (_id, f) => '/library/' + f,
    resolveFile: (url) => path.join(exportLibDir, path.basename(url)),
    lock: async (_id, task) => task(),
    reconcile: async () => exportData,
    write: async (_id, next) => {
      exportData = next;
    },
  });

  const callExp = async (method: string, route: string, body: any = {}, jobId?: string) => {
    const h = expHandlers.get(method + ' /api/projects/:projectId/sequence/' + route)!;
    let status = 200;
    let result: any;
    const res = {
      status(c: number) { status = c; return this; },
      json(v: any) { result = v; return this; },
      setHeader() {},
    };
    await h({ path: '/api/projects/test/sequence/' + route, params: { projectId: 'test', jobId }, body, query: {} }, res);
    return { status, body: result };
  };

  const started = await callExp('POST', 'export', { revision: exportData.revision, profile: 'standard', hardware: false });
  assert.equal(started.status, 202);
  let job: any;
  for (let i = 0; i < 300; i++) {
    job = (await callExp('GET', 'export/:jobId', {}, started.body.id)).body;
    if (job.status !== 'rendering') break;
    await new Promise((r) => setTimeout(r, 50));
  }
  assert.equal(job.status, 'completed', `Export failed: ${job.error}`);
  const exportedFile = path.join(exportLibDir, path.basename(job.url));

  // Probe RGB pixels at t=2.75s (center of offset=2.0..3.5 overlay with fadeIn=0.25, fadeOut=0.25)
  const { stdout: rgbBuf } = await run(
    ffmpeg,
    ['-v', 'error', '-ss', '2.75', '-i', exportedFile, '-frames:v', '1', '-vf', 'scale=160:90', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'],
    { encoding: 'buffer', maxBuffer: 2 * 1024 * 1024 },
  );
  const pixelAt = (x: number, y: number) => {
    const idx = (y * 160 + x) * 3;
    return [rgbBuf[idx], rgbBuf[idx + 1], rgbBuf[idx + 2]] as const;
  };
  const corner = pixelAt(8, 8);
  const center = pixelAt(80, 45);
  assert.ok(corner[1] > 180 && corner[0] < 80, `Corner behind PiP must show green V1 (not black box!), got RGB(${corner.join(',')})`);
  assert.ok(center[0] > 180 && center[1] < 80, `Center of offset fadeOut overlay must be visible red (not invisible!), got RGB(${center.join(',')})`);
  console.log(`Wave1: Real FFmpeg Export PiP alpha (corner RGB=${corner.join(',')}) + offset fadeOut visibility (center RGB=${center.join(',')}) passed.`);
} finally {
  await fs.rm(root, { recursive: true, force: true });
}
