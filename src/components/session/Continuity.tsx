import {ui} from '../../i18n';
import {getShootingCapability} from '../../models/shootingModels';
import {rememberVideoResolution,videoResolution,videoResolutionPreference} from '../../models/videoGenPreferences';
import React, { useEffect, useRef, useState } from 'react';
import { compileContinuation } from '../../models/shootingCompiler';
import {
  continuityChanges,
  continuityModels,
  inspectContinuity,
  type Continuation,
  type Choice,
} from '../../models/continuity';
import { renderShotSource } from '../../models/sessionSubmit';
import { sequenceGaps, sequenceLayout, timelineTimecode } from '../../models/sequence';
import { useModelManager } from '../../models/modelManager';
import { sample, sceneEnd } from '../../models/productionSession';
import { btn, primary, card, hint, input, row, Switch, useSession } from './controls';

function History() {
  const { sequence: q, assets, run, select, logs, store, switchPanel } = useSession();
  return (
    <>
      {q.session?.continuity?.map((r) => {
        const changes = continuityChanges(q, r, store);
        const job = logs?.find((l) => l.id === r.id);
        const result = assets.find((a) => a.generationLogId === r.id && a.kind === 'video');
        const placed = q.clips.find((c) => c.bundle?.draft.continuationId === r.id);
        const speed = (result?.metadata.duration * q.fps) / (r.endFrame - r.startFrame);
        return (
          <div key={r.id} className={card}>
            <div className={row}>
              <strong>
                {r.bridge ? ui('Bridge') : ui('Continue')} · {timelineTimecode(r.startFrame / q.fps, q.fps)}
              </strong>
              <span className={hint}>{r.credits} {ui('cr est.')}</span>
            </div>
            {changes.length > 0 && <p className="text-amber-300">{ui('Outdated ·')} {changes.join(', ')}</p>}
            <details>
              <summary className="cursor-pointer py-1">{ui('Saved direction')}</summary>
              <p className={hint + ' break-words whitespace-pre-wrap'}>{r.prompt}</p>
            </details>
            {result ? (
              <video className="w-full" src={result.url} controls preload="none" />
            ) : (
              <p className={hint}>
                {job?.error || job?.status || ui('Awaiting result · check Activity before retrying')}
              </p>
            )}
            {placed ? (
              <button
                className={btn}
                onClick={() => {
                  select(placed.id);
                  switchPanel('bundle');
                }}
              >
                {ui('Open Bundle')}
              </button>
            ) : (
              <div className={row}>
                {result && (
                  <button
                    className={primary}
                    disabled={!!changes.length || !speed}
                    onClick={() => {
                      const next = run({ op: 'continuity.place', id: r.id, assetId: result.id });
                      if (next) {
                        select(next.clips.find((c) => c.bundle?.draft.continuationId === r.id).id);
                        switchPanel('bundle');
                      }
                    }}
                  >
                    {ui('Place muted Bundle ·')} {speed.toFixed(3)}×
                  </button>
                )}
                <button
                  className={btn}
                  disabled={job?.status === 'generating'}
                  onClick={() => run({ op: 'continuity.discard', id: r.id })}
                >
                  {ui('Remove record only')}
                </button>
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}
function ReviewFrame({ blob, label }: { blob: Blob; label: string }) {
  const [url, set] = useState('');
  useEffect(() => {
    const src = URL.createObjectURL(blob);
    set(src);
    return () => URL.revokeObjectURL(src);
  }, [blob]);
  return (
    <figure className="min-w-0 flex-1">
      <img className="w-full rounded" src={url || undefined} alt={label} />
      <figcaption className={hint}>{label}</figcaption>
    </figure>
  );
}
export function Continuity() {
  const {
    sequence: q,
    projectId,
    gapLeft,
    selectedIds,
    playhead,
    assets,
    store,
    flush,
    notice,
    submitContinuation,
    listen,
  } = useSession();
  const layout = sequenceLayout(q.clips, q.fps);
  const gaps = sequenceGaps(q.clips, q.fps);
  const initial =
    gapLeft ||
    layout.find((x) => selectedIds.includes(x.clip.id))?.clip.id ||
    gaps.find((g) => playhead >= g.start && playhead <= g.end)?.beforeClip.id ||
    layout.filter((l) => l.offset <= playhead).at(-1)?.clip.id ||
    q.clips[0]?.id;
  const [leftId, pick] = useState(initial);
  const gap = gaps.find((g) => g.beforeClip.id === leftId);
  const [fit, toggle] = useState(!!gap),
    bridge = fit && !!gap;
  const [seconds, duration] = useState(Math.max(2, Math.min(30, Math.round(gap?.duration || 5))));
  const { disabledIds } = useModelManager();
  const models = continuityModels(disabledIds);
  const [modelId, model] = useState(models[0]?.logicalId ?? '');
  const [preferred, prefer] = useState(videoResolutionPreference);
  const selectedModel = models.find(m => m.logicalId === modelId);
  const capability = selectedModel && getShootingCapability(selectedModel.id);
  const resolution = videoResolution(capability?.supportedResolutions ?? [], capability?.defaultResolution, preferred);
  const [direction, write] = useState(''),
    [choices, choose] = useState<Continuation['choices']>({});
  const [ready, review] = useState<{ r: Continuation; frames: Blob[] }>(),
    [consent, allow] = useState(false),
    [busy, work] = useState('');
  const [sound, hear] = useState<Blob>(),
    [url, source] = useState('');
  const request = useRef<AbortController>();
  useEffect(() => {
    if (!sound) {
      source('');
      return;
    }
    const u = URL.createObjectURL(sound);
    source(u);
    return () => URL.revokeObjectURL(u);
  }, [sound]);
  useEffect(() => {
    review(undefined);
    allow(false);
    hear(undefined);
    return () => request.current?.abort();
  }, [q, leftId, bridge, seconds, modelId, resolution, direction, choices]);
  if (!q.clips.some((c) => c.id === leftId))
    return (
      <>
        <p>{ui('Select a shot on V1.')}</p>
        <History />
      </>
    );
  const info = inspectContinuity(q, leftId, bridge, seconds, store);
  const args = { leftId, bridge, seconds, modelId, resolution, direction, choices };
  const preview = async () => {
    const control = (request.current = new AbortController());
    try {
      const r = compileContinuation(q, args, [], undefined, store);
      work('Rendering frames…');
      const saved = await flush();
      if (JSON.stringify(q) !== JSON.stringify(saved?.studio?.sequence))
        throw Error('Save the current timeline first.');
      const frames: Blob[] = [];
      for (const [i, edge] of r.edges.entries())
        frames.push(
          await renderShotSource(projectId, saved.revision, q, edge.id, i ? 'first' : 'last', control.signal),
        );
      if (!control.signal.aborted) {
        review({ r, frames });
        notice('');
      }
    } catch (e) {
      if (!control.signal.aborted) notice(e.message);
    } finally {
      work('');
    }
  };
  const submit = async () => {
    if (!ready || !consent || busy) return;
    try {
      work('Saving references…');
      await submitContinuation(ready.r, ready.frames);
      notice(ready.r.bridge?'Submitted. The result will fill the gap automatically if the edit stays unchanged.':'Submitted. Review the result below before placing it.');
    } catch (e) {
      notice(e.message);
    } finally {
      work('');
      review(undefined);
      allow(false);
    }
  };
  const from = info.startFrame / q.fps,
    to = info.endFrame / q.fps;
  const tc = (v: number) => timelineTimecode(v, q.fps);
  return (
    <div className="space-y-2" data-testid="continuity">
      <div className={card}>
        <label>
          {ui('From shot · V1')}
          <select
            aria-label={ui('Continue from')}
            value={leftId}
            className={input}
            onChange={(e) => {
              const id = e.target.value;
              pick(id);
              choose({});
              const g = gaps.find((x) => x.beforeClip.id === id);
              toggle(!!g);
              duration(Math.max(2, Math.min(30, Math.round(g?.duration || 5))));
            }}
          >
            {layout.map((x, i) => (
              <option key={x.clip.id} value={x.clip.id}>
                {i + 1} · {assets.find((a) => a.id === x.clip.assetId)?.name}
              </option>
            ))}
          </select>
        </label>
        <div className={row}>
          <button className={btn} aria-pressed={!bridge} onClick={() => toggle(false)}>
            {ui('Continue Shot')}
          </button>
          <button className={btn} disabled={!gap} aria-pressed={bridge} onClick={() => toggle(true)}>
            {ui('Fit the Gap')}
          </button>
        </div>
        <p className="font-mono text-teal-200">
          {tc(from)} → {tc(to)}
        </p>
        <p className={hint}>
          {ui('Output ·')} {(to - from).toFixed(3)}{ui('s · V1 only. Keeps neighboring shots and Scene audio in place.')}
        </p>
        <select
          className={input}
          aria-label={ui('Continuity model')}
          value={modelId}
          onChange={(e) => model(e.target.value)}
        >
          {models.map((m) => (
            <option key={m.logicalId} value={m.logicalId}>
              {m.name}
            </option>
          ))}
        </select>
        <p className={hint}>
          {models.length
            ? ui('Only verified first / last frame models are listed.')
            : ui('Enable Wan 3.0 or HappyWan Prime in Model Manager.')}
        </p>
        {capability && <label>{ui('Resolution')}
          <select aria-label={ui('Continuity resolution')} className={input} value={resolution}
            onChange={e => { prefer(e.target.value); rememberVideoResolution(e.target.value); }}>
            {capability.supportedResolutions.map(r => <option key={r} value={r}>{r}</option>)}
          </select>
        </label>}
        <label>
          {ui('Generate seconds')}
          <input
            aria-label={ui('Generate seconds')}
            className={input}
            type="number"
            step="1"
            min="2"
            max="45"
            value={Number.isFinite(seconds) ? seconds : ''}
            onChange={(e) => duration(e.target.valueAsNumber || 0)}
          />
        </label>
        {bridge && Math.abs(seconds - (to - from)) > 0.0001 && (
          <p className="text-amber-300">
            {ui('Fit will use about')} {(seconds / (to - from)).toFixed(3)}{ui('× picture speed. Confirm the actual speed when placing.')}
          </p>
        )}
      </div>
      <div className={card}>
        <h4 className="font-semibold">{ui('Continuity')}</h4>
        {info.beats.map((b) => (
          <p className={hint} key={b.id}>
            {b.label} · {b.intent}
          </p>
        ))}
        {info.cues.length > 0 && (
          <>
            <p className={hint}>{ui('Nearby cues · monitor only')}</p>
            {info.cues.map((c) => (
              <p key={c.id} className="line-clamp-2 break-words">
                {c.cue.text || ui(c.cue.department)}
              </p>
            ))}
            <button
              className={btn}
              onClick={async () => {
                try {
                  hear(
                    await listen(
                      { from: Math.max(0, sample(from - 1)), to: Math.min(sceneEnd(q), sample(to + 1)) },
                      'radio',
                    ),
                  );
                } catch (e) {
                  notice(e.message);
                }
              }}
            >
              {ui('Listen across cut')}
            </button>
            {url && <audio src={url} controls autoPlay className="h-9 w-full" />}
          </>
        )}
        {info.fields.map(({ key, candidates, lock, conflict }) => {
          const o = choices[key],
            value = o?.value ?? candidates[0]?.value ?? '';
          const change = (use: Choice['use'], v?: string) => choose({ ...choices, [key]: { use, value: v } });
          return (
            <details key={key} open={conflict && !o} className="border-t border-neutral-800 py-1">
              <summary className="cursor-pointer py-1 capitalize break-words">
                {key} ·{' '}
                <span className={conflict && !o ? 'text-amber-300' : hint}>
                  {lock ? ui('Locked') : conflict && !o ? ui('Choose value') : o?.use || candidates[0]?.origin || ui('Unset')}
                </span>
                <span className="block truncate normal-case text-neutral-300">
                  {o?.use === 'exclude' ? ui('Excluded') : value}
                </span>
              </summary>
              {candidates.map((c, i) => (
                <button
                  key={i}
                  className={btn + ' mb-1 w-full break-words text-left'}
                  disabled={lock}
                  onClick={() => change('override', c.value)}
                >
                  {c.origin} · {c.value}
                </button>
              ))}
              {!lock && (
                <>
                  <input
                    className={input}
                    aria-label={ui('Override') + ' ' + key}
                    maxLength={1000}
                    value={value}
                    onChange={(e) => change('override', e.target.value)}
                  />
                  <div className={row}>
                    <button
                      className={btn}
                      disabled={!value}
                      aria-pressed={o?.use === 'lock'}
                      onClick={() => change('lock', value)}
                    >
                      {ui('Lock')}
                    </button>
                    <button className={btn} aria-pressed={o?.use === 'exclude'} onClick={() => change('exclude')}>
                      {ui('Exclude')}
                    </button>
                    <button
                      className={btn}
                      onClick={() => {
                        const next = { ...choices };
                        delete next[key];
                        choose(next);
                      }}
                    >
                      {ui('Reset')}
                    </button>
                  </div>
                </>
              )}
            </details>
          );
        })}
      </div>
      {info.previousPrompt && (
        <button className={btn} onClick={() => write([direction, info.previousPrompt].filter(Boolean).join('\n'))}>
          {ui('Append previous prompt')}
        </button>
      )}
      <textarea
        className={input}
        rows={4}
        aria-label={ui('Next shot direction')}
        placeholder={ui('What happens next?')}
        value={direction}
        onChange={(e) => write(e.target.value)}
      />
      {busy ? (
        <p role="status">{busy}</p>
      ) : !ready ? (
        <button className={primary} disabled={!flush || !models.length} onClick={preview}>
          {ui('Review frames & prompt')}
        </button>
      ) : (
        <div className={card}>
          <div className={row}>
            <ReviewFrame blob={ready.frames[0]} label={ui('Last of left')} />
            {ready.frames[1] && <ReviewFrame blob={ready.frames[1]} label={ui('First of right')} />}
          </div>
          <p className={hint}>{ui('Isolated shot comp at 720p. Overlays, titles, transitions and audio are excluded.')}</p>
          <p className="break-words whitespace-pre-wrap">{ready.r.prompt}</p>
          <details>
            <summary className="cursor-pointer py-1">{ui('Model settings')}</summary>
            <pre className="whitespace-pre-wrap break-all">{JSON.stringify(ready.r.params, null, 2)}</pre>
          </details>
          <p>{ui('Est.')} {ready.r.credits} {ui('credits · Kie')}</p>
          <Switch label={ui('Allow frames and charges')} value={consent} change={allow} />
          <button
            className={primary}
            disabled={!consent || !models.some((m) => m.logicalId === modelId)}
            onClick={submit}
          >
            {ui('Generate shot')}
          </button>
        </div>
      )}
      <History />
    </div>
  );
}
