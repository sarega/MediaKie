import {KieAgentOptions,showLegacyKie,useKieLibrary} from '../agent/KieAgentOptions';
import React,{useEffect,useRef,useState} from 'react';
import {ArrowLeft,ArrowRight,Bot,Box,Camera,Check,ChevronRight,Command,Settings,Keyboard,LoaderCircle,Pin,Sparkles,X} from 'lucide-react';
import {ui,useLanguage} from '../../i18n';
import {ToggleSwitch} from '../../ui/ToggleSwitch';
import {commandNames,isDestination,numberBounds,textLimits,validAction,type AgentAction} from '../../models/agentActions';
import {agentEngines,assistants,assistantNames,type AgentEngine,type Assistant} from '../../models/workshopAgent';
import {actionRevision,nativeShell,type AgentSnapshot} from './agentBridge';
import {closeWindow,useAgentPeer} from './useAgentPeer';
import {WorkspaceChat} from './WorkspaceChat';

type Peer=ReturnType<typeof useAgentPeer>;
export type Choice={agent:Assistant;engine:AgentEngine;localModel?:string;kieModel?:string};
export type DirectMode='chat'|'blockout'|'reframe'|'object'|'motion';
export type Suggest=(action:AgentAction,target:AgentSnapshot)=>void;
type Suggestion={action:AgentAction;target:AgentSnapshot};
const connectionLabel=()=>ui('Waiting for the Studio window…');

export function AgentWindow({id}:{id:string}){
  const peer=useAgentPeer(id);
  const {snapshot,offline}=peer;
  const [pinned,pin]=useState(() => !(window as any).__MK_AGENT_UNPINNED__);
  const [busy,wait]=useState(false);
  const [error,warn]=useState('');
  useLanguage();
  const native=nativeShell();
  async function command(next?:boolean){
    if(busy)return;
    wait(true);warn('');
    try{
      if(next===undefined)await closeWindow();
      else {await native('agent_window_control',{op:next?'pin':'unpin'});pin(next);}
    }catch{warn(ui('Could not change the Agent window. Try again.'));}
    finally{wait(false);}
  }
  return <main className="draft-workshop aw" data-testid="agent-window" data-area={snapshot?.area}>
    <header className="aw-head">
      <h3><Bot size={19}/>{ui('Agent')}</h3>
      {native&&<div className="aw-pin" title={ui('Always on top')}>
        <Pin aria-hidden="true" size={15}/><span>{ui('Always on top')}</span>
        <ToggleSwitch label={ui('Always on top')} checked={pinned} onChange={command} disabled={busy}/>
      </div>}
      <button className="dw-quiet" onClick={()=>void command()} data-testid="agent-window-close"
        aria-label={ui('Close Agent window')} disabled={busy}><X size={18}/></button>
    </header>
    {error&&<p role="alert" className="dw-warning">{error}</p>}
    {(!snapshot||offline)&&<p className="aw-wait" role="status">{connectionLabel()}</p>}
    {snapshot&&<AgentPanel key={snapshot.projectId} peer={peer} state={snapshot}/>}
  </main>;
}

