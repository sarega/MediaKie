// Structured Cinema Camera, Lens, Framing, Movement, Aperture & Lighting Presets
// Pure deterministic mapping to natural cinematography prompt language (zero LLM calls).

export type CinemaCategory = 'lens' | 'shotSize' | 'cameraMove' | 'aperture' | 'lighting';

export type CinemaSettings = Record<string, string | number | boolean>;

export interface CinemaPresetOption {
  id: string;
  category: CinemaCategory;
  label: string;
  shortLabel: string;
  subtitle: string;
  settingKey: string;
  settingValue: string | number;
  /** Optional extra settings applied together (e.g. lensType: 'anamorphic') */
  extraSettings?: CinemaSettings;
  promptPhrase: string;
  /** Key used by the visual SVG renderer */
  visualKey: string;
}

export interface CinemaBundle {
  id: string;
  name: string;
  tagline: string;
  settings: CinemaSettings;
}

export const CINEMA_LENS_PRESETS: CinemaPresetOption[] = [
  {
    id: 'lens-14',
    category: 'lens',
    label: '14mm Ultra-Wide',
    shortLabel: '14mm',
    subtitle: 'Expansive space, dramatic perspective',
    settingKey: 'lensMm',
    settingValue: 14,
    extraSettings: { lensType: 'spherical' },
    promptPhrase: '14mm ultra-wide cinema lens with expansive spatial depth and dramatic perspective',
    visualKey: 'fov-14',
  },
  {
    id: 'lens-24',
    category: 'lens',
    label: '24mm Wide',
    shortLabel: '24mm',
    subtitle: 'Establishing scenes, dynamic movement',
    settingKey: 'lensMm',
    settingValue: 24,
    extraSettings: { lensType: 'spherical' },
    promptPhrase: '24mm wide-angle cinema lens capturing environment and subject together',
    visualKey: 'fov-24',
  },
  {
    id: 'lens-35',
    category: 'lens',
    label: '35mm Classic',
    shortLabel: '35mm',
    subtitle: 'Natural narrative cinema standard',
    settingKey: 'lensMm',
    settingValue: 35,
    extraSettings: { lensType: 'spherical' },
    promptPhrase: '35mm classic cinema prime lens with natural documentary perspective',
    visualKey: 'fov-35',
  },
  {
    id: 'lens-50',
    category: 'lens',
    label: '50mm Standard',
    shortLabel: '50mm',
    subtitle: 'Human-eye view, balanced framing',
    settingKey: 'lensMm',
    settingValue: 50,
    extraSettings: { lensType: 'spherical' },
    promptPhrase: '50mm standard prime lens with natural human-eye perspective',
    visualKey: 'fov-50',
  },
  {
    id: 'lens-85',
    category: 'lens',
    label: '85mm Portrait',
    shortLabel: '85mm',
    subtitle: 'Flattering compression, soft background',
    settingKey: 'lensMm',
    settingValue: 85,
    extraSettings: { lensType: 'spherical' },
    promptPhrase: '85mm portrait telephoto prime lens with flattering facial compression and soft background falloff',
    visualKey: 'fov-85',
  },
  {
    id: 'lens-135',
    category: 'lens',
    label: '135mm Telephoto',
    shortLabel: '135mm',
    subtitle: 'Tight compression, creamy bokeh',
    settingKey: 'lensMm',
    settingValue: 135,
    extraSettings: { lensType: 'spherical' },
    promptPhrase: '135mm telephoto cinema lens with strong background compression and creamy bokeh',
    visualKey: 'fov-135',
  },
  {
    id: 'lens-anamorphic',
    category: 'lens',
    label: '40mm Anamorphic',
    shortLabel: '40mm Ana',
    subtitle: 'Widescreen flare, oval bokeh',
    settingKey: 'lensMm',
    settingValue: 40,
    extraSettings: { lensType: 'anamorphic' },
    promptPhrase: '40mm anamorphic cinema lens with subtle horizontal streak flares, oval bokeh, and widescreen character',
    visualKey: 'fov-ana',
  },
  {
    id: 'lens-macro',
    category: 'lens',
    label: '100mm Macro',
    shortLabel: '100mm Macro',
    subtitle: 'Micro texture, razor-thin focus',
    settingKey: 'lensMm',
    settingValue: 100,
    extraSettings: { lensType: 'macro' },
    promptPhrase: '100mm macro cinema lens revealing fine micro textures with razor-thin depth of field',
    visualKey: 'fov-macro',
  },
];

