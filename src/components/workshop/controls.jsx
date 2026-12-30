import { ui } from '../../i18n';
import React, { useMemo, useRef, useState } from 'react';
import {
  Aperture,
  Box,
  Camera,
  Circle,
  Cone,
  Cylinder,
  Square,
  Trash2,
  Copy,
  Upload,
  Compass,
  Layers3,
  MapPin,
  Eye,
  Package,
} from 'lucide-react';
import { cameraChannels, channelLocked, moveNames } from '../../models/cameraMotion';
import { cameraAt, focusPoint, sizes } from './camera';
import { aimIndex } from './cameraAim';
import { ACTOR, MAIN_PROP, POSTER } from './cameraPicking';
import {
  clamp,
  round,
  cameraPoints,
  solveEnd,
  modes,
  gates,
  frames,
  startAt,
  shotSeconds,
} from '../../models/cameraLab';
import { fpsExact, secondsToFrame } from '../../models/timebase';
import { ObjectDetails, SetLibrary, SetLabels, presetType } from './SetLibrary';
import { targetIndex, objectName } from '../../models/setPresets';
import { shapeNames, palette } from './blocks.js';
const propNames = {
  box: 'Box',
  cylinder: 'Cylinder',
  ball: 'Sphere',
  cone: 'Cone',
  projector: 'Film projector',
  case: 'Suitcase',
  bench: 'Bench',
  glb: 'GLB',
};
export const num = (v) => String(v + 1).padStart(2, '0');
export const fmt = (x, n = 2) => x.toFixed(n);
export function Icon({ Icon: Symbol, label, title, ...props }) {
  return (
    <button className="ic" type="button" aria-label={label} data-tip={title || label} {...props}>
      <Symbol size={17} />
    </button>
  );
}
export function Range({ label, value, onChange, min, max, step = 0.01, unit = '', locked = false }) {
  const decimals = step < 0.01 ? 3 : step < 0.1 ? 2 : step < 1 ? 1 : 0;
  return (
    <div className={'control' + (locked ? ' locked' : '')}>
      <label>
        {label}
        <input
          aria-label={label}
          disabled={locked}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(+e.target.value)}
        />
      </label>
      <div title={locked ? ui('Linked to the first key by the camera rig') : ''}>
        <input
          key={String(round(value, decimals))}
          aria-label={label + ' ' + ui('value')}
          readOnly={locked}
          type="number"
          step={step}
          min={min}
          max={max}
          defaultValue={fmt(value, decimals)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
          onBlur={(e) => {
            const v = e.currentTarget.valueAsNumber;
            if (!locked && Number.isFinite(v) && v !== round(value, decimals))
              onChange(clamp(round(Math.round(v / step) * step, 6), min, max));
            else e.currentTarget.value = fmt(value, decimals);
          }}
        />
        <small>{unit}</small>
      </div>
    </div>
  );
}
export function Select({ label, items, value, onChange }) {
  return (
    <label className="dropdown">
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}>
        {Object.entries(items).map(([v, n]) => (
          <option key={v} value={v}>
            {n}
          </option>
        ))}
      </select>
    </label>
  );
}
export function objectLabel(s, index) {
  if (index === MAIN_PROP) return ui('Main prop') + ' · ' + ui(propNames[s.prop.type]);
  if (index === ACTOR) return s.actor.trim() || ui('Actor');
  if (index === POSTER) return ui('Poster');
  const p = s.extras[index];
  return p && (p.name?.trim() || ui(shapeNames[p.shape]) + ' ' + num(index));
}

export function ObjectPicker({ s, selection, choose, label = ui('Select object') }) {
  const names = {
    [MAIN_PROP]: objectLabel(s, MAIN_PROP),
    [ACTOR]: ui('Actor') + ' · ' + s.actor,
    ...(s.set === 'cinema' ? { [POSTER]: ui('Poster') } : {}),
  };
  for (const [j, b] of s.extras.entries())
    names[j] =
      num(j) + ' · ' + (b.name?.trim()||ui(shapeNames[b.shape])) + (b.group ? ' / ' + ui('Group') + ' ' + b.group : '');
  return (
    <select value={selection ?? ''} onChange={(e) => choose(e.target.value === '' ? null : +e.target.value)} aria-label={label}>
      <option value="">{ui('Select object')}</option>
      {Object.entries(names).map(([key, label]) => (
        <option key={key} value={key}>
          {label}
        </option>
      ))}
    </select>
  );
}

