import React,{useEffect,useRef,useState} from 'react';
import {Paperclip,X} from 'lucide-react';
import {ui} from '../../i18n';
import {ToggleSwitch} from '../../ui/ToggleSwitch';
import {agentClient} from './agentClient';
import {TrustedLocalSettings} from './TrustedLocalSettings';
import {MAX_AGENT_FILES,MAX_AGENT_FILE_TEXT,type AgentAttachment,type AgentStatus,type AgentRunOptions} from '../../models/workshopAgent';

const contextTargets=[4096,8192,16384,32768,65536,131072];
export const supportedContextTargets=(status?:AgentStatus)=>contextTargets.filter(n=>status?.contextTokens===undefined||n<=status.contextTokens);
export const validContextChoice=(value:AgentControlsState,status?:AgentStatus)=>value.contextTokens===undefined||supportedContextTargets(status).includes(value.contextTokens);
const mimeByExtension:Record<string,AgentAttachment['mime']>={
  txt:'text/plain',md:'text/markdown',markdown:'text/markdown',csv:'text/csv',json:'application/json',
};
export type AgentControlsState={
  model:string;effort:string;contextTokens?:number;rememberContext:boolean;attachments:AgentAttachment[];
};
export const emptyAgentControls=():AgentControlsState=>({model:'',effort:'',rememberContext:false,attachments:[]});
export const modelOptions=(value:AgentControlsState):Pick<AgentRunOptions,'model'|'effort'>=>({
  ...(value.model?{model:value.model}:{}),...(value.effort?{effort:value.effort}:{}),
});
export const runOptions=(value:AgentControlsState):Pick<AgentRunOptions,'contextTokens'|'rememberContext'|'attachments'>=>({
  ...(value.contextTokens?{contextTokens:value.contextTokens}:{}),
  ...(value.rememberContext?{rememberContext:true}:{}),
  ...(value.attachments.length?{attachments:value.attachments}:{}),
});

// Decode selected files locally. No paths, binary or automatic project-file access.
export async function readAgentFiles(files:File[],current:AgentAttachment[]):Promise<AgentAttachment[]>{
  if(current.length+files.length>MAX_AGENT_FILES)throw Error(ui('Attach up to {0} text files.',MAX_AGENT_FILES));
  const next=[...current];
  let total=next.reduce((n,file)=>n+file.text.length,0);
  for(const file of files){
    const name=file.name;
    const extension=name.split('.').pop()?.toLowerCase();
    const mime=extension&&Object.hasOwn(mimeByExtension,extension)?mimeByExtension[extension]:undefined;
    if(!mime||!name.trim()||name.length>180||/[/\\\u0000-\u001f]/.test(name))throw Error(ui('Choose a TXT, Markdown, CSV or JSON file.'));
    // UTF-8 data can contain up to four bytes per character.
    if(file.size>MAX_AGENT_FILE_TEXT*4)throw Error(ui('Attached files exceed {0} characters.',MAX_AGENT_FILE_TEXT.toLocaleString()));
    let text:string;
    try{text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());}
    catch{throw Error(ui('The selected file is not UTF-8 text.'));}
    if(!text.trim()||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(text))throw Error(ui('The selected file is not UTF-8 text.'));
    total+=text.length;
    if(total>MAX_AGENT_FILE_TEXT)throw Error(ui('Attached files exceed {0} characters.',MAX_AGENT_FILE_TEXT.toLocaleString()));
    next.push({name,mime,text});
  }
  return next;
}