export const CINEMA_SHOT_PRESETS: CinemaPresetOption[] = [
  {
    id: 'shot-ecu',
    category: 'shotSize',
    label: 'Extreme Close-Up',
    shortLabel: 'ECU',
    subtitle: 'Eyes, hands, or fine detail',
    settingKey: 'shotSize',
    settingValue: 'ECU',
    promptPhrase: 'extreme close-up (ECU) framing',
    visualKey: 'shot-ecu',
  },
  {
    id: 'shot-cu',
    category: 'shotSize',
    label: 'Close-Up',
    shortLabel: 'CU',
    subtitle: 'Head & shoulders, emotional focus',
    settingKey: 'shotSize',
    settingValue: 'CU',
    promptPhrase: 'intimate close-up (CU) framing',
    visualKey: 'shot-cu',
  },
  {
    id: 'shot-mcu',
    category: 'shotSize',
    label: 'Medium Close-Up',
    shortLabel: 'MCU',
    subtitle: 'Chest up, classic dialogue shot',
    settingKey: 'shotSize',
    settingValue: 'MCU',
    promptPhrase: 'medium close-up (MCU) chest-up framing',
    visualKey: 'shot-mcu',
  },
  {
    id: 'shot-ms',
    category: 'shotSize',
    label: 'Medium Shot',
    shortLabel: 'MS',
    subtitle: 'Waist up, body language & space',
    settingKey: 'shotSize',
    settingValue: 'MS',
    promptPhrase: 'medium shot (MS) waist-up framing',
    visualKey: 'shot-ms',
  },
  {
    id: 'shot-ws',
    category: 'shotSize',
    label: 'Wide Shot',
    shortLabel: 'WS',
    subtitle: 'Full body & surrounding set',
    settingKey: 'shotSize',
    settingValue: 'WS',
    promptPhrase: 'wide shot (WS) showing full subject and surrounding environment',
    visualKey: 'shot-ws',
  },
  {
    id: 'shot-ews',
    category: 'shotSize',
    label: 'Extreme Wide',
    shortLabel: 'EWS',
    subtitle: 'Epic scale & establishing world',
    settingKey: 'shotSize',
    settingValue: 'EWS',
    promptPhrase: 'extreme wide establishing shot (EWS) emphasizing epic scale and environment',
    visualKey: 'shot-ews',
  },
];

export const CINEMA_MOVE_PRESETS: CinemaPresetOption[] = [
  {
    id: 'move-static',
    category: 'cameraMove',
    label: 'Static / Locked',
    shortLabel: 'Static',
    subtitle: 'Tripod locked-off stability',
    settingKey: 'cameraMove',
    settingValue: 'static',
    promptPhrase: 'locked-off static tripod camera',
    visualKey: 'move-static',
  },
  {
    id: 'move-dolly-in',
    category: 'cameraMove',
    label: 'Slow Dolly In',
    shortLabel: 'Dolly In',
    subtitle: 'Smooth push toward subject',
    settingKey: 'cameraMove',
    settingValue: 'dolly-in',
    promptPhrase: 'smooth slow dolly-in pushing gently toward the subject',
    visualKey: 'move-dolly-in',
  },
  {
    id: 'move-dolly-out',
    category: 'cameraMove',
    label: 'Slow Dolly Out',
    shortLabel: 'Dolly Out',
    subtitle: 'Pull back to reveal scene',
    settingKey: 'cameraMove',
    settingValue: 'dolly-out',
    promptPhrase: 'smooth slow dolly-out pulling back to reveal the environment',
    visualKey: 'move-dolly-out',
  },
  {
    id: 'move-orbit',
    category: 'cameraMove',
    label: 'Orbit / Arc',
    shortLabel: 'Orbit',
    subtitle: 'Cinematic semicircular glide',
    settingKey: 'cameraMove',
    settingValue: 'orbit',
    promptPhrase: 'smooth cinematic camera orbit arcing around the subject',
    visualKey: 'move-orbit',
  },
  {
    id: 'move-track',
    category: 'cameraMove',
    label: 'Lateral Tracking',
    shortLabel: 'Track',
    subtitle: 'Sideways glide following action',
    settingKey: 'cameraMove',
    settingValue: 'tracking',
    promptPhrase: 'steady lateral tracking shot gliding alongside the subject',
    visualKey: 'move-track',
  },
  {
    id: 'move-handheld',
    category: 'cameraMove',
    label: 'Organic Handheld',
    shortLabel: 'Handheld',
    subtitle: 'Subtle human breathing motion',
    settingKey: 'cameraMove',
    settingValue: 'handheld',
    promptPhrase: 'subtle organic handheld camera movement with natural micro-breath',
    visualKey: 'move-handheld',
  },
  {
    id: 'move-crane-up',
    category: 'cameraMove',
    label: 'Crane / Jib Up',
    shortLabel: 'Crane Up',
    subtitle: 'Rising reveal over scene',
    settingKey: 'cameraMove',
    settingValue: 'crane-up',
    promptPhrase: 'sweeping crane-up camera rise revealing the wider landscape',
    visualKey: 'move-crane-up',
  },
  {
    id: 'move-low-angle',
    category: 'cameraMove',
    label: 'Hero Low Angle',
    shortLabel: 'Low Angle',
    subtitle: 'Upward tilt for presence',
    settingKey: 'cameraMove',
    settingValue: 'low-angle',
    promptPhrase: 'low-angle hero camera perspective looking slightly upward',
    visualKey: 'move-low-angle',
  },
];

