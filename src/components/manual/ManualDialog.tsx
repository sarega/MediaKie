import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {BookOpen,X} from 'lucide-react';
import {ui} from '../../i18n';
import type {HelpRequest} from '../../ui/useStudioMenu';
import './manual.css';

export type ManualProps = {
  request:HelpRequest;
  onClose:()=>void;
  onImported:()=>Promise<void>;
  onProjects:()=>void;
};
type Reader = typeof import('./ManualReader').default;

export function ManualDialog(props:ManualProps) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [Reader,setReader]=useState<Reader>();
  const [attempt,setAttempt]=useState(0);
  const [error,setError]=useState(false);
  const [busy,setBusy]=useState(false);
  useLayoutEffect(()=>{
    const node=dialog.current!;
    node.showModal();
    return ()=>node.close();
  },[]);
  useEffect(()=>{
    let active=true;
    setError(false);
    import('./ManualReader').then(module=>{
      if(active)setReader(()=>module.default);
    }).catch(()=>{if(active)setError(true);});
    return ()=>{active=false;};
  },[attempt]);
  return <dialog ref={dialog} className="manual-dialog" role="dialog" data-testid="studio-manual"
    aria-label={ui('Kai Media Studio Guide')} aria-modal="true"
    onKeyDown={e=>e.stopPropagation()}
    onCancel={event=>{event.preventDefault();if(!busy)props.onClose();}}>
    <header>
      <BookOpen size={20} aria-hidden="true"/>
      <h2>{ui('Kai Media Studio Guide')}</h2>
      <button type="button" disabled={busy} aria-label={ui('Close guide')} onClick={props.onClose}><X size={19}/></button>
    </header>
    {Reader?<Reader {...props} busy={busy} setBusy={setBusy}/>:<div className="manual-load" role="status">
      {error?<><p>{ui('The guide could not be loaded.')}</p>
        <button type="button" onClick={()=>setAttempt(a=>a+1)}>{ui('Retry')}</button></>:ui('Loading…')}
    </div>}
  </dialog>;
}
