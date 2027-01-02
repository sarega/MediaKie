import {useSyncExternalStore} from 'react';
import {jsonRequest} from '../generation/client';
import {classify,observe,engineNames,emptyReview,type Release,type Releases,type Review} from './updateReview';
import type {KieCatalogCheck} from './kieCatalog';
import {mergeOpenCodeFeed,validOpenCodeFeed} from './openCodeUpdates';

const key='mediakie_update_review_v1';
const strings=(v:any):v is string[]=>Array.isArray(v)&&v.every(s=>typeof s==='string');
const date=(v:unknown)=>typeof v==='string'&&Number.isFinite(Date.parse(v));
const version=(v:unknown)=>typeof v==='string'&&/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(v);
export function validReleases(data:any):data is Releases{
  return engineNames.every(name=>{
    const r=data?.[name];
    return date(r?.checkedAt)&&(r.failedAt===undefined||date(r.failedAt))&&
      (r.version===undefined||version(r.version))&&(r.components===undefined||
      r.components&&typeof r.components==='object'&&!Array.isArray(r.components)&&
      Object.entries(r.components).every(([id,v])=>/^[a-z-]{1,36}$/.test(id)&&(v===''||version(v))));
  });
}
export function mergeRelease(fresh:Release,previous?:Release):Release{
  if(!previous?.version||fresh.version)return fresh;
  const components={...previous.components};
  for(const [id,v] of Object.entries(fresh.components??{}))if(v)components[id]=v;
  return {...previous,failedAt:fresh.checkedAt,...(fresh.components&&{components,partial:true})};
}
function catalogValid(c:any):c is KieCatalogCheck{
  return date(c?.checkedAt)&&strings(c.supportedIds)&&
    [c.models,c.chatModels??[]].every(list=>Array.isArray(list)&&list.every(m=>
      typeof m?.id==='string'&&typeof m.title==='string'&&strings(m.tasks)&&typeof m.pricing==='string'&&
      (m.badge===undefined||m.badge==='new'||m.badge==='soon')));
}
function restore():Review{
  try{
    const saved=JSON.parse(localStorage.getItem(key)||'null');
    if(saved&&(!saved.catalog||catalogValid(saved.catalog))&&[saved.added,saved.changed,saved.skipped,
      saved.newChat??[],saved.skippedChat??[],saved.changedChat??[],saved.reviewed??[]].every(strings)){
      if(saved.seen&&!Object.values(saved.seen).every(x=>typeof x==='string'&&Number.isFinite(Date.parse(x))))delete saved.seen;
      if(saved.releases&&!validReleases(saved.releases))delete saved.releases;
      if(!validOpenCodeFeed(saved.openCode))delete saved.openCode;
      delete saved.installed;
      return saved;
    }
    const catalog=JSON.parse(localStorage.getItem('mediakie_kie_catalog_snapshot')||'null');
    const changed=JSON.parse(localStorage.getItem('mediakie_kie_catalog_changes')||'[]');
    if(catalogValid(catalog))return {...emptyReview(),catalog,changed:strings(changed)?changed:[]};
  }catch{}
  return emptyReview();
}
let state=restore(),loading=false,error='',engineError=false,openCodeError=false,storageError=false;
const snapshot=()=>({state,...classify(state),loading,error,engineError,openCodeError,storageError});
let current=snapshot();
const listeners=new Set<()=>void>();
function subscribe(fn:()=>void){listeners.add(fn);return ()=>{listeners.delete(fn);};}
export function useUpdates(){return useSyncExternalStore(subscribe,()=>current);}
function notify(){
  current=snapshot();
  listeners.forEach(fn=>fn());
}
export function saveReview(patch:Partial<Review>){
  state={...state,...patch};
  try{localStorage.setItem(key,JSON.stringify(state));storageError=false;}catch{storageError=true;}
  notify();
}
let rerun=false;
export async function checkUpdates(refresh=false){
  if(loading){rerun||=refresh;return;}
  loading=true;error='';engineError=false;openCodeError=false;notify();
  const suffix=refresh?'?refresh=1':'';
  try{
    await Promise.all([
      jsonRequest('/api/providers/kie/catalog-updates'+suffix).then(data=>{
        if(!catalogValid(data))throw Error('Unable to check the Kie catalog.');
        saveReview(observe(state,data));
      }).catch(e=>{error=e.message;notify();}),
      jsonRequest('/api/providers/opencode-updates'+suffix).then(data=>{
        if(!validOpenCodeFeed(data))throw Error();
        saveReview({openCode:mergeOpenCodeFeed(data,state.openCode)});
      }).catch(()=>{openCodeError=true;notify();}),
      jsonRequest('/api/providers/engine-updates'+suffix).then(data=>{
        const installed=data?.installed??{};
        if(!validReleases(data)||!engineNames.every(n=>installed[n]===undefined||typeof installed[n]==='string'))throw Error();
        const releases={} as Releases;
        for(const name of engineNames){
          releases[name]=mergeRelease(data[name],state.releases?.[name]);
        }
        saveReview({releases,installed});
      }).catch(()=>{engineError=true;notify();})
    ]);
  }finally{
    loading=false;notify();
    if(rerun){rerun=false;void checkUpdates(true);}
  }
}
