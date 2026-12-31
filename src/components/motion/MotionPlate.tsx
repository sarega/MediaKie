import React,{useLayoutEffect,useRef,useState} from 'react';
import {ui} from '../../i18n';
import type {ProductionAsset,ProductionSequence,SequenceClip} from '../../models/assets';
import {clipOpacityAt,clipSpeed,clipTransformAt,overlayFramesAt,sequenceFrameAt} from '../../models/sequence';
import {valueAt} from '../../models/automation';
import {frameStyle} from '../../models/geometry';
import {clipColorCssFilter} from '../../models/colorPresets';
import {motionDimensions} from '../../models/motion';
import MotionLayer from './MotionLayer';

function PlateVideo({src,time,playing,fps,speed,sound}:{sound?:boolean;key?:string;src:string;time:number;playing:boolean;fps:number;speed:number}){
  const ref=useRef<HTMLVideoElement>(null);
  const [fallback,useFallback]=useState(false);
  useLayoutEffect(()=>{
    const video=ref.current;
    if(!video)return;
    function sync(){
      if(!playing)video.pause();
      if(!video.readyState)return;
      if(!playing||Math.abs(video.currentTime-time)>.08)video.currentTime=time;
      if(playing&&video.paused){
        video.playbackRate=Math.min(4,Math.max(.25,speed));
        void video.play().catch(()=>{});
      }
    }
    sync();
    video.addEventListener('loadedmetadata',sync);
    return ()=>video.removeEventListener('loadedmetadata',sync);
  },[time,playing,fps,speed]);
  if(fallback)return <img alt="" draggable={false} src={'/api/media/frame?url='+encodeURIComponent(src)+'&time='+time.toFixed(6)+'&tile=frame'}/>;
  return <video ref={ref} muted={!sound} playsInline preload="auto" src={src} onError={()=>useFallback(true)}/>;
}

type Layer={clip:SequenceClip;offset:number;duration:number;sourceTime:number};
export function plateStyle({clip,offset,duration}:Layer,time:number):React.CSSProperties{
  const relative=Math.max(0,time-offset);
  const resolved={...clip,...clipTransformAt(clip,relative,duration)};
  return {...frameStyle(resolved,relative),filter:clipColorCssFilter(clip.color)||undefined,
    opacity:clipOpacityAt(clip,relative,duration)*valueAt(clip,'opacity',relative)};
}

export function MotionPlate({picture,assets,time,playing,omit,track,children,sound}:{
  sound?:boolean;
  picture:ProductionSequence;assets:ProductionAsset[];time:number;playing:boolean;omit?:string;track:number;children:React.ReactNode;
}){
  const {fps}=picture;
  const base=sequenceFrameAt(picture.clips,time,fps);
  const layers=overlayFramesAt(picture.overlays,time,fps).filter(l=>l.clip.id!==omit);
  const draw=(layer:Layer)=>{
    if(!layer||layer.clip.disabled)return null;
    const {clip,sourceTime}=layer;
    const asset=assets.find(a=>a.id===clip.assetId);
    if(!asset)return null;
    const src=clip.motionSource;
    return <div className="mt-plate" key={clip.id} style={plateStyle(layer,time)}>
      {src?<MotionLayer assets={assets} {...motionDimensions(picture)} request={{...src,ratio:picture.ratio}} cues={src.cues}
        frame={Math.min(src.frames-1,Math.round(sourceTime*src.fps))}/>:
        asset.kind==='image'?<img draggable={false} alt={asset.name} src={asset.url}/>:
          <PlateVideo key={asset.url} src={asset.url} time={sourceTime} playing={playing} sound={sound&&layer===base} speed={clipSpeed(clip)} fps={fps}/>}
    </div>;
  };
  return <>
    {layers.filter(l=>l.track<0).map(draw)}
    {draw(base)}
    {layers.filter(l=>l.track>=0&&l.track<track).map(draw)}
    {children}
    {layers.filter(l=>l.track>=track).map(draw)}
    {!base&&!layers.length&&<span className="mt-no-plate">{ui('No picture at this frame')}</span>}
  </>;
}
