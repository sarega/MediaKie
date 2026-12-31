import React from 'react';
import {followAt,putPoint} from '../../models/motionTrack';
import {Timer,Focus,SlidersHorizontal,ChartBar,Workflow,ListOrdered,ArrowUpRight,AlignLeft,CaseSensitive,GripHorizontal,Heading,MessageSquareDot,Plus,Trash2} from 'lucide-react';
import {ui,useLanguage} from '../../i18n';
import type {ProductionAsset} from '../../models/assets';
import {isData,exampleData} from '../../models/motionData';
import {chartLayout} from './chartLayout';
import {DataEditor} from './DataEditor';
import {defaultCue,hasPointer,MAX_CUES,motionKinds,motionNames,type MotionCue,type MotionKind} from '../../models/motion';

const icons={steps:ListOrdered,diagram:Workflow,bars:ChartBar,title:Heading,text:CaseSensitive,'lower-third':AlignLeft,arrow:ArrowUpRight,callout:MessageSquareDot};

export function FrameNumber({label,value,max,min,change,testId}:{
  label:string;value:number;max:number;min:number;change:(n:number)=>void;testId?:string;
}){
  const [draft,edit]=React.useState<string>();
  // The editor can lose window focus to the detached Agent without a blur.
  // Keep valid edits live so Apply and the next proposal see the displayed frames.
  function type(text:string){
    const n=Number(text);
    if(text.trim()&&Number.isInteger(n)&&n>=min&&n<=max){
      edit(undefined);
      if(n!==value)change(n);
    }else edit(text);
  }
  return <label>{label}
    <span className="mt-number">
      <input type="number" data-testid={testId} min={min} max={max} value={draft??value} onChange={e=>type(e.target.value)}
        onBlur={()=>edit(undefined)} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}} aria-label={label}/>
      <small>f</small>
    </span>
  </label>;
}

export function CueEditor({cues,index,frames,choose,patch,replace,photos,timing,tracking,issues}:{
  timing?:React.ReactNode;tracking?:React.ReactNode;issues:string[][];
  key?:number;photos:ProductionAsset[];cues:MotionCue[];index:number;frames:number;choose:(index:number)=>void;
  patch:(p:Partial<MotionCue>,jump?:boolean)=>void;replace:(cues:MotionCue[],index:number)=>void;
}){
  const language=useLanguage();
  const c=cues[index];
  const [page,view]=React.useState('style');
  const tab=page==='track'&&!tracking?'style':page;
  function changeKind(kind:MotionKind){
    if(c.kind===kind)return;
    const {x,y,toX,toY}=defaultCue(kind,frames,'');
    const data=isData(kind)?(c.data&&kind!=='bars'&&c.kind!=='bars'?c.data:exampleData(kind,language==='th')):undefined;
    patch({kind,x,y,toX,toY,data,follow:hasPointer(kind)?c.follow:undefined,image:data?c.image:undefined,
      text:kind==='arrow'?'':!c.text||c.text===ui(motionNames[c.kind])?ui(motionNames[kind]):c.text},true);
  }
  function add(){
    const start=c.start+c.duration<frames?c.start+c.duration:0;
    const item={...defaultCue('callout',frames-start,ui('Label')),start};
    replace([...cues,item],cues.length);
  }
  return <div className="mt-controls">
    <div className="mt-row mt-cues">
      <select value={index} aria-label={ui('Motion cue')} onChange={e=>choose(+e.target.value)}>
        {cues.map((item,i)=><option key={i} value={i}>{issues[i]?.length?'⚠ ':''}{i+1} · {item.text.trim()||ui(motionNames[item.kind])}</option>)}
      </select>
      <button type="button" aria-label={ui('Add cue')} title={ui('Add cue')} disabled={cues.length>=MAX_CUES} onClick={add}><Plus/></button>
      <button type="button" aria-label={ui('Remove cue')} title={ui('Remove cue')} disabled={cues.length===1}
        onClick={()=>replace(cues.filter((_,i)=>i!==index),Math.max(0,index-1))}><Trash2/></button>
    </div>
    {(timing||tracking)&&<div className="mt-row mt-tabs">
      <button type="button" data-testid="motion-style-tab" aria-pressed={tab==='style'} onClick={()=>view('style')}>
        <SlidersHorizontal/>{ui('Style')}</button>
      {timing&&<button type="button" data-testid="motion-time-tab" aria-pressed={tab==='time'} onClick={()=>view('time')}
        title={issues[index].map(s=>ui(s)).join(' · ')||ui('Timing')}>
        <Timer/>{ui('Timing')}{issues[index].length>0?' •':''}</button>}
      {tracking&&<button type="button" data-testid="motion-track-tab" aria-pressed={tab==='track'} onClick={()=>view('track')}>
        <Focus/>{ui('Track')}</button>}
    </div>}
    {tab==='time'?timing:tab==='track'?tracking:<>
    <div className="mt-templates" role="group" aria-label={ui('Motion style')}>
      {motionKinds.map(kind=>{
        const Icon=icons[kind];
        return <button type="button" key={kind} title={ui(motionNames[kind])} data-motion-kind={kind}
          aria-label={ui(motionNames[kind])} aria-pressed={c.kind===kind} onClick={()=>changeKind(kind)}><Icon/></button>;
      })}
    </div>
    <div className="mt-stack">
      <label>{ui(motionNames[c.kind])}
        <input type="text" aria-label={ui('Motion text')} data-testid="motion-text" maxLength={100} value={c.text}
          placeholder={c.kind==='arrow'?ui('Optional label'):ui('Text')} onChange={e=>patch({text:e.target.value})}/>
      </label>
      {(c.kind==='lower-third'||c.kind==='title')&&<input type="text" aria-label={ui('Second line')} placeholder={ui('Second line')}
        maxLength={120} value={c.detail} onChange={e=>patch({detail:e.target.value})}/>}
    </div>
    {c.data&&<DataEditor key={c.kind} cue={c} photos={photos} patch={patch}/>}
    <div className="mt-row">
      <input type="color" title={ui('Accent color')} aria-label={ui('Accent color')} value={c.color} onChange={e=>patch({color:e.target.value})}/>
      <input type="range" min="40" max="200" aria-label={ui('Graphic size')} value={c.size} onChange={e=>patch({size:+e.target.value})}/>
      <output>{c.size}%</output>
    </div>
    </>}
    <fieldset key={index} className="mt-timing" disabled={c.sync?.locked}>
      <FrameNumber label={ui('Start frame')} value={c.start} min={0} max={frames-1}
        change={start=>patch({start,duration:Math.min(c.duration,frames-start)},true)}/>
      <FrameNumber label={ui('Duration')} value={c.duration} min={1} max={frames-c.start}
        change={duration=>patch({duration},true)}/>
    </fieldset>
  </div>;
}

