import type {AgentSearch} from '../lib/mediaPoolAgent';
import {applyMediaFilter} from '../models/mediaPoolAgent';
import React,{useEffect,useMemo,useRef,useState} from 'react';
import {ArrowRight,ArrowLeft,Copy,FolderInput,RefreshCw,X} from 'lucide-react';
import {ui,uiDate} from '../i18n';
import {workspaceDialog} from '../ui/workspaceDialog';
import {notifyLibraryChanged,useLibraryRevision} from '../lib/libraryEvents';
import {moveToTrash,trashNotice} from '../lib/poolRecovery';
import {
  assetsBase,closeTransfer,compareMembers,memberUsage,missingMedia,openTransfers,pendingMembers,putPoolClipboard,
  runTransfer,usePoolClipboard,type ExchangeAction,type ExchangePlan,type ManagerCatalog,type Member,
  type PlanSeed,type ProjectRef,type Progress,type TransferReceipt,
} from '../lib/mediaPoolExchange';
import {AssetPreviewModal} from './AssetPreviewModal';
import {poolButton as button,rootLabel} from './pool/PoolBins';
import {ExchangePane,useExchangePane,type Side} from './pool/ExchangePane';
import {ExchangeReview,exchangeLabels,type Review} from './pool/ExchangeReview';

type Props={
  projectId:string;currentProjectId?:string;initialAssetIds?:string[];initialPlan?:PlanSeed;initialSearch?:AgentSearch;
  onClose:()=>void;onChanged?:()=>void;
};
const message=(e:unknown)=>e instanceof Error?ui(e.message):ui('Unable to update project assets.');
const readPanel=async(id:string,signal:AbortSignal):Promise<ManagerCatalog>=>{
  const response=await fetch(assetsBase(id)+'manager',{signal});
  const data=await response.json();
  if(!response.ok||!data.projects?.some((p:ProjectRef)=>p.id===id))throw Error(data.error||ui('Unable to load project assets.'));
  return data;
};

