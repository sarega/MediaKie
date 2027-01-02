import type {AIModel,ModelParamConfig} from '../types';

export const speechId='ai-music-api/speech';
export const seed3dImageId='bytedance/seed3d-3-0-image-to-3d';
export const seed3dMeshId='bytedance/seed3d-3-0-mesh-to-texture';
export const isSeed3d=(id:string)=>id===seed3dImageId||id===seed3dMeshId;
export const isKling45=(id:string)=>id==='kling-4.5-preview/text-to-video'||id==='kling-4.5-preview/image-to-video';
export const speechVersions=['V6_MINI','V6','V6_WILD','V6_1','V6_1_WILD'];
export const geometryRanges:Record<string,[number,number]>={low:[10000,500000],medium:[30000,1000000],high:[30000,2000000],xhigh:[1500000,2500000],ultra:[2000000,3500000]};
export const seed3dBaseRates:Record<string,number>={low:30.24,medium:38.88,high:73.44,xhigh:90.72,ultra:393.12};
export const seedViews=['front','back','left','right','top','bottom'].map(side=>side+'_image_url');
const formats=['glb','obj','usd','usdz','fbx','3mf'];
const select=(name:string,key:string,values:string[],defaultValue=values[0]):ModelParamConfig=>({name,key,type:'select',options:values.map(value=>({label:value||'Auto / omit',value})),defaultValue});
const file=(name:string,key:string,accept='image/*'):ModelParamConfig=>({name,key,type:'file',accept,defaultValue:''});
const toggle=(name:string,key:string,defaultValue:boolean):ModelParamConfig=>({name,key,type:'boolean',defaultValue});
const number=(name:string,key:string,min:number,max:number,defaultValue:number|''):ModelParamConfig=>({name,key,type:'number',min,max,step:1,defaultValue});
const seedParams=seedViews.map(key=>file(key.split('_')[0].replace(/^./,c=>c.toUpperCase())+' view'+(key===seedViews[0]?' (required)':''),key));
const verified='Kie public pricing, 2026-12-17';
export const dec17Models:AIModel[]=[
 {id:speechId,name:'AI Music API Speech',provider:'Suno',category:'text-to-audio',description:'Spoken audio from an idea or supplied script, with optional musical accompaniment. Not fixed-voice TTS.',
  params:[toggle('Advanced script mode','customMode',false),select('Speech model','model',speechVersions),{name:'Tone / style',key:'tone',type:'text',defaultValue:''},number('Variety','variety',0,4,''),select('Vocal gender','vocalGender',['','f','m']),toggle('Background music','backgroundMusic',false)],creditEstimator:{label:verified,baseCredits:12}},
 {id:seed3dImageId,name:'Seed3D 3.0 Image to 3D',provider:'ByteDance',category:'image-to-3d',familyId:'seed3d-3-0',familyName:'Seed3D 3.0',modeName:'Image to 3D',allowsPromptlessGeneration:true,
  params:[...seedParams,select('Geometry quality','geometry_quality',Object.keys(geometryRanges),'medium'),number('Target face count (optional)','face_count',10000,3500000,''),select('Surface detail','geometry_detail',['','micro','smooth']),toggle('Generate PBR texture','texture',true),select('Texture resolution','texture_resolution',['4k','8k']),select('Model format (ZIP)','file_format',[...formats,'stl'])],
  creditEstimator:{label:verified,creditsByParam:{key:'geometry_quality',values:seed3dBaseRates}},description:'Front view required; five other views optional. Returns a ZIP with the selected model format. Rigging and VRM export are not included.'},
 {id:seed3dMeshId,name:'Seed3D 3.0 Mesh to Texture',provider:'ByteDance',category:'image-to-3d',familyId:'seed3d-3-0',familyName:'Seed3D 3.0',modeName:'Mesh to Texture',allowsPromptlessGeneration:true,
  params:[file('Untextured GLB (required)','mesh_url','.glb,model/gltf-binary'),...seedParams,select('Texture resolution','texture_resolution',['4k','8k']),toggle('Preserve existing UVs','preserve_uv',false),select('Model format (ZIP)','file_format',formats)],
  creditEstimator:{label:verified,creditsByParam:{key:'texture_resolution',values:{'4k':51.84,'8k':77.76}}},description:'Add a direct GLB file and a front image of the same object. Extract model.glb from a generated ZIP before using it.'},
 ...(['text-to-video','image-to-video'] as const).map((category):AIModel=>{const image=category==='image-to-video';return {
  id:'kling-4.5-preview/'+category,name:'Kling 4.5 Preview '+(image?'I2V':'T2V'),provider:'Kling',category,familyId:'kling-4.5-preview',familyName:'Kling 4.5 Preview',allowsPromptlessGeneration:image,
  params:[...(image?[file('First frame (required)','first_frame_url'),file('Last frame (optional)','last_frame_url')]:[select('Aspect ratio','aspect_ratio',['auto','21:9','16:9','4:3','1:1','3:4','9:16'])]),select('Resolution','resolution',['1080p','480p']),number('Duration (blank = prompt/auto)','duration',3,45,10),toggle('Convertible 480p draft','draft',false)],
  creditEstimator:{label:'Kie Kling 4.5 Preview · 2027-01-02',creditsPerSecondByResolution:{'480p':11.8,'1080p':44.2}},
  description:'3–45 seconds with synchronized audio. Enable Draft for conversion within 14 days. Regular 480p cannot be converted. Draft conversion is a separate endpoint and is not submitted automatically.'};})
];
export const dec17Sources:Record<string,string>={[speechId]:'suno-api/generate-speech',[seed3dImageId]:'market/bytedance/seed3d-3-0-image-to-3d',[seed3dMeshId]:'market/bytedance/seed3d-3-0-mesh-to-texture',
 'kling-4.5-preview/text-to-video':'market/kling/v4-5-preview-text-to-video','kling-4.5-preview/image-to-video':'market/kling/v4-5-preview-image-to-video'};
