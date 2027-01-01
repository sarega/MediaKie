import React from 'react';
import {ui} from '../../i18n';
import {editionLabel,latestEditions,currentGrants,type HybridShot,type ArtKind,hybridTasks,type HybridTask} from '../../models/hybridData';
import {selectModel,pickSource,sourceChoices} from '../../models/hybridShot';
import {listShootingCapabilities} from '../../models/shootingModels';
import {videoTask} from '../../models/shootingVideoRoutes';
import {frameToTimecode} from '../../models/timebase';
import {type Work,Switch,NumberField,partName,PickFile,cost} from './shared';
import {forecastVideo} from '../../models/hybridPlans';
import {modelIsEnabled} from '../../models/modelManager';
import {issueText,taskHint} from '../shootingVideoLabel';
import {artLabel} from './ArtPanel';
import {ScopeIds} from './LookPanel';

export const intentLabel=(v:HybridShot['intent'])=>v==='ai'?ui('AI only'):v==='keep'?ui('Keep actor'):v==='replace'?ui('Replace actor'):ui('Location only');
export const taskName=(k:HybridTask)=>({reference:ui('Reference'),edit:ui('Edit video'),extend:ui('Extend'),motion:ui('Motion transfer'),replace:ui('Actor replacement')})[k];

type Props={w:Work;shot:HybridShot;patch:(change:Partial<HybridShot>)=>void};
export function CastPanel({shot:s,w,patch}:Props){
  const choices=sourceChoices(w.q,w.sequenceId,w.assets);
  const source=choices.find(v=>s.source&&(s.source.takeId?v.source.takeId===s.source.takeId:v.source.assetId===s.source.assetId));
  const performer=s.intent==='keep'||s.intent==='replace';
  const grant=currentGrants(w.h,s.actor);
  const place=w.h.art.find(a=>a.id===s.environment);
  const character=w.h.art.find(a=>a.id===s.character);
  const boards=w.studio.shots.map(shot=>{
    const scene=w.studio.storyboard?.scenes.find(v=>v.sceneId===shot.sceneId);
    const panel=scene?.cuts[scene.active].find(p=>p.shotId===shot.id);
    return {shot,image:panel?.stillId||shot.storyboardAssetId};
  }).filter(v=>v.image&&w.assets.some(a=>a.id===v.image&&a.kind==='image'));
  const changeIntent=(intent:HybridShot['intent'])=>{
    if(intent===s.intent)return;
    const update={...s,intent,...selectModel(intent==='ai'?'veo-3.1':intent==='replace'?'wan/2-2-animate-replace':'happywan/video-prime/edit'),
      actor:intent==='ai'||intent==='location'?undefined:s.actor,subject:'',protect:'',crowd:false,occlusion:false,
      character:intent==='keep'||intent==='location'?undefined:s.character,
      wardrobe:intent==='location'?undefined:s.wardrobe,frameOnly:intent==='replace',reidentified:false,
      includeTurn:false,characterView:undefined,compositionId:undefined};
    patch(intent==='ai'?pickSource(update,undefined):update);
  };
  const pick=(kind:ArtKind)=>{
    const entries=w.h.art.filter(a=>a.kind===kind);
    const list=latestEditions(entries);
    const older=entries.find(a=>a.id===s[kind]&&!list.some(l=>l.id===a.id));
    return <label key={kind}>{artLabel(kind)}
      <select data-testid={'hy-shot-'+kind} value={s[kind]??''}
        onChange={e=>patch({[kind]:e.target.value||undefined,...(kind==='actor'?{reidentified:false}:{}),
          ...(kind==='character'?{characterView:undefined,includeTurn:false}:{}),...(kind==='environment'?{environmentView:undefined}:{})})}>
        <option value="">{kind==='actor'||kind==='character'&&s.intent==='replace'?ui('Select'):ui('None')}</option>
        {[...list,...(older?[older]:[])].map(a=><option key={a.id} value={a.id}>{editionLabel(a)}</option>)}
      </select>
    </label>;
  };
  return <>
    <label>{ui('Shot name')}<input value={s.name} data-testid="hy-shot-name" maxLength={160} onChange={e=>patch({name:e.target.value})}/></label>
    <div className="hy-switcher">
      {(['keep','replace','location','ai'] as const).map(v=><button type="button" key={v}
        aria-pressed={s.intent===v} data-testid={'hy-intent-'+v} onClick={()=>changeIntent(v)}>{intentLabel(v)}</button>)}
    </div>
    {s.intent!=='ai'&&<label>{ui('Source take')}
      <select data-testid="hy-source" value={source?.id??''} onChange={e=>patch(pickSource(s,choices.find(c=>c.id===e.target.value)))}>
        <option value="">{ui('Choose a take or video')}</option>
        {choices.map(c=><option value={c.id} key={c.id}>{c.label} · {c.source.duration.toFixed(2)}s</option>)}
      </select>
    </label>}
    {source?.issue&&<p className="hy-warn">{ui(source.issue)}</p>}
    {source?.review&&!source.issue&&<><p className="hy-warn">{ui('Review the interrupted take or phone alignment first.')}</p>
      <Switch label={ui('I reviewed the take')} value={!!s.sourceReviewed} change={sourceReviewed=>patch({sourceReviewed})}/></>}
    {s.intent==='ai'&&<>
      {!!boards.length&&<label>{ui('Use a storyboard panel')}<select data-testid="hy-board" value={boards.find(b=>b.shot.id===s.shotId&&b.image===s.compositionId)?.shot.id??''}
        onChange={e=>{
          const row=boards.find(b=>b.shot.id===e.target.value);
          if(!row)return patch({compositionId:undefined});
          patch({name:s.name||row.shot.title.slice(0,160),sceneId:row.shot.sceneId,shotId:row.shot.id,compositionId:row.image});
        }}>
        <option value="">{ui('None')}</option>
        {boards.map(b=><option key={b.shot.id} value={b.shot.id}>{b.shot.title}</option>)}
      </select></label>}
      <PickFile test="hy-composition" label={ui('Composition image (optional)')} id={s.compositionId} w={w} set={compositionId=>patch({compositionId})}/>
    </>}
    {performer&&pick('actor')}
    {performer&&(!grant?.image||!grant.performance)&&<button type="button" className="hy-btn" onClick={()=>w.go('art')}>
      {ui('Review actor permissions')}</button>}
    {s.intent!=='keep'&&s.intent!=='location'&&pick('character')}
    {character&&<label>{ui('Character reference')}<select data-testid="hy-character-view" value={s.characterView??''}
      onChange={e=>patch({characterView:e.target.value as HybridShot['characterView']||undefined})}>
      <option value="">{ui('Face and body when available')}</option>
      {(['base','face','body'] as const).filter(k=>character.files[k]).map(k=><option key={k} value={k}>{partName(k)}</option>)}
    </select></label>}
    {character?.files.turn&&<Switch label={ui('Include the 360° video in the final request')} value={!!s.includeTurn}
      disabled={s.frameOnly&&!s.includeTurn} change={includeTurn=>patch({includeTurn})}/>}
    {s.intent!=='location'&&pick('wardrobe')}
    {pick('environment')}
    {place?.angles?.length>0&&<label>{ui('Set angle')}<select data-testid="hy-set-angle" value={s.environmentView??''}
      onChange={e=>patch({environmentView:e.target.value||undefined})}>
      <option value="">{ui('Default angle')}</option>
      {place.angles.map(id=><option key={id} value={id}>{w.assets.find(a=>a.id===id)?.name}</option>)}
    </select></label>}
    {pick('prop')}
    {performer&&<details open={s.crowd||s.occlusion}>
      <summary>{ui('People and obstructions')}</summary>
      <Switch label={ui('Several people in frame')} value={s.crowd} change={crowd=>patch({crowd,reidentified:false})}/>
      <Switch label={ui('Subject passes behind an object')} value={s.occlusion} change={occlusion=>patch({occlusion,reidentified:false})}/>
      <label>{ui('Target performer')}<input maxLength={500} data-testid="hy-target" value={s.subject} onChange={e=>patch({subject:e.target.value,reidentified:false})}/></label>
      <label>{ui('People and objects to preserve')}<textarea maxLength={1000} value={s.protect} onChange={e=>patch({protect:e.target.value})}/></label>
      {s.occlusion&&<Switch label={ui('Identified after obstruction')} value={s.reidentified} change={reidentified=>patch({reidentified})}/>}
    </details>}
    <details><summary>{ui('Scene and shot for art direction')}</summary>
      <ScopeIds w={w} scene={s.sceneId} shot={s.shotId} change={(sceneId,shotId)=>patch({sceneId,shotId})}/>
    </details>
  </>;
}

