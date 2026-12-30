import React, { useState } from 'react';
import { ArrowDownToLine, ArrowUpFromLine, Camera, Move3d, Rotate3D, Scaling, PersonStanding, RotateCcw, RotateCw, Plus, Minus, Magnet } from 'lucide-react';
import { ui } from '../../i18n';
import { ToggleSwitch } from '../../ui/ToggleSwitch';
import { clamp, round, startAt } from '../../models/cameraLab';
import { fpsExact } from '../../models/timebase';
import { baseAt, groundObject, objectAngles, putBase, stageLimit, verticalAction } from '../../models/stageMotion';
import { ACTOR, angleLimit, controlOf, showObject, faceEye, followCamera, personAt, poseAt, poses, putControlKey, scaleObject, sizeObject, sizeOf } from '../../models/objectTransform';
import { objectLabel } from './controls';
import { axesFor } from './worldView';
import { PlanKeys } from './Plan';
import './objectControls.css';

const tools = [
  ['position', Move3d, 'Move', 'G'],
  ['rotation', Rotate3D, 'Rotate', 'R'],
  ['size', Scaling, 'Size', 'S'],
  ['pose', PersonStanding, 'Pose', ''],
];
const poseNames = {stand:'Stand',sit:'Sit',lie:'Lie down',run:'Run'};
export function ObjectTools({tool,change,person,compact=false}) {
  return <div className={'obj-modes'+(compact?' obj-compact':'')} role="group" aria-label={ui('Object controls')}>
    {tools.filter(([id])=>id!=='pose'||person&&!compact).map(([id,Icon,label,key])=>{
      const title=ui(label)+(key?' · '+key:'');
      return <button key={id} type="button" data-object-tool={id} aria-pressed={tool===id}
        aria-label={title} title={title} onClick={()=>change(id)}>
        <Icon size={16}/>{!compact&&<span>{ui(label)}</span>}
      </button>;
    })}
  </div>;
}
function Field({title,caption,value,onValue,code,axis,step=.01,min,max,disabled=false,stop}) {
  const shown=round(value,3);
  return <label data-axis={axis} title={title}>
    <span>{caption}</span>
    <input type="number" aria-label={title} data-object-value={code} min={min} max={max}
      step={step} key={shown} defaultValue={shown} disabled={disabled}
      onFocus={e=>{stop();e.currentTarget.select();}}
      onKeyDown={e=>{
        if(e.key==='Escape'){e.stopPropagation();e.currentTarget.value=String(shown);e.currentTarget.blur();}
        if(e.key==='Enter')e.currentTarget.blur();
      }}
      onBlur={e=>{
        const input=e.currentTarget, n=input.valueAsNumber;
        input.value=String(shown);
        if(Number.isFinite(n)&&n!==shown)onValue(clamp(n,min,max));
      }}/>
  </label>;
}
export function ObjectControls({s,k,selection:index,frame,local,commit,seek,stop,say,choose,up,locks,eye,
  tool,setTool,linked,setLinked,changeUp,showKeys}) {
  const [height,setHeight]=useState(.9);
  const [length,setLength]=useState(.8);
  const last=startAt(s)-1;
  const u=frame/last;
  const person=personAt(s,index);
  const current=tool==='pose'&&!person?'position':tool;
  const move=current==='position', rotate=current==='rotation', resize=current==='size';
  const pos=baseAt(s,index,u), angles=objectAngles(s,index,u,eye);
  const dims=sizeOf(s,index),pose=poseAt(s,index,u);
  const follow=!!controlOf(s,index)?.faceCamera;
  const hidden=!!controlOf(s,index)?.hidden;
  const peers=person && resize?[ACTOR,...s.extras.map((_,i)=>i)].filter(i=>i!==index&&personAt(s,i)):[];
  const apply=next=>{if(next!==s)commit(next,frame,index);};
  const turn=(r,manual=true)=>apply(putControlKey(manual&&follow?followCamera(s,index,false):s,index,frame,'rotation',r));
  const spin=n=>turn([angles[0],angles[1]+n,angles[2]]);
  const vertical=(kind)=>{
    const duration=Math.min(last-frame,Math.round(fpsExact(s.fps)*length));
    const next=verticalAction(s,index,frame,kind,height,duration);
    if(next===s)return say(ui('Leave enough frames before the next position key.'));
    apply(next);
  };
  const radial=[1,2,3].includes(s.extras[index]?.shape);
  const fieldLabels=[radial?'Diameter':'Width',person?'Standing height':'Height','Depth (m)'];
  const keyProps={s,k,frame,local,target:index,seek,commit,select:choose,stop,channel:current};
  return <section className="obj-controls" data-testid="object-controls" data-mode={current}>
    {hidden&&<div className="obj-caption">
      <b>{ui('Show in scene')}</b><ToggleSwitch label={ui('Show in scene')} checked={false} onChange={()=>apply(showObject(s,index,true))}/>
    </div>}
    <ObjectTools tool={current} person={person} change={setTool}/>
    {move||rotate?<><div className="obj-caption">
      <b>{move?ui('Position')+' · m':ui('Rotation')+' · °'}</b>
      <button type="button" data-object-up={up} onClick={()=>changeUp(up==='Z'?'Y':'Z')}
        title={ui('Switch vertical axis')}>{up} ↑</button>
    </div>
    <div className="obj-fields">
      {axesFor(up).map(({name,index:j,sign})=>{
        const locked=move&&locks[j];
        const title=locked?ui('{0} is locked in Plan',name):move?
          (j===1?ui('Above ground')+' · '+name:ui('Position')+' '+name)+' (m)':ui('Rotation')+' '+name+' (°)';
        return <Field key={name} caption={name} title={title} code={name} axis={name} stop={stop}
          disabled={locked} step={move?.01:1} min={move?(j===1?0:-stageLimit):-angleLimit}
          max={move?stageLimit:angleLimit} value={(move?pos:angles)[j]*sign}
          onValue={n=>{
            if(move)apply(putBase(s,index,frame,pos.map((v,i)=>i===j?sign*n:v)));
            else turn(angles.map((v,i)=>i===j?sign*n:v),j===1);
          }}/>;
      })}
    </div></>:resize?<><div className="obj-caption">
      <b>{ui('Dimensions')} · m</b><small>{ui('Whole scene')}</small>
    </div>
    <div className="obj-fields">
      {dims.map((v,j)=><Field key={j} title={ui(fieldLabels[j])} caption={ui(fieldLabels[j]).replace(' (m)','')}
        code={['w','h','d'][j]} min={.01} max={8} step={.001} value={v} stop={stop} disabled={radial&&j===2}
        onValue={n=>apply(linked?scaleObject(s,index,n/v):sizeObject(s,index,dims.map((v,i)=>j===i?n:v)))}/>)}
    </div>
    <div className="obj-caption">
      <b>{ui('Keep proportions')}</b><ToggleSwitch label={ui('Keep proportions')} checked={linked} onChange={setLinked}/>
    </div>
    <div className="obj-row">
      <button type="button" data-scale=".5" onClick={()=>apply(scaleObject(s,index,.5))}>½×</button>
      <button type="button" data-scale=".9" onClick={()=>apply(scaleObject(s,index,.9))}><Minus size={14}/>10%</button>
      <button type="button" data-scale="1.1" onClick={()=>apply(scaleObject(s,index,1.1))}><Plus size={14}/>10%</button>
      <button type="button" data-scale="2" onClick={()=>apply(scaleObject(s,index,2))}>2×</button>
    </div>
    {peers.length>0&&<select aria-label={ui('Match height to')} data-testid="match-height" value=""
      onChange={e=>{
        if(e.target.value!=='')apply(scaleObject(s,index,sizeOf(s,+e.target.value)[1]/dims[1]));
      }}>
      <option value="">{ui('Match height')}</option>
      {peers.map(i=><option key={i} value={i}>{objectLabel(s,i)} · {round(sizeOf(s,i)[1],3)} m</option>)}
    </select>}
    </>:<div className="obj-poses">
      {poses.map(id=><button type="button" data-pose={id} key={id} aria-pressed={id===pose}
        onClick={()=>apply(putControlKey(s,index,frame,'pose',id))}>
        <PoseIcon pose={id}/>{ui(poseNames[id])}
      </button>)}
    </div>}
    {showKeys&&!resize&&<PlanKeys {...keyProps} label={move?ui('Position'):rotate?ui('Rotation'):ui('Pose')}/>}
    {move&&<>
      <div className="obj-row">
        <button type="button" data-object-action="ground" title={ui('Snap to floor')} disabled={locks[1]}
          onClick={()=>apply(groundObject(s,index,frame))}><Magnet size={15}/>{ui('Floor')}</button>
        <button type="button" data-object-action="jump" disabled={locks[1]||last-frame<2}
          onClick={()=>vertical('jump')}><ArrowUpFromLine size={15}/>{ui('Jump')}</button>
        <button type="button" data-object-action="fall" disabled={locks[1]||frame===last}
          onClick={()=>vertical('fall')}><ArrowDownToLine size={15}/>{ui('Fall')}</button>
      </div>
      <details className="obj-options">
        <summary>{ui('Jump / Fall')} · {height} m · {length} {ui('s')}</summary>
        <div className="obj-fields">
          <Field title={ui('Jump height')} caption={ui('Height')+' · m'} value={height} min={.01} max={stageLimit}
            code="height" stop={stop} onValue={setHeight}/>
          <Field title={ui('Action duration')} caption={ui('Duration')+' · '+ui('s')} value={length} min={.1} max={60}
            code="duration" stop={stop} onValue={setLength}/>
        </div>
      </details>
    </>}
    {rotate&&<div className="obj-row">
      <button type="button" data-spin="-90" onClick={()=>spin(-90)}><RotateCcw size={14}/>90°</button>
      <button type="button" data-spin="reset" title={ui('Reset rotation')} onClick={()=>turn([0,0,0])}>0°</button>
      <button type="button" data-spin="90" onClick={()=>spin(90)}><RotateCw size={14}/>90°</button>
    </div>}
    {!resize&&<div className="obj-facing">
      <button type="button" data-object-action="face" title={ui('Face the camera at this frame')}
        onClick={()=>{turn(faceEye(angles,pos,eye));setTool('rotation');}}><Camera size={16}/>{ui('Face camera')}</button>
      <div className="obj-caption"><span>{ui('Follow camera')}</span>
        <ToggleSwitch label={ui('Follow camera')} checked={follow}
          onChange={on=>on?apply(followCamera(s,index,true)):turn(angles)}/>
      </div>
    </div>}
    {!hidden&&<div className="obj-caption">
      <span>{ui('Show in scene')}</span><ToggleSwitch label={ui('Show in scene')} checked={true} onChange={()=>apply(showObject(s,index,false))}/>
    </div>}
  </section>;
}

// Simple side silhouettes keep all four choices recognisable at 32 px.
function PoseIcon({pose}) {
  const [head,path]={
    stand:[[16,5],'M16 10V19M9 15L16 11 23 15M12 28L16 19 20 28'],
    sit:[[12,6],'M12 11V19H22V28M12 12L17 16H22M6 20H16M8 20V28'],
    lie:[[5,18],'M10 18H28M9 16L15 14 19 18M3 23H29'],
    run:[[21,5],'M18 10L13 18 21 21 25 27M13 18L8 23 3 18M9 14L13 9 21 13 26 9'],
  }[pose];
  return <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
    <circle cx={head[0]} cy={head[1]} r="3" fill="currentColor"/>
    <path d={path} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>;
}
