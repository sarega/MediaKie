import {ui} from '../i18n';
import {CutPictures} from './CutViewer';
import {cutPair,type Side} from '../models/cutReview';
import type {LiveScales} from '../models/gapFrames';
import React,{useEffect,useRef,useState} from 'react';
import {ToggleSwitch} from '../ui/ToggleSwitch';
import {attributes,editSpan,pasteAttributes,precisionEdit,precisionLimits,replaceClip,replaceModes,
  type PrecisionTool,type Attribute,type ReplaceMode} from '../models/editing';
import type {ProductionAsset,ProductionSequence,SequenceClip} from '../models/assets';
import type {ShootingTakeStore} from '../models/shootingTakes';
import {secondsToFrame} from '../models/timebase';

export type EditDialog={id:string;kind:'Replace'|'Precision Trim'|'Paste Attributes';assetId?:string};
export type CopiedAttributes={clip:SequenceClip;audio:boolean};
const pill='min-h-9 rounded-lg border border-neutral-700 bg-neutral-900 px-3 text-xs font-medium hover:bg-neutral-800 aria-pressed:border-teal-300 aria-pressed:bg-teal-900 aria-pressed:text-teal-100 disabled:opacity-40';
export function PrecisionDialog({project,scales,request,sequence:q,assets,selection,copied,takes,close,apply}:{
  project:string;scales:LiveScales;request:EditDialog;sequence:ProductionSequence;assets:ProductionAsset[];selection:Set<string>;copied?:CopiedAttributes;
  takes?:ShootingTakeStore;close:()=>void;apply:(q:ProductionSequence,expand:boolean)=>void;
}){
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const el=dialog.current!;el.showModal();return ()=>el.close();},[]);
  const {id,kind}=request;
  const slot=editSpan(q,id);
  const media=assets.filter(a=>['image','video'].includes(a.kind));
  const [source,setSource]=useState(request.assetId??media.find(a=>a.id!==slot.clip.assetId)?.id);
  const asset=media.find(a=>a.id===source);
  const [mode,setMode]=useState<ReplaceMode>('From Start');
  const [fields,setFields]=useState<Attribute[]>(attributes);
  const [ripple,setRipple]=useState(false);
  const [stretch,setStretch]=useState(false);
  const [pictureOnly,setPictureOnly]=useState(false);
  const [side,setSide]=useState<Side>(cutPair(q,{id,side:'In'})?'In':'Out');
  const [tool,setTool]=useState<PrecisionTool>('Slip');
  const [delta,setDelta]=useState(0);
  let result:ProductionSequence|undefined,message='',error='',min=0,max=0;
  const replace=kind==='Replace',trim=kind==='Precision Trim';
  const add=replace&&mode==='Add as Take';
  const fmt=(n:number)=>n>0?'+'+n:String(n);
  try{
    if(replace){
      if(!asset)throw Error('Choose an available picture.');
      const r=replaceClip(q,id,asset,assets,{mode,keep:fields,ripple,pictureOnly},takes);
      result=r.sequence;
      message=add?'Keep the current Comp and add this source to Audition.':
        'Source ['+secondsToFrame(r.start,q.fps)+', '+secondsToFrame(r.end,q.fps)+') · '+Number(r.speed.toFixed(4))+'× · Timeline ['+r.lo+', '+(r.lo+r.length)+') · '+fmt(r.delta)+'f · '+r.moved+' clips moved';
    }else if(trim){
      const limits=precisionLimits(q,id,assets,tool);min=limits.min;max=limits.max;
      const next=precisionEdit(q,id,assets,tool,delta);
      const {lo,length,clip}=editSpan(next,id);
      message='Timeline ['+lo+', '+(lo+length)+') · Source ['+secondsToFrame(clip.start,q.fps)+', '+secondsToFrame(clip.end,q.fps)+') · '+fmt(delta)+'f';
      if(delta)result=next;
    }else if(copied){
      const paste=pasteAttributes(q,copied.clip,selection,fields,stretch,copied.audio);
      message=paste.count+' changed · '+paste.locked+' locked · '+paste.skipped+' incompatible';
      if(paste.count&&fields.length)result=paste.sequence;
    }
  }catch(e){error=(e as Error).message;}
  return <dialog ref={dialog} aria-modal="true" aria-label={kind} onCancel={close}
      className="m-auto max-h-[90vh] w-[32rem] max-w-[94vw] overflow-auto rounded-2xl border border-neutral-700 bg-neutral-950 p-5 text-sm text-neutral-200 shadow-2xl backdrop:bg-black/45">
    <div className="space-y-4">
      <header className="flex items-center justify-between gap-3"><h3 className="font-semibold text-white">{kind}</h3>
        <span className="truncate text-xs text-neutral-400">{slot.track} · {assets.find(a=>a.id===slot.clip.assetId)?.name} · {slot.length}{ui('f')}</span>
      </header>
      {replace&&<>
        <label className="grid gap-1 text-xs">{ui('Source asset')}
          <select aria-label={ui('Replacement source')} value={source??''} className={pill} onChange={e=>setSource(e.target.value)}>
            {media.map(a=><option key={a.id} value={a.id}>{a.name} · {a.metadata.duration?secondsToFrame(a.metadata.duration,q.fps)+ui('f'):a.kind}</option>)}
          </select>
        </label>
        <div className="flex flex-wrap gap-2">{replaceModes.map(m=><button type="button" key={m} className={pill}
          aria-pressed={mode===m} onClick={()=>setMode(m)}>{m}</button>)}</div>
        {mode==='Original Duration'&&<div className="flex items-center justify-between gap-2 text-xs">
          <span>{ui('Ripple later clips ·')} {fmt(secondsToFrame(asset?.metadata.duration??slot.length/q.fps,q.fps)-slot.length)}{ui('f')}</span>
          <ToggleSwitch label={ui('Ripple later clips')} checked={ripple} onChange={setRipple}/></div>}
        {!add&&<div className="flex items-center justify-between gap-2 text-xs">{ui('Picture only · keep original audio')}
          <ToggleSwitch label={ui('Picture only')} checked={pictureOnly} onChange={setPictureOnly}/></div>}
      </>}
      {trim?<div className="grid gap-3">
        <div className="flex flex-wrap gap-2">{(['Slip','Roll In','Roll Out','Slide'] as const).map(t=>
          <button key={t} className={pill} aria-pressed={tool===t} onClick={()=>{setTool(t);if(t==='Roll Out')setSide('Out');else if(t==='Roll In')setSide('In');setDelta(0);}}>{t}</button>)}</div>
        {slot.track==='V1'&&cutPair(q,{id,side})&&<>
          <div className="flex items-center gap-2 text-xs">V1
            {(['In','Out'] as const).map(s=><button key={s} className={pill} aria-pressed={side===s} disabled={!cutPair(q,{id,side:s})} onClick={()=>setSide(s)}>{s} {ui('cut')}</button>)}
          </div>
          <div className="h-40"><CutPictures project={project} target={{id,side}} scales={scales} sequence={result??q} assets={assets}/></div>
        </>}
        <p className="text-xs text-neutral-400">{{Slip:'Shift the source inside the same cut.',Slide:'Move the shot and trim both neighbours.','Roll In':'Move the incoming cut.','Roll Out':'Move the outgoing cut.'}[tool]}</p>
        <div className="flex items-center gap-2 font-mono text-xs">{min}{ui('f')}
          <input className="min-w-0 flex-1 accent-teal-400" type="range" aria-label={ui('Trim handles')} min={min} max={max} value={delta} onChange={e=>setDelta(Number(e.target.value))}/>{fmt(max)}{ui('f')}</div>
        <div className="flex items-center justify-center gap-2">
          <button className={pill} onClick={()=>setDelta(delta-1)} disabled={delta<=min}>{ui('−1f')}</button>
          <input type="number" aria-label={ui('Trim frames')} className={pill+' w-20'} min={min} max={max} value={delta} onChange={e=>setDelta(Number(e.target.value))}/>
          <button className={pill} onClick={()=>setDelta(delta+1)} disabled={delta>=max}>{ui('+1f')}</button>
        </div>
      </div>:!add&&<fieldset className="grid gap-2">
        <legend className="mb-2 text-xs text-neutral-400">{replace?ui('Keep settings from this cut'):ui('Paste selected settings')}</legend>
        <div className="flex flex-wrap gap-2">{attributes.map(a=><button type="button" className={pill} key={a}
          disabled={a==='Audio'&&replace&&pictureOnly||!replace&&!!copied?.audio&&a!=='Audio'}
          aria-pressed={a==='Audio'&&replace&&pictureOnly||fields.includes(a)} onClick={()=>setFields(fields.includes(a)?fields.filter(f=>f!==a):[...fields,a])}>{a}</button>)}</div>
        {!replace&&<div className="flex items-center justify-between text-xs">{ui('Stretch keys to target duration')}
          <ToggleSwitch label={ui('Stretch keys')} checked={stretch} onChange={setStretch}/></div>}
      </fieldset>}
      <p role="status" className={'rounded-lg bg-neutral-900 p-3 text-xs '+(error?'text-amber-300':'text-teal-200')}>{error||message}</p>
      <div className="flex justify-end gap-2"><button type="button" className={pill} onClick={close}>{ui('Cancel')}</button>
        <button type="button" className={pill+' bg-teal-800'} disabled={!result} onClick={()=>result&&apply(result,add)}>{ui('Apply')} {kind}</button>
      </div>
    </div>
  </dialog>;
}
