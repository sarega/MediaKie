import React from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { SequenceEditor } from '../../src/components/SequenceEditor';
import {editAudioEdge,crossfade} from '../../src/models/audioEdit';
import { placeCompound } from '../../src/models/storyHierarchy';
import { emptyStudio, type ProductionSequence } from '../../src/models/assets';
const fixture = (window as any).fixture;
if (fixture.direct && !(window as any).__MEDIAKIE_DESKTOP__) (window as any).__MEDIAKIE_DESKTOP__ = true;
const samples: Record<string, number[]> = {};
const metrics = ((window as any).metrics = {
  step: 'setup',
  samples,
  ua: navigator.userAgent,
  error: '',
  done: false,
  summary: {},
});
const now = () => performance.now();
const sleep = (n: number) => new Promise((r) => setTimeout(r, n));
// Route checks only need a React commit. An occluded WKWebView can suspend
// requestAnimationFrame indefinitely. Keep real frame probes on display cadence.
const paint = () => (window as any).testAudioFallback || (window as any).audioEditTest ? sleep(50) : new Promise((r) => requestAnimationFrame(r));
const record = (key: string, ms: number) => {
  (samples[key] ??= []).push(+ms.toFixed(3));
};
const query = (selector: string) => document.querySelector(selector);
async function until(test: () => unknown, what: string, limit = 30000) {
  const at = now();
  while (!test()) {
    if (now() - at > limit)
      throw Error('Timeout ' + what + ' ' + metrics.step + ' ' + query('[role="alert"]')?.textContent);
    await sleep(5);
  }
}
let blockMix=false,blockedMixes=0;
const fetchReal = window.fetch;
let started = 0,
  jobCount = 0;
window.fetch = async (input, opts) => {
  const url = String(input);
  if (url.endsWith('/sequence/preview')) {
    started = now();
    jobCount++;
  }
  if(blockMix&&url.endsWith('/desktop/retime')&&JSON.parse(String(opts?.body)).mixer){
    blockedMixes++;
    return new Response(null,{status:413});
  }
  const response = await fetchReal(input, opts);
  if(url.endsWith('/desktop/retime')&&!response.ok)metrics.error='PCM status '+response.status;
  if (started && (url.includes('/sequence/export/') || url.endsWith('/sequence/preview'))) {
    const job = await response.clone().json();
    if(job.status==='failed'||!response.ok)metrics.error=String(job.error);
    if (job.status === 'completed') {
      record('backendReady', now() - started);
      started = 0;
      record('clipHits', job.proxyHits ?? 0);
      record('clipMisses', job.proxyMisses ?? 0);
    }
  }
  return response;
};
const root = createRoot(document.getElementById('root')!);
const asset = fixture.assets[0];
function sequence(n: number): ProductionSequence {
  return {
    ...emptyStudio().sequence,
    fps: 30,
    clips: Array.from({ length: n }, (_, i) => ({ id: 'c' + i, assetId: asset.id, start: 0, end: 15, volume: 1 })),
  };
}
function show(q: ProductionSequence, onChange: (next: ProductionSequence) => void = () => {}) {
  flushSync(() =>
    root.render(<SequenceEditor key={String(q.clips.length)} {...fixture} sequence={q} onChange={onChange} />),
  );
}
function input(name: string, value: number) {
  const el = query('input[aria-label="' + name + '"]')!;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, String(value));
  el.dispatchEvent(new Event('input', { bubbles: true }));
}
const player = () =>
  query(
    fixture.direct
      ? 'video[data-testid="direct-player"][style*="visibility: visible"]'
      : '[data-testid="sequence-player"]',
  ) as HTMLVideoElement | null;
async function play(key: string) {
  await until(() => query('[aria-label="Play timeline"]'), 'play enabled');
  const t = now();
  (query('[aria-label="Play timeline"]') as HTMLElement).click();
  await until(() => player() && !player()!.paused, 'preview playing');
  const v = player()!;
  let shown = false;
  v.requestVideoFrameCallback(() => {
    shown = true;
  });
  await until(() => shown, 'first advancing frame', 5000);
  record(key, now() - t);
  const pause = now();
  if (fixture.direct) (query('[aria-label="Pause timeline"]') as HTMLElement).click();
  else v.pause();
  await paint();
  record('pauseToPaint', now() - pause);
  await sleep(40);
}
// Synthetic events have no system pointer, so emulate capture on the same
// ruler/handle while retaining the editor's real layout and media elements.
function playheadPointer(part: string) {
  const range = query('[aria-label="Timeline playhead"]') as HTMLInputElement;
  const canvas = query('[data-testid="timeline-canvas"]')!;
  const zoom = parseFloat(range.style.width) / Number(range.max);
  const handle = query('[data-testid="timeline-' + part + '"]') as HTMLElement;
  let captured = false;
  handle.setPointerCapture = () => { captured = true; };
  handle.hasPointerCapture = () => captured;
  handle.releasePointerCapture = () => { captured = false; };
  const pointer = (type: string, time: number) =>
    handle.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, button: 0,
      clientX: canvas.getBoundingClientRect().left + zoom * time }));
  return { pointer, range, captured: () => captured };
}

async function scrubTest() {
  let changes = 0;
  show(sequence(2), () => { changes++; });
  const native = () => query('[data-testid="mac-monitor"]') as HTMLElement | null;
  const pts = () => Number(native()?.dataset.pts);
  await until(() => pts() === 0, 'initial native frame', 8000);
  // AVPlayer can already be ready while the WKWebView is still occluded.
  // Wait for a real paint before timing the first pointer movement.
  await paint();
  const monitor = native()!;
  const runs = [];
  const snapToggle = query('[data-testid="snap-toggle"]') as HTMLButtonElement;
  for (const [part, start, end, finish, snap] of [
    ['ruler', 5, 11, 'pointerup', true],
    ['playhead-handle', 11, 5, 'pointerup', true],
    ['playhead-line', 18, 12, 'pointercancel', true],
    ['playhead-line', 18, 12, 'pointerup', false],
    ['playhead-handle', 12, 6, 'lostpointercapture', true],
  ] as const) {
    metrics.step = 'scrub ' + part + ' ' + finish;
    if (snapToggle.getAttribute('aria-pressed') !== String(snap)) snapToggle.click();
    await until(() => snapToggle.getAttribute('aria-pressed') === String(snap), 'snap mode');
    const { pointer, range, captured } = playheadPointer(part);
    pointer('pointerdown', start);
    await until(() => Math.abs(pts() - start) < 0.035, 'scrub start', 3500);
    let previous = pts(), last = now(), gap = 0, observed = 0, gapAt = 0;
    let moves = 0, uiGap = 0, lastMove = now(), lastX = Number(range.value), heldAtCut = 0;
    const observe = new MutationObserver(() => {
      const frame = pts();
      if (!Number.isFinite(frame) || frame === previous) return;
      observed++;
      previous = frame;
      if (now() - last > gap) gapAt = frame;
      gap = Math.max(gap, now() - last);
      last = now();
    });
    observe.observe(monitor, { attributes: true, attributeFilter: ['data-pts'] });
    for (let k = 1; k <= 120; k++) {
      pointer('pointermove', start + (end - start) * k / 120);
      await sleep(16);
      if (Number(range.value) === 15 && query('[data-testid="timeline-snap-guide"]')) heldAtCut++;
      if (Number(range.value) !== lastX) {
        uiGap = Math.max(uiGap, now() - lastMove);
        lastMove = now();
        lastX = Number(range.value);
        moves++;
      }
    }
    observe.disconnect();
    const release = now();
    gap = Math.max(gap, release - last);
    pointer(finish, finish === 'pointerup' ? end : 0);
    await until(() => Number(native()?.dataset.observedAt) > release &&
      Math.abs(Number(range.value) - end) < 0.035 && Math.abs(pts() - Number(range.value)) < 0.001, 'final frame', 4000);
    const settle = now() - release;
    await sleep(180);
    if (captured() || native() !== monitor || Math.abs(pts() - end) > 0.035 || changes || jobCount)
      throw Error('Scrub moved after release, lost the monitor or changed the edit');
    // data-pts is sampled asynchronously. The native probe checks cadence
    // and pixel identity without losing frames between JS status polls.
    if (moves < 30 || uiGap > 1000) throw Error('Playhead input stalled on ' + part + ' for ' + Math.round(uiGap) + ' ms');
    if (end < start && observed < 10) throw Error('Drag did not deliver reverse previews');
    if (start > 15 && (heldAtCut > 0) !== snap) throw Error('Unexpected snap across cut');
    runs.push({ part, start, end, finish, snap, heldAtCut, moves, maxInputGapMs: Math.round(uiGap),
      statusSamples: observed, maxStatusGapMs: Math.round(gap), gapAt, releaseMs: Math.round(settle) });
  }
  (query('[aria-label="Play timeline"]') as HTMLElement).click();
  await until(() => pts() > 6.04 && pts() < 6.8, 'play after scrub', 4000);
  (query('[aria-label="Pause timeline"]') as HTMLElement).click();
  await until(() => query('[aria-label="Play timeline"]'), 'pause after scrub', 4000);
  metrics.summary = { runs, changes, previewJobs: jobCount, resumed: true };
  metrics.done = true;
}

