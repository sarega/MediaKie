import {ui} from '../i18n';
import React,{useEffect,useRef,useState} from 'react';
import {allMarkers,curveHandles,editLane,ease,lanes,laneBounds,laneNames,points,presets,valueAt,writeKey,type Bezier,type Curve,type Lane,type Point} from '../models/automation';
import {clipDuration} from '../models/sequence';
import type {SequenceClip} from '../models/assets';

export type KeySelection={id:string;lane:Lane;time:number};
export type KeyCopy={lane:Lane;point:Point};
type Shared={clip:SequenceClip;fps:number;apply:(updates:Partial<SequenceClip>)=>void};
const btn='min-h-9 rounded-lg border border-neutral-700 bg-neutral-900 px-2.5 text-xs hover:bg-neutral-800 aria-pressed:border-amber-300 aria-pressed:bg-amber-500/20 aria-pressed:text-amber-100 disabled:opacity-40';
function CurveGraph({curve,change}:{curve:Curve;change:(v:Bezier)=>void}){
  const [draft,setDraft]=useState<Bezier>();
  const svg=useRef<SVGSVGElement>(null);
  const v=draft??curveHandles(curve);
  const path=Array.from({length:101},(_,i)=> (i?'L':'M')+(15+2.8*i)+' '+(152-140*ease(draft??curve,i/100))).join(' ');
  function update(i:number,n:number){
    const a=v.slice() as Bezier;
    const min=i>=2?v[i-2]:0,max=i<2?v[i+2]:1;
    a[i]=Math.min(max,Math.max(min,n));
    return a;
  }
  function drag(e:React.PointerEvent<SVGCircleElement>,i:number){
    if(!e.currentTarget.hasPointerCapture(e.pointerId))return;
    const rect=svg.current!.getBoundingClientRect();
    const x=((e.clientX-rect.left)/rect.width*310-15)/280,y=(152-(e.clientY-rect.top)/rect.height*164)/140;
    const a=update(i,x);
    a[i+1]=update(i+1,y)[i+1];
    setDraft(a);
  }
  return <div>
    <svg ref={svg} viewBox="0 0 310 164" preserveAspectRatio="none" className="h-44 w-full rounded-lg bg-neutral-900" aria-label={ui('Curve graph')}>
      {[0,.25,.5,.75,1].map(p=><path key={p} d={'M15 '+(12+p*140)+' h280 M'+(15+p*280)+' 12 v140'} stroke="#353535"/>)}
      <path d={path} fill="none" stroke="#fbbf24" strokeWidth={2}/>
      {(Array.isArray(curve)||draft)&&[0,2].map(i=>{
        const x=15+280*v[i],y=152-140*v[i+1];
        return <g key={i}><line x1={i?295:15} y1={i?12:152} x2={x} y2={y} stroke="#2dd4bf"/>
          <circle cx={x} cy={y} r={7} stroke="#053f38" fill="#5eead4" className="cursor-grab touch-none"
            onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)} onPointerMove={e=>drag(e,i)}
            onPointerUp={()=>{if(draft)change(draft);setDraft(undefined);}} onPointerCancel={()=>setDraft(undefined)}/>
        </g>;
      })}
    </svg>
    {Array.isArray(curve)&&<div className="mt-2 grid grid-cols-4 gap-2">{['X1','Y1','X2','Y2'].map((label,i)=>
      <label key={label} className="text-xs text-neutral-400">{label}<input aria-label={ui('Bézier') + ' '+label} type="number" min={0} max={1} step={.01}
        value={Number(v[i].toFixed(4))} className={btn+' block w-full text-white'} onChange={e=>change(update(i,Number(e.target.value)))}/></label>)}</div>}
  </div>;
}
export function KeyframeEditor({clip,fps,selection,audio,copy,clipboard,apply,close}:Shared&{
  selection:KeySelection;audio:boolean;copy:(v:KeyCopy)=>void;clipboard?:KeyCopy;close:()=>void;
}){
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const el=dialog.current!;el.showModal();return ()=>el.close();},[]);
  const [lane,setLane]=useState(selection.lane);
  const [cursor,setCursor]=useState(selection.time);
  const [patch,setPatch]=useState<Partial<SequenceClip>>({});
  const draft={...clip,...patch},keys=points(draft,lane);
  const selected=keys.find(p=>Math.abs(p.time-cursor)<=.5/fps);
  const next=selected&&keys[keys.indexOf(selected)+1];
  const curve=selected?.curve??'Linear';
  const max=Math.round(clipDuration(clip,fps)*fps)-1;
  const update=(value:Partial<SequenceClip>)=>setPatch({...patch,...value});
  const setCurve=(v:Curve)=>selected&&update(writeKey(draft,lane,{...selected,curve:v},fps,selected.time));
  const changeFrame=(n:number)=>setCursor(Math.max(0,Math.min(max,Math.round(n)))/fps);
  const frame=Math.round(cursor*fps);
  const valid=[draft.keyframes,...lanes.map(k=>points(draft,k))].every(a=>!a||a.length<=100);
  const blocked=['scale','x','y'].includes(lane)&&clip.motion&&clip.motion!=='none'&&!clip.keyframes?.length;
  return <dialog ref={dialog} aria-modal="true" aria-label={ui('Keyframe curves')} onCancel={close}
    className="m-auto max-h-[92vh] w-[29rem] max-w-[94vw] space-y-3 overflow-auto rounded-2xl border border-neutral-700 bg-neutral-950 p-4 text-xs text-neutral-200 shadow-2xl backdrop:bg-black/45">
    <div className="flex items-center justify-between"><h3 className="text-sm font-semibold">{ui('Keyframes')}</h3>
      <select className={btn} aria-label={ui('Automation lane')} value={lane} onChange={e=>setLane(e.target.value as Lane)}>
        {lanes.filter(k=>!audio||k==='volume'||k==='audioPan').map(k=><option key={k} value={k}>{ui(laneNames[k])} · {points(draft,k).length}</option>)}
      </select>
    </div>
    <div className="flex items-center gap-2">
      <label className="flex items-center gap-1">{ui('Frame')} <input aria-label={ui('Keyframe cursor')} type="number" min={0} max={max} className={btn+' w-20'} value={frame} onChange={e=>changeFrame(Number(e.target.value))}/></label>
      <input type="range" aria-label={ui('Curve timeline')} className="min-w-0 flex-1 accent-amber-400" min={0} max={max} value={frame} onChange={e=>changeFrame(Number(e.target.value))}/>
      <span>{Number(valueAt(draft,lane,cursor).toFixed(3))}</span>
    </div>
    {keys.length>0&&<div className="flex gap-1 overflow-x-auto">{keys.map(p=>
      <button key={p.time} className={btn+' shrink-0'} aria-pressed={selected===p} onClick={()=>setCursor(p.time)}>◆ {Math.round(p.time*fps)}{ui('f')}</button>)}</div>}
    <div className="flex gap-2">
      <button className={btn} disabled={!!blocked} onClick={()=>update(editLane(draft,lane,cursor,fps,'toggle'))}>{selected?ui('Delete key'):ui('Add key')}</button>
      <button className={btn} disabled={!selected} onClick={()=>copy({lane,point:selected})}>{ui('Copy key')}</button>
      <button className={btn} disabled={!!blocked||clipboard?.lane!==lane} onClick={()=>update(writeKey(draft,lane,{...clipboard.point,time:cursor},fps))}>{ui('Paste key')}</button>
    </div>
    {selected&&<label className="flex items-center gap-2">{ui('Key value')}
      <input className={btn+' w-24'} type="number" aria-label={ui('Key value')} min={laneBounds[lane][0]} max={laneBounds[lane][1]} step="any"
        value={Number(selected.value.toFixed(5))} onChange={e=>update(writeKey(draft,lane,{...selected,value:Math.max(laneBounds[lane][0],Math.min(laneBounds[lane][1],Number(e.target.value)))},fps,selected.time))}/>
      <span className="text-neutral-400">{lane==='scale'?'1 = 100%':lane==='rotation'?ui('degrees'):lane==='volume'||lane==='opacity'?'1 = 100%':'%'}</span>
    </label>}
    {next?<><p className="text-neutral-400">{ui('Outgoing curve ·')} {frame}{ui('f →')} {Math.round(next.time*fps)}{ui('f')}</p>
      <div className="flex flex-wrap gap-1">{presets.map(p=><button key={p} className={btn} aria-pressed={curve===p} onClick={()=>setCurve(p)}>{ui(p)}</button>)}
        <button className={btn} aria-pressed={Array.isArray(curve)} onClick={()=>setCurve(Array.isArray(curve)?curve:[.28,.08,.62,.92])}>{ui('Custom Bézier')}</button></div>
      <CurveGraph curve={curve} change={setCurve}/></>:<p className="text-neutral-400">{blocked?ui('Set Camera motion to None first.'):ui('Choose a key with a following key to edit the curve.')}</p>}
    <p className="text-neutral-400">{ui('Moving or pasting onto a key replaces it on this lane.')} {valid?'':ui('Key limit reached.')}</p>
    <footer className="flex justify-end gap-2"><button className={btn} onClick={close}>{ui('Cancel')}</button>
      <button className={btn+' bg-teal-800'} disabled={!valid} onClick={()=>{apply(patch);close();}}>{ui('Apply keyframes')}</button></footer>
  </dialog>;
}

