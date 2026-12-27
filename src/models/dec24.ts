// 2026-12-24 Kie API catalog batch: 23 verified endpoints.
// Preserves all existing user model preferences and never guesses unlisted prices.
import type { AIModel, ModelParamConfig } from '../types';

const select = (name: string, key: string, values: string[], defaultValue = values[0]): ModelParamConfig => ({
  name,
  key,
  type: 'select',
  options: values.map((value) => ({ label: value, value })),
  defaultValue,
});
const number = (name: string, key: string, min: number, max: number, defaultValue: number | '' = '', step = 1): ModelParamConfig => ({
  name,
  key,
  type: 'number',
  min,
  max,
  step,
  defaultValue,
});
const text = (name: string, key: string, defaultValue = ''): ModelParamConfig => ({
  name,
  key,
  type: 'text',
  defaultValue,
});
const toggle = (name: string, key: string, defaultValue = false): ModelParamConfig => ({
  name,
  key,
  type: 'boolean',
  defaultValue,
});
const file = (name: string, key: string, kind: string, maxFiles?: number): ModelParamConfig => ({
  name,
  key,
  type: 'file',
  accept: kind + '/*',
  multiple: !!maxFiles,
  maxFiles,
  defaultValue: maxFiles ? [] : '',
});
const imageSingle = (imageInputKey = 'image_url') => ({
  supportsImageUpload: true,
  requiresImageInput: true,
  imageInputKey,
  imageInputMode: 'single' as const,
});
const imageArray = (imageInputKey = 'image_urls') => ({
  supportsImageUpload: true,
  requiresImageInput: true,
  imageInputKey,
  imageInputMode: 'array' as const,
});

const verified = 'Kie catalog pricing, 2026-12-23';
const seedanceRatios = ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'];
const seedreamRatios = ['1:1', '4:3', '3:4', '16:9', '9:16', '2:3', '3:2', '21:9'];
const audioFormats = select('Output format', 'output_format', ['mp3', 'wav'], 'mp3');
const dubLanguages = [
  'English', 'Thai', 'Chinese', 'Japanese', 'Korean', 'Spanish', 'French', 'German',
  'Italian', 'Portuguese', 'Russian', 'Arabic', 'Hindi', 'Indonesian', 'Vietnamese',
];
const elevenVoices = [
  'EXAVITQu4vr4xnSDxMaL',
  'TX3LPaxmHKxFdv7VOQHJ',
  'cgSgspJ2msm6clMCkdW9',
  'nPczCjzI2devNBz1zQrb',
];

const seedanceMultimodalParams = (resolutions: string[], defaultRes: string, maxDuration = 30): ModelParamConfig[] => [
  select('Resolution', 'resolution', resolutions, defaultRes),
  select('Aspect ratio', 'aspect_ratio', seedanceRatios, '16:9'),
  number('Duration (-1 for auto)', 'duration', -1, maxDuration, 5),
  toggle('Generate audio', 'generate_audio', true),
  file('First frame', 'first_frame_url', 'image'),
  file('Last frame', 'last_frame_url', 'image'),
  file('Reference images', 'reference_image_urls', 'image', 30),
  file('Reference videos', 'reference_video_urls', 'video', 10),
  file('Reference audio', 'reference_audio_urls', 'audio', 10),
];

const elevenCommonParams: ModelParamConfig[] = [
  text('Voice ID', 'voice', elevenVoices[0]),
  number('Stability', 'stability', 0, 1, 0.5, 0.05),
  number('Speed', 'speed', 0.5, 2, 1, 0.05),
  text('Language code (optional)', 'language_code', ''),
];

