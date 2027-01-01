import {droppedMedia,isMediaDrop} from '../src/lib/mediaPoolImport';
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
const orphan:SharedAsset={...other,id:'orphan',originAssetId:'old-take',name:'Unused take',createdAt:'2026-01-01T00:00:00Z',url:still('#446080')};
const late:ProductionAsset={...base,name:'After refresh',id:'late',url:'/library/last%20shot.jpg',createdAt:'2026-04-03T08:45:00Z'};
const log={id:'log-v',modelName:'Lens',type:'video',timestamp:'2026-04-03T08:30:00Z',completedAt:video.createdAt,status:'success',mediaUrl:video.url} as GenerationLog;
let assets=[base,video,revised],shared=[localMaster,other],attached=0,chosen='',revision=1,blocked=false;
let sharedReads=0,trashRequests=0,targetRevision=1,usageIncomplete=false;
const destination=new Set<string>();
const uploads:string[]=[];
const projects=()=>[{id:'p',name:'Pilot',revision},{id:'remote',name:'Second unit',revision:targetRevision}];
let release:()=>void;
const hold=new Promise<void>(resolve=>{release=resolve;});
const library=()=>({schemaVersion:1,studio:emptyStudio(),assets,revision});
globalThis.fetch=async (input,init)=>{
 const path=String(input);
 if(path==='/api/projects/p/pool/discard')return Response.json({ok:true});
 if(path==='/api/projects/p/pool/import'){
   const body=JSON.parse(String(init?.body));
   if(body.revision!==revision)throw Error('Wrong import revision');
   revision++;
   return Response.json({revision,added:body.items.length,skipped:0});
 }
 if(path==='/api/projects/p/pool/stage'){
   const headers=new Headers(init?.headers);
   const file=init?.body as File;
   if (decodeURIComponent(headers.get('X-File-Name')||'')!==file.name) throw Error('Wrong import revision or filename');
   uploads.push(file.name);
   if(file.name==='bad.png')return Response.json({error:'invalid media'},{status:400});
   if(file.name==='stale.png')return Response.json({error:'revision conflict'},{status:409});
   return Response.json({token:file.name});
 }
 if(path.endsWith('/production'))return Response.json(library());
 if(path==='/api/projects/remote/assets/manager')return Response.json({
   projects:projects(),usageIncomplete,assets:[base,video,revised].filter(a=>destination.has(a.id)).map(a=>({...a,globalAssetId:'s-'+a.id,projectIds:['p','remote'],usedBy:[]})),
 });
 if(path==='/api/projects/p/assets/manager')return Response.json({
   projects:projects(),usageIncomplete,
   assets:assets.map(a=>({...a,globalAssetId:'s-'+a.id,projectIds:destination.has(a.id)?['p','remote']:['p'],usedBy:a.id===base.id?['Timeline or Studio']:[]})),
 });
 if(path==='/api/projects/p/assets/transfer'){
   const body=JSON.parse(String(init?.body));
   if(init?.method!=='POST'||body.targetProjectId!=='remote'||body.revision!==revision||body.targetRevision!==targetRevision)
     throw Error('Wrong transfer project or stale revisions');
   const ids=body.assetIds.slice().sort().join(',');
   if(body.action==='copy'&&ids==='a,b'&&!destination.size){
     destination.add('a');destination.add('b');targetRevision++;
     return Response.json({added:2,removed:0,alreadyPresent:0});
   }
   if(body.action==='move'&&ids==='b'&&destination.has('b')){
     assets=assets.filter(a=>a.id!=='b');revision++;
     return Response.json({added:0,removed:1,alreadyPresent:1});
   }
   throw Error('Unexpected cross-project transfer');
 }
 if(path.endsWith('/api/shared-library')){
   sharedReads++;
   return Response.json({assets:shared,warnings:[],projects:projects(),usageIncomplete,memberships:{
     's-a':destination.has('a')?['p','remote']:['p'],s:['remote'],orphan:[],
   }});
 }
 if(path.endsWith('/history/log-v')){await hold;assets=[...assets,late];return Response.json({ok:true});}
 if(path.endsWith('/assets/attach-shared')){
   attached++;
   if(JSON.parse(String(init?.body)).assetIds[0]!==other.id)throw Error('Wrong shared attachment');
   return Response.json({assets:[...assets,{...other,id:'copy',url:'/library/copy.png'}],attached:{s:'copy'}});
 }
 if(path.endsWith('/pool/trash')){
   trashRequests++;
   const body=JSON.parse(String(init?.body));
   if(body.scope!=='shared'||body.revision!==revision||body.assetIds?.join(',')!==orphan.id)
     throw Error('Incorrect deletion scope, target or revision');
   if(blocked)return Response.json({error:'Used by another generation'},{status:409});
   shared=shared.filter(item=>item.id!==orphan.id);
   return Response.json({...library(),changedLogIds:[],logs:[],removedCount:0,sharedRemovedCount:1});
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
 await wait(()=>cards().length===3,'Picker should open with project assets');
 check(find('This project')?.getAttribute('aria-pressed')==='true'&&!sharedReads,'Picker opened or requested shared library by default');
 await click('All projects');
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
 const previousReads=sharedReads;
 main();
 await wait(()=>cards().length===3&&first()?.includes(video.name),'Main Library should open on project media');
 check(find('This project')?.getAttribute('aria-pressed')==='true'&&sharedReads===previousReads,'Main Library loaded shared catalog without a request');
 const pool=host.querySelector('section[aria-label="Production library"]')!;
 function dropFiles(...names:string[]) {
   const dataTransfer=new DataTransfer();
   for(const name of names)dataTransfer.items.add(new File(['fixture'],name));
   for(const event of ['dragenter','dragover','drop'])check(!pool.dispatchEvent(new DragEvent(event,{bubbles:true,cancelable:true,dataTransfer})),event+' not handled');
 }
 const itemOnly={types:[],files:[],items:[{kind:'file',getAsFile:()=>new File(['clip'],'take.mov')}]} as unknown as DataTransfer;
 check(isMediaDrop(itemOnly)&&droppedMedia(itemOnly)[0]?.name==='take.mov','Item-only drop lost media');
 check(!isMediaDrop(new DataTransfer()),'Non-file drag intercepted');
 dropFiles('หนึ่ง.png','bad.png','two.mov');
 await wait(()=>host.textContent?.includes('Imported 2 / 3')&&host.textContent?.includes('bad.png'),'Partial batch result missing');
 check(uploads.join(',')==='หนึ่ง.png,bad.png,two.mov','Upload skipped or duplicated');
 await click('Dismiss library message');
 dropFiles('stale.png','never.png');
 await wait(()=>host.textContent?.includes('revision conflict'),'Stale batch did not stop');
 check(uploads.length===4&&!uploads.includes('never.png'),'Continued after revision conflict');
 await click('Dismiss library message');
 const manage=host.querySelector<HTMLButtonElement>('[data-testid="library-manage-assets"]')!;
 check(manage,'Missing asset manager entry');
 await click('Select '+base.name);
 await click('Select '+revised.name);
 await wait(()=>manage.textContent?.includes('(2)'),'Library lost bulk selection');
 manage.click();
 await wait(()=>['a','b'].every(id=>host.querySelector('[data-testid="manager-item-'+id+'"]')?.getAttribute('aria-pressed')==='true'),'Library selection did not reach the asset manager');
 check(host.querySelector('[data-testid="manager-item-v"]')?.getAttribute('aria-pressed')==='false','Unselected media entered transfer');
 const control=(key:string)=>host.querySelector<HTMLButtonElement>('[data-testid="manager-'+key+'"]');
 const press=async(key:string)=>{
   await wait(()=>control(key)&&!control(key)!.disabled,'Unavailable asset manager action '+key);
   control(key)!.click();
 };
 for(const action of ['move','remove']){
   await press(action);
   const row=(id:string)=>host.querySelector<HTMLButtonElement>('[data-pool-surface="exchange-review"] [data-pool-item="'+id+'"] [data-pool-name]');
   await wait(()=>control('confirm')&&row('a')&&row('b'),'Missing mixed selection review');
   check(row('a')?.disabled&&row('a')?.getAttribute('aria-pressed')==='false','Allowed changing an in-use timeline asset');
   check(row('b')?.getAttribute('aria-pressed')==='true'&&control('confirm')?.textContent?.includes('(1)'),'Wrong move/remove count');
   check(!destination.size&&assets.length===3,'Mixed selection acted before confirmation');
   await press('cancel');
   await wait(()=>control('item-a')&&!control('item-a')?.disabled,'Missing manager after cancelling mixed review');
 }
 await press('preview-a');
 await wait(()=>host.querySelector('[aria-label="Asset details"]'),'Manager preview did not open');
 await click('Close asset details');
 await wait(()=>!host.querySelector('[aria-label="Asset details"]'),'Preview remained open');
 await press('copy');
 await wait(()=>control('confirm'),'Copy review did not open');
 check(destination.size===0,'Copy acted before confirmation');
 await press('confirm');
 await wait(()=>destination.size===2&&control('item-b')?.getAttribute('aria-pressed')==='false','Copy did not add both entries to destination');
 check(assets.length===3,'Copy removed source media');
 await press('unused');
 await wait(()=>!control('item-a')&&control('item-b'),'Unused filter included a timeline asset');
 await press('unused');
 await wait(()=>control('item-a'),'Unable to restore in-use media');
 usageIncomplete=true;
 notifyLibraryChanged('p');
 await wait(()=>control('unused')?.disabled&&control('item-v')&&host.textContent?.includes('Usage check incomplete'),'Missing incomplete usage notice');
 await press('item-v');
 await wait(()=>control('copy')&&!control('copy')?.disabled,'Healthy media cannot be copied during an incomplete scan');
 check(control('move')?.disabled&&control('remove')?.disabled,'Incomplete scan allowed a destructive action');
 await press('item-v');
 usageIncomplete=false;
 notifyLibraryChanged('p');
 await wait(()=>control('item-b')&&!control('unused')?.disabled,'Failed to clear warning after recovery');
 await press('item-b');
 await press('move');
 await wait(()=>control('confirm'),'Move review did not open');
 check(assets.length===3,'Move acted before confirmation');
 await press('confirm');
 await wait(()=>assets.length===2&&control('item-a')&&!control('item-b'),'Move did not remove just the chosen source item');
 check(destination.size===2,'Move to an existing membership duplicated media');
 await press('close');
 await wait(()=>!host.querySelector('[data-testid="asset-manager"]')&&cards().length===2,'Source library remained stale after move');
 shared.push(orphan);
 usageIncomplete=true;
 await click('All projects');
 await wait(()=>cards().length===3&&first()?.includes(other.name),'Shared list unsorted');
 const cleanupButton=()=>host.querySelector<HTMLButtonElement>('[data-testid="shared-cleanup-scan-btn"]');
 check(cleanupButton()?.disabled&&!find('Move to Trash',cards()[0])&&!host.querySelector('option[value=":unassigned"]'),
   'Incomplete index showed destructive controls or unassigned files');
 usageIncomplete=false;
 notifyLibraryChanged('p');
 await wait(()=>cleanupButton()&&!cleanupButton()!.disabled&&find('Move to Trash',cards()[0]),'Shared library did not recover');
 await click('Select '+orphan.name);
 await click('Select '+other.name);
 type('Search shared assets',other.name);
 await wait(()=>cards().length===1&&find('Add to project (1)'),'Filtered-out media still selected');
 type('Search shared assets','');
 await wait(()=>cards().length===3&&find('Add to project (1)'),'Hidden selection returned when search cleared');
 await click('Clear');
 const sourceFilter=host.querySelector<HTMLSelectElement>('select[aria-label="Filter source project"]')!;
 sourceFilter.value='remote';sourceFilter.dispatchEvent(new Event('change',{bubbles:true}));
 await wait(()=>cards().length===2&&cards().some(a=>a.textContent?.includes(base.name)),'Filter used origin instead of current memberships');
 sourceFilter.value=':unassigned';sourceFilter.dispatchEvent(new Event('change',{bubbles:true}));
 await wait(()=>cards().length===1&&first()?.includes(orphan.name),'No project filter included members');
 await click('This project');
 await wait(()=>cards().length===2&&first()?.includes(video.name),'Project used start time instead of completion');
 type('Search production library','white boat');
 await wait(()=>cards().length===2,'Submitted prompt search missing');
 await click('All projects');
 await wait(()=>cards().length===3,'Shared did not reopen');
 type('Search shared assets','เรือสีขาว');
 await wait(()=>cards().length===1&&first()?.includes(base.name),'Shared prompt search missing');
 await click('Move to Trash',cards()[0]);
 await wait(()=>host.textContent?.includes('Media is still in a project. Remove it from all projects first.'),'Project membership did not block deletion');
 check(!document.querySelector('dialog[open]')&&!trashRequests,'In-project master reached a delete confirmation or API call');
 await click('Dismiss library message');
 type('Search shared assets',orphan.name);
 await wait(()=>cards().length===1&&first()?.includes(orphan.name),'Unassigned media unavailable');
 const trash=async()=>{
   await click('Move to Trash',cards()[0]);
   const confirmation=()=>document.querySelector<HTMLDialogElement>('dialog[open]')!;
   await wait(confirmation,'No trash confirmation');
   check(!confirmation().querySelector('select'),'Deletion must not offer a combined project and shared scope');
   await click('Move to Trash',confirmation());
 };
 blocked=true;
 await trash();
 await wait(()=>host.textContent?.includes('Used by another generation'),'Blocked deletion was not explained');
 check(assets.length===2&&shared.length===3,'Blocked deletion changed a catalog');
 blocked=false;await trash();
 await wait(()=>cards().length===0&&shared.length===2,'Unassigned master was not deleted');
 check(assets.length===2&&assets.includes(base)&&assets.includes(video)&&trashRequests===2,'Deleting unused media touched project assets');
 await click('This project');
 await wait(()=>cards().length===2&&cards().some(a=>a.textContent?.includes(base.name)),'Project lost a protected master');
 notifyLibraryChanged('p');
 await new Promise(r=>setTimeout(r,100));
 check(cards().length===2&&cards().every(a=>!a.textContent?.includes(revised.name)),'Moved entry returned on refresh');
 // A scope switch keeps local stills and captured frames in selection order.
 let picked:string[]=[];
 const many=(projectId:string)=>root.render(<MediaSourcePicker projectId={projectId} title="Pick multiple" multiple onChoose={()=>{}} onChooseMany={urls=>{picked=urls;}} onClose={()=>{}}/>);
 many('p');
 await wait(()=>cards().length===2&&host.querySelector('dialog[aria-label="Pick multiple"]'),'Missing multi-select picker');
 await click('Pick frame from '+video.name);
 await click('Use this frame');
 await wait(()=>find('Add 1 selected'),'Missing captured frame');
 await click('Use image '+base.name);
 await wait(()=>find('Add 2 selected'),'Missing local still');
 await click('All projects');
 await wait(()=>cards().length===3&&find('Add 2 selected'),'Opening shared catalog lost local selections');
 await click('Use image '+other.name);
 await wait(()=>find('Add 3 selected'),'Missing shared selection');
 await click('This project');
 await wait(()=>cards().length===2&&find('Add 2 selected')&&find('Use image '+base.name)?.getAttribute('aria-pressed')==='true',
   'This project must retain its captured frame and still, and clear the shared still');
 await click('Add 2 selected');
 await wait(()=>picked.length===2&&picked[0].startsWith('data:image/png')&&picked[1]===base.url,'Captured frame or local still out of order');
 await click('Clear selection');

 // The same video bytes can be present in two projects with different asset IDs.
 const sharedClip:SharedAsset={...other,id:'shared-video',originAssetId:'take',name:'Shared take',kind:'video',url:video.url};
 shared.push(sharedClip);
 await click('All projects');
 await click('Pick frame from '+sharedClip.name);
 await click('Use this frame');
 await wait(()=>find('Add 1 selected'),'Missing shared frame');
 await click('This project');
 await wait(()=>cards().length===2&&host.textContent?.includes('Add 0 selected'),'Shared frame leaked into local scope');
 await click('All projects');
 await wait(()=>cards().length===4,'Shared picker failed to reopen');
 await click('Pick frame from '+video.name);
 await click('Use this frame');
 await wait(()=>find('Add 1 selected'),'Cannot capture local video from All projects');
 await click('Use image '+other.name);
 await wait(()=>find('Add 2 selected'),'Missing mixed selection');
 const beforeSwitch=sharedReads;
 many('q');
 await wait(()=>cards().length===2&&find('This project')?.getAttribute('aria-pressed')==='true','Project switch did not reset picker scope');
 check(host.textContent?.includes('Add 0 selected')&&sharedReads===beforeSwitch&&attached===1,'Switching projects reused selected media');
 root.unmount();document.body.innerText='LIBRARY_UI_PASS';
}
exercise().catch(e=>{document.body.innerText='LIBRARY_UI_FAIL '+e+' '+e?.stack;});
