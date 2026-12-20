import React, { useLayoutEffect, useRef } from 'react';
import { macMonitor } from '../models/macMonitor';
type Props = {
  recipe: string;
  ratio: string;
  duration: number;
  fps: number;
  time: number;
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
    let closed = false,
      playing = false,
      recipe = '',
      position = -1,
      rect = '',
      timer = 0,
      stalled = 0;
    let tail = Promise.resolve();
    let starting = false,
      epoch = 0,
      seekId = 0;
    const send = (op: string, data = {}) => {
      const generation = epoch,
        request = op === 'seek' ? ++seekId : seekId;
      tail = tail
        .then(async () => {
          if (closed || generation !== epoch || ((op === 'seek' || op === 'status') && request !== seekId)) return;
          const state = await call(op, data);
          if (closed || generation !== epoch || request !== seekId) return;
          if (op === 'status' && state.pts >= 0 && view.isConnected) view.dataset.pts = String(state.pts);
          if (closed || op !== 'status' || !playing || !current.current.playing) return;
          if (state.time < 0 || state.time === position) {
            if (!stalled) stalled = performance.now();
            if (performance.now() - stalled > 3000) throw Error('Native playback stalled');
            return;
          }
          stalled = 0;
          if (state.pts > 0) starting = false;
          const p = current.current;
          position = Math.min(p.duration, state.time);
          if (position >= p.duration - 0.001) {
            position = p.duration;
            p.end();
          }
          p.tick(position);
        })
        .catch(() => {
          if (!closed && generation === epoch) current.current.fail('AVFoundation unavailable');
        });
    };
    const layout = () => {
      const bounds = view.getBoundingClientRect();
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
        view === document.elementFromPoint(x + w / 2, y + h / 2) &&
        !document.querySelector('[role="dialog"][aria-modal="true"]');
      const frame = { x, y, w: visible ? w : 0, h: visible ? h : 0, viewport: innerWidth };
      const key = JSON.stringify(frame);
      if (rect !== key) {
        rect = key;
        send('rect', frame);
      }
    };
    sync.current = () => {
      const p = current.current;
      if (p.recipe !== recipe) {
        epoch++;
        recipe = p.recipe;
        playing = false;
        position = -1;
        rect = '';
        stalled = 0;
        send('open', { clips: JSON.parse(recipe) });
      }
      if (!p.playing && playing) {
        send('pause');
        playing = false;
        position = -1;
      }
      if (position < 0 || (!playing && position !== p.time)) {
        delete view.dataset.pts;
        position = p.time;
        send('seek', { time: Math.min(p.time, Math.max(0, p.duration - 1 / p.fps)) });
      }
      layout();
      if (p.playing && !playing) {
        stalled = 0;
        playing = true;
        starting = true;
        send('play');
      }
    };
    const poll = async () => {
      if (closed) return;
      layout();
      if (playing || !view.dataset.pts) send('status');
      await tail;
      if (!closed) timer = window.setTimeout(poll, playing ? (starting ? 6 : 24) : 32);
    };
    sync.current();
    void poll();
    return () => {
      closed = true;
      clearTimeout(timer);
      void call('close').catch(() => {});
    };
  }, []);
  useLayoutEffect(() => {
    sync.current();
  }, [props.recipe, props.playing, props.time, props.ratio]);
  return <div ref={panel} data-testid="mac-monitor" className="h-full w-full bg-black" />;
}
