import {isPerformanceSource,performanceVideoKey} from './performanceVideo';
import {museVideoId} from './museVideo';
import {isHappyWan,validateHappyWanDurations} from './happywan';
import type {GenerationLog} from '../types';

export function readMediaMetadata(url:string, kind:'audio'|'video'): Promise<{duration:number;resolution?:string;width?:number;height?:number}|undefined> {
  return new Promise(resolve => {
    const media = document.createElement(kind);
    const finish = (result?:{duration:number;resolution?:string;width?:number;height?:number}) => {
      clearTimeout(timeout);
      media.onloadedmetadata = media.onerror = null;
      media.removeAttribute('src');
      media.load();
      resolve(result);
    };
    const timeout = setTimeout(() => finish(),8000);
    media.preload = 'metadata';
    media.onerror = () => finish();
    media.onloadedmetadata = () => {
      if (!Number.isFinite(media.duration) || media.duration <= 0) return finish();
      const edge = media instanceof HTMLVideoElement ? Math.min(media.videoWidth,media.videoHeight) : 0;
      const resolution = [480,720,1080].includes(edge) ? edge+'P' : edge===2160?'4K':undefined;
      finish({duration:media.duration,resolution,...(media instanceof HTMLVideoElement?{width:media.videoWidth,height:media.videoHeight}:{})});
    };
    media.src = url;
  });
}

export async function pricingMediaMetadata(id:string, params:Record<string,any>) {
  const audio = ['longcat/avatar-1-6','omnihuman-2-0','ace-music-v1-flash/score-transcribe','nvidia/nemotron-3-5-transcribe','infinitalk/from-audio'].includes(id) && typeof params.audio_url === 'string' && params.audio_url;
  const source=params[performanceVideoKey(id)];
  const videos = isPerformanceSource(id)?[source].flat().filter(url=>typeof url==='string'&&url):(
    isHappyWan(id) ||
    id === 'bytedance/seedance-2-5' ||
    id === 'bytedance/seedance-2-6' ||
    id === 'bytedance/seedance-2-6-flash' ||
    id === 'bytedance/seedance-2-fast' ||
    id === 'wan/3-0-video' || id === 'wan/3-0-video-prime' ||
    id === 'pixverse-v7/reference-to-video' || id === museVideoId
  ) && Array.isArray(params.reference_video_urls)
    ? params.reference_video_urls.filter((url:unknown):url is string => typeof url === 'string' && !!url) : [];
  const imageMetadata=id==='ideogram/v4-6-dev-edit'&&typeof params.image_url==='string'?await new Promise<{width:number,height:number}|undefined>(resolve=>{const img=new Image();const timeout=setTimeout(()=>resolve(undefined),8000);img.onload=()=>{clearTimeout(timeout);resolve({width:img.naturalWidth,height:img.naturalHeight});};img.onerror=()=>{clearTimeout(timeout);resolve(undefined);};img.src=params.image_url;}):undefined;
  const [audioMetadata,videoMetadata] = await Promise.all([
    audio ? readMediaMetadata(audio,'audio').then(value=>value??(id==='nvidia/nemotron-3-5-transcribe'?readMediaMetadata(audio,'video'):undefined)) : undefined,
    Promise.all(videos.map((url:string) => readMediaMetadata(url,'video'))),
  ]);
  const validVideos = videoMetadata.length && videoMetadata.every(item => item != null);
  return {
    ...(imageMetadata?{__sourceWidth:imageMetadata.width,__sourceHeight:imageMetadata.height}:{}),
    ...(audioMetadata ? {__sourceAudioDuration:audioMetadata.duration} : {}),
    ...(validVideos ? {__sourceVideoMetadata:videoMetadata,
      __sourceDuration:videoMetadata.reduce((sum,item) => sum + item!.duration,0)} : {}),
  };
}

export async function draftPricing(log:GenerationLog | undefined) {
  if (!log || log.status !== 'success' || log.settingsSnapshot?.draft !== true) return undefined;
  const hasVideo = Boolean(log.settingsSnapshot.reference_video_urls?.length || log.settingsSnapshot.__draftInputVideo);
  const url = log.mediaUrls?.[0] || log.mediaUrl;
  const actual = url ? await readMediaMetadata(url,'video') : undefined;
  const outputDuration = actual?.duration ?? Number(log.settingsSnapshot.duration || (log.modelId==='kling-4.5-preview/reference-to-video'?10:undefined));
  if (outputDuration <= 0 || !Number.isFinite(outputDuration)) return undefined;
  const inputDuration = Number(log.settingsSnapshot.__sourceDuration);
  if (hasVideo && (!Number.isFinite(inputDuration) || inputDuration <= 0)) return undefined;
  return {hasVideo,outputDuration,...(hasVideo ? {inputDuration} : {})};
}

export async function validateHappyWanMedia(params:Record<string,any>, videos?:{duration:number}[]) {
  const clips = Array.isArray(params.reference_video_urls) ? params.reference_video_urls : [];
  const audio = Array.isArray(params.reference_audio_urls) ? params.reference_audio_urls : [];
  const [videoDurations,audioDurations] = await Promise.all([
    videos?.map(item => item.duration) ?? Promise.all(clips.map(async (url:string) => (await readMediaMetadata(url,'video'))?.duration)),
    Promise.all(audio.map(async (url:string) => (await readMediaMetadata(url,'audio'))?.duration)),
  ]);
  validateHappyWanDurations('video',videoDurations,Number(params.duration));
  validateHappyWanDurations('audio',audioDurations);
}

export async function validateReferenceClips(params:Record<string,any>,magi=false){
 const min=magi?2:3;
 for(const kind of ['video','audio'] as const){
  const urls=params['reference_'+kind+'_urls']||[];
  if(!urls.length)continue;
  const entries=kind==='video'&&params.__sourceVideoMetadata?.length===urls.length?params.__sourceVideoMetadata:await Promise.all(urls.map((url:string)=>readMediaMetadata(url,kind)));
  if(!magi&&kind==='video'&&entries.some((v:any)=>v?.width>1920||v?.height>1920))throw new Error('PixVerse V7 reference video sides must not exceed 1920 px.');
  if(entries.some((v:any)=>!Number.isFinite(v?.duration)||v.duration<min||v.duration>30)||entries.reduce((n:number,v:any)=>n+v.duration,0)>30.001)
   throw new Error((magi?'MAGI-2':'PixVerse V7')+' reference '+kind+' must be '+min+'–30 seconds each, at most 30 seconds total, with readable metadata.');
 }
}
