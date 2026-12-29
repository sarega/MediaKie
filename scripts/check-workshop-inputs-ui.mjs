import assert from 'node:assert/strict';
import {join} from 'node:path';
import {writeFile} from 'node:fs/promises';
import {sourceFixtures,uploadSource} from './check-workshop-media.mjs';
function actions(api,name='mac'){
  const {run,wait,issues,snap}=api;
  const el=s=>'document.querySelector('+JSON.stringify(s)+')';
  const test=s=>'[data-testid="'+s+'"]';
  const until=async(expr,timeout=16000)=>{
    for(let end=Date.now()+timeout;Date.now()<end;){
      if(issues.length)throw Error(issues[0].slice(0,380));
      if(await run('!!('+expr+')'))return;
      await wait(120);
    }
    await snap('inputs-failure-'+name);
    throw Error(name+' timed out '+expr+' '+(await run('document.body.innerText.slice(-430)')));
  };
  const click=async sel=>{
    const b=el(sel);await until(b+'&&!'+b+'.matches(":disabled")');await run(b+'.click()');await wait(145);
  };
  const set=async(sel,value)=>{
    const b=el(sel);await until(b);
    await run('(()=>{const el='+b+';el.focus();Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),"value").set.call(el,'+
      JSON.stringify(String(value))+');el.dispatchEvent(new Event(el.tagName==="SELECT"?"change":"input",{bubbles:true}));el.blur()})()');
    await wait(170);
  };
  return {el,test,until,click,set};
}
export async function checkInputsUI(host,api,browser,dir){
  if(process.env.WORKSHOP_EDITOR_ONLY)return checkEditorEntry(host,api,dir);
  const {cmd,run,wait,snap,size,requests}=api;
  const {el,test,until,click,set}=actions(api);
  const created=await fetch(host+'/api/projects',{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({name:'Workshop · Devices'})});
  assert.equal(created.status,200);
  const projectId=(await created.json()).project.id;
  const endpoint=host+'/api/projects/'+projectId;
  const read=async()=>await(await fetch(endpoint+'/production')).json();
  const pick='[aria-label="Current project"]';
  const save=async()=>{
    const button='[aria-label="Save project"]';
    if(await run('!'+el(button)+'.matches(":disabled")'))await click(button);
    await until(el('.production-status')+'.textContent==="Saved to project"');return read();
  };
  await cmd('Page.reload',{ignoreCache:true});await wait(1150);
  await set(pick,projectId);
  await until(el(pick)+'.value==='+JSON.stringify(projectId));
  await size(1280,720);
  await click('[data-workshop-view=draft]');
  const references=()=>checkReferences(api,dir,save,endpoint);
  if(process.env.WORKSHOP_REFERENCES_ONLY)return references();
  await click(test('pair-tablet'));
  await until(el(test('tablet-network'))+'?.options.length>0');
  await set(test('tablet-network'),'127.0.0.1');
  await click('[aria-label="Share a flattened board preview"]');
  await click(test('start-tablet'));
  await until(el(test('tablet-url')));
  const link=await run(el(test('tablet-url'))+'.value');
  const origin=new URL(link).origin;
  assert.match(origin,/^http:\/\/127\.0\.0\.1:/);
  const original=(await read()).studio.development.items[0].versions[0];
  assert.equal(original.strokes.length,0);
  await browser(link,async pad=>{
    const p=actions(pad,'tablet');
    await pad.size(1024,768);
    await p.until('document.getElementById("number")?.innerText?.length===6');
    await until(el(test('tablet-code')));
    assert.equal(await pad.run('document.getElementById("number").innerText'),await run(el(test('tablet-code'))+'.textContent'));
    assert.equal(await pad.run('location.hash'),'');
    await click(test('tablet-allow'));
    await p.until('!document.getElementById("drawing").hidden');
    await pad.wait(250);
    const draw=async()=>{
      await pad.run('(()=>{const c=document.getElementById("ink"),r=c.getBoundingClientRect();window.xy=[r.left,r.top,r.width,r.height];})()');
      const [x,y,w,h]=await pad.run('window.xy');
      const pointer=(type,a,b,tap,pressed)=>pad.cmd('Input.dispatchMouseEvent',{type,x:x+w*a,y:y+h*b,
        button:'left',buttons:pressed?1:0,clickCount:tap,pointerType:'pen'});
      await pointer('mousePressed',.3,.65,1,true);
      for(const [a,b] of [[.47,.24],[.65,.65],[.3,.65]])await pointer('mouseMoved',a,b,0,true);
      await pointer('mouseReleased',.3,.65,1,false);
    };
    await p.click('#pen');await draw();await draw();
    await p.click('#undo');await draw();
    await pad.snap('tablet-ink');
    await pad.cmd('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
    await p.click('#send');
    await p.until('document.getElementById("queue").textContent.includes("Queued 1")');
    await pad.cmd('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
    await pad.cmd('Page.reload',{ignoreCache:true});await wait(1300);
    await p.until('!document.getElementById("drawing").hidden');
    await until(el(test('tablet-accept'))+'&&!'+el(test('tablet-accept'))+'.disabled');
    await snap('tablet-accept');
    assert.equal((await read()).studio.development.items[0].versions[0].strokes.length,0);
    await click(test('tablet-accept'));
    await until('!'+el(test('tablet-accept')));
    await p.until('document.getElementById("queue").textContent.includes("review 0")');
    const roundTrip=(await read()).studio.development.items[0].versions[0];
    assert.equal(roundTrip.strokes.length,2);
    assert.ok(roundTrip.strokes.every(s=>s.tabletId&&s.points.length>=6));
    await draw();await p.click('#send');
    await click(test('tablet-discard'));
    await until('!'+el(test('tablet-accept')));
    assert.deepEqual((await read()).studio.development.items[0].versions[0],roundTrip);
    assert.ok(pad.requests.every(req=>req.url.startsWith(origin+'/')));
    await click(test('tablet-stop'));
    await wait(280);
    await assert.rejects(fetch(origin));
  });
  await click(test('sketch-undo'));
  assert.equal((await save()).studio.development.items[0].versions[0].strokes.length,0);
  await click('[aria-label=Redo]');
  assert.equal((await save()).studio.development.items[0].versions[0].strokes.length,2);
  console.log('Two browser clients passed · local-only pairing, approved preview, Pencil strokes, offline send, refresh, accept, discard, revoke and single-step undo.');
  await checkVoice(api);
  await references();
  await checkEditorEntry(host,api,dir);
}

async function checkVoice(api){
  const {run,snap,wait,requests}=api;
  const {el,test,until,click,set}=actions(api);
  const voice=name=>test('voice-'+name);
  await click(test('agent-panel'));
  const count=requests.length;
  // Simulator never touches an audio device or speech service.
  await run(`window.voiceStarts=[];window.SpeechRecognition=class Fake{
    start(){window.voiceStarts.push(this);this.onstart()}
    abort(){this.aborted=true}
    stop(){this.onend()}
    hear(words){this.onresult({results:[[{transcript:words}]]})}
  };true`);
  await set(test('agent-input'),'Keep the line.');
  const network='[aria-label="Allow network recognition once"]';
  const speak=async()=>{
    await click(voice('open'));
    assert.equal(await run(el(voice('listen'))+'.disabled'),true);
    await set('#voice-language','th-TH');
    await click(network);
    await click(voice('listen'));
    assert.equal(await run('window.voiceStarts.at(-1).lang'),'th-TH');
    assert.equal(await run(el(voice('insert'))+'.disabled'),true);
  };
  await speak();
  await run('window.voiceStarts[0].hear("เขียนผิด")');
  await click(voice('cancel'));
  await run('window.voiceStarts[0].hear("late private words")');
  assert.ok(await run('window.voiceStarts[0].aborted'));
  assert.equal(await run(el(test('agent-input'))+'.value'),'Keep the line.');
  await speak();
  await run('window.voiceStarts[1].hear("เรือใต้แสงจันทร์")');
  await click(voice('stop'));
  await until(el(voice('words'))+'.value==="เรือใต้แสงจันทร์"');
  assert.equal(await run(el(network)+'.getAttribute("aria-checked")'),'false');
  await set(voice('words'),'เรือใบใต้แสงจันทร์');
  await snap('voice-review');
  await click(voice('insert'));
  assert.equal(await run(el(test('agent-input'))+'.value'),'Keep the line.\nเรือใบใต้แสงจันทร์');
  await speak();
  await run('window.voiceStarts[2].onerror({error:"not-allowed"})');
  await until(el(voice('dialog')+' [role=alert]')+'?.textContent.includes("Microphone")');
  await click(voice('cancel'));
  await run(`window.__MEDIAKIE_DESKTOP__=window.__MK_AV__=true; window.invokes=[];
    window.__TAURI_INTERNALS__={invoke:async(op,args)=>{
      if(op!=='workshop_voice')throw Error("Unexpected command");
      window.invokes.push(args);
      if(args.op==="cancel")return {state:"idle"};
      if(!args.allowNetwork)return {state:"ready",issue:"offline"};
      if(args.op==="read")return {state:"listening",text:"keep a wide angle"};
      if(args.op==="stop")return {state:"ready",text:"keep a wide angle"};
      return {state:"permission"};
    }};true`);
  await click(voice('open'));
  await click(voice('listen'));
  await until(el(voice('dialog')+' [role=alert]')+'?.textContent.includes("On-device")');
  await click(network);
  await click(voice('listen'));
  await until(el(voice('words'))+'.value==="keep a wide angle"');
  await click(voice('stop'));
  await click(voice('cancel'));
  await wait(200);
  const invoked=await run('window.invokes');
  assert.deepEqual(invoked.map(i=>i.op).filter(op=>op!=='read'),['start','cancel','start','stop','cancel']);
  assert.equal(invoked[0].allowNetwork,false);
  assert.equal(invoked[2].allowNetwork,true);
  assert.notEqual(invoked[0].token,invoked[2].token);
  assert.ok(invoked.slice(2).every(a=>a.token===invoked[2].token));
  assert.ok(invoked.every(a=>Object.keys(a).length===4));
  assert.ok(!requests.slice(count).some(req=>/workshop-agent\/(preview|review|send)/.test(req.url)));
  await run('delete window.__MEDIAKIE_DESKTOP__; delete window.__MK_AV__;delete window.__TAURI_INTERNALS__;delete window.SpeechRecognition;true');
  await set(test('agent-input'),'');
  await click(test('agent-close'));
  console.log('Voice simulation passed · one-time consent, Thai, edit before insert, no auto-send, denial, late callback and Mac token isolation.');
}

async function checkReferences(api,dir,save,endpoint){
  const {run,cmd,wait,snap,requests}=api;
  const {el,test,until,click,set}=actions(api,'sources');
  const upload=async(name,file)=>{
    const {root}=await cmd('DOM.getDocument');
    const {nodeId}=await cmd('DOM.querySelector',{nodeId:root.nodeId,selector:test(name)});
    await cmd('DOM.setFileInputFiles',{files:[file],nodeId});await wait(260);
  };
  const {audio,movie}=await sourceFixtures(dir);
  const document=join(dir,'starlight.txt');
  const scene='KEEP SAIL OUTLINE';
  await writeFile(document,'HIDDEN BEFORE\n'+scene+'\nHIDDEN AFTER');
  const add=()=>click(test('add-reference'));
  const attach=async()=>{
    await click(test('reference-save'));
    await until('!'+el(test('reference-dialog')));
    const library=await save();
    return library.studio.development.items[0].versions[0];
  };
  await add();
  await click('[data-reference-tab=document]');
  await upload('reference-document',document);
  await until(el(test('document-text')));
  await run(el(test('document-text'))+'.setSelectionRange(14,'+(14+scene.length)+')');
  await click(test('take-selection'));
  await set(test('reference-credit'),'private studio credit');
  const doc=await attach();
  assert.equal(doc.references[0].excerpt,scene);
  assert.ok(!JSON.stringify(doc).includes('HIDDEN'));
  await add();
  await click('[data-reference-tab=link]');
  await set(test('reference-label'),'local link label');
  await set(test('reference-url'),'https://person:pass@unopened.invalid/private');
  assert.equal(await run(el(test('reference-save'))+'.disabled'),true);
  await set(test('reference-url'),'https://unopened.invalid/private');
  await set(test('reference-excerpt'),'This text stays in the project.');
  const links=await attach();
  assert.equal(links.references.length,2);
  await add();await upload('reference-import',movie);
  await until(el(test('reference-media'))+'.value.startsWith("library/")');
  await click('[data-reference-mode=pair]');
  await set(test('reference-in'),47);await set(test('reference-out'),49);
  await click(test('prepare-reference'));
  await until('document.querySelectorAll("[data-testid=reference-preview] img").length===2');
  await snap('reference-frames');
  const pair=await attach();
  assert.equal(pair.sources.length,2);
  assert.deepEqual(pair.references[2].span.frames,pair.sources.map(s=>s.assetId));
  await click(test('sketch-undo'));
  const previous=(await save()).studio.development.items[0].versions[0];
  assert.equal(previous.sources.length,0);
  assert.deepEqual(previous.references,links.references);
  await click('[aria-label=Redo]');await save();
  await add();
  await set(test('reference-media'),'library/'+pair.references[2].span.id);
  await click('[data-reference-mode=clip]');
  const camera='[aria-label="Also copy camera sound"]';
  assert.equal(await run(el(camera)+'.getAttribute("aria-checked")'),'false');
  await click(camera);
  await set(test('reference-in'),20);await set(test('reference-out'),68);
  await click(test('prepare-reference'));
  await until(el(test('reference-preview')+' audio'));
  const clip=await attach();
  const s=clip.references[3].span;
  assert.ok(s.camera&&s.movieId&&s.audioId);
  await add();await upload('reference-import',audio);
  await until(el(test('reference-out'))+'?.value==="528000"');
  await set(test('reference-in-seconds'),6);await set(test('reference-out-seconds'),8);
  assert.equal(await run(el(test('reference-in'))+'.value'),'288000');
  assert.equal(await run(el(test('reference-out'))+'.value'),'384000');
  await set(test('reference-excerpt'),'ยังเก็บไว้เหรอ');
  await click(test('prepare-reference'));
  await until(el(test('reference-preview')+' audio'));
  const withLine=await attach();
  const line=withLine.references[4];
  assert.equal(line.kind,'audio');
  assert.deepEqual([line.span.from,line.span.to],[288000,384000]);
  await click(test('agent-panel'));
  await click(test('agent-context'));
  const field=(r,part)=>'[data-source-option="'+r.id+'"] [data-agent-source='+part+']';
  await click(field(line,'time'));await click(field(doc.references[0],'excerpt'));
  await set(test('agent-input'),'Sketch two boats');
  await click(test('agent-preview'));
  const shown=test('agent-review')+' '+test('shared-parts');
  await until(el(shown));
  const copy=await run(el(shown)+'.textContent');
  assert.ok(copy.includes(scene)&&copy.includes('[288000, 384000)'));
  for(const privateValue of ['HIDDEN','private studio credit','ยังเก็บไว้เหรอ','unopened.invalid','starlight.txt','clock.wav'])
    assert.ok(!copy.includes(privateValue));
  await snap('reference-review');
  await click(test('agent-send'));
  await until(el('[data-agent-state=done]'));
  const jobs=await(await fetch(endpoint+'/workshop-agent/jobs?design='+(await save()).studio.development.items[0].id+'&take=5',
    {headers:{'X-MediaKie-Workshop':'1'}})).json();
  assert.equal(jobs[0].references.length,2);
  assert.equal(jobs[0].references[1].content,scene);
  await click(test('agent-context'));
  await click(field(line,'excerpt'));
  await click('[data-agent-pick=codex]');
  await click('[data-agent-pick=mediakie]');
  await click(test('agent-context'));
  assert.equal(await run('document.querySelectorAll("[data-agent-source][aria-pressed=true]").length'),0);
  await click(test('agent-close'));
  await click('[data-reference-remove="'+line.id+'"]');
  const detached=await save();
  assert.equal(detached.studio.development.items[0].versions[0].references.length,4);
  assert.ok(detached.assets.some(a=>a.id===line.span.audioId));
  await click(test('sketch-undo'));
  const restored=await save();
  assert.deepEqual(restored.studio.development.items[0].versions[0],withLine);
  assert.ok(!requests.some(req=>req.url.includes('unopened.invalid')));
  const transfer=await fetch(endpoint+'/export');
  assert.equal(transfer.status,200);
  const origin=new URL(endpoint).origin;
  const restoredZip=await fetch(origin+'/api/project-archives/import?mode=new',{method:'POST',headers:{'Content-Type':'application/zip'},
    body:await transfer.arrayBuffer()});
  assert.equal(restoredZip.status,200,await restoredZip.clone().text());
  const imported=(await restoredZip.json()).project.id;
  const copyLibrary=await(await fetch(origin+'/api/projects/'+imported+'/production')).json();
  assert.deepEqual(copyLibrary.studio.development,restored.studio.development);
  for(const a of copyLibrary.assets){
    assert.ok(a.url.startsWith('/projects/'+imported+'/library/'));
    const media=await fetch(origin+a.url,{method:'HEAD'});
    assert.equal(media.status,200);
  }
  const freshInbox=await fetch(origin+'/api/projects/'+imported+'/workshop-agent/jobs',{headers:{'X-MediaKie-Workshop':'1'}});
  assert.deepEqual(await freshInbox.json(),[]);
  console.log('Reference drawer passed · highlight only, no link fetch, frame pair, camera copy, sample range, undo, per-field review and assistant grant reset.');
}

async function checkEditorEntry(host,api,dir){
  const {cmd,run,snap,size,wait}=api;
  const {el,test,until,click,set}=actions(api,'editor');
  const created=await fetch(host+'/api/projects',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({name:'Workshop · Timeline return'})});
  const id=(await created.json()).project.id;
  const endpoint=host+'/api/projects/'+id;
  const read=async()=>await(await fetch(endpoint+'/production')).json();
  const temp=await (await import('node:fs/promises')).mkdtemp(join(dir,'editor-'));
  const {audio,movie}=await sourceFixtures(temp);
  const videoId=await uploadSource(endpoint,movie,'video/mp4');
  const audioId=await uploadSource(endpoint,audio,'audio/wav');
  const q={clips:[{id:'cut1',assetId:videoId,volume:1,start:0,end:2},{id:'cut2',assetId:videoId,volume:1,start:2,end:4}],
    audio:[{id:'line',assetId:audioId,volume:1,muted:false,offset:1,start:0,end:1.5}],fps:24,resolution:'720p',ratio:'16:9'};
  const saved=await fetch(endpoint+'/studio',{method:'PUT',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({revision:(await read()).revision,studio:{brief:'',look:'',defaultReferenceAssetIds:[],scenes:[],shots:[],sequence:q}})});
  if(!saved.ok)throw Error(await saved.text());
  await cmd('Page.reload',{ignoreCache:true});await wait(1150);
  await set('[aria-label="Current project"]',id);
  await until(el('[aria-label="Current project"]')+'.value==='+JSON.stringify(id));
  await size(1280,720);
  await run('location.hash="workspace=Video%20Editor"');
  await until(el('[data-clip-id=cut1]'));
  const key=async key=>{
    await run('document.activeElement.blur()');
    await cmd('Input.dispatchKeyEvent',{type:'rawKeyDown',key,code:'Key'+key.toUpperCase(),windowsVirtualKeyCode:key.toUpperCase().charCodeAt(0)});
    await cmd('Input.dispatchKeyEvent',{type:'keyUp',key,code:'Key'+key.toUpperCase()});
    await wait(200);
  };
  await click('[aria-label="Next frame"]');await key('i');
  await click('[aria-label="Next frame"]');await click('[aria-label="Next frame"]');await key('o');
  const before=await run(el(test('io-loop-badge'))+'?.innerText');
  assert.ok(before&&before.includes('00:00:01')&&before.includes('00:00:03'),String(before));
  const time=el('[aria-label="Playhead time"]');
  const position=await run(time+'.textContent');
  await click('[aria-label="Editor options"]');
  await click(test('editor-open-workshop'));
  await until(el(test('reference-dialog'))+'?.open');
  assert.equal(await run(el(test('reference-media'))+'.value'),'v1');
  assert.equal(await run(el(test('reference-in'))+'.value'),'1');
  assert.equal(await run(el(test('reference-out'))+'.value'),'3');
  await click('[data-reference-mode=pair]');
  await click(test('prepare-reference'));
  await until('document.querySelectorAll("[data-testid=reference-preview] img").length===2',50000);
  await click(test('reference-save'));
  await until(el(test('reference-list')));
  await click(test('agent-panel'));
  await set(test('agent-input'),'Keep my private wording');
  await snap('editor-draft');
  await click(test('workshop-back-editor'));
  await until('!'+el(test('timeline-workshop')));
  assert.equal(await run(time+'.textContent'),position);
  assert.equal(await run(el(test('io-loop-badge'))+'.innerText'),before);
  await click('[aria-label="Clear In Out range"]');
  const line='[data-clip-id=line]';
  await run(el(line)+'.dispatchEvent(new MouseEvent("contextmenu",{bubbles:true,cancelable:true,clientX:400,clientY:410,button:2}))');
  await click(test('clip-open-workshop'));
  await until(el(test('reference-media'))+'?.value==="cue/line"');
  assert.equal(await run(el(test('reference-in'))+'.value'),'48000');
  assert.equal(await run(el(test('reference-out'))+'.value'),'120000');
  await click(test('reference-dialog')+' [aria-label=Close]');
  await click(test('agent-panel'));
  await until(el(test('agent-input'))+'?.value==="Keep my private wording"');
  await click(test('workshop-back-editor'));
  await until(el(line)+'.getAttribute("aria-pressed")==="true"');
  await wait(1200);
  const result=await read();
  assert.equal(result.studio.development.items[0].versions[0].references[0].span.frames.length,2);
  assert.ok(!JSON.stringify(result).includes('Keep my private wording'));
  assert.deepEqual(result.studio.sequence.clips,q.clips);
  assert.deepEqual(result.studio.sequence.audio,q.audio);
  console.log('Editor → Workshop passed · marked V1 pair, audio selection, same playhead, selection and range, no timeline edit or saved private message.');
}
