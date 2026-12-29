import {ui} from '../../i18n';
import { lineChanged } from '../../models/scriptImport';
import React, { useState } from 'react';
import type { SequenceAudio } from '../../models/assets';
import { activeComp } from '../../models/takeStack';
import { affectedShots, departments, sample, type Department, type Span } from '../../models/productionSession';
import { SwipeLane } from '../TakeLanes';
import {
  btn,
  card,
  ClockInput,
  hint,
  input,
  MediaSelect,
  primary,
  RangeFields,
  row,
  Switch,
  time,
  useSession,
} from './controls';

function Role({ value, change }: { value: Department; change: (d: Department) => void }) {
  return (
    <select
      className={input}
      value={value}
      aria-label={ui('Audio department')}
      onChange={(e) => change(e.target.value as Department)}
    >
      {departments.map((d) => (
        <option key={d} value={d}>{ui(d)}</option>
      ))}
    </select>
  );
}
function Speaker({ id, change }: { id?: string; change: (s?: string) => void }) {
  const { sequence: q } = useSession();
  return (
    <select
      aria-label={ui('Speaker')}
      className={input}
      value={id ?? ''}
      onChange={(e) => change(e.target.value || undefined)}
    >
      <option value="">{ui('No speaker')}</option>
      {q.session?.voices.map((v) => (
        <option key={v.id} value={v.id}>
          {v.name} · A{v.track + 1}
        </option>
      ))}
    </select>
  );
}
export function AddAudio({
  clipId,
  offset,
  beatId,
  after,
}: {
  clipId?: string;
  offset: number;
  beatId?: string;
  after: (id: string) => void;
}) {
  const { sequence: q, run, seek, selectedIds, playhead } = useSession();
  const [assetId, pick] = useState(''),
    [department, role] = useState<Department>('Dialogue'),
    [speakerId, speaker] = useState<string>();
  const [text, write] = useState(''),
    [guide, guideOnly] = useState(false);
  const selected = q.audio.find((a) => a.id === selectedIds[0] && !a.cue);
  const voice = department === 'Dialogue' || department === 'Voice';
  function add(adopt: boolean) {
    const fields = { department, speakerId: voice ? speakerId : undefined, text, guide, beatId };
    const next = run(
      adopt
        ? { op: 'audio.adopt', audioId: selected.id, ...fields }
        : { op: 'audio.add', clipId, assetId, offset, ...fields },
    );
    if (!next) return;
    const a = clipId
      ? [...next.clips, ...(next.overlays ?? [])].find((c) => c.id === clipId).bundle.draft.audio.at(-1)
      : adopt
        ? selected
        : next.audio.at(-1);
    pick('');
    write('');
    after(a.id);
    if (!clipId && Math.abs(playhead - a.offset) > 0.01) seek(a.offset);
  }
  return (
    <div className={card}>
      <h4 className="font-semibold">
        {clipId ? ui('New sound lane') : ui('New cue')} · {time(offset)}
      </h4>
      <Role value={department} change={role} />
      {voice && <Speaker id={speakerId} change={speaker} />}
      <MediaSelect label={ui('Choose audio')} kind="audio" value={assetId} onChange={pick} />
      <input
        className={input}
        placeholder={voice ? ui('Line or dialogue') : ui('Sound description')}
        aria-label={ui('New cue text')}
        maxLength={10000}
        value={text}
        onChange={(e) => write(e.target.value)}
      />
      <Switch label={ui('Guide only')} value={guide} change={guideOnly} />
      <div className={row}>
        <button className={primary} disabled={!assetId} onClick={() => add(false)}>
          {clipId ? ui('Add sound') : ui('Add cue')}
        </button>
        {!clipId && selected && (
          <button className={btn} onClick={() => add(true)}>
            {ui('Use selected timeline audio')}
          </button>
        )}
      </div>
      <p className={hint}>
        {clipId
          ? ui('Time is relative to the original shot. Trimming hides the unused sound.')
          : ui('The scene owns this timing. Picture cuts leave it in place.')}
      </p>
    </div>
  );
}
function Comp({ a, clipId }: { a: SequenceAudio; clipId?: string }) {
  const { run, assets, stop } = useSession();
  const { stack, takes } = a.cue,
    active = activeComp(stack);
  const [id, pick] = useState(''),
    [chosen, choose] = useState(takes.at(-1).id);
  const [range, setRange] = useState<Span>({ from: sample(a.start), to: sample(a.end) });
  const [source, setSource] = useState<number>(),
    [exact, precision] = useState(false);
  const unit = exact ? 'samples' : 's';
  const take = takes.find((t) => t.id === chosen) ?? takes[0];
  const fields = { clipId, audioId: a.id };
  const replace = (takeId: string, span: Span, sourceIn?: number) =>
    run({ ...fields, op: 'comp.use', takeId, range: span, sourceIn });
  return (
    <div className={card} data-testid="audio-comp">
      <div className={row}>
        <select
          className={input + ' flex-1'}
          aria-label={ui('Active audio comp')}
          value={stack.active}
          onChange={(e) => run({ ...fields, op: 'comp.select', id: e.target.value })}
        >
          {stack.comps.map((c, i) => (
            <option key={c.id} value={c.id}>
              {ui('Comp')} {i + 1}
            </option>
          ))}
        </select>
        <button className={btn} onClick={() => run({ ...fields, op: 'comp.duplicate' })}>
          {ui('Duplicate comp')}
        </button>
      </div>
      <div className="flex h-6 overflow-hidden rounded bg-neutral-950 font-mono text-[10px]">
        {active.segments.map((s) => (
          <button
            key={s.startFrame}
            title={time(s.startFrame) + ' – ' + time(s.endFrame)}
            className="truncate border-r border-neutral-900 bg-violet-800 hover:bg-violet-700"
            style={{ width: (100 * (s.endFrame - s.startFrame)) / stack.frames + '%' }}
            onClick={() => {
              choose(s.takeId);
              setRange({ from: s.startFrame, to: s.endFrame });
              setSource(s.sourceInFrame);
            }}
          >
            T{takes.findIndex((t) => t.id === s.takeId) + 1}
          </button>
        ))}
      </div>
      <p className={hint}>
        {ui('Drag across a take or click to use its available span. Pick a segment above to edit its range.')}
      </p>
      {takes.map((t, i) => {
        const asset = assets.find((x) => x.id === t.assetId);
        return (
          <div key={t.id}>
            <SwipeLane
              row={{ id: t.id, number: i + 1, asset, frames: t.samples, prompt: asset.name }}
              locked={false}
              stack={stack}
              range={{ start: 0, end: stack.frames }}
              trim={{ start: sample(a.start), end: sample(a.end) }}
              change={() => {}}
              onRange={(from, to) => {
                if (to > from && replace(t.id, { from, to })) {
                  choose(t.id);
                  setRange({ from, to });
                  setSource(undefined);
                }
              }}
            />
            <button
              className="block w-full truncate text-left text-[11px] text-neutral-400 hover:text-white"
              onClick={() => choose(t.id)}
            >
              {asset.name}
            </button>
          </div>
        );
      })}
      <div className={row}>
        <select
          aria-label={ui('Audio take')}
          className={input + ' flex-1'}
          value={take.id}
          onChange={(e) => choose(e.target.value)}
        >
          {takes.map((t, i) => (
            <option key={t.id} value={t.id}>
              T{i + 1} · {assets.find((x) => x.id === t.assetId).name}
            </option>
          ))}
        </select>
        {take !== takes[0] && (
          <button
            className={btn}
            disabled={stack.comps.some((c) => c.segments.some((s) => s.takeId === take.id))}
            title={ui('Remove unused take')}
            onClick={() => run({ ...fields, op: 'take.remove', id: take.id })}
          >
            {ui('Remove')}
          </button>
        )}
      </div>
      <audio
        aria-label={ui('Audition selected raw take')}
        controls
        preload="none"
        className="h-9 w-full"
        src={assets.find((x) => x.id === take.assetId)?.url}
        onPlay={stop}
      />
      <Switch label={ui('Sample precision')} value={exact} change={precision} />
      <RangeFields prefix="Comp" value={range} change={setRange} unit={unit} />
      <div className={row}>
        <ClockInput label={ui('Take in')} value={source ?? range.from} unit={unit} change={setSource} />
        <button className={btn + ' self-end'} onClick={() => setSource(0)}>
          {ui('From zero')}
        </button>
        <button className={btn + ' self-end'} onClick={() => setSource(undefined)}>
          {ui('Align')}
        </button>
      </div>
      <div className={row}>
        <button className={primary} onClick={() => replace(take.id, range, source)}>
          {ui('Use audio range')}
        </button>
        <button
          className={btn}
          onClick={() => {
            setSource(0);
            setRange({ from: range.from, to: Math.min(stack.frames, range.from + take.samples) });
          }}
        >
          {ui('Fit take')}
        </button>
      </div>
      <p className={hint}>
        {time(range.to - range.from)} {ui('selected ·')} {time(take.samples)} {ui('source · 48 kHz')}
      </p>
      <MediaSelect label={ui('Alternate audio')} value={id} kind="audio" onChange={pick} />
      <button
        className={btn}
        disabled={!id}
        onClick={() => {
          const next = run({ ...fields, op: 'take.add', assetId: id });
          if (next) {
            const list = clipId
              ? [...next.clips, ...(next.overlays ?? [])].find((c) => c.id === clipId).bundle.draft.audio
              : next.audio;
            choose(list.find((c) => c.id === a.id).cue.takes.at(-1).id);
            pick('');
          }
        }}
      >
        {ui('Add audio take')}
      </button>
    </div>
  );
}

