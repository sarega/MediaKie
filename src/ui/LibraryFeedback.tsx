import {ui} from '../i18n';
import React from 'react';
import {X} from 'lucide-react';

// Keep the result visible even when trash was pressed far down the grid.
export function LibraryFeedback({error,status,dismiss,reload}:{
  error:string; status:string; dismiss:()=>void; reload?:()=>void;
}) {
  if(!error&&!status)return null;
  return <div className={'sticky top-1 z-10 flex items-center gap-2 rounded-xl border py-2 pl-3 pr-2 text-sm shadow-lg '+
    (error?'border-red-700 bg-red-950 text-red-100':'border-emerald-700 bg-emerald-950 text-emerald-100')}>
    <p role={error?'alert':'status'} className="min-w-0 flex-1 break-words">
      {ui(error||status)}
      {error&&reload&&<button type="button" onClick={reload} className="ml-3 underline">{ui('Reload library')}</button>}
    </p>
    <button type="button" onClick={dismiss} aria-label={ui('Dismiss library message')} className="rounded-lg p-2 hover:bg-white/10"><X size={16}/></button>
  </div>;
}
