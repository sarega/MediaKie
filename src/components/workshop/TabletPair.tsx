import React,{useEffect,useMemo,useRef,useState} from 'react';
import {Check,Tablet,X} from 'lucide-react';
import {ui,useLanguage} from '../../i18n';
import {ToggleSwitch} from '../../ui/ToggleSwitch';
import {generateQrCode} from '../../lib/qrcode';
import {type DesignItem,designVersion} from '../../models/workshopDesign';
import {type SketchBatch,type TabletSession} from '../../models/tabletSketch';
import {fullArtwork,paintDesignBase} from './designRender';

type Props={projectId:string;item:DesignItem;prepare:(item:DesignItem)=>Promise<number>;
  load:(id:string)=>Promise<HTMLCanvasElement>;apply:(batch:SketchBatch)=>Promise<void>;close:()=>void};
type Network={address:string;name:string};
export function TabletPair({projectId,item,prepare,load,apply,close}:Props) {
  const dialog=useRef<HTMLDialogElement>(null),alive=useRef(false),session=useRef<string>();
  const language=useLanguage(),v=designVersion(item);
  const [networks,list]=useState<Network[]>([]),[network,pick]=useState(''),[share,permission]=useState(false);
  const [device,update]=useState<TabletSession>(),[busy,lock]=useState(false),[error,warn]=useState('');
  const [copied,setCopied]=useState(false),[preview,show]=useState(''),[received,count]=useState(0);
  const sequence=useRef(0),batch=device?.pending[0];
  const qr=useMemo(()=>device?.url?generateQrCode(device.url):null,[device?.url]);
  const endpoint='/api/projects/'+encodeURIComponent(projectId)+'/workshop-tablet';
  async function call(action:string,more:Record<string,unknown>={}){
    const resp=await fetch(endpoint,{method:'POST',headers:{'X-MediaKie-Workshop':'1','Content-Type':'application/json'},
      body:JSON.stringify({action,id:session.current,...more}),keepalive:action==='close'});
    const data=await resp.json();
    if(!resp.ok)throw Object.assign(Error(data.error),{status:resp.status});
    return data;
  }
  const end=()=>{
    if(session.current)void call('close').catch(()=>{});
    session.current=undefined;
  };
  useEffect(()=>{
    alive.current=true;dialog.current?.showModal();
    void call('networks').then((rows:Network[])=>{if(alive.current){list(rows);pick(rows[0]?.address??'');}})
      .catch(e=>{if(alive.current)warn(e.message);});
    window.addEventListener('pagehide',end);
    return ()=>{window.removeEventListener('pagehide',end);alive.current=false;end();};
  },[]);
  const authorized=device?.approved;
  const poll=async()=>{
    const id=session.current,seq=++sequence.current;
    if(!id)return;
    try{
      const state=await call('pulse');
      if(alive.current&&id===session.current&&seq===sequence.current)update(state);
    }catch(e){
      if(alive.current&&id===session.current&&seq===sequence.current){
        warn(e.message);
        if([403,404,410].includes(e.status)){update(undefined);end();}
      }
    }
  };
  useEffect(()=>{
    if(!device||busy)return;
    const timer=setInterval(poll,1200);
    return ()=>clearInterval(timer);
  },[busy,device?.id]);
  const render=async(entry?:SketchBatch)=>{
    const base=await paintDesignBase(v,load);
    const full=fullArtwork(base,[...v.strokes,...(entry?.strokes??[])],v.moon);
    const small=document.createElement('canvas');small.width=768;small.height=512;
    small.getContext('2d').drawImage(full,0,0,768,512);
    return small.toDataURL('image/jpeg',.82);
  };
  useEffect(()=>{
    let valid=true;show('');
    if(batch||share&&!device)render(batch).then(url=>{if(valid)show(url);}).catch(e=>{if(valid)warn(e.message);});
    return ()=>{valid=false;};
  },[v,batch?.id,share,device?.id]);
  async function run(job:()=>Promise<void>){
    if(busy)return;
    sequence.current++;warn('');lock(true);
    try{await job();}catch(e){if(alive.current)warn(e.message);}finally{if(alive.current)lock(false);}
  }
  const start=()=>run(async()=>{
    const revision=await prepare(item);
    if(!alive.current)return;
    const paired=await call('start',{itemId:item.id,versionId:v.id,language,revision,address:network,
      ...(share?{preview:await render()}:{})});
    session.current=paired.id;
    if(!alive.current){end();return;}
    update(paired);
  });
  const decide=(accept:boolean)=>run(async()=>{
    if(accept)await apply(batch);
    if(!alive.current)return;
    const current=await call(accept?'accept':'discard',{batch:batch.id});
    update(current);
    if(accept){
      count(received+batch.strokes.length);
      if(share)update(await call('preview',{preview:await render(batch)}));
    }
  });
  return <dialog ref={dialog} className="dw-dialog dw-tablet" data-testid="tablet-pair" aria-label={ui('Draw on iPad')}
    onCancel={e=>{e.preventDefault();if(!busy)close();}}>
    <div className="dw-heading"><h3><Tablet size={20}/>{ui('Draw on iPad')} · {item.name} · v{v.number}</h3>
      <button type="button" aria-label={ui('Close')} disabled={busy} onClick={close}><X size={17}/></button></div>
    {error&&<p role="alert" className="dw-error">{ui(error)}</p>}
    {!device?<><p>{ui('On the same trusted Wi-Fi, scan the QR code with the iPad. Only this draft can receive strokes.')}</p>
      <p className="dw-help">{ui('This temporary HTTP connection is not encrypted. Keep private artwork off shared networks.')}</p>
      <label>{ui('Local network')}<select data-testid="tablet-network" value={network} onChange={e=>pick(e.target.value)}>
        {networks.map(n=><option key={n.address} value={n.address}>{n.address==='127.0.0.1'?ui('This computer only'):n.name} · {n.address}</option>)}
      </select></label>
      <div className="dw-row"><span>{ui('Share a flattened board preview')}</span>
        <ToggleSwitch label={ui('Share a flattened board preview')} checked={share} disabled={busy} onChange={permission}/></div>
      {share&&preview&&<img className="wt-thumb" src={preview} alt={ui('Shared preview')}/>}
      <button type="button" className="dw-primary" data-testid="start-tablet" disabled={busy||!network||share&&!preview}
        onClick={start}>{ui('Start pairing')}</button>
    </>:<>
      {!authorized&&!device.match&&<div className="wt-setup">
        {qr&&<svg viewBox={'0 0 '+qr.size+' '+qr.size} shapeRendering="crispEdges" aria-label={ui('Drawing QR code')} role="img">
          <rect width={qr.size} height={qr.size} fill="white"/><path d={qr.svgPath} fill="#0c1316"/>
        </svg>}
        <div><p>{ui('Open Camera on the iPad and scan. Keep this window open.')}</p>
          <p className="dw-help">{device.host} · {ui('Expires at {0}',new Date(device.expires).toLocaleTimeString())}</p>
          <details><summary>{ui('One-time link')}</summary>
            <input type="text" readOnly data-testid="tablet-url" value={device.url} aria-label={ui('One-time link')} onFocus={e=>e.target.select()}/>
            <button type="button" onClick={()=>void navigator.clipboard.writeText(device.url).then(()=>setCopied(true)).catch(()=>warn('Select and copy the link.'))}>
              {copied?ui('Copied'):ui('Copy link')}</button></details>
        </div></div>}
      {!authorized&&device.match&&<>
        <strong data-testid="tablet-code">{device.match}</strong>
        <p>{ui('Allow only when the iPad shows the same six digits.')}</p>
        <button type="button" data-testid="tablet-allow" disabled={busy} className="dw-primary"
          onClick={()=>run(async()=>update(await call('allow',{match:device.match})))}>{ui('Allow this iPad')}</button>
      </>}
      {authorized&&<>
        <div className="dw-row"><b data-testid="tablet-live">{Date.now()-device.lastSeen>8000?ui('Waiting to reconnect'):ui('Connected')}</b>
          <small>{ui('Expires at {0}',new Date(device.expires).toLocaleTimeString())}</small></div>
        <p>{ui('{0} strokes accepted · {1} batches waiting',received,device.pending.length)}</p>
        {batch?<><p>{ui('Review {0} new strokes on your draft.',batch.strokes.length)}</p>
          {preview&&<img className="wt-thumb" src={preview} alt={ui('Incoming drawing')}/>}
          <div className="dw-row"><button type="button" data-testid="tablet-discard" disabled={busy} onClick={()=>decide(false)}>{ui('Discard this batch')}</button>
            <button type="button" className="dw-primary" data-testid="tablet-accept" disabled={busy||!preview} onClick={()=>decide(true)}>
              <Check size={16}/>{ui('Add strokes to draft')}</button></div></>:
          <p className="dw-help">{ui('Draw on the iPad and tap Send strokes. Each batch is one undo step.')}</p>}
      </>}
      {!!batch&&<small>{ui('Disconnecting discards batches you have not added.')}</small>}
      <button type="button" data-testid="tablet-stop" disabled={busy} onClick={close}>{ui('Disconnect and close')}</button>
    </>}
  </dialog>;
}