export function CueEditor({
  a,
  clipId,
  back,
}: {
  key?: string;
  a: SequenceAudio;
  clipId?: string;
  back: () => void;
}) {
  const { run, sequence: q, assets, seek } = useSession();
  const c = a.cue;
  const [text, write] = useState(c.text),
    [performance, direct] = useState(c.performance),
    [offset, move] = useState(sample(a.offset));
  const [source, trim] = useState({ from: sample(a.start), to: sample(a.end) });
  const fields = { audioId: a.id, clipId };
  const edit = (
    patch: Partial<{
      department: Department;
      guide: boolean;
      muted: boolean;
      speakerId: string;
      beatId: string;
      volume: number;
      offset: number;
      text: string;
      performance: string;
    }>,
  ) => run({ ...fields, op: 'audio.edit', ...patch });
  const uses = clipId ? 0 : affectedShots(q, c.id).length;
  return (
    <div className="space-y-2" data-testid="cue-editor">
      <div className={row}>
        <button className={btn} onClick={back}>
          ‹ {clipId ? ui('Lanes') : ui('Cues')}
        </button>
        <strong className="min-w-0 flex-1 truncate">{assets.find((x) => x.id === a.assetId)?.name}</strong>
        {!clipId && (
          <button className={btn} onClick={() => seek(a.offset)}>
            {ui('Locate')}
          </button>
        )}
      </div>
      <div className={card}>
        <div className="grid grid-cols-2 gap-1">
          <Role value={c.department} change={(department) => edit({ department })} />
          <Speaker id={c.speakerId} change={(speakerId) => edit({ speakerId })} />
        </div>
        {c.script && (
          <p className={lineChanged(q.session?.script, c.script) ? 'text-amber-200' : hint}>
            {lineChanged(q.session?.script, c.script)
              ? ui('Outdated · script line changed. Recording retained.')
              : ui('Script ·') + ' ' + c.script.shotId}
          </p>
        )}
        {!!q.session?.beats.length && (
          <select
            className={input}
            aria-label={ui('Cue beat')}
            value={c.beatId ?? ''}
            onChange={(e) => edit({ beatId: e.target.value || undefined })}
          >
            <option value="">{ui('No beat')}</option>
            {q.session.beats.map((b) => (
              <option key={b.id} value={b.id}>
                {b.label}
              </option>
            ))}
          </select>
        )}
        <textarea
          className={input}
          aria-label={ui('Cue text')}
          placeholder={ui('Line or sound')}
          maxLength={10000}
          rows={2}
          value={text}
          onChange={(e) => write(e.target.value)}
        />
        <input
          className={input}
          value={performance}
          aria-label={ui('Performance')}
          placeholder={ui('Emotion in → out · pronunciation')}
          onChange={(e) => direct(e.target.value)}
          maxLength={10000}
        />
        <ClockInput label={clipId ? ui('Shot offset') : ui('Scene offset')} value={offset} change={move} />
        <div className={row}>
          <button className={btn} onClick={() => move(Math.max(0, offset - sample(0.5)))}>
            {ui('−0.5s')}
          </button>
          <button className={btn} onClick={() => move(offset + sample(0.5))}>
            {ui('+0.5s')}
          </button>
          <button className={primary} onClick={() => edit({ text, performance, offset })}>
            {ui('Save cue')}
          </button>
        </div>
        {uses > 0 && (
          <p className="text-xs text-amber-300">
            {uses} {ui('shots use a frozen copy. Bounce again to update their refs.')}
          </p>
        )}
        <Switch label={ui('Guide only')} value={c.guide} change={(guide) => edit({ guide })} />
        <Switch label={ui('Mute lane')} value={a.muted} change={(muted) => edit({ muted })} />
        <label className="flex items-center gap-2">
          {ui('Level')}{' '}
          <input
            type="range"
            className="min-w-0 flex-1 accent-teal-400"
            min={0}
            max={2}
            step={0.01}
            value={a.volume}
            onChange={(e) => edit({ volume: e.target.valueAsNumber })}
          />
          {Math.round(100 * a.volume)}%
        </label>
        <details>
          <summary className="cursor-pointer py-1">{ui('Trim source ·')} {time(sample(a.end - a.start))}</summary>
          <RangeFields prefix="Source" value={source} change={trim} />
          <button className={btn + ' mt-2'} onClick={() => run({ ...fields, op: 'audio.trim', source })}>
            {ui('Trim audio')}
          </button>
        </details>
      </div>
      <Comp a={a} clipId={clipId} />
      <button
        className={btn + ' text-rose-300'}
        onClick={() => {
          if (run({ ...fields, op: 'audio.remove' })) back();
        }}
      >
        {ui('Remove')} {clipId ? ui('lane') : ui('cue')}
      </button>
    </div>
  );
}

