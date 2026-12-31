import React,{useLayoutEffect,useRef,useState} from 'react';
import type {ProductionAsset} from '../../models/assets';
import type {AnimationPicture} from '../../models/animationScene';
import {ui} from '../../i18n';
import type {MotionCue,MotionRequest} from '../../models/motion';
import {mountMotion,type MotionPlayer} from './hyperframes';

// One isolated runtime per visible layer. Do not reset it on a scrub, label
// edit or selection change. During export the frame capture loop owns its clock.
export default function MotionLayer({width,height,request,frame,cues,animation,assets=[],capturing=false,onReady,style}:{
  animation?:AnimationPicture;assets?:ProductionAsset[];width:number;height:number;request:MotionRequest;frame:number;cues:MotionCue[];capturing?:boolean;
  onReady?:(r:MotionPlayer|undefined)=>void;style?:React.CSSProperties;
}){
  const host=useRef<HTMLDivElement>(null);
  const media=JSON.stringify(cues.flatMap(c=>c.image?[assets.find(a=>a.id===c.image.assetId)?.url]:[]));
  const [player,setPlayer]=useState<MotionPlayer>();
  const [failed,fail]=useState('');
  useLayoutEffect(()=>{
    let live=true;
    const instance=mountMotion(host.current,width,height,request,assets,animation);
    fail('');
    instance.ready.then(()=>{if(live)setPlayer(instance);},()=>{if(live)fail('Motion preview unavailable. Reopen Motion to retry.');});
    return ()=>{live=false;instance.destroy();setPlayer(undefined);onReady?.(undefined);};
  },[width,height,request.fps,request.frames,media,animation?.html,animation?.js]);
  useLayoutEffect(()=>{
    if(!player||capturing)return;
    let current=true;
    player.draw(frame,cues).then(()=>{
      if(current){fail('');onReady?.(player);}
    },e=>{if(current){fail(e.message);onReady?.(undefined);}});
    return ()=>{current=false;};
  },[player,frame,cues,capturing]);
  return <div style={{position:'absolute',inset:0,pointerEvents:'none',...style}} data-motion-layer="">
    <div ref={host} style={{height:'100%',width:'100%'}}/>
    {failed&&<div role="alert" className="absolute inset-x-0 top-0 bg-black/80 p-2 text-center text-white">
      {ui(failed)}</div>}
  </div>;
}
