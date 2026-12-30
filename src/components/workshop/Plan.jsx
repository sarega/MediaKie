import React, { useMemo, useRef, useState } from 'react';
import {
  Camera,
  Crosshair,
  LockKeyhole,
  LockKeyholeOpen,
  LocateFixed,
  Scan,
  ChevronLeft,
  ChevronRight,
  DiamondPlus,
  DiamondMinus,
  Minus,
  Plus,
} from 'lucide-react';
import { ui } from '../../i18n';
import {
  cameraPoints,
  clamp,
  deleteCameraKey,
  moveCameraKey,
  round,
  setCameraMode,
  startAt,
} from '../../models/cameraLab';
import {
  ACTOR,
  MAIN_PROP,
  POSTER,
  centreAt,
  motionOf,
  positionFrames,
  removePosition,
  retimePosition,
} from '../../models/stageMotion';
import { nearestHandle } from './keyHandles';
import { cameraAt } from './camera';
import { aimIndex } from './cameraAim';
import { ObjectPicker, objectLabel } from './controls';
import { SetLabels, SetLibrary } from './SetLibrary';
import { axisPoint, keyFrames, moveInPlan, planPoint } from './planMotion';
import { PlanView } from './PlanView';
import { axesFor } from './worldView';
import { controlFrames, moveControlKey, poseAt, putControlKey, rotationAt } from '../../models/objectTransform';
import './plan.css';

function Tool({ icon: Glyph, label, ...props }) {
  return (
    <button type="button" aria-label={label} data-tip={label} {...props}>
      <Glyph size={15} />
    </button>
  );
}

