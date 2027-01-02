import {savedMotionAssets} from '../src/models/motionDocument';
import {stageAssets} from '../src/models/stageSpec';
import type {createRecoveryStore} from './pool-recovery';
import {checkMissingSelection,mapFiles,missingLeaf} from './pool-io';
import {getSequenceById} from '../src/models/storyHierarchy';
import {binIndex,portableAssetFields} from '../src/models/mediaBins';
import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {
  studioAssetIds, bundleAssetIds, localMediaUrls,
  type ProductionAsset, type ProductionLibrary, type ProductionSequence,
} from '../src/models/assets';
import {digest,sharedId, verifySame, type createSharedLibrary} from './shared-library';

type Project = {id:string;name:string};
type Catalog = ProductionLibrary;
type Store = {
  projectDir:(id:string)=>string;
  libraryDir:(id:string)=>string;
  libraryUrl:(id:string,filename:string)=>string;
  resolveFile:(url:string,id:string)=>string|null;
  inputReferences:()=>Promise<any[]>;
  listProjects:(strict?:boolean)=>Promise<Project[]>;
  read:(id:string)=>Promise<Catalog>;
  reconcile:(id:string)=>Promise<Catalog>;
  writeCatalog:(id:string,catalog:Catalog)=>Promise<void>;
  lock:<T>(id:string,task:()=>Promise<T>)=>Promise<T>;
  shared:ReturnType<typeof createSharedLibrary>;
  recovery:ReturnType<typeof createRecoveryStore>;
};
const conflict=(message:string)=>Object.assign(new Error(message),{status:409});
export class UsageCheckIncomplete extends Error {
  readonly status=409;
  constructor(){super('Usage check incomplete');}
}
const bad=(message:string)=>Object.assign(new Error(message),{status:400});
const regular=async(file:string|null)=>file && (await fs.lstat(file).catch(()=>null))?.isFile();

// The only project-facing representation of a new link is an ordinary local
// URL. Existing renderers, archive writers and editors can keep using it.
// No copy fallback: silently allocating a second large file is not a Copy link.
export async function linkMedia(source:string,target:string) {
  if(!await regular(source))throw conflict('Media unavailable');
  try{await fs.link(source,target);}
  catch(error:any){
    if(['EXDEV','ENOTSUP','EPERM','EMLINK'].includes(error.code))
      throw conflict('This disk cannot link the media. Export an independent copy instead.');
    throw error;
  }
}

function collectStrings(value:unknown,values=new Set<string>()){
  if(typeof value==='string')values.add(value);
  else if(value&&typeof value==='object')for(const item of Object.values(value))collectStrings(item,values);
  return values;
}

export async function readLayers(folder:string){
  try{
    const layers=JSON.parse(await fs.readFile(path.join(folder,'layers.json'),'utf8'));
    if(!layers||typeof layers!=='object'||Array.isArray(layers))throw new UsageCheckIncomplete();
    return layers;
  }
  catch(error:any){
    if(error.code==='ENOENT')return null;
    throw new UsageCheckIncomplete();
  }
}

export function withoutMembers(data:Catalog,removed:ProductionAsset[]){
  const ids=new Set(removed.map(a=>a.id));
  const next={...data,revision:data.revision+1,assets:data.assets.filter(a=>!ids.has(a.id))};
  if(data.collections)next.collections=data.collections.map(c=>({...c,assetIds:c.assetIds.filter(id=>!ids.has(id))}));
  // A bin is a view on project membership, not actual clip use.
  if(data.studio){
    const prune=(seq:ProductionSequence)=>seq.binAssetIds
      ? {...seq,binAssetIds:seq.binAssetIds.filter(id=>!ids.has(id))}:seq;
    next.studio={...data.studio,sequence:prune(data.studio.sequence),
      savedSequences:data.studio.savedSequences?.map(s=>({...s,sequence:prune(s.sequence)}))};
  }
  return next;
}

