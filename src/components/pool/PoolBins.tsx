import React,{useMemo,useState} from 'react';
import {ChevronDown,ChevronRight,Folder,FolderPlus,Layers,Library,Lock,MoreHorizontal} from 'lucide-react';
import {ui} from '../../i18n';
import type {ProductionLibrary} from '../../models/assets';
import {binIndex,type PoolEdit} from '../../models/mediaBins';
import {workspaceDialog} from '../../ui/workspaceDialog';
import {ToggleSwitch} from '../../ui/ToggleSwitch';
import {isMediaDrop} from '../../lib/mediaPoolImport';

export const poolButton='inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-neutral-700 px-2.5 py-1.5 text-xs font-medium hover:bg-neutral-800 focus-visible:outline-2 focus-visible:outline-violet-400 disabled:opacity-40 disabled:cursor-not-allowed';
export const poolField='min-h-9 min-w-0 rounded-lg border border-neutral-700 bg-neutral-950 px-2 text-xs focus:border-violet-400';
export const poolDrag='application/x-mediakie-pool';
export const binDrag='application/x-mediakie-bin';
export const rootLabel=()=>ui('Project root');

type Props={
  data:ProductionLibrary;binId:string;collection:string;recursive:boolean;busy:boolean;
  onNavigate:(bin:string,collection?:string)=>void;onRecursive:(value:boolean)=>void;
  edit:(action:PoolEdit)=>Promise<boolean>;onFiles:(transfer:DataTransfer,binId:string)=>void;
  onMove:(binId:string)=>void;
};
export function PoolBins({data,binId,collection,recursive,busy,onNavigate,onRecursive,edit,onFiles,onMove}:Props){
  const tree=useMemo(()=>binIndex(data.bins),[data.bins]);
  const [collapsed,setCollapsed]=useState(new Set<string>());
  const [over,setOver]=useState<string|null>(null);
  const [sort,setSort]=useState(()=>{
    try{
      const value=localStorage.getItem('mediakie-pool:bin-sort');
      if(value==='name'||value==='recent')return value;
    }catch{}
    return 'created';
  });
  const [menu,setMenu]=useState(false);
  const counts=useMemo(()=>{
    const map=new Map<string,number>();
    for(const a of data.assets){
      const id=a.binId??'';
      const keys=recursive?['',...tree.path(id).map(b=>b.id)]:[id];
      for(const key of keys)map.set(key,(map.get(key)??0)+1);
    }
    return map;
  },[data.assets,recursive,tree]);
  const current=tree.byId.get(binId);
  const create=async()=>{
    const name=await workspaceDialog('New bin',tree.label(binId)||rootLabel(),'Create',{value:'',label:'Bin name'});
    if(name&&await edit({action:'newBin',name,parentId:binId})){
      setCollapsed(old=>{const next=new Set(old);next.delete(binId);return next;});
    }
  };
  const remove=async()=>{
    if(!current||!await workspaceDialog(ui('Remove bin “{0}”?',current.name),'Files and child bins will move to the parent.','Remove bin'))return;
    if(await edit({action:'removeBin',binId}))onNavigate(current.parentId);
  };
  const rename=async()=>{
    if(!current)return;
    const name=await workspaceDialog('Rename bin',tree.label(binId),'Rename',{value:current.name,label:'Bin name'});
    if(name)await edit({action:'editBin',binId,name,parentId:current.parentId});
  };
  const row=(id:string,depth:number):React.ReactNode=>{
    const bin=tree.byId.get(id);
    const children=[...(tree.byParent.get(id)?.values()??[])];
    if(sort==='name')children.sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true}));
    else children.sort((a,b)=>(sort==='recent'?-1:1)*(Date.parse(a.createdAt)-Date.parse(b.createdAt)));
    const closed=collapsed.has(id);
    const label=bin?.name??rootLabel();
    const active=!collection&&id===binId;
    const acceptDrop=(e:React.DragEvent)=>{
      const external=isMediaDrop(e.dataTransfer);
      if(busy||(!external&&!e.dataTransfer.types.some(t=>[poolDrag,binDrag].includes(t))))return;
      e.preventDefault();e.stopPropagation();
      e.dataTransfer.dropEffect=external?'copy':'move';setOver(id);
    };
    return <React.Fragment key={id}>
      <div className={'flex items-center rounded-lg '+(over===id?'bg-violet-600':active?'bg-violet-500/20 text-violet-200':'hover:bg-neutral-800')}
        style={{paddingLeft:Math.min(depth*12,72)}} data-pool-bin={id}
        onDragEnter={acceptDrop} onDragOver={acceptDrop}
        onDragLeave={e=>{if(!(e.relatedTarget instanceof Node&&e.currentTarget.contains(e.relatedTarget)))setOver(null);}}
        onDrop={e=>{
          e.stopPropagation();e.preventDefault();setOver(null);
          if(busy)return;
          if(isMediaDrop(e.dataTransfer))onFiles(e.dataTransfer,id);
          else if(e.dataTransfer.types.includes(poolDrag))onMove(id);
          else {
            const source=tree.byId.get(e.dataTransfer.getData(binDrag));
            if(source&&source.id!==id&&source.parentId!==id)void edit({action:'editBin',binId:source.id,name:source.name,parentId:id});
          }
        }}>
        {children.length>0?<button type="button" className="grid h-9 w-7 shrink-0 place-items-center" aria-expanded={!closed} aria-label={ui('Toggle {0}',label)}
          onClick={()=>setCollapsed(old=>{const next=new Set(old);if(closed)next.delete(id);else next.add(id);return next;})}>
          {closed?<ChevronRight size={15}/>:<ChevronDown size={15}/>}</button>:<span className="w-7 shrink-0"/>}
        <button type="button" className="flex min-h-9 min-w-0 flex-1 items-center gap-1.5 pr-2 text-left" title={tree.label(id)||rootLabel()}
          aria-pressed={active} onClick={()=>onNavigate(id)} draggable={!!id&&!busy}
          onDragStart={e=>{e.dataTransfer.effectAllowed='move';e.dataTransfer.setData(binDrag,id);}}>
          {bin?<Folder size={15} className="shrink-0 text-sky-300"/>:<Library size={15} className="shrink-0"/>}
          <span className="truncate">{label}</span><span className="ml-auto text-xs tabular-nums opacity-70">{counts.get(id)??0}</span>
        </button>
      </div>
      {!closed&&children.map(child=>row(child.id,depth+1))}
    </React.Fragment>;
  };
  return <aside aria-label={ui('Media bins')} className="studio-scroll max-h-[65vh] min-w-0 overflow-y-auto rounded-xl border border-neutral-800 bg-neutral-900/60 p-2 text-xs text-neutral-300">
    <div className="mb-2 flex items-center justify-between gap-1">
      <button type="button" disabled={busy} className={poolButton} onClick={create}><FolderPlus size={15}/>{ui('New bin')}</button>
      <button type="button" disabled={busy} className={poolButton} aria-label={ui('Bin options')} aria-expanded={menu} onClick={()=>setMenu(!menu)}><MoreHorizontal size={16}/></button>
    </div>
    {menu&&<div className="mb-2 flex flex-col gap-1 rounded-lg bg-neutral-950 p-2">
      <select className={poolField} aria-label={ui('Sort bins')} value={sort} onChange={e=>{
        setSort(e.target.value);
        try{localStorage.setItem('mediakie-pool:bin-sort',e.target.value);}catch{}
      }}>
        <option value="created">{ui('Oldest first')}</option><option value="recent">{ui('Newest first')}</option><option value="name">{ui('Name')}</option>
      </select>
      <div>{ui('Include subfolders')}<ToggleSwitch label={ui('Include subfolders')} checked={recursive} onChange={onRecursive}/></div>
      {current&&<>
        <button type="button" className={poolButton} onClick={rename} disabled={busy}>{ui('Rename bin')}</button>
        <button type="button" className={poolButton} onClick={remove} disabled={busy}>{ui('Remove bin')}</button>
      </>}
    </div>}
    {row('',0)}
    <div className="mt-3 border-t border-neutral-800 pt-2">
      <h3 className="px-2 py-1 font-semibold text-neutral-400">{ui('Collections')}</h3>
      {data.collections?.map(c=><div key={c.id} className="flex gap-1">
        <button type="button" aria-pressed={collection===c.id} className={'flex min-h-9 min-w-0 flex-1 items-center gap-2 rounded-lg px-2 text-left '+(collection===c.id?'bg-violet-900':'hover:bg-neutral-800')}
          onClick={()=>onNavigate('',c.id)}><Layers size={14}/><span className="truncate">{c.name}</span></button>
        {collection===c.id&&<button type="button" className={poolButton} disabled={busy} aria-label={ui('Remove collection')} onClick={async()=>{
          if(await workspaceDialog('Remove collection?', 'Media will stay in the project.', 'Remove collection')&&await edit({action:'removeCollection',collectionId:c.id}))onNavigate('');
        }}>×</button>}
      </div>)}
      <button type="button" aria-pressed={collection==='keep'} className={'flex min-h-9 w-full items-center gap-2 rounded-lg px-2 '+(collection==='keep'?'bg-violet-900':'hover:bg-neutral-800')}
        onClick={()=>onNavigate('','keep')}><Lock size={14}/>{ui('Protected')}</button>
    </div>
  </aside>;
}
