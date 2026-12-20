import { useEffect, useMemo, useState } from 'react';
import type { ProductionSequence, SequenceClip } from '../models/assets';
import type { PlaybackLayer } from '../models/directPlayback';

function boundary(c: SequenceClip) {
  return {
    id: c.id,
    assetId: c.assetId,
    start: c.start,
    end: c.end,
    speed: c.speed,
    volume: 1,
    flipX: c.flipX,
    flipY: c.flipY,
  };
}

// The editor can play immediately. Compute the same small end/start comparison as export
// for the current cut and its successor. Keep the result keyed to both recipe and project.
export function useLiveMatches(
  layers: PlaybackLayer[],
  q: ProductionSequence,
  id: string | undefined,
  project: string,
  revision: number,
  active: boolean,
) {
  const main = useMemo(() => layers.filter((l) => l.id.startsWith('V1-')), [layers]);
  const current = Math.max(
    0,
    main.findIndex((l) => l.clip.id === id),
  );
  const [result, setResult] = useState<{ main: PlaybackLayer[]; scales: Record<string, number>; error?: boolean }>({
    main: [],
    scales: {},
  });
  const { ratio, resolution, fps } = q;
  useEffect(() => {
    if (!active || !main.some((l) => l.match)) return;
    const controller = new AbortController();
    const { signal } = controller;
    const task = async () => {
      let values: Record<string, number> = {};
      for (let i = Math.max(1, current - 1); i <= Math.min(main.length - 1, current + 1); i++) {
        const l = main[i];
        if (!l.match) continue;
        const prev = main[i - 1];
        const sequence = { ratio, resolution, fps, clips: [boundary(prev.clip), boundary(l.clip)], audio: [] };
        const response = await fetch('/api/projects/' + encodeURIComponent(project) + '/sequence/live-match', {
          method: 'POST',
          signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sequence, revision, scale: values[prev.id] ?? 1 }),
        });
        if (!response.ok) throw Error('Auto Match unavailable');
        const { scale } = await response.json();
        if (signal.aborted) return;
        values = { ...values, [l.id]: scale };
        setResult((old) => ({ main, scales: { ...(old.main === main ? old.scales : {}), ...values } }));
      }
    };
    const timer = setTimeout(
      () =>
        void task().catch(() => {
          if (!signal.aborted) setResult({ main, scales: {}, error: true });
        }),
      120,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [active, main, project, revision, current, ratio, resolution, fps]);
  return useMemo(() => {
    const changed = main === result.main && Object.values(result.scales).some((n) => n !== 1);
    return {
      layers: changed ? layers.map((l) => ({ ...l, autoScale: result.scales[l.id] })) : layers,
      error: main === result.main && result.error,
    };
  }, [result, main, layers]);
}
