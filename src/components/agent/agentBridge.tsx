import React,{createContext,useContext,useEffect,useLayoutEffect,useRef,useState} from 'react';
import { Bot, ArrowUpRight, X } from 'lucide-react';
import {ui,useLanguage,type Language} from '../../i18n';
import {agentCatalog, type AgentCommand} from '../../models/workspaceShortcuts';
import {shortcutHint} from '../../models/shortcutCatalog';
import {useShortcutProfiles} from '../useEditorShortcuts';
import {isDestination,validAction,type AgentArea,type AgentAction,type CommandId,type WorkspaceBrief} from '../../models/agentActions';

import type {BlockoutContext,BlockoutProposal} from '../../models/blockout';
import {isProductionHandoffProposal,type ProductionMediaProposal} from '../../models/productionToolDispatch';
import {mergeMotionProposal,motionForAgent} from '../../models/motionAgent';
import {validCues,type MotionRequest,type MotionCue} from '../../models/motion';

type Value=string|number;
export function appendText(previous:string,value:Value){
  return previous?previous+(previous.endsWith('\n')?'':'\n')+String(value).trim():String(value).trim();
}
export function adjacent(items:{id:string}[],id:string|undefined,select:(id:string)=>void):Actions {
  const i=items.findIndex(item=>item.id===id);
  return {
    ...(i>0&&{selectPrevious:()=>select(items[i-1].id)}),
    ...(i+1<items.length&&{selectNext:()=>select(items[i+1].id)}),
  };
}
export type Actions=Partial<Record<CommandId,(value?:Value)=>void>>;
export type AgentTools={
  area?:AgentArea;
  label?:string;
  summary?:string;
  actions:Actions;
  director?:{context:BlockoutContext;preview:(proposal:BlockoutProposal)=>void};
  motion?:{request:MotionRequest;preview:(cues:MotionCue[])=>void;dialog?:React.RefObject<HTMLDialogElement>};
  // Object identity stays on this side of the window. Edit/playhead changes
  // invalidate an old proposal even if the displayed label remains the same.
  revision?:readonly unknown[];
  priority?:number;
  blocked?:boolean;
};
type RootTools=AgentTools&{area:AgentArea;projectId:string;projectName:string;language:Language;
  productionHandoff?:(proposal:ProductionMediaProposal,stillCurrent:()=>boolean,jobId:string)=>Promise<string|undefined>};
export type AgentSnapshot=WorkspaceBrief&{
  camera?:BlockoutContext;
  motion?:MotionRequest;
  motionOnly?:boolean;
  revision:number;pageRevision:number;projectId:string;projectName:string;label:string;summary:string;language:Language;blocked:boolean;
};
// Switching pages does not depend on the active frame. Loading controls,
// playback and autosaves must not invalidate a reviewed navigation request.
export function actionRevision(state:AgentSnapshot,id:CommandId){
  return isDestination(id)||id==='settings'||id==='shortcuts'||id==='showActivity'?state.pageRevision:state.revision;
}
export type AgentRequest={token:string;revision:number;projectId:string}&(
  {type:'apply';action:AgentAction}|{type:'preview';proposal:BlockoutProposal}|{type:'motion';cues:MotionCue[]}|{type:'production';proposal:ProductionMediaProposal;jobId:string}
);
export type AgentMessage={type:'ready'|'bye'|'closed'|'ping'|'toggle'}|AgentRequest|
  {type:'state';state:AgentSnapshot;choose?:AgentCommand;direct?:boolean|'object'}|{type:'result';token:string;ok:boolean;error?:string};
export const channelName=(id:string)=>'kai-agent-window-'+id;
export const agentWindowId=()=>/^#agent\/([a-f0-9]{32})$/.exec(location.hash)?.[1];
export const nativeShell=()=> (window as any).__MEDIAKIE_DESKTOP__ && (window as any).__TAURI_INTERNALS__?.invoke;
function activeModals(){
  return Array.from(document.querySelectorAll('dialog[open],[aria-modal=true],[data-agent-block]'))
    .filter(el=>el.getClientRects().length && !el.closest('[hidden]'));
}
const modal=()=>activeModals().length>0;
function newId(){
  return Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');
}

