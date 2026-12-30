import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Camera, Maximize2, Minimize2 } from 'lucide-react';
import { ui } from '../../i18n';
import { clamp, round } from '../../models/cameraLab';
import { ACTOR, POSTER, MAIN_PROP, centreAt, objectAngles } from '../../models/stageMotion';
import { orient, poseSize, rotatedSize, visibleObject } from '../../models/objectTransform';
import { objectLabel } from './controls';
import { presetType } from './SetLibrary';
import { axisPoint, dragPoint, planPoint, project, projections } from './planMotion';
import { axesFor } from './worldView';

const names = { top: 'Top view', side: 'Side view', front: 'Front view' };
const fromEvent = (e, svg) =>
  new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
function bounds(stations, plane, w, h, direction) {
  // Frame the action instead of reserving space for an empty stage.
  const extents =
    plane === 'top'
      ? []
      : [
          [0, 0, 0],
          [0, 1.7, 0],
        ];
  const points = [
    ...extents,
    ...stations.path,
    ...stations.stops.map((p) => p.aim),
    ...stations.tracks.flatMap((t) => t.path),
  ];
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity;
  points.forEach((point) => {
    const [x, y] = project(point, plane);
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  });
  return {
    x: (direction * (left + right)) / 2,
    y: (top + bottom) / 2,
    scale: Math.max(
      1,
      Math.min(75, (w - 58) / Math.max(2, right - left), (h - 52) / Math.max(2, bottom - top)),
    ),
  };
}
export function PlanView({
  plane,
  s,
  k,
  v,
  frame,
  end,
  target,
  lockedIndex,
  locks,
  up,
  select,
  objects,
  stations,
  active,
  activate,
  solo,
  enlarge,
  command,
  move,
  seek,
  stop,
  addPreset,
  aimAt,
  lens,
}) {
  const root = useRef(null),
    drag = useRef(null),
    released = useRef(null);
  const [size, resize] = useState([320, 210]);
  const [view, change] = useState(null);
  const [frozen, freeze] = useState(null);
  const [w, h] = size;
  const title = ui(names[plane]);
  const { horizontal, vertical } = projections[plane];
  const top = plane === 'top';
  const axis = Object.fromEntries(axesFor(up).map(({ index, name }) => [index, name]));
  const direction = up === 'Z' && plane === 'side' ? -1 : 1;
  const fit = useMemo(() => bounds(stations, plane, w, h, direction), [stations, plane, w, h, direction]);
  const grid = frozen ?? view ?? fit;
  const unit = grid.scale;
  const origin = [w / 2 - grid.x * unit, h / 2 - grid.y * unit];
  const screen = (p) => project(p, plane).map((x, i) => origin[i] + unit * x * (i === 0 ? direction : 1));
  const join = (points) => points.map((p) => screen(p).join(',')).join(' ');
  const [cx, cy] = screen(v.at);
  const centre = axisPoint(v);
  const [tx, ty] = screen(centre);
  const lockedPoint = v.lockPoint && screen(v.lockPoint);
  const label = (label) => (top ? 'plan-' + label : 'plan-' + label + '-' + plane);
  const gridId = React.useId().replace(/:/g, '') + plane;
  useLayoutEffect(() => {
    const el = root.current;
    const observer = new ResizeObserver(() => {
      const { width, height } = el.getBoundingClientRect();
      if (width < 10 || height < 10) return;
      const next = [Math.round(width), Math.round(height)];
      resize((old) => (old[0] === next[0] && old[1] === next[1] ? old : next));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    change(null);
  }, [k.id]);
  function zoom(factor, x = w / 2, y = h / 2) {
    const scale = clamp(grid.scale * factor, fit.scale * 0.35, fit.scale * 16);
    change({
      scale,
      x: grid.x + (x - w / 2) * (1 / grid.scale - 1 / scale),
      y: grid.y + (y - h / 2) * (1 / grid.scale - 1 / scale),
    });
  }
  useLayoutEffect(() => {
    if (!command) return;
    if (command.action === 'fit') return change(null);
    if (command.plane !== plane) return;
    if (command.action === 'centre') {
      const [x, y] = project(command.point, plane);
      change({ x: x * direction, y, scale: Math.max(unit, fit.scale * 1.6) });
    } else zoom(command.action === 'in' ? 1.3 : 1 / 1.3);
  }, [command]);
  useEffect(() => {
    const svg = root.current;
    const wheel = (e) => {
      // Keep the rest of the inspector reachable. A view takes wheel
      // input after a click, when expanded, or during a trackpad pinch.
      if (!expanded && !svg.contains(document.activeElement) && !e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      e.stopPropagation();
      if (drag.current || !e.deltaY) return;
      activate(plane);
      const p = fromEvent(e, svg);
      zoom(Math.exp(clamp(-e.deltaY * (e.deltaMode === 1 ? 0.045 : 0.0025), -0.5, 0.5)), p.x, p.y);
    };
    svg.addEventListener('wheel', wheel, { passive: false });
    return () => svg.removeEventListener('wheel', wheel);
  });
  function begin(e, which = null, at = frame) {
    if (e.button !== 0 || !e.isPrimary || drag.current) return;
    e.stopPropagation();
    activate(plane);
    // The selected handle can be re-ordered or hidden while scrubbing.
    // Keep capture on the stable SVG for the entire drag.
    e.currentTarget.focus({ preventScroll: true });
    if (e.isTrusted) root.current.setPointerCapture(e.pointerId);
    const p = fromEvent(e, root.current);
    drag.current = {
      id: e.pointerId,
      which,
      at,
      scene: s,
      grid,
      group: {},
      p,
      start: which == null ? null : planPoint(s, which, at),
    };
    freeze(grid);
    if (which != null) {
      stop();
      select(which);
      seek(at);
    }
  }
  function pointerMove(e) {
    const g = drag.current;
    if (!g || g.id !== e.pointerId) return;
    const p = fromEvent(e, root.current),
      dx = p.x - g.p.x,
      dy = p.y - g.p.y;
    if (!g.moved && Math.hypot(dx, dy) < 4) return;
    g.moved = true;
    const x = dx / g.grid.scale,
      y = dy / g.grid.scale;
    if (g.which == null) {
      const next = { ...g.grid, x: g.grid.x - x, y: g.grid.y - y };
      change(next);
      freeze(next);
      return;
    }
    const to = dragPoint(g.start, plane, direction * x, y, locks, e.shiftKey);
    // Always calculate from pointer-down. Do not accumulate screen rounding
    // or let the previous frame's easing alter a subsequent drag sample.
    move(g.scene, g.which, g.at, to, g.group);
  }
  function finish(e) {
    const g = drag.current;
    if (!g || g.id !== e.pointerId) return;
    if (e.type === 'pointerup') pointerMove(e);
    drag.current = null;
    freeze(null);
    const prev = released.current;
    const p = fromEvent(e, root.current);
    const moved = e.type !== 'pointerup' || g.moved || Math.hypot(p.x - g.p.x, p.y - g.p.y) >= 4;
    const touch = e.pointerType === 'touch';
    const pair =
      touch &&
      !moved &&
      prev?.touch &&
      !prev.moved &&
      prev.which === g.which &&
      e.timeStamp - prev.t < 350 &&
      Math.hypot(g.p.x - prev.p.x, g.p.y - prev.p.y) < 18;
    released.current = {
      which: g.which,
      t: e.timeStamp,
      p: g.p,
      touch: touch && !pair,
      moved,
      skip: pair || moved || prev?.moved,
    };
    if (pair && typeof g.which === 'number') aimAt(g.which);
  }
  function handle(which, at = frame) {
    const object = typeof which === 'number';
    const name = object ? objectLabel(s, which) : which === 'camera' ? ui('Move camera') : ui('Aim point');
    return {
      className: 'handle',
      role: 'button',
      tabIndex: 0,
      'aria-label': name + ' · ' + title + ' · F' + at,
      'aria-pressed': which === target && at === frame,
      'aria-keyshortcuts': object ? 'Enter Space' : 'Space',
      onPointerDown: (e) => begin(e, which, at),
      onClick: (e) => {
        if (e.detail) return;
        select(which);
        seek(at);
      },
      onKeyDown: (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          if (e.repeat) return;
          select(which);
          seek(at);
          if (object && e.key === 'Enter') aimAt(which);
        } else if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
          e.preventDefault();
          e.stopPropagation();
          const n = e.shiftKey ? 0.1 : 0.01;
          const to = dragPoint(
            planPoint(s, which, at),
            plane,
            direction * (e.key === 'ArrowLeft' ? -n : e.key === 'ArrowRight' ? n : 0),
            e.key === 'ArrowUp' ? -n : e.key === 'ArrowDown' ? n : 0,
            locks,
          );
          select(which);
          move(s, which, at, to, {});
        }
      },
    };
  }
  function drop(e) {
    const id = e.dataTransfer.getData(presetType);
    if (!id) return;
    e.preventDefault();
    const p = fromEvent(e, root.current);
    const at = dragPoint(
      [0, 0, plane === 'front' ? 3 : 0],
      plane,
      (direction * (p.x - origin[0])) / unit,
      (p.y - origin[1]) / unit,
      [],
    );
    addPreset(id, { x: round(at[0]), z: round(at[2]), ...(!top && { y: round(at[1]) }) });
  }
  const zoomStep = unit < 8 ? 5 : unit > 160 ? 0.25 : unit > 90 ? 0.5 : 1;
  const gridSize = unit * zoomStep;
  const expanded = solo === plane;
  const toggleLabel = expanded ? ui('Show three views') : ui('Expand {0}', title);
  const angle = Math.atan2(ty - cy, tx - cx);
  const distance = Math.hypot(tx - cx, ty - cy);
  const fov = ((top ? v.hfov : v.vfov) * Math.PI) / 360;
  const cone = (sign) => [
    cx + Math.cos(angle + sign * fov) * distance,
    cy + Math.sin(angle + sign * fov) * distance,
  ];
  const focusTrack = stations.tracks.find((o) => o.index === target);
  const stops = focusTrack
    ? focusTrack.keys
    : stations.stops.map((p) => ({ frame: p.frame, point: p[target] }));
  const subjectHint = k.aimLock
    ? ui('Double-click an object or press Enter to change the lock for this shot.')
    : ui('Double-click an object or press Enter to aim at this frame.');
  const labelBounds = [];
  const renderTarget = (which) => {
    if(!visibleObject(s,which)&&target!==which)return null;
    const isLead = which === ACTOR,
      poster = which === POSTER,
      prop = which === MAIN_PROP;
    const item = s.extras[which];
    const point = centreAt(s, which, frame / end);
    const [x, y] = screen(point);
    const selected = target === which;
    const locked = lockedIndex === which;
    const color = isLead
      ? '#ffc36c'
      : poster
        ? '#7fa7ee'
        : prop
          ? '#e07d56'
          : '#' + item.color.toString(16).padStart(6, '0');
    const angles=objectAngles(s,which,frame/end,v.at);
    const size=rotatedSize(poseSize(s,which,frame/end),top?[angles[0],0,angles[2]]:angles);
    const width = Math.max(12, unit * size[horizontal]);
    const height = Math.max(12, unit * size[vertical]);
    const [fx,fy]=project(orient([0,0,1],angles),plane);
    const text = (isLead ? s.actor : poster ? ui('Poster') : prop ? ui('Prop') : item.name)?.slice(0, 14);
    const labelWidth = (text?.length ?? 0) * 7 + 6;
    const lx = clamp(x, labelWidth / 2 + 3, w - labelWidth / 2 - 3);
    const ly = [y - height * 0.5 - 7, y + height * 0.5 + 15].find(
      (cy) =>
        cy >= 12 &&
        cy <= h - 3 &&
        !labelBounds.some((b) => Math.abs(lx - b.x) < (labelWidth + b.width) / 2 && Math.abs(cy - b.y) < 15),
    );
    const showLabel = s.planLabels !== false && text && (w > 220 || selected) && ly != null;
    if (showLabel) labelBounds.push({ x: lx, y: ly, width: labelWidth });
    return (
      <g
        key={which}
        {...handle(which)}
        opacity={visibleObject(s,which)?1:.45}
        data-plan-index={which}
        data-plan-locked={locked}
        aria-description={subjectHint}
        transform={'translate(' + x + ' ' + y + ')'}
      >
        <title>
          {objectLabel(s, which)} · F{frame}
        </title>
        <rect
          x={-width / 2}
          y={-height / 2}
          width={width}
          height={height}
          rx={isLead ? 7 : 2}
          transform={top ? 'rotate(' + -angles[1] + ')' : undefined}
          fill={color}
          fillOpacity={selected || top ? 1 : 0.72}
          stroke={selected ? 'var(--plan-halo)' : locked ? 'var(--gold)' : '#14242e'}
          strokeWidth={selected || locked ? 2 : 1}
        />
        {selected&&Math.hypot(fx,fy)>.15&&<path pointerEvents="none" d="M-4 3L0 12L4 3Z"
          transform={'rotate('+(Math.atan2(-fx*direction,fy)*180/Math.PI)+')'}
          fill="#162233" stroke="white" strokeWidth=".9"/>}
        {(selected || !top) && (
          <path d="M-3 0H3M0-3V3" pointerEvents="none" stroke="#162233" strokeWidth="1.4" />
        )}
        {showLabel && (
          <text x={lx - x} y={ly - y}>
            {text}
          </text>
        )}
      </g>
    );
  };
  // The chosen item must stay on top, even if another view projects a
  // camera, a prop and a character onto exactly the same pixel.
  const occluded =
    objects.some((i) => {
      const [x, y] = screen(centreAt(s, i, frame / end));
      return Math.hypot(tx - x, ty - y) < 15;
    }) || distance < 15;
  const showLens = (top || expanded) && !focusTrack && w >= 250;
  const camera = (
    <g
      key="camera"
      {...handle('camera')}
      data-testid={label('camera')}
      transform={'translate(' + cx + ' ' + cy + ')'}
    >
      <title>
        {ui('Move camera')} · F{frame}
      </title>
      <circle
        r={10}
        stroke={target === 'camera' ? 'var(--plan-halo)' : '#193b37'}
        strokeWidth={1.7}
        fill="#81e3bd"
      />
      <path
        d="M11 -4 L17 0 L11 4Z"
        transform={'rotate(' + (angle * 180) / Math.PI + ')'}
        fill="#81e3bd"
        pointerEvents="none"
      />
      <g transform="translate(-7 -7)" color="#142633" pointerEvents="none">
        <Camera size={14} />
      </g>
      {w > 201 && !showLens && <text y={cy < h - 21 ? 22 : -14}>{round(v.focal, 1)} mm</text>}
    </g>
  );
  const aim = (
    <g key="aim" {...handle('aim')} data-testid={label('aim')} transform={'translate(' + tx + ' ' + ty + ')'}>
      <title>{ui('Aim point')}</title>
      <circle
        r={10}
        fill={target === 'aim' ? 'var(--plan-bg)' : 'transparent'}
        fillOpacity=".7"
        pointerEvents={target === 'aim' || !occluded ? 'auto' : 'none'}
        stroke="var(--mint)"
        strokeWidth="1.6"
      />
      <path
        d="M-14 0H-4M4 0H14M0 -14V-4M0 4V14"
        pointerEvents="none"
        stroke="var(--mint)"
        strokeWidth={1.8}
      />
      <circle r={13} fill="none" stroke="transparent" strokeWidth="5" />
    </g>
  );
  const current = target === 'camera' ? camera : target === 'aim' ? aim : renderTarget(target);
  const layers = objects.filter((i) => i !== target).map(renderTarget);
  if (target !== 'camera') layers.push(camera);
  if (target !== 'aim') layers.push(aim);
  layers.push(
    ...stops.map(({ frame: at, point }) => {
      const [x, y] = screen(point);
      const coincident =
        at === frame ||
        (Math.hypot(x - cx, y - cy) < 10 && target === 'camera') ||
        (Math.hypot(x - tx, y - ty) < 9 && target === 'aim') ||
        (focusTrack &&
          Math.hypot(...screen(centreAt(s, target, frame / end)).map((v, j) => v - [x, y][j])) < 9);
      return (
        <g
          key={'stop-' + at}
          {...handle(target, at)}
          data-plan-stop={at}
          tabIndex={coincident ? -1 : 0}
          aria-hidden={coincident || undefined}
          transform={'translate(' + x + ' ' + y + ')'}
          opacity={coincident ? 0 : 1}
          pointerEvents={coincident ? 'none' : 'auto'}
        >
          <title>F{at}</title>
          <circle r={10} fill="transparent" />
          <rect
            x={-4.5}
            y={-4.5}
            width={9}
            height={9}
            rx="1.5"
            transform="rotate(45)"
            fill={focusTrack ? 'var(--plan-object)' : 'var(--plan-camera)'}
            stroke="var(--plan-halo)"
          />
        </g>
      );
    }),
  );
  layers.push(current);
  return (
    <div className="plan-view" data-view={plane} data-active={active === plane} hidden={!!solo && !expanded}>
      <div className="plan-caption">
        <strong title={ui('Click a view, then scroll to zoom')}>{title}</strong>
        <small>
          {axis[horizontal]}
          {axis[vertical]}
        </small>
        {w > 240 && <small>{zoomStep} m</small>}
        {showLens && (
          <label className="plan-lens" data-tip={ui('Lens')}>
            <input
              type="range"
              min={14}
              max={135}
              step={0.1}
              aria-label={ui('Lens')}
              data-plan-lens=""
              value={v.focal}
              onPointerDown={stop}
              onChange={(e) => lens(e.target.valueAsNumber)}
            />
            <span>{round(v.focal, 1)} mm</span>
          </label>
        )}
        <button
          type="button"
          data-expand={plane}
          aria-label={toggleLabel}
          title={toggleLabel}
          onClick={() => {
            activate(plane);
            enlarge(expanded ? null : plane);
          }}
        >
          {expanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
        </button>
      </div>
      <svg
        className="floor"
        ref={root}
        data-plane={plane}
        tabIndex={0}
        onFocus={() => activate(plane)}
        onKeyDown={(e) => {
          if (e.key === '=' || e.key === '+' || e.key === '-') {
            e.preventDefault();
            zoom(e.key === '-' ? 1 / 1.3 : 1.3);
          }
        }}
        aria-label={title}
        aria-description={ui('Click a view, then scroll to zoom')}
        viewBox={'0 0 ' + w + ' ' + h}
        onDoubleClick={(e) => {
          const prev = released.current;
          if (
            !prev ||
            typeof prev.which !== 'number' ||
            drag.current ||
            e.button !== 0 ||
            prev.skip ||
            e.timeStamp - prev.t >= 500
          )
            return;
          aimAt(prev.which);
        }}
        onPointerDown={(e) => begin(e)}
        onPointerMove={pointerMove}
        onPointerUp={finish}
        onPointerCancel={finish}
        onLostPointerCapture={finish}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes(presetType)) {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
          }
        }}
        onDrop={drop}
      >
        <defs>
          <pattern
            id={gridId}
            width={gridSize}
            height={gridSize}
            x={origin[0]}
            y={origin[1]}
            patternUnits="userSpaceOnUse"
          >
            <path
              d={'M' + gridSize + ' 0 H0 V' + gridSize}
              fill="none"
              stroke="var(--plan-grid)"
              strokeWidth="1.1"
            />
          </pattern>
        </defs>
        <g pointerEvents="none">
          <rect width={w} height={h} fill={'url(#' + gridId + ')'} />
          <line
            x1={0}
            x2={w}
            y1={origin[1]}
            y2={origin[1]}
            stroke="var(--plan-axis)"
            strokeWidth={top ? 1 : 2}
          />
          <line y1={0} y2={h} x1={origin[0]} x2={origin[0]} stroke="var(--plan-axis)" />
          {s.set === 'cinema' && top && (
            <rect
              x={origin[0] - 4.5 * unit}
              width={9 * unit}
              y={origin[1] - 0.65 * unit}
              height={0.82 * unit}
              rx={3}
              fill="var(--plan-grid)"
            />
          )}
          {distance > 12 && (
            <polygon
              points={[[cx, cy], cone(1), cone(-1)].map((p) => p.join(',')).join(' ')}
              fill="var(--mint)"
              fillOpacity=".09"
              stroke="var(--mint)"
              strokeOpacity=".52"
            />
          )}
          <polyline points={join(stations.path)} fill="none" stroke="var(--plan-camera)" strokeWidth="2" />
          {stations.tracks.map((t) => (
            <polyline
              key={t.index}
              points={join(t.path)}
              fill="none"
              stroke={t.index === target ? 'var(--plan-object)' : 'var(--plan-axis)'}
              strokeWidth={t.index === target ? 2 : 1.2}
              strokeDasharray="4 3"
            />
          ))}
          {target === 'aim' && (
            <polyline
              points={join(stations.stops.map((p) => p.aim))}
              stroke="var(--mint)"
              strokeDasharray="4 4"
              fill="none"
            />
          )}
          <line
            x1={cx}
            y1={cy}
            x2={tx}
            y2={ty}
            stroke="var(--mint)"
            strokeWidth="1.5"
            strokeDasharray="4 3"
          />
          {lockedPoint && (
            <g>
              <line
                data-testid={label('lock-line')}
                x1={cx}
                y1={cy}
                x2={lockedPoint[0]}
                y2={lockedPoint[1]}
                stroke="var(--gold)"
                strokeDasharray="6 3"
              />
              <circle
                cx={lockedPoint[0]}
                cy={lockedPoint[1]}
                r={14}
                fill="none"
                stroke="var(--gold)"
                strokeWidth="2"
              />
            </g>
          )}
        </g>
        {layers}
      </svg>
    </div>
  );
}
