import {ui} from '../i18n';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Sparkles, FastForward, Link2, CheckCircle2, Loader2, X, Wand2 } from 'lucide-react';
import type { GenerationLog } from '../types';
import type { ProductionAsset } from '../models/assets';
import {
  BRIDGE_EXTEND_MODEL_IDS,
  buildDefaultExtendPrompt,
  buildExtendGenerationPayload,
  getBridgeExtendModels,
  type ExtendContext,
  type ExtendMode,
} from '../models/clipExtend';
import { ToggleSwitch } from '../ui/ToggleSwitch';
import { createLocalId } from '../lib/localId';
import { MODEL_REGISTRY, defaultsFor } from '../models/registry';
import { captureFullResFrame } from '../models/timelineGenerate';
import { applyNoMusicNegativePrompt, applySceneRulesToPrompt } from '../models/sceneRules';

interface Props {
  ctx: ExtendContext;
  projectId: string;
  revision: number;
  ratio: string;
  logs: GenerationLog[];
  onGenerate?: (prompt: string, image?: string, mask?: string, params?: any) => Promise<void> | void;
  onAssetsChanged?: (lib: any) => void;
  onInsertExtended: (asset: ProductionAsset, durationSec: number) => void;
  onClose: () => void;
}

export function ExtendClipPanel({
  ctx,
  projectId,
  revision,
  ratio,
  logs,
  onGenerate,
  onAssetsChanged,
  onInsertExtended,
  onClose,
}: Props) {
  const bridgeModels = useMemo(() => getBridgeExtendModels(), []);
  const [mode, setMode] = useState<ExtendMode>(ctx.nativeCandidate ? 'native' : 'bridge');
  const [bridgeToNext, setBridgeToNext] = useState<boolean>(Boolean(ctx.nextAsset && !ctx.nativeCandidate));
  const [bridgeModelId, setBridgeModelId] = useState<string>(bridgeModels[0]?.id || BRIDGE_EXTEND_MODEL_IDS[0]);
  const [durationSec, setDurationSec] = useState<number>(ctx.nativeCandidate?.modelId === 'grok-imagine/video-extend' ? 6 : 5);
  const [prompt, setPrompt] = useState<string>(() => buildDefaultExtendPrompt(ctx, Boolean(ctx.nextAsset && !ctx.nativeCandidate)));
  const [noMusic, setNoMusic] = useState<boolean>(() => {
    try { return localStorage.getItem('mediakie:video-no-music') === 'true'; } catch { return false; }
  });
  const [enhancing, setEnhancing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [pendingRequestId, setPendingRequestId] = useState<string | null>(null);
  const [readyAsset, setReadyAsset] = useState<ProductionAsset | null>(null);
  const handledRef = useRef(new Set<string>());

  useEffect(() => {
    setPrompt(buildDefaultExtendPrompt(ctx, mode === 'bridge' && bridgeToNext));
  }, [ctx.clip.id, mode, bridgeToNext]);

  useEffect(() => {
    if (!pendingRequestId || !logs.length) return;
    const match = logs.find((l) => l.settingsSnapshot?.requestId === pendingRequestId || l.id === pendingRequestId);
    if (!match) return;
    if (match.status === 'failed') {
      setError(match.error || ui('Extend generation failed.'));
      setPendingRequestId(null);
      return;
    }
    const url = match.mediaUrl || match.mediaUrls?.[0];
    if (match.status === 'success' && url && !handledRef.current.has(pendingRequestId)) {
      handledRef.current.add(pendingRequestId);
      void (async () => {
        try {
          const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/assets/import-url`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              url,
              name: `${ctx.asset.name} (Extended)`,
              role: 'video',
              source: 'generated',
              revision,
            }),
          });
          if (!res.ok) throw new Error('Failed to import extended clip into Project Library');
          const body = await res.json();
          const imported: ProductionAsset | undefined = body.asset || body.assets?.at(-1);
          if (body.assets && body.revision !== undefined) onAssetsChanged?.(body);
          if (!imported) throw new Error('Missing imported extended asset');
          setReadyAsset(imported);
          setPendingRequestId(null);
        } catch (e: any) {
          setError(e?.message || ui('Failed to import extended clip'));
          setPendingRequestId(null);
        }
      })();
    }
  }, [pendingRequestId, logs, projectId, revision, ctx.asset.name]);

  const handleAiBridgePrompt = async () => {
    if (enhancing) return;
    setEnhancing(true);
    setError('');
    try {
      const instruction = bridgeToNext && ctx.nextAsset
        ? `Write a single concise, cinematic video continuation prompt that seamlessly extends the previous shot and bridges into the next shot. Previous shot prompt: "${ctx.sourcePrompt || 'not recorded'}". Next shot prompt: "${ctx.nextPrompt || 'not recorded'}". Current draft: "${prompt}". Maintain identical character identity, lighting, camera momentum, and lens continuity.`
        : `Write a single concise, cinematic video extension prompt that continues the ongoing action and camera movement naturally from the end of this shot without any cut. Previous shot prompt: "${ctx.sourcePrompt || 'not recorded'}". Current draft: "${prompt}".`;
      const res = await fetch('/api/prompt-enhancer/enhance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: instruction, style: 'cinematic' }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.blocked) {
        setError(data.reason || ui('LLM safety filter refused this prompt. Original prompt preserved.'));
      } else if (data.ok && typeof data.enhancedPrompt === 'string' && data.enhancedPrompt.trim()) {
        setPrompt(data.enhancedPrompt.trim());
      } else {
        throw new Error(data?.error || 'Prompt enhancer failed');
      }
    } catch (e: any) {
      setError(e?.message || ui('Unable to generate AI bridge prompt'));
    } finally {
      setEnhancing(false);
    }
  };

  const handleSubmit = async () => {
    if (!onGenerate || submitting || pendingRequestId) return;
    setSubmitting(true);
    setError('');
    setReadyAsset(null);
    try {
      let firstFrameUrl: string | undefined;
      let lastFrameUrl: string | undefined;
      if (mode === 'bridge') {
        const tailCap = await captureFullResFrame(projectId, ctx.asset, ctx.tailSourceTime, {
          flipX: ctx.clip.flipX,
          flipY: ctx.clip.flipY,
        });
        firstFrameUrl = tailCap.url;
        if (bridgeToNext && ctx.nextAsset) {
          const headCap = await captureFullResFrame(projectId, ctx.nextAsset, ctx.nextHeadSourceTime);
          lastFrameUrl = headCap.url;
        }
      }
      const payload = buildExtendGenerationPayload({
        mode,
        ctx,
        prompt,
        durationSec,
        ratio,
        bridgeModelId,
        firstFrameUrl,
        lastFrameUrl,
        bridgeToNext,
      });
      const regModel = MODEL_REGISTRY.find((m) => m.id === payload.modelId);
      if (!regModel) throw new Error(`Extend model "${payload.modelId}" not found in model registry.`);
      const cleanDefaults: Record<string, any> = { ...defaultsFor(regModel) };
      for (const k of ['enable_prompt_expansion', 'prompt_extend', 'prompt_optimizer']) {
        if (k in cleanDefaults) cleanDefaults[k] = false;
      }
      if (cleanDefaults.seed === 0 || cleanDefaults.seed === -1) delete cleanDefaults.seed;
      const finalPrompt = noMusic
        ? applySceneRulesToPrompt(payload.prompt, { noMusic: true }, { includePrefix: false })
        : payload.prompt;
      const finalSettings = applyNoMusicNegativePrompt(
        { ...cleanDefaults, ...payload.settings },
        regModel,
        noMusic,
      );
      const requestId = 'extend-' + createLocalId();
      setPendingRequestId(requestId);
      await onGenerate(finalPrompt, undefined, undefined, {
        ...finalSettings,
        __layerRequestId: requestId,
        __studioModel: regModel.logicalId,
        __policy: 'manual',
        __provider: 'kie',
      });
    } catch (e: any) {
      setError(e?.message || ui('Unable to start extend generation'));
      setPendingRequestId(null);
    } finally {
      setSubmitting(false);
    }
  };

  const durationChoices = mode === 'native' && ctx.nativeCandidate?.modelId === 'grok-imagine/video-extend'
    ? [6, 10]
    : [4, 5, 6, 8, 10];

  return (
    <div className="space-y-2.5 rounded-xl border border-violet-500/40 bg-neutral-950/90 p-3 text-xs shadow-lg" data-testid="extend-clip-panel">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-semibold text-violet-200">
          <FastForward size={14} className="text-violet-400" />
          <span>{ui('Extend Clip · Continuity')}</span>
        </div>
        <button type="button" onClick={onClose} aria-label={ui('Close extend panel')} className="rounded p-1 text-neutral-400 hover:bg-neutral-800 hover:text-white">
          <X size={13} />
        </button>
      </div>

      {/* Auto-extracted context summary */}
      <div className="space-y-1 rounded-lg border border-neutral-800 bg-neutral-900/70 p-2 text-[11px] text-neutral-300">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate font-medium text-neutral-200">{ui('From:')} {ctx.asset.name}</span>
          {ctx.sourceModelId && <span className="shrink-0 rounded bg-neutral-800 px-1.5 py-0.5 font-mono text-[10px] text-neutral-400">{ctx.sourceModelId}</span>}
        </div>
        {ctx.sourcePrompt ? (
          <p className="line-clamp-2 text-neutral-400">“{ctx.sourcePrompt}”</p>
        ) : (
          <p className="text-neutral-500">{ui('No source prompt recorded (imported clip — tail frame will anchor continuity).')}</p>
        )}
        {ctx.nextAsset && (
          <div className="mt-1 border-t border-neutral-800 pt-1 text-teal-300">
            <span className="inline-flex items-center gap-1 font-medium"><Link2 size={11} />{ui('Next clip:')} {ctx.nextAsset.name}</span>
            {ctx.nextPrompt && <p className="line-clamp-1 text-neutral-400">“{ctx.nextPrompt}”</p>}
          </div>
        )}
      </div>

      {/* Mode toggle */}
      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          disabled={!ctx.nativeCandidate}
          aria-pressed={mode === 'native'}
          onClick={() => setMode('native')}
          title={ctx.nativeCandidate ? ui('Uses {0} with original task ID', ctx.nativeCandidate.label) : ui('Available for clips generated by Grok, Veo 3.1, or Gemini Omni 1.2')}
          className={`rounded-lg border px-2 py-1.5 text-left text-[11px] font-medium transition-colors disabled:opacity-40 ${
            mode === 'native'
              ? 'border-violet-400 bg-violet-600/30 text-violet-100'
              : 'border-neutral-800 bg-neutral-900 text-neutral-400 hover:text-neutral-200'
          }`}
        >
          <div>{ui('Native Extend')}</div>
          <div className="truncate text-[10px] font-normal text-neutral-400">{ctx.nativeCandidate ? ctx.nativeCandidate.label.replace(' (Native)', '') : ui('Task ID required')}</div>
        </button>
        <button
          type="button"
          aria-pressed={mode === 'bridge'}
          onClick={() => setMode('bridge')}
          className={`rounded-lg border px-2 py-1.5 text-left text-[11px] font-medium transition-colors ${
            mode === 'bridge'
              ? 'border-violet-400 bg-violet-600/30 text-violet-100'
              : 'border-neutral-800 bg-neutral-900 text-neutral-400 hover:text-neutral-200'
          }`}
        >
          <div>{ui('Continue / Bridge')}</div>
          <div className="truncate text-[10px] font-normal text-neutral-400">{ui('Tail frame + optional end frame')}</div>
        </button>
      </div>

      {mode === 'bridge' && (
        <div className="space-y-2">
          <label className="block text-[11px] text-neutral-400">
            {ui('Model')}
            <select
              aria-label={ui('Extend bridge model')}
              value={bridgeModelId}
              onChange={(e) => setBridgeModelId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-neutral-700 bg-neutral-900 px-2 py-1.5 text-xs text-neutral-100"
            >
              {bridgeModels.map((m) => (
                <option key={m.id} value={m.id}>{m.name} ({m.provider})</option>
              ))}
            </select>
          </label>
          {ctx.nextAsset && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-neutral-800 bg-neutral-900/60 px-2 py-1.5">
              <span className="text-[11px] text-neutral-300">{ui('Bridge to next clip (End Frame)')}</span>
              <ToggleSwitch label={ui('Bridge to next clip')} checked={bridgeToNext} onChange={setBridgeToNext} />
            </div>
          )}
        </div>
      )}

      {/* Duration selector */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] text-neutral-400">{ui('Extend length')}</span>
        <div className="flex items-center gap-1">
          {durationChoices.map((sec) => (
            <button
              key={sec}
              type="button"
              aria-pressed={durationSec === sec}
              onClick={() => setDurationSec(sec)}
              className={`rounded border px-2 py-0.5 text-[11px] font-mono ${
                durationSec === sec
                  ? 'border-violet-400 bg-violet-600/30 text-violet-100'
                  : 'border-neutral-800 bg-neutral-900 text-neutral-400 hover:text-neutral-200'
              }`}
            >
              +{sec}{ui('s')}
            </button>
          ))}
        </div>
      </div>

      {/* Continuation Prompt */}
      <div className="space-y-1">
        <div className="flex items-center justify-between">
          <span className="text-[11px] text-neutral-400">{ui('Continuation prompt')}</span>
          <button
            type="button"
            disabled={enhancing}
            onClick={() => void handleAiBridgePrompt()}
            className="inline-flex items-center gap-1 rounded border border-violet-500/40 bg-violet-500/10 px-2 py-0.5 text-[10px] font-medium text-violet-200 hover:bg-violet-500/20 disabled:opacity-50"
          >
            {enhancing ? <Loader2 size={10} className="animate-spin" /> : <Wand2 size={10} />}
            {ui('AI Bridge Prompt')}
          </button>
        </div>
        <textarea
          aria-label={ui('Extend continuation prompt')}
          rows={3}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          className="w-full rounded-lg border border-neutral-700 bg-neutral-900 p-2 text-xs text-neutral-100 focus:border-violet-500 focus:outline-none"
        />
      </div>

      <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-950/15 px-2.5 py-1.5 text-[11px]">
        <span className="font-medium text-amber-100">{ui('No Music')} <span className="text-[10px] text-amber-300/75">{ui('(Foley & Dialogue only)')}</span></span>
        <ToggleSwitch
          label={ui('No Music (Foley and dialogue only)')}
          checked={noMusic}
          onChange={(checked) => {
            setNoMusic(checked);
            try { localStorage.setItem('mediakie:video-no-music', String(checked)); } catch {}
          }}
        />
      </div>

      {error && <p role="alert" className="rounded border border-red-500/40 bg-red-500/10 px-2 py-1 text-[11px] text-red-300">{ui(error)}</p>}

      {readyAsset ? (
        <div className="space-y-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-2">
          <p className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-200">
            <CheckCircle2 size={13} /> {ui('Extended clip ready (')}{readyAsset.metadata?.duration ? ui('{0}s', readyAsset.metadata.duration.toFixed(1)) : ui('{0}s', durationSec)})
          </p>
          <button
            type="button"
            onClick={() => {
              onInsertExtended(readyAsset, Number(readyAsset.metadata?.duration || durationSec));
              onClose();
            }}
            className="w-full rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
          >
            {ui('Insert After Clip (Auto-Ripple)')}
          </button>
        </div>
      ) : (
        <button
          type="button"
          disabled={!onGenerate || submitting || Boolean(pendingRequestId)}
          onClick={() => void handleSubmit()}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-violet-600 px-3 py-2 text-xs font-medium text-white hover:bg-violet-500 disabled:opacity-50"
        >
          {submitting || pendingRequestId ? (
            <>
              <Loader2 size={13} className="animate-spin" />
              <span>{submitting ? ui('Capturing frames & submitting…') : ui('Generating extended clip…')}</span>
            </>
          ) : (
            <>
              <Sparkles size={13} />
              <span>{ui('Generate Extend (+')}{durationSec}{ui('s)')}</span>
            </>
          )}
        </button>
      )}
    </div>
  );
}
