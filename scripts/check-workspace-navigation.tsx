import {emptyStudio} from '../src/models/assets';
import {appVersion} from '../src/models/appVersion';
import React from 'react';
import {createRoot} from 'react-dom/client';
import App from '../src/App';
import {rememberSelection,modelKey} from '../src/models/preferences';
import {MODEL_REGISTRY} from '../src/models/registry';

const projectId='workspace-regression';
localStorage.setItem('kie_current_project_id',projectId);
const imageModel=MODEL_REGISTRY.find(m=>m.category==='text-to-image'&&!m.unavailableReason)!;
const videoModel=MODEL_REGISTRY.find(m=>m.id==='wan/3-0-video'&&m.category==='text-to-video')!;
rememberSelection(localStorage,projectId,'image',{modelKey:modelKey(imageModel),workflow:'text-to-image'});
rememberSelection(localStorage,projectId,'video',{modelKey:modelKey(videoModel),workflow:'text-to-video'});
let submitted:any,completed=false,serverVersion=appVersion;
let releaseSubmission:()=>void=()=>{};
const holdSubmission=new Promise<void>(resolve=>{releaseSubmission=resolve;});
const imageUrl='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a3ZkAAAAASUVORK5CYII=';
globalThis.fetch=async (url,init)=>{
 const path=String(url);
 if(path.endsWith('/api/projects'))return Response.json({projects:[{id:projectId,name:'Workspace regression',updatedAt:new Date().toISOString()}],defaultProjectId:projectId});
 if(path.endsWith('/history'))return Response.json({logs:[]});
 if(path.endsWith('/api/model-manager'))return Response.json({disabledIds:[]});
 if(path.endsWith('/api/app-version'))return Response.json({version:serverVersion});
 if(path.endsWith('/api/providers'))return Response.json({providers:[{id:'kie',configured:true}],policy:'auto',priority:['kie'],limits:{kie:3,higgsfield:2},maxConcurrent:3,spendCap:null});
 if(path.includes('/catalog-updates'))return Response.json({models:[],supportedIds:[]});
 if(path.includes('/chat/credit'))return Response.json({code:200,data:10000});
 if(path.endsWith('/generation/estimate'))return Response.json({provider:'kie',cost:{usd:.01,credits:2,source:'Mock'}});
 if(path.endsWith('/generation/jobs')){
   if(init?.method==='POST'){
     submitted=JSON.parse(String(init.body));await holdSubmission;
     return Response.json({id:'fixture-job',logicalModel:submitted.logicalModel,provider:'kie',status:'queued',estimatedCost:{usd:.01,credits:2}});
   }
   return Response.json({jobs:[]});
 }
 if(path.endsWith('/generation/jobs/fixture-job'))return Response.json({id:'fixture-job',taskId:'provider-job',status:completed?'completed':'running',outputs:completed?['https://example.invalid/result.png']:[]});
 if(path.endsWith('/library/save-url'))return Response.json({url:imageUrl});
 if(path.endsWith('/production'))return Response.json({schemaVersion:1,revision:1,studio:emptyStudio(),assets:[
   {id:'latest',name:'Latest video',kind:'video',role:'video',source:'generated',url:'/library/shot.mp4',tags:[],metadata:{duration:3},createdAt:'2026-01-01T10:00:00Z',generationPrompt:{original:'Long take on a pier'}},
 ]});
 if(path.endsWith('/layers'))return Response.json({doc:null,undo:[],redo:[],pending:null,candidate:null});
 return Response.json({ok:true});
};
const host=document.createElement('div');document.body.append(host);
createRoot(host).render(<App/>);
const wait=async(predicate:()=>unknown,message:string)=>{
 for(let i=0;i<300;i++){if(predicate())return;await new Promise(r=>setTimeout(r,25));}
 throw Error(message);
};
const panel=(name:string)=>host.querySelector<HTMLElement>(`[data-workspace="${name}"]:not([hidden])`);
const prompt=(name:string)=>panel(name)?.querySelector<HTMLTextAreaElement>('textarea[placeholder^="Describe what you"], textarea[aria-label="Edit prompt"], textarea[aria-label="Speech prompt"], textarea[placeholder^="Write what"]');
const navigate=async(name:string)=>{
 const button=Array.from(host.querySelectorAll<HTMLButtonElement>('nav[aria-label="Workspaces"] button')).find(b=>b.textContent?.trim()===name);
 if(!button)throw Error('Missing navigation: '+name);button.click();
 await wait(()=>name==='Home'?host.textContent?.includes('What will you create today?'):panel(name),'Navigation failed: '+name);
};
const type=(field:HTMLTextAreaElement,value:string)=>{
 Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!.call(field,value);
 field.dispatchEvent(new Event('input',{bubbles:true}));
};
const check=(condition:unknown,message:string)=>{if(!condition)throw Error(message);};

