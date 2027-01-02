import {KieAgentOptions,showLegacyKie,useKieLibrary} from '../agent/KieAgentOptions';
import {directCodex,codexConsent} from '../workshop/codexSend';
import React,{useEffect,useMemo,useRef,useState} from 'react';
import {Check,LoaderCircle,Sparkles,Settings,ArrowLeft} from 'lucide-react';
import {ui,useLanguage} from '../../i18n';
import {threadId} from '../../models/agentActions';
import type {AgentBrief,AgentJob,AgentReview,AgentStatus} from '../../models/workshopAgent';
import {maxDirectedShots,type DirectorInput,type DirectedFilm} from '../../models/explainerDirector';
import {durationPresets,directorInstruction,validProductionDirector,type DurationPreset,type ProductionDirectorBrief} from '../../models/productionDirector';
import {availableNarrator,narratorName,type Narrator,type SpeechModel} from '../../models/narration';
import {fpsExact,secondsToFrame} from '../../models/timebase';
import {agentClient} from '../workshop/agentClient';
import {ConnectionInfo,ReviewAgentSend} from '../workshop/AgentReview';
import {AgentControls,emptyAgentControls,modelOptions,runOptions,validContextChoice} from '../workshop/AgentControls';
import {TrustedLocalSettings} from '../workshop/TrustedLocalSettings';
import {ProductionTools} from '../workshop/ProductionTools';
import {VoiceDirection} from '../workshop/VoiceDirection';
import {checkScene,staticSceneWarning} from './animationRunner';
import {ExplainerSheet} from './ExplainerSheet';
import {NarratorPicker} from './NarratorPicker';

