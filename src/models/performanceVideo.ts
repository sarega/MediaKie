import type {AIModel,ModelParamConfig} from '../types';

// Catalog and upload policy shared by Shooting, the normal composer and Kie.
// Start with the overlap of the documented API and the public playground.
export const performanceDocs:Record<string,string> = {
  'kling-3.0/motion-control':'market/kling/motion-control-v3',
  'kling-2.6/motion-control':'market/kling/motion-control',
  'wan/2-2-animate-move':'market/wan/2-2-animate-move',
  'wan/2-2-animate-replace':'market/wan/2-2-animate-replace',
  'happyhorse/video-edit':'market/happyhorse/video-edit',
  'veo-3-1':'veo3-api/generate-veo-3-video',
};
export const isKlingMotion=(id:string)=>id==='kling-3.0/motion-control'||id==='kling-2.6/motion-control';
export const isWanAnimate=(id:string)=>id==='wan/2-2-animate-move'||id==='wan/2-2-animate-replace';
export const isPerformanceSource=(id:string)=>isKlingMotion(id)||isWanAnimate(id)||id==='happyhorse/video-edit';
export const performanceVideoMB=(id:string)=>isWanAnimate(id)?10:100;
export const performanceImageMB=(id:string)=>id==='wan/2-2-animate-move'?5:10;
export const performanceImageKey=(id:string)=>isKlingMotion(id)?'input_urls':isWanAnimate(id)?'image_url':'reference_image';
export const performanceVideoKey=(id:string)=>isKlingMotion(id)?'video_urls':'video_url';

const select=(name:string,key:string,values:string[]):ModelParamConfig=>({
  name,key,type:'select',options:values.map(value=>({value,label:value})),defaultValue:values[0],
});
const priced='Kie public rate per output second, reviewed 2027-01-01';
export const performanceModels:AIModel[]=[
  ...['3.0','2.6'].map((v):AIModel=>({
    id:'kling-'+v+'/motion-control',name:'Kling '+v+' Motion Control',provider:'Kling',
    category:'video-to-video',allowsPromptlessGeneration:true,
    supportsVideoUpload:true,requiresVideoInput:true,videoInputKey:'video_urls',videoInputMode:'array',
    params:[
      {name:'Subject image',key:'input_urls',type:'file',accept:'image/jpeg,image/png',multiple:true,maxFiles:1,defaultValue:[]},
      select('Resolution','mode',['720p','1080p']),
      select('Character orientation','character_orientation',['video','image']),
    ],
    creditEstimator:{sourceVideoDurationOnly:true,creditsPerSecondByParam:{key:'mode',
      values:v==='3.0'?{'720p':22.7,'1080p':30.2}:{'720p':12.6,'1080p':20.2}},label:priced},
  })),
  ...['move','replace'].map((task):AIModel=>({
    id:'wan/2-2-animate-'+task,name:'Wan 2.2 Animate '+(task==='move'?'Move':'Replace'),provider:'Wan',
    category:'video-to-video',allowsPromptlessGeneration:true,
    supportsVideoUpload:true,requiresVideoInput:true,videoInputKey:'video_url',videoInputMode:'single',
    params:[
      {name:'Subject image',key:'image_url',type:'file',accept:'image/jpeg,image/png,image/webp',defaultValue:''},
      select('Resolution','resolution',task==='move'?['720p']:['480p','580p','720p']),
    ],
    description:'One subject image and one video. No text prompt.',
    creditEstimator:{sourceVideoDurationOnly:true,creditsPerSecondByResolution:{'480p':6,'580p':9.5,'720p':12.5},label:priced},
  })),
];

export function performanceImageTypes(id:string){
  return isKlingMotion(id)?['image/jpeg','image/png']:['image/jpeg','image/png','image/webp'];
}

// A declared duration is checked again after any local range extraction.
export function validatePerformanceSource(id:string,p:Record<string,any>,seconds?:number) {
  if(!isPerformanceSource(id))return;
  const images=p[performanceImageKey(id)];
  const videos=p[performanceVideoKey(id)];
  const valid=(s:unknown)=>typeof s==='string'&&s.trim().length>0;
  const list=(v:unknown,max:number)=>Array.isArray(v)&&v.length<=max&&v.every(valid);
  if(isKlingMotion(id)?!list(videos,1)||!videos.length:!valid(videos))throw Error('Choose one source video.');
  if(id==='happyhorse/video-edit'){
    if(images!=null&&!list(images,5))throw Error('Use up to five reference images.');
  }else if(isKlingMotion(id)?!list(images,1)||!images.length:!valid(images))throw Error('Choose one subject image.');
  if(isWanAnimate(id)&&String(p.prompt||'').trim())throw Error('Wan Animate uses only the image and video. Clear the prompt.');
  if(String(p.prompt||'').length>(isKlingMotion(id)?2500:5000))throw Error('Shorten the video prompt.');
  if(seconds!==undefined){
    const min=isWanAnimate(id)?0:3;
    const max=id==='happyhorse/video-edit'?60:isKlingMotion(id)&&p.character_orientation==='image'?10:30;
    if(!Number.isFinite(seconds)||seconds<=0||seconds<min||seconds>max)throw Error('Check the source video duration.');
  }
}

export function withSourceVideo(id:string,params:Record<string,any>,source?:string){
  if(!source)return params;
  return {...params,[performanceVideoKey(id)]:isKlingMotion(id)?[source]:source};
}

export function performanceDraftError(id:string,p:Record<string,any>,source?:string,seconds?:number){
  if(!isPerformanceSource(id))return '';
  try {
    validatePerformanceSource(id,withSourceVideo(id,p,source),seconds);
    if(id==='happyhorse/video-edit'&&!String(p.prompt??'').trim())return 'Describe the change to the source video.';
    return '';
  }catch(e){return String(e.message);}
}
