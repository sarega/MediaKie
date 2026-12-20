import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, rm, writeFile, stat } from 'node:fs/promises';
import { tmpdir, platform, cpus } from 'node:os';
import { join, resolve } from 'node:path';
import { hardwareEncode } from '../../providers/desktop-encode.ts';
const run = promisify(execFile);
const binary = resolve('src-tauri/runtime/ffmpeg' + (platform() === 'win32' ? '.exe' : ''));
const dir = await mkdtemp(join(tmpdir(), 'mk-long-'));
const results = [];
try {
  const hw = await hardwareEncode(binary, 1920, 1080, false, new AbortController().signal);
  const sw = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p'];
  for (const args of [sw, hw, hw, sw].filter(Boolean)) {
    const out = join(dir, 'out.mp4');
    const t = performance.now();
    await run(binary, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=1920x1080:r=30:d=30', ...args, out]);
    const ms = performance.now() - t;
    results.push({ encoder: args[1], ms, bytes: (await stat(out)).size });
  }
  console.log(results);
  await writeFile(
    'docs/benchmarks/A5_ENCODE_' + platform() + '.json',
    JSON.stringify({ cpu: cpus()[0]?.model, results }, null, 2) + '\n',
  );
} finally {
  await rm(dir, { recursive: true, force: true });
}
