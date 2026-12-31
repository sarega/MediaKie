// Real Shooting components and local callback only. No API or media upload.
import React from 'react';
import {createRoot} from 'react-dom/client';
import {ProductionStudio} from '../src/components/ProductionStudio';
import type {ProductionLibrary} from '../src/models/assets';
import {validateStudio} from '../src/models/production';
import type {GenerationLog} from '../src/types';
import {animaticCut, note} from './animatic-shooting-fixture';

declare const SEQUENCE_PREVIEW_URL:string;
const {studio,assets,plan,media}=animaticCut();
plan.directorState!.promptOverride='Keep my custom edit. '+note;
const data:ProductionLibrary={schemaVersion:1,revision:1,studio,assets};
const host=document.createElement('div');
host.style.cssText='width:1200px;height:750px';
document.body.append(host);
const root=createRoot(host);
let logs:GenerationLog[]=[];
let calls=0;
let mixed=false;
let error='';
let key=0;
const selector=(css:string)=>host.querySelector<HTMLElement>(css);
const test=(id:string)=>selector('[data-testid="'+id+'"]');
const button=(name:string)=>[...host.querySelectorAll('button')].find(b=>b.getAttribute('aria-label')===name||b.textContent?.trim()===name);
const generate=()=>test('shooting-generate-btn') as HTMLButtonElement;
const program=()=>test('director-program-pane');
const film=()=>program()?.querySelector('video')?.getAttribute('src');
const delay=(ms=45)=>new Promise(resolve=>setTimeout(resolve,ms));
function check(ok:unknown,message:string){if(!ok)throw Error(message);}
async function until(test:()=>unknown, message:string) {
  for(let n=0;n<130;n++){
    if(error)throw Error(error);
    if(test())return;
    await delay(30);
  }
  throw Error(message+' '+host.innerText.slice(0,620));
}
async function click(node:HTMLElement|undefined|null) {
  check(node?.getClientRects().length&&!node.matches(':disabled'),'Control unavailable '+node?.outerHTML.slice(0,100));
  node!.click();await delay();
}
globalThis.fetch=async(url,opts)=>{
  if(String(url).endsWith('/production'))return Response.json(data);
  if(String(url).endsWith('/studio')){
    const next=JSON.parse(String(opts?.body)).studio;
    try{validateStudio(next,data.assets);}catch(e){error=String(e);throw e;}
    data.studio=next;data.revision++;
    return Response.json(data);
  }
  return Response.json({});
};
function render(){
  root.render(<div key={key} style={{height:'100%'}}><ProductionStudio projectId="animatic-test" active editOnly agentTarget="goShooting" logs={logs}
    onGenerate={async(prompt,_img,_video,params)=>{
      const id=params?.__layerRequestId;
      const snap=data.studio?.shootingTakes?.snapshots.find(s=>s.requestId===id);
      try{
        check(snap?.bundle&&snap.compiledPrompt===prompt,'Snapshot not saved before callback');
        if(mixed)check(prompt.includes('Video2')&&prompt.includes('Audio1')&&prompt.includes('camera motion')&&!prompt.includes('Old pair'),
          'Stale frame prompt or missing live track');
        else check(prompt.includes('Keep my custom edit.'),'Lost prompt on retake');
        check(prompt.includes('Video1')&&prompt.includes('Image1')&&!prompt.includes('@Animatic'),'Custom prompt or slot mismatch '+calls+' '+prompt.slice(0,290));
        check(params?.__workflow==='reference'&&params?.reference_video_urls?.length===(mixed?2:1)&&params.reference_video_urls[0]==='/library/blockout.mp4','Video missing');
        if(mixed){
          check(params.reference_video_urls[1]==='/library/live.mp4','Ordinary video missing');
          check(params.reference_audio_urls?.length===1&&params.reference_audio_urls[0]==='/library/line.wav','Audio missing');
          check(!snap!.bundle!.director.firstFrameAssetId&&!snap!.bundle!.director.lastFrameAssetId,'Frame mode leaked into the shot');
        }
        check(params?.reference_image_urls?.length===1&&params.reference_image_urls[0]==='/library/actor.jpg','Image missing');
        check(!params?.first_frame_url&&!params?.last_frame_url,'Unexpected frames');
        check(snap?.target==='V1'&&snap.anchorFrame===0,'Wrong requested position '+JSON.stringify({calls,target:snap?.target,anchor:snap?.anchorFrame,range:snap?.requestRange}));
        check(snap!.manifest.filter(m=>m.status==='included').length===(mixed?4:2),'Wrong saved manifest');
        check((data.studio!.sequence.shooting!.tracks.find(t=>t.id==='lab-track-0')!.regions[0] as any).usage==='reference','Changed original track');
      }catch(e){error=String(e);throw e;}
      calls++;
      const url=SEQUENCE_PREVIEW_URL+'#take'+calls;
      data.assets.push({...media('take'+calls,4.04),generationLogId:id,url,source:'generated'});
      logs=[{id,status:'success',mediaUrl:url,type:'video'} as GenerationLog,...logs];
      render();
    }}/></div>);
}
async function run(){
  localStorage.setItem('mediakie-background-preview','0');
  render();
  await until(()=>generate()&&test('shooting-inputs'),'Shooting not ready');
  check(!data.studio!.sequence.clips.length&&!data.studio!.sequence.overlays?.length,'Guide occupied an edit');
  check(!button('Send Animatic')&&!generate().disabled,'References must be sent automatically');
  check(test('shooting-tab-final')?.getAttribute('aria-label')==='Reference','Wrong input mode');
  check(![...host.querySelectorAll('select')].some(el=>el.value==='start'||el.value==='end'),'Automatic endpoints');
  check(test('shooting-inputs')?.title.includes('1 image · 1 video'),'Wrong input count');
  await click(test('shooting-inputs'));
  check(host.querySelectorAll('dialog[open] [data-status=included]').length===2,'Wrong dialog count');
  await click(selector('dialog[open] [aria-label=Close]'));
  check(calls===0,'Opening inputs caused a submission');
  generate().click();generate().click();
  await until(()=>calls===1&&program()?.dataset.track==='V1'&&film()?.endsWith('#take1'),'First take missing in Program');
  check(host.innerText.includes('In Timeline · V1'),'Missing timeline label');
  await until(()=>!generate().disabled,'Second take unavailable');
  await click(button('Retake'));
  await until(()=>generate() && !generate().disabled,
    'Retake lost the frozen guide or prompt');
  check(test('shooting-inputs')?.title.includes('1 image · 1 video'),'Retake lost reference slots');
  await click(generate());
  await until(()=>calls===2&&test('shooting-use-take')&&host.innerText.includes('In stack'),'Missing alternate');
  check(film()?.endsWith('#take1'),'Retake replaced the active comp');
  check(test('shooting-use-latest')?.textContent==='Use T2','Missing direct alternate action');
  await until(()=>!!generate()?.querySelector('.ed-cost'),'Missing estimate');
  const action = generate();
  check(action.scrollWidth<=action.clientWidth+1 && action.clientHeight<42,'Generate price wraps or overflows');
  const nav = selector('.ed-main-tabs')!;
  const controls = [...nav.querySelectorAll('button')].map(b=>b.getBoundingClientRect()).filter(b=>b.width);
  check(controls.every((b,i) => b.left >= nav.getBoundingClientRect().left-1 && b.right <= nav.getBoundingClientRect().right+1 &&
    controls.slice(i+1).every(c=>b.bottom<=c.top || c.bottom<=b.top || b.right<=c.left || c.right<=b.left)), 'Overlapping take controls');
  await click(test('shooting-use-latest'));
  await until(()=>film()?.endsWith('#take2'),'Use Take did not change Program');
  check(!test('shooting-use-latest'),'Already active take offered again');
  await click(button('Save project'));
  await until(()=>data.studio!.sequence.clips[0]?.takeStack?.active==='2','Take change not saved');
  const q=data.studio!.sequence;
  check(q.clips.length===1&&q.clips[0].assetId==='take1'&&!q.overlays?.length&&!q.clips[0].offset&&q.clips[0].end===92/24,'Wrong placement or duplicate');
  check(q.shooting?.tracks.some(t=>t.regions.some(r=>r.kind==='media'&&r.assetIds.includes('blockout'))),'Lost guide');
  key++;render();await delay(100);
  await until(()=>film()?.endsWith('#take2'),'Active take lost on reload');
  check(selector('.ed-output-spec')?.textContent?.includes('V1'),'Reload lost the destination stack');
  await click(test('shooting-use-take'));
  await until(()=>film()?.endsWith('#take1'),'Failed to switch back');
  check(calls===2,'Take selection triggered a generation');
  // Reopen a saved pair. Reference must clear both frame inputs before
  // sending still + regular video + 3D Animatic + dialogue in one take.
  await until(()=>data.studio!.sequence.clips[0]?.takeStack?.active==='1','Restored comp not saved');
  const fresh=animaticCut();
  Object.assign(fresh.plan.directorState!,{firstFrameAssetId:'start',lastFrameAssetId:'end',promptOverride:'Old pair'});
  fresh.assets.push(media('live',92/24),{...media('line',92/24),role:'voice',kind:'audio',url:'/library/line.wav'});
  for (const id of ['live','line']){
    const base=fresh.plan.tracks.find(t=>t.id==='lab-track-0')!;
    fresh.plan.tracks.push({...base,id,label:id,role:id==='line'?'Dialogue':'Storyboard',regions:[
      {id:id+'-region',kind:'media',usage:'preview',assetIds:[id],inFrame:0,outFrame:92,sourceIn:0,sourceDuration:92/24},
    ]});
  }
  data.studio=fresh.studio;data.assets=fresh.assets;logs=[];mixed=true;
  key++;render();
  await until(()=>test('shooting-tab-start-end')?.getAttribute('aria-selected')==='true','Saved pair did not open in Start + End');
  await click(test('shooting-inputs'));
  check(host.querySelectorAll('dialog[open] [data-status=included]').length===2,'Reference tracks leaked into frames');
  await click(selector('dialog[open] [aria-label=Close]'));
  await click(test('shooting-tab-final'));
  await until(()=>generate()&&!generate().disabled&&!data.studio!.sequence.shooting!.directorState!.firstFrameAssetId&&
    !data.studio!.sequence.shooting!.directorState!.lastFrameAssetId,'Mode switch retained start/end');
  // A local recording can also enter the board via Library drag and drop.
  const localVoice={id:'speaker',track:0,name:'Actor',language:'th',notes:'',referenceId:'line',permission:'local' as const};
  data.studio!.sequence.session!.voices.push(localVoice);
  validateStudio(data.studio!,data.assets);
  key++;render();await delay(100);
  await until(()=>generate()?.disabled && host.innerText.includes('Local voice guide.'),'Private recording was eligible for upload');
  check(calls===2,'Checking voice permission submitted a take');
  data.studio!.sequence.session!.voices[0].permission='provider';
  key++;render();await delay(100);
  await until(()=>test('shooting-tab-final')?.getAttribute('aria-selected')==='true','Start/end came back after reload');
  await click(test('shooting-inputs'));
  check(host.querySelectorAll('dialog[open] [data-status=included]').length===4,'Missing reference tracks');
  await click(selector('dialog[open] [aria-label=Close]'));
  await click(generate());
  await until(()=>calls===3&&film()?.endsWith('#take3'),'Mixed inputs did not place the generated video');
  document.body.textContent='ANIMATIC_TAKE_PASS';
}
run().catch(e=>{document.body.textContent='ANIMATIC_TAKE_FAIL '+(e?.stack||e);});
