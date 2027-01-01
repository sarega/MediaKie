import {TimedNumber,type TimedNumberProps} from '../TimedNumber';
import React,{useEffect,useRef,useState} from 'react';
import {Check,Headphones,Play,Star} from 'lucide-react';
import {ui} from '../../i18n';
import type {ProductionAsset,ProductionSequence,SequenceAudio} from '../../models/assets';
import {cameraBounds,cameraCueAt,cameraEdit,cameraProblem,editFrame,type CameraEdit} from '../../models/cameraTiming';
import {clipDuration} from '../../models/sequence';
import {frameToTimecode} from '../../models/timebase';
import {ToggleSwitch} from '../../ui/ToggleSwitch';
import {SoundPeaks} from '../SoundPeaks';

export type GuideChoice={clip:SequenceAudio;asset:ProductionAsset;label:string};
export function Numeric(props:TimedNumberProps){
  return <TimedNumber {...props} className="cd-number"/>;
}
function Wave({project,asset,start,end,caption,proportion=1}:{project:string;asset:ProductionAsset;start:number;end:number;
  caption:string;proportion?:number}){
  const el=useRef<HTMLDivElement>(null);
  const [width,setWidth]=useState(0);
  useEffect(()=>{
    const observer=new ResizeObserver(()=>setWidth(el.current?.clientWidth??0));observer.observe(el.current);
    return ()=>observer.disconnect();
  },[]);
  return <div className="cd-wave" ref={el} title={asset.name}>
    <span>{caption} · {start.toFixed(3)}s</span>
    {width>0&&end>start&&<SoundPeaks project={project} asset={asset} start={start} end={end} left={0} width={width*proportion} dim={false}/>}
  </div>;
}

export type ReviewProps={
  key?:string;
  project:string;item:ProductionAsset;sequence:ProductionSequence;assets:ProductionAsset[];takes:ProductionAsset[];
  choices:GuideChoice[];value:CameraEdit;change:(value:CameraEdit)=>void;
  player:React.RefObject<HTMLVideoElement>;disabled:boolean;save:(edit:CameraEdit)=>void;
  error:(message:string)=>void;
};

export function CameraMonitor({item,player,value,assets,takes,sequence,choices,error}:ReviewProps){
  const {media,lead}=cameraBounds(item,value,assets),t=item.cameraTake;
  const fps=t.fps,start=(value.inFrame+lead)/fps,end=(value.outFrame+lead)/fps;
  const [other,setOther]=useState('');
  const [listen,setListen]=useState(false);
  const side=useRef<HTMLVideoElement>(null),sound=useRef<HTMLAudioElement>(null);
  const guide=choices.find(c=>c.clip.id===value.cueId);
  const timed=!!guide&&listen;
  const selected=takes.filter(a=>{
    const edit=cameraEdit(a);
    return a.id!==item.id&&edit.cueId===value.cueId&&Math.abs(edit.zeroFrame/a.cameraTake.fps-value.zeroFrame/fps)<1/sequence.fps;
  });
  const compare=selected.find(a=>a.id===other);
  const edit=compare&&cameraEdit(compare);
  const second=compare&&cameraBounds(compare,edit,assets);
  const position=()=>player.current?player.current.currentTime-lead/fps+value.offsetFrames/fps:0;
  const sync=(playing:boolean,force=false)=>{
    const play=(el:HTMLMediaElement,time:number,rate:number,limit:number)=>{
      if(!el)return;
      if(time<0||time>=limit||!Number.isFinite(time)){el.pause();return;}
      if(force||Math.abs(el.currentTime-time)>0.08)el.currentTime=time;
      el.playbackRate=rate;
      if(playing&&el.paused)void el.play().catch(e=>{if(e.name!=='AbortError')error('Check the source and track timing.');});
      if(!playing)el.pause();
    };
    if(timed)play(sound.current,value.cueStart+position()*value.cueRate,value.cueRate,guide.clip.end);
    if(second?.media)play(side.current,position()+(second.lead-edit.offsetFrames)/compare.cameraTake.fps,1,second.media.metadata.duration);
  };
  useEffect(()=>{
    const video=player.current;
    if(!video)return;
    video.pause();
    if(video.readyState)video.currentTime=Math.max(0,start);
    return ()=>{video.pause();};
  },[item.id,media?.id,start,end,listen,other,value.offsetFrames,value.cueStart,value.cueId]);
  return <>
    <section className="cd-monitors" data-compare={!!second?.media}>
      <video key={media?.id} ref={player} controls playsInline preload="metadata" aria-label={item.name} data-testid="camera-playback"
        src={media?.url} muted={timed}
        onLoadedMetadata={e=>{e.currentTarget.currentTime=Math.max(0,start);}}
        onPlay={e=>{const el=e.currentTarget;if(el.currentTime<start||el.currentTime>=end-0.025)el.currentTime=Math.max(0,start);sync(true,true);}}
        onPause={()=>sync(false,true)} onSeeked={e=>sync(!e.currentTarget.paused,true)}
        onTimeUpdate={e=>{if(e.currentTarget.paused)return;if(e.currentTarget.currentTime>=end)e.currentTarget.pause();else sync(true);}}
        onError={()=>error('This format cannot preview here. The file is in the Scene Bin.')}/>
      {second?.media&&<video muted playsInline preload="metadata" ref={side} src={second.media.url} data-testid="camera-compare-video"
        onLoadedMetadata={()=>sync(false,true)}/>}
      {timed&&<audio ref={sound} preload="auto" src={guide.asset.url}/>}
    </section>
    {(selected.length>0||!!guide)&&<div className="cd-monitor-row">
      {selected.length>0&&<select aria-label={ui('Compare at this cue')} data-testid="camera-compare" value={compare?.id??''} onChange={e=>setOther(e.target.value)}>
        <option value="">{ui('Compare at this cue')}</option>
        {selected.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}
      </select>}
      {!!guide&&<button type="button" className="cd-btn" data-testid="camera-monitor" aria-pressed={listen} onClick={()=>setListen(!listen)}>
        <Headphones size={15}/>{listen?ui('Monitor guide'):ui('Monitor camera')}</button>}
    </div>}
  </>;
}