export function AgentControls({projectId,status,value,change,disabled,onReading,openCode,onRuntimeChanged}:{
  projectId:string;status?:AgentStatus;value:AgentControlsState;change:(v:AgentControlsState)=>void;disabled:boolean;onReading:(busy:boolean)=>void;
  openCode?:boolean;onRuntimeChanged?:()=>void;
}){
  const picker=useRef<HTMLInputElement>(null);
  const live=useRef(true);
  const [reading,setReading]=useState(false);
  const [error,warn]=useState('');
  const [managing,setManaging]=useState(false);
  const [runtimeBusy,setRuntimeBusy]=useState(false);
  const locked=disabled||reading||managing||runtimeBusy;
  useEffect(()=>{live.current=true;return()=>{live.current=false;onReading(false);};},[]);
  async function attach(files:File[]){
    if(locked||!files.length)return;
    setReading(true);onReading(true);warn('');
    try{
      const attachments=await readAgentFiles(files,value.attachments);
      if(live.current)change({...value,attachments});
    }catch(e){if(live.current)warn(e instanceof Error?e.message:ui('Could not read the selected file.'));}
    finally{if(live.current){setReading(false);onReading(false);}}
  }
  return <section className="wa-block" data-testid="agent-controls" onDragOver={e=>{
    if(Array.from(e.dataTransfer.types).includes('Files')){e.preventDefault();e.dataTransfer.dropEffect=locked?'none':'copy';}
  }} onDrop={e=>{
    if(Array.from(e.dataTransfer.types).includes('Files')){
      e.preventDefault();e.stopPropagation();if(!locked)void attach(Array.from(e.dataTransfer.files) as File[]);
    }
  }}>
    {openCode&&<TrustedLocalSettings key={projectId} projectId={projectId} disabled={disabled||reading||managing} allowRevokeWhileDisabled={!reading&&!managing}
      onBusy={busy=>{setRuntimeBusy(busy);onReading(busy);}} onChanged={onRuntimeChanged}/>}
    {(!!status?.models?.length||!!value.model)&&<label className="dw-control">{ui('Model')}
      <select aria-label={ui('Model')} data-testid="agent-model" disabled={locked||!status} value={value.model}
        onChange={e=>change({...value,model:e.target.value,effort:'',contextTokens:undefined})}>
        <option value="">{ui('Default model')}</option>
        {value.model&&!status?.models?.includes(value.model)&&<option value={value.model} disabled>{value.model}</option>}
        {status?.models?.map(model=><option value={model} key={model}>{model}</option>)}
      </select>
    </label>}
    {(!!status?.efforts?.length||!!value.effort)&&<label className="dw-control">{ui('Reasoning effort')}
      <select aria-label={ui('Reasoning effort')} data-testid="agent-effort" disabled={locked||!status} value={value.effort}
        onChange={e=>change({...value,effort:e.target.value})}>
        <option value="">{ui('Auto')}</option>
        {value.effort&&!status?.efforts?.includes(value.effort)&&<option value={value.effort} disabled>{value.effort}</option>}
        {status?.efforts?.map(effort=><option value={effort} key={effort}>{effort}</option>)}
      </select>
    </label>}
    <label className="dw-control">{ui('Input context target')}
      <select aria-label={ui('Input context target')} data-testid="agent-context-target" disabled={locked} value={value.contextTokens||''}
        onChange={e=>change({...value,contextTokens:e.target.value?+e.target.value:undefined})}>
        <option value="">{ui('Auto')}</option>
        {value.contextTokens&&!validContextChoice(value,status)&&<option value={value.contextTokens} disabled>{value.contextTokens/1024}K {ui('tokens')}</option>}
        {supportedContextTargets(status).map(n=><option value={n} key={n}>{n/1024}K {ui('tokens')}</option>)}
      </select>
      <small>{ui('Approximate app input budget, not a model context limit.')}</small>
      {status?.contextTokens!==undefined&&<small>{ui('Input budget up to {0} tokens',status.contextTokens.toLocaleString())}</small>}
      {!validContextChoice(value,status)&&<small role="alert" className="dw-warning">{ui('Choose a supported context target.')}</small>}
    </label>
    <div className="wa-allow"><span>{ui('Project Memory')}</span>
      <ToggleSwitch label={ui('Project Memory')} checked={value.rememberContext} disabled={locked}
        onChange={rememberContext=>change({...value,rememberContext})}/>
    </div>
    <small>{ui('Opt in to include relevant project memory in this request. Review before sending.')}</small>
    <ProjectMemoryPins key={projectId} projectId={projectId} disabled={disabled||reading||runtimeBusy} onBusy={busy=>{setManaging(busy);onReading(busy);}}/>
    <input type="file" ref={picker} hidden multiple
      accept=".txt,.md,.markdown,.csv,.json,text/plain,text/markdown,text/csv,application/json" disabled={locked}
      aria-label={ui('Attach text files')} data-testid="agent-file-input" onChange={e=>{
        const files=Array.from(e.currentTarget.files||[]) as File[];e.currentTarget.value='';void attach(files);
      }}/>
    <button type="button" className="dw-quiet" disabled={locked||value.attachments.length>=MAX_AGENT_FILES}
      onClick={()=>picker.current?.click()}><Paperclip size={14}/>{ui('Attach text files')}</button>
    {reading&&<small role="status">{ui('Reading files…')}</small>}
    {value.attachments.map((file,index)=><div className="dw-heading" key={index}>
      <small style={{overflowWrap:'anywhere'}}>{file.name} · {ui('{0} characters',file.text.length.toLocaleString())}</small>
      <button type="button" className="dw-quiet" disabled={locked} aria-label={ui('Remove {0}',file.name)}
        onClick={()=>change({...value,attachments:value.attachments.filter((_,i)=>i!==index)})}><X size={14}/></button>
    </div>)}
    <small>{ui('TXT, Markdown, CSV, JSON · {0} files / {1} characters total',MAX_AGENT_FILES,MAX_AGENT_FILE_TEXT.toLocaleString())}</small>
    {error&&<small className="dw-warning" role="alert">{error}</small>}
  </section>;
}

