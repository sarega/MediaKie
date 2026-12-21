// Run only with an explicitly selected local project directory. All writes are disposable.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { cp, mkdir, mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { createServer } from 'node:net';
import { createInterface } from 'node:readline';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { importWorkspace } from '../../providers/desktop-import.ts';
import { newSequence, switchSequence } from '../../src/models/namedSequences.ts';

const input = process.argv[2];
if (!input) throw Error('Usage: node --import tsx scripts/desktop/check-real-workspace.mjs /path/to/project');
const sourceProject = resolve(input);
const id = basename(sourceProject);
if (!/^(default|p_[a-zA-Z0-9_-]+)$/.test(id)) throw Error('Expected a project directory');
const metadata = join(sourceProject, 'production.json');
const sourceHash = createHash('sha256').update(await readFile(metadata)).digest('hex');
const temp = await mkdtemp(join(tmpdir(), 'mk-real-project-'));
const host = join(temp, 'host');
const runtime = resolve('src-tauri/runtime');
const executable = (name) => join(runtime, name + (process.platform === 'win32' ? '.exe' : ''));
let child;

async function freePort() {
  const listener = createServer().listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const port = listener.address().port;
  listener.close();
  await once(listener, 'close');
  return port;
}

async function open() {
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  child = spawn(executable('node'), [join(runtime, 'server.cjs')], {
    cwd: host,
    env: {
      ...process.env,
      MEDIAKIE_DESKTOP: '1', NODE_ENV: 'production', PORT: String(port), HOST: '127.0.0.1',
      FFMPEG_PATH: executable('ffmpeg'), FFPROBE_PATH: executable('ffprobe'),
    },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let stderr = '';
  child.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-2000); });
  const lines = createInterface({ input: child.stdout });
  const key = await Promise.race([
    (async () => {
      for await (const line of lines) if (line.startsWith('MK_READY ')) return line.slice(9);
      throw Error('Desktop service exited before readiness: ' + stderr.slice(-300));
    })(),
    new Promise((_, reject) => {
      const timer = setTimeout(() => reject(Error('Desktop service startup timed out')), 30000);
      timer.unref();
    }),
  ]);
  const launch = await fetch(`${base}/launch/${key}`, { redirect: 'manual' });
  assert.equal(launch.status, 303);
  const cookie = launch.headers.get('set-cookie')?.split(';')[0];
  assert.ok(cookie);
  return async (route, body) => {
    const res = await fetch(`${base}/api/projects/${encodeURIComponent(id)}${route}`, {
      method: body === undefined ? 'GET' : 'PUT',
      headers: { cookie, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!res.ok) throw Error(`${route} ${res.status}: ${(await res.text()).slice(0, 240)}`);
    return res.json();
  };
}

async function stop() {
  if (!child) return;
  const current = child;
  child = undefined;
  if (current.exitCode === null && current.signalCode === null) {
    const finished = once(current, 'exit');
    current.stdin.end();
    await Promise.race([finished, new Promise((_, reject) => {
      const timer = setTimeout(() => reject(Error('Desktop service failed to stop')), 7000);
      timer.unref();
    })]);
  }
}

try {
  assert.ok((await stat(sourceProject)).isDirectory());
  const staged = join(temp, 'source', 'projects', id);
  await cp(sourceProject, staged, { recursive: true, errorOnExist: true, force: false });
  await mkdir(host);
  const migrated = await importWorkspace(join(temp, 'source'), join(host, 'data'));
  assert.equal(migrated.projects, 1);
  let call = await open();
  const before = await call('/production');
  assert.ok(before.studio?.sequence);
  const originalClips = before.studio.sequence.clips.length;
  const previous = before.studio.savedSequences?.length || 0;
  const name = 'Desktop QA session';
  const fresh = newSequence(before.studio, 'desktop_qa_session', name);
  assert.equal(fresh.sequence.clips.length, 0);
  assert.equal(fresh.savedSequences?.length, previous + 1);
  const saved = await call('/studio', { revision: before.revision, studio: fresh });
  assert.equal(saved.studio.activeSequence.name, name);
  await stop();
  call = await open();
  const reopened = await call('/production');
  assert.equal(reopened.studio.activeSequence.name, name);
  assert.equal(reopened.studio.sequence.clips.length, 0);
  const returned = switchSequence(reopened.studio, 'main');
  assert.equal(returned.sequence.clips.length, originalClips);
  const switched = await call('/studio', { revision: reopened.revision, studio: returned });
  await stop();
  call = await open();
  const final = await call('/production');
  assert.equal(final.revision, switched.revision);
  assert.equal(final.studio.sequence.clips.length, originalClips);
  assert.equal(final.studio.savedSequences?.find(s => s.id === 'desktop_qa_session')?.sequence.clips.length, 0);
  assert.equal(createHash('sha256').update(await readFile(metadata)).digest('hex'), sourceHash);
  console.log(JSON.stringify({ migratedProjects: migrated.projects, originalClips, newSessionClips: 0, reopenedTwice: true, sourceUnchanged: true }));
} finally {
  try { await stop(); } finally { await rm(temp, { recursive: true, force: true, maxRetries: 4 }); }
}