export function estimateDec17(model:AIModel,p:Record<string,any>,sourceVideoDurationSeconds?:number):number|null|undefined {
 if(isSeed3d(model.id)){
   const res=p.texture_resolution??'4k';
   if(model.id===seed3dMeshId)return res==='4k'?51.84:res==='8k'?77.76:null;
   const base=seed3dBaseRates[p.geometry_quality??'medium'];
   if(base===undefined||typeof (p.texture??true)!=='boolean')return null;
   if(p.texture===false)return base;
   const texture=res==='4k'?51.84:res==='8k'?77.76:null;
   return texture===null?null:Number((base+texture).toFixed(2));
 }
 if(isKling45(model.id)){
   if(p.draft && p.resolution && p.resolution!=='480p')return null;
   const rate=model.creditEstimator?.creditsPerSecondByResolution?.[p.resolution??(p.draft?'480p':'1080p')];
   const secs=Number(p.duration);
   if(!rate||!Number.isInteger(secs)||secs<3||secs>45)return null;
   return Number((rate*secs).toFixed(6));
 }
 if(model.id==='happywan/video-prime'){
   const res=p.resolution??'1080P',hdr=p.dynamic_range??'sdr';
   const rate=({'480P':13.6,'720P':28,'1080P':56,'4K':hdr==='hdr'?118:102} as Record<string,number>)[res];
   const secs=Number(p.duration??-1);
   if(!rate||!['sdr','hdr'].includes(hdr)||hdr==='hdr'&&res!=='4K'||!Number.isInteger(secs)||secs<2||secs>45)return null;
   const videos=p.reference_video_urls||[];
   if(!Array.isArray(videos))return null;
   let amount=rate*secs;
   if(videos.length){
     const sources=p.__sourceVideoMetadata;
     if(!Array.isArray(sources)||sources.length!==videos.length)return null;
     const rates:Record<string,number>={'480P':8.16,'720P':16.8,'1080P':33.6,'4K':62};
     let total=0;
     for(const source of sources){const inputRate=rates[res];if(!inputRate||!Number.isFinite(source?.duration)||source.duration<2||source.duration>45)return null;total+=source.duration;amount+=source.duration*inputRate;}
     if(total>45||total+secs>90)return null;
   }
   return Number(amount.toFixed(6));
 }
 if(model.id.startsWith('pixverse-v7/')){
   const rate=({'480p':7.2,'720p':14.2,'1080p':28.4,'2k':53.4} as Record<string,number>)[p.quality??'1080p'];
   const duration=Number(p.duration??10);
   if(!rate||!Number.isInteger(duration)||duration<3||duration>60)return null;
   const videos=p.reference_video_urls||[];
   if(!Array.isArray(videos)||videos.length>5)return null;
   let total=duration;
   if(videos.length){
     if(!model.id.endsWith('/reference-to-video')||!Number.isFinite(sourceVideoDurationSeconds)||Number(sourceVideoDurationSeconds)<3*videos.length||Number(sourceVideoDurationSeconds)>30)return null;
     total+=Math.ceil(Number(sourceVideoDurationSeconds));
   }
   return total<=90?Number((total*rate).toFixed(6)):null;
 }
 return undefined;
}
