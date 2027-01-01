import {TimedNumber} from '../TimedNumber';
import React,{useRef,useState} from 'react';
import {FilePlus2,Image as ImageIcon,Film,Check,Play,TriangleAlert} from 'lucide-react';
import {ui} from '../../i18n';
import type {ProductionAsset,ProductionStudio,ProductionSequence} from '../../models/assets';
import type {CharacterPart,HybridProduction,HybridUpdate,HybridTicket} from '../../models/hybridData';
import {durationExample,type HybridPlan} from '../../models/hybridPlans';
import type {ShootingTakeStore} from '../../models/shootingTakes';
import {resolveShootingRegistryModel} from '../../models/shootingModels';
import {modelIsEnabled} from '../../models/modelManager';
import {ToggleSwitch} from '../../ui/ToggleSwitch';

export type HybridHost={
  update:HybridUpdate;
  importFiles:(files:File[])=>Promise<{ids:string[];assets:ProductionAsset[]}>;
};
export type HybridProps=HybridHost&{
  fromTake?:{item:ProductionAsset;intent:'keep'|'replace'|'location'};
  projectId:string;studio:ProductionStudio;sequenceId:string;assets:ProductionAsset[];time:number;
  close:()=>void;
  generate:(prompt:string,image?:string,video?:string,params?:Record<string,any>)=>Promise<void>;
  openEdit:(clipId:string,frame:number)=>void;
  editStudio:(fn:(s:ProductionStudio)=>ProductionStudio)=>Promise<void>;
};
export type Tab='character'|'art'|'look'|'performance'|'story';
export type Offer={jobs:HybridPlan[];send:()=>Promise<void>};
export type Work=HybridProps&{
  h:HybridProduction;q:ProductionSequence;store:ShootingTakeStore;disabled:string[];loaded:boolean;
  request:(value:Offer)=>void;submit:(plan:HybridPlan)=>Promise<string>;
  waitImage:(id:string)=>Promise<ProductionAsset>;
  act:(fn:()=>Promise<void>,done?:string)=>Promise<void>;
  go:(tab:Tab,shot?:string)=>void;busy:boolean;warn:(text:string)=>void;
};
export const partName=(p:CharacterPart)=>({
  base:ui('Full-body source'),face:ui('Face sheet'),body:ui('Body sheet'),outfit:ui('Wardrobe sheet'),turn:ui('360° turntable')
})[p];
export function ticketName(t:HybridTicket){
  return t.kind==='build'?partName(t.part):t.kind==='clip'?ui('Final video'):ui('Test frame');
}
export function resultFor(store:ShootingTakeStore,owner:string,kind:HybridTicket['kind'],part?:CharacterPart){
  const snapshot=store.snapshots.find(s=>s.hybrid?.owner===owner&&s.hybrid.kind===kind&&
    (s.hybrid.kind!=='build'||part===s.hybrid.part));
  const job=snapshot&&store.jobs.find(j=>j.snapshotId===snapshot.snapshotId);
  return {snapshot,job,id:job?.outputAssetIds[0]};
}
export const cost=(n?:number|null)=>Number.isFinite(n)?ui('{0} credits',+n.toFixed(2)):ui('Price not available');
export function checkModel(p:HybridPlan,w:Pick<Work,'disabled'|'loaded'>){
  if(!w.loaded)return ui('Wait for Model Manager before submitting.');
  try{
    const m=resolveShootingRegistryModel(p.plan.capability,p.plan.payload);
    if(!modelIsEnabled(m,w.disabled))return ui('Model disabled. Enable it in Settings → Model Manager.');
  }catch{return ui('Shooting model unavailable.');}
}
export function Switch({label,value,change,disabled}:{label:string;value:boolean;change:(v:boolean)=>void;disabled?:boolean}){
  return <div className="hy-switch"><span>{label}</span><ToggleSwitch label={label} checked={value} onChange={change} disabled={disabled}/></div>;
}

