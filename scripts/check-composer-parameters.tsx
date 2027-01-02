import React, {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {MediaWorkspace} from '../src/components/MediaWorkspace';
import {QuickModelPicker} from '../src/ui/composer/QuickModelPicker';
import {SettingsModal} from '../src/components/SettingsModal';
import type {Workflow} from '../src/models/workflows';
import {MODEL_REGISTRY} from '../src/models/registry';
import {checkUpdates} from '../src/models/updateStore';

const model = MODEL_REGISTRY.find(item => item.id === 'happywan/video')!;
const grok = MODEL_REGISTRY.find(item => item.id === 'grok-imagine/image-to-video')!;
const prime = MODEL_REGISTRY.find(item => item.id === 'happywan/video-prime')!;
const wan=MODEL_REGISTRY.find(m=>m.id==='wan/3-0-video'&&m.category==='image-to-video')!;
const wanPrime=MODEL_REGISTRY.find(m=>m.id==='wan/3-0-video-prime'&&m.category==='image-to-video')!;
const pv7=MODEL_REGISTRY.find(m=>m.id==='pixverse-v7/image-to-video')!;
const fusion=MODEL_REGISTRY.find(m=>m.id==='pixverse-v7/reference-to-video')!;
const nextFrame='data:image/jpeg;base64,bmV3';
const host = document.createElement('div');
document.body.append(host);
const root = createRoot(host);
const mediaLoad = HTMLMediaElement.prototype.load;
HTMLMediaElement.prototype.load = function () {
  if (this.getAttribute('src')?.includes('/projects/test/library/')) queueMicrotask(() => this.onerror?.(new Event('error')));
  return mediaLoad.call(this);
};
globalThis.fetch = async (url,init) => {
  if (String(url).endsWith('/production')) return Response.json({assets:[
    {id:'generated-video',kind:'video',source:'generated',name:'Generated shot',tags:[],url:'/projects/test/library/generated.mp4'},
    {id:'imported-audio',kind:'audio',source:'imported',name:'Imported score',tags:[],url:'/projects/test/library/score.wav'},
    {id:'imported-image',kind:'image',source:'imported',name:'Storyboard',tags:[],url:'/projects/test/library/board.png'},
  ]});
  if(String(url).endsWith('/api/model-manager')){if(init?.method==='POST'){for(const c of JSON.parse(String(init.body)).changes){managerDisabled=managerDisabled.filter(id=>id!==c.logicalId);if(!c.enabled)managerDisabled.push(c.logicalId);}}return Response.json({disabledIds:managerDisabled});}
  if(String(url).endsWith('/api/providers'))return Response.json({providers:[{id:'kie',configured:true}],limits:{kie:3,higgsfield:2},policy:'auto',priority:['kie','higgsfield'],maxConcurrent:3,spendCap:null});
  if(String(url).includes('catalog-updates'))catalogChecks++;
  if(String(url).includes('engine-updates')){
    const checkedAt='2026-12-11T00:00:00Z';
    return Response.json({HyperFrames:{checkedAt},Bloodshot:{checkedAt}});
  }
  if (String(url).includes('/generation/estimate')) estimateInput = JSON.parse(String(init?.body)).input;
  return String(url).includes('catalog-updates') ?
  Response.json({checkedAt:'2026-12-11T00:00:00Z',badgesAvailable:true,models:[{id:'test/new-video',title:'New video',badge:'new',tasks:['Text to Video'],pricing:''},{id:'test/known-video',title:'Known video',tasks:['Image to Video'],pricing:'8 credits'}],supportedIds:['test/known-video']}) :
  Response.json({provider:'kie',cost:{usd:.5,credits:100,source:'Mock estimate'}});
};
const capturedFrame = 'data:image/jpeg;base64,ZmFrZQ==';
let catalogChecks=0;
let managerDisabled:string[]=[];
let submitted:Record<string,any>|undefined;
let genericSource: (string|undefined)[] = [];
let estimateInput:Record<string,any>|undefined;
let switchFixture: (step:'grok'|'happywan'|'prime'|'wan'|'wan-prime'|'wan-implicit'|'pv7'|'pv7-next'|'pv7-fusion')=>void;
function Fixture() {
  const [step,setStep] = useState<'grok'|'happywan'|'prime'|'wan'|'wan-prime'|'wan-implicit'|'pv7'|'pv7-next'|'pv7-fusion'>();
  switchFixture = setStep;
  const [workflow,setWorkflow] = useState<Workflow>('image-to-video');
  const [creation,setCreation]=useState(0);
  const [remix,setRemix] = useState(() => ({id:'saved-mixed-happywan',prompt:'Animate the captured frame',settings:{
    first_frame_url:capturedFrame,last_frame_url:'https://example.com/old-end.png',reference_image_urls:['https://example.com/old.png'],
    reference_video_urls:['https://example.com/old.mp4'],reference_audio_urls:['https://example.com/old.wav'],
  }}));
  const sourceAsset = step === 'grok'
    ? {id:'grok-source',type:'image' as const,url:'data:image/png;base64,b2xk'}
    : step ? {id:step,type:'image' as const,url:step==='pv7-next'?nextFrame:capturedFrame,parameterKey:step==='wan-implicit'?undefined:step==='pv7'||step==='pv7-next'?'image_urls':step==='pv7-fusion'?'reference_image_urls':'first_frame_url',replaceInputs:true} : undefined;
  return <div key={creation}><MediaWorkspace projectId="test" workflow={step==='pv7-fusion'?'reference':workflow} selectedModel={step === 'grok' ? grok : step === 'prime' ? prime : step==='wan-prime'?wanPrime:step==='wan'||step==='wan-implicit'?wan:step==='pv7'||step==='pv7-next'?pv7:step==='pv7-fusion'?fusion:model} creditBalance="48.03" autoplayVideos={false}
  remix={creation||step ? null : remix} sourceAsset={creation?undefined:sourceAsset}
  onStartNew={()=>{setCreation(c=>c+1);setStep(undefined);setWorkflow("text-to-video");}}
  isSubmitting={false} onGenerate={async (_prompt,image,video,params) => {submitted=params;genericSource=[image,video];}}
  onWorkflowChange={setWorkflow} onUseImage={() => {}} onUseVideoFrame={() => {}} onSelectModel={() => true}/></div>;
}
root.render(<Fixture/>);

const findButton = (name:string, scope:ParentNode = host) => Array.from(scope.querySelectorAll('button'))
  .find(item => item.textContent?.trim() === name);
async function until(test:()=>unknown, message:string) {
  for (let i=0; i<70; i++) {
    if (test()) return;
    await new Promise(resolve => setTimeout(resolve,20));
  }
  throw new Error(message);
}
async function run() {
  await until(() => findButton('Hide inputs & settings'),'Collapse control missing');
  await until(() => [...host.querySelectorAll('.text-red-300')].some(el => el.textContent === '100 credits') &&
    host.textContent?.includes('Short by 51.97 Kie credits'),'Estimated credits did not show the shortage in red');
  const duration = () => host.querySelector<HTMLInputElement>('input[aria-label^="Duration"]');
  if (!duration() || !host.querySelector('input[aria-label="Upload First frame"]'))
    throw new Error('Inline input slots missing');
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(duration(),'5');
  duration()!.dispatchEvent(new Event('input',{bubbles:true}));

  findButton('Hide inputs & settings')!.click();
  await until(() => !duration() && host.querySelector('[id="composer-input-settings"][hidden]'),'Inputs remained expanded');
  if (!host.querySelector('textarea') || ![...host.querySelectorAll('button')].some(el=>el.textContent?.includes('Generate'))) throw new Error('Prompt or Generate disappeared');

  findButton('Show inputs & settings')!.click();
  await until(() => duration()?.value === '5','Reopening lost duration');
  Array.from(host.querySelectorAll('button')).filter(item => item.textContent?.trim() === 'Advanced parameters').at(-1)!.click();
  const drawer = () => host.querySelector('[role="region"][aria-label="Advanced parameters"]');
  await until(drawer,'Advanced parameters panel missing');
  if (!drawer()!.textContent?.includes('Seed') && !drawer()!.textContent?.includes('Return last frame')) throw new Error('Advanced fields missing');
  if (drawer()!.textContent?.includes('Reference videos') || drawer()!.textContent?.includes('Aspect ratio') ||
      drawer()!.textContent?.includes('First frame') || drawer()!.textContent?.includes('Duration'))
    throw new Error('Advanced form omitted extra fields or duplicated quick controls');
  const inputPanel=host.querySelector('[aria-label="Generation input"]');
  const preview=host.querySelector('[aria-label="Output preview"]');
  if(!inputPanel?.contains(drawer()) || preview?.contains(drawer()) || !preview)
    throw new Error('Advanced parameters must remain inside the input panel, separate from preview');
  const scrollArea=inputPanel.querySelector('[data-testid="generation-input-scroll"]');
  const footerGenerate=Array.from(inputPanel.querySelectorAll('button')).find(el=>el.textContent?.trim().endsWith('Generate'));
  if(!scrollArea?.contains(inputPanel.querySelector('textarea[aria-label="Prompt"]')) || !footerGenerate || scrollArea.contains(footerGenerate))
    throw new Error('Prompt must scroll inside input panel and Generate must stay outside its scroll area');
  if(!host.querySelector('[role="separator"][aria-label="Resize input panel"]'))
    throw new Error('Resizable split separator missing');
  findButton('JSON',drawer()!)!.click();
  await until(() => drawer()?.querySelector('pre')?.textContent?.includes('"duration": 5'),'Full request JSON lost inline settings');
  if (drawer()!.querySelector('pre')?.textContent?.includes('reference_image_urls'))
    throw new Error('Estimate or submission preview included hidden reference media');
  drawer()!.querySelector<HTMLButtonElement>('[aria-label="Close parameters"]')!.click();
  await until(() => !drawer(),'Advanced drawer did not close');
  const readyI2V=()=>Array.from(host.querySelectorAll('button')).find(el => !el.disabled && el.textContent?.trim().endsWith('Generate'));
  await until(()=>readyI2V()&&estimateInput?.duration===5,'Updated I2V estimate did not become ready');
  readyI2V()!.click();
  await until(() => submitted,'I2V generation did not submit');
  for (const input of [submitted,estimateInput]) {
    if (input?.first_frame_url !== capturedFrame || input.reference_task_type !== 'auto' ||
      ['reference_image_urls','reference_video_urls','reference_audio_urls'].some(key => key in input))
      throw new Error('I2V estimate or submit leaked previously selected reference media');
  }
  findButton('Hide inputs & settings')!.click();
  await until(() => !duration(),'Composer did not collapse');
  findButton('Reference media')!.click();
  await until(() => ['images','videos','audio'].every(kind => host.querySelector(`input[aria-label="Upload Reference ${kind}"]`)),
    'Reference media shortcut did not reveal the three upload controls');
  if (host.querySelector('input[aria-label="Upload First frame"]')) throw new Error('Frame picker visible in reference mode');
  const chooseFromLibrary = async (kind:string, assetLabel:string, expectedLabel:string) => {
    const chooser = host.querySelector<HTMLButtonElement>(`button[aria-label="Choose Reference ${kind} from Library"]`)!;
    chooser.click();
    const picker = () => host.querySelector<HTMLDialogElement>('dialog[open]');
    await until(() => picker()?.querySelector(`button[aria-label="${assetLabel}"]`),'Library asset picker missing '+assetLabel);
    if (picker()!.querySelectorAll('button[aria-label^="Use "],button[aria-label^="Pick frame"]').length !== 1)
      throw new Error('Reference library showed incompatible media');
    picker()!.querySelector<HTMLButtonElement>(`button[aria-label="${assetLabel}"]`)!.click();
    await until(()=>Array.from(picker()?.querySelectorAll('button')||[]).some(b=>b.textContent==='Add 1 selected'),'Multi-select confirmation missing');
    Array.from(picker()!.querySelectorAll('button')).find(b=>b.textContent==='Add 1 selected')!.click();
    await until(() => !picker() && host.textContent?.includes(expectedLabel),'Reference was not attached directly');
  };
  await chooseFromLibrary('videos','Use video Generated shot','Video2');
  await chooseFromLibrary('audio','Use audio Imported score','Audio2');
  await until(() => estimateInput?.reference_video_urls?.[1] === '/projects/test/library/generated.mp4' &&
    estimateInput?.reference_audio_urls?.[1] === '/projects/test/library/score.wav','Reference estimate lost Library source URLs');
  findButton('First / last frame')!.click();
  await until(() => host.querySelector('img[alt="First frame 1"]'),'Returning to frames lost the captured image');
  switchFixture('happywan');
  await until(() => !host.querySelector('img[alt="Last frame 1"]') && estimateInput?.first_frame_url === capturedFrame &&
    !estimateInput.last_frame_url,'A new first-frame transfer kept the previous end frame');
  const generate = () => Array.from(host.querySelectorAll('button'))
    .find(el => !el.disabled && el.textContent?.trim().endsWith('Generate'));
  for (const target of ['happywan','prime'] as const) {
    switchFixture('grok');
    await until(() => host.querySelector('button[aria-label="Choose model: Grok Imagine I2V"]'),'Grok composer did not open');
    switchFixture(target);
    await until(() => host.querySelector('img[alt="First frame 1"]')?.getAttribute('src') === capturedFrame,
      'Captured Grok frame did not reach HappyWan');
    submitted = undefined;
    await until(generate,'HappyWan transfer did not get an estimate');
    generate()!.click();
    await until(() => submitted,'HappyWan transfer did not submit');
    const request = submitted as Record<string,any>|undefined;
    if (genericSource.some(Boolean) || request?.first_frame_url !== capturedFrame || request.reference_task_type !== 'auto' ||
        ['image_urls','video_urls','reference_image_urls','reference_video_urls','reference_audio_urls','last_frame_url'].some(key => request[key]))
      throw new Error('HappyWan transfer submitted media from the previous draft');
  }
  for(const target of ['wan','wan-prime','wan-implicit'] as const){
    switchFixture('grok');await until(()=>host.querySelector('button[aria-label="Choose model: Grok Imagine I2V"]'),'Grok composer did not open');
    switchFixture(target);
    await until(()=>host.querySelector('img[alt="First frame 1"]')?.getAttribute('src')===capturedFrame,'Captured frame did not appear in Wan first-frame slot');
    if(host.querySelector('img[alt="Upload"]')||host.querySelector('input[aria-label="Upload Reference Images"]'))throw new Error('Wan first frame leaked into generic input/reference mode');
    submitted=undefined;await until(()=>estimateInput?.first_frame_url===capturedFrame&&generate(),'Wan estimate missing captured frame');generate()!.click();await until(()=>submitted,'Wan did not submit');
    if(genericSource.some(Boolean)||submitted?.first_frame_url!==capturedFrame||submitted?.reference_image_urls)throw new Error('Wan frame not submitted as named first frame');
  }
  switchFixture('grok');await until(()=>host.querySelector('button[aria-label="Choose model: Grok Imagine I2V"]'),'Grok composer did not open');
  switchFixture('pv7');await until(()=>host.querySelector('img[alt="First frame 1"]')?.getAttribute('src')===capturedFrame,'PixVerse V7 captured first frame not visible');
  switchFixture('pv7-next');await until(()=>host.querySelector('img[alt="First frame 1"]')?.getAttribute('src')===nextFrame,'PixVerse V7 first frame did not replace');
  submitted=undefined;await until(()=>estimateInput?.image_urls?.[0]===nextFrame&&generate(),'PixVerse V7 estimate missing source');generate()!.click();await until(()=>submitted,'PixVerse V7 submission missing');
  if(submitted?.image_urls?.length!==1||submitted.image_urls[0]!==nextFrame||genericSource.some(Boolean)||submitted.aspect_ratio!==undefined)throw new Error('PixVerse V7 I2V incorrect frame or ratio');
  switchFixture('pv7-fusion');await until(()=>['images','videos','audio'].every(kind=>host.querySelector('input[aria-label="Upload Reference '+kind+'"]')),'Fusion reference slots not visible');
  await until(()=>host.textContent?.includes('@Image1'),'Fusion reference names not visible');
  switchFixture('happywan');await until(()=>host.querySelector('button[aria-label="Choose model: HappyWan"]'),'HappyWan composer did not return');
  findButton('New creation')!.click();
  await until(()=>host.querySelector('textarea')?.value==='' && !host.querySelector('img[alt="First frame 1"]') &&
    estimateInput?.first_frame_url===undefined && estimateInput?.reference_image_urls===undefined &&
    estimateInput?.output_format==='mp4' && estimateInput?.duration===10,'New creation retained old draft inputs or settings');
  // Reopen I2V after New: no old source should be restored.
  const selector=host.querySelector<HTMLSelectElement>('select[aria-label="Generation workflow"]')!;
  selector.value='image-to-video';selector.dispatchEvent(new Event('change',{bubbles:true}));
  await until(()=>host.querySelector('input[aria-label="Upload First frame"]'),'I2V did not reopen after New');
  if(host.querySelector('img[alt="First frame 1"]'))throw new Error('New creation resurrected old frame');
  // The app now refreshes the shared catalog before Settings is opened.
  // This isolated composer fixture mounts Settings without the app shell.
  await checkUpdates();
  root.render(<SettingsModal isOpen autoplayVideos={false} theme="dark" onClose={()=>{}} onSaveSettings={()=>{}}/>);
  await until(()=>findButton('Model Manager'),'Model Manager tab missing from Settings');
  findButton('Model Manager')!.click();
  await until(()=>host.querySelector('input[aria-label="Search installed models"]'),'Installed model manager missing');
  await until(()=>Array.from(host.querySelectorAll('button')).some(b=>b.textContent?.includes('Updates to review')&&
    b.textContent.includes('· 1')&&b.textContent.includes('New video')),'Compact catalog summary missing');
  const modelSearch=host.querySelector<HTMLInputElement>('input[aria-label="Search installed models"]')!;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(modelSearch,model.logicalId);modelSearch.dispatchEvent(new Event('input',{bubbles:true}));
  const toggle=()=>host.querySelector<HTMLButtonElement>('button[role="switch"][aria-label="Enable '+model.logicalId+'"]');
  await until(()=>toggle()&&!toggle()!.disabled,'Installed model toggle unavailable');
  if(toggle()?.textContent?.trim()!=='ON'||host.querySelector('input[type=checkbox]'))throw new Error('Model manager must show clear ON/OFF switches, not checkboxes');
  toggle()!.click();await until(()=>managerDisabled.includes(model.logicalId)&&toggle()?.getAttribute('aria-checked')==='false','Disabled model preference not saved');
  if(toggle()?.textContent?.trim()!=='OFF')throw new Error('Switch OFF label missing');
  root.render(<QuickModelPicker model={prime} workflow="image-to-video" onSelect={()=>true} onBrowse={()=>{}}/>);
  await until(()=>host.querySelector('button[aria-label^="Choose model:"]'),'Quick picker did not open');
  host.querySelector<HTMLButtonElement>('button[aria-label^="Choose model:"]')!.click();
  const picker=()=>document.querySelector('[aria-label="Quick model picker"]');
  await until(()=>picker()?.textContent?.includes(prime.name),'Enabled model missing from picker');
  if([...picker()!.querySelectorAll('button')].some(b=>b.querySelector('span')?.textContent===model.name))throw new Error('Disabled model still listed in Quick Model Picker');
  root.render(<SettingsModal isOpen autoplayVideos={false} theme="dark" onClose={()=>{}} onSaveSettings={()=>{}}/>);
  await until(()=>findButton('Model Manager'),'Settings not reopened');
  findButton('Model Manager')!.click();
  await until(()=>host.querySelector('input[aria-label="Search installed models"]'),'Manager not reopened');
  const searchAgain=host.querySelector<HTMLInputElement>('input[aria-label="Search installed models"]')!;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(searchAgain,model.logicalId);searchAgain.dispatchEvent(new Event('input',{bubbles:true}));
  await until(()=>toggle()?.getAttribute('aria-checked')==='false'&&!toggle()!.disabled,'Disabled preference lost on reopening manager');
  toggle()!.click();await until(()=>!managerDisabled.includes(model.logicalId)&&toggle()?.getAttribute('aria-checked')==='true','Model re-enable not saved');
  findButton('Catalog & updates')!.click();
  await until(()=>host.textContent?.includes('test/new-video'),'Missing model not listed in Settings');
  if(host.querySelector('input[type=password]'))throw new Error('Credentials form obscured model report');
  const filterBtn=(label:string)=>Array.from(host.querySelectorAll('button')).find(b=>b.textContent?.startsWith(label));
  filterBtn('Integrated')!.click();
  await until(()=>host.textContent?.includes('test/known-video')&&!host.textContent?.includes('test/new-video'),'Integrated list filter failed');
  filterBtn('Live catalog')!.click();
  await until(()=>host.textContent?.includes('test/new-video')&&host.textContent?.includes('test/known-video'),'Full catalog filter failed');
  const search=host.querySelector<HTMLInputElement>('input[aria-label="Search catalog updates"]')!;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(search,'new-video');search.dispatchEvent(new Event('input',{bubbles:true}));
  await until(()=>host.textContent?.includes('test/new-video')&&!host.textContent?.includes('test/known-video'),'Model update search failed');
  host.querySelector<HTMLButtonElement>('button[aria-label="Select test/new-video for integration"]')!.click();
  await until(()=>host.querySelector('button[aria-label="Select test/new-video for integration"]')?.getAttribute('aria-pressed')==='true'&&!findButton('Prepare integration request')?.disabled,'Selection did not activate integration request');
  findButton('Prepare integration request')!.click();
  await until(()=>host.querySelector<HTMLTextAreaElement>('textarea[aria-label="Integration request"]')?.value.includes('test/new-video'),'Integration request missing endpoint');
  const before=catalogChecks;findButton('Check now')!.click();
  await until(()=>catalogChecks>before,'Manual catalog refresh failed');
  findButton('General & Providers')!.click();
  await until(()=>host.querySelector('input[type=password]'),'Provider settings not accessible');
  root.unmount();
}
void run().then(() => {document.body.textContent = 'COMPOSER_PARAMS_PASS';}, error => {
  document.body.textContent = 'COMPOSER_PARAMS_FAIL '+String(error);
});
