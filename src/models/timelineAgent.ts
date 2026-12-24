// Group 3: Agentic Timeline Co-Pilot — Safe, deterministic action schema & 1-Undo executor.
// Never mutates timeline directly, never triggers paid AI generations without explicit user approval.

import { createLocalId } from '../lib/localId';
import type {
  ClipTransitionType,
  ProductionAsset,
  ProductionSequence,
  SequenceAdjustmentLayer,
  SequenceTitle,
  TitleStyle,
} from './assets';
import { COLOR_PRESETS } from './colorPresets';
import { BUILTIN_FILM_LUTS } from './cubeLut';
import { findLowResolutionClips } from './clipUpscale';
import {
  insertGapAtPlayhead,
  rippleCloseGap,
  rippleTrimClipAtPlayhead,
  sequenceDuration,
  sequenceGaps,
  sequenceLayout,
} from './sequence';

export type TimelineAgentAction =
  | { type: 'insert_gap'; atSec: number; durationSec: number; splitCrossing?: boolean; label?: string }
  | { type: 'close_all_gaps'; label?: string }
  | { type: 'add_transition'; target: 'all' | 'at_playhead' | number; transition: Exclude<ClipTransitionType, 'none'>; duration: number; label?: string }
  | { type: 'add_adjustment'; name: string; offset: number; duration: number; lookId: string; opacity?: number; label?: string }
  | { type: 'add_title'; text: string; offset: number; duration: number; style?: TitleStyle; label?: string }
  | { type: 'add_marker'; time: number; label: string; color?: 'violet' | 'amber' | 'emerald' | 'rose' | 'sky' }
  | { type: 'ripple_trim'; atSec: number; edge: 'head' | 'tail'; label?: string }
  | { type: 'audit_low_res'; targetResolution: '1440p' | '2160p'; label?: string };

export interface TimelineAgentPlan {
  source: 'local-instant' | 'llm';
  model?: string;
  summary: string;
  actions: TimelineAgentAction[];
  auditNotes?: string[];
  warning?: string;
}

export interface TimelineAgentApplyResult {
  sequence: ProductionSequence;
  appliedCount: number;
  summaries: string[];
  auditNotes: string[];
  skippedLocked: number;
  lowResClipIds: string[];
}

export function describeAgentAction(action: TimelineAgentAction): string {
  if (action.label) return action.label;
  switch (action.type) {
    case 'insert_gap':
      return `Insert +${action.durationSec}s ripple gap at ${action.atSec.toFixed(1)}s${action.splitCrossing === false ? ' (no split)' : ''}`;
    case 'close_all_gaps':
      return 'Ripple close all V1 gaps (respects locked tracks)';
    case 'add_transition':
      return `Add ${action.transition} (${action.duration}s) on ${action.target === 'all' ? 'all cuts' : action.target === 'at_playhead' ? 'cut near playhead' : `clip #${action.target + 1}`}`;
    case 'add_adjustment':
      return `Add Adjustment Layer "${action.name}" (${action.offset.toFixed(1)}s → ${(action.offset + action.duration).toFixed(1)}s)`;
    case 'add_title':
      return `Add ${action.style || 'lower-third'} title "${action.text}" at ${action.offset.toFixed(1)}s (${action.duration}s)`;
    case 'add_marker':
      return `Add marker "${action.label}" at ${action.time.toFixed(1)}s`;
    case 'ripple_trim':
      return `Ripple trim ${action.edge} at ${action.atSec.toFixed(1)}s`;
    case 'audit_low_res':
      return `Audit clips below ${action.targetResolution} (read-only, 0 credits)`;
  }
}

export function resolveLookColor(lookId: string) {
  const lut = BUILTIN_FILM_LUTS.find(
    (l) => l.id === lookId || l.name.toLowerCase() === lookId.toLowerCase(),
  );
  if (lut) return { name: lut.name, color: { ...lut.color } };
  const preset = COLOR_PRESETS.find(
    (p) => p.id === lookId || p.name.toLowerCase() === lookId.toLowerCase(),
  );
  if (preset) return { name: preset.name, color: { ...preset.values } };
  return { name: BUILTIN_FILM_LUTS[0].name, color: { ...BUILTIN_FILM_LUTS[0].color } };
}

/**
 * Pure, atomic executor: applies an approved TimelineAgentPlan to a ProductionSequence
 * so the caller commits ONE single Undo step (`commit(result.sequence)`).
 */
