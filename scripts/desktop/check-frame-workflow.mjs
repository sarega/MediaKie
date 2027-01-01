// Run after a Mac app build. Only the isolated test copy is instrumented and signed.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

assert.equal(process.platform, 'darwin', 'Requires the macOS app bundle.');
const exec = promisify(execFile);
const { version } = JSON.parse(await fs.readFile('package.json', 'utf8'));
const source = path.resolve(process.env.MK_HYBRID_APP||'src-tauri/target/release/bundle/macos/Kai Media Studio.app');
const production = process.argv.includes('--production');
const demo = production&&process.argv.includes('--demo');
const hybrid = production||process.argv.includes('--hybrid');
const camera = process.argv.includes('--camera');
const crossEngine=camera&&process.argv.includes('--webrtc');
const cameraNonce=randomUUID();
let cameraOrigin='',phoneTest;
const references = camera || hybrid || process.argv.includes('--references');
const extension = references ? await fs.readFile(new URL(camera?'./check-camera-workflow.js':production?'./check-production-workflow.js':hybrid?'./check-hybrid-workflow.js':'./check-reference-workflow.js', import.meta.url), 'utf8') : '';
const ui = await fs.readFile(new URL('./check-frame-workflow.js', import.meta.url), 'utf8');
const requests = [];
const mock = createServer(async (req, res) => {
  try {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    if(crossEngine&&req.url==='/phone/'+cameraNonce&&req.headers.origin===cameraOrigin&&!phoneTest){
      assert.match(raw,/^http:\/\/127\.0\.0\.1:\d{2,5}\/#[-_a-z0-9]{43}$/i);
      phoneTest=exec(process.execPath,['scripts/check-camera-ui.mjs','--send-to-mac'],
        {env:{...process.env,MK_CAMERA_TEST_URL:raw},timeout:60000}).catch(error=>({error}));
      res.writeHead(200,{'Access-Control-Allow-Origin':cameraOrigin});res.end('ready');
      return;
    }
    const { model, messages } = JSON.parse(raw);
    assert.equal(req.url, '/v1/chat/completions');
    assert.equal(model, 'mk-test');
    const parts = messages[1].content;
    assert.match(parts[1].image_url.url, /^data:image\/jpeg;base64,/);
    requests.push(JSON.parse(parts[0].text));
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        choices: [{ message: { content: 'The man opens the door, lit by late afternoon sun.' } }],
      }),
    );
  } catch {
    res.writeHead(400);
    res.end();
  }
});
const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'mk-ui-'));
const app = temp + '/Kai Media Studio.app',
  runtime = app + '/Contents/Resources/runtime';
