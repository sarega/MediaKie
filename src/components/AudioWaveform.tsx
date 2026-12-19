import React, { useEffect, useRef, useState } from 'react';

type PeakData = { peaks: Float32Array; duration: number };

const peakCache = new Map<string, PeakData>();
const inflight = new Map<string, Promise<PeakData | null>>();

async function extractPeaks(url: string): Promise<PeakData | null> {
  const cached = peakCache.get(url);
  if (cached) return cached;
  const existing = inflight.get(url);
  if (existing) return existing;

  const task = (async () => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      const response = await fetch(url);
      if (!response.ok) return null;
      const buffer = await response.arrayBuffer();
      const ctx = new AudioCtx();
      try {
        const decoded = await ctx.decodeAudioData(buffer);
        const channel = decoded.getChannelData(0);
        const buckets = 600;
        const peaks = new Float32Array(buckets);
        const step = Math.max(1, Math.floor(channel.length / buckets));
        let maxPeak = 0.001;
        for (let i = 0; i < buckets; i++) {
          const from = i * step;
          const to = Math.min(channel.length, from + step);
          let peak = 0;
          for (let j = from; j < to; j++) {
            const abs = Math.abs(channel[j]);
            if (abs > peak) peak = abs;
          }
          peaks[i] = peak;
          if (peak > maxPeak) maxPeak = peak;
        }
        for (let i = 0; i < buckets; i++) peaks[i] /= maxPeak;
        const data: PeakData = { peaks, duration: decoded.duration || 1 };
        peakCache.set(url, data);
        return data;
      } finally {
        void ctx.close().catch(() => {});
      }
    } catch {
      return null;
    } finally {
      inflight.delete(url);
    }
  })();

  inflight.set(url, task);
  return task;
}

export function AudioWaveform({
  url,
  start,
  end,
  sourceDuration,
  muted = false,
}: {
  url: string;
  start: number;
  end: number;
  sourceDuration?: number;
  muted?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [data, setData] = useState<PeakData | null>(() => peakCache.get(url) ?? null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    let active = true;
    const cached = peakCache.get(url);
    if (cached) {
      setData(cached);
      return;
    }
    void extractPeaks(url).then((result) => {
      if (active && result) setData(result);
    });
    return () => {
      active = false;
    };
  }, [url]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const measure = () => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (w > 0 && h > 0) setSize((old) => (old.width === w && old.height === h ? old : { width: w, height: h }));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(canvas);
    measure();
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !data || size.width <= 0 || size.height <= 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(size.width * dpr);
    canvas.height = Math.round(size.height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, size.width, size.height);

    const total = Math.max(0.01, sourceDuration || data.duration || end);
    const fromFrac = Math.max(0, Math.min(1, start / total));
    const toFrac = Math.max(fromFrac, Math.min(1, end / total));
    const barStep = 3;
    const barWidth = 2;
    const count = Math.max(1, Math.floor(size.width / barStep));
    const midY = size.height / 2;
    ctx.fillStyle = muted ? 'rgba(148, 163, 184, 0.35)' : 'rgba(147, 197, 253, 0.72)';

    for (let i = 0; i < count; i++) {
      const frac = fromFrac + ((i + 0.5) / count) * (toFrac - fromFrac);
      const bucket = Math.min(data.peaks.length - 1, Math.max(0, Math.floor(frac * data.peaks.length)));
      const amp = Math.max(0.08, data.peaks[bucket]);
      const h = Math.max(2, amp * (size.height - 8));
      ctx.fillRect(i * barStep, midY - h / 2, barWidth, h);
    }
  }, [data, size.width, size.height, start, end, sourceDuration, muted]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  );
}
