import fs from 'node:fs/promises';
import path from 'node:path';
import {hashFile,sha256} from './engine-files';
import {failure,type Work} from './engine-worker';

type Launch=(work:Work,timeout:number,onLine:(line:string)=>void)=>Promise<unknown>;

// Chrome occasionally stops responding during startup. A restart is only
// safe before frame 1, after the previous child group has closed, and with
// the same approved data and executable set. Keep a single capture deadline.
export async function captureFrames(work:Work,data:string,frames:number,launch:Launch,
  recheck:()=>Promise<void>,startupMs=25000){
  const input=path.join(work.dir,'input.json'),output=path.join(work.dir,'frames.pngs');
  await fs.writeFile(input,data,{flag:'wx',mode:0o600});
  const deadline=performance.now()+240000;
  work.progress('Starting capture browser',2);
  for(let attempt=0;attempt<2;attempt++){
    work.signal.throwIfAborted();
    const remaining=Math.floor(deadline-performance.now());
    if(remaining<=0)throw failure('Render exceeded its time limit.',409);
    const startup=new AbortController();
    const signal=AbortSignal.any([work.signal,startup.signal]);
    const timer=setTimeout(()=>startup.abort(),startupMs);
    let rendered=0,invalid=false;
    try{
      await launch({...work,signal},remaining,line=>{
        if(!/^FRAME \d+$/.test(line))return;
        clearTimeout(timer);
        rendered++;
        if(Number(line.slice(6))!==rendered||rendered>frames)invalid=true;
        work.progress('Capturing layers',5+rendered/frames*65);
      });
      if(invalid||rendered!==frames)throw failure('Incomplete frame capture.');
      return;
    }catch(e){
      if(work.signal.aborted||!startup.signal.aborted||rendered)throw e;
    }finally{clearTimeout(timer);}

    const file=await fs.lstat(output).catch(()=>undefined);
    if(attempt||!file?.isFile()||file.size!==0)
      throw failure('The capture browser did not respond. Render again.',503);
    work.progress('Restarting capture browser',3);
    await recheck();
    work.signal.throwIfAborted();
    if(await hashFile(input,20*1024*1024)!==sha256(data))throw failure('Source media changed.',409);
    await fs.unlink(output);
  }
}
