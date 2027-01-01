// Offline integration. Two disposable browser tabs, fake media devices and a
// real loopback WebRTC connection. The server has no user profile or API keys.
import {execFile,spawn} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,readFile,writeFile,mkdir,rm,cp,access} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {setTimeout as tick} from 'node:timers/promises';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {randomUUID} from 'node:crypto';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

const exec=promisify(execFile);
const root=await mkdtemp(join(tmpdir(),'mk-camera-qa-'));
const dir=join(root,'data/projects/default');
const snapshots=process.env.CAMERA_SNAPSHOTS;
let server,chrome,host,phone,origin,port,competingCamera,serverLog='',browserLog='';
const problems=[],sockets=[];
const stamp=new Date().toISOString();
const until=async(fn,why,ms=14000)=>{
  const end=Date.now()+ms;
  while(Date.now()<end){
    const v=await fn();
    if(v)return v;
    await tick(80);
  }
  throw Error('Timeout · '+why);
};
async function fixture(){
  if(snapshots)await mkdir(snapshots,{recursive:true});
  await mkdir(join(dir,'library'),{recursive:true});
  await cp(resolve('dist'),join(root,'dist'),{recursive:true});
  const story=process.argv.includes('--production');
  const meta=story?{name:'Hybrid Studio · 15s demo',originProjectId:'hybrid-studio-demo-v1'}:{name:'Camera test'};
  await writeFile(join(dir,'project.json'),JSON.stringify({id:'default',...meta,createdAt:stamp,updatedAt:stamp}));
  await exec('ffmpeg',['-v','error','-f','lavfi','-i','testsrc2=s=640x360:r=24:d=5','-pix_fmt','yuv420p','-c:v','libx264',
    '-movflags','faststart',join(dir,'library/test.mp4')]);
  const signal=story?"aevalsrc='if(lt(mod(t+4.5,5),0.018),0.35,0)':s=48000":"anullsrc=r=48000:cl=mono";
  await exec('ffmpeg',['-v','error','-f','lavfi','-i',signal,'-t','40',join(dir,'library/cue.wav')]);
  const logs=['video','audio'].map((type,i)=>{
    const mediaUrl='/library/'+(i?'cue.wav':'test.mp4');
    return {id:'fixture-'+type,timestamp:stamp,completedAt:stamp,mediaUrl,mediaUrls:[mediaUrl],type,status:'success',
      prompt:i?'Guide':'Source',modelId:'fixture',modelName:'Offline',provider:'fixture'};
  });
  if(story){
    // Distinct local stand-ins for two delivered clips, with an obvious
    // continuous signal that must never leak into the exported master.
    for(const [name,color] of [['take','red'],['insert','blue']]){
      const mediaUrl='/library/'+name+'.mp4';
      await exec('ffmpeg',['-v','error','-f','lavfi','-i','color='+color+':s=640x360:r=24:d=5',
        '-f','lavfi','-i','sine=frequency=1333:duration=5','-c:v','libx264','-pix_fmt','yuv420p',
        '-c:a','aac','-movflags','faststart',join(dir,mediaUrl)]);
      logs.push({...logs[0],id:'fixture-'+name,mediaUrl,mediaUrls:[mediaUrl],prompt:name});
    }
  }
  await writeFile(join(dir,'history.json'),JSON.stringify({logs}));
  const probe=createServer();
  probe.listen(0,'127.0.0.1');await once(probe,'listening');
  const n=probe.address().port;
  probe.close();await once(probe,'close');
  origin='http://127.0.0.1:'+n;
  server=spawn(process.execPath,[resolve('dist/server.cjs')],{cwd:root,env:{
    PATH:process.env.PATH,HOME:root,TMPDIR:root,NODE_ENV:'production',HOST:'127.0.0.1',PORT:String(n)},
    stdio:['ignore','pipe','pipe']});
  for(const pipe of [server.stderr,server.stdout])pipe.on('data',v=>serverLog=(serverLog+v).slice(-1300));
  await until(()=>fetch(origin+'/api/app-version').then(r=>r.ok).catch(()=>false),'server');
  const {assets,revision}=await library();
  if(process.env.CAMERA_EMPTY==='1')return;
  const audio=assets.find(a=>a.kind==='audio');
  assert.ok(audio,'No test audio');
  const studio={brief:'',look:'',defaultReferenceAssetIds:[],scenes:[],shots:[],
    sequence:{fps:24,ratio:'16:9',resolution:'720p',binAssetIds:[audio.id],clips:[],
      audio:[{id:'guide',assetId:audio.id,offset:0,volume:1,muted:false,start:0,end:story?15:40}],shooting:{version:1,fps:24,durationFrames:960,tracks:[]}}};
  const res=await fetch(origin+'/api/projects/default/studio',{method:'PUT',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({revision,studio})});
  if(!res.ok)throw Error(await res.text());
}
async function library(){
  const res=await fetch(origin+'/api/projects/default/production');
  if(!res.ok)throw Error('production '+res.status+' '+(await res.text()).slice(0,100));
  return res.json();
}
async function launch(){
  const paths=[process.env.CHROME_BIN,'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/usr/bin/chromium',
    '/usr/bin/chromium-browser','/usr/bin/google-chrome'].filter(Boolean);
  const exe=(await Promise.all(paths.map(p=>access(p).then(()=>p,()=>undefined)))).find(Boolean);
  assert.ok(exe,'Set CHROME_BIN to a Chrome or Chromium executable.');
  const profile=join(root,'chrome');
  chrome=spawn(exe,['--headless','--disable-background-networking','--disable-sync','--disable-extensions','--disable-crashpad-for-testing',
    '--no-first-run','--no-default-browser-check','--disable-gpu','--disable-background-timer-throttling','--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream',
    '--autoplay-policy=no-user-gesture-required','--user-data-dir='+profile,'--remote-debugging-address=127.0.0.1',
    '--remote-debugging-port=0','about:blank'],{stdio:['ignore','ignore','pipe']});
  chrome.stderr.on('data',v=>browserLog=(browserLog+v).slice(-640));
  port=await until(async()=>{
    assert.equal(chrome.exitCode??chrome.signalCode,null,'Chrome '+browserLog);
    return (await readFile(join(profile,'DevToolsActivePort'),'utf8').catch(()=>'')).split('\n')[0];
  },'Chrome headless');
}
async function page(width=1350,height=845){
  const tab=await (await fetch('http://127.0.0.1:'+port+'/json/new?about:blank',{method:'PUT'})).json();
  const socket=new WebSocket(tab.webSocketDebuggerUrl);sockets.push(socket);
  await new Promise((ok,no)=>{socket.onopen=ok;socket.onerror=no;});
  const pending=new Map();
  let n=0;
  const send=(method,params={})=>new Promise((ok,no)=>{
    const id=++n;
    const timeout=setTimeout(()=>no(Error('Timeout '+method)),17000);
    timeout.unref();
    pending.set(id,result=>{
      clearTimeout(timeout);pending.delete(id);
      if(result.error)no(Error(result.error.message));
      else ok(result.result);
    });
    socket.send(JSON.stringify({method,id,params}));
  });
  socket.onmessage=e=>{
    const m=JSON.parse(e.data);
    if(m.id)pending.get(m.id)?.(m);
    else if(m.method==='Page.javascriptDialogOpening') {
      console.log('browser confirmation',m.params.type);
      send('Page.handleJavaScriptDialog',{accept:true}).catch(()=>{});
    }
    else if(m.method==='Runtime.exceptionThrown')problems.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);
    else if(m.method==='Fetch.requestPaused'){
      const {requestId,request}=m.params;
      const url=new URL(request.url);
      const allowed=url.hostname==='127.0.0.1'&&(request.method==='GET'||!/^\/api\/(generate|generation\/jobs|tasks|providers\/.*(test|save))/.test(url.pathname));
      if(!allowed&&url.hostname==='127.0.0.1')problems.push('provider route '+url.pathname);
      send(allowed?'Fetch.continueRequest':'Fetch.failRequest',allowed?{requestId}:{requestId,errorReason:'BlockedByClient'}).catch(()=>{});
    }
  };
  await send('Runtime.enable');await send('Page.enable');
  await send('Fetch.enable',{patterns:[{urlPattern:'http://*'},{urlPattern:'https://*'}]});
  await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<700});
  const run=async(expression)=>{
    const result=await send('Runtime.evaluate',{expression,userGesture:true,awaitPromise:true,returnByValue:true});
    if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description||result.exceptionDetails.text);
    return result.result.value;
  };
  const wait=(e,timeout)=>until(()=>run('Boolean('+e+')'),e,timeout);
  const go=async url=>{
    await send('Page.navigate',{url});
    await wait('location.href!=="about:blank"&&document.readyState==="complete"');
  };
  const snap=async name=>{
    if(!snapshots)return;
    const {data}=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
    await writeFile(join(snapshots,name+'.png'),Buffer.from(data,'base64'));
  };
  const click=async s=>{
    const q='document.querySelector('+JSON.stringify(s)+')';
    await wait(q+' && !'+q+'.matches(":disabled") && '+q+'.getClientRects().length');
    await run(q+'.click()');await tick(100);
  };
  return {run,go,snap,click,wait,send};
}
const test=id=>'[data-testid="'+id+'"]';
const click=id=>host.click(test(id));
const find=id=>'document.querySelector('+JSON.stringify(test(id))+')';
const see=id=>host.wait(find(id));
const choose=async(id,value)=>{
  await see(id);
  await host.run('(()=>{const s='+find(id)+';s.value='+JSON.stringify(value)+';s.dispatchEvent(new Event("change",{bubbles:true}));})()');
  await tick(120);
};
async function editor(){
  await host.go(origin+'/#workspace=Studio');
  await host.wait('document.querySelector(\'[data-workspace="Production"]:not([hidden])\')');
  await host.run('location.hash="#workspace=Video%20Editor"');
  await see('timeline-primary-toolbar');
  if(!await host.run('!!'+find('connect-camera'))){
    await host.click('.ed-mode button:nth-child(2)');
  }
  await host.snap('shooting');
  await click('connect-camera');
  await see('camera-desk');
}
async function expectTake(n,source,withCue=false,frame=0){
  await host.wait('document.querySelectorAll(\'[data-testid="camera-take"]\').length==='+n+' && '+find('camera-saved'),23000);
  await host.wait(find('camera-playback')+'?.videoWidth>0');
  const data=await library();
  const all=data.assets.filter(a=>a.cameraTake);
  assert.equal(all.length,n);
  const item=all[0];
  assert.equal(item.cameraTake.source,source);
  assert.equal(item.cameraTake.anchorFrame,frame);
  assert.equal(item.cameraTake.cueId,withCue?'guide':undefined);
  assert.ok((data.studio.sequence.binAssetIds??data.assets.map(a=>a.id)).includes(item.id));
  assert.ok(item.metadata.duration>0);
  console.log('take',n,source,item.metadata.duration,item.metadata.width,item.metadata.height,'audio',item.cameraTake.audio,'cue',!!item.cameraTake.cueId);
  return item;
}

