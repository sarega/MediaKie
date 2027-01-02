import {performanceModels} from './models/performanceVideo';
import {decemberModels} from './models/december';
import {dec17Models,estimateDec17} from './models/dec17';
import {dec24Models,estimateDec24} from './models/dec24';
import {dec28Models,estimateDec28,dec28PriceSources} from './models/dec28';

export type AppTheme = 'dark' | 'light';

export type ModelCategory = 'text-to-image' | 'image-to-image' | 'image-edit' | 'text-to-video' | 'image-to-video' | 'video-to-video' | 'text-to-audio' | 'text-to-text' | 'image-to-3d';

export interface ModelParamConfig {
  name: string;
  key: string;
  type: 'select' | 'number' | 'text' | 'boolean' | 'slider' | 'file' | 'voice-select';
  description?: string;
  options?: { label: string; value: string | number; description?: string; group?: string }[]; // For select
  min?: number;
  max?: number;
  step?: number;
  accept?: string; // For file
  multiple?: boolean;
  maxFiles?: number;
  maxItems?: number;
  defaultValue: any;
}

export interface AIModel {
  id: string; // Stable local ID; provider mappings hold the current API model name.
  name: string; // Display name
  provider: string; // e.g., 'Wan', 'Google', 'Kling'
  category: ModelCategory;
  // Keep provider output category stable; new music models opt in to Music Studio.
  musicWorkflow?: 'text-to-music' | 'score-transcription';
  familyId?: string;
  familyName?: string;
  modeName?: string;
  description?: string;
  supportsImageUpload?: boolean;
  supportsVideoUpload?: boolean;
  requiresImageInput?: boolean;
  requiresVideoInput?: boolean;
  allowsPromptlessGeneration?: boolean;
  imageInputKey?: string;
  imageInputMode?: 'single' | 'array';
  videoInputKey?: string;
  videoInputMode?: 'single' | 'array';
  params?: ModelParamConfig[];
  creditEstimator?: {
    label?: string;
    baseCredits?: number;
    creditsPerThousandCharacters?: number;
    sourceVideoDurationOnly?: boolean;
    sourceAudioDurationOnly?: boolean;
    inheritsSourceDraft?: boolean;
    creditsPerInputSecondByResolution?: Record<string, number>;
    outputImageUnitByResolution?: Record<string, number>;
    creditsByParam?: {
      key: string;
      values: Record<string, number>;
      fallback?: number;
    };
    creditsByParamCombo?: {
      keys: string[];
      values: Record<string, number>;
      fallback?: number;
    };
    creditsPerSecondByParam?: {
      key: string;
      values: Record<string, number>;
      fallback?: number;
    };
    creditsPerSecondByParamCombo?: {
      keys: string[];
      values: Record<string, number>;
      fallback?: number;
    };
    creditsPerSecond?: number;
    creditsPerSecondByResolution?: Record<string, number>;
    creditsPerSecondByResolutionWithVideoInput?: Record<string, number>;
    creditsByResolutionWithVideoInput?: Record<string, number>;
    multiplierByParam?: {
      key: string;
      values: Record<string, number>;
    };
    quantityParamKey?: string;
    additionalCreditsByQuantity?: {
      key: string;
      unitCredits: number;
      freeQuantity?: number;
      countPrimaryImage?: boolean;
    };
    sourceVideoParamKeys?: string[];
    billsSourceVideoDuration?: boolean;
    minimumSourceDurationIsOutput?: boolean;
    minimumCredits?: number;
    round?: 'ceil' | 'round';
  };
}

export interface KieCatalogEntry {
  id: string;
  category: ModelCategory;
  sourceUrl: string;
  verifiedAt: string;
  requiresCreditEstimate?: boolean;
}

export interface Project {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export const estimateModelCredits = (
  model: AIModel,
  params: Record<string, any>,
  sourceType?: 'image' | 'video',
  sourceVideoDurationSeconds?: number,
) => {
  const dec28=estimateDec28(model,params);
  if(dec28!==undefined)return dec28;
  const reviewed=estimateDec17(model,params,sourceVideoDurationSeconds);
  if(reviewed!==undefined)return reviewed;
  const dec24Estimate=estimateDec24(model,params,sourceVideoDurationSeconds);
  if(dec24Estimate!==undefined)return dec24Estimate;
  if (model.id === 'kie/image-upscale') {
    const width = Number(params.__sourceWidth), height = Number(params.__sourceHeight), factor = Number(params.upscale_factor ?? 2);
    if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0 || ![1,2,4,8].includes(factor)) return null;
    const pixels = width * height * factor * factor;
    return pixels <= 4194304 ? 1.5 : pixels <= 16777216 ? 4 : pixels <= 67108864 ? 12 : null;
  }
  if (model.id === 'minimax-h3/text-to-image' || model.id === 'minimax-h3/image-edit') {
    if (params.width || params.height) {
      const width = Number(params.width), height = Number(params.height);
      const pixels = width * height;
      if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 ||
          width > 8192 || height > 8192 || pixels < 655360 || pixels > 20000000 || width/height < 1/3 || width/height > 3) return null;
      params = {...params,resolution:pixels <= 4500000 ? '2K' : '4K'};
    }
  }
  // HappyHorse Edit bills the full input and an output capped at 15s.
  if (model.id === 'happyhorse/video-edit') {
    const seconds=Number(sourceVideoDurationSeconds);
    const rate=model.creditEstimator?.creditsPerSecondByResolution?.[String(params.resolution??'1080p')];
    return rate && seconds>=3 && seconds<=60 ? +(rate*(seconds+Math.min(15,seconds))).toFixed(6) : null;
  }
  const estimator = model.creditEstimator;
  if (!estimator) return null;

  if(model.id.startsWith('magi-2/')){
    const duration=Number(params.duration??5);
    return Number.isInteger(duration)&&duration>=4&&duration<=30&&(params.resolution??'1080p')==='1080p'
      ? Number((estimator.creditsPerSecond!*duration).toFixed(2)):null;
  }
  if (estimator.outputImageUnitByResolution) return null;
  if (estimator.inheritsSourceDraft) {
    const inherited = params.__draftPricing;
    if (!inherited || typeof inherited.hasVideo !== 'boolean' ||
        !Number.isFinite(inherited.outputDuration) || inherited.outputDuration <= 0) return null;
    params = {...params,duration:inherited.outputDuration};
    sourceType = inherited.hasVideo ? 'video' : undefined;
    sourceVideoDurationSeconds = inherited.inputDuration;
  }
  const audioDuration = Number(params.__sourceAudioDuration);
  if (estimator.sourceAudioDurationOnly && (!Number.isFinite(audioDuration) || audioDuration <= 0)) return null;
  const hasSourceVideo = Boolean(params.__sourceVideo) || sourceType === 'video' || (estimator.sourceVideoParamKeys || []).some((key) => {
    const value = params[key];
    if (Array.isArray(value)) return value.length > 0 && value.some(Boolean);
    return Boolean(value);
  });

  let credits = estimator.baseCredits ?? null;

  if (estimator.creditsByParam) {
    const paramValue = String(params[estimator.creditsByParam.key] ?? '');
    credits = estimator.creditsByParam.values[paramValue] ?? estimator.creditsByParam.fallback ?? credits;
  }

  if (estimator.creditsByParamCombo) {
    const paramKey = estimator.creditsByParamCombo.keys
      .map((key) => String(params[key] ?? ''))
      .join('|');
    credits = estimator.creditsByParamCombo.values[paramKey] ?? estimator.creditsByParamCombo.fallback ?? credits;
  }

  if ((estimator.billsSourceVideoDuration && hasSourceVideo || estimator.sourceVideoDurationOnly) && (!Number.isFinite(sourceVideoDurationSeconds) || Number(sourceVideoDurationSeconds) <= 0)) return null;
  if (Number(params.duration) === -1) return null; // Auto duration is only known after generation.
  const omniVideoEdit = hasSourceVideo && (model.id === 'gemini-omni-video' || model.id === 'google/gemini-omni-flash-1-1' || model.id === 'google/gemini-omni-flash-1-2');
  if (omniVideoEdit && (!Number.isFinite(sourceVideoDurationSeconds) || Number(sourceVideoDurationSeconds) <= 0)) return null;
  const outputDuration = estimator.sourceAudioDurationOnly ? Math.round(audioDuration * 100) / 100 : (estimator.sourceVideoDurationOnly || omniVideoEdit) ? Number(sourceVideoDurationSeconds) : Number(params.duration ?? params.extend_times ?? 1);
  const billedDuration = outputDuration + (
    hasSourceVideo && estimator.billsSourceVideoDuration && Number.isFinite(sourceVideoDurationSeconds)
      ? Math.max(estimator.minimumSourceDurationIsOutput ? outputDuration : 0, model.id==='pixverse-v7/reference-to-video' ? Math.ceil(Number(sourceVideoDurationSeconds)) : Number(sourceVideoDurationSeconds))
      : 0
  );

  if (estimator.creditsPerSecondByParam) {
    const paramValue = String(params[estimator.creditsPerSecondByParam.key] ?? '');
    const creditsPerSecond = estimator.creditsPerSecondByParam.values[paramValue] ?? estimator.creditsPerSecondByParam.fallback;
    if (creditsPerSecond && Number.isFinite(billedDuration) && billedDuration > 0) {
      credits = creditsPerSecond * billedDuration;
    }
  }

  if (estimator.creditsPerSecondByParamCombo) {
    const paramKey = estimator.creditsPerSecondByParamCombo.keys
      .map((key) => String(params[key] ?? ''))
      .join('|');
    const creditsPerSecond = estimator.creditsPerSecondByParamCombo.values[paramKey] ?? estimator.creditsPerSecondByParamCombo.fallback;
    if (creditsPerSecond && Number.isFinite(billedDuration) && billedDuration > 0) {
      credits = creditsPerSecond * billedDuration;
    }
  }

  if (estimator.creditsPerSecond) {
    if (Number.isFinite(billedDuration) && billedDuration > 0) {
      credits = estimator.creditsPerSecond * billedDuration;
    }
  }

  const resolution = String(params.resolution ?? params.image_resolution ?? '');
  const resolutionRates = hasSourceVideo && estimator.creditsPerSecondByResolutionWithVideoInput
    ? estimator.creditsPerSecondByResolutionWithVideoInput
    : estimator.creditsPerSecondByResolution;
  if (resolutionRates) {
    const creditsPerSecond = resolutionRates[resolution];
    if (creditsPerSecond && Number.isFinite(billedDuration) && billedDuration > 0) {
      credits = creditsPerSecond * billedDuration;
      if (hasSourceVideo && estimator.creditsPerInputSecondByResolution) {
        const sources = params.__sourceVideoMetadata;
        if (!Array.isArray(sources) || sources.length !== params.reference_video_urls?.length || !sources.length) return null;
        let inputCost = 0;
        for (const source of sources) {
          const rate = estimator.creditsPerInputSecondByResolution[source?.resolution];
          if (!rate || !Number.isFinite(source?.duration) || source.duration <= 0) return null;
          inputCost += rate * source.duration;
        }
        credits = creditsPerSecond * outputDuration + inputCost;
      }
    }
  }

  if (hasSourceVideo && estimator.creditsByResolutionWithVideoInput) {
    const creditsWithVideo = estimator.creditsByResolutionWithVideoInput[resolution];
    if (creditsWithVideo !== undefined) credits = creditsWithVideo;
  }

  if (estimator.creditsPerThousandCharacters !== undefined) {
    const text = params.prompt || params.text;
    if (typeof text !== 'string' || !text.length) return null;
    credits = [...text].length / 1000 * estimator.creditsPerThousandCharacters;
  }
  if (credits === null) return null;
  if (model.id.startsWith('kling-4.0/') && !model.id.includes('/flash-') && params.hdr === true) {
    const surcharge = ({'1080p':8.5,'4k':14} as Record<string,number>)[resolution];
    if (!surcharge) return null;
    credits += surcharge * outputDuration;
  }
  if (estimator.multiplierByParam) {
    const paramValue = String(params[estimator.multiplierByParam.key] ?? '');
    credits *= estimator.multiplierByParam.values[paramValue] ?? 1;
  }

  if (estimator.quantityParamKey) {
    const value = params[estimator.quantityParamKey];
    const quantity = Array.isArray(value) ? value.filter(Boolean).length : Number(value ?? 1);
    if (Number.isFinite(quantity) && quantity > 0) {
      credits *= quantity;
    }
  }

  if (estimator.additionalCreditsByQuantity) {
    const value = params[estimator.additionalCreditsByQuantity.key];
    const quantity = (Array.isArray(value) ? value.filter(Boolean).length : Number(value ?? 0)) + ((estimator.additionalCreditsByQuantity.countPrimaryImage || model.id.startsWith('seedream/5-5-') || model.id === 'kling-4-0/long-image') && estimator.additionalCreditsByQuantity.key === model.imageInputKey && model.imageInputMode === 'array' && (params.__sourceImage || (sourceType === 'image' && !params.__sourceImageCounted)) ? 1 : 0);
    const freeQuantity = estimator.additionalCreditsByQuantity.freeQuantity ?? 0;
    if (Number.isFinite(quantity) && quantity > freeQuantity) {
      credits += (quantity - freeQuantity) * estimator.additionalCreditsByQuantity.unitCredits;
    }
  }

  if (estimator.minimumCredits) {
    credits = Math.max(estimator.minimumCredits, credits);
  }

  return estimator.round === 'ceil' ? Math.ceil(credits) : estimator.round === 'round' ? Math.round(credits) : Number(credits.toFixed(6));
};

// Common Parameters
const aspectRatioOptions = [
  { label: '16:9', value: '16:9' },
  { label: '9:16', value: '9:16' },
  { label: '1:1', value: '1:1' },
];

const commonVideoParams: ModelParamConfig[] = [
  { name: 'Aspect Ratio', key: 'aspect_ratio', type: 'select', options: aspectRatioOptions, defaultValue: '16:9' },
  { name: 'Seed', key: 'seed', type: 'number', min: -1, max: 9999999999, step: 1, defaultValue: -1 },
  { name: 'Negative Prompt', key: 'negative_prompt', type: 'text', defaultValue: '' }
];

const googleImagenParams: ModelParamConfig[] = [
  { name: 'Aspect Ratio', key: 'aspect_ratio', type: 'select', options: [{ label: '1:1', value: '1:1' }, { label: '16:9', value: '16:9' }, { label: '9:16', value: '9:16' }, { label: '4:3', value: '4:3' }, { label: '3:4', value: '3:4' }], defaultValue: '1:1' },
  { name: 'Negative Prompt', key: 'negative_prompt', type: 'text', defaultValue: '' },
  { name: 'Number of Images', key: 'num_images', type: 'select', options: [{ label: '1', value: '1' }, { label: '2', value: '2' }, { label: '4', value: '4' }], defaultValue: '1' },
  { name: 'Seed', key: 'seed', type: 'number', min: 0, max: 2147483647, step: 1, defaultValue: 0 }
];

const zImageParams: ModelParamConfig[] = [
  { name: 'Aspect Ratio', key: 'aspect_ratio', type: 'select', options: aspectRatioOptions, defaultValue: '1:1' },
  { name: 'NSFW Checker', key: 'nsfw_checker', type: 'boolean', defaultValue: true }
];

const qwenTextToImageParams: ModelParamConfig[] = [
  { name: 'Image Size', key: 'image_size', type: 'select', options: [{ label: 'Square HD', value: 'square_hd' }, { label: 'Square', value: 'square' }, { label: 'Portrait 4:3', value: 'portrait_4_3' }, { label: 'Portrait 16:9', value: 'portrait_16_9' }, { label: 'Landscape 4:3', value: 'landscape_4_3' }, { label: 'Landscape 16:9', value: 'landscape_16_9' }], defaultValue: 'square_hd' },
  { name: 'Inference Steps', key: 'num_inference_steps', type: 'number', min: 1, max: 50, step: 1, defaultValue: 30 },
  { name: 'Guidance Scale', key: 'guidance_scale', type: 'number', min: 0, max: 20, step: 0.1, defaultValue: 2.5 },
  { name: 'Safety Checker', key: 'enable_safety_checker', type: 'boolean', defaultValue: true },
  { name: 'Output Format', key: 'output_format', type: 'select', options: [{ label: 'PNG', value: 'png' }, { label: 'JPG', value: 'jpg' }], defaultValue: 'png' },
  { name: 'Negative Prompt', key: 'negative_prompt', type: 'text', defaultValue: ' ' },
  { name: 'Acceleration', key: 'acceleration', type: 'select', options: [{ label: 'None', value: 'none' }, { label: 'Regular', value: 'regular' }, { label: 'High', value: 'high' }], defaultValue: 'none' }
];

const seedream3TextToImageParams: ModelParamConfig[] = [
  { name: 'Image Size', key: 'image_size', type: 'select', options: [{ label: 'Square HD', value: 'square_hd' }, { label: 'Square', value: 'square' }, { label: 'Portrait 4:3', value: 'portrait_4_3' }, { label: 'Portrait 16:9', value: 'portrait_16_9' }, { label: 'Landscape 4:3', value: 'landscape_4_3' }, { label: 'Landscape 16:9', value: 'landscape_16_9' }], defaultValue: 'square_hd' },
  { name: 'Guidance Scale', key: 'guidance_scale', type: 'number', min: 0, max: 20, step: 0.1, defaultValue: 2.5 },
  { name: 'Seed', key: 'seed', type: 'number', min: 0, max: 2147483647, step: 1, defaultValue: 0 }
];

const seedream4TextToImageParams: ModelParamConfig[] = [
  { name: 'Image Size', key: 'image_size', type: 'select', options: [{ label: 'Square HD', value: 'square_hd' }, { label: 'Square', value: 'square' }, { label: 'Portrait 4:3', value: 'portrait_4_3' }, { label: 'Portrait 16:9', value: 'portrait_16_9' }, { label: 'Landscape 4:3', value: 'landscape_4_3' }, { label: 'Landscape 16:9', value: 'landscape_16_9' }], defaultValue: 'square_hd' },
  { name: 'Resolution', key: 'image_resolution', type: 'select', options: [{ label: '1K', value: '1K' }, { label: '2K', value: '2K' }, { label: '4K', value: '4K' }], defaultValue: '1K' },
  { name: 'Max Images', key: 'max_images', type: 'select', options: [{ label: '1', value: 1 }, { label: '2', value: 2 }, { label: '4', value: 4 }], defaultValue: 1 },
  { name: 'Seed', key: 'seed', type: 'number', min: 0, max: 2147483647, step: 1, defaultValue: 0 },
  { name: 'NSFW Checker', key: 'nsfw_checker', type: 'boolean', defaultValue: true }
];

const seedream45TextToImageParams: ModelParamConfig[] = [
  { name: 'Aspect Ratio', key: 'aspect_ratio', type: 'select', options: [{ label: '1:1', value: '1:1' }, { label: '16:9', value: '16:9' }, { label: '9:16', value: '9:16' }, { label: '4:3', value: '4:3' }, { label: '3:4', value: '3:4' }], defaultValue: '1:1' },
  { name: 'Quality', key: 'quality', type: 'select', options: [{ label: 'Basic', value: 'basic' }, { label: 'High', value: 'high' }], defaultValue: 'basic' },
  { name: 'NSFW Checker', key: 'nsfw_checker', type: 'boolean', defaultValue: false }
];

const seedream5ProParams: ModelParamConfig[] = [
  { name: 'Aspect Ratio', key: 'aspect_ratio', type: 'select', options: [{ label: '1:1', value: '1:1' }, { label: '4:3', value: '4:3' }, { label: '3:4', value: '3:4' }, { label: '16:9', value: '16:9' }, { label: '9:16', value: '9:16' }, { label: '2:3', value: '2:3' }, { label: '3:2', value: '3:2' }, {label:'21:9',value:'21:9'}], defaultValue: '1:1' },
  { name: 'Quality', key: 'quality', type: 'select', options: [{ label: 'Basic (1K)', value: 'basic' }, { label: 'High (2K)', value: 'high' }], defaultValue: 'basic' },
  { name: 'Output Format', key: 'output_format', type: 'select', options: [{ label: 'PNG', value: 'png' }, { label: 'JPEG', value: 'jpeg' }], defaultValue: 'png' },
  { name: 'NSFW Checker', key: 'nsfw_checker', type: 'boolean', defaultValue: true }
];

const seedream5ProImageParams: ModelParamConfig[] = [
  { name: 'Reference Images', key: 'image_urls', type: 'file', accept: 'image/*', multiple: true, maxFiles: 10, defaultValue: [], description: 'JPEG, PNG, or WEBP. Kie supports up to 10 files, max 10MB each.' },
  ...seedream5ProParams,
];

const seedream4EditParams: ModelParamConfig[] = [
  { name: 'Image Size', key: 'image_size', type: 'select', options: [{ label: 'Square HD', value: 'square_hd' }, { label: 'Square', value: 'square' }, { label: 'Portrait 4:3', value: 'portrait_4_3' }, { label: 'Portrait 16:9', value: 'portrait_16_9' }, { label: 'Landscape 4:3', value: 'landscape_4_3' }, { label: 'Landscape 16:9', value: 'landscape_16_9' }], defaultValue: 'square_hd' },
  { name: 'Resolution', key: 'image_resolution', type: 'select', options: [{ label: '1K', value: '1K' }, { label: '2K', value: '2K' }, { label: '4K', value: '4K' }], defaultValue: '1K' },
  { name: 'Max Images', key: 'max_images', type: 'select', options: [{ label: '1', value: 1 }, { label: '2', value: 2 }, { label: '4', value: 4 }], defaultValue: 1 },
  { name: 'Seed', key: 'seed', type: 'number', min: 0, max: 2147483647, step: 1, defaultValue: 0 },
  { name: 'NSFW Checker', key: 'nsfw_checker', type: 'boolean', defaultValue: true }
];

