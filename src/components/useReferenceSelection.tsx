import {ui} from '../i18n';
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Layers, Trash2, Ungroup, CopyPlus, ChevronsUpDown, ChevronsDownUp, Pencil, X, ScanLine, ChevronDown } from 'lucide-react';
import { TimelineToolbarPopover } from './TimelineToolbar';
import { workspaceDialog } from '../ui/workspaceDialog';
import { shortcutHint, type ShortcutMap } from '../models/editorShortcuts';
import type { ReferenceBundle, ReferenceTrack as Track, ShootingPlan } from '../models/shooting';
import {
  bundleMembers, bundlePortion, editReferences, moveReferences, newReferenceBundle, placeReferences, referenceBounds,
  selectedReferences, type BundleSpan, type ReferenceClip,
} from '../models/referenceBundles';

const button = 'inline-flex min-h-8 items-center gap-1 rounded-md border border-neutral-700 bg-neutral-900 px-2 text-[11px] font-medium hover:border-teal-500 disabled:cursor-default disabled:opacity-40';
type Selection = { track: string; region: string; regions: Set<string>; headers: Set<string> };
const empty = (): Selection => ({ track: '', region: '', regions: new Set(), headers: new Set() });
export type SelectionModifiers = { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean };
export function additive(e: SelectionModifiers) { return e.shiftKey || e.metaKey || e.ctrlKey; }
function toggle(ids: Set<string>, values: string[]) {
  const next = new Set(ids);
  const remove = values.every(id => next.has(id));
  for (const id of values) remove ? next.delete(id) : next.add(id);
  return next;
}

