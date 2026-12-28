import React from 'react';
import {createRoot} from 'react-dom/client';
import {ProductionStudio} from '../src/components/ProductionStudio';
import {emptyStudio,type ProductionLibrary} from '../src/models/assets';
import {validateStudio} from '../src/models/production';
import {previewRecipeSignature,sequencePreviewProtocol} from '../src/models/sequencePreview';
import {attributes,replaceClip} from '../src/models/editing';
import {editingFixture} from './editing-fixture';

declare const SEQUENCE_PREVIEW_URL:string;
const {q,assets}=editingFixture();
for(const a of assets)if(a.kind==='video')a.url=SEQUENCE_PREVIEW_URL;
let data:ProductionLibrary={schemaVersion:1,revision:1,studio:{...emptyStudio(),sequence:q},assets};
const host=document.createElement('div');
document.body.append(host);
const root=createRoot(host);
let failure='';
window.addEventListener('error',e=>{failure=e.error?.stack??e.message;});
globalThis.fetch=async (url,init)=>{
  const path=String(url);
  if(path.endsWith('/preview-capabilities'))return Response.json({previewProtocol:sequencePreviewProtocol});
  if(path.endsWith('/waveform')){
    const {start}=JSON.parse(String(init.body));
    const peaks=Array.from({length:6000},(_,i)=>Math.abs(Math.sin(.007*i))*(.04+Math.abs(Math.sin(.21*i))*.1));
    return Response.json({start,step:.002,peaks});
  }
  if(path.endsWith('/meters')){
    const {range,sequence}=JSON.parse(String(init.body));
    if(!sequence?.trackStates?.A1?.department)throw Error('Missing route');
    const pair={lufs:-17.1,peak:-2.1};
    return Response.json({from:range?.from??0,to:range?.to??480000,ducked:true,strips:{A1:pair,V1:pair,Master:pair}});
  }
  if(path.endsWith('/gap-frame')){
    const frame=JSON.parse(String(init.body));
    const canvas=document.createElement('canvas');canvas.width=160;canvas.height=90;
    const ctx=canvas.getContext('2d')!;
    ctx.fillStyle='#060606';ctx.fillRect(0,0,160,90);
    ctx.fillStyle='#ffffff';ctx.fillRect(frame.time>2&&frame.time<3?60:50,30,20,20);
    return new Response(await new Promise<Blob>(resolve=>canvas.toBlob(resolve)),{headers:{'Content-Type':'image/png'}});
  }
  if(path.endsWith('/production'))return Response.json(data);
  if(path.endsWith('/studio')){
    const request=JSON.parse(String(init?.body));
    try{validateStudio(request.studio,assets);}catch(e){failure=String(e);}
    data={...data,studio:request.studio,revision:data.revision+1};
    return Response.json(data);
  }
  if(path.endsWith('/preview')){
    const {sequence}=JSON.parse(String(init?.body));
    return Response.json({id:'ed-preview',status:'completed',progress:100,url:SEQUENCE_PREVIEW_URL,previewProtocol:sequencePreviewProtocol,recipeSignature:previewRecipeSignature(sequence),renderedDuration:10});
  }
  return new Response(null,{status:404});
};
const get=(selector:string)=>document.querySelector<HTMLElement>(selector);
const button=(label:string)=>[...document.querySelectorAll('button')].find(b=>!b.disabled&&(b.getAttribute('aria-label')===label||b.textContent?.trim()===label));
const tick=(ms=0)=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(test:()=>unknown,what:string){
  for(let i=0;i<150;i++){
    if(failure)throw Error(failure);
    if(test())return;
    await tick(20);
  }
  throw Error(what+' • '+document.body.innerText.slice(0,950));
}
async function click(label:string){await until(()=>button(label),label);button(label)!.click();await tick();}
function key(key:string,options:KeyboardEventInit={},target:EventTarget=document.body){
  const event=new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true,...options});
  target.dispatchEvent(event);return event.defaultPrevented;
}
function change(label:string,value:string){
  const field=get('[aria-label="'+label+'"]') as HTMLInputElement;
  if(!field)throw Error('Missing '+label);
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field),'value')!.set!.call(field,value);
  field.dispatchEvent(new Event(field.tagName==='SELECT'?'change':'input',{bubbles:true}));
}
const clip=(i=1)=>document.querySelectorAll<HTMLElement>('[data-testid="timeline-clip"]')[i];
const metrics:string[]=[];
async function run(){
  localStorage.setItem('mediakie-background-preview','0');
  root.render(<ProductionStudio active editOnly projectId="editing-test" logs={[]} onGenerate={async()=>{throw Error('Unexpected generation');}}/>);
  await until(()=>clip(2),'Fixture not ready');
  clip().click();await tick(100);
  const scrubs:number[]=[];
  for(let i=0;i<18;i++){
    const t=performance.now();
    change('Timeline playhead',String((96+i%2*2)/24));
    await tick();
    scrubs.push(performance.now()-t);
  }
  scrubs.sort((a,b)=>a-b);
  metrics.push('scrub dispatch to next task p50 '+scrubs[9].toFixed(1)+'ms p95 '+scrubs[17].toFixed(1)+'ms');
  const action=async(i=1)=>{
    clip(i).dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:200,clientY:100}));
    await until(()=>button('Replace…'),'Context menu');
  };
  const getX=()=>clip(2).getBoundingClientRect().left;
  const right=getX();
  const dataTransfer=new DataTransfer();
  dataTransfer.setData('application/x-mediakie-asset','B2');
  clip().dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer}));
  await until(()=>get('dialog[open]'),'Replace from drop');
  await click('From End');
  if(!get('dialog')?.innerText.includes('[24, 72)'))throw Error('Source preview');
  await click('Picture only');
  await click('Apply Replace');
  await until(()=>clip().textContent?.includes('B2'),'Replace asset');
  if(getX()!==right)throw Error('C moved');
  await until(()=>data.studio.sequence.clips[1].cameraAudio?.assetId==='B','Saved original audio');
  key('z',{metaKey:true});
  await until(()=>!clip().textContent?.includes('B2'),'Undo replacement');
  await action();
  await click('Precision Trim…');
  await click('Roll Out');
  change('Trim frames','4');await tick();
  if(key('ArrowDown',{},get('[aria-label="Trim frames"]')!))throw Error('Hijacked input');
  await until(()=>get('dialog [data-right-frame="124"]'),'Roll preview');
  await click('Apply Precision Trim');
  await until(()=>getX()>right,'Roll cut');
  key('z',{metaKey:true});await until(()=>getX()===right,'Undo roll');
  change('Track height','96');
  await until(()=>get('[data-testid="video-track"]')?.offsetHeight===128,'Track height');
  if(get('[data-testid="track-header-V1"]')?.offsetHeight!==128)throw Error('Misaligned tracks');
  change('Track height','64');
  change('Timeline playhead','4');
  await tick();
  if(!key('ด',{code:'KeyF',shiftKey:true}))throw Error('Thai Match Frame');
  await until(()=>get('[data-testid="library-source-preview"]'),'Source preview');
  await click('Back to timeline');
  if(!key('ArrowDown'))throw Error('Next cut');
  await until(()=>Number((get('[aria-label="Timeline playhead"]') as HTMLInputElement)?.value)===5,'Cut at 120');
  key('ArrowUp');await tick();
  key('ผ',{code:'KeyZ',shiftKey:true});await tick();
  await action();
  await click('Replace…');
  change('Replacement source','B2');await tick();
  await click('Add as Take');
  await click('Apply Replace');
  await until(()=>get('aside[aria-label="Take comping"]'),'Expand existing Comp');
  await until(()=>data.studio.sequence.clips[1].takeStack?.imports?.length===2,'Saved Add as Take');
  key('z',{metaKey:true});await tick();
  clip(0).click();await tick();
  change('Position X','12');await tick();
  await action(0);
  await click('Copy Attributes');
  clip().click();await tick();
  clip(2).dispatchEvent(new MouseEvent('click',{bubbles:true,metaKey:true}));await tick();
  await action(2);
  await click('Paste Attributes…');
  await click('Stretch keys');
  await click('Apply Paste Attributes');
  await until(()=>data.studio.sequence.clips.slice(1).every(c=>c.x===12),'Multi-paste');
  key('z',{metaKey:true});
  await until(()=>data.studio.sequence.clips.slice(1).every(c=>!c.x),'Undo both targets');
  clip().click();await tick();
  change('Timeline playhead','3');await tick();
  await click('Toggle Rotation keyframe');
  change('Timeline playhead','4');await tick();
  change('Rotation value','80');await tick();
  change('Timeline playhead','3');await tick();
  button('Toggle Rotation keyframe')!.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}));
  await click('Ease In');
  await click('Apply keyframes');
  change('Timeline playhead','3.5');await tick();
  await until(()=>(get('[aria-label="Rotation value"]') as HTMLInputElement)?.value==='20','Interpolated rotation');
  await until(()=>data.studio.sequence.clips[1].visualKeys?.rotation?.[0].curve==='Ease In','Curve save');
  await click('Keyframe curves…');
  change('Keyframe cursor','0');await tick();
  await click('Custom Bézier');
  change('Bézier X1','0.22');await tick();
  await click('Copy key');
  change('Keyframe cursor','8');await tick();
  await click('Paste key');
  await click('Delete key');
  await click('Apply keyframes');
  await until(()=>data.studio.sequence.clips[1].visualKeys?.rotation?.[0].curve?.[0]===.22,'Custom Bézier');
  const marker=get('[aria-label="Keyframe Rotation · 24f"]')!;
  if(!marker)throw Error('Missing marker');
  const start=marker.getBoundingClientRect().left,delta=clip().offsetWidth/8;
  marker.setPointerCapture=()=>{};
  for(const [type,clientX] of [['pointerdown',start],['pointermove',start+delta],['pointerup',start+delta]] as const){
    marker.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerId:9,clientX}));await tick();
  }
  await until(()=>get('[aria-label="Keyframe Rotation · 30f"]'),'Move key');
  key('z',{metaKey:true});
  await until(()=>get('[aria-label="Keyframe Rotation · 24f"]'),'Undo key drag');
  change('Timeline playhead','1');await tick();key('i');await tick();
  change('Timeline playhead','8');await tick();key('o');await tick();
  change('Timeline playhead','4');await tick();
  const io=get('[data-testid="timeline-io-range"]').style.cssText;
  await click('Compare cuts…');
  await until(()=>get('[data-left-frame="71"][data-right-frame="72"]'),'Left seam');
  const canvas=()=>get('[data-testid="cut-image"]') as HTMLCanvasElement;
  await until(()=>canvas()?.width===320,'Decoded two-up');
  await click('Difference');
  const value=()=>canvas().getContext('2d')!.getImageData(55,34,1,1).data[0];
  await until(()=>canvas().width===160&&value()===0,'Difference of identical frames');
  await click('Outgoing cut');
  await until(()=>get('[data-left-frame="119"][data-right-frame="120"]')&&value()>220,'Shifted pixels');
  await click('Onion Skin');change('Onion Skin amount','30');await tick();
  await until(()=>value()>76&&value()<85,'Onion skin blend');
  await click('Wipe');change('Wipe amount','50');await tick();
  await until(()=>value()<10,'Wipe');
  await click('Blink A/B');
  await click('Incoming cut');
  change('Before cut','0.5');change('After cut','0.5');await tick();
  await click('Play Around Cut');
  await until(()=>button('Pause loop')&&get('[data-testid="sequence-player"]'),'Loop playback');
  const video=get('[data-testid="sequence-player"]') as HTMLVideoElement;
  const began=performance.now();
  let prior=0,wraps=0;
  for(let i=0;i<150&&wraps<2;i++){
    await tick(25);
    if(video.currentTime+.2<prior)wraps++;
    prior=video.currentTime;
  }
  if(wraps!==2)throw Error('Loop stopped '+wraps+' '+video.currentTime+' '+document.body.innerText.slice(-310));
  metrics.push('two 1s loop cycles '+Math.round(performance.now()-began)+'ms');
  await click('Pause loop');
  await until(()=>button('Blink A/B')?.getAttribute('aria-pressed')==='true','Viewer mode preserved');
  await click('Close comparison');
  await until(()=>Number((get('[aria-label="Timeline playhead"]') as HTMLInputElement).value)===4&&get('[data-testid="timeline-io-range"]').style.cssText===io,'Restore I/O');
  if(failure)throw Error(failure);
  for(const id of ['B2','B4','B5','B6']){
    await action();
    await click('Replace…');change('Replacement source',id);await tick();
    await click('Add as Take');await click('Apply Replace');
    await until(()=>get('aside[aria-label="Take comping"]'),'Added '+id);
  }
  const edited=()=>data.studio.sequence.clips[1];
  await until(()=>edited().takeStack?.imports?.length===5,'Save five takes');
  const playTime=()=>Number((get('[aria-label="Timeline playhead"]') as HTMLInputElement)?.value);
  change('Timeline playhead','4');await tick();
  const before=JSON.stringify(edited()),cAt=getX();
  await click('Audition…');
  const trials:number[]=[];
  const actual=(key:string,i:number)=>get('[data-testid="take-'+key+'"]')?.textContent.includes('Take '+i+' ·');
  for(let i=1;i<=5;i++){
    const start=performance.now();
    await click('Try Take '+i);
    await until(()=>actual('picture',i),'Take '+i+' selected');
    trials.push(performance.now()-start);
    if(playTime()!==4)throw Error('Audition moved off 96');
  }
  metrics.push('5 Take choices at 96f, p50 '+trials.sort((a,b)=>a-b)[2].toFixed(1)+'ms');
  await click('A · Current');
  if(!actual('picture',1))throw Error('A lost original');
  await click('B · Try');await click('Favorite Take 3');await click('Reject Take 4');
  await click('Cancel audition');await tick(250);
  if(playTime()!==4||before!==JSON.stringify(edited()))throw Error('Cancel changed saved clip or playhead');
  await click('Audition…');
  await click('Picture only');await click('Try Take 3');
  await click('Audio only');await click('Try Take 5');
  await click('Favorite Take 3');await click('Reject Take 4');
  if(!actual('picture',3)||!actual('sound',5))throw Error('Independent takes');
  const live=()=>get('[data-testid="sequence-player"]')&&!(get('[data-testid="sequence-player"]') as HTMLVideoElement).paused;
  await click('Loop Takes');await until(live,'Live audition');
  await tick(200);
  const oldTime=playTime();
  await click('A · Current');await until(live,'A resumed');
  if(Math.abs(playTime()-oldTime)>.4)throw Error('A drift on reload');
  await click('B · Try');await until(live,'B resumed');
  await tick(1200);
  if(playTime()<3||playTime()>=5)throw Error('Outside B in loop');
  await click('Pause Takes');await click('Apply B');
  await until(()=>edited().takeStack?.ratings?.length===2&&edited().cameraAudio?.takeStack,'Save decision');
  if(edited().takeStack.comps.length!==2||playTime()!==4||getX()!==cAt)throw Error('Comp or time drift after Apply B');
  key('z',{metaKey:true});
  await until(()=>before===JSON.stringify(edited()),'Undo audition');
  key('z',{metaKey:true,shiftKey:true});
  await until(()=>edited().takeStack?.ratings?.length===2,'Redo audition');
  await click('Sound edit');
  await until(()=>get('[data-testid="sound-source"]')?.textContent.includes('Take 5'),'Sound inspector follows the audio take');
  await until(()=>get('[data-testid="sound-lane"]')?.textContent.includes(assets.find(a=>a.id==='B6').name),'Waveform label follows the audio take');
  (get('[data-testid="sound-edit-panel"] button') as HTMLButtonElement).click();await tick();
  if(failure)throw Error(failure);
  const originalLayer={id:'alternate',assetId:'B5',offset:3.5,start:.25,end:1.25,volume:.6,track:0,disabled:true,x:7};
  data={...data,revision:data.revision+1,studio:{...data.studio,sequence:{...data.studio.sequence,overlays:[originalLayer]}}};
  root.render(<div key="stack-test" style={{height:"100%"}}><ProductionStudio active editOnly projectId="editing-test" logs={[]} onGenerate={async()=>{throw Error('Unexpected generation');}}/></div>);
  const overlay=()=>get('[data-testid="timeline-overlay-clip"]');
  await until(()=>overlay()&&clip(),'Reload layered shot');
  clip().click();await tick();
  overlay().dispatchEvent(new MouseEvent('click',{bubbles:true,metaKey:true}));await tick();
  await click('Stack as Takes…');
  await until(()=>get('dialog[aria-label="Stack selected clips"]')?.textContent.includes('24f'),'Actual intersection');
  await click('Keep timeline overlap');
  await until(()=>!overlay()&&edited().stackOrigin,'Parked layer');
  await click('Unstack…');await click('Restore originals');
  await until(()=>overlay()&&data.studio.sequence.overlays?.length===1,'Restored layer');
  if(JSON.stringify(data.studio.sequence.overlays[0])!==JSON.stringify(originalLayer))throw Error('Layer settings lost');
  key('z',{metaKey:true});await until(()=>!overlay(),'Unstack undo');
  if(failure)throw Error(failure);
  await until(()=>!!edited().stackOrigin,'Wait for stack undo save');
  data={...data,revision:data.revision+1,studio:{...emptyStudio(),sequence:q}};
  const boot=(id:string)=>root.render(<div key={id} style={{height:'100%'}}><ProductionStudio active editOnly projectId="editing-sound-test" logs={[]} onGenerate={async()=>{throw Error('Unexpected generation');}}/></div>);
  boot('wave-test');await tick(160);
  await until(()=>clip(2),'Reload for sound');
  clip().click();await tick();
  change('Timeline playhead','4');await tick();
  const oldLeft=getX();
  const num=async(label:string,n:number)=>{
    const field=get('[aria-label="'+label+'"]') as HTMLInputElement;
    if(!field)throw Error('Missing number '+label);
    field.focus();await tick();
    if(key('Delete',{},field)||key('v',{},field))throw Error('Shortcut in numeric field');
    change(label,String(n));await tick();field.blur();await tick();
  };
  await click('Sound edit');
  const wave=get('[data-testid="sound-lane"]');
  await until(()=>wave?.querySelectorAll('canvas').length>=4,'Camera + cue waveforms');
  const x0=clip().getBoundingClientRect().left,w=clip().getBoundingClientRect().width;
  wave.setPointerCapture=()=>{};
  async function pointer(name:string,dx=0,dy=0,shiftKey=false){
    const handle=get('[aria-label="'+name+'"]');
    if(!handle)throw Error('Missing handle '+name);
    const rect=handle.getBoundingClientRect();
    for(const [target,type,n] of [[handle,'pointerdown',0],[wave,'pointermove',1],[wave,'pointerup',1]] as const){
      target.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerId:11,clientX:rect.left+8+n*dx,clientY:rect.top+8+n*dy,shiftKey}));await tick();
    }
  }
  await num('Sound head frames',-6);
  await until(()=>edited().audioEdges?.head===-6,'J-cut numeric');
  if(data.studio.sequence.clips[0].audioEdges?.tail!==-6)throw Error('Missed paired cut');
  await pointer('Drag sound end',w/8);
  await until(()=>edited().audioEdges?.tail===6,'L-cut drag');
  await pointer('Drag start crossfade',w/16);
  await until(()=>edited().audioJoin?.frames===6,'Crossfade drag');
  change('Crossfade shape','Linear');await tick();
  await num('Clip gain dB',-4.5);
  await until(()=>edited().audioJoin?.curve==='Linear'&&edited().clipGainDb===-4.5,'Gain + Linear');
  const addPoint=async(fraction:number,y:number)=>{
    const point={bubbles:true,clientX:x0+w*fraction,clientY:wave.getBoundingClientRect().top+y};
    wave.dispatchEvent(new PointerEvent('pointerdown',point));
    wave.dispatchEvent(new MouseEvent('dblclick',point));
    await tick();
  };
  await addPoint(.25,70);await addPoint(.75,60);
  await until(()=>edited().volumeKeys?.length===2,'Two points');
  const oldKeys=edited().volumeKeys;
  await pointer('Volume point 1',0,0,true);
  await pointer('Volume point 1',w/12,-7);
  await until(()=>edited().volumeKeys?.[1].value>oldKeys[1].value,'Multi-point drag');
  for(const i of [0,1])if(Math.round(24*(edited().volumeKeys[i].time-oldKeys[i].time))!==4)throw Error('Key shift drift');
  if(getX()!==oldLeft||playTime()!==4)throw Error('Waveform moved picture');
  await tick(200);
  const firstKey=get('[aria-label="Volume point 1"]');
  key('Delete',{},firstKey);
  await until(()=>!edited().volumeKeys&&clip(2),'Key delete without deleting clip');
  key('z',{metaKey:true});
  await until(()=>edited().volumeKeys?.length===2,'Undo point delete');
  await click('Resync');await until(()=>!edited().audioEdges&&!edited().audioJoin,'Resync');
  key('z',{metaKey:true});await until(()=>edited().audioJoin?.frames===6,'Undo resync');
  await click('Close sound edit');
  await click('Mixer');
  change('A1 routing','Ambience');await tick();
  change('V1 fader','77');await tick();
  await num('V1 pan value',-12);
  await click('Mute A1');await click('Solo V1');
  await until(()=>data.studio.sequence.trackStates?.A1?.muted&&data.studio.sequence.trackStates?.V1?.solo,'Strip mute/solo');
  if(data.studio.sequence.trackStates.V1.pan!==-12||data.studio.sequence.trackStates.V1.fader!==.77)throw Error('Strip controls lost');
  await click('Measure full mix');
  await until(()=>get('[data-testid="levels-Master"]')?.innerText.includes('-17.1'),'Mixer scan');
  await tick(300);
  await click('Solo V1');await until(()=>!get('[data-testid="levels-Master"]'),'Outdated readings');
  await click('Mute A1');
  await until(()=>!data.studio.sequence.trackStates.A1.muted,'Unmute');
  await click('Close mixer');
  boot('wave-restore');await tick(200);await until(()=>clip(2),'Reload audio');
  clip().click();await tick();await click('Sound edit');
  await until(()=>get('[aria-label="Volume point 2"]')&&(get('[aria-label="Crossfade frames"]') as HTMLInputElement)?.value==='6','Restore saved audio');
  await click('Mixer');await tick();
  if((get('[aria-label="A1 routing"]') as HTMLSelectElement)?.value!=='Ambience')throw Error('A1 routing lost');
  const still=replaceClip(q,'B',assets.find(a=>a.id==='ref')!,assets,{mode:'From Start',keep:attributes,pictureOnly:true}).sequence;
  data={...data,revision:data.revision+1,studio:{...emptyStudio(),sequence:still}};
  boot('still-camera');await tick(180);await until(()=>clip(2),'Replace with a still picture only');
  clip().click();await tick();await click('Sound edit');
  const cameraName=assets.find(a=>a.id==='B')!.name;
  await until(()=>get('[data-testid="sound-source"]')?.textContent.includes(cameraName)&&
    get('[data-testid="sound-lane"]')?.querySelectorAll('canvas').length>=4,'Still over original camera sound');
  await num('Sound head frames',-6);
  await until(()=>edited().assetId==='ref'&&edited().cameraAudio?.assetId==='B'&&edited().audioEdges?.head===-6,'J-cut under still');
  metrics.push('J/L, crossfade, multi-key drag, Undo, Mixer, reload, still + retained take audio');
  if(failure)throw Error(failure);

  root.unmount();
}
void run().then(()=>{document.body.textContent='EDITING_UI_PASS '+metrics.join(' • ');},error=>{document.body.textContent='EDITING_UI_FAIL '+String(error);});
