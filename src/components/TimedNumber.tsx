import React,{useState} from 'react';

export type TimedNumberProps={
  label:string;value:number;onChange:(n:number)=>void;min:number;max:number;
  step?:number;test?:string;disabled?:boolean;className?:string;
};

// Keep partial input while typing (including an empty value and a minus
// sign). Valid edits are part of the shot immediately, even when the next
// press opens another dialog and the browser does not deliver a blur.
export function TimedNumber({value,min,max,step=1,label,test,onChange,disabled,className}:TimedNumberProps){
  const [text,edit]=useState<string>();
  const normalize=(n:number)=>Math.min(max,Math.max(min,step===1?Math.round(n):n));
  return <label className={className}>{label}<input aria-label={label} data-testid={test} type="number" disabled={disabled}
    value={text??(Number.isFinite(value)?value:'')} min={min} max={max} step={step}
    onChange={e=>{
      const n=e.target.valueAsNumber;
      edit(document.activeElement===e.target?e.target.value:undefined);
      if(Number.isFinite(n)&&n!==value&&n===normalize(n))onChange(n);
    }}
    onBlur={e=>{
      const n=e.target.valueAsNumber;
      edit(undefined);
      if(Number.isFinite(n)&&normalize(n)!==value)onChange(normalize(n));
    }} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}}/></label>;
}
