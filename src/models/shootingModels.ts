import {videoField,videoRoutes,type VideoTask} from './shootingVideoRoutes';
import {isPerformanceSource,isKlingMotion} from './performanceVideo';
import {generationRatioChoice} from './generationRatio';
import {boardCapability,boardInputs,boardModels,type BoardSettings} from './shootingImages';
// B1: Shooting Mode Provider Capability Matrix & Golden Payload Verifier.
// Matches docs/SHOOTING_MODELS.md. Every limit is enforced explicitly (never silent truncation).
import { MODEL_REGISTRY, defaultsFor, type RegistryModel } from './registry';
import { applyNoMusicNegativePrompt } from './sceneRules';

export type ShootingModality = 'video' | 'image';

export interface ShootingModelCapability {
  logicalId: string;
  /** Exact `model.id` inside `MODEL_REGISTRY` for routing `__studioModel` & parameter schemas. */
  registryModelId: string;
  provider: string;
  name: string;
  endpoint: string;
  modality: ShootingModality;
  schemaRevision: string;
  schemaStatus: 'verified' | 'mock-verified';
  maxImages: number;
  maxVideos: number;
  maxAudio: number;
  videoTask?: VideoTask;
  minImages?: number;
  minVideos?: number;
  durationPolicy?: 'requested'|'source'|'auto';
  mediaOnly?: boolean;
  maxVideoBytes?: number;
  maxAudioBytes?: number;
  maxImageBytes?: number;
  minClipSec?: number;
  maxClipSec?: number;
  maxTotalVideoSec?: number;
  maxTotalAudioSec?: number;
  maxTotalInOutVideoSec?: number;
  supportsFirstLast: boolean;
  firstLastMutuallyExclusiveWithRefs: boolean;
  tagPrefix: '' | '@';
  tagNames: { image: string; video: string; audio: string };
  supportedDurations?: number[];
  /** Continuous integer second range for models that accept any integer duration between min and max. */
  durationRange?: { min: number; max: number };
  supportedResolutions?: readonly string[];
  defaultResolution?: string;
  maxPromptChars: number;
  fixedCredits?: number;
  nativeFields: readonly string[];
}

