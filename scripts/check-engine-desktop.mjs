// Fresh desktop launches using only a temporary workspace and its nonce.
import {spawn,execFile} from 'node:child_process';
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {promisify} from 'node:util';
import {once} from 'node:events';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {driver} from './check-agent-window-ui.mjs';
import {approveEngine,checkSceneDesktop,checkCinemaUI} from './check-scene-desktop.mjs';
import {hybridTimeline} from './check-engine-hybrid.mjs';
import {checkEngineArchive} from './check-engine-archive.mjs';
import {copyFixtureTree} from './engine-test-copy.mjs';
const full=process.argv.includes('--compiler');
const reportDir=process.argv.includes('--report')?resolve('build/ProductionEngines/inspections',full?'desktop':'desktop-basic'):'';
const exec=promisify(execFile);
const t=id=>'[data-testid="'+id+'"]';
const el=id=>'document.querySelector('+JSON.stringify(t(id))+')';
// Check the pinned tools before using either the development server
// (--bundled-tools) or the complete signed runtime (--packaged).
async function bundledTools(){
  const {bundledEngineTools}=await import('../providers/engine-tool-pins.ts');
  const bundle=resolve(process.env.MK_ENGINE_APP||'src-tauri/target/release/bundle/macos/Kai Media Studio.app');
  const tools=join(bundle,'Contents/Resources/runtime');
  if(process.argv.includes('--packaged')){
    await exec('codesign',['--verify','--deep','--strict',bundle]);
    const {version}=JSON.parse(await fs.readFile('package.json','utf8'));
    const plist=join(bundle,'Contents/Info.plist');
    for(const key of ['CFBundleShortVersionString','CFBundleVersion']){
      const {stdout}=await exec('plutil',['-extract',key,'raw',plist]);
      assert.equal(stdout.trim(),version,key);
    }
    console.log('Testing signed application runtime',version,bundle);
  }
  for(const [name,expected] of Object.entries(bundledEngineTools)){
    const hash=createHash('sha256');
    for await(const chunk of createReadStream(join(tools,name)))hash.update(chunk);
    assert.equal(hash.digest('hex'),expected,'Unexpected bundled executable: '+name);
  }
  return tools;
}
export async function start(root,fn,fixture,runtime){
  const port=42200+Math.floor(Math.random()*1500),host='http://127.0.0.1:'+port;
  const tools=runtime??(process.argv.includes('--bundled-tools')?await bundledTools():undefined);
  const executable=tools?join(tools,'node'):process.execPath;
  const child=spawn(executable,[...(fixture?['--require',fixture]:[]),join(runtime??root,'server.cjs')],{cwd:root,stdio:['pipe','pipe','pipe'],env:{
    NODE_ENV:'production',MEDIAKIE_DESKTOP:'1',PORT:String(port),HOST:'127.0.0.1',
    ...(!runtime&&{NODE_PATH:resolve('node_modules')}),
    ...(tools?{PATH:'/usr/bin:/bin',FFMPEG_PATH:join(tools,'ffmpeg'),FFPROBE_PATH:join(tools,'ffprobe')}:
      {PATH:process.env.PATH}),
    TMPDIR:root,HOME:root,USERPROFILE:root,
  }});
  let errors='';
  try{
    child.stderr.on('data',b=>{errors=(errors+b).slice(-800);});
    const nonce=await new Promise((ok,no)=>{
      const timeout=setTimeout(()=>no(Error('Desktop launch timed out. '+errors)),15000);
      child.stdout.on('data',b=>{const m=/MK_READY ([a-f0-9]{64})/.exec(String(b));if(m){clearTimeout(timeout);ok(m[1]);}});
      child.once('exit',()=>{clearTimeout(timeout);no(Error('Desktop launch failed. '+errors));});
    });
    const launch=host+'/launch/'+nonce;
    await fn({host,launch,crash:async()=>{
      // Only the test server we just spawned, with a completed, unsaved
      // review. The renderer and its child group have already exited.
      const exited=once(child,'exit');
      assert.ok(child.kill('SIGKILL'));
      assert.equal((await exited)[1],'SIGKILL');
    }});
  }catch(e){console.error(errors);throw e;}
  finally{
    if(child.exitCode===null&&child.signalCode===null){
      const ended=once(child,'exit');child.stdin.end();assert.equal((await ended)[0],0);
    }
  }
}
function client(host,cookie){
  const request=async(url,options={})=>{
    const res=await fetch(host+url,{...options,headers:{cookie:'mk_desktop='+cookie,...options.headers}});
    if(!res.ok)throw Error(url+' '+res.status+' '+(await res.text()).slice(0,200));
    return res;
  };
  const base='/api/projects/default',read=async()=>await (await request(base+'/production')).json();
  return {request,read,base};
}
async function project(host,cookie,root){
  const {request,read,base}=client(host,cookie);
  const path=join(root,'live.mp4');
  await exec('ffmpeg',['-v','error','-f','lavfi','-i','testsrc2=size=640x360:rate=30000/1001:duration=2.002',
    '-c:v','libx264','-pix_fmt','yuv420p',path]);
  const file=await request(base+'/assets/import',{method:'POST',body:await fs.readFile(path),
    headers:{'Content-Type':'video/mp4','x-file-name':'Live.mp4','x-library-revision':String((await read()).revision)}});
  const {assets,revision}=await file.json();
  const sequence={fps:29.97,ratio:'16:9',resolution:'720p',audio:[],clips:[{id:'base',assetId:assets[0].id,start:0,end:2.002,volume:1}]};
  await request(base+'/studio',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision,
    studio:{brief:'',look:'',scenes:[],shots:[],defaultReferenceAssetIds:[],sequence}})});
  return {read,request};
}
async function importModel(request,read){
  const {testGlb}=await import('./engine-test-model.ts');
  const root='/api/projects/default/pool',revision=(await read()).revision;
  const staged=await (await request(root+'/stage',{method:'POST',body:testGlb(),
    headers:{'Content-Type':'model/gltf-binary','x-file-name':'Independent.glb'}})).json();
  const result=await (await request(root+'/import',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({revision,items:[{token:staged.token}]})})).json();
  assert.equal(result.added,1);
  assert.ok((await read()).assets.some(a=>a.name==='Independent.glb'&&a.contentDigest===staged.contentDigest));
}
async function interruptedPreview({host,launch,crash},root){
  const res=await fetch(launch,{redirect:'manual'});assert.equal(res.status,303);
  const cookie=res.headers.get('set-cookie').match(/mk_desktop=([a-f0-9]+)/)[1];
  const {request,read,base}=client(host,cookie);
  const headers={'Content-Type':'application/json','X-MediaKie-Workshop':'1'};
  const api=base+'/production/motion-render';
  const {stamp}=await (await request(api+'/status',{headers})).json();
  const library=await read();
  const {id,revision,rowId}=library.assets.find(a=>a.motionRender).motionRender;
  const body={projectId:'default',revision:library.revision,stamp,intent:{id,revision,rowId,profile:'preview'}};
  let job=await (await request(api+'/jobs',{method:'POST',headers,body:JSON.stringify(body)})).json();
  const url=api+'/jobs/'+job.id;
  for(let n=0;n<300&&job.stage==='working';n++){
    await new Promise(r=>setTimeout(r,200));
    job=await (await request(url,{headers})).json();
  }
  assert.equal(job.stage,'ready',job.detail);
  assert.ok((await (await request(url+'/preview',{headers})).arrayBuffer()).byteLength>500);
  assert.deepEqual(await read(),library);
  const scratch=join(root,'.render-scratch');
  const owned=(await fs.readdir(scratch)).find(s=>/^session-[a-f0-9-]{36}$/.test(s));
  const session=join(scratch,owned),marker=join(scratch,'unrelated.txt');
  await fs.writeFile(marker,'keep',{flag:'wx'});
  await crash();
  assert.ok((await fs.readdir(session)).some(s=>s.startsWith('mk-engine-')));
  return {library,url,session,marker};
}
async function withoutEngines({host,launch},interrupted){
  const res=await fetch(launch,{redirect:'manual'});assert.equal(res.status,303);
  const cookie=res.headers.get('set-cookie').match(/mk_desktop=([a-f0-9]+)/)[1];
  const {request,read,base}=client(host,cookie);
  const original=await read(),url='/api/desktop/production-engines';
  const headers={'Content-Type':'application/json','X-MediaKie-Workshop':'1'};
  assert.deepEqual(original,interrupted.library);
  await assert.rejects(fs.lstat(interrupted.session),{code:'ENOENT'});
  assert.equal(await fs.readFile(interrupted.marker,'utf8'),'keep');
  const stale=await fetch(host+interrupted.url+'/save',{method:'POST',
    headers:{...headers,cookie:'mk_desktop='+cookie},body:JSON.stringify({revision:original.revision})});
  assert.equal(stale.status,404);
  assert.deepEqual(await read(),original);
  console.log('PASS recovery after a crash at review, stale save refused, owned scratch reclaimed and unrelated data retained.');
  const settings=async()=>await (await request(url,{headers})).json();
  const report=await settings();
  assert.ok(report.mediaBytes>=report.renderBytes&&report.renderBytes>0);
  assert.equal(report.sources,original.sceneSources.length+original.motionSources.length);
  for(const {id,installed} of report.items)if(installed){
    for(const action of ['disable','remove']){
      const item=(await settings()).items.find(item=>item.id===id);
      await request(url,{method:'POST',headers,body:JSON.stringify({action,id,review:item.review,confirm:true})});
    }
  }
  const cleared=await settings();
  assert.ok(!cleared.installedBytes&&!cleared.toolchainBytes&&!cleared.items.some(p=>p.ready));
  assert.deepEqual(await read(),original);
  const bytes=Buffer.from(await (await request(base+'/export')).arrayBuffer());
  await checkEngineArchive(request,bytes);
  const restored=await (await request('/api/project-archives/import?mode=new',{
    method:'POST',headers:{'Content-Type':'application/zip'},body:bytes})).json();
  assert.notEqual(restored.project.id,'default');
  const copy=await (await request('/api/projects/'+restored.project.id+'/production')).json();
  assert.deepEqual(copy.motionSources,original.motionSources);
  assert.deepEqual(copy.sceneSources,original.sceneSources);
  assert.deepEqual(copy.studio.sequence,original.studio.sequence);
  for(const a of copy.assets.filter(a=>a.motionRender||a.sceneRender)){
    assert.ok(a.url.startsWith('/projects/'+restored.project.id+'/library/'));
    assert.equal((await (await request(a.url)).arrayBuffer()).byteLength,a.metadata.bytes);
  }
  assert.deepEqual(await read(),original);
  if(reportDir){
    await fs.writeFile(join(reportDir,'fixture-project.zip'),bytes);
    if(full){
      const model=copy.assets.find(a=>a.sceneModel&&copy.sceneSources.some(s=>s.spec.preset==='camera'&&
        s.id===a.sceneRender?.source.id&&s.revision===a.sceneRender?.source.revision));
      assert.ok(model);
      const glb=Buffer.from(await (await request(model.url)).arrayBuffer());
      await fs.writeFile(join(reportDir,'camera.glb'),glb);
    }
  }
  console.log('PASS disable and remove all optional engines, portable ZIP export/import, verified media and original project unchanged.');
}
async function motionUI(api,read,request){
  const {until,click,set,run,snap}=driver(api);
  const before=await read();
  await click('.production-bar button[aria-label="Open settings"]');
  await click('button[aria-label="Storage & Paths"]');
  await click(t('engine-manager')+' summary');
  if(full){
    await click(t('hyperframes-restore'));
    const review=await run(el('engine-confirm')+'.parentElement.parentElement.innerText');
    assert.ok(review.includes('0.10.82')&&review.includes('c33c7663e323d5d7'));
    await run(el('engine-confirm')+'.scrollIntoView({block:"center"})');
    await snap('restore-review');
    await run(el('engine-confirm')+'.previousElementSibling.click()');
    await until('!'+el('engine-confirm'));
    assert.ok(await run('document.querySelector(\'[data-engine="hyperframes"] [role=switch]\')===null'));
    assert.deepEqual(await read(),before);
    console.log('PASS separate offline restore review, exact earlier version and hash, cancelled before installation');
  }
  await approveEngine(api,'hyperframes');
  await approveEngine(api,'bloodshot');
  if(full)await approveEngine(api,'blood',430000);
  await run(el('engine-manager')+'.scrollIntoView({block:"start"})');
  await snap('engine-ready');
  await click('.settings-close');
  console.log('PASS Engine Manager, explicit offline install, initially off, smoke and enable');
  await click(t('open-explainer'));
  await set(t('ex-script'),'เปิดตัว “รุ่งอรุณ” แถบชื่อ “เชียงใหม่” ปิดท้าย “พบกันใหม่”');
  await click(t('ex-brief-layers'));await click(t('ex-shot'));await set(t('ex-frames'),30);
  await set(t('ex-picture'),'m:'+before.assets[0].id);await click(t('ex-motion'));
  await set(t('motion-text'),'แสงเหนือในฤดูหนาว');
  await click(t('ex-save-source'));
  await until(el('ex-render-shot')+'?.disabled===false');
  await snap('motion-layers');
  await click(t('ex-render-shot'));
  await set(t('motion-profile'),'alpha');
  const saved=await read();
  assert.deepEqual(saved.studio,before.studio);assert.deepEqual(saved.assets,before.assets);
  assert.equal(saved.motionSources[0].document.rows[0].cues[0].text,'แสงเหนือในฤดูหนาว');
  await click(t('engine-render'));
  await until(el('engine-preview')+'?.querySelector("video")?.readyState>=2',50000);
  await run(el('engine-preview')+'.scrollIntoView({block:"nearest"})');
  await snap('engine-alpha');
  assert.deepEqual(await read(),saved);
  // A second window switches the same runtime off and back on while the
  // preview is open. The old approval cannot revive with the same binary.
  const url='/api/desktop/production-engines';
  const headers={'Content-Type':'application/json','X-MediaKie-Workshop':'1'};
  for(const action of ['disable','enable']){
    const settings=await (await request(url,{headers})).json();
    const {id,review}=settings.items.find(item=>item.id==='hyperframes');
    await request(url,{method:'POST',headers,body:JSON.stringify({action,id,review,confirm:true})});
  }
  await click(t('engine-save'));
  await until(el('engine-refresh')+' && '+el('engine-save')+'?.disabled',20000);
  assert.deepEqual(await read(),saved);
  await click(t('engine-refresh'));
  await until('!'+el('engine-preview')+' && '+el('engine-render')+'?.disabled===false',20000);
  assert.deepEqual(await read(),saved);
  await click(t('engine-render'));
  await until(el('engine-preview')+'?.querySelector("video")?.readyState>=2',50000);
  console.log('PASS stale approval refused after runtime toggle and new preview reviewed without reopening');
  await click(t('engine-save'));
  await until(el('motion-shot'),30000);
  const output=await read();
  assert.deepEqual(output.studio,before.studio);
  assert.equal(output.assets.length,before.assets.length+1);
  assert.ok(await run(el('motion-apply')+'.disabled'));
  await set(t('motion-shot'),'base');await click(t('motion-apply'));
  await until('!'+el('explainer'));
  const result=await read();
  assert.deepEqual(result.studio.sequence.clips,before.studio.sequence.clips);
  const clip=result.studio.sequence.overlays[0];
  assert.equal(clip.assetId,output.assets[0].id);
  assert.deepEqual(clip.motionSource.cues,saved.motionSources[0].document.rows[0].cues);
  console.log('PASS Desktop Chromium author, preview, save to Library and apply on V1');
  await click(t('open-explainer'));await click(t('ex-open-source'));
  await set(t('motion-text'),'แสงเหนือกลางฤดูหนาว');
  await click(t('ex-save-source'));await click(t('ex-render-shot'));
  await set(t('motion-profile'),'alpha');await click(t('engine-render'));
  await until(el('engine-preview')+'?.querySelector("video")?.readyState>=2',50000);
  const edited=await read();
  assert.deepEqual(edited.studio,result.studio);assert.deepEqual(edited.assets,result.assets);
  assert.deepEqual(edited.motionSources[0],saved.motionSources[0]);
  assert.equal(edited.motionSources[1].revision,2);
  await click(t('engine-save'));await click(t('motion-replace'));
  assert.ok(await run(el('motion-apply')+'.disabled'));
  await set(t('motion-overlay'),clip.id);
  const reviewed=await read();
  assert.deepEqual(reviewed.studio,result.studio);
  await click(t('motion-apply'));await until('!'+el('explainer'));
  const replaced=await read(),[newClip]=replaced.studio.sequence.overlays;
  assert.equal(replaced.studio.sequence.overlays.length,1);
  assert.equal(newClip.id,clip.id);assert.equal(newClip.offset,clip.offset);
  assert.equal(newClip.assetId,reviewed.assets[0].id);assert.notEqual(newClip.assetId,clip.assetId);
  assert.equal(newClip.motionSource.cues[0].text,'แสงเหนือกลางฤดูหนาว');
  assert.deepEqual(replaced.studio.sequence.clips,result.studio.sequence.clips);
  assert.deepEqual(replaced.assets.slice(1),output.assets);
  assert.deepEqual(replaced.motionSources,edited.motionSources);
  console.log('PASS Desktop explicit replacement on the selected layer, preserved V1, original source and derivative.');
}
export async function checkEngineDesktop(browser){
  if(reportDir){
    await fs.mkdir(reportDir,{recursive:true});
    process.env.WORKSHOP_SNAPSHOTS??=reportDir;
  }
  const root=await fs.mkdtemp(join(tmpdir(),'mk-engines-ui-'));
  try{
    const runtime=process.argv.includes('--packaged')?await bundledTools():undefined;
    const launchSession=fn=>start(root,fn,undefined,runtime);
    if(!runtime){
      await copyFixtureTree('dist',join(root,'dist'));
      await fs.copyFile('dist/server.cjs',join(root,'server.cjs'));
    }
    for(const pack of ['hyperframes-0.10.87','bloodshot-0.1.2-v1',...(full?['blood-compiler-0.0.23-f3fc22cb0','hyperframes-0.10.82']:[])])
      await copyFixtureTree(join('build/ProductionEngines',pack),join(root,'data/engine-inbox',pack));
    const probe=join(root,'wk-engine');
    await exec('xcrun',['clang','-fobjc-arc','-framework','Cocoa','-framework','WebKit','scripts/desktop/check-library-keys.m','-o',probe]);
    await launchSession(async({host,launch})=>{
      const res=await fetch(launch,{redirect:'manual'});assert.equal(res.status,303);
      const cookie=res.headers.get('set-cookie').match(/mk_desktop=([a-f0-9]+)/)[1];
      const {read,request}=await project(host,cookie,root);
      await browser(host+'/#workspace=Video%20Editor',api=>motionUI(api,read,request),cookie);
      const lib=await read(),output=lib.assets.find(a=>a.motionRender),base='/api/projects/default/sequence/export';
      const bytes=await (await request(output.url)).arrayBuffer();
      assert.equal(bytes.byteLength,output.metadata.bytes);
      let job=await (await request(base,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:lib.revision})})).json();
      for(let n=0;n<250&&job.status==='rendering';n++){
        await new Promise(r=>setTimeout(r,200));
        job=await (await request(base+'/'+job.id)).json();
      }
      assert.equal(job.status,'completed',job.error);
      const movie=join(root,'sequence.mp4');
      await fs.writeFile(movie,Buffer.from(await (await request(job.url)).arrayBuffer()));
      const ff=await exec('ffprobe',['-v','error','-select_streams','v:0','-show_streams','-of','json',movie]);
      const v=JSON.parse(ff.stdout).streams[0];
      assert.equal(v.nb_frames,'60');assert.equal(v.avg_frame_rate,'30000/1001');
      console.log('PASS Real timeline export from saved alpha and video, 60 frames');
      if(full)await importModel(request,read);
      await browser(host+'/#workspace=Workshop',api=>checkSceneDesktop(api,read,full),cookie);
      for(const mode of ['reference','frames'])
        await browser(host+'/#workspace=Workshop',api=>checkCinemaUI(api,read,mode),cookie);
      await hybridTimeline({read,request},root);
    });
    await launchSession(async({launch})=>{
      const result=exec(probe,['scripts/desktop/check-engine.js'],{timeout:100000});
      result.child.stdin.end(launch+'#workspace=Video%20Editor');
      const {stdout}=await result.catch(e=>{throw Error([e.stdout||e.message,e.stderr?.slice(-600)].join('\n'));});
      assert.match(stdout,/^PASS/);console.log(stdout.trim());
    });
    if(full)await launchSession(async({launch})=>{
      const result=exec(probe,['scripts/desktop/check-engine-camera.js'],{timeout:110000});
      result.child.stdin.end(launch+'#workspace=Workshop');
      const {stdout}=await result.catch(e=>{throw Error([e.stdout||e.message,e.stderr?.slice(-600)].join('\n'));});
      assert.match(stdout,/^PASS/);console.log(stdout.trim());
    });
    let interrupted;
    await launchSession(async session=>{interrupted=await interruptedPreview(session,root);});
    await launchSession(session=>withoutEngines(session,interrupted));
    if(reportDir){
      for(const name of ['hybrid.mp4','motion.mov'])await fs.copyFile(join(root,name),join(reportDir,name));
      console.log('Saved desktop inspection files',reportDir);
    }
  }finally{await fs.rm(root,{recursive:true,force:true,maxRetries:5});}
}
