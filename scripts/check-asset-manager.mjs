import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {cp, lstat, mkdtemp, readdir, readFile, rename, rm, stat, symlink, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';

const directory = await mkdtemp(join(tmpdir(), 'mk-asset-manager-'));
const port = 38000 + Math.floor(Math.random() * 1000);
const base = 'http://127.0.0.1:' + port;
const disk = url => join(directory, 'data', url);
let server;
async function start() {
  server = spawn(process.execPath, [resolve('dist/server.cjs')], {
    cwd: directory,
    env: {
      PATH: process.env.PATH, HOME: directory, TMPDIR: directory, TMP: directory, TEMP: directory,
      NODE_ENV: 'production', HOST: '127.0.0.1', PORT: String(port),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  await new Promise((ready, reject) => {
    let output = '';
    const timer = setTimeout(() => reject(new Error('Server startup timeout: ' + output)), 10000);
    const chunk = data => {
      output += data;
      if (output.includes('Server running on ' + base)) {clearTimeout(timer); ready();}
    };
    server.stdout.on('data', chunk);
    server.stderr.on('data', chunk);
    server.once('error', error => {clearTimeout(timer); reject(error);});
    server.once('exit', code => {clearTimeout(timer); reject(new Error('Server exited ' + code + ': ' + output));});
  });
}
async function stop() {
  if (!server || server.exitCode !== null || server.signalCode !== null) return;
  const closed = once(server, 'exit');
  server.kill('SIGTERM');
  await closed;
}
async function request(route, body, method = 'POST', status = 200) {
  const response = await fetch(base + route, body === undefined ? {} : {
    method, headers: {'Content-Type':'application/json'}, body: JSON.stringify(body),
  });
  const text = await response.text();
  assert.equal(response.status, status, route + ' returned ' + response.status + ': ' + text.slice(0, 240));
  return JSON.parse(text);
}
const create = async name => (await request('/api/projects', {name})).project.id;
const api = id => '/api/projects/' + id;
const catalog = id => request(api(id) + '/production');
const manager = id => request(api(id) + '/assets/manager');
const transfer = (id, body, status) => request(api(id) + '/assets/transfer', body, 'POST', status);
const masters = async () => (await request('/api/shared-library')).assets;
function counts(result, added, removed, alreadyPresent) {
  assert.deepEqual([result.added, result.removed, result.alreadyPresent], [added, removed, alreadyPresent]);
}
async function inode(url) {
  const file = await stat(disk(url), {bigint:true});
  assert.ok(file.isFile());
  return [file.dev, file.ino];
}
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWQAAAABJRU5ErkJggg==','base64');
const gif = Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==','base64');

try {
  await cp('dist', join(directory, 'dist'), {recursive:true});
  await start();
  const source = await create('Source');
  const edit = await create('Edit');
  const archive = await create('Archive');
  for (const [extension, body] of [['png', png], ['gif', gif]]) {
    const upload = await fetch(base + api(source) + '/assets/import', {
      method:'POST', body, headers:{
        'Content-Type':'image/' + extension, 'X-File-Name':'frame.' + extension,
        'X-Library-Revision':String((await catalog(source)).revision),
      },
    });
    assert.equal(upload.status, 200, await upload.text());
  }
  const first = await manager(source);
  const revision = (await catalog(source)).revision;
  const target = first.projects.find(p => p.id === edit);
  assert.equal(target.name, 'Edit');
  assert.equal(target.revision, (await catalog(edit)).revision);
  assert.deepEqual((await manager(edit)).assets, [], 'The manager only lists members of the named project');
  assert.equal(first.assets.length, 2);
  const [free, protectedAsset] = first.assets;
  const assetIds = first.assets.map(a => a.id);
  for (const item of first.assets) {
    assert.deepEqual(item.projectIds, [source]);
    assert.deepEqual(item.usedBy, []);
    assert.ok(item.globalAssetId);
  }

  // Both revisions matter. A stale move must leave both catalogs untouched.
  const plan = {action:'move', assetIds, revision, targetProjectId:edit, targetRevision:target.revision};
  const before = await catalog(source);
  await transfer(source, {...plan, revision:revision - 1}, 409);
  await transfer(source, {...plan, targetRevision:target.revision + 1}, 409);
  assert.deepEqual(await catalog(source), before);
  assert.deepEqual((await catalog(edit)).assets, []);

  await transfer(source,{...plan,targetProjectId:source},400);
  await transfer(source,{...plan,targetProjectId:'other-project-that-does-not-exist'},400);
  await transfer(source,{...plan,assetIds:[assetIds[0],'missing']},409);
  // A Layer Editor in another project still refers to a path in the source.
  const layers=disk('/projects/'+archive+'/layers.json');
  await writeFile(layers,JSON.stringify({base:free.url+'?rev=7'}));
  assert.ok((await manager(source)).assets.find(a=>a.id===free.id).usedBy.includes('Layers'));
  await transfer(source,plan,409);
  await rm(layers);
  // Fail after creating the first hard link. No partial catalog or loose file.
  const backup=disk(protectedAsset.url)+'.missing';
  await rename(disk(protectedAsset.url),backup);
  await transfer(source,plan,409);
  assert.deepEqual(await readdir(disk('/projects/'+edit+'/library')),[]);
  assert.deepEqual((await catalog(edit)).assets,[]);
  await rename(backup,disk(protectedAsset.url));
  assert.deepEqual(await catalog(source),before);

  // A hidden use in an inactive sequence blocks the entire move/remove, but still permits Copy.
  const sequence = {clips:[], audio:[], ratio:'16:9', resolution:'720p', fps:24};
  const studio = {brief:'', look:'', defaultReferenceAssetIds:[], scenes:[], shots:[], sequence,
    activeSequence:{id:'active', name:'Current'},
    savedSequences:[{id:'saved', name:'Earlier', sequence:{...sequence,
      clips:[{id:'still', assetId:protectedAsset.id, start:0, end:3, volume:1}]}}]};
  const saved = await request(api(source) + '/studio', {revision, studio}, 'PUT');
  const usage = (await manager(source)).assets;
  assert.deepEqual(usage.find(a => a.id === free.id).usedBy, []);
  assert.ok(usage.find(a => a.id === protectedAsset.id).usedBy.length > 0);
  await transfer(source, {...plan, revision:saved.revision}, 409);
  await transfer(source, {action:'remove', assetIds, revision:saved.revision}, 409);
  assert.deepEqual(await catalog(source), saved);
  assert.deepEqual((await catalog(edit)).assets, []);

  const copy = {...plan, action:'copy', revision:saved.revision};
  counts(await transfer(source, copy), 2, 0, 0);
  const copied = await catalog(edit);
  counts(await transfer(source, {...copy, targetRevision:copied.revision}), 0, 0, 2);
  assert.deepEqual((await catalog(edit)).assets, copied.assets);
  assert.equal(copied.assets.length, 2);
  const members = (await manager(edit)).assets;
  for (const item of first.assets) {
    const linked = members.find(a => a.globalAssetId === item.globalAssetId);
    assert.deepEqual(new Set(linked.projectIds), new Set([source, edit]));
    assert.deepEqual(linked.usedBy, [], 'Usage belongs to the source project only');
    assert.notEqual(linked.url, item.url, 'Each project needs its own durable path');
    assert.deepEqual(await inode(linked.url), await inode(item.url), 'Copy should reuse underlying media');
  }
  const attached = await request(api(archive) + '/assets/attach-shared', {assetIds:[free.globalAssetId]});
  assert.deepEqual(await inode(attached.assets[0].url), await inode(free.url), 'Legacy attach must reuse media too');
  await request('/api/shared-library/' + free.globalAssetId, {}, 'DELETE', 409);

  // One item already exists at the destination. Preserve its local ID and remove both source memberships.
  const released = await request(api(source) + '/studio', {
    revision:(await catalog(source)).revision, studio:{...studio, savedSequences:[]},
  }, 'PUT');
  counts(await transfer(source, {...plan, revision:released.revision, targetProjectId:archive, targetRevision:attached.revision}), 1, 2, 1);
  assert.deepEqual((await manager(source)).assets, []);
  const moved = (await manager(archive)).assets;
  assert.equal(moved.length, 2);
  assert.equal(moved.find(a => a.globalAssetId === free.globalAssetId).id, attached.assets[0].id);
  for (const item of moved) {
    assert.deepEqual(new Set(item.projectIds), new Set([edit, archive]));
    assert.deepEqual(await inode(item.url), await inode(members.find(a => a.globalAssetId === item.globalAssetId).url));
  }
  for (const id of [edit, archive]) {
    const current = await catalog(id);
    counts(await transfer(id, {action:'remove', assetIds:current.assets.map(a => a.id), revision:current.revision}), 0, 2, 0);
    assert.deepEqual((await catalog(id)).assets, []);
    if (id === edit) await request('/api/shared-library/' + free.globalAssetId, {}, 'DELETE', 409);
  }
  const index=await request('/api/shared-library');
  assert.equal(index.memberships[free.globalAssetId],undefined,'Old origin must not count as a membership');
  const unassigned = await masters();
  assert.deepEqual(new Set(unassigned.map(a => a.id)), new Set(first.assets.map(a => a.globalAssetId)));
  for (const master of unassigned) assert.equal((await fetch(base + master.url)).status, 200);

  // Moving one generated output must not rewrite its siblings or resurrect it from Activity on restart.
  const urls = ['one', 'two'].map(name => '/projects/' + source + '/library/' + name + '.png');
  for (const url of urls) await writeFile(disk(url), png);
  const log = {id:'mock-output', timestamp:new Date().toISOString(), modelId:'fixture', modelName:'Fixture',
    prompt:'local fixture', type:'image', status:'success', mediaUrl:urls[0], mediaUrls:urls};
  const history = api(source) + '/history';
  await request(history + '/' + log.id, {log}, 'PUT');
  const generated = await catalog(source);
  const chosen = generated.assets.find(a => a.url === urls[0]);
  const originalHistory = await request(history);
  counts(await transfer(source, {action:'move', assetIds:[chosen.id], revision:generated.revision,
    targetProjectId:edit, targetRevision:(await catalog(edit)).revision}), 1, 1, 0);
  await stop();
  await start();
  assert.deepEqual(await request(history), originalHistory, 'Move preserves generation receipts');
  assert.deepEqual((await catalog(source)).assets.map(a => a.url), [urls[1]]);
  assert.deepEqual((await manager(source)).assets.map(a => a.url), [urls[1]]);
  const imported = (await catalog(edit)).assets;
  assert.equal(imported.length, 1);
  assert.deepEqual(Buffer.from(await (await fetch(base + imported[0].url)).arrayBuffer()), png);
  // Two simultaneous moves with identical revisions may only commit once.
  const active=await catalog(edit);
  const racePlan={action:'move',assetIds:[imported[0].id],revision:active.revision,
    targetProjectId:archive,targetRevision:(await catalog(archive)).revision};
  const both=await Promise.all([0,1].map(()=>fetch(base+api(edit)+'/assets/transfer',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(racePlan),
  })));
  assert.deepEqual(both.map(r=>r.status).sort(),[200,409]);
  assert.equal((await catalog(archive)).assets.length,1);
  const latestIndex=await request('/api/shared-library');
  assert.deepEqual(latestIndex.memberships[imported[0].globalAssetId],[archive]);
  assert.equal(latestIndex.assets.find(m=>m.id===imported[0].globalAssetId).originProjectId,source);
  // Old versions could delete just the shared entry. The manager must keep
  // the surviving local file, and restore it only when requested.
  const legacyMaster=latestIndex.assets.find(m=>m.id===imported[0].globalAssetId);
  const legacyIndex=disk('/shared-library/index/'+legacyMaster.id+'.json');
  const sharedUrl='/shared-library/media/'+legacyMaster.url.split('/').pop();
  const sharedFile=disk(sharedUrl);
  const localMember=(await catalog(archive)).assets[0];
  await rm(legacyIndex);
  await rm(sharedFile);
  await writeFile(legacyIndex+'.removed','removed');
  const detached=await manager(archive);
  assert.ok(detached.assets[0].usedBy.includes('Restore shared link'));
  const repair=api(archive)+'/assets/restore-link';
  const rev=(await catalog(archive)).revision;
  const restore=(status=200)=>request(repair,{assetId:localMember.id,revision:rev},'POST',status);
  await request(repair,{assetId:localMember.id,revision:rev+1},'POST',409);
  await restore();
  assert.deepEqual((await manager(archive)).assets[0].usedBy,[]);
  const originalInode=await inode(localMember.url);
  assert.deepEqual(await inode(sharedUrl),originalInode);

  // Lose only the index. Reopening the app and retrying repair must reuse
  // both existing paths and publish the same shared ID exactly once.
  await stop();
  await rm(legacyIndex);
  await start();
  assert.ok((await manager(archive)).assets[0].usedBy.includes('Restore shared link'));
  await restore();
  await restore();
  assert.deepEqual((await manager(archive)).assets[0].usedBy,[]);
  assert.deepEqual(await inode(sharedUrl),originalInode);
  assert.deepEqual((await masters()).filter(m=>m.id===legacyMaster.id&&m.available).map(m=>m.url),[legacyMaster.url]);

  // A same-size impostor or a symlink must not be adopted or overwritten.
  await rm(legacyIndex);
  await rm(sharedFile);
  const other=Buffer.from(png);
  other[0]^=1;
  await writeFile(sharedFile,other);
  await restore(409);
  await assert.rejects(stat(legacyIndex),{code:'ENOENT'});
  assert.deepEqual(await readFile(sharedFile),other);
  await rm(sharedFile);
  if(process.platform!=='win32'){
    await symlink(disk(localMember.url),sharedFile);
    await restore(409);
    assert.ok((await lstat(sharedFile)).isSymbolicLink());
    await assert.rejects(stat(legacyIndex),{code:'ENOENT'});
    await rm(sharedFile);
  }

  // Older catalogs may have an independent copy with identical bytes.
  await writeFile(sharedFile,png);
  const copyInode=await inode(sharedUrl);
  assert.notDeepEqual(copyInode,originalInode);
  await restore();
  assert.deepEqual(await inode(sharedUrl),copyInode);
  assert.deepEqual(await inode(localMember.url),originalInode);
  assert.deepEqual(await readFile(disk(localMember.url)),png);
  assert.deepEqual((await manager(archive)).assets[0].usedBy,[]);

  // /library is served from default even in an unrelated project's layer.
  const defaultCatalog=await catalog('default');
  const upload=await fetch(base+api('default')+'/assets/import',{
    method:'POST',body:png,headers:{'Content-Type':'image/png','X-File-Name':'Default.png',
      'X-Library-Revision':String(defaultCatalog.revision)},
  });
  assert.equal(upload.status,200);
  const main=await upload.json();
  const photo=main.assets[0];
  assert.ok(photo.url.startsWith('/library/'));
  await writeFile(layers,JSON.stringify({background:photo.url+'?rev=2'}));
  const drop={action:'remove',assetIds:[photo.id],revision:main.revision};
  await transfer('default',drop,409);
  assert.deepEqual(Buffer.from(await (await fetch(base+photo.url)).arrayBuffer()),png);
  await writeFile(layers,'{');
  assert.ok((await manager('default')).assets[0].usedBy.includes('Usage check incomplete'));
  await transfer('default',drop,409);
  await rm(layers);
  await transfer('default',drop);
  // Keep the source export receipt accessible while still allowing a media-only Copy.
  const exportCatalog=await catalog(archive);
  exportCatalog.assets[0].sequenceManifestUrl='/projects/'+archive+'/library/sequence-fixture.json';
  await writeFile(disk('/projects/'+archive+'/production.json'),JSON.stringify(exportCatalog));
  assert.ok((await manager(archive)).assets[0].usedBy.includes('Sequence export receipt'));
  await transfer(archive,{action:'remove',assetIds:[localMember.id],revision:exportCatalog.revision},409);
  counts(await transfer(archive,{action:'copy',assetIds:[localMember.id],revision:exportCatalog.revision,
    targetProjectId:edit,targetRevision:(await catalog(edit)).revision}),1,0,0);
  assert.equal((await catalog(edit)).assets[0].sequenceManifestUrl,undefined);
  console.log('Project asset manager: membership, hard links, atomic transfer, usage, stale edits and history passed.');
} finally {
  await stop();
  await rm(directory, {recursive:true, force:true});
}
