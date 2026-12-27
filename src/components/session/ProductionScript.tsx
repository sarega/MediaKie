import React, { useMemo, useRef, useState } from 'react';
import { pictureClips, sample, type Span } from '../../models/productionSession';
import { inspectProductionPackage, packageLimit, refKind, type ScriptShot } from '../../models/productionPackage';
import {
  planProductionImport,
  scriptEntry,
  sourceStatus,
  type Remap,
  type ScriptInput,
} from '../../models/scriptImport';
import { SoundStudio } from './SoundStudio';
import {
  btn,
  card,
  hint,
  input,
  MediaSelect,
  primary,
  RangeFields,
  row,
  Switch,
  Tabs,
  useSession,
  ClockInput,
} from './controls';

function FieldDiff({ before, after }: { before: unknown; after: unknown }) {
  const value = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v));
  return (
    <div className="whitespace-pre-wrap break-words">
      <del className="block text-rose-300">{value(before)}</del>
      <ins className="block text-emerald-300 no-underline">{value(after)}</ins>
    </div>
  );
}
function ImportPanel({ select }: { select: (id: string) => void }) {
  const { sequence: q, notice, run } = useSession();
  const doc = q.session?.script;
  const [mode, setMode] = useState<'PromptPrim' | 'Manual'>(doc?.origin === 'manual' ? 'Manual' : 'PromptPrim');
  const [text, write] = useState(doc?.origin === 'manual' ? doc.source.scenes[0].summary : '');
  const [preview, show] = useState<{
    base: string;
    input: ScriptInput;
    plan: ReturnType<typeof planProductionImport>;
  }>();
  const [mapping, map] = useState<Remap[]>([]),
    [accept, confirm] = useState(false);
  const file = useRef<HTMLInputElement>();
  const root = useRef<HTMLDetailsElement>();
  const request = useRef(0);
  const review = (input: ScriptInput, pairs: Remap[] = []) => {
    try {
      notice('');
      confirm(false);
      const plan = planProductionImport(q, input, pairs);
      map(pairs);
      show({ base: JSON.stringify(q), input, plan });
    } catch (e) {
      show(undefined);
      notice(e.message);
    }
  };
  const plan = preview?.plan;
  const stale = !!preview && preview.base !== JSON.stringify(q);
  const submit = () => {
    if (!preview || stale) return;
    const next = run({ op: 'script.import', input: preview.input, mapping, acceptConflict: accept });
    if (next) {
      const imported = next.session.script;
      select(
        imported.slots.find((s) => s.shotId === plan.rows.find((r) => r.state !== 'same')?.id)?.id ??
          imported.slots[0]?.id,
      );
      show(undefined);
      root.current.open = false;
    }
  };
  return (
    <details ref={root} className={card} open={!doc}>
      <summary className="cursor-pointer py-1 font-semibold text-teal-100">
        {doc ? 'Review another revision' : 'Start a script'}
      </summary>
      {!doc && (
        <Tabs
          items={['PromptPrim', 'Manual'] as const}
          value={mode}
          onChange={(m) => {
            setMode(m);
            request.current++;
            show(undefined);
            notice('');
          }}
        />
      )}
      {mode === 'PromptPrim' ? (
        <>
          <p className={hint}>
            ProductionPackage v1 · UTF-8 JSON up to 2 MiB. Media stays in your Library. No uploads.
          </p>
          <input
            ref={file}
            className="hidden"
            type="file"
            accept=".json,application/json"
            aria-label="Production package file"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              const attempt = ++request.current;
              show(undefined);
              try {
                if (f.size > packageLimit) throw Error('Select a JSON file up to 2 MiB.');
                const text = new TextDecoder('utf-8', { fatal: true }).decode(await f.arrayBuffer());
                if (request.current === attempt) review({ pack: inspectProductionPackage(text) });
              } catch (e) {
                if (request.current === attempt) notice(e.message);
              }
            }}
          />
          <button className={btn} onClick={() => file.current.click()}>
            Choose package…
          </button>
        </>
      ) : (
        <>
          <p className={hint}>
            One shot per line. Write a direction, or separate character, dialogue and direction with |.
          </p>
          <textarea
            className={input}
            rows={6}
            aria-label="Manual script"
            placeholder="มายา | กลับมาแล้วเหรอ | เธอหันมองประตู"
            value={text}
            onChange={(e) => {
              write(e.target.value);
              show(undefined);
            }}
          />
          <button className={btn} disabled={!text.trim()} onClick={() => review({ manual: text })}>
            Inspect script
          </button>
        </>
      )}
      {plan && (
        <div
          className="min-w-0 space-y-2 break-words border-t border-neutral-700 pt-2"
          data-testid="package-preview"
        >
          <h4 className="font-semibold">
            {plan.pack.chapter.title} · {plan.pack.sourceRevision}
          </h4>
          <p className={hint}>{plan.pack.packageId}</p>
          <p>
            {plan.pack.scenes.length} scenes · {plan.rows.length} shots · {plan.pack.entities.length} entities
          </p>
          {plan.missing.length > 0 && (
            <p className="text-amber-200">
              Missing · {plan.missing.map((a) => a.name).join(', ')}. Relink after accepting.
            </p>
          )}
          {stale ? (
            <button className={btn} onClick={() => review(preview.input)}>
              Scene changed · review again
            </button>
          ) : plan.identical ? (
            <p role="status" className="text-teal-200">
              Already imported · no changes
            </p>
          ) : (
            <>
              {[...plan.sceneChanges, ...plan.deletedScenes].length > 0 && (
                <p>Changed scenes · {[...plan.sceneChanges, ...plan.deletedScenes].join(', ')}</p>
              )}
              {plan.removals.map((r) => (
                <label key={r.id} className="block rounded-md bg-amber-950/50 p-2">
                  Removed · {r.id} · {r.bundles.length} Bundles retained
                  <select
                    className={input}
                    aria-label={'Match ' + r.id}
                    value={r.target ?? ''}
                    onChange={(e) => {
                      const next = mapping.filter((p) => p.before !== r.id);
                      if (e.target.value) next.push({ before: r.id, after: e.target.value });
                      review(preview.input, next);
                    }}
                  >
                    <option value="">Keep separate</option>
                    {plan.rows
                      .filter((row) => row.state === 'new' || row.prior === r.id)
                      .map((row) => (
                        <option key={row.id} value={row.id}>
                          {r.suggestions.includes(row.id) ? 'Same paragraph · ' : ''}
                          {row.id} · {row.current.shot.description}
                        </option>
                      ))}
                  </select>
                </label>
              ))}
              {plan.rows
                .filter((r) => r.state !== 'same')
                .map((r) => (
                  <details className="rounded-md bg-neutral-950 p-2" key={r.id}>
                    <summary className="cursor-pointer">
                      {r.state} · {r.id} · {r.bundles.length} linked
                    </summary>
                    <p>{r.current.shot.description || r.current.shot.dialogue}</p>
                    {r.original &&
                      r.changes.map((k) => {
                        const scene = k.startsWith('scene.'),
                          field = scene ? k.slice(6) : k;
                        return (
                          <div key={k} className="py-1">
                            <span className={hint}>{k}</span>
                            <FieldDiff
                              before={(scene ? r.original.scene : r.original.shot)[field]}
                              after={(scene ? r.current.scene : r.current.shot)[field]}
                            />
                          </div>
                        );
                      })}
                    {!r.original && (
                      <p className={hint}>
                        {r.current.shot.videoPrompt ||
                          r.current.shot.visualPrompt ||
                          r.current.shot.generationIntent}
                      </p>
                    )}
                  </details>
                ))}
              <p className={hint}>
                Existing takes, edits and timing stay in place. Update each linked Bundle separately. Undo reverts
                this import.
              </p>
              {plan.conflict && (
                <div className="space-y-1 text-amber-200">
                  <p>Conflict · reused package ID or source revision with different content.</p>
                  <Switch label="Accept conflicting revision" value={accept} change={confirm} />
                </div>
              )}
              <button className={primary} disabled={plan.conflict && !accept} onClick={submit}>
                Accept script revision
              </button>
            </>
          )}
        </div>
      )}
    </details>
  );
}

