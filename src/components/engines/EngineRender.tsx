import React,{useEffect,useRef,useState} from 'react';
import {ui} from '../../i18n';
import type {ProductionAsset,ProductionLibrary} from '../../models/assets';
import {Seed3dPreview} from '../Seed3dPreview';
import {glbByteLimit,validSceneModel} from '../../models/sceneModel';
import './engines.css';

export const engineHeaders={'X-MediaKie-Workshop':'1','Content-Type':'application/json'};
export async function engineRequest(url:string,body?:unknown,method=body===undefined?'GET':'POST'){
  const response=await fetch(url,{method,headers:engineHeaders,cache:'no-store',body:body===undefined?undefined:JSON.stringify(body)});
  const value=await response.json().catch(()=>null);
  if(!response.ok||!value)throw Object.assign(Error(value?.error||'Local engine unavailable.'),{status:response.status});
  return value;
}
type Job={id:string;stage:string;progress:number;detail:string;elapsed?:number;
  metadata?:ProductionAsset['metadata'];info?:Record<string,unknown>};
type Props={
  projectId:string;revision:number;name:string;intent:Record<string,unknown>;priorVersion?:string;requiredVersion?:string;
  onBusy:(locked:boolean)=>void;onSaved:(library:ProductionLibrary,asset:ProductionAsset)=>void;
  disabled?:boolean;label?:string;compare?:boolean;
};
export function EngineRender({projectId,revision,name,intent,onBusy,onSaved,disabled,label,compare,priorVersion,requiredVersion}:Props){
  const base='/api/projects/'+encodeURIComponent(projectId)+'/production/'+name;
  const [stamp,setStamp]=useState<string>(),[busy,setBusy]=useState<'render'|'save'>();
  const [version,setVersion]=useState<string>();
  const [refresh,setRefresh]=useState(0);
  const [job,setJob]=useState<Job>(),[error,setError]=useState('');
  const [preview,setPreview]=useState<{url:string;key:string;image:boolean;model?:boolean;asset?:ProductionAsset}>();
  const [prior,setPrior]=useState<typeof preview>();
  const active=useRef<{cancel:boolean;token?:string}>();
  const urls=useRef(new Set<string>()),alive=useRef(false);
  const migrating=!!version&&!!priorVersion&&version!==priorVersion;
  const incompatible=!!requiredVersion&&requiredVersion!==version;
  const reviewed=migrating?{...intent,upgradeFrom:priorVersion}:intent;
  const key=JSON.stringify([base,revision,reviewed]);
  const ready=preview&&preview.key===key&&job?.stage==='ready';
  const discard=async(token:string)=>engineRequest(base+'/jobs/'+token,{},'DELETE').catch(()=>{});
  const forget=(value:typeof preview)=>{if(value){URL.revokeObjectURL(value.url);urls.current.delete(value.url);}};
  useEffect(()=>{
    alive.current=true;
    let closed=false;
    setStamp(undefined);setVersion(undefined);setError('');active.current=undefined;
    if(!preview?.asset){forget(preview);setPreview(undefined);setJob(undefined);}
    forget(prior);setPrior(undefined);
    engineRequest(base+'/status').then(s=>{if(!closed){setStamp(s.available?s.stamp:'');setVersion(s.version);}})
      .catch(()=>{if(!closed)setStamp('');});
    return ()=>{
      closed=true;alive.current=false;
      const current=active.current;
      if(current){current.cancel=true;if(current.token)void discard(current.token);}
      if(current===active.current)active.current=undefined;
    };
  },[base,refresh]);
  useEffect(()=>()=>{for(const url of urls.current)URL.revokeObjectURL(url);urls.current.clear();},[]);
  async function start(){
    if(busy||disabled||incompatible||!stamp)return;
    setBusy('render');onBusy(true);setError('');
    const ref:{cancel:boolean;token?:string}={cancel:false};
    const previous=active.current?.token;
    active.current=ref;
    if(compare&&preview){forget(prior);setPrior(preview);}
    else forget(preview);
    setPreview(undefined);setJob(undefined);
    try{
      if(previous)await discard(previous);
      if(ref.cancel)return;
      let next:Job=await engineRequest(base+'/jobs',{projectId,revision,stamp,intent:reviewed});
      ref.token=next.id;
      const path=base+'/jobs/'+next.id;
      while(!ref.cancel&&next.stage==='working'){
        setJob(next);
        await new Promise(done=>setTimeout(done,300));
        if(!ref.cancel)next=await engineRequest(path);
      }
      if(ref.cancel)return;
      if(next.stage!=='ready')throw Error(next.detail);
      const response=await fetch(path+'/preview',{headers:engineHeaders,cache:'no-store'});
      if(!response.ok)throw Error('Render expired. Render again.');
      const blob=await response.blob();
      const model=blob.type==='model/gltf-binary';
      if(!blob.size||blob.size>250*1024*1024||(model?blob.size>glbByteLimit||!validSceneModel(next.info?.model):
        !['video/mp4','image/png'].includes(blob.type)))throw Error('Check the render format.');
      if(ref.cancel)return;
      const url=URL.createObjectURL(blob);urls.current.add(url);
      setJob(next);setPreview({url,key,model,image:blob.type==='image/png'});
    }catch(e){if(!ref.cancel)setError(e.message);}
    finally{
      if(ref.cancel&&ref.token)await discard(ref.token);
      if(alive.current){onBusy(false);setBusy(undefined);}
    }
  }
  async function save(){
    if(busy||!ready||preview.asset||disabled)return;
    setBusy('save');onBusy(true);setError('');
    try{
      const next=await engineRequest(base+'/jobs/'+job.id+'/save',{revision});
      if(alive.current){setPreview({...preview,asset:next.asset});onSaved(next.library,next.asset);}
    }catch(e){
      if(alive.current){
        setError(e.message);
        // The review is transient. Allow a fresh render after its expiry.
        if(e.status===404||e.status===409||e.status===503)setJob({...job,stage:'failed'});
      }
    }
    finally{if(alive.current){onBusy(false);setBusy(undefined);}}
  }
  const view=(v:typeof preview)=>v.model?<Seed3dPreview url={v.url} format="glb" localReview/>:
    v.image?<img src={v.url} alt={ui('Preview')}/>:<video controls muted playsInline src={v.url}/>;
  return <section className="mk-render" data-testid={name}>
    {migrating&&<p role="status" data-testid="engine-version-change">
      {ui('Previous engine')} · {priorVersion==='unversioned'?ui('Unknown version'):priorVersion} → {version}
      {' · '}{ui('Check the new preview before saving. The earlier source and renders will stay in the Library.')}
    </p>}
    <div className="mk-render-actions">
      <button type="button" className="mt-apply" data-testid="engine-render" onClick={()=>void start()}
        disabled={!!busy||!stamp||disabled||incompatible||ready&&!preview.asset}>{label||ui('Render locally')}{migrating?' · '+version:''}</button>
      {!busy&&stamp!==undefined&&(!stamp||incompatible||error)&&!ready&&
        <button type="button" data-testid="engine-refresh" onClick={()=>setRefresh(n=>n+1)}>{ui('Check runtime again')}</button>}
      {busy==='render'&&<button type="button" data-testid="engine-cancel" onClick={()=>{
        const ref=active.current;if(!ref)return;ref.cancel=true;if(ref.token)void discard(ref.token);
      }}>{ui('Cancel')}</button>}
      {preview&&!preview.asset&&<button type="button" data-testid="engine-save" onClick={()=>void save()}
        disabled={!!busy||!ready||disabled}>{ui('Save to Library')}</button>}
      {preview?.asset&&<span role="status">{ui('Saved to Library')} · {preview.asset.name}</span>}
    </div>
    {stamp===undefined?<small role="status">{ui('Checking runtime…')}</small>:!stamp?
      <p role="status">{ui('Verify and enable the runtime in Engine Manager.')}</p>:
      version&&<small>{name==='stage-render'?'Blood':name==='motion-render'?'HyperFrames':'Bloodshot'} · {version}</small>}
    {stamp&&incompatible&&<small role="status">{ui('Use the matching runtime or save a new source revision with the current SDK.')} · {requiredVersion}</small>}
    {busy&&<div role="status">{busy==='save'?ui('Saving…'):ui(job?.detail||'Preparing')}
      <progress max="100" value={busy==='render'?job?.progress:undefined} aria-label={ui('Rendering')}/></div>}
    {error&&<p role="alert">{ui(error)}</p>}
    {(prior||preview)&&<div className="mk-compare">
      {prior&&<figure>{view(prior)}<figcaption>{ui('Previous')}</figcaption></figure>}
      {preview&&<figure data-testid="engine-preview">{view(preview)}<figcaption>
        {preview.model&&validSceneModel(job?.info?.model)?<>
          {job.info.model.max.map((n,i)=>(n-job.info.model.min[i]).toFixed(2)).join(' × ')} m · {ui('{0} triangles',job.info.model.triangles)}
        </>:<>{job?.metadata?.width} × {job?.metadata?.height}</>}
        {job?.metadata?.fps?' · '+Number(job.metadata.fps.toFixed(3))+' fps':''}
        {job?.metadata?.codec?' · '+job.metadata.codec:''} · {(job?.elapsed/1000).toFixed(1)}s
        {job?.info?.cache===true?' · '+ui('Cached build'):''}
        {!ready&&!preview.asset?' · '+ui('Settings changed. Render again.'):''}</figcaption></figure>}
    </div>}
  </section>;
}
