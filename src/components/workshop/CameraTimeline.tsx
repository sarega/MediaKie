import { shortcutHint } from '../../models/shortcutCatalog';
import { ui } from '../../i18n';
import { nearestHandle } from './keyHandles';
import React, { useRef, useState, useEffect } from 'react';
import { ChartSpline, ChevronLeft, ChevronRight, DiamondMinus, DiamondPlus } from 'lucide-react';
import { cameraCurves, cameraPoints, clamp, type CameraCurve, type CameraShot } from '../../models/cameraLab';

import { MotionGraph } from './MotionGraph';
import type { CameraChannel } from '../../models/cameraMotion';
interface Props {
  plan?: boolean;
  addKeys: readonly string[];
  graph: boolean;
  setGraph: (show: boolean) => void;
  setValue: (at: number, field: CameraChannel, value: number) => void;
  shot: CameraShot;
  frame: number;
  index: number;
  seek: (frame: number) => void;
  add: (at: number) => void;
  remove: (at: number) => void;
  move: (at: number, to: number) => void;
  setCurve: (at: number, curve: CameraCurve) => void;
}

export function CameraTimeline({ plan, addKeys, graph, setGraph, shot, frame, index, seek, add, remove, move, setCurve, setValue }: Props) {
  const rail = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; from?: number; at: number; offset: number }>(null);
  const [ghost, showGhost] = useState<{ from: number; to: number }>(null);
  const points = cameraPoints(shot);
  const end = shot.frameCount - 1;
  const next = points.findIndex((p) => p.frame > frame);
  const segment = next < 0 ? points.length - 2 : next - 1;
  const current = points[segment];
  const onKey = current.frame === frame || frame === end;
  const canDelete = onKey && frame !== 0 && frame !== end;
  const insertAt = onKey ? Math.floor((current.frame + points[segment + 1].frame) / 2) : frame;
  const previous = frame === end ? current : points[segment - Number(onKey)];
  const occupied = (f: number) => points.some((p) => p.frame === f);
  const pos = (n: number) => (n / end) * 100 + '%';
  const handle = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    const rect = rail.current.getBoundingClientRect();
    const value = Math.round(((e.clientX - rect.left - d.offset) / rect.width) * end);
    if (d.from == null) {
      d.at = clamp(value, 0, end);
      seek(d.at);
    } else {
      d.at = clamp(value, 1, end - 1);
      showGhost(d.at === d.from ? null : { from: d.from, to: d.at });
    }
  };
  function clear() {
    drag.current = null;
    showGhost(null);
  }
  useEffect(clear, [shot.id]);
  function jump(at: number) {
    seek(at);
    rail.current?.focus({ preventScroll: true });
  }
  const tickCount = Math.min(end, 4);
  return (
    <section id="lab-keys" className="lab-time" data-testid="camera-timeline" aria-label={ui('Shot keyframes')}>
      <div className="time-tools">
        <b>
          {plan ? ui('Camera') : ui('Keyframes')} <small>· {String(index + 1).padStart(2, '0')}</small>
        </b>
        <label className={'time-readout' + (onKey ? ' keyed' : '')}>
          F
          <input
            type="number"
            onFocus={() => seek(frame)}
            aria-label={ui('Frame in shot')}
            min={0}
            max={end}
            step={1}
            key={ghost?.to ?? frame}
            defaultValue={ghost?.to ?? frame}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
              if (e.key === 'Escape') {
                e.currentTarget.value = String(frame);
                e.currentTarget.blur();
              }
            }}
            onBlur={(e) => {
              const n = e.target.valueAsNumber;
              e.target.value = String(frame);
              if (Number.isFinite(n)) seek(clamp(Math.round(n), 0, end));
            }}
          />
        </label>
        <button
          type="button"
          aria-label={ui('Previous keyframe')}
          title={ui('Previous keyframe')}
          disabled={!previous}
          onClick={() => jump(previous.frame)}
        >
          <ChevronLeft size={17} />
        </button>
        <button
          type="button"
          className="key-insert"
          data-testid="camera-key-add"
          disabled={occupied(insertAt)}
          aria-label={onKey ? ui('Insert midpoint key') : ui('Add keyframe')}
          {...shortcutHint(onKey?[]:addKeys,onKey?ui('Insert midpoint key'):ui('Add keyframe'))}
          onClick={() => {
            add(insertAt);
            jump(insertAt);
          }}
        >
          <DiamondPlus size={16} />
          <span>{onKey ? ui('Add midpoint') : ui('Add key')}</span>
        </button>
        <button
          type="button"
          data-testid="camera-key-delete"
          aria-label={ui('Delete keyframe')}
          title={ui('Delete keyframe')}
          disabled={!canDelete}
          onClick={() => remove(frame)}
        >
          <DiamondMinus size={17} />
        </button>
        <button
          type="button"
          aria-label={ui('Next keyframe')}
          title={ui('Next keyframe')}
          disabled={next < 0}
          onClick={() => jump(points[next].frame)}
        >
          <ChevronRight size={17} />
        </button>
        <span className="grow" />
        <small className="time-help">
          {canDelete ? ui('Drag a diamond to retime') : shortcutHint(addKeys,ui('Add keyframe')).title}
        </small>
        <select
          aria-label={ui('Keyframe easing')}
          title={ui('Easing to next key')}
          value={current.key.curve ?? shot.smooth}
          onChange={(e) => setCurve(current.frame, e.currentTarget.value as CameraCurve)}
        >
          {Object.entries(cameraCurves).map(([id, name]) => (
            <option key={id} value={id}>
              {ui(name)}
            </option>
          ))}
        </select>
        <button
          type="button"
          aria-expanded={graph}
          title={ui('Motion curves')}
          aria-label={ui('Motion curves')}
          data-testid="camera-graph-toggle"
          onClick={() => setGraph(!graph)}
        >
          <ChartSpline size={17} />
          <span className="graph-name">{ui('Curves')}</span>
        </button>
      </div>
      {graph && <MotionGraph shot={shot} frame={frame} seek={seek} setValue={setValue} />}
      <div
        className="time-rail"
        ref={rail}
        data-testid="camera-rail"
        tabIndex={0}
        role="group"
        aria-label={ui('Keyframe ruler')}
        aria-keyshortcuts={shortcutHint([...addKeys,'Delete','Backspace','Alt+ArrowLeft','Alt+ArrowRight'],'')['aria-keyshortcuts']}
        onPointerDown={(e) => {
          if (e.button !== 0 || drag.current) return;
          const target = nearestHandle(e, '[data-point]');
          const at = target ? +target.dataset.point : undefined;
          const rect = rail.current.getBoundingClientRect();
          const offset = target ? e.clientX - rect.left - (rect.width * at) / end : 0;
          e.preventDefault();
          if (target) {
            target.focus({ preventScroll: true });
            seek(at);
            if (at === 0 || at === end) return;
          } else rail.current.focus({ preventScroll: true });
          rail.current.setPointerCapture(e.pointerId);
          drag.current = { id: e.pointerId, from: at, at: at ?? frame, offset };
          if (!target) handle(e);
        }}
        onPointerMove={handle}
        onPointerUp={(e) => {
          const d = drag.current;
          if (!d || e.pointerId !== d.id) return;
          if (d.from != null && !occupied(d.at)) {
            move(d.from, d.at);
            rail.current.focus({ preventScroll: true });
          }
          clear();
        }}
        onPointerCancel={clear}
        onLostPointerCapture={clear}
        onKeyDown={(e) => {
          const target = (e.target as HTMLElement).dataset.point;
          const at = target != null ? Number(target) : frame;
          if (e.key === 'Escape') {
            clear();
            return;
          }
          if (e.key === 'Home' || e.key === 'End') jump(e.key === 'Home' ? 0 : end);
          else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            const to = clamp(at + (e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 10 : 1), 0, end);
            if (e.altKey && at > 0 && at < end && occupied(at) && !occupied(to)) {
              move(at, to);
              rail.current.focus({ preventScroll: true });
            } else if (!e.altKey) jump(to);
          } else if (e.key === 'Delete' || e.key === 'Backspace') {
            if (at > 0 && at < end && occupied(at)) {
              remove(at);
              rail.current.focus({ preventScroll: true });
            }
          } else return;
          e.preventDefault();
        }}
      >
        <div className="time-base" />
        <div
          className="time-span"
          style={{ left: pos(current.frame), width: pos(points[segment + 1].frame - current.frame) }}
        />
        {Array.from({ length: tickCount + 1 }, (_, i) => Math.round((end * i) / tickCount)).map((n) => (
          <small key={n} style={{ left: pos(n) }}>
            {n}
          </small>
        ))}
        <span className="time-head" style={{ left: pos(frame) }} />
        {points.map(({ frame: n }) => (
          <button
            type="button"
            key={n}
            data-point={n}
            aria-pressed={frame === n}
            aria-label={ui('Keyframe F') + n}
            title={'F' + n + (n && n !== end ? ' · Alt + ← / →' : '')}
            style={{ left: pos(n) }}
            onClick={(e) => {
              if (e.detail === 0) seek(n);
            }}
          >
            <i />
          </button>
        ))}
        {ghost && (
          <span
            className={'time-ghost' + (occupied(ghost.to) ? ' collision' : '')}
            style={{ left: pos(ghost.to) }}
          />
        )}
      </div>
    </section>
  );
}
