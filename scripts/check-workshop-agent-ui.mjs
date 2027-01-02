// Run a desktop server in a disposable home. The tiny executables exercise the
// actual CLI discovery, stdio, consent and kill paths, never a signed-in account.
import {spawn} from 'node:child_process';
import {promises as fs} from 'node:fs';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import assert from 'node:assert/strict';

function fakeTool(name) {
  return `#!/usr/bin/env node
const fs=require('node:fs'), path=require('node:path');
const home=process.env.HOME;
const args=process.argv.slice(2),codex=${name==="codex"};
const emit=data=>console.log(JSON.stringify(data));
if(args[0]==='--version')console.log(codex?'codex-cli 0.0.812':'0.0.812 (Claude Code)');
else if(args.includes('--help'))console.log('--sandbox --output-schema --ignore-user-config --no-subagents --no-read-memories --ephemeral --web-search --disable --output-last-message --image --no-session-persistence --tools --input-format --safe-mode --restricted --disable-slash-commands --strict-mcp-config --json-schema --permission-mode --no-chrome stream-json');
else if(args[0]==='login')console.log('Logged in using ChatGPT');
else if(args[0]==='auth')emit({loggedIn:fs.existsSync(path.join(home,'signed-in')),authMethod:'claude.ai'});
else {
  const stdin=fs.readFileSync(0,'utf8');
  if(args.some(a=>a.includes('Final screening at Starlight Cinema')||a.includes('Try two positions'))||process.env.KIE_API_KEY)process.exit(2);
  const count=codex?args.filter(a=>a==='--image').length:JSON.parse(stdin).message.content.filter(p=>p.type==='image').length;
  const send=codex?JSON.parse(stdin.trim().split('\\n').at(-1)):JSON.parse(JSON.parse(stdin).message.content.at(-1).text);
  fs.appendFileSync(path.join(home,'calls'),JSON.stringify({agent:codex?'codex':'claude',send,count})+'\\n');
  const result=send.currentScene?{answer:'Scene adjusted',scene:{...JSON.parse(send.currentScene),color:'#2145dd'}}:
    send.kind==='article'?{answer:'New film',title:'Solar study',voice:{modelId:'',speaker:'',style:''},
      shots:['Sunlight','Electricity'].map(title=>({title,narration:title+' changes.',seconds:2,html:'<main><canvas id="scene"></canvas></main>',js:"art.circle(w*(0.1+0.6*p),h*0.4,24,'#ff6600');"}))}:
    send.context?
    JSON.parse(fs.readFileSync(path.join(home,'blockout-fixture.json'),'utf8'))[send.context.kind]:send.area?{answer:'Reviewed in '+send.area,action:send.area==='Camera Lab'?{id:'lens',value:78}:{id:'goCamera'}}:{answer:codex?'Synthetic Codex response':'Synthetic Claude response',drafts:[{
    label:'Test left',layout:'keep',look:'keep',moon:{x:420,y:180,radius:65},lines:[]
  },{label:'Test right',layout:'keep',look:'keep',moon:{x:770,y:130,radius:75},lines:[]}]};
  const finish=()=>{
    if(codex){
      fs.writeFileSync('answer.txt',JSON.stringify(result));
      emit({type:'turn.completed',usage:{input_tokens:18,output_tokens:20}});
    }else{
      emit({type:'system',subtype:'init',model:'claude-test'});
      emit({type:'result',subtype:'success',is_error:false,...(send.context?{structured_output:result}:{}),result:send.area?JSON.stringify(result):result.answer});
    }
  };
  if(codex){
    const timer=setInterval(()=>{if(fs.existsSync(path.join(home,'release'))){clearInterval(timer);finish();}},35);
  }else finish();
}
`;
}

