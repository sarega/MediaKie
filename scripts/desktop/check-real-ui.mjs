// Exercise session creation and reopen in a packaged Mac WebView with copied local media.
import assert from 'node:assert/strict';
import { spawn, execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { promisify, isDeepStrictEqual } from 'node:util';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { arch, cpus, release, tmpdir, totalmem } from 'node:os';
import { basename, join, resolve } from 'node:path';

if (process.platform !== 'darwin') throw Error('Run this UI check on macOS');
const source = resolve(process.argv[2] || '');
const id = basename(source);
if (!process.argv[2] || !/^(default|p_[a-zA-Z0-9_-]+)$/.test(id))
  throw Error('Usage: node scripts/desktop/check-real-ui.mjs /path/to/data/projects/project-id');
const metadata = join(source, 'production.json');
const original = await readFile(metadata);
const before = JSON.parse(original);
const originalClips = before.studio?.sequence?.clips?.length;
if (typeof originalClips !== 'number' || before.studio.savedSequences?.some(s => s.name === 'Desktop UI QA edit'))
  throw Error('Select a project with a timeline and no Desktop UI QA edit session');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const temp = await mkdtemp(join(tmpdir(), 'mk-ui-'));
const home = temp;
const app = join(temp, 'Kai Media Studio.app');
const rollback = process.argv.includes('--rollback');
const guides = process.argv.includes('--guide-roundtrip');
if(guides && (rollback || !before.studio.sequence.shooting))throw Error('Expected guide export fixture');
const previous = join(temp, 'Previous.app');
const binary = bundle => join(bundle, 'Contents/MacOS/mediakie');
const injection = bundle => join(bundle, 'Contents/Resources/runtime/dist/benchmark.js');
const run = promisify(execFile);
const listener = createServer().listen(0, '127.0.0.1');
await once(listener, 'listening');
const port = listener.address().port;
listener.close();
await once(listener, 'close');

async function launch(bundle, args, expected, timeout = 120000) {
  const child = spawn(binary(bundle), ['--smoke-test', '--smoke-home', home, '--smoke-port', String(port), ...args], {
    cwd: temp,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stdout = '', stderr = '';
  child.stdout.on('data', chunk => { stdout += chunk; });
  child.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-2500); });
  const timer = setTimeout(() => child.kill('SIGKILL'), timeout);
  try {
    const [code, signal] = await new Promise(resolve => child.once('exit', (c, s) => resolve([c, s])));
    if (code !== 0 || !stdout.includes(expected))
      throw Error(`Mac UI check ${expected} failed: code=${code} signal=${signal} ${stdout.slice(-600)} ${stderr.slice(-400)}`);
  } finally { clearTimeout(timer); }
}

try {
  await cp(source, join(temp, 'source', 'projects', id), { recursive: true, errorOnExist: true, force: false });
  await cp(resolve('src-tauri/target/release/bundle/macos/Kai Media Studio.app'), app, {
    recursive: true, verbatimSymlinks: true,
  });
  const builds = {};
  if (rollback) {
    await cp('/Applications/Kai Media Studio.app', previous, {recursive:true,verbatimSymlinks:true});
    for (const [name,bundle] of [['previous',previous],['candidate',app]]) {
      await run('codesign', ['--verify','--deep','--strict',bundle]);
      builds[name]=hash(await readFile(binary(bundle)));
    }
    assert.notEqual(builds.previous,builds.candidate,'Need distinct builds');
  }
  const order = rollback ? [previous,app,previous,app,previous] : Array(5).fill(app);
  await launch(order[0], ['--import-data', join(temp, 'source')], '');
  const ui = await readFile('scripts/desktop/check-real-ui.js', 'utf8');
  const stages = guides ? [6,7,8] : [1,2,3,4,5];
  for (const [index,stage] of stages.entries()) {
    const bundle=order[index];
    await writeFile(injection(bundle),
      `window.mkUiStage=${stage};window.mkUiProject=${JSON.stringify(id)};window.mkOriginalClips=${originalClips};\n${ui}`);
    await run('codesign', ['--force', '--sign', '-', bundle]);
    await launch(bundle, [], `DONE stage${stage}`);
  }
  const final = JSON.parse(await readFile(join(home, 'data', 'projects', id, 'production.json')));
  if(guides)assert.ok(isDeepStrictEqual(final.studio.sequence.shooting,before.studio.sequence.shooting),'Plan changed');
  else assert.equal(final.studio.activeSequence.id, 'main');
  assert.ok(isDeepStrictEqual(final.studio.sequence.clips,before.studio.sequence.clips),'Clip records changed');
  if(!guides)assert.equal(final.studio.savedSequences.find(s => s.name === 'Desktop UI QA edit').sequence.clips.length, 0);
  assert.equal(hash(await readFile(metadata)), hash(original));
  const result = { platform: process.platform, osRelease: release(), architecture: arch(),
    cpu: cpus()[0]?.model, memoryBytes: totalmem(), importedProjects: 1, originalClips, uiRestarts: stages.length-1,
    ...(rollback ? {builds,stageOrder:order.map(b=>b===previous?'previous':'candidate'),exactClipRecords:true} : {}),
    ...(guides ? {roundTripTrackMute:true,originalPlanRestored:true,modeSwitches:6} :
      {finalSequence:'main',draftRecoveredAfterFailedSave:true}), sourceUnchanged:true };
  if (process.env.MK_REPORT) await writeFile(process.env.MK_REPORT, JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(result));
} finally {
  await rm(temp, { recursive: true, force: true, maxRetries: 4 });
}
