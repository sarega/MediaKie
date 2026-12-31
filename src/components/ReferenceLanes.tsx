import {ui} from '../i18n';
import {shotDisplayName} from '../models/editorLabels';
import React, { useEffect, useRef, useState } from 'react';
import { Layers, Lock, ChevronDown, ChevronRight } from 'lucide-react';
import { editRegion, type ReferenceRegion as Region, type ReferenceTrack as Track } from '../models/shooting';
import { bundleMembers, referenceBounds, selectedReferences, translatedRegion, type BundleSpan } from '../models/referenceBundles';
import { findSnapTime } from '../models/sequence';
import type { ProductionAsset } from '../models/assets';
import { additive, type useReferenceSelection } from './useReferenceSelection';

export const bundleRowHeight = 36;
export const bundleBandHeight = (groups: BundleSpan[]) => groups.reduce((h, g) => Math.max(h, (g.row + 1) * bundleRowHeight), 0);
const colors = ['#5eead4', '#c4b5fd', '#fdba74', '#7dd3fc', '#fda4af', '#bef264'];
function color(g: BundleSpan) {
  const index = /^Bundle (\d+)$/.exec(g.name)?.[1];
  const slot = index ? Number(index) - 1 : [...g.id].reduce((n, c) => (31 * n + c.charCodeAt(0)) % colors.length, 0);
  return colors[slot % colors.length] ?? colors[0];
}

type Props = {
  tracks: Track[];
  fps: number;
  zoom: number;
  snap: boolean;
  targets: (exclude: string | Set<string>, head: boolean) => number[];
  seek: (time: number) => void;
  label: (r: Region) => string;
  height: (t: Track) => number;
  assets: Map<string, ProductionAsset>;
  selection: ReturnType<typeof useReferenceSelection>;
  drop: (t?: Track, g?: BundleSpan) => React.HTMLAttributes<HTMLDivElement | HTMLButtonElement>;
  compatible: (t: Track, r: Region) => boolean;
  commitOne: (source: Track, dest: Track, original: Region, draft: Region, copy: boolean) => void;
  report: (message: string) => void;
  children: React.ReactNode;
};
type Gesture = {
  x: number; y: number; ids: Set<string>; edge: 'move' | 'left' | 'right';
  original?: Region; group?: BundleSpan; source?: Track; inFrame: number; outFrame: number;
  tracks: Track[]; moved: boolean;
};
type Preview = { ids: Set<string>; delta: number; draft?: Region; dest?: Track; addTo?: BundleSpan; copy: boolean };
type Box = { x: number; y: number; width: number; height: number };

