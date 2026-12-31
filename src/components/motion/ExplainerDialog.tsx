import React,{useContext,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {ArrowLeft,Bot,Check,Circle,Clapperboard,FileText,Film,Layers,Pause,Play,Plus,Sparkles,Type,X} from 'lucide-react';
import {ui} from '../../i18n';
import {emptyStudio,type ProductionAsset,type ProductionLibrary,type ProductionStudio} from '../../models/assets';
import {motionScript} from '../../models/motionSync';
import {continueVoice,createExplainer,editableRows,explainerPictures,explainerWork,sameExplainerFormat,maxSections,newSection,pendingActions,pictureProblem,seedSections,staleExplainer,
  type ExplainerRow,type SeedMode} from '../../models/explainer';
import {dataIssue} from '../../models/motionData';
import {motionDimensions,validCues,type MotionCue} from '../../models/motion';
import {sequenceIdentity,suggestDuplicateName} from '../../models/namedSequences';
import {shootingBoards} from '../../models/shootingReferences';
import {frameToSeconds} from '../../models/timebase';
import {AgentContext,useAgentTools} from '../agent/agentBridge';
import {chartIssue} from './chartLayout';
import {projectedSection,runExplainerJob} from './renderExplainer';
import type {Progress} from './renderMotion';
import {ExplainerInspector} from './ExplainerInspector';
import {ExplainerStage,type Playback} from './ExplainerStage';

type Props={
  studio:ProductionStudio;assets:ProductionAsset[];projectId:string;close:()=>void;
  flush:()=>Promise<ProductionLibrary>;save:(studio:ProductionStudio,revision:number)=>Promise<ProductionLibrary>;
  publish:(library:ProductionLibrary,previous:ProductionLibrary)=>void;
};
type Run={saving:boolean;task?:string;current?:number;total?:number;progress?:Progress};
const equals=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
const nameOf=(mode:SeedMode)=>({brief:'Brief',story:'Storyboard',script:'Script',timeline:'Editing',prompts:'Prompts',write:'Write'})[mode];

export default function ExplainerDialog({studio,assets,projectId,flush,save,publish,close}:Props){
  const q=studio.sequence,{fps,ratio,explainer:plan}=q;
  const {width,height}=motionDimensions(q);
  const media=useMemo(()=>new Map(assets.map(a=>[a.id,a])),[assets]);
  const initial=useMemo(()=>editableRows(q),[q]);
  const [rows,setRows]=useState<ExplainerRow[]>(initial);
  const [choosing,choose]=useState(!plan);
  const [sourceText,write]=useState('');
  const [name,rename]=useState(plan?.name??ui('Explainer'));
  const [index,select]=useState(0);
  const [cueIndex,selectCue]=useState(0);
  const [graphic,page]=useState(false);
  const [frame,seek]=useState(0);
  const [playback,setPlayback]=useState<Playback>();
  const [transcripts]=useState(()=>new Map());
  const [run,status]=useState<Run>();
  const [error,warn]=useState('');
  const dialog=useRef<HTMLDialogElement>();
  const host=useContext(AgentContext);
  const active=useRef<AbortController>();
  const alive=useRef(true);
  const review=rows[index];
  const included=rows.filter(r=>r.included);
  const length=included.reduce((n,r)=>n+r.frames,0);
  const existing=useMemo(()=>sameExplainerFormat(q)&&name===plan.name&&equals(initial,rows),[q,initial,rows,name]);
  const pending=useMemo(()=>existing?pendingActions(plan):[],[plan,existing]);
  const estimate=useMemo(()=>{
    const items=explainerWork(q,rows);
    const count=existing?pending.length:items.reduce((n,v)=>n+v.renders,0);
    const frames=existing?pending.reduce((n,v)=>n+v.row.frames,0):items.reduce((n,v)=>n+v.renders*v.row.frames,0);
    const ready=items.reduce((n,v)=>n+1+Number(!!v.row.cues.length),0)-count;
    return {count,frames,ready};
  },[rows,q,existing,pending]);
  const finished=existing&&!pending.length;
  const preview=useMemo(()=>{
    if(!review)return;
    try{return {row:projectedSection(studio,review),problem:''};}
    catch(e){return {row:review,problem:e.message};}
  },[studio,review]);
  const row=preview?.row;
  const at=Math.min(frame,(row?.frames||1)-1);
  const problems=useMemo(()=>rows.map(r=>!r.included?'':pictureProblem(studio,r,media,fps)||
    r.cues.map(c=>dataIssue(c.kind,c.data)).find(Boolean)||chartIssue(r.cues,width,height)||
    (!r.title.trim()?'Review the selected shots and data.':'')),[rows,studio,media,fps,width,height]);
  const note=row?.included&&(preview?.problem||problems[index]);
  const frozen=!!run;
  const usable=useMemo(()=>{
    const available=new Set(explainerPictures(studio,assets).map(a=>a.id));
    return q.clips.filter(c=>!c.disabled&&available.has(c.assetId)).length;
  },[studio,assets]);
  const sources:[SeedMode,typeof Film,number][]=[
    ['story',Clapperboard,studio.shots.length],['script',FileText,motionScript(studio,q)?.slots.length??0],
    ['brief',Type,studio.brief.trim()?1:0],
    ['timeline',Film,usable],['prompts',Layers,studio.promptAssets?.length??0],
  ];
  useLayoutEffect(()=>{
    const el=dialog.current;alive.current=true;el.showModal();
    return ()=>{alive.current=false;active.current?.abort();el.close();};
  },[]);
  useLayoutEffect(()=>{
    const list=dialog.current?.querySelector<HTMLElement>('.ex-list');
    const item=list?.querySelector<HTMLElement>('[data-current=true]');
    if(!item)return;
    const reveal=()=>{
      const box=list.getBoundingClientRect(),rect=item.getBoundingClientRect();
      if(rect.left<box.left||rect.right>box.right)list.scrollLeft+=rect.left-box.left-8;
      if(rect.top<box.top||rect.bottom>box.bottom)list.scrollTop+=rect.top-box.top-8;
    };
    reveal();
    const observer=new ResizeObserver(reveal);
    observer.observe(list);
    return ()=>observer.disconnect();
  },[index,choosing,review?.id]);
  function begin(mode?:Playback['mode'],from=0,end=row?.frames){
    if(!mode){setPlayback(undefined);return;}
    if(mode==='all'){
      const i=rows.findIndex(r=>r.included);
      if(i<0)return;
      focus(rows,i);from=0;end=rows[i].frames;
    }else if(mode==='shot')from=at>=row.frames-1?0:at;
    setPlayback({mode,start:from,end});seek(from);
  }
  function advance(){
    if(!playback)return;
    const i=rows.findIndex((r,n)=>n>index&&r.included);
    if(playback.mode==='all'&&i>=0){
      focus(rows,i);seek(0);setPlayback({mode:'all',start:0,end:rows[i].frames});
    }else{seek(playback.end-1);setPlayback(undefined);}
  }
  function focus(items:ExplainerRow[],i:number){
    setPlayback(undefined);
    warn('');setRows(items);
    const r=items[i];
    select(i);selectCue(0);seek(r?Math.floor((r.frames-1)/2):0);
    if(!r)choose(true);
  }
  function seed(mode:SeedMode){
    try{
      const items=seedSections(studio,assets,mode,sourceText);
      if(!items.length)throw Error('Add a shot or type a short script.');
      focus(items,0);choose(false);page(false);
    }catch(e){warn(e.message);}
  }
  function update(next:ExplainerRow,i=index){
    setPlayback(undefined);
    warn('');setRows(rows.map((r,n)=>i===n?next:r));
  }
  function move(i:number){
    const items=rows.slice();[items[i],items[index]]=[items[index],items[i]];focus(items,i);
  }
  function add(){
    const next=newSection(ui('Shot')+' '+(rows.length+1),fps);
    const items=[...rows,next];focus(items,items.length-1);page(false);choose(false);
  }
  function accept(cues:MotionCue[]){
    if(!row||active.current)throw Error(staleExplainer);
    const i=cues.length>row.cues.length?row.cues.length:Math.min(cueIndex,cues.length-1);
    update({...row,cues});selectCue(i);page(true);seek(cues[i].start+Math.floor((cues[i].duration-1)/2));
  }
  const canSuggest=row&&!choosing&&!frozen&&(!row.cues.length||validCues(row.cues,row.frames));
  useAgentTools({
    priority:5,area:'Editing',actions:{},label:ui('Explainer'),blocked:!canSuggest,
    revision:[rows,index,cueIndex,choosing,frozen],
    ...(canSuggest&&{motion:{request:{fps,ratio,frames:row.frames,cues:row.cues,
        ...(row.cues.length>0&&{selectedCue:cueIndex})},dialog,preview:accept}}),
  });
  async function start(){
    if(active.current||!included.length)return;
    if(finished){close();return;}
    setPlayback(undefined);
    const controller=new AbortController();
    active.current=controller;
    const {signal}=controller;
    warn('');status({saving:true});
    try{
      let next:ProductionStudio;
      if(!existing){
        const prepared=rows.map((item,i)=>{
          if(!item.included)return item;
          try{
            const r=projectedSection(studio,item);
            const issue=pictureProblem(studio,r,media,fps)||chartIssue(r.cues,width,height);
            if(issue||!r.title.trim()||r.cues.length&&!validCues(r.cues,r.frames))
              throw Error(issue||'Review the selected shots and data.');
            return r;
          }catch(e){focus(rows,i);throw e;}
        });
        const taken=[sequenceIdentity(studio).name,...studio.savedSequences?.map(s=>s.name)??[]];
        const title=taken.includes(name.trim())?suggestDuplicateName(name.trim(),taken):name.trim();
        next=createExplainer(studio,assets,prepared,title);
      }
      let saved=await flush();
      signal.throwIfAborted();
      if(!saved||!equals(shootingBoards(saved.studio??emptyStudio()),studio))throw Error(staleExplainer);
      if(next){
        const result=await save(next,saved.revision);
        if(!alive.current)return;
        publish(result,saved);saved=result;
        setRows(next.sequence.explainer.rows);rename(next.sequence.explainer.name);
      }
      const tasks=pendingActions(saved.studio.sequence.explainer);
      for(const [n,task] of tasks.entries()){
        signal.throwIfAborted();
        const progress=(p?:Progress)=>{
          if(alive.current)status({task:task.row.title,current:n+1,total:tasks.length,progress:p,saving:p?.stage==='saving'});
        };
        progress();
        const result=await runExplainerJob(projectId,saved,task.id,signal,progress);
        if(!alive.current)return;
        publish(result.library,saved);saved=result.library;
      }
      if(alive.current)close();
    }catch(e){
      if(alive.current)warn(signal.aborted?'':e.message||'Motion render failed.');
    }finally{
      active.current=undefined;if(alive.current)status(undefined);
    }
  }
  function cancel(){
    if(run?.saving)return;
    if(active.current)active.current.abort();else close();
  }
  return <dialog ref={dialog} className="mt-dialog ex-dialog" data-testid="explainer" aria-label={ui('Explainer')}
    onCancel={e=>{e.preventDefault();cancel();}}>
    <header className="mt-row">
      {!choosing?<button type="button" aria-label={ui('Choose source')} title={ui('Choose source')}
        disabled={frozen} onClick={()=>{begin();choose(true);warn('');}}><ArrowLeft/></button>:<Clapperboard/>}
      <strong>{ui('Explainer')}</strong>
      <span>{'HyperFrames'} · {fps} fps</span>
      <div className="mt-space"/>
      {!choosing&&<input aria-label={ui('Timeline name')} disabled={frozen} value={name} maxLength={180}
        onChange={e=>rename(e.target.value)}/>}
      <button type="button" disabled={frozen} aria-label={ui('Close')} title={ui('Close')} onClick={close}><X/></button>
    </header>
    {choosing?<div className="ex-start">
      <div className="ex-sources">
        {sources.filter(([,,n])=>n>0).map(([mode,Icon,n])=><button key={mode} type="button" data-seed={mode}
          onClick={()=>seed(mode)}><Icon/>{ui(nameOf(mode))}<small>{n}</small></button>)}
      </div>
      <textarea data-testid="ex-script" aria-label={ui('Script')} placeholder={ui('One shot per line')}
        value={sourceText} maxLength={24000} onChange={e=>write(e.target.value)}/>
      <div className="mt-row">
        {rows.length>0&&<button type="button" onClick={()=>choose(false)}>{ui('Back to plan')}</button>}
        <div className="mt-space"/>
        <button type="button" className="mt-apply" data-seed="write" disabled={!sourceText.trim()}
          onClick={()=>seed('write')}><Sparkles/>{ui('Plan shots')}</button>
      </div>
      {error&&<span role="alert">{ui(error)}</span>}
    </div>:row&&<>
      <div className="ex-body">
        <fieldset className="ex-list" disabled={frozen}>
          {rows.map((r,i)=><div className="ex-row" key={r.id} data-current={i===index} data-included={r.included}>
            <button type="button" aria-pressed={r.included} aria-label={ui('Include shot {0}',i+1)}
              title={ui('Include shot {0}',i+1)} onClick={()=>update({...r,included:!r.included},i)}>
              {r.included?<Check/>:<Circle/>}
            </button>
            <button type="button" data-ex-row={i} aria-current={index===i}
              title={problems[i]?ui(problems[i]):r.title} onClick={()=>focus(rows,i)}>
              <b>{problems[i]&&<span className="mt-caution">{'⚠ '}</span>}{i+1} · {r.title}</b>
              <small>{frameToSeconds(r.frames,fps).toFixed(2)}s · {r.picture.kind==='camera'?ui('Camera Lab'):
                r.picture.kind==='matte'?ui('Solid color'):media.get(r.picture.assetId)?.name}</small>
            </button>
          </div>)}
          <button type="button" className="ex-add" data-testid="ex-add" onClick={add} disabled={rows.length>=maxSections}>
            <Plus/>{ui('Shot')}</button>
        </fieldset>
        <ExplainerStage key={'stage-'+row.id} row={row} playback={playback} play={begin} showAll={included.length>1} advance={advance} projectId={projectId} studio={studio} assets={assets}
          frame={at} seek={seek} disabled={frozen}
          selected={graphic?cueIndex:-1} update={update}/>
        <ExplainerInspector key={'inspector-'+row.id} studio={studio} assets={assets} row={row} frame={at}
          cache={transcripts} audition={playback?.mode==='voice'} listen={(start,end)=>begin('voice',start,end)}
          seek={value=>{begin();seek(value);}}
          graphic={graphic} page={v=>{begin();page(v);}} index={Math.min(cueIndex,row.cues.length-1)} select={selectCue}
          across={row.included&&row.voice&&rows.slice(index+1).some(r=>r.included)?()=>{
            try{focus(continueVoice(rows,index,media.get(row.voice.assetId),fps),index);}catch(e){warn(e.message);}
          }:undefined}
          update={update} warn={warn} frozen={frozen} up={index>0?()=>move(index-1):undefined}
          down={index<rows.length-1?()=>move(index+1):undefined}
          remove={()=>focus(rows.filter((_,i)=>i!==index),Math.max(0,index-1))}/>
      </div>
      <footer className="mt-row">
        {host&&<button type="button" title={ui('Agent')} aria-label={ui('Agent')} data-testid="ex-agent"
          disabled={!canSuggest} onClick={()=>void host.open('toggle',true)}><Bot/></button>}
        {run?<span role="status" data-testid="ex-progress">{run.total?run.current+' / '+run.total+' · '+run.task:ui('Saving…')}
          {run.progress?.stage==='drawing'?' · '+(run.progress.frame+1)+' f':run.progress?.stage==='encoding'?' · '+ui('Encoding…'):''}</span>:
          error||note?<span role="alert">{ui(error||note)}</span>:
            <span data-testid="ex-estimate" title={ui('{0} ready · {1} frames to render',estimate.ready,estimate.frames)}>
              {included.length} / {rows.length} · {ui('{0}s · 0 cr',frameToSeconds(length,fps).toFixed(2))}
              {!existing&&estimate.count>0&&' · '+ui('{0} to render',estimate.count)}
            </span>}
        <div className="mt-space"/>
        {!finished&&<button type="button" data-testid="ex-cancel" disabled={run?.saving} onClick={cancel}>
          {run?<><Pause/>{ui('Pause')}</>:ui('Cancel')}</button>}
        <button type="button" className="mt-apply" data-testid="ex-create" disabled={frozen||!included.length||!name.trim()||!!note}
          onClick={()=>void start()}>
          {existing&&!finished?<><Play/>{ui('Resume')} · {pending.length}</>:<><Check/>{finished?ui('Done'):
            plan?ui('New version'):ui('Create timeline')}</>}
        </button>
      </footer>
    </>}
  </dialog>;
}
