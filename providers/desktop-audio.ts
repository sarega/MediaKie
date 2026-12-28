import { createHash, randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import fs from 'node:fs/promises';
import type { Express } from 'express';
import {eq,processedPCM} from './timeline-audio';
import { tempoAndPitch } from './tempo';
const run = promisify(execFile);
const pcmBytes = (duration:number) => Math.round(duration*48000)*4;
const budget = 512 * 1024 * 1024;
export function installRetime(app: Express, home: string, resolve: (url: string) => string | null) {
  const dir = path.join(home, 'desktop-audio');
  let queue = Promise.resolve();
  // Reuse the already decoded waveform on splits and inward trims. The
  // index contains metadata only and is pruned along with the disk cache.
  const spans=new Map<string,{source:string;start:number;frames:number}>();
  app.post('/api/desktop/retime', async (req, res) => {
    const mixer=req.body?.mixer===true;
    const entries = req.body?.entries;
    if (
      !Array.isArray(entries) ||
      !entries.length ||
      entries.length > (mixer?1000:300) ||
      !entries.every(
        (e) =>
          typeof e?.url === 'string' &&
          Number.isFinite(e.start) &&
          e.start >= 0 &&
          Number.isFinite(e.rate) &&
          e.rate >= 0.1 &&
          e.rate <= 8 &&
          Number.isFinite(e.duration) &&
          e.duration > 0 && (!mixer || pcmBytes(e.duration)>0) &&
          (e.pitch === undefined || (Number.isFinite(e.pitch) && e.pitch >= -12 && e.pitch <= 12)) &&
          e.start + e.rate * e.duration <= 86400,
      )
    )
      return res.sendStatus(400);
    // Identical edits share one mapped PCM file even if used on many tracks.
    const requested = new Map<string,number>();
    for(const e of entries)requested.set(JSON.stringify([e.url,e.start,e.rate,e.pitch??0,e.duration,mixer?eq(e.eq):null]),
      (mixer?pcmBytes(e.duration):e.duration*192000)+4096);
    if([...requested.values()].reduce((n,size)=>n+size,0)>budget)return res.sendStatus(mixer?413:400);
    const cancel = new AbortController();
    res.once('close', () => cancel.abort());
    const { signal } = cancel;
    // One audio render at a time. Reuse across gain, color, position and zoom edits.
    const work = queue.then(async () => {
      signal.throwIfAborted();
      await fs.mkdir(dir, { recursive: true });
      if ((await fs.lstat(dir)).isSymbolicLink()) throw Error('Linked cache');
      const cached = new Map<string, { size: number; at: number }>();
      let bytes = 0;
      for (const name of await fs.readdir(dir)) {
        if (!/^[0-9a-f]{64}\.(wav|pcm)$/.test(name)) continue;
        const stat = await fs.lstat(path.join(dir, name));
        if (!stat.isFile()) continue;
        cached.set(name, { size: stat.size, at: stat.mtimeMs });
        bytes += stat.size;
      }
      for(const key of spans.keys())if(!cached.has(key))spans.delete(key);
      const keys: (string | null)[] = [];
      const slices:{skip:number;frames:number}[]=[];
      for (const { url, start, rate, duration, eq: preset, pitch = 0 } of entries) {
        signal.throwIfAborted();
        const source = resolve(url);
        if (!source || !(mixer?/\.(mp4|m4v|mov|wav|mp3|m4a|aac|flac|ogg|webm|mkv|aiff?)$/i:/\.(mp4|m4v|mov)$/i).test(source)) throw Error('Invalid source');
        const stat = await fs.lstat(source);
        if (!stat.isFile()) throw Error('Invalid source');
        const safePitch = Number.isFinite(pitch) ? Math.max(-12, Math.min(12, pitch)) : 0;
        const key =
          createHash('sha256')
            .update(JSON.stringify([mixer?['mix3',eq(preset),safePitch,stat.ctimeMs]:[rate > 2 ? 'speed-v2' : 'speed-v1', safePitch], source, stat.mtimeMs, stat.size, start, rate, duration]))
            .digest('hex') + (mixer?'.pcm':'.wav');
        const identity=JSON.stringify([source,stat.size,stat.mtimeMs,stat.ctimeMs,eq(preset),safePitch]);
        const frames=pcmBytes(duration)/4;
        const slice={skip:0,frames};
        slices.push(slice);
        if(mixer&&rate===1&&safePitch===0&&req.body.slices===true){
          let found=false;
          for(const [name,span] of spans){
            if(span.source!==identity||cached.get(name)?.size!==span.frames*4)continue;
            const skip=Math.round((start-span.start)*48000);
            if(skip<0||skip+frames>span.frames)continue;
            const now=new Date();
            await fs.utimes(path.join(dir,name),now,now);
            keys.push(name);
            slice.skip=skip;
            slice.frames=span.frames;
            found=true;
            break;
          }
          if(found)continue;
        }
        const output = path.join(dir, key);
        const hit=cached.get(key);
        if (hit && mixer && hit.size!==pcmBytes(duration)) {
          // A partial file must never be mapped as a shorter, apparently valid clip.
          await fs.unlink(output);
          bytes-=hit.size;
          cached.delete(key);
        }
        if (cached.has(key)) {
          const now = new Date();
          await fs.utimes(output, now, now);
          if(mixer&&rate===1)spans.set(key,{source:identity,start,frames});
          keys.push(key);
          continue;
        }
        const options = { signal, windowsHide: true, timeout: 60000 };
        const { stdout } = await run(
          process.env.FFPROBE_PATH || 'ffprobe',
          [
            '-v',
            'error',
            '-protocol_whitelist',
            'file,pipe',
            '-select_streams',
            'a:0',
            '-show_entries',
            'stream=index',
            '-of',
            'csv=p=0',
            source,
          ],
          options,
        );
        if (!stdout.trim()) {
          keys.push(null);
          continue;
        }
        for (const [name, entry] of [...cached].sort((a, b) => a[1].at - b[1].at)) {
          if (bytes + duration * 192000 + 4096 <= budget) break;
          if (keys.includes(name)) continue;
          await fs.unlink(path.join(dir, name));
          bytes -= entry.size;
          cached.delete(name);
        }
        const temp = path.join(dir, randomUUID() + '.wav');
        try {
          await run(
            process.env.FFMPEG_PATH || 'ffmpeg',
            [
              '-v',
              'error',
              '-nostdin',
              '-ss',
              String(start),
              ...(mixer?[]:['-t',String(rate * duration)]),
              '-protocol_whitelist',
              'file,pipe',
              '-i',
              source,
              '-vn',
              '-map',
              '0:a:0',
              '-af',
              mixer?processedPCM(rate,duration,safePitch,preset):
                'atrim=duration=' + rate * duration + ',asetpts=PTS-STARTPTS,' + tempoAndPitch(rate, safePitch) + 'apad',
              '-ar',
              '48000',
              '-ac',
              '2',
              ...(mixer?[]:['-t',String(duration)]),
              '-c:a',
              'pcm_s16le',
              ...(mixer?['-f','s16le']:[]),temp,
            ],
            options,
          );
          signal.throwIfAborted();
          const size = (await fs.stat(temp)).size;
          if(mixer&&size!==pcmBytes(duration))throw Error('Incomplete audio render');
          await fs.rename(temp, output);
          cached.set(key, { size, at: Date.now() });
          bytes += size;
          if(mixer&&rate===1)spans.set(key,{source:identity,start,frames});
          keys.push(key);
        } finally {
          await fs.unlink(temp).catch(() => {});
        }
      }
      return {keys,...(mixer&&req.body.slices===true?{slices}:{})};
    });
    queue = work.then(
      () => {},
      () => {},
    );
    try {
      res.json(await work);
    } catch {
      if (!res.destroyed) res.sendStatus(422);
    }
  });
}
