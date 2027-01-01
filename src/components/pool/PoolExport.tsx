import React,{useEffect,useRef,useState} from 'react';
import {ui} from '../../i18n';
import {choosePoolDirectory} from '../../lib/mediaPoolDesktop';
import {poolPost} from '../../lib/mediaPoolQueue';
import {ToggleSwitch} from '../../ui/ToggleSwitch';
import {poolButton,poolField} from './PoolBins';
export type ExportPlan={revision:number;assetIds:string[]};
export function PoolExport({base,plan,onClose}:{base:string;plan:ExportPlan;onClose:(status?:string)=>void}){
  const [preserveFolders,preserve]=useState(true);
  const [includePrompt,metadata]=useState(false);
  const [collision,setCollision]=useState('rename');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const el=ref.current!;el.showModal();return ()=>el.close();},[]);
  const apply=async()=>{
    setBusy(true);
    try{
      const ticket=await choosePoolDirectory('export');
      if(!ticket)return;
      const result=await poolPost(base,'export-folder',{...plan,ticket,preserveFolders,includePrompt,collision});
      const summary=ui('Exported {0} · Skipped {1} · Failed {2}',result.exported,result.skipped,result.failed.length);
      if(result.failed.length)setError(summary+' · '+result.failed.slice(0,5).join(', '));
      else onClose(summary);
    }catch(e:any){setError(ui(e.message||String(e)));}
    finally{setBusy(false);}
  };
  return <dialog ref={ref} aria-label={ui('Export to folder')} onCancel={e=>{if(busy)e.preventDefault();else onClose();}}
    className="m-auto w-[min(92vw,470px)] space-y-4 rounded-2xl border border-neutral-700 bg-neutral-900 p-5 text-sm text-neutral-200 backdrop:bg-black/75">
    <h3 className="text-lg font-semibold">{ui('Export to folder')} · {ui('{0} selected',plan.assetIds.length)}</h3>
    <div className="flex items-center justify-between">{ui('Keep folder structure')}<ToggleSwitch label={ui('Keep folder structure')} checked={preserveFolders} disabled={busy} onChange={preserve}/></div>
    <div className="flex items-center justify-between">{ui('Include prompts and metadata as JSON')}<ToggleSwitch label={ui('Include prompts and metadata as JSON')} checked={includePrompt} disabled={busy} onChange={metadata}/></div>
    <label className="flex items-center justify-between">{ui('Existing file names')}
      <select className={poolField} disabled={busy} value={collision} onChange={e=>setCollision(e.target.value)}>
        <option value="rename">{ui('Add a number')}</option><option value="skip">{ui('Skip')}</option>
      </select>
    </label>
    {error&&<p className="break-words text-red-200" role="alert">{error}</p>}
    <div className="flex justify-end gap-2">
      <button type="button" disabled={busy} className={poolButton} onClick={()=>onClose()}>{ui('Close')}</button>
      <button type="button" disabled={busy} className={poolButton+' bg-violet-600'} onClick={apply}>{busy?ui('Exporting…'):ui('Choose folder…')}</button>
    </div>
  </dialog>;
}
