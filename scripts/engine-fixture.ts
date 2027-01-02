import assert from 'node:assert/strict';
import {once} from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import {cpus,release,tmpdir,totalmem} from 'node:os';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import express from 'express';
import {engineRoutes,type EngineStore} from '../providers/engine-jobs';
import {managePack,packInbox,type PackAdapter} from '../providers/engine-packs';
import {installMotionSources,validateMotionSources} from '../providers/motion-sources';
import {emptyStudio,type ProductionLibrary} from '../src/models/assets';
import {copyFixtureTree} from './engine-test-copy.mjs';

// Report model and tool versions only. Do not record serial numbers,
// filesystem roots, usernames, environment variables or raw device reports.
async function hostVersions(){
  if(process.platform!=='darwin')return {};
  const firstLine=async(file:string,args:string[])=>{
    const result=await promisify(execFile)(file,args,{timeout:5000,maxBuffer:16384}).catch(()=>undefined);
    return result?.stdout.trim().split('\n')[0].slice(0,140);
  };
  const [machine,macOS,compiler,chrome]=await Promise.all([
    firstLine('/usr/sbin/sysctl',['-n','hw.model']),
    firstLine('/usr/bin/sw_vers',['-productVersion']),
    firstLine('/Library/Developer/CommandLineTools/usr/bin/clang',['--version']),
    firstLine('/usr/bin/plutil',['-extract','CFBundleShortVersionString','raw','/Applications/Google Chrome.app/Contents/Info.plist'])
  ]);
  return {machine,macOS,compiler,chrome};
}

