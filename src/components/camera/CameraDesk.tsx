import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Camera,Check,Clapperboard,Film,FolderInput,Headphones,MapPin,Mic,MicOff,Play,RotateCcw,Smartphone,Square,Unplug,Video,X} from 'lucide-react';
import type {ProductionAsset,ProductionSequence} from '../../models/assets';
import {cameraCue,cameraMaxBytes,cameraSlate,type CameraOrigin,type CameraSave,type CameraUse} from '../../models/cameraTake';
import {cameraBounds,cameraEdit,cameraPlacement,cameraProblem,editFrame,type CameraEdit,type CameraTransfer} from '../../models/cameraTiming';
import {clipDuration} from '../../models/sequence';
import {CameraReview,CameraMonitor,Numeric,type GuideChoice} from './CameraReview';
import {frameToTimecode} from '../../models/timebase';
import {audible,audioTrackKey} from '../../models/sessionPlayback';
import {ui} from '../../i18n';
import {ToggleSwitch} from '../../ui/ToggleSwitch';
import {PhonePair} from './PhonePair';
import {useCameraFeed} from './useCameraFeed';
import {recordCamera,type Recording,type SavedInput} from './cameraRecorder';
import type {LiveStatus,PhoneBridge} from './phoneBridge';
import './cameraDesk.css';

type Props={
  project:string;sequenceId:string;sequence:ProductionSequence;time:number;assets:ProductionAsset[];
  save:CameraSave;
  apply:(item:ProductionAsset,mode:CameraUse)=>Promise<void>;
  direct?:(item:ProductionAsset,intent:'keep'|'replace'|'location')=>void;
  close:()=>void;
};
const timer=(ms:number)=>'00:'+String(Math.floor(ms/1000)).padStart(2,'0');
const label=(source:CameraOrigin)=>source==='camera'?ui('Mac / iPhone'):source==='phone'?ui('Phone via Wi-Fi'):ui('Import video');
const pad=(n:number)=>String(n).padStart(2,'0');
function Devices({items,id,setId,kind}:{items:MediaDeviceInfo[];id:string;setId:(v:string)=>void;kind:'videoinput'|'audioinput'}){
  const choices=items.filter(d=>d.kind===kind&&d.deviceId);
  const name=kind==='videoinput'?ui('Camera'):ui('Microphone device');
  return <label>{name}<select value={id} onChange={e=>setId(e.target.value)} data-testid={'camera-'+kind}>
    <option value="">{ui('System default')}</option>
    {id&&!choices.some(d=>d.deviceId===id)&&<option value={id}>{ui('Selected device unavailable')}</option>}
    {choices.map((d,i)=><option key={d.deviceId} value={d.deviceId}>{d.label||name+' '+(i+1)}</option>)}
  </select></label>;
}

