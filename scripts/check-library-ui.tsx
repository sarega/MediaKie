import React from 'react';
import {createRoot} from 'react-dom/client';
import {MediaSourcePicker} from '../src/components/MediaSourcePicker';
import {ProductionLibrary} from '../src/components/ProductionLibrary';
import {emptyStudio,type ProductionAsset,type SharedAsset} from '../src/models/assets';
import {notifyLibraryChanged} from '../src/lib/libraryEvents';
import {createHistoryApi} from '../src/lib/historyApi';
import type {GenerationLog} from '../src/types';

declare const SEQUENCE_PREVIEW_URL:string;
const host=document.createElement('div');
host.className='p-3 bg-neutral-950 text-white';
document.body.replaceChildren(host);
const root=createRoot(host);
function still(color:string,x=404) {
 const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 450" width="800" height="450"><rect width="800" height="450" fill="'+color+'"/><circle cx="'+x+'" cy="184" r="80" fill="#f7d8a3"/><path d="M0 328l180-120 217 90 227-123 176 75v200H0" fill="#273a55"/><path d="M0 324h800v126H0" fill="#446080"/><path d="M400 326l59 124H332z" fill="#d5b293"/></svg>';
 return 'data:image/svg+xml,'+encodeURIComponent(svg);
}
const base:ProductionAsset={id:'a',url:still('#d78655'),name:'Pier · grade 01',source:'generated',role:'location',kind:'image',
 tags:['warm'],metadata:{width:800,height:450},modelName:'Lens',generationLogId:'log-a',
 generationPrompt:{original:'เรือสีขาวในตอนเย็น',submitted:'White boat at sunset'},createdAt:'2026-04-03T15:41:00+07:00'};
const revised:ProductionAsset={...base,id:'b',generationLogId:'log-b',url:still('#d78655',438),name:'Pier · grade 02',createdAt:'2026-04-03T08:42:00Z'};
const video:ProductionAsset={...base,id:'v',generationLogId:'log-v',name:'Long take',kind:'video',createdAt:'2026-04-03T08:44:00Z',url:SEQUENCE_PREVIEW_URL,metadata:{duration:5}};
const other:SharedAsset={...base,id:'s',name:'Sky study',originProjectId:'remote',originProjectName:'Second unit',originAssetId:'sky',available:true,
 createdAt:'2026-04-03T08:43:00Z',url:still('#676d9f'),generationPrompt:{original:'Soft light at dawn'}};
