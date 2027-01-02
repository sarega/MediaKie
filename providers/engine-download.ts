import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {engineHome,motionPack,packInbox,packStamp,privateDirectory,supportedHost,verifiedTree,type Pack,type PackAdapter} from './engine-packs';
import {failure,requireSpace,workerEnv,type Work} from './engine-worker';
import {sha256} from './engine-files';

// Only this audited darwin-arm64 closure may be reconstructed. An upstream
// version response or a client payload is never a source of packages or URLs.
const recipeHash='f84694a1a52d883afc8c94c82162e047a18885e2364ca24dc3e355047b295fec';
const bytes=26656231;
const exec=promisify(execFile);
const invalid=()=>failure('The downloaded package did not match the approved release.',409);
const files=['package.json','package-lock.json','capture.mjs','motion-frame.js'];
export function onlinePack(pack:Pack){
  return supportedHost()&&pack.id===motionPack.id&&pack.hash===motionPack.hash&&pack.version==='0.10.87'?
    {downloadBytes:bytes,registry:'registry.npmjs.org'}:undefined;
}
async function recipe(){
  const packaged=process.env.MEDIAKIE_DESKTOP==='1'&&typeof __dirname==='string';
  const root=packaged?path.join(__dirname,'hyperframes-recipe'):path.resolve('engines/hyperframes');
  const parts=await Promise.all(files.map(name=>fs.readFile(!packaged&&name==='motion-frame.js'?
    path.resolve('src/components/motion/motion-frame.js'):path.join(root,name))));
  if(sha256(Buffer.concat(parts))!==recipeHash)throw invalid();
  type Entry={resolved:string;integrity:string;os?:string[];cpu?:string[]};
  const entries=Object.entries<Entry>(JSON.parse(parts[1].toString()).packages).filter(([folder,p])=>
    folder&&(!p.os||p.os.includes('darwin'))&&(!p.cpu||p.cpu.includes('arm64'))&&
    !['node_modules/@emnapi/runtime','node_modules/@img/sharp-wasm32'].includes(folder));
  if(entries.length!==88)throw invalid();
  return {parts,entries};
}
async function populate(root:string,signal:AbortSignal,request:typeof fetch){
  const {parts,entries}=await recipe();
  await fs.mkdir(root,{mode:0o700});
  for(const [i,name] of files.entries())await fs.writeFile(path.join(root,name),parts[i],{flag:'wx'});
  let received=0;
  async function worker(){
    while(entries.length){
      signal.throwIfAborted();
      const [folder,{resolved,integrity}]=entries.shift()!;
      if(!/^(?:node_modules\/(?:@[\w.-]+\/)?[\w.-]+\/?)+$/.test(folder)||folder.includes('..')||
        !/^https:\/\/registry\.npmjs\.org\/[\w@./-]+\.tgz$/.test(resolved)||!integrity.startsWith('sha512-'))throw invalid();
      const response=await request(resolved,{signal,redirect:'error',credentials:'omit'}).catch(error=>{
        if(signal.aborted)throw error;
        throw failure('The approved package could not be downloaded.',503);
      });
      if(!response.ok||!response.body)throw failure('The approved package could not be downloaded.',503);
      const chunks:Buffer[]=[];
      for await(const chunk of response.body as any){
        if((received+=chunk.byteLength)>bytes)throw invalid();
        chunks.push(Buffer.from(chunk));
      }
      const data=Buffer.concat(chunks);
      if('sha512-'+createHash('sha512').update(data).digest('base64')!==integrity)throw invalid();
      const target=path.join(root,folder);
      await fs.mkdir(target,{recursive:true,mode:0o700});
      const archive=path.join(path.dirname(root),sha256(folder)+'.tgz');
      await fs.writeFile(archive,data,{flag:'wx',mode:0o600});
      // A fixed Apple tool, only after integrity verification. No lifecycle
      // scripts, external npm installation, registry config or credentials.
      await exec('/usr/bin/tar',['-xzf',archive,'--strip-components','1','--no-same-owner','-C',target],
        {cwd:root,env:workerEnv(root),timeout:20000,signal,maxBuffer:16384});
      await fs.unlink(archive);
    }
  }
  const cancel=new AbortController();
  signal=AbortSignal.any([signal,cancel.signal]);
  await Promise.allSettled(Array.from({length:4},()=>worker().catch(e=>cancel.abort(e))));
  signal.throwIfAborted();
  if(received!==bytes)throw invalid();
}

export async function testCandidate(dataDir:string,adapter:PackAdapter,work:Work,download:boolean,request=fetch){
  const pack=adapter.releases[0],inbox=packInbox(dataDir);
  if(!supportedHost()||download&&!onlinePack(pack))throw failure('No approved download for this platform.',409);
  await privateDirectory(inbox);
  const dest=path.join(inbox,pack.folder);
  if(download&&await fs.lstat(dest).catch(e=>{if(e.code!=='ENOENT')throw e;}))
    throw failure('An offline package already exists. Refresh and test it.',409);
  await requireSpace(inbox,pack.bytes+(download?bytes:0));
  const deps=await adapter.dependencies(pack);
  const stage=await fs.mkdtemp(path.join(inbox,'.check-')),root=path.join(stage,'candidate');
  try{
    if(download)await populate(root,AbortSignal.any([work.signal,AbortSignal.timeout(180000)]),request);
    else{
      // Match managePack's source after a rollback. The retained runtime
      // takes precedence over a second copy in the offline inbox.
      const home=engineHome(dataDir),retained=path.join(home,pack.folder);
      const present=async(dir:string)=>fs.lstat(dir).catch(e=>{if(e.code!=='ENOENT')throw e;return undefined;});
      const source=(await present(home))?.isDirectory()&&await present(retained)?retained:dest;
      await verifiedTree(source,pack);
      await fs.cp(source,root,{recursive:true,dereference:false,force:false,errorOnExist:true});
    }
    work.signal.throwIfAborted();
    await verifiedTree(root,pack);
    const stamp=packStamp(pack,deps);
    await adapter.smoke({...pack,root,stamp},work);
    await verifiedTree(root,pack);
    if(deps!==await adapter.dependencies(pack))throw failure('Runtime changed during verification.',409);
    work.signal.throwIfAborted();
    if(download)await fs.rename(root,dest);
    return {version:pack.version,checked:new Date().toISOString(),stamp};
  }finally{await fs.rm(stage,{recursive:true,force:true,maxRetries:3});}
}