const seedream45EditParams: ModelParamConfig[] = [
  { name: 'Aspect Ratio', key: 'aspect_ratio', type: 'select', options: [{ label: '1:1', value: '1:1' }, { label: '16:9', value: '16:9' }, { label: '9:16', value: '9:16' }, { label: '4:3', value: '4:3' }, { label: '3:4', value: '3:4' }], defaultValue: '1:1' },
  { name: 'Quality', key: 'quality', type: 'select', options: [{ label: 'Basic', value: 'basic' }, { label: 'High', value: 'high' }], defaultValue: 'basic' },
  { name: 'NSFW Checker', key: 'nsfw_checker', type: 'boolean', defaultValue: true }
];

const wanImageParams: ModelParamConfig[] = [
  { name: 'Number of Images', key: 'n', type: 'select', options: [{ label: '1', value: 1 }, { label: '2', value: 2 }, { label: '4', value: 4 }], defaultValue: 1 },
  { name: 'Resolution', key: 'resolution', type: 'select', options: [{ label: '1K', value: '1K' }, { label: '2K', value: '2K' }], defaultValue: '2K' },
  { name: 'Sequential', key: 'enable_sequential', type: 'boolean', defaultValue: false },
  { name: 'Thinking Mode', key: 'thinking_mode', type: 'boolean', defaultValue: false },
  { name: 'Watermark', key: 'watermark', type: 'boolean', defaultValue: false },
  { name: 'Seed', key: 'seed', type: 'number', min: 0, max: 2147483647, step: 1, defaultValue: 0 }
];

const bytedanceV1Params: ModelParamConfig[] = [
  { name: 'Aspect Ratio', key: 'aspect_ratio', type: 'select', options: aspectRatioOptions, defaultValue: '16:9' },
  { name: 'Resolution', key: 'resolution', type: 'select', options: [{ label: '720p', value: '720p' }, { label: '1080p', value: '1080p' }], defaultValue: '720p' },
  { name: 'Duration', key: 'duration', type: 'select', options: [{ label: '5s', value: '5' }, { label: '10s', value: '10' }], defaultValue: '5' },
  { name: 'Fixed Camera', key: 'camera_fixed', type: 'boolean', defaultValue: false },
  { name: 'Seed', key: 'seed', type: 'number', min: -1, max: 2147483647, step: 1, defaultValue: -1 },
  { name: 'Safety Checker', key: 'enable_safety_checker', type: 'boolean', defaultValue: true },
  { name: 'NSFW Checker', key: 'nsfw_checker', type: 'boolean', defaultValue: false }
];

const seedance15Params: ModelParamConfig[] = [
  { name: 'Aspect Ratio', key: 'aspect_ratio', type: 'select', options: [{ label: '1:1', value: '1:1' }, { label: '21:9', value: '21:9' }, { label: '4:3', value: '4:3' }, { label: '3:4', value: '3:4' }, { label: '16:9', value: '16:9' }, { label: '9:16', value: '9:16' }], defaultValue: '16:9' },
  { name: 'Resolution', key: 'resolution', type: 'select', options: [{ label: '480p', value: '480p' }, { label: '720p', value: '720p' }, { label: '1080p', value: '1080p' }], defaultValue: '720p' },
  { name: 'Duration', key: 'duration', type: 'slider', min: 4, max: 12, step: 1, defaultValue: 8 },
  { name: 'Fixed Lens', key: 'fixed_lens', type: 'boolean', defaultValue: false },
  { name: 'Generate Audio', key: 'generate_audio', type: 'boolean', defaultValue: false },
  { name: 'NSFW Checker', key: 'nsfw_checker', type: 'boolean', defaultValue: false }
];

const seedance2Params: ModelParamConfig[] = [
  { name: 'Last Frame URL', key: 'last_frame_url', type: 'file', accept: 'image/*', defaultValue: '' },
  { name: 'Reference Image URL', key: 'reference_image_urls', type: 'file', accept: 'image/*', defaultValue: '' },
  { name: 'Reference Video URL', key: 'reference_video_urls', type: 'file', accept: 'video/*', defaultValue: '' },
  { name: 'Reference Audio URL', key: 'reference_audio_urls', type: 'file', accept: 'audio/*', defaultValue: '' },
  { name: 'Return Last Frame', key: 'return_last_frame', type: 'boolean', defaultValue: false },
  { name: 'Generate Audio', key: 'generate_audio', type: 'boolean', defaultValue: true },
  { name: 'Resolution', key: 'resolution', type: 'select', options: [{ label: '480p', value: '480p' }, { label: '720p', value: '720p' }, { label: '1080p', value: '1080p' }], defaultValue: '720p' },
  { name: 'Aspect Ratio', key: 'aspect_ratio', type: 'select', options: [...aspectRatioOptions, { label: '4:3', value: '4:3' }, { label: '3:4', value: '3:4' }, { label: '21:9', value: '21:9' }], defaultValue: '16:9' },
  { name: 'Duration', key: 'duration', type: 'select', options: [{ label: '5s', value: 5 }, { label: '10s', value: 10 }, { label: '15s', value: 15 }], defaultValue: 5 },
  { name: 'Web Search', key: 'web_search', type: 'boolean', defaultValue: false },
  { name: 'NSFW Checker', key: 'nsfw_checker', type: 'boolean', defaultValue: false }
];

const seedance2MiniParams: ModelParamConfig[] = [
  { name: 'Last Frame URL', key: 'last_frame_url', type: 'file', accept: 'image/*', defaultValue: '' },
  { name: 'Reference Images', key: 'reference_image_urls', type: 'file', accept: 'image/*', multiple: true, maxFiles: 9, defaultValue: [] },
  { name: 'Reference Videos', key: 'reference_video_urls', type: 'file', accept: 'video/*', multiple: true, maxFiles: 3, defaultValue: [] },
  { name: 'Reference Audio', key: 'reference_audio_urls', type: 'file', accept: 'audio/*', multiple: true, maxFiles: 3, defaultValue: [] },
  { name: 'Generate Audio', key: 'generate_audio', type: 'boolean', defaultValue: true },
  { name: 'Resolution', key: 'resolution', type: 'select', options: [{ label: '480p', value: '480p' }, { label: '720p', value: '720p' }], defaultValue: '720p' },
  { name: 'Aspect Ratio', key: 'aspect_ratio', type: 'select', options: [{ label: '16:9', value: '16:9' }, { label: '4:3', value: '4:3' }, { label: '1:1', value: '1:1' }, { label: '3:4', value: '3:4' }, { label: '9:16', value: '9:16' }, { label: '21:9', value: '21:9' }, { label: 'Adaptive', value: 'adaptive' }], defaultValue: '16:9' },
  { name: 'Duration', key: 'duration', type: 'slider', min: 4, max: 15, step: 1, defaultValue: 15 },
  { name: 'Web Search', key: 'web_search', type: 'boolean', defaultValue: false },
  { name: 'NSFW Checker', key: 'nsfw_checker', type: 'boolean', defaultValue: true }
];

const pixverseQualityOptions = [
  { label: '360p', value: '360p' },
  { label: '540p', value: '540p' },
  { label: '720p', value: '720p' },
  { label: '1080p', value: '1080p' },
];

const pixverseAspectRatioOptions = [
  { label: '16:9', value: '16:9' },
  { label: '4:3', value: '4:3' },
  { label: '1:1', value: '1:1' },
  { label: '3:4', value: '3:4' },
  { label: '9:16', value: '9:16' },
  { label: '2:3', value: '2:3' },
  { label: '3:2', value: '3:2' },
  { label: '21:9', value: '21:9' },
];

const pixverseTextParams: ModelParamConfig[] = [
  { name: 'Duration', key: 'duration', type: 'slider', min: 1, max: 15, step: 1, defaultValue: 5 },
  { name: 'Quality', key: 'quality', type: 'select', options: pixverseQualityOptions, defaultValue: '720p' },
  { name: 'Aspect Ratio', key: 'aspect_ratio', type: 'select', options: pixverseAspectRatioOptions, defaultValue: '16:9' },
  { name: 'Generate Audio', key: 'generate_audio_switch', type: 'boolean', defaultValue: false },
  { name: 'Seed', key: 'seed', type: 'number', min: 0, max: 2147483647, step: 1, defaultValue: 0 },
  { name: 'Multi-Clip', key: 'generate_multi_clip_switch', type: 'boolean', defaultValue: false },
];

const pixverseImageParams: ModelParamConfig[] = [
  { name: 'Image URLs', key: 'image_urls', type: 'file', accept: 'image/*', multiple: true, maxFiles: 2, defaultValue: [] },
  { name: 'Duration', key: 'duration', type: 'slider', min: 1, max: 15, step: 1, defaultValue: 5 },
  { name: 'Quality', key: 'quality', type: 'select', options: pixverseQualityOptions, defaultValue: '720p' },
  { name: 'Template ID', key: 'template_id', type: 'text', defaultValue: '' },
  { name: 'Generate Audio', key: 'generate_audio_switch', type: 'boolean', defaultValue: false },
  { name: 'Seed', key: 'seed', type: 'number', min: 0, max: 2147483647, step: 1, defaultValue: 0 },
  { name: 'Multi-Clip', key: 'generate_multi_clip_switch', type: 'boolean', defaultValue: false },
];

const pixverseTransitionParams: ModelParamConfig[] = [
  { name: 'Start Frame', key: 'first_frame_image_url', type: 'file', accept: 'image/*', defaultValue: '' },
  { name: 'End Frame', key: 'last_frame_image_url', type: 'file', accept: 'image/*', defaultValue: '' },
  { name: 'Duration', key: 'duration', type: 'slider', min: 1, max: 15, step: 1, defaultValue: 5 },
  { name: 'Quality', key: 'quality', type: 'select', options: pixverseQualityOptions, defaultValue: '720p' },
  { name: 'Generate Audio', key: 'generate_audio_switch', type: 'boolean', defaultValue: false },
  { name: 'Seed', key: 'seed', type: 'number', min: 0, max: 2147483647, step: 1, defaultValue: 0 },
];

const pixverseReferenceParams: ModelParamConfig[] = [
  { name: 'Reference Images', key: 'image_references', type: 'file', accept: 'image/*', multiple: true, maxFiles: 7, defaultValue: [], description: 'Upload 1-7 images. Use @ref_1, @ref_2, and so on in the prompt.' },
  { name: 'Duration', key: 'duration', type: 'slider', min: 1, max: 15, step: 1, defaultValue: 5 },
  { name: 'Quality', key: 'quality', type: 'select', options: pixverseQualityOptions, defaultValue: '720p' },
  { name: 'Aspect Ratio', key: 'aspect_ratio', type: 'select', options: pixverseAspectRatioOptions, defaultValue: '16:9' },
  { name: 'Generate Audio', key: 'generate_audio_switch', type: 'boolean', defaultValue: false },
  { name: 'Seed', key: 'seed', type: 'number', min: 0, max: 2147483647, step: 1, defaultValue: 0 },
];

const pixverseExtendParams: ModelParamConfig[] = [
  { name: 'Parent Task ID', key: 'taskId', type: 'text', defaultValue: '', description: 'Use this or upload a source video.' },
  { name: 'Source Video', key: 'video_url', type: 'file', accept: 'video/*', defaultValue: '' },
  { name: 'Duration', key: 'duration', type: 'slider', min: 1, max: 15, step: 1, defaultValue: 5 },
  { name: 'Quality', key: 'quality', type: 'select', options: pixverseQualityOptions, defaultValue: '720p' },
  { name: 'Generate Audio', key: 'generate_audio_switch', type: 'boolean', defaultValue: false },
  { name: 'Seed', key: 'seed', type: 'number', min: 0, max: 2147483647, step: 1, defaultValue: 0 },
];

const minimaxH3TextParams: ModelParamConfig[] = [
  { name: 'Duration', key: 'duration', type: 'slider', min: 4, max: 15, step: 1, defaultValue: 6 },
  { name: 'Aspect Ratio', key: 'aspect_ratio', type: 'select', options: [{ label: '21:9', value: '21:9' }, ...aspectRatioOptions, { label: '4:3', value: '4:3' }, { label: '3:4', value: '3:4' }], defaultValue: '16:9' },
  { name: 'Resolution', key: 'resolution', type: 'select', options: [{ label: '768P', value: '768P' }, { label: '2K', value: '2K' }], defaultValue: '2K' },
];

const minimaxH3ImageParams: ModelParamConfig[] = [
  { name: 'First Frame', key: 'first_frame_url', type: 'file', accept: 'image/*', defaultValue: '' },
  { name: 'Last Frame', key: 'last_frame_url', type: 'file', accept: 'image/*', defaultValue: '' },
  { name: 'Duration', key: 'duration', type: 'slider', min: 4, max: 15, step: 1, defaultValue: 6 },
  { name: 'Resolution', key: 'resolution', type: 'select', options: [{ label: '768P', value: '768P' }, { label: '2K', value: '2K' }], defaultValue: '2K' },
];

const minimaxH3ReferenceParams: ModelParamConfig[] = [
  { name: 'Reference Images', key: 'reference_image_urls', type: 'file', accept: 'image/*', multiple: true, maxFiles: 9, defaultValue: [] },
  { name: 'Reference Videos', key: 'reference_video_urls', type: 'file', accept: 'video/*', multiple: true, maxFiles: 3, defaultValue: [] },
  { name: 'Reference Audio', key: 'reference_audio_urls', type: 'file', accept: 'audio/*', multiple: true, maxFiles: 3, defaultValue: [] },
  { name: 'Duration', key: 'duration', type: 'slider', min: 4, max: 15, step: 1, defaultValue: 6 },
  { name: 'Aspect Ratio', key: 'aspect_ratio', type: 'select', options: [{ label: 'Adaptive', value: 'adaptive' }, { label: '21:9', value: '21:9' }, ...aspectRatioOptions, { label: '4:3', value: '4:3' }, { label: '3:4', value: '3:4' }], defaultValue: 'adaptive' },
  { name: 'Resolution', key: 'resolution', type: 'select', options: [{ label: '768P', value: '768P' }, { label: '2K', value: '2K' }], defaultValue: '2K' },
];

const kling40Params: ModelParamConfig[] = [
  { name: 'Duration', key: 'duration', type: 'slider', min: 3, max: 30, step: 1, defaultValue: 5 },
  { name: 'Resolution', key: 'resolution', type: 'select', options: ['720p', '1080p','4k'].map(value => ({label: value, value})), defaultValue: '720p' },
  { name: 'HDR', key: 'hdr', type: 'boolean', defaultValue: false },
  { name: 'Aspect Ratio', key: 'aspect_ratio', type: 'select', options: ['auto', '16:9', '9:16', '1:1', '21:9'].map(value => ({label: value, value})), defaultValue: 'auto' },
];
const kling40KeyframeParams: ModelParamConfig[] = [
  ...kling40Params,
  { name: 'First frame', key: 'first_frame_url', type: 'file', accept: 'image/*', defaultValue: '' },
  { name: 'Middle keyframes (in order)', key: 'keyframe_urls', type: 'file', accept: 'image/*', multiple: true, maxFiles: 8, defaultValue: [], description: 'Mention @keyframe_1, etc. Total frames cannot exceed duration + 1 or 10.' },
  { name: 'Last frame', key: 'last_frame_url', type: 'file', accept: 'image/*', defaultValue: '' },
];
const kling40ReferenceParams: ModelParamConfig[] = [
  ...kling40Params,
  { name: 'Reference images', key: 'image_urls', type: 'file', accept: 'image/*', multiple: true, maxFiles: 10, defaultValue: [], description: 'Mention @image_1, @image_2, etc. in the prompt.' },
  { name: 'Reference videos', key: 'video_urls', type: 'file', accept: 'video/*', multiple: true, maxFiles: 5, defaultValue: [], description: 'Each clip must be 2–30 seconds. Mention @video_1, etc. Video input changes billing; unknown total source duration shows no estimate.' },
  { name: 'Keep original sound', key: 'keep_original_sound', type: 'boolean', defaultValue: false },
];
const kling40CreditEstimator: AIModel['creditEstimator'] = {
  label: 'Kie public pricing, verified 2026-11-03; video input bills max(total input, output) + output seconds',
  creditsPerSecondByResolution: {'720p': 28.5, '1080p': 42.5, '4k':99},
  creditsPerSecondByResolutionWithVideoInput: {'720p': 17, '1080p': 25.5, '4k':59},
  sourceVideoParamKeys: ['video_urls'], billsSourceVideoDuration: true, minimumSourceDurationIsOutput: true,
};

const kling30Params: ModelParamConfig[] = [
  { name: 'Aspect Ratio', key: 'aspect_ratio', type: 'select', options: aspectRatioOptions, defaultValue: '16:9' },
  { name: 'Duration', key: 'duration', type: 'select', options: [{ label: '3s', value: '3' }, { label: '5s', value: '5' }, { label: '10s', value: '10' }, { label: '15s', value: '15' }], defaultValue: '5' },
  { name: 'Mode', key: 'mode', type: 'select', options: [{ label: 'Standard', value: 'std' }, { label: 'Pro', value: 'pro' }, { label: '4K', value: '4K' }], defaultValue: 'pro' },
  { name: 'Sound', key: 'sound', type: 'boolean', defaultValue: true }
];

const kling30TurboTextParams: ModelParamConfig[] = [
  { name: 'Duration', key: 'duration', type: 'slider', min: 3, max: 15, step: 1, defaultValue: 5, description: 'The duration of the generated video in seconds.' },
  { name: 'Aspect Ratio', key: 'aspect_ratio', type: 'select', options: [{ label: '1:1', value: '1:1' }, { label: '9:16', value: '9:16' }, { label: '16:9', value: '16:9' }], defaultValue: '16:9', description: 'The aspect ratio of the generated video frame.' },
  { name: 'Resolution', key: 'resolution', type: 'select', options: [{ label: '720p', value: '720p' }, { label: '1080p', value: '1080p' }], defaultValue: '720p', description: 'Resolution of the generated video.' },
];

const kling30TurboImageParams: ModelParamConfig[] = [
  { name: 'Image URLs', key: 'image_urls', type: 'file', accept: 'image/*', multiple: true, maxFiles: 1, defaultValue: [], description: 'URL of the image to be used for the video. JPEG/PNG, max 10MB.' },
  { name: 'Duration', key: 'duration', type: 'slider', min: 3, max: 15, step: 1, defaultValue: 5, description: 'The duration of the generated video in seconds.' },
  { name: 'Resolution', key: 'resolution', type: 'select', options: [{ label: '720p', value: '720p' }, { label: '1080p', value: '1080p' }], defaultValue: '720p', description: 'Resolution of the generated video.' },
];

const hailuoTextParams: ModelParamConfig[] = [
  { name: 'Duration', key: 'duration', type: 'select', options: [{ label: '6s', value: '6' }, { label: '10s', value: '10' }], defaultValue: '6' },
  { name: 'Prompt Optimizer', key: 'prompt_optimizer', type: 'boolean', defaultValue: true }
];

const hailuo02StandardImageParams: ModelParamConfig[] = [
  { name: 'End Frame', key: 'end_image_url', type: 'file', accept: 'image/*', defaultValue: '' },
  { name: 'Duration', key: 'duration', type: 'select', options: [{ label: '6s', value: '6' }, { label: '10s', value: '10' }], defaultValue: '6' },
  { name: 'Resolution', key: 'resolution', type: 'select', options: [{ label: '512P', value: '512P' }, { label: '768P', value: '768P' }], defaultValue: '768P' },
  { name: 'Prompt Optimizer', key: 'prompt_optimizer', type: 'boolean', defaultValue: true },
];

const hailuo02ProImageParams: ModelParamConfig[] = [
  { name: 'End Frame', key: 'end_image_url', type: 'file', accept: 'image/*', defaultValue: '' },
  { name: 'Duration', key: 'duration', type: 'select', options: [{ label: '6s', value: '6' }, { label: '10s', value: '10' }], defaultValue: '6' },
  { name: 'Resolution', key: 'resolution', type: 'select', options: [{ label: '1080P', value: '1080P' }], defaultValue: '1080P' },
  { name: 'Prompt Optimizer', key: 'prompt_optimizer', type: 'boolean', defaultValue: true },
];

const happyHorseVideoParams: ModelParamConfig[] = [
  { name: 'Resolution', key: 'resolution', type: 'select', options: [{ label: '720p', value: '720p' }, { label: '1080p', value: '1080p' }], defaultValue: '1080p' },
  { name: 'Aspect Ratio', key: 'aspect_ratio', type: 'select', options: aspectRatioOptions, defaultValue: '16:9' },
  { name: 'Duration', key: 'duration', type: 'select', options: [{ label: '5s', value: 5 }, { label: '10s', value: 10 }], defaultValue: 5 },
  { name: 'Seed', key: 'seed', type: 'number', min: 0, max: 2147483647, step: 1, defaultValue: 0 }
];