type Props = {
  plan: ShootingPlan;
  groups: BundleSpan[];
  context: string;
  enabled: boolean;
  shortcuts: ShortcutMap;
  report: (message: string) => void;
  error: string;
  update: (tracks: Track[], duration: number, extra?: undefined, discrete?: boolean) => boolean;
  useShot?: (group: BundleSpan) => void;
  focused?: BundleSpan;
  clearShot: () => void;
  frame: number;
  span: number;
  marked?: { start: number; end: number };
};
export function useReferenceSelection(props: Props) {
  const { groups, plan, context, enabled, shortcuts, report, error, useShot, focused, clearShot, frame, span } = props;
  const { tracks } = plan;
  const [selection, select] = useState(empty);
  const [folded, setFolded] = useState<Set<string>>(new Set());
  useEffect(() => { setFolded(new Set()); }, [context]);
  const latest = useRef<Props>();
  useLayoutEffect(() => {
    latest.current = props;
    return () => { latest.current = undefined; };
  });
  useEffect(() => { select(empty()); report(''); }, [enabled, context]);
  const visibleTracks: Track[] = useMemo(() => !folded.size ? tracks
    : tracks.filter(t => !t.regions.length || t.regions.some(r => !folded.has(r.refBundle?.id))), [tracks, folded]);
  const allFolded = groups.length > 0 && groups.every(g => folded.has(g.id));
  function foldGroup(group?: BundleSpan) {
    if (!group) {
      setFolded(allFolded ? new Set() : new Set(groups.map(g => g.id)));
      clear();
    } else {
      setFolded(toggle(folded, [group.id]));
      selectIds(new Set(group.members));
    }
  }
  const { headerTracks, headers, selected, ids, members, related, locked } = useMemo(() => {
    const headerTracks = selection.headers.size ? tracks.filter(t => selection.headers.has(t.id)) : [];
    const headers = new Set(headerTracks.map(t => t.id));
    const selected = selectedReferences(tracks, selection.regions);
    const ids = new Set(selected.map(c => c.region.id));
    const members = headers.size ? new Set(headerTracks.flatMap(t => t.regions.map(r => r.id))) : ids;
    const related = members.size ? groups.filter(g => g.members.some(id => members.has(id))) : [];
    const locked = headers.size ? headerTracks.some(t => t.locked) :
      ids.size > 0 && tracks.some(t => t.locked && t.regions.some(r => ids.has(r.id)));
    return { headerTracks, headers, selected, ids, members, related, locked };
  }, [tracks, selection, groups]);
  const single = related.length === 1 ? related[0] : undefined;
  const exact = single && single.members.length === members.size && single.members.every(id => members.has(id)) ? single : undefined;
  const primary = selected.find(c => c.region.id === selection.region) ?? selected[0];
  const current = tracks.find(t => t.id === (primary?.trackId || selection.track)) ?? headerTracks[0] ?? tracks[0];
  const region = primary?.region;
  function clear() { select(empty()); report(''); }
  function selectIds(next: Set<string>, id = '', list = tracks) {
    const clips = selectedReferences(list, next);
    const first = clips.find(c => c.region.id === id) ?? clips[0];
    select({ track: first?.trackId ?? '', region: first?.region.id ?? '', regions: next, headers: new Set() });
    report('');
  }
  function focusTrack(track: string) {
    select({ ...empty(), track });
    report('');
  }
  function choose(track: string, id = '') {
    const regions = id ? bundleMembers(groups, new Set([id])) : new Set<string>();
    select({ track, region: id, regions, headers: new Set(track && !id ? [track] : []) });
    report('');
  }
  function header(track: string, e: SelectionModifiers) {
    if (!additive(e)) return choose(track);
    if (ids.size) return selectIds(toggle(ids, tracks.find(t => t.id === track).regions.map(r => r.id)));
    const next = toggle(headers, [track]);
    select({ ...empty(), track: next.has(track) ? track : [...next][0] ?? '', headers: next });
    report('');
  }
  function toggleIds(values: string[]) { selectIds(toggle(members, values), values[0]); }

  function change(build: () => Track[] | { tracks: Track[]; selected: Set<string>; copies?: Map<string, ReferenceBundle> }, after = ids) {
    try {
      const result = build();
      const list = Array.isArray(result) ? result : result.tracks;
      const end = list.reduce((d, t) => t.regions.reduce((v, r) => Math.max(v, r.outFrame), d), plan.durationFrames);
      if (!latest.current.update(list, end, undefined, true)) return;
      selectIds(Array.isArray(result) ? after : result.selected, region?.id, list);
      if (!Array.isArray(result) && result.copies?.size && folded.size) {
        const next = new Set(folded);
        for (const [original, copy] of result.copies) if (folded.has(original)) next.add(copy.id);
        setFolded(next);
      }
    } catch (e) { report((e as Error).message); }
  }
  const canAdd = single && [...members].some(id => !single.members.includes(id));
  const canGroup = members.size > 1 && (!single || canAdd);
  const bundle = () => {
    if (!canGroup) return;
    if (canAdd) attachTo(single, members);
    else change(() => editReferences(tracks, members, newReferenceBundle(groups)), members);
  };
  function attachTo(group: BundleSpan, incoming: Set<string>, delta = 0) {
    const all = new Set([...group.members, ...incoming]);
    change(() => {
      const moved = delta ? moveReferences(tracks, incoming, delta).tracks : tracks;
      return editReferences(moved, all, group);
    }, all);
  }
  const ungroup = () => {
    if (related.length) change(() => editReferences(tracks, members, 'detach'), members);
  };
  const currentContext = () => latest.current?.enabled && latest.current.context === context && latest.current.plan.tracks === tracks;
  const rename = async (g: BundleSpan) => {
    const name = await workspaceDialog('Rename reference bundle', 'Choose a name for this shot on the timeline.', 'Rename',
      { value: g.name, label: 'Reference bundle name', maxLength: 100 });
    if (!name || name === g.name || !currentContext()) return;
    change(() => editReferences(tracks, new Set(g.members), { id: g.id, name }), new Set(g.members));
  };
  const deleteTracks = async (list: Track[]) => {
    if (!list.length) return;
    if (list.some(t => t.locked)) return report('Unlock the selected tracks before deleting.');
    const count = list.reduce((n, t) => n + t.regions.length, 0);
    const title = list.length === 1 ? ui('Delete “{0}”?',list[0].label) : ui('Delete {0} reference tracks?',list.length);
    if (count && !await workspaceDialog(title,
      count === 1 ? ui('This removes 1 reference from the timeline. Library files and saved takes stay intact.') : ui('This removes {0} references from the timeline. Library files and saved takes stay intact.',count),
      list.length === 1 ? 'Delete track' : 'Delete tracks')) return;
    if (!currentContext()) return;
    change(() => editReferences(tracks, new Set(list.map(t => t.id)), 'deleteTracks'), new Set());
  };
  const remove = () => {
    if (headers.size) void deleteTracks(headerTracks);
    else if (ids.size) change(() => editReferences(tracks, ids, 'delete'), new Set());
  };
  const move = (values: Set<string>, delta: number, copy = false) => {
    if (!delta && !copy) return;
    change(() => copy ? placeReferences(tracks, selectedReferences(tracks, bundleMembers(groups, values)), delta)
      : moveReferences(tracks, values, delta));
  };
  const duplicate = () => {
    const expanded = bundleMembers(groups, members);
    if (!expanded.size) return;
    const bounds = referenceBounds(selectedReferences(tracks, expanded));
    move(expanded, bounds.outFrame - bounds.inFrame, true);
  };
  const paste = (clips: ReferenceClip[]) => change(() => placeReferences(tracks, clips, frame - referenceBounds(clips).inFrame));
  const from = props.marked?.start ?? frame, to = props.marked?.end ?? frame + span;
  const rangeName = props.marked ? ui('In/Out') : ui('span');
  const hits = headers.size ? headerTracks.flatMap(t => t.regions) : selected.map(c => c.region);
  const canSlice = !related.length && hits.length > 1 &&
    hits.every(r => r.kind !== 'state' && r.inFrame < to && r.outFrame > from) &&
    hits.some(r => r.inFrame < from || r.outFrame > to);
  const selectSpan = () => selectIds(new Set(tracks.flatMap(t => t.regions
    .filter(r => r.inFrame < to && r.outFrame > from).map(r => r.id))));
  const selectionCount = headers.size ? headers.size + ' ' + (headers.size === 1 ? ui('track') : ui('tracks')) : ui('{0} selected',ids.size);
  const hasSelection = !!(headers.size || ids.size);
  const spanButton = <button type="button" className={button} disabled={!tracks.length} onClick={selectSpan}
    title={props.marked ? ui('Select all references between In and Out') : ui('Select all references in the purple Shoot range')}>
    <ScanLine size={16}/><span className={hasSelection || props.marked ? '' : 'sr-only'}>{ui('Select')} {rangeName}</span>
  </button>;
  const tools = <div role="group" aria-label={ui('Reference selection')} data-testid="reference-actions"
    className="ed-reference-actions flex h-9 items-center gap-0.5 whitespace-nowrap" data-selection={hasSelection}>
    {error && <button type="button" className="max-w-xs truncate rounded bg-amber-500/15 px-2 py-1.5 text-xs text-amber-200" title={error}
      onClick={() => report('')}><span role="alert">{ui(error)}</span> ×</button>}
    {focused && <button type="button" className={button + ' border-violet-500 text-violet-200'} onClick={clearShot}
      title={ui('Include all reference bundles in the director again')}>{ui('Shooting ·')} {focused.name} ×</button>}
    {hasSelection ? <ReferenceActions count={selectionCount}>
      {exact && <button type="button" disabled={exact.locked} onClick={() => void rename(exact)}>
        <Pencil size={15}/>{ui('Rename bundle')}</button>}
      {exact && <button type="button" onClick={() => foldGroup(exact)} aria-expanded={!folded.has(exact.id)}>
        {folded.has(exact.id) ? <ChevronsUpDown size={16}/> : <ChevronsDownUp size={16}/>}
        {folded.has(exact.id) ? ui('Expand bundle') : ui('Collapse bundle')}</button>}
      {!props.marked && spanButton}
      <button type="button" data-testid="delete-references" disabled={locked}
        {...shortcutHint(shortcuts.remove, ui('Delete selected tracks or references'))} onClick={remove}>
        <Trash2 size={16}/>{headers.size ? (headers.size > 1 ? ui('Delete tracks') : ui('Delete track')) : ui('Delete')}
      </button>
    </ReferenceActions> : null}
    {(!hasSelection || props.marked) && spanButton}
    <button type="button" data-testid="bundle-references" className={button + ' border-teal-600 bg-teal-500/15 text-teal-100'}
      {...shortcutHint(shortcuts.link, ui('Bundle selected references'))} disabled={!canGroup || locked} onClick={bundle}>
      <Layers size={16}/><span className="sr-only">{canAdd ? ui('Add to') + ' ' + single.name : related.length > 1 ? ui('Regroup') : ui('Bundle')}</span></button>
    {canSlice && <button type="button" className={button + ' text-teal-200'} data-testid="bundle-portion"
      title={ui('Split selected references at the range edges and bundle only the inside portions')} disabled={locked}
      onClick={() => change(() => bundlePortion(plan, members, from, to))}>{ui('Bundle')} {rangeName} {ui('only')}</button>}
    <button type="button" className={button} data-testid="ungroup-references" disabled={!related.length || locked}
      {...shortcutHint(shortcuts.unlink, ui('Detach selected references without deleting them'))} onClick={ungroup}>
      <Ungroup size={16}/><span className="sr-only">{single && !single.members.every(id => members.has(id)) ? ui('Detach') : ui('Ungroup')}</span></button>
    {exact && useShot && <button type="button" className={button + ' text-violet-200'} onClick={() => useShot(exact)}
      title={ui('Set the shoot range and use only this bundle with shared guides')}>{ui('Use for shot')}</button>}
    <button type="button" className={button} disabled={!members.size || locked} onClick={duplicate}
      aria-label={ui('Duplicate selected references')} {...shortcutHint(shortcuts.duplicateRegion, ui('Duplicate after this range'))}><CopyPlus size={16}/><span className="sr-only">{ui('Duplicate')}</span></button>
    <button type="button" className={button} onClick={clear} title={ui('Deselect')} disabled={!ids.size && !headers.size}>
      <X size={16}/><span className="sr-only">{ui('Deselect')}</span></button>
  </div>;
  const agentActions = {
    ...(canGroup&&!locked&&{bundle}),
    ...(related.length>0&&!locked&&{unbundle:ungroup}),
    ...(tracks.length>0&&{selectRange:selectSpan}),
    ...(groups.length>0&&(allFolded?{unfoldBundles:()=>foldGroup()}:{foldBundles:()=>foldGroup()})),
  };
  return { agentActions, groups, folded, foldGroup, allFolded, visibleTracks, ids, members, headers, current, region, selected, exact, tools, header, focusTrack, choose, selectIds, toggleIds, clear, remove,
    deleteTracks, bundle, ungroup, attachTo, move, duplicate, paste, rename };
}