export function Direction({w,shot:s,patch}:Props){
  const media=w.assets.find(v=>v.id===s.source?.assetId);
  const frames=s.range[1]-s.range[0];
  const timecode=frameToTimecode(s.range[0],s.fps,w.q.dropFrame);
  const list=listShootingCapabilities('video').filter(c=>videoTask(c)!=='frames');
  const cap=list.find(c=>c.logicalId===s.model);
  const [compare,show]=React.useState(false);
  const assess=(model:string)=>{
    const setting=selectModel(model);
    const result=forecastVideo(w.h,model===s.model?s:{...s,...setting},w.q,w.assets);
    const issue=!w.loaded?ui('Wait for Model Manager before submitting.'):
      result.problems.length?issueText(result.problems[0]):result.blockers.length?ui(result.blockers[0]):
      !result.registry?ui('Shooting model unavailable.'):
      !modelIsEnabled(result.registry,w.disabled)?ui('Model disabled. Enable it in Settings → Model Manager.'):undefined;
    return {model,setting,result,issue};
  };
  const current=cap&&assess(s.model);
  const comparison=compare?list.map(c=>({...assess(c.logicalId),name:c.name}))
    .sort((a,b)=>Number(!!a.issue)-Number(!!b.issue)||Number(a.setting.task!==s.task)-Number(b.setting.task!==s.task)):[];
  const duration=s.source?Math.min(s.source.duration,(media?.metadata.duration??0)-s.source.sourceIn):45;
  return <>
    <div className="hy-row"><h2>{ui('Performance')} · {timecode}</h2><span className="hy-tag">{(frames/s.fps).toFixed(3)}s · {s.fps} fps</span></div>
    <div className="hy-inline">
      <NumberField label={ui('Timeline start (frames)')} value={s.range[0]} max={Math.round(14400*s.fps)-frames} test="hy-range-start"
        change={n=>patch({range:[n,n+frames]})}/>
      {s.source&&<NumberField label={ui('Source In (s)')} value={+s.source.sourceIn.toFixed(4)} max={Math.max(0,(media?.metadata.duration??0)-1/s.fps)}
        step={0.001} test="hy-source-in" change={sourceIn=>{
          const duration=media.metadata.duration-sourceIn;
          const count=Math.max(1,Math.min(frames,Math.floor(duration*s.fps+1e-6)));
          patch({source:{...s.source,sourceIn,duration},range:[s.range[0],s.range[0]+count],frameAt:Math.min(s.frameAt,count-1),reidentified:false});
        }}/>}
      <NumberField label={ui('Length (frames)')} value={frames} min={1} max={Math.max(1,Math.floor(duration*s.fps+1e-6))} test="hy-range-length"
        change={v=>patch({range:[s.range[0],s.range[0]+v],frameAt:Math.min(v-1,s.frameAt)})}/>
      {s.source&&<NumberField label={ui('Test frame (relative)')} value={s.frameAt} min={0} max={frames-1} test="hy-frame-at"
        change={frameAt=>patch({frameAt})}/>}
    </div>
    <div className="hy-inline">
      <label className="hy-wide">{ui('Video task and model')}
        <select data-testid="hy-video-model" value={s.model} onChange={e=>patch(selectModel(e.target.value))}>
          {!cap&&<option value={s.model} disabled>{ui('Shooting model unavailable.')}</option>}
          {hybridTasks.map(k=><optgroup label={taskName(k)} key={k}>
            {list.filter(c=>videoTask(c)===k).map(c=><option key={c.logicalId} value={c.logicalId}>{taskName(k)} · {c.name}</option>)}
          </optgroup>)}
        </select>
      </label>
      {cap&&<label>{ui('Resolution')}<select data-testid="hy-resolution" value={s.resolution} onChange={e=>patch({resolution:e.target.value})}>
        {(cap.supportedResolutions??[cap.defaultResolution]).map(v=><option value={v} key={v}>{v}</option>)}
      </select></label>}
    </div>
    {cap&&<p>{ui('Maximum inputs · {0} images · {1} videos · {2} audio',cap.maxImages,cap.maxVideos,cap.maxAudio)}</p>}
    {cap&&<p>{cap.logicalId==='happyhorse/video-edit'?ui('One clip, 3–15s. Up to five images. Camera sound stays local.'):taskHint(cap)}</p>}
    {current?.issue&&<p className="hy-error" role="alert" data-testid="hy-model-issue">{current.issue}</p>}
    <details onToggle={e=>show(e.currentTarget.open)} data-testid="hy-comparison">
      <summary>{ui('Compare models for this shot')}</summary>
      <p>{ui('Reserves one image for the test frame. The actual files are checked again before you send.')}</p>
      <div className="hy-library hy-choices">{comparison.map(({model,name,setting,result,issue})=>
        <button key={model} type="button" aria-pressed={s.model===model} data-model={model} data-blocked={!!issue}
          onClick={()=>patch(setting)}>
          <span>{taskName(setting.task)} · {name}
            <small className={issue?'hy-warn':''}>{issue||(result.sample?
              ui('Example for {0}s · {1}',result.sample.seconds,cost(result.sample.credits)):cost(result.credits))}</small>
          </span>
        </button>)}</div>
    </details>
    {s.task==='extend'&&<p className="hy-warn">{ui('Extension creates new time after this range. It does not replace the performance.')}</p>}
    <label>{ui('Direction')}<textarea data-testid="hy-direction" rows={3} maxLength={3000} value={s.direction} onChange={e=>patch({direction:e.target.value})}/></label>
    <Switch label={ui('Use the approved frame instead of separate design images in the final video')} value={s.frameOnly}
      disabled={s.includeTurn&&!s.frameOnly} change={frameOnly=>patch({frameOnly})}/>
    {w.q.shooting?.tracks.length>0&&<Switch label={ui('Include active Shooting tracks in the final video')} value={s.useTracks} change={useTracks=>patch({useTracks})}/>}
    <label>{ui('Additional audio to send')}<select data-testid="hy-shot-audio" value={s.audioId??''} onChange={e=>patch({audioId:e.target.value||undefined})}>
      <option value="">{ui('No extra audio · keep the mix on this Mac')}</option>
      {w.q.audio.map(a=><option key={a.id} value={a.id}>{w.assets.find(v=>v.id===a.assetId)?.name} · {a.offset.toFixed(2)}s</option>)}
    </select></label>
    {s.source&&<details><summary>{ui('Performance notes')}</summary>
      <p>{ui('Manual observations. Blank fields have not been assessed.')}</p>
      <div className="hy-grid">{(['pose','expression','hands','camera'] as const).map((k,i)=><label key={k}>
        {[ui('Pose'),ui('Expression'),ui('Hands'),ui('Camera')][i]}
        <input value={s.performance[k]??''} maxLength={800} onChange={e=>patch({performance:{...s.performance,[k]:e.target.value}})}/>
      </label>)}</div>
    </details>}
  </>;
}
