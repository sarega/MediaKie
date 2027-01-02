import {geometryRanges,isKling45,isSeed3d,seed3dMeshId,seedViews,speechId,speechVersions} from '../src/models/dec17';
import type {AIModel} from '../src/types';
const url=(v:unknown)=>typeof v==='string'&&v.length<=2048&&/^https?:\/\//i.test(v);
function text(v:unknown,max:number,required=false):string {
 if(v==null&&!required)return '';
 if(typeof v!=='string')throw new Error('Expected text.');
 const s=v.trim();if(s.length>max||required&&!s)throw new Error('Enter '+(required?'1–':'up to ')+max+' characters.');return s;
}
function choice(v:any,values:string[],fallback:string){const value=v??fallback;if(!values.includes(value))throw new Error('Invalid value: '+value);return value;}
function boolean(v:any,fallback:boolean){if(v===undefined)return fallback;if(typeof v!=='boolean')throw new Error('Expected a boolean.');return v;}
function integer(v:any,min:number,max:number){const n=Number(v);if(!Number.isInteger(n)||n<min||n>max)throw new Error('Expected an integer from '+min+' to '+max+'.');return n;}
const keep=(input:Record<string,any>,allowed:string[])=>{
 for(const key of Object.keys(input))if(!allowed.includes(key)&&!['callBackUrl','__sourceImage','__sourceVideo','__sourceWidth','__sourceHeight','__sourceDuration','__sourceAudioDuration','__sourceVideoMetadata','__inheritedResolution','__draftPricing'].includes(key))throw new Error('Unsupported parameter: '+key);
 const out:Record<string,any>={};if(input.callBackUrl)out.callBackUrl=input.callBackUrl;return out;
};
export function prepareDec17(model:AIModel,input:Record<string,any>):Record<string,any>|undefined {
 const id=model.id;
 if(id===speechId){
  const out=keep(input,['customMode','model','prompt','script','tone','variety','vocalGender','backgroundMusic']);
  if(typeof input.customMode!=='boolean')throw new Error('Speech mode is required.');
  out.customMode=input.customMode;out.model=choice(input.model,speechVersions,'V6_MINI');
  if(input.__sourceImage||input.__sourceVideo)throw new Error('Speech accepts text only.');
  if(!out.customMode){
   if(input.script||input.tone||input.variety!==undefined&&input.variety!==''||input.vocalGender||input.backgroundMusic===true)throw new Error('Simple Speech accepts only a scene prompt and model.');
   out.prompt=text(input.prompt,3000,true);
  }else{
   if(input.script&&input.prompt&&input.script!==input.prompt)throw new Error('Choose one Speech script.');
   out.script=text(input.script??input.prompt,5000,true);
   const tone=text(input.tone,1000);if(tone)out.tone=tone;
   if(input.variety!==undefined&&input.variety!=='')out.variety=integer(input.variety,0,4);
   if(input.vocalGender)out.vocalGender=choice(String(input.vocalGender).toLowerCase(),['f','m'],'f');
   if(input.backgroundMusic!==undefined)out.backgroundMusic=boolean(input.backgroundMusic,false);
  }
  return out;
 }
 if(isSeed3d(id)){
  const mesh=id===seed3dMeshId;
  const out=keep(input,['prompt',...seedViews,'file_format','texture_resolution',...(mesh?['mesh_url','preserve_uv']:['geometry_quality','face_count','geometry_detail','texture'])]);
  if(input.__sourceVideo)throw new Error('Seed3D requires photos, not video.');
  for(const key of seedViews){
   const value=input[key]||(key===seedViews[0]?input.__sourceImage:undefined);
   if(!value)continue;if(!url(value))throw new Error('Seed3D requires a public URL for '+key);out[key]=value;
  }
  if(!out.front_image_url)throw new Error('Seed3D requires a front image.');
  const formats=['glb','obj','usd','usdz','fbx','3mf'];
  if(mesh){
   if(!url(input.mesh_url)||/\.(zip|obj|fbx|stl|usdz?|3mf)(?:[?#]|$)/i.test(input.mesh_url))throw new Error('Mesh to Texture requires a direct GLB URL, not a ZIP or another model format.');
   out.mesh_url=input.mesh_url;out.texture_resolution=choice(input.texture_resolution,['4k','8k'],'4k');
   out.file_format=choice(input.file_format,formats,'glb');
   if(input.preserve_uv!==undefined)out.preserve_uv=boolean(input.preserve_uv,false);
  }else{
   out.geometry_quality=choice(input.geometry_quality,Object.keys(geometryRanges),'medium');
   if(input.face_count!==undefined&&input.face_count!=='')out.face_count=integer(input.face_count,...geometryRanges[out.geometry_quality]);
   if(input.geometry_detail){if(!['high','xhigh','ultra'].includes(out.geometry_quality))throw new Error('Surface detail requires high, xhigh or ultra geometry.');out.geometry_detail=choice(input.geometry_detail,['micro','smooth'],'micro');}
   out.texture=boolean(input.texture,true);if(out.texture)out.texture_resolution=choice(input.texture_resolution,['4k','8k'],'4k');
   out.file_format=choice(input.file_format,[...formats,...(out.texture?[]:['stl'])],'glb');
  }
  return out;
 }
 if(isKling45(id)){
  const image=id.endsWith('/image-to-video');
  const out=keep(input,['prompt','resolution','duration','draft',...(image?['first_frame_url','last_frame_url']:['aspect_ratio'])]);
  const prompt=text(input.prompt,52000,!image);
  // Kie publishes a weighted English/non-English character budget.
  const chars=[...prompt],english=chars.filter(c=>c.codePointAt(0)!<=127).length;
  if(english/52000+(chars.length-english)/20000>1)throw new Error('Kling 4.5 prompt exceeds mixed-language character limit.');
  if(prompt)out.prompt=prompt;
  if(input.draft!=null&&typeof input.draft!=='boolean')throw Error('Invalid draft flag.');
  out.resolution=choice(input.resolution,['480p','1080p'],input.draft?'480p':'1080p');
  if(input.draft){
   if(out.resolution!=='480p')throw Error('Kling draft requires 480p.');
   out.draft=true;
  }
  if(input.duration!==undefined&&input.duration!==null&&input.duration!=='')out.duration=integer(input.duration,3,45);
  if(image){out.first_frame_url=input.first_frame_url||input.__sourceImage;if(!url(out.first_frame_url))throw new Error('Kling 4.5 requires a public first frame URL.');if(input.last_frame_url){if(!url(input.last_frame_url))throw new Error('Invalid last frame URL.');out.last_frame_url=input.last_frame_url;}}
  else {if(input.__sourceImage||input.__sourceVideo)throw new Error('Text-to-video accepts text only.');out.aspect_ratio=choice(input.aspect_ratio,['auto','21:9','16:9','4:3','1:1','3:4','9:16'],'auto');}
  return out;
 }
 return undefined;
}