export function applyAgentPlan(
  sequence: ProductionSequence,
  assets: ProductionAsset[],
  actions: TimelineAgentAction[],
  playheadSec: number,
): TimelineAgentApplyResult {
  let working = sequence;
  let appliedCount = 0;
  let skippedLocked = 0;
  const summaries: string[] = [];
  const auditNotes: string[] = [];
  const lowResClipIds: string[] = [];

  for (const action of actions) {
    if (action.type === 'insert_gap') {
      const res = insertGapAtPlayhead(working, action.atSec, action.durationSec, action.splitCrossing !== false);
      working = res.sequence;
      appliedCount++;
      skippedLocked += res.skippedLockedCount;
      summaries.push(`Inserted +${res.gapSeconds}s gap at ${res.gapStart.toFixed(1)}s`);
    } else if (action.type === 'close_all_gaps') {
      const gaps = sequenceGaps(working.clips, working.fps).reverse();
      let closed = 0;
      for (const g of gaps) {
        const res = rippleCloseGap(working, g.start, g.end);
        working = res.sequence;
        skippedLocked += res.skippedLockedCount;
        closed++;
      }
      if (closed > 0) {
        appliedCount++;
        summaries.push(`Closed ${closed} gap${closed === 1 ? '' : 's'} (ripple)`);
      }
    } else if (action.type === 'add_transition') {
      const dur = Math.max(0.1, Math.min(3, Number(action.duration) || 0.4));
      const layout = sequenceLayout(working.clips, working.fps);
      let count = 0;
      const nextClips = working.clips.map((c, idx) => {
        if (idx === 0 || c.locked) return c;
        const item = layout[idx];
        const prev = layout[idx - 1];
        const hasGap = item && prev && item.offset > prev.offset + prev.duration + 0.5 / working.fps;
        if (hasGap) return c;
        const match =
          action.target === 'all' ||
          action.target === idx ||
          (action.target === 'at_playhead' && item && Math.abs(item.offset - playheadSec) <= 1.5);
        if (!match) return c;
        count++;
        return { ...c, transitionIn: { type: action.transition, duration: dur } };
      });
      if (count > 0) {
        working = { ...working, clips: nextClips };
        appliedCount++;
        summaries.push(`Applied ${action.transition} (${dur}s) to ${count} cut${count === 1 ? '' : 's'}`);
      }
    } else if (action.type === 'add_adjustment') {
      const resolved = resolveLookColor(action.lookId);
      const adj: SequenceAdjustmentLayer = {
        id: createLocalId(),
        name: action.name || resolved.name,
        offset: Math.max(0, action.offset),
        duration: Math.max(0.5, action.duration),
        color: resolved.color,
        opacity: Math.max(0.05, Math.min(1, action.opacity ?? 1)),
      };
      working = { ...working, adjustments: [...(working.adjustments || []), adj] };
      appliedCount++;
      summaries.push(`Added Adjustment Layer "${adj.name}" (${adj.duration.toFixed(1)}s)`);
    } else if (action.type === 'add_title') {
      const title: SequenceTitle = {
        id: createLocalId(),
        text: action.text.trim().slice(0, 200) || 'Title',
        offset: Math.max(0, action.offset),
        duration: Math.max(0.5, action.duration),
        style: action.style || 'lower-third',
      };
      working = { ...working, titles: [...(working.titles || []), title] };
      appliedCount++;
      summaries.push(`Added title "${title.text}" at ${title.offset.toFixed(1)}s`);
    } else if (action.type === 'add_marker') {
      const marker = {
        id: createLocalId(),
        time: Math.max(0, action.time),
        label: action.label.slice(0, 120) || 'Marker',
        color: action.color || 'amber',
      };
      working = { ...working, markers: [...(working.markers || []), marker] };
      appliedCount++;
      summaries.push(`Added marker "${marker.label}" at ${marker.time.toFixed(1)}s`);
    } else if (action.type === 'ripple_trim') {
      const res = rippleTrimClipAtPlayhead(working, action.atSec, action.edge);
      if (res.ok) {
        working = res.sequence;
        appliedCount++;
        skippedLocked += res.skippedLockedCount;
        summaries.push(`Ripple trimmed ${action.edge} (${res.trimmedSec.toFixed(2)}s)`);
      }
    } else if (action.type === 'audit_low_res') {
      const lowRes = findLowResolutionClips({ ...working, resolution: action.targetResolution }, assets);
      if (!lowRes.length) {
        auditNotes.push(`All clips meet ${action.targetResolution} target resolution.`);
      } else {
        for (const item of lowRes) {
          lowResClipIds.push(item.clipId);
          auditNotes.push(`${item.assetName}: ${item.sourceHeight}p (below ${action.targetResolution})`);
        }
      }
    }
  }

  return { sequence: working, appliedCount, summaries, auditNotes, skippedLocked, lowResClipIds };
}

