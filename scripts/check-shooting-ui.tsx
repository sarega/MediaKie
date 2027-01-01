import React from 'react';
import { createRoot } from 'react-dom/client';
import { saveEditorShortcuts } from '../src/components/useEditorShortcuts';
import { defaultShortcuts } from '../src/models/editorShortcuts';
import { ProductionStudio } from '../src/components/ProductionStudio';
import { emptyStudio, type ProductionLibrary } from '../src/models/assets';
declare const SEQUENCE_PREVIEW_URL: string;
const host = document.createElement('div');
document.body.append(host);
host.style.height = '92vh';
const root = createRoot(host);
const data: ProductionLibrary = {
  schemaVersion: 1,
  revision: 1,
  studio: emptyStudio(),
  assets: [
    {
      id: 'a',
      name: 'Anna',
      kind: 'image',
      role: 'character',
      tags: [],
      source: 'imported',
      createdAt: '',
      metadata: {},
      url: 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="100" height="100"%3E%3C/svg%3E',
    },
    {
      id: 'm',
      name: 'Motion',
      kind: 'video',
      role: 'video',
      tags: [],
      source: 'imported',
      createdAt: '',
      metadata: { duration: 5 },
      url: SEQUENCE_PREVIEW_URL,
    },
  ],
};
globalThis.fetch = async (url, opts) => {
  if (String(url).endsWith('/production')) return Response.json(data);
  if (String(url).endsWith('/studio')) {
    data.studio = JSON.parse(String(opts!.body)).studio;
    data.revision++;
    return Response.json(data);
  }
  return Response.json({});
};
const query = (id: string) => host.querySelector<HTMLElement>('[data-testid="' + id + '"]');
const button = (name: string) =>
  Array.from(host.querySelectorAll('button')).find(
    (b) => b.getAttribute('aria-label') === name || b.textContent?.trim() === name,
  );
