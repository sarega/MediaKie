// Run after desktop:prepare on a Mac. The app server, WebKit cache and media are disposable.
import {execFile, spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdir, mkdtemp, rm, writeFile} from 'node:fs/promises';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {createInterface} from 'node:readline';
import {promisify} from 'node:util';
import assert from 'node:assert/strict';

assert.equal(process.platform, 'darwin', 'Requires AppKit and WebKit on macOS.');
const exec = promisify(execFile);
const runtime = name => resolve('src-tauri/runtime', name);
const temp = await mkdtemp(join(tmpdir(), 'mk-editor-keys-'));
const probe = join(temp, 'keys');
const project = join(temp, 'data/projects/default');
let server;
try {
  await exec('xcrun', ['clang', '-fobjc-arc', '-framework', 'Cocoa', '-framework', 'WebKit',
    'scripts/desktop/check-library-keys.m', '-o', probe]);
  await mkdir(join(project, 'library'), {recursive:true});
  const stamp = n => '2026-04-01T13:0' + n + ':00+07:00';
  await writeFile(join(project, 'project.json'), JSON.stringify({
    id:'default', name:'Library keys', updatedAt:stamp(0), createdAt:stamp(0),
  }));
  const logs = [];
  for (const [type, file, prompt, start, end] of [['image','pier.png','Pier',4,5], ['video','take.mp4','Long take',1,8]]) {
    await exec(runtime('ffmpeg'), ['-v','error','-f','lavfi','-i','color=teal:s=320x180:r=24:d=2',
      ...(type === 'video' ? ['-c:v','libx264','-pix_fmt','yuv420p'] : ['-frames:v','1','-update','1']),
      join(project, 'library', file)]);
    logs.push({id:type, type, prompt, status:'success', mediaUrl:'/library/'+file, timestamp:stamp(start),
      completedAt:stamp(end), modelId:'fixture', modelName:'Offline', provider:'fixture'});
  }
  await writeFile(join(project, 'history.json'), JSON.stringify({logs}));
  const listener = createServer().listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const port = listener.address().port;
  listener.close();
  await once(listener, 'close');
  server = spawn(runtime('node'), [runtime('server.cjs')], {
    cwd:temp, stdio:['pipe','pipe','inherit'],
    env:{PATH:'/usr/bin:/bin', HOME:temp, TMPDIR:temp, NODE_ENV:'production', MEDIAKIE_DESKTOP:'1',
      FFMPEG_PATH:runtime('ffmpeg'), FFPROBE_PATH:runtime('ffprobe'), PORT:String(port)},
  });
  const timeout = setTimeout(() => server.kill(), 60000);
  try {
    const lines = createInterface({input:server.stdout});
    let result;
    for await (const line of lines) {
      if (!line.startsWith('MK_READY ')) continue;
      const test = exec(probe, ['scripts/desktop/check-library-keys.js'], {timeout:45000});
      test.child.stdin.end('http://127.0.0.1:' + port + '/launch/' + line.slice(9));
      result = (await test.catch(error => {
        const steps = (error.stderr || '').split('\n').filter(line => line.startsWith('STEP '));
        throw Error([error.stdout || error.message.split('\n')[0], ...steps.slice(-3)].join('\n'));
      })).stdout.trim();
      break;
    }
    assert.match(result ?? '', /^PASS /, 'Key test did not complete.');
    console.log(result);
  } finally {
    clearTimeout(timeout);
  }
} finally {
  if (server && server.exitCode === null && server.signalCode === null) {
    const exit = once(server, 'exit');
    server.stdin.end();
    await exit;
  }
  await rm(temp, {recursive:true, force:true});
}
