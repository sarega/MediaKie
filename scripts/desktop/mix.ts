import { macMonitor, nativeSegments } from '../../src/models/macMonitor';
import { directPlaybackPlan } from '../../src/models/directPlayback';
import { emptyStudio, type ProductionSequence } from '../../src/models/assets';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
function compareGrid(pixels: Uint8ClampedArray | number[], grid?: number[]) {
  if (grid?.length !== 64 * 36 * 3) throw Error('Missing native tile measurements');
  let worstTile: number[] = [];
  let total = 0, peak = 0, outside = 0;
  for (let y = 0; y < 36; y++) for (let x = 0; x < 64; x++) {
    const sums = [0, 0, 0];
    if (Array.isArray(pixels)) {
      for (let c = 0; c < 3; c++) sums[c] = pixels[3 * (64 * y + x) + c] * 400;
    } else for (let j = 0; j < 20; j++) for (let i = 0; i < 20; i++) {
      const offset = 4 * ((20 * y + j) * 1280 + 20 * x + i);
      for (let c = 0; c < 3; c++) sums[c] += pixels[offset + c];
    }
    let worst = 0;
    for (let c = 0; c < 3; c++) {
      const delta = Math.abs(Math.round(sums[c] / 400) - grid[3 * (64 * y + x) + c]);
      total += delta;
      worst = Math.max(worst, delta);
    }
    if (worst > peak) {
      const start = 3 * (64 * y + x);
      worstTile = [x, y, ...sums.map((sum) => Math.round(sum / 400)), ...grid.slice(start, start + 3)];
      peak = worst;
    }
    if (worst > 16) outside++;
  }
  return { mean: +(total / grid.length).toFixed(3), peak, outside, worstTile };
}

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
      ['affine', {...q,clips:[{...a,anchorX:-10,anchorY:7,flipX:true,
        keyframes:[{time:0,scale:.8,x:0,y:0,curves:{scale:'Ease In',x:'Hold'}},{time:1,scale:1.25,x:8,y:-6}],
        visualKeys:{rotation:[{time:0,value:-12,curve:[.2,.65,.55,.9]},{time:1,value:25}],
          cropTop:[{time:0,value:5},{time:1,value:19}],opacity:[{time:0,value:.6,curve:'Ease Out'},{time:1,value:.9}]}
      }]}, [0,7,15,22,29,30,48]],
      ['lower', {...q,clips:[{...a,opacity:.5}],overlays:[{...b,offset:0,track:-1}]}, [0,10,25,31,40,54]],
      ['lowerFade',{...q,clips:[{...a,opacity:.5},{...b,transitionIn:{type:'crossfade',duration:.4}}],
        overlays:[{...b,id:'bed',offset:0,start:6,end:9,track:-1}]}, [0,21,47,48,54,59,63]],
      ['lowerCrop',{...q,clips:[{...a,cropLeft:25,cropTop:25},{...b,transitionIn:{type:'crossfade',duration:.4}}],
        overlays:[{...b,id:'bed',offset:0,start:6,end:9,track:-1}]}, [0,21,47,48,54,59,63]],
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
      ctx.canvas.width = 1280;
      ctx.canvas.height = 720;
      if (v.videoWidth !== 1280 || v.videoHeight !== 720) throw Error('Unexpected export dimensions');
      const { layers } = directPlaybackPlan(sequence, assets);
      const clips = nativeSegments(layers, sequence.fps, sequence.ratio);
      if (!clips) throw Error('No native plan');
      const read = async (frame: number) => {
        await call('seek', { time: frame / 30 });
        let state;
        const t = performance.now();
        do {
          await sleep(6);
          state = await call('status', { fixture: true, grid: true });
          if (performance.now() - t > 5000) throw Error('No output for frame ' + frame);
        } while (state.time < 0 || state.pts < 0);
        if (!state.grid?.length) throw Error('Missing frame grid');
        return state;
      };
      const reference = new Map<number, Awaited<ReturnType<typeof read>>>();
      const rendered = [{ url: job.url, start: 0, duration: Math.round(v.duration * 30) / 30, offset: 0, audible: false }];
      await call('open', { clips: rendered, fixture: true });
      await call('rect', { x: 100, y: 100, w: 640, h: 360, viewport: innerWidth });
      for (const frame of frames) reference.set(frame, await read(frame));
      await call('close');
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
        ctx.drawImage(v, 0, 0);
        const ref = [...ctx.getImageData(640, 360, 1, 1).data].slice(0, 3);
        const state = await read(frame);
        const exported = reference.get(frame)!;
        const nativeTiles = compareGrid(exported.grid!, state.grid);
        const rgb = state.rgb!;
        const tiles = compareGrid(ctx.getImageData(0, 0, 1280, 720).data, state.grid);
        samples.push({ nativeTiles, exportPts: exported.pts, tiles, frame, pts: state.pts, ref, rgb, error: Math.max(...rgb.map((c, i) => Math.abs(c - ref[i]))) });
      }
      m.samples[name] = samples;
      m.summary[name] = {
        n: samples.length,
        maxNativeMean: Math.max(...samples.map((s) => s.nativeTiles.mean)),
        maxNativeOutside: Math.max(...samples.map((s) => s.nativeTiles.outside)),
        maxMean: Math.max(...samples.map((s) => s.tiles.mean)),
        maxTile: Math.max(...samples.map((s) => s.tiles.peak)),
        maxOutside: Math.max(...samples.map((s) => s.tiles.outside)),
        maxChannelError: Math.max(...samples.map((s) => s.error)),
        wrongTime: samples.filter((s) => Math.abs(s.pts * 30 - s.frame) > 0.1 || Math.abs(s.exportPts * 30 - s.frame) > 0.1).length,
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
