import {ui} from '../i18n';
import React,{useEffect,useRef,useState} from 'react';
import type {ProductionAsset} from '../models/assets';

type Peaks={step:number;start:number;peaks:number[]};
const cache=new Map<string,Promise<Peaks>>();
let slots=0;
const waiters:Array<()=>void>=[];
async function load(project:string,assetId:string,start:number,end:number){
  if(slots>=3)await new Promise<void>(resolve=>waiters.push(resolve));
  slots++;
  try{
    const res=await fetch('/api/projects/'+encodeURIComponent(project)+'/sequence/waveform',{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({assetId,start,end})});
    if(!res.ok)throw Error('Waveform unavailable');
    const result=await res.json();
    if(!Array.isArray(result.peaks)||!result.step)throw Error('No peaks');
    return result as Peaks;
  }finally{slots--;waiters.shift()?.();}
}
// Read only the visible part of a file. Reuse whole 15 s pages while
// trimming so the decoder stays outside the pointer-move path.
export function SoundPeaks({project,asset,start,end,left,width,dim,layer=0,layers=1}:{
  key?:string|number;project:string;asset:ProductionAsset;start:number;end:number;left:number;width:number;
  dim:boolean;layer?:number;layers?:number;
}){
  const from=Math.max(0,Math.floor(start/15)*15),to=Math.min(from+3600,86400,Math.ceil(end/15)*15);
  const key=JSON.stringify([project,asset.id,asset.url,asset.metadata?.bytes,from,to]);
  const [data,set]=useState<Peaks|null>(),canvas=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    let alive=true;
    set(undefined);
    const timer=setTimeout(()=>{
      let task=cache.get(key);
      if(!task){
        if(cache.size>=64)cache.delete(cache.keys().next().value);
        task=load(project,asset.id,from,to);
        cache.set(key,task);
      }
      task.then(r=>{if(alive)set(r);},()=>{cache.delete(key);if(alive)set(null);});
    },cache.has(key)?0:65);
    return ()=>{alive=false;clearTimeout(timer);};
  },[key]);
  const height=80/layers;
  useEffect(()=>{
    if(!data?.peaks.length||!canvas.current)return;
    const ctx=canvas.current.getContext('2d');
    if(!ctx)return;
    const w=Math.min(6000,Math.max(1,Math.ceil(width)));
    canvas.current.width=w;canvas.current.height=80;
    ctx.fillStyle=layer?'#a5b4fc':'#5eead4';
    const step=(end-start)/w/data.step,base=(start-data.start)/data.step;
    let max=.15;
    for(const v of data.peaks)max=Math.max(max,v);
    for(let i=0;i<w;i++){
      const lo=Math.max(0,Math.floor(base+i*step)),hi=Math.min(data.peaks.length,Math.ceil(base+(i+1)*step));
      let mag=0;
      for(let j=lo;j<hi;j++)mag=Math.max(mag,data.peaks[j]);
      const h=Math.max(.5,mag/max*38);
      ctx.fillRect(i,40-h,1,2*h);
    }
  },[data,width,start,end,layer]);
  return <div className={'pointer-events-none absolute overflow-hidden text-center text-[10px] text-neutral-400 '+(dim?'opacity-30':'opacity-70')}
    style={{left,width,top:26+layer*height,height,lineHeight:height+'px'}}>
    {data?.peaks.length?<canvas ref={canvas} data-testid="sound-peaks" className="h-full w-full"/>:
      width>64?(data===undefined?ui('Reading audio…'):data===null?ui('Waveform unavailable'):ui('No audio stream')):null}
  </div>;
}
