import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const run = promisify(execFile);
export async function hardwareEncode(
  binary: string,
  width: number,
  height: number,
  high: boolean,
  signal: AbortSignal,
) {
  const candidates =
    process.platform === 'darwin'
      ? ['h264_videotoolbox']
      : process.platform === 'win32'
        ? ['h264_nvenc', 'h264_qsv', 'h264_amf']
        : [];
  for (const name of candidates) {
    if (signal.aborted) break;
    const args = [
      '-c:v',
      name,
      ...(name === 'h264_videotoolbox' ? ['-allow_sw', '0'] : []),
      '-b:v',
      high ? '24M' : '12M',
      '-pix_fmt',
      'yuv420p',
    ];
    try {
      await run(
        binary,
        [
          '-nostdin',
          '-v',
          'error',
          '-f',
          'lavfi',
          '-i',
          `color=s=${width}x${height}:r=30`,
          '-frames:v',
          '3',
          ...args,
          '-f',
          'null',
          '-',
        ],
        { signal, timeout: 8000, windowsHide: true },
      );
      return args;
    } catch {
      /* Try the next adapter, then use the existing software path. */
    }
  }
  return null;
}