const happyHorseImageToVideoParams: ModelParamConfig[] = [
  { name: 'Resolution', key: 'resolution', type: 'select', options: [{ label: '720p', value: '720p' }, { label: '1080p', value: '1080p' }], defaultValue: '1080p' },
  { name: 'Duration', key: 'duration', type: 'select', options: [{ label: '5s', value: 5 }, { label: '10s', value: 10 }], defaultValue: 5 },
  { name: 'Seed', key: 'seed', type: 'number', min: 0, max: 2147483647, step: 1, defaultValue: 0 }
];

const veo31ModelOptions = [
  { label: 'Veo 3.1 Lite', value: 'veo3_lite' },
];

const veo31Params: ModelParamConfig[] = [
  { name: 'Veo Model', key: 'model', type: 'select', options: veo31ModelOptions, defaultValue: 'veo3_lite' },
  { name: 'Generation Type', key: 'generationType', type: 'select', options: [{ label: 'Text to Video', value: 'TEXT_2_VIDEO' }, { label: 'Image to Video', value: 'FIRST_AND_LAST_FRAMES_2_VIDEO' }, { label: 'Reference to Video', value: 'REFERENCE_2_VIDEO' }], defaultValue: 'TEXT_2_VIDEO' },
  { name: 'Start Frame URL', key: 'veo_start_frame_url', type: 'file', accept: 'image/*', defaultValue: '' },
  { name: 'End Frame URL', key: 'veo_end_frame_url', type: 'file', accept: 'image/*', defaultValue: '' },
  { name: 'Reference Images', key: 'veo_reference_image_urls', type: 'file', accept: 'image/*', multiple:true,maxFiles:3,defaultValue:[] },
  { name: 'Aspect Ratio', key: 'aspectRatio', type: 'select', options: [{ label: 'Auto', value: 'auto' }, { label: '16:9', value: '16:9' }, { label: '9:16', value: '9:16' }], defaultValue: '16:9' },
  { name: 'Resolution', key: 'resolution', type: 'select', options: [{ label: '720p', value: '720p' }, { label: '1080p', value: '1080p' }, { label: '4k', value: '4k' }], defaultValue: '720p' },
  { name: 'Duration', key: 'duration', type: 'select', options: [{ label: '4s', value: '4' }, { label: '6s', value: '6' }, { label: '8s', value: '8' }], defaultValue: '8' },
  { name: 'Translate Prompt', key: 'enableTranslation', type: 'boolean', defaultValue: true },
  { name: 'Fallback', key: 'enableFallback', type: 'boolean', defaultValue: false },
  { name: 'Watermark', key: 'watermark', type: 'text', defaultValue: '' },
  { name: 'Callback URL', key: 'callBackUrl', type: 'text', defaultValue: '' },
];

const veo31ExtendParams: ModelParamConfig[] = [
  { name: 'Task ID', key: 'taskId', type: 'text', defaultValue: '' },
  { name: 'Veo Model', key: 'model', type: 'select', options: [{ label: 'Veo 3.1 Lite', value: 'lite' }], defaultValue: 'lite' },
  { name: 'Watermark', key: 'watermark', type: 'text', defaultValue: '' },
  { name: 'Callback URL', key: 'callBackUrl', type: 'text', defaultValue: '' },
  { name: 'Seed', key: 'seeds', type: 'number', min: 10000, max: 99999, step: 1, defaultValue: 10000 }
];

const veo31TaskOnlyParams: ModelParamConfig[] = [
  { name: 'Video index', key: 'index', type: 'number', min: 0, step: 1, defaultValue: 0 },
  { name: 'Task ID', key: 'taskId', type: 'text', defaultValue: '' },
  { name: 'Callback URL', key: 'callBackUrl', type: 'text', defaultValue: '' }
];

const geminiOmniVideoParams: ModelParamConfig[] = [
  { name: 'Reference Images', key: 'image_urls', type: 'file', accept: 'image/*', multiple: true, maxFiles: 7, defaultValue: [], description: 'Optional image references. KIE allows up to 7 slots total; one source video uses 2 slots and each Character ID uses 1 slot.' },
  { name: 'Audio IDs', key: 'audio_ids', type: 'voice-select', options: [], multiple: true, maxItems: 3, defaultValue: [], description: 'Optional Gemini basic voice IDs. Select up to 3 voices.' },
  { name: 'Character IDs', key: 'character_ids', type: 'text', defaultValue: '', description: 'Optional KIE Gemini Omni Character IDs. These are not image uploads; paste IDs created in the Gemini Omni Character workflow, separated by commas.' },
  { name: 'Video Start', key: 'video_start', type: 'number', min: 0, max: 9999, step: 1, defaultValue: 0, description: 'Used only when a source video is loaded. This becomes video_list[0].start.' },
  { name: 'Video End', key: 'video_end', type: 'number', min: 1, max: 9999, step: 1, defaultValue: 10, description: 'Used only when a source video is loaded. This becomes video_list[0].ends.' },
  { name: 'Duration', key: 'duration', type: 'select', options: [{ label: '4s', value: '4' }, { label: '6s', value: '6' }, { label: '8s', value: '8' }, { label: '10s', value: '10' }], defaultValue: '4', description: 'Output duration for text/image generation. KIE ignores this when a source video determines the output length.' },
  { name: 'Aspect Ratio', key: 'aspect_ratio', type: 'select', options: [{ label: '16:9', value: '16:9' }, { label: '9:16', value: '9:16' }], defaultValue: '16:9' },
  { name: 'Resolution', key: 'resolution', type: 'select', options: [{ label: '720p', value: '720p' }, { label: '1080p', value: '1080p' }, { label: '4k', value: '4k' }], defaultValue: '720p' },
  { name: 'Seed', key: 'seed', type: 'number', min: 0, max: 2147483647, step: 1, defaultValue: 0 }
];

const geminiOmniCharacterParams: ModelParamConfig[] = [
  { name: 'Character Name', key: 'character_name', type: 'text', defaultValue: '', description: 'Optional label for the generated reusable character.' },
  { name: 'Character Image', key: 'image_urls', type: 'file', accept: 'image/*', maxFiles: 1, defaultValue: [], description: 'Required. Upload one character reference image. KIE returns a Character ID that can be used in Gemini Omni Video.' },
  { name: 'Audio IDs', key: 'audio_ids', type: 'voice-select', options: [], multiple: true, maxItems: 1, defaultValue: [], description: 'Optional Gemini basic voice ID. KIE allows up to 1 here.' },
  { name: 'Description', key: 'descriptions', type: 'text', defaultValue: '', description: 'Required character description used to register the reusable character.' },
];

const geminiOmniVoiceOptions = [
  { label: 'Achernar', value: 'achernar', description: 'Female, soft, high pitch', group: 'Female' },
  { label: 'Achird', value: 'achird', description: 'Male, friendly, mid pitch', group: 'Male' },
  { label: 'Algenib', value: 'algenib', description: 'Male, gravelly, low pitch', group: 'Male' },
  { label: 'Algieba', value: 'algieba', description: 'Male, easy-going, mid-low pitch', group: 'Male' },
  { label: 'Alnilam', value: 'alnilam', description: 'Male, firm, low pitch', group: 'Male' },
  { label: 'Aoede', value: 'aoede', description: 'Female, breezy, mid pitch', group: 'Female' },
  { label: 'Autonoe', value: 'autonoe', description: 'Female, bright, mid pitch', group: 'Female' },
  { label: 'Callirrhoe', value: 'callirrhoe', description: 'Female, easy-going, mid pitch', group: 'Female' },
  { label: 'Charon', value: 'charon', description: 'Male, informative, low pitch', group: 'Male' },
  { label: 'Despina', value: 'despina', description: 'Female, smooth, mid pitch', group: 'Female' },
  { label: 'Enceladus', value: 'enceladus', description: 'Male, breathy, low pitch', group: 'Male' },
  { label: 'Erinome', value: 'erinome', description: 'Female, clear, mid pitch', group: 'Female' },
  { label: 'Fenrir', value: 'fenrir', description: 'Male, excitable, low pitch', group: 'Male' },
  { label: 'Gacrux', value: 'gacrux', description: 'Female, mature, mid pitch', group: 'Female' },
  { label: 'Iapetus', value: 'iapetus', description: 'Male, clear, low pitch', group: 'Male' },
  { label: 'Kore', value: 'kore', description: 'Female, firm, mid pitch', group: 'Female' },
  { label: 'Laomedeia', value: 'laomedeia', description: 'Female, upbeat, mid pitch', group: 'Female' },
  { label: 'Leda', value: 'leda', description: 'Female, youthful, high pitch', group: 'Female' },
  { label: 'Orus', value: 'orus', description: 'Male, firm, low pitch', group: 'Male' },
  { label: 'Puck', value: 'puck', description: 'Male, upbeat, mid pitch', group: 'Male' },
  { label: 'Pulcherrima', value: 'pulcherrima', description: 'Female, forward, mid pitch', group: 'Female' },
  { label: 'Rasalgethi', value: 'rasalgethi', description: 'Male, informative, mid pitch', group: 'Male' },
  { label: 'Sadachbia', value: 'sadachbia', description: 'Male, lively, low pitch', group: 'Male' },
  { label: 'Sadaltager', value: 'sadaltager', description: 'Male, knowledgeable, mid pitch', group: 'Male' },
  { label: 'Schedar', value: 'schedar', description: 'Male, even, mid pitch', group: 'Male' },
  { label: 'Sulafat', value: 'sulafat', description: 'Female, warm, mid pitch', group: 'Female' },
  { label: 'Umbriel', value: 'umbriel', description: 'Male, easy-going, low pitch', group: 'Male' },
  { label: 'Vindemiatrix', value: 'vindemiatrix', description: 'Female, gentle, mid pitch', group: 'Female' },
  { label: 'Zephyr', value: 'zephyr', description: 'Female, bright, high pitch', group: 'Female' },
  { label: 'Zubenelgenubi', value: 'zubenelgenubi', description: 'Male, casual, low pitch', group: 'Male' },
];

geminiOmniVideoParams.find((param) => param.key === 'audio_ids')!.options = geminiOmniVoiceOptions;
geminiOmniCharacterParams.find((param) => param.key === 'audio_ids')!.options = geminiOmniVoiceOptions;

const geminiOmniAudioParams: ModelParamConfig[] = [
  { name: 'Audio ID', key: 'audio_id', type: 'voice-select', options: geminiOmniVoiceOptions, defaultValue: '', description: 'Required Gemini basic voice ID.' },
  { name: 'Name', key: 'name', type: 'text', defaultValue: '', description: 'Required voice name. Max 210 characters.' },
  { name: 'Voice Description', key: 'voice_description', type: 'text', defaultValue: '', description: 'Describe the characteristics of sound.' },
  { name: 'Example Dialogue', key: 'example_dialogue', type: 'text', defaultValue: '', description: 'Optional sample line, for example: Hello, my name is Koizumi. Max 120 characters.' },
];

const omniHuman15Params: ModelParamConfig[] = [
  { name: 'Audio URL', key: 'audio_url', type: 'file', accept: 'audio/*', defaultValue: '' },
  { name: 'Mask URL', key: 'mask_url', type: 'file', accept: 'image/*', defaultValue: '' },
  { name: 'Output Resolution', key: 'output_resolution', type: 'select', options: [{ label: '720p', value: '720' }, { label: '1080p', value: '1080' }], defaultValue: '1080' },
  { name: 'Fast Mode', key: 'pe_fast_mode', type: 'boolean', defaultValue: false },
  { name: 'Seed', key: 'seed', type: 'number', min: -1, max: 2147483647, step: 1, defaultValue: -1 }
];

const volcengineLipSyncParams: ModelParamConfig[] = [
  { name: 'Audio URL', key: 'audio_url', type: 'file', accept: 'audio/*', defaultValue: '' },
  { name: 'Mode', key: 'mode', type: 'select', options: [{ label: 'Lite', value: 'lite' }, { label: 'Basic', value: 'basic' }], defaultValue: 'lite' },
  { name: 'Separate Vocal', key: 'separate_vocal', type: 'boolean', defaultValue: false },
  { name: 'Scene Detection', key: 'open_scenedet', type: 'boolean', defaultValue: false },
  { name: 'Align Audio', key: 'align_audio', type: 'boolean', defaultValue: false },
  { name: 'Reverse Loop', key: 'align_audio_reverse', type: 'boolean', defaultValue: false },
  { name: 'Template Start Seconds', key: 'templ_start_seconds', type: 'number', min: 0, max: 9999, step: 0.1, defaultValue: 0 }
];

const wanTextToVideoParams: ModelParamConfig[] = [
  { name: 'Aspect Ratio', key: 'aspect_ratio', type: 'select', options: aspectRatioOptions, defaultValue: '16:9' },
  { name: 'Negative Prompt', key: 'negative_prompt', type: 'text', defaultValue: '' },
  { name: 'Resolution', key: 'resolution', type: 'select', options: [{ label: '1080p', value: '1080p' }, { label: '720p', value: '720p' }], defaultValue: '1080p' },
  { name: 'Duration', key: 'duration', type: 'select', options: [{ label: '5s', value: '5' }, { label: '10s', value: '10' }], defaultValue: '5' },
  { name: 'Prompt Expansion', key: 'enable_prompt_expansion', type: 'boolean', defaultValue: true },
  { name: 'Prompt Extend', key: 'prompt_extend', type: 'boolean', defaultValue: true },
  { name: 'Watermark', key: 'watermark', type: 'boolean', defaultValue: false },
  { name: 'Seed', key: 'seed', type: 'number', min: 0, max: 2147483647, step: 1, defaultValue: 123456 },
  { name: 'NSFW Checker', key: 'nsfw_checker', type: 'boolean', defaultValue: false }
];

const wanImageToVideoParams: ModelParamConfig[] = [
  { name: 'Negative Prompt', key: 'negative_prompt', type: 'text', defaultValue: '' },
  { name: 'Last Frame URL', key: 'last_frame_url', type: 'file', accept: 'image/*', defaultValue: '' },
  { name: 'Audio URL', key: 'audio_url', type: 'file', accept: 'audio/*', defaultValue: '' },
  { name: 'Resolution', key: 'resolution', type: 'select', options: [{ label: '720p', value: '720p' }, { label: '1080p', value: '1080p' }], defaultValue: '720p' },
  { name: 'Duration', key: 'duration', type: 'select', options: [{ label: '5s', value: '5' }, { label: '10s', value: '10' }], defaultValue: '5' },
  { name: 'Prompt Expansion', key: 'enable_prompt_expansion', type: 'boolean', defaultValue: true },
  { name: 'Prompt Extend', key: 'prompt_extend', type: 'boolean', defaultValue: true },
  { name: 'Watermark', key: 'watermark', type: 'boolean', defaultValue: false },
  { name: 'Seed', key: 'seed', type: 'number', min: 0, max: 2147483647, step: 1, defaultValue: 123456 },
  { name: 'NSFW Checker', key: 'nsfw_checker', type: 'boolean', defaultValue: false }
];

const wanVideoToVideoParams: ModelParamConfig[] = [
  { name: 'Resolution', key: 'resolution', type: 'select', options: [{ label: '720p', value: '720p' }, { label: '1080p', value: '1080p' }], defaultValue: '1080p' },
  { name: 'Duration', key: 'duration', type: 'select', options: [{ label: '5s', value: '5' }, { label: '10s', value: '10' }], defaultValue: '5' },
  { name: 'NSFW Checker', key: 'nsfw_checker', type: 'boolean', defaultValue: false }
];

const kling21Params: ModelParamConfig[] = [
  { name: 'Duration', key: 'duration', type: 'select', options: [{ label: '5s', value: '5' }, { label: '10s', value: '10' }], defaultValue: '5' },
  { name: 'Mode', key: 'mode', type: 'select', options: [{ label: 'Standard', value: 'std' }, { label: 'Pro', value: 'pro' }], defaultValue: 'std' }
];

const kling25Params: ModelParamConfig[] = [
  { name: 'Aspect Ratio', key: 'aspect_ratio', type: 'select', options: aspectRatioOptions, defaultValue: '16:9' },
  { name: 'Duration', key: 'duration', type: 'select', options: [{ label: '5s', value: '5' }, { label: '10s', value: '10' }], defaultValue: '5' },
  { name: 'Mode', key: 'mode', type: 'select', options: [{ label: 'Pro', value: 'pro' }], defaultValue: 'pro' }
];

const kling26Params: ModelParamConfig[] = [
  { name: 'Aspect Ratio', key: 'aspect_ratio', type: 'select', options: aspectRatioOptions, defaultValue: '16:9' },
  { name: 'Duration', key: 'duration', type: 'select', options: [{ label: '5s', value: '5' }, { label: '10s', value: '10' }], defaultValue: '5' },
  { name: 'Sound', key: 'sound', type: 'boolean', defaultValue: false },
  { name: 'Mode', key: 'mode', type: 'select', options: [{ label: 'Pro', value: 'pro' }], defaultValue: 'pro' }
];

const hailuo23Params: ModelParamConfig[] = [
  { name: 'Duration', key: 'duration', type: 'select', options: [{ label: '6s', value: '6' }, { label: '10s', value: '10' }], defaultValue: '6' },
  { name: 'Resolution', key: 'resolution', type: 'select', options: [{ label: '768P', value: '768P' }, { label: '1080P', value: '1080P' }], defaultValue: '768P' },
  { name: 'NSFW Checker', key: 'nsfw_checker', type: 'boolean', defaultValue: true }
];

const topazVideoUpscaleParams: ModelParamConfig[] = [
  { name: 'Upscale Factor', key: 'upscale_factor', type: 'select', options: [{ label: '2x', value: '2' }, { label: '4x', value: '4' }], defaultValue: '2' }
];

const grokImageToVideoParams: ModelParamConfig[] = [
  { name: 'Task ID (Optional)', key: 'task_id', type: 'text', defaultValue: '' },
  { name: 'Mode', key: 'mode', type: 'select', options: [{ label: 'Fun', value: 'fun' }, { label: 'Normal', value: 'normal' }, { label: 'Spicy', value: 'spicy' }], defaultValue: 'normal' },
  { name: 'Aspect Ratio', key: 'aspect_ratio', type: 'select', options: [{ label: '2:3', value: '2:3' }, { label: '3:2', value: '3:2' }, { label: '1:1', value: '1:1' }, { label: '16:9', value: '16:9' }, { label: '9:16', value: '9:16' }], defaultValue: '16:9' },
  { name: 'Duration', key: 'duration', type: 'select', options: [{ label: '6s', value: '6' }, { label: '10s', value: '10' }], defaultValue: '6' },
  { name: 'Resolution', key: 'resolution', type: 'select', options: [{ label: '480p', value: '480p' }, { label: '720p', value: '720p' }, {label:'1080p',value:'1080p'}], defaultValue: '480p' }
];

const grokUpscaleParams: ModelParamConfig[] = [
  {name:'Source Task ID',key:'task_id',type:'text',defaultValue:''},
  {name:'Output Resolution',key:'resolution',type:'select',options:['720p','1080p'].map(value=>({label:value,value})),defaultValue:'720p'},
];
const grokExtendParams: ModelParamConfig[] = [
  {name:'Source Task ID',key:'task_id',type:'text',defaultValue:''},
  {name:'Start time (seconds)',key:'extend_at',type:'number',min:2,step:0.1,defaultValue:2},
  {name:'Extend by',key:'extend_times',type:'select',options:['6','10'].map(value=>({label:value+'s',value})),defaultValue:'6'},
  {name:'Source Resolution (cost estimate)',key:'resolution',type:'select',options:['480p','720p'].map(value=>({label:value,value})),defaultValue:'480p'},
];

const grokImagine15Params: ModelParamConfig[] = [
  {name:'First Frame',key:'first_frame_url',type:'file',accept:'image/*',defaultValue:''},
  {name:'Last Frame',key:'last_frame_url',type:'file',accept:'image/*',defaultValue:''},
  {name:'Loop Frame',key:'loop_url',type:'file',accept:'image/*',defaultValue:''},
  {name:'Generate Audio',key:'enable_audio',type:'boolean',defaultValue:true},
  { name: 'Aspect Ratio', key: 'aspect_ratio', type: 'select', options: [{ label: 'Auto', value: 'auto' }, { label: '1:1', value: '1:1' }, { label: '16:9', value: '16:9' }, { label: '9:16', value: '9:16' }, { label: '4:3', value: '4:3' }, { label: '3:4', value: '3:4' }, { label: '3:2', value: '3:2' }, { label: '2:3', value: '2:3' }], defaultValue: 'auto' },
  { name: 'Resolution', key: 'resolution', type: 'select', options: [{ label: '480p', value: '480p' }, { label: '720p', value: '720p' }, {label:'1080p',value:'1080p'}], defaultValue: '480p' },
  { name: 'Duration', key: 'duration', type: 'slider', min: 1, max: 15, step: 1, defaultValue: 8 },
  { name: 'NSFW Checker', key: 'nsfw_checker', type: 'boolean', defaultValue: true }
];

const geminiOmniFlash11Params: ModelParamConfig[] = geminiOmniVideoParams.map((param) => (
  param.key === 'resolution'
    ? { ...param, options: [{ label: '360p', value: '360p' }, { label: '720p', value: '720p' }, { label: '1080p', value: '1080p' }, { label: '4k', value: '4k' }] }
    : { ...param }
));