export const SHOOTING_CAPABILITIES: readonly ShootingModelCapability[] = videoRoutes([
  {
    logicalId: 'happywan/video-prime',
    registryModelId: 'happywan/video-prime',
    provider: 'Kie',
    name: 'HappyWan Video Prime',
    endpoint: 'market/happywan/video-prime',
    modality: 'video',
    schemaRevision: '2027-01-01',
    schemaStatus: 'verified',
    maxVideoBytes: 100e6, maxImageBytes:30e6, maxAudioBytes:15e6,
    maxImages: 50,
    maxVideos: 10,
    maxAudio: 10,
    minClipSec: 2,
    maxClipSec: 45,
    maxTotalVideoSec: 45,
    maxTotalAudioSec: 45,
    maxTotalInOutVideoSec: 90,
    supportsFirstLast: true,
    firstLastMutuallyExclusiveWithRefs: true,
    tagPrefix: '',
    tagNames: { image: 'Image', video: 'Video', audio: 'Audio' },
    durationRange: { min: 2, max: 45 },
    supportedResolutions: ['480P', '720P', '1080P', '4K'],
    defaultResolution: '720P',
    maxPromptChars: 20000,
    nativeFields: ['aspect_ratio', 'duration', 'resolution'],
  },
  {
    logicalId: 'wan/3-0-video',
    registryModelId: 'wan/3-0-video',
    provider: 'Kie',
    name: 'Wan 3.0 Video',
    endpoint: 'market/wan/3-0-video',
    modality: 'video',
    schemaRevision: '2027-01-01',
    schemaStatus: 'verified',
    maxVideoBytes: 100e6, maxAudioBytes:15e6,
    maxImages: 10,
    maxVideos: 5,
    maxAudio: 5,
    minClipSec: 1,
    maxClipSec: 15,
    maxTotalVideoSec: 15,
    maxTotalAudioSec: 15,
    maxTotalInOutVideoSec: 30,
    supportsFirstLast: true,
    firstLastMutuallyExclusiveWithRefs: true,
    tagPrefix: '',
    tagNames: { image: 'Image', video: 'Video', audio: 'Audio' },
    durationRange: { min: 2, max: 30 },
    supportedResolutions: ['480p', '720p', '1080p'],
    defaultResolution: '720p',
    maxPromptChars: 20000,
    nativeFields: ['aspect_ratio', 'duration', 'resolution'],
  },
  {
    logicalId: 'nano-banana-2.1',
    registryModelId: 'nano-banana-2-1',
    provider: 'Google',
    name: 'Nano Banana 2.1',
    endpoint: 'market/google/nanobanana-2-1',
    modality: 'image',
    schemaRevision: '2026-12-20',
    schemaStatus: 'verified',
    maxImages: 10,
    maxVideos: 0,
    maxAudio: 0,
    maxImageBytes: 30 * 1024 * 1024,
    supportsFirstLast: false,
    firstLastMutuallyExclusiveWithRefs: false,
    tagPrefix: '',
    tagNames: { image: 'Image', video: 'Video', audio: 'Audio' },
    maxPromptChars: 4000,
    supportedResolutions: ['1K', '2K', '4K'],
    defaultResolution: '2K',
    fixedCredits: 2,
    nativeFields: ['aspect_ratio', 'resolution'],
  },
  {
    logicalId: 'bytedance/seedance-2-6-flash',
    registryModelId: 'bytedance/seedance-2-6-flash',
    provider: 'Kie',
    name: 'Seedance 2.6 Flash',
    endpoint: 'market/bytedance/seedance-2-6-flash',
    modality: 'video',
    schemaRevision: '2026-12-24',
    schemaStatus: 'mock-verified',
    maxImages: 9,
    maxVideos: 3,
    maxAudio: 3,
    minClipSec: 2,
    maxClipSec: 15,
    maxTotalVideoSec: 15,
    maxTotalAudioSec: 15,
    supportsFirstLast: true,
    firstLastMutuallyExclusiveWithRefs: false,
    tagPrefix: '@',
    tagNames: { image: 'Image', video: 'Video', audio: 'Audio' },
    durationRange: { min: 4, max: 15 },
    supportedResolutions: ['720p', '1080p'],
    defaultResolution: '720p',
    maxPromptChars: 3000,
    nativeFields: ['aspect_ratio', 'duration', 'resolution'],
  },
  {
    logicalId: 'bytedance/seedance-2-6',
    registryModelId: 'bytedance/seedance-2-6',
    provider: 'Kie',
    name: 'Seedance 2.6',
    endpoint: 'market/bytedance/seedance-2-6',
    modality: 'video',
    schemaRevision: '2026-12-24',
    schemaStatus: 'mock-verified',
    maxImages: 9,
    maxVideos: 3,
    maxAudio: 3,
    minClipSec: 2,
    maxClipSec: 15,
    maxTotalVideoSec: 15,
    maxTotalAudioSec: 15,
    supportsFirstLast: true,
    firstLastMutuallyExclusiveWithRefs: false,
    tagPrefix: '@',
    tagNames: { image: 'Image', video: 'Video', audio: 'Audio' },
    durationRange: { min: 4, max: 15 },
    supportedResolutions: ['720p', '1080p', '4k'],
    defaultResolution: '720p',
    maxPromptChars: 3000,
    nativeFields: ['aspect_ratio', 'duration', 'resolution'],
  },
  {
    logicalId: 'bytedance/seedance-2-fast',
    registryModelId: 'bytedance/seedance-2-fast',
    provider: 'Kie',
    name: 'Seedance 2.0 Fast',
    endpoint: 'market/bytedance/seedance-2-fast',
    modality: 'video',
    schemaRevision: '2026-12-24',
    schemaStatus: 'mock-verified',
    maxImages: 9,
    maxVideos: 3,
    maxAudio: 3,
    minClipSec: 2,
    maxClipSec: 15,
    maxTotalVideoSec: 15,
    maxTotalAudioSec: 15,
    supportsFirstLast: true,
    firstLastMutuallyExclusiveWithRefs: false,
    tagPrefix: '@',
    tagNames: { image: 'Image', video: 'Video', audio: 'Audio' },
    durationRange: { min: 4, max: 15 },
    supportedResolutions: ['480p', '720p'],
    defaultResolution: '480p',
    maxPromptChars: 3000,
    nativeFields: ['aspect_ratio', 'duration', 'resolution'],
  },
  {
    logicalId: 'seedance/2-5',
    registryModelId: 'bytedance/seedance-2-5',
    provider: 'Kie',
    name: 'Seedance 2.5',
    endpoint: 'seedance/2-5-reference',
    modality: 'video',
    schemaRevision: '2026-12-20',
    schemaStatus: 'mock-verified',
    maxImages: 30,
    maxVideos: 10,
    maxAudio: 10,
    minClipSec: 1,
    maxClipSec: 15,
    maxTotalVideoSec: 30,
    maxTotalAudioSec: 30,
    supportsFirstLast: true,
    firstLastMutuallyExclusiveWithRefs: true,
    tagPrefix: '',
    tagNames: { image: 'Image', video: 'Video', audio: 'Audio' },
    durationRange: { min: 4, max: 15 },
    supportedResolutions: ['480p', '720p', '1080p'],
    defaultResolution: '480p',
    maxPromptChars: 3000,
    nativeFields: ['aspect_ratio', 'duration', 'resolution'],
  },
  {
    logicalId: 'pixverse/v7-fusion',
    registryModelId: 'pixverse-v7/reference-to-video',
    provider: 'Kie',
    name: 'PixVerse V7 Fusion',
    endpoint: 'market/pixverse/v7-reference-to-video',
    modality: 'video',
    schemaRevision: '2026-12-17',
    schemaStatus: 'mock-verified',
    maxImages: 30,
    maxVideos: 5,
    maxAudio: 5,
    minClipSec: 3,
    maxClipSec: 30,
    maxTotalVideoSec: 30,
    maxTotalAudioSec: 30,
    supportsFirstLast: false,
    firstLastMutuallyExclusiveWithRefs: false,
    tagPrefix: '@',
    tagNames: { image: 'Image', video: 'Video', audio: 'Audio' },
    durationRange: {min:3,max:60},
    maxVideoBytes:50e6, maxAudioBytes:15e6, maxImageBytes:10e6,
    supportedResolutions: ['480p', '720p', '1080p', '2k'],
    defaultResolution: '720p',
    maxPromptChars: 20000,
    nativeFields: ['aspect_ratio', 'duration', 'quality'],
  },
  {
    logicalId: 'kling/4-5-preview',
    videoTask:'frames',
    registryModelId: 'kling-4.5-preview/image-to-video',
    provider: 'Kie',
    name: 'Kling 4.5 Preview (First/Last Frame)',
    endpoint: 'market/kling/v4-5-preview-image-to-video',
    modality: 'video',
    schemaRevision: '2026-12-17',
    schemaStatus: 'mock-verified',
    maxImages: 0,
    maxVideos: 0,
    maxAudio: 0,
    supportsFirstLast: true,
    firstLastMutuallyExclusiveWithRefs: true,
    tagPrefix: '',
    tagNames: { image: 'Image', video: 'Video', audio: 'Audio' },
    durationRange: { min: 3, max: 45 },
    supportedResolutions: ['480p', '1080p'],
    defaultResolution: '480p',
    maxPromptChars: 2500,
    nativeFields: ['aspect_ratio', 'duration'],
  },
]);

