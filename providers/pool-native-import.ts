import fs from 'node:fs/promises';
import {constants,type BigIntStats} from 'node:fs';
import type {Readable} from 'node:stream';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import type {Express} from 'express';
import {poolMime} from '../src/models/poolFormats';
import {sidecarLimit} from '../src/models/poolSidecar';
import {consumePoolGrant,desktopOnly} from './pool-folders';
import {poolError,type PoolStore} from './media-pool';

type Source={file:string;signature:string;size:number};
type Entry=Source&{mime:string;name:string;folders:string[];sidecar?:Source};
type Stage=(id:string,name:string,mime:string,length:number,stream:Readable,companion?:unknown,checkSource?:()=>Promise<void>)=>Promise<{
  token:string;contentDigest:string;bytes:number;ignored?:boolean
}>;
const signature=(s:BigIntStats)=>[s.dev,s.ino,s.size,s.mtimeNs,s.ctimeNs].join('-');
const changed=()=>poolError('Finder selection changed. Select the files again.',422);
const validPart=(s:string)=>s&&!s.startsWith('.')&&!/[\\/:\x00-\x1f]/.test(s);

// Only an explicit selection from the native dialog can authorize these
// reads. Never take disk paths from the WebView, even for companion JSON.
async function openSource(row:Source){
  if(await fs.realpath(row.file)!==row.file)throw changed();
  const handle=await fs.open(row.file,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  try{
    const stat=await handle.stat({bigint:true});
    if(!stat.isFile()||signature(stat)!==row.signature)throw changed();
    return handle;
  }catch(error){await handle.close();throw error;}
}

async function scan(paths:string[],data:string){
  const files=new Map<string,Entry>(),companions=new Map<string,Source>();
  const folders:string[][]=[],unreadable:string[]=[];
  const visited=new Set<string>();
  const walk=async(file:string,parents:string[])=>{
    if(visited.size>=100000)throw poolError('Select fewer files at a time.',413);
    const leaf=path.basename(file);
    if(leaf.startsWith('.')||visited.has(file))return;
    visited.add(file);
    const label=[...parents,leaf];
    try{
      if(!validPart(leaf)||file===data||file.startsWith(data+path.sep)||await fs.realpath(file)!==file)throw changed();
      const stat=await fs.lstat(file,{bigint:true});
      if(stat.isDirectory()){
        if(parents.length>=64||leaf.length>200||data.startsWith(file+path.sep))throw changed();
        const children=await fs.readdir(file);
        folders.push(label);
        for(const child of children.sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}))){
          await walk(path.join(file,child),label);
        }
        return;
      }
      if(!stat.isFile())throw changed();
      const source={file,signature:signature(stat),size:Number(stat.size)};
      const ext=path.extname(leaf).slice(1).toLowerCase();
      if(ext==='json')companions.set(file.slice(0,-5),source);
      else files.set(file,{...source,mime:Object.hasOwn(poolMime,ext)?poolMime[ext]:'',folders:parents,name:leaf});
    }catch(error:any){
      if(error.status===413)throw error;
      unreadable.push(label.join('/'));
    }
  };
  for(const picked of paths){
    try{
      if(typeof picked!=='string'||!path.isAbsolute(picked)||picked===path.parse(picked).root||
        (await fs.lstat(picked)).isSymbolicLink())throw changed();
      await walk(await fs.realpath(picked),[]);
    }catch(error:any){
      if(error.status===413)throw error;
      unreadable.push(typeof picked==='string'?path.basename(picked):'?');
    }
  }
  for(const [media,companion] of companions){
    const row=files.get(media);
    if(row?.mime)row.sidecar=companion;
    else unreadable.push(path.basename(companion.file));
  }
  return {files:[...files.values()],folders,unreadable};
}

export function installNativePoolImport(app:Express,d:PoolStore,base:string,stage:Stage){
  const sources=new Map<string,{entry:Entry;project:string;expires:number}>();
  setInterval(()=>{
    for(const [id,item] of sources)if(item.expires<Date.now())sources.delete(id);
  },15*60*1000).unref();
  app.post(base+'/finder',d.route(async(req,res,id)=>{
    desktopOnly(res);
    const {paths}=await consumePoolGrant(process.cwd(),req.body?.ticket,'import');
    if(!Array.isArray(paths)||!paths.length||paths.length>100000)throw poolError('Invalid import batch.');
    const data=await fs.realpath(path.dirname(d.sharedDir));
    const input=await scan(paths,data);
    if(sources.size+input.files.length>200000)throw poolError('Select fewer files at a time.',413);
    const expires=Date.now()+12*60*60*1000;
    const files=input.files.map(entry=>{
      const native=randomUUID();
      sources.set(native,{entry,project:id,expires});
      return {file:{name:entry.name,type:entry.mime,size:entry.size,native},path:entry.folders,companion:!!entry.sidecar};
    });
    res.json({...input,files});
  }));
  app.post(base+'/finder-stage',d.route(async(req,res,id)=>{
    desktopOnly(res);
    const item=sources.get(req.body?.ticket);
    if(!item||item.project!==id||item.expires<Date.now())throw poolError('Import expired. Choose the files again.',409);
    const row=item.entry;
    let sidecar:unknown;
    if(row.sidecar){
      sidecar=null;
      if(row.sidecar.size<=sidecarLimit){
        try{
          const side=await openSource(row.sidecar);
          try{sidecar=JSON.parse(await side.readFile('utf8'));}
          finally{await side.close();}
        }catch{} // A stale or unreadable companion must not block the media.
      }
    }
    const handle=await openSource(row).catch(()=>{throw changed();});
    try{
      const stream=handle.createReadStream({autoClose:false});
      res.once('close',()=>stream.destroy());
      const result=await stage(id,row.name,row.mime,row.size,stream,sidecar,async()=>{
        // An editor can replace or rewrite the file while a long copy runs.
        if(signature(await handle.stat({bigint:true}))!==row.signature||
          signature(await fs.lstat(row.file,{bigint:true}))!==row.signature||await fs.realpath(row.file)!==row.file)
          throw changed();
      });
      res.json(result);
    }catch(error:any){
      if(error.status)throw error;
      throw changed();
    }finally{await handle.close();}
  }));
  app.post(base+'/finder-release',d.route(async(req,res,id)=>{
    desktopOnly(res);
    if(!Array.isArray(req.body?.tickets))throw poolError('Invalid import batch.');
    for(const key of req.body.tickets)if(sources.get(key)?.project===id)sources.delete(key);
    res.json({ok:true});
  }));
}
