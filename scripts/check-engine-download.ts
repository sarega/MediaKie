import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {testCandidate,onlinePack} from '../providers/engine-download';
import {motionAdapter} from '../providers/hyperframes-render';
import {motionPack,legacyMotionPack,packInbox,managePack,readPack,verifiedTree} from '../providers/engine-packs';

const dir=await fs.mkdtemp(path.join(os.tmpdir(),'mk-hf-download-'));
const work=async()=>({dir:await fs.mkdtemp(path.join(dir,'work-')),signal:new AbortController().signal,progress:()=>{}});
try{
  assert(!onlinePack(legacyMotionPack));
  assert.equal(onlinePack(motionPack)?.downloadBytes,26656231);
  const adapter={...motionAdapter,dependencies:async()=>'fixture',smoke:async()=>{throw Error('Unverified file executed');}};
  await assert.rejects(testCandidate(dir,adapter,await work(),true,async(_,init)=>{
    assert.equal(init?.redirect,'error');assert.equal(init?.headers,undefined);
    return new Response('bad data');
  }),/did not match/);
  assert.deepEqual(await fs.readdir(packInbox(dir)),[]);
  assert.equal(await readPack(dir,'hyperframes'),undefined);
  console.log('PASS unexpected package blocked before execution, no installed state');
  if(process.argv.includes('--online')){
    const check=await testCandidate(dir,motionAdapter,await work(),true);
    assert.equal(check.version,motionPack.version);
    await verifiedTree(path.join(packInbox(dir),motionPack.folder),motionPack);
    assert.equal(await readPack(dir,'hyperframes'),undefined);
    console.log('PASS network download, exact file tree and smoke, no switch or install');
    await fs.cp(path.resolve('build/ProductionEngines',legacyMotionPack.folder),path.join(packInbox(dir),legacyMotionPack.folder),{recursive:true});
    const first={...motionAdapter,releases:[legacyMotionPack]};
    await managePack(dir,first,'install',await work());
    await managePack(dir,first,'enable',await work());
    await managePack(dir,motionAdapter,'update',await work());
    let state=await readPack(dir,'hyperframes');
    assert.equal(state?.selected,motionPack.version);assert.equal(state?.previous,legacyMotionPack.version);
    assert(state.enabled&&state.passed);
    await managePack(dir,motionAdapter,'rollback',await work());
    state=await readPack(dir,'hyperframes');
    assert.equal(state?.selected,legacyMotionPack.version);assert.equal(state?.previous,motionPack.version);
    assert(state.enabled&&state.passed);
    await fs.rename(path.join(packInbox(dir),motionPack.folder),path.join(dir,'moved-offline-copy'));
    await testCandidate(dir,motionAdapter,await work(),false);
    assert.deepEqual(await readPack(dir,'hyperframes'),state);
    console.log('PASS non-activating test of retained version after rollback without inbox copy');
    console.log('PASS installed 0.10.82, updated to 0.10.87 and rolled back, verified enabled state');
  }
}finally{await fs.rm(dir,{recursive:true,force:true,maxRetries:3});}
