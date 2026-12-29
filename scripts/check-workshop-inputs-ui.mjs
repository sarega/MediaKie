import assert from 'node:assert/strict';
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
