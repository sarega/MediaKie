import fs from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { validateStudio } from '../src/models/production';
const run = promisify(execFile);
const json = async (file: string) => JSON.parse(await fs.readFile(file, 'utf8'));
async function hash(file: string) {
  const h = createHash('sha256');
  for await (const chunk of createReadStream(file)) h.update(chunk);
  return h.digest('hex');
}
async function present(file: string) {
  try {
    await fs.lstat(file);
    return true;
  } catch (e: any) {
    if (e.code === 'ENOENT') return false;
    throw e;
  }
}
// Invoked by the locked desktop host before service startup, never by an HTTP endpoint.
export async function importWorkspace(source: string, dest: string) {
  if (await present(dest)) throw Error('Desktop data already exists. Import only into a fresh workspace.');
  const root = await fs.realpath(source);
  const parent = await fs.realpath(path.dirname(dest));
  if (parent === root || parent.startsWith(root + path.sep)) throw Error('Nested workspace');
  const stage = await fs.mkdtemp(path.join(parent, '.migration-'));
  const manifest = new Map<string, string>();
  async function copy(relative: string) {
    const file = path.join(root, relative),
      target = path.join(stage, relative);
    const stat = await fs.lstat(file);
    if (stat.isDirectory()) {
      await fs.mkdir(target, { mode: 0o700 });
      for (const name of await fs.readdir(file)) await copy(path.join(relative, name));
    } else if (stat.isFile()) {
      await fs.copyFile(file, target, 1);
      await fs.chmod(target, 0o600);
      manifest.set(relative, await hash(target));
    } else throw Error('Migration requires regular files and directories');
  }
  let media = 0,
    projects = 0;
  async function verify(url: string, kind: string, project: string) {
    if (!url.startsWith('/')) return;
    const prefix = project === 'default' ? '/library/' : '/projects/' + project + '/library/';
    const shared = url.startsWith('/shared-library/');
    if (!shared && !url.startsWith(prefix)) throw Error('Unknown local media path');
    const name = decodeURIComponent(url.slice(shared ? 16 : prefix.length));
    if (!name || /[\\/]/.test(name) || name === '..') throw Error('Invalid media name');
    const relative = shared
      ? path.join('shared-library', 'media', name)
      : path.join('projects', project, 'library', name);
    if (!manifest.has(relative)) throw Error('Missing media in workspace');
    if (kind !== 'archive') {
      const result = await run(
        process.env.FFPROBE_PATH || 'ffprobe',
        [
          '-v',
          'error',
          '-protocol_whitelist',
          'file,pipe',
          '-show_entries',
          'stream=codec_type',
          '-of',
          'json',
          path.join(stage, relative),
        ],
        { timeout: 30000 },
      );
      if (!JSON.parse(result.stdout).streams.some((s) => s.codec_type === (kind === 'audio' ? 'audio' : 'video')))
        throw Error('Unreadable media stream');
    }
    media++;
  }
  try {
    for (const name of ['projects', 'shared-library', 'archives', '.default-archived', 'model-manager.json', 'providers.json', 'generation-jobs.json']) {
      if (name === 'projects' || (await present(path.join(root, name)))) await copy(name);
    }
    for (const dir of await fs.readdir(path.join(stage, 'projects'), { withFileTypes: true })) {
      if (!dir.isDirectory()) continue;
      const base = path.join(stage, 'projects', dir.name);
      if ((await json(path.join(base, 'project.json'))).id !== dir.name) throw Error('Project identity mismatch');
      projects++;
      const file = path.join(base, 'production.json');
      if (await present(file)) {
        const data = await json(file);
        if (data.schemaVersion !== 1 || !Number.isSafeInteger(data.revision))
          throw Error('Unsupported library version');
        if (data.studio) validateStudio(data.studio, data.assets);
        for (const a of data.assets) await verify(a.url, a.kind, dir.name);
      }
    }
    if (!projects) throw Error('No projects to migrate');
    for (const [name, digest] of manifest) {
      if (name.startsWith(path.join('shared-library', 'index') + path.sep) && name.endsWith('.json')) {
        const item = await json(path.join(stage, name));
        if (item.available) await verify(item.url, item.kind, '');
      }
      if ((await hash(path.join(root, name))) !== digest) throw Error('Source changed during migration');
    }
    if (await present(dest)) throw Error('Workspace created during migration');
    await fs.rename(stage, dest);
    return { projects, media, files: manifest.size };
  } finally {
    await fs.rm(stage, { recursive: true, force: true });
  }
}
