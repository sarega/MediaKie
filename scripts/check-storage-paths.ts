import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  clearStorageCaches,
  computeStorageInfo,
  resolveStoragePaths,
} from '../providers/storage-info';

async function main() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mk-storage-paths-'));
  try {
    // 1. Default layout (no custom cache dir) matches legacy workspace paths
    const wsDefault = path.join(root, 'ws-default');
    const def = resolveStoragePaths(wsDefault);
    assert.equal(def.customCacheDir, null);
    assert.equal(def.dataDir, path.join(wsDefault, 'data'));
    assert.equal(def.thumbnailsDir, path.join(wsDefault, 'data', 'thumbnails'));
    assert.equal(def.desktopAudioDir, path.join(wsDefault, 'data', 'desktop-audio'));
    assert.equal(def.previewCacheDir, path.join(wsDefault, '.render-preview-cache'));
    assert.equal(def.renderScratchRoot, path.join(wsDefault, '.render-scratch'));

    // 2. Custom cache dir isolates all 5 caches outside data/
    const wsCustom = path.join(root, 'ws-custom');
    const cacheCustom = path.join(root, 'fast-ssd-cache');
    const activeSession = path.join(cacheCustom, '.render-scratch', 'session-active');
    const staleSession = path.join(cacheCustom, '.render-scratch', 'session-stale');
    const custom = resolveStoragePaths(wsCustom, cacheCustom, activeSession);
    assert.equal(custom.customCacheDir, cacheCustom);
    assert.equal(custom.thumbnailsDir, path.join(cacheCustom, 'thumbnails'));
    assert.equal(custom.desktopAudioDir, path.join(cacheCustom, 'desktop-audio'));
    assert.equal(custom.sceneAnalysisDir, path.join(cacheCustom, 'scene-analysis'));
    assert.equal(custom.previewCacheDir, path.join(cacheCustom, 'render-preview-cache'));
    assert.equal(custom.renderScratchRoot, path.join(cacheCustom, '.render-scratch'));

    // Populate workspace projects/library + caches
    await fs.mkdir(path.join(custom.projectsDir, 'film-1', 'library'), { recursive: true });
    await fs.mkdir(path.join(custom.projectsDir, 'film-2'), { recursive: true });
    await fs.mkdir(path.join(custom.sharedLibraryDir, 'media'), { recursive: true });
    await fs.mkdir(custom.thumbnailsDir, { recursive: true });
    await fs.mkdir(custom.desktopAudioDir, { recursive: true });
    await fs.mkdir(custom.previewCacheDir, { recursive: true });
    await fs.mkdir(activeSession, { recursive: true });
    await fs.mkdir(staleSession, { recursive: true });

    await fs.writeFile(path.join(custom.projectsDir, 'film-1', 'project.json'), '{"id":"film-1"}');
    await fs.writeFile(path.join(custom.projectsDir, 'film-1', 'library', 'clip.mp4'), Buffer.alloc(4096, 1));
    await fs.writeFile(path.join(custom.sharedLibraryDir, 'media', 'shared_a.png'), Buffer.alloc(2048, 2));
    await fs.writeFile(path.join(custom.thumbnailsDir, 't1.jpg'), Buffer.alloc(1024, 3));
    await fs.writeFile(path.join(custom.desktopAudioDir, 'a1.pcm'), Buffer.alloc(2048, 4));
    await fs.writeFile(path.join(custom.previewCacheDir, 'p1.mp4'), Buffer.alloc(3072, 5));
    await fs.writeFile(path.join(activeSession, 'live.mp4'), Buffer.alloc(512, 6));
    await fs.writeFile(path.join(staleSession, 'old.mp4'), Buffer.alloc(1536, 7));

    const before = await computeStorageInfo(custom);
    assert.equal(before.projectCount, 2);
    assert.equal(before.sizes.projectsBytes, '{"id":"film-1"}'.length + 4096);
    assert.equal(before.sizes.sharedLibraryBytes, 2048);
    assert.equal(before.sizes.cacheBytes, 1024 + 2048 + 3072 + 512 + 1536);

    // 3. Clear caches removes thumbnails/audio/preview/stale-scratch, keeps active session & projects intact!
    const cleared = await clearStorageCaches(custom);
    assert.equal(cleared.ok, true);
    assert.equal(cleared.freedBytes, 1024 + 2048 + 3072 + 1536);
    assert.equal(cleared.remainingCacheBytes, 512);

    // Projects and shared library completely untouched
    const projectStat = await fs.stat(path.join(custom.projectsDir, 'film-1', 'library', 'clip.mp4'));
    assert.equal(projectStat.size, 4096);
    const sharedStat = await fs.stat(path.join(custom.sharedLibraryDir, 'media', 'shared_a.png'));
    assert.equal(sharedStat.size, 2048);
    // Active scratch session preserved, stale removed
    const activeStat = await fs.stat(path.join(activeSession, 'live.mp4'));
    assert.equal(activeStat.size, 512);
    await assert.rejects(() => fs.stat(staleSession));

    console.log('Storage paths, isolation, and safe cache clearing checks passed.');
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