async function numberField(id,value){
  await host.run('(()=>{const s='+find(id)+';s.focus();Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(s,"'+value+'");s.dispatchEvent(new Event("input",{bubbles:true}));})()');
  await tick(65);await host.run(find(id)+'.blur()');await tick(100);
}

async function background(){
  const priorAudio=(await library()).studio.sequence.audio;
  await click('camera-hybrid');
  await phone.run('window.origFetch=window.fetch.bind(window);window.fetch=async(u,o)=>{if(u==="/original/chunk")await new Promise(resolve=>setTimeout(resolve,4800));return window.origFetch(u,o)};true');
  await click('camera-record');await host.wait(find('camera-signal')+'?.textContent.includes("REC")');
  await tick(2850);await click('camera-record');
  const proxy=await expectTake(1,'phone');
  await host.wait(find('camera-transfer')+'?.dataset.phase==="uploading"');
  await click('camera-use-original');
  await host.wait('!'+find('camera-desk'));
  const clip=(await library()).studio.sequence.clips[0];
  assert.equal(clip.assetId,proxy.id);
  await phone.wait('document.querySelector("#transfer-note").textContent.match(/verified|ครบแล้ว/)',43000);
  await host.click('.ed-mode button:nth-child(2)');await click('connect-camera');
  await click('camera-take');
  await host.wait(find('camera-match-panel'),14000);
  const info=(await library()).assets.find(a=>a.id===proxy.id);
  assert.equal(info.cameraTake.master.checks.length,3);
  await click('camera-master');
  await click('camera-confirm-master');await host.snap('conform');
  await click('camera-conform');await host.wait('!'+find('camera-desk'));
  const swap=(await library()).studio.sequence;
  assert.deepEqual(swap.audio,priorAudio);assert.equal(swap.clips.length,1);
  assert.equal(swap.clips[0].assetId,info.cameraTake.master.assetId);
  assert.equal(swap.clips[0].id,clip.id);assert.equal(swap.clips[0].offset,clip.offset);
  assert.ok(Math.abs((swap.clips[0].end-swap.clips[0].start)-(clip.end-clip.start))<1e-6);
  console.log('Background transfer while editing, same cut and no guide',JSON.stringify(info.cameraTake.master.checks));
}
async function hybrid(firstOrigin){
  await click('camera-hybrid');
  await choose('camera-cue','guide');
  await numberField('camera-cue-zero',2);
  await numberField('camera-cue-range',1);
  await host.click('.cd-console [role="switch"]');
  await click('camera-practice');await tick(1350);
  assert.ok(await host.run(find('camera-record')+'.disabled'));
  await host.snap('rehearsal');
  await click('camera-practice');
  await numberField('camera-cue-range',4);
  await choose('camera-count-in','3');
  await click('camera-record');await see('camera-countdown');
  await phone.wait('document.querySelector("#status").textContent.match(/Count in|นับเข้า/)');
  assert.equal(await phone.run('!!capturing'),false);
  await click('camera-record');await tick(600);
  assert.equal((await library()).assets.filter(a=>a.cameraTake).length,0);
  await phone.click('#record');await see('camera-countdown');await host.snap('count-in');
  await host.wait(find('camera-signal')+'?.textContent.includes("REC")');
  await phone.wait('capturing?.rec.state==="recording"');
  await tick(600);
  // Lose the preview and the HTTP connection mid-take. The sender keeps
  // the same physical media stream recording and can stop without the Mac.
  const network=offline=>phone.send('Network.emulateNetworkConditions',{offline,latency:0,downloadThroughput:-1,uploadThroughput:-1});
  await phone.send('Network.enable');await network(true);
  await phone.run('control.close();peer.close();true');await tick(1650);
  assert.equal(await phone.run('capturing?.rec.state'),'recording');
  await phone.snap('phone-offline');
  await phone.click('#record');
  await phone.wait('waiting.size===1&&!capturing');
  const digest=await phone.run('(async()=>hexBytes(await crypto.subtle.digest("SHA-256",backup().bytes)))()');
  const pending=await phone.run('(async()=> (await archive("list")).length)()');
  assert.equal(pending,1);
  const proxy=await expectTake(1,'phone',true,48);
  assert.ok(proxy.cameraTake.interrupted);
  assert.equal(proxy.cameraTake.cueStart,2);
  await host.snap('proxy');
  // The Mac writes the first chunk but its acknowledgement is lost.
  await phone.run('window.origFetch=window.fetch.bind(window);window.fetch=async(u,o)=>{if(window.breakUpload&&String(u).startsWith("/original/"))throw Error("Offline");const res=await window.origFetch(u,o);if(u==="/original/chunk"){window.breakUpload=true;throw Error("Dropped reply");}return res};true');
  await network(false);
  await phone.wait('window.breakUpload===true',21000);
  const progress=await until(async()=>{
    const status=await host.run(find('camera-transfer')+'?.dataset.phase');
    return status==='uploading';
  },'First chunk');
  assert(progress);
  await phone.snap('queued');
  await click('camera-return');
  await click('camera-unpair');await tick(300);
  await phone.send('Page.navigate',{url:'about:blank'});
  if(competingCamera?.listening)await new Promise(resolve=>competingCamera.close(resolve));
  competingCamera=createServer(socket=>socket.destroy());
  competingCamera.listen(Number(new URL(firstOrigin).port),'127.0.0.1');
  await once(competingCamera,'listening');
  await click('camera-pair');
  await host.wait(find('camera-desk')+'.innerText.match(/Camera port busy|พอร์ตกล้องไม่ว่าง/)');
  assert.equal(await host.run('!!'+find('camera-local-link')),false);
  await new Promise(resolve=>competingCamera.close(resolve));
  await click('camera-pair');await see('camera-local-link');
  const url=await host.run(find('camera-local-link')+'.textContent');
  assert.equal(new URL(url).origin,firstOrigin,'Re-pair must keep the origin containing the offline take');
  console.log('Competing listener, busy warning and stable phone origin after re-pair passed.');
  await phone.go(url);await see('camera-match');
  await click('camera-approve');
  await host.wait(find('camera-transfer')+'?.dataset.phase==="received"',60000);
  await phone.wait('!waiting.size&&document.querySelector("#transfer-note").textContent.match(/verified|ครบแล้ว/)');
  await host.wait(find('camera-take')+'?.textContent.match(/Original|ต้นฉบับ/)');
  const result=await library();
  assert.equal(result.assets.filter(a=>a.cameraTake).length,1);
  const take=result.assets.find(a=>a.id===proxy.id).cameraTake;
  assert.equal(take.master.digest,digest);
  assert.equal(take.master.matched,false);
  const master=result.assets.find(a=>a.id===take.master.assetId);
  assert.ok(master.metadata.duration>proxy.metadata.duration);
  assert.equal(createHash('sha256').update(await readFile(join(dir,'library',master.url.split('/').at(-1)))).digest('hex'),digest);
  assert.equal(await phone.run('(async()=> (await archive("list")).length)()'),0);
  console.log('Hybrid resumed after preview loss, offline stop, missing chunk receipt and page reload. Original verified.',master.metadata.duration,master.metadata.bytes);
  await click('camera-take');await see('camera-match-panel');
  await click('camera-master');await click('camera-fit');
  await host.wait(find('camera-playback')+'?.videoWidth>0');
  await numberField('camera-in',2);await numberField('camera-out',24);await click('camera-later');
  await host.click('.cd-review-controls [role="switch"]');
  assert.equal(await host.run(find('camera-use-original')+'.matches(":disabled")'),true);
  await click('camera-confirm-master');
  await click('camera-favorite');
  await host.wait(find('camera-favorite')+'?.getAttribute("aria-pressed")==="true"');
  await host.wait('document.querySelectorAll(".cd-review-controls canvas").length===2');
  await host.snap('review-master');
  await click('camera-use-original');
  await host.wait('!'+find('camera-desk'));
  const final=await library(),q=final.studio.sequence;
  assert.equal(q.clips[0].assetId,master.id);
  assert.equal(Math.round(q.clips[0].offset*24),51);
  assert.equal(Math.round(q.clips[0].start*24),take.master.leadFrames+2);
  assert.equal(q.clips[0].volume,0);assert.equal(q.audio.length,1);
  assert.equal(q.audio[0].offset,0);assert.equal(q.trackStates.A1.locked,true);
  assert.equal(final.assets.find(a=>a.id===proxy.id).cameraTake.edit.favorite,true);
  console.log('Rehearsal, count cancellation, trim, offset, waveform pair, lock guide, favorite and muted camera passed.');
}

