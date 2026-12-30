import React,{useLayoutEffect,useRef,useState} from 'react';
import {ui} from '../../i18n';
import type {MotionCue,MotionRequest} from '../../models/motion';
import {mountMotion,type MotionPlayer} from './hyperframes';

// One isolated runtime per visible layer. Do not reset it on a scrub, label
// edit or selection change. During export the frame capture loop owns its clock.
export default function MotionLayer({width,height,request,frame,cues,capturing=false,onReady,style}:{
  width:number;height:number;request:MotionRequest;frame:number;cues:MotionCue[];capturing?:boolean;
  onReady?:(r:MotionPlayer|undefined)=>void;style?:React.CSSProperties;
}){
  const host=useRef<HTMLDivElement>(null);
  const [player,setPlayer]=useState<MotionPlayer>();
  const [failed,fail]=useState(false);
  useLayoutEffect(()=>{
    let live=true;
    const instance=mountMotion(host.current,width,height,request);
    fail(false);
    instance.ready.then(()=>{if(live)setPlayer(instance);},()=>{if(live)fail(true);});
    return ()=>{live=false;instance.destroy();setPlayer(undefined);onReady?.(undefined);};
  },[width,height,request.fps,request.frames]);
  useLayoutEffect(()=>{
    if(!player||capturing)return;
    let current=true;
    player.draw(frame,cues).then(()=>{
      if(current){fail(false);onReady?.(player);}
    },()=>{if(current){fail(true);onReady?.(undefined);}});
    return ()=>{current=false;};
  },[player,frame,cues,capturing]);
  return <div style={{position:'absolute',inset:0,pointerEvents:'none',...style}} data-motion-layer="">
    <div ref={host} style={{height:'100%',width:'100%'}}/>
    {failed&&<div role="alert" className="absolute inset-x-0 top-0 bg-black/80 p-2 text-center text-white">
      {ui('Motion preview unavailable. Reopen Motion to retry.')}</div>}
  </div>;
}
