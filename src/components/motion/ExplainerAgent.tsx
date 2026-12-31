import React,{useEffect,useMemo,useRef,useState} from 'react';
import {Check,LoaderCircle,Sparkles} from 'lucide-react';
import {ui,useLanguage} from '../../i18n';
import {threadId} from '../../models/agentActions';
import type {AgentBrief,AgentJob,AgentReview,AgentStatus} from '../../models/workshopAgent';
import {maxDirectedShots,type DirectorInput,type DirectedFilm} from '../../models/explainerDirector';
import {availableNarrator,narratorName,type Narrator,type SpeechModel} from '../../models/narration';
import {fpsExact,secondsToFrame} from '../../models/timebase';
import {agentClient} from '../workshop/agentClient';
import {ConnectionInfo,ReviewAgentSend} from '../workshop/AgentReview';
import {checkScene,staticSceneWarning} from './animationRunner';
import {ExplainerSheet} from './ExplainerSheet';
import {NarratorPicker} from './NarratorPicker';

const engines={
  codex:'Codex CLI',claude:'Claude Code CLI','kie-deepseek':'Kie · DeepSeek','kie-gemini':'Kie · Gemini',local:'Local LLM',
};
export type FilmEngine=keyof typeof engines;
type Props={
  projectId:string;input:DirectorInput;models:SpeechModel[];close:()=>void;
  repair?:string;apply:(film:DirectedFilm,notes:string[])=>void;engine:FilmEngine;chooseEngine:(e:FilmEngine)=>void;
};
export function ExplainerAgent({projectId,input,models,close,apply,engine,chooseEngine,repair}:Props){
  const {kind,width,height,fps}=input;
  const voiceOnly=kind==='voice';
  const language=useLanguage();
  const [count,setCount]=useState(0);
  const [profile,change]=useState<Narrator>(input.narrator);
  const [prompt,write]=useState(repair?
    ui('Repair this animation and keep the narration. Move the subject using progress.')+' '+ui(repair):'');
  const [notes,flag]=useState<string[]>([]);
  const [status,update]=useState<AgentStatus>();
  const [serial,refresh]=useState(0);
  const [model,pick]=useState('');
  const [review,show]=useState<AgentReview>();
  const [expired,expire]=useState(false);
  const [proposal,propose]=useState<AgentJob['reply']>();
  const [busy,working]=useState('');
  const [error,warn]=useState('');
  const [checking,step]=useState(0);
  const client=useMemo(()=>agentClient(projectId),[projectId]);
  const active=useRef<AbortController>();
  const selection=useMemo<Pick<AgentBrief,'agent'|'engine'|'localModel'>>(()=>engine==='codex'||engine==='claude'?
    {agent:engine}:{agent:'mediakie',engine,...(engine==='local'&&model?{localModel:model}:{})},[engine,model]);
  const instruction=ui(voiceOnly?'Choose one narrator for this script.':kind==='shot'?
    'Animate this shot and keep the narration.':'Explain this article in a sequence of animated shots.');
  useEffect(()=>{
    let live=true;
    update(undefined);warn('');
    client<AgentStatus>('/status',selection).then(s=>{if(live)update(s);},e=>{if(live)warn(e.message);});
    return ()=>{live=false;};
  },[selection,serial,client]);
  useEffect(()=>()=>active.current?.abort(),[]);
  useEffect(()=>{
    expire(false);
    if(!review)return;
    const timer=setTimeout(()=>expire(true),Math.max(1,review.expiresAt-Date.now()));
    return ()=>clearTimeout(timer);
  },[review]);
  const ready=status?.compatible&&status.connected&&!status.issue&&status.billing!=='unknown';
  const allowed=availableNarrator(profile,models)&&(profile.mode!=='agent'||models.length>0);
  function back(){
    if(review&&!proposal)void client('/dismiss',{id:review.id}).catch(()=>{});
    show(undefined);propose(undefined);warn('');flag([]);
  }
  async function prepare(){
    if(active.current||!allowed||!ready)return;
    const controller=active.current=new AbortController();
    working('review');warn('');
    try{
      const brief:AgentBrief={...selection,mode:'explainer',workspace:{area:'Editing',commands:[]},
        target:{itemId:threadId('Editing'),versionId:'workspace-v1',revision:0},
        prompt:prompt.trim()||instruction,summary:'',note:false,images:[],language:language==='th'?'th':'en',
        director:{...input,narrator:profile,...(count&&{count})}};
      const r=await client<AgentReview>('/review',brief);
      if(!controller.signal.aborted)show(r);
    }catch(e){if(!controller.signal.aborted)warn(e.message);}
    finally{active.current=undefined;working('');}
  }
  async function send(consent:{allowAccount:boolean;includeGlobal:boolean;budget?:number}){
    if(active.current||!review||expired)return;
    const controller=active.current=new AbortController();
    const {signal}=controller;
    working('agent');warn('');step(0);
    const cancel=()=>void client('/cancel',{id:review.id}).catch(()=>{});
    signal.addEventListener('abort',cancel,{once:true});
    try{
      let result=await client<AgentJob>('/send',{id:review.id,confirmed:true,...consent});
      if(signal.aborted){cancel();return;}
      while(result.state==='running'){
        await new Promise(resolve=>setTimeout(resolve,900));
        signal.throwIfAborted();
        result=await client<AgentJob>('/jobs/'+review.id);
        signal.throwIfAborted();
      }
      signal.removeEventListener('abort',cancel);
      if(result.state!=='done'||!result.reply?.film)throw Error(result.issue||'No usable answer was received.');
      const film=result.reply.film;
      const issues:string[]=[];
      // Test independent seeks per shot before publishing. A code error
      // keeps the proposal editable and never schedules a second paid request.
      for(const [index,shot] of film.shots.entries()){
        step(index+1);
        const picture={kind:'animation' as const,html:shot.html,js:shot.js};
        try{
          const moving=await checkScene({width,height,frames:secondsToFrame(shot.seconds,fps),fps:fpsExact(fps),picture},signal);
          if(!moving)issues[index]=staticSceneWarning;
        }catch(e){
          signal.throwIfAborted();
          issues[index]=e.message;
        }
      }
      signal.throwIfAborted();
      flag(issues);propose(result.reply);
    }catch(e){
      if(!signal.aborted){warn(e.message);show(undefined);}
    }finally{signal.removeEventListener('abort',cancel);active.current=undefined;working('');}
  }
  const title=ui(voiceOnly?'Choose narrator':kind==='shot'?'Direct shot':'Direct article');
  const film=proposal?.film;
  return <ExplainerSheet title={title} testId="film-agent" close={()=>{if(!busy)back();close();}}>
    {busy==='agent'?<div role="status" className="mt-row">
      <LoaderCircle className="animate-spin"/>{checking?ui('Checking shot {0}',checking):ui('Waiting for {0}…',engines[engine])}
      <div className="mt-space"/><button type="button" onClick={close}>{ui('Cancel')}</button>
    </div>:film?<div className="mt-stack" data-testid="film-proposal">
      <strong>{film.title}</strong><p>{proposal.answer}</p>
      {film.narrator.mode==='manual'&&<b className="ex-speaker">{narratorName(film.narrator,models)}</b>}
      {film.shots.length>0&&<ol>{film.shots.map((s,i)=><li key={i}>
        <b>{i+1} · {s.title}</b> <small>{s.seconds}s</small><p>{s.narration}</p>
        {notes[i]&&<span className="mt-caution">{ui(notes[i])}</span>}</li>)}</ol>}
      <div className="mt-row"><button type="button" onClick={back}>{ui('Back')}</button>
        <div className="mt-space"/>
        <button type="button" className="mt-apply" data-testid="accept-film" onClick={()=>apply(film,notes)}>
          <Check/>{ui(voiceOnly?'Use voice':'Preview shots')}</button>
      </div>
    </div>:review?<ReviewAgentSend plan={review} assets={[]} images={[]} name={title}
      sending={!!busy} stale={expired} onBack={back} onSend={send}/>:<>
      <div className="ex-agent-options">
      <label>{ui('Agent')}
        <select data-testid="film-engine" value={engine} disabled={!!busy} onChange={e=>{chooseEngine(e.target.value as FilmEngine);pick('');}}>
          {Object.entries(engines).map(([k,v])=><option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      {kind==='article'&&<label>{ui('Shots')}
        <select data-testid="film-count" value={count} disabled={!!busy} onChange={e=>setCount(+e.target.value)}>
          <option value={0}>{ui('Auto')}</option>
          {Array.from({length:maxDirectedShots},(_,i)=><option value={i+1} key={i}>{i+1}</option>)}
        </select>
      </label>}
      </div>
      {engine==='local'&&!!status?.localModels?.length&&<label>{ui('Local model')}
        <select value={model||status.model} disabled={!!busy} onChange={e=>pick(e.target.value)}>
          {status.localModels.map(m=><option value={m} key={m}>{m}</option>)}
        </select>
      </label>}
      {status&&<ConnectionInfo status={status} workspace refresh={()=>refresh(n=>n+1)}/>}
      <label>{ui('Direction')}
        <textarea data-testid="film-instruction" value={prompt} disabled={!!busy} maxLength={2000} rows={3}
          placeholder={instruction} onChange={e=>write(e.target.value)}/>
      </label>
      {!voiceOnly&&<NarratorPicker profile={profile} models={models} disabled={!!busy} change={change}/>}
      <div className="mt-row"><div className="mt-space"/>
        <button type="button" className="mt-apply" data-testid="review-film" disabled={!!busy||!ready||!allowed} onClick={prepare}>
          <Sparkles/>{ui('Review request')}</button>
      </div>
    </>}
    {error&&<span role="alert">{ui(error)}</span>}
  </ExplainerSheet>;
}
