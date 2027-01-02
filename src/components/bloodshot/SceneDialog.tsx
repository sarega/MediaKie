import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Box,X} from 'lucide-react';
import {ui} from '../../i18n';
import {notifyLibraryChanged} from '../../lib/libraryEvents';
import type {ProductionAsset,ProductionLibrary} from '../../models/assets';
import type {ProductionMediaProposal} from '../../models/productionTools';
import {prepareStudy} from '../../models/productionBloodshot';
import type {CameraScene} from '../../models/cameraLab';
import {stageSpec,type StageModelLookup} from '../workshop/stageSpec';
import {CinemaReference} from './CinemaReference';
import {StageControls} from './StageControls';
import {defaultPreset,presetTitles,sceneControls,sceneEngine,sceneLength,sceneProfiles,sceneTitle,controlNames,validSceneSpec,
  type PresetName,type PresetSpec,type SceneProfile,type SceneRef,type SceneSpec} from '../../models/productionScene';
import {EngineRender,engineRequest} from '../engines/EngineRender';
import './scenes.css';

type Receipt={jobId:string;proposal:ProductionMediaProposal};
type Props={projectId:string;receipt?:Receipt;camera?:CameraScene;shotId?:string;modelFor?:StageModelLookup;
  onClose:()=>void;onSaved?:(library:ProductionLibrary)=>void};