const wan30Params: ModelParamConfig[] = [
  { name: 'First frame', key: 'first_frame_url', type: 'file', accept: 'image/*', defaultValue: '' },
  { name: 'Last Frame', key: 'last_frame_url', type: 'file', accept: 'image/*', defaultValue: '' },
  { name: 'Reference Images', key: 'reference_image_urls', type: 'file', accept: 'image/*', multiple: true, maxFiles: 10, defaultValue: [] },
  { name: 'Reference Videos', key: 'reference_video_urls', type: 'file', accept: 'video/*', multiple: true, maxFiles: 5, defaultValue: [] },
  { name: 'Reference Audio', key: 'reference_audio_urls', type: 'file', accept: 'audio/*', multiple: true, maxFiles: 5, defaultValue: [] },
  { name: 'Resolution', key: 'resolution', type: 'select', options: [{ label: '480p', value: '480p' }, { label: '720p', value: '720p' }, { label: '1080p', value: '1080p' }], defaultValue: '720p' },
  { name: 'Aspect Ratio', key: 'aspect_ratio', type: 'select', options: [{ label: 'Adaptive', value: 'adaptive' }, ...['16:9','4:3','1:1','3:4','9:16'].map(value=>({label:value,value}))], defaultValue: 'adaptive' },
  { name: 'Duration', key: 'duration', type: 'number', min: -1, max: 30, step: 1, defaultValue: 5, description:'2–30 seconds, or -1 for automatic duration. Input video plus output cannot exceed 30 seconds.' },
  { name: 'Generate Audio', key: 'audio', type: 'boolean', defaultValue: true },
  { name: 'Seed', key: 'seed', type: 'number', min: 0, max: 2147483647, step: 1, defaultValue: 0 },
];

const klingO3Params: ModelParamConfig[] = [
  { name: 'Duration', key: 'duration', type: 'slider', min: 1, max: 15, step: 1, defaultValue: 5 },
  { name: 'Generate Audio', key: 'audio', type: 'boolean', defaultValue: false },
  { name: 'Resolution', key: 'resolution', type: 'select', options: [{ label: '720p', value: '720p' }, { label: '1080p', value: '1080p' }, { label: '4k', value: '4k' }], defaultValue: '720p' },
  { name: 'Aspect Ratio', key: 'aspect_ratio', type: 'select', options: aspectRatioOptions, defaultValue: '16:9' },
];

const seedance25Params: ModelParamConfig[] = [
  { name: 'Last Frame', key: 'last_frame_url', type: 'file', accept: 'image/*', defaultValue: '' },
  { name: 'Reference Images', key: 'reference_image_urls', type: 'file', accept: 'image/*', multiple: true, maxFiles: 30, defaultValue: [] },
  { name: 'Reference Videos', key: 'reference_video_urls', type: 'file', accept: 'video/*', multiple: true, maxFiles: 10, defaultValue: [] },
  { name: 'Reference Audio', key: 'reference_audio_urls', type: 'file', accept: 'audio/*', multiple: true, maxFiles: 10, defaultValue: [] },
  { name: 'Generate Audio', key: 'generate_audio', type: 'boolean', defaultValue: true },
  { name: 'Return Last Frame', key: 'return_last_frame', type: 'boolean', defaultValue: false },
  { name: 'Resolution', key: 'resolution', type: 'select', options: [{ label: '480p', value: '480p' }, { label: '720p', value: '720p' }, { label: '1080p', value: '1080p' }], defaultValue: '720p' },
  { name: 'Aspect Ratio', key: 'aspect_ratio', type: 'select', options: [{ label: 'Adaptive', value: 'adaptive' }, ...aspectRatioOptions, { label: '4:3', value: '4:3' }, { label: '3:4', value: '3:4' }, { label: '21:9', value: '21:9' }], defaultValue: '16:9' },
  { name: 'Duration', key: 'duration', type: 'number', min: -1, max: 30, step: 1, defaultValue: 5, description:'4–30 seconds, or -1 for auto duration (cost unknown until completion).' },
  { name: 'Output Format', key: 'output_format', type: 'select', options: [{ label: 'MP4', value: 'mp4' }, { label: 'MOV', value: 'mov' }], defaultValue: 'mp4' },
  { name: 'Web Search', key: 'web_search', type: 'boolean', defaultValue: false },
  { name: 'NSFW Checker', key: 'nsfw_checker', type: 'boolean', defaultValue: true },
];

const happyHorse11Params: ModelParamConfig[] = [
  { name: 'Reference Images', key: 'reference_image', type: 'file', accept: 'image/*', multiple: true, maxFiles: 9, defaultValue: [] },
  { name: 'Resolution', key: 'resolution', type: 'select', options: [{ label: '720p', value: '720p' }, { label: '1080p', value: '1080p' }], defaultValue: '720p' },
  { name: 'Aspect Ratio', key: 'aspect_ratio', type: 'select', options: [{ label: '16:9', value: '16:9' }, { label: '9:16', value: '9:16' }, { label: '4:3', value: '4:3' }, { label: '3:4', value: '3:4' }, { label: '1:1', value: '1:1' }], defaultValue: '16:9' },
  { name: 'Duration', key: 'duration', type: 'slider', min: 3, max: 15, step: 1, defaultValue: 5 },
];

const grokVideoCreditEstimator: AIModel['creditEstimator'] = {
  label: 'Kie public pricing, verified 2026-10-24',
  creditsPerSecondByResolution: {'480p':2.4, '720p':4.5, '1080p':8},
};

const fixedCredits = (credits: number, label = 'Estimated from public Kie pricing', quantityParamKey?: string): AIModel['creditEstimator'] => ({
  label,
  baseCredits: credits,
  quantityParamKey,
});

const imageResolutionCredits = (values: Record<string, number>): AIModel['creditEstimator'] => ({
  label: 'Estimated from public Kie pricing',
  creditsByParam: {
    key: 'resolution',
    values,
  },
});

const imageResolutionCreditsByImageResolution = (values: Record<string, number>, quantityParamKey?: string): AIModel['creditEstimator'] => ({
  label: 'Estimated from public Kie pricing',
  creditsByParam: {
    key: 'image_resolution',
    values,
  },
  quantityParamKey,
});

const seedream4CreditEstimator = imageResolutionCreditsByImageResolution({
  '1K': 5,
  '2K': 5,
  '4K': 5,
}, 'max_images');

const seedream45CreditEstimator = fixedCredits(6.5);

const seedream5LiteCreditEstimator = fixedCredits(5.5);

const seedream5ProCreditEstimator: AIModel['creditEstimator'] = {
  label: 'Kie public pricing, verified 2026-10-24',
  creditsByParam: {key:'quality', values:{basic:7, high:14}},
};

const zImageCreditEstimator = fixedCredits(0.8);

const nanoBananaClassicCreditEstimator = fixedCredits(4);

const nanoBananaProCreditEstimator = imageResolutionCredits({'1K':18, '2K':18, '4K':24});

const nanoBanana2CreditEstimator = imageResolutionCredits({
  '1K': 8,
  '2K': 12,
  '4K': 18,
});

const gptImage2CreditEstimator = imageResolutionCredits({
  '1K': 6,
  '2K': 10,
  '4K': 16,
});

const flux2CreditEstimator = imageResolutionCredits({
  '1K': 5,
  '2K': 7,
});

const flux2FlexCreditEstimator = imageResolutionCredits({'1K':14, '2K':24});
const happyHorse10CreditEstimator: AIModel['creditEstimator'] = {creditsPerSecondByResolution:{'720p':28,'1080p':48}, label:'Kie public pricing, verified 2026-10-24'};
const wan26FlashCreditEstimator: AIModel['creditEstimator'] = {creditsPerSecondByResolution:{'720p':4,'1080p':6},multiplierByParam:{key:'audio',values:{true:2,false:1}},label:'Kie public pricing, verified 2026-10-24'};

const ideogramV3CreditEstimator: AIModel['creditEstimator'] = {
  label: 'Estimated from public Kie pricing',
  creditsByParam: {
    key: 'rendering_speed',
    values: {
      TURBO: 3.5,
      BALANCED: 7,
      QUALITY: 10,
    },
  },
  quantityParamKey: 'num_images',
};

const ideogramCharacterCreditEstimator: AIModel['creditEstimator'] = {creditsByParam:{key:'rendering_speed',values:{TURBO:12,BALANCED:18,QUALITY:24}},quantityParamKey:'num_images',label:'Kie public pricing, verified 2026-10-24'};

const wan25VideoCreditEstimator: AIModel['creditEstimator'] = {
  label: 'Estimated from public Kie pricing',
  creditsPerSecondByResolution: {
    '720p': 12,
    '1080p': 20,
  },
};

const wan27VideoCreditEstimator: AIModel['creditEstimator'] = {
  label: 'Estimated from public Kie pricing',
  creditsPerSecondByResolution: {
    '720p': 16,
    '1080p': 24,
  },
};

const wan30VideoCreditEstimator = (prime = false): AIModel['creditEstimator'] => ({
  label: 'Kie pricing; billed for source video plus output when a video is supplied',
  creditsPerSecondByResolution: prime
    ? { '480p': 12.2, '720p': 25.2, '1080p': 50.4 }
    : { '480p': 8, '720p': 16, '1080p': 32 },
  sourceVideoParamKeys: ['reference_video_urls'],
  billsSourceVideoDuration: true,
});

const geminiOmniRates = {'360p':4,'720p':9,'1080p':10,'4k':22};
const geminiOmniFlash11CreditEstimator: AIModel['creditEstimator'] = {
  label:'Kie Omni pricing checked 2026-12-10',
  creditsPerSecondByResolution:geminiOmniRates,
  sourceVideoParamKeys:['video_list'],
};
const geminiOmniEditEstimator: AIModel['creditEstimator'] = {
  ...geminiOmniFlash11CreditEstimator,sourceVideoDurationOnly:true,
};

const klingO3CreditEstimator: AIModel['creditEstimator'] = {
  label: 'Kie pricing',
  creditsPerSecondByParamCombo: {
    keys: ['resolution', 'audio'],
    values: {
      '720p|false': 15.1,
      '720p|true': 20.2,
      '1080p|false': 20.2,
      '1080p|true': 25.2,
      '4k|false': 75.5,
      '4k|true': 75.5,
    },
  },
};

const seedance25CreditEstimator: AIModel['creditEstimator'] = {
  label: 'Kie pricing; billed for source video plus output when a video is supplied',
  creditsPerSecondByResolution: {
    '480p': 28,
    '720p': 63,
    '1080p': 158,
  },
  creditsPerSecondByResolutionWithVideoInput: {
    '480p': 17,
    '720p': 38,
    '1080p': 95,
  },
  sourceVideoParamKeys: ['reference_video_urls'],
  billsSourceVideoDuration: true,
};

const happyHorse11CreditEstimator: AIModel['creditEstimator'] = {
  label: 'Kie pricing',
  creditsPerSecondByResolution: {
    '720p': 22.5,
    '1080p': 29,
  },
};

const seedanceV1LiteCreditEstimator: AIModel['creditEstimator'] = {
  label: 'Estimated from public Kie pricing',
  creditsPerSecondByResolution: {
    '480p': 2,
    '720p': 4.5,
    '1080p': 10,
  },
};

const seedanceV1ProCreditEstimator: AIModel['creditEstimator'] = {
  label: 'Estimated from public Kie pricing',
  creditsPerSecondByResolution: {
    '480p': 2.8,
    '720p': 6,
    '1080p': 14,
  },
};

const seedance15CreditEstimator: AIModel['creditEstimator'] = {
  label: 'Estimated from public Kie pricing',
  creditsPerSecondByResolution: {
    '480p': 1.75,
    '720p': 3.5,
    '1080p': 7.5,
  },
  multiplierByParam: {
    key: 'generate_audio',
    values: {
      true: 2,
      false: 1,
    },
  },
};

const seedance2CreditEstimator: AIModel['creditEstimator'] = {
  label: 'Estimated from public Kie pricing',
  creditsPerSecondByResolution: {
    '480p': 19,
    '720p': 41,
    '1080p': 102,
  },
  creditsPerSecondByResolutionWithVideoInput: {
    '480p': 11.5,
    '720p': 25,
    '1080p': 62,
  },
  sourceVideoParamKeys: ['reference_video_urls'],
  billsSourceVideoDuration: true,
};

const seedance2MiniCreditEstimator: AIModel['creditEstimator'] = {
  label: 'Estimated from public Kie pricing',
  creditsPerSecondByResolution: {
    '480p': 3.8,
    '720p': 8.2,
  },
  creditsPerSecondByResolutionWithVideoInput: {
    '480p': 2.4,
    '720p': 5,
  },
  sourceVideoParamKeys: ['reference_video_urls'],
  billsSourceVideoDuration: true,
};

const pixverseCreditEstimator: AIModel['creditEstimator'] = {
  label: 'Estimated from public Kie pricing',
  creditsPerSecondByParamCombo: {
    keys: ['quality', 'generate_audio_switch'],
    values: {
      '360p|false': 4,
      '360p|true': 5.6,
      '540p|false': 5.6,
      '540p|true': 7.2,
      '720p|false': 7.2,
      '720p|true': 9.6,
      '1080p|false': 14.4,
      '1080p|true': 18.4,
    },
  },
};

const pixverseReferenceCreditEstimator = pixverseCreditEstimator;

const minimaxH3CreditsPerSecondByResolution = {
  '768P': 8,
  '2K': 13,
};

const minimaxH3CreditEstimator: AIModel['creditEstimator'] = {
  label: 'Estimated from public Kie pricing',
  creditsPerSecond: 13,
  creditsPerSecondByResolution: minimaxH3CreditsPerSecondByResolution,
};

const minimaxH3ReferenceCreditEstimator: AIModel['creditEstimator'] = {
  label: 'Estimated from public Kie pricing; input video duration billed separately',
  creditsPerSecond: 13,
  creditsPerSecondByResolution: minimaxH3CreditsPerSecondByResolution,
  additionalCreditsByQuantity: {
    key: 'reference_image_urls',
    unitCredits: 4,
    freeQuantity: 5,
  },
  sourceVideoParamKeys: ['reference_video_urls'],
  billsSourceVideoDuration: true,
};

const hailuo02StandardCreditEstimator: AIModel['creditEstimator'] = {
  label: 'Estimated from public Kie pricing',
  creditsPerSecond: 5,
};

const hailuo02StandardImageCreditEstimator: AIModel['creditEstimator'] = {
  label: 'Estimated from public Kie pricing',
  creditsPerSecondByResolution: { '512P': 2, '768P': 5 },
};

const hailuo02ProCreditEstimator: AIModel['creditEstimator'] = {
  label: 'Estimated from public Kie pricing',
  creditsPerSecond: 9.5,
};

const hailuo23StandardCreditEstimator: AIModel['creditEstimator'] = {
  label: 'Estimated from public Kie pricing',
  creditsByParamCombo: {
    keys: ['duration', 'resolution'],
    values: { '6|768P': 30, '10|768P': 50, '6|1080P': 50 },
  },
};

const hailuo23ProCreditEstimator: AIModel['creditEstimator'] = {
  label: 'Estimated from public Kie pricing',
  creditsByParamCombo: {
    keys: ['duration', 'resolution'],
    values: { '6|768P': 45, '10|768P': 90, '6|1080P': 80 },
  },
};

const kling25CreditEstimator: AIModel['creditEstimator'] = {
  label: 'Estimated from public Kie pricing',
  creditsPerSecond: 8.4,
};

const kling21StandardCreditEstimator: AIModel['creditEstimator'] = {
  label: 'Estimated from public Kie pricing',
  creditsPerSecond: 5,
};

const kling21ProCreditEstimator: AIModel['creditEstimator'] = {
  label: 'Estimated from public Kie pricing',
  creditsPerSecond: 10,
};

const kling21MasterCreditEstimator: AIModel['creditEstimator'] = {
  label: 'Estimated from public Kie pricing',
  creditsPerSecond: 32,
};

const wan26CreditEstimator: AIModel['creditEstimator'] = {
  label: 'Estimated from public Kie pricing',
  creditsByParamCombo: {
    keys: ['duration', 'resolution'],
    values: {
      '5|720p': 70, '10|720p': 140, '15|720p': 210,
      '5|1080p': 105, '10|1080p': 210, '15|1080p': 315,
    },
  },
};

const wan27ImageCreditEstimator = fixedCredits(4.8, 'Estimated from public Kie pricing', 'n');

const wan27ImageProCreditEstimator = fixedCredits(12, 'Estimated from public Kie pricing', 'n');

const qwenImageCreditEstimator: AIModel['creditEstimator'] = {
  label: 'Estimated from public Kie pricing',
  creditsByParam: {
    key: 'image_size',
    values: {
      square: 1.048576,
      square_hd: 4.194304,
      portrait_4_3: 3.145728,
      portrait_16_9: 2.359296,
      landscape_4_3: 3.145728,
      landscape_16_9: 2.359296,
    },
    fallback: 4.194304,
  },
};

const qwenImageEditCreditEstimator = fixedCredits(4);
const qwenImageEditMegapixelCreditEstimator = undefined; // Kie charges 5 credits/MP; source/output dimensions are not measured here.

const qwenImage3CreditEstimator = fixedCredits(4.8);

const seedream3CreditEstimator = fixedCredits(3.5);

const gptImage15CreditEstimator: AIModel['creditEstimator'] = {
  label: 'Estimated from public Kie pricing',
  creditsByParam: {
    key: 'quality',
    values: { medium: 4, high: 22 },
    fallback: 4,
  },
};

const qwenImage2CreditEstimator = fixedCredits(5.6);

const grokImagineImageCreditEstimator = fixedCredits(4);

const topazImageCreditEstimator = undefined; // Output dimensions are needed to distinguish 2K (10 credits) from 4K (20 credits).

const grokVideoUpscaleCreditEstimator: AIModel['creditEstimator'] = {creditsByParam:{key:'resolution',values:{'720p':10}},label:'Kie public pricing; 1080p requires the source resolution to distinguish 20 vs 30 credits'};

const grokImagineImage2CreditEstimator = fixedCredits(4);

const nanoBanana2LiteCreditEstimator = fixedCredits(4);

const qwenImage3ProCreditEstimator: AIModel['creditEstimator'] = {
  label: 'Estimated from public Kie pricing',
  creditsByParam: {
    key: 'resolution',
    values: {
      '1K': 6.4,
      '2K': 12,
    },
    fallback: 6.4,
  },
  additionalCreditsByQuantity: {
    key: 'image_urls',
    unitCredits: 0.5,
  },
};

const kling30CreditEstimator: AIModel['creditEstimator'] = {
  label: 'Estimated from public Kie pricing',
  creditsPerSecondByParamCombo: {
    keys: ['mode', 'sound'],
    values: {
      'std|false': 14,
      'std|true': 20,
      'pro|false': 18,
      'pro|true': 27,
      '4K|false': 67,
      '4K|true': 67,
    },
  },
};

const kling30TurboCreditEstimator: AIModel['creditEstimator'] = {
  label: 'Estimated from public Kie pricing',
  creditsPerSecondByParam: {
    key: 'resolution',
    values: {
      '720p': 18,
      '1080p': 22.5,
    },
    fallback: 18,
  },
};

const kling26CreditEstimator: AIModel['creditEstimator'] = {
  label: 'Estimated from public Kie pricing',
  creditsPerSecondByParam: {
    key: 'mode',
    values: {
      pro: 11,
    },
    fallback: 11,
  },
  multiplierByParam: {
    key: 'sound',
    values: {
      true: 2,
      false: 1,
    },
  },
};

const veo31CreditEstimator: AIModel['creditEstimator'] = {
  label: 'Kie public pricing including HD upgrade, verified 2026-10-24',
  creditsByParamCombo: {keys:['model','resolution'],values:{
    'veo3_lite|720p':30, 'veo3_lite|1080p':35, 'veo3_lite|4k':150,
    'veo3_fast|720p':60, 'veo3_fast|1080p':65, 'veo3_fast|4k':180,
    'veo3|720p':250, 'veo3|1080p':255, 'veo3|4k':370,
  }},
};

const veo31ExtendCreditEstimator: AIModel['creditEstimator'] = {
  label: 'Kie public pricing, verified 2026-10-24',
  creditsByParam: {key:'model',values:{lite:30,veo3_lite:30,veo3_fast:60,veo3:250}},
};

const geminiOmniCreditEstimator = geminiOmniFlash11CreditEstimator;

const geminiOmniIdCreditEstimator = undefined; // No current public price for Character ID / Audio ID creation.

const grokTextToImageParams: ModelParamConfig[] = [
  { name: 'Aspect Ratio', key: 'aspect_ratio', type: 'select', options: [{ label: '2:3', value: '2:3' }, { label: '3:2', value: '3:2' }, { label: '1:1', value: '1:1' }, { label: '9:16', value: '9:16' }, { label: '16:9', value: '16:9' }], defaultValue: '3:2' }
];

