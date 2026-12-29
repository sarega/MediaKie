import {ui} from '../../i18n';
import React from 'react';
import {Plus,SlidersHorizontal} from 'lucide-react';
export type MobilePanel='create'|'results';
export function MobilePanelTabs({panel,onChange,onModels,onNew,status}:{panel:MobilePanel;onChange:(panel:MobilePanel)=>void;onModels?:()=>void;onNew?:()=>void;status?:'generating'|'success'|'failed'}){
 return <div className="mobile-panel-tabs flex shrink-0 items-center gap-2 border-b border-neutral-800 bg-neutral-950 px-3 py-2">
   <div className="grid min-w-0 flex-1 grid-cols-2 rounded-xl bg-neutral-900 p-1" role="group" aria-label={ui('Creation view')}>
     {(['create','results'] as const).map(tab=><button type="button" key={tab} aria-pressed={panel===tab} onClick={()=>onChange(tab)} className={'flex min-w-0 items-center justify-center gap-1.5 rounded-lg px-2 text-sm font-medium '+(panel===tab?'bg-violet-500/20 text-violet-200':'text-neutral-400')}>
       {tab==='create'?ui('Create'):ui('Results')}{tab==='results'&&status&&<span aria-label={status==='generating'?ui('Generating'):status==='failed'?ui('Failed'):ui('Ready')} className={'h-2 w-2 shrink-0 rounded-full '+(status==='generating'?'animate-pulse bg-amber-400':status==='failed'?'bg-red-400':'bg-emerald-400')}/>}
     </button>)}
   </div>
   {onModels&&<button className="mobile-icon-button grid place-items-center rounded-lg border border-neutral-700 text-neutral-300" title={ui('Choose model')} aria-label={ui('Open model pane')} type="button" onClick={onModels}><SlidersHorizontal className="h-5 w-5"/></button>}
   {onNew&&<button className="mobile-icon-button grid place-items-center rounded-lg border border-neutral-700 text-neutral-300" title={ui('New creation')} aria-label={ui('New creation')} type="button" onClick={onNew}><Plus className="h-5 w-5"/></button>}
 </div>;
}
