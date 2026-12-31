import {shootingBoards} from '../src/models/shootingReferences';
// Camera Lab draws into its WebGL canvas. Ship short, ordered batches to the
// local MediaKie server so WKWebView and LAN clients do not need WebCodecs.
// Do not publish files or holds on a project while the director is rendering.
import type { Express, Request, Response } from 'express';
import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import { findMediaBinary } from './media-audio';
import type { ProductionAsset, ProductionLibrary } from '../src/models/assets';
import {
  guideDimensions,
  passes,
  shotTitle,
  shotSeconds,
  validateCameraScene,
  type CameraScene,
  type CameraPass,
} from '../src/models/cameraLab';
import {inspectUpdate,updateGuide,type GuideTarget} from '../src/models/guideUpdates';
import {boardMaster} from '../src/models/guideData';
import {validateStudio} from '../src/models/production';
import { appendAnimatic, type CameraOutput, type ShotMedia } from '../src/models/workshopAnimatic';
import { fpsExact, fpsFfmpegString } from '../src/models/timebase';

const run = promisify(execFile);
type Dependencies = {
  route: (
    handler: (req: Request, res: Response, id: string) => Promise<unknown>,
  ) => (req: Request, res: Response) => Promise<void>;
  lock: <T>(id: string, task: () => Promise<T>) => Promise<T>;
  reconcile: (id: string) => Promise<ProductionLibrary>;
  write: (id: string, lib: ProductionLibrary) => Promise<void>;
  backup: (id: string, lib: ProductionLibrary) => Promise<void>;
  scratch: () => string | undefined;
  libraryDir: (id: string) => string;
  libraryUrl: (id: string, filename: string) => string;
};
type Job = {
  id: string;
  project: string;
  dir: string;
  revision: number;
  scene: CameraScene;
  target: CameraOutput;
  placement?:GuideTarget;
  includeSound:boolean;
  pass: CameraPass;
  indices: number[];
  combinedFrames?: number;
  part: number;
  offset: number;
  signal: AbortController;
  busy: boolean;
  committing: boolean;
  timer?: NodeJS.Timeout;
};
const fail = (message: string, status = 400) => Object.assign(Error(message), { status });
const download = (job: Job) => job.target === 'movie' || job.target === 'shot';
const file = (job: Job, name: string) => path.join(job.dir, name);
const ensureRevision = (data: ProductionLibrary, revision: number) => {
  if (data.revision !== revision)
    throw fail(
      'The project changed during rendering. Your existing cut is untouched. Review the latest project and send again.',
      409,
    );
};

