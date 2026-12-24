import type {AIModel, ModelParamConfig} from '../types';
import {dec17Sources} from './dec17';
import {dec24Sources} from './dec24';

const select = (name: string, key: string, values: string[], defaultValue = values[0]): ModelParamConfig =>
  ({name, key, type:'select', options:values.map(value => ({label:value,value})), defaultValue});
const number = (name: string, key: string, min: number, max: number, defaultValue: number | '' = ''): ModelParamConfig =>
  ({name,key,type:'number',min,max,step:1,defaultValue});
const text = (name: string, key: string): ModelParamConfig => ({name,key,type:'text',defaultValue:''});
const toggle = (name: string, key: string, defaultValue = false): ModelParamConfig => ({name,key,type:'boolean',defaultValue});
const file = (name: string, key: string, kind: string, maxFiles?: number): ModelParamConfig =>
  ({name,key,type:'file',accept:kind+'/*',multiple:!!maxFiles,maxFiles,defaultValue:maxFiles ? [] : ''});
const image = (imageInputKey: string, imageInputMode: 'single' | 'array' = 'array') =>
  ({supportsImageUpload:true,requiresImageInput:true,imageInputKey,imageInputMode});
export const decompositionModelId = 'nano-banana-3-layer-decomposition';
export const banana3Rates: Record<string, number> = {'1K':4,'2K':6,'4K':9,'8K':18};
const resolution = (values: string[], fallback?: string) => select('Resolution','resolution',values,fallback);
const standardRatios = ['auto','1:1','2:3','3:2','3:4','4:3','4:5','5:4','9:16','16:9','21:9'];
const ratio = (values = standardRatios) => select('Aspect ratio','aspect_ratio',values);
const bananaRatio = ratio([...standardRatios,'1:4','4:1','1:8','8:1']);
const banana3Resolution = resolution(Object.keys(banana3Rates));
const seed = number('Seed','seed',0,2147483647);