export const CINEMA_APERTURE_PRESETS: CinemaPresetOption[] = [
  {
    id: 'ap-14',
    category: 'aperture',
    label: 'f/1.4 Ultra-Shallow',
    shortLabel: 'f/1.4',
    subtitle: 'Dreamy bokeh, razor-thin focus',
    settingKey: 'aperture',
    settingValue: 'f/1.4',
    promptPhrase: 'wide-open f/1.4 aperture with razor-thin depth of field and rich bokeh',
    visualKey: 'ap-14',
  },
  {
    id: 'ap-28',
    category: 'aperture',
    label: 'f/2.8 Cinematic',
    shortLabel: 'f/2.8',
    subtitle: 'Clean subject separation',
    settingKey: 'aperture',
    settingValue: 'f/2.8',
    promptPhrase: 'f/2.8 cinema aperture with natural subject separation',
    visualKey: 'ap-28',
  },
  {
    id: 'ap-56',
    category: 'aperture',
    label: 'f/5.6 Balanced',
    shortLabel: 'f/5.6',
    subtitle: 'Mid-depth clarity across group',
    settingKey: 'aperture',
    settingValue: 'f/5.6',
    promptPhrase: 'f/5.6 balanced depth of field keeping subject and mid-ground crisp',
    visualKey: 'ap-56',
  },
  {
    id: 'ap-11',
    category: 'aperture',
    label: 'f/11 Deep Focus',
    shortLabel: 'f/11',
    subtitle: 'Foreground to horizon sharp',
    settingKey: 'aperture',
    settingValue: 'f/11',
    promptPhrase: 'f/11 deep focus keeping foreground and distant background sharp',
    visualKey: 'ap-11',
  },
];

export const CINEMA_LIGHTING_PRESETS: CinemaPresetOption[] = [
  {
    id: 'light-golden',
    category: 'lighting',
    label: 'Golden Hour',
    shortLabel: 'Golden Hour',
    subtitle: 'Warm low sun, long rim shadows',
    settingKey: 'lighting',
    settingValue: 'golden-hour',
    promptPhrase: 'warm golden hour sunlight with low directional rim glow and soft long shadows',
    visualKey: 'light-golden',
  },
  {
    id: 'light-rembrandt',
    category: 'lighting',
    label: 'Rembrandt / Noir',
    shortLabel: 'Chiaroscuro',
    subtitle: '45° key light, sculpted shadows',
    settingKey: 'lighting',
    settingValue: 'rembrandt',
    promptPhrase: 'dramatic Rembrandt chiaroscuro 45-degree key lighting with deep sculpted shadows',
    visualKey: 'light-rembrandt',
  },
  {
    id: 'light-neon',
    category: 'lighting',
    label: 'Neon Practical',
    shortLabel: 'Neon',
    subtitle: 'Cyan & magenta night reflections',
    settingKey: 'lighting',
    settingValue: 'neon-practical',
    promptPhrase: 'moody nocturnal neon practical lighting with teal and magenta rim reflections',
    visualKey: 'light-neon',
  },
  {
    id: 'light-overcast',
    category: 'lighting',
    label: 'Soft Overcast',
    shortLabel: 'Soft Diffused',
    subtitle: 'Even natural softbox skin tones',
    settingKey: 'lighting',
    settingValue: 'soft-overcast',
    promptPhrase: 'soft diffused overcast daylight with gentle shadow transitions and natural skin tones',
    visualKey: 'light-overcast',
  },
  {
    id: 'light-backlit',
    category: 'lighting',
    label: 'Backlit Haze',
    shortLabel: 'Backlit',
    subtitle: 'Volumetric rim light & atmosphere',
    settingKey: 'lighting',
    settingValue: 'backlit-haze',
    promptPhrase: 'atmospheric backlit rim lighting cutting through subtle volumetric haze',
    visualKey: 'light-backlit',
  },
  {
    id: 'light-35mm',
    category: 'lighting',
    label: '35mm Kodak Film',
    shortLabel: '35mm Film',
    subtitle: 'Organic grain & subtle halation',
    settingKey: 'filmLook',
    settingValue: 'kodak-35mm',
    promptPhrase: 'authentic 35mm Kodak cinema film texture with fine organic grain and subtle highlight halation',
    visualKey: 'light-35mm',
  },
];

