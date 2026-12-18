// Test actual production CSS with mobile Chrome viewports and mocked responses.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm,writeFile,access,readFile,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {build} from 'esbuild';

const directory=await mkdtemp(join(tmpdir(),'mediakie-mobile-test-'));
let chrome,socket;
try{
 const candidates=[process.env.CHROME_BIN,'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/usr/bin/chromium','/usr/bin/chromium-browser','/usr/bin/google-chrome'].filter(Boolean);
 const browser=(await Promise.all(candidates.map(p=>access(p).then(()=>p,()=>undefined)))).find(Boolean);
 assert.ok(browser,'Chrome required for responsive UI checks');
 const bundle=await build({entryPoints:['scripts/check-mobile-ui.tsx'],bundle:true,write:false,jsx:'automatic',define:{'process.env.NODE_ENV':'"production"','import.meta.env':'{}'}});
 const css=(await Promise.all((await readdir('dist/assets')).filter(p=>p.endsWith('.css')).map(p=>readFile(join('dist/assets',p),'utf8')))).join('\n').replace(/@import url\([^;]+;?/g,'');
 const html=join(directory,'mobile.html');
 await writeFile(html,'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><style>'+css+'</style><div id="root"></div><script>'+bundle.outputFiles[0].text+'</script>');
 chrome=spawn(browser,['--headless','--disable-gpu','--disable-background-networking','--no-first-run','--no-default-browser-check','--user-data-dir='+directory,'--remote-debugging-port=0','about:blank'],{stdio:'ignore'});
 let port;
 for(let i=0;i<60&&!port;i++){port=(await readFile(join(directory,'DevToolsActivePort'),'utf8').catch(()=>'' )).split('\n')[0];if(!port)await delay(100);}
 assert.ok(port,'Chrome debugger unavailable');
 const response=await fetch('http://127.0.0.1:'+port+'/json/new?about:blank',{method:'PUT'});
 const target=await response.json();socket=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true});});
 let nextId=0;
 const send=(method,params={})=>new Promise((resolve,reject)=>{
   const id=++nextId;const timer=setTimeout(()=>{socket.removeEventListener('message',listen);reject(Error(method+' timed out'));},10000);
   const listen=event=>{const data=JSON.parse(event.data);if(data.id!==id)return;clearTimeout(timer);socket.removeEventListener('message',listen);if(data.error)reject(Error(JSON.stringify(data.error)));else resolve(data.result);};
   socket.addEventListener('message',listen);socket.send(JSON.stringify({id,method,params}));
 });
 const resize=async(width,height,mobile)=>{await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile});await send('Emulation.setTouchEmulationEnabled',{enabled:mobile,maxTouchPoints:mobile?5:1});};
 const waitPhase=async(expected)=>{
   for(let i=0;i<200;i++){
     const phase=(await send('Runtime.evaluate',{expression:'window.__mobilePhase',returnByValue:true}).catch(()=>null))?.result?.value;
     if(phase===expected)return;
     if(phase?.startsWith('MOBILE_UI_FAIL'))throw Error(phase);
     await delay(50);
   }throw Error('Timed out waiting for '+expected);
 };
 await resize(390,844,true);await send('Page.navigate',{url:pathToFileURL(html).href});
 await waitPhase('portrait-pass');
 if(process.env.MOBILE_SCREENSHOT){const shot=await send('Page.captureScreenshot',{format:'png'});await writeFile(process.env.MOBILE_SCREENSHOT,Buffer.from(shot.data,'base64'));}
 await resize(320,640,true);await waitPhase('small-pass');
 await resize(844,390,true);await waitPhase('landscape-pass');
 await resize(1280,900,false);await waitPhase('desktop-pass');
 await resize(390,844,true);await waitPhase('MOBILE_UI_PASS');
 console.log('Mobile and desktop responsive UI checks passed (390px, 320px, landscape, desktop; mocked generation).');
}finally{
 socket?.close();
 if(chrome?.exitCode===null&&chrome.signalCode===null){chrome.kill();await Promise.race([new Promise(resolve=>chrome.once('exit',resolve)),delay(2000)]);}
 await rm(directory,{recursive:true,force:true,maxRetries:4});
}
