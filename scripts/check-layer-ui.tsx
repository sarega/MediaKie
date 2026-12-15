import React from 'react';
import {createRoot} from 'react-dom/client';
import {LayerEditor} from '../src/components/LayerEditor';
import type {GenerationLog} from '../src/types';
import type {LayerProject} from '../src/models/layers';

const sleep = () => new Promise(resolve => setTimeout(resolve,20));
const width = 12, height = 8;
function fixture(color:string, box:number[], format='image/png') {
  const canvas = Object.assign(document.createElement('canvas'),{width,height});
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = color;
  ctx.fillRect(box[0],box[1],box[2],box[3]);
  return canvas.toDataURL(format);
}
const white = fixture('#fff',[0,0,12,8],'image/jpeg');
const red = fixture('#f00',[1,1,3,3]);
const green = fixture('#0f0',[5,2,2,3]);
const blue = fixture('#00f',[2,2,4,3]);
const yellow = fixture('#ff0',[2,2,4,3]);
let saved:LayerProject | null = null;
let logs:GenerationLog[] = [];
let calls = 0;
let exported:Blob | undefined;
let formRoot:ReturnType<typeof createRoot>;
const host = document.createElement('div');
document.body.append(host);
const generated = (id:string,jobId:string,urls:string[],credits:number):GenerationLog => ({
  id,generationJobId:jobId,timestamp:new Date().toISOString(),status:'success',type:'image',provider:'kie',
  modelId:'nano-banana-3',modelName:'Nano Banana 3',prompt:'fixture',mediaUrls:urls,
  finalCost:{kind:'final',source:'mock provider',credits,usd:credits*.005},
});
function assert(condition:unknown, label:string) {if (!condition) throw new Error(label);}
async function until(label:string, predicate:()=>unknown) {
  for (let attempt=0; attempt<100; attempt++) {
    if (predicate()) return;
    await sleep();
  }
  throw new Error(label + ': ' + host.textContent?.slice(0,600));
}
const button = (label:string) => [...host.querySelectorAll('button')].find(item => item.textContent?.startsWith(label));
const pixel = (x:number,y:number) => [...(host.querySelector('canvas')?.getContext('2d')?.getImageData(x,y,1,1).data || [])].join(',');
const render = () => formRoot.render(<LayerEditor projectId="fixture" logs={logs} isSubmitting={false} onGenerate={async (prompt,source,_video,params) => {
  calls++;
  const historyId = params?.__layerRequestId;
  assert(Boolean(historyId), 'Missing submission correlation');
  if (calls === 1) {
    assert(source === white, 'Decomposition submitted the immutable original only');
    params?.__onJobCreated('split');
    logs = [...logs,generated(historyId,'wrong-job',[yellow],4),generated(historyId,'split',[red,white,green,blue],16)];
  } else {
    assert(prompt.startsWith('Make yellow') && source === blue && params?.background === 'transparent','Edit submitted only the selected transparent layer');
    params?.__onJobCreated('edit-'+calls);
    logs = [...logs,generated('unrelated', 'unrelated',[green],4),generated(historyId,'edit-'+calls,[yellow],4)];
  }
  render();
}}/>);
const click = (label:string) => {
  const control = button(label);
  assert(control && !control.disabled,'Control unavailable: '+label);
  control!.click();
};
async function run() {
  globalThis.fetch = async (input,init) => {
    const url = String(input);
    if (url === '/api/projects/fixture/layers/image') {
      const {url:source} = JSON.parse(String(init?.body));
      return Response.json({url:source,format:source.startsWith('data:image/jpeg')?'jpeg':'png'});
    }
    if (url === '/api/projects/fixture/layers') {
      if (init?.method === 'POST') {
        saved = JSON.parse(String(init.body));
        return Response.json({ok:true});
      }
      return Response.json(saved);
    }
    throw new Error('Unexpected API request: '+url);
  };
  window.confirm = () => true;
  URL.createObjectURL = blob => {exported = blob as Blob;return 'blob:fixture';};
  HTMLAnchorElement.prototype.click = () => {};
  logs = [generated('source','import',[white],4)];
  formRoot = createRoot(host);
  render();
  await until('History import ready',() => host.querySelector<HTMLSelectElement>('select[aria-label="Generated image history"]')?.disabled === false);
  const history = host.querySelector<HTMLSelectElement>('select[aria-label="Generated image history"]')!;
  history.value = 'source-0';
  history.dispatchEvent(new Event('change',{bubbles:true}));
  await until('Source visible',() => pixel(0,0) === '255,255,255,255');
  click('AI Decompose');
  await until('Exact job restored four layers with blue on top',() => saved?.doc?.layers.length === 4 && pixel(2,2) === '0,0,255,255');
  assert(saved?.doc?.decomposition?.chargedCredits === 16,'Provider charge recorded');
  const before = JSON.stringify(saved?.doc);
  const prompt = host.querySelector<HTMLTextAreaElement>('textarea[aria-label="AI edit instructions"]')!;
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!.call(prompt,'Make yellow');
  prompt.dispatchEvent(new Event('input',{bubbles:true}));
  await until('Edit button enabled',() => button('AI Edit Selected Layer')?.disabled === false);
  click('AI Edit Selected Layer');
  await until('Candidate ready',() => !!button('Confirm replacement'));
  assert(JSON.stringify(saved?.doc) === before,'Candidate generation changed the composition');
  click('Discard');
  await until('Candidate discarded',() => saved?.candidate === null && !button('Confirm replacement'));
  assert(pixel(2,2) === '0,0,255,255','Discard changed pixels');
  click('AI Edit Selected Layer');
  await until('Second candidate ready',() => !!button('Confirm replacement'));
  click('Confirm replacement');
  await until('Candidate applied',() => pixel(2,2) === '255,255,0,255' && saved?.candidate === null);
  assert(saved?.doc?.layers.at(-1)?.revisions[0]?.jobId === 'edit-3','Revision lost exact job ID');
  click('Undo');
  await until('Undo restores blue',() => pixel(2,2) === '0,0,255,255');
  click('Redo');
  await until('Redo restores yellow',() => pixel(2,2) === '255,255,0,255');
  formRoot.unmount();
  formRoot = createRoot(host);
  render();
  await until('Project reopened',() => pixel(2,2) === '255,255,0,255');
  const background = host.querySelector<HTMLButtonElement>('button[role="switch"][aria-label="Show Background"]')!;
  background.click();
  await until('Transparent canvas',() => pixel(0,0) === '0,0,0,0');
  click('Export PNG');
  await until('PNG downloaded',() => exported);
  const output = await createImageBitmap(exported!);
  assert(output.width === width && output.height === height && calls === 3,'Local export changed dimensions or called generation');
  const canvas = Object.assign(document.createElement('canvas'),{width,height});
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(output,0,0);
  assert(ctx.getImageData(0,0,1,1).data[3] === 0,'Export lost alpha');
  formRoot.unmount();
}

void run().then(() => {document.body.textContent = 'LAYER_UI_PASS';},error => {
  document.body.textContent = 'LAYER_UI_FAIL '+String(error);
});
