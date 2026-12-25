import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {randomUUID} from 'node:crypto';

export function createPreviewClipCache(maxBytes=512*1024*1024,maxEntries=200,persistentDirectory?:string){
 const entries=new Map<string,{file:string;bytes:number}>();
 let directory:Promise<string>|undefined;
 let bytes=0;
 const remove=async(key:string)=>{
  const entry=entries.get(key);if(!entry)return;
  entries.delete(key);bytes-=entry.bytes;await fs.unlink(entry.file).catch(()=>{});
 };
 const prune=async()=>{while(bytes>maxBytes||entries.size>maxEntries)await remove(entries.keys().next().value!);};
 const initialize=()=>directory??=(async()=>{
  if(!persistentDirectory)return fs.mkdtemp(path.join(os.tmpdir(),'mediakie-proxy-clips-'));
  await fs.mkdir(persistentDirectory,{recursive:true,mode:0o700});
  if(!(await fs.lstat(persistentDirectory)).isDirectory())throw Error('Invalid clip cache directory');
  const files:{key:string;file:string;bytes:number;used:number}[]=[];
  for(const entry of await fs.readdir(persistentDirectory,{withFileTypes:true})){
   if(!entry.isFile()||!/^([a-f0-9]{64})\.mp4$/.test(entry.name))continue;
   const file=path.join(persistentDirectory,entry.name),stat=await fs.stat(file).catch(()=>null);
   if(stat&&stat.size>0)files.push({key:entry.name.slice(0,-4),file,bytes:stat.size,used:stat.mtimeMs});
  }
  files.sort((a,b)=>a.used-b.used);
  for(const entry of files){entries.set(entry.key,{file:entry.file,bytes:entry.bytes});bytes+=entry.bytes;}
  await prune();return persistentDirectory;
 })();
 return {
  async restore(key:string,target:string){
   if(persistentDirectory)try{await initialize();}catch{return false;}
   const entry=entries.get(key);if(!entry)return false;
   try{await fs.copyFile(entry.file,target,fs.constants.COPYFILE_FICLONE);}
   catch{if(entries.get(key)===entry)await remove(key);return false;}
   if(entries.get(key)===entry){entries.delete(key);entries.set(key,entry);if(persistentDirectory){const now=new Date();await fs.utimes(entry.file,now,now).catch(()=>{});}}
   return true;
  },
  reset(){
   entries.clear();
   bytes=0;
   directory=undefined;
  },
  async remember(key:string,source:string){
   if(persistentDirectory){if(!/^[a-f0-9]{64}$/.test(key))return;await initialize();}
   const stat=await fs.stat(source);if(stat.size>maxBytes||entries.has(key))return;
   let dir=await initialize();
   if(persistentDirectory)await fs.mkdir(dir,{recursive:true,mode:0o700});
   const temporary=path.join(dir,'.pending-'+randomUUID()+'.mp4');
   const target=path.join(dir,persistentDirectory?key+'.mp4':randomUUID()+'.mp4');
   try{
    await fs.copyFile(source,temporary,fs.constants.COPYFILE_FICLONE);
    if(entries.has(key))return;
    if(persistentDirectory){
     try{await fs.link(temporary,target);}catch(e:any){if(e.code==='EEXIST')return;throw e;}
    }else await fs.rename(temporary,target);
    if(entries.has(key))return;
    entries.set(key,{file:target,bytes:stat.size});bytes+=stat.size;
    await prune();
   }finally{await fs.unlink(temporary).catch(()=>{});}
  },
 };
}
