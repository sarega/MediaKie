import React,{useState} from 'react';
import {ui} from '../../i18n';
import {emptyStudio,type ProductionLibrary} from '../../models/assets';
import type {MotionRevision} from '../../models/motionDocument';
import type {ExplainerRow} from '../../models/explainer';
import {sequenceIdentity} from '../../models/namedSequences';
import {overlayTrackIndex,videoTrackKey} from '../../models/sequence';
import {motionDimensions} from '../../models/motion';
import {motionOutput,motionProfiles,motionShots,replaceableOverlays,type MotionProfile} from '../../models/motionRender';
import {EngineRender,engineRequest} from '../engines/EngineRender';
import {ExplainerSheet} from './ExplainerSheet';

const labels={preview:'MP4 · 15 fps',draft:'MP4 · 24 fps',movie:'MP4',alpha:'ProRes 4444 MOV · α',webm:'VP9 WebM · α'};
export function MotionRenderSheet({projectId,source,row,library,save,close,flush,publish}:{
  projectId:string;source:MotionRevision;row:ExplainerRow;library:ProductionLibrary;
  save:(library:ProductionLibrary)=>void;close:()=>void;flush:()=>Promise<ProductionLibrary>;
  publish:(next:ProductionLibrary,previous:ProductionLibrary)=>void;
}){
  const [profile,setProfile]=useState<MotionProfile>('preview');
  const [busy,lock]=useState(false),[error,warn]=useState('');
  const [clip,setClip]=useState(''),[saved,setSaved]=useState('');
  const [replacing,setReplace]=useState(false);
  const q=(library.studio??emptyStudio()).sequence;
  const size=motionDimensions(q);
  const output=motionOutput(size,row.frames,q.fps,profile);
  const assets=library.assets.filter(a=>a.motionRender?.profile==='alpha'&&a.motionRender.id===source.id&&
    a.motionRender.revision===source.revision&&a.motionRender.digest===source.digest&&a.motionRender.rowId===row.id);
  const shots=motionShots(q,row.frames);
  const intent={profile,id:source.id,revision:source.revision,rowId:row.id};
  const assetId=assets.find(a=>a.id===saved)?.id??assets[0]?.id;
  const overlays=replaceableOverlays(q,library.assets,assetId);
  const edit=replacing&&overlays.length>0;
  const selected=edit?overlays.some(o=>o.id===clip):shots.some(s=>s.clip.id===clip);
  const selectAsset=(id:string)=>{setSaved(id);setClip('');setReplace(false);};
  const apply=async()=>{
    if(busy||!selected||!assetId)return;
    warn('');lock(true);
    try{
      const current=await flush();
      if(current.revision!==library.revision)throw Error('Project changed. Review the source again.');
      const updated=await engineRequest('/api/projects/'+encodeURIComponent(projectId)+'/production/motion-render/apply',{
        projectId,revision:current.revision,assetId,sequenceId:sequenceIdentity(current.studio).id,
        ...(edit?{overlayId:clip}:{clipId:clip})});
      publish(updated,current);
      close();
    }catch(e){warn(e.message);}
    finally{lock(false);}
  };
  return <ExplainerSheet title={ui('Generative Motion · Experimental')} testId="motion-output" close={busy?undefined:close}>
    <div className="mk-engine-form">
      <strong>{source.document.name} · v{source.revision} / {row.title}</strong>
      <label>{ui('Output for this shot')}
        <select data-testid="motion-profile" disabled={busy} value={profile} onChange={e=>setProfile(e.target.value as MotionProfile)}>
          {motionProfiles.map(p=><option key={p} value={p}>{p==='preview'||p==='draft'?ui('Preview'):ui('Full frame rate')} · {labels[p]}</option>)}
        </select>
      </label>
      <small>{output.width} × {output.height} · {output.rate.num}/{output.rate.den} fps · {output.frames===1?ui('1 frame'):ui('{0} frames',output.frames)} · {ui('0 cr')}</small>
      <p>{ui('MP4 includes the picture. Transparent exports contain layers only. Review playback shows both. Audio stays on the timeline.')}</p>
      <EngineRender projectId={projectId} revision={library.revision} name="motion-render" requiredVersion={source.sdk} intent={intent} onBusy={lock}
        onSaved={(next,asset)=>{save(next);if(asset.motionRender.profile==='alpha')selectAsset(asset.id);}}/>
      {!!assets.length&&<fieldset className="mk-engine-form" disabled={busy}>
        <label>{ui('Saved ProRes overlay')}
          <select value={assetId} onChange={e=>selectAsset(e.target.value)}>{assets.map(a=>
            <option key={a.id} value={a.id}>{a.name} · {new Date(a.createdAt).toLocaleString()}</option>)}</select>
        </label>
        {overlays.length>0&&<div className="mk-render-actions">{[false,true].map(replace=>
          <button key={String(replace)} type="button" aria-pressed={replace===edit} className={replace===edit?'mt-apply':''}
            data-testid={replace?'motion-replace':'motion-add'} onClick={()=>{setReplace(replace);setClip('');}}>
            {ui(replace?'Replace overlay':'Add overlay to shot')}
          </button>)}</div>}
        {edit?<label>{ui('Existing overlay from this source')}
          <select data-testid="motion-overlay" value={clip} onChange={e=>setClip(e.target.value)}>
            <option value="">{ui('Select an overlay')}</option>
            {overlays.map(o=><option key={o.id} value={o.id}>{videoTrackKey(overlayTrackIndex(o))} · {o.offset.toFixed(2)}s · {library.assets.find(a=>a.id===o.assetId)?.name}</option>)}
          </select>
          <small>{ui('Keep its timing, track and earlier source. The previous render stays in the Library.')}</small>
        </label>:<label>{ui('Place at the start of a shot')}
          <select data-testid="motion-shot" value={clip} onChange={e=>setClip(e.target.value)}>
            <option value="">{shots.length?ui('Select a shot'):ui('No unlocked shot is long enough.')}</option>
            {shots.map(s=><option key={s.clip.id} value={s.clip.id}>V1 · {s.offset.toFixed(2)}s · {library.assets.find(a=>a.id===s.clip.assetId)?.name}</option>)}
          </select>
        </label>}
        <button type="button" data-testid="motion-apply" disabled={!selected} onClick={()=>void apply()}>{ui(edit?'Replace selected overlay':'Add overlay to shot')}</button>
      </fieldset>}
      {error&&<p role="alert">{ui(error)}</p>}
    </div>
  </ExplainerSheet>;
}
