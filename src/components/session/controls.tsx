import {ui} from '../../i18n';
import React, { useContext, useState } from 'react';
import { ToggleSwitch } from '../../ui/ToggleSwitch';
import type { ProductionAsset, ProductionSequence } from '../../models/assets';
import type { SessionCommand } from '../../models/sessionCommands';
import { contextKeys, sample, seconds, type Direction, type Span } from '../../models/productionSession';
import type { ShootingTakeStore } from '../../models/shootingTakes';

export interface SessionProps {
  mode: 'bundle' | 'radio' | 'continuity' | 'script' | 'story' | 'delivery' | 'sound';
  studio?: import('../../models/assets').ProductionStudio;
  onChangeStudio?: (next: import('../../models/assets').ProductionStudio, clipId?: string) => void;
  gapLeft?: string;
  flush?: () => Promise<import('../../models/assets').ProductionLibrary>;
  submitContinuation?: (r: import('../../models/continuity').Continuation, frames: Blob[]) => Promise<void>;
  logs?: import('../../types').GenerationLog[];
  submitSound?: (request: import('../../models/soundPlan').SoundRequest, confirmed: boolean) => Promise<void>;
  projectId: string;
  revision: number;
  sequence: ProductionSequence;
  assets: ProductionAsset[];
  selectedIds: string[];
  playhead: number;
  soundRange?: Span;
  selectSoundRange?: (range: Span) => void;
  compareKey?: string;
  compareSound?: (choice?: {
    key: string;
    range: Span;
    command?: Extract<SessionCommand, {op: 'sound.attach' | 'sound.place'}>;
  }) => void;
  store?: ShootingTakeStore;
  run: (command: SessionCommand, extra?: ProductionAsset[]) => ProductionSequence | undefined;
  attach: (id: string) => Promise<ProductionAsset | null>;
  importAudio: (blob: Blob, name: string) => Promise<ProductionAsset>;
  listen: (span: Span, monitor: 'radio' | 'final' | 'dialogue') => Promise<Blob>;
  stop: () => void;
  seek: (seconds: number) => void;
  select: (id: string) => void;
  close: () => void;
  shoot: (id: string) => void;
  picture: (id: string) => void;
  switchPanel: (mode: SessionProps['mode']) => void;
}
type SessionUI = SessionProps & { notice: (s: string) => void };
export const SessionContext = React.createContext<SessionUI>(null);
export const useSession = (): SessionUI => useContext(SessionContext);
export const btn =
  'min-h-8 min-w-0 rounded-md border border-neutral-700 bg-neutral-900 px-2.5 py-1 text-xs font-medium text-neutral-200 hover:bg-neutral-800 focus-visible:outline-teal-300 aria-pressed:border-teal-500 aria-pressed:bg-teal-950 aria-pressed:text-teal-100 disabled:opacity-40';
export const primary =
  'min-h-9 rounded-md bg-teal-300 px-3 py-1.5 text-xs font-semibold text-neutral-950 hover:bg-teal-200 disabled:opacity-40';
export const input =
  'min-h-8 w-full min-w-0 rounded-md border border-neutral-700 bg-neutral-950 px-2 py-1 text-xs text-neutral-100 focus:border-teal-400 focus:outline-none';
export const card = 'min-w-0 space-y-2 rounded-lg border border-neutral-700/80 bg-neutral-900 p-2.5';
export const hint = 'text-[11px] leading-relaxed text-neutral-400';
export const row = 'flex min-w-0 flex-wrap items-center gap-1.5';
export const time = (s: number) => Number(seconds(s).toFixed(5)) + 's';