export const dec24Models: AIModel[] = [
  // --- ByteDance Seed Audio 1.5 Suite (4 endpoints) ---
  {
    id: 'bytedance/seed-audio-1-5-audio-separation',
    name: 'Seed Audio 1.5 Audio Separation',
    provider: 'ByteDance',
    familyId: 'seed-audio-1-5',
    familyName: 'Seed Audio 1.5',
    modeName: 'Audio Separation',
    category: 'text-to-audio',
    params: [file('Source audio (MP3/WAV, 2–360s, max 90MB)', 'audio_url', 'audio'), audioFormats],
    creditEstimator: { label: verified + ' (9 cr/min summed across output tracks)' },
    description: 'Separates an audio mix into clean stems (dialogue, BGM, SFX, or speakers). Billed 9 credits/min summed across all output tracks.',
  },
  {
    id: 'bytedance/seed-audio-1-5-text-to-audio',
    name: 'Seed Audio 1.5 Text to Audio',
    provider: 'ByteDance',
    familyId: 'seed-audio-1-5',
    familyName: 'Seed Audio 1.5',
    modeName: 'Text to Audio',
    category: 'text-to-audio',
    params: [
      file('Reference audio (up to 6, 2–30s each)', 'reference_audio_urls', 'audio', 6),
      file('Reference image (optional)', 'reference_image_url', 'image'),
      audioFormats,
    ],
    creditEstimator: { label: verified + ' (0.45 cr/s actual output audio)' },
    description: 'Generates a mixed soundtrack with dialogue. Include exact spoken lines in double quotes (up to 10,000 chars). Billed 0.45 credits/s on actual output length.',
  },
  {
    id: 'bytedance/seed-audio-1-5-video-dubbing',
    name: 'Seed Audio 1.5 Video Dubbing',
    provider: 'ByteDance',
    familyId: 'seed-audio-1-5',
    familyName: 'Seed Audio 1.5',
    modeName: 'Video Dubbing',
    category: 'text-to-audio',
    supportsVideoUpload: true,
    requiresVideoInput: true,
    videoInputKey: 'video_url',
    videoInputMode: 'single',
    allowsPromptlessGeneration: true,
    params: [select('Target language', 'target_language', dubLanguages, 'English'), audioFormats],
    creditEstimator: { label: verified, sourceVideoDurationOnly: true, creditsPerSecond: 1.8 },
    description: 'Translates and re-voices video into 30+ languages while preserving speaker timbre. Billed 1.8 credits/s matching video length.',
  },
  {
    id: 'bytedance/seed-audio-1-5-video-to-audio',
    name: 'Seed Audio 1.5 Video to Audio',
    provider: 'ByteDance',
    familyId: 'seed-audio-1-5',
    familyName: 'Seed Audio 1.5',
    modeName: 'Video to Audio',
    category: 'text-to-audio',
    supportsVideoUpload: true,
    requiresVideoInput: true,
    videoInputKey: 'video_url',
    videoInputMode: 'single',
    params: [file('Reference audio (optional, up to 6)', 'reference_audio_urls', 'audio', 6), audioFormats],
    creditEstimator: { label: verified, sourceVideoDurationOnly: true, creditsPerSecond: 2.7 },
    description: 'Generates a mixed soundtrack for a video. Include exact spoken lines in double quotes. Billed 2.7 credits/s matching video length.',
  },

  // --- ByteDance Seedance Series (4 endpoints) ---
  {
    id: 'bytedance/seedance-2-6',
    name: 'Seedance 2.6',
    provider: 'ByteDance',
    familyId: 'seedance-2-6',
    familyName: 'Seedance 2.6',
    category: 'text-to-video',
    supportsImageUpload: true,
    imageInputKey: 'first_frame_url',
    imageInputMode: 'single',
    supportsVideoUpload: true,
    videoInputKey: 'reference_video_urls',
    videoInputMode: 'array',
    params: seedanceMultimodalParams(['720p', '1080p', '4k'], '720p', 30),
    creditEstimator: {
      label: verified,
      creditsPerSecondByResolution: { '720p': 66.5, '1080p': 167.5, '4k': 267 },
      creditsPerSecondByResolutionWithVideoInput: { '720p': 40.5, '1080p': 100.5, '4k': 165.5 },
      sourceVideoParamKeys: ['reference_video_urls'],
      billsSourceVideoDuration: true,
    },
    description: 'Flagship multimodal T2V/I2V/V2V up to 4K and 30s with native audio. With video input: rate × (uploaded + output duration).',
  },
  {
    id: 'bytedance/seedance-2-6-flash',
    name: 'Seedance 2.6 Flash',
    provider: 'ByteDance',
    familyId: 'seedance-2-6',
    familyName: 'Seedance 2.6',
    modeName: 'Flash',
    category: 'text-to-video',
    supportsImageUpload: true,
    imageInputKey: 'first_frame_url',
    imageInputMode: 'single',
    supportsVideoUpload: true,
    videoInputKey: 'reference_video_urls',
    videoInputMode: 'array',
    params: seedanceMultimodalParams(['720p', '1080p'], '720p', 30),
    creditEstimator: {
      label: verified,
      creditsPerSecondByResolution: { '720p': 27.5, '1080p': 56.5 },
      creditsPerSecondByResolutionWithVideoInput: { '720p': 16.5, '1080p': 34 },
      sourceVideoParamKeys: ['reference_video_urls'],
      billsSourceVideoDuration: true,
    },
    description: 'Fast multimodal T2V/I2V/V2V at 720p/1080p. With video input: rate × (uploaded + output duration).',
  },
  {
    id: 'bytedance/seedance-2-fast',
    name: 'Seedance 2.0 Fast',
    provider: 'ByteDance',
    familyId: 'seedance-2-0',
    familyName: 'Seedance 2.0',
    modeName: 'Fast',
    category: 'text-to-video',
    supportsImageUpload: true,
    imageInputKey: 'first_frame_url',
    imageInputMode: 'single',
    supportsVideoUpload: true,
    videoInputKey: 'reference_video_urls',
    videoInputMode: 'array',
    params: seedanceMultimodalParams(['480p', '720p'], '720p', 15),
    creditEstimator: {
      label: verified,
      creditsPerSecondByResolution: { '480p': 11.7, '720p': 24.8 },
      creditsPerSecondByResolutionWithVideoInput: { '480p': 6.8, '720p': 15 },
      sourceVideoParamKeys: ['reference_video_urls'],
      billsSourceVideoDuration: true,
    },
    description: 'Low-cost fast T2V/I2V/V2V at 480p/720p. With video input: rate × (uploaded + output duration).',
  },
  {
    id: 'bytedance/v1-pro-fast-image-to-video',
    name: 'Seedance 1.0 Pro-Fast I2V',
    provider: 'ByteDance',
    familyId: 'seedance-1-0',
    familyName: 'Seedance 1.0',
    modeName: 'Pro-Fast I2V',
    category: 'image-to-video',
    ...imageSingle('image_url'),
    params: [
      select('Resolution', 'resolution', ['720p', '1080p'], '720p'),
      select('Duration (s)', 'duration', ['5', '10'], '5'),
      toggle('NSFW checker', 'nsfw_checker', true),
    ],
    creditEstimator: {
      label: verified,
      creditsByParamCombo: {
        keys: ['resolution', 'duration'],
        values: { '720p|5': 16, '720p|10': 36, '1080p|5': 36, '1080p|10': 72 },
      },
    },
    description: 'Fast Image-to-Video at 720p (16/36 cr) or 1080p (36/72 cr) for 5s/10s.',
  },

  // --- ElevenLabs TTS / Dialogue Suite (4 endpoints) ---
  {
    id: 'elevenlabs/text-to-dialogue-v3',
    name: 'ElevenLabs Text to Dialogue V3',
    provider: 'ElevenLabs',
    familyId: 'elevenlabs-tts',
    familyName: 'ElevenLabs TTS',
    modeName: 'Dialogue V3',
    category: 'text-to-audio',
    params: [
      text('Default Voice ID', 'voice', elevenVoices[1]),
      number('Stability', 'stability', 0, 1, 0.5, 0.05),
      text('Dialogue JSON (optional override)', 'dialogue', ''),
    ],
    creditEstimator: { label: verified, creditsPerThousandCharacters: 14 },
    description: 'Multi-speaker dialogue with emotion tags (e.g. [laughs]). 14 credits per 1,000 characters.',
  },
  {
    id: 'elevenlabs/text-to-speech-multilingual-v2',
    name: 'ElevenLabs TTS Multilingual V2',
    provider: 'ElevenLabs',
    familyId: 'elevenlabs-tts',
    familyName: 'ElevenLabs TTS',
    modeName: 'Multilingual V2',
    category: 'text-to-audio',
    params: [
      ...elevenCommonParams,
      number('Similarity boost', 'similarity_boost', 0, 1, 0.75, 0.05),
      number('Style', 'style', 0, 1, 0, 0.05),
    ],
    creditEstimator: { label: verified + ' (1,000-char minimum, rounded up per 1,000 chars)' },
    description: 'Multilingual single-speaker TTS. 12 credits per 1,000 characters (1,000-char minimum, rounded up).',
  },
  {
    id: 'elevenlabs/text-to-speech-v4',
    name: 'ElevenLabs Eleven V4',
    provider: 'ElevenLabs',
    familyId: 'elevenlabs-tts',
    familyName: 'ElevenLabs TTS',
    modeName: 'Eleven V4',
    category: 'text-to-audio',
    params: elevenCommonParams,
    creditEstimator: { label: verified, creditsPerThousandCharacters: 11.2 },
    description: 'ElevenLabs Eleven v4 TTS billed by actual character count (11.2 credits / 1,000 chars).',
  },
  {
    id: 'elevenlabs/text-to-speech-v4-turbo',
    name: 'ElevenLabs Eleven V4 Turbo',
    provider: 'ElevenLabs',
    familyId: 'elevenlabs-tts',
    familyName: 'ElevenLabs TTS',
    modeName: 'Eleven V4 Turbo',
    category: 'text-to-audio',
    params: elevenCommonParams,
    creditEstimator: { label: verified, creditsPerThousandCharacters: 5.6 },
    description: 'Fast ElevenLabs Eleven v4 Turbo TTS billed by actual character count (5.6 credits / 1,000 chars).',
  },

  // --- Kling 4.5 Draft-to-Video & AI Avatar Lip Sync (3 endpoints) ---
  {
    id: 'kling-4.5-preview/draft-to-video',
    name: 'Kling 4.5 Preview Draft To Video',
    provider: 'Kling',
    familyId: 'kling-4.5-preview',
    familyName: 'Kling 4.5 Preview',
    modeName: 'Draft to 1080p',
    category: 'video-to-video',
    allowsPromptlessGeneration: true,
    params: [text('480p Draft task ID (required)', 'draft_task_id', '')],
    creditEstimator: { label: verified, creditsPerSecond: 44.2, inheritsSourceDraft: true },
    description: 'Converts a completed 480p Kling 4.5 draft task into 1080p final video (44.2 cr/s of source draft duration). Takes only draft_task_id.',
  },
  {
    id: 'kling/ai-avatar-pro',
    name: 'Kling AI Avatar Pro',
    provider: 'Kling',
    familyId: 'kling-ai-avatar',
    familyName: 'Kling AI Avatar',
    modeName: 'Pro (1080p)',
    category: 'image-to-video',
    ...imageSingle('image_url'),
    params: [file('Speech audio (max 100MB, up to 300s)', 'audio_url', 'audio')],
    creditEstimator: { label: verified, sourceAudioDurationOnly: true, creditsPerSecond: 20.2 },
    description: '1080p audio-synchronized talking portrait up to 300s (20.2 credits/s).',
  },
  {
    id: 'kling/ai-avatar-standard',
    name: 'Kling AI Avatar Standard',
    provider: 'Kling',
    familyId: 'kling-ai-avatar',
    familyName: 'Kling AI Avatar',
    modeName: 'Standard (720p)',
    category: 'image-to-video',
    ...imageSingle('image_url'),
    params: [file('Speech audio (max 100MB, up to 300s)', 'audio_url', 'audio')],
    creditEstimator: { label: verified, sourceAudioDurationOnly: true, creditsPerSecond: 10.1 },
    description: '720p audio-synchronized talking portrait up to 300s (10.1 credits/s).',
  },

  // --- Muse Video 2.0 (1 endpoint) ---
  {
    id: 'muse/video-2-0',
    name: 'Muse Video 2.0',
    provider: 'Meta',
    category: 'text-to-video',
    supportsImageUpload: true,
    imageInputKey: 'reference_image_urls',
    imageInputMode: 'array',
    supportsVideoUpload: true,
    videoInputKey: 'reference_video_urls',
    videoInputMode: 'array',
    params: [
      select('Resolution', 'resolution', ['720p'], '720p'),
      select('Aspect ratio', 'ratio', ['16:9', '9:16', '1:1', '4:3', '3:4'], '16:9'),
      number('Duration (s)', 'duration', 4, 30, 5),
      file('Reference images (@Image1)', 'reference_image_urls', 'image', 10),
      file('Reference videos (@Video1)', 'reference_video_urls', 'video', 5),
      file('Reference audio (@Audio1)', 'reference_audio_urls', 'audio', 5),
    ],
    creditEstimator: { label: verified, creditsPerSecond: 6 },
    description: '720p video generation (4–30s) with native sound and @Image1/@Video1/@Audio1 references (6 credits/s).',
  },

  // --- Nano Banana 3 Segment & OmniHuman 1.5 Utility Endpoints (3 endpoints) ---
  {
    id: 'nano-banana-3-segment',
    name: 'Nano Banana 3 Segment',
    provider: 'Google',
    familyId: 'nano-banana-3',
    familyName: 'Nano Banana 3',
    modeName: 'Segment',
    category: 'image-to-image',
    ...imageSingle('image_url'),
    allowsPromptlessGeneration: true,
    params: [
      text('Objects to extract (comma-separated)', 'objects', ''),
      file('Marked reference image (optional)', 'marked_image_url', 'image'),
      select('Resolution', 'resolution', ['1K', '2K', '4K', '8K'], '1K'),
    ],
    creditEstimator: { label: verified, outputImageUnitByResolution: { '1K': 4, '2K': 6, '4K': 9, '8K': 18 } },
    description: 'Extracts named or marked objects as transparent PNG layers. Billed per output object image (4/6/9/18 cr at 1K/2K/4K/8K).',
  },
  {
    id: 'omnihuman-1-5/human-identification',
    name: 'OmniHuman 1.5 Human Identification',
    provider: 'ByteDance',
    familyId: 'omnihuman-1-5-tools',
    familyName: 'OmniHuman 1.5 Tools',
    modeName: 'Human ID',
    category: 'image-to-image',
    ...imageSingle('image_url'),
    allowsPromptlessGeneration: true,
    params: [],
    description: 'Identifies human portraits or anthropomorphic subjects in an image. Catalog pricing is not listed.',
  },
  {
    id: 'omnihuman-1-5/subject-detection',
    name: 'OmniHuman 1.5 Subject Detection',
    provider: 'ByteDance',
    familyId: 'omnihuman-1-5-tools',
    familyName: 'OmniHuman 1.5 Tools',
    modeName: 'Subject Detection',
    category: 'image-to-image',
    ...imageSingle('image_url'),
    allowsPromptlessGeneration: true,
    params: [],
    description: 'Detects up to 5 subjects and returns alpha masks for OmniHuman 1.5 mask_url. Catalog pricing is not listed.',
  },

  // --- ByteDance Seedream 5 Flash & 5 Pro Layer Decomposition (4 endpoints) ---
  {
    id: 'seedream/5-flash-text-to-image',
    name: 'Seedream 5.0 Flash T2I',
    provider: 'ByteDance',
    familyId: 'seedream-5-flash',
    familyName: 'Seedream 5.0 Flash',
    modeName: 'Text to Image',
    category: 'text-to-image',
    params: [
      select('Size', 'size', ['1K', '2K'], '2K'),
      select('Aspect ratio', 'aspect_ratio', seedreamRatios, '1:1'),
    ],
    creditEstimator: { label: verified, baseCredits: 3.24 },
    description: 'Fast Seedream 5.0 Flash text-to-image. 1K and 2K are both 3.24 credits per image.',
  },
  {
    id: 'seedream/5-flash-image-to-image',
    name: 'Seedream 5.0 Flash I2I',
    provider: 'ByteDance',
    familyId: 'seedream-5-flash',
    familyName: 'Seedream 5.0 Flash',
    modeName: 'Image to Image',
    category: 'image-to-image',
    ...imageArray('image_urls'),
    params: [
      select('Size', 'size', ['1K', '2K'], '2K'),
      select('Aspect ratio', 'aspect_ratio', seedreamRatios, '1:1'),
      file('Additional reference images', 'image_urls', 'image', 10),
    ],
    creditEstimator: { label: verified, baseCredits: 3.24 },
    description: 'Fast Seedream 5.0 Flash image-to-image. 1K and 2K are both 3.24 credits per image.',
  },
  {
    id: 'seedream/5-flash-layer-decomposition',
    name: 'Seedream 5.0 Flash Layer Decomposition',
    provider: 'ByteDance',
    familyId: 'seedream-5-flash',
    familyName: 'Seedream 5.0 Flash',
    modeName: 'Layers',
    category: 'image-to-image',
    ...imageSingle('image_url'),
    allowsPromptlessGeneration: true,
    params: [select('Size', 'size', ['auto', '1K', '1.5K', '2K'], 'auto')],
    creditEstimator: {
      label: verified,
      outputImageUnitByResolution: { auto: 3.24, '1K': 3.24, '1.5K': 3.24, '2K': 3.24 },
    },
    description: 'Decomposes an image into RGBA layers (base + elements). 3.24 credits per returned layer image.',
  },
  {
    id: 'seedream/5-pro-layer-decomposition',
    name: 'Seedream 5 Pro Layer Decomposition',
    provider: 'ByteDance',
    familyId: 'seedream-5-pro',
    familyName: 'Seedream 5 Pro',
    modeName: 'Layers',
    category: 'image-to-image',
    ...imageSingle('image_url'),
    allowsPromptlessGeneration: true,
    params: [select('Size', 'size', ['auto', '1K', '1.5K', '2K'], 'auto')],
    creditEstimator: {
      label: verified,
      outputImageUnitByResolution: { '1K': 7, '1.5K': 7, '2K': 14 },
    },
    description: 'Pro image layer decomposition. 7 credits/layer at 1K/1.5K, 14 credits/layer at 2K.',
  },
];

