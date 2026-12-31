// Local project fixture. Exercise the visible controls and saved state together.
import React from 'react';
import {createRoot} from 'react-dom/client';
import {ProductionStudio} from '../src/components/ProductionStudio';
import {emptyStudio,type ProductionLibrary} from '../src/models/assets';
import {validateStudio} from '../src/models/production';
import {editorLayoutKey} from '../src/models/editorLayout';
import {emptyPlan} from '../src/models/shooting';
import {media} from './production-session-fixture';

declare const SEQUENCE_PREVIEW_URL:string;
const host=document.createElement('div');
host.style.cssText='width:100vw;height:100vh';
document.body.replaceChildren(host);
const root=createRoot(host);
const studio=emptyStudio();
studio.sequence={
  ...studio.sequence,fps:24,overlayTrackCount:3,underlayTrackCount:1,audioTrackCount:2,
  clips:[{id:'master',assetId:'shot',start:0,end:4,volume:1,fadeIn:.25,speed:1.25}],
  overlays:[{id:'ink',assetId:'shot',start:0,end:2,offset:1,track:1,volume:1}],
  audio:[{id:'bed',assetId:'room',start:0,end:4,volume:1,offset:0,muted:false}],
  trackStates:{V3:{label:'Ink'},A1:{label:'Room'}},
  shooting:{...emptyPlan(24),durationFrames:120,tracks:[
    {id:'ref',label:'Board',mute:false,solo:false,locked:false,color:'#9de6ff',role:'Storyboard',regions:[]},
  ]},
};
const data:ProductionLibrary={schemaVersion:1,revision:1,studio,assets:[
  {...media('shot','video',5),url:SEQUENCE_PREVIEW_URL},media('room','audio',5),
]};
const q=()=>data.studio.sequence;
let error='';
window.addEventListener('error',e=>{error=e.error?.stack??e.message;});
globalThis.fetch=async(url,init)=>{
  const path=String(url);
  if(path.endsWith('/production'))return Response.json(data);
  if(path.endsWith('/studio')){
    const {studio}=JSON.parse(String(init?.body));
    try{validateStudio(studio,data.assets);}catch(e){error=String(e);}
    data.studio=studio;data.revision++;
    return Response.json(data);
  }
  if(path.endsWith('/extract-audio')){
    data.assets=[...data.assets,media('extract','audio',5)];
    data.revision++;
    return Response.json({...data,extractedAssetId:'extract'});
  }
  if(path.endsWith('.wav'))return new Response(null,{status:404});
  return Response.json({});
};
const get=(s:string)=>document.querySelector<HTMLElement>(s);
const test=(id:string)=>get('[data-testid="'+id+'"]');
const head=(id:string)=>test('track-header-'+id);
const delay=(ms=32)=>new Promise(resolve=>setTimeout(resolve,ms));
const check=(ok:unknown,label:string)=>{if(!ok)throw Error(label);};
async function until(ok:()=>unknown,label:string){
  for(let i=0;i<105;i++){
    if(error)throw Error(error);
    if(ok())return;
    await delay(24);
  }
  throw Error(label);
}
function key(key:string,options:KeyboardEventInit={},target:EventTarget=document.body){
  const e=new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true,...options});
  target.dispatchEvent(e);
  return e.defaultPrevented;
}
async function click(el:HTMLElement|null,label:string){
  check(el?.getClientRects().length&&!el.matches(':disabled'),'Missing or disabled '+label);
  el!.click();await delay();
}
const menu=(action:string)=>get('[data-track-action="'+action+'"]');
async function show(id:string,right=false){
  head(id)!.scrollIntoView({block:'nearest'});
  if(right)head(id)!.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}));
  else await click(head(id)!.querySelector('button[aria-expanded]'),'menu '+id);
  await until(()=>test('timeline-track-menu'),'menu '+id);
  const box=test('timeline-track-menu')!.getBoundingClientRect();
  check(box.top>=0&&box.bottom<=innerHeight&&box.width>100,'Menu clipped');
}
async function action(id:string,name:string){
  await show(id);
  await click(menu(name),name);
}
const step=async(redo=false)=>{check(key('z',{metaKey:true,shiftKey:redo}),'Undo/redo ignored');await delay();};
const size=()=>get('[aria-label="Track height"]') as HTMLSelectElement;
async function scale(n:number|string){
  size().value=String(n);size().dispatchEvent(new Event('change',{bubbles:true}));await delay();
}
function align(){
  const ids=[...host.querySelectorAll<HTMLElement>('.ed-lane-heading')];
  for(const node of ids){
    const id=node.dataset.testid!.slice('track-header-'.length);
    const lane=id.startsWith('A')?test('audio-track-'+(Number(id.slice(1))-1)):get('[data-video-track-key="'+id+'"]');
    const r=node.getBoundingClientRect(),l=lane?.getBoundingClientRect();
    check(l&&Math.abs(l.top-r.top)<1&&r.height===l.height,'Lane alignment '+id+' '+r.top+' vs '+l?.top);
    for(const b of node.querySelectorAll('button')){
      const rect=b.getBoundingClientRect();
      check(rect.left>=r.left&&rect.right<=r.right+1&&rect.bottom<=r.bottom+1&&rect.top>=r.top-1&&rect.width>15,'Header overflow '+id+' '+b.getAttribute('aria-label')+' '+[rect.width,rect.height,rect.top-r.top,rect.right-r.right,r.height]);
    }
  }
}
async function boot(id:string){
  root.render(<div key={id} style={{height:"100%"}}><ProductionStudio active editOnly projectId="timeline-tools" logs={[]} onGenerate={async()=>{throw Error('Unexpected generation');}}/></div>);
  await until(()=>head('V1')&&test('timeline-clip'),'Timeline missing');
  await delay(80);
}
async function tracks(){
  const toggle=(id:string,field:string)=>head(id)!.querySelector<HTMLButtonElement>('[data-track-toggle="'+field+'"]');
  check(!toggle('A1','hidden')&&toggle('V1','hidden')?.querySelector('svg')&&toggle('V3','muted')?.querySelector('svg'),'Eye or speaker missing');
  await click(toggle('V3','muted'),'Mute V3 audio');
  check(toggle('V3','hidden')?.ariaPressed==='false'&&test('timeline-overlay-clip')?.dataset.trackHidden==='false','Mute affected picture');
  await click(toggle('V3','hidden'),'Hide V3');
  check(toggle('V3','muted')?.ariaPressed==='true'&&test('timeline-overlay-clip')?.dataset.trackHidden==='true','Eye and speaker are coupled');
  await step();
  check(toggle('V3','muted')?.ariaPressed==='true'&&test('timeline-overlay-clip')?.dataset.trackHidden==='false','Undo eye');
  await step();
  await click(toggle('V1','hidden'),'Hide V1');
  check(test('timeline-clip')?.dataset.trackHidden==='true'&&toggle('V1','muted')?.ariaPressed==='false','V1 hide changed audio');
  await click(toggle('V1','hidden'),'Show V1');
  check(test('timeline-clip')?.dataset.trackHidden==='false','V1 did not restore');
  const initialZoom=get('[aria-label="Timeline zoom"]') as HTMLInputElement;
  const zoomValue=initialZoom.value;
  align();
  check(key('ArrowUp',{metaKey:true}),'No taller shortcut');
  await until(()=>head('V1')?.offsetHeight===112,'Shortcut height');
  check(initialZoom.value===zoomValue,'Vertical zoom changed time scale');
  key('ArrowDown',{metaKey:true});await delay();
  check(head('A1')?.offsetHeight===64,'No shorter shortcut');
  head('V1')!.dispatchEvent(new WheelEvent('wheel',{bubbles:true,altKey:true,cancelable:true,deltaY:-70}));
  await until(()=>head('A1')?.offsetHeight===80,'Wheel height');
  for(const h of [28,40,52,96,208]){await scale(h);align();}
  await scale('fit');
  check(Number(size().value)<96,'Fit did not shrink');
  await scale(64);
  await show('V1',true);
  check(!menu('remove')&&menu('clear'),'V1 should only allow clear');
  key('Escape',{},document.activeElement!);await delay();
  check(!test('timeline-track-menu'),'Escape did not close');
  await action('V2','remove');
  check(!head('V4')&&head('V2')!.textContent.includes('Ink')&&!get('dialog[open]'),'Remove empty middle V2');
  await step();check(head('V3')?.textContent.includes('Ink'),'Undo removal');
  await step(true);check(head('V2')?.textContent.includes('Ink'),'Redo removal');
  await action('V2','up');
  check(head('V3')?.textContent.includes('Ink')&&get('[data-video-track-key="V3"] [data-clip-id="ink"]'),'Move together');
  await action('V3','rename');
  const input=get('dialog[open] input') as HTMLInputElement;
  input.value='Title card';
  check(!key('ArrowUp',{metaKey:true},input),'Hijacked name input');
  await click(get('dialog button:last-child'),'Rename');
  await until(()=>head('V3')?.textContent.includes('Title card'),'Renamed');
  await action('V3','remove');
  check(get('dialog')?.innerText.includes('1 clip'),'No count');
  await click(get('dialog button:first-child'),'Cancel');
  await until(()=>!get('dialog'),'Cancel dialog');
  check(head('V3')&&get('[data-clip-id="ink"]'),'Cancelled deletion applied');
  await action('V3','remove');
  await click(get('dialog button:last-child'),'Delete');
  await until(()=>!head('V3')&&!get('[data-clip-id="ink"]'),'Confirm deletion');
  await step();
  check(head('V3')?.textContent.includes('Title card'),'Undo has lost the name');
  await action('V3','empty');
  check(!head('V3')&&!head('B1')&&!head('A2')&&head('V2')?.textContent.includes('Title card'),'Remove unused tracks');
  await until(()=>q().overlays?.[0].track===0&&q().audioTrackCount===1,'Track edit not saved');
  await action('V2','clear');await click(get('dialog button:last-child'),'Clear');
  await until(()=>!get('[data-clip-id="ink"]')&&head('V2'),'Clear keeps row');
  await action('V2','remove');
  await until(()=>q().overlayTrackCount===0&&!head('V2'),'Last overlay still present');
  await click(test('add-video-track-above'),'Recreate V2');
  check(head('V2')&&!head('V3'),'Wrong track number after re-add');
  await step();
  await click(test('timeline-clip'),'Select V1');
  await click(get('[aria-label="Extract audio from selected clip"]'),'Extract audio');
  await until(()=>head('A2')&&q().audio.length===2,'Extract to first available audio lane');
  check(q().audio[1].track===1&&q().audio[1].speed===1.25&&q().audio[1].fadeIn===.25&&q().clips[0].muted,'Sound no longer follows source');
  align();
}