function AgentPanel({peer,state}:{key?:string;peer:Peer;state:AgentSnapshot}){
  const {focus,offline}=peer;
  const library=useKieLibrary();
  const [choice,select]=useState<Choice>(()=>({agent:localStorage.getItem('mk-agent-cli')==='codex'?'codex':'mediakie',engine:'device'}));
  const [settings,configure]=useState(false);
  const [mode,task]=useState<DirectMode>('chat');
  const direct=state.motionOnly?'motion':state.area==='Camera Lab'&&state.camera&&mode!=='motion'?mode:
    state.area==='Editing'&&state.motion&&mode==='motion'?'motion':'chat';
  const [suggestion,review]=useState<Suggestion>();
  const [list,browse]=useState(false);
  const [working,wait]=useState(false);
  const [result,notify]=useState('');
  const [error,warn]=useState('');
  const [chatBusy,setChatBusy]=useState(false);
  const [reviewing,setReviewing]=useState(false);
  const input=useRef<HTMLTextAreaElement>(null);
  // Protect unsent words from cross-project, cross-page or cross-provider reuse.
  const buffers=useRef(new Map<string,string>());
  const locked=working||chatBusy||reviewing;
  const unavailable=state.blocked||offline;
  const choose=(selection:Choice)=>{
    localStorage.setItem('mk-agent-cli',selection.agent==='codex'?'codex':'');
    select(selection);browse(false);review(undefined);notify('');warn('');
  };
  useEffect(()=>{
    if(!focus||locked)return;
    configure(false);
    if(focus.direct&&state.area==='Camera Lab'){task(focus.direct==='object'?'object':'blockout');browse(false);review(undefined);notify('');warn('');}
    if(focus.direct&&state.motion){task('motion');browse(false);review(undefined);notify('');warn('');}
    if(focus.command!=='toggle')choose({...choice,agent:focus.command});
    requestAnimationFrame(()=>input.current?.focus());
  },[focus]);
  // Leave the command browser open as Studio switches workspaces. The
  // keyed section below resets its filter and renders the new actions. An
  // effect here must not close a list opened just after a workspace change.
  useEffect(()=>{notify('');warn('');if(state.area!=='Camera Lab'&&state.area!=='Editing')task('chat');},[state.area]);
  const suggest:Suggest=(action,target)=>{
    if(working||unavailable)return;
    notify('');warn('');browse(false);review({action,target});
  };
  const apply=async({action,target}:Suggestion)=>{
    if(working||unavailable||actionRevision(target,action.id)!==actionRevision(state,action.id))return;
    wait(true);warn('');
    const issue=await peer.apply(target,action);
    wait(false);
    if(issue)warn(issue);
    else{review(undefined);notify(ui('Applied · {0}',ui(commandNames[action.id])));}
  };
  const key=JSON.stringify([state.area,direct,choice.agent,choice.agent==='mediakie'?choice.engine:'',choice.engine==='local'&&choice.agent==='mediakie'?choice.localModel:choice.agent==='mediakie'&&choice.engine==='kie-library'?choice.kieModel:'']);
  const active=!!(suggestion||list);
  return <>
    <section className="aw-scope" data-testid="agent-target">
      <div><strong>{ui(state.area)}</strong>{state.label&&<span title={state.label}>{state.label}</span>}
        <small title={state.projectName}>{state.projectName||ui('Creative workspace')}</small></div>
      {!settings&&!active&&direct==='chat'&&<button data-testid="agent-all-commands" aria-label={ui('All commands')} title={ui('All commands')}
        disabled={locked||unavailable} onClick={()=>{notify('');browse(true);}}><Command size={17}/></button>}
      {!active&&<button data-testid="agent-settings" aria-label={ui(settings?'Back':'Agent settings')} title={ui(settings?'Back':'Agent settings')}
        disabled={locked} onClick={()=>{configure(!settings);if(settings)requestAnimationFrame(()=>input.current?.focus());}}>
        {settings?<><ArrowLeft size={16}/>{ui('Back')}</>:<Settings size={17}/>}</button>}
    </section>
    {state.blocked&&!state.motionOnly&&<p className="aw-wait" role="status">{ui('Finish the current task or close the dialog in Studio to apply commands.')}</p>}
    <section className="aw-main" key={state.area}>
      <div hidden={!settings}>
      <div className="dw-heading"><strong>{ui('Agent settings')}</strong>
      <button aria-label={ui('Open shortcut settings')} title={ui('Open shortcut settings')} className="dw-quiet"
        disabled={locked||unavailable} onClick={()=>{configure(false);suggest({id:'shortcuts'},state);}}><Keyboard size={18}/></button>
      </div>
      {state.motion&&!state.motionOnly&&!active&&!reviewing&&<div className="aw-modes" role="group" aria-label={ui('Motion')}>
        {(['chat','motion'] as const).map(m=>
          <button type="button" key={m} data-direct-mode={m} aria-pressed={direct===m} disabled={locked}
            onClick={()=>{task(m);warn('');notify('');requestAnimationFrame(()=>input.current?.focus());}}>
            {m==='chat'?<Bot size={14}/>:<Sparkles size={14}/>}{m==='chat'?ui('Commands'):ui('Motion')}</button>)}
      </div>}
      {state.camera&&!active&&!reviewing&&<div className="aw-modes" role="group" aria-label={ui('Camera assistant')}>
        {(['chat','blockout','reframe','object'] as const).map(m=>
          <button type="button" key={m} data-direct-mode={m} aria-pressed={direct===m} disabled={locked}
            onClick={()=>{task(m);warn('');notify('');requestAnimationFrame(()=>input.current?.focus());}}>
            {m==='chat'?<Bot size={14}/>:m==='blockout'||m==='object'?<Box size={14}/>:<Camera size={14}/>}
            {m==='chat'?ui('Commands'):m==='blockout'?ui('Draft scene'):m==='object'?ui('Object'):ui('Reframe')}</button>)}
      </div>}
      <div className="aw-picker">
        <select aria-label={ui('Assistant')} data-testid="workspace-assistant" disabled={locked}
          value={choice.agent} onChange={e=>choose({...choice,agent:e.target.value as Assistant})}>
          {assistants.map(a=><option value={a} key={a}>{assistantNames[a]}</option>)}
        </select>
        {choice.agent==='mediakie'&&<select aria-label={ui('Model')} data-testid="workspace-engine" disabled={locked}
          value={choice.engine==='kie-library'?'kie:'+choice.kieModel:choice.engine} onChange={e=>{
            const id=e.target.value;
            choose(id.startsWith('kie:')?{...choice,engine:'kie-library',kieModel:id.slice(4)}:
              {...choice,engine:id as AgentEngine,kieModel:undefined});
          }}>
          {agentEngines.filter(id=>showLegacyKie(id,library)).map(engine=><option key={engine} value={engine}>{({
            device:ui('Local commands'),local:ui('Local model'),'kie-deepseek':ui('Kie · DeepSeek'),'kie-gemini':ui('Kie · Gemini Flash'),opencode:'OpenCode',
          })[engine]}</option>)}
          <KieAgentOptions current={choice.engine} library={library} chosen={choice.kieModel}/>
        </select>}
      </div>
      </div>
      {error&&<p className="dw-warning" role="alert">{error}</p>}
      {result&&<p role="status" className="aw-ok"><Check size={15}/>{result}</p>}
      {list?<CommandList state={state} suggest={suggest} back={()=>browse(false)} disabled={unavailable}/>:
        suggestion?<CommandPreview key={suggestion.target.revision+'-'+suggestion.action.id}
          suggestion={suggestion} stale={actionRevision(state,suggestion.action.id)!==actionRevision(suggestion.target,suggestion.action.id)}
          disabled={unavailable} working={working} apply={apply} back={()=>{review(undefined);warn('');}}/>:null}
      <div hidden={active} className="aw-chat">
        <WorkspaceChat settings={settings} key={key} direct={direct} preview3D={peer.preview} previewMotion={peer.motion} handoffProduction={(proposal,jobId)=>peer.production(state,proposal,jobId)} state={state} choice={choice} select={choose} input={input}
          buffers={buffers.current} bufferKey={key} disabled={active||offline} setBusy={setChatBusy} setReviewing={setReviewing}
          suggest={suggest} resetResult={()=>{notify('');warn('');}}/>
      </div>
    </section>
  </>;
}

