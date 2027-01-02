import {SceneDialog} from './SceneDialog';
import {presetFromPrompt} from '../../models/productionScene';
import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Box,Loader2,X} from 'lucide-react';
import {ui} from '../../i18n';
import type {ProductionLibrary} from '../../models/assets';
import type {ProductionMediaProposal} from '../../models/productionTools';
import {bloodshotPreset,isBloodshotPresetProposal} from '../../models/productionBloodshot';

type Props={
  proposal:ProductionMediaProposal;
  jobId:string;
  projectId:string;
  onClose:()=>void;
  onSaved?:(library:ProductionLibrary)=>void;
};
type Status={available:boolean;reason:string};
const headers={'X-MediaKie-Workshop':'1'};
const small='min-h-9 rounded-lg border border-neutral-700 px-3 text-sm font-medium text-neutral-200 hover:bg-neutral-800 disabled:opacity-40';
const primary='min-h-9 inline-flex items-center gap-2 justify-center rounded-lg bg-violet-600 px-3 text-sm font-semibold text-white hover:bg-violet-500 disabled:opacity-40';
async function failure(response:Response){
  const body=await response.json().catch(()=>null);
  return Error(typeof body?.error==='string'?body.error:'Bloodshot preview failed.');
}
export default function ProductionBloodshotDialog(props:Props){
  const {projectId,proposal,jobId,onClose,onSaved}=props;
  return presetFromPrompt(proposal.prompt)?<SceneDialog {...{projectId,onClose,onSaved}} receipt={{proposal,jobId}}/>:<CoastDialog {...props}/>;
}
function CoastDialog({proposal,jobId,projectId,onClose,onSaved}:Props){
  const [status,setStatus]=useState<Status|null>(null);
  const [busy,setBusy]=useState<'render'|'save'|null>(null);
  const [error,setError]=useState('');
  const [preview,setPreview]=useState<{blob:Blob;url:string}|null>(null);
  const [saved,setSaved]=useState(false);
  const videoRef=useRef<HTMLVideoElement>(null);
  const dialogRef=useRef<HTMLDialogElement>(null);
  const request=useRef<AbortController|null>(null);
  const source=useRef('');
  const base='/api/projects/'+encodeURIComponent(projectId);
  const endpoint=base+'/production/bloodshot';
  const valid=isBloodshotPresetProposal(proposal)&&proposal.projectId===projectId;
  useEffect(()=>{
    const dialog=dialogRef.current;
    dialog?.showModal();
    return ()=>dialog?.close();
  },[]);
  useEffect(()=>{
    const controller=new AbortController();
    setStatus(null);setPreview(null);setError('');setSaved(false);setBusy(null);
    fetch(endpoint+'/status',{headers,signal:controller.signal,cache:'no-store'})
      .then(async r=>{if(!r.ok)throw await failure(r);return await r.json();})
      .then((r:Status)=>{if(!controller.signal.aborted)setStatus({available:r.available===true,reason:typeof r.reason==='string'?r.reason:''});})
      .catch(e=>{if(!controller.signal.aborted)setError(e.message||'Bloodshot preview failed.');});
    return ()=>{
      controller.abort();request.current?.abort();request.current=null;
      if(source.current){URL.revokeObjectURL(source.current);source.current='';}
    };
  },[endpoint,proposal.id,jobId]);
  const render=async()=>{
    if(!valid||!status?.available||request.current||preview||saved)return;
    const controller=new AbortController();request.current=controller;
    setError('');setBusy('render');
    try{
      const response=await fetch(endpoint+'/render',{
        method:'POST',headers:{...headers,'Content-Type':'application/json'},
        body:JSON.stringify({proposal,jobId,confirmed:true}),signal:controller.signal,
      });
      if(!response.ok)throw await failure(response);
      const blob=await response.blob();
      if(blob.type!=='video/mp4'||blob.size<16||blob.size>32*1024*1024)throw Error('Bloodshot generated an invalid preview.');
      if(controller.signal.aborted)return;
      source.current=URL.createObjectURL(blob);
      setPreview({blob,url:source.current});
    }catch(e:any){if(!controller.signal.aborted)setError(e.message||'Bloodshot preview failed.');}
    finally{if(request.current===controller){request.current=null;setBusy(null);}}
  };
  const save=async()=>{
    if(!valid||!preview||request.current||saved)return;
    const controller=new AbortController();request.current=controller;
    setError('');setBusy('save');
    try{
      const response=await fetch(base+'/assets/import',{
        method:'POST',headers:{'Content-Type':'video/mp4',
          'x-library-revision':String(proposal.baseRevision),
          'x-file-name':encodeURIComponent('Bloodshot - Island Run - Previs.mp4'),
          'x-asset-tags':encodeURIComponent(JSON.stringify(['Bloodshot','Island Run','Previs']))},
        body:preview.blob,signal:controller.signal,
      });
      if(!response.ok)throw await failure(response);
      const library:ProductionLibrary=await response.json();
      if(library.schemaVersion!==1||library.revision!==proposal.baseRevision+1||!Array.isArray(library.assets))
        throw Error('The Library response could not be verified. Refresh the project.');
      if(controller.signal.aborted)return;
      setSaved(true);onSaved?.(library);
    }catch(e:any){if(!controller.signal.aborted)setError(e.message||'Bloodshot preview failed.');}
    finally{if(request.current===controller){request.current=null;setBusy(null);}}
  };
  function close(){if(busy==='save')return;request.current?.abort();onClose();}
  return createPortal(
    <dialog ref={dialogRef} aria-label={ui('Bloodshot Previs')} onCancel={e=>{e.preventDefault();close();}}
      className="m-auto w-[calc(100%_-_2rem)] max-w-[580px] max-h-[90vh] overflow-y-auto rounded-xl border border-neutral-700 bg-neutral-950 p-0 text-neutral-100 shadow-2xl backdrop:bg-black/70">
      <div className="flex items-center justify-between gap-3 border-b border-neutral-800 p-4">
        <div className="flex items-center gap-2"><Box size={18}/><h2 className="text-base font-semibold">{ui('Bloodshot Previs')}</h2></div>
        <button type="button" className="rounded-md p-1 hover:bg-neutral-800 disabled:opacity-40" aria-label={ui('Close')} onClick={close} disabled={busy==='save'}><X size={18}/></button>
      </div>
      <div className="space-y-4 p-4">
        <div>
          <h3 className="font-semibold">{bloodshotPreset.title}</h3>
          <p className="mt-1 text-sm text-neutral-400">{ui('Two aircraft over a coastal island, fixed camera and animation.')}</p>
          <div className="mt-2 text-xs text-neutral-300">{ui('{0} × {1} · {2} fps · {3} s',bloodshotPreset.width,bloodshotPreset.height,bloodshotPreset.fps,bloodshotPreset.seconds)} · {ui('Silent')}</div>
        </div>
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-sm text-amber-100">
          {ui('This is a fixed experimental preset, not a custom 3D scene. Camera and assets cannot be changed here. Render on this Mac first, then save to the Library only if you approve.')}
        </div>
        {!valid&&<p role="alert" className="text-sm text-rose-400">{ui('Review the fixed Bloodshot Coast proposal before rendering.')}</p>}
        {!status&&!error&&<p role="status" className="text-sm text-neutral-400">{ui('Checking local Bloodshot runtime…')}</p>}
        {status&&!status.available&&<p role="alert" className="text-sm text-amber-200">{ui(status.reason)}</p>}
        {preview&&<video ref={videoRef} className="aspect-video w-full rounded-lg bg-black" src={preview.url} controls playsInline preload="metadata"/>}
        {busy==='render'&&<p role="status" className="flex gap-2 text-sm text-neutral-300"><Loader2 className="animate-spin" size={16}/>{ui('Rendering on this Mac…')}</p>}
        {error&&<p role="alert" className="text-sm text-rose-400">{ui(error)}</p>}
        {saved&&<p role="status" className="text-sm text-emerald-400">{ui('Saved to Library')}</p>}
      </div>
      <div className="flex flex-wrap justify-end gap-2 border-t border-neutral-800 p-4">
        <button type="button" className={small} onClick={close} disabled={busy==='save'}>{busy==='render'?ui('Cancel render'):ui('Close')}</button>
        {!saved&&!preview&&<button type="button" className={primary} disabled={!valid||!status?.available||!!busy} onClick={render}>{ui('Render Previs')}</button>}
        {!saved&&preview&&<button type="button" className={primary} disabled={!!busy} onClick={save}>{busy==='save'&&<Loader2 size={16} className="animate-spin"/>}{ui('Save to Library')}</button>}
      </div>
    </dialog>,document.body
  );
}