export const ALL_CINEMA_PRESETS: CinemaPresetOption[] = [
  ...CINEMA_LENS_PRESETS,
  ...CINEMA_SHOT_PRESETS,
  ...CINEMA_MOVE_PRESETS,
  ...CINEMA_APERTURE_PRESETS,
  ...CINEMA_LIGHTING_PRESETS,
];

export const CINEMA_BUNDLES: CinemaBundle[] = [
  {
    id: 'bundle-portrait',
    name: 'Cinema Portrait',
    tagline: '85mm · CU · f/1.4 · Dolly In · Golden Hour',
    settings: { lensMm: 85, lensType: 'spherical', shotSize: 'CU', aperture: 'f/1.4', cameraMove: 'dolly-in', lighting: 'golden-hour' },
  },
  {
    id: 'bundle-anamorphic',
    name: 'Anamorphic Hero',
    tagline: '40mm Ana · MS · f/2.8 · Orbit · Backlit',
    settings: { lensMm: 40, lensType: 'anamorphic', shotSize: 'MS', aperture: 'f/2.8', cameraMove: 'orbit', lighting: 'backlit-haze' },
  },
  {
    id: 'bundle-doc',
    name: 'Intimate Handheld',
    tagline: '35mm · MCU · f/2.8 · Handheld · 35mm Film',
    settings: { lensMm: 35, lensType: 'spherical', shotSize: 'MCU', aperture: 'f/2.8', cameraMove: 'handheld', filmLook: 'kodak-35mm' },
  },
  {
    id: 'bundle-epic',
    name: 'Epic Reveal',
    tagline: '24mm · EWS · f/5.6 · Crane Up · Golden Hour',
    settings: { lensMm: 24, lensType: 'spherical', shotSize: 'EWS', aperture: 'f/5.6', cameraMove: 'crane-up', lighting: 'golden-hour' },
  },
];

const CINEMA_KEYS = new Set(['lensMm', 'lensType', 'shotSize', 'cameraMove', 'aperture', 'lighting', 'filmLook']);

function matchLensPreset(settings: CinemaSettings): CinemaPresetOption | undefined {
  const mm = Number(settings.lensMm);
  if (!Number.isFinite(mm)) return undefined;
  const lensType = String(settings.lensType || '').toLowerCase();
  if (lensType === 'anamorphic') return CINEMA_LENS_PRESETS.find((p) => p.id === 'lens-anamorphic');
  if (lensType === 'macro') return CINEMA_LENS_PRESETS.find((p) => p.id === 'lens-macro');
  return CINEMA_LENS_PRESETS.find((p) => p.settingValue === mm && p.extraSettings?.lensType === 'spherical');
}

/**
 * Converts Shooting Mode settings into clean natural-language cinematography lines
 * while keeping any unknown custom key:value pairs intact.
 */