function CommandList({state,suggest,back,disabled}:{state:AgentSnapshot;suggest:Suggest;back:()=>void;disabled:boolean}){
  const [search,filter]=useState('');
  const filtered=state.commands.filter(id=>(ui(commandNames[id])+' '+commandNames[id]).toLowerCase().includes(search.trim().toLowerCase()));
  return <div className="aw-list">
    <div className="dw-row">
      <button onClick={back}><ArrowLeft size={15}/>{ui('Back')}</button>
      <input type="search" autoFocus placeholder={ui('Find a command')} aria-label={ui('Find a command')}
        value={search} onChange={e=>filter(e.target.value)}/>
    </div>
    {([false,true]).map(navigate=>{
      const items=filtered.filter(id=>isDestination(id)===navigate);
      return items.length?<React.Fragment key={String(navigate)}>
        <h4>{navigate?ui('Open workspace'):ui(state.area)}</h4>
        <div className="aw-grid">{items.map(id=><button key={id} data-command-id={id} disabled={disabled}
          onClick={()=>suggest({id},state)}>{ui(commandNames[id])}<ChevronRight size={14}/></button>)}</div>
      </React.Fragment>:null;
    })}
    {!filtered.length&&<p>{ui('No matching commands')}</p>}
  </div>;
}

function CommandPreview({suggestion,stale,disabled,working,apply,back}:{
  key?:string;suggestion:Suggestion;stale:boolean;disabled:boolean;working:boolean;apply:(v:Suggestion)=>void;back:()=>void;
}){
  const {target,action}=suggestion;
  const {id}=action;
  const [value,edit]=useState(String(action.value??''));
  const range=numberBounds[id],limit=textLimits[id];
  const proposed={id,...(range?{value:value.trim()?Number(value):NaN}:limit?{value}:{})};
  const label=ui(commandNames[id]);
  const enabled=!disabled&&!working&&!stale&&validAction(proposed,target.commands);
  return <section className="wa-block aw-preview" data-testid="agent-preview" data-id={id}>
    <small>{ui('Review command')} · {ui(target.area)} {target.label}</small>
    <h3>{isDestination(id)?ui('Open {0}',label):label}</h3>
    {range&&<label className="dw-control">{range[0]} – {range[1]}
      <input autoFocus type="number" aria-label={label} value={value} min={range[0]} max={range[1]} step="any"
        disabled={working||stale} onChange={e=>edit(e.target.value)}/></label>}
    {limit&&<textarea autoFocus aria-label={label} value={value} maxLength={limit}
      disabled={working||stale} onChange={e=>edit(e.target.value)}/>}
    {stale&&<p className="dw-warning" role="alert">{ui('The workspace changed. Review the command again.')}</p>}
    <div className="dw-row wa-actions">
      <button data-testid="agent-preview-back" disabled={working} onClick={back}><ArrowLeft size={15}/>{ui('Back')}</button>
      <button data-testid="agent-apply" className="dw-primary" disabled={!enabled} onClick={()=>apply({target,action:proposed})}>
        {working?<LoaderCircle size={16} className="animate-spin"/>:<ArrowRight size={16}/>}{ui('Apply')}
      </button>
    </div>
  </section>;
}
