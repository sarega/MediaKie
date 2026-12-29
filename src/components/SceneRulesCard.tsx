import {ui} from '../i18n';
import React, { useState } from 'react';
import { ShieldAlert, SlidersHorizontal } from 'lucide-react';
import { ToggleSwitch } from '../ui/ToggleSwitch';
import type { SceneRules } from '../models/sceneRules';

export interface TrackChip {
  label: string;
  tag: string;
  role: string;
}

interface Props {
  rules: SceneRules;
  onChange: (next: SceneRules) => void;
  trackChips?: TrackChip[];
  compact?: boolean;
}

export function SceneRulesCard({ rules, onChange, trackChips = [], compact = false }: Props) {
  const [expanded, setExpanded] = useState(false);

  const activeTags: string[] = [];
  if (rules.oneShot) activeTags.push('One-Shot');
  if (rules.firstPersonPov) activeTags.push('POV');
  if (rules.strictContinuity) activeTags.push('Continuity');
  if (rules.customRules?.trim()) activeTags.push('Custom');

  const toggle = (key: 'noMusic' | 'oneShot' | 'firstPersonPov' | 'strictContinuity') => {
    onChange({ ...rules, [key]: !rules[key] });
  };

  const insertTrackMention = (label: string) => {
    const mention = label.includes(' ') ? `@${label.replace(/\s+/g, '_')}` : `@${label}`;
    const prev = rules.customRules || '';
    const sep = prev && !prev.endsWith(' ') && !prev.endsWith('\n') ? ' ' : '';
    onChange({ ...rules, customRules: `${prev}${sep}${mention} ` });
  };

  return (
    <div
      data-testid="scene-rules-card"
      className="@container space-y-1.5 rounded-lg border border-amber-500/35 bg-amber-950/15 p-2 text-xs"
    >
      {/* Always-visible top row: No Music master switch + Scene Rules expand toggle */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-amber-300" />
          <span title={ui('Foley and dialogue only')} className="shrink-0 text-[11px] font-semibold text-amber-100">{ui('No Music')}</span>
          <span className="hidden truncate text-[10px] text-amber-300/75 @[320px]:inline">{ui('(Foley & Dialogue only)')}</span>
        </div>
        <ToggleSwitch
          label={ui('No Music (Foley and dialogue only)')}
          checked={Boolean(rules.noMusic)}
          onChange={(checked) => onChange({ ...rules, noMusic: checked })}
        />
      </div>

      {/* Scene Rules expandable header */}
      <div className="flex items-center justify-between gap-2 border-t border-amber-500/20 pt-1.5">
        <button
          type="button"
          data-testid="scene-rules-toggle"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex min-w-0 items-center gap-1 text-left text-[10px] font-semibold uppercase tracking-wider text-neutral-300 hover:text-white"
        >
          <SlidersHorizontal className="h-3 w-3 shrink-0 text-amber-300" />
          <span className="truncate">{ui('Scene Rules')}<span className="hidden @[320px]:inline"> {ui('(System Prompt)')}</span></span>
          <span className="font-mono text-amber-300">{expanded ? '▾' : '▸'}</span>
        </button>
        {activeTags.length > 0 && (
          <span title={activeTags.map(t=>ui(t)).join(' · ')} className="min-w-0 max-w-[45%] truncate rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-medium text-amber-200">
            {activeTags.map(t=>ui(t)).join(' · ')}
          </span>
        )}
      </div>

      {expanded && (
        <div className="space-y-1.5 pt-1">
          <div className="flex flex-wrap gap-1">
            {(
              [
                ['oneShot', 'One-Shot (No Cut)'],
                ['firstPersonPov', '1st-Person POV'],
                ['strictContinuity', 'Strict Continuity'],
              ] as const
            ).map(([key, label]) => {
              const on = Boolean(rules[key]);
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(key)}
                  className={`rounded-md border px-2 py-1 text-[10px] font-medium transition ${
                    on
                      ? 'border-amber-400 bg-amber-500/25 text-amber-100'
                      : 'border-neutral-700 bg-neutral-900 text-neutral-300 hover:border-neutral-500 hover:text-white'
                  }`}
                >
                  {on ? '✓ ' : '+ '}
                  {ui(label)}
                </button>
              );
            })}
          </div>

          <label className="block space-y-1">
            <span className="text-[10px] text-neutral-400">
              {ui('Constant rules for this scene (persists across shots · never wiped on playhead move)')}
            </span>
            <textarea
              data-testid="scene-rules-textarea"
              rows={compact ? 2 : 3}
              value={rules.customRules || ''}
              onChange={(e) => onChange({ ...rules, customRules: e.target.value })}
              placeholder={ui('e.g. POV from man\'s eyes, dim warm hotel bedside lamp, realistic raw documentary handheld feel, Thai dialogue only…')}
              className="w-full resize-y rounded-md border border-neutral-700 bg-neutral-950 p-1.5 text-[11px] text-neutral-100 placeholder:text-neutral-500 focus:border-amber-400 focus:outline-none"
            />
          </label>

          {trackChips.length > 0 && (
            <div className="flex flex-wrap items-center gap-1">
              <span className="text-[9px] uppercase tracking-wider text-neutral-500">{ui('Insert track:')}</span>
              {trackChips.map((tc) => (
                <button
                  key={tc.label}
                  type="button"
                  onClick={() => insertTrackMention(tc.label)}
                  title={ui('Insert @{0} (resolves to {1})', tc.label, tc.tag)}
                  className="rounded border border-teal-500/40 bg-teal-500/15 px-1.5 py-0.5 font-mono text-[10px] text-teal-200 hover:bg-teal-500/30"
                >
                  @{tc.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
