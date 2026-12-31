import React,{useLayoutEffect,useRef,useState} from 'react';
import {ChevronDown,MoveVertical} from 'lucide-react';
import {ui} from '../i18n';

const levels={
  editing:[28,40,52,64,80,96,120,144,176,208],
  shooting:[44,56,72,96,120,144],
};
type Mode=keyof typeof levels;
const storageKey=(mode:Mode)=>'studio.timeline.height.'+mode;
function initial(mode:Mode,base:number){
  try{
    const n=Number(localStorage.getItem(storageKey(mode)));
    if(levels[mode].includes(n))return n;
  }catch{/* Session-only layout. */}
  return base;
}

export function useTrackHeight(shooting:boolean,hint:string){
  const [height,setHeight]=useState(()=>({editing:initial('editing',64),shooting:initial('shooting',44)}));
  const mode=shooting?'shooting':'editing';
  const sizes=levels[mode];
  const size=height[mode];
  const column=useRef<HTMLDivElement>(null);
  const anchor=useRef<{row:HTMLElement;top:number}|null>(null);
  const area=()=>column.current?.closest<HTMLElement>('[data-testid="timeline-track-viewport"]');
  const rows=()=>Array.from<HTMLElement>(column.current?.querySelectorAll<HTMLElement>('[data-row-height="'+mode+'"]')??[]);
  function change(n:number,y?:number){
    if(n===size||!sizes.includes(n))return;
    const viewport=area();
    if(viewport){
      const top=viewport.getBoundingClientRect().top;
      const row=rows().find(el=>el.getBoundingClientRect().bottom>(y??top));
      if(row)anchor.current={row,top:row.getBoundingClientRect().top};
    }
    setHeight(v=>({...v,[mode]:n}));
    try{localStorage.setItem(storageKey(mode),String(n));}catch{/* Session-only layout. */}
  }
  const step=(d:number,y?:number)=>change(sizes[sizes.indexOf(size)+d],y);
  function fit(){
    const viewport=area(),resizable=rows();
    if(!viewport||!resizable.length)return;
    // Measure the actual stack so titles, mixer, take and folded rows keep
    // their own height. In Shooting, fit just the reference board.
    const last=shooting?Array.from<HTMLElement>(column.current!.querySelectorAll('[data-row-height="shooting"],[data-row-height="folded"]')).at(-1)!:
      column.current!.lastElementChild!;
    const used=last.getBoundingClientRect().bottom-column.current!.getBoundingClientRect().top;
    const room=viewport.clientHeight-used+resizable.length*size;
    change([...sizes].reverse().find(h=>h*resizable.length<=room)??sizes[0]);
    anchor.current=null;
    viewport.scrollTop=0;
  }
  useLayoutEffect(()=>{
    const view=area(),pin=anchor.current;
    if(pin&&view&&pin.row.isConnected)view.scrollTop+=pin.row.getBoundingClientRect().top-pin.top;
    anchor.current=null;
  },[height]);
  // Keep Option+wheel over clips dedicated to horizontal zoom.
  const wheel=useRef({step,delta:0,at:0});
  wheel.current.step=step;
  useLayoutEffect(()=>{
    const el=column.current;
    if(!el)return;
    function resize(event:WheelEvent){
      if(!event.altKey||event.ctrlKey||!event.deltaY||Math.abs(event.deltaY)<Math.abs(event.deltaX))return;
      event.preventDefault();
      const w=wheel.current;
      if(event.timeStamp-w.at>200||w.delta*event.deltaY<0)w.delta=0;
      w.at=event.timeStamp;
      w.delta+=event.deltaY*(event.deltaMode?32:1);
      if(Math.abs(w.delta)>=32){
        w.step(w.delta<0?1:-1,event.clientY);
        w.delta=0;
      }
    }
    el.addEventListener('wheel',resize,{passive:false});
    return ()=>el.removeEventListener('wheel',resize);
  },[]);
  const labels:Record<number,string>=shooting?
    {44:ui('Compact'),56:ui('Standard'),72:ui('Tall'),96:ui('Extra tall')}:
    {28:ui('Overview'),40:ui('Compact'),64:ui('Standard'),96:ui('Tall'),144:ui('Extra tall')};
  const control=<label className="ed-height-control" title={hint}>
    <MoveVertical size={14} aria-hidden/><span aria-hidden>{size}</span><ChevronDown size={12} aria-hidden/>
    <select aria-label={ui('Track height')} title={hint} value={size}
      onChange={e=>{
        if(e.target.value==='fit')fit();else change(Number(e.target.value));
        e.currentTarget.blur();
      }}>
      {sizes.map(n=><option key={n} value={n}>{n}{labels[n]?' · '+labels[n]:' px'}</option>)}
      <option value="fit">{ui('Fit tracks')}</option>
    </select>
  </label>;
  return {column,step,control,laneHeight:height.editing,referenceHeight:height.shooting};
}
