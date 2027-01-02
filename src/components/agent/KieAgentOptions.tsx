import React,{useEffect,useState} from 'react';
import {ui} from '../../i18n';
import {validKieSelection,type KieSelection} from '../../models/kieAgentModels';

const key='mediakie-kie-agent-library-changed';
let loading:Promise<KieSelection>|undefined;
export function kieLibrary(next?:KieSelection):Promise<KieSelection>{
  if(next)return requestLibrary(next);
  if(!loading){
    const read=requestLibrary().finally(()=>{if(loading===read)loading=undefined;});
    loading=read;
  }
  return loading;
}
async function requestLibrary(next?:KieSelection):Promise<KieSelection>{
  const response=await fetch('/api/providers/kie/agent-models',{
    method:next?'POST':'GET',headers:{'Content-Type':'application/json','X-MediaKie-Workshop':'1'},
    cache:'no-store',body:next?JSON.stringify(next):undefined,
  });
  const data=await response.json();
  if(!response.ok||!validKieSelection(data))throw Error(data?.error||'Cannot read the Agent model library.');
  if(next){
    loading=undefined;
    try{localStorage.setItem(key,String(data.revision));}catch{}
    window.dispatchEvent(new Event(key));
  }
  return data;
}
export function useKieLibrary(){
  const [value,set]=useState<KieSelection>();
  useEffect(()=>{
    let count=0;
    function load(){
      const current=++count;
      void kieLibrary().then(data=>{if(current===count)set(data);}).catch(()=>{});
    }
    function storage(e:StorageEvent){if(e.key===key){loading=undefined;load();}}
    load();
    window.addEventListener('focus',load);
    window.addEventListener(key,load);
    window.addEventListener('storage',storage);
    return ()=>{++count;window.removeEventListener('focus',load);window.removeEventListener(key,load);window.removeEventListener('storage',storage);};
  },[]);
  return value;
}
export function KieAgentOptions({library,chosen,current}:{current:string;library?:KieSelection;chosen?:string}){
  if(!library?.revision&&!chosen)return null;
  const ids=library?.ids??[];
  return <optgroup label={ui('Agent · Kie LLM')+' ('+ids.length+')'}>
    {current.startsWith('kie-')&&current!=='kie-library'&&!!library?.revision&&<option value={current} disabled>{ui('Select a saved Kie model in Agent.')}</option>}
    {chosen&&!ids.includes(chosen)&&<option value={'kie:'+chosen} disabled>{chosen} · {ui('Unavailable')}</option>}
    {ids.map(id=><option value={'kie:'+id} key={id}>{'Kie · '+id}</option>)}
  </optgroup>;
}
export function showLegacyKie(id:string,library?:KieSelection){
  return id!=='kie-library'&&(!id.startsWith('kie-')||!library?.revision);
}
