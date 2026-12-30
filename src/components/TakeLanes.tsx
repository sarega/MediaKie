import {ui} from '../i18n';
import React, { useRef, useState } from 'react';
import type { SequenceClip } from '../models/assets';
import {takeWindow,paintTake,type TakeRow as Row} from '../models/audition';
export {stackRows} from '../models/audition';
import { activeComp, cutBounds, moveCut, type Stack } from '../models/takeStack';

const btn =
  'rounded-md border border-neutral-700 bg-neutral-900 px-2 min-h-8 text-xs text-neutral-200 hover:bg-neutral-800 disabled:opacity-40 aria-pressed:border-teal-400 aria-pressed:bg-teal-900';
const colors = ['bg-teal-600', 'bg-violet-600', 'bg-sky-600', 'bg-amber-700', 'bg-rose-600'];

type EditProps = { stack: Stack; locked: boolean; change: (next: Stack) => void };
type Window = { start: number; end: number };
function pct(n: number) {
  return 100 * n + '%';
}
function frameAt(e: React.PointerEvent<HTMLElement>, range: Window) {
  const box = e.currentTarget.getBoundingClientRect();
  return Math.round(
    range.start + Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)) * (range.end - range.start),
  );
}

// Both the trim-aware timeline and the full-source inspector use this same gesture.
export function SwipeLane({
  row,
  stack,
  locked,
  change,
  range,
  trim,
  onRange,
}: EditProps & { row: Row; range: Window; trim?: Window; onRange?:(start:number,end:number)=>void }) {
  const index = row.number - 1;
  const {startFrame:first,endFrame:last}=takeWindow(stack,row);
  const anchor = useRef<number | null>(null);
  const [draft, setDraft] = useState<Window>();
  const span = range.end - range.start;
  const region = (start: number, end: number) => ({
    left: pct((start - range.start) / span),
    width: pct((end - start) / span),
  });
  function apply(start: number, end: number) {
    if(start>=last||end<=first)return;
    if(onRange)onRange(Math.max(first,start),Math.min(last,end));
    else change(paintTake(stack,row,start,end));
  }
  return (
    <button
      type="button"
      className="relative h-9 w-full touch-none select-none overflow-hidden rounded border border-neutral-700 bg-neutral-950 text-left text-[11px] text-neutral-100 hover:border-teal-300 disabled:opacity-60"
      data-take-lane=""
      data-testid={(trim ? 'take-lane-' : 'take-track-') + (index + 1)}
      aria-label={ui('Use Take') + ' ' + (index + 1)}
      disabled={locked || last <= range.start || first>=range.end}
      title={ui('Click for whole take or drag a range ·') + ' ' + row.prompt}
      onClick={(e) => {
        e.stopPropagation();
        if (e.detail === 0) apply(0, stack.frames);
      }}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        anchor.current = frameAt(e, range);
      }}
      onPointerMove={(e) => {
        const a = anchor.current;
        if (a === null) return;
        const b = frameAt(e, range);
        setDraft({ start: Math.max(first,Math.min(a, b)), end: Math.min(last, Math.max(a, b)) });
      }}
      onPointerCancel={() => {
        anchor.current = null;
        setDraft(undefined);
      }}
      onPointerUp={(e) => {
        const a = anchor.current;
        if (a === null) return;
        const b = frameAt(e, range);
        anchor.current = null;
        setDraft(undefined);
        if (a === b) {
          if (a >= first && a < last) apply(0, stack.frames);
        } else apply(Math.min(a, b), Math.max(a, b));
      }}
    >
      <span className="absolute inset-y-0 bg-neutral-800" style={region(first,last)} />
      {activeComp(stack)
        .segments.filter((s) => s.takeId === row.id)
        .map((s) => (
          <span
            key={s.startFrame}
            className={'absolute inset-y-0 border-x border-white/50 ' + colors[index % colors.length]}
            style={region(s.startFrame, s.endFrame)}
          />
        ))}
      {trim && (
        <>
          <span
            className="absolute inset-y-0 border-r border-dashed border-white/80 bg-black/60"
            style={region(0, trim.start)}
          />
          <span
            className="absolute inset-y-0 border-l border-dashed border-white/80 bg-black/60"
            style={region(trim.end, stack.frames)}
          />
        </>
      )}
      {draft && draft.end > draft.start && (
        <span
          className="absolute inset-y-0 border border-white bg-teal-200/45"
          style={region(draft.start, draft.end)}
        />
      )}
      <span className="relative block truncate px-2 font-mono drop-shadow">
        T{index + 1} · {row.asset.metadata.duration!.toFixed(2)}{ui('s')}
      </span>
    </button>
  );
}

