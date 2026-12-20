import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

// The desktop host holds its workspace lock throughout startup and rendering.
// Never sweep the shared OS temp folder, project data or unmarked directories.
export async function renderScratch(home: string) {
  const root = path.join(home, '.render-scratch');
  await fs.mkdir(root, { recursive: true, mode: 0o700 });
  if (!(await fs.lstat(root)).isDirectory()) throw Error('Invalid desktop render directory');
  for (const entry of await fs.readdir(root, { withFileTypes: true })) {
    if (!entry.isDirectory() || !/^session-[a-f0-9-]{36}$/.test(entry.name)) continue;
    const dir = path.join(root, entry.name);
    const marker = path.join(dir, '.kai-render-v1');
    try {
      if (!(await fs.lstat(marker)).isFile() || await fs.readFile(marker, 'utf8') !== entry.name) continue;
      await fs.rm(dir, { recursive: true, force: true, maxRetries: 3 });
    } catch (error: any) {
      // Windows may still have a file open. Leave it for the next launch.
      if (error.code !== 'ENOENT') console.warn('Could not clean previous render scratch', error.code);
    }
  }
  const name = 'session-' + randomUUID();
  const session = path.join(root, name);
  await fs.mkdir(session, { mode: 0o700 });
  await fs.writeFile(path.join(session, '.kai-render-v1'), name, { flag: 'wx', mode: 0o600 });
  return session;
}