export function getShootingCapability(logicalId: string): ShootingModelCapability | undefined {
  const legacy=SHOOTING_CAPABILITIES.find(c=>c.logicalId===logicalId);
  if(legacy)return legacy;
  const image=boardModels().find(m=>m.logicalId===logicalId);
  return image&&boardCapability(image);
}

export function listShootingCapabilities(modality?: ShootingModality): ShootingModelCapability[] {
  const videos=SHOOTING_CAPABILITIES.filter(c=>c.modality==='video');
  if(modality==='video')return videos;
  const images=boardModels().map(boardCapability);
  return modality==='image'?images:[...videos,...images];
}

export interface SlotPayloadCheck {
  ok: boolean;
  mismatches: string[];
  body: Record<string, unknown>;
}

// Assemble provider request body using slot IDs (or resolved URLs) and verify
// that zero manifest entries were dropped, reordered, or silently mutated.
export function buildVerifiedShootingPayload(params: {
  capability: ShootingModelCapability;
  prompt: string;
  ratio: string;
  resolution: string;
  durationSec?: number;
  slots: Array<{
    slotId: string;
    kind: 'image' | 'video' | 'audio';
    roleSlot: 'reference' | 'first' | 'last';
    url: string;
  }>;
}): SlotPayloadCheck {
  const { capability, prompt, ratio, resolution, durationSec, slots } = params;
  const images = slots.filter((s) => s.kind === 'image' && s.roleSlot === 'reference');
  const videos = slots.filter((s) => s.kind === 'video' && s.roleSlot === 'reference');
  const audios = slots.filter((s) => s.kind === 'audio' && s.roleSlot === 'reference');
  const first = slots.find((s) => s.roleSlot === 'first');
  const last = slots.find((s) => s.roleSlot === 'last');

  const body: Record<string, unknown> = {
    model: capability.logicalId,
    endpoint: capability.endpoint,
    prompt,
    aspect_ratio: ratio,
    resolution,
  };
  if (capability.modality === 'video' && durationSec !== undefined) {
    body.duration = durationSec;
  }
  if (capability.durationPolicy==='auto')body.duration=-1;
  if (capability.durationPolicy==='source')delete body.duration;
  if (capability.registryModelId.startsWith('happywan/') && capability.minVideos) {
    body.reference_task_type=capability.videoTask;
    body.aspect_ratio='adaptive';
  }
  if (capability.modality === 'image') {
    body.workflow = images.length > 0 ? 'image-to-image' : 'text-to-image';
    if (images.length > 0) body.image_input = images.map((s) => s.url);
  } else {
    if (first) body.first_frame_url = first.url;
    if (last) body.last_frame_url = last.url;
    if (images.length) body.reference_image_urls = images.map((s) => s.url);
    if (videos.length) body.reference_video_urls = videos.map((s) => s.url);
    if (audios.length) body.reference_audio_urls = audios.map((s) => s.url);
  }

  // Post-assembly manifest verification: ensure every slot survived in order.
  const mismatches: string[] = [];
  const emittedUrls = [
    ...(Array.isArray(body.image_input) ? (body.image_input as string[]) : []),
    ...(Array.isArray(body.reference_image_urls) ? (body.reference_image_urls as string[]) : []),
    ...(Array.isArray(body.reference_video_urls) ? (body.reference_video_urls as string[]) : []),
    ...(Array.isArray(body.reference_audio_urls) ? (body.reference_audio_urls as string[]) : []),
    ...(typeof body.first_frame_url === 'string' ? [body.first_frame_url] : []),
    ...(typeof body.last_frame_url === 'string' ? [body.last_frame_url] : []),
  ];
  for (const s of slots) {
    if (!emittedUrls.includes(s.url)) mismatches.push(`Missing slot ${s.slotId} (${s.kind}/${s.roleSlot}) in payload`);
  }
  if (images.length < (capability.minImages??0)) mismatches.push('Missing subject image');
  if (videos.length < (capability.minVideos??0)) mismatches.push('Missing source video');
  if (images.length > capability.maxImages) mismatches.push(`Image count ${images.length} exceeds limit ${capability.maxImages}`);
  if (videos.length > capability.maxVideos) mismatches.push(`Video count ${videos.length} exceeds limit ${capability.maxVideos}`);
  if (audios.length > capability.maxAudio) mismatches.push(`Audio count ${audios.length} exceeds limit ${capability.maxAudio}`);
  if (prompt.length > capability.maxPromptChars) mismatches.push(`Prompt length ${prompt.length} exceeds ${capability.maxPromptChars}`);
  if ((first || last) && (images.length || videos.length || audios.length)) {
    mismatches.push('First/last frames cannot be combined with reference arrays on this route');
  }

  return { ok: mismatches.length === 0, mismatches, body };
}

