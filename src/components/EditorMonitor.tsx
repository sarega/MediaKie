import React, {useEffect, useRef, useState} from 'react';
import {Captions, CaptionsOff, Columns2, GalleryVerticalEnd, Info, LayoutGrid, RectangleHorizontal} from 'lucide-react';
import {ui} from '../i18n';

const layouts = [
  ['program', RectangleHorizontal, 'Program only'],
  ['program-refs', GalleryVerticalEnd, 'Program + Refs'],
  ['split', Columns2, 'Split Compare'],
  ['refs', LayoutGrid, 'Refs Board'],
] as const;
export type MonitorLayout = (typeof layouts)[number][0];

export function MonitorModes({mode, select}: {mode: MonitorLayout; select: (layout: MonitorLayout) => void}) {
  return <div role="group" aria-label={ui('Director monitor layout')} className="ed-monitor-modes">
    {layouts.map(([key, Icon, name]) => <button key={key} type="button" aria-pressed={mode === key}
      data-layout={key} aria-label={ui(name)} title={ui(name)} onClick={() => select(key)}>
      <Icon size={16}/><span>{ui(name)}</span>
    </button>)}
  </div>;
}

export function GuideNotes({notes, labels, toggleLabels, media}: {
  notes: string[]; labels: boolean; toggleLabels: () => void; media: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const popup = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!expanded) return;
    function dismiss(e: PointerEvent) {
      if (!popup.current?.contains(e.target as Node)) setExpanded(false);
    }
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setExpanded(false);
        trigger.current?.focus();
      }
    }
    document.addEventListener('pointerdown', dismiss, true);
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('pointerdown', dismiss, true);
      document.removeEventListener('keydown', key, true);
    };
  }, [expanded]);
  const label = labels ? ui('Hide labels') : ui('Show labels');
  return <div className="ed-guide-notes" ref={popup}
    onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setExpanded(false); }}>
    {media && <button type="button" data-testid="toggle-ref-labels-btn" aria-label={label}
      title={label} aria-pressed={labels} onClick={toggleLabels}>
      {labels ? <Captions size={16}/> : <CaptionsOff size={16}/>}
    </button>}
    {notes.length > 0 && <button type="button" ref={trigger} aria-label={ui('Shot notes')} title={ui('Shot notes')}
      aria-expanded={expanded} onClick={() => setExpanded(v => !v)}><Info size={15}/></button>}
    {expanded && notes.length > 0 && <div className="ed-note-list studio-scroll" role="region" aria-label={ui('Shot notes')}
      data-monitor-popup tabIndex={0}>
      {notes.map((note,i) => <p key={i}>{note}</p>)}
    </div>}
  </div>;
}
