export const tempo = (speed: number) => {
  const rate = speed;
  const factors: number[] = [];
  while (speed > 2) {
    factors.push(2);
    speed /= 2;
  }
  while (speed < 0.5) {
    factors.push(0.5);
    speed /= 0.5;
  }
  if (Math.abs(speed - 1) > 1e-6) factors.push(speed);
  const chain = factors.map((f) => `atempo=${+f.toFixed(6)},`).join('');
  // Limit time-stretch analysis windows at slow rates and when fast rates
  // require multiple stages. Restore the original sample clock before mixing.
  if (rate >= 0.8 && rate <= 2) return chain;
  const clock = rate < 0.5 ? 12000 : 24000;
  return (
    `aresample=48000,asetrate=${clock},${chain}asetrate=48000,asetpts=N/SR/TB,` +
    (rate < 0.5 ? 'adelay=512S:all=1,' : '')
  );
};

/**
 * Pure FFmpeg audio speed + independent pitch shift (in semitones, -12..+12).
 * Uses sample-rate clock scaling (`asetrate` + `aresample`) followed by `atempo`
 * compensation so pitch changes cleanly without altering final clip duration.
 */
export const tempoAndPitch = (speed: number, pitchSemitones = 0) => {
  const safeSpeed = Math.max(0.1, Math.min(8, Number.isFinite(speed) ? speed : 1));
  const safePitch = Math.max(-12, Math.min(12, Number.isFinite(pitchSemitones) ? pitchSemitones : 0));
  if (Math.abs(safePitch) < 1e-4) {
    return Math.abs(safeSpeed - 1) < 1e-6 ? '' : tempo(safeSpeed);
  }
  const pitchFactor = Math.pow(2, safePitch / 12);
  const pitchedRate = Math.max(8000, Math.round(48000 * pitchFactor));
  const compensatedTempo = safeSpeed / pitchFactor;
  return `aresample=48000,asetrate=${pitchedRate},aresample=48000,${tempo(compensatedTempo)}asetpts=N/SR/TB,`;
};
