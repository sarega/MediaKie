import {ui} from '../i18n';
import React,{useLayoutEffect,useRef,useState,type ReactNode,type RefObject} from 'react';
import {createPortal} from 'react-dom';
import {ChevronLeft,ChevronRight} from 'lucide-react';

const arrowClass='flex h-8 w-6 shrink-0 items-center justify-center rounded-md border border-neutral-700 bg-neutral-950 text-neutral-300 hover:bg-neutral-800 hover:text-white disabled:opacity-30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-400';

/** Keep the first row one line, even when the workspace (not viewport) is narrow. */
export function TimelineToolbarScroll({children}:{children:ReactNode}){
  const frame=useRef<HTMLDivElement>(null);
  const viewport=useRef<HTMLDivElement>(null);
  const content=useRef<HTMLDivElement>(null);
  const [edges,setEdges]=useState({overflow:false,left:false,right:false});
  useLayoutEffect(()=>{
    const outer=frame.current,view=viewport.current,items=content.current;
    if(!outer||!view||!items)return;
    const measure=()=>{
      // Compare against the full available width, independent of arrow visibility.
      const overflow=items.scrollWidth>outer.clientWidth+1;
      const left=overflow&&view.scrollLeft>1;
      const right=overflow&&view.scrollLeft+view.clientWidth<view.scrollWidth-1;
      setEdges(old=>old.overflow===overflow&&old.left===left&&old.right===right?old:{overflow,left,right});
    };
    const observer=new ResizeObserver(measure);
    for(const node of [outer,view,items])observer.observe(node);
    view.addEventListener('scroll',measure,{passive:true});
    measure();
    return ()=>{observer.disconnect();view.removeEventListener('scroll',measure);};
  },[]);
  const step=(direction:number)=>{
    const view=viewport.current;
    if(view)view.scrollBy({left:direction*Math.max(80,Math.round(view.clientWidth*.65)),behavior:'smooth'});
  };
  return <div ref={frame} className="flex h-10 min-w-0 flex-1 items-center gap-1" data-testid="timeline-tools">
    {edges.overflow&&<button type="button" className={arrowClass} aria-label={ui('Scroll timeline tools left')} title={ui('Scroll timeline tools left')} disabled={!edges.left} onClick={()=>step(-1)}><ChevronLeft size={15}/></button>}
    <div ref={viewport} role="group" aria-label={ui('Timeline tools')} data-testid="timeline-tools-scroll"
      className="h-10 min-w-0 flex-1 overflow-x-auto overflow-y-hidden overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <div ref={content} className="flex h-10 w-max flex-nowrap items-center gap-1 whitespace-nowrap [&>*]:shrink-0">{children}</div>
    </div>
    {edges.overflow&&<button type="button" className={arrowClass} aria-label={ui('Scroll timeline tools right')} title={ui('Scroll timeline tools right')} disabled={!edges.right} onClick={()=>step(1)}><ChevronRight size={15}/></button>}
  </div>;
}

/** A popup from a scrollable toolbar must escape its clipping viewport. */
export function TimelineToolbarPopover({anchor,onClose,children,label=ui('Insert ripple gap at playhead'),testId='insert-gap-popover'}:{
  anchor:RefObject<HTMLButtonElement|null>;onClose:()=>void;children:ReactNode;label?:string;testId?:string;
}){
  const popup=useRef<HTMLDivElement>(null);
  const close=useRef(onClose);
  close.current=onClose;
  useLayoutEffect(()=>{
    const button=anchor.current,panel=popup.current;
    if(!button||!panel)return;
    const place=()=>{
      const rect=button.getBoundingClientRect();
      const viewport=button.closest('[data-testid="timeline-tools-scroll"]')?.getBoundingClientRect();
      if(!button.isConnected||!rect.width||!rect.height||
        (viewport&&(rect.right<=viewport.left||rect.left>=viewport.right))){close.current();return;}
      const margin=8,gap=6,w=panel.offsetWidth,h=panel.offsetHeight;
      const below=window.innerHeight-rect.bottom-margin,above=rect.top-margin;
      const y=below>=h+gap||below>=above?rect.bottom+gap:rect.top-gap-h;
      panel.style.left=Math.max(margin,Math.min(rect.left,window.innerWidth-w-margin))+'px';
      panel.style.top=Math.max(margin,Math.min(y,window.innerHeight-h-margin))+'px';
      panel.style.visibility='visible';
    };
    const outside=(e:PointerEvent)=>{if(!panel.contains(e.target as Node)&&!button.contains(e.target as Node))close.current();};
    const escape=(e:KeyboardEvent)=>{
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close.current();button.focus({preventScroll:true});}
    };
    const observer=new ResizeObserver(place);
    observer.observe(panel);observer.observe(button);
    const toolbar=button.closest('[data-testid="timeline-tools"]');
    if(toolbar)observer.observe(toolbar);
    window.addEventListener('resize',place);
    window.addEventListener('scroll',place,true);
    document.addEventListener('pointerdown',outside,true);
    document.addEventListener('keydown',escape,true);
    place();
    return ()=>{observer.disconnect();window.removeEventListener('resize',place);window.removeEventListener('scroll',place,true);document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',escape,true);};
  },[anchor]);
  return createPortal(<div ref={popup} data-testid={testId} data-monitor-popup="" role="dialog" aria-label={label}
    style={{visibility:'hidden'}}
    className="fixed z-[90] w-64 max-w-[calc(100vw-16px)] max-h-[calc(100vh-16px)] overflow-y-auto space-y-2.5 rounded-xl border border-neutral-700 bg-neutral-950 p-3 text-xs shadow-2xl">{children}</div>,document.body);
}