export async function checkAgentUI(browser,windowOnly=false) {
  const root=await fs.mkdtemp(join(tmpdir(),'workshop-agent-desktop-'));
  const port=42100+Math.floor(Math.random()*600);
  const host='http://127.0.0.1:'+port;
  const work=join(root,'work'),home=join(root,'home'),bin=join(home,'.local','bin');
  await fs.mkdir(work);await fs.mkdir(bin,{recursive:true});
  const localPrompts=[];
  const local=createServer(async(req,res)=>{
    assert.equal(req.url,'/v1/chat/completions');
    const parts=[];
    for await(const part of req)parts.push(part);
    const payload=JSON.parse(Buffer.concat(parts));
    localPrompts.push(payload);
    res.setHeader('Content-Type','application/json');
    res.end(JSON.stringify({choices:[{message:{content:'Answer from the loopback model fixture.'}}]}));
  });
  local.listen(0,'127.0.0.1');
  await once(local,'listening');
  await fs.mkdir(join(work,'data'));
  await fs.writeFile(join(work,'data','prompt-llm.json'),JSON.stringify({
    localModel:'local-fixture',localBaseUrl:'http://127.0.0.1:'+local.address().port+'/v1',
  }));
  for(const name of ['codex','claude'])await fs.writeFile(join(bin,name),fakeTool(name),{mode:0o700});
  await fs.cp('dist',join(root,'dist'),{recursive:true});
  await fs.copyFile('dist/server.cjs',join(root,'server.cjs'));
  const child=spawn(process.execPath,[join(root,'server.cjs')],{cwd:work,stdio:['pipe','pipe','pipe'],env:{
    NODE_ENV:'production',MEDIAKIE_DESKTOP:'1',PORT:String(port),PATH:process.env.PATH,
    NODE_PATH:resolve('node_modules'),TMPDIR:root,HOME:home,USERPROFILE:home,
    ...(process.argv.includes('--production-bloodshot-only')?
      {MEDIAKIE_BLOODSHOT_RUNTIME:resolve('build/Bloodshot-Pilot/runtime/bloodshot-0.1.2/target/coast')}:{}),
  }});
  try {
    let errors='';
    child.stderr.on('data',chunk=>{errors=(errors+chunk).slice(-800);});
    const nonce=await new Promise((ok,no)=>{
      const timer=setTimeout(()=>no(Error('Agent server startup timed out. '+errors)),12000);
      child.stdout.on('data',chunk=>{
        const match=/MK_READY ([a-f0-9]{64})/.exec(String(chunk));
        if(match){clearTimeout(timer);ok(match[1]);}
      });
      child.once('exit',()=>{clearTimeout(timer);no(Error('Agent desktop server ended. '+errors));});
    });
    const start=await fetch(host+'/launch/'+nonce,{redirect:'manual'});
    assert.equal(start.status,303);
    const cookie=start.headers.get('set-cookie').match(/mk_desktop=([a-f0-9]+)/)[1];
    const read=async()=>await (await fetch(host+'/api/projects/default/production',{headers:{cookie:'mk_desktop='+cookie}})).json();
    const calls=async()=>JSON.parse('['+(await fs.readFile(join(home,'calls'),'utf8').catch(()=>'')).trim().split('\n').join(',')+']');
    if(windowOnly){
      const {checkAgentWindow}=process.argv.includes('--blockout')?
        await import('./check-blockout-ui.mjs'):await import('./check-agent-window-ui.mjs');
      await fs.writeFile(join(home,'signed-in'),'1');
      await browser(host,api=>checkAgentWindow(api,{read,calls,home,host,localPrompts}),cookie);
    }else await browser(host,api=>agentPanel(api,{read,calls,home,host,localPrompts}),cookie);
  }finally{
    local.closeAllConnections();local.close();
    if(child.exitCode===null&&child.signalCode===null){
      const ended=once(child,'exit');child.stdin.end();await ended;
    }
    await fs.rm(root,{force:true,recursive:true,maxRetries:3});
  }
}