export function projectAssets(d:Store){
  // Use the same writer queues as history, autosave and archive operations.
  // Acquire in a single deterministic order for A→B and B→A.
  const locked=<T>(ids:string[],run:()=>Promise<T>)=>{
    const keys=[...new Set(ids)].sort();
    const acquire=(i:number):Promise<T>=>i===keys.length?run():d.lock(keys[i],()=>acquire(i+1));
    return acquire(0);
  };
  const allLocked=async<T>(run:(projects:Project[])=>Promise<T>,copy=false)=>{
    const ids=new Set((await d.listProjects(!copy)).map(p=>p.id));
    return locked([...ids],async()=>{
      // An archive, import or new project may finish while we wait for a writer.
      const current=await d.listProjects(!copy);
      if(current.length!==ids.size || current.some(p=>!ids.has(p.id)))throw new UsageCheckIncomplete();
      return run(current);
    });
  };
  const browseProjects=async()=>{
    try{return {projects:await d.listProjects(true),incomplete:false};}
    catch(error){
      if(!(error instanceof UsageCheckIncomplete))throw error;
      return {projects:await d.listProjects(),incomplete:true};
    }
  };
  const browseCatalog=async(id:string)=>{
    try{return {data:await d.reconcile(id),incomplete:false};}
    catch(error){
      if(!(error instanceof UsageCheckIncomplete))throw error;
      return {data:await d.read(id),incomplete:true};
    }
  };
  const catalogs=async(id:string,source:Catalog,projects:Project[])=>{
    const rows=new Map<string,Catalog>();
    let incomplete=false;
    for(const p of projects){
      try{rows.set(p.id,p.id===id?source:await d.read(p.id));}
      catch{incomplete=true;} // Never offer unreadable destinations or destructive actions.
    }
    if(!rows.has(id))throw conflict('Project is no longer available');
    return {rows,incomplete,projects:projects.filter(p=>rows.has(p.id)).map(({id,name})=>({id,name,revision:rows.get(id)!.revision}))};
  };

  async function usage(id:string,source:Catalog,rows:Map<string,Catalog>,references?:any[]){
    const studio=new Set(studioAssetIds(source.studio));
    const motion=savedMotionAssets(source);
    const sceneAssets=new Set((source.sceneSources??[]).flatMap(s=>s.spec.preset==='camera'?stageAssets(s.spec):[]));
    const shooting=bundleAssetIds(source.studio);
    const pending=new Set(source.studio?.shootingTakes?.jobs.map(j=>j.requestId));
    // A phone original can be a separate item outside the Scene Bin. A take
    // can still switch angles or cue tracks when restored from Trash.
    const cameraMedia=new Map<string,Set<string>>();
    const retainTake=(a:ProductionAsset)=>{
      const take=a.cameraTake;
      if(!take)return;
      const mark=(ref:string|undefined,reason:string)=>{
        if(!ref||ref===a.id)return;
        if(!cameraMedia.has(ref))cameraMedia.set(ref,new Set());
        cameraMedia.get(ref)!.add(reason);
      };
      mark(take.master?.assetId,'Camera original for a take');
      mark(take.cueAssetId,'Camera cue');
      mark(take.edit?.cueAssetId,'Camera cue');
    };
    for(const a of source.assets)retainTake(a);
    for(const entry of (await d.recovery.read()).entries)if(entry.sourceId===id)retainTake(entry.asset);
    // Camera Desk lists the take before it is placed on the timeline. An
    // implicit Scene Bin contains all media, including unplaced recordings.
    const cameraBins=new Map<string,Set<string>|'all'|'absent'>();
    const inCameraBin=(asset:ProductionAsset)=>{
      const sceneId=asset.cameraTake?.sequenceId;
      if(!sceneId||!source.studio)return false;
      if(!cameraBins.has(sceneId)){
        const sequence=getSequenceById(source.studio,sceneId)?.sequence;
        cameraBins.set(sceneId,!sequence?'absent':sequence.binAssetIds?new Set(sequence.binAssetIds):'all');
      }
      const bin=cameraBins.get(sceneId)!;
      return bin==='all'||(bin!=='absent'&&bin.has(asset.id));
    };
    // Also protect design sources and frozen approvals from the parallel
    // Workshop development format without requiring that branch to be loaded.
    const workshop=collectStrings((source.studio as {development?:unknown})?.development);
    // Retain prior editions, live art and as-yet unplaced references as the
    // Hybrid schema evolves independently of the current timeline.
    const hybrid=collectStrings((source.studio as {hybrid?:unknown})?.hybrid);
    const files=new Map<string,string>();
    const mark=(value:unknown,owner:string,reason:string)=>{
      for(const url of localMediaUrls(value)){
        const file=d.resolveFile(url,owner);
        if(file)files.set(file,reason);
        // Express serves /library from the default project even in other workspaces.
        if(url.startsWith('/library/')){
          const legacy=d.resolveFile(url,'default');
          if(legacy)files.set(legacy,reason);
        }
      }
    };
    for(const log of references ?? await d.inputReferences()){
      mark([log.sourceMediaUrls,log.settingsSnapshot],log.projectId||id,'Generation input');
      if(log.projectId && log.projectId!==id)mark([log.mediaUrl,log.mediaUrls],log.projectId,'Generation input');
    }
    for(const [owner,data] of rows){
      mark(await readLayers(d.projectDir(owner)),owner,'Layers');
      mark(data.studio,owner,'Timeline or Studio');
      if(owner!==id)mark(data.assets,owner,'Timeline or Studio');
    }
    return (asset:ProductionAsset)=>{
      const reasons:string[]=[];
      // The sequence receipt can reopen an export job in its original project.
      if(asset.keep)reasons.push('Protected');
      if(motion.has(asset.id))reasons.push('Motion source');
      if(sceneAssets.has(asset.id))reasons.push('Camera Lab source');
      if(inCameraBin(asset))reasons.push('Camera take in Scene Bin');
      if(asset.cameraTake?.edit?.favorite)reasons.push('Favorite camera take');
      const cameraReasons=cameraMedia.get(asset.id);
      if(cameraReasons)reasons.push(...cameraReasons);
      if(asset.sequenceManifestUrl)reasons.push('Sequence export receipt');
      if(hybrid.has(asset.id))reasons.push('Hybrid Production reference');
      else if(studio.has(asset.id))reasons.push('Timeline or Studio');
      if(shooting.has(asset.id)||asset.generationLogId&&pending.has(asset.generationLogId))reasons.push('Shooting');
      if(workshop.has(asset.id))reasons.push('Workshop');
      const file=d.resolveFile(asset.url,id);
      if(file&&files.has(file))reasons.push(files.get(file)!);
      return [...new Set(reasons)];
    };
  }

  // Legacy trash and history deletion can unlink the same media as Move.
  // Check the surviving logs and saved project documents before either path.
  async function assertRemovable(id:string,source:Catalog,projects:Project[],items:ProductionAsset[],references?:any[]){
    if(!items.length)return;
    const {rows,incomplete}=await catalogs(id,source,projects);
    if(incomplete)throw new UsageCheckIncomplete();
    const reasons=await usage(id,source,rows,references);
    for(const item of items){
      const usedBy=reasons(item);
      if(usedBy.length)throw conflict((item.name||'Media')+' — '+usedBy.join(', '));
    }
  }

  async function manager(id:string){
    const index=await browseProjects();
    const {data:source,incomplete:historyIncomplete}=await d.lock(id,()=>browseCatalog(id));
    const {rows,projects,incomplete}=await catalogs(id,source,index.projects);
    const reasons=incomplete||index.incomplete||historyIncomplete ? null : await usage(id,source,rows).catch(()=>null);
    const memberships=new Map<string,Set<string>>();
    for(const [owner,data] of rows)for(const item of data.assets){
      const key=sharedId(owner,item);
      if(!memberships.has(key))memberships.set(key,new Set());
      memberships.get(key)!.add(owner);
    }
    const assets=await mapFiles(source.assets,async asset=>{
      const globalAssetId=sharedId(id,asset);
      const usedBy=reasons ? reasons(asset) : ['Usage check incomplete'];
      if(!await regular(d.resolveFile(asset.url,id)))usedBy.push('Media unavailable');
      else {
        const master=await d.shared.read(globalAssetId);
        if(!master||!await regular(d.shared.localPath(master)))usedBy.push('Restore shared link');
      }
      return {...asset,globalAssetId,projectIds:[...memberships.get(globalAssetId)!],usedBy};
    });
    return {projects,assets,bins:source.bins??[],usageIncomplete:!reasons};
  }

  async function restore(id:string,body:any){
    return d.lock(id,async()=>{
      const current=await d.reconcile(id);
      const asset=current.assets.find(a=>a.id===body?.assetId);
      if(!asset||body?.revision!==current.revision)throw conflict('Selection has changed. Refresh the library.');
      const original=d.resolveFile(asset.url,id);
      if(!original||path.dirname(original)!==d.libraryDir(id)||!await regular(original))
        throw conflict('Media unavailable');
      await d.shared.restore(id,asset,original);
      return {restored:true};
    });
  }

  async function transfer(id:string,body:any,confirmedMissing?:ReadonlySet<string>){
    const {action,assetIds,revision,targetProjectId:target,targetRevision}=body||{};
    const copy=action==='copy', remove=action==='remove';
    const trash=remove&&body.recovery==='trash';
    if(confirmedMissing&&!trash)throw bad('Invalid library operation.');
    if(!['copy','move','remove'].includes(action)||!Array.isArray(assetIds)||!assetIds.length||
      (assetIds.length>500&&!(remove&&['trash','removed'].includes(body?.recovery)))||assetIds.some(key=>typeof key!=='string'||!key)||!Number.isSafeInteger(revision))
      throw bad('Select 1–500 project assets and a valid action');
    if(remove?target!=null||targetRevision!=null:typeof target!=='string'||!target||target===id||!Number.isSafeInteger(targetRevision))
      throw bad('Select a different destination project');
    // Verify against enumerated projects before using any supplied identifier.
    return allLocked(async projects=>{
      if(!remove&&!projects.some(p=>p.id===target))throw bad('Unknown destination project');
      if(!projects.some(p=>p.id===id))throw conflict('Project is no longer available');
      const source=copy ? (await browseCatalog(id)).data : await d.reconcile(id);
      const dest=remove?undefined:await d.reconcile(target);
      if(source.revision!==revision || dest&&dest.revision!==targetRevision)
        throw conflict('Library changed in another tab. Reload the library and try again; your edit has not been saved.');
      const ids=new Set<string>(assetIds);
      const chosen=source.assets.filter(a=>ids.has(a.id));
      if(chosen.length!==ids.size)throw conflict('Selection has changed. Refresh the library.');
      if(!copy)await assertRemovable(id,source,projects,chosen);

      const sourceBins=binIndex(source.bins);
      const targetBins=binIndex(dest?.bins);
      const targetBin=body.targetBinId??'';
      if(dest&&!targetBins.byId.has(targetBin)&&targetBin!=='')throw conflict('Folder not found. Refresh the library.');
      const destinationBin=(item:ProductionAsset)=>{
        if(body.preserveFolders===false)return targetBin;
        const path=sourceBins.path(item.binId??'');
        const first=body.sourceBinId?path.findIndex(b=>b.id===body.sourceBinId):0;
        if(first<0)throw conflict('Selection has changed. Refresh the library.');
        try{return targetBins.ensure(targetBin,path.slice(first).map(b=>b.name),randomUUID);}
        catch(e:any){throw bad(e.message);}
      };
      const existing=new Map(dest?.assets.map(a=>[sharedId(target,a),a]));
      const additions:ProductionAsset[]=[];
      const created:string[]=[];
      const generated:NonNullable<Catalog['detachedOutputs']>=[];
      const release=new Set<string>();
      const missing=new Set<string>();
      const keep=new Set(source.assets.filter(a=>!ids.has(a.id)).map(a=>d.resolveFile(a.url,id)));
      const next=withoutMembers(source,chosen);
      let destinationSaved=false;
      try{
        for(const item of chosen){
          const globalId=sharedId(id,item);
          const master=await d.shared.read(globalId);
          const media=master&&d.shared.localPath(master);
          const original=d.resolveFile(item.url,id);
          if(!original)throw conflict('Media unavailable');
          const lost=trash&&path.dirname(original)===d.libraryDir(id)&&
            /^\/(?:projects\/[\w-]+\/)?library\/[^/?#]+$/.test(item.url)&&await missingLeaf(original);
          if(lost&&(!master||await d.shared.missing(master))){
            missing.add(item.id);
          }else if(lost){
            // Trash can still restore a lost local link from its own master.
            const stat=media&&await fs.lstat(media).catch(()=>null);
            if(!master||!media||!stat||!stat.isFile()||master.id!==globalId||master.kind!==item.kind||
              [item.metadata.bytes,master.metadata.bytes].some(n=>n!=null&&n!==stat.size)||
              item.contentDigest&&await digest(media)!==item.contentDigest)throw conflict('Media unavailable');
          }else{
            if(!media||!await regular(media)||!await regular(original))throw conflict('Media unavailable');
            await verifySame(original,media);
          }
          if(dest){
            if(!media)throw conflict('Media unavailable');
            const present=existing.get(globalId);
            if(present){
              const current=d.resolveFile(present.url,target);
              if(!current||!await regular(current))throw conflict('Destination media unavailable');
              await verifySame(media,current);
            }else{
              const filename='shared-'+randomUUID()+path.extname(media);
              const output=path.join(d.libraryDir(target),filename);
              await linkMedia(media,output);
              created.push(output);
              const {generationLogId,outputIndex,sequenceManifestUrl,...fields}=portableAssetFields(item);
              const added:ProductionAsset={...fields,id:'a_'+randomUUID(),globalAssetId:globalId,
                binId:destinationBin(item),addedAt:new Date().toISOString(),
                url:d.libraryUrl(target,filename),source:'imported'};
              additions.push(added);
              existing.set(globalId,added);
            }
          }
          if(item.generationLogId){
            // Preserve the original receipt and media for Home and Remix.
            generated.push({logId:item.generationLogId,url:item.url});
            keep.add(original);
          }else if(!lost&&path.dirname(original)===d.libraryDir(id))release.add(original);
        }
        if(trash)checkMissingSelection([...missing],confirmedMissing);
        if(generated.length)next.detachedOutputs=[...(source.detachedOutputs||[]),...generated];
        // Publish destination first. A process exit between the two atomic
        // renames can leave both memberships, never neither. Retry is safe.
        if(dest&&additions.length){
          await d.writeCatalog(target,{...dest,bins:[...targetBins.byId.values()],revision:dest.revision+1,assets:[...additions,...dest.assets]});
          destinationSaved=true;
        }
        // A move to an existing master keeps the target's metadata. Hold the
        // old project-specific names, tags, bins and take labels for restore.
        const recoverable=missing.size?chosen.filter(a=>!missing.has(a.id)):chosen;
        if(recoverable.length&&(trash||!copy&&body.recovery==='removed')){
          await d.recovery.retain(projects.find(p=>p.id===id)!,source,recoverable,body.recovery,()=>d.writeCatalog(id,next));
        }else if(!copy)await d.writeCatalog(id,next);
      }catch(error){
        if(destinationSaved)await d.writeCatalog(target,dest!);
        await Promise.allSettled(created.map(file=>fs.unlink(file)));
        throw error;
      }
      // Only unlink redundant private paths after both catalogs committed.
      // The master remains available even when the last member is removed.
      const cleanup=copy?[]:await Promise.allSettled([...release].filter(f=>!keep.has(f)).map(f=>fs.unlink(f)));
      return {revision:copy?source.revision:next.revision,targetRevision:dest?dest.revision+Number(destinationSaved):undefined,...(remove?{project:next}:{}),added:additions.length,removed:copy?0:chosen.length,
        alreadyPresent:dest?chosen.length-additions.length:0,cleanupPending:cleanup.some(r=>r.status==='rejected'),missingCount:missing.size};
    },copy);
  }
  return {manager,restore,transfer,allLocked,browseProjects,browseCatalog,assertRemovable};
}
