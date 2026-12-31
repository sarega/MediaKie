import {ui} from '../i18n';
import {GuideNotes} from './EditorMonitor';
import {previewBinding} from '../models/shotInputs';
import {shortTrackName} from '../models/editorLabels';
import { Trash2, ChevronsDownUp, ChevronsUpDown } from 'lucide-react';
import { useReferenceSelection, additive } from './useReferenceSelection';
import { ReferenceLanes, bundleBandHeight } from './ReferenceLanes';
import { referenceBundles, shotReferences, withoutBundle, type BundleSpan, type ReferenceClip } from '../models/referenceBundles';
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
  indexPlan, mediaBindings,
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
const input = 'min-h-8 min-w-0 w-full rounded-md border border-neutral-700 bg-neutral-950 px-2 text-xs text-neutral-100';
const accent =
  'min-h-8 rounded-md bg-teal-300 px-2 text-xs font-semibold text-neutral-950 hover:bg-teal-200 disabled:opacity-40';
type Props = {
  timelineDuration: number;
  clock?: { ratio: string; tick: (time:number)=>void; end: ()=>void };
  enabled: boolean;
  trackHeight: number;
  programOnly?: boolean;
  plan: ShootingPlan;
  assets: ProductionAsset[];
  sheets: ReferenceSheet[];
  zoom: number;
  time: number;
  running: boolean;
  seek: (seconds: number) => void;
  context: string;
  fixedShot: boolean;
  marked?: { start: number; end: number };
  shortcutsActive: boolean;
  save: (plan: ShootingPlan, discrete?: boolean) => boolean;
  snap: boolean;
  targets: (ignore?: string | Set<string>, includeHead?: boolean) => number[];
  attach: (id: string) => Promise<ProductionAsset | null>;
  director?: {
    liveScales?: import('../models/gapFrames').LiveScales;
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
          {ui('Play guide ·')} {asset.name}
        </button>
      )}
    </>
  );
}

