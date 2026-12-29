import {ui} from '../i18n';
import React from 'react';
import {Wallet} from 'lucide-react';

type Props={
  credits:string|number|null;
  isLoadingCredits:boolean;
  creditError?:string;
  onRefreshCredits:()=>void;
  className?:string;
};

// This is display formatting only. Estimates and spend checks use the original balance.
export function CreditBalanceButton({credits,isLoadingCredits,creditError,onRefreshCredits,className=''}:Props){
  const amount=creditError?'—':String(credits??(isLoadingCredits?'…':'—'));
  const value=Number(amount);
  const short=amount.length>11&&Number.isFinite(value)?value.toLocaleString('en-US',{notation:'compact',maximumFractionDigits:2}):amount;
  const description=ui(creditError||'')||amount+' '+ui('cr')+' · '+(isLoadingCredits?ui('Checking…'):ui('Refresh Kie credit balance'));
  return <button type="button" onClick={onRefreshCredits} aria-label={ui('Refresh Kie credit balance')}
    aria-busy={isLoadingCredits} aria-description={description} title={description}
    className={'credit-balance inline-flex h-7 shrink-0 items-center justify-between gap-1.5 whitespace-nowrap rounded-md border border-neutral-800 bg-neutral-950/70 px-2 text-xs text-neutral-300 hover:bg-neutral-800 '+className}>
    <Wallet className={'h-3.5 w-3.5 shrink-0 text-violet-300 '+(isLoadingCredits?'motion-safe:animate-pulse':'')}/>
    <span className="min-w-0 truncate text-right font-mono tabular-nums" aria-hidden="true">{short}</span>
    <span className="text-[11px] text-neutral-400" aria-hidden="true">{ui('cr')}</span>
  </button>;
}