const fluxImageToImageParams: ModelParamConfig[] = [
  { name: 'Aspect Ratio', key: 'aspect_ratio', type: 'select', options: [{ label: '1:1', value: '1:1' }, { label: '16:9', value: '16:9' }, { label: '9:16', value: '9:16' }, { label: '4:3', value: '4:3' }, { label: '3:4', value: '3:4' }], defaultValue: '1:1' },
  { name: 'Resolution', key: 'resolution', type: 'select', options: [{ label: '1K', value: '1K' }, { label: '2K', value: '2K' }], defaultValue: '1K' },
  { name: 'NSFW Checker', key: 'nsfw_checker', type: 'boolean', defaultValue: false }
];

const topazImageUpscaleParams: ModelParamConfig[] = [
  { name: 'Upscale Factor', key: 'upscale_factor', type: 'select', options: [{ label: '2x', value: '2' }, { label: '4x', value: '4' }], defaultValue: '2' }
];

const ideogramParams: ModelParamConfig[] = [
  { name: 'Rendering Speed', key: 'rendering_speed', type: 'select', options: [{ label: 'Turbo', value: 'TURBO' }, { label: 'Balanced', value: 'BALANCED' }, { label: 'Quality', value: 'QUALITY' }], defaultValue: 'BALANCED' },
  { name: 'Style', key: 'style', type: 'select', options: [{ label: 'Auto', value: 'AUTO' }, { label: 'General', value: 'GENERAL' }, { label: 'Realistic', value: 'REALISTIC' }, { label: 'Design', value: 'DESIGN' }, { label: 'Anime', value: 'ANIME' }], defaultValue: 'AUTO' },
  { name: 'Image Size', key: 'image_size', type: 'select', options: [{ label: 'Square HD', value: 'square_hd' }, { label: 'Square', value: 'square' }, { label: 'Portrait 4:3', value: 'portrait_4_3' }, { label: 'Portrait 16:9', value: 'portrait_16_9' }, { label: 'Landscape 4:3', value: 'landscape_4_3' }, { label: 'Landscape 16:9', value: 'landscape_16_9' }], defaultValue: 'square_hd' },
  { name: 'Expand Prompt', key: 'expand_prompt', type: 'boolean', defaultValue: true },
  { name: 'Seed', key: 'seed', type: 'number', min: 0, max: 2147483647, step: 1, defaultValue: 123456 },
  { name: 'Negative Prompt', key: 'negative_prompt', type: 'text', defaultValue: '' }
];

const ideogramEditParams: ModelParamConfig[] = [
  { name: 'Mask URL', key: 'mask_url', type: 'file', accept: 'image/*', defaultValue: '' },
  { name: 'Rendering Speed', key: 'rendering_speed', type: 'select', options: [{ label: 'Turbo', value: 'TURBO' }, { label: 'Balanced', value: 'BALANCED' }, { label: 'Quality', value: 'QUALITY' }], defaultValue: 'BALANCED' },
  { name: 'Style', key: 'style', type: 'select', options: [{ label: 'Auto', value: 'AUTO' }, { label: 'General', value: 'GENERAL' }, { label: 'Realistic', value: 'REALISTIC' }, { label: 'Design', value: 'DESIGN' }, { label: 'Anime', value: 'ANIME' }], defaultValue: 'AUTO' },
  { name: 'Expand Prompt', key: 'expand_prompt', type: 'boolean', defaultValue: true },
  { name: 'Number of Images', key: 'num_images', type: 'select', options: [{ label: '1', value: '1' }, { label: '2', value: '2' }, { label: '4', value: '4' }], defaultValue: '1' },
  { name: 'Seed', key: 'seed', type: 'number', min: 0, max: 2147483647, step: 1, defaultValue: 123456 }
];

const gptImage15Params: ModelParamConfig[] = [
  { name: 'Aspect Ratio', key: 'aspect_ratio', type: 'select', options: [{ label: '1:1', value: '1:1' }, { label: '3:2', value: '3:2' }, { label: '2:3', value: '2:3' }, { label: '16:9', value: '16:9' }, { label: '9:16', value: '9:16' }], defaultValue: '1:1' },
  { name: 'Quality', key: 'quality', type: 'select', options: [{ label: 'Medium', value: 'medium' }, { label: 'High', value: 'high' }], defaultValue: 'medium' }
];

const gptImage2Params: ModelParamConfig[] = [
  {name:'Aspect Ratio',key:'aspect_ratio',type:'select',options:['auto','1:1','2:3','3:2','16:9','9:16','4:3','3:4','4:5','5:4','21:9','9:21','1:2','2:1','1:3','3:1'].map(value=>({label:value,value})),defaultValue:'auto'},
  {name:'Resolution',key:'resolution',type:'select',options:['1K','2K','4K'].map(value=>({label:value,value})),defaultValue:'1K'},
  {name:'Background',key:'background',type:'select',options:['auto','opaque','transparent'].map(value=>({label:value,value})),defaultValue:'auto'},
];

const qwenImageToImageParams: ModelParamConfig[] = [
  { name: 'Strength', key: 'strength', type: 'slider', min: 0, max: 1, step: 0.05, defaultValue: 0.8 },
  { name: 'Output Format', key: 'output_format', type: 'select', options: [{ label: 'PNG', value: 'png' }, { label: 'JPG', value: 'jpg' }], defaultValue: 'png' },
  { name: 'Acceleration', key: 'acceleration', type: 'select', options: [{ label: 'None', value: 'none' }, { label: 'Regular', value: 'regular' }, { label: 'High', value: 'high' }], defaultValue: 'none' },
  { name: 'Negative Prompt', key: 'negative_prompt', type: 'text', defaultValue: 'blurry, ugly' },
  { name: 'Inference Steps', key: 'num_inference_steps', type: 'number', min: 1, max: 50, step: 1, defaultValue: 30 },
  { name: 'Guidance Scale', key: 'guidance_scale', type: 'number', min: 0, max: 20, step: 0.1, defaultValue: 2.5 },
  { name: 'Safety Checker', key: 'enable_safety_checker', type: 'boolean', defaultValue: true }
];

const qwenImage3Params: ModelParamConfig[] = [
  { name: 'Resolution', key: 'resolution', type: 'select', options: [{ label: '1K', value: '1K' }, { label: '2K', value: '2K' }], defaultValue: '1K' },
  { name: 'Aspect Ratio', key: 'aspect_ratio', type: 'select', options: [{ label: 'Auto', value: 'auto' }, ...aspectRatioOptions, { label: '4:3', value: '4:3' }, { label: '3:4', value: '3:4' }], defaultValue: 'auto' },
];

const qwenImage3ImageParams: ModelParamConfig[] = [
  { name: 'Reference Images', key: 'image_urls', type: 'file', accept: 'image/*', multiple: true, maxFiles: 10, defaultValue: [] },
  ...qwenImage3Params,
];

const qwenImageEditParams: ModelParamConfig[] = [
  { name: 'Image Size', key: 'image_size', type: 'select', options: [{ label: 'Square HD', value: 'square_hd' }, { label: 'Square', value: 'square' }, { label: 'Portrait 4:3', value: 'portrait_4_3' }, { label: 'Portrait 16:9', value: 'portrait_16_9' }, { label: 'Landscape 4:3', value: 'landscape_4_3' }, { label: 'Landscape 16:9', value: 'landscape_16_9' }], defaultValue: 'landscape_4_3' },
  { name: 'Output Format', key: 'output_format', type: 'select', options: [{ label: 'PNG', value: 'png' }, { label: 'JPG', value: 'jpg' }], defaultValue: 'png' },
  { name: 'Acceleration', key: 'acceleration', type: 'select', options: [{ label: 'None', value: 'none' }, { label: 'Regular', value: 'regular' }, { label: 'High', value: 'high' }], defaultValue: 'none' },
  { name: 'Inference Steps', key: 'num_inference_steps', type: 'number', min: 1, max: 50, step: 1, defaultValue: 25 },
  { name: 'Guidance Scale', key: 'guidance_scale', type: 'number', min: 0, max: 20, step: 0.1, defaultValue: 4 },
  { name: 'Safety Checker', key: 'enable_safety_checker', type: 'boolean', defaultValue: true },
  { name: 'Negative Prompt', key: 'negative_prompt', type: 'text', defaultValue: 'blurry, ugly' }
];

const qwen2ImageEditParams: ModelParamConfig[] = [
  { name: 'Image Size', key: 'image_size', type: 'select', options: [{ label: '1:1', value: '1:1' }, { label: '16:9', value: '16:9' }, { label: '9:16', value: '9:16' }, { label: '4:3', value: '4:3' }, { label: '3:4', value: '3:4' }], defaultValue: '16:9' },
  { name: 'Output Format', key: 'output_format', type: 'select', options: [{ label: 'PNG', value: 'png' }, { label: 'JPG', value: 'jpg' }], defaultValue: 'png' },
  { name: 'Seed', key: 'seed', type: 'number', min: 0, max: 2147483647, step: 1, defaultValue: 0 }
];

const nanoBananaParams: ModelParamConfig[] = [
  { name: 'Aspect Ratio', key: 'aspect_ratio', type: 'select', options: [{ label: '1:1', value: '1:1' }, { label: '1:4', value: '1:4' }, { label: '1:8', value: '1:8' }, { label: '2:3', value: '2:3' }, { label: '3:2', value: '3:2' }, { label: '3:4', value: '3:4' }, { label: '4:1', value: '4:1' }, { label: '4:3', value: '4:3' }, { label: '4:5', value: '4:5' }, { label: '5:4', value: '5:4' }, { label: '8:1', value: '8:1' }, { label: '9:16', value: '9:16' }, { label: '16:9', value: '16:9' }, { label: '21:9', value: '21:9' }, { label: 'Auto', value: 'auto' }], defaultValue: 'auto' },
  { name: 'Resolution', key: 'resolution', type: 'select', options: [{ label: '1K', value: '1K' }, { label: '2K', value: '2K' }, { label: '4K', value: '4K' }], defaultValue: '1K' },
  { name: 'Output Format', key: 'output_format', type: 'select', options: [{ label: 'JPG', value: 'jpg' }, { label: 'PNG', value: 'png' }], defaultValue: 'jpg' }
];

const nanoBananaClassicParams: ModelParamConfig[] = [
  { name: 'Image Size', key: 'image_size', type: 'select', options: [{ label: '1:1', value: '1:1' }, { label: '16:9', value: '16:9' }, { label: '9:16', value: '9:16' }, { label: '4:3', value: '4:3' }, { label: '3:4', value: '3:4' }], defaultValue: '1:1' },
  { name: 'Output Format', key: 'output_format', type: 'select', options: [{ label: 'PNG', value: 'png' }, { label: 'JPG', value: 'jpg' }], defaultValue: 'png' }
];

const geminiVoiceOptions = [
  ['Zephyr','Bright'],['Puck','Upbeat'],['Charon','Informative'],['Kore','Firm'],['Fenrir','Excitable'],['Leda','Youthful'],['Orus','Firm'],['Aoede','Breezy'],['Callirrhoe','Easy-going'],['Autonoe','Bright'],['Enceladus','Breathy'],['Iapetus','Clear'],['Umbriel','Easy-going'],['Algieba','Smooth'],['Despina','Smooth'],['Erinome','Clear'],['Algenib','Gravelly'],['Rasalgethi','Informative'],['Laomedeia','Upbeat'],['Achernar','Soft'],['Alnilam','Firm'],['Schedar','Even'],['Gacrux','Mature'],['Pulcherrima','Forward'],['Achird','Friendly'],['Zubenelgenubi','Casual'],['Vindemiatrix','Gentle'],['Sadachbia','Lively'],['Sadaltager','Knowledgeable'],['Sulafat','Warm'],
].map(([value,tone])=>({label:`${value} — ${tone}`,value,description:tone}));
const elevenVoiceOptions = [
  ['Rachel','Calm, conversational'],['Drew','Well-rounded, news'],['Clyde','Deep, intense character'],['Antoni','Warm, well-rounded'],['Aria','Expressive, social'],['Arnold','Crisp narration'],['Charlotte','British, seductive'],['Dave','Conversational British'],['Domi','Strong, energetic'],['Dorothy','Pleasant British'],['Elli','Emotional, youthful'],['Emily','Calm American'],['Ethan','Soft American'],['Fin','Old Irish storyteller'],['Freya','Expressive American'],['Gigi','Young, animated'],['Giovanni','Italian, warm'],['Glinda','Witch character'],['Grace','Gentle Southern'],['James','Calm British'],['Jeremy','Excited narrator'],['Jessie','Raspy character'],['Joseph','British narrator'],['Josh','Deep American'],['Michael','Calm, seasoned'],['Mimi','Soft Australian'],['Nicole','Whispery, audiobook'],['Patrick','Shouty character'],['Paul','Authoritative news'],['Sam','Raspy American'],['Serena','Pleasant, interactive'],['Thomas','Calm, meditative'],
].map(([value,tone])=>({label:`${value} — ${tone}`,value,description:tone}));
const geminiTtsParams: ModelParamConfig[] = [
  { name: 'Voice', key: 'voice_name', type: 'select', options: geminiVoiceOptions, defaultValue: 'Zephyr' },
  { name: 'Speaking style', key: 'style', type: 'text', defaultValue: 'Warm, natural and clear.', description: 'Describe tone, pace, emotion, accent and delivery in natural language.' },
  { name: 'Creativity', key: 'temperature', type: 'slider', min: 0, max: 2, step: 0.1, defaultValue: 1 },
];
const elevenTtsParams: ModelParamConfig[] = [
  { name: 'Voice', key: 'voice', type: 'select', options: elevenVoiceOptions, defaultValue: 'Rachel' },
  { name: 'Stability', key: 'stability', type: 'slider', min: 0, max: 1, step: 0.05, defaultValue: 0.5 },
  { name: 'Similarity', key: 'similarity_boost', type: 'slider', min: 0, max: 1, step: 0.05, defaultValue: 0.75 },
  { name: 'Style exaggeration', key: 'style', type: 'slider', min: 0, max: 1, step: 0.05, defaultValue: 0 },
  { name: 'Speed', key: 'speed', type: 'slider', min: 0.7, max: 1.2, step: 0.05, defaultValue: 1 },
];

