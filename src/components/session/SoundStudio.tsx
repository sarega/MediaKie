import {ui} from '../../i18n';
import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { sequenceLayout } from '../../models/sequence';
import { CameraSound } from './CameraSound';
import { SoundPlacement } from './SoundPlacement';
import { SoundCuePanel, type SoundOptions } from './SoundCuePanel';
import type { SoundPreset } from './SoundCueReview';
import { AudioLines } from 'lucide-react';
import { jsonRequest } from '../../generation/client';
import { soundModels, soundVoices, type SoundMode } from '../../models/shootingModels';
import { planSound } from '../../models/shootingCompiler';
import { matchingStems, soundOutputs, soundPrompt, soundRangePicture, soundStale, type SoundRequest } from '../../models/soundPlan';
import { departments, pictureLocation, sample, type Department } from '../../models/productionSession';
import type { ProductionAsset } from '../../models/assets';
import {validProductionSoundDraft,type ProductionSoundDraft} from '../../models/productionSoundHandoff';
import { useModelManager } from '../../models/modelManager';
import { MODEL_REGISTRY } from '../../models/registry';
import { btn, primary, card, row, hint, input, Switch, MediaSelect, time, useSession } from './controls';

function Result({ r, asset, stem }: { key?: string; r: SoundRequest; asset: ProductionAsset; stem?: string }) {
  const { sequence: q, run } = useSession();
  const [bus, change] = useState<Department>(
    stem === 'speaker' ? 'Dialogue' : stem === 'bgm' ? 'Music' : stem === 'sfx' ? 'SFX' : r.department,
  );
  const picture = asset.kind === 'video',
    outdated = soundStale(q, r);
  const clip = r.clipId ? pictureLocation(q, r.clipId)?.clip : undefined;
  const lanes = clip ? clip.bundle?.draft.audio : q.audio;
  const placed = picture
    ? clip?.takeStack?.imports?.some((i) => i.assetId === asset.id)
    : lanes?.some((a) => a.cue?.takes.some((t) => t.assetId === asset.id));
  const add = (asTake: boolean) => run({ op: 'sound.place', id: r.id, assetId: asset.id, department: bus, asTake });
  return (
    <div className="space-y-1 border-t border-neutral-700 pt-2">
      <p className="truncate">
        {stem && stem + ' · '}
        {asset.name} · {asset.metadata.duration?.toFixed(2)}{ui('s')}
      </p>
      {picture ? (
        <video className="w-full" controls preload="none" src={asset.url} />
      ) : (
        <audio className="w-full h-9" controls preload="none" src={asset.url} />
      )}
      {!picture && !placed && (
        <select
          className={input}
          aria-label={ui('Result department')}
          value={bus}
          onChange={(e) => change(e.target.value as Department)}
        >
          {departments.map((d) => (
            <option key={d} value={d}>{ui(d)}</option>
          ))}
        </select>
      )}
      {placed ? (
        <span className="text-teal-300">{ui('In session')}</span>
      ) : r.range && !picture && !outdated ? (
        <SoundPlacement key={JSON.stringify([r.id, asset.id, r.range, bus])}
          command={{ op: 'sound.place', id: r.id, assetId: asset.id, department: bus, asTake: false }}
          range={r.range} duration={asset.metadata.duration} guide={r.mode === 'guide'} />
      ) : (
        <div className={row}>
          <button className={btn} disabled={outdated} onClick={() => add(false)}>
            {picture ? ui('Add picture take') : r.mode === 'guide' ? ui('Add as guide') : ui('Add lane')} · {time(r.offset)}
          </button>
          {r.audioId && !picture && r.mode !== 'guide' && (
            <button className={btn} disabled={outdated} onClick={() => add(true)}>
              {ui('Add alternate take')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
function ResultList({ clipId }: { clipId?: string }) {
  const { sequence: q, assets, logs, run } = useSession();
  return (
    <>
      {q.session?.soundRequests
        ?.filter((r) => r.clipId === clipId)
        .map((r) => {
          const log = logs?.find((l) => l.id === r.id);
          const results = soundOutputs(r, assets);
          return (
            <div key={r.id} className={card}>
              <div className={row}>
                <strong>{ui(soundModels[r.mode].label)}</strong>
                {soundStale(q, r) && <span className="text-amber-300">{ui('Outdated · review in Library')}</span>}
              </div>
              <p className="line-clamp-2 whitespace-pre-wrap break-words text-neutral-300">{r.text}</p>
              <details>
                <summary className="cursor-pointer py-1 text-neutral-400">{ui('Request ·')} {r.id.slice(0, 8)}</summary>
                <p className={hint + ' break-words'}>
                  {[r.model, r.voice, r.cost, soundPrompt(r), ...r.sourceIds].filter(Boolean).join(' · ')}
                </p>
                <button className={btn} onClick={() => run({ op: 'sound.discard', id: r.id })}>
                  {ui('Remove record only')}
                </button>
              </details>
              {!results.length && (
                <p className={hint}>
                  {log?.error ||
                    (log?.status === 'generating'
                      ? ui('Generating…')
                      : ui('No local result yet. Check Activity or provider history before retrying.'))}
                </p>
              )}
              {results.map((a) => (
                <Result key={a.id} r={r} asset={a} stem={log?.stemKinds?.[a.outputIndex]} />
              ))}
            </div>
          );
        })}
    </>
  );
}
const soundTabs = ['Astra cues', 'Generate', 'Takes'] as const;
export function SoundStudio({
  clipId,
  initialCue,
  initialText = '',
  initialDepartment,
  initialScript,
  soundDraft,
  consumeSoundDraft,
  timeline = false,
}: {
  key?: string;
  timeline?: boolean;
  clipId?: string;
  initialCue?: string;
  initialText?: string;
  initialDepartment?: Department;
  initialScript?: import('../../models/scriptImport').ScriptLine;
  soundDraft?:ProductionSoundDraft;
  consumeSoundDraft?:()=>void;
}) {
  const { sequence: q, projectId, revision, studio, playhead, assets, submitSound, notice, soundRange, selectedIds, selectSoundRange } = useSession();
  const [tab, setTab] = useState<typeof soundTabs[number]>('Astra cues');
  const [preset, setPreset] = useState<SoundPreset>();
  const workspace = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    workspace.current?.querySelectorAll('audio').forEach(a => a.pause());
    workspace.current?.closest('aside')?.scrollTo(0, 0);
  }, [tab]);
  const loc = clipId ? pictureLocation(q, clipId) : undefined;
  const range = timeline ? preset?.range ?? soundRange : undefined;
  const rangePicture = range ? soundRangePicture(q, range)?.clip : undefined;
  const picture = rangePicture ?? loc?.clip;
  const rangeDuration = range ? (range.to - range.from) / 48000 : undefined;
  const lanes = timeline ? [] : (loc ? loc.clip.bundle.draft.audio : q.audio).filter((a) => a.cue);
  const initial = lanes.find((a) => a.id === initialCue);
  const [mode, setMode] = useState<SoundMode>('guide'),
    [audioId, target] = useState(initial?.id ?? '');
  const [text, write] = useState(initialText || initial?.cue?.text || ''),
    [speaker, cast] = useState(initial?.cue?.speakerId ?? '');
  const [voice, chooseVoice] = useState<string>(q.session?.voices.find(v => v.id === speaker)?.soundVoice ?? soundVoices[0][1]),
    [local, chooseLocal] = useState('');
  const [duration, seconds] = useState(Math.max(0.5, Math.min(30, rangeDuration ?? loc?.duration ?? 4))),
    [source, chooseSource] = useState('');
  const [opts, options] = useState<SoundOptions>(),
    [busy, setBusy] = useState(false),
    [review, setReview] = useState<SoundRequest>(),
    [consent, allow] = useState(false);
  const [bus, route] = useState<Department>(initialDepartment || 'Voice');
  const { disabledIds } = useModelManager();
  const model = soundModels[mode],
    mac = mode === 'guide',
    direct = model.provider === 'ElevenLabs';
  const enabled = !disabledIds.includes(MODEL_REGISTRY.find((m) => m.id === model.model)?.logicalId);
  const cue = lanes.find((a) => a.id === audioId);
  const offset = range?.from ?? sample(cue?.offset ?? loc?.clip.start ?? playhead);
  const sourceNeeded = mode === 'stems' || mode === 'voice' || mode === 'lips';
  const video = assets.find((a) => a.id === picture?.assetId)?.kind === 'video';
  const modes: SoundMode[] = timeline ? ['guide', 'dialogue', 'voice', 'effects', 'soundtrack', 'stems'] : Object.keys(soundModels) as SoundMode[];
  const cameraMode = timeline && (mode === 'voice' || mode === 'stems');
  const seedMix = timeline && mode === 'soundtrack';
  const performer = q.session?.voices.find(v => v.id === speaker);
  const reference = seedMix && performer?.referenceId
    ? assets.find(a => a.id === performer.referenceId && a.kind === 'audio') : undefined;
  const stems = timeline && mode === 'voice' && range ? matchingStems(q, assets, range) : [];
  const profileVoice = (id: string) => q.session?.voices.find(v => v.id === id)?.soundVoice;
  const requiresRange = cameraMode && !range;
  const needsText = mode !== 'lips' && mode !== 'voice';
  const takes = q.session?.soundRequests?.filter((r) => r.clipId === clipId) ?? [];
  useEffect(() => {
    let live = true;
    const load = () => jsonRequest('/api/projects/' + encodeURIComponent(projectId) + '/sequence/sound-options')
      .then(v => { if (live) options({
        voices: Array.isArray(v.voices) ? v.voices : [], direct: !!v.direct,
        local: !!v.local, desktop: !!v.desktop, openai: !!v.openai, kie: !!v.kie, capped: !!v.capped,
      }); })
      .catch(() => { if (live) options({ direct: false, voices: [], local: false, desktop: false, openai: false, kie: false, capped: false }); });
    void load();
    window.addEventListener('studio-providers-changed', load);
    return () => { live = false; window.removeEventListener('studio-providers-changed', load); };
  }, [projectId]);
  useEffect(() => {
    setReview(undefined);
    allow(false);
  }, [mode, text, source, voice, speaker, audioId, duration, local, bus, clipId, q]);
  useEffect(() => {
    setReview(undefined);
    allow(false);
    if (rangeDuration !== undefined) seconds(Math.max(0.5, Math.min(30, rangeDuration)));
  }, [range?.from, range?.to]);
  useEffect(() => {
    setPreset(undefined);
    if (timeline) chooseSource('');
    setReview(undefined);
    allow(false);
  }, [soundRange?.from, soundRange?.to]);
  const acceptedSound=useRef<ProductionSoundDraft>();
  useEffect(()=>{
    if(!soundDraft){acceptedSound.current=undefined;return;}
    if(!timeline||!consumeSoundDraft||acceptedSound.current===soundDraft)return;
    acceptedSound.current=soundDraft;
    // A draft is only a local editable receipt. Recheck the current project
    // and sequence; never submit, keep old references or carry consent over.
    if(!validProductionSoundDraft(soundDraft,projectId,revision,studio?.activeSequence?.id??'main',q)){
      notice('The project changed. Review the production proposal again.');consumeSoundDraft();return;
    }
    if(busy){notice('Finish the current generation before opening a production draft.');consumeSoundDraft();return;}
    if(soundRange){notice('The project changed. Review the production proposal again.');consumeSoundDraft();return;}
    if(soundDraft.offset!==undefined&&Math.abs(soundDraft.offset-playhead)>1/q.fps){
      notice('The project changed. Review the production proposal again.');consumeSoundDraft();return;
    }
    setPreset(undefined);setReview(undefined);allow(false);
    setMode('effects');write(soundDraft.text);seconds(soundDraft.duration);route(soundDraft.department);
    target('');cast('');chooseVoice(soundVoices[0][1]);chooseLocal('');chooseSource('');
    setTab('Generate');notice('');consumeSoundDraft();
  },[soundDraft,projectId,revision,studio?.activeSequence?.id,q,busy,soundRange,playhead]);
  function applyPreset(p: SoundPreset) {
    setPreset(p);
    setReview(undefined);
    allow(false);
    setMode(p.mode);
    write(p.text);
    route(p.department);
    cast('');
    chooseVoice(soundVoices[0][1]);
    chooseSource('');
    seconds(Math.max(.5, Math.min(30, (p.range.to - p.range.from) / 48000)));
    setTab('Generate');
    notice('');
  }
  const language = q.session?.voices.find((v) => v.id === speaker)?.language || 'th';
  const selectedVoice =
    local ||
    opts?.voices.find((v) => v.locale.startsWith(language.split('-')[0]))?.name ||
    opts?.voices[0]?.name ||
    '';
  function prepare() {
    try {
      const r = planSound(q, assets, {
        mode,
        script: audioId ? undefined : initialScript,
        clipId,
        offset,
        range,
        sheetId: preset?.sheetId,
        text: needsText ? text : '',
        voice: mac ? selectedVoice : mode === 'voice' || mode === 'dialogue' ? voice : '',
        speakerId: speaker || undefined,
        sourceId: sourceNeeded || seedMix ? source || undefined : undefined,
        audioId: audioId || undefined,
        department: bus,
        duration,
      });
      setReview(r);
      notice('');
    } catch (e) {
      notice(e.message);
    }
  }
  async function submit() {
    if (!review || busy) return;
    setBusy(true);
    try {
      await submitSound(review, consent);
      if (seedMix) chooseSource('');
      if (timeline) setTab('Takes');
      notice(timeline ? '' : 'Request saved. Review the result before placing it.');
    } catch (e) {
      notice(e.message);
    } finally {
      setReview(undefined);
      allow(false);
      setBusy(false);
    }
  }
  const form = (
    <>
      {preset && <div className={row}>
        <span className="mr-auto text-teal-200">{ui(preset.department)} · {time(range.from)}–{time(range.to)}</span>
        <button className={btn} onClick={() => { setPreset(undefined); chooseSource(''); setReview(undefined); allow(false); }}>{ui('Use full range')}</button>
      </div>}
      <select
        className={input}
        aria-label={ui('Sound operation')}
        value={mode}
        onChange={(e) => {
          const next = e.target.value as SoundMode;
          setMode(next);
          chooseSource('');
          chooseVoice(profileVoice(speaker) ?? soundVoices[0][1]);
          route(next === 'effects' ? (preset?.mode === 'effects' ? preset.department : 'Foley') :
            next === 'guide' && preset?.department !== 'Dialogue' ? 'Voice' : 'Dialogue');
          if (next === 'stems') write('Separate dialogue, sound effects and background music.');
          else if (mode === 'stems') write(preset?.text || cue?.cue?.text || initialText);
        }}
      >
        {modes.map((m) => (
          <option key={m} disabled={!video && (m === 'lips' || m === 'soundtrack')} value={m}>
            {ui(soundModels[m].label)}
          </option>
        ))}
      </select>
      <p className={hint}>
        {mac
          ? ui('Local macOS speech · guide only. Excluded from Final.')
          : direct
            ? ui('ElevenLabs direct · separate API billing.')
            : 'Kie · ' + ui(model.label)}
      </p>
      {timeline && !video && !cameraMode && <p className={hint}>{ui('For Video to Audio, mark In and Out inside one V1 video clip.')}</p>}
      {!!lanes.length && (
        <select
          aria-label={ui('Sound target')}
          className={input}
          value={audioId}
          onChange={(e) => {
            target(e.target.value);
            const a = lanes.find((a) => a.id === e.target.value);
            if (a) {
              write(a.cue.text);
              cast(a.cue.speakerId ?? '');
              chooseVoice(profileVoice(a.cue.speakerId) ?? soundVoices[0][1]);
              route(a.cue.department);
            }
          }}
        >
          <option value="">{ui('New sound at')} {loc ? ui('shot start') : ui('playhead')}</option>
          {lanes.map((a) => (
            <option key={a.id} value={a.id}>
              {ui(a.cue.department)} · {a.cue.text || time(sample(a.offset))}
            </option>
          ))}
        </select>
      )}
      {!!q.session?.voices.length && (
        <select
          className={input}
          aria-label={ui('Sound performer')}
          value={speaker}
          onChange={(e) => {
            cast(e.target.value);
            if (seedMix) chooseSource('');
            chooseVoice(profileVoice(e.target.value) ?? soundVoices[0][1]);
            chooseLocal('');
          }}
        >
          <option value="">{ui('No assigned performer')}</option>
          {q.session.voices.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name} · {ui(v.permission)}
            </option>
          ))}
        </select>
      )}
      {speaker && (mode === 'voice' || mode === 'dialogue') && profileVoice(speaker) && (
        <p className={hint}>{voice === profileVoice(speaker) ? ui('Using the character’s saved voice.') : ui('Voice overridden for this take.')}</p>
      )}
      {mac && (
        <select
          className={input}
          aria-label={ui('Mac voice')}
          value={selectedVoice}
          onChange={(e) => chooseLocal(e.target.value)}
        >
          {opts?.voices.map((v) => (
            <option key={v.name + v.locale} value={v.name}>
              {v.name} · {v.locale}
            </option>
          ))}
        </select>
      )}
      {mode === 'dialogue' && (
        <select
          aria-label={ui('Dialogue voice')}
          className={input}
          value={voice}
          onChange={(e) => chooseVoice(e.target.value)}
        >
          {soundVoices.map(([n, v]) => (
            <option value={v} key={v}>
              {n}
            </option>
          ))}
        </select>
      )}
      {mode === 'voice' && (
        <label>
          {ui('ElevenLabs Voice ID')}
          <input className={input} value={voice} onChange={(e) => chooseVoice(e.target.value)} />
        </label>
      )}
      {cameraMode && (
        <>
          {mode === 'voice' && <p className={hint}>{ui('Keep the words and delivery. Choose Dialogue to change the script. For a mixed recording separate stems first.')}</p>}
          {mode === 'stems' && <p className={hint}>{ui('Separate the original recording. Keep the background stems and use a dialogue stem for Speech to speech.')}</p>}
          {requiresRange ? <p className="text-amber-200">{ui('Mark In and Out on V1 to choose camera audio.')}</p> :
            <>
              {mode === 'voice' && !!stems.length && (
                <select aria-label={ui('Voice source')} className={input} value={source} onChange={e => chooseSource(e.target.value)}>
                  <option value="">{ui('Original V1 audio')}</option>
                  {stems.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              )}
              {source ? <>
                <p className={hint}>{ui('Sends this whole separated stem from the same range.')}</p>
                <audio className="h-9 w-full" controls preload="none" src={stems.find(a => a.id === source)?.url} />
              </> : <CameraSound range={range} />}
            </>}
        </>
      )}
      {sourceNeeded && !cameraMode && (
        <>
          <MediaSelect
            label={mode === 'stems' && video ? ui('Original audio of picture comp') : ui('Choose source audio')}
            kind="audio"
            value={source}
            onChange={chooseSource}
          />
          <p className={hint}>
            {source
              ? ui('Sends the entire recording, including any unused portions.')
              : mode === 'stems' && video
                ? ui('Extract original camera audio from the visible edit only.')
                : ui('Choose a recording you have permission to send.')}
          </p>
        </>
      )}
      {needsText && (
        <textarea
          className={input}
          rows={4}
          aria-label={ui('Sound script')}
          value={text}
          onChange={(e) => write(e.target.value)}
          placeholder={
            mode === 'soundtrack'
              ? ui('Describe timing and quote the line, e.g. “I\'m back.”')
              : mode === 'effects'
                ? ui('Sound and texture')
                : ui('Spoken text')
          }
        />
      )}
      {mode === 'effects' && (
        <label>
          {ui('Length · seconds')}
          {rangeDuration !== undefined && rangeDuration < .5 && <p className={hint}>{ui('Minimum 0.5s. Trim or fit the result to the cue.')}</p>}
          <input
            type="number"
            min=".5"
            max="30"
            step=".1"
            className={input}
            value={duration}
            onChange={(e) => seconds(e.target.valueAsNumber)}
          />
        </label>
      )}
      {mode === 'soundtrack' && (
        <>
          <p className={hint}>{ui('One mixed soundtrack. Dialogue is required. The picture stays unchanged.')}</p>
          {seedMix && (reference && performer.permission === 'provider' ? (
            <div className="space-y-1">
              <Switch label={ui('Use performer reference')} value={source === reference.id}
                change={use => chooseSource(use ? reference.id : '')} />
              <p className={hint + ' break-words'}>{ui('First speaker only ·')} {reference.name} · {reference.metadata.duration?.toFixed(2)}{ui('s')}</p>
              {source && <>
                <audio className="h-9 w-full" controls preload="none" src={reference.url} />
                <p className="text-xs text-amber-200">{ui('Sends the whole voice reference in addition to the silent video. Use only with permission.')}</p>
              </>}
            </div>
          ) : <p className={hint}>{ui('For a consistent first speaker, select a performer cleared for provider use with a 2–30s MP3 or WAV in their Voice profile.')}</p>)}
        </>
      )}
      {mode === 'lips' && (
        <p className={hint}>{ui('New 25 fps picture take. No replacement until you choose the take.')}</p>
      )}
      {direct && !opts?.direct ? (
        <p className={hint}>
          {ui('Add an ElevenLabs key in Settings → General on the host computer.')}
        </p>
      ) : mac && !selectedVoice ? (
        <p className={hint}>{opts ? ui('Install a macOS system voice, or choose Dialogue.') : ui('Loading voices…')}</p>
      ) : !enabled ? (
        <p className={hint}>{ui('Enable this model in Model Manager.')}</p>
      ) : review && (!timeline || (review.range?.from === range?.from && review.range?.to === range?.to)) ? (
        <div className="space-y-2 border-l-2 border-teal-500 pl-2">
          <div>
            {model.provider} · {review.voice} {ui('· Est.')} {review.cost}
          </div>
          {review.range && <p className={hint}>{ui('Place at')} {time(review.range.from)} {ui('· trim at')} {time(review.range.to)} {ui('if needed')}</p>}
          <p className={hint + ' whitespace-pre-wrap break-words'}>{soundPrompt(review)}</p>
          {review.picture && (
            <p>
              {mode === 'stems' || mode === 'voice' ? ui('Original sound only') : seedMix && review.sourceId
                ? ui('Silent picture + full voice reference') : mode === 'lips' ? ui('Silent picture + audio') : ui('Silent picture only')} · {review.duration.toFixed(3)}{ui('s')}
              {picture && ' ' + ui('· Comp') + ' ' + (picture.takeStack?.active || ui('original'))}
            </p>
          )}
          {review.sourceIds.map((id) => (
            <p key={id} className={hint + ' truncate'}>
              {assets.find((a) => a.id === id)?.name}
            </p>
          ))}
          {!mac && <Switch label={ui('Allow provider and charges')} value={consent} change={allow} />}
          <div className={row}>
            <button className={primary} disabled={!submitSound || busy || (!mac && !consent)} onClick={submit}>
              {mac ? ui('Make guide') : ui('Submit once')}
            </button>
            <button className={btn} onClick={() => setReview(undefined)}>
              {ui('Cancel')}
            </button>
          </div>
        </div>
      ) : (
        <button className={primary} disabled={busy || requiresRange || (mode === 'soundtrack' && !video)} onClick={prepare}>
          {busy ? ui('Preparing…') : ui('Review sound request')}
        </button>
      )}
    </>
  );
  if (!timeline) return (
    <details className={card} data-testid="sound-studio">
      <summary className="cursor-pointer py-1 font-semibold text-teal-200">
        <AudioLines size={15} className="mr-1 inline" />
        {ui('Generate sound')} {takes.length ? '· ' + takes.length : ''}
      </summary>
      {form}
      <ResultList clipId={clipId} />
    </details>
  );
  const layout = sequenceLayout(q.clips, q.fps);
  const targetClip = layout.find(({clip}) => selectedIds.includes(clip.id)) ??
    layout.find(({offset, duration}) => offset <= playhead && playhead < offset + duration);
  const targetName = assets.find(a => a.id === targetClip?.clip.assetId)?.name;
  return (
    <section ref={workspace} data-testid="sound-studio" className="space-y-2">
      <div className={row}>
        <div className="mr-auto min-w-0">
          <div className="font-mono text-xs text-teal-100">{soundRange
            ? time(soundRange.from) + '–' + time(soundRange.to) + ' · ' + time(soundRange.to - soundRange.from)
            : ui('Mark In / Out')}</div>
          {!soundRange && <p className={hint}>{ui('Use I and O on the timeline')}</p>}
        </div>
        <button className={btn} disabled={!targetClip || !selectSoundRange} title={targetName}
          onClick={() => selectSoundRange({
            from: sample(targetClip.offset), to: sample(targetClip.offset + targetClip.duration),
          })}>{ui('Use clip')}</button>
      </div>
      <div role="group" aria-label={ui('Sound workflow')} className="grid grid-cols-3 gap-1">
        {soundTabs.map(name => <button className="min-h-9 min-w-0 rounded-md border border-neutral-700 px-0.5 text-[11px] font-medium text-neutral-300 hover:bg-neutral-800 aria-pressed:border-teal-500 aria-pressed:bg-teal-950 aria-pressed:text-teal-100" key={name} aria-pressed={tab === name}
          onClick={() => { setTab(name); notice(''); setReview(undefined); allow(false); }}>
          {name}{name === 'Takes' && takes.length ? ' · ' + takes.length : ''}
        </button>)}
      </div>
      <SoundCuePanel active={tab === 'Astra cues'} options={opts} generate={applyPreset} />
      {tab === 'Generate' && <div className={card}>
        {!range && <p className={hint}>{ui('New sound starts at the playhead ·')} {time(offset)}</p>}
        {form}
      </div>}
      {tab === 'Takes' && (takes.length ? <ResultList /> :
        <p className={hint}>{ui('Generated sounds will appear here. Import returned WAVs on their cue sheet.')}</p>)}
    </section>
  );
}
