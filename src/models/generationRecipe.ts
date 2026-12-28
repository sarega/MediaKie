import type {AIModel, GenerationLog} from '../types';
import {localMediaUrls} from './assets';

// Preserve the composer inputs, not the short-lived URLs sent to the provider.
export async function archiveGenerationSettings(
  model: AIModel, params: Record<string, any>, prompt: string,
  image: string | undefined, video: string | undefined, workflow: string,
  archive: (url: string, kind?: string) => Promise<string>,
) {
  const fileKeys = new Set(model.params.filter(p => p.type === 'file').map(p => p.key));
  if (model.supportsImageUpload) fileKeys.add(model.imageInputKey || 'image_urls');
  if (model.supportsVideoUpload) fileKeys.add(model.videoInputKey || 'video_urls');
  const cache = new Map<string, Promise<string>>();
  const save = (url: string, kind?: string) => {
    if (!url || localMediaUrls(url).length) return Promise.resolve(url);
    if (!cache.has(url)) cache.set(url, archive(url, kind));
    return cache.get(url)!;
  };
  const settings: Record<string, any> = {prompt, __workflow: workflow, __recipeVersion: 1};
  const internal = new Set(['__voiceCue','__policy','__provider','__sourceDuration','__sourceWidth','__sourceHeight','__sourceAudioDuration','__sourceVideoMetadata','__inheritedResolution','__inheritedDuration']);
  for (const [key, value] of Object.entries(params)) {
    if ((key.startsWith('__') && !internal.has(key)) || value === undefined || typeof value === 'function') continue;
    const kind = key==='mesh_url'?'mesh':key.includes('video') ? 'video' : (key.includes('audio') || key==='reference_voice') ? 'audio' : 'image';
    const media = fileKeys.has(key);
    settings[key] = media && Array.isArray(value) ? await Promise.all(value.map(v => typeof v === 'string' ? save(v, kind) : v))
      : media && typeof value === 'string' ? await save(value, kind) : value;
  }
  if (image) settings.__sourceImage = await save(image, 'image');
  if (video) settings.__sourceVideo = await save(video, 'video');
  return settings;
}

export function legacyGenerationSettings(log: GenerationLog, model: AIModel): Record<string, any> {
  const settings = {...log.settingsSnapshot};
  if (settings.__recipeVersion) return settings;
  // A single recorded original may be recovered when there is no explicit media field.
  // Never guess the order of multiple references or use the generated result as input.
  const originals = log.sourceMediaUrls || [];
  if (originals.length === 1) {
    const url = originals[0];
    const type = /\.(mp4|mov|webm)(?:$|\?)/i.test(url) ? 'video' : /\.(png|jpe?g|webp|gif)(?:$|\?)/i.test(url) ? 'image' : '';
    const fields = model.params.filter(p => p.type === 'file' && settings[p.key]?.length);
    const hasField = fields.length > 0;
    if(fields.length===1 && !settings.__sourceImage && !settings.__sourceVideo && fields[0].accept?.includes(type+'/')){
      const field=fields[0], value=settings[field.key];
      if(typeof value==='string'||Array.isArray(value)&&value.length===1)
        settings[field.key]=field.multiple?[url]:url;
    }
    if (!hasField && type === 'image' && model.supportsImageUpload && !settings.__sourceImage) settings.__sourceImage = url;
    if (!hasField && type === 'video' && model.supportsVideoUpload && !settings.__sourceVideo) settings.__sourceVideo = url;
  }
  return settings;
}
