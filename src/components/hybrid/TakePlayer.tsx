import React,{useEffect,useRef,useState} from 'react';
import {Pause,Play,StepBack,StepForward} from 'lucide-react';
import {ui} from '../../i18n';
import {clipSpeed,clipDuration} from '../../models/sequence';
import {frameToTimecode} from '../../models/timebase';
import {takeRange} from '../../models/hybridStory';
import type {HybridShot} from '../../models/hybridData';
import type {ProductionAsset} from '../../models/assets';
import {type Work} from './shared';

export function TakePlayer({w,s,asset,sourceIn,visible}:{key?:string;w:Work;s:HybridShot;asset:ProductionAsset;sourceIn:number;visible:boolean}){
  const {q}=w;
  const range=takeRange(s,asset,sourceIn);
  const {start,frames,from}=range;
  const original=!range.live&&s.task!=='extend'&&w.assets.find(a=>a.id===s.source?.assetId);
  const choices=q.audio.filter(c=>!c.disabled&&!c.muted&&c.offset<=(from+frames)/s.fps&&
    c.offset+clipDuration(c,q.fps)>from/s.fps&&w.assets.some(a=>a.id===c.assetId));
  const [monitor,switchTo]=useState(choices.find(v=>v.id===s.source?.cueId)?.id||choices[0]?.id||'');
  const guide=choices.find(v=>v.id===monitor);
  const [at,pos]=useState(0),[playing,play]=useState(false);
  const video=useRef<HTMLVideoElement>(null),side=useRef<HTMLVideoElement>(null),audio=useRef<HTMLAudioElement>(null);
  const time=(f:number)=>Math.min(frames-1,Math.max(0,f))/s.fps;
  const stop=()=>{video.current?.pause();side.current?.pause();audio.current?.pause();play(false);};
  const sync=(seconds:number,run:boolean,force=false)=>{
    const follow=(el:HTMLMediaElement,t:number,rate:number,end:number)=>{
      if(!el)return;
      if(t<0||t>=end){el.pause();return;}
      if(force||Math.abs(t-el.currentTime)>Math.max(0.06,1/s.fps))el.currentTime=t;
      el.playbackRate=rate;
      if(run&&el.paused)void el.play().catch(e=>{if(e.name!=='AbortError')w.warn('Check the source and track timing.');});
      if(!run)el.pause();
    };
    if(original)follow(side.current,s.source.sourceIn+seconds,1,original.metadata.duration);
    if(guide){
      const relative=from/s.fps+seconds-guide.offset;
      if(relative<0)audio.current?.pause();
      else follow(audio.current,guide.start+relative*clipSpeed(guide),clipSpeed(guide),guide.end);
    }
  };
  const seek=(frame:number)=>{
    stop();
    const seconds=time(frame);
    if(video.current)video.current.currentTime=start+seconds;
    sync(seconds,false,true);pos(Math.round(seconds*s.fps));
  };
  const toggle=()=>{
    const main=video.current;
    if(!main)return;
    if(!main.paused)return stop();
    const seconds=at>=frames-1?0:time(at);
    main.currentTime=start+seconds;sync(seconds,true,true);
    void main.play().then(()=>play(true)).catch(()=>{stop();w.warn('This format cannot preview here. The file is in the Scene Bin.');});
  };
  useEffect(()=>{
    const elements=[video.current,side.current,audio.current];
    seek(0);
    return ()=>elements.forEach(el=>el?.pause());
  },[asset.id,monitor,start,from,frames,visible]);
  useEffect(()=>{
    if(!playing||!visible)return;
    let id:number;
    const update=()=>{
      const main=video.current;
      if(!main||main.paused)return stop();
      const elapsed=main.currentTime-start;
      if(elapsed>=frames/s.fps){seek(frames-1);return;}
      pos(Math.floor(Math.max(0,elapsed)*s.fps));sync(elapsed,true);
      id=requestAnimationFrame(update);
    };
    id=requestAnimationFrame(update);
    return ()=>cancelAnimationFrame(id);
  },[playing,visible,monitor,asset.id,frames,start,from]);
  const tc=frameToTimecode(from+at,s.fps,q.dropFrame);
  return <div className="hy-watch">
    <div className={original?'hy-grid':''}>
      {original&&<figure><figcaption>{ui('Source take')} · {original.name}</figcaption>
        <div className="hy-canvas"><video className="hy-thumb" data-testid="hy-compare-source" src={original.url}
          playsInline muted ref={side} preload="auto" onLoadedMetadata={()=>sync(time(at),playing,true)}/></div></figure>}
      <figure><figcaption>{asset.name}</figcaption>
        <div className="hy-canvas"><video className="hy-thumb" data-testid="hy-compare-take" ref={video} key={asset.id}
          src={asset.url} muted={monitor!=='@take'} playsInline preload="auto" onLoadedMetadata={e=>{e.currentTarget.currentTime=start;}}
          onEnded={()=>seek(frames-1)} onError={()=>w.warn('This format cannot preview here. The file is in the Scene Bin.')}/></div></figure>
    </div>
    {guide&&<audio ref={audio} key={guide.id} src={w.assets.find(a=>a.id===guide.assetId)?.url} preload="auto"
      onLoadedMetadata={e=>{e.currentTarget.volume=Math.min(1,Math.max(0,guide.volume));sync(time(at),playing,true);}}/>}
    <input type="range" aria-label={ui('Review frame')} data-testid="hy-compare-seek" min={0} max={frames-1} step={1}
      value={at} onChange={e=>seek(+e.target.value)}/>
    <div className="hy-inline">
      <button type="button" className="hy-btn" aria-label={ui('Previous frame')} data-testid="hy-compare-prev" disabled={!at} onClick={()=>seek(at-1)}><StepBack size={16}/></button>
      <button type="button" className="hy-btn" aria-label={playing?ui('Pause'):ui('Play')} data-testid="hy-compare-play" onClick={toggle}>{playing?<Pause size={17}/>:<Play size={17}/>}</button>
      <button type="button" className="hy-btn" aria-label={ui('Next frame')} data-testid="hy-compare-next" disabled={at>=frames-1} onClick={()=>seek(at+1)}><StepForward size={16}/></button>
      <output>{tc}</output>
      <label className="hy-wide">{ui('Monitor only')}
        <select value={monitor} data-testid="hy-monitor" onChange={e=>switchTo(e.target.value)}>
          <option value="">{ui('Mute')}</option><option value="@take">{ui('Take sound')}</option>
          {choices.map(c=><option key={c.id} value={c.id}>{w.assets.find(a=>a.id===c.assetId)?.name} · {c.offset.toFixed(2)}s</option>)}
        </select>
      </label>
    </div>
  </div>;
}
