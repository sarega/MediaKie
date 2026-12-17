import React,{useEffect,useState} from 'react';
import {browserFrame} from '../models/browserFrame';
export function TimelineFrameImage({endpoint,videoUrl,time,transform,transformedEndpoint=false}:{key?:string;endpoint?:string;videoUrl:string;time:number;transform?:string;transformedEndpoint?:boolean}){
 const [fallback,setFallback]=useState<string|null>(null);
 const [serverFailed,setServerFailed]=useState(!endpoint);
 const [failed,setFailed]=useState(false);
 useEffect(()=>{setServerFailed(!endpoint);setFallback(null);setFailed(false);},[endpoint,videoUrl,time]);
 useEffect(()=>{
  if(!serverFailed)return;
  const controller=new AbortController();
  void browserFrame(videoUrl,time,controller.signal).then(url=>{if(!controller.signal.aborted)setFallback(url);}).catch(()=>{if(!controller.signal.aborted)setFailed(true);});
  return()=>controller.abort();
 },[serverFailed,videoUrl,time]);
 const src=serverFailed?fallback:endpoint;
 return <><span className="absolute inset-0 flex items-center justify-center text-[9px] text-neutral-500">{failed?'Unavailable':'…'}</span>{src&&<img src={src} style={{transform:serverFailed||!transformedEndpoint?transform:undefined}} draggable={false} alt="" className="absolute inset-0 h-full w-full object-cover" onError={()=>{if(serverFailed)setFailed(true);else setServerFailed(true);}}/>}</>;
}
