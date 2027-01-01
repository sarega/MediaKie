import {AssetPromptDetails} from './AssetPromptDetails';
import {ui,uiDate} from '../i18n';
import { FramePromptButton, sourceSnapshot, type FramePromptActions } from './FramePromptDialog';
import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minimize2,
  PanelRightClose,
  PanelRightOpen,
  RotateCcw,
  Volume2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { ASSET_ROLES, type AssetRole, type ProductionAsset, type SharedAsset } from '../models/assets';
import { RevealInFinder } from './RevealInFinder';
import { Seed3dPreview } from './Seed3dPreview';

type AnyAsset = ProductionAsset | SharedAsset;

type EditFields = {
  name: string;
  onNameChange: (value: string) => void;
  role: AssetRole;
  onRoleChange: (value: AssetRole) => void;
  tags: string;
  onTagsChange: (value: string) => void;
  onSave: (event: React.FormEvent) => void;
};

type Props = {
  projectId?: string;
  framePrompt?: FramePromptActions;
  asset: AnyAsset;
  assets?: AnyAsset[];
  onSelectAsset?: (asset: AnyAsset) => void;
  onClose: () => void;
  busy?: boolean;
  error?: string;
  onReload?: () => void;
  originLabel?: string;
  technicalText?: string;
  generationInfo?: {
    modelName?: string;
    prompt?: string;
    settingsSnapshot?: unknown;
    fileFormat?: string;
  } | null;
  saveLabel?: string;
  onUseVideoFrame?: (url: string, time: number) => void;
  renderActions?: (context: { videoEl: HTMLVideoElement | null }) => React.ReactNode;
  deleteLabel?:string;
  onDelete?: () => void;
} & (EditFields | {[K in keyof EditFields]?:never});

const inputStyle =
  'w-full rounded-lg border border-neutral-700/80 bg-neutral-950 px-3 py-2 text-sm text-neutral-100 focus:border-violet-500 focus:outline-none';
const pillBtn =
  'inline-flex items-center gap-1 rounded-md border border-neutral-700/80 bg-neutral-900 px-2 py-1 text-xs text-neutral-200 hover:bg-neutral-800 disabled:opacity-40';

const kindLabel = (kind: AnyAsset['kind']) =>
  kind === 'archive' ? '3D Model' : kind === 'image' ? 'Image' : kind === 'video' ? 'Video' : 'Audio';