const localMaster:SharedAsset={...base,id:'s-a',originAssetId:base.id,originProjectId:'p',originProjectName:'Pilot',available:true};
const late:ProductionAsset={...base,name:'After refresh',id:'late',url:'/library/last%20shot.jpg',createdAt:'2026-04-03T08:45:00Z'};
const log={id:'log-v',modelName:'Lens',type:'video',timestamp:'2026-04-03T08:30:00Z',completedAt:video.createdAt,status:'success',mediaUrl:video.url} as GenerationLog;
let assets=[base,video,revised],shared=[localMaster,other],attached=0,chosen='',revision=1,blocked=false;
let release:()=>void;
const hold=new Promise<void>(resolve=>{release=resolve;});
const library=()=>({schemaVersion:1,studio:emptyStudio(),assets,revision});
globalThis.fetch=async (input,init)=>{
 const path=String(input);
 if(path.endsWith('/production'))return Response.json(library());
 if(path.endsWith('/api/shared-library'))return Response.json({assets:shared,warnings:[]});
 if(path.endsWith('/history/log-v')){await hold;assets=[...assets,late];return Response.json({ok:true});}
 if(path.endsWith('/assets/attach-shared')){
   attached++;
   if(JSON.parse(String(init?.body)).assetIds[0]!==other.id)throw Error('Wrong shared attachment');
   return Response.json({assets:[...assets,{...other,id:'copy',url:'/library/copy.png'}],attached:{s:'copy'}});
 }
 if(path.endsWith('/assets/trash')){
   if(blocked)return Response.json({error:'Used by another generation'},{status:409});
   const body=JSON.parse(String(init?.body));
   if(body.scope!=='both'||body.revision!==revision)throw Error('Incorrect deletion scope or revision');
   const id=body.sharedAssetIds?.[0];
   if(id!==localMaster.id)throw Error('Wrong delete target');
   if(body.scope!=='shared')assets=assets.filter(item=>item.id!==base.id);
   shared=shared.filter(item=>item.id!==id);
   revision++;
   return Response.json({...library(),changedLogIds:[],logs:[],removedCount:1,sharedRemovedCount:1});
 }
 return Response.json({error:'Unexpected request'},{status:404});
};
const picker=()=>root.render(<MediaSourcePicker projectId="p" title="First frame · Library" onChoose={url=>{chosen=url;}} onClose={()=>{}}/>);
const main=()=>root.render(<ProductionLibrary projectId="p" logs={[log]} onUse={()=>{}} onHistoryChanged={()=>{}}/>);
const find=(name:string,scope:ParentNode=document)=>Array.from(scope.querySelectorAll<HTMLButtonElement>('button')).find(b=>!b.disabled&&(b.getAttribute('aria-label')===name||b.textContent?.trim()===name));
const wait=async(test:()=>unknown,reason:string)=>{
 for(let i=0;i<160;i++){if(test())return;await new Promise(r=>setTimeout(r,25));}
 throw Error(reason);
};
const click=async(name:string,scope:ParentNode=document)=>{await wait(()=>find(name,scope),'Missing '+name);find(name,scope)!.click();};
const check=(test:unknown,reason:string)=>{if(!test)throw Error(reason);};
const type=(name:string,value:string)=>{
 const el=document.querySelector<HTMLInputElement>('input[aria-label="'+name+'"]')!;
 Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(el,value);
 el.dispatchEvent(new Event('input',{bubbles:true}));
};
const cards=()=>[...host.querySelectorAll('article')];
const first=()=>cards()[0]?.textContent;
async function exercise(){
 picker();
 await wait(()=>cards().length===4,'Merged library or duplicate filtering failed');
 check(first()?.includes(video.name)&&cards()[1].textContent?.includes(other.name),'Mixed newest order incorrect');
 check(!attached&&!chosen,'Viewing triggered attachment');
 await click('Images');
 await wait(()=>cards().length===3,'Video not filtered');
 await click('This project');
 await wait(()=>cards().length===2&&first()?.includes(revised.name),'Dates sorted as strings');
 await click('Preview '+revised.name);
 await click('200%');
 document.activeElement!.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true}));
 const detail=()=>document.querySelector<HTMLElement>('[aria-label="Asset details"]');
 await wait(()=>detail()?.querySelector<HTMLImageElement>('img')?.src===base.url,'Next did not load the original image');
 check(detail()?.querySelector<HTMLImageElement>('img')?.style.transform.includes('scale(2)'),'Changing image reset comparison zoom');
 check(!chosen&&!attached,'Preview selected a frame');
 await click('Close asset details');
 await click('All projects');
 type('Search source library','เรือสีขาว');
 await wait(()=>cards().length===2,'Thai prompt search');
 type('Search source library','second unit');
 await wait(()=>cards().length===1&&first()?.includes(other.name),'Project name search');
 await click('Preview '+other.name);
 await wait(()=>detail(),'Shared preview unavailable');
 check(!attached,'Previewing a shared photo copied it into the project');
 await click('Use image',detail()!);
 await wait(()=>chosen==='/library/copy.png'&&attached===1,'Use must resolve exactly one local copy');
 await click('Close asset details');
 const saving=createHistoryApi().saveLog('p',log);
 check(!host.textContent?.includes(late.name),'Uncommitted item appeared');
 release!();await saving;
 type('Search source library','last shot.jpg');
 await wait(()=>cards().length===1&&first()?.includes(late.name),'Picker ignored post-save refresh or decoded filename');
 type('Search source library','');
 await click('Videos');
 await wait(()=>cards().length===1&&first()?.includes(video.name),'Videos filter');
 await click('Preview '+video.name);
 const player=()=>detail()?.querySelector<HTMLVideoElement>('video');
 await wait(()=>player()&&player()!.readyState>=2,'No video in expanded preview');
 player()!.currentTime=2.5;
 await wait(()=>!player()!.seeking&&player()!.currentTime>2.49,'Preview seek failed');
 await click('Pick a video frame',detail()!);
 await wait(()=>Number(document.querySelector<HTMLInputElement>('input[aria-label="Frame time"]')?.value)>2.49,'Preview seek lost on entering frame grabber');
 await click('← Library');
 await click('Pick frame from '+video.name);
 await click('End of clip');
 await wait(()=>Number(document.querySelector<HTMLInputElement>('input[aria-label="Frame time"]')?.value)>4.9,'Frame grabber did not seek');
 await click('Use this frame');
 await wait(()=>chosen.startsWith('data:image/png'),'Frame capture failed');
 assets=assets.filter(a=>a.id!==late.id);
 main();
 await wait(()=>cards().length===2&&first()?.includes(other.name),'Shared list unsorted');
 await click('This project');
 await wait(()=>cards().length===3&&first()?.includes(video.name),'Project used start time instead of completion');
 type('Search production library','white boat');
 await wait(()=>cards().length===3,'Submitted prompt search missing');
 await click('All projects');
 await wait(()=>cards().length===2,'Shared did not reopen');
 type('Search shared assets','เรือสีขาว');
 await wait(()=>cards().length===1&&first()?.includes(base.name),'Shared prompt search missing');
 blocked=true;
 const trash=async()=>{
   await click('Delete',cards()[0]);
   const confirmation=()=>document.querySelector<HTMLDialogElement>('dialog[open]')!;
   await wait(confirmation,'No trash confirmation');
   check(confirmation().querySelector('select')?.value==='both','Default scope must cover both locations');
   await click('Delete',confirmation());
 };
 await trash();
 await wait(()=>host.textContent?.includes('Used by another generation'),'Blocked deletion was not explained');
 check(assets.length===3&&shared.length===2,'Blocked deletion changed a catalog');
 blocked=false;await trash();
 await wait(()=>cards().length===0&&shared.length===1&&assets.length===2,'Trash did not clear both views');
 await wait(()=>host.querySelector('[role="status"]')?.textContent?.includes('Shared Library (1)'),'Both deletion locations must be visible in the confirmation');
 await click('Dismiss library message');
 await click('This project');
 await wait(()=>cards().length===2&&cards().every(a=>!a.textContent?.includes(base.name)),'Project retained deleted master');
 notifyLibraryChanged('p');
 await new Promise(r=>setTimeout(r,100));
 check(cards().length===2,'Deleted entry returned on refresh');
 root.unmount();document.body.innerText='LIBRARY_UI_PASS';
}
exercise().catch(e=>{document.body.innerText='LIBRARY_UI_FAIL '+e+' '+e?.stack;});
