import { macMonitor, nativeSegments } from '../../src/models/macMonitor';
import { directPlaybackPlan } from '../../src/models/directPlayback';
import { emptyStudio, type ProductionSequence } from '../../src/models/assets';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
export async function mixTest() {
  const m = ((window as any).metrics = { step: 'mix', samples: {}, summary: {}, done: false, error: '' });
  const { projectId, assets } = (window as any).fixture;
  const api = '/api/projects/' + projectId;
  const call = macMonitor();
  const json = async (route: string, data?: unknown, method = data ? 'POST' : 'GET') => {
    const r = await fetch(api + route, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    const body = await r.json();
    if (!r.ok) throw Error(body.error || r.status);
    return body;
  };
  try {
    const a = { id: 'a', assetId: assets[0].id, start: 0, end: 2, volume: 0.5 };
    const b = { ...a, id: 'b', start: 5, end: 6 };
    const q: ProductionSequence = { ...emptyStudio().sequence, fps: 30, clips: [a] };
    const cases: [string, ProductionSequence, number[]][] = [
      ['opacity', { ...q, overlays: [{ ...b, offset: 0.5, opacity: 0.5, muted: true }] }, [0, 14, 15, 30, 44, 45, 59]],
      ['transform', { ...q, clips: [{ ...a, scale: 0.5, x: 40, flipX: true }] }, [0, 15, 50]],
      [
        'speed-gap',
        {
          ...q,
          clips: [
            { ...a, speed: 2 },
            { ...b, offset: 1.5 },
          ],
        },
        [0, 29, 30, 38, 44, 45, 46, 70],
      ],
      [
        'crossfade',
        { ...q, clips: [a, { ...b, transitionIn: { type: 'crossfade', duration: 0.4 } }] },
        [45, 48, 54, 59, 60, 69],
      ],
      [
        'wipe',
        { ...q, clips: [a, { ...b, transitionIn: { type: 'wipeleft', duration: 0.4 } }] },
        [48, 50, 53, 55, 58, 60],
      ],
      [
        'fadeblack',
        { ...q, clips: [a, { ...b, transitionIn: { type: 'fadeblack', duration: 0.4 } }] },
        [48, 50, 52, 54, 56, 58, 60],
      ],
      ['color', { ...q, clips: [{ ...a, color: { saturation: -100 } }] }, [1, 5, 55]],
    ];
    for (const [name, sequence, frames] of cases) {
      m.step = name;
      const { revision } = await json('/production');
      const saved = await json('/studio', { revision, studio: { ...emptyStudio(), sequence } }, 'PUT');
      let job = await json('/sequence/export', { revision: saved.revision });
      for (let i = 0; i < 500 && job.status === 'rendering'; i++) {
        await sleep(100);
        job = await json('/sequence/export/' + job.id);
      }
      if (job.status !== 'completed') throw Error(job.error || 'Export timed out');
      const v = document.createElement('video');
      v.preload = 'auto';
      v.muted = true;
      v.playsInline = true;
      const ready = new Promise<void>((ok, bad) => {
        v.onloadeddata = () => ok();
        v.onerror = () => bad(Error('Reference decode'));
      });
      v.src = job.url;
      await ready;
      const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
      const { layers } = directPlaybackPlan(sequence, assets);
      const clips = nativeSegments(layers, sequence.fps, sequence.ratio);
      if (!clips) throw Error('No native plan');
      await call('open', { clips, fixture: true });
      await call('rect', { x: 100, y: 100, w: 640, h: 360, viewport: innerWidth });
      const samples = [];
      for (const frame of frames) {
        const time = frame / 30;
        await new Promise<void>((ok, bad) => {
          v.onseeked = () => ok();
          v.onerror = () => bad(Error('Reference seek'));
          v.currentTime = time + 0.005;
        });
        ctx.drawImage(v, v.videoWidth / 2, v.videoHeight / 2, 1, 1, 0, 0, 1, 1);
        const ref = [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
        await call('seek', { time });
        let state;
        const t = performance.now();
        do {
          await sleep(6);
          state = await call('status', { fixture: true });
          if (performance.now() - t > 5000) throw Error('No output for frame ' + frame);
        } while (state.time < 0 || state.pts < 0);
        const rgb = state.rgb!;
        samples.push({ frame, pts: state.pts, ref, rgb, error: Math.max(...rgb.map((c, i) => Math.abs(c - ref[i]))) });
      }
      m.samples[name] = samples;
      m.summary[name] = {
        n: samples.length,
        maxChannelError: Math.max(...samples.map((s) => s.error)),
        wrongTime: samples.filter((s) => Math.abs(s.pts * 30 - s.frame) > 0.1).length,
      };
      v.removeAttribute('src');
      v.load();
      await call('close');
    }
    m.done = true;
  } catch (error) {
    m.error = m.step + ' ' + error;
  }
}
