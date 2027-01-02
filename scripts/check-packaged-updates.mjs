// Exercise the signed app's own runtime in a fresh home. No workspace,
// credentials, project data, NODE_PATH or development executable is inherited.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {start} from './check-engine-desktop.mjs';
import {copyFixtureTree} from './engine-test-copy.mjs';

const location=process.argv.slice(2).find(arg=>!arg.startsWith('--'));
const runtime=resolve(location??'src-tauri/target/release/bundle/macos/Kai Media Studio.app','Contents/Resources/runtime');
const home=await fs.mkdtemp('/private/tmp/mk-packaged-updates-');
const engines='/api/desktop/production-engines',library='/api/providers/kie/agent-models';
const compiler=process.argv.includes('--compiler');
const online=process.argv.includes('--online');
const expected=compiler?['hyperframes','bloodshot','blood']:['hyperframes','bloodshot'];
const selection=['claude-opus-5-6','gemini-3-8-flash','deepseek-v4-1-flash'];
const verified=async({host,launch},restart=false)=>{
  const response=await fetch(launch,{redirect:'manual'});
  assert.equal(response.status,303);
  const cookie=response.headers.get('set-cookie').split(';')[0];
  const request=async(url,data)=>{
    const response=await fetch(host+url,{method:data?'POST':'GET',headers:{cookie,'X-MediaKie-Workshop':'1','Content-Type':'application/json'},
      body:data?JSON.stringify(data):undefined,signal:AbortSignal.timeout(300000)});
    const result=await response.json();
    if(!response.ok)throw Error(url+' '+response.status+' '+(result.error??'request failed'));
    return result;
  };
  const report=await request(engines);
  assert.equal(report.inbox,join(home,'data/engine-inbox'));assert.equal(report.home,join(home,'data/production-engines'));
  const saved=await request(library);
  if(restart){
    assert.deepEqual(saved,{revision:1,ids:selection});
    for(const id of expected)assert.ok(report.items.find(i=>i.id===id)?.ready,id+' lost verification at restart');
    console.log('PASS packaged restart preserved selection, installed versions and readiness');
    return;
  }
  assert.equal(saved.revision,0);
  assert.deepEqual(await request(library,{revision:0,ids:selection}),{revision:1,ids:selection});
  assert(report.items.every(item=>!item.installed));
  assert.equal(report.items.find(item=>item.id==='hyperframes').online?.registry,'registry.npmjs.org');
  const runtimeStatus=await request('/api/providers/opencode-runtime');
  assert.equal(runtimeStatus.cli.state,'not-installed');assert.equal(runtimeStatus.trusted,'off');
  assert(!runtimeStatus.cliCertified&&!runtimeStatus.sdkCertified);
  if(online){
    const {arch}=JSON.parse(await fs.readFile(join(runtime,'runtime.json'),'utf8'));
    assert(['arm64','x64'].includes(arch));
    const feed=await request('/api/providers/opencode-updates?refresh=1');
    for(const name of ['cli','cli-darwin-'+arch,'sdk','plugin'])assert.match(feed[name].version,/^\d+\.\d+\.\d+$/);
    console.log('PASS live OpenCode CLI, native, SDK, plugin and private file status',Object.values(feed).map(x=>x.version).join(' / '));
    const data=await request('/api/providers/engine-updates?refresh=1');
    assert(data.HyperFrames.version&&data.Bloodshot.version);
    assert.equal(Object.keys(data.HyperFrames.components).length,8);
    console.log('PASS live release checks',data.HyperFrames.version,data.Bloodshot.version,'partial',data.HyperFrames.partial);
  }
  if(process.argv.includes('--library-only'))return;
  await fs.mkdir(report.inbox,{mode:0o700,recursive:true});
  for(const id of expected){
    const item=report.items.find(it=>it.id===id);assert(item);
    const current=async()=>(await request(engines)).items.find(it=>it.id===id);
    const act=async action=>{
      const {review}=await current();
      await request(engines,{id,action,review,confirm:true});
      const latest=await current();
      assert(!latest.blocked);
      console.log('PASS',id,item.version,action);
      return latest;
    };
    const download=online&&id==='hyperframes';
    if(!download){
      assert(/^[a-z0-9.-]+$/.test(item.folder));
      await copyFixtureTree(resolve('build/ProductionEngines',item.folder),join(report.inbox,item.folder));
    }
    const checked=await act(download?'download':'test');
    assert.equal(checked.test?.passed,true);assert(!checked.installed);assert(checked.available);
    const installed=await act('install');
    assert(installed.verified&&!installed.enabled);assert.equal(installed.installed,item.version);
    assert((await act('enable')).ready);
  }
};
try{
  await fs.access(join(runtime,'hyperframes-recipe/package-lock.json'));
  await start(home,verified,undefined,runtime);
  if(!process.argv.includes('--library-only'))await start(home,c=>verified(c,true),undefined,runtime);
  console.log('PASS local package, no user data or paid network requests');
}finally{await fs.rm(home,{force:true,recursive:true,maxRetries:4});}