const count = () => host.querySelectorAll('[data-testid="reference-region"]').length;
async function until(test: () => unknown, message: string) {
  for (let i = 0; i < 180; i++) {
    if (test()) return;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw Error(message);
}
async function click(name: string) {
  await until(() => button(name) && !button(name)!.matches(':disabled'), 'Missing ' + name);
  button(name)!.click();
  await new Promise((r) => setTimeout(r, 32));
}
async function run() {
  localStorage.setItem('mediakie-background-preview', '0');
  let logs:import('../src/types').GenerationLog[]=[];
  let submitted:any;
  const render = (key: string) =>
    root.render(
      <div style={{ height: '100%' }} key={key}>
        <ProductionStudio
          onGenerate={async (prompt,_image,_video,params) => {
            submitted=params;
            const id=params.__layerRequestId;
            data.assets.push({...data.assets[1],id:'voice-result',kind:'audio',name:'Voice',metadata:{duration:2.51},generationLogId:id});
            logs=[{id,prompt,type:'audio',status:'success',settingsSnapshot:params,modelName:'ElevenLabs'} as any];
            render('reload');
          }}
          active
          editOnly
          projectId="guide"
          logs={logs}
        />
      </div>,
    );
  render('first');
  await click('Shooting');
  await click('Tracks');
  await click('Add at playhead');
  await until(() => query('active-references')?.textContent?.includes('Anna'), 'Anna missing on empty sequence');
  // The same saved bindings drive reference commands and the Editing toolbar.
  const press = (key:string,code:string,options:KeyboardEventInit={})=>{
    const event=new KeyboardEvent('keydown',{key,code,bubbles:true,cancelable:true,...options});
    document.body.dispatchEvent(event);
    return event.defaultPrevented;
  };
  saveEditorShortcuts({...defaultShortcuts,copy:['Shift+C'],paste:['Shift+V'],duplicateRegion:['Shift+D']});
  await until(()=>button('Duplicate')?.getAttribute('aria-keyshortcuts')==='Shift+D','Shooting did not update key hints');
  if (press('c','KeyC',{metaKey:true}) || press('C','KeyC',{shiftKey:true,isComposing:true})) throw Error('Shooting used old or composing shortcut');
  if (!press('ฉ','KeyC',{shiftKey:true})) throw Error('Shooting ignored custom copy');
  await until(()=>button('Paste ref (Shift + V)'),'Missing custom paste shortcut');
  if (!press('D','KeyD',{shiftKey:true})) throw Error('Shooting ignored custom duplicate');
  await until(()=>count()===2,'Custom duplicate failed');
  await click('Undo');
  await until(()=>count()===1,'Undo of custom duplicate failed');
  saveEditorShortcuts(defaultShortcuts);
  const tile = query('reference-region')!;
  tile.click();
  const zoom = Number.parseFloat(tile.style.width) / 5;
  const drag = (element: HTMLElement, seconds: number) => {
    // Synthetic events do not create a browser pointer capture.
    tile.setPointerCapture = () => {};
    tile.hasPointerCapture = () => true;
    for (const [type, offset] of [
      ['pointerdown', 0],
      ['pointermove', seconds * zoom],
      ['pointerup', seconds * zoom],
    ] as const) {
      element.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 7, clientX: 10 + offset }));
    }
  };
  drag(tile, 2);
  await until(() => Number.parseFloat(tile.style.left) === 2 * zoom, 'Move failed');
  drag(tile.querySelector<HTMLElement>('[data-edge="right"]')!, 3);
  await until(() => Number.parseFloat(tile.style.width) === 8 * zoom, 'Resize failed');
  drag(tile.querySelector<HTMLElement>('[data-edge="left"]')!, -2);
  await until(() => Number.parseFloat(tile.style.left) === 0, 'Start trim failed');
  await click('To session end');
  await click('Mute reference');
  await until(() => query('active-references')?.textContent === '', 'Mute failed');
  await click('Mute reference');
  const transfer = new DataTransfer();
  transfer.setData('application/x-mediakie-asset', 'm');
  const drop = query('reference-drop')!;
  drop.dispatchEvent(
    new DragEvent('drop', {
      dataTransfer: transfer,
      bubbles: true,
      cancelable: true,
      clientX: drop.getBoundingClientRect().left,
    }),
  );
  await until(() => count() === 2 && query('shooting-monitor')?.querySelector('video'), 'Video drop failed');
  await click('Final Video');
  const picker = () => host.querySelector<HTMLSelectElement>('[aria-label="Shooting model"]');
  await until(()=>picker()?.querySelector('option[value="kling/4-5-preview"]')?.textContent?.includes('⚠'),'Missing incompatible model warning');
  picker()!.value='kling/4-5-preview';
  picker()!.dispatchEvent(new Event('change',{bubbles:true}));
  const mixedAlert = () => Array.from(host.querySelectorAll('[role="alert"]')).find(el=>
    el.textContent.includes('Anna') && el.textContent.includes('Motion'));
  await until(()=>mixedAlert() && query('shooting-generate-btn')?.matches(':disabled'),'Mixed track warning or block missing');
  mixedAlert()!.querySelector('button')!.click();
  await until(()=>picker()?.value!=='kling/4-5-preview' && !mixedAlert(),'Compatible switch failed');
  const initial=picker()!.value;
  const select=(id:string)=>{
    picker()!.value=id;
    picker()!.dispatchEvent(new Event('change',{bubbles:true}));
  };
  const compare=query('model-comparison') as HTMLDialogElement;
  async function compareRoute(task:string,id:string) {
    query('compare-models')!.click();
    await until(()=>compare.open&&compare.clientWidth>500,'Comparison must open outside the narrow inspector');
    const group=compare.querySelector<HTMLButtonElement>('[data-task="'+task+'"]')!;
    group.click();
    const find=()=>compare.querySelector<HTMLButtonElement>('[data-route="'+id+'"]');
    await until(()=>find(),'Missing comparison for '+id);
    if(find().disabled)throw Error(id+' is blocked: '+find().textContent);
    find().click();
    await until(()=>!compare.open&&picker()?.value===id&&query('shooting-generate-btn')?.matches(':enabled'),'Failed to apply '+id);
    return find().textContent;
  }
  const horse=await compareRoute('edit','happyhorse/video-edit');
  if(!horse.includes('5s')||!horse.includes('~280'))throw Error('Wrong edit estimate '+horse);
  query('shooting-inspect-payload')!.click();
  await until(()=>query('shooting-payload-json'),'No request preview');
  const payload=()=>JSON.parse(query('shooting-payload-json')!.textContent!);
  if(!payload().input.video_url||payload().input.reference_image?.length!==1)throw Error('Missing edit media');
  const auto=await compareRoute('edit','happywan/video-prime/edit');
  if(!auto.includes('Auto')||!auto.includes('Cost unknown')||payload().input.reference_task_type!=='edit'||
    payload().input.duration!==-1||payload().input.aspect_ratio!=='adaptive')throw Error('Edit selected wrong mode '+auto);
  await compareRoute('extend','happywan/video/extend');
  if(payload().input.reference_task_type!=='extend'||(query('video-take-target') as HTMLSelectElement).value!=='off')
    throw Error('Extension could cover the original');
  await compareRoute('motion','kling-3.0/motion-control');
  if(payload().input.video_urls?.length!==1||payload().input.input_urls?.length!==1)throw Error('Kling inputs missing');
  await compareRoute('replace','wan/2-2-animate-replace');
  if('prompt' in payload().input||!payload().input.image_url||!payload().input.video_url||
    host.querySelector<HTMLElement>('.ed-prompt')?.offsetHeight||/data:|https?:|projects\//.test(JSON.stringify(payload())))
    throw Error('Unexpected prompt, missing inputs or media leak in preview');
  select('veo-3.1');
  await until(()=>payload().blocked&&query('shooting-generate-btn')?.matches(':disabled')&&
    Array.from(host.querySelectorAll('[role="alert"]')).some(e=>e.textContent.includes('Motion')&&e.textContent.includes('Video references unsupported')),
    'Veo failed to block only the incompatible track');
  query('shooting-generate-btn')!.click();
  if(submitted||count()!==2)throw Error('Comparing models submitted a job or removed a track');
  select(initial);
  await until(()=>!!payload().input,'Cannot return to the initial choice');
  query('shooting-inspect-payload')!.click();

  await click('Tracks');
  const details = query('shooting-range') as HTMLDetailsElement;
  details.open = true;
  await until(() => details.textContent?.includes('Motion'), 'Range context missing');
  await click('Play timeline');
  await until(
    () => Number(host.querySelector<HTMLInputElement>('[aria-label="Timeline playhead"]')?.value) > 0.2,
    'No movement',
  );
  await click('Pause timeline');
  await click('Split at playhead');
  await until(() => count() === 3, 'No split');
  await click('Undo');
  await until(() => count() === 2, 'No undo');
  await click('Redo');
  await until(() => count() === 3, 'No redo');
  await click('Lock reference track');
  if (!button('Remove')?.matches(':disabled')) throw Error('Lock failed');
  await until(() => data.studio?.sequence.shooting?.tracks[1]?.locked, 'Autosave failed');
  const head = () => host.querySelector<HTMLInputElement>('[aria-label="Timeline playhead"]')!.value;
  const at = head();
  await click('Editing');
  if (query('reference-lane') || data.studio?.sequence.clips.length) throw Error('References leaked into Editing');
  await click('Shooting');
  if (head() !== at) throw Error('Mode switch lost playhead');
  const oldButton = button('Shooting');
  render('reload');
  await until(() => !oldButton?.isConnected, 'Reset');
  await click('Shooting');
  await until(() => count() === 3 && query('active-references')?.textContent?.includes('Anna'), 'Restore failed');
  if(submitted)throw Error('Unexpected generation');
  await click('Draft');
  await click('Voice');
  await until(()=>query('shooting-voice'),'Voice panel missing');
  const field=(name:string)=>query('shooting-voice').querySelector<HTMLSelectElement>('[aria-label="'+name+'"]');
  const speechIds=Array.from(field('Speech model').options).map(o=>o.value);
  const expectedSpeechIds=['google/gemini-3-8-flash-tts','elevenlabs/text-to-speech-turbo-2-5','elevenlabs/text-to-dialogue-v3','elevenlabs/text-to-speech-multilingual-v2','elevenlabs/text-to-speech-v4','elevenlabs/text-to-speech-v4-turbo','google/gemini-2-5-pro-tts','google/gemini-3-1-flash-tts','google/gemini-3-8-flash-lite-tts'];
  if(speechIds.length!==expectedSpeechIds.length||!expectedSpeechIds.every(id=>speechIds.includes(id))||field('Voice').options.length<4)throw Error('Missing voices');
  await click('Add still at playhead');
  await click('Append still');
  await until(()=>button('Go to still 2'),'Still not appended');
  const script=field('Shooting script');
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(script,'สวัสดีครับ\nสวัสดีค่ะ');
  script.dispatchEvent(new Event('input',{bubbles:true}));
  await until(()=>field('Voice for line 2'),'Missing speaker');
  field('Voice for line 2').value='EXAVITQu4vr4xnSDxMaL';
  field('Voice for line 2').dispatchEvent(new Event('change',{bubbles:true}));
  await new Promise(r=>setTimeout(r,50));
  query('shooting-voice').querySelectorAll('button').forEach(b=>{if(b.textContent.startsWith('Generate speech'))b.click()});
  await until(()=>field('Voice take')?.value==='voice-result','Voice missing');
  const lines=JSON.parse(submitted.dialogue);
  if(lines.length!==2||lines[0].voice===lines[1].voice||lines[1].text!=='สวัสดีค่ะ')throw Error('Wrong dialogue');
  await click('Go to still 1');
  if(field('Shooting script').value)throw Error('Script leaked into previous still');
  await click('Go to still 2');
  if(!field('Shooting script').value.includes('สวัสดีค่ะ'))throw Error('Script lost on shot switch');
  await click('Go to still 1');
  const place=Array.from(query('shooting-voice').querySelectorAll('button')).find(b=>b.textContent.startsWith('Place at 00'));
  if(!place)throw Error('Missing original anchor');
  place.click();
  await until(()=>data.studio.sequence.shooting.tracks.some(t=>t.label==='Audio Ref'),'Voice not saved');
  const tracks=data.studio.sequence.shooting.tracks;
  const boards=tracks.find(t=>t.label==='Animatic').regions;
  const spoken=tracks.find(t=>t.label==='Audio Ref').regions[0];
  if(spoken.inFrame!==boards[1].inFrame||spoken.kind!=='media'||spoken.usage!=='reference'||spoken.previewOnly||boards[0].outFrame!==boards[1].inFrame)throw Error('Wrong guide timing');
  await click('Preview only');
  await until(()=>data.studio.sequence.shooting.tracks.some(t=>t.label==='Voice guide'&&t.regions.some(r=>r.kind==='media'&&r.usage==='preview'&&r.previewOnly)),'Preview voice would be uploaded');
  await click('Use still as video start frame →');
  await until(()=>data.studio.sequence.shooting.directorState?.firstFrameAssetId==='a','Still not bound');
  await click('Prompts');
  const asset=host.querySelector<HTMLTextAreaElement>('[aria-label="Prompt asset"]')!;
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!.call(asset,'Blue sunset over Bangkok');
  asset.dispatchEvent(new Event('input',{bubbles:true}));
  await click('Save prompt');
  await until(()=>JSON.stringify(data.studio.promptAssets??[]).includes('Blue sunset over Bangkok'),'Prompt not saved');
  await click('Use on Prompt Track');
  await until(()=>host.querySelector('[data-testid="shooting-tab-timeline"][aria-selected="true"]'),'Prompt did not return to Final Video');
  root.unmount();
}
void run().then(
  () => {
    document.body.textContent = 'SHOOTING_PASS';
  },
  (error) => {
    document.body.textContent = 'SHOOTING_FAIL ' + String(error);
  },
);