async function agentPanel({cmd,run,wait,snap,size,issues,requests},{read,calls,home,host,localPrompts}){
  const el=selector=>'document.querySelector('+JSON.stringify(selector)+')';
  const n=selector=>'document.querySelectorAll('+JSON.stringify(selector)+').length';
  const t=s=>'[data-testid="'+s+'"]';
  async function until(test,timeout=10000){
    for(const end=Date.now()+timeout;Date.now()<end;){
      if(issues.length)throw Error(issues[0].slice(0,400));
      if(await run('!!('+test+')'))return;
      await wait(90);
    }
    await snap('agent-failure');
    throw Error('Timeout '+test+' '+await run('document.body.innerText.slice(-900)'));
  }
  const click=async selector=>{
    const target=el(selector);
    await until(target+' && !'+target+'.matches(":disabled")');
    await run(target+'.click()');
    await wait(90);
  };
  const set=async(selector,value)=>{
    const target=el(selector);
    await until(target);
    await run('(()=>{const e='+target+'; Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),"value").set.call(e,'+
      JSON.stringify(value)+');e.dispatchEvent(new Event(e.tagName==="SELECT"?"change":"input",{bubbles:true}));})()');
    await wait(80);
  };
  const open=async()=>{
    await until(el('[data-workshop-view=draft]'));
    if(await run(el('[data-workshop-view=draft]')+'.ariaPressed!=="true"'))await click('[data-workshop-view=draft]');
    await until(el('[data-testid=sketch-canvas][data-ready=true]'));
  };
  const agent=async(name,ready=true)=>{
    const selector='[data-agent-pick='+name+']';
    await click(selector);
    await until(el(selector)+'.ariaPressed==="true" && '+el('.wa-info[data-state='+(ready?'ready':'unavailable')+']'));
    if(name!=='mediakie')assert.match(await run(el('.wa-info')+'.innerText'),/0\.0\.812/);
  };
  const review=async text=>{
    await set(t('agent-input'),text);
    await click(t('agent-preview'));
    await until(el(t('agent-review')));
  };
  const disabled=selector=>run(el(selector)+'.matches(":disabled")');
  const ready=()=>until(el(t('agent-send'))+' && !'+el(t('agent-send'))+'.matches(":disabled")');
  const geometry=async()=>{
    const g=await run('(()=>{const p=document.querySelector(".wa-panel"),s=p.querySelector(".wa-scroll");'+
      'const b=p.getBoundingClientRect();return [b.left,b.right-window.innerWidth,p.scrollWidth-p.clientWidth,s.scrollWidth-s.clientWidth,s.clientHeight]})()');
    assert.ok(g[0]>=-1&&g[1]<=1&&g[2]<=1&&g[3]<=1&&g[4]>100,JSON.stringify(g));
    assert.equal(await run(n('.wa-panel input[type=checkbox]')),0);
  };
  const done=count=>until(n('.wa-job[data-agent-state=done]')+'==='+count);
  await open();
  await size(1380,860);
  await click(t('sketch-example'));
  await until(n('[data-source]')+'===2');
  await set(t('design-name'),'Starlight Cinema');
  await set(t('sketch-note'),'Final screening at Starlight Cinema');
  await click(t('agent-panel'));
  await agent('mediakie');
  await geometry();
  await click('[data-agent-mode=draft]');
  await set(t('agent-input'),'Move the moon to the left or the right');
  await snap('agent-compose');
  await click(t('agent-preview'));
  await until(el(t('agent-review')));
  assert.ok(!(await run(el(t('agent-review'))+'.textContent.includes("Final screening at Starlight Cinema")')));
  await ready();await click(t('agent-send'));
  await done(1);
  await until(el('[data-agent-preview=A]'));
  assert.equal(await run(n('[data-version]')),1);
  await click('[data-agent-preview=B]');
  await until(el('.dw-compare'));
  await wait(500);
  await snap('agent-compare');
  await click(t('agent-receive'));
  await until(n('[data-version]')+'===3');
  assert.equal(await run(el('[data-version="1"]')+'.ariaPressed'),'true');
  await click(t('sketch-undo'));
  await until(n('[data-version]')+'===1');
  await click(t('sketch-redo'));
  await until(n('[data-version]')+'===3');
  assert.equal(await run(n('[data-open-agent-version]')),2);
  assert.deepEqual(await calls(),[]);
  await click(t('agent-float'));
  await geometry();
  const left=await run(el('.wa-panel')+'.offsetLeft');
  await run(el('.wa-handle')+'.focus()');
  await cmd('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowLeft',code:'ArrowLeft'});
  await cmd('Input.dispatchKeyEvent',{type:'keyUp',key:'ArrowLeft',code:'ArrowLeft'});
  await until(el('.wa-panel')+'.offsetLeft<'+left);
  await snap('agent-floating');
  await click(t('agent-float'));
  await set(t('agent-input'),'unsent MediaKie message');
  await agent('claude',false);
  assert.ok(await disabled(t('agent-preview')));
  assert.ok(await run(el('.wa-login code')+'.textContent.includes("auth login")'));
  assert.equal(await run(el(t('agent-input'))+'.value'),'');
  await agent('codex');
  await click(t('agent-context'));
  await click(t('agent-last-reply'));
  assert.ok((await run(el(t('agent-summary'))+'.value')).length>5);
  await set(t('agent-summary'),'Keep the boat centered at dusk.');
  await click('.wa-picker button:first-of-type');
  await click('.wa-picker button:nth-of-type(2)');
  await review('Try two positions for the moon above the ridge.');
  assert.equal(await run(n('.wa-pictures img')),2);
  assert.equal(await disabled(t('agent-send')),true);
  assert.equal((await calls()).length,0);
  await wait(180);await snap('agent-review-cli-fixture');
  await click('.wa-review [role=switch]');
  await fs.writeFile(join(home,'signed-in'),'1');
  await ready();
  // Switch before the desktop host finishes its final CLI status check.
  await run(el(t('agent-send'))+'.click()');
  await agent('claude');
  await until(el(t('agent-stop')));
  assert.equal(await run(el(t('agent-input'))+'.value'),'');
  assert.equal(await run(n(t('agent-summary'))),0);
  await click('[data-agent-mode=chat]');
  await review('What is the next step?');
  assert.equal(await run(n('.wa-pictures img')),0);
  assert.ok(await disabled(t('agent-send')));
  await click('.wa-review [role=switch]');
  await ready();await click(t('agent-send'));
  await done(2);
  const sent=await calls();
  assert.equal(sent.length,2);
  assert.equal(sent[0].agent,'codex');assert.equal(sent[0].count,2);
  assert.equal(sent[0].send.directorSummary,'Keep the boat centered at dusk.');
  assert.equal(sent[0].send.referenceNote,undefined);
  assert.equal(sent[1].agent,'claude');
  assert.deepEqual(sent[1].send,{instruction:'What is the next step?'});
  await set(t('sketch-note'),'Changed during work');
  const old=await run(el(t('design-list'))+'.value');
  await click(t('add-design'));
  await until(el(t('design-list'))+'.value!=='+JSON.stringify(old));
  await fs.writeFile(join(home,'release'),'1');
  await until(el('.wa-elsewhere')+' && !'+el('.wa-elsewhere .animate-spin'));
  assert.equal(await run(n('[data-version]')),1);
  assert.equal(await run(n('.wa-job')),0);
  await set(t('design-list'),old);
  await done(3);
  await until(el('.wa-job .dw-warning')+'?.textContent.includes("source has changed")');
  await click(t('agent-receive'));
  await until(n('[data-version]')+'===5');
  assert.equal(await run(el(t('sketch-note'))+'.value'),'Changed during work');
  await agent('codex');
  await fs.unlink(join(home,'release'));
  await click('[data-agent-mode=draft]');
  await review('Cancel this example');
  await click('.wa-review [role=switch]');
  await ready();await click(t('agent-send'));
  await until(el(t('agent-stop')));
  await click(t('agent-stop'));
  await until(el('.wa-job[data-agent-state=cancelled]'));
  await agent('mediakie');
  assert.equal(await run(el(t('agent-input'))+'.value'),'unsent MediaKie message');
  await set(t('agent-engine'),'kie-deepseek');
  await until(el('.wa-info[data-state=unavailable]'));
  assert.ok(await disabled(t('agent-preview')));
  await set(t('agent-engine'),'device');
  await until(el('.wa-info[data-state=ready]'));
  await click('[data-agent-mode=chat]');
  await review('Should I move the moon?');
  await set(t('sketch-note'),'Changed before confirmation');
  assert.ok(await disabled(t('agent-send')));
  await click(t('agent-review-back'));
  await click(t('agent-preview'));
  await ready();await click(t('agent-send'));
  await click(t('agent-earlier'));
  await done(4);
  await size(1024,670);await geometry();
  await size(390,740);await geometry();
  await size(1360,848);
  await until(el('.production-status')+'.textContent==="Saved to project"');
  const saved=await read();
  assert.equal(saved.studio.development.items[0].versions.length,5);
  assert.equal(saved.studio.development.items[0].versions[3].proposal.agent,'codex');
  assert.equal(saved.studio.development.items[0].versions[3].note,'Final screening at Starlight Cinema');
  assert.equal(saved.studio.development.items[0].versions[0].note,'Changed before confirmation');
  assert.ok(!JSON.stringify(saved).includes('Keep the boat centered at dusk.'));
  await run('localStorage.setItem("kie_interface_language","th")');
  await cmd('Page.reload',{ignoreCache:true});
  await wait(1100);
  await open();
  await click(t('agent-panel'));
  await click(t('agent-earlier'));
  await done(4);
  await until(el('.wa-info[data-state=ready]'));
  assert.match(await run(el('.wa-panel h3')+'.textContent'),/ผู้ช่วย/);
  await click(t('add-design'));
  await set(t('design-name'),'บ้านพักริมเขา');
  await click('[data-agent-mode=draft]');
  await set(t('agent-input'),'ร่างบ้านกับต้นไม้ ลองสลับซ้ายขวา');
  await snap('agent-compose-thai');
  await click(t('agent-preview'));
  await until(el(t('agent-review')));
  await ready();await click(t('agent-send'));
  await done(1);await until(el('[data-agent-preview=A]'));
  await click('[data-agent-preview=A]');
  await until(el('.dw-compare'));
  await wait(500);
  await geometry();await snap('agent-thai');
  await click(t('agent-receive'));
  await click('[data-open-agent-version="2"]');
  await until(el('[data-version="2"][aria-pressed=true]'));
  await click('[data-tool=crop]');
  await click(t('center-crop'));
  await click(t('approve-design'));
  await until(el(t('approved-sketch'))+'?.naturalWidth===600');
  const pinned=await read();
  await click(t('agent-panel'));
  await set(t('agent-engine'),'local');
  await until(el('.wa-info[data-state=ready]')+'?.innerText.includes("local-fixture")');
  await click('[data-agent-mode=chat]');
  await click(t('agent-context'));
  await click('.wa-picker button:first-of-type');
  await review('ลองบอกว่าควรวางกล้องตรงไหน');
  await until(el('.wa-pictures img')+'?.naturalWidth===600 && '+el('.wa-pictures img')+'.naturalHeight===400');
  assert.equal(localPrompts.length,0);
  await ready();await click(t('agent-send'));await done(2);
  assert.equal(localPrompts.length,1);
  const localRequest=localPrompts[0];
  assert.equal(localRequest.model,'local-fixture');
  assert.equal(localRequest.messages.length,2);
  assert.deepEqual(JSON.parse(localRequest.messages[1].content[0].text),{instruction:'ลองบอกว่าควรวางกล้องตรงไหน',images:['canvas']});
  assert.match(localRequest.messages[1].content[1].image_url.url,/^data:image\/jpeg;base64,/);
  assert.equal(await run(n('[data-version="2"][aria-pressed=true]')),1);
  assert.deepEqual((await read()).studio.shots,pinned.studio.shots);
  assert.ok((await read()).studio.development.items.at(-1).versions[1].approval);
  assert.deepEqual(requests.filter(r=>!r.url.startsWith(host+'/')),[]);
  console.log('Workshop agent UI passed · EN/TH, A/B, undo/redo, float, isolated CLI fixtures, explicit handoff, late results, stop and reload.');
}
