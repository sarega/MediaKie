import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
export const sha256=(data:Buffer|string)=>createHash('sha256').update(data).digest('hex');
export async function hashFile(file:string,limit=512*1024*1024){
  const stat=await fs.lstat(file);
  if(!stat.isFile()||stat.size>limit)throw Error('Invalid engine file.');
  const hash=createHash('sha256');
  for await(const part of createReadStream(file))hash.update(part);
  return hash.digest('hex');
}

// Content addresses cover every regular file and its relative name, including
// dependency metadata. Never follow links or accept extra executables.
export async function inventory(root:string){
  const entries:{name:string;bytes:number;hash:string}[]=[];
  let bytes=0;
  async function scan(dir:string,depth:number){
    if(depth>32||!(await fs.lstat(dir)).isDirectory())throw Error('Invalid engine directory.');
    for(const item of await fs.readdir(dir,{withFileTypes:true})){
      const file=path.join(dir,item.name);
      if(item.isDirectory()){await scan(file,depth+1);continue;}
      if(!item.isFile()||entries.length>=20000)throw Error('Unsupported engine file.');
      const size=(await fs.lstat(file)).size;
      bytes+=size;
      if(bytes>600*1024*1024)throw Error('Engine is too large.');
      entries.push({name:path.relative(root,file),bytes:size,hash:''});
    }
  }
  await scan(root,0);
  entries.sort((a,b)=>a.name<b.name?-1:a.name===b.name?0:1);
  for(let i=0;i<entries.length;i+=16){
    await Promise.all(entries.slice(i,i+16).map(async o=>{
      const file=path.join(root,o.name);
      o.hash=o.bytes<512*1024?sha256(await fs.readFile(file)):await hashFile(file);
    }));
  }
  return {bytes,files:entries.length,hash:sha256(JSON.stringify(entries))};
}
