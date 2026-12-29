import {ui} from '../i18n';
import React,{useEffect,useRef,useState} from 'react';
import {Star,EyeOff,Clapperboard,Pause,Repeat2,ChevronDown} from 'lucide-react';
import type {ProductionAsset,ProductionSequence,SequenceClip} from '../models/assets';
import {coverage,sourceLabel,stackSelection,type TakeRow,type Mark,type Choice,type TakePick,type Timing} from '../models/audition';
import {promptText} from '../models/productionSession';
import {frameToTimecode,secondsToFrame} from '../models/timebase';

const btn='inline-flex min-h-8 items-center justify-center gap-1 rounded-lg border border-neutral-700 bg-neutral-900 px-2 text-[11px] font-medium text-neutral-200 hover:bg-neutral-800 aria-pressed:border-teal-400 aria-pressed:bg-teal-900 aria-pressed:text-white disabled:opacity-40';
type Stream='Both'|'Picture only'|'Audio only';
type Props={
  active:SequenceClip;original:SequenceClip;rows:TakeRow[];frame:number;
  choice:Choice;compare:'A'|'B';playing:boolean;error:string;
  toggle:()=>void;select:(choice:Choice,which:'A'|'B')=>void;
  rate:(id:string,mark:Mark)=>void;open:(id:string)=>void;apply:()=>void;close:()=>void;
};
export function AuditionPanel({active,original,rows,frame,choice,compare,playing,error,toggle,select,rate,open,apply,close}:Props){
  const [mode,setMode]=useState<Stream>('Both');
  const [filter,setFilter]=useState<'All'|Mark>('All');
  const now=compare==='A'?original:active;
  const stack=active.takeStack!;
  const mark=(id:string)=>stack.ratings?.find(r=>r.id===id)?.mark;
  const choose=(pick:TakePick)=>{
    const next:Choice=mode==='Both'?{picture:pick,sound:'Follow'}:
      mode==='Picture only'?{picture:pick,sound:choice.sound==='Follow'?choice.picture:choice.sound}:
      {...choice,sound:pick};
    select(next,'B');
  };
  const picture=sourceLabel(now,rows);
  const sound=sourceLabel(now,rows,true);
  const filtered=rows.filter(r=>filter==='All'||mark(r.id)===filter);
  const [details,setDetails]=useState<string>();
  const small='inline-flex h-7 shrink-0 items-center justify-center rounded-md border border-transparent px-1.5 text-[11px] font-medium hover:bg-neutral-700 aria-pressed:border-teal-400/60 aria-pressed:bg-teal-950 aria-pressed:text-teal-200 disabled:opacity-35';
  const warning=now.disabled?'Clip disabled':now.muted||now.bundle?.draft.muteOriginal?'Embedded audio muted':'';
  return <aside aria-label={ui('Audition')} className="studio-scroll flex h-full min-h-0 flex-col gap-1 overflow-y-auto rounded-xl border border-neutral-800 bg-neutral-900 p-2 text-xs text-neutral-300">
    <div className="flex shrink-0 items-center gap-1">
      <h3 className="mr-auto font-semibold text-white">{ui('Audition')} <span className="font-mono text-[10px] text-teal-300">{frame}{ui('f')}</span></h3>
      {(['A','B'] as const).map(which=><button type="button" key={which} className={small+' w-7 bg-neutral-800'} aria-label={which==='A'?ui('A · Current'):ui('B · Try')}
        title={which==='A'?ui('Current Comp'):ui('Proposed choice')} aria-pressed={compare===which} onClick={()=>select(choice,which)}>{which}</button>)}
      <button type="button" className={small+' gap-1 bg-neutral-800'} title={ui('Loop the selected shot')} aria-label={playing?ui('Pause Takes'):ui('Loop Takes')}
        aria-pressed={playing} onClick={toggle}>{playing?<Pause size={13}/>:<Repeat2 size={13}/>}{playing?ui('Pause'):ui('Loop')}</button>
    </div>
    <div className="shrink-0 rounded-lg bg-neutral-950 px-2 py-1 text-[11px] leading-4">
      <p className="truncate" title={picture} data-testid="take-picture"><b className="text-sky-300">{ui('Picture')}</b> · {picture}</p>
      <p className="truncate" title={sound+' ' + ui('· embedded if available, Bundle tracks kept')} data-testid="take-sound"><b className="text-amber-300">{ui('Audio')}</b> · {sound}</p>
      {warning&&<p className="text-amber-300">{warning}</p>}
    </div>
    <div className="grid shrink-0 grid-cols-3 gap-1">{(['Both','Picture only','Audio only'] as const).map(m=>
      <button type="button" key={m} className={small+' whitespace-nowrap bg-neutral-800 px-0'} aria-label={m} aria-pressed={mode===m} onClick={()=>setMode(m)}>{m}</button>)}</div>
    <div className="flex shrink-0 items-center gap-1">
      <select aria-label={ui('Audition Comp')} className={small+' min-w-0 flex-1 bg-neutral-800'} value="" onChange={e=>choose(('comp:'+e.target.value) as TakePick)}>
        <option disabled value="">{ui('Try Comp…')}</option>
        {original.takeStack!.comps.map(c=><option value={c.id} key={c.id}>{ui('Comp')} {c.id}{original.takeStack!.active===c.id?' ' + ui('· current'):''}</option>)}
      </select>
      <select className={small+' bg-neutral-800'} aria-label={ui('Show Takes')} value={filter} onChange={e=>setFilter(e.target.value as typeof filter)}>
        <option value="All">{ui('All (')}{rows.length})</option><option value={'Favorite'}>{ui('Favorite')}</option><option value={'Reject'}>{ui('Reject')}</option>
      </select>
    </div>
    <div role="list" aria-label={ui('Available Takes')} className="studio-scroll min-h-20 flex-1 divide-y divide-neutral-800 overflow-y-auto">
      {filtered.length===0&&<p className="p-2 text-neutral-400">{ui('No matching Takes.')}</p>}
      {filtered.map(row=>{
        const {start,end,partial,available}=coverage(original,row);
        const value='take:'+row.id;
        const picture=choice.picture===value,sound=choice.sound===value||choice.sound==='Follow'&&picture;
        const text=original.takeDrafts?.find(d=>d.takeId===row.id)?.content.prompts.map(promptText).join(' · ')||row.prompt;
        const name='Take '+row.number;
        const range=available?start+'–'+(end-1)+'f · '+(partial?'Partial · keep rest of Comp':'Full trim'):'Outside trim';
        return <div key={row.id} role="listitem" className={'rounded-md '+(compare==='B'&&(picture||sound)?'bg-teal-950/65':'')}>
          <div className="flex items-center py-0.5">
            <button type="button" className="flex h-7 min-w-0 flex-1 items-center gap-1 rounded-md px-1 text-left hover:bg-neutral-800 disabled:opacity-50"
              aria-label={ui('Try') + ' '+name} title={name+' · '+row.asset.name+' · '+range+' · '+(text||ui('Prompt unavailable'))}
              aria-pressed={compare==='B'&&(mode==='Both'?picture&&sound:mode==='Picture only'?picture:sound)}
              disabled={!available} onClick={()=>choose(value as TakePick)}>
              <b className="shrink-0 font-mono text-[11px] text-white">T{row.number}</b>
              <span className={'min-w-0 flex-1 truncate text-[11px] '+(mark(row.id)==='Reject'?'text-neutral-500 line-through':'')}>{row.asset.name}</span>
              {partial&&<span className="text-[10px] text-amber-300">{available}{ui('f')}</span>}
              {picture&&<b className="text-sky-300">V</b>}{sound&&<b className="text-amber-300">A</b>}
            </button>
            <button className={small+' w-7'} aria-expanded={details===row.id} title={ui('Source range and prompt')} aria-label={ui('Show details for') + ' '+name}
              onClick={()=>setDetails(details===row.id?undefined:row.id)}><ChevronDown size={13}/></button>
            {(['Favorite','Reject'] as const).map(m=><button type="button" key={m} className={small+' w-7'} aria-label={m+' '+name} title={m+' ' + ui('· keeps the media')}
              aria-pressed={mark(row.id)===m} onClick={()=>rate(row.id,m)}>{m==='Favorite'?<Star size={13} fill={mark(row.id)===m?'currentColor':'none'}/>:<EyeOff size={13}/>}</button>)}
            <button type="button" className={small+' w-7'} aria-label={ui('Open') + ' '+name+' ' + ui('in Shooting')} title={ui('Open in Shooting')} onClick={()=>open(row.id)}><Clapperboard size={13}/></button>
          </div>
          {details===row.id&&<div className="space-y-1 rounded-md bg-neutral-950 p-2 text-[11px]">
            <p className="break-all">{row.asset.name} · {range}</p>
            <p className={'whitespace-pre-wrap break-words '+(!text?'text-amber-300':'text-neutral-300')}>{text||ui('Prompt unavailable')}</p>
          </div>}
        </div>;
      })}
    </div>
    {error&&<p role="alert" className="text-xs text-amber-200">{ui(error)}</p>}
    <div className="grid shrink-0 grid-cols-2 gap-2">
      <button className={btn} aria-label={ui('Cancel audition')} onClick={close}>{ui('Cancel')}</button>
      <button className={btn+' border-teal-400/70 bg-teal-800 text-white'} disabled={compare!=='B'||JSON.stringify(active)===JSON.stringify(original)} onClick={apply}>{ui('Apply B')}</button>
    </div>
  </aside>;
}