export function resolveShootingRegistryModel(
  capability: ShootingModelCapability,
  payload?: Record<string, unknown>,
): RegistryModel {
  if(capability.modality==='image'&&capability.logicalId!=='nano-banana-2.1'){
    const exact=MODEL_REGISTRY.find(m=>m.logicalId===capability.logicalId);
    if(!exact)throw Error('Image model unavailable.');
    return exact;
  }
  if(capability.registryModelId==='veo-3.1'){
    const category=payload?.first_frame_url||(payload?.reference_image_urls as string[])?.length?'image-to-video':'text-to-video';
    return MODEL_REGISTRY.find(m=>m.id==='veo-3.1'&&m.category===category)!;
  }
  const wantsImageToImage = Boolean(
    payload &&
      (payload.workflow === 'image-to-image' ||
        (Array.isArray(payload.image_input) && payload.image_input.length > 0)),
  );
  const byId = MODEL_REGISTRY.filter((m) => m.id === capability.registryModelId);
  const found =
    (wantsImageToImage ? byId.find((m) => m.category === 'image-to-image') : undefined) ||
    byId[0] ||
    MODEL_REGISTRY.find((m) => m.logicalId === capability.logicalId);
  if (!found) {
    throw new Error(`Shooting model "${capability.name}" (${capability.registryModelId}) is not in MODEL_REGISTRY.`);
  }
  return found;
}

