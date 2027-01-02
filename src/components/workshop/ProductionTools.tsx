import React,{useEffect,useState} from 'react';
import {ui} from '../../i18n';
import {agentClient} from './agentClient';
import {ToggleSwitch} from '../../ui/ToggleSwitch';
import {productionMediaKinds,validProductionMediaProposal,type ProductionMediaProposal,type ProductionCapability} from '../../models/productionTools';
import {isProductionEngine,type ProductionReviewContext as ReviewContext} from '../../models/productionAgent';
import {productionHandoffKind} from '../../models/productionToolDispatch';

export type ProductionTool={id:string;label:string;description:string;mode:'read'|'propose';available:boolean;reason?:string};
const clean=(v:unknown,max:number):v is string=>typeof v==='string'&&!!v.trim()&&v.length<=max&&!/[\u0000-\u001f\u007f]/.test(v);

export const supportsProduction=(agent:string,engine:string|undefined,direct:string)=>
  direct==='chat'&&agent==='mediakie'&&isProductionEngine(engine);

// The catalog is informational. Only the server can authorize a typed production operation.
export function parseProductionTools(value:unknown):ProductionTool[]{
  const fail=()=>{throw Error(ui('Production tools are not available.'));};
  const v=value as {tools?:unknown};
  if(!v||!Array.isArray(v.tools)||!v.tools.length||v.tools.length>32)return fail();
  const names=new Set<string>();
  return v.tools.map((row:any)=>{
    if(!row||typeof row!=='object'||Array.isArray(row)||!Object.keys(row).every(k=>['id','label','description','mode','available','reason'].includes(k))||
      !clean(row.id,64)||!/^[a-z][a-z0-9.=-]{0,63}$/.test(row.id)||names.has(row.id)||!clean(row.label,120)||!clean(row.description,600)||
      !['read','propose'].includes(row.mode)||typeof row.available!=='boolean'||(row.reason!==undefined&&!clean(row.reason,600)))return fail();
    names.add(row.id);
    return {id:row.id,label:row.label,description:row.description,mode:row.mode,available:row.available,...(row.reason===undefined?{}:{reason:row.reason})};
  });
}
export type ProductionCatalog={tools:ProductionTool[];capabilities:ProductionCapability[]};
export function parseProductionCatalog(value:unknown):ProductionCatalog {
  const tools=parseProductionTools(value);
  const rows=(value as {capabilities?:unknown}).capabilities;
  const fail=()=>{throw Error(ui('Production tools are not available.'));};
  if(!Array.isArray(rows)||rows.length!==productionMediaKinds.length)return fail();
  const seen=new Set<string>();
  const capabilities=rows.map((row:any)=>{
    if(!row||typeof row!=='object'||Array.isArray(row)||!Object.keys(row).every(k=>['kind','state','reason','studies'].includes(k))||
      (row.studies!==undefined&&(row.kind!=='3d'||row.studies!==true||row.state!=='review-only'))||
      !productionMediaKinds.includes(row.kind)||seen.has(row.kind)||!['available','review-only','unavailable'].includes(row.state)||
      !clean(row.reason,600))return fail();
    seen.add(row.kind);
    return {kind:row.kind,state:row.state,reason:row.reason,...(row.studies&&{studies:true})} as ProductionCapability;
  });
  return {tools,capabilities};
}
export async function loadProductionTools(projectId:string){
  return parseProductionCatalog(await agentClient(projectId)('/production/tools'));
}

export function ProductionCapabilities({capabilities}:{capabilities:readonly ProductionCapability[]}){
  return <div className="wa-block" data-testid="production-capabilities">
    <strong>{ui('Media workflow status')}</strong>
    {capabilities.map(capability=><small key={capability.kind} data-media-kind={capability.kind} data-capability-state={capability.state}>
      {ui(capability.kind)} · {ui(capability.state==='review-only'?'Proposal only':capability.state==='available'?'Available':'Unavailable')} · {ui(capability.reason)}
    </small>)}
  </div>;
}

export function ProductionScope({enabled,disabled,device,change}:{enabled:boolean;disabled:boolean;device:boolean;change:(on:boolean)=>void}){
  return <section className="wa-block" data-testid="production-scope">
    <div className="wa-allow"><span>{ui('Production Agent')}</span>
      <ToggleSwitch label={ui('Production Agent')} checked={enabled} disabled={disabled} onChange={change}/></div>
    {enabled&&<small>{device?ui('Offline production commands. No LLM, no automatic generation.'):
      ui('Plans production using reviewed project metadata. No shell, direct file access or automatic generation.')}</small>}
  </section>;
}

