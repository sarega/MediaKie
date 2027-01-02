// Kie contract review: 2026-12-28. Stable existing IDs/preferences are untouched.
import type {AIModel, ModelParamConfig} from '../types';
import {museVideoId,museMedia} from './museVideo';
type P = ModelParamConfig;
const sel=(name:string,key:string,values:(string|number)[],def:string|number=values[0]):P=>({name,key,type:'select',options:values.map(value=>({label:String(value)||'Provider default',value})),defaultValue:def});
const num=(name:string,key:string,min:number,max:number,def:number|''='',step=1):P=>({name,key,type:'number',min,max,step,defaultValue:def});
const txt=(name:string,key:string,def=''):P=>({name,key,type:'text',defaultValue:def});
const bool=(name:string,key:string,def=false):P=>({name,key,type:'boolean',defaultValue:def});
const file=(name:string,key:string,accept:string,max?:number):P=>({name,key,type:'file',accept,multiple:max!==undefined,maxFiles:max,defaultValue:max===undefined?'':[]});
const image=(key:string,max?:number,name='Source image')=>({supportsImageUpload:true,requiresImageInput:true,imageInputKey:key,imageInputMode:max===undefined?'single' as const:'array' as const,params:[file(name,key,'image/*',max)]});
const ratio=(values:string[],def=values[0])=>sel('Aspect ratio','aspect_ratio',values,def);
const res=(values:string[],def=values[0])=>sel('Resolution','resolution',values,def);
const seed=(max=2147483647)=>num('Seed (optional)','seed',0,max);
const sizes=['auto','square_hd','square','portrait_4_3','portrait_16_9','landscape_4_3','landscape_16_9'];
const ratios=['1:1','4:3','3:4','3:2','2:3','16:9','9:16','21:9','9:21'];
const gptRatios=['auto','1:1','3:2','2:3','4:3','3:4','16:9','9:16','21:9','27:16','16:27','9:8','8:9'];
const vRatios=['16:9','9:16','1:1','4:3','3:4'];
const liteVoices='Bodi Lumi Sadaltager Sola Sulafat Varo Zephyr Koda Kore Nika Tavi Zeno Algenib Despina Erinome Kira Ludo Mako Rasalgethi Rina Alnilam Brio Jori Laomedeia Rami Veda Achird Enzo Riko Sami Zali Zubenelgenubi Algieba Aoede Autonoe Callirrhoe Enceladus Gero Iapetus Neno Olin Tari Umbriel Achernar Charon Daro Fola Hali Milo Puck Arlo Cleo Fenrir Finn Leda Lora Orus Enya Jett Knox Nyla Sadachbia Vindemiatrix Cruz Elio Gacrux Pulcherrima Schedar Tova Zuri'.split(' ');
const standardVoices='Achernar Achird Algenib Algieba Alnilam Aoede Autonoe Callirrhoe Charon Despina Enceladus Erinome Fenrir Gacrux Iapetus Kore Laomedeia Leda Orus Puck Pulcherrima Rasalgethi Sadachbia Sadaltager Schedar Sulafat Umbriel Vindemiatrix Zephyr Zubenelgenubi'.split(' ');
const verified='Kie public pricing reviewed 2026-12-28';
const rate=(key:string,values:Record<string,number>,quantityParamKey?:string)=>({label:verified,creditsByParam:{key,values},quantityParamKey});
const perSecond=(values:Record<string,number>)=>({label:verified,creditsPerSecondByResolution:values});
const fixed=(baseCredits:number)=>({label:verified,baseCredits});
const fluxRate=rate('resolution',{'1K':1.6,'2K':2.5,'4K':6.5},'num_images');
const gptRate=rate('resolution',{'1K':6,'2K':10,'4K':16});
const hhRate=perSecond({'720p':22.5,'1080p':29});
const viduRate=perSecond({'540p':7.2,'720p':15.2,'1080p':19.2,'2k':30.4,'4k':62.4});
const formats=sel('Extra audio format','extra_format',['','wav','flac','wav+flac']);
const ttsIds=['google/gemini-2-5-pro-tts','google/gemini-3-1-flash-tts','google/gemini-3-8-flash-lite-tts'];
export const isDec28Tts=(id:string)=>ttsIds.includes(id);
export const isDec28Transcription=(id:string)=>['ace-music-v1-flash/score-transcribe','nvidia/nemotron-3-5-transcribe'].includes(id);
export const isAceSong=(id:string)=>id==='ace-music-v1-flash/song-generate';
export const dec28Models:AIModel[]=[
 {id:'ace-music-v1-flash/score-transcribe',musicWorkflow:'score-transcription',name:'ACE Music V1 Flash Score Transcription',provider:'ACE Music',category:'text-to-text',familyId:'ace-music-v1-flash',familyName:'ACE Music V1 Flash',allowsPromptlessGeneration:true,params:[file('Source recording · 5–480s, ≤64 MB','audio_url','audio/*')],creditEstimator:fixed(2.5),description:'Transcribe an existing recording to ABC notation and full/melody MIDI. Lyrics are not transcribed.'},
 {id:'ace-music-v1-flash/song-generate',musicWorkflow:'text-to-music',name:'ACE Music V1 Flash Song Generation',provider:'ACE Music',category:'text-to-audio',familyId:'ace-music-v1-flash',familyName:'ACE Music V1 Flash',params:[txt('Lyrics (optional)','lyrics'),bool('Instrumental','instrumental'),num('Duration seconds (optional)','duration_sec',30,360),formats,txt('ABC score (optional, preserve line breaks)','abc'),seed(4294967295)],creditEstimator:fixed(5),description:'Describe genre, instrumentation and feel in the prompt. Optional lyrics and an original or supplied ABC score. MP3 always included; WAV and FLAC are extra encodings of the same song.'},
 ...[false,true].map((edit):AIModel=>{const src=edit?image('image_urls',10,'Reference images · JPEG/PNG/WebP ≤30 MB'):undefined;return {id:'flux-3/klein-'+(edit?'edit-image':'text-to-image'),name:'Flux 3 Klein '+(edit?'Edit Image':'Text to Image'),provider:'Black Forest Labs',category:edit?'image-edit':'text-to-image',familyId:'flux-3-klein',familyName:'Flux 3 Klein',...src,params:[...(src?.params||[]),ratio(edit?['auto',...ratios]:ratios),res(['1K','2K','4K']),num('Custom width (optional)','width',256,4096),num('Custom height (optional)','height',256,4096),sel('Output format','output_format',['png','jpeg','webp']),num('Count','num_images',1,4,1),seed(),bool('Enhance prompt','enhance_prompt',true)],creditEstimator:fluxRate,description:'Custom dimensions override ratio and resolution; custom-dimension cost is unknown until billed.'};}),
 ...[false,true].map((edit):AIModel=>{const src=edit?image('input_image'):undefined;return {id:'flux1-kontext',name:'Flux Kontext '+(edit?'Edit':'Generate'),provider:'Black Forest Labs',category:edit?'image-to-image':'text-to-image',familyId:'flux-kontext',familyName:'Flux Kontext',...src,params:[...(src?.params||[]),sel('Tier','model',['flux-kontext-pro','flux-kontext-max']),ratio(edit?['','21:9','16:9','4:3','1:1','3:4','9:16']:['21:9','16:9','4:3','1:1','3:4','9:16'],edit?'':'1:1'),sel('Output format','output_format',['jpeg','png']),bool('Translate prompt to English','enable_translation',true),bool('Upsample prompt','prompt_upsampling'),txt('Watermark identifier','watermark')],creditEstimator:rate('model',{'flux-kontext-pro':5,'flux-kontext-max':10})};}),
 ...ttsIds.map((id):AIModel=>{const lite=id.endsWith('lite-tts');const voices=lite?liteVoices:standardVoices;return {id,name:lite?'Gemini 3.8 Flash Lite TTS':id.includes('2-5')?'Gemini 2.5 Pro TTS':'Gemini 3.1 Flash TTS',provider:'Google',category:'text-to-audio',familyId:'google-gemini-tts',familyName:'Gemini TTS',modeName:'Text to Speech',params:[sel('Speaker 1 voice','voice_name',voices,lite?'Fola':'Zephyr'),num('Temperature','temperature',0,2,1,.1),txt(lite?'Speaker 1 style':'Overall tone / context','style'),...(!lite?[txt('Scene','scene'),txt('Speaker 1 audio profile','audio_profile'),sel('Accent','accent',['','Neutral','American (Gen)','American (Valley)','American (South)','British (RP)','British (Brixton)','Transatlantic','Australian']),sel('Emotional style','speaker_style',['','Vocal Smile','Newscaster','Whisper','Empathetic','Promo/Hype','Deadpan']),sel('Pace','pace',['','Natural','Rapid Fire','The Drift','Staccato'])]:[]),sel('Speaker 2 voice (optional)','voice_name_2',['',...voices]),txt('Speaker 2 line (optional)','text_2'),...(lite?[txt('Speaker 2 style','style_2'),bool('Filler words (two speakers)','filler_words')]:[])],creditEstimator:{label:lite?'70 input + 840 audio output credits / 1M tokens (promotional through 2026-12-31; recheck afterwards)':'140 input + 2800 audio output credits / 1M tokens'},description:'Token-metered; total usage is unknown before synthesis. Two preset speakers supported; no voice cloning in this integration.'};}),
 ...['flare','sunburst'].flatMap(tier=>[false,true].map((edit):AIModel=>{const src=edit?image('input_urls',16,'Input images (up to 16)'):undefined;return {id:'gpt-image-2-5-'+tier+'-'+(edit?'image-to-image':'text-to-image'),name:'GPT Image 2.5 '+tier+' '+(edit?'Edit':'Generate'),provider:'OpenAI',category:edit?'image-to-image':'text-to-image',familyId:'gpt-image-25-'+tier,familyName:'GPT Image 2.5 '+tier,...src,params:[...(src?.params||[]),ratio(gptRatios,'auto'),res(['1K','2K','4K']),sel('Background (1K only)','background',['','auto','transparent','opaque'])],creditEstimator:gptRate};})),
 ...[false,true].map((edit):AIModel=>{const src=edit?image('image_urls',1,'First frame · ≤20 MB'):undefined;return {id:'happyhorse-1-1/'+(edit?'image-to-video':'text-to-video'),name:'HappyHorse 1.1 '+(edit?'I2V':'T2V'),provider:'Alibaba',category:edit?'image-to-video':'text-to-video',familyId:'happyhorse-1-1',familyName:'HappyHorse 1.1',...src,allowsPromptlessGeneration:edit,params:[...(src?.params||[]),res(['720p','1080p'],'1080p'),...(!edit?[ratio([...vRatios,'4:5','5:4','9:21','21:9'])]:[]),num('Duration','duration',3,15,5)],creditEstimator:hhRate};}),
 {id:'ideogram/character',name:'Ideogram Character Base',provider:'Ideogram',category:'image-to-image',...image('reference_image_urls',1,'Character reference · ≤10 MB'),params:[file('Character reference · ≤10 MB','reference_image_urls','image/*',1),sel('Rendering speed','rendering_speed',['TURBO','BALANCED','QUALITY'],'BALANCED'),sel('Style','style',['AUTO','REALISTIC','FICTION']),bool('MagicPrompt','expand_prompt',true),sel('Count','num_images',['1','2','3','4']),sel('Image size','image_size',sizes.slice(1),'square_hd'),txt('Negative prompt','negative_prompt'),seed()],creditEstimator:rate('rendering_speed',{TURBO:12,BALANCED:18,QUALITY:24},'num_images')},
 ...[false,true].map((edit):AIModel=>{const src=edit?image('image_url',undefined,'Primary image · ≤30 MB'):undefined;return {id:'ideogram/v4-6-dev-'+(edit?'edit':'text-to-image'),name:'Ideogram 4.6 Dev '+(edit?'Edit':'Generate'),provider:'Ideogram',category:edit?'image-edit':'text-to-image',familyId:'ideogram-4-6-dev',familyName:'Ideogram 4.6 Dev',...src,params:[...(src?.params||[]),...(edit?[file('Additional references · up to 4','reference_image_urls','image/*',4)]:[]),sel('Image size','image_size',sizes),num('Custom width · multiple of 32','width',256,4096,'',32),num('Custom height · multiple of 32','height',256,4096,'',32),...(!edit?[bool('Expand prompt','enable_prompt_expansion',true)]:[]),seed()],creditEstimator:{label:verified+' · 5 cr up to 2048² pixels; 10 cr above; auto edit requires source dimensions'}};}),
 {id:'infinitalk/from-audio',name:'Infinitalk Lip Sync',provider:'MeiGen-AI',category:'image-to-video',...image('image_url',undefined,'Portrait · ≤10 MB'),params:[file('Portrait · ≤10 MB','image_url','image/*'),file('Source audio · ≤10 MB, up to 15s','audio_url','audio/*'),res(['480p','720p']),num('Seed (optional)','seed',10000,1000000)],creditEstimator:{label:verified,sourceAudioDurationOnly:true,creditsPerSecondByResolution:{'480p':3,'720p':12}}},
 {id:'kling-4.5-preview/reference-to-video',name:'Kling 4.5 Preview Reference to Video',provider:'Kling',category:'image-to-video',familyId:'kling-4.5-preview',familyName:'Kling 4.5 Preview',modeName:'Reference to Video',...image('image_urls',9,'References · @image_1…@image_9'),params:[file('References · @image_1…@image_9','image_urls','image/*',9),ratio(['16:9','9:16','1:1','21:9','4:3','3:4']),res(['480p','1080p'],'1080p'),num('Duration (optional, 3–45 s)','duration',3,45),bool('480p draft','draft')],creditEstimator:perSecond({'480p':11.8,'1080p':44.2}),description:'Draft requires 480p and every reference named in the prompt. Drafts can be upgraded within 14 days. Omitted regular duration is selected by the provider.'},
 ...[false,true].map((edit):AIModel=>{const src=edit?image('images',10,'References · @Image1…@Image10'):undefined;return {id:'muse/image-2-0',name:'Muse Image 2.0 '+(edit?'Edit':'Generate'),provider:'Meta',category:edit?'image-to-image':'text-to-image',familyId:'muse-image-2-0',familyName:'Muse Image 2.0',...src,params:[...(src?.params||[]),ratio(['auto','1:1','2:3','3:2','3:4','4:3','4:5','5:4','9:16','16:9','21:9','1:4','4:1']),res(['1K','2K']),txt('Exact image size (WxH, optional)','image_size'),sel('Format','output_format',['webp','png','jpeg'])],creditEstimator:fixed(1)};}),
 {id:'nvidia/nemotron-3-5-transcribe',name:'Nemotron 3.5 Transcribe',provider:'NVIDIA',category:'text-to-text',allowsPromptlessGeneration:true,params:[file('Audio or video · ≤60 min, ≤200 MB','audio_url','audio/*,video/*'),bool('Word timestamps and speakers','timestamps'),sel('Translate to (optional; to/from English)','target_language',['',...'en zh ja ko fr de es pt it ru nl pl cs sk hi bg hr da et fi hu lv lt ro sl sv th uk ar el he mt'.split(' ')])],creditEstimator:{label:verified,sourceAudioDurationOnly:true,creditsPerSecond:.005},description:'Translation and word timestamps/speaker labels are mutually exclusive. Full timestamp JSON is a provider result file.'},
 {id:'qwen2-1/text-to-image',name:'Qwen Image 2.1 Generate',provider:'Alibaba',category:'text-to-image',params:[ratio(ratios),res(['1K','2K']),sel('Background','background',['opaque','transparent']),sel('Output format','output_format',['png','webp','jpeg']),bool('Enhance prompt','enhance_prompt',true),seed()],creditEstimator:rate('resolution',{'1K':4,'2K':8})},
 ...[false,true].map((ref):AIModel=>{const src=image(ref?'reference_image_urls':'image_url',ref?15:undefined,ref?'References (1–15)':'First frame · ≤50 MB');return {id:'vidu-q4/'+(ref?'reference-to-video':'image-to-video'),name:'Vidu Q4 '+(ref?'Reference':'I2V'),provider:'Vidu',category:'image-to-video',familyId:'vidu-q4',familyName:'Vidu Q4',...src,allowsPromptlessGeneration:!ref,params:[...src.params,...(ref?[file('Reference audio · MP3, 3–12s, ≤50 MB','reference_audio_urls','audio/mpeg',3),ratio(vRatios)]:[]),res(['540p','720p','1080p','2k','4k'],'720p'),num('Duration','duration',3,16,5),bool('Audio','audio',true)],creditEstimator:viduRate};}),
 {id:'wan/2-6-flash-image-to-video',name:'Wan 2.6 Flash I2V',provider:'Wan',category:'image-to-video',...image('image_urls',1,'First frame · ≤10 MB'),params:[file('First frame · ≤10 MB','image_urls','image/*',1),res(['720p','1080p'],'1080p'),sel('Duration','duration',['5','10','15']),bool('Audio','audio',true),bool('Multi-shot','multi_shots')],creditEstimator:{label:verified,creditsPerSecondByParamCombo:{keys:['resolution','audio'],values:{'720p|true':8,'720p|false':4,'1080p|true':12,'1080p|false':6}}}},
 {id:'wan/2-7-r2v',name:'Wan 2.7 Reference to Video',provider:'Wan',category:'image-to-video',supportsImageUpload:true,supportsVideoUpload:true,imageInputKey:'reference_image',imageInputMode:'array',videoInputKey:'reference_video',videoInputMode:'array',params:[file('Reference images (combined max 5 with videos)','reference_image','image/*',5),file('Reference videos (combined max 5)','reference_video','video/*',5),file('Optional first frame','first_frame','image/*'),file('Reference voice · WAV/MP3, 1–10s, ≤15 MB','reference_voice','audio/*'),txt('Negative prompt','negative_prompt'),res(['720p','1080p'],'1080p'),ratio(vRatios),num('Duration','duration',2,10,5),bool('Expand prompt','prompt_extend',true),bool('Watermark','watermark'),seed()],creditEstimator:perSecond({'720p':16,'1080p':24})},
];
export const isDec28Model=(id:string)=>dec28Models.some(m=>m.id===id);
export const dec28Sources:Record<string,string>=Object.fromEntries(dec28Models.map(m=>[m.id,m.id==='flux1-kontext'?'flux-kontext-api/generate-or-edit-image':m.id.startsWith('flux-3/')?'market/'+m.id.replace('flux-3/','flux3/'):m.id.startsWith('gpt-image')?'market/gpt/'+m.id:m.id.startsWith('kling-4.5')?'market/kling/v4-5-preview-reference-to-video':'market/'+m.id]));
export const dec28PriceSources:Record<string,string>=Object.fromEntries(dec28Models.map(m=>[m.id,'https://kie.ai/'+(m.id.startsWith('ace-')?'ace-music-v1-flash?model='+encodeURIComponent(m.id):m.id.startsWith('flux-3')?'flux-3':m.id==='flux1-kontext'?'flux-kontext-api':m.id.startsWith('gpt-image')?'gpt-image-2-5':m.id.startsWith('happyhorse')?'happyhorse-1-1':m.id.startsWith('ideogram/v4')?'ideogram-v4-6-dev':m.id==='ideogram/character'?'ideogram/character':m.id.startsWith('infinitalk')?'infinitalk':m.id.startsWith('kling')?'kling-4-5?model='+encodeURIComponent(m.id):m.id.startsWith('muse')?'muse-image-2':m.id.startsWith('nvidia')?'nemotron-3-5-transcribe':m.id.startsWith('qwen')?'qwen-image-2.1':m.id.startsWith('vidu')?'vidu-q4':m.id.startsWith('wan/2-6')?'wan-2-6-flash?model='+encodeURIComponent(m.id):m.id.startsWith('wan/2-7')?'wan-2-7-video?model='+encodeURIComponent(m.id):m.id===ttsIds[0]?'gemini-2.5-pro-preview-tts':m.id===ttsIds[1]?'gemini-3.1-flash-tts':'gemini-3.8-flash-lite-tts')]));
export function estimateDec28(m:AIModel,p:Record<string,any>):number|null|undefined {
 const id=m.id;if(!isDec28Model(id))return undefined;
 if(isDec28Tts(id))return null;
 if(id.startsWith('flux-3/')&&(p.width||p.height))return null;
 if(id.startsWith('ideogram/v4-6')){
  const size=p.image_size??'auto',w=Number(p.width),h=Number(p.height);
  if(w||h){if(!Number.isInteger(w)||!Number.isInteger(h)||w<256||h<256||w>4096||h>4096||w%32||h%32||Math.max(w/h,h/w)>6)return null;return w*h<=2048**2?5:10;}
  if(id.endsWith('-edit')&&size==='auto'){const sw=Number(p.__sourceWidth),sh=Number(p.__sourceHeight);return sw>0&&sh>0?(sw*sh<=2048**2?5:10):null;}
  return sizes.includes(size)?5:null;
 }
 if(id==='kling-4.5-preview/reference-to-video'){
  const r=p.resolution??(p.draft?'480p':'1080p');if(p.draft&&r!=='480p')return null;
  const n=p.duration===''||p.duration==null?(p.draft?10:NaN):Number(p.duration);
  return Number.isInteger(n)&&n>=3&&n<=45&&['480p','1080p'].includes(r)?Number((n*(r==='480p'?11.8:44.2)).toFixed(6)):null;
 }
 if(id==='infinitalk/from-audio'||id==='nvidia/nemotron-3-5-transcribe'){
  const d=Number(p.__sourceAudioDuration);
  if(!Number.isFinite(d)||d<=0||d>(id.startsWith('nvidia/')?3600:15))return null;
  return Number((d*(id.startsWith('nvidia/') ? .005:p.resolution==='720p'?12:3)).toFixed(6));
 }
 return undefined;
}

