import React,{useMemo,useState} from 'react';
import {ui} from '../../i18n';
import {binIndex} from '../../models/mediaBins';
import {filterPool,indexAsset,initialPoolView} from '../../models/mediaPoolView';
import {draftWarning,memberUsage,missingMedia,comparisonLabels,type ManagerCatalog,type Member,
  type ProjectRef,type Comparison} from '../../lib/mediaPoolExchange';
import {poolButton,poolDrag,poolField,rootLabel} from './PoolBins';
import {PoolControls,usePoolView} from './PoolControls';
import {PoolSurface} from './PoolSurface';

export function useExchangePane(id:string,catalog:ManagerCatalog|undefined,side:string,initialIds?:string[],initialBin=''){
  const storageKey='mediakie:exchange:'+side;
  const [view,setView]=usePoolView(storageKey,128);
  const [bin,setBin]=useState(initialBin);
  const [kind,setKind]=useState('all');
  const [query,setQuery]=useState('');
  const [selection,setSelection]=useState(()=>new Set(initialIds));
  const tree=useMemo(()=>binIndex(catalog?.bins),[catalog]);
  const binId=tree.byId.has(bin)?bin:'';
  const warning=draftWarning(catalog?.projects??[]);
  const incomplete=!!(catalog?.usageIncomplete||warning);
  const rows=useMemo(()=>{
    const names=new Map(catalog?.projects.map(p=>[p.id,p.name]));
    return catalog?.assets.map(a=>indexAsset(a,{
      folder:tree.label(a.binId??''),folderDate:tree.byId.get(a.binId??'')?.createdAt,
      usage:memberUsage(a,incomplete),projects:a.projectIds.map(p=>names.get(p)??p)
    }))??[];
  },[catalog,tree,incomplete]);
  const {matches,groupNames}=useMemo(()=>filterPool<Member>(rows,query,view,a=>
    (kind==='all'||a.kind===kind)&&(!binId||tree.path(a.binId??'').some(b=>b.id===binId))),
    [rows,kind,query,view,tree,binId]);
  const selectable=useMemo(()=>matches.filter(a=>!missingMedia(a)),[matches]);
  const chosen=useMemo(()=>selectable.filter(a=>selection.has(a.id)),[selection,selectable]);
  if(catalog&&chosen.length!==selection.size)setSelection(new Set(chosen.map(a=>a.id)));
  const select=(ids:string[])=>setSelection(new Set(ids));
  const reset=(ids:string[]=[],folder='')=>{
    setKind('all');setBin(folder);setQuery('');
    setView(old=>({...initialPoolView,size:old.size,list:old.list,listSize:old.listSize,primary:old.primary,desc:old.desc}));
    select(ids);
  };
  return {id,catalog,storageKey,view,setView,query,setQuery,kind,setKind,binId,setBin,selection,select,tree,matches,groupNames,chosen,selectable,reset,incomplete,warning};
}
export type Side=ReturnType<typeof useExchangePane>;
type Props={
  pane:Side;other:Side;projects:ProjectRef[];current:string;left:boolean;active:boolean;loading:boolean;enabled:boolean;
  focus:()=>void;change:(id:string)=>void;open:(item:Member)=>void;deleteAssets:(items:Member[])=>void;
  drag:(ids:string[])=>void;drop:()=>void;paste:()=>void;hasClipboard:boolean;
  shortcut:(key:string,ids:string[])=>void;compare:(a:Member)=>Comparison;
};

