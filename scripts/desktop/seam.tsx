import React from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { SequenceEditor } from '../../src/components/SequenceEditor';
import { emptyStudio } from '../../src/models/assets';

const fixture = (window as any).fixture;
const asset = fixture.assets[0];
const root = createRoot(document.getElementById('root')!);
const samples: Array<Record<string, number | boolean | null>> = [];
const metrics = ((window as any).metrics = { step: 'setup', samples, error: '', done: false, summary: {} });
const sleep = (n: number) => new Promise(resolve => setTimeout(resolve, n));
async function until<T>(check: () => T, label: string, timeout = 10000): Promise<T> {
  const end = performance.now() + timeout;
  while (performance.now() < end) {
    const found = check();
    if (found) return found;
    await sleep(5);
  }
  throw Error(`Timeout ${label} monitor=${document.querySelectorAll('[data-testid="direct-monitor"]').length} videos=${document.querySelectorAll('[data-testid="direct-monitor"] video').length} page=${document.body.textContent?.slice(0, 180)}`);
}
type Frame = { time: number; mediaTime: number };
function watch(el: HTMLVideoElement, times: Frame[], alive: { value: boolean }) {
  const frame = (time: number, metadata: VideoFrameCallbackMetadata) => {
    times.push({ time, mediaTime: metadata.mediaTime });
    if (alive.value) el.requestVideoFrameCallback(frame);
  };
  el.requestVideoFrameCallback(frame);
}

async function run() {
  if ((window as any).nativeTest) return runNative();
  for (let trial = 0; trial < 5; trial++) {
    metrics.step = `cut ${trial}`;
    const sequence = {
      ...emptyStudio().sequence,
      fps: 30,
      clips: [
        { id: 'first', assetId: asset.id, start: 0, end: 1.5, volume: 1 },
        { id: 'second', assetId: asset.id, start: 5, end: 6.5, volume: 1 },
      ],
    };
    flushSync(() => root.render(<SequenceEditor key={trial} {...fixture} sequence={sequence} onChange={() => {}} />));
    const toggle = await until(() => document.querySelector<HTMLButtonElement>('[role="switch"][aria-label="Native Mac video monitor"]'), 'native toggle');
    if (toggle.getAttribute('aria-checked') !== 'true') throw Error('Native monitor should default on for adjacent clips');
    toggle.click();
    const videos = await until(() => {
      const list = [...document.querySelectorAll<HTMLVideoElement>('[data-testid="direct-monitor"] video')];
      return list.length === 2 ? list : null;
    }, 'two video slots');
    const [first, second] = videos;
    const alive = { value: true }, firstFrames: Frame[] = [], secondFrames: Frame[] = [];
    watch(first, firstFrames, alive);
    watch(second, secondFrames, alive);
    await until(() => first.readyState >= 2, 'first clip ready');
    const start = performance.now();
    (await until(() => document.querySelector<HTMLButtonElement>('[aria-label="Play timeline"]'), 'Play button')).click();
    let cut = 0, secondReadyAtCut = 0, secondPausedAtCut = false, secondSeekingAtCut = false, secondTimeAtCut = 0;
    await until(() => {
      if (!cut && second.style.visibility === 'visible') {
        cut = performance.now();
        secondReadyAtCut = second.readyState;
        secondPausedAtCut = second.paused;
        secondSeekingAtCut = second.seeking;
        secondTimeAtCut = second.currentTime;
      }
      return secondFrames.some(frame => frame.time >= cut && cut > 0);
    }, 'second clip presented', 6000);
    await sleep(120);
    alive.value = false;
    const oldFrame = firstFrames.filter(frame => frame.time <= cut + 30).at(-1);
    const nextFrame = secondFrames.find(frame => frame.time >= cut);
    if (oldFrame === undefined || nextFrame === undefined) throw Error('Missing seam frame callback');
    samples.push({ gapMs: +(nextFrame.time - oldFrame.time).toFixed(3), cutWallMs: +(cut - start).toFixed(3),
      firstFrameCount: firstFrames.length, secondFrameCount: secondFrames.length,
      lastFirstMediaTime: oldFrame.mediaTime, firstSecondMediaTime: nextFrame.mediaTime,
      secondReadyAtCut, secondPausedAtCut, secondSeekingAtCut, secondTimeAtCut });
  }
  const gaps = samples.map(s => s.gapMs as number).sort((a, b) => a - b);
  metrics.summary = { n: gaps.length, medianGapMs: gaps[2], maxGapMs: gaps.at(-1) };
  metrics.done = true;
}
async function runNative() {
  for (let trial = 0; trial < 5; trial++) {
    metrics.step = `native cut ${trial}`;
    const sequence = {
      ...emptyStudio().sequence,
      fps: 30,
      clips: [
        { id: 'first', assetId: asset.id, start: 0, end: 1.5, volume: 1 },
        { id: 'second', assetId: asset.id, start: 5, end: 6.5, volume: 1 },
      ],
    };
    flushSync(() => root.render(<SequenceEditor key={trial} {...fixture} sequence={sequence} onChange={() => {}} />));
    const toggle = await until(() => document.querySelector<HTMLButtonElement>('[role="switch"][aria-label="Native Mac video monitor"]'), 'native toggle');
    if (toggle.getAttribute('aria-checked') !== 'true') throw Error('Native monitor should default on for adjacent clips');
    const monitor = await until(() => document.querySelector<HTMLElement>('[data-testid="mac-monitor"]'), 'native monitor');
    await until(() => monitor.dataset.pts !== undefined, 'native initial frame');
    (await until(() => document.querySelector<HTMLButtonElement>('[aria-label="Play timeline"]'), 'Play button')).click();
    let before = 0, after = 0, beforePts = -1, afterPts = -1;
    await until(() => {
      const pts = Number(monitor.dataset.pts);
      if (!Number.isFinite(pts)) return false;
      if (pts < 1.5 && pts > 0.1) { before = performance.now(); beforePts = pts; }
      if (pts >= 1.5 && !after) { after = performance.now(); afterPts = pts; }
      return after > 0;
    }, 'native cut PTS', 6000);
    if (!before) throw Error('No pre-cut frame');
    samples.push({ gapMs: +(after - before).toFixed(3), beforePts, afterPts });
  }
  const gaps = samples.map(s => s.gapMs as number).sort((a, b) => a - b);
  metrics.summary = { n: gaps.length, medianGapMs: gaps[2], maxGapMs: gaps.at(-1), sampledBy: 'WebView observing native PTS' };
  metrics.done = true;
}
run().catch(error => { metrics.error = String(error) + ' at ' + metrics.step; });
