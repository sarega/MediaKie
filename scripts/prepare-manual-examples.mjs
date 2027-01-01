// Deliberately opt-in. Never publish local archives to a remote build.
import {copyFile, mkdir, readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {basename, join} from 'node:path';
import assert from 'node:assert/strict';
const catalog = JSON.parse(await readFile('manual/examples.json', 'utf8'));
const selected = new Set();
const dest = 'manual/examples';
await mkdir(dest, {recursive:true});
for (const {file,bytes,sha256} of Object.values(catalog).flat()) {
  const name = basename(file);
  assert(!selected.has(name) && /\.(mp4|kaiproject\.zip)$/.test(name), name);
  selected.add(name);
  const source = join('build',file);
  const data = await readFile(source);
  assert.equal(data.length,bytes,file);
  assert.equal(createHash('sha256').update(data).digest('hex'),sha256,file);
  await copyFile(source,join(dest,name));
}
console.log('Verified and staged '+selected.size+' offline manual examples.');