export function TakeLanes({
  clip,
  rows,
  locked,
  change,
  close,
  open,
}: Omit<EditProps, 'stack'> & {
  key?: string;
  clip: SequenceClip;
  rows: Row[];
  close: () => void;
  open: (takeId: string) => void;
}) {
  const stack = clip.takeStack!;
  const comp = activeComp(stack);
  const [preview, setPreview] = useState<string>();
  const [from, setFrom] = useState(0),
    [to, setTo] = useState(stack.frames);
  const [drag, setDrag] = useState<{ index: number; frame: number }>();
  const previewRow = rows.find((r) => r.id === preview);
  const range = { start: 0, end: stack.frames };
  const trim = { start: Math.round(clip.start * stack.fps), end: Math.round(clip.end * stack.fps) };
  function add(duplicate: boolean) {
    const id = String(stack.comps.length + 1);
    const segments = duplicate ? comp.segments : stack.comps[0].segments;
    // A new comp starts with the original take. Duplicating keeps every cut.
    const original = rows.find((r) => r.asset.id === (clip.upscale?.originalAssetId ?? clip.assetId));
    const added = {
      id,
      segments:
        !duplicate && original
          ? [
              {
                startFrame: 0,
                endFrame: stack.frames,
                sourceInFrame: 0,
                sourceFrames: original.frames,
                takeId: original.id,
                assetId: original.asset.id,
              },
            ]
          : segments,
    };
    change({ ...stack, active: id, comps: [...stack.comps, added] });
  }
  const cuts = drag ? activeComp(moveCut(stack, drag.index, drag.frame)).segments : comp.segments;
  return (
    <aside
      data-ui-role="take-comping" aria-label={ui('Take comping')}
      className="studio-scroll h-full space-y-3 overflow-y-auto rounded-xl border border-neutral-700 bg-neutral-900 p-3 text-xs text-neutral-200"
    >
      <div className="flex items-center justify-between">
        <strong>{ui('Take stack ·')} {rows.length}</strong>
        <button className={btn} onClick={close}>
          {ui('Collapse')}
        </button>
      </div>
      <div className="flex flex-wrap gap-1">
        <select
          aria-label={ui('Active comp')}
          className={btn}
          disabled={locked}
          value={stack.active}
          onChange={(e) => change({ ...stack, active: e.target.value })}
        >
          {stack.comps.map((c) => (
            <option key={c.id} value={c.id}>
              {ui('Comp')} {c.id}
            </option>
          ))}
        </select>
        <button className={btn} disabled={locked} onClick={() => add(false)}>
          {ui('New Comp')}
        </button>
        <button className={btn} disabled={locked} onClick={() => add(true)}>
          {ui('Duplicate Comp')}
        </button>
      </div>
      {locked && <p className="text-amber-200">{ui('Unlock the clip and track to edit the comp.')}</p>}
      <p className="font-mono text-[11px] text-teal-200">
        0 – {stack.frames}{ui('f ·')} {stack.fps} {ui('fps · Edit')} {trim.start} – {trim.end}{ui('f')}
      </p>
      <div className="relative h-10 rounded bg-black">
        {cuts.map((s, i) => {
          const number = rows.find((r) => r.id === s.takeId)?.number;
          const bounds = cutBounds(stack, i);
          return (
            <React.Fragment key={i}>
              <button
                title={ui('Open bundle · frames') + ' ' + s.startFrame + '–' + s.endFrame}
                aria-label={ui('Open segment') + ' ' + (i + 1) + ' ' + ui('in Shooting')}
                className={
                  'absolute inset-y-0 truncate text-center text-white ' +
                  (number ? colors[(number - 1) % colors.length] : 'bg-neutral-600')
                }
                style={{
                  left: pct(s.startFrame / stack.frames),
                  width: pct((s.endFrame - s.startFrame) / stack.frames),
                }}
                onClick={() => open(s.takeId)}
              >
                {number ? 'T' + number : ui('Missing')}
              </button>
              {bounds && (
                <button
                  role="slider"
                  aria-valuemin={bounds.min}
                  aria-valuemax={bounds.max}
                  aria-valuenow={s.startFrame}
                  aria-label={ui('Cut') + ' ' + i + ' ' + ui('at frame') + ' ' + s.startFrame}
                  title={ui('Drag cut or use arrow keys')}
                  className="absolute inset-y-0 z-10 w-5 -translate-x-1/2 cursor-ew-resize touch-none border-x border-white/25 bg-black/40 font-bold hover:bg-white/30"
                  disabled={locked}
                  style={{ left: pct(s.startFrame / stack.frames) }}
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    setDrag({ index: i, frame: s.startFrame });
                  }}
                  onPointerMove={(e) => {
                    if (drag?.index !== i) return;
                    const rect = e.currentTarget.parentElement!.getBoundingClientRect();
                    setDrag({ index: i, frame: Math.round(((e.clientX - rect.left) * stack.frames) / rect.width) });
                  }}
                  onPointerCancel={() => setDrag(undefined)}
                  onPointerUp={() => {
                    if (drag) change(moveCut(stack, i, drag.frame));
                    setDrag(undefined);
                  }}
                  onKeyDown={(e) => {
                    const next: Record<string, number> = {
                      Home: bounds.min,
                      End: bounds.max,
                      ArrowLeft: s.startFrame - 1,
                      ArrowDown: s.startFrame - 1,
                      ArrowRight: s.startFrame + 1,
                      ArrowUp: s.startFrame + 1,
                    };
                    if (!Object.hasOwn(next, e.key)) return;
                    e.stopPropagation();
                    e.preventDefault();
                    change(moveCut(stack, i, next[e.key]));
                  }}
                >
                  ‖
                </button>
              )}
            </React.Fragment>
          );
        })}
      </div>
      <p className="text-neutral-400">
        {drag
          ? ui('Cut at frame') + ' ' + cuts[drag.index]?.startFrame
          : ui('Click a lane to use its available frames, or drag across a range. Shading shows trim.')}
      </p>
      <div className="flex flex-wrap gap-2">
        <label>
          {ui('From')}{' '}
          <input
            className="w-16 rounded bg-neutral-950 px-1 py-2"
            type="number"
            min={0}
            max={stack.frames - 1}
            value={from}
            onChange={(e) => setFrom(Number(e.target.value))}
          />
        </label>
        <label>
          {ui('To (excl.)')}{' '}
          <input
            className="w-16 rounded bg-neutral-950 px-1 py-2"
            type="number"
            min={1}
            max={stack.frames}
            value={to}
            onChange={(e) => setTo(Number(e.target.value))}
          />
        </label>
      </div>
      {previewRow && (
        <video
          aria-label={ui('Take preview')}
          key={previewRow.id}
          src={previewRow.asset.url}
          controls
          playsInline
          className="max-h-48 w-full rounded bg-black"
        />
      )}
      {rows.map((row) => (
        <div key={row.id} className="space-y-1">
          <SwipeLane {...{ row, stack, range, trim, locked, change }} />
          <div className="flex flex-wrap gap-1">
            <button
              className={btn}
              disabled={
                locked ||
                from < 0 ||
                from >= to ||
                from >= takeWindow(stack,row).endFrame || to<=takeWindow(stack,row).startFrame ||
                to > stack.frames ||
                !Number.isInteger(from) ||
                !Number.isInteger(to)
              }
              aria-label={ui('Use range from Take') + ' ' + row.number}
              onClick={() => change(paintTake(stack,row,from,to))}
            >
              {ui('Use range')}
            </button>
            <button
              className={btn}
              aria-pressed={preview === row.id}
              onClick={() => setPreview(preview === row.id ? undefined : row.id)}
            >
              {ui('Preview')}
            </button>
            <button className={btn} onClick={() => open(row.id)}>
              {ui('Bundle ↗')}
            </button>
          </div>
        </div>
      ))}
    </aside>
  );
}