function ReferenceActions({count,children}:{count:string;children:React.ReactNode}) {
  const anchor=useRef<HTMLButtonElement>(null);
  const list=useRef<HTMLDivElement>(null);
  const [expanded,setExpanded]=useState(false);
  useLayoutEffect(()=>{
    if (expanded) list.current?.querySelector<HTMLButtonElement>('button:enabled')?.focus({preventScroll:true});
  },[expanded]);
  return <>
    <button type="button" ref={anchor} className="ed-selection-menu" data-testid="reference-selection-menu"
      title={ui('Selection actions')} aria-expanded={expanded} aria-haspopup="dialog" onClick={()=>setExpanded(v=>!v)}>
      <span aria-live="polite">{count}</span><ChevronDown size={14}/>
    </button>
    {expanded && <TimelineToolbarPopover anchor={anchor} onClose={()=>setExpanded(false)}
      label={ui('Selection actions')} testId="reference-selection-popup">
      <div ref={list} className="ed-selection-list"
        onBlur={e=>{if(e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node) && e.relatedTarget!==anchor.current)setExpanded(false);}}
        onClick={e=>{
          if((e.target as HTMLElement).closest('button:enabled')){
            setExpanded(false);
            if(!document.querySelector('dialog[open]'))anchor.current?.focus({preventScroll:true});
          }
        }}>
        {children}
      </div>
    </TimelineToolbarPopover>}
  </>;
}
