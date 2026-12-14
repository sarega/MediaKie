import React, {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {QuickModelPicker} from '../src/ui/composer/QuickModelPicker';
import {MODEL_REGISTRY} from '../src/models/registry';
import type {AIModel} from '../src/types';
import type {Workflow} from '../src/models/workflows';

const host = document.createElement('div');
document.body.append(host);
host.style.cssText = 'position:fixed;bottom:20px;left:40px';
const initial = MODEL_REGISTRY.find(model => model.id === 'nano-banana-3' && model.category === 'text-to-image')!;
let selection: {id:string; workflow:Workflow} | undefined;
let browsed = false;
function Fixture() {
  const [model,setModel] = useState<AIModel>(initial);
  const [workflow,setWorkflow] = useState<Workflow>('text-to-image');
  return <QuickModelPicker model={model} workflow={workflow} onBrowse={() => {browsed = true;}}
    onSelect={(next,mode) => {selection = {id:next.id,workflow:mode};setModel(next);setWorkflow(mode);return true;}}/>;
}
const root = createRoot(host);
root.render(<Fixture/>);
const picker = () => document.querySelector('[aria-label="Quick model picker"]');
const trigger = () => host.querySelector<HTMLButtonElement>('button')!;
const find = (label:string) => Array.from(picker()?.querySelectorAll('button') || []).find(el => el.textContent?.startsWith(label));
async function until(test:()=>unknown,message:string) {
  for (let attempt=0; attempt<60; attempt++) {
    if (test()) return;
    await new Promise(resolve => setTimeout(resolve,20));
  }
  throw new Error(message);
}
async function run() {
  await until(trigger,'Composer trigger missing');
  trigger().click();
  await until(() => picker()?.querySelector('[aria-label="Google"]'),'Google group missing');
  if (find('HappyWan')) throw new Error('Video model leaked into image picker');
  if (picker()!.getBoundingClientRect().bottom > trigger().getBoundingClientRect().top) throw new Error('Picker did not open above trigger');
  if (find('Nano Banana 3 Edit')) throw new Error('Image-to-image model leaked into text-to-image workflow');
  (find('All models') as HTMLButtonElement).click();
  await until(()=>find('Nano Banana 3 Edit'),'All-models mode did not show edit models');
  (find('Nano Banana 3 Edit') as HTMLButtonElement).click();
  await until(() => selection?.id === 'nano-banana-3' && selection.workflow === 'image-to-image' && !picker(),
    'One click did not switch to the edit model and close the list');
  trigger().click();
  await until(picker,'Picker did not reopen');
  document.activeElement?.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
  await until(() => !picker() && document.activeElement === trigger(),'Escape failed to restore focus');
  trigger().click();
  await until(() => find('Browse models'),'Detailed browser entry missing');
  (find('Browse models') as HTMLButtonElement).click();
  await until(() => browsed && !picker(),'Detailed browser action failed');
  root.unmount();
}

void run().then(() => {document.body.textContent = 'QUICK_PICKER_PASS';},error => {
  document.body.textContent = 'QUICK_PICKER_FAIL '+String(error);
});
