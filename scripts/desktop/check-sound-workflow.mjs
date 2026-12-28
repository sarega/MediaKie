// Exercise the packaged WebKit UI, local HTTP service and bundled FFmpeg.
// Only a disposable copy of the app gets the test script. No provider or deep link is invoked.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

async function soundWorkflow(pass, version) {
  const report = text => { document.title = 'MK_TEST ' + text; };
  const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
  const check = (ok, message) => { if (!ok) throw Error(message); };
  const field = label => document.querySelector('[aria-label="' + label + '"]');
  const panel = () => document.querySelector('[data-testid="production-session"]');
  const button = name => [...document.querySelectorAll('button:not(:disabled)')].find(b =>
    b.getClientRects().length && [b.textContent.trim(), b.getAttribute('aria-label'), b.title].includes(name));
  const wait = async (test, label) => {
    for (let i = 0; i < 240; i++) {
      const value = await test();
      if (value) return value;
      await delay(50);
    }
    throw Error('Timed out at ' + label);
  };
  const click = async label => {
    (await wait(() => button(label), label)).click();
    await delay(100);
  };
  const set = async (label, value) => {
    const node = await wait(() => field(label), label);
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(node), 'value').set.call(node, value);
    node.dispatchEvent(new Event(node.tagName === 'SELECT' ? 'change' : 'input', {bubbles:true}));
    await delay(100);
  };
  const json = async (url, init) => {
    const res = await fetch(url, init);
    const data = await res.json();
    check(res.ok, url + ' ' + data.error);
    return data;
  };
  const base = '/api/projects/default';
  const library = () => json(base + '/production');
  const sequence = async () => (await library()).studio.sequence;
  const saved = async predicate => wait(async () => predicate(await sequence()), 'save');
  try {
    check(window.__MEDIAKIE_DESKTOP__ && window.__MK_AV__, 'Native Mac app required');
    check((await json('/api/app-version')).version === version, 'Unexpected runtime');
    const original = window.fetch.bind(window);
    const uploads = [], jobs = [];
    window.fetch = (url, opts) => {
      const target = new URL(url.url || url, location.href);
      check(target.origin === location.origin || target.protocol === 'blob:', 'External request');
      const p = target.pathname;
      if (p === '/api/generation/jobs/offline') return Promise.resolve(Response.json({status:'failed',error:'Offline test'}));
      if (opts?.method === 'POST') {
        if (pass === 2 && p === '/api/generation/estimate') return Promise.resolve(Response.json({provider:'kie'}));
        if (pass === 2 && /^\/api\/uploads\/sound\/(video|audio)$/.test(p)) {
          const kind = p.split('/').pop();
          uploads.push({kind,body:opts.body});
          return Promise.resolve(Response.json({url:'https://mock.invalid/'+kind+(kind==='video'?'.mp4':'.wav')}));
        }
        if (pass === 2 && p === '/api/generation/jobs') {
          const job = JSON.parse(opts.body);
          jobs.push(job);
          return Promise.resolve(Response.json({provider:'kie',status:'queued',id:'offline',logicalModel:job.logicalModel}));
        }
        check(!/^\/api\/(?:uploads\/|upload-temp|generation\/)/.test(p), 'Provider request');
        if (p.endsWith('/sound-cues')) {
          const body = JSON.parse(opts.body);
          check(body.engine === 'codex' && !body.workspace && !body.confirm, 'Expected local ZIP only');
        }
        if (p.endsWith('/sound')) check(!JSON.parse(opts.body).confirm, 'Paid sound job');
      }
      return original(url, opts);
    };
    const initial = await library();
    if (pass === 1) {
      const asset = initial.assets.find(a => a.kind === 'video');
      check(asset, 'Temporary video missing');
      const cast = await json(base + '/assets/import',{method:'POST',body:await (await fetch('/actor.wav')).blob(),
        headers:{'Content-Type':'audio/wav','X-File-Name':'actor.wav','X-Library-Revision':String(initial.revision)}});
      const studio = {brief:'',look:'',defaultReferenceAssetIds:[],scenes:[],shots:[],sequence:{
        fps:24,ratio:'16:9',resolution:'720p',audio:[],
        session:{schema:1,id:'scene',beats:[],context:{},voices:[{id:'maya',name:'มายา',track:2,language:'th',
          permission:'provider',notes:'PRIVATE NOTES',referenceId:cast.assets[0].id}]},
        clips:[{id:'shot',assetId:asset.id,volume:1,start:.25,end:5.25}],
      }};
      await json(base + '/studio',{method:'PUT',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({revision:cast.revision, studio})});
    }
    location.hash = '#workspace=Studio';
    await wait(() => document.querySelector('[data-workspace="Production"]:not([hidden])'), 'Studio');
    location.hash = '#workspace=Video%20Editor';
    await wait(() => button('Browse timeline assets'), 'Editor');
    const clip = await wait(() => document.querySelector('[data-testid="timeline-clip"]'), 'Shot');
    clip.click();
    if (pass === 2) await click('Shooting');
    await click('Sound Studio');
    await click('Use clip');
    if (pass === 1) {
      // Capture the download in WebKit without creating a file in Downloads.
      let zip;
      const anchorClick = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function () {
        if (/^sound-.*\.zip$/.test(this.download)) zip = fetch(this.href).then(r => r.arrayBuffer());
        else anchorClick.call(this);
      };
      await wait(() => button('Open Codex draft'), 'Desktop handoff');
      check(field('Include original camera audio').getAttribute('aria-checked') === 'false', 'Audio default');
      await set('Sound direction','เปลี่ยนคำพูดตรงกลาง');
      await click('Export for Codex');
      const archive = await wait(() => zip, 'ZIP');
      check(new DataView(archive).getUint16(0) === 0x504b, 'Invalid archive');
      HTMLAnchorElement.prototype.click = anchorClick;
      const job = (await sequence()).session.soundSheets[0];
      check(job.range.from === 0 && job.range.to === 240000 && !job.originalAudio, 'Wrong In/Out');
      const paste = await wait(() => field('Paste cue JSON'), 'Paste');
      paste.closest('details').open = true;
      await set('Paste cue JSON', JSON.stringify({jobId:job.id,
        cues:[{start:1,end:2,department:'Dialogue',text:'รอก่อน'}]}));
      await click('Read cues');
      await click('Use cue · 1s');
      await set('Sound operation','voice');
      await click('Listen to source locally');
      const source = await wait(() => field('Camera audio preview'), 'Camera source');
      const raw = await (await fetch(source.src)).arrayBuffer();
      check(raw.byteLength >= 192000 && raw.byteLength < 193024, 'Expected one second of stereo PCM');
      await set('Sound operation','guide');
      await click('Review sound request');
      await click('Make guide');
      await click('B · Preview');
      await wait(() => Number(field('Timeline playhead').value) > .65, 'Guide playhead');
      await click('Stop loop');
      check(!(await sequence()).audio.length, 'Guide preview changed the edit');
      await click('Astra cues');
      const wav = await (await fetch('/fixture.wav')).blob();
      const transfer = new DataTransfer();
      transfer.items.add(new File([wav],'ซ่อมเสียง.wav',{type:'audio/wav'}));
      const input = field('Sound WAV');
      input.files = transfer.files;
      input.dispatchEvent(new Event('change',{bubbles:true}));
      await click('Cue 1 · 1s');
      await click('Fit full take to range');
      await click('Replace V1 sound');
      for (const label of ['A · Original','B · Preview']) {
        await click(label);
        await wait(() => Number(field('Timeline playhead').value) > .8, label + ' playhead');
      }
      await click('Stop loop');
      check(!(await sequence()).clips[0].volumeKeys, 'Preview committed an edit');
      await click('Place and replace V1 sound · 1s');
      await saved(q => q.audio.length === 1 && q.clips[0].volumeKeys?.length === 4);
      await click('Undo');
      await saved(q => !q.audio.length && !q.clips[0].volumeKeys);
      await click('Redo');
      await saved(q => q.audio.length === 1 && q.clips[0].volumeKeys?.length === 4);
    } else {
      const q = initial.studio.sequence;
      check(q.session.soundSheets[0].cues[0].text === 'รอก่อน', 'Reopened cue missing');
      check(q.clips[0].start === .25 && q.clips[0].end === 5.25 && q.clips[0].volumeKeys?.length === 4,
        'Reopened picture/fades changed');
      const a = q.audio[0];
      check(a.offset === 1 && a.speed === 1.5 && a.cue.department === 'Dialogue', 'Reopened WAV timing');
      await wait(() => button('Use cue · 1s'), 'Reopened cue in Shooting');
      check(button('Shooting').getAttribute('aria-pressed') === 'true', 'Shooting mode lost');
      await click('Use all cues · Seed mix');
      await set('Sound performer','maya');
      check(field('Use performer reference').getAttribute('aria-checked') === 'false','Unexpected reference');
      await click('Use performer reference');
      await click('Review sound request');
      check(!uploads.length && !jobs.length,'Upload before review');
      await click('Allow provider and charges');
      await click('Submit once');
      await wait(() => jobs.length, 'Mock Seed job');
      check(jobs.length === 1 && uploads.length === 2, 'Wrong upload count');
      const voice = uploads.find(u => u.kind === 'audio').body;
      const picture = uploads.find(u => u.kind === 'video').body;
      const data = await (await fetch('/actor.wav')).arrayBuffer();
      const bytes = new Uint8Array(await voice.arrayBuffer());
      check(picture.type === 'video/mp4' && picture.size > 4096 && bytes.length === data.byteLength &&
        new Uint8Array(data).every((v,i) => v === bytes[i]), 'Wrong video or voice');
      const {input,sourceDuration} = jobs[0];
      check(sourceDuration === 5 && input.prompt.includes('รอก่อน') && input.prompt.includes('reference audio 1') &&
        input.reference_audio_urls?.[0] === 'https://mock.invalid/audio.wav' &&
        input.video_url === 'https://mock.invalid/video.mp4' && !JSON.stringify(jobs).includes('PRIVATE NOTES'),
        'Seed submission does not match approved picture and voice');
      check((await sequence()).audio.length === 1, 'Seed placed without approval');
    }
    report('DONE NATIVE_SOUND ' + pass + ' ' + version);
  } catch (e) {
    report('FAIL NATIVE_SOUND ' + pass + ' ' + e.message + ' ' + (panel()?.innerText || '').slice(-480));
  }
}

