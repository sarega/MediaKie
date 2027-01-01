import React,{useState} from 'react';
import {Check,Plus} from 'lucide-react';
import {ui} from '../../i18n';
import {addLook,affectedLooks,editionLabel,latestEditions,lookFields,lookKey,resolveLook,scopes,
  type LookField,type LookScope,type LookEdition,type LookSelection,type LookTarget} from '../../models/hybridData';
import {type Work,NumberField,Switch} from './shared';
import {Pictures} from './ArtPanel';

const label=(field:LookField)=>({palette:ui('Palette'),lighting:ui('Lighting'),materials:ui('Materials'),
  atmosphere:ui('Atmosphere'),lens:ui('Lens'),direction:ui('Art direction')})[field];
const scopeName=(kind:LookScope['kind'])=>({project:ui('Project'),sequence:ui('Sequence'),scene:ui('Scene'),
  shot:ui('Shot'),range:ui('Frame range')})[kind];
export function ScopeIds({w,scene,shot,change,onlyScene=false}:{w:Work;scene?:string;shot?:string;onlyScene?:boolean;
  change:(scene?:string,shot?:string)=>void}){
  const scenes=w.studio.scenes,shots=w.studio.shots;
  const prefix=React.useId();
  return <div className="hy-inline">
    <label className="hy-wide">{ui('Scene ID')}<input list={prefix+'-scenes'} data-testid="hy-scene-id" value={scene??''} maxLength={120}
      onChange={e=>change(e.target.value||undefined,shot)}/></label>
    <datalist id={prefix+'-scenes'}>{scenes.map(s=><option key={s.id} value={s.id}>{s.title}</option>)}</datalist>
    {!onlyScene&&<><label className="hy-wide">{ui('Shot ID')}<input list={prefix+'-shots'} data-testid="hy-shot-id" value={shot??''} maxLength={120}
      onChange={e=>{const id=e.target.value;change(shots.find(s=>s.id===id)?.sceneId||scene,id||undefined);}}/></label>
      <datalist id={prefix+'-shots'}>{shots.map(s=><option key={s.id} value={s.id}>{s.title}</option>)}</datalist></>}
  </div>;
}
export function LookSummary({look,looks}:{look:LookSelection;looks:LookEdition[]}){
  return <div className="hy-look-summary" data-testid="hy-resolved-look">
    {([...lookFields,'images'] as const).map(k=>{
      const src=looks.find(l=>l.id===look.origins[k]);if(!src)return null;
      const value=k==='images'?look.images.length:look.values[k];
      return <div key={k}><span>{k==='images'?ui('Images'):label(k)}</span><b>{value}</b><small>{editionLabel(src)} · {scopeName(src.scope.kind)}</small></div>;
    })}
    {!look.ids.length&&<p>{ui('No art direction at this frame.')}</p>}
  </div>;
}
export function LookPanel({w}:{w:Work}){
  const {h,q,sequenceId}=w;
  const playhead=Math.round(q.fps*w.time);
  const [kind,setKind]=useState<LookScope['kind']>('project');
  const [name,rename]=useState('');
  const [values,setValues]=useState<LookEdition['values']>({});
  const [scene,sceneId]=useState(''),[shot,shotId]=useState('');
  const [start,setStart]=useState(playhead),[end,setEnd]=useState(playhead+Math.round(5*q.fps));
  const [loaded,load]=useState<LookEdition>();
  const [images,setImages]=useState<string[]>([]),[override,setOverride]=useState(false);
  const [color,pickColor]=useState('#97c1b9');
  const change=(a?:string,b?:string)=>{sceneId(a??'');shotId(b??'');};
  const boards=latestEditions(h.looks).filter(v=>v.scope.kind==='project'||v.scope.sequenceId===sequenceId);
  const savedShots=latestEditions(h.shots.filter(s=>s.sequenceId===sequenceId));
  const namedShots=[...new Map([...savedShots.map(s=>({id:s.shotId||s.series,scene:s.sceneId,name:s.name})),
    ...w.studio.shots.map(s=>({id:s.id,scene:s.sceneId,name:s.title}))].map(s=>[s.id,s])).values()];
  const scope:LookScope=kind==='project'?{kind}:kind==='sequence'?{kind,sequenceId}:kind==='scene'?{kind,sequenceId,sceneId:scene.trim()}:
    kind==='shot'?{kind,sequenceId,shotId:shot.trim()}:{kind,sequenceId,range:[start,end],fps:q.fps};
  const existing=boards.find(v=>lookKey(v.scope)===lookKey(scope));
  const active=loaded?.series===existing?.series?loaded:existing;
  const versions=existing?h.looks.filter(l=>l.series===existing.series):[];
  const valid=!!name.trim()&&(kind!=='scene'||!!scope.sceneId)&&(kind!=='shot'||!!scope.shotId)&&(kind!=='range'||end>start);
  const source={name:name.trim(),scope,values,images:override||images.length?images:undefined};
  const unchanged=existing&&existing.name===source.name&&JSON.stringify(existing.values)===JSON.stringify(values)&&
    JSON.stringify(existing.images)===JSON.stringify(source.images);
  const next=valid&&!unchanged?addLook(h,source):h;
  const named=kind==='shot'&&namedShots.find(v=>v.id===shot);
  const at=named&&savedShots.find(s=>(s.shotId||s.series)===named.id);
  const target:LookTarget={sequenceId,fps:q.fps,range:[start,end],sceneId:scene,shotId:shot};
  const effective=resolveLook(next.looks,at||{...target,shotId:kind==='shot'?shot:undefined,sceneId:kind==='shot'||kind==='scene'?scene:undefined});
  const targets=[...latestEditions(h.shots),...w.studio.shots.map(v=>({...target,shotId:v.id,sceneId:v.sceneId,name:v.title}))];
  const impact=affectedLooks(h,next,targets);
  const open=(v?:LookEdition)=>{
    load(v);rename(v?.name??'');setValues(v?.values??{});setKind(v?.scope.kind??'project');
    change(v?.scope.sceneId,v?.scope.shotId);
    const r=v?.scope.range;
    setStart(r?Math.round(r[0]*q.fps/v.scope.fps):playhead);
    setEnd(r?Math.round(r[1]*q.fps/v.scope.fps):playhead+Math.round(5*q.fps));
    setOverride(!!v?.images);setImages(v?.images??[]);
  };
  return <div className="hy-layout">
    <aside>
      <div className="hy-row"><h2>{ui('Moodboard')}</h2>
        <button className="hy-btn" data-testid="hy-look-new" type="button" onClick={()=>open()}><Plus size={16}/>{ui('New')}</button></div>
      <p>{ui('Set the project look first. A narrower scope changes only the fields you fill in.')}</p>
      <div className="hy-library">{boards.map(b=><button key={b.id} type="button" data-testid="hy-look-entry" aria-pressed={b.id===existing?.id}
        onClick={()=>open(b)}><span>{editionLabel(b)}<small>{scopeName(b.scope.kind)} · {b.scope.range?.join('–')||b.scope.shotId||b.scope.sceneId||b.values.lighting||b.values.palette}</small></span></button>)}</div>
      <h3>{ui('Effective look and sources')}</h3>
      <LookSummary look={effective} looks={next.looks}/>
      <h3>{ui('Shots affected on next use')} · {impact.length}</h3>
      {impact.map((t,i)=><p key={i}>{t.name}</p>)}
      <p>{ui('Saved takes retain their original editions.')}</p>
    </aside>
    <section>
      <div className="hy-row"><h2>{ui('Art direction')}</h2>
        {versions.length>0&&<label>{ui('Review edition')}<select data-testid="hy-look-history" value={active?.id??existing?.id}
          onChange={e=>open(versions.find(v=>v.id===e.target.value))}>
          {versions.map(v=><option key={v.id} value={v.id}>{editionLabel(v)}</option>)}
        </select></label>}
      </div>
      <div className="hy-inline"><label className="hy-wide">{ui('Board name')}<input data-testid="hy-look-name" maxLength={160} value={name} onChange={e=>rename(e.target.value)}/></label>
        <label>{ui('Applies to')}<select data-testid="hy-look-scope" value={kind} onChange={e=>setKind(e.target.value as LookScope['kind'])}>
          {scopes.map(s=><option key={s} value={s}>{scopeName(s)}</option>)}</select></label>
      </div>
      {kind==='scene'&&<ScopeIds w={w} scene={scene} change={change} onlyScene/>}
      {kind==='shot'&&<>
        {!!namedShots.length&&<label>{ui('Choose a saved shot')}
          <select value={named?.id??''} data-testid="hy-look-shot" onChange={e=>{
            const v=namedShots.find(s=>s.id===e.target.value);
            change(v?.scene,v?.id);
          }}>
            <option value="">{ui('Select')}</option>
            {namedShots.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
          </select></label>}
        <details open={!namedShots.length}><summary>{ui('Scene and shot IDs')}</summary>
          <ScopeIds w={w} scene={scene} shot={shot} change={change}/>
        </details>
      </>}
      {kind==='range'&&<div className="hy-inline">
        <NumberField label={ui('In (frames)')} test="hy-look-in" value={start} max={Math.floor(q.fps*14400)} change={setStart}/>
        <NumberField label={ui('Out (frames)')} test="hy-look-out" min={start+1} value={end} max={Math.floor(q.fps*14400)} change={setEnd}/>
      </div>}
      <Pictures w={w} ids={images} set={ids=>{setImages(ids);setOverride(true);}} test="hy-look-image" label={ui('Visual references')}/>
      {!images.length&&kind!=='project'&&<Switch label={ui('Clear inherited images')} value={override} change={setOverride}/>}
      <div className="hy-inline">
        <input type="color" value={color} aria-label={ui('Pick color')} onChange={e=>pickColor(e.target.value)}/>
        <button className="hy-btn" data-testid="hy-add-color" type="button" onClick={()=>setValues({...values,palette:[values.palette,color].filter(Boolean).join(' ').slice(0,1000)})}>
          <Plus size={16}/>{ui('Add color')}</button>
        {(values.palette?.match(/#[0-9a-f]{6}/gi)??[]).map((color,i)=><span className="hy-swatch" key={i} style={{background:color}} title={color}/>)}
      </div>
      <div className="hy-grid">
        {lookFields.map(k=><label key={k}>{label(k)}<textarea data-testid={'hy-look-'+k} rows={2} value={values[k]??''} maxLength={1000}
          onChange={e=>setValues({...values,[k]:e.target.value})}/></label>)}
      </div>
      {existing&&<p>{ui('The next edition at this scope replaces its previous settings. Empty fields inherit from the wider scope.')}</p>}
      <button type="button" className="hy-btn main" data-testid="hy-look-save" disabled={!valid||unchanged} onClick={()=>void w.act(async()=>{
        await w.update(state=>addLook(state,source));load(undefined);
      },ui('Moodboard approved.'))}><Check size={16}/>{ui('Approve moodboard')}</button>
    </section>
  </div>;
}
