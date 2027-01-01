// Exercise a signed Mac bundle under --smoke-home. The original bundle and
// the production profile are never opened for writing.
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {createHash} from 'node:crypto';
import fs from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {promisify} from 'node:util';
import {triangle} from '../media-pool-format-cases.mjs';

assert.equal(process.platform,'darwin','Run on macOS after a local app build.');
const exec=promisify(execFile);
const bundle=path.resolve(process.env.MK_POOL_APP||'src-tauri/target/release/bundle/macos/Kai Media Studio.app');
await exec('codesign',['--verify','--deep','--strict',bundle]);
const bench=await fs.readFile('scripts/desktop/check-media-pool.js','utf8');
const temp=await fs.mkdtemp(path.join(tmpdir(),'mk-ui-pool-app-'));
const app=path.join(temp,'Media Pool Test.app'),runtime=path.join(app,'Contents/Resources/runtime');
const stamp=i=>new Date(1760000000000-i*1000).toISOString();

async function run(n){
  const home=await fs.mkdtemp(path.join(tmpdir(),'mk-ui-pool-data-'));
  try{
    const project=path.join(home,'data/projects/default'),media=path.join(project,'library');
    await fs.mkdir(media,{recursive:true});
    const write=(name,obj)=>fs.writeFile(path.join(project,name+'.json'),JSON.stringify(obj));
    await write('project',{id:'default',name:'Pool '+n,createdAt:stamp(0),updatedAt:stamp(0)});
    await write('history',{logs:[]});
    const bins=Array.from({length:20},(_,i)=>({id:'roll'+i,name:'Roll '+i,createdAt:stamp(i),parentId:''}));
    const samples=[];
    for(const [ext,kind] of [['png','image'],['mp4','video'],['wav','audio'],['glb','archive']]){
      const source=path.join(home,'source.'+ext);
      if(kind==='archive')await fs.writeFile(source,triangle());
      else await exec(path.join(runtime,'ffmpeg'),['-v','error','-f','lavfi','-i',
        kind==='audio'?'anullsrc=channel_layout=mono:sample_rate=8000:d=1':'color=teal:s=160x90:r=12:d=1',
        ...(kind==='image'?['-frames:v','1','-update','1']:kind==='video'?['-c:v','libx264','-pix_fmt','yuv420p']:[]),source]);
      const bytes=await fs.readFile(source);
      samples.push({ext,kind,source,size:bytes.length,sha:createHash('sha256').update(bytes).digest('hex')});
    }
    // Independent paths and memberships, four small originals, no user media.
    const assets=Array.from({length:n},(_,i)=>{
      const {ext,kind,size,sha}=samples[i%4];
      const name='Take '+i+'.'+ext;
      return {id:'clip'+i,name,originalFilename:name,kind,source:'imported',role:'other',tags:['roll'+(i%20)],
        url:'/library/clip'+i+'.'+ext,createdAt:stamp(i),binId:'roll'+(i%20),metadata:{bytes:size},contentDigest:sha,
        generationPrompt:{original:(i%4===0?'เรือใบ':'Studio')+' label'+(i%32)+' scene '+i,submitted:'Take '+i}};
    });
    for(let start=0;start<n;start+=32)await Promise.all(assets.slice(start,start+32).map((a,i)=>
      fs.link(samples[i%4].source,path.join(media,path.basename(a.url)))));
    await write('production',{schemaVersion:1,revision:1,bins,assets});
    await fs.writeFile(path.join(runtime,'dist/benchmark.js'),'const sampleSize='+n+';\n'+bench);
    await exec('codesign',['--force','--sign','-',app]);
    const launch=async()=>{
      const output=await exec(path.join(app,'Contents/MacOS/mediakie'),['--smoke-test','--smoke-home',home,'--smoke-window'],
        {cwd:home,timeout:200000}).catch(error=>{throw Error(error.stdout?.split('\n').filter(l=>/^(FAIL|STEP|READY|WINDOW)/.test(l)).slice(-6).join('\n')||'Desktop smoke failed');});
      const report=output.stdout.split('\n').find(l=>l.startsWith('DONE POOL '));
      assert.ok(report,'Missing WKWebView report');
      return JSON.parse(report.slice('DONE POOL '.length));
    };
    const {editorial,...stats}=await launch();
    console.log('DONE POOL',JSON.stringify(stats));
    // First launch indexes a catalog with no shared masters. Measure the
    // existing catalog in a new process as well as the in-window return.
    const index=await fs.readdir(path.join(home,'data/shared-library/index'));
    assert.equal(index.filter(f=>f.endsWith('.json')).length,n);
    if(n===10000)console.log('DONE REOPEN',JSON.stringify(await launch()));
    const after=JSON.parse(await fs.readFile(path.join(project,'production.json')));
    assert.equal(after.assets.length,n);
    assert.equal(after.bins.length,bins.length);
    if(n===1000){
      assert.match(editorial,/^[a-zA-Z0-9_-]+$/);
      const target=path.join(home,'data/projects',editorial);
      const copied=JSON.parse(await fs.readFile(path.join(target,'production.json')));
      assert.equal(copied.assets.length,250);
      const chosen=after.assets.filter(a=>a.generationPrompt.original.includes('เรือใบ'));
      assert.equal(chosen.length,250);
      assert.deepEqual(copied.assets.map(a=>a.name).sort(),chosen.map(a=>a.name).sort());
      const byName=new Map(chosen.map(a=>[a.name,a]));
      for(const a of copied.assets){
        const original=byName.get(a.name);
        assert.deepEqual(a.generationPrompt,original.generationPrompt);
        const bytes=await fs.readFile(path.join(target,'library',path.basename(a.url)));
        assert.equal(createHash('sha256').update(bytes).digest('hex'),original.contentDigest);
      }
      console.log('PASS WebKit prompt selection 250, already present 50, added 200, all hashes and prompts match.');
    }
  }finally{await fs.rm(home,{recursive:true,force:true});}
}
try{
  await fs.cp(bundle,app,{recursive:true,verbatimSymlinks:true});
  for(const size of [1000,10000])await run(size);
}finally{await fs.rm(temp,{recursive:true,force:true});}