export const dec24Sources: Record<string, string> = Object.fromEntries(
  dec24Models.map((m) => [m.id, `market/${m.id}`]),
);

const dec24Ids = new Set(dec24Models.map((m) => m.id));
export const isDec24Model = (id: string) => dec24Ids.has(id);

export function estimateDec24(
  model: AIModel,
  params: Record<string, any>,
  sourceVideoDurationSeconds?: number,
): number | null | undefined {
  if (!dec24Ids.has(model.id)) return undefined;

  // Unlisted catalog pricing: never guess!
  if (model.id === 'omnihuman-1-5/human-identification' || model.id === 'omnihuman-1-5/subject-detection') {
    return null;
  }

  // ElevenLabs Multilingual V2: 12 cr / 1000 chars, 1000-char minimum, rounded up to next 1000 chars
  if (model.id === 'elevenlabs/text-to-speech-multilingual-v2') {
    const rawText = String(params.prompt ?? params.__prompt ?? params.text ?? '');
    const chars = [...rawText].length;
    if (chars <= 0) return 12;
    return Math.max(1, Math.ceil(chars / 1000)) * 12;
  }

  // ElevenLabs V3 Dialogue / V4 / V4 Turbo: billed on actual character count
  if (
    model.id === 'elevenlabs/text-to-dialogue-v3' ||
    model.id === 'elevenlabs/text-to-speech-v4' ||
    model.id === 'elevenlabs/text-to-speech-v4-turbo'
  ) {
    const rate =
      model.id === 'elevenlabs/text-to-dialogue-v3' ? 14 : model.id === 'elevenlabs/text-to-speech-v4' ? 11.2 : 5.6;
    let charCount = 0;
    if (model.id === 'elevenlabs/text-to-dialogue-v3' && params.dialogue) {
      let turns = params.dialogue;
      if (typeof turns === 'string' && turns.trim().startsWith('[')) {
        try { turns = JSON.parse(turns); } catch { turns = null; }
      }
      if (Array.isArray(turns)) {
        charCount = turns.reduce((sum, item) => sum + [...String(item?.text ?? '')].length, 0);
      }
    }
    if (charCount <= 0) {
      const rawText = String(params.prompt ?? params.__prompt ?? params.text ?? '');
      charCount = [...rawText].length;
    }
    if (charCount <= 0) return null;
    return Number(((charCount / 1000) * rate).toFixed(4));
  }

  // Seed Audio 1.5 Video Dubbing (1.8 cr/s) & Video to Audio (2.7 cr/s)
  if (model.id === 'bytedance/seed-audio-1-5-video-dubbing' || model.id === 'bytedance/seed-audio-1-5-video-to-audio') {
    const dur = Number(sourceVideoDurationSeconds ?? params.__sourceDuration);
    if (!Number.isFinite(dur) || dur <= 0) return null;
    const rate = model.id.endsWith('dubbing') ? 1.8 : 2.7;
    return Number((dur * rate).toFixed(2));
  }

  // Seed Audio 1.5 Separation & Text-to-Audio depend on actual output length/track count
  if (model.id === 'bytedance/seed-audio-1-5-audio-separation' || model.id === 'bytedance/seed-audio-1-5-text-to-audio') {
    return null;
  }

  // Nano Banana 3 Segment: objects count × per-resolution unit price (when objects provided)
  if (model.id === 'nano-banana-3-segment') {
    const rates: Record<string, number> = { '1K': 4, '2K': 6, '4K': 9, '8K': 18 };
    const unit = rates[params.resolution ?? '1K'];
    const raw = params.objects;
    const count = Array.isArray(raw)
      ? raw.filter(Boolean).length
      : typeof raw === 'string'
        ? raw.split(/[,\n]/).map((s) => s.trim()).filter(Boolean).length
        : 0;
    if (!unit || count <= 0) return null;
    return Number((unit * count).toFixed(2));
  }

  // Muse Video 2.0: 6 cr/s at 720p (4..30s)
  if (model.id === 'muse/video-2-0') {
    const dur = Number(params.duration ?? 5);
    if (!Number.isFinite(dur) || dur < 4 || dur > 30) return null;
    return Number((dur * 6).toFixed(2));
  }

  // Delegate remaining dec24 models (Seedance 2.6/Flash/2-Fast/V1-Pro-Fast, Kling Avatar/Draft, Seedream 5 Flash/Pro) to standard creditEstimator
  return undefined;
}

