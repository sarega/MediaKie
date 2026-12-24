import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const run = promisify(execFile);

export type HardwareEncodeResult = {
  codec: string;
  label: string;
  inputArgs: string[];
  outputArgs: string[];
};

export function videoBitrateFor(width: number, height: number, high: boolean): string {
  const maxDim = Math.max(width, height);
  if (maxDim >= 3200) return high ? '50M' : '28M'; // 4K
  if (maxDim >= 2200) return high ? '36M' : '18M'; // 1440p
  if (maxDim >= 1600) return high ? '24M' : '12M'; // 1080p
  return high ? '16M' : '8M'; // 720p and below
}

export async function hardwareEncode(
  binary: string,
  width: number,
  height: number,
  high: boolean,
  signal: AbortSignal,
  profile: 'standard' | 'high' | 'prores-lt' = high ? 'high' : 'standard',
): Promise<HardwareEncodeResult | null> {
  if (profile === 'prores-lt') {
    if (process.platform !== 'darwin' || signal.aborted) return null;
    const outputArgs = ['-c:v', 'prores_videotoolbox', '-profile:v', 'lt', '-pix_fmt', 'yuv422p10le'];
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
          ...outputArgs,
          '-f',
          'null',
          '-',
        ],
        { signal, timeout: 8000, windowsHide: true },
      );
      return {
        codec: 'prores_videotoolbox',
        label: 'ProRes GPU (VideoToolbox)',
        inputArgs: ['-hwaccel', 'videotoolbox'],
        outputArgs,
      };
    } catch {
      return null;
    }
  }

  const candidates =
    process.platform === 'darwin'
      ? [{ codec: 'h264_videotoolbox', label: 'Apple GPU (VideoToolbox)', inputArgs: ['-hwaccel', 'videotoolbox'] }]
      : process.platform === 'win32'
        ? [
            { codec: 'h264_nvenc', label: 'NVIDIA NVENC', inputArgs: [] as string[] },
            { codec: 'h264_qsv', label: 'Intel QSV', inputArgs: [] as string[] },
            { codec: 'h264_amf', label: 'AMD AMF', inputArgs: [] as string[] },
          ]
        : [];

  const bitrate = videoBitrateFor(width, height, high);
  for (const candidate of candidates) {
    if (signal.aborted) break;
    const outputArgs = [
      '-c:v',
      candidate.codec,
      ...(candidate.codec === 'h264_videotoolbox' ? ['-allow_sw', '0', '-realtime', '0'] : []),
      '-b:v',
      bitrate,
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
          ...outputArgs,
          '-f',
          'null',
          '-',
        ],
        { signal, timeout: 8000, windowsHide: true },
      );
      return {
        codec: candidate.codec,
        label: candidate.label,
        inputArgs: candidate.inputArgs,
        outputArgs,
      };
    } catch {
      /* Try the next adapter, then use the existing software path. */
    }
  }
  return null;
}