export function KeyMarkers({clip,fps,offset,zoom,locked,focus,seek,open,apply}:Shared&{
  offset:number;zoom:number;locked:boolean;focus?:Lane;seek:(t:number)=>void;open:(selection:KeySelection)=>void;
}){
  const suppressClick=useRef(false);
  const [drag,setDrag]=useState<{from:number;to:number;x:number}>();
  const duration=clipDuration(clip,fps);
  const eventsAt=(t:number)=>lanes.filter(l=>points(clip,l).some(k=>Math.abs(k.time-t)<1e-7));
  return <>{allMarkers(clip).filter(t=>t<duration-1e-6).map(t=>{
    const group=eventsAt(t);
    const targets=focus&&group.includes(focus)?[focus]:group;
    const current=drag?.from===t?drag.to:t;
    const name=targets.map(l=>ui(laneNames[l])).join(' + ')+' · '+Math.round(current*fps)+'f';
    const edit=()=>open({id:clip.id,lane:targets[0],time:t});
    return <button key={t} type="button" data-testid="clip-keyframe-dot" aria-label={ui('Keyframe') + ' '+name}
      title={name+' ' + ui('· Drag to move, right-click to edit')} className="absolute bottom-0 z-[17] grid h-6 w-6 touch-none place-items-center rounded text-sm text-amber-300 drop-shadow hover:bg-black/70"
      style={{left:(offset+current)*zoom-12,cursor:locked?'pointer':'ew-resize'}}
      onPointerDown={e=>{e.stopPropagation();suppressClick.current=false;if(locked||e.button!==0)return;e.currentTarget.setPointerCapture(e.pointerId);setDrag({from:t,to:t,x:e.clientX});}}
      onPointerMove={e=>{if(drag?.from===t)setDrag({...drag,to:Math.max(0,Math.min(Math.round(duration*fps)-1,Math.round((t+(e.clientX-drag.x)/zoom)*fps)))/fps});}}
      onPointerCancel={()=>setDrag(undefined)}
      onPointerUp={e=>{
        if(drag?.from!==t||locked)return;
        e.stopPropagation();setDrag(undefined);
        if(drag.to===t)return;suppressClick.current=true;
        const patch:Partial<SequenceClip>={};
        for(const l of targets){
          const point=points(clip,l).find(k=>Math.abs(k.time-t)<1e-7)!;
          Object.assign(patch,writeKey({...clip,...patch},l,{...point,time:drag.to},fps,t));
        }
        apply(patch);seek(offset+drag.to);
      }}
      onContextMenu={e=>{e.preventDefault();e.stopPropagation();if(!locked)edit();}}
      onKeyDown={e=>{if(e.key==='Enter'&&!locked){e.preventDefault();edit();}}}
      onClick={e=>{e.stopPropagation();if(!e.detail||!suppressClick.current)seek(offset+t);suppressClick.current=false;}}>◆
    </button>;
  })}</>;
}