async function transportTest() {
  const q=sequence(2);
  const native=()=>query('[data-testid="mac-monitor"]') as HTMLElement | null;
  const pts=()=>Number(native()?.dataset.pts);
  const clock=()=>Number(native()?.dataset.clock);
  const observation=()=>Number(native()?.dataset.observedAt);
  const click=(name:string)=>(query('[aria-label="'+name+'"]') as HTMLElement).click();
  async function play(label:string,from:number) {
    const began=now();
    click('Play timeline');
    await until(()=>pts()>from+0.001 && observation()>=began,'advancing native PTS',5000);
    record(label,now()-began);
    await sleep(150);
  }
  async function pause(label:string) {
    const began=now();
    click('Pause timeline');
    await until(()=>query('[aria-label="Play timeline"]') && Number.isFinite(pts()) && observation()>=began,
      'paused native sample',5000);
    const first=pts(), stoppedClock=clock();
    record(label,now()-began);
    const nextObservation=observation();
    await sleep(220);
    if (observation()<=nextObservation || Math.abs(pts()-first)>1/30+1e-6 || Math.abs(clock()-stoppedClock)>1/30+1e-6)
      throw Error('Native picture or clock kept advancing after pause');
    return pts();
  }
  show(q);
  await until(()=>native() && query('[aria-label="Play timeline"]'),'cold monitor',5000);
  await play('coldPlay',0);
  let from=await pause('coldPause');
  for(let i=0;i<20;i++) {
    metrics.step='warm transport '+i;
    await play('warmPlay',from);
    from=await pause('warmPause');
  }
  metrics.step='seek during play';
  click('Play timeline');
  await until(()=>pts()>from+0.001,'resumed before seek',5000);
  input('Timeline playhead',12);
  await until(()=>query('[aria-label="Play timeline"]') && Math.abs(pts()-12)<.001,'requested stopped frame',5000);
  await sleep(220);
  if (Math.abs(pts()-12)>.001) throw Error('Explicit seek did not hold');
  Object.assign(metrics,{explicitSeekHeld:true});
  metrics.summary=Object.fromEntries(Object.entries(samples).map(([name,values])=>{
    const a=values.slice().sort((x,y)=>x-y);
    return [name,{n:a.length,median:a[Math.floor(a.length/2)],p95:a[Math.ceil(.95*a.length)-1],max:a.at(-1)}];
  }));
  metrics.step='nested Story transport';
  const studio=emptyStudio();
  studio.activeSequence={id:'story',name:'Story'};
  studio.sequence=sequence(0);
  const child=sequence(1);
  child.clips[0].end=3;
  studio.savedSequences=[{id:'child',name:'Three seconds',sequence:child}];
  const first=placeCompound(studio,{parentSequenceId:'story',childSequenceId:'child'});
  const nested=placeCompound(first.studio,{parentSequenceId:'story',childSequenceId:'child'}).studio;
  flushSync(()=>root.render(<SequenceEditor key="story" {...fixture} sequenceId="story" studio={nested}
    sequence={nested.sequence} onChange={()=>{metrics.error='Transport mutated the parent';}} />));
  await until(()=>native() && pts()===0 && query('[data-testid="timeline-compound"]'),'story native monitor',8000);
  input('Timeline playhead',2.8);
  await until(()=>Math.abs(pts()-2.8)<.001,'seek before nested cut',5000);
  click('Play timeline');
  await until(()=>pts()>3.1,'play through nested cut',5000);
  input('Timeline playhead',1);
  await until(()=>query('[aria-label="Play timeline"]') && Math.abs(pts()-1)<.001,'reverse seek from second placement',5000);
  if(jobCount||metrics.error)throw Error(metrics.error||'Unexpected story render');
  Object.assign(metrics,{nestedStoryPlayback:true});
  metrics.step='park at Fit the Gap boundaries';
  (window as any).gapFrameTest=true;
  const gap=sequence(2);
  gap.clips[0].end=3;
  gap.clips[1].offset=5;
  gap.clips[1].start=6; // blue, distinct from the red outgoing shot
  show(gap);
  await until(()=>native() && query('[data-testid="timeline-gap"]'),'gap monitor',8000);
  const gapSamples:number[][]=[];
  const parked=async(at:number,expected:number)=>{
    // Native seeks land 1 ms inside the requested frame to avoid rounding backwards.
    const sameFrame=(pts:number)=>Math.abs(pts-expected)<.002;
    input('Timeline playhead',at);
    await until(()=>{
      metrics.step='Fit the Gap '+at+' expected '+expected+' observed '+pts()+' clock '+clock();
      return sameFrame(pts());
    },'gap frame',5000);
    await sleep(120);
    const marker=Number((query('[aria-label="Timeline playhead"]') as HTMLInputElement).value);
    const sample=JSON.parse(native()?.dataset.sample??'[]');
    const [,frame,r,g,b]=sample;
    if(!sameFrame(frame)||!(at===3?r>150&&b<50:at===5?b>150&&r<50:Math.max(r,g,b)<30))
      throw Error('Wrong gap picture '+at+' '+JSON.stringify(sample));
    gapSamples.push(sample);
    if(Math.abs(marker-at)>.001||!sameFrame(pts()))throw Error('Gap seek drift '+marker+' / '+pts());
  };
  await parked(3,89/30);
  click('Toggle timeline snap');
  await until(()=>query('[data-testid="snap-toggle"]')?.getAttribute('aria-pressed')==='false','disable snap for single-frame seek',1000);
  await parked(3+1/30,3+1/30);
  await parked(5,5);
  await parked(3,89/30);
  click('Play timeline');
  await until(()=>pts()>3.1 && pts()<5,'play into the gap',5000);
  await parked(5,5);
  Object.assign(metrics,{parkedGapBoundaries:true,gapSamples});
  metrics.done=true;
}
async function editorTest() {
  const q = sequence(2);
  if ((window as any).material) for (const clip of q.clips) clip.end = 9;
  const click = (name: string) => (query('[aria-label="' + name + '"]') as HTMLElement).click();
  const native = () => query('[data-testid="mac-monitor"]') as HTMLElement | null;
  let current = q;
  const update = (next: ProductionSequence) => { current = next; show(next, update); };
  const gesture = Boolean((window as any).trimGesture);
  show(q, gesture ? update : undefined);
  await sleep(250);
  if (query('[aria-label="Native Mac video monitor"]')?.getAttribute('aria-checked') !== 'true')
    click('Native Mac video monitor');
  await until(() => native(), 'native monitor');
  await sleep(500);
  const box = native()!.getBoundingClientRect();
  const output = query('button[title^="Output format"]') as HTMLButtonElement;
  if (output.getBoundingClientRect().bottom > box.top) throw Error('Output overlaps preview');
  Object.assign(metrics, { panel: [box.x, box.y, box.width, box.height], viewport: [innerWidth, innerHeight] });
  output.click();
  await sleep(200);
  if (output.getAttribute('aria-expanded') !== 'true') throw Error('Output menu did not open');
  // The standalone fixture has no project toolbar. Place the popup over the
  // upper right of the video, away from the monitor's center hit test.
  const popup = output.nextElementSibling as HTMLElement;
  Object.assign(popup.style, { position: 'fixed', top: box.top + 'px', left: box.left + box.width / 2 + 20 + 'px', right: 'auto' });
  await sleep(250);
  popup.removeAttribute('style');
  output.click();
  await sleep(200);
  if (
    !box.width ||
    !box.height ||
    document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2) !== native()
  )
    throw Error('Monitor obscured');
  if (gesture) {
    (Array.from(document.querySelectorAll('button')).find(b => b.textContent === '1 frame') as HTMLElement).click();
    await paint();
  }
  for (let i = 0; i < 20; i++) {
    metrics.step = 'native UI ' + i;
    input('Timeline playhead', 0);
    await paint();
    const edit = structuredClone(q);
    edit.clips[0].start = (12 + i) / 30;
    let since = now();
    if (gesture) {
      const clip = query('[aria-label^="Select clip 1:"]') as HTMLElement;
      clip.click();
      await paint();
      const handle = query('[aria-label^="Drag trim start"]') as HTMLElement;
      if (!handle) throw Error('Trim handle unavailable');
      const zoom = (parseFloat(clip.style.width) + 2) / (current.clips[0].end - current.clips[0].start);
      const dx = (edit.clips[0].start - current.clips[0].start) * zoom;
      handle.setPointerCapture = () => {};
      handle.hasPointerCapture = () => true;
      const pointer = (type: string, x: number) => handle.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, button: 0, clientX: x }));
      const before = current;
      pointer('pointerdown', 100);
      pointer('pointermove', 100 + dx);
      await sleep(200);
      if (current !== before) throw Error('Trim committed during drag');
      since = now();
      pointer('pointerup', 100 + dx);
      await paint();
      if (Math.abs(current.clips[0].start - edit.clips[0].start) > 0.0001) throw Error('Trim did not commit');
    } else {
      show(edit);
      await paint();
    }
    native()!.removeAttribute('data-pts');
    const t = now();
    click('Play timeline');
    await until(() => Number(native()?.dataset.pts) > 0.01, 'native advancing frame', 5000);
    const at = now();
    record('trimPlay', at - t);
    record('editToFrame', at - since);
    if ((window as any).profileTest) {
      const [seekMs, postSeekMs, playMs] = JSON.parse(native()!.dataset.profile!);
      record('nativeSeek', seekMs);
      record('nativeAfterSeek', postSeekMs);
      record('nativePlay', playMs);
      record('otherPlay', at - t - playMs);
    }
    click('Pause timeline');
    await paint();
    await sleep(80);
  }
  if (gesture) {
    metrics.step = 'cancel trim';
    input('Timeline playhead', 0);
    await paint();
    const before = current;
    const handle = query('[aria-label^="Drag trim start"]') as HTMLElement;
    handle.setPointerCapture = () => {};
    handle.hasPointerCapture = () => true;
    const pointer = (type: string, x: number) => handle.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, button: 0, clientX: x }));
    pointer('pointerdown', 100);
    pointer('pointermove', 260);
    await sleep(200);
    pointer('pointercancel', 260);
    await paint();
    if (current !== before || !native()) throw Error('Cancelled trim changed the timeline');
    Object.assign(metrics, { trimDragDwellMs: 200, noCommitDuringDrag: true, cancelPreservedTimeline: true });
  }
  // Metal now handles overlays and grading. Check the decoded position
  // after each recipe change, then exercise an actual layer-limit fallback.
  const overlay = { ...q.clips[0], id: 'ov', offset: 1, end: 3, opacity: 0.5 };
  const boosted = { ...q, clips: q.clips.map(c => ({ ...c, volume: 1.5 })) };
  const verifyNative = async (step: string, edit: ProductionSequence, time: number) => {
    metrics.step = step;
    show(edit);
    await paint();
    input('Timeline playhead', time);
    await until(() => Math.abs(Number(native()?.dataset.pts) - time) < .035, step, 5000);
    if (jobCount) throw Error('Unexpected render during ' + step);
  };
  await verifyNative('overlay', { ...q, overlays: [overlay] }, 2);
  await verifyNative('temperature', { ...q, clips: q.clips.map(c => ({ ...c, color: { temperature: 10 } })) }, 1.5);
  await verifyNative('native gain', boosted, 1);
  metrics.step = 'layer limit';
  show({ ...q, overlayTrackCount: 4, overlays: Array.from({length: 8}, (_, i) => ({ ...overlay, id: 'ov' + i, track: i % 4 })) });
  await paint();
  if (native() || query('[data-testid="direct-monitor"]') || !query('[data-testid="timeline-scrub-preview"]'))
    throw Error('Nine simultaneous video layers should use the scrub preview');
  const verifyWebScrub = async (step: string, selector: string) => {
    metrics.step = step;
    const { pointer, range, captured } = playheadPointer('ruler');
    const at = (time: number) => {
      const videos = Array.from(document.querySelectorAll<HTMLVideoElement>(selector))
        .filter(v => v.style.visibility !== 'hidden');
      return videos.length === 2 && videos.every((v, i) => v.paused && !v.seeking &&
        v.readyState >= 1 && Math.abs(v.currentTime - (time - i * overlay.offset)) < .01);
    };
    const checkLayers = async (time: number) => {
      try { await until(() => at(time), step, 5000); }
      catch {
        const layers = Array.from(document.querySelectorAll<HTMLVideoElement>('video')).map(v =>
          [v.dataset.testid, v.style.visibility, v.readyState, v.paused, v.seeking, v.currentTime, v.error?.code]);
        throw Error(step + ' expected ' + time + ', got ' + range.value + ' ' + JSON.stringify(layers));
      }
    };
    pointer('pointerdown', 3);
    await checkLayers(3);
    for (let i = 1; i <= 12; i++) {
      pointer('pointermove', 3 - i / 10);
      await paint();
    }
    pointer('pointermove', 1.7);
    pointer('pointerup', 1.6);
    await checkLayers(1.6);
    await sleep(120);
    if (captured() || Number(range.value) !== 1.6 || !at(1.6)) throw Error('Stale frame after ' + step);
  };
  show({ ...q, overlays: [overlay] });
  await paint();
  click('Native Mac video monitor');
  await paint();
  if (!query('[data-testid="direct-monitor"]')) throw Error('Explicit WebView fallback failed');
  await verifyWebScrub('WebView direct', '[data-testid="direct-monitor"] video');
  // Gain above unity requires a rendered preview with the WebView player.
  show({ ...boosted, overlays: [overlay] });
  await paint();
  if (native() || query('[data-testid="direct-monitor"]') || !query('[data-testid="timeline-scrub-preview"]'))
    throw Error('WebView boost fallback failed');
  await verifyWebScrub('WebView unrendered', '[data-testid="timeline-scrub-preview"] video');
  click('Native Mac video monitor');
  await paint();
  if (!native()) throw Error('Native monitor was not restored');
  if (jobCount) throw Error('Unexpected preview request');
  metrics.summary = Object.fromEntries(
    Object.entries(samples).map(([name, v]) => {
      const a = [...v].sort((a, b) => a - b);
      return [name, { n: v.length, median: a[10], p95: a[18] }];
    }),
  );
  metrics.done = true;
}
async function filmstripTest() {
  const details = metrics as typeof metrics & { labels: number; mismatches: number; sourceMismatches?: number; counters: Record<string, unknown> };
  if ((window as any).uhdTiles) details.sourceMismatches = 0;
  details.labels = 0;
  details.mismatches = 0;
  details.counters = {};
  const counters = async (label: string) => {
    const result = await fetch('/api/desktop/filmstrip-metrics');
    if (!result.ok) throw Error('Missing tile diagnostics');
    details.counters[label] = await result.json();
  };
  const q = sequence(120);
  q.clips.forEach((c, i) => {
    c.assetId = fixture.assets[i % 4].id;
    c.matchPrevious = false;
  });
  await counters('start');
  show(q);
  await sleep(300);
  const scroll = query('[data-testid="timeline-canvas"]')!.parentElement!;
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  const images = () =>
    Array.from(document.querySelectorAll<HTMLImageElement>('[data-testid="timeline-filmstrip"] img'));
  const allMounted = () =>
    images().length > 0 &&
    images().length === document.querySelectorAll('[data-testid="timeline-filmstrip"] [data-source-time]').length;
  const settle = async () => {
    await paint();
    await paint();
    await until(allMounted, 'filmstrip tiles');
    const tiles = images();
    await Promise.all(tiles.map((el) => el.decode()));
  };
  input('Timeline zoom', 0);
  await settle();
  input('Timeline zoom', 100);
  await settle();
  await counters('initial');
  for (const pass of ['cold', 'warm']) {
    for (let i = 0; i < 20; i++) {
      metrics.step = pass + ' ' + i;
      const clip = (i * 37 + 5) % 120,
        frame = 40 + 75 * Math.floor(i / 4);
      const target = 80 * (450 * clip + frame);
      // Observe images as soon as WebKit mounts them, independently of the
      // two animation frames used to measure viewport changes.
      const decoded = new Map<HTMLImageElement, {mounted:number; finished:Promise<number>}>();
      const observer = new MutationObserver(() => {
        for (const img of images()) {
          if (decoded.has(img)) continue;
          const mounted = now();
          decoded.set(img,{mounted,finished:img.decode().then(() => now(), () => -1)});
        }
      });
      observer.observe(scroll, {childList:true, subtree:true});
      const t = now();
      scroll.scrollLeft = target;
      await paint();
      await paint();
      await until(
        () =>
          Array.from(
            document.querySelectorAll<HTMLElement>('[data-testid="timeline-filmstrip"] [data-frame-time]'),
          ).some((el) => Math.abs(Number(el.dataset.frameTime) * 2400 - target) < 1),
        'scroll update',
        3000,
      );
      record(pass + 'Paint', now() - t);
      await until(allMounted, 'mount viewport');
      const tiles = images();
      await Promise.any(tiles.map((el) => el.decode()));
      record(pass + 'First', now() - t);
      await Promise.all(tiles.map((el) => el.decode()));
      record(pass + 'All', now() - t);
      observer.disconnect();
      const observed: number[] = [];
      for (const img of tiles) {
        const entry = decoded.get(img);
        const finished = await entry?.finished;
        if (entry && finished !== undefined && finished >= 0) {
          record(pass + 'MountToDecode',finished-entry.mounted);
          observed.push(finished-t);
        }
      }
      if (observed.length) record(pass+'FirstObserved',Math.min(...observed));
      for (const el of tiles) {
        if (el.naturalWidth !== 192 || !el.src.includes('tile=frame')) throw Error('Unexpected frame fallback');
        ctx.drawImage(el, 0, 0);
        const expected = Math.round(Number(el.parentElement!.dataset.sourceTime) * 30);
        let actual = 0;
        for (let bit = 0; bit < 10; bit++)
          if (ctx.getImageData(5 + bit * 4.8, 5, 1, 1).data[1] > 128) actual += 1 << bit;
        if (details.sourceMismatches !== undefined) {
          const source = Math.floor(Number(el.parentElement!.dataset.frameTime) / 15) % 4;
          // One white marker in four slots identifies the file independently of frame number.
          for(let slot=0;slot<4;slot++) {
            const white = ctx.getImageData(Math.floor(54.6+slot*3.6),5,1,1).data[1]>128;
            if(white !== (slot===source)){ details.sourceMismatches++; break; }
          }
        }
        details.labels++;
        if (actual !== expected) details.mismatches++;
      }
    }
    await counters(pass);
  }
  metrics.step = 'rapid scroll';
  let last = now();
  for (let i = 0; i < 60; i++) {
    scroll.scrollLeft = ((i * 719) % 53000) * 80;
    await paint();
    const end = now();
    record('scrollInterval', end - last);
    last = end;
  }
  await settle();
  for (let i = 0; i < 20; i++) {
    const start = now();
    input('Timeline zoom', i % 2 ? 100 : 0);
    await paint();
    await paint();
    record('zoomPaint', now() - start);
    await settle();
    record('zoomAll', now() - start);
  }
  await counters('final');
  if (jobCount) throw Error('Unexpected render during zoom');
  metrics.summary = Object.fromEntries(
    Object.entries(samples).map(([key, values]) => {
      const sorted = [...values].sort((a, b) => a - b);
      return [
        key,
        {
          n: values.length,
          median: sorted[Math.floor(values.length / 2)],
          p95: sorted[Math.ceil(values.length * 0.95) - 1],
          max: sorted.at(-1),
        },
      ];
    }),
  );
  metrics.done = true;
}

