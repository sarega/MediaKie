import {AgentContext,type AgentTools} from '../src/components/agent/agentBridge';
import React from 'react';
import {createRoot} from 'react-dom/client';
import {ProductionLibrary} from '../src/components/ProductionLibrary';
import {PoolImportReview} from '../src/components/pool/PoolImport';
import type {PoolInput} from '../src/lib/mediaPoolImport';
import {emptyStudio,type ProductionAsset} from '../src/models/assets';
import {filterPool,indexAsset,initialPoolView} from '../src/models/mediaPoolView';
import {readMediaDrop} from '../src/lib/mediaPoolImport';
import {clearPoolImport,importPoolFiles,retryPoolImport} from '../src/lib/mediaPoolQueue';
import {notifyLibraryChanged} from '../src/lib/libraryEvents';

const host=document.createElement('div');
host.className='p-2 bg-neutral-950 text-white';
document.body.replaceChildren(host);
const root=createRoot(host);
const tools=new Map<symbol,AgentTools>();
const bridge={set:(slot:symbol,item?:AgentTools)=>item?tools.set(slot,item):tools.delete(slot)};
const agent=()=>[...tools.values()][0]?.actions;
const manager=(name:string)=>host.querySelector<HTMLButtonElement>('[data-testid="manager-'+name+'"]');
const transfers:any[]=[];
const imported:any[]=[];
const trashed:{assetIds:string[]}[]=[];
const actions:any[]=[];
const linked={id:'ssd',version:'first',count:2,binId:'',name:'Card 1'};
let linkedFolders:any[]=[];

