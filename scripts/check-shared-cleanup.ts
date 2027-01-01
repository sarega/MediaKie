import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { installProductionLibrary } from '../providers/production-library';
import { emptyStudio, type ProductionLibrary } from '../src/models/assets';

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mediakie-shared-cleanup-'));

try {
  const sharedDir = path.join(root, 'shared-library');
  const projectsRoot = path.join(root, 'projects');
  const projectDirFor = (id: string) => path.join(projectsRoot, id);
  const libraryDirFor = (id: string) => path.join(projectsRoot, id, 'library');

  const png1x1 = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==',
    'base64',
  );
  const bigDummy = Buffer.alloc(4096, 0x42);

  // Create two projects: proj-active and proj-archived
  for (const [id, name] of [
    ['proj-active', 'Active Film'],
    ['proj-archived', 'Archived Film'],
  ] as const) {
    await fs.mkdir(libraryDirFor(id), { recursive: true });
    await fs.writeFile(path.join(projectDirFor(id), 'project.json'), JSON.stringify({ id, name }));
  }

  // Write media files
  await fs.writeFile(path.join(libraryDirFor('proj-active'), 'active-only.png'), png1x1);
  await fs.writeFile(path.join(libraryDirFor('proj-archived'), 'archived-only.png'), bigDummy);
  await fs.writeFile(path.join(libraryDirFor('proj-archived'), 'shared-used.png'), png1x1);

  const now = new Date().toISOString();
  const activeCatalog: ProductionLibrary = {
    schemaVersion: 1,
    revision: 1,
    assets: [
      {
        id: 'a-active-only',
        name: 'active-only.png',
        kind: 'image',
        role: 'other',
        source: 'imported',
        url: '/projects/proj-active/library/active-only.png',
        tags: [],
        metadata: { bytes: png1x1.length },
        createdAt: now,
      },
    ],
    studio: emptyStudio(),
  };
  const archivedCatalog: ProductionLibrary = {
    schemaVersion: 1,
    revision: 1,
    assets: [
      {
        id: 'a-archived-only',
        name: 'archived-only.png',
        kind: 'image',
        role: 'other',
        source: 'imported',
        url: '/projects/proj-archived/library/archived-only.png',
        tags: [],
        metadata: { bytes: bigDummy.length },
        createdAt: now,
      },
      {
        id: 'a-shared-used',
        name: 'shared-used.png',
        kind: 'image',
        role: 'character',
        source: 'imported',
        url: '/projects/proj-archived/library/shared-used.png',
        tags: [],
        metadata: { bytes: png1x1.length },
        createdAt: now,
      },
    ],
    studio: emptyStudio(),
  };
  await fs.writeFile(path.join(projectDirFor('proj-active'), 'production.json'), JSON.stringify(activeCatalog));
  await fs.writeFile(path.join(projectDirFor('proj-archived'), 'production.json'), JSON.stringify(archivedCatalog));

  let activeProjectList = [
    { id: 'proj-active', name: 'Active Film' },
    { id: 'proj-archived', name: 'Archived Film' },
  ];

  const handlers = new Map<string, Function>();
  const mockApp = {
    use: () => {},
    get: (r: string, ...fns: Function[]) => handlers.set('GET ' + r, fns[fns.length - 1]),
    put: (r: string, ...fns: Function[]) => handlers.set('PUT ' + r, fns[fns.length - 1]),
    post: (r: string, ...fns: Function[]) => handlers.set('POST ' + r, fns[fns.length - 1]),
    patch: (r: string, ...fns: Function[]) => handlers.set('PATCH ' + r, fns[fns.length - 1]),
    delete: (r: string, ...fns: Function[]) => handlers.set('DELETE ' + r, fns[fns.length - 1]),
  };

  installProductionLibrary(mockApp as any, {
    projectDir: projectDirFor,
    sharedDir,
    listProjects: async () => activeProjectList,
    libraryDir: libraryDirFor,
    libraryUrl: (id, name) => `/projects/${id}/library/${name}`,
    projectId: (raw) => (typeof raw === 'string' && activeProjectList.some((p) => p.id === raw) ? raw : null),
    readHistory: async () => [],
    writeHistoryFile: async () => {},
    lock: async (_id, task) => task(),
    resolveFile: (url) => {
      const m = url.match(/^\/projects\/([^/]+)\/library\/([^/?#]+)$/);
      return m ? path.join(libraryDirFor(m[1]), m[2]) : null;
    },
    hideJobs: async () => {},
    inputReferences: async () => [],
    fetchRemote: async () => ({ buffer: png1x1, contentType: 'image/png' }),
  });

  const invoke = async (routeKey: string, req: { params?: Record<string, string>; body?: any } = {}) => {
    const handler = handlers.get(routeKey);
    assert.ok(handler, `Missing route handler: ${routeKey}`);
    let status = 200;
    let payload: any;
    const res = {
      status(code: number) {
        status = code;
        return this;
      },
      json(v: any) {
        payload = v;
        return this;
      },
    };
    await handler({ params: req.params || {}, body: req.body || {} }, res);
    return { status, payload };
  };

  // 1. Load shared library to sync both projects into shared-library
  const initialShared = await invoke('GET /api/shared-library');
  assert.equal(initialShared.status, 200);
  assert.equal(initialShared.payload.assets.length, 3);
  const sharedUsedMaster = initialShared.payload.assets.find((a: any) => a.name === 'shared-used.png');
  const archivedOnlyMaster = initialShared.payload.assets.find((a: any) => a.name === 'archived-only.png');
  const activeOnlyMaster = initialShared.payload.assets.find((a: any) => a.name === 'active-only.png');
  assert.ok(sharedUsedMaster && archivedOnlyMaster && activeOnlyMaster);

  // 2. Attach shared-used.png into proj-active (so proj-active depends on it!)
  const attachRes = await invoke('POST /api/projects/:projectId/assets/attach-shared', {
    params: { projectId: 'proj-active' },
    body: { assetIds: [sharedUsedMaster.id] },
  });
  assert.equal(attachRes.status, 200);

  // 3. Archive & delete proj-archived (it is no longer in activeProjectList / projects/)
  activeProjectList = [{ id: 'proj-active', name: 'Active Film' }];
  await fs.rm(projectDirFor('proj-archived'), { recursive: true, force: true });

  // Also plant a stray unindexed file in shared-library/media
  const strayName = 'shared_' + 'f'.repeat(64) + '.png';
  await fs.writeFile(path.join(sharedDir, 'media', strayName), Buffer.alloc(1024, 0x11));

  // 4. Scan unused shared assets
  const scanRes = await invoke('GET /api/shared-library/unused');
  assert.equal(scanRes.status, 200);
  assert.equal(scanRes.payload.activeProjectCount, 1);
  assert.equal(scanRes.payload.totalSharedCount, 3);
  assert.equal(scanRes.payload.inUseCount, 2, 'active-only.png and shared-used.png must BOTH be protected');
  assert.equal(scanRes.payload.unusedCount, 1, 'only archived-only.png should be unused');
  assert.equal(scanRes.payload.unused[0].id, archivedOnlyMaster.id);
  assert.equal(scanRes.payload.unused[0].sizeBytes, bigDummy.length);
  assert.equal(scanRes.payload.orphanFilesCount, 1);
  assert.equal(scanRes.payload.orphanFilesBytes, 1024);

  // A saved setup keeps its local inputs as well as shared masters whose
  // local attachment is temporarily missing. Neither one is on a timeline.
  const saved=await invoke('PUT /api/projects/:projectId/studio',{
    params:{projectId:'proj-active'},body:{revision:attachRes.payload.revision,studio:{...emptyStudio(),shootingTakes:{
      snapshots:[{snapshotId:'take',requestId:'job',sequenceId:'main',shotId:'s',target:'V1',fps:24,anchorFrame:0,requestRange:[0,120],
        directionText:'shot',compiledPrompt:'shot',manifest:[{assetId:'a-active-only'}],
        bundle:{sharedAssetIds:[archivedOnlyMaster.id],director:{},ratio:'16:9',plan:{version:1,fps:24,durationFrames:120,tracks:[]}}}],
      jobs:[{snapshotId:'take',requestId:'job',status:'ready',outputAssetIds:[attachRes.payload.attached[sharedUsedMaster.id]],insertedClipIds:[]}],
    }}}
  });
  assert.equal(saved.status,200);
  const pinnedScan=await invoke('GET /api/shared-library/unused');
  assert.equal(pinnedScan.payload.unusedCount,0);
  const protectedResult=await invoke('POST /api/shared-library/cleanup',{body:{assetIds:[archivedOnlyMaster.id]}});
  assert.equal(protectedResult.payload.removedCount,0);
  for(const id of ['a-active-only',attachRes.payload.attached[sharedUsedMaster.id]]){
    const denied=await invoke('POST /api/projects/:projectId/assets/delete-many',{
      params:{projectId:'proj-active'},body:{revision:saved.payload.revision,assetIds:[id]},
    });
    assert.equal(denied.status,409);
    assert.match(denied.payload.error,/Shooting bundles/);
  }
  const cleared=await invoke('PUT /api/projects/:projectId/studio',{
    params:{projectId:'proj-active'},body:{revision:saved.payload.revision,studio:emptyStudio()},
  });
  assert.equal(cleared.status,200);

  // 5. Attempt to cleanup ALL 3 IDs (including 2 in-use!) + stray orphan file
  const unreviewed=await invoke('POST /api/shared-library/cleanup',{body:{assetIds:[archivedOnlyMaster.id]}});
  assert.equal(unreviewed.status,409);
  const stale=await invoke('POST /api/shared-library/cleanup',{body:{scanVersion:pinnedScan.payload.scanVersion,assetIds:[archivedOnlyMaster.id]}});
  assert.equal(stale.status,409);
  const review=await invoke('GET /api/shared-library/unused');
  const cleanupRes = await invoke('POST /api/shared-library/cleanup', {
    body: {
      assetIds: [archivedOnlyMaster.id, activeOnlyMaster.id, sharedUsedMaster.id],
      scanVersion:review.payload.scanVersion,orphanNames:[strayName],includeOrphanFiles: true,
    },
  });
  assert.equal(cleanupRes.status, 200);
  assert.equal(cleanupRes.payload.removedCount, 1);
  assert.deepEqual(cleanupRes.payload.removedIds, [archivedOnlyMaster.id]);
  assert.equal(cleanupRes.payload.skippedInUseIds.length, 2, 'in-use assets must be skipped server-side');
  assert.equal(cleanupRes.payload.removedOrphanFilesCount, 1);
  assert.equal(cleanupRes.payload.freedBytes, bigDummy.length + 1024);

  // Verify archived-only.png media + index are gone and NO .removed tombstone left behind
  assert.equal(
    await fs.stat(path.join(sharedDir, 'index', archivedOnlyMaster.id + '.json')).catch(() => null),
    null,
  );
  assert.equal(
    await fs.stat(path.join(sharedDir, 'index', archivedOnlyMaster.id + '.json.removed')).catch(() => null),
    null,
  );
  assert.equal(
    await fs.stat(path.join(sharedDir, 'media', archivedOnlyMaster.id + '.png')).catch(() => null),
    null,
  );
  assert.equal(await fs.stat(path.join(sharedDir, 'media', strayName)).catch(() => null), null);

  // Verify active-only.png and shared-used.png are intact
  assert.ok(await fs.stat(path.join(sharedDir, 'media', activeOnlyMaster.id + '.png')));
  assert.ok(await fs.stat(path.join(sharedDir, 'media', sharedUsedMaster.id + '.png')));

  // 6. Re-scan must report 0 unused and 0 stray files
  const rescanRes = await invoke('GET /api/shared-library/unused');
  assert.equal(rescanRes.status, 200);
  assert.equal(rescanRes.payload.inUseCount, 2);
  assert.equal(rescanRes.payload.unusedCount, 0);
  assert.equal(rescanRes.payload.orphanFilesCount, 0);

  console.log('Shared Library Cleanup: scan, active-project protection (including cross-project attached assets), server-side TOCTOU guard, and stray file purge passed.');
} finally {
  await fs.rm(root, { recursive: true, force: true });
}
