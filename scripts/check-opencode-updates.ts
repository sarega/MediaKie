import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {once} from 'node:events';
import fs from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import express from 'express';
import {installOpenCodeUpdates} from '../providers/opencode-updates';
import {OPENCODE_PIN as runtimePin,OPENCODE_RUNTIME_CERTIFIED} from '../providers/opencode-harness';
import {TRUSTED_LOCAL_POLICY} from '../providers/opencode-trusted-settings';
import {TRUSTED_SDK_CERTIFIED} from '../providers/opencode-trusted-sdk';
import {OPENCODE_PIN,validOpenCodeFeed,mergeOpenCodeFeed,type OpenCodeFeed} from '../src/models/openCodeUpdates';
import {emptyReview,classify} from '../src/models/updateReview';

const when='2027-01-02T01:00:00.000Z',later='2027-01-02T02:00:00.000Z';
const r=(version=OPENCODE_PIN as string)=>({checkedAt:when,version});
const fresh:OpenCodeFeed={cli:r(),sdk:r(),plugin:r(),'cli-darwin-arm64':r()};
const pin=JSON.parse(await fs.readFile('experiments/opencode-sdk-v2/package.json','utf8')).dependencies;
assert.equal(runtimePin,OPENCODE_PIN);
assert.equal(pin['@opencode/sdk'],OPENCODE_PIN);
assert.equal(pin['@opencode/plugin'],OPENCODE_PIN);
assert(TRUSTED_LOCAL_POLICY.includes(OPENCODE_PIN));
assert(!TRUSTED_SDK_CERTIFIED&&!OPENCODE_RUNTIME_CERTIFIED);
assert(validOpenCodeFeed(fresh));
for(const invalid of [
  null,{},'2.6.0',{cli:r(),sdk:r()}, {...fresh,sdk:{checkedAt:'bad-date'}},
  {...fresh,cli:r('2.7.0-rc.1')},{...fresh,plugin:r('3.0.0+untrusted')},
  {...fresh,cli:r('2.7.001')},{...fresh,cli:r('3.0.0;halt')},
  {...fresh,other:r('3.0.0')},{...fresh,'cli-darwin-x64':r()},{...fresh,cli:{...r(),path:'private'}},
])assert(!validOpenCodeFeed(invalid));
const old={...emptyReview(),openCode:fresh};
assert.equal(classify(old).count,0);
const one={...old,openCode:{...fresh,sdk:r('2.10.0')}};
const {openCode:notice}=classify(one);
assert.equal(notice.pendingVersion,'2.10.0');
assert.equal(notice.cached,false);
assert.equal(classify(one).count,1);
assert.equal(classify(one).pendingChat.length,0);
const together={...one,openCode:{...one.openCode,cli:r('2.10.0'),plugin:r('2.10.0')}};
assert.equal(classify(together).count,1);
const done={...together,reviewed:notice.keys};
assert.equal(classify(done).count,0);
assert(classify(done).openCode.acknowledged);
const offline=mergeOpenCodeFeed({cli:{checkedAt:later},sdk:{checkedAt:later},plugin:{checkedAt:later}},done.openCode);
assert.equal(offline.sdk.version,'2.10.0');
assert.equal(offline.sdk.checkedAt,when);assert.equal(offline.sdk.failedAt,later);
assert.equal(classify({...done,openCode:offline}).count,0);
assert.equal(classify({...one,openCode:offline}).openCode.cached,true);
const next=mergeOpenCodeFeed({...offline,cli:r('2.10.1')},offline);
assert.equal(classify({...done,openCode:next}).count,1);
assert.equal(classify({...done,openCode:next}).openCode.pendingVersion,'2.10.1');
assert.equal(classify({...done,openCode:{...next,plugin:r('2.9.0')}}).openCode.pendingVersion,'2.10.1');
assert.equal(mergeOpenCodeFeed(fresh,offline).sdk.failedAt,undefined);
assert.equal(classify({...old,openCode:{...fresh,'cli-darwin-arm64':r('3.0.0')}}).count,1);

