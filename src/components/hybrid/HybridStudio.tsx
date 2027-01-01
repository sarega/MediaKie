import React,{useContext,useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Clapperboard,Drama,Image as ImageIcon,Palette,Scissors,UserRound,X} from 'lucide-react';
import {ui} from '../../i18n';
import {TakeContext,type TakeProject} from '../TakeProject';
import {useModelManager} from '../../models/modelManager';
import {emptyHybrid} from '../../models/hybridData';
import {recheckShot,submitHybrid} from '../../models/hybridPlans';
import {CharacterPanel} from './CharacterPanel';
import {ArtPanel} from './ArtPanel';
import {LookPanel} from './LookPanel';
import {PerformancePanel} from './PerformancePanel';
import {StoryPanel} from './StoryPanel';
import {ConfirmJob,checkModel,type Work,type HybridProps,type Tab,type Offer} from './shared';
import './hybrid.css';

const tabs=[
  ['character',UserRound,'Character Studio'],['art',Drama,'Cast and sets'],['look',Palette,'Moodboard'],
  ['performance',ImageIcon,'Performance'],['story',Scissors,'Selects and edit']
] as const;
export function HybridStudio(props:HybridProps){
  const [tab,go]=useState<Tab>(props.fromTake?'performance':'character');
  const [selected,choose]=useState<string>();
  const [seen,seenTabs]=useState(new Set<Tab>([tab]));
  const [busy,wait]=useState(false),[offer,request]=useState<Offer>();
  const [notice,say]=useState(''),[error,warn]=useState('');
  const [batch,mark]=useState(false);
  const project=useContext(TakeContext) as TakeProject;
  const manager=useModelManager();
  const latest=useRef({props,project,manager});
  latest.current={props,project,manager};
  const dialog=useRef<HTMLDialogElement>(null),alive=useRef(true),running=useRef(false),cancelled=useRef(false);
  const active=()=>alive.current&&!cancelled.current&&latest.current.props.projectId===props.projectId&&
    latest.current.props.sequenceId===props.sequenceId;
  useEffect(()=>{
    const el=dialog.current;
    alive.current=true;el.showModal();
    return ()=>{alive.current=false;el.close();};
  },[]);
  const select=(next:Tab,shot?:string)=>{
    if(running.current)return;
    dialog.current?.querySelectorAll('audio,video').forEach((el:HTMLMediaElement)=>el.pause());
    seenTabs(new Set([...seen,next]));go(next);say('');warn('');
    choose(shot);
    dialog.current?.querySelector('.hy-pages')?.scrollTo(0,0);
  };
  const act=async(fn:()=>Promise<void>,done='')=>{
    if(running.current)return;
    running.current=true;cancelled.current=false;wait(true);say('');warn('');
    try{await fn();if(active())say(done);}
    catch(e){if(alive.current){say('');warn(ui(e?.message||'Could not save changes.'));}}
    finally{running.current=false;if(alive.current){wait(false);mark(false);}}
  };
  const w:Work={...props,act,busy,go:select,request,warn:text=>warn(ui(text)),
    q:props.studio.sequence,h:props.studio.hybrid??emptyHybrid(),store:project.store,
    disabled:manager.disabledIds,loaded:manager.loaded,
    submit:async plan=>{
      if(!active())throw Error('Unsent requests stopped. Check Activity for jobs already sent.');
      const {props:p,project:current,manager:m}=latest.current;
      const error=checkModel(plan,{loaded:m.loaded,disabled:m.disabledIds});
      if(error)throw Error(error);
      recheckShot(plan,p.studio.hybrid,p.studio.sequence,p.assets);
      say(ui('Submitting to {0}…',plan.plan.capability.name));
      return submitHybrid(plan,{project:p.projectId,assets:p.assets,generate:p.generate,update:current.update,active,
        prepare:async(snapshotId,slotId)=>{
          const response=await fetch('/api/projects/'+encodeURIComponent(p.projectId)+'/take-media-reference',{
            method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({snapshotId,slotId})});
          const result=await response.json().catch(()=>({}));
          if(!response.ok)throw Error(result.error||'Could not prepare the selected reference.');
          return result.url;
        }});
    },
    waitImage:async id=>{
      say(ui('Waiting for the full-body image before preparing the views…'));
      for(let i=0;i<900&&active();i++){
        const c=latest.current;
        const job=c.project.store.jobs.find(j=>j.requestId===id);
        if(job?.status==='failed'||job?.status==='unknown')throw Error(job.errorMessage||'Check Activity before retrying.');
        const found=c.props.assets.find(a=>a.kind==='image'&&job?.outputAssetIds.includes(a.id));
        if(found)return found;
        if(i%6===5)await c.project.refresh();
        await new Promise(resolve=>setTimeout(resolve,750));
      }
      throw Error('Unsent requests stopped. Check Activity for jobs already sent.');
    }
  };
  return createPortal(<dialog ref={dialog} className="hy-studio" data-testid="hybrid-studio" aria-label={ui('Hybrid production')}
    data-monitor-popup onKeyDown={e=>e.stopPropagation()} onPointerDown={e=>e.stopPropagation()} onClick={e=>e.stopPropagation()}
    onCancel={e=>{e.preventDefault();if(!busy&&!offer)props.close();}}>
    <header>
      <h2><Clapperboard size={20}/>{ui('Hybrid production')}</h2>
      <p>{props.studio.activeSequence?.name??ui('Main edit')} · {props.studio.sequence.fps} fps</p>
      <button type="button" disabled={busy} className="hy-btn" data-testid="hy-close" aria-label={ui('Close')} onClick={props.close}><X size={19}/></button>
    </header>
    <nav aria-label={ui('Production tools')}>
      {tabs.map(([id,Icon,label])=><button type="button" key={id} data-testid={'hy-tab-'+id} aria-pressed={tab===id}
        disabled={busy} onClick={()=>select(id)}><Icon size={17}/>{ui(label)}</button>)}
    </nav>
    <div className="hy-pages">
      {seen.has('character')&&<fieldset disabled={busy} hidden={tab!=='character'}><CharacterPanel w={w}/></fieldset>}
      {seen.has('art')&&<fieldset disabled={busy} hidden={tab!=='art'}><ArtPanel w={w}/></fieldset>}
      {seen.has('look')&&<fieldset disabled={busy} hidden={tab!=='look'}><LookPanel w={w}/></fieldset>}
      {seen.has('performance')&&<fieldset disabled={busy} hidden={tab!=='performance'}><PerformancePanel w={w} selected={tab==='performance'?selected:undefined}/></fieldset>}
      {seen.has('story')&&<fieldset disabled={busy} hidden={tab!=='story'}><StoryPanel w={w} visible={tab==='story'} selected={tab==='story'?selected:undefined}/></fieldset>}
    </div>
    <footer>
      {error?<p role="alert" className="hy-error" data-testid="hy-error">{error}</p>:
        <p role="status" data-testid="hy-status">{notice||(busy?ui('Saving…'):ui('Local project · review files and cost before generating'))}</p>}
      {batch&&<button className="hy-btn" type="button" onClick={()=>{cancelled.current=true;say(ui('Stopping the queue…'));}}>{ui('Stop unsent jobs')}</button>}
    </footer>
    {offer&&<ConfirmJob w={w} offer={offer} close={()=>request(undefined)} start={()=>{
      request(undefined);mark(offer.jobs.length>1);void act(offer.send,ui('Submitted. Review results in Takes / Activity.'));
    }}/>}
  </dialog>,document.body);
}