export function ProjectAssetManager({projectId,currentProjectId=projectId,initialAssetIds,initialPlan,initialSearch,onClose,onChanged}:Props){
  const dialog=useRef<HTMLDialogElement>(null);
  const [leftId,setLeftId]=useState(initialPlan?.sourceId??initialSearch?.sourceId??projectId);
  const [rightId,setRightId]=useState(initialPlan?.targetId??(currentProjectId===projectId?'':currentProjectId));
  const [catalogs,setCatalogs]=useState(new Map<string,ManagerCatalog>());
  const [projects,setProjects]=useState<ProjectRef[]>([]);
  const [fromLeft,focus]=useState(true);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [reload,refresh]=useState(0);
  const [review,setReview]=useState<(Review&{version:number})|null>(null);
  const [progress,setProgress]=useState<Progress|null>(null);
  const [preview,setPreview]=useState<{side:Side;item:Member;items:Member[]}|null>(null);
  const [receipts,setReceipts]=useState(()=>openTransfers(projectId));
  const searchSeed=useRef(initialSearch);
  const seed=useRef<PlanSeed|TransferReceipt|undefined>(initialPlan);
  const drag=useRef<{side:string;ids:string[]}|null>(null);
  const stopping=useRef(false);
  const running=useRef(false);
  const version=useLibraryRevision();
  const clipboard=usePoolClipboard();
  const left=useExchangePane(leftId,catalogs.get(leftId),'left',initialPlan?.assetIds??initialAssetIds,initialPlan?.sourceBinId??initialSearch?.binId);
  const right=useExchangePane(rightId,catalogs.get(rightId),'right',[],initialPlan?.targetBinId);
  const source=fromLeft?left:right,target=fromLeft?right:left;
  const sourceInfo=projects.find(p=>p.id===source.id),targetInfo=projects.find(p=>p.id===target.id);
  const projectNames=useMemo(()=>new Map(projects.map(p=>[p.id,p.name])),[projects]);
  const compareLeft=useMemo(()=>compareMembers(right.catalog?.assets??[]),[right.catalog]);
  const compareRight=useMemo(()=>compareMembers(left.catalog?.assets??[]),[left.catalog]);
  const labels=exchangeLabels();
  const enabled=!busy&&!review&&!preview&&!loading;
  const canSelect=enabled&&!!sourceInfo&&!!source.chosen.length;
  // A mixed selection can still be reviewed. The review excludes protected members.
  const blocked=!source.chosen.some(a=>memberUsage(a,source.incomplete)==='free');
  const canTransfer=canSelect&&!!targetInfo&&!!target.catalog;
  const refreshReceipts=()=>setReceipts(openTransfers(projectId));

  useEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    return ()=>el.close();
  },[]);

  // Freeze both visible catalogs while a user reviews. A second window can
  // invalidate confirmation, never silently replace an item in the plan.
  useEffect(()=>{
    if(review)return;
    const abort=new AbortController();
    setLoading(true);setPreview(null);
    (async()=>{
      const a=await readPanel(leftId,abort.signal);
      if(abort.signal.aborted)return;
      const others=a.projects.filter(p=>p.id!==leftId);
      const dest=others.find(p=>p.id===rightId)??others[0];
      if((dest?.id??'')!==rightId){
        setRightId(dest?.id??'');
        right.reset();
        return;
      }
      const b=dest?await readPanel(dest.id,abort.signal):undefined;
      if(abort.signal.aborted)return;
      const next=new Map([[leftId,a]]);
      if(b&&dest){
        next.set(dest.id,b);
        const latest=b.projects.find(p=>p.id===dest.id)!;
        if(b.projects.find(p=>p.id===leftId)?.revision!==a.projects.find(p=>p.id===leftId)?.revision)
          throw Error(ui('Selection has changed. Refresh the library.'));
        setProjects(a.projects.map(p=>p.id===dest.id?latest:p));
      }else setProjects(a.projects);
      setCatalogs(next);setLoading(false);
    })().catch(e=>{
      if(abort.signal.aborted)return;
      setError(message(e));setCatalogs(new Map());setLoading(false);
    });
    return ()=>abort.abort();
  },[leftId,rightId,version,reload,!!review]);

  const begin=(side:Side,action:ExchangeAction,items=side.chosen,options?:PlanSeed|TransferReceipt)=>{
    const other=side===left?right:left;
    const from=projects.find(p=>p.id===side.id);
    const to=action==='remove'?undefined:projects.find(p=>p.id===other.id);
    const sourceBinId=options?.sourceBinId??side.binId,targetBinId=options?.targetBinId??other.binId;
    const stale=options&&'revision' in options&&(options.revision!==from?.revision||
      options.targetRevision!==undefined&&options.targetRevision!==to?.revision);
    if(!enabled||!from||!items.length||!side.catalog||stale||sourceBinId&&!side.tree.byId.has(sourceBinId)||
      action!=='remove'&&(!to||!other.catalog||targetBinId&&!other.tree.byId.has(targetBinId))){
      setError(ui('Selection has changed. Refresh the library.'));return;
    }
    if(action!=='copy'&&side.incomplete){setError(side.warning||ui('Usage check incomplete'));return;}
    focus(side===left);
    setError('');setNotice('');
    setReview({action,chosen:items,source:from,destination:to,sourceBinId,targetBinId,
      sourcePath:side.tree.label(sourceBinId)||rootLabel(),destinationPath:other.tree.label(targetBinId)||rootLabel(),
      version,compare:side===left?compareLeft:compareRight,incomplete:side.incomplete,fromAgent:options?.fromAgent,
      preserveFolders:options&&'preserveFolders' in options?options.preserveFolders:true,
      instruction:options&&'instruction' in options?options.instruction:undefined,
      resume:options&&'items' in options?options.id:undefined});
  };
  const applySeed=(options:PlanSeed|TransferReceipt,side:Side)=>{
    const other=side===left?right:left;
    if(!side.catalog||options.sourceId!==side.id||options.action!=='remove'&&(!other.catalog||options.targetId!==other.id)){
      setError(ui('Selection has changed. Refresh the library.'));return;
    }
    if('items' in options){
      const {remaining,completed,unresolved}=pendingMembers(options,side.catalog.assets,other.catalog?.assets??[]);
      if(unresolved){setError(ui('Cannot verify {0} items. Check both projects before continuing.',unresolved));return;}
      if(!remaining.length){
        closeTransfer(options.id);refreshReceipts();setNotice(ui('Already completed ({0})',completed));return;
      }
      begin(side,options.action,remaining,options);
    }else{
      const ids=new Set(options.assetIds);
      const items=side.catalog.assets.filter(a=>ids.has(a.id));
      if(items.length!==ids.size){setError(ui('Selection has changed. Refresh the library.'));return;}
      begin(side,options.action,items,options);
    }
  };
  useEffect(()=>{
    if(!enabled||!left.catalog)return;
    if(searchSeed.current){
      const search=searchSeed.current;searchSeed.current=undefined;
      const {request}=search;
      if(search.revision!==projects.find(p=>p.id===left.id)?.revision){
        setError(ui('Selection has changed. Refresh the library.'));seed.current=undefined;return;
      }
      if(!request.selected){
        left.setQuery(request.query);left.setKind(request.kind);left.setView(v=>applyMediaFilter(v,request));
        left.select(request.action==='find'?[]:search.ids);
      }
    }
    if(!seed.current)return;
    const requested=seed.current;seed.current=undefined;
    applySeed(requested,left);
  },[loading,catalogs]);
  const resume=(r:TransferReceipt)=>{
    seed.current=r;focus(true);setLoading(true);
    setLeftId(r.sourceId);setRightId(r.targetId||projects.find(p=>p.id!==r.sourceId)?.id||'');
    left.reset([],r.sourceBinId);right.reset([],r.targetBinId);
    setError('');setNotice('');refresh(n=>n+1);
  };
  const closeReview=()=>{setReview(null);setProgress(null);};
  const apply=async(plan:ExchangePlan)=>{
    if(!review||running.current||review.version!==version||!plan.chosen.length)return;
    running.current=true;stopping.current=false;setBusy(true);setError('');
    try{
      const result=await runTransfer(plan,projects,setProgress,()=>stopping.current,review.resume);
      setNotice(ui('Added {0} · Removed {1} · Already present {2}',result.added,result.removed,result.already)+
        (result.done<result.total?' · '+ui('{0} remaining',result.total-result.done):'')+
        (result.cleanupPending?' '+ui('Some temporary files could not be cleared.'):'')+
        (result.removed?' '+ui('You can restore the original placement in Trash → Recent removals. Destination files will stay in place.'):''));
      if(clipboard?.sourceId===plan.source.id&&result.done===result.total)putPoolClipboard();
    }catch(e){setError(message(e));}
    finally{
      running.current=false;source.select([]);target.select([]);
      notifyLibraryChanged(plan.source.id);
      if(plan.destination)notifyLibraryChanged(plan.destination.id);
      onChanged?.();refreshReceipts();closeReview();setBusy(false);
    }
  };
  const trashItems=async(side:Side,items:Member[])=>{
    const project=projects.find(p=>p.id===side.id);
    if(!project||!enabled||busy)return;
    setBusy(true);setError('');setNotice('');
    try{
      const result=await moveToTrash('/api/projects/'+encodeURIComponent(side.id),'project',items,project.revision,true);
      if(!result)return;
      setNotice(trashNotice(result,items.length));
      notifyLibraryChanged(side.id);
      onChanged?.();
    }catch(e){setError(message(e));}
    finally{setBusy(false);}
  };
  const restoreLink=async(side:Side,item:Member)=>{
    const project=projects.find(p=>p.id===side.id);
    if(!project||busy||!await workspaceDialog(ui('Restore shared link'),ui('Show “{0}” in All projects again using the existing local file?',item.name),'Restore shared link'))return;
    setBusy(true);
    try{
      const response=await fetch(assetsBase(project.id)+'restore-link',{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({assetId:item.id,revision:project.revision}),
      });
      const result=await response.json();
      if(!response.ok)throw Error(result.error||ui('Unable to update project assets.'));
      setPreview(null);notifyLibraryChanged(project.id);
    }catch(e){setError(message(e));}
    finally{setBusy(false);}
  };
  const paste=(dest:Side)=>{
    const other=dest===left?right:left;
    if(clipboard?.sourceId!==other.id)return;
    applySeed({...clipboard,targetId:dest.id,targetBinId:dest.binId},other);
  };
  const pane=(p:Side,other:Side)=><ExchangePane pane={p} other={other} left={p===left} active={p===source} enabled={enabled}
    projects={projects} current={currentProjectId} loading={loading} focus={()=>focus(p===left)} compare={p===left?compareLeft:compareRight}
    change={id=>{setError('');setNotice('');setLoading(true);p.reset();if(p===left)setLeftId(id);else setRightId(id);}}
    open={item=>setPreview({side:p,item,items:p.matches})}
    deleteAssets={items=>void trashItems(p,items)}
    drag={ids=>{drag.current=ids.length?{ids,side:p.id}:null;}}
    drop={()=>{
      if(drag.current?.side!==other.id)return;
      const ids=new Set(drag.current.ids);drag.current=null;
      begin(other,'copy',other.selectable.filter(a=>ids.has(a.id)));
    }}
    hasClipboard={clipboard?.sourceId===other.id} paste={()=>paste(p)}
    shortcut={(key,ids)=>{
      if(key==='v'){paste(p);return;}
      if(key==='remove'){begin(p,'remove');return;}
      const from=projects.find(a=>a.id===p.id);
      if(!from)return;
      putPoolClipboard({action:key==='x'?'move':'copy',sourceId:p.id,sourceBinId:p.binId,assetIds:ids,revision:from.revision});
      setNotice(ui('Ready to paste {0} items. The source is unchanged.',ids.length));
    }}/>;
  const previewSide=preview?.side.id===left.id?left:right;
  const pending=receipts[0];
  return <dialog ref={dialog} data-testid="asset-manager" aria-label={ui('Manage assets')}
    className="fixed inset-0 m-auto h-[94dvh] max-h-[98dvh] w-[97vw] max-w-[1800px] overflow-hidden rounded-2xl border border-neutral-700 bg-neutral-950 p-0 text-neutral-100 shadow-2xl backdrop:bg-black/80"
    onCancel={e=>{
      e.preventDefault();
      if(busy)return;
      if(preview)setPreview(null);else if(review)closeReview();else onClose();
    }}>
    <div className="flex h-full min-h-0 flex-col text-sm" inert={!!preview}>
      <header className="flex shrink-0 items-center gap-2 border-b border-neutral-800 px-3 py-2">
        <FolderInput className="shrink-0 text-violet-300" size={20}/>
        <h2 className="mr-auto font-semibold">{ui('Manage assets')} · {ui('Exchange')}</h2>
        {!review&&<button type="button" className={button} aria-label={ui('Refresh')} disabled={loading||busy}
          onClick={()=>{refresh(n=>n+1);refreshReceipts();setError('');setNotice('');}}><RefreshCw size={16} className={loading?'animate-spin':''}/></button>}
        <button type="button" className={button} data-testid="manager-close" disabled={busy} aria-label={ui('Close')} onClick={onClose}><X size={17}/></button>
      </header>
      {error&&<p role="alert" className="max-h-24 overflow-y-auto bg-red-950/60 px-4 py-2 text-xs text-red-200">{ui(error)}</p>}
      {notice&&<p role="status" data-testid="manager-status" className="bg-emerald-950/60 px-4 py-2 text-xs text-emerald-200">{notice}</p>}
      {review?<ExchangeReview plan={review} progress={progress} stop={()=>{stopping.current=true;}} stale={review.version!==version}
        cancel={closeReview} apply={apply} open={item=>setPreview({side:source,item,items:review.chosen})}/>:<>
        {pending&&<div className="flex shrink-0 flex-wrap items-center gap-2 bg-amber-950/40 px-3 py-1 text-xs text-amber-200">
          <span className="mr-auto">{ui('Interrupted transfer')} · {uiDate(pending.time)} · {labels[pending.action]} · {projectNames.get(pending.sourceId)} {pending.targetId&&'→ '+(projectNames.get(pending.targetId)||'…')} · {pending.progress.done}/{pending.progress.total}</span>
          <button type="button" className={button} disabled={loading} onClick={()=>resume(pending)}>{ui('Check and resume')}</button>
          <button type="button" className={button} onClick={()=>{closeTransfer(pending.id);refreshReceipts();}}>{ui('Dismiss')}</button>
        </div>}
        <div className="studio-scroll grid min-h-0 flex-1 items-start gap-3 overflow-auto p-3 md:grid-cols-2">
          {pane(left,right)}{pane(right,left)}
        </div>
        <footer className="flex shrink-0 flex-wrap items-center gap-2 border-t border-neutral-800 bg-neutral-900 p-3 text-xs">
          <strong className="flex min-w-0 flex-1 items-center gap-2">
            <span className="truncate">{projectNames.get(leftId)}</span>{fromLeft?<ArrowRight size={16}/>:<ArrowLeft size={16}/>}
            <span className="truncate">{projectNames.get(rightId)}</span>
          </strong>
          <span className="text-violet-200">{ui('{0} selected',source.chosen.length)}</span>
          <button type="button" className={button+' text-red-200'} data-testid="manager-remove" disabled={!canSelect||blocked}
            onClick={()=>begin(source,'remove')}>{labels.remove}</button>
          <button type="button" className={button} data-testid="manager-move" disabled={!canTransfer||blocked}
            onClick={()=>begin(source,'move')}>{labels.move}</button>
          <button type="button" className={button+' bg-violet-600'} data-testid="manager-copy" disabled={!canTransfer}
            onClick={()=>begin(source,'copy')}><Copy size={14}/>{labels.copy}</button>
        </footer>
      </>}
    </div>
    {preview&&<AssetPreviewModal asset={preview.item} projectId={preview.side.id} assets={preview.items}
      onSelectAsset={item=>setPreview({...preview,item:item as Member})} onClose={()=>setPreview(null)}
      originLabel={preview.item.projectIds.map(id=>projectNames.get(id)??id).join(' · ')}
      technicalText={preview.item.usedBy.map(r=>ui(r)).join(' · ')||ui('Unused here')}
      renderActions={()=>review?null:preview.item.usedBy.includes('Restore shared link')
        ?<button type="button" disabled={busy} className={button} onClick={()=>restoreLink(previewSide,preview.item)}>{ui('Restore shared link')}</button>
        :<button type="button" className={button} disabled={missingMedia(preview.item)} aria-pressed={previewSide.selection.has(preview.item.id)}
          onClick={()=>{
            const next=new Set<string>(previewSide.selection);
            if(!next.delete(preview.item.id))next.add(preview.item.id);
            previewSide.select([...next]);focus(previewSide===left);
          }}>{previewSide.selection.has(preview.item.id)?ui('Selected'):ui('Select')}</button>}/>}
  </dialog>;
}