async function previewFullscreenTest() {
  const q = sequence(20);
  const mixed = Boolean((window as any).expectNativeProxy);
  if (mixed) q.fps = 24;
  q.clips.forEach((clip, i) => { clip.start = i % 4; clip.end = clip.start + 1.5; clip.volume = mixed ? 0.7 : 1.5; });
  if (mixed) {
    const audioAsset = fixture.assets.find((asset: any) => asset.kind === 'audio');
    if (!audioAsset) throw Error('Multitrack audio fixture unavailable');
    q.overlays = [
      {...q.clips[0],id:'overlay-1',start:0,end:8,offset:1,track:0,opacity:0.5,scale:0.7},
      {...q.clips[0],id:'overlay-2',start:2,end:10,offset:3,track:1,opacity:0.6,flipX:true},
    ];
    q.audio = [
      {id:'audio-1',assetId:audioAsset.id,start:0,end:28,offset:0,track:0,volume:0.4,muted:false},
      {id:'audio-2',assetId:audioAsset.id,start:0,end:25,offset:2,track:1,volume:0.5,muted:false},
    ];
    q.titles=[{id:'mix-title',offset:0,duration:9,text:'Mix',style:'center-title'}];
    q.audioMix={duckMusicUnderVoice:true};
    q.audio[0].eqPreset='bass';
    q.audio[1].eqPreset='voice';
    Object.assign(metrics,{mixedTimeline:{fps:q.fps,videoClips:q.clips.length,overlays:q.overlays.length,audioClips:q.audio.length}});
  }
  const key = (key: string, modifiers: KeyboardEventInit = {}) => window.dispatchEvent(new KeyboardEvent('keydown', {key, bubbles: true, cancelable: true, ...modifiers}));
  const click = (name: string) => (query('[aria-label="' + name + '"]') as HTMLElement).click();
  const panel = () => query('[data-testid="editor-preview-panel"]') as HTMLElement;
  const setPreviewOption = async (name: string) => {
    const settings = query('[aria-label="Preview settings"]');
    if (!settings) { click(name); return; }
    const option = query('[aria-label="' + name + '"]') as HTMLElement;
    if (!option || option.getClientRects().length) throw Error('Preview option should start hidden');
    click('Preview settings');
    await paint();
    if (!option.getClientRects().length) throw Error('Preview settings did not reveal option');
    click(name);
    click('Preview settings');
    await paint();
    if (option.getClientRects().length) throw Error('Preview settings did not close');
  };
  const scroll = () => query('[aria-label="Timeline zoom"]') as HTMLInputElement;
  if((window as any).audioEditTest){
    const test=sequence(1);test.fps=24;
    test.clips[0].end=6;
    test.clips[0].muted=true;
    test.titles=q.titles?.map(t=>({...t,duration:2}));
    test.audioMix={duckMusicUnderVoice:true,normalizeLoudness:true};
    const bed={...q.audio[0],end:6,volume:.6,audioPan:-100};
    test.audio=[bed];
    const surface=()=>query('[data-testid="mac-monitor"]') as HTMLElement|null;
    const audible=()=>JSON.parse(surface()?.dataset.peaks||'[0,0]').some((n:number)=>n>1e-5);
    Object.assign(metrics,{mixedTimeline:{fps:test.fps,videoClips:1,overlays:0,audioClips:1}});
    metrics.step='prepare picture once';
    show(test);await paint();
    await setPreviewOption('Background preview');
    await until(()=>surface()?.dataset.open==='1'&&Number.isFinite(Number(surface()?.dataset.pts)),'picture ready',20000);
    const original=surface()!;
    const canvas=query('[data-testid="timeline-canvas"]')!;
    if(getComputedStyle(canvas).userSelect!=='none'&&getComputedStyle(canvas).getPropertyValue('-webkit-user-select')!=='none')
      throw Error('Native selection enabled in timeline');
    click('Play timeline');
    await until(()=>Number(original.dataset.pts)>.1&&audible(),'first audio',5000);
    const halves=[{...bed,end:3},{...bed,id:'half',start:3,offset:3}];
    const late={...bed,id:'paste',start:0,end:3,offset:6,track:1,audioPan:100};
    let updates=0;
    async function edit(name:string,audio:ProductionSequence['audio']){
      metrics.step=name;
      const before=Number(original.dataset.pts);
      const start=now();
      show({...test,audio});
      updates++;
      await until(()=>Number(original.dataset.restem)===updates&&Number(original.dataset.pts)>before,name,5000);
      record('editToNextFrameMs',now()-start);
      if(surface()!==original||original.dataset.open!=='1'||jobCount!==0||!query('[aria-label="Pause timeline"]'))
        throw Error('Reopened video or rendered during '+name);
    }
    await edit('split',halves);
    const lead=editAudioEdge({...test,audio:halves},fixture.assets,'half','head',-6);
    await edit('J-cut',lead.audio);
    const blend=crossfade(lead,fixture.assets,'half',5,'Equal Power');
    await edit('5-frame Equal Power',blend.audio);
    const mixed={...test,audio:blend.audio,trackStates:{A1:{fader:.7,pan:30}}};
    show(mixed);
    (query('[data-testid="open-mixer"]') as HTMLElement).click();
    const peak=(track:string)=>Number((query('[data-meter="'+track+'"]') as HTMLElement)?.dataset.peak);
    await until(()=>peak('A1')>1e-5,'live A1 meter',5000);
    record('a1Peak',peak('A1')*1000000);
    show({...mixed,trackStates:{A1:{muted:true}}});
    await until(()=>peak('A1')<1e-6&&!audible(),'mute from strip',3000);
    show(mixed);
    await until(()=>peak('A1')>1e-5&&audible(),'unmute from strip',3000);
    if(surface()!==original||Number(original.dataset.restem)!==updates||jobCount!==0)throw Error('Mixer invalidated picture or PCM');
    click('Close mixer');
    await edit('move',[halves[0],{...halves[1],offset:2.75}]);
    await edit('new track',[halves[0],{...halves[1],track:1}]);
    await edit('paste beyond end',[...halves,late]);
    await edit('delete audio',[]);
    await until(()=>!audible(),'silence after delete',2000);
    await edit('restore',[bed,late]);
    await sleep(900);
    if(jobCount!==0)throw Error('Deferred render after editing');
    click('Pause timeline');await paint();
    input('Timeline playhead',5.7);
    await until(()=>Number(original.dataset.pts)>5.5,'seek to cut',5000);
    click('Play timeline');
    await until(()=>Number(original.dataset.pts)>6.25&&audible(),'play through black tail',5000);
    click('Pause timeline');await paint();
    input('Timeline playhead',7.3);
    await until(()=>Number(original.dataset.pts)>7.2,'seek into audio tail',5000);
    input('Timeline playhead',1);
    await until(()=>Math.abs(Number(original.dataset.pts)-1)<.1,'return from audio tail',5000);
    metrics.step='drag between audio tracks';
    let dragged:ProductionSequence|undefined;
    show({...test,audio:[bed,late],audioTrackCount:2},next=>{dragged=next;});
    await paint();
    const el=query('[data-testid="audio-track-0"] [data-testid="timeline-audio-clip"]') as HTMLElement;
    // Synthetic pointer events have no active system pointer to capture.
    let captured=false;
    el.setPointerCapture=()=>{captured=true;};
    el.hasPointerCapture=()=>captured;
    el.releasePointerCapture=()=>{captured=false;};
    const drag=(type:string,y:number)=>el.dispatchEvent(new PointerEvent(type,{
      pointerId:81,button:0,buttons:type==='pointerup'?0:1,bubbles:true,clientX:150,clientY:y
    }));
    drag('pointerdown',30);
    drag('pointermove',94);
    await paint();
    if(!el.isConnected||!el.style.transform.includes('64px')||query('[data-testid="timeline-marquee"]'))
      throw Error('Lost drag target or selected a region while moving audio');
    drag('pointerup',94);
    await until(()=>dragged?.audio[0].track===1,'move audio by pointer',2500);
    show({...test,clips:[],titles:[],audio:[bed]});
    await until(()=>surface()&&Number(surface()?.dataset.open)>=(surface()===original?2:1),'audio-only monitor',5000);
    click('Play timeline');
    await until(()=>Number(surface()?.dataset.pts)>.2&&audible(),'audio-only playback',5000);
    await sleep(900);
    click('Pause timeline');
    if(jobCount!==0)throw Error('Audio-only timeline rendered a video');
    metrics.summary={updates,jobCount,videoOpens:Number(original.dataset.open),tailPlayback:true,audioOnly:true,crossTrackDrag:true,crossfade:true,stripMeter:true};
    metrics.done=true;
    return;
  }
  if((window as any).testAudioFallback){
    metrics.step='mock PCM fallback';
    const test=sequence(1);
    test.clips[0].end=3;
    test.titles=q.titles?.map(t=>({...t,duration:2}));
    test.audio=[{...q.audio[0],end:3,volume:.3,audioPan:100}];
    show(test);
    metrics.step='fallback initial paint';
    await paint();
    await setPreviewOption('Background preview');
    const surface=()=>query('[data-testid="mac-monitor"]') as HTMLElement|null;
    const warning=()=>query('[data-testid="audio-fallback"]')?.textContent;
    try{
      metrics.step='fallback initial mix';
      await until(()=>surface()&&Number.isFinite(Number(surface()?.dataset.pts)),'first native mix',15000);
      metrics.step='fallback WebView';
      await setPreviewOption('Native Mac video monitor');
      await until(()=>query('[data-testid="sequence-player"]'),'WebView mix before fallback',15000);
      metrics.step='fallback restore native';
      await setPreviewOption('Native Mac video monitor');
      await until(()=>surface()&&Number.isFinite(Number(surface()?.dataset.pts)),'native after WebView',15000);
      const priorJobs=jobCount;
      click('Play timeline');
      await until(()=>Number(surface()?.dataset.pts)>.15,'playing before fallback',5000);
      metrics.step='fallback reject mix';
      blockMix=true;
      show({...test,audio:test.audio.map(a=>({...a,eqPreset:'radio'}))});
      await until(()=>warning(),'cache limit warning',15000);
      await until(()=>surface()&&Number.isFinite(Number(surface()?.dataset.pts))&&jobCount===priorJobs+1,'rendered audio fallback',15000);
      if(!warning()?.includes('512 MiB'))throw Error('Lost cache fallback reason');
      await until(()=>query('[aria-label="Pause timeline"]')&&Number(surface()?.dataset.pts)>.45,'rendered fallback automatically resumed',5000);
      if(blockedMixes!==1||jobCount!==priorJobs+1)throw Error('Repeated failed mix or stale preview');
      click('Pause timeline');
      metrics.summary={budgetFallback:true,playbackResumed:true,webViewRoundTrip:true,blockedMixes,priorJobs,jobCount};
      metrics.done=true;
      return;
    }catch(error){throw Error(String(error)+' blocked='+blockedMixes+' jobs='+jobCount+' warning='+warning());}
  }
  show(q);
  await paint();
  await setPreviewOption('Background preview');
  metrics.step = 'background render';
  const native = () => query('[data-testid="mac-monitor"]') as HTMLElement | null;
  await until(() => query('[data-testid="sequence-player"]') || native(), 'rendered timeline preview', 90000);
  const originalZoom = Number(scroll().value);
  const full = !!query('[aria-label="Full screen preview"]');
  if (full) {
    key('ArrowRight', {metaKey: true}); await paint();
    if (Number(scroll().value) <= originalZoom) throw Error('Zoom in shortcut failed');
    key('ArrowLeft', {metaKey: true}); await paint();
    if (Math.abs(Number(scroll().value) - originalZoom) > 1) throw Error('Zoom out shortcut failed');
  }
  if (native()) {
    metrics.step = 'native proxy';
    const surface = native()!;
    const beforeViewport = [innerWidth, innerHeight];
    const screenSize = [screen.width, screen.height];
    await until(() => Number.isFinite(Number(surface.dataset.pts)), 'native proxy frame');
    const visibleRect = () => { const rect = JSON.parse(surface.dataset.rect || '{}'); return rect.w > 0 && rect.h > 0; };
    await until(visibleRect, 'inline native surface visible');
    // Reproduce the app-shell Export disclosure: WebKit may give the closed
    // popup a nonzero rect even though it cannot cover the preview.
    const disclosure = document.createElement('details');
    const box = surface.getBoundingClientRect();
    Object.assign(disclosure.style, {position:'fixed', left:box.left+box.width/2+20+'px', top:box.top+box.height/2-50+'px', zIndex:'80'});
    disclosure.innerHTML='<summary>Export</summary><div data-monitor-popup style="position:absolute;width:180px;height:100px;background:#222">Export options</div>';
    document.body.append(disclosure);
    disclosure.open = true;
    await until(() => !visibleRect(), 'open popup hides overlapping native surface');
    disclosure.open = false;
    await until(visibleRect, 'closed popup restores native surface');
    const playNative = async (name: string) => {
      const before = Number(surface.dataset.pts);
      let previous = before, skipped = 0, changes = 0;
      const t = now();
      while(now() - t < 7000) {
        if (native() !== surface) throw Error('Native surface replaced');
        const pts = Number(surface.dataset.pts);
        if (Number.isFinite(pts) && pts > previous + .001) {
          if (previous >= 0) {
            record(name + 'PtsDelta', (pts - previous) * 1000);
            skipped += Math.max(0, Math.round((pts - previous) * q.fps) - 1);
          }
          previous = pts; changes++;
        }
        await sleep(5);
      }
      if (previous - before < 6 || changes < 100) throw Error('Native preview stalled');
      Object.assign(metrics, {[name]: {changes, unobservedPtsFrames:skipped, advancedSeconds:previous-before,
        viewport:[innerWidth,innerHeight], panelWidth:panel().clientWidth,panelHeight:panel().clientHeight}});
    };
    click('Play timeline');
    await until(() => Number(surface.dataset.pts) > .1, 'native playback');
    // Observe the source node's peak via the diagnostic status channel. This
    // includes UI scheduling and polling but excludes DAC/speaker latency.
    const measureControls=async(mode:string)=>{
      (window as any).samplingMixPeaks=!!(window as any).fineAudioProbe;
      Object.assign(metrics,{peakPollIntervalMs:(window as any).samplingMixPeaks?5:24});
      const measure=(pan:number,volume:number,muted:boolean)=>{
        const silence={muted:true};
        show({...q,clips:q.clips.map(c=>({...c,...silence})),overlays:q.overlays?.map(c=>({...c,...silence})),
          audio:q.audio.map((a,i)=>i?{...a,...silence}:{...a,volume,audioPan:pan,muted})});
      };
      const peaks=():number[]=>JSON.parse(surface.dataset.peaks||'[0,0]');
      measure(-100,1,false);
      await sleep(180);
      const reference=peaks()[0];
      if(!(reference>1e-5)||peaks()[1]>1e-6)throw Error('Missing left reference');
      for(let i=0;i<20;i++){
        const pan=i%2?-100:100;
        for(const [name,volume,muted] of [['Pan',1,false],['Gain',.25,false],['Mute',.25,true],['Restore',1,false]] as const){
          const begin=now();
          measure(pan,volume,muted);
          await until(()=>{
            const [l,r]=peaks();
            return muted?l+r<1e-6:Math.abs((pan<0?l:r)/reference-volume)<.09&&(pan<0?r:l)<1e-6;
          },mode+name+' mix response',1200);
          record(mode+name+'ObservedMs',now()-begin);
          if(native()!==surface||jobCount!==0||!query('[aria-label="Pause timeline"]'))throw Error('Mix restarted transport');
        }
      }
      (window as any).samplingMixPeaks=false;
      show(q);await paint();
    };
    if(mixed){
      metrics.step='rendered video live stereo mix';
      const peaks=():number[]=>JSON.parse(surface.dataset.peaks||'[0,0]');
      const readings:number[][]=[];
      for(const [audioPan,volume,muted] of [[-100,1,false],[100,.25,false],[0,1,true],[0,1,false]] as const){
        const silence={muted:true};
        show({...q,clips:q.clips.map(c=>({...c,...silence})),overlays:q.overlays?.map(c=>({...c,...silence})),
          audio:q.audio.map((a,i)=>i?{...a,...silence}:{...a,volume,audioPan,muted})});
        await sleep(240);
        const [l,r]=peaks();
        readings.push([l,r]);
        if(native()!==surface||!query('[aria-label="Pause timeline"]')||jobCount!==0)throw Error('Mix changed preview or transport');
        if(muted?l+r>1e-6:audioPan<0?l<.00001||r>1e-6:audioPan>0?r<.00001||l>1e-6:Math.min(l,r)<.00001)
          throw Error('Unexpected stereo peaks '+JSON.stringify(readings));
      }
      const ratio=readings[1][1]/readings[0][0];
      if(Math.abs(ratio-.25)>.08)throw Error('Incorrect live volume '+ratio);
      show(q);await paint();
      if((window as any).mockAudioTest)await measureControls('inline');
      Object.assign(metrics,{renderedLiveMix:readings,renderJobsAfterMix:jobCount});
    }
    await playNative('nativeInline');
    const prior = Number(surface.dataset.pts);
    key('f', {code:'KeyF'});
    await until(() => query('[aria-label="Exit full screen preview"]') && panel().clientWidth >= innerWidth - 10 && Number(surface.dataset.pts) > prior, 'native fullscreen keeps playing');
    if (query('[aria-label="Visual timeline"]')) throw Error('Timeline still mounted in fullscreen');
    await until(visibleRect, 'closed Export popup must not hide fullscreen native surface');
    if(mixed&&(window as any).mockAudioTest)await measureControls('fullscreen');
    await playNative('nativeFullscreen');
    // Validate the normal playback path separately from the per-frame PTS probe.
    (window as any).previewFullscreenTest=false;
    await until(()=>surface.dataset.clockOnly==='true','rendered proxy clock-only playback');
    const clockBefore=Number((query('[aria-label="Full screen playhead"]') as HTMLInputElement).value);
    const frozenPts=surface.dataset.pts;
    await sleep(1800);
    const clockAfter=Number((query('[aria-label="Full screen playhead"]') as HTMLInputElement).value);
    if(clockAfter-clockBefore<1.5||surface.dataset.pts!==frozenPts)throw Error('Clock-only playback did not advance independently of frame polling');
    Object.assign(metrics,{clockOnlyPlayback:true,clockOnlyAdvanced:clockAfter-clockBefore});
    (window as any).previewFullscreenTest=true;
    await until(()=>surface.dataset.pts!==frozenPts,'diagnostic frame polling resumed');
    key('Escape');
    await until(() => query('[aria-label="Full screen preview"]') && scroll() && Math.abs(innerHeight-beforeViewport[1])<=5, 'native fullscreen exited');
    if (native() !== surface || !query('[aria-label="Pause timeline"]')) throw Error('Native playback interrupted on exit');
    click('Pause timeline');
    (query('[data-testid="snap-toggle"][aria-pressed="true"]') as HTMLElement | null)?.click();
    await paint();
    input('Timeline playhead', 29.5);
    await until(() => Number(surface.dataset.pts) >= 29.4, 'native proxy seek near end');
    click('Play timeline');
    await until(() => query('[aria-label="Play timeline"]'), 'native proxy stops at timeline end');
    disclosure.remove();
    if(jobCount!==0)throw Error('Extra render during native live GPU playback');
    if (query('[aria-label="Live timeline preview"]')?.getAttribute('aria-checked')==='true') await setPreviewOption('Live timeline preview');
    await setPreviewOption('Native Mac video monitor');
    await until(() => query('[data-testid="sequence-player"]'), 'WebView fallback', 90000);
    Object.assign(metrics,{nativeProxy:true, beforeViewport, screenSize, nativePlaybackKeptThroughFullscreen:true,closedPopupRemainsVisible:true,openPopupHidesNative:true});
  } else if ((window as any).expectNativeProxy) {
    throw Error('Rendered proxy did not use AVFoundation');
  }
  const video = query('[data-testid="sequence-player"]') as HTMLVideoElement;
  await until(() => video.readyState >= 2, 'preview decoded');
  if ((window as any).expectNativeProxy && (video.videoWidth!==1280||video.videoHeight!==720)) throw Error('Mac preview was not 720p');
  const measureFrames = async (name: string) => {
    metrics.step = name;
    video.currentTime = 1;
    await until(() => !video.seeking, 'seek');
    let previous = 0, previousMedia = 0, lastPresented = 0, frames = 0, missed = 0;
    const qualityBefore = video.getVideoPlaybackQuality?.();
    let callback = 0;
    const frame = (time: number, metadata: VideoFrameCallbackMetadata) => {
      if (previous) {
        record(name + 'Interval', time - previous);
        if (metadata.mediaTime - previousMedia > 1.5 / q.fps) missed += Math.max(0, Math.round((metadata.mediaTime - previousMedia) * q.fps) - 1);
      }
      previous = time; previousMedia = metadata.mediaTime; lastPresented = metadata.presentedFrames; frames++;
      callback = video.requestVideoFrameCallback(frame);
    };
    callback = video.requestVideoFrameCallback(frame);
    await video.play();
    await sleep(7000);
    video.cancelVideoFrameCallback(callback);
    video.pause();
    const qualityAfter = video.getVideoPlaybackQuality?.();
    Object.assign(metrics, {[name]: {frames, missedCallbackFrames: missed, presentedFrames: lastPresented,
      decodedFrames: qualityBefore && qualityAfter ? qualityAfter.totalVideoFrames - qualityBefore.totalVideoFrames : null,
      droppedFrames: qualityBefore && qualityAfter ? qualityAfter.droppedVideoFrames - qualityBefore.droppedVideoFrames : null,
      mediaSeconds: video.currentTime - 1, viewport:[innerWidth,innerHeight], panelWidth: panel().clientWidth, panelHeight: panel().clientHeight}});
    if (!frames || video.currentTime < 6) throw Error('Preview did not advance');
  };
  await measureFrames('inline');
  if (full) {
    key('f', {code:'KeyF'});
    await until(() => query('[aria-label="Exit full screen preview"]') && panel().clientWidth >= innerWidth - 10, 'full preview');
  } else {
    Object.assign(panel().style, {position:'fixed', inset:'0', width:'100vw', height:'100vh', zIndex:'1000', background:'black'});
  }
  if (video !== query('[data-testid="sequence-player"]')) throw Error('Preview player replaced on fullscreen');
  await measureFrames('fullscreen');
  if (full) {
    key('Escape'); await paint();
    await until(() => query('[aria-label="Full screen preview"]') && scroll(), 'timeline restored');
    if (video !== query('[data-testid="sequence-player"]')) throw Error('Preview player replaced on exit');
  }
  Object.assign(metrics, {shortcutMode:full, previewResolution:[video.videoWidth, video.videoHeight], previewJobs:jobCount});
  if ((window as any).expectNativeProxy) {
    metrics.step = 'direct native fullscreen button';
    show(sequence(1));
    await until(() => native() && query('[aria-label="Full screen preview"]'), 'native single clip and full screen button');
    const directSurface = native()!;
    click('Play timeline');
    await until(() => Number(directSurface.dataset.pts) > .1, 'straight cut playing');
    const prior = Number(directSurface.dataset.pts);
    click('Full screen preview');
    await until(() => query('[aria-label="Exit full screen preview"]') && Number(directSurface.dataset.pts) > prior + .25, 'full screen button works during live playback');
    if (native() !== directSurface) throw Error('Live player replaced on fullscreen');
    click('Exit full screen preview');
    await until(() => query('[aria-label="Full screen preview"]') && native() === directSurface, 'live player restored');
    click('Pause timeline');
    Object.assign(metrics,{directNativeFullscreenButton:true,singleClipNative:true});
    if (jobCount !== 1) throw Error('Expected zero live GPU renders and one WebView fallback');
    metrics.step='live audio beds with frame conform';
    const beds=sequence(2);
    beds.fps=24;
    beds.audio=q.audio;
    show(beds);
    await until(()=>native() && Number.isFinite(Number(native()?.dataset.pts)), 'live audio composition ready');
    click('Play timeline');
    await until(()=>Number(native()?.dataset.pts)>.2, 'native mix advancing');
    const liveSurface=native(), priorMix=Number(liveSurface?.dataset.pts);
    for(const muted of [true,false]){
      show({...beds,audio:beds.audio.map((a,i)=>i?a:{...a,muted,volume:0.2})});
      await paint();
      if(native()!==liveSurface||!query('[aria-label="Pause timeline"]'))throw Error('Gain change interrupted playback');
    }
    await until(()=>Number(native()?.dataset.pts)>priorMix+.3,'live gain clock');
    Object.assign(metrics,{liveGainUpdates:true});
    click('Full screen preview');
    (window as any).previewFullscreenTest=false;
    await until(()=>native()?.dataset.clockOnly==='true', 'live fullscreen uses clock');
    await until(()=>Number((query('[aria-label="Full screen playhead"]') as HTMLInputElement)?.value)>1.5,'live mix clock advances');
    (window as any).previewFullscreenTest=true;
    click('Exit full screen preview');
    await until(()=>Number(native()?.dataset.pts)>1.5,'live mix frame sampling resumes');
    click('Pause timeline');
    if(jobCount!==1)throw Error('Live audio mix requested a render');
    Object.assign(metrics,{liveAudioBeds:true});
    // Metal handles 0.1x–8x live. The old 0.2x fixture never needs a rendered fallback.
    metrics.step='native 0.2x playback';
    const slow=sequence(1);
    slow.clips[0].end=3;
    slow.clips[0].speed=0.2;
    show(slow);
    await until(()=> native() && Number.isFinite(Number(native()?.dataset.pts)), 'slow motion ready');
    click('Play timeline');
    await until(()=> Number(native()?.dataset.pts)>.3, 'slow motion playing');
    click('Pause timeline');
    if(jobCount!==1)throw Error('Native slow motion requested a render');
    Object.assign(metrics,{nativeSlowMotion:true});

    // Use nine simultaneous video layers to cross the live compositor's eight-layer limit.
    metrics.step='native rendered layer overflow';
    const layered=sequence(1);
    layered.clips[0].end=1;
    layered.overlays=Array.from({length:8},(_,track)=>({
      ...layered.clips[0],id:'extra-'+track,track,offset:0,opacity:0.2,muted:true,
    }));
    show(layered);
    await until(()=> jobCount===2 && !started && native() && Number.isFinite(Number(native()?.dataset.pts)) && !query('[data-testid="direct-monitor"]'), 'overflow rendered for native playback', 90000);
    Object.assign(metrics,{nativeUnsupportedEffect:true,renderedVideoLayers:9});
  }
  metrics.summary = Object.fromEntries(Object.entries(samples).map(([name, values]) => {const a = values.slice().sort((x,y)=>x-y);return [name,{n:a.length,median:a[Math.floor(a.length/2)],p95:a[Math.ceil(.95*a.length)-1],max:a.at(-1)}];}));
  metrics.done = true;
}

