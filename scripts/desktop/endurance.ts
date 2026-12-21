import { emptyStudio, type ProductionSequence, type ProductionAsset } from '../../src/models/assets';
import { directPlaybackPlan } from '../../src/models/directPlayback';
import { macMonitor, nativeSegments } from '../../src/models/macMonitor';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const p95 = (items: number[]) =>
  items.length ? [...items].sort((a, b) => a - b)[Math.ceil(items.length * 0.95) - 1] : null;

export async function motionAssets(api: string, revision: number, audio: boolean) {
  const assets: ProductionAsset[] = [];
  for (const name of ['motion0.mp4', 'motion1.mp4', 'motion2.mp4', 'motion3.mp4', ...(audio ? ['bed.m4a'] : [])]) {
    const response = await fetch(api + '/assets/import', {
      method: 'POST',
      headers: {
        'Content-Type': name.endsWith('.mp4') ? 'video/mp4' : 'audio/mp4',
        'X-File-Name': name,
        'X-Library-Revision': String(revision),
      },
      body: await (await fetch('/' + name)).blob(),
    });
    if (!response.ok) throw Error('Import ' + name + ' ' + response.status);
    const data = await response.json();
    revision = data.revision;
    assets.push(data.assets.find((a: ProductionAsset) => a.name === name));
  }
  return { assets, revision };
}

export async function endurance(api: string, revision: number) {
  const seeks: number[][] = [];
  const playback: Record<string, number | null>[] = [];
  const m = ((window as any).metrics = {
    step: 'motion import',
    samples: { seeks, playback },
    summary: {},
    done: false,
    error: '',
  });
  const call = macMonitor();
  try {
    const { assets } = await motionAssets(api, revision, true);
    const long = !!(window as any).longEndurance;
    const playDuration = long ? 1800 : 300;
    const cutCount = playDuration / 15;
    async function open(mixed: boolean) {
      const q: ProductionSequence = {
        ...emptyStudio().sequence,
        fps: 30,
        clips: Array.from({ length: mixed ? cutCount : 120 }, (_, i) => ({
          id: 'v' + i,
          assetId: assets[i % 4].id,
          start: mixed ? 0 : i % 2,
          end: 15 + (mixed ? 0 : i % 2),
          volume: mixed ? 0.01 : 1,
          matchPrevious: false,
        })),
        audio: mixed
          ? [{ id: 'guide', assetId: assets[4].id, start: 0, end: playDuration, offset: 0, volume: 0.002, muted: false }]
          : [],
      };
      const { layers, fallback } = directPlaybackPlan(q, assets);
      const clips = nativeSegments(layers, q.fps, q.ratio);
      if (!clips || fallback || clips.length !== (mixed ? cutCount+1 : 120))
        throw Error('Unexpected playback plan ' + fallback);
      await call('open', { clips, fixture: !mixed });
      await call('rect', { x: 100, y: 100, w: 640, h: 360, viewport: innerWidth });
    }
    m.step = '30 minute seeks';
    await open(false);
    // Alternate directions including both sides of the first and last cut.
    for (let i = 0; i < 200; i++) {
      const f = [0, 53999, 449, 450, 451, 53549, 53550, 53551][i] ?? (i * 17497 + 341) % 54000;
      const expected = (f % 450) + 30 * (Math.floor(f / 450) % 2);
      const start = performance.now();
      await call('seek', { time: f / 30 });
      let state;
      do {
        await wait(5);
        state = await call('status', { fixture: true });
        if (performance.now() - start > 8000) throw Error('Timeout at frame ' + f);
      } while (state.time < 0 || state.pts < 0);
      seeks.push([f, Math.round(state.pts * 30), expected, state.label, Math.round(performance.now() - start)]);
      if (i % 20 === 0) m.step = 'seek ' + i;
    }
    await call('close');
    m.step = playDuration/60+' minute playback';
    await open(true);
    await call('seek', { time: 0 });
    const start = performance.now();
    await call('play');
    let prev = -1,
      last = start,
      endTime = 0,
      largestInterval = 0,
      reversals = 0,
      observedFrames = 0;
    let lags: number[] = [],
      polls = 0;
    const allLags: number[] = [];
    while (endTime < playDuration-.01) {
      await wait(8);
      const state = await call('status');
      const now = performance.now();
      if (now - start > (playDuration+50)*1000 || now - last > 8000) throw Error('Playback stalled at ' + endTime);
      polls++;
      if (state.time < 0) continue;
      endTime = state.time;
      if (state.pts >= 0) {
        const f = Math.round(state.pts * 30);
        if (f !== prev) {
          if (prev >= 0 && f < prev) reversals++;
          largestInterval = Math.max(largestInterval, now - last);
          last = now;
          observedFrames++;
          prev = f;
        }
        const lag = Math.round(1000 * (state.time - state.pts));
        lags.push(lag);
        allLags.push(lag);
      }
      if (endTime >= Math.min(playDuration-.01, 15 * (playback.length + 1))) {
        const diag = await call('status', { diagnostics: true });
        playback.push({
          timeMs: Math.round(endTime * 1000),
          elapsedMs: Math.round(now - start),
          polls,
          observedFrames,
          p95LagMs: p95(lags),
          maxLagMs: lags.length ? Math.max(...lags) : null,
          drops: diag.droppedFrames ?? null,
        });
        m.step = 'playing ' + Math.round(endTime) + 's';
        lags = [];
        polls = 0;
      }
    }
    await call('pause');
    await call('close');
    m.summary = {
      seeks: seeks.length,
      wrongFrame: seeks.filter(([f, p, e, l]) => f !== p || e !== l).length,
      p95SeekMs: p95(seeks.map((row) => row[4])),
      endTime,
      observedFrames,
      reversals,
      largestInterval,
      playerReportedDrops: playback.at(-1)?.drops ?? null,
      p95ClockMinusPtsMs: p95(allLags),
      overOneFrame: allLags.filter((l) => Math.abs(l) > 1000 / 30).length,
      ptsSamples: allLags.length,
    };
    m.done = true;
  } catch (error) {
    m.error = m.step + ' ' + error;
  }
}
