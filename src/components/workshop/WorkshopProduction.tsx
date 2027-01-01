import {routeDisabled} from '../../models/shootingComparison';
import {videoTask} from '../../models/shootingVideoRoutes';
import {tasks,videoOption,taskName,taskHint,issueText} from '../shootingVideoLabel';
import {workshopVideos} from '../../models/shootingReferences';
import {useAgentTools} from '../agent/agentBridge';
import React,{useMemo,useState} from 'react';
import {Aperture,ArrowRight,Check,Clapperboard,Download,Film,Layers,PanelLeft,RotateCcw,Undo2,Redo2} from 'lucide-react';
import {ui} from '../../i18n';
import {ToggleSwitch} from '../../ui/ToggleSwitch';
import type {ProductionAsset,ProductionStudio,ProductionSequence} from '../../models/assets';
import {shotTitle,passes} from '../../models/cameraLab';
import {activeGuide,findGuide,storyForCamera,type Intent} from '../../models/guideData';
import {guideLocations,recallGuide} from '../../models/guideUpdates';
import {acceptPicture,approveGuide,guideReport,guideState,guideTargets,destinationIssue,pictureIssue,prepareDelivery,
  previewDelivery,restorePicture,rightsIssue,submissionIssue,type GuideOptions} from '../../models/guideProduction';
import {listStudioSequences,switchSequence} from '../../models/namedSequences';
import {listShootingCapabilities} from '../../models/shootingModels';
import {fpsExact,frameToTimecode} from '../../models/timebase';
import {bake} from './camera';
import {roleLabel} from './designLabels';
import GuideComparison from './GuideComparison';

type Props={studio:ProductionStudio;assets:ProductionAsset[];clipId?:string;choose:(v?:string)=>void;
  status:string;projectId:string;revision:number;views:React.ReactNode;rendering:boolean;disabledIds:string[];
  onChange:(s:ProductionStudio)=>void;camera:(sceneId?:string,cameraId?:string)=>void;openStory:(id:string)=>void;
  openEdit:(s:ProductionStudio,clipId:string,time:number,deliveryId?:string)=>void};
type State=ReturnType<typeof guideState>;
const label=(state:State)=>shotTitle(state.camera,state.render.scene.shots.indexOf(state.camera));
type Side='guide'|'shooting'|'take';
type ItemProps=Props&{state:State;current:ProductionStudio;apply:(q:ProductionSequence)=>void;warn:(e:string)=>void};

