import { macMonitor } from '../../src/models/macMonitor';
type Movie = { name: string; fps: number; times: number[] };
export async function codecs(api: string, revision: number) {
  const m = ((window as any).metrics = { step: 'codecs', samples: {}, summary: {}, done: false, error: '' });
  const call = macMonitor();
  try {
    for (const { name, fps, times } of (window as any).movies as Movie[]) {
      m.step = name;
      const uploaded = await fetch(api + '/assets/import', {
        method: 'POST',
        headers: { 'Content-Type': 'video/mp4', 'X-File-Name': name + '.mp4', 'X-Library-Revision': String(revision) },
        body: await (await fetch('/' + name + '.mp4')).blob(),
      });
      if (!uploaded.ok) throw Error('Media import failed');
      const data = await uploaded.json();
      revision = data.revision;
      const { url } = data.assets.find((a) => a.name === name + '.mp4');
      const edit = times.findIndex((t) => t >= 1.4);
      const head = times.findIndex((t) => t >= 0.25);
      const boundary = times[edit] - times[head];
      const expected = [
        ...times.slice(head, edit).map((t) => t - times[head]),
        ...times.slice(0, edit).map((t) => t + boundary),
      ];
      const clips = [
        { url, start: times[head], duration: boundary, offset: 0, audible: true },
        { url, start: 0, duration: times[edit], offset: boundary, audible: true },
      ];
      for (const mode of (window as any).profileTest ? ['default', 'nv12', 'bgra'] : ['bgra']) {
        const key = (window as any).profileTest ? mode : name;
        m.step = key;
        const fixture = mode !== 'default';
        await call('open', { clips, fixture, lumaProbe: mode === 'nv12' });
        await call('rect', { x: 100, y: 100, w: 640, h: 360, viewport: innerWidth });
        const results = [];
        const previous = edit - head;
        for (const index of [
          previous - 1,
          previous,
          previous + 1,
          ...Array.from({ length: 37 }, (_, i) => (i * 43 + 7) % expected.length),
        ]) {
          const time = expected[index];
          const start = performance.now();
          await call('seek', { time });
          let state;
          do {
            await new Promise((resolve) => setTimeout(resolve, 6));
            state = await call('status', { fixture });
            if (performance.now() - start > 4000) throw Error('No frame at ' + time);
          } while (state.time < 0 || state.pts < -0.0001);
          const sourceTime = times[index < previous ? head + index : index - previous];
          results.push({
            expectedLabel: Math.round(sourceTime * fps),
            label: state.label,
            profile: (window as any).profileTest ? state.profile : undefined,
            ms: Math.round(performance.now() - start),
            target: time,
            pts: state.pts,
          });
        }
        await call('close');
        m.samples[key] = results;
        m.summary[key] = {
          n: results.length,
          p95: results.map((x) => x.ms).sort((a, b) => a - b)[37],
          incorrectPixels: fixture ? results.filter((x) => x.label !== x.expectedLabel).length : null,
          misses: results.filter((x) => Math.abs(x.pts - x.target) > 0.002).length,
        };
      }
    }
    m.done = true;
  } catch (e) {
    m.error = m.step + ' ' + e;
  }
}
