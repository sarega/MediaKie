import fs from 'node:fs/promises';
import path from 'node:path';
import type { Express } from 'express';

export interface StoragePaths {
  workspaceRoot: string;
  dataDir: string;
  projectsDir: string;
  sharedLibraryDir: string;
  archivesDir: string;
  customCacheDir: string | null;
  thumbnailsDir: string;
  sceneAnalysisDir: string;
  desktopAudioDir: string;
  previewCacheDir: string;
  renderScratchRoot: string;
  activeScratchSession?: string;
}

export function resolveStoragePaths(
  workspaceRoot: string,
  rawCustomCacheDir?: string,
  activeScratchSession?: string,
): StoragePaths {
  const root = path.resolve(workspaceRoot);
  const dataDir = path.join(root, 'data');
  const trimmedCache = rawCustomCacheDir?.trim() || '';
  const customCacheDir = trimmedCache ? path.resolve(trimmedCache) : null;
  const cacheBase = customCacheDir || dataDir;
  const scratchBase = customCacheDir || root;
  const previewCacheDir = customCacheDir
    ? path.join(customCacheDir, 'render-preview-cache')
    : path.join(root, '.render-preview-cache');

  return {
    workspaceRoot: root,
    dataDir,
    projectsDir: path.join(dataDir, 'projects'),
    sharedLibraryDir: path.join(dataDir, 'shared-library'),
    archivesDir: path.join(dataDir, 'archives'),
    customCacheDir,
    thumbnailsDir: path.join(cacheBase, 'thumbnails'),
    sceneAnalysisDir: path.join(cacheBase, 'scene-analysis'),
    desktopAudioDir: path.join(cacheBase, 'desktop-audio'),
    previewCacheDir,
    renderScratchRoot: path.join(scratchBase, '.render-scratch'),
    activeScratchSession,
  };
}

export async function measureDirBytes(dirPath: string): Promise<number> {
  let total = 0;
  let entries: import('node:fs').Dirent[];
  try {
    entries = await fs.readdir(dirPath, { withFileTypes: true });
  } catch {
    return 0;
  }
  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      total += await measureDirBytes(full);
    } else if (entry.isFile()) {
      try {
        const stat = await fs.lstat(full);
        total += stat.size;
      } catch {
        // Ignore files removed concurrently during render/cache churn.
      }
    }
  }
  return total;
}

async function countProjects(projectsDir: string): Promise<number> {
  try {
    const entries = await fs.readdir(projectsDir, { withFileTypes: true });
    return entries.filter((e) => e.isDirectory() && !e.name.startsWith('.')).length;
  } catch {
    return 0;
  }
}

async function clearDirectoryContents(dirPath: string, skipEntryName?: string): Promise<void> {
  let entries: import('node:fs').Dirent[];
  try {
    entries = await fs.readdir(dirPath, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (skipEntryName && entry.name === skipEntryName) continue;
    const full = path.join(dirPath, entry.name);
    try {
      await fs.rm(full, { recursive: true, force: true, maxRetries: 2 });
    } catch {
      // Ignore files locked by active OS processes.
    }
  }
}

export async function computeStorageInfo(paths: StoragePaths) {
  const [
    projectsBytes,
    sharedLibraryBytes,
    archivesBytes,
    thumbnailsBytes,
    sceneAnalysisBytes,
    desktopAudioBytes,
    previewCacheBytes,
    renderScratchBytes,
    projectCount,
  ] = await Promise.all([
    measureDirBytes(paths.projectsDir),
    measureDirBytes(paths.sharedLibraryDir),
    measureDirBytes(paths.archivesDir),
    measureDirBytes(paths.thumbnailsDir),
    measureDirBytes(paths.sceneAnalysisDir),
    measureDirBytes(paths.desktopAudioDir),
    measureDirBytes(paths.previewCacheDir),
    measureDirBytes(paths.renderScratchRoot),
    countProjects(paths.projectsDir),
  ]);

  const workspaceBytes = projectsBytes + sharedLibraryBytes + archivesBytes;
  const cacheBytes =
    thumbnailsBytes +
    sceneAnalysisBytes +
    desktopAudioBytes +
    previewCacheBytes +
    renderScratchBytes;

  return {
    workspaceDir: paths.workspaceRoot,
    dataDir: paths.dataDir,
    projectsDir: paths.projectsDir,
    sharedLibraryDir: paths.sharedLibraryDir,
    cacheDir: paths.customCacheDir || paths.dataDir,
    customCacheDir: paths.customCacheDir || '',
    projectCount,
    sizes: {
      projectsBytes,
      sharedLibraryBytes,
      archivesBytes,
      workspaceBytes,
      thumbnailsBytes,
      sceneAnalysisBytes,
      desktopAudioBytes,
      previewCacheBytes,
      renderScratchBytes,
      cacheBytes,
    },
  };
}

export async function clearStorageCaches(paths: StoragePaths) {
  const before = await computeStorageInfo(paths);
  const activeSessionName = paths.activeScratchSession
    ? path.basename(paths.activeScratchSession)
    : undefined;

  await Promise.all([
    clearDirectoryContents(paths.thumbnailsDir),
    clearDirectoryContents(paths.sceneAnalysisDir),
    clearDirectoryContents(paths.desktopAudioDir),
    clearDirectoryContents(paths.previewCacheDir),
    clearDirectoryContents(paths.renderScratchRoot, activeSessionName),
  ]);

  const after = await computeStorageInfo(paths);
  return {
    ok: true,
    freedBytes: Math.max(0, before.sizes.cacheBytes - after.sizes.cacheBytes),
    remainingCacheBytes: after.sizes.cacheBytes,
    info: after,
  };
}

export function installStorageInfo(
  app: Express,
  paths: StoragePaths,
  hooks?: { isBusy?: () => boolean; onClearCache?: () => void },
) {
  app.get('/api/storage/info', async (_req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      res.json(await computeStorageInfo(paths));
    } catch (error: any) {
      res.status(500).json({ error: error?.message || 'Unable to inspect storage paths' });
    }
  });

  app.post('/api/storage/clear-cache', async (_req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      if (hooks?.isBusy?.()) {
        return res.status(409).json({ error: 'A local export or preview render is currently running. Wait or cancel it before clearing cache.' });
      }
      const result = await clearStorageCaches(paths);
      hooks?.onClearCache?.();
      res.json(result);
    } catch (error: any) {
      res.status(500).json({ error: error?.message || 'Unable to clear cache' });
    }
  });
}
