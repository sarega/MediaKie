import React,{useEffect,useState} from 'react';
import {Check,Clapperboard,Scissors,X} from 'lucide-react';
import {ui} from '../../i18n';
import {editionLabel,type HybridShot,type TakeDecision} from '../../models/hybridData';
import {shotPrice} from '../../models/hybridShot';
import {latestReviews,makeDecision,modelOutcomes,pictureCuts,placeDecision,takeRange,takesFor} from '../../models/hybridStory';
import {getShootingCapability} from '../../models/shootingModels';
import {Switch,cost,type Work,PickFile,NumberField} from './shared';
import {taskName,intentLabel} from './PerformanceSetup';
import {TakePlayer} from './TakePlayer';
import {CuePanel} from './CuePanel';

const criteria=['Likeness','Gaze','Expression','Hands','Acting','Obstructions','Set and light','Continuity','Lip sync'];
function origin(key:TakeDecision['source']){
  return key==='live'?ui('Live action'):key==='ai'?ui('AI only'):ui('Converted');
}
function Review({w,s,visible}:{key?:string;w:Work;s:HybridShot;visible:boolean}){
  const {q,h,assets}=w;
  const takes=takesFor(w.store,s.id);
  const [id,pick]=useState(takes[0]?.assetId||s.source?.assetId);
  const [note,edit]=useState(''),[checks,review]=useState<string[]>([]);
  const [mark,trim]=useState(0),[replace,target]=useState('');
  const [sound,listen]=useState(false),[allow,shorten]=useState(false);
  const asset=assets.find(v=>v.id===id&&v.kind==='video');
  const view=asset&&takeRange(s,asset,mark);
  const prior=h.decisions.filter(d=>d.shot===s.id);
  const accepted=[...latestReviews(prior).values()].filter(d=>d.status==='selected').length;
  const price=shotPrice(w.store,s.id);
  const selected=takes.find(t=>t.assetId===id);
  const trial=h.trials.find(t=>t.shot===s.id);
  const select=(id?:string,inPoint=0)=>{
    pick(id);edit('');review([]);trim(inPoint);target('');shorten(false);listen(false);
  };
  const replacements=view?pictureCuts(q).filter(c=>c.from===view.from&&c.to===view.from+view.frames&&
    h.decisions.some(d=>d.id===c.clip.hybridDecisionId&&d.assetId===c.clip.assetId)):[];
  const decide=(status:TakeDecision['status'])=>void w.act(async()=>{
    const d=makeDecision(s,asset,w.store,{status,note,checks,sourceIn:mark,trialId:trial?.id});
    if(status==='rejected'){
      await w.update(prev=>({...prev,decisions:[d,...prev.decisions]}));
    }else{
      await w.editStudio(prev=>placeDecision(prev,d,asset,{sound,allowShort:allow,replaceId:replace||undefined}).studio);
    }
    select();
  },status==='selected'?ui('Picture placed. The audio timeline is unchanged.'):ui('Review saved. The edit is unchanged.'));
  return <>
    <div className="hy-row"><h2>{editionLabel(s)}</h2>
      <button type="button" className="hy-btn" onClick={()=>w.go('performance',s.id)}><Clapperboard size={15}/>{ui('Open setup')}</button>
    </div>
    <div className="hy-switcher">
      {s.source&&<button type="button" data-testid="hy-original" aria-pressed={id===s.source.assetId}
        onClick={()=>select(s.source.assetId)}>{ui('Live action')}</button>}
      {takes.map((t,i)=><button type="button" key={t.job.requestId+t.assetId} aria-pressed={id===t.assetId}
        onClick={()=>select(t.assetId)}>{origin(s.intent==='ai'?'ai':'converted')} {takes.length-i} · {cost(t.job.actualCredits??t.snapshot.estimatedCredits)}</button>)}
    </div>
    <PickFile w={w} id={id} kind="video" label={s.intent==='ai'?ui('AI take from Library'):ui('Source or converted take from Library')}
      set={select} test="hy-story-file" show={false}/>
    {view&&<>
      <div className="hy-row"><span className="hy-tag">{origin(view.live?'live':s.intent==='ai'?'ai':'converted')} · {view.from}–{view.from+view.frames}f</span>
        <p className="hy-wide">{view.live?ui('Source take'):selected?selected.snapshot.modelId:ui('Supplied file · no linked generation for this shot')}</p>
        {!view.live&&<NumberField label={ui('Source In (s)')} value={mark} step={0.001}
          max={Math.max(0,(asset.metadata.duration??0)-1/q.fps)} test="hy-story-in" change={v=>{trim(v);shorten(false);target('');}}/>}
      </div>
      {s.task==='extend'&&!view.live&&<p className="hy-warn">{ui('Place after the source. Set In to skip any repeated footage.')}</p>}
      {view.frames>0?<TakePlayer key={asset.id} w={w} s={s} asset={asset} sourceIn={mark} visible={visible}/>:
        <p className="hy-warn">{ui('Missing media')}</p>}
      <div>
        <h3>{ui('What did you verify?')}</h3>
        <p>{ui('Select the checks you passed. Note any problem below.')}</p>
      </div>
      <div className="hy-switcher">{criteria.map((k,i)=><button key={k} type="button" data-testid={'hy-check-'+i}
        aria-pressed={checks.includes(k)} onClick={()=>review(checks.includes(k)?checks.filter(v=>v!==k):[...checks,k])}>{ui(k)}</button>)}</div>
      <label>{ui('Review notes')}<textarea value={note} data-testid="hy-review-note" maxLength={3000} rows={2} onChange={e=>edit(e.target.value)}/></label>
      {view.short&&<Switch label={ui('Use only the available {0} of {1} frames. Leave the remaining time untouched.',view.frames,view.wanted)}
        value={allow} disabled={view.live||!view.frames} change={shorten}/>}
      {!!replacements.length&&<label>{ui('Destination')}<select data-testid="hy-replace" value={replace} onChange={e=>target(e.target.value)}>
        <option value="">{ui('Free track · keep all cuts')}</option>
        {replacements.map(c=><option key={c.clip.id} value={c.clip.id}>{ui('Replace picture')} · {c.track} · {assets.find(a=>a.id===c.clip.assetId)?.name}</option>)}
      </select></label>}
      <Switch label={ui('Include this take’s sound in the edit')} value={sound} change={listen}/>
      {sound&&q.audio.length>0&&<p className="hy-warn">{ui('This sound will mix with the existing tracks. Check for duplicate audio.')}</p>}
      <div className="hy-row">
        <button type="button" className="hy-btn" data-testid="hy-reject" onClick={()=>decide('rejected')}><X size={16}/>{ui('Reject and keep notes')}</button>
        <button type="button" className="hy-btn main" data-testid="hy-place" disabled={!view.frames||view.short&&!allow||s.fps!==q.fps}
          onClick={()=>decide('selected')}><Check size={17}/>{replace?ui('Replace picture'):ui('Select and place in Editing')}</button>
      </div>
    </>}
    {price.total>0&&<section className="hy-plan">
      <h3>{ui('All attempts for this edition')} · {price.total}</h3>
      <p>{ui('Estimated')} · {cost(price.quoted)} · {ui('Reported')} {price.reported}/{price.total} · {price.reported?cost(price.actual):ui('Price not available')}</p>
      {accepted>0&&price.reported===price.total&&<p>{ui('Per selected generated take')} · {cost(price.actual/accepted)}</p>}
      {price.reported!==price.total&&<p>{ui('Some jobs have no reported charge. Actual cost per selected take is unknown.')}</p>}
    </section>}
    {!!prior.length&&<details><summary>{ui('Review history')} · {prior.length}</summary>
      <div className="hy-library">{prior.map(d=>{
        const job=w.store.jobs.find(j=>j.requestId===d.requestId);
        const snap=job&&w.store.snapshots.find(v=>v.snapshotId===job.snapshotId);
        return <button type="button" key={d.id} onClick={()=>select(d.assetId,d.sourceIn)}>
          <span>{d.status==='selected'?ui('Selected'):ui('Rejected')} · {origin(d.source)} · {assets.find(a=>a.id===d.assetId)?.name}
            {snap&&<small>{snap.modelId} · {job.durationMs!=null&&(job.durationMs/1000).toFixed(1)+'s · '}{cost(job.actualCredits)}</small>}
            <small>{d.checks.map(v=>ui(v)).join(' · ')}</small><small>{d.note}</small>
          </span>
        </button>;
      })}</div>
    </details>}
  </>;
}

