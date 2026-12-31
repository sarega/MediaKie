import {shortTrackName} from './editorLabels';

export interface SceneRules {
  noMusic?: boolean;
  oneShot?: boolean;
  firstPersonPov?: boolean;
  strictContinuity?: boolean;
  customRules?: string;
}

export const NO_MUSIC_PROMPT_CLAUSE =
  'Audio: raw natural room tone, realistic foley, and spoken dialogue only; strictly silent background, no soundtrack, no BGM, no musical score, no instruments.';

export const NO_MUSIC_NEGATIVE_TERMS =
  'background music, soundtrack, musical score, BGM, melody, singing, instruments';

export const ONE_SHOT_CLAUSE = 'One continuous unbroken shot with no cuts or scene transitions.';
export const POV_CLAUSE = 'Continuous first-person POV camera perspective.';
export const CONTINUITY_CLAUSE =
  'Maintain strict visual continuity, identical lighting, color grade, wardrobe, and character identity from the reference.';

export function validSceneRules(r: unknown): boolean {
  if (!r || typeof r !== 'object' || Array.isArray(r)) return false;
  const obj = r as SceneRules;
  if (obj.noMusic !== undefined && typeof obj.noMusic !== 'boolean') return false;
  if (obj.oneShot !== undefined && typeof obj.oneShot !== 'boolean') return false;
  if (obj.firstPersonPov !== undefined && typeof obj.firstPersonPov !== 'boolean') return false;
  if (obj.strictContinuity !== undefined && typeof obj.strictContinuity !== 'boolean') return false;
  if (obj.customRules !== undefined && (typeof obj.customRules !== 'string' || obj.customRules.length > 4000)) return false;
  return true;
}

export function hasActiveSceneRules(rules?: SceneRules | null): boolean {
  if (!rules) return false;
  return Boolean(
    rules.noMusic ||
      rules.oneShot ||
      rules.firstPersonPov ||
      rules.strictContinuity ||
      (rules.customRules && rules.customRules.trim().length > 0),
  );
}

export function composeSceneRuleLines(rules?: SceneRules | null): {
  prefixLines: string[];
  audioLine: string | null;
} {
  if (!rules) return { prefixLines: [], audioLine: null };
  const prefixLines: string[] = [];
  if (rules.oneShot) prefixLines.push(ONE_SHOT_CLAUSE);
  if (rules.firstPersonPov) prefixLines.push(POV_CLAUSE);
  if (rules.strictContinuity) prefixLines.push(CONTINUITY_CLAUSE);
  if (rules.customRules?.trim()) prefixLines.push(rules.customRules.trim());
  const audioLine = rules.noMusic ? NO_MUSIC_PROMPT_CLAUSE : null;
  return { prefixLines, audioLine };
}

/**
 * Applies Scene Rules (prefix directives + trailing No Music audio guard) to any
 * prompt while avoiding duplicate clauses. Safe to call after LLM enhancement so
 * No Music and scene-level constraints are never dropped.
 */
export function applySceneRulesToPrompt(
  basePrompt: string,
  rules?: SceneRules | null,
  options?: { includePrefix?: boolean },
): string {
  const trimmed = basePrompt.trim();
  if (!rules) return trimmed;
  const { prefixLines, audioLine } = composeSceneRuleLines(rules);
  const lower = trimmed.toLowerCase();
  const parts: string[] = [];

  if (options?.includePrefix !== false && prefixLines.length > 0) {
    const missingPrefix = prefixLines.filter((line) => !lower.includes(line.toLowerCase()));
    if (missingPrefix.length > 0) parts.push(missingPrefix.join(' '));
  }

  if (trimmed) parts.push(trimmed);

  if (audioLine && !lower.includes('no musical score') && !lower.includes('no bgm')) {
    parts.push(audioLine);
  }

  return parts.join('\n').trim();
}