export function Thumb({asset,large=false,caption}:{asset?:ProductionAsset;large?:boolean;caption?:string}){
  if(!asset)return <div className="hy-missing"><ImageIcon size={25}/>{caption}</div>;
  if(asset.kind==='video')return <video className="hy-thumb" key={asset.id} playsInline preload={large?'metadata':'none'}
    src={asset.url} controls={large} muted={!large} aria-label={caption||asset.name}/>;
  if(asset.kind==='audio')return <audio controls preload="metadata" src={asset.url} aria-label={asset.name}/>;
  return <img className="hy-thumb" src={asset.url} alt={caption||asset.name} loading="lazy"/>;
}
export function PickFile({w,kind='image',id,set,label,test,allowImport=true,none,show=true}:{
  w:Work;kind?:'image'|'video';id?:string;set:(id?:string)=>void;
  label:string;test:string;allowImport?:boolean;none?:string;show?:boolean;
}){
  const files=w.assets.filter(a=>a.kind===kind);
  const active=files.find(a=>a.id===id);
  const input=useRef<HTMLInputElement>(null);
  return <div className="hy-picker">
    {show&&active&&<div className="hy-poster"><Thumb asset={active} large/></div>}
    <div className="hy-inline"><label className="hy-wide">{label}
      <select value={id??''} data-testid={test} onChange={e=>set(e.target.value||undefined)}>
        <option value="">{none??ui('Choose from Library')}</option>
        {id&&!active&&<option value={id}>{ui('Missing media')}</option>}
        {files.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}
      </select>
    </label>
    {allowImport&&<><input ref={input} hidden type="file" accept={kind==='image'?'image/png,image/jpeg,image/webp':'video/mp4,video/quicktime,video/webm'}
      data-testid={test+'-file'} onChange={e=>{
        const f=e.target.files?.[0];e.target.value='';
        if(f)void w.act(async()=>{const result=await w.importFiles([f]);set(result.ids[0]);});
      }}/>
      <button type="button" className="hy-btn" onClick={()=>input.current?.click()} title={ui('Import')} aria-label={ui('Import')+' '+label}>
        <FilePlus2 size={17}/>{ui('Import')}</button></>}
    </div>
  </div>;
}
export function NumberField({value,min=0,max=14400,step=1,label,test,change}:{
  value:number;min?:number;max?:number;step?:number;label:string;test:string;change:(n:number)=>void;
}){
  return <TimedNumber {...{label,value,min,max,step,test}} onChange={change}/>;
}
export function PlanPreview({w,p,expanded=false}:{key?:number;w:Work;p:HybridPlan;expanded?:boolean}){
  const {plan,blockers,ticket}=p;
  const issue=checkModel(p,w);
  const sample=durationExample(plan);
  const warnings=[...new Set([...blockers,...(issue?[issue]:[])])];
  const sent=plan.manifest.filter(m=>m.status==='included');
  const [open,toggle]=useState(false);
  return <section className="hy-plan" data-testid="hybrid-plan" data-status={warnings.length?'blocked':plan.status}>
    <div className="hy-row"><b>{ticketName(ticket)} · {plan.capability.provider} · {plan.capability.name}</b><strong>{cost(plan.costEstimate.credits)}</strong></div>
    {sample&&<p className="hy-warn">{ui('Automatic length. An output of {0}s would cost about {1}. The actual length and cost can differ.',sample.seconds,cost(sample.credits))}</p>}
    {warnings.map(v=><p key={v} className="hy-warn" role="alert"><TriangleAlert size={14}/>{ui(v)}</p>)}
    {plan.issues.map((v,i)=><p key={i} className={v.severity==='blocker'?'hy-error':'hy-warn'}>
      {v.display?ui(v.display[0],...v.display.slice(1)):ui(v.message)}</p>)}
    {plan.manifest.length>0&&<div className="hy-manifest">
      {plan.manifest.map(m=>{
        const asset=w.assets.find(a=>a.id===m.assetId);
        const included=m.status==='included';
        return <div key={m.slotId} className={included?'':'hy-skipped'}>
          {m.kind==='image'&&asset?<img src={asset.url} alt={m.assetName}/>:m.kind==='video'?<Film size={17}/>:<Play size={16}/>}
          <span>{asset?m.assetName:ui('New full-body source')}{m.kind!=='image'&&' · '+m.sourceIn.toFixed(3)+'–'+m.sourceOut.toFixed(3)+'s'}
            <small>{m.trackLabels.join(' · ')} · {included?ui('Will send'):ui('Stays on this Mac')}</small>
          </span>
        </div>;
      })}
    </div>}
    {!sent.length&&<p>{ui('No media will be sent with this prompt.')}</p>}
    {sent.some(m=>m.kind==='video')&&<p>{ui('The video copy has no embedded audio. Only listed audio references are sent.')}</p>}
    {plan.capability.mediaOnly?<p>{ui('This route accepts media only. It cannot receive written directions.')}</p>:
      <details open={expanded||open} onToggle={e=>toggle(e.currentTarget.open)}>
        <summary>{ui('Prompt to send')}</summary><pre>{plan.compiledPrompt}</pre>
      </details>}
  </section>;
}
export function ConfirmJob({w,offer,close,start}:{w:Work;offer:Offer;close:()=>void;start:()=>void}){
  const blocked=offer.jobs.some(p=>p.plan.status==='blocked'||p.blockers.length||checkModel(p,w));
  const known=offer.jobs.every(p=>Number.isFinite(p.plan.costEstimate.credits));
  const sum=offer.jobs.reduce((a,b)=>a+(b.plan.costEstimate.credits??0),0);
  const ref=useRef<HTMLDialogElement>(null);
  React.useEffect(()=>{const el=ref.current;el.showModal();return ()=>el.close();},[]);
  return <dialog ref={ref} className="hy-confirm" data-testid="hybrid-confirm" onCancel={e=>{e.preventDefault();close();}}
    aria-label={ui('Review before generating')}>
    <header><h2>{ui('Review before generating')}</h2><span>{offer.jobs.length} · {known?cost(sum):ui('Total price unknown')}</span></header>
    <main>
      <p>{ui('The selected files and prompts go to the providers shown below. Prices are estimates. Each submitted job can use credits.')}</p>
      {offer.jobs.length>1&&<p>{ui('Keep this window open for the batch. A new source image is reused for the remaining views. Unsent jobs stop if the queue is cancelled.')}</p>}
      {offer.jobs.map((p,i)=><PlanPreview key={i} w={w} p={p} expanded={offer.jobs.length===1}/>)}
    </main>
    <footer><button type="button" className="hy-btn" data-testid="hybrid-cancel" onClick={close}>{ui('Cancel')}</button>
      <button type="button" className="hy-btn main" data-testid="hybrid-send" disabled={blocked||w.busy} onClick={start}>
        <Check size={17}/>{ui('Generate and use credits')}</button></footer>
  </dialog>;
}
