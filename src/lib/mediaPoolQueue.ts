import {poolFormats} from '../models/poolFormats';
import {readSidecar,sidecarLimit,writeSidecar} from '../models/poolSidecar';
import {useSyncExternalStore} from 'react';
import {ui} from '../i18n';
import {notifyLibraryChanged} from './libraryEvents';
import {mediaContentType,type PoolInput,type PoolFile} from './mediaPoolImport';

type Failure={item:PoolFile;message:string};
type Job={
  ignored:number;total:number;added:number;skipped:number;done:number;failed:Failure[];
  binId:string;running:boolean;error:string;controller:AbortController;
  remaining:PoolInput;skipDuplicates:boolean;
};
const jobs=new Map<string,Job>();
export const poolImportRunning=(projectId:string)=>!!jobs.get(projectId)?.running;
const listeners=new Set<()=>void>();
function subscribe(fn:()=>void){listeners.add(fn);return ()=>{listeners.delete(fn);};}
export function usePoolImport(projectId:string){
  return useSyncExternalStore(subscribe,()=>jobs.get(projectId));
}
export function retryPoolImport(projectId:string,revision:number){
  const job=jobs.get(projectId);
  if(!job||job.running)return;
  return importPoolFiles(projectId,job.binId,revision,job.remaining,job.skipDuplicates);
}
export function clearPoolImport(projectId:string){
  const job=jobs.get(projectId);
  if(job?.running)return;
  if(job)releaseFinderMedia(projectId,job.remaining.files);
  jobs.delete(projectId);
  listeners.forEach(fn=>fn());
}
export async function poolRequest(base:string,route:string,init?:RequestInit){
  const res=await fetch(base+'/pool/'+route,init);
  const data=await res.json().catch(()=>null);
  if(!res.ok||!data)throw Object.assign(Error(data?.error||ui('Unable to update project assets.')),{
    status:res.status,...(res.status===410&&{missingAssetIds:data?.missingAssetIds}),
  });
  return data;
}
export const poolPost=(base:string,route:string,body:unknown)=>poolRequest(base,route,{
  method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
});
export function releaseFinderMedia(project:string,files:PoolFile[]){
  const tickets=files.flatMap(({file})=>'native' in file?[file.native]:[]);
  if(tickets.length)void poolPost('/api/projects/'+encodeURIComponent(project),'finder-release',{tickets}).catch(()=>{});
}

// Jobs are scoped to a project, not a mounted page. Switching workspace cannot
// redirect an upload. An interrupted commit is reconciled by digest on retry.
export async function importPoolFiles(projectId:string,binId:string,revision:number,input:PoolInput,skipDuplicates=true){
  const previous=jobs.get(projectId);
  if(previous?.running)return;
  const retry=previous?.remaining===input&&previous.binId===binId?previous:undefined;
  if(previous&&!retry)releaseFinderMedia(projectId,previous.remaining.files);
  const done=retry?retry.added+retry.skipped:0;
  const controller=new AbortController();
  const base='/api/projects/'+encodeURIComponent(projectId);
  const total=input.files.length;
  const job:Job={ignored:retry?.ignored??0,total:done+total,added:retry?.added??0,skipped:retry?.skipped??0,
    done,failed:[],binId,running:true,error:'',controller,remaining:input,skipDuplicates};
  const publish=()=>{
    jobs.set(projectId,{...job});
    listeners.forEach(fn=>fn());
  };
  publish();
  let cursor=0;
  let folders=input.folders;
  try{
    while(cursor<total || folders.length){
      if(controller.signal.aborted)break;
      // Bound both staging space and work lost to a stale revision.
      let bytes=0;
      const chunk:PoolFile[]=[];
      while(cursor+chunk.length<total&&chunk.length<100&&bytes<256*1024**2){
        const item=input.files[cursor+chunk.length];
        bytes+=item.file.size;
        chunk.push(item);
      }
      const tickets:{token:string;path:string[];sidecar?:ReturnType<typeof writeSidecar>}[]=[];
      let ignored=0;
      const failed:Failure[]=[];
      let committed=false;
      try{
        for(const item of chunk){
          if(controller.signal.aborted)break;
          const {file,path}=item;
          try{
            const mime=mediaContentType(file);
            if(!file.size||!Object.hasOwn(poolFormats,mime))throw Object.assign(Error(ui('Unsupported media type.')),{status:415});
            const {token,contentDigest,ignored:skippedMetadata}='native' in file
              ?await poolRequest(base,'finder-stage',{method:'POST',signal:controller.signal,
                body:JSON.stringify({ticket:file.native}),headers:{'Content-Type':'application/json'}})
              :await poolRequest(base,'stage',{method:'POST',signal:controller.signal,body:file,
                headers:{'Content-Type':mime,'X-File-Name':encodeURIComponent(file.name)}});
            if(skippedMetadata)ignored++;
            let sidecar;
            if(item.sidecar){
              try{
                if(item.sidecar.size<=sidecarLimit){
                  const fields=readSidecar(JSON.parse(await item.sidecar.text()),contentDigest);
                  if(fields)sidecar=writeSidecar(fields,contentDigest);
                }
              }catch{} // An unreadable companion cannot prevent importing media.
              if(!sidecar)ignored++;
            }
            tickets.push({token,path,sidecar});
          }catch(error:any){
            if(![400,413,415,422].includes(error.status))throw error;
            failed.push({item,message:ui(error.message)});
          }
          job.done=done+cursor+tickets.length+failed.length;
          if(job.done%10===0||chunk.length<10)publish();
        }
        if(controller.signal.aborted)break;
        if(tickets.length||folders.length){
          // A lost reply could mean the batch was committed. Reconcile by digest on retry.
          const result=await poolPost(base,'import',{items:tickets,folders:folders.slice(0,10000),skipDuplicates,revision,binId})
            .catch(error=>{if(!error.status||error.status>=500)job.skipDuplicates=true;throw error;});
          revision=result.revision;
          job.added+=result.added;
          job.skipped+=result.skipped;
          folders=folders.slice(10000);
        }
        committed=true;job.ignored+=ignored;
        releaseFinderMedia(projectId,chunk.filter(row=>!failed.some(f=>f.item===row)));
        job.failed=job.failed.concat(failed);
        cursor+=chunk.length;
        publish();
      }finally{
        if(!committed&&tickets.length)await poolPost(base,'discard',{tokens:tickets.map(t=>t.token)}).catch(()=>{});
      }
    }
  }catch(error:any){
    if(!controller.signal.aborted)job.error=ui(error.message);
  }finally{
    job.remaining={files:[...job.failed.map(f=>f.item),...input.files.slice(cursor)],folders,unreadable:[]};
    if(controller.signal.aborted)job.error=ui('Import stopped.');
    job.done=done+cursor;
    job.running=false;
    publish();
    notifyLibraryChanged(projectId);
  }
  return job;
}
