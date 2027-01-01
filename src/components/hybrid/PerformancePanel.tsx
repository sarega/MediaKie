import React,{useEffect,useRef,useState} from 'react';
import {Check,Clapperboard,Images,Plus,RotateCcw} from 'lucide-react';
import {ui} from '../../i18n';
import {addArt,edition,editionLabel,resolveLook,lookBoundaries,stampHybrid,type HybridShot} from '../../models/hybridData';
import {newShot,pickSource,selectModel,sourceChoices,saveShot,stillTime,takeIssue,cueMatches} from '../../models/hybridShot';
import {buildModels,shotPlan,canRequest} from '../../models/hybridPlans';
import {CastPanel,Direction,intentLabel,taskName} from './PerformanceSetup';
import {LookSummary} from './LookPanel';
import {checkModel,PickFile,PlanPreview,resultFor,Thumb,type Work} from './shared';

export function PerformancePanel({w,selected}:{w:Work;selected?:string}){
  const {q,h,sequenceId,assets}=w;
  const existing=h.shots.filter(s=>s.sequenceId===sequenceId);
  const create=()=>newShot(h,q,sequenceId,w.time);
  const [draft,set]=useState<HybridShot>(()=>{
    if(!w.fromTake)return existing.find(s=>s.id===selected)??existing[0]??create();
    const {item,intent}=w.fromTake;
    // Use the timing returned by the camera save, even if the editor's
    // asset list hasn't caught up with the new revision on this render.
    const choice=sourceChoices(q,sequenceId,[item,...assets.filter(a=>a.id!==item.id)]).find(a=>a.id===item.id);
    const shot=pickSource(create(),choice);
    return {...shot,intent,name:item.name.slice(0,160),sourceReviewed:!!choice&&!choice.issue,
      ...(intent==='replace'?{...selectModel('wan/2-2-animate-replace'),frameOnly:true}:{})};
  });
  const [frameModel,model]=useState(buildModels[0].imageModel);
  const [picked,pick]=useState('');
  const [stage,view]=useState<'frame'|'clip'>('frame');
  const player=useRef<HTMLVideoElement>(null);
  const saved=existing.find(s=>s.id===draft.id);
  const currentLook=resolveLook(h.looks,draft);
  const s=saved??{...draft,look:currentLook};
  const boundaries=lookBoundaries(h.looks,draft);
  const changed=!!saved&&JSON.stringify(saved.look)!==JSON.stringify(currentLook);
  const trial=h.trials.find(t=>t.shot===s.id);
  const open=(next:HybridShot)=>{
    view(h.trials.some(t=>t.shot===next.id)?'clip':'frame');set(next);pick('');
  };
  useEffect(()=>{if(selected){const found=existing.find(v=>v.id===selected);if(found)open(found);}},[selected]);
  const source=assets.find(v=>v.id===s.source?.assetId);
  const frameResult=resultFor(w.store,s.id,'frame');
  const reference=assets.find(v=>v.id===(picked||frameResult.id||trial?.approvedId));
  const clipResult=resultFor(w.store,s.id,'clip');
  const output=assets.find(v=>v.id===clipResult.id);
  const patch=(change:Partial<HybridShot>)=>set({...s,...change});
  useEffect(()=>{
    const v=player.current;
    if(!v||!s.source||!v.readyState)return;
    v.pause();v.currentTime=stillTime(s);
  },[s.frameAt,s.source?.sourceIn,s.id]);
  const save=()=>void w.act(async()=>{
    const next=saveShot(h,s);
    if(s.source){
      const issue=takeIssue(s,assets);
      if(issue)throw Error(issue);
      if(!cueMatches(q,s.source))throw Error('The guide changed. Choose its start again or select a free take.');
      if(!source||source.kind!=='video'||(s.range[1]-s.range[0])/s.fps+s.source.sourceIn>source.metadata.duration+0.001)
        throw Error('The source does not cover this range. Adjust In, Out or the phone alignment.');
      const res=await fetch('/api/media/frame?url='+encodeURIComponent(source.url)+'&time='+stillTime(s).toFixed(6)+'&full=1');
      if(!res.ok)throw Error('Could not extract frame from video.');
      const file=new File([await res.blob()],'Frame-'+next.id+'.png',{type:'image/png'});
      next.stillId=(await w.importFiles([file])).ids[0];
    }
    await w.update(prev=>({...prev,shots:[next,...prev.shots]}));
    open(next);
  },ui('Shot saved locally. Check the test frame before generating a clip.'));
  const frame=shotPlan(h,s,q,assets,{frameModel,stillId:s.stillId});
  const clip=shotPlan(h,s,q,assets,{trial});
  const approve=()=>void w.act(async()=>{
    if(!reference||!saved)return;
    await w.update(prev=>({...prev,trials:[{...stampHybrid(),shot:s.id,approvedId:reference.id,stillId:s.stillId,
      ...(frameResult.id===reference.id?{requestId:frameResult.snapshot.requestId}:{})},...prev.trials]}));
    view('clip');
  },ui('Test frame approved. Review the video inputs and cost.'));
  const submit=(p:typeof frame)=>w.request({jobs:[p],send:async()=>{
    await w.submit(p);if(p.ticket.kind==='frame')pick('');
  }});
  const trialImage=assets.find(a=>a.id===trial?.approvedId);
  const inFlight=(status:string)=>['pending','submitting','unknown'].includes(status);
  const branch=(separate:boolean)=>open({...s,...edition(h.shots,separate?undefined:s.series),stillId:undefined,
    ...(separate?{name:'',shotId:undefined}:{}),reidentified:false});
  const sourceView=<div className="hy-canvas">
    {source?<video key={source.id} className="hy-thumb" ref={player} src={source.url} data-testid="hy-source-preview"
      muted controls playsInline preload="metadata" onLoadedMetadata={e=>{e.currentTarget.currentTime=stillTime(s);}}
      onTimeUpdate={e=>{if(e.currentTarget.currentTime>=s.source.sourceIn+(s.range[1]-s.range[0])/s.fps)e.currentTarget.pause();}}/>:
      <Thumb large asset={assets.find(a=>a.id===(s.compositionId||h.art.find(v=>v.id===s.character)?.files.base))}
        caption={s.intent==='ai'?ui('Create from direction and approved designs.'):ui('Choose a take or video')}/>}
  </div>;
  return <div className="hy-layout hy-performance">
    <aside>
      <div className="hy-row"><h2>{ui('Performance')}</h2>
        <button type="button" data-testid="hy-new-shot" className="hy-btn" onClick={()=>open(create())}><Plus size={15}/>{ui('New shot')}</button>
      </div>
      {!!existing.length&&<label>{ui('Shot editions')}
        <select data-testid="hy-shot-history" value={saved?.id??''} onChange={e=>open(existing.find(a=>a.id===e.target.value)??create())}>
          <option value="">{ui('New shot')}</option>
          {existing.map(a=><option key={a.id} value={a.id}>{editionLabel(a)}</option>)}
        </select>
      </label>}
      {!saved?<CastPanel w={w} shot={s} patch={patch}/>:<>
        <h3>{editionLabel(s)}</h3>
        <p>{intentLabel(s.intent)} · {taskName(s.task)} · {s.range[0]}–{s.range[1]}f</p>
        {sourceView}
        {s.source&&<p>{source?.name} · {s.source.sourceIn.toFixed(3)}s</p>}
        {s.intent==='location'&&s.stillId&&<button type="button" className="hy-btn" data-testid="hy-save-environment"
          disabled={h.art.some(a=>a.kind==='environment'&&a.files.base===s.stillId)}
          onClick={()=>void w.act(()=>w.update(state=>addArt(state,{kind:'environment',name:s.name,note:s.direction,
            generated:[],files:{base:s.stillId}})),ui('Source frame saved as an approved set.'))}>
          {ui('Approve source frame as a set')}</button>}
        <button type="button" data-testid="hy-edit-shot" className="hy-btn" onClick={()=>branch(false)}><RotateCcw size={16}/>{ui('Edit as new edition')}</button>
        <button type="button" data-testid="hy-repeat-shot" className="hy-btn" onClick={()=>branch(true)}>{ui('Reuse setup for another shot')}</button>
        <h3>{ui('Effective look and sources')}</h3>
        <LookSummary look={s.look} looks={h.looks}/>
        {changed&&<p className="hy-warn">{ui('Moodboard changed. This shot still uses the saved look.')}</p>}
        <p>{s.direction}</p>
      </>}
    </aside>
    <section>
      {!saved?<>
        <Direction w={w} shot={s} patch={patch}/>
        {source&&<div className="hy-source-box">{sourceView}
          <button type="button" className="hy-btn" onClick={()=>{
            const frameAt=Math.max(0,Math.min(s.range[1]-s.range[0]-1,Math.round((player.current.currentTime-s.source.sourceIn)*s.fps)));
            patch({frameAt});
          }}>{ui('Use displayed frame for test')}</button></div>}
        <details><summary>{ui('Effective look and sources')}</summary><LookSummary look={s.look} looks={h.looks}/></details>
        {!!boundaries.length&&<p className="hy-warn">{ui('Look changes inside the shot at frames {0}. Shorten or split the shot.',boundaries.join(', '))}</p>}
        <button type="button" className="hy-btn main" data-testid="hy-save-shot" disabled={!s.name.trim()||!!boundaries.length||s.intent!=='ai'&&!s.source}
          onClick={save}><Clapperboard size={17}/>{ui('Save shot and prepare test frame')}</button>
        <h3>{ui('Video compatibility')}</h3>
        <PlanPreview p={clip} w={w}/>
      </>:<>
        <div className="hy-switcher">
          <button type="button" data-testid="hy-stage-frame" aria-pressed={stage==='frame'} onClick={()=>view('frame')}>{ui('1 · Test frame')}</button>
          <button type="button" data-testid="hy-stage-video" aria-pressed={stage==='clip'} onClick={()=>view('clip')}>{ui('2 · Video')}</button>
        </div>
        {stage==='frame'?<>
          <div className="hy-grid">
            <figure><figcaption>{ui('Source frame')}</figcaption><div className="hy-canvas">
              <Thumb asset={assets.find(v=>v.id===(s.stillId||s.compositionId))} large caption={ui('AI only')}/></div></figure>
            <figure><figcaption>{ui('Test frame')}</figcaption><div className="hy-canvas">
              <Thumb asset={reference} large caption={ui('Generate or supply a test image.')}/></div></figure>
          </div>
          <div className="hy-row">
            <PickFile w={w} label={ui('Choose a test image')} test="hy-trial-image" show={false} id={reference?.id}
              set={v=>pick(v??'')}/>
            <button type="button" data-testid="hy-approve-frame" className="hy-btn main" disabled={!reference} onClick={approve}>
              <Check size={16}/>{ui('Approve test frame')}</button>
          </div>
          <label>{ui('Test frame model')}<select data-testid="hy-frame-model" value={frameModel} onChange={e=>model(e.target.value)}>
            {buildModels.map(v=><option value={v.imageModel} key={v.imageModel}>{v.label}</option>)}
          </select></label>
          <PlanPreview w={w} p={frame}/>
          {frameResult.job&&<p>{ui(frameResult.job.status)} · {frameResult.job.errorMessage}</p>}
          <button type="button" className="hy-btn" data-testid="hy-create-frame" disabled={!canRequest(frame)||!!checkModel(frame,w)||inFlight(frameResult.job?.status)}
            onClick={()=>submit(frame)}><Images size={16}/>{ui('Review test frame request')}</button>
        </>:<>
          {trialImage&&<div className="hy-canvas"><Thumb asset={trialImage} large/></div>}
          <p>{ui('The source timing and files stay intact. Facial expression, acting, costume and light in the generated result must be checked by eye.')}</p>
          {s.frameOnly&&<p>{ui('The approved frame carries the designs. Separate design images are not sent again.')}</p>}
          <PlanPreview w={w} p={clip}/>
          {clipResult.job&&<p>{ui(clipResult.job.status)} · {clipResult.job.errorMessage}</p>}
          <button type="button" className="hy-btn main" data-testid="hy-create-video" disabled={!canRequest(clip)||!!checkModel(clip,w)||inFlight(clipResult.job?.status)}
            onClick={()=>submit(clip)}>{ui('Review video request')}</button>
          {output&&<div className="hy-canvas"><Thumb asset={output} large/></div>}
          <button type="button" className="hy-btn" data-testid="hy-to-story" onClick={()=>w.go('story',s.id)}>{ui('Compare and edit takes')}</button>
        </>}
      </>}
    </section>
  </div>;
}
