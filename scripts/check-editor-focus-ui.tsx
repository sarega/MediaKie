// Offline browser regression for the Shooting workspace. Deliberately use the
// same video both in the edit and as a preview-only animatic.
import React from 'react';
import {createRoot} from 'react-dom/client';
import {ProductionStudio} from '../src/components/ProductionStudio';
import {emptyStudio, type ProductionLibrary} from '../src/models/assets';
import {emptyPlan} from '../src/models/shooting';
import {editorLayoutKey} from '../src/models/editorLayout';
import {EditorMenuContext,type EditorActions} from '../src/ui/editorActions';

declare const SEQUENCE_PREVIEW_URL:string;
const host=document.createElement('div');
host.style.cssText='width:1200px;height:745px';
document.body.append(host);
const studio=emptyStudio();
const note='Follow @Animatic on this pass.';
const track={color:'#5eead4',mute:false,solo:false,locked:false};
studio.sequence.fps=24;
studio.sequence.clips=[{id:'clip',assetId:'film',start:0,end:5,volume:1}];
studio.sequence.shooting={
  ...emptyPlan(24),durationFrames:120,
  directorState:{modality:'video',modelId:'happywan/video-prime',resolution:'720P',spanSec:5,directionText:note},
  tracks:[
    {...track,id:'prompt',label:'Prompt',role:'Direction',regions:[
      {id:'prompt1',inFrame:0,outFrame:120,kind:'text',text:note},
    ]},
    {...track,id:'anim',label:'Animatic · Blockout',role:'Storyboard',regions:[
      {id:'anim1',inFrame:0,outFrame:120,kind:'media',assetIds:['film'],sourceIn:0,sourceDuration:5,usage:'preview',previewOnly:true},
    ]},
    {...track,id:'still',label:'Reference',role:'Storyboard',regions:[
      {id:'still1',inFrame:0,outFrame:120,kind:'media',assetIds:['frame'],sourceIn:0,usage:'reference'},
    ]},
  ]
};
const data:ProductionLibrary={schemaVersion:1,revision:1,studio,assets:[
  {id:'film',name:'Scene 01 · 01 · Shot 01 · Animatic',kind:'video',role:'video',source:'imported',
    url:SEQUENCE_PREVIEW_URL,metadata:{duration:5},tags:[],createdAt:''},
  {id:'frame',name:'Frame',kind:'image',role:'character',source:'imported',tags:[],createdAt:'',metadata:{},
    url:'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="100" height="100"%3E%3C/svg%3E'},
]};
globalThis.fetch=async(url,opts)=>{
  if (String(url).endsWith('/production')) return Response.json(data);
  if (String(url).endsWith('/studio')) {
    data.studio=JSON.parse(String(opts?.body)).studio;
    data.revision++;
    return Response.json(data);
  }
  return Response.json({});
};
const get=(selector:string)=>host.querySelector<HTMLElement>(selector);
const test=(id:string)=>get('[data-testid="'+id+'"]');
const visible=(el?:HTMLElement|null)=>!!el?.getClientRects().length;
const tick=()=>new Promise(resolve=>setTimeout(resolve,40));
const check=(ok:unknown,label:string)=>{if (!ok) throw Error(label);};
async function until(ok:()=>unknown,label:string) {
  for(let i=0;i<75;i++){ if(ok())return; await tick(); }
  throw Error(label);
}
async function click(selector:string) {
  const button=get(selector);
  if (!button || !visible(button) || button.matches(':disabled')) throw Error('Unreachable '+selector);
  button.click();await tick();
}
const byTest=(id:string)=>click('[data-testid="'+id+'"]');
const escaped=()=>window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
const shifted=async (letter:string,target:HTMLElement=document.body,repeat=false)=>{
  const event=new KeyboardEvent('keydown',{key:letter,code:'Key'+letter,shiftKey:true,bubbles:true,cancelable:true,repeat});
  target.dispatchEvent(event);
  await tick();
  return event.defaultPrevented;
};
async function run() {
  let requests=0;
  localStorage.setItem('mediakie-background-preview','0');
  localStorage.setItem(editorLayoutKey,JSON.stringify({libraryWidth:270,inspectorWidth:355,upperFraction:0.57}));
  localStorage.removeItem('mediakie-editor-library-collapsed');
  const menu:{current?:EditorActions}={};
  createRoot(host).render(<EditorMenuContext.Provider value={actions=>{menu.current=actions;}}>
    <ProductionStudio active editOnly agentTarget="goShooting" projectId="focus" logs={[]}
      onGenerate={async()=>{requests++;}}/>
  </EditorMenuContext.Provider>);
  await until(()=>visible(test('shooting-inputs')) && visible(test('director-program-pane')),'Missing Shooting workspace');
  await tick();
  const prompt=()=>get('[aria-label="Director note for take"]') as HTMLTextAreaElement;
  const rect=(id:string)=>test(id)!.getBoundingClientRect();
  const program='director-program-pane', refs='director-refs-pane';
  const width=rect(program).width;
  const library=test('editor-library-panel')!;
  const saved=localStorage.getItem(editorLayoutKey);
  check(visible(library) && !visible(get('[aria-label="Filter library media"]')),'Library default');
  await click('[aria-label="Library filters"]');
  check(visible(get('[aria-label="Filter library media"]')),'Unreachable filters');
  await click('[aria-label="Library filters"]');
  check(width>350 && rect(program).height>220,'Small program picture');
  check(rect('timeline-primary-toolbar').height<=40 && test('timeline-primary-toolbar')!.parentElement!.offsetHeight<=54,'Two-row toolbar');
  check(visible(test('shooting-generate-btn')) && !visible(test('shooting-compiled-prompt')),'Unexpected initial disclosure');
  check(prompt()?.value===note && test('shooting-inputs')?.textContent?.includes('Not sent · @Animatic'),'Missing warning for an unsent guide');
  check(!menu.current?.timelineAgent&&menu.current?.switchMode?.label==='Switch to Editing','Shooting menu');
  const director=prompt();
  check(!await shifted('G',director)&&visible(director),'Intercepted Shift+G while typing');
  check(await shifted('G')&&!visible(director),'Hide Shooting generator');
  check(await shifted('G',document.body,true)&&!visible(director),'Repeated shortcut toggled the panel');
  check(await shifted('G')&&prompt()===director&&director.value===note&&visible(director),'Lost Shooting generator draft');
  for(const tab of ['prompts','tracks']){
    await byTest('shooting-tab-'+tab);
    check(!visible(prompt()),'Generator covered by '+tab);
    check(await shifted('G')&&visible(prompt())&&prompt().value===note&&
      test('shooting-tab-timeline')?.getAttribute('aria-selected')==='true','Return to Final Video from '+tab);
  }
  check(await shifted('B')&&!visible(library),'Hide library');
  check(await shifted('B')&&visible(test('editor-library-panel')),'Show library');
  const movie=test(program)!.querySelector('video');
  const guide=test(refs)!.querySelector('video');
  check(guide && !guide.muted,'Guide starts muted');
  await click('button[data-layout="program"]');
  check(!visible(test(refs)) && rect(program).width>width,'Program only');
  check(guide?.muted && !visible(test('toggle-ref-labels-btn')),'Hidden guide audio or labels leaked into Program only');
  await click('button[data-layout="refs"]');
  check(!guide?.muted && visible(test('toggle-ref-labels-btn')),'Guide state did not restore');
  check(visible(test(refs)) && !visible(test(program)) && movie?.muted,'Guide board should silence program audio');
  await click('button[data-layout="split"]');
  check(Math.abs(rect(program).width-rect(refs).width)<2,'Unequal split');
  await click('button[data-layout="program-refs"]');
  check(test(program)?.querySelector('video')===movie,'Monitor remounted the player');
  await click('[aria-label="Shot notes"]');
  check(get('.ed-note-list')?.textContent?.includes(note),'Missing guide notes');
  await click('[aria-label="Shot notes"]');
  await byTest('monitor-focus');
  check(!visible(test('editor-inspector-panel')) && !visible(test('editor-library-panel')) && rect(program).width>width,'Focus mode');
  escaped();
  await until(()=>visible(test('editor-library-panel')) && visible(test('editor-inspector-panel')),'Escape did not restore sidebars');
  check(saved===localStorage.getItem(editorLayoutKey) && prompt().value===note,'Focus changed geometry or lost the prompt');
  await byTest('shooting-inputs');
  const dialog=()=>get('dialog[open]');
  check(!await shifted('E')&&!!get('[data-editor=shooting]')&&!!dialog(),'Switched modes through a dialog');
  check(!!dialog()?.querySelector('[data-status=included]') && !!dialog()?.querySelector('[data-status=preview-only]'),'Incorrect manifest');
  check(!!dialog()?.querySelector('[data-status=included] [role=switch][aria-checked=true]'),'Missing enabled input indicator');
  await click('dialog[open] [data-status=included] button');
  await until(()=>document.activeElement===dialog()?.querySelector('[data-status=excluded] [role=switch][aria-checked=false]'),
    'Excluding an input lost focus or still showed it enabled');
  check(!!dialog()?.querySelector('[data-status=excluded]') && !dialog()?.querySelector('[data-status=included]'),'Exclusion did not recompute inputs');
  await click('dialog[open] [data-status=excluded] button');
  await click('dialog[open] [data-status=preview-only] button');
  await until(()=>!dialog() && visible(test('track-input-mode')),'Input shortcut did not open Tracks');
  const mode=test('track-input-mode')!;
  check(mode.textContent?.includes('Animatic') && mode.querySelector('[aria-checked=true]'),'Shortcut changed the region or its usage');
  check(document.activeElement===mode,'Shortcut did not move focus to Preview only');
  await byTest('shooting-tab-timeline');
  check(prompt().value===note,'Returning from Tracks changed the prompt');
  await click('[data-editor-panel="inspector"]');
  check(!visible(test('editor-inspector-panel')),'Inspector did not collapse');
  await click('[data-editor-panel="inspector"]');
  check(visible(prompt()) && prompt().value===note,'Inspector did not restore');
  document.documentElement.dataset.theme='light';
  host.style.width='895px';host.style.height='635px';
  await until(()=>!visible(test('editor-library-panel')),'Compact layout did not prioritize preview');
  await tick();
  const send=rect('shooting-generate-btn'), side=rect('editor-inspector-panel');
  check(send.bottom<=side.bottom && send.top>=side.top && send.right<=side.right,'Generate button clipped');
  await click('[data-editor-panel="library"]');
  check(visible(test('editor-library-panel')),'Compact library unreachable');
  await click('[data-editor-panel="library"]');
  host.style.width='1200px';
  await until(()=>visible(test('editor-library-panel')),'Narrow mode changed the wide layout');
  check(requests===0 && localStorage.getItem(editorLayoutKey)===saved,'Unexpected side effects');
  // A stopped transport parks on the exclusive end. The monitor must hold
  // the last video frame without moving the cursor or extending the shot.
  const head=get('[data-ui-role=timeline-playhead]') as HTMLInputElement;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(head,head.max);
  head.dispatchEvent(new Event('input',{bubbles:true}));
  await until(()=>get('[aria-label="Playhead time"]')?.textContent?.includes('00:05:00 /'),'Did not reach the end');
  const lastGuide=()=>test(refs)?.querySelector('video');
  await until(()=>Math.abs((lastGuide()?.currentTime??-1)-119/24)<0.005,
    'No final guide at the exclusive end · '+test(refs)?.textContent);
  await click('.ed-mode button:first-child');
  check(!test(refs),'Guide entered Editing');
  await click('.ed-mode button:last-child');
  await until(()=>Math.abs((lastGuide()?.currentTime??-1)-119/24)<0.005,'Final guide missing after return to Shooting');
  check((get('[data-ui-role=timeline-playhead]') as HTMLInputElement).valueAsNumber===5 &&
    data.studio!.sequence.shooting!.tracks[1].regions[0].outFrame===120 && requests===0,'Parked frame changed shot timing');
  check(await shifted('E')&&!!get('[data-editor=editing]'),'Switch to Editing');
  menu.current?.timelineAgent?.run();
  await until(()=>visible(test('timeline-agent-modal')),'Open Co-Pilot from the editor menu');
  check(!menu.current&&!await shifted('G'),'Editor actions remained active over Co-Pilot');
  await click('[aria-label="Close AI Co-Pilot"]');
  menu.current?.fullscreen?.run();
  await until(()=>test('editor-preview-panel')?.dataset.fullscreen==='true','Enter preview from the editor menu');
  check(menu.current?.fullscreen?.label==='Exit full screen preview'&&!menu.current?.switchMode&&!menu.current?.aiGen,'Full screen menu');
  menu.current?.fullscreen?.run();
  await until(()=>test('editor-preview-panel')?.dataset.fullscreen==='false','Return to editor from the menu');
  check(await shifted('G')&&visible(test('timeline-ai-gen-panel')),'Open Editing AI Gen');
  const editPrompt=get('[aria-label="Timeline generation prompt"]') as HTMLTextAreaElement;
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!.call(editPrompt,'Unsent draft');
  editPrompt.dispatchEvent(new Event('input',{bubbles:true}));
  check(!await shifted('E',editPrompt)&&!!get('[data-editor=editing]'),'Changed modes while writing');
  check(await shifted('G')&&!visible(editPrompt),'Hide Editing AI Gen');
  await byTest('toggle-ai-gen-panel');
  check(visible(editPrompt)&&editPrompt.value==='Unsent draft','Lost Editing prompt on reopen');
  check(await shifted('E')&&!!get('[data-editor=shooting]')&&requests===0,'Switch to Shooting without submitting');
  document.body.textContent='EDITOR_FOCUS_PASS';
}
run().catch(e=>{document.body.textContent='EDITOR_FOCUS_FAIL '+(e?.stack||e);});
