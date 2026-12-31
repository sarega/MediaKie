import React from 'react';
import {createRoot} from 'react-dom/client';
import {AgentContext,createWorkspaceHost,type AgentTools} from '../src/components/agent/agentBridge';
import {SequenceEditor} from '../src/components/SequenceEditor';
import {emptyStudio, type ProductionAsset} from '../src/models/assets';
import {emptyPlan, type ReferenceTrack} from '../src/models/shooting';
import {referenceBundles} from '../src/models/referenceBundles';
import {media} from './production-session-fixture';

declare const SEQUENCE_PREVIEW_URL: string;
const host=document.createElement('div');
host.style.height='96vh';
host.className='flex flex-col bg-neutral-950 text-white';
document.body.replaceChildren(host);
const root=createRoot(host);
// Observe the actions published by the actual timeline. The window and
// message protocol are exercised separately by check:agent-window.
let shootingTools:AgentTools;
const observer={...createWorkspaceHost(),set(_slot:symbol,tools?:AgentTools){
  if(tools?.area==='Shooting')shootingTools=tools;
}};
const actions=()=>shootingTools?.actions;
const studio=emptyStudio();
const image=(id:string,color:string)=>({...media(id,'image'),url:'data:image/svg+xml,'+
  encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"><rect width="160" height="90" fill="'+color+'"/></svg>')});
const assets:ProductionAsset[]=[image('Opening','#195954'), image('Closing','#a1602a'), image('Set','#234783')];
const track=(label:string,id:string,start:number,end:number,asset:string):ReferenceTrack=>({
  id:label,role:'Character',label,color:'#5eead4',mute:false,solo:false,locked:false,
  regions:id?[{id,kind:'media',assetIds:[asset],usage:'reference',sourceIn:0,inFrame:start*24,outFrame:end*24}]:[],
});
studio.sequence.shooting={...emptyPlan(24),tracks:[track('Actor','a',1,4,'Opening'),track('Light','b',2,5,'Closing'),
  track('Room','c',0,2,'Set'),track('Empty','',0,0,'')]};
studio.sequence.clips=[{id:'film',assetId:'Set',start:0,end:12,volume:1}];
const logs:any[]=[];
let request:Record<string,any>, revision=0, version=0, failure='';
const captures:any[]=[];
window.addEventListener('error',e=>{failure=e.message;});
window.addEventListener('unhandledrejection',e=>{failure=String(e.reason);});
globalThis.fetch=async(url,init)=>{
  const path=String(url);
  if(path.endsWith('/gap-frame')){
    captures.push(JSON.parse(String(init.body)));
    const c=document.createElement('canvas');c.width=64;c.height=36;
    return new Response(await new Promise<Blob>(resolve=>c.toBlob(resolve)),{headers:{'Content-Type':'image/png'}});
  }
  if(path.endsWith('/generation-reference'))return Response.json({url:'/projects/ref/frame.png'});
  if(path.endsWith('/production'))return Response.json({schemaVersion:1,revision,studio,assets});
  if(path.endsWith('/api/shared-library'))return Response.json({assets:[],warnings:[]});
  return Response.json({});
};
function draw(){
  root.render(<AgentContext.Provider value={observer}><div className="contents" key={version}><SequenceEditor projectId="ref" sequenceId="main" studio={studio} sequence={studio.sequence}
    revision={revision} assets={[...assets]} logs={[...logs]} shortcutsActive
    onChange={q=>{studio.sequence=q;draw();}}
    onChangeStudio={value=>{Object.assign(studio,value);draw();}}
    onGenerate={async(prompt,_i,_v,params)=>{
      request=params;logs.push({id:params.__layerRequestId,prompt,status:'generating'});draw();
    }}/></div></AgentContext.Provider>);
}
const tick=(n=25)=>new Promise(resolve=>setTimeout(resolve,n));
const get=(s:string)=>document.querySelector<HTMLElement>(s);
const test=(id:string)=>get('[data-testid="'+id+'"]');
const ref=(id:string)=>get('[data-region-id="'+id+'"]');
const named=(name:string)=>get('[aria-label="'+name+'"]');
const btn=(label:string,parent:ParentNode=document)=>[...parent.querySelectorAll('button')].find(b=>!b.disabled&&(b.getAttribute('aria-label')===label||b.textContent.trim()===label));
const tracks=()=>studio.sequence.shooting.tracks;
const groups=()=>referenceBundles(tracks());
const start=(id:string)=>tracks().flatMap(t=>t.regions).find(r=>r.id===id)?.inFrame;
async function until(check:()=>unknown,why:string){
  for(let i=0;i<110;i++){
    if(failure)throw Error(failure);
    if(check())return;
    await tick(20);
  }
  throw Error(why+' · '+test('reference-actions')?.textContent+' · '+test('timeline-gen-job-card')?.textContent);
}
function assert(v:unknown,msg:string){if(!v)throw Error(msg);}
async function click(label:string,within:ParentNode=document){
  await until(()=>btn(label,within),'Missing button '+label);
  btn(label,within).click();
  await tick();
}
async function tap(el:HTMLElement,mods:MouseEventInit={}){
  assert(el,'Missing click target');
  el.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,...mods}));await tick();
}
async function set(label:string,value:string){
  const el=named(label);
  const proto=Object.getPrototypeOf(el);
  Object.getOwnPropertyDescriptor(proto,'value').set.call(el,value);
  el.dispatchEvent(new Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}));await tick();
}
async function key(key:string,code:string,options:KeyboardEventInit={},target:HTMLElement=document.body){
  const e=new KeyboardEvent('keydown',{key,code,bubbles:true,cancelable:true,...options});
  target.dispatchEvent(e);await tick();return e.defaultPrevented;
}
async function drag(el:HTMLElement,dx:number,dy=0,offset?:number,altKey=false,escape=false){
  const r=el.getBoundingClientRect();
  el.setPointerCapture=()=>{};el.hasPointerCapture=()=>true;
  for(const type of ['pointerdown','pointermove','pointerup']){
    const k=type==='pointerdown'?0:1;
    el.dispatchEvent(new PointerEvent(type,{pointerId:1,altKey,bubbles:true,clientX:r.left+(offset??r.width/2)+k*dx,clientY:r.top+r.height/2+k*dy}));
    await tick();
    if(type==='pointermove'&&escape)await key('Escape','Escape');
  }
}
async function drop(el:HTMLElement,id:string){
  const dataTransfer=new DataTransfer();
  dataTransfer.setData('application/x-mediakie-asset',id);
  el.dispatchEvent(new DragEvent('drop',{dataTransfer,bubbles:true,cancelable:true}));
  await tick();
}
async function complete(id:string) {
  assets.push({...media(id,'video',4),source:'generated',generationLogId:request.__layerRequestId,url:SEQUENCE_PREVIEW_URL});
  Object.assign(logs.at(-1),{status:'success',mediaUrl:SEQUENCE_PREVIEW_URL});revision++;draw();await tick(100);
}
async function run(){
  localStorage.setItem('mediakie-background-preview','0');
  draw();
  await click('Shooting');
  await until(()=>ref('a'),'Reference lanes missing');
  await tick(150);
  await key('Delete','Delete');
  assert(tracks().length===4&&!get('dialog[open]'),'Implicit first track was deletable');
  await click('Select reference track Empty');
  await key('Backspace','Backspace');
  assert(tracks().length===3,'Backspace did not remove the empty track');
  await click('Undo');
  assert(tracks().length===4,'Empty track Undo');
  await click('Redo');
  await click('Select reference track Room');
  await key('Delete','Delete');
  await click('Cancel',get('dialog[open]'));
  assert(tracks().length===3,'Cancel deleted track');
  await click('Delete reference track Room');
  await click('Delete track',get('dialog[open]'));
  assert(tracks().length===2&&assets.length===3,'Track removal failed or removed media');
  await click('Undo');
  await click('Select reference track Actor');
  await tap(named('Select reference track Light'),{shiftKey:true});
  assert(!shootingTools.blocked&&actions().bundle&&!actions().unbundle,'Agent cannot bundle the selected independent tracks');
  actions().bundle();
  await until(()=>groups().length===1&&actions().unbundle,'Agent bundle was not applied');
  assert(groups()[0].members.join(',')==='a,b'&&!actions().bundle,'Wrong agent bundle membership');
  actions().unbundle();
  await until(()=>!groups().length&&!actions().unbundle,'Agent unbundle was not applied');
  assert(tracks().length===3&&ref('a')&&ref('b'),'Agent unbundle removed references');
  await click('Select reference track Actor');
  await tap(named('Select reference track Light'),{shiftKey:true});
  await click('Bundle',test('reference-actions'));
  assert(groups().length===1&&groups()[0].members.join(',')==='a,b','Bundle from track headers failed');
  await tap(test('reference-selection-menu'));
  await until(()=>test('reference-selection-popup')?.style.visibility==='visible','Selection actions not visible');
  const menu=test('reference-selection-popup');
  const bounds=menu.getBoundingClientRect();
  assert(bounds.left>=0&&bounds.top>=0&&bounds.bottom<=innerHeight,'Selection popup clipped');
  await click('Rename bundle',menu);
  await set('Reference bundle name','เรือออกจากท่า');
  await click('Rename',get('dialog[open]'));
  await until(()=>groups()[0]?.name==='เรือออกจากท่า','Rename bundle failed');
  await click('Undo');
  assert(groups()[0].name==='Bundle 1','Undo rename');
  await click('Undo');
  assert(groups().length===0,'Undo header bundle');
  await set('Timeline playhead','2');
  await key('i','KeyI');
  await set('Timeline playhead','3');
  await key('o','KeyO');
  await click('Select In/Out');
  await click('Bundle In/Out only');
  assert(groups().length===1&&groups()[0].inFrame===48&&groups()[0].outFrame===72,'Partial bundle ignored marks');
  await click('Undo');
  assert(groups().length===0&&start('a')===24&&start('b')===48,'Partial bundle survived Undo');
  await key('x','KeyX',{altKey:true});
  await set('Timeline playhead','0');
  await tap(ref('a'));
  await tap(ref('b'),{shiftKey:true});
  await tap(ref('c'),{ctrlKey:true});
  await tap(ref('c'),{metaKey:true});
  assert(ref('b').getAttribute('aria-pressed')==='true'&&ref('c').getAttribute('aria-pressed')==='false','Multi-selection toggle');
  await key('g','KeyG',{metaKey:true});
  assert(groups().length===1&&groups()[0].members.length===2,'Group shortcut failed');
  await click('Collapse Bundle 1');
  assert(test('reference-bundle')&&!ref('b')&&!ref('a')&&ref('c'),'Collapsing a bundle hid shared guides or left duplicate members');
  await click('Duplicate selected references');
  assert(groups().length===2&&document.querySelectorAll('[data-testid="reference-region"]').length===1,'Duplicating a folded shot expanded member lanes');
  await click('Undo');
  await click('Expand all bundles');
  assert(ref('a')&&ref('b'),'Could not reopen member tracks');
  const zoom=parseFloat(ref('a').style.width)/3;
  await drag(ref('b'),zoom*2,0,undefined,false,true);
  assert(start('a')===24&&start('b')===48,'Escape committed a group drag');
  await drag(ref('b'),zoom*2);
  assert(start('a')===72&&start('b')===96&&start('c')===0,'Member drag split a group');
  await click('Undo');
  assert(start('a')===24&&groups().length===1,'Drag and grouping shared history');
  await click('Redo');
  await drag(test('reference-bundle'),zoom);
  assert(start('a')===96&&start('b')===120,'Bundle drag failed');
  await key('d','KeyD',{metaKey:true});
  assert(groups().length===2&&groups()[0].id!==groups()[1].id,'Independent duplication failed');
  const other=groups()[1];
  await click('Collapse all bundles');
  await drag(test('reference-bundle-band'),10*zoom,8,zoom*2);
  assert(document.querySelectorAll('[data-testid="reference-bundle"][aria-pressed="true"]').length===2,'Marquee missed folded shots');
  await click('Expand all bundles');
  await drag(test('reference-bundle'),-zoom);
  assert(start('a')===72&&groups()[1].inFrame===other.inFrame,'Moving first shot moved second');
  const bar=test('reference-bundle').getBoundingClientRect(),loose=ref('c').getBoundingClientRect();
  await drag(ref('c'),bar.left+bar.width/2-loose.left-loose.width/2,bar.top+bar.height/2-loose.top-loose.height/2);
  assert(groups()[0].members.includes('c')&&start('c')===72,'Drag-to-add did not bind at shot');
  await tap(ref('c'),{shiftKey:true});
  assert(ref('c').getAttribute('aria-pressed')==='false','Cannot deselect one member');
  await click('Deselect');
  await tap(ref('c'),{metaKey:true});
  await tap(test('ungroup-references'));
  assert(groups()[0].members.length===2&&ref('c'),'Detach deleted media');
  await tap(ref('a'),{ctrlKey:true});
  await tap(test('bundle-references'));
  assert(groups()[0].members.length===3,'Add to existing group');
  await drop(test('reference-bundle'),'Opening');
  assert(groups()[0].members.length===4&&tracks().length===4,'Drop from Library did not join bundle');
  await click('Undo');
  await click('Deselect');
  const firstLane=test('reference-lane');
  await drag(firstLane,4.5*zoom,56,zoom*2);
  assert(ref('a').getAttribute('aria-pressed')==='true'&&ref('b').getAttribute('aria-pressed')==='true'&&
    ref('c').getAttribute('aria-pressed')==='false','Marquee did not select across reference tracks');
  await key('Escape','Escape');
  assert(!get('[data-testid="reference-region"][aria-pressed="true"]'),'Escape did not deselect');
  await tap(ref('a'));
  await click('Use for shot');
  assert(Number((named('Timeline playhead') as HTMLInputElement).value)===3&&studio.sequence.shooting.directorState.spanSec===4,'Wrong shot range');
  await click('Tracks');
  await click('Lock reference track');
  await drag(ref('b'),zoom);
  assert(start('a')===72&&start('b')===96,'Partial move through locked track');
  assert(!actions().bundle&&!actions().unbundle,'Agent offered changing a locked bundle');
  await key('Delete','Delete');
  assert(groups()[0].members.length===3,'Partial delete through locked track');
  await tap(ref('a'));
  await click('Lock reference track');
  await key('Delete','Delete');
  assert(groups().length===1&&tracks().length===3&&studio.sequence.clips.length===1,'Deleting bundle changed tracks or film');
  await click('Undo');
  await tap(test('reference-bundle'));
  await key('G','KeyG',{metaKey:true,shiftKey:true});
  assert(groups().length===1&&ref('a')&&ref('c'),'Ungroup lost media');
  await click('Undo');
  await click('Select reference track Actor');
  await tap(named('Select reference track Light'),{shiftKey:true});
  assert(test('reference-actions').textContent.includes('2 tracks'),'Track multi-select missing');
  await key('Delete','Delete');
  await click('Delete tracks',get('dialog[open]'));
  await until(()=>tracks().length===1,'Selected track removal');
  await click('Undo');
  const before=JSON.stringify(groups());
  version++;studio.sequence=JSON.parse(JSON.stringify(studio.sequence));draw();await tick(100);
  await click('Shooting');
  await until(()=>document.querySelectorAll('[data-testid="reference-bundle"]').length===2,'Reload lost bundles');
  assert(JSON.stringify(groups())===before,'Membership changed on reload');
  await tap(ref('a'));
  await set('Timeline playhead','0');
  await click('Final Video');
  await set('Video take target','V3');
  await until(()=>studio.sequence.shooting.directorState?.target==='V3','V3 not saved on take');
  await tap(test('shooting-tab-start-end'));
  await until(()=>test('ai-gen-start-end-box'),'No Start + End tab');
  assert(!test('ai-gen-fill-gap-box')&&test('ai-gen-target-V3').getAttribute('aria-pressed')==='true','Gap or wrong target');
  await set('Timeline generation prompt','A boat sails into view.');
  await set('Use reference image for start','Opening');
  assert((get('[alt="Start frame"]') as HTMLImageElement).src===assets[0].url,'Selected bundle still did not bind');
  assert(test('timeline-gen-submit').matches(':disabled'),'Allowed missing end frame');
  const anchor=test('ai-gen-anchor-time').textContent;
  await set('Timeline playhead','2');
  await click('Capture end frame at playhead');
  await until(()=>get('[alt="End frame"]'),'Capture missing');
  assert(captures.length&&test('ai-gen-anchor-time').textContent===anchor&&get('[alt="Start frame"]'),'Scrubbing changed anchor or cleared start');
  await click('Swap');
  assert((get('[alt="End frame"]') as HTMLImageElement).src===assets[0].url,'Swap did not move both images');
  await drop(test('pair-end'),'Closing');
  await set('Duration','4');
  await tap(test('timeline-gen-submit'));
  await until(()=>request,'No paired frame submission');
  assert(request.first_frame_url==='/projects/ref/frame.png'&&request.last_frame_url===assets[1].url&&
    Number(request.duration)===4&&request.__gapFrameKeys.length===2,'Start or end or duration lost');
  await complete('result');
  assert(studio.sequence.clips.length===1&&studio.sequence.overlays?.[0]?.track===1&&studio.sequence.overlays[0].offset===0&&
    studio.sequence.overlays[0].end===4,'V3 placement moved or replaced base picture');
  await click('Undo');
  assert(!studio.sequence.overlays?.length&&test('timeline-gen-job-card').textContent.includes('Ready'),'Undo did not reopen result');
  await click('Redo');
  assert(studio.sequence.overlays?.length===1&&test('timeline-gen-job-card').textContent.includes('Inserted'),'Redo lost result');
  await tap(test('timeline-gen-submit'));
  await complete('another');
  assert(studio.sequence.overlays.length===2&&studio.sequence.overlays[1].track===2&&test('timeline-gen-job-card').textContent.includes('Inserted'),'Second result not placed on V4');
  await click('Undo');
  assert(studio.sequence.overlays.length===1&&test('timeline-gen-job-card').textContent.includes('Ready'),'Undo did not return manual placement');
  await tap(test('pair-place-above'));
  assert(studio.sequence.overlays.length===2&&studio.sequence.overlays[1].track===2&&studio.sequence.overlays[1].offset===0,
    'Manual New video track did not place the result back at its anchor');
  await click('Undo');
  await click('+V2',test('timeline-gen-job-card'));
  assert(studio.sequence.overlays.length===2&&studio.sequence.overlays[1].track===0,'Manual layer re-target failed');
  const shotBars=()=>document.querySelectorAll<HTMLElement>('[data-testid="reference-bundle"]');
  await tap(shotBars()[0]);
  await click('Use for shot');
  assert(test('ai-gen-anchor-time').textContent==='00:03:00','Use for shot did not pin start');
  await set('Use reference image for start','Opening');
  await set('Use reference image for end','Closing');
  await set('Timeline playhead','10');
  assert(test('ai-gen-anchor-time').textContent==='00:03:00'&&get('[alt="End frame"]'),'Scrub outside shot changed draft');
  await tap(shotBars()[1]);
  await click('Use for shot');
  assert(!get('[alt="Start frame"]')&&!get('[alt="End frame"]')&&test('timeline-gen-submit').matches(':disabled'),
    'New shot reused another shot’s pair');
  assert(test('ai-gen-anchor-time').textContent==='00:08:00','Next shot kept old anchor');
  await set('Use reference image for start','Closing');
  await tap(shotBars()[0]);
  await click('Use for shot');
  assert((get('[alt="Start frame"]') as HTMLImageElement)?.src===assets[0].url&&
    (get('[alt="End frame"]') as HTMLImageElement)?.src===assets[1].url,'Returning to first shot lost the pair');
  await tap(test('shooting-tab-fit-gap'));
  await tap(test('ai-gen-mode-start-frame'));
  assert(test('ai-gen-start-frame-box')&&!test('ai-gen-start-end-box'),'Start mode failed');
  await tap(test('ai-gen-mode-start-end'));
  assert(test('ai-gen-start-end-box')&&get('[alt="End frame"]'),'Lost frame pair during mode switch');
  await tap(test('shooting-tab-fit-gap'));
  assert(test('ai-gen-fill-gap-box')&&!test('ai-gen-start-end-box'),'Fill gap mode changed');
  if(failure)throw Error(failure);
  root.unmount();
}
void run().then(()=>{document.body.textContent='REFERENCE_UI_PASS';},e=>{document.body.textContent='REFERENCE_UI_FAIL '+String(e);});
