import React,{useState} from 'react';
import {Check,Clapperboard,RotateCw,UserPlus} from 'lucide-react';
import {ui} from '../../i18n';
import {createLocalId} from '../../lib/localId';
import {addCharacter,characterParts,editionLabel,type CharacterPart,type CharacterBuild,type ArtMedia,stampHybrid} from '../../models/hybridData';
import {buildModels,turnModels,buildBatch,buildPart,canRequest} from '../../models/hybridPlans';
import {getShootingCapability} from '../../models/shootingModels';
import {type Work,PickFile,Thumb,Switch,partName,resultFor,cost} from './shared';

function fresh():CharacterBuild{
  return {...stampHybrid(),series:createLocalId(),name:'',description:'',...buildModels[0],turnModel:turnModels[0]};
}
export function CharacterPanel({w}:{w:Work}){
  const {h,q,assets,store}=w;
  const [draft,set]=useState<CharacterBuild>(()=>h.builds[0]??fresh());
  const [manual,setManual]=useState<ArtMedia>({});
  const [outfit,saveOutfit]=useState(true);
  const [view,show]=useState<CharacterPart>('base');
  const [sourceMode,mode]=useState<'photo'|'text'>(!draft.baseId&&draft.description?'text':'photo');
  const b=h.builds.find(v=>v.id===draft.id)??draft;
  const locked=h.builds.some(v=>v.id===b.id);
  const results=characterParts.map(part=>({part,...resultFor(store,b.id,'build',part)}));
  const selected=h.art.find(a=>a.buildId===b.id&&a.kind==='character');
  const files:ArtMedia={};
  for(const row of results){
    const renewed=row.id&&row.snapshot.createdAt>(selected?.createdAt??'');
    const id=Object.hasOwn(manual,row.part)?manual[row.part]:
      (row.part==='base'?b.baseId:undefined)||(renewed?row.id:selected?.files[row.part]??row.id);
    if(id)files[row.part]=id;
  }
  const active=assets.find(a=>a.id===files[view]);
  const pending=results.some(v=>['unknown','submitting','pending'].includes(v.job?.status));
  const label=b.name.trim()||assets.find(a=>a.id===files.base)?.name.replace(/\.[^.]+$/,'').trim().slice(0,160)||
    ui('Character')+' '+(h.builds.length+1);
  const valid=!!(files.base||sourceMode==='text'&&b.description.trim());
  const batch=buildBatch(b,assets,w.sequenceId,q.fps,files.base);
  const estimate=batch.every(p=>p.plan.costEstimate.credits!==null)?batch.reduce((n,p)=>n+p.plan.costEstimate.credits,0):null;
  const setFile=(part:CharacterPart,id?:string)=>{
    if(part==='base'&&!locked){set({...draft,baseId:id});return;}
    setManual({...manual,[part]:id});
  };
  const open=(build:CharacterBuild)=>{
    set(build);show('base');mode(!build.baseId&&build.description?'text':'photo');
    setManual({});
  };
  const request=(only?:CharacterPart)=>{
    if(!valid||pending)return;
    const copy={...b,name:label,description:b.description.trim()};
    const jobs=buildBatch(copy,assets,w.sequenceId,q.fps,files.base,only?[only]:undefined);
    w.request({jobs,send:async()=>{
      if(!locked)await w.update(state=>({...state,builds:[copy,...state.builds]}));
      const parts=jobs.map(p=>p.ticket.kind==='build'?p.ticket.part:'base');
      setManual(prev=>Object.fromEntries(Object.entries(prev).filter(([key])=>!parts.includes(key as CharacterPart))));
      let base=assets.find(a=>a.id===files.base);
      for(const [i,job] of jobs.entries()){
        const part=parts[i];
        const live=part==='base'?job:buildPart(copy,part,base?.id,base?[base,...assets]:assets,w.sequenceId,q.fps);
        if(!canRequest(live)||live.plan.costEstimate.credits!==job.plan.costEstimate.credits||
            live.plan.capability.logicalId!==job.plan.capability.logicalId)
          throw Error('The new source changed the request. Review the remaining parts.');
        const rid=await w.submit(live);
        if(part==='base'&&i<jobs.length-1)base=await w.waitImage(rid);
      }
      show(only??'face');
    }});
  };
  const approve=()=>void w.act(async()=>{
    if(!valid||!files.base)throw Error('Choose a full-body image first.');
    const generated=results.filter(v=>v.id&&v.id===files[v.part]).map(v=>v.part);
    await w.update(state=>{
      const saved=locked?state:{...state,builds:[{...b,name:label},...state.builds]};
      return addCharacter(saved,{name:label,note:b.description,files,generated,buildId:b.id},b.series,outfit);
    });
  },ui('Character edition approved. Earlier editions are kept.'));
  return <div className="hy-layout">
    <aside>
      <div className="hy-row"><h2>{ui('Character Studio')}</h2>
        <button type="button" className="hy-btn" onClick={()=>open(fresh())} data-testid="hy-new-character"><UserPlus size={16}/>{ui('New')}</button></div>
      {!!h.builds.length&&<label>{ui('Build history')}<select value={locked?b.id:''} data-testid="hy-build-history" onChange={e=>open(h.builds.find(a=>a.id===e.target.value)??fresh())}>
        <option value="">{ui('New character')}</option>
        {h.builds.map((v,i)=><option value={v.id} key={v.id}>{h.builds.length-i} · {v.name}</option>)}
      </select></label>}
      <label>{ui('Character name')}<input data-testid="hy-character-name" maxLength={160} placeholder={label} readOnly={locked} value={b.name} onChange={e=>set({...b,name:e.target.value})}/></label>
      {!locked&&<div className="hy-switcher">
        <button type="button" aria-pressed={sourceMode==='photo'} onClick={()=>mode('photo')}>{ui('From a photo')}</button>
        <button type="button" data-testid="hy-character-text" aria-pressed={sourceMode==='text'} onClick={()=>{set({...b,baseId:undefined});mode('text');}}>{ui('From text')}</button>
      </div>}
      {sourceMode==='photo'&&!locked&&<PickFile w={w} label={ui('One full-body image')} id={files.base} set={id=>setFile('base',id)} test="hy-base" show={false}/>}
      <label>{sourceMode==='text'?ui('Describe the character'):ui('Details to preserve')}
        <textarea data-testid="hy-character-note" rows={3} readOnly={locked} value={b.description} maxLength={2000} onChange={e=>set({...b,description:e.target.value})}/>
      </label>
      {!locked?<details>
        <summary>{ui('Build models')}</summary>
        <label>{ui('Reference sheets')}<select data-testid="hy-character-provider" value={b.imageModel} onChange={e=>{
          const {imageModel,textModel}=buildModels.find(v=>v.imageModel===e.target.value);set({...b,imageModel,textModel});
        }}>
          {buildModels.map(m=><option key={m.imageModel} value={m.imageModel}>{m.label}</option>)}
        </select></label>
        <label>{ui('360° turntable')}<select value={b.turnModel} onChange={e=>set({...b,turnModel:e.target.value})}>
          {turnModels.map(id=><option key={id} value={id}>{getShootingCapability(id).name}</option>)}
        </select></label>
      </details>:<button type="button" className="hy-btn" onClick={()=>open({...b,...stampHybrid(),baseId:files.base})}>
        {ui('New edition from this source')}</button>}
      {!locked&&<><p>{ui('One build prepares the face, body, wardrobe and turntable. Review the cost before sending.')}</p>
        <button type="button" className="hy-btn main" data-testid="hy-build" disabled={!valid} onClick={()=>request()}>
          <Clapperboard size={17}/>{ui('Build character')} · {cost(estimate)}</button></>}
      <p>{ui('You can also supply any of the views yourself and approve without generating.')}</p>
    </aside>
    <section>
      <div className="hy-row"><h2>{valid?label:ui('Character references')}</h2>
        {selected&&<span className="hy-tag">{editionLabel(selected)}</span>}</div>
      <div className="hy-canvas">
        <Thumb asset={active} large caption={view==='base'?ui('Choose an image with the head and shoes visible.'):partName(view)}/>
      </div>
      <div className="hy-tiles">
        {results.map(r=>{
          const a=assets.find(v=>v.id===files[r.part]);
          const waiting=['pending','submitting'].includes(r.job?.status);
          return <button type="button" key={r.part} data-testid={'hy-view-'+r.part} aria-pressed={view===r.part} onClick={()=>show(r.part)}>
            {r.part==='turn'?<RotateCw size={23}/>:<Thumb asset={a}/>}
            <span>{partName(r.part)}</span>
            <small>{waiting?ui('Generating…'):r.job?.status==='failed'?ui('Failed'):a?ui('Ready'):r.job?.status==='unknown'?ui('Check Activity'):ui('Empty')}</small>
          </button>;
        })}
      </div>
      <div className="hy-row">
        {view!=='base'&&<PickFile w={w} label={ui('Supply or replace this view')} test={'hy-file-'+view} id={files[view]}
          set={id=>setFile(view,id)} show={false} kind={view==='turn'?'video':'image'}/>}
        {locked&&(view!=='base'||!b.baseId)&&<button type="button" className="hy-btn" data-testid="hy-rebuild" disabled={pending||view!=='base'&&!files.base} onClick={()=>request(view)}>
          <RotateCw size={16}/>{ui('Build this view only')}</button>}
      </div>
      {results.find(r=>r.part===view)?.job?.errorMessage&&<p className="hy-error">{results.find(r=>r.part===view).job.errorMessage}</p>}
      <p className="hy-warn">{ui('AI infers unseen angles. Check the face, hands, back and garment seams before approval.')}</p>
      <div className="hy-row">{files.outfit&&<Switch label={ui('Save wardrobe separately')} value={outfit} change={saveOutfit}/>}
        <button type="button" className="hy-btn main" data-testid="hy-approve-character" onClick={approve}
          disabled={!valid||!files.base||pending}><Check size={17}/>{ui('Approve selected views')}</button></div>
    </section>
  </div>;
}
