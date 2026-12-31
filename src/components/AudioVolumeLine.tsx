import React,{useLayoutEffect,useMemo,useRef,useState} from 'react';
import type {SequenceAudio,SequenceClip} from '../models/assets';
import {sampleLane,writeKey,replacePoints,type Point} from '../models/automation';
import {moveVolumeKeys} from '../models/audioEdit';
import {ui} from '../i18n';

type Props={
  clip:SequenceAudio; name:string; left:number; length:number; height:number; fps:number; zoom:number;
  view:{left:number;width:number}; playhead:number; locked:boolean;
  apply:(change:Partial<SequenceClip>)=>void;
  preview?:(v:number|null)=>void;
  pick:(event:React.PointerEvent)=>void;
  menu:(event:React.MouseEvent)=>void;
  editKey:(time:number)=>void;
};
type Gesture={
  id:number; x:number; y:number; time:number; index:number; add:boolean;
  clip:SequenceAudio; scale:number; duration:number; fps:number;
};
type Tip={x:number;value:number;time?:number};
const clamp=(n:number,a:number,b:number)=>Math.max(a,Math.min(b,n));
const gainText=(v:number)=>Math.round(v*100)+'% · '+(v>0?(v>1?'+':'')+(20*Math.log10(v)).toFixed(1):'−∞')+' dB';
const empty:Point[]=[];

