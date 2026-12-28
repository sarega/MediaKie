import {frameStyle} from '../models/geometry';
import {valueAt} from '../models/automation';
import React, { useLayoutEffect, useRef } from 'react';
import { clipFlipTransform, clipOpacityAt, clipTransformAt } from '../models/sequence';
import { clipColorCssFilter } from '../models/colorPresets';
import { cancelMediaScrub, seekPreviewMedia } from '../models/scrubMedia';
import type { PlaybackLayer } from '../models/directPlayback';

type Props = {
  layers: PlaybackLayer[];
  ratio: string;
  duration: number;
  fps: number;
  time: number;
  playing: boolean;
  seekRevision?:number;
  scrubbing?: boolean;
  tick: (time: number) => void;
  end: () => void;
  fail: (message: string) => void;
};
type Slot = { el: HTMLMediaElement | HTMLImageElement; url: string; active: boolean; pending: boolean; target: number };
function smooth(t: number) {
  const v = Math.min(1, Math.max(0, t));
  return v * v * (3 - 2 * v);
}
function dispose(slot: Slot) {
  const el = slot.el;
  el.onerror = null;
  if (el instanceof HTMLMediaElement) el.onloadedmetadata = null;
  if (el instanceof HTMLMediaElement) {
    cancelMediaScrub(el);
    el.pause();
    el.removeAttribute('src');
    el.load();
  }
  el.remove();
}

