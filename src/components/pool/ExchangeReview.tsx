import React,{useMemo,useState} from 'react';
import {ArrowRight} from 'lucide-react';
import {ui} from '../../i18n';
import {ToggleSwitch} from '../../ui/ToggleSwitch';
import {comparisonLabels,memberUsage,missingMedia,type ExchangePlan,type Member,type Progress,type Comparison} from '../../lib/mediaPoolExchange';
import {initialPoolView} from '../../models/mediaPoolView';
import {PoolSurface} from './PoolSurface';
import {poolButton} from './PoolBins';

export type Review=ExchangePlan&{sourcePath:string;destinationPath:string;compare:(a:Member)=>Comparison;incomplete:boolean;resume?:string};
export const exchangeLabels=()=>({copy:ui('Copy'),move:ui('Move'),remove:ui('Remove from project')});
export function ExchangeReview({plan,apply,cancel,stop,progress,stale,open}:{
  plan:Review;apply:(plan:ExchangePlan)=>void;cancel:()=>void;stop:()=>void;progress:Progress|null;stale:boolean;open:(a:Member)=>void;
}){
  const [action,setAction]=useState(plan.action);
  const [preserve,setPreserve]=useState(plan.preserveFolders);
  const eligible=(a:Member)=>action==='copy'?!missingMedia(a):memberUsage(a,plan.incomplete)==='free';
  const ready=plan.chosen.filter(eligible);
  const [include,select]=useState(()=>new Set(ready.map(a=>a.id)));
  const chosen=ready.filter(a=>include.has(a.id));
  const held=plan.chosen.length-ready.length;
  const compare=plan.compare;
  const fresh=chosen.filter(a=>compare(a)!=='present');
  const existing=chosen.length-fresh.length;
  const changes=action==='copy'?fresh:chosen;
  const count=changes.length;
  const similar=chosen.filter(a=>compare(a)==='duplicate').length;
  const sameName=chosen.filter(a=>compare(a)==='name').length;
  const unknown=chosen.filter(a=>compare(a)==='unknown').length;
  const labels=exchangeLabels();
  const [stopping,stoppingNow]=useState(false);
  const groups=useMemo(()=>new Map<string,string>(),[]);
  const selected=new Set(chosen.map(a=>a.id));
  const canApply=!stale&&!progress&&count>0&&(action==='remove'||!!plan.destination);
  const description=action==='copy'?ui('Add these assets to the destination. They also stay in the source project.'):
    action==='move'?ui('Add these assets to the destination and remove them from the source project.'):
    ui('Remove these assets from this project only. The media and other projects are kept.');
  return <>
    <div className="studio-scroll mx-auto min-h-0 w-full max-w-5xl flex-1 space-y-3 overflow-auto p-4">
      <h3 className="text-lg font-semibold">{ui('Review selection ({0})',plan.chosen.length)}</h3>
      {plan.fromAgent&&<p className="text-sm text-amber-200">{ui('Proposed by Agent · Review before applying')} · {plan.instruction}</p>}
      <div className="flex flex-wrap items-center gap-3 break-all rounded-xl border border-neutral-700 bg-neutral-900 p-3">
        <strong>{plan.source.name} · {plan.sourcePath}</strong>
        {plan.destination&&<><ArrowRight size={18} className="text-violet-300"/><strong>{plan.destination.name} · {plan.destinationPath}</strong></>}
        {plan.destination&&!plan.fromAgent&&!plan.resume&&<div className="ml-auto flex gap-1">
          {(['copy','move'] as const).map(id=><button type="button" key={id} aria-pressed={action===id} className={poolButton+(action===id?' bg-violet-600':'')}
            disabled={!!progress||id==='move'&&plan.incomplete} onClick={()=>{setAction(id);if(id==='move')select(old=>new Set(plan.chosen.filter(a=>old.has(a.id)&&memberUsage(a,plan.incomplete)==='free').map(a=>a.id)));}}>{labels[id]}</button>)}
        </div>}
      </div>
      <p>{description}</p>
      {action!=='copy'&&<p className="text-xs text-amber-200">{ui('You can restore the original placement in Trash → Recent removals. Destination files will stay in place.')}</p>}
      {plan.destination&&<div className="space-y-2 text-xs text-violet-200">
        <p>{ui('The projects share one media file. Editing it in place outside the app affects every link.')}</p>
        <p>{ui('Same content {0} · Name conflicts {1} · Not compared {2}',similar,sameName,unknown)} · {ui('Distinct files keep separate identities. No overwrite.')}</p>
        {existing>0&&<p className="text-amber-200">{action==='copy'?ui('{0} already in the destination will be skipped.',existing):
          ui('{0} already in the destination will only be removed from the source.',existing)}</p>}
        <div className="flex flex-wrap items-center gap-2">
          {ui('Keep folder structure')}<ToggleSwitch label={ui('Keep folder structure')} checked={preserve} disabled={!!progress||!!plan.fromAgent||!!plan.resume} onChange={setPreserve}/>
          {!!(existing+similar)&&<button type="button" disabled={!!progress} className={poolButton} onClick={()=>select(new Set(chosen.filter(a=>!['present','duplicate'].includes(compare(a))).map(a=>a.id)))}>
            {ui('Exclude matching media')}
          </button>}
        </div>
      </div>}
      {held>0&&<p role="alert" className="text-amber-300">{held===1?ui('1 blocked item will stay in the source.'):ui('{0} blocked items will stay in the source.',held)}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={poolButton} disabled={!!progress} onClick={()=>select(new Set(ready.map(a=>a.id)))}>{ui('Select ready ({0})',ready.length)}</button>
        <button type="button" className={poolButton} disabled={!!progress} onClick={()=>select(new Set())}>{ui('Clear')}</button>
        <span className="text-xs text-neutral-300">{ui('{0} selected',chosen.length)}</span>
      </div>
      <PoolSurface compact toggleOnClick scope="exchange-review" sortKey={action} items={plan.chosen} groups={groups} selected={selected}
        setSelected={ids=>select(new Set(ids))} view={{...initialPoolView,size:145}} busy={!!progress} open={open} canChoose={eligible}
        badge={a=>!eligible(a)?a.usedBy.map(r=>ui(r)).join(' · ')||(a.keep?ui('Keep'):ui('Usage check incomplete')):plan.destination?ui(comparisonLabels[compare(a)]):ui('Unused here')}/>
    </div>
    <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-neutral-800 p-3">
      {stale&&!progress&&<p role="alert" className="mr-auto text-amber-200">{ui('Selection has changed. Refresh the library.')}</p>}
      {!stale&&!progress&&action==='copy'&&existing>0&&<p role="status" className="mr-auto text-sm text-amber-200">
        {count?ui('New items {0} · Already in the destination {1}',count,existing):
          ui('Already in this project. To change folders, use Move to bin in the destination.')}
      </p>}
      {progress?<><span className="mr-auto tabular-nums">{progress.done} / {progress.total}</span>
        <button type="button" className={poolButton} disabled={stopping} onClick={()=>{stoppingNow(true);stop();}}>{ui('Stop after this batch')}</button></>:
        <>
          <button type="button" className={poolButton} autoFocus data-testid="manager-cancel" onClick={cancel}>{ui('Cancel')}</button>
          <button type="button" className={poolButton+(action==='remove'?' bg-red-900':' bg-violet-600')} disabled={!canApply} data-testid="manager-confirm"
            onClick={()=>apply({...plan,action,chosen:changes,skipped:chosen.length-count,preserveFolders:preserve})}>{labels[action]} ({count})</button>
        </>}
    </footer>
  </>;
}
