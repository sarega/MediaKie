import {useSyncExternalStore} from 'react';
import {ui} from '../i18n';
import type {ProductionAsset} from '../models/assets';
import type {MediaBin} from '../models/mediaBins';
import type {Usage} from '../models/mediaPoolView';

export type ProjectRef={id:string;name:string;revision:number};
export type Member=ProductionAsset&{globalAssetId:string;projectIds:string[];usedBy:string[]};
export type ManagerCatalog={projects:ProjectRef[];assets:Member[];bins?:MediaBin[];usageIncomplete:boolean};
export type ExchangeAction='copy'|'move'|'remove';
export const assetsBase=(id:string)=>'/api/projects/'+encodeURIComponent(id)+'/assets/';
export const missingMedia=(a:Member)=>a.usedBy.includes('Media unavailable')||a.usedBy.includes('Restore shared link');
export function memberUsage(a:Member,incomplete:boolean):Usage{
  if(a.usedBy.includes('Media unavailable'))return 'missing';
  if(a.keep)return 'protected';
  if(incomplete||a.usedBy.includes('Usage check incomplete')||a.usedBy.includes('Restore shared link'))return 'unknown';
  return a.usedBy.length?'used':'free';
}
export function draftWarning(projects:ProjectRef[]){
  try{
    for(const p of projects){
      if([localStorage,sessionStorage].some(store=>store.getItem('mediakie-studio-draft:'+p.id)))
        return ui('Save the unsaved Studio draft in “{0}” first.',p.name);
    }
    return '';
  }catch{return ui('Usage check incomplete');}
}
export function compareMembers(items:Member[]){
  const masters=new Set<string>(),digests=new Set<string>(),names=new Set<string>();
  const key=(s:string)=>s.normalize('NFC').toLowerCase();
  let unknown=false;
  for(const a of items){
    masters.add(a.globalAssetId);
    if(a.contentDigest)digests.add(a.contentDigest);else unknown=true;
    names.add(key(a.name));
    if(a.originalFilename)names.add(key(a.originalFilename));
  }
  return (a:Member)=>{
    if(masters.has(a.globalAssetId))return 'present';
    if(a.contentDigest&&digests.has(a.contentDigest))return 'duplicate';
    if(names.has(key(a.name))||a.originalFilename&&names.has(key(a.originalFilename)))return 'name';
    if(items.length&&(!a.contentDigest||unknown))return 'unknown';
    return 'new';
  };
}
export type Comparison=ReturnType<ReturnType<typeof compareMembers>>;
export const comparisonLabels:Record<Comparison,string>={
  present:'Already in destination',duplicate:'Matching content · different master',name:'Same name · separate file',unknown:'Content not compared',new:'New media'
};
export type PoolClipboard={action:'copy'|'move';sourceId:string;revision:number;assetIds:string[];sourceBinId?:string};
let clipboard:PoolClipboard|undefined;
const listeners=new Set<()=>void>();
export function putPoolClipboard(value?:PoolClipboard){
  clipboard=value;listeners.forEach(fn=>fn());
}
export function usePoolClipboard(){
  return useSyncExternalStore(subscribe,()=>clipboard);
}
function subscribe(fn:()=>void){listeners.add(fn);return ()=>{listeners.delete(fn);};}

