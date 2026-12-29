// Run after the production build. Isolate every mutation, including the damaged files, in a disposable workspace.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {access, cp, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';

const serverFile = resolve('dist/server.cjs');
await access(serverFile);
const root = await mkdtemp(join(tmpdir(), 'mk-library-integrity-'));
const port = 39000 + Math.floor(Math.random() * 1000);
const base = 'http://127.0.0.1:' + port;
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWQAAAABJRU5ErkJggg==','base64');
const api = id => '/api/projects/' + id;
const file = (id, name) => join(root, 'data', 'projects', id, name);
let server;

async function start() {
  server = spawn(process.execPath, [serverFile], {
    cwd:root, stdio:['ignore','pipe','pipe'],
    env:{PATH:process.env.PATH, HOME:root, TMPDIR:root, TMP:root, TEMP:root,
      NODE_ENV:'production', HOST:'127.0.0.1', PORT:String(port)},
  });
  await new Promise((ready, reject) => {
    let output = '';
    const timer = setTimeout(() => reject(new Error('Server startup timeout: ' + output)), 15000);
    const chunk = data => {
      output = (output + data).slice(-4096);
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
async function request(route, body, status = 200, method = body === undefined ? 'GET' : 'POST') {
  const response = await fetch(base + route, {
    method, headers:{'Content-Type':'application/json'}, body:JSON.stringify(body), signal:AbortSignal.timeout(15000),
  });
  const text = await response.text();
  assert.equal(response.status, status, (body?.action || method) + ' ' + route + ' returned ' + response.status + ': ' + text.slice(0, 180));
  return JSON.parse(text);
}
const create = async name => (await request('/api/projects', {name})).project.id;
const catalog = id => request(api(id) + '/production');
const manager = id => request(api(id) + '/assets/manager');
async function importImage(id, name) {
  const result = await fetch(base + api(id) + '/assets/import', {
    method:'POST', body:png, headers:{
      'Content-Type':'image/png', 'X-File-Name':name, 'X-Library-Revision':String((await catalog(id)).revision),
    },
  });
  assert.equal(result.status, 200, await result.text());
  return (await manager(id)).assets.find(a => a.name === name);
}
async function saveReference(id, urls) {
  const log = {id:'fixture', timestamp:new Date().toISOString(), modelId:'local', modelName:'Local fixture',
    sourceMediaUrls:urls, type:'image', prompt:'Synthetic reference', status:'success'};
  await request(api(id) + '/history/fixture', {log}, 200, 'PUT');
}
async function checkMedia(url) {
  const response = await fetch(base + url);
  assert.equal(response.status, 200, url);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), png, url);
}
async function damage(path, content) {
  if (content === null) await rm(path);
  else await writeFile(path, content);
}

try {
  await cp('dist', join(root, 'dist'), {recursive:true});
  await start();
  const source = await create('Source');
  const consumer = await create('Consumer');
  const destination = await create('Move destination');
  const transfer = api(source) + '/assets/transfer';
  const local = await importImage(source, 'local.png');
  const other = await importImage(source, 'unassigned.png');
  await request(transfer, {action:'remove', assetIds:[other.id], revision:(await catalog(source)).revision});
  const master = (await request('/api/shared-library')).assets.find(a => a.id === other.globalAssetId);
  const references = [local.url, master.url];
  const sourceBefore = await catalog(source);
  const targetBefore = await catalog(destination);
  const plan = {assetIds:[local.id], revision:sourceBefore.revision};
  const move = {...plan, action:'move', targetProjectId:destination, targetRevision:targetBefore.revision};
  const remove = {...plan, action:'remove'};
  const cleanup = {assetIds:[master.id], includeOrphanFiles:false};
  const trash = {scope:'shared', sharedAssetIds:[master.id], revision:sourceBefore.revision};

  async function checkGuards(incomplete) {
    await request(transfer, move, 409);
    await request(transfer, remove, 409);
    await request(api(source) + '/assets/trash', {...plan,scope:'project'}, 409);
    await request(api(source) + '/assets/delete-many', plan, 409);
    await request('/api/shared-library/' + master.id, {}, 409, 'DELETE');
    await request(api(source) + '/assets/trash', trash, 409);
    const result = await request('/api/shared-library/cleanup', cleanup, incomplete ? 409 : 200);
    if (!incomplete) {
      assert.equal(result.removedCount, 0);
      assert.ok(result.skippedInUseIds.includes(master.id));
    }
    assert.deepEqual(await catalog(source), sourceBefore);
    assert.deepEqual(await catalog(destination), targetBefore);
    for (const url of references) await checkMedia(url);
    await access(join(root, 'data', 'shared-library', 'index', master.id + '.json'));
  }

  async function browseWithIncompleteUsage() {
    assert.ok((await request('/api/projects')).projects.some(project => project.id === source));
    const view = await manager(source);
    assert.equal(view.usageIncomplete, true);
    assert.deepEqual(view.assets.map(a => a.id), [local.id]);
    assert.ok(view.assets[0].usedBy.includes('Usage check incomplete'));
    assert.equal((await request('/api/shared-library')).usageIncomplete, true);
    assert.equal((await request('/api/shared-library/unused', undefined, 409)).error, 'Usage check incomplete');
  }

  // Keep the two causes independent. The only evidence of use lives either in
  // the unreadable history or in the layers of a project missing from the list.
  const layers = file(consumer, 'layers.json');
  for (const name of ['project.json', 'history.json']) {
    const metadata = name === 'project.json';
    if (metadata) await writeFile(layers, JSON.stringify({doc:{images:references}, undo:[], redo:[]}));
    else await saveReference(consumer, references);
    await checkGuards(false);
    const path = file(consumer, name);
    const backup = await readFile(path);
    const invalid = metadata ? JSON.stringify({id:'wrong-project',name:'Consumer'}) : '{"logs":null}';
    for (const content of ['{', invalid, null]) {
      const receiver = await create('Healthy copy destination');
      const copy = {...plan, action:'copy', targetProjectId:receiver, targetRevision:(await catalog(receiver)).revision};
      try {
        await damage(path, content);
        await browseWithIncompleteUsage();
        await checkGuards(true);
        assert.equal((await request(transfer, copy)).added, 1);
        const copyCatalog = await catalog(receiver);
        assert.equal(copyCatalog.assets.length, 1);
        await checkMedia(copyCatalog.assets[0].url);
        if (content === null) await assert.rejects(access(path), {code:'ENOENT'});
        else assert.equal(await readFile(path, 'utf8'), content, 'No silent repair of ' + name);
      } finally {
        await writeFile(path, backup);
      }
    }
    await checkGuards(false);
    if (metadata) await rm(layers);
  }

  // A history deletion can unlink generated media just like a direct removal.
  // Verify each route against both a saved layer and an unreadable layer.
  await request(api(consumer) + '/history', {logs:[]}, 200, 'PUT');
  const generated = await create('History source');
  const url = '/projects/' + generated + '/library/receipt.png';
  await writeFile(file(generated, 'library/receipt.png'), png);
  const log = {id:'receipt',type:'image',mediaUrl:url,status:'success',timestamp:new Date().toISOString()};
  await request(api(generated)+'/history/receipt',{log},200,'PUT');
  const before = await catalog(generated);
  for (const content of [JSON.stringify({doc:{url},undo:[],redo:[]}),'{']) {
    await writeFile(layers,content);
    await request(api(generated)+'/history/receipt',{},409,'DELETE');
    await request(api(generated)+'/history/delete-many',{logIds:[log.id]},409);
    await request(api(generated)+'/history',{},409,'DELETE');
    assert.deepEqual(await catalog(generated),before);
    await checkMedia(url);
  }
  await rm(layers);
  await request(api(generated)+'/history/receipt',{},200,'DELETE');
  assert.equal((await fetch(base+url)).status,404);

  // Neither startup nor normal listing may reinitialize a damaged project.
  await saveReference('default', references);
  await checkGuards(false);
  const meta = file('default', 'project.json');
  const history = file('default', 'history.json');
  const oldMeta = await readFile(meta);
  const oldHistory = await readFile(history);
  assert.deepEqual(JSON.parse(oldHistory).logs[0].sourceMediaUrls, references);
  for (const content of ['{', null]) {
    await damage(meta, content);
    await browseWithIncompleteUsage();
    assert.deepEqual(await readFile(history), oldHistory, 'Listing must preserve default history');
    await stop();
    await start();
    assert.deepEqual(await readFile(history), oldHistory, 'Startup must preserve default history');
    await browseWithIncompleteUsage();
    await checkGuards(true);
    assert.deepEqual(await readFile(history), oldHistory);
    if (content === null) await assert.rejects(access(meta), {code:'ENOENT'});
    else assert.equal(await readFile(meta,'utf8'),content);
    await writeFile(meta, oldMeta);
    await checkGuards(false);
  }
  // An old pre-project export must not silently replace unreadable current data.
  await stop();
  await writeFile(join(root,'data','history.json'),JSON.stringify({logs:[{id:'legacy'}]}));
  await writeFile(history,'{');
  await start();
  await browseWithIncompleteUsage();
  await request(api('default')+'/history',{logs:[]},409,'PUT');
  assert.equal(await readFile(history,'utf8'),'{');
  await writeFile(history,oldHistory);
  assert.equal((await manager(source)).usageIncomplete,false);
  await checkGuards(false);
  console.log('Library integrity: corrupt and missing project/history guards, healthy Copy and default history recovery passed.');
} finally {
  await stop();
  await rm(root, {recursive:true, force:true});
}
