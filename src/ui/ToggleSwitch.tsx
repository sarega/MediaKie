import {ui} from '../i18n';
import React from 'react';

type Props={label:string;checked:boolean;onChange:(next:boolean)=>void;disabled?:boolean;className?:string};
/** Use for boolean settings. The text and thumb both indicate state, independent of color. */
export function ToggleSwitch({label,checked,onChange,disabled=false,className=''}:Props){
 return <button type="button" role="switch" aria-label={label} aria-checked={checked} disabled={disabled}
  onClick={()=>onChange(!checked)} className={'inline-flex min-h-10 shrink-0 items-center gap-2 rounded-lg px-1 py-1 text-xs font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-400 disabled:cursor-not-allowed disabled:opacity-40 '+className}>
  <span aria-hidden="true" className={'relative inline-block h-7 w-14 shrink-0 rounded-full border transition-colors '+(checked?'border-emerald-500 bg-emerald-600':'border-neutral-500 bg-neutral-700')}>
   <span className={'absolute top-0.5 h-5.5 w-5.5 rounded-full bg-white shadow-sm transition-transform motion-reduce:transition-none '+(checked?'left-0.5 translate-x-7':'left-0.5 translate-x-0')} style={{width:22,height:22}}/>
  </span>
  <span aria-hidden="true" className={'w-7 text-center '+(checked?'text-emerald-400':'text-neutral-400')}>{checked?'ON':'OFF'}</span>
 </button>;
}
/** Selection is not an on/off setting: use a visibly selected pill instead of a checkbox. */
export function SelectionToggle({label,checked,onChange,disabled=false,className=''}:Props){
 return <button type="button" aria-label={label} aria-pressed={checked} disabled={disabled}
  onClick={()=>onChange(!checked)} className={'inline-flex min-h-9 shrink-0 items-center justify-center rounded-lg border px-3 py-1.5 text-xs font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-400 disabled:opacity-40 '+(checked?'border-violet-400 bg-violet-600 text-white':'border-neutral-500 bg-neutral-900 text-neutral-200')+' '+className}>
  {checked?ui('Selected'):ui('Select')}
 </button>;
}