export function useShootingTracks({
  enabled,
  trackHeight,
  programOnly = false,
  context,
  marked,
  shortcutsActive,
  fixedShot,
  timelineDuration,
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
  const [folded, fold] = useState<string[]>([]);
  const [source, setSource] = useState('');
  const [spanDragSec, setSpanDragSec] = useState<number | null>(null);
  const spanDragRef = useRef<{ startX: number; origSec: number; currentSec: number } | null>(null);
  const [silent, setSilent] = useState(false);
  // Hidden players still supply the clock. Silence the hidden bus without
  // changing the user's monitor mute setting or any mix on the timeline.
  const muteGuides = silent || programOnly;
  const [error, report] = useState('');
  const [showLabels, setShowLabels] = useState(true);
  const [inspectRef, setInspectRef] = useState<{ url: string; name: string; trackLabel: string; color: string } | null>(null);
  const [draggingTrackId, setDraggingTrackId] = useState<string | null>(null);
  const [trackDropTarget, setTrackDropTarget] = useState<{ id: string; position: 'above' | 'below' } | null>(null);
  const [copiedSet, setCopiedSet] = useState<ReferenceClip[]>();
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
  const [shotChoice, focusGroup] = useState<{ id: string; start: number }>();
  const groups = useMemo(() => referenceBundles(tracks), [tracks]);
  const focused = !fixedShot && groups.find(g => g.id === shotChoice?.id && frame >= g.inFrame && frame < g.outFrame);
  useEffect(() => { if (!enabled || !focused) focusGroup(undefined); }, [enabled, focused]);
  useEffect(() => { setCopiedSet(undefined); setCopiedRegion(null); focusGroup(undefined); }, [context]);
  const scopedPlan = useMemo(() => focused ? shotReferences(plan, focused) : plan, [plan, focused]);
  const selection = useReferenceSelection({
    context, plan, enabled, groups, error, shortcuts, marked, report, update, frame,
    span: Math.round((plan.directorState?.spanSec ?? 5) * fps),
    focused, clearShot: () => focusGroup(undefined),
    useShot: fixedShot ? undefined : g => {
      focusGroup({ id: g.id, start: g.inFrame / fps });
      seek(g.inFrame / fps);
      const spanSec = Math.max(0.5, Math.min(45, (g.outFrame - g.inFrame) / fps));
      updateDirectorState({ spanSec, fineSpan: !Number.isInteger(spanSec) });
      if (spanSec !== (g.outFrame - g.inFrame) / fps) report('Shoot duration is limited to 0.5–45 seconds. Check the purple range.');
    },
  });
  const { current, region, choose, remove, duplicate } = selection;
  const byId = useMemo(() => new Map(assets.map((a) => [a.id, a])), [assets]);
  const [failed, setFailed] = useState('');
  const recipe = useMemo(() => enabled && clock ? guideRecipe(scopedPlan, byId, clock.ratio) : null,
    [enabled, scopedPlan, byId, clock?.ratio]);
  // AVFoundation ends at the last media sample. Hand the remaining stills
  // and empty tail to the timeline clock without waiting for a player stall.
  const nativeGuides = running && !!recipe && recipe.json !== failed && frame < Math.round(recipe.end * fps);
  const index = useMemo(() => indexPlan(scopedPlan), [scopedPlan]);
  const active = index.resolveAt(enabled ? frame : -1);
  // Offer only eligible stills. A preview-only guide stays out of the provider inputs.
  const frameCandidates = selection.members.size
    ? tracks.flatMap(t => t.regions.filter(r => selection.members.has(r.id)))
    : active.bindings.map(b => b.region);
  const frameIds = new Set<string>(frameCandidates.flatMap(r =>
    r.kind === 'media' && r.usage === 'reference' ? r.assetIds : []));
  const referenceImages = [...frameIds].map(id => byId.get(id)).filter(a => a?.kind === 'image');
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
  function update(list: Track[], duration = plan.durationFrames, extra?: ProductionAsset, discrete = false) {
    const next = { ...plan, tracks: list, durationFrames: duration };
    if (!validPlan(next, fps, extra ? [...assets, extra] : assets)) {
      report('Check reference bounds, source duration and track names.');
      return false;
    }
    report('');
    return save(next, discrete);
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
      const hit = t.regions.find((r) => (!focused || r.refBundle?.id === focused.id) && r.inFrame < spanEnd && r.outFrame > spanStart);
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
    const refBundle = focused ? { id: focused.id, name: focused.name } : undefined;
    const promptTrack =
      tracks.find((t) => t.role === 'Direction' && t.label === 'Prompt') ??
      tracks.find((t) => t.role === 'Direction' && t.regions.every((r) => r.kind === 'text'));
    if (promptTrack) {
      if (promptTrack.locked) {
        report('Prompt track is locked.');
        return;
      }
      const existing = promptTrack.regions.find((r) => (!focused || r.refBundle?.id === focused.id) && r.kind === 'text' && r.inFrame <= inFrame && r.outFrame > inFrame);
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
        .filter((r) => (!focused || r.refBundle?.id === focused.id) && r.inFrame > inFrame)
        .sort((a, b) => a.inFrame - b.inFrame)[0];
      const safeOut = Math.max(inFrame + 1, nextAfter ? Math.min(outFrame, nextAfter.inFrame) : outFrame);
      const newRegion: Region = {
        refBundle,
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
      regions: [{ id: createLocalId(), kind: 'text', refBundle, text, inFrame, outFrame: safeOut }],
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
    const list = t ? tracks.map((x) => (x === t ? track : x)) : [...tracks, track];
    if (update(list, Math.max(plan.durationFrames, r?.outFrame ?? 0), a)) {
      if (r?.refBundle) selection.selectIds(new Set(referenceBundles(list).find(g => g.id === r.refBundle.id).members), r.id, list);
      else choose(track.id, r?.id);
    }
  }
  const latest = useRef<ShootingPlan | null>(plan);
  useEffect(() => {
    latest.current = plan;
    return () => {
      latest.current = null;
    };
  }, [plan]);
  async function place(key: string, start: number, t?: Track, group?: BundleSpan) {
    if (group?.locked) { report('Unlock the bundle tracks first.'); return; }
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
        usage: 'reference',
        inFrame: start,
        outFrame: group ? Math.min(group.outFrame, duration ? start + Math.floor(duration * fps + 1e-6) : group.outFrame)
          : start + (duration ? Math.floor(duration * fps + 1e-6) : 5 * fps),
        ...(group ? { refBundle: { id: group.id, name: group.name } } : {}),
      },
      a,
      sheet,
    );
  }
  function drop(t?: Track, group?: BundleSpan) {
    return {
      onDragOver: (e: React.DragEvent) => {
        if (!t?.locked && !group?.locked) e.preventDefault();
      },
      onDrop: (e: React.DragEvent) => {
        const shared = e.dataTransfer.getData('application/x-mediakie-shared-asset');
        const key = shared ? 'shared:' + shared : e.dataTransfer.getData('application/x-mediakie-asset');
        if (!key || t?.locked) return;
        e.preventDefault();
        e.stopPropagation();
        const raw = (e.clientX - e.currentTarget.getBoundingClientRect().left) / zoom;
        void place(key, group?.inFrame ?? Math.round(findSnapTime(raw, targets(undefined, true), zoom, fps, snap).time * fps), t, group);
      },
    };
  }
  const split = () => {
    if (!region || current.locked || selection.ids.size !== 1 || frame <= region.inFrame || frame >= region.outFrame) return;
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
  function commitOne(sourceTrack: Track, targetTrack: Track, original: Region, draft: Region, copy: boolean) {
    if (sourceTrack === targetTrack && !copy) {
      if (draft.inFrame !== original.inFrame || draft.outFrame !== original.outFrame)
        replace(sourceTrack, draft);
      return;
    }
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
    const placed: Region = copy ? { ...withoutBundle(draft), id: createLocalId() } : draft;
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
    if (selection.selected.length > 1) {
      setCopiedRegion(null);
      setCopiedSet(structuredClone(selection.selected));
      setClipboardNotice('Copied ' + selection.selected.length + ' references. Paste at a free position on these tracks.');
      return;
    }
    setCopiedSet(undefined);
    const cloned = withoutBundle(structuredClone(region));
    setCopiedRegion({ region: cloned, sourceTrackLabel: current.label });
    setClipboardNotice(`Copied "${label(region)}". Select a compatible track and use Paste ref${shortcuts.paste.length?' ('+shortcutText(shortcuts.paste)+')':''}.`);
  };
  const pasteCopiedRegion = (targetTrack = current) => {
    if (copiedSet) { selection.paste(copiedSet); return; }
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
    if (!enabled || !shortcutsActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) return;
      if (e.defaultPrevented || e.isComposing || e.keyCode===229 ||
        Array.from(document.querySelectorAll('[aria-modal="true"],dialog[open]')).some(dialog=>dialog.getClientRects().length))return;
      const command=editorShortcut(e,shortcuts);
      if (command==='copy' && region && current) {
        e.preventDefault();
        copySelectedRegion();
      } else if (command==='paste' && !e.repeat && (copiedRegion || copiedSet)) {
        e.preventDefault();
        pasteCopiedRegion(current);
      } else if (command==='duplicateRegion' && !e.repeat && selection.members.size) {
        e.preventDefault();
        duplicate();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enabled, shortcutsActive, region, current, copiedRegion, copiedSet, frame, tracks, plan.durationFrames, fps, shortcuts, selection.ids, selection.headers]);
  const height = (t: Track) => (folded.includes(t.id) ? 32 : trackHeight);
  const actions = {
    split,
    remove,
    referenceActions:selection.agentActions,
    selectionKey:enabled?JSON.stringify([plan.directorState?.spanSec,[...selection.headers],[...selection.ids]]):'',
    selectionCount:enabled?(selection.headers.size||selection.ids.size):0,
    bundle: selection.bundle,
    ungroup: selection.ungroup,
    clear: selection.clear,
    tools: selection.tools,
    monitorTools: null as React.ReactNode,
    hasPictureGuides: false,
    count: active.bindings.length,
    addTrack: () => add(),
    fromBin: (id: string) => void place(id, frame),
    canSplit: region && selection.ids.size === 1 && !current.locked && frame > region.inFrame && frame < region.outFrame,
  };
  if (!enabled) return { ...actions, nativeGuides, labels: null, lanes: null, monitor: null, inspector: null };
  const labels = (
    <>
      {!!groups.length && <button type="button" style={{ height: bundleBandHeight(groups) }}
        onClick={() => selection.foldGroup()} aria-expanded={!selection.allFolded}
        aria-label={selection.allFolded ? ui('Expand all bundles') : ui('Collapse all bundles')}
        title={selection.allFolded ? ui('Show reference tracks inside bundles') : ui('Show bundles as single blocks')}
        className="flex w-full items-center justify-between border-b border-neutral-700 bg-neutral-900 px-1.5 text-[12px] font-semibold text-teal-200 hover:bg-teal-950">
        {ui('Bundles ·')} {groups.length}{selection.allFolded ? <ChevronsUpDown size={15}/> : <ChevronsDownUp size={15}/>}
      </button>}
      {selection.visibleTracks.map((t) => {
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
            data-row-height={folded.includes(t.id)?'folded':'shooting'}
            style={{ height: height(t), borderLeft: '3px solid ' + t.color }}
            className={
              'ed-ref-label relative flex items-center border-b border-neutral-800 transition ' +
              (selection.headers.has(t.id) ? 'bg-teal-900/80 ring-1 ring-inset ring-teal-400 ' : t === current ? 'bg-teal-900/40 ' : '') +
              (draggingTrackId === t.id ? 'opacity-45 ' : '') +
              (isDropAbove ? 'border-t-2 border-t-teal-400 ' : '') +
              (isDropBelow ? 'border-b-2 border-b-teal-400 ' : '')
            }
          >
            <span
              className={`flex h-full w-4 shrink-0 select-none items-center justify-center text-[12px] text-neutral-500 ${t.locked ? 'opacity-30' : 'cursor-grab hover:text-teal-300'}`}
              title={t.locked ? ui('Locked track') : ui('Drag up or down to reorder track')}
              aria-hidden="true"
            >
              ⋮⋮
            </span>
            {editingTrackId === t.id ? (
              <input
                aria-label={ui('Rename') + ' ' + t.label}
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
                className="mx-1 h-7 min-w-0 flex-1 rounded border border-teal-400 bg-neutral-950 px-1.5 text-xs text-neutral-100 focus:outline-none"
              />
            ) : (
              <button
                type="button" data-testid="reference-track-label" aria-label={ui('Select reference track') + ' ' + t.label}
                aria-pressed={selection.headers.has(t.id)}
                className="ed-track-name min-w-0 flex-1 truncate px-1 text-left text-xs"
                title={ui('{0} · {1} · Double-click to rename · Mention @{2} in prompt', t.label, t.role, t.label)}
                onClick={(e) => selection.header(t.id, e)}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  if (t.locked) return;
                  setEditingTrackId(t.id);
                  setEditingTrackDraft(t.label);
                }}
              >
                {shortTrackName(t.label)}
                {(t.mute || t.solo || t.locked) && <span className="ed-track-state">{t.locked ? ui('Locked') : t.mute ? ui('Mute') : ui('Solo')}</span>}
              </button>
            )}
            {editingTrackId !== t.id && (
              <div className="ed-track-actions absolute right-0 flex items-center justify-end">
                {height(t) > 32 && <>

                  <button type="button" disabled={t.locked} aria-label={ui('Rename') + ' ' + t.label}
                    title={ui('Rename track (use @') + t.label + ' ' + ui('in prompt)')}
                    className="h-7 w-6 shrink-0 hover:text-teal-300 disabled:opacity-50"
                    onClick={() => { choose(t.id); setEditingTrackId(t.id); setEditingTrackDraft(t.label); }}>
                    {t.locked ? '🔒' : '✎'}
                  </button>
                  <button type="button" disabled={t.locked} aria-label={ui('Delete reference track') + ' ' + t.label}
                    title={t.locked ? ui('Unlock track to delete') : ui('Delete reference track')}
                    className="flex h-7 w-6 shrink-0 items-center justify-center hover:text-rose-300 disabled:opacity-40"
                    onClick={() => void selection.deleteTracks([t])}><Trash2 size={14}/></button>
                </>}
                <button type="button" aria-label={(height(t) > 32 ? ui('Collapse') : ui('Expand')) + ' ' + t.label} aria-expanded={height(t) > 32}
                  className="h-7 w-6 shrink-0 hover:text-teal-300"
                  title={(height(t) > 32 ? ui('Collapse') : ui('Expand')) + ' ' + t.label}
                  onClick={() => fold(height(t) > 32 ? [...folded, t.id] : folded.filter((id) => id !== t.id))}>
                  {height(t) > 32 ? <ChevronsDownUp size={14}/> : <ChevronsUpDown size={14}/>}
                </button>
              </div>
            )}
          </div>
        );
      })}
      <button className="h-10 w-full bg-[var(--studio-selected)] text-xs font-medium text-[color:var(--studio-accent)] hover:underline" onClick={() => add()}>
        {ui('+ Reference')}
      </button>
    </>
  );
  const spanSecPreview = Math.max(0.5, spanDragSec ?? plan.directorState?.spanSec ?? 5);
  const spanLeftPx = (frame / fps) * zoom;
  const spanWidthPx = Math.max(12, spanSecPreview * zoom);
  const lanes = (
    <ReferenceLanes tracks={tracks} fps={fps} zoom={zoom} snap={snap} targets={targets} seek={seek} label={label}
      height={height} assets={byId} selection={selection} drop={drop} compatible={isTrackCompatibleWithRegion} commitOne={commitOne} report={report}>
      {tracks.length > 0 && (
        <div
          data-testid="shooting-span-overlay"
          style={{ left: spanLeftPx, width: spanWidthPx }}
          className="pointer-events-none absolute inset-y-0 z-[15] border-x border-violet-400/75 bg-violet-500/12"
        >
          <span className="sticky top-0 inline-block rounded-br bg-violet-600/90 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-white shadow">
            {ui('Shoot ·')} {+spanSecPreview.toFixed(1)}{ui('s')}
          </span>
          {/* Draggable right-edge handle to resize Shoot Duration directly on the timeline */}
          <div
            role="slider"
            tabIndex={0}
            aria-label={ui('Resize shoot duration on timeline')}
            aria-valuemin={1}
            aria-valuemax={45}
            aria-valuenow={+spanSecPreview.toFixed(1)}
            data-testid="shooting-span-resize-handle"
            title={ui('Drag to adjust Shoot Duration (whole seconds · hold ⌘/⌥ for 0.1s fine)')}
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
    </ReferenceLanes>
  );
  const upcoming = running && !nativeGuides ? index.resolveAt(frame + fps).bindings.filter(b =>
    b.region.kind === 'media' && b.region.sourceDuration !== undefined && b.region.inFrame > frame
  ).slice(0, 4) : [];
  const tiledGuides = nativeGuides && recipe && recipe.tileCount > 1 ? recipe : undefined;
  // At the exclusive end only the monitor holds the final picture. Keep
  // selection, input eligibility, cuts and generation on the actual frame.
  const holdPicture = !running && frame === plan.durationFrames && frame === Math.round(timelineDuration * fps);
  const displayed = holdPicture
    ? index.resolveAt(frame - 1).bindings.filter(({ region }) => region.kind === 'media' &&
        region.assetIds.some(id => byId.get(id)?.kind === 'video' || byId.get(id)?.kind === 'image'))
    : active.bindings;
  const activeVideoTiles = tiledGuides ? displayed.filter(b => tiledGuides.videoSlots.has(b.region.id)) : [];
  // A live video surface must fit the visible monitor even when many image
  // and sound references wrap onto additional rows. Keep motion cards first.
  const monitorBindings = recipe ? [
    ...displayed.filter(b => recipe.videoSlots.has(b.region.id)),
    ...displayed.filter(b => !recipe.videoSlots.has(b.region.id)),
  ] : displayed;
  const visibleBindings = [...monitorBindings, ...upcoming].filter((b) => !tiledGuides?.videoSlots.has(b.region.id));
  const nonMediaBindings = visibleBindings.filter((b) => b.region.kind !== 'media' && b.region.inFrame <= frame);
  const mediaEntries = visibleBindings.flatMap((b) => {
    const r = b.region;
    if (r.kind !== 'media') return [];
    return r.assetIds.map((id) => ({ b, r, id, asset: byId.get(id) }));
  });
  const boardPlaying=mediaEntries.some(e=>e.b.track.label==='Animatic'&&e.asset?.kind==='image'&&e.r.inFrame<=frame);
  const audioOnly=(e:typeof mediaEntries[number])=>boardPlaying&&e.asset?.kind==='audio'&&(e.b.track.label==='Voice guide'||e.b.track.label==='Audio Ref');
  const activeMediaCount = mediaEntries.filter((e) => e.r.inFrame <= frame&&!audioOnly(e)).length;
  const mediaGridCols = activeMediaCount <= 1 ? 1 : activeMediaCount === 2 ? 2 : activeMediaCount === 3 ? 3 : activeMediaCount <= 6 ? 3 : 4;
  const hasPictureGuides = !!activeMediaCount || activeVideoTiles.length > 0;
  const monitorTools = <GuideNotes notes={nonMediaBindings.map(title)} media={hasPictureGuides && !programOnly}
    labels={showLabels} toggleLabels={() => setShowLabels(v => !v)}/>;
  const monitor = (
    <div
      className="studio-scroll relative flex h-full w-full flex-col gap-1.5 overflow-auto bg-neutral-950 p-1.5"
      data-testid="shooting-monitor"
    >
      {nativeGuides && clock && recipe && <MacMonitor {...clock} ratio={recipe.displayRatio} guide muted={muteGuides} recipe={recipe.json} time={time}
        duration={recipe.end} end={()=>{if(recipe.end >= timelineDuration-1e-6)clock.end();}} fps={fps}
        playing={running} fail={()=>setFailed(recipe.json)} />}
      {!hasPictureGuides && nonMediaBindings.length > 0 && <div className="ed-text-guides">
        {nonMediaBindings.map(b => <p key={b.region.id} title={title(b)}>{title(b)}</p>)}
      </div>}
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
      {!displayed.length && (
        <div className="m-auto text-center text-sm text-neutral-400">
          {ui('No references at')} {timelineTimecode(time, fps)}
          <p className="mt-1 text-xs">{ui('Drag media from the Library onto + Reference.')}</p>
        </div>
      )}
      {mediaEntries.length > 0 && (
        <div
          className="ed-guide-grid grid min-h-0 flex-1 gap-1.5"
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
                      title={ui('{0} · {1} (Click to inspect full size)', b.track.label, a.name)}
                    >
                      <img src={a.url} className="h-full w-full object-contain transition group-hover:scale-[1.02]" alt={a.name} />
                    </button>
                  ) : (
                    nativeGuides ? (a?.kind === 'video' && <div data-native-guide style={{width:'100%',height:'100%',alignSelf:'flex-start'}} />) :
                    a && <Guide asset={a} at={r.inFrame > frame ? r.sourceIn : b.sourceIn} running={running && r.inFrame <= frame} muted={muteGuides} />
                  )}
                </div>
                {showLabels && (
                  <div
                    className="ed-guide-caption flex shrink-0 items-center gap-1.5 border-t border-neutral-800/80 bg-neutral-950/95 px-1.5 py-0.5 text-[12px] text-neutral-300"
                    title={`${b.track.label} · ${a?.name ?? ''}`}
                  >
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: b.track.color }} />
                    <span className="truncate font-medium text-neutral-200">{shortTrackName(b.track.label)}</span>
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
          aria-label={ui('Reference preview: {0}', inspectRef.name)}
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
                {ui('Close')}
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
        <strong className="text-teal-200">{ui('Active references ·')} {active.bindings.length}</strong>
        <button className={button} onClick={() => fold(folded.length ? [] : tracks.map((t) => t.id))}>
          {folded.length ? ui('Expand all') : ui('Collapse all')}
        </button>
      </div>
      <div data-testid="active-references" className="space-y-1">
        {active.bindings.map((b) => (
          <button
            title={title(b)}
            className="block min-h-8 w-full truncate rounded bg-neutral-800 px-2 text-left"
            key={b.region.id}
            style={{ borderLeft: '3px solid ' + b.track.color }}
            aria-pressed={selection.members.has(b.region.id)}
            onClick={e => additive(e) ? selection.toggleIds([b.region.id]) : choose(b.track.id, b.region.id)}
          >
            {title(b)}
          </button>
        ))}
      </div>
      <details data-testid="shooting-range" onToggle={(e) => setShowRange(e.currentTarget.open)}>
        <summary className="cursor-pointer text-teal-200">
          {ui('Next')} {+activeSpanSec.toFixed(1)}{ui('s')} {showRange ? '· ' + segments.length + ' ' + ui('intervals') : ''}
        </summary>
        <Seconds label={ui('Shoot Duration (s)')} frames={Math.round(activeSpanSec * fps)} fps={fps} change={(n) => updateDirectorState({ spanSec: Math.max(1, Math.min(45, +(n / fps).toFixed(1))) })} />
        {segments.map((s) => (
          <p key={s.start} className="mt-2 break-words">
            <span className="text-teal-300">
              {timelineTimecode(s.start / fps, fps)} – {timelineTimecode(s.end / fps, fps)}
            </span>{' '}
            {s.bindings.map(title).join(' / ') || ui('Empty')}
          </p>
        ))}
      </details>
      {error && (
        <p role="alert" className="text-amber-300">
          {ui(error)}
        </p>
      )}
      {clipboardNotice && (
        <p role="status" className="text-[12px] text-teal-300">
          {ui(clipboardNotice)}
        </p>
      )}
      <select className={input} aria-label={ui('Reference source')} value={key} onChange={(e) => setSource(e.target.value)}>
        {!options.length && <option value="">{ui('Import media into Library')}</option>}
        {sheets
          .filter((s) => s.assetIds.length)
          .map((s) => (
            <option key={s.id} value={'sheet:' + s.id}>
              {ui('Sheet ·')} {s.name}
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
          {ui('Add at playhead')}
        </button>
        <button className={button} disabled={!key} onClick={() => void place(key, frame)}>
          {ui('New track')}
        </button>
        {copiedSet && <button className={button} onClick={() => pasteCopiedRegion()}>{ui('Paste')} {copiedSet.length} {ui('refs')}</button>}
        {copiedRegion && (
          <button
            className="min-h-8 rounded border border-teal-500/50 bg-teal-500/15 px-2 text-xs text-teal-100 hover:bg-teal-500/30 disabled:opacity-40"
            disabled={current?.locked}
            onClick={() => pasteCopiedRegion(current)}
            {...shortcutHint(shortcuts.paste,`Paste "${label(copiedRegion.region)}" onto "${current?.label ?? 'track'}" at playhead`)}
          >
            {ui('Paste ref')}{shortcuts.paste.length?' ('+shortcutText(shortcuts.paste)+')':''}
          </button>
        )}
      </div>
      {current && (
        <section key={current.id} className="space-y-2 border-t border-neutral-700 pt-2">
          <div className="flex items-center justify-between">
            <strong>{ui('Track')}</strong>
            {ui('Lock')}
            <ToggleSwitch
              label={ui('Lock reference track')}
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
                    label={ui('Start (s)')}
                    frames={region.inFrame}
                    fps={fps}
                    change={(n) => selection.ids.size > 1 || region.refBundle ? selection.move(selection.ids, n - region.inFrame) : replace(current, editRegion(region, 'move', n - region.inFrame, fps))}
                  />
                  <Seconds
                    label={ui('End (s)')}
                    frames={region.outFrame}
                    fps={fps}
                    change={(n) => replace(current, editRegion(region, 'right', n - region.outFrame, fps))}
                  />
                </div>
                {region.kind === 'media' && region.sourceDuration !== undefined && (
                  <p>
                    {ui('Source ·')} {region.sourceIn.toFixed(2)} –{' '}
                    {(region.sourceIn + (region.outFrame - region.inFrame) / fps).toFixed(2)}{ui('s')}
                  </p>
                )}
                <div className="flex flex-wrap gap-1">
                  <button
                    className={button}
                    disabled={frame <= region.inFrame || frame >= region.outFrame}
                    onClick={() => replace(current, editRegion(region, 'left', frame - region.inFrame, fps))}
                  >
                    {ui('Trim start')}
                  </button>
                  <button
                    className={button}
                    disabled={frame <= region.inFrame || frame >= region.outFrame}
                    onClick={() => replace(current, editRegion(region, 'right', frame - region.outFrame, fps))}
                  >
                    {ui('Trim end')}
                  </button>
                  <button
                    className={button}
                    disabled={!actions.canSplit}
                    onClick={split}
                  >
                    {ui('Split')}
                  </button>
                  <button
                    className={button}
                    onClick={copySelectedRegion}
                    {...shortcutHint(shortcuts.copy,ui('Copy reference region'))}
                  >
                    {ui('Copy')}{shortcuts.copy.length?' ('+shortcutText(shortcuts.copy)+')':''}
                  </button>
                  <button
                    className={button}
                    {...shortcutHint(shortcuts.duplicateRegion,ui('Duplicate region'))}
                    onClick={duplicate}
                  >
                    {selection.ids.size > 1 ? ui('Duplicate selected') : ui('Duplicate')}
                  </button>
                  <button className={button} onClick={remove}>
                    {selection.ids.size > 1 ? ui('Remove') + ' ' + selection.ids.size + ' ' + ui('selected') : ui('Remove')}
                  </button>
                  {region.kind === 'media' && !region.sourceDuration && (
                    <button
                      className={button}
                      onClick={() => replace(current, { ...region, outFrame: plan.durationFrames })}
                    >
                      {ui('To session end')}
                    </button>
                  )}
                </div>
                {region.kind === 'media' && (
                  <>
                    <div data-testid="track-input-mode" className="ed-track-input-mode flex items-center justify-between" tabIndex={-1}>
                      <span>{shortTrackName(current.label)} · {ui('Preview only')}</span>
                      <ToggleSwitch
                        label={ui('Preview only')}
                        checked={region.usage === 'preview'}
                        onChange={(v) => replace(current, { ...region, usage: v ? 'preview' : 'reference', previewOnly:v||undefined })}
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
                            {ui('Refresh from')} {s.name}
                          </button>
                        ))}
                  </>
                )}
              </div>
            )}
            <input
              className={input}
              aria-label={ui('Track name')}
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
              aria-label={ui('Reference role')}
              value={current.role}
              onChange={(e) => patch(current, { role: e.target.value as Track['role'] })}
            >
              {referenceRoles.map((role) => (
                <option key={role} value={role}>{ui(role)}</option>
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
                {ui('Collapse / expand')} {ui(current.role)} {ui('tracks')}
              </button>
            )}
            <div className="flex flex-wrap gap-1">
              {trackColors.map((color) => (
                <button
                  className="h-8 w-8 rounded-full border-[6px] border-neutral-900 aria-pressed:ring-1"
                  style={{ backgroundColor: color }}
                  key={color}
                  aria-label={ui('Track color') + ' ' + color}
                  aria-pressed={current.color === color}
                  onClick={() => patch(current, { color })}
                />
              ))}
            </div>
            <div className="flex items-center justify-between">
              {ui('Mute')}
              <ToggleSwitch
                label={ui('Mute reference')}
                checked={current.mute}
                onChange={(mute) => patch(current, { mute })}
              />
            </div>
            <div className="flex items-center justify-between">
              {ui('Solo')}
              <ToggleSwitch
                label={ui('Solo reference')}
                checked={current.solo}
                onChange={(solo) => patch(current, { solo })}
              />
            </div>
            <div className="flex flex-wrap gap-1">
              <button className={button} onClick={() => reorder(-1)}>
                {ui('Move up')}
              </button>
              <button className={button} onClick={() => reorder(1)}>
                {ui('Move down')}
              </button>
              <button
                className={button}
                onClick={() => void selection.deleteTracks([current])}
              >
                {ui('Delete track')}
              </button>
            </div>
          </fieldset>
        </section>
      )}
      <div className="flex items-center justify-between">
        {ui('Monitor mute')}
        <ToggleSwitch label={ui('Monitor mute')} checked={silent} onChange={setSilent} />
      </div>
      <Seconds label={ui('Session duration (s)')} frames={plan.durationFrames} fps={fps} change={(n) => update(tracks, n)} />
      <Seconds label={ui('Playhead (s)')} frames={frame} fps={fps} change={(n) => seek(n / fps)} />
  </>;
  const inspector = (
    <aside
      data-testid="shooting-inspector"
      className="ed-director studio-scroll h-full min-h-0 overflow-y-auto text-xs"
    >
      {director ? (
        <ShootingDirectorPanel liveScales={director.liveScales} capturedReference={director.capturedReference} trackEditor={trackEditor} prompts={director.prompts} savePrompt={director.savePrompt}
          projectId={director.projectId}
          sequenceId={director.sequenceId}
          sequence={director.sequence}
          plan={plan}
          referenceImages={referenceImages}
          shotPlan={scopedPlan}
          referenceShot={focused ? shotChoice : undefined}
          assets={assets}
          frame={frame}
          selectedTrack={current}
          logs={director.logs}
          onGenerate={director.onGenerate}
          onUpdateDirectorState={updateDirectorState}
          onEditInput={(entry, start, end) => {
            // Select the actual guide without changing its usage or seeking the timeline.
            const bindings = mediaBindings(index.resolveRange(start, end));
            const match = previewBinding(entry, bindings, frame);
            if (match) choose(match.track.id, match.region.id);
          }}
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
              choose(id);
            }
          }}
        />
      ):trackEditor}
    </aside>
  );
  return { ...actions, nativeGuides, labels, lanes, monitor, monitorTools, hasPictureGuides, inspector };
}
