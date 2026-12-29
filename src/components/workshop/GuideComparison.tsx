import React,{useEffect,useRef,useState} from 'react';
import {Pause,Play,StepBack,StepForward,AudioLines} from 'lucide-react';
import {ui} from '../../i18n';
import {frameToTimecode,frameToAudioSample,fpsExact} from '../../models/timebase';
import type {ProductionAsset,ProductionSequence} from '../../models/assets';
import type {GuideSlot} from '../../models/guideData';

type Props={projectId:string;revision:number;q:ProductionSequence;slot:GuideSlot;source?:ProductionAsset;take?:ProductionAsset;head:number};
export default function GuideComparison({projectId,revision,q,slot,source,take,head}:Props){
  const [frame,show]=useState(0),[playing,setPlay]=useState(false);
  const [error,report]=useState(''),[mix,listen]=useState(''),[busy,loading]=useState(false);
  const parent=useRef<HTMLDivElement>(null),sound=useRef<HTMLAudioElement>(null);
  const request=useRef<AbortController>(null),raf=useRef(0);
  const rate=fpsExact(q.fps),length=slot.frames;
  const master=q.audio.some(a=>!a.disabled&&!a.muted&&a.cue?.department==='Dialogue');
  const videos=()=>Array.from<HTMLVideoElement>(parent.current?.querySelectorAll('video')??[]);
  function halt(){
    cancelAnimationFrame(raf.current);
    videos().forEach(v=>v.pause());sound.current?.pause();
    setPlay(false);
  }
  function align(video:HTMLVideoElement,n:number,rolling=false){
    const next=(Number(video.dataset.head)+n+(rolling?0:.15))/rate;
    if(video.readyState<1||!Number.isFinite(video.duration))return;
    const target=Math.max(0,Math.min(video.duration-.001,next));
    if(!rolling||Math.abs(video.currentTime-target)>.07)video.currentTime=target;
  }
  function seek(n:number){
    halt();
    const at=Math.min(length-1,Math.max(0,Math.round(n)));
    for(const video of videos())align(video,at);
    if(sound.current)sound.current.currentTime=at/rate;
    show(at);
  }
  useEffect(()=>{
    seek(0);report('');
    return ()=>{cancelAnimationFrame(raf.current);sound.current?.pause();};
  },[source?.id,take?.id,head,slot.sourceIn,slot.from,length]);
  useEffect(()=>{
    request.current?.abort();loading(false);listen('');halt();
    return ()=>request.current?.abort();
  },[q.audio,slot.from,slot.frames,projectId]);
  useEffect(()=>()=>{if(mix)URL.revokeObjectURL(mix);},[mix]);
  async function loadMix(){
    halt();report('');
    if(mix){listen('');return;}
    const ctrl=new AbortController();request.current=ctrl;
    loading(true);
    try{
      const response=await fetch('/api/projects/'+encodeURIComponent(projectId)+'/sequence/radio-play',{
        method:'POST',signal:ctrl.signal,headers:{'Content-Type':'application/json'},
        body:JSON.stringify({revision,sequence:q,monitor:'dialogue',from:frameToAudioSample(slot.from,q.fps),
          to:frameToAudioSample(slot.from+slot.frames,q.fps)})});
      if(!response.ok)throw Error((await response.json()).error||'Unable to render scene audio.');
      const blob=await response.blob();
      if(!ctrl.signal.aborted)listen(URL.createObjectURL(blob));
    }catch(e){if(!ctrl.signal.aborted)report(e.message);}
    finally{if(!ctrl.signal.aborted)loading(false);}
  }
  function toggle(){
    if(playing){seek(frame);return;}
    const start=frame===length-1?0:frame;
    seek(start);report('');
    const clips=videos(),audio=sound.current;
    const guide=clips[0];
    if(!guide||clips.some(v=>v.error)){report('Missing');return;}
    setPlay(true);
    const tick=()=>{
      const time=audio?audio.currentTime:guide.currentTime-slot.sourceIn/rate;
      if(audio?.ended||guide.ended||time>=length/rate){seek(length-1);return;}
      const n=Math.min(length-1,Math.max(0,Math.floor(time*rate+.0001)));
      for(const v of clips)if(audio||v!==guide)align(v,n,true);
      show(n);raf.current=requestAnimationFrame(tick);
    };
    raf.current=requestAnimationFrame(tick);
    Promise.all([...clips.map(v=>v.play()),audio?.play()]).catch(e=>{
      if(e.name!=='AbortError'){halt();report('Playback unavailable. Check the source files.');}
    });
  }
  const screens=(take?[source,take]:[source]);
  return <div className="gp-player" ref={parent}>
    <div className={'gp-screen'+(take?' gp-pair':'')}>
      {screens.map((asset,i)=><div key={i}>
        <span>{i?ui('Take'):ui('Guide')} · {i?head+frame:slot.sourceIn+frame} f</span>
        {asset?<video key={asset.id} muted playsInline preload="auto" data-head={i?head:slot.sourceIn}
          data-testid={i?'compare-take':'compare-guide'} src={asset.url}
          onLoadedMetadata={e=>align(e.currentTarget,frame)} onError={()=>{halt();report('Missing');}}/>:<p>{ui('Missing')}</p>}
      </div>)}
    </div>
    <div className="gp-tc"><b>{frameToTimecode(slot.from+frame,q.fps,q.dropFrame)}</b>
      <input type="range" aria-label={ui('Comparison frame')} min={0} max={length-1} step={1} value={frame}
        onChange={e=>seek(+e.target.value)}/><span>{frame} / {length-1}</span></div>
    <div className="gp-flex gp-transport">
      <button type="button" aria-label={ui('Previous frame')} disabled={!frame} onClick={()=>seek(frame-1)}><StepBack size={15}/></button>
      <button type="button" data-testid="compare-play" disabled={busy||!source} aria-label={ui(playing?'Pause':'Play')} onClick={toggle}>
        {playing?<Pause size={16}/>:<Play size={16}/>}</button>
      <button type="button" aria-label={ui('Next frame')} disabled={frame===length-1} onClick={()=>seek(frame+1)}><StepForward size={15}/></button>
      {[0,Math.floor(length/2),length-1].map((n,i)=><button type="button" key={i}
        aria-pressed={n===frame} data-compare-frame={n} onClick={()=>seek(n)}>{ui(['Start','Middle','End'][i])} · {n}</button>)}
      {master&&<button type="button" data-testid="comparison-sound" aria-pressed={!!mix} disabled={busy} onClick={()=>void loadMix()}>
        <AudioLines size={16}/> {busy?ui('Preparing…'):ui('Master dialogue')}</button>}
    </div>
    {mix&&<audio ref={sound} src={mix} preload="auto"/>}
    {error&&<p className="gp-warn" role="alert">{ui(error)}</p>}
  </div>;
}
