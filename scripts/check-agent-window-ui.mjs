// Real Chromium popup, disposable desktop server and local fake CLI binaries.
// Delayed replies, shortcut overrides and the project API are all exercised.
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
import {checkProductionSoundHandoffUI} from './check-production-sound-handoff-ui.mjs';
import {checkProductionMotionHandoffUI} from './check-production-motion-handoff-ui.mjs';
import {checkProductionBloodshotHandoffUI} from './check-production-bloodshot-handoff-ui.mjs';

const t=id=>'[data-testid="'+id+'"]';
const get=s=>'document.querySelector('+JSON.stringify(s)+')';
export async function popup(port,host,issues){
  const targets=async()=>(await (await fetch('http://127.0.0.1:'+port+'/json/list')).json())
    .filter(t=>t.type==='page'&&t.url.startsWith(host+'/#agent/'));
  let list=[];
  for(let n=0;n<75&&!list.length;n++){await wait(100);list=await targets();}
  assert.equal(list.length,1,'Expected one detached Agent window');
  const {webSocketDebuggerUrl,url,id}=list[0];
  assert.match(url,/\/#agent\/[a-f0-9]{32}$/);
  const socket=new WebSocket(webSocketDebuggerUrl);
  await new Promise((ok,no)=>{socket.onopen=ok;socket.onerror=no;});
  const tasks=new Map(),requests=[];
  let count=0;
  socket.onmessage=({data})=>{
    const msg=JSON.parse(data);
    if(msg.id)tasks.get(msg.id)?.(msg);
    if(msg.method==='Runtime.exceptionThrown')issues.push(msg.params.exceptionDetails.exception?.description);
    if(msg.method==='Network.requestWillBeSent')requests.push(msg.params.request);
  };
  const cmd=(method,params={})=>new Promise((ok,no)=>{
    const id=++count;
    const timeout=setTimeout(()=>no(Error('Popup timeout '+method)),12000);
    timeout.unref();
    tasks.set(id,r=>{clearTimeout(timeout);tasks.delete(id);if(r.error)no(Error(r.error.message));else ok(r.result);});
    socket.send(JSON.stringify({id,method,params}));
  });
  await cmd('Runtime.enable');await cmd('Page.enable');await cmd('Network.enable');
  await cmd('Network.setBlockedURLs',{urls:['https://*']});
  const run=async expression=>{
    const result=await cmd('Runtime.evaluate',{expression,userGesture:true,awaitPromise:true,returnByValue:true});
    if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description);
    return result.result.value;
  };
  const snap=async name=>{
    const base=process.env.WORKSHOP_SNAPSHOTS;
    if(!base)return;
    const {data}=await cmd('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
    await writeFile(join(base,name+'.png'),Buffer.from(data,'base64'));
  };
  const size=async(width,height)=>{
    await cmd('Emulation.setDeviceMetricsOverride',{width,height,mobile:false,deviceScaleFactor:1});await wait(150);
  };
  return {targets,id,requests,cmd,run,snap,size,issues,close:()=>socket.close()};
}
export function driver(api){
  const {run,cmd,issues,snap}=api;
  const until=async(expression,ms=12000)=>{
    for(const end=performance.now()+ms;performance.now()<end;){
      if(issues.length)throw Error(issues[0]?.slice(0,350));
      if(await run('!!('+expression+')'))return;
      await wait(85);
    }
    throw Error('Timeout '+expression+' · '+await run('document.body.innerText.slice(0,600)'));
  };
  const click=async selector=>{
    await until(get(selector)+' && !'+get(selector)+'.matches(":disabled")');
    await run(get(selector)+'.click()');await wait(100);
  };
  const set=async(selector,value)=>{
    await until(get(selector));
    await run('(()=>{const e='+get(selector)+';Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),"value").set.call(e,'+
      JSON.stringify(value)+');e.dispatchEvent(new Event(e.tagName==="SELECT"?"change":"input",{bubbles:true}));})()');
    await wait(90);
  };
  const key=async(code,key,modifiers=0)=>{
    for(const type of ['keyDown','keyUp'])await cmd('Input.dispatchKeyEvent',{type,code,key,modifiers});
    await wait(115);
  };
  const text=selector=>run(get(selector)+'.textContent');
  return {run,until,click,set,key,text,snap};
}
export async function checkAgentWindow(api,{read,calls,home,host,localPrompts}){
  const main=driver(api);
  const launcher=t('open-agent-window');
  await main.until(get(t('draft-workshop')));
  await main.until(get(launcher));
  await main.run('document.activeElement?.blur()');
  await main.key('KeyK','K',12);
  const child=await popup(api.port,host,api.issues);
  const agent=driver(child);
  const held=t('agent-preview'),confirm=t('agent-apply'),compose=t('workspace-message');
  const scope=area=>agent.until(get(t('agent-window'))+'?.dataset.area==='+JSON.stringify(area));
  const list=t('agent-all-commands');
  const select=async id=>{await agent.click(list);await agent.click('[data-command-id="'+id+'"]');};
  const apply=async id=>{await select(id);await agent.click(confirm);await agent.until('!'+get(held));};
  const change=async (id,area)=>{await apply(id);await scope(area);};
  const command=async text=>{await agent.set(compose,text);await agent.click(t('workspace-preview'));};
  const checkWidths=async()=>{
    assert.ok(await agent.run('document.documentElement.scrollWidth<=innerWidth && document.querySelector(".aw-main").scrollWidth<=document.querySelector(".aw-main").clientWidth+1'));
  };
  try{
    await scope('Draft & Sketch');
    await agent.until(get(compose));
    if(process.argv.includes('--production-bloodshot-only')){
      const beforeCalls=await calls();
      await checkProductionBloodshotHandoffUI({main,agent,command,read,requests:()=>[...api.requests,...child.requests]});
      assert.deepEqual(await calls(),beforeCalls);
      assert.equal(localPrompts.length,0);
      await agent.click(t('agent-window-close'));
      await wait(300);
      return;
    }
    if(process.argv.includes('--production-motion-only')){
      const beforeCalls=await calls();
      await checkProductionMotionHandoffUI({main,agent,command,read,requests:()=>[...api.requests,...child.requests],host});
      assert.deepEqual(await calls(),beforeCalls);
      assert.equal(localPrompts.length,0);
      await agent.click(t('agent-window-close'));
      await wait(300);
      return;
    }
    if(process.argv.includes('--production-handoff')){
      // This focused integration exercises the actual local HTTP broker, Agent
      // popup, reviewed device proposal, Studio bridge and editable Create
      // form. Zero CLI/model submissions or generation jobs, no project writes.
      const before=await read();
      const beforeCalls=await calls();
      for(const [kind,page,prompt] of [
        ['image','Image','Original geometric lantern over an imaginary hillside.'],
        ['video','Video','Original lantern flickers gently as the camera pans.'],
        ['voice','Audio','Welcome to our imaginary hillside.'],
        ['music','Music','Original instrumental ambience, warm acoustic textures.'],
      ]){
        await agent.until(get(t('production-scope')));
        await agent.click(t('agent-settings'));
        await agent.click(t('production-scope')+' [role=switch]');
        await agent.click(t('agent-settings'));
        await agent.until(get(t('production-tools-list')));
        await command(kind+': '+prompt);
        await agent.until(get(t('review-production-context')));
        assert.ok(!(await agent.run('!!'+get(t('production-proposal')))));
        await agent.click(t('agent-send'));
        await agent.until(get(t('production-proposal')));
        assert.ok((await agent.text(t('production-proposal'))).includes(prompt));
        await agent.click(t('production-review-create'));
        await scope(page);
        const field=get('[data-workspace='+page+'] [aria-label=Prompt], [data-workspace='+page+'] [aria-label="Speech prompt"]');
        await main.until(field+'?.value==='+JSON.stringify(prompt));
      }
      assert.deepEqual(await calls(),beforeCalls);
      assert.equal(localPrompts.length,0);
      assert.ok(![...api.requests,...child.requests].some(({url,method})=>method==='POST'&&url.includes('/api/generation/jobs')));
      const after=await read();
      assert.equal(after.revision,before.revision);
      assert.deepEqual(after.assets,before.assets);
      // A new project revision after proposal creation prevents even a local
      // draft handoff. Simulate a concurrent brief edit through the existing
      // revision-checked project API of this disposable test server.
      await agent.click(t('agent-settings'));
      await agent.click(t('production-scope')+' [role=switch]');
      await agent.click(t('agent-settings'));
      await agent.until(get(t('production-tools-list')));
      await command('image: This stale prompt must not open.');
      await agent.until(get(t('review-production-context')));
      await agent.click(t('agent-send'));
      await agent.until(get(t('production-proposal')));
      const current=await read();
      const edit={revision:current.revision,studio:{brief:'',look:'',defaultReferenceAssetIds:[],scenes:[],shots:[],sequence:{clips:[],audio:[],ratio:'16:9',resolution:'720p',fps:24},...current.studio,brief:'Concurrent fixture revision only'}};
      const update=await main.run('fetch("/api/projects/default/studio",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify('+JSON.stringify(edit)+')}).then(async r=>({status:r.status,body:await r.json()}))');
      assert.equal(update.status,200,JSON.stringify(update.body.error));
      await agent.click(t('production-review-create'));
      await agent.until('document.body.innerText.includes("The project changed. Review the production proposal again.")');
      await scope('Music');
      assert.deepEqual((await read()).assets,before.assets);
      assert.ok(![...api.requests,...child.requests].some(({url,method})=>method==='POST'&&url.includes('/api/generation/jobs')));
      const requests=()=>[...api.requests,...child.requests];
      await checkProductionSoundHandoffUI({main,agent,command,scope,requests});
      await checkProductionMotionHandoffUI({main,agent,command,read,requests,host});
      assert.deepEqual(await calls(),beforeCalls);
      assert.equal(localPrompts.length,0);
      await agent.click(t('agent-window-close'));
      await wait(300);
      console.log('Production Agent browser fixture: reviewed device image/video/voice/music proposals opened editable Create forms, rejected a stale proposal and verified Sound and explicitly approved local Motion handoffs; no paid inference or generation.');
      return;
    }

    assert.equal(await agent.run('!!'+get(t('app-shell'))),false);
    await child.size(420,700);
    await agent.snap('agent-draft');
    await main.click(launcher);
    assert.deepEqual((await child.targets()).map(t=>t.id),[child.id]);
    // A reviewed transcript must be editable, and must not run or send anything
    // just because the user has accepted the words in the voice dialog.
    await agent.click(t('voice-open'));
    await agent.set(t('voice-words'),'เปิด Camera Lab');
    await agent.click(t('voice-insert'));
    assert.equal(await agent.run(get(compose)+'.value'),'เปิด Camera Lab');
    assert.ok(!await agent.run('!!'+get(held)));
    assert.equal((await calls()).length,0);
    await agent.click(t('workspace-preview'));
    assert.equal(await agent.run(get(held)+'.dataset.id'),'goCamera');
    assert.ok(await main.run('!!'+get(t('draft-workshop'))));
    await agent.click(confirm);
    await scope('Camera Lab');
    await main.until(get(t('camera-lab-monitor'))+'?.dataset.setReady==="true"',22000);
    await wait(300);
    await agent.snap('agent-camera');
    await agent.click(list);
    await agent.until(get('[data-command-id=lens]'));
    await agent.snap('agent-camera-commands');
    await agent.click('.aw-list .dw-row button');
    await command('เลนส์ 66 มม.');
    assert.equal(await agent.run(get(held)+'.dataset.id'),'lens');
    await main.click('.camera-lab .transport button:nth-of-type(3)');
    await agent.until(get(confirm)+'.disabled');
    await agent.snap('agent-stale');
    assert.ok(!(await main.text('[data-vp=lens]')).includes('66 mm'));
    await agent.click(t('agent-preview-back'));
    await agent.click(t('workspace-preview'));
    await agent.snap('agent-lens');
    await agent.click(confirm);
    await main.until(get('[data-vp=lens]')+'.innerText.includes("66 mm")');
    await apply('left');
    await main.until(get('[data-vp=aim]')+'?.dataset.pinned==="true"');
    await apply('ground');
    await apply('unlock');
    await main.until(get('[data-vp=aim]')+'?.dataset.pinned==="false"');
    const countShots='document.querySelectorAll(".camera-lab .card").length';
    const initialShots=await main.run(countShots);
    assert.ok(initialShots>=1);
    for(const [id,diff] of [['addShot',1],['duplicateShot',2],['undo',1],['undo',0]]){
      await apply(id);
      await main.until(countShots+'==='+String(initialShots+diff));
      await wait(180);
    }
    await main.snap('agent-camera-main');
    await main.click('[data-testid=production-toolbar] [aria-label="Open settings"]');
    await main.set('#interface-language','th');
    await agent.until('document.documentElement.lang==="th" && '+get(list)+'.disabled');
    await main.click('.settings-sections button:last-child');
    await main.until(get('[data-shortcut-table=camera]'));
    await main.snap('shortcuts-camera-default-th');
    await main.click('[data-shortcut-area=agent]');
    await main.snap('shortcuts-agent-default-th');
    await main.click('.settings-save');
    await agent.until('document.documentElement.lang==="th" && !'+get(list)+'.disabled');
    await agent.set(compose,'ล็อกด้านซ้าย');
    await agent.snap('agent-clean-th');
    await main.click('[data-testid=production-toolbar] [aria-label="เปิดการตั้งค่า"]');
    await main.until(get('#interface-language'));
    await main.set('#interface-language','en');
    await main.click('.settings-save');
    await agent.until('document.documentElement.lang==="en" && !'+get(list)+'.disabled');
    console.log('Agent window · separate, reused, local Thai, stale rejection, lens and target lock');
    await main.click('[data-testid=production-toolbar] [aria-label="Open settings"]');
    await main.click('.settings-sections [aria-label="Shortcuts"]');
    await main.until(get('[data-shortcut-table=camera]'));
    await main.snap('shortcuts-camera');
    const hot=id=>'[data-command="'+id+'"] .shortcut-key button:first-child';
    await main.click(hot('zoom'));
    await main.key('KeyK','K',12);
    await main.until(get('.shortcut-error'));
    await main.key('KeyU','u');
    await main.until(get('[data-command=zoom] kbd')+'?.innerText==="U"');
    await main.click('[data-shortcut-area=editor]');
    await main.until(get('[data-command=timelineAgent]'));
    await main.click('[data-shortcut-area=agent]');
    await main.snap('shortcuts-agent');
    await main.click(hot('codex'));
    await main.key('KeyG','g');
    await main.until(get('.shortcut-error'));
    await main.key('KeyD','D',12);
    await main.click('.settings-save');
    await main.until('!'+get('.settings-dialog'));
    await main.run('document.activeElement.blur()');
    await main.key('KeyU','u');
    await main.until(get('[data-vp=tool]')+'?.dataset.activeTool==="zoom"');
    await main.key('KeyD','D',12);
    await agent.until(get(t('agent-status'))+'?.dataset.tool==="codex"');
    assert.equal(await agent.run(get(compose)+'.value'),'');
    await agent.click(t('agent-settings'));
    await agent.set(t('workspace-assistant'),'mediakie');
    await agent.click(t('agent-settings'));
    await agent.set(compose,'เก็บข้อความนี้ไว้ในเครื่อง');
    await agent.run(get(compose)+'.focus()');
    await agent.key('KeyD','D',12);
    await agent.until(get(t('agent-status'))+'?.dataset.tool==="codex"');
    assert.equal(await agent.run(get(compose)+'.value'),'');
    assert.equal((await calls()).length,0);
    assert.equal(await agent.run(get(t('workspace-assistant'))+'.getClientRects().length'),0);
    await agent.run(`window.__MEDIAKIE_DESKTOP__=window.__MK_AV__=true;
      window.__TAURI_INTERNALS__={invoke:async(op,args)=>args.op==='start'&&!args.allowNetwork?
      {state:'listening',text:'Set the lens'}:{state:'ready',text:'Set the lens to 78 mm'}};true`);
    await agent.set(compose,' ');
    await agent.click(t('voice-open'));
    await agent.until(get(compose)+'.value==="Set the lens to 78 mm"');
    assert.equal((await calls()).length,0);
    await agent.run('delete window.__MEDIAKIE_DESKTOP__;delete window.__MK_AV__;delete window.__TAURI_INTERNALS__;true');
    await agent.click(t('workspace-preview'));
    assert.equal(await agent.run('!!'+get(t('agent-review'))),false);
    await agent.until(get('[data-agent-state=running]'));
    await main.click('.camera-lab .transport button:nth-of-type(3)');
    await writeFile(join(home,'release'),'1');
    await agent.until(get('[data-agent-state=done]'));
    assert.equal(await agent.run('!!'+get('.aw-reply button')),false,'A delayed suggestion must not retarget');
    const [first]=await calls();
    assert.equal(first.count,0);
    assert.equal(first.send.area,'Camera Lab');
    assert.ok(first.send.commands.includes('lens'));
    assert.deepEqual(Object.keys(first.send).sort(),['area','commands','instruction']);
    await command('What did I just ask?');
    await agent.until('document.querySelectorAll("[data-agent-state=done]").length===2');
    assert.match((await calls())[1].send.directorSummary,/78 mm/);
    await agent.click(t('agent-settings'));
    await agent.set(t('workspace-assistant'),'claude');
    await agent.until(get(t('agent-status'))+'?.dataset.tool==="claude"');
    await agent.click(t('add-context'));
    await agent.click(t('agent-settings'));
    await command('Set the lens to 78 mm');
    await agent.click('.wa-review [role=switch]');
    await agent.click(t('agent-send'));
    await agent.until(get('.aw-reply button'));
    assert.equal((await calls())[2].agent,'claude');
    assert.ok((await calls())[2].send.directorSummary.includes('mm'));
    await agent.click('.aw-reply button');
    await agent.click(confirm);
    await main.until(get('[data-vp=lens]')+'?.innerText.includes("78 mm")');
    await agent.click(t('agent-settings'));
    await agent.set(t('workspace-assistant'),'mediakie');
    await agent.set(t('workspace-engine'),'local');
    await agent.click(t('agent-settings'));
    await agent.until(get(t('agent-status'))+'?.dataset.state==="ready"');
    await command('Help me with camera movement.');
    await agent.click(t('agent-send'));
    await agent.until('document.body.innerText.includes("loopback model fixture")');
    assert.equal(localPrompts.length,1);
    await agent.click(t('agent-settings'));
    await agent.set(t('workspace-engine'),'device');
    await agent.click(t('agent-settings'));
    console.log('Agent window · shortcut settings, per-area conflicts, direct Codex shortcut, consent, mock CLI and local advice');
    await change('goStory','Story');
    await command('เพิ่มทิศทางภาพ แสงเช้าริมน้ำ');
    await agent.click(confirm);
    await main.until(get('.story-writing label:last-child textarea')+'?.value.includes("แสงเช้าริมน้ำ")');
    for(const [id,area] of [
      ['goReferences','References'],['goScenes','Scenes'],['goBoard','Story Board'],['goProduction','Production'],
      ['goShooting','Shooting'],['goEditing','Editing'],['goShooting','Shooting'],
      ['goImage','Image'],['goVideo','Video'],['goExplainer','Explainer Video'],['goVideo3D','3D Video'],['goMusic','Music'],['go3d','3D'],['goAudio','Audio'],
      ['goImageEditor','Image Editor'],['goLayers','Layers'],['goProjects','Projects'],['goLibrary','Library'],['goHome','Home'],
    ]){
      await change(id,area);
      if(area==='Audio'){
        await command('เพิ่มบทพูด ยินดีต้อนรับ');
        await agent.click(confirm);
        await main.until(get('[data-workspace=Audio] [aria-label="Speech prompt"]')+'?.value.includes("ยินดีต้อนรับ")');
      }else if(area==='Library'){
        await command('ค้นหา สะพาน');await agent.click(confirm);
        await main.until('[...document.querySelectorAll("input")].some(e=>e.value==="สะพาน")');
        await apply('clearSearch');
      }else if(area==='Image'){
        await command('เพิ่มพรอมต์ ทิวทัศน์');
        await agent.click(confirm);
        await main.until(get('[data-workspace=Image] [aria-label=Prompt]')+'?.value.includes("ทิวทัศน์")');
      }else if(area==='Explainer Video'||area==='3D Video'){
        const root='[data-workspace="'+area+'"] ';
        await main.until(get(root+'.vc-compose small')+'?.textContent==="Codex CLI"');
        await command('Append prompt: Solar study');
        await agent.click(confirm);
        await main.until(get(root+t('vc-message'))+'?.value==="Solar study"');
        await main.click(root+t('vc-send'));
        await main.until(get(root+t('vc-takes')));
        await agent.until(get(t('agent-target'))+'.textContent.includes("Take 1")');
        await main.set(root+t('vc-message'),'Make it blue');
        await main.click(root+t('vc-send'));
        await main.until(get(root+t('vc-takes'))+'?.options.length===2');
        const last=(await calls()).at(-1).send;
        if(area==='Explainer Video')assert.match(last.article,/Sunlight changes/);
        else assert.equal(JSON.parse(last.currentScene).color,'#2145dd');
        await agent.until(get(t('agent-target'))+'.textContent.includes("Take 2")');
        console.log(area+' · mock Codex canvas, selected take and follow-up context passed');
      }else if(area==='Editing'){
        await agent.until(get(list));
        await apply('fitTimeline');
        await agent.snap('agent-editing');
        await agent.click(list);
        await agent.until(get('[data-command-id=coPilot]'));
        await main.click('[aria-label="Editor mode"] button:nth-child(2)');
        await scope('Shooting');
        await agent.until(get('[data-command-id=goEditing]')+' && !'+get('[data-command-id=coPilot]'));
        await agent.click('[data-command-id=goEditing]');
        await agent.click(confirm);
        await scope('Editing');
      }
    }
    assert.equal((await calls()).length,7);
    await apply('shortcuts');
    await main.until(get('[data-shortcut-table=agent]'));
    await main.click('.settings-close');
    await wait(240);
    await change('goCamera','Camera Lab');
    await child.size(345,400);await checkWidths();await agent.snap('agent-compact');
    await child.size(422,730);
    await main.click('[data-testid=production-toolbar] [aria-label="Open settings"]');
    await main.set('#interface-language','th');
    await main.click('.settings-sections button:last-child');
    await main.until(get('[data-shortcut-table=camera]'));
    await main.snap('shortcuts-camera-th');
    await main.click('[data-shortcut-area=agent]');
    await main.snap('shortcuts-agent-th');
    await main.click('.settings-save');
    await agent.until('document.documentElement.lang==="th" && !'+get(list)+'.disabled');
    await agent.set(compose,'ล็อกด้านซ้าย');
    await checkWidths();
    await main.snap('agent-camera-main-th');
    await agent.snap('agent-camera-th');
    await agent.click(t('workspace-preview'));
    await agent.until(get(held)+'?.dataset.id==="left"');
    await agent.snap('agent-approve-th');
    await agent.click(t('agent-window-close'));
    await wait(600);
    assert.equal((await child.targets()).length,0);
    assert.ok(await main.run('!!'+get(t('app-shell'))));
    assert.ok(!child.requests.some(({url})=>url.startsWith('https:')||url.includes('/generate')));
    assert.equal(api.issues.length,0);
    console.log('Agent window · reached all 21 workspaces, inserted reviewed text, searched, switched modes and closed independently');
  }catch(error){
    await main.snap('agent-window-failure');
    await child.snap('agent-child-failure').catch(()=>{});
    console.log('Agent page',await agent.run('document.body.innerText.slice(0,370)').catch(()=>'closed'));
    throw error;
  }finally{child.close();}
}
