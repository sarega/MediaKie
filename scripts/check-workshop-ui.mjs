import { spawn } from 'node:child_process';

import { mkdtemp, rm, readFile, writeFile, mkdir, cp, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import assert from 'node:assert/strict';
import { checkInputsUI } from './check-workshop-inputs-ui.mjs';
import { checkStoryUI } from './check-story-ui.mjs';
import { checkDesignUI } from './check-workshop-design-ui.mjs';
import { checkAgentUI } from './check-workshop-agent-ui.mjs';
async function browser(host, callback, desktopCookie) {
  const tmp = await mkdtemp(join(tmpdir(), 'mk-workshop-'));
  const base = process.env.WORKSHOP_SNAPSHOTS;
  if (base) await mkdir(base, { recursive: true });
  const path = host.includes('#')?host:host + '/#workspace=Workshop';
  const candidates = [
    process.env.CHROME_BIN,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
  ].filter(Boolean);
  const exe = (
    await Promise.all(
      candidates.map((p) =>
        access(p).then(
          () => p,
          () => undefined,
        ),
      ),
    )
  ).find(Boolean);
  assert.ok(exe, 'Set CHROME_BIN to a Chrome or Chromium executable.');

  const chrome = spawn(
    exe,
    [
      '--headless',
      '--disable-background-networking',
      '--disable-sync',
      '--disable-extensions',
      '--disable-crashpad-for-testing',
      '--no-first-run',
      '--no-default-browser-check',
      ...(process.env.WORKSHOP_NATIVE_GPU === '1' ? [] : [
        '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-gpu',
      ]),
      '--user-data-dir=' + tmp,
      '--remote-debugging-address=127.0.0.1',
      '--remote-debugging-port=0',
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
  let error = '',
    socket;
  chrome.stderr.on('data', (chunk) => {
    error = (error + chunk).slice(-500);
  });
  try {
    let port;
    for (let i = 0; i < 65 && !port; i++) {
      assert.equal(chrome.exitCode ?? chrome.signalCode, null, 'Chrome exited ' + error);
      port = (await readFile(join(tmp, 'DevToolsActivePort'), 'utf8').catch(() => '')).split('\n')[0];
      if (!port) await wait(100);
    }
    if (!port) throw Error('Chrome failed ' + error);
    const tab = await (
      await fetch('http://127.0.0.1:' + port + '/json/new?about:blank', { method: 'PUT' })
    ).json();
    socket = new WebSocket(tab.webSocketDebuggerUrl);
    await new Promise((ok, no) => {
      socket.onopen = ok;
      socket.onerror = no;
    });
    const pending = new Map();
    let id = 0;
    const issues = [], requests = [];
    socket.onclose = () => {
      for (const done of pending.values())
        done({error:{message:'Test browser disconnected (' + (chrome.signalCode || chrome.exitCode || 'closed') + ')'}});
    };
    socket.onmessage = (e) => {
      const msg = JSON.parse(e.data);
      if (msg.method === 'Inspector.targetCrashed') issues.push('Test browser renderer crashed');
      if (msg.method === 'Network.requestWillBeSent') {
        const {method,url} = msg.params.request;
        if (/^https?:/.test(url)) requests.push({method,url});
      }
      if (msg.method === 'Page.javascriptDialogOpening') {
        console.log('Browser dialog', msg.params.type, msg.params.message.slice(0, 140));
        cmd('Page.handleJavaScriptDialog', { accept: true }).catch(() => {});
      }
      if (
        msg.method === 'Network.responseReceived' &&
        msg.params.response.status >= 400 &&
        msg.params.response.url.includes('/workshop/')
      )
        console.log('Unexpected HTTP response', msg.params.response.url, msg.params.response.status);
      if (msg.id) pending.get(msg.id)?.(msg);
      else if (msg.method === 'Runtime.exceptionThrown')
        issues.push(msg.params.exceptionDetails.exception?.description);
      else if (
        msg.method === 'Network.requestWillBeSent' &&
        msg.params.request.url.startsWith(host + '/api/') &&
        (/\/(generate|generate-audio|tasks)(\?|$)/.test(msg.params.request.url) ||
          (msg.params.request.method === 'PUT' &&
            /\/api\/(providers|prompt-enhancer\/config)$/.test(msg.params.request.url)))
      )
        issues.push('Unexpected provider request or settings write');
    };
    const cmd = (method, params = {}) =>
      new Promise((ok, no) => {
        if (socket.readyState !== WebSocket.OPEN) return no(Error('Test browser disconnected before '+method));
        const n = ++id,
          t = setTimeout(
            () => {pending.delete(n);no(Error('timeout ' + method + ' ' + params?.expression?.slice(0, 110)));},
            18000,
          );
        t.unref();
        pending.set(n, (r) => {
          clearTimeout(t);
          pending.delete(n);
          if (r.error) no(Error(r.error.message));
          else ok(r.result);
        });
        socket.send(JSON.stringify({ method, id: n, params }));
      });
    const run = async (expression) => {
      const x = await cmd('Runtime.evaluate', {
        expression,
        userGesture: true,
        awaitPromise: true,
        returnByValue: true,
      });
      if (x.exceptionDetails) throw Error(x.exceptionDetails.exception.description);
      return x.result.value;
    };
    const snap = async (name) => {
      if (!base) return;
      const { data } = await cmd('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      await writeFile(join(base, name + '.png'), Buffer.from(data, 'base64'));
    };
    const size = async (width, height) => {
      await cmd('Emulation.setDeviceMetricsOverride', { width, height, mobile: false, deviceScaleFactor: 1 });
      await wait(170);
    };
    await cmd('Page.enable');
    await cmd('Runtime.enable');
    await cmd('Network.enable');
    if(desktopCookie)await cmd('Network.setCookie',{name:'mk_desktop',value:desktopCookie,url:host,httpOnly:true});
    await size(1380, 874);
    await cmd('Network.setBlockedURLs', { urls: ['https://*'] });
    await cmd('Emulation.setLocaleOverride', { locale: 'en-US' });
    await cmd('Page.navigate', { url: path });
    await wait(1100);
    if (issues.length) throw Error(issues.join(' / ').slice(0, 500));
    await callback({ run, cmd, snap, size, issues, wait, requests,port });
    if (issues.length) throw Error(issues.join(' / ').slice(0, 500));
  } finally {
    socket?.close();
    if (chrome.exitCode === null && chrome.signalCode === null) {
      chrome.kill();
      await Promise.race([new Promise((ok) => chrome.once('exit', ok)), wait(2300)]);
    }
    // Chrome's crash reporter can outlive a disposable browser and inherit
    // its stderr. Release the test runner's pipe once Chrome has exited.
    chrome.stderr?.destroy();
    await rm(tmp, { recursive: true, force: true, maxRetries: 3 });
  }
}
async function checks(host, { cmd, run, size, snap, wait, issues }, projectId, dir) {
  const until = async (exp, timeout = 9000) => {
    for (const end = performance.now() + timeout; performance.now() < end; ) {
      if (issues.length) throw Error(issues[0]?.slice(0, 320));
      if (await run('!!(' + exp + ')')) return;
      await wait(125);
    }
    await snap('failure');
    throw Error(
      'Timed out waiting for ' +
        exp +
        ' ' +
        (await run('document.body.innerText.slice(0,400)+" ... "+document.body.innerText.slice(-275)')),
    );
  };
  const el = (s) => 'document.querySelector(' + JSON.stringify(s) + ')';
  const label = (name) => '[aria-label="' + name + '"]';
  const click = async (s) => {
    await until(el(s) + ' && !' + el(s) + '.disabled');
    await run(el(s) + '.click()');
    await wait(140);
  };
  const text = async (word) => {
    const btn =
      'Array.from(document.querySelectorAll(".camera-lab button")).find(b=>b.innerText.trim()===' +
      JSON.stringify(word) +
      ')';
    await until(btn);
    await run(btn + '.click()');
    await wait(180);
  };
  const set = async (labelText, val) => {
    const input = el(label(labelText));
    await until(input);
    await run(
      '(()=>{const e=' +
        input +
        ';Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),"value").set.call(e,' +
        JSON.stringify(String(val)) +
        ');e.dispatchEvent(new Event(e.tagName==="SELECT"?"change":"input",{bubbles:true}))})()',
    );
    await wait(90);
  };
  const cards = () => run('[...document.querySelectorAll(".camera-lab .card")].map(b=>b.dataset.shotId)');
  const prefix = host + '/api/projects/' + projectId;
  const read = async () => await (await fetch(prefix + '/production')).json();
  const downloads = join(dir, 'downloads');
  await mkdir(downloads, { recursive: true });
  await cmd('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
  async function download(key, name, timeout = 25000) {
    await rm(join(downloads, name), { force: true });
    await click(label('Export files'));
    await click('[data-export=' + key + ']');
    const file = join(downloads, name);
    for (const end = performance.now() + timeout; performance.now() < end; ) {
      if (
        await access(file).then(
          () => true,
          () => false,
        )
      )
        return file;
      await wait(100);
    }
    throw Error('Missing download ' + name + ' ' + (await run('document.body.innerText.slice(-250)')));
  }
  async function upload(name, path) {
    const { root } = await cmd('DOM.getDocument');
    const { nodeId } = await cmd('DOM.querySelector', { nodeId: root.nodeId, selector: label(name) });
    await cmd('DOM.setFileInputFiles', { files: [resolve(path)], nodeId });
    await wait(270);
  }
  const loaded = () => until(`(()=>{
    const button=document.querySelector('[data-workshop-view="camera"]');
    if (!button) return false;
    if (button.getAttribute('aria-pressed')!=='true') { button.click(); return false; }
    return !!document.querySelector(".camera-lab .thumbnail img");
  })()`,18000);
  const reload = async () => {
    const previous = await run('performance.timeOrigin');
    await cmd('Page.reload', { ignoreCache: true });
    await until('performance.timeOrigin !== '+previous+' && document.readyState==="complete"',18000);
  };
  await loaded();
  // A previous import may have selected a project in host preferences, even
  // with a new Chrome profile. Match the UI and API fixture explicitly.
  if ((await run(el(label('Current project'))+'?.value')) !== projectId) {
    await set('Current project', projectId);
    await until(el(label('Current project')) + '.value===' + JSON.stringify(projectId));
    await loaded();
  }
  await wait(220);
  await snap('a-first');
  assert.ok(!(await read()).studio?.workshop, 'Visiting Workshop must not edit the project.');
  console.log('Initial Camera Lab loaded', await cards());
  await text('New scene');
  await click('[data-template="story"]');
  await loaded();
  await wait(400);
  await snap('b-trolley');
  const sample = process.env.WORKSHOP_SAMPLE_DIR;
  if (sample) {
    // Exercise the entire default nine-second scene through the real app.
    await mkdir(sample, { recursive: true });
    await cp(await download('scene', 'Camera-Lab.previs.json'), join(sample, 'Trolley.previs.json'));
    await text('Look');
    await wait(850);
    await snap('sample-look');
    await cp(await download('movie', 'Animatic-look.mp4', 200000), join(sample, 'Trolley-Look.mp4'));
    await text('Blockout');
    await cp(await download('movie', 'Animatic-guide.mp4', 200000), join(sample, 'Trolley.mp4'));
    await text('Send to Animatic');
    await click('[data-send=shooting]');
    await until('document.querySelector("[data-testid=director-refs-pane] video")?.readyState>=2', 180000);
    // Entering the director can also persist the monitor preferences. Wait
    // for that edit before requesting the timeline export at its revision.
    await wait(2200);
    await until(
      "!document.querySelector('[aria-label=\"Save project\"]').classList.contains('bg-violet-600')",
    );
    await snap('sample-shooting');
    const data = await read();
    assert.equal(data.studio.sequence.shooting.durationFrames, 216);
    const archive = await fetch(prefix + '/export');
    assert.ok(archive.ok);
    const bytes = Buffer.from(await archive.arrayBuffer());
    const restored = await fetch(host + '/api/project-archives/import?mode=new', {
      method: 'POST',
      headers: { 'Content-Type': 'application/zip' },
      body: bytes,
    });
    assert.equal(restored.status, 200);
    const { project } = await restored.json();
    assert.notEqual(project.id, projectId);
    const copy = await (await fetch(host + '/api/projects/' + project.id + '/production')).json();
    assert.deepEqual(copy.studio.workshop, data.studio.workshop);
    assert.equal(copy.studio.sequence.clips.length, 0);
    assert.equal(copy.studio.sequence.shooting.tracks[0].regions.length,3);
    assert.equal(copy.assets.length, 9);
    for (const a of copy.assets) {
      assert.ok(a.url.startsWith('/projects/' + project.id + '/library/'));
      const response = await fetch(host + a.url, { method: 'HEAD' });
      assert.ok(response.ok);
    }
    await writeFile(join(sample, 'Trolley.kaiproject.zip'), bytes);
    console.log('Sample project and 216-frame export generated.');
    return;
  }
  await text('Plan');
  await click('.camera-lab .card:nth-child(2)');
  await wait(250);
  await snap('c-plan');
  await text('Camera');
  const original = await cards();
  assert.equal(original.length, 3);
  await click('[data-testid="camera-add-shot"]');
  const extra = await cards();
  assert.equal(extra.length, 4);
  assert.equal(extra[3], original[2]);
  await set('Shot name', 'Close-up');
  await set('Frame count', 13);
  await click(label('85 mm'));
  await click(label('Duplicate shot'));
  assert.equal((await cards()).length, 5);
  await click(label('Delete shot'));
  assert.deepEqual(await cards(), extra);
  await click(label('Undo'));
  assert.equal((await cards()).length, 5);
  await click(label('Delete shot'));
  await click('.camera-lab .card:nth-child(3)');
  await click(label('Move shot left'));
  assert.deepEqual(await cards(), [extra[0], extra[2], extra[1], extra[3]]);
  for (const [i, n] of [7, 13, 11, 9].entries()) {
    await click('.camera-lab .card:nth-child(' + (i + 1) + ')');
    await set('Frame count', n);
  }
  await click('.camera-lab .card:nth-child(1)');
  await wait(500);
  await snap('d-four');
  await wait(1800);
  const expected = await cards();
  const saved = await read();
  assert.deepEqual(
    saved.studio.workshop.scenes[0].shots.map((k) => k.id),
    expected,
  );
  assert.equal(saved.studio.workshop.scenes[0].shots[1].start.mm, 85);
  await until("!document.querySelector('[aria-label=\"Save project\"]').classList.contains('bg-violet-600')");
  console.log('Saved on disk. Reloading.');
  await reload();
  await wait(800);
  await loaded();
  assert.deepEqual(await cards(), expected);
  console.log('Passed add / duplicate / delete / undo / order / project autosave and reload');
  await text('Send to Animatic');
  await snap('e-send');
  await click('[data-send="shooting"]');
  await until('document.querySelector("dialog progress")');
  await text('Cancel');
  await until('!document.querySelector("dialog progress")');
  await wait(600);
  assert.equal((await read()).assets.length, 0);
  {
    const target='shooting';
    await text('Send to Animatic');
    assert.equal(await run('!!document.querySelector("[data-send=editing]")'),false);
    await click('[data-send=shooting]');
    await until('!document.querySelector(".camera-lab")', 50000);
    await until('location.hash==="#workspace=Studio"');
    await until(`document.querySelector('[aria-label="Playhead time"]')`);
    await until('document.querySelector("[data-testid=director-refs-pane] video")?.readyState>=2');
    assert.equal(await run('!!document.querySelector("[data-testid=director-program-pane] video")'),false);
    const result = await read(), q = result.studio.sequence;
    assert.deepEqual(q.clips,[]);
    assert.equal(q.overlays?.length??0,0);
    assert.deepEqual(q.shooting.tracks.map(t=>t.label),['Animatic']);
    assert.deepEqual(q.shooting.tracks[0].regions.map(r=>r.outFrame-r.inFrame),[7,13,11,9]);
    assert.ok(q.shooting.tracks[0].regions.every(r=>r.usage==='reference'));
    assert.deepEqual(
      q.shooting.tracks[0].regions.map((r) => r.inFrame),
      [0, 7, 20, 31],
    );
    assert.equal(result.studio.savedSequences.length, 1);
    assert.deepEqual(result.studio.workshop, saved.studio.workshop);
    assert.equal(result.assets.length, 12);
    await wait(700);
    await snap('f-' + target);
    console.log('Sent to', target, result.studio.activeSequence.name, q.clips.length, result.assets.length);
    const playhead = el(label('Playhead time')) + '.textContent.trim().split(" ")[0]';
    const position =
      '(' + playhead + '.split(/[:;]/).slice(-3).reduce((n,x,i)=>n*(i===2?24:60)+Number(x),0))';
    const video = el('[data-testid=director-refs-pane] video');
    await click(label('Next frame'));
    await click(label('Next frame'));
    await until('Math.abs('+video+'.currentTime-2/24)<.025');
    await click(label('Play timeline'));
    await until(position + '>=8', 18000);
    {
      // Recreate an occluded WebKit window. No animation callbacks are
      // delivered while hidden, but playing video must reach the next cut.
      await run(`(() => {
        const original=window.requestAnimationFrame;
        window.requestAnimationFrame=()=>0;
        Object.defineProperty(document,'hidden',{value:true,configurable:true});
        document.dispatchEvent(new Event('visibilitychange'));
        window.restoreWorkshopFrames=()=>{
          window.requestAnimationFrame=original;
          delete document.hidden;
          document.dispatchEvent(new Event('visibilitychange'));
        };
      })()`);
      await until(position + '>=21', 7500);
      await run('window.restoreWorkshopFrames()');
    }
    await until(position + '>=30', 18000);
    if (await run('!!' + el(label('Pause timeline')))) await click(label('Pause timeline'));
    console.log(target, 'played across cuts at', await run(playhead));
    await click('.ed-mode button:first-child');
    await until('!document.querySelector("[data-testid=director-refs-pane]")');
    assert.equal(await run('!!document.querySelector("[data-testid=animatic-guide-overlay], [data-testid=reference-region], [data-testid=hybrid-mode-switcher]")'),false);
    await click('.ed-mode button:last-child');
    await until('document.querySelector("[data-testid=director-refs-pane] video")?.readyState>=2');
    await run('location.hash="workspace=Workshop"');
    await loaded();
  }
  await text('Objects');
  if (!await run(el('[data-object-library]')+'.open'))await click('[data-testid=object-library]');
  await click('.shape-set '+label('Box'));
  assert.ok(!await run(el('[data-object-library]')+'.open'),'Library should fold after adding');
  await click('[data-testid=object-library]');
  await click('.shape-set '+label('Cone'));
  await click('details:has(>.multi) > summary');
  await click('.camera-lab .multi button:nth-child(10)');
  await click('.camera-lab .multi button:nth-child(11)');
  await text('Group 2 objects');
  await click('details:has([aria-label="Travel X"]) > summary');
  await set('Travel X', 1.5);
  await set('Select object', '9');
  assert.equal(await run(el(label('Travel X')) + '.value'), '1.5');
  for (const mode of ['Wire', 'Depth', 'IDs', 'Clean', 'Look', 'Blockout']) {
    await text(mode);
    await wait(180);
  }
  await text('Camera');
  await set('Aim at', 'moving:10');
  assert.equal(await run(el(label('Aim at')) + '.value'), 'moving:10');
  await set('Aim at', 'prop');
  for (const [w, h] of [
    [1280, 720],
    [1024, 768],
    [390, 844],
    [320, 675],
  ]) {
    await size(w, h);
    await wait(230);
    await snap('width-' + w);
    const overflow = await run(
      '[document.documentElement,...document.querySelectorAll(".camera-lab,.camera-lab .player,.camera-lab .transport,.camera-lab aside,.production-bar")].map(e=>[e.className.slice(0,20),e.scrollWidth,e.clientWidth]).filter(a=>a[1]>a[2]+2)',
    );
    assert.deepEqual(overflow, [], 'Horizontal overflow at ' + w + 'px ' + JSON.stringify(overflow));
  }
  await size(1380, 874);
  const first = await run(el(label('Choose scene')) + '.value');
  const glb = await download('mesh', 'Proxy.glb');
  assert.equal((await readFile(glb)).subarray(0, 4).toString(), 'glTF');
  await upload('GLB prop file', glb);
  await until(
    'Array.from(document.querySelectorAll(".camera-lab nav button")).some(b=>b.innerText==="Look"&&b.ariaPressed==="true")',
  );
  await click(label('Scene settings'));
  await set('Location', 'โรงหนังแสงดาว');
  await set('Scene idea', 'รอบสุดท้าย');
  await click(label('Night lighting'));
  await text('Done');
  await wait(500);
  await snap('g-look');
  const scene = await download('scene', 'Camera-Lab.previs.json');
  const json = JSON.parse(await readFile(scene, 'utf8'));
  assert.equal(json.scene.shots.length, 4);
  assert.equal(json.scene.night, true);
  assert.equal(json.scene.place, 'โรงหนังแสงดาว');
  assert.ok(json.sceneGLB && !json.scene.glbUrl);
  await upload('Camera Lab scene file', scene);
  await until(el(label('Choose scene')) + '.options.length===2');
  await loaded();
  await wait(300);
  assert.deepEqual(await cards(), expected);
  await set('Shot name', 'Separate edit');
  await set('Choose scene', first);
  await loaded();
  assert.equal(await run(el(label('Shot name')) + '.value'), 'Wide');
  await wait(1850);
  const reopened = (await read()).studio.workshop;
  assert.equal(reopened.scenes.length, 2);
  assert.equal(reopened.scenes[1].shots[0].name, 'Separate edit');
  assert.equal(reopened.scenes[1].glbUrl, reopened.scenes[0].glbUrl);
  const portable = await fetch(prefix + '/export');
  assert.ok(portable.ok);
  const imported = await fetch(host + '/api/project-archives/import?mode=new', {
    method: 'POST',
    headers: { 'Content-Type': 'application/zip' },
    body: await portable.arrayBuffer(),
  });
  assert.equal(imported.status, 200);
  const copyId = (await imported.json()).project.id;
  const restored = await (await fetch(host + '/api/projects/' + copyId + '/production')).json();
  for (const scene of restored.studio.workshop.scenes) {
    assert.ok(scene.glbUrl.startsWith('/projects/' + copyId + '/library/reference-'));
    const model = await fetch(host + scene.glbUrl);
    assert.ok(model.ok);
    assert.deepEqual(Buffer.from(await model.arrayBuffer()), await readFile(glb));
  }
  if (process.env.WORKSHOP_V1) {
    await upload('Camera Lab scene file', process.env.WORKSHOP_V1);
    await until(el(label('Choose scene')) + '.options.length===3');
    await loaded();
    assert.equal((await cards()).length, 3);
  }
  console.log('GLB, portable camera file and independent scenes passed');
  await text('New scene');
  await click('[data-template=empty]');
  await loaded();
  async function bounds(selector) {
    return await run(
      '(()=>{const r=' +
        el(selector) +
        '.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()',
    );
  }
  const rail = '[data-testid=camera-rail]';
  async function pointer(type, x, y, pressed = false) {
    await cmd('Input.dispatchMouseEvent', {
      type,
      x,
      y,
      button: pressed || type === 'mouseReleased' ? 'left' : 'none',
      buttons: pressed ? 1 : 0,
      clickCount: type === 'mouseMoved' ? 0 : 1,
    });
    await wait(100);
  }
  async function key(code, key, modifiers = 0) {
    for (const type of ['keyDown', 'keyUp'])
      await cmd('Input.dispatchKeyEvent', { type, modifiers, code, key });
    await wait(120);
  }
  async function drag(a, b, c, d) {
    await pointer('mouseMoved', a, b);
    await pointer('mousePressed', a, b, true);
    await pointer('mouseMoved', c, d, true);
    await pointer('mouseReleased', c, d);
  }
  const points = () =>
    run('[...document.querySelectorAll(".time-rail [data-point]")].map(b=>+b.dataset.point)');
  const inspect = async () => {
    for (const width of [1380, 1024]) {
      await size(width, width === 1380 ? 874 : 664);
      const pane = '.camera-lab aside';
      const { x, y, w, h } = await bounds(pane);
      const monitorTop = (await bounds('.camera-lab .viewport')).y;
      for (const j of [1, 2, 3]) {
        await click(pane + ' .tabs button:nth-child(' + j + ')');
        const overflow = await run('getComputedStyle(' + el(pane) + ').overflowY');
        assert.equal(overflow, 'auto');
        await cmd('Input.dispatchMouseEvent', {
          type: 'mouseWheel',
          x: x + w / 2,
          y: y + h * 0.4,
          deltaX: 0,
          deltaY: 3000,
        });
        await wait(350);
        const last = await bounds(pane + ' > :last-child');
        assert.ok(last.y + last.h < y + h, 'inspector clips its last control');
        assert.equal((await bounds('.camera-lab .viewport')).y, monitorTop);
        if (width === 1024) await snap('inspector-bottom-' + j);
      }
      await click(pane + ' .tabs button:first-child');
    }
    await size(1380, 874);
  };
  await inspect();
  await click('[data-testid=camera-key-add]');
  assert.deepEqual(await points(), [0, 35, 71]);
  const r = await bounds(rail);
  const x = (f) => r.x + (f * r.w) / 71,
    y = r.y + 14;
  await drag(x(35), y, x(42), y);
  assert.deepEqual(await points(), [0, 42, 71]);
  await key('ArrowRight', 'ArrowRight', 1);
  assert.deepEqual(await points(), [0, 43, 71]);
  await key('Delete', 'Delete');
  assert.deepEqual(await points(), [0, 71]);
  await drag(x(12), y, x(20), y);
  await key('KeyK', 'k');
  assert.deepEqual(await points(), [0, 20, 71]);
  await set('Pan', 13);
  await set('Tilt', -6);
  await set('Keyframe easing', 'linear');
  await click('[data-testid=camera-apply-move]');
  assert.equal(await run(el(label('Pan')) + '.value'), '28');
  await drag(x(42), y, x(48), y);
  const canv = await bounds('.camera-lab .viewport');
  await drag(
    canv.x + canv.w * 0.5,
    canv.y + canv.h * 0.5,
    canv.x + canv.w * 0.5 + 47,
    canv.y + canv.h * 0.5 - 21,
  );
  assert.deepEqual(await points(), [0, 20, 48, 71]);
  await wait(500);
  await snap('new-motion');
  await wait(1600);
  const shot = (await read()).studio.workshop.scenes.at(-1).shots[0];

  assert.equal(shot.keys[0].key.pan, 13);
  assert.equal(shot.keys[0].key.tilt, -6);
  assert.equal(shot.keys[0].key.curve, 'linear');
  assert.ok(shot.keys[1].key.tilt > -6);
  assert.equal(shot.end.pan, 28);
  await until(`!document.querySelector('[aria-label="Save project"]').classList.contains('bg-violet-600')`);
  await reload();
  await loaded();
  await until(el('[data-point="48"]'));
  assert.deepEqual(await points(), [0, 20, 48, 71]);
  console.log('Passed interactive camera animation and wheel scroll checks');
  const savedCurve = JSON.parse(await readFile(await download('scene', 'Camera-Lab.previs.json'), 'utf8'));
  assert.equal(savedCurve.cuts[0].samples.length, 72);
  assert.deepEqual(
    savedCurve.cuts[0].keys.map((p) => p.frame),
    [0, 20, 48, 71],
  );
  await text('New scene');
  await click('[data-template=motion]');
  await loaded();
  await click('[data-point="36"]');
  await wait(360);
  await snap('motion-preset');
  assert.deepEqual(await points(), [0, 36, 72, 119]);

  const graphToggle = '[data-testid=camera-graph-toggle]';
  await click(graphToggle);
  const graphKey = '[data-graph-key="36"]';
  const dotValue = async (f) =>
    +(await run(el('[data-graph-key="' + f + '"]') + '.getAttribute("aria-valuenow")'));
  await until(el(graphKey));
  await snap('sample-graph');
  assert.equal(await dotValue(36), -5);
  const nextPan = await dotValue(72);
  const dot = await bounds(graphKey);
  const hitX = dot.x + dot.w / 2,
    hitY = dot.y + dot.h / 2;
  await pointer('mouseMoved', hitX, hitY);
  await pointer('mousePressed', hitX, hitY, true);
  await pointer('mouseMoved', hitX, hitY - 5, true);
  await pointer('mouseMoved', hitX, hitY - 18, true);
  await pointer('mouseReleased', hitX, hitY - 18);
  assert.ok((await dotValue(36)) > -5);
  assert.equal(await dotValue(36), +(await run(el(label('Pan')) + '.value')));
  assert.equal(await dotValue(72), nextPan);
  await key('KeyZ', 'z', 2);
  assert.equal(await dotValue(36), -5);
  await set('Graph channel', 'tilt');
  await run(el(graphKey) + '.focus()');
  const beforeTilt = await dotValue(36);
  await key('ArrowDown', 'ArrowDown', 8);
  assert.equal(await dotValue(36), beforeTilt - 1);
  assert.equal(+(await run(el(label('Tilt')) + '.value')), beforeTilt - 1);
  await click(label('Undo'));
  assert.equal(await dotValue(36), beforeTilt);
  await set('Graph channel', 'mm');
  assert.equal(await dotValue(36), 38);
  await set('Keyframe easing', 'hold');
  assert.equal(
    await run(
      `(() => {const p=document.querySelector('.graph-plot polyline').points;return Array.from(p).some((b,i)=>i>0&&p[i-1].x===b.x&&p[i-1].y!==b.y)})()`,
    ),
    true,
  );
  await click(label('Undo'));
  await set('Graph channel', 'pan');
  await run(el(rail) + '.focus()');
  await key('ArrowRight', 'ArrowRight');
  await key('KeyK', 'k');
  assert.deepEqual(await points(), [0, 36, 37, 72, 119]);
  const ruler = await bounds(rail),
    xx = (f) => ruler.x + (f * ruler.w) / 119;
  await drag(xx(36), ruler.y + 15, xx(37), ruler.y + 15);
  assert.equal(+(await run(el(label('Frame in shot')) + '.value')), 36);
  assert.deepEqual(await points(), [0, 36, 37, 72, 119]);
  const denseDot = await bounds('[data-graph-key="36"]');
  const nearX = denseDot.x + denseDot.w / 2,
    nearY = denseDot.y + denseDot.h / 2;
  const neighbor = await dotValue(37);
  await drag(nearX, nearY, nearX, nearY - 9);
  assert.ok((await dotValue(36)) > -5);
  assert.equal(await dotValue(37), neighbor);
  await click(label('Undo'));
  assert.equal(await dotValue(36), -5);
  await run(el('[data-point="37"]') + '.focus()');
  await key('Delete', 'Delete');
  assert.deepEqual(await points(), [0, 36, 72, 119]);
  await click('[data-point="36"]');
  console.log('Graph passed · drag and undo, keyboard, hold, adjacent frames and collision protection');
  await size(1024, 640);
  assert.ok((await bounds('.camera-lab .viewport')).h > 150);
  await snap('graph-small');
  await size(1380, 874);
  await click(graphToggle);
  assert.deepEqual(await points(), [0, 36, 72, 119]);

  // Keep the full orbit visible, including negative world coordinates.
  await set('Orbit', 180);
  await text('Plan');
  await wait(240);
  await snap('plan-orbit');
  assert.ok(
    await run(`(() => {
    const svg = document.querySelector('.camera-lab .floor');
    const path = svg.querySelector('polyline').getBBox(), cam=svg.querySelector('[data-testid=plan-camera]').getBBox();
    const {width,height}=svg.viewBox.baseVal;
    return cam.width>0 && path.x>=0 && path.y>=0 && path.x+path.width<=width && path.y+path.height<=height;
  })()`),
  );
  await click(label('Undo'));
  await text('Camera');
  await click('[data-point="36"]');
  await set('Shot name', 'Save');
  await set('Action', 'Hello {0} · ไม่เปลี่ยน');
  await wait(1450);
  const originalScene = (await read()).studio.workshop;
  const settings = '.production-bar .production-actions button[aria-label="Open settings"]';
  await click(settings);
  await set('Interface language', 'th');
  await until('document.documentElement.lang==="th"');
  await until(el(label('แพน')));
  await snap('settings-th');
  await click('.settings-plain');
  await until('document.documentElement.lang==="en"');
  assert.equal(await run(el(label('Shot name')) + '.value'), 'Save');
  await click(settings);
  await set('Interface language', 'th');
  await click('.settings-sections button:nth-child(4)');
  await until("document.querySelector('#settings-shortcuts').innerText.includes('เล่น / หยุดชั่วคราว')");
  await click('.settings-save');
  await until('!document.querySelector(".settings-dialog")');
  assert.equal(await run('localStorage.getItem("kie_interface_language")'), 'th');
  assert.equal(await run(el(label('ชื่อช็อต')) + '.value'), 'Save');
  assert.equal(await run(el(label('เฟรมในช็อต')) + '.value'), '36');
  assert.equal(await run(el(label('ท่าเคลื่อนกล้อง')) + '.value'), 'panRight');
  assert.ok(await run(el(label('ท่าเคลื่อนกล้อง')) + '.textContent.includes("แพนขวา")'));
  await click(graphToggle);
  assert.equal(await run(el(label('ค่าที่แสดงบนกราฟ')) + '.value'), 'pan');
  await set('ค่าที่แสดงบนกราฟ', 'tilt');
  assert.equal(await dotValue(36), beforeTilt);
  await snap('motion-th');
  await click(graphToggle);
  assert.deepEqual((await read()).studio.workshop, originalScene);
  await reload();
  await until(el(label('ชื่อช็อต')));
  await loaded();
  assert.equal(await run(el(label('ชื่อช็อต')) + '.value'), 'Save');
  assert.equal(
    await run('document.querySelector(".camera-lab aside .lab-field:last-child input").value'),
    'Hello {0} · ไม่เปลี่ยน',
  );
  assert.deepEqual(await points(), [0, 36, 72, 119]);
  await set('ท่าเคลื่อนกล้อง', 'tiltUp');
  const initial = Number(await run(el(label('ก้มเงย')) + '.value'));
  await click('[data-testid="camera-apply-move"]');
  assert.equal(+(await run(el(label('ก้มเงย')) + '.value')), initial + 10);
  await click('.production-bar button[aria-label="เปิดการตั้งค่า"]');
  await set('ภาษาหน้าจอ', 'en');
  await click('.settings-save');
  await until('document.documentElement.lang==="en"');
  assert.equal(await run(el(label('Move preset')) + '.value'), 'tiltUp');
  assert.equal(await run(el(label('Action')) + '.value'), 'Hello {0} · ไม่เปลี่ยน');
  console.log(
    'Passed EN/TH preview, cancel, persist, reload, shortcuts, preserved data and Thai preset controls',
  );
  // Follow the same project into the timeline. Translated controls must
  // still select the original mode and route the pictures to the chosen track.
  await click(settings);
  await set('Interface language', 'th');
  await click('.settings-save');
  await until('!document.querySelector(".settings-dialog")');
  await click('[data-tab=Edit]');
  const shoot = '[aria-label="โหมดแก้ไข"] button:nth-child(2)';
  await until(el(shoot));
  assert.equal(await run(el(shoot) + '.innerText.trim()'), 'ถ่ายทำ');
  if ((await run(el(shoot) + '.getAttribute("aria-pressed")')) !== 'true') await click(shoot);
  await click('[data-testid=shooting-tab-timeline]');
  await click('[data-testid=shooting-tab-start-end]');
  await until(el(label('เลือกเฟรมแรกจากคลัง')));
  assert.ok(await run('!!' + el(label('เก็บเฟรมท้ายที่หัวอ่าน'))));
  const v2 = '[data-testid=ai-gen-target-V2]';
  await click(v2);
  assert.equal(await run(el(v2) + '.getAttribute("aria-pressed")'), 'true');
  await snap('shooting-pair-th');
  await click('.production-bar button[aria-label="เปิดการตั้งค่า"]');
  await set('ภาษาหน้าจอ', 'en');
  await click('.settings-save');
  await until(el(label('Pick start frame from Library')));
  assert.equal(await run(el(v2) + '.getAttribute("aria-pressed")'), 'true');
  await click('[data-testid=shooting-tab-fit-gap]');
  await until(el('[data-testid=ai-gen-mode-fill-gap]'));
  console.log('Passed EN/TH Shooting controls with the V2 destination retained');
  console.log('Workshop browser UI checks complete');
}

const updates=process.argv.includes('--updates');
const engineDesktop=updates||process.argv.includes('--engine-desktop');
if(updates)await (await import('./check-update-ui.mjs')).checkUpdateUI(browser);
else if(engineDesktop)await (await import('./check-engine-desktop.mjs')).checkEngineDesktop(browser);
const appearanceOnly = process.argv.includes('--appearance');
const objectsWebKit = process.argv.includes('--objects-webkit');
const viewportOnly = objectsWebKit || process.argv.includes('--viewport');
const agentWindowOnly=process.argv.includes('--agent-window');
const motionWebKit=process.argv.includes('--motion-webkit');
const motionSample=process.argv.includes('--motion-sample');
const motionOnly=motionSample||motionWebKit||process.argv.includes('--motion');
if (!engineDesktop&&!agentWindowOnly&&!process.env.WORKSHOP_AGENTS_ONLY) {
const dir = await mkdtemp(join(tmpdir(), 'camera-lab-ui-'));
const port = 41000 + Math.floor(Math.random() * 1000),
  host = 'http://127.0.0.1:' + port;
await cp('dist', join(dir, 'dist'), { recursive: true });
const directorTest=process.argv.includes('--director');
const server = spawn(process.execPath, [...(directorTest?['--import',resolve('scripts/fixtures/voice-transport.mjs')]:[]),resolve('dist/server.cjs')], {
  cwd: dir,
  env: {
    PATH: process.env.PATH,
    NODE_ENV: 'production',
    TMPDIR: dir,
    HOME: dir,
    PORT: String(port),
    HOST: '127.0.0.1',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
try {
  await new Promise((ok, no) => {
    const timeout = setTimeout(() => no(Error('Server startup timed out.')), 10000);
    const output = (b) => {
      if (String(b).includes('Server running on ' + host)) {
        clearTimeout(timeout);
        ok();
      }
    };
    server.stdout.on('data', output);
    server.stderr.on('data', output);
    server.once('exit', () => {
      clearTimeout(timeout);
      no(Error('Server stopped'));
    });
  });
  if(objectsWebKit) {
    const {checkObjectsWebKit}=await import('./check-objects-ui.mjs');
    await checkObjectsWebKit(host,dir);
  } else if(motionSample){
    if(process.argv.includes('--explainer'))await (await import('./make-explainer-sample.mjs')).makeExplainerSample(host,dir,browser);
    else await (await import('./make-motion-sample.mjs')).makeMotionSample(host,dir,browser);
  } else if(motionOnly){
    const {checkMotionUI,prepareMotion,checkMotionWebKit}=await import('./check-motion-ui.mjs');
    const fixture=await prepareMotion(host,dir);
    if(process.argv.includes('--canvas'))await (await import('./check-video-canvas.mjs')).checkVideoCanvas(host,fixture,browser);
    else if(process.argv.includes('--director'))await (await import('./check-director-ui.mjs')).checkDirectorUI(host,fixture,browser);
    else if(process.argv.includes('--explainer'))await (await import('./check-explainer-ui.mjs')).checkExplainerUI(host,fixture,browser);
    else if(motionWebKit)await checkMotionWebKit(host,dir);
    else await browser(host+'/#workspace=Video%20Editor',api=>checkMotionUI(api,fixture));
  } else if (appearanceOnly) {
    const {checkAppearance} = await import('./check-appearance.mjs');
    await browser(host, api=>checkAppearance(api, host, dir));
  } else if (viewportOnly) {
    const { checkViewportUI } = await import('./check-viewport-ui.mjs');
    await browser(host, api => checkViewportUI(host, api, dir));
  } else {
    let projectId = 'default';
    if (process.env.WORKSHOP_SAMPLE_DIR) {
      const created = await fetch(host + '/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Camera Lab · รถเข็นหน้าโรงหนัง' }),
      });
      assert.ok(created.ok);
      projectId = (await created.json()).project.id;
    }
    const storyOnly=!!process.env.WORKSHOP_STORY_ONLY;
    if(process.env.WORKSHOP_INPUTS_ONLY||(!storyOnly&&!process.env.WORKSHOP_DESIGN_ONLY&&!process.env.WORKSHOP_SAMPLE_DIR)){
      await browser(host,api=>checkInputsUI(host,api,browser,dir));
    }
    if(!process.env.WORKSHOP_INPUTS_ONLY){
      if (!storyOnly&&!process.env.WORKSHOP_DESIGN_ONLY) await browser(host, (api) => checks(host, api, projectId,dir));
      if(!process.env.WORKSHOP_DESIGN_ONLY&&!process.env.WORKSHOP_SAMPLE_DIR){
        const project=await fetch(host+'/api/projects',{method:'POST', headers:{'Content-Type':'application/json'},
          body:JSON.stringify({name:'Workshop · โรงหนังแสงดาว'})});
        assert.ok(project.ok);
        const storyId=(await project.json()).project.id;
        await browser(host, api=>checkStoryUI(host,api,storyId,dir));
      }
      if (!storyOnly&&!process.env.WORKSHOP_SAMPLE_DIR) {
        const created = await fetch(host + '/api/projects', {
          method: 'POST', headers: { 'Content-Type':'application/json' },
          body: JSON.stringify({name: 'Workshop · Drawings'}),
        });
        assert.ok(created.ok);
        const id = (await created.json()).project.id;
        await browser(host, (api) => checkDesignUI(host, api, id));
      }
    }
  }
} finally {
  if (server.exitCode === null) {
    const exited = once(server, 'exit');
    server.kill();
    await exited;
  }
  // An in-flight thumbnail encoder may finish just after the server exits.
  await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 });
}
}
if (!engineDesktop&&!motionOnly&&!appearanceOnly&&!viewportOnly&&!process.env.WORKSHOP_INPUTS_ONLY&&!process.env.WORKSHOP_STORY_ONLY&&!process.env.WORKSHOP_SAMPLE_DIR&&!process.env.WORKSHOP_DESIGN_ONLY)await checkAgentUI(browser,agentWindowOnly);
