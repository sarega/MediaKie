import {editorShortcut,shortcutHint,shortcutText} from '../models/editorShortcuts';
import {useEditorShortcuts} from './useEditorShortcuts';
import { guideRecipe } from '../models/macMonitor';
import { MacMonitor } from './MacMonitor';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createLocalId } from '../lib/localId';
import type { ProductionAsset, ReferenceSheet } from '../models/assets';
import { readMediaMetadata } from '../models/mediaMetadata';
import { findSnapTime, timelineTimecode, type TimelineGap } from '../models/sequence';
import type { TimelineGenJob, TimelineGenTarget } from '../models/timelineGenerate';
import {
  editRegion,
  indexPlan,
  referenceRoles,
  trackColors,
  validPlan,
  type Binding,
  type ReferenceRegion as Region,
  type ReferenceTrack as Track,
  type ShootingDirectorState,
  type ShootingPlan,
} from '../models/shooting';
import { ToggleSwitch } from '../ui/ToggleSwitch';
import { ShootingDirectorPanel } from './ShootingDirectorPanel';
import type { ProductionSequence } from '../models/assets';
import type { GenerationLog } from '../types';

const button =
  'min-h-8 rounded-md border border-neutral-700 bg-neutral-800 px-2 text-xs text-neutral-100 hover:bg-neutral-700 disabled:opacity-40';
const input = 'min-h-8 min-w-0 w-full rounded-md border border-neutral-700 bg-neutral-950 px-2 text-xs text-white';
const accent =
  'min-h-8 rounded-md bg-teal-300 px-2 text-xs font-semibold text-neutral-950 hover:bg-teal-200 disabled:opacity-40';
type Props = {
  clock?: { duration: number; ratio: string; tick: (time:number)=>void; end: ()=>void };
  enabled: boolean;
  plan: ShootingPlan;
  assets: ProductionAsset[];
  sheets: ReferenceSheet[];
  zoom: number;
  time: number;
  running: boolean;
  seek: (seconds: number) => void;
  save: (plan: ShootingPlan) => void;
  snap: boolean;
  targets: (ignore?: string, includeHead?: boolean) => number[];
  attach: (id: string) => Promise<ProductionAsset | null>;
  director?: {
    capturedReference?:string;
    prompts?:string[];savePrompt?:(text:string)=>void;
    projectId: string;
    sequenceId: string;
    sequence: ProductionSequence;
    logs?: GenerationLog[];
    onGenerate?: (prompt: string, image?: string, video?: string, params?: Record<string, any>) => Promise<void>;
    selectedGap?: TimelineGap | null;
    v1GapsCount?: number;
    onContinuity?: () => void;
  onClearGap?: () => void;
    aiGenJobs?: TimelineGenJob[];
    onSubmitGapJob?: (job: TimelineGenJob, prompt: string, params: Record<string, any>) => Promise<void>;
    onInsertGapJob?: (requestId: string, targetOverride?: TimelineGenTarget) => void;
    onDismissGapJob?: (requestId: string) => void;
  };
};