// Same linear gain and envelope as the inspector, player and renderer.
// Pointer moves only audition a draft. A release makes one undoable edit.
export function AudioVolumeLine({clip,name,left,length,height,fps,zoom,view,playhead,locked,apply,preview,pick,menu,editKey}:Props){
  const [draft,setDraft]=useState<Partial<SequenceClip>>();
  const [tip,setTip]=useState<Tip>();
  const drag=useRef<Gesture>();
  const previewRef=useRef(preview);
  previewRef.current=preview;
  const base=clip.volumeKeys??empty;
  const keys=draft?.volumeKeys??base;
  const gain=draft?.volume??clip.volume;
  const width=length*zoom;
  const lo=Math.max(0,view.left-left-16);
  const hi=Math.min(width,view.left+view.width-left+16);
  const span=hi-lo;
  // Keep the 0% and 200% endpoints inside the clip.
  const pad=height>=48?7:5;
  const travel=height-pad*2;
  const y=(v:number)=>pad+(2-v)*travel/2;
  const graph=useMemo(()=>{
    if(span<=0)return '';
    if(!keys.length)return 'M0 '+y(gain)+'H'+span;
    const count=Math.ceil(span/3);
    const points=new Set(Array.from({length:count+1},(_,i)=>i*span/count));
    for(const k of keys){
      const x=k.time*zoom-lo;
      if(x>0&&x<span){points.add(x);points.add(Math.max(0,x-.01));}
    }
    return [...points].sort((a,b)=>a-b).map((x,i)=>
      (i?'L':'M')+x+' '+y(sampleLane(keys,(lo+x)/zoom,gain))).join('');
  },[span,lo,zoom,keys,gain,height]);
  const level=(t:number)=>sampleLane(keys,t,gain);
  const local=clamp(playhead-clip.offset,0,length);
  const xFor=(event:React.PointerEvent<SVGSVGElement>)=>clamp(event.clientX-event.currentTarget.getBoundingClientRect().left,0,span);
  const timeAt=(x:number)=>clamp((x+lo)/zoom,0,length);
  const indexAt=(e:React.PointerEvent)=>Number((e.target as Element).getAttribute('data-volume-key')??-1);
  const remove=(index:number)=>apply(replacePoints(clip,'volume',base.filter((_,i)=>i!==index),base[index].value));
  function add(t:number){
    const time=clamp(Math.round(t*fps),0,Math.floor(length*fps+1e-6))/fps;
    if(base.some(p=>Math.abs(time-p.time)<=.5/fps))return;
    apply(writeKey(clip,'volume',{time,value:sampleLane(base,time,clip.volume)},fps));
  }
  function shift(index:number,delta:number,frames=0){
    if(!base.length)return {volume:clamp(Math.round((clip.volume+delta)*100)/100,0,2)};
    return replacePoints(clip,'volume',moveVolumeKeys(base,index<0?base.map((_,i)=>i):[index],frames,delta,length,fps));
  }
  function clear(){
    if(drag.current)previewRef.current?.(null);
    drag.current=undefined;
    setDraft(undefined);setTip(undefined);
  }
  useLayoutEffect(()=>{
    setDraft(undefined);setTip(undefined);
    return ()=>{
      if(drag.current)previewRef.current?.(null);
      drag.current=undefined;
    };
  },[clip,locked,length,zoom,height,fps]);
  function begin(e:React.PointerEvent<SVGSVGElement>){
    if(locked||e.button!==0||drag.current)return;
    e.stopPropagation();e.preventDefault();
    const x=xFor(e),time=timeAt(x),index=indexAt(e);
    (e.target as SVGElement).focus({preventScroll:true});
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current={id:e.pointerId,x:e.clientX,y:e.clientY,time,index,add:e.altKey,clip,scale:zoom,duration:length,fps};
    setTip({x,value:index<0?level(time):base[index].value});
  }
  function update(e:React.PointerEvent<SVGSVGElement>,finish=false){
    const g=drag.current;
    if(locked)return;
    if(!g){
      if(!finish)setTip({x:xFor(e),value:level(timeAt(xFor(e)))});
      return;
    }
    if(g.id!==e.pointerId)return;
    e.stopPropagation();
    if(g.clip!==clip||zoom!==g.scale||g.duration!==length||g.fps!==fps){clear();return;}
    const dx=e.clientX-g.x,dy=g.y-e.clientY;
    const moved=Math.abs(dy)>=2||g.index>=0&&Math.abs(dx)>=2;
    const delta=moved?Math.round(dy*(e.shiftKey?20:200)/travel)/100:0;
    const change=shift(g.index,delta,g.index>=0&&moved?dx/zoom*fps:0);
    if(finish){
      clear();
      if(moved){
        if(change.volumeKeys?change.volumeKeys.some((k,i)=>k.value!==base[i].value||k.time!==base[i].time):change.volume!==clip.volume)
          apply(change);
      }else if(g.add&&Math.abs(dx)<4){
        if(g.index>=0)remove(g.index);else add(g.time);
      }else if(g.index===-1)pick(e);
      return;
    }
    const k=change.volumeKeys?.[g.index];
    const value=k?.value??sampleLane(change.volumeKeys,g.time,change.volume??clip.volume);
    setDraft(change);setTip({x:k?k.time*zoom-lo:xFor(e),value,time:k?.time});
    preview?.(value);
  }
  function keyboard(e:React.KeyboardEvent,index:number){
    if(e.key==='Escape'){e.stopPropagation();e.preventDefault();clear();return;}
    if(locked||e.metaKey||e.ctrlKey||e.altKey||drag.current)return;
    const step=e.shiftKey?0.1:0.01;
    const val=index<0?level(local):keys[index].value;
    let change:Partial<SequenceClip>|undefined;
    switch(e.key){
      case 'ArrowUp':case 'ArrowDown':change=shift(index,e.key==='ArrowUp'?step:-step);break;
      case 'ArrowLeft':case 'ArrowRight':if(index>=0)change=shift(index,0,e.key==='ArrowRight'?1:-1);break;
      case 'Home':case 'End':change=shift(index,(e.key==='Home'?0:2)-val);break;
      case 'Enter':if(index===-1)add(local);else editKey(keys[index].time);break;
      case 'Backspace':case 'Delete':if(index>=0&&!e.repeat)remove(index);break;
      default:return;
    }
    e.preventDefault();e.stopPropagation();
    if(change)apply(change);
  }
  if(span<=0||width<28)return null;
  const slider=(index:number,value:number)=>({
    role:'slider',tabIndex:locked?-1:0,'aria-disabled':locked,'aria-orientation':'vertical' as const,
    'aria-label':(index<0?ui('Clip volume'):ui('Volume keyframe {0}',index+1))+' · '+name,
    'aria-valuemin':0,'aria-valuemax':200,'aria-valuenow':Math.round(value*100),'aria-valuetext':gainText(value),
    onKeyDown:(e:React.KeyboardEvent)=>keyboard(e,index),
  });
  return <div data-audio-volume={clip.id} className="ed-gain" data-locked={locked} data-dragging={!!draft}
    style={{left:left+lo,width:span,height}}>
    <svg width={span} height={height} onPointerDown={begin} onPointerMove={e=>update(e)} onPointerUp={e=>update(e,true)}
      onPointerCancel={clear} onLostPointerCapture={clear} onPointerLeave={()=>{if(!drag.current)setTip(undefined);}}
      onClick={e=>e.stopPropagation()} onContextMenu={e=>{
        const key=(e.target as Element).getAttribute('data-volume-key');
        if(key===null){menu(e);return;}
        e.preventDefault();e.stopPropagation();
        editKey(keys[Number(key)].time);
      }}
      onDoubleClick={e=>{e.stopPropagation();if(!locked&&!base.length&&clip.volume!==1)apply({volume:1});}}>
      <path className="ed-gain-shadow" d={graph}/>
      <path {...slider(-1,level(local))} data-testid="audio-volume-line" className="ed-gain-hit" d={graph}
        strokeWidth={height<32?8:12}>
        <title>{base.length?ui('Move all levels · Option-click to add a key'):ui('Drag volume · Option-click to add a key · Double-click to reset')}</title>
      </path>
      <path className="ed-gain-stroke" d={graph}/>
      {keys.map((k,i)=>{
        if(k.time>length||k.time*zoom<lo-6||k.time*zoom>hi+6)return null;
        // Reserve the outer eight pixels for the selected clip's trim handles.
        const x=clamp(k.time*zoom,13,width-13)-lo,cy=y(k.value);
        return <React.Fragment key={i}>
          <circle {...slider(i,k.value)} data-volume-key={i} r={7.5} cx={x} cy={cy}>
            <title>{ui('Drag key · Option-click to remove')}</title>
          </circle>
          <circle aria-hidden className="ed-gain-dot" r={4} cx={x} cy={cy}/>
        </React.Fragment>;
      })}
    </svg>
    {tip&&!locked&&<output style={{left:clamp(tip.x,Math.min(span/2,65),Math.max(span/2,span-65))}}>
      {gainText(tip.value)}{tip.time!==undefined?' · '+Math.round(tip.time*fps)+'f':''}
    </output>}
  </div>;
}