export function ShotLength({ s, k, editShot, compact = false }) {
  const min = (k.keys?.length ?? 0) + 2;
  return (
    <div className="lab-duration">
      <Range
        label={compact ? ui('Seconds') : ui('Shot duration')}
        value={shotSeconds(s, k)}
        onChange={(sec) => editShot({ frameCount: Math.max(min, secondsToFrame(sec, s.fps)) })}
        min={0} max={60} step={0.01} unit="s"
      />
      <Range
        label={compact ? ui('Frames') : ui('Frame count')}
        value={k.frameCount}
        onChange={(frameCount) => editShot({ frameCount })}
        min={min} max={Math.round(60 * fpsExact(s.fps))} step={1} unit="f"
      />
    </div>
  );
}

export function CameraControls({
  s,
  k,
  i,
  local,
  current: v,
  editShot,
  editCamera,
  patch,
  pick,
  changeMode,
  cue,
  framingControls,
}) {
  const [move, setMove] = useState('panRight');
  const a = k.start,
    b = solveEnd(k);
  const points = cameraPoints(k);
  const next = points.find((p) => p.frame > local);
  const between = !points.some((p) => p.frame === local);
  const targets = {
    prop: ui('Prop'),
    actor: s.actor || ui('Actor'),
    ...(s.set === 'cinema' ? { sign: ui('Poster') } : {}),
  };
  for (const [j, b] of s.extras.entries())
    targets['moving:' + j] = b.name?.trim() || ui('Object') + ' ' + num(j) + ' · ' + ui(shapeNames[b.shape]);
  const lockLens = channelLocked(k, local, 'mm');
  const set = (key, val) => editCamera({ [key]: val });
  function input(field) {
    const { label, min, max, step, unit } = cameraChannels[field] ?? {
      label: 'Focus distance',
      min: 0.2,
      max: 30,
      step: 0.01,
      unit: 'm',
    };
    const locked = channelLocked(k, local, field);
    return (
      <Range
        label={ui(label)}
        value={v[field]}
        min={min}
        max={max}
        step={field === 'mm' ? 0.1 : step}
        unit={unit}
        locked={locked}
        onChange={(n) => set(field, n)}
      />
    );
  }
  return (
    <>
      <div className="bar">
        <span className="sect">CAM {num(i)}</span>
        <h2>{ui('Direct camera')}</h2>
        <span className="grow" />
        <small>
          {frames(k)} {ui('frames')}
        </small>
      </div>
      <label className="lab-field">
        {ui('Shot name')}
        <input
          aria-label={ui('Shot name')}
          maxLength={80}
          value={k.name}
          placeholder={ui('Shot') + ' ' + num(i)}
          onChange={(e) => editShot({ name: e.target.value })}
        />
      </label>
      <ShotLength s={s} k={k} editShot={editShot} />
      <div className="keys">
        {['start', 'end'].map((w, j) => (
          <button key={w} aria-pressed={local === (j ? frames(k) - 1 : 0)} onClick={() => pick(i, w)}>
            <span className="dia">◆</span>
            <span>
              {j ? ui('Last key') : ui('First key')} <small>F{j ? frames(k) - 1 : 0}</small>
            </span>
            <b>{round(j ? b.mm : a.mm, 1)} mm</b>
          </button>
        ))}
      </div>
      <div className="bar key-state">
        <span className="dia">{between ? '◇' : '◆'}</span>
        <b>F{local}</b>
        <small>{between ? ui('Edit to add a key here') : ui('Editing this key')}</small>
        <span className="grow" />
        <small>
          {points.length} {ui('keys')}
        </small>
      </div>
      {framingControls}
      <div className="bar">
        <Compass size={16} />
        <b>{ui('Camera head')}</b>
        <span className="grow" />
        <small>{k.aimLock ? ui('Locked') : ui('Drag the image to aim')}</small>
      </div>
      {k.aimLock ? <p className="hint">{ui('Unlock the target to adjust Pan and Tilt.')}</p>
        : <>{input('pan')}{input('tilt')}</>}
      {input('roll')}
      <div className="bar">
        <b>{ui('Move preset')}</b>
        <span className="grow" />
        <small>{next ? 'F' + local + ' → F' + next.frame : ui('Last frame')}</small>
      </div>
      <div className="lab-cue">
        <select aria-label={ui('Move preset')} value={move} onChange={(e) => setMove(e.target.value)}>
          {Object.entries(moveNames).map(([id, name]) => (
            <option key={id} value={id}>
              {ui(name)}
            </option>
          ))}
        </select>
        <button type="button" disabled={!next} data-testid="camera-apply-move" onClick={() => cue(move)}>
          {ui('Apply to next key')}
        </button>
      </div>
      <p className="hint">
        {next
          ? ui('Sets the next key. Moves that need a free rail switch the rig to Free.')
          : ui('Choose an earlier frame to set up a move.')}
      </p>
      <div className="rule" />
      <Select
        label={ui('Camera rig')}
        value={k.mode}
        items={Object.fromEntries(Object.entries(modes).map(([key, name]) => [key, ui(name)]))}
        onChange={changeMode}
      />
      <Select
        label={k.aimLock ? ui('Orbit pivot') : ui('Aim at')}
        value={k.subject === 'moving' ? 'moving:' + targetIndex(s,k) : k.subject}
        items={targets}
        onChange={(value) => {
          const [subject, index] = value.split(':');
          editShot({ subject, targetIndex: subject === 'moving' ? Number(index) : undefined,
            targetId:subject==='moving'?s.extras[Number(index)]?.id:undefined });
        }}
      />
      <Select
        label={ui('Sensor width')}
        value={s.gate}
        items={Object.fromEntries(gates.map((g) => [g, g + ' mm · ' + s.ratio]))}
        onChange={(gate) => patch({ gate: +gate })}
      />
      <div className="rule" />
      <div className="bar">
        <Aperture size={16} />
        <b>{ui('Lens and position')}</b>
        <span className="grow" />
        <small>{ui('Real units')}</small>
      </div>
      <div className="lens-pills">
        {[18, 24, 35, 50, 70, 85].map((mm) => (
          <button
            key={mm}
            disabled={lockLens}
            aria-label={mm + ' mm'}
            aria-pressed={v.mm === mm}
            onClick={() => set('mm', mm)}
          >
            {mm}
          </button>
        ))}
      </div>
      {input('mm')}
      {input('d')}
      {input('truck')}
      {input('pedestal')}
      {input('orbit')}
      {input('elevation')}
      <p className="hint">
        {k.mode === 'zoom'
          ? ui('The camera stays put. Change the lens at any key.')
          : k.mode === 'dolly'
            ? ui('The first lens stays fixed. Change the distance at any key.')
            : k.mode === 'compensate'
              ? ui('Distance follows focal length to keep the subject the same size.')
              : ui('Adjust position, lens and angle freely at each key.')}
        {k.subject === 'moving' ? ' ' + ui('· Tracking object') + ' ' + objectName(s.extras[targetIndex(s,k)],targetIndex(s,k)) : ''}
      </p>
      <div className="rule" />
      <div className="bar">
        <Eye size={16} />
        <b>{ui('Focus distance')}</b>
        <span className="grow" />
        <small>{ui('Simulated in preview')}</small>
      </div>
      <Select
        label={ui('Focus')}
        value={v.focus}
        items={{
          target: ui('Follow aim'),
          prop: ui('Prop'),
          actor: s.actor,
          ...(s.set !== 'empty' ? { sign: ui('Poster') } : {}),
          manual: ui('Manual distance'),
        }}
        onChange={(val) => set('focus', val)}
      />
      {v.focus === 'manual' && input('focusM')}
      {input('fstop')}

      <label className="lab-field">
        {ui('Action')}
        <input
          aria-label={ui('Action')}
          placeholder={ui('Describe the action')}
          maxLength={300}
          value={k.action}
          onChange={(e) => editShot({ action: e.target.value })}
        />
      </label>
    </>
  );
}
export function Props({
  s, studio,presets,setPresets,models,addPreset,loadObject,follow,say,
  patch,
  selection,
  choose,
  add,
  remove,
  clone,
  editExtra,
  setMain,
  loadGlb,
  glbLoaded,
  split,
}) {
  const a = s.extras[selection],
    p = s.prop;
  const count = (group) => s.extras.filter((e) => e.group === group).length;
  const value = (field, label, min, max, step = 0.01, unit = 'm') => (
    <Range
      label={ui(label)}
      min={min}
      max={max}
      step={step}
      unit={unit}
      value={a[field]}
      onChange={(v) => editExtra(selection, { [field]: v })}
    />
  );
  const ids = [Box, Cylinder, Circle, Cone, Square];
  return (
    <>
      <SetLibrary models={models} add={addPreset} full={s.extras.length>=48} presets={presets} setPresets={setPresets}/>
      <div className="bar">
        <Package size={17} />
        <h2>{ui('Add primitives')}</h2>
        <span className="grow" />
        <span className="rev">{ui('0 credits')}</span>
      </div>
      <div className="shape-set">
        {ids.map((Sym, j) => (
          <button key={j} disabled={s.extras.length >= 48} onClick={() => add(j)} title={ui(shapeNames[j])}>
            <Sym size={21} />
            {ui(shapeNames[j])}
          </button>
        ))}
      </div>
      <div className="bar">
        <b>{ui('Scene objects')}</b>
        <span className="grow" />
        <small>
          {s.extras.length + (s.set === 'cinema' ? 3 : 2)} {ui('objects · Click to select')}
        </small>
      </div>
      <ObjectPicker {...{s,selection,choose}}/>
      {a ? (
        <>
          <React.Fragment key={a.id??selection}>
            <ObjectDetails {...{s,studio,selection,editExtra,presets,setPresets,loadObject,follow,say}}/>
          </React.Fragment>
          <div className="buttons">
            <button onClick={clone}>
              <Copy size={15} /> {ui('Duplicate')}
            </button>
            <button onClick={remove}>
              <Trash2 size={15} /> {ui('Delete object')}
            </button>
          </div>
          {a.group > 0 && (
            <div className="bar">
              <Layers3 size={15} />
              <small>
                {ui('Moves with a group of')} {count(a.group)} {ui('objects')}
              </small>
              <span className="grow" />
              <button className="flat" onClick={split}>
                {ui('Ungroup')}
              </button>
            </div>
          )}
          <div className="inks">
            {palette.map((c, i) => (
              <button
                className="ink"
                key={c}
                aria-label={ui(['Green', 'Orange', 'Yellow', 'Purple', 'Red', 'Grey', 'Cream', 'Black'][i])}
                aria-pressed={c === a.color}
                onClick={() => editExtra(selection, { color: c })}
              >
                <span style={{ background: '#' + c.toString(16).padStart(6, '0') }} />
              </button>
            ))}
          </div>
          <div className="bar">
            <b>{ui('Dimensions')}</b>
            <span className="grow" />
            <small>{ui('Pivot at base center')}</small>
          </div>
          {value('w', a.shape === 0 || a.shape === 4 ? 'Width' : 'Diameter', 0.01, 8, 0.001)}
          {value('h', 'Height', 0.01, 8, 0.001)}
          {(a.shape === 0 || a.shape === 4) && value('d', 'Depth (m)', 0.01, 8, 0.001)}
          {value('yaw', 'Rotation', -180, 180, 1, '°')}
          <div className="rule" />
          <b>{ui('Position at scene start')}</b>
          {value('x', 'Axis X', -10, 10)}
          {value('y', 'Above ground', Math.max(0, -a.dy), 6)}
          {value('z', 'Axis Z', -5, 14)}
          <div className="rule" />
          <b>{ui('Travel over the scene')}</b>
          <p className="hint">
            {ui('Motion continues across cuts. Set all three distances to zero for a stationary object.')}
          </p>
          {value('dx', 'Travel X', -10, 10)}
          {value('dy', 'Lift Y', -a.y, 6)}
          {value('dz', 'Travel Z', -10, 10)}
        </>
      ) : selection === POSTER && s.set === 'cinema' ? (
        <Range label={ui('Position X')} value={s.px} min={-5} max={5} unit="m" onChange={(px) => patch({ px })}/>
      ) : selection === ACTOR ? (
        <>
          <h3>
            {s.actor} {ui('· Actor stand-in')}
          </h3>
          <label className="lab-field">
            {ui('Character')}
            <input
              aria-label={ui('Character name')}
              maxLength={60}
              value={s.actor}
              onChange={(e) => patch({ actor: e.target.value })}
            />
          </label>
          <Range
            label={ui('Position X')}
            value={s.ax}
            min={-2.7}
            max={2.7}
            unit="m"
            onChange={(ax) => patch({ ax })}
          />
          <Range
            label={ui('Position Z')}
            value={s.az}
            min={1}
            max={3.92}
            unit="m"
            onChange={(az) => patch({ az })}
          />
          <p className="hint">
            {ui('Blockout uses a mannequin. Look uses a figure built with parts of GNM Body.')}
          </p>
        </>
      ) : selection === MAIN_PROP && (
        <>
          <Select
            label={ui('Shape')}
            value={p.type}
            items={Object.fromEntries(
              Object.entries(propNames)
                .filter(([k]) => k !== 'glb' || glbLoaded)
                .map(([key, name]) => [key, ui(name)]),
            )}
            onChange={(type) => setMain({ type, height: sizes[type] })}
          />
          <Range
            label={ui('Height')}
            value={p.height}
            min={0.25}
            max={2.7}
            unit="m"
            onChange={(height) => setMain({ height })}
          />
          <Range
            label={ui('Position X')}
            value={p.x}
            min={-2.4}
            max={2.4}
            unit="m"
            onChange={(x) => setMain({ x })}
          />
          <Range
            label={ui('Position Z')}
            value={p.z}
            min={1.15}
            max={3.9}
            unit="m"
            onChange={(z) => setMain({ z })}
          />
          <Range
            label={ui('Rotation')}
            value={p.yaw}
            min={-180}
            max={180}
            step={1}
            unit="°"
            onChange={(yaw) => setMain({ yaw })}
          />
          <div className="rule" />
          <button onClick={loadGlb}>
            <Upload size={16} /> {ui('Use existing GLB')}
          </button>
          <p className="hint">
            {ui(
              'Look displays the imported model. Include all textures in a single file up to 16 MB. Blockout uses a box of the same size.',
            )}
          </p>
        </>
      )}
      <div className="rule" />
      <Select
        label={ui('Set')}
        value={s.set}
        items={{ cinema: ui('Cinema exterior'), empty: ui('Empty grid') }}
        onChange={(v) =>
          patch({
            set: v,
            shots: s.shots.map((k) => ({
              ...k,
              subject: k.subject === 'sign' ? 'prop' : k.subject,
              ...(v !== 'cinema' && k.aimLock?.subject === 'sign' && { aimLock: undefined }),
              ...(k.keys && {
                keys: k.keys.map(({ frame, key }) => ({
                  frame,
                  key: key.focus === 'sign' ? { ...key, focus: 'target' } : key,
                })),
              }),
              start: { ...k.start, focus: k.start.focus === 'sign' ? 'target' : k.start.focus },
              end: { ...k.end, focus: k.end.focus === 'sign' ? 'target' : k.end.focus },
            })),
          })
        }
      />
    </>
  );
}
export function Plan({
  s,studio,presets,setPresets,models,addPreset,
  k,
  frame,
  i,
  selection,
  choose,
  setMain,
  editExtra,
  patch,
  focusStep,
  dragCam,
  aimAt,
  framingControls,
  local,
}) {
  const drag = useRef(null),
    released = useRef(null),
    svg = useRef();
  const p = s.prop,
    u = frame / (startAt(s) - 1);
  const cam = cameraAt(s, k, clamp((frame - startAt(s, i)) / (frames(k) - 1), 0, 1));
  const lockedIndex = k.aimLock && aimIndex(s, k.aimLock);
  const aimHint = k.aimLock ? ui('Double-click an object or press Enter to change the lock for this shot.')
    : ui('Double-click an object or press Enter to aim at this frame.');
  const [frozen, freeze] = useState(null);
  const { fit, path, stops } = useMemo(() => {
    // Include motion behind the subject and across a cut. A fixed transform
    // during a drag prevents a growing path from sliding under the pointer.
    const times = cameraPoints(k).map((p) => p.frame / (k.frameCount - 1));
    const path = [...new Set([...times, ...Array.from({ length: 91 }, (_, j) => j / 90)])]
      .sort((a, b) => a - b)
      .map((t) => cameraAt(s, k, t).at);
    const stops = times.map((t) => cameraAt(s, k, t).at);
    const xs = [-5, 5, s.ax, p.x, ...path.map((v) => v[0])],
      zs = [0, 10, s.az, p.z, ...path.map((v) => v[2])];
    if (s.set === 'cinema') {
      const [x, , z] = focusPoint(s, 'sign');
      xs.push(x - 1, x + 1);
      zs.push(z);
    }
    for (const b of s.extras) {
      const pad = Math.hypot(b.w, b.shape === 0 || b.shape === 4 ? b.d : 0) / 2;
      xs.push(b.x - pad, b.x + pad, b.x + b.dx - pad, b.x + b.dx + pad);
      zs.push(b.z - pad, b.z + pad, b.z + b.dz - pad, b.z + b.dz + pad);
    }
    const left = Math.min(...xs),
      right = Math.max(...xs),
      top = Math.min(...zs),
      bottom = Math.max(...zs);
    const scale = Math.min(28, 286 / (right - left), 300 / (bottom - top));
    return {
      fit: { sc: scale, ox: 177 - ((left + right) * scale) / 2, oz: 181 - ((top + bottom) * scale) / 2 },
      path,
      stops,
    };
  }, [s, k]);
  const { sc, ox, oz } = frozen ?? fit;
  const grid = (x, z) => [ox + x * sc, oz + z * sc];
  const pos = (a) => grid(a[0], a[2]),
    ang = Math.atan2(cam.forward[0], cam.forward[2]),
    [xx, zz] = pos(cam.at);
  const lockedPoint = cam.lockPoint && pos(cam.lockPoint);
  const end = (a) => [xx + Math.sin(a) * sc * cam.d * 1.16, zz + Math.cos(a) * sc * cam.d * 1.16];
  const corner = (cam.hfov * Math.PI) / 360;
  function coord(e) {
    const local = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current.getScreenCTM().inverse());
    return [(local.x - ox) / sc, (local.y - oz) / sc];
  }
  function begin(e, index) {
    if (e.button !== 0 || drag.current) return;
    // Capture on the object itself. Capturing on the outer SVG reroutes both
    // clicks there and the object never receives its native double-click.
    if (e.isTrusted) e.currentTarget.setPointerCapture(e.pointerId);
    freeze(fit);
    const origin = index === null ? [cam.at[0], cam.at[2]] : index === ACTOR ? [s.ax, s.az] :
      index === POSTER ? [s.px, 0] : index === MAIN_PROP ? [p.x, p.z] : [s.extras[index].x, s.extras[index].z];
    drag.current = { id: e.pointerId, index, origin, point: coord(e), x: e.clientX, y: e.clientY, moved: false };
    if (index !== null) choose(index);
  }
  function move(e) {
    const g = drag.current;
    if (!g || e.pointerId !== g.id) return;
    if (!g.moved && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 4) return;
    g.moved = true;
    const [x, z] = coord(e).map((n, j) => g.origin[j] + n - g.point[j]);
    if (g.index === null) dragCam([x, z]);
    else if (g.index === POSTER) patch({ px: round(clamp(x, -5, 5)) });
    else if (g.index === ACTOR) patch({ ax: round(clamp(x, -2.7, 2.7)), az: round(clamp(z, 1, 3.92)) });
    else if (g.index === MAIN_PROP) setMain({ x: round(clamp(x, -2.4, 2.4)), z: round(clamp(z, 1.15, 3.9)) });
    else editExtra(g.index, { x: round(clamp(x, -10, 10)), z: round(clamp(z, -5, 14)) });
  }
  function finish(e) {
    const g = drag.current;
    if (!g || e.pointerId !== g.id) return;
    drag.current = null;
    freeze(null);
    const prev = released.current;
    const moved = e.type !== 'pointerup' || g.moved || Math.hypot(e.clientX - g.x, e.clientY - g.y) >= 4;
    const touch = e.pointerType === 'touch';
    const doubleTap = touch && !moved && g.index !== null && prev?.touch && !prev.moved &&
      prev.index === g.index && e.timeStamp - prev.time < 350 && Math.hypot(g.x - prev.x, g.y - prev.y) < 18;
    released.current = {
      index: g.index, x: g.x, y: g.y, time: e.timeStamp, moved, touch: touch && !doubleTap,
      // Either press of a native double-click may have been a drag. Touch
      // browsers may also synthesize a mouse double-click after the second tap.
      skipDouble: moved || prev?.moved || doubleTap,
    };
    if (doubleTap) aimAt(g.index);
  }
  function handle(index) {
    return {
      className: 'handle', role: 'button', tabIndex: 0, 'data-plan-index': index,
      'aria-label': index < 0 ? objectLabel(s, index) : objectName(s.extras[index], index),
      'aria-pressed': selection === index, 'aria-keyshortcuts': 'Enter Space',
      'aria-description': aimHint, 'data-plan-locked': lockedIndex === index,
      onPointerDown: e => begin(e, index),
      onClick: () => choose(index),
      onDoubleClick: e => {
        const last = released.current;
        if (e.button !== 0 || drag.current ||
          (last?.index === index && last.skipDouble && e.timeStamp - last.time < 500)) return;
        aimAt(index);
      },
      onKeyDown: e => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        if (e.repeat) return;
        if (e.key === 'Enter') aimAt(index);
        else choose(index);
      },
    };
  }
  return (
    <>
      {framingControls}
      <div className="bar">
        <MapPin size={16} />
        <b>{ui('Floor plan · Top view')}</b>
        <span className="grow" />
        <span className="rev">{ui('1 square = 1 m')}</span>
      </div>
      <p className="hint">{aimHint}</p>
      <svg
        ref={svg}
        className="floor"
        onDragOver={e=>{if(e.dataTransfer.types.includes(presetType)){e.preventDefault();e.dataTransfer.dropEffect='copy';}}}
        onDrop={e=>{
          const id=e.dataTransfer.getData(presetType);if(!id)return;
          e.preventDefault();const [x,z]=coord(e);addPreset(id,{x:round(x),z:round(z)});
        }}
        viewBox="0 0 354 366"
        onPointerMove={move}
        onPointerUp={finish}
        onPointerCancel={finish}
        onLostPointerCapture={finish}
        aria-label={ui('Drag objects on the plan')}
      >
        <defs>
          <pattern id="lab-map-grid" width={sc} height={sc} x={ox} y={oz} patternUnits="userSpaceOnUse">
            <path d={'M ' + sc + ' 0 L 0 0 0 ' + sc} fill="none" stroke="#263c48" strokeWidth="1.1" />
          </pattern>
        </defs>
        <rect width="354" height="366" fill="url(#lab-map-grid)" />
        {s.set === 'cinema' && (
          <g>
            <rect x={ox - 4.5 * sc} width={9 * sc} y={oz - 17} height="22" fill="#2f464b" rx="3" />
            <text x={ox} y={oz - 2}>
              {ui('Cinema')}
            </text>
          </g>
        )}
        <polygon
          points={[[xx, zz], end(ang + corner), end(ang - corner)].map((p) => p.join(',')).join(' ')}
          fill="#71deb31a"
          stroke="#62b494"
          strokeWidth="1.1"
        />
        <path d={'M' + xx + ' ' + zz + ' L' + end(ang).join(' ')} stroke="#98f7bc" strokeDasharray="5 4" />
        <polyline
          points={path
            .map(pos)
            .map((p) => p.join(','))
            .join(' ')}
          fill="none"
          stroke="#83c4ec"
          strokeWidth="3"
        />
        {stops.map((point, j) => {
          const [x, z] = pos(point);
          return <circle key={j} cx={x} cy={z} r="4" fill="#83c4ec" />;
        })}
        {s.extras.map((b, j) => {
          const at = grid(b.x + u * b.dx, b.z + u * b.dz),
            rect = b.shape === 0 || b.shape === 4;
          return (
            <g key={b.id??j} {...handle(j)}>
              {(b.dx !== 0 || b.dz !== 0) && (!b.group || j === 0) && (
                <line
                  pointerEvents="none"
                  x1={grid(b.x, b.z)[0]}
                  y1={grid(b.x, b.z)[1]}
                  x2={grid(b.x + b.dx, b.z + b.dz)[0]}
                  y2={grid(b.x + b.dx, b.z + b.dz)[1]}
                  stroke="#ffb078"
                  strokeDasharray="4 4"
                />
              )}
              <rect
                transform={'translate(' + at.join(' ') + ') rotate(' + -b.yaw + ')'}
                x={-Math.max((b.w * sc) / 2, 3)}
                y={-Math.max(((rect ? b.d : b.w) * sc) / 2, 3)}
                width={Math.max(6, b.w * sc)}
                height={Math.max(6, (rect ? b.d : b.w) * sc)}
                rx={rect ? 1 : 15}
                fill={'#' + b.color.toString(16).padStart(6, '0')}
                stroke={selection === j ? '#fff' : lockedIndex === j ? '#ffcf68' : '#25363a'}
                strokeWidth={lockedIndex === j ? 2 : 1}
              />
              {s.planLabels!==false&&b.name&&<text x={clamp(at[0],40,314)} y={clamp(at[1]-b.d*sc*.5-6,14,352)}
                stroke="#101820" strokeWidth="3" paintOrder="stroke" textAnchor="middle" fill="#e5f6ff" fontSize="12">{b.name.slice(0,22)}</text>}
            </g>
          );
        })}
        {[
          [p.x, p.z, MAIN_PROP, ui('Prop'), '#e07d56'],
          [s.ax, s.az, ACTOR, s.actor.slice(0, 12), '#ffc36c'],
          ...(s.set === 'cinema' ? [[s.px, focusPoint(s,'sign')[2], POSTER, ui('Poster'), '#7fa7ee']] : []),
        ].map(([x, z, j, name, c]) => (
          <g
            key={j}
            transform={'translate(' + grid(x, z).join(' ') + ')'}
            {...handle(j)}
          >
            <rect
              x={j === POSTER ? -14 : -11}
              y={j === POSTER ? -7 : -10}
              width={j === POSTER ? 28 : 22}
              height={j === POSTER ? 14 : 20}
              fill={c}
              rx={j === ACTOR ? 12 : 2}
              stroke={selection === j ? 'white' : lockedIndex === j ? '#ffcf68' : '#283235'}
              strokeWidth={lockedIndex === j ? 2 : 1}
            />
            <text y={j === POSTER ? 4 : -14}>{name}</text>
          </g>
        ))}
        {lockedPoint && <g pointerEvents="none" aria-hidden="true">
          <line data-testid="plan-lock-line" x1={xx} y1={zz} x2={lockedPoint[0]} y2={lockedPoint[1]}
            stroke="#ffcf68" strokeWidth="2" strokeDasharray="6 3"/>
          <circle cx={lockedPoint[0]} cy={lockedPoint[1]} r="15" fill="none" stroke="#ffcf68" strokeWidth="2"/>
        </g>}
        <g
          className="handle"
          data-testid="plan-camera"
          onPointerDown={(e) => begin(e, null)}
          transform={'translate(' + xx + ',' + zz + ')'}
        >
          <circle r="11" fill="#8ae6b6" />
          <g transform="translate(-8 -8)" color="#142633">
            <Camera size={16} />
          </g>
          <text y={23}>
            {num(i)} · {round(cam.focal, 1)} mm
          </text>
        </g>
      </svg>
      <SetLibrary compact models={models} add={addPreset} full={s.extras.length>=48} presets={presets} setPresets={setPresets}/>
      <SetLabels s={s} studio={studio} patch={patch}/>
      <p className="hint">
        {ui('Drag the green camera to edit a free key at F')}
        {local} ·{' '}
        {ui(
          'Blue shows the camera path and orange shows object motion. Drag an object to move it for the whole scene.',
        )}
      </p>
      <div className="buttons">
        <button onClick={() => focusStep(0)}>{ui('Shot start')}</button>
        <button onClick={() => focusStep(0.5)}>{ui('Middle')}</button>
        <button onClick={() => focusStep(1)}>{ui('Shot end')}</button>
      </div>
      <div className="stats">
        {[
          ['Camera position X Y Z', cam.at.map((v) => fmt(v)).join(' / ') + ' m'],
          ['Horizontal FOV', fmt(cam.hfov, 1) + '°'],
          ['Vertical FOV', fmt(cam.vfov, 1) + '°'],
          ['Focus', fmt(cam.focus) + ' m'],
        ].map(([name, v]) => (
          <div key={name}>
            <small>{ui(name)}</small>
            <b>{v}</b>
          </div>
        ))}
      </div>
    </>
  );
}
