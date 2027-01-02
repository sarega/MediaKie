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
const hybridPreview = mac && process.argv.includes('--hybrid-preview');
const videoCanvas = mac && process.argv.includes('--video-canvas');
const previewBuild = videoCanvas || hybridPreview || (mac && process.argv.includes('--media-pool'));
const identity = previewBuild
  ? JSON.parse(await readFile(new URL(videoCanvas?'./video-canvas-preview.json':hybridPreview?'./hybrid-preview.json':'./media-pool-preview.json', import.meta.url), 'utf8'))
  : { productName: 'Kai Media Studio', identifier: 'studio.mediakie.desktop' };
if (previewBuild) {
  assert.notEqual(identity.productName, 'Kai Media Studio');
  assert.notEqual(identity.identifier, 'studio.mediakie.desktop');
  // Keep Studio, LAN Sharing and Camera Link available while the preview is open.
  const preview = new URL(identity.build.frontendDist);
  assert.equal(preview.href, videoCanvas?'http://127.0.0.1:48457/':hybridPreview?'http://127.0.0.1:48447/':'http://127.0.0.1:48437/');
  assert.ok(![48361, 48362, 48367].includes(Number(preview.port)), 'Preview port conflicts with a Studio service');
}
if (!mac && process.platform !== 'win32') throw Error('Verify on macOS or Windows');
const base = await mkdtemp(join(mac ? '/private/tmp' : tmpdir(), 'Kai Media Studio package '));
const bundle = join(base, 'Kai Media Studio.app');
const binary = mac ? join(bundle, 'Contents/MacOS/mediakie') : join(base, 'mediakie.exe');
const env = { ...process.env, PATH: mac ? '/usr/bin:/bin' : join(process.env.SystemRoot, 'System32') };
const run = (...args) => exec(binary, ['--smoke-test', ...args], { cwd: base, env, timeout: 90000, windowsHide: true });
try {
  if (mac) {
    await cp(resolve('src-tauri/target/release/bundle/macos', identity.productName + '.app'), bundle, {
      recursive: true,
      verbatimSymlinks: true,
    });
    await exec('codesign', ['--verify', '--deep', '--strict', bundle]);
    const plist = join(bundle, 'Contents/Info.plist');
    const field = async (name) => (await exec('plutil', ['-extract', name, 'raw', plist])).stdout.trim();
    assert.equal(await field('CFBundleDisplayName'), identity.productName);
    assert.equal(await field('CFBundleIdentifier'), identity.identifier);
    const { version } = JSON.parse(await readFile('package.json', 'utf8'));
    assert.equal(await field('CFBundleShortVersionString'), version, 'App version differs from package.json');
    assert.equal(await field('CFBundleVersion'), version, 'Mac build number differs from package.json');
    for(const key of ['NSCameraUsageDescription','NSMicrophoneUsageDescription','NSSpeechRecognitionUsageDescription','NSLocalNetworkUsageDescription'])
      assert.ok((await field(key)).length>15,'Missing '+key);
    const icon = await field('CFBundleIconFile');
    const packaged = await readFile(join(bundle, 'Contents/Resources', icon));
    assert.ok(packaged.equals(await readFile('src-tauri/icons/icon.icns')), 'Unexpected Mac app icon');
    const profile = await mkdtemp(join(tmpdir(),'mk-ui-window-'));
    try {
      const args = ['--smoke-home', profile, '--smoke-window'];
      const first = await run(...args, '--smoke-resize', ...(previewBuild ? ['--smoke-app-origin'] : []));
      if (previewBuild) {
        assert.equal(first.stdout.match(/STUDIO PORT (\d+)/)?.[1], new URL(identity.build.frontendDist).port);
        console.log('Verified the packaged preview origin while using an isolated workspace.');
      }
      const saved = JSON.parse(await readFile(join(profile,'window-size.json'),'utf8'));
      assert.deepEqual(saved, {width:1076,height:681,maximized:false});
      const reopened = await run(...args);
      assert.match(reopened.stdout, /WINDOW 1076 681\b/);
      console.log('Window reopened at the resized logical dimensions of 1076 × 681.');
    } finally {
      await rm(profile, {recursive:true, force:true});
    }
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
  // CLI imports require an exact source. Only the interactive picker can confirm a resolved parent.
  await assert.rejects(run('--import-data', join(source, 'projects')), (error) =>
    error.code === 1 && (!mac || error.stderr.includes('Choose the data folder that contains projects')));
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
