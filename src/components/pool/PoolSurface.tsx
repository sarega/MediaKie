import React,{useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {ChevronDown,ChevronRight,Eye,Lock} from 'lucide-react';
import {ui} from '../../i18n';
import type {ProductionAsset} from '../../models/assets';
import {usageFields,type Usage,type PoolView} from '../../models/mediaPoolView';
import {MediaThumbnail} from '../MediaThumbnail';
import {ListCells,ListHeader,usePoolColumns,type SortView} from './PoolList';
import {poolButton,poolDrag} from './PoolBins';
import {normalizeLocalLibraryUrl} from '../RevealInFinder';
import {AssetContextMenu,type AssetMenuTarget} from './AssetContextMenu';

type Box={x:number;y:number;w:number;h:number};
type Row={y:number;start:number;end:number;header?:string};
type SelectionMode={shiftKey:boolean;metaKey:boolean;ctrlKey:boolean};
type Props<T extends ProductionAsset>={
  items:T[];view:PoolView;setView?:SortView;groups:Map<string,string>;selected:Set<string>;setSelected:(ids:string[])=>void;
  busy:boolean;open:(a:T)=>void;canChoose?:(a:T)=>boolean;location?:(a:T)=>string;usage?:(a:T)=>Usage|undefined;
  onDrag?:(ids:string[])=>void;onReorder?:(before:string)=>void;toggleOnClick?:boolean;
  shortcuts?:(key:string,ids:string[])=>void;active?:boolean;onFocus?:()=>void;
  projectId?:string;deleteAssets?:(assets:T[])=>void;assetKey?:(a:T)=>string;
  prefix?:string;badge?:(a:T)=>string;render?:(a:T)=>React.ReactNode;scope:string;sortKey:string;compact?:boolean;
};
const gap=10;
const header=40;
const enabled=()=>true;

// Coordinates are measured in the complete scrollable grid, including unmounted
// cards. Range, marquee, arrow navigation and Select All share the same order.
export function PoolSurface<T extends ProductionAsset>({items,view,setView,groups,selected,setSelected,busy,open,canChoose=enabled,location,usage,
    onDrag,onReorder,shortcuts,active=true,onFocus,render,scope,sortKey,compact=false,prefix,badge,toggleOnClick=false,projectId,deleteAssets,assetKey}:Props<T>){
  const root=useRef<HTMLDivElement>(null);
  const [menu,setMenu]=useState<AssetMenuTarget&{picked:T[];projectId:string}>();
  const closeMenu=React.useCallback(()=>setMenu(undefined),[]);
  const target=menu&&projectId===menu.projectId&&items.find(a=>a.id===menu.id&&a.url===menu.url);
  useEffect(()=>{if(menu&&!target)closeMenu();},[menu,target,closeMenu]);
  const showMenu=(a:T,anchor:HTMLElement,e:React.MouseEvent|KeyboardEvent)=>{
    if(!projectId||(!deleteAssets&&!normalizeLocalLibraryUrl(a.url)))return;
    e.preventDefault();e.stopPropagation();
    const box=anchor.getBoundingClientRect();
    const pointer='clientX' in e&&(e.clientX||e.clientY);
    // Freeze the group shown in the menu. Include offscreen rows, and count
    // a master only once when All projects shows it at several locations.
    const rows=selected.has(a.id)&&selected.size>1?items.filter(row=>selected.has(row.id)):[a];
    const picked=assetKey?[...new Map(rows.map(row=>[assetKey(row),row])).values()]:rows;
    setMenu({id:a.id,url:a.url,anchor,projectId,picked,x:pointer?e.clientX:box.left+12,y:pointer?e.clientY:box.top+12});
  };
  const anchor=useRef('');
  const cursor=useRef('');
  const [closed,collapse]=useState(new Set<string>());
  const [box,draw]=useState<Box|null>(null);
  const [viewport,resize]=useState({width:800,height:520,top:0});
  const layout=usePoolColumns(view.list,view.listSize,!!badge);
  useLayoutEffect(()=>{
    if(layout.heading.current&&root.current)layout.heading.current.scrollLeft=root.current.scrollLeft;
  },[layout.minWidth,view.list]);
  const drag=useRef<{x:number;y:number;clientX:number;clientY:number;initial:Set<string>;pointer:number;frame?:number}|undefined>(undefined);
  const list=view.list;
  const size=view.size;
  const cols=list?1:Math.max(1,Math.floor((viewport.width-gap)/(size+gap)));
  const colWidth=Math.max(1,(viewport.width-gap)/cols);
  const small=compact||size<175||!render;
  const rowHeight=list?Math.max(44,view.listSize+10):Math.ceil((colWidth-gap)*9/16)+(small?(badge?72:48):scope==='shared'?238:206);
  const rows=useMemo(()=>{
    const rows:Row[]=[];
    const positions=new Map<string,number>();
    let y=gap;
    for(let i=0;i<items.length;){
      const name=groups.get(items[i].id);
      const start=i;
      while(i<items.length&&groups.get(items[i].id)===name)i++;
      if(name){
        rows.push({y,start,end:i,header:name});
        y+=header;
        if(closed.has(name))continue;
      }
      for(let j=start;j<i;j+=cols){
        const end=Math.min(i,j+cols);
        rows.push({y,start:j,end});
        for(let k=j;k<end;k++)positions.set(items[k].id,y);
        y+=rowHeight;
      }
    }
    return {rows,height:y,positions};
  },[items,groups,closed,cols,rowHeight]);
  useLayoutEffect(()=>{
    const el=root.current!;
    const measure=()=>resize({width:el.clientWidth,height:el.clientHeight,top:el.scrollTop});
    measure();
    const observer=new ResizeObserver(measure);
    observer.observe(el);
    return ()=>observer.disconnect();
  },[]);
  useLayoutEffect(()=>{
    anchor.current='';cursor.current='';
    if(root.current)root.current.scrollTop=0;
    collapse(old=>old.size?new Set():old);
  },[sortKey,view.group]);
  useEffect(()=>()=>{if(drag.current?.frame)cancelAnimationFrame(drag.current.frame);},[]);
  const select=(a:T,mode:SelectionMode,toggle=false)=>{
    if(busy||!canChoose(a))return;
    const add=mode.metaKey||mode.ctrlKey;
    const from=items.findIndex(x=>x.id===anchor.current);
    cursor.current=a.id;
    if(mode.shiftKey&&from>=0){
      const to=items.indexOf(a);
      const next=new Set(add?selected:[]);
      for(let i=Math.min(from,to);i<=Math.max(from,to);i++)if(canChoose(items[i]))next.add(items[i].id);
      setSelected([...next]);
    }else{
      anchor.current=a.id;
      const next=new Set(add||toggle?selected:[]);
      if(next.has(a.id))next.delete(a.id);else next.add(a.id);
      setSelected([...next]);
    }
  };
  useEffect(()=>{
    if(!active||busy)return;
    const el=root.current!;
    const key=(e:KeyboardEvent)=>{
      if(e.defaultPrevented||e.isComposing||!el.isConnected||!el.getClientRects().length)return;
      const target=e.target as HTMLElement;
      if(target.closest?.('input,textarea,select,[contenteditable=true],[role=textbox]'))return;
      if(document.querySelector('dialog[open]')&&!el.closest('dialog[open]'))return;
      if(el.closest('dialog[open]')&&target.closest?.('dialog[open]')!==el.closest('dialog[open]'))return;
      const cmd=e.metaKey||e.ctrlKey;
      const k=e.key.toLowerCase();
      if(cmd&&k==='a'){
        e.preventDefault();setSelected(items.filter(canChoose).map(a=>a.id));return;
      }
      if(cmd&&shortcuts&&['c','v','x'].includes(k)&&(selected.size||k==='v')&&!window.getSelection()?.toString()){
        e.preventDefault();shortcuts(k,[...selected]);return;
      }
      if(k==='escape'&&selected.size){e.preventDefault();setSelected([]);anchor.current='';return;}
      if(!el.contains(target)||target.closest?.('button,a'))return;
      const current=items.findIndex(a=>a.id===(cursor.current||[...selected][0]));
      if(k==='contextmenu'||(k==='f10'&&e.shiftKey)){
        const a=items[current];
        const row=a&&el.querySelector<HTMLElement>('[data-pool-item="'+CSS.escape(a.id)+'"]');
        if(row)showMenu(a,row,e);
        return;
      }
      if(k===' '||k==='enter'){
        if(current>=0){e.preventDefault();open(items[current]);}
        return;
      }
      if((k==='delete'||k==='backspace')&&selected.size&&shortcuts){e.preventDefault();shortcuts('remove',[...selected]);return;}
      const delta=({arrowleft:-1,arrowright:1,arrowup:-cols,arrowdown:cols} as Record<string,number>)[k];
      if(!delta)return;
      e.preventDefault();
      let i=current<0?0:current+delta;
      while(i>=0&&i<items.length&&(!rows.positions.has(items[i].id)||!canChoose(items[i])))i+=Math.sign(delta);
      if(!items[i])return;
      select(items[i],e);
      const top=rows.positions.get(items[i].id)!;
      if(top<el.scrollTop)el.scrollTop=top;
      else if(top+rowHeight>el.scrollTop+el.clientHeight)el.scrollTop=top+rowHeight-el.clientHeight;
    };
    window.addEventListener('keydown',key);
    return ()=>window.removeEventListener('keydown',key);
  });
  const latest=useRef(selected);latest.current=selected;
  const marquee=()=>{
    const d=drag.current,el=root.current;
    if(!d||!el)return;
    const rect=el.getBoundingClientRect();
    const x=d.clientX-rect.left+el.scrollLeft,y=d.clientY-rect.top+el.scrollTop;
    const selection={x:Math.min(x,d.x),y:Math.min(y,d.y),w:Math.abs(x-d.x),h:Math.abs(y-d.y)};
    draw(selection);
    const next=new Set<string>(d.initial);
    if(selection.w>3||selection.h>3){
      for(const row of rows.rows){
        if(row.y>selection.y+selection.h)break;
        if(row.header||row.y+rowHeight-gap<selection.y)continue;
        for(let i=row.start;i<row.end;i++){
          const left=gap+(i-row.start)*colWidth;
          if(left<=selection.x+selection.w&&(list?el.scrollWidth-gap:left+colWidth-gap)>=selection.x&&canChoose(items[i]))next.add(items[i].id);
        }
      }
    }
    if(next.size!==latest.current.size||[...next].some(id=>!latest.current.has(id)))setSelected([...next]);
    const previous=el.scrollTop;
    if(d.clientY<rect.top+32)el.scrollTop-=15;
    else if(d.clientY>rect.bottom-32)el.scrollTop+=15;
    d.frame=previous!==el.scrollTop?requestAnimationFrame(marquee):undefined;
  };
  const finish=()=>{
    if(drag.current?.frame)cancelAnimationFrame(drag.current.frame);
    drag.current=undefined;draw(null);
  };
  const renderRow=(row:Row)=>{
    const style={position:'absolute' as const,top:row.y,left:gap,right:gap};
    if(row.header){
      const name=row.header;
      return <div key={'g-'+row.start} style={style} className="flex h-9 items-center justify-between rounded-lg bg-neutral-900 px-2 text-xs">
        <button type="button" aria-expanded={!closed.has(name)} className="flex min-h-9 min-w-0 items-center gap-2"
          onClick={()=>collapse(old=>{const next=new Set(old);if(next.has(name))next.delete(name);else next.add(name);return next;})}>
          {closed.has(name)?<ChevronRight size={16}/>:<ChevronDown size={16}/>}<span className="truncate">{ui(name)}</span> · {row.end-row.start}
        </button>
        <button type="button" className={poolButton} disabled={busy} onClick={()=>setSelected(items.slice(row.start,row.end).filter(canChoose).map(a=>a.id))}>{ui('Select group')}</button>
      </div>;
    }
    return <div key={row.start} style={{...style,height:rowHeight-gap,display:'grid',gridTemplateColumns:'repeat('+cols+', minmax(0,1fr))',gap}}>
      {items.slice(row.start,row.end).map(a=>{
        const chosen=selected.has(a.id);
        const allowed=canChoose(a);
        const state=usage?.(a)??(a.keep?'protected':undefined);
        const caption=badge?.(a);
        const status=usageFields.find(([id])=>state===id)?.[1];

        const preview=()=>open(a);
        return <div key={a.id} data-pool-item={a.id} className="min-h-0 min-w-0 [&>article]:h-full [&_img]:pointer-events-none"
          onContextMenu={e=>showMenu(a,e.currentTarget,e)}
          draggable={!busy&&allowed&&!!onDrag}
          onDragStart={e=>{
            if(!onDrag||busy||!allowed){e.preventDefault();return;}
            const ids=chosen?[...selected]:[a.id];if(!chosen)setSelected(ids);
            onDrag(ids);e.dataTransfer.effectAllowed='copyMove';e.dataTransfer.setData(poolDrag,scope);
          }}
          onDragEnd={()=>onDrag?.([])}
          onDragOver={e=>{if(onReorder&&e.dataTransfer.types.includes(poolDrag)){e.preventDefault();e.dataTransfer.dropEffect='move';}}}
          onDrop={e=>{if(onReorder&&e.dataTransfer.types.includes(poolDrag)){e.preventDefault();e.stopPropagation();onReorder(a.id);}}}
          onClickCapture={e=>{
            const control=(e.target as HTMLElement).closest('button,a');
            const toggle=!!control?.hasAttribute('aria-pressed');
            if(control&&!toggle&&!control.hasAttribute('data-pool-open'))return;
            if(control&&!toggle&&!e.detail)return;
            e.stopPropagation();
            if(control?.hasAttribute('disabled'))return;
            if(!allowed&&!toggle){preview();return;}
            if(e.detail===2&&(!toggle||control?.hasAttribute('data-pool-name'))){preview();return;}
            root.current?.focus({preventScroll:true});
            select(a,e,toggleOnClick||toggle&&(!control?.hasAttribute('data-pool-name')||!e.detail));
          }}>
          {!list&&!small?render!(a):<article
            className={'group relative flex h-full min-w-0 overflow-hidden rounded-lg border text-xs '+(list?'items-center gap-2 px-2 ':'flex-col ')+
              (chosen?'border-violet-400 bg-violet-500/20 ring-1 ring-violet-400/50':'border-neutral-800 bg-neutral-900 hover:border-neutral-500')}>
            {(!list||view.listSize>0)&&<div className="min-h-0 shrink-0" style={list?{width:view.listSize,height:view.listSize}:undefined}>
              <MediaThumbnail poolSize={list?view.listSize:view.size} url={a.url} type={a.kind} duration={a.metadata.duration} alt={a.name} className={list?'h-full w-full rounded [&_img]:object-contain':'aspect-video w-full [&_img]:object-contain'}/>
            </div>}
            <button data-pool-name data-testid={prefix&&prefix+'item-'+a.id} type="button" title={a.name} aria-label={ui('Select {0}',a.name)} aria-pressed={chosen} disabled={busy||!allowed}
              className={'min-h-8 min-w-0 truncate text-left '+(list?'shrink-0':'w-full px-1.5')} style={list?{width:layout.visible[0].width}:undefined}>
              {list&&a.keep&&<Lock size={12} aria-label={ui('Protected')} className="mr-1 inline text-amber-300"/>}{chosen?'✓ ':''}{a.name}
            </button>
            {(caption||list&&badge)&&<span title={caption} className={'truncate px-1.5 text-[11px] text-violet-200 '+(list?'w-28 shrink-0':'w-full')}>{caption}</span>}
            {!list&&a.keep&&<Lock aria-label={ui('Protected')} size={14} className="absolute top-1 left-1 rounded bg-black/80 text-amber-300"/>}
            {!list&&(state==='missing'||state==='unknown')&&<span title={ui(status||'')} className="absolute left-1 top-1 bg-black/80 px-2 text-amber-300">!</span>}
            {list&&<ListCells columns={layout.visible} asset={a} path={location?.(a)} status={status}/>}
            <button type="button" data-testid={prefix&&prefix+'preview-'+a.id} aria-label={ui('Preview')+' '+a.name} onClick={preview}
              className={'grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-black/70 focus-visible:opacity-100 '+(list?'ml-auto':'absolute right-1 top-1 opacity-0 group-hover:opacity-100')}><Eye size={14}/></button>
          </article>}
        </div>;
      })}
    </div>;
  };
  return <div className="min-w-0 space-y-1">
    {menu&&target&&projectId&&<AssetContextMenu target={menu} name={target.name} projectId={projectId} close={closeMenu}
      disabled={busy} count={menu.picked.length} remove={deleteAssets&&(()=>deleteAssets(menu.picked))}/>}
    {list&&<ListHeader layout={layout} view={view} setView={setView} badge={!!badge} busy={busy}/>}
    <div ref={root} data-pool-surface={scope} role="group" tabIndex={0} aria-label={ui('Media selection')}
      onFocusCapture={onFocus} onPointerDownCapture={onFocus}
      className="studio-scroll relative select-none overflow-auto rounded-xl border border-neutral-800 bg-neutral-950/60 focus-visible:outline-2 focus-visible:outline-violet-400"
      style={{height:compact?'45vh':'clamp(320px,56vh,920px)',overscrollBehavior:'contain'}}
      onScroll={e=>{
        const {scrollTop:top,scrollLeft}=e.currentTarget;
        if(layout.heading.current)layout.heading.current.scrollLeft=scrollLeft;
        resize(old=>old.top===top?old:{...old,top});
      }}
      onPointerDown={e=>{
        if(busy||e.button!==0||e.pointerType==='touch'||(e.target as HTMLElement).closest('[data-pool-item],button,input'))return;
        const el=e.currentTarget,rect=el.getBoundingClientRect();
        if(e.clientX-rect.left>=el.clientWidth||e.clientY-rect.top>=el.clientHeight)return;
        el.focus({preventScroll:true});el.setPointerCapture(e.pointerId);
        drag.current={x:e.clientX-rect.left+el.scrollLeft,y:e.clientY-rect.top+el.scrollTop,clientX:e.clientX,clientY:e.clientY,
          initial:e.metaKey||e.ctrlKey||e.shiftKey?new Set(selected):new Set(),pointer:e.pointerId};
        if(!drag.current.initial.size)setSelected([]);
      }}
      onPointerMove={e=>{
        const d=drag.current;if(!d||d.pointer!==e.pointerId)return;
        d.clientX=e.clientX;d.clientY=e.clientY;
        if(!d.frame)d.frame=requestAnimationFrame(marquee);
      }}
      onPointerUp={e=>{if(drag.current?.pointer===e.pointerId){drag.current.clientX=e.clientX;drag.current.clientY=e.clientY;if(drag.current.frame)cancelAnimationFrame(drag.current.frame);marquee();finish();}}}
      onLostPointerCapture={finish} onPointerCancel={finish}>
      <div className="relative" style={{height:rows.height,minWidth:list?layout.minWidth:undefined}}>
        {rows.rows.filter(row=>row.y+Math.max(rowHeight,header)>=viewport.top-320&&row.y<viewport.top+viewport.height+320).map(renderRow)}
        {box&&<div className="pointer-events-none absolute z-20 rounded-sm border border-violet-300 bg-violet-400/20"
          style={{left:box.x,top:box.y,width:box.w,height:box.h}}/>}
      </div>
    </div>
  </div>;
}
