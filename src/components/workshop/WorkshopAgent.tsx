import {KieAgentOptions,showLegacyKie,useKieLibrary} from '../agent/KieAgentOptions';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight, ArrowUpRight, Bot, Check, ChevronDown, CirclePlus, GripVertical, Images, LoaderCircle, MessageCircle,
  PanelRight, Pencil, PictureInPicture2, RotateCcw, X,
} from 'lucide-react';
import {ui,useLanguage} from '../../i18n';
import {agentEngines, assistants, assistantNames, MAX_AGENT_IMAGES, MAX_MESSAGE,
  type AgentBrief, type AgentEngine, type AgentImage, type AgentJob, type AgentMode,
  type AgentReview, type AgentStatus, type Assistant} from '../../models/workshopAgent';
import type {ProductionAsset} from '../../models/assets';
import type {DesignItem, DesignVersion, Development} from '../../models/workshopDesign';
import {ToggleSwitch} from '../../ui/ToggleSwitch';
import {versionLabel} from './designLabels';
import {localImage, type ImageLoader} from './designRender';
import {agentClient, attachment, paperKey, type JobSummary} from './agentClient';
import {AgentHistory} from './AgentHistory';
import type {SourceGrant} from '../../models/workshopSources';
import {AgentReferences} from './AgentReferences';
import {VoiceDirection} from './VoiceDirection';
import {ConnectionInfo, ReviewAgentSend} from './AgentReview';

type Props={
  projectId:string;
  revision:number;
  item:DesignItem;
  version:DesignVersion;
  load:ImageLoader;
  assets:ProductionAsset[];
  development?:Development;
  visible:boolean;
  floating:boolean;
  unsentMessages?:Map<string,string>;
  comparing?:string;
  prepare:(item:DesignItem)=>Promise<number>;
  onClose:()=>void;
  onFloat:(floating:boolean)=>void;
  onOpen:(item:DesignItem,v:DesignVersion)=>void;
  onCompare:(v?:DesignVersion)=>void;
  onRunning:(count:number)=>void;
  onReceive:(job:AgentJob)=>void;
  openSettings?:()=>void;
};
type Review={plan:AgentReview; images:AgentImage[]; version:DesignVersion};
const engineNames=()=>({
  device:ui('Built-in drawing tools'),local:ui('Local model'), 'kie-deepseek':ui('Kie · DeepSeek'),'kie-gemini':ui('Kie · Gemini Flash'),
});
const engineId=(a:Assistant,e:AgentEngine,local?:string,kie?:string)=>a==='mediakie'?(e==='kie-library'?'kie:'+kie:e==='local'&&local?'local:'+local:e):a;
function savedChoice(key:string):{agent:Assistant;engine:AgentEngine;localModel?:string;kieModel?:string} {
  try {
    const choice=JSON.parse(sessionStorage.getItem(key)??'null');
    if(assistants.includes(choice?.agent)&&agentEngines.includes(choice?.engine)&&choice.engine!=='opencode'&&(choice.engine!=='kie-library'||typeof choice.kieModel==='string')&&
      (choice.localModel===undefined||typeof choice.localModel==='string'&&choice.localModel.length<=120))return choice;
  }catch{}
  return {agent:'mediakie',engine:'device'};
}