export function validateDec24Input(
  selectedModel: AIModel,
  inputPayload: Record<string, any>,
  settings: Record<string, any>,
) {
  const id = selectedModel.id;
  if (!dec24Ids.has(id)) return;

  // Strip empty strings and empty arrays on optional fields to prevent Kie 422 validation errors.
  for (const [k, v] of Object.entries(inputPayload)) {
    if (v === '' && k !== 'prompt' && k !== 'text') delete inputPayload[k];
    if (Array.isArray(v) && v.length === 0) delete inputPayload[k];
  }

  if (id === 'bytedance/seedance-2-6' || id === 'bytedance/seedance-2-6-flash' || id === 'bytedance/seedance-2-fast') {
    const maxDur = id === 'bytedance/seedance-2-fast' ? 15 : 30;
    if (inputPayload.duration != null) {
      const dur = Number(inputPayload.duration);
      if (dur !== -1 && (!Number.isInteger(dur) || dur < 4 || dur > maxDur)) {
        throw new Error(`Duration must be -1 (auto) or an integer between 4 and ${maxDur} seconds.`);
      }
      inputPayload.duration = dur;
    }
    const hasMedia =
      Boolean(inputPayload.first_frame_url) ||
      Boolean(inputPayload.last_frame_url) ||
      Boolean(inputPayload.reference_image_urls?.length) ||
      Boolean(inputPayload.reference_video_urls?.length) ||
      Boolean(inputPayload.reference_audio_urls?.length);
    if (!hasMedia && !inputPayload.prompt?.trim()) {
      throw new Error('Enter a prompt or provide frames/reference media.');
    }
  }
  if (id === 'bytedance/v1-pro-fast-image-to-video') {
    if (!inputPayload.image_url) throw new Error('Seedance 1.0 Pro-Fast I2V requires a source image.');
    if (!['720p', '1080p'].includes(String(inputPayload.resolution || '720p'))) {
      throw new Error('Resolution must be 720p or 1080p.');
    }
    if (!['5', '10'].includes(String(inputPayload.duration || '5'))) {
      throw new Error('Duration must be 5 or 10 seconds.');
    }
    inputPayload.duration = String(inputPayload.duration || '5');
  }
  if (id === 'muse/video-2-0') {
    const dur = Number(inputPayload.duration ?? 5);
    if (!Number.isInteger(dur) || dur < 4 || dur > 30) {
      throw new Error('Muse Video 2.0 duration must be an integer between 4 and 30 seconds.');
    }
    inputPayload.duration = dur;
    const hasRef =
      Boolean(inputPayload.reference_image_urls?.length) ||
      Boolean(inputPayload.reference_video_urls?.length) ||
      Boolean(inputPayload.reference_audio_urls?.length);
    if (!hasRef && !inputPayload.prompt?.trim()) {
      throw new Error('Muse Video 2.0 requires a prompt or reference media.');
    }
  }
  if (id === 'seedream/5-flash-text-to-image') {
    if (!inputPayload.prompt?.trim()) throw new Error('Seedream 5.0 Flash T2I requires a prompt.');
  }
  if (id === 'seedream/5-flash-image-to-image') {
    if (!Array.isArray(inputPayload.image_urls) || !inputPayload.image_urls.length) {
      throw new Error('Seedream 5.0 Flash I2I requires at least one reference image.');
    }
    if (!inputPayload.prompt?.trim()) throw new Error('Seedream 5.0 Flash I2I requires a prompt.');
  }
  if (id === 'seedream/5-flash-layer-decomposition' || id === 'seedream/5-pro-layer-decomposition') {
    if (!inputPayload.image_url) throw new Error('Layer decomposition requires a source image.');
    if (!inputPayload.prompt?.trim()) delete inputPayload.prompt;
  }

  if (id === 'bytedance/seed-audio-1-5-audio-separation') {
    if (!inputPayload.audio_url) throw new Error('Seed Audio 1.5 Audio Separation requires an audio file (MP3/WAV, 2–360s).');
    if (!inputPayload.prompt?.trim()) throw new Error('Enter separation instructions (e.g. separate dialogue, bgm, sfx).');
  }
  if (id === 'bytedance/seed-audio-1-5-text-to-audio') {
    if (!inputPayload.prompt?.trim()) throw new Error('Seed Audio 1.5 Text to Audio requires a prompt.');
    if (String(inputPayload.prompt).length > 10000) throw new Error('Prompt exceeds 10,000 characters.');
    if (Array.isArray(inputPayload.reference_audio_urls) && inputPayload.reference_audio_urls.length > 6) {
      throw new Error('At most 6 reference audio clips are supported.');
    }
  }
  if (id === 'bytedance/seed-audio-1-5-video-dubbing') {
    if (!inputPayload.video_url) throw new Error('Seed Audio 1.5 Video Dubbing requires a source video.');
    if (!inputPayload.target_language) throw new Error('Select a target language for dubbing.');
    delete inputPayload.prompt;
  }
  if (id === 'bytedance/seed-audio-1-5-video-to-audio') {
    if (!inputPayload.video_url) throw new Error('Seed Audio 1.5 Video to Audio requires a source video.');
    if (!inputPayload.prompt?.trim()) throw new Error('Enter soundtrack/audio instructions.');
  }
  if (id === 'kling-4.5-preview/draft-to-video') {
    if (!inputPayload.draft_task_id || typeof inputPayload.draft_task_id !== 'string') {
      throw new Error('Kling 4.5 Draft To Video requires a completed 480p draft_task_id.');
    }
    // Endpoint inherits prompt/duration/ratio/images from draft_task_id and rejects extra fields.
    const draftId = inputPayload.draft_task_id.trim();
    for (const k of Object.keys(inputPayload)) delete inputPayload[k];
    inputPayload.draft_task_id = draftId;
  }
  if (id === 'kling/ai-avatar-pro' || id === 'kling/ai-avatar-standard') {
    if (!inputPayload.image_url) throw new Error('Kling AI Avatar requires a portrait image.');
    if (!inputPayload.audio_url) throw new Error('Kling AI Avatar requires a speech audio clip.');
    const dur = Number(settings.__sourceAudioDuration);
    if (Number.isFinite(dur) && dur > 300) throw new Error('Kling AI Avatar supports audio up to 300 seconds.');
  }
  if (id === 'elevenlabs/text-to-dialogue-v3') {
    const rawDialogue = inputPayload.dialogue;
    if (typeof rawDialogue === 'string' && rawDialogue.trim().startsWith('[')) {
      try {
        inputPayload.dialogue = JSON.parse(rawDialogue);
      } catch {
        throw new Error('Invalid Dialogue JSON array.');
      }
    } else if (!Array.isArray(rawDialogue)) {
      const textLine = String(inputPayload.prompt || '').trim();
      if (!textLine) throw new Error('Enter dialogue text or a dialogue JSON array.');
      inputPayload.dialogue = [{ text: textLine, voice: inputPayload.voice || elevenVoices[1] }];
    }
    delete inputPayload.prompt;
    delete inputPayload.voice;
  }
  if (
    id === 'elevenlabs/text-to-speech-multilingual-v2' ||
    id === 'elevenlabs/text-to-speech-v4' ||
    id === 'elevenlabs/text-to-speech-v4-turbo'
  ) {
    const spoken = String(inputPayload.text || inputPayload.prompt || '').trim();
    if (!spoken) throw new Error('Enter text to synthesize.');
    inputPayload.text = spoken;
    delete inputPayload.prompt;
  }
  if (id === 'nano-banana-3-segment') {
    if (!inputPayload.image_url) throw new Error('Nano Banana 3 Segment requires a source image.');
    if (typeof inputPayload.objects === 'string') {
      const parsed = inputPayload.objects.split(/[,\n]/).map((s: string) => s.trim()).filter(Boolean);
      if (parsed.length) inputPayload.objects = parsed;
      else delete inputPayload.objects;
    }
    if (!inputPayload.objects?.length && !inputPayload.marked_image_url && inputPayload.prompt?.trim()) {
      inputPayload.objects = inputPayload.prompt.split(/[,\n]/).map((s: string) => s.trim()).filter(Boolean);
    }
    if (!inputPayload.objects?.length && !inputPayload.marked_image_url) {
      throw new Error('Specify at least one object name or provide a marked reference image.');
    }
    delete inputPayload.prompt;
  }
  if (id === 'omnihuman-1-5/human-identification' || id === 'omnihuman-1-5/subject-detection') {
    if (!inputPayload.image_url) throw new Error('Provide a source image.');
    delete inputPayload.prompt;
  }
}