export function createWorkspaceHost(){
  let root:RootTools;
  const providers=new Map<symbol,AgentTools>();
  let revision=0,pageRevision=0;
  let page='';
  let last:unknown[]=[];
  let previous='';
  let timer:number;
  let channel:BroadcastChannel|undefined;
  let linked=false;
  let observer:MutationObserver|undefined;
  function link(active:boolean){
    if(linked===active)return;
    linked=active;
    if(!active){
      observer?.disconnect();
      observer=undefined;
    }else if(typeof MutationObserver!=='undefined'){
      // Dialogs can be opened by a nested tool without updating React's
      // workspace state. Avoid observing the editor while the window is shut.
      observer=new MutationObserver(changed);
      observer.observe(document.body,{subtree:true,childList:true,attributes:true,
        attributeFilter:['open','aria-modal','hidden','data-agent-block']});
    }
  }
  let pending:AgentCommand|undefined;
  let directing:boolean|'object'=false;
  let peer:Window|null=null;
  let timeout:number;
  let opening=false;
  let report:(msg:string)=>void=()=>{};
  let id='';
  const send=(msg:AgentMessage)=>channel?.postMessage(msg);

  function read(){
    const layers=Array.from(providers.values()).sort((a,b)=>(a.priority??1)-(b.priority??1));
    let {area,label,summary,projectId,projectName,language}=root;
    const refs:unknown[]=[...(root.revision??[])];
    let blocked=!!root.blocked;
    let director:AgentTools['director'];
    let motion:AgentTools['motion'];
    const actions:Actions={...root.actions};
    for(const item of layers){
      Object.assign(actions,item.actions);
      if(item.area)area=item.area;
      if(item.director)director=item.director;
      if(item.motion)motion=item.motion;
      if(item.label!=null)label=item.label;
      if(item.summary!=null)summary=item.summary;
      if(item.blocked)blocked=true;
      refs.push(...(item.revision??[]));
    }
    const modals=activeModals();
    // A Motion dialog may accept new preview cues. All ordinary actions,
    // including navigation and Apply, stay blocked behind any modal.
    const motionOnly=!blocked&&area==='Editing'&&modals.length===1&&modals[0]===motion?.dialog?.current;
    blocked=blocked||modals.length>0;
    const commands=Object.keys(actions).filter(key=>typeof actions[key]==='function') as CommandId[];
    if(area!=='Camera Lab')director=undefined;
    if(area!=='Editing')motion=undefined;
    const model={projectId,projectName,language,area,...(director&&{camera:director.context}),...(motion&&{motion:motionForAgent(motion.request)}),
      ...(motionOnly&&{motionOnly:true}),label:label||'',summary:summary?.slice(0,2000)||'',commands,blocked};
    const pageKey=JSON.stringify([root.area,projectId,area,blocked]);
    if(pageKey!==page){page=pageKey;pageRevision++;}
    const text=JSON.stringify(model);
    if(text!==previous||refs.length!==last.length||refs.some((v,i)=>!Object.is(v,last[i]))){
      revision++;last=refs;previous=text;
    }
    return {state:{...model,revision,pageRevision},actions,director,motion};
  }
  let posted=-1;
  function publish(force=false){
    if(!linked||!root)return;
    const {state}=read();
    if(force||pending||posted!==state.revision){
      posted=state.revision;
      send({type:'state',state,choose:pending,...(directing&&{direct:directing})});pending=undefined;directing=false;
    }
  }
  function changed(){
    if(!linked||timer)return;
    timer=window.setTimeout(()=>{timer=0;publish();},65);
  }
  function receive({data}:MessageEvent<AgentMessage>){
    if(!data||!root)return;
    if(data.type==='ready'||data.type==='ping'){
      link(true);window.clearTimeout(timeout);report('');publish(true);return;
    }
    if(data.type==='closed'){link(false);return;}
    if(data.type==='toggle'){
      if(linked&&!modal())void toggle();
      return;
    }
    if(data.type==='production'){
      const {state}=read();
      const {token,proposal,jobId}=data;
      if(typeof jobId!=='string'||! /^[a-f0-9-]{36}$/.test(jobId)||!linked||state.blocked||data.projectId!==state.projectId||data.revision!==state.revision||
        !root.productionHandoff||!isProductionHandoffProposal(proposal)||proposal.projectId!==state.projectId){
        send({type:'result',token,ok:false,error:ui('The workspace changed. Review the command again.')});
        publish(true);return;
      }
      // Consume the request first. While asynchronously checking the genuine
      // project library, any navigation, modal or edit invalidates the handoff.
      revision++;pageRevision++;
      const reserved=revision;
      const stillCurrent=()=>{
        const next=read().state;
        return linked&&!next.blocked&&next.projectId===state.projectId&&next.revision===reserved;
      };
      void root.productionHandoff(proposal,stillCurrent,jobId).then(error=>{
        send({type:'result',token,ok:!error,...(error&&{error})});changed();
      }).catch(()=>{
        send({type:'result',token,ok:false,error:ui('Review the production proposal again.')});changed();
      });
      return;
    }
    if(data.type==='motion'){
      const {state,motion}=read();
      const {token,cues}=data;
      if(!linked||(state.blocked&&!state.motionOnly)||data.projectId!==state.projectId||data.revision!==state.revision||
          !motion||!validCues(cues,motion.request.frames)){
        send({type:'result',token,ok:false,error:ui('The workspace changed. Review the command again.')});
        publish(true);return;
      }
      revision++;
      try{motion.preview(mergeMotionProposal(motion.request,cues));send({type:'result',token,ok:true});}
      catch{send({type:'result',token,ok:false,error:ui('Select the original shot again.')});}
      changed();return;
    }
    if(data.type==='preview'){
      const {state,director}=read();
      const {token,proposal}=data;
      if(!linked||state.blocked||data.projectId!==state.projectId||data.revision!==state.revision||
         !director||!proposal||(proposal.kind!=='blockout'&&proposal.kind!=='reframe'&&proposal.kind!=='object')||
         (proposal.kind==='object'&&!state.camera?.object)||
         (proposal.kind==='blockout'&&!state.camera.canAdd)){
        send({type:'result',token,ok:false,error:ui('The workspace changed. Review the command again.')});
        publish(true);return;
      }
      // This opens a local preview only. The insert/commit callbacks are never
      // reachable through a message from the floating window.
      revision++;
      try{director.preview(proposal);send({type:'result',token,ok:true});}
      catch{send({type:'result',token,ok:false,error:proposal.kind==='object'?ui('Check the object, timing and existing keys.'):
        ui('Cannot preview this camera move. Try a different angle or distance.')});}
      changed();return;
    }
    if(data.type!=='apply')return;
    const {state,actions}=read();
    const {action,token}=data;
    if(!linked||state.blocked||data.projectId!==state.projectId||!validAction(action,state.commands)||
      data.revision!==actionRevision(state,action.id)){
      send({type:'result',token,ok:false,error:ui('The workspace changed. Review the command again.')});
      publish(true);return;
    }
    // Consume before calling. Duplicate or delayed messages cannot apply twice.
    revision++;pageRevision++;
    try{
      actions[action.id](action.value);
      send({type:'result',token,ok:true});
    }catch{
      send({type:'result',token,ok:false,error:ui('This command is not available here right now.')});
    }
    changed();
  }
  const toggle=()=>open('toggle',false,true);
  async function open(command:AgentCommand='toggle',direct:boolean|'object'=false,toggleWindow=false){
    if(opening)return;
    opening=true;
    try {
      if(!channel){
        id=newId();
        channel=new BroadcastChannel(channelName(id));
        channel.onmessage=receive;
      }
      window.clearTimeout(timeout);
      pending=command;directing=direct;report('');
      const invoke=nativeShell();
      if(invoke){
        const result=await invoke('open_agent_window',{channel:id,toggle:toggleWindow});
        if(result==='hidden'){pending=undefined;return;}
        if((result==='shown'||result===false)&&pending){link(true);publish(true);}
      }else if(peer&&!peer.closed){
        // Browser popups cannot be hidden like a desktop window. Keep the
        // session open so switching focus never discards a draft.
        peer.focus();link(true);publish(true);
      }else{
        const url=new URL('/',location.href);
        url.hash='agent/'+id;
        peer=window.open(url.href,'kai_agent_'+id,'popup=yes,width=430,height=750,resizable=yes,scrollbars=yes');
        if(!peer)throw Error('popup');
      }
      window.clearTimeout(timeout);
      if(pending)timeout=window.setTimeout(()=>{if(pending)report(ui('The Agent window did not connect. Close it and try again.'));},12000);
    }catch{report(ui('Could not open the Agent window. Allow pop-ups for this app and try again.'));}
    finally{opening=false;}
  }
  function destroy(){
    send({type:'bye'});channel?.close();channel=undefined;link(false);posted=-1;
    window.clearTimeout(timer);timer=0;window.clearTimeout(timeout);
  }
  return {
    open, toggle, destroy, changed,
    // Native commands share the workspace's modal and in-progress edit guards.
    blocked:()=>!!root?.blocked||Array.from(providers.values()).some(p=>p.blocked)||modal(),
    setRoot(next:RootTools,notify:(msg:string)=>void){root=next;report=notify;changed();},
    set(token:symbol,tools?:AgentTools){if(tools)providers.set(token,tools);else providers.delete(token);changed();},
    area:()=>Array.from(providers.values()).sort((a,b)=>(b.priority??1)-(a.priority??1)).find(p=>p.area)?.area??root?.area,
  };
}

