import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';

type PreviewMetadata = {
  recipeSignature: string;
  renderedDuration: number;
  clipDurations: number[];
};
type Manifest = PreviewMetadata & {key: string; files: Record<string, number>};
const isKey = (name: string) => /^[a-f0-9]{64}$/.test(name);
const fileNames = (count: number) => ['preview.mp4', ...Array.from({length: count}, (_, i) => `clip-${i}.mp4`)];

async function linkOrCopy(source: string, target: string) {
  try { await fs.link(source, target); }
  catch { await fs.copyFile(source, target, fs.constants.COPYFILE_FICLONE); }
}

// Completed renders survive the render service and desktop scratch session.
// Only verified files are published, and session links keep playback independent
// of eviction from the persistent cache.
export function createRenderedPreviewCache(directory: string, maxBytes = 2 * 1024 ** 3, maxEntries = 64) {
  let tail = Promise.resolve();
  const serialized = <T>(task: () => Promise<T>): Promise<T> => {
    const next = tail.then(task);
    tail = next.then(() => {}, () => {});
    return next;
  };
  const initialize = async () => {
    await fs.mkdir(directory, {recursive: true, mode: 0o700});
    if (!(await fs.lstat(directory)).isDirectory()) throw Error('Invalid preview cache directory');
  };
  const read = async (key: string): Promise<Manifest> => {
    const dir = path.join(directory, key);
    if (!(await fs.lstat(dir)).isDirectory()) throw Error('Invalid preview cache entry');
    const manifest = path.join(dir, 'manifest.json');
    if (!(await fs.lstat(manifest)).isFile()) throw Error('Invalid preview manifest');
    const value: Manifest = JSON.parse(await fs.readFile(manifest, 'utf8'));
    if (value.key !== key || typeof value.recipeSignature !== 'string' || !Number.isFinite(value.renderedDuration) ||
        !Array.isArray(value.clipDurations) || value.clipDurations.length > 1000 ||
        !value.clipDurations.every(n => Number.isFinite(n) && n > 0)) throw Error('Invalid preview metadata');
    for (const name of fileNames(value.clipDurations.length)) {
      const stat = await fs.lstat(path.join(dir, name));
      if (!stat.isFile() || stat.size === 0 || stat.size !== value.files?.[name]) throw Error('Incomplete cached preview');
    }
    return value;
  };
  const prune = async (protectedKey: string) => {
    const entries: {key: string; bytes: number; used: number}[] = [];
    for (const entry of await fs.readdir(directory, {withFileTypes: true})) {
      if (!entry.isDirectory() || !isKey(entry.name)) continue;
      const dir = path.join(directory, entry.name);
      try {
        const value = await read(entry.name);
        entries.push({key: entry.name, bytes: Object.values(value.files).reduce((sum, bytes) => sum + bytes, 0), used: (await fs.stat(dir)).mtimeMs});
      } catch { await fs.rm(dir, {recursive: true, force: true}).catch(() => {}); }
    }
    entries.sort((a, b) => a.used - b.used);
    let bytes = entries.reduce((sum, entry) => sum + entry.bytes, 0), count = entries.length;
    for (const entry of entries) {
      if (bytes <= maxBytes && count <= maxEntries) break;
      if (entry.key === protectedKey) continue;
      await fs.rm(path.join(directory, entry.key), {recursive: true, force: true});
      bytes -= entry.bytes;
      count--;
    }
  };
  return {
    restore(key: string, target: string, expected: PreviewMetadata) {
      return serialized(async () => {
        if (!isKey(key)) return null;
        try {
          await initialize();
          const value = await read(key);
          if (value.recipeSignature !== expected.recipeSignature ||
              value.clipDurations.length !== expected.clipDurations.length ||
              value.clipDurations.some((duration, i) => Math.abs(duration - expected.clipDurations[i]) > 1e-6) ||
              Math.abs(value.renderedDuration - expected.renderedDuration) > 0.05) return null;
          for (const name of fileNames(value.clipDurations.length)) await linkOrCopy(path.join(directory, key, name), path.join(target, name));
          const now = new Date(); await fs.utimes(path.join(directory, key), now, now).catch(() => {});
          return {renderedDuration: value.renderedDuration, clipDurations: value.clipDurations, previewBytes: Object.values(value.files).reduce((sum, size) => sum + size, 0)};
        } catch { return null; }
      });
    },
    remember(key: string, source: string, metadata: PreviewMetadata) {
      return serialized(async () => {
        if (!isKey(key)) return;
        await initialize();
        const files: Record<string, number> = {};
        for (const name of fileNames(metadata.clipDurations.length)) files[name] = (await fs.stat(path.join(source, name))).size;
        if (Object.values(files).reduce((sum, size) => sum + size, 0) > maxBytes) return;
        const temporary = path.join(directory, '.pending-' + randomUUID());
        const destination = path.join(directory, key);
        await fs.mkdir(temporary, {mode: 0o700});
        try {
          for (const name of Object.keys(files)) await linkOrCopy(path.join(source, name), path.join(temporary, name));
          await fs.writeFile(path.join(temporary, 'manifest.json'), JSON.stringify({...metadata, key, files}), {mode: 0o600});
          // An invalid or incomplete older entry can be replaced safely.
          await fs.rm(destination, {recursive: true, force: true});
          await fs.rename(temporary, destination);
          await prune(key);
        } finally { await fs.rm(temporary, {recursive: true, force: true}); }
      });
    },
  };
}
