import {ui} from '../i18n';
import React,{useRef} from 'react';
type Props={ 'aria-controls'?:string; label:string;orientation:'vertical'|'horizontal';value:number;min:number;max:number;onChange:(value:number)=>void;onReset:()=>void;direction?:1|-1};
export function EditorPanelDivider({label,orientation,value,min,max,onChange,onReset,direction=1,...attributes}:Props){
 const drag=useRef<{pointer:number;start:number;value:number}|null>(null);
 const vertical=orientation==='vertical';
 const coordinate=(e:React.PointerEvent)=>vertical?e.clientX:e.clientY;
 const update=(next:number)=>onChange(Math.max(min,Math.min(max,next)));
 return <div {...attributes} role="separator" aria-label={label} aria-orientation={orientation} aria-valuemin={Math.round(min)} aria-valuemax={Math.round(max)} aria-valuenow={Math.round(value)} aria-valuetext={Math.round(value)+' ' + ui('pixels')} tabIndex={0}
  title={label+' ' + ui('· Drag or use arrow keys · Double-click to reset')}
  className={`group relative z-10 flex shrink-0 touch-none select-none items-center justify-center rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-400 ${vertical?'w-2 cursor-col-resize':'h-2 w-full cursor-row-resize'} hover:bg-violet-500/25`}
  onPointerDown={e=>{if(e.button!==0)return;e.preventDefault();e.currentTarget.focus({preventScroll:true});e.currentTarget.setPointerCapture(e.pointerId);drag.current={pointer:e.pointerId,start:coordinate(e),value};}}
  onPointerMove={e=>{const d=drag.current;if(d?.pointer===e.pointerId&&e.currentTarget.hasPointerCapture(e.pointerId))update(d.value+(coordinate(e)-d.start)*direction);}}
  onPointerUp={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);drag.current=null;}}
  onLostPointerCapture={()=>{drag.current=null;}}
  onDoubleClick={onReset}
  onKeyDown={e=>{
    const negative=vertical?'ArrowLeft':'ArrowUp',positive=vertical?'ArrowRight':'ArrowDown';
    if(e.key!==negative&&e.key!==positive&&e.key!=='Home'&&e.key!=='End')return;
    e.preventDefault();e.stopPropagation();
    update(e.key==='Home'?min:e.key==='End'?max:value+(e.key===positive?1:-1)*direction*(e.shiftKey?48:16));
  }}>
  <span aria-hidden className={`rounded-full bg-neutral-600 group-hover:bg-violet-400 group-focus-visible:bg-violet-400 ${vertical?'h-10 w-0.5':'h-0.5 w-12'}`}/>
 </div>;
}
