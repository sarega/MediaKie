import {useEffect, useState} from 'react';

// Emit only after the server has committed the change. A log's render can
// precede its queued PUT by several seconds. Send no media or prompt text.
const name='mediakie-library-changed';
const channel=typeof window!=='undefined' && window.BroadcastChannel ? new BroadcastChannel(name) : undefined;
export function notifyLibraryChanged(projectId:string, options?:{localProjectUpdated?:boolean}) {
  if(typeof window==='undefined'||!window.dispatchEvent)return;
  // Frame imports deliver the updated project directly to the editor. A
  // redundant project GET here can replace an in-progress Shot on save.
  window.dispatchEvent(new CustomEvent(name,{detail:{projectId,...options}}));
  channel?.postMessage(projectId);
}

export function useLibraryRevision(projectId?:string) {
  const [revision,setRevision]=useState(0);
  useEffect(()=>{
    const refresh=(id:string)=>{if(!projectId || projectId===id)setRevision(n=>n+1);};
    const local=(e:Event)=>{
      const change=(e as CustomEvent).detail;
      if(!projectId||!change.localProjectUpdated)refresh(change.projectId);
    };
    const remote=(e:MessageEvent)=>refresh(e.data);
    window.addEventListener(name,local);
    channel?.addEventListener('message',remote);
    return ()=>{
      window.removeEventListener(name,local);
      channel?.removeEventListener('message',remote);
    };
  },[projectId]);
  return revision;
}