assert.equal(process.platform, 'darwin');
const exec = promisify(execFile);
const { version } = JSON.parse(await fs.readFile('package.json','utf8'));
const home = await fs.mkdtemp(path.join(os.tmpdir(),'mk-ui-sound-'));
const app = path.join(home,'Kai Media Studio.app');
const runtime = path.join(app,'Contents/Resources/runtime');
const project = path.join(home,'data/projects/default');
try {
  await fs.cp('src-tauri/target/release/bundle/macos/Kai Media Studio.app', app,
    {recursive:true,verbatimSymlinks:true});
  await exec('/usr/bin/codesign',['--verify','--deep','--strict',app]);
  await fs.mkdir(path.join(project,'library'),{recursive:true});
  const ffmpeg = path.join(runtime,'ffmpeg');
  await exec(ffmpeg,['-v','error','-f','lavfi','-i','testsrc2=s=320x180:r=24:d=6',
    '-f','lavfi','-i','sine=frequency=300:sample_rate=48000:duration=6','-c:v','libx264',
    '-pix_fmt','yuv420p','-c:a','aac','-movflags','faststart',path.join(project,'library/take.mp4')]);
  await exec(ffmpeg,['-v','error','-f','lavfi','-i','sine=frequency=850:sample_rate=48000:duration=1.5',
    '-ac','2',path.join(runtime,'dist/fixture.wav')]);
  await exec(ffmpeg,['-v','error','-f','lavfi','-i','sine=frequency=450:sample_rate=48000:duration=3',
    '-ac','1',path.join(runtime,'dist/actor.wav')]);
  const stamp = '2026-03-01T00:00:00Z';
  await fs.writeFile(path.join(project,'project.json'),JSON.stringify({
    id:'default',name:'Sound check',createdAt:stamp,updatedAt:stamp,
  }));
  await fs.writeFile(path.join(project,'history.json'),JSON.stringify({logs:[{
    id:'local-take',timestamp:stamp,completedAt:stamp,type:'video',status:'success',prompt:'Test take',
    mediaUrl:'/library/take.mp4',mediaUrls:['/library/take.mp4'],modelId:'fixture',modelName:'Offline',provider:'fixture',
  }]}));
  for (const pass of [1,2]) {
    await fs.writeFile(path.join(runtime,'dist/benchmark.js'),
      '(' + soundWorkflow.toString() + ')(' + pass + ',' + JSON.stringify(version) + ');');
    await exec('/usr/bin/codesign',['--force','--sign','-',app]);
    const {stdout} = await exec(path.join(app,'Contents/MacOS/mediakie'),['--smoke-test','--smoke-home',home],
      {cwd:home,timeout:95000,env:{...process.env,PATH:'/usr/bin:/bin',KIE_API_KEY:'',HF_CREDENTIALS:'',
        HF_API_KEY_ID:'',HF_API_KEY_SECRET:'',OPENAI_API_KEY:'',MEDIAKIE_OPENAI_API_KEY:'',MEDIAKIE_ELEVENLABS_API_KEY:''}});
    assert(stdout.includes('DONE NATIVE_SOUND ' + pass), 'Native test incomplete');
    console.log(stdout.trim());
  }
} catch (e) {
  console.error(e.stdout?.slice(-1200) || e.message);
  if (e.stderr) console.error(e.stderr.slice(-480));
  process.exitCode = 1;
} finally {
  await fs.rm(home,{recursive:true,force:true,maxRetries:3});
}