const pixverse7Rates={'480p':7.2,'720p':14.2,'1080p':28.4,'2k':53.4};
const pixverse7Ratios=['16:9','4:3','3:2','21:9','1:1','9:16','3:4','2:3'];
const pixverse7Common=[select('Quality','quality',Object.keys(pixverse7Rates),'720p'),number('Duration','duration',3,60,5),toggle('Generate audio','generate_audio_switch',true)];
const pixverse7Models:AIModel[]=(['text-to-video','image-to-video','reference-to-video'] as const).map(mode=>{
 const ref=mode==='reference-to-video',i2v=mode==='image-to-video';
 return {id:'pixverse-v7/'+mode,name:'PixVerse V7 '+(ref?'Fusion':i2v?'I2V':'T2V'),provider:'PixVerse',familyId:'pixverse-v7',familyName:'PixVerse V7',category:mode==='text-to-video'?'text-to-video':'image-to-video',
  ...(i2v?{...image('image_urls'),allowsPromptlessGeneration:true}:ref?{supportsImageUpload:true,imageInputKey:'reference_image_urls',imageInputMode:'array',supportsVideoUpload:true,videoInputKey:'reference_video_urls',videoInputMode:'array'}:{}),
  params:[...pixverse7Common,...(i2v?[file('First frame','image_urls','image',1)]:[ratio(ref?['16:9',...pixverse7Ratios.slice(1),'auto']:pixverse7Ratios)]),
   ...(ref?[
    {...file('Reference images','reference_image_urls','image',30),description:'Use @Image1, @Image2, etc. followed by a space in the prompt.'},
    {...file('Reference videos','reference_video_urls','video',5),description:'Use @Video1, etc. 3–30 s each, max 30 s combined.'},
    {...file('Reference audio','reference_audio_urls','audio',5),description:'Use @Audio1, etc. 3–30 s each, max 30 s combined.'}]:[])],
  creditEstimator:{label:'Kie PixVerse V7 public pricing 2026-12-17',creditsPerSecondByParam:{key:'quality',values:pixverse7Rates},...(ref?{sourceVideoParamKeys:['reference_video_urls'],billsSourceVideoDuration:true}:{})},
  description:i2v?'One source image; output keeps its aspect ratio.':ref?'Named image, video and audio references. Video reference time is billable.':'3–60 second video with optional synchronized audio.'};
});
export const decemberModels: AIModel[] = [
  ...pixverse7Models,
  ...['nano-banana-3','nano-banana-2-1'].flatMap((id): AIModel[] => {
    const latest = id === 'nano-banana-3';
    const familyName = latest ? 'Nano Banana 3' : 'Nano Banana 2.1';
    const rates = latest ? banana3Rates : {'1K':4,'2K':6,'4K':9};
    const params = [bananaRatio,resolution(Object.keys(rates)),...(latest
      ? [select('Background','background',['auto','transparent','opaque']),
        select('Output format','output_format',['auto','png','jpeg','webp']),file('Reference video','video_url','video')]
      : [select('Output format','output_format',['png','jpg'])])];
    const shared = {id,provider:'Google',familyId:id,familyName,creditEstimator:{creditsByParam:{key:'resolution',values:rates}}};
    return [
      {...shared,name:familyName,category:'text-to-image',params},
      {...shared,name:familyName+' Edit',category:'image-to-image',...image('image_input'),
        params:[...params,file('Additional reference images','image_input','image',latest?13:9),
          ...(latest?[{...file('Edit mask','mask_url','image'),accept:'image/png',
            description:'PNG matching the primary image. White areas are editable. Set aspect ratio and background to Auto.'}]:[])]},
    ];
  }),
  {id:decompositionModelId,name:'Nano Banana 3 Layer Decomposition',provider:'Google',
    category:'image-to-image',modeName:'Layer Decomposition',...image('image_url','single'),allowsPromptlessGeneration:true,
    params:[banana3Resolution],creditEstimator:{outputImageUnitByResolution:banana3Rates},
    description:'Open Layers to decompose an image and work with its returned elements. The total depends on how many images Kie returns.'},
  {id:'nano-banana-3-upscale',name:'Nano Banana 3 Upscale',provider:'Google',category:'image-to-image',
    ...image('image_url','single'),allowsPromptlessGeneration:true,modeName:'Upscale',
    params:[resolution(['2K','4K','8K']),select('Output format','output_format',['auto','jpeg','png','webp'])],
    creditEstimator:{creditsByParam:{key:'resolution',values:{'2K':6,'4K':9,'8K':18}}}},
  ...(['text-to-image','image-to-image'] as const).map((category): AIModel => {
    const edit = category === 'image-to-image';
    return {id:'minimax-h3/'+(edit?'image-edit':category),name:'MiniMax H3 '+(edit?'Image Edit':'Text to Image'),
      provider:'MiniMax',familyId:'minimax-h3-image',familyName:'MiniMax H3 Image',category,...(edit?image('image_urls'):{}),
      creditEstimator:{creditsByParam:{key:'resolution',values:{'1K':1.8,'2K':1.8,'4K':5.5}},
        ...(edit?{additionalCreditsByQuantity:{key:'image_urls',unitCredits:.5,countPrimaryImage:true}}:{})},
      params:[ratio(),resolution(['1K','2K','4K'],'2K'),seed,toggle('Expand prompt','expand_prompt',true),
        select('Output format','output_format',['png','jpeg']),number('Custom width','width',1,8192),
        number('Custom height','height',1,8192),...(edit?[file('Additional reference images','image_urls','image',15)]:[])],
    };
  }),
  {id:'qwen3/pro-text-to-image',name:'Qwen3 Pro Text to Image',provider:'Alibaba',category:'text-to-image',creditEstimator:{creditsByParam:{key:'resolution',values:{'1K':6.4,'2K':12}}},
    params:[resolution(['1K','2K']),select('Aspect ratio','image_size',['16:9','1:1','3:2','2:3','4:3','3:4','9:16','21:9']),
      select('Output format','output_format',['png','jpeg']),toggle('Expand prompt','prompt_extend',true),text('Negative prompt','negative_prompt'),seed]},
  ...(['text-to-video','image-to-video'] as const).map((category): AIModel => ({
    id:'pixverse-v6-max/'+category,name:'PixVerse V6 Max '+(category==='text-to-video'?'Text to Video':'Image to Video'),
    provider:'PixVerse',category,creditEstimator:{creditsPerSecondByParamCombo:{
      keys:['quality','generate_audio_switch'],values:{'360p|false':4.8,'360p|true':7.2,'540p|false':7.2,'540p|true':8.8,
        '720p|false':8.8,'720p|true':12,'1080p|false':17.6,'1080p|true':22.4}}},
    familyId:'pixverse-v6-max',familyName:'PixVerse V6 Max',
    ...(category==='image-to-video'?image('image_urls'):{}),
    params:[select('Quality','quality',['360p','540p','720p','1080p'],'720p'),number('Duration','duration',1,15,5),
      toggle('Generate audio','generate_audio_switch'),seed,
      ...(category==='text-to-video'?[ratio(['16:9','9:16','1:1','4:3','3:4','2:3','3:2'])]:[])],
  })),
  {id:'longcat/avatar-1-6',name:'LongCat Avatar 1.6',provider:'LongCat',category:'image-to-video',
    ...image('image_url','single'),allowsPromptlessGeneration:true,
    params:[file('Audio','audio_url','audio'),resolution(['480p','720p'],'720p'),seed],
    creditEstimator:{sourceAudioDurationOnly:true,creditsPerSecondByResolution:{'480p':6,'720p':12}}},
  {id:'omnihuman-2-0',name:'OmniHuman 2.0',provider:'ByteDance',category:'image-to-video',
    ...image('image_urls'),allowsPromptlessGeneration:true,
    params:[file('Audio','audio_url','audio'),toggle('Watermark','enable_watermark',true)],
    creditEstimator:{sourceAudioDurationOnly:true,creditsPerSecond:14}},
  {id:'bytedance/seedance-2-5-draft',name:'Seedance 2.5 Finish Draft',provider:'ByteDance',category:'video-to-video',
    modeName:'Finish Draft',allowsPromptlessGeneration:true,
    creditEstimator:{creditsPerSecondByResolution:{'1080p':158,'4k':251},
      creditsPerSecondByResolutionWithVideoInput:{'1080p':95,'4k':155},
      billsSourceVideoDuration:true,inheritsSourceDraft:true},
    params:[text('Draft task ID','draft_task_id'),resolution(['1080p','4k']),
      select('Output format','output_format',['mp4','mov']),toggle('Return last frame','return_last_frame')]},
  {id:'google/gemini-omni-flash-1-2-extend',name:'Gemini Omni 1.2 Extend',provider:'Google',category:'video-to-video',modeName:'Extend',
    creditEstimator:{creditsPerSecondByParam:{key:'__inheritedResolution',values:{'360p':4,'720p':9}}},
    params:[text('Source task ID','task_id'),number('Duration','duration',3,10,5),file('Reference images','image_urls','image',5)]},
  ...[false,true].map((prime): AIModel => {
    const familyName = prime?'HappyWan Prime':'HappyWan';
    return {id:prime?'happywan/video-prime':'happywan/video',name:familyName,provider:'HappyWan',
      category:'text-to-video',allowsPromptlessGeneration:true,
      params:[select('Reference mode','reference_task_type',['auto','reference','edit','extend']),
        file('First frame','first_frame_url','image'),file('Last frame','last_frame_url','image'),
        file('Reference images','reference_image_urls','image',50),file('Reference videos','reference_video_urls','video',10),
        file('Reference audio','reference_audio_urls','audio',10),
        resolution(prime?['480P','720P','1080P','4K']:['480P','720P','1080P'],'720P'),
        ...(prime?[select('Dynamic range (HDR requires 4K)','dynamic_range',['sdr','hdr'])]:[]),
        ratio(['adaptive','21:9','16:9','4:3','1:1','3:4','9:16',...(prime?['UHD','DCI']:[])]),
        number('Duration (−1 for auto)','duration',-1,45,10),toggle('Generate audio','audio',true),
        select('Output format','output_format',['mp4','mov']),toggle('Return last frame','return_last_frame')],
      creditEstimator:{creditsPerSecondByResolution:prime?{'480P':13.6,'720P':28,'1080P':56,'4K':102}:{'480P':10,'720P':20,'1080P':40},
        billsSourceVideoDuration:true,sourceVideoParamKeys:['reference_video_urls'],
        ...(prime?{creditsPerInputSecondByResolution:{'480P':8.16,'720P':16.8,'1080P':33.6,'4K':62}}:{})}};
  }),
  {id:'grok-imagine-image-2-0/segment-map',name:'Grok Imagine 2.0 Segment Map',provider:'xAI',
    category:'text-to-text',creditEstimator:{baseCredits:0},allowsPromptlessGeneration:true,supportsImageUpload:true,imageInputKey:'image_url',imageInputMode:'single',
    params:[text('Source task ID','task_id'),file('Source image','image_url','image')]},
  {id:'grok-imagine-image-2-0/segment-edit',name:'Grok Imagine 2.0 Segment Edit',provider:'xAI',
    category:'text-to-image',creditEstimator:{baseCredits:4},params:[text('Source task ID','task_id'),number('Segment index','mask_indexs',0,65535)]},
];