function cameraFile(state:State){
  const {render,guide,slot}=state;
  const data=bake(render.scene);
  const file={...data,revision:guide.id,selection:{cameraId:guide.cameraId,clipId:slot.clipId,
    timelineIn:slot.from,timelineOut:slot.from+slot.frames,sourceIn:slot.sourceIn,
    sourceOut:slot.sourceIn+slot.frames},designs:guide.pins};
  const a=document.createElement('a'),url=URL.createObjectURL(new Blob([JSON.stringify(file,null,2)],{type:'application/json'}));
  a.href=url;a.download='Camera-'+guide.cameraId+'.previs.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),4000);
}
function ShotReview(props:ItemProps) {
  const {state,apply,current,assets,openEdit,projectId,revision,disabledIds,rendering,warn}=props;
  const {guide,render,camera,slot,previous,approval,accepted,delivery,clip,issue}=state;
  const q=current.sequence,clipId=slot.clipId;
  const [side,show]=useState<Side>(accepted?'take':delivery?'take':approval?'shooting':'guide');
  const [intent,write]=useState<Intent>(()=>({
    keep:previous?.keep??ui('Face, costume and master dialogue'),
    vary:previous?.vary??ui('Try a different light'),
    check:previous?.check??ui('Framing and movement at frames 0, {0} and {1}',Math.floor(slot.frames/2),slot.frames-1),
  }));
  const [editNotes,edit]=useState(false);
  const modes=(['ends','video','refs'] as const);
  const models=useMemo(()=>listShootingCapabilities('video'),[]);
  const [opts,setOptions]=useState<GuideOptions>(()=>({
    target:delivery?.target??guideTargets.find(t=>!destinationIssue(q,t,state.from,state.frames))??'V2',
    mode:delivery?.mode??'video',pins:[],maxCredits:0,
    modelId:models.find(m=>m.logicalId===delivery?.modelId)?.logicalId??
      models.find(m=>m.maxVideos&&!routeDisabled(m,disabledIds))?.logicalId??
      models.find(m=>!routeDisabled(m,disabledIds))?.logicalId??'',
  }));
  const [takeId,pick]=useState(accepted?.assetId??''),[head,start]=useState(accepted?.sourceIn??0);
  const [test,mark]=useState(true),[old,chooseOld]=useState('');
  const byId=useMemo(()=>new Map(assets.map(a=>[a.id,a])),[assets]);
  const source=byId.get(guide.video),take=byId.get(takeId);
  const versions=q.animatic.renders.flatMap(r=>r.guides.filter(g=>g.clipId===clipId).map(g=>({g,r})));
  const v=versions.findIndex(row=>row.g===guide)+1;
  const record=findGuide(q,old);
  const linked=storyForCamera(current,render.scene.id,camera.id);
  const canFind=current.workshop?.scenes.some(scene=>scene.id===render.scene.id&&scene.shots.some(k=>k.id===camera.id));
  const check=useMemo(()=>{
    if(!approval)return {};
    try{
      const {delivery:d,preview}=previewDelivery(current,assets,clipId,opts);
      const pending={...current,sequence:{...q,animatic:{...q.animatic,deliveries:[...q.animatic.deliveries,d]}}};
      return {d,preview,issue:submissionIssue(pending,d,preview,opts.target,disabledIds)};
    }catch(e){return {error:e.message};}
  },[current,clipId,assets,opts,approval,disabledIds]);
  // Rehearse the same approved files for every route, including the
  // resolution and clip duration used by the actual handoff.
  const options=useMemo(()=>{
    if(!approval||side!=='shooting')return [];
    return models.map(cap=>{
      const modelId=cap.logicalId;
      let preview=check.preview;
      if(modelId!==opts.modelId){
        try{preview=previewDelivery(current,assets,clipId,{...opts,modelId}).preview;}
        catch{preview=undefined;}
      }
      const disabled=routeDisabled(cap,disabledIds,preview?.payload);
      return {cap,disabled,blocked:disabled||!preview||preview.status==='blocked'};
    });
  },[models,current,assets,clipId,approval,side,opts,disabledIds,check.preview]);
  const set=(patch:Partial<GuideOptions>)=>{setOptions({...opts,...patch});warn('');};
  const handle=(fn:()=>void)=>{warn('');try{fn();}catch(e){warn(e.message);}};
  const toEditor=(id?:string)=>openEdit(current,clipId,slot.from/q.fps,id);
  const guides=workshopVideos(q,current);
  const candidates=assets.filter(a=>a.kind==='video'&&!guides.has(a.id));
  const results=current.shootingTakes?.snapshots.filter(s=>delivery&&s.guideDeliveryId===delivery.id)
    .flatMap(s=>current.shootingTakes.jobs.find(j=>j.snapshotId===s.snapshotId)?.outputAssetIds??[])??[];
  const pins=guide.pins;
  const noPicture=delivery?pictureIssue(current,delivery.id,take,head):'Prepare this shot in Shooting first.';
  const rights=rightsIssue(current,guide);
  const maxHead=Math.max(0,Math.round((take?.metadata.duration??0)*fpsExact(q.fps))-slot.frames);
  const isGuide=!!take&&q.animatic.renders.some(r=>r.guides.some(g=>g.video===take.id));
  const linkedStory=current.shots.find(p=>p.id===guide.storyId);
  function recall(){
    const target=guideLocations(current,record.render.scene,record.camera)
      .find(d=>d.target.sequenceId===current.activeSequence?.id&&d.target.clipId===clipId)?.target;
    if(!target)throw Error('Select a linked guide.');
    const next=recallGuide(current,{...target,trim:true,sourceIn:record.guide.head},old);
    apply(next.sequence);
  }
  return <>
    <main className="gp-center">
      <div className="gp-title">
        <div><h3>{label(state)}</h3><small>{slot.track} · {slot.from}–{slot.from+slot.frames-1} · {q.fps} fps · {ui(passes[render.pass])}</small></div>
        <b className={approval?'gp-ok':'gp-pending'}>{approval?ui('Approved guide')+' · '+approval.version:ui('Guide for review')} · v{v}</b>
      </div>
      <GuideComparison projectId={projectId} revision={revision} q={q} slot={slot} source={source} take={take} head={head}/>
      <div className="gp-flex">
        <button type="button" data-testid="review-edit" onClick={()=>toEditor()} disabled={rendering}><Film size={15}/>{ui('Open in Editing')}</button>
        <button type="button" data-testid="review-camera" disabled={!canFind} onClick={()=>props.camera(render.scene.id,camera.id)}>
          <Aperture size={15}/>{ui('Camera Lab')}</button>
        {(linkedStory||linked)&&<button type="button" onClick={()=>props.openStory(linkedStory?.sceneId??linked.board.sceneId)}>{ui('Story Board')}</button>}
        <button type="button" data-testid="camera-samples" onClick={()=>cameraFile(state)}><Download size={15}/>{ui('Camera per frame')}</button>
      </div>
      <section className="gp-detail">
        <div className="gp-flex"><b>{ui('Guide history')}</b>
          <select aria-label={ui('Guide history')} value={old} onChange={e=>chooseOld(e.target.value)}>
            <option value="">{ui('Current')} · v{v}</option>
            {versions.map(({g,r},i)=>g!==guide&&<option key={g.id} value={g.id}>v{i+1} · {ui(passes[r.pass])} · {g.length} f · {new Date(r.createdAt).toLocaleString()}</option>)}
          </select>
        </div>
        {record&&<div className="gp-flex"><img width="92" alt={ui('Previous guide')} src={byId.get(record.guide.start)?.url}/>
          <button type="button" data-testid="guide-restore" disabled={rendering||!!issue||!!accepted||record.guide.length!==slot.frames}
            onClick={()=>handle(recall)}><RotateCcw size={15}/>{ui('Restore this guide')}</button></div>}
        <details><summary>{ui('Camera settings and shot IDs')}</summary>
          <p>{record?.guide.camera??guide.camera}</p>
          <p>{render.scene.title} · {guide.cameraId} · {clip.id}</p>
          <p>{ui('Linked designs')} · {pins.length} · {ui('Temporary')} · {guide.temporary.length}</p>
        </details>
        {pins.map(p=><div key={p.approvalId} className="gp-pin"><img src={byId.get(p.assetId)?.url} alt=""/>
          <span>{p.name} · {roleLabel(p.role)} · v{p.number}</span></div>)}
        {rights&&<p className="gp-warn">{ui(rights)}</p>}
      </section>
    </main>
    <aside className="gp-side">
      <div className="gp-tabs" role="group" aria-label={ui('Production')}>
        {(['guide','shooting','take'] as const).map((t,i)=><button key={t} type="button" data-review={t}
          aria-pressed={side===t} onClick={()=>{show(t);warn('');}}>
          {i+1} · {t==='guide'?ui('Guide'):t==='shooting'?ui('Shooting'):ui('Take')}</button>)}
      </div>
      {issue&&<p role="alert" className="gp-warn">{ui(issue)}</p>}
      {side==='guide'&&<>
        <h3>{ui('Director’s notes')}</h3>
        <p>{ui('Approve the timing and camera for this clip. This does not send any files.')}</p>
        {(['keep','vary','check'] as const).map(k=><label key={k}>
          <span>{k==='keep'?ui('Keep'):k==='vary'?ui('Try varying'):ui('Check the result')}</span>
          <textarea data-intent={k} rows={2} value={intent[k]} maxLength={2000} readOnly={!!approval&&!editNotes}
            onChange={e=>write({...intent,[k]:e.target.value})}/>
        </label>)}
        {approval&&!editNotes?<div className="gp-flex">
          <button type="button" onClick={()=>edit(true)}>{ui('Revise')}</button>
          <button type="button" className="dw-primary" onClick={()=>show('shooting')}>{ui('Plan this shot')}<ArrowRight size={15}/></button>
        </div>:<button type="button" className="dw-primary" data-testid="approve-guide"
          disabled={rendering||!!issue||!source||![intent.keep,intent.vary,intent.check].every(v=>v.trim())}
          onClick={()=>handle(()=>{apply(approveGuide(q,clipId,intent));edit(false);show('shooting');set({pins:[],maxCredits:0});})}>
          <Check size={16}/>{ui('Approve guide')}</button>}
        {!!previous&&<details><summary>{ui('Approval history')}</summary>{q.animatic.approvals.filter(p=>p.clipId===clipId).map(a=>
          <div key={a.id} className="gp-detail"><b>v{a.version} · {new Date(a.at).toLocaleString()}</b>
            <p>{a.keep}</p><p>{a.vary}</p><p>{a.check}</p></div>)}</details>}
      </>}
      {side==='shooting'&&(!approval?<button type="button" onClick={()=>show('guide')}>{ui('Approve this guide first.')}</button>:<>
        {!!delivery&&<button type="button" data-testid="reopen-delivery" disabled={rendering}
          onClick={()=>toEditor(delivery.id)}>{ui('Open prepared bundle')} · {delivery.target}</button>}
        <h3>{ui('Prepare only this shot')}</h3>
        <div className="gp-flex">
          {guideTargets.map(t=>{
            const reason=destinationIssue(q,t,state.from,state.frames);
            return <button key={t} type="button" aria-pressed={opts.target===t} data-guide-track={t}
              title={reason?ui(reason):t} disabled={!!reason} onClick={()=>set({target:t})}>{t}</button>;
          })}
          <small>{slot.from}–{slot.from+slot.frames-1} f</small>
        </div>
        <label>{ui('Video model')}<select value={opts.modelId} data-testid="delivery-model" onChange={e=>set({modelId:e.target.value})}>
          {!opts.modelId&&<option value="">{ui('Enable a video model in Settings.')}</option>}
          {tasks.map(task=>{
            const group=options.filter(({cap})=>videoTask(cap)===task);
            return group.length>0&&<optgroup key={task} label={taskName(task)}>
              {group.map(({cap,disabled,blocked})=><option key={cap.logicalId} value={cap.logicalId}
                disabled={disabled}>{videoOption(cap,blocked)}</option>)}
            </optgroup>;
          })}
        </select></label>
        <div className="gp-flex">
          {modes.map(m=><button type="button" key={m} aria-pressed={opts.mode===m} data-guide-mode={m} onClick={()=>set({mode:m})}>
            {m==='ends'?ui('Start + End'):m==='video'?ui('Guide video'):ui('References')}</button>)}
        </div>
        <p className={opts.mode==='ends'?'gp-warn':''}>
          {opts.mode==='ends'?ui('Only the endpoints carry framing. Intermediate camera motion is not sent.'):
            opts.mode==='video'?ui('The model can see the motion. Check the whole take for drift.'):
            ui('The guide stays local. Choose any approved images to include.')}</p>
        {!!pins.length&&<div className="gp-list">
          <small>{ui('Optional images for this request')}</small>
          {pins.map(p=><button className="gp-pin" key={p.approvalId} type="button" data-delivery-pin={p.approvalId}
            aria-pressed={opts.pins.includes(p.approvalId)} disabled={!!rights}
            onClick={()=>set({pins:opts.pins.includes(p.approvalId)?opts.pins.filter(v=>v!==p.approvalId):[...opts.pins,p.approvalId]})}>
            <img src={byId.get(p.assetId)?.url} alt=""/>
            <span>{p.name} · v{p.number}<br/>{opts.pins.includes(p.approvalId)?ui('Include'):ui('Local only')}</span>
          </button>)}
        </div>}
        {check.error&&<p className="gp-warn" role="alert">{ui(check.error)}</p>}
        {check.preview&&<section className="gp-detail">
          <b>{ui('If you generate in Shooting')}</b>
          {check.d.send.map(id=><p key={id} className="gp-ok">{ui('Send')} · {byId.get(id)?.name??ui('Missing')}</p>)}
          {!check.d.send.length&&<p>{ui('Text only')}</p>}
          <p>{ui('Local only')} · {ui('Master dialogue')}{[guide.video,guide.start,guide.end,...pins.map(p=>p.assetId)].filter(id=>!check.d.send.includes(id)).map(id=>
            <span key={id}> · {byId.get(id)?.name}</span>)}</p>
          <p>{taskHint(check.preview.capability)}</p>
          <p>{check.preview.capability.durationPolicy==='auto'?ui('Auto'):check.preview.durationSec+ui('s')} · {check.preview.costEstimate.unknown?ui('Unknown cost'):ui('Estimate · {0} credits',check.preview.costEstimate.credits)}</p>
          {check.preview.compiledPrompt&&<details><summary>{ui('Review direction')}</summary><p>{check.preview.compiledPrompt}</p></details>}
          {check.preview.issues.map((i,n)=><p key={n} className="gp-warn">{issueText(i)}</p>)}
        </section>}
        <label>{ui('Credit limit per take · 0 for rehearsal')}<input type="number" data-testid="credit-limit" min="0" max="1000000"
          value={opts.maxCredits} onChange={e=>set({maxCredits:Number(e.target.value)})}/></label>
        {check.issue&&<p className="gp-warn">{ui(check.issue)}</p>}
        <button type="button" data-testid="prepare-guide" className="dw-primary" disabled={rendering||!check.d}
          onClick={()=>handle(()=>{const ready=prepareDelivery(current,assets,clipId,opts);apply(ready.sequence);show('take');})}>
          <Layers size={16}/>{ui('Prepare bundle locally')}</button>
        <small>{ui('Opening Shooting is free. Sending a generation request is a separate action.')}</small>
      </>)}
      {side==='take'&&<>
        {accepted?<section className="gp-detail">
          <b className="gp-ok">{accepted.test?ui('Test take'):ui('Picture accepted')}</b>
          <p>{byId.get(accepted.assetId)?.name??ui('Missing')}</p>
          <button type="button" data-testid="restore-picture" disabled={rendering}
            onClick={()=>handle(()=>{apply(restorePicture(q,accepted.id));pick('');start(0);mark(true);})}>
            <RotateCcw size={15}/>{ui('Return to guide')}</button>
        </section>:delivery?<section className="gp-detail">
          <b className="gp-ok">{ui('Bundle ready')} · {delivery.target} · {slot.from}–{slot.from+slot.frames-1}</b>
          <p>{models.find(m=>m.logicalId===delivery.modelId)?.name??delivery.modelId} · {delivery.maxCredits?ui('Limit · {0} credits',delivery.maxCredits):ui('Local only')}</p>
          <button type="button" className="dw-primary" data-testid="open-shooting-guide"
            disabled={rendering} onClick={()=>handle(()=>toEditor(delivery.id))}>
            <Clapperboard size={16}/>{ui('Open in Shooting')}</button>
        </section>:<button type="button" onClick={()=>show(approval?'shooting':'guide')}>{ui('Plan this shot')}</button>}
        <h3>{ui('Compare a Library take')}</h3>
        <p>{ui('Only the new picture will be used. The master dialogue and original guide stay in place.')}</p>
        <select aria-label={ui('Library take')} data-testid="review-take" value={takeId} disabled={!!accepted}
          onChange={e=>{pick(e.target.value);start(0);mark(true);}}>
          <option value="">{ui('Choose a video')}</option>
          {candidates.map(a=><option key={a.id} value={a.id}>{results.includes(a.id)?'✓ ':''}{a.name} · {(a.metadata.duration??0).toFixed(2)} s</option>)}
        </select>
        {!!take&&!accepted&&<>
          {maxHead>0&&<label>{ui('Start in take (frames)')}<input type="number" value={head} min="0" max={maxHead} step={1}
            onChange={e=>start(Math.min(maxHead,Math.max(0,Math.round(+e.target.value))))}/></label>}
          <div className="gp-flex">{ui('Test take')}<ToggleSwitch label={ui('Test take')} checked={test||isGuide} onChange={mark} disabled={isGuide||!!rights}/></div>
          {noPicture&&<p className="gp-warn">{ui(noPicture)}</p>}
          <button type="button" data-testid="accept-picture" className="dw-primary" disabled={rendering||!!noPicture}
            onClick={()=>handle(()=>apply(acceptPicture(current,delivery.id,take,head,test)))}>
            <Check size={16}/>{ui('Accept picture only')} · {delivery?.target}</button>
        </>}
        <details><summary>{ui('Picture history')}</summary>
          {q.animatic.decisions.filter(p=>p.clipId===clipId).map(p=><p key={p.id}>
            {p.active?'✓ ':''}{byId.get(p.assetId)?.name} · {new Date(p.at).toLocaleString()}</p>)}
        </details>
      </>}
    </aside>
  </>;
}