type Host=ReturnType<typeof createWorkspaceHost>;
export const AgentContext=createContext<Host|null>(null);
export function useAgentTools(tools:AgentTools|undefined){
  const host=useContext(AgentContext);
  const slot=useRef<symbol>(null);
  if(!slot.current)slot.current=Symbol();
  useLayoutEffect(()=>{host?.set(slot.current,tools);});
  useLayoutEffect(()=>()=>host?.set(slot.current),[host]);
}
// Install the same bindings in both top-level windows. An already focused
// Agent must also accept a shortcut that switches to another assistant.
export function useAgentShortcut(activate:(action:AgentCommand)=>void){
  const {agent:keys}=useShortcutProfiles();
  const callback=useRef(activate);
  useLayoutEffect(()=>{callback.current=activate;});
  useEffect(()=>{
    function handle(e:KeyboardEvent){
      if(e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229)return;
      const action=agentCatalog.match(e,keys);
      if(!action||modal())return;
      const target=e.target instanceof Element?e.target:document.activeElement;
      // Preserve native text navigation, editing, selection and paste. Let
      // explicit Cmd/Ctrl+Shift letter bindings work mid-sentence.
      if(target?.closest('input:not([type=range]),textarea,select,[contenteditable]:not([contenteditable=false]),[role=textbox],[role=combobox]')&&
         !(e.shiftKey&&(e.ctrlKey||e.metaKey)&&!e.altKey&&/^Key[A-Z]$/.test(e.code)&&!/^Key[ACSVXYZ]$/.test(e.code)))return;
      e.preventDefault();e.stopPropagation();
      callback.current(action);
    }
    window.addEventListener('keydown',handle,true);
    return ()=>window.removeEventListener('keydown',handle,true);
  },[keys]);
  return keys;
}
export function useAgentHost(options:Omit<RootTools,'language'>){
  const language=useLanguage();
  const [host]=useState(createWorkspaceHost);
  const [error,report]=useState('');
  const keys=useAgentShortcut(action=>void (action==='toggle'?host.toggle():host.open(action)));
  useLayoutEffect(()=>host.setRoot({...options,language},report));
  useEffect(()=>{
    window.addEventListener('pagehide',host.destroy);
    return ()=>{window.removeEventListener('pagehide',host.destroy);host.destroy();};
  },[host]);
  return {host,keys,error:error&&<div role="alert" className="agent-window-error">
    {error}<button type="button" aria-label={ui('Dismiss')} onClick={()=>report('')}><X size={16}/></button>
  </div>};
}
export function AgentButton({className}:{className?:string}){
  const host=useContext(AgentContext);
  const {agent:keys}=useShortcutProfiles();
  if(!host)return null;
  const label=ui(nativeShell()?'Show / hide Agent window':'Open Agent window');
  return <button type="button" data-testid="open-agent-window" className={'agent-trigger '+(className||'')}
    aria-label={label} {...shortcutHint(keys.toggle,label)}
    onClick={()=>void host.toggle()}><Bot size={16}/><span>{ui('Agent')}<ArrowUpRight size={12}/></span></button>;
}
