import React,{useEffect,useMemo,useRef,useState} from 'react';
import {ArrowRight,LoaderCircle,MessageCircle,Plus,X} from 'lucide-react';
import {ui} from '../../i18n';
import {localAction,threadId,validAction,commandNames} from '../../models/agentActions';
import {assistantNames,MAX_MESSAGE,type AgentStatus,type AgentReview,type AgentBrief} from '../../models/workshopAgent';
import {VoiceDirection} from '../workshop/VoiceDirection';
import {ConnectionInfo,ReviewAgentSend} from '../workshop/AgentReview';
import {agentClient,type JobSummary} from '../workshop/agentClient';
import type {AgentSnapshot} from './agentBridge';
import {localBlockout} from '../../models/blockoutLocal';
import {kit} from '../../models/setPresets';
import {localMotion} from '../../models/motionAgent';
import type {MotionCue} from '../../models/motion';
import type {BlockoutRequest,BlockoutProposal} from '../../models/blockout';
import type {Choice,Suggest,DirectMode} from './AgentWindow';

type Props={
  key?:string;direct:DirectMode;
  preview3D:(target:AgentSnapshot,proposal:BlockoutProposal)=>Promise<string|undefined>;
  previewMotion:(target:AgentSnapshot,cues:MotionCue[])=>Promise<string|undefined>;
  state:AgentSnapshot; choice:Choice; select:(choice:Choice)=>void; input:React.RefObject<HTMLTextAreaElement>;
  buffers:Map<string,string>;bufferKey:string;disabled:boolean;
  suggest:Suggest;setBusy:(busy:boolean)=>void;setReviewing:(reviewing:boolean)=>void;resetResult:()=>void;
};
type Request={plan:AgentReview;target:AgentSnapshot};
const fail=(e:unknown)=>e instanceof Error?e.message:ui('Cannot reach the Workshop assistant. Check the local app.');
const objectTitle=(kind:string)=>ui(kit.find(p=>p.kind===kind)?.name??({
  actor:'Actor', poster:'Poster', ball:'Sphere', projector:'Film projector', case:'Suitcase', bench:'Bench', glb:'3D model',
})[kind]??'Prop');
const placeholder=(area:AgentSnapshot['area'])=>{
  if(area==='Camera Lab')return ui('Try “50 mm” or “lock on the left”');
  if(area==='Editing'||area==='Shooting')return ui('Try “next frame” or “fit timeline”');
  if(area==='Library')return ui('Try “find images prompt:moon” or “copy selected to Film B”');
  return ui('Try “open Camera Lab”');
};

