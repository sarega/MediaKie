import React,{createContext,useContext,useEffect,useRef,useState} from 'react';
import {ui} from '../../i18n';
import {createLocalId} from '../../lib/localId';
import {cinemaModels,localSceneVideo,noCinemaModel,sceneCinemaDraft,type CinemaMode} from '../../models/sceneCinema';
import type {ProductionAsset} from '../../models/assets';
import type {RegistryModel} from '../../models/registry';
import type {ProductionHandoff} from '../../models/productionToolDispatch';
import {engineRequest} from '../engines/EngineRender';

export const CinemaReview=createContext<{models:readonly RegistryModel[];
  open:(projectId:string,draft:ProductionHandoff)=>void}>(undefined);
export async function verifySceneReference(projectId:string,revision:number,a:ProductionAsset,mode:CinemaMode){
  const checked=await engineRequest('/api/projects/'+encodeURIComponent(projectId)+'/production/scene-reference',
    {projectId,revision,assetId:a.id,digest:a.contentDigest,mode});
  if(checked.assetId!==a.id||checked.digest!==a.contentDigest)throw Error('Source media changed.');
  return checked.frames as string[]|undefined;
}
export function CinemaReference({asset,projectId,revision,close}:{asset:ProductionAsset;projectId:string;revision:number;close:()=>void}){
  const host=useContext(CinemaReview);
  const [mode,pick]=useState<CinemaMode>('reference'),[model,select]=useState('');
  const [prompt,write]=useState(''),[error,warn]=useState(''),[busy,lock]=useState(false);
  const alive=useRef(false);
  useEffect(()=>{alive.current=true;return ()=>{alive.current=false;};},[]);
  if(!host||!localSceneVideo(asset,projectId))return null;
  const options=cinemaModels(host.models,asset,mode);
  const selected=options.find(m=>m.logicalId===model)??options[0];
  const send=async()=>{
    if(!selected||!prompt.trim()||busy)return;
    lock(true);warn('');
    try{
      const frames=await verifySceneReference(projectId,revision,asset,mode);
      if(!alive.current)return;
      const draft=sceneCinemaDraft(projectId,asset,selected,mode,prompt,createLocalId(),frames);
      host.open(projectId,draft);close();
    }catch(e){if(alive.current)warn(e.message);}
    finally{if(alive.current)lock(false);}
  };
  return <details data-testid="scene-cinema" className="w-full space-y-2 rounded-lg border border-neutral-700 p-3 text-sm">
    <summary className="cursor-pointer font-semibold">{ui('Use this shot in Cinema')}</summary>
    <p>{asset.name} · {asset.metadata.duration.toFixed(2)} s</p>
    <div className="flex flex-wrap gap-2">{(['reference','frames'] as const).map(key=>
      <button type="button" disabled={busy} key={key} data-testid={'cinema-'+key} aria-pressed={mode===key}
        className="min-h-9 rounded border px-3 aria-pressed:border-violet-400 aria-pressed:text-violet-300"
        onClick={()=>{pick(key);warn('');}}>{ui(key==='frames'?'Start + End':'Reference video')}</button>)}</div>
    {mode==='frames'&&<small>{ui('Only the endpoints carry framing. Intermediate camera motion is not sent.')}</small>}
    {selected?<label className="block">{ui('Video model')}
      <select data-testid="cinema-model" disabled={busy} className="block min-h-9 w-full rounded bg-neutral-800 p-2"
        value={selected.logicalId} onChange={e=>select(e.target.value)}>
        {options.map(m=><option key={m.logicalId} value={m.logicalId}>{m.name}</option>)}
      </select></label>:<p role="status">{ui(noCinemaModel)}</p>}
    <label className="block">{ui('Shot prompt')}
      <textarea value={prompt} rows={2} maxLength={2000} data-testid="cinema-prompt" disabled={busy}
        className="block w-full rounded bg-neutral-800 p-2" onChange={e=>write(e.target.value)}/>
    </label>
    <p>{ui('Opens an editable Video draft. Review the model, inputs and cost before generating.')}</p>
    {error&&<p role="alert">{ui(error)}</p>}
    <button data-testid="cinema-open" className="min-h-9 rounded bg-violet-600 px-3 disabled:opacity-50" type="button"
      onClick={()=>void send()} disabled={busy||!selected||!prompt.trim()}>{ui('Review in Video')}</button>
  </details>;
}