/**
 * Zero-cost deterministic Thai + English intent parser for instant common editorial commands
 * (works offline with 0 latency and 0 LLM tokens). Returns null when LLM planning is needed.
 */
export function planDeterministicAgentActions(
  instruction: string,
  sequence: ProductionSequence,
  playheadSec: number,
): TimelineAgentPlan | null {
  const raw = instruction.trim();
  const lower = raw.toLowerCase();
  const totalDur = Math.max(5, sequenceDuration(sequence.clips, sequence.fps));
  const actions: TimelineAgentAction[] = [];

  // 1. Insert Gap (+Ns)
  const gapMatch =
    raw.match(/(?:เปิดช่องว่าง|แทรกช่องว่าง|เพิ่มช่องว่าง|insert\s+gap|add\s+gap|open\s+gap)[^\d]{0,12}(\d+(?:\.\d+)?)/i) ||
    raw.match(/(\d+(?:\.\d+)?)\s*(?:s|sec|วิ|วินาที)\s*(?:gap|ช่องว่าง)/i);
  if (gapMatch) {
    const sec = Math.max(1, Math.min(60, Math.round(Number(gapMatch[1]))));
    actions.push({ type: 'insert_gap', atSec: playheadSec, durationSec: sec, splitCrossing: true });
  }

  // 2. Close all gaps
  if (/(ปิดช่องว่างทั้งหมด|ลบช่องว่างทั้งหมด|close all gaps|remove all gaps)/i.test(raw)) {
    actions.push({ type: 'close_all_gaps' });
  }

  // 3. Transitions on cuts
  const transDurMatch = raw.match(/(\d+(?:\.\d+)?)\s*(?:s|sec|วิ)/i);
  const transDur = transDurMatch ? Math.max(0.1, Math.min(3, Number(transDurMatch[1]))) : 0.4;
  const targetAll = /(ทุกรอยต่อ|ทุกคลิป|ทุกคัต|all cuts|all clips|every cut)/i.test(raw);
  if (/zoom\s*blur|ซูมเบลอ/i.test(lower)) {
    actions.push({ type: 'add_transition', target: targetAll ? 'all' : 'at_playhead', transition: 'zoomblur', duration: transDur });
  } else if (/dip\s*to\s*white|fade\s*white|เฟดขาว/i.test(lower)) {
    actions.push({ type: 'add_transition', target: targetAll ? 'all' : 'at_playhead', transition: 'fadewhite', duration: transDur });
  } else if (/dip\s*to\s*black|fade\s*black|เฟดดำ/i.test(lower)) {
    actions.push({ type: 'add_transition', target: targetAll ? 'all' : 'at_playhead', transition: 'fadeblack', duration: transDur });
  } else if (/slide\s*left|whip\s*left|สไลด์ซ้าย/i.test(lower)) {
    actions.push({ type: 'add_transition', target: targetAll ? 'all' : 'at_playhead', transition: 'slideleft', duration: transDur });
  } else if (/slide\s*right|whip\s*right|สไลด์ขวา/i.test(lower)) {
    actions.push({ type: 'add_transition', target: targetAll ? 'all' : 'at_playhead', transition: 'slideright', duration: transDur });
  } else if (/crossfade|dissolve|ครอสเฟด/i.test(lower)) {
    actions.push({ type: 'add_transition', target: targetAll ? 'all' : 'at_playhead', transition: 'crossfade', duration: transDur });
  }

  // 4. Film LUT / Adjustment Layer grade
  const wholeTimeline = /(ทั้งเรื่อง|ทั้งไทม์ไลน์|whole timeline|entire timeline|all)/i.test(raw);
  const lutMap: Array<[RegExp, string]> = [
    [/kodak|2383/i, 'lut-kodak-2383'],
    [/teal.*orange|ทีล.*ออเรนจ์/i, 'lut-teal-orange'],
    [/fuji|eterna/i, 'lut-fuji-eterna'],
    [/bleach|bypass/i, 'lut-bleach-bypass'],
    [/noir|ขาวดำ/i, 'noir'],
    [/cyberpunk|ไซเบอร์/i, 'cyberpunk'],
    [/cinematic|ซีนีมา/i, 'cinematic'],
  ];
  for (const [re, lookId] of lutMap) {
    if (re.test(raw)) {
      const resolved = resolveLookColor(lookId);
      actions.push({
        type: 'add_adjustment',
        name: resolved.name,
        offset: wholeTimeline ? 0 : playheadSec,
        duration: wholeTimeline ? totalDur : 5,
        lookId,
        opacity: 1,
      });
      break;
    }
  }

  // 5. Add Title (quoted text)
  const titleMatch = raw.match(/(?:ไตเติล|title|lower[\s-]*third|แคปชัน)[^"“'‘]*["“'‘]([^"”'’]+)["”'’]/i);
  if (titleMatch) {
    actions.push({
      type: 'add_title',
      text: titleMatch[1].trim(),
      offset: playheadSec,
      duration: 4,
      style: /center/i.test(lower) ? 'center-title' : /lyric|pill/i.test(lower) ? 'lyric-pill' : 'lower-third',
    });
  }

  // 6. Audit low-res / 4K / 2K clips
  if (/(เช็ค.*4k|ยังไม่ถึง\s*4k|upscale|low[\s-]*res|audit.*4k|2k)/i.test(raw)) {
    actions.push({ type: 'audit_low_res', targetResolution: /2k|1440p/i.test(raw) ? '1440p' : '2160p' });
  }

  if (!actions.length) return null;
  return {
    source: 'local-instant',
    summary: `Planned ${actions.length} action${actions.length === 1 ? '' : 's'} instantly (0 credits).`,
    actions,
  };
}

/** Validates untrusted JSON actions returned by an LLM so malformed outputs never corrupt a sequence */
export function sanitizeLlmAgentActions(raw: unknown): TimelineAgentAction[] {
  if (!Array.isArray(raw)) return [];
  const validTransitions = new Set<string>(['crossfade', 'fadeblack', 'fadewhite', 'wipeleft', 'slideleft', 'slideright', 'zoomblur']);
  const out: TimelineAgentAction[] = [];
  for (const item of raw.slice(0, 20)) {
    if (!item || typeof item !== 'object') continue;
    const a = item as any;
    if (a.type === 'insert_gap' && Number.isFinite(Number(a.atSec)) && Number.isFinite(Number(a.durationSec))) {
      out.push({
        type: 'insert_gap',
        atSec: Math.max(0, Number(a.atSec)),
        durationSec: Math.max(1, Math.min(60, Math.round(Number(a.durationSec)))),
        splitCrossing: a.splitCrossing !== false,
      });
    } else if (a.type === 'close_all_gaps') {
      out.push({ type: 'close_all_gaps' });
    } else if (a.type === 'add_transition' && validTransitions.has(String(a.transition))) {
      const target = a.target === 'all' || a.target === 'at_playhead' ? a.target : Number.isInteger(Number(a.target)) ? Number(a.target) : 'at_playhead';
      out.push({
        type: 'add_transition',
        target,
        transition: a.transition,
        duration: Math.max(0.1, Math.min(3, Number(a.duration) || 0.4)),
      });
    } else if (a.type === 'add_adjustment' && typeof a.lookId === 'string') {
      out.push({
        type: 'add_adjustment',
        name: typeof a.name === 'string' && a.name.trim() ? a.name.trim().slice(0, 80) : a.lookId,
        offset: Math.max(0, Number(a.offset) || 0),
        duration: Math.max(0.5, Math.min(600, Number(a.duration) || 5)),
        lookId: a.lookId,
        opacity: Math.max(0.05, Math.min(1, Number(a.opacity ?? 1))),
      });
    } else if (a.type === 'add_title' && typeof a.text === 'string' && a.text.trim()) {
      const style: TitleStyle = ['lower-third', 'center-title', 'lyric-pill', 'minimal'].includes(a.style) ? a.style : 'lower-third';
      out.push({
        type: 'add_title',
        text: a.text.trim().slice(0, 200),
        offset: Math.max(0, Number(a.offset) || 0),
        duration: Math.max(0.5, Math.min(60, Number(a.duration) || 4)),
        style,
      });
    } else if (a.type === 'add_marker' && Number.isFinite(Number(a.time)) && typeof a.label === 'string') {
      out.push({
        type: 'add_marker',
        time: Math.max(0, Number(a.time)),
        label: a.label.trim().slice(0, 120) || 'Marker',
      });
    } else if (a.type === 'ripple_trim' && Number.isFinite(Number(a.atSec)) && (a.edge === 'head' || a.edge === 'tail')) {
      out.push({ type: 'ripple_trim', atSec: Math.max(0, Number(a.atSec)), edge: a.edge });
    } else if (a.type === 'audit_low_res') {
      out.push({ type: 'audit_low_res', targetResolution: a.targetResolution === '1440p' ? '1440p' : '2160p' });
    }
  }
  return out;
}