export function Tabs<T extends string>({
  items,
  value,
  onChange,
}: {
  items: readonly T[];
  value: T;
  onChange: (t: T) => void;
}) {
  return (
    <div className="@container">
      <div className="grid grid-cols-2 gap-0.5 rounded-lg bg-neutral-900 p-0.5 @min-[210px]:grid-cols-4">
        {items.map((t) => (
          <button
            type="button"
            key={t}
            aria-pressed={value === t}
            onClick={() => onChange(t)}
            className="min-h-9 min-w-0 rounded px-0.5 text-[11px] font-medium text-neutral-400 hover:text-white aria-pressed:bg-teal-900 aria-pressed:text-teal-100"
          >
            {ui(t)}
          </button>
        ))}
      </div>
    </div>
  );
}
export function Switch({ label, value, change }: { label: string; value: boolean; change: (b: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span>{label}</span>
      <ToggleSwitch label={label} checked={value} onChange={change} />
    </div>
  );
}
export function ClockInput({
  label,
  value,
  change,
  unit = 's',
}: {
  label: string;
  value: number;
  change: (n: number) => void;
  unit?: 's' | 'samples';
}) {
  const displayed = unit === 's' ? +seconds(value).toFixed(6) : value;
  return (
    <label className="block min-w-0 flex-1 space-y-1">
      <span className={hint}>
        {label} · {unit}
      </span>
      <input
        type="number"
        min="0"
        step={unit === 's' ? 'any' : 1}
        value={Number.isFinite(displayed) ? displayed : ''}
        aria-label={label}
        className={input + ' font-mono'}
        onChange={(e) => change(unit === 's' ? sample(e.target.valueAsNumber) : e.target.valueAsNumber)}
      />
    </label>
  );
}
export function RangeFields({
  value,
  change,
  unit,
  prefix,
}: {
  prefix: string;
  value: Span;
  change: (s: Span) => void;
  unit?: 's' | 'samples';
}) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <ClockInput
        label={prefix + ' ' + ui('in')}
        unit={unit}
        value={value.from}
        change={(from) => change({ ...value, from })}
      />
      <ClockInput label={prefix + ' ' + ui('out')} unit={unit} value={value.to} change={(to) => change({ ...value, to })} />
    </div>
  );
}
export function MediaSelect({
  label,
  kind,
  value,
  onChange,
}: {
  label: string;
  kind?: 'picture' | 'audio' | 'video' | 'image';
  value: string;
  onChange: (id: string) => void;
}) {
  const { assets } = useSession();
  const choices = assets.filter(
    (a) =>
      a.kind !== 'archive' &&
      (!kind || (kind === 'picture' ? a.kind === 'video' || a.kind === 'image' : kind === a.kind)),
  );
  return (
    <select className={input} aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{choices.length ? label : ui('Import') + ' ' + ui(kind ?? 'media') + ' ' + ui('in Library first')}</option>
      {choices.map((a) => (
        <option key={a.id} value={a.id}>
          {a.name} · {ui(a.kind)}
          {a.metadata.duration ? ' · ' + a.metadata.duration.toFixed(2) + ui('s') : ''}
        </option>
      ))}
    </select>
  );
}
export function ContextEditor({
  clipId,
  level,
  id,
}: {
  key?: string;
  clipId?: string;
  level?: 'story' | 'act' | 'beat';
  id?: string;
}) {
  const { sequence: q, run } = useSession();
  const d = [...q.clips, ...(q.overlays ?? [])].find((c) => c.id === clipId)?.bundle?.draft;
  const base =
    level === 'beat'
      ? q.session?.beats.find((v) => v.id === id)?.context
      : level
        ? q.session?.[level]
        : (d?.context ?? q.session?.context);
  const [value, set] = useState<Direction>(base ?? {});
  const [locks, lock] = useState(d?.lockedContext ?? []);
  const [excluded, exclude] = useState(d?.excludedContext ?? []);
  return (
    <div className={card}>
      <h4 className="font-semibold">{d ? ui('Shot overrides') : level ? ui(level) + ' ' + ui('direction') : ui('Scene direction')}</h4>
      <p className={hint}>
        {d
          ? ui('Leave a field empty to inherit the scene direction.')
          : ui('These details follow shots into Shooting. Each shot can override them.')}
      </p>
      {contextKeys.map((key) => (
        <div className="space-y-1 capitalize" key={key}>
          <div className={row}>
            <span className="mr-auto">{ui(key)}</span>
            {d && (
              <select
                aria-label={ui(key) + ' ' + ui('behavior')}
                className="min-h-8 rounded border border-neutral-700 bg-neutral-950 px-1 text-[11px]"
                value={
                  locks.includes(key)
                    ? 'lock'
                    : excluded.includes(key)
                      ? 'exclude'
                      : value[key]
                        ? 'override'
                        : 'inherit'
                }
                onChange={(e) => {
                  const mode = e.target.value;
                  lock([...locks.filter((k) => k !== key), ...(mode === 'lock' ? [key] : [])]);
                  exclude([...excluded.filter((k) => k !== key), ...(mode === 'exclude' ? [key] : [])]);
                  if (mode === 'inherit' || mode === 'exclude') set({ ...value, [key]: '' });
                  else if (!value[key])
                    set({
                      ...value,
                      [key]:
                        q.session?.beats.find((v) => v.id === d.beatId)?.context?.[key] ||
                        q.session?.context[key] ||
                        q.session?.act?.[key] ||
                        q.session?.story?.[key] ||
                        '',
                    });
                }}
              >
                <option value="inherit">{ui('Inherit')}</option>
                <option value="override">{ui('Override')}</option>
                <option value="exclude">{ui('Exclude')}</option>
                <option value="lock">{ui('Lock')}</option>
              </select>
            )}
          </div>
          <input
            disabled={excluded.includes(key) || (locks.includes(key) && !!value[key])}
            aria-label={ui(key)}
            className={input}
            maxLength={1000}
            placeholder={d ? (q.session?.context[key] ?? ui('Use scene')) : ui('Optional')}
            value={value[key] ?? ''}
            onChange={(e) => set({ ...value, [key]: e.target.value })}
          />
        </div>
      ))}
      <button
        className={primary}
        onClick={() => {
          const clean = Object.fromEntries(Object.entries(value as Direction).filter(([, v]) => v.trim()));
          run(
            d
              ? { op: 'bundle.context', clipId, value: clean, locked: locks, excluded }
              : level
                ? { op: 'direction.set', level, id, value: clean }
                : { op: 'scene.context', value: clean },
          );
        }}
      >
        {ui('Save direction')}
      </button>
    </div>
  );
}
