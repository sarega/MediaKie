import { visibleObject } from '../../models/objectTransform';
import { ui } from '../../i18n';
import React, { useState } from 'react';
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
  Spline,
  Eye,
  Package,
  Plus,
  Bot,
} from 'lucide-react';
import { cameraChannels, channelLocked, moveNames } from '../../models/cameraMotion';
import { sizes } from './camera';
import { ACTOR, MAIN_PROP, POSTER } from './cameraPicking';
import {
  clamp,
  round,
  cameraPoints,
  solveEnd,
  modes,
  gates,
  frames,
  shotSeconds,
} from '../../models/cameraLab';
import { fpsExact, secondsToFrame } from '../../models/timebase';
import { ObjectDetails, SetLibrary, presetType } from './SetLibrary';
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
          {visibleObject(s,Number(key))?label:label+' · '+ui('Hidden object')}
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
    ...(k.fixedPivot && {fixed: ui('Fixed pivot')}),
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
        value={k.fixedPivot ? 'fixed' : k.subject === 'moving' ? 'moving:' + targetIndex(s,k) : k.subject}
        items={targets}
        onChange={(value) => {
          if (value === 'fixed') return;
          const [subject, index] = value.split(':');
          editShot({ subject, fixedPivot:undefined, targetIndex: subject === 'moving' ? Number(index) : undefined,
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
  up, s, studio,presets,setPresets,models,addPreset,loadObject,follow,say,openPlan,objectPanel,openObjectAgent,
  patch,
  selection,
  choose,
  add,
  remove,
  clone,
  editExtra,
  setMain,
  loadGlb,
  swapModel,
  glbLoaded,
  split,
}) {
  const zUp = up === 'Z';
  const a = s.extras[selection],
    p = s.prop;
  const count = (group) => s.extras.filter((e) => e.group === group).length;
  const value = (field, label, min, max, step = 0.01, unit = 'm',flip=false) => (
    <Range
      label={ui(label)}
      min={flip?-max:min}
      max={flip?-min:max}
      step={step}
      unit={unit}
      value={flip?-a[field]:a[field]}
      onChange={(v) => editExtra(selection, { [field]: flip?-v:v })}
    />
  );
  const ids = [Box, Cylinder, Circle, Cone, Square];
  return (
    <>
      <div className="obj-tools-title">
        <Box size={16}/><b>{ui('Scene objects')} · {s.extras.length+(s.set==='cinema'?3:2)}</b>
        {selection!=null&&openObjectAgent&&<button type="button" data-testid="open-object-agent" title={ui('Edit object with Agent')}
          aria-label={ui('Edit object with Agent')} onClick={openObjectAgent}><Bot size={16}/></button>}
        {a&&<>
          <button type="button" title={ui('Duplicate')} aria-label={ui('Duplicate')} onClick={clone}><Copy size={15}/></button>
          <button type="button" title={ui('Delete object')} aria-label={ui('Delete object')} onClick={remove}><Trash2 size={15}/></button>
        </>}
      </div>
      <div className="object-plan-picker">
        <ObjectPicker {...{s,selection,choose}}/>
        {selection!=null&&<button type="button" data-testid="object-motion" title={ui('Edit position in Plan')}
          aria-label={ui('Edit position in Plan')} onClick={openPlan}><Spline size={16}/></button>}
        <button type="button" data-testid="object-library" aria-label={ui('Preset library')} title={ui('Preset library')}
          onClick={e=>{
            const library=e.currentTarget.closest('aside').querySelector('[data-object-library]');
            library.open=true;
            library.scrollIntoView({block:'nearest'});
            library.querySelector('input')?.focus({preventScroll:true});
          }}><Plus size={17}/></button>
      </div>
      {objectPanel}
      {!!models?.length&&(a||selection===MAIN_PROP)&&<label className="kit-replace">
        {ui('Replace model from Library')}
        <select data-testid="replace-project-model" value="" onChange={e=>{if(e.target.value)swapModel(e.target.value);}}>
          <option value="" disabled>{ui('Keep position and keyframes')}</option>
          {models.map(m=><option value={m.id} key={m.id}>{m.name}</option>)}
        </select>
      </label>}
      <details className="obj-options" data-object-library="" key={'kit-'+selection} open={selection==null}>
        <summary><Package size={15} style={{display:'inline'}}/> {ui('Preset library')}</summary>
        <SetLibrary models={models} add={addPreset} full={s.extras.length>=48} presets={presets} setPresets={setPresets}/>
        <div className="shape-set" aria-label={ui('Add primitives')}>
          {ids.map((Sym,j)=><button type="button" key={j} disabled={s.extras.length>=48} onClick={()=>add(j)}
            title={ui(shapeNames[j])} aria-label={ui(shapeNames[j])}><Sym size={20}/></button>)}
        </div>
      </details>
      {a ? (
        <>
          <details className="obj-options" key={a.id??selection} data-object-details="">
            <summary>{ui('Model and appearance')}</summary>
            <ObjectDetails {...{s,studio,selection,editExtra,presets,setPresets,loadObject,follow,say}}/>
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
          </details>
          <details className="obj-options">
          <summary>{ui('Base and travel')}</summary>
          <b>{ui('Position at scene start')}</b>
          {value('x', 'Axis X', -10, 10)}
          {value('y', 'Above ground', Math.max(0, -a.dy), 6)}
          {value('z', zUp?'Axis Y':'Axis Z', -5, 14,.01,'m',zUp)}
          <div className="rule" />
          <b>{ui('Travel over the scene')}</b>
          {value('dx', 'Travel X', -10, 10)}
          {value('dy', zUp?'Lift Z':'Lift Y', -a.y, 6)}
          {value('dz', zUp?'Travel Y':'Travel Z', -10, 10,.01,'m',zUp)}
          </details>
        </>
      ) : selection === POSTER && s.set === 'cinema' ? (
        <Range label={ui('Position X')} value={s.px} min={-5} max={5} unit="m" onChange={(px) => patch({ px })}/>
      ) : selection === ACTOR ? (
        <>
          <details className="obj-options"><summary>{ui('Character')} · {ui('Position at scene start')}</summary>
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
            label={zUp?ui('Position Y'):ui('Position Z')}
            value={zUp?-s.az:s.az}
            min={zUp?-3.92:1}
            max={zUp?-1:3.92}
            unit="m"
            onChange={(az) => patch({ az:zUp?-az:az })}
          />
          </details>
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
          <details className="obj-options"><summary>{ui('Position at scene start')}</summary>
          <Range
            label={ui('Position X')}
            value={p.x}
            min={-2.4}
            max={2.4}
            unit="m"
            onChange={(x) => setMain({ x })}
          />
          <Range
            label={zUp?ui('Position Y'):ui('Position Z')}
            value={zUp?-p.z:p.z}
            min={zUp?-3.9:1.15}
            max={zUp?-1.15:3.9}
            unit="m"
            onChange={(z) => setMain({ z:zUp?-z:z })}
          />
          </details>
          <button onClick={loadGlb} title={ui('Blockout and Look display the model. Include all textures in one GLB file up to 16 MB.')}>
            <Upload size={16} /> {ui('Use existing GLB')}
          </button>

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
