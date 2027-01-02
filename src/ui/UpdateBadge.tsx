import React from 'react';
import {ui} from '../i18n';
import type {Availability} from '../models/updateAvailability';

export function UpdateBadge({status,version}:{status:Availability;version?:string}){
  const ready=status==='Ready to update'||status==='Ready to add'||status==='Ready to install';
  const selected=status==='Save to add'||status==='Save to remove';
  const current=status==='Integrated'||status==='In Agent'||status==='App version installed';
  const tone=ready?'border-emerald-500/40 bg-emerald-500/10 text-emerald-300':
    selected?'border-violet-400/40 bg-violet-500/10 text-violet-200':
    current?'border-neutral-600 text-neutral-300':
    status==='Coming soon'||status==='Checking…'?'border-sky-500/30 bg-sky-500/10 text-sky-200':
    'border-amber-500/30 bg-amber-500/10 text-amber-200';
  return <span data-availability={status} className={'inline-block max-w-full rounded-lg border px-2 py-1 text-xs font-medium leading-snug '+tone}>
    {ui(status)}{version&&' · '+version}
  </span>;
}