// The position row is scene-wide. Camera and aim keys are shot-local.
// Every handle and the rail use the same absolute playhead internally.
export function PlanKeys({ s, k, frame, local, target, seek, commit, addKey, select, stop, channel='position', label }) {
  const object = typeof target === 'number';
  const transform = object && channel !== 'position';
  const keys = transform ? controlFrames(s,target,channel) : keyFrames(s, target, frame);
  const first = object ? 0 : frame - local;
  const end = object ? startAt(s) - 1 : first + k.frameCount - 1;
  const unit = (n) => (100 * (n - first)) / (end - first) + '%';
  const previous = keys.filter((f) => f < frame).at(-1),
    next = keys.find((f) => f > frame);
  const onKey = keys.includes(frame);
  const canDelete = onKey && (object || (frame > first && frame < end));
  const drag = useRef(null),
    rail = useRef(null);
  const [ghost, show] = useState(null);
  function retime(from, to) {
    if (from === to || keys.includes(to) || to < first || to > end) return;
    if (object) {
      const result = transform ? moveControlKey(s,target,channel,from,to) : retimePosition(s, target, from, to);
      if (result !== s) commit(result, to, target);
    } else {
      const shot = moveCameraKey(k, from - first, to - first);
      if (shot !== k) commit({ ...s, shots: s.shots.map((o) => (o === k ? shot : o)) }, to, null);
    }
  }
  function addOrRemove() {
    if(transform) {
      const value=channel==='rotation'?rotationAt(s,target,frame/end):poseAt(s,target,frame/end);
      const next=onKey?moveControlKey(s,target,channel,frame):putControlKey(s,target,frame,channel,value);
      if(next!==s)commit(next,frame,target);
      return;
    }
    if (!onKey) {
      if (object) commit(moveInPlan(s, target, frame, planPoint(s, target, frame), true), frame, target);
      else addKey();
    } else if (canDelete) {
      if (object) commit(removePosition(s, target, frame), frame, target);
      else
        commit({ ...s, shots: s.shots.map((o) => (o === k ? deleteCameraKey(k, local) : o)) }, frame, null);
    }
  }
  const frameAt = (e) => {
    const box = rail.current.getBoundingClientRect();
    return clamp(
      first + Math.round(((e.clientX - box.x - (drag.current?.offset ?? 0)) * (end - first)) / box.width),
      first,
      end,
    );
  };
  const cancel = () => {
    drag.current = null;
    show(null);
  };
  return (
    <div className="plan-keys" data-track={object ? 'object' : 'camera'} data-channel={channel}>
      <div className="plan-key-tools">
        <span className="plan-target-name">
          {label ?? (object ? objectLabel(s, target) : target === 'aim' ? ui('Aim point') : ui('Camera'))}
        </span>
        <code>F{frame}</code>
        <Tool
          icon={ChevronLeft}
          label={ui('Previous keyframe')}
          disabled={previous == null}
          onClick={() => seek(previous)}
        />
        <Tool
          icon={onKey ? DiamondMinus : DiamondPlus}
          label={onKey ? ui('Delete keyframe') : ui('Add keyframe')}
          disabled={onKey && !canDelete}
          data-plan-key={onKey ? 'remove' : 'add'}
          onClick={addOrRemove}
        />
        <Tool
          icon={ChevronRight}
          label={ui('Next keyframe')}
          disabled={next == null}
          onClick={() => seek(next)}
        />
      </div>
      <div
        className="plan-key-track"
        ref={rail}
        data-testid="plan-track"
        onPointerDown={(e) => {
          if (e.button !== 0 || !e.isPrimary) return;
          stop();
          const el = nearestHandle(e, '[data-plan-frame]');
          const from = el ? Number(el.dataset.planFrame) : null;
          const box = rail.current.getBoundingClientRect();
          drag.current = {
            id: e.pointerId,
            from,
            at: e.clientX,
            offset: el ? e.clientX - box.x - ((from - first) * box.width) / (end - first) : 0,
          };
          e.currentTarget.setPointerCapture(e.pointerId);
          seek(from ?? frameAt(e));
        }}
        onPointerMove={(e) => {
          const g = drag.current;
          if (!g || g.id !== e.pointerId) return;
          const to = frameAt(e);
          if (g.from == null) seek(to);
          else if (Math.abs(e.clientX - g.at) >= 3) show(to);
        }}
        onPointerUp={(e) => {
          const g = drag.current;
          if (!g || g.id !== e.pointerId) return;
          if (g.from != null && Math.abs(e.clientX - g.at) >= 3) retime(g.from, frameAt(e));
          cancel();
        }}
        onPointerCancel={cancel}
        onLostPointerCapture={cancel}
      >
        <div className="plan-cursor" style={{ left: unit(frame) }} />
        {object &&
          s.shots
            .slice(1)
            .map((shot, i) => (
              <i key={shot.id} className="plan-cut" style={{ left: unit(startAt(s, i + 1)) }} />
            ))}
        {keys.map((f) => (
          <button
            type="button"
            key={f}
            data-plan-frame={f}
            aria-pressed={f === frame}
            title={'F' + f}
            aria-label={ui('Keyframe at F{0}', f)}
            style={{ left: unit(f) }}
            onClick={(e) => {
              if (!e.detail) {
                select(target);
                seek(f);
              }
            }}
            onKeyDown={(e) => {
              if (e.altKey && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
                e.preventDefault();
                retime(f, f + (e.key === 'ArrowLeft' ? -1 : 1));
              }
            }}
          />
        ))}
        {ghost != null && (
          <span className="plan-ghost" style={{ left: unit(ghost) }}>
            F{ghost}
          </span>
        )}
      </div>
    </div>
  );
}
export function Plan({
  s,
  studio,
  presets,
  setPresets,
  models,
  addPreset,
  k,
  frame,
  local,
  selection,
  choose,
  commit,
  seek,
  stop,
  addKey,
  editCamera,
  patch,
  focusStep,
  aimAt,
  framingControls,
  planMode,
  setPlanMode,
  showCameraKeys,
  locks,
  lock,
  up,
}) {
  const axes = axesFor(up);
  const [solo, enlarge] = useState(null);
  const [command, request] = useState(null);
  const [active, activate] = useState('top');
  const target = selection ?? planMode;
  const select = (which) => {
    if (typeof which === 'number') choose(which);
    else {
      choose(null);
      setPlanMode(which);
    }
  };
  const end = startAt(s) - 1;
  const v = cameraAt(s, k, local / (k.frameCount - 1));
  const lockedIndex = k.aimLock && aimIndex(s, k.aimLock);
  const objects = [ACTOR, MAIN_PROP, ...(s.set === 'cinema' ? [POSTER] : []), ...s.extras.map((_, i) => i)];
  const point = planPoint(s, target, frame);
  const lens = (mm) => {
    if (mm === v.focal) return;
    const source = k.mode === 'zoom' ? k : setCameraMode(k, 'manual');
    editCamera({ mm }, source);
  };
  const stations = useMemo(() => {
    const first = startAt(s, s.shots.indexOf(k));
    const times = cameraPoints(k).map((p) => p.frame / (k.frameCount - 1));
    const stops = times.map((t) => {
      const pose = cameraAt(s, k, t);
      return { frame: first + Math.round(t * (k.frameCount - 1)), camera: pose.at, aim: axisPoint(pose) };
    });
    const path = [...new Set([...times, ...Array.from({ length: 65 }, (_, i) => i / 64)])]
      .sort((a, b) => a - b)
      .map((t) => cameraAt(s, k, t).at);
    const tracks = s.extras
      .map((_, i) => i)
      .concat([ACTOR, MAIN_PROP, ...(s.set === 'cinema' ? [POSTER] : [])])
      .map((index) => {
        const knots = motionOf(s, index) ?? [];
        const ts = [...new Set([0, ...knots.flatMap((p,i) => p.vertical && knots[i+1]
          ? Array.from({length:10},(_,j)=>p.u+(knots[i+1].u-p.u)*j/10) : [p.u]), 1])];
        const keys = positionFrames(s, index).map((f) => ({ frame: f, point: centreAt(s, index, f / end) }));
        return { index, keys, path: ts.map((t) => centreAt(s, index, t)) };
      });
    return { path, stops, tracks };
  }, [s, k, end]);
  const toolbar = (id, action, icon, label) => (
    <Tool
      icon={icon}
      label={label}
      data-plan-action={id}
      onClick={() => request({ action, plane: solo ?? active, point })}
    />
  );
  const move = (source, which, at, pos, group) => {
    const next = moveInPlan(source, which, at, pos);
    if (next !== source || group.changed) {
      group.changed = next !== source;
      commit(next, at, typeof which === 'number' ? which : null, group);
    }
  };
  return (
    <>
      <section className="plan-desk" aria-label={ui('Stage views')} data-solo={solo || ''}>
        <div className="plan-select">
          <Tool
            icon={Camera}
            label={ui('Move camera')}
            data-plan-select="camera"
            aria-pressed={target === 'camera'}
            onClick={() => select('camera')}
          />
          <Tool
            icon={Crosshair}
            label={ui('Aim point')}
            data-plan-select="aim"
            aria-pressed={target === 'aim'}
            onClick={() => select('aim')}
          />
          <ObjectPicker s={s} selection={selection} choose={choose} />
          {toolbar('centre', 'centre', LocateFixed, ui('Centre on selection'))}
          {toolbar('fit', 'fit', Scan, ui('Fit all views'))}
        </div>
        <div className="plan-axes" role="group" aria-label={ui('Axis locks')}>
          {axes.map(({ name: axis, index: j, sign }) => {
            const label = locks[j] ? ui('Unlock {0} axis', axis) : ui('Lock {0} axis', axis);
            return (
              <div key={axis} data-fixed={locks[j]}>
                <button
                  type="button"
                  data-axis-lock={axis}
                  aria-pressed={locks[j]}
                  aria-label={label}
                  data-tip={label}
                  onClick={() => lock(locks.map((on, a) => (j === a ? !on : on)))}
                >
                  {locks[j] ? <LockKeyhole size={11} /> : <LockKeyholeOpen size={11} />}
                  {axis}
                </button>
                <input
                  type="number"
                  aria-label={ui('Centre {0} (m)', axis)}
                  key={up + '-' + target + '-' + frame + '-' + point[j]}
                  data-plan-value={axis}
                  step={0.01}
                  disabled={locks[j]}
                  defaultValue={(sign * point[j]).toFixed(2)}
                  onFocus={stop}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                    if (e.key === 'Escape') {
                      e.currentTarget.value = (sign * point[j]).toFixed(2);
                      e.currentTarget.blur();
                      e.stopPropagation();
                    }
                  }}
                  onBlur={(e) => {
                    const n = e.target.valueAsNumber;
                    if (Number.isFinite(n) && n !== round(sign * point[j]))
                      move(
                        s,
                        target,
                        frame,
                        point.map((q, i) => (i === j ? clamp(sign * n, -60, 60) : q)),
                        {},
                      );
                    e.target.value = (sign * point[j]).toFixed(2);
                  }}
                />
              </div>
            );
          })}
        </div>
        <div className="plan-views">
          {['top', 'front', 'side'].map((plane) => (
            <PlanView
              key={plane + up}
              {...{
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
              }}
            />
          ))}
          <div className="plan-zoom">
            {toolbar('in', 'in', Plus, ui('Zoom in'))}
            {toolbar('out', 'out', Minus, ui('Zoom out'))}
          </div>
        </div>
        {(selection != null || showCameraKeys) && (
          <PlanKeys {...{ s, k, frame, local, target, seek, commit, addKey, select, stop }} />
        )}
      </section>
      {framingControls}
      <details className="obj-options" key={'plan-kit-'+selection} open={selection==null}>
        <summary>{ui('Preset library')}</summary>
      <SetLibrary
        compact
        models={models}
        add={addPreset}
        full={s.extras.length >= 48}
        presets={presets}
        setPresets={setPresets}
      />
      </details>
      <SetLabels s={s} studio={studio} patch={patch} />
      <div className="buttons">
        <button onClick={() => focusStep(0)}>{ui('Shot start')}</button>
        <button onClick={() => focusStep(0.5)}>{ui('Middle')}</button>
        <button onClick={() => focusStep(1)}>{ui('Shot end')}</button>
      </div>
      <div className="stats">
        {[
          [
            'Camera position X Y Z',
            axes.map(({ index, sign }) => (sign * v.at[index]).toFixed(2)).join(' / ') + ' m',
          ],
          ['Horizontal FOV', v.hfov.toFixed(1) + '°'],
          ['Vertical FOV', v.vfov.toFixed(1) + '°'],
          ['Focus', v.focus.toFixed(2) + ' m'],
        ].map(([label, value]) => (
          <div key={label}>
            <small>{ui(label)}</small>
            <b>{value}</b>
          </div>
        ))}
      </div>
    </>
  );
}
