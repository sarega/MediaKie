import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createPreviewClipCache } from '../providers/preview-cache';
import { installStorageInfo, resolveStoragePaths } from '../providers/storage-info';
import { planTimelineAudio } from '../providers/timeline-audio';
import { installProductionExport } from '../providers/production-export';
import { emptyStudio, type ProductionLibrary } from '../src/models/assets';

const run = promisify(execFile);
const ffmpeg =
  process.env.FFMPEG_PATH ||
  (await fs.access('/opt/homebrew/bin/ffmpeg').then(() => '/opt/homebrew/bin/ffmpeg').catch(() => 'ffmpeg'));
const ffprobe =
  process.env.FFPROBE_PATH ||
  (await fs.access('/opt/homebrew/bin/ffprobe').then(() => '/opt/homebrew/bin/ffprobe').catch(() => 'ffprobe'));

// 1. V1-only planTimelineAudio must include alimiter to prevent hard clipping at volume > 1.0
const v1Only = { ...emptyStudio().sequence, clips: [{ id: 'c1', assetId: 'a1', start: 0, end: 3, volume: 1.8 }] };
const audioPlan = planTimelineAudio(v1Only, new Map(), [], 3, os.tmpdir());
assert.ok(audioPlan.mix.includes('-af'), 'V1-only mix should include -af');
const afVal = audioPlan.mix[audioPlan.mix.indexOf('-af') + 1];
assert.ok(afVal.includes('alimiter=limit=0.95'), `V1-only -af must include alimiter, got: ${afVal}`);
console.log('Wave2A: V1-only alimiter protection passed.');

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mediakie-wave2a-'));
try {
  // 2. Preview clip cache recovers cleanly after Clear Cache deletes directory + reset()
  const cacheDir = path.join(root, 'preview-cache', 'clips');
  const cache = createPreviewClipCache(10 * 1024 * 1024, 20, cacheDir);
  const srcFile = path.join(root, 'sample.mp4');
  await fs.writeFile(srcFile, Buffer.from('00000018ftypmp4200000000mp42isom', 'utf8'));
  const keyA = createHash('sha256').update('clip-a').digest('hex');
  await cache.remember(keyA, srcFile);
  assert.equal(await cache.restore(keyA, path.join(root, 'out-a.mp4')), true);

  // Simulate Clear Cache wiping preview-cache/clips and resetting in-memory cache
  await fs.rm(path.join(root, 'preview-cache'), { recursive: true, force: true });
  cache.reset();
  assert.equal(await cache.restore(keyA, path.join(root, 'out-a2.mp4')), false);
  const keyB = createHash('sha256').update('clip-b').digest('hex');
  await cache.remember(keyB, srcFile);
  assert.equal(await cache.restore(keyB, path.join(root, 'out-b.mp4')), true, 'Cache must recover after Clear Cache + reset()');
  console.log('Wave2A: Clear Cache directory wipe + reset() recovery passed.');

  // 3. installStorageInfo guards active renders (409) and invokes onClearCache when idle
  const storagePaths = resolveStoragePaths(root);
  await fs.mkdir(storagePaths.previewCacheDir, { recursive: true });
  let busy = true;
  let clearedHookCalled = 0;
  const routes = new Map<string, Function>();
  const mockApp = {
    get: (r: string, h: Function) => routes.set('GET ' + r, h),
    post: (r: string, h: Function) => routes.set('POST ' + r, h),
  };
  installStorageInfo(mockApp as any, storagePaths, {
    isBusy: () => busy,
    onClearCache: () => { clearedHookCalled++; },
  });
  const callClear = async () => {
    let status = 200;
    let body: any;
    const res = {
      setHeader() {},
      status(c: number) { status = c; return this; },
      json(v: any) { body = v; return this; },
    };
    await routes.get('POST /api/storage/clear-cache')!({}, res);
    return { status, body };
  };
  const blocked = await callClear();
  assert.equal(blocked.status, 409);
  assert.equal(clearedHookCalled, 0);
  busy = false;
  const allowed = await callClear();
  assert.equal(allowed.status, 200);
  assert.equal(clearedHookCalled, 1);
  console.log('Wave2A: /api/storage/clear-cache active-render 409 guard + onClearCache hook passed.');

  // 4. ProRes LT export with overlay retains 10-bit 4:2:2 (yuv422p10le)
  const libDir = path.join(root, 'prores-lib');
  await fs.mkdir(libDir, { recursive: true });
  const v1File = path.join(libDir, 'v1.mp4');
  const v2File = path.join(libDir, 'v2.mp4');
  await run(ffmpeg, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=blue:s=160x90:r=24:d=2', '-pix_fmt', 'yuv420p', v1File]);
  await run(ffmpeg, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=160x90:r=24:d=1', '-pix_fmt', 'yuv420p', v2File]);

  let data: ProductionLibrary = {
    schemaVersion: 1,
    revision: 1,
    assets: [
      { id: 'v1', name: 'v1', kind: 'video', role: 'video', source: 'imported', tags: [], createdAt: '', url: '/library/v1.mp4', metadata: { width: 160, height: 90, duration: 2, fps: 24 } },
      { id: 'v2', name: 'v2', kind: 'video', role: 'video', source: 'imported', tags: [], createdAt: '', url: '/library/v2.mp4', metadata: { width: 160, height: 90, duration: 1, fps: 24 } },
    ],
    studio: {
      ...emptyStudio(),
      sequence: {
        ...emptyStudio().sequence,
        fps: 24,
        ratio: '16:9',
        resolution: '720p',
        clips: [{ id: 'c1', assetId: 'v1', start: 0, end: 2, volume: 1, matchPrevious: false }],
        overlays: [{ id: 'o1', assetId: 'v2', start: 0, end: 1, offset: 0.5, track: 0, scale: 0.5, opacity: 0.8, volume: 0 }],
      },
    },
  };

  const expRoutes = new Map<string, Function>();
  const mockExpApp = {
    locals: {} as Record<string, any>,
    post: (rs: string | string[], h: Function) => { for (const r of Array.isArray(rs) ? rs : [rs]) expRoutes.set('POST ' + r, h); },
    get: (r: string, h: Function) => expRoutes.set('GET ' + r, h),
  };
  installProductionExport(mockExpApp as any, {
    cacheDir: path.join(root, 'exp-cache'),
    projectId: (x) => (x === 'test' ? 'test' : null),
    libraryDir: () => libDir,
    libraryUrl: (_id, f) => '/library/' + f,
    resolveFile: (u) => path.join(libDir, path.basename(u)),
    lock: async (_id, task) => task(),
    reconcile: async () => data,
    write: async (_id, next) => { data = next; },
  });
  assert.equal(typeof mockExpApp.locals.resetPreviewCaches, 'function');

  const callExp = async (method: string, route: string, body: any = {}, jobId?: string) => {
    let status = 200;
    let resBody: any;
    const res = {
      status(c: number) { status = c; return this; },
      json(v: any) { resBody = v; return this; },
      setHeader() {},
    };
    await expRoutes.get(method + ' /api/projects/:projectId/sequence/' + route)!(
      { path: '/api/projects/test/sequence/' + route, params: { projectId: 'test', jobId }, body, query: {} },
      res,
    );
    return { status, body: resBody };
  };

  const started = await callExp('POST', 'export', { revision: 1, profile: 'prores-lt', hardware: false });
  assert.equal(started.status, 202);
  let job: any;
  for (let i = 0; i < 300; i++) {
    job = (await callExp('GET', 'export/:jobId', {}, started.body.id)).body;
    if (job.status !== 'rendering') break;
    await new Promise((r) => setTimeout(r, 50));
  }
  assert.equal(job.status, 'completed', `ProRes LT export failed: ${job.error}`);
  const outFile = path.join(libDir, path.basename(job.url));
  const { stdout: pixFmtOut } = await run(ffprobe, [
    '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=pix_fmt,codec_name', '-of', 'csv=p=0', outFile,
  ]);
  assert.ok(pixFmtOut.includes('prores') && pixFmtOut.includes('yuv422p10le'), `Expected prores yuv422p10le, got: ${pixFmtOut}`);
  console.log(`Wave2A: ProRes LT export with overlay preserved 10-bit 4:2:2 (${pixFmtOut.trim()}) passed.`);

  // Exact custom raster must survive the actual FFmpeg export pipeline (not just UI state).
  data.studio.sequence={...data.studio.sequence,ratio:'15:4',frameSize:{width:960,height:256}};
  const custom=await callExp('POST','export',{revision:data.revision,profile:'standard',hardware:false});
  assert.equal(custom.status,202,JSON.stringify(custom.body));
  let customJob:any;
  for(let i=0;i<300;i++){
    customJob=(await callExp('GET','export/:jobId',{},custom.body.id)).body;
    if(customJob.status!=='rendering')break;
    await new Promise(r=>setTimeout(r,50));
  }
  assert.equal(customJob.status,'completed',customJob.error);
  const {stdout:customSize}=await run(ffprobe,['-v','error','-select_streams','v:0','-show_entries','stream=width,height','-of','csv=p=0',path.join(libDir,path.basename(customJob.url))]);
  assert.equal(customSize.trim(),'960,256');
  console.log('Exact panorama raster export preserved 960 × 256.');

  // 5. Thai Content-Disposition RFC 5987 header safety
  const thaiFilename = 'ฉากที่ 1 วิดีโอ.mp4';
  const asciiFallback = thaiFilename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_') || 'download';
  const header = `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(thaiFilename)}`;
  assert.ok(/^[\x20-\x7e]+$/.test(header), 'Content-Disposition header must be pure ASCII');
  assert.ok(header.includes("filename*=UTF-8''"), 'Header must include RFC 5987 UTF-8 filename');
  console.log('Wave2A: Thai RFC 5987 Content-Disposition header safety passed.');
} finally {
  await fs.rm(root, { recursive: true, force: true });
}
