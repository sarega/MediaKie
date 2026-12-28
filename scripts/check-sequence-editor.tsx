import React from 'react';
import {previewRecipeSignature,sequencePreviewProtocol} from '../src/models/sequencePreview';
import {sequenceDuration} from '../src/models/sequence';
import {centeredSliderPosition,clipSpeedRange} from '../src/models/clipControls';
import {createRoot} from 'react-dom/client';
import {ProductionStudio} from '../src/components/ProductionStudio';
import {emptyStudio,type ProductionLibrary} from '../src/models/assets';
declare const SEQUENCE_PREVIEW_URL:string;
let playCalls=0;HTMLMediaElement.prototype.play=async()=>{playCalls++;}; // Transport UI checks use a valid fixture without advancing its clock.

const host = document.createElement('div');
document.body.append(host);
const root = createRoot(host);
let data:ProductionLibrary = {schemaVersion:1,revision:1,studio:emptyStudio(),assets:[
  {id:'red',name:'Generated A',generationPrompt:{original:'Tracking shot near the pier'},kind:'video',role:'video',source:'generated',tags:[],createdAt:'2026-04-04T08:10:00Z',url:'/library/red.mp4',metadata:{duration:2}},
  {id:'blue',name:'Imported B',kind:'video',role:'video',source:'imported',tags:[],createdAt:'2026-04-04T15:09:00+07:00',url:'/library/blue.mp4',metadata:{duration:3}},
  {id:'music',name:'Music',kind:'audio',role:'music',source:'imported',tags:[],createdAt:'2026-04-04T08:05:00Z',url:'/music.wav',metadata:{duration:2}},
]};
let renderRevision:number|undefined;
let previewRequests=0;let capabilityRequests=0;let legacyBackend=false;
globalThis.fetch = async (url,init)=>{
  const path = String(url);
  if(path.startsWith('/api/media/scenes?'))return Response.json({cuts:[1.5]});
  if(path.endsWith('/production'))return Response.json(data);
  if(path.endsWith('/api/shared-library'))return Response.json({assets:[],warnings:[]});
  if(path.endsWith('/studio')){
    const request = JSON.parse(String(init?.body));
    if(request.revision!==data.revision)return Response.json({error:'Conflict'},{status:409});
    data = {...data,studio:request.studio,revision:data.revision+1};
    return Response.json(data);
  }
  if(path.endsWith('/assets/trash')){
    const request = JSON.parse(String(init?.body));
    if(request.revision!==data.revision)return Response.json({error:'Conflict'},{status:409});
    data = {...data,assets:data.assets.filter(a=>!request.assetIds.includes(a.id)),revision:data.revision+1};
    return Response.json({...data,logs:[]});
  }
  if(path.endsWith('/sequence/export')){
    renderRevision = JSON.parse(String(init?.body)).revision;
    return Response.json({id:'test-render',status:'rendering',progress:0});
  }
  if(path.endsWith('/sequence/preview-capabilities')){capabilityRequests++;return legacyBackend?new Response('<html>old server</html>'):Response.json({previewProtocol:sequencePreviewProtocol});}
  if(path.endsWith('/sequence/preview')){previewRequests++;const sequence=JSON.parse(String(init?.body)).sequence;return Response.json({id:'preview-render-'+previewRequests,status:'completed',progress:100,url:SEQUENCE_PREVIEW_URL,previewProtocol:sequencePreviewProtocol,recipeSignature:previewRecipeSignature(sequence),renderedDuration:sequenceDuration(sequence.clips,sequence.fps)});}
  if(path.endsWith('/export/test-render'))return Response.json({id:'test-render',status:'completed',progress:100,url:'/library/output.mp4'});
  return new Response(null,{status:404});
};

function show(active=true) {
  root.render(<ProductionStudio active={active} editOnly projectId="sequence-test" logs={[]} onGenerate={async()=>{throw new Error('Unexpected generation');}}/>);
}
const button = (label:string) => [...host.querySelectorAll('button')].find(item=>!item.matches(':disabled') &&
  (item.getAttribute('aria-label')===label||item.textContent?.trim()===label));
