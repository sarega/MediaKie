import { macMonitor } from '../../src/models/macMonitor';
export async function nativeTest(url: string) {
  const samples: Record<string, number[]> = {};
  const m = ((window as any).metrics = { samples, step: 'AVFoundation', error: '', done: false, summary: {} });
  try {
    const call = macMonitor();
    const wait = async (min: number) => {
      const start = performance.now();
      while (performance.now() - start < 5000) {
        const state = await call('status');
        if (state.pts >= min && state.time >= 0) return state;
        await new Promise((r) => setTimeout(r, 5));
      }
      throw Error('AVFoundation frame timeout');
    };
    const record = (key: string, n: number) => {
      (samples[key] ??= []).push(n);
    };
    for (let i = -1; i < 20; i++) {
      m.step = 'AVFoundation trim ' + i;
      const first = (12 + Math.max(0, i)) / 30;
      const start = performance.now();
      await call('open', {
        clips: [
          { url, start: first, duration: 15 - first, offset: 0, audible: true },
          { url, start: 0, duration: 15, offset: 15 - first, audible: true },
        ],
      });
      await call('rect', { x: 120, y: 120, w: 640, h: 360, viewport: innerWidth });
      await call('seek', { time: 0 });
      const play = performance.now();
      await call('play');
      const firstFrame = await wait(0.02);
      const end = performance.now();
      if (i >= 0) {
        record('openToFrame', end - start);
        record('playToFrame', end - play);
        record('firstVideoPTS', firstFrame.pts);
      }
      const paused = await call('pause');
      const resume = performance.now();
      await call('play');
      await wait(paused.time + 0.02);
      if (i >= 0) record('resumeToFrame', performance.now() - resume);
      await call('pause');
    }
    for (let i = 0; i < 200; i++) {
      const frame = (i * 137 + 11) % 860;
      const now = performance.now();
      await call('seek', { time: frame / 30 });
      const result = await wait(0);
      record('seek', performance.now() - now);
      record('deltaFrames', Math.round(result.pts * 30) - frame);
    }
    await call('close');
    m.summary = Object.fromEntries(
      Object.entries(samples).map(([name, values]) => {
        const a = [...values].sort((a, b) => a - b);
        return [name, { n: a.length, median: a[Math.floor(a.length / 2)], p95: a[Math.ceil(a.length * 0.95) - 1] }];
      }),
    );
    m.done = true;
  } catch (err) {
    m.error = String(err);
  }
}
