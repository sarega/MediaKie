import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {SettingsModal} from '../src/components/SettingsModal';
import {ProductionStudio} from '../src/components/ProductionStudio';
import {emptyStudio,type ProductionLibrary} from '../src/models/assets';
import {appVersion} from '../src/models/appVersion';
import {shortcutStorageKey,defaultShortcuts,readShortcuts} from '../src/models/editorShortcuts';

const host=document.createElement('div');
document.body.replaceChildren(host);
host.className='flex h-screen flex-col bg-neutral-950 text-neutral-100';
const root=createRoot(host);
const project={id:'settings-test',name:'An extremely long project name for testing',createdAt:'',updatedAt:''};
let data:ProductionLibrary={schemaVersion:1,revision:1,assets:[
  {id:'still',name:'Board',kind:'image',role:'storyboard',source:'imported',tags:[],createdAt:'',url:'/library/still.png',metadata:{}},
],studio:{...emptyStudio(),activeSequence:{id:'main',name:'A long sequence name with many words'},sequence:{
  ...emptyStudio().sequence,clips:[{id:'a',assetId:'still',start:0,end:8,volume:1}],
}}};
let providerWrites=0;
let providerReads=0;
const config={soundKeys:{openai:true,elevenlabs:false},savedSoundKeys:{openai:true,elevenlabs:false},providers:[{id:'kie',configured:true},{id:'higgsfield',configured:false}],limits:{kie:3,higgsfield:2},policy:'auto',priority:['kie','higgsfield'],maxConcurrent:5};
globalThis.fetch=async(url,init)=>{
  const path=String(url);
  if(path.endsWith('/app-version'))return Response.json({version:appVersion});
  if(path.endsWith('/providers')){if(init?.method==='PUT')providerWrites++;else providerReads++;return Response.json(config);}
  if(path.endsWith('/storage/info'))return Response.json({workspaceDir:'/Users/Studio/Kai Media Studio',projectCount:4,cacheDir:'/Volumes/Production/Cache',sizes:{workspaceBytes:21908889988,projectsBytes:20000000000,cacheBytes:4254288910}});
  if(path.endsWith('/model-manager'))return Response.json({disabledIds:[]});
  if(path.includes('catalog-updates'))return Response.json({models:[],supportedIds:[]});
  if(path.endsWith('/prompt-enhancer/config'))return Response.json({});
  if(path.endsWith('/production'))return Response.json(data);
  if(path.endsWith('/studio')){data={...data,revision:data.revision+1,studio:JSON.parse(String(init?.body)).studio};return Response.json(data);}
  return new Response(null,{status:404});
};
type Balance={credits:number|null;isLoadingCredits:boolean;creditError:string;activeJobCount:number};
let setBalance:(b:Balance)=>void;
const idle={credits:7,isLoadingCredits:false,creditError:'',activeJobCount:0};
function Harness(){
  const [balance,update]=useState<Balance>(idle);
  const [tab,open]=useState<'general'|'shortcuts'|null>(null);
  setBalance=update;
  return <>
    <ProductionStudio onOpenShortcuts={()=>open('shortcuts')} editOnly projectId={project.id} logs={[]} onGenerate={async()=>{throw Error('Unexpected generation');}}
      appBar={{projects:[project],currentProjectId:project.id,onSelectProject:()=>{},onNewProject:()=>{},onToggleSidebar:()=>{},
        ...balance,hasGeneratingLogs:balance.activeJobCount>0,onRefreshCredits:()=>{},onOpenActivity:()=>{},onOpenSettings:()=>open('general')}}/>
    <SettingsModal initialTab={tab??'general'} isOpen={!!tab} autoplayVideos theme="dark" onClose={()=>open(null)} onSaveSettings={()=>{}}/>
  </>;
}
root.render(<Harness/>);
const find=<T extends HTMLElement=HTMLElement>(s:string)=>host.querySelector<T>(s);
const button=(label:string)=>Array.from(host.querySelectorAll('button')).find(b=>b.getAttribute('aria-label')===label||b.textContent?.trim()===label);
const dialog=()=>find<HTMLDialogElement>('dialog[aria-label="Settings"]');
const control=(label:string)=>{
  const b=dialog()?.querySelector<HTMLButtonElement>('button[aria-label="'+label+'"]')||button(label);
  if(!b)throw Error('Missing '+label);
  return b;
};
const check=(condition:unknown,message:string)=>{if(!condition)throw Error(message);};
const tick=(ms=35)=>new Promise(r=>setTimeout(r,ms));
async function until(test:()=>unknown,message:string){
  for(let n=0;n<100;n++){if(test())return;await tick(25);}
  throw Error(message);
}