const seedance25FlashParams: ModelParamConfig[] = seedance25Params.map(p => p.key === 'resolution' ? {...p, options: p.options?.filter(o => o.value !== '1080p')} : p.key === 'reference_image_urls' ? {...p, maxFiles:10} : ['reference_video_urls','reference_audio_urls'].includes(p.key) ? {...p,maxFiles:5} : p).filter(p => !['output_format','web_search','nsfw_checker'].includes(p.key));
const seedance25FlashCreditEstimator: AIModel['creditEstimator'] = {label:'Kie public pricing 2026-11-28',creditsPerSecondByResolution:{'480p':18.5,'720p':41},creditsPerSecondByResolutionWithVideoInput:{'480p':11.5,'720p':25.5},sourceVideoParamKeys:['reference_video_urls'],billsSourceVideoDuration:true};
const magiBase: ModelParamConfig[] = [
 {name:'Duration',key:'duration',type:'slider',min:4,max:30,step:1,defaultValue:5},
 {name:'Resolution',key:'resolution',type:'select',options:[{label:'1080p',value:'1080p'}],defaultValue:'1080p'},
 {name:'Generate audio',key:'generate_audio',type:'boolean',defaultValue:true},
 {name:'Seed',key:'seed',type:'number',min:0,max:2147483647,step:1,defaultValue:''},
];
const magiRatio: ModelParamConfig = {name:'Aspect ratio',key:'aspect_ratio',type:'select',options:['21:9','16:9','4:3','1:1','3:4','9:16'].map(value=>({label:value,value})),defaultValue:'16:9'};
const magiFamily = {provider:'Sand AI',familyId:'magi-2',familyName:'MAGI-2',creditEstimator:{creditsPerSecond:17.6,label:'Kie MAGI-2 · 2027-01-02'}};
// November 2026 catalog: documented endpoints; unknown prices intentionally omitted.
const novSelect = (name:string,key:string,values:(string|number)[],defaultValue: string|number=values[0]): ModelParamConfig => ({name,key,type:'select',options:values.map(value=>({label:String(value),value})),defaultValue});
const novemberModels: AIModel[] = [];
for (const tier of ['fast','pro']) {
 const fast=tier==='fast';
 for(const mode of ['text-to-video','image-to-video'] as const){
 const image=mode==='image-to-video';
 novemberModels.push({id:'ltx/2-5-'+tier+'-'+mode,name:'LTX 2.5 '+tier+' '+mode,provider:'LTX',familyId:'ltx-25-'+tier,familyName:'LTX 2.5 '+(fast?'Fast':'Pro'),modeName:mode,category:mode,supportsImageUpload:image,requiresImageInput:image,imageInputKey:image?'image_url':undefined,imageInputMode:'single',params:[novSelect('Resolution','resolution',fast?['720p','1080p','1440p']:['720p','1080p'],'1080p'),novSelect('FPS','fps',[24,25,48,50]),novSelect('Duration','duration',fast?[6,8,10,12,14,16,18,20]:[6,8,10],10),...(!image?[novSelect('Aspect ratio','aspect_ratio',['16:9','9:16'])]:[])],creditEstimator:{creditsPerSecondByResolution:fast?{'720p':10.8,'1080p':15.6,'1440p':22.8}:{'720p':14.4,'1080p':20.4}}});
 }
}
for(const mode of ['text-to-image','image-to-image'] as const){
 const edit=mode==='image-to-image';
 novemberModels.push({id:'seedream/5-5-'+mode,name:'Seedream 5.5 '+mode,provider:'Bytedance',familyId:'seedream-55',familyName:'Seedream 5.5',modeName:mode,category:mode,supportsImageUpload:edit,requiresImageInput:edit,imageInputKey:'image_urls',imageInputMode:'array',params:[novSelect('Size','size',['1K','1.5K','2K'],'2K'),novSelect('Aspect ratio','aspect_ratio',['1:1','16:9','9:16','4:3','3:4']),novSelect('Output format','output_format',['png','jpg']),novSelect('Background','background',['auto'])],creditEstimator:{creditsByParam:{key:'size',values:{'1K':3.6,'1.5K':3.6,'2K':6.3}},...(edit?{additionalCreditsByQuantity:{key:'image_urls',unitCredits:1.44}}:{})},description:edit?'Output: 3.6 credits at 1K/1.5K or 6.3 at 2K; plus 1.44 per input image.':''});
 for(const tier of ['flare','sunburst','economy']){
 novemberModels.push({id:'gpt-image-2-6/'+tier+'-'+mode,name:'GPT Image 2.6 '+tier+' '+mode,provider:'OpenAI',familyId:'gpt-image-26-'+tier,familyName:'GPT Image 2.6 '+tier,modeName:mode,category:mode,supportsImageUpload:edit,requiresImageInput:edit,imageInputKey:'input_urls',imageInputMode:'array',params:[novSelect('Aspect ratio','aspect_ratio',['auto','1:1','16:9','9:16']),...(tier==='economy'?[]:[novSelect('Resolution','resolution',['1K','2K','4K'])]),novSelect('Background','background',['auto']),novSelect('Output format','output_format',['png'])],creditEstimator:tier==='economy'?{baseCredits:5}:undefined,description:tier==='economy'?'5 credits per 1K image.':'Final cost depends on provider billing; no unverified estimate.'});
 }
 novemberModels.push({id:'kling-4-0/image',name:'Kling Image 4.0 '+mode,provider:'Kuaishou',familyId:'kling-image-4',familyName:'Kling Image 4.0',modeName:mode,category:mode,supportsImageUpload:edit,requiresImageInput:edit,imageInputKey:'image_urls',imageInputMode:'array',params:[novSelect('Resolution','resolution',['2k','4k','8k']),novSelect('Mode','mode',['default','series']),novSelect('Aspect ratio','aspect_ratio',['auto','1:1','16:9','9:16']),novSelect('Count','count',[1])]});
}
novemberModels.push({id:'kling-4-0/long-image',name:'Kling 4.0 Long Image (Ecommerce)',provider:'Kuaishou',category:'image-to-image',supportsImageUpload:true,requiresImageInput:true,imageInputKey:'image_urls',imageInputMode:'array',params:[novSelect('Skill','skill',['ecommerce']),novSelect('Length','length',['short','medium','long'],'medium'),novSelect('Resolution','resolution',['1k','2k'],'2k')],creditEstimator:{creditsByParamCombo:{keys:['length','resolution'],values:{'short|1k':42.5,'short|2k':51,'medium|1k':84.5,'medium|2k':99,'long|1k':141,'long|2k':155}},additionalCreditsByQuantity:{key:'image_urls',unitCredits:0.5}}});
for(const mode of ['text-to-video','image-to-video'] as const){
 const image=mode==='image-to-video';
 novemberModels.push({id:'kling-4.0/flash-keyframe-to-video',name:'Kling 4.0 Flash '+mode,provider:'Kuaishou',familyId:'kling-4-flash',familyName:'Kling 4.0 Flash',modeName:mode,category:mode,supportsImageUpload:image,requiresImageInput:image,imageInputKey:'first_frame_url',imageInputMode:'single',params:[{name:'Duration',key:'duration',type:'slider',min:3,max:20,step:1,defaultValue:5},novSelect('Resolution','resolution',['720p']),novSelect('Aspect ratio','aspect_ratio',['16:9','auto','9:16'])]});
}
novemberModels.push({id:'kling-4.0/flash-reference-to-video',name:'Kling 4.0 Flash Reference',provider:'Kuaishou',familyId:'kling-4-flash',familyName:'Kling 4.0 Flash',modeName:'Reference',category:'image-to-video',supportsImageUpload:true,supportsVideoUpload:true,imageInputKey:'image_urls',imageInputMode:'array',videoInputKey:'video_urls',videoInputMode:'array',params:kling40ReferenceParams.filter(p=>p.key!=='hdr').map(p=>p.key==='duration'?{...p,max:20}:p.key==='resolution'?novSelect('Resolution','resolution',['720p']):p)});
novemberModels.push({id:'ltx/2-5-fast-audio-to-video',name:'LTX 2.5 Fast Audio to Video',provider:'LTX',familyId:'ltx-25-fast',familyName:'LTX 2.5 Fast',modeName:'Audio to Video',category:'image-to-video',supportsImageUpload:true,imageInputKey:'image_url',imageInputMode:'single',params:[{name:'Audio',key:'audio_url',type:'file',accept:'audio/*',defaultValue:''},novSelect('Resolution','resolution',['720p','1080p','1440p'],'1080p'),novSelect('FPS','fps',[24,25,48,50])],description:'Billed by actual audio/output duration: 10.8 / 15.6 / 22.8 credits per second. Estimate unavailable until audio duration is known.'});
novemberModels.push({id:'seedream/5-5-layer-decomposition',name:'Seedream 5.5 Layer Decomposition',provider:'Bytedance',familyId:'seedream-55',familyName:'Seedream 5.5',modeName:'Layers',category:'image-to-image',supportsImageUpload:true,requiresImageInput:true,imageInputKey:'image_url',imageInputMode:'single',allowsPromptlessGeneration:true,params:[novSelect('Size','size',['auto','1K','1.5K','2K']),novSelect('Output format','output_format',['png']),{name:'Maximum images',key:'max_images',type:'number',min:2,max:30,step:1,defaultValue:10},{name:'Text recognition',key:'text_recognition',type:'boolean',defaultValue:false}],description:'Input fee plus actual returned layers; final cost varies.'});
for(const mode of ['text-to-video','image-to-video','video-to-video'] as const){
 const edit=mode==='video-to-video';
 novemberModels.push({id:'google/gemini-omni-flash-1-2',name:'Gemini Omni 1.2 Flash '+mode,provider:'Google',familyId:'google-gemini-omni-flash-1-2',familyName:'Gemini Omni 1.2 Flash',modeName:mode,category:mode,supportsImageUpload:true,supportsVideoUpload:edit,requiresVideoInput:edit,imageInputKey:'image_urls',imageInputMode:'array',params:[
   {name:'Reference images',key:'image_urls',type:'file',accept:'image/*',multiple:true,maxFiles:mode==='image-to-video'?5:6,defaultValue:[]},
   {name:'Character IDs',key:'character_ids',type:'text',defaultValue:''},
   novSelect('Resolution','resolution',['360p','720p','1080p','4k'],'720p'),novSelect('Aspect ratio','aspect_ratio',['16:9','9:16']),...(!edit?[{name:'Duration',key:'duration',type:'slider' as const,min:3,max:15,step:1,defaultValue:8},{name:'First frame',key:'first_frame_url',type:'file' as const,accept:'image/*',defaultValue:''},{name:'Last frame',key:'last_frame_url',type:'file' as const,accept:'image/*',defaultValue:''}]:[])],creditEstimator:edit?geminiOmniEditEstimator:geminiOmniFlash11CreditEstimator,requiresImageInput:mode==='image-to-video'});
}
for(const m of novemberModels){
 if(m.id.startsWith('kling-4.0/flash-')) m.creditEstimator={creditsPerSecondByResolution:{'720p':17},creditsPerSecondByResolutionWithVideoInput:{'720p':11.3},sourceVideoParamKeys:['video_urls'],billsSourceVideoDuration:true,minimumSourceDurationIsOutput:true};
}
export const SUPPORTED_MODELS: AIModel[] = [
 ...novemberModels,
 ...decemberModels,
 { ...magiFamily,id:'magi-2/text-to-video',name:'MAGI-2 Text to Video',modeName:'Text to Video',category:'text-to-video',params:[...magiBase,magiRatio]},
 { ...magiFamily,id:'magi-2/image-to-video',name:'MAGI-2 Image to Video',modeName:'Image to Video',category:'image-to-video',supportsImageUpload:true,requiresImageInput:true,imageInputKey:'first_frame_url',imageInputMode:'single',params:[...magiBase,{name:'First frame (required)',key:'first_frame_url',type:'file',accept:'image/*',defaultValue:''},{name:'Last frame',key:'last_frame_url',type:'file',accept:'image/*',defaultValue:''}]},
 { ...magiFamily,id:'magi-2/reference-to-video',name:'MAGI-2 Reference',description:'Attach 1–10 images, up to 5 videos or up to 5 audio clips in any combination. Clips must be 2–30 s each, total ≤30 s per media type.',modeName:'Reference to Video',category:'image-to-video',supportsImageUpload:true,supportsVideoUpload:true,imageInputKey:'reference_image_urls',imageInputMode:'array',videoInputKey:'reference_video_urls',videoInputMode:'array',params:[...magiBase,magiRatio,...(['image','video','audio'] as const).map(kind=>({name:'Reference '+kind,key:'reference_'+kind+'_urls',type:'file' as const,accept:kind+'/*',multiple:true,maxFiles:kind==='image'?10:5,defaultValue:[]}))]},
 {id:'kie/image-upscale',name:'Kie Image Upscaler',provider:'Kie',category:'image-to-image',supportsImageUpload:true,requiresImageInput:true,allowsPromptlessGeneration:true,imageInputKey:'image_url',imageInputMode:'single',params:[{name:'Upscale factor',key:'upscale_factor',type:'select',options:['1','2','4','8'].map(value=>({label:value+'×',value})),defaultValue:'2'}],description:'Price depends on output pixels; maximum 67 MP.'},
 {id:'video/upscale',name:'Kie Video Upscaler',provider:'Kie',category:'video-to-video',supportsVideoUpload:true,requiresVideoInput:true,allowsPromptlessGeneration:true,videoInputKey:'video_url',videoInputMode:'single',params:[{name:'Resolution',key:'resolution',type:'select',options:['1080P','2K','4K'].map(value=>({label:value,value})),defaultValue:'2K'}],creditEstimator:{sourceVideoDurationOnly:true,creditsPerSecondByResolution:{'1080P':1.5,'2K':3,'4K':6}}},

  { id: 'google/gemini-3-8-flash-tts', name: 'Gemini 3.8 Flash TTS', provider: 'Google', category: 'text-to-audio', familyId: 'google-gemini-tts', familyName: 'Gemini TTS', modeName: 'Text to Speech', params: geminiTtsParams, description:'Public price: 70 credits / 1M input tokens + 1260 credits / 1M audio output tokens. Final cost depends on generated audio.' },
  { id: 'elevenlabs/text-to-speech-turbo-2-5', name: 'ElevenLabs Turbo 2.5', provider: 'ElevenLabs', category: 'text-to-audio', familyId: 'elevenlabs-tts', familyName: 'ElevenLabs TTS', modeName: 'Text to Speech', params: elevenTtsParams, description:'Public price: 6 credits / 1000 characters.', creditEstimator:{creditsPerThousandCharacters:6,label:'Kie public pricing: 6 credits / 1000 characters, verified 2026-10-24'} },
  // Image Models
  { id: 'wan/2-7-image', name: 'Wan 2.7 Image', provider: 'Wan', category: 'text-to-image', params: wanImageParams, creditEstimator: wan27ImageCreditEstimator },
  { id: 'bytedance/seedream', name: 'Seedream 3.0', provider: 'Bytedance', category: 'text-to-image', params: seedream3TextToImageParams, creditEstimator: seedream3CreditEstimator },
  { id: 'bytedance/seedream-v4-text-to-image', name: 'Seedream 4.0', provider: 'Bytedance', category: 'text-to-image', params: seedream4TextToImageParams, creditEstimator: seedream4CreditEstimator },
  { id: 'seedream/4.5-text-to-image', name: 'Seedream 4.5', provider: 'Bytedance', category: 'text-to-image', params: seedream45TextToImageParams, creditEstimator: seedream45CreditEstimator },
  { id: 'seedream/5-lite-text-to-image', name: 'Seedream 5.0 Lite', provider: 'Bytedance', category: 'text-to-image', params: seedream45TextToImageParams, creditEstimator: seedream5LiteCreditEstimator },
  { id: 'seedream/5-pro-text-to-image', name: 'Seedream 5.0 Pro', provider: 'Bytedance', category: 'text-to-image', params: seedream5ProParams, creditEstimator: seedream5ProCreditEstimator },
  { id: 'google/imagen4-fast', name: 'Imagen 4 Fast', provider: 'Google', category: 'text-to-image', params: googleImagenParams, creditEstimator: fixedCredits(4) },
  { id: 'google/imagen4', name: 'Imagen 4', provider: 'Google', category: 'text-to-image', params: googleImagenParams, creditEstimator: fixedCredits(8) },
  { id: 'google/imagen4-ultra', name: 'Imagen 4 Ultra', provider: 'Google', category: 'text-to-image', params: googleImagenParams, creditEstimator: fixedCredits(12, 'Estimated from public Kie pricing', 'num_images') },
  { id: 'qwen/text-to-image', name: 'Qwen Image', provider: 'Alibaba', category: 'text-to-image', params: qwenTextToImageParams, creditEstimator: qwenImageCreditEstimator },
  { id: 'grok-imagine/text-to-image', name: 'Grok Images', provider: 'xAI', category: 'text-to-image', params: [...grokTextToImageParams,{name:'Quality mode',key:'enable_pro',type:'boolean',defaultValue:false}], creditEstimator:{creditsByParam:{key:'enable_pro',values:{true:5,false:4},fallback:4}} },
  { id: 'grok-imagine-image-2-0', name: 'Grok Imagine Image 2.0', provider: 'xAI', category: 'text-to-image', params: grokTextToImageParams, creditEstimator: grokImagineImage2CreditEstimator },
  { id: 'qwen3/text-to-image', name: 'Qwen Image 3.0', provider: 'Alibaba', category: 'text-to-image', params: qwenImage3Params, creditEstimator: qwenImage3CreditEstimator },
  { id: 'google/nano-banana', name: 'Nano Banana', provider: 'Google', category: 'text-to-image', params: nanoBananaClassicParams, creditEstimator: nanoBananaClassicCreditEstimator },
  { id: 'nano-banana-2', name: 'Nanobanana 2', provider: 'Google', category: 'text-to-image', params: nanoBananaParams, creditEstimator: nanoBanana2CreditEstimator },
  { id: 'nano-banana-2-lite', name: 'Nano Banana 2 Lite', provider: 'Google', category: 'text-to-image', params: [], creditEstimator: nanoBanana2LiteCreditEstimator },
  { id: 'nano-banana-pro', name: 'Nano Banana Pro', provider: 'Google', category: 'text-to-image', familyId: 'google-nano-banana-pro', familyName: 'Nano Banana Pro', modeName: 'Text to Image', params: nanoBananaParams, creditEstimator: nanoBananaProCreditEstimator },
  { id: 'z-image', name: 'Z-Image', provider: 'Z-Image', category: 'text-to-image', params: zImageParams, creditEstimator: zImageCreditEstimator },
  { id: 'flux-2/pro-text-to-image', name: 'Flux 2 Pro', provider: 'Flux', category: 'text-to-image', params: fluxImageToImageParams, creditEstimator: flux2CreditEstimator },
  { id: 'flux-2/flex-text-to-image', name: 'Flux 2 Flex', provider: 'Flux', category: 'text-to-image', params: fluxImageToImageParams, creditEstimator: flux2FlexCreditEstimator },
  { id: 'gpt-image/1.5-text-to-image', name: 'GPT Image 1.5', provider: 'OpenAI', category: 'text-to-image', params: gptImage15Params, creditEstimator: gptImage15CreditEstimator },
  { id: 'gpt-image-2-text-to-image', name: 'GPT Image 2', provider: 'OpenAI', category: 'text-to-image', params: gptImage2Params, creditEstimator: gptImage2CreditEstimator },
  { id: 'ideogram/v3-text-to-image', name: 'Ideogram V3', provider: 'Ideogram', category: 'text-to-image', params: ideogramParams, creditEstimator: ideogramV3CreditEstimator },
  { id: 'qwen2/text-to-image', name: 'Qwen2 Image', provider: 'Alibaba', category: 'text-to-image', params: qwen2ImageEditParams, creditEstimator: qwenImage2CreditEstimator },
  { id: 'wan/2-7-image-pro', name: 'Wan 2.7 Image Pro', provider: 'Wan', category: 'text-to-image', params: wanImageParams, creditEstimator: wan27ImageProCreditEstimator },

  // Image Models (Image to Image)
  { id: 'seedream/5-pro-image-to-image', name: 'Seedream 5.0 Pro I2I', provider: 'Bytedance', category: 'image-to-image', params: seedream5ProImageParams, creditEstimator: {...seedream5ProCreditEstimator,additionalCreditsByQuantity:{key:'image_urls',unitCredits:0.5,freeQuantity:1}} },
  { id: 'seedream/5-lite-image-to-image', name: 'Seedream 5.0 Lite I2I', provider: 'Bytedance', category: 'image-to-image', supportsImageUpload: true, imageInputKey: 'image_urls', imageInputMode: 'array', params: seedream45EditParams, creditEstimator: seedream5LiteCreditEstimator },
  { id: 'google/nano-banana-edit', name: 'Nano Banana Edit', provider: 'Google', category: 'image-to-image', supportsImageUpload: true, imageInputKey: 'image_urls', imageInputMode: 'array', params: nanoBananaClassicParams, creditEstimator: nanoBananaClassicCreditEstimator },
  { id: 'nano-banana-pro', name: 'Nano Banana Pro I2I', provider: 'Google', category: 'image-to-image', familyId: 'google-nano-banana-pro', familyName: 'Nano Banana Pro', modeName: 'Image to Image', supportsImageUpload: true, imageInputKey: 'image_input', imageInputMode: 'array', params: nanoBananaParams, creditEstimator: nanoBananaProCreditEstimator },
  { id: 'flux-2/pro-image-to-image', name: 'Flux 2 Pro I2I', provider: 'Flux', category: 'image-to-image', supportsImageUpload: true, imageInputKey: 'input_urls', imageInputMode: 'array', params: fluxImageToImageParams, creditEstimator: flux2CreditEstimator },
  { id: 'flux-2/flex-image-to-image', name: 'Flux 2 Flex I2I', provider: 'Flux', category: 'image-to-image', supportsImageUpload: true, imageInputKey: 'input_urls', imageInputMode: 'array', params: fluxImageToImageParams, creditEstimator: flux2FlexCreditEstimator },
  { id: 'grok-imagine/image-to-image', name: 'Grok Imagine I2I', provider: 'xAI', category: 'image-to-image', supportsImageUpload: true, imageInputKey: 'image_urls', imageInputMode: 'array', params: [], creditEstimator: grokImagineImageCreditEstimator },
  { id: 'grok-imagine-image-2-0', name: 'Grok Imagine Image 2.0 I2I', provider: 'xAI', category: 'image-to-image', supportsImageUpload: true, imageInputKey: 'image_urls', imageInputMode: 'array', params: grokTextToImageParams, creditEstimator: grokImagineImage2CreditEstimator },
  { id: 'gpt-image/1.5-image-to-image', name: 'GPT Image 1.5 I2I', provider: 'OpenAI', category: 'image-to-image', supportsImageUpload: true, imageInputKey: 'input_urls', imageInputMode: 'array', params: gptImage15Params, creditEstimator: gptImage15CreditEstimator },
  { id: 'gpt-image-2-image-to-image', name: 'GPT Image 2 I2I', provider: 'OpenAI', category: 'image-to-image', supportsImageUpload: true, imageInputKey: 'input_urls', imageInputMode: 'array', params: gptImage2Params, creditEstimator: gptImage2CreditEstimator },
  { id: 'qwen/image-to-image', name: 'Qwen I2I', provider: 'Alibaba', category: 'image-to-image', supportsImageUpload: true, imageInputKey: 'image_url', imageInputMode: 'single', params: qwenImageToImageParams, creditEstimator: qwenImageEditCreditEstimator },
  { id: 'qwen3/image-to-image', name: 'Qwen Image 3.0 I2I', provider: 'Alibaba', category: 'image-to-image', supportsImageUpload: true, imageInputKey: 'image_urls', imageInputMode: 'array', params: qwenImage3ImageParams, creditEstimator: {...qwenImage3CreditEstimator,additionalCreditsByQuantity:{key:'image_urls',unitCredits:0.5}} },
  { id: 'qwen3/pro-image-to-image', name: 'Qwen Image 3.0 Pro I2I', provider: 'Alibaba', category: 'image-to-image', supportsImageUpload: true, imageInputKey: 'image_urls', imageInputMode: 'array', params: qwenImage3ImageParams, creditEstimator: qwenImage3ProCreditEstimator },
  { id: 'nano-banana-2-lite', name: 'Nano Banana 2 Lite I2I', provider: 'Google', category: 'image-to-image', supportsImageUpload: true, imageInputKey: 'image_input', imageInputMode: 'array', params: [], creditEstimator: nanoBanana2LiteCreditEstimator },
  { id: 'ideogram/v3-remix', name: 'Ideogram V3 Remix', provider: 'Ideogram', category: 'image-to-image', supportsImageUpload: true, imageInputKey: 'image_url', imageInputMode: 'single', params: ideogramEditParams, creditEstimator: ideogramV3CreditEstimator },

  // Image Models (Image Edit)
  { id: 'bytedance/seedream-v4-edit', name: 'Seedream 4.0 Edit', provider: 'Bytedance', category: 'image-edit', supportsImageUpload: true, imageInputKey: 'image_urls', imageInputMode: 'array', params: seedream4EditParams, creditEstimator: seedream4CreditEstimator },
  { id: 'seedream/4.5-edit', name: 'Seedream 4.5 Edit', provider: 'Bytedance', category: 'image-edit', supportsImageUpload: true, imageInputKey: 'image_urls', imageInputMode: 'array', params: seedream45EditParams, creditEstimator: seedream45CreditEstimator },
  { id: 'qwen/image-edit', name: 'Qwen Edit', provider: 'Alibaba', category: 'image-edit', supportsImageUpload: true, imageInputKey: 'image_url', imageInputMode: 'single', params: qwenImageEditParams, creditEstimator: qwenImageEditMegapixelCreditEstimator },
  { id: 'qwen2/image-edit', name: 'Qwen2 Edit', provider: 'Alibaba', category: 'image-edit', supportsImageUpload: true, imageInputKey: 'image_url', imageInputMode: 'single', params: qwen2ImageEditParams, creditEstimator: qwenImage2CreditEstimator },
  { id: 'topaz/image-upscale', name: 'Topaz Image Upscale', provider: 'Topaz', category: 'image-edit', supportsImageUpload: true, allowsPromptlessGeneration: true, imageInputKey: 'image_url', imageInputMode: 'single', params: topazImageUpscaleParams, creditEstimator: topazImageCreditEstimator },
  { id: 'recraft/remove-background', name: 'Recraft Remove BG', provider: 'Recraft', category: 'image-edit', supportsImageUpload: true, allowsPromptlessGeneration: true, imageInputKey: 'image', imageInputMode: 'single', params: [], creditEstimator: fixedCredits(1) },
  { id: 'recraft/crisp-upscale', name: 'Recraft Crisp Upscale', provider: 'Recraft', category: 'image-edit', supportsImageUpload: true, allowsPromptlessGeneration: true, imageInputKey: 'image', imageInputMode: 'single', params: [], creditEstimator: fixedCredits(0.5) },
  { id: 'ideogram/v3-edit', name: 'Ideogram V3 Edit', provider: 'Ideogram', category: 'image-edit', supportsImageUpload: true, imageInputKey: 'image_url', imageInputMode: 'single', params: ideogramEditParams, creditEstimator: ideogramV3CreditEstimator },
  { id: 'ideogram/character-edit', name: 'Ideogram Character Edit', provider: 'Ideogram', category: 'image-edit', supportsImageUpload: true, imageInputKey: 'image_url', imageInputMode: 'single', params: [...ideogramEditParams.map(p=>p.key==='style'?{...p,options:[{label:'Auto',value:'AUTO'},{label:'Realistic',value:'REALISTIC'},{label:'Fiction',value:'FICTION'}]}:p),{name:'Character reference',key:'reference_image_urls',type:'file',accept:'image/*',multiple:true,maxFiles:1,defaultValue:[]}], creditEstimator: ideogramCharacterCreditEstimator },
  { id: 'ideogram/character-remix', name: 'Ideogram Character Remix', provider: 'Ideogram', category: 'image-edit', supportsImageUpload: true, imageInputKey: 'image_url', imageInputMode: 'single', params: ideogramEditParams, creditEstimator: ideogramCharacterCreditEstimator },
  
  // Video Models (Text to Video)
  { id: 'grok-imagine/text-to-video', name: 'Grok Imagine T2V', provider: 'xAI', category: 'text-to-video', params: grokImageToVideoParams, creditEstimator: grokVideoCreditEstimator },
  { id: 'wan/2-5-text-to-video', name: 'Wan 2.5', provider: 'Wan', category: 'text-to-video', params: wanTextToVideoParams, creditEstimator: wan25VideoCreditEstimator },
  { id: 'wan/2-6-text-to-video', name: 'Wan 2.6', provider: 'Wan', category: 'text-to-video', params: wanTextToVideoParams, creditEstimator: wan26CreditEstimator },
  { id: 'wan/2-7-text-to-video', name: 'Wan 2.7', provider: 'Wan', category: 'text-to-video', params: wanTextToVideoParams, creditEstimator: wan27VideoCreditEstimator },
  { id: 'wan/3-0-video', name: 'Wan 3.0 Video', provider: 'Wan', category: 'text-to-video', familyId: 'wan-3', familyName: 'Wan 3.0 Video', modeName: 'Text to Video', supportsImageUpload: true, supportsVideoUpload: true, imageInputKey: 'first_frame_url', imageInputMode: 'single', videoInputKey: 'reference_video_urls', videoInputMode: 'array', params: wan30Params, creditEstimator: wan30VideoCreditEstimator() },
  { id: 'wan/3-0-video-prime', name: 'Wan 3.0 Video Prime', provider: 'Wan', category: 'text-to-video', familyId: 'wan-3-prime', familyName: 'Wan 3.0 Video Prime', modeName: 'Text to Video', supportsImageUpload: true, supportsVideoUpload: true, imageInputKey: 'first_frame_url', imageInputMode: 'single', videoInputKey: 'reference_video_urls', videoInputMode: 'array', params: wan30Params, creditEstimator: wan30VideoCreditEstimator(true) },
  { id: 'veo-3.1', name: 'Veo 3.1', provider: 'Google', category: 'text-to-video', familyId: 'google-veo-3-1', familyName: 'Veo 3.1', modeName: 'Text to Video', params: veo31Params, creditEstimator: veo31CreditEstimator },
  { id: 'veo/extend', name: 'Veo 3.1 Extend', provider: 'Google', category: 'text-to-video', familyId: 'google-veo-3-1', familyName: 'Veo 3.1', modeName: 'Extend', params: veo31ExtendParams, creditEstimator: veo31ExtendCreditEstimator },
  { id: 'veo/get-4k-video', name: 'Veo 3.1 Get 4K Video', provider: 'Google', category: 'video-to-video', familyId: 'google-veo-3-1', familyName: 'Veo 3.1', modeName: 'Get 4K', allowsPromptlessGeneration: true, params: veo31TaskOnlyParams, creditEstimator: fixedCredits(120) },
  { id: 'veo/get-1080p-video', name: 'Veo 3.1 Get 1080p Video', provider: 'Google', category: 'video-to-video', familyId: 'google-veo-3-1', familyName: 'Veo 3.1', modeName: 'Get 1080p', allowsPromptlessGeneration: true, params: veo31TaskOnlyParams, creditEstimator: fixedCredits(5) },
  { id: 'bytedance/v1-lite-text-to-video', name: 'Seedance V1 Lite', provider: 'Bytedance', category: 'text-to-video', familyId: 'bytedance-seedance-v1-lite', familyName: 'Seedance V1 Lite', modeName: 'Text to Video', params: bytedanceV1Params, creditEstimator: seedanceV1LiteCreditEstimator },
  { id: 'bytedance/v1-pro-text-to-video', name: 'Seedance V1 Pro', provider: 'Bytedance', category: 'text-to-video', familyId: 'bytedance-seedance-v1-pro', familyName: 'Seedance V1 Pro', modeName: 'Text to Video', params: bytedanceV1Params, creditEstimator: seedanceV1ProCreditEstimator },
  { id: 'bytedance/seedance-1.5-pro', name: 'Seedance 1.5 Pro', provider: 'Bytedance', category: 'text-to-video', familyId: 'bytedance-seedance-1-5-pro', familyName: 'Seedance 1.5 Pro', modeName: 'Text to Video', params: seedance15Params, creditEstimator: seedance15CreditEstimator },
  { id: 'bytedance/seedance-2', name: 'Seedance 2.0', provider: 'Bytedance', category: 'text-to-video', familyId: 'bytedance-seedance-2', familyName: 'Seedance 2.0', modeName: 'Text to Video', params: seedance2Params, creditEstimator: seedance2CreditEstimator },
  { id: 'bytedance/seedance-2-mini', name: 'Seedance 2.0 Mini', provider: 'Bytedance', category: 'text-to-video', familyId: 'bytedance-seedance-2-mini', familyName: 'Seedance 2.0 Mini', modeName: 'Text to Video', supportsVideoUpload: true, videoInputKey: 'reference_video_urls', videoInputMode: 'array', params: seedance2MiniParams, creditEstimator: seedance2MiniCreditEstimator },
  { id: 'bytedance/seedance-2-5', name: 'Seedance 2.5', provider: 'Bytedance', category: 'text-to-video', familyId: 'bytedance-seedance-2-5', familyName: 'Seedance 2.5', modeName: 'Text to Video', supportsImageUpload: true, supportsVideoUpload: true, imageInputKey: 'first_frame_url', imageInputMode: 'single', videoInputKey: 'reference_video_urls', videoInputMode: 'array', params: seedance25Params, creditEstimator: seedance25CreditEstimator },
  { id: 'bytedance/seedance-2-5-flash', name: 'Seedance 2.5 Flash', provider: 'Bytedance', category: 'text-to-video', familyId: 'bytedance-seedance-2-5-flash', familyName: 'Seedance 2.5 Flash', modeName: 'Text to Video', supportsImageUpload: true, supportsVideoUpload: true, imageInputKey: 'first_frame_url', imageInputMode: 'single', videoInputKey: 'reference_video_urls', videoInputMode: 'array', params: seedance25FlashParams, creditEstimator: seedance25FlashCreditEstimator },
  { id: 'pixverse-v6/text-to-video', name: 'PixVerse V6', provider: 'PixVerse', category: 'text-to-video', familyId: 'pixverse-v6', familyName: 'PixVerse V6', modeName: 'Text to Video', params: pixverseTextParams, creditEstimator: pixverseCreditEstimator },
  { id: 'minimax-h3/text-to-video', name: 'MiniMax H3', provider: 'MiniMax', category: 'text-to-video', familyId: 'minimax-h3', familyName: 'MiniMax H3', modeName: 'Text to Video', params: minimaxH3TextParams, creditEstimator: minimaxH3CreditEstimator },
  { id: 'kling-4.0/keyframe-to-video', name: 'Kling 4.0', provider: 'Kuaishou', category: 'text-to-video', familyId: 'kling-4', familyName: 'Kling 4.0', modeName: 'Text to Video', params: kling40Params, creditEstimator: kling40CreditEstimator },
  { id: 'kling/v3-turbo-text-to-video', name: 'Kling 3.0 Turbo', provider: 'Kuaishou', category: 'text-to-video', familyId: 'kling-3-turbo', familyName: 'Kling 3.0 Turbo', modeName: 'Text to Video', params: kling30TurboTextParams, creditEstimator: kling30TurboCreditEstimator },
  { id: 'kling-3.0-omni/text-to-video', name: 'Kling O3', provider: 'Kuaishou', category: 'text-to-video', familyId: 'kling-o3', familyName: 'Kling O3', modeName: 'Text to Video', params: klingO3Params, creditEstimator: klingO3CreditEstimator },
  { id: 'kling-3.0/video', name: 'Kling 3.0', provider: 'Kuaishou', category: 'text-to-video', familyId: 'kling-3', familyName: 'Kling 3.0', modeName: 'Text to Video', params: kling30Params, creditEstimator: kling30CreditEstimator },
  { id: 'kling/2-6-text-to-video', name: 'Kling 2.6', provider: 'Kuaishou', category: 'text-to-video', params: kling26Params, creditEstimator: kling26CreditEstimator },
  { id: 'kling/2-5-turbo-text-to-video-pro', name: 'Kling 2.5 Turbo Pro', provider: 'Kuaishou', category: 'text-to-video', params: kling25Params.filter(p=>p.key!=='mode'), creditEstimator: kling25CreditEstimator },
  { id: 'kling/2-1-master-text-to-video', name: 'Kling 2.1 Master', provider: 'Kuaishou', category: 'text-to-video', params: kling21Params.filter(p=>p.key!=='mode'), creditEstimator: kling21MasterCreditEstimator },
  { id: 'kling/2-1-pro', name: 'Kling 2.1 Pro', provider: 'Kuaishou', category: 'text-to-video', params: kling21Params, creditEstimator: kling21ProCreditEstimator },
  { id: 'kling/2-1-standard', name: 'Kling 2.1 Standard', provider: 'Kuaishou', category: 'text-to-video', params: kling21Params, creditEstimator: kling21StandardCreditEstimator },
  { id: 'hailuo/02-text-to-video-pro', name: 'Hailuo Pro', provider: 'MiniMax', category: 'text-to-video', params: hailuoTextParams.map(p=>p.key==='duration'?{...p,options:[{label:'6s',value:'6'}],defaultValue:'6'}:p), creditEstimator: hailuo02ProCreditEstimator },
  { id: 'hailuo/02-text-to-video-standard', name: 'Hailuo Standard', provider: 'MiniMax', category: 'text-to-video', params: hailuoTextParams, creditEstimator: hailuo02StandardCreditEstimator },
  { id: 'happyhorse/text-to-video', name: 'HappyHorse', provider: 'HappyHorse', category: 'text-to-video', params: happyHorseVideoParams, creditEstimator: happyHorse10CreditEstimator },
  { id: 'gemini-omni-video', name: 'Gemini Omni Video', provider: 'Google', category: 'text-to-video', familyId: 'google-gemini-omni', familyName: 'Google Omni', modeName: 'Text to Video', supportsImageUpload: true, supportsVideoUpload: true, imageInputKey: 'image_urls', imageInputMode: 'array', params: geminiOmniVideoParams, creditEstimator: geminiOmniCreditEstimator },
  { id: 'google/gemini-omni-flash-1-1', name: 'Gemini Omni 1.1 Flash', provider: 'Google', category: 'text-to-video', familyId: 'google-gemini-omni-flash-1-1', familyName: 'Gemini Omni 1.1 Flash', modeName: 'Text to Video', supportsImageUpload: true, supportsVideoUpload: true, imageInputKey: 'image_urls', imageInputMode: 'array', params: geminiOmniFlash11Params, creditEstimator: geminiOmniFlash11CreditEstimator },
  { id: 'gemini-omni-character', name: 'Gemini Omni Character', provider: 'Google', category: 'text-to-text', familyId: 'google-gemini-omni', familyName: 'Google Omni', modeName: 'Character ID', allowsPromptlessGeneration: true, params: geminiOmniCharacterParams, creditEstimator: geminiOmniIdCreditEstimator },
  { id: 'gemini-omni-audio', name: 'Gemini Omni Audio', provider: 'Google', category: 'text-to-text', familyId: 'google-gemini-omni', familyName: 'Google Omni', modeName: 'Audio ID', allowsPromptlessGeneration: true, params: geminiOmniAudioParams, creditEstimator: geminiOmniIdCreditEstimator },

  // Video Models (Image to Video)
  { id: 'wan/2-5-image-to-video', name: 'Wan 2.5 I2V', provider: 'Wan', category: 'image-to-video', supportsImageUpload: true, params: wanImageToVideoParams, creditEstimator: wan25VideoCreditEstimator },
  { id: 'wan/2-6-image-to-video', name: 'Wan 2.6 I2V', provider: 'Wan', category: 'image-to-video', supportsImageUpload: true, params: wanImageToVideoParams, creditEstimator: wan26CreditEstimator },
  { id: 'wan/2-7-image-to-video', name: 'Wan 2.7 I2V', provider: 'Wan', category: 'image-to-video', supportsImageUpload: true, params: wanImageToVideoParams, creditEstimator: wan27VideoCreditEstimator },
  { id: 'wan/3-0-video', name: 'Wan 3.0 Video I2V', provider: 'Wan', category: 'image-to-video', familyId: 'wan-3', familyName: 'Wan 3.0 Video', modeName: 'Image to Video', supportsImageUpload: true, supportsVideoUpload: true, requiresImageInput: true, imageInputKey: 'first_frame_url', imageInputMode: 'single', videoInputKey: 'reference_video_urls', videoInputMode: 'array', params: wan30Params, creditEstimator: wan30VideoCreditEstimator() },
  { id: 'wan/3-0-video-prime', name: 'Wan 3.0 Video Prime I2V', provider: 'Wan', category: 'image-to-video', familyId: 'wan-3-prime', familyName: 'Wan 3.0 Video Prime', modeName: 'Image to Video', supportsImageUpload: true, supportsVideoUpload: true, requiresImageInput: true, imageInputKey: 'first_frame_url', imageInputMode: 'single', videoInputKey: 'reference_video_urls', videoInputMode: 'array', params: wan30Params, creditEstimator: wan30VideoCreditEstimator(true) },
  {
    id: 'grok-imagine-video-1-5-preview',
    name: 'Grok Imagine 1.5 Preview',
    provider: 'xAI',
    category: 'image-to-video',
    supportsImageUpload: true,
    requiresImageInput: true,
    imageInputKey: 'image_urls',
    imageInputMode: 'array',
    params: grokImagine15Params,
    creditEstimator: {
      label: 'Estimated from Kie playground',
      creditsPerSecondByResolution: {
        '480p': 2.4,
        '720p': 4.5,
      },
        },
  },
  { id: 'grok-imagine/image-to-video', name: 'Grok Imagine I2V', provider: 'xAI', category: 'image-to-video', supportsImageUpload: true, params: grokImageToVideoParams, creditEstimator: grokVideoCreditEstimator },
  { id: 'happyhorse-1-1/reference-to-video', name: 'HappyHorse 1.1 Reference', provider: 'Alibaba', category: 'image-to-video', familyId: 'happyhorse-1-1', familyName: 'HappyHorse 1.1', modeName: 'Reference to Video', supportsImageUpload: true, requiresImageInput: true, imageInputKey: 'reference_image', imageInputMode: 'array', params: happyHorse11Params, creditEstimator: happyHorse11CreditEstimator },
  { id: 'bytedance/v1-lite-image-to-video', name: 'Seedance V1 Lite I2V', provider: 'Bytedance', category: 'image-to-video', familyId: 'bytedance-seedance-v1-lite', familyName: 'Seedance V1 Lite', modeName: 'Image to Video', supportsImageUpload: true, params: bytedanceV1Params, creditEstimator: seedanceV1LiteCreditEstimator },
  { id: 'bytedance/v1-pro-image-to-video', name: 'Seedance V1 Pro I2V', provider: 'Bytedance', category: 'image-to-video', familyId: 'bytedance-seedance-v1-pro', familyName: 'Seedance V1 Pro', modeName: 'Image to Video', supportsImageUpload: true, params: bytedanceV1Params, creditEstimator: seedanceV1ProCreditEstimator },
  { id: 'bytedance/seedance-1.5-pro', name: 'Seedance 1.5 Pro I2V', provider: 'Bytedance', category: 'image-to-video', familyId: 'bytedance-seedance-1-5-pro', familyName: 'Seedance 1.5 Pro', modeName: 'Image to Video', supportsImageUpload: true, params: seedance15Params, creditEstimator: seedance15CreditEstimator },
  { id: 'bytedance/seedance-2', name: 'Seedance 2.0 I2V', provider: 'Bytedance', category: 'image-to-video', familyId: 'bytedance-seedance-2', familyName: 'Seedance 2.0', modeName: 'Image to Video', supportsImageUpload: true, params: seedance2Params, creditEstimator: seedance2CreditEstimator },
  { id: 'bytedance/seedance-2-mini', name: 'Seedance 2.0 Mini I2V', provider: 'Bytedance', category: 'image-to-video', familyId: 'bytedance-seedance-2-mini', familyName: 'Seedance 2.0 Mini', modeName: 'Image to Video', supportsImageUpload: true, supportsVideoUpload: true, imageInputKey: 'first_frame_url', imageInputMode: 'single', videoInputKey: 'reference_video_urls', videoInputMode: 'array', params: seedance2MiniParams, creditEstimator: seedance2MiniCreditEstimator },
  { id: 'bytedance/seedance-2-5', name: 'Seedance 2.5 I2V', provider: 'Bytedance', category: 'image-to-video', familyId: 'bytedance-seedance-2-5', familyName: 'Seedance 2.5', modeName: 'Image to Video', supportsImageUpload: true, supportsVideoUpload: true, requiresImageInput: true, imageInputKey: 'first_frame_url', imageInputMode: 'single', videoInputKey: 'reference_video_urls', videoInputMode: 'array', params: seedance25Params, creditEstimator: seedance25CreditEstimator },
  { id: 'bytedance/seedance-2-5-flash', name: 'Seedance 2.5 Flash I2V', provider: 'Bytedance', category: 'image-to-video', familyId: 'bytedance-seedance-2-5-flash', familyName: 'Seedance 2.5 Flash', modeName: 'Image to Video', supportsImageUpload: true, supportsVideoUpload: true, requiresImageInput: true, imageInputKey: 'first_frame_url', imageInputMode: 'single', videoInputKey: 'reference_video_urls', videoInputMode: 'array', params: seedance25FlashParams, creditEstimator: seedance25FlashCreditEstimator },
  { id: 'pixverse-v6/image-to-video', name: 'PixVerse V6 I2V', provider: 'PixVerse', category: 'image-to-video', familyId: 'pixverse-v6', familyName: 'PixVerse V6', modeName: 'Image to Video', supportsImageUpload: true, imageInputKey: 'image_urls', imageInputMode: 'array', params: pixverseImageParams, creditEstimator: pixverseCreditEstimator },
  { id: 'pixverse-v6/transition', name: 'PixVerse V6 Transition', provider: 'PixVerse', category: 'image-to-video', familyId: 'pixverse-v6', familyName: 'PixVerse V6', modeName: 'Transition', supportsImageUpload: true, imageInputKey: 'first_frame_image_url', imageInputMode: 'single', params: pixverseTransitionParams, creditEstimator: pixverseCreditEstimator },
  { id: 'pixverse-v6/reference-to-video', name: 'PixVerse V6 Reference', provider: 'PixVerse', category: 'image-to-video', familyId: 'pixverse-v6', familyName: 'PixVerse V6', modeName: 'Reference to Video', supportsImageUpload: true, imageInputKey: 'image_references', imageInputMode: 'array', params: pixverseReferenceParams, creditEstimator: pixverseReferenceCreditEstimator },
  { id: 'minimax-h3/image-to-video', name: 'MiniMax H3 I2V', provider: 'MiniMax', category: 'image-to-video', familyId: 'minimax-h3', familyName: 'MiniMax H3', modeName: 'Image to Video', supportsImageUpload: true, imageInputKey: 'first_frame_url', imageInputMode: 'single', params: minimaxH3ImageParams, creditEstimator: minimaxH3CreditEstimator },
  { id: 'minimax-h3/reference-to-video', name: 'MiniMax H3 Reference', provider: 'MiniMax', category: 'image-to-video', familyId: 'minimax-h3', familyName: 'MiniMax H3', modeName: 'Reference to Video', supportsImageUpload: true, supportsVideoUpload: true, imageInputKey: 'reference_image_urls', imageInputMode: 'array', videoInputKey: 'reference_video_urls', videoInputMode: 'array', params: minimaxH3ReferenceParams, creditEstimator: minimaxH3ReferenceCreditEstimator },
  { id: 'veo-3.1', name: 'Veo 3.1 I2V', provider: 'Google', category: 'image-to-video', familyId: 'google-veo-3-1', familyName: 'Veo 3.1', modeName: 'Image to Video', supportsImageUpload: true, params: veo31Params, creditEstimator: veo31CreditEstimator },
  { id: 'kling-4.0/keyframe-to-video', name: 'Kling 4.0 Keyframes', provider: 'Kuaishou', category: 'image-to-video', familyId: 'kling-4', familyName: 'Kling 4.0', modeName: 'Keyframes', supportsImageUpload: true, imageInputKey: 'first_frame_url', imageInputMode: 'single', params: kling40KeyframeParams, creditEstimator: kling40CreditEstimator },
  { id: 'kling-4.0/reference-to-video', name: 'Kling 4.0 Reference', provider: 'Kuaishou', category: 'image-to-video', familyId: 'kling-4', familyName: 'Kling 4.0', modeName: 'Reference', supportsImageUpload: true, imageInputKey: 'image_urls', imageInputMode: 'array', supportsVideoUpload: true, videoInputKey: 'video_urls', videoInputMode: 'array', params: kling40ReferenceParams, creditEstimator: kling40CreditEstimator },
  { id: 'kling/v3-turbo-image-to-video', name: 'Kling 3.0 Turbo I2V', provider: 'Kuaishou', category: 'image-to-video', familyId: 'kling-3-turbo', familyName: 'Kling 3.0 Turbo', modeName: 'Image to Video', supportsImageUpload: true, imageInputKey: 'image_urls', imageInputMode: 'array', params: kling30TurboImageParams, creditEstimator: kling30TurboCreditEstimator },
  { id: 'kling-3.0-omni/image-to-video', name: 'Kling O3 I2V', provider: 'Kuaishou', category: 'image-to-video', familyId: 'kling-o3', familyName: 'Kling O3', modeName: 'Image to Video', supportsImageUpload: true, requiresImageInput: true, imageInputKey: 'image_urls', imageInputMode: 'array', params: klingO3Params, creditEstimator: klingO3CreditEstimator },
  { id: 'kling-3.0/video', name: 'Kling 3.0 I2V', provider: 'Kuaishou', category: 'image-to-video', familyId: 'kling-3', familyName: 'Kling 3.0', modeName: 'Image to Video', supportsImageUpload: true, params: kling30Params, creditEstimator: kling30CreditEstimator },
  { id: 'kling/2-6-image-to-video', name: 'Kling 2.6 I2V', provider: 'Kuaishou', category: 'image-to-video', supportsImageUpload: true, imageInputKey: 'image_urls', imageInputMode: 'array', params: kling26Params, creditEstimator: kling26CreditEstimator },
  { id: 'kling/2-5-turbo-image-to-video-pro', name: 'Kling 2.5 Turbo Pro I2V', provider: 'Kuaishou', category: 'image-to-video', supportsImageUpload: true, imageInputKey: 'image_url', imageInputMode: 'single', params: kling25Params.filter(p=>p.key!=='mode' && p.key!=='aspect_ratio'), creditEstimator: kling25CreditEstimator },
  { id: 'kling/2-1-master-image-to-video', name: 'Kling 2.1 Master I2V', provider: 'Kuaishou', category: 'image-to-video', supportsImageUpload: true, imageInputKey: 'image_url', imageInputMode: 'single', params: kling21Params.filter(p=>p.key!=='mode'), creditEstimator: kling21MasterCreditEstimator },
  { id: 'hailuo/02-image-to-video-pro', name: 'Hailuo Pro I2V', provider: 'MiniMax', category: 'image-to-video', supportsImageUpload: true, imageInputKey: 'image_url', imageInputMode: 'single', params: hailuo02ProImageParams, creditEstimator: hailuo02ProCreditEstimator },
  { id: 'hailuo/02-image-to-video-standard', name: 'Hailuo Standard I2V', provider: 'MiniMax', category: 'image-to-video', supportsImageUpload: true, imageInputKey: 'image_url', imageInputMode: 'single', params: hailuo02StandardImageParams, creditEstimator: hailuo02StandardImageCreditEstimator },
  { id: 'hailuo/2-3-pro-image-to-video', name: 'Hailuo 2.3 Pro I2V', provider: 'MiniMax', category: 'image-to-video', supportsImageUpload: true, imageInputKey: 'image_url', imageInputMode: 'single', params: hailuo23Params, creditEstimator: hailuo23ProCreditEstimator },
  { id: 'hailuo/2-3-standard-image-to-video', name: 'Hailuo 2.3 Standard I2V', provider: 'MiniMax', category: 'image-to-video', supportsImageUpload: true, imageInputKey: 'image_url', imageInputMode: 'single', params: hailuo23Params, creditEstimator: hailuo23StandardCreditEstimator },
  { id: 'happyhorse/image-to-video', name: 'HappyHorse I2V', provider: 'HappyHorse', category: 'image-to-video', supportsImageUpload: true, params: happyHorseImageToVideoParams, creditEstimator: happyHorse10CreditEstimator },
  { id: 'happyhorse/reference-to-video', name: 'HappyHorse Reference Video', provider: 'HappyHorse', category: 'image-to-video', supportsImageUpload: true, imageInputKey: 'image_urls', imageInputMode: 'array', params: happyHorseImageToVideoParams, creditEstimator: happyHorse10CreditEstimator },
  { id: 'gemini-omni-video', name: 'Gemini Omni I2V', provider: 'Google', category: 'image-to-video', familyId: 'google-gemini-omni', familyName: 'Google Omni', modeName: 'Image to Video', supportsImageUpload: true, supportsVideoUpload: true, imageInputKey: 'image_urls', imageInputMode: 'array', params: geminiOmniVideoParams, creditEstimator: geminiOmniCreditEstimator },
  { id: 'google/gemini-omni-flash-1-1', name: 'Gemini Omni 1.1 Flash I2V', provider: 'Google', category: 'image-to-video', familyId: 'google-gemini-omni-flash-1-1', familyName: 'Gemini Omni 1.1 Flash', modeName: 'Image to Video', supportsImageUpload: true, supportsVideoUpload: true, requiresImageInput: true, imageInputKey: 'image_urls', imageInputMode: 'array', params: geminiOmniFlash11Params, creditEstimator: geminiOmniFlash11CreditEstimator },
  { id: 'omnihuman-1-5', name: 'OmniHuman 1.5', provider: 'Bytedance', category: 'image-to-video', supportsImageUpload: true, requiresImageInput: true, imageInputKey: 'image_url', imageInputMode: 'single', params: omniHuman15Params },

  // Video Models (Video to Video)
  { id: 'wan/2-6-video-to-video', name: 'Wan 2.6 V2V', provider: 'Wan', category: 'video-to-video', supportsVideoUpload: true, params: wanVideoToVideoParams, creditEstimator: wan26CreditEstimator },
  { id: 'wan/2-6-flash-video-to-video', name: 'Wan 2.6 Flash V2V', provider: 'Wan', category: 'video-to-video', supportsVideoUpload: true, videoInputKey: 'video_urls', videoInputMode: 'array', params: [...wanVideoToVideoParams,{name:'Generate Audio',key:'audio',type:'boolean',defaultValue:true}], creditEstimator: wan26FlashCreditEstimator },
  { id: 'wan/2-7-video-edit', name: 'Wan 2.7 Video Edit', provider: 'Wan', category: 'video-to-video', supportsVideoUpload: true, videoInputKey: 'video_urls', videoInputMode: 'array', params: wanVideoToVideoParams, creditEstimator: wan27VideoCreditEstimator },
  { id: 'wan/3-0-video', name: 'Wan 3.0 Video V2V', provider: 'Wan', category: 'video-to-video', familyId: 'wan-3', familyName: 'Wan 3.0 Video', modeName: 'Video to Video', supportsImageUpload: true, supportsVideoUpload: true, requiresVideoInput: true, imageInputKey: 'first_frame_url', imageInputMode: 'single', videoInputKey: 'reference_video_urls', videoInputMode: 'array', params: wan30Params, creditEstimator: wan30VideoCreditEstimator() },
  { id: 'wan/3-0-video-prime', name: 'Wan 3.0 Video Prime V2V', provider: 'Wan', category: 'video-to-video', familyId: 'wan-3-prime', familyName: 'Wan 3.0 Video Prime', modeName: 'Video to Video', supportsImageUpload: true, supportsVideoUpload: true, requiresVideoInput: true, imageInputKey: 'first_frame_url', imageInputMode: 'single', videoInputKey: 'reference_video_urls', videoInputMode: 'array', params: wan30Params, creditEstimator: wan30VideoCreditEstimator(true) },
  { id: 'bytedance/seedance-2-5', name: 'Seedance 2.5 V2V', provider: 'Bytedance', category: 'video-to-video', familyId: 'bytedance-seedance-2-5', familyName: 'Seedance 2.5', modeName: 'Video to Video', supportsImageUpload: true, supportsVideoUpload: true, requiresVideoInput: true, imageInputKey: 'first_frame_url', imageInputMode: 'single', videoInputKey: 'reference_video_urls', videoInputMode: 'array', params: seedance25Params, creditEstimator: seedance25CreditEstimator },
  { id: 'bytedance/seedance-2-5-flash', name: 'Seedance 2.5 Flash V2V', provider: 'Bytedance', category: 'video-to-video', familyId: 'bytedance-seedance-2-5-flash', familyName: 'Seedance 2.5 Flash', modeName: 'Video to Video', supportsImageUpload: true, supportsVideoUpload: true, requiresVideoInput: true, imageInputKey: 'first_frame_url', imageInputMode: 'single', videoInputKey: 'reference_video_urls', videoInputMode: 'array', params: seedance25FlashParams, creditEstimator: seedance25FlashCreditEstimator },
  { id: 'pixverse-v6/extend', name: 'PixVerse V6 Extend', provider: 'PixVerse', category: 'video-to-video', familyId: 'pixverse-v6', familyName: 'PixVerse V6', modeName: 'Extend', allowsPromptlessGeneration: true, supportsVideoUpload: true, videoInputKey: 'video_url', videoInputMode: 'single', params: pixverseExtendParams, creditEstimator: pixverseCreditEstimator },
  { id: 'grok-imagine/video-upscale', name: 'Grok Video Upscale', provider: 'xAI', category: 'video-to-video', allowsPromptlessGeneration:true, params:grokUpscaleParams, creditEstimator: grokVideoUpscaleCreditEstimator },
  { id: 'grok-imagine/video-extend', name: 'Grok Video Extend', provider: 'xAI', category: 'video-to-video', params:grokExtendParams, creditEstimator: grokVideoCreditEstimator },
  { id: 'topaz/video-upscale', name: 'Topaz Video Upscale', provider: 'Topaz', category: 'video-to-video', supportsVideoUpload: true, videoInputKey: 'video_url', videoInputMode: 'single', params: topazVideoUpscaleParams, creditEstimator:{creditsPerSecondByParam:{key:'upscale_factor',values:{'1':8,'2':8,'4':14}},sourceVideoDurationOnly:true} },
  { id: 'happyhorse/video-edit', name: 'HappyHorse Video Edit', provider: 'HappyHorse', category: 'video-to-video', supportsVideoUpload: true, videoInputKey: 'video_url', videoInputMode: 'single', params:[{name:'Reference Images',key:'reference_image',type:'file',accept:'image/*',multiple:true,maxFiles:5,defaultValue:[]},{name:'Resolution',key:'resolution',type:'select',options:['720p','1080p'].map(value=>({label:value,value})),defaultValue:'1080p'},{name:'Audio',key:'audio_setting',type:'select',options:['auto','origin'].map(value=>({label:value,value})),defaultValue:'auto'}], creditEstimator:{...happyHorse10CreditEstimator,sourceVideoDurationOnly:true,label:'Kie input plus output duration (up to 15s output), reviewed 2027-01-01'} },
  { id: 'kling-3.0/video', name: 'Kling 3.0 V2V', provider: 'Kuaishou', category: 'video-to-video', familyId: 'kling-3', familyName: 'Kling 3.0', modeName: 'Video to Video', supportsVideoUpload: true, params: kling30Params, creditEstimator: kling30CreditEstimator },
  { id: 'gemini-omni-video', name: 'Gemini Omni V2V', provider: 'Google', category: 'video-to-video', familyId: 'google-gemini-omni', familyName: 'Google Omni', modeName: 'Video to Video', supportsImageUpload: true, supportsVideoUpload: true, imageInputKey: 'image_urls', imageInputMode: 'array', params: geminiOmniVideoParams, creditEstimator: geminiOmniEditEstimator },
  { id: 'google/gemini-omni-flash-1-1', name: 'Gemini Omni 1.1 Flash V2V', provider: 'Google', category: 'video-to-video', familyId: 'google-gemini-omni-flash-1-1', familyName: 'Gemini Omni 1.1 Flash', modeName: 'Video to Video', supportsImageUpload: true, supportsVideoUpload: true, requiresVideoInput: true, imageInputKey: 'image_urls', imageInputMode: 'array', params: geminiOmniFlash11Params, creditEstimator: geminiOmniEditEstimator },
  { id: 'volcengine-video-to-video-lip-sync', name: 'Volcengine Video-to-Video Lip Sync', provider: 'Bytedance', category: 'video-to-video', supportsVideoUpload: true, requiresVideoInput: true, videoInputKey: 'video_url', videoInputMode: 'single', params: volcengineLipSyncParams },
  ...dec17Models,
  ...dec24Models,
  ...dec28Models,
  ...performanceModels,
];