const sourceKey=(r?:SceneRef)=>r?r.id+'/'+r.revision:'';
function Controls({spec,change}:{spec:PresetSpec;change:(s:PresetSpec)=>void}){
  return <div className="mk-controls">
    <label>{ui('Surface color')}<input type="color" value={spec.color} onChange={e=>change({...spec,color:e.target.value})}/></label>
    {controlNames.map(k=>{
      const {min,max,step,label,unit}=sceneControls[k];
      return <label key={k}>{ui(label)}
        <div className="mk-value"><input type="number" data-control={k} min={min} max={max} step={step} value={spec[k]}
          onChange={e=>{const n=e.target.valueAsNumber;if(Number.isFinite(n))change({...spec,[k]:n});}}
          onBlur={()=>change({...spec,[k]:Math.min(max,Math.max(min,spec[k]))})}/><small>{unit}</small></div>
      </label>;
    })}
  </div>;
}
export function SceneDialog({projectId,receipt,camera,shotId,modelFor,onClose,onSaved}:Props){
  const dialog=useRef<HTMLDialogElement>(null);
  const [collapsed,minimize]=useState(false);
  const [data,setData]=useState<ProductionLibrary>(),[error,warn]=useState('');
  const [spec,edit]=useState<SceneSpec>(defaultPreset('runabout'));
  const [source,select]=useState<SceneRef|null>(null),[profile,choose]=useState<SceneProfile>('still');
  const [frame,seek]=useState(24),[busy,lock]=useState(false),[origin,bind]=useState(receipt);
  function currentShot(lib:ProductionLibrary){
    try{
      const snapshot=stageSpec(camera,shotId,lib.assets,modelFor);
      const same=spec.preset==='camera'&&spec.sceneId===snapshot.sceneId&&spec.shotId===snapshot.shotId;
      if(same)snapshot.look={...spec.look};
      else select(null);
      edit(snapshot);seek(0);warn('');
    }catch(e){warn(e.message);}
  }
  useEffect(()=>{
    const el=dialog.current;
    el.showModal();
    let closed=false;
    engineRequest('/api/projects/'+encodeURIComponent(projectId)+'/production').then((lib:ProductionLibrary)=>{
      if(closed)return;
      if(receipt){
        const reviewed=prepareStudy(receipt.proposal,projectId,lib);
        if(!reviewed)throw Error('The project changed. Review the production proposal again.');
        edit(reviewed);
      }else if(camera)currentShot(lib);
      setData(lib);
    }).catch(e=>{if(!closed)warn(e.message);});
    return ()=>{closed=true;el.close();};
  },[projectId]);
  const {frames,fps}=sceneLength(spec),setting=sceneProfiles[profile];
  const open=(value:string)=>{
    const s=data.sceneSources?.find(item=>sourceKey(item)===value);
    if(!s||!validSceneSpec(s.spec))return;
    edit(s.spec);select({id:s.id,revision:s.revision});warn('');seek(0);
  };
  const saved=(library:ProductionLibrary,asset:ProductionAsset)=>{
    setData(library);select(asset.sceneRender.source);bind(undefined);
    if(onSaved)onSaved(library);else notifyLibraryChanged(projectId);
  };
  const custom=spec.preset==='camera';
  const time=custom?ui('Time varies with scene complexity'):profile==='still'?ui('A few seconds'):profile==='previs'?ui('About 10–30 seconds'):
    profile==='quality'?ui('About 1–3 minutes'):ui('Allow several minutes');
  const previous=(data?.sceneSources??[]).filter(s=>validSceneSpec(s.spec));
  const selected=source&&previous.find(s=>sourceKey(s)===sourceKey(source));
  const historical=selected&&previous.some(s=>s.id===selected.id&&s.revision>selected.revision);
  const changed=selected&&JSON.stringify(selected.spec)!==JSON.stringify(spec);
  const clip=selected&&!changed&&!error&&data.assets.find(a=>a.kind==='video'&&a.sceneRender?.digest===selected.digest&&
    sourceKey(a.sceneRender.source)===sourceKey(selected));
  return createPortal(<>{collapsed&&<button className="mk-scene-resume" type="button" data-testid="scene-resume"
    onClick={()=>{minimize(false);dialog.current.showModal();}}>
    {ui('Bloodshot Previs')} · {ui(busy?'Rendering':'Open')}
  </button>}<dialog ref={dialog} aria-label={ui('Bloodshot Previs')} className="mk-scene" data-testid="scene-dialog"
    onCancel={e=>{e.preventDefault();if(!busy)onClose();}}>
    <header><Box size={17}/><strong>{ui('Bloodshot Previs')}</strong>
      {camera&&<button type="button" data-testid="scene-minimize" onClick={()=>{dialog.current.close();minimize(true);}}>{ui('Minimize')}</button>}
      <button type="button" onClick={onClose} disabled={busy} aria-label={ui('Close')}><X size={17}/></button>
    </header>
    <div className="mk-engine-form">
      {error&&<p role="alert">{ui(error)}</p>}
      {origin&&<p>{ui('Production Agent')} · {origin.proposal.prompt}</p>}
      {data&&<>
        <fieldset disabled={busy}>
          {!origin&&!!previous.length&&<label>{ui('Saved scene sources')}
            <select value={sourceKey(source)} data-testid="scene-sources" onChange={e=>open(e.target.value)}>
              <option value="" disabled>{ui('Choose source')}</option>
              {previous.slice().reverse().map(v=><option key={sourceKey(v)} value={sourceKey(v)}>
                {ui(sceneTitle(v.spec))} · v{v.revision} · {new Date(v.savedAt).toLocaleString()}
              </option>)}
            </select>
          </label>}
          {selected&&<small>{ui(historical?'Edits to this older scene are saved as a copy.':'Saving changes creates a new scene revision.')}</small>}
          <label>{ui('Scene')}
            <select value={error&&camera?'unsupported':spec.preset} disabled={!!origin} data-testid="scene-preset" onChange={e=>{
              if(e.target.value==='camera')return currentShot(data);
              edit(defaultPreset(e.target.value as PresetName));select(null);warn('');seek(24);
            }}>{error&&camera&&<option value="unsupported" disabled>{ui('Choose a supported scene')}</option>}
              {(camera||custom)&&<option value="camera">{ui('Camera Lab')} · {ui(source&&custom?'Saved shot':'Current shot')}</option>}
              {Object.entries(presetTitles).map(([id,label])=><option key={id} value={id}>{ui(label)}</option>)}</select>
          </label>
          {custom?<><StageControls spec={spec} change={edit}/>
            {camera&&<button data-testid="scene-refresh" type="button" onClick={()=>currentShot(data)}>{ui('Use current Camera Lab shot')}</button>}
          </>:<Controls spec={spec} change={edit}/>}
          <label>{ui('Quality')}
            <select data-testid="scene-profile" value={profile} onChange={e=>choose(e.target.value as SceneProfile)}>
              {Object.entries(sceneProfiles).map(([key,p])=>
                <option key={key} value={key}>{ui(p.title)} · {p.ext!=='glb'&&<>{p.height}p · {p.spp} {'SPP'} · </>}{p.ext.toUpperCase()}</option>)}
            </select>
          </label>
          {setting.ext!=='mp4'&&<label>{ui('Frame')} · {frame}
            <input type="range" min={0} max={frames-1} value={frame} onChange={e=>seek(+e.target.value)}/>
          </label>}
          {setting.ext==='glb'?<small>{ui('Static GLB in metres, Y up. Camera Lab places the base at the origin. Animation, lights and cameras stay in the source.')}{' '}
            {ui(custom?'Export the visible objects without the studio floor.':'Export the main object at its neutral position.')}</small>
            :<><small>{setting.width} × {setting.height} · {setting.ext==='mp4'?ui('{0} frames',frames):ui('1 frame')} · {fps} fps · {ui('0 cr')} · {time}</small>
            <small>{ui('Estimated on MacBook Air. Metal path tracing runs only after approval. Saving keeps the editable source and leaves the timeline unchanged.')}</small></>}
        </fieldset>
        <EngineRender name={origin?'scene-proposal':custom?'stage-render':'scene-render'} projectId={projectId} revision={data.revision}
          compare priorVersion={selected?sceneEngine(selected,data.assets):undefined}
          disabled={!validSceneSpec(spec)||!!error} onBusy={lock} onSaved={saved}
          label={setting.ext==='glb'?ui('Export static GLB'):undefined}
          intent={{spec,source,profile,frame:setting.ext==='mp4'?0:frame,confirmed:true,...(origin&&{receipt:origin})}}/>
        {clip&&!busy&&<div key={clip.id}><CinemaReference asset={clip} projectId={projectId} revision={data.revision} close={onClose}/></div>}
      </>}
    </div>
  </dialog></>,document.body);
}