export function StoryPanel({w,selected,visible}:{w:Work;selected?:string;visible:boolean}){
  const {q,h,sequenceId}=w;
  const shots=h.shots.filter(s=>s.sequenceId===sequenceId);
  const [id,pick]=useState(selected);
  useEffect(()=>{if(selected)pick(selected);},[selected]);
  const shot=shots.find(s=>s.id===id)??shots[0];
  const cuts=pictureCuts(q).filter(c=>c.clip.hybridDecisionId);
  const outcomes=React.useMemo(()=>modelOutcomes(h,w.store,sequenceId),[h,w.store,sequenceId]);
  return <div className="hy-layout hy-story">
    <aside>
      <h2><Scissors size={19}/>{ui('Selects and edit')}</h2>
      {shot&&<label>{ui('Shot editions')}<select data-testid="hy-story-shot" value={shot.id} onChange={e=>pick(e.target.value)}>
        {shots.map(s=><option key={s.id} value={s.id}>{editionLabel(s)} · {s.range[0]}f</option>)}
      </select></label>}
      {shot&&<p>{intentLabel(shot.intent)} · {taskName(shot.task)} · {shot.range[0]}–{shot.range[1]}f</p>}
      <h3>{ui('Cuts in this sequence')} · {cuts.length}</h3>
      <div className="hy-library">{cuts.map(c=>{
        const d=h.decisions.find(d=>d.id===c.clip.hybridDecisionId);
        const owner=h.shots.find(s=>s.id===d?.shot);
        return <button type="button" key={c.clip.id} data-testid="hy-cut" onClick={()=>w.openEdit(c.clip.id,c.from)}>
          <span>{c.track} · {c.from}–{c.to}f · {owner?editionLabel(owner):ui('Editing')}
            <small>{d&&origin(d.source)} · {w.assets.find(a=>a.id===c.clip.assetId)?.name}</small></span>
        </button>;
      })}</div>
      <p>{ui('Open a cut in Editing to trim, mix and export. The export includes a local record of its sources.')}</p>
      {!!outcomes.length&&<details data-testid="hy-model-results"><summary>{ui('Video results by model')}</summary>
        <p>{ui('All video requests in this sequence, including failed attempts. Only the latest review of each result counts.')}</p>
        {outcomes.map(r=><section key={r.provider+'-'+r.model} className="hy-plan">
          <h3>{getShootingCapability(r.model)?.name??r.model} · {r.provider}</h3>
          <p>{ui('{0} attempts · {1} selected · {2} rejected · {3} failed',r.total,r.selected,r.rejected,r.failed)}</p>
          <p>{ui('Reported')} {r.reported}/{r.total} · {cost(r.reported?r.credits:null)}</p>
          {r.selected>0&&<p>{ui('Per selected generated take')} · {cost(r.costPerSelected)} · {r.secondsPerSelected===null?
            ui('Time not available'):ui('{0}s of processing',+r.secondsPerSelected.toFixed(2))}</p>}
          {r.issues.map(({shot,message},i)=><p className="hy-warn" key={i}>{editionLabel(shots.find(s=>s.id===shot))} · {message}</p>)}
        </section>)}
      </details>}
      <CuePanel w={w} range={shot?.range}/>
    </aside>
    <section>
      {shot?<Review key={shot.id} s={shot} w={w} visible={visible}/>:<>
        <p>{ui('Save a shot in Performance to compare and edit its takes.')}</p>
        <button type="button" className="hy-btn" onClick={()=>w.go('performance')}>{ui('Performance')}</button>
      </>}
    </section>
  </div>;
}
