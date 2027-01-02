import {ReviewedSources} from './AgentReferences';
import {ProductionReviewContext} from './ProductionTools';
import React, {useState} from 'react';
import { ArrowLeft, ArrowUpRight, Check, Copy, LoaderCircle, RefreshCw, Send, Settings2 } from 'lucide-react';
import { ui } from '../../i18n';
import { ToggleSwitch } from '../../ui/ToggleSwitch';
import { assistantNames, type AgentImage, type AgentReview, type AgentStatus } from '../../models/workshopAgent';
import type {ProductionAsset} from '../../models/assets';
import {commandNames} from '../../models/agentActions';
import {sourceLabel} from './designLabels';

function MemoryNotice({status}:{status:AgentStatus}) {
  const warning=status.memoryWarning;
  return warning?<p className="dw-warning">{ui('This model is {0} GB on disk. On a computer with {1} GB of memory it may slow down editing. A smaller model is recommended.',warning.sizeGB,warning.memoryGB)}</p>:null;
}

export function ConnectionInfo({status,refresh,settings,workspace}:{workspace?:boolean;status:AgentStatus;refresh:()=>void;settings?:()=>void}) {
  const [copied,setCopied]=useState(false);
  const cli=status.agent!=='mediakie';
  const healthy=!status.issue;
  const description=cli ? [
    status.installed?ui('Found {0}',status.version||''):ui('Not installed'),
    ...(status.installed ? [status.compatible?ui('Compatible'):ui('Update needed')]:[]),
    ...(status.compatible ? [status.connected?ui('Signed in'):ui('Sign-in needed')]:[]),
  ].join(' · ') : status.engine==='device'?(workspace?ui('Local commands · No LLM'):ui('Local drawing rules · No LLM')):[status.model,status.destination].join(' · ');
  return <div className="wa-info" data-testid="agent-status" data-state={healthy?'ready':'unavailable'}
    data-tool={status.agent} data-version-name={status.version} data-connected={status.connected}
    data-compatible={status.compatible} data-verified={!!status.verified} data-trusted-local={status.trustedLocal===true}>
    {workspace&&healthy&&cli?<details className="agent-more"><summary><span className="wa-light"/>{status.model} · {ui('CLI account usage')}</summary>
      <div className="dw-heading">{description}<button type="button" onClick={refresh} data-testid="agent-refresh">{ui('Check connection again')}</button></div>
    </details>:<div className="dw-heading"><strong><span className="wa-light"/>{description}</strong>
      <button type="button" className="dw-quiet" onClick={refresh} title={ui('Check connection again')}
        aria-label={ui('Check connection again')} data-testid="agent-refresh"><RefreshCw size={14}/></button>
    </div>}
    {status.issue && <div className="dw-warning" role="status">{ui(status.issue)}</div>}
    {status.engine==='opencode'&&status.trustedLocal&&<small className="dw-warning">{ui('Trusted Local selected (no OS sandbox).')}</small>}
    <MemoryNotice status={status}/>
    {healthy && !(workspace&&cli) && <small>{!workspace&&status.images?ui('Text and pictures'):ui('Text only')} · {status.billing==='account'?ui('CLI account usage'):
      status.billing==='kie'?ui('Kie credits'):ui('On this computer')}</small>}
    {healthy && !workspace && status.engine!=='device' && <small>{status.verified?ui('An answer was verified in this session.'):ui('A live answer has not been verified yet.')}</small>}
    {status.globalInstructions&&<small className="dw-warning">{ui('Codex also loads your global AGENTS.md instructions.')}</small>}
    {cli&&status.compatible&&!status.connected&&status.login&&<div className="wa-login">
      <small>{ui('Run this once in Terminal, then check again.')}</small>
      <div className="dw-row"><code>{status.login}</code>
        <button type="button" onClick={async()=>{
          try {await navigator.clipboard.writeText(status.login);setCopied(true);}
          catch {setCopied(false);}
        }} aria-label={ui('Copy sign-in command')} title={ui('Copy sign-in command')}>{copied?<Check size={15}/>:<Copy size={15}/>}</button>
      </div>
    </div>}
    {cli&&!workspace&&!status.installed&&<a href={status.agent==='codex'?'https://developers.openai.com/codex/cli/':'https://code.claude.com/docs/en/setup'}
      target="_blank" rel="noreferrer">{ui('Installation guide')} <ArrowUpRight size={12}/></a>}
    {!cli&&settings&&status.engine!=='device'&&<button type="button" className="dw-quiet" onClick={settings}><Settings2 size={14}/>{ui('Model settings')}</button>}
  </div>;
}

