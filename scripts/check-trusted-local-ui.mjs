// Focused Chromium fixture: actual React setting, disposable browser and in-memory
// loopback mock API. No MediaKie server, persistent permission, SDK or model call.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {access,mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
import {build} from 'esbuild';
import {driver} from './check-agent-window-ui.mjs';

const unavailable='OpenCode Trusted Local SDK startup passed, but the local model route is not yet certified. Sending is paused.';
const corrupt='Trusted Local settings could not be verified. Reset permission in the local app.';
const endpoint='/api/projects/trusted-fixture/workshop-agent/runtime/trusted';
const calls=[], unexpected=[];
let state={enabled:false,available:false,issue:unavailable};
const bundle=await build({
  stdin:{contents:`
    import React,{useState} from 'react';
    import {createRoot} from 'react-dom/client';
    import {TrustedLocalSettings} from './src/components/workshop/TrustedLocalSettings';
    function Fixture(){
      const [job,setJob]=useState(false);
      const [busy,setBusy]=useState(false);
      const [changes,change]=useState(0);
      return <main data-testid="fixture" data-busy={busy} data-changes={changes}>
        <button data-testid="fixture-job" disabled={busy} onClick={()=>setJob(v=>!v)}>{job?'Finish mock job':'Start mock job'}</button>
        <TrustedLocalSettings projectId="trusted-fixture" disabled={job} allowRevokeWhileDisabled
          onBusy={setBusy} onChanged={()=>change(n=>n+1)}/>
      </main>;
    }
    createRoot(document.getElementById('root')).render(<Fixture/>);
  `,resolveDir:process.cwd(),loader:'tsx'},
  platform:'browser',bundle:true,write:false,define:{'process.env.NODE_ENV':'"production"'},
});
const script=bundle.outputFiles[0].text;
const server=createServer(async(req,res)=>{
  const reply=(status,value)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(value));};
  if(req.url==='/'){res.writeHead(200,{'Content-Type':'text/html'});res.end('<!doctype html><html lang="en"><meta charset="utf-8"><title>Trusted Local mock</title><div id="root"></div><script src="/fixture.js"></script></html>');return;}
  if(req.url==='/fixture.js'){res.writeHead(200,{'Content-Type':'application/javascript'});res.end(script);return;}
  if(req.url==='/favicon.ico'){res.writeHead(204);res.end();return;}
  if(req.url!==endpoint||req.headers['x-mediakie-workshop']!=='1'){unexpected.push(req.method+' '+req.url);reply(404,{});return;}
  if(req.method==='GET'){calls.push({method:'GET'});reply(200,state);return;}
  if(req.method==='POST'){
    try{
      const chunks=[];for await(const part of req)chunks.push(part);
      const body=JSON.parse(Buffer.concat(chunks).toString());
      calls.push({method:'POST',body});
      if(typeof body.enabled!=='boolean'||(body.enabled&&!body.confirmed)){reply(400,{error:'Consent required'});return;}
      state={enabled:body.enabled,available:false,issue:unavailable};
      reply(200,state);
    }catch(e){reply(400,{error:String(e)});}
    return;
  }
  unexpected.push(req.method+' '+req.url);reply(405,{});
});
const exe=(await Promise.all([
  process.env.CHROME_BIN,'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/chromium','/usr/bin/chromium-browser','/usr/bin/google-chrome',
].filter(Boolean).map(p=>access(p).then(()=>p,()=>undefined)))).find(Boolean);
assert.ok(exe,'Set CHROME_BIN to Chrome/Chromium.');
const tmp=await mkdtemp(join(tmpdir(),'mk-trusted-ui-'));
let chrome,socket;
try{
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const host='http://127.0.0.1:'+server.address().port;
  chrome=spawn(exe,[
    '--headless','--disable-background-networking','--disable-sync','--disable-extensions',
    '--disable-crashpad-for-testing','--no-first-run','--no-default-browser-check',
    '--user-data-dir='+tmp,'--remote-debugging-address=127.0.0.1','--remote-debugging-port=0','about:blank',
  ],{stdio:['ignore','ignore','ignore']});
  let port;
  for(let i=0;i<70&&!port;i++){
    assert.equal(chrome.exitCode??chrome.signalCode,null,'Chrome exited');
    port=(await readFile(join(tmp,'DevToolsActivePort'),'utf8').catch(()=>'' )).split('\n')[0];
    if(!port)await wait(100);
  }
  assert.ok(port,'Chrome debugging port');
  const tab=await(await fetch('http://127.0.0.1:'+port+'/json/new?about:blank',{method:'PUT'})).json();
  socket=new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;});
  const pending=new Map(),issues=[];let id=0;
  socket.onmessage=({data})=>{
    const message=JSON.parse(data);
    if(message.id)pending.get(message.id)?.(message);
    if(message.method==='Runtime.exceptionThrown')issues.push(message.params.exceptionDetails.exception?.description||'Browser exception');
  };
  const cmd=(method,params={})=>new Promise((resolve,reject)=>{
    const call=++id,timer=setTimeout(()=>reject(Error('CDP timeout '+method)),10000);timer.unref();
    pending.set(call,message=>{clearTimeout(timer);pending.delete(call);if(message.error)reject(Error(message.error.message));else resolve(message.result);});
    socket.send(JSON.stringify({id:call,method,params}));
  });
  const run=async expression=>{
    const result=await cmd('Runtime.evaluate',{expression,userGesture:true,awaitPromise:true,returnByValue:true});
    if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description);
    return result.result.value;
  };
  await cmd('Page.enable');await cmd('Runtime.enable');await cmd('Network.enable');
  await cmd('Network.setBlockedURLs',{urls:['https://*']});
  await cmd('Emulation.setLocaleOverride',{locale:'en-US'});
  await cmd('Page.navigate',{url:host});
  const {until,click,text}=driver({cmd,run,issues,snap:async()=>{}});
  const test=id=>'[data-testid="'+id+'"]';
  const query=selector=>'document.querySelector('+JSON.stringify(selector)+')';
  const toggle='[role="switch"][aria-label="Trusted Local (experimental)"]';
  const confirm=test('agent-trusted-local-confirm');
  const status=test('agent-trusted-local-status');
  const checked=value=>query(toggle)+'?.getAttribute("aria-checked")==='+JSON.stringify(String(value));
  const posts=()=>calls.filter(c=>c.method==='POST').map(c=>c.body);
  await until(checked(false)+' && '+query(toggle)+'?.disabled===false');
  assert.match(await text(test('agent-trusted-local')),/without an OS sandbox/);
  assert.match(await text(status),/unavailable or not verified/);
  assert.deepEqual(posts(),[]);
  await click(toggle);
  await until(query(confirm));
  assert.equal(await run(checked(false)),true);
  assert.deepEqual(posts(),[]);
  await run('Array.from('+query(confirm)+'.querySelectorAll("button")).find(b=>b.textContent==="Cancel").click()');
  await until('!'+query(confirm));
  assert.deepEqual(posts(),[]);
  await click(toggle);await click(test('agent-trusted-local-accept'));
  await until(checked(true)+' && !'+query(confirm));
  assert.deepEqual(posts(),[{enabled:true,confirmed:true}]);
  assert.match(await text(status),/unavailable or not verified/);
  await click(test('fixture-job'));
  await until(query(toggle)+'?.disabled===false');
  await click(toggle);
  await until(checked(false)+' && '+query(toggle)+'?.disabled===true');
  assert.deepEqual(posts(),[{enabled:true,confirmed:true},{enabled:false}]);
  await click(test('fixture-job'));
  state={enabled:false,available:false,issue:corrupt};
  await run('Array.from('+query(test('agent-trusted-local'))+'.querySelectorAll("button")).find(b=>b.textContent==="Check Trusted Local runtime again").click()');
  await until(query(test('agent-trusted-local-reset'))+' && '+query(toggle)+'?.disabled===true');
  await click(test('agent-trusted-local-reset'));
  await until('!'+query(test('agent-trusted-local-reset'))+' && '+query(toggle)+'?.disabled===false');
  assert.deepEqual(posts(),[{enabled:true,confirmed:true},{enabled:false},{enabled:false}]);
  assert.deepEqual(unexpected,[]);
  assert.deepEqual(issues,[]);
  console.log('Trusted Local Chromium fixture: default OFF, cancel/confirmation, unavailable gate, active-job revocation, corrupt permission reset, no real inference or persistence.');
}finally{
  socket?.close();
  if(chrome&&chrome.exitCode===null&&chrome.signalCode===null){chrome.kill();await Promise.race([once(chrome,'exit'),wait(2300)]);}
  server.closeAllConnections?.();await new Promise(resolve=>server.close(resolve));
  await rm(tmp,{recursive:true,force:true,maxRetries:3});
}
