import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {ArrowLeft,Check,Pause,Play,RotateCcw,X,AlertTriangle,Scan,Camera} from 'lucide-react';
import {ui} from '../../i18n';
import {guideDimensions,shotTitle,startAt,timelineAt} from '../../models/cameraLab';
import {fpsExact} from '../../models/timebase';
import {visibleObject} from '../../models/objectTransform';
import {targetIndex} from '../../models/setPresets';
import {ACTOR,MAIN_PROP,POSTER} from './cameraPicking';
import {objectReviewFrame,type BlockoutPreview} from './blockoutCamera';
import {player} from './view';
import {objectLabel} from './controls';

type Props={
  draft:BlockoutPreview; projectId:string;posters:Record<string,string>;
  stale:boolean;dismiss:()=>void;accept:()=>void;
};

// The preview owns a disposable renderer. Do not move the main playhead,
// write a scene, trigger an autosave or change its undo stack while reviewing.
export function BlockoutReview({draft,projectId,posters,stale,dismiss,accept}:Props){
  const {scene,base,revision,first,last}=draft;
  const object=draft.object!=null;
  const ref=useRef<HTMLDialogElement>(null);
  const canvas=useRef<HTMLCanvasElement>(null);
  const renderer=useRef<ReturnType<typeof player>>();
  const [frame,seek]=useState(draft.previewAt??draft.frame);
  const [inspect,frameObject]=useState(false);
  const [outside,setOutside]=useState(false);
  const [before,compare]=useState(false);
  const [playing,play]=useState(false);
  const [ready,setReady]=useState(false);
  const [error,failed]=useState(false);
  const [thumbs,show]=useState<string[]>([]);
  const [risk,flag]=useState<number[]>([]);
  const shown=before?base:scene;
  const {k,t,i}=timelineAt(shown,frame);
  const fps=fpsExact(scene.fps);
  const strip=useRef<HTMLDivElement>(null);
  const blocked=stale||!ready||error;
  const [art]=useState(()=>revision?posters:{});
  useLayoutEffect(()=>{
    const dialog=ref.current;
    dialog.showModal();
    // Keep Space from activating Close before the first keyboard action.
    canvas.current.focus({preventScroll:true});
    const controller=new AbortController();
    const {signal}=controller;
    async function prepare(){
      const g=renderer.current=player(canvas.current);
      await g.prepareSet(scene,art,projectId,signal);
      if(signal.aborted)return;
      const images:string[]=[],warnings:number[]=[];
      g.resize(guideDimensions(scene,240));
      const indices=object?[]:revision?[i]:scene.shots.map((_,index)=>index);
      for(const index of indices){
        const shot=scene.shots[index];
        const aim=shot.aimLock??shot;
        const subject=aim.subject==='actor'?ACTOR:aim.subject==='prop'?MAIN_PROP:
          aim.subject==='sign'?POSTER:targetIndex(scene,aim);
        const x=shot.aimLock?.anchor==='left'?-1/3:shot.aimLock?.anchor==='right'?1/3:0;
        // Advisory only. A hollow prop or intentionally passing foreground
        // object can miss the centre ray even in a good composition.
        for(const moment of [0,.5,1]){
          g.render(scene,shot,moment,'guide');
          if(g.select(x,0)?.index!==subject&&!warnings.includes(index))warnings.push(index);
          if(moment===.5&&!revision)images.push(g.frame());
        }
        if(index%4===3)await new Promise(r=>setTimeout(r,0));
        if(signal.aborted)return;
      }
      g.resize(guideDimensions(scene,1024));
      flag(warnings);show(images);setReady(true);
    }
    prepare().catch(()=>{if(!signal.aborted)failed(true);});
    return ()=>{controller.abort();renderer.current?.dispose();renderer.current=undefined;dialog.close();};
  },[draft,art,projectId]);
  useLayoutEffect(()=>{
    if(!ready||error)return;
    try{
      const g=renderer.current;
      g.render(shown,k,t,'guide',inspect?objectReviewFrame(draft,frame):undefined);
      if(object)setOutside(!inspect&&!g.bounds(draft.object));
    }
    catch{failed(true);play(false);}
  },[ready,error,shown,k,t,inspect,draft,frame,object]);
  useEffect(()=>{
    if(!playing||blocked)return;
    const start=performance.now(),begin=frame;
    let timer:number;
    const advance=(now:number)=>{
      const next=Math.min(last,begin+Math.floor((now-start)*fps/1000));
      seek(next);
      if(next===last)play(false);else timer=requestAnimationFrame(advance);
    };
    timer=requestAnimationFrame(advance);
    return ()=>cancelAnimationFrame(timer);
  },[playing,blocked,first,last,fps]);
  useEffect(()=>{
    const el=strip.current?.children[i] as HTMLElement;
    if(el)el.scrollIntoView({inline:'nearest',block:'nearest'});
  },[i,thumbs]);
  function toggle(){
    if(!playing&&frame>=last)seek(first);
    play(!playing);
  }
  function at(n:number){play(false);seek(n);}
  const label=object?ui('Object controls'):revision?ui('Reframe'):ui('Draft scene');
  const warning=ui('Check for an obstruction');
  return <dialog ref={ref} className="bo-review" aria-label={label} data-testid="blockout-review"
    data-desktop={!!(window as any).__MEDIAKIE_DESKTOP__} data-kind={object?'object':revision?'reframe':'blockout'} data-ready={ready&&!error} data-frame={frame}
    onCancel={e=>{e.preventDefault();dismiss();}}
    onKeyDown={e=>{
      e.stopPropagation();
      if(e.target instanceof HTMLInputElement)return;
      if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();at(Math.max(first,Math.min(last,frame+(e.key==='ArrowRight'?1:-1))));}
      if(e.code==='Space'&&!blocked&&!(e.target instanceof HTMLButtonElement)){e.preventDefault();toggle();}
    }}>
    <div className="bo-title">
      <div><h2>{object?objectLabel(scene,draft.object):revision?shotTitle(k,i):scene.title}</h2>
        <span>{revision?ui('Shot {0} · F{1}',i+1,object?frame:draft.frame):ui('{0} shots',scene.shots.length)}
          {' · '}{Number(((last-first+1)/fps).toFixed(2))} s · {scene.fps} fps</span></div>
      {revision&&<div className="bo-ab" role="group" aria-label={object?ui('Compare object'):ui('Compare framing')}>
        <button type="button" onClick={()=>compare(true)} aria-pressed={before} data-blockout-view="before">{ui('Before')}</button>
        <button type="button" onClick={()=>compare(false)} aria-pressed={!before} data-blockout-view="after">{ui('After')}</button>
      </div>}
      <button type="button" className="ic" aria-label={ui('Close')} onClick={dismiss}><X size={17}/></button>
    </div>
    <div className="bo-picture">
      <canvas ref={canvas} tabIndex={-1} aria-label={ui('3D preview')}/>
      {object&&ready&&!error&&<div className="bo-inspect" role="group" aria-label={ui('Preview view')}>
        <button type="button" aria-label={ui('Camera view')} title={ui('Camera view')}
          aria-pressed={!inspect} onClick={()=>frameObject(false)} data-inspect="camera"><Camera size={16}/></button>
        <button type="button" aria-label={ui('Frame object')} title={ui('Frame object')}
          aria-pressed={inspect} onClick={()=>frameObject(true)} data-inspect="object"><Scan size={16}/>
          {outside&&visibleObject(shown,draft.object)&&ui('Frame object')}</button>
      </div>}
      {(!ready||error)&&<span role="status">{error?ui('Could not load the 3D preview.'):ui('Preparing preview…')}</span>}
    </div>
    <div className="bo-transport">
      <button type="button" className="ic" aria-label={ui('Go to start')} onClick={()=>at(first)}><RotateCcw size={15}/></button>
      <button type="button" className="ic" data-testid="blockout-play" aria-label={playing?ui('Pause'):ui('Play')} onClick={toggle} disabled={blocked}>
        {playing?<Pause size={17}/>:<Play size={17}/>}</button>
      <input type="range" min={first} max={last} value={frame} onChange={e=>at(+e.target.value)} aria-label={ui('Preview frame')}/>
      <span>F{frame}</span>
    </div>
    {!revision&&<div ref={strip} className="bo-strip">
      {scene.shots.map((shot,n)=><button key={shot.id} type="button" data-preview-shot={n} aria-pressed={n===i}
        title={shotTitle(shot,n)} onClick={()=>at(startAt(scene,n))}>
        {thumbs[n]&&<img src={thumbs[n]} alt=""/>}
        <span>{String(n+1).padStart(2,'0')} · {shot.start.mm} mm</span>
        {risk.includes(n)&&<AlertTriangle size={15} aria-label={warning}/>}
      </button>)}
    </div>}
    {stale?<p role="alert">{ui('The workspace changed. Review the command again.')}</p>:
      risk.includes(i)&&!before?<p role="status">{warning}</p>:
      object?(scene.extras[draft.object]?.group?<p>{ui('Moves with a group of')} {scene.extras.filter(p=>p.group===scene.extras[draft.object].group).length}</p>:null):
      revision&&<p>{ui('Replaces the camera path in this shot only. Undo is available.')}</p>}
    <div className="bo-bottom">
      <button type="button" onClick={dismiss} data-testid="blockout-back"><ArrowLeft size={15}/>{ui('Back')}</button>
      <button type="button" className="primary" data-testid="blockout-accept" onClick={accept} disabled={blocked||before}>
        <Check size={16}/>{object?ui('Apply'):revision?ui('Use camera'):ui('Add scene')}</button>
    </div>
  </dialog>;
}