export function WorkshopAgent({item,version:v,assets,load,revision,prepare,projectId,visible,floating,unsentMessages,
  comparing,onCompare,onClose,onFloat,onOpen,onRunning,onReceive,openSettings,development}:Props) {
  const lang=useLanguage();
  const client=useMemo(()=>agentClient(projectId),[projectId]);
  const storageKey='mediakie:workshop-assistant:'+projectId;
  const [choice,setChoice]=useState(()=>savedChoice(storageKey));
  const library=useKieLibrary();
  const {agent,engine,localModel,kieModel}=choice;
  const [mode,setMode]=useState<AgentMode>('chat');
  const [status,setStatus]=useState<AgentStatus>();
  const [check,setCheck]=useState(0);
  const [prompt,setPrompt]=useState('');
  const [note,setNote]=useState(false);
  const [summary,setSummary]=useState('');
  const [grants,grant]=useState<SourceGrant[]>([]);
  const [picks,setPicks]=useState<string[]>([]);
  const [context,setContext]=useState(false);
  const [jobs,setJobs]=useState<JobSummary[]>([]);
  const [historyLimit,setHistoryLimit]=useState(4);
  const [review,setReview]=useState<Review>();
  const [working,setWorking]=useState(false);
  const [error,setError]=useState('');
  const [inboxError,setInboxError]=useState(0);
  const [expired,setExpired]=useState(false);
  const [position,setPosition]=useState<{left:number;top:number}>();
  const panel=useRef<HTMLElement>(null);
  const scroll=useRef<HTMLDivElement>(null);
  const history=useRef<HTMLDivElement>(null);
  const drag=useRef<{x:number;y:number}>();
  const live=useRef(true);
  const pending=useRef(false);
  const sendingPlan=useRef<string>();
  const turn=useRef(0);
  const poll=useRef(0);
  const noteBox=useRef<HTMLTextAreaElement>(null);
  const unsent=useRef(unsentMessages??new Map<string,string>());
  const awaiting=useRef<string>();
  const scrollToReply=useRef<string>();
  const active=useRef(v);
  active.current=v;
  const engineKey=engineId(agent,engine,localModel,kieModel);
  const bufferKey=v.id+'/'+engineKey;
  const writePrompt=(text:string)=>{
    if(text)unsent.current.set(bufferKey,text);
    else unsent.current.delete(bufferKey);
    setPrompt(text);
  };
  const selected={agent,...(agent==='mediakie'?{engine,...(engine==='local'&&localModel?{localModel}:engine==='kie-library'?{model:kieModel}:{})}:{})};
  const choices=v.sources.flatMap(s=>{
    const asset=assets.find(a=>a.id===s.assetId);
    return s.enabled&&asset&&localImage(asset)?[asset]:[];
  });
  const inFlight=jobs.filter(j=>j.state==='running');
  const here=jobs.filter(j=>j.itemId===item.id);
  const latestAnswer=here.find(j=>!!j.reply?.answer);
  const elsewhere=jobs.filter(j=>j.itemId!==item.id);
  const statusReady=status&&!status.issue&&status.compatible&&status.connected&&status.billing!=='unknown';
  const atTop=()=>scroll.current?.scrollTo({top:0});
  const showReply=useCallback((id:string,complete:boolean)=>{
    const box=scroll.current,title=history.current;
    if(!box||!title||scrollToReply.current!==id)return;
    box.scrollTop+=title.getBoundingClientRect().top-box.getBoundingClientRect().top-56;
    if(complete)scrollToReply.current=undefined;
  },[]);
  const message=(e:any)=>{if(live.current)setError(ui(e?.message||'Cannot reach the Workshop assistant. Check the local app.'));};
  const dismiss=()=>{
    // After the director presses Send, switching panels must not race the
    // host's final credential check and revoke that in-flight request.
    if(review&&sendingPlan.current!==review.plan.id)void client('/dismiss',{id:review.plan.id}).catch(()=>{});
    setReview(undefined);
  };
  function clearContext() {
    grant([]);setNote(false);setSummary('');setPicks([]);setContext(false);
  }
  function fresh(key=bufferKey) {
    turn.current++;
    awaiting.current=undefined;
    scrollToReply.current=undefined;
    dismiss();clearContext();setPrompt(unsent.current.get(key)??'');setError('');setHistoryLimit(4);
    if(comparing)onCompare(undefined);
    atTop();
  }
  const refresh=useCallback(async()=>{
    const now=++poll.current;
    try {
      const list=await client<JobSummary[]>('/jobs?design='+encodeURIComponent(item.id)+'&take='+(historyLimit+1));
      if(!live.current||poll.current!==now)return;
      setJobs(list);setInboxError(0);
      if(awaiting.current&&list.some(j=>j.id===awaiting.current&&j.state==='done')) {
        awaiting.current=undefined;
        setCheck(n=>n+1);
      }
      onRunning(list.filter(j=>j.state==='running').length);
    }catch{
      if(live.current&&poll.current===now)setInboxError(n=>n+1);
    }
  },[client,onRunning,item.id,historyLimit]);
  useEffect(()=>{
    live.current=true;
    return()=>{live.current=false;turn.current++;};
  },[]);
  useEffect(()=>{void refresh();},[refresh,visible]);
  useEffect(()=>{
    if(!inFlight.length&&!inboxError)return;
    const timer=setTimeout(()=>void refresh(),inboxError?Math.min(30000,4500*inboxError):1100);
    return()=>clearTimeout(timer);
  },[jobs,inboxError,refresh,inFlight.length]);
  useEffect(()=>{
    let stop=false;
    if(!visible)return;
    setStatus(undefined);
    client<AgentStatus>('/status',selected).then(next=>{if(!stop)setStatus(next);})
      .catch(e=>{if(!stop)message(e);});
    return ()=>{stop=true;};
  },[engineKey,visible,check,client]);
  useEffect(()=>{fresh();},[v.id]);
  useEffect(()=>{grant([]);},[v.references]);
  useEffect(()=>{
    setExpired(false);
    if(!review)return;
    const timer=setTimeout(()=>setExpired(true),Math.max(1,review.plan.expiresAt-Date.now()));
    return()=>clearTimeout(timer);
  },[review]);
  useEffect(()=>{
    setPicks(ids=>ids.filter(id=>id===paperKey||v.sources.some(s=>s.enabled&&s.assetId===id)));
    if(!v.note.trim())setNote(false);
  },[v.sources,v.note]);
  useEffect(()=>{
    if(!visible){turn.current++;dismiss();}
    else if(panel.current?.parentElement)panel.current.parentElement.scrollTop=0;
  },[visible]);
  function select(a:Assistant,e=engine,model=localModel,kie=e==='kie-library'?kieModel:undefined) {
    const key=engineId(a,e,model,kie);
    if(key===engineKey)return;
    const next={agent:a,engine:e,localModel:model||undefined,kieModel:kie};
    // Only the choice is remembered. Never persist a grant, a selected image,
    // an unsent message or a context handoff to another assistant.
    try{sessionStorage.setItem(storageKey,JSON.stringify(next));}catch{}
    fresh(v.id+'/'+key);setChoice(next);setStatus(undefined);
  }
  function useAnswer(answer:string){
    setSummary(answer.slice(0,MAX_MESSAGE));setContext(true);
    if(answer.length>MAX_MESSAGE)setError(ui('Only the first {0} characters were copied. Edit the summary before sending.',MAX_MESSAGE));
    requestAnimationFrame(()=>noteBox.current?.focus());
  }
  async function preview() {
    if(pending.current||!prompt.trim()||!statusReady)return;
    pending.current=true;setWorking(true);setError('');
    const token=++turn.current;
    try{
      const saved=await prepare(item);
      const images=await Promise.all(picks.map(id=>attachment(id,v,load)));
      if(token!==turn.current||!live.current)return;
      if(active.current!==v)throw Error('The design or assistant changed. Review this request again.');
      const brief:AgentBrief={...selected,target:{itemId:item.id,versionId:v.id,revision:saved},mode,
        ...(grants.length?{references:grants}:{}),
        prompt:prompt.trim(),summary:summary.trim(),note,images,language:lang==='th'?'th':'en'};
      const plan=await client<AgentReview>('/review',brief);
      if(token!==turn.current||!live.current){void client('/dismiss',{id:plan.id}).catch(()=>{});return;}
      setReview({plan,images,version:v});atTop();
    }catch(e){if(token===turn.current)message(e);}
    finally{pending.current=false;if(live.current)setWorking(false);}
  }
  async function send(consent:{allowAccount:boolean;includeGlobal:boolean;budget?:number;allowUncapped?:boolean}) {
    if(pending.current||!review||v!==review.version||revision!==review.plan.revision)return;
    const token=turn.current;
    sendingPlan.current=review.plan.id;
    pending.current=true;setWorking(true);setError('');
    try {
      const receipt=await client<JobSummary>('/send',{id:review.plan.id,confirmed:true,...consent});
      if(!live.current)return;
      unsent.current.delete(bufferKey);
      setJobs(old=>[receipt,...old.filter(j=>j.id!==receipt.id)]);
      if(token===turn.current){
        setReview(undefined);writePrompt('');clearContext();setHistoryLimit(4);
        if(engineKey!=='device')awaiting.current=receipt.id;
        scrollToReply.current=receipt.id;
      }
    }catch(e:any){
      if(token===turn.current)message(e);
      else if(live.current)setError(assistantNames[review.plan.status.agent]+' · '+ui(e.message));
    }
    finally{
      sendingPlan.current=undefined;
      pending.current=false;
      if(live.current){setWorking(false);void refresh();}
    }
  }
  const stop=async(id:string)=>{
    try{await client('/cancel',{id});await refresh();}catch(e){message(e);}
  };
  function move(x:number,y:number) {
    const el=panel.current,area=el?.parentElement;
    if(!el||!area)return;
    setPosition({left:Math.max(0,Math.min(x,area.clientWidth-el.offsetWidth)),
      top:Math.max(0,Math.min(y,area.clientHeight-el.offsetHeight))});
  }
  useEffect(()=>{
    if(!visible||!floating||!panel.current)return;
    const el=panel.current;
    const observer=new ResizeObserver(()=>move(el.offsetLeft,el.offsetTop));
    observer.observe(el.parentElement); observer.observe(el);
    return()=>observer.disconnect();
  },[visible,floating]);
  const toggle=(id:string)=>setPicks(ids=>ids.includes(id)?ids.filter(k=>k!==id):[...ids,id].slice(0,MAX_AGENT_IMAGES));
  const pictureChoice=(key:string,title:string,url?:string)=>(
    <button type="button" key={key} aria-pressed={picks.includes(key)} data-agent-image={key} onClick={()=>toggle(key)}
      disabled={!status?.images||(!picks.includes(key)&&picks.length>=MAX_AGENT_IMAGES)}>
      {url?<img src={url} alt=""/>:<Images size={16}/>}<span>{title}</span>{picks.includes(key)&&<Check size={15}/>}
    </button>
  );
  return <aside ref={panel} className="wa-panel" hidden={!visible} data-floating={floating}
    style={floating&&position?position:undefined} aria-label={ui('Workshop agent')} data-testid="workshop-agent">
    <header className="wa-title">
      {floating?<button type="button" className="wa-handle" title={ui('Move panel with arrow keys')} aria-label={ui('Move agent panel')}
        onPointerDown={e=>{const el=panel.current;drag.current={x:e.clientX-el.offsetLeft,y:e.clientY-el.offsetTop};e.currentTarget.setPointerCapture(e.pointerId);}}
        onPointerMove={e=>{if(drag.current)move(e.clientX-drag.current.x,e.clientY-drag.current.y);}}
        onLostPointerCapture={()=>{drag.current=undefined;}}
        onKeyDown={e=>{
          const offset={ArrowLeft:[-20,0],ArrowRight:[20,0],ArrowUp:[0,-20],ArrowDown:[0,20]}[e.key];
          if(offset){e.preventDefault();move(panel.current.offsetLeft+offset[0],panel.current.offsetTop+offset[1]);}
        }}><GripVertical size={17}/></button>:<Bot size={17}/>}
      <div><h3>{ui('Agent')}</h3><span title={item.name}>{item.name||ui('Untitled')} · {versionLabel(v)}</span></div>
      <button type="button" className="wa-float" data-testid="agent-float" aria-pressed={floating}
        aria-label={floating?ui('Dock panel'):ui('Float panel')} title={floating?ui('Dock panel'):ui('Float panel')}
        onClick={()=>{setPosition(undefined);onFloat(!floating);}}>
        {floating?<PanelRight size={15}/>:<PictureInPicture2 size={16}/>}
      </button>
      <button type="button" data-testid="agent-close" aria-label={ui('Back to drawing and approval')} title={ui('Back to drawing and approval')}
        onClick={onClose}><X size={16}/></button>
    </header>
    <div className="wa-scroll" ref={scroll} onKeyDown={()=>{scrollToReply.current=undefined;}}
      onPointerDown={()=>{scrollToReply.current=undefined;}} onWheel={()=>{scrollToReply.current=undefined;}}>
      <div className="wa-providers" role="group" aria-label={ui('Choose assistant')}>
        {assistants.map(a=><button type="button" key={a} aria-pressed={agent===a} aria-label={assistantNames[a]} title={assistantNames[a]}
          onClick={()=>select(a)} data-agent-pick={a}>{a==='mediakie'?'MediaKie':assistantNames[a]}</button>)}
      </div>
      {error&&<div className="wa-error" role="alert">{error}<button type="button" aria-label={ui('Dismiss')} onClick={()=>setError('')}><X size={14}/></button></div>}
      {review ? <ReviewAgentSend plan={review.plan} images={review.images} assets={assets} name={item.name} sending={working}
        stale={review.version!==v||revision!==review.plan.revision||expired||Date.now()>=review.plan.expiresAt}
        onBack={()=>{dismiss();setError('');}} onSend={send}/> : <>
        {agent==='mediakie'&&<select data-testid="agent-engine" aria-label={ui('MediaKie model')}
          value={engine==='kie-library'?'kie:'+kieModel:engine} onChange={e=>e.target.value.startsWith('kie:')?
            select(agent,'kie-library',localModel,e.target.value.slice(4)):select(agent,e.target.value as AgentEngine)}>
          {agentEngines.filter(id=>id!=='opencode'&&showLegacyKie(id,library)).map(id=><option value={id} key={id}>{engineNames()[id]}</option>)}
          <KieAgentOptions current={engine} library={library} chosen={kieModel}/>
        </select>}
        {agent==='mediakie'&&engine==='local'&&status&&(!!status.localModels?.length||!!localModel)&&
          <select aria-label={ui('Installed Ollama model')} data-testid="agent-local-model"
            value={localModel||''} onChange={e=>select(agent,engine,e.target.value)}>
            <option value="">{ui('Use Settings model')}</option>
            {localModel&&!status.localModels?.includes(localModel)&&<option value={localModel} disabled>{localModel}</option>}
            {status.localModels?.map(name=><option value={name} key={name}>{name}</option>)}
          </select>}
        {status?<ConnectionInfo status={status} settings={openSettings}
          refresh={()=>{setError('');setCheck(n=>n+1);}}/>:
          error?<button type="button" onClick={()=>{setCheck(n=>n+1);setError('');}}>{ui('Check connection again')}</button>:
          <small className="wa-loading" role="status">{ui('Checking assistant…')}</small>}
        <fieldset className="wa-composer" disabled={working}>
          <div className="wa-segments" role="group" aria-label={ui('Assistant task')}>
            <button type="button" aria-pressed={mode==='chat'} data-agent-mode="chat" onClick={()=>setMode('chat')}>
              <MessageCircle size={14}/>{ui('Chat')}</button>
            <button type="button" aria-pressed={mode==='draft'} data-agent-mode="draft" onClick={()=>setMode('draft')}>
              <Pencil size={14}/>{ui('Sketch A/B')}</button>
          </div>
          <textarea value={prompt} data-testid="agent-input" maxLength={MAX_MESSAGE} rows={3} aria-label={ui('Message to assistant')}
            onKeyDown={e=>{if(e.key==='Enter'&&(e.metaKey||e.ctrlKey)&&!e.nativeEvent.isComposing){e.preventDefault();void preview();}}}
            placeholder={agent==='mediakie'&&engine==='device'?ui('Try “sketch a house and a tree”'):ui('Ask a question or describe the drawing…')}
            onChange={e=>writePrompt(e.target.value)}/>
          <div className="dw-row wa-quick">
            <button type="button" data-testid="agent-context" aria-expanded={context} onClick={()=>setContext(!context)}>
              <CirclePlus size={13}/>{ui('Context')}{!!(grants.length||picks.length||note||summary)&&' · '+(grants.length+picks.length+Number(note)+Number(!!summary))}<ChevronDown size={13}/>
            </button>
            {visible&&<React.Fragment key={projectId+'/'+bufferKey}><VoiceDirection message={prompt} onInsert={writePrompt}/></React.Fragment>}
            {v.direction&&<button type="button" className="dw-quiet" onClick={()=>writePrompt(v.direction)}>{ui('Use direction')}</button>}
          </div>
          {!context&&!summary&&!note&&!picks.length&&!grants.length&&<small>{ui('Only your new message is included.')}</small>}
          {context&&<div className="wa-context">
            <div className="dw-heading"><h4>{ui('Share for this request')}</h4>
              <button type="button" className="dw-quiet" onClick={clearContext}><RotateCcw size={13}/>{ui('Start fresh')}</button>
            </div>
            {latestAnswer&&!summary&&<button type="button" data-testid="agent-last-reply" onClick={()=>useAnswer(latestAnswer.reply.answer)}>
              {ui('Use last reply from {0}',assistantNames[latestAnswer.agent])}</button>}
            <label>{ui('Shared summary')}<textarea rows={3} data-testid="agent-summary" ref={noteBox} maxLength={MAX_MESSAGE}
              value={summary} onChange={e=>setSummary(e.target.value)} placeholder={ui('Paste a summary or choose a reply below…')}/></label>
            {v.note.trim()&&<div className="wa-allow"><span>{ui('Reference note')}</span>
              <ToggleSwitch label={ui('Include reference note')} checked={note} onChange={setNote}/></div>}
            <AgentReferences sources={v.references} selected={grants} pick={grant}/>
            {status?.images?<div className="wa-picker">
              <small>{ui('Choose up to {0} pictures. Previews are resized to 768 px.',MAX_AGENT_IMAGES)}</small>
              {pictureChoice(paperKey,v.approval?ui('Approved area only'):ui('Canvas with visible pictures and lines'))}
              {choices.map(asset=>pictureChoice(asset.id,asset.name,asset.url))}
            </div>:<small>{ui('Select a visual assistant to share pictures.')}</small>}
          </div>}
          <button type="button" disabled={!statusReady||!prompt.trim()} className="dw-primary dw-wide" data-testid="agent-preview" onClick={preview}>
            {working?<LoaderCircle size={15} className="animate-spin"/>:<ArrowRight size={15}/>}{ui('Review request')}</button>
        </fieldset>
      </>}
      <div className="dw-heading wa-activity" ref={history}><h4>{ui('Design history')}</h4>
        <button type="button" className="dw-quiet" onClick={refresh} title={ui('Refresh replies')} aria-label={ui('Refresh replies')}><RotateCcw size={14}/></button>
      </div>
      {!!inboxError&&<p className="dw-warning">{ui('Could not load the local conversation. Refresh to check its status.')}</p>}
      {!here.length&&!inboxError&&<small>{ui('Replies stay with this design. Switching assistants shares nothing automatically.')}</small>}
      {here.slice(0,historyLimit).map(job=><React.Fragment key={job.id}><AgentHistory job={job} item={item} current={v}
        comparing={comparing} onCompare={onCompare} onOpen={onOpen} onError={setError} client={client} onStop={stop}
        load={load} assets={assets} disabled={!!review||working} onReceive={onReceive}
        onSummary={useAnswer} onReady={showReply}/></React.Fragment>)}
      {historyLimit<here.length&&<button type="button" data-testid="agent-earlier" onClick={()=>setHistoryLimit(n=>n+5)}>{ui('Earlier replies')}</button>}
      {!!elsewhere.length&&<details className="wa-elsewhere">
        <summary>{ui('Other designs · {0} requests',elsewhere.length)}</summary>
        {elsewhere.map(job=>{
          const entry=development?.items.find(i=>i.id===job.itemId),source=entry?.versions.find(r=>r.id===job.versionId);
          return <button key={job.id} type="button" disabled={!source} onClick={()=>onOpen(entry,source)}>
            <ArrowUpRight size={14}/>{entry?.name||ui('Missing design')} · {assistantNames[job.agent]} · {ui('Version {0}',job.number)}
            {job.state==='running'&&<LoaderCircle size={14} className="animate-spin"/>}
          </button>;
        })}
      </details>}
    </div>
  </aside>;
}
