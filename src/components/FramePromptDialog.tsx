import {ui} from '../i18n';
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ScanEye, X } from 'lucide-react';
import { ToggleSwitch } from '../ui/ToggleSwitch';
import type { ProductionAsset, ProductionLibrary } from '../models/assets';
import { frameContext } from '../models/framePrompt';
import {
  maxFrameDirection,
  type FrameEngine,
  type FrameIntent,
  type FramePromptRequest,
} from '../models/framePromptTypes';
import type { GapFrame } from '../models/gapFrames';
import { useGapFrame } from './useGapFrame';

const field =
  'w-full rounded-lg border border-neutral-700 bg-neutral-950 px-2.5 py-2 text-sm text-neutral-100 focus:border-violet-400';
const btn =
  'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-neutral-700 bg-neutral-900 px-2.5 text-xs font-medium text-neutral-100 hover:bg-neutral-800 disabled:opacity-40';
const primary =
  'min-h-9 rounded-lg bg-violet-600 px-3 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-40';
function serverLabel(url?: string) {
  try {
    return new URL(url).origin;
  } catch {
    return ui('Configured server');
  }
}
const intents: Record<FrameIntent, string> = {
  describe: 'Match this frame',
  before: 'Before · earlier still',
  after: 'After · continue',
  bridge: 'Bridge · connect shots',
};
const engines: Record<FrameEngine, string> = {
  'kie-deepseek': 'DeepSeek',
  'kie-gemini': 'Gemini',
  local: 'Local / custom',
};
type Config = {
  engine: FrameEngine;
  kieDeepseekModel: string;
  kieGeminiModel: string;
  localModel: string;
  localBaseUrl: string;
};
type Snapshot = { image?: string; frame?: GapFrame; context?: string; source?: ProductionAsset; error?: string };
type Props = {
  projectId?: string;
  label?: string;
  className?: string;
  disabled?: boolean;
  getSource: () => Snapshot;
  intent?: FrameIntent;
  engine?: FrameEngine;
  direction?: string;
  onApply?: (text: string, intent: FrameIntent, frame: string) => void;
  applyLabel?: string;
  onSave?: (text: string) => void;
};

export type FramePromptActions = Pick<Props, 'onSave' | 'onApply'> & { context?: () => string };

function toJpeg(source: HTMLImageElement | HTMLVideoElement, width: number, height: number) {
  if (!width || !height) throw Error('Wait for the picture to load, then try again.');
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 1280 / Math.max(width, height));
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw Error('Cannot capture the picture.');
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.91);
}

// Freeze the decoded frame synchronously. Later seeks and playback must not change the request.
export function sourceSnapshot(asset: ProductionAsset, video?: HTMLVideoElement | null) {
  if (asset.kind === 'image') return { image: asset.url, source: asset };
  if (asset.kind !== 'video' || !video || video.seeking || video.readyState < 2)
    throw Error('Wait for the video frame to load, then try again.');
  video.pause();
  return { image: toJpeg(video, video.videoWidth, video.videoHeight), source: asset };
}

export function FramePromptButton(props: Props) {
  const [source, setSource] = useState<Snapshot>();
  return (
    <>
      <button
        type="button"
        data-testid="frame-to-prompt"
        disabled={props.disabled}
        className={props.className || btn}
        onClick={(event) => {
          event.stopPropagation();
          try {
            setSource(props.getSource());
          } catch (e) {
            setSource({ error: e.message || 'Could not capture this frame.' });
          }
        }}
      >
        <ScanEye size={15} />
        {props.label || ui('Frame to Prompt')}
      </button>
      {source &&
        createPortal(
          <FramePromptDialog {...props} snapshot={source} close={() => setSource(undefined)} />,
          document.body,
        )}
    </>
  );
}

