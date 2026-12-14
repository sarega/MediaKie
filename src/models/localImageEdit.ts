import type {AIModel} from '../types';
export type Point = {x:number;y:number};
export type Box = [number,number,number,number];
export type Stroke = {tool:'brush'|'eraser'|'rectangle'|'lasso';points:Point[];size:number};
export type EditMethod = 'white-mask'|'black-mask'|'box'|'markup'|'guided'|'segments';
export const editMethods=(model:AIModel):EditMethod[]=>{
 if(model.id==='grok-imagine-image-2-0/segment-edit')return ['segments'];
 if(!['image-edit','image-to-image'].includes(model.category))return [];
 if(['wan/2-7-image','wan/2-7-image-pro'].includes(model.id))return ['box'];
 if(['nano-banana-3','qwen2-1/image-to-image'].includes(model.id))return ['white-mask'];
 if(/^gpt-image-2-6\/(flare|sunburst)-image-to-image$/.test(model.id))return ['white-mask','markup'];
 if(['ideogram/v3-edit','ideogram/character-edit'].includes(model.id))return ['black-mask'];
 if(/^seedream\/5-(pro|lite|5)-image-to-image$/.test(model.id)||model.id==='qwen3/image-to-image')return ['guided'];
 return [];
};
export const methodLabel:Record<EditMethod,string>={'white-mask':'Native mask','black-mask':'Native mask','box':'Native bounding boxes','markup':'Native PNG markup','guided':'Experimental visual guidance','segments':'Smart object selection'};
export function rect(a:Point,b:Point,w:number,h:number):Box{
 return [Math.max(0,Math.floor(Math.min(a.x,b.x))),Math.max(0,Math.floor(Math.min(a.y,b.y))),Math.min(w,Math.ceil(Math.max(a.x,b.x))),Math.min(h,Math.ceil(Math.max(a.y,b.y)))];
}
export function makeCanvas(w:number,h:number){const c=document.createElement('canvas');c.width=w;c.height=h;return c;}
export function paintSelection(c:HTMLCanvasElement,strokes:Stroke[],color='#ff3344'){
 const ctx=c.getContext('2d')!;ctx.clearRect(0,0,c.width,c.height);
 for(const s of strokes){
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
export function boxPayload(strokes:Stroke[],selection:HTMLCanvasElement):Box[]{
 const b=selectionBounds(selection);if(!b)return [];
 if(strokes.length<=2&&strokes.every(s=>s.tool==='rectangle'))return strokes.map(s=>rect(s.points[0],s.points.at(-1)!,selection.width,selection.height)).filter(r=>r[2]>r[0]&&r[3]>r[1]);
 return [b];
}
export function editInput(model:AIModel,method:EditMethod,source:string,selection:string|Box[],resolution:string){
 const defaults=Object.fromEntries((model.params||[]).filter(p=>p.type!=='file'&&p.defaultValue!==undefined&&p.defaultValue!=='').map(p=>[p.key,p.defaultValue]));
 const key=model.imageInputKey||'image_urls';
 const params:Record<string,any>={...defaults,[key]:model.imageInputMode==='single'?source:[source]};
 if(model.params?.some(p=>p.key==='resolution'))params.resolution=resolution;
 if(method==='box'){params.bbox_list=[selection];params.n=1;params.enable_sequential=false;delete params.thinking_mode;delete params.aspect_ratio;}
 else if(method==='markup'){params.markup=selection;params.aspect_ratio='auto';params.background='auto';params.output_format='png';}
 else if(method==='white-mask'||method==='black-mask'){
  params.mask_url=selection;
  if(model.id==='ideogram/character-edit')params.reference_image_urls=[source];
  if(model.id==='nano-banana-3'||model.id.startsWith('gpt-image-2-6/')){params.aspect_ratio='auto';params.background='auto';params.output_format='png';}
  if(model.id==='qwen2-1/image-to-image'){params.background='opaque';params.output_format='png';delete params.aspect_ratio;}
 }else if(method==='guided'){params[key]=[source,selection];}
 return params;
}
export function compositeSelection(source:HTMLImageElement,result:HTMLImageElement,selection:HTMLCanvasElement){
 const w=source.naturalWidth,h=source.naturalHeight;
 if(Math.abs(result.naturalWidth/result.naturalHeight-w/h)>0.005)throw new Error('Result aspect ratio differs from the source. Use raw result or choose a matching ratio; no automatic stretching.');
 const out=makeCanvas(w,h),ctx=out.getContext('2d')!,patch=makeCanvas(w,h),pc=patch.getContext('2d')!;
 ctx.drawImage(source,0,0);pc.drawImage(result,0,0,w,h);pc.globalCompositeOperation='destination-in';pc.drawImage(selection,0,0);ctx.drawImage(patch,0,0);
 return out.toDataURL('image/png');
}