export function AssetPreviewModal({
  projectId,
  framePrompt,
  asset,
  assets,
  onSelectAsset,
  onClose,
  busy = false,
  error = '',
  onReload,
  originLabel,
  technicalText,
  generationInfo,
  name,
  onNameChange,
  role,
  onRoleChange,
  tags,
  onTagsChange,
  onSave,
  saveLabel = 'Save details',
  onUseVideoFrame,
  renderActions,
  onDelete,deleteLabel,
}: Props) {
  const [expanded, setExpanded] = useState(!onSave);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [videoSpeed, setVideoSpeed] = useState(1);
  const dragOrigin = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const [videoEl, setVideoEl] = useState<HTMLVideoElement | null>(null);

  const list = assets && assets.length > 0 ? assets : [asset];
  const currentIndex = list.findIndex((item) => item.id === asset.id);
  const hasPrev = currentIndex > 0;
  const hasNext = currentIndex >= 0 && currentIndex < list.length - 1;

  const goPrev = () => {
    if (hasPrev && onSelectAsset) onSelectAsset(list[currentIndex - 1]);
  };
  const goNext = () => {
    if (hasNext && onSelectAsset) onSelectAsset(list[currentIndex + 1]);
  };

  // Preserve the crop when comparing nearby image revisions.
  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [asset.kind]);
  useEffect(()=>{setVideoSpeed(1);},[asset.id]);

  useEffect(() => {
    if (videoEl) {
      videoEl.playbackRate = videoSpeed;
    }
  }, [videoSpeed, videoEl]);

  const setBoundedZoom = (next: number) => {
    const clamped = Math.max(0.25, Math.min(4, Number(next.toFixed(2))));
    setZoom(clamped);
    if (clamped <= 1) setPan({ x: 0, y: 0 });
  };

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handleWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    if (asset.kind !== 'image') return;
    event.preventDefault();
    const factor = event.deltaY < 0 ? 1.15 : 1 / 1.15;
    setBoundedZoom(zoom * factor);
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (asset.kind !== 'image' || zoom <= 1 || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
    dragOrigin.current = { x: event.clientX, y: event.clientY, panX: pan.x, panY: pan.y };
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging || !dragOrigin.current) return;
    setPan({
      x: dragOrigin.current.panX + (event.clientX - dragOrigin.current.x),
      y: dragOrigin.current.panY + (event.clientY - dragOrigin.current.y),
    });
  };

  const handlePointerUp = () => {
    setDragging(false);
    dragOrigin.current = null;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-2 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={ui('Asset details')}
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          if(!busy)onClose();
          return;
        }
        const target = event.target as HTMLElement | null;
        const inField = Boolean(target?.closest('input, textarea, select, video, audio'));
        if (!inField && onSelectAsset) {
          if (event.key === 'ArrowLeft') {
            event.preventDefault();
            goPrev();
          } else if (event.key === 'ArrowRight') {
            event.preventDefault();
            goNext();
          }
        }
        if (event.key === 'Tab') {
          const focusables = Array.from(
            event.currentTarget.querySelectorAll(
              'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], summary',
            ),
          ) as HTMLElement[];
          const first = focusables[0];
          const last = focusables[focusables.length - 1];
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last?.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first?.focus();
          }
        }
      }}
    >
      <div className="flex h-[92vh] w-full max-w-[95vw] flex-col overflow-hidden rounded-2xl border border-neutral-800 bg-neutral-950 text-neutral-100 shadow-2xl">
        {/* Top Lightbox Bar */}
        <header className="flex shrink-0 flex-wrap items-center gap-2 border-b border-neutral-800 bg-neutral-900/80 px-3 py-2.5 sm:px-4">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span className="shrink-0 rounded-md border border-violet-500/30 bg-violet-500/15 px-2 py-0.5 text-[11px] font-medium text-violet-200">
              {kindLabel(asset.kind)}
            </span>
            <h2 className="truncate text-sm font-semibold text-neutral-100" title={asset.name}>
              {asset.name}
            </h2>
            {originLabel && (
              <span className="hidden max-w-[35%] truncate rounded-md border border-neutral-700 bg-neutral-800/80 px-2 py-0.5 text-[11px] text-neutral-300 sm:inline-block">
                {originLabel}
              </span>
            )}
            {list.length > 1 && currentIndex >= 0 && (
              <span className="shrink-0 font-mono text-xs tabular-nums text-neutral-400">
                {currentIndex + 1} / {list.length}
              </span>
            )}
          </div>

          {/* Media-specific Controls */}
          <div className="flex flex-wrap items-center gap-1.5">
            {asset.kind === 'image' && (
              <div className="flex items-center gap-1 rounded-lg border border-neutral-800 bg-neutral-950/70 px-1.5 py-1" role="group" aria-label={ui('Image zoom controls')}>
                <button
                  type="button"
                  className="rounded p-1 text-neutral-300 hover:bg-neutral-800 hover:text-white disabled:opacity-40"
                  aria-label={ui('Zoom out')}
                  disabled={zoom <= 0.25}
                  onClick={() => setBoundedZoom(zoom / 1.25)}
                >
                  <ZoomOut size={14} />
                </button>
                <span className="min-w-11 text-center font-mono text-xs tabular-nums text-neutral-200">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  className="rounded p-1 text-neutral-300 hover:bg-neutral-800 hover:text-white disabled:opacity-40"
                  aria-label={ui('Zoom in')}
                  disabled={zoom >= 4}
                  onClick={() => setBoundedZoom(zoom * 1.25)}
                >
                  <ZoomIn size={14} />
                </button>
                <button
                  type="button"
                  className={`${pillBtn} ${zoom === 1 ? 'border-violet-500/60 text-violet-200' : ''}`}
                  onClick={resetView}
                >
                  {ui('Fit')}
                </button>
                <button
                  type="button"
                  className={`${pillBtn} ${zoom === 2 ? 'border-violet-500/60 text-violet-200' : ''}`}
                  onClick={() => setBoundedZoom(2)}
                >
                  200%
                </button>
                {(zoom !== 1 || pan.x !== 0 || pan.y !== 0) && (
                  <button
                    type="button"
                    className="rounded p-1 text-neutral-400 hover:bg-neutral-800 hover:text-white"
                    aria-label={ui('Reset image zoom')}
                    onClick={resetView}
                  >
                    <RotateCcw size={13} />
                  </button>
                )}
              </div>
            )}

            {asset.kind === 'video' && (
              <div className="flex items-center gap-1 rounded-lg border border-neutral-800 bg-neutral-950/70 px-1.5 py-1" role="group" aria-label={ui('Playback speed')}>
                {[0.5, 1, 1.5, 2].map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => setVideoSpeed(rate)}
                    className={`rounded px-2 py-0.5 font-mono text-xs ${
                      videoSpeed === rate
                        ? 'bg-violet-600 text-white'
                        : 'text-neutral-300 hover:bg-neutral-800'
                    }`}
                  >
                    {rate}×
                  </button>
                ))}
                {onUseVideoFrame && (
                  <button
                    type="button"
                    className="ml-1 rounded bg-violet-500/20 px-2 py-0.5 text-xs text-violet-200 hover:bg-violet-500/30"
                    onClick={() => {
                      videoEl?.pause();
                      onUseVideoFrame(asset.url, videoEl?.currentTime || 0);
                    }}
                  >
                    {ui('Use frame…')}
                  </button>
                )}
              </div>
            )}

            {list.length > 1 && onSelectAsset && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  className={pillBtn}
                  disabled={!hasPrev}
                  aria-label={ui('Previous asset')}
                  onClick={goPrev}
                >
                  <ChevronLeft size={14} />
                </button>
                <button
                  type="button"
                  className={pillBtn}
                  disabled={!hasNext}
                  aria-label={ui('Next asset')}
                  onClick={goNext}
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            )}

            {(asset.kind === 'image' || asset.kind === 'video') && <FramePromptButton projectId={projectId}
              label={asset.kind === 'image' ? ui('Image to Prompt') : ui('Frame to Prompt')} className={pillBtn + ' min-h-8'}
              onApply={framePrompt?.onApply} onSave={framePrompt?.onSave}
              getSource={() => ({ ...sourceSnapshot(asset, videoEl), context: framePrompt?.context?.() })}/>}
            {projectId && <RevealInFinder url={asset.url} projectId={projectId} className={pillBtn} />}

            {onSave && <>
            <button
              type="button"
              className={pillBtn}
              aria-label={ui('Toggle expanded preview')}
              aria-pressed={expanded}
              title={expanded ? ui('Show details panel') : ui('Expand preview')}
              onClick={() => setExpanded((value) => !value)}
            >
              {expanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
              <span className="hidden sm:inline">{expanded ? ui('Exit expand') : ui('Expand')}</span>
            </button>

            <button
              type="button"
              className="hidden rounded-md border border-neutral-700/80 bg-neutral-900 p-1.5 text-neutral-300 hover:bg-neutral-800 md:inline-flex"
              aria-label={expanded ? ui('Show details drawer') : ui('Hide details drawer')}
              onClick={() => setExpanded((value) => !value)}
            >
              {expanded ? <PanelRightOpen size={15} /> : <PanelRightClose size={15} />}
            </button>

            </>}
            <button
              type="button"
              autoFocus
              disabled={busy}
              aria-label={ui('Close asset details')}
              onClick={onClose}
              className="rounded-md p-1.5 text-neutral-400 hover:bg-neutral-800 hover:text-white disabled:opacity-40"
            >
              <X size={18} />
            </button>
          </div>
        </header>

        {/* Main Body: Stage + Collapsible Details Drawer */}
        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          {/* Media Preview Stage */}
          <div
            className={`relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-black ${
              asset.kind === 'image'
                ? zoom > 1
                  ? dragging
                    ? 'cursor-grabbing'
                    : 'cursor-grab'
                  : 'cursor-zoom-in'
                : ''
            }`}
            onWheel={handleWheel}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onDoubleClick={() => {
              if (asset.kind === 'image') {
                if (zoom === 1) setBoundedZoom(2);
                else resetView();
              }
            }}
          >
            {asset.kind === 'image' ? (
              <img
                src={asset.url}
                alt={asset.name}
                draggable={false}
                className="h-full w-full select-none object-contain transition-transform duration-75"
                style={{
                  transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                }}
              />
            ) : asset.kind === 'video' ? (
              <video
                ref={setVideoEl}
                key={asset.id}
                controls
                playsInline
                src={asset.url}
                className="h-full max-h-full w-full max-w-full object-contain"
              />
            ) : asset.kind === 'archive' ? (
              <div className="h-full w-full p-3">
                <Seed3dPreview url={asset.url} format={generationInfo?.fileFormat} />
              </div>
            ) : (
              <div className="flex w-full max-w-xl flex-col items-center gap-4 rounded-2xl border border-neutral-800 bg-neutral-900/70 p-8 text-center">
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-violet-500/30 bg-violet-500/15 text-violet-300">
                  <Volume2 size={32} />
                </div>
                <div>
                  <p className="text-base font-medium text-neutral-100">{asset.name}</p>
                  {technicalText && <p className="mt-1 text-xs text-neutral-400">{technicalText}</p>}
                </div>
                <audio controls src={asset.url} className="w-full" />
              </div>
            )}

            {asset.kind === 'image' && (
              <span className="pointer-events-none absolute bottom-3 left-3 rounded-md bg-black/70 px-2.5 py-1 text-[11px] text-neutral-300 backdrop-blur-sm">
                {ui('Scroll to zoom · Double-click to toggle 200%')}{zoom > 1 ? ' ' + ui('· Drag to pan') : ''}
              </span>
            )}
          </div>

          {/* Right Collapsible Metadata & Actions Drawer */}
          {onSave && !expanded && (
            <aside
              aria-label={ui('Asset metadata and actions')}
              className="studio-scroll flex max-h-[43%] w-full shrink-0 flex-col gap-4 overflow-y-auto md:max-h-none border-t border-neutral-800 bg-neutral-900/60 p-4 md:w-[350px] md:border-l md:border-t-0"
            >
              {error && (
                <div role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200">
                  {ui(error)}
                  {onReload && (
                    <button
                      type="button"
                      disabled={busy}
                      className="ml-2 underline hover:text-white"
                      onClick={onReload}
                    >
                      {ui('Reload library')}
                    </button>
                  )}
                </div>
              )}

              <div className="rounded-xl border border-neutral-800 bg-neutral-950/60 p-3 text-xs text-neutral-400">
                <p className="break-words leading-relaxed">
                  {technicalText || ui('Technical metadata unavailable')} · {asset.source} ·{' '}
                  {uiDate(asset.createdAt)}
                </p>
                {'sequenceManifestUrl' in asset && asset.sequenceManifestUrl && (
                  <a
                    className="mt-2 inline-block text-xs font-medium text-violet-300 underline hover:text-violet-200"
                    href={asset.sequenceManifestUrl}
                    download
                  >
                    {ui('Download sequence provenance JSON')}
                  </a>
                )}
              </div>

              {generationInfo && (
                <details className="rounded-xl border border-neutral-800 bg-neutral-950/50 p-3 text-xs text-neutral-400">
                  <summary className="cursor-pointer font-medium text-neutral-200">
                    {ui('Generation source and settings')}
                  </summary>
                  <pre className="mt-2 max-h-44 overflow-auto whitespace-pre-wrap break-words font-mono text-[11px] text-neutral-300">
                    {JSON.stringify(
                      {
                        model: generationInfo.modelName,
                        prompt: generationInfo.prompt,
                        settings: generationInfo.settingsSnapshot,
                      },
                      (_key, value) =>
                        typeof value === 'string' && value.startsWith('data:')
                          ? '[media data omitted]'
                          : value,
                      2,
                    ) || ui('Generation source unavailable')}
                  </pre>
                </details>
              )}

              {asset.generationPrompt&&<AssetPromptDetails key={asset.id} asset={asset} logs={[]} saved={new Set()}/>}
              <form onSubmit={onSave} className="space-y-3">
                <label className="block text-xs font-medium text-neutral-300">
                  {ui('Name')}
                  <input
                    required
                    maxLength={200}
                    value={name}
                    onChange={(event) => onNameChange(event.target.value)}
                    className={`${inputStyle} mt-1`}
                  />
                </label>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block text-xs font-medium text-neutral-300">
                    {ui('Role')}
                    <select
                      value={role}
                      onChange={(event) => onRoleChange(event.target.value as AssetRole)}
                      className={`${inputStyle} mt-1`}
                    >
                      {ASSET_ROLES.map((item) => (
                        <option key={item} value={item}>
                          {ui(item)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-xs font-medium text-neutral-300">
                    {ui('Tags (comma separated)')}
                    <input
                      value={tags}
                      onChange={(event) => onTagsChange(event.target.value)}
                      className={`${inputStyle} mt-1`}
                    />
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={busy || !name.trim()}
                  className="w-full rounded-lg bg-violet-600 px-4 py-2 text-sm font-medium text-white hover:bg-violet-500 disabled:opacity-40"
                >
                  {busy ? ui('Saving…') : saveLabel}
                </button>
              </form>

              {renderActions && (
                <div className="space-y-2 border-t border-neutral-800 pt-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {renderActions({ videoEl })}
                  </div>
                </div>
              )}

              {onDelete && (
                <div className="mt-auto border-t border-neutral-800 pt-3">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={onDelete}
                    className="w-full rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs font-medium text-red-300 hover:bg-red-500/20 disabled:opacity-40"
                  >
                    {deleteLabel||ui('Delete asset')}
                  </button>
                </div>
              )}
            </aside>
          )}
        </div>
        {!onSave&&<footer className="flex shrink-0 flex-wrap items-center gap-3 border-t border-neutral-800 px-4 py-3">
          <div className="min-w-0 flex-1 text-xs text-neutral-300">
            <p className="truncate">{originLabel} · {uiDate(asset.createdAt)}</p>
            {asset.generationPrompt&&<details className="studio-scroll max-h-[32vh] overflow-auto"><summary className="cursor-pointer py-1 text-violet-200">{ui('Generation prompts')}</summary><AssetPromptDetails key={asset.id} asset={asset} logs={[]} saved={new Set()}/></details>}
            {error&&<p role="alert" className="text-red-300">{ui(error)}</p>}
          </div>
          {renderActions?.({videoEl})}
        </footer>}
      </div>
    </div>
  );
}
