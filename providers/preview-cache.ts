import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {randomUUID} from 'node:crypto';

export function createPreviewClipCache(maxBytes=512*1024*1024,maxEntries=200){
 const entries=new Map<string,{file:string;bytes:number}>();
 let directory:Promise<string>|undefined;
 let bytes=0;
 const remove=async(key:string)=>{
  const entry=entries.get(key);if(!entry)return;
  entries.delete(key);bytes-=entry.bytes;await fs.unlink(entry.file).catch(()=>{});
 };
 return {
  async restore(key:string,target:string){
   const entry=entries.get(key);if(!entry)return false;
   try{await fs.copyFile(entry.file,target,fs.constants.COPYFILE_FICLONE);}
   catch{if(entries.get(key)===entry)await remove(key);return false;}
   if(entries.get(key)===entry){entries.delete(key);entries.set(key,entry);}
   return true;
  },
  async remember(key:string,source:string){
   const stat=await fs.stat(source);if(stat.size>maxBytes||entries.has(key))return;
   directory??=fs.mkdtemp(path.join(os.tmpdir(),'mediakie-proxy-clips-'));
   const target=path.join(await directory,randomUUID()+'.mp4');
   await fs.copyFile(source,target,fs.constants.COPYFILE_FICLONE);
   if(entries.has(key)){await fs.unlink(target).catch(()=>{});return;}
   entries.set(key,{file:target,bytes:stat.size});bytes+=stat.size;
   while(bytes>maxBytes||entries.size>maxEntries)await remove(entries.keys().next().value!);
  },
 };
}
