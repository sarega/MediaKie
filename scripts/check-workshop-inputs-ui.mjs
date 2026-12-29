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
}
