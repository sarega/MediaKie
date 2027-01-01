import React,{useState} from 'react';
import {ArrowDown,ArrowUp,Filter,LayoutGrid,List,SlidersHorizontal,X} from 'lucide-react';
import {ui} from '../../i18n';
import {groupFields,initialPoolView,sortFields,usageFields,type PoolView} from '../../models/mediaPoolView';
import {workspaceDialog} from '../../ui/workspaceDialog';
import {poolButton,poolField} from './PoolBins';

type Setter=React.Dispatch<React.SetStateAction<PoolView>>;
type Preset={name:string;query:string;view:PoolView;scope:Record<string,string>};
type Props={view:PoolView;set:Setter;storageKey:string;query:string;scope:Record<string,string>;
  restore:(query:string,scope:Record<string,string>)=>void;shared?:boolean;compact?:boolean;external?:boolean};
function readView(raw:unknown,initialSize=208):PoolView{
  const view={...initialPoolView,size:initialSize};
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return view;
  // Reject broken preferences before computing grid geometry or query terms.
  for(const [key,value] of Object.entries(raw)){
    if(Object.hasOwn(view,key)&&typeof view[key as keyof PoolView]===typeof value)
      Object.assign(view,{[key]:value});
  }
  if(!sortFields.some(([id])=>id===view.primary))view.primary='created';
  if(!sortFields.some(([id])=>id===view.secondary))view.secondary='name';
  if(!groupFields.some(([id])=>id===view.group))view.group='';
  if(!usageFields.some(([id])=>id===view.usage))view.usage='';
  if(!Number.isFinite(view.size)||view.size<64||view.size>240)view.size=initialSize;
  if(!Number.isFinite(view.listSize)||view.listSize<0||view.listSize>72)view.listSize=48;
  return view;
}
export function usePoolView(storageKey:string,initialSize=208):[PoolView,Setter]{
  const [state,set]=useState(()=>{
    try{
      const saved=JSON.parse(localStorage.getItem(storageKey+':view')||'{}');
      return {view:readView(saved,initialSize),automatic:!Number.isFinite(saved?.size)};
    }catch{return {view:{...initialPoolView,size:initialSize},automatic:true};}
  });
  React.useEffect(()=>{
    const {list,size,listSize,primary,desc,secondary,secondaryDesc,group}=state.view;
    try{localStorage.setItem(storageKey+':view',JSON.stringify({list,size:state.automatic?undefined:size,listSize,primary,desc,secondary,secondaryDesc,group}));}catch{}
  },[state,storageKey]);
  const effective=React.useMemo(()=>state.automatic?{...state.view,size:initialSize}:state.view,[state,initialSize]);
  const update=React.useCallback<Setter>(value=>set(old=>{
    const current=old.automatic?{...old.view,size:initialSize}:old.view;
    const next=typeof value==='function'?value(current):value;
    return {view:next,automatic:old.automatic&&next.size===current.size};
  }),[initialSize]);
  return [effective,update];
}
export function PoolControls({view,set,storageKey,query,scope,restore,shared=false,compact=false,external=false}:Props){
  const [advanced,show]=useState(false);
  const [ordering,order]=useState(false);
  const patch=(value:Partial<PoolView>)=>set(old=>({...old,...value}));
  const key=storageKey+':saved';
  const [presets,save]=useState<Preset[]>(()=>{
    try{
      const saved=JSON.parse(localStorage.getItem(key)||'[]');
      return Array.isArray(saved)?saved.filter(p=>p&&typeof p.name==='string'&&typeof p.query==='string'&&p.scope&&
        typeof p.scope==='object'&&Object.values(p.scope).every(v=>typeof v==='string')):[];
    }catch{return [];}
  });
  const store=(items:Preset[])=>{
    save(items);
    try{localStorage.setItem(key,JSON.stringify(items));}catch{}
  };
  const savePreset=async()=>{
    const name=await workspaceDialog('Save smart collection',ui('The search and filters will be saved on this device.'),'Save',{value:'',label:'Collection name'});
    if(name)store([...presets.filter(p=>p.name!==name),{name,query,view,scope}]);
  };
  const sort=(secondary:boolean)=>{
    const field=secondary?'secondary':'primary',dir=secondary?'secondaryDesc':'desc';
    const description=secondary?ui('Then sort by'):shared?ui('Sort shared library'):ui('Sort library');
    return <div className="inline-flex min-w-0 gap-1">
      <select className={poolField+' max-w-40'} data-ui-role={secondary?'secondary-sort':'sort-library'} aria-label={description}
        value={view[field]} onChange={e=>patch({[field]:e.target.value,...(e.target.value==='order'?{[dir]:false}:{})})}>
        {sortFields.filter(([id])=>!external||!['order','folderDate','model','uses'].includes(id)).map(([id,label])=><option key={id} value={id}>{ui(label)}</option>)}
      </select>
      <button type="button" className={poolButton} aria-label={description+' · '+(view[dir]?ui('Descending'):ui('Ascending'))}
        title={view[dir]?ui('Descending'):ui('Ascending')} onClick={()=>patch({[dir]:!view[dir]})}>{view[dir]?<ArrowDown size={14}/>:<ArrowUp size={14}/>}</button>
    </div>;
  };
  const terms=['name','prompt','model','tag','usage','start','end','promptPresence'] as const;
  const active=terms.filter(field=>view[field]);
  const labels={name:ui('Name or file name'),prompt:ui('Prompt'),model:ui('Model'),tag:ui('Tag'),usage:ui('Usage'),start:ui('From date'),end:ui('To date'),promptPresence:ui('Prompt')};
  return <div className="space-y-2 text-xs">
    <div className="flex flex-wrap items-center gap-1.5">
      <button type="button" className={poolButton+(advanced||active.length?' bg-violet-500/25 text-violet-100':'')} aria-expanded={advanced} onClick={()=>show(!advanced)}>
        <Filter size={14}/>{ui('Filters')}{active.length?' ('+active.length+')':''}
      </button>
      {sort(false)}
      <button type="button" className={poolButton+(ordering?' bg-violet-500/25':'')} aria-label={ui('Grouping and secondary sort')} aria-expanded={ordering} onClick={()=>order(!ordering)}>
        <SlidersHorizontal size={14}/>{!compact&&ui('Group by')}{view.group?' · '+ui(groupFields.find(([id])=>id===view.group)?.[1]||''):''}
      </button>
      <div className="ml-auto flex items-center gap-1">
        {[false,true].map(list=><button key={String(list)} type="button" className={poolButton+(list===view.list?' bg-violet-600 text-white':'')}
          aria-pressed={list===view.list} aria-label={list?ui('List'):ui('Grid')} onClick={()=>patch({list})}>{list?<List size={15}/>:<LayoutGrid size={15}/>}</button>)}
        <input aria-label={ui('Thumbnail size')} type="range" className="ml-1 w-24 accent-violet-500"
          min={view.list?0:64} max={view.list?72:240} step={8} value={view.list?view.listSize:view.size}
          onChange={e=>patch(view.list?{listSize:Number(e.target.value)}:{size:Number(e.target.value)})}/>
      </div>
    </div>
    {ordering&&<div className="flex flex-wrap items-center gap-2">
      {ui('Then sort by')}{sort(true)}
      <select className={poolField} aria-label={ui('Group by')} value={view.group} onChange={e=>patch({group:e.target.value as PoolView['group']})}>
        {groupFields.map(([id,label])=><option key={id} value={id}>{ui(label)}</option>)}
      </select>
    </div>}
    {advanced&&<div className="space-y-2 rounded-lg bg-black/20 p-2">
      <div className="grid gap-1.5" style={{gridTemplateColumns:'repeat(auto-fit,minmax(min(155px,100%),1fr))'}}>
        {(['name','prompt'] as const).map(field=><input key={field} type="search" className={poolField} placeholder={labels[field]} aria-label={labels[field]} value={view[field]} onChange={e=>patch({[field]:e.target.value})}/>)}
        <select className={poolField} aria-label={ui('Prompt field')} value={view.part} onChange={e=>patch({part:e.target.value})}>
          <option value="all">{ui('All prompt fields')}</option><option value="original">{ui('Original prompt')}</option>
          <option value="submitted">{ui('Submitted prompt')}</option><option value="direction">{ui('Shot direction')}</option>
        </select>
        <select className={poolField} aria-label={ui('Saved prompt')} value={view.promptPresence} onChange={e=>patch({promptPresence:e.target.value})}>
          <option value="">{ui('Any prompt status')}</option><option value="with">{ui('Has prompt')}</option><option value="without">{ui('No prompt')}</option>
        </select>
        {(['model','tag','start','end'] as const).map(field=><input key={field} type={field==='start'||field==='end'?'date':'search'}
          className={poolField} placeholder={labels[field]} aria-label={labels[field]} value={view[field]} onChange={e=>patch({[field]:e.target.value})}/>)}
        <select className={poolField} aria-label={ui('Usage')} value={view.usage} onChange={e=>patch({usage:e.target.value as PoolView['usage']})}>
          {usageFields.filter(([id])=>external?['','missing','linked','duplicate'].includes(id):id!=='linked'&&(shared?id!=='free'&&id!=='used':id!=='unassigned'&&id!=='member')).map(([id,label])=><option value={id} key={id}>{ui(label)}</option>)}
        </select>
        <select className={poolField} aria-label={ui('Combine filters')} value={view.any?'any':'all'} onChange={e=>patch({any:e.target.value==='any'})}>
          <option value="all">{ui('Match all filters')}</option><option value="any">{ui('Match any filter')}</option>
        </select>
      </div>
      <div className="flex flex-wrap gap-1">
        <button type="button" className={poolButton} onClick={savePreset}>{ui('Save smart collection')}</button>
        {presets.map(p=><div key={p.name} className="flex">
          <button type="button" className={poolButton} onClick={()=>{set(readView(p.view));restore(p.query,p.scope);}}>{p.name}</button>
          <button type="button" className={poolButton} aria-label={ui('Remove {0}',p.name)} onClick={()=>store(presets.filter(x=>x!==p))}><X size={12}/></button>
        </div>)}
      </div>
    </div>}
    {active.length>0&&<div className="flex flex-wrap items-center gap-1">
      {active.map(field=><button type="button" className="inline-flex min-h-8 items-center gap-2 rounded-full bg-violet-500/15 px-3 text-violet-200"
        key={field} onClick={()=>patch({[field]:''})}>{labels[field]} · {field==='usage'?ui(usageFields.find(x=>x[0]===view.usage)?.[1]||''):field==='promptPresence'?view[field]==='with'?ui('Has prompt'):ui('No prompt'):view[field]}<X size={12}/></button>)}
      <button type="button" className={poolButton} onClick={()=>patch({name:'',prompt:'',part:'all',promptPresence:'',model:'',tag:'',usage:'',start:'',end:'',any:false})}>{ui('Clear filters')}</button>
    </div>}
  </div>;
}
