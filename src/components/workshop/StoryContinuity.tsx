import React, {useState} from 'react';
import { Check, LockKeyhole } from 'lucide-react';
import { ui, uiDate } from '../../i18n';
import type { ProductionAsset, ProductionShot, ProductionStudio } from '../../models/assets';
import { designApprovals, shotDesigns, withdrawn, type WorkshopUse, type DesignItem, type DesignApproval, type DesignVersion } from '../../models/workshopDesign';
import { pinSelection, putBoard, reviewImpact, setDecision, setRelation, type Dependency, type SceneBoard, type StoryPatch } from '../../models/storyBoard';
import { frameToAudioSample } from '../../models/timebase';
import { ToggleSwitch } from '../../ui/ToggleSwitch';
import { roleLabel, versionLabel } from './designLabels';
import { localImage } from './designRender';

const reasonLabel=(reason:Dependency)=>({
  appearance:ui('Pattern in view'), position:ui('Position'), eyeline:ui('Eyeline'), unknown:ui('Needs checking'),
})[reason];
export function StoryContinuity({s,b,shot,assets,apply,openDesign}:{
  s:ProductionStudio; b:SceneBoard; shot:ProductionShot; assets:ProductionAsset[];
  apply:(p:StoryPatch)=>void; openDesign:()=>void;
}) {
  const [choice,select]=useState(''), [scope,choose]=useState('shot');
  const [targets,setTargets]=useState<string[]>([shot.id]);
  const [change,preview]=useState<'appearance'|'position'>('appearance');
  const [confirm,ask]=useState(false);
  const [range,setRange]=useState<number[]>();
  const pins=shotDesigns(s,shot);
  const approvals=designApprovals(s.development);
  const label=(ref:{item:DesignItem;approval:DesignApproval;version:DesignVersion})=>
    [ref.item.name,roleLabel(ref.approval.role),versionLabel(ref.version)].join(' · ');
  const all=Array.from(approvals.values());
  const ref=approvals.get(choice)??pins[0]??all[0];
  const list=s.shots.filter(p=>p.sceneId===b.sceneId);
  const checked=list.filter(p=>targets.includes(p.id)&&!p.lockDesigns);
  const beat=b.beats.find(c=>c.id===scope);
  const approvalId=ref?.approval.id, itemId=ref?.item.id;
  const relation=b.links.find(r=>r.shotId===shot.id&&r.itemId===itemId);
  const impact=ref?reviewImpact(s,itemId,change,approvalId):[];
  const pinned=s.shots.filter(p=>p.workshopUses?.some(u=>u.approvalId===approvalId));
  const inactive=withdrawn(s,approvalId);
  const same=impact.filter(r=>r.pinned&&r.pinned.approval.id!==approvalId&&r.shot.sceneId===b.sceneId&&!r.locked);
  const current=pins.find(p=>p.item.id===itemId&&p.approval.role===ref.approval.role);
  const mixed=impact.some(r=>r.pinned&&r.pinned.approval.id!==approvalId&&!checked.includes(r.shot));
  const inUse=s.storyboard?.decisions.filter(e=>e.approvalId===approvalId)??[];
  function selectScope(id:string) {
    choose(id);setRange(undefined);
    setTargets(id==='scene'?list.map(p=>p.id):id==='shot'?[shot.id]:b.beats.find(c=>c.id===id)?.shotIds??[]);
  }
  function pin() {
    const source:WorkshopUse['scope']=beat?{kind:'beat',id:beat.id,from:beat.from,to:beat.to}:
      {kind:scope==='scene'?'scene':'shot'};
    if(range){source.from=frameToAudioSample(range[0],b.fps);source.to=frameToAudioSample(range[1],b.fps);}
    apply(pinSelection(s,b,approvalId,checked.map(p=>p.id),source));
    setTargets([]);ask(false);
  }
  const picture=(id:string)=>{
    const a=assets.find(a=>a.id===id);
    return a&&localImage(a)?<img alt={a.name} src={a.url}/>:<span>{ui('Missing')}</span>;
  };
  return <>
    <div className="dw-heading"><h3>{ui('Shot designs')}</h3>
      <ToggleSwitch label={ui('Lock shot designs')} checked={!!shot.lockDesigns}
        onChange={lockDesigns=>apply({shots:s.shots.map(p=>p.id===shot.id?{...p,lockDesigns}:p)})}/></div>
    <p className="dw-help">{shot.lockDesigns?ui('Designs locked'):ui('Lock to keep the current versions.')}</p>
    {pins.map((p,i)=>{
      const scope=shot.workshopUses[i].scope;
      return <button type="button" className="sb-pin" key={p.approval.id} aria-pressed={approvalId===p.approval.id}
        onClick={()=>{select(p.approval.id);ask(false);}}>
        {picture(p.approval.assetId)}<span>{label(p)}
          <small>{withdrawn(s,p.approval.id)?ui('Withdrawn'):p.send?ui('Send as a reference'):ui('Local guide')}
            {scope?.kind==='scene'&&' · '+ui('Scene')}{scope?.kind==='beat'&&' · '+ui('Beat')}
            {scope?.to!=null&&' · '+ui('{0}–{1} s',scope.from/48000,scope.to/48000)}</small></span>
      </button>;
    })}
    {!ref?<><p>{ui('Approve a role in Draft & Sketch to link it here.')}</p>
      <button type="button" onClick={openDesign}>{ui('Draft & Sketch')}</button></>:<>
      <label>{ui('Compare approved versions')}
        <select data-testid="design-compare" value={approvalId} onChange={e=>{select(e.target.value);ask(false);selectScope('shot');}}>
          {all.map(r=><option key={r.approval.id} value={r.approval.id}>{label(r)}{withdrawn(s,r.approval.id)?' · '+ui('Withdrawn'):''}</option>)}
        </select></label>
      <div className="sb-pair">
        {current&&current.approval.id!==approvalId&&<div>{picture(current.approval.assetId)}{ui('Current')} · {versionLabel(current.version)}</div>}
        <div>{picture(ref.approval.assetId)}{inactive?ui('Withdrawn'):ui('Preview')} · {versionLabel(ref.version)}</div>
      </div>
      <label>{ui('Why this shot depends on {0}',ref.item.name)}
        <select data-testid="shot-dependency" value={relation?.reason??''} onChange={e=>apply({storyboard:putBoard(s,setRelation(b,shot.id,itemId,e.target.value as Dependency||undefined))})}>
          <option value="">{ui('Use linked designs only')}</option>
          {(['appearance','eyeline','position','unknown'] as const).map(r=><option key={r} value={r}>{reasonLabel(r)}</option>)}
        </select>
      </label>
      <h4>{ui('Review continuity')}</h4>
      <div className="dw-row sb-flex">{(['appearance','position'] as const).map(k=>
        <button type="button" data-impact={k} aria-pressed={change===k} key={k} onClick={()=>preview(k)}>{k==='appearance'?ui('Change pattern'):ui('Move object')}</button>)}</div>
      <div data-testid="impact-list" className="sb-issues">
        {impact.map(r=><div key={r.shot.id} data-dependency={r.reason} className={r.reason==='unknown'||r.locked?'sb-warn':''}>
          {r.locked&&<LockKeyhole size={14}/>} {r.shot.sceneId!==b.sceneId&&s.scenes.find(c=>c.id===r.shot.sceneId)?.title+' / '}{r.shot.title} · {reasonLabel(r.reason)}
          {r.pinned&&' · '+versionLabel(r.pinned.version)}{r.locked&&' · '+ui('Locked')}</div>)}
        {!impact.length&&<p>{ui('No recorded links. Check for unmarked shots.')}</p>}
      </div>
      {change==='position'&&<p className="dw-help">{ui('Check blocking and eyelines in Camera Lab. No pictures will be replaced.')}</p>}
      {!inactive&&change==='appearance'&&<>
        <label>{ui('Apply to')}<select value={scope} onChange={e=>selectScope(e.target.value)}>
          <option value="shot">{ui('Selected shots')}</option><option value="scene">{ui('This scene')}</option>
          {b.beats.map(c=><option key={c.id} value={c.id}>{ui('Beat')} · {c.title}</option>)}
        </select></label>
        <div className="sb-grid">
          {list.map(p=><button type="button" key={p.id} data-board-target={p.id} aria-pressed={targets.includes(p.id)&&!p.lockDesigns}
            disabled={p.lockDesigns} onClick={()=>{choose('shot');setTargets(targets.includes(p.id)?targets.filter(id=>id!==p.id):[...targets,p.id]);}}>
            {p.lockDesigns?<LockKeyhole size={14}/>:targets.includes(p.id)&&<Check size={14}/>}{p.title}</button>)}
        </div>
        <div className="dw-row sb-flex">
          {!!same.length&&<button type="button" onClick={()=>{choose('shot');setTargets(same.map(p=>p.shot.id));}}>{ui('Select linked shots')}</button>}
          <button type="button" className="dw-quiet" onClick={()=>{choose('shot');setTargets([]);}}>{ui('Clear selection')}</button>
        </div>
        <details><summary>{ui('Limit to a frame range')}</summary>
          {range?<div className="dw-row">
            {range.map((n,i)=><input key={i} type="number" aria-label={i?ui('End frame'):ui('Start frame')} min={i} max={999999}
              value={n} onChange={e=>setRange(range.map((v,j)=>i===j?Math.max(i,Math.round(+e.target.value)):v))}/>)}
            <button type="button" onClick={()=>setRange(undefined)}>{ui('Clear')}</button>
          </div>:<button type="button" onClick={()=>setRange([0,b.cuts[b.active].reduce((n,p)=>n+p.frames,0)])}>{ui('Set range')}</button>}
        </details>
        {mixed&&checked.length>0&&<p className="dw-warning">{ui('Other shots will keep a different version.')}</p>}
        <p className="dw-help">{ui('A replacement starts with sending off. The cut and sound stay in place.')}</p>
        <button type="button" className="dw-primary" data-testid="apply-design" disabled={!checked.length||!!range&&range[0]>=range[1]} onClick={pin}>{ui('Link to {0} shots',checked.length)}</button>
      </>}
      <details><summary>{ui('Approval history')} · {pinned.length}</summary>
        <p>{pinned.map(p=>p.title).join(' · ')||ui('No linked shots')}</p>
        <p>{ui('Approved')} · {uiDate(ref.approval.approvedAt,true)}</p>
        {inUse.map((d,i)=><p key={i}>{d.withdrawn?ui('Withdrawn'):ui('Restored')} · {uiDate(d.at,true)}</p>)}
        {confirm&&<p className="dw-warning">{inactive?ui('Allow this design to be linked again?'):ui('Existing guides stay visible. New links and sending will stop.')}</p>}
        <button type="button" data-testid="withdraw-design" onClick={()=>{
          if(!confirm){ask(true);return;}
          apply(setDecision(s,approvalId,!inactive));ask(false);
        }}>{confirm?ui('Confirm'):inactive?ui('Review and restore'):ui('Withdraw approval')}</button>
        {confirm&&<button type="button" onClick={()=>ask(false)}>{ui('Cancel')}</button>}
      </details>
    </>}
  </>;
}
