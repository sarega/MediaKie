import React,{useEffect,useRef,useState} from 'react';
import {ArrowDown,ArrowUp,Check,Columns3} from 'lucide-react';
import {ui,uiDate} from '../../i18n';
import type {ProductionAsset} from '../../models/assets';
import {assetFilename} from '../../models/librarySort';
import {formatPoolBytes,sortFields,type PoolSort,type PoolView} from '../../models/mediaPoolView';
import {poolButton} from './PoolBins';

export type SortView=React.Dispatch<React.SetStateAction<PoolView>>;
type Column={id:PoolSort;title:string;width:number;visible:boolean};
const widths={name:208,type:88,path:180,usage:120,size:94,created:155,
  filename:215,extension:90,duration:112,resolution:124,model:160,added:155,modified:155,prompt:270,tags:160};
const defaults=Object.entries(widths).map(([key,width],i):Column=>({
  id:key as PoolSort,width,visible:i<6,title:sortFields.find(([id])=>id===key)![1],
}));
const bounds=(n:number)=>Math.min(680,Math.max(74,Math.round(n)));
const storageKey='mediakie:pool:list-columns:v1';
function readColumns(){
  try{
    const saved=JSON.parse(localStorage.getItem(storageKey)||'{}');
    return defaults.map(c=>{
      const old=saved?.[c.id];
      return {...c,width:Number.isFinite(old?.width)?bounds(old.width):c.width,
        visible:c.id==='name'||(typeof old?.visible==='boolean'?old.visible:c.visible)};
    });
  }catch{return defaults;}
}
export function usePoolColumns(active:boolean,thumbnail:number,badge:boolean){
  const [columns,set]=useState(readColumns);
  const heading=useRef<HTMLDivElement>(null);
  const visible=columns.filter(c=>c.visible);
  // Keep the header and rows in step even when text, badges or thumbnails are blank.
  const minWidth=visible.reduce((n,c)=>n+c.width+8,0)+20+18+32+
    (thumbnail?thumbnail+8:0)+(badge?120:0);
  const change=(id:PoolSort,update:Partial<Pick<Column,'width'|'visible'>>)=>
    set(old=>old.map(c=>c.id===id?{...c,...update}:c));
  const last=useRef(columns);
  useEffect(()=>{
    if(!active||last.current===columns)return;
    last.current=columns;
    try{localStorage.setItem(storageKey,JSON.stringify(Object.fromEntries(columns.map(
      ({id,width,visible})=>[id,{width,visible}]))));}catch{}
  },[columns,active]);
  return {columns,heading,visible,minWidth,change,reset:()=>set(defaults)};
}
export function ListHeader({layout,view,setView,badge,busy}:{
  layout:ReturnType<typeof usePoolColumns>;view:PoolView;setView?:SortView;badge:boolean;busy:boolean;
}){
  const [configuring,show]=useState(false);
  const drag=useRef<{x:number;width:number;pointer:number}>(null);
  const sort=(id:PoolSort)=>setView?.(v=>({...v,primary:id,
    desc:v.primary===id?!v.desc:['created','modified','added','duration','size','resolution'].includes(id),
    ...(v.secondary===id&&v.primary!==id?{secondary:v.primary,secondaryDesc:v.desc}:{})}));
  const heading=(c:Column)=>{
    const current=view.primary===c.id;
    const resize=(value:number)=>layout.change(c.id,{width:bounds(value)});
    return <div key={c.id} className="flex min-w-0 shrink-0 items-stretch" style={{width:c.width}}>
      <button type="button" disabled={busy||!setView} aria-label={ui('Sort by {0}',ui(c.title))}
        aria-pressed={current} title={ui(c.title)+(current?' · '+ui(view.desc?'Descending':'Ascending'):'')}
        className={'flex min-h-9 min-w-0 flex-1 items-center gap-1 truncate text-left hover:text-white '+(current?'text-violet-200':'')}
        onClick={()=>sort(c.id)}>
        <span className="truncate">{ui(c.title)}</span>
        {current&&(view.desc?<ArrowDown size={13}/>:<ArrowUp size={13}/>)}
      </button>
      <div role="separator" tabIndex={0} aria-orientation="vertical" aria-label={ui('Resize {0}',ui(c.title))}
        aria-valuenow={c.width} aria-valuemin={74} aria-valuemax={680}
        className="grid w-5 shrink-0 cursor-col-resize touch-none place-items-center rounded hover:bg-violet-500/20 focus-visible:outline-2 focus-visible:outline-violet-400"
        onPointerDown={e=>{
          if(e.button!==0)return;
          drag.current={x:e.clientX,width:c.width,pointer:e.pointerId};e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={e=>{
          const d=drag.current;if(d?.pointer===e.pointerId&&e.currentTarget.hasPointerCapture(e.pointerId))resize(d.width+e.clientX-d.x);
        }}
        onLostPointerCapture={()=>{drag.current=null;}}
        onDoubleClick={()=>resize(defaults.find(d=>d.id===c.id)!.width)}
        onKeyDown={e=>{
          if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
          e.preventDefault();resize(e.key==='Home'?74:e.key==='End'?680:c.width+(e.key==='ArrowRight'?16:-16));
        }}><span className="h-4 w-px bg-neutral-600"/></div>
    </div>;
  };
  return <div className="space-y-1 text-xs text-neutral-400">
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className={poolButton} onClick={()=>show(!configuring)} aria-expanded={configuring}>
        <Columns3 size={14}/>{ui('Columns')}
      </button>
      {configuring?<button type="button" className={poolButton} onClick={layout.reset}>{ui('Reset columns')}</button>:
        <span>{ui('Click a heading to sort. Drag its edge to resize.')}</span>}
    </div>
    {configuring&&<div className="flex flex-wrap gap-1 rounded-lg bg-neutral-900 p-2" role="group" aria-label={ui('Visible columns')}>
      {layout.columns.slice(1).map(c=><button key={c.id} type="button"
        className={poolButton+(c.visible?' border-violet-400 bg-violet-500/30 text-violet-100':'')}
        aria-pressed={c.visible} onClick={()=>layout.change(c.id,{visible:!c.visible})}>
        {c.visible&&<Check size={14}/>}{ui(c.title)}
      </button>)}
    </div>}
    <div ref={layout.heading} className="mx-px select-none overflow-hidden rounded-lg bg-neutral-900">
      <div className="flex items-center gap-2 px-[19px]" style={{minWidth:layout.minWidth}}>
        {view.listSize>0&&<span className="shrink-0" style={{width:view.listSize}}/>}
        {heading(layout.visible[0])}
        {badge&&<span className="w-28 shrink-0">{ui('Details')}</span>}
        {layout.visible.slice(1).map(heading)}
        <span className="ml-auto w-8 shrink-0"/>
      </div>
    </div>
  </div>;
}
function cell(a:ProductionAsset,id:PoolSort,path?:string,status?:string){
  const meta=a.metadata;
  switch(id){
    case 'type':return ui(a.kind);
    case 'filename':return a.originalFilename||assetFilename(a);
    case 'extension':return (a.originalFilename||assetFilename(a)).match(/\.([^.]+)$/)?.[1];
    case 'path':return path;
    case 'usage':return status?ui(status):'';
    case 'size':return formatPoolBytes(meta.bytes);
    case 'duration':return Number.isFinite(meta.duration)?meta.duration!.toFixed(2)+' s':'';
    case 'resolution':return meta.width&&meta.height?meta.width+' × '+meta.height:'';
    case 'model':return a.modelName;
    case 'tags':return a.tags.join(', ');
    case 'prompt':return a.generationPrompt?.original||a.generationPrompt?.submitted||a.generationPrompt?.direction;
    case 'created':return uiDate(a.createdAt);
    case 'added':return a.addedAt&&uiDate(a.addedAt);
    case 'modified':return a.modifiedAt&&uiDate(a.modifiedAt);
  }
}
export function ListCells({columns,asset,path,status}:{columns:Column[];asset:ProductionAsset;path?:string;status?:string}){
  return <>{columns.slice(1).map(c=>{
    const text=cell(asset,c.id,path,status)||'—';
    return <span key={c.id} className="shrink-0 truncate tabular-nums text-neutral-400" style={{width:c.width}} title={text}>{text}</span>;
  })}</>;
}
