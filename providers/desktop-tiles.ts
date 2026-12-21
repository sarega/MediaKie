import fs from 'node:fs/promises';
import path from 'node:path';
import { availableParallelism } from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
const exec = promisify(execFile);
export const tileMetrics = () => ({
  requested: 0,
  hit: 0,
  joined: 0,
  stale: 0,
  decodes: 0,
  decodedTiles: 0,
  errors: 0,
  queueMs: 0,
  decodeMs: 0,
});
export type TileMetrics = ReturnType<typeof tileMetrics>;
type Request = {
  queuedAt: number;
  source: string;
  target: string;
  stamp: number;
  precise: boolean;
  ok: (file: string) => void;
  fail: (e: unknown) => void;
  live: () => boolean;
};

// At frame zoom, several timeline samples may share a source frame (VFR,
// slow motion). Decode a bounded window once, then map by source PTS.
async function preciseTiles(binary: string, dir: string, group: Request[]) {
  const start = Math.max(0, group[0].stamp - 0.25);
  const end = group.at(-1)!.stamp + 0.04;
  const decoding = exec(
    binary,
    [
      '-nostdin',
      '-hide_banner',
      '-loglevel',
      'info',
      '-protocol_whitelist',
      'file,pipe',
      '-threads',
      String(Math.min(4, availableParallelism())),
      '-ss',
      String(start),
      '-copyts',
      '-start_at_zero',
      '-i',
      group[0].source,
      '-an',
      '-sn',
      '-filter_threads',
      '1',
      '-vf',
      'trim=end=' + end.toFixed(6) + ',scale=192:-2,settb=AVTB,showinfo=checksum=0',
      '-fps_mode',
      'passthrough',
      '-frames:v',
      '240',
      '-q:v',
      '4',
      '-atomic_writing',
      '1',
      path.join(dir, '%d.jpg'),
    ],
    { timeout: 15000, windowsHide: true },
  );
  let complete = false;
  const result = decoding.then(value => ({ value }), error => ({ error })).finally(() => { complete = true; });
  const timestamps: number[] = [];
  const readTimestamp = /Parsed_showinfo[^\n]*? n:\s*(\d+)\s+pts:\s*(-?\d+)\s+pts_time:/;
  let remainder = '';
  decoding.child.stderr?.setEncoding('utf8').on('data', (chunk: string) => {
    const lines = (remainder + chunk).split('\n');
    remainder = lines.pop()!;
    for (const line of lines) {
      const match = line.match(readTimestamp);
      if (match) timestamps[Number(match[1])] = Number(match[2]);
    }
  });
  function matchingFrame(times: number[], request: Request) {
    const target = Math.round(request.stamp * 1e6);
    let index = times.length - 1;
    while (index >= 0 && times[index] > target + 1) index--;
    return index;
  }
  async function publish(request: Request, index: number) {
    // Each image is renamed atomically by FFmpeg before it becomes readable.
    // Multiple timeline samples can refer to the same immutable source JPEG.
    const staging = path.join(dir, path.basename(request.target));
    await fs.copyFile(path.join(dir, index + 1 + '.jpg'), staging);
    await fs.rename(staging, request.target);
    request.ok(request.target);
  }
  let next = 0;
  try {
    // A later PTS proves the previous displayed frame owns the requested
    // instant. Publish that JPEG while the decoder is still filling the view.
    while (!complete && next < group.length) {
      const request = group[next];
      if (!request.live()) {
        request.fail(Error('Viewport changed'));
        next++;
        continue;
      }
      if ((timestamps.at(-1) ?? -Infinity) > Math.round(request.stamp * 1e6) + 1) {
        const index = matchingFrame(timestamps, request);
        if (index < 0 || index >= 240) {
          request.fail(Error('No matching source frame'));
          next++;
          continue;
        }
        try {
          await publish(request,index);
          next++;
          continue;
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
          // showinfo runs before the image muxer commits the JPEG.
        }
      }
      await delay(8);
    }
  } catch (error) {
    decoding.child.kill();
    await result;
    throw error;
  }
  const settled = await result;
  if ('error' in settled) throw settled.error;
  // Use the complete timestamp log for the final frame and any requests not
  // reached by the early publication loop.
  const times = [...settled.value.stderr.matchAll(new RegExp(readTimestamp.source,'g'))].map(m => Number(m[2]));
  for (const request of group.slice(next)) {
    if (!request.live()) {
      request.fail(Error('Viewport changed'));
      continue;
    }
    const index = matchingFrame(times, request);
    if (index < 0 || index >= 240) {
      request.fail(Error('No matching source frame'));
      continue;
    }
    await publish(request,index);
  }
}