/**
 * Injects anti-music terms into `negative_prompt` when `noMusic` is ON and the
 * target model schema supports `negative_prompt` (e.g. Wan 2.5 / 2.6 / 2.7).
 */
export function applyNoMusicNegativePrompt<T extends Record<string, any>>(
  params: T,
  model: { params?: Array<{ key: string }> } | undefined,
  noMusic?: boolean,
): T {
  if (!noMusic || !model?.params?.some((p) => p.key === 'negative_prompt')) return params;
  const existing = typeof params.negative_prompt === 'string' ? params.negative_prompt.trim() : '';
  if (existing.toLowerCase().includes('background music')) return params;
  return {
    ...params,
    negative_prompt: existing ? `${existing}, ${NO_MUSIC_NEGATIVE_TERMS}` : NO_MUSIC_NEGATIVE_TERMS,
  };
}

export interface TrackMentionTarget {
  trackLabel: string;
  tags: string[];
  roles: string[];
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// One matcher for both the preflight warning and provider prompt. Give
// full names precedence over shorthand, never guess between two guides.
export function mapTrackMentions(
  text: string,
  labels: string[],
  replace: (mention: string, key: string | undefined) => string,
) {
  if (!text?.includes('@')) return text;
  const names = [...new Set(labels.map(label => label.trim().toLowerCase()).filter(Boolean))];
  const aliases = new Map<string, string | undefined>();
  const add = (key: string, name: string) => {
    if (!aliases.has(key) || aliases.get(key) === name) aliases.set(key, name);
    else aliases.set(key, undefined);
  };
  const keys = (label:string) => [label,label.replace(/\s+/g,'_')];
  for (const name of names) for (const k of keys(name)) add(k, name);
  const exact = new Set(aliases.keys());
  for (const name of names) for (const k of keys(shortTrackName(name))) if (!exact.has(k)) add(k, name);
  if (!aliases.size) return text;
  const variants = [...aliases.keys()].sort((a,b) => b.length-a.length).map(escapeRegExp);
  const pattern = new RegExp('(^|[^\\p{L}\\p{N}\\p{M}_.])(@(' + variants.join('|') + '))(?![\\p{L}\\p{N}\\p{M}_])','giu');
  return text.replace(pattern, (_match, before: string, mention: string, label: string) =>
    before + replace(mention, aliases.get(label.toLowerCase())));
}

/**
 * Resolves `@TrackName` mentions in prompt text to the active provider media tag(s)
 * currently on that Reference Track at the playhead, e.g.:
 *   `@Pam walks to the window` -> `Image1 (Pam) walks to the window`
 *   (or `@Image1 (Pam) walks to the window` on `@`-prefixed models like Seedance 2.6).
 */
export function resolveTrackMentions(
  text: string,
  manifest: Array<{ status: string; roleSlot?: string; tag: string; trackLabels: string[]; roles: string[] }>,
): string {
  if (!text || !text.includes('@')) return text;
  const byTrack = new Map<string, TrackMentionTarget>();
  for (const m of manifest) {
    if (m.status !== 'included' || !m.tag) continue;
    if (m.roleSlot && m.roleSlot !== 'reference') continue;
    for (const rawLabel of m.trackLabels) {
      const label = rawLabel.trim();
      if (!label) continue;
      const key = label.toLowerCase();
      const existing = byTrack.get(key);
      if (existing) {
        if (!existing.tags.includes(m.tag)) existing.tags.push(m.tag);
        for (const role of m.roles) {
          if (!existing.roles.includes(role)) existing.roles.push(role);
        }
      } else {
        byTrack.set(key, { trackLabel: label, tags: [m.tag], roles: [...m.roles] });
      }
    }
  }
  if (byTrack.size === 0) return text;

  return mapTrackMentions(text, manifest.flatMap(m => m.trackLabels), (mention, key) => {
    const target = key && byTrack.get(key);
    return target ? target.tags.join(', ') + ' (' + target.trackLabel + ')' : mention;
  });
}
