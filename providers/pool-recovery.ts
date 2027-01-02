import type {Express} from 'express';
import {randomUUID} from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type {ProductionAsset,ProductionLibrary,SharedAsset} from '../src/models/assets';
import type {RecoveryEntry,RecoverMode,RecoveryRow} from '../src/models/poolRecovery';
import {binIndex,binNameKey,validateBins} from '../src/models/mediaBins';
import {sharedId,verifySame,type createSharedLibrary} from './shared-library';
import {linkMedia,withoutMembers,UsageCheckIncomplete,type projectAssets} from './project-assets';
import {poolError,type PoolStore} from './media-pool';
import {checkMissingSelection,mapFiles,missingLeaf} from './pool-io';

type Project={id:string;name:string};
type State={version:string;entries:RecoveryEntry[]};
const conflict=(message:string)=>poolError(message,409);
const outdated=()=>conflict('Selection has changed. Refresh the library.');
const validMaster=(id:unknown)=>typeof id==='string'&&/^shared_[a-f0-9]{64}$/.test(id);
const recorded=(a:ProductionAsset,logs:any[])=>a.generationLogId&&logs.some(l=>l.id===a.generationLogId&&
  [l.mediaUrl,...Array.isArray(l.mediaUrls)?l.mediaUrls:[]].includes(a.url));
const selection=(input:unknown)=>{
  if(!Array.isArray(input)||!input.length||input.some(id=>typeof id!=='string'||!id))throw poolError('Select media first.');
  return new Set<string>(input);
};
// The only writer holds all project queues, just like Transfer and Cleanup.
// Recovery metadata lives outside project archives and never stores disk paths.
export function createRecoveryStore(dir:string){
  const file=path.join(dir,'pool-recovery.json');
  const read=async():Promise<State>=>{
    try{
      const data=JSON.parse(await fs.readFile(file,'utf8')) as State;
      if(typeof data?.version!=='string'||!Array.isArray(data.entries)||data.entries.some(e=>!e?.id||
        !validMaster(e.masterId)||!e.asset?.id||!['trash','removed'].includes(e.mode)||typeof e.sourceId!=='string'||
        !Array.isArray(e.path)||!Array.isArray(e.collections)||!Array.isArray(e.sequences)))throw new UsageCheckIncomplete();
      return data;
    }catch(e:any){
      if(e.code==='ENOENT')return {version:'empty',entries:[]};
      throw new UsageCheckIncomplete();
    }
  };
  const write=async(entries:RecoveryEntry[])=>{
    const version=randomUUID(),temp=file+'.'+version+'.tmp';
    await fs.mkdir(dir,{recursive:true});
    try{
      await fs.writeFile(temp,JSON.stringify({version,entries}),{flag:'wx',mode:0o600});
      await fs.rename(temp,file);
    }finally{await fs.unlink(temp).catch(()=>{});}
  };
  const held=async(omit=new Set<string>(),onlyTrash=false)=>new Set((await read()).entries
    .filter(e=>!omit.has(e.id)&&(!onlyTrash||e.mode==='trash')).map(e=>e.masterId));
  const retain=async(project:Project,data:ProductionLibrary,items:ProductionAsset[],mode:RecoverMode,commit:()=>Promise<void>)=>{
    const current=await read();
    const tree=binIndex(data.bins);
    const removedAt=new Date().toISOString();
    const collections=new Map(data.collections?.map(c=>[c.id,new Set(c.assetIds)]));
    const sequences=[['',data.studio?.sequence],...(data.studio?.savedSequences??[]).map(s=>[s.id,s.sequence] as const)] as const;
    const entries:RecoveryEntry[]=items.map(asset=>({
      id:randomUUID(),masterId:sharedId(project.id,asset),mode,removedAt,sourceId:project.id,sourceName:project.name,asset,
      path:tree.path(asset.binId??'').map(b=>b.name),
      collections:(data.collections??[]).filter(c=>collections.get(c.id)?.has(asset.id)).map(({id,name})=>({id,name})),
      sequences:sequences.filter(([,seq])=>seq?.binAssetIds?.includes(asset.id)).map(([id])=>id),
    }));
    // Publish the recovery rights first. If the process exits mid-commit
    // the original membership remains available and can be reconciled.
    await write([...entries,...current.entries]);
    try{await commit();}catch(e){await write(current.entries);throw e;}
  };
  // Replacement keeps the project's identity, so pending restoration rights
  // still address it. Import-as-new has its own namespace and needs no guard.
  const checkReplacement=async(id:string,current:ProductionLibrary,incoming:ProductionLibrary)=>{
    const before=new Set(current.assets.map(a=>a.id));
    const after=new Set(incoming.assets.map(a=>a.id));
    for(const entry of (await read()).entries){
      if(entry.sourceId!==id)continue;
      const take=entry.asset.cameraTake;
      const dependencies=[take?.master?.assetId,take?.cueAssetId,take?.edit?.cueAssetId];
      if(after.has(entry.asset.id)||dependencies.some(ref=>ref&&before.has(ref)&&!after.has(ref)))
        throw conflict('This update would conflict with Trash or recent removals. Restore the affected items first or import as a new project.');
    }
  };
  return {read,write,held,retain,checkReplacement};
}

