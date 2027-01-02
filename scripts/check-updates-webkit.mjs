// Exercise the bundled frontend and server in an isolated, native WebKit view.
import {execFile} from 'node:child_process';
import assert from 'node:assert/strict';
import {promisify} from 'node:util';
import fs from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {start} from './check-engine-desktop.mjs';
import {writeUpdateFixture} from './check-update-ui.mjs';

const runtime=resolve(process.argv[2]??'src-tauri/target/release/bundle/macos/Kai Media Studio.app','Contents/Resources/runtime');
const dir=await fs.mkdtemp('/private/tmp/mk-update-webkit-');
try{
  const probe=join(dir,'updates-webkit');
  const exec=promisify(execFile);
  await exec('xcrun',['clang','-fobjc-arc','-framework','Cocoa','-framework','WebKit',
    'scripts/desktop/check-library-keys.m','-o',probe]);
  await writeUpdateFixture(dir);
  await start(dir,async({launch})=>{
    const test=exec(probe,['scripts/desktop/check-updates.js'],{timeout:120000});
    test.child.stdin.end(launch);
    const {stdout}=await test.catch(e=>{throw Error(e.stdout||e.message);});
    assert.match(stdout,/^PASS/);
    const saved=JSON.parse(await fs.readFile(join(dir,'data/kie-agent-models.json'),'utf8'));
    assert.equal(saved.revision,1);assert.equal(saved.ids.length,3);assert(saved.ids.includes('claude-opus-5-6'));
    assert(!(await fs.stat(join(dir,'unexpected-provider-post')).catch(()=>null)));
    console.log(stdout.trim());
  },resolve('scripts/fixtures/update-transport.cjs'),runtime);
}finally{await fs.rm(dir,{force:true,recursive:true,maxRetries:3});}
