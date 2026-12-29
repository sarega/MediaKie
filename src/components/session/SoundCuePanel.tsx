import {ui} from '../../i18n';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  cueEstimate, cueFrameIndices, currentSoundSheet, makeSoundSheet, maxCueFileBytes, maxCueSeconds,
  parseCueFile, readCueReply, reviewedSoundBrief, soundProxy, soundSheetStale, type CueEngine, type SoundSheet,
} from '../../models/soundCues';
import type { Span } from '../../models/productionSession';
import { btn, card, hint, input, primary, row, Switch, time, useSession } from './controls';
import { SoundCueReview, type SoundPreset } from './SoundCueReview';

export type SoundOptions = {
  voices: { name: string; locale: string }[];
  direct: boolean;
  openai: boolean;
  kie: boolean;
  capped: boolean;
  local: boolean;
  desktop: boolean;
};
const labels = { openai: 'OpenAI · video', kie: 'Kie · stills', codex: 'Codex' };
const sameRange = (a: Span, b: Span) => !!a && !!b && a.from === b.from && a.to === b.to;
const sheetName = (s: SoundSheet) => [time(s.range.from) + '–' + time(s.range.to), labels[s.engine],
  s.id.slice(0, 6)].join(' · ');

function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function CueRequest({ options, busy, send, startLocal }: {
  options: SoundOptions;
  busy: boolean;
  send: (s: SoundSheet, open?: boolean, askForAudio?: boolean) => void;
  startLocal: (s: SoundSheet) => void;
}) {
  const { sequence, soundRange: range, assets } = useSession();
  const [provider, choose] = useState<CueEngine>();
  const engine = provider ?? (options?.openai && !options.capped ? 'openai' : 'codex');
  const [askForAudio, ask] = useState(false);
  const [original, include] = useState(false);
  const [direction, write] = useState('');
  const [consent, allow] = useState<SoundSheet>();
  const paid = engine !== 'codex';
  const stills = engine === 'kie';
  const { sheet, sources, error } = useMemo(() => {
    if (!range) return { error: 'Mark In and Out or choose a V1 video clip.' };
    try {
      const sheet = makeSoundSheet(sequence, assets, { engine, range, originalAudio: original && !stills, direction });
      const sources = soundProxy(sequence, range).clips.map(c => assets.find(a => a.id === c.assetId)?.name);
      return { sheet, sources };
    } catch (e) {
      return { error: e.message };
    }
  }, [sequence, assets, range?.from, range?.to, engine, original, direction]);
  const ready = options?.local && (!paid || (!options.capped && options[engine]));
  return (
    <div className={card} data-testid="astra-request">
      <div className={row}>
        <strong className="mr-auto">GPT-6.3 Astra</strong>
        <span className={hint}>{ui('V1 · 1× · up to')} {maxCueSeconds}{ui('s')}</span>
      </div>
      <p className={hint}>{ui('Spot dialogue, Foley, SFX and ambience before generating sound.')}</p>
      <select className={input} aria-label={ui('Astra connection')} value={engine} disabled={busy}
        onChange={e => { choose(e.target.value as CueEngine); include(false); }}>
        <option value="openai">{ui('OpenAI API · video + optional audio')}</option>
        <option value="kie">{ui('Kie API · sampled frames')}</option>
        <option value="codex">{ui('Codex · export locally')}</option>
      </select>
      {stills
        ? <p className={hint}>{ui('One silent JPEG of')} {sheet ? cueFrameIndices(range.to - range.from, sequence.fps).length : ui('up to 12')} {ui('frames. Kie hosts the image via a link. Timing is approximate.')}</p>
        : <>
          <Switch label={ui('Include original camera audio')} value={original} change={include} />
          <p className={hint}>{original
            ? ui('Includes original camera sound even on muted clips. Use only recordings you may share.')
            : ui('Silent video. Supply exact dialogue below if needed.')} {ui('No other tracks or overlays.')}</p>
        </>}
      <label className="block space-y-1">
        <span>{ui('Direction · optional')}</span>
        <textarea aria-label={ui('Sound direction')} className={input} maxLength={1200} rows={3} value={direction}
          disabled={busy} onChange={e => write(e.target.value)}
          placeholder={ui('Check the cut, add footsteps at 2s and say “Wait”.')} />
      </label>
      {error ? <p className="text-amber-200">{ui(error)}</p> : (
        <div className="space-y-1 border-l-2 border-teal-500 pl-2">
          <p className="break-words text-xs">{time(range.to - range.from)} · {sources.join(' → ')}</p>
          <p className={hint}>{cueEstimate(engine, range)}</p>
          {!paid && (options?.desktop ? <>
            <p className={hint}>{ui('Save a local folder and open a ChatGPT / Codex draft. Review and send it there using your account.')}</p>
            <Switch label={ui('Request a mixed WAV')} value={askForAudio} change={ask} />
          </> : <p className={hint}>{ui('Download the clip and instructions. Open them in Codex, then bring back cues.json and optional WAVs.')}</p>)}
          {paid && <p className={hint}>{ui('Analysis only. Actual cost varies with usage. Sound generation is separate.')}</p>}
          {paid && ready && <Switch label={ui('Allow upload and analysis charges')} value={consent === sheet}
            change={on => allow(on ? sheet : undefined)} />}
        </div>
      )}
      {options && !ready && <p className="text-amber-200">
        {!options.local ? ui('Run this on the host computer.') : options.capped
          ? ui('The generation cap blocks variable-cost analysis. Codex export is available.')
          : ui('Set the') + ' ' + (stills ? 'Kie' : 'OpenAI') + ' ' + ui('API key in Settings → General.')}
      </p>}
      {!paid && options?.desktop && <button className={primary} disabled={busy || !ready || !sheet}
        onClick={() => send(sheet, true, askForAudio)}>{ui('Open Codex draft')}</button>}
      <button className={!paid && options?.desktop ? btn : primary} disabled={busy || !ready || !sheet || (paid && consent !== sheet)}
        onClick={() => { allow(undefined); send(sheet); }}>
        {busy ? ui('Preparing…') : paid ? ui('Analyze once') : ui('Export for Codex')}
      </button>
      {!paid && <button className={btn} disabled={busy || !sheet} title={ui('Start in this project without exporting any media')}
        onClick={() => startLocal(sheet)}>{ui('Start with my own cues or WAV')}</button>}
    </div>
  );
}