export function StackDialog({sequence:q,ids,assets,apply,close,restore}:{
 sequence:ProductionSequence;ids:string[];assets:ProductionAsset[];apply:(timing:Timing|'Original'|'Keep')=>void;close:()=>void;restore?:SequenceClip;
}){
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const el=dialog.current!;el.showModal();return ()=>el.close();},[]);
  let group:ReturnType<typeof stackSelection>,message='';
  if(!restore)try{group=stackSelection(q,ids,assets);}catch(e){message=(e as Error).message;}
  const tc=(f:number)=>frameToTimecode(f,q.fps,q.dropFrame);
  const origin=restore?.stackOrigin;
  return <dialog ref={dialog} aria-label={origin?ui('Unstack Takes'):ui('Stack selected clips')} onCancel={e=>{e.preventDefault();close();}}
    className="m-auto w-[440px] max-w-[90vw] space-y-4 rounded-2xl border border-neutral-700 bg-neutral-900 p-5 text-sm text-neutral-300 backdrop:bg-black/65">
    <h3 className="font-semibold text-white">{origin?ui('Restore parked tracks'):ui('Stack selected clips as Takes')}</h3>
    {message?<p role="alert" className="text-amber-300">{ui(message)}</p>:origin?<div className="space-y-2">
      <p>{ui('Restore track positions, trim, disabled state and settings. Choosing originals also restores the original base clip.')}</p>
      {origin.layers.map(l=><p key={l.takeId}>{assets.find(a=>a.id===l.clip.assetId)?.name} · {tc(secondsToFrame(l.clip.offset,q.fps))} {l.clip.disabled?' ' + ui('· disabled'):''}</p>)}
      <button className={btn+' w-full'} onClick={()=>apply('Original')}>{ui('Restore originals')}</button>
      <button className={btn+' w-full'} onClick={()=>apply('Keep')}>{ui('Restore layers and keep current Comp')}</button>
    </div>:<div className="space-y-2">
      <p className="font-mono text-teal-300">{ui('Overlap ·')} {tc(group.start)} – {tc(group.end)} · {group.end-group.start}{ui('f')}</p>
      {[group.base,...group.others].map(s=><p className="truncate" key={s.clip.id}>{s.track} · {assets.find(a=>a.id===s.clip.assetId)?.name} · {s.lo}–{s.lo+s.length-1}{ui('f')} {s.clip.disabled?' ' + ui('· disabled'):''}</p>)}
      <p className="text-xs leading-relaxed">{ui('Keep the timing, effects and mix of')} {group.base.track}{ui('. Park other layers as reversible Takes. Outside an alternate’s available range the current Comp stays in place.')}</p>
      <button className={btn+' w-full'} onClick={()=>apply('Overlap')}>{ui('Keep timeline overlap')}</button>
      {group.different&&<button className={btn+' w-full'} onClick={()=>apply('Align starts')}>{ui('Align starts to')} {group.base.track}</button>}
    </div>}
    <button className={btn+' w-full'} onClick={close}>{ui('Cancel')}</button>
  </dialog>;
}