async function main(){
  await fixture();await launch();
  host=await page();
  const thai=process.env.CAMERA_THAI==='1';
  if(thai)await host.send('Page.addScriptToEvaluateOnNewDocument',{source:"if(location.hostname==='127.0.0.1')localStorage.setItem('kie_interface_language','th')"});
  await editor();
  if(process.argv.includes('--production')){
    const {production}=await import('./check-hybrid-ui.mjs');
    return production({host,click,find,see,choose,numberField,until,tick,library,editor,origin,dir});
  }
  if(thai)assert.match(await host.run(find('camera-desk')+'.innerText'),/เชื่อมต่อกล้อง/);
  await host.snap('camera');
  if(process.env.CAMERA_EMPTY==='1'){
    assert.equal(await host.run(find('camera-cue')+'.options.length'),1);
    await click('camera-enable');
    await host.wait(find('camera-signal')+'?.textContent.includes("LIVE")');
    await click('camera-record');await host.wait(find('camera-signal')+'?.textContent.includes("REC")');
    await tick(1900);await click('camera-record');
    const first=await expectTake(1,'camera');
    assert.equal((await library()).studio.sequence.clips.length,0);
    await click('camera-use-original');
    await host.wait('document.querySelector(\'[data-editor="editing"]\') && !'+find('camera-desk'));
    const studio=(await library()).studio;
    assert.equal(studio.sequence.clips[0].assetId,first.id);
    assert.equal(studio.sequence.audio.length,0);
    assert.equal(studio.sequence.clips[0].volume,1);
    console.log('First run without a saved studio, audio track or model selection passed');
    return;
  }
  await host.send('Emulation.setDeviceMetricsOverride',{width:1076,height:681,deviceScaleFactor:1,mobile:false});
  await tick(180);await host.snap('compact');
  await host.send('Emulation.setDeviceMetricsOverride',{width:1350,height:845,deviceScaleFactor:1,mobile:false});
  const interrupted=process.env.CAMERA_HYBRID==='1'||process.argv.includes('--hybrid');
  if(interrupted){
    // A second Studio instance owns the normal port on the first scan
    // but quits before the sender reconnects.
    competingCamera=createServer(socket=>socket.destroy());
    competingCamera.listen(48367,'127.0.0.1');
    await once(competingCamera,'listening').catch(e=>{if(e.code!=='EADDRINUSE')throw e;});
  }
  await click('camera-mode-phone');await choose('camera-network','127.0.0.1');await click('camera-pair');
  await see('camera-local-link');await host.snap('pair');
  const alignment=await host.run('(()=>{const box='+find('camera-desk')+';return [box.clientWidth,box.scrollWidth,box.clientHeight,box.scrollHeight]})()');
  assert.ok(alignment[1]<=alignment[0]+1&&alignment[3]<=alignment[2]+1,'Camera desk overflow '+alignment.join(','));
  const url=await host.run(find('camera-local-link')+'.textContent');
  assert.match(url,/^http:\/\/127\.0\.0\.1:\d+\/#/);
  phone=await page(390,844);
  await phone.go(url);await see('camera-match');
  assert.equal(await host.run(find('camera-match')+'.textContent'),await phone.run('document.querySelector("#match").textContent'));
  await host.snap('approve');await phone.snap('phone-approve');
  await click('camera-approve');await phone.wait('document.querySelector("#setup").getClientRects().length');
  console.log('paired');
  await phone.run('window.originalOpen=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException("Test","NotAllowedError")};true');
  await phone.click('#start');await host.wait('/denied|ไม่ได้อนุญาต/.test('+find('camera-phone-status')+'?.textContent)');
  console.log('phone denial');
  await phone.run('navigator.mediaDevices.getUserMedia=window.originalOpen;true');
  await phone.click('#start');
  await host.send('Page.bringToFront');
  await host.wait(find('camera-signal')+'?.textContent.includes("LIVE")');
  await host.snap('live');await phone.snap('phone');
  if(process.argv.includes('--background'))return background();
  if(interrupted)return hybrid(new URL(url).origin);
  await phone.click('#record');
  await host.wait(find('camera-signal')+'?.textContent.includes("REC")');
  await tick(2650);await host.snap('record');await phone.snap('phone-record');
  await click('camera-record');
  const first=await expectTake(1,'phone');
  assert.ok(first.cameraTake.audio);
  await host.snap('review');
  assert.equal((await library()).studio.sequence.clips.length,0);
  await click('camera-return');await click('camera-limit-45');await choose('camera-cue','guide');
  await host.run('window.NativeAudio=window.Audio;window.Audio=function(url){window.playingGuide=new window.NativeAudio(url);return window.playingGuide};true');
  await click('camera-record');await phone.wait('document.querySelector("#record").dataset.command==="stop"');
  await host.wait('window.playingGuide?.currentTime>0.05&&!window.playingGuide.paused');
  await tick(2200);
  await phone.click('#record');
  const second=await expectTake(2,'phone',true);
  assert.equal(second.cameraTake.cueStart,0);
  assert.equal(await host.run('window.playingGuide.paused'),true);
  assert.equal(second.cameraTake.limit,45);
  await host.snap('review-guide');
  await click('camera-use-original');
  await host.wait('document.querySelector(\'[data-editor="editing"]\') && !'+find('camera-desk'));
  await host.snap('placed');
  const seq=(await library()).studio.sequence;
  assert.equal(seq.clips.length,1);assert.equal(seq.clips[0].assetId,second.id);
  assert.equal(seq.clips[0].volume,0);
  assert.equal(seq.audio[0].id,'guide');
  console.log('placed at cue');

  // Reopen the production state, then capture in the existing sequence.
  await tick(1200);
  await host.send('Page.navigate',{url:'about:blank'});await host.wait('location.href==="about:blank"');
  await editor();
  await host.wait('document.querySelectorAll(\'[data-testid="camera-take"]\').length===2');
  await click('camera-take');
  await host.wait(find('camera-playback')+'?.videoWidth>0');
  assert.ok(await host.run(find('camera-use-original')+'.disabled'));
  await click('camera-return');
  await host.run('window.testOpen=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException("Test","NotAllowedError")};true');
  await click('camera-enable');await see('camera-error');
  assert.ok(await host.run(find('camera-record')+'.disabled'));
  await host.run('navigator.mediaDevices.getUserMedia=window.testOpen;true');
  await host.snap('denied');
  await host.click('.camera-desk [role="switch"]');await click('camera-enable');
  await host.wait(find('camera-signal')+'?.textContent.includes("LIVE")');
  await host.run('window.savedFetch=window.fetch.bind(window);window.fetch=async (u,init)=>{const res=await window.savedFetch(u,init); if(String(u).endsWith("/camera-takes")&&res.ok){window.fetch=window.savedFetch;throw Error("Simulated lost receipt");}return res};true');
  await click('camera-record');
  await host.wait(find('camera-signal')+'?.textContent.includes("REC")');
  await tick(1800);
  await host.run(find('camera-record')+'.click();'+find('camera-record')+'.click()');
  await see('camera-retry');
  assert.equal((await library()).assets.filter(a=>a.cameraTake).length,3);
  await click('camera-retry');
  const third=await expectTake(3,'camera');
  assert.equal(third.cameraTake.audio,false);
  assert.ok(!third.cameraTake.interrupted);
  await click('camera-use-original');
  await host.wait('document.querySelector(\'[data-editor="editing"]\') && !'+find('camera-desk'));
  const edit=(await library()).studio.sequence;
  assert.equal(edit.clips[0].assetId,second.id);
  assert.equal(edit.overlays[0].assetId,third.id);
  assert.equal(edit.overlays[0].offset,0);
  console.log('app reload, camera denied, mic off, stop twice, lost response retry and non-destructive alternate');

  await host.click('.ed-mode button:nth-child(2)');
  await host.run('(()=>{const s=document.querySelector(\'[data-ui-role="timeline-playhead"]\');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(s,"4");s.dispatchEvent(new Event("input",{bubbles:true}));})()');
  await tick(200);
  await click('connect-camera');await click('camera-mode-import');
  assert.match(await host.run(find('camera-anchor')+'.textContent'),/04:00/);
  const attach=async(bad=false)=>{
    await host.run('(async()=>{const input='+find('camera-import')+';const dt=new DataTransfer();dt.items.add(new File(['+
      (bad?'"invalid bytes"':'await (await fetch("/library/test.mp4")).blob()')+'],"Location 01.mp4",{type:"video/mp4"}));input.files=dt.files;input.dispatchEvent(new Event("change",{bubbles:true}));})()');
  };
  await attach(true);await see('camera-error');
  assert.equal((await library()).assets.filter(a=>a.cameraTake).length,3);
  await attach();const fourth=await expectTake(4,'import',false,96);
  const raw=await readFile(join(dir,'library/test.mp4'));
  assert.deepEqual(Buffer.from(await (await fetch(origin+fourth.url)).arrayBuffer()),raw);
  await click('camera-use-location');await host.wait('!'+find('camera-desk'));
  const q=(await library()).studio.sequence;
  const region=q.shooting.tracks.find(t=>t.role==='Location').regions[0];
  assert.equal(region.inFrame,96);assert.equal(region.assetIds[0],fourth.id);
  console.log('malformed file rejected, master preserved, location at frame 96');
  await click('connect-camera');await click('camera-mode-phone');
  await choose('camera-network','127.0.0.1');await click('camera-pair');
  await see('camera-local-link');
  const url2=await host.run(find('camera-local-link')+'.textContent');
  phone=await page(390,844);await phone.go(url2);
  await see('camera-match');await click('camera-approve');await phone.click('#mic');await phone.click('#start');
  await host.wait(find('camera-signal')+'?.textContent.includes("LIVE")');
  await phone.click('#record');await host.wait(find('camera-signal')+'?.textContent.includes("REC")');
  await tick(1900);await phone.click('#leave');
  const anchor=await host.run(find('camera-anchor')+'.textContent');
  assert.match(anchor,/04:00/);
  const lost=await expectTake(5,'phone',false,96);
  assert.equal(lost.cameraTake.audio,false);assert.equal(lost.cameraTake.interrupted,true);
  assert.ok(await host.run(find('camera-use-original')+'.matches(":disabled")'));
  await host.snap('interrupted');
  await click('camera-reviewed');
  assert.ok(await host.run('!'+find('camera-use-original')+'.matches(":disabled")'));
  await click('camera-close');
  console.log('disconnected while recording, partial video preserved, explicit review before use');
  const path=origin+'/api/projects/default/camera-takes';
  const post=(slate,props={})=>fetch(path,{method:'POST',
    headers:{'Content-Type':'video/mp4','X-MediaKie-Camera':'1','X-Camera-Slate':encodeURIComponent(JSON.stringify(slate)),...props},body:raw});
  const slate={...fourth.cameraTake,id:randomUUID(),anchorFrame:100};
  assert.equal((await post(slate,{'X-MediaKie-Camera':''})).status,403);
  assert.equal((await post(slate,{'Origin':'https://example.invalid'})).status,403);
  assert.equal((await post(slate,{'Content-Type':'text/plain'})).status,415);
  assert.equal((await post({...slate,anchorFrame:-10})).status,400);
  assert.equal((await post({...slate,sequenceId:'missing'})).status,409);
  assert.equal((await post({...slate,fps:29.97})).status,409);
  const before=await library();
  const both=await Promise.all([post(slate),post(slate)]);
  assert.ok(both.every(r=>r.status===200));
  const after=await library();
  assert.equal(after.assets.filter(a=>a.cameraTake?.id===slate.id).length,1);
  assert.equal(after.revision,before.revision+1);
  assert.equal((await post({...slate,anchorFrame:250})).status,409);
  assert.equal((await post({...slate,source:'camera'})).status,409);
  assert.equal((await library()).revision,after.revision);
  console.log('origin, permission, wrong scene, stale FPS, simultaneous duplicate request and conflicting ID');
  if(process.env.CAMERA_LONG==='1')for(const limit of [30,45]){
    await click('connect-camera');await click('camera-limit-'+limit);await click('camera-enable');
    await host.wait(find('camera-signal')+'?.textContent.includes("LIVE")');
    await click('camera-record');
    await host.wait(find('camera-signal')+'?.textContent.includes("REC")');
    await host.wait(find('camera-saved'),limit*1000+35000);
    const item=(await library()).assets.find(a=>a.cameraTake);
    assert.equal(item.cameraTake.limit,limit);
    assert.ok(item.metadata.duration>=limit-1&&item.metadata.duration<=limit+0.1,'limit '+limit+' actual '+item.metadata.duration);
    assert.ok(!item.cameraTake.interrupted);
    await click('camera-close');
    console.log('timed take',limit,'container duration',item.metadata.duration);
  }

}

// Optional sender for the separate WKWebView smoke test. Accept only the
// disposable loopback page produced by the local test host.
async function sendToMac(){
  const url=process.env.MK_CAMERA_TEST_URL;
  assert.match(url,/^http:\/\/127\.0\.0\.1:\d{2,5}\/#[-_a-z0-9]{43}$/i);
  await launch();
  phone=await page(390,844);
  await phone.go(url);
  await phone.click('#start');
  await phone.click('#record');
  await phone.wait('document.querySelector("#record").dataset.command==="stop"');
  await tick(2400);await phone.click('#record');
  await phone.wait('document.querySelector("#transfer-note").textContent.includes("verified")',35000);
  await phone.click('#leave');
}
try{
  if(process.argv.includes('--send-to-mac'))await sendToMac();
  else await main();
  assert.deepEqual(problems,[]);
  console.log('Camera UI checks passed. No real camera, provider or project.');
}catch(e){
  console.error('web issues',problems.slice(0,3));
  console.error(serverLog);
  if(host)console.error('feed',await host.run('(()=>{const v='+find('camera-live')+';return v&&[v.currentTime,v.videoWidth,v.readyState,v.paused,v.getVideoPlaybackQuality().totalVideoFrames,v.srcObject?.getTracks().map(t=>[t.kind,t.muted,t.readyState])]})()').catch(()=>null));
  for(const [p,name] of [[host,'host'],[phone,'phone']]){
    if(!p)continue;
    console.error(name,await p.run('document.body.innerText.slice(-1050)').catch(()=>'?'));
    await p.snap(name+'-failure').catch(()=>{});
  }
  throw e;
}finally{
  if(competingCamera?.listening)competingCamera.close();
  for(const ws of sockets)ws.close();
  for(const proc of [chrome,server]){
    if(proc&&proc.exitCode===null&&proc.signalCode===null){
      proc.kill('SIGTERM');await Promise.race([once(proc,'exit'),tick(2000)]);
      if(proc.exitCode===null&&proc.signalCode===null)proc.kill('SIGKILL');
    }
  }
  await rm(root,{recursive:true,force:true,maxRetries:4,retryDelay:150});
}