export function SoundCuePanel({ options, generate, active }: {
  options: SoundOptions;
  generate: (p: SoundPreset) => void;
  active: boolean;
}) {
  const ctx = useSession();
  const { sequence, projectId, soundRange, selectSoundRange, run, notice } = ctx;
  const latest = useRef(ctx);
  latest.current = ctx;
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const locked = useRef(false);
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState('');
  const [choice, choose] = useState<{id: string; range?: Span}>();
  const [pasted, paste] = useState('');
  const [returns, setReturns] = useState<{id:string;wavs:string[]; reviewedCues?: string}>();
  const [wavOnly, showAudio] = useState('');
  const sheets = sequence.session?.soundSheets ?? [];
  const sheet = choice && (sameRange(choice.range, soundRange) || (!choice.range && !soundRange))
    ? sheets.find(s => s.id === choice.id)
    : sheets.find(s => sameRange(s.range, soundRange));
  const stale = sheet && soundSheetStale(sequence, sheet);
  const returned = returns?.id === sheet?.id && (!returns?.reviewedCues ||
    returns.reviewedCues === JSON.stringify(sheet?.cues)) ? returns : undefined;
  useEffect(() => { paste(''); }, [sheet?.id]);

  async function send(request: SoundSheet, action: 'new' | 'recover' | 'download' | 'local',
    workspace?: 'open' | 'collect' | 'reveal' | 'wav',
    local: {askForAudio?: boolean; name?: string; reviewed?: boolean; individual?: boolean} = {}) {
    if (locked.current || !request) return;
    locked.current = true;
    const codex = request.engine === 'codex';
    const recover = action === 'recover';
    const { reviewed, name } = local;
    setBusy(workspace ? workspace === 'open' ? 'Preparing Codex draft…' : 'Checking the local folder…' : recover ? 'Looking for a local reply…' : codex ? 'Preparing ZIP…' : 'Preparing media and analyzing…');
    try {
      if (!ctx.flush) throw Error('Save this sequence before sending a clip.');
      if (action === 'new') {
        if (!run({op: 'sound.prepare', sheet: request})) return;
        choose({id: request.id, range: request.range});
      }
      const library = await ctx.flush();
      if (!mounted.current || projectId !== latest.current.projectId) return;
      if (!library?.studio?.sequence) throw Error('Save the project, then try again.');
      const saved = currentSoundSheet(library.studio.sequence, request.id);
      if (saved.picture !== request.picture || saved.direction !== request.direction ||
          (reviewed && JSON.stringify(saved.cues) !== JSON.stringify(request.cues)) ||
          !sameRange(saved.range, request.range) || saved.engine !== request.engine ||
          saved.originalAudio !== request.originalAudio || !sameRange(request.range, latest.current.soundRange))
        throw Error('The selection changed. Review this request again.');
      const response = await fetch('/api/projects/' + encodeURIComponent(projectId) + '/sequence/sound-cues', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requestId: request.id, engine: request.engine, revision: library.revision, workspace, ...local,
          confirm: action === 'new' && !codex ? request.id : undefined, recover,
        }),
      });
      if (!response.ok) throw Error((await response.json().catch(() => ({}))).error || 'Could not prepare sound cues.');
      if (workspace) {
        if (!mounted.current || projectId !== latest.current.projectId) return;
        if (workspace === 'wav') {
          const wav = await response.blob();
          if (!wav.type.includes('wav') || !wav.size) throw Error('Choose a valid returned WAV.');
          const imported = await latest.current.importAudio(wav,name);
          notice('WAV saved to Library.');
          return imported.id;
        }
        const result = await response.json();
        if (workspace === 'open') {
          notice(result.opened ? 'Check the draft in ChatGPT / Codex and send it there. Return here to read the files.' :
            'Folder saved. Open it with ChatGPT / Codex using Show folder.');
        } else if (workspace === 'collect') {
          setReturns({id:request.id,wavs:result.wavs,reviewedCues:reviewed ? JSON.stringify(request.cues) : undefined});
          if (result.reply) {
            readCueReply(result.reply,request);
            if (!latest.current.run({op:'sound.cues',reply:result.reply})) return;
          } else if (result.wavs.length) showAudio(request.id);
          notice([result.reply && result.reply.cues.length + ' cues', result.wavs.length + ' WAV files'].filter(Boolean).join(' · '));
        }
      } else if (codex) {
        const blob = await response.blob();
        if (!blob.size || !blob.type.includes('zip')) throw Error('No usable sound package was returned.');
        if (mounted.current) saveBlob(blob, 'sound-' + request.id + '.zip');
      } else {
        const { reply, report } = await response.json();
        if (!mounted.current || projectId !== latest.current.projectId) return;
        readCueReply(reply, request);
        if (latest.current.run({op: 'sound.cues', reply, report})) {
          await latest.current.flush();
          notice('');
        }
      }
    } catch (e) {
      if (mounted.current) notice(e.message || 'Check provider activity before retrying.');
    } finally {
      locked.current = false;
      if (mounted.current) setBusy('');
    }
  }

  async function acceptReply(source: File | string) {
    if (!sheet || !source) return;
    try {
      if (typeof source !== 'string' && source.size > maxCueFileBytes) throw Error('Choose a cues.json file under 128 KB.');
      const reply = parseCueFile(typeof source === 'string' ? source : await source.text());
      readCueReply(reply, sheet);
      if (mounted.current && latest.current.run({op: 'sound.cues', reply})) {
        paste('');
        notice('');
      }
    } catch (e) {
      notice(e.message);
    }
  }
  return (
    <section hidden={!active} className="space-y-2" aria-label={ui('Astra cues')}>
      {!!sheets.length && (
        <div className="flex min-w-0 gap-1">
        <select className={input + ' flex-1'} aria-label={ui('Cue sheet')} value={sheet?.id ?? ''} disabled={!!busy}
          onChange={e => {
            const target = sheets.find(s => s.id === e.target.value);
            notice('');
            choose({id: e.target.value, range: target?.range ?? soundRange});
            if (target) selectSoundRange(target.range);
          }}>
          <option value="">{ui('New analysis')}</option>
          {sheets.map(s => <option key={s.id} value={s.id}>{sheetName(s)}</option>)}
        </select>
        {sheet && <button className={btn} disabled={!!busy} aria-label={ui('New analysis')}
          onClick={() => { notice(''); choose({id:'',range:soundRange}); }}>{ui('+ New')}</button>}
        </div>
      )}
      {!!busy && <p role="status" className="text-teal-200">{busy}</p>}
      {!sheet ? <CueRequest options={options} busy={!!busy}
        send={(s,open,sound) => void send(s,'new',open ? 'open' : undefined,{askForAudio:sound})}
        startLocal={s => {
          if (!run({op:'sound.prepare',sheet:s})) return;
          choose({id:s.id,range:s.range});
          showAudio(s.id);
          notice('Local sheet started. No media exported.');
        }} /> : <>
        <div className="space-y-1">
          <details>
            <summary className={hint + ' cursor-pointer py-1'}>{ui('Request ·')} {sheet.originalAudio ? ui('Original audio') : ui('Silent')}</summary>
            <p className={hint + ' break-words'}>{sheet.direction || ui('No direction')}</p>
            <p className={hint + ' break-all'}>{sheet.id}</p>
            <button className={btn} disabled={!!busy} onClick={() => run({op: 'sound.forget', id: sheet.id})}>{ui('Remove cue sheet')}</button>
          </details>
          {stale ? <p className="text-amber-200">{ui('V1 changed. Restore the original edit or start a new analysis.')}</p>
            : sheet.engine === 'codex'
              ? <>
                {options?.desktop && <div className={row}>
                  <button className={primary} disabled={!!busy} onClick={() => void send(sheet,'local','collect')}>{ui('Read from Codex')}</button>
                  <button className={btn} disabled={!!busy} onClick={() => void send(sheet,'local','reveal')}>{ui('Show folder')}</button>
                </div>}
                <details>
                  <summary className={hint + ' cursor-pointer py-1'}>{ui('Transfer options')}</summary>
                  <p className={hint}>{ui('For a ZIP, extract it and ask Codex to follow instructions.txt with shot.mp4 and cues.schema.json. Return cues.json and optional WAV files.')}</p>
                  <div className={row}>
                    {options?.desktop && <button className={btn} disabled={!!busy} onClick={() => void send(sheet,'local','open')}>{ui('Open Codex draft')}</button>}
                    <button className={btn} disabled={!!busy} onClick={() => void send(sheet, 'download')}>{ui('Download ZIP again')}</button>
                  </div>
                </details>
              </>
              : !sheet.cues && !busy && <>
                <p className={hint}>{ui('This request is saved. Retrieve its reply locally without sending it again.')}</p>
                <button className={btn} onClick={() => void send(sheet, 'recover')}>{ui('Recover cues')}</button>
              </>}
        </div>
        {!stale && !sheet.cues && !busy && (
          <div className={card}>
            <input type="file" ref={file} aria-label={ui('Cue file')} className="hidden" accept=".json,application/json"
              onChange={e => { void acceptReply(e.target.files?.[0]); e.target.value = ''; }} />
            <div className={row}>
              <button className={primary} onClick={() => file.current?.click()}>{ui('Import cues.json')}</button>
              {sheet.engine === 'codex' && sheet.id !== wavOnly && <button className={btn}
                onClick={() => showAudio(sheet.id)}>{ui('WAV only')}</button>}
            </div>
            <details>
              <summary className="cursor-pointer py-1">{ui('Paste JSON')}</summary>
              <textarea className={input} rows={4} aria-label={ui('Paste cue JSON')} value={pasted}
                maxLength={maxCueFileBytes} onChange={e => paste(e.target.value)} />
              <button className={btn} disabled={!pasted.trim()} onClick={() => void acceptReply(pasted)}>{ui('Read cues')}</button>
            </details>
          </div>
        )}
        {!stale && (sheet.cues || sheet.id === wavOnly) && <SoundCueReview key={sheet.id} sheet={sheet} generate={generate} active={active}
          reviewedSound={<details className="rounded-md border border-neutral-700 px-2">
            <summary className="cursor-pointer py-2 font-medium text-teal-200">{ui('Use reviewed cues · Codex Sound')}</summary>
            <div className="space-y-2 pb-2">
              <p className={hint}>{ui('Only the saved cue text and timing. No picture, original audio or director notes. Review and send the draft in Codex. Usage depends on your account.')}</p>
              {options?.desktop && <>
                <div className={row}>
                  <button className={primary} disabled={!!busy} onClick={() => void send(sheet,'local','open',{reviewed:true})}>{ui('Draft mix.wav')}</button>
                  <button className={btn} disabled={!!busy} onClick={() => void send(sheet,'local','open',{reviewed:true,individual:true})}>{ui('Draft separate WAVs')}</button>
                </div>
                <div className={row}>
                  <button className={btn} disabled={!!busy} onClick={() => void send(sheet,'local','collect',{reviewed:true})}>{ui('Read reviewed WAVs')}</button>
                  <button className={btn} disabled={!!busy} onClick={() => void send(sheet,'local','reveal',{reviewed:true})}>{ui('Show cue folder')}</button>
                </div>
              </>}
              <button className={btn} disabled={!!busy} onClick={() => saveBlob(
                new Blob([reviewedSoundBrief(sheet)], {type:'text/plain;charset=utf-8'}), 'reviewed-' + sheet.id + '.txt'
              )}>{ui('Download sound brief')}</button>
              <p className={hint}>{ui('Choose the returned file below. Use Full range for mix.wav or select the matching cue for a separate WAV.')}</p>
            </div>
          </details>}
          codex={returned?.wavs.length ? {
            files: returned.wavs, busy: !!busy,
            importFile: name => send(sheet,'local','wav',{name,reviewed:!!returned.reviewedCues}),
          } : undefined} />}
      </>}
    </section>
  );
}
