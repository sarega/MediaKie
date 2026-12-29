import {ui} from '../i18n';
import React,{useRef,useState} from 'react';
import {centeredSliderPosition,centeredSliderValue,normalizeClipParameter,type ClipParameterRange} from '../models/clipControls';

type Props={
 controls?:React.ReactNode;onPreview?:(value:number|null)=>void;key?:string;label:string;value:number;range:ClipParameterRange;disabled?:boolean;onCommit:(value:number)=>boolean;
 displayScale?:number;centerNormal?:boolean;unit:string;detail?:(value:number)=>string;
};
export function ClipValueSlider({controls,onPreview,label,value,range,disabled,onCommit,displayScale=1,centerNormal=false,unit,detail}:Props){
 const [draft,setDraft]=useState<number|null>(null);
 const [text,setText]=useState<string|null>(null);
 const pointer=useRef<number|null>(null);
 const cancelText=useRef(false);
 const shown=draft??value;
 const display=(n:number)=>Number((n*displayScale).toFixed(4));
 const fromSlider=(n:number)=>centerNormal?centeredSliderValue(n,range):normalizeClipParameter(n,range);
 const sliderPosition=centerNormal?centeredSliderPosition(shown,range):shown;
 const commit=(next:number)=>{
   const safe=normalizeClipParameter(next,range);
   onPreview?.(null);setDraft(null);setText(null);
   if(!disabled&&safe!==value)onCommit(safe);
 };
 const finishPointer=(event:React.PointerEvent<HTMLInputElement>)=>{
   if(pointer.current!==event.pointerId)return;
   pointer.current=null;
   commit(fromSlider(Number(event.currentTarget.value)));
 };
 const isSpeed = label.toLowerCase().includes('speed');
 const testId = label==='Clip scale'?'clip-scale-control':label === 'Clip speed' ? 'clip-speed-control' : isSpeed ? 'audio-speed-control' : 'clip-volume-control';
 return <div className="space-y-1 text-xs" data-testid={testId}>
   <div className="flex flex-wrap items-center justify-between gap-1">
     <span className="inline-flex items-center gap-1 font-medium text-neutral-200">{controls}{label==='Clip scale'?ui('Scale'):isSpeed ? ui('Speed') : ui('Volume')}</span>
     <div className="flex items-center gap-1">
       <input type="number" aria-label={label+' ' + ui('value')} min={display(range.min)} max={display(range.max)} step={display(range.step)} disabled={disabled}
         className="w-[4.25rem] min-w-0 rounded border border-neutral-700 bg-neutral-950 px-1.5 py-1 text-right tabular-nums"
         value={text??display(shown)}
         onFocus={()=>{cancelText.current=false;setText(String(display(shown)));}}
         onChange={e=>{setText(e.target.value);const next=Number(e.target.value)/displayScale;if(e.target.value.trim()&&Number.isFinite(next)){
           const safe=normalizeClipParameter(next,range);setDraft(safe);
           if(label==='Clip scale'&&next>=range.min&&next<=range.max)onPreview?.(safe);
         }}}
         onBlur={e=>{if(cancelText.current||!e.target.value.trim()||!Number.isFinite(Number(e.target.value))){if(label==='Clip scale')onPreview?.(null);setDraft(null);setText(null);}else commit(Number(e.target.value)/displayScale);cancelText.current=false;}}
         onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur();}else if(e.key==='Escape'){e.preventDefault();cancelText.current=true;e.currentTarget.blur();}}}/>
       <span className="text-neutral-400">{unit}</span>
       <button type="button" className="rounded border border-neutral-700 px-1.5 py-1 text-xs text-neutral-300 hover:bg-neutral-800 disabled:opacity-40" title={ui('Reset') + ' '+label.toLowerCase()+' ' + ui('to normal')} aria-label={ui('Reset') + ' '+label.toLowerCase()} disabled={disabled||shown===range.normal} onClick={()=>commit(range.normal)}>{display(range.normal)}{unit}</button>
     </div>
   </div>
   <input type="range" aria-label={label} aria-valuetext={display(shown)+unit} min={centerNormal?0:range.min} max={centerNormal?100:range.max} step={centerNormal?0.01:range.step} value={sliderPosition} disabled={disabled}
     className="block h-5 w-full cursor-pointer accent-violet-500 disabled:cursor-not-allowed"
     onPointerDown={e=>{if(e.button!==0)return;pointer.current=e.pointerId;setText(null);setDraft(value);e.currentTarget.setPointerCapture(e.pointerId);}}
     onChange={e=>{const next=fromSlider(Number(e.target.value));if(pointer.current!==null){setDraft(next);onPreview?.(next);}else commit(next);}}
     onPointerUp={finishPointer}
     onLostPointerCapture={finishPointer}
     onPointerCancel={e=>{if(pointer.current===e.pointerId){pointer.current=null;onPreview?.(null);setDraft(null);}}}
     onBlur={e=>{if(pointer.current!==null){pointer.current=null;commit(fromSlider(Number(e.currentTarget.value)));}}}
     onKeyDown={e=>{
       if(!centerNormal||e.ctrlKey||e.metaKey||e.altKey)return;
       const step=range.step*(e.shiftKey?10:1);
       let next:number|undefined;
       switch(e.key){
         case 'ArrowLeft':case 'ArrowDown':next=shown-step;break;
         case 'ArrowRight':case 'ArrowUp':next=shown+step;break;
         case 'PageDown':next=shown-range.step*10;break;
         case 'PageUp':next=shown+range.step*10;break;
         case 'Home':next=range.min;break;
         case 'End':next=range.max;break;
       }
       if(next!==undefined){e.preventDefault();commit(next);}
     }}/>
   {centerNormal?<div className="grid grid-cols-3 items-start text-[10px] tabular-nums text-neutral-400">
     <span>{display(range.min)}{unit} {ui('Slow')}</span>
     <span className="text-center text-violet-200"><span aria-hidden className="mx-auto mb-0.5 block h-1 w-px bg-violet-400"/>{display(range.normal)}{unit}</span>
     <span className="text-right">{ui('Fast')} {display(range.max)}{unit}</span>
   </div>:<div className="flex justify-between text-[10px] tabular-nums text-neutral-400"><span>{display(range.min)}{unit}</span><span>{display(range.max)}{unit}</span></div>}
   {detail&&<p className="text-xs text-neutral-400">{detail(shown)}</p>}
 </div>;
}