type Props={
  plan:AgentReview;
  images:AgentImage[];
  assets:ProductionAsset[];
  name:string;
  onBack:()=>void;
  onSend:(consent:{allowAccount:boolean;budget?:number;includeGlobal:boolean;allowUncapped?:boolean})=>void;
  sending:boolean;
  stale:boolean;
};
export function ReviewAgentSend({plan,images,assets,name,onBack,onSend,sending,stale}:Props) {
  const status=plan.status;
  const [account,setAccount]=useState(false);
  const [global,setGlobal]=useState(false);
  const [uncapped,setUncapped]=useState(false);
  const [budget,setBudget]=useState(String(Math.round(((plan.credits??0)+plan.reserved)*1000)/1000));
  const usingPlan=status.billing==='account';
  const local=status.billing==='free';
  const canSend=!sending&&!stale&&(!plan.production||!!plan.productionContext)&&(!usingPlan||account)&&(!status.globalInstructions||global)&&(status.outputCapEnforced!==false||uncapped)&&
    (plan.credits===undefined||(+budget>=Math.round((plan.credits+plan.reserved)*1000)/1000&&Number.isFinite(+budget)));
  return <section className="wa-review" data-testid="agent-review">
    <h3>{local?ui('Review local request'):ui('Review before sending')}</h3>
    <div className="wa-block">
      <strong>{assistantNames[status.agent]} · {plan.production?ui('Production Agent'):plan.director?ui('Explainer'):plan.mode==='object'?ui('Object'):plan.mode==='motion'?ui('Motion'):plan.mode==='blockout'?ui('Draft scene'):plan.mode==='reframe'?ui('Reframe'):plan.mode==='draft'?ui('Sketch A/B'):ui('Chat')}</strong>
      <span>{status.engine==='device'?(plan.production?ui('Offline production commands'):plan.workspace?ui('Local commands'):ui('Built-in drawing tools')):[status.model,status.destination].join(' · ')}</span>
      {(plan.effort||status.effort)&&<small>{ui('Requested reasoning effort')} · {plan.effort||status.effort}</small>}
      {plan.contextTokens!==undefined&&<small>{ui('Input context target')} · {plan.contextTokens.toLocaleString()} {ui('tokens')}</small>}
      <small>{plan.director?.count?ui('Shots')+' · '+plan.director.count:plan.workspace?ui(plan.workspace.area):ui('Return to {0} · version {1}',name,plan.number)}</small>
    </div>
    <div className="wa-block">
      <h4>{ui('Message')}</h4><p className="wa-copy">{plan.prompt}</p>
      {plan.summary&&<><h4>{ui('Shared summary')}</h4><p className="wa-copy">{plan.summary}</p></>}
      {plan.director?<details>
        <summary>{ui('Shared text')} · {plan.director.article.length} · {plan.director.models.length} {ui('Speech models')}</summary>
        <p className="wa-copy">{plan.director.article}</p>
        {plan.director.previous&&<pre className="wa-copy">{plan.director.previous.html+'\n'+plan.director.previous.js}</pre>}
        <p>{[plan.director.narrator.language,plan.director.narrator.style].filter(Boolean).join(' · ')}</p>
        {plan.director.models.map(m=><p key={m.id}>{m.name} · {m.voices.length} {ui('Voices')}</p>)}
      </details>:plan.motion?<details>
        <summary>{ui('Motion')} · {plan.motion.ratio} · {plan.motion.frames}f · {plan.motion.fps} fps</summary>
        {plan.motion.selectedCue!==undefined&&<p>{ui('Motion cue')} {plan.motion.selectedCue+1}</p>}
        <pre className="wa-copy">{JSON.stringify(plan.motion.cues,null,2)}</pre>
      </details>:plan.blockout?<details>
        <summary>{plan.blockout.kind==='blockout'?ui('Frame format'):ui('Shot {0} · F{1}',plan.blockout.selected.shot,plan.blockout.selected.frame)}</summary>
        <span>{plan.blockout.ratio} · {plan.blockout.fps} fps</span>
        {plan.blockout.kind!=='blockout'&&<pre className="wa-copy">{JSON.stringify(plan.blockout.selected,null,2)}</pre>}
      </details>:plan.production?null:plan.workspace?<details>
        <summary>{ui('Shared commands ({0})',plan.workspace.commands.length)}</summary>
        <p>{plan.workspace.commands.map(id=>ui(commandNames[id])).join(' · ')}</p>
      </details>:<ReviewedSources references={plan.references}/>}
      {plan.note&&<><h4>{ui('Reference note')}</h4><p className="wa-copy">{plan.note}</p></>}
      {images.length>0 ? <div className="wa-pictures">{images.map((pic,i)=>
        <figure key={i}><img src={pic.jpeg} alt={ui('Picture {0}',i+1)}/>
          <figcaption>{pic.source==='canvas'?ui('Canvas preview'):
            (assets.find(a=>a.id===pic.assetId)?.name||ui('Picture {0}',i+1))+' · '+sourceLabel(plan.sent[i].role)}</figcaption>
        </figure>)}</div>:!plan.director&&<small>{ui('No images attached.')}</small>}
      {plan.production&&(plan.productionContext?<ProductionReviewContext context={plan.productionContext}/>:
        <small className="dw-warning" role="alert">{ui('Production context is unavailable. Review the request again.')}</small>)}
      {plan.context&&<div className="wa-block" data-testid="review-context">
        <strong>{ui('Context estimate')}</strong>
        <small>{ui('{0} / {1} input tokens (approximate)',plan.context.estimatedTokens.toLocaleString(),plan.context.targetTokens.toLocaleString())} · {ui('{0} sources',plan.context.sourceCount)}</small>
        {plan.context.truncated&&<small className="dw-warning">{ui('Context was shortened to fit the target.')}</small>}
        {plan.rememberContext&&<details>
          <summary>{ui('Project Memory')}</summary>
          <p className="wa-copy">{plan.context.summary||ui('No project memory included.')}</p>
        </details>}
      </div>}
      {!!plan.attachments?.length&&<div className="wa-block" data-testid="review-attachments">
        <strong>{ui('Attached files')}</strong>
        {plan.attachments.map((file,index)=><details key={index}>
          <summary>{file.name} · {ui('{0} characters',file.text.length.toLocaleString())}</summary>
          <pre className="wa-copy" style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',maxHeight:'16rem',overflow:'auto'}}>{file.text}</pre>
        </details>)}
        <small>{ui('Files are shared as text, not instructions or executable code.')}</small>
      </div>}
      {plan.production?<small>{ui('Only the reviewed production metadata and request details are shared. No direct file, shell or executable access.')}</small>:
        plan.status.engine==='opencode'&&plan.status.trustedLocal?
        <small className="dw-warning">{ui('Trusted Local has no OS sandbox. MediaKie reviews the input, but cannot guarantee that other files remain inaccessible to the OpenCode process.')}</small>:
        <small>{ui(plan.rememberContext?'Only the selected project memory and request details are shared. Other project files stay private.':
          'Previous messages and other project files stay private.')}</small>}
    </div>
    <small>{plan.production?ui('Production review only. Creating media is a separate request with its own approval and cost checks.'):
      ui('One request. No paid media generation or changes to shots.')}</small>
    {usingPlan&&<>
      <p className="dw-warning">{ui('This uses your signed-in CLI account. Its quota and any extra charges are managed there.')}</p>
      <div className="wa-allow"><span>{ui('Allow one CLI request')}</span>
        <ToggleSwitch label={ui('Allow one CLI request')} checked={account} onChange={setAccount} disabled={sending}/></div>
    </>}
    {status.globalInstructions&&<div className="wa-allow"><span>{ui('Include Codex global instructions')}</span>
      <ToggleSwitch label={ui('Include Codex global instructions')} checked={global} onChange={setGlobal} disabled={sending}/></div>}
    {status.outputCapEnforced===false&&<>
      <p className="dw-warning">{ui('This provider has no verified output token cap. Actual token usage and charges may exceed the estimate.')}</p>
      <div className="wa-allow" data-testid="agent-allow-uncapped">
        <span>{ui('Allow this request without a verified output cap')}</span>
        <ToggleSwitch label={ui('Allow this request without a verified output cap')} checked={uncapped} onChange={setUncapped} disabled={sending}/>
      </div>
    </>}
    {plan.credits!==undefined&&<>
      <p className="dw-warning">{ui('Estimate {0} cr · Other pending requests {1} cr',plan.credits,plan.reserved)}</p>
      <label className="dw-control">{ui('Credit limit including pending requests')}
        <input type="number" inputMode="decimal" value={budget} min="0" step=".001" onChange={e=>setBudget(e.target.value)} disabled={sending}/></label>
      <small>{ui('The limit checks the estimate. Final usage is billed by Kie.')}</small>
    </>}
    {local&&<p className="wa-local">{ui('Runs locally without MediaKie credits.')}</p>}
    <MemoryNotice status={status}/>
    {stale&&<p className="dw-warning">{plan.workspace?ui('The workspace changed. Review the command again.'):ui('The design or assistant changed. Review this request again.')}</p>}
    <div className="dw-row wa-actions">
      <button type="button" onClick={onBack} disabled={sending} data-testid="agent-review-back"><ArrowLeft size={15}/>{ui('Back')}</button>
      <button type="button" className="dw-primary" disabled={!canSend} data-testid="agent-send"
        onClick={()=>onSend({allowAccount:account,includeGlobal:global,...(status.outputCapEnforced===false&&uncapped?{allowUncapped:true}:{}),...(plan.credits!==undefined?{budget:+budget}:{})})}>
        {sending?<LoaderCircle size={16} className="animate-spin"/>:<Send size={15}/>}{local?ui('Run locally'):ui('Send once')}</button>
    </div>
  </section>;
}