export function ExchangePane({pane:p,other,projects,current,left,active,loading,enabled,focus,change,open,deleteAssets,drag,drop,paste,hasClipboard,shortcut,compare}:Props){
  const prefix=left?'manager-':'destination-';
  const path=(a:Member)=>p.tree.label(a.binId??'')||rootLabel();
  const unused=p.view.usage==='free';
  const choices=projects.filter(a=>a.id!==other.id);
  const [over,setOver]=useState(false);
  const usage=(a:Member)=>memberUsage(a,p.incomplete);
  const caption=(a:Member)=>{
    if(a.usedBy.length)return a.usedBy.map(reason=>ui(reason)).join(' · ');
    const state=compare(a);
    if(state==='present'&&!active)return ui('In both projects');
    return state!=='new'&&state!=='unknown'?ui(comparisonLabels[state]):path(a);
  };
  const available=enabled&&!!p.catalog&&!loading;
  const acceptDrag=(e:React.DragEvent)=>{
    if(!available||!e.dataTransfer.types.includes(poolDrag))return;
    e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect='copy';setOver(true);
  };
  return <section aria-label={left?ui('Left project'):ui('Right project')}
    className={'min-w-0 space-y-2 rounded-xl border p-2 '+(over?'bg-violet-900/30 border-violet-400':active?'border-violet-400/80 bg-violet-500/5':'border-neutral-800 bg-neutral-900/50')}
    onDragEnter={acceptDrag} onDragOver={acceptDrag}
    onDragLeave={e=>{if(!(e.relatedTarget instanceof Node&&e.currentTarget.contains(e.relatedTarget)))setOver(false);}}
    onDrop={e=>{
      if(!e.dataTransfer.types.includes(poolDrag))return;
      e.preventDefault();e.stopPropagation();setOver(false);
      if(available&&e.dataTransfer.getData(poolDrag)===other.id)drop();
    }}>
    <div className="flex flex-wrap items-center gap-1.5">
      <button type="button" aria-pressed={active} className={poolButton+(active?' bg-violet-600':'')} onClick={focus} disabled={!available}>
        {active?ui('Source'):ui('Use as source')}
      </button>
      <select data-testid={left?'manager-source':'manager-target'} aria-label={left?ui('Left project'):ui('Right project')} value={p.id}
        className={poolField+' flex-1'} disabled={loading||!choices.length} onChange={e=>change(e.target.value)}>
        {choices.map(a=><option key={a.id} value={a.id}>{a.name}{a.id===current?' '+ui('(current)'):''}{projects.some(q=>q.name===a.name&&q.id!==a.id)?' · '+a.id:''}</option>)}
      </select>
      {hasClipboard&&<button type="button" className={poolButton} disabled={!available} onClick={paste}>{ui('Paste here')}</button>}
    </div>
    <select disabled={!available} className={poolField+' w-full'} aria-label={left?ui('Left bin'):ui('Right bin')}
      value={p.binId} data-testid={prefix+'bin'} onChange={e=>{p.setBin(e.target.value);p.select([]);}}>
      <option value="">{rootLabel()}</option>
      {Array.from(p.tree.byId.keys()).map(id=><option key={id} value={id}>{p.tree.label(id)}</option>)}
    </select>
    <div className="flex flex-wrap gap-1.5">
      <input type="search" aria-label={ui('Search media')} className={poolField+' basis-36 grow'} value={p.query} data-testid={prefix+'search'}
        placeholder={ui('Name, file, model or prompt…')} onFocus={focus} onChange={e=>p.setQuery(e.target.value)}/>
      <select className={poolField} value={p.kind} data-testid={prefix+'kind'} aria-label={ui('Media type')} onChange={e=>{focus();p.setKind(e.target.value);}}>
        <option value="all">{ui('All')}</option>
        {['image','video','audio','archive'].map(k=><option key={k} value={k}>{ui(k)}</option>)}
      </select>
      <button type="button" data-testid={prefix+'unused'} disabled={!available||p.incomplete} aria-pressed={unused} className={poolButton+(unused?' bg-violet-600':'')}
        onClick={()=>{focus();p.setView(v=>({...v,usage:unused?'':'free'}));}}>{ui('Unused here')}</button>
    </div>
    <div key={p.id}><PoolControls compact view={p.view} set={p.setView} storageKey={p.storageKey+':'+p.id}
      query={p.query} scope={{kind:p.kind,bin:p.binId}} restore={(q,s)=>{focus();p.setQuery(q);p.setKind(s.kind||'all');p.setBin(s.bin||'');}}/></div>
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <span className="mr-auto text-neutral-300">{ui('{0} assets · {1} selected',p.matches.length,p.chosen.length)}</span>
      <button type="button" className={poolButton} data-testid={prefix+'select-all'} disabled={!available||!p.selectable.length}
        onClick={()=>{focus();p.select(p.selectable.map(a=>a.id));}}>{ui('Select all ({0})',p.selectable.length)}</button>
      <button type="button" className={poolButton} disabled={!p.chosen.length} onClick={()=>p.select([])}>{ui('Clear')}</button>
    </div>
    {p.warning&&<p role="alert" className="text-xs text-amber-200">{p.warning}</p>}
    {p.incomplete&&<p className="text-xs text-amber-200">{ui('Usage check incomplete. Check project files and refresh. You can still preview and copy available media.')}</p>}
    {loading?<p className="p-6 text-center text-xs text-neutral-400">{ui('Checking usage…')}</p>:!p.id?<p className="p-6 text-xs">{ui('Create another project to exchange media.')}</p>:
      <>
        {!p.matches.length&&<p className="text-xs text-neutral-400">{ui('Drop a selection from the other side to review a copy.')}</p>}
        <PoolSurface setView={p.setView} compact scope={p.id} prefix={prefix} items={p.matches} view={p.view} groups={p.groupNames}
          projectId={p.id} deleteAssets={deleteAssets}
          sortKey={JSON.stringify([p.id,p.kind,p.binId,p.query,p.view])} selected={p.selection} setSelected={ids=>{focus();p.select(ids);}}
          active={active&&available} onFocus={focus} busy={!available} open={open} canChoose={a=>!missingMedia(a)}
          onDrag={drag} location={path} usage={usage} badge={caption} shortcuts={shortcut}/>
      </>}
  </section>;
}
