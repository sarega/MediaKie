// Exercise all lifecycle branches without fetching an older binary or
// treating a test bundle as an audited production release.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fixture} from './engine-fixture';
import {inventory,sha256} from '../providers/engine-files';
import {enabledPack,engineHome,packInbox,readPack,type Pack,type PackAdapter} from '../providers/engine-packs';
import {installEngineManager} from '../providers/engine-manager';
import {engineCapabilities} from '../src/models/productionEngines';

const f=await fixture(),{app,d,dataDir,request,read,scratch}=f;
const base='/api/desktop/production-engines',id='blood',home=engineHome(dataDir),inbox=packInbox(dataDir);
let deps='v1',calls=0,cache=0,broken=false;
let block=false,started:()=>void;
const adapter:PackAdapter={
  releases:[],dependencies:async()=>deps,
  smoke:async(rt,{signal})=>{
    calls++;
    assert.equal(await fs.readFile(path.join(rt.root,'test.txt'),'utf8'),rt.version);
    if(broken)throw Error('Test failure');
    if(block){
      started();await new Promise<void>((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));
    }
  }
};
async function release(version:string){
  const folder='test-'+version,root=path.join(inbox,folder);
  await fs.mkdir(root,{recursive:true});
  await fs.writeFile(path.join(root,'test.txt'),version);
  const pack:Pack={id,folder,version,...await inventory(root),title:'fixture',dependencies:'mock host',
    license:'fixture '+version,source:'SceneSpec/1',capabilities:['test']};
  adapter.releases.unshift(pack);return pack;
}
app.locals.compilerCacheBytes=()=>cache;
app.locals.clearCompilerCache=()=>{cache=0;};
installEngineManager(app,d,[adapter]);
const status=async()=>f.json(base);
const current=async()=>(await status()).items[0];
const action=async(action:string,expected=200,more={},headers={})=>{
  const review=(await current()).review;
  const res=await request(base,{id,action,review,confirm:true,...more},'POST',headers);
  assert.equal(res.status,expected,action+' '+(await res.text()).slice(0,160));
};
const exists=(file:string)=>fs.lstat(file).then(()=>true,()=>false);
const runtime=()=>enabledPack(dataDir,adapter);
try{
  const before=await read(),project=path.join(dataDir,'projects','old'),library=path.join(project,'library');
  await fs.mkdir(library,{recursive:true});
  const marker=Buffer.from('Saved project asset');
  const file=path.join(library,'old.mp4'),manifest=path.join(project,'production.json');
  const json=JSON.stringify({sceneSources:[{version:1}],assets:[{sceneRender:{version:1},url:'/projects/old/library/old.mp4'}]});
  await fs.writeFile(file,marker);await fs.writeFile(manifest,json);
  const v1=await release('1.0.0');
  const root1=path.join(home,v1.folder),source1=path.join(inbox,v1.folder,'test.txt');
  const initial=await status(),a=initial.items[0];
  assert.equal(a.available,true);assert.ok(!a.ready);
  assert.equal(initial.mediaBytes,marker.length);assert.equal(initial.renderBytes,marker.length);
  assert.equal(initial.sources,1);assert.equal(initial.sourceBytes,Buffer.byteLength('[{"version":1}]'));
  assert.equal(initial.offlineBytes,v1.bytes);assert.equal(initial.toolchainBytes,0);
  assert.ok(Number.isSafeInteger(initial.availableEngineBytes)&&initial.availableEngineBytes>=0);
  assert.equal(initial.minimumCompileBytes,1578*1024*1024);
  assert.ok(!await exists(home));await assert.rejects(runtime);
  assert.equal((await request(base,undefined,'GET',{Origin:'https://not-local.invalid'})).status,403);
  for(const invalid of [{id:'../../test'},{id:'missing'},{action:'exec'},{confirm:false},{source:'https://wrong.invalid'},{shell:'x'}])
    await action('install',422,invalid);
  await action('install',403,{}, {'X-MediaKie-Workshop':'0'});
  await action('install',409,{review:sha256('stale')});
  await fs.writeFile(source1,'other');
  await action('install',409);
  assert.equal(calls,0);
  await fs.writeFile(source1,v1.version);
  const link=path.join(inbox,v1.folder,'link');
  await fs.symlink(file,link);
  await action('install',422);await fs.unlink(link);
  broken=true;await action('install',422);broken=false;
  assert.ok(!await exists(root1));assert.equal(await readPack(dataDir,id),undefined);
  await action('install');await action('enable',409,{review:a.review});
  assert.equal((await current()).verified,true);assert.equal((await current()).enabled,false);
  assert.equal((await status()).toolchainBytes,v1.bytes);
  await assert.rejects(runtime);
  await action('enable');assert.equal(calls,2);
  assert.equal((await runtime()).version,v1.version);
  assert.equal((await status()).capabilities['3d.custom'],'review-only');
  assert.equal(engineCapabilities({compiler:true})['3d.arbitraryCode'],'Disabled');
  await action('remove',409);
  cache=4900;assert.equal((await status()).cacheBytes,4900);await action('clear-cache');assert.equal(cache,0);
  const earlier=await current(),oldStamp=(await runtime()).stamp;
  deps='host changed';assert.ok(!(await current()).ready);await assert.rejects(runtime);
  await action('verify');assert.ok((await current()).ready);
  assert.notEqual((await runtime()).stamp,oldStamp);
  const v2=await release('2.0.0'),root2=path.join(home,v2.folder);
  assert.equal((await current()).selectedRelease.license,v1.license);
  assert.equal((await current()).license,v2.license);
  await action('update',409,{review:earlier.review});
  app.locals.bloodshotRenderCount=()=>1;await action('update',409);app.locals.bloodshotRenderCount=()=>0;
  broken=true;await action('update',422);broken=false;
  assert.equal((await runtime()).version,v1.version);
  assert.ok(!await exists(root2));assert.deepEqual(await fs.readdir(scratch),[]);
  await action('update');
  assert.equal((await runtime()).version,v2.version);assert.equal((await current()).previous,v1.version);
  assert.equal((await status()).toolchainBytes,v1.bytes+v2.bytes);
  assert.equal(await fs.readFile(path.join(root1,'test.txt'),'utf8'),v1.version);
  await action('rollback');
  assert.equal((await runtime()).version,v1.version);
  assert.equal((await current()).previous,v2.version);
  assert.equal((await current()).previousRelease.hash,v2.hash);
  assert.equal((await current()).selectedRelease.hash,v1.hash);
  await action('rollback');assert.equal((await runtime()).version,v2.version);
  await fs.writeFile(path.join(root2,'extra.txt'),'not owned');
  await assert.rejects(runtime);assert.ok(!(await current()).ready);await action('verify',409);
  assert.equal((await current()).passed,false);assert.equal((await current()).enabled,false);
  await action('remove',409);
  assert.ok(await exists(root1));assert.ok(await exists(path.join(root2,'extra.txt')));
  await fs.unlink(path.join(root2,'extra.txt'));
  await action('verify');await action('enable');await action('disable');
  const stateFile=path.join(home,id+'.json'),valid=await fs.readFile(stateFile,'utf8');
  for(const field of ['selected','previous']){
    const unknown=JSON.stringify({...JSON.parse(valid),[field]:'3.0.0'});
    await fs.writeFile(stateFile,unknown);
    assert.equal((await current()).blocked,true);
    assert.match((await current()).reason,/verified catalog/);
    await assert.rejects(runtime);
    for(const actionName of ['update','enable','remove','verify','rollback'])await action(actionName,409);
    assert.equal(await fs.readFile(stateFile,'utf8'),unknown);
  }
  for(const patch of [{enabled:'true'},{passed:'true'},{selected:'../x'},{exe:'override'},{verified:null}]){
    await fs.writeFile(stateFile,JSON.stringify({...JSON.parse(valid),...patch}));
    await assert.rejects(runtime);assert.equal((await current()).reason,'Invalid runtime record.');
  }
  await fs.writeFile(stateFile,valid);
  await action('remove');
  assert.ok(!await exists(root1)&&!await exists(root2));await assert.rejects(runtime);
  assert.equal(await fs.readFile(source1,'utf8'),v1.version);
  assert.deepEqual(await fs.readFile(file),marker);assert.equal(await fs.readFile(manifest,'utf8'),json);
  assert.deepEqual(await read(),before);
  console.log('PASS explicit offline install, smoke, disabled default, refreshed dependencies, test update, failed update recovery, rollback, tamper refusal, storage and uninstall.');
  const restore=(await current()).restoreRelease;
  assert.equal(restore.version,v1.version);assert.equal(restore.hash,v1.hash);
  await action('restore',409); // Normal install approval cannot select the archive.
  await action('install',409,{review:restore.review});
  await action('restore',422,{review:restore.review,version:'../invalid'});
  await fs.writeFile(source1,'bad');
  await action('restore',409,{review:restore.review});
  assert.equal(await readPack(dataDir,id),undefined);
  await fs.writeFile(source1,v1.version);
  await action('restore',200,{review:restore.review});
  assert.equal((await current()).installed,v1.version);await assert.rejects(runtime);
  assert.equal((await current()).restoreRelease,undefined);
  await action('restore',409,{review:restore.review});
  await action('remove');
  await action('install');await action('enable');
  await action('restore',409,{review:restore.review});
  const downgrade=(await current()).restoreRelease;
  broken=true;await action('restore',422,{review:downgrade.review});broken=false;
  assert.equal((await runtime()).version,v2.version);
  await action('restore',200,{review:downgrade.review});
  assert.equal((await runtime()).version,v1.version);
  assert.equal((await current()).previous,v2.version);
  await action('rollback');
  assert.equal((await runtime()).version,v2.version);
  await action('disable');await action('remove');
  assert.deepEqual(await read(),before);
  console.log('PASS restore approved offline version on a clean Mac or alongside current, separate approval, tamper refusal, failure recovery and rollback.');
  block=true;
  const began=new Promise<void>(resolve=>{started=resolve;});
  const pending=action('install',422);
  await Promise.race([began,pending.then(()=>{throw Error('Smoke did not start.');})]);
  await action('install',409);
  await app.locals.stopEngineMaintenance();
  await pending;
  assert.ok(!await exists(root2));assert.deepEqual(await fs.readdir(scratch),[]);
  assert.equal((await request(base)).status,403);
  console.log('PASS shutting down during smoke leaves no active installation or unfinished stage.');
}finally{await f.close();}
