// P6: Pro Rational FPS, Integer Frame/Sample Ticks, and SMPTE Drop-Frame / Non-Drop-Frame Timecode.

export const SUPPORTED_FPS = [23.976, 24, 25, 29.97, 30, 50, 59.94, 60] as const;
export type SequenceFps = (typeof SUPPORTED_FPS)[number];

export interface RationalFps {
  num: number;
  den: number;
  nominal: number;
  dropFrameCapable: boolean;
  label: string;
}

const RATIONAL_TABLE: Record<SequenceFps, RationalFps> = {
  23.976: { num: 24000, den: 1001, nominal: 24, dropFrameCapable: false, label: '23.976' },
  24: { num: 24, den: 1, nominal: 24, dropFrameCapable: false, label: '24' },
  25: { num: 25, den: 1, nominal: 25, dropFrameCapable: false, label: '25' },
  29.97: { num: 30000, den: 1001, nominal: 30, dropFrameCapable: true, label: '29.97' },
  30: { num: 30, den: 1, nominal: 30, dropFrameCapable: false, label: '30' },
  50: { num: 50, den: 1, nominal: 50, dropFrameCapable: false, label: '50' },
  59.94: { num: 60000, den: 1001, nominal: 60, dropFrameCapable: true, label: '59.94' },
  60: { num: 60, den: 1, nominal: 60, dropFrameCapable: false, label: '60' },
};

export function migrateSequenceFps(raw: unknown): SequenceFps {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return 24;
  if (Math.abs(n - 23.976) < 0.02) return 23.976;
  if (Math.abs(n - 29.97) < 0.02) return 29.97;
  if (Math.abs(n - 59.94) < 0.03) return 59.94;
  let best: SequenceFps = 24;
  let bestDiff = Infinity;
  for (const rate of SUPPORTED_FPS) {
    const diff = Math.abs(n - rate);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = rate;
    }
  }
  return bestDiff < 0.5 ? best : 24;
}

export function fpsRational(fps: number): RationalFps {
  return RATIONAL_TABLE[migrateSequenceFps(fps)];
}

export function fpsExact(fps: number): number {
  const r = fpsRational(fps);
  return r.num / r.den;
}

export function fpsFfmpegString(fps: number): string {
  const r = fpsRational(fps);
  return r.den === 1 ? String(r.num) : `${r.num}/${r.den}`;
}

export function supportsDropFrame(fps: number): boolean {
  return fpsRational(fps).dropFrameCapable;
}

export function frameToSeconds(frame: number, fps: number): number {
  const r = fpsRational(fps);
  return (frame * r.den) / r.num;
}

export function secondsToFrame(seconds: number, fps: number): number {
  const r = fpsRational(fps);
  return Math.max(0, Math.round((Math.max(0, seconds) * r.num) / r.den));
}

export function frameToAudioSample(frame: number, fps: number, sampleRate: 44100 | 48000 = 48000): number {
  const r = fpsRational(fps);
  return Math.round((frame * r.den * sampleRate) / r.num);
}

export function audioSampleToFrame(sample: number, fps: number, sampleRate: 44100 | 48000 = 48000): number {
  const r = fpsRational(fps);
  return Math.round((sample * r.num) / (r.den * sampleRate));
}

export function frameToTimecode(frame: number, fps: number, dropFrame = false): string {
  const f = Math.max(0, Math.floor(frame));
  const r = fpsRational(fps);
  const nominal = r.nominal;
  const useDf = Boolean(dropFrame && r.dropFrameCapable);
  let display = f;
  if (useDf) {
    const drop = nominal === 60 ? 4 : 2;
    const framesPer10Min = nominal * 600 - drop * 9;
    const framesPerMin = nominal * 60 - drop;
    const d = Math.floor(f / framesPer10Min);
    const m = f % framesPer10Min;
    display = f + drop * 9 * d + (m >= drop ? drop * Math.floor((m - drop) / framesPerMin) : 0);
  }
  const ff = display % nominal;
  const totalSec = Math.floor(display / nominal);
  const ss = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const mm = totalMin % 60;
  const hh = Math.floor(totalMin / 60);
  const p = (n: number) => String(n).padStart(2, '0');
  const sep = useDf ? ';' : ':';
  return `${p(hh)}:${p(mm)}:${p(ss)}${sep}${p(ff)}`;
}

export function timecodeToFrame(tc: string, fps: number): number {
  const match = tc.trim().match(/^(\d{2,}):(\d{2}):(\d{2})([:;])(\d{2})$/);
  if (!match) throw new Error(`Invalid timecode: ${tc}`);
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  const ss = Number(match[3]);
  const sep = match[4];
  const ff = Number(match[5]);
  const r = fpsRational(fps);
  const nominal = r.nominal;
  const useDf = sep === ';' && r.dropFrameCapable;
  const base = (hh * 3600 + mm * 60 + ss) * nominal + ff;
  if (!useDf) return base;
  const drop = nominal === 60 ? 4 : 2;
  const totalMin = hh * 60 + mm;
  const dropped = drop * (totalMin - Math.floor(totalMin / 10));
  return Math.max(0, base - dropped);
}