// Keep decoded sources in the WebView's media pipeline. Only visible items and
// a small pre-roll window use a decoder. No frame pixels cross IPC.
export function DirectMonitor(props: Props) {
  const container = useRef<HTMLDivElement>(null);
  const pool = useRef(new Map<string, Slot>());
  const latest = useRef(props);
  latest.current = props;
  const clock = useRef(props.time);
  const [w, h] = props.ratio.split(':').map(Number);
  useLayoutEffect(() => {
    const parent = container.current!.parentElement!;
    const resize = () => {
      const width = Math.min(parent.clientWidth, (parent.clientHeight * w) / h);
      container.current!.style.width = width + 'px';
      container.current!.style.height = (width * h) / w + 'px';
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(parent);
    return () => observer.disconnect();
  }, [w, h]);
  useLayoutEffect(
    () => () => {
      for (const slot of pool.current.values()) dispose(slot);
      pool.current.clear();
    },
    [],
  );
  function draw(t: number, running: boolean, force = false) {
    const { layers, fps, duration } = latest.current;
    const pos = t >= duration ? Math.max(0, duration - 1 / fps) : t;
    const active = layers.filter((l) => pos >= l.at - 1e-6 && pos < l.end - 1e-6);
    const next = layers
      .filter((l) => l.at > pos + 1e-6 && l.at <= pos + 1.5)
      .sort((a, b) => a.at - b.at)
      .slice(0, 3);
    const visible = new Set([...active, ...next].map((l) => l.id));
    let retained = 0;
    for (const [id, slot] of pool.current)
      if (!visible.has(id)) {
        if (retained++ < 2 && !latest.current.playing) {
          slot.active = false;
          slot.el.style.visibility = 'hidden';
          if (slot.el instanceof HTMLMediaElement) {
            cancelMediaScrub(slot.el);
            slot.el.pause();
          }
        } else {
          dispose(slot);
          pool.current.delete(id);
        }
      }
    let master: number | undefined;
    let buffering = false;
    for (const l of [...active, ...next]) {
      const { source, clip } = l;
      let slot = pool.current.get(l.id);
      if (!slot || slot.url !== source.url) {
        if (slot) dispose(slot);
        const el = document.createElement(
          source.kind === 'image' ? 'img' : source.kind === 'audio' ? 'audio' : 'video',
        );
        slot = { el, url: source.url, active: false, pending: false, target: 0 };
        pool.current.set(l.id, slot);
        if (el instanceof HTMLMediaElement) {
          el.preload = 'auto';
          el.onloadedmetadata = () => {
            if (!slot || slot.target <= 0) return;
            if (latest.current.playing) el.currentTime = slot.target;
            else seekPreviewMedia(el, slot.target, !!latest.current.scrubbing);
          };
          if (el instanceof HTMLVideoElement) el.playsInline = true;
        }
        el.style.cssText =
          'position:absolute;inset:0;width:100%;height:100%;object-fit:contain;will-change:transform,opacity';
        el.onerror = () => {
          if (pool.current.get(l.id) === slot) latest.current.fail('Source decode failed');
        };
        el.src = source.url;
        container.current!.append(el);
      }
      const { el } = slot;
      const on = active.includes(l);
      const rel = Math.max(0, pos - l.at),
        span = l.end - l.at,
        speed = clip.speed ?? 1;
      const fade = clipOpacityAt(clip, rel, span);
      const inMix = l.incoming ? Math.min(1, rel / l.incoming) : 1;
      const outMix = l.outgoing ? Math.min(1, (span - rel) / l.outgoing) : 1;
      if (el instanceof HTMLMediaElement) {
        // Seek slightly inside the frame to avoid WebKit rounding down at exact PTS.
        const target = Math.min(
          clip.end - 0.000001,
          clip.start + rel * speed + (running || (!rel && !clip.start) ? 0 : 0.003),
        );
        slot.target = target;
        if (el.playbackRate !== speed) el.playbackRate = speed;
        const gain = Math.min(1, Math.max(0, l.volume * fade * inMix * outMix));
        if (el.volume !== gain) el.volume = gain;
        if (el.muted !== (!on || !l.volume)) el.muted = !on || !l.volume;
        if (el.readyState === 0) {
          /* loadedmetadata applies the latest target */
        } else if (force || !running || !slot.active) {
          if (!running) seekPreviewMedia(el, target, !!latest.current.scrubbing);
          else {
            cancelMediaScrub(el);
            if (Math.abs(el.currentTime - target) > 0.012) el.currentTime = target;
          }
        } else if (on && !el.seeking && Math.abs(el.currentTime - target) > Math.max(0.075, (2 * speed) / fps)) {
          el.currentTime = target;
        }
        if (on && running) {
          if ((el.readyState < 2 || el.seeking) && !el.ended) buffering = true;
          if (!slot.pending && el.paused && !el.ended) {
            slot.pending = true;
            el.play()
              .catch((e) => {
                if (e.name !== 'AbortError' && pool.current.get(l.id) === slot && latest.current.playing)
                  latest.current.fail('Playback unavailable');
              })
              .finally(() => {
                slot!.pending = false;
              });
          }
          if (
            !el.seeking &&
            !el.paused &&
            !el.ended &&
            el.readyState >= 2 &&
            (master === undefined || source.kind === 'audio')
          )
            master = l.at + (el.currentTime - clip.start) / speed;
        } else if (!el.paused) el.pause();
      }
      slot.active = on;
      el.style.visibility = on ? 'visible' : 'hidden';
      if (!on || source.kind === 'audio') continue;
      const type = clip.transitionIn?.type;
      const incoming = type === 'fadeblack' ? inMix * smooth(inMix / 0.8) : type === 'wipeleft' ? 1 : inMix;
      const outgoing = l.outType === 'fadeblack' ? outMix * smooth((outMix - 0.8) / 0.2) : 1;
      el.style.zIndex = String(10 + l.z * 2 + (inMix < 1 ? 1 : 0));
      el.style.opacity = String(fade * incoming * outgoing * (clip.visualKeys?.opacity||clip.opacity!==undefined?valueAt(clip,'opacity',rel):l.opacity));
      el.style.clipPath = type === 'wipeleft' ? 'inset(0 0 0 ' + (1 - inMix) * 100 + '%)' : '';
      el.style.filter = clipColorCssFilter(clip.color) ?? '';
      const transform = clipTransformAt(clip, rel, span);
      Object.assign(el.style,frameStyle({
        ...clip,
        ...transform,
        scale: (transform.scale ?? clip.scale ?? 1) * (l.autoScale ?? 1),
      },rel));
      el.dataset.testid = l.z === 0 ? 'direct-player' : 'direct-overlay';
    }
    return buffering && master === undefined ? clock.current : master;
  }
  useLayoutEffect(() => {
    if (!props.playing) {
      clock.current = props.time;
      draw(props.time, false, true);
    }
  }, [props.time, props.layers, props.playing, props.scrubbing]);
  useLayoutEffect(() => {
    if (!props.playing) return;
    let last = performance.now(),
      reported = last,
      raf = 0;
    clock.current = props.time;
    draw(clock.current, true, true);
    const advance = (stamp: number) => {
      const p = latest.current;
      let next = Math.min(p.duration, clock.current + Math.max(0, stamp - last) / 1000);
      last = stamp;
      const media = draw(next, true);
      if (media !== undefined && Math.abs(media - next) < 0.06) next = Math.max(clock.current, media);
      clock.current = next;
      if (next >= p.duration) {
        p.tick(p.duration);
        p.end();
        return;
      }
      if (stamp - reported >= 33) {
        p.tick(next);
        reported = stamp;
      }
      raf = requestAnimationFrame(advance);
    };
    raf = requestAnimationFrame(advance);
    return () => cancelAnimationFrame(raf);
  }, [props.playing, props.layers, props.seekRevision]);
  return <div ref={container} data-testid="direct-monitor" className="relative overflow-hidden bg-black" />;
}