// Each frame is length-prefixed. Reject invalid dimensions before giving local
// media to FFmpeg. No project paths, command arguments or URLs come from a batch.
function readFrames(body: Buffer, scene: CameraScene) {
  if (!Buffer.isBuffer(body) || !body.length) throw fail('Missing Camera Lab frames.');
  const images: Buffer[] = [],
    { width, height } = guideDimensions(scene);
  for (let pos = 0; pos < body.length; ) {
    if (pos + 4 > body.length || images.length >= 12) throw fail('Invalid frame batch.');
    const n = body.readUInt32BE(pos);
    pos += 4;
    if (n < 24 || n > 4 * 1024 * 1024 || pos + n > body.length) throw fail('Incomplete Camera Lab frame.');
    const image = body.subarray(pos, pos + n);
    pos += n;
    if (image.readUInt16BE(0) !== 0xffd8 || image.readUInt16BE(n - 2) !== 0xffd9)
      throw fail('Expected JPEG frames.');
    let valid = false;
    for (let p = 2; p + 9 < n && image[p] === 255; ) {
      const kind = image[p + 1],
        len = image.readUInt16BE(p + 2);
      if (len < 2 || p + 2 + len > n) break;
      if ([0xc0, 0xc1, 0xc2].includes(kind)) {
        valid = image.readUInt16BE(p + 5) === height && image.readUInt16BE(p + 7) === width;
        break;
      }
      p += len + 2;
    }
    if (!valid) throw fail('Camera frame size does not match the saved scene.');
    images.push(image);
  }
  return images;
}
async function encode(job: Job) {
  const output = file(job, (job.combinedFrames ? 0 : job.part) + '.mp4'),
    source = file(job, 'frames.mjpg');
  const cmd = { signal: job.signal.signal, timeout: 180000, maxBuffer: 256 * 1024 };
  const { width, height } = guideDimensions(job.scene);
  const count = job.combinedFrames ?? job.scene.shots[job.indices[job.part]].frameCount;
  const rate = fpsFfmpegString(job.scene.fps);
  try {
    await run(
      await findMediaBinary('ffmpeg'),
      [
        '-nostdin',
        '-hide_banner',
        '-loglevel',
        'error',
        '-xerror',
        '-protocol_whitelist',
        'file,pipe',
        '-f',
        'mjpeg',
        '-framerate',
        rate,
        '-i',
        source,
        '-an',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '16',
        '-pix_fmt',
        'yuv420p',
        '-movflags',
        '+faststart',
        output,
      ],
      cmd,
    );
    const { stdout } = await run(
      await findMediaBinary('ffprobe'),
      ['-v', 'error', '-count_frames', '-show_streams', '-of', 'json', output],
      cmd,
    );
    const { streams } = JSON.parse(stdout),
      v = streams?.[0];
    if (
      streams?.length !== 1 ||
      v.codec_name !== 'h264' ||
      v.width !== width ||
      v.height !== height ||
      Number(v.nb_read_frames) !== count ||
      Number(v.start_time) !== 0 ||
      v.r_frame_rate !== (rate.includes('/') ? rate : rate + '/1')
    )
      throw Error('Invalid encoded frames.');
    await fs.unlink(source);
  } catch (e: any) {
    if (job.signal.signal.aborted) throw fail('Render cancelled.', 409);
    if (e.code === 'ENOENT') throw fail('Camera Lab needs FFmpeg and FFprobe on the MediaKie server.', 422);
    throw fail(
      (job.combinedFrames ? 'Could not verify the movie' : 'Could not verify the video for shot ' + (job.part + 1)) +
        '. Check free space and the FFmpeg encoder.',
      422,
    );
  }
}
async function moviePath(job: Job) {
  if (job.combinedFrames || job.indices.length === 1) return file(job, '0.mp4');
  const list = file(job, 'cuts.txt'),
    output = file(job, 'movie.mp4');
  await fs.writeFile(list, job.indices.map((_, i) => 'file ' + i + '.mp4').join('\n') + '\n');
  // Rebuild PTS from the frame index, including fractional frame rates.
  await run(
    await findMediaBinary('ffmpeg'),
    [
      '-nostdin',
      '-loglevel',
      'error',
      '-protocol_whitelist',
      'file,pipe',
      '-f',
      'concat',
      '-safe',
      '1',
      '-i',
      list,
      '-vf',
      'setpts=N/(' + fpsFfmpegString(job.scene.fps) + '*TB)',
      '-an',
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '16',
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      output,
    ],
    { signal: job.signal.signal, timeout: 600000 },
  );
  return output;
}

