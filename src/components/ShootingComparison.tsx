import React,{useRef,useState} from 'react';
import {ArrowRight,Check,Columns2,X} from 'lucide-react';
import {ui} from '../i18n';
import {rankChoices,type reviewedTakes,type TrackChoice} from '../models/shootingComparison';
import type {VideoTask} from '../models/shootingVideoRoutes';
import {taskName,taskHint,issueText,tasks} from './shootingVideoLabel';

export function ShootingComparison({choices,current,reviews,select}:{
  choices:TrackChoice[];current:TrackChoice;reviews:ReturnType<typeof reviewedTakes>;
  select:(id:string)=>void;
}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [filter,setFilter]=useState<VideoTask>();
  const task=filter??current.task;
  const rows=rankChoices(choices,task,current.resolution,reviews);
  const best=rows.find(c=>!c.blocked);
  const {manifest,requestRange,fps}=current.plan;
  const span=+((requestRange[1]-requestRange[0])/fps).toFixed(3);
  const active=manifest.filter(m=>m.status==='included'||m.status==='omitted');
  const count=(kind:string)=>active.filter(m=>m.kind===kind).length;
  return <>
    <button type="button" className="ed-compare-open" data-testid="compare-models" aria-haspopup="dialog"
      onClick={()=>{setFilter(current.task);dialog.current?.showModal();}}>
      <Columns2 size={15}/>{ui('Compare models')}<ArrowRight size={14}/>
    </button>
    <dialog className="ed-input-dialog ed-model-compare" ref={dialog} data-testid="model-comparison"
      data-monitor-popup aria-label={ui('Compare models')} onKeyDown={e=>e.stopPropagation()}
      onClick={e=>{if(e.target===dialog.current)dialog.current?.close();}}>
      <div>
        <header>
          <div>
            <strong>{ui('Compare models')}</strong>
            <p>{ui('Selected {0}s · {1} images · {2} video clips · {3} audio clips',span,count('image'),count('video'),count('audio'))}</p>
          </div>
          <button type="button" aria-label={ui('Close')} onClick={()=>dialog.current?.close()}><X size={18}/></button>
        </header>
        <div className="ed-task-list" role="group" aria-label={ui('Video task')}>
          {tasks.filter(t=>choices.some(c=>c.task===t)).map(t=>
            <button type="button" key={t} data-task={t} aria-pressed={task===t} onClick={()=>setFilter(t)}>{taskName(t)}</button>)}
        </div>
        <div className="studio-scroll" key={task}>
          <div className="ed-compare-columns" aria-hidden="true">
            <span>{ui('Model')}</span><span>{ui('Output')}</span><span>{ui('Est. credits')}</span>
          </div>
          {!best&&<p className="ed-input-warning">{ui('No compatible model for these inputs. Review the tracks or the selected range.')}</p>}
          {rows.map(row=>{
            const {plan,disabled,blocked}=row,cap=plan.capability;
            const rating=reviews.get(cap.logicalId);
            const issue=plan.issues.find(i=>i.severity==='blocker');
            const reason=disabled?ui('Model disabled. Enable it in Settings → Model Manager.'):
              issue?issueText(issue):ui('This model does not support start and end frames.');
            return <button type="button" className="ed-compare-row" key={cap.logicalId} data-route={cap.logicalId}
              aria-pressed={current===row} disabled={blocked} onClick={()=>{dialog.current?.close();select(cap.logicalId);}}>
              <span className="ed-compare-title">
                <b>{cap.name}</b>
                {!blocked&&row===best&&rows.length>1&&<em>{ui('Suggested')}</em>}
                <small>{blocked?reason:taskHint(cap)}</small>
                {rating&&<small>{ui('In this sequence · {0} favorites · {1} rejected',rating.favorites,rating.rejects)}
                  {rating.favorites>0&&rating.billed===rating.favorites+rating.rejects&&
                    ' · '+ui('{0} cr per favorite across rated takes',+(rating.credits/rating.favorites).toFixed(2))}</small>}
              </span>
              {blocked?<span className="ed-compare-limit">{ui('Incompatible')}</span>:<>
                <span>{row.resolution} · {cap.durationPolicy==='auto'?ui('Auto'):plan.durationSec+ui('s')}</span>
                <b>{plan.costEstimate.credits===null?ui('Cost unknown'):'~'+plan.costEstimate.credits+' '+ui('cr')}</b>
                {current===row?<Check size={17}/>:<ArrowRight size={16}/>}
              </>}
            </button>;
          })}
        </div>
        <footer>{ui('Sorted by timing, resolution, your take ratings, then estimated credits. No live test.')}</footer>
      </div>
    </dialog>
  </>;
}