const gain=()=>test('audio-track-1')!.querySelector<SVGSVGElement>('[data-audio-volume] svg')!;
const line=()=>gain().querySelector<SVGPathElement>('[data-testid="audio-volume-line"]')!;
const point=(i:number)=>gain().querySelector<SVGCircleElement>('[data-volume-key="'+i+'"]');
const level=()=>Number(line().getAttribute('aria-valuenow'));
async function gesture(el:SVGElement,dx:number,dy:number,opt={alt:false,cancel:false},frac=.42){
  const svg=gain();svg.setPointerCapture=()=>{};
  const r=el.getBoundingClientRect();
  const x=r.left+r.width*frac,y=r.top+r.height/2;
  for(const [type,delta] of [['pointerdown',0],['pointermove',.5],[opt.cancel?'pointercancel':'pointerup',1]] as const){
    (type==='pointerdown'?el:svg).dispatchEvent(new PointerEvent(type,{pointerId:7,button:0,buttons:1,clientX:x+delta*dx,
      clientY:y+delta*dy,altKey:opt.alt,bubbles:true,cancelable:true}));
    await delay();
    if(type==='pointermove')check(svg.parentElement.querySelector('output')?.textContent.includes('dB'),'Missing live gain');
  }
}
async function levels(){
  await scale(96);
  test('audio-track-1')!.scrollIntoView({block:'nearest'});await delay();
  const original=q().audio[1];
  const r=line().getBoundingClientRect();
  check(document.elementFromPoint(r.left+r.width*.35,r.top)===line(),'Waveform line not reachable');
  check(level()===100,'Wrong start level');
  await gesture(line(),0,16,{alt:false,cancel:true});check(level()===100,'Cancel failed');
  await gesture(line(),0,16);check(level()>=49&&level()<=52,'Gain drag '+level());
  await until(()=>q().audio[1].volume<.6,'Volume not saved');
  check(q().audio[0].volume===1&&q().clips[0].volume===1&&q().audio[1].offset===original.offset,'Changed a different clip or time');
  await step();check(level()===100,'Drag did not undo as one');
  await step(true);check(level()<60,'Redo drag');
  line().dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));await delay();
  check(level()===100,'Reset failed');
  await gesture(line(),0,0,{alt:true,cancel:false},.25);
  await gesture(line(),0,0,{alt:true,cancel:false},.75);
  check(!!point(1)&&!point(2),'Two keys not created');
  const x=point(0).cx.baseVal.value;
  await gesture(point(0),24,10);
  check(point(0).cx.baseVal.value>x&&point(0).cy.baseVal.value>point(1).cy.baseVal.value,'Key did not move in both axes');
  const before=Number(point(0).getAttribute('aria-valuenow'));
  key('ArrowUp',{},point(0));await delay();
  check(Number(point(0).getAttribute('aria-valuenow'))===before+1,'Keyboard level');
  await gesture(line(),0,5);
  check(Number(point(0).getAttribute('aria-valuenow'))<before&&Number(point(1).getAttribute('aria-valuenow'))<100,'Whole envelope move');
  key('Delete',{},point(1));await delay();
  check(!point(1)&&point(0)&&test('audio-track-1')!.querySelector('[data-clip-id]'),'Delete removed the clip instead of a key');
  await step();
  await until(()=>q().audio[1]?.volumeKeys?.length===2,'Keys not saved');
  const lock=()=>head('A2')!.querySelector<HTMLElement>('[data-track-toggle="locked"]');
  await click(lock(),'Lock');
  check(line().getAttribute('aria-disabled')==='true'&&getComputedStyle(line()).pointerEvents==='none','Locked line still interactive');
  await show('A2');
  check(menu('remove').matches(':disabled')&&menu('clear').matches(':disabled'),'Lock failed');
  key('Escape',{},document.activeElement!);await delay();
  await click(lock(),'Unlock');
  const f=get('[aria-label="Audio fade in"]');
  check(!!f,'Fade handle missing');
  key('ArrowRight',{},f);await delay();
  await until(()=>q().audio[1].fadeIn>.25&&!q().trackStates.A2?.locked,'Fade editing stopped working');
  check(q().audio[1].volumeKeys.length===2,'Fade lost level keys');
  await boot('reopen');
  await until(()=>!head('V2')&&head('A2')?.offsetHeight===96&&!!point(1),'Reload lost track edit, height, or automation');
  document.documentElement.dataset.theme='light';
  await delay();
  align();
  await show('A1',true);
  check(getComputedStyle(test('timeline-track-menu')).color!==getComputedStyle(test('timeline-track-menu')).backgroundColor,'Theme contrast');
  key('Escape',{},document.activeElement!);await delay();
  const shooting=[...host.querySelectorAll('button')].find(b=>b.textContent.trim()==='Shooting');
  await click(shooting,'Shooting');
  await until(()=>get('[data-row-height="shooting"]'),'Reference header');
  const h=get('[data-row-height="shooting"]').offsetHeight;
  key('ArrowUp',{metaKey:true});await delay();
  check(get('[data-row-height="shooting"]').offsetHeight>h&&head('V1').offsetHeight===128,'Shooting zoom leaked into Editing');
}
async function run(){
  localStorage.setItem('mediakie-background-preview','0');
  localStorage.setItem(editorLayoutKey,JSON.stringify({libraryWidth:250,inspectorWidth:355,upperFraction:.46}));
  for(const mode of ['shooting','editing'])localStorage.removeItem('studio.timeline.height.'+mode);
  await boot('first');
  await tracks();
  await levels();
  if(error)throw Error(error);
}
run().then(()=>document.body.innerText='TIMELINE_TOOLS_PASS').catch(e=>document.body.innerText='TIMELINE_TOOLS_FAIL '+(e.stack||e));
