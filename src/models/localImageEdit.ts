import type {AIModel} from '../types';
export type Point = {x:number;y:number};
export type Box = [number,number,number,number];
export type Stroke = {tool:'brush'|'eraser'|'rectangle'|'lasso'|'invert';points:Point[];size:number};
export type EditMethod = 'white-mask'|'black-mask'|'box'|'markup'|'coordinates'|'segments';
export type EditorMode = 'quick'|'inpaint'|'whole';
export type BackgroundMode = 'auto'|'transparent'|'opaque';
export const editMethods=(model:AIModel):EditMethod[]=>{
 if(model.id==='grok-imagine-image-2-0/segment-edit')return ['segments'];
 if(!['image-edit','image-to-image'].includes(model.category))return [];
 if(['wan/2-7-image','wan/2-7-image-pro'].includes(model.id))return ['box'];
 if(['nano-banana-3','qwen2-1/image-to-image'].includes(model.id))return ['white-mask'];
 if(/^gpt-image-2-6\/(flare|sunburst)-image-to-image$/.test(model.id))return ['white-mask','markup'];
 if(['ideogram/v3-edit','ideogram/character-edit'].includes(model.id))return ['black-mask'];
 if(/^seedream\/5-(pro|flash|5)-image-to-image$/.test(model.id))return ['coordinates'];
 return [];
};
export const methodLabel:Record<EditMethod,string>={'white-mask':'Native mask','black-mask':'Native mask','box':'Native bounding boxes','markup':'Native PNG markup','coordinates':'Coordinate-based editing (verify result)','segments':'Smart object selection'};
export function selectionTools(method:EditMethod):Stroke['tool'][] {
 if(method==='segments')return [];
 if(method==='box'||method==='coordinates')return ['rectangle'];
 return ['brush','eraser','rectangle','lasso'];
}
export function rect(a:Point,b:Point,w:number,h:number):Box{
 return [Math.max(0,Math.floor(Math.min(a.x,b.x))),Math.max(0,Math.floor(Math.min(a.y,b.y))),Math.min(w,Math.ceil(Math.max(a.x,b.x))),Math.min(h,Math.ceil(Math.max(a.y,b.y)))];
}
export function makeCanvas(w:number,h:number){const c=document.createElement('canvas');c.width=w;c.height=h;return c;}
export function paintSelection(c:HTMLCanvasElement,strokes:Stroke[],color='#ff3344'){
 const ctx=c.getContext('2d')!;ctx.clearRect(0,0,c.width,c.height);
 for(const s of strokes){
  if(s.tool==='invert'){
   const temp=makeCanvas(c.width,c.height),tc=temp.getContext('2d')!;
   tc.fillStyle=color;tc.fillRect(0,0,c.width,c.height);
   tc.globalCompositeOperation='destination-out';tc.drawImage(c,0,0);
   ctx.clearRect(0,0,c.width,c.height);ctx.globalCompositeOperation='source-over';ctx.drawImage(temp,0,0);
   continue;
  }
  if(!s.points.length)continue;
  ctx.globalCompositeOperation=s.tool==='eraser'?'destination-out':'source-over';
  ctx.fillStyle=color;ctx.strokeStyle=color;ctx.lineWidth=s.size;ctx.lineCap='round';ctx.lineJoin='round';
  const a=s.points[0],b=s.points.at(-1)!;
  if(s.tool==='rectangle'){const r=rect(a,b,c.width,c.height);ctx.fillRect(r[0],r[1],r[2]-r[0],r[3]-r[1]);}
  else if(s.tool==='lasso'){if(s.points.length<3)continue;ctx.beginPath();ctx.moveTo(a.x,a.y);for(const p of s.points.slice(1))ctx.lineTo(p.x,p.y);ctx.closePath();ctx.fill();}
  else {ctx.beginPath();ctx.arc(a.x,a.y,s.size/2,0,Math.PI*2);ctx.fill();ctx.beginPath();ctx.moveTo(a.x,a.y);for(const p of s.points.slice(1))ctx.lineTo(p.x,p.y);ctx.stroke();}
 }
 ctx.globalCompositeOperation='source-over';
 return c;
}
export function selectionBounds(c:HTMLCanvasElement):Box|null{
 const {width:w,height:h}=c;const ctx=c.getContext('2d')!;let x0=w,y0=h,x1=-1,y1=-1;
 for(let top=0;top<h;top+=128){const rows=Math.min(128,h-top),p=ctx.getImageData(0,top,w,rows).data;
 for(let y=0;y<rows;y++)for(let x=0;x<w;x++)if(p[(y*w+x)*4+3]>0){x0=Math.min(x0,x);y0=Math.min(y0,y+top);x1=Math.max(x1,x);y1=Math.max(y1,y+top);}}
 return x1<0?null:[x0,y0,x1+1,y1+1];
}
export function maskPng(selection:HTMLCanvasElement,white:boolean){
 const c=makeCanvas(selection.width,selection.height),ctx=c.getContext('2d')!;
 ctx.fillStyle=white?'#000':'#fff';ctx.fillRect(0,0,c.width,c.height);
 const ink=makeCanvas(c.width,c.height),i=ink.getContext('2d')!;
 i.drawImage(selection,0,0);i.globalCompositeOperation='source-in';i.fillStyle=white?'#fff':'#000';i.fillRect(0,0,c.width,c.height);
 ctx.drawImage(ink,0,0);return c.toDataURL('image/png');
}
export function exactBoxes(strokes:Stroke[],dims:SourceDimensions,limit=Infinity):Box[]{
 if(strokes.some(s=>s.tool!=='rectangle'))throw new Error('This model requires rectangular selections. Clear the old selection and draw a box.');
 const boxes=strokes.map(s=>rect(s.points[0],s.points.at(-1)!,dims.w,dims.h)).filter(r=>r[2]>r[0]&&r[3]>r[1]);
 if(!boxes.length)throw new Error('Draw a rectangle before generating.');
 if(boxes.length>limit)throw new Error('This model supports at most '+limit+' boxes per image.');
 return boxes;
}
export function boxPayload(strokes:Stroke[],selection:HTMLCanvasElement):Box[]{
 return exactBoxes(strokes,{w:selection.width,h:selection.height},2);
}
export function coordinateTags(boxes:Box[],dims:SourceDimensions):string {
 if(!Number.isFinite(dims.w)||!Number.isFinite(dims.h)||dims.w<=0||dims.h<=0||!boxes.length)throw new Error('Source dimensions and rectangle selection are required.');
 const normal=(n:number,extent:number)=>Math.max(0,Math.min(999,Math.round(n/extent*999)));
 return boxes.map(([x0,y0,x1,y1])=>{
  const b=[normal(x0,dims.w),normal(y0,dims.h),normal(x1,dims.w),normal(y1,dims.h)];
  if(b[0]>=b[2]||b[1]>=b[3])throw new Error('Selection is too small for normalized coordinates. Draw a larger rectangle.');
  return '<bbox>'+b.join(' ')+'</bbox>';
 }).join(' ');
}
export type SourceDimensions={w:number;h:number};
export type EditAspect={value?:string;label:string;unsupported?:boolean};
export function editAspect(model:AIModel,method:EditMethod,dims:SourceDimensions):EditAspect {
 const options=model.params?.find(p=>p.key==='aspect_ratio')?.options;
 if(method==='box'||method==='segments'||!options?.length||model.id==='qwen2-1/image-to-image')return {label:'Source / provider controlled'};
 if(!(dims.w>0&&dims.h>0))return {label:'Load a source image'};
 const ratio=dims.w/dims.h;
 const numeric=options.map(o=>String(o.value)).filter(v=>/^\d+:\d+$/.test(v)).map(v=>{const [w,h]=v.split(':').map(Number);return {v,d:Math.abs(Math.log(ratio/(w/h)))};}).sort((a,b)=>a.d-b.d);
 const exact=numeric[0];
 const hasAuto=options.some(o=>o.value==='auto');
 // Some mask/markup APIs use automatic geometry. Never force their ratio to a fixed preset.
 if(hasAuto&&(method==='markup'||method==='white-mask'||method==='black-mask'))return {value:'auto',label:'Auto — preserve source'};
 if(exact&&exact.d<=.005)return {value:exact.v,label:exact.v+' — matches source'};
 if(hasAuto)return {value:'auto',label:'Auto — preserve source'};
 return {label:'Source ratio not supported by this model',unsupported:true};
}
export function sameImageAspect(a:SourceDimensions,b:SourceDimensions){
 return a.w>0&&a.h>0&&b.w>0&&b.h>0&&Math.abs(Math.log((a.w/a.h)/(b.w/b.h)))<=.005;
}
export function editInput(model:AIModel,method:EditMethod,source:string,selection:string|Box[],resolution:string,dims?:SourceDimensions){
 const defaults=Object.fromEntries((model.params||[]).filter(p=>p.type!=='file'&&p.defaultValue!==undefined&&p.defaultValue!=='').map(p=>[p.key,p.defaultValue]));
 const key=model.imageInputKey||'image_urls';
 const params:Record<string,any>={...defaults,[key]:model.imageInputMode==='single'?source:[source]};
 if(model.params?.some(p=>p.key==='resolution'))params.resolution=resolution;
 if(model.params?.some(p=>p.key==='size'))params.size=resolution;
 if(method==='box'){params.bbox_list=[selection];params.n=1;params.enable_sequential=false;delete params.thinking_mode;delete params.aspect_ratio;}
 else if(method==='markup'){params.markup=selection;params.aspect_ratio='auto';params.background='auto';params.output_format='png';}
 else if(method==='white-mask'||method==='black-mask'){
  params.mask_url=selection;
  if(model.id==='ideogram/character-edit')params.reference_image_urls=[source];
  if(model.id==='nano-banana-3'||model.id.startsWith('gpt-image-2-6/')){params.aspect_ratio='auto';params.background='auto';params.output_format='png';}
  if(model.id==='qwen2-1/image-to-image'){params.background='opaque';params.output_format='png';delete params.aspect_ratio;}
 }else if(method==='coordinates'){
  if(!Array.isArray(selection)||!dims)throw new Error('Coordinate editing requires source dimensions and boxes.');
  coordinateTags(selection,dims);
 }
 if(dims){
  const aspect=editAspect(model,method,dims);
  if(aspect.unsupported)throw new Error('Source aspect ratio is not supported by this model. No request was sent.');
  if(aspect.value!==undefined)params.aspect_ratio=aspect.value;
  else delete params.aspect_ratio;
 }
 return params;
}
export function coordinateEditPrompt(prompt:string,boxes:Box[],dims:SourceDimensions){
 return 'Edit the selected region '+coordinateTags(boxes,dims)+': '+prompt.trim();
}
export function compositeSelection(source:HTMLImageElement,result:HTMLImageElement,selection:HTMLCanvasElement,feather=0){
 const w=source.naturalWidth,h=source.naturalHeight;
 if(!sameImageAspect({w,h},{w:result.naturalWidth,h:result.naturalHeight}))throw new Error('Result aspect ratio differs from the source. Use raw result or choose a matching ratio; no automatic stretching.');
 const out=makeCanvas(w,h),ctx=out.getContext('2d')!,patch=makeCanvas(w,h),pc=patch.getContext('2d')!;
 ctx.drawImage(source,0,0);pc.drawImage(result,0,0,w,h);pc.globalCompositeOperation='destination-in';
 const radius=Math.min(48,Math.max(0,feather));
 if(radius>0){
  const soft=makeCanvas(w,h),sc=soft.getContext('2d')!;
  sc.filter=`blur(${radius}px)`;sc.drawImage(selection,0,0);sc.filter='none';
  pc.drawImage(soft,0,0);
 }else pc.drawImage(selection,0,0);
 ctx.drawImage(patch,0,0);
 return out.toDataURL('image/png');
}
export function aspectCropBox(w:number,h:number,ratio:number):Box{
 if(!(w>0&&h>0&&ratio>0))return [0,0,Math.max(1,Math.round(w)),Math.max(1,Math.round(h))];
 let cw=w,ch=Math.round(w/ratio);
 if(ch>h){ch=h;cw=Math.round(h*ratio);}
 const x0=Math.max(0,Math.floor((w-cw)/2)),y0=Math.max(0,Math.floor((h-ch)/2));
 return [x0,y0,Math.min(w,x0+Math.max(1,cw)),Math.min(h,y0+Math.max(1,ch))];
}
export function cropCanvasImage(source:HTMLImageElement,crop:Box):string{
 const [x0,y0,x1,y1]=rect({x:crop[0],y:crop[1]},{x:crop[2],y:crop[3]},source.naturalWidth,source.naturalHeight);
 const cw=Math.max(1,x1-x0),ch=Math.max(1,y1-y0);
 const out=makeCanvas(cw,ch),ctx=out.getContext('2d')!;
 ctx.drawImage(source,x0,y0,cw,ch,0,0,cw,ch);
 return out.toDataURL('image/png');
}
export function flipRotateCanvasImage(source:HTMLImageElement,op:'flip-x'|'flip-y'|'rotate-cw'|'rotate-ccw'):string{
 const w=source.naturalWidth,h=source.naturalHeight,swap=op==='rotate-cw'||op==='rotate-ccw';
 const out=makeCanvas(swap?h:w,swap?w:h),ctx=out.getContext('2d')!;
 ctx.translate(out.width/2,out.height/2);
 if(op==='flip-x')ctx.scale(-1,1);
 else if(op==='flip-y')ctx.scale(1,-1);
 else if(op==='rotate-cw')ctx.rotate(Math.PI/2);
 else ctx.rotate(-Math.PI/2);
 ctx.drawImage(source,-w/2,-h/2,w,h);
 return out.toDataURL('image/png');
}
export const wholeImageModelIds=['nano-banana-3','qwen2-1/image-to-image','gpt-image-2-image-to-image','gpt-image-2-6/flare-image-to-image','gpt-image-2-6/sunburst-image-to-image','seedream/5-5-image-to-image','minimax-h3/image-edit','qwen3/pro-image-to-image','kling-4-0/image'] as const;
export const supportsWholeImageEdit=(model:AIModel):boolean=>!('unavailableReason'in model&&model.unavailableReason)&&['image-edit','image-to-image'].includes(model.category)&&(wholeImageModelIds as readonly string[]).includes(model.id);
export const supportsTransparentBackground=(model:AIModel):boolean=>Boolean(model.params?.some(p=>p.key==='background'&&p.options?.some(o=>o.value==='transparent')));
export const supportsReferenceImages=(model:AIModel):boolean=>model.imageInputMode==='array';
export const upscaleModelIds=['recraft/crisp-upscale','nano-banana-3-upscale','topaz/image-upscale','kie/image-upscale'] as const;
export function wholeImageAspect(model:AIModel,dims:SourceDimensions):EditAspect{
 const options=model.params?.find(p=>p.key==='aspect_ratio')?.options;
 if(!options?.length)return {label:'Source / provider controlled'};
 if(!(dims.w>0&&dims.h>0))return {label:'Load a source image'};
 const ratio=dims.w/dims.h;
 const numeric=options.map(o=>String(o.value)).filter(v=>/^\d+:\d+$/.test(v)).map(v=>{const [w,h]=v.split(':').map(Number);return {v,d:Math.abs(Math.log(ratio/(w/h)))};}).sort((a,b)=>a.d-b.d);
 const exact=numeric[0];
 const hasAuto=options.some(o=>o.value==='auto');
 if(hasAuto)return {value:'auto',label:'Auto — preserve source'};
 if(exact&&exact.d<=.005)return {value:exact.v,label:exact.v+' — matches source'};
 return {label:'Source ratio not supported by this model',unsupported:true};
}
export function wholeImageInput(model:AIModel,source:string,resolution:string,dims?:SourceDimensions,options?:{background?:BackgroundMode;referenceUrls?:string[]}){
 const defaults=Object.fromEntries((model.params||[]).filter(p=>p.type!=='file'&&p.defaultValue!==undefined&&p.defaultValue!=='').map(p=>[p.key,p.defaultValue]));
 const key=model.imageInputKey||'image_urls';
 const refs=(options?.referenceUrls||[]).filter(Boolean);
 const params:Record<string,any>={...defaults,[key]:model.imageInputMode==='single'?source:[source,...refs]};
 if(model.params?.some(p=>p.key==='resolution'))params.resolution=resolution;
 if(model.params?.some(p=>p.key==='size'))params.size=resolution;
 const bgParam=model.params?.find(p=>p.key==='background');
 if(options?.background&&bgParam){
  const allowed=bgParam.options?.some(o=>o.value===options.background);
  if(allowed)params.background=options.background;
 }
 if(options?.background==='transparent'&&model.params?.some(p=>p.key==='output_format'))params.output_format='png';
 if(dims){
  const aspect=wholeImageAspect(model,dims);
  if(aspect.unsupported)throw new Error('Source aspect ratio is not supported by this model. No request was sent.');
  if(aspect.value!==undefined)params.aspect_ratio=aspect.value;
  else delete params.aspect_ratio;
 }
 return params;
}
export function quickToolInput(model:AIModel,source:string,options?:{resolution?:string;upscaleFactor?:string}){
 const key=model.imageInputKey||'image_url';
 const params:Record<string,any>={[key]:source};
 if(model.id==='nano-banana-3-upscale'){params.resolution=options?.resolution||'2K';params.output_format='png';}
 if(model.id==='topaz/image-upscale'||model.id==='kie/image-upscale')params.upscale_factor=options?.upscaleFactor||'2';
 return params;
}