(async()=>{
 await wait(()=>host.textContent?.includes('Workspace regression'),'Project was not loaded');
 await navigate('Image');await wait(()=>prompt('Image'),'Image prompt missing');
 type(prompt('Image')!,'Image draft — keep this text');
 await navigate('Video');await wait(()=>prompt('Video'),'Video prompt missing');
 type(prompt('Video')!,'Video draft — distinct text');
 const duration=panel('Video')?.querySelector<HTMLInputElement>('input[aria-label="Duration"]');
 if(duration){Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(duration,'8');duration.dispatchEvent(new Event('input',{bubbles:true}));}
 await navigate('Image Editor');await wait(()=>prompt('Image Editor'),'Editor prompt missing');
 type(prompt('Image Editor')!,'Editor draft — keep mask instructions');
 await navigate('Home');
 window.history.back();await wait(()=>panel('Image Editor'),'Browser Back did not return to editor');
 check(prompt('Image Editor')?.value==='Editor draft — keep mask instructions','Editor draft was lost');
 window.history.back();await wait(()=>panel('Video'),'Browser Back did not return to video');
 check(prompt('Video')?.value==='Video draft — distinct text','Video draft was lost');
 if(duration)check(panel('Video')?.querySelector<HTMLInputElement>('input[aria-label="Duration"]')?.value==='8','Video duration was lost');
 window.history.forward();await wait(()=>panel('Image Editor'),'Browser Forward did not restore editor');
 await navigate('Image');
 check(prompt('Image')?.value==='Image draft — keep this text','Image draft was lost');
 const generate=()=>Array.from(panel('Image')!.querySelectorAll<HTMLButtonElement>('button')).find(b=>/Generate$/.test(b.textContent||'')&&!b.disabled);
 await wait(generate,'Generate not enabled');
 generate()!.click();
 await wait(()=>submitted,'Job not submitted');
 check(submitted.input.prompt==='Image draft — keep this text','Wrong generation prompt');
 await navigate('Video');
 releaseSubmission();await new Promise(r=>setTimeout(r,100));
 await navigate('Image');
 await wait(()=>panel('Image')?.textContent?.match(/Queued|Creating your media/),'Pending job was not retained');
 check(prompt('Image')?.value==='Image draft — keep this text','Submitted prompt was lost');
 await navigate('Audio');await wait(()=>prompt('Audio'),'Audio prompt missing');type(prompt('Audio')!,'Speech draft');
 const speechModel=()=>panel('Audio')?.querySelector<HTMLSelectElement>('[aria-label="Speech model"]');
 const expectedSpeechIds=['google/gemini-3-8-flash-tts','elevenlabs/text-to-speech-turbo-2-5','elevenlabs/text-to-dialogue-v3','elevenlabs/text-to-speech-multilingual-v2','elevenlabs/text-to-speech-v4','elevenlabs/text-to-speech-v4-turbo','google/gemini-2-5-pro-tts','google/gemini-3-1-flash-tts','google/gemini-3-8-flash-lite-tts'];
 const speechIds=Array.from(speechModel()!.options).map(o=>o.value);
 check(speechIds.length===expectedSpeechIds.length&&expectedSpeechIds.every(id=>speechIds.includes(id)),'Speech models not visible');
 for(const id of [...speechIds,'elevenlabs/text-to-dialogue-v3']){
   const select=speechModel()!;
   Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value')!.set!.call(select,id);
   select.dispatchEvent(new Event('change',{bubbles:true}));
   await wait(()=>speechModel()?.value===id,'Speech model did not switch to '+id);
   const voices=()=>panel('Audio')?.querySelector<HTMLSelectElement>('[aria-label="Voice"],[aria-label="Speaker 1 voice"]');
   await wait(()=>voices()?.options.length>=4&&!!voices()?.value,'Voice list empty for '+id);
   check(prompt('Audio')?.value==='Speech draft','Model change cleared draft: '+id);
 }
 completed=true;await new Promise(r=>setTimeout(r,3300));
 await navigate('Image');await wait(()=>panel('Image')?.querySelector('img[src^="data:image/png"]'),'Result did not appear in original workspace');
 await navigate('Audio');check(prompt('Audio')?.value==='Speech draft','Audio draft was lost');
 await navigate('Image');Array.from(panel('Image')!.querySelectorAll('button')).find(b=>b.textContent==='New creation')!.click();
 await wait(()=>prompt('Image')?.value==='','Explicit new creation should clear only Image');
 await navigate('Video');check(prompt('Video')?.value==='Video draft — distinct text','New Image reset another workspace');

 await navigate('Home');check(host.textContent?.includes('Create Music'),'Home lacks Music entry');
 await navigate('Music');
 const musicWorkflow=()=>panel('Music')?.querySelector<HTMLSelectElement>('select[aria-label="Generation workflow"]');
 await wait(musicWorkflow,'Music workflow selector missing');
 check(panel('Music')?.textContent?.includes('Music Studio'),'Wrong Music workspace title');
 check(Array.from(musicWorkflow()!.options).map(o=>o.value).sort().join(',')==='score-transcription,text-to-music','Audio or video workflows leaked into Music');
 const chooseMusicWorkflow=async(value:string)=>{
   Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value')!.set!.call(musicWorkflow()!,value);
   musicWorkflow()!.dispatchEvent(new Event('change',{bubbles:true}));
   await wait(()=>musicWorkflow()?.value===value,'Music workflow did not switch');
 };
 await chooseMusicWorkflow('text-to-music');await wait(()=>prompt('Music'),'Song prompt missing');
 type(prompt('Music')!,'Original music draft');
 await navigate('Audio');check(prompt('Audio')?.value==='Speech draft','Music changed Audio draft');
 await navigate('Music');check(prompt('Music')?.value==='Original music draft','Music draft did not persist');
 await chooseMusicWorkflow('score-transcription');await wait(()=>panel('Music')?.querySelector('input[type="file"][aria-label^="Upload Source recording"]'),'Score source audio upload not present');
 check(!prompt('Music'),'Score workflow should not require a text prompt');
 await navigate('Home');check(host.textContent?.includes('Create 3D'),'Home lacks 3D creation entry');
 await navigate('3D');
 const workflowButton=(label:string)=>Array.from(panel('3D')!.querySelectorAll<HTMLButtonElement>('[aria-label="3D workflows"] button')).find(b=>b.textContent===label);
 await wait(()=>workflowButton('Image → 3D'),'3D workflow missing');
 check(panel('3D')?.textContent?.includes('3D workspace'),'Wrong 3D workspace title');
 await wait(()=>panel('3D')?.querySelector('[aria-label="Upload Front view (required)"]'),'Missing required front view input');
 workflowButton('Mesh → Texture')!.click();
 await wait(()=>panel('3D')?.querySelector('[aria-label="Upload Untextured GLB (required)"]'),'Mesh upload input missing');
 check(workflowButton('Mesh → Texture')?.getAttribute('aria-pressed')==='true','Mesh workflow not selected');
 await navigate('Image');
 check(!Array.from(panel('Image')!.querySelectorAll('select[aria-label="Generation workflow"] option')).some(o=>o.textContent?.includes('3D')),'3D options leaked into Image');
 await navigate('3D');check(workflowButton('Mesh → Texture')?.getAttribute('aria-pressed')==='true','3D selection lost on navigation');
 const versionButton=host.querySelector<HTMLButtonElement>('button[aria-label="Application version"]');
 check(versionButton?.textContent==='v'+appVersion,'Missing sidebar app version');
 versionButton!.click();
 const versionPanel=()=>host.querySelector('[aria-label="Settings"] [aria-label="Application version"]');
 await wait(()=>versionPanel()?.textContent?.includes('App and server versions match.'),'Matching version indicator missing');
 check(versionPanel()?.textContent?.includes('App version v'+appVersion),'Settings frontend version missing');
 host.querySelector<HTMLButtonElement>('button[aria-label="Close settings"]')!.click();
 await wait(()=>!versionPanel(),'Settings did not close');
 serverVersion='0.0.0';versionButton!.click();
 await wait(()=>versionPanel()?.textContent?.includes('Version mismatch.'),'Version mismatch warning missing');
 host.querySelector<HTMLButtonElement>('button[aria-label="Close settings"]')!.click();
 await wait(()=>!versionPanel(),'Settings still open');
 const editButton=Array.from(host.querySelectorAll<HTMLButtonElement>('nav[aria-label="Workspaces"] button')).find(b=>b.textContent?.trim()==='Video Editor');
 check(editButton,'Missing video editor navigation');
 editButton!.click();
 const editing=()=>panel('Production')?.querySelector('[aria-label="Video editing workspace"]');
 const preview=()=>editing()?.querySelector<HTMLButtonElement>('button[aria-label="Preview Latest video"]');
 await wait(preview,'Latest generated video missing');
 preview()!.click();
 const savedPrompt=()=>editing()?.querySelector<HTMLTextAreaElement>('[aria-label="Source details"] textarea[readonly]');
 await wait(()=>savedPrompt()?.value==='Long take on a pier','Read-only video prompt missing');
 const originalHash=window.location.hash;
 const press=(target:HTMLElement,key:string,code=key)=>{
   target.focus();
   const e=new KeyboardEvent('keydown',{code,key,bubbles:true,cancelable:true});
   target.dispatchEvent(e);
   return e.defaultPrevented;
 };
 for(const key of ['Backspace','Delete']){
   check(press(savedPrompt()!,key),'Mac Delete in saved prompt was not prevented');
   check(press(preview()!,key),'Delete on a preview button was not prevented');
   check(press(document.body,'Unidentified',key),'Delete code fallback was not prevented');
   const search=editing()!.querySelector<HTMLInputElement>('[aria-label="Search project library"]')!;
   check(!press(search,key),'Text editing was blocked in search');
 }
 // If a child eats the bubbling event after focus leaves the source, the
 // application-level capture guard must still keep WebKit on this page.
 const back=Array.from(editing()!.querySelectorAll('button')).find(b=>b.textContent==='Back to timeline')!;
 back.click();
 await wait(()=>!savedPrompt(),'Source did not close');
 const field=document.createElement('textarea');
 field.readOnly=true;
 field.addEventListener('keydown',e=>e.stopPropagation());
 document.body.append(field);
 check(press(field,'Backspace')&&press(field,'Delete'),'Read-only prompt leaked Delete to WebKit');
 field.readOnly=false;
 check(!press(field,'Backspace'),'Writable prompt cannot delete text');
 field.remove();
 check(!!editing()&&window.location.hash===originalHash&&decodeURIComponent(originalHash)==='#workspace=Video Editor','Delete exited editing');
 document.body.innerText='WORKSPACE_NAV_PASS';
})().catch(e=>document.body.innerText='WORKSPACE_NAV_FAIL '+(e?.stack||e));