export async function fixture(){
  const metrics:Record<string,unknown>[]=[],reporting=process.argv.includes('--report');
  const installs:Record<string,unknown>[]=[];
  const dataDir=await fs.mkdtemp(path.join(tmpdir(),'mk-engines-'));
  const folder=path.join(dataDir,'p'),media=path.join(folder,'library'),scratch=path.join(dataDir,'scratch');
  await fs.mkdir(media,{recursive:true});await fs.mkdir(scratch);
  await fs.writeFile(path.join(folder,'project.json'),JSON.stringify({id:'p',createdAt:'2027-01-01'}));
  const app=express();app.use(express.json({limit:'2mb'}));
  const file=path.join(folder,'production.json');
  const read=async():Promise<ProductionLibrary>=>{
    const lib=JSON.parse(await fs.readFile(file,'utf8'));validateMotionSources(lib);return lib;
  };
  const save=async(x:ProductionLibrary)=>fs.writeFile(file,JSON.stringify(x));
  await save({schemaVersion:1,revision:1,studio:emptyStudio(),assets:[]});
  let chain=Promise.resolve();
  const d:EngineStore={desktop:true,dataDir,read,write:(_,x)=>save(x),projectId:id=>id==='p'?'p':null,
    projectDir:()=>folder,libraryDir:()=>media,libraryUrl:(_,name)=>'/projects/p/library/'+name,scratch:()=>scratch,
    resolveFile:(url:string)=>url.startsWith('/projects/p/library/')?path.join(media,path.basename(url)):null,
    lock:async(_,task)=>{const p=chain.then(task);chain=p.then(()=>{},()=>{});return p;}};
  installMotionSources(app,{...d,verifyProposal:async()=>false});
  const register=engineRoutes(app,d);
  const server=app.listen(0,'127.0.0.1');
  await once(server,'listening');
  const origin='http://127.0.0.1:'+(server.address() as any).port;
  // A suspended Mac can advance monotonic time during maintenance wakes.
  // Discard interrupted benchmarks instead of reporting a misleading cost.
  let lastSample=Date.now(),longestGap=0;
  const sampleClock=()=>{
    const now=Date.now();
    longestGap=Math.max(longestGap,Math.abs(now-lastSample));
    lastSample=now;
  };
  const clock=reporting?setInterval(sampleClock,1000).unref():undefined;
  const checkContinuity=()=>{
    if(!reporting)return;
    sampleClock();
    assert.ok(longestGap<60000,'Benchmark interrupted for '+Math.round(longestGap/1000)+' s. Repeat with the Mac awake.');
  };
  async function request(route:string,body?:unknown,method=body===undefined?'GET':'POST',headers={}){
    return fetch(origin+(route.startsWith('/')?route:'/api/projects/p/production/'+route),{
      headers:{'X-MediaKie-Workshop':'1','Content-Type':'application/json',...headers},method,
      ...(body!==undefined&&{body:JSON.stringify(body)})});
  }
  async function json(route:string,body?:unknown,method?:string){
    const res=await request(route,body,method);
    const data=await res.json();
    assert.ok(res.ok,route+' '+res.status+' '+JSON.stringify(data).slice(0,300));
    return data;
  }
  async function wait(prefix:string,job:any,timeout=90000){
    // Keep polling on the same monotonic clock as the worker deadline.
    const start=performance.now();
    const gpu:number[]=[];
    let nextSample=0;
    while(job.stage==='working'&&performance.now()-start<timeout){
      // Test host only. This is whole-device activity, never a per-process
      // reading. Discard unrelated system information and all raw IORegistry data.
      if(reporting&&process.platform==='darwin'&&performance.now()>=nextSample){
        nextSample=performance.now()+500;
        const stats=await promisify(execFile)('/usr/sbin/ioreg',['-r','-d','1','-c','IOAccelerator'],
          {timeout:1500,maxBuffer:2*1024*1024}).catch(()=>undefined);
        const n=stats?.stdout.match(/"Device Utilization %"\s*=\s*(\d+)/);
        if(n&&Number(n[1])<=100)gpu.push(Number(n[1]));
      }
      await new Promise(r=>setTimeout(r,160));
      job=await json(prefix+'/jobs/'+job.id);
    }
    checkContinuity();
    assert.equal(job.stage,'ready',JSON.stringify(job));
    const preview=await request(prefix+'/jobs/'+job.id+'/preview');
    assert.ok(preview.ok&&(await preview.arrayBuffer()).byteLength>200);
    if(reporting){
      const deviceGpu=gpu.length?{samples:gpu.length,peakPercent:Math.max(...gpu),
        meanPercent:Math.round(gpu.reduce((a,b)=>a+b)/gpu.length*10)/10}:undefined;
      metrics.push({prefix,ms:job.elapsed,metadata:job.metadata,...job.info,deviceGpu});
      console.log('Sampled worker peaks',job.info?.peaks,'host GPU',deviceGpu);
    }
    return job;
  }
  async function provision(adapter:PackAdapter,action='install'){
    const pack=adapter.releases[0];
    if(action==='install'){
      await fs.mkdir(packInbox(dataDir),{recursive:true});
      await copyFixtureTree(path.resolve('build/ProductionEngines',pack.folder),path.join(packInbox(dataDir),pack.folder));
    }
    const dir=await fs.mkdtemp(path.join(scratch,'smoke-'));
    const start=performance.now();
    try{
      await managePack(dataDir,adapter,action,{dir,signal:new AbortController().signal,progress:()=>{}});
      installs.push({id:pack.id,version:pack.version,bytes:pack.bytes,hash:pack.hash,action,ms:Math.round(performance.now()-start)});
    }
    finally{await fs.rm(dir,{recursive:true,force:true});}
  }
  async function report(suite:'hyperframes'|'bloodshot'|'scenes'){
    if(!reporting)return;
    checkContinuity();
    const folder=path.resolve('build/ProductionEngines/benchmarks');
    await fs.mkdir(folder,{recursive:true});
    const chip=cpus()[0]?.model??'unknown';
    const data={suite,at:new Date().toISOString(),host:{chip,...await hostVersions(),arch:process.arch,system:process.platform,
      release:release(),memoryBytes:totalmem(),node:process.version},installs,metrics};
    const name=suite+'-'+chip.replace(/[^A-Za-z0-9-]/g,'-')+'-'+Date.now()+'.json';
    await fs.writeFile(path.join(folder,name),JSON.stringify(data,null,2)+'\n',{flag:'wx'});
    console.log('Local benchmark',name);
  }
  async function close(){
    if(clock)clearInterval(clock);
    await app.locals.stopProductionEngines();
    server.closeAllConnections();server.close();
    await fs.rm(dataDir,{recursive:true,force:true,maxRetries:3});
  }
  return {app,d,dataDir,scratch,read,save,register,request,json,wait,provision,close,media,report};
}
