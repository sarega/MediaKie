import {ui} from '../i18n';
import {generationRatioChoice} from '../models/generationRatio';
import { referenceFrameKey } from '../models/gapFrameBinding';
import React, { useMemo, useState } from 'react';
import { ImagePlus } from 'lucide-react';
import { boardCapability, boardGroup, boardInputs, boardModels } from '../models/shootingImages';
import { modelIsEnabled, useModelManager } from '../models/modelManager';
import { estimateCost, type RegistryModel } from '../models/registry';
import { createTimelineGenJob, type TimelineGenJob } from '../models/timelineGenerate';
import type { AdjacentTarget } from '../models/adjacentShot';
import type { ProductionSequence } from '../models/assets';
import { FramePromptButton } from './FramePromptDialog';
import type { FrameEngine } from '../models/framePromptTypes';
import type { useGapFrame } from './useGapFrame';

const supported = [
  'nano-banana-2-1',
  'nano-banana-pro',
  'seedream/5-5-image-to-image',
  'seedream/5-lite-image-to-image',
  'flux-2/pro-image-to-image',
];
const field = 'w-full rounded-md border border-neutral-700 bg-neutral-900 p-2 text-xs text-neutral-100';
function settings(model: RegistryModel, ratio: ProductionSequence['ratio'], url: string) {
  const fields = Object.fromEntries(
    model.params
      .filter((p) => p.type !== 'file' && p.defaultValue !== undefined)
      .map((p) => [p.key, p.defaultValue]),
  );
  const choice=generationRatioChoice(model.params,ratio,true);
  return { ...fields, ...(choice?{[choice.key]:choice.value}:{}), ...boardInputs(model, [url]) };
}

export function EarlierImage({
  projectId,
  engine,
  anchorTime,
  target,
  frame,
  ratio,
  context,
  prompt,
  change,
  canGenerate,
  onSubmit,
  onSave,
  setError,
}: {
  projectId: string;
  engine: FrameEngine;
  anchorTime: number;
  target: AdjacentTarget;
  frame: ReturnType<typeof useGapFrame>;
  ratio: ProductionSequence['ratio'];
  context: () => string;
  prompt: string;
  change: (text: string) => void;
  canGenerate: boolean;
  onSubmit: (job: TimelineGenJob, text: string, params: Record<string, unknown>) => Promise<void>;
  onSave?: (text: string) => void;
  setError: (text: string) => void;
}) {
  const { disabledIds } = useModelManager();
  const models = useMemo(
    () =>
      boardModels()
        .filter(
          (m) =>
            supported.includes(m.id) &&
            boardGroup(m) === 'Image → Image' &&
            m.imageInputKey &&
            m.mappings.some((p) => p.provider === 'kie') &&
            modelIsEnabled(m, disabledIds),
        )
        .sort((a, b) => supported.indexOf(a.id) - supported.indexOf(b.id)),
    [disabledIds],
  );
  const [id, setId] = useState('');
  const [busy, setBusy] = useState(false);
  const model = models.find((m) => m.logicalId === id) ?? models[0];
  const cost = model && estimateCost(model, 'kie', settings(model, ratio, '$reference'));
  const generate = async () => {
    if (!model || !canGenerate || !prompt.trim() || !frame.url || !target || busy) return;
    setError('');
    setBusy(true);
    try {
      const text = prompt.trim();
      const max = boardCapability(model).maxPromptChars;
      if (text.length > max) throw Error('Shorten the earlier image prompt to ' + max + ' characters.');
      const saved = await frame.save();
      const job = createTimelineGenJob({
        adjacent: target,
        anchorTime,
        targetTrack: 'V1',
        mode: 'ref-images',
        modelId: model.logicalId,
        modelName: model.name,
        prompt: text,
        durationHint: 4,
        autoInsert: false,
      });
      const params = settings(model, ratio, saved.url);
      await onSubmit(job, text, {
        ...params,
        __studioModel: model.logicalId,
        __referenceFrameKey: referenceFrameKey(params, saved.url),
        __gapDigests: [saved.digest],
        __layerRequestId: job.requestId,
        __policy: 'manual',
        __provider: 'kie',
      });
    } catch (e) {
      setError(e.message || ui('Cannot create the opening still.'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-2 border-t border-neutral-800 pt-2">
      <p className="font-medium text-violet-200">{ui('Create an earlier still')}</p>
      <FramePromptButton
        projectId={projectId}
        intent="before"
        engine={engine}
        direction={prompt}
        disabled={!frame.url || busy}
        getSource={() => ({ image: frame.url, context: context() })}
        onApply={change}
        applyLabel="Use for earlier image"
        onSave={onSave}
      />
      <textarea
        className={field}
        aria-label={ui('Earlier image prompt')}
        rows={3}
        value={prompt}
        placeholder={ui('Earlier moment, e.g. the same man opening the door before entering this room.')}
        onChange={(e) => change(e.target.value)}
      />
      {model ? (
        <>
          <select
            aria-label={ui('Earlier image model')}
            className={field}
            value={model.logicalId}
            onChange={(e) => setId(e.target.value)}
          >
            {models.map((m) => (
              <option key={m.logicalId} value={m.logicalId}>
                {m.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="flex min-h-9 w-full items-center justify-center gap-1 rounded-lg border border-violet-400/50 bg-violet-500/15 px-2 text-xs font-medium text-violet-200 hover:bg-violet-500/25 disabled:opacity-40"
            data-testid="generate-earlier-image"
            onClick={generate}
            disabled={busy || !target || !frame.url || !prompt.trim() || !canGenerate}
          >
            <ImagePlus size={14} />
            {busy ? ui('Submitting…') : ui('Generate earlier image')} · {cost?.credits ?? '—'} {ui('cr')}
          </button>
          <p className="text-[11px] text-neutral-400">
            {ui('Uses the locked end frame as a reference. Review the still in Library, then choose it as the video start.')}
          </p>
        </>
      ) : (
        <p>{ui('Enable Nano Banana or Seedream image editing in Model Manager, or choose a Library image.')}</p>
      )}
    </div>
  );
}
