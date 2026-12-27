import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react';

type Drag = { pointer: number; x: number; raf: number | null; handle: HTMLElement };

// The ruler, handle and vertical line share one captured pointer. Read layout
// once per paint, but commit the release synchronously even between paints.
export function usePlayheadDrag(
  move: (x: number, dragging: boolean) => void,
  projectId: string,
  active: boolean,
  shooting: boolean,
) {
  const [scrubbing, setScrubbing] = useState(false);
  const drag = useRef<Drag | null>(null);
  const latest = useRef(move);
  latest.current = move;

  const release = (event?: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || (event && d.pointer !== event.pointerId)) return;
    drag.current = null;
    if (d.raf !== null) cancelAnimationFrame(d.raf);
    setScrubbing(false);
    if (d.handle.hasPointerCapture(d.pointer)) d.handle.releasePointerCapture(d.pointer);
    return d;
  };

  const finish = (event?: PointerEvent<HTMLElement>) => {
    const d = release(event);
    if (d) latest.current(event?.type === 'pointerup' ? event.clientX : d.x, false);
  };

  useLayoutEffect(() => {
    const blur = () => finish();
    window.addEventListener('blur', blur);
    setScrubbing(false);
    return () => {
      window.removeEventListener('blur', blur);
      const d = drag.current;
      drag.current = null;
      if (d?.raf != null) cancelAnimationFrame(d.raf);
      if (d?.handle.hasPointerCapture(d.pointer)) d.handle.releasePointerCapture(d.pointer);
    };
  }, [projectId, active, shooting]);

  const playheadEvents = {
    onPointerDown(event: PointerEvent<HTMLElement>) {
      if (drag.current || event.button !== 0 || (event.target as Element).closest('button')) return;
      event.preventDefault();
      event.stopPropagation();
      const handle = event.currentTarget;
      handle.setPointerCapture(event.pointerId);
      drag.current = { handle, pointer: event.pointerId, x: event.clientX, raf: null };
      setScrubbing(true);
      latest.current(event.clientX, true);
    },
    onPointerMove(event: PointerEvent<HTMLElement>) {
      const d = drag.current;
      if (!d || d.pointer !== event.pointerId || d.handle !== event.currentTarget) return;
      d.x = event.clientX;
      if (d.raf !== null) return;
      d.raf = requestAnimationFrame(() => {
        d.raf = null;
        if (drag.current === d) latest.current(d.x, true);
      });
    },
    onPointerUp: finish,
    onPointerCancel: finish,
    onLostPointerCapture: finish,
  };
  return { scrubbing, playheadEvents, finishPlayheadDrag: finish, cancelPlayheadDrag: release };
}
