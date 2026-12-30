import React from 'react';
import {ArrowUpRight,AlignLeft,CaseSensitive,GripHorizontal,Heading,MessageSquareDot,Plus,Trash2} from 'lucide-react';
import {ui} from '../../i18n';
import {defaultCue,MAX_CUES,motionKinds,motionNames,type MotionCue,type MotionKind} from '../../models/motion';

const icons={title:Heading,text:CaseSensitive,'lower-third':AlignLeft,arrow:ArrowUpRight,callout:MessageSquareDot};

function FrameNumber({label,value,max,min,change}:{label:string;value:number;max:number;min:number;change:(n:number)=>void}){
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
      <input type="number" min={min} max={max} value={draft??value} onChange={e=>type(e.target.value)}
        onBlur={()=>edit(undefined)} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}} aria-label={label}/>
      <small>f</small>
    </span>
  </label>;
}

export function CueEditor({cues,index,frames,choose,patch,replace}:{
  key?:number;cues:MotionCue[];index:number;frames:number;choose:(index:number)=>void;
  patch:(p:Partial<MotionCue>,jump?:boolean)=>void;replace:(cues:MotionCue[],index:number)=>void;
}){
  const c=cues[index];
  function changeKind(kind:MotionKind){
    if(c.kind===kind)return;
    const {x,y,toX,toY}=defaultCue(kind,frames,'');
    patch({kind,x,y,toX,toY,text:kind==='arrow'?'':c.text||ui('Text')},true);
  }
  function add(){
    const start=c.start+c.duration<frames?c.start+c.duration:0;
    const item={...defaultCue('callout',frames-start,ui('Label')),start};
    replace([...cues,item],cues.length);
  }
  return <div className="mt-controls">
    <div className="mt-row mt-cues">
      <select value={index} aria-label={ui('Motion cue')} onChange={e=>choose(+e.target.value)}>
        {cues.map((item,i)=><option key={i} value={i}>{i+1} · {item.text.trim()||ui(motionNames[item.kind])}</option>)}
      </select>
      <button type="button" aria-label={ui('Add cue')} title={ui('Add cue')} disabled={cues.length>=MAX_CUES} onClick={add}><Plus/></button>
      <button type="button" aria-label={ui('Remove cue')} title={ui('Remove cue')} disabled={cues.length===1}
        onClick={()=>replace(cues.filter((_,i)=>i!==index),Math.max(0,index-1))}><Trash2/></button>
    </div>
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
    <div className="mt-row">
      <input type="color" title={ui('Accent color')} aria-label={ui('Accent color')} value={c.color} onChange={e=>patch({color:e.target.value})}/>
      <input type="range" min="40" max="200" aria-label={ui('Graphic size')} value={c.size} onChange={e=>patch({size:+e.target.value})}/>
      <output>{c.size}%</output>
    </div>
    <div className="mt-timing">
      <FrameNumber label={ui('Start frame')} value={c.start} min={0} max={frames-1}
        change={start=>patch({start,duration:Math.min(c.duration,frames-start)},true)}/>
      <FrameNumber label={ui('Duration')} value={c.duration} min={1} max={frames-c.start}
        change={duration=>patch({duration},true)}/>
    </div>
  </div>;
}

export function MotionHandle({c,tip=false,patch}:{c:MotionCue;tip?:boolean;patch:(p:Partial<MotionCue>)=>void}){
  const drag=React.useRef<{x:number;y:number;fromX:number;fromY:number;inverse:DOMMatrix}>();
  const [x,y]=tip?[c.toX,c.toY]:[c.x,c.y];
  const name=tip?ui('Move pointer target'):ui('Move graphic');
  const bound=(n:number)=>Math.min(100,Math.max(0,Math.round(n)));
  function move(h:number,v:number){
    patch(tip?{toX:bound(h),toY:bound(v)}:{x:bound(h),y:bound(v)});
  }
  return <button type="button" data-motion-handle={tip?'tip':'anchor'} aria-label={name} title={name}
    className="mt-handle" style={{left:x+'%',top:y+'%'}}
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
    }}>{tip?<span/>:<span style={{transform:'translateY('+(y<16?1:-1)*Math.min(44,Math.max(20,c.size*.33))+'px)'}}><GripHorizontal/></span>}</button>;
}