export function installWorkshopAnimatics(app: Express, d: Dependencies) {
  const jobs = new Map<string, Job>(),
    prefix = '/api/projects/:projectId/workshop/animatics';
  const cleanup = async (job: Job) => {
    clearTimeout(job.timer);
    jobs.delete(job.id);
    await fs.rm(job.dir, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
  };
  const arm = (job: Job) => {
    clearTimeout(job.timer);
    job.timer = setTimeout(() => {
      void cleanup(job);
    }, 5 * 60_000);
    job.timer.unref();
  };
  const get = (id: string, token: string) => {
    const job = jobs.get(token);
    if (!job || job.project !== id) throw fail('Camera Lab render expired. Send the scene again.', 404);
    return job;
  };
  app.post(
    prefix,
    d.route(async (req, res, id) => {
      const { revision, sceneId, target, pass, shotId, placement, includeSound } = req.body ?? {};
      if (
        !['shooting', 'movie', 'shot'].includes(target) ||
        typeof pass !== 'string' ||
        !Object.hasOwn(passes, pass)
      )
        throw fail('Select a Camera Lab destination and a view.');
      const data = await d.lock(id, () => d.reconcile(id));
      ensureRevision(data, revision);
      const scene = data.studio?.workshop?.scenes.find((s) => s.id === sceneId);
      if (!scene) throw fail('Save this camera scene before sending it.');
      validateCameraScene(scene);
      if(placement!==undefined&&(!placement||target!=='shooting')||
        includeSound!==undefined&&typeof includeSound!=='boolean')throw fail('Invalid guide options.');
      if (!placement&&target === 'shooting' && (data.studio.savedSequences?.length ?? 0) >= 99)
        throw fail('This project already contains 100 timelines. Export a movie instead.');
      const indices = scene.shots.flatMap((s, i) => (!placement&&target !== 'shot' || s.id === shotId ? [i] : []));
      if (indices.length === 0) throw fail('The selected shot no longer exists.');
      try {
        if(placement)inspectUpdate(shootingBoards(data.studio),scene,scene.shots[indices[0]],placement);
        else if(includeSound!==false&&target==='shooting')boardMaster(data.studio,scene,data.assets);
      }catch(e){throw fail(e.message,422);}
      if (jobs.size >= 8)
        throw fail('Camera Lab render queue is full. Finish or cancel another render first.', 429);
      const dir = await fs.mkdtemp(path.join(d.scratch() || os.tmpdir(), 'camera-lab-'));
      // Direct downloads don't need per-shot assets. Feed a continuous
      // sequence of verified JPEGs to one encoder to preserve every cut and
      // avoid a second lossy encode. Bound scratch space and encoder runtime
      // by the existing maximum for one shot. Long movies still spool by shot.
      const total = indices.reduce((frames, i) => frames + scene.shots[i].frameCount, 0);
      const combinedFrames = target === 'movie' && indices.length > 1 && total <= Math.round(fpsExact(scene.fps)*60)
        ? total : undefined;
      const job: Job = {
        id: randomUUID(),
        project: id,
        dir,
        revision,
        scene,
        target,
        placement,
        includeSound:includeSound!==false,
        pass: pass as CameraPass,
        indices,
        combinedFrames,
        part: 0,
        offset: 0,
        signal: new AbortController(),
        busy: false,
        committing: false,
      };
      jobs.set(job.id, job);
      arm(job);
      if (res.destroyed) return cleanup(job);
      res.json({ id: job.id });
    }),
  );
  app.delete(
    prefix + '/:job',
    d.route(async (req, res, id) => {
      const job = get(id, req.params.job);
      if (job.committing) throw fail('Already saving the animatic.', 409);
      job.signal.abort();
      if (!job.busy) await cleanup(job);
      res.status(204).end();
    }),
  );
  app.put(
    prefix + '/:job/frames',
    express.raw({ type: 'application/octet-stream', limit: '48mb' }),
    d.route(async (req, res, id) => {
      const job = get(id, req.params.job);
      if (
        job.busy ||
        job.part >= job.indices.length ||
        Number(req.query.part) !== job.part ||
        Number(req.query.offset) !== job.offset
      )
        throw fail('Camera Lab frames arrived out of order.', 409);
      const batch = readFrames(req.body, job.scene);
      const shot = job.scene.shots[job.indices[job.part]];
      if (job.offset + batch.length > shot.frameCount) throw fail('Frame batch crosses a cut.');
      clearTimeout(job.timer);
      job.busy = true;
      try {
        if (!download(job)) {
          // Store the actual head and last included frame of the selected
          // source window, including when either falls inside a JPEG batch.
          const head=job.placement?.sourceIn??0;
          const tail=head+(job.placement?.frames??shot.frameCount)-1;
          for(const [n,label] of [[head,'start'],[tail,'end']] as const)
            if(n>=job.offset&&n<job.offset+batch.length)
              await fs.writeFile(file(job,job.part+'-'+label+'.jpg'),batch[n-job.offset]);
        }
        await fs.appendFile(file(job, 'frames.mjpg'), Buffer.concat(batch));
        job.offset += batch.length;
        if (job.offset === shot.frameCount) {
          if (!job.combinedFrames || job.part === job.indices.length - 1) await encode(job);
          job.offset = 0;
          job.part++;
        }
        if (job.signal.signal.aborted || res.destroyed) return await cleanup(job);
        arm(job);
        res.json({ part: job.part, offset: job.offset });
      } catch (e) {
        await cleanup(job);
        throw e;
      } finally {
        job.busy = false;
      }
    }),
  );
  app.post(
    prefix + '/:job/finish',
    d.route(async (req, res, id) => {
      const job = get(id, req.params.job);
      if (job.busy || job.part !== job.indices.length || job.offset !== 0)
        throw fail('Complete every shot before saving.', 409);
      clearTimeout(job.timer);
      job.busy = true;
      try {
        if (download(job)) {
          const output = await moviePath(job);
          await new Promise<void>((resolve, reject) =>
            res.download(output, 'Animatic.mp4', (err) => (err ? reject(err) : resolve())),
          );
          return;
        }
        job.committing = true;
        const next = await d.lock(id, async () => {
          const data = await d.reconcile(id);
          ensureRevision(data, job.revision);
          const scene = job.scene;
          const saved = data.studio?.workshop?.scenes.find((s) => s.id === scene.id);
          if (!saved || JSON.stringify(saved) !== JSON.stringify(scene))
            throw fail('Scene changed. Render the current version.', 409);
          const staged: { from: string; to: string }[] = [],
            created: string[] = [];
          const media: ShotMedia[] = [];
          for (const [part,i] of job.indices.entries()) {
            const k=scene.shots[i];
            const build = async (suffix: string, label: string, video = false): Promise<ProductionAsset> => {
              const from = file(job, part + suffix),
                bytes = (await fs.stat(from)).size;
              const filename = randomUUID() + (video ? '.mp4' : '.jpg');
              staged.push({ from, to: path.join(d.libraryDir(id), filename) });
              return {
                id: 'a_' + randomUUID(),
                source: 'imported',
                createdAt: new Date().toISOString(),
                name: [scene.title || 'Camera Lab', String(i + 1).padStart(2, '0'), shotTitle(k, i), label]
                  .join(' · ')
                  .slice(0, 200),
                url: d.libraryUrl(id, filename),
                kind: video ? 'video' : 'image',
                role: video ? 'video' : 'storyboard',
                tags: ['Camera Lab', passes[job.pass], label],
                metadata: {
                  bytes,
                  ...guideDimensions(scene),
                  ...(video
                    ? {
                        mimeType: 'video/mp4',
                        codec: 'h264',
                        duration: shotSeconds(scene, k),
                        fps: scene.fps,
                      }
                    : { mimeType: 'image/jpeg' }),
                },
              };
            };
            media.push({
              shotId: k.id,
              clip: await build('.mp4', 'Animatic', true),
              start: await build('-start.jpg', 'Start'),
              end: await build('-end.jpg', 'End'),
            });
          }
          let update: ReturnType<typeof appendAnimatic>;
          try {
            if(job.placement){
              update=updateGuide(shootingBoards(data.studio),data.assets,scene,job.pass,media[0],job.placement);
              validateStudio(update.studio,update.assets);
            }else update = appendAnimatic(shootingBoards(data.studio), data.assets, scene, job.pass, media, randomUUID(),job.includeSound);
          } catch (e: any) {
            throw fail(e.message, 422);
          }
          const result = { ...data, ...update, revision: data.revision + 1 };
          await d.backup(id, data);
          try {
            for (const { from, to } of staged) {
              await fs.copyFile(from, to, fs.constants.COPYFILE_EXCL);
              created.push(to);
            }
            await d.write(id, result);
            return result;
          } catch (e) {
            await Promise.all(created.map((f) => fs.unlink(f).catch(() => {})));
            throw e;
          }
        });
        res.json(next);
      } finally {
        await cleanup(job);
      }
    }),
  );
}
