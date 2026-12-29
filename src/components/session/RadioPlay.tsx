import {ui} from '../../i18n';
import { soundVoices } from '../../models/shootingModels';
import { SoundStudio } from './SoundStudio';
import React, { useEffect, useRef, useState } from 'react';
import { cueSpan, pictureClips, sample, sceneEnd, seconds, type Span } from '../../models/productionSession';
import { AddAudio, CueEditor, CueList } from './AudioCues';
import { ShotReference } from './ShotReference';
import {
  btn,
  card,
  ContextEditor,
  hint,
  input,
  MediaSelect,
  primary,
  RangeFields,
  row,
  Switch,
  Tabs,
  time,
  useSession,
} from './controls';

function Monitor({ range }: { range: Span }) {
  const { sequence: q, listen, stop, notice } = useSession();
  const [guides, set] = useState(true),
    [busy, working] = useState(false),
    [url, source] = useState('');
  const audio = useRef<HTMLAudioElement>(null),
    request = useRef(0);
  const end = sceneEnd(q);
  useEffect(() => {
    request.current++;
    working(false);
    source('');
    return () => {
      request.current++;
      audio.current?.pause();
    };
  }, [q, guides]);
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  async function play(span: Span) {
    if (busy) return;
    const token = ++request.current;
    audio.current?.pause();
    stop();
    working(true);
    notice('');
    try {
      const blob = await listen(span, guides ? 'radio' : 'final');
      if (token !== request.current) return;
      const next = URL.createObjectURL(blob);
      source(next);
      audio.current.src = next;
      await audio.current.play();
    } catch (e) {
      if (token === request.current && e.name !== 'AbortError')
        notice(e.name === 'NotAllowedError' ? 'Ready. Press play on the audio player.' : e.message);
    } finally {
      if (token === request.current) working(false);
    }
  }
  return (
    <div className="rounded-lg border border-teal-900 bg-teal-950/25 px-2.5 pb-2 pt-1">
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <span className="font-mono text-teal-200">{time(end)}</span>
        <Switch label={ui('Guides')} value={guides} change={set} />
      </div>
      <div className={row}>
        <button className={primary + ' flex-1'} disabled={busy || !end} onClick={() => play({ from: 0, to: end })}>
          {busy ? ui('Mixing…') : ui('Play scene')}
        </button>
        <button
          className={btn + ' flex-1'}
          disabled={busy || !end || range.to > end || !(range.to > range.from)}
          onClick={() => play(range)}
        >
          {ui('Play range')}
        </button>
      </div>
      <audio
        ref={audio}
        aria-label={ui('Radio monitor')}
        controls
        className={url ? 'mt-2 h-9 w-full' : 'hidden'}
        onPlay={stop}
      />
      <p className={'mt-1 ' + hint}>{ui('Scene + Bundle lanes · No camera audio. Guides stay out of export.')}</p>
    </div>
  );
}
function Profiles() {
  const { sequence: q, run } = useSession();
  const voices = q.session?.voices ?? [];
  const empty = {
    id: undefined,
    name: '',
    language: 'th',
    notes: '',
    permission: 'local' as 'local' | 'provider',
    referenceId: undefined,
  };
  const [form, set] = useState<
    Omit<import('../../models/productionSession').VoiceProfile, 'id' | 'track'> & { id?: string }
  >(empty);
  return (
    <div className="space-y-2">
      <div className={row}>
        {voices.map((v) => (
          <button className={btn} key={v.id} aria-pressed={v.id === form.id} onClick={() => set(v)}>
            A{v.track + 1} · {v.name}
          </button>
        ))}
        <button className={btn} aria-pressed={!form.id} onClick={() => set(empty)}>
          {ui('+ Speaker')}
        </button>
      </div>
      <div className={card}>
        <h4 className="font-semibold">{form.id ? ui('Voice profile') : ui('New voice track')}</h4>
        <label className="block">
          {ui('Character')}
          <input
            className={input}
            aria-label={ui('Character name')}
            value={form.name}
            maxLength={100}
            onChange={(e) => set({ ...form, name: e.target.value })}
          />
        </label>
        <label className="block">
          {ui('Language / accent')}
          <input
            className={input}
            value={form.language}
            maxLength={100}
            onChange={(e) => set({ ...form, language: e.target.value })}
          />
        </label>
        <label className="block space-y-1">
          <span>{ui('Dialogue voice · ElevenLabs')}</span>
          <select className={input} aria-label={ui('Character dialogue voice')} value={form.soundVoice ?? ''}
            onChange={e => set({ ...form, soundVoice: e.target.value || undefined })}>
            <option value="">{ui('Choose per request')}</option>
            {soundVoices.map(([name, id]) => <option key={id} value={id}>{name}</option>)}
          </select>
          <p className={hint}>{ui('Reuse this voice when you select the performer in Sound Studio.')}</p>
        </label>
        <MediaSelect
          kind="audio"
          label={ui('Voice reference (optional)')}
          value={form.referenceId ?? ''}
          onChange={(referenceId) => set({ ...form, referenceId: referenceId || undefined })}
        />
        {form.referenceId && <VoiceSample id={form.referenceId} />}
        <textarea
          className={input}
          placeholder={ui('Pronunciation, performance and consent notes')}
          aria-label={ui('Voice notes')}
          rows={3}
          value={form.notes}
          maxLength={10000}
          onChange={(e) => set({ ...form, notes: e.target.value })}
        />
        <Switch
          label={ui('Provider use cleared')}
          value={form.permission === 'provider'}
          change={(v) => set({ ...form, permission: v ? 'provider' : 'local' })}
        />
        <p className={hint}>
          {ui('Required for provider use, including a Seed voice reference. Leave off to keep this voice local. No audio is submitted here.')}
        </p>
        <button
          className={primary}
          disabled={!form.name.trim()}
          onClick={() => {
            if (run({ op: 'voice.save', voice: form })) set(empty);
          }}
        >
          {form.id ? ui('Save profile') : ui('Add voice track')}
        </button>
      </div>
    </div>
  );
}
function VoiceSample({ id }: { id: string }) {
  const { assets, stop } = useSession();
  return (
    <audio
      controls
      preload="none"
      aria-label={ui('Voice sample')}
      className="h-9 w-full"
      onPlay={stop}
      src={assets.find((a) => a.id === id)?.url}
    />
  );
}
function Beats({
  range,
  choose,
  id,
  setId,
}: {
  range: Span;
  choose: (span: Span) => void;
  id?: string;
  setId: (id?: string) => void;
}) {
  const { sequence: q, run, seek, select } = useSession();
  const [label, name] = useState(''),
    [intent, direct] = useState(''),
    [assetId, pick] = useState('');
  const beats = q.session?.beats ?? [];
  const selected = beats.find((b) => b.id === id);
  function addBeat() {
    const next = run({ op: 'beat.save', beat: { id: undefined, ...range, label, intent } });
    if (!next) return;
    const b = next.session.beats.find((b) => !beats.some((x) => x.id === b.id));
    setId(b.id);
    name('');
    direct('');
  }
  return (
    <div className="space-y-2">
      {beats.map((b) => (
        <button
          key={b.id}
          className={btn + ' flex w-full items-center gap-2 text-left'}
          aria-pressed={id === b.id}
          onClick={() => {
            choose({ from: b.from, to: b.to });
            setId(b.id);
            seek(seconds(b.from));
          }}
        >
          <span className="font-mono text-[11px] text-teal-200">
            {time(b.from)}–{time(b.to)}
          </span>
          <span className="min-w-0 flex-1 truncate">{b.label}</span>
        </button>
      ))}
      <div className={card}>
        {selected ? (
          <>
            <h4 className="break-words font-semibold">{selected.label}</h4>
            <p className={hint}>{selected.intent}</p>
            <details>
              <summary className="cursor-pointer py-2">{ui('Beat direction')}</summary>
              <ContextEditor key={selected.id + JSON.stringify(selected.context)} level="beat" id={selected.id} />
            </details>
            <div className={row}>
              <button
                className={btn}
                onClick={() => {
                  setId();
                  choose({ from: selected.to, to: selected.to + sample(5) });
                }}
              >
                {ui('Next beat')}
              </button>
              <button
                className={btn}
                onClick={() => {
                  if (run({ op: 'beat.remove', id: selected.id })) setId();
                }}
              >
                {ui('Remove')}
              </button>
            </div>
            <details>
              <summary className="cursor-pointer py-1">{ui('Edit beat')}</summary>
              <form
                className="space-y-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  const data = new FormData(e.currentTarget);
                  run({
                    op: 'beat.save',
                    beat: {
                      id: selected.id,
                      ...range,
                      label: String(data.get('label')),
                      intent: String(data.get('intent')),
                    },
                  });
                }}
              >
                <input
                  key={selected.id}
                  aria-label={ui('Edit beat title')}
                  className={input}
                  name="label"
                  maxLength={200}
                  defaultValue={selected.label}
                />
                <textarea
                  key={'note' + selected.id}
                  aria-label={ui('Edit beat intent')}
                  className={input}
                  name="intent"
                  defaultValue={selected.intent}
                />
                <button className={btn} type="submit">
                  {ui('Update beat and range')}
                </button>
              </form>
            </details>
          </>
        ) : (
          <>
            <input
              aria-label={ui('Beat title')}
              placeholder={ui('Beat title')}
              className={input}
              maxLength={200}
              value={label}
              onChange={(e) => name(e.target.value)}
            />
            <textarea
              aria-label={ui('Beat intent')}
              placeholder={ui('Action, intention or emotional turn')}
              className={input}
              rows={2}
              maxLength={10000}
              value={intent}
              onChange={(e) => direct(e.target.value)}
            />
            <button className={primary} disabled={!label.trim()} onClick={addBeat}>
              {ui('Add beat')}
            </button>
          </>
        )}
      </div>
      <div className={card}>
        <h4 className="font-semibold">{ui('Storyboard → animatic')}</h4>
        <p className={hint}>
          {ui('Place a picture on V1 for this range. Existing shots and scene audio stay at their times.')}
        </p>
        <MediaSelect kind="picture" label={ui('Storyboard picture')} value={assetId} onChange={pick} />
        <button
          className={primary}
          disabled={!assetId}
          onClick={() => {
            const next = run({ op: 'shot.add', assetId, range, beatId: selected?.id });
            if (!next) return;
            const c = next.clips.find((c) => !q.clips.some((v) => v.id === c.id));
            select(c.id);
            seek(seconds(range.from));
          }}
        >
          {ui('Place shot')}
        </button>
      </div>
    </div>
  );
}

