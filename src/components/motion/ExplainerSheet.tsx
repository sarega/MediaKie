import React,{useLayoutEffect,useRef} from 'react';
import {X} from 'lucide-react';
import {ui} from '../../i18n';

export function ExplainerSheet({title,children,close,testId}:{
  title:string;children:React.ReactNode;close?:()=>void;testId:string;
}){
  const dialog=useRef<HTMLDialogElement>(null);
  useLayoutEffect(()=>{
    const el=dialog.current;
    el.showModal();
    return ()=>el.close();
  },[]);
  return <dialog ref={dialog} className="mt-dialog ex-sheet" aria-label={title} data-testid={testId}
    onCancel={e=>{e.preventDefault();close?.();}}>
    <header className="mt-row"><strong>{title}</strong><div className="mt-space"/>
      <button type="button" aria-label={ui('Close')} disabled={!close} onClick={close}><X/></button>
    </header>
    <div className="ex-sheet-body">{children}</div>
  </dialog>;
}
