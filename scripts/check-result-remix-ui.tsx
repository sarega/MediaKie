import React from 'react';
import {createRoot} from 'react-dom/client';
import App from '../src/App';
import {MODEL_REGISTRY} from '../src/models/registry';
import type {GenerationLog} from '../src/types';
declare const SEQUENCE_PREVIEW_URL:string;
const projectId='remix-regression';
localStorage.setItem('kie_current_project_id',projectId);
const makeImage=(color:string)=>{const canvas=document.createElement('canvas');canvas.width=8;canvas.height=8;const ctx=canvas.getContext('2d')!;ctx.fillStyle=color;ctx.fillRect(0,0,8,8);return canvas.toDataURL('image/png');};
const old=makeImage('blue'), first=makeImage('green'), second=makeImage('yellow');
const model=MODEL_REGISTRY.find(m=>m.familyId==='seedream-55'&&m.category==='image-to-image')!;
const videoModel=MODEL_REGISTRY.find(m=>m.id==='happywan/video')!;
const logs:GenerationLog[]=[
  {id:'image-fixture',timestamp:new Date().toISOString(),modelId:model.id,logicalModel:model.logicalId,modelName:model.name,provider:model.provider,prompt:'Remix fixture image',status:'success',type:'image',mediaUrl:first,mediaUrls:[first,second],settingsSnapshot:{__recipeVersion:1,__workflow:'image-to-image',image_urls:[old]}},
  {id:'video-fixture',timestamp:new Date().toISOString(),modelId:videoModel.id,logicalModel:videoModel.logicalId,modelName:videoModel.name,provider:videoModel.provider,prompt:'Remix fixture video',status:'success',type:'video',mediaUrl:SEQUENCE_PREVIEW_URL,settingsSnapshot:{__recipeVersion:1,__workflow:'image-to-video',first_frame_url:old,duration:5}}
];
let submissions=0, capturedTime=-1;
const estimates:any[]=[];
const nativeFetch=globalThis.fetch;
globalThis.fetch=async (url,init)=>{
 const path=String(url);
 if(path.startsWith('data:'))return nativeFetch(url,init);
 if(path.endsWith('/api/projects'))return Response.json({projects:[{id:projectId,name:'Remix regression',updatedAt:new Date().toISOString()}],defaultProjectId:projectId});
 if(path.endsWith('/history'))return Response.json({logs});
 if(path.endsWith('/api/model-manager'))return Response.json({disabledIds:[]});
 if(path.endsWith('/api/providers'))return Response.json({providers:[{id:'kie',configured:true}],policy:'auto',priority:['kie'],limits:{kie:3,higgsfield:2},maxConcurrent:3,spendCap:null});
 if(path.includes('/catalog-updates'))return Response.json({models:[],supportedIds:[]});
 if(path.includes('/chat/credit'))return Response.json({code:200,data:10000});
 if(path.endsWith('/generation/estimate')){estimates.push(JSON.parse(String(init?.body)));return Response.json({provider:'kie',cost:{usd:.01,credits:2,source:'Mock'}});}
 if(path.endsWith('/generation/jobs')){if(init?.method==='POST')submissions++;return Response.json({jobs:[]});}
 if(path.endsWith('/production'))return Response.json({assets:[],revision:'initial'});
 return Response.json({ok:true});
};
const originalDraw=CanvasRenderingContext2D.prototype.drawImage;
CanvasRenderingContext2D.prototype.drawImage=function(source:any,...args:any[]){if(source instanceof HTMLVideoElement)capturedTime=source.currentTime;return (originalDraw as any).call(this,source,...args);};
const host=document.createElement('div');document.body.append(host);createRoot(host).render(<App/>);
const wait=async(predicate:()=>unknown,message:string)=>{for(let i=0;i<240;i++){if(predicate())return;await new Promise(r=>setTimeout(r,25));}throw Error(message);};
const panel=(name:string)=>host.querySelector<HTMLElement>('[data-workspace="'+name+'"]:not([hidden])');
const button=(root:ParentNode,text:string)=>Array.from(root.querySelectorAll<HTMLButtonElement>('button')).find(b=>b.textContent?.trim()===text);
const click=async(root:ParentNode,text:string)=>{await wait(()=>button(root,text),'Missing button: '+text);button(root,text)!.click();};
const check=(condition:unknown,message:string)=>{if(!condition)throw Error(message);};
const card=(prompt:string)=>Array.from(host.querySelectorAll('article')).find(a=>a.textContent?.includes(prompt));
(async()=>{
 await wait(()=>card('Remix fixture image'),'Missing image result');
 await click(card('Remix fixture image')!,'Regenerate');
 await wait(()=>panel('Image'),'Regenerate Image navigation failed');
 await wait(()=>estimates.some(e=>e.input?.image_urls?.[0]===old),'Regenerate failed to restore original input');
 const secondResult=()=>Array.from(panel('Image')!.querySelectorAll<HTMLButtonElement>('button')).filter(b=>b.textContent?.trim()==='Remix Image')[1];
 await wait(secondResult,'Missing per-output Remix buttons');
 estimates.length=0;secondResult()!.click();
 await wait(()=>estimates.some(e=>e.input?.image_urls?.length===1&&e.input.image_urls[0]===second),'Remix did not attach the selected second image');
 check(!estimates.some(e=>e.input?.image_urls?.includes(old)&&e.input?.image_urls?.includes(second)),'Old references leaked into Remix');
 await click(host.querySelector('nav[aria-label="Workspaces"]')!,'Home');
 await wait(()=>card('Remix fixture video'),'Missing video result');
 card('Remix fixture video')!.querySelector<HTMLButtonElement>('button[aria-label^="Open "]')!.click();
 const inspector=()=>host.querySelector<HTMLElement>('[aria-label="Result inspector"]');
 await wait(()=>inspector()?.querySelector('video')?.readyState!>=2,'Video fixture not ready');
 const video=inspector()!.querySelector('video')!;video.currentTime=2.375;
 await wait(()=>!video.seeking&&Math.abs(video.currentTime-2.375)<0.001,'Seek failed');
 estimates.length=0;
 await click(inspector()!,'Remix Video · Start frame');
 await wait(()=>panel('Video'),'Video remix navigation failed');
 await wait(()=>estimates.some(e=>e.input?.first_frame_url?.startsWith('data:image/png')&&e.input.first_frame_url!==old),'Captured frame missing from Start Frame payload');
 check(Math.abs(capturedTime-2.375)<0.001,'Wrong captured timestamp: '+capturedTime);
 check(submissions===0,'Remix/Regenerate submitted a paid job automatically');
 document.body.innerText='RESULT_REMIX_PASS';
})().catch(e=>document.body.innerText='RESULT_REMIX_FAIL '+(e?.stack||e));
