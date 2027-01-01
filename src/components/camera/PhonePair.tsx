import React,{useEffect,useMemo,useRef,useState} from 'react';
import {Check,FolderOpen,QrCode,Unplug} from 'lucide-react';
import {ui,useLanguage} from '../../i18n';
import {generateQrCode} from '../../lib/qrcode';
import type {CameraSession} from '../../models/cameraTake';
import type {CameraTransfer} from '../../models/cameraTiming';
import {cameraRequest,PhoneBridge,type CameraStats,type LiveStatus,type Network} from './phoneBridge';

type Props={
  project:string;connected:boolean;busy:boolean;
  receive:(stream:MediaStream)=>void;lost:()=>void;decoded:()=>void;
  status:()=>LiveStatus;command:(start:boolean)=>void;
  bridge:React.MutableRefObject<PhoneBridge|undefined>;
  transfer:(value:CameraTransfer)=>void;
};
const local='127.0.0.1';

export function PhonePair(props:Props){
  const {project,connected,busy}=props,language=useLanguage();
  const [networks,setNetworks]=useState<Network[]>([]);
  const [address,setAddress]=useState('');
  const [room,setRoom]=useState<CameraSession>();
  const [cert,setCert]=useState<CameraSession['certificate']>();
  const [working,setWorking]=useState(false);
  const [error,setError]=useState('');
  const [quality,setQuality]=useState<CameraStats>({});
  const [clock,setClock]=useState(Date.now());
  const link=props.bridge;
  const latest=useRef(props);latest.current=props;
  const qr=useMemo(()=>room?.url?generateQrCode(room.url):undefined,[room?.url]);
  const active=useRef(true);
  const close=()=>{
    const old=link.current;link.current=undefined;old?.close();
    setRoom(undefined);
  };
  useEffect(()=>{
    let cancelled=false;
    active.current=true;
    cameraRequest(project,'networks').then(items=>{
      if(!cancelled){setNetworks(items);setAddress(items[0]?.address||'');}
    }).catch(e=>{if(!cancelled)setError(e.message);});
    const leave=()=>link.current?.close();
    window.addEventListener('pagehide',leave);
    return ()=>{
      cancelled=true;active.current=false;
      window.removeEventListener('pagehide',leave);
      leave();link.current=undefined;
    };
  },[project]);
  useEffect(()=>{
    if(!room||room.approved)return;
    setClock(Date.now());
    const timer=setInterval(()=>setClock(Date.now()),1000);
    return ()=>clearInterval(timer);
  },[room?.id,room?.approved]);
  const run=async(fn:()=>Promise<void>)=>{
    setWorking(true);setError('');
    try{await fn();}catch(e){setError(e.message);}finally{setWorking(false);}
  };
  const start=()=>run(async()=>{
    if(address!==local){
      const value=await cameraRequest(project,'prepare',{address});
      if(!active.current)return;
      if(value.certificate&&value.certificate.fingerprint!==cert?.fingerprint){setCert(value.certificate);return;}
    }
    const bridge=new PhoneBridge(project,{
      update:room=>{setRoom(room);if(room.transfer)latest.current.transfer(room.transfer);},
      ended:value=>{setRoom(undefined);if(value)latest.current.transfer(value);},
      receive:s=>latest.current.receive(s),lost:()=>{setQuality({});latest.current.lost();},
      decoded:()=>latest.current.decoded(),
      quality:next=>setQuality(prev=>prev.dropped===next.dropped&&prev.rtt===next.rtt?prev:next),
      failed:message=>{setError(message);setRoom(undefined);},
      current:()=>latest.current.status(),command:start=>latest.current.command(start),
    });
    link.current=bridge;
    await bridge.start(address,language);
  });
  return <div className={'cd-pair'+(connected?' is-live':'')}>
    {!room?<div className="cd-setup">
      <h3>{ui('Phone via Wi-Fi')}</h3>
      <label>{ui('Mac network')}
        <select data-testid="camera-network" value={address} disabled={working} onChange={e=>{
          setAddress(e.target.value);setCert(undefined);setError('');
        }}>
          {networks.map(n=><option key={n.address} value={n.address}>
            {n.address===local?ui('This Mac only · test'):n.address+' · '+n.name}
          </option>)}
        </select>
      </label>
      {address!==local?<p>{ui('Connect both devices to the same private network. Safari needs trusted HTTPS to use the camera.')}</p>:
        <p>{ui('Local test only. Choose a Wi-Fi address to connect a phone.')}</p>}
      {cert&&<div className="cd-cert">
        <b>{ui('Temporary camera certificate')}</b>
        <p>{ui('AirDrop the .cer from this Mac. Compare the SHA-256 fingerprint on the iPhone before installing.')}</p>
        <code>{cert.fingerprint}</code>
        <details>
          <summary>{ui('Set up trust on iPhone')}</summary>
          <p>{ui('In Settings, open Profile Downloaded and check the details. Only install a matching certificate. Under General → About → Certificate Trust Settings, enable this Kai Camera certificate.')}</p>
          <p>{ui('Trust applies across the device. Remove the profile in General → VPN & Device Management after shooting. You can also use Mac camera mode without installing a certificate.')}</p>
          <p>{ui('Expires')} · {new Date(cert.expires).toLocaleString()}</p>
        </details>
        <button type="button" className="cd-btn" disabled={working} onClick={()=>run(async()=>{
          await cameraRequest(project,'certificate',{address,fingerprint:cert.fingerprint});
        })}><FolderOpen size={16}/>{ui('Show .cer in Finder')}</button>
      </div>}
      <button type="button" className="cd-btn cd-primary" disabled={!address||working} data-testid="camera-pair" onClick={start}>
        <QrCode size={18}/>{working?ui('Preparing…'):address===local||cert?ui('Show QR code'):ui('Prepare Wi-Fi link')}
      </button>
    </div>:<>
      {room.url?<div className="cd-scan">
        {qr&&<svg data-testid="camera-qr" viewBox={'0 0 '+qr.size+' '+qr.size} shapeRendering="crispEdges" aria-label={ui('Camera QR code')} role="img">
          <rect width={qr.size} height={qr.size} fill="white"/><path d={qr.svgPath} fill="#101920"/>
        </svg>}
        <div>
          <h3>{address===local?ui('This Mac only · test'):ui('Scan with iPhone')}</h3>
          <p>{ui('Open in Safari. Check the six digits on both screens before approving.')}</p>
          <p>{ui('One device')} · {Math.max(0,Math.ceil((room.expires-clock)/1000))}s</p>
          <button className="cd-btn" type="button" onClick={()=>run(async()=>navigator.clipboard.writeText(room.url))} data-testid="camera-copy-link">{ui('Copy link')}</button>
          {address===local&&<code data-testid="camera-local-link">{room.url}</code>}
        </div>
      </div>:!room.approved?<div className="cd-setup">
        <h3>{room.device} · {ui('Compare the six digits on both screens.')}</h3>
        <strong data-testid="camera-match">{room.match}</strong>
        <button type="button" className="cd-btn cd-primary" disabled={working} onClick={()=>run(()=>link.current.approve(room.match))} data-testid="camera-approve">
          <Check size={18}/>{ui('Match & approve')}
        </button>
      </div>:<div className="cd-device">
        <b>{room.device} · {address}</b>
        {connected&&<small>{quality.rtt!==undefined&&ui('Network RTT {0} ms',quality.rtt)}
          {quality.rtt!==undefined&&quality.dropped!==undefined?' · ':''}
          {quality.dropped!==undefined&&ui('{0} frames dropped',quality.dropped)}</small>}
        {!connected&&<p role="status" data-testid="camera-phone-status">{room.status==='denied'?ui('Camera or mic denied on the phone. Check permissions or switch off the mic and retry.'):
          room.status==='requesting'?ui('Allow camera access on the phone.'):room.status==='error'?ui('Check the phone and try the camera again.'):
          ui('Tap Start camera on the phone. Keep the page open.')}</p>}
      </div>}
      <button type="button" disabled={busy||working} className="cd-btn" data-testid="camera-unpair" onClick={close}>
        <Unplug size={15}/>{room.match&&!room.approved?ui('Reject'):ui('Disconnect camera')}
      </button>
    </>}
    {error&&<p role="alert" className="cd-warn">{ui(error)}</p>}
  </div>;
}
