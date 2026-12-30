import { nearestHandle } from './keyHandles';
import React, { useEffect, useMemo, useState } from 'react';
import { ui } from '../../i18n';
import { cameraPoints, clamp, round, solveKey, type CameraShot } from '../../models/cameraLab';
import { cameraChannels, cameraSegment, channelLocked, type CameraChannel } from '../../models/cameraMotion';

interface Props {
  shot: CameraShot;
  frame: number;
  seek: (at: number) => void;
  setValue: (at: number, field: CameraChannel, value: number) => void;
}

// Include every key, even for a one-frame cut in a long shot. Hold jumps
// vertically at the key. Other segments use the same evaluator as the bake.
function plot(shot: CameraShot, field: CameraChannel) {
  const last = shot.frameCount - 1;
  const dots = cameraPoints(shot).map(({ frame, key }) => ({
    at: frame,
    value: solveKey(shot, key)[field] ?? 0,
    curve: key.curve ?? shot.smooth,
  }));
  const samples = [dots[0]];
  for (let i = 1; i < dots.length; i++) {
    const a = dots[i - 1],
      b = dots[i];
    if (a.curve === 'hold') samples.push({ ...a, at: b.at });
    else if (a.curve !== 'linear') {
      const steps = Math.max(4, Math.ceil(((b.at - a.at) / last) * 160));
      for (let j = 1; j < steps; j++) {
        const at = a.at + ((b.at - a.at) * j) / steps;
        samples.push({ ...a, at, value: cameraSegment(shot, at / last).get(field) });
      }
    }
    samples.push(b);
  }
  const { unit } = cameraChannels[field];
  const min = Math.min(...dots.map((p) => p.value)),
    max = Math.max(...dots.map((p) => p.value));
  const span = Math.max((max - min) * 1.5, unit === '°' ? 24 : unit === 'mm' ? 30 : unit === 'ƒ' ? 4 : 2);
  return { dots, samples, span, top: (min + max + span) / 2 };
}

type Drag = {
  pointer: number;
  at: number;
  y: number;
  value: number;
  height: number;
  span: number;
  top: number;
};

export function MotionGraph({ shot, frame, seek, setValue }: Props) {
  const [channel, choose] = useState<CameraChannel>('pan');
  const field = shot.aimLock && (channel === 'pan' || channel === 'tilt') ? 'pedestal' : channel;
  const [drag, setDrag] = useState<Drag>(null);
  useEffect(() => setDrag(null), [shot.id]);
  const graph = useMemo(() => plot(shot, field), [shot, field]);
  const { top, span } = drag ?? graph;
  const last = shot.frameCount - 1;
  const { min, max, step, label, unit } = cameraChannels[field];
  const current = cameraSegment(shot, frame / last).get(field);
  const format = (value: number) => (unit === 'ƒ' ? 'ƒ/' + round(value, 1) : round(value, 2) + unit);
  const y = (v: number) => clamp(((top - v) / span) * 100, 0, 100);
  const path = graph.samples
    .map((p) => round((p.at / last) * 1000, 3) + ',' + round(y(p.value), 3))
    .join(' ');
  const hint = channelLocked(shot, frame, field)
    ? ui('Linked to the first key by the camera rig')
    : ui('Drag a dot vertically · ↑ / ↓');
  return (
    <div className="motion-graph" data-testid="motion-graph">
      <div className="graph-tools">
        <select
          aria-label={ui('Graph channel')}
          value={field}
          disabled={!!drag}
          onChange={(e) => choose(e.currentTarget.value as CameraChannel)}
        >
          {Object.entries(cameraChannels).map(([key, option]) => (
            <option key={key} value={key} disabled={!!shot.aimLock && (key === 'pan' || key === 'tilt')}>
              {ui(option.label)}
            </option>
          ))}
        </select>
        <output>{format(current)}</output>
        <small>{hint}</small>
      </div>
      <div
        className="graph-plot"
        onPointerDown={(e) => {
          if (e.button !== 0 || drag || (e.target as HTMLElement).closest('button')) return;
          const r = e.currentTarget.getBoundingClientRect();
          seek(Math.round(clamp((e.clientX - r.left) / r.width, 0, 1) * last));
        }}
      >
        <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">
          <path
            d="M0 50H1000 M250 0V100 M500 0V100 M750 0V100"
            stroke="#38414e"
            strokeDasharray="3 4"
            vectorEffect="non-scaling-stroke"
          />
          <polygon points={'0,100 ' + path + ' 1000,100'} fill="#85ebc810" />
          <polyline
            points={path}
            fill="none"
            stroke="var(--mint)"
            strokeWidth="1.75"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <span style={{ left: (frame / last) * 100 + '%' }} className="graph-head" />
        {graph.dots.map(({ at, value }) => {
          const locked = channelLocked(shot, at, field);
          const caption = ui(label) + ' · F' + at;
          return (
            <button
              key={at}
              type="button"
              className="handle"
              data-graph-key={at}
              role="slider"
              aria-label={caption}
              aria-valuemin={Math.min(min, value)}
              aria-valuemax={Math.max(max, value)}
              aria-valuenow={value}
              aria-valuetext={format(value)}
              aria-orientation="vertical"
              aria-disabled={locked}
              title={
                caption +
                ' · ' +
                format(value) +
                ' · ' +
                (locked
                  ? ui('Linked to the first key by the camera rig')
                  : ui('Drag a dot vertically · ↑ / ↓'))
              }
              aria-current={at === frame}
              style={{ left: (at / last) * 100 + '%', top: y(value) + '%' }}
              onPointerDown={(e) => {
                if (e.button !== 0 || drag) return;
                const button = nearestHandle(e, '[data-graph-key]') ?? e.currentTarget;
                const target = Number(button.dataset.graphKey);
                e.preventDefault();
                button.focus({ preventScroll: true });
                seek(target);
                if (channelLocked(shot, target, field)) return;
                button.setPointerCapture(e.pointerId);
                setDrag({
                  pointer: e.pointerId,
                  at: target,
                  y: e.clientY,
                  value: Number(button.getAttribute('aria-valuenow')),
                  height: button.parentElement.clientHeight,
                  span,
                  top,
                });
              }}
              onPointerMove={(e) => {
                if (
                  drag?.pointer !== e.pointerId ||
                  at !== drag.at ||
                  (e.clientY === drag.y && value === drag.value)
                )
                  return;
                const next = drag.value + ((drag.y - e.clientY) * span) / drag.height;
                setValue(at, field, clamp(next, top - span, top));
              }}
              onLostPointerCapture={() => setDrag(null)}
              onClick={(e) => {
                if (!e.detail) seek(at);
              }}
              onKeyDown={(e) => {
                if (locked || e.altKey || e.metaKey || e.ctrlKey) return;
                if (e.key === 'ArrowUp' || e.key === 'ArrowDown')
                  setValue(at, field, value + (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1));
                else if (e.key === 'Home' || e.key === 'End')
                  setValue(at, field, e.key === 'Home' ? min : max);
                else return;
                e.preventDefault();
              }}
            >
              <i />
            </button>
          );
        })}
      </div>
    </div>
  );
}