export function formatCinemaTechnicalPrompt(settings: CinemaSettings): {
  lookLine: string | null;
  cameraLine: string | null;
  customTechLine: string | null;
} {
  const lookPhrases: string[] = [];
  const cameraPhrases: string[] = [];
  const customLook: string[] = [];
  const customTech: string[] = [];

  const shotPreset = CINEMA_SHOT_PRESETS.find((p) => p.settingValue === settings.shotSize);
  if (shotPreset) cameraPhrases.push(shotPreset.promptPhrase);
  else if (settings.shotSize) cameraPhrases.push(`${settings.shotSize} framing`);

  const lensPreset = matchLensPreset(settings);
  if (lensPreset) {
    cameraPhrases.push(`shot on ${lensPreset.promptPhrase}`);
  } else if (settings.lensMm !== undefined && settings.lensMm !== '') {
    const typePrefix = settings.lensType && settings.lensType !== 'spherical' ? `${settings.lensType} ` : '';
    cameraPhrases.push(`shot on ${settings.lensMm}mm ${typePrefix}cinema lens`);
  }

  const apPreset = CINEMA_APERTURE_PRESETS.find((p) => p.settingValue === settings.aperture);
  if (apPreset) cameraPhrases.push(`at ${apPreset.promptPhrase}`);
  else if (settings.aperture) cameraPhrases.push(`at ${settings.aperture} aperture`);

  const movePreset = CINEMA_MOVE_PRESETS.find((p) => p.settingValue === settings.cameraMove);
  if (movePreset) cameraPhrases.push(movePreset.promptPhrase);
  else if (settings.cameraMove) cameraPhrases.push(`camera movement: ${settings.cameraMove}`);

  const lightPreset = CINEMA_LIGHTING_PRESETS.find(
    (p) => p.settingKey === 'lighting' && p.settingValue === settings.lighting,
  );
  if (lightPreset) lookPhrases.push(lightPreset.promptPhrase);
  else if (settings.lighting) customLook.push(`lighting: ${settings.lighting}`);

  const filmPreset = CINEMA_LIGHTING_PRESETS.find(
    (p) => p.settingKey === 'filmLook' && p.settingValue === settings.filmLook,
  );
  if (filmPreset) lookPhrases.push(filmPreset.promptPhrase);
  else if (settings.filmLook) customLook.push(`filmLook: ${settings.filmLook}`);

  for (const [k, v] of Object.entries(settings)) {
    if (CINEMA_KEYS.has(k) || v === '' || v === undefined) continue;
    if (/look|style|color|temp/i.test(k)) customLook.push(`${k}: ${v}`);
    else customTech.push(`${k}: ${v}`);
  }

  const allLook = [...lookPhrases, ...customLook];
  return {
    lookLine: allLook.length ? `Look & Lighting: ${allLook.join('; ')}.` : null,
    cameraLine: cameraPhrases.length ? `Cinematography: ${cameraPhrases.join(', ')}.` : null,
    customTechLine: customTech.length ? `Technical: ${customTech.join(', ')}.` : null,
  };
}

export interface ActiveCinemaBadge {
  key: string;
  label: string;
  category: CinemaCategory;
}

export function summarizeCinemaSettings(settings: CinemaSettings): ActiveCinemaBadge[] {
  const badges: ActiveCinemaBadge[] = [];
  const lens = matchLensPreset(settings);
  if (lens) badges.push({ key: 'lensMm', label: lens.shortLabel, category: 'lens' });
  else if (settings.lensMm) badges.push({ key: 'lensMm', label: `${settings.lensMm}mm`, category: 'lens' });

  const shot = CINEMA_SHOT_PRESETS.find((p) => p.settingValue === settings.shotSize);
  if (shot) badges.push({ key: 'shotSize', label: shot.shortLabel, category: 'shotSize' });

  const ap = CINEMA_APERTURE_PRESETS.find((p) => p.settingValue === settings.aperture);
  if (ap) badges.push({ key: 'aperture', label: ap.shortLabel, category: 'aperture' });

  const move = CINEMA_MOVE_PRESETS.find((p) => p.settingValue === settings.cameraMove);
  if (move) badges.push({ key: 'cameraMove', label: move.shortLabel, category: 'cameraMove' });

  const light = CINEMA_LIGHTING_PRESETS.find((p) => p.settingKey === 'lighting' && p.settingValue === settings.lighting);
  if (light) badges.push({ key: 'lighting', label: light.shortLabel, category: 'lighting' });

  const film = CINEMA_LIGHTING_PRESETS.find((p) => p.settingKey === 'filmLook' && p.settingValue === settings.filmLook);
  if (film) badges.push({ key: 'filmLook', label: film.shortLabel, category: 'lighting' });

  return badges;
}