export function GeometryControls({clip,time,diamond,change,locked,overlay}:{
  clip:SequenceClip;time:number;diamond:(c:SequenceClip,l:Lane)=>React.ReactNode;change:(l:import('../models/automation').ExtraLane,v:number)=>void;locked:boolean;overlay:boolean;
}){
  function input(l:import('../models/automation').ExtraLane){
    const factor=l==='opacity'?100:1;
    const [lo,hi]=laneBounds[l],n=valueAt(clip,l,time),label=ui(laneNames[l]),step=l==='rotation'?.5:.1;
    const update=(raw:string)=>{const v=Number(raw)/factor;if(Number.isFinite(v))change(l,Math.min(hi,Math.max(lo,v)));};
    return <div className="min-w-0" key={l}>
      <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-neutral-300">
        <span>{label} {l==='rotation'?'°':'%'}</span>
        <div className="flex items-center gap-1">{diamond(clip,l)}
          <input aria-label={label+' ' + ui('value')} type="number" min={lo*factor} max={hi*factor} value={Number((n*factor).toFixed(2))} step={step}
            disabled={locked} onChange={e=>update(e.target.value)} className="h-8 w-16 rounded border border-neutral-700 bg-neutral-950 px-1 font-mono text-xs"/>
        </div>
      </div>
      <input className="block h-6 w-full accent-teal-400" aria-label={l==='opacity'&&overlay?ui('Overlay opacity'):label+' ' + ui('slider')} type="range" disabled={locked}
        min={l==='rotation'?Math.min(-180,n):lo} max={l==='rotation'?Math.max(180,n):hi} step={step/factor} value={n} onChange={e=>change(l,Number(e.target.value))}/>
    </div>;
  }
  return <div className="space-y-1">{input('rotation')}{input('opacity')}
    <details className="rounded-lg border border-neutral-800 px-2 py-1 text-xs text-neutral-300">
      <summary className="cursor-pointer py-2">{ui('Anchor & Crop')}</summary>
      <p className="pb-1 text-[11px] text-neutral-400">{ui('Anchor 0, 0 is the canvas centre. Moves preserve this frame. Crop is measured from each edge before rotation.')}</p>
      {input('anchorX')}{input('anchorY')}{input('cropLeft')}{input('cropTop')}{input('cropRight')}{input('cropBottom')}
    </details>
  </div>;
}
