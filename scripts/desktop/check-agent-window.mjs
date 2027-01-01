// Drive a second WebKit window on a disposable signed copy of the app. No
// browser mock, microphone start, inference request or paid generation.
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import fs from 'node:fs/promises';
import {createServer} from 'node:http';
import os from 'node:os';
import path from 'node:path';
import {promisify} from 'node:util';

async function exercise(checkCli){
  const child=location.hash.startsWith('#agent/');
  const test=new BroadcastChannel('smoke-window-tests');
  const get=s=>document.querySelector(s);
  const pause=ms=>new Promise(ok=>setTimeout(ok,ms));
  let issue='',phase='';
  const report=text=>{
    if(child)test.postMessage(text);
    else document.title='MK_TEST '+text;
  };
  const check=(valid,message)=>{if(!valid)throw Error(message);};
  const until=async(fn,title,ms=13000)=>{
    const end=Date.now()+ms;
    while(Date.now()<end){
      if(issue)throw Error(issue);
      const value=fn();
      if(value)return value;
      await pause(80);
    }
    throw Error('Timeout '+title+' / '+phase+' / '+document.body.innerText.slice(-175));
  };
  const click=async selector=>{
    const e=await until(()=>{const n=get(selector);return n&&!n.disabled&&n;},selector);
    e.click();await pause(130);
  };
  const set=async (selector,value)=>{
    const e=await until(()=>get(selector),selector);
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),'value').set.call(e,value);
    e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}));
    await pause(110);
  };
  const area=()=>get('[data-testid=agent-window]')?.dataset.area;
  const apply=async id=>{
    await click('[data-testid=agent-all-commands]');
    await click('[data-command-id="'+id+'"]');
    await click('[data-testid=agent-apply]');
    await until(()=>!get('[data-testid=agent-preview]'),'apply '+id);
  };
  const key=(target=window)=>target.dispatchEvent(new KeyboardEvent('keydown',{
    key:'K',code:'KeyK',metaKey:true,shiftKey:true,cancelable:true,bubbles:true,
  }));
  try{
    if(child){
      window.addEventListener('error',e=>report('FAIL '+e.message));
      window.addEventListener('unhandledrejection',e=>report('FAIL '+String(e.reason)));
      window.addEventListener('pagehide',()=>report('pagehide'));
      let previous='';
      setInterval(()=>{
        const msg=[area(),get('[data-testid=agent-preview]')?.dataset.id,!!get('.aw-ok'),get('[role=alert]')?.innerText,document.visibilityState,!!get('[data-testid=agent-window]')].join(' ');
        if(previous!==msg){previous=msg;test.postMessage('TRACE '+msg);}
      },500);
      const serial=Number(localStorage.getItem('smoke-agent-count')||'0')+1;
      localStorage.setItem('smoke-agent-count',String(serial));
      check(!get('[data-testid=app-shell]'),'second Studio root');
      await until(()=>area(),'Agent connection');
      const pin='.aw-pin [role=switch]';
      // AppKit's window decorations and WebKit's viewport use different
      // heights. Verify the live content size and compare the reopened view.
      await until(()=>Math.abs(innerWidth-392)<=1&&innerHeight>=520&&innerHeight<=577,'detached size '+serial+' '+innerWidth+'x'+innerHeight);
      const dimensions=innerWidth+'x'+innerHeight;
      if(serial===1)localStorage.setItem('smoke-agent-size',dimensions);
      else check(localStorage.getItem('smoke-agent-size')===dimensions,'changed size from '+localStorage.getItem('smoke-agent-size')+' to '+dimensions);
      test.postMessage('TRACE viewport '+serial+' '+dimensions);
      if(serial>1)check(get(pin)?.getAttribute('aria-checked')==='false','pin preference after reopen');
      report('linked '+serial+' '+area());
      if(serial>1)return;
      await click(pin);await until(()=>get(pin).ariaChecked==='false'||get(pin).getAttribute('aria-checked')==='false','unpin');
      await click(pin);await until(()=>get(pin).getAttribute('aria-checked')==='true','pin');
      const voice=await window.__TAURI_INTERNALS__.invoke('workshop_voice',{
        op:'probe',token:'voice-agent-window-smoke',locale:'th-TH',allowNetwork:false,
      });
      check(voice,'voice probe');
      check(document.documentElement.scrollWidth<=innerWidth,'window overflow');
      const input='[data-testid=workspace-message]';
      await set(input,'ข้อความที่ยังไม่ส่ง');
      // A fully covered WebKit view can report document.hidden even when
      // the native window is shown. Assert native visibility in stdout below.
      check(!key(get(input)),'Agent shortcut while typing');
      report('toggle from Agent');
      await new Promise(resolve=>{
        test.onmessage=({data})=>{if(data==='verify draft'){test.onmessage=null;resolve();}};
      });
      check(get(input)?.value==='ข้อความที่ยังไม่ส่ง','lost draft on toggle');
      await set(input,'');
      report('pin and voice probe');
      // The Workshop tab opens before its lazy-loaded scene and commands.
      await until(()=>area()==='Camera Lab'&&get('[data-quick=aim]')&&!get('[data-quick=aim]').disabled,'Camera Lab tools');
      await set('[data-testid=workspace-message]','เลนส์ 66 มม.');
      await click('[data-testid=workspace-preview]');
      await until(()=>get('[data-testid=agent-preview]')?.dataset.id==='lens','preview lens');
      report('preview 66');
      await until(()=>get('[data-testid=agent-apply]')?.disabled,'stale after step');
      report('stale rejected');
      await click('[data-testid=agent-preview-back]');
      await click('[data-testid=workspace-preview]');
      report('second preview '+get('[data-testid=agent-preview]')?.innerText.slice(0,70));
      await click('[data-testid=agent-apply]');
      report('apply result '+get('.aw-main')?.innerText.slice(0,135));
      await until(()=>get('.aw-ok'),'apply 66');
      report('applied 66');
      await pause(550);await apply('left');report('lock left');await pause(550);
      let director='';
      test.onmessage=({data})=>{director=data;};
      await click('[data-direct-mode=blockout]');
      await set('[data-testid=workspace-message]','ผู้หญิงยืนรอหน้าโรงหนังพร้อมกระเป๋า รถสีแดงแล่นผ่าน 4 ช็อต 10 วินาที');
      await click('[data-testid=workspace-preview]');
      await until(()=>director==='scene ready','native scene',22000);
      await click('[data-direct-mode=reframe]');
      await until(()=>get('.aw-direct-row')?.innerText.includes('F84'),'shot frame');
      await set('[data-testid=workspace-message]','ลดกล้องลงระดับล้อ ตามรถไป');
      await click('[data-testid=workspace-preview]');
      await until(()=>director==='camera ready','native camera',22000);
      await click('[data-direct-mode=chat]');
      await until(()=>!get('[data-testid=agent-all-commands]')?.disabled,'camera accepted');
      report('3D preview and reframe');
      await apply('goStory');report('goStory sent');
      await until(()=>area()==='Story'&&get('[data-quick=appendDirection]'),'Story tools');
      await set('[data-testid=workspace-message]','เพิ่มทิศทางภาพ แสงเช้าริมน้ำ');
      await click('[data-testid=workspace-preview]');
      await click('[data-testid=agent-apply]');
      await until(()=>get('.aw-ok'),'direction');
      report('story');
      if(checkCli){
        await set('[data-testid=workspace-assistant]','codex');
        const status=await until(()=>get('[data-testid=agent-status]'),'Codex status',22000);
        check(status.dataset.connected==='true'&&status.dataset.compatible==='true','Codex not signed in or incompatible');
        await set('[data-testid=workspace-message]','Review this shot');
        await click('[data-testid=workspace-preview]');
        const send=await until(()=>get('[data-testid=agent-send]'),'review consent');
        check(send.disabled,'account grant preselected');
        check(!get('.wa-review').innerText.includes('แสงเช้าริมน้ำ'),'private text appeared in review');
        await click('[data-testid=agent-review-back]');
        await set('[data-testid=workspace-assistant]','mediakie');
        report('Codex CLI signed in and reviewed without send');
      }
      await apply('goShooting');
      await until(()=>area()==='Shooting','Shooting');
      await apply('goEditing');
      await until(()=>area()==='Editing','Editing');
      await click(pin);
      await until(()=>get(pin).getAttribute('aria-checked')==='false','second unpin');
      report('editing');
      await pause(1100);
      await click('[data-testid=agent-window-close]');
      return;
    }
    window.addEventListener('error',e=>report('FAIL Studio '+e.message+' '+e.lineno+' '+e.colno+' '+e.error?.stack?.slice(0,400)));
    window.addEventListener('unhandledrejection',e=>report('FAIL Studio '+String(e.reason)));
    localStorage.removeItem('smoke-agent-count');
    test.onmessage=({data})=>{
      if(data.startsWith('TRACE ')){report(data);return;}
      if(data.startsWith('FAIL '))issue=data;
      phase=data;report('AGENT '+data);
    };
    await until(()=>get('[data-testid=open-agent-window]')&&get('[data-testid=app-shell]'),'main');
    await click('[data-testid=open-agent-window]');
    await until(()=>phase==='toggle from Agent','hide from Agent',22000);
    await pause(400);
    check(!key(),'reopen with global shortcut');
    await pause(400);
    check(!key(),'hide with global shortcut');
    await pause(400);
    await click('[data-testid=open-agent-window]');
    test.postMessage('verify draft');
    await until(()=>phase==='pin and voice probe','reopened WebKit window');
    check(localStorage.getItem('smoke-agent-count')==='1','duplicate agent');
    location.hash='workspace=Workshop';
    await click('[data-workshop-view=camera]');
    await until(()=>phase==='preview 66','lens command');
    check(!get('[data-vp=lens]').innerText.includes('66 mm'),'applied without review');
    await click('.camera-lab .transport button:nth-of-type(3)');
    await until(()=>get('[data-vp=lens]')?.innerText.includes('66 mm'),'66mm edit',24000);
    const preview='[data-testid=blockout-review]';
    await until(()=>get(preview)?.dataset.ready==='true','3D preview',25000);
    check(document.querySelectorAll('[data-preview-shot]').length===4,'four 3D shots');
    check(get(preview).scrollWidth<=get(preview).clientWidth+1,'3D review width');
    check(get(preview+' canvas')?.width>400,'3D canvas size');
    await click('[data-testid=blockout-accept]');
    await until(()=>document.querySelectorAll('.camera-lab .card').length===4,'3D scene inserted');
    await set('.camera-lab .scrub','84');await pause(410);
    test.postMessage('scene ready');
    await until(()=>get(preview)?.dataset.ready==='true'&&get(preview)?.dataset.kind==='reframe','3D camera',25000);
    check(get(preview).dataset.frame==='84','3D shot note time');
    await click('[data-blockout-view=before]');
    check(get('[data-testid=blockout-accept]').disabled,'before cannot apply');
    await click('[data-blockout-view=after]');
    await click('[data-testid=blockout-accept]');
    await until(()=>get('[data-vp=lens]')?.innerText.includes('24 mm'),'reframed lens');
    await pause(400);test.postMessage('camera ready');
    await until(()=>get('.story-writing textarea')&&get('.story-writing label:last-child textarea')?.value.includes('แสงเช้าริมน้ำ'),'story result',35000);
    await until(()=>phase==='editing','switch to Editing',30000);
    await pause(2100);
    await click('[data-testid=open-agent-window]');
    await until(()=>phase==='linked 2 Editing','reopen');
    check(localStorage.getItem('smoke-agent-count')==='2','window reuse or close');
    report('DONE AGENT_WINDOW separate, pin, toggle both windows, keep draft, reuse, voice probe, stale rejection, lens, 3D draft, 4 shots, F84 reframe, story, shooting, editing, close and reopen');
  }catch(e){report('FAIL '+(child?'Agent ':'Studio ')+String(e.message||e));}
}
const exec=promisify(execFile);
const source=path.resolve(process.env.MK_WORKSHOP_APP||'src-tauri/target/release/bundle/macos/Kai Media Studio.app');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'mk-ui-agent-'));
const app=path.join(temp,'Kai Media Studio.app');
try {
  const probe=createServer();
  await new Promise(ok=>probe.listen(0,'127.0.0.1',ok));
  const port=probe.address().port;
  await new Promise(ok=>probe.close(ok));
  await fs.cp(source,app,{recursive:true,verbatimSymlinks:true});
  await exec('codesign',['--verify','--deep','--strict',app]);
  await fs.writeFile(app+'/Contents/Resources/runtime/dist/benchmark.js','('+exercise.toString()+')('+(process.env.MK_WORKSHOP_CHECK_CLI==='1')+');');
  await exec('codesign',['--force','--sign','-',app]);
  const {stdout}=await exec(app+'/Contents/MacOS/mediakie',['--smoke-test','--smoke-agent-resize','--smoke-home',temp,'--smoke-port',String(port)],{
    cwd:temp,timeout:92000,
    env:{...process.env,PATH:'/usr/bin:/bin',KIE_API_KEY:'',HF_CREDENTIALS:'',HF_API_KEY_ID:'',HF_API_KEY_SECRET:''},
  });
  console.log(stdout.trim());assert.match(stdout,/DONE AGENT_WINDOW/);
  assert.deepEqual([...stdout.matchAll(/AGENT_VISIBLE (true|false)/g)].map(m=>m[1]),['false','true','false','true']);
  assert.equal((stdout.match(/AGENT_AUXILIARY 1/g)||[]).length,2,'independent macOS windows allowed in fullscreen');
}catch(e){
  console.error(e.stdout?.slice(-1400)||e.message);
  if(e.stderr)console.error(e.stderr.slice(-340));
  process.exitCode=1;
}finally{await fs.rm(temp,{recursive:true,force:true,maxRetries:3});}
