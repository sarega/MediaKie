import {mapFiles,missingLeaf} from './pool-io';
import {portableAssetFields} from '../src/models/mediaBins';
import {sortAssets} from '../src/models/librarySort';
import {constants,createReadStream} from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import type {ProductionAsset,SharedAsset} from '../src/models/assets';

const conflict=(message:string)=>Object.assign(new Error(message),{status:409});
export async function digest(file:string){
  const hash=createHash('sha256');
  for await(const chunk of createReadStream(file))hash.update(chunk);
  return hash.digest('hex');
}

// Older shared links may be independent copies. Only regular files pointing
// to the same inode or with the same contents are safe to reuse.
export async function verifySame(first:string,second:string){
  const [a,b]=await Promise.all([fs.lstat(first,{bigint:true}),fs.lstat(second,{bigint:true})]);
  if(!a.isFile()||!b.isFile())throw conflict('Media unavailable');
  if(a.ino!==0n && a.dev===b.dev && a.ino===b.ino)return;
  if(a.size!==b.size || await digest(first)!==await digest(second))
    throw conflict('Media has changed outside the project. Export the changed file before continuing.');
}

// A durable master catalog; project libraries are bins with independent links.
// Keep originals even if a project clears its history. Media is immutable.
export const sharedId=(projectId:string,asset:ProductionAsset)=>asset.globalAssetId||'shared_'+createHash('sha256').update(JSON.stringify([projectId,asset.id])).digest('hex');
export function createSharedLibrary(dir:string,resolve:(url:string,projectId:string)=>string|null) {
  const indexDir=path.join(dir,'index'), mediaDir=path.join(dir,'media');
  const ensure=()=>Promise.all([fs.mkdir(indexDir,{recursive:true}),fs.mkdir(mediaDir,{recursive:true})]);
  const fileFor=(id:string)=>path.join(indexDir,id+'.json');
  const validId=(id:string)=>/^shared_[a-f0-9]{64}$/.test(id);
  const queues=new Map<string,Promise<void>>();
  const lock=async<T>(id:string,task:()=>Promise<T>):Promise<T>=>{
    const prior=queues.get(id)||Promise.resolve();
    let release!:()=>void;
    const pending=new Promise<void>(r=>release=r);
    const current=prior.catch(()=>{}).then(()=>pending);
    queues.set(id,current);
    await prior.catch(()=>{});
    try{return await task();}finally{release();if(queues.get(id)===current)queues.delete(id);}
  };
  const write=async(asset:SharedAsset)=>{
    const temp=fileFor(asset.id)+'.'+randomUUID()+'.tmp';
    try{await fs.writeFile(temp,JSON.stringify(asset,null,2),{mode:0o600});await fs.rename(temp,fileFor(asset.id));}
    finally{await fs.unlink(temp).catch(()=>{});}
  };
  const read=async(id:string):Promise<SharedAsset|null>=>{
    if(!validId(id))return null;
    try{return JSON.parse(await fs.readFile(fileFor(id),'utf8'));}catch(e:any){if(e.code==='ENOENT')return null;throw e;}
  };
  const localPath=(asset:SharedAsset)=>{
    if(!asset.available||!asset.url.startsWith('/shared-library/'))return null;
    const name=asset.url.slice('/shared-library/'.length);
    return name.startsWith(asset.id+'.')&&name===path.basename(name)?path.join(mediaDir,name):null;
  };
  const missing=async(asset:SharedAsset)=>{
    const file=localPath(asset);
    if(file)return missingLeaf(file);
    // A local output may have vanished before the first shared link was
    // created. An unsaved remote URL is never a missing library file.
    if(asset.available||!/^\/(?:projects\/[\w-]+\/)?library\/[^/?#]+$/.test(asset.url))return false;
    return missingLeaf(resolve(asset.url,asset.originProjectId));
  };
  // Return true only if this call created the media path. Recovery must never
  // unlink pre-existing media, even when writing the new index fails.
  const link=async(from:string,to:string,allowCopy=true)=>{
    const source=await fs.lstat(from);
    if(!source.isFile())throw conflict('Expected regular media file');
    try{await fs.link(from,to);return true;}catch(error:any){
      if(error.code!=='EEXIST'){
        if(!['EXDEV','EPERM','ENOTSUP','EACCES'].includes(error.code))throw error;
        if(allowCopy){
          try{await fs.copyFile(from,to,constants.COPYFILE_EXCL);return true;}
          catch(copyError:any){if(copyError.code!=='EEXIST')throw copyError;}
        }
      }
    }
    await verifySame(from,to);
    return false;
  };
  const synchronized=new Map<string,string>();
  const indexed=new Map<string,Map<string,string>>();
  const sync=async(projectId:string,assets:ProductionAsset[])=>{
    const fingerprint=createHash('sha256').update(JSON.stringify(assets)).digest('hex');
    if(synchronized.get(projectId)===fingerprint)return;
    await ensure();
    let complete=true;
    const previousIndex=indexed.get(projectId);
    const nextIndex=new Map<string,string>();
    await mapFiles(assets,async asset=>{
      if(asset.globalAssetId)return;
      const id=sharedId(projectId,asset);
      const signature=createHash('sha256').update(JSON.stringify(portableAssetFields(asset))).digest('hex');
      nextIndex.set(id,signature);
      if(previousIndex?.get(id)===signature)return;
      await lock(id,async()=>{
      if(await fs.stat(fileFor(id)+'.removed').catch(()=>null))return;
      const previous=await read(id);
      const file=resolve(asset.url,projectId);
      const stat=file&&await fs.lstat(file).catch(()=>null);
      let url=previous?.available?previous.url:asset.url,available=previous?.available||false;
      if(file&&stat?.isFile()&&!stat.isSymbolicLink()) {
        const extension=path.extname(file).toLowerCase();
        if(/^\.[a-z0-9]{1,10}$/.test(extension)) {
          const filename=id+extension;
          await link(file,path.join(mediaDir,filename));
          url='/shared-library/'+filename;available=true;
        }
      }
      if(!available){complete=false;nextIndex.delete(id);}
      const {sequenceManifestUrl,...fields}=portableAssetFields(asset);
      const next:SharedAsset={...fields,id,globalAssetId:id,originAssetId:asset.id,originProjectId:projectId,originProjectName:projectId,url,available,...(previous?.catalogOverride?{catalogOverride:true,name:previous.name,role:previous.role,tags:previous.tags}:{})};
      if(JSON.stringify(previous)!==JSON.stringify(next))await write(next);
      });
    },6);
    indexed.set(projectId,nextIndex);
    if(complete)synchronized.set(projectId,fingerprint);else synchronized.delete(projectId);
  };
  // Earlier releases allowed "Shared Library only" deletion while a project
  // still owned the file. Re-index it only after an explicit user decision.
  const restore=async(projectId:string,asset:ProductionAsset,original:string)=>{
    const id=sharedId(projectId,asset);
    const ext=path.extname(original).toLowerCase();
    if(!validId(id)||!/^\.[a-z0-9]{1,10}$/.test(ext))throw Object.assign(Error('Invalid media identity'),{status:400});
    await ensure();
    await lock(id,async()=>{
      const previous=await read(id);
      const filename=id+ext;
      const target=path.join(mediaDir,filename);
      const {sequenceManifestUrl,...fields}=portableAssetFields(asset);
      const restored:SharedAsset={
        ...fields,originProjectId:projectId,originProjectName:projectId,originAssetId:asset.id,
        ...previous,id,globalAssetId:id,url:'/shared-library/'+filename,available:true,
      };
      let created=false;
      try{
        created=await link(original,target,false);
        await write(restored);
      }catch(error:any){
        if(created)await fs.unlink(target).catch(()=>{});
        if(error.status===409)throw error;
        throw conflict('Could not restore the shared link.');
      }
      await fs.unlink(fileFor(id)+'.removed').catch(error=>{if(error.code!=='ENOENT')throw error;});
    });
  };
  const list=async()=>{
    await ensure();
    const names=(await fs.readdir(indexDir)).filter(name=>/^shared_[a-f0-9]{64}\.json$/.test(name));
    const assets=await mapFiles(names,name=>read(name.slice(0,-5)));
    const entries=assets.filter((asset):asset is SharedAsset=>!!asset);
    return sortAssets(await mapFiles(entries,async asset=>{
      const file=localPath(asset);
      if(file&&!(await fs.lstat(file).catch(()=>null))?.isFile())return {...asset,available:false};
      return asset;
    }));
  };
  const update=async(id:string,patch:Pick<SharedAsset,'name'|'role'|'tags'>)=>lock(id,async()=>{
    const asset=await read(id);if(!asset)return null;
    const next={...asset,...patch,catalogOverride:true};await write(next);return next;
  });
  // Keep all affected master locks until the project catalog and its history
  // have committed. Renames are reversible if any file or write fails.
  const removeWithProject=async(ids:string[],files:string[],commit:()=>Promise<void>,missingOnly=false)=>{
    const ordered=[...new Set(ids)].sort();
    const staged=new Map<string,string>();
    const markers:string[]=[];
    const stage=async(file:string)=>{
      if(staged.has(file))return;
      const stat=await fs.lstat(file).catch(error=>{if(error.code!=='ENOENT')throw error;return null;});
      if(!stat)return;
      if(!stat.isFile()||stat.isSymbolicLink())throw new Error('Expected regular library file');
      const temporary=path.join(path.dirname(file),'.deleted-'+randomUUID());
      await fs.rename(file,temporary);
      staged.set(file,temporary);
    };
    const run=async(i:number):Promise<{removed:number;cleanupPending:boolean}>=>{
      if(i<ordered.length)return lock(ordered[i],()=>run(i+1));
      try {
        for(const id of ordered){
          const master=await read(id);
          if(missingOnly&&(!master||master.id!==id||master.keep||!await missing(master)))
            throw conflict('Selection has changed. Refresh the library.');
          if(!master)continue;
          const marker=fileFor(id)+'.removed';
          await fs.writeFile(marker,'removed',{flag:'wx'});
          markers.push(marker);
          const file=localPath(master);
          // Never touch the media path on a metadata-only confirmation,
          // even if the user put a file back since the first click.
          if(file&&!missingOnly)await stage(file);
          await stage(fileFor(id));
        }
        if(!missingOnly)for(const file of files)await stage(file);
        await commit();
      }catch(error){
        for(const [file,temp] of [...staged].reverse())await fs.rename(temp,file);
        for(const marker of markers)await fs.unlink(marker);
        throw error;
      }
      const results=await Promise.allSettled([...staged.values()].map(file=>fs.unlink(file)));
      return {removed:markers.length,cleanupPending:results.some(r=>r.status==='rejected')};
    };
    return run(0);
  };
  const remove=async(id:string)=>(await removeWithProject([id],[],async()=>{})).removed>0;
  const forgetMissing=(ids:string[],commit:()=>Promise<void>)=>removeWithProject(ids,[],commit,true);
  const purge=async(id:string):Promise<{removed:boolean;freedBytes:number}>=>lock(id,async()=>{
    const asset=await read(id);
    if(!asset)return {removed:false,freedBytes:0};
    const file=localPath(asset);
    let freedBytes=0;
    if(file){
      const stat=await fs.lstat(file).catch(()=>null);
      if(stat?.isFile()&&!stat.isSymbolicLink()&&stat.nlink===1)freedBytes=stat.size;
      await fs.unlink(file).catch((e:any)=>{if(e.code!=='ENOENT')throw e;});
    }
    await fs.unlink(fileFor(id)).catch((e:any)=>{if(e.code!=='ENOENT')throw e;});
    await fs.unlink(fileFor(id)+'.removed').catch(()=>{});
    return {removed:true,freedBytes};
  });
  const listMediaFiles=async():Promise<string[]>=>{
    await ensure();
    return (await fs.readdir(mediaDir)).filter(name=>/^shared_[a-f0-9]{64}\.[a-z0-9]{1,10}$/.test(name));
  };
  const purgeOrphanFile=async(filename:string):Promise<number>=>{
    if(filename!==path.basename(filename)||!/^shared_[a-f0-9]{64}\.[a-z0-9]{1,10}$/.test(filename))return 0;
    const full=path.join(mediaDir,filename);
    const stat=await fs.lstat(full).catch(()=>null);
    if(!stat?.isFile()||stat.isSymbolicLink())return 0;
    await fs.unlink(full).catch((e:any)=>{if(e.code!=='ENOENT')throw e;});
    return stat.nlink===1?stat.size:0;
  };
  return {sync,restore,list,read,localPath,link,mediaDir,update,remove,removeWithProject,missing,forgetMissing,purge,listMediaFiles,purgeOrphanFile};
}
