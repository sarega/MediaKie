import React,{useState} from 'react';
import {Check,Plus,RotateCcw,X} from 'lucide-react';
import {ui} from '../../i18n';
import {addArt,artSources,artKinds,editionLabel,latestEditions,
  type ActorGrants,type ArtKind,type ArtEdition} from '../../models/hybridData';
import {PickFile,Thumb,Switch,type Work} from './shared';

export const artLabel=(k:ArtKind)=>({
  actor:ui('Live actor'),character:ui('Character'),wardrobe:ui('Wardrobe'),prop:ui('Prop'),environment:ui('Environment')
})[k];
export function Pictures({w,ids,set,test,label}:{w:Work;ids:string[];set:(ids:string[])=>void;test:string;label:string}){
  const add=(id:string)=>{if(id&&!ids.includes(id)&&ids.length<12)set([...ids,id]);};
  const designs=artSources(w.studio,w.assets);
  return <>
    <PickFile w={w} test={test} label={label} set={add} show={false}/>
    {!!designs.length&&<label>{ui('Approved Workshop designs')}
      <select value="" data-testid={test+'-design'} onChange={e=>add(e.target.value)}>
        <option value="">{ui('Add an approved design')}</option>
        {designs.map((d,i)=><option key={i} value={d.id} disabled={ids.includes(d.id)}>{d.name}</option>)}
      </select>
    </label>}
    {!!ids.length&&<div className="hy-gallery">
      {ids.map(id=>{
        const a=w.assets.find(v=>v.id===id);
        return <button type="button" key={id} title={a?.name} aria-label={ui('Remove')+' '+a?.name} onClick={()=>set(ids.filter(v=>v!==id))}>
          <Thumb asset={a}/><X size={16}/></button>;
      })}
    </div>}
  </>;
}
const blank=():ActorGrants=>({image:false,voice:false,performance:false});
export function ArtPanel({w}:{w:Work}){
  const [kind,select]=useState<ArtKind>('actor'),[picked,pick]=useState<ArtEdition>();
  const [name,setName]=useState(''),[note,setNote]=useState(''),[pictures,setPics]=useState<string[]>([]);
  const [rights,setRights]=useState<ActorGrants>(blank);
  const list=latestEditions(w.h.art).filter(a=>a.kind===kind);
  const history=w.h.art.filter(a=>picked&&a.series===picked.series);
  const switchTo=(next:ArtKind,a?:ArtEdition)=>{
    select(next);pick(a);setName(a?.name??'');setNote(a?.note??'');
    setRights(a?.grants??blank());
    setPics(a?[a.files.base??a.files.outfit,...(a.angles??[])].filter(Boolean):[]);
  };
  const approve=()=>void w.act(async()=>{
    if(!name.trim()||kind!=='actor'&&!pictures.length)throw Error('Name the entry and choose a source.');
    const [first,...angles]=pictures;
    const files=kind==='character'&&picked?picked.files:!first?{}:kind==='wardrobe'?{outfit:first}:{base:first};
    const generated=(picked?.generated??[]).filter(key=>files[key]===picked.files[key]);
    await w.update(state=>addArt(state,{kind,name:name.trim(),note:note.trim(),files,generated,
      ...(kind==='environment'?{angles}:{}),...(kind==='actor'?{grants:rights}:{}),
      ...(picked?.from?{from:picked.from}:{}),...(picked?.buildId?{buildId:picked.buildId}:{})},picked?.series));
    switchTo(kind);
  },ui('Edition approved. Existing shots still use their saved references.'));
  return <div className="hy-layout">
    <aside>
      <div className="hy-row"><h2>{ui('Cast and sets')}</h2>
        <button type="button" className="hy-btn" data-testid="hy-new-art" onClick={()=>switchTo(kind)}><Plus size={16}/>{ui('New')}</button></div>
      <div className="hy-switcher">
        {(['actor',...artKinds.filter(k=>k!=='actor')] as ArtKind[]).map(k=>
          <button key={k} type="button" data-testid={'hy-art-'+k} aria-pressed={k===kind} onClick={()=>switchTo(k)}>{artLabel(k)}</button>)}
      </div>
      <div className="hy-library">{list.map(a=><button key={a.id} type="button" data-testid="hy-art-entry" onClick={()=>switchTo(kind,a)}
        aria-pressed={a.series===picked?.series}><Thumb asset={w.assets.find(v=>v.id===(a.files.base||a.files.outfit))}/><span>{editionLabel(a)}<small>{a.note}</small></span></button>)}</div>
      {!list.length&&<p>{ui('Approved items appear here and can be reused in other scenes.')}</p>}
    </aside>
    <section>
      <div className="hy-row">
        <h2>{artLabel(kind)}</h2>
        {!!history.length&&<label>{ui('Review edition')}<select data-testid="hy-art-history" value={picked.id}
          onChange={e=>switchTo(kind,history.find(v=>v.id===e.target.value))}>
          {history.map(a=><option value={a.id} key={a.id}>{editionLabel(a)}</option>)}
        </select></label>}
      </div>
      {kind==='character'&&!picked?<button type="button" className="hy-btn main" onClick={()=>w.go('character')}>{ui('Open Character Studio')}</button>:<>
        <label>{ui('Name')}<input data-testid="hy-art-name" maxLength={160} value={name} onChange={e=>setName(e.target.value)}/></label>
        {kind==='environment'?<Pictures w={w} test="hy-art-image" ids={pictures} set={setPics} label={ui('Approved angles · first image is the default')}/>:
        kind==='character'?<div className="hy-gallery">{Object.values(picked.files).map(id=>
          <figure key={id}><Thumb asset={w.assets.find(a=>a.id===id)} large/></figure>)}</div>:
        <PickFile w={w} id={pictures[0]} set={id=>setPics(id?[id]:[])} label={kind==='actor'?ui('Reference photo (optional)'):ui('Reference image')} test="hy-art-image"/>}
        <label>{kind==='actor'?ui('Scope and limits of permission'):kind==='environment'?ui('Story time and set notes'):ui('Continuity notes')}
          <textarea data-testid="hy-art-note" value={note} rows={3} maxLength={2000} onChange={e=>setNote(e.target.value)}/></label>
        {kind==='actor'&&<>
          <p>{ui('Record only permissions the performer has granted. Actor photos and private notes stay in the project.')}</p>
          <div className="hy-rights">
            {(['image','performance','voice'] as const).map(k=><div key={k} data-testid={'hy-rights-'+k}>
              <Switch label={k==='image'?ui('Image use'):k==='voice'?ui('Voice use'):ui('Performance use')}
                value={rights[k]} change={v=>setRights(prev=>({...prev,[k]:v}))}/></div>)}
          </div>
        </>}
        <div className="hy-row">
          <p>{picked?ui('Saving creates a new edition.'):ui('Available across this project after approval.')}</p>
          <button type="button" data-testid="hy-art-save" disabled={!name.trim()||kind!=='actor'&&!pictures.length}
            className="hy-btn main" onClick={approve}>{picked?<RotateCcw size={16}/>:<Check size={16}/>}{ui('Approve edition')}</button>
        </div>
      </>}
    </section>
  </div>;
}
