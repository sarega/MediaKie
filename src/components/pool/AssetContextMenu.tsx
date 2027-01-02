import React,{useLayoutEffect,useRef} from 'react';
import {createPortal} from 'react-dom';
import {Trash2} from 'lucide-react';
import {ui} from '../../i18n';
import {RevealInFinder} from '../RevealInFinder';

export type AssetMenuTarget={id:string;url:string;x:number;y:number;anchor:HTMLElement};
const item='flex w-full min-h-9 items-center gap-2.5 rounded-md px-3 text-left text-sm outline-none hover:bg-violet-700 hover:text-white focus-visible:bg-violet-700 focus-visible:text-white disabled:opacity-50';

// Render outside the scrolling grid, inside the current modal when applicable.
export function AssetContextMenu({target,projectId,name,close,remove,count,disabled}:{
  target:AssetMenuTarget;projectId:string;name:string;close:()=>void;remove?:()=>void;count:number;disabled:boolean;
}){
  const ref=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    const el=ref.current!;
    const {width,height}=el.getBoundingClientRect();
    el.style.left=Math.max(6,Math.min(target.x,window.innerWidth-width-6))+'px';
    el.style.top=Math.max(6,Math.min(target.y,window.innerHeight-height-6))+'px';
    const previous=document.activeElement as HTMLElement|null;
    (el.querySelector<HTMLButtonElement>('button:enabled')??el).focus({preventScroll:true});
    const outside=(e:Event)=>{if(!el.contains(e.target as Node))close();};
    const abort=new AbortController();
    const options={capture:true,signal:abort.signal};
    for(const type of ['pointerdown','contextmenu','focusin','scroll'])document.addEventListener(type,outside,options);
    // Capturing blur here also sees a button losing focus on WebKit mouse
    // down. Removing the menu before mouse up would discard the click.
    window.addEventListener('blur',close,{signal:abort.signal});
    window.addEventListener('resize',close,{signal:abort.signal});
    return ()=>{
      abort.abort();
      if(el.contains(document.activeElement)&&previous?.isConnected)previous.focus({preventScroll:true});
    };
  },[target,close]);
  return createPortal(<div ref={ref} role="menu" aria-label={name} tabIndex={-1} data-testid="asset-context-menu"
    className="fixed z-[1000] m-0 w-max min-w-48 rounded-xl border border-neutral-600 bg-neutral-900 p-1 text-neutral-100 shadow-2xl outline-none"
    onContextMenu={e=>e.preventDefault()} onKeyDown={e=>{
      e.stopPropagation();
      if(e.key==='Escape'||e.key==='Tab'){e.preventDefault();close();return;}
      if(['ArrowUp','ArrowDown','Home','End'].includes(e.key)){
        e.preventDefault();
        const buttons:HTMLButtonElement[]=Array.from(ref.current!.querySelectorAll<HTMLButtonElement>('button:enabled'));
        if(!buttons.length)return;
        const i=buttons.indexOf(document.activeElement as HTMLButtonElement);
        buttons[e.key==='Home'?0:e.key==='End'?buttons.length-1:(i+(e.key==='ArrowUp'?-1:1)+buttons.length)%buttons.length].focus();
      }
    }}>
    <RevealInFinder projectId={projectId} url={target.url} className={item} onChoose={close}/>
    {remove&&<button type="button" role="menuitem" className={item+' text-red-300'} disabled={disabled}
      onClick={()=>{close();remove();}}><Trash2 aria-hidden size={14}/>{ui('Delete')}{count>1&&' ('+count+')'}</button>}
  </div>,target.anchor.closest('dialog[open]')??document.body);
}
