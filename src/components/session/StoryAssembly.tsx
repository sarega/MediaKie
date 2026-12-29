import {ui} from '../../i18n';
import React, { useMemo, useState } from 'react';
import type { ProductionAsset, ProductionLibrary, ProductionStudio } from '../../models/assets';
import { listStudioSequences, sequenceIdentity } from '../../models/namedSequences';
import {
  drillDownToShot,
  ensureStoryGraph,
  flattenHierarchy,
  forkCompoundCopy,
  isCacheStale,
  navigateUp,
  placeCompound,
  registerHierarchyNode,
  unpackCompound,
  type HierarchyLevel,
} from '../../models/storyHierarchy';
import { createLocalId } from '../../lib/localId';
import { btn } from './controls';

const LEVELS: HierarchyLevel[] = ['scene', 'compound', 'act', 'story'];

export interface StoryAssemblyProps {
  projectId?: string;
  revision?: number;
  studio: ProductionStudio;
  assets: ProductionAsset[];
  onChangeStudio: (next: ProductionStudio, clipId?:string) => void;
  onImportLibrary?: (lib: ProductionLibrary) => void;
  flush?: () => Promise<ProductionLibrary>;
  onOpenClip?: (clipId: string) => void;
}

export function StoryAssembly({
  projectId,
  revision,
  studio,
  onChangeStudio,
  onImportLibrary,
  flush,
  onOpenClip,
}: StoryAssemblyProps) {
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [renderingId, setRenderingId] = useState<string | null>(null);
  const [childId, setChildId] = useState('');
  const active = sequenceIdentity(studio);
  const allSequences = useMemo(() => listStudioSequences(studio), [studio]);
  const graph = useMemo(() => ensureStoryGraph(studio), [studio]);
  const currentLevel: HierarchyLevel = graph.nodes[active.id]?.level ?? 'scene';

  const placements = useMemo(
    () =>
      graph.placements
        .filter((p) => p.parentSequenceId === active.id)
        .sort((a, b) => a.offsetFrames - b.offsetFrames),
    [graph.placements, active.id],
  );

  const flat = useMemo(() => {
    try {
      return flattenHierarchy(studio, active.id);
    } catch {
      return null;
    }
  }, [studio, active.id]);

  const candidates = allSequences.filter((s) => s.id !== active.id);
  const selectedChild = childId && candidates.some((c) => c.id === childId) ? childId : candidates[0]?.id ?? '';

  const runSafe = (fn: () => void) => {
    try {
      setError('');
      setStatus('');
      fn();
    } catch (e: any) {
      setError(e?.message || ui('Unable to update Story hierarchy.'));
    }
  };

  const renderInPlace = async (placementId: string) => {
    if (!projectId) {
      setError(ui('Project ID unavailable for render in place.'));
      return;
    }
    setError('');
    setStatus('');
    setRenderingId(placementId);
    try {
      const saved = flush ? await flush() : undefined;
      const rev = saved?.revision ?? revision ?? 0;
      const res = await fetch(
        '/api/projects/' + encodeURIComponent(projectId) + '/sequence/compound-render',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ revision: rev, placementId }),
        },
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Render in place failed.');
      onImportLibrary?.(data);
      if (data.studio) onChangeStudio(data.studio);
      setStatus('Rendered compound in place and linked cache to source revision.');
    } catch (e: any) {
      setError(e?.message || ui('Render in place failed.'));
    } finally {
      setRenderingId(null);
    }
  };

  return (
    <section aria-label={ui('Story Assembly')} data-testid="story-assembly" className="space-y-3 text-xs text-neutral-200">
      {error && (
        <div role="alert" className="rounded-md bg-amber-900/40 p-2 text-amber-100">
          {ui(error)}
        </div>
      )}
      {status && (
        <div role="status" className="rounded-md bg-teal-950/60 p-2 text-teal-100">
          {ui(status)}
        </div>
      )}

      {(graph.breadcrumb?.length ?? 0) > 1 && (
        <div className="flex items-center justify-between rounded-md border border-teal-800/60 bg-teal-950/40 px-2 py-1.5">
          <span className="truncate text-teal-200">
            {ui('Path:')} {graph.breadcrumb!.map((b) => b.sequenceId).join(' → ')}
          </span>
          <button
            type="button"
            className={btn}
            onClick={() => runSafe(() => onChangeStudio(navigateUp(studio).studio))}
          >
            {ui('Back up')}
          </button>
        </div>
      )}

      <div className="space-y-1.5 rounded-lg border border-neutral-800 bg-neutral-900/60 p-2.5">
        <div className="text-[11px] font-medium text-neutral-400">
          {ui('Active sequence level ·')} {active.name}
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={ui('Sequence hierarchy level')}>
          {LEVELS.map((lvl) => {
            const selected = currentLevel === lvl;
            return (
              <button
                key={lvl}
                type="button"
                aria-pressed={selected}
                onClick={() => runSafe(() => onChangeStudio(registerHierarchyNode(studio, active.id, lvl)))}
                className={
                  selected
                    ? 'rounded-md border border-teal-400 bg-teal-600/30 px-2.5 py-1 text-xs font-medium text-teal-100'
                    : 'rounded-md border border-neutral-700 bg-neutral-900 px-2.5 py-1 text-xs text-neutral-300 hover:bg-neutral-800'
                }
              >
                {ui(lvl).toUpperCase()}
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-2 rounded-lg border border-neutral-800 bg-neutral-900/60 p-2.5">
        <div className="text-[11px] font-medium text-neutral-400">{ui('Place Scene / Compound / Act')}</div>
        {candidates.length === 0 ? (
          <p className="text-neutral-400">{ui('Create another sequence first to nest into')} {active.name}.</p>
        ) : (
          <div className="flex items-center gap-2">
            <select
              aria-label={ui('Child sequence to place')}
              className="min-w-0 flex-1 rounded-md border border-neutral-700 bg-neutral-950 px-2 py-1 text-xs text-neutral-100"
              value={selectedChild}
              onChange={(e) => setChildId(e.target.value)}
            >
              {candidates.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({ui(graph.nodes[c.id]?.level ?? 'scene')})
                </option>
              ))}
            </select>
            <button
              type="button"
              className={btn}
              onClick={() =>
                runSafe(() => {
                  const res = placeCompound(studio, {
                    parentSequenceId: active.id,
                    childSequenceId: selectedChild,
                  });
                  onChangeStudio(res.studio);
                })
              }
            >
              {ui('Add compound')}
            </button>
          </div>
        )}
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between text-[11px] font-medium text-neutral-400">
          <span>{ui('Nested placements (')}{placements.length})</span>
          {flat && (
            <span>
              {flat.totalFrames} {ui('frames ·')} {flat.totalSeconds.toFixed(2)}{ui('s @')} {flat.fps} fps
            </span>
          )}
        </div>
        {placements.map((p) => {
          const stale = p.renderInPlace?.playbackFps===undefined || isCacheStale(studio, p);
          const busy = renderingId === p.id;
          return (
            <div
              key={p.id}
              className="space-y-1.5 rounded-lg border border-neutral-800 bg-neutral-900/70 p-2"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate font-medium text-neutral-100">{p.label}</div>
                  <div className="text-[11px] text-neutral-400">
                    @{p.offsetFrames}{ui('f · trim [')}{p.trimInFrame}, {p.trimOutFrame}) ·{' '}
                    {p.mode === 'shared' ? ui('Shared source') : ui('Independent copy')}
                    {p.renderInPlace ? (stale ? ' ' + ui('· Cache Outdated') : ' ' + ui('· Cached')) : ''}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {projectId && (
                  <button
                    type="button"
                    disabled={busy}
                    className={btn}
                    onClick={() => void renderInPlace(p.id)}
                  >
                    {busy ? ui('Rendering…') : p.renderInPlace ? (stale ? ui('Re-render cache') : ui('Refresh cache')) : ui('Render in place')}
                  </button>
                )}
                {p.mode === 'shared' && (
                  <button
                    type="button"
                    className={btn}
                    onClick={() =>
                      runSafe(() => {
                        const res = forkCompoundCopy(
                          studio,
                          p.id,
                          `copy_${createLocalId().slice(0, 8)}`,
                          `${p.label} (Copy)`,
                        );
                        onChangeStudio(res.studio);
                      })
                    }
                  >
                    {ui('Fork independent copy')}
                  </button>
                )}
                <button
                  type="button"
                  className={btn}
                  onClick={() => runSafe(() => onChangeStudio(unpackCompound(studio, p.id)))}
                >
                  {ui('Unpack to timeline')}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {flat && flat.lineage.length > 0 && (
        <div className="space-y-1.5 rounded-lg border border-neutral-800 bg-neutral-900/60 p-2.5">
          <div className="text-[11px] font-medium text-neutral-400">
            {ui('Shots in flattened cut (')}{flat.lineage.length})
          </div>
          {flat.lineage.map((item) => (
            <div
              key={item.flattenedClipId}
              className="flex items-center justify-between gap-2 rounded border border-neutral-800/80 px-2 py-1"
            >
              <span className="truncate text-neutral-200">
                {item.sourceSequenceId} {ui('· f')}{item.startFrame}–{item.endFrame}
              </span>
              <button
                type="button"
                className={btn}
                onClick={() =>
                  runSafe(() => {
                    const res = drillDownToShot(studio, active.id, item.flattenedClipId);
                    onChangeStudio(res.studio,res.clipId);
                    if(res.sceneSequenceId===active.id) onOpenClip?.(res.clipId);
                  })
                }
              >
                {ui('Open Shot Bundle')}
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