function Seconds({
  label,
  frames,
  fps,
  change,
}: {
  label: string;
  frames: number;
  fps: number;
  change: (frame: number) => void;
}) {
  return (
    <label className="block min-w-0 text-neutral-400">
      {label}
      <input
        className={input}
        type="number"
        min={0}
        step="any"
        key={frames + '/' + fps}
        defaultValue={+(frames / fps).toFixed(5)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
        onBlur={(e) => {
          const n = Math.round(e.target.valueAsNumber * fps);
          if (Number.isSafeInteger(n) && n >= 0 && n !== frames) change(n);
          e.target.value = String(+(frames / fps).toFixed(5));
        }}
      />
    </label>
  );
}

function Guide({
  asset,
  at,
  running,
  muted,
}: {
  asset: ProductionAsset;
  at: number;
  running: boolean;
  muted: boolean;
}) {
  const media = useRef<HTMLVideoElement>(null);
  const lastSeek = useRef(-Infinity);
  const [blocked, setBlocked] = useState(false);
  const sync = () => {
    const el = media.current;
    if (!el || el.readyState < 1) return;
    const delta = at - el.currentTime;
    if (!running) {
      if (Math.abs(delta) > 0.001) el.currentTime = at;
      lastSeek.current = -Infinity;
      return;
    }
    // Repeated seeks while WebKit is starting playback can keep the decoder
    // permanently buffering. Reserve seeks for discontinuities and let it settle.
    if (el.seeking) return;
    const now = performance.now();
    if (Math.abs(delta) > 0.75 && now - lastSeek.current > 1500) {
      lastSeek.current = now;
      el.currentTime = at;
      return;
    }
  };
  useEffect(sync, [at, running]);
  useEffect(() => {
    const el = media.current;
    if (!el) return;
    if (!running) {
      el.pause();
      return;
    }
    let active = true;
    el.play()
      .then(() => {
        if (active) setBlocked(false);
      })
      .catch(() => {
        if (active) setBlocked(true);
      });
    return () => {
      active = false;
      el.pause();
    };
  }, [running, asset.url]);
  return (
    <>
      <video
        ref={media}
        data-guide-start={running ? at : undefined}
        data-guide-audio={asset.kind === 'audio' ? true : undefined}
        src={asset.url}
        onLoadedMetadata={sync}
        playsInline
        muted={muted}
        preload="auto"
        className={asset.kind === 'audio' ? 'hidden' : 'h-full w-full object-contain'}
        onError={() => setBlocked(true)}
      />
      {blocked && (
        <button
          className={button}
          onClick={() =>
            media.current
              ?.play()
              .then(() => setBlocked(false))
              .catch(() => setBlocked(true))
          }
        >
          Play guide · {asset.name}
        </button>
      )}
    </>
  );
}

export function useShootingTracks({
  enabled,
  clock,
  plan,
  assets,
  sheets,
  zoom,
  time,
  running,
  seek,
  save,
  snap,
  targets,
  attach,
  director,
}: Props) {
  const { fps, tracks } = plan;
  const frame = Math.round(time * fps);
  const [selection, select] = useState({ track: '', region: '' });
  const [folded, fold] = useState<string[]>([]);
  const [source, setSource] = useState('');
  const [spanDragSec, setSpanDragSec] = useState<number | null>(null);
  const spanDragRef = useRef<{ startX: number; origSec: number; currentSec: number } | null>(null);
  const [silent, setSilent] = useState(false);
  const [error, report] = useState('');
  const [showLabels, setShowLabels] = useState(true);
  const [inspectRef, setInspectRef] = useState<{ url: string; name: string; trackLabel: string; color: string } | null>(null);
  const [dragTargetTrackId, setDragTargetTrackId] = useState<string | null>(null);
  const [draggingTrackId, setDraggingTrackId] = useState<string | null>(null);
  const [trackDropTarget, setTrackDropTarget] = useState<{ id: string; position: 'above' | 'below' } | null>(null);
  const [copiedRegion, setCopiedRegion] = useState<{ region: Region; sourceTrackLabel: string } | null>(null);
  const shortcuts=useEditorShortcuts();
  const [clipboardNotice, setClipboardNotice] = useState('');
  const [editingTrackId, setEditingTrackId] = useState<string | null>(null);
  const [editingTrackDraft, setEditingTrackDraft] = useState('');
  useEffect(() => {
    if (!inspectRef) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setInspectRef(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [inspectRef]);
  const [drag, setDrag] = useState<Region>();
  const gesture = useRef<{
    x: number;
    y: number;
    scroll: number;
    edge: 'left' | 'right' | 'move';
    sourceTrackId: string;
    targetTrackId: string;
    copy?: boolean;
    draft?: Region;
  }>();
  const current = tracks.find((t) => t.id === selection.track) ?? tracks[0];
  const region = current?.regions.find((r) => r.id === selection.region);
  const byId = useMemo(() => new Map(assets.map((a) => [a.id, a])), [assets]);
  const [failed, setFailed] = useState('');
  const recipe = useMemo(() => enabled && clock ? guideRecipe(plan, byId, clock.ratio) : null,
    [enabled, plan, byId, clock?.ratio]);
  // AVFoundation ends at the last media sample. Hand the remaining stills
  // and empty tail to the timeline clock without waiting for a player stall.
  const nativeGuides = running && !!recipe && recipe.json !== failed && frame < Math.round(recipe.end * fps);
  const index = useMemo(() => indexPlan(plan), [plan]);
  const active = index.resolveAt(enabled ? frame : -1);
  const [showRange, setShowRange] = useState(false);
  const activeSpanSec = Math.max(0.5, spanDragSec ?? plan.directorState?.spanSec ?? 5);
  const segments = useMemo(
    () =>
      enabled && showRange
        ? index.resolveRange(frame, Math.min(plan.durationFrames, frame + Math.round(activeSpanSec * fps)))
        : [],
    [enabled, showRange, index, frame, activeSpanSec, fps, plan.durationFrames],
  );
  const label = (r: Region) =>
    r.kind === 'media'
      ? r.assetIds.map((id) => byId.get(id)?.name ?? 'Missing').join(', ')
      : r.kind === 'text'
        ? r.text
        : r.kind === 'state'
          ? (r.value ?? 'Clear')
          : Object.values(r.values).join(' · ');
  const title = (b: Binding) => b.track.label + ' · ' + label(b.region);
  const choose = (track: string, region = '') => {
    select({ track, region });
    report('');
  };
  function update(list: Track[], duration = plan.durationFrames, extra?: ProductionAsset) {
    const next = { ...plan, tracks: list, durationFrames: duration };
    if (!validPlan(next, fps, extra ? [...assets, extra] : assets)) {
      report('Check reference bounds, source duration and track names.');
      return;
    }
    report('');
    save(next);
  }
  function updateDirectorState(changes: ShootingDirectorState) {
    const merged: ShootingDirectorState = { ...(plan.directorState || {}), ...changes };
    if (merged.cinemaOverride && typeof merged.cinemaOverride === 'object') {
      const cleanCinema: Record<string, string | number | boolean> = {};
      for (const [k, v] of Object.entries(merged.cinemaOverride)) {
        if ((typeof v === 'number' && Number.isFinite(v)) || typeof v === 'boolean' || typeof v === 'string') {
          cleanCinema[k] = v;
        }
      }
      merged.cinemaOverride = cleanCinema;
    }
    if (merged.spanSec !== undefined && (!Number.isFinite(merged.spanSec) || merged.spanSec <= 0)) {
      merged.spanSec = 5;
    }
    const next: ShootingPlan = {
      ...plan,
      directorState: merged,
    };
    if (!validPlan(next, fps, assets)) {
      // Fallback: at least persist spanSec so timeline & panel duration stay locked in sync
      const minimalNext: ShootingPlan = {
        ...plan,
        directorState: { ...(plan.directorState || {}), spanSec: merged.spanSec },
      };
      if (validPlan(minimalNext, fps, assets)) save(minimalNext);
      return;
    }
    save(next);
  }
  function fitActiveTracksToSpan(spanStart: number, spanEnd: number) {
    if (spanEnd <= spanStart) return;
    let changed = false;
    const nextTracks = tracks.map((t) => {
      if (t.locked || t.mute) return t;
      const hit = t.regions.find((r) => r.inFrame < spanEnd && r.outFrame > spanStart);
      if (!hit) return t;
      // Don't stretch fixed-duration video/audio beyond its sourceDuration
      const maxOut =
        hit.kind === 'media' && hit.sourceDuration !== undefined
          ? hit.inFrame + Math.floor((hit.sourceDuration - hit.sourceIn) * fps + 1e-6)
          : Infinity;
      const desiredIn = Math.min(hit.inFrame, spanStart);
      const desiredOut = Math.min(maxOut, Math.max(hit.outFrame, spanEnd));
      if (desiredIn === hit.inFrame && desiredOut === hit.outFrame) return t;
      changed = true;
      return {
        ...t,
        regions: t.regions.map((r) => (r.id === hit.id ? { ...r, inFrame: desiredIn, outFrame: desiredOut } : r)),
      };
    });
    if (changed) {
      update(nextTracks, Math.max(plan.durationFrames, spanEnd));
    }
  }
  function upsertPromptRegion(text: string, inFrame: number, outFrame: number) {
    const trimmed = text.trim();
    const promptTrack =
      tracks.find((t) => t.role === 'Direction' && t.label === 'Prompt') ??
      tracks.find((t) => t.role === 'Direction' && t.regions.every((r) => r.kind === 'text'));
    if (promptTrack) {
      if (promptTrack.locked) {
        report('Prompt track is locked.');
        return;
      }
      const existing = promptTrack.regions.find((r) => r.kind === 'text' && r.inFrame <= inFrame && r.outFrame > inFrame);
      if (existing && existing.kind === 'text') {
        if (!trimmed) {
          patch(promptTrack, { regions: promptTrack.regions.filter((r) => r.id !== existing.id) });
          return;
        }
        if (existing.text === text) return;
        patch(promptTrack, {
          regions: promptTrack.regions.map((r) => (r.id === existing.id ? { ...r, text } : r)),
        });
        return;
      }
      if (!trimmed) return;
      const nextAfter = promptTrack.regions
        .filter((r) => r.inFrame > inFrame)
        .sort((a, b) => a.inFrame - b.inFrame)[0];
      const safeOut = Math.max(inFrame + 1, nextAfter ? Math.min(outFrame, nextAfter.inFrame) : outFrame);
      const newRegion: Region = {
        id: createLocalId(),
        kind: 'text',
        text,
        inFrame,
        outFrame: safeOut,
      };
      const nextTracks = tracks.map((t) =>
        t.id === promptTrack.id
          ? { ...t, regions: [...t.regions, newRegion].sort((a, b) => a.inFrame - b.inFrame) }
          : t,
      );
      update(nextTracks, Math.max(plan.durationFrames, safeOut));
      return;
    }
    if (!trimmed) return;
    const safeOut = Math.max(inFrame + 1, outFrame);
    const newTrack: Track = {
      id: createLocalId(),
      label: 'Prompt',
      role: 'Direction',
      color: '#c4b5fd',
      mute: false,
      solo: false,
      locked: false,
      regions: [{ id: createLocalId(), kind: 'text', text, inFrame, outFrame: safeOut }],
    };
    update([newTrack, ...tracks], Math.max(plan.durationFrames, safeOut));
  }
  function patch(t: Track, changes: Partial<Track>) {
    if (t.locked && changes.locked !== false) return;
    const next = { ...t, ...changes };
    update(
      tracks.map((x) => (x === t ? next : x)),
      next.regions.reduce((d, r) => Math.max(d, r.outFrame), plan.durationFrames),
    );
  }
  function replace(t: Track, r: Region) {
    patch(t, { regions: t.regions.map((x) => (x.id === r.id ? r : x)) });
  }
  function add(t?: Track, r?: Region, a?: ProductionAsset, sheet?: ReferenceSheet) {
    if (t?.locked) return;
    const role = sheet?.kind ?? a?.role;
    const next: Track = t ?? {
      id: createLocalId(),
      label: (sheet?.name || a?.name || 'Reference ' + (tracks.length + 1)).slice(0, 200),
      role:
        role === 'character'
          ? 'Character'
          : role === 'location'
            ? 'Location'
            : role === 'object'
              ? 'Object'
              : role === 'style'
                ? 'Style'
                : role === 'storyboard'
                  ? 'Storyboard'
                  : a?.kind === 'video'
                    ? 'Motion'
                    : a?.kind === 'audio'
                      ? 'Sound'
                      : 'Other',
      color: trackColors[tracks.length % trackColors.length],
      locked: false,
      mute: false,
      solo: false,
      regions: [],
    };
    const track = r ? { ...next, regions: [...next.regions, r] } : next;
    choose(track.id, r?.id);
    update(
      t ? tracks.map((x) => (x === t ? track : x)) : [...tracks, track],
      Math.max(plan.durationFrames, r?.outFrame ?? 0),
      a,
    );
  }
  const latest = useRef<ShootingPlan | null>(plan);
  useEffect(() => {
    latest.current = plan;
    return () => {
      latest.current = null;
    };
  }, [plan]);
  async function place(key: string, start: number, t?: Track) {
    const sheet = sheets.find((s) => 'sheet:' + s.id === key);
    const a = key.startsWith('shared:') ? await attach(key.slice(7)) : byId.get(sheet?.assetIds[0] ?? key);
    if (!a || a.kind === 'archive' || latest.current !== plan) return;
    const duration =
      a.kind === 'image' ? undefined : (a.metadata.duration ?? (await readMediaMetadata(a.url, a.kind))?.duration);
    if (latest.current !== plan) {
      if (latest.current) report('Plan changed. Add the guide again.');
      return;
    }
    if (a.kind !== 'image' && (!duration || duration * fps < 1)) {
      report('Unable to determine guide duration.');
      return;
    }
    add(
      t,
      {
        id: createLocalId(),
        kind: 'media',
        assetIds: sheet ? [...sheet.assetIds] : [a.id],
        sheetId: sheet?.id,
        sourceIn: 0,
        sourceDuration: duration,
        usage: a.kind === 'audio' ? 'preview' : 'reference',
        inFrame: start,
        outFrame: start + (duration ? Math.floor(duration * fps + 1e-6) : 5 * fps),
      },
      a,
      sheet,
    );
  }
  function drop(t?: Track) {
    return {
      onDragOver: (e: React.DragEvent) => {
        if (!t?.locked) e.preventDefault();
      },
      onDrop: (e: React.DragEvent) => {
        const shared = e.dataTransfer.getData('application/x-mediakie-shared-asset');
        const key = shared ? 'shared:' + shared : e.dataTransfer.getData('application/x-mediakie-asset');
        if (!key || t?.locked) return;
        e.preventDefault();
        e.stopPropagation();
        const raw = (e.clientX - e.currentTarget.getBoundingClientRect().left) / zoom;
        void place(key, Math.round(findSnapTime(raw, targets(undefined, true), zoom, fps, snap).time * fps), t);
      },
    };
  }
  const remove = () => {
    if (region) patch(current, { regions: current.regions.filter((x) => x !== region) });
  };
  const split = () => {
    if (!region || frame <= region.inFrame || frame >= region.outFrame) return;
    const right = { ...editRegion(region, 'left', frame - region.inFrame, fps), id: createLocalId() };
    patch(current, {
      regions: current.regions.flatMap((x) => (x === region ? [{ ...region, outFrame: frame }, right] : [x])),
    });
    choose(current.id, right.id);
  };
  function reorder(delta: number) {
    const i = tracks.indexOf(current),
      list = [...tracks];
    if (!list[i + delta] || current.locked || list[i + delta].locked) return;
    list.splice(i, 1);
    list.splice(i + delta, 0, current);
    update(list);
  }
  function reorderTrackById(sourceId: string, targetId: string, position: 'above' | 'below') {
    if (sourceId === targetId) return;
    const srcIndex = tracks.findIndex((t) => t.id === sourceId);
    const dstIndex = tracks.findIndex((t) => t.id === targetId);
    if (srcIndex < 0 || dstIndex < 0) return;
    if (tracks[srcIndex].locked) {
      report('Unlock the track before reordering.');
      return;
    }
    const list = [...tracks];
    const [moved] = list.splice(srcIndex, 1);
    let insertAt = list.findIndex((t) => t.id === targetId);
    if (position === 'below') insertAt += 1;
    list.splice(insertAt, 0, moved);
    update(list);
  }
  function isTrackCompatibleWithRegion(targetTrack: Track, r: Region) {
    if (targetTrack.locked) return false;
    if (!targetTrack.regions.length) return true;
    return targetTrack.regions.every((existing) => existing.kind === r.kind);
  }
  function moveRegionAcrossTracks(sourceTrack: Track, targetTrack: Track, original: Region, draft: Region, copy: boolean) {
    if (targetTrack.locked) {
      report('Target track is locked.');
      return;
    }
    if (!isTrackCompatibleWithRegion(targetTrack, draft)) {
      report(`Cannot place a ${draft.kind} guide onto "${targetTrack.label}" (different track type).`);
      return;
    }
    const overlap = targetTrack.regions.some((x) => x.inFrame < draft.outFrame && x.outFrame > draft.inFrame);
    if (overlap) {
      report(`Target range overlaps an existing guide on "${targetTrack.label}".`);
      return;
    }
    const placed: Region = copy ? { ...draft, id: createLocalId() } : draft;
    const nextTracks = tracks.map((tr) => {
      if (tr.id === sourceTrack.id && !copy) {
        return { ...tr, regions: tr.regions.filter((x) => x.id !== original.id) };
      }
      if (tr.id === targetTrack.id) {
        return { ...tr, regions: [...tr.regions, placed].sort((a, b) => a.inFrame - b.inFrame) };
      }
      return tr;
    });
    update(nextTracks, Math.max(plan.durationFrames, placed.outFrame));
    choose(targetTrack.id, placed.id);
  }
  const copySelectedRegion = () => {
    if (!region || !current) return;
    const cloned = JSON.parse(JSON.stringify(region)) as Region;
    setCopiedRegion({ region: cloned, sourceTrackLabel: current.label });
    setClipboardNotice(`Copied "${label(region)}". Select a compatible track and use Paste ref${shortcuts.paste.length?' ('+shortcutText(shortcuts.paste)+')':''}.`);
  };
  const pasteCopiedRegion = (targetTrack = current) => {
    if (!copiedRegion) return;
    const src = copiedRegion.region;
    const span = Math.max(1, src.outFrame - src.inFrame);
    let dest = targetTrack;
    if (!dest || dest.locked || !isTrackCompatibleWithRegion(dest, src)) {
      dest = tracks.find((tr) => !tr.locked && isTrackCompatibleWithRegion(tr, src) && !tr.regions.some((x) => x.inFrame < frame + span && x.outFrame > frame));
    }
    if (!dest) {
      report('Select an unlocked compatible reference track (or create a new track) to paste.');
      return;
    }
    let startFrame = Math.max(0, frame);
    // If playhead collides on destination track, place right after the blocking region
    const blocker = dest.regions.find((x) => x.inFrame < startFrame + span && x.outFrame > startFrame);
    if (blocker) startFrame = blocker.outFrame;
    const pasted: Region = {
      ...JSON.parse(JSON.stringify(src)),
      id: createLocalId(),
      inFrame: startFrame,
      outFrame: startFrame + span,
    };
    const nextTracks = tracks.map((tr) =>
      tr.id === dest!.id
        ? { ...tr, regions: [...tr.regions, pasted].sort((a, b) => a.inFrame - b.inFrame) }
        : tr,
    );
    update(nextTracks, Math.max(plan.durationFrames, pasted.outFrame));
    choose(dest.id, pasted.id);
    setClipboardNotice(`Pasted "${label(pasted)}" onto "${dest.label}" at ${timelineTimecode(startFrame / fps, fps)}.`);
  };
  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) return;
      if (e.defaultPrevented || e.isComposing || e.keyCode===229 ||
        Array.from(document.querySelectorAll('[aria-modal="true"],dialog[open]')).some(dialog=>dialog.getClientRects().length))return;
      const command=editorShortcut(e,shortcuts);
      if (command==='copy' && region && current) {
        e.preventDefault();
        copySelectedRegion();
      } else if (command==='paste' && !e.repeat && copiedRegion) {
        e.preventDefault();
        pasteCopiedRegion(current);
      } else if (command==='duplicateRegion' && !e.repeat && region && current && !current.locked) {
        e.preventDefault();
        add(current, {
          ...editRegion(region, 'move', region.outFrame - region.inFrame, fps),
          id: createLocalId(),
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enabled, region, current, copiedRegion, frame, tracks, plan.durationFrames, fps, shortcuts]);
  const height = (t: Track) => (folded.includes(t.id) ? 32 : 56);
  const actions = {
    split,
    remove,
    count: active.bindings.length,
    addTrack: () => add(),
    fromBin: (id: string) => void place(id, frame),
    canSplit: region && !current.locked && frame > region.inFrame && frame < region.outFrame,
  };
  if (!enabled) return { ...actions, nativeGuides, labels: null, lanes: null, monitor: null, inspector: null };
  const labels = (
    <>
      {tracks.map((t) => {
        const isDropAbove = trackDropTarget?.id === t.id && trackDropTarget.position === 'above';
        const isDropBelow = trackDropTarget?.id === t.id && trackDropTarget.position === 'below';
        return (
          <div
            key={t.id}
            draggable={!t.locked && editingTrackId !== t.id}
            onDragStart={(e) => {
              if (t.locked) {
                e.preventDefault();
                return;
              }
              e.dataTransfer.setData('application/x-mediakie-ref-track', t.id);
              e.dataTransfer.effectAllowed = 'move';
              setDraggingTrackId(t.id);
            }}
            onDragOver={(e) => {
              if (!draggingTrackId || draggingTrackId === t.id) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
              const rect = e.currentTarget.getBoundingClientRect();
              const position = e.clientY - rect.top < rect.height / 2 ? 'above' : 'below';
              setTrackDropTarget({ id: t.id, position });
            }}
            onDragLeave={() => {
              if (trackDropTarget?.id === t.id) setTrackDropTarget(null);
            }}
            onDrop={(e) => {
              const sourceId = e.dataTransfer.getData('application/x-mediakie-ref-track') || draggingTrackId;
              if (!sourceId || sourceId === t.id) return;
              e.preventDefault();
              e.stopPropagation();
              const rect = e.currentTarget.getBoundingClientRect();
              const position = e.clientY - rect.top < rect.height / 2 ? 'above' : 'below';
              reorderTrackById(sourceId, t.id, position);
              setDraggingTrackId(null);
              setTrackDropTarget(null);
            }}
            onDragEnd={() => {
              setDraggingTrackId(null);
              setTrackDropTarget(null);
            }}
            style={{ height: height(t), borderLeft: '3px solid ' + t.color }}
            className={
              'flex items-center border-b border-neutral-800 transition ' +
              (t === current ? 'bg-teal-900/60 ' : '') +
              (draggingTrackId === t.id ? 'opacity-45 ' : '') +
              (isDropAbove ? 'border-t-2 border-t-teal-400 ' : '') +
              (isDropBelow ? 'border-b-2 border-b-teal-400 ' : '')
            }
          >
            <span
              className={`flex h-full w-4 shrink-0 select-none items-center justify-center text-[10px] text-neutral-500 ${t.locked ? 'opacity-30' : 'cursor-grab hover:text-teal-300'}`}
              title={t.locked ? 'Locked track' : 'Drag up or down to reorder track'}
              aria-hidden="true"
            >
              ⋮⋮
            </span>
            {editingTrackId === t.id ? (
              <input
                aria-label={'Rename ' + t.label}
                data-testid="ref-track-rename-input"
                autoFocus
                maxLength={80}
                value={editingTrackDraft}
                onChange={(e) => setEditingTrackDraft(e.target.value)}
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === 'Enter') {
                    const nextLabel = editingTrackDraft.trim();
                    if (nextLabel && nextLabel !== t.label) patch(t, { label: nextLabel });
                    setEditingTrackId(null);
                  } else if (e.key === 'Escape') {
                    setEditingTrackId(null);
                  }
                }}
                onBlur={() => {
                  const nextLabel = editingTrackDraft.trim();
                  if (nextLabel && nextLabel !== t.label) patch(t, { label: nextLabel });
                  setEditingTrackId(null);
                }}
                className="mx-1 h-7 min-w-0 flex-1 rounded border border-teal-400 bg-neutral-950 px-1.5 text-xs text-white focus:outline-none"
              />
            ) : (
              <button
                className="h-full min-w-0 flex-1 truncate px-1 text-left text-xs text-white"
                title={`${t.label} — Double-click to rename · Mention @${t.label} in prompt`}
                onClick={() => choose(t.id)}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  if (t.locked) return;
                  setEditingTrackId(t.id);
                  setEditingTrackDraft(t.label);
                }}
              >
                {t.label}
                {height(t) > 32 && (
                  <span className="block truncate text-[10px] text-neutral-400">
                    {t.role} {t.mute ? 'M' : ''} {t.solo ? 'S' : ''} {t.locked ? '🔒' : ''}
                  </span>
                )}
              </button>
            )}
            {!t.locked && editingTrackId !== t.id && (
              <button
                type="button"
                aria-label={'Rename ' + t.label}
                title={`Rename track (use @${t.label} in prompt)`}
                className="h-full w-5 shrink-0 text-[10px] text-neutral-500 hover:text-teal-300"
                onClick={(e) => {
                  e.stopPropagation();
                  choose(t.id);
                  setEditingTrackId(t.id);
                  setEditingTrackDraft(t.label);
                }}
              >
                ✎
              </button>
            )}
            <button
              aria-label={'Collapse ' + t.label}
              aria-expanded={height(t) > 32}
              className="h-full w-7"
              onClick={() => fold(height(t) > 32 ? [...folded, t.id] : folded.filter((id) => id !== t.id))}
            >
              {height(t) > 32 ? '−' : '+'}
            </button>
          </div>
        );
      })}
      <button className="h-10 w-full bg-teal-950 text-xs text-teal-200" onClick={() => add()}>
        + Reference
      </button>
    </>
  );
  function tile(t: Track, original: Region) {
    const r = drag?.id === original.id ? drag : original;
    const a = r.kind === 'media' ? byId.get(r.assetIds[0]) : undefined;
    const scroll = (el: HTMLElement) => el.closest('[data-testid="timeline-canvas"]')?.parentElement?.scrollLeft ?? 0;
    const cancel = () => {
      gesture.current = undefined;
      setDrag(undefined);
      setDragTargetTrackId(null);
    };
    return (
      <button
        key={r.id}
        data-testid="reference-region"
        aria-label={t.label + ' · ' + label(r)}
        aria-pressed={region?.id === r.id}
        style={{
          left: (r.inFrame * zoom) / fps,
          width: Math.max(3, ((r.outFrame - r.inFrame) * zoom) / fps),
          backgroundColor: t.color + '30',
          borderColor: t.color,
        }}
        className={
          'absolute inset-y-1 touch-none select-none overflow-hidden rounded-md border text-left text-xs text-white ' +
          (region?.id === r.id ? 'z-10 ring-1 ring-white ' : '') +
          (t.locked ? '' : 'cursor-grab')
        }
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            choose(t.id, r.id);
            seek(r.inFrame / fps);
          }
        }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.stopPropagation();
          choose(t.id, r.id);
          if (t.locked) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          const edge = (e.target as HTMLElement).dataset.edge;
          gesture.current = {
            x: e.clientX,
            y: e.clientY,
            scroll: scroll(e.currentTarget),
            edge: edge === 'left' || edge === 'right' ? edge : 'move',
            sourceTrackId: t.id,
            targetTrackId: t.id,
          };
        }}
        onPointerMove={(e) => {
          const g = gesture.current;
          if (!g || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
          const dx = e.clientX - g.x + scroll(e.currentTarget) - g.scroll;
          const dy = e.clientY - g.y;
          if (Math.abs(dx) < 2 && Math.abs(dy) < 6) {
            g.draft = undefined;
            g.targetTrackId = t.id;
            setDrag(undefined);
            setDragTargetTrackId(null);
            return;
          }
          const anchor = g.edge === 'right' ? original.outFrame : original.inFrame;
          const rawSec = anchor / fps + dx / zoom;
          const snapped = findSnapTime(
            rawSec,
            targets(original.id, true),
            zoom,
            fps,
            snap,
            g.edge === 'move' ? (original.outFrame - original.inFrame) / fps : 0,
          );
          // Default snaps reference edges to whole seconds; hold ⌘ Command or ⌥ Option for fine precision
          let targetSec = snapped.time;
          if (snap && !e.metaKey && !e.altKey && snapped.snappedTo === null) {
            const nearestWhole = Math.round(rawSec);
            if (Math.abs(rawSec - nearestWhole) * zoom <= 14) {
              targetSec = Math.max(0, nearestWhole);
            }
          }
          g.draft = editRegion(original, g.edge, Math.round(targetSec * fps) - anchor, fps);
          g.copy = e.altKey;
          if (g.edge === 'move') {
            const laneNodes = Array.from(document.querySelectorAll<HTMLElement>('[data-ref-track-id]'));
            let hoveredId = t.id;
            for (const node of laneNodes) {
              const rect = node.getBoundingClientRect();
              if (e.clientY >= rect.top && e.clientY <= rect.bottom) {
                hoveredId = node.dataset.refTrackId || t.id;
                break;
              }
            }
            const hoveredTrack = tracks.find((tr) => tr.id === hoveredId);
            if (hoveredTrack && (hoveredTrack.id === t.id || isTrackCompatibleWithRegion(hoveredTrack, g.draft))) {
              g.targetTrackId = hoveredTrack.id;
              setDragTargetTrackId(hoveredTrack.id !== t.id ? hoveredTrack.id : null);
            } else {
              g.targetTrackId = t.id;
              setDragTargetTrackId(null);
            }
          }
          setDrag(g.draft);
        }}
        onPointerUp={() => {
          const g = gesture.current;
          const draft = g?.draft;
          const targetTrackId = g?.targetTrackId ?? t.id;
          const isCopy = Boolean(g?.copy);
          cancel();
          if (!draft) return;
          if (targetTrackId !== t.id) {
            const destTrack = tracks.find((tr) => tr.id === targetTrackId);
            if (destTrack) moveRegionAcrossTracks(t, destTrack, original, draft, isCopy);
          } else if (isCopy) {
            const overlap = t.regions.some((x) => x.inFrame < draft.outFrame && x.outFrame > draft.inFrame);
            if (!overlap) add(t, { ...draft, id: createLocalId() });
            else replace(t, draft);
          } else {
            replace(t, draft);
          }
        }}
        onPointerCancel={cancel}
        onLostPointerCapture={cancel}
      >
        <span className="sticky left-0 inline-flex max-w-full items-center gap-2 truncate px-3">
          {a?.kind === 'image' && <img draggable={false} src={a.url} className="h-8 w-10 object-cover" alt="" />}
          {a?.kind === 'video' ? '▶ ' : a?.kind === 'audio' ? '♫ ' : r.kind === 'text' ? '✎ ' : ''}
          {label(r)}
        </span>
        {!t.locked &&
          ['left', 'right'].map((edge) => (
            <span
              key={edge}
              data-edge={edge}
              style={{ [edge]: 0 }}
              className="absolute inset-y-0 w-3 cursor-ew-resize bg-white/20 hover:bg-white/70"
            />
          ))}
      </button>
    );
  }
  const spanSecPreview = Math.max(0.5, spanDragSec ?? plan.directorState?.spanSec ?? 5);
  const spanLeftPx = (frame / fps) * zoom;
  const spanWidthPx = Math.max(12, spanSecPreview * zoom);
  const lanes = (
    <div className="relative">
      {tracks.length > 0 && (
        <div
          data-testid="shooting-span-overlay"
          style={{ left: spanLeftPx, width: spanWidthPx }}
          className="pointer-events-none absolute inset-y-0 z-[15] border-x border-violet-400/75 bg-violet-500/12"
        >
          <span className="sticky top-0 inline-block rounded-br bg-violet-600/90 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-white shadow">
            Shoot · {+spanSecPreview.toFixed(1)}s
          </span>
          {/* Draggable right-edge handle to resize Shoot Duration directly on the timeline */}
          <div
            role="slider"
            tabIndex={0}
            aria-label="Resize shoot duration on timeline"
            aria-valuemin={1}
            aria-valuemax={45}
            aria-valuenow={+spanSecPreview.toFixed(1)}
            data-testid="shooting-span-resize-handle"
            title="Drag to adjust Shoot Duration (whole seconds · hold ⌘/⌥ for 0.1s fine)"
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              e.stopPropagation();
              e.preventDefault();
              e.currentTarget.setPointerCapture(e.pointerId);
              const startSec = Math.max(0.5, plan.directorState?.spanSec ?? 5);
              spanDragRef.current = { startX: e.clientX, origSec: startSec, currentSec: startSec };
              setSpanDragSec(startSec);
            }}
            onPointerMove={(e) => {
              const d = spanDragRef.current;
              if (!d || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
              e.stopPropagation();
              const dx = e.clientX - d.startX;
              const rawSec = Math.max(0.5, Math.min(45, d.origSec + dx / zoom));
              const fine = e.metaKey || e.altKey;
              const nextSec = fine
                ? Math.max(0.5, Math.min(45, +rawSec.toFixed(1)))
                : Math.max(1, Math.min(45, Math.round(rawSec)));
              d.currentSec = nextSec;
              setSpanDragSec(nextSec);
            }}
            onPointerUp={(e) => {
              const d = spanDragRef.current;
              if (!d) return;
              e.stopPropagation();
              if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
              const finalSec = d.currentSec;
              spanDragRef.current = null;
              setSpanDragSec(null);
              updateDirectorState({ spanSec: finalSec });
            }}
            onPointerCancel={() => {
              spanDragRef.current = null;
              setSpanDragSec(null);
            }}
            className="pointer-events-auto absolute inset-y-0 -right-2 z-20 flex w-4 cursor-ew-resize items-center justify-center group"
          >
            <span className="h-full w-1 bg-violet-400/70 transition group-hover:w-1.5 group-hover:bg-violet-300" />
            <span className="absolute top-1/2 -translate-y-1/2 rounded-full border border-violet-300 bg-violet-600 px-0.5 py-1.5 text-[8px] leading-none text-white shadow group-hover:bg-violet-400">
              ⋮
            </span>
          </div>
        </div>
      )}
      {tracks.map((t) => (
        <div
          key={t.id}
          {...drop(t)}
          data-testid="reference-lane"
          data-ref-track-id={t.id}
          style={{ height: height(t) }}
          className={
            'relative border-b border-neutral-800 transition ' +
            (t.mute ? 'opacity-50 ' : '') +
            (dragTargetTrackId === t.id ? 'bg-teal-500/20 ring-1 ring-inset ring-teal-400 ' : t === current ? 'bg-teal-950/25' : '')
          }
          onPointerDown={(e) => {
            e.stopPropagation();
            choose(t.id);
            seek((e.clientX - e.currentTarget.getBoundingClientRect().left) / zoom);
          }}
        >
          {t.regions.map((r) => tile(t, r))}
        </div>
      ))}
      <div
        {...drop()}
        data-testid="reference-drop"
        className="h-10 border-y border-dashed border-teal-800 bg-teal-950/30 py-2 text-xs text-teal-300"
      >
        <span className="sticky left-3">Drop an image, video or audio guide to create a track</span>
      </div>
    </div>
  );
  const upcoming = running && !nativeGuides ? index.resolveAt(frame + fps).bindings.filter(b =>
    b.region.kind === 'media' && b.region.sourceDuration !== undefined && b.region.inFrame > frame
  ).slice(0, 4) : [];
  const tiledGuides = nativeGuides && recipe && recipe.tileCount > 1 ? recipe : undefined;
  const activeVideoTiles = tiledGuides ? active.bindings.filter(b => tiledGuides.videoSlots.has(b.region.id)) : [];
  // A live video surface must fit the visible monitor even when many image
  // and sound references wrap onto additional rows. Keep motion cards first.
  const monitorBindings = recipe ? [
    ...active.bindings.filter(b => recipe.videoSlots.has(b.region.id)),
    ...active.bindings.filter(b => !recipe.videoSlots.has(b.region.id)),
  ] : active.bindings;
  const visibleBindings = [...monitorBindings, ...upcoming].filter((b) => !tiledGuides?.videoSlots.has(b.region.id));
  const nonMediaBindings = visibleBindings.filter((b) => b.region.kind !== 'media' && b.region.inFrame <= frame);
  const mediaEntries = visibleBindings.flatMap((b) => {
    const r = b.region;
    if (r.kind !== 'media') return [];
    return r.assetIds.map((id) => ({ b, r, id, asset: byId.get(id) }));
  });
  const boardPlaying=mediaEntries.some(e=>e.b.track.label==='Animatic'&&e.asset?.kind==='image'&&e.r.inFrame<=frame);
  const audioOnly=(e:typeof mediaEntries[number])=>boardPlaying&&e.asset?.kind==='audio'&&e.b.track.label==='Voice guide';
  const activeMediaCount = mediaEntries.filter((e) => e.r.inFrame <= frame&&!audioOnly(e)).length;
  const mediaGridCols = activeMediaCount <= 1 ? 1 : activeMediaCount === 2 ? 2 : activeMediaCount === 3 ? 3 : activeMediaCount <= 6 ? 3 : 4;
  const monitor = (
    <div
      className="studio-scroll relative flex h-full w-full flex-col gap-1.5 overflow-auto bg-neutral-950 p-1.5"
      data-testid="shooting-monitor"
    >
      {nativeGuides && clock && recipe && <MacMonitor {...clock} ratio={recipe.displayRatio} guide muted={silent} recipe={recipe.json} time={time}
        duration={recipe.end} end={()=>{if(recipe.end >= clock.duration-1e-6)clock.end();}} fps={fps}
        playing={running} fail={()=>setFailed(recipe.json)} />}
      {(nonMediaBindings.length > 0 || activeMediaCount > 0) && (
        <div className="flex shrink-0 items-center justify-between gap-2 px-0.5">
          <div className="flex min-w-0 flex-wrap items-center gap-1">
            {nonMediaBindings.map((b) => (
              <span
                key={b.region.id}
                title={title(b)}
                className="inline-flex max-w-[220px] items-center gap-1 truncate rounded border border-neutral-800 bg-neutral-900/90 px-1.5 py-0.5 text-[10px] font-medium text-neutral-200"
                style={{ borderLeftWidth: 3, borderLeftColor: b.track.color }}
              >
                {title(b)}
              </span>
            ))}
          </div>
          {activeMediaCount > 0 && (
            <button
              type="button"
              data-testid="toggle-ref-labels-btn"
              onClick={() => setShowLabels((v) => !v)}
              aria-pressed={showLabels}
              className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-medium transition ${
                showLabels
                  ? 'border-neutral-700 bg-neutral-900 text-neutral-300 hover:text-white'
                  : 'border-teal-500/50 bg-teal-500/15 text-teal-200'
              }`}
              title={showLabels ? 'Hide reference captions for unobstructed preview' : 'Show reference captions'}
            >
              {showLabels ? 'Hide labels' : 'Show labels'}
            </button>
          )}
        </div>
      )}
      {tiledGuides && activeVideoTiles.length > 0 && (
        <div className="flex min-h-0 w-full flex-col overflow-hidden rounded-lg bg-neutral-900" style={{height:'56%'}}>
          <div data-native-guide data-guide-tiles={tiledGuides.tileCount} className="min-h-0 flex-1" />
          <div className="grid shrink-0 gap-x-2 bg-black px-2 py-1 text-xs text-white"
            style={{gridTemplateColumns:`repeat(${Math.ceil(Math.sqrt(tiledGuides.tileCount))},minmax(0,1fr))`}}>
            {Array.from({length:tiledGuides.tileCount},(_,slot)=>{
              const b=activeVideoTiles.find(binding=>tiledGuides.videoSlots.get(binding.region.id)===slot);
              return <span key={slot} className="truncate" title={b?title(b):undefined}>{b?`${slot+1}. ${title(b)}`:''}</span>;
            })}
          </div>
        </div>
      )}
      {!active.bindings.length && (
        <div className="m-auto text-center text-sm text-neutral-400">
          No references at {timelineTimecode(time, fps)}
          <p className="mt-1 text-xs">Drag media from the Library onto + Reference.</p>
        </div>
      )}
      {mediaEntries.length > 0 && (
        <div
          className="grid min-h-0 flex-1 gap-1.5"
          style={{
            gridTemplateColumns: `repeat(${mediaGridCols}, minmax(0, 1fr))`,
            gridAutoRows: activeMediaCount <= 3 ? 'minmax(0, 1fr)' : 'minmax(84px, 1fr)',
          }}
        >
          {mediaEntries.map(({ b, r, id, asset: a }) => {
            const hidden = r.inFrame > frame || audioOnly({b,r,id,asset:a});
            return (
              <div
                key={r.id + id}
                data-reference-region={r.id}
                className="group flex min-h-0 min-w-0 flex-col overflow-hidden rounded-lg border border-neutral-800/80 bg-neutral-900"
                style={{ display: hidden ? 'none' : undefined }}
              >
                <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-black/70">
                  {a?.kind === 'image' ? (
                    <button
                      type="button"
                      onClick={() => setInspectRef({ url: a.url, name: a.name, trackLabel: b.track.label, color: b.track.color })}
                      className="flex h-full w-full cursor-zoom-in items-center justify-center focus:outline-none focus:ring-1 focus:ring-teal-400"
                      title={`${b.track.label} · ${a.name} (Click to inspect full size)`}
                    >
                      <img src={a.url} className="h-full w-full object-contain transition group-hover:scale-[1.02]" alt={a.name} />
                    </button>
                  ) : (
                    nativeGuides ? (a?.kind === 'video' && <div data-native-guide style={{width:'100%',height:'100%',alignSelf:'flex-start'}} />) :
                    a && <Guide asset={a} at={r.inFrame > frame ? r.sourceIn : b.sourceIn} running={running && r.inFrame <= frame} muted={silent} />
                  )}
                </div>
                {showLabels && (
                  <div
                    className="flex shrink-0 items-center gap-1.5 border-t border-neutral-800/80 bg-neutral-950/95 px-1.5 py-0.5 text-[10px] text-neutral-300"
                    title={`${b.track.label} · ${a?.name ?? ''}`}
                  >
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: b.track.color }} />
                    <span className="truncate font-medium text-neutral-200">{b.track.label}</span>
                    {a?.name && <span className="truncate text-neutral-400">· {a.name}</span>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      {inspectRef && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Reference preview: ${inspectRef.name}`}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/85 p-6 backdrop-blur-sm"
          onClick={() => setInspectRef(null)}
        >
          <div className="flex max-h-full max-w-5xl flex-col overflow-hidden rounded-xl border border-neutral-700 bg-neutral-950 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between gap-4 border-b border-neutral-800 px-3 py-2 text-xs">
              <div className="flex min-w-0 items-center gap-2">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: inspectRef.color }} />
                <span className="font-semibold text-white">{inspectRef.trackLabel}</span>
                <span className="truncate text-neutral-400">{inspectRef.name}</span>
              </div>
              <button
                type="button"
                onClick={() => setInspectRef(null)}
                className="rounded border border-neutral-700 bg-neutral-900 px-2.5 py-1 text-xs font-medium text-neutral-200 hover:bg-neutral-800 hover:text-white"
              >
                Close
              </button>
            </div>
            <div className="flex min-h-0 flex-1 items-center justify-center bg-black p-3">
              <img src={inspectRef.url} alt={inspectRef.name} className="max-h-[78vh] max-w-full object-contain" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
  const options = assets.filter((a) => a.kind !== 'archive');
  const key =
    options.some((a) => a.id === source) || sheets.some((s) => 'sheet:' + s.id === source)
      ? source
      : (options[0]?.id ?? '');
  const trackEditor=<>
      <div className="flex flex-wrap items-center justify-between">
        <strong className="text-teal-200">Active references · {active.bindings.length}</strong>
        <button className={button} onClick={() => fold(folded.length ? [] : tracks.map((t) => t.id))}>
          {folded.length ? 'Expand all' : 'Collapse all'}
        </button>
      </div>
      <div data-testid="active-references" className="space-y-1">
        {active.bindings.map((b) => (
          <button
            title={title(b)}
            className="block min-h-8 w-full truncate rounded bg-neutral-800 px-2 text-left"
            key={b.region.id}
            style={{ borderLeft: '3px solid ' + b.track.color }}
            onClick={() => choose(b.track.id, b.region.id)}
          >
            {title(b)}
          </button>
        ))}
      </div>
      <details data-testid="shooting-range" onToggle={(e) => setShowRange(e.currentTarget.open)}>
        <summary className="cursor-pointer text-teal-200">
          Next {+activeSpanSec.toFixed(1)}s {showRange ? '· ' + segments.length + ' intervals' : ''}
        </summary>
        <Seconds label="Shoot Duration (s)" frames={Math.round(activeSpanSec * fps)} fps={fps} change={(n) => updateDirectorState({ spanSec: Math.max(1, Math.min(45, +(n / fps).toFixed(1))) })} />
        {segments.map((s) => (
          <p key={s.start} className="mt-2 break-words">
            <span className="text-teal-300">
              {timelineTimecode(s.start / fps, fps)} – {timelineTimecode(s.end / fps, fps)}
            </span>{' '}
            {s.bindings.map(title).join(' / ') || 'Empty'}
          </p>
        ))}
      </details>
      {error && (
        <p role="alert" className="text-amber-300">
          {error}
        </p>
      )}
      {clipboardNotice && (
        <p role="status" className="text-[11px] text-teal-300">
          {clipboardNotice}
        </p>
      )}
      <select className={input} aria-label="Reference source" value={key} onChange={(e) => setSource(e.target.value)}>
        {!options.length && <option value="">Import media into Library</option>}
        {sheets
          .filter((s) => s.assetIds.length)
          .map((s) => (
            <option key={s.id} value={'sheet:' + s.id}>
              Sheet · {s.name}
            </option>
          ))}
        {options.map((a) => (
          <option key={a.id} value={a.id}>
            {a.name}
          </option>
        ))}
      </select>
      <div className="flex flex-wrap gap-1">
        <button className={accent} disabled={!key || current?.locked} onClick={() => void place(key, frame, current)}>
          Add at playhead
        </button>
        <button className={button} disabled={!key} onClick={() => void place(key, frame)}>
          New track
        </button>
        {copiedRegion && (
          <button
            className="min-h-8 rounded border border-teal-500/50 bg-teal-500/15 px-2 text-xs text-teal-100 hover:bg-teal-500/30 disabled:opacity-40"
            disabled={current?.locked}
            onClick={() => pasteCopiedRegion(current)}
            {...shortcutHint(shortcuts.paste,`Paste "${label(copiedRegion.region)}" onto "${current?.label ?? 'track'}" at playhead`)}
          >
            Paste ref{shortcuts.paste.length?' ('+shortcutText(shortcuts.paste)+')':''}
          </button>
        )}
      </div>
      {current && (
        <section key={current.id} className="space-y-2 border-t border-neutral-700 pt-2">
          <div className="flex items-center justify-between">
            <strong>Track</strong>
            Lock
            <ToggleSwitch
              label="Lock reference track"
              checked={current.locked}
              onChange={(locked) => patch(current, { locked })}
            />
          </div>
          <fieldset disabled={current.locked} className="min-w-0 space-y-2 disabled:opacity-60">
            {region && (
              <div className="space-y-2 rounded-lg bg-neutral-950/60 p-2">
                <p className="truncate text-teal-200">{label(region)}</p>
                <div className="grid grid-cols-2 gap-1">
                  <Seconds
                    label="Start (s)"
                    frames={region.inFrame}
                    fps={fps}
                    change={(n) => replace(current, editRegion(region, 'move', n - region.inFrame, fps))}
                  />
                  <Seconds
                    label="End (s)"
                    frames={region.outFrame}
                    fps={fps}
                    change={(n) => replace(current, editRegion(region, 'right', n - region.outFrame, fps))}
                  />
                </div>
                {region.kind === 'media' && region.sourceDuration !== undefined && (
                  <p>
                    Source · {region.sourceIn.toFixed(2)} –{' '}
                    {(region.sourceIn + (region.outFrame - region.inFrame) / fps).toFixed(2)}s
                  </p>
                )}
                <div className="flex flex-wrap gap-1">
                  <button
                    className={button}
                    disabled={frame <= region.inFrame || frame >= region.outFrame}
                    onClick={() => replace(current, editRegion(region, 'left', frame - region.inFrame, fps))}
                  >
                    Trim start
                  </button>
                  <button
                    className={button}
                    disabled={frame <= region.inFrame || frame >= region.outFrame}
                    onClick={() => replace(current, editRegion(region, 'right', frame - region.outFrame, fps))}
                  >
                    Trim end
                  </button>
                  <button
                    className={button}
                    disabled={frame <= region.inFrame || frame >= region.outFrame}
                    onClick={split}
                  >
                    Split
                  </button>
                  <button
                    className={button}
                    onClick={copySelectedRegion}
                    {...shortcutHint(shortcuts.copy,'Copy reference region')}
                  >
                    Copy{shortcuts.copy.length?' ('+shortcutText(shortcuts.copy)+')':''}
                  </button>
                  <button
                    className={button}
                    {...shortcutHint(shortcuts.duplicateRegion,'Duplicate region')}
                    onClick={() =>
                      add(current, {
                        ...editRegion(region, 'move', region.outFrame - region.inFrame, fps),
                        id: createLocalId(),
                      })
                    }
                  >
                    Duplicate
                  </button>
                  <button className={button} onClick={remove}>
                    Remove
                  </button>
                  {region.kind === 'media' && !region.sourceDuration && (
                    <button
                      className={button}
                      onClick={() => replace(current, { ...region, outFrame: plan.durationFrames })}
                    >
                      To session end
                    </button>
                  )}
                </div>
                {region.kind === 'media' && (
                  <>
                    <div className="flex items-center justify-between">
                      Preview only
                      <ToggleSwitch
                        label="Preview only"
                        checked={region.usage === 'preview'}
                        onChange={(v) => replace(current, { ...region, usage: v ? 'preview' : 'reference' })}
                      />
                    </div>
                    {region.sheetId &&
                      sheets
                        .filter((s) => s.id === region.sheetId && s.assetIds.length)
                        .map((s) => (
                          <button
                            className={button}
                            key={s.id}
                            onClick={() => replace(current, { ...region, assetIds: [...s.assetIds] })}
                          >
                            Refresh from {s.name}
                          </button>
                        ))}
                  </>
                )}
              </div>
            )}
            <input
              className={input}
              aria-label="Track name"
              key={current.label}
              maxLength={200}
              defaultValue={current.label}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur();
              }}
              onBlur={(e) => {
                const label = e.target.value.trim();
                if (label && label !== current.label) patch(current, { label });
                else e.target.value = current.label;
              }}
            />
            <select
              className={input}
              aria-label="Reference role"
              value={current.role}
              onChange={(e) => patch(current, { role: e.target.value as Track['role'] })}
            >
              {referenceRoles.map((role) => (
                <option key={role}>{role}</option>
              ))}
            </select>
            {tracks.some((t) => t !== current && t.role === current.role) && (
              <button
                className={button}
                onClick={() => {
                  const group = tracks.filter((t) => t.role === current.role).map((t) => t.id);
                  fold(
                    group.every((id) => folded.includes(id))
                      ? folded.filter((id) => !group.includes(id))
                      : [...new Set([...folded, ...group])],
                  );
                }}
              >
                Collapse / expand {current.role} tracks
              </button>
            )}
            <div className="flex flex-wrap gap-1">
              {trackColors.map((color) => (
                <button
                  className="h-8 w-8 rounded-full border-[6px] border-neutral-900 aria-pressed:ring-1"
                  style={{ backgroundColor: color }}
                  key={color}
                  aria-label={'Track color ' + color}
                  aria-pressed={current.color === color}
                  onClick={() => patch(current, { color })}
                />
              ))}
            </div>
            <div className="flex items-center justify-between">
              Mute
              <ToggleSwitch
                label="Mute reference"
                checked={current.mute}
                onChange={(mute) => patch(current, { mute })}
              />
            </div>
            <div className="flex items-center justify-between">
              Solo
              <ToggleSwitch
                label="Solo reference"
                checked={current.solo}
                onChange={(solo) => patch(current, { solo })}
              />
            </div>
            <div className="flex flex-wrap gap-1">
              <button className={button} onClick={() => reorder(-1)}>
                Move up
              </button>
              <button className={button} onClick={() => reorder(1)}>
                Move down
              </button>
              <button
                className={button}
                onClick={() => {
                  if (!current.regions.length || confirm('Remove this track and its regions? Library media will stay.'))
                    update(tracks.filter((t) => t !== current));
                }}
              >
                Delete track
              </button>
            </div>
          </fieldset>
        </section>
      )}
      <div className="flex items-center justify-between">
        Monitor mute
        <ToggleSwitch label="Monitor mute" checked={silent} onChange={setSilent} />
      </div>
      <Seconds label="Session duration (s)" frames={plan.durationFrames} fps={fps} change={(n) => update(tracks, n)} />
      <Seconds label="Playhead (s)" frames={frame} fps={fps} change={(n) => seek(n / fps)} />
  </>;
  const inspector = (
    <aside
      data-testid="shooting-inspector"
      className="studio-scroll h-full space-y-3 overflow-y-auto rounded-xl border border-teal-900 bg-neutral-900 p-3 text-xs text-neutral-200"
    >
      {director ? (
        <ShootingDirectorPanel capturedReference={director.capturedReference} trackEditor={trackEditor} prompts={director.prompts} savePrompt={director.savePrompt}
          projectId={director.projectId}
          sequenceId={director.sequenceId}
          sequence={director.sequence}
          plan={plan}
          assets={assets}
          frame={frame}
          selectedTrack={current}
          logs={director.logs}
          onGenerate={director.onGenerate}
          onUpdateDirectorState={updateDirectorState}
          onFitTracksToSpan={fitActiveTracksToSpan}
          onUpsertPromptRegion={upsertPromptRegion}
          selectedGap={director.selectedGap}
          v1GapsCount={director.v1GapsCount}
          onClearGap={director.onClearGap} onContinuity={director.onContinuity}
          aiGenJobs={director.aiGenJobs}
          onSubmitGapJob={director.onSubmitGapJob}
          onInsertGapJob={director.onInsertGapJob}
          onDismissGapJob={director.onDismissGapJob}
          onSeek={seek}
          onAddRegion={(role, region) => {
            const targetTrack =
              (current && !current.locked && current.role === role && isTrackCompatibleWithRegion(current, region)
                ? current
                : tracks.find((t) => !t.locked && t.role === role && isTrackCompatibleWithRegion(t, region))) || null;
            if (targetTrack) {
              patch(targetTrack, { regions: [...targetTrack.regions, region] });
            } else {
              const id = createLocalId();
              update([
                ...tracks,
                {
                  id,
                  label: role,
                  role,
                  color: trackColors[tracks.length % trackColors.length],
                  mute: false,
                  solo: false,
                  locked: false,
                  regions: [region],
                },
              ]);
              select({ track: id, region: '' });
            }
          }}
        />
      ):trackEditor}
    </aside>
  );
  return { ...actions, nativeGuides, labels, lanes, monitor, inspector };
}
