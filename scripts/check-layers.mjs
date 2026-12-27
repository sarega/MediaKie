import assert from 'node:assert/strict';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,rm,writeFile,access,readFile,readdir} from 'node:fs/promises';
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
  const fixtures = [['scripts/check-asset-workspace.tsx','ASSET_WORKSPACE'],['scripts/check-shooting-ui.tsx','SHOOTING'],['scripts/check-take-stack-ui.tsx','TAKE_STACK'],['scripts/check-layer-raster.ts','LAYER_RASTER'],['scripts/check-layer-ui.tsx','LAYER_UI'],['scripts/check-quick-model-picker.tsx','QUICK_PICKER'],['scripts/check-composer-parameters.tsx','COMPOSER_PARAMS'],['scripts/check-sequence-editor.tsx','SEQUENCE_EDITOR'],['scripts/check-image-editor.tsx','IMAGE_EDITOR'],['scripts/check-workspace-navigation.tsx','WORKSPACE_NAV'],['scripts/check-shared-library-ui.tsx','SHARED_UI'],['scripts/check-result-remix-ui.tsx','RESULT_REMIX'],['scripts/check-seed3d-ui.tsx','SEED3D_UI']];
  const selected=process.env.BROWSER_FIXTURE?fixtures.filter(([,marker])=>marker===process.env.BROWSER_FIXTURE):fixtures;
  assert.ok(selected.length,'Unknown browser fixture');
  const pages = await Promise.all(selected.map(async ([entry,marker]) => {
    const bundle = await build({entryPoints:[entry],bundle:true,write:false,jsx:'automatic',define:{'process.env.NODE_ENV':'"production"','import.meta.env':'{}','SEQUENCE_PREVIEW_URL':JSON.stringify(previewURL)}});
    const html = join(directory,marker+'.html');
    const css=['SHOOTING','TAKE_STACK'].includes(marker)?await Promise.all((await readdir('dist/assets').catch(()=>[])).filter(file=>file.endsWith('.css')).map(file=>readFile(join('dist/assets',file),'utf8'))):[];
    await writeFile(html,'<!doctype html><meta charset="utf-8"><style>'+css.join('\n').replace(/@import url\([^;]+;?/g,'')+'</style><body>TEST_PENDING<script>'+bundle.outputFiles[0].text+'</script>');
    return {url:pathToFileURL(html).href,marker};
  }));
  chrome = spawn(browser,['--headless','--disable-gpu','--enable-unsafe-swiftshader','--disable-background-networking','--no-first-run','--no-default-browser-check',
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
  for (const page of pages) {
    const response = await fetch('http://127.0.0.1:'+port+'/json/new?'+encodeURIComponent(page.url),{method:'PUT'});
    assert.ok(response.ok,'Cannot open local test fixture');
    const {webSocketDebuggerUrl} = await response.json();
    const socket = new WebSocket(webSocketDebuggerUrl);
    try {
      await new Promise((resolve,reject) => {
        socket.addEventListener('open',resolve,{once:true});
        socket.addEventListener('error',reject,{once:true});
      });
      const evaluate = () => new Promise((resolve,reject) => {
        const timeout = setTimeout(() => reject(new Error(page.marker+' timed out')),['SHOOTING','TAKE_STACK'].includes(page.marker)?25000:12000);
        socket.addEventListener('message',event => {
          const data = JSON.parse(event.data);
          if (data.id !== 1) return;
          clearTimeout(timeout);
          resolve(data.result?.result?.value || data.error || data.result?.exceptionDetails);
        });
        socket.send(JSON.stringify({id:1,method:'Runtime.evaluate',params:{awaitPromise:true,returnByValue:true,
          expression:`new Promise(resolve => {
            const read = () => {
              const value = document.body?.innerText;
              if (value?.startsWith('${page.marker}_PASS') || value?.startsWith('${page.marker}_FAIL')) resolve(value);
              else setTimeout(read,20);
            };
            read();
          })`}}));
      });
      let result;
      for(let attempt=0;attempt<5;attempt++){
        result=await evaluate();
        if(result?.code!==-32000)break;
        await delay(100); // A newly opened file target can still replace its initial execution context.
      }
      assert.equal(result,page.marker+'_PASS');
    } finally {socket.close();}
  }
  console.log('Browser checks passed: '+selected.map(([,marker])=>marker).join(', '));
} finally {
  if (chrome?.exitCode === null && chrome.signalCode === null) {
    chrome.kill();
    await Promise.race([new Promise(resolve => chrome.once('exit',resolve)),delay(2000)]);
  }
  await rm(directory,{recursive:true,force:true,maxRetries:4});
}