// Kie documents local inpainting and original-pixel bounding boxes.
SUPPORTED_MODELS.push(...['wan/2-7-image','wan/2-7-image-pro'].map((id):AIModel=>{
  const base=SUPPORTED_MODELS.find(m=>m.id===id&&m.category==='text-to-image')!;
  return {...base,name:base.name+' Edit',category:'image-edit',supportsImageUpload:true,requiresImageInput:true,imageInputKey:'input_urls',imageInputMode:'array',params:wanImageParams.filter(p=>p.key!=='thinking_mode')};
}));
SUPPORTED_MODELS.push({id:'qwen2-1/image-to-image',name:'Qwen Image 2.1 Edit',provider:'Alibaba',category:'image-edit',supportsImageUpload:true,requiresImageInput:true,imageInputKey:'image_urls',imageInputMode:'array',
  params:[novSelect('Resolution','resolution',['1K','2K']),novSelect('Aspect ratio','aspect_ratio',['auto','1:1','4:3','3:4','3:2','2:3','16:9','9:16','21:9','9:21']),novSelect('Background','background',['opaque','transparent']),novSelect('Output format','output_format',['png','jpeg','webp']),{name:'Edit mask',key:'mask_url',type:'file',accept:'image/png',defaultValue:''}],
  creditEstimator:{creditsByParam:{key:'resolution',values:{'1K':4,'2K':8}}}});
