import {ui} from '../i18n';
import React,{useRef,useState} from 'react';
import type {SequenceAudio} from '../models/assets';
import {clipFadeRange} from '../models/clipControls';

type Edge='fadeIn'|'fadeOut';
function audioTimelineSpan(clip:SequenceAudio){
  const speed=Number.isFinite(clip.speed)&&clip.speed!>0?clip.speed!:1;
  return Math.max(0.01,(clip.end-clip.start)/speed);
}
export function audioFadeLimit(clip:SequenceAudio){
  return Math.min(clipFadeRange.max,Math.floor(audioTimelineSpan(clip)*1000+1e-6)/1000);
}

export function AudioFades({clip,left,width,selected,apply}:{clip:SequenceAudio;left:number;width:number;selected:boolean;apply:(changes:Partial<SequenceAudio>)=>void}){
  const drag=useRef<{edge:Edge;x:number;initial:number;value:number}|null>(null);
  const [draft,setDraft]=useState<{edge:Edge;value:number}|null>(null);
  const span=audioTimelineSpan(clip);
  const max=audioFadeLimit(clip);
  const clamp=(v:number)=>Math.min(max,Math.max(0,Math.round(v*1000)/1000));
  const value=(edge:Edge)=>draft?.edge===edge?draft.value:Math.min(span,clip[edge]??0);
  const incoming=value('fadeIn')*width/span,outgoing=value('fadeOut')*width/span;
  const reset=()=>{drag.current=null;setDraft(null);};
  return <div className="ed-audio-fades pointer-events-none absolute inset-y-2" style={{left,width}}>
    {(incoming>0||outgoing>0)&&<svg aria-hidden className="absolute inset-0 h-full w-full" viewBox={`0 0 ${width} 48`} preserveAspectRatio="none">
      {[incoming>0&&`M0 47 L${incoming} 1 H0`,outgoing>0&&`M${width} 47 L${width-outgoing} 1 H${width}`].map((path,i)=>path&&
        <path key={i} d={path} fill="#061322aa" stroke="#99f6e4" strokeWidth="1.5"/>)}
    </svg>}
    {selected&&!clip.locked&&width>=32&&(['fadeIn','fadeOut'] as const).map(edge=>{
      const start=edge==='fadeIn',direction=start?1:-1;
      const name=start?'Audio fade in':'Audio fade out';
      const pos=Math.max(8,Math.min(width-8,start?incoming:width-outgoing));
      return <button key={edge} type="button" role="slider" aria-label={name} aria-valuemin={0} aria-valuemax={max}
        aria-valuenow={value(edge)} aria-valuetext={value(edge).toFixed(3)+' ' + ui('s')}
        title={name+' · '+value(edge).toFixed(3)+' ' + ui('s · Double-click to reset')}
        className="pointer-events-auto absolute z-[24] flex h-5 w-5 touch-none cursor-ew-resize items-center justify-center rounded-full focus-visible:ring-2 focus-visible:ring-white"
        style={{left:pos-10,top:!start&&Math.abs(width-incoming-outgoing)<20?12:-8}}
        onPointerDown={e=>{
          if(e.button!==0)return;
          e.stopPropagation();e.currentTarget.setPointerCapture(e.pointerId);
          drag.current={edge,x:e.clientX,initial:value(edge),value:value(edge)};
        }}
        onPointerMove={e=>{
          const d=drag.current;
          if(!d||d.edge!==edge||!e.currentTarget.hasPointerCapture(e.pointerId))return;
          d.value=clamp(d.initial+direction*(e.clientX-d.x)*span/width);
          setDraft({edge,value:d.value});
        }}
        onPointerUp={()=>{const d=drag.current;if(d&&d.value!==d.initial)apply({[edge]:d.value});reset();}}
        onPointerCancel={reset} onLostPointerCapture={reset}
        onDoubleClick={()=>apply({[edge]:0})}
        onKeyDown={e=>{
          if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
          e.preventDefault();e.stopPropagation();
          apply({[edge]:e.key==='Home'?0:e.key==='End'?max:clamp(value(edge)+(e.key==='ArrowRight'?1:-1)*direction*(e.shiftKey ? 0.1 : 0.01))});
        }}>
        <span className="h-3 w-3 rounded-full border border-teal-950 bg-teal-200 shadow"/>
        {draft?.edge===edge&&<span className="absolute top-5 rounded bg-neutral-950 px-1 text-xs text-teal-100">{draft.value.toFixed(3)}{ui('s')}</span>}
      </button>;
    })}
  </div>;
}