export function CameraDesk({project,sequenceId,sequence,time,assets,save,apply,direct,close}:Props){
  const dialog=useRef<HTMLDialogElement>(null);
  const [source,setSource]=useState<CameraOrigin>('camera');
  const [mic,setMic]=useState(true);
  const [cameraId,setCameraId]=useState(''),[micId,setMicId]=useState('');
  const [limit,setLimit]=useState<30|45>(30);
  const [guide,setGuide]=useState('');
  const [zero,setZero]=useState(Math.round(time*sequence.fps));
  const [range,setRange]=useState(45);
  const [countIn,setCountIn]=useState(0),[count,setCount]=useState(0);
  const [loop,setLoop]=useState(false),[hybrid,setHybrid]=useState(false);
  const [transfer,setTransfer]=useState<CameraTransfer>();
  const original=useRef('');
  const bridge=useRef<PhoneBridge>(undefined);
  const rehearsal=useRef<HTMLAudioElement>(undefined),timerId=useRef<ReturnType<typeof setInterval>>(undefined);
  const generation=useRef(0);
  const [draft,setDraft]=useState<CameraEdit>();
  const [reviewId,setReviewId]=useState('');
  const [error,setError]=useState(''),[notice,setNotice]=useState('');
  const [phase,setPhase]=useState<LiveStatus['phase']>('idle');
  const [elapsed,setElapsed]=useState(0);
  const [retry,setRetry]=useState<SavedInput>();
  const [placing,setPlacing]=useState(false);
  const [discard,setDiscard]=useState(false);
  const [confirmed,setConfirmed]=useState('');
  const recorder=useRef<Recording>(null);
  const pending=useRef(false);
  const ticker=useRef<ReturnType<typeof setInterval>>(undefined);
  const player=useRef<HTMLVideoElement>(null);
  const feed=useCameraFeed(()=>recorder.current?.stop(true));
  const live=source!=='import';
  const recording=phase==='recording';
  const counting=phase==='countdown',practicing=phase==='rehearsal';
  const busy=recording||counting||practicing||phase==='starting'||phase==='saving'||placing;
  const disabled=busy||!!retry;
  const takes=React.useMemo(()=>assets.filter(a=>a.cameraTake?.sequenceId===sequenceId&&
    (!sequence.binAssetIds||sequence.binAssetIds.includes(a.id))).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)),
    [assets,sequence.binAssetIds,sequenceId]);
  const item=takes.find(a=>a.id===reviewId);
  const take=item?.cameraTake;
  const edit=take&&(draft??cameraEdit(item));
  const cuts=take?cameraPlacement(sequence,item,edit):[];
  const cut=!!cuts.length;
  const needsReview=take&&edit.angle==='live'&&(take.interrupted||take.gaps.length>0);
  const issue=take&&cameraProblem(item,edit,assets,sequence);
  const reviewing=take&&edit.angle==='phone';
  const current=take&&cameraBounds(item,edit,assets).media;
  const pendingFile=transfer&&!['received','failed','cancelled'].includes(transfer.phase);
  const useHybrid=source==='phone'&&hybrid;
  const stamp=(frame:number)=>frameToTimecode(frame,sequence.fps,sequence.dropFrame);
  const playhead=Math.max(0,Math.round(time*sequence.fps));
  const anchor=guide&&live?zero:playhead;
  const cues:GuideChoice[]=sequence.audio.flatMap(clip=>{
    const asset=assets.find(a=>a.id===clip.assetId);
    if(!asset||!clip.volume||!audible(clip,sequence))return [];
    return [{clip,asset,label:audioTrackKey(clip)+' · '+asset.name+' · '+stamp(Math.round(clip.offset*sequence.fps))}];
  });
  const chosen=cues.find(c=>c.clip.id===guide);
  const target=chosen&&cameraCue(chosen.clip,anchor/sequence.fps,sequence.fps);
  const cue=target&&{...target,url:chosen.asset.url,id:guide,remaining:Math.min(range,limit,target.remaining)};
  const chooseGuide=(id:string)=>{
    const c=cues.find(c=>c.clip.id===id)?.clip;
    setGuide(id);setRange(limit);
    setZero(!c||cameraCue(c,playhead/sequence.fps,sequence.fps)?playhead:Math.ceil(c.offset*sequence.fps-1e-6));
  };
  const releasePractice=()=>{
    clearInterval(timerId.current);rehearsal.current?.pause();rehearsal.current=undefined;
  };
  const stopPractice=()=>{
    ++generation.current;pending.current=false;releasePractice();setPhase('idle');setElapsed(0);
  };
  const practice=async()=>{
    if(practicing){stopPractice();return;}
    if(!cue||disabled||pending.current)return;
    const audio=rehearsal.current=new Audio(cue.url);
    pending.current=true;setPhase('rehearsal');setError('');
    audio.volume=cue.volume;audio.playbackRate=cue.rate;audio.currentTime=cue.start;
    const failure=()=>{if(audio===rehearsal.current){stopPractice();setError('The guide could not play. Check the audio on the Mac.');}};
    const tick=()=>{
      if(audio!==rehearsal.current)return;
      const seconds=Math.max(0,(audio.currentTime-cue.start)/cue.rate);
      setElapsed(1000*seconds);
      if(!audio.ended&&seconds<cue.remaining)return;
      if(!loop){stopPractice();return;}
      audio.currentTime=cue.start;void audio.play().catch(failure);
    };
    audio.onended=tick;timerId.current=setInterval(tick,35);await audio.play().catch(failure);
  };
  const progress=(v:CameraTransfer)=>{
    setTransfer(prev=>prev?.id===v.id&&prev.received===v.received&&prev.phase===v.phase?prev:v);
    if(v.phase!=='received'||v.id===original.current)return;
    original.current=v.id;
    void save({kind:'refresh',id:v.id}).then(a=>{
      if(a?.cameraTake?.master?.only&&!pending.current)setReviewId(a.id);
    }).catch(e=>{original.current='';setError(e.message);});
  };
  useEffect(()=>{
    const el=dialog.current;
    el.showModal();
    return ()=>{++generation.current;releasePractice();el.close();clearInterval(ticker.current);recorder.current?.stop(true);};
  },[]);
  useEffect(()=>{if(source==='camera')feed.scan();},[source,feed.scan]);
  const clear=()=>{
    setError('');setNotice('');setDiscard(false);setConfirmed('');setElapsed(0);setPhase('idle');setDraft(undefined);
  };
  const review=(id:string)=>{
    if(pending.current||disabled)return;
    clear();setReviewId(id);
  };
  const choose=(next:CameraOrigin)=>{
    if(pending.current||disabled)return;
    if(source!==next)feed.disconnect();
    clear();setReviewId('');setSource(next);
  };
  const failed=(reason:string)=>{
    pending.current=false;recorder.current=null;clearInterval(ticker.current);
    setPhase('error');setError(reason);
  };
  const submit=async(input:SavedInput)=>{
    pending.current=true;recorder.current=null;clearInterval(ticker.current);
    setPhase('saving');setError('');setDiscard(false);
    try{
      const asset=await save({kind:'receive',...input});
      pending.current=false;setRetry(undefined);setPhase('saved');setReviewId(asset.id);
    }catch(e){
      if(input.slate.source!=='import')setRetry(input);
      failed(e.message);
    }
  };
  const loadFile=(f:File)=>{
    if(!f||pending.current||disabled)return;
    clear();setReviewId('');
    if(f.size>cameraMaxBytes){failed('Media exceeds the 250 MB import limit');return;}
    const ext=f.name.split('.').pop().toLowerCase();
    const mime=({mov:'video/quicktime',mp4:'video/mp4',m4v:'video/mp4',webm:'video/webm'})[ext];
    if(!mime||!f.size){failed('Choose a playable MP4, MOV or WebM video.');return;}
    void submit({slate:cameraSlate(sequence,sequenceId,time,'import',limit),
      blob:f.type===mime?f:f.slice(0,f.size,mime),name:f.name});
  };
  const available=live&&feed.ready&&!disabled&&!item&&(!guide||cue&&cue.remaining*sequence.fps>=1)&&
    !(useHybrid&&pendingFile);
  const command=async(start:boolean)=>{
    if(!start){
      if(counting||practicing)stopPractice();
      else if(phase==='starting'&&useHybrid){bridge.current?.end(true);stopPractice();}
      else recorder.current?.stop();
      return;
    }
    if(!available||pending.current||!feed.receiving())return;
    pending.current=true;player.current?.pause();setReviewId('');clear();setPhase('starting');
    const run=++generation.current;
    const phone=bridge.current;
    const wait=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));
    try{
      if(useHybrid)await save({kind:'prepare'});
      if(run!==generation.current)return;
      if(countIn){
        setPhase('countdown');
        for(let i=countIn;i>0;i--){
          setCount(i);await wait(1000);
          if(run!==generation.current)return;
        }
        setPhase('starting');
      }
      if(!feed.receiving())throw Error('Wait for live video before recording.');
      const slate=cameraSlate(sequence,sequenceId,anchor/sequence.fps,source,limit,cue?.id);
      if(cue){
        slate.cueStart=cue.start;slate.cueAssetId=chosen.asset.id;slate.cueRate=cue.rate;
        slate.rangeFrames=Math.floor(cue.remaining*sequence.fps+1e-6);
      }
      if(useHybrid){
        if(!phone)throw Error('Check the phone and try the camera again.');
        slate.hybrid=true;
        await phone.arm(slate);
        await wait(450);
        if(run!==generation.current){phone.end(true);return;}
        if(!feed.receiving())throw Error('Wait for live video before recording.');
      }
      const dropped=phone?.stats.dropped??0;
      recorder.current=recordCamera(feed.stream,slate,cue,{
        receiving:feed.receiving,
        recording:()=>{
          if(useHybrid)phone.begin();
          setPhase('recording');
          ticker.current=setInterval(()=>setElapsed(recorder.current?.elapsed()||0),150);
        },
        saving:()=>{
          if(useHybrid)phone.end(!!slate.interrupted);
          if(phone?.stats.dropped!==undefined)slate.dropped=Math.max(0,phone.stats.dropped-dropped);
          if(phone?.stats.rtt!==undefined)slate.rttMs=phone.stats.rtt;
          clearInterval(ticker.current);setElapsed(recorder.current?.elapsed()||0);setPhase('saving');
        },
        finish:submit,fail:message=>{if(useHybrid)phone.end(true);failed(message);},warn:setNotice,
      });
    }catch(e){
      if(run!==generation.current)return;
      if(useHybrid){phone?.end(true);setTransfer(undefined);}
      failed(e.name==='Error'?e.message:'Could not start recording. Check the camera and try again.');
    }
  };
  const status=():LiveStatus=>({phase,ready:!!available&&!pending.current,audio:feed.audio,
    ms:recorder.current?.elapsed()||elapsed,limit,hybrid:useHybrid,count});
  const saveTiming=(value:CameraEdit)=>save({kind:'timing',id:take.id,version:take.editVersion??0,edit:value});
  const useTake=async(mode?:CameraUse|'keep'|'replace'|'location',value=edit)=>{
    if(!item||pending.current||disabled)return;
    pending.current=true;setPlacing(true);setError('');player.current?.pause();
    try{
      const updated=draft||!mode?await saveTiming(value):item;
      setDraft(undefined);
      if(mode){
        if(pendingFile&&bridge.current)bridge.current.keepTransfer(()=>save({kind:'refresh',id:transfer.id}));
        if(mode==='keep'||mode==='replace'||mode==='location')direct?.(updated,mode);
        else await apply(updated,mode);
      }else setNotice('Take settings saved.');
    }catch(e){setError(e.message);}finally{pending.current=false;setPlacing(false);}
  };
  const reviewProps=item&&{project,item,sequence,assets,takes,choices:cues,value:edit,player,disabled,
    change:(v:CameraEdit)=>{setNotice('');setDraft(v);},save:(v:CameraEdit)=>void useTake(undefined,v),error:setError};
  const download=()=>{
    const a=document.createElement('a');
    a.href=URL.createObjectURL(retry.blob);
    a.download='Take-'+retry.slate.id+(retry.blob.type==='video/webm'?'.webm':'.mp4');
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
  };
  const requestClose=()=>{
    if(pending.current||busy)return;
    if(retry){setDiscard(true);return;}
    if(pendingFile&&bridge.current)bridge.current.keepTransfer(()=>save({kind:'refresh',id:transfer.id}));
    close();
  };
  const active=!!feed.stream;
  const loading=phase==='starting'||phase==='saving';
  const warn=error||feed.error;
  const guidance=!!guide&&live;
  return createPortal(<dialog className="camera-desk" ref={dialog} data-monitor-popup data-testid="camera-desk"
    aria-labelledby="camera-title" onCancel={e=>{e.preventDefault();requestClose();}}
    onKeyDown={e=>e.stopPropagation()} onPointerDown={e=>e.stopPropagation()} onClick={e=>e.stopPropagation()}>
    <header>
      <h2 id="camera-title"><Video size={22}/>{ui('Connect Camera')}</h2>
      <span className="cd-tc" data-testid="camera-anchor">{ui('Record at')} · {stamp(anchor)}</span>
      <button type="button" aria-label={ui('Close')} className="cd-btn cd-close" disabled={busy} data-testid="camera-close" onClick={requestClose}><X size={20}/></button>
    </header>
    <div className="cd-body">
      <main>
        <nav aria-label={ui('Camera source')}>{(['camera','phone','import'] as const).map((s,i)=>{
          const Icon=[Camera,Smartphone,FolderInput][i];
          return <button type="button" key={s} data-testid={'camera-mode-'+s} aria-pressed={s===source} disabled={disabled}
            className="cd-btn" onClick={()=>choose(s)}><Icon size={17}/>{label(s)}</button>;
        })}</nav>
        <div className={'cd-screen'+(item?' cd-review':'')}>
          <video ref={feed.preview} muted autoPlay playsInline className={'cd-live'+(active?' visible':'')} data-testid="camera-live"
            onClick={()=>void feed.preview.current?.play().catch(()=>{})}/>
          {source==='camera'&&!active&&<div className="cd-setup">
            <h3>{ui('Select a camera on this Mac')}</h3>
            <p>{ui('For iPhone, choose Continuity Camera. Allow access once to see device names.')}</p>
            <fieldset disabled={feed.opening||!!item}>
              <Devices kind="videoinput" items={feed.inputs} id={cameraId} setId={setCameraId}/>
              <div className="cd-row"><span>{ui('Microphone')}</span><ToggleSwitch label={ui('Microphone')} checked={mic} onChange={setMic}/></div>
              {mic&&<Devices kind="audioinput" items={feed.inputs} id={micId} setId={setMicId}/>}
            </fieldset>
            <button type="button" className="cd-btn cd-primary" disabled={!!item} data-testid="camera-enable"
              onClick={()=>feed.opening?feed.disconnect():void feed.open(cameraId,mic,micId)}>
              <Camera size={17}/>{feed.opening?ui('Cancel'):ui('Start camera')}
            </button>
          </div>}
          {source==='phone'&&<PhonePair project={project} connected={active} busy={busy} receive={feed.receive} bridge={bridge} transfer={progress}
            lost={feed.disconnect} decoded={feed.decoded} status={status} command={command}/>}
          {!live&&<div className="cd-setup cd-import">
            <FolderInput size={36}/><h3>{ui('Import a recorded take')}</h3>
            <p>{ui('Keep the source file and add a copy at this cue.')}</p>
            <label className="cd-btn cd-primary">{ui('Choose video')}
              <input data-testid="camera-import" type="file" disabled={disabled||!!item} accept=".mp4,.mov,.m4v,.webm"
                onChange={e=>{loadFile(e.target.files?.[0]);e.target.value='';}}/>
            </label>
            <p>{ui('MP4 · MOV · WebM')} · {ui('Up to 250 MB')}</p>
          </div>}
          {active&&<div className="cd-feed-info">
            <b className={recording?'rec':''} data-testid="camera-signal">{recording?'● REC':feed.ready?'● LIVE':ui('Waiting for video…')}</b>
            <span>{feed.audio?<Mic size={14}/>:<MicOff size={14}/>} {ui('Mic')} {feed.audio?'ON':'OFF'}</span>
            {feed.ready&&feed.preview.current&&<span>{feed.preview.current.videoWidth} × {feed.preview.current.videoHeight}</span>}
            {source==='camera'&&<span>{feed.stream.getVideoTracks()[0]?.label}</span>}
          </div>}
          {active&&source==='camera'&&<button className="cd-btn cd-disconnect" type="button" disabled={busy} data-testid="camera-disconnect"
            onClick={feed.disconnect}><Unplug size={15}/>{ui('Disconnect camera')}</button>}
          {item&&<div className="cd-playback">
            <CameraMonitor key={item.id} {...reviewProps}/>
            <div><span>{ui('Review take')} · {stamp(Math.max(0,editFrame(edit,take,sequence)))}</span>
              <button type="button" className="cd-btn" disabled={disabled} onClick={()=>review('')} data-testid="camera-return">
                <RotateCcw size={15}/>{!live?ui('Import another'):ui('Back to camera')}
              </button>
            </div>
          </div>}
          {loading&&<div className="cd-pending" role="status">{phase==='saving'?ui('Saving to Scene Bin…'):ui('Starting camera…')}</div>}
          {counting&&<div data-testid="camera-countdown" className="cd-pending cd-count" role="status">{count}</div>}
        </div>
        {source==='phone'&&transfer&&<div role="status" className="cd-transfer" data-testid="camera-transfer" data-phase={transfer.phase}>
          <span>{transfer.phase==='received'?ui('Original verified on Mac'):transfer.phase==='checking'?ui('Checking the original and frame timing…'):
            transfer.phase==='failed'?ui('Original not verified. Retry on the phone.'):transfer.phase==='uploading'?ui('Receiving phone original'):
            feed.ready?ui('Waiting for phone original'):ui('Live view interrupted. Check recording on the phone.')}</span>
          {transfer.total>0&&<span>{Math.floor(100*transfer.received/transfer.total)}% · {(transfer.total/1048576).toFixed(1)} MB</span>}
        </div>}
        {item&&pendingFile&&<p>{ui('You can use the preview now. Leave the phone page open to finish transferring.')}</p>}
        {item&&<CameraReview key={item.id} {...reviewProps}/>}
        {live&&!item&&<div className="cd-console">
          {source==='phone'&&<div className="cd-strip">
            <div>{[false,true].map(v=><button type="button" key={String(v)} className="cd-btn" aria-pressed={v===hybrid}
              data-testid={v?'camera-hybrid':'camera-live-mode'} disabled={disabled} onClick={()=>setHybrid(v)}>{v?ui('Hybrid capture'):ui('Live')}</button>)}</div>
            <p>{hybrid?ui('Mac preview and phone original. Keep the phone page open.'):ui('Record the live feed on Mac.')}</p>
          </div>}
          <div className="cd-strip">
            <div role="group" aria-label={ui('Recording limit')}>{([30,45] as const).map(n=><button type="button" key={n}
              className="cd-btn" aria-pressed={limit===n} disabled={disabled} data-testid={'camera-limit-'+n}
              onClick={()=>{setLimit(n);setRange(n);}}>{n}s</button>)}</div>
            <label className="cd-count-in">{ui('Count in')}
              <select data-testid="camera-count-in" value={countIn} onChange={e=>setCountIn(+e.target.value)} disabled={disabled}>
                {[0,3,5].map(n=><option key={n} value={n}>{n?n+'s':ui('Off')}</option>)}
              </select></label>
            <span className="cd-tc" data-testid="camera-timer">{timer(elapsed)} / {timer((cue?.remaining??limit)*1000)}</span>
            <button type="button" data-testid="camera-record" className={'cd-btn cd-rec'+(recording?' recording':'')}
              disabled={!recording&&!counting&&!available} onClick={()=>void command(!recording&&!counting)}>
              {counting?ui('Cancel'):recording?<><Square size={15} fill="currentColor"/>{ui('Stop')}</>:<><span/>{ui('REC')}</>}
            </button>
          </div>
          <label className="cd-cue"><Headphones size={17}/>{ui('Use Track')}
            <select value={guide} disabled={disabled} onChange={e=>chooseGuide(e.target.value)} data-testid="camera-cue">
              <option value="">{ui('Free take · no track')}</option>
              {cues.map(c=><option key={c.clip.id} value={c.clip.id}>{c.label}</option>)}
            </select>
          </label>
          {chosen&&<div className="cd-row">
            <Numeric test="camera-cue-zero" label={ui('Cue start (s)')} step={0.001} min={Math.ceil(chosen.clip.offset*sequence.fps)/sequence.fps}
              max={chosen.clip.offset+clipDuration(chosen.clip,sequence.fps)-1/sequence.fps} disabled={disabled}
              value={+(anchor/sequence.fps).toFixed(3)} onChange={v=>setZero(Math.round(v*sequence.fps))}/>
            <Numeric test="camera-cue-range" label={ui('Duration (s)')} step={0.01} min={1/sequence.fps} max={Math.min(limit,target?.remaining??limit)}
              value={+(cue?.remaining??range).toFixed(2)} onChange={setRange} disabled={disabled}/>
            <div className="cd-group">{ui('Loop')}<ToggleSwitch label={ui('Loop rehearsal')} checked={loop} onChange={setLoop} disabled={disabled}/></div>
            <button type="button" className="cd-btn" data-testid="camera-practice" disabled={!practicing&&(disabled||!cue)}
              onClick={()=>void practice()}>{practicing?ui('Stop rehearsal'):ui('Rehearse')}</button>
          </div>}
          {guidance?<p>{ui('Guide plays on the Mac. Use headphones. Camera sound starts muted in Editing.')}</p>:
            !cues.length?<p>{ui('Add an audible clip to the timeline to rehearse with a guide.')}</p>:null}
        </div>}
        {item&&active&&<p className="cd-still-live">{ui('Camera still live')} · {ui('Mic')} {feed.audio?'ON':'OFF'}</p>}
        {recording&&!feed.ready&&<p role="alert" className="cd-warn">{ui('Signal lost. Saving the available video if it does not return.')}</p>}
        {notice&&<p role="status" className="cd-warn">{ui(notice)}</p>}
        {warn&&<p role="alert" className="cd-warn" data-testid="camera-error">{ui(warn)}</p>}
        {retry&&<div className="cd-row">
          <button type="button" className="cd-btn" onClick={download}>{ui('Save local copy')}</button>
          <button type="button" className="cd-btn" onClick={()=>void submit(retry)} disabled={busy} data-testid="camera-retry">{ui('Retry save')}</button>
          {discard&&<button type="button" className="cd-btn cd-warn" disabled={busy} onClick={close}>{ui('Discard unsaved take and close')}</button>}
        </div>}
      </main>
      <aside>
        <div className="cd-row"><h3><Clapperboard size={18}/>{ui('Scene Bin')}</h3><span>{pad(takes.length)}</span></div>
        <div className="cd-list">
          {takes.length===0&&<div className="cd-empty"><Film size={27}/><b>{ui('Your takes will appear here')}</b>
            <p>{ui('Record or import, review the shot, then choose how to use it.')}</p></div>}
          {takes.map((a,i)=>{
            const t=a.cameraTake;
            const choice=item?.id===a.id?edit:cameraEdit(a),position=editFrame(choice,t,sequence);
            return <button key={a.id} type="button" data-testid="camera-take" disabled={disabled} aria-pressed={item?.id===a.id}
              title={a.name} onClick={()=>review(a.id)}>
              <span>{item?.id===a.id?<Play size={15} fill="currentColor"/>:pad(takes.length-i)}</span>
              <span><b>{choice.favorite?'★ ':''}{t.source==='import'?a.name:label(t.source)}{t.master?' · '+ui('Original'):''}</b>
                <small>{stamp(position)} · {((choice.outFrame-choice.inFrame)/t.fps).toFixed(2)}s</small>
              </span>
              {(choice.angle==='live'?t.interrupted||!!t.gaps.length:!choice.reviewed)?<b className="cd-warn">!</b>:cameraPlacement(sequence,a).length?<Check size={18}/>:null}
            </button>;
          })}
        </div>
        {item&&<section className="cd-choice">
          <div role="status" className="cd-saved" data-testid="camera-saved"><Check size={15}/>{ui('Saved in Scene Bin')}</div>
          <b title={item.name}>{item.name}</b>
          {current&&<><p>{current.metadata.width} × {current.metadata.height} · {(reviewing?take.master?.audio:take.audio)?ui('Camera audio'):ui('Silent')}</p>
            <p>{current.metadata.fps?current.metadata.fps.toFixed(2)+' fps · ':''}{(current.metadata.bytes/1048576).toFixed(1)} MB · {current.metadata.duration.toFixed(2)}s</p></>}
          {take.source!=='import'&&<details>
            <summary>{ui('Timing and transfer')}</summary>
            {take.guideDelayMs!==undefined&&<p>{ui('Guide playback delay')} · {take.guideDelayMs+' ms'}</p>}
            {take.elapsedMs!==undefined&&<p>{ui('Preview ready')} · {Math.max(0,(Date.parse(item.createdAt)-Date.parse(take.startedAt)-take.elapsedMs)/1000).toFixed(2)}s</p>}
            {take.dropped!==undefined&&<p>{ui('{0} frames dropped',take.dropped)}</p>}
            {take.rttMs!==undefined&&<p>{ui('Network RTT {0} ms',take.rttMs)}</p>}
            {take.master&&<p>{ui('Original transfer')} · {(take.master.transferMs/1000).toFixed(2)}s</p>}
            {[take.master?.live,take.master?.phone].map((clock,i)=>clock&&<p key={i}>{i?ui('Phone original'):ui('Live preview')} · {clock.frames}f
              {clock.variable?' · VFR':''} · {ui('Longest frame gap')} {clock.maxGapMs+' ms'}</p>)}
          </details>}
          {edit.cueId&&!edit.cameraSound&&<p>{ui('Guide on Mac · camera audio muted in Editing')}</p>}
          {needsReview&&<div className="cd-warn">
            {ui('Interrupted take. Check playback before use.')}
            {take.gaps.map(g=><small key={g.startMs}>{(g.startMs/1000).toFixed(1)}–{(g.endMs/1000).toFixed(1)}s </small>)}
            {confirmed!==item.id&&<button type="button" className="cd-btn" data-testid="camera-reviewed" onClick={()=>setConfirmed(item.id)}>{ui('I reviewed the take')}</button>}
          </div>}
          <fieldset disabled={disabled||!!issue||needsReview&&confirmed!==item.id||reviewing&&!edit.reviewed}>
            {reviewing&&cuts.some(c=>c.clip.assetId===item.id)&&!take.master.only&&<button type="button" className="cd-btn cd-primary"
              data-testid="camera-conform" onClick={()=>void useTake('conform')}>{ui('Replace preview in this cut')}</button>}
            <button type="button" className="cd-btn cd-primary" data-testid="camera-use-original" disabled={cut} onClick={()=>void useTake('original')}>
              <Film size={16}/>{cut?ui('Already in Editing'):ui('Use Original')}</button>
            {direct&&<>
              <div className="cd-cut-choices">
                <button type="button" className="cd-btn" data-testid="camera-keep" onClick={()=>void useTake('keep')}>{ui('Keep actor')}</button>
                <button type="button" className="cd-btn" data-testid="camera-replace" onClick={()=>void useTake('replace')}>{ui('Replace actor')}</button>
              </div>
              <button type="button" className="cd-btn" data-testid="camera-location-shot" onClick={()=>void useTake('location')}>
                <Clapperboard size={16}/>{ui('Location shot')}</button>
            </>}
            <button type="button" className="cd-btn" data-testid="camera-use-motion" onClick={()=>void useTake('Motion')}><Play size={15}/>{ui('Motion reference')}</button>
            <button type="button" className="cd-btn" data-testid="camera-use-location" onClick={()=>void useTake('Location')}><MapPin size={15}/>{ui('Environment reference')}</button>
          </fieldset>
        </section>}
        <p className="cd-foot">{ui('Saved locally. No AI credits used.')}</p>
      </aside>
    </div>
  </dialog>,document.body);
}
