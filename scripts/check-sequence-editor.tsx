import React from 'react';
import {createRoot} from 'react-dom/client';
import {ProductionStudio} from '../src/components/ProductionStudio';
import {emptyStudio,type ProductionLibrary} from '../src/models/assets';
declare const SEQUENCE_PREVIEW_URL:string;
HTMLMediaElement.prototype.play=async()=>{}; // Transport UI checks use a valid fixture without advancing its clock.

const host = document.createElement('div');
document.body.append(host);
const root = createRoot(host);
let data:ProductionLibrary = {schemaVersion:1,revision:1,studio:emptyStudio(),assets:[
  {id:'red',name:'Generated A',kind:'video',role:'video',source:'generated',tags:[],createdAt:'',url:'/red.mp4',metadata:{duration:2}},
  {id:'blue',name:'Imported B',kind:'video',role:'video',source:'imported',tags:[],createdAt:'',url:'/blue.mp4',metadata:{duration:3}},
  {id:'music',name:'Music',kind:'audio',role:'music',source:'imported',tags:[],createdAt:'',url:'/music.wav',metadata:{duration:2}},
]};
let renderRevision:number|undefined;
let previewRequests=0;
globalThis.fetch = async (url,init)=>{
  const path = String(url);
  if(path.endsWith('/production'))return Response.json(data);
  if(path.endsWith('/studio')){
    const request = JSON.parse(String(init?.body));
    if(request.revision!==data.revision)return Response.json({error:'Conflict'},{status:409});
    data = {...data,studio:request.studio,revision:data.revision+1};
    return Response.json(data);
  }
  if(path.endsWith('/sequence/export')){
    renderRevision = JSON.parse(String(init?.body)).revision;
    return Response.json({id:'test-render',status:'rendering',progress:0});
  }
  if(path.endsWith('/sequence/preview')){previewRequests++;return Response.json({id:'preview-render',status:'completed',progress:100,url:SEQUENCE_PREVIEW_URL});}
  if(path.endsWith('/export/test-render'))return Response.json({id:'test-render',status:'completed',progress:100,url:'/library/output.mp4'});
  return new Response(null,{status:404});
};

function show() {
  root.render(<ProductionStudio editOnly projectId="sequence-test" logs={[]} onGenerate={async()=>{throw new Error('Unexpected generation');}}/>);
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
async function click(label:string) {
  await until(()=>button(label),'Missing action '+label);
  button(label)!.click();
}
async function run() {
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
  await click('Add Generated A to timeline');
  await until(()=>host.querySelectorAll('[data-testid="timeline-clip"]').length===1,'First clip was not added');
  await click('Add Imported B to timeline');
  await until(()=>host.querySelectorAll('[data-testid="timeline-clip"]').length===2,'Second clip was not added: '+host.textContent);
  await click('Add Music to timeline');
  await until(()=>host.textContent?.includes('Audio tracks'),'Audio was not added');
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
  await scrub(4);
  await until(()=>host.querySelector('[data-testid="timeline-scrub-preview"]')?.getAttribute('data-asset-id')==='red','Scrub did not cross into second clip before rendering');
  if(host.querySelector('[data-testid="timeline-scrub-preview"]')?.getAttribute('data-source-time')!=='1'||host.querySelector('[aria-label="Clip inspector"] h3')?.textContent!=='Imported B')throw new Error('Global scrub depends on inspector selection');
  await scrub(1);
  await until(()=>host.querySelector('[data-testid="timeline-scrub-preview"]')?.getAttribute('data-asset-id')==='blue','Scrub did not return to first clip');
  if(previewRequests>0||host.querySelector<HTMLInputElement>('[aria-label="Timeline playhead"]')?.max!=='5')throw new Error('Scrub requires a render or uses a clip duration instead of total duration');
  host.querySelector('[aria-label="Video editing workspace"]')!.dispatchEvent(new KeyboardEvent('keydown',{key:' ',bubbles:true,cancelable:true}));
  await until(()=>host.querySelector('[data-testid="sequence-player"]'),'Continuous preview player did not mount');
  const player=host.querySelector<HTMLVideoElement>('[data-testid="sequence-player"]')!;
  host.querySelectorAll<HTMLButtonElement>('[data-testid="timeline-clip"]')[1].click();
  await until(()=>host.querySelector('[aria-label="Clip inspector"] h3')?.textContent==='Generated A','Inspector did not select the second clip');
  if(host.querySelector('[data-testid="sequence-player"]')!==player||previewRequests!==1)throw new Error('Inspecting a clip replaced the timeline player');
  await click('Details');await until(()=>!host.querySelector('[aria-label="Clip inspector"]'),'Inspector did not close');
  await click('Details');await until(()=>host.querySelector('[aria-label="Clip inspector"]'),'Inspector did not reopen');
  if(host.querySelector('[data-testid="sequence-player"]')!==player||previewRequests!==1)throw new Error('Toggling Details replaced the timeline player');
  if(host.querySelectorAll('[aria-label="Clip inspector"]').length!==1||host.querySelector('ol'))throw new Error('Clip details are still stacked below the timeline');
  await scrub(1);
  if(host.querySelector('[data-testid="sequence-player"]')!==player||previewRequests!==1)throw new Error('Scrubbing remounted the player or re-rendered preview');
  await click('Split at playhead');
  await until(()=>host.querySelectorAll('[data-testid="timeline-clip"]').length===3,'Split did not use playhead');
  if(host.querySelector('[data-testid="sequence-player"]'))throw new Error('Stale preview survived an edit');
  await click('Undo');
  await until(()=>host.querySelectorAll('[data-testid="timeline-clip"]').length===2,'Undo split did not restore clips');
  await scrub(0);
  host.querySelectorAll<HTMLButtonElement>('[data-testid="timeline-clip"]')[0].click();
  await click('Copy clip');await click('Paste clip');
  await until(()=>host.querySelectorAll('[data-testid="timeline-clip"]').length===3,'Copy/paste did not duplicate the clip');
  await click('Undo');
  await until(()=>host.querySelectorAll('[data-testid="timeline-clip"]').length===2,'Undo paste failed');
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
  host.querySelector<HTMLElement>('header summary')!.click();
  await click('Export MP4 + audio');
  await until(()=>host.querySelector('a[download]')?.getAttribute('href')==='/library/output.mp4','Export did not offer an optional copy');
  if(!host.textContent?.includes('MP4 saved to Project Library')||!button('Reveal in Finder'))throw new Error('Export did not expose the saved file');
  if(renderRevision!==data.revision||data.studio?.sequence.clips.map(clip=>clip.assetId).join(',')!=='blue,red'||
      data.studio.sequence.audio[0]?.assetId!=='music')throw new Error('Rendered a stale sequence or lost audio');
  root.unmount();
}
void run().then(()=>{document.body.textContent='SEQUENCE_EDITOR_PASS';},error=>{
  document.body.textContent='SEQUENCE_EDITOR_FAIL '+String(error);
});
