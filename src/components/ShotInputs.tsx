import React, {useRef, useState} from 'react';
import {ToggleSwitch} from '../ui/ToggleSwitch';
import {MediaThumbnail} from './MediaThumbnail';
import {AlertTriangle, Check, ChevronRight, Film, Image as Still, Mic, X} from 'lucide-react';
import {ui} from '../i18n';
import type {shotInputs} from '../models/shotInputs';
import {shotDisplayName} from '../models/editorLabels';
import type {MediaManifestEntry as Input} from '../models/shootingCompiler';

const icons = {image: Still, video: Film, audio: Mic};

export function ShotInputs({summary, toggle, excluded, edit, estimate, blocked}: {
  summary: ReturnType<typeof shotInputs>;
  toggle: (id: string) => void;
  excluded: string[];
  edit?: (entry: Input) => void;
  estimate: string;
  blocked: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const {included, unused, counts, skipped} = summary;
  const warning = skipped.length ? ui('Not sent · {0}', skipped.join(', ')) : '';
  const kinds = (Object.keys(counts) as Input['kind'][]).filter(k => counts[k]);
  const countLabel = kinds.map(k => counts[k] + ' ' + ui(k)).join(' · ') || ui('Text only');
  const title = [ui('Model inputs'), countLabel, warning, estimate].filter(Boolean).join(' · ');
  const group = (items: Input[], heading: string) => <section>
    <h4>{heading} · {items.length}</h4>
    {items.map((entry,i) => {
      const Icon = icons[entry.kind];
      const name = entry.trackLabels.join(', ');
      const notSent = entry.status !== 'included';
      const preview = entry.status === 'preview-only';
      const excludedHere = excluded.includes(entry.assetId);
      const inputKey = JSON.stringify([entry.assetId,entry.sourceIn,entry.sourceOut]);
      const toggleInput = () => {
        toggle(entry.assetId);
        // A changed input moves between the two groups. Keep keyboard focus
        // on the same file and trim after React has moved it.
        requestAnimationFrame(() => {
          const root: HTMLDialogElement | null = dialog.current;
          if (!root?.open) return;
          const row = Array.from(root.querySelectorAll<HTMLElement>('[data-input-key]'))
            .find(el=>el.dataset.inputKey===inputKey && el.dataset.status!=='preview-only');
          row?.querySelector('button')?.focus();
        });
      };
      const frame = entry.roleSlot === 'first' ? ui('First frame') : entry.roleSlot === 'last' ? ui('Last frame') : '';
      return <div key={[entry.roleSlot,entry.assetId,i].join('-')} className="ed-input-item" data-status={entry.status} data-input-key={inputKey}>
        {entry.kind==='audio'||!entry.url
          ? <Icon size={17} aria-label={ui(entry.kind)}/>
          : <MediaThumbnail url={entry.url} type={entry.kind} alt={ui(entry.kind)} className="ed-input-thumbnail rounded"/>}
        <div className="ed-input-copy">
          <strong title={entry.assetName}>{shotDisplayName(entry.assetName)}</strong>
          <p>{frame || name}{entry.tag && ' · ' + entry.tag}
            {entry.clipDurationSec > 0 && ' · ' + (entry.sourceOut > entry.sourceIn
              ? Number(entry.sourceIn.toFixed(2)) + '–' + Number(entry.sourceOut.toFixed(2))
              : Number(entry.clipDurationSec.toFixed(2))) + ui('s')}
          </p>
          {notSent && <span>{preview ? ui('Preview only') : entry.status === 'excluded' ? ui('Excluded') : entry.status==='omitted'?ui(entry.kind==='video'?'Video references unsupported':entry.kind==='image'?'Image references unsupported':'Audio references unsupported'):ui(entry.reason || 'omitted')}</span>}
        </div>
        {entry.roleSlot==='reference' && (preview ? edit && <button type="button"
          title={ui('Edit track · {0}', name)} aria-label={ui('Edit track · {0}', name)}
          onClick={()=>{dialog.current?.close();edit(entry);}}>{ui('Tracks')} <ChevronRight size={14}/></button>
          : entry.status === 'omitted' ? <button type="button" title={entry.assetName} onClick={toggleInput}>{ui('Exclude')}</button>
          : <ToggleSwitch label={ui('To AI')+' · '+entry.assetName} checked={!excludedHere} onChange={toggleInput}/>)}
      </div>;
    })}
  </section>;
  return <>
    <button type="button" className="ed-input-summary" data-testid="shooting-inputs" aria-haspopup="dialog"
      onClick={() => {dialog.current?.showModal();setOpen(true);}} title={title} aria-label={title}>
      <span className="ed-input-count">
        <span>{ui('To AI')}</span>
        {kinds.length ? kinds.map(k => { const Icon=icons[k]; return <b key={k}><Icon size={14}/>{counts[k]}</b>; }) : ui('Text only')}
      </span>
      {warning ? <span role="status" className="ed-input-warning"><AlertTriangle size={13}/><span>{warning}</span></span>
        : unused.length > 0 ? <span className="ed-input-rest">{ui('{0} not sent',unused.length)}</span>
        : <span className="ed-input-rest">{included.length===1 ? included[0].tag : ui('Details')}</span>}
      <ChevronRight size={15}/>
    </button>
    <dialog ref={dialog} onClose={()=>setOpen(false)} className="ed-input-dialog" aria-label={ui('Model inputs')} data-monitor-popup
      onClick={event=>{if(event.target===dialog.current)dialog.current?.close();}} onKeyDown={event=>event.stopPropagation()}>
      <div>
        <header><strong>{ui('Model inputs')}</strong>
          <button type="button" aria-label={ui('Close')} title={ui('Close')} onClick={()=>dialog.current?.close()}><X size={17}/></button>
        </header>
        {open && <div className="studio-scroll">
          {warning && <p className="ed-input-warning"><AlertTriangle size={15}/> {warning}</p>}
          {included.length ? group(included, blocked ? ui('Selected inputs') : ui('To AI')) : <p>{ui('Text only')}</p>}
          {unused.length > 0 && group(unused,ui('Not sent'))}
        </div>}
        <footer><span>{estimate}</span>
          <button type="button" onClick={()=>dialog.current?.close()}><Check size={15}/>{ui('Done')}</button>
        </footer>
      </div>
    </dialog>
  </>;
}