export function CameraReview({item,player,value:e,assets,sequence,choices,change,save,disabled,project}:ReviewProps){
  const t=item.cameraTake,fps=t.fps,m=t.master;
  const {media,lead,min,max}=cameraBounds(item,e,assets);
  const saved=cameraEdit(item);
  const dirty=(Object.keys({...e,...saved}) as (keyof CameraEdit)[]).some(key=>e[key]!==saved[key]);
  const guide=choices.find(c=>c.clip.id===e.cueId);
  const issue=cameraProblem(item,e,assets,sequence);
  const update=(patch:Partial<CameraEdit>)=>change({...e,...patch});
  const range=(patch:Partial<CameraEdit>)=>update({...patch,reviewed:false});
  const seek=(frame:number)=>{if(player.current){player.current.pause();player.current.currentTime=Math.max(0,(frame+lead)/fps);}};
  const mark=()=>Math.round((player.current?.currentTime??0)*fps)-lead;
  const bind=(id:string,frame=e.zeroFrame)=>{
    const clip=choices.find(c=>c.clip.id===id)?.clip;
    if(!clip){update({cueId:undefined,cueAssetId:undefined,cueStart:undefined,cueRate:undefined,
      zeroFrame:t.anchorFrame,offsetFrames:0,lockCue:false,cameraSound:t.audio});return;}
    const first=Math.ceil(clip.offset*fps-1e-6);
    const last=Math.ceil((clip.offset+clipDuration(clip,sequence.fps))*fps-1e-6)-1;
    const zeroFrame=frame<first||frame>last?first:frame;
    const cue=cameraCueAt(sequence,id,zeroFrame/fps);
    if(cue)update({...cue,zeroFrame,offsetFrames:0,cameraSound:false,lockCue:e.cueId===id&&e.lockCue});
  };
  const guideStart=guide?e.cueStart+(e.inFrame+e.offsetFrames)*e.cueRate/fps:0;
  const duration=(e.outFrame-e.inFrame)/fps;
  const guideEnd=guide?Math.min(guide.clip.end,guideStart+duration*e.cueRate):0;
  const phone=e.angle==='phone';
  const audio=phone?m?.audio:t.audio;
  const playback=editFrame(e,t,sequence);
  return <fieldset className="cd-review-controls" disabled={disabled}>
    {m&&<section className="cd-match" data-testid="camera-match-panel">
      <div className="cd-strip">
        <div>
          {!m.only&&<button type="button" className="cd-btn" data-testid="camera-proxy" aria-pressed={!phone}
            onClick={()=>range({angle:'live',cameraSound:!e.cueId&&t.audio})}>{ui('Live preview')}</button>}
          <button type="button" className="cd-btn" data-testid="camera-master" aria-pressed={phone}
            onClick={()=>range({angle:'phone',cameraSound:!e.cueId&&m.audio})}>{ui('Phone original')} · {(m.bytes/1048576).toFixed(1)} MB</button>
        </div>
        <strong className={m.matched?'cd-saved':'cd-warn'}>{m.matched?ui('Three checks within one frame'):ui('Review alignment manually')}</strong>
      </div>
      <div className="cd-row">
        {m.checks.map((point,i)=><button type="button" className="cd-btn" key={i} onClick={()=>seek(point.at)}>
          <Play size={13}/>{[ui('Start'),ui('Middle'),ui('End')][i]} · {point.reliable?point.deltaFrames+m.leadFrames-e.leadFrames+'f':'—'}</button>)}
        {phone&&<Numeric label={ui('Phone lead (frames)')} test="camera-lead" value={e.leadFrames} min={-60*fps} max={60*fps}
          onChange={leadFrames=>range({leadFrames})}/>}
      </div>
      {phone&&<button type="button" data-testid="camera-confirm-master" className="cd-btn" aria-pressed={e.reviewed}
        disabled={!!issue} onClick={()=>update({reviewed:!e.reviewed})}><Check size={15}/>{ui('I checked the phone alignment')}</button>}
    </section>}
    <div className="cd-row">
      <div className="cd-group">
        <Numeric label={ui('In (frames)')} value={e.inFrame} min={min} max={Math.max(min,e.outFrame-1)} test="camera-in" onChange={inFrame=>range({inFrame})}/>
        <button type="button" className="cd-btn" onClick={()=>range({inFrame:Math.max(min,Math.min(e.outFrame-1,mark()))})}>{ui('Mark In')}</button>
      </div>
      <div className="cd-group">
        <Numeric label={ui('Out (frames)')} value={e.outFrame} min={e.inFrame+1} max={max} test="camera-out" onChange={outFrame=>range({outFrame})}/>
        <button type="button" className="cd-btn" onClick={()=>range({outFrame:Math.min(max,Math.max(e.inFrame+1,mark()+1))})}>{ui('Mark Out')}</button>
      </div>
      <button type="button" className="cd-btn" data-testid="camera-fit" onClick={()=>range({inFrame:min,outFrame:max})}>{ui('Full range')}</button>
    </div>
    <div className="cd-row">
      <label className="cd-cue"><Headphones size={16}/>{ui('Use Track')}
        <select data-testid="camera-review-cue" value={e.cueId??''} onChange={ev=>bind(ev.target.value)}>
          <option value="">{ui('Free take · no track')}</option>
          {choices.map(c=><option key={c.clip.id} value={c.clip.id}>{c.label}</option>)}
        </select>
      </label>
      {guide&&<Numeric label={ui('Cue start (s)')} min={Math.ceil(guide.clip.offset*fps)/fps}
        max={guide.clip.offset+clipDuration(guide.clip,sequence.fps)-1/fps} step={0.001} value={+(e.zeroFrame/fps).toFixed(3)}
        onChange={v=>bind(e.cueId,Math.round(v*fps))} test="camera-review-zero"/>}
    </div>
    {media&&duration>0&&<div className="cd-waves">
      {audio&&<Wave project={project} asset={media} caption={ui('Camera audio')} start={(e.inFrame+lead)/fps} end={(e.outFrame+lead)/fps}/>}
      {guide&&<Wave project={project} asset={guide.asset} caption={ui('Guide')} start={guideStart} end={guideEnd}
        proportion={Math.min(1,(guideEnd-guideStart)/(duration*e.cueRate))}/>}
    </div>}
    <div className="cd-row">
      <div className="cd-group">
        <Numeric label={ui('Picture offset (frames)')} test="camera-offset" min={-e.zeroFrame-(guide?e.inFrame:0)}
          max={Math.floor(14400*fps)} value={e.offsetFrames} onChange={offsetFrames=>update({offsetFrames})}/>
        {[-1,1].map(delta=><button type="button" key={delta} className="cd-btn" data-testid={delta===1?'camera-later':'camera-earlier'}
          disabled={delta<0&&playback<=0} onClick={()=>update({offsetFrames:e.offsetFrames+delta})}>{delta>0?'+1f':'−1f'}</button>)}
      </div>
      <span className="cd-tc">{frameToTimecode(Math.max(0,playback),sequence.fps,sequence.dropFrame)} · {duration.toFixed(2)}s</span>
    </div>
    {(guide||audio)&&<div className="cd-row">
      {guide&&<div className="cd-group">{ui('Lock guide track')}<ToggleSwitch label={ui('Lock guide track')} checked={e.lockCue} onChange={lockCue=>update({lockCue})}/></div>}
      {audio&&<div className="cd-group">{ui('Camera sound in edit')}<ToggleSwitch label={ui('Camera sound in edit')} checked={e.cameraSound}
        onChange={cameraSound=>update({cameraSound})}/></div>}
    </div>}
    {guide&&e.cameraSound&&<p className="cd-warn">{ui('Both the guide and camera sound will play in Editing.')}</p>}
    {issue&&<p role="alert" className="cd-warn">{ui(issue)}</p>}
    <div className="cd-row">
      <button type="button" data-testid="camera-favorite" className="cd-btn" aria-pressed={e.favorite} disabled={!!issue}
        onClick={()=>save({...e,favorite:!e.favorite})}><Star size={16} fill={e.favorite?'currentColor':'none'}/>{ui('Favorite take')}</button>
      <span className="cd-tc">{fps} fps · {min}–{max}f</span>
      <button type="button" className="cd-btn" data-testid="camera-save-timing" disabled={!!issue||!dirty} onClick={()=>save(e)}>
        <Check size={15}/>{ui('Save take settings')}</button>
    </div>
  </fieldset>;
}
