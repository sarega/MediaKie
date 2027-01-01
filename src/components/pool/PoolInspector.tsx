import React,{useEffect,useMemo,useState} from 'react';
import {X} from 'lucide-react';
import {ui,uiDate} from '../../i18n';
import type {ProductionAsset,ProductionLibrary} from '../../models/assets';
import {AssetPromptDetails} from '../AssetPromptDetails';
import {MediaThumbnail} from '../MediaThumbnail';
import {poolButton} from './PoolBins';
import {formatPoolBytes,usageFields,type Usage} from '../../models/mediaPoolView';

import {memberUsage,draftWarning,type ManagerCatalog as Catalog} from '../../lib/mediaPoolExchange';
export function usePoolUsage(project:string,data:ProductionLibrary|null,enabled:boolean,revision:number){
  const [catalog,setCatalog]=useState<Catalog>();
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    if(!data||!enabled)return;
    const abort=new AbortController();
    setFailed(false);setCatalog(undefined);
    fetch('/api/projects/'+encodeURIComponent(project)+'/assets/manager',{signal:abort.signal})
      .then(async r=>{
        const value=await r.json() as Catalog;
        if(!r.ok||value.projects.find(p=>p.id===project)?.revision!==data.revision)throw Error();
        if(!abort.signal.aborted)setCatalog(value);
      }).catch(()=>{if(!abort.signal.aborted)setFailed(true);});
    return ()=>abort.abort();
  },[data,project,enabled,revision]);
  return useMemo(()=>{
    const entries=new Map<string,{usage:Usage;projects:string[];reasons:string[]}>();
    const names=new Map(catalog?.projects.map(p=>[p.id,p.name]));
    const uncertain=!!catalog?.usageIncomplete||!!draftWarning(catalog?.projects??[]);
    for(const a of catalog?.assets??[]){
      const reasons=a.usedBy;
      const usage=memberUsage(a,uncertain);
      entries.set(a.id,{usage,projects:a.projectIds.map(id=>names.get(id)||id),reasons});
    }
    return {entries,project:names.get(project)??project,failed:failed||uncertain,loading:enabled&&!catalog&&!failed};
  },[catalog,failed,enabled,project]);
}
export function PoolInspector({asset,where,close,open,projects,reasons,usage,highlight}:{
  asset:ProductionAsset;where?:string;close:()=>void;open:()=>void;projects?:string[];reasons?:string[];usage?:Usage;highlight?:string;
}){
  const status=usageFields.find(([id])=>id===usage)?.[1];
  return <aside aria-label={ui('Media inspector')} className="studio-scroll max-h-[62vh] space-y-3 overflow-auto rounded-xl border border-neutral-800 bg-neutral-900/80 p-3 text-xs text-neutral-300">
    <div className="flex items-center justify-between gap-2"><strong className="break-all text-neutral-100">{asset.name}</strong>
      <button type="button" aria-label={ui('Close inspector')} className={poolButton} onClick={close}><X size={14}/></button>
    </div>
    <button type="button" className="block w-full overflow-hidden rounded-lg" aria-label={ui('Preview {0}',asset.name)} onClick={open}>
      <MediaThumbnail url={asset.url} type={asset.kind} duration={asset.metadata.duration} alt={asset.name} className="aspect-video w-full [&_img]:object-contain"/>
    </button>
    <div className="space-y-1 break-words">
      {where&&<p className="text-violet-200">{where}</p>}
      {asset.originalFilename&&asset.originalFilename!==asset.name&&<p>{asset.originalFilename}</p>}
      <p>{ui(asset.kind)} · {uiDate(asset.createdAt)}</p>
      <p>{[asset.modelName,asset.metadata.codec,asset.metadata.width?asset.metadata.width+' × '+asset.metadata.height:'',formatPoolBytes(asset.metadata.bytes)].filter(Boolean).join(' · ')}</p>
      {asset.tags.length>0&&<p>{asset.tags.join(' · ')}</p>}
      {projects&&<p>{ui('Projects')} · {projects.join(', ')||ui('No project')}</p>}
      {status&&<p>{ui(status)}</p>}
      {!!reasons?.length&&<p className="text-amber-200">{reasons.map(r=>ui(r)).join(', ')}</p>}
    </div>
    {asset.generationPrompt?<AssetPromptDetails key={asset.id} asset={asset} highlight={highlight} logs={[]} saved={new Set()}/>:<p>{ui('No saved prompt for this asset.')}</p>}
    <button type="button" className={poolButton} onClick={open}>{ui('Open {0}',asset.name)}</button>
  </aside>;
}