function FramePromptDialog({
  projectId,
  snapshot,
  close,
  intent: initialIntent,
  engine: initialEngine,
  direction: initialDirection,
  onApply,
  onSave,
  applyLabel,
}: Props & { snapshot: Snapshot; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const request = useRef<AbortController>(null);
  const rendered = useGapFrame(projectId, snapshot.frame ?? null);
  const image = snapshot.image ?? rendered.url;
  const [jpeg, setJpeg] = useState('');
  const [intent, setIntent] = useState<FrameIntent>(initialIntent ?? 'describe');
  const [engine, setEngine] = useState<FrameEngine>(initialEngine);
  const [config, setConfig] = useState<Config>();
  const [context, setContext] = useState(snapshot.context ?? '');
  const [include, setInclude] = useState(true);
  const [direction, setDirection] = useState((initialDirection ?? '').slice(0, maxFrameDirection));
  const [draft, setDraft] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState(snapshot.error ?? '');
  const [busy, setBusy] = useState(false);
  const model =
    config &&
    (engine === 'local'
      ? config.localModel
      : engine === 'kie-gemini'
        ? config.kieGeminiModel
        : config.kieDeepseekModel);

  useEffect(() => {
    const el = dialog.current;
    el.showModal();
    const controller = new AbortController();
    const { signal } = controller;
    void fetch('/api/prompt-enhancer/config', { signal })
      .then(async (res) => {
        if (!res.ok) throw Error();
        const cfg: Config = await res.json();
        if (!engines[cfg.engine]) throw Error();
        if (!signal.aborted) {
          setConfig(cfg);
          setEngine((prev) => prev ?? cfg.engine);
        }
      })
      .catch(() => {
        if (!signal.aborted) setError(ui('Cannot read the LLM settings. Close and try again.'));
      });
    // Library previews outside the editor can use the saved project. Editing supplies the live cut.
    if (snapshot.context === undefined && snapshot.source) {
      const source = snapshot.source;
      setContext(frameContext({ source }));
      if (projectId)
        void fetch('/api/projects/' + encodeURIComponent(projectId) + '/production', { signal })
          .then(async (res) => {
            if (!res.ok) return;
            const { studio, assets }: ProductionLibrary = await res.json();
            if (!studio || signal.aborted) return;
            const linked = studio.sequence.clips.find((c) => c.assetId === source.id);
            setContext(frameContext({ source, studio, assets, clipId: linked?.id }));
          })
          .catch(() => {
            /* The image alone is usable without a project. */
          });
    }
    return () => {
      el.close();
      controller.abort();
      request.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!image) return;
    if (image.startsWith('data:image/jpeg;base64,')) {
      setJpeg(image);
      return;
    }
    const img = new Image();
    const failed = () => setError(ui('Cannot read that frame. Try another source or check the original media.'));
    img.onload = () => {
      try {
        setJpeg(toJpeg(img, img.naturalWidth, img.naturalHeight));
      } catch {
        failed();
      }
    };
    img.onerror = failed;
    img.src = image;
    return () => {
      img.onload = img.onerror = null;
    };
  }, [image]);

  const analyze = async () => {
    if (!jpeg || !engine || !config || busy) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setNotice('');
    setError('');
    const body: FramePromptRequest = {
      engine,
      image: jpeg,
      direction,
      intent,
      ...(include && context ? { context } : {}),
    };
    try {
      const res = await fetch('/api/prompt-enhancer/frame', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (controller.signal.aborted) return;
      if (!res.ok || !data.ok || !data.prompt?.trim())
        throw Error(data.reason || 'Analysis failed. Check the model in Settings.');
      setDraft(data.prompt.trim());
      setNotice(ui('Draft from') + ' ' + data.model + ' · ' + ui(intents[intent]));
    } catch (e) {
      if (!controller.signal.aborted) setError(e.message || ui('Cannot analyze this frame.'));
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  };
  return (
    <dialog
      ref={dialog}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onKeyDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      aria-modal="true"
      aria-label={ui('Frame to Prompt')}
      className="studio-scroll m-auto max-h-[92vh] w-[min(760px,94vw)] overflow-auto rounded-2xl border border-neutral-700 bg-neutral-900 p-4 text-sm text-neutral-200 shadow-2xl backdrop:bg-black/75"
    >
      <header className="mb-3 flex items-center gap-2">
        <ScanEye size={19} className="text-violet-300" />
        <h3 className="flex-1 font-semibold">{ui('Frame to Prompt')}</h3>
        <button type="button" className={btn} onClick={close} aria-label={ui('Close Frame to Prompt')}>
          <X size={16} />
        </button>
      </header>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="min-w-0 space-y-2">
          <div className="grid h-48 place-items-center overflow-hidden rounded-lg bg-black">
            {jpeg ? (
              <img src={jpeg} alt={ui('Frame for analysis')} className="h-48 w-full object-contain" />
            ) : (
              <span className="text-xs text-neutral-400">
                {error || rendered.error ? ui('Frame unavailable') : ui('Reading frame…')}
              </span>
            )}
          </div>
          <label className="block text-xs">
            {ui('Vision model')}
            <select
              aria-label={ui('Vision model')}
              disabled={!config || busy}
              value={engine ?? ''}
              onChange={(e) => setEngine(e.target.value as FrameEngine)}
              className={field + ' mt-1'}
            >
              {!config && <option value="">{ui('Loading settings…')}</option>}
              {Object.entries(engines).map(([value, name]) => (
                <option key={value} value={value}>
                  {ui(name)}
                </option>
              ))}
            </select>
          </label>
          <div className="break-words text-xs text-neutral-400">
            {model}
            {engine === 'local' && ' · ' + serverLabel(config?.localBaseUrl)}
          </div>
          {!!context && (
            <div>
              <div className="flex items-center justify-between gap-1 text-xs font-medium">
                {ui('Include story & timeline')}
                <ToggleSwitch
                  label={ui('Include story and timeline')}
                  checked={include}
                  onChange={setInclude}
                  disabled={busy}
                />
              </div>
              <details className="text-xs">
                <summary className="cursor-pointer py-1 text-violet-300">{ui('Review context')}</summary>
                <pre className="studio-scroll mt-1 max-h-36 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-neutral-950 p-2 font-sans text-neutral-300">
                  {context}
                </pre>
              </details>
            </div>
          )}
          <p className="text-xs leading-relaxed text-neutral-400">
            {ui('Analyze sends this frame, your notes')}{include && context ? ' ' + ui('and the context above') : ''} {ui('to')}{' '}
            {engine === 'local' ? ui('your configured server. Choose a vision model.') : ui('Kie. Credits may apply.')}
          </p>
        </div>
        <div className="min-w-0 space-y-2">
          <label className="block text-xs">
            {ui('Shot direction')}
            <select
              aria-label={ui('Shot direction')}
              className={field + ' mt-1'}
              value={intent}
              disabled={busy}
              onChange={(e) => setIntent(e.target.value as FrameIntent)}
            >
              {Object.entries(intents).map(([id, label]) => (
                <option key={id} value={id}>
                  {ui(label)}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs">
            {ui('Director’s notes')}
            <textarea
              aria-label={ui('Director’s notes')}
              className={field + ' mt-1'}
              rows={3}
              maxLength={maxFrameDirection}
              value={direction}
              disabled={busy}
              placeholder={
                intent === 'before'
                  ? ui('For example, show him opening the front door before entering the living room.')
                  : ui('Describe the action or change you want…')
              }
              onChange={(e) => setDirection(e.target.value)}
            />
          </label>
          <button
            type="button"
            className={primary + ' w-full'}
            disabled={!config || !jpeg || busy}
            onClick={analyze}
          >
            {busy ? ui('Analyzing…') : draft ? ui('Analyze again · replace draft') : ui('Analyze frame')}
          </button>
          <label className="block text-xs">
            {ui('Editable prompt')}
            <textarea
              aria-label={ui('Editable frame prompt')}
              rows={6}
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                setNotice('');
              }}
              disabled={busy}
              className={field + ' mt-1'}
              placeholder={ui('Review and edit the prompt here…')}
            />
          </label>
        </div>
      </div>
      {(error || rendered.error) && (
        <p role="alert" className="pt-2 text-xs text-red-300">
          {ui(error || rendered.error)}
        </p>
      )}
      {notice && (
        <p role="status" className="pt-2 text-xs text-emerald-300">
          {ui(notice)}
        </p>
      )}
      <footer className="mt-3 flex flex-wrap justify-end gap-2 border-t border-neutral-800 pt-3">
        <button
          type="button"
          className={btn}
          disabled={!draft.trim() || busy}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(draft.trim());
              setNotice(ui('Copied'));
            } catch {
              setError(ui('Select the draft and copy it manually.'));
            }
          }}
        >
          {ui('Copy')}
        </button>
        {onSave && (
          <button
            type="button"
            className={btn}
            disabled={!draft.trim() || busy}
            onClick={() => {
              try {
                onSave(draft.trim());
                setNotice(ui('Saved in project prompts'));
              } catch (e) {
                setError(e.message);
              }
            }}
          >
            {ui('Save prompt')}
          </button>
        )}
        {onApply && (
          <button
            type="button"
            className={primary}
            disabled={!draft.trim() || busy}
            onClick={() => {
              onApply(draft.trim(), intent, jpeg);
              close();
            }}
          >
            {applyLabel || ui('Use in AI Gen')}
          </button>
        )}
      </footer>
    </dialog>
  );
}