const dir=await fs.mkdtemp(join(tmpdir(),'mk-opencode-updates-'));
const app=express();
app.use((req,res,next)=>{if(req.get('X-remote-test'))res.locals.remoteAccess=true;next();});
installOpenCodeUpdates(app,dir);
const server=app.listen(0,'127.0.0.1');
await once(server,'listening');
const base='http://127.0.0.1:'+(server.address() as any).port+'/api/providers/opencode-';
const web=global.fetch,clock=Date.now;
const headers={'X-MediaKie-Workshop':'1'};
const get=async()=>await (await web(base+'runtime',{headers})).json();
const hits:string[]=[];
const fakeNow=clock();
let phase=0;
try{
  global.fetch=async(url,options)=>{
    const match=/^https:\/\/registry\.npmjs\.org\/@opencode%2f(cli|sdk|plugin|cli-darwin-(arm64|x64))\/latest$/.exec(String(url));
    hits.push(String(url));
    assert(match);assert.equal(options?.redirect,'error');assert.equal(options?.credentials,'omit');
    assert.equal(options?.headers,undefined);assert.equal(options?.body,undefined);
    const name=match[1];
    if(phase===1){
      if(name==='plugin')throw Error('offline');
      if(name==='cli')return Response.json({name:'@other/cli',version:'8.0.0'});
      if(name==='sdk')return Response.json({name:'@opencode/sdk',version:'3.0.0-beta.1'});
      return new Response('X'.repeat(300000));
    }
    return Response.json({name:'@opencode/'+name,version:phase===0?OPENCODE_PIN:'2.10.0'});
  };
  const feeds=await Promise.all([web(base+'updates'),web(base+'updates?refresh=1')]);
  const data=await feeds[0].json();assert(validOpenCodeFeed(data));
  assert.deepEqual(data,await feeds[1].json());assert.equal(data.sdk.version,OPENCODE_PIN);
  const expected=process.platform==='darwin'&&['arm64','x64'].includes(process.arch)?4:3;
  assert.equal(hits.length,expected);assert.equal(new Set(hits).size,expected);
  if(expected===4)assert(hits.some(url=>url.includes('cli-darwin-'+process.arch)));
  assert.deepEqual(await (await web(base+'updates?refresh=1')).json(),data);
  assert.equal(hits.length,expected);
  phase=1;Date.now=()=>fakeNow+20000;
  const bad=await (await web(base+'updates?refresh=1')).json();
  assert(validOpenCodeFeed(bad));
  assert(Object.values(bad).every(x=>!x.version));assert.equal(hits.length,2*expected);
  phase=2;Date.now=()=>fakeNow+80000;
  const repaired=await (await web(base+'updates')).json();
  assert.equal(repaired.cli.version,'2.10.0');assert.equal(hits.length,3*expected);
  Date.now=clock;
  assert.equal((await web(base+'runtime')).status,403);
  assert.equal((await web(base+'runtime',{headers:{...headers,Origin:'https://invalid.example'}})).status,403);
  assert.equal((await web(base+'runtime',{headers:{...headers,'X-remote-test':'1'}})).status,403);
  assert.equal((await web(base+'runtime',{method:'POST',headers})).status,404);
  const empty=await get();
  assert.equal(empty.trusted,'off');assert.equal(empty.cliCertified,false);assert.equal(empty.sdkCertified,false);
  assert.deepEqual(await fs.readdir(dir),[]);
  if(process.platform==='darwin'){
    assert.equal(empty.cli.state,'not-installed');
    const binary=join(dir,'opencode-runtime','opencode'),file=join(dir,'opencode-runtime.json');
    const payload=Buffer.from('cffaedfe01020304','hex');
    const config={version:OPENCODE_PIN,enabled:true,model:'private-model',modelDigest:'f'.repeat(64),contextTokens:32768,
      sha256:createHash('sha256').update(payload).digest('hex')};
    await fs.mkdir(join(dir,'opencode-runtime'));
    await fs.writeFile(file,JSON.stringify(config),{mode:0o600});
    assert.equal((await get()).cli.state,'incomplete');
    await fs.writeFile(binary,payload,{mode:0o700});
    const status=await get();
    assert.deepEqual(status.cli,{state:'matches',version:OPENCODE_PIN});
    for(const privateValue of [dir,config.model,config.modelDigest,config.sha256])assert(!JSON.stringify(status).includes(privateValue));
    await fs.writeFile(file,JSON.stringify({...config,version:'2.6.0'}));
    assert.deepEqual((await get()).cli,{state:'mismatch',version:'2.6.0'});
    await fs.chmod(file,0o644);
    assert.equal((await get()).cli.state,'invalid');
    await fs.chmod(file,0o600);
    await fs.rename(file,file+'.original');await fs.symlink(file+'.original',file);
    assert.equal((await get()).cli.state,'invalid');
    await fs.unlink(file);await fs.rename(file+'.original',file);
    await fs.writeFile(binary,Buffer.concat([payload,Buffer.from([0])]));
    assert.equal((await get()).cli.state,'invalid');
    await fs.unlink(binary);await fs.symlink(file,binary);
    assert.equal((await get()).cli.state,'invalid');
    await fs.writeFile(join(dir,'opencode-trusted-local.json'),'not json',{mode:0o600});
    assert.equal((await get()).trusted,'invalid');
  }
  assert.equal(hits.length,3*expected);
  assert(hits.every(h=>h.startsWith('https://registry.npmjs.org/@opencode%2f')));
  console.log('PASS OpenCode pin, per-package npm polling, recovery, single notification, re-alert, guarded local file checks and no inference.');
}finally{
  global.fetch=web;Date.now=clock;server.close();await fs.rm(dir,{recursive:true,force:true});
}
