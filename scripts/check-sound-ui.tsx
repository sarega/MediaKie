import React from 'react';
import { createRoot } from 'react-dom/client';
import { ProductionStudio } from '../src/components/ProductionStudio';
import { emptyStudio, type ProductionLibrary, type ProductionSequence } from '../src/models/assets';
import { validateStudio } from '../src/models/production';
import { previewRecipeSignature, sequencePreviewProtocol } from '../src/models/sequencePreview';
import { sample } from '../src/models/productionSession';
import { media } from './production-session-fixture';

declare const SEQUENCE_PREVIEW_URL: string;
const host = document.createElement('div');
host.style.height = '95vh';
document.body.append(host);
const root = createRoot(host);
const data: ProductionLibrary = {
  schemaVersion: 1, revision: 1,
  assets: [{ ...media('scene','video',5), url: SEQUENCE_PREVIEW_URL },
    {...media('ambient','audio',5),metadata:{duration:5,bytes:480044}}],
  studio: emptyStudio(),
};
data.studio.sequence.session = {schema:1,id:'cast',context:{},beats:[],voices:[{
  id:'maya',track:2,name:'มายา',language:'th',notes:'',permission:'provider',soundVoice:'TX3LPaxmHKxFdv7VOQHJ',referenceId:'ambient',
}]};
data.studio.sequence.clips = [{id:'shot',assetId:'scene',start:0,end:5,volume:1}];
let error = '', phase = '', analyses = 0, downloads = 0, id = 0, collections = 0;
const previews: ProductionSequence[] = [];
const check = (ok:unknown,msg:string) => { if (!ok) throw Error(msg); };
window.addEventListener('error',e => {error = String(e.error?.stack ?? e.message);});
window.addEventListener('unhandledrejection',e => {error = String(e.reason);});
const wait = (ms=35) => new Promise(resolve => setTimeout(resolve,ms));
const get = (name:string) => host.querySelector<HTMLElement>('[data-testid="' + name + '"]');
const pane = () => get('production-session');
const field = (label:string) => host.querySelector<HTMLInputElement>('[aria-label="'+label+'"]');
const button = (name:string) => [...host.querySelectorAll('button')].find(b =>
  !b.closest('[hidden]') && (b.textContent?.trim() === name || b.ariaLabel === name));
