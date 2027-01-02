import type {Express,Request,Response} from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {randomUUID} from 'node:crypto';
import type {ProductionAsset,ProductionLibrary} from '../src/models/assets';
import {fields} from '../src/models/motionData';
import {validateSceneSources} from './scene-sources';
import {guardLocalEngine,validateMotionSources} from './motion-sources';
import {failure,requireSpace,type Work} from './engine-worker';
import {hashFile,sha256} from './engine-files';

export type EngineStore={
  desktop:boolean;dataDir:string;projectId:(raw:unknown)=>string|null;projectDir:(id:string)=>string;
  libraryDir:(id:string)=>string;libraryUrl:(id:string,file:string)=>string;
  resolveFile:(raw:unknown,id:string)=>string|null;
  lock:<T>(id:string,fn:()=>Promise<T>)=>Promise<T>;
  read:(id:string)=>Promise<ProductionLibrary>;write:(id:string,data:ProductionLibrary)=>Promise<void>;
  scratch?:()=>string|undefined;
};
export type RenderResult={
  file:string;preview:string;extension:'mov'|'mp4'|'webm'|'glb'|'png';
  asset:Pick<ProductionAsset,'name'|'kind'|'role'|'tags'|'metadata'>&Partial<ProductionAsset>;
  sceneSource?:import('../src/models/productionScene').SceneSource;
  previewType?:'image/png'|'video/mp4'|'model/gltf-binary';info?:Record<string,unknown>;
};
type Runtime={stamp:string;version?:string;id?:string};
type Adapter<R extends Runtime,P>={
  name:string;runtime:()=>Promise<R>;
  plan:(id:string,data:ProductionLibrary,intent:unknown,rt:R)=>Promise<P>;
  render:(id:string,plan:P,runtime:R,work:Work,jobId:string)=>Promise<RenderResult>;
  cacheKey?:(plan:P)=>unknown;
};
type Entry={
  id:string;project:string;scope:string;revision:number;stamp:string;key:string;dir:string;intent:unknown;
  stage:'working'|'ready'|'saving'|'saved'|'failed';detail:string;progress:number;
  abort:AbortController;done:Promise<void>;saving?:Promise<void>;expires?:ReturnType<typeof setTimeout>;
  result?:RenderResult;digest?:string;assetId?:string;started:number;elapsed?:number;
};
export async function projectScope(d:EngineStore,id:string){
  const dir=d.projectDir(id);
  const meta=JSON.parse(await fs.readFile(path.join(dir,'project.json'),'utf8'));
  const stat=await fs.lstat(dir);
  if(!stat.isDirectory()||meta.id!==id)throw failure('Project not found',404);
  return sha256(JSON.stringify([id,stat.ino,stat.birthtimeMs,meta.createdAt]));
}
export function engineRoutes(app:Express,d:EngineStore){
  const jobs=new Map<string,Entry>();
  // Keep the durable binary stamp stable, but never revive an approval
  // after a disable/re-enable cycle or an upgrade followed by a rollback.
  const selections=new Map<string,string>();
  app.locals.engineSelectionChanged=(id:string)=>selections.set(id,randomUUID());
  const approval=(rt:Runtime)=>{
    const selection=rt.id&&selections.get(rt.id);
    return selection?sha256(JSON.stringify([rt.stamp,selection])):rt.stamp;
  };
  let active:Entry,stopping=false;
  const dispose=async(j:Entry)=>{
    clearTimeout(j.expires);jobs.delete(j.id);
    if(j.dir)await fs.rm(j.dir,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
  };
  function expire(j:Entry){
    clearTimeout(j.expires);
    j.expires=setTimeout(()=>void dispose(j),10*60*1000);
    j.expires.unref();
  }
  app.locals.productionEngineBusy=(id?:string)=>!!active&&(!id||active.project===id)||
    [...jobs.values()].some(j=>j.stage==='saving'&&(!id||j.project===id));
  app.locals.stopProductionEngines=async()=>{
    stopping=true;active?.abort.abort();
    // A save may be waiting for the project lock or finishing a committed
    // write. Let its cleanup finish before releasing the desktop workspace.
    await Promise.allSettled([...jobs.values()].map(async j=>{
      await j.done;await j.saving;await dispose(j);
    }));
    app.locals.clearCompilerCache?.();
  };
  return function install<R extends Runtime,P>(adapter:Adapter<R,P>){
    const prefix='/api/projects/:projectId/production/'+adapter.name;
    const route=(fn:(req:Request,res:Response,id:string,scope:string)=>Promise<unknown>)=>async(req:Request,res:Response)=>{
      try{
        guardLocalEngine(req,res);
        if(!d.desktop||stopping)throw failure('Use the local desktop app.',403);
        const id=d.projectId(req.params.projectId);
        if(!id)throw failure('Project not found',404);
        const scope=await projectScope(d,id);
        if(stopping)throw failure('Use the local desktop app.',403);
        await fn(req,res,id,scope);
      }catch(e:any){
        if(!res.destroyed&&!res.headersSent)res.status(e.status||500).json({error:e.status?e.message:'Local engine unavailable.'});
      }
    };
    const entry=(req:Request,id:string,scope:string)=>{
      const j=jobs.get(req.params.token);
      if(!j||j.project!==id||j.scope!==scope||!j.key.startsWith(adapter.name+'/'))throw failure('Render expired. Render again.',404);
      return j;
    };
    const view=(j:Entry)=>({id:j.id,stage:j.stage,progress:j.progress,detail:j.detail,elapsed:j.elapsed,assetId:j.assetId,
      metadata:j.result?.asset.metadata,info:j.result?.info});
    app.get(prefix+'/status',route(async(_req,res)=>{
      try{const rt=await adapter.runtime();res.json({available:true,stamp:approval(rt),version:rt.version});}
      catch{res.json({available:false});}
    }));
    const keyOf=(scope:string,revision:number,rt:R,plan:P)=>adapter.name+'/'+sha256(JSON.stringify([
      scope,revision,approval(rt),adapter.cacheKey?adapter.cacheKey(plan):plan
    ]));
    app.post(prefix+'/jobs',route(async(req,res,id,scope)=>{
      if(app.locals.engineMaintenance)throw failure('A local engine is busy.',409);
      const generation=app.locals.engineGeneration;
      const b=req.body;
      if(!fields(b,['projectId','revision','stamp','intent'])||b.projectId!==id||Buffer.byteLength(JSON.stringify(b))>256*1024)
        throw failure('Invalid render request.');
      const library=await d.read(id);
      if(b.revision!==library.revision)throw failure('Project changed. Review the source again.',409);
      const runtime=await adapter.runtime();
      if(approval(runtime)!==b.stamp)throw failure('Engine changed. Review the render again.',409);
      const plan=await adapter.plan(id,library,b.intent,runtime);
      // Runtime and asset verification may take seconds. Do not start an
      // expensive job against a deleted project or an out-of-date approval.
      if(await projectScope(d,id)!==scope||(await d.read(id)).revision!==library.revision)
        throw failure('Project changed. Review the source again.',409);
      if(generation!==app.locals.engineGeneration||app.locals.engineMaintenance||stopping)
        throw failure('Engine changed. Review the render again.',409);
      if(res.destroyed||req.aborted)throw failure('Render cancelled.',409);
      const key=keyOf(scope,library.revision,runtime,plan);
      const match=[...jobs.values()].find(j=>j.key===key&&(j.stage==='ready'||j.stage==='working'));
      if(match){if(match.stage==='ready')expire(match);res.json(view(match));return;}
      if(app.locals.productionEngineBusy()||stopping||app.locals.engineMaintenance||app.locals.bloodshotRenderCount?.())throw failure('A local engine is busy.',409);
      const job:Entry={id:randomUUID(),project:id,scope,revision:b.revision,stamp:b.stamp,
        key,dir:'',intent:b.intent,abort:new AbortController(),stage:'working',detail:'Preparing',progress:0,
        started:performance.now(),done:Promise.resolve()};
      active=job;jobs.set(job.id,job);
      job.done=(async()=>{
        try{
          for(const old of [...jobs.values()].filter(j=>j!==job&&j.stage!=='saving').slice(0,-2))await dispose(old);
          job.dir=await fs.mkdtemp(path.join(d.scratch?.()||os.tmpdir(),'mk-engine-'));
          await requireSpace(job.dir,800*1024*1024);
          const signal=job.abort.signal;
          signal.throwIfAborted();
          const peaks:Work['peaks']={};
          const result=await adapter.render(id,plan,runtime,{dir:job.dir,signal,peaks,
            progress:(stage,n)=>{job.detail=stage;job.progress=Math.min(99,Math.max(0,Math.round(n)));}},job.id);
          result.info={...result.info,peaks};
          signal.throwIfAborted();
          job.digest=await hashFile(result.file,250*1024*1024);
          if((await d.read(id)).revision!==job.revision||await projectScope(d,id)!==scope)throw failure('Project changed. Review the source again.',409);
          signal.throwIfAborted();
          job.result=result;job.elapsed=Math.round(performance.now()-job.started);
          job.stage='ready';job.detail='Ready';job.progress=100;expire(job);
        }catch(e:any){
          job.stage='failed';job.detail=e.status?e.message:'Local render failed.';
          if(job.dir)await fs.rm(job.dir,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
          expire(job);
        }finally{if(active===job)active=undefined;}
      })();
      res.status(202).json(view(job));
    }));
    app.get(prefix+'/jobs/:token',route(async(req,res,id,s)=>{res.json(view(entry(req,id,s)));}));
    app.get(prefix+'/jobs/:token/preview',route(async(req,res,id,s)=>{
      const j=entry(req,id,s);
      if(!j.result||!['ready','saved'].includes(j.stage))throw failure('Render is not ready.',409);
      expire(j);
      res.type(j.result.previewType??'video/mp4').sendFile(j.result.preview,{cacheControl:false});
    }));
    app.delete(prefix+'/jobs/:token',route(async(req,res,id,s)=>{
      const job=entry(req,id,s);
      if(job.stage==='saving')throw failure('Saving…',409);
      job.abort.abort();await job.done;await dispose(job);
      res.json({cancelled:true});
    }));
    app.post(prefix+'/jobs/:token/save',route(async(req,res,id,scope)=>{
      if(app.locals.engineMaintenance)throw failure('A local engine is busy.',409);
      const job=entry(req,id,scope);
      if(!fields(req.body,['revision'])||job.stage!=='ready'||job.revision!==req.body.revision||!job.result)
        throw failure('Review the completed render before saving.',409);
      clearTimeout(job.expires);job.stage='saving';
      let finished:()=>void;
      job.saving=new Promise<void>(resolve=>{finished=resolve;});
      try{
        const result=await d.lock(id,async()=>{
          const data=await d.read(id);
          if(data.revision!==job.revision||await projectScope(d,id)!==scope)throw failure('Project changed. Review the source again.',409);
          const rt=await adapter.runtime();
          if(approval(rt)!==job.stamp||job.key!==keyOf(scope,data.revision,rt,await adapter.plan(id,data,job.intent,rt)))
            throw failure('Engine changed. Review the render again.',409);
          const output=job.result;
          const name=randomUUID()+'.'+output.extension,file=path.join(d.libraryDir(id),name);
          const asset:ProductionAsset={...output.asset,id:'a_'+randomUUID(),url:d.libraryUrl(id,name),contentDigest:job.digest,
            createdAt:new Date().toISOString(),source:'imported'};
          if(res.destroyed||stopping||job.abort.signal.aborted)throw failure('Render cancelled.',409);
          const updated={...data,revision:data.revision+1,assets:[asset,...data.assets],
            ...(output.sceneSource&&{sceneSources:[...(data.sceneSources??[]),output.sceneSource]})};
          if(asset.sceneRender)validateSceneSources(updated);
          if(asset.motionRender)validateMotionSources(updated);
          await fs.copyFile(output.file,file,fs.constants.COPYFILE_EXCL);
          try{
            if(await hashFile(file)!==job.digest)throw failure('Render changed. Render again.',409);
            if(res.destroyed||stopping||job.abort.signal.aborted)throw failure('Render cancelled.',409);
            await d.write(id,updated);
          }catch(e){await fs.unlink(file).catch(()=>{});throw e;}
          job.assetId=asset.id;job.stage='saved';
          return {asset,library:updated};
        });
        res.json(result);
      }finally{
        if(!job.assetId)job.stage='ready';
        if(!stopping)expire(job);
        finished();
      }
    }));
  };
}
