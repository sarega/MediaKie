import React,{useEffect,useRef,useState} from 'react';
import {ui} from '../../i18n';
import {ToggleSwitch} from '../../ui/ToggleSwitch';
import {agentClient} from './agentClient';

type TrustedLocalState={enabled:boolean;available:boolean;issue?:string};
const invalidPermission='Trusted Local settings could not be verified. Reset permission in the local app.';
export function canToggleTrustedLocal(state:TrustedLocalState|undefined,disabled:boolean,allowRevokeWhileDisabled:boolean):boolean{
  return !!state&&state.issue!==invalidPermission&&(!disabled||(allowRevokeWhileDisabled&&state.enabled));
}


/** Enabling is intentionally a separate, explicit action, not an optimistic toggle. */
export function trustedLocalRequest(enabled:boolean,confirmed=false):{enabled:boolean;confirmed?:boolean}{
  if(enabled&&!confirmed)throw Error(ui('Confirm the Trusted Local risks before enabling.'));
  return enabled?{enabled:true,confirmed:true}:{enabled:false};
}
export function loadTrustedLocal(projectId:string):Promise<TrustedLocalState>{
  return agentClient(projectId)<TrustedLocalState>('/runtime/trusted');
}
export function updateTrustedLocal(projectId:string,enabled:boolean,confirmed=false):Promise<TrustedLocalState>{
  return agentClient(projectId)<TrustedLocalState>('/runtime/trusted',trustedLocalRequest(enabled,confirmed));
}


export function TrustedLocalSettings({projectId,disabled,onBusy,onChanged,allowRevokeWhileDisabled=false}:{
  key?:string;projectId:string;disabled:boolean;onBusy:(busy:boolean)=>void;onChanged?:()=>void;allowRevokeWhileDisabled?:boolean;
}){
  const [state,setState]=useState<TrustedLocalState>();
  const [loading,setLoading]=useState(true);
  const [checking,recheck]=useState(0);
  const [confirming,setConfirming]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,warn]=useState('');
  const live=useRef(true);
  const pending=useRef(false);
  useEffect(()=>{live.current=true;return()=>{live.current=false;if(pending.current)onBusy(false);};},[]);
  useEffect(()=>{
    let cancelled=false;
    setLoading(true);warn('');
    loadTrustedLocal(projectId).then(result=>{
      if(!cancelled){setState(result);if(checking>0)onChanged?.();}
    },e=>{
      if(!cancelled){setState(undefined);warn(e instanceof Error?e.message:ui('Could not check Trusted Local.'));}
    }).finally(()=>{if(!cancelled)setLoading(false);});
    return()=>{cancelled=true;};
  },[projectId,checking]);
  async function setEnabled(enabled:boolean,confirmed=false){
    if((disabled&&(enabled||!allowRevokeWhileDisabled))||loading||pending.current||!state||(enabled&&state.issue===invalidPermission))return;
    pending.current=true;setBusy(true);onBusy(true);warn('');
    try{
      const result=await updateTrustedLocal(projectId,enabled,confirmed);
      if(live.current){setState(result);setConfirming(false);onChanged?.();}
    }catch(e){if(live.current)warn(e instanceof Error?e.message:ui('Could not update Trusted Local.'));}
    finally{pending.current=false;if(live.current){setBusy(false);onBusy(false);}}
  }
  const locked=disabled||loading||busy;
  return <section className="wa-block" data-testid="agent-trusted-local">
    <div className="wa-allow"><span>{ui('Trusted Local (experimental)')}</span>
      <ToggleSwitch label={ui('Trusted Local (experimental)')} checked={state?.enabled===true}
        disabled={loading||busy||confirming||!canToggleTrustedLocal(state,disabled,allowRevokeWhileDisabled)}
        onChange={enabled=>{if(enabled)setConfirming(true);else void setEnabled(false);}}/>
    </div>
    <small>{ui('This setting is local to this computer and only applies to OpenCode.')}</small>
    <small className="dw-warning">{ui('Trusted Local runs OpenCode as your macOS user without an OS sandbox. App-level tool restrictions are not operating-system isolation. The process could access files or other resources available to your user. Enable only on a computer you trust.')}</small>
    <small role="status" data-testid="agent-trusted-local-status">
      {loading?ui('Checking Trusted Local runtime…'):state?.available?
        ui('Trusted Local runtime available (no OS sandbox).'):ui('Trusted Local runtime unavailable or not verified.')}
    </small>
    {state?.issue&&<small className="dw-warning" role="status">{ui(state.issue)}</small>}
    {state?.issue===invalidPermission&&<button type="button" className="dw-quiet" disabled={loading||busy||(disabled&&!allowRevokeWhileDisabled)}
      data-testid="agent-trusted-local-reset" onClick={()=>void setEnabled(false)}>{ui('Reset Trusted Local permission')}</button>}
    {!loading&&(!state||!state.available)&&<button type="button" className="dw-quiet" disabled={loading||busy||(disabled&&!allowRevokeWhileDisabled)}
      onClick={()=>recheck(n=>n+1)}>{ui('Check Trusted Local runtime again')}</button>}
    {confirming&&<div className="wa-block" data-testid="agent-trusted-local-confirm">
      <small>{ui('I understand that Trusted Local does not provide an OS sandbox and accept these risks. Enabling does not run a model or grant permission to send a paid request.')}</small>
      <button type="button" className="dw-quiet" disabled={locked} data-testid="agent-trusted-local-accept"
        onClick={()=>void setEnabled(true,true)}>{ui('Enable Trusted Local')}</button>
      <button type="button" className="dw-quiet" disabled={locked}
        onClick={()=>setConfirming(false)}>{ui('Cancel')}</button>
    </div>}
    {error&&<small role="alert" className="dw-warning">{error}</small>}
  </section>;
}
