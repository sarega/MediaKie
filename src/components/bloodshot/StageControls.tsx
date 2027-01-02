import React from 'react';
import {ui} from '../../i18n';
import type {StageLook,StageSpec} from '../../models/stageSpec';

const values: [keyof StageLook,string,number,number,number,string][]=[
  ['keyX','Key light X',-10,10,.1,'m'],['keyY','Light height',1,12,.1,'m'],['energy','Light intensity',1,400,1,''],
  ['roughness','Roughness',.05,1,.01,''],['metallic','Metallic',0,1,.01,''],['seed','Sample seed',1,999999,1,'']
];
export function StageControls({spec,change}:{spec:StageSpec;change:(s:StageSpec)=>void}){
  return <>
    <small>{ui('{0} objects',spec.objects.filter(o=>o.id!=='set').length)} · {spec.sensorMm} mm ·
      {' '}{spec.camera[0].mm} → {spec.camera.at(-1).mm} mm · {ui(spec.night?'Night':'Day')}</small>
    <div className="mk-controls">
      {values.map(([key,label,min,max,step,unit])=><label key={key}>{ui(label)}
        <div className="mk-value"><input type="number" data-control={key} min={min} max={max} step={step}
          value={spec.look[key]} onChange={e=>{
            const n=e.target.valueAsNumber;
            if(Number.isFinite(n))change({...spec,look:{...spec.look,[key]:n}});
          }} onBlur={()=>change({...spec,look:{...spec.look,[key]:Math.min(max,Math.max(min,
            key==='seed'?Math.round(spec.look[key]):spec.look[key]))}})}/><small>{unit}</small></div>
      </label>)}
    </div>
    <small>{ui('Camera and object motion come from the selected shot. Material settings affect primitives. The first build may take a few minutes.')}</small>
  </>;
}
