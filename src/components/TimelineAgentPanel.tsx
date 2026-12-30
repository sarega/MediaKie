import {ui} from '../i18n';
import React, { useState } from 'react';
import { Bot, Check, Play, Sparkles, X } from 'lucide-react';
import type { ProductionAsset, ProductionSequence } from '../models/assets';
import { sequenceDuration, sequenceGaps, sequenceLayout } from '../models/sequence';
import {
  applyAgentPlan,
  describeAgentAction,
  planDeterministicAgentActions,
  type TimelineAgentApplyResult,
  type TimelineAgentPlan,
} from '../models/timelineAgent';

const QUICK_PROMPTS = [
  { label: 'Zoom Blur · 0.4s at every cut', text: 'ใส่ zoom blur 0.4s ทุกรอยต่อ' },
  { label: 'Kodak 2383 LUT for the full sequence', text: 'ใส่ Kodak 2383 ทั้งเรื่อง' },
  { label: 'Open a 5s gap at the playhead', text: 'เปิดช่องว่าง 5 วิ' },
  { label: 'Find clips below 4K', text: 'เช็คคลิปที่ยังไม่ถึง 4K' },
  { label: 'Close all gaps (Ripple)', text: 'ปิดช่องว่างทั้งหมด' },
];

type Props = {
  sequence: ProductionSequence;
  assets: ProductionAsset[];
  playhead: number;
  onClose: () => void;
  onApplySequence: (result: TimelineAgentApplyResult) => void;
};

