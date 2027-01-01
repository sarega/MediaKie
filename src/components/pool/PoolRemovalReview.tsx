import React,{useEffect,useMemo,useRef,useState} from 'react';
import {ui} from '../../i18n';
import {useLibraryRevision} from '../../lib/libraryEvents';
import type {ProductionAsset,ProductionLibrary} from '../../models/assets';
import {initialPoolView} from '../../models/mediaPoolView';
import {AssetPreviewModal} from '../AssetPreviewModal';
import {poolButton} from './PoolBins';
import {usePoolUsage} from './PoolInspector';
import {PoolSurface} from './PoolSurface';

export type RemovalPlan={action:'remove'|'trash'|'purge';items:ProductionAsset[];revision:number};
// A batch may contain protected references, missing media and files used
// elsewhere. Freeze its IDs and never let "select all" add a blocked member.
export function PoolRemovalReview({projectId,data,plan,close,apply}:{
  projectId:string;data:ProductionLibrary;plan:RemovalPlan;close:()=>void;apply:(ids:string[])=>void;
}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [selection,select]=useState<string[]>();
  const [preview,open]=useState<ProductionAsset>();
  const [heldOnly,setHeldOnly]=useState(false);
  const revision=useLibraryRevision();
  const usage=usePoolUsage(projectId,data,true,revision);
  useEffect(()=>{const el=dialog.current!;el.showModal();return ()=>el.close();},[]);
  const stale=revision!==0||plan.revision!==data.revision;
  const permanent=plan.action==='purge';
  const blocked=stale||usage.loading||usage.failed;
  const reasons=useMemo(()=>{
    const map=new Map<string,string>();
    for(const a of plan.items){
      const info=usage.entries.get(a.id);
      const other=info?.projects.filter(name=>name!==usage.project);
      if(!info||info.usage!=='free')map.set(a.id,info?.reasons.map(text=>ui(text)).join(' · ')||ui('Usage check incomplete'));
      else if(permanent&&info.projects.length>1)map.set(a.id,ui('Also in {0}',other?.join(', ')||ui('Multiple projects')));
      else if(permanent&&a.generationLogId)map.set(a.id,ui('Generation history still uses this media.'));
    }
    return map;
  },[plan,usage,permanent]);
  const {ready,held}=useMemo(()=>({
    ready:plan.items.filter(a=>!reasons.has(a.id)).map(a=>a.id),
    held:plan.items.filter(a=>reasons.has(a.id))
  }),[plan,reasons]);
  const selected=new Set<string>(selection??ready);
  const chosen=ready.filter(id=>selected.has(id));
  const action=permanent?ui('Review permanent deletion'):plan.action==='trash'?ui('Move to Trash'):ui('Remove from project');
  const groups=useMemo(()=>new Map<string,string>(),[]);
  return <dialog ref={dialog} aria-label={action} onCancel={e=>{e.preventDefault();if(preview)open(undefined);else close();}}
    className="studio-scroll m-auto max-h-[94vh] w-[min(94vw,940px)] space-y-3 overflow-auto rounded-2xl border border-neutral-700 bg-neutral-900 p-4 text-sm text-white backdrop:bg-black/75">
    <h3 className="truncate text-lg font-semibold">{action} · {usage.project}</h3>
    <p className="text-neutral-300">{permanent?ui('A final check will show disk space and ask for confirmation.'):
      plan.action==='trash'?ui('The selected entries leave this project. Other projects keep their media. You can restore from Trash.'):
      ui('Only the project entry will be removed. Media and generation history are kept.')}</p>
    {blocked?<p role="status" className="text-amber-200">{stale?ui('Selection has changed. Refresh the library.'):
      usage.failed?ui('Usage check incomplete'):ui('Checking usage…')}</p>:<>
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-auto">{ui('Review selection ({0})',plan.items.length)}</span>
        {!!held.length&&<button type="button" className={poolButton+' text-amber-200'} aria-pressed={heldOnly}
          onClick={()=>setHeldOnly(!heldOnly)}>{heldOnly?ui('Show all'):ui('Blocked ({0})',held.length)}</button>}
        <button type="button" disabled={!ready.length} className={poolButton} onClick={()=>{select(ready);setHeldOnly(false);}}>{ui('Select ready ({0})',ready.length)}</button>
        <button type="button" disabled={!chosen.length} className={poolButton} onClick={()=>select([])}>{ui('Clear')}</button>
      </div>
      <PoolSurface scope="remove-review" sortKey={String(heldOnly)} items={heldOnly?held:plan.items} compact toggleOnClick
        selected={selected} setSelected={ids=>{if(!heldOnly)select(ids);}} view={{...initialPoolView,size:142}} groups={groups}
        busy={false} active={!preview&&!heldOnly} canChoose={a=>!reasons.has(a.id)} open={open}
        usage={a=>usage.entries.get(a.id)?.usage} badge={a=>reasons.get(a.id)??ui('Unused here')}/>
    </>}
    <footer className="flex flex-wrap items-center justify-end gap-2">
      {!blocked&&!!held.length&&<span className="mr-auto text-xs text-amber-200">{ui('Kept in this project ({0})',held.length)}</span>}
      <button type="button" className={poolButton} onClick={close}>{ui('Cancel')}</button>
      <button type="button" className={poolButton+' bg-red-950 text-red-200'} disabled={blocked||!chosen.length||heldOnly}
        onClick={()=>apply(chosen)}>{action} ({chosen.length})</button>
    </footer>
    {preview&&<AssetPreviewModal asset={preview} assets={heldOnly?held:plan.items} onSelectAsset={a=>open(a)}
      technicalText={reasons.get(preview.id)??ui('Unused here')} onClose={()=>open(undefined)}/>}
  </dialog>;
}