// Shared draft/wire validation. The wire is a strict allowlist; UI aliases never
// escape into provider input. Local URLs may be inspected only in draft mode.
const present=(v:any)=>v!==undefined&&v!==null&&v!==''&&(!Array.isArray(v)||v.length>0);
const fail=(message:string):never=>{throw new Error(message);};
const str=(value:any,max:number,required=false,min=1):string=>{
 if(!present(value)){if(required)fail('Required text is missing.');return '';}
 if(typeof value!=='string'||value.length>max||required&&value.trim().length<min)fail('Text must be '+(required?min+'–':'up to ')+max+' characters.');
 return value;
};
const url=(v:any,local:boolean)=>typeof v==='string'&&(/^https?:\/\/[^\s]+$/i.test(v)||local&&/^(data:|blob:|\/(?:library|projects|shared-library)\/)/.test(v));
const refs=(v:any)=>Array.isArray(v)?v:present(v)?[v]:[];
const requireField=(o:Record<string,any>,k:string)=>{if(!present(o[k]))fail('Required input: '+k);};
const sourceKeys=['__sourceImage','__sourceVideo','__sourceWidth','__sourceHeight','__sourceAudioDuration','__sourceDuration','__sourceVideoMetadata','__inheritedResolution','__draftPricing'];
export function prepareDec28(m:AIModel,input:Record<string,any>,local=false):Record<string,any>|undefined{
 const id=m.id;if(!isDec28Model(id))return undefined;
 const allowed=new Set(['prompt','callBackUrl',...sourceKeys,...(m.params||[]).map(p=>p.key),...(isAceSong(id)?['caption','formats']:[])]);
 for(const k of Object.keys(input))if(!allowed.has(k)&&present(input[k]))fail('Unsupported '+m.name+' parameter: '+k);
 const p={...input};
 if(id==='kling-4.5-preview/reference-to-video'&&p.draft===true&&!present(p.resolution))p.resolution='480p';
 for(const [k,source] of [[m.imageInputKey,input.__sourceImage],[m.videoInputKey,input.__sourceVideo]] as const){
  if(!present(source))continue;
  if(!k)fail('Selected workflow does not accept this media source.');
  if(!present(p[k!]))p[k!]=(k===m.imageInputKey?m.imageInputMode:m.videoInputMode)==='array'?[source]:source;
  else if(!refs(p[k!]).includes(source))fail('Use the named input field instead of a second generic source.');
 }
 const out:Record<string,any>={};
 if(p.callBackUrl)out.callBackUrl=p.callBackUrl;
 for(const field of m.params||[]){
  const value=p[field.key]??field.defaultValue;
  if(!present(value))continue;
  if(field.type==='file'){
   if(field.multiple){
    if(!Array.isArray(value)||value.length>(field.maxFiles??1)||!value.every(v=>url(v,local)))fail('Invalid '+field.name+' URLs or count.');
    out[field.key]=value;
   }else {if(!url(value,local))fail('Invalid '+field.name+' URL.');out[field.key]=value;}
  }else if(field.options){
   const option=field.options.find(o=>String(o.value)===String(value));
   if(!option)fail('Invalid '+field.name);out[field.key]=option!.value;
  }else if(field.type==='number'){
   const n=Number(value);if(!Number.isFinite(n)||field.step===1&&!Number.isInteger(n)||n<(field.min??-Infinity)||n>(field.max??Infinity))fail('Invalid '+field.name);
   out[field.key]=n;
  }else if(field.type==='boolean'){if(typeof value!=='boolean')fail('Invalid '+field.name);out[field.key]=value;}
  else {if(typeof value!=='string')fail('Invalid '+field.name);out[field.key]=value;}
 }
 if(m.requiresImageInput&&m.imageInputKey)requireField(out,m.imageInputKey);
 if(m.requiresVideoInput&&m.videoInputKey)requireField(out,m.videoInputKey);
 const audioDuration=Number(p.__sourceAudioDuration);
 if(isDec28Transcription(id)||id==='infinitalk/from-audio'){
  requireField(out,'audio_url');const min=id.startsWith('ace-')?5:0,max=id.startsWith('ace-')?480:id.startsWith('nvidia/')?3600:15;
  if(Number.isFinite(audioDuration)&&(audioDuration<=0||audioDuration<min||audioDuration>max))fail('Audio length is outside the documented range.');
 }
 if(id.startsWith('nvidia/')){
  if(out.timestamps&&out.target_language)fail('Translation cannot be combined with timestamps or speaker labels.');
 }else if(isAceSong(id)){
  const caption=str(p.caption??p.prompt,4075,true),lyrics=str(out.lyrics,4075);
  if(caption.length+lyrics.length>4075)fail('Caption and lyrics together must not exceed 4075 characters.');
  out.caption=caption;if(lyrics)out.lyrics=lyrics;str(out.abc,60000);
  const f=p.formats??['mp3',...(out.extra_format?String(out.extra_format).split('+'):[])];
  if(!Array.isArray(f)||f.length>3||!f.every(v=>['mp3','wav','flac'].includes(v))||new Set(f).size!==f.length)fail('Choose MP3, WAV or FLAC formats.');
  out.formats=[...new Set(['mp3',...f])];delete out.extra_format;
  if(new TextEncoder().encode(JSON.stringify({model:id,input:out})).length>64*1024)fail('ACE Music request exceeds 64 KB.');
 }else if(isDec28Tts(id)){
  const lite=id.endsWith('lite-tts');const spoken=str(p.prompt,10000,true),second=str(out.text_2,10000);
  if(Boolean(second)!==Boolean(out.voice_name_2))fail('Choose Speaker 2 voice and enter a second line together.');
  if(out.filler_words&&!second)fail('Filler words require two speakers.');
  const first:Record<string,any>={speaker_id:'Speaker 1',voice_name:out.voice_name};
  if(!lite)for(const key of ['audio_profile','accent','pace'])if(out[key])first[key]=out[key];
  if(!lite&&out.speaker_style)first.style=out.speaker_style;
  const speakers=[first],dialogue_turns:Record<string,any>[]=[{speaker_id:'Speaker 1',text:spoken,...(lite&&out.style?{style:out.style}:{})}];
  if(second){speakers.push({speaker_id:'Speaker 2',voice_name:out.voice_name_2});dialogue_turns.push({speaker_id:'Speaker 2',text:second,...(lite&&out.style_2?{style:out.style_2}:{})});}
  return {...(out.callBackUrl?{callBackUrl:out.callBackUrl}:{}),temperature:out.temperature,speakers,dialogue_turns,...(!lite&&out.scene?{scene:out.scene}:{}),...(!lite&&out.style?{sample_context:out.style}:{}),...(lite&&out.filler_words?{filler_words:true}:{})};
 }else if(!isDec28Transcription(id)){
  const max=id.startsWith('gpt-image')||id.startsWith('kling-4.5')||id.startsWith('vidu-q4')?20000:id.startsWith('muse/')?32000:id==='wan/2-6-flash-image-to-video'?1500:5000;
  const prompt=str(p.prompt,max,!m.allowsPromptlessGeneration,id==='wan/2-6-flash-image-to-video'?2:1);
  if(prompt)out.prompt=prompt;
  if(id.startsWith('happyhorse-1-1/')&&[...prompt].filter(c=>/\p{Script=Han}/u.test(c)).length>2500)fail('HappyHorse supports up to 2500 Chinese characters.');
 }
 if(id.startsWith('flux-3/')||id.startsWith('ideogram/v4-6')){
  const w=out.width,h=out.height;
  if(Boolean(w)!==Boolean(h))fail('Enter both custom width and height.');
  if(w&&h){
   const ideogram=id.startsWith('ideogram/');
   if(Math.max(w/h,h/w)>(ideogram?6:2.5)||ideogram&&(w%32||h%32))fail('Custom dimensions are outside the supported ratio or size.');
   if(ideogram){out.image_size={width:w,height:h};delete out.width;delete out.height;}
   else {delete out.aspect_ratio;delete out.resolution;}
  }
 }
 if(id.startsWith('gpt-image-2-5')){
  if(['27:16','16:27','9:8','8:9'].includes(out.aspect_ratio)&&out.resolution!=='1K')fail('This ratio is available at 1K only.');
  if(out.resolution!=='1K'&&out.background)fail('Background control is available at 1K only; select Provider default.');
 }
 if(id==='qwen2-1/text-to-image'&&out.background==='transparent'&&out.output_format==='jpeg')fail('Transparency requires PNG or WebP.');
 if(id.startsWith('ideogram/character'))str(out.negative_prompt,5000);
 if(id==='muse/image-2-0'){
  if(out.image_size){
   const match=/^(\d+)x(\d+)$/.exec(out.image_size),w=Number(match?.[1]),h=Number(match?.[2]);
   if(!match||Math.ceil(w/16)*16*Math.ceil(h/16)*16<262144||Math.ceil(w/16)*16*Math.ceil(h/16)*16>4608000||Math.max(w/h,h/w)>4)fail('Muse exact size is outside the documented range.');
   delete out.aspect_ratio;delete out.resolution;
  }else if(out.aspect_ratio==='auto')delete out.resolution;
  for(const match of String(out.prompt).matchAll(/@Image(\d+)/g))if(Number(match[1])<1||Number(match[1])>refs(out.images).length)fail('Muse prompt refers to an unattached image.');
 }
 if(id==='kling-4.5-preview/reference-to-video'){
  if(out.draft&&out.resolution!=='480p')fail('Kling draft requires 480p.');
  const count=out.image_urls.length,tags=[...String(out.prompt).matchAll(/@image_(\d+)/g)].map(x=>Number(x[1]));
  if(tags.some(n=>n<1||n>count)||out.draft&&Array.from({length:count},(_,i)=>i+1).some(n=>!tags.includes(n)))fail('Reference names must match attached images; drafts require every @image_N.');
 }
 if(id==='wan/2-7-r2v'){
  const total=refs(out.reference_image).length+refs(out.reference_video).length;
  if(total<1||total>5)fail('Attach 1–5 reference images/videos combined; first frame is separate.');
  if(out.first_frame)delete out.aspect_ratio;
  str(out.negative_prompt,500);
 }
 return out;
}
export function dec28DraftError(m:AIModel,input:Record<string,any>):string{
 if(!isDec28Model(m.id))return '';
 try{prepareDec28(m,input,true);return '';}catch(e){return (e as Error).message;}
}