const engines={
  'kie-library':'Kie',codex:'Codex CLI',claude:'Claude Code CLI','kie-deepseek':'Kie · DeepSeek','kie-gemini':'Kie · Gemini',local:'Local LLM',opencode:'OpenCode',
};
export type FilmEngine=keyof typeof engines;
type Props={
  model:string;pick:(id:string)=>void;
  projectId:string;input:DirectorInput;models:SpeechModel[];close:()=>void;
  repair?:string;priorBrief?:ProductionDirectorBrief;apply:(film:DirectedFilm,notes:string[],brief?:ProductionDirectorBrief,direction?:string,answer?:string)=>void;engine:FilmEngine;chooseEngine:(e:FilmEngine)=>void;
};
export function ExplainerAgent({projectId,input,models,close,apply,engine,chooseEngine,model,pick,repair,priorBrief}:Props){
  const {kind,width,height,fps}=input;
  const voiceOnly=kind==='voice';
  const language=useLanguage();
  const [count,setCount]=useState(kind==='article'?priorBrief?.shotCount??0:0);
  const [target,setTarget]=useState<DurationPreset>(kind==='article'?priorBrief?.targetSeconds??0:0);
  const [acceptedBrief,setAcceptedBrief]=useState<ProductionDirectorBrief>();
  const [profile,change]=useState<Narrator>(input.narrator);
  const [prompt,write]=useState(repair?
    ui('Repair this animation and keep the narration. Move the subject using progress.')+' '+ui(repair):kind==='article'?priorBrief?.direction??'':'');
  const [notes,flag]=useState<string[]>([]);
  const [status,update]=useState<AgentStatus>();
  const [serial,refresh]=useState(0);
  const library=useKieLibrary();
  const [options,setOptions]=useState(emptyAgentControls);
  const [settings,configure]=useState(false);
  const [dictating,setDictating]=useState(false);
  const [reading,setReading]=useState(false);
  const [review,show]=useState<AgentReview>();
  const [expired,expire]=useState(false);
  const [proposal,propose]=useState<AgentJob['reply']>();
  const [busy,working]=useState('');
  const [error,warn]=useState('');
  const [checking,step]=useState(0);
  const client=useMemo(()=>agentClient(projectId),[projectId]);
  const active=useRef<AbortController>();
  const selection=useMemo<Pick<AgentBrief,'agent'|'engine'|'localModel'|'model'|'effort'>>(()=>({
    ...(engine==='codex'||engine==='claude'?{agent:engine}:{agent:'mediakie',engine,...(engine==='local'&&model?{localModel:model}:{})}),
    ...modelOptions(options),...(engine==='kie-library'?{model}:{}),
  }),[engine,model,options.model,options.effort]);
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
  const quick=engine==='codex'&&directCodex(status,options);
  const allowed=availableNarrator(profile,models)&&(profile.mode!=='agent'||models.length>0);
  function back(){
    if(review&&!proposal)void client('/dismiss',{id:review.id}).catch(()=>{});
    show(undefined);propose(undefined);setAcceptedBrief(undefined);warn('');flag([]);
  }
  async function prepare(){
    if(active.current||!allowed||!ready||reading||!validContextChoice(options,status))return;
    const controller=active.current=new AbortController();
    working('review');warn('');
    try{
      const production:ProductionDirectorBrief|undefined=kind==='article'?{
        version:1,article:input.article,direction:prompt.trim(),targetSeconds:target,shotCount:count,
      }:undefined;
      if(production&&!validProductionDirector(production))throw Error('Review the article and direction.');
      const direction=directorInstruction(prompt.trim()||instruction,production?.targetSeconds??0);
      const brief:AgentBrief={...selection,...runOptions(options),mode:'explainer',workspace:{area:'Editing',commands:[]},
        target:{itemId:threadId('Editing'),versionId:'workspace-v1',revision:0},
        prompt:direction,summary:'',note:false,images:[],language:language==='th'?'th':'en',
        director:{...input,narrator:profile,...(count&&{count})}};
      const r=await client<AgentReview>('/review',brief);
      if(controller.signal.aborted){void client('/dismiss',{id:r.id}).catch(()=>{});return;}
      setAcceptedBrief(production);
      const consent=quick&&codexConsent(status,r);
      if(consent){
        active.current=undefined;
        await send(consent,r);
      }else show(r);
    }catch(e){if(!controller.signal.aborted)warn(e.message);}
    finally{active.current=undefined;working('');}
  }
  async function send(consent:{allowAccount:boolean;includeGlobal:boolean;budget?:number;allowUncapped?:boolean},plan=review){
    if(active.current||!plan||Date.now()>=plan.expiresAt)return;
    const controller=active.current=new AbortController();
    const {signal}=controller;
    working('agent');warn('');step(0);
    const cancel=()=>void client('/cancel',{id:plan.id}).catch(()=>{});
    signal.addEventListener('abort',cancel,{once:true});
    try{
      let result=await client<AgentJob>('/send',{id:plan.id,confirmed:true,...consent});
      if(signal.aborted){cancel();return;}
      while(result.state==='running'){
        await new Promise(resolve=>setTimeout(resolve,900));
        signal.throwIfAborted();
        result=await client<AgentJob>('/jobs/'+plan.id);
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
    {busy==='agent'?<div className="mt-stack">
      <div role="status" className="mt-row">
        <LoaderCircle className="animate-spin"/>{checking?ui('Checking shot {0}',checking):ui('Waiting for {0}…',engines[engine])}
        <div className="mt-space"/><button type="button" onClick={close}>{ui('Cancel')}</button>
      </div>
      {engine==='opencode'&&<TrustedLocalSettings projectId={projectId} disabled allowRevokeWhileDisabled onBusy={setReading}
        onChanged={()=>{update(undefined);refresh(n=>n+1);}}/>}
    </div>:film?<div className="mt-stack" data-testid="film-proposal">
      {kind==='article'&&<button type="button" onClick={back}>{ui('Regenerate / Change language')}</button>}
      <strong>{film.title}</strong><p>{proposal.answer}</p>
      {film.narrator.mode==='manual'&&<b className="ex-speaker">{narratorName(film.narrator,models)}</b>}
      {!!acceptedBrief?.targetSeconds&&<p data-testid="film-duration-review">{ui('Estimated {0}s / target {1}s (actual narration may change timing)',
        film.shots.reduce((sum,s)=>sum+s.seconds,0).toFixed(1),acceptedBrief.targetSeconds)}</p>}
      {film.shots.length>0&&<ol>{film.shots.map((s,i)=><li key={i}>
        <b>{i+1} · {s.title}</b> <small>{s.seconds}s</small><p>{s.narration}</p>
        {notes[i]&&<span className="mt-caution">{ui(notes[i])}</span>}</li>)}</ol>}
      <div className="mt-row"><button type="button" onClick={back}>{ui('Back')}</button>
        <div className="mt-space"/>
        <button type="button" className="mt-apply" data-testid="accept-film" onClick={()=>apply(film,notes,acceptedBrief,prompt.trim()||instruction,proposal.answer)}>
          <Check/>{ui(voiceOnly?'Use voice':'Preview shots')}</button>
      </div>
    </div>:review?<ReviewAgentSend plan={review} assets={[]} images={[]} name={title}
      sending={!!busy} stale={expired} onBack={back} onSend={send}/>:<>
      <div className="mt-row"><div className="mt-space"/><button type="button" data-testid="film-settings" aria-label={ui(settings?'Back':'Agent settings')} title={ui(settings?'Back':'Agent settings')} disabled={!!busy||dictating} onClick={()=>configure(!settings)}>
        {settings?<><ArrowLeft/>{ui('Back')}</>:<Settings/>}</button></div>
      <div className="ex-agent-page" hidden={!settings}>
      <div className="ex-agent-options">
      <label>{ui('Agent')}
        <select data-testid="film-engine" value={engine==='kie-library'?'kie:'+model:engine} disabled={!!busy||reading} onChange={e=>{
          const id=e.target.value;
          chooseEngine(id.startsWith('kie:')?'kie-library':id as FilmEngine);
          pick(id.startsWith('kie:')?id.slice(4):'');setOptions(emptyAgentControls());
        }}>
          {Object.entries(engines).filter(([id])=>showLegacyKie(id,library)).map(([k,v])=><option key={k} value={k}>{v}</option>)}
          <KieAgentOptions current={engine} library={library} chosen={engine==='kie-library'?model:undefined}/>
        </select>
      </label>
      </div>
      {engine==='local'&&!!status?.localModels?.length&&<label>{ui('Local model')}
        <select value={model||status.model} disabled={!!busy} onChange={e=>pick(e.target.value)}>
          {status.localModels.map(m=><option value={m} key={m}>{m}</option>)}
        </select>
      </label>}
      {status&&<ConnectionInfo status={status} workspace refresh={()=>refresh(n=>n+1)}/>}

      {kind==='article'&&<p className="mt-caution">{ui('The source article and direction are saved with the new timeline and Project ZIP.')}</p>}
      {!voiceOnly&&<NarratorPicker hideLanguage={kind==='article'} profile={profile} models={models} disabled={!!busy} change={change}/>}
      <AgentControls projectId={projectId} status={status} value={options} change={setOptions} disabled={!!busy} onReading={setReading} openCode={engine==='opencode'}
        onRuntimeChanged={()=>{update(undefined);refresh(n=>n+1);}}/>
      {!!projectId&&<ProductionTools key={projectId} projectId={projectId} disabled={!!busy} explainer/>}
      </div>
      <div className="ex-agent-page" hidden={settings}>
      <div className="ex-agent-options">
      {kind==='article'&&<label>{ui('Target duration')}
        <select data-testid="film-duration" value={target} disabled={!!busy} onChange={e=>setTarget(Number(e.target.value) as DurationPreset)}>
          {durationPresets.map(s=><option key={s} value={s}>{s?s+' s':ui('Auto')}</option>)}
        </select>
      </label>}
      {kind==='article'&&<label>{ui('Shots')}
        <select data-testid="film-count" value={count} disabled={!!busy} onChange={e=>setCount(+e.target.value)}>
          <option value={0}>{ui('Auto')}</option>
          {Array.from({length:maxDirectedShots},(_,i)=><option value={i+1} key={i}>{i+1}</option>)}
        </select>
      </label>}
      {kind==='article'&&<label>{ui('Video language')}
        <input data-testid="narrator-language" list="film-languages" maxLength={50} value={profile.language}
          placeholder={ui('Same as article')} onChange={e=>change({...profile,language:e.target.value})}/>
        <datalist id="film-languages"><option value="ไทย"/><option value="English"/><option value="中文"/><option value="日本語"/></datalist>
      </label>}
      </div>
      {status?.issue&&<span role="alert">{ui(status.issue)}</span>}
      <label>{ui('Direction')}
        <textarea data-testid="film-instruction" value={prompt} readOnly={dictating} disabled={!!busy} maxLength={2000} rows={3}
          placeholder={instruction} onChange={e=>write(e.target.value)}/>
      </label>
      {!allowed&&<span role="alert">{ui('The chosen voice is unavailable. Review the narration settings.')}</span>}
      <div className="mt-row"><VoiceDirection inline={!settings} disabled={!!busy} onActive={setDictating} message={prompt} onInsert={write}/><div className="mt-space"/>
        <button type="button" className="mt-apply" data-testid="review-film" disabled={!!busy||dictating||reading||!ready||!allowed||!validContextChoice(options,status)} onClick={prepare}>
          <Sparkles/>{quick?ui('Send via Codex CLI'):ui('Review request')}</button>
      </div>
      </div>
    </>}
    {error&&<span role="alert">{ui(error)}</span>}
  </ExplainerSheet>;
}
