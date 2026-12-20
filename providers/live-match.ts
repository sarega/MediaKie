import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { stat } from 'node:fs/promises';
import { matchSize, matchPreviousScale } from './sequence-match';
import type { SequenceClip } from '../src/models/assets';
import { clipDuration, clipSourceTime } from '../src/models/sequence';
const run = promisify(execFile);
const even = (n: number) => Math.round(n / 2) * 2;
const cache = new Map<string, number>();

export async function liveMatch(
  ffmpeg: string,
  ratio: string,
  fps: number,
  previous: SequenceClip,
  current: SequenceClip,
  paths: string[],
  scale: number,
  signal: AbortSignal,
) {
  const w = ratio === '9:16' || ratio === '1:1' ? 720 : 1280,
    h = ratio === '9:16' ? 1280 : 720;
  const stamps = [clipSourceTime(previous, clipDuration(previous, fps) - 1 / fps, fps), current.start];
  const meta = await Promise.all(
    paths.map(async (p) => {
      const s = await stat(p);
      return [p, s.size, s.mtimeMs, s.ctimeMs];
    }),
  );
  const key = JSON.stringify([
    meta,
    ratio,
    stamps,
    scale,
    previous.flipX,
    previous.flipY,
    current.flipX,
    current.flipY,
  ]);
  if (cache.has(key)) return cache.get(key)!;
  const frame = async (i: number, clip: SequenceClip, z = 1) => {
    const filter = [
      `scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2,setsar=1`,
      clip.flipX ? 'hflip' : '',
      clip.flipY ? 'vflip' : '',
      z === 1
        ? ''
        : `scale=${even(w * z)}:${even(h * z)},pad=${Math.max(w, even(w * z))}:${Math.max(h, even(h * z))}:(ow-iw)/2:(oh-ih)/2,crop=${w}:${h}`,
      `scale=${matchSize}:${matchSize},format=gray`,
    ]
      .filter(Boolean)
      .join(',');
    return (
      await run(
        ffmpeg,
        [
          '-nostdin',
          '-v',
          'error',
          '-threads',
          '2',
          '-ss',
          String(stamps[i]),
          '-protocol_whitelist',
          'file,pipe',
          '-i',
          paths[i],
          '-map',
          '0:v:0',
          '-frames:v',
          '1',
          '-vf',
          filter,
          '-f',
          'rawvideo',
          'pipe:1',
        ],
        { encoding: 'buffer', windowsHide: true, timeout: 15000, signal },
      )
    ).stdout;
  };
  const result = matchPreviousScale(await frame(0, previous, scale), await frame(1, current));
  cache.set(key, result);
  if (cache.size > 1000) cache.delete(cache.keys().next().value!);
  return result;
}