const latest = () => data.studio.sequence.session?.soundSheets?.[0];
const checkLayout = () => {
  const box = pane();
  check(box.offsetHeight>80 && box.clientWidth>160, 'Collapsed sound panel');
  check(box.scrollWidth <= box.clientWidth+2, 'Sound panel overflow '+box.clientWidth+'/'+box.scrollWidth);
  check(!box.querySelector('input[type=checkbox]'), 'Unexpected checkbox');
};
async function until(test: () => unknown, msg: string) {
  for (let n=0;n<130;n++) {
    if (error) throw Error(error);
    if (test()) return;
    await wait(22);
  }
  throw Error(msg);
}
async function click(name:string) {
  phase = 'click ' + name;
  await until(() => button(name) && !button(name).disabled, 'Button missing or disabled');
  button(name).click();
  await wait();
}
async function change(name:string,value:string) {
  phase = 'change '+name;
  await until(() => field(name), 'Field missing');
  const node=field(name);
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(node),'value').set.call(node,value);
  node.dispatchEvent(new Event(node.tagName==='SELECT'?'change':'input',{bubbles:true}));
  await wait();
}
async function mark(name:string, time:number) {
  await change('Timeline playhead',String(time));
  window.dispatchEvent(new KeyboardEvent('keydown',{key:name,code:'Key'+name.toUpperCase(),bubbles:true,cancelable:true}));
  await wait();
}
function upload(name:string,file:File) {
  const transfer = new DataTransfer();
  transfer.items.add(file);
  field(name).files = transfer.files;
  field(name).dispatchEvent(new Event('change',{bubbles:true}));
}
HTMLAnchorElement.prototype.click = function () {
  check(this.download === 'sound-'+latest().id+'.zip', 'Wrong Codex package name');
  downloads++;
};
globalThis.fetch = async(url,init) => {
  const path=String(url);
  if (path.endsWith('/production')) return Response.json(data);
  if (path.endsWith('/studio')) {
    const body=JSON.parse(String(init.body));
    check(body.revision===data.revision,'Stale save');
    validateStudio(body.studio,data.assets);
    data.studio=body.studio;
    data.revision++;
    return Response.json(data);
  }
  if (path.endsWith('/sound-options')) return Response.json({
    local:true,desktop:true,openai:true,kie:true,direct:true,voices:[{name:'Kanya',locale:'th_TH'}],
  });
  if (path.endsWith('/shot-source')) {
    const body=JSON.parse(String(init.body));
    check(body.material==='audio' && body.range.from===sample(1) && body.range.to===sample(2),'Source preview sent wrong range');
    return new Response('wav',{headers:{'Content-Type':'audio/wav'}});
  }
  if (path.endsWith('/sound-cues')) {
    const job=JSON.parse(String(init.body));
    const sheet=latest();
    check(sheet.id===job.requestId && sheet.engine===job.engine && data.revision===job.revision,'Unbound analysis');
    if (job.reviewed) {
      check(!job.confirm && !job.recover && job.engine==='openai' && sheet.cues[0].text==='กลับมาก่อน',
        'Reviewed cues did not match the local draft');
      if (job.workspace==='open') {
        check(job.individual, 'Expected separate WAV request');
        return Response.json({opened:true});
      }
      if (job.workspace==='collect') return Response.json({wavs:['cue-01.wav']});
      throw Error('Unexpected reviewed sound action');
    }
    if (job.engine==='codex') {
      check(!job.confirm && !sheet.originalAudio,'Codex default sent camera sound or billing consent');
      if (job.workspace === 'open') {
        check(job.askForAudio,'Missing WAV request');
        return Response.json({opened:true,folder:'Sound-fixture'});
      }
      if (job.workspace === 'collect' && ++collections === 1) return Response.json({wavs:['mix.wav']});
      if (job.workspace === 'collect') {
        check(!sheet.cues, 'WAV import must not create a fake empty cue sheet');
        return Response.json({
          reply:{jobId:sheet.id,cues:[{start:1,end:2,department:'Ambience',text:'street tone'}]},wavs:['mix.wav'],
        });
      }
      if (job.workspace === 'wav') {
        check(job.name==='mix.wav','Wrong local WAV');
        return new Response(new Uint8Array(300),{headers:{'Content-Type':'audio/wav'}});
      }
      return new Response('fixture',{headers:{'Content-Type':'application/zip'}});
    }
    check(sheet.range.from===sample(.5) && sheet.range.to===sample(4.5),'Wrong I/O');
    check(sheet.originalAudio && sheet.direction==='ฟังเสียงข้ามรอยตัด','Wrong direction or no camera audio');
    check(job.confirm===sheet.id && job.engine==='openai','Missing consent');
    analyses++;
    return Response.json({reply:{jobId:sheet.id,cues:[
      {start:.25,end:1.25,department:'Dialogue',text:'กลับมา'},
      {start:1.5,end:2,department:'Foley',text:'rustling'},
    ]},report:{frames:8,heard:true,inputTokens:10,outputTokens:8}});
  }
  if (path.endsWith('/sound')) {
    const body=JSON.parse(String(init.body));
    const req=data.studio.sequence.session.soundRequests[0];
    check(req.mode==='guide' && req.sheetId===latest().id && req.offset===sample(1) && req.text==='กลับมาก่อน',
      'Incorrect guide or cue offset');
    check(body.revision===data.revision && req.id===body.requestId,'Guide not persisted');
    data.assets.unshift(media('sound_'+req.id,'audio',2));
    data.revision++;
    return Response.json(data);
  }
  if (path.endsWith('/assets/import')) {
    check(new Headers(init.headers).get('X-Library-Revision')===String(data.revision),'Stale WAV library');
    data.assets.unshift(media(data.assets.some(a=>a.id==='returned')?'mix':'returned','audio',2));
    data.revision++;
    return Response.json(data);
  }
  if (path.endsWith('/preview-capabilities')) return Response.json({previewProtocol:sequencePreviewProtocol});
  if (path.endsWith('/preview')) {
    const {sequence}=JSON.parse(String(init.body));
    previews.push(sequence);
    return Response.json({id:'preview-'+previews.length,status:'completed',progress:100,url:SEQUENCE_PREVIEW_URL,
      previewProtocol:sequencePreviewProtocol,recipeSignature:previewRecipeSignature(sequence),renderedDuration:5});
  }
  if (path.endsWith('/waveform')) return Response.json({start:0,step:.01,peaks:[]});
  return Response.json({});
};
function render() {
  root.render(<div key={++id} style={{height:'100%'}}>
    <ProductionStudio active editOnly projectId="sound-ui" logs={[]} onGenerate={async()=>{error='unexpected generation';}} />
  </div>);
}
async function test() {
  localStorage.setItem('mediakie-background-preview','0');
  render();
  await until(()=>get('open-timeline-sound'),'No Sound Studio button');
  await mark('i',.5);
  await mark('o',4.5);
  await click('Sound Studio');
  await until(()=>field('Astra connection')?.value==='openai','No configured analysis connection');
  checkLayout();
  check(button('Analyze once')?.disabled,'Paid analysis enabled on open');
  check(field('Include original camera audio')?.getAttribute('aria-checked')==='false','Original audio leaked by default');
  await change('Astra connection','kie');
  check(!field('Include original camera audio') && pane().innerText.includes('silent JPEG'),'Kie should only see stills');
  await change('Astra connection','openai');
  await click('Include original camera audio');
  await click('Allow upload and analysis charges');
  await change('Sound direction','ฟังเสียงข้ามรอยตัด');
  check(button('Analyze once')?.disabled && !analyses,'Consent carried across changes');
  await click('Allow upload and analysis charges');
  await click('Analyze once');
  await until(()=>latest()?.cues?.length===2 && button('Edit cue'),'Missing cues');
  check(pane().innerText.includes('8 frames read') && pane().innerText.includes('audio read'),'No coverage report');
  checkLayout();
  await click('Edit cue');
  await change('Cue text','กลับมาก่อน');
  await change('Cue in','0.5');
  await change('Cue out','5');
  await click('Save cue');
  check(pane().innerText.includes('Check cue'), 'Accepted out-of-range dialogue');
  await change('Cue out','1.5');
  await click('Save cue');
  button('Draft separate WAVs').closest('details').open = true;
  await click('Draft separate WAVs');
  await click('Read reviewed WAVs');
  await until(()=>field('Codex WAV')?.querySelector('option:nth-child(2)')?.textContent==='cue-01.wav','No reviewed WAVs');
  check(analyses===1,'Repeated paid analysis');
  checkLayout();
  await click('Use all cues · Seed mix');
  check(field('Sound operation').value==='soundtrack' && field('Sound script').value.includes('0.500s–1.500s Dialogue: "กลับมาก่อน"'),'Seed missing timing');
  await change('Sound performer','maya');
  check(field('Use performer reference')?.getAttribute('aria-checked')==='false','Voice reference enabled by default');
  await click('Use performer reference');
  await click('Review sound request');
  check(pane().innerText.includes('Silent picture + full voice reference · 4.000s') &&
    pane().innerText.includes('first speaker only') && button('Submit once').disabled, 'Voice reference missing from consent');
  await change('Sound performer','');
  check(!field('Use performer reference') && !button('Submit once'), 'Stale voice attachment');
  await change('Sound performer','maya');
  check(field('Use performer reference')?.getAttribute('aria-checked')==='false','Voice reference retained across performers');
  await click('Astra cues');
  await click('Use cue · 1s');
  check(field('Sound operation').value==='dialogue' && field('Sound script').value==='กลับมาก่อน','Wrong selected words');
  await change('Sound performer','maya');
  check(field('Dialogue voice').value==='TX3LPaxmHKxFdv7VOQHJ','Character voice not restored');
  await change('Sound operation','voice');
  await click('Listen to source locally');
  await until(()=>field('Camera audio preview'),'Missing source audition');
  await click('Review sound request');
  check(pane().innerText.includes('Original sound only') && button('Submit once').disabled,'No speech-to-speech review');
  await change('Sound operation','dialogue');
  await click('Review sound request');
  check(button('Submit once')?.disabled, 'Sound generation must have separate consent');
  await change('Sound operation','guide');
  await click('Review sound request');
  await click('Make guide');
  await until(()=>get('sound-placement'),'No guide result');
  check(!field('Replace V1 sound'), 'Guide can replace camera');
  await click('B · Preview');
  await until(()=>previews.some(p=>p.audio.some(a=>a.assetId.startsWith('sound_'))),'Guide does not reach audition');
  await until(()=>Number(field('Timeline playhead').value)>.6,'Monitor did not play');
  await click('Stop loop');
  check(!data.studio.sequence.audio.length,'Preview changed the timeline');
  await click('Astra cues');
  check(latest().cues[0].text==='กลับมาก่อน','Edited cue not saved');
  upload('Sound WAV',new File([new Uint8Array(256)],'cue.wav',{type:'audio/wav'}));
  await until(()=>button('Cue 1 · 1s'),'WAV did not import');
  await click('Cue 1 · 1s');
  await click('Replace V1 sound');
  await click('Fit full take to range');
  await click('Full range · 0.5s');
  check(button('Add lane · 0.5s') && field('Fit full take to range').getAttribute('aria-checked') === 'false',
    'Replacing or stretching leaked to a different placement');
  await click('Cue 1 · 1s');
  await click('Replace V1 sound');
  await click('Fit full take to range');
  checkLayout();
  await click('A · Original');
  await until(()=>button('Stop loop'),'Original did not start');
  await click('B · Preview');
  await until(()=>previews.some(p=>p.audio.some(a=>a.assetId==='returned')&&p.clips[0].volumeKeys?.length===4),
    'No temporary preview with original faded');
  check(!data.studio.sequence.audio.length && !data.studio.sequence.clips[0].volumeKeys,'B committed without approval');
  await click('Place and replace V1 sound · 1s');
  await until(()=>data.studio.sequence.audio[0]?.assetId==='returned','Missing returned sound');
  const a = data.studio.sequence.audio[0];
  check(a.offset===1 && a.end===2 && a.speed===2 && a.cue.department==='Dialogue','Incorrect time, trim or bus');
  await click('Undo');
  await until(()=>!data.studio.sequence.audio.length&&!data.studio.sequence.clips[0].volumeKeys,'Undo did not restore previous mix');
  await click('Shooting');
  await click('Sound Studio');
  await click('Use clip');
  await change('Astra connection','codex');
  await click('Export for Codex');
  await until(()=>downloads===1 && button('Import cues.json'),'Codex ZIP missing');
  const text = JSON.stringify({jobId:latest().id,cues:[{start:2,end:3,department:'Foley',text:'steps'}]});
  upload('Cue file',new File([text],'cues.json',{type:'application/json'}));
  await until(()=>button('Use cue · 2s'),'Codex reply missing');
  await click('Use cue · 2s');
  check(field('Sound operation').value==='effects' && field('Sound script').value==='steps','Foley missing');
  await click('Astra cues');
  await change('Choose sound from Library','ambient');
  await click('B · Preview');
  await until(()=>previews.some(p=>p.audio.some(a=>a.assetId==='ambient')),'No monitor mix in Shooting');
  check(!get('director-monitor-canvas'),'Still monitoring guides');
  await click('Stop loop');
  await until(()=>get('director-monitor-canvas'),'Shooting monitor not restored');
  check(button('Shooting')?.ariaPressed==='true','Switched out of Shooting');
  await until(()=>latest().cues?.length===1,'Codex reply not saved');
  render();
  await until(()=>get('open-timeline-sound')&&!pane(),'Did not reload project');
  await click('Sound Studio');
  await change('Cue sheet',latest().id);
  check(button('Use cue · 2s') && analyses===1,'Lost cues or billed twice on reload');
  checkLayout();
  await click('New analysis');
  await change('Astra connection','codex');
  await click('Request a mixed WAV');
  await click('Open Codex draft');
  await click('Read from Codex');
  await until(()=>field('Codex WAV') && button('Import cues.json'),'WAV received first hid the cue importer');
  await change('Codex WAV','mix.wav');
  await click('Keep WAV in Library');
  await until(()=>field('Choose sound from Library').value==='mix','Local WAV did not come back');
  await click('Read from Codex');
  await until(()=>button('Use cue · 1s'),'Missing local cues');
  check(field('Choose sound from Library').value==='mix','Receiving cues lost the earlier WAV selection');
  checkLayout();
  await click('New analysis');
  await change('Astra connection','codex');
  await click('Start with my own cues or WAV');
  await click('Add cue');
  await change('Cue text','ฝีเท้าเบา');
  await click('Save cue');
  await until(()=>latest().cues?.[0]?.text==='ฝีเท้าเบา','Manual cue not saved');
  check(!data.studio.sequence.audio.length && analyses===1 && downloads===1,'Unrequested placement, billing or ZIP');
}
test().then(()=>{document.body.innerText='SOUND_UI_PASS';}).catch(e=>{
  document.body.innerText='SOUND_UI_FAIL '+phase+' · '+e+' · '+(pane()?.innerText ?? host.innerText.slice(-600));
});
