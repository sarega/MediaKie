import assert from 'node:assert/strict';
import { cp, mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const root = process.cwd();
const port = 35100 + Math.floor(Math.random() * 900);
const base = `http://127.0.0.1:${port}`;
const directory = await mkdtemp(path.join(os.tmpdir(), 'mediakie-transfer-'));
await cp(path.join(root, 'dist'), path.join(directory, 'dist'), { recursive: true });
const disk = (...parts) => path.join(directory, 'data', ...parts);
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=', 'base64');

const server = spawn(process.execPath, [path.join(root, 'dist/server.cjs')], {
  cwd: directory,
  env: { ...process.env, NODE_ENV: 'production', HOST: '127.0.0.1', PORT: String(port), KIE_API_KEY: '', HF_CREDENTIALS: '', HF_API_KEY_ID: '', HF_API_KEY_SECRET: '' },
  stdio: ['ignore', 'pipe', 'pipe'],
});

const ready = new Promise((resolve, reject) => {
  let output = '';
  const timer = setTimeout(() => reject(new Error(output || 'Server startup timeout')), 10000);
  const chunk = (buf) => {
    output += buf.toString();
    if (output.includes('Server running on ' + base)) {
      clearTimeout(timer);
      resolve();
    }
  };
  server.stdout.on('data', chunk);
  server.stderr.on('data', chunk);
  server.once('exit', (code) => {
    clearTimeout(timer);
    reject(new Error(`Server exited ${code}\n${output}`));
  });
});

async function reqJson(url, body, method = body ? 'POST' : 'GET') {
  const res = await fetch(`${base}${url}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`${method} ${url} failed (${res.status}): ${data.error || JSON.stringify(data)}`);
  return data;
}

try {
  await ready;

  // 1. Create source project A and generated media, then attach to project B via Shared Library.
  const projA = (await reqJson('/api/projects', { name: 'Origin Film' })).project;
  const projB = (await reqJson('/api/projects', { name: 'Transfer Film' })).project;
  const origUrl = `/projects/${projA.id}/library/hero.png`;
  await writeFile(disk('projects', projA.id, 'library', 'hero.png'), png);
  await reqJson(`/api/projects/${projA.id}/history/log1`, {
    log: { id: 'log1', timestamp: new Date().toISOString(), modelName: 'Fixture', modelId: 'fixture', type: 'image', status: 'success', mediaUrl: origUrl, mediaUrls: [origUrl], prompt: 'Hero character portrait' },
  }, 'PUT');
  const sharedList = await reqJson('/api/shared-library');
  assert.equal(sharedList.assets.length, 1);
  const master = sharedList.assets[0];

  // Attach master into projB via shared library (creates an external /shared-library/ link in projB!)
  const attached = await reqJson(`/api/projects/${projB.id}/assets/attach-shared`, {
    assetIds: [master.id],
  });
  assert.equal(attached.assets.length, 1);

  // Inject a stale 'generating' log into projB history.json to verify portable export sanitizes it cleanly.
  const histPath = disk('projects', projB.id, 'history.json');
  const hist = JSON.parse(await readFile(histPath, 'utf8'));
  hist.logs.push({ id: 'stale-gen-1', projectId: projB.id, status: 'generating', type: 'video', prompt: 'stale test', timestamp: new Date().toISOString() });
  await writeFile(histPath, JSON.stringify(hist, null, 2));

  // 2. Export portable package from projB (must auto-consolidate linked media + sanitize stale log + verify checksums).
  const exportRes = await fetch(`${base}/api/projects/${projB.id}/export`);
  assert.equal(exportRes.status, 200, `Export failed: ${exportRes.status}`);
  const disposition = exportRes.headers.get('content-disposition') || '';
  assert.match(disposition, /\.kaiproject\.zip/i, `Expected .kaiproject.zip filename, got: ${disposition}`);
  const pkgBytes = Buffer.from(await exportRes.arrayBuffer());
  assert.ok(pkgBytes.length > 100, 'Exported package should not be empty');

  // 3. Inspect package: must recognize verified portable package & match projB by originProjectId.
  const inspectRes = await fetch(`${base}/api/project-archives/inspect`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/zip' },
    body: pkgBytes,
  });
  assert.equal(inspectRes.status, 200);
  const inspected = await inspectRes.json();
  assert.equal(inspected.hasChecksum, true);
  assert.equal(inspected.packageKind, 'portable');
  assert.equal(inspected.name, 'Transfer Film');
  assert.equal(inspected.missingMedia.length, 0);
  assert.equal(inspected.existingMatch?.id, projB.id);
  assert.equal(inspected.existingMatch?.matchBy, 'origin');

  // 4. Import as New Project (default mode=new) — simulates moving to Machine B.
  const importNewRes = await fetch(`${base}/api/project-archives/import?mode=new`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/zip' },
    body: pkgBytes,
  });
  assert.equal(importNewRes.status, 200, await importNewRes.clone().text());
  const importedNew = await importNewRes.json();
  assert.equal(importedNew.replaced, false);
  assert.notEqual(importedNew.project.id, projB.id);
  assert.equal(importedNew.project.originProjectId, projB.id);
  const prodNew = await reqJson(`/api/projects/${importedNew.project.id}/production`);
  assert.equal(prodNew.assets.length, 1);
  assert.ok(prodNew.assets[0].url.startsWith(`/projects/${importedNew.project.id}/library/`));
  const mediaBytes = Buffer.from(await (await fetch(`${base}${prodNew.assets[0].url}`)).arrayBuffer());
  assert.deepEqual(mediaBytes, png);

  // 5. Rename imported copy on "Machine B", re-export, and update/replace original projB on "Machine A".
  await reqJson(`/api/projects/${importedNew.project.id}`, { name: 'Transfer Film (Edited on Mac B)' }, 'PATCH');
  const roundTripRes = await fetch(`${base}/api/projects/${importedNew.project.id}/export`);
  assert.equal(roundTripRes.status, 200);
  const roundTripBytes = Buffer.from(await roundTripRes.arrayBuffer());

  // Inspect should STILL match projB by originProjectId!
  const inspectRoundTrip = await (await fetch(`${base}/api/project-archives/inspect`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/zip' },
    body: roundTripBytes,
  })).json();
  assert.equal(inspectRoundTrip.existingMatch?.id, projB.id);
  assert.equal(inspectRoundTrip.existingMatch?.matchBy, 'origin');

  // Replace projB atomically!
  const replaceRes = await fetch(`${base}/api/project-archives/import?mode=replace&targetProjectId=${encodeURIComponent(projB.id)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/zip' },
    body: roundTripBytes,
  });
  assert.equal(replaceRes.status, 200, await replaceRes.clone().text());
  const replaced = await replaceRes.json();
  assert.equal(replaced.replaced, true);
  assert.equal(replaced.project.id, projB.id);
  assert.equal(replaced.project.name, 'Transfer Film (Edited on Mac B)');
  const prodBAfter = await reqJson(`/api/projects/${projB.id}/production`);
  assert.ok(prodBAfter.revision > attached.revision, 'Replace should increment revision');
  const replacedMedia = Buffer.from(await (await fetch(`${base}${prodBAfter.assets[0].url}`)).arrayBuffer());
  assert.deepEqual(replacedMedia, png);

  console.log('Portable project export, inspect, smart new import, and atomic round-trip replace passed');
} finally {
  if (server.exitCode === null) {
    const exited = new Promise((resolve) => server.once('exit', resolve));
    server.kill('SIGTERM');
    await exited;
  }
  await rm(directory, { recursive: true, force: true });
}