// Upload checks for documented file types and per-file caps. A remote URL is
// validated by Kie; do not infer dimensions or duration from its extension.
const imageMimes={jpg:'image/jpeg',png:'image/png',webp:'image/webp'};
const audioMimes={mp3:'audio/mpeg',wav:'audio/wav',flac:'audio/flac',m4a:'audio/mp4',ogg:'audio/ogg',aac:'audio/aac'};
const videoMimes={mp4:'video/mp4',mov:'video/quicktime',webm:'video/webm'};
export function dec28UploadRule(id:string,key:string,kind:'image'|'audio'|'video'):{mimes:Record<string,string>,maxMB:number}|undefined{
 // MAGI-2 uses application upload ceilings, with Kie's format restrictions.
 if(id==='magi-2/reference-to-video'&&key==='reference_'+kind+'_urls'||
    id==='magi-2/image-to-video'&&kind==='image'&&['first_frame_url','last_frame_url'].includes(key)){
  if(kind==='video')return {mimes:{mp4:videoMimes.mp4,mov:videoMimes.mov},maxMB:200};
  if(kind==='audio')return {mimes:{mp3:audioMimes.mp3,wav:audioMimes.wav},maxMB:64};
  return {mimes:imageMimes,maxMB:30};
 }
 if(id===museVideoId){
  if(!museMedia.some(p=>p.local===key&&p.kind===kind)&&!(key==='previous_video'&&kind==='video'))return undefined;
  const mimes=kind==='image'?imageMimes:kind==='video'?{mp4:videoMimes.mp4,mov:videoMimes.mov}:
   {mp3:audioMimes.mp3,wav:audioMimes.wav,flac:audioMimes.flac,m4a:audioMimes.m4a,ogg:audioMimes.ogg};
  return {mimes,maxMB:50};
 }
 const model=dec28Models.find(m=>m.id===id&&m.params?.some(p=>p.key===key&&p.type==='file'&&p.accept?.includes(kind)));
 if(!model)return undefined;
 if(kind==='audio'){
  if(id==='vidu-q4/reference-to-video')return {mimes:{mp3:'audio/mpeg'},maxMB:50};
  if(id==='wan/2-7-r2v')return {mimes:{mp3:'audio/mpeg',wav:'audio/wav'},maxMB:15};
  if(id==='infinitalk/from-audio')return {mimes:{mp3:'audio/mpeg',wav:'audio/wav',m4a:'audio/mp4',ogg:'audio/ogg',aac:'audio/aac'},maxMB:10};
  return {mimes:audioMimes,maxMB:id.startsWith('nvidia/')?200:64};
 }
 if(kind==='video')return {mimes:videoMimes,maxMB:200}; // application upload ceiling; provider checks further limits
 const maxMB=id.startsWith('flux-3/')||id.startsWith('ideogram/v4')||id.startsWith('kling-4.5')?30:id.startsWith('happyhorse')?20:id==='infinitalk/from-audio'||id==='ideogram/character'||id==='wan/2-6-flash-image-to-video'?10:id.startsWith('vidu-q4')?50:30;
 return {mimes:id.startsWith('kling-4.5')?{jpg:'image/jpeg',png:'image/png'}:imageMimes,maxMB};
}