export function ProductionTools({projectId,disabled=false,onAvailability,explainer=false}:{key?:string;projectId:string;disabled?:boolean;onAvailability?:(ready:boolean)=>void;explainer?:boolean}){
  const [catalog,show]=useState<ProductionCatalog>();
  const tools=catalog?.tools;
  const [error,warn]=useState('');
  const [check,refresh]=useState(0);
  useEffect(()=>{
    let live=true;
    show(undefined);warn('');onAvailability?.(false);
    loadProductionTools(projectId).then(value=>{
      if(live){show(value);onAvailability?.(value.tools.some(row=>row.available));}
    }).catch(e=>{if(live)warn(e instanceof Error?e.message:ui('Production tools are not available.'));});
    return ()=>{live=false;};
  },[projectId,check]);
  return <section className="wa-block" data-testid="production-tool-registry">
    <strong>{ui('Production Tool Registry')}</strong>
    <small>{explainer?ui('Production Agent chat tool catalog. Explainer has its own reviewed shot workflow.'):
      ui('Reads project metadata or proposes media creation. Generation and timeline changes require separate review.')}</small>
    {error?<><small className="dw-warning" role="alert" data-testid="production-tools-error">{error}</small>
      <button type="button" className="dw-quiet" disabled={disabled} onClick={()=>refresh(n=>n+1)}>{ui('Retry production tools')}</button></>:
      !tools?<small role="status">{ui('Checking production tools…')}</small>:
      <details data-testid="production-tools-list" open={!explainer}>
        <summary>{ui('{0} / {1} production tools available',tools.filter(row=>row.available).length,tools.length)}</summary>
        {tools.map(tool=><div className="wa-block" key={tool.id} data-production-tool={tool.id} data-available={tool.available}>
          <strong>{ui(tool.label)}</strong>
          <small>{ui(tool.mode==='read'?'Read only':'Proposal only')} · {ui(tool.available?'Available':'Unavailable')}</small>
          <small>{ui(tool.description)}</small>
          {tool.reason&&<small className={tool.available?'':'dw-warning'}>{ui(tool.reason)}</small>}
        </div>)}
        <ProductionCapabilities capabilities={catalog.capabilities}/>
      </details>}
  </section>;
}

export function ProductionReviewContext({context}:{context:ReviewContext}){
  return <div className="wa-block" data-testid="review-production-context">
    <strong>{ui('Reviewed production context')}</strong>
    <small>{ui('This project metadata is provided to the Production Agent. Review it before sending the request.')}</small>
    <small>{ui('{0} scenes · {1} shots · {2} project assets',context.project.sceneCount,context.project.shotCount,context.project.mediaCount)}</small>
    {context.truncated&&<small className="dw-warning">{ui('Production context was shortened to its approved limits.')}</small>}
    <ProductionCapabilities capabilities={context.capabilities}/>
    <details open>
      <summary>{ui('Production metadata and tools')}</summary>
      <pre className="wa-copy" style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',maxHeight:'16rem',overflow:'auto'}}>{JSON.stringify(context,null,2)}</pre>
    </details>
  </div>;
}

export function ProductionProposalCard({proposal,disabled,handoff}:{proposal:ProductionMediaProposal;disabled:boolean;handoff?:()=>void}){
  if(!validProductionMediaProposal(proposal))return null;
  const possible=productionHandoffKind(proposal.mediaKind);
  const label=proposal.mediaKind==='sound'?'Review in Sound Studio':proposal.mediaKind==='motion'?'Review in Explainer':proposal.mediaKind==='3d'?'Review in Bloodshot':'Review in Create';
  return <section className="wa-block" data-testid="production-proposal">
    <strong>{ui('Media creation proposal')} · {ui(proposal.mediaKind)}</strong>
    <p className="wa-copy">{proposal.prompt}</p>
    {proposal.scenePlan&&<p data-testid="scene-plan-review">{proposal.scenePlan.color} · {ui('Camera height')} {proposal.scenePlan.height} m · {ui('Yaw')} {proposal.scenePlan.turn}° · {ui('Vertical field of view')} {proposal.scenePlan.fov}°</p>}
    {proposal.motionPlan&&<div data-testid="motion-plan-review" className="wa-copy">
      <strong>{proposal.motionPlan.headline}</strong>
      <p>{proposal.motionPlan.subtitle}</p>
      {proposal.motionPlan.outro&&<p>{proposal.motionPlan.outro}</p>}
      <small>{proposal.motionPlan.layout} · {proposal.motionPlan.entrance} · {proposal.motionPlan.accent}</small>
    </div>}
    {!!proposal.assetIds.length&&<small>{ui('Reference assets')} · {proposal.assetIds.join(' · ')}</small>}
    {proposal.modelId&&<small>{ui('Model')} · {proposal.modelId}</small>}
    {proposal.shotId&&<small>{ui('Shot')} · {proposal.shotId}</small>}
    {proposal.duration!==undefined&&<small>{ui('Duration')} · {proposal.duration}s</small>}
    <small className="dw-warning">{ui('Proposal only. No media generation was submitted.')}</small>
    {possible&&handoff?<><small>{ui('Opening the reviewed draft does not submit a generation. Render or submit only after separate approval.')}</small>
      <button type="button" className="dw-primary" data-testid="production-review-create" disabled={disabled}
      onClick={handoff}>{ui(label)}</button></>:
      <small>{ui('An editable creation handoff is not available for this proposal. Use the existing production workflow.')}</small>}
  </section>;
}
