import {ui} from '../../i18n';
import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { pictureClips } from '../../models/productionSession';
import { BundleInspector } from './BundleInspector';
import { ProductionScript } from './ProductionScript';
import { Continuity } from './Continuity';
import { RadioPlay } from './RadioPlay';
import { StoryAssembly } from './StoryAssembly';
import { PostDeliveryPanel } from './PostDeliveryPanel';
import { emptyStudio } from '../../models/assets';
import { SoundStudio } from './SoundStudio';
import type {ProductionSoundDraft} from '../../models/productionSoundHandoff';
import { btn, SessionContext, type SessionProps } from './controls';

type Props = Omit<SessionProps, 'listen' | 'importAudio'> & {
  onImport: (lib: import('../../models/assets').ProductionLibrary) => void;
  active: boolean;
  soundDraft?:ProductionSoundDraft;
  consumeSoundDraft?:()=>void;
};
export function ProductionSessionPanel(props: Props) {
  const [message, notice] = useState('');
  const root = useRef<HTMLElement>(null);
  const { sequence: q, selectedIds, mode, projectId, revision, active } = props;
  const title =
    mode === 'sound'
      ? 'Sound Studio'
      : mode === 'script'
      ? 'Production Script'
      : mode === 'continuity'
        ? 'Shot continuity'
        : mode === 'radio'
          ? 'Radio Play'
          : mode === 'story'
            ? 'Story Assembly'
            : mode === 'delivery'
              ? 'Post Delivery & Stems'
              : 'Shot Bundle';
  const visual = pictureClips(q).find((c) => selectedIds.includes(c.id));
  const current = useRef(q);
  current.current = q;
  const latestRevision = useRef(revision);
  latestRevision.current = revision;
  const request = useRef<AbortController>();
  const base = '/api/projects/' + encodeURIComponent(projectId);
  useEffect(() => () => request.current?.abort(), [projectId, q, mode]);
  useEffect(() => {
    if (!active) root.current?.querySelectorAll('audio').forEach((a) => a.pause());
  }, [active]);
  useEffect(() => {
    notice('');
    root.current?.scrollTo(0, 0);
  }, [mode, visual?.id]);
  const listen: SessionProps['listen'] = async (span, monitor) => {
    request.current?.abort();
    const control = new AbortController();
    request.current = control;
    const res = await fetch(base + '/sequence/radio-play', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: control.signal,
      body: JSON.stringify({ revision, sequence: q, monitor, ...span }),
    });
    if (!res.ok) throw Error((await res.json()).error || 'Unable to render scene audio.');
    const blob = await res.blob();
    if (q !== current.current) throw Error('Scene changed. Listen again.');
    return blob;
  };
  const importAudio: SessionProps['importAudio'] = async (blob, name) => {
    const saved = mode === 'sound' ? await props.flush?.() : undefined;
    const res = await fetch(base + '/assets/import', {
      method: 'POST',
      headers: {
        'Content-Type': 'audio/wav',
        'X-Library-Revision': String(saved?.revision ?? latestRevision.current),
        'X-File-Name': encodeURIComponent(name),
        'X-Asset-Tags': encodeURIComponent(JSON.stringify([mode === 'sound' ? 'sound-studio' : 'scene-dialogue'])),
      },
      body: blob,
    });
    const library = await res.json();
    if (!res.ok) throw Error(library.error || 'Could not keep the audio reference.');
    props.onImport(library);
    if (q !== current.current && mode !== 'sound')
      throw Error('The scene changed. The WAV is in the Library. Bounce again to link it.');
    return library.assets[0];
  };
  const run: SessionProps['run'] = (cmd, extra) => {
    try {
      notice('');
      return props.run(cmd, extra);
    } catch (e) {
      notice(e.message || 'Cannot apply this change.');
    }
  };
  return (
    <SessionContext.Provider value={{ ...props, run, listen, importAudio, notice }}>
      <aside
        ref={root}
        data-testid="production-session"
        aria-label={ui(title)}
        onPlayCapture={(event) => {
          if (props.compareKey) props.compareSound?.();
          props.stop();
          root.current?.querySelectorAll('audio').forEach((a) => {
            if (a !== event.target) a.pause();
          });
        }}
        className="studio-scroll h-full min-h-0 space-y-2 overflow-y-auto rounded-xl border border-neutral-800 bg-neutral-950/80 px-2.5 pb-4 text-xs text-neutral-200"
      >
        <div className="sticky top-0 z-10 space-y-1 bg-neutral-950 py-2">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-teal-100">{ui(title)}</h3>
            <button className={btn} aria-label={ui('Close session inspector')} onClick={props.close}>
              <X size={15} />
            </button>
          </div>
          {message && (
            <button
              role="status"
              className="w-full break-words rounded-md bg-amber-900/40 p-2 text-left text-xs text-amber-100"
              onClick={() => notice('')}
            >
              {ui(message)}
            </button>
          )}
        </div>
        {mode === 'sound' ? (
          <SoundStudio timeline soundDraft={props.soundDraft} consumeSoundDraft={props.consumeSoundDraft} />
        ) : mode === 'script' ? (
          <ProductionScript />
        ) : mode === 'continuity' ? (
          <Continuity />
        ) : mode === 'radio' ? (
          <RadioPlay />
        ) : mode === 'story' ? (
          <StoryAssembly
            projectId={projectId}
            revision={revision}
            studio={props.studio ?? { ...emptyStudio(), sequence: q }}
            assets={props.assets}
            onChangeStudio={(next, clipId) => props.onChangeStudio?.(next, clipId)}
            onImportLibrary={props.onImport}
            flush={props.flush}
            onOpenClip={(clipId) => {
              props.select(clipId);
              props.switchPanel('bundle');
            }}
          />
        ) : mode === 'delivery' ? (
          <PostDeliveryPanel
            projectId={projectId}
            revision={revision}
            sequence={q}
            studio={props.studio}
            assets={props.assets}
            flush={props.flush}
          />
        ) : visual ? (
          <BundleInspector key={visual.id} clip={visual} />
        ) : (
          <div className="space-y-2">
            <p>{ui('Select a picture on the timeline, or place a storyboard in Radio Play.')}</p>
            <button className={btn} onClick={() => props.switchPanel('radio')}>
              {ui('Radio Play')}
            </button>
          </div>
        )}
      </aside>
    </SessionContext.Provider>
  );
}
