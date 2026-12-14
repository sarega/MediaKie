import type {Workflow} from './workflows';

export const happyWanInputs = {
  first_frame_url:'image', last_frame_url:'image',
  reference_image_urls:'image', reference_video_urls:'video', reference_audio_urls:'audio',
} as const;

export type HappyWanMediaKind = typeof happyWanInputs[keyof typeof happyWanInputs];
export const happyWanMedia = {
  image:{maxFiles:50,maxMB:30,mimes:{jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',bmp:'image/bmp',webp:'image/webp',
    heic:'image/heic',heif:'image/heif',tif:'image/tiff',tiff:'image/tiff',gif:'image/gif'}},
  video:{maxFiles:10,maxMB:100,mimes:{mp4:'video/mp4',mov:'video/quicktime'}},
  audio:{maxFiles:10,maxMB:15,mimes:{mp3:'audio/mpeg',wav:'audio/wav'}},
};

export const isHappyWan = (id:string) => id === 'happywan/video' || id === 'happywan/video-prime';

export function happyWanKind(key:string): HappyWanMediaKind | undefined {
  return Object.hasOwn(happyWanInputs,key) ? happyWanInputs[key as keyof typeof happyWanInputs] : undefined;
}

export function happyWanFileType(kind:HappyWanMediaKind,mime:string,name = '') {
  const formats:Record<string,string> = happyWanMedia[kind].mimes;
  const aliases:Record<string,string> = {'audio/x-wav':'audio/wav','audio/wave':'audio/wav','audio/vnd.wave':'audio/wav',
    'image/jpg':'image/jpeg','image/x-ms-bmp':'image/bmp','image/heic-sequence':'image/heic','image/heif-sequence':'image/heif'};
  const type = aliases[mime] || mime;
  const extension = name.split('.').at(-1)?.toLowerCase() || '';
  return Object.values(formats).includes(type) ? type : formats[extension];
}

export function validateHappyWanDurations(kind:'audio'|'video',durations:(number|undefined)[],output?:number) {
  if (durations.some(duration => duration !== undefined && (duration < 2 || duration > 45)))
    throw new Error(`Each reference ${kind} must be 2–45 seconds.`);
  const total = durations.reduce<number>((sum,duration) => sum+(duration ?? 0),0);
  if (total > 45) throw new Error(`Reference ${kind} duration must total at most 45 seconds.`);
  if (kind === 'video' && output !== undefined && output > 0 && total+output > 90)
    throw new Error('Reference videos plus output must total at most 90 seconds.');
}

export function happyWanMediaForWorkflow(key:string,workflow:Workflow) {
  if (!happyWanKind(key)) return true;
  if (workflow === 'text-to-video') return false;
  if (workflow === 'image-to-video' || workflow === 'frames') return !key.startsWith('reference_');
  if (workflow === 'reference' || workflow === 'video-to-video' || workflow === 'extend') return key.startsWith('reference_');
  return true;
}

export function happyWanWorkflowInput(params:Record<string,any>,workflow:Workflow) {
  const input = Object.fromEntries(Object.entries(params).filter(([key]) => happyWanMediaForWorkflow(key,workflow)));
  if (workflow === 'text-to-video' || workflow === 'image-to-video' || workflow === 'frames') input.reference_task_type = 'auto';
  return input;
}

// Old drafts can contain uppercase labels or image-only formats from a different model.
// Normalize legacy labels; reject unsupported explicit API values rather than silently changing MOV.
export function happyWanOutputFormat(value:unknown): 'mp4'|'mov'|undefined {
  if (value == null || value === '') return undefined;
  if (typeof value !== 'string') throw new Error('HappyWan output format must be MP4 or MOV.');
  const format = value.trim().toLowerCase();
  if (format === 'mp4' || format === 'mov') return format;
  throw new Error('HappyWan output format must be MP4 or MOV.');
}
export function restoreHappyWanFormat(value:unknown): 'mp4'|'mov' {
  try {return happyWanOutputFormat(value) || 'mp4';} catch {return 'mp4';}
}
export function normalizeHappyWanInput(params:Record<string,any>) {
  const input={...params};
  const format=happyWanOutputFormat(input.output_format);
  if (format) input.output_format=format; else delete input.output_format;
  if (typeof input.duration==='string' && input.duration.trim() && Number.isFinite(Number(input.duration))) input.duration=Number(input.duration);
  return input;
}