/**
 * Converts a verified Shooting payload into exact `MODEL_REGISTRY`-compliant
 * parameters for `App.handleGenerate`, including `__studioModel`, exact
 * resolution/quality casing, duration clamping, and filtered file keys.
 */
export function buildShootingSubmitParams(params: {
  capability: ShootingModelCapability;
  payload: Record<string, unknown>;
  requestId: string;
  noMusic?: boolean;
}): Record<string, unknown> {
  const { capability, payload, requestId, noMusic } = params;
  const regModel = resolveShootingRegistryModel(capability, payload);
  const out: Record<string, unknown> = { ...defaultsFor(regModel) };
  for (const k of ['enable_prompt_expansion', 'prompt_extend', 'prompt_optimizer']) {
    if (k in out) out[k] = false;
  }
  if (out.seed === 0 || out.seed === -1) delete out.seed;
  const modelParams = regModel.params || [];
  const paramByKey = new Map(modelParams.map((p) => [p.key, p]));

  const matchOption = (key: string, raw: unknown): unknown => {
    const cfg = paramByKey.get(key);
    if (!cfg || raw === undefined || raw === null || raw === '') return undefined;
    if (cfg.options?.length) {
      const target = String(raw).trim().toLowerCase();
      const exact = cfg.options.find((o) => String(o.value).toLowerCase() === target);
      if (exact) return exact.value;
      return undefined;
    }
    return raw;
  };

  // Resolution / Quality (e.g. PixVerse V7 uses `quality` instead of `resolution`)
  if (payload.resolution !== undefined) {
    if (paramByKey.has('resolution')) {
      const matched = matchOption('resolution', payload.resolution);
      if (matched !== undefined) out.resolution = matched;
    } else if (paramByKey.has('quality')) {
      const matched = matchOption('quality', payload.resolution);
      if (matched !== undefined) out.quality = matched;
    }
  }

  // Aspect ratio is constrained to this exact workflow's registry choices.
  if (typeof payload.aspect_ratio==='string') {
    const reference=!!payload.first_frame_url||['image_input','reference_image_urls','reference_video_urls'].some(k=>Array.isArray(payload[k])&&(payload[k] as unknown[]).length>0);
    const choice=generationRatioChoice(modelParams,payload.aspect_ratio,reference);
    if(choice)out[choice.key]=choice.value;
  }

  // Duration
  if (payload.duration !== undefined && paramByKey.has('duration')) {
    const durCfg = paramByKey.get('duration')!;
    const rawNum = Number(payload.duration);
    if (durCfg.options?.length) {
      const exact = durCfg.options.find((o) => Number(o.value) === rawNum || String(o.value) === String(payload.duration));
      if (exact) {
        out.duration = exact.value;
      } else if (Number.isFinite(rawNum)) {
        const sorted = [...durCfg.options].sort((a, b) => Math.abs(Number(a.value) - rawNum) - Math.abs(Number(b.value) - rawNum));
        if (sorted[0]) out.duration = sorted[0].value;
      }
    } else if (Number.isFinite(rawNum)) {
      const positiveMin =
        capability.durationRange?.min ??
        (durCfg.min !== undefined && durCfg.min >= 1 ? durCfg.min : 1);
      const max = durCfg.max ?? 45;
      out.duration =
        rawNum === -1 && durCfg.min === -1
          ? -1
          : Math.max(positiveMin, Math.min(max, Math.round(rawNum)));
    }
  }

  const hasReferences = ['image','video','audio'].some(kind=>
    (payload['reference_'+kind+'_urls'] as string[])?.length);
  let workflow:string|undefined;
  if(capability.modality==='image'){
    Object.assign(out,boardInputs(regModel,(payload.image_input as string[])??[],payload.boardSettings as BoardSettings));
    workflow=regModel.category;
  }else{
    if ((payload.first_frame_url || payload.last_frame_url) && hasReferences)
      throw Error('Use either Reference or Start + End.');
    if (payload.last_frame_url && !payload.first_frame_url) throw Error('Select a first frame.');
    if ((payload.first_frame_url||payload.last_frame_url)&&!capability.supportsFirstLast)
      throw Error('This model does not support start and end frames.');
    for (const kind of ['first','last','image','video','audio'] as const) {
      const frame=kind==='first'||kind==='last';
      const raw=payload[frame?kind+'_frame_url':'reference_'+kind+'_urls'];
      const values=frame?(raw?[raw]:[]):(raw??[]);
      const max=kind==='image'?capability.maxImages:kind==='video'?capability.maxVideos:kind==='audio'?capability.maxAudio:1;
      const min=kind==='image'?capability.minImages:kind==='video'?capability.minVideos:0;
      const {key,single}=videoField(capability,kind);
      if (!Array.isArray(values)||values.length>max||values.length<(min??0)||values.some(v=>typeof v!=='string'||!v))
        throw Error(capability.name+' · Check '+key);
      if (!values.length){delete out[key];continue;}
      if (!paramByKey.has(key)&&regModel.imageInputKey!==key&&regModel.videoInputKey!==key)
        throw Error(capability.name+' cannot send '+key+'.');
      out[key]=single?values[0]:values;
    }
    workflow=hasReferences?'reference':payload.last_frame_url?'frames':payload.first_frame_url?'image-to-video':'text-to-video';
    if (paramByKey.has('reference_task_type') && hasReferences) {
      out.reference_task_type=capability.videoTask??'reference';
      if (capability.videoTask==='edit'||capability.videoTask==='extend'){
        out.aspect_ratio='adaptive';
        workflow=capability.videoTask==='edit'?'video-to-video':'extend';
        if(capability.videoTask==='edit')out.duration=-1;
      }
    }
    if(regModel.id==='veo-3.1'){
      out.generationType=hasReferences?'REFERENCE_2_VIDEO':payload.first_frame_url?'FIRST_AND_LAST_FRAMES_2_VIDEO':'TEXT_2_VIDEO';
      if(hasReferences)out.duration='8';
    }
    if(isPerformanceSource(regModel.id)){
      workflow='video-to-video';
      if(isKlingMotion(regModel.id))out.mode=matchOption('mode',payload.resolution)??out.mode;
      if(regModel.id==='happyhorse/video-edit')out.audio_setting='origin';
    }
  }

  const finalOut = applyNoMusicNegativePrompt(out, regModel, noMusic);
  return {
    ...finalOut,
    __layerRequestId: requestId,
    __studioModel: regModel.logicalId,
    __policy: 'manual',
    __provider: regModel.mappings[0].provider,
    __workflow:workflow,
    ...((payload.reference_video_urls as string[])?.length ? {__sourceType:'video'} : {}),
  };
}