const tabs = ['Cues', 'Beats', 'Voices', 'Context'] as const;
export function RadioPlay() {
  const { sequence: q, selectedIds, playhead, seek, select, switchPanel } = useSession();
  const selected = q.audio.find((a) => a.id === selectedIds[0]);
  const [tab, set] = useState<(typeof tabs)[number]>('Cues'),
    [id, open] = useState(selected?.id);
  const [beatId, setId] = useState<string>();
  const here = sample(playhead);
  const [range, choose] = useState<Span>(
    selected
      ? cueSpan(selected)
      : { from: here, to: Math.max(here + 1, Math.min(sceneEnd(q) || here + sample(5), here + sample(5))) },
  );
  const cue = q.audio.find((a) => a.id === id);
  const beat = q.session?.beats.find((b) => b.id === beatId);
  const visual = pictureClips(q).find((c) => c.id === selectedIds[0]);
  const [useIn, setShot] = useState<string>();
  const shot = pictureClips(q).find((c) => c.bundle && c.id === (useIn ?? visual?.id));
  function edit(id: string) {
    open(id);
    select(id);
    const a = q.audio.find((x) => x.id === id);
    if (a) {
      choose(cueSpan(a));
      seek(a.offset);
    }
  }
  useEffect(() => {
    if (tab === 'Cues' && selected) {
      open(selected.id);
      choose(cueSpan(selected));
    }
  }, [selected?.id, selected?.offset, selected?.start, selected?.end]);
  return (
    <div className="space-y-2">
      <Monitor range={range} />
      <Tabs items={tabs} value={tab} onChange={set} />
      {tab === 'Cues' && <SoundStudio key={cue?.id || 'scene'} initialCue={cue?.id} />}
      {tab === 'Voices' ? (
        <Profiles />
      ) : tab === 'Context' ? (
        <>
          <ContextEditor key={JSON.stringify(q.session?.context)} />
          {(['story', 'act'] as const).map((level) => (
            <details key={level}>
              <summary className="cursor-pointer p-2 capitalize">{ui(level)} {ui('defaults')}</summary>
              <ContextEditor key={JSON.stringify(q.session?.[level])} level={level} />
            </details>
          ))}
        </>
      ) : (
        <>
          <details open={tab === 'Beats' || undefined} className={card}>
            <summary className="cursor-pointer font-medium">
              {ui('Scene range ·')} {time(range.from)} – {time(range.to)}
            </summary>
            <RangeFields prefix="Scene" value={range} change={choose} />
            <div className={row}>
              <button className={btn} onClick={() => choose({ ...range, from: here })}>
                {ui('In here')}
              </button>
              <button className={btn} onClick={() => choose({ ...range, to: here })}>
                {ui('Out here')}
              </button>
              {cue && (
                <button className={btn} onClick={() => choose(cueSpan(cue))}>
                  {ui('Fit cue')}
                </button>
              )}
              {beat && (
                <button className={btn} onClick={() => choose({ from: beat.from, to: beat.to })}>
                  {ui('Fit beat')}
                </button>
              )}
            </div>
          </details>
          {tab === 'Beats' ? (
            <Beats range={range} choose={choose} id={beatId} setId={setId} />
          ) : (
            <>
              {cue?.cue ? (
                <CueEditor
                  key={[cue.id, cue.offset, cue.start, cue.end, cue.cue.text, cue.cue.performance].join('|')}
                  a={cue}
                  back={() => open(undefined)}
                />
              ) : (
                <>
                  {q.audio.length > 0 ? (
                    <CueList items={q.audio} open={edit} />
                  ) : (
                    <p className={hint}>
                      {ui('Start with Voices to create a track per character, or add sound directly from the Library.')}
                    </p>
                  )}
                  {beat && (
                    <div className={row}>
                      <span className="min-w-0 flex-1 truncate">{ui('Beat ·')} {beat.label}</span>
                      <button className={btn} onClick={() => setId(undefined)}>
                        {ui('Clear beat')}
                      </button>
                    </div>
                  )}
                  <AddAudio offset={here} beatId={beat?.id} after={edit} />
                </>
              )}
            </>
          )}
          {pictureClips(q).some((c) => c.bundle) && (
            <details>
              <summary className="cursor-pointer py-2 font-medium text-teal-200">{ui('Send dialogue to a shot')}</summary>
              <select
                aria-label={ui('Target Bundle')}
                className={input + ' mb-2'}
                value={shot?.id ?? ''}
                onChange={(e) => setShot(e.target.value)}
              >
                <option value="">{ui('Choose a Bundle')}</option>
                {pictureClips(q).map((c, i) =>
                  c.bundle ? (
                    <option key={c.id} value={c.id}>
                      {ui('Shot')} {i + 1} ·{' '}
                      {q.session?.beats.find((b) => b.id === c.bundle.draft.beatId)?.label ?? c.id.slice(0, 8)}
                    </option>
                  ) : null,
                )}
              </select>
              {shot && (
                <ShotReference key={shot.id + '-' + range.from + '-' + range.to} clipId={shot.id} initial={range} />
              )}
            </details>
          )}
          {visual && (
            <button className={btn} onClick={() => switchPanel('bundle')}>
              {ui('Open selected shot')}
            </button>
          )}
        </>
      )}
    </div>
  );
}