export type PlanSeed=PoolClipboard&{targetId:string;targetBinId?:string;targetRevision?:number;fromAgent?:boolean;instruction?:string};
export type ExchangePlan={
  action:ExchangeAction;source:ProjectRef;destination?:ProjectRef;sourceBinId:string;targetBinId:string;
  preserveFolders:boolean;chosen:Member[];fromAgent?:boolean;instruction?:string;skipped?:number;
};
export type Progress={done:number;total:number;added:number;removed:number;already:number;cleanupPending:boolean};
export type TransferReceipt={
  id:string;time:number;sourceId:string;targetId:string;sourceBinId:string;targetBinId:string;
  action:ExchangeAction;preserveFolders:boolean;fromAgent:boolean;items:[string,string][];progress:Progress;
};
const prefix='mediakie:pool-transfer:';
export function openTransfers(projectId:string){
  const pending:TransferReceipt[]=[];
  try{
    for(let i=0;i<localStorage.length;i++){
      const key=localStorage.key(i);
      if(!key?.startsWith(prefix))continue;
      try{
        const receipt=JSON.parse(localStorage.getItem(key)||'null') as TransferReceipt;
        if(receipt?.id&&prefix+receipt.id===key&&[receipt.sourceId,receipt.targetId].includes(projectId)
          &&['copy','move','remove'].includes(receipt.action)&&/^[\w-]+$/.test(receipt.sourceId)
          &&(receipt.action==='remove'||/^[\w-]+$/.test(receipt.targetId))
          &&Number.isFinite(receipt.time)&&Number.isSafeInteger(receipt.progress?.done)
          &&Array.isArray(receipt.items)&&receipt.items.length===receipt.progress.total
          &&receipt.items.every(pair=>Array.isArray(pair)&&pair.length===2&&pair.every(s=>typeof s==='string'&&!!s)))
          pending.push(receipt);
      }catch{} // A malformed old entry must not hide another recoverable batch.
    }
  }catch{}
  return pending.sort((a,b)=>b.time-a.time);
}
export function closeTransfer(id:string){
  try{localStorage.removeItem(prefix+id);}catch{}
}
// A lost HTTP reply may mean the whole batch committed. Trust the current
// memberships and verify master identities before offering a fresh review.
export function pendingMembers(receipt:TransferReceipt,source:Member[],target:Member[]){
  const entries=new Map(source.map(a=>[a.id,a]));
  const present=new Set(target.map(a=>a.globalAssetId));
  const remaining:Member[]=[];
  let completed=0,unresolved=0;
  for(const [id,master] of receipt.items){
    const item=entries.get(id);
    if(item&&item.globalAssetId!==master){unresolved++;continue;}
    if(receipt.action==='copy'?present.has(master):!item&&(receipt.action==='remove'||present.has(master)))completed++;
    else if(item)remaining.push(item);
    else unresolved++;
  }
  return {remaining,completed,unresolved};
}
export async function runTransfer(plan:ExchangePlan,projects:ProjectRef[],progress:(p:Progress)=>void,stop:()=>boolean,previousId?:string){
  const {action,source,destination,chosen}=plan;
  const result={done:0,total:chosen.length,added:0,removed:0,already:plan.skipped??0,cleanupPending:false};
  const receipt:TransferReceipt={id:previousId||Array.from(crypto.getRandomValues(new Uint32Array(4)),n=>n.toString(16)).join('-'),time:Date.now(),sourceId:source.id,targetId:destination?.id||'',
    sourceBinId:plan.sourceBinId,targetBinId:plan.targetBinId,preserveFolders:plan.preserveFolders,action,fromAgent:!!plan.fromAgent,
    items:chosen.map(a=>[a.id,a.globalAssetId]),progress:result};
  const checkpoint=()=>{
    try{localStorage.setItem(prefix+receipt.id,JSON.stringify(receipt));}
    catch{throw Error(ui('Cannot save transfer progress. Free space and try again.'));}
  };
  let revision=source.revision,targetRevision=destination?.revision;
  progress({...result});
  checkpoint();
  while(result.done<result.total&&!stop()){
    const warning=draftWarning(action==='copy'&&destination?[source,destination]:projects);
    if(warning)throw Error(warning);
    const batch=chosen.slice(result.done,result.done+500);
    const response=await fetch(assetsBase(source.id)+'transfer',{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        action,recovery:action==='copy'?undefined:'removed',assetIds:batch.map(a=>a.id),revision,targetRevision,targetProjectId:destination?.id,
        targetBinId:plan.targetBinId,sourceBinId:plan.sourceBinId,preserveFolders:plan.preserveFolders,
      }),
    });
    const body=await response.json();
    if(!response.ok)throw Error(body.error||ui('Unable to update project assets.'));
    revision=body.revision;
    targetRevision=body.targetRevision;
    result.done+=batch.length;
    result.added+=body.added;result.removed+=body.removed;result.already+=body.alreadyPresent;
    result.cleanupPending||=!!body.cleanupPending;
    progress({...result});
    if(result.done===result.total)closeTransfer(receipt.id);
    else{
      checkpoint();
      if(!Number.isSafeInteger(revision)||destination&&!Number.isSafeInteger(targetRevision))throw Error(ui('Selection has changed. Refresh the library.'));
    }
  }
  return result;
}
