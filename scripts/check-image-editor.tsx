import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {ImageEditor} from '../src/components/ImageEditor';
import {MODEL_REGISTRY} from '../src/models/registry';
import {paintSelection,makeCanvas,maskPng,boxPayload,editInput,compositeSelection,type Stroke} from '../src/models/localImageEdit';
import type {GenerationLog} from '../src/types';
const host=document.createElement('div');host.style.cssText='width:1000px;height:600px';document.body.append(host);
const root=createRoot(host);
const src=makeCanvas(300,300);const ctx=src.getContext('2d')!;ctx.fillStyle='blue';ctx.fillRect(0,0,300,300);const source=src.toDataURL();
const candidate=makeCanvas(300,300);const cc=candidate.getContext('2d')!;cc.fillStyle='green';cc.fillRect(0,0,300,300);const output=candidate.toDataURL();
const load=(url:string)=>new Promise<HTMLImageElement>((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=reject;img.src=url;});
const pixel=async(url:string,x:number,y:number)=>{const im=await load(url);const c=makeCanvas(im.width,im.height);const ctx=c.getContext('2d')!;ctx.drawImage(im,0,0);return [...ctx.getImageData(x,y,1,1).data];};
const assert=(value:unknown,message:string)=>{if(!value)throw new Error(message);};
let sent:Record<string,any>|undefined;
function Fixture(){const [logs,setLogs]=useState<GenerationLog[]>([]);return <ImageEditor projectId="test" initialSource={source} logs={logs} isSubmitting={false} onGenerate={async (prompt,i,v,params)=>{
 sent=params;const m=MODEL_REGISTRY.find(x=>x.logicalId===params?.__studioModel)!;
 setLogs(old=>[...old,{id:params!.__layerRequestId,timestamp:new Date().toISOString(),type:'image',modelId:m.id,modelName:m.name,provider:m.provider,prompt,status:'success',mediaUrl:output}]);
}}/>;}
root.render(<Fixture/>);
const btn=(text:string)=>Array.from(host.querySelectorAll('button')).find(b=>b.textContent?.trim()===text);
async function until(fn:()=>unknown,msg:string){for(let i=0;i<100;i++){if(fn())return;await new Promise(r=>setTimeout(r,20));}throw new Error(msg);}
async function run(){
 const strokes:Stroke[]=[{tool:'rectangle',points:[{x:20,y:30},{x:100,y:120}],size:10}];
 const selection=paintSelection(makeCanvas(300,300),strokes);
 assert(JSON.stringify(boxPayload(strokes,selection))==='[[20,30,100,120]]','Pixel box conversion wrong');
 assert((await pixel(maskPng(selection,true),30,40))[0]===255&&(await pixel(maskPng(selection,true),0,0))[0]===0,'White mask polarity wrong');
 assert((await pixel(maskPng(selection,false),30,40))[0]===0&&(await pixel(maskPng(selection,false),0,0))[0]===255,'Black mask polarity wrong');
 const merged=compositeSelection(await load(source),await load(output),selection);
 assert((await pixel(merged,0,0))[2]===255&&(await pixel(merged,30,40))[1]===128,'Composite altered preserved area');
 await until(()=>host.querySelector('canvas[aria-label="Selection canvas"]'),'Image editor source not loaded');
 const canvas=host.querySelector<HTMLCanvasElement>('canvas')!;
 canvas.setPointerCapture=()=>{};
 btn('Box')!.click();await until(()=>btn('Box')?.getAttribute('aria-pressed')==='true','Box tool did not activate');
 const r=canvas.getBoundingClientRect();
 const p=(type:string,x:number,y:number)=>canvas.dispatchEvent(new PointerEvent(type,{bubbles:true,button:0,pointerId:1,clientX:r.left+r.width*x/300,clientY:r.top+r.height*y/300}));
 p('pointerdown',20,30);p('pointermove',100,120);p('pointerup',100,120);
 await until(()=>!btn('Undo')?.disabled,'Selection missing');
 btn('Undo')!.click();await until(()=>!btn('Redo')?.disabled,'Undo failed');btn('Redo')!.click();await until(()=>!btn('Undo')?.disabled,'Redo failed');
 const area=host.querySelector<HTMLTextAreaElement>('textarea')!;Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!.call(area,'Change the selected region');area.dispatchEvent(new Event('input',{bubbles:true}));
 await until(()=>!btn('Generate selected edit')?.disabled,'Generate unavailable');
 btn('Generate selected edit')!.click();await until(()=>sent?.mask_url,'Mask was not sent');
 assert(sent!.image_urls.length===1,'Qwen requires one source');
 assert((await pixel(sent!.mask_url,30,40))[0]===255,'UI mask incorrect');
 await until(()=>btn('Preserve outside selection'),'Result was not correlated');
 btn('Preserve outside selection')!.click();await until(()=>btn('Export composite PNG'),'Composite export missing');
 const model=host.querySelector<HTMLSelectElement>('select[aria-label="Edit model"]')!;
 model.value=MODEL_REGISTRY.find(m=>m.id==='wan/2-7-image'&&m.category==='image-edit')!.logicalId;model.dispatchEvent(new Event('change',{bubbles:true}));
 await until(()=>host.textContent?.includes('Native bounding boxes'),'Wan model did not switch');
 sent=undefined;btn('Generate selected edit')!.click();await until(()=>sent?.bbox_list,'Wan box was not sent');
 assert(sent!.bbox_list[0].length===1&&sent!.input_urls.length===1&&!sent!.mask_url,'Wrong Wan payload');
 root.unmount();
}
void run().then(()=>{document.body.textContent='IMAGE_EDITOR_PASS';},e=>{document.body.textContent='IMAGE_EDITOR_FAIL '+String(e);});
