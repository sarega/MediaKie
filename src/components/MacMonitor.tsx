import React, { useLayoutEffect, useRef } from 'react';
import { macMonitor } from '../models/macMonitor';
import { AdaptiveQualityController, type ConcretePreviewQuality, type PreviewQuality } from '../models/previewQuality';
import { fpsRational } from '../models/timebase';
type Props = {
  guide?: boolean;
  meters?:(tracks:number[],master:number[])=>void;
  rendered?: boolean;
  fullscreen?: boolean;
  muted?: boolean;
  quality?: PreviewQuality;
  recipe: string;
  titles?: string;
  pictureDuration?: number;
  mixer?:{stems:string;controls:string};
  gains?: string;
  ratio: string;
  duration: number;
  fps: number;
  time: number;
  seekRevision?: number;
  scrubbing?: boolean;
  playing: boolean;
  tick: (n: number) => void;
  end: () => void;
  fail: (message: string) => void;
};

// Commands are ordered on one session. Only the latest session can affect the
// view, including when React cleans up an older monitor after opening a new one.
export function MacMonitor(props: Props) {
  const panel = useRef<HTMLDivElement>(null);
  const current = useRef(props);
  current.current = props;
  const sync = useRef<() => void>(() => {});
  useLayoutEffect(() => {
    const view = panel.current!;
    const call = macMonitor();
    const transportProbe = !!(window as any).transportTest;
    let closed = false,
      muted = false,
      playing = false,
      recipe = '',
      formatKey = '',
      structureKey = '',
      stylesJson = '',
      titlesJson = '',
      stems = '',controls = '',
      gains = '',
      position = -1,
      rect = '',
      timer = 0,
      stalled = 0;
    const adaptive = new AdaptiveQualityController();
    let activeQuality: ConcretePreviewQuality = 'full';
    let seekRevision = current.current.seekRevision;
    let pendingHold = false;
    let scrubbing = false;
    let tail = Promise.resolve();
    let preparing: AbortController | undefined;
    let opened = false,opening = false;
    let audioGeneration=0;
    let starting = false,
      epoch = 0,
      seekId = 0;
    const send = (op: string, data: Record<string, unknown> = {}) => {
      const generation = epoch, mixVersion=audioGeneration,
        request = op === 'seek' ? ++seekId : seekId;
      tail = tail
        .then(async () => {
          if ((op==='mix'&&mixVersion!==audioGeneration)||closed || generation !== epoch || ((op === 'seek' || op === 'status') && request !== seekId)) return;
          if (op==='restem'&&mixVersion!==audioGeneration)return;
          if ((op==='open'||op==='restem')&&(data.stems as any[])?.length){
              preparing=new AbortController();
              try {
                const response=await fetch('/api/desktop/retime',{method:'POST',headers:{'Content-Type':'application/json'},
                  body:JSON.stringify({entries:data.stems,mixer:true,slices:true}),signal:preparing.signal});
                if(!response.ok)throw Error(response.status===413?'Live audio exceeds the 512 MiB cache.':'Live audio source unavailable.');
                const {keys,slices}=await response.json();
                if(closed||generation!==epoch)return;
                (data.stems as any[]).forEach((stem,i)=>Object.assign(stem,{key:keys[i]},slices[i]));
              }catch(error){
                if(op==='restem'&&mixVersion!==audioGeneration)return;
                throw error;
              }finally{preparing=undefined;}
          }
          if(op==='restem'&&mixVersion!==audioGeneration)return;
          if(op==='open'){
            const hasMixerStems = Array.isArray(data.stems) && data.stems.length > 0;
            const changed = hasMixerStems ? [] : (data.clips as any[]).filter((c) => c.audible && c.style && (c.style.rate !== 1 || (c.style.pitch ?? 0) !== 0));
            if (changed.length) {
              if (opened) {
                await call('close');
                opened = false;
              }
              if (closed || generation !== epoch) return;
              preparing = new AbortController();
              view.textContent = 'Preparing audio…';
              try {
                const entries = changed.map((c) => ({
                  url: c.url,
                  start: c.start,
                  duration: c.duration,
                  rate: c.style.rate,
                  pitch: c.style.pitch ?? 0,
                }));
                const r = await fetch('/api/desktop/retime', {
                  method: 'POST',
                  signal: preparing.signal,
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ entries }),
                });
                if (!r.ok) throw Error('Audio preparation failed');
                const { keys } = await r.json();
                if (closed || generation !== epoch) return;
                changed.forEach((c, i) => {
                  c.retimed = keys[i];
                });
              } finally {
                preparing = undefined;
                view.textContent = '';
              }
            }
            opened = true;
          }
          const probe = (current.current.guide && (window as any).guides) || (transportProbe && (window as any).gapFrameTest);
          if (probe && (op === 'open' || op === 'status')) data.fixture = true;
          if (probe && op === 'status' && (window as any).overlappingGuides) {
            const tiles = view.parentElement?.querySelector<HTMLElement>('[data-guide-tiles]')?.dataset.guideTiles;
            if (tiles) data.guideProbeTiles = Number(tiles);
          }
          if(op==='status'&&current.current.meters)data.meters=true;
          const state = await call(op, data);
          if(op==='open'&&generation===epoch)opening=false;
          if((window as any).audioEditTest&&(op==='open'||op==='restem')){
            view.dataset[op]=String(Number(view.dataset[op]||0)+1);
          }
          if (closed || generation !== epoch || request !== seekId) return;
          if (op === 'pause' && data.hold) pendingHold = false;
          if (op === 'pause' && data.hold && !current.current.playing) {
            if (state.time >= 0) {
              // Keep the frame already on the native surface when pausing.
              // Seeking back to the previously polled time discards that frame.
              position = Math.min(current.current.duration, state.time);
              current.current.tick(position);
            } else {
              position = -1;
              sync.current();
            }
          }
          if(state.strips&&state.peaks)current.current.meters?.(state.strips,state.peaks);
          if (state.peaks) view.dataset.peaks=JSON.stringify(state.peaks);
          if (probe && op === 'status') view.dataset.muted = String(state.muted);
          // A cached drag frame is already on the native layer when seek
          // returns. Its sample time does not need a second IPC round trip.
          if ((op === 'status' || (op === 'seek' && data.scrubbing)) && state.pts >= 0 && view.isConnected) {
            if (current.current.quality === 'auto' && playing && typeof (state as any).gpuFrameMs === 'number' && (state as any).gpuFrameMs > 0) {
              const nextQ = adaptive.observe((state as any).gpuFrameMs, current.current.fps);
              if (nextQ !== activeQuality) {
                activeQuality = nextQ;
                sync.current();
              }
            }
            if (transportProbe) {
              view.dataset.clock = String(state.time);
              view.dataset.observedAt = String(performance.now());
            }
            if (probe && state.rgb && state.label !== undefined && state.label >= 0) {
              view.dataset.sample = JSON.stringify([state.time, state.pts, ...state.rgb]);
              if(state.grid) view.dataset.tileSample = JSON.stringify([state.time,state.pts,...state.grid]);
            }
            view.dataset.pts = String(state.pts);
            if (state.profile) view.dataset.profile = JSON.stringify(state.profile);
          }
          if (closed || op !== 'status' || !playing || !current.current.playing) return;
          if (state.time < 0 || state.time === position) {
            if (!stalled) stalled = performance.now();
            if (performance.now() - stalled > 3000) throw Error('Native playback stalled');
            return;
          }
          stalled = 0;
          if (state.pts > 0 || current.current.guide) starting = false;
          const p = current.current;
          position = Math.min(p.duration, state.time);
          if (position >= p.duration - 0.001) {
            position = p.duration;
            p.end();
          }
          p.tick(position);
        })
        .catch((error) => {
          const rawMessage = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
          if (error?.name === 'AbortError' || rawMessage === 'Superseded monitor') return;
          if (!closed && generation === epoch) {
            const detail = rawMessage.startsWith('Live audio ')
              ? rawMessage
              : rawMessage
                ? `AVFoundation: ${rawMessage}.`
                : 'AVFoundation unavailable.';
            current.current.fail(detail);
          }
        });
    };
    const layout = () => {
      const anchor = current.current.guide ? view.parentElement?.querySelector<HTMLElement>('[data-native-guide]') ?? view : view;
      const bounds = anchor.getBoundingClientRect();
      const container = anchor.parentElement?.parentElement?.getBoundingClientRect();
      const [a, b] = current.current.ratio.split(':').map(Number);
      const w = Math.min(bounds.width, (bounds.height * a) / b),
        h = (w * b) / a;
      const x = bounds.left + (bounds.width - w) / 2,
        y = bounds.top + (bounds.height - h) / 2;
      const visible =
        !document.hidden &&
        w > 0 &&
        h > 0 &&
        x >= 0 &&
        y >= 0 &&
        x + w <= innerWidth + 1 &&
        y + h <= innerHeight + 1 &&
        (!current.current.guide || (container && y >= container.top && y+h <= container.bottom && x >= container.left && x+w <= container.right)) &&
        anchor === document.elementFromPoint(x + w / 2, y + h / 2) &&
        !document.querySelector('[role="dialog"][aria-modal="true"]') &&
        !Array.from(document.querySelectorAll('[data-monitor-popup]:not(.hidden)')).some(menu => {
          // WebKit retains a layout rectangle for the contents of a closed
          // details element. Also ignore popups underneath the fullscreen panel.
          if (menu.closest('details:not([open]), [hidden]')) return false;
          const box = menu.getBoundingClientRect();
          const left = Math.max(x, box.left);
          const right = Math.min(x + w, box.right);
          const top = Math.max(y, box.top);
          const bottom = Math.min(y + h, box.bottom);
          if (right <= left || bottom <= top) return false;
          const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
          return hit !== null && menu.contains(hit);
        });
      const frame = { x, y, w: visible ? w : 0, h: visible ? h : 0, viewport: innerWidth, viewportHeight: innerHeight };
      const key = JSON.stringify(frame);
      if (rect !== key) {
        rect = key;
        view.dataset.rect = key;
        send('rect', frame);
      }
    };
    sync.current = () => {
      const p = current.current;
      const explicitSeek = seekRevision !== p.seekRevision;
      seekRevision = p.seekRevision;
      const nextTitles = p.titles ?? '[]';
      const desiredQuality: ConcretePreviewQuality =
        p.quality === 'half' || p.quality === 'quarter' || p.quality === 'full'
          ? p.quality
          : activeQuality;
      const reopenAudio = !!stems !== !!p.mixer || (opening && stems !== (p.mixer?.stems ?? ''));
      const format = [p.pictureDuration, p.fps, p.ratio, desiredQuality].join('/');
      // A moving playhead does not change the picture recipe. Avoid parsing
      // and serializing every clip and style on each pointer event.
      const unchanged = !reopenAudio && recipe === p.recipe && formatKey === format && titlesJson === nextTitles;
      const parsedClips = unchanged ? [] : JSON.parse(p.recipe || '[]');
      const isComposited = (parsedClips.length > 0 && 'style' in parsedClips[0]) || nextTitles !== '[]';
      const nextStructure = unchanged ? structureKey : isComposited
        ? JSON.stringify({
            clips: parsedClips.map((c: any) => ({
              url: c.url, start: c.start, duration: c.duration, offset: c.offset, audible: c.audible,
              rate: c.style?.rate, image: c.style?.image, audio: c.style?.audio,
              guide: c.style?.guide, guideTile: c.style?.guideTile, guideTiles: c.style?.guideTiles,
              fps: c.style?.fps, ratio: c.style?.ratio, z: c.style?.z,
            })),
            pictureDuration: p.pictureDuration ?? 0,
            fps: p.fps,
            ratio: p.ratio,
            quality: desiredQuality,
          })
        : p.recipe + `|fps:${p.fps}|q:${desiredQuality}`;
      const nextStyles = unchanged ? stylesJson : isComposited ? JSON.stringify(parsedClips.map((c: any) => c.style)) : '';
      recipe = p.recipe;
      formatKey = format;
      if (nextStructure !== structureKey || reopenAudio) {
        const rational = fpsRational(p.fps);
        preparing?.abort();
        epoch++;
        opening=true;
        structureKey = nextStructure;
        stylesJson = nextStyles;
        titlesJson = nextTitles;
        pendingHold = false;
        playing = false;
        position = -1;
        rect = '';
        stalled = 0;
        muted = false;
        gains = p.gains ?? '';
        const clips = parsedClips;
        if (gains) JSON.parse(gains).forEach((gain:number,i:number)=>{clips[i].style.gain=gain;});
        stems=p.mixer?.stems??'';
        controls=p.mixer?.controls??'';
        const titles = nextTitles !== '[]' ? JSON.parse(nextTitles) : undefined;
        send('open', {
          clips,
          ...(titles ? { titles } : {}),
          ...(p.pictureDuration ? { pictureDuration: p.pictureDuration } : {}),
          fps: p.fps,
          fpsNum: rational.num,
          fpsDen: rational.den,
          ratio: p.ratio,
          quality: desiredQuality,
          ...(stems ? { stems: JSON.parse(stems), controls: JSON.parse(controls), timelineDuration: p.duration } : {}),
        });
      } else {
        if (isComposited && (nextStyles !== stylesJson || nextTitles !== titlesJson)) {
          stylesJson = nextStyles;
          titlesJson = nextTitles;
          send('style', {
            ...(parsedClips.length ? { styles: parsedClips.map((c: any) => c.style) } : {}),
            titles: JSON.parse(nextTitles),
          });
        }
        if(p.mixer&&stems!==p.mixer.stems){
          // Replace the sound edit list without reopening the picture, seeking
          // AVPlayer or canceling an in-flight transport command.
          preparing?.abort();
          audioGeneration++;
          stems=p.mixer.stems;
          controls=p.mixer.controls;
          send('restem',{stems:JSON.parse(stems),controls:JSON.parse(controls),timelineDuration:p.duration});
        } else if(p.mixer&&controls!==p.mixer.controls&&stems!=='[]'){
          controls=p.mixer.controls;
          send('mix',{controls:JSON.parse(controls)});
        } else if (p.gains && p.gains !== gains) {
          gains = p.gains;
          send('gains', {values:JSON.parse(gains)});
        }
      }
      if (muted !== !!p.muted) {
        muted = !!p.muted;
        send('mute', { muted });
      }
      if ((!p.playing||explicitSeek) && playing) {
        const hold = !p.guide && !explicitSeek && p.time === position;
        if (hold) ++seekId;
        pendingHold = hold;
        send('pause', { hold });
        playing = false;
        if (hold) delete view.dataset.pts;
        else position = -1;
      }
      const dragging = !!p.scrubbing && !p.playing;
      // The final request must reach AVPlayer even when release and the last
      // preview have the same timestamp. The latter can be a RAM thumbnail.
      if (position < 0 || (!playing && (position !== p.time || (scrubbing && !dragging) || (explicitSeek && pendingHold)))) {
        pendingHold = false;
        delete view.dataset.pts;
        position = p.time;
        scrubbing = dragging;
        send('seek', { time: Math.min(p.time, Math.max(0, p.duration - 1 / p.fps)), scrubbing });
      }
      layout();
      if (p.playing && !playing) {
        stalled = 0;
        playing = true;
        starting = true;
        send('play');
        // A paused monitor may be waiting for its next 32 ms poll.
        // Start observing immediately after the ordered play command.
        if (timer) {
          clearTimeout(timer);
          timer = 0;
          void poll();
        }
      }
    };
    const poll = async () => {
      timer = 0;
      if (closed) return;
      layout();
      // A completed proxy is presented independently by AVPlayerLayer. After
      // startup, poll the playback clock at transport frequency rather than
      // copying decoded pixels and updating React for every native status.
      const frameProbe = transportProbe || !!(window as any).previewFullscreenTest || !!(window as any).mkFrameProbe;
      const clockOnly = !!(current.current.rendered || current.current.fullscreen) && playing && !starting && !frameProbe;
      if (view.dataset.clockOnly !== String(clockOnly)) view.dataset.clockOnly = String(clockOnly);
      if (playing || !view.dataset.pts || transportProbe) send('status', clockOnly ? { clockOnly: true } : {});
      await tail;
      // The isolated audio benchmark samples peaks more frequently than video PTS.
      const peakProbe = frameProbe && (window as any).samplingMixPeaks;
      if (!closed) timer = window.setTimeout(poll, peakProbe ? 5 : clockOnly ? 100 : playing ? (starting ? 6 : 24) : 32);
    };
    sync.current();
    void poll();
    return () => {
      closed = true;
      preparing?.abort();
      clearTimeout(timer);
      void call('close').catch(() => {});
    };
  }, []);
  useLayoutEffect(() => {
    sync.current();
  }, [props.recipe, props.gains, props.titles, props.quality, props.fps, props.pictureDuration, props.duration, props.mixer?.controls, props.mixer?.stems, props.playing, props.time, props.seekRevision, props.scrubbing, props.ratio, props.muted]);
  if (props.guide) return <div hidden ref={panel} data-testid="mac-guide-monitor" />;
  return <div ref={panel} data-testid="mac-monitor" className="h-full w-full bg-black" />;
}
