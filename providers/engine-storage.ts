import fs from 'node:fs/promises';
import path from 'node:path';
import type {ProductionLibrary} from '../src/models/assets';
import {engineHome,packInbox,type PackAdapter} from './engine-packs';
import type {EngineStore} from './engine-jobs';
import {measureDirBytes} from './storage-info';
import {compilerScratchBytes} from './bloodshot-packs';
import {requiredDiskSpace} from './engine-worker';

async function directory(root:string){
  return !!root&&(await fs.lstat(root).catch(()=>null))?.isDirectory();
}
const measure=async(root:string)=>await directory(root)?measureDirBytes(root):0;
async function application(){
  const host=await fs.realpath(process.execPath);
  let dir=path.dirname(host);
  while(path.dirname(dir)!==dir){
    if(dir.endsWith('.app')&&host.startsWith(path.join(dir,'Contents')+path.sep))
      return {appBytes:await measure(dir),bundle:true};
    dir=path.dirname(dir);
  }
  return {appBytes:await measure(path.resolve('dist')),bundle:false,hostBytes:(await fs.stat(host)).size};
}

// Count local files only. Never resolve URLs from the project or reconcile
// the library in response to a read-only Settings visit. Source size is the
// compact JSON payload within production.json, not extra disk allocation.
async function projects(dataDir:string){
  const root=path.join(dataDir,'projects');
  let mediaBytes=0,renderBytes=0,sourceBytes=0,sources=0,unreadable=0;
  if(await directory(root))for(const entry of await fs.readdir(root,{withFileTypes:true})){
    if(!entry.isDirectory()||entry.name.startsWith('.'))continue;
    const folder=path.join(root,entry.name),lib=path.join(folder,'library'),file=path.join(folder,'production.json');
    const media=await directory(lib);
    if(media)mediaBytes+=await measureDirBytes(lib);
    try{
      const st=await fs.lstat(file);
      if(!st.isFile()||st.size>64*1024*1024){unreadable++;continue;}
      const data:ProductionLibrary=JSON.parse(await fs.readFile(file,'utf8'));
      for(const list of [data.motionSources,data.sceneSources])if(Array.isArray(list)&&list.length){
        sources+=list.length;sourceBytes+=Buffer.byteLength(JSON.stringify(list));
      }
      if(!media||!Array.isArray(data.assets))continue;
      const seen=new Set<string>();
      for(const a of data.assets){
        if(!(a?.motionRender||a?.sceneRender)||typeof a.url!=='string')continue;
        const name=path.posix.basename(a.url);
        if(!/^[a-zA-Z0-9_-]+\.(?:mp4|mov|webm|png|glb)$/.test(name)||seen.has(name))continue;
        seen.add(name);
        const s=await fs.lstat(path.join(lib,name)).catch(()=>null);
        if(s?.isFile())renderBytes+=s.size;
      }
    }catch(e:any){if(e.code!=='ENOENT')unreadable++;}
  }
  return {mediaBytes,renderBytes,sourceBytes,sources,unreadable};
}

export async function engineStorage(d:EngineStore,adapters:PackAdapter[],cacheBytes:number){
  const home=engineHome(d.dataDir);
  const owned=await directory(home);
  const packs=adapters.flatMap(a=>a.releases);
  const [app,library,offlineBytes,scratchBytes,availableEngineBytes,sizes]=await Promise.all([
    application(),projects(d.dataDir),measure(packInbox(d.dataDir)),measure(d.scratch?.()??''),
    fs.statfs(d.dataDir).then(s=>s.bavail*s.bsize).catch(()=>undefined),
    Promise.all(packs.map(p=>owned?measure(path.join(home,p.folder)):0))
  ]);
  let installedBytes=0,toolchainBytes=0;
  const folders:Record<string,number>={};
  for(const [i,p] of packs.entries()){
    folders[p.folder]=sizes[i];
    if(p.id==='blood')toolchainBytes+=sizes[i];
    else installedBytes+=sizes[i];
  }
  return {...app,...library,cacheBytes,offlineBytes,scratchBytes,installedBytes,toolchainBytes,folders,
    availableEngineBytes,minimumCompileBytes:requiredDiskSpace(compilerScratchBytes)};
}