type MemoryPin={id:string;text:string;createdAt:string};
type MemoryListing={version:1;entries:MemoryPin[]};
function ProjectMemoryPins({projectId,disabled,onBusy}:{key?:string;projectId:string;disabled:boolean;onBusy:(busy:boolean)=>void}){
  const [entries,setEntries]=useState<MemoryPin[]>();
  const [expanded,setExpanded]=useState(false);
  const [text,write]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,warn]=useState('');
  const live=useRef(true);
  useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
  async function update(path:'/memory'|'/memory/pin'|'/memory/delete',body?:unknown){
    if(busy||disabled)return;
    setBusy(true);onBusy(true);warn('');
    try{
      const result=await agentClient(projectId)<MemoryListing>(path,body);
      if(live.current){setEntries(result.entries);if(path==='/memory/pin')write('');}
    }catch(e){if(live.current)warn(e instanceof Error?e.message:ui('Could not update Project Memory.'));}
    finally{if(live.current){setBusy(false);onBusy(false);}}
  }
  return <section className="wa-block" data-testid="agent-memory-pins">
    <button type="button" className="dw-quiet" disabled={disabled||busy} aria-expanded={expanded}
      onClick={()=>{setExpanded(!expanded);if(!expanded)void update('/memory');}}>
      {ui(expanded?'Close memory pins':'Manage memory pins')}
    </button>
    {expanded&&<>
      <small>{ui('Pin facts or decisions for this project. These stay local until included in a reviewed request.')}</small>
      {entries&&<>
        <textarea aria-label={ui('Memory pin')} value={text} maxLength={2000} rows={3} disabled={disabled||busy}
          placeholder={ui('A project fact or decision to remember…')} onChange={e=>write(e.target.value)}/>
        <button type="button" disabled={disabled||busy||!text.trim()||entries.length>=100}
          onClick={()=>void update('/memory/pin',{text:text.trim()})}>{ui('Pin to Project Memory')}</button>
        <small>{ui('{0} / {1} memory pins',entries.length,100)}</small>
        {entries.length===0&&<small>{ui('No pinned memories yet.')}</small>}
        {entries.map(entry=><div className="dw-heading" key={entry.id}>
          <p className="wa-copy" style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{entry.text}</p>
          <button type="button" disabled={disabled||busy} className="dw-quiet" aria-label={ui('Remove memory pin')}
            onClick={()=>void update('/memory/delete',{id:entry.id})}><X size={14}/></button>
        </div>)}
      </>}
      {busy&&<small role="status">{ui('Updating Project Memory…')}</small>}
      {error&&<small role="alert" className="dw-warning">{error}</small>}
      {!entries&&!busy&&<button type="button" disabled={disabled} onClick={()=>void update('/memory')}>{ui('Retry')}</button>}
    </>}
  </section>;
}
