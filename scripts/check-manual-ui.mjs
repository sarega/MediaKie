// Exercise the production Vite reader, including the lazy chunks and all
// bundled images. Only a temporary browser profile and fake workspace are used.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {access,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
import express from 'express';

const chromePaths=[process.env.CHROME_BIN,'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/chromium','/usr/bin/chromium-browser','/usr/bin/google-chrome'].filter(Boolean);
const chromePath=(await Promise.all(chromePaths.map(name=>access(name).then(()=>name,()=>null)))).find(Boolean);
assert(chromePath,'Set CHROME_BIN to a Chromium executable');
await access('dist/index.html');
const fixture=await mkdtemp(join(tmpdir(),'kai-manual-browser-'));
const {version}=JSON.parse(await readFile('package.json','utf8'));
const toc=JSON.parse(await readFile('manual/contents.json','utf8'));
const app=express();
const sample={id:'guide-test',name:'Guide test',updatedAt:new Date().toISOString()};
const writes=[];
app.use('/api',(req,res)=>{
  if(req.method!=='GET'&&req.method!=='HEAD')writes.push(req.path);
  const routes={
    '/app-version':{version},'/projects':{projects:[sample],defaultProjectId:sample.id},
    '/model-manager':{disabledIds:[]},'/providers':{providers:[],policy:'auto',priority:[],limits:{},maxConcurrent:3},
    '/chat/credit':{code:200,data:0},
  };
  res.json(routes[req.path]??{ok:true,logs:[],jobs:[],models:[],supportedIds:[]});
});
app.get('/manual/examples.json',(_req,res)=>res.json([]));
app.use(express.static('dist'));
const server=app.listen(0,'127.0.0.1');
let chrome,socket;
try{
  await new Promise(resolve=>server.once('listening',resolve));
  const origin='http://127.0.0.1:'+server.address().port;
  chrome=spawn(chromePath,['--headless','--disable-gpu','--disable-background-networking','--no-first-run',
    '--no-default-browser-check','--user-data-dir='+fixture,'--remote-debugging-port=0','about:blank'],{stdio:'ignore'});
  let port;
  for(let i=0;i<100&&!port;i++){
    port=(await readFile(join(fixture,'DevToolsActivePort'),'utf8').catch(()=>'')).split('\n')[0];
    if(!port)await wait(90);
  }
  assert(port,'Headless browser unavailable');
  const target=await (await fetch('http://127.0.0.1:'+port+'/json/new?about:blank',{method:'PUT'})).json();
  socket=new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((ok,no)=>{socket.onopen=ok;socket.onerror=no;});
  let serial=0;
  const pending=new Map(),errors=[];
  socket.onmessage=({data})=>{
    const msg=JSON.parse(data);
    if(msg.method==='Runtime.exceptionThrown')errors.push(msg.params.exceptionDetails.exception?.description);
    if(msg.id)pending.get(msg.id)?.(msg);
  };
  const send=(method,params={})=>new Promise((resolve,reject)=>{
    const id=++serial;
    const timeout=setTimeout(()=>{pending.delete(id);reject(Error('Timeout '+method));},20000);
    pending.set(id,msg=>{
      pending.delete(id);clearTimeout(timeout);
      if(msg.error)reject(Error(msg.error.message));else resolve(msg.result);
    });
    socket.send(JSON.stringify({id,method,params}));
  });
  const run=async expression=>{
    const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
    if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||expression);
    return r.result.value;
  };
  const until=async expression=>{
    for(let i=0;i<140;i++){
      if(await run('Boolean('+expression+')'))return;
      await wait(50);
    }
    throw Error('Missing '+expression+' '+JSON.stringify(errors)+' '+await run('document.body.innerText.slice(-150)'));
  };
  const el=sel=>'document.querySelector('+JSON.stringify(sel)+')';
  const click=async sel=>{
    await until(el(sel)+'?.offsetWidth');
    await run(el(sel)+'.click()');
    await wait(35);
  };
  const key=async (key,code,modifiers=0)=>{
    for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',{key,code,modifiers,type,windowsVirtualKeyCode:key==='Escape'?27:70});
    await wait(65);
  };
  const capture=async name=>{
    if(!process.env.MK_GUIDE_SCREENSHOTS)return;
    await run('document.fonts.ready.then(()=>true)');
    const {data}=await send('Page.captureScreenshot',{format:'png'});
    await writeFile(join(process.env.MK_GUIDE_SCREENSHOTS,name+'.png'),Buffer.from(data,'base64'));
  };
  const article=el('article[data-chapter]');
  const checkFit=async label=>{
    const bad=await run(`Array.from(document.querySelectorAll('.manual-dialog,.manual-tools,.manual-tabs,.manual-body>aside,.manual-body nav,.manual-body article,.manual-copy'))
      .filter(node=>node.clientWidth&&node.scrollWidth>node.clientWidth+1).map(node=>[node.className,node.scrollWidth,node.clientWidth])`);
    assert.deepEqual(bad,[],label);
  };
  await send('Runtime.enable');
  await send('Page.enable');
  for(const [width,height,mobile,lang,theme] of [
    [1280,820,false,'th','dark'],[990,650,false,'en','light'],
    [390,844,true,'th','light'],[320,630,true,'en','dark'],[844,390,true,'th','dark'],
  ]){
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile});
    await send('Emulation.setTouchEmulationEnabled',{enabled:mobile,maxTouchPoints:mobile?5:1});
    const setup=await send('Page.addScriptToEvaluateOnNewDocument',{source:
      "localStorage.clear();localStorage.setItem('kie_interface_language','"+lang+"');localStorage.setItem('kie_theme','"+theme+"');"});
    await send('Page.navigate',{url:origin+'/?test='+width});
    await until('location.search==="?test='+width+'"&&'+el('[data-native-menu=false]'));
    await send('Page.removeScriptToEvaluateOnNewDocument',{identifier:setup.identifier});
    assert.equal(await run('document.documentElement.lang'),lang);
    const phone=await run(el('[data-mobile-layout=true]')+'!==null');
    if(phone){
      await click('.mobile-bottomnav button:last-child');
      await click('dialog.mobile-menu-sheet > button:has(.lucide-book-open)');
    } else {
      await until(el('.studio-topbar button:has(.lucide-settings)'));
      await click('[data-workspace-page=Help]');
    }
    await until(article+'?.dataset.chapter==="start"');
    await checkFit('overview '+width);
    await capture('guide-'+width);
    // Follow the new release links across the guide and project tabs. This
    // Vite build has no sample pack, so every chapter must also stand alone.
    for(const id of ['motion-source','engines','runabout','previs']){
      await click('[data-guide-link="'+id+'"]');
      await until(article+'?.dataset.chapter==="'+id+'"');
      await checkFit(id+' link '+width);
      if(id==='runabout'){
        assert(await run(el('.manual-examples p')+'?.textContent.length>0'),'missing offline pack guidance');
        assert(!await run(el('[data-manual-import]')),'unexpected project import');
      }
    }
    await key('f','KeyF',2);
    await until('document.activeElement==='+el('.manual-search input'));
    await send('Input.insertText',{text:'HyperFrames'});
    await until(el('.manual-body nav button strong'));
    await checkFit('search '+width);
    await capture('search-'+width);
    await click('[data-guide=hyperframes]');
    await until(article+'?.dataset.chapter==="hyperframes"');
    assert(await run(el('.manual-examples p')+'?.textContent.length>0'),'no-pack message');
    assert(!await run(el('[data-manual-import]')),'unexpected import');
    await capture('hyperframes-'+width);
    await click('.manual-tools button[aria-pressed]');
    await checkFit('large '+width);
    await click('.manual-picture');
    await until(el('.manual-zoom img')+'?.naturalWidth>0');
    await key('Escape','Escape');
    await until('!'+el('.manual-zoom'));
    assert(await run(article+'?.offsetWidth>0'),'Escape closed the wrong dialog');
    // Keep the OS clipboard untouched while checking the exact payload and
    // the manual selection fallback used on insecure LAN connections.
    await key('f','KeyF',2);
    await until('document.activeElement==='+el('.manual-search input'));
    await send('Input.insertText',{text:'Bloodshot Coast'});
    await click('[data-guide=bloodshot]');
    await until(article+'?.dataset.chapter==="bloodshot"');
    await until(el('.manual-prompt code mark'));
    await checkFit('Bloodshot '+width);
    await run(`Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
      writeText:async value=>{window.copiedPrompt=value}
    }});true`);
    await click('.manual-prompt button');
    await until(el('.manual-prompt button .lucide-check'));
    assert.equal(await run('window.copiedPrompt'),'3d: Bloodshot Coast');
    await run("navigator.clipboard.writeText=async()=>{throw Error('Denied')};true");
    await click('.manual-prompt button');
    await until(el('.manual-prompt [role=status]'));
    assert.equal(await run('getSelection().toString()'),'3d: Bloodshot Coast');
    await run('delete navigator.clipboard');
    if(width===320||width===1280){
      for(const [group,ids] of Object.entries(toc)){
        for(const id of ids){
          if(width<=820)await click('.manual-contents');
          if(!await run(el('[data-guide="'+id+'"]')+'!==null')){
            await click('.manual-tabs button:'+(group==='Project Guides'?'last':'first')+'-child');
          }
          await click('[data-guide="'+id+'"]');
          await until(article+'?.dataset.chapter==="'+id+'"');
          if(id==='agent-prompts'||id==='bloodshot'){
            const source=await readFile('manual/'+lang+'/'+id+'.md','utf8');
            const expected=[...source.matchAll(/^```prompt-[a-z-]+\n([\s\S]*?)\n```$/gm)].map(m=>m[1]);
            assert.deepEqual(await run('Array.from(document.querySelectorAll(".manual-prompt code"),n=>n.textContent)'),expected);
            assert.equal(await run('document.querySelectorAll(".manual-prompt button").length'),expected.length);
          }
          if(id==='agent-prompts'){
            assert(await run(el('.manual-prompt[data-brief=true] button')+'!==null'));
            assert(await run(el('.manual-prompt[data-brief=false] button')+'!==null'));
          }
          await checkFit(id+' '+width);
        }
      }
    }
    await key('Escape','Escape');
    await until('!'+el('.manual-dialog'));
    console.log('Guide UI passed',width,height,lang,theme,phone?'phone':'desktop');
  }
  assert.deepEqual(errors,[]);
  assert(!writes.some(path=>/archives|upload|generate|generation\/jobs/.test(path)),writes.join(','));
}finally{
  socket?.close();
  if(chrome?.exitCode===null&&chrome.signalCode===null){
    chrome.kill();
    await Promise.race([new Promise(resolve=>chrome.once('exit',resolve)),wait(1800)]);
  }
  server.close();
  await rm(fixture,{recursive:true,force:true,maxRetries:4});
}
