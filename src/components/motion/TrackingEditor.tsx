import React from 'react';
import {ChevronLeft,ChevronRight,Diamond,DiamondMinus} from 'lucide-react';
import {ui} from '../../i18n';
import type {ProductionStudio} from '../../models/assets';
import type {CameraScene} from '../../models/cameraLab';
import type {MotionCue} from '../../models/motion';
import {followAt,freezeTarget,putPoint,type FollowPolicy,type ObjectLink} from '../../models/motionTrack';
import {stageSubjects} from './projection';

// Percentages within the same neutral block bounds used for projection.
// The two visible projector hubs are at y=1.333 on the 1.514 m Look model.
export function anchorChoices(scene:CameraScene,object:string):[string,ObjectLink['anchor']][]{
  const anchors:[string,ObjectLink['anchor']][]=[['Center',[50,50,50]]];
  if(object==='prop'&&scene.prop.type==='projector')
    anchors.push(['Left reel',[25,88,77]],['Right reel',[75,88,77]],['Projection lens',[100,68,50]]);
  anchors.push(['Top',[50,100,50]],['Bottom',[50,0,50]]);
  return anchors;
}

export function TrackingEditor({cue,studio,frame,shotId,patch,park,preferredScene,preferredShot}:{
  preferredScene?:string;preferredShot?:string;cue:MotionCue;studio:ProductionStudio;frame:number;shotId?:string;
  patch:(p:Partial<MotionCue>)=>void;park:(frame:number)=>void;
}){
  const {follow}=cue;
  const scenes=studio?.workshop?.scenes??[];
  const rig=follow?.mode==='3d'?follow:undefined;
  const link=rig?.link;
  const scene=scenes.find(s=>s.id===link?.sceneId);
  const items=scene?stageSubjects(scene):[];
  const anchors=scene?anchorChoices(scene,link.objectId):[];
  const currentAnchor=anchors.find(([_,p])=>p.every((v,i)=>v===link.anchor[i]))?.[0]??'';
  const point=followAt(cue,frame);
  const keys=follow?.keys??[];
  const active=keys.find(p=>p[0]===frame);
  const before=keys.filter(p=>p[0]<frame).at(-1),after=keys.find(p=>p[0]>frame);
  const manual=follow?.mode==='2d'||rig?.lost==='manual';
  const status=rig?.samples[frame]?.[2];
  const missing=rig?.samples.flatMap((p,f)=>p[2]&&f>=cue.start&&f<cue.start+cue.duration?[f]:[])??[];
  function connect(s:CameraScene,shot?:string){
    const options=stageSubjects(s),camera=s.shots.find(k=>k.id===shot)??s.shots[0];
    const subject=options.find(p=>p.id===camera.subject||p.id==='item:'+camera.targetId)??options[0];
    patch({follow:{mode:'3d',keys:[],lost:'hide',samples:[],
      link:{sceneId:s.id,shotId:camera.id,objectId:subject?.id??'prop',anchor:[50,50,50],shift:0}}});
  }
  function mode(key:string){
    if(key==='fixed')patch(freezeTarget(cue,frame));
    else if(key==='2d')patch({follow:putPoint({mode:'2d',keys:[]},frame,point?.[0]??cue.toX,point?.[1]??cue.toY)});
    else{
      const origin=studio.storyboard?.scenes.flatMap(s=>s.cameras).find(cam=>cam.shotId===shotId);
      const match=scenes.find(s=>s.id===(preferredScene??origin?.sceneId))??scenes.find(s=>s.id===studio.workshop.activeId)??scenes[0];
      if(match)connect(match,preferredShot??origin?.cameraId);
    }
  }
  function update(p:Partial<ObjectLink>){
    patch({follow:{...rig,link:{...link,...p}}});
  }
  function key(){
    patch({follow:active?{...follow,keys:keys.filter(k=>k[0]!==frame)}:
      putPoint(follow,frame,point?.[0]??cue.toX,point?.[1]??cue.toY)});
  }
  return <div className="mt-stack mt-follow">
    <select aria-label={ui('Pointer tracking')} data-testid="motion-follow" value={follow?.mode??'fixed'}
      onChange={e=>mode(e.target.value)}>
      <option value="fixed">{ui('Fixed point')}</option>
      <option value="2d">{ui('2D keys')}</option>
      <option value="3d" disabled={!scenes.length}>{ui('Camera Lab')}</option>
    </select>
    {rig&&<>
      <select aria-label={ui('Camera Lab scene')} data-testid="motion-scene" value={scene?.id??''}
        onChange={e=>connect(scenes.find(s=>s.id===e.target.value))}>
        {!scene&&<option value="" disabled>{ui('Choose a scene')}</option>}
        {scenes.map(s=><option key={s.id} value={s.id}>{s.title}</option>)}
      </select>
      {scene&&<>
        <select aria-label={ui('Camera shot')} value={scene.shots.some(k=>k.id===link.shotId)?link.shotId:''}
          onChange={e=>update({shotId:e.target.value})}>
          <option value="" disabled>{ui('Choose a shot')}</option>
          {scene.shots.map((k,i)=><option key={k.id} value={k.id}>{i+1} · {k.name}</option>)}
        </select>
        <select data-testid="motion-object" aria-label={ui('Track object')} value={items.some(o=>o.id===link.objectId)?link.objectId:''}
          onChange={e=>update({objectId:e.target.value,anchor:[50,50,50]})}>
          <option value="" disabled>{ui('Choose an object')}</option>
          {items.map(o=><option key={o.id} value={o.id}>{o.index<0?ui(o.title):o.title}</option>)}
        </select>
        <select data-testid="motion-anchor" aria-label={ui('Anchor point')} value={currentAnchor}
          onChange={e=>update({anchor:anchors.find(([name])=>name===e.target.value)[1]})}>
          <option value="" disabled>{ui('Custom')}</option>
          {anchors.map(([name])=><option key={name} value={name}>{ui(name)}</option>)}
        </select>
        <div className="mt-axis">
          {['X','Y','Z'].map((a,i)=><label key={a}>{a} %
            <input type="number" aria-label={ui('Object anchor {0}',a)} min={0} max={100} step={1} value={link.anchor[i]}
              onChange={e=>{
                const anchor=link.anchor.slice() as ObjectLink['anchor'];
                anchor[i]=Math.min(100,Math.max(0,+e.target.value));update({anchor});
              }}/>
          </label>)}
        </div>
        <label>{ui('Camera offset (frames)')}
          <input type="number" min={-864000} max={864000} value={link.shift} onChange={e=>{
            const shift=+e.target.value;
            if(Number.isInteger(shift)&&Math.abs(shift)<=864000)update({shift});
          }}/>
        </label>
        <label>{ui('If hidden or outside')}
          <select value={rig.lost} data-testid="motion-lost" onChange={e=>patch({follow:{...rig,lost:e.target.value as FollowPolicy}})}>
            <option value="hide">{ui('Hide cue')}</option>
            <option value="hold">{ui('Hold last point')}</option>
            <option value="manual">{ui('2D keys')}</option>
          </select>
        </label>
        {missing.length>0&&<button type="button" onClick={()=>park(missing.find(f=>f>frame)??missing[0])}>
          {status===2?ui('Occluded'):status===1?ui('Outside frame'):ui('Hidden frames')} · {missing.length} f <ChevronRight/>
        </button>}
      </>}
    </>}
    {manual&&<div className="mt-row mt-keypad">
      <button type="button" title={ui('Previous keyframe')} aria-label={ui('Previous keyframe')}
        disabled={!before} onClick={()=>park(before[0])}><ChevronLeft/></button>
      <button type="button" data-testid="motion-point-key" aria-pressed={!!active} onClick={key}
        disabled={!!active&&follow.mode==='2d'&&keys.length===1||!!rig&&!status}
        title={active?ui('Delete keyframe'):ui('Add keyframe')} aria-label={active?ui('Delete keyframe'):ui('Add keyframe')}>
        {active?<DiamondMinus/>:<Diamond/>}{frame} f · {keys.length}</button>
      <button type="button" title={ui('Next keyframe')} aria-label={ui('Next keyframe')}
        disabled={!after} onClick={()=>park(after[0])}><ChevronRight/></button>
    </div>}
    {point&&<output data-testid="motion-tip">X {point[0].toFixed(1)}% · Y {point[1].toFixed(1)}%</output>}
  </div>;
}
