import type {Workflow} from './workflows';
export const isWan30=(id:string)=>id==='wan/3-0-video'||id==='wan/3-0-video-prime';
// Kie Wan 3.0 supports a narrower set of formats than HappyWan.
export const wan30Media = {
  image:{maxMB:20,mimes:{jpg:'image/jpeg',png:'image/png',bmp:'image/bmp',webp:'image/webp'}},
  video:{maxMB:100,mimes:{mp4:'video/mp4',mov:'video/quicktime'}},
  audio:{maxMB:15,mimes:{mp3:'audio/mpeg',wav:'audio/wav'}},
};
const frames=new Set(['first_frame_url','last_frame_url']);
const references=new Set(['reference_image_urls','reference_video_urls','reference_audio_urls','reference_file_urls','reference_link_urls']);
export function wan30MediaForWorkflow(key:string,workflow:Workflow){
 if(frames.has(key))return workflow==='image-to-video'||workflow==='frames';
 if(references.has(key))return workflow==='reference'||workflow==='video-to-video';
 return true;
}
export function wan30WorkflowInput(params:Record<string,any>,workflow:Workflow){
 return Object.fromEntries(Object.entries(params).filter(([key])=>wan30MediaForWorkflow(key,workflow)));
}
