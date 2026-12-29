import {ui} from '../i18n';
import React, { useEffect, useRef, useState } from 'react';
import { Check, Pause, Play, RotateCcw, Sparkles, Trash2, X } from 'lucide-react';
import type { ClipUpscaleInfo, ProductionAsset } from '../models/assets';
import { clipSourceShortSide, resolutionLabel } from '../models/clipUpscale';

type Props = {
  original: ProductionAsset;
  upscaled: ProductionAsset;
  upscale: ClipUpscaleInfo;
  initialTime?: number;
  onApprove: () => void;
  onRevert: () => void;
  onDiscard: () => void;
  onClose: () => void;
};

export function UpscaleCompareCanvas({
  original,
  upscaled,
  upscale,
  initialTime = 0,
  onApprove,
  onRevert,
  onDiscard,
  onClose,
}: Props) {
  const stageRef = useRef<HTMLDivElement>(null);
  const origVideoRef = useRef<HTMLVideoElement>(null);
  const upVideoRef = useRef<HTMLVideoElement>(null);
  const [split, setSplit] = useState(50);
  const [dragging, setDragging] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(initialTime);
  const [duration, setDuration] = useState(
    Math.max(0.1, original.metadata?.duration ?? upscaled.metadata?.duration ?? 5),
  );
  const isVideo = original.kind === 'video' && upscaled.kind === 'video';

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    if (!isVideo) return;
    const a = origVideoRef.current;
    const b = upVideoRef.current;
    if (!a || !b) return;
    const seekBoth = (t: number) => {
      const clamped = Math.max(0, Math.min(duration, t));
      if (Math.abs(a.currentTime - clamped) > 0.03) a.currentTime = clamped;
      if (Math.abs(b.currentTime - clamped) > 0.03) b.currentTime = clamped;
    };
    seekBoth(initialTime);
  }, [isVideo, initialTime, duration]);

  const updateSplitFromClientX = (clientX: number) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setSplit(Math.max(0, Math.min(100, Math.round(pct * 10) / 10)));
  };

  const togglePlay = () => {
    const a = origVideoRef.current;
    const b = upVideoRef.current;
    if (!a || !b) return;
    if (playing) {
      a.pause();
      b.pause();
      setPlaying(false);
    } else {
      b.currentTime = a.currentTime;
      void a.play().catch(() => {});
      void b.play().catch(() => {});
      setPlaying(true);
    }
  };

  const scrubTo = (nextTime: number) => {
    setTime(nextTime);
    const a = origVideoRef.current;
    const b = upVideoRef.current;
    if (a) a.currentTime = nextTime;
    if (b) b.currentTime = nextTime;
  };

  const origH = clipSourceShortSide(original);
  const upH = clipSourceShortSide(upscaled);
  const origTag = origH ? `${origH}p` : 'Original';
  const upTag = upH ? `${upH >= 2100 ? '4K' : upH >= 1400 ? '2K' : `${upH}p`}` : resolutionLabel(upscale.resolution);

  return (
    <div
      data-testid="upscale-compare-canvas"
      className="flex h-full min-h-0 w-full flex-col bg-neutral-950"
    >
      {/* Top Compare Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-800 bg-neutral-900/90 px-3 py-1.5 text-xs">
        <div className="flex items-center gap-2">
          <Sparkles size={13} className="text-emerald-300" />
          <span className="font-semibold text-neutral-100">{ui('Compare Original vs Upscaled')}</span>
          <span className="rounded bg-neutral-800 px-1.5 py-0.5 font-mono text-[10px] text-neutral-300">
            {origTag} → {upTag}
          </span>
          <span className="hidden text-[11px] text-neutral-400 sm:inline">{ui('Drag divider to wipe')}</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            className={`rounded border px-2 py-0.5 text-[11px] ${split >= 99 ? 'border-amber-400 bg-amber-500/20 text-amber-100' : 'border-neutral-700 bg-neutral-800 text-neutral-300 hover:text-white'}`}
            onClick={() => setSplit(100)}
          >
            {ui('Original')}
          </button>
          <button
            type="button"
            className={`rounded border px-2 py-0.5 text-[11px] ${split > 1 && split < 99 ? 'border-cyan-400 bg-cyan-500/20 text-cyan-100' : 'border-neutral-700 bg-neutral-800 text-neutral-300 hover:text-white'}`}
            onClick={() => setSplit(50)}
          >
            50/50
          </button>
          <button
            type="button"
            className={`rounded border px-2 py-0.5 text-[11px] ${split <= 1 ? 'border-emerald-400 bg-emerald-500/20 text-emerald-100' : 'border-neutral-700 bg-neutral-800 text-neutral-300 hover:text-white'}`}
            onClick={() => setSplit(0)}
          >
            {ui('Upscaled')}
          </button>
          <button
            type="button"
            aria-label={ui('Close compare')}
            title={ui('Close compare (Esc)')}
            onClick={onClose}
            className="ml-1 inline-flex h-6 w-6 items-center justify-center rounded border border-neutral-700 bg-neutral-800 text-neutral-300 hover:bg-neutral-700 hover:text-white"
          >
            <X size={13} />
          </button>
        </div>
      </div>

      {/* Interactive Split-Screen Wipe Stage */}
      <div
        ref={stageRef}
        className="relative min-h-0 flex-1 select-none overflow-hidden bg-black cursor-ew-resize"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          setDragging(true);
          updateSplitFromClientX(e.clientX);
        }}
        onPointerMove={(e) => {
          if (!dragging) return;
          updateSplitFromClientX(e.clientX);
        }}
        onPointerUp={(e) => {
          if (dragging) {
            e.currentTarget.releasePointerCapture(e.pointerId);
            setDragging(false);
          }
        }}
      >
        {/* Base Layer (Right side): Upscaled */}
        {isVideo ? (
          <video
            ref={upVideoRef}
            src={upscaled.url}
            muted
            playsInline
            preload="auto"
            className="pointer-events-none absolute inset-0 h-full w-full object-contain"
          />
        ) : (
          <img
            src={upscaled.url}
            alt={ui('Upscaled {0}', upscaled.name)}
            draggable={false}
            className="pointer-events-none absolute inset-0 h-full w-full object-contain"
          />
        )}

        {/* Clipped Left Layer: Original */}
        <div
          className="pointer-events-none absolute inset-0 overflow-hidden"
          style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}
        >
          {isVideo ? (
            <video
              ref={origVideoRef}
              src={original.url}
              playsInline
              preload="auto"
              onLoadedMetadata={(e) => {
                const d = e.currentTarget.duration;
                if (Number.isFinite(d) && d > 0) setDuration(d);
              }}
              onTimeUpdate={(e) => {
                const t = e.currentTarget.currentTime;
                setTime(t);
                const b = upVideoRef.current;
                if (b && Math.abs(b.currentTime - t) > 0.08) b.currentTime = t;
              }}
              onEnded={() => {
                setPlaying(false);
                upVideoRef.current?.pause();
              }}
              className="h-full w-full object-contain"
            />
          ) : (
            <img
              src={original.url}
              alt={ui('Original {0}', original.name)}
              draggable={false}
              className="h-full w-full object-contain"
            />
          )}
        </div>

        {/* Corner Labels */}
        <div className="pointer-events-none absolute left-3 top-3 rounded-md border border-neutral-600/70 bg-black/75 px-2 py-0.5 text-[11px] font-medium text-neutral-200 backdrop-blur-sm">
          {ui('Original ·')} {origTag}
        </div>
        <div className="pointer-events-none absolute right-3 top-3 rounded-md border border-emerald-400/60 bg-emerald-950/80 px-2 py-0.5 text-[11px] font-semibold text-emerald-200 backdrop-blur-sm">
          {ui('Upscaled ·')} {upTag} ✨
        </div>

        {/* Draggable Vertical Wipe Line & Handle */}
        <div
          role="slider"
          tabIndex={0}
          aria-label={ui('Compare original and upscaled')}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(split)}
          onKeyDown={(e) => {
            const step = e.shiftKey ? 1 : 5;
            if (e.key === 'ArrowLeft') { e.preventDefault(); setSplit((v) => Math.max(0, v - step)); }
            else if (e.key === 'ArrowRight') { e.preventDefault(); setSplit((v) => Math.min(100, v + step)); }
            else if (e.key === 'Home') { e.preventDefault(); setSplit(0); }
            else if (e.key === 'End') { e.preventDefault(); setSplit(100); }
          }}
          style={{ left: `${split}%` }}
          className="absolute inset-y-0 z-10 w-0.5 -translate-x-1/2 bg-white shadow-[0_0_10px_rgba(0,0,0,0.9)] focus:outline-none"
        >
          <div className="absolute left-1/2 top-1/2 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white bg-neutral-950/90 text-xs font-bold text-cyan-200 shadow-lg">
            ◀▶
          </div>
        </div>
      </div>

      {/* Bottom Transport + Approve / Rollback Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-neutral-800 bg-neutral-900/95 px-3 py-2 text-xs">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {isVideo && (
            <>
              <button
                type="button"
                aria-label={playing ? ui('Pause comparison') : ui('Play comparison')}
                onClick={togglePlay}
                className="inline-flex h-7 w-8 items-center justify-center rounded-md bg-violet-600 text-white hover:bg-violet-500"
              >
                {playing ? <Pause size={13} /> : <Play size={13} className="ml-0.5" />}
              </button>
              <input
                type="range"
                aria-label={ui('Comparison playhead')}
                min={0}
                max={duration}
                step={0.04}
                value={Math.min(time, duration)}
                onChange={(e) => scrubTo(Number(e.target.value))}
                className="min-w-24 flex-1 accent-cyan-400"
              />
              <span className="font-mono text-[11px] tabular-nums text-neutral-400">
                {time.toFixed(1)}{ui('s /')} {duration.toFixed(1)}{ui('s')}
              </span>
            </>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          {upscale.status === 'approved' ? (
            <button
              type="button"
              data-testid="compare-rollback-btn"
              onClick={onRevert}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-500/50 bg-amber-500/15 px-2.5 py-1.5 font-medium text-amber-200 hover:bg-amber-500/25"
            >
              <RotateCcw size={13} />
              {ui('Rollback to Original')}
            </button>
          ) : (
            <>
              <button
                type="button"
                data-testid="compare-discard-btn"
                onClick={onDiscard}
                className="inline-flex items-center gap-1 rounded-lg border border-neutral-700 bg-neutral-800 px-2.5 py-1.5 font-medium text-neutral-300 hover:bg-neutral-700 hover:text-white"
              >
                <Trash2 size={13} />
                {ui('Discard')}
              </button>
              <button
                type="button"
                data-testid="compare-approve-btn"
                onClick={onApprove}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white shadow-sm hover:bg-emerald-500"
              >
                <Check size={13} />
                {ui('Approve & Replace (')}{upTag})
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