const dir = temp + '/data/projects/default';
try {
  await new Promise((done) => mock.listen(0, '127.0.0.1', done));
  // Reuse one isolated origin so WebKit can restore preferences on the second launch.
  const probe = createServer();
  await new Promise((done) => probe.listen(0, '127.0.0.1', done));
  const port = probe.address().port;
  cameraOrigin='http://127.0.0.1:'+port;
  await new Promise((done) => probe.close(done));
  await fs.cp(source, app, { recursive: true, verbatimSymlinks: true });
  await exec('codesign', ['--verify', '--deep', '--strict', app]);
  if(demo)await fs.copyFile('build/guide/Hybrid-Studio-15s.kaiproject.zip',runtime+'/dist/hybrid-demo.zip');
  await fs.mkdir(dir + '/library', { recursive: true });
  const stamp = '2026-03-01T00:00:00Z';
  await fs.writeFile(
    dir + '/project.json',
    JSON.stringify({ id: 'default', name: 'Pilot main', updatedAt: stamp, createdAt: stamp }),
  );
  const logs = [];
  for (const [type, file, prompt] of [
    ['image', 'pier.png', 'Near pier'],
    ['video', 'take.mp4', 'Long take'],
  ]) {
    const video = type === 'video';
    await exec(runtime + '/ffmpeg', [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      hybrid ? (video ? 'testsrc2=s=640x360:r=24:d=8' : 'color=teal:s=640x360:r=24:d=1') :
      video ? 'testsrc2=s=320x180:r=24:d=2' : 'color=teal:s=320x180:r=24:d=2',
      ...(production&&video?['-f','lavfi','-i','aevalsrc=0.1*sin(2*PI*450*t):s=48000:d=8','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','-movflags','faststart']:video
        ? ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-an', '-movflags', 'faststart']
        : ['-frames:v', '1', '-update', '1']),
      dir + '/library/' + file,
    ]);
    logs.push({
      id: 'fixture-' + type,
      timestamp: stamp,
      completedAt: stamp,
      mediaUrl: '/library/' + file,
      mediaUrls: ['/library/' + file],
      type,
      status: 'success',
      prompt,
      modelId: 'fixture',
      modelName: 'Offline',
      provider: 'fixture',
    });
  }
  await fs.writeFile(dir + '/history.json', JSON.stringify({ logs }));
  await fs.copyFile(dir + '/library/pier.png', dir + '/library/opening.png');
  for (const file of ['prior.mp4', 'later.mp4'])
    await fs.copyFile(dir + '/library/take.mp4', dir + '/library/' + file);
  if(production)for(let i=1;i<=8;i++){
    for(const [src,ext] of [['pier.png','png'],['take.mp4','mp4']])
      await fs.copyFile(dir+'/library/'+src,dir+'/library/fixture-'+i+'.'+ext);
  }
  const env = {
    ...process.env,
    PATH: '/usr/bin:/bin',
    KIE_API_KEY: '',
    HF_CREDENTIALS: '',
    HF_API_KEY_ID: '',
    HF_API_KEY_SECRET: '',
  };
  for (const pass of [1, 2]) {
    await fs.writeFile(
      runtime + '/dist/benchmark.js',
      'window.mkVersion=' +
        JSON.stringify(version) +
        ';window.mkLLM=' +
        mock.address().port +
        ';window.mkPass=' +
        pass +
        ';\n' +
        (crossEngine?'window.mkSendCamera=window.fetch.bind(window,"http://127.0.0.1:'+mock.address().port+'/phone/'+cameraNonce+'");\n':'') +
        (demo?'window.mkDemo=true;\n':'')+
        extension + '\n' + ui,
    );
    await exec('/usr/bin/codesign', ['--force', '--sign', '-', app]);
    const { stdout } = await exec(
      app + '/Contents/MacOS/mediakie',
      ['--smoke-test', '--smoke-home', temp, '--smoke-port', String(port)],
      { cwd: temp, env, timeout: 110000 },
    );
    console.log(stdout.trim());
    if(pass===1&&crossEngine){
      assert(phoneTest,'The packaged receiver did not request the test phone');
      const phone=await phoneTest;
      if(phone.error)throw phone.error;
      console.log('WebRTC sender and packaged Mac receiver passed');
    }
    assert.match(stdout, camera ? /DONE NATIVE_CAMERA/ : hybrid ? /DONE NATIVE_HYBRID/ : references ? /DONE NATIVE_REFERENCES/ : /DONE NATIVE_FRAME/);
  }
  if(production){
    const streams=async file=>{
      const {stdout}=await exec(runtime+'/ffprobe',['-v','error','-show_entries','stream=codec_type,nb_frames,duration','-of','json',dir+'/library/'+file]);
      return JSON.parse(stdout).streams;
    };
    const copies=(await fs.readdir(dir+'/library')).filter(name=>/^reference-[a-f0-9]+\.mp4$/.test(name));
    assert.equal(copies.length,1);
    assert((await streams('take.mp4')).some(s=>s.codec_type==='audio'));
    const clip=await streams(copies[0]);
    assert.deepEqual(clip.map(v=>v.codec_type),['video']);
    assert.equal(Number(clip[0].nb_frames),120);
    console.log('Native edit input verified · exactly 120 frames, camera audio removed, original retains sound.');
    if(demo)console.log('Isolated app imported the verified 15s portable project and decoded its clips.');
  }
  if (references) assert.equal(requests.length, 0);
  else {
    assert.equal(requests.length, 2);
    assert.match(requests[0].timeline, /A weary traveler/);
    assert.equal(requests[1].directorNotes, 'เปิดประตูบ้าน');
  }
} catch (e) {
  if(phoneTest){
    const phone=await phoneTest;
    if(phone.error)console.error('Phone fixture:',phone.error.stdout?.slice(-400),phone.error.stderr?.slice(-500));
    else console.log('Phone reported a verified copy');
  }
  console.error(e.stdout?.slice(-1200) || e.message);
  if (e.stderr) console.error(e.stderr.slice(-556));
  process.exitCode = 1;
} finally {
  mock.close();
  await fs.rm(temp, { recursive: true, force: true, maxRetries: 3 });
}