// Run the fixture
const rect=(el:Element)=>{
  const b=el.getBoundingClientRect();
  return [b.x,b.y,b.width,b.height];
};
const layout=(selector:string)=>JSON.stringify(Array.from(host.querySelectorAll(selector),rect));
const sendKey=(target:Element,key:string,code:string,options:KeyboardEventInit={})=>{
  const e=new KeyboardEvent('keydown',{key,code,bubbles:true,cancelable:true,...options});
  target.dispatchEvent(e);
  return e.defaultPrevented;
};
const type=(input:HTMLInputElement,text:string)=>{
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(input,text);
  input.dispatchEvent(new Event('input',{bubbles:true}));
};
const openShortcutEditor=async()=>{
  control('Editor options').click();
  await until(()=>button('Customize shortcuts…')?.offsetHeight,'Missing shortcut editor link');
  control('Customize shortcuts…').click();
  await until(()=>find('#settings-shortcuts:not([hidden])'),'Shortcut editor link opened wrong tab');
};
const editMarker='Edit shortcut for Add marker at playhead';
const markerHint=()=>control('Add marker').getAttribute('aria-keyshortcuts');
const marker=()=>find('[data-testid="marker-editor"]');

(async()=>{
  await until(()=>button('Editor options')&&button('Add marker'),'Missing editor toolbar');
  const bar=find('[data-testid="production-toolbar"]')!;
  const coordinates=()=>layout('[data-testid="production-toolbar"],[data-testid="production-toolbar"] :is(button,select,summary):not([data-monitor-popup] *)');
  check(bar.scrollWidth<=bar.clientWidth&&bar.offsetHeight===44,'Toolbar overflow or stylesheet missing');
  // Record the baseline with the same local fonts used during the refresh.
  await document.fonts.ready;
  const before=coordinates();
  check(bar.scrollWidth<=bar.clientWidth&&bar.offsetHeight===44,'Toolbar overflow after loading fonts');
  for(const balance of [
    {...idle,isLoadingCredits:true,activeJobCount:1},
    {...idle,credits:1345689.57,activeJobCount:108},
    {...idle,credits:9876543210.123,activeJobCount:2},
    {...idle,credits:null,creditError:'Temporarily unavailable'},idle,
  ]){
    setBalance(balance);
    await tick();
    check(coordinates()===before,'Toolbar moved while updating jobs / credits');
    const wallet=control('Refresh Kie credit balance');
    check(wallet.getAttribute('aria-busy')===String(balance.isLoadingCredits),'Missing refresh state');
    if(balance.credits!==null)check(wallet.title.includes(String(balance.credits)),'Exact balance lost while refreshing');
    if(balance.isLoadingCredits)check(wallet.textContent?.includes('7'),'Previous balance disappeared during refresh');
  }

  control('Open settings').click();
  await until(()=>find('#settings-general input'),'General settings unavailable');
  check(find('input[aria-label="OpenAI API key"]')?.getAttribute('type')==='password','Missing masked Astra input');
  check(find('input[aria-label="ElevenLabs API key"]')?.getAttribute('type')==='password','Missing masked Foley input');
  const shell=()=>layout('.settings-frame,.settings-heading,.settings-sections,.settings-footer,.settings-close');
  const original=shell();
  const general=find('#settings-general')!;
  // Simulate a long connection report even when the full form fits on a large display.
  general.style.paddingBottom='300px';
  general.scrollTop=100;
  const scroll=general.scrollTop;
  for(const name of ['Storage & Paths','Model Manager','Shortcuts','General & Providers']){
    control(name).click();
    await tick();
    check(control(name).getAttribute('aria-pressed')==='true','Wrong settings tab '+name);
    check(shell()===original,'Settings changed bounds on '+name);
    const pane=find('.settings-pane:not([hidden])')!;
    check(pane.scrollWidth<=pane.clientWidth,'Horizontal overflow in '+name);
  }
  check(scroll>0&&general.scrollTop===scroll,'Lost scroll position when switching tabs');
  sendKey(control('General & Providers'),'End','End');
  await tick();
  check(control('Shortcuts')===document.activeElement,'Keyboard navigation failed');
  check(host.querySelectorAll('[data-command]').length===Object.keys(defaultShortcuts).length,'Missing shortcuts');
  const search=find<HTMLInputElement>('[aria-label="Search shortcuts"]')!;
  type(search,'marker');
  await tick();
  check(host.querySelectorAll('[data-command]').length===1,'Search did not narrow results');
  check(!sendKey(search,'m','KeyM')&&!marker(),'Search triggered marker command');
  control(editMarker).click();
  await tick();
  const recording=control(editMarker);
  sendKey(recording,'s','KeyS');
  await until(()=>find('.shortcut-error')?.textContent?.includes('Split'),'Missing conflicting action');
  sendKey(recording,'r','KeyR',{metaKey:true});
  await until(()=>find('.shortcut-error')?.textContent?.includes('reserved'),'Missing system shortcut warning');
  sendKey(recording,'Escape','Escape');
  await tick();
  check(dialog()?.open&&!find('.shortcut-error')&&markerHint()==='M','Esc closed dialog or changed shortcut');
  control(editMarker).click();
  await tick();
  sendKey(control(editMarker),'พ','KeyR',{shiftKey:true});
  await until(()=>control(editMarker).textContent?.includes('Shift + R'),'Thai key capture failed');
  control('General & Providers').click();
  await tick();
  control('Shortcuts').click();
  await tick();
  check(control(editMarker).textContent?.includes('Shift + R')&&markerHint()==='M','Draft lost or applied before saving');
  control('Save shortcuts').click();
  await until(()=>!dialog()&&markerHint()==='Shift+R','Saved shortcut did not apply in editor');
  check(providerWrites===0,'Saving shortcuts rewrote provider settings');
  check(readShortcuts(localStorage.getItem(shortcutStorageKey)).marker[0]==='Shift+R','Shortcut not persisted');
  check(!sendKey(document.body,'m','KeyM')&&!marker(),'Old shortcut still active');
  check(!sendKey(document.body,'R','KeyR',{shiftKey:true,isComposing:true}),'IME key triggered an edit');
  check(sendKey(document.body,'พ','KeyR',{shiftKey:true}),'New key not handled');
  await until(marker,'New shortcut did not add a timeline marker');
  control('Delete marker').click();
  await until(()=>!marker(),'Marker did not close');
  const reads=providerReads;
  await openShortcutEditor();
  check(providerReads===reads,'Direct shortcuts link requested provider configuration');
  control('Modified · 1').click();
  await tick();
  check(host.querySelectorAll('[data-command]').length===1,'Modified filter did not find one row');
  control('Reset Add marker at playhead').click();
  await tick();
  control('Cancel').click();
  await until(()=>!dialog(),'Cancel failed');
  check(markerHint()==='Shift+R','Cancel applied the reset');
  await openShortcutEditor();
  control('Reset all').click();
  await tick();
  control('Save shortcuts').click();
  await until(()=>!dialog()&&markerHint()==='M','Reset all did not restore defaults');
  check(!localStorage.getItem(shortcutStorageKey)&&providerWrites===0,'Reset left stale overrides or changed providers');
  control('Open settings').click();
  await until(()=>button('Autoplay video results'),'Missing autoplay toggle');
  check(!find('.settings-fold[open]'),'Advanced settings should start closed');
  (find('.settings-fold summary') as HTMLElement).click();
  await until(()=>control('Remove saved openai key').offsetHeight,'Sound settings not reachable');
  control('Remove saved openai key').click();
  await tick();
  check(find('input[aria-label="OpenAI API key"]')?.hasAttribute('disabled'),'Missing remove state');
  control('Keep saved openai key').click();
  await tick();
  (find('.settings-theme button:first-child') as HTMLElement).click();
  await tick();
  check(document.documentElement.dataset.theme==='light','Light theme preview unavailable');
  control('Autoplay video results').click();
  control('Storage & Paths').click();
  await tick();
  control('General & Providers').click();
  await tick();
  check(find('.settings-fold[open] input[aria-label="OpenAI API key"]'),'Sound settings collapsed on tab change');
  control('Storage & Paths').click();
  await tick();
  control('Save settings').click();
  await until(()=>!dialog()&&providerWrites===1,'General draft lost when switching tabs');
  check(localStorage.getItem('kie_theme')==='light','Theme not saved');
  check(localStorage.getItem('kie_autoplay_videos')==='false','General setting not saved');
  root.unmount();
  document.body.innerText='SETTINGS_UI_PASS';
})().catch(e=>{root.unmount();document.body.innerText='SETTINGS_UI_FAIL '+(e?.stack||e);});
