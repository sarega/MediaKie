import assert from 'node:assert/strict';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,rm,writeFile,access,readFile} from 'node:fs/promises';
import {browserFixtureCss,browserFixtureImports} from './browser-fixture-css.mjs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {build} from 'esbuild';

const directory = await mkdtemp(join(tmpdir(),'mediakie-layer-test-'));
let chrome;
try {
  const candidates = [process.env.CHROME_BIN,'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/chromium','/usr/bin/chromium-browser','/usr/bin/google-chrome'].filter(Boolean);
  const checks = await Promise.all(candidates.map(path => access(path).then(() => path, () => undefined)));
  const browser = checks.find(Boolean);
  assert.ok(browser,'Install Chrome or Chromium or set CHROME_BIN for the canvas regression suite.');
  const media=join(directory,'preview.mp4');
  const ffmpeg=process.env.FFMPEG_PATH||await access('/opt/homebrew/bin/ffmpeg').then(()=>'/opt/homebrew/bin/ffmpeg',()=>'ffmpeg');
  await promisify(execFile)(ffmpeg,['-v','error','-f','lavfi','-i','color=red:s=32x32:r=24:d=5','-an','-c:v','libx264','-pix_fmt','yuv420p',media]);
  const previewURL='data:video/mp4;base64,'+(await readFile(media)).toString('base64');
  const longMedia=join(directory,'editing.mp4');
  await promisify(execFile)(ffmpeg,['-v','error','-f','lavfi','-i','color=teal:s=32x32:r=24:d=10','-an','-c:v','libx264','-pix_fmt','yuv420p',longMedia]);
  const editingURL='data:video/mp4;base64,'+(await readFile(longMedia)).toString('base64');
  const fixtures = [['scripts/check-reference-ui.tsx','REFERENCE_UI'],['scripts/check-sound-ui.tsx','SOUND_UI'],['scripts/check-frame-ui.tsx','FRAME_UI'],['scripts/check-library-ui.tsx','LIBRARY_UI'],['scripts/check-editing-ui.tsx','EDITING_UI'],['scripts/check-asset-workspace.tsx','ASSET_WORKSPACE'],['scripts/check-shooting-ui.tsx','SHOOTING'],['scripts/check-editor-focus-ui.tsx','EDITOR_FOCUS'],['scripts/check-animatic-shooting-ui.tsx','ANIMATIC_TAKE'],['scripts/check-take-stack-ui.tsx','TAKE_STACK'],['scripts/check-session-ui.tsx','SESSION_UI'],['scripts/check-layer-raster.ts','LAYER_RASTER'],['scripts/check-layer-ui.tsx','LAYER_UI'],['scripts/check-quick-model-picker.tsx','QUICK_PICKER'],['scripts/check-composer-parameters.tsx','COMPOSER_PARAMS'],['scripts/check-sequence-editor.tsx','SEQUENCE_EDITOR'],['scripts/check-timeline-toolbar-ui.tsx','TIMELINE_TOOLBAR'],['scripts/check-image-editor.tsx','IMAGE_EDITOR'],['scripts/check-workspace-navigation.tsx','WORKSPACE_NAV'],['scripts/check-settings-ui.tsx','SETTINGS_UI'],['scripts/check-shared-library-ui.tsx','SHARED_UI'],['scripts/check-result-remix-ui.tsx','RESULT_REMIX'],['scripts/check-seed3d-ui.tsx','SEED3D_UI']];
  fixtures.push(['scripts/check-media-pool-ui.tsx','POOL_UI']);
  fixtures.push(['scripts/check-timeline-tools-ui.tsx','TIMELINE_TOOLS']);
  fixtures.push(['scripts/check-motion-raster.ts','MOTION_RASTER']);
  const selected=process.env.BROWSER_FIXTURE?fixtures.filter(([,marker])=>marker===process.env.BROWSER_FIXTURE):fixtures;
  assert.ok(selected.length,'Unknown browser fixture');
  // Most fixtures include the whole editor. Keep only one page on disk and
  // bundle it as a module so the worker's import.meta.url stays intact.
  let styles;
  async function preparePage([entry,marker]) {
    const bundle = await build({entryPoints:[entry],bundle:true,format:'esm',write:false,jsx:'automatic',...browserFixtureImports,
      define:{'process.env.NODE_ENV':'"production"','import.meta.env':'{}','SEQUENCE_PREVIEW_URL':JSON.stringify(marker==='EDITING_UI'?editingURL:previewURL)}});
    const html = join(directory,marker+'.html');
    const styled=['TIMELINE_TOOLS','EDITOR_FOCUS','ANIMATIC_TAKE','REFERENCE_UI','SOUND_UI','FRAME_UI','LIBRARY_UI','POOL_UI','SHOOTING','TAKE_STACK','SESSION_UI','EDITING_UI','SEQUENCE_EDITOR','TIMELINE_TOOLBAR','SETTINGS_UI'].includes(marker);
    const css=styled ? (styles ??= await browserFixtureCss()) : '';
    await writeFile(html,'<!doctype html><meta charset="utf-8"><style>'+css+'</style><body>TEST_PENDING<script type="module">'+bundle.outputFiles[0].text+'</script>');
    return {url:pathToFileURL(html).href,html,marker};
  }
  chrome = spawn(browser,['--headless','--enable-precise-memory-info','--autoplay-policy=no-user-gesture-required','--disable-gpu','--enable-unsafe-swiftshader','--disable-background-networking','--no-first-run','--no-default-browser-check',
    '--window-size=1280,900','--user-data-dir='+directory,'--remote-debugging-port=0','about:blank'],{stdio:['ignore','ignore','pipe']});
  let stderr = '';
  chrome.stderr.on('data',chunk => {stderr = (stderr+chunk).slice(-2000);});
  let port;
  for (let attempt=0;attempt<60 && !port;attempt++) {
    assert.equal(chrome.exitCode ?? chrome.signalCode,null,'Chrome exited during startup. '+stderr);
    port = (await readFile(join(directory,'DevToolsActivePort'),'utf8').catch(() => '')).split('\n')[0];
    if (!port) await delay(100);
  }
  assert.ok(port,'Chrome debugging port unavailable. '+stderr);
  for (const fixture of selected) {
    const page=await preparePage(fixture);
    const response = await fetch('http://127.0.0.1:'+port+'/json/new?'+encodeURIComponent(page.url),{method:'PUT'});
    assert.ok(response.ok,'Cannot open local test fixture');
    const {webSocketDebuggerUrl,id:targetId} = await response.json();
    const socket = new WebSocket(webSocketDebuggerUrl);
    try {
      await new Promise((resolve,reject) => {
        socket.addEventListener('open',resolve,{once:true});
        socket.addEventListener('error',reject,{once:true});
      });
      // Poll from Node. A file target may replace its initial execution
      // context while loading, discarding an outstanding in-page promise.
      // Session covers several independent workflows. Preserve its 25 s
      // stalled-step watchdog while reporting progress and bounding total time.
      const start=Date.now(),session=page.marker==='SESSION_UI';
      const budget=['EDITING_UI','TIMELINE_TOOLS'].includes(page.marker)?60000:['ANIMATIC_TAKE','MOTION_RASTER','REFERENCE_UI','SOUND_UI','FRAME_UI','LIBRARY_UI','POOL_UI','SHOOTING','TAKE_STACK','SESSION_UI','SEQUENCE_EDITOR','TIMELINE_TOOLBAR','SETTINGS_UI'].includes(page.marker)?25000:12000;
      let deadline=start+budget,phase='';
      let nextId=0;
      const evaluate = () => new Promise((resolve,reject) => {
        const id=++nextId;
        const timeout=setTimeout(()=>reject(new Error(page.marker+' renderer stopped responding at '+(phase||'page'))),Math.max(1,deadline-Date.now()));
        const read=event=>{
          const data=JSON.parse(event.data);
          if(data.id!==id)return;
          clearTimeout(timeout);
          socket.removeEventListener('message',read);
          if(data.error&&data.error.code!==-32000)return reject(new Error(data.error.message));
          resolve(data.result?.result?.value??'');
        };
        socket.addEventListener('message',read);
        socket.send(JSON.stringify({id,method:'Runtime.evaluate',params:{returnByValue:true,
          expression:session?`({text:document.body?.innerText?.slice(0,2000),phase:document.querySelector('[data-test-phase]')?.dataset.testPhase})`:
            "document.body?.innerText?.slice(0, 2000)"}}));
      });
      let result='';
      while(Date.now()<deadline){
        const value=await evaluate();
        result=session?(value?.text??''):value;
        if(session&&value?.phase&&phase!==value.phase){
          phase=value.phase;
          deadline=Math.min(start+60000,Date.now()+budget);
        }
        if(result.startsWith(page.marker+'_PASS')||result.startsWith(page.marker+'_FAIL'))break;
        await delay(80);
      }
      if(!result.startsWith(page.marker+'_'))throw new Error(page.marker+' timed out at '+(phase||'page')+'. Last screen: '+result.slice(0,500));
      if(['EDITING_UI','POOL_UI'].includes(page.marker)&&result.startsWith(page.marker+'_PASS '))console.log(result);
      else assert.equal(result,page.marker+'_PASS');
      if(session)console.log('SESSION_UI passed in '+(Date.now()-start)+'ms');
    } finally {
      socket.close();
      await fetch('http://127.0.0.1:'+port+'/json/close/'+targetId).catch(()=>{});
      await rm(page.html,{force:true});
    }
  }
  console.log('Browser checks passed: '+selected.map(([,marker])=>marker).join(', '));
} finally {
  if (chrome?.exitCode === null && chrome.signalCode === null) {
    chrome.kill();
    await Promise.race([new Promise(resolve => chrome.once('exit',resolve)),delay(2000)]);
  }
  // Chrome helpers on macOS can inherit stderr and keep Node alive after the browser exits.
  chrome?.stderr?.destroy();
  await rm(directory,{recursive:true,force:true,maxRetries:4});
}