export function TimelineAgentPanel({ sequence, assets, playhead, onClose, onApplySequence }: Props) {
  const [instruction, setInstruction] = useState('');
  const [engine, setEngine] = useState<'auto' | 'kie-deepseek' | 'kie-gemini' | 'local'>('auto');
  const [planning, setPlanning] = useState(false);
  const [error, setError] = useState('');
  const [plan, setPlan] = useState<TimelineAgentPlan | null>(null);
  const [auditReport, setAuditReport] = useState<string[]>([]);

  const buildPlan = async (textOverride?: string) => {
    const query = (textOverride ?? instruction).trim();
    if (!query) return;
    if (textOverride) setInstruction(textOverride);
    setError('');
    setAuditReport([]);
    setPlan(null);

    // 1. Try instant 0-credit deterministic parser first when engine === 'auto'
    if (engine === 'auto') {
      const instant = planDeterministicAgentActions(query, sequence, playhead);
      if (instant) {
        setPlan(instant);
        return;
      }
    }

    // 2. Call configured LLM planner (/api/timeline-agent/plan)
    setPlanning(true);
    try {
      const layout = sequenceLayout(sequence.clips, sequence.fps);
      const gaps = sequenceGaps(sequence.clips, sequence.fps);
      const timelineSummary = {
        fps: sequence.fps,
        resolution: sequence.resolution,
        durationSec: +sequenceDuration(sequence.clips, sequence.fps).toFixed(2),
        playheadSec: +playhead.toFixed(2),
        clipCount: layout.length,
        clips: layout.slice(0, 40).map((it, idx) => ({
          index: idx,
          offset: +it.offset.toFixed(2),
          duration: +it.duration.toFixed(2),
          locked: Boolean(it.clip.locked),
        })),
        gaps: gaps.map((g) => ({ start: +g.start.toFixed(2), end: +g.end.toFixed(2), duration: +g.duration.toFixed(2) })),
      };
      const res = await fetch('/api/timeline-agent/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          instruction: query,
          timelineSummary,
          ...(engine !== 'auto' ? { engine } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || ui('Could not plan actions.'));
        return;
      }
      setPlan(data as TimelineAgentPlan);
    } catch (e: any) {
      setError(e?.message || ui('Timeline Co-Pilot unavailable.'));
    } finally {
      setPlanning(false);
    }
  };

  const confirmApply = () => {
    if (!plan) return;
    const result = applyAgentPlan(sequence, assets, plan.actions, playhead);
    if (result.auditNotes.length && result.appliedCount === 0) {
      setAuditReport(result.auditNotes);
      onApplySequence(result);
      return;
    }
    onApplySequence(result);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={ui('AI Timeline Co-Pilot')}
      data-testid="timeline-agent-modal"
      className="fixed inset-0 z-[130] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-xl space-y-3 rounded-2xl border border-violet-500/40 bg-neutral-950 p-4 text-xs shadow-2xl">
        <div className="flex items-center justify-between gap-2 border-b border-neutral-800 pb-2.5">
          <div className="flex items-center gap-2">
            <div className="grid h-7 w-7 place-items-center rounded-lg bg-violet-500/20 text-violet-300">
              <Bot className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-white">{ui('AI Timeline Co-Pilot')}</h3>
              <p className="text-[11px] text-neutral-400">
                {ui('Request transitions, LUTs, titles or a 4K check. Review the plan before applying and undo in one step (⌘Z).')}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label={ui('Close AI Co-Pilot')} className="grid h-7 w-7 place-items-center rounded-lg text-neutral-400 hover:bg-neutral-800 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Quick 1-click commands */}
        <div className="flex flex-wrap gap-1.5">
          {QUICK_PROMPTS.map((q) => (
            <button
              key={q.label}
              type="button"
              onClick={() => void buildPlan(q.text)}
              className="rounded-md border border-neutral-800 bg-neutral-900 px-2 py-1 text-[11px] text-neutral-300 hover:border-violet-400/60 hover:bg-violet-500/15 hover:text-violet-100"
            >
              {ui(q.label)}
            </button>
          ))}
        </div>

        {/* Instruction input + engine picker */}
        <div className="space-y-2">
          <textarea
            rows={2}
            data-testid="agent-instruction-input"
            aria-label={ui('Timeline Co-Pilot instruction')}
            className="w-full rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2 text-xs text-neutral-100 placeholder:text-neutral-500 focus:border-violet-400 focus:outline-none"
            placeholder={ui('Try “Zoom Blur 0.4s at every cut”, “Apply Kodak 2383 to all clips” or “Add title ‘Act 1’ at the playhead”…')}
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                void buildPlan();
              }
            }}
          />
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label={ui('Co-Pilot engine')}
              value={engine}
              onChange={(e) => setEngine(e.target.value as typeof engine)}
              className="min-h-8 rounded-lg border border-neutral-700 bg-neutral-900 px-2.5 text-xs text-neutral-200"
            >
              <option value="auto">{ui('Auto (Instant + Configured LLM)')}</option>
              <option value="kie-deepseek">Kie · DeepSeek</option>
              <option value="kie-gemini">Kie · Gemini Flash</option>
              <option value="local">{ui('Local (Ollama / Gemma)')}</option>
            </select>
            <button
              type="button"
              data-testid="agent-plan-btn"
              disabled={planning || !instruction.trim()}
              onClick={() => void buildPlan()}
              className="ml-auto inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-violet-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-40"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {planning ? ui('Planning…') : ui('Preview Plan')}
            </button>
          </div>
        </div>

        {error && (
          <p role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200">
            {ui(error)}
          </p>
        )}

        {/* Mandatory Preview Plan / Diff before Apply */}
        {plan && (
          <div data-testid="agent-plan-preview" className="space-y-2 rounded-xl border border-teal-500/40 bg-teal-950/20 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-teal-200">
                {ui('Preview Plan (')}{plan.actions.length} {plan.actions.length===1?ui('step'):ui('steps')})
              </span>
              <span className="rounded bg-neutral-900 px-1.5 py-0.5 font-mono text-[10px] text-neutral-300">
                {plan.source === 'local-instant' ? ui('Instant · 0 cr') : plan.model || 'LLM'}
              </span>
            </div>
            <p className="text-[11px] text-neutral-300">{plan.summary}</p>
            <ul className="space-y-1 text-[11px] text-teal-100">
              {plan.actions.map((a, i) => (
                <li key={i} className="flex items-center gap-1.5 rounded bg-neutral-950/70 px-2 py-1">
                  <Play className="h-2.5 w-2.5 shrink-0 text-teal-400" />
                  <span>{describeAgentAction(a)}</span>
                </li>
              ))}
            </ul>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPlan(null)}
                className="min-h-8 rounded-lg border border-neutral-700 bg-neutral-900 px-3 text-xs text-neutral-300 hover:text-white"
              >
                {ui('Discard')}
              </button>
              <button
                type="button"
                data-testid="agent-apply-btn"
                onClick={confirmApply}
                className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-teal-600 px-3.5 text-xs font-semibold text-white hover:bg-teal-500"
              >
                <Check className="h-3.5 w-3.5" />
                {ui('Apply (1 Undo)')}
              </button>
            </div>
          </div>
        )}

        {auditReport.length > 0 && (
          <div data-testid="agent-audit-report" className="space-y-1 rounded-xl border border-amber-500/40 bg-amber-950/20 p-3">
            <div className="font-semibold text-amber-200">{ui('Audit Result (Read-Only · 0 credits)')}</div>
            <ul className="max-h-36 space-y-1 overflow-y-auto text-[11px] text-neutral-200">
              {auditReport.map((line, i) => (
                <li key={i}>• {line}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