for(const model of SUPPORTED_MODELS) if(/^gpt-image-2-6\/(flare|sunburst)-image-to-image$/.test(model.id)) {
  model.params=[...(model.params||[]),{name:'Edit mask (external)',key:'mask_url',type:'file',accept:'image/png',defaultValue:''},{name:'Markup overlay',key:'markup',type:'file',accept:'image/png',defaultValue:''}];
}

// One ordered reference slot for image editing models whose API accepts image arrays.
const referenceImageLimits: Record<string, number> = {
  'bytedance/seedream-v4-edit': 10, 'seedream/4.5-edit': 14,
  'seedream/5-pro-image-to-image': 10, 'seedream/5-5-image-to-image': 10,
  'wan/2-7-image':9,'wan/2-7-image-pro':9,'qwen2-1/image-to-image':10,
  'nano-banana-pro': 8, 'nano-banana-3': 14, 'nano-banana-2-1': 10,
  'minimax-h3/image-edit': 16, 'qwen3/image-to-image': 3,
  'gpt-image/1.5-image-to-image': 16,
  'gpt-image-2-6/economy-image-to-image': 16, 'gpt-image-2-6/flare-image-to-image': 16,
  'gpt-image-2-6/sunburst-image-to-image': 16,
};
for (const model of SUPPORTED_MODELS) {
  const maxFiles = referenceImageLimits[model.id];
  if (!maxFiles || !['image-to-image','image-edit'].includes(model.category)) continue;
  const key = model.imageInputKey || 'image_urls';
  const existing = model.params?.find(p => p.key === key);
  const reference: ModelParamConfig = {...existing, name:'Reference Images', key, type:'file',
    accept:'image/*', multiple:true, maxFiles, defaultValue:[]};
  model.params = [reference, ...(model.params || []).filter(p => p.key !== key)];
  model.imageInputKey = key;
  model.imageInputMode = 'array';
  model.supportsImageUpload = true;
}

// This is the small, reviewed frontier of the Kie catalog. Add an entry here
// whenever a model is added or re-priced, then run `npm run check:catalog`.
export const KIE_CATALOG: KieCatalogEntry[] = [
  ...dec28Models.map(m=>({id:m.id,category:m.category,sourceUrl:dec28PriceSources[m.id],verifiedAt:"2026-12-28",requiresCreditEstimate:true})),
  ...dec24Models.map(m=>({id:m.id,category:m.category,sourceUrl:'https://kie.ai/pricing',verifiedAt:'2026-12-23',requiresCreditEstimate:!['omnihuman-1-5/human-identification','omnihuman-1-5/subject-detection'].includes(m.id)})),
  ...(['text-to-video','image-to-video','reference-to-video'] as const).map(mode=>({id:'pixverse-v7/'+mode,category:mode==='text-to-video'?'text-to-video' as const:'image-to-video' as const,sourceUrl:'https://kie.ai/pixverse-v7',verifiedAt:'2026-12-17',requiresCreditEstimate:true})),
  ...dec17Models.map(m=>({id:m.id,category:m.category,sourceUrl:'https://kie.ai/pricing',verifiedAt:'2026-12-17',requiresCreditEstimate:true})),
  {id:'happywan/video-prime',category:'text-to-video',sourceUrl:'https://kie.ai/happywan?model=happywan%2Fvideo-prime',verifiedAt:'2026-12-17',requiresCreditEstimate:true},
  {id:'wan/2-7-image',category:'image-edit',sourceUrl:'https://kie.ai/wan-2-7-image',verifiedAt:'2026-12-14',requiresCreditEstimate:true},
  {id:'wan/2-7-image-pro',category:'image-edit',sourceUrl:'https://kie.ai/wan-2-7-image',verifiedAt:'2026-12-14',requiresCreditEstimate:true},
  {id:'qwen2-1/image-to-image',category:'image-edit',sourceUrl:'https://kie.ai/qwen-image-2.1',verifiedAt:'2026-12-14',requiresCreditEstimate:true},
  { id: 'kling-4.0/keyframe-to-video', category: 'text-to-video', sourceUrl: 'https://kie.ai/kling-4-0', verifiedAt: '2026-12-23', requiresCreditEstimate: true },
  { id: 'kling-4.0/keyframe-to-video', category: 'image-to-video', sourceUrl: 'https://kie.ai/kling-4-0', verifiedAt: '2026-12-23', requiresCreditEstimate: true },
  { id: 'kling-4.0/reference-to-video', category: 'image-to-video', sourceUrl: 'https://kie.ai/kling-4-0', verifiedAt: '2026-12-23', requiresCreditEstimate: true },
  { id: 'grok-imagine-image-2-0', category: 'text-to-image', sourceUrl: 'https://kie.ai/grok-imagine-image-2', verifiedAt: '2026-12-11', requiresCreditEstimate: true },
  { id: 'grok-imagine-image-2-0', category: 'image-to-image', sourceUrl: 'https://kie.ai/grok-imagine-image-2', verifiedAt: '2026-12-11', requiresCreditEstimate: true },
  { id: 'qwen3/text-to-image', category: 'text-to-image', sourceUrl: 'https://kie.ai/qwen-image-3', verifiedAt: '2026-12-11', requiresCreditEstimate: true },
  { id: 'qwen3/image-to-image', category: 'image-to-image', sourceUrl: 'https://kie.ai/qwen-image-3', verifiedAt: '2026-12-11', requiresCreditEstimate: true },
  { id: 'qwen3/pro-image-to-image', category: 'image-to-image', sourceUrl: 'https://kie.ai/qwen-image-3', verifiedAt: '2026-12-11', requiresCreditEstimate: true },
  { id: 'nano-banana-2-lite', category: 'text-to-image', sourceUrl: 'https://kie.ai/nano-banana-2-lite', verifiedAt: '2026-12-11', requiresCreditEstimate: true },
  { id: 'nano-banana-2-lite', category: 'image-to-image', sourceUrl: 'https://kie.ai/nano-banana-2-lite', verifiedAt: '2026-12-11', requiresCreditEstimate: true },
  { id: 'minimax-h3/text-to-video', category: 'text-to-video', sourceUrl: 'https://kie.ai/minimax-h3', verifiedAt: '2026-12-11', requiresCreditEstimate: true },
  { id: 'minimax-h3/reference-to-video', category: 'image-to-video', sourceUrl: 'https://kie.ai/minimax-h3', verifiedAt: '2026-12-11', requiresCreditEstimate: true },
  { id: 'wan/3-0-video', category: 'text-to-video', sourceUrl: 'https://kie.ai/wan-3', verifiedAt: '2026-12-11', requiresCreditEstimate: true },
  { id: 'wan/3-0-video-prime', category: 'text-to-video', sourceUrl: 'https://kie.ai/wan-3', verifiedAt: '2026-12-11', requiresCreditEstimate: true },
  { id: 'google/gemini-omni-flash-1-1', category: 'text-to-video', sourceUrl: 'https://kie.ai/gemini-omni-1-1-flash', verifiedAt: '2026-12-11', requiresCreditEstimate: true },
  { id: 'kling-3.0-omni/text-to-video', category: 'text-to-video', sourceUrl: 'https://kie.ai/kling-o3', verifiedAt: '2026-12-11', requiresCreditEstimate: true },
];

export interface GenerationLog {
  productionShotId?: string;
  sourceMediaUrls?: string[];
  generationJobId?: string;
  providerTaskId?: string;
  resultStorageError?: string;
  normalizedStatus?: string;
  logicalModel?: string;
  settingsSnapshot?: Record<string, any>;
  estimatedCost?: {usd:number|null;credits?:number;kind:string;source:string};
  finalCost?: {usd:number|null;credits?:number;kind:string;source:string};
  h3PromptMode?: 'original' | 'enhanced';
  h3PairId?: string;
  enhancedPrompt?: string;

  id: string;
  timestamp: string;
  modelId: string;
  modelName: string;
  provider: string;
  prompt: string;
  status: 'generating' | 'success' | 'failed';
  pollingState?: 'active' | 'retrying' | 'timed-out';
  taskId?: string;
  completedAt?: string;
  durationMs?: number;
  mediaUrl?: string; // Result URL (first image/video)
  mediaUrls?: string[]; // Array of result URLs (some models return multiple images)
  textResult?: string;
  scoreFiles?: Partial<Record<'full_mid_url' | 'melody_mid_url', string>>;
  error?: string;
  type: 'image' | 'video' | 'audio' | 'text' | 'archive';
  lastFrameUrl?: string;
  stemKinds?: string[];
}
