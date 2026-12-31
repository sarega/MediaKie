import React from 'react';
import {createRoot} from 'react-dom/client';
import {ProductionStudio} from '../src/components/ProductionStudio';
import {emptyStudio,type ProductionLibrary} from '../src/models/assets';
import {emptyPlan} from '../src/models/shooting';

declare const SEQUENCE_PREVIEW_URL:string;
const host=document.createElement('div');
host.style.width='1120px';host.style.height='780px';
document.body.append(host);
const root=createRoot(host);
const studio=emptyStudio();
studio.sequence.clips=[{id:'clip-a',assetId:'clip',start:0,end:4,volume:1}];
studio.sequence.shooting={...emptyPlan(24),tracks:[
  {id:'ref',label:'Guide',role:'Storyboard',color:'#2dd4bf',mute:false,solo:false,locked:false,regions:[]},
]};
let data:ProductionLibrary={schemaVersion:1,revision:1,studio,assets:[
  {id:'clip',name:'Sample clip',kind:'video',role:'video',source:'imported',url:SEQUENCE_PREVIEW_URL,metadata:{duration:5},tags:[],createdAt:'2026-12-01'},
]};
globalThis.fetch=async(url,init)=>{
  const path=String(url);
  if(path.endsWith('/production'))return Response.json(data);
  if(path.endsWith('/api/shared-library'))return Response.json({assets:[],warnings:[]});
  if(path.endsWith('/studio')){
    data={...data,studio:JSON.parse(String(init?.body)).studio,revision:data.revision+1};
    return Response.json(data);
  }
  return Response.json({});
};
const el=(selector:string)=>document.querySelector<HTMLElement>(selector)!;
const byTest=(id:string)=>el('[data-testid="'+id+'"]');
const button=(label:string)=>document.querySelector<HTMLButtonElement>('button[aria-label="'+label+'"]')!;
const press=(label:string)=>[...document.querySelectorAll<HTMLButtonElement>('button')].find(b=>b.textContent?.trim()===label)!;
const check=(condition:unknown,message:string)=>{if(!condition)throw Error(message);};
const tick=()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
async function until(test:()=>unknown,message:string){
  for(let i=0;i<160;i++){if(test())return;await new Promise(r=>setTimeout(r,20));}
  throw Error(message);
}
const width=(n:number)=>{host.style.width=n+'px';};
const header=()=>byTest('timeline-primary-toolbar').parentElement!;
const startGeometry=()=>[header().getBoundingClientRect().height,byTest('timeline-ruler-bar').getBoundingClientRect().top];
function noWrap(){
  const row=byTest('timeline-primary-toolbar'),view=byTest('timeline-tools-scroll'),r=row.getBoundingClientRect();
  check(r.height>=32&&r.height<=40,'Primary toolbar wrapped: '+r.height);
  check(view.getBoundingClientRect().right<=r.right+1,'Tools escape the toolbar');
  const tools=Array.from(view.firstElementChild!.children).map(c=>({label:c.getAttribute('aria-label')||c.textContent||c.tagName,rect:c.getBoundingClientRect()})).filter(t=>t.rect.width>0&&t.rect.height>0);
  const bad=tools.filter(({rect:t})=>t.height>r.height+1||t.top<r.top-1||t.bottom>r.bottom+1);
  check(!bad.length,'A tool wrapped or overflowed vertically: '+JSON.stringify({row:r.toJSON(),bad:bad.map(t=>({label:t.label,rect:t.rect.toJSON()}))}));
}
(async()=>{
  localStorage.setItem('mediakie-background-preview','0');
  root.render(<ProductionStudio active editOnly projectId="toolbar-regression" logs={[]} onGenerate={async()=>{throw Error('Unexpected generation');}}/>);
  await until(()=>byTest('timeline-primary-toolbar')&&el('[aria-label="Editor mode"]'),'Timeline toolbar did not open');
  check(!byTest('hybrid-mode-switcher'),'Shooting guides appeared in Editing');
  for(const size of [1120,920,760]){
    width(size);
    await tick();await tick();
    noWrap();
  }
  const view=byTest('timeline-tools-scroll');
  await until(()=>view.scrollWidth>view.clientWidth&&button('Scroll timeline tools right')&&!button('Scroll timeline tools right').disabled,'Overflow affordance missing');
  const geometry=startGeometry(),fixed=el('[aria-label="Editor mode"]').getBoundingClientRect().left;
  button('Scroll timeline tools right').click();
  await until(()=>view.scrollLeft>10&&!button('Scroll timeline tools left').disabled,'Right arrow did not reveal more tools');
  await tick();
  check(el('[aria-label="Editor mode"]').getBoundingClientRect().left===fixed,'Editing/Shooting controls scrolled away');
  check(JSON.stringify(startGeometry())===JSON.stringify(geometry),'Scrolling shifted timeline ruler');
  noWrap();
  view.scrollLeft=view.scrollWidth;
  await until(()=>button('Scroll timeline tools right').disabled,'Right arrow did not disable at end');
  button('Scroll timeline tools left').click();
  await until(()=>!button('Scroll timeline tools right').disabled,'Left arrow did not scroll back');
  // Gap dialog must be usable outside the clipped horizontal viewport.
  await new Promise(r=>setTimeout(r,350));
  const gap=byTest('insert-gap-btn');
  gap.scrollIntoView({block:'nearest',inline:'center'});
  await tick();
  gap.click();
  await until(()=>byTest('insert-gap-popover')?.style.visibility==='visible','Gap popup did not open');
  const popup=byTest('insert-gap-popover'),box=popup.getBoundingClientRect();
  check(box.top>=0&&box.bottom<=innerHeight&&box.left>=0&&box.right<=innerWidth,'Gap popup clipped by viewport');
  const action=byTest('confirm-insert-gap-btn'),hit=action.getBoundingClientRect();
  check(popup.contains(document.elementFromPoint(hit.left+hit.width/2,hit.top+hit.height/2)),'Gap popup clipped or covered by toolbar');
  check(JSON.stringify(startGeometry())===JSON.stringify(geometry),'Gap popup resized toolbar');
  document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
  await until(()=>!byTest('insert-gap-popover'),'Escape did not close gap popup');
  // Editing / Shooting switching and the return to a larger workspace.
  press('Shooting').click();
  await until(()=>press('Shooting').getAttribute('aria-pressed')==='true','Shooting did not switch');
  await tick();await tick();noWrap();
  press('Editing').click();
  await until(()=>press('Editing').getAttribute('aria-pressed')==='true','Editing did not return');
  width(1120);await tick();await tick();noWrap();
  // Advanced Format must remain hidden by default on the narrow editor.
  const output=document.querySelector<HTMLButtonElement>('button[title="Output format (Aspect ratio, Resolution, FPS)"]')!;
  output.click();await tick();
  const popupFormat=el('.production-output');
  const ratioSelect=popupFormat.querySelector<HTMLSelectElement>('select')!;
  check(ratioSelect.options.length===4&&ratioSelect.value==='16:9','Basic project formats or default changed');
  check(!popupFormat.querySelector('[aria-label="Frame width"]'),'Advanced fields leaked into default menu');
  const advanced=[...popupFormat.querySelectorAll<HTMLButtonElement>('button')].find(b=>b.textContent?.startsWith('Advanced'))!;
  advanced.click();await tick();
  const setNumber=async(label:string,value:string)=>{
    const input=popupFormat.querySelector<HTMLInputElement>('[aria-label="'+label+'"]')!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(input,value);
    input.dispatchEvent(new Event('input',{bubbles:true}));await tick();
  };
  await setNumber('Frame width','5760');await setNumber('Frame height','1080');
  const apply=[...popupFormat.querySelectorAll<HTMLButtonElement>('button')].filter(b=>b.textContent==='Apply').at(-1)!;
  apply.click();
  await until(()=>popupFormat.textContent?.includes('5760 × 1080 px'),'Exact panorama dimensions not displayed');
  await until(()=>data.studio.sequence.frameSize?.width===5760,'Exact panorama not persisted');
  check(data.studio.sequence.ratio==='16:3','Wrong panorama ratio');
  output.click();await tick();noWrap();
  document.body.textContent='TIMELINE_TOOLBAR_PASS';
})().catch(e=>{document.body.textContent='TIMELINE_TOOLBAR_FAIL '+(e?.stack||e);});