async function until(test:()=>unknown,message:string) {
  for(let count=0;count<130;count++){
    if(test())return;
    await new Promise(resolve=>setTimeout(resolve,20));
  }
  throw new Error(message);
}
function shortcut(key:string,options:KeyboardEventInit={},target:EventTarget=document.body){
  const event=new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true,...options});
  target.dispatchEvent(event);
  return event.defaultPrevented;
}
async function click(label:string) {
  await until(()=>button(label),'Missing action '+label);
  button(label)!.click();
}
async function run() {
  localStorage.setItem('mediakie-background-preview','0');
  localStorage.removeItem('mediakie-editor-panel-layout-v1');
  show();
  await until(()=>host.querySelector('h2')?.textContent==='Video Editor','Dedicated editor did not open');
  if (button('Generate selected (0)')||host.querySelector('nav'))throw new Error('Editor includes generation controls');
  await click('Hide Project Library');
  await until(()=>!host.querySelector('aside'),'Library did not collapse');
  if(button('Show Project Library')?.getAttribute('aria-expanded')!=='false')throw new Error('Collapsed library is not accessible');
  root.render(<p>Another workspace</p>);
  await until(()=>!host.querySelector('h2'),'Editor did not unmount while folded');
  show();
  await until(()=>host.querySelector('h2')?.textContent==='Video Editor','Editor did not reopen');
  if(host.querySelector('aside')||!button('Show Project Library'))throw new Error('Collapsed Library preference did not survive reopening');
  await click('Show Project Library');
  await until(()=>host.querySelector('aside'),'Library did not reopen');
  await click('Preview Generated A');
  await until(()=>host.querySelector('[data-testid="library-source-preview"] video[controls]'),'Library source preview is not independently playable');
  if(!host.querySelector('[aria-label="Source details"]')?.textContent?.includes('Source FPS'))throw new Error('Source metadata panel is missing');
  if(!host.textContent?.includes('MP4 output · 720p · 24 fps'))throw new Error('Export FPS is not visible');
  if(host.querySelector('[data-testid="timeline-clip"]'))throw new Error('Previewing a Library asset added it to the timeline');
  await click('Back to timeline');
  await click('Browse timeline assets');
  await until(()=>host.querySelector('dialog[open] article'),'No full-size timeline browser');
  if(!host.querySelector('dialog[open] article')?.textContent?.includes('Generated A'))throw Error('Timeline browser ignored newest');
  await click('Audio');
  await until(()=>host.querySelectorAll('dialog[open] article').length===1&&button('Add to timeline · Music'),'Timeline browser did not filter audio');
  await click('Videos');
  await click('Add to timeline · Generated A');
  await until(()=>host.querySelectorAll('[data-testid="timeline-clip"]').length===1,'First clip was not added');
  await click('Preview Generated A');
  const savedPrompt=()=>host.querySelector<HTMLTextAreaElement>('[aria-label="Source details"] textarea[readonly]');
  await until(()=>savedPrompt()?.value==='Tracking shot near the pier','Missing source prompt');
  savedPrompt()!.focus();
  for(const key of ['Delete','Backspace']){
    if(!shortcut(key,{},savedPrompt()!)||!shortcut(key,{},document.body))throw Error('Source Delete leaked to browser history');
  }
  await new Promise(resolve=>setTimeout(resolve,40));
  if(host.querySelectorAll('[data-testid="timeline-clip"]').length!==1||!savedPrompt())throw Error('Delete in source preview removed a hidden selection');
  await click('Expand source preview');
  await until(()=>host.querySelector('[aria-label="Asset details"]'),'Cannot compare source in a larger view');
  await click('Close asset details');
  await click('Back to timeline');
  await click('Add Imported B to timeline');
  await until(()=>host.querySelectorAll('[data-testid="timeline-clip"]').length===2,'Second clip was not added: '+host.textContent);
  await click('Add Music to timeline');
  await until(()=>host.textContent?.includes('Audio tracks'),'Audio was not added');
  // Give synthetic copy gestures deterministic lane coordinates and pointer capture.
  const canvas=host.querySelector<HTMLElement>('[data-testid="timeline-canvas"]')!;
  const lane=(key:string)=>canvas.querySelector<HTMLElement>(`[data-copy-lane="${key}"]`)!;
  const pointer=(el:HTMLElement,type:string,x:number,y:number,altKey=false)=>
    el.dispatchEvent(new PointerEvent(type,{pointerId:81,button:0,bubbles:true,clientX:x,clientY:y,altKey}));
  const copyTo=(el:HTMLElement,to:string)=>{
    const lanes=Array.from(canvas.querySelectorAll<HTMLElement>('[data-copy-lane]'));
    lanes.forEach((row,i)=>row.getBoundingClientRect=()=>new DOMRect(0,i*64,1200,64));
    canvas.setPointerCapture=()=>{};
    const y=lane(to).getBoundingClientRect().top+30;
    pointer(el,'pointerdown',60,el.closest('[data-copy-lane]')!.getBoundingClientRect().top+30,true);
    pointer(canvas,'pointermove',150,y,true);
    pointer(canvas,'pointerup',150,y,true);
    lanes.forEach(row=>Reflect.deleteProperty(row,'getBoundingClientRect'));
  };
  const audioButton=()=>lane('a0').querySelector<HTMLButtonElement>('[data-clip-id]')!;
  audioButton().click();
  await until(()=>button('Audio fade in'),'Missing audio fades');
  for(const name of ['in','out']){
    const handle=button('Audio fade '+name)!;
    handle.setPointerCapture=()=>{};
    handle.hasPointerCapture=()=>true;
    pointer(handle,'pointerdown',120,5);
    pointer(handle,'pointermove',name==='in'?144:96,5);
    pointer(handle,'pointerup',name==='in'?144:96,5);
    await until(()=>Number(host.querySelector<HTMLInputElement>(`[aria-label="Fade ${name}"]`)?.value)>0,'Fade did not reach Details');
  }
  await click('Add audio track');
  await until(()=>lane('a1'),'Second audio lane missing');
  copyTo(audioButton(),'a1');
  await until(()=>lane('a1').querySelector('[data-clip-id][aria-pressed=true]'),'Audio copy missing');
  if(!audioButton()||Number(button('Audio fade in')?.getAttribute('aria-valuenow'))<=0)throw Error('Lost original or copied fade');
  await click('Undo');
  await until(()=>!lane('a1').querySelector('[data-clip-id]'),'Undo copy');
  await click('Undo');
  await until(()=>!lane('a1'),'Undo lane');
  await click('Undo');await new Promise(r=>setTimeout(r,50));await click('Undo');
  const videoButton=()=>lane('main').querySelector<HTMLElement>('[data-clip-id]')!;
  copyTo(videoButton(),'a0');
  if(lane('a0').querySelectorAll('[data-clip-id]').length!==1)throw Error('Video crossed into audio');
  copyTo(videoButton(),'v0');
  await until(()=>lane('v0').querySelector('[data-clip-id][aria-pressed=true]'),'Video copy missing');
  await click('Undo');
  await until(()=>!lane('v0').querySelector('[data-clip-id]'),'Undo video copy');
  const selectionCount=()=>host.querySelectorAll('[data-clip-id][aria-pressed="true"]').length;
  const pickClip=(i:number,mods:MouseEventInit={})=>host.querySelectorAll('[data-testid="timeline-clip"]')[i].dispatchEvent(new MouseEvent('click',{bubbles:true,...mods}));
  pickClip(0);
  await until(()=>selectionCount()===1,'Expected one clip');
  const editorGeometry=async()=>{
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    return ['editor-preview-panel','timeline-ruler-bar','timeline-canvas'].map(id=>{
      const {x,y,width,height}=host.querySelector<HTMLElement>(`[data-testid="${id}"]`)!.getBoundingClientRect();
      if(!width||!height)throw Error('Missing layout for '+id);
      return [x,y,width,height];
    });
  };
  const stable=await editorGeometry();
  const checkStable=async()=>{
    const next=await editorGeometry();
    if(JSON.stringify(next)!==JSON.stringify(stable))throw Error('Selection shifted editor '+JSON.stringify({stable,next}));
  };
  pointer(canvas,'pointerdown',5,5);
  pointer(canvas,'pointerup',5,5);
  await until(()=>selectionCount()===0&&host.querySelector('[data-testid="empty-inspector"]'),'Empty timeline click left the inspector populated');
  await checkStable();
  pickClip(0);
  await until(()=>selectionCount()===1,'Could not reselect clip');
  await checkStable();
  pickClip(1,{shiftKey:true});
  await until(()=>selectionCount()===2,'Shift must exclude audio');
  await checkStable();
  pickClip(0,{metaKey:true});
  await until(()=>selectionCount()===1,'Cmd removes one');
  pickClip(1,{ctrlKey:true});
  await until(()=>selectionCount()===0&&!host.querySelector('[aria-label="Quick clip volume"]'),'Cannot deselect last clip');
  shortcut('Delete');
  pickClip(1);
  await until(()=>selectionCount()===1,'Delete affected empty selection');
  shortcut('Escape');
  await until(()=>selectionCount()===0,'Escape left a clip selected');
  host.querySelector<HTMLButtonElement>('[data-testid="timeline-clip"]')!.click();
  await click('Move clip down');
  await until(()=>host.querySelector('[data-testid="timeline-clip"]')?.textContent?.includes('Imported B'),'Clip order did not update');
  await click('Undo');
  await until(()=>host.querySelector('[data-testid="timeline-clip"]')?.textContent?.includes('Generated A'),'Undo did not restore order');
  await click('Redo');
  await until(()=>host.querySelector('[data-testid="timeline-clip"]')?.textContent?.includes('Imported B'),'Redo did not restore order');
  host.querySelector<HTMLButtonElement>('[data-testid="timeline-clip"]')!.click();
  await until(()=>host.querySelector('[aria-label="Clip inspector"] h3')?.textContent==='Imported B','Inspector selection did not follow click');
  button('Drag trim end (arrow keys adjust one frame)')!.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true}));
  await until(()=>Number(host.querySelector<HTMLInputElement>('[aria-label="Timeline playhead"]')?.max)<5,'Timeline trim handle did not shorten sequence');
  await click('Undo');
  await until(()=>host.querySelector<HTMLInputElement>('[aria-label="Timeline playhead"]')?.max==='5','Undo did not restore trim');
  const scrub=async(time:number)=>{
    const range=host.querySelector<HTMLInputElement>('[aria-label="Timeline playhead"]')!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(range,String(time));
    range.dispatchEvent(new Event('input',{bubbles:true}));range.dispatchEvent(new Event('change',{bubbles:true}));
    await until(()=>host.querySelector('output')?.textContent?.includes(` · ${time.toFixed(3)} s`),'Global playhead did not seek');
  };
  const changeRange=(range:HTMLInputElement,value:string)=>{
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(range,value);
    range.dispatchEvent(new Event('input',{bubbles:true}));range.dispatchEvent(new Event('change',{bubbles:true}));
  };
  const dragRange=async(label:string,values:string[])=>{
    const slider=host.querySelector<HTMLInputElement>(`[aria-label="${label}"]`)!;
    if(slider.type!=='range')throw new Error(label+' is not a slider');
    const isSpeed=label==='Clip speed';
    slider.setPointerCapture=()=>{}; // Synthetic pointer in the test has no native capture.
    slider.dispatchEvent(new PointerEvent('pointerdown',{pointerId:1,button:0,bubbles:true}));
    for(const value of values){
      changeRange(slider,isSpeed?centeredSliderPosition(Number(value),clipSpeedRange).toFixed(2):value);
      await until(()=>slider.getAttribute('aria-valuetext')===(isSpeed?value+'×':String(Number(value)*100)+'%'),'Slider did not display draft '+value);
    }
    return ()=>slider.dispatchEvent(new PointerEvent('pointerup',{pointerId:1,button:0,bubbles:true}));
  };
  if(Number(host.querySelector<HTMLInputElement>('[aria-label="Clip speed"]')?.value)!==50)throw new Error('Normal speed must be centered');
  const releaseSpeed=await dragRange('Clip speed',['0.5','0.75','1.37','1.72','2']);
  if(host.querySelector<HTMLInputElement>('[aria-label="Timeline playhead"]')?.max!=='5')throw new Error('Speed drag committed before release');
  releaseSpeed();
  await until(()=>host.querySelector<HTMLInputElement>('[aria-label="Timeline playhead"]')?.max==='3.5','Speed did not shorten timeline');
  await click('Undo');
  await until(()=>host.querySelector<HTMLInputElement>('[aria-label="Timeline playhead"]')?.max==='5','One undo did not reverse the full speed drag');
  await click('Redo');
  await until(()=>host.querySelector<HTMLInputElement>('[aria-label="Timeline playhead"]')?.max==='3.5','One redo did not restore speed drag');
  const releaseVolume=await dragRange('Clip volume',['0.72','0.37']);
  releaseVolume();
  await until(()=>host.querySelector<HTMLInputElement>('[aria-label="Clip volume value"]')?.value==='37','Volume slider did not display percent');
  await click('Undo');
  await until(()=>host.querySelector<HTMLInputElement>('[aria-label="Clip volume value"]')?.value==='100','Undo did not restore volume');
  await scrub(0.5);
  await until(()=>host.querySelector('[data-testid="timeline-scrub-preview"]')?.getAttribute('data-source-time')==='1','Scrub did not remap source time at 2x');
  await click('Flip horizontal');await click('Flip vertical');
  await until(()=>host.querySelector<HTMLVideoElement>('[data-testid="timeline-scrub-preview"] video')?.style.transform==='scale(-1, -1)','Scrub did not reflect both flips');
  await click('Reset clip effects');
  await until(()=>host.querySelector<HTMLInputElement>('[aria-label="Timeline playhead"]')?.max==='5','Reset did not restore duration');
  await until(()=>host.querySelector<HTMLVideoElement>('[data-testid="timeline-scrub-preview"] video')?.style.transform==='scale(1, 1)','Reset did not restore orientation');
  await scrub(4);
  await until(()=>host.querySelector('[data-testid="timeline-scrub-preview"]')?.getAttribute('data-asset-id')==='red','Scrub did not cross into second clip before rendering');
  if(host.querySelector('[data-testid="timeline-scrub-preview"]')?.getAttribute('data-source-time')!=='1'||host.querySelector('[aria-label="Clip inspector"] h3')?.textContent!=='Imported B')throw new Error('Global scrub depends on inspector selection');
  await scrub(1);
  await until(()=>host.querySelector('[data-testid="timeline-scrub-preview"]')?.getAttribute('data-asset-id')==='blue','Scrub did not return to first clip');
  if(previewRequests>0||host.querySelector<HTMLInputElement>('[aria-label="Timeline playhead"]')?.max!=='5')throw new Error('Scrub requires a render or uses a clip duration instead of total duration');
  // Synthetic capture on all three entry points. Move twice in one paint,
  // then release while an older movement is still waiting for that paint.
  const ruler=host.querySelector<HTMLElement>('[data-testid="timeline-ruler"]')!;
  const range=host.querySelector<HTMLInputElement>('[aria-label="Timeline playhead"]')!;
  const pixelsPerSecond=parseFloat(range.style.width)/Number(range.max);
  const beforeDrag=data.revision;
  canvas.getBoundingClientRect=()=>new DOMRect(0,0,1200,200);
  for(const [where,finish] of [['ruler','pointerup'],['playhead-handle','pointercancel'],['playhead-line','lostpointercapture']]){
    const handle=where==='ruler'?ruler:host.querySelector<HTMLElement>('[data-testid="timeline-'+where+'"]')!;
    let captured=false;
    handle.setPointerCapture=()=>{captured=true;};
    handle.hasPointerCapture=()=>captured;
    handle.releasePointerCapture=()=>{captured=false;};
    const drag=(type:string,time:number)=>pointer(handle,type,time*pixelsPerSecond,5);
    drag('pointerdown',4);
    await until(()=>Number(range.value)===4,'Ruler did not start a scrub on '+where);
    drag('pointermove',3.5);
    drag('pointermove',2);
    await until(()=>Number(range.value)===2,'Reverse drag did not follow the latest position on '+where);
    drag('pointermove',finish==='pointerup'?1.5:1);
    drag(finish,finish==='pointerup'?1:0);
    await until(()=>Number(range.value)===1,'Release did not retain the final scrub on '+where);
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    if(captured||Number(range.value)!==1||host.querySelector('[data-testid="timeline-snap-guide"]'))throw Error('Late movement or capture remained on '+where);
  }
  const dragRuler=(type:string,time:number)=>pointer(ruler,type,time*pixelsPerSecond,5);
  dragRuler('pointerdown',4);
  await until(()=>Number(range.value)===4,'Ruler did not capture for blur');
  dragRuler('pointermove',2);
  window.dispatchEvent(new Event('blur'));
  await until(()=>Number(range.value)===2,'Window blur lost the last pending movement');
  dragRuler('pointerdown',1);
  await until(()=>Number(range.value)===1,'Ruler did not start a new scrub after blur');
  dragRuler('pointermove',3);
  if(!shortcut('ArrowRight'))throw Error('Frame stepping inaccessible while dragging');
  await until(()=>Math.abs(Number(range.value)-1-1/24)<.001,'Frame step lost to a stale movement');
  dragRuler('pointerup',3);
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  if(Math.abs(Number(range.value)-1-1/24)>.001)throw Error('Drag overrode an explicit frame step');
  if(!shortcut('j'))throw Error('Reverse shuttle shortcut inaccessible after scrub');
  await until(()=>host.querySelector('[data-testid="shuttle-badge"]'),'Reverse shuttle did not start');
  dragRuler('pointerdown',2);
  await until(()=>!host.querySelector('[data-testid="shuttle-badge"]')&&Number(range.value)===2,'Shuttle retained control over the pointer');
  dragRuler('pointerup',1);
  await until(()=>Number(range.value)===1,'Pointer lost capture while stopping shuttle');
  Reflect.deleteProperty(canvas,'getBoundingClientRect');
  if(previewRequests||beforeDrag!==data.revision)throw Error('Scrubbing rendered a preview or changed the timeline');
  await click('1 frame');
  await until(()=>button('1 frame')?.getAttribute('aria-pressed')==='true','Frame zoom did not activate');
  await until(()=>host.querySelectorAll('[data-testid="timeline-filmstrip"] [data-frame-time]').length>1,'Filmstrip did not display frames');
  const frames=[...host.querySelectorAll<HTMLElement>('[data-testid="timeline-filmstrip"] [data-frame-time]')];
  const distinct=new Set(frames.map(frame=>frame.dataset.frameEndpoint));
  if(distinct.size<2||!frames.every(frame=>frame.dataset.frameEndpoint?.includes('&time=')))throw new Error('Filmstrip repeated a source poster instead of timestamped frames');
  const sameClip=[...host.querySelectorAll<HTMLElement>('[data-testid="timeline-clip"]:first-of-type [data-frame-time]')];
  if(sameClip.length>1&&Math.abs(Number(sameClip[1].dataset.sourceTime)-Number(sameClip[0].dataset.sourceTime)-1/24)>1e-6)throw new Error('Frame zoom does not advance in project frames');
  await click('Analyze cuts');
  await until(()=>host.textContent?.includes('2 possible cuts'),'Detected cuts were not mapped onto the timeline');
  await click('Next detected cut');
  await until(()=>host.querySelector('output')?.textContent?.includes('1.500 s'),'Cut navigation did not seek to the detected frame');
  await click('Fit');await scrub(1);
  legacyBackend=true;await click('Play timeline');
  await until(()=>host.textContent?.includes('running Preview server is out of date'),'Outdated renderer was not detected').catch(e=>{throw Error(e.message+'; capability requests='+capabilityRequests+'; preview requests='+previewRequests+'; alert='+host.querySelector('[role=alert]')?.textContent+'; play button='+button('Play timeline')?.textContent);});
  if(Number(previewRequests)!==0||host.querySelector('[data-testid="sequence-player"]'))throw new Error('Outdated backend was allowed to render or play');
  legacyBackend=false;
  await click('Background preview');
  await until(()=>host.querySelector('[data-testid="sequence-player"]'),'Background preview did not mount before Play');
  if(previewRequests!==1||playCalls!==0)throw new Error('Background preview did not render silently exactly once');
  if(!shortcut(' '))throw new Error('Global Space was not handled outside the editor DOM');
  await until(()=>playCalls===1,'Cached preview did not play');
  const player=host.querySelector<HTMLVideoElement>('[data-testid="sequence-player"]')!;
  if(!shortcut(' ',{},button('Details')!)||!shortcut(' ',{},player)||!shortcut(' ',{},host.querySelector('[aria-label="Timeline zoom"]')!))throw new Error('Space was ignored after focusing a toolbar, video or slider');
  await until(()=>playCalls===4,'Space did not toggle the timeline from different controls');
  shortcut(' ',{repeat:true});if(Number(playCalls)!==4)throw new Error('Holding Space toggles repeatedly');
  const search=host.querySelector<HTMLInputElement>('[aria-label="Search project library"]')!;
  if(shortcut(' ',{},search)||shortcut('z',{metaKey:true},search)||shortcut('Backspace',{},search))throw new Error('Shortcuts intercepted text editing');
  const modal=document.createElement('div');modal.setAttribute('role','dialog');modal.setAttribute('aria-modal','true');document.body.append(modal);
  if(shortcut(' ')||shortcut('Delete'))throw new Error('Shortcuts leaked into modal');
  modal.remove();
  show(false);await new Promise(r=>setTimeout(r,50));
  if(shortcut(' ')||shortcut('Delete')||Number(playCalls)!==4)throw new Error('Hidden retained workspace captured shortcuts');
  show();await new Promise(r=>setTimeout(r,50));
  host.querySelectorAll<HTMLButtonElement>('[data-testid="timeline-clip"]')[1].click();
  await until(()=>host.querySelector('[aria-label="Clip inspector"] h3')?.textContent==='Generated A','Inspector did not select the second clip');
  if(host.querySelector('[data-testid="sequence-player"]')!==player||previewRequests!==1)throw new Error('Inspecting a clip replaced the timeline player');
  await click('Details');await until(()=>!host.querySelector('[aria-label="Clip inspector"]'),'Inspector did not close');
  const folded=await editorGeometry();
  shortcut('Escape');
  await until(()=>selectionCount()===0,'Hidden inspector blocked deselection');
  pickClip(1);
  await until(()=>selectionCount()===1,'Hidden inspector blocked reselection');
  if(host.querySelector('[data-testid="editor-inspector-panel"]')||JSON.stringify(await editorGeometry())!==JSON.stringify(folded))
    throw Error('Selecting a clip reopened the manually collapsed panel or moved the timeline');
  await click('Details');await until(()=>host.querySelector('[aria-label="Clip inspector"]'),'Inspector did not reopen');
  if(host.querySelector('[data-testid="sequence-player"]')!==player||previewRequests!==1)throw new Error('Toggling Details replaced the timeline player');
  // Resizing changes only the view, not sequence data or the ready player.
  const resize=async(label:string,key:string)=>{
    const divider=host.querySelector<HTMLElement>(`[aria-label="${label}"]`);
    if(!divider)return; // Horizontal dividers are intentionally absent on narrow screens.
    const old=Number(divider.getAttribute('aria-valuenow'));
    const min=Number(divider.getAttribute('aria-valuemin')),max=Number(divider.getAttribute('aria-valuemax'));
    if(max-min<1)return;
    const expected=key==='Home'?min:max;
    if(old===expected)return;
    shortcut(key,{},divider);
    await until(()=>Math.abs(Number(divider.getAttribute('aria-valuenow'))-expected)<=1,'Panel resize keyboard action failed: '+label);
    if(host.querySelector('[data-testid="sequence-player"]')!==player||previewRequests!==1)throw new Error('Panel resizing replaced or re-rendered the player');
  };
  await resize('Resize Project Library','Home');
  await resize('Resize Clip Inspector','End');
  await resize('Resize Preview and Timeline','End');
  await until(()=>Boolean(localStorage.getItem('mediakie-editor-panel-layout-v1')),'Panel preferences not saved');
  await click('Reset layout');

  if(host.querySelectorAll('[aria-label="Clip inspector"]').length!==1||host.querySelector('ol'))throw new Error('Clip details are still stacked below the timeline');
  await scrub(1);
  if(host.querySelector('[data-testid="sequence-player"]')!==player||previewRequests!==1)throw new Error('Scrubbing remounted the player or re-rendered preview');
  shortcut('b',{metaKey:true});
  await until(()=>host.querySelectorAll('[data-testid="timeline-clip"]').length===3,'Split did not use playhead');
  if(host.querySelector('[data-testid="sequence-player"]'))throw new Error('Stale preview survived an edit');
  await until(()=>previewRequests===2&&host.querySelector('[data-testid="sequence-player"]'),'Editing did not trigger a fresh background preview');
  await click('Background preview');
  shortcut('z',{metaKey:true});
  await until(()=>host.querySelectorAll('[data-testid="timeline-clip"]').length===2,'Global Cmd+Z did not undo split');
  shortcut('z',{metaKey:true,shiftKey:true});
  await until(()=>host.querySelectorAll('[data-testid="timeline-clip"]').length===3,'Global Cmd+Shift+Z did not redo split');
  shortcut('z',{ctrlKey:true});
  await until(()=>host.querySelectorAll('[data-testid="timeline-clip"]').length===2,'Global Ctrl+Z did not undo split');
  shortcut('y',{ctrlKey:true});
  await until(()=>host.querySelectorAll('[data-testid="timeline-clip"]').length===3,'Global Ctrl+Y did not redo split');
  shortcut('z',{metaKey:true});await until(()=>host.querySelectorAll('[data-testid="timeline-clip"]').length===2,'Undo did not restore original timeline');
  await scrub(0);
  host.querySelectorAll<HTMLButtonElement>('[data-testid="timeline-clip"]')[0].click();
  shortcut('c',{metaKey:true});await until(()=>host.textContent?.includes('Clip copied.'),'Global Cmd+C did not copy');shortcut('v',{metaKey:true});
  await until(()=>host.querySelectorAll('[data-testid="timeline-clip"]').length===3,'Copy/paste did not duplicate the clip');
  await click('Undo');
  await until(()=>host.querySelectorAll('[data-testid="timeline-clip"]').length===2,'Undo paste failed');
  pickClip(0);await until(()=>selectionCount()===1,'Explicit selection after undo failed');
  shortcut('x',{metaKey:true});await until(()=>host.querySelectorAll('[data-testid="timeline-clip"]').length===1,'Global Cmd+X did not cut');
  shortcut('z',{metaKey:true});await until(()=>host.querySelectorAll('[data-testid="timeline-clip"]').length===2,'Undo cut failed');
  pickClip(0);await until(()=>selectionCount()===1,'Explicit selection after undo failed');
  await click('Lock clip');
  await until(()=>Boolean(button('Unlock clip')),'Clip did not lock');
  if(button('Remove clip'))throw new Error('Locked clip can be removed');
  host.querySelector<HTMLButtonElement>('[data-testid="timeline-clip"]')!.dispatchEvent(new KeyboardEvent('keydown',{key:'Delete',bubbles:true}));
  if(host.querySelectorAll('[data-testid="timeline-clip"]').length!==2)throw new Error('Delete removed a locked clip');
  await click('Unlock clip');
  await click('Remove clip');
  await until(()=>host.querySelectorAll('[data-testid="timeline-clip"]').length===1,'Toolbar Remove failed');
  if(!button('Preview Imported B'))throw new Error('Remove destroyed Library media');
  await click('Undo');
  await until(()=>host.querySelectorAll('[data-testid="timeline-clip"]').length===2,'Undo remove failed');
  const selectedButton=host.querySelector<HTMLButtonElement>('[data-testid="timeline-clip"]')!;
  selectedButton.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:100,clientY:100}));
  await until(()=>host.querySelector('[aria-label="Clip actions"]'),'Clip context menu did not open');
  await click('Close menu');
  selectedButton.dispatchEvent(new KeyboardEvent('keydown',{key:'c',ctrlKey:true,bubbles:true}));
  await until(()=>host.textContent?.includes('Clip copied.'),'Keyboard copy failed');
  selectedButton.dispatchEvent(new KeyboardEvent('keydown',{key:'v',ctrlKey:true,bubbles:true}));
  await until(()=>host.querySelectorAll('[data-testid="timeline-clip"]').length===3,'Keyboard paste failed');
  host.querySelector<HTMLButtonElement>('[data-testid="timeline-clip"]')!.dispatchEvent(new KeyboardEvent('keydown',{key:'Delete',bubbles:true}));
  await until(()=>host.querySelectorAll('[data-testid="timeline-clip"]').length===2,'Keyboard Delete failed');
  await click('Undo');await until(()=>host.querySelectorAll('[data-testid="timeline-clip"]').length===3,'Undo keyboard Delete failed');
  await click('Undo');await until(()=>host.querySelectorAll('[data-testid="timeline-clip"]').length===2,'Undo keyboard paste failed');
  const dragData=new DataTransfer();dragData.setData('application/x-mediakie-asset','red');
  host.querySelector('[data-testid="video-track"]')!.dispatchEvent(new DragEvent('drop',{bubbles:true,dataTransfer:dragData}));
  await until(()=>host.querySelectorAll('[data-testid="timeline-clip"]').length===3,'Library drop did not add media');
  await click('Undo');
  await until(()=>host.querySelectorAll('[data-testid="timeline-clip"]').length===2,'Undo Library drop failed');
  await until(()=>sessionStorage.getItem('mediakie-studio-draft:sequence-test')?.includes('music'),'Unsaved sequence was not retained');
  root.render(<p>Another workspace</p>);
  await until(()=>!host.querySelector('[data-testid="timeline-clip"]'),'Editor did not unmount');
  data = {...data,revision:data.revision+1};
  show();
  await until(()=>host.querySelector('[data-testid="timeline-clip"]')?.textContent?.includes('Imported B'),'Editor did not restore its draft');
  await until(()=>host.textContent?.includes('Saved to project'),'Autosave did not persist the restored draft');
  if(sessionStorage.getItem('mediakie-studio-draft:sequence-test'))throw new Error('Saved draft was not cleared');
  root.render(<p>Another workspace</p>);
  await until(()=>!host.querySelector('[data-testid="timeline-clip"]'),'Editor did not unmount after autosave');
  show();
  await until(()=>host.textContent?.includes('Saved project loaded')&&host.querySelectorAll('[data-testid="timeline-clip"]').length===2,'Saved timeline did not reopen without a browser draft');
  if(selectionCount())throw Error('Reopen selected a clip');
  host.querySelector<HTMLElement>('header summary')!.click();
  await click('Export MP4 + audio');
  await until(()=>host.querySelector('a[download]')?.getAttribute('href')==='/library/output.mp4','Export did not offer an optional copy');
  if(!host.textContent?.includes('MP4 saved to Project Library')||!button('Reveal in Finder'))throw new Error('Export did not expose the saved file');
  if(renderRevision!==data.revision||data.studio?.sequence.clips.map(clip=>clip.assetId).join(',')!=='blue,red'||
      data.studio.sequence.audio[0]?.assetId!=='music')throw new Error('Rendered a stale sequence or lost audio');

  // Verify AI Generate at Playhead right panel, modes, placeholder & auto-insert
  root.render(<p>Preparing AI Gen fixture</p>);
  await until(()=>!host.querySelector('[data-testid="timeline-clip"]'),'Editor did not unmount for AI Gen fixture');
  const canvasEl=document.createElement('canvas');canvasEl.width=16;canvasEl.height=16;canvasEl.getContext('2d')!.fillRect(0,0,16,16);
  const stillUrl=canvasEl.toDataURL('image/png');
  data={...data,revision:data.revision+1,assets:[...data.assets,{id:'still',name:'Key Still',kind:'image',role:'storyboard',source:'imported',tags:[],createdAt:'',url:stillUrl,metadata:{width:16,height:16}}]};
  if(data.studio)data.studio.sequence={...data.studio.sequence,clips:[{id:'sc1',assetId:'still',start:0,end:4,volume:1}]};
  let genLogs:any[]=[];
  let submittedParams:any;
  const renderWithGen=(nextLogs:any[])=>{
    genLogs=nextLogs;
    root.render(<ProductionStudio active editOnly projectId="sequence-test" logs={genLogs} onGenerate={async(_p,_i,_v,params)=>{
      submittedParams=params;
      genLogs=[{id:params!.__layerRequestId,timestamp:new Date().toISOString(),type:'video',modelId:'wan/3-0-video',modelName:'Wan 3.0 Video',provider:'Wan',prompt:_p,status:'generating'}];
      renderWithGen(genLogs);
    }}/>);
  };
  renderWithGen([]);
  await until(()=>host.textContent?.includes('Key Still'),'Key Still fixture did not load');
  await until(()=>button('Toggle AI Generate panel'),'AI Gen toggle button missing');
  button('Toggle AI Generate panel')!.click();
  await until(()=>host.querySelector('[data-testid="timeline-ai-gen-panel"]'),'AI Gen panel did not open');
  host.querySelector<HTMLButtonElement>('[data-testid="ai-gen-mode-ref-images"]')!.click();
  await until(()=>host.querySelector('[data-testid="ai-gen-ref-images-box"]'),'Ref Images mode did not open');
  host.querySelector<HTMLButtonElement>('[data-testid="ai-gen-mode-ref-videos"]')!.click();
  await until(()=>host.querySelector('[data-testid="ai-gen-ref-videos-box"]'),'Ref Videos mode did not open');
  host.querySelector<HTMLButtonElement>('[data-testid="ai-gen-mode-mixed"]')!.click();
  await until(()=>host.querySelector('[data-testid="ai-gen-ref-images-box"]')&&host.querySelector('[data-testid="ai-gen-ref-videos-box"]'),'Mixed mode should show both image and video references');
  host.querySelector<HTMLButtonElement>('[data-testid="ai-gen-mode-start-frame"]')!.click();
  await until(()=>host.querySelector('[data-testid="ai-gen-start-frame-box"]'),'Start Frame mode did not reopen');
  const genPrompt=host.querySelector<HTMLTextAreaElement>('textarea[aria-label="Timeline generation prompt"]')!;
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!.call(genPrompt,'Camera slowly orbits around the subject');
  genPrompt.dispatchEvent(new Event('input',{bubbles:true}));
  await until(()=>!host.querySelector<HTMLButtonElement>('[data-testid="timeline-gen-submit"]')?.disabled,'Submit button remained disabled');
  const generationToolbar=()=>JSON.stringify(['Toggle AI Generate panel','Details','Editor options'].map(label=>{
    const {x,y,width,height}=button(label)!.getBoundingClientRect();
    return [x,y,width,height];
  }));
  const idleToolbar=generationToolbar();
  host.querySelector<HTMLButtonElement>('[data-testid="timeline-gen-submit"]')!.click();
  await until(()=>submittedParams?.__layerRequestId&&host.querySelector('[data-testid="timeline-gen-placeholder"]'),'Timeline generation placeholder did not appear');
  if(generationToolbar()!==idleToolbar)throw Error('Pending generation badge displaced the toolbar');
  data={...data,assets:[...data.assets,{id:'gen-out',name:'AI Next Shot',kind:'video',role:'video',source:'generated',tags:[],createdAt:'',url:'/library/blue.mp4',generationLogId:submittedParams.__layerRequestId,metadata:{duration:3}}]};
  renderWithGen([{...genLogs[0],status:'success',mediaUrl:'/library/blue.mp4'}]);
  await until(()=>host.querySelectorAll('[data-testid="timeline-clip"]').length===2&&!host.querySelector('[data-testid="timeline-gen-placeholder"]'),'Generated clip did not auto-insert onto timeline');
  if(generationToolbar()!==idleToolbar)throw Error('Generation completion displaced the toolbar');
  await until(()=>host.querySelector('[data-testid="bin-in-timeline-badge"]'),'Timeline badge missing');
  for(const name of ['Key Still','Generated A']){
    const rmBtn=button('Remove from session bin '+name);
    if(!rmBtn)throw Error('Session removal unavailable for '+name);
    rmBtn.click();
    await until(()=>!host.querySelector('button[aria-label="Preview '+name+'"]'),'Bin item not removed');
  }
  if(host.querySelectorAll('[data-testid="timeline-clip"]').length!==2)throw Error('Removing bin assets changed timeline');
  const projectTab=Array.from(host.querySelectorAll<HTMLButtonElement>('[aria-label="Library scope in bin"] button')).find(b=>b.textContent?.startsWith('Project ('));
  projectTab!.click();
  await until(()=>button('Add to session bin Key Still'),'Project original not preserved');
  button('Add to session bin Key Still')!.click();
  await until(()=>button('Remove from session bin Key Still'),'Session asset not restored');
  root.unmount();
}
void run().then(()=>{document.body.textContent='SEQUENCE_EDITOR_PASS';},error=>{
  document.body.textContent='SEQUENCE_EDITOR_FAIL '+String(error);
});