async function measure() {
  localStorage.setItem('mediakie-background-preview', '0');
  if ((window as any).filmstrip) return filmstripTest();
  if ((window as any).scrubTest) return scrubTest();
  if ((window as any).transportTest) return transportTest();
  if ((window as any).previewFullscreenTest) return previewFullscreenTest();
  if ((window as any).editorTest) return editorTest();
  for (const n of [2, 20, 120]) {
    metrics.step = 'zoom ' + n;
    show(sequence(n));
    await sleep(250);
    if (fixture.direct && query('[aria-label="Native Mac video monitor"]')?.getAttribute('aria-checked') === 'true')
      (query('[aria-label="Native Mac video monitor"]') as HTMLElement).click();
    for (const zoom of [0, 60, 100, 0, 60, 100]) {
      const t = now();
      input('Timeline zoom', zoom);
      await paint();
      await paint();
      record('zoomPaint' + n, now() - t);
      const imgs = Array.from(document.querySelectorAll<HTMLImageElement>('[data-testid="timeline-filmstrip"] img'));
      if (!imgs.length) throw Error('No tiles');
      await Promise.any(imgs.map((im) => im.decode()));
      record('firstTile' + n, now() - t);
      await Promise.all(imgs.map((im) => im.decode()));
      record('allTiles' + n, now() - t);
    }
  }
  const q = sequence(2);
  show(q);
  await sleep(200);
  metrics.step = 'initial';
  await play('initial');
  if (fixture.direct) (query('[data-testid="snap-toggle"][aria-pressed="true"]') as HTMLElement)?.click();
  await paint();
  const canvas = document.createElement('canvas');
  canvas.width = 520;
  canvas.height = 100;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  for (let i = 0; i < 200; i++) {
    if (i % 20 === 0) metrics.step = 'scrub ' + i;
    const target = ((i * 137 + 11) % 899) / 30;
    const t = now();
    input('Timeline playhead', target);
    await paint();
    await until(() => player() && !player()!.seeking && player()!.readyState >= 2, 'seek settled', 5000);
    await paint();
    record('seekToPaint', now() - t);
    if (fixture.direct) {
      ctx.drawImage(player()!, 0, 0);
      let actual = 0;
      for (let j = 0; j < 10; j++) if (ctx.getImageData(50 + j * 48, 50, 1, 1).data[1] > 128) actual += 1 << j;
      record('frameDelta', actual - (Math.round(target * 30) % 450));
    }
  }
  for (let i = 0; i < fixture.repeats; i++) {
    metrics.step = 'trim ' + i;
    input('Timeline playhead', 0);
    await sleep(50);
    const changed = structuredClone(q);
    changed.clips[0].start = (12 + i) / 30;
    show(changed);
    await paint();
    await play('trimPlay');
    await play('readyPlay');
    show(q);
    await paint();
    await play('restorePlay');
  }
  for (const [name, patch] of Object.entries({
    gain: { volume: 0.6 },
    transform: { scale: 1.1 },
    move: { offset: 0.5 },
  })) {
    metrics.step = name;
    const changed = structuredClone(q);
    Object.assign(changed.clips[0], patch);
    show(changed);
    await paint();
    await play(name);
  }
  const overlay = { ...q, overlays: [{ ...q.clips[0], id: 'ov', offset: 1, end: 3, opacity: 0.5 }] };
  show(overlay);
  await paint();
  await play('overlay');
  const jobs = jobCount;
  show({ ...overlay, shooting: { fps: 30, version: 1, durationFrames: 9000, tracks: [] } });
  await sleep(100);
  await play('guideMetadata');
  if (jobs !== jobCount) throw Error('Guide metadata invalidated cache');
  if (fixture.direct && jobCount) throw Error('Unexpected render');
  metrics.summary = Object.fromEntries(
    Object.entries(samples).map(([k, v]) => {
      const values = v.slice().sort((a, b) => a - b);
      return [
        k,
        {
          n: v.length,
          median: values[Math.floor(v.length / 2)],
          p95: v.length >= 20 ? values[Math.ceil(0.95 * v.length) - 1] : null,
        },
      ];
    }),
  );
  metrics.done = true;
}
measure().catch((e) => {
  metrics.error = String(e) + ' at ' + metrics.step;
});
