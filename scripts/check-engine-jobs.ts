import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fixture} from './engine-fixture';
import {requireSpace,requiredDiskSpace,runEngine} from '../providers/engine-worker';
import {sha256} from '../providers/engine-files';
import {checkCaptureStartup} from './check-engine-capture';

// No installed pack required. Simulate long verification, a blocked Library
// writer and a second client without using a large render to create a race.
function barrier(){
  let release:()=>void;
  const wait=new Promise<void>(resolve=>{release=resolve;});
  return {release,wait};
}
const f=await fixture(),{app,d,media,request,json,scratch,read}=f;
const prefix='test-render',jobs=prefix+'/jobs',stamp=sha256('test');
const body={projectId:'p',revision:1,stamp,intent:{shot:1}};
const checking=barrier(),checked=barrier(),resume=barrier();
let slow=true,renders=0,output='';
f.register({
  name:prefix,runtime:async()=>({id:'fixture',stamp}),
  async plan(id,lib,intent){
    if(slow){checking.release();await checked.wait;}
    return intent;
  },
  async render(id,plan,rt,{dir}){
    renders++;
    if(renders===1)await resume.wait;
    const file=output=path.join(dir,'preview.png');
    await fs.writeFile(file,Buffer.alloc(512,97));
    return {file,preview:file,previewType:'image/png',extension:'png',
      asset:{kind:'image',name:'Test',role:'other',tags:[],metadata:{bytes:512,mimeType:'image/png'}}};
  }
});
try{
  const initial=await read();
  const stale=request(jobs,body);
  await checking.wait;
  await f.save({...initial,revision:2});
  slow=false;checked.release();
  assert.equal((await stale).status,409);assert.equal(renders,0);
  await f.save(initial);
  const pendingPreview=await json(jobs,body);
  const now=Date.now;
  const abandoned=await (async()=>{
    try{
      const result=f.wait(prefix,pendingPreview,10000);
      // Only simulate a jump in this isolated test process. Keep the
      // renderer waiting across at least one normal poll.
      Date.now=()=>now()+30*60*1000;
      setTimeout(resume.release,350);
      return await result;
    }finally{Date.now=now;resume.release();}
  })();
  assert.ok(abandoned.elapsed>=0&&abandoned.elapsed<10000);
  console.log('PASS a 30-minute wall-clock jump does not expire an active job or distort its elapsed time.');
  app.locals.engineSelectionChanged('unrelated');
  assert.equal((await json(jobs,body)).id,abandoned.id);
  assert.equal(renders,1);
  app.locals.engineSelectionChanged('fixture');
  assert.equal((await request(jobs,body)).status,409);
  assert.equal((await request(jobs+'/'+abandoned.id+'/save',{revision:1})).status,409);
  body.stamp=(await json(prefix+'/status')).stamp;
  const job=await f.wait(prefix,await json(jobs,body));
  assert.notEqual(job.id,abandoned.id);
  const url=jobs+'/'+job.id;
  const project=path.join(d.projectDir('p'),'project.json');
  const original=await fs.readFile(project);
  await fs.writeFile(project,JSON.stringify({id:'p',createdAt:'different'}));
  for(const route of [url,url+'/preview'])assert.equal((await request(route)).status,404);
  assert.equal((await request(url+'/save',{revision:1})).status,404);
  await fs.writeFile(project,original);
  await fs.writeFile(output,'changed');
  assert.equal((await request(url+'/save',{revision:1})).status,409);
  assert.deepEqual(await fs.readdir(media),[]);assert.deepEqual(await read(),initial);
  await fs.writeFile(output,Buffer.alloc(512,97));
  const write=d.write;
  d.write=async()=>{throw Error('Test write failure');};
  assert.equal((await request(url+'/save',{revision:1})).status,500);
  d.write=write;
  assert.deepEqual(await fs.readdir(media),[]);assert.deepEqual(await read(),initial);
  console.log('PASS stale approval during verification, deduplication, project replacement, changed output and failed write cleanup.');

  const locked=barrier(),unlock=barrier(),lock=d.lock;
  d.lock=(id,fn)=>lock(id,async()=>{locked.release();await unlock.wait;return fn();});
  const pending=request(url+'/save',{revision:1});
  await locked.wait;
  assert.equal((await request(url,{},'DELETE')).status,409);
  assert.equal((await request(url+'/save',{revision:1})).status,409);
  assert.equal((await request(jobs,{...body,intent:{shot:2}})).status,409);
  const stopped=app.locals.stopProductionEngines();
  unlock.release();
  await stopped;
  assert.equal((await pending).status,409);assert.deepEqual(await read(),initial);
  assert.deepEqual(await fs.readdir(media),[]);assert.deepEqual(await fs.readdir(scratch),[]);
  console.log('PASS shutdown drains a pending save, refuses concurrent work and leaves no partial media or project writes.');

  const work={dir:scratch,signal:new AbortController().signal,progress:()=>{}};
  const disk=await fs.statfs(scratch);
  assert.equal(requiredDiskSpace(1),128*1024*1024+1);
  await assert.rejects(requireSpace(scratch,disk.bavail*disk.bsize),{status:507});
  assert.deepEqual(await fs.readdir(scratch),[]);
  process.env.MK_FIXTURE_CREDENTIAL='do-not-forward';
  const env=await runEngine(process.execPath,['-e','console.log(JSON.stringify(Object.keys(process.env)))'],work,{timeout:5000});
  // macOS can add this CoreFoundation encoding variable at process startup.
  assert.deepEqual(JSON.parse(env.toString()).filter((k:string)=>k!=='__CF_USER_TEXT_ENCODING').sort(),['HOME','LANG','LC_ALL','PATH','TMPDIR']);
  await assert.rejects(runEngine(process.execPath,['-e','setInterval(()=>{},1000)'],work,{timeout:300}),/time limit/);
  await assert.rejects(runEngine(process.execPath,['-e','console.error("a".repeat(4000))'],work,
    {limit:100,timeout:5000}),/output exceeded/);
  await assert.rejects(runEngine(process.execPath,['-e',
    'require("fs").writeFileSync("tmp",Buffer.alloc(4096));setInterval(()=>{},1000)'],work,
    {maxDisk:1024,timeout:5000}),/disk limit/);
  console.log('PASS worker credential-free environment, timeout, combined output and scratch limits.');
}finally{await f.close();}
await checkCaptureStartup();