export type PurgeExceptions={receipts?:Set<string>;projectId?:string;members?:Set<string>};
type RecoveryDeps=PoolStore&{
  writeCatalog:(id:string,catalog:ProductionLibrary)=>Promise<void>;
  inputReferences:()=>Promise<any[]>;readHistory:(id:string)=>Promise<any[]>;
  shared:ReturnType<typeof createSharedLibrary>;manager:ReturnType<typeof projectAssets>;
  recovery:ReturnType<typeof createRecoveryStore>;
  assertSharedUnused:(ids:Set<string>,refs:any[],projects:Project[],except?:PurgeExceptions)=>Promise<void>;
};

export function installPoolRecovery(app:Express,d:RecoveryDeps){
  const {manager,shared,recovery}=d;
  const catalog=async(id:string,revision:number)=>{
    const data=await d.reconcile(id);
    d.assertRevision(data,revision);return data;
  };
  const masterFor=async(id:string)=>{
    const master=await shared.read(id);
    const file=master&&shared.localPath(master);
    if(!master||!file||!(await fs.lstat(file).catch(()=>null))?.isFile())throw conflict('Media unavailable');
    return {master,file};
  };
  const records=async(version:unknown,ids:Set<string>)=>{
    const state=await recovery.read();
    const entries=state.entries.filter(e=>ids.has(e.id));
    if(state.version!==version||entries.length!==ids.size)throw outdated();
    return {entries,remaining:state.entries.filter(e=>!ids.has(e.id))};
  };

  app.get('/api/projects/:projectId/pool/recovery',d.route(async(_req,res)=>{
    const result=await manager.allLocked(async projects=>{
      const state=await recovery.read();
      const active=new Map<string,Set<string>>();
      const versions=[];
      for(const p of projects){
        const data=await d.read(p.id);
        versions.push({...p,revision:data.revision});
        for(const item of data.assets){
          const key=sharedId(p.id,item);
          if(!active.has(key))active.set(key,new Set());
          active.get(key)!.add(p.name);
        }
      }
      const count=new Map<string,number>();
      for(const e of state.entries)count.set(e.masterId,(count.get(e.masterId)??0)+1);
      const rows=await mapFiles(state.entries,async(e):Promise<RecoveryRow>=>{
        const master=await masterFor(e.masterId).catch(()=>null);
        const memberships=[...(active.get(e.masterId)??[])];
        return {...e.asset,id:e.id,url:master?.master.url??'',recovery:{
          at:e.removedAt,mode:e.mode,masterId:e.masterId,sourceId:e.sourceId,sourceName:e.sourceName,
          sourceExists:projects.some(p=>p.id===e.sourceId),path:e.path.join(' / '),missing:!master,
          memberships,protectedElsewhere:memberships.length>0||count.get(e.masterId)!>1,
        }};
      });
      return {version:state.version,rows,projects:versions};
    });
    res.set('Cache-Control','no-store').json(result);
  }));
  app.post('/api/projects/:projectId/pool/trash',d.route(async(req,res,id)=>{
    const {revision,scope,assetIds}=req.body??{};
    const ids=selection(assetIds);
    const {confirmMissing,confirmMissingIds}=req.body;
    if(ids.size!==assetIds.length||confirmMissing===true&&(ids.size!==1||confirmMissingIds!==undefined))
      throw poolError('Invalid library operation.');
    const confirmed=confirmMissing===true?ids:confirmMissingIds!==undefined?selection(confirmMissingIds):undefined;
    if(confirmed&&[...confirmed].some(key=>!ids.has(key)))throw poolError('Invalid library operation.');
    if(scope==='project'){
      const result=await manager.transfer(id,{assetIds:[...ids],revision,action:'remove',recovery:'trash'},confirmed);
      res.json({removed:result.removed,revision:result.revision,missingCount:result.missingCount});return;
    }
    if(scope!=='shared'||[...ids].some(k=>!validMaster(k)))throw poolError('Invalid library operation.');
    res.json(await manager.allLocked(async projects=>{
      await catalog(id,revision);
      await d.assertSharedUnused(ids,await d.inputReferences(),projects);
      const state=await recovery.read();
      const rows=await mapFiles(assetIds as string[],async(key):Promise<RecoveryEntry|null>=>{
        const item=await shared.read(key);
        if(item?.keep)throw conflict('Protected');
        if(item&&await shared.missing(item))return null;
        const {master}=await masterFor(key);
        return {id:randomUUID(),masterId:key,mode:'trash',removedAt:new Date().toISOString(),
          sourceId:'',sourceName:'',asset:master,path:[],collections:[],sequences:[]};
      });
      const missing=rows.flatMap((entry,index)=>entry?[]:[assetIds[index] as string]);
      checkMissingSelection(missing,confirmed);
      const entries=rows.filter((entry):entry is RecoveryEntry=>!!entry);
      const commit=async()=>{if(entries.length)await recovery.write([...entries,...state.entries]);};
      if(missing.length)await shared.forgetMissing(missing,commit);
      else await commit();
      return {removed:ids.size,missingCount:missing.length,revision};
    }));
  }));
  app.post('/api/projects/:projectId/pool/restore',d.route(async(req,res,id)=>{
    const {version,revision,destination,receiptIds,binId,rename}=req.body??{};
    const ids=selection(receiptIds);
    if(!['original','here','unassigned','forget'].includes(destination))throw poolError('Invalid library operation.');
    res.json(await manager.allLocked(async projects=>{
      const {entries,remaining}=await records(version,ids);
      if(destination==='forget'){
        if(entries.some(e=>e.mode!=='removed'))throw poolError('Invalid library operation.');
        await recovery.write(remaining);return {restored:0,forgotten:ids.size};
      }
      const masters=await mapFiles(entries,e=>masterFor(e.masterId));
      const owners=new Set(entries.map(e=>e.sourceId));
      if(destination==='unassigned'){
        if(entries.some(e=>e.sourceId&&projects.some(p=>p.id===e.sourceId)))throw conflict('Restore to a project while the source is available.');
        if(remaining.some(e=>e.mode==='trash'&&entries.some(item=>item.masterId===e.masterId)))throw conflict('Other recoverable entries still use this media.');
        await recovery.write(remaining);return {restored:ids.size};
      }
      const target=destination==='here'?id:entries[0].sourceId;
      if((destination==='original'&&owners.size!==1)||!projects.some(p=>p.id===target))throw outdated();
      const data=await catalog(target,revision);
      const tree=binIndex(data.bins);
      if(destination==='here'&&binId!==''&&!tree.byId.has(binId))throw outdated();
      const existing=new Map(data.assets.map(a=>[sharedId(target,a),a]));
      const usedIds=new Set(data.assets.map(a=>a.id));
      const names=new Set(data.assets.map(a=>(a.binId??'')+':'+binNameKey(a.name)));
      const logs=await d.readHistory(target);
      const created:string[]=[];
      const next=structuredClone(data);
      const additions:ProductionAsset[]=[];
      const members=new Set<string>();
      let skipped=0;
      try{
        for(const [index,entry] of entries.entries()){
          const {file}=masters[index];
          const old=entry.asset;
          const original=entry.sourceId===target;
          if(members.has(entry.masterId))throw conflict('Restore one membership per project at a time.');
          members.add(entry.masterId);
          const prior=existing.get(entry.masterId);
          if(prior){
            if(!original||prior.id!==old.id)throw conflict('Already in destination');
            const local=d.resolveFile(prior.url,target);
            if(!local)throw conflict('Media unavailable');
            await verifySame(file,local);
            skipped++;continue;
          }
          const targetBin=destination==='here'?binId:tree.byId.has(old.binId??'')?old.binId!:tree.ensure('',entry.path,randomUUID);
          let name=old.name;
          const occupied=()=>names.has(targetBin+':'+binNameKey(name));
          if(occupied()&&rename!==true)throw conflict('A name is already in use. Enable automatic renaming to restore.');
          for(let suffix=2;occupied();suffix++)name=old.name.slice(0,185)+' ('+suffix+')';
          names.add(targetBin+':'+binNameKey(name));
          const recoverLog=original&&!!recorded(old,logs);
          if(original&&usedIds.has(old.id))throw conflict('Asset identity is already in use.');
          const assetId=original?old.id:'a_'+randomUUID();
          usedIds.add(assetId);
          const filename='restored-'+randomUUID()+path.extname(file);
          let url=d.libraryUrl(target,filename);
          if(recoverLog){
            const source=d.resolveFile(old.url,target);
            if(!source)throw conflict('Media unavailable');
            if(path.dirname(source)===d.libraryDir(target)&&await missingLeaf(source)){
              await linkMedia(file,source);created.push(source);
            }else await verifySame(file,source);
            url=old.url;
            next.detachedOutputs=next.detachedOutputs?.filter(x=>x.logId!==old.generationLogId||x.url!==old.url);
          }else{
            const output=path.join(d.libraryDir(target),filename);
            await linkMedia(file,output);created.push(output);
          }
          const {available,originAssetId,originProjectName,originProjectId,catalogOverride,...fields}=old as SharedAsset;
          const restored:ProductionAsset={...fields,id:assetId,url,binId:targetBin,name};
          if(!original||fields.globalAssetId)restored.globalAssetId=entry.masterId;
          if(!recoverLog){
            delete restored.generationLogId;delete restored.outputIndex;
            restored.source='imported';
          }
          if(!original){
            restored.addedAt=new Date().toISOString();
            delete restored.poolOrder;delete restored.sequenceManifestUrl;delete restored.cameraTake;
          }else{
            for(const c of entry.collections){
              next.collections??=[];
              const prior=next.collections.find(item=>item.id===c.id||binNameKey(item.name)===binNameKey(c.name));
              if(prior){if(!prior.assetIds.includes(restored.id))prior.assetIds.push(restored.id);}
              else next.collections.push({...c,assetIds:[restored.id]});
            }
            if(next.studio)for(const key of entry.sequences){
              const seq=key?next.studio.savedSequences?.find(s=>s.id===key)?.sequence:next.studio.sequence;
              if(seq){seq.binAssetIds??=[];if(!seq.binAssetIds.includes(restored.id))seq.binAssetIds.push(restored.id);}
            }
          }
          additions.push(restored);
        }
        next.assets.unshift(...additions);
        next.bins=[...tree.byId.values()];next.revision+=Number(additions.length>0);
        validateBins(next);
        if(additions.length)await d.writeCatalog(target,next);
        try{await recovery.write(remaining);}
        catch(e){
          if(additions.length){
            try{await d.writeCatalog(target,data);}
            catch(rollbackError){
              // The catalog may still reference the restored files. Keep them
              // and the receipt so a later restore can verify and finish.
              created.length=0;
              throw rollbackError;
            }
          }
          throw e;
        }
        return {restored:additions.length,alreadyPresent:skipped,projectId:target,revision:next.revision};
      }catch(e){await Promise.allSettled(created.map(f=>fs.unlink(f)));throw e;}
    }));
  }));

  // Preview and commit run the same checks under all project locks. The second
  // pass binds the reviewed IDs, revisions and estimated bytes to one token.
  const confirmations=new Map<string,{expires:number;key:string}>();
  app.post('/api/projects/:projectId/pool/purge',d.route(async(req,res,id)=>{
    const {scope,assetIds,revision,version,token}=req.body??{};
    const ids=selection(assetIds);
    if(!['project','shared','trash'].includes(scope))throw poolError('Invalid library operation.');
    res.json(await manager.allLocked(async projects=>{
      const data=await catalog(id,revision);
      const state=await recovery.read();
      const removed=scope==='project'?data.assets.filter(a=>ids.has(a.id)):[];
      const entries=scope==='trash'?(await records(version,ids)).entries:[];
      if(scope==='project'&&removed.length!==ids.size)throw outdated();
      if(entries.some(e=>e.mode!=='trash'))throw conflict('Restore or dismiss the removal first.');
      const masterIds=new Set<string>(scope==='trash'?entries.map(e=>e.masterId):scope==='project'?removed.map(a=>sharedId(id,a)):[...ids]);
      if([...masterIds].some(key=>!validMaster(key)))throw poolError('Invalid library operation.');
      const refs=await d.inputReferences();
      await manager.assertRemovable(id,data,projects,removed,refs);
      await d.assertSharedUnused(masterIds,refs,projects,{
        receipts:scope==='trash'?ids:undefined,projectId:scope==='project'?id:undefined,members:scope==='project'?ids:undefined,
      });
      const masters=await mapFiles([...masterIds],masterFor);
      const byId=new Map(masters.map(item=>[item.master.id,item.file]));
      // A surviving generation receipt must still reopen its exact output.
      const relevant=[...entries.map(e=>({id:e.sourceId,asset:e.asset})),...removed.map(asset=>({id,asset})),
        ...masters.map(({master})=>({id:master.originProjectId,asset:master as ProductionAsset}))];
      const histories=new Map<string,any[]>();
      for(const row of relevant){
        if(!row.asset.generationLogId||!projects.some(p=>p.id===row.id))continue;
        if(!histories.has(row.id))histories.set(row.id,await d.readHistory(row.id));
        if(histories.get(row.id)!.some(l=>l.id===row.asset.generationLogId))throw conflict('Generation history still uses this media.');
      }
      const next=removed.length?withoutMembers(data,removed):data;
      const remainingUrls=new Set(next.assets.map(a=>a.url));
      const files=new Set<string>();
      for(const item of removed){
        const file=d.resolveFile(item.url,id);
        if(!file||path.dirname(file)!==d.libraryDir(id)||remainingUrls.has(item.url))throw conflict('Media unavailable');
        await verifySame(file,byId.get(sharedId(id,item))!);
        files.add(file);
      }
      const stats=await mapFiles([...files,...byId.values()],file=>fs.lstat(file,{bigint:true}));
      const bytesByFile=new Map<string,{links:number;size:number;selected:number}>();
      for(const info of stats){
        if(!info.isFile())throw conflict('Media unavailable');
        const key=info.dev+'-'+info.ino;
        const prior=bytesByFile.get(key);
        if(prior)prior.selected++;
        else bytesByFile.set(key,{links:Number(info.nlink),size:Number(info.size),selected:1});
      }
      const bytes=[...bytesByFile.values()].reduce((n,f)=>n+(f.selected===f.links?f.size:0),0);
      const key=JSON.stringify([id,scope,revision,state.version,[...ids].sort(),[...masterIds].sort(),bytes,
        stats.map(s=>[s.dev,s.ino,s.size,s.mtimeNs].join('-'))]);
      const now=Date.now();
      for(const [id,ticket] of confirmations)if(ticket.expires<now)confirmations.delete(id);
      if(token===undefined){
        if(confirmations.size>=100)confirmations.delete(confirmations.keys().next().value!);
        const ticket=randomUUID();
        confirmations.set(ticket,{key,expires:now+120000});
        return {token:ticket,bytes,count:ids.size,masters:masterIds.size};
      }
      const confirmation=confirmations.get(token);confirmations.delete(token);
      if(!confirmation||key!==confirmation.key||req.body?.confirm!=='DELETE')throw outdated();
      const result=await shared.removeWithProject([...masterIds],[...files],async()=>{
        if(removed.length)await d.writeCatalog(id,next);
        if(entries.length)await recovery.write(state.entries.filter(e=>!ids.has(e.id)));
      });
      return {removed:result.removed,cleanupPending:result.cleanupPending,revision:next.revision};
    }));
  }));
}