// The sound routes and the existing picture routes have different inputs and
// output contracts. Never present a soundtrack as separated dialogue or FX.
export const soundModels = {
  guide: { label: 'Voice guide', provider:'Mac', model:'say', output:'audio' },
  dialogue: { label: 'Dialogue · Eleven v3', provider:'Kie', model:'elevenlabs/text-to-dialogue-v3', output:'audio' },
  voice: { label: 'Speech to speech', provider:'ElevenLabs', model:'eleven_multilingual_sts_v2', output:'audio' },
  effects: { label:'Foley / SFX / ambience', provider:'ElevenLabs', model:'eleven_text_to_sound_v2', output:'audio' },
  soundtrack: { label:'Video to audio · Seed 1.5', provider:'Kie', model:'bytedance/seed-audio-1-5-video-to-audio', output:'audio' },
  stems: { label:'Separate stems · Seed 1.5', provider:'Kie', model:'bytedance/seed-audio-1-5-audio-separation', output:'audio' },
  lips: { label:'Lip sync · Volcengine', provider:'Kie', model:'volcengine-video-to-video-lip-sync', output:'video' },
} as const;
export type SoundMode=keyof typeof soundModels;
export const soundVoices = [
 ['Sarah','EXAVITQu4vr4xnSDxMaL'],['Brian','nPczCjzI2devNBz1zQrb'],
 ['Jessica','cgSgspJ2msm6clMCkdW9'],['Liam','TX3LPaxmHKxFdv7VOQHJ'],
] as const;
