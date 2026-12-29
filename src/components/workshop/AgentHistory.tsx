import {ReviewedSources} from './AgentReferences';
import React, {useEffect, useMemo, useState} from 'react';
import {ArrowUpRight, Check, Columns2, CornerDownRight, LoaderCircle, Plus, Square} from 'lucide-react';
import {ui,uiDate} from '../../i18n';
import {agentOptions, assistantNames, type AgentJob} from '../../models/workshopAgent';
import type {DesignItem,DesignVersion} from '../../models/workshopDesign';
import type {ProductionAsset} from '../../models/assets';
import {Miniature} from './DesignVersions';
import type {ImageLoader} from './designRender';
import {versionLabel} from './designLabels';
import type {AgentClient, JobSummary} from './agentClient';

type Props={
  job:JobSummary;
  client:AgentClient;
  item:DesignItem;
  current:DesignVersion;
  assets:ProductionAsset[];
  load:ImageLoader;
  comparing?:string;
  onCompare:(v?:DesignVersion)=>void;
  onReceive:(job:AgentJob)=>void;
  onOpen:(item:DesignItem,v:DesignVersion)=>void;
  onSummary:(answer:string)=>void;
  onStop:(id:string)=>void;
  onError:(message:string)=>void;
  onReady:(id:string,complete:boolean)=>void;
  disabled:boolean;
};
export function AgentHistory({job,client,item,current,load,assets,comparing,onCompare,onReceive,onOpen,onSummary,onStop,onError,onReady,disabled}:Props) {
  const [detail,setDetail]=useState<AgentJob>();
  const [loading,setLoading]=useState(false);
  const [failed,setFailed]=useState(false);
  const running=job.state==='running';
  const options=useMemo(()=>detail?agentOptions(detail):[],[detail]);
  const drafts=item.versions.filter(v=>v.proposal?.requestId===job.id);
  const source=item.versions.find(v=>v.id===job.versionId);
  const changed=detail?.source&&JSON.stringify(detail.source)!==JSON.stringify(source);
  const missing=detail?.source?.sources.some(s=>!assets.some(a=>a.id===s.assetId));
  const hasDrafts=!!job.reply?.drafts?.length;
  useEffect(()=>{
    const settled=!running&&(!hasDrafts||!!detail||failed||!!drafts.length);
    onReady(job.id,settled);
  },[job.id,running,hasDrafts,detail,failed,drafts.length,onReady]);
  useEffect(()=>{
    if(!hasDrafts || drafts.length || detail || failed)return;
    let cancelled=false;
    setLoading(true);
    client<AgentJob>('/jobs/'+job.id).then(full=>{
      if(!cancelled)setDetail(full);
    }).catch(()=>{if(!cancelled)setFailed(true);}).finally(()=>{if(!cancelled)setLoading(false);});
    return()=>{cancelled=true;};
  },[job.id,drafts.length,detail,hasDrafts,failed,client]);
  function receive() {
    try {onReceive(detail);}
    catch(e:any){onError(ui(e.message));}
  }
  return <article className="wa-job" data-agent-state={job.state} data-request={job.id}>
    <div className="dw-heading">
      <strong>{assistantNames[job.agent]}</strong>
      <small>{ui('Version {0}',job.number)}</small>
    </div>
    <details>
      <summary>{job.prompt}</summary>
      <small>{job.model} · {uiDate(job.createdAt)}</small>
      <p className="wa-copy">{job.prompt}</p>
      {job.summary&&<p className="wa-copy">{ui('Shared summary')} · {job.summary}</p>}
      <ReviewedSources references={job.references}/>
      {job.note&&<p className="wa-copy">{ui('Reference note')} · {job.note}</p>}
      <small>{job.sent.length?ui('{0} pictures sent',job.sent.length):ui('No images attached.')}</small>
      {job.sent.map((pic,i)=><small key={i}>{i+1} · {pic.source==='canvas'?ui('Canvas preview'):
        assets.find(a=>a.id===pic.assetId)?.name||ui('Picture {0}',i+1)}</small>)}
      {job.usage?.input!=null&&job.usage?.output!=null&&<small>{ui('{0} input tokens · {1} output tokens',job.usage.input,job.usage.output)}</small>}
      {job.credits!==undefined&&<small>{job.usage?.credits!=null?ui('Billed {0} cr',job.usage.credits):ui('Estimated {0} cr · Final cost not reported',job.credits)}</small>}
      {source&&source!==current&&<button type="button" className="dw-quiet" onClick={()=>onOpen(item,source)}><ArrowUpRight size={14}/>{ui('Go to source')}</button>}
    </details>
    {running&&<div className="dw-row"><LoaderCircle size={15} className="animate-spin"/><span role="status">{ui('Waiting for a reply…')}</span>
      <button type="button" data-testid="agent-stop" onClick={()=>onStop(job.id)}><Square size={12}/>{ui('Stop')}</button></div>}
    {job.issue&&<p className="dw-warning">{ui(job.issue)}</p>}
    {job.reply&&<>
      <p className="wa-copy" data-testid="agent-answer">{job.reply.answer}</p>
      {job.reply.partial&&<p className="dw-warning">{hasDrafts?ui('One editable option was returned.'):ui('Advice only. No editable drawing was returned.')}</p>}
      {drafts.length>0?<div className="wa-actions dw-row">{drafts.map(v=>
        <button type="button" data-open-agent-version={v.number} key={v.id} onClick={()=>onOpen(item,v)}>
          <ArrowUpRight size={14}/>{versionLabel(v)}
        </button>)}</div>:hasDrafts&&<>
        {loading&&<small>{ui('Loading proposals…')}</small>}
        {failed&&<button type="button" onClick={()=>setFailed(false)}>{ui('Reload proposals')}</button>}
        {(!source||missing)?<p className="dw-warning">{ui('The original version or a source picture is missing. Restore it before adding these drafts.')}</p>:<>
          {changed&&<p className="dw-warning">{ui('The source has changed. These options use the earlier snapshot.')}</p>}
          <div className="wa-options">
            {options.map(v=><button type="button" key={v.id} data-agent-preview={v.proposal.variant}
              aria-pressed={comparing===v.id} onClick={()=>onCompare(comparing===v.id?undefined:v)}>
              <Miniature version={v} load={load}/><span>{v.proposal.variant} · {v.proposal.direction}</span>
              <small><Columns2 size={12}/>{comparing===v.id?ui('End comparison'):ui('Compare to current')}</small>
            </button>)}
          </div>
          {!!options.length&&<button type="button" disabled={disabled} data-testid="agent-receive" className="dw-wide dw-approve"
            onClick={receive}><Plus size={14}/>{options.length===1?ui('Add draft'):ui('Add both drafts')}</button>}
        </>}
      </>}
      <button type="button" className="dw-quiet" disabled={disabled} data-testid="agent-summary-from" onClick={()=>onSummary(job.reply.answer)}>
        {drafts.length>0?<Check size={14}/>:<CornerDownRight size={14}/>}{ui('Use reply as summary')}
      </button>
    </>}
  </article>;
}