export function WorkspaceChat({state,choice,direct,preview3D,previewMotion,select,input,bufferKey,buffers,disabled,suggest,setBusy,setReviewing,resetResult}:Props){
  const {projectId,area}=state;
  const {agent,engine,localModel}=choice;
  const directing=direct!=='chat';
  const motion=direct==='motion'?state.motion:undefined;
  const blocked=state.blocked&&!(motion&&state.motionOnly);
  const camera=state.camera;
  const full=direct==='blockout'&&!camera?.canAdd;
  const needObject=direct==='object'&&!camera?.object;
  const device=agent==='mediakie'&&engine==='device';
  const selected=useMemo(()=>({agent,...(agent==='mediakie'?{engine,...(engine==='local'&&localModel?{localModel}:{})}:{})}),[agent,engine,localModel]);
  const client=useMemo(()=>agentClient(projectId),[projectId]);
  const [status,update]=useState<AgentStatus>();
  const [check,refresh]=useState(0);
  const [jobs,show]=useState<JobSummary[]>([]);
  const [inbox,load]=useState(0);
  const [message,write]=useState(()=>buffers.get(bufferKey)||'');
  const [summary,edit]=useState<string>();
  const [request,review]=useState<Request>();
  const [expired,expire]=useState(false);
  const [working,busy]=useState(false);
  const [error,warn]=useState('');
  const [inboxError,report]=useState('');
  const live=useRef(true);
  const pending=useRef(false);
  const planId=useRef('');
  const history=useRef(new Map<string,AgentSnapshot>());
  const article=useRef<HTMLElement>(null);
  const expecting=useRef('');
  const sample=ui('Outside a cinema, a woman waits with a suitcase. A red car passes. Four shots, 10 seconds.');
  const cue=motion?(motion.cues.length?ui('Change the color to yellow and reduce the size by 20%.'):ui('Callout “Film reel” in yellow for 3 seconds.')):
    direct==='blockout'?sample:direct==='object'?(camera?.object?.human?ui('Run and face the camera.'):ui('Rotate X 25 degrees and lift 1 m.')):
    ui('Lower the camera to wheel height and follow the car.');
  useEffect(()=>{
    live.current=true;
    return ()=>{
      live.current=false;
      setBusy(false);setReviewing(false);
      if(planId.current&&!pending.current)void client('/dismiss',{id:planId.current}).catch(()=>{});
    };
  },[client]);
  useEffect(()=>{
    if(!projectId||device)return;
    let stop=false;
    warn('');update(undefined);
    client<AgentStatus>('/status',selected).then(s=>{if(!stop)update(s);}).catch(e=>{if(!stop)warn(fail(e));});
    return ()=>{stop=true;};
  },[client,check,selected,device,projectId]);
  useEffect(()=>{
    if(!projectId)return;
    let stop=false,timer:number;
    async function poll(){
      try{
        const rows=await client<JobSummary[]>('/jobs?area='+encodeURIComponent(area)+'&take=8');
        if(stop)return;
        show(rows);report('');
        if(rows.some(j=>j.state==='running'))timer=window.setTimeout(poll,1100);
      }catch(e){
        if(!stop)report(fail(e));
      }
    }
    void poll();
    return ()=>{stop=true;clearTimeout(timer);};
  },[client,inbox,area,projectId]);
  useEffect(()=>{
    if(!request)return;
    article.current?.scrollIntoView({block:'start'});
    const timer=setTimeout(()=>expire(true),Math.max(1,request.plan.expiresAt-Date.now()));
    return ()=>clearTimeout(timer);
  },[request]);
  function change(text:string){
    write(text);
    if(text)buffers.set(bufferKey,text);else buffers.delete(bufferKey);
    warn('');resetResult();
  }
  function work(on:boolean){
    pending.current=on;
    if(live.current){busy(on);setBusy(on);}
  }
  const ready=device||!!(status?.compatible&&status.connected&&!status.issue&&status.billing!=='unknown');
  const enabled=!disabled&&!working&&!full&&!needObject&&ready&&!!message.trim()&&(!directing||!!(camera||motion)&&!blocked)&&
    (device?!blocked:!!projectId)&&(!directing||!jobs.some(j=>j.state==='running'&&j.id===expecting.current));
  async function display(target:AgentSnapshot,proposal:BlockoutProposal|MotionCue[]){
    if(pending.current||disabled||blocked)return;
    work(true);warn('');
    try{
      const issue=await (Array.isArray(proposal)?previewMotion(target,proposal):preview3D(target,proposal));
      if(live.current&&issue)warn(issue);
    }catch(e){if(live.current)warn(fail(e));}
    finally{work(false);}
  }
  useEffect(()=>{
    if(!expecting.current)return;
    const result=jobs.find(job=>job.id===expecting.current);
    if(!result||result.state==='running')return;
    const target=history.current.get(result.id);
    expecting.current='';
    const proposal=result.reply?.blockout??result.reply?.motion;
    if(proposal&&target&&target.revision===state.revision&&!disabled&&!blocked){
      void display(target,proposal);
    }
  },[jobs]);
  const stale=!!request&&(state.revision!==request.target.revision||expired||disabled);
  function back(){
    if(request)void client('/dismiss',{id:request.plan.id}).catch(()=>{});
    planId.current='';review(undefined);setReviewing(false);warn('');
  }
  async function preview(){
    if(!enabled||pending.current)return;
    resetResult();warn('');
    const blockout:BlockoutRequest=directing&&!motion?{fps:camera.fps,ratio:camera.ratio,
      ...(direct==='blockout'?{kind:'blockout'}:direct==='object'?{kind:'object',selected:camera.object}:
        {kind:'reframe',selected:camera.selected})}:undefined;
    if(device&&motion){
      const cues=localMotion(message,motion);
      if(!cues){warn(ui('Try the example or choose an AI model for a more detailed brief.'));return;}
      await display(state,cues);return;
    }
    if(device&&blockout){
      const proposal=localBlockout(message.trim(),blockout,state.language);
      if(!proposal){warn(ui('Try the example or choose an AI model for a more detailed brief.'));return;}
      await display(state,proposal);return;
    }
    if(device){
      const action=localAction(message,state.commands);
      if(action)suggest(action,state);
      else warn(ui('Choose a command from the list, or select a chat model for advice.'));
      return;
    }
    work(true);
    try{
      const brief:AgentBrief={...selected,target:{itemId:threadId(area),versionId:'workspace-v1',revision:0},
        workspace:{area,commands:directing?[]:state.commands},mode:direct,...(blockout&&{blockout}),...(motion&&{motion}),language:state.language,prompt:message.trim(),
        summary:directing?'':summary?.trim()||'',note:false,images:[]};
      const plan=await client<AgentReview>('/review',brief);
      if(!live.current){void client('/dismiss',{id:plan.id}).catch(()=>{});return;}
      planId.current=plan.id;expire(false);review({plan,target:state});setReviewing(true);
    }catch(e){if(live.current)warn(fail(e));}
    finally{work(false);}
  }
  async function send(consent:{allowAccount:boolean;budget?:number;includeGlobal:boolean}){
    if(pending.current||!request||stale||Date.now()>=request.plan.expiresAt)return;
    work(true);warn('');
    try{
      const receipt=await client<JobSummary>('/send',{id:request.plan.id,confirmed:true,...consent});
      if(buffers.get(bufferKey)===message)buffers.delete(bufferKey);
      if(!live.current)return;
      history.current.set(receipt.id,request.target);
      if(request.plan.blockout||request.plan.motion)expecting.current=receipt.id;
      planId.current='';review(undefined);setReviewing(false);edit(undefined);write('');
      show(jobs=>[receipt,...jobs.filter(j=>j.id!==receipt.id)]);
      load(i=>i+1);
    }catch(e){if(live.current)warn(fail(e));}
    finally{work(false);}
  }
  async function cancel(id:string){
    try{await client('/cancel',{id});load(i=>i+1);}
    catch(e){warn(fail(e));}
  }
  return <article className="aw-composer" ref={article}>
    {error&&<p role="alert" className="dw-warning">{error}</p>}
    {request?<ReviewAgentSend plan={request.plan} name={area} images={[]} assets={[]} onBack={back}
        onSend={send} sending={working} stale={stale}/>:<>
      {!device&&agent==='mediakie'&&engine==='local'&&!!(status?.localModels?.length||localModel)&&
        <select value={localModel||''} aria-label={ui('Local model')} disabled={working}
          onChange={e=>select({...choice,localModel:e.target.value||undefined})}>
          <option value="">{ui('Default model')}</option>
          {localModel&&!status.localModels?.includes(localModel)&&<option disabled value={localModel}>{localModel}</option>}
          {status?.localModels?.map(name=><option key={name} value={name}>{name}</option>)}
        </select>}
      {!device&&(!projectId?<p className="dw-warning">{ui('Open a project to use a chat model.')}</p>:
        status?<ConnectionInfo status={status} workspace refresh={()=>refresh(n=>n+1)} settings={()=>suggest({id:'settings'},state)}/>:
        error?<button onClick={()=>refresh(n=>n+1)}>{ui('Check connection again')}</button>:
        <small>{ui('Checking connection…')}</small>)}
      {directing&&<div className="aw-direct-row">
        <span>{motion?motion.ratio+' · '+motion.frames+'f · '+motion.fps+' fps':
          direct==='object'?(needObject?ui('Select an object in Camera Lab.'):objectTitle(camera.object.kind)+' · F'+camera.object.frame):
          direct==='reframe'?ui('Shot {0} · F{1}',camera.selected.shot,camera.selected.frame):camera.ratio+' · '+camera.fps+' fps'}</span>
        {!message.trim()&&<button type="button" disabled={working} onClick={()=>{change(cue);input.current?.focus();}}>{ui('Example')}</button>}
      </div>}
      {full&&<small role="alert">{ui('This project has reached the Workshop scene limit.')}</small>}
      <textarea ref={input} data-testid="workspace-message" aria-label={ui('Message')} maxLength={MAX_MESSAGE}
        disabled={working} value={message} onChange={e=>change(e.target.value)} rows={3}
        placeholder={directing?cue:device?placeholder(area):ui('Ask about this workspace or describe a change…')}
        onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing&&(e.metaKey||e.ctrlKey)){e.preventDefault();void preview();}}}/>
      {!device&&!directing&&(summary!==undefined?<section className="wa-block">
        <div className="dw-heading"><strong>{ui('Shared summary')}</strong><button aria-label={ui('Remove summary')}
          disabled={working} onClick={()=>edit(undefined)}><X size={15}/></button></div>
        <textarea maxLength={MAX_MESSAGE} disabled={working} value={summary} aria-label={ui('Shared summary')}
          onChange={e=>edit(e.target.value)}/>
      </section>:state.summary?<button className="dw-quiet" disabled={working} onClick={()=>edit(state.summary)} data-testid="add-context">
        <Plus size={14}/>{ui('Include workspace summary')}
      </button>:null)}
      <div className="dw-row wa-actions">
        <VoiceDirection message={message} onInsert={change}/>
        <button type="button" data-testid="workspace-preview" className="dw-primary" disabled={!enabled} onClick={preview}>
          {working?<LoaderCircle size={16} className="animate-spin"/>:<ArrowRight size={16}/>}
          {device?(motion?ui('Preview Motion'):directing?ui('Preview 3D'):ui('Review command')):ui('Review request')}
        </button>
      </div>
      <small>{device?(directing?ui('Local presets · No LLM'):ui('Local commands · No LLM')):directing?
        motion?ui('Shares the brief, format, timing and current Motion cues.'):
        direct==='object'?ui('Shares the note, object settings, timing and format.'):
        direct==='blockout'?ui('Only your brief, frame ratio and fps are shared.'):ui('Only your note, framing and timing are shared.'):
        ui('Only the page, command list, message and any summary you include will be shared.')}</small>
      {inboxError&&<button onClick={()=>load(n=>n+1)}>{ui('Retry loading replies')}</button>}
      {jobs.length>0&&<h4><MessageCircle size={15}/>{ui('Recent replies · {0}',ui(area))}</h4>}
      {jobs.map((job,i)=>{
        const target=history.current.get(job.id);
        const action=job.reply?.action;
        const valid=target?.revision===state.revision&&validAction(action,state.commands);
        return <section key={job.id} className="wa-job" data-agent-state={job.state}>
          <div className="dw-heading"><strong>{assistantNames[job.agent]}</strong><small>{job.model}</small></div>
          <details open={i===0}><summary>{job.prompt}</summary>
            {job.summary&&<small className="wa-copy">{job.summary}</small>}
            {job.reply&&<p className="wa-copy">{job.reply.answer}</p>}
            {job.issue&&<p className="dw-warning">{ui(job.issue)}</p>}
            {job.reply?.motion&&(motion&&target?.revision===state.revision?
              <button type="button" data-testid="reply-preview-motion" disabled={working||blocked||disabled}
                onClick={()=>void display(target,job.reply.motion)}>{ui('Preview Motion')}</button>:
              <small>{ui('For reference only. Review a new command for the current selection.')}</small>)}
            {job.reply?.blockout&&(job.reply.blockout.kind==='blockout'||target?.revision===state.revision?
              <button type="button" data-testid="reply-preview-3d"
                disabled={working||state.blocked||disabled||job.reply.blockout.kind==='blockout'&&!camera?.canAdd}
                onClick={()=>void display(job.reply.blockout.kind==='blockout'?state:target,job.reply.blockout)}>
                {ui('Preview 3D')}</button>:<small>{ui('For reference only. Review a new command for the current selection.')}</small>)}
            {action&&<div className="aw-reply">
              <strong>{ui(commandNames[action.id])} {action.value}</strong>
              {valid?<button onClick={()=>suggest(action,target)} disabled={working||state.blocked||disabled}>{ui('Review command')}</button>:
                <small>{ui('For reference only. Review a new command for the current selection.')}</small>}
            </div>}
          </details>
          {job.state==='running'&&<div className="dw-row">
            <LoaderCircle size={15} className="animate-spin"/><span>{ui('Waiting for a reply…')}</span>
            <button onClick={()=>cancel(job.id)}>{ui('Cancel')}</button>
          </div>}
        </section>;
      })}
    </>}
  </article>;
}
