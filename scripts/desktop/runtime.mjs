// Pack only shipped browser assets, the production API bundle and its executable dependencies.
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import {
  mkdir,
  copyFile,
  cp,
  chmod,
  readFile,
  writeFile,
  rename,
  rm,
  mkdtemp,
  realpath,
  readdir,
} from 'node:fs/promises';
import { join, resolve, basename, dirname } from 'node:path';
import { platform, arch } from 'node:os';
const mac = platform() === 'darwin';
if (!mac && platform() !== 'win32') throw Error('Build desktop runtime on macOS or Windows');
const exe = (name) => (mac ? name : name + '.exe');
const run = (bin, args) => execFileSync(bin, args, { encoding: 'utf8' });
const output = resolve('src-tauri/runtime');
const stage = await mkdtemp(resolve('src-tauri/.runtime-'));
const copied = new Map();
async function bundle(source, name) {
  const target = join(stage, name);
  const original = await realpath(source);
  if (copied.has(name)) {
    if (copied.get(name) !== original) throw Error('Dependency filename conflict ' + name);
    return;
  }
  copied.set(name, original);
  if (mac && name === 'node' && run('lipo', ['-archs', original]).trim().includes(' ')) {
    run('lipo', [original, '-thin', arch() === 'arm64' ? 'arm64' : 'x86_64', '-output', target]);
  } else await copyFile(original, target);
  await chmod(target, 0o755);
  if (!mac) return;
  const deps = run('otool', ['-L', target])
    .split('\n')
    .slice(name.endsWith('.dylib') ? 2 : 1)
    .map((line) => line.trim().split(' (compatibility')[0])
    .filter(Boolean);
  const changes = [];
  for (const dep of deps) {
    if (dep.startsWith('/usr/lib/') || dep.startsWith('/System/Library/')) continue;
    const path = dep.replace('@loader_path', dirname(original));
    await bundle(path, basename(dep));
    changes.push('-change', dep, '@loader_path/' + basename(dep));
  }
  if (name.endsWith('.dylib')) changes.push('-id', '@loader_path/' + name);
  if (changes.length) run('install_name_tool', [...changes, target]);
  run('codesign', ['--force', '--sign', '-', target]);
}
try {
  await mkdir(join(stage, 'dist'));
  for (const f of await readdir('dist')) {
    if (f.endsWith('.cjs') || f.endsWith('.map')) continue;
    await cp(join('dist', f), join(stage, 'dist', f), { recursive: true });
  }
  await readFile(join(stage, 'dist/index.html'));
  await build({
    entryPoints: ['server.ts'],
    platform: 'node',
    target: 'node22',
    format: 'cjs',
    bundle: true,
    define: { 'process.env.NODE_ENV': '"production"' },
    outfile: join(stage, 'server.cjs'),
  });
  await bundle(process.execPath, exe('node'));
  for (const name of ['ffmpeg', 'ffprobe']) {
    const source =
      process.env[name.toUpperCase() + '_PATH'] ||
      run(mac ? 'which' : 'where', [exe(name)])
        .trim()
        .split(/\r?\n/)[0];
    await bundle(source, exe(name));
    run(join(stage, exe(name)), ['-version']);
  }
  await writeFile(
    join(stage, 'runtime.json'),
    JSON.stringify({ platform: platform(), arch: arch(), node: process.version, files: [...copied.keys()] }),
  );
  await rm(output, { recursive: true, force: true });
  await rename(stage, output);
  console.log('Desktop runtime ready:', copied.size, 'binaries');
} finally {
  await rm(stage, { recursive: true, force: true });
}
