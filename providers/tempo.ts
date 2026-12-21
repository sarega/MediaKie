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
  if (speed !== 1) factors.push(speed);
  const chain = factors.map((f) => `atempo=${f},`).join('');
  // Limit time-stretch analysis windows at slow rates and when fast rates
  // require multiple stages. Restore the original sample clock before mixing.
  if (rate >= 0.8 && rate <= 2) return chain;
  const clock = rate < 0.5 ? 12000 : 24000;
  return (
    `aresample=48000,asetrate=${clock},${chain}asetrate=48000,asetpts=N/SR/TB,` +
    (rate < 0.5 ? 'adelay=512S:all=1,' : '')
  );
};