// One decoder per nearby group. Wide views can use sparse approximate tiles.
export function tileQueue(dir: string, binary: () => Promise<string>, metrics?: TileMetrics) {
  const queue: Request[] = [];
  let busy = false,
    completed = 0;
  async function trim() {
    const names = (await fs.readdir(dir)).filter((n) => /^[a-f0-9]{64}\.jpg$/.test(n));
    if (names.length <= 2048) return;
    const entries = [];
    for (const name of names) {
      const file = path.join(dir, name);
      const stat = await fs.stat(file).catch(() => null);
      if (stat) entries.push({ file, time: stat.mtimeMs });
    }
    for (const entry of entries.sort((a, b) => b.time - a.time).slice(1800))
      await fs.unlink(entry.file).catch(() => {});
  }
  async function drain() {
    if (busy) return;
    busy = true;
    while (queue.length) {
      const first = queue.pop()!;
      const group = [first];
      for (let i = queue.length - 1; i >= 0 && group.length < (first.precise ? 32 : 12); i--) {
        const r = queue[i];
        if (
          r.source === first.source &&
          r.precise === first.precise &&
          Math.abs(r.stamp - first.stamp) <= (first.precise ? 0.85 : 6)
        )
          group.push(...queue.splice(i, 1));
      }
      const active = group.filter((r) => r.live()).sort((a, b) => a.stamp - b.stamp);
      if (metrics) metrics.stale += group.length - active.length;
      for (const r of group) if (!active.includes(r)) r.fail(Error('Viewport changed'));
      if (!active.length) continue;
      let temp: string | undefined;
      const began = performance.now();
      if (metrics) {
        metrics.decodes++;
        metrics.queueMs += active.reduce((sum, r) => sum + began - r.queuedAt, 0);
        metrics.decodedTiles += active.length;
      }
      try {
        await fs.mkdir(dir, { recursive: true });
        temp = await fs.mkdtemp(path.join(dir, 'tiles-'));
        if (first.precise) {
          await preciseTiles(await binary(), temp, active);
          if (completed++ % 32 === 0) await trim().catch(() => {});
          continue;
        }
        const start = Math.max(0, active[0].stamp - 0.00001);
        const select = active
          .map((r, i) => 'eq(selected_n,' + i + ')*gte(t,' + Math.max(0, r.stamp - start - 0.00002).toFixed(6) + ')')
          .join('+');
        const args = [
          '-nostdin',
          '-v',
          'error',
          '-protocol_whitelist',
          'file,pipe',
          '-threads',
          '2',
          '-ss',
          String(start),
          '-i',
          first.source,
          '-an',
          '-sn',
          '-filter_threads',
          '1',
          '-vf',
          "select='" + select + "',scale=192:-2",
          '-fps_mode',
          'vfr',
          '-frames:v',
          String(active.length),
          '-q:v',
          '4',
          path.join(temp, '%d.jpg'),
        ];
        await exec(await binary(), args, { timeout: 15000, windowsHide: true });
        for (const [i, r] of active.entries()) {
          await fs.rename(path.join(temp, i + 1 + '.jpg'), r.target);
          r.ok(r.target);
        }
        if (completed++ % 32 === 0) await trim().catch(() => {});
      } catch (e) {
        if (metrics) metrics.errors++;
        for (const r of active) r.fail(e);
      } finally {
        if (metrics) metrics.decodeMs += performance.now() - began;
        if (temp) await fs.rm(temp, { force: true, recursive: true }).catch(() => {});
      }
    }
    busy = false;
  }
  return (source: string, target: string, stamp: number, live: () => boolean, precise = false) =>
    new Promise<string>((ok, fail) => {
      queue.push({ source, target, stamp, ok, fail, live, precise, queuedAt: performance.now() });
      if (!busy && queue.length === 1) setTimeout(drain, 12);
    });
}
