import {ui} from '../../i18n';
import React, { useMemo, useState } from 'react';
import type { ProductionAsset, ProductionLibrary, ProductionSequence, ProductionStudio } from '../../models/assets';
import { sequenceIdentity } from '../../models/namedSequences';
import { flattenHierarchy, storyPlayback } from '../../models/storyHierarchy';
import { planPostMix } from '../../models/postDelivery';
import { Switch, card, hint, primary } from './controls';

export interface PostDeliveryPanelProps {
  projectId: string;
  revision: number;
  sequence: ProductionSequence;
  studio?: ProductionStudio;
  assets: ProductionAsset[];
  flush?: () => Promise<ProductionLibrary>;
}

export function PostDeliveryPanel({
  projectId,
  revision,
  sequence,
  studio,
  assets,
  flush,
}: PostDeliveryPanelProps) {
  const [includeMaster, setIncludeMaster] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [status, setStatus] = useState('');

  const { effectiveSequence, isFlattenedStory, activeName } = useMemo(() => {
    if (!studio) return { effectiveSequence: sequence, isFlattenedStory: false, activeName: 'Main edit' };
    const active = sequenceIdentity(studio);
    const hasNested = Boolean(studio.story?.placements.some((p) => p.parentSequenceId === active.id));
    if (!hasNested) return { effectiveSequence: sequence, isFlattenedStory: false, activeName: active.name };
    try {
      const flat = flattenHierarchy(studio, active.id);
      return { effectiveSequence: flat.sequence, isFlattenedStory: true, activeName: active.name };
    } catch {
      return { effectiveSequence: sequence, isFlattenedStory: false, activeName: active.name };
    }
  }, [studio, sequence]);

  const plan = useMemo(() => planPostMix(effectiveSequence, assets, {resolved:studio?storyPlayback(studio):undefined}), [studio,effectiveSequence, assets]);

  const exportArchive = async () => {
    setExporting(true);
    setStatus('');
    try {
      const saved = flush ? await flush() : undefined;
      const rev = saved?.revision ?? revision;
      const res = await fetch(
        '/api/projects/' + encodeURIComponent(projectId) + '/sequence/post-delivery',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ revision: rev, includeMaster }),
        },
      );
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Post delivery export failed.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `post-delivery-${projectId}.zip`;
      a.click();
      URL.revokeObjectURL(url);
      setStatus(
        isFlattenedStory
          ? `Flattened Story "${activeName}" archive downloaded (DX, FX, MX, M&E, Full Mix + Manifest).`
          : 'Post delivery archive downloaded (DX, FX, MX, M&E, Full Mix + Manifest).',
      );
    } catch (e: any) {
      setStatus(e?.message || 'Unable to export post delivery archive.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <section aria-label={ui('Post Delivery & Stems')} data-testid="post-delivery-panel" className="space-y-3 text-xs text-neutral-200">
      <div className={card}>
        <div className="flex items-center justify-between gap-2">
          <span className="font-medium text-teal-100">{ui('Stem Routing (48 kHz Stereo)')}</span>
          {isFlattenedStory && (
            <span className="rounded bg-teal-900/70 px-1.5 py-0.5 text-[10px] font-medium text-teal-100">
              {ui('Story Flattened ·')} {activeName}
            </span>
          )}
        </div>
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded bg-neutral-950 p-2">
            <div className="text-[10px] text-neutral-400">{ui('DX (Dialogue)')}</div>
            <div className="text-sm font-semibold text-teal-200">{plan.dx.length}</div>
          </div>
          <div className="rounded bg-neutral-950 p-2">
            <div className="text-[10px] text-neutral-400">{ui('FX (Foley/SFX)')}</div>
            <div className="text-sm font-semibold text-teal-200">{plan.fx.length}</div>
          </div>
          <div className="rounded bg-neutral-950 p-2">
            <div className="text-[10px] text-neutral-400">{ui('MX (Music)')}</div>
            <div className="text-sm font-semibold text-teal-200">{plan.mx.length}</div>
          </div>
        </div>
        <div className={hint}>
          TC {plan.timecodeStart} · {plan.totalSamples.toLocaleString()} {ui('samples (')}{plan.durationSeconds.toFixed(2)}{ui('s) ·')}{' '}
          {plan.fps} fps · {plan.excludedGuides.length} {ui('guide track(s) excluded')}
        </div>
      </div>

      {plan.warnings.length > 0 && (
        <div role="status" className="space-y-1 rounded-lg border border-amber-700/60 bg-amber-950/40 p-2.5 text-amber-100">
          <div className="font-medium">{ui('Routing warnings')}</div>
          {plan.warnings.map((w, i) => (
            <p key={i} className="text-[11px] leading-relaxed">
              {w}
            </p>
          ))}
        </div>
      )}

      <div className={card}>
        <Switch
          label={ui('Include post-master mix (limiter / loudness)')}
          value={includeMaster}
          change={setIncludeMaster}
        />
        <button
          type="button"
          disabled={exporting}
          onClick={exportArchive}
          className={primary + ' w-full'}
        >
          {exporting ? ui('Rendering stems & archive…') : ui('Export DX / FX / MX / M&E + Archive')}
        </button>
        {status && (
          <div role="status" className="text-[11px] text-teal-200">
            {ui(status)}
          </div>
        )}
      </div>
    </section>
  );
}