const url='data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 25"%3E%3Crect width="30" height="25" fill="purple"/%3E%3C/svg%3E';
const media=(i:number):ProductionAsset=>({
  id:'clip'+i,name:'Clip '+i,kind:(['image','archive','audio','video'] as const)[i%4],
  source:'imported',role:'other',tags:['Day '+(i%4)],url,metadata:{bytes:i%3?i*1024:undefined},
  originalFilename:'recording'+i+'.mp4',binId:'bin'+(i%2),createdAt:new Date(1700000000000-i*1000).toISOString(),
  generationPrompt:i%2?{original:'เรือที่ริมทะเล '+i,submitted:'Boat with sky '+i,direction:'High angle'}:undefined,
});
const bins=[0,1].map(i=>({id:'bin'+i,name:'Roll '+i,createdAt:new Date(1700000000000+i*1000).toISOString(),parentId:''}));
let assets:ProductionAsset[]=[];
let rev=1;
const batches:number[]=[];
const projects=()=>[{name:'Test',id:'p',revision:rev},{name:'Second',id:'q',revision:1}];
globalThis.fetch=async(input,init)=>{
  const path=String(input);
  if(path.endsWith('/pool/trash')){
    trashed.push(JSON.parse(String(init?.body)));
    return Response.json({removed:3,revision:++rev});
  }
  if(path.endsWith('/production'))return Response.json({schemaVersion:1,assets,bins,linkedFolders,revision:path.includes('/q/')?21:rev,studio:emptyStudio()});
  if(path.endsWith('/pool/stage')){
    imported.push({path,body:init?.body});
    return Response.json({token:'abc'});
  }
  if(path.endsWith('/pool/import')){
    const body=JSON.parse(String(init?.body));
    imported.push({path,body});
    return Response.json({revision:22,added:1,skipped:0});
  }
  if(path.endsWith('/pool/links')){
    const body=JSON.parse(String(init?.body));actions.push(body);
    if(body.action==='link')linkedFolders=[linked];
    if(body.action==='disconnect')linkedFolders=[];
    return Response.json({revision:++rev,link:linkedFolders[0],imported:1,skipped:0});
  }
  if(path.endsWith('/pool/links/ssd')){
    return Response.json({link:linked,clips:[0,1].map(i=>({...media(i),relative:['Side A','take '+i],state:i?'offline':'linked'})),
      folders:[['Side A']],skipped:0,offline:false});
  }
  if(path.endsWith('/manager')){
    const other=path.includes('/q/');
    return Response.json({assets:(other?assets.slice(0,3):assets).map((a,i)=>({...a,globalAssetId:other&&i===1?'unique-right':'master'+i,
      projectIds:i<3?['p','q']:['p'],usedBy:i%4?[]:['Shooting']})),projects:projects(),usageIncomplete:false,bins});
  }
  if(path.endsWith('/transfer')){
    const body=JSON.parse(String(init?.body));transfers.push({path,body});
    return Response.json({revision:1,targetRevision:rev,added:1,removed:0,alreadyPresent:body.assetIds.length-1});
  }
  if(path.endsWith('/api/shared-library'))return Response.json({
    memberships:{clip0:['p','q']},
    locations:{clip0:[{projectId:'p',assetId:'a0',name:'Alias Test',path:'Roll 1'},{projectId:'q',assetId:'q0',name:'Alias Second',path:'Roll 2'}]},assets:assets.slice(0,1200).map(a=>({...a,available:true,originProjectName:'Second',originProjectId:'q',originAssetId:a.id})),projects:projects()});
  if(path.endsWith('/attach-shared')){
    const body=JSON.parse(String(init?.body));
    check(body.revision===rev,'stale revision used for attachment');
    batches.push(body.assetIds.length);
    return Response.json({schemaVersion:1,assets:[],revision:++rev});
  }
  throw Error('unexpected endpoint '+path);
};
const delay=()=>new Promise<void>(r=>requestAnimationFrame(()=>r()));
const check=(ok:unknown,message:string)=>{if(!ok)throw Error(message);};
const wait=async(test:()=>unknown,message:string)=>{
  for(let i=0;i<140;i++){if(test())return;await delay();}
  throw Error(message+' · '+host.innerText.slice(440,1160));
};
const surface=()=>host.querySelector<HTMLElement>('[data-pool-surface]')!;
const item=(index:number)=>host.querySelector<HTMLElement>('[data-pool-item="clip'+index+'"]');
const button=(label:string)=>Array.from(host.querySelectorAll<HTMLButtonElement>('button')).find(b=>b.getAttribute('aria-label')===label||b.textContent?.trim()===label);
const press=async(label:string)=>{await wait(()=>button(label)&&!button(label)!.disabled,'missing '+label);button(label)!.click();await delay();};
function change(label:string,value:string){
  const el=host.querySelector<HTMLInputElement|HTMLSelectElement>('[aria-label="'+label+'"]')!;
  check(el,'missing input '+label);
  const input=el instanceof HTMLInputElement;
  Object.getOwnPropertyDescriptor(input?HTMLInputElement.prototype:HTMLSelectElement.prototype,'value')!.set!.call(el,value);
  el.dispatchEvent(new Event(input?'input':'change',{bubbles:true}));
}
const pick=(i:number,mode:MouseEventInit={})=>item(i)!.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,detail:1,...mode}));
const selected=(n:number)=>!!button(n?'Manage assets ('+n+')':'Manage assets');
const key=(key:string,init:KeyboardEventInit={})=>surface().dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true,...init}));
const search='Search production library';
const results:any[]=[];
async function folder(){
  const file=(name:string)=>({isFile:true,name,file:(send:(f:File)=>void)=>send(new File(['a'],name))});
  const directory=(name:string,pages:unknown[][])=>({name,isDirectory:true,createReader:()=>({readEntries:(send:(items:unknown[])=>void)=>send(pages.shift()||[])})});
  const sample=directory('Rushes',[[...Array.from({length:100},(_,i)=>file(i+'.png'))],[file('100.png'),directory('Empty',[]),directory('Day 1',[[file('เรือ.png')]])]]);
  const input=await readMediaDrop({items:[{kind:'file',webkitGetAsEntry:()=>sample,getAsFile:()=>null}]} as any);
  check(input.files.length===102&&input.folders.length===3&&input.files.at(-1)?.path.join('/')==='Rushes/Day 1','directory page or nested entry dropped');
}
async function chooseBeforeImport(){
  const files=Array.from({length:1200},(_,i)=>({
    file:new File(['media'],'Clip '+i+(i%3===0?'.mov':'.png')),path:['Shoot',i%2?'Cam B':'Cam A']
  }));
  const input:PoolInput={files:[...files,{file:new File(['x'],'note.txt'),path:['Shoot','Docs']}],
    folders:[['Shoot'],['Shoot','Cam A'],['Shoot','Cam B'],['Shoot','Docs']],unreadable:[]};
  let result:PoolInput|undefined;
  const dialog=(stale=false)=><PoolImportReview input={input} destination="Film A" data={{schemaVersion:1,revision:rev,assets:[]}}
    stale={stale} onClose={()=>{}} onConfirm={value=>{result=value;}}/>;
  root.render(dialog());
  await press('Choose files · 1200 / 1200');
  check(host.textContent?.includes('note.txt')&&host.querySelectorAll('button[aria-pressed]').length===40,'bounded source review');
  change('File or folder name','cam a');await delay();
  change('Import media type','video');await wait(()=>button('Select all (200)'),'folder and type before import');
  await press('Clear');
  check(button('Import media')?.disabled,'nothing selected');
  await press('Shoot/Cam A/Clip 0.mov');await press('Next page');
  button('Shoot/Cam A/Clip 240.mov')!.dispatchEvent(new MouseEvent('click',{bubbles:true,shiftKey:true}));
  await wait(()=>button('Hide file list · 41 / 1200'),'shift across source pages');
  await press('Select all (200)');
  await press('Shoot/Cam A/Clip 240.mov');
  root.render(dialog(true));
  await wait(()=>button('Import media')?.disabled,'stale import');
  root.render(dialog());await press('Import media');
  check(result?.files.length===199&&result.files.every(({file,path})=>file.name.endsWith('.mov')&&
    file.name!=='Clip 240.mov'&&path[1]==='Cam A')&&result.folders.map(d=>d.join('/')).join(',')==='Shoot,Shoot/Cam A',
    'import included hidden media or unrelated folders');
}
async function run(n:number){
  assets=Array.from({length:n},(_,i)=>media(i));
  const t=performance.now();
  const idx=assets.map(a=>indexAsset(a));
  const indexing=performance.now()-t;
  const sort=filterPool(idx,'',{...initialPoolView,primary:'name',desc:false});
  check(sort.matches[2].name==='Clip 2'&&sort.matches[10].name==='Clip 10','non-natural name sort');
  check(filterPool(idx,'',{...initialPoolView,primary:'size',desc:true}).matches.at(-1)?.metadata.bytes==null,'empty size was sorted first');
  check(filterPool(idx,'',{...initialPoolView,name:'recording0.mp4',prompt:'high angle',any:true}).matches.length===n/2+1,'OR filter');
  const rolls=['Roll 01','Roll 1','Roll 01','Roll 1',''].map((folder,i)=>
    indexAsset(media(i),{folder,folderDate:folder?bins[i%2].createdAt:undefined}));
  const cameras=['Cam A','Cam B'].map((name,i)=>indexAsset({...media(i),name,generationPrompt:{original:name}}));
  check(filterPool(cameras,'"Cam A"',initialPoolView).matches.length===1&&
    filterPool(cameras,'',{...initialPoolView,name:'cam a'}).matches.length===1&&
    filterPool(cameras,'',{...initialPoolView,prompt:'Cam A'}).matches.length===1,'camera names or prompts mixed across angles');
  const grouped=(primary:'name'|'folderDate',desc:boolean)=>filterPool(rolls,'',{...initialPoolView,
    group:'path',primary,desc,secondary:'name',secondaryDesc:false}).matches.map(a=>a.id).join(',');
  check(grouped('folderDate',true)==='clip1,clip3,clip0,clip2,clip4'&&
    grouped('folderDate',false)==='clip0,clip2,clip1,clip3,clip4','folder dates, root last');
  check(grouped('name',false).includes('clip1,clip3')&&grouped('name',false).includes('clip0,clip2'),'group labels interleaved');
  const start=performance.now();
  root.render(<AgentContext.Provider value={bridge as any}><div key={n}><ProductionLibrary projectId="p" logs={[]} onUse={()=>{}} onHistoryChanged={()=>{}}/></div></AgentContext.Provider>);
  await wait(()=>button('Select all ('+n+')')&&item(0),'load '+n);
  const cold=performance.now()-start;
  await delay();
  const count=()=>host.querySelectorAll('[data-pool-item]').length;
  check(count()>0&&count()<150&&!item(n-1),'not virtualized');
  let frame=surface();

  pick(0);await wait(()=>selected(1),'plain selection');
  pick(2,{metaKey:true});await wait(()=>selected(2),'Cmd click');
  pick(2,{ctrlKey:true});await wait(()=>selected(1),'Ctrl click');
  pick(0);await delay();
  const scrollStart=performance.now();
  frame.scrollTop=frame.scrollHeight;
  await wait(()=>item(n-1),'scroll to end');
  check(!item(0),'first item still mounted');
  const scroll=performance.now()-scrollStart;
  const times:number[]=[];
  let at=performance.now();
  pick(n-1,{shiftKey:true});await wait(()=>selected(n),'cross viewport Shift range');
  times.push(performance.now()-at);
  key('Escape');await wait(()=>selected(0),'Escape');
  const samples:number[]=[];
  for(let i=1;i<=16;i++){
    const query='recording'+i;
    const expected=idx.filter(r=>r.text.includes(query)).length;
    at=performance.now();change(search,query);
    await wait(()=>button('Select all ('+expected+')'),'query '+query);
    await delay();samples.push(performance.now()-at);
  }
  change(search,'');await wait(()=>button('Select all ('+n+')')&&item(0),'search reset');
  await press('Grouping and secondary sort');
  change('Group by','type');
  await wait(()=>button('Select group'),'group by type');
  await press('Select group');await wait(()=>selected(n/4),'select group');
  const collapse=frame.querySelector<HTMLButtonElement>('button[aria-expanded=true]')!;
  collapse.click();await delay();
  at=performance.now();key('a',{ctrlKey:true});
  await wait(()=>selected(n),'select all excluded collapsed group');
  times.push(performance.now()-at);
  key('Escape');await delay();change('Group by','');await delay();
  await press('Filters');
  change('Prompt','เรือ');await wait(()=>button('Select all ('+n/2+')'),'Thai prompt');
  change('Prompt field','submitted');await wait(()=>button('Select all (0)'),'prompt field leaked');
  change('Prompt','boat');await wait(()=>button('Select all ('+n/2+')'),'submitted prompt');
  change('Name or file name','recording13.mp4');
  await wait(()=>button('Select all (1)')&&item(13),'combined filename / submitted prompt');
  await press('Inspector');
  pick(13);await wait(()=>host.querySelector('mark')?.textContent==='Boat','prompt highlight');
  await press('Clear filters');
  await wait(()=>item(0),'clear filters');await press('Inspector');
  await press('List');await wait(()=>button('List')?.getAttribute('aria-pressed')==='true','list view');
  change('Thumbnail size','0');await delay();
  check(!surface().querySelector('img,video'),'list thumbnail off');
  await press('Columns');await press('Prompt');await press('File name');
  await wait(()=>item(1)?.textContent?.includes('เรือที่ริมทะเล 1')&&item(1)?.textContent?.includes('recording1.mp4'),'custom list columns');
  const handle=host.querySelector<HTMLElement>('[role="separator"][aria-label="Resize Name"]')!;
  const width=Number(handle.getAttribute('aria-valuenow'));
  handle.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
  await wait(()=>Number(handle.getAttribute('aria-valuenow'))===width+16,'keyboard column resize');
  await press('Sort by File name');
  await wait(()=>surface().querySelector('[data-pool-item]')===item(0),'ascending natural filename sort');
  await press('Sort by File name');
  await wait(()=>surface().querySelector('[data-pool-item]')===item(n-1),'descending filename sort');
  await press('Sort by Creation time');
  await press('Reset columns');await press('Columns');
  await wait(()=>item(1)&&!button('Sort by Prompt'),'reset column layout');
  key('Escape');await delay();
  frame=surface();frame.scrollIntoView({block:'center'});await delay();
  const rect=frame.getBoundingClientRect();
  frame.setPointerCapture=()=>{};
  const pointer=(type:string,x:number,y:number)=>frame.dispatchEvent(new PointerEvent(type,{pointerId:11,pointerType:'mouse',button:0,bubbles:true,clientX:rect.left+x,clientY:rect.top+y}));
  pointer('pointerdown',3,3);pointer('pointermove',222,125);pointer('pointerup',222,125);
  await wait(()=>selected(3),'marquee range');
  key('Escape');await delay();
  const warm=performance.now();rev++;
  const first=assets[0];assets[0]={...first,name:'Updated'};
  notifyLibraryChanged('p');await wait(()=>item(0)?.textContent?.includes('Updated'),'reload');
  const reload=performance.now()-warm;
  await press('Grid');
  change('Thumbnail size','208');await delay();
  const p95=(values:number[])=>Math.round(values.sort((a,b)=>a-b)[Math.ceil(.95*values.length)-1]);
  results.push({n,cold:Math.round(cold),reload:Math.round(reload),index:Math.round(indexing),scroll:Math.round(scroll),
    searchP95:p95(samples),selectionMax:p95(times),mounted:count(),heapMB:Math.round((performance as any).memory?.usedJSHeapSize/1024**2)});
}
async function removalReview(){
  pick(0);await wait(()=>selected(1),'start bulk removal');
  pick(3,{shiftKey:true});await wait(()=>selected(4),'select mixed protected and unused');
  await press('Move to Trash');
  await wait(()=>button('Move to Trash (3)'),'bulk review should withhold used media');
  await press('Blocked (1)');
  check(button('Move to Trash (3)')?.disabled&&host.textContent?.includes('Shooting'),'explain rejected items');
  await press('Show all');
  notifyLibraryChanged('q');
  await wait(()=>host.textContent?.includes('Selection has changed.')&&
    !Array.from(host.querySelectorAll<HTMLButtonElement>('dialog button')).some(b=>!b.disabled&&b.textContent?.startsWith('Move to Trash')),'stale removal review');
  await press('Cancel');
  await press('More actions');await press('Delete permanently');
  await wait(()=>button('Review permanent deletion (1)')&&button('Blocked (3)'),'preserve media in other projects');
  await press('Cancel');
  check(!trashed.length,'cancelling a review must not remove anything');
  await press('Move to Trash');await press('Move to Trash (3)');
  await wait(()=>selected(0)&&trashed.length===1,'commit eligible items');
  await wait(()=>[...tools.values()].some(t=>t.actions.poolSelect&&!t.blocked&&
    (t.revision?.[0] as {revision?:number})?.revision===rev),'wait for refreshed Agent catalog');
  check(trashed[0].assetIds.sort().join(',')==='clip1,clip2,clip3','submitted protected media');
}
async function agentReview(){
  const ids='recording13.mp4';
  await agent()!.poolSelect!('เลือก ชื่อ:'+ids);
  await wait(()=>selected(1)&&item(13),'Agent selection');
  check(host.textContent?.includes('Showing 1 of 10000 project assets'),'Filtered count replaced the project total');
  await agent()!.poolCopy!('คัดลอกไฟล์ที่เลือกไปโปรเจกต์ "Second/Roll 1"');
  await wait(()=>manager('confirm'),'Agent preview');
  check(!transfers.length&&host.textContent?.includes('Proposed by Agent')&&host.textContent?.includes('Roll 1'),'agent changed project or wrong bin');
  notifyLibraryChanged('q');
  await wait(()=>manager('confirm')?.disabled,'review survived catalog change');
  manager('cancel')!.click();
  await wait(()=>manager('item-clip1')&&!manager('item-clip1')!.disabled,'refresh manager after stale plan');
  const all=()=>host.querySelector<HTMLButtonElement>('[data-testid="destination-select-all"]');
  const bin=host.querySelector<HTMLSelectElement>('[data-testid="destination-bin"]')!;
  bin.value='';bin.dispatchEvent(new Event('change',{bubbles:true}));
  await wait(()=>all()?.textContent?.includes('(3)'),'restore destination root');
  host.querySelector<HTMLButtonElement>('[data-testid="destination-item-clip2"]')!.click();
  await wait(()=>manager('copy')&&!manager('copy')!.disabled,'right side existing asset');
  manager('copy')!.click();
  await wait(()=>manager('confirm')?.disabled&&manager('confirm')?.textContent?.includes('(0)')&&
    host.textContent?.includes('Already in this project. To change folders'),'duplicate-only copy offered a change');
  manager('cancel')!.click();
  await wait(()=>manager('item-clip1')&&!manager('item-clip1')!.disabled,'reload manager after duplicate');
  const dest=host.querySelector<HTMLButtonElement>('[data-testid="destination-item-clip1"]')!;
  dest.dispatchEvent(new MouseEvent('click',{bubbles:true,ctrlKey:true,detail:1}));
  await wait(()=>manager('copy')&&!manager('copy')!.disabled&&dest.getAttribute('aria-pressed')==='true','right selection');
  manager('copy')!.click();
  await wait(()=>manager('confirm')?.textContent?.includes('(1)')&&host.textContent?.includes('New items 1 · Already in the destination 1'),'count only new files in a mixed reverse copy');
  check(!transfers.length,'unconfirmed request');
  manager('confirm')!.click();
  await wait(()=>transfers.length===1&&manager('status')&&manager('close')&&!manager('close')!.disabled,'reverse confirmation');
  check(transfers[0].path.includes('/q/')&&transfers[0].body.targetProjectId==='p'&&transfers[0].body.assetIds.join(',')==='clip1','wrong direction');
  await wait(()=>all()&&!all()!.disabled,'right pane ready after transfer');
  await wait(()=>all()?.textContent?.includes('(3)'),'reset destination bin');
  all()!.click();
  await wait(()=>manager('move')&&!manager('move')!.disabled,'move all safe items in mixed selection');
  manager('move')!.click();
  await wait(()=>manager('confirm')?.textContent?.includes('(2)'),'review should exclude one active Shooting file');
  check(host.textContent?.includes('1 blocked item will stay in the source.')&&transfers.length===1,'protected item is not visibly held');
  manager('close')!.click();await wait(()=>!manager('close'),'close exchange');
  await agent()!.poolMove!('move unused name:recording15.mp4 new-only to Second');
  await wait(()=>manager('confirm'),'agent move selection');
  check(manager('confirm')!.textContent?.includes('(1)')&&transfers.length===1,'unbounded agent move');
  manager('close')!.click();await wait(()=>!manager('close'),'close agent plan');
}
async function allProjectsImport(){
  await wait(()=>surface()&&!button('Select visible')?.disabled,'shared rows not ready');
  const drop=()=>{
    const t=new DataTransfer();
    t.items.add(new File(['abc'],'take.mov',{type:'video/quicktime'}));
    surface().dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:t}));
  };
  drop();await wait(()=>button('Import media'),'All projects skipped review');
  check(!imported.length,'All projects started without a destination');
  await press('Cancel');
  check(!imported.length,'cancelled All projects import');
  drop();await wait(()=>button('Import media'),'review did not reopen');
  change('Destination project','q');await delay();
  await wait(()=>!host.querySelector<HTMLSelectElement>('[aria-label="Destination bin"]')?.disabled,'destination catalog');
  change('Destination bin','bin1');await delay();
  await press('Import media');
  await wait(()=>imported.length===2&&host.textContent?.includes('Imported 1 / 1'),'new project import');
  check(imported.every(row=>row.path.startsWith('/api/projects/q/'))&&imported[1].body.binId==='bin1'&&imported[1].body.revision===21,'incorrect destination '+JSON.stringify(imported));
}
async function linkedReview(){
  Object.assign(window,{__MEDIAKIE_DESKTOP__:true,__TAURI_INTERNALS__:{invoke:async(name:string,args:any)=>name==='choose_pool_folder'&&args.purpose==='link'}});
  notifyLibraryChanged('p');
  await press('Link external folder');
  const dialog=()=>host.querySelector<HTMLDialogElement>('dialog[aria-label="External folders"]');
  const control=(label:string)=>Array.from(dialog()?.querySelectorAll('button')||[]).find(b=>b.textContent?.trim()===label);
  await wait(()=>control('Link external folder'),'open linked folder');
  control('Link external folder')!.click();
  await wait(()=>control('Select all (1)'),'offline selected with linked media');
  check(actions[0]?.ticket?.length===32&&actions[0]?.revision===rev-1,'missing desktop folder grant');
  control('Select all (1)')!.click();
  await wait(()=>control('Copy to project (1)'),'linked selection');
  control('Copy to project (1)')!.click();
  const confirm=()=>document.querySelector<HTMLButtonElement>('body>dialog button:not([type="button"])');
  await wait(()=>confirm(),'no linked copy confirmation');
  check(actions.length===1,'linked copy started before confirmation');
  confirm()!.click();
  await wait(()=>actions.length===2&&control('Copy to project (0)'),'linked copy');
  check(actions[1].action==='import'&&actions[1].clipIds.join(',')==='clip0','offline copied');
  dialog()!.querySelector<HTMLButtonElement>('[aria-label="Close"]')!.click();
  await wait(()=>!dialog(),'linked folder close');
}
async function partialImport(){
  const real=globalThis.fetch;
  const sizes:number[]=[];
  let token=0;
  globalThis.fetch=async(path,init)=>{
    check(String(path).startsWith('/api/projects/paused/pool/'),'queue changed destination');
    if(String(path).endsWith('/stage'))return Response.json({token:String(++token)});
    if(String(path).endsWith('/discard'))return Response.json({});
    const {skipDuplicates,items,binId}=JSON.parse(String(init?.body));
    sizes.push(items.length);
    check(!skipDuplicates&&binId==='original','retry changed import choice');
    if(sizes.length===2)return Response.json({error:'stale'},{status:409});
    return Response.json({revision:2,added:items.length,skipped:0});
  };
  try{
    const files=Array.from({length:102},(_,i)=>({file:new File(['file'],i+'.png',{type:'image/png'}),path:[]}));
    const first=await importPoolFiles('paused','original',1,{files,folders:[],unreadable:[]},false);
    check(first?.added===100&&first.remaining.files.length===2&&first.total===102,'partial import receipt');
    const second=await retryPoolImport('paused',3);
    check(sizes.join(',')==='100,2,2'&&second?.added===102&&second.done===102&&second.total===102&&!second.error,'incorrect retry counts');
  }finally{globalThis.fetch=real;clearPoolImport('paused');}
}
async function finderReview(){
  const requests:string[]=[];
  const real=globalThis.fetch;
  let granted='';
  Object.assign(window,{__MK_AV__:true,__MEDIAKIE_DESKTOP__:true,__TAURI_INTERNALS__:{invoke:async(name:string,args:any)=>{
    if(name!=='pool_import_from_finder'||args.labels.length!==7||args.labels[6]!=='Import from Finder')return false;
    granted=args.ticket;return true;
  }}});
  globalThis.fetch=async(url,options)=>{
    if(!String(url).includes('/pool/'))return real(url,options);
    const route=String(url).split('/').at(-1)!;
    const payload=JSON.parse(String(options?.body));
    requests.push(route);
    if(route==='finder'&&granted.length===32&&payload.ticket===granted)return Response.json({
      files:[{file:{native:'media',name:'frame.png',size:99,type:'image/png'},path:['Day 1'],companion:true}],
      folders:[['Day 1']],unreadable:[]
    });
    if(route==='finder-release'&&payload.tickets.join(',')==='media')return Response.json({});
    if(route==='finder-stage'&&payload.ticket==='media')return Response.json({token:'ready'});
    if(route==='import'&&payload.items[0].token==='ready'&&payload.items[0].path[0]==='Day 1')return Response.json({revision:rev,added:1,skipped:0});
    return Response.json({error:'Unexpected native import'}, {status:400});
  };
  try{
    notifyLibraryChanged('p');
    await press('Drop files or folders from Finder');
    await wait(()=>host.textContent?.includes('Companion files (1)'),'native review');
    check(requests.join(',')==='finder','native import began without confirmation');
    await press('Cancel');
    await wait(()=>requests.join(',')==='finder,finder-release','cancel did not release Finder grant');
    await press('Drop files or folders from Finder');
    await wait(()=>host.querySelector('dialog[aria-label="Review import"]'),'missing native review');
    host.querySelector<HTMLButtonElement>('dialog[aria-label="Review import"] button:last-child.bg-violet-600')!.click();
    await wait(()=>requests.slice(-4).join(',')==='finder,finder-stage,import,finder-release'&&host.textContent?.includes('Imported 1 / 1'),'finder import queue');
    clearPoolImport('p');
  }finally{globalThis.fetch=real;}
}
async function contextMenu(){
  const saved=globalThis.fetch;
  const moves:any[]=[],reveals:any[]=[];
  const entries=[0,1,2,3].map(i=>({...media(i),binId:undefined,kind:'image' as const,url:'/projects/menu/library/file'+i+'.png'}));
  const sharedUrl='/shared-library/shared_'+'a'.repeat(64)+'.png';
  let inShared=true;
  globalThis.fetch=async(input,init)=>{
    const path=String(input);
    if(path.endsWith('/production'))return Response.json({schemaVersion:1,revision:1,assets:entries,studio:emptyStudio()});
    if(path.endsWith('/manager'))return Response.json({projects:[{id:'menu',name:'Menu',revision:1},{id:'q',name:'B',revision:1}],
      assets:entries.map(a=>({...a,globalAssetId:'master-'+a.id,projectIds:['menu'],usedBy:[]}))});
    if(path.endsWith('/api/reveal-file')){
      reveals.push(JSON.parse(String(init?.body)));
      return Response.json({ok:true});
    }
    if(path.endsWith('/api/shared-library'))return Response.json({projects:[],memberships:{},assets:inShared?
      [{...media(9),url:sharedUrl,originProjectId:'other',originAssetId:'original',available:false}]:[]});
    if(path.endsWith('/pool/trash')){
      const req=JSON.parse(String(init?.body));moves.push(req);
      if(req.assetIds[0]==='clip1'&&!req.confirmMissing)return Response.json({error:'Missing media'},{status:410});
      if(req.scope==='shared')inShared=false;
      else for(const id of req.assetIds){
        const index=entries.findIndex(a=>a.id===id);
        check(index>=0,'wrong asset in Trash request');
        entries.splice(index,1);
      }
      return Response.json({removed:req.assetIds.length});
    }
    return saved(input,init);
  };
  const menu=()=>document.querySelector<HTMLElement>('[data-testid="asset-context-menu"]');
  const options=()=>menu()?.querySelectorAll<HTMLButtonElement>('[role=menuitem]');
  const rightClick=async(el:Element,count=1)=>{
    const event=new MouseEvent('contextmenu',{bubbles:true,cancelable:true,button:2,clientX:innerWidth-1,clientY:innerHeight-1});
    el.dispatchEvent(event);
    await wait(()=>menu()&&options()?.length===2,'two contextual actions');
    const box=menu()!.getBoundingClientRect();
    check(event.defaultPrevented&&box.right<=innerWidth&&box.bottom<=innerHeight,'menu overflow or default menu');
    check(options()![0].textContent===(/Win/.test(navigator.platform)?'Show in Explorer':'Reveal in Finder')&&options()![1].textContent===(count>1?`Delete (${count})`:'Delete'),'unexpected actions '+menu()?.textContent);
  };
  const confirm=async(yes:boolean)=>{
    const buttons=()=>document.querySelectorAll<HTMLButtonElement>('body > dialog[open] form button');
    await wait(()=>buttons().length===2,'confirm missing entry');
    buttons()[yes?1:0].click();
    await wait(()=>!buttons().length,'close missing confirmation');
    await delay();
  };
  try{
    root.render(<AgentContext.Provider value={bridge as any}><ProductionLibrary projectId="menu" logs={[]} onUse={()=>{}} onHistoryChanged={()=>{}}/></AgentContext.Provider>);
    await wait(()=>item(0)&&item(3),'context fixture');
    pick(0);await delay();pick(3,{metaKey:true});await wait(()=>selected(2),'multi-selection');
    await rightClick(item(1)!.querySelector('button')!);
    check(selected(2),'context menu changed selection');
    options()![0].click();await wait(()=>!menu(),'close after reveal');
    check(reveals[0]?.url===entries[1].url&&reveals[0].projectId==='menu'&&!moves.length,'wrong reveal target');
    await press('List');await delay();
    await rightClick(item(1)!.querySelector('[data-pool-name]')!);
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
    await wait(()=>!menu()&&selected(2),'Escape changed the selection');
    await rightClick(item(2)!);
    options()![1].click();
    await wait(()=>!item(2)&&selected(2),'delete only the clicked asset without a bulk review');
    check(moves.length===1&&moves[0].scope==='project'&&moves[0].assetIds.join()==='clip2','bulk deletion leaked into single-row action');
    await press('Grid');change('Thumbnail size','124');await delay();
    await rightClick(item(1)!);options()![1].click();await confirm(false);
    check(!!item(1)&&!moves.at(-1).confirmMissing,'cancel deleted a missing entry');
    await rightClick(item(1)!);options()![1].click();await confirm(true);
    await wait(()=>!item(1)&&moves.at(-1).confirmMissing,'missing row persisted');
    await press('Manage assets (2)');
    await wait(()=>manager('item-clip0'),'manager context');
    await rightClick(manager('item-clip0')!,2);
    check(!!menu()!.closest('dialog[open]'),'menu is behind modal');
    options()![0].click();await wait(()=>!menu()&&manager('close'),'manager reveal');
    check(reveals.at(-1).projectId==='menu'&&reveals.at(-1).url===entries[0].url,'wrong manager project');
    manager('close')!.click();await wait(()=>!manager('close'),'close manager context');
    surface().focus();key('a',{metaKey:true});await wait(()=>selected(2),'select remaining assets');
    await rightClick(item(3)!,2);options()![0].click();await wait(()=>!menu(),'reveal within selection');
    check(selected(2)&&reveals.at(-1).url===entries[1].url,'multi-selection changed Finder target');
    await press('List');await delay();
    const previous=moves.length;
    await rightClick(item(0)!,2);options()![1].click();
    await wait(()=>!item(0)&&!item(3),'delete entire selection');
    check(moves.length===previous+1&&moves.at(-1).assetIds.sort().join()==='clip0,clip3','expected one grouped delete');
    await press('All projects');await wait(()=>item(9),'missing shared row');
    await rightClick(item(9)!);options()![0].click();await wait(()=>!menu(),'reveal shared');
    check(reveals.at(-1).url===sharedUrl,'wrong master URL');
    await rightClick(item(9)!);options()![1].click();await wait(()=>!item(9),'remove shared record');
    check(moves.at(-1).scope==='shared'&&moves.at(-1).assetIds.join()==='clip9','wrong master selection');
    results.push({contextMenu:'grid, list, manager, shared, cancel, missing, single and grouped delete',finder:reveals.length});
  }finally{globalThis.fetch=saved;}
}
async function main(){
  await partialImport();
  await folder();await chooseBeforeImport();await run(1000);await run(10000);await removalReview();await agentReview();await finderReview();await linkedReview();
  await press('All projects');await wait(()=>button('Select visible'),'shared');
  await allProjectsImport();
  await agent()!.poolSelect!('เลือกวิดีโอที่มี prompt ว่า "เรือที่ริมทะเล 1199"');
  await wait(()=>button('Add to project (1)')&&item(1199),'Agent should select a shared prompt match without a project dialog');
  await press('Hide selected');
  await wait(()=>!item(1199)&&!button('Hide selected'),'Hidden media stayed selected');
  await press('Hidden assets');await wait(()=>item(1199),'Hidden media inaccessible in shared view');
  await press('Select visible');await press('Unhide selected');await press('Back to assets');
  await agent()!.poolFind!('ค้นหาทั้งหมด');
  await wait(()=>host.textContent?.includes('1200 assets'),'Global search did not restore the whole library');
  await press('Grouping and secondary sort');change('Group by','project');await delay();
  await wait(()=>host.textContent?.includes('1201 locations'),'missing membership rows');
  await press('Select visible');await wait(()=>button('Add to project (1200)'),'multiple memberships created duplicate attach IDs');
  host.querySelector('[data-pool-item]')!.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,button:2}));
  const deleteOption=()=>document.querySelector('[data-testid="asset-context-menu"] [role=menuitem]:last-child');
  await wait(()=>deleteOption()?.textContent==='Delete (1200)','delete must count offscreen records and deduplicate locations');
  deleteOption()!.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
  await wait(()=>!deleteOption(),'close bulk menu');
  await press('Add to project (1200)');
  await wait(()=>batches.length===3,'shared attachment batches');
  check(batches.join(',')==='500,500,200','truncated attachments');
  await contextMenu();
  root.unmount();document.body.innerText='POOL_UI_PASS '+JSON.stringify(results);
}
main().catch(e=>{document.body.innerText='POOL_UI_FAIL '+e+' '+e?.stack;});
