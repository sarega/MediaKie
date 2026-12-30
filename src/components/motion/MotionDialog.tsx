import React,{useContext,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {Bot,Check,ChevronLeft,ChevronRight,Pause,Play,Sparkles,X} from 'lucide-react';
import {ui} from '../../i18n';
import type {ProductionAsset,ProductionLibrary,ProductionSequence} from '../../models/assets';
import {defaultCue,hasPointer,motionDimensions,motionTarget,resolveMotion,validCues,type MotionContext,type MotionCue} from '../../models/motion';
import {fpsExact} from '../../models/timebase';
import {clipDuration,clipSpeed,videoTrackKey} from '../../models/sequence';
import {AgentContext,useAgentTools} from '../agent/agentBridge';
import type {MotionPlayer} from './hyperframes';
import {renderMotion,type MotionResult,type Progress} from './renderMotion';
import {CueEditor,MotionHandle} from './CueEditor';
import MotionLayer from './MotionLayer';
import {MotionPlate,plateStyle} from './MotionPlate';

export type MotionDraft={context:MotionContext;initial?:MotionCue[];source:ProductionSequence};
type Props=MotionDraft&{
  projectId:string;sequenceId:string;assets:ProductionAsset[];picture:ProductionSequence;
  stale:boolean;flush:()=>Promise<ProductionLibrary>;close:()=>void;done:(result:MotionResult)=>void;
};
const middle=(c:MotionCue)=>c.start+Math.floor((c.duration-1)/2);

export default function MotionDialog({projectId,sequenceId,assets,picture,source,context,initial,stale,flush,close,done}:Props){
  const {request}=context;
  const {fps,frames}=request;
  const {width,height}=motionDimensions(source);
  const host=useContext(AgentContext);
  const dialog=useRef<HTMLDialogElement>(null);
  const old=context.edit?source.overlays?.find(o=>o.id===context.clipId):undefined;
  // Edited cues keep the clock of the complete source. Audition only the
  // visible piece of a trimmed clip, but regenerate the entire MOV on Apply.
  const first=old?Math.min(frames-1,Math.round(old.start*fps)):0;
  const last=old?Math.max(first,Math.min(frames-1,Math.round(old.end*fps)-1)):frames-1;
  const rate=old?clipSpeed(old):1;
  const within=(n:number)=>Math.max(first,Math.min(last,n));
  const [placeholder]=useState(()=>defaultCue('title',frames,ui('Title')));
  const [cues,update]=useState<MotionCue[]>(()=>initial??(context.edit?request.cues:[placeholder]));
  const [index,select]=useState(0);
  const [frame,seek]=useState(()=>within(middle(cues[0])));
  const [playing,play]=useState(false);
  const auditionFromStart=useRef(true);
  const [error,warn]=useState('');
  const [renderer,ready]=useState<MotionPlayer>();
  const [progress,report]=useState<Progress>();
  const controller=useRef<AbortController>();
  const live=useRef(true);
  const cue=cues[index];
  const valid=validCues(cues,frames);
  const target=motionTarget(context);
  const src=old?.motionSource;
  const versions=src?[{revision:src.revision,cues:src.cues},...src.history.slice().reverse()]:[];
  const current=versions.find(v=>JSON.stringify(v.cues)===JSON.stringify(cues));
  const changed=!src||current?.revision!==src.revision;
  let track=0,issue='';
  try{track=resolveMotion(source,target,cues).track;}catch(e){issue=e.message;}
  const saving=progress?.stage==='saving';
  const frozen=!!progress||stale;
  const visible=frame>=cue.start&&frame<cue.start+cue.duration;
  const time=old?old.offset+Math.max(0,frame/fps-old.start)/rate:(context.offsetFrame+frame)/fps;
  const transform=old?plateStyle({clip:old,offset:old.offset,duration:clipDuration(old,fps),sourceTime:frame/fps},time):{};

  useLayoutEffect(()=>{
    const el=dialog.current;
    live.current=true;
    el.showModal();
    return ()=>{live.current=false;controller.current?.abort();el.close();};
  },[]);
  useEffect(()=>{
    if(stale){controller.current?.abort();play(false);}
  },[stale]);
  useEffect(()=>{
    if(!playing)return;
    const start=performance.now(),from=frame;
    let pending:number;
    function tick(now:number){
      const at=from+Math.floor((now-start)*fpsExact(fps)*rate/1000);
      if(at>last){seek(last);play(false);return;}
      seek(within(at));
      pending=requestAnimationFrame(tick);
    }
    pending=requestAnimationFrame(tick);
    return ()=>cancelAnimationFrame(pending);
  },[playing]);
  function toggle(){
    if(playing){play(false);return;}
    if(auditionFromStart.current||frame>=last)seek(first);
    auditionFromStart.current=false;
    play(true);
  }
  function park(at:number){
    auditionFromStart.current=false;
    play(false);seek(within(at));
  }
  function replace(items:MotionCue[],i:number){
    warn('');update(items);select(i);park(middle(items[i]));
    auditionFromStart.current=true;
  }
  function patch(p:Partial<MotionCue>,jump=false){
    const item={...cue,...p};
    warn('');play(false);
    update(cues.map((c,i)=>i===index?item:c));
    if(jump||!visible){seek(within(middle(item)));auditionFromStart.current=true;}
  }
  useAgentTools({
    priority:5,area:'Editing',actions:{},label:ui('Motion'),blocked:frozen||!valid,
    revision:[cues,stale,!!progress],motion:{request:cues.length===1&&cue===placeholder?request:{...request,cues,selectedCue:index},dialog,preview:items=>{
      if(controller.current||stale)throw Error();
      replace(items,items.length>cues.length?cues.length:Math.min(index,items.length-1));
    }},
  });
  const apply=async()=>{
    if(controller.current||!renderer||!valid||issue||!changed||stale)return;
    const task=new AbortController();
    controller.current=task;
    play(false);warn('');report({stage:'drawing',frame:0});
    try{
      const saved=await flush();
      task.signal.throwIfAborted();
      const result=await renderMotion({projectId,sequenceId,source,saved,context,cues,renderer,width,height,
        signal:task.signal,progress:p=>{if(live.current)report(p);}});
      if(live.current)done(result);
    }catch(e){
      if(live.current&&!task.signal.aborted)warn(e.message||'Motion render failed.');
    }finally{
      controller.current=undefined;
      if(live.current)report(undefined);
    }
  };
  function cancel(){
    if(saving)return;
    if(controller.current)controller.current.abort();
    else close();
  }
  return <dialog ref={dialog} className="mt-dialog" data-testid="motion-editor" aria-label={ui('Motion')}
      onCancel={e=>{e.preventDefault();cancel();}} onKeyDown={e=>{
        if(e.target!==dialog.current||frozen)return;
        if(e.key===' '){e.preventDefault();toggle();}
        if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();park(frame+(e.key==='ArrowRight'?1:-1));}
      }}>
    <header className="mt-row">
      <Sparkles/><strong>{ui('Motion')}</strong>
      <span>{videoTrackKey(track)} · {request.ratio} · {fps} fps</span>
      <div className="mt-space"/>
      {src&&<select aria-label={ui('Motion versions')} value={current?.revision??''} disabled={frozen}
        onChange={e=>{const v=versions.find(v=>v.revision===+e.target.value);if(v)replace(v.cues,0);}}>
        {!current&&<option value="">{ui('Draft')}</option>}
        {versions.map(v=><option key={v.revision} value={v.revision}>v{v.revision}</option>)}
      </select>}
      <button type="button" aria-label={ui('Close')} title={ui('Close')} disabled={!!progress} onClick={close}><X/></button>
    </header>
    <div className="mt-body">
      <div className="mt-viewer">
        <div className="mt-matte">
          <div className="mt-frame" data-testid="motion-stage" style={{aspectRatio:width+'/'+height,width:'min(100cqw, '+(100*width/height)+'cqh)'}}>
            <MotionPlate picture={picture} assets={assets} time={time} playing={playing} omit={old?.id} track={track}>
              <MotionLayer width={width} height={height} request={request} frame={frame} cues={cues}
                style={transform} onReady={ready} capturing={!!progress}/>
            </MotionPlate>
            {!playing&&!frozen&&visible&&<div className="mt-handles"
              style={{transform:transform.transform,transformOrigin:transform.transformOrigin}}>
              <MotionHandle c={cue} patch={patch}/>
              {hasPointer(cue.kind)&&<MotionHandle c={cue} tip patch={patch}/>}
            </div>}
          </div>
        </div>
        <fieldset className="mt-transport mt-row" disabled={frozen||!renderer}>
          <button type="button" data-testid="motion-play" aria-label={playing?ui('Pause'):ui('Play')} title={playing?ui('Pause'):ui('Play')} onClick={toggle}>
            {playing?<Pause/>:<Play/>}
          </button>
          <button type="button" aria-label={ui('Previous frame')} title={ui('Previous frame')} onClick={()=>park(frame-1)} disabled={frame===first}><ChevronLeft/></button>
          <input type="range" aria-label={ui('Motion playhead')} data-testid="motion-playhead" min={first} max={last} value={frame}
            onChange={e=>park(+e.target.value)}/>
          <button type="button" aria-label={ui('Next frame')} title={ui('Next frame')} onClick={()=>park(frame+1)} disabled={frame===last}><ChevronRight/></button>
          <output>{frame} / {last} f</output>
        </fieldset>
      </div>
      <fieldset disabled={frozen} className="mt-inspector">
        <CueEditor key={index} cues={cues} index={index} frames={frames} choose={i=>replace(cues,i)} patch={patch} replace={replace}/>
      </fieldset>
    </div>
    <footer className="mt-row">
      {host&&<button type="button" data-testid="motion-agent" disabled={frozen||!valid}
        onClick={()=>{play(false);void host.open('toggle',true);}}><Bot/>{ui('Agent')}</button>}
      {progress?<span role="status">{progress.stage==='drawing'?ui('Rendering {0} / {1}',progress.frame+1,frames):
        saving?ui('Saving…'):ui('Encoding…')}</span>:
        (stale||error||issue)?<span role="alert">{ui(stale?'The edit changed. Reopen Motion and try again.':error||issue)}</span>:null}
      <div className="mt-space"/>
      <button type="button" disabled={saving} data-testid="motion-cancel" onClick={cancel}>{ui('Cancel')}</button>
      <button type="button" className="mt-apply" data-testid="motion-apply" disabled={frozen||!renderer||!changed||!!issue}
        onClick={()=>void apply()}><Check/>{ui('Apply')}</button>
    </footer>
  </dialog>;
}
