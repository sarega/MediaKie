import {onlinePack,testCandidate} from './engine-download';
import type {Express,Request,Response} from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {guardLocalEngine} from './motion-sources';
import {fields} from '../src/models/motionData';
import {engineHome,inspectPack,knownVersions,managePack,packInbox,readPack,supportedHost,unknownRuntime,unsupportedHost,
  type PackAdapter,type PackState} from './engine-packs';
import {failure} from './engine-worker';
import {sha256} from './engine-files';
import type {EngineStore} from './engine-jobs';
import {engineStorage} from './engine-storage';
import {engineCapabilities} from '../src/models/productionEngines';

function review(adapter:PackAdapter,state:PackState|undefined){
  return sha256(JSON.stringify([adapter.releases,state,process.platform,process.arch]));
}
// A portable project may arrive on a clean Mac with only an older, approved
// offline pack. Bind that choice to its own review. Never take a path or a
// version from the request, or reuse an approval to install the latest pack.
function earlierRelease(adapter:PackAdapter,state:PackState|undefined){
  const [latest,earlier]=adapter.releases;
  if(!earlier||state&&(!knownVersions(adapter,state)||state.selected!==latest.version))return;
  return {...earlier,review:sha256(JSON.stringify(['restore',review(adapter,state),earlier.hash]))};
}
export function installEngineManager(app:Express,d:EngineStore,adapters:PackAdapter[]){
  const prefix='/api/desktop/production-engines',home=engineHome(d.dataDir),inbox=packInbox(d.dataDir);
  const tests=new Map<string,{version:string;checked:string;passed:boolean}>();
  let stopping=false,current:{controller:AbortController;done:Promise<void>}|undefined;
  app.locals.stopEngineMaintenance=async()=>{
    stopping=true;current?.controller.abort();await current?.done.catch(()=>{});
  };
  function guard(req:Request,res:Response){
    guardLocalEngine(req,res);
    if(!d.desktop||stopping)throw failure('Use the local desktop app.',403);
  }
  function error(e:any,res:Response){
    if(!res.headersSent&&!res.destroyed)res.status(e.status||422).json({error:e.status?e.message:'Check the offline package and its dependencies.'});
  }
  async function info(adapter:PackAdapter,folders:Record<string,number>){
    const latest=adapter.releases[0];
    let state:PackState|undefined;
    try{state=await readPack(d.dataDir,latest.id);}
    catch{return {...latest,available:false,blocked:true,installedBytes:0,ready:false,reason:'Invalid runtime record.'};}
    const installed=adapter.releases.find(p=>p.version===state?.selected);
    const previous=adapter.releases.find(p=>p.version===state?.previous);
    const unknown=!!state&&!knownVersions(adapter,state);
    let verified=false,reason=unknown?unknownRuntime:supportedHost()?'':unsupportedHost;
    if(state&&!reason)try{
      const rt=await inspectPack(d.dataDir,adapter,state.selected);
      verified=!!state.passed&&rt.stamp===state.verified;
      if(!verified)reason='Verify this runtime before using it.';
    }catch(e:any){reason=e.status?e.message:'Runtime or dependency missing.';}
    const local=supportedHost()&&!unknown;
    const hasInbox=local&&(await fs.lstat(inbox).catch(()=>null))?.isDirectory();
    const offline=async(folder:string)=>hasInbox&&(await fs.lstat(path.join(inbox,folder)).catch(()=>null))?.isDirectory();
    const available=local&&(!!folders[latest.folder]||await offline(latest.folder));
    const earlier=earlierRelease(adapter,state);
    const restoreRelease=earlier&&!folders[earlier.folder]&&await offline(earlier.folder)?earlier:undefined;
    const online=!available&&!unknown&&state?.selected!==latest.version?onlinePack(latest):undefined;
    return {...latest,online,test:tests.get(latest.id),review:review(adapter,state),available:!!available,installed:state?.selected,
      selectedRelease:installed,previousRelease:previous,restoreRelease,blocked:unknown||!supportedHost(),
      installedBytes:installed?folders[installed.folder]:0,installedHash:installed?.hash,
      ownedBytes:adapter.releases.reduce((n,p)=>n+folders[p.folder],0),
      previous:previous?.version,previousBytes:previous?folders[previous.folder]:0,
      enabled:!!state?.enabled,verified,ready:verified&&!!state?.enabled,reason,checked:state?.checked,passed:state?.passed};
  }
  app.get(prefix,async(req,res)=>{
    try{
      guard(req,res);
      const items=[];
      const {folders,...storage}=await engineStorage(d,adapters,app.locals.compilerCacheBytes?.()??0);
      for(const adapter of adapters)items.push(await info(adapter,folders));
      const ready=(id:string)=>items.some(p=>p.id===id&&p.ready);
      const capabilities=engineCapabilities({template:true,composition:true,producer:ready('hyperframes'),
        preset:ready('bloodshot'),studies:ready('bloodshot'),compiler:ready('blood')});
      res.json({version:1,platform:process.platform+'-'+process.arch,inbox,home,...storage,items,capabilities});
    }catch(e){error(e,res);}
  });
  app.post(prefix,async(req,res)=>{
    try{
      guard(req,res);
      const b=req.body;
      if(!fields(b,['id','review','action','confirm'])||b.confirm!==true||
        !['download','test','install','restore','update','enable','disable','verify','remove','rollback','clear-cache'].includes(b.action))throw failure('Review the runtime action.');
      const adapter=adapters.find(a=>a.releases[0].id===b.id);
      if(!adapter)throw failure('Unknown runtime.');
      if(current||app.locals.bloodshotRenderCount?.()||app.locals.productionEngineBusy?.()||app.locals.renderCount?.())
        throw failure('A local engine is busy.',409);
      app.locals.engineMaintenance=true;
      app.locals.engineGeneration=(app.locals.engineGeneration??0)+1;
      const controller=new AbortController();
      const run=async()=>{
        const state=await readPack(d.dataDir,b.id);
        const restoring=b.action==='restore';
        const previous=restoring?earlierRelease(adapter,state):undefined;
        if(!b.review||(restoring?previous?.review:review(adapter,state))!==b.review)throw failure('Review the runtime version again.',409);
        if(b.action==='clear-cache'){
          if(b.id!=='blood'||!app.locals.clearCompilerCache)throw failure('Review the runtime action.');
          app.locals.clearCompilerCache();
          return;
        }
        const dir=await fs.mkdtemp(path.join(d.scratch?.()||os.tmpdir(),'mk-maintenance-'));
        try{
          const work={dir,signal:controller.signal,progress:()=>{}};
          if(b.action==='test'||b.action==='download'){
            const latest=adapter.releases[0];
            if(state&&!knownVersions(adapter,state))throw failure(unknownRuntime,409);
            if(state?.selected===latest.version)throw failure('Review the runtime version again.',409);
            try{
              const result=await testCandidate(d.dataDir,adapter,work,b.action==='download');
              tests.set(b.id,{version:result.version,passed:true,checked:result.checked});
            }catch(e){
              tests.set(b.id,{version:latest.version,passed:false,checked:new Date().toISOString()});
              throw e;
            }
            return;
          }
          if(restoring){
            // Use the same staged verification, smoke and atomic state write
            // as a normal install. Keep a currently installed version for rollback.
            const [latest,earlier,...rest]=adapter.releases;
            await managePack(d.dataDir,{...adapter,releases:[earlier,latest,...rest]},state?'update':'install',work);
          }else await managePack(d.dataDir,adapter,b.action,work);
          if(['install','restore','remove','update','rollback','enable','disable'].includes(b.action))
            app.locals.engineSelectionChanged?.(b.id);
          if(['install','restore','remove','update','rollback'].includes(b.action))tests.delete(b.id);
          if(b.id==='blood')app.locals.clearCompilerCache?.();
        }
        finally{await fs.rm(dir,{recursive:true,force:true,maxRetries:3});}
      };
      current={controller,done:run()};
      try{await current.done;res.json({ok:true});}
      finally{current=undefined;app.locals.engineMaintenance=false;}
    }catch(e){error(e,res);}
  });
}