export function CueHandles({cue,frame,width,height,patch,style}:{
  cue:MotionCue;frame:number;width:number;height:number;patch:(p:Partial<MotionCue>)=>void;style?:React.CSSProperties;
}){
  if(!cue||frame<cue.start||frame>=cue.start+cue.duration)return null;
  const tip=followAt(cue,frame);
  const canDrag=!cue.follow||cue.follow.mode==='2d'||cue.follow.lost==='manual'&&cue.follow.samples[frame]?.[2]!==0;
  return <div className="mt-handles" style={style}>
    <MotionHandle c={cue} width={width} height={height} patch={patch}/>
    {hasPointer(cue.kind)&&canDrag&&<MotionHandle
      c={tip?{...cue,toX:tip[0],toY:tip[1]}:cue} tip
      patch={p=>cue.follow?patch({follow:putPoint(cue.follow,frame,p.toX,p.toY)}):patch(p)}/>}
  </div>;
}

function MotionHandle({c,tip=false,patch,width,height}:{width?:number;height?:number;c:MotionCue;tip?:boolean;patch:(p:Partial<MotionCue>)=>void}){
  const drag=React.useRef<{x:number;y:number;fromX:number;fromY:number;inverse:DOMMatrix}>();
  const [x,y]=tip?[c.toX,c.toY]:[c.x,c.y];
  const panel=c.data&&width&&height?chartLayout(c,width,height):undefined;
  const offset=panel?(panel.height*panel.scale/2+20*Math.min(width,height)/720)*100/height:0;
  const handleY=panel?Math.max(3,Math.min(100-2*offset,Math.max(y-offset,0))):y;
  const name=tip?ui('Move pointer target'):ui('Move graphic');
  const bound=(n:number)=>Math.min(100,Math.max(0,Math.round(n)));
  function move(h:number,v:number){
    patch(tip?{toX:bound(h),toY:bound(v)}:{x:bound(h),y:bound(v)});
  }
  return <button type="button" data-motion-handle={tip?'tip':'anchor'} aria-label={name} title={name}
    className="mt-handle" style={{left:x+'%',top:handleY+'%'}}
    onPointerDown={e=>{
      if(e.button!==0)return;
      const el=e.currentTarget;
      const transform=getComputedStyle(el.parentElement).transform;
      const inverse=new DOMMatrix(transform==='none'?undefined:transform).inverse();
      drag.current={x,y,fromX:e.clientX,fromY:e.clientY,inverse};
      el.setPointerCapture(e.pointerId);
    }}
    onPointerMove={e=>{
      const d=drag.current;
      if(!d||!e.currentTarget.hasPointerCapture(e.pointerId))return;
      const layer=e.currentTarget.parentElement;
      // Map a screen-space delta into the original, unscaled cue plane.
      const delta=d.inverse.transformPoint({x:e.clientX-d.fromX,y:e.clientY-d.fromY,w:0});
      move(d.x+delta.x*100/layer.clientWidth,d.y+delta.y*100/layer.clientHeight);
    }}
    onLostPointerCapture={()=>{drag.current=undefined;}}
    onKeyDown={e=>{
      const step=e.shiftKey?5:1;
      if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
      e.preventDefault();e.stopPropagation();
      move(x+(e.key==='ArrowLeft'?-step:e.key==='ArrowRight'?step:0),y+(e.key==='ArrowUp'?-step:e.key==='ArrowDown'?step:0));
    }}>{tip?<span/>:<span style={{transform:panel?'none':'translateY('+(y<16?1:-1)*Math.min(44,Math.max(20,c.size*.33))+'px)'}}><GripHorizontal/></span>}</button>;
}
