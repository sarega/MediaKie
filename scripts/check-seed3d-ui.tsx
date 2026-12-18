import React from 'react';
import {createRoot} from 'react-dom/client';
import App from '../src/App';
import {rememberSelection,modelKey} from '../src/models/preferences';
import {MODEL_REGISTRY} from '../src/models/registry';
import {seed3dImageId} from '../src/models/dec17';
const project='seed3d-regression';
const model=MODEL_REGISTRY.find(m=>m.id===seed3dImageId)!;
localStorage.setItem('kie_current_project_id',project);
rememberSelection(localStorage,project,'3d',{modelKey:modelKey(model),workflow:'image-to-3d'});
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a3ZkAAAAASUVORK5CYII=';
const nativeFetch=globalThis.fetch;
const reference='/projects/'+project+'/library/reference.png';
const output='/projects/'+project+'/library/seed3d-fixture.zip';
const history=new Map<string,any>();
let uploaded=0,submitted:any,previewed=0,failUpload=false,submissions=0;
const triangle=new Float32Array([-1,0,0,1,0,0,0,1,0]);
const gltf={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],meshes:[{primitives:[{attributes:{POSITION:0},material:0}]}],materials:[{doubleSided:true,pbrMetallicRoughness:{baseColorFactor:[.7,.2,.8,1],metallicFactor:0,roughnessFactor:.7}}],accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3',min:[-1,0,0],max:[1,1,0]}],bufferViews:[{buffer:0,byteLength:triangle.byteLength}],buffers:[{byteLength:triangle.byteLength}]};
const json=new TextEncoder().encode(JSON.stringify(gltf)),padding=(4-json.length%4)%4;
const glb=new Uint8Array(28+json.length+padding+triangle.byteLength),view=new DataView(glb.buffer);
view.setUint32(0,0x46546c67,true);view.setUint32(4,2,true);view.setUint32(8,glb.length,true);view.setUint32(12,json.length+padding,true);view.setUint32(16,0x4e4f534a,true);glb.set(json,20);glb.fill(32,20+json.length,20+json.length+padding);const offset=20+json.length+padding;view.setUint32(offset,triangle.byteLength,true);view.setUint32(offset+4,0x004e4942,true);glb.set(new Uint8Array(triangle.buffer),offset+8);
globalThis.fetch=async(url,init)=>{
 const path=String(url);
 if(path.startsWith('blob:')||path.startsWith('data:'))return nativeFetch(url,init);
 if(path===reference)return nativeFetch(png);
 if(path.endsWith('/api/projects'))return Response.json({projects:[{id:project,name:'Seed3D regression',updatedAt:new Date().toISOString()}],defaultProjectId:project});
 if(path.endsWith('/history'))return Response.json({logs:[...history.values()]});
 if(path.includes('/history/')&&init?.method==='PUT'){const log=JSON.parse(String(init.body)).log;history.set(log.id,log);return Response.json({ok:true});}
 if(path.endsWith('/generation-reference')){
   if(!(init?.body instanceof Blob)||init.body.type!=='image/png')throw Error('Missing PNG upload');
   return Response.json({url:reference});
 }
 if(path.endsWith('/uploads/seed3d/image')){uploaded++;if(failUpload)return Response.json({error:'Mock upload failure'},{status:502});if(!(init?.body instanceof Blob))throw Error('Seed3D requires binary upload');return Response.json({url:'https://example.invalid/front.png'});}
 if(path.endsWith('/api/model-manager'))return Response.json({disabledIds:[]});
 if(path.endsWith('/api/providers'))return Response.json({providers:[{id:'kie',configured:true}],policy:'auto',priority:['kie'],limits:{kie:3,higgsfield:2},maxConcurrent:3,spendCap:null});
 if(path.includes('/catalog-updates'))return Response.json({models:[],supportedIds:[]});
 if(path.includes('/chat/credit'))return Response.json({code:200,data:10000});
 if(path.endsWith('/generation/estimate'))return Response.json({provider:'kie',cost:{usd:.4536,credits:90.72,source:'Mock'}});
 if(path.endsWith('/generation/jobs')){
  if(init?.method==='POST'){submissions++;submitted=JSON.parse(String(init.body));if(!history.has(submitted.historyId))throw Error('Attempt must be saved before submission');return Response.json({id:'fixture-job',logicalModel:model.logicalId,provider:'kie',status:'queued',estimatedCost:{usd:.4536,credits:90.72}});}
  return Response.json({jobs:[]});
 }
 if(path.endsWith('/generation/jobs/fixture-job'))return Response.json({id:'fixture-job',taskId:'fixture-provider-id',status:'completed',outputs:[output],finalCost:{usd:.4536,credits:90.72}});
 if(path.endsWith('/library/save-url'))return Response.json({url:output});
 if(path.startsWith('/api/seed3d/preview?')){previewed++;return new Response(glb,{headers:{'Content-Type':'model/gltf-binary'}});}
 if(path.endsWith('/production'))return Response.json({assets:[],revision:'initial'});
 if(path.endsWith('/layers'))return Response.json({doc:null,undo:[],redo:[],pending:null,candidate:null});
 return Response.json({ok:true});
};
const host=document.createElement('div');document.body.append(host);createRoot(host).render(<App/>);
const wait=async(predicate:()=>unknown,message:string)=>{for(let i=0;i<450;i++){if(predicate())return;await new Promise(r=>setTimeout(r,25));}throw Error(message);};
const panel=()=>host.querySelector('[data-workspace="3D"]:not([hidden])');
const check=(value:unknown,message:string)=>{if(!value)throw Error(message);};
(async()=>{
 await wait(()=>host.textContent?.includes('Seed3D regression'),'Project not loaded');
 Array.from(host.querySelectorAll<HTMLButtonElement>('nav[aria-label="Workspaces"] button')).find(b=>b.textContent?.trim()==='3D')!.click();
 await wait(()=>panel()?.querySelector('input[aria-label="Upload Front view (required)"]'),'3D front upload missing');
 const file=panel()!.querySelector<HTMLInputElement>('input[aria-label="Upload Front view (required)"]')!;
 const data=new DataTransfer();data.items.add(new File([await (await nativeFetch(png)).blob()],'front.png',{type:'image/png'}));file.files=data.files;file.dispatchEvent(new Event('change',{bubbles:true}));
 const generate=()=>Array.from(panel()!.querySelectorAll<HTMLButtonElement>('button')).find(b=>b.textContent?.includes('Generate 3D')&&!b.disabled);
 await wait(generate,'Generate 3D never enabled');generate()!.click();
 await wait(()=>submitted,'No 3D job submitted: '+panel()?.textContent?.slice(-400));
 check(uploaded===1,'Front photo should be uploaded once');
 check(submitted.input.front_image_url==='https://example.invalid/front.png','Wrong front image wire URL');
 check(submitted.sourceMediaUrls.includes(reference),'Archived source was not retained');
 await wait(()=>Array.from(history.values()).some(log=>log.status==='success'&&log.mediaUrl===output),'Result not persisted');
 await wait(()=>previewed>0&&panel()?.querySelector('[data-testid="seed3d-result"]'),'3D preview not loaded');
 await wait(()=>panel()?.querySelector('a[href*="download=1"]')||panel()?.querySelector('[data-testid="seed3d-result"] [role="status"]')?.textContent?.includes('WebGL'),'Viewer did not resolve');
 check(panel()?.querySelector('a[href*="filename=seed3d-model.zip"]'),'ZIP download missing');
 check(panel()?.querySelector('a[href*="download=1"]'),'Interactive GLB preview or GLB download failed: '+panel()?.querySelector('[data-testid="seed3d-result"]')?.textContent);
 Array.from(host.querySelectorAll<HTMLButtonElement>('button')).find(b=>b.textContent?.trim()==='Activity')!.click();
 await wait(()=>Array.from(host.querySelectorAll('[aria-label]')).some(e=>e.getAttribute('aria-label')==='Select Seed3D 3.0 Image to 3D history item'),'Seed3D missing from Activity');
 check(host.textContent?.includes('fixture-provider-id'),'Provider task ID missing');
 host.querySelector<HTMLButtonElement>('button[aria-label="Close activity drawer"]')!.click();
 Array.from(panel()!.querySelectorAll<HTMLButtonElement>('button')).find(b=>b.textContent?.trim()==='New creation')!.click();
 await wait(()=>panel()?.querySelector('input[aria-label="Upload Front view (required)"]'),'New draft missing');
 const next=panel()!.querySelector<HTMLInputElement>('input[aria-label="Upload Front view (required)"]')!;
 const other=new DataTransfer();other.items.add(new File([await (await nativeFetch(png)).blob()],'retry.png',{type:'image/png'}));next.files=other.files;next.dispatchEvent(new Event('change',{bubbles:true}));
 failUpload=true;await wait(generate,'New Generate 3D missing');generate()!.click();
 await wait(()=>Array.from(history.values()).some(log=>log.status==='failed'&&log.error==='Mock upload failure'),'Upload error not saved to history');
 check(submissions===1,'Failed upload must not submit a paid job');
 document.body.innerText='SEED3D_UI_PASS';
})().catch(e=>document.body.innerText='SEED3D_UI_FAIL '+(e?.stack||e));
