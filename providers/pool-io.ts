import fs from 'node:fs/promises';
import path from 'node:path';

// A disconnected volume, a broken symlink and denied access are not proof
// that a library entry has lost its file.
export async function missingLeaf(file:string|null){
  if(!file)return false;
  try{await fs.lstat(file);return false;}
  catch(error:any){
    return error.code==='ENOENT'&&
      await fs.lstat(path.dirname(file)).then(s=>s.isDirectory(),()=>false);
  }
}

// Keep open files bounded for large catalogs, including on older macOS limits.
// Stop scheduling after an error and drain in-flight operations before rollback.
export async function mapFiles<T,R>(items:readonly T[],work:(item:T,index:number)=>Promise<R>,limit=12){
  const result:R[]=new Array(items.length);
  let next=0;
  let failure:{error:unknown}|undefined;
  async function run(){
    while(next<items.length&&!failure){
      const i=next++;
      try{result[i]=await work(items[i],i);}
      catch(error){failure??={error};}
    }
  }
  await Promise.all(Array.from({length:Math.min(items.length,limit)},run));
  if(failure)throw failure.error;
  return result;
}