export default function WorkshopProduction(props:Props){
  const {studio,views,status,choose,rendering,onChange,clipId}=props;
  const [collapsed,collapse]=useState(false),[notice,warn]=useState('');
  const [undo,hold]=useState<{id:string;from:ProductionSequence;to:ProductionSequence;applied:boolean}>();
  const lists=useMemo(()=>listStudioSequences(studio).filter(v=>v.sequence.animatic?.slots.length),[studio]);
  const timeline=lists.find(e=>e.isActive)??lists[0];
  const current=useMemo(()=>timeline?switchSequence(studio,timeline.id):studio,[studio,timeline]);
  const q=current.sequence;
  const choices=timeline?(q.animatic.slots.map(p=>guideState(q,p.clipId)).filter(Boolean).sort((a,b)=>a.from-b.from)):[];
  const state=choices.find(row=>row.clip.id===clipId)??choices[0];
  const report=guideReport(q);
  const canUndo=undo?.id===timeline?.id&&undo&&JSON.stringify(q)===JSON.stringify(undo.applied?undo.to:undo.from);
  const apply=(sequence:ProductionSequence)=>{
    hold({id:timeline.id,from:q,to:sequence,applied:true});onChange({...current,sequence});
  };
  const restore=()=>{if(canUndo){onChange({...current,sequence:undo.applied?undo.from:undo.to});hold({...undo,applied:!undo.applied});warn('');}};
  const position=choices.indexOf(state);
  const move=(delta:number)=>{choose(choices[position+delta].clip.id);warn('');};
  useAgentTools({
    area:'Production',priority:3,label:state?label(state):'',blocked:!!rendering,
    summary:state?[timeline.name,label(state),frameToTimecode(state.from,q.fps,q.dropFrame),state.frames+' f'].join(' · '):'',
    revision:[studio,timeline?.id,state?.clip.id,collapsed],
    actions:{
      ...(position>0&&{prevShot:()=>move(-1)}),
      ...(position>=0&&position+1<choices.length&&{nextShot:()=>move(1)}),
      ...(state&&{showReview:()=>collapse(false)}),
      ...(canUndo&&undo.applied&&{undo:restore}),
    },
  });
  return <div className="draft-workshop guide-production" data-testid="workshop-production">
    <div className="dw-head">{views}
      <button type="button" aria-label={ui('Shot list')} aria-pressed={!collapsed} onClick={()=>collapse(!collapsed)}><PanelLeft size={15}/></button>
      {timeline&&<select value={timeline.id} disabled={rendering} aria-label={ui('Animatic timeline')}
        onChange={e=>{choose(undefined);warn('');hold(undefined);onChange(switchSequence(studio,e.target.value));}}>
        {lists.map(e=><option key={e.id} value={e.id}>{e.name}</option>)}
      </select>}
      <button type="button" data-testid="guide-undo" disabled={!canUndo||rendering} aria-label={ui(undo?.applied===false?'Redo':'Undo')}
        onClick={restore}>
        {undo?.applied===false?<Redo2 size={16}/>:<Undo2 size={16}/>}</button>
      <small className="gp-status">{status}</small>
    </div>
    {notice&&<div role="alert" className="dw-error">{ui(notice)}<button onClick={()=>warn('')}>{ui('Dismiss')}</button></div>}
    {state?<div className={'gp-body'+(collapsed?' gp-narrow':'')}>
      {!collapsed&&<aside className="gp-left">
        <h3>{ui('Shots')} · {choices.length}</h3>
        {choices.map(row=>{
          const thumb=props.assets.find(a=>a.id===row.guide.start);
          return <button key={row.clip.id} type="button" aria-pressed={row===state} data-review-camera={row.guide.cameraId}
            onClick={()=>{choose(row.clip.id);warn('');}}>
            {thumb&&<img loading="lazy" src={thumb.url} alt=""/>}
            <b>{label(row)}</b>
            <small>{frameToTimecode(row.from,q.fps,q.dropFrame)} · {row.frames} f</small>
            <span className={row.approval?'gp-ok':'gp-pending'}>
              {row.accepted?row.accepted.test?ui('Test take'):ui('Picture accepted'):row.delivery?ui('Bundle ready'):row.approval?ui('Approved guide'):ui('For review')}
            </span>
          </button>;
        })}
        <div className="gp-detail"><b>{ui('Before final export')}</b>
          <p>{ui('Pictures to review · {0}',report.warning.length)}</p>
          <p>{ui('Guide audio cues · {0}',report.voices.length)}</p>
        </div>
      </aside>}
      <React.Fragment key={timeline.id+state.clip.id+state.guide.id}><ShotReview {...props} state={state} current={current} apply={apply} warn={warn}/></React.Fragment>
    </div>:<div className="gp-empty">
      <Clapperboard size={32}/><h3>{ui('Review the first animatic')}</h3>
      <button type="button" className="dw-primary" data-tip={ui('Send a scene from Camera Lab, or update a shot in an older timeline to link its guide.')} onClick={()=>props.camera()}>{ui('Open Camera Lab')}</button>
    </div>}
  </div>;
}