export function ReferenceLanes({ tracks, fps, zoom, snap, targets, seek, label, height, assets, selection: s,
  drop, compatible, commitOne, report, children }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture>();
  const pending = useRef<Preview>();
  const [preview, show] = useState<Preview>();
  const [box, setBox] = useState<Box>();
  const marquee = useRef<{ x: number; y: number; base: Set<string>; original: Set<string>; moved: boolean; track: string }>();
  const byGroup = new Map<string, BundleSpan>(s.groups.map(g => [g.id, g]));
  const band = bundleBandHeight(s.groups);
  const toPx = (f: number) => f * zoom / fps;
  const point = (e: React.PointerEvent) => {
    const bounds = root.current.getBoundingClientRect();
    return { x: e.clientX - bounds.left, y: e.clientY - bounds.top };
  };
  const cancel = () => {
    gesture.current = pending.current = undefined;
    show(undefined);
  };
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || (!gesture.current && !marquee.current)) return;
      cancel();
      marquee.current = undefined;
      setBox(undefined);
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, []);
  const begin = (e: React.PointerEvent<HTMLButtonElement>, t?: Track, r?: Region, group?: BundleSpan) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const picked = group?.members ?? [r.id];
    if (additive(e)) { s.toggleIds(picked); return; }
    const edgeKey = (e.target as HTMLElement).dataset.edge;
    const edge = edgeKey === 'left' || edgeKey === 'right' ? edgeKey : 'move';
    const keep = edge === 'move' && picked.every(id => s.ids.has(id));
    const ids = bundleMembers(s.groups, keep ? s.ids : new Set(picked));
    s.selectIds(ids, r?.id);
    if (t?.locked || group?.locked || (edge === 'move' && tracks.some(track => track.locked && track.regions.some(x => ids.has(x.id))))) {
      report('Unlock the reference tracks before moving this selection.');
      return;
    }
    const bounds = edge === 'move' ? referenceBounds(selectedReferences(tracks, ids)) : { inFrame: r.inFrame, outFrame: r.outFrame };
    gesture.current = { ...point(e), ids, edge, original: r, source: t, group, ...bounds, tracks, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const drag = (e: React.PointerEvent<HTMLButtonElement>) => {
    const g = gesture.current;
    if (!g || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const p = point(e), dx = p.x - g.x, dy = p.y - g.y;
    if (Math.abs(dx) < 2 && Math.abs(dy) < 6) {
      pending.current = undefined;
      show(undefined);
      return;
    }
    g.moved = true;
    const moving = g.edge === 'move';
    const anchor = g.edge === 'right' ? g.outFrame : g.inFrame;
    const raw = anchor / fps + dx / zoom;
    const snapped = findSnapTime(raw, targets(moving ? g.ids : g.original.id, true), zoom, fps, snap, moving ? (g.outFrame - g.inFrame) / fps : 0);
    let time = snapped.time;
    if (snap && !e.metaKey && !e.altKey && snapped.snappedTo === null && Math.abs(raw - Math.round(raw)) * zoom <= 14)
      time = Math.max(0, Math.round(raw));
    const delta = Math.max(-g.inFrame, Math.round(time * fps) - anchor);
    const next: Preview = { ids: g.ids, delta, copy: moving && e.altKey };
    if (moving && !g.group && !g.original.refBundle && !next.copy && p.y >= 0 && p.y < band) {
      const dest = s.groups.find(b => b.row === Math.floor(p.y / bundleRowHeight) && p.x >= toPx(b.inFrame) && p.x < toPx(b.outFrame));
      if (dest && !dest.members.some(id => g.ids.has(id))) {
        next.addTo = dest;
        // Keep an already aligned performance in sync. A loose item dropped from elsewhere starts at the shot.
        next.delta = g.inFrame < dest.outFrame && g.outFrame > dest.inFrame ? 0 : dest.inFrame - g.inFrame;
      }
    }
    if (!next.addTo && g.original && (!moving || (g.ids.size === 1 && !g.original.refBundle))) {
      next.draft = editRegion(g.original, g.edge, delta, fps);
      if (moving) {
        let top = band;
        const hovered = s.visibleTracks.find(t => { top += height(t); return p.y >= top - height(t) && p.y < top; });
        if (hovered && hovered !== g.source && compatible(hovered, next.draft)) next.dest = hovered;
      }
    }
    pending.current = next;
    show(next);
  };
  const finish = () => {
    const g = gesture.current, next = pending.current;
    cancel();
    if (!g) return;
    if (tracks !== g.tracks) { report('References changed during the drag. Try again.'); return; }
    if (!next) {
      if (!g.moved) {
        if (g.group) s.selectIds(new Set(g.group.members));
        else s.choose(g.source.id, g.original.id);
      }
      return;
    }
    if (next.addTo) s.attachTo(next.addTo, g.ids, next.delta);
    else if (next.draft) commitOne(g.source, next.dest ?? g.source, g.original, next.draft, next.copy);
    else s.move(next.ids, next.delta, next.copy);
  };
  const pointer = { onPointerMove: drag, onPointerUp: finish, onPointerCancel: cancel, onLostPointerCapture: cancel };
  const previewDelta = (id: string) => preview && !preview.draft && preview.ids.has(id) ? preview.delta : 0;
  const startBox = (e: React.PointerEvent<HTMLDivElement>, track: string) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    marquee.current = { ...point(e), track, original: s.ids, base: additive(e) ? s.members : new Set(), moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const cancelBox = () => {
    if (marquee.current) s.selectIds(marquee.current.original);
    marquee.current = undefined;
    setBox(undefined);
  };
  const boxEvents = {
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
      const m = marquee.current;
      if (!m || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
      const p = point(e), width = Math.abs(m.x - p.x), heightPx = Math.abs(m.y - p.y);
      if (!m.moved && Math.hypot(width, heightPx) < 4) return;
      m.moved = true;
      const x = Math.min(m.x, p.x), y = Math.min(m.y, p.y);
      setBox({ x, y, width, height: heightPx });
      let top = band;
      const chosen = new Set<string>(m.base);
      if (y < band) for (const g of s.groups) {
        const row = g.row * bundleRowHeight;
        if (row + 2 < y + heightPx && row + bundleRowHeight - 2 > y &&
          toPx(g.inFrame) < x + width && toPx(g.outFrame) > x)
          for (const id of g.members) chosen.add(id);
      }
      for (const t of s.visibleTracks) {
        const bottom = top + height(t);
        if (top + 4 < y + heightPx && bottom - 4 > y) for (const r of t.regions)
          if (!s.folded.has(r.refBundle?.id) && toPx(r.inFrame) < x + width && toPx(r.outFrame) > x) chosen.add(r.id);
        top = bottom;
      }
      s.selectIds(chosen);
    },
    onPointerUp: () => {
      const m = marquee.current;
      marquee.current = undefined;
      setBox(undefined);
      if (m && !m.moved) {
        if (!m.base.size) s.focusTrack(m.track);
        seek(m.x / zoom);
      }
    },
    onPointerCancel: cancelBox,
    onLostPointerCapture: cancelBox,
  };

  function tile(t: Track, original: Region) {
    const delta = previewDelta(original.id);
    const r = preview?.draft?.id === original.id ? preview.draft : delta ? translatedRegion(original, delta) : original;
    const asset = r.kind === 'media' ? assets.get(r.assetIds[0]) : undefined;
    const group = byGroup.get(r.refBundle?.id);
    const tint = group ? color(group) : t.color;
    const selected = s.members.has(r.id);
    return <button type="button" key={r.id} data-testid="reference-region" data-region-id={r.id} data-bundle-id={group?.id}
      aria-label={t.label + ' · ' + label(r)} aria-pressed={selected}
      title={(group ? group.name + ' · ' : '') + label(r) + ' ' + ui('· Shift / ⌘ / Ctrl + click to toggle')}
      className={'ed-ref-region absolute inset-y-1 touch-none select-none overflow-hidden rounded-md border text-left text-xs ' +
        (selected ? 'z-10 ' : '') + (t.locked ? 'cursor-default' : 'cursor-grab active:cursor-grabbing')}
      style={{ left: toPx(r.inFrame), width: Math.max(3, toPx(r.outFrame - r.inFrame)), '--track-tint': tint } as React.CSSProperties}
      onClick={e => {
        if (e.detail !== 0) return;
        if (additive(e)) s.toggleIds([r.id]);
        else { s.choose(t.id, r.id); seek(r.inFrame / fps); }
      }}
      onPointerDown={e => begin(e, t, original)} {...pointer}>
      <span className="sticky left-0 flex h-full max-w-full items-center gap-1.5 truncate px-3">
        {group && <Layers aria-hidden="true" size={13} className="shrink-0" style={{ color: tint }}/>}
        {asset?.kind === 'image' && <img draggable={false} src={asset.url} className="h-8 w-10 object-cover" alt=""/>}
        {asset?.kind === 'video' ? '▶ ' : asset?.kind === 'audio' ? '♫ ' : r.kind === 'text' ? '✎ ' : ''}
        <span className="truncate">{asset ? shotDisplayName(label(r)) : label(r)}</span>
      </span>
      {!t.locked && ['left', 'right'].map(edge => <span key={edge} data-edge={edge}
        style={{ [edge]: 0, width: 'min(12px, 22%)' }}
        className="absolute inset-y-0 cursor-ew-resize bg-white/20 hover:bg-white/70"/>)}
    </button>;
  }

  return <div ref={root} className="relative" data-testid="reference-lanes">
    {band > 0 && <div data-testid="reference-bundle-band" className="relative touch-none border-b border-neutral-700 bg-neutral-900" style={{ height: band }}
      onPointerDown={e => startBox(e, '')} {...boxEvents}>
      {s.groups.map(g => {
        const active = g.members.every(id => s.members.has(id));
        const hot = preview?.addTo?.id === g.id;
        const tint = color(g);
        const folded = s.folded.has(g.id);
        const width = Math.max(3, toPx(g.outFrame - g.inFrame));
        return <div key={g.id} data-active={active} data-drop={hot} data-folded={folded} className="ed-ref-bundle absolute flex h-8 select-none items-stretch overflow-hidden rounded-md border"
          style={{ top: g.row * bundleRowHeight + 2, left: toPx(g.inFrame + previewDelta(g.members[0])), width,
            '--track-tint': tint } as React.CSSProperties}>
          {width >= 76 && <button type="button" className="flex w-7 shrink-0 items-center justify-center border-r border-current/20 hover:bg-black/15"
            aria-label={(folded ? ui('Expand') + ' ' : ui('Collapse') + ' ') + g.name} aria-expanded={!folded}
            title={folded ? ui('Show member tracks') : ui('Fold into one block')}
            onPointerDown={e => e.stopPropagation()} onClick={() => s.foldGroup(g)} {...drop(undefined, g)}>
            {folded ? <ChevronRight size={15}/> : <ChevronDown size={15}/>}
          </button>}
          <button type="button" data-testid="reference-bundle" data-bundle-id={g.id}
          {...drop(undefined, g)} aria-label={g.name + ' · ' + g.members.length + ' ' + ui('references')} aria-pressed={active}
          title={g.name + ' ' + ui('· Drag to move together · Drop references here to add · Double-click to rename')}
          onPointerDown={e => begin(e, undefined, undefined, g)} {...pointer}
          onDoubleClick={() => { if (!g.locked) void s.rename(g); }}
          onClick={e => {
            if (e.detail !== 0) return;
            if (additive(e)) s.toggleIds(g.members);
            else { s.selectIds(new Set(g.members)); seek(g.inFrame / fps); }
          }}
          className={'min-w-0 flex-1 touch-none overflow-hidden text-left text-[11px] font-semibold ' +
            (g.locked ? 'cursor-default' : 'cursor-grab active:cursor-grabbing')}>
          <span className="sticky left-0 inline-flex max-w-full items-center gap-1 truncate px-1.5">
            {g.locked ? <Lock size={12}/> : <Layers size={13}/>}
            {hot ? ui('Add to') + ' ' : ''}{g.name} · {g.members.length}
          </span>
          </button>
        </div>;
      })}
    </div>}
    <div className="relative">
      {children}
      {s.visibleTracks.map(t => <div key={t.id} {...drop(t)} data-testid="reference-lane" data-ref-track-id={t.id}
        style={{ height: height(t) }} onPointerDown={e => startBox(e, t.id)} {...boxEvents}
        className={'relative touch-none border-b border-neutral-800 ' + (t.mute ? 'opacity-50 ' : '') +
          (preview?.dest === t ? 'bg-teal-500/20 ring-1 ring-inset ring-teal-400' : s.headers.has(t.id) ? 'bg-teal-950/40' : '')}>
        {t.regions.map(r => s.folded.has(r.refBundle?.id) ? null : tile(t, r))}
      </div>)}
      <div {...drop()} data-testid="reference-drop" data-tip={ui('Drop an image, video or audio guide to create a track')} className="h-10 border-y border-dashed border-[var(--studio-selected-line)] bg-[var(--studio-selected)] py-2 text-xs text-[color:var(--studio-accent)]">
        <span className="sticky left-3">{ui('Drop reference here')}</span>
      </div>
    </div>
    {box && <div className="pointer-events-none absolute z-30 border border-teal-300 bg-teal-400/15"
      style={{ left: box.x, top: box.y, width: box.width, height: box.height }}/>}
  </div>;
}