function References() {
  const { sequence: q, run } = useSession();
  const doc = q.session.script;
  if (!doc.source.assets.length) return null;
  const missing = doc.source.assets.length - doc.links.length;
  return (
    <details className={card} open={missing > 0}>
      <summary className={'cursor-pointer py-1 ' + (missing ? 'text-amber-200' : '')}>
        References · {missing} missing
      </summary>
      <p className={hint}>
        Link by source ID and type. Check the file before choosing it. Clear to unlink. New links enter a Bundle as
        Guides.
      </p>
      {doc.source.assets.map((a) => {
        const id = doc.links.find((l) => l.refId === a.id)?.assetId;
        return (
          <div key={a.id} className="space-y-1 break-words">
            <p>
              {!id && <span className="text-amber-200">Missing · </span>}
              {a.name}
            </p>
            <p className={hint}>
              {a.id} · {a.mimeType} · {a.sizeBytes} B {a.checksum}
            </p>
            <MediaSelect
              label={'Relink ' + a.name}
              kind={refKind(a)}
              value={id ?? ''}
              onChange={(assetId) => run({ op: 'script.relink', refId: a.id, assetId: assetId || undefined })}
            />
          </div>
        );
      })}
    </details>
  );
}

function LinePanel({ slot, shot }: { slot: string; shot: ScriptShot }) {
  const { sequence: q, playhead, run, notice, switchPanel } = useSession();
  const lines = (['dialogue', 'narration', 'sound', 'music'] as const).filter((k) => shot[k]?.trim());
  const [line, pick] = useState(lines[0]),
    [recording, choose] = useState(''),
    [speaker, cast] = useState('');
  const [offset, at] = useState(sample(playhead)),
    [guide, setGuide] = useState(true);
  if (!line) return null;
  const spoken = line === 'dialogue' || line === 'narration';
  const script = { ...scriptEntry(q.session.script, slot).target, line, text: shot[line] };
  return (
    <div className={card}>
      <h4 className="font-semibold">Scene audio</h4>
      <div className={row}>
        {lines.map((k) => (
          <button
            key={k}
            className={btn + ' capitalize'}
            aria-pressed={line === k}
            onClick={() => {
              pick(k);
              choose('');
            }}
          >
            {k}
          </button>
        ))}
      </div>
      <p className="whitespace-pre-wrap break-words">{shot[line]}</p>
      <p className={hint}>
        Confirm timing{spoken ? ' and speaker' : ''} before placing. Use Radio Play to create voice profiles.
      </p>
      {spoken && (
        <SoundStudio
          key={line}
          initialScript={script}
          initialText={shot[line]}
          initialDepartment={line === 'dialogue' ? 'Dialogue' : 'Voice'}
        />
      )}
      <details className="space-y-2">
        <summary className="cursor-pointer py-1 text-teal-200">Use a Library recording</summary>
        <MediaSelect label="Script recording" kind="audio" value={recording} onChange={choose} />
        {spoken && (
          <select
            aria-label="Script speaker"
            className={input}
            value={speaker}
            onChange={(e) => cast(e.target.value)}
          >
            <option value="">Confirm speaker</option>
            {q.session.voices.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </select>
        )}
        <ClockInput label="Cue start" value={offset} change={at} />
        <Switch label="Guide only" value={guide} change={setGuide} />
        <button
          className={btn}
          disabled={!recording || (spoken && !speaker)}
          onClick={() => {
            const next = run({
              op: 'script.cue',
              slot,
              line,
              offset,
              assetId: recording,
              speakerId: speaker,
              guide,
            });
            if (next) {
              choose('');
              notice('Scene cue added. Listen in Radio Play.');
            }
          }}
        >
          Place cue
        </button>
      </details>
      <button className={btn} onClick={() => switchPanel('radio')}>
        Radio Play
      </button>
    </div>
  );
}
function ShotPanel({ slot }: { key?: string; slot: string }) {
  const { sequence: q, selectedIds, playhead, select, run, switchPanel, notice } = useSession();
  const doc = q.session.script;
  const { shot, scene, context, refs } = scriptEntry(doc, slot);
  const beat = q.session.beats.find((b) => b.script?.slot === slot);
  const [range, choose] = useState<Span>({
    from: beat?.from ?? sample(playhead),
    to: beat?.to ?? sample(playhead + (shot.duration || 4)),
  });
  const [picture, set] = useState(''),
    [direction, useDirection] = useState(false);
  const clips = pictureClips(q).filter((c) => c.bundle);
  const current = clips.find((c) => selectedIds.includes(c.id));
  const attached = clips.filter((c) => c.bundle.draft.script?.slot === slot);
  const entities = doc.source.entities.filter((e) =>
    [
      ...scene.locationRefs,
      ...scene.participatingCharacters,
      ...shot.characterRefs,
      ...shot.locationRefs,
      ...shot.propRefs,
    ].includes(e.id),
  );
  const open = (id: string) => {
    select(id);
    switchPanel('bundle');
  };
  return (
    <>
      <div className={card + ' break-words'}>
        <h4 className="font-semibold">{shot.description || shot.subject || scene.title}</h4>
        <p className={hint}>
          {shot.shotId} · {shot.duration ? shot.duration + 's suggested' : 'Time unconfirmed'}
        </p>
        {entities.length > 0 && <p>{entities.map((e) => e.title).join(' · ')}</p>}
        <details>
          <summary className="cursor-pointer py-1 text-teal-100">Source, prompts & direction</summary>
          <p className={hint}>
            {shot.sourceDocumentId} · {shot.sourceRevision} · paragraphs {shot.sourceParagraphIds.join(', ')} · text{' '}
            {shot.sourceTextRange.from}–{shot.sourceTextRange.to}
          </p>
          {Object.entries({
            ...context,
            action: shot.action,
            visual: shot.visualPrompt,
            motion: shot.motionPrompt,
            video: shot.videoPrompt,
            negative: shot.negativePrompt,
            intent: shot.generationIntent,
            audio: shot.audioIntent,
          })
            .filter(([, v]) => !!v)
            .map(([k, v]) => (
              <p key={k} className="mb-1 whitespace-pre-wrap">
                <span className={hint}>{k} · </span>
                {v}
              </p>
            ))}
          {refs.map((r, i) => (
            <p key={i} className={r.local ? hint : 'text-amber-200'}>
              {r.local ? 'Guide' : 'Missing'} · {r.role} · {r.assetId}
            </p>
          ))}
        </details>
        {attached.map((c) => (
          <button key={c.id} className={btn + ' w-full'} onClick={() => open(c.id)}>
            Open Bundle · {sourceStatus(doc, c.bundle.draft.script)} · {c.id.slice(0, 6)}
          </button>
        ))}
      </div>
      <LinePanel slot={slot} shot={shot} />
      <div className={card}>
        <h4 className="font-semibold">Beat & picture</h4>
        <RangeFields prefix="Script shot" value={range} change={choose} />
        <p className={hint}>Review this proposed range on the timeline. A Beat never trims a recording.</p>
        {beat ? (
          <p className={hint}>
            Beat · {beat.label} · {sourceStatus(doc, beat.script)}
          </p>
        ) : (
          <button className={btn} onClick={() => run({ op: 'script.beat', slot, range })}>
            Create Beat at range
          </button>
        )}
        <Switch label="Use script direction" value={direction} change={useDirection} />
        <p className={hint}>
          Keep local overrides and existing takes. New references and alternative prompts are Guides. Review them in
          the Bundle before Shooting.
        </p>
        {current && (
          <button
            className={btn + ' w-full'}
            onClick={() => {
              const next = run({ op: 'script.bind', slot, clipId: current.id, direction });
              if (next) open(current.id);
            }}
          >
            {current.bundle.draft.script?.slot === slot ? 'Update selected Bundle' : 'Link selected Bundle'}
          </button>
        )}
        <MediaSelect label="Storyboard or video" kind="picture" value={picture} onChange={set} />
        <button
          className={primary + ' w-full'}
          disabled={!picture}
          onClick={() => {
            const next = run({ op: 'script.storyboard', slot, assetId: picture, range, direction });
            if (next) {
              const clip = next.clips.find((c) => !q.clips.some((old) => old.id === c.id));
              if (clip) open(clip.id);
              else notice('Select the shot to open its Bundle.');
            }
          }}
        >
          Place new Bundle
        </button>
      </div>
    </>
  );
}

export function ProductionScript() {
  const { sequence: q, selectedIds, switchPanel } = useSession();
  const doc = q.session?.script;
  const [selected, pick] = useState<string>();
  const linked = pictureClips(q).find((c) => selectedIds.includes(c.id))?.bundle?.draft.script;
  const slot = doc?.slots.find((s) => s.id === (selected ?? linked?.slot)) ?? doc?.slots[0];
  const lookup = useMemo(() => new Map(doc?.slots.map((s) => [s.shotId, s.id])), [doc]);
  return (
    <div className="min-w-0 space-y-2" data-testid="production-script">
      <div className={row}>
        <button className={btn} onClick={() => switchPanel('radio')}>
          Radio Play
        </button>
        {doc && (
          <span className={hint}>
            {doc.origin === 'manual' ? 'Manual' : 'PromptPrim'} · revision {doc.revision}
          </span>
        )}
      </div>
      <ImportPanel select={pick} />
      {doc && (
        <>
          <div className={card}>
            <h4 className="break-words font-semibold">{doc.source.chapter.title}</h4>
            <p className={hint + ' break-words'}>
              {doc.source.project.title} · {doc.source.sourceRevision}
            </p>
            {slot ? (
              <select
                className={input}
                aria-label="Script shot"
                value={slot.id}
                onChange={(e) => pick(e.target.value)}
              >
                {doc.source.scenes.map((scene, i) => (
                  <optgroup key={scene.sceneId} label={i + 1 + ' · ' + (scene.title || scene.sceneId)}>
                    {scene.shots.map((sh, n) => (
                      <option key={sh.shotId} value={lookup.get(sh.shotId)}>
                        {i + 1}.{n + 1} · {(sh.description || sh.dialogue || sh.shotId).slice(0, 90)}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            ) : (
              <p>No shots in this chapter yet.</p>
            )}
          </div>
          <References />
          {slot && <ShotPanel key={slot.id + '-' + slot.version} slot={slot.id} />}
        </>
      )}
    </div>
  );
}
