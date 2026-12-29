import {ui} from '../../i18n';
import {phoneLayoutMatches} from '../mobile/layout';
import React, {useEffect,useId,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Check,ChevronDown,SlidersHorizontal} from 'lucide-react';
import {useModelManager,enabledModels} from '../../models/modelManager';
import {favoriteModels,modelKey,sectionForModel} from '../../models/preferences';
import {modelVendor} from '../../models/vendors';
import {primaryWorkflow,supportsWorkflow,WORKFLOWS,type Workflow} from '../../models/workflows';
import type {AIModel} from '../../types';

export function QuickModelPicker({model,workflow,onSelect,onBrowse}:{
  model:AIModel; workflow:Workflow;
  onSelect:(model:AIModel,workflow:Workflow)=>boolean;
  onBrowse:()=>void;
}) {
  const {disabledIds}=useModelManager();
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const active = useRef<HTMLButtonElement>(null);
  const id = useId();
  const [position,setPosition] = useState<React.CSSProperties|null>(null);
  const [allModels,setAllModels] = useState(false);

  const locate = () => {
    const rect = button.current!.getBoundingClientRect();
    const width = Math.min(360,window.innerWidth-24);
    const above = rect.top-12;
    const below = window.innerHeight-rect.bottom-12;
    const opensUp = above >= 220 || above >= below;
    return {
      width,left:Math.max(12,Math.min(rect.left,window.innerWidth-width-12)),
      ...(opensUp ? {bottom:window.innerHeight-rect.top+6} : {top:rect.bottom+6}),
      maxHeight:Math.min(410,(opensUp?above:below)-6),
    };
  };

  useEffect(() => {
    if (!position) return;
    const closeOnOutside = (event:PointerEvent) => {
      if (event.target instanceof Node && !panel.current?.contains(event.target) && !button.current?.contains(event.target)) setPosition(null);
    };
    const resize = (event:Event) => {
      if (event.target instanceof Node && panel.current?.contains(event.target)) return;
      setPosition(locate());
    };
    window.addEventListener('resize',resize);
    window.addEventListener('scroll',resize,true);
    document.addEventListener('pointerdown',closeOnOutside);
    return () => {
      window.removeEventListener('resize',resize);
      window.removeEventListener('scroll',resize,true);
      document.removeEventListener('pointerdown',closeOnOutside);
    };
  },[Boolean(position)]);

  useEffect(() => {
    if (position) (active.current || panel.current?.querySelector('button'))?.focus();
  },[Boolean(position)]);

  const favorites = position ? favoriteModels(localStorage) : new Set<string>();
  const groups = new Map<string,AIModel[]>();
  if (position) {
    const options = enabledModels(disabledIds).filter(item => !item.unavailableReason && sectionForModel(item) === sectionForModel(model) && supportsWorkflow(item,allModels?'all':workflow))
      .sort((a,b) => modelVendor(a).localeCompare(modelVendor(b)) ||
        Number(supportsWorkflow(b,workflow))-Number(supportsWorkflow(a,workflow)) ||
        (a.familyName || a.name).localeCompare(b.familyName || b.name) || a.name.localeCompare(b.name));
    const starred = options.filter(item => favorites.has(modelKey(item)));
    if (starred.length) groups.set('Favorites',starred);
    for (const item of options) {
      if (favorites.has(modelKey(item))) continue;
      const vendor = modelVendor(item);
      const group = groups.get(vendor) || [];
      group.push(item);
      groups.set(vendor,group);
    }
  }

  return <>
    <button type="button" ref={button} aria-label={ui('Choose model: {0}', model.name)} aria-haspopup="dialog" aria-expanded={!!position}
      aria-controls={position ? id : undefined} onClick={() => {if(phoneLayoutMatches()){setPosition(null);onBrowse();return;}setAllModels(false);setPosition(position ? null : locate());}}
      className="flex max-w-full items-center gap-2 rounded-lg border border-violet-500/30 bg-violet-500/15 px-3 py-2 text-violet-200">
      <span className="truncate">{model.name}{enabledModels(disabledIds).some(m=>modelKey(m)===modelKey(model))?'':' ' + ui('(disabled)')}</span><ChevronDown className="h-3.5 w-3.5 shrink-0"/>
    </button>
    {position && createPortal(
      <div id={id} ref={panel} role="dialog" aria-label={ui('Quick model picker')} style={position}
        className="fixed z-40 flex flex-col overflow-hidden rounded-xl border border-neutral-700 bg-neutral-950 text-neutral-100 shadow-2xl"
        onBlur={event => {
          if (event.relatedTarget instanceof Node && !panel.current?.contains(event.relatedTarget) && !button.current?.contains(event.relatedTarget)) setPosition(null);
        }}
        onKeyDown={event => {
          if (event.key === 'Escape') {
            event.stopPropagation();
            setPosition(null);
            button.current?.focus();
          }
          if (['ArrowDown','ArrowUp','Home','End'].includes(event.key)) {
            event.preventDefault();
            const items = Array.from<HTMLButtonElement>(panel.current?.querySelectorAll('button') || []);
            const current = items.indexOf(document.activeElement as HTMLButtonElement);
            const index = event.key === 'Home' ? 0 : event.key === 'End' ? items.length-1
              : (current+(event.key === 'ArrowDown'?1:-1)+items.length)%items.length;
            items[index]?.focus();
          }
        }}>
        <div className="flex shrink-0 gap-2 border-b border-neutral-800 p-2 text-xs">
          <button type="button" aria-pressed={!allModels} className={allModels?'text-neutral-400':'text-violet-200'} onClick={()=>setAllModels(false)}>{ui(WORKFLOWS.find(w=>w.id===workflow)?.label||'Current workflow')}</button>
          <button type="button" aria-pressed={allModels} className={allModels?'text-violet-200':'text-neutral-400'} onClick={()=>setAllModels(true)}>{ui('All models')}</button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1.5">
          {!groups.size&&<p className="p-3 text-xs text-neutral-400">{ui('No enabled models for this workflow. Check Settings → Model Manager.')}</p>}
          {Array.from(groups,([vendor,options]) => <section key={vendor} aria-label={vendor}>
            <h3 className="sticky top-0 bg-neutral-950 px-2 py-1.5 text-xs font-semibold text-neutral-400">{vendor}</h3>
            {options.map(item => {
              const selected = modelKey(item) === modelKey(model);
              const next = workflow !== 'all' && supportsWorkflow(item,workflow) ? workflow : primaryWorkflow(item);
              return <button key={modelKey(item)} ref={selected ? active : undefined} type="button" aria-current={selected || undefined}
                className={`flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm hover:bg-neutral-800 focus-visible:bg-neutral-800 ${selected?'text-violet-200':'text-neutral-100'}`}
                onClick={() => {
                  if (!onSelect(item,next)) return;
                  setPosition(null);
                  button.current?.focus();
                }}>
                <span className="min-w-0 flex-1 truncate">{item.name}</span>
                {next !== workflow && <span className="shrink-0 text-[10px] text-neutral-400">{ui(WORKFLOWS.find(choice => choice.id === next)?.label??'')}</span>}
                {selected && <Check aria-hidden="true" className="h-4 w-4 shrink-0"/>}
              </button>;
            })}
          </section>)}
        </div>
        <button type="button" className="flex shrink-0 items-center gap-2 border-t border-neutral-800 px-3 py-2.5 text-left text-sm text-violet-200 hover:bg-neutral-800"
          onClick={() => {setPosition(null);onBrowse();}}><SlidersHorizontal className="h-4 w-4"/>{ui('Browse models & favorites')}</button>
      </div>,document.body)}
  </>;
}
