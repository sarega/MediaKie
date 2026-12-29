import {ui} from '../i18n';
import React, { useMemo, useState } from 'react';
import { Aperture, Camera, Clapperboard, Film, Sparkles, Sun, X } from 'lucide-react';
import {
  CINEMA_APERTURE_PRESETS,
  CINEMA_BUNDLES,
  CINEMA_LENS_PRESETS,
  CINEMA_LIGHTING_PRESETS,
  CINEMA_MOVE_PRESETS,
  CINEMA_SHOT_PRESETS,
  formatCinemaTechnicalPrompt,
  type CinemaCategory,
  type CinemaPresetOption,
  type CinemaSettings,
} from '../models/cinemaPresets';

/** Crisp inline SVG cinematography illustrations for lenses, framing, motion, aperture, and lighting */
export function CinemaVisualDiagram({ visualKey, active }: { visualKey: string; active?: boolean }) {
  const accent = active ? '#2dd4bf' : '#a78bfa';
  const subtle = active ? '#5eead4' : '#71717a';

  // --- Lens FOV Cone & Optical Element Diagrams ---
  if (visualKey.startsWith('fov-')) {
    const spreadMap: Record<string, number> = {
      'fov-14': 30,
      'fov-24': 24,
      'fov-35': 19,
      'fov-50': 14,
      'fov-85': 9,
      'fov-135': 5.5,
      'fov-ana': 21,
      'fov-macro': 11,
    };
    const half = spreadMap[visualKey] ?? 14;
    const isAna = visualKey === 'fov-ana';
    const isMacro = visualKey === 'fov-macro';
    return (
      <svg viewBox="0 0 120 68" className="h-14 w-full" aria-hidden="true">
        <defs>
          <linearGradient id={`grad-${visualKey}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor={accent} stopOpacity="0.45" />
            <stop offset="100%" stopColor={accent} stopOpacity="0.04" />
          </linearGradient>
        </defs>
        {/* Camera body + lens barrel */}
        <rect x="8" y="24" width="18" height="20" rx="3" fill="#27272a" stroke={subtle} strokeWidth="1.2" />
        <rect x="26" y="27" width={visualKey === 'fov-135' ? 16 : visualKey === 'fov-85' ? 12 : 8} height="14" rx="1.5" fill="#18181b" stroke={accent} strokeWidth="1.3" />
        {/* Optical FOV cone */}
        <polygon
          points={`${visualKey === 'fov-135' ? 42 : visualKey === 'fov-85' ? 38 : 34},34 112,${34 - half} 112,${34 + half}`}
          fill={`url(#grad-${visualKey})`}
        />
        <line x1={visualKey === 'fov-135' ? 42 : visualKey === 'fov-85' ? 38 : 34} y1="34" x2="112" y2={34 - half} stroke={accent} strokeWidth="1.2" strokeDasharray="3 2" />
        <line x1={visualKey === 'fov-135' ? 42 : visualKey === 'fov-85' ? 38 : 34} y1="34" x2="112" y2={34 + half} stroke={accent} strokeWidth="1.2" strokeDasharray="3 2" />
        {/* Subject silhouette */}
        <circle cx={isMacro ? 62 : 94} cy="30" r={isMacro ? 5 : 4} fill={subtle} />
        <path d={isMacro ? 'M56 44 C56 38 68 38 68 44' : 'M88 46 C88 38 100 38 100 46'} fill={subtle} />
        {/* Anamorphic flare streak */}
        {isAna && (
          <>
            <line x1="36" y1="34" x2="116" y2="34" stroke="#38bdf8" strokeWidth="1.5" strokeOpacity="0.85" />
            <ellipse cx="76" cy="34" rx="18" ry="2.2" fill="#38bdf8" fillOpacity="0.35" />
          </>
        )}
        {/* Macro focus ring */}
        {isMacro && <circle cx="62" cy="34" r="11" fill="none" stroke="#fbbf24" strokeWidth="1.1" strokeDasharray="2 2" />}
      </svg>
    );
  }

  // --- Shot Size / Framing Silhouettes inside 16:9 Cinema Frame ---
  if (visualKey.startsWith('shot-')) {
    return (
      <svg viewBox="0 0 120 68" className="h-14 w-full" aria-hidden="true">
        <rect x="12" y="6" width="96" height="56" rx="4" fill="#18181b" stroke={accent} strokeWidth="1.3" />
        {/* Rule of thirds hairlines */}
        <line x1="44" y1="6" x2="44" y2="62" stroke="#27272a" strokeWidth="0.7" />
        <line x1="76" y1="6" x2="76" y2="62" stroke="#27272a" strokeWidth="0.7" />
        <line x1="12" y1="25" x2="108" y2="25" stroke="#27272a" strokeWidth="0.7" />
        <line x1="12" y1="43" x2="108" y2="43" stroke="#27272a" strokeWidth="0.7" />
        {visualKey === 'shot-ecu' && (
          <>
            <ellipse cx="47" cy="34" rx="12" ry="6.5" fill="none" stroke={accent} strokeWidth="1.5" />
            <circle cx="47" cy="34" r="3.5" fill={accent} />
            <ellipse cx="73" cy="34" rx="12" ry="6.5" fill="none" stroke={accent} strokeWidth="1.5" />
            <circle cx="73" cy="34" r="3.5" fill={accent} />
          </>
        )}
        {visualKey === 'shot-cu' && (
          <>
            <circle cx="60" cy="27" r="14" fill={accent} fillOpacity="0.28" stroke={accent} strokeWidth="1.4" />
            <path d="M34 62 C36 46 84 46 86 62" fill={accent} fillOpacity="0.22" stroke={accent} strokeWidth="1.4" />
          </>
        )}
        {visualKey === 'shot-mcu' && (
          <>
            <circle cx="60" cy="24" r="10.5" fill={accent} fillOpacity="0.28" stroke={accent} strokeWidth="1.4" />
            <path d="M38 62 C40 42 80 42 82 62" fill={accent} fillOpacity="0.22" stroke={accent} strokeWidth="1.4" />
          </>
        )}
        {visualKey === 'shot-ms' && (
          <>
            <circle cx="60" cy="21" r="7.5" fill={accent} fillOpacity="0.28" stroke={accent} strokeWidth="1.3" />
            <path d="M46 62 L48 34 C50 30 70 30 72 34 L74 62" fill={accent} fillOpacity="0.22" stroke={accent} strokeWidth="1.3" />
          </>
        )}
        {visualKey === 'shot-ws' && (
          <>
            <line x1="18" y1="54" x2="102" y2="54" stroke={subtle} strokeWidth="0.9" strokeDasharray="3 2" />
            <circle cx="60" cy="22" r="4.5" fill={accent} />
            <line x1="60" y1="27" x2="60" y2="41" stroke={accent} strokeWidth="2.4" strokeLinecap="round" />
            <line x1="53" y1="32" x2="67" y2="32" stroke={accent} strokeWidth="2" strokeLinecap="round" />
            <line x1="60" y1="41" x2="55" y2="54" stroke={accent} strokeWidth="2" strokeLinecap="round" />
            <line x1="60" y1="41" x2="65" y2="54" stroke={accent} strokeWidth="2" strokeLinecap="round" />
          </>
        )}
        {visualKey === 'shot-ews' && (
          <>
            <path d="M14 52 L36 30 L56 44 L78 24 L106 52 Z" fill={subtle} fillOpacity="0.28" stroke={subtle} strokeWidth="1" />
            <circle cx="60" cy="46" r="2" fill={accent} />
            <line x1="60" y1="48" x2="60" y2="54" stroke={accent} strokeWidth="1.6" />
          </>
        )}
      </svg>
    );
  }

  // --- Camera Movement Path Diagrams ---
  if (visualKey.startsWith('move-')) {
    return (
      <svg viewBox="0 0 120 68" className="h-14 w-full" aria-hidden="true">
        {/* Subject dot */}
        <circle cx="88" cy="34" r="6" fill={subtle} fillOpacity="0.45" stroke={subtle} strokeWidth="1.2" />
        {/* Camera icon */}
        <rect x="18" y="27" width="16" height="14" rx="2.5" fill="#27272a" stroke={accent} strokeWidth="1.4" />
        {visualKey === 'move-static' && (
          <>
            <line x1="26" y1="41" x2="19" y2="56" stroke={subtle} strokeWidth="1.4" />
            <line x1="26" y1="41" x2="33" y2="56" stroke={subtle} strokeWidth="1.4" />
            <line x1="36" y1="34" x2="78" y2="34" stroke={accent} strokeWidth="1.2" strokeDasharray="3 3" />
          </>
        )}
        {visualKey === 'move-dolly-in' && (
          <>
            <line x1="38" y1="34" x2="72" y2="34" stroke={accent} strokeWidth="2" />
            <polyline points="66,28 74,34 66,40" fill="none" stroke={accent} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </>
        )}
        {visualKey === 'move-dolly-out' && (
          <>
            <line x1="72" y1="34" x2="38" y2="34" stroke={accent} strokeWidth="2" />
            <polyline points="44,28 36,34 44,40" fill="none" stroke={accent} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </>
        )}
        {visualKey === 'move-orbit' && (
          <>
            <path d="M36 46 A34 26 0 0 1 88 12" fill="none" stroke={accent} strokeWidth="2" />
            <polyline points="81,10 89,12 84,19" fill="none" stroke={accent} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </>
        )}
        {visualKey === 'move-track' && (
          <>
            <line x1="26" y1="14" x2="26" y2="54" stroke={accent} strokeWidth="2" />
            <polyline points="21,19 26,13 31,19" fill="none" stroke={accent} strokeWidth="1.8" strokeLinecap="round" />
            <polyline points="21,49 26,55 31,49" fill="none" stroke={accent} strokeWidth="1.8" strokeLinecap="round" />
          </>
        )}
        {visualKey === 'move-handheld' && (
          <path d="M38 34 Q46 25 54 34 T70 34 T78 30" fill="none" stroke={accent} strokeWidth="2" strokeLinecap="round" />
        )}
        {visualKey === 'move-crane-up' && (
          <>
            <path d="M34 50 Q50 48 64 16" fill="none" stroke={accent} strokeWidth="2" />
            <polyline points="57,19 64,15 67,23" fill="none" stroke={accent} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </>
        )}
        {visualKey === 'move-low-angle' && (
          <>
            <line x1="34" y1="48" x2="80" y2="24" stroke={accent} strokeWidth="2" />
            <polyline points="72,22 81,23 76,31" fill="none" stroke={accent} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </>
        )}
      </svg>
    );
  }

  // --- Aperture Iris Blade Diagrams ---
  if (visualKey.startsWith('ap-')) {
    const holeRadius: Record<string, number> = { 'ap-14': 16, 'ap-28': 11.5, 'ap-56': 7.5, 'ap-11': 4 };
    const r = holeRadius[visualKey] ?? 10;
    return (
      <svg viewBox="0 0 120 68" className="h-14 w-full" aria-hidden="true">
        <circle cx="60" cy="34" r="24" fill="#18181b" stroke={accent} strokeWidth="1.5" />
        <circle cx="60" cy="34" r={r} fill={accent} fillOpacity="0.22" stroke={accent} strokeWidth="1.6" />
        {[0, 60, 120, 180, 240, 300].map((deg) => {
          const rad = (deg * Math.PI) / 180;
          const x1 = 60 + Math.cos(rad) * r;
          const y1 = 34 + Math.sin(rad) * r;
          const x2 = 60 + Math.cos(rad + 0.65) * 24;
          const y2 = 34 + Math.sin(rad + 0.65) * 24;
          return <line key={deg} x1={x1} y1={y1} x2={x2} y2={y2} stroke={subtle} strokeWidth="1.1" />;
        })}
      </svg>
    );
  }

  // --- Lighting & Film Look Diagrams ---
  return (
    <svg viewBox="0 0 120 68" className="h-14 w-full" aria-hidden="true">
      <rect x="12" y="8" width="96" height="52" rx="4" fill="#18181b" stroke={subtle} strokeWidth="1.1" />
      {visualKey === 'light-golden' && (
        <>
          <circle cx="28" cy="44" r="9" fill="#f59e0b" fillOpacity="0.75" />
          <line x1="38" y1="42" x2="92" y2="26" stroke="#fbbf24" strokeWidth="1.6" strokeDasharray="3 2" />
          <circle cx="76" cy="36" r="10" fill="#27272a" stroke="#fbbf24" strokeWidth="1.6" />
        </>
      )}
      {visualKey === 'light-rembrandt' && (
        <>
          <circle cx="28" cy="20" r="6" fill="#fde68a" />
          <polygon points="34,22 72,34 62,48" fill="#fde68a" fillOpacity="0.18" />
          <circle cx="72" cy="38" r="11" fill="#09090b" stroke={accent} strokeWidth="1.3" />
          <path d="M61 38 A11 11 0 0 1 72 27 L72 49 A11 11 0 0 1 61 38 Z" fill="#fde68a" fillOpacity="0.55" />
        </>
      )}
      {visualKey === 'light-neon' && (
        <>
          <line x1="22" y1="14" x2="22" y2="54" stroke="#22d3ee" strokeWidth="3" strokeLinecap="round" />
          <line x1="98" y1="14" x2="98" y2="54" stroke="#e879f9" strokeWidth="3" strokeLinecap="round" />
          <circle cx="60" cy="34" r="11" fill="#18181b" stroke="#22d3ee" strokeWidth="1.5" />
          <path d="M60 23 A11 11 0 0 1 60 45" fill="none" stroke="#e879f9" strokeWidth="1.8" />
        </>
      )}
      {visualKey === 'light-overcast' && (
        <>
          <rect x="26" y="13" width="68" height="10" rx="5" fill="#e4e4e7" fillOpacity="0.35" />
          <line x1="40" y1="26" x2="40" y2="42" stroke="#d4d4d8" strokeWidth="1.1" strokeDasharray="2 2" />
          <line x1="60" y1="26" x2="60" y2="42" stroke="#d4d4d8" strokeWidth="1.1" strokeDasharray="2 2" />
          <line x1="80" y1="26" x2="80" y2="42" stroke="#d4d4d8" strokeWidth="1.1" strokeDasharray="2 2" />
          <circle cx="60" cy="46" r="8" fill="#a1a1aa" fillOpacity="0.45" />
        </>
      )}
      {visualKey === 'light-backlit' && (
        <>
          <circle cx="60" cy="34" r="18" fill="#38bdf8" fillOpacity="0.22" />
          <circle cx="60" cy="34" r="11" fill="#09090b" stroke="#7dd3fc" strokeWidth="2.2" />
        </>
      )}
      {visualKey === 'light-35mm' && (
        <>
          {[18, 30, 42, 54].map((y) => (
            <React.Fragment key={y}>
              <rect x="16" y={y - 4} width="6" height="4" rx="1" fill="#fbbf24" fillOpacity="0.55" />
              <rect x="98" y={y - 4} width="6" height="4" rx="1" fill="#fbbf24" fillOpacity="0.55" />
            </React.Fragment>
          ))}
          <rect x="28" y="15" width="64" height="38" rx="2" fill="#27272a" stroke="#fbbf24" strokeWidth="1.2" />
          <text x="60" y="38" textAnchor="middle" fill="#fde68a" fontSize="10" fontFamily="monospace" fontWeight="bold">
            35mm
          </text>
        </>
      )}
    </svg>
  );
}

const TABS: Array<{ id: CinemaCategory; label: string; icon: React.ReactNode; options: CinemaPresetOption[] }> = [
  { id: 'lens', label: 'Lens & Optics', icon: <Camera className="h-3.5 w-3.5" />, options: CINEMA_LENS_PRESETS },
  { id: 'shotSize', label: 'Shot Framing', icon: <Clapperboard className="h-3.5 w-3.5" />, options: CINEMA_SHOT_PRESETS },
  { id: 'cameraMove', label: 'Camera Move', icon: <Film className="h-3.5 w-3.5" />, options: CINEMA_MOVE_PRESETS },
  { id: 'aperture', label: 'Aperture / DOF', icon: <Aperture className="h-3.5 w-3.5" />, options: CINEMA_APERTURE_PRESETS },
  { id: 'lighting', label: 'Lighting & Film', icon: <Sun className="h-3.5 w-3.5" />, options: CINEMA_LIGHTING_PRESETS },
];

type Props = {
  initialSettings: CinemaSettings;
  spanSec: number;
  onClose: () => void;
  onApplyOverride: (settings: CinemaSettings) => void;
  onAddToTimeline: (settings: CinemaSettings) => void;
};

export function CinemaPresetPicker({
  initialSettings,
  spanSec,
  onClose,
  onApplyOverride,
  onAddToTimeline,
}: Props) {
  const [draft, setDraft] = useState<CinemaSettings>({ ...initialSettings });
  const [activeTab, setActiveTab] = useState<CinemaCategory>('lens');

  const isSelected = (opt: CinemaPresetOption) => {
    if (draft[opt.settingKey] !== opt.settingValue) return false;
    if (opt.extraSettings) {
      return Object.entries(opt.extraSettings).every(([k, v]) => draft[k] === v);
    }
    return true;
  };

  const toggleOption = (opt: CinemaPresetOption) => {
    setDraft((prev) => {
      const next = { ...prev };
      if (isSelected(opt)) {
        delete next[opt.settingKey];
        if (opt.extraSettings) {
          for (const k of Object.keys(opt.extraSettings)) delete next[k];
        }
      } else {
        next[opt.settingKey] = opt.settingValue;
        if (opt.extraSettings) {
          Object.assign(next, opt.extraSettings);
        }
      }
      return next;
    });
  };

  const preview = useMemo(() => formatCinemaTechnicalPrompt(draft), [draft]);
  const previewText = [preview.cameraLine, preview.lookLine, preview.customTechLine].filter(Boolean).join('\n');
  const currentTab = TABS.find((t) => t.id === activeTab) ?? TABS[0];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={ui('Cinema Camera & Lens Presets')}
      data-testid="cinema-preset-modal"
      className="fixed inset-0 z-[130] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-neutral-800 bg-neutral-950 text-xs shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-neutral-800 px-4 py-3">
          <div className="flex items-center gap-2">
            <div className="grid h-7 w-7 place-items-center rounded-lg bg-teal-500/15 text-teal-300">
              <Camera className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-white">{ui('Cinema Camera, Lens & Lighting Presets')}</h3>
              <p className="text-[11px] text-neutral-400">
                {ui('Choose the lens, angle, movement, aperture and lighting to add camera direction to your prompt.')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={ui('Close cinema presets')}
            className="grid h-7 w-7 place-items-center rounded-lg text-neutral-400 hover:bg-neutral-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Quick 1-Click Film Bundles */}
        <div className="border-b border-neutral-800/80 bg-neutral-900/50 px-4 py-2.5">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-violet-300">
              <Sparkles className="h-3 w-3" /> {ui('Quick Cinema Looks')}
            </span>
            <button
              type="button"
              onClick={() => setDraft({})}
              className="text-[11px] text-neutral-400 hover:text-white"
            >
              {ui('Clear all')}
            </button>
          </div>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {CINEMA_BUNDLES.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => setDraft({ ...b.settings })}
                className="rounded-lg border border-neutral-800 bg-neutral-950/80 px-2.5 py-1.5 text-left transition hover:border-violet-400/60 hover:bg-violet-500/10"
              >
                <div className="font-semibold text-neutral-100">{ui(b.name)}</div>
                <div className="truncate text-[10px] text-neutral-400">{ui(b.tagline)}</div>
              </button>
            ))}
          </div>
        </div>

        {/* Category Tabs */}
        <div className="flex flex-wrap gap-1.5 border-b border-neutral-800 px-4 py-2">
          {TABS.map((t) => {
            const active = t.id === activeTab;
            return (
              <button
                key={t.id}
                type="button"
                aria-pressed={active}
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                  active
                    ? 'border-teal-400 bg-teal-500/20 text-teal-100'
                    : 'border-neutral-800 bg-neutral-900 text-neutral-300 hover:border-neutral-700 hover:text-white'
                }`}
              >
                {t.icon}
                <span>{ui(t.label)}</span>
              </button>
            );
          })}
        </div>

        {/* Visual Preset Grid */}
        <div className="flex-1 overflow-y-auto p-4">
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {currentTab.options.map((opt) => {
              const selected = isSelected(opt);
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={selected}
                  data-testid={`cinema-preset-${opt.id}`}
                  onClick={() => toggleOption(opt)}
                  className={`group flex flex-col rounded-xl border p-2.5 text-left transition ${
                    selected
                      ? 'border-teal-400 bg-teal-500/15 ring-1 ring-teal-400/40'
                      : 'border-neutral-800 bg-neutral-900/70 hover:border-neutral-600 hover:bg-neutral-900'
                  }`}
                >
                  <div className="mb-2 overflow-hidden rounded-lg border border-neutral-800/80 bg-neutral-950/90 p-1">
                    <CinemaVisualDiagram visualKey={opt.visualKey} active={selected} />
                  </div>
                  <div className="flex items-center justify-between gap-1">
                    <span className={`font-semibold ${selected ? 'text-teal-200' : 'text-neutral-100'}`}>{ui(opt.label)}</span>
                    {selected && (
                      <span className="rounded bg-teal-500/30 px-1 py-0.5 text-[9px] font-bold uppercase text-teal-200">
                        ON
                      </span>
                    )}
                  </div>
                  <span className="mt-0.5 text-[10px] leading-snug text-neutral-400">{ui(opt.subtitle)}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Live Compiled Cinematography Prompt Preview & Actions */}
        <div className="space-y-2.5 border-t border-neutral-800 bg-neutral-900/70 px-4 py-3">
          <div>
            <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-neutral-400">
              {ui('Compiled Cinematography Prompt Preview')}
            </div>
            <div
              data-testid="cinema-prompt-preview"
              className="min-h-10 rounded-lg border border-neutral-800 bg-neutral-950 px-3 py-2 font-mono text-[11px] leading-relaxed text-teal-100"
            >
              {previewText || <span className="text-neutral-500">{ui('Select any lens, framing, movement, aperture, or lighting card above…')}</span>}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-8 rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-1.5 text-xs font-medium text-neutral-200 hover:bg-neutral-700"
            >
              {ui('Cancel')}
            </button>
            <button
              type="button"
              data-testid="cinema-apply-take"
              onClick={() => {
                onApplyOverride(draft);
                onClose();
              }}
              className="min-h-8 rounded-lg border border-violet-500/60 bg-violet-600/25 px-3 py-1.5 text-xs font-semibold text-violet-100 hover:bg-violet-600/40"
            >
              {ui('Apply to Current Take')}
            </button>
            <button
              type="button"
              data-testid="cinema-add-timeline"
              disabled={Object.keys(draft).length === 0}
              onClick={() => {
                onAddToTimeline(draft);
                onClose();
              }}
              className="min-h-8 rounded-lg bg-teal-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-500 disabled:opacity-40"
            >
              {ui('Add to Timeline Track (')}{spanSec}{ui('s)')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
