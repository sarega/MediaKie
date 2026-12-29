import {ui} from '../../i18n';
import React, { useRef, useState } from 'react';
import { departments, sample, seconds, type Department, type Span } from '../../models/productionSession';
import {
  cueDepartments, cueRange, cueReply, maxCues, readCueReply, seedCuePrompt,
  type CueDepartment, type SoundCue, type SoundSheet,
} from '../../models/soundCues';
import { soundRangePicture } from '../../models/soundPlan';
import { btn, card, hint, input, MediaSelect, primary, RangeFields, row, time, useSession } from './controls';
import { SoundPlacement } from './SoundPlacement';

export interface SoundPreset {
  sheetId: string;
  range: Span;
  mode: 'dialogue' | 'effects' | 'soundtrack';
  text: string;
  department: Department;
}

type CodexAudio = {files: string[]; busy: boolean; importFile: (name: string) => Promise<string>};

function ReturnedAudio({ sheet, index, active, codex }: { sheet: SoundSheet; index: number; active: boolean; codex?: CodexAudio }) {
  const { sequence, assets, importAudio, notice } = useSession();
  const [returnedFile, setReturnedFile] = useState('');
  const [assetId, choose] = useState('');
  const [department, change] = useState<Department>('SFX');
  const [target, select] = useState<number>();
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const returned = useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (assetId && active) returned.current?.scrollIntoView({block:'nearest'});
  }, [assetId]);
  const cue = sheet.cues?.[index];
  React.useEffect(() => { select(undefined); }, [index, cue?.from, cue?.to]);
  const byCue = !!cue && target === index;
  const range = byCue ? cueRange(sheet, cue) : sheet.range;
  const asset = assets.find(a => a.id === assetId && a.kind === 'audio');
  const placed = sequence.audio.some(a => a.assetId === assetId && sample(a.offset) === range.from);
  async function upload(wav: File) {
    if (!wav || busy) return;
    setBusy(true);
    try {
      if (!/\.wav$/i.test(wav.name) || wav.size < 44) throw Error('Choose a WAV file.');
      const imported = await importAudio(wav, wav.name);
      if (imported?.kind !== 'audio') throw Error('Check the imported file in Library.');
      choose(imported.id);
      notice('WAV saved to Library.');
    } catch (e) {
      notice(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={card} ref={returned}>
      <div className={row}>
        <strong className="mr-auto">{ui('Returned audio')}</strong>
        <input ref={file} type="file" className="hidden" aria-label={ui('Sound WAV')} accept=".wav,audio/wav"
          onChange={e => { void upload(e.target.files?.[0]); e.target.value = ''; }} />
        <button className={btn} disabled={busy} onClick={() => file.current?.click()}>
          {busy ? ui('Importing…') : ui('Import WAV')}
        </button>
      </div>
      {codex && <div className={row}>
        <select className={input} aria-label={ui('Codex WAV')} value={returnedFile}
          onChange={e => setReturnedFile(e.target.value)}>
          <option value="">{ui('Choose a returned WAV')}</option>
          {codex.files.map(name => <option key={name}>{name}</option>)}
        </select>
        <button className={btn} disabled={busy || codex.busy || !codex.files.includes(returnedFile)}
          onClick={async () => {
            const id = await codex.importFile(returnedFile);
            if (id) {
              select(undefined);
              choose(id);
            }
          }}>{ui('Keep WAV in Library')}</button>
      </div>}
      <MediaSelect label={ui('Choose sound from Library')} kind="audio" value={assetId} onChange={choose} />
      {asset && <>
        <audio className="h-9 w-full" controls preload="none" src={asset.url} />
        <div className={row} role="group" aria-label={ui('Start audio at')}>
          <button className={btn} aria-pressed={!byCue} onClick={() => select(undefined)}>
            {ui('Full range ·')} {time(sheet.range.from)}
          </button>
          {cue && <button className={btn} aria-pressed={byCue}
            onClick={() => { select(index); change(cue.department); }}>
            {ui('Cue')} {index + 1} · {time(sheet.range.from + cue.from)}
          </button>}
        </div>
        {placed ? <p className="text-teal-300">{ui('In session')}</p> : <>
          <select className={input} aria-label={ui('Returned audio department')} value={department}
            onChange={e => change(e.target.value as Department)}>
            {departments.map(d => <option key={d} value={d}>{ui(d)}</option>)}
          </select>
          {active && <SoundPlacement
            key={JSON.stringify([sheet.id, assetId, range, department, index, byCue])}
            command={{op: 'sound.attach', sheetId: sheet.id, assetId, cueIndex: byCue ? index : undefined, department}}
            range={range} duration={asset.metadata.duration} />}
        </>}
      </>}
    </div>
  );
}

export function SoundCueReview({ sheet, generate, active, codex, reviewedSound }: {
  codex?: CodexAudio;
  reviewedSound: React.ReactNode;
  key?: string;
  sheet: SoundSheet;
  generate: (p: SoundPreset) => void;
  active: boolean;
}) {
  const { run, notice, seek, sequence } = useSession();
  const list = sheet.cues ?? [];
  const [selection, select] = useState(0);
  const [draftIndex, setDraftIndex] = useState<number | null>(null);
  const [draft, edit] = useState<SoundCue>();
  const index = Math.min(selection, list.length - 1);
  const cue = list[index];
  const length = sheet.range.to - sheet.range.from;
  const mix = seedCuePrompt(list);
  const allowMix = !!soundRangePicture(sequence, sheet.range) && list.some(c => c.department === 'Dialogue') &&
    length >= sample(4) && mix.length <= 5000;
  const report = sheet.report;
  function save(values: SoundCue[], selected?: SoundCue) {
    try {
      const reply = cueReply(sheet, values);
      const ordered = readCueReply(reply, sheet);
      if (!run({ op: 'sound.cues', reply, edit: true })) return;
      const ix = selected && ordered.findIndex(c => c.from === selected.from && c.to === selected.to &&
        c.text === selected.text.trim() && c.department === selected.department);
      select(ix >= 0 ? ix : 0);
      edit(undefined);
    } catch (e) {
      notice(e.message);
    }
  }
  return (
    <>
      {report && <div className={hint}>
        {sheet.engine === 'kie' ? report.frames + ' ' + ui('stills · approximate timing')
          : (report.frames ? report.frames + ' ' + ui('frames read') : ui('Frame coverage unknown')) +
            (sheet.originalAudio ? (report.heard ? ' ' + ui('· audio read') : ' ' + ui('· audio read unconfirmed')) : ' ' + ui('· silent'))}
        {report.inputTokens !== undefined && <span> · {report.inputTokens} {ui('in /')} {report.outputTokens ?? '?'} {ui('out')}</span>}
        {report.credits !== undefined && <span> · {report.credits} {ui('cr')}</span>}
        {report.cleanupPending && <div className="text-amber-200">{ui('File deletion unconfirmed. Check Files in OpenAI.')}</div>}
      </div>}
      <div className={row}>
        <strong className="mr-auto">{list.length} {ui('cues · from In')}</strong>
        <button className={btn} disabled={!!draft || list.length >= maxCues} onClick={() => {
          setDraftIndex(null); edit({from: 0, to: Math.min(length, sample(1)), department: 'Foley', text: ''});
        }}>{ui('Add cue')}</button>
      </div>
      {!!list.length && (
        <div className="studio-scroll max-h-52 space-y-1 overflow-y-auto" role="group" aria-label={ui('Sound cues')}>
          {list.map((item, i) => (
            <button key={i} type="button" aria-pressed={i === index} disabled={!!draft} className={btn + ' block w-full text-left'}
              onClick={() => { select(i); seek(seconds(sheet.range.from + item.from)); }}>
              <span className="flex flex-wrap justify-between gap-1">
                <span>{i + 1} · {ui(item.department)}</span>
                <span className="font-mono text-[11px]">+{time(item.from)}–{time(item.to)}</span>
              </span>
              <span className="line-clamp-2 break-words font-normal text-neutral-300">{item.text}</span>
            </button>
          ))}
        </div>
      )}
      {draft ? (
        <div className={card}>
          <RangeFields value={draft} prefix="Cue" change={v => edit({ ...draft, ...v })} />
          <select className={input} aria-label={ui('Cue department')} value={draft.department}
            onChange={e => edit({ ...draft, department: e.target.value as CueDepartment })}>
            {cueDepartments.map(d => <option key={d} value={d}>{ui(d)}</option>)}
          </select>
          <textarea className={input} rows={3} maxLength={450} aria-label={ui('Cue text')} value={draft.text}
            placeholder={draft.department === 'Dialogue' ? ui('Exact words, without quotes') : ui('Describe the sound')}
            onChange={e => edit({ ...draft, text: e.target.value })} />
          <div className={row}>
            <button className={primary} onClick={() =>
              save(draftIndex === null ? [...list, draft] : list.map((c,i) => i === draftIndex ? draft : c), draft)}>{ui('Save cue')}</button>
            <button className={btn} onClick={() => edit(undefined)}>{ui('Cancel')}</button>
            {draftIndex !== null && <button className={btn} onClick={() => save(list.filter((_,i) => i !== draftIndex))}>{ui('Remove cue')}</button>}
          </div>
        </div>
      ) : cue && <>
        {cue.text.length > 45 && <details>
          <summary className={hint + ' cursor-pointer py-1'}>{ui('Full cue text')}</summary>
          <p className="whitespace-pre-wrap break-words text-xs">{cue.text}</p>
        </details>}
        <div className={row}>
          <button className={btn} onClick={() => { setDraftIndex(index); edit(cue); }}>{ui('Edit cue')}</button>
          <button className={primary} onClick={() => generate({
            range: cueRange(sheet, cue), sheetId: sheet.id, mode: cue.department === 'Dialogue' ? 'dialogue' : 'effects',
            department: cue.department, text: cue.text,
          })}>{ui('Use cue ·')} {time(sheet.range.from + cue.from)}</button>
        </div>
        <button className={btn} disabled={!allowMix} onClick={() => generate({
          range: sheet.range, sheetId: sheet.id, mode: 'soundtrack', department: 'Dialogue', text: mix,
        })}>{ui('Use all cues · Seed mix')}</button>
        {!allowMix && <p className={hint}>{ui('Seed mix needs one video clip, at least 4s, a dialogue cue and a prompt up to 5,000 characters.')}</p>}
        {reviewedSound}
      </>}
      <div hidden={!!draft}><ReturnedAudio sheet={sheet} index={index} active={active && !draft} codex={codex} /></div>
    </>
  );
}
