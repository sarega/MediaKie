import {useCallback,useEffect,useRef,useState} from 'react';
import {previewLanguage,ui} from '../../i18n';
import type {BlockoutProposal} from '../../models/blockout';
import type {MotionCue} from '../../models/motion';
import type {ProductionMediaProposal} from '../../models/productionTools';
import type {AgentAction} from '../../models/agentActions';
import type {AgentCommand} from '../../models/workspaceShortcuts';
import {actionRevision,channelName,nativeShell,useAgentShortcut,type AgentMessage,type AgentRequest,type AgentSnapshot} from './agentBridge';

export async function closeWindow(){
  const invoke=nativeShell();
  if(invoke)await invoke('agent_window_control',{op:'close'});
  else window.close();
}

export function useAgentPeer(id:string) {
  const [snapshot,update]=useState<AgentSnapshot>();
  const [offline,disconnect]=useState(false);
  const [focus,request]=useState<{command:AgentCommand;direct?:boolean|'object'}>();
  const channel=useRef<BroadcastChannel>();
  useAgentShortcut(command=>{
    if(command!=='toggle')request({command});
    else if(nativeShell())channel.current?.postMessage({type:'toggle'} satisfies AgentMessage);
    else window.opener?.focus();
  });
  const pending=useRef<{token:string;resolve:(error?:string)=>void}>();
  const count=useRef(0);
  useEffect(()=>{
    document.title='Kai Media Studio · Agent';
    const port=new BroadcastChannel(channelName(id));
    channel.current=port;
    let last=Date.now();
    const closed=()=>port.postMessage({type:'closed'});
    port.onmessage=({data}:MessageEvent<AgentMessage>)=>{
      if(!data)return;
      if(data.type==='state'){
        last=Date.now();
        disconnect(false);
        previewLanguage(data.state.language);
        update(previous=>previous?.revision===data.state.revision?previous:data.state);
        if(data.choose)request({command:data.choose,direct:data.direct});
      }
      if(data.type==='result'&&data.token===pending.current?.token){
        pending.current.resolve(data.ok?undefined:data.error||ui('This command is not available here right now.'));
      }
      if(data.type==='bye'){
        disconnect(true);
        void closeWindow().catch(()=>{});
      }
    };
    port.postMessage({type:'ready'});
    const timer=window.setInterval(()=>{
      if(Date.now()-last>12000)disconnect(true);
      port.postMessage({type:'ping'});
    },2000);
    const wake=()=>{
      if(Date.now()-last>12000)disconnect(true);
      port.postMessage({type:'ping'});
    };
    window.addEventListener('focus',wake);
    document.addEventListener('visibilitychange',wake);
    window.addEventListener('pagehide',closed);
    return ()=>{
      window.removeEventListener('focus',wake);
      document.removeEventListener('visibilitychange',wake);
      window.removeEventListener('pagehide',closed);
      clearInterval(timer);
      port.close();
      channel.current=undefined;
    };
  },[id]);
  const deliver=useCallback((target:AgentSnapshot,payload:{type:'apply';action:AgentAction}|{type:'preview';proposal:BlockoutProposal}|{type:'motion';cues:MotionCue[]}|{type:'production';proposal:ProductionMediaProposal;jobId:string})=>new Promise<string|undefined>(resolve=>{
    if(!channel.current||pending.current){resolve(ui('Waiting for the Studio window…'));return;}
    const token=id+'-'+(++count.current);
    const finish=(error?:string)=>{
      clearTimeout(timeout);
      if(pending.current?.token===token)pending.current=undefined;
      resolve(error);
    };
    const timeout=window.setTimeout(()=>finish(ui('No confirmation from Studio. Check your workspace before trying again.')),8000);
    pending.current={token,resolve:finish};
    const revision=payload.type==='apply'?actionRevision(target,payload.action.id):target.revision;
    channel.current.postMessage({...payload,token,projectId:target.projectId,revision} satisfies AgentRequest);
  }),[id]);
  const apply=useCallback((target:AgentSnapshot,action:AgentAction)=>deliver(target,{type:'apply',action}),[deliver]);
  const preview=useCallback((target:AgentSnapshot,proposal:BlockoutProposal)=>deliver(target,{type:'preview',proposal}),[deliver]);
  const motion=useCallback((target:AgentSnapshot,cues:MotionCue[])=>deliver(target,{type:'motion',cues}),[deliver]);
  const production=useCallback((target:AgentSnapshot,proposal:ProductionMediaProposal,jobId:string)=>deliver(target,{type:'production',proposal,jobId}),[deliver]);
  return {snapshot,focus,offline,apply,preview,motion,production};
}
