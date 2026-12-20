// Run the packaged host outside the checkout with no installed Node/FFmpeg on PATH.
// Smoke mode gives each invocation a separate temporary workspace.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const exec = promisify(execFile);
const mac = process.platform === 'darwin';
if (!mac && process.platform !== 'win32') throw Error('Verify on macOS or Windows');
const base = await mkdtemp(join(mac ? '/private/tmp' : tmpdir(), 'MediaKie package '));
const bundle = join(base, 'MediaKie.app');
const binary = mac ? join(bundle, 'Contents/MacOS/mediakie') : join(base, 'mediakie.exe');
const env = { ...process.env, PATH: mac ? '/usr/bin:/bin' : join(process.env.SystemRoot, 'System32') };
const run = (...args) => exec(binary, ['--smoke-test', ...args], { cwd: base, env, timeout: 90000, windowsHide: true });
try {
  if (mac) {
    await cp(resolve('src-tauri/target/release/bundle/macos/MediaKie.app'), bundle, {
      recursive: true,
      verbatimSymlinks: true,
    });
    await exec('codesign', ['--verify', '--deep', '--strict', bundle]);
  } else {
    await cp(resolve('src-tauri/target/release/mediakie.exe'), binary);
    await cp(resolve('src-tauri/runtime'), join(base, 'runtime'), { recursive: true });
  }
  const source = join(base, 'Web data ทดสอบ');
  const project = join(source, 'projects', 'default');
  await mkdir(project, { recursive: true });
  const meta = join(project, 'project.json');
  const original = JSON.stringify({ id: 'default', name: 'Sample' });
  await writeFile(meta, original);
  await run('--import-data', source);
  assert.equal(await readFile(meta, 'utf8'), original);
  await writeFile(join(project, 'production.json'), JSON.stringify({ schemaVersion: 99, revision: 1, assets: [] }));
  await assert.rejects(run('--import-data', source), (error) => error.code === 1);
  assert.equal(await readFile(meta, 'utf8'), original);
  await run();
  console.log(
    'Packaged host passed isolated launch, valid copy and invalid schema rejection with spaced Unicode paths.',
  );
} finally {
  await rm(base, { recursive: true, force: true, maxRetries: 4 });
}