export function CueList({ items, open }: { items: SequenceAudio[]; open: (id: string) => void }) {
  const { sequence: q, assets } = useSession();
  return (
    <div className="space-y-1">
      {[...items]
        .sort((a, b) => a.offset - b.offset)
        .map((a) => {
          const v = q.session?.voices.find((v) => v.id === a.cue?.speakerId);
          return (
            <button
              key={a.id}
              className={btn + ' grid w-full grid-cols-[auto_1fr] items-center gap-x-2 py-2 text-left'}
              onClick={() => open(a.id)}
            >
              <span className="row-span-2 font-mono text-[11px] text-teal-300">{time(sample(a.offset))}</span>
              <span className="truncate">
                {v?.name ?? a.cue?.department ?? ui('Timeline audio')} ·{' '}
                {a.cue?.text || assets.find((x) => x.id === a.assetId)?.name}
              </span>
              <span className={'truncate ' + hint}>
                {a.muted ? ui('Muted ·') + ' ' : ''}
                {a.cue?.guide ? ui('Guide ·') + ' ' : ''}
                {a.cue ? a.cue.department + ' · ' + a.cue.takes.length + ' ' + ui('takes') : ui('Make cue')} ·{' '}
                {time(sample((a.end - a.start) / (a.speed ?? 1)))}
              </span>
            </button>
          );
        })}
    </div>
  );
}