export const veoTierIsRetired = (id: string, tier: unknown) =>
  id === 'veo-3.1' && ['veo3','veo3_fast'].includes(String(tier)) ||
  id === 'veo/extend' && ['fast','quality','veo3','veo3_fast'].includes(String(tier));

export const decemberSources: Record<string,string> = {
  ...dec17Sources,
  ...dec24Sources,
  'pixverse-v7/text-to-video':'market/pixverse/v7-text-to-video',
  'pixverse-v7/image-to-video':'market/pixverse/v7-image-to-video',
  'pixverse-v7/reference-to-video':'market/pixverse/v7-reference-to-video',
  'nano-banana-3':'market/google/nano-banana-3',
  'nano-banana-3-upscale':'market/google/nano-banana-3-upscale',
  'nano-banana-3-layer-decomposition':'market/google/nano-banana-3-layer-decomposition',
  'nano-banana-2-1':'market/google/nanobanana-2-1',
  'minimax-h3/text-to-image':'market/minimax-h3/text-to-image',
  'minimax-h3/image-edit':'market/minimax-h3/image-edit',
  'qwen3/pro-text-to-image':'market/qwen3-pro/text-to-image',
  'pixverse-v6-max/text-to-video':'market/pixverse/v6-max-text-to-video',
  'pixverse-v6-max/image-to-video':'market/pixverse/v6-max-image-to-video',
  'longcat/avatar-1-6':'market/longcat/avatar-1-6',
  'omnihuman-2-0':'market/omnihuman-2-0',
  'happywan/video':'market/happywan/video',
  'happywan/video-prime':'market/happywan/video-prime',
  'bytedance/seedance-2-5-draft':'market/bytedance/seedance-2-5-draft',
  'google/gemini-omni-flash-1-2':'market/google/gemini-omni-flash-1-2',
  'google/gemini-omni-flash-1-2-extend':'market/google/gemini-omni-flash-1-2-extend',
  'grok-imagine-image-2-0/segment-map':'market/grok-imagine-image-2-0/segment-map',
  'grok-imagine-image-2-0/segment-edit':'market/grok-imagine-image-2-0/image-edit',
  'veo-3-1':'veo3-api/generate-veo-3-video',
  'veo/extend':'veo3-api/extend-video',
  'veo/get-1080p-video':'veo3-api/get-veo-3-1080-p-video',
  'veo/get-4k-video':'veo3-api/get-veo-3-4k-video',
};
