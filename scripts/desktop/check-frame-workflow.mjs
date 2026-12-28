// Run after a Mac app build. Only the isolated test copy is instrumented and signed.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

assert.equal(process.platform, 'darwin', 'Requires the macOS app bundle.');
const exec = promisify(execFile);
const { version } = JSON.parse(await fs.readFile('package.json', 'utf8'));
const source = path.resolve('src-tauri/target/release/bundle/macos/Kai Media Studio.app');
const references = process.argv.includes('--references');
const extension = references ? await fs.readFile(new URL('./check-reference-workflow.js', import.meta.url), 'utf8') : '';
const ui = await fs.readFile(new URL('./check-frame-workflow.js', import.meta.url), 'utf8');
const requests = [];
const mock = createServer(async (req, res) => {
  try {
    let raw = '';
    for await (const chunk of req) raw += chunk;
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
  await new Promise((done) => probe.close(done));
  await fs.cp(source, app, { recursive: true, verbatimSymlinks: true });
  await exec('codesign', ['--verify', '--deep', '--strict', app]);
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
      video ? 'testsrc2=s=320x180:r=24:d=2' : 'color=teal:s=320x180:r=24:d=2',
      ...(video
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
        extension + '\n' + ui,
    );
    await exec('/usr/bin/codesign', ['--force', '--sign', '-', app]);
    const { stdout } = await exec(
      app + '/Contents/MacOS/mediakie',
      ['--smoke-test', '--smoke-home', temp, '--smoke-port', String(port)],
      { cwd: temp, env, timeout: 110000 },
    );
    console.log(stdout.trim());
    assert.match(stdout, references ? /DONE NATIVE_REFERENCES/ : /DONE NATIVE_FRAME/);
  }
  if (references) assert.equal(requests.length, 0);
  else {
    assert.equal(requests.length, 2);
    assert.match(requests[0].timeline, /A weary traveler/);
    assert.equal(requests[1].directorNotes, 'เปิดประตูบ้าน');
  }
} catch (e) {
  console.error(e.stdout?.slice(-1200) || e.message);
  if (e.stderr) console.error(e.stderr.slice(-556));
  process.exitCode = 1;
} finally {
  mock.close();
  await fs.rm(temp, { recursive: true, force: true, maxRetries: 3 });
}
