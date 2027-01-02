import {execFile,spawn} from 'node:child_process';
import {promisify} from 'node:util';
import fs from 'node:fs/promises';
import path from 'node:path';
import {findMediaBinary} from './media-audio';
import {hashFile,sha256} from './engine-files';
import {bundledEngineTools} from './engine-tool-pins';

export const failure=(message:string,status=422)=>Object.assign(Error(message),{status});
const exec=promisify(execFile);
export type Work={
  dir:string;signal:AbortSignal;progress:(stage:string,value:number)=>void;
  peaks?:{diskBytes?:number;residentBytes?:number;cpuPercent?:number};
};
export const toolPath='/usr/bin:/bin:/opt/homebrew/bin:/usr/local/bin';
export const workerEnv=(dir:string)=>({HOME:dir,TMPDIR:dir,PATH:toolPath,LANG:'C',LC_ALL:'C'});
export async function trustedMediaTools(){
  const tools=await Promise.all((['ffmpeg','ffprobe'] as const).map(async name=>{
    const file=await findMediaBinary(name);
    if(!path.isAbsolute(file))throw failure('FFmpeg or FFprobe is unavailable.',503);
    const real=await fs.realpath(file);
    await fs.access(real,fs.constants.X_OK);
    const digest=await hashFile(real);
    const pinned=name==='ffmpeg'?'c08f5692a92f78fb885771459b0a6777ef9a292bbe76a60903824ba2a0eb5257':
      '2be7de29a21542e884ac687e284afb911415bfdd63eef51e945f777b6ac3935a';
    if(digest!==pinned&&digest!==bundledEngineTools[name])throw failure('This FFmpeg build has not been verified.',503);
    return {file:real,digest};
  }));
  return {ffmpeg:tools[0].file,ffprobe:tools[1].file,stamp:sha256(JSON.stringify(tools))};
}
export const requiredDiskSpace=(bytes:number)=>bytes+128*1024*1024;
export async function requireSpace(dir:string,bytes:number){
  const disk=await fs.statfs(dir);
  if(disk.bavail*disk.bsize<requiredDiskSpace(bytes))throw failure('Not enough free space for this render.',507);
}
// Only app-owned callers resolve programs and arguments. No command strings,
// inherited credentials, stdin or model-controlled environment variables.
export function runEngine(file:string,args:string[],work:Work,options:{
  timeout:number;env?:Record<string,string>;onLine?:(line:string)=>void;limit?:number;
  cwd?:string;browser?:boolean;maxDisk?:number;
}){
  const {signal,dir}=work;
  signal.throwIfAborted();
  return new Promise<Buffer>((resolve,reject)=>{
    const child=spawn(file,args,{cwd:options.cwd??dir,env:{...workerEnv(dir),...options.env},
      detached:true,stdio:['ignore','pipe','pipe']});
    let bytes=0,partial='',error:Error|undefined,force:ReturnType<typeof setTimeout>,closed=false,chrome:number|undefined;
    const chunks:Buffer[]=[];
    const kill=(pid:number|undefined,sig:NodeJS.Signals)=>{
      if(!pid||!Number.isSafeInteger(pid)||pid<=1)return;
      try{process.kill(-pid,sig);}catch{}
    };
    const stop=(message:string)=>{
      if(error||closed)return;
      error=failure(message,409);
      kill(child.pid,'SIGTERM');
      if(options.browser)kill(chrome,'SIGTERM');
      force=setTimeout(()=>{kill(child.pid,'SIGKILL');if(options.browser)kill(chrome,'SIGKILL');},1100);
    };
    const abort=()=>stop('Render cancelled.');
    signal.addEventListener('abort',abort,{once:true});
    const timer=setTimeout(()=>stop('Render exceeded its time limit.'),options.timeout);
    // Sample only the detached worker and its private browser group. No
    // command lines, credentials or unrelated process data leave the sampler.
    const peaks=work.peaks??{};
    let sampling=false;
    const sample=async()=>{
      if(sampling||closed||!child.pid)return;
      sampling=true;
      try{
        const {stdout:output}=await exec('/bin/ps',['-axo','pgid=,rss=,pcpu='],{env:workerEnv(dir),timeout:2000});
        if(closed)return;
        let rss=0,cpu=0;
        for(const row of output.trim().split('\n')){
          const [group,kb,usage]=row.trim().split(/\s+/).map(Number);
          if(group!==child.pid&&group!==chrome)continue;
          if(Number.isFinite(kb))rss+=kb*1024;
          if(Number.isFinite(usage))cpu+=usage;
        }
        peaks.residentBytes=Math.max(peaks.residentBytes||0,rss);
        peaks.cpuPercent=Math.max(peaks.cpuPercent||0,Math.round(cpu*10)/10);
        if(rss>3584*1024*1024)stop('Render exceeded its memory limit.');
      }catch{
        // Restricted hosts can deny ps synchronously. Do not crash the
        // desktop process or silently claim that a memory sample was taken.
        if(monitor)clearInterval(monitor);
      }finally{sampling=false;}
    };
    const monitor=options.maxDisk&&process.platform==='darwin'&&setInterval(sample,600);
    let checking=false;
    const disk=options.maxDisk&&setInterval(async()=>{
      if(checking||closed)return;
      checking=true;
      try{
        let bytes=0;
        const dirs=[dir];
        while(dirs.length&&!closed){
          const folder=dirs.pop();
          for(const item of await fs.readdir(folder,{withFileTypes:true})){
            const f=path.join(folder,item.name);
            if(item.isDirectory())dirs.push(f);
            else if(item.isFile())bytes+=(await fs.lstat(f).catch(()=>({size:0}))).size;
            if(bytes>options.maxDisk){stop('Render exceeded its disk limit.');return;}
          }
        }
        peaks.diskBytes=Math.max(peaks.diskBytes||0,bytes);
      }catch{/* Temporary files may disappear between enumeration and stat. */}
      finally{checking=false;}
    },1000);
    const count=(n:number)=>{
      bytes+=n;
      if(bytes>(options.limit??1024*1024))stop('Engine output exceeded its limit.');
      return !error;
    };
    child.stderr.on('data',(b:Buffer)=>count(b.length));
    child.stdout.on('data',(b:Buffer)=>{
      if(!count(b.length)&&!options.browser)return;
      if(!error)chunks.push(b);
      if(!options.onLine&&!options.browser)return;
      const lines=(partial+b.toString('utf8')).split('\n');
      partial=lines.pop();
      for(const line of lines){
        if(options.browser&&/^BROWSER \d+$/.test(line)){
          chrome=Number(line.slice(8));
          if(error)kill(chrome,'SIGKILL');
        }
        options.onLine?.(line);
      }
    });
    child.once('error',()=>stop('Engine could not start.'));
    child.once('close',code=>{
      closed=true;clearTimeout(timer);clearTimeout(force);if(disk)clearInterval(disk);if(monitor)clearInterval(monitor);
      signal.removeEventListener('abort',abort);
      if(error||code!==0){
        kill(child.pid,'SIGKILL');if(options.browser)kill(chrome,'SIGKILL');
        reject(error??failure('Local engine failed. Check the runtime and try again.',503));
      }else resolve(Buffer.concat(chunks));
    });
    if(signal.aborted)abort();
  });
}
