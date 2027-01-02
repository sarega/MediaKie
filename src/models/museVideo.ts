import type {Workflow} from './workflows';

// Kie uses a single model ID. Keep the editor and existing project keys
// stable and translate them only at the provider boundary.
// https://docs.kie.ai/market/muse/video-2-0
export const museVideoId='muse/video-2-0';
export const museRatios=['16:9','9:16','1:1','4:3','3:4','21:9','auto'];
export const museWorkflows:Workflow[]=['text-to-video','image-to-video','reference','video-to-video','extend'];
export const museMedia=[
  {local:'reference_image_urls',wire:'reference_images',kind:'image',max:20,name:'Reference images (@Image1)'},
  {local:'reference_video_urls',wire:'reference_videos',kind:'video',max:5,name:'Reference videos (@Video1)'},
  {local:'reference_audio_urls',wire:'reference_audios',kind:'audio',max:5,name:'Reference audio (@Audio1)'},
] as const;

export function museDraftError(workflow:Workflow,values:Record<string,any>,prompt:string,seconds?:number){
  if(workflow==='image-to-video'&&!values.reference_image_urls?.length)return 'Add an image for @Image1.';
  if(workflow==='video-to-video'&&!values.reference_video_urls?.length)return 'Add a video for @Video1.';
  if(workflow==='extend'&&!values.previous_video)return 'Add the previous shot to continue.';
  if(workflow==='reference'&&!museMedia.some(p=>values[p.local]?.length))return 'Add a reference image, video or audio clip.';
  if(seconds!==undefined&&seconds>30.001)return 'Muse reference videos must total 30 seconds or less.';
  if(prompt.trim().length>32000)return 'Muse prompts can contain up to 32,000 characters.';
  return '';
}

function mediaUrl(value:unknown){
  if(typeof value==='string'){
    try{
      const url=new URL(value);
      if(['https:','http:'].includes(url.protocol)&&!url.username&&!url.password)return value.trim();
    }catch{/* Invalid or unresolved local reference. */}
  }
  throw Error('Muse Video 2.0 requires uploaded media or HTTP(S) URLs.');
}
export function prepareMuseVideo(input:Record<string,any>){
  const prompt=typeof input.prompt==='string'?input.prompt.trim():'';
  if(!prompt||prompt.length>32000)throw Error('Muse Video 2.0 requires a prompt of 1–32,000 characters.');
  const duration=Number(input.duration??5);
  if(!Number.isInteger(duration)||duration<4||duration>30)throw Error('Muse Video 2.0 duration must be an integer between 4 and 30 seconds.');
  const ratio=input.ratio??'16:9';
  if(!museRatios.includes(ratio)||(input.resolution??'720p')!=='720p')throw Error('Invalid Muse Video 2.0 ratio or resolution.');
  const result:Record<string,any>={prompt,duration,ratio,resolution:'720p'};
  for(const {local,wire,max,kind} of museMedia){
    if(input[local]?.length&&input[wire]?.length)throw Error('Choose one reference representation.');
    const refs=input[wire]?.length?input[wire]:input[local]??input[wire]??[];
    if(!Array.isArray(refs))throw Error(wire+' requires a list of files.');
    const source=kind==='image'?input.__sourceImage:kind==='video'?input.__sourceVideo:undefined;
    const ordered=source?[source,...refs.filter(v=>v!==source)]:refs;
    if(ordered.length>max)throw Error(wire+' accepts up to '+max+' files.');
    if(ordered.length)result[wire]=ordered.map(mediaUrl);
  }
  if(input.previous_video)result.previous_video=mediaUrl(input.previous_video);
  const metadata=input.__sourceVideoMetadata;
  if(Array.isArray(metadata)&&result.reference_videos?.length&&
    metadata.reduce((total,clip)=>total+(Number.isFinite(clip?.duration)&&clip.duration>0?clip.duration:0),0)>30.001)
    throw Error('Muse reference videos must total 30 seconds or less.');
  if(input.callBackUrl)result.callBackUrl=input.callBackUrl;
  return result;
}
