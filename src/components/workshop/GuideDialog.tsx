import React,{useState} from 'react';
import { ChevronRight, Clapperboard, Scissors, RefreshCw } from 'lucide-react';
import {ui} from '../../i18n';
import { ToggleSwitch } from '../../ui/ToggleSwitch';
import {boardMaster,designSnapshot} from '../../models/guideData';
import {guideLocations,inspectUpdate,type GuideTarget} from '../../models/guideUpdates';
import {cameraNote,passes,shotTitle,type CameraScene,type CameraShot,type CameraPass} from '../../models/cameraLab';
import type { ProductionAsset, ProductionStudio } from '../../models/assets';
import type { WorkshopTarget } from '../../models/workshopAnimatic';
import { frameToAudioSample, frameToSeconds } from '../../models/timebase';

export function GuideDialog({s,k,studio,assets,view,full,rendering,send,thumb}:{
  s:CameraScene;k:CameraShot;studio:ProductionStudio;assets:ProductionAsset[];view:CameraPass;thumb?:string;
  full:boolean;rendering:boolean;
  send:(target:WorkshopTarget,placement?:GuideTarget,sound?:boolean)=>void;
}) {
  const locations=guideLocations(studio,s,k);
  const [update,mode]=useState(false),[sound,setSound]=useState(true);
  const [where,choose]=useState(locations.length===1&&!locations[0].needsChoice?'0':'');
  const [trim,allow]=useState(false),[source,setSource]=useState<number>();
  const [reviewed,review]=useState(false);
  const [replace,setReplace]=useState(true);
  const target=where!==''?locations[Number(where)]:undefined;
  const frames=target?.target.frames;
  const change=k.frameCount-frames;
  const from=target?.target.from;
  const guide=target?.guide;
  const picture=target?.isGuide&&replace;
  const placement=target?{...target.target,trim,picture,sourceIn:source??Math.min(target.target.sourceIn,Math.max(change,0))}:undefined;
  const video=assets.find(a=>a.id===(guide?.video||target?.c.assetId));
  const shots=update?[k]:s.shots;
  const drafts=shots.flatMap(o=>designSnapshot(studio,s,o).temporary);
  const title=shotTitle(k,s.shots.indexOf(k));
  let master:ReturnType<typeof boardMaster>,issue='';
  try{
    if(update&&placement)inspectUpdate(studio,s,k,placement);
    if(!update)master=boardMaster(studio,s,assets);
  }catch(e){issue=ui(e.message);}
  const blocked=rendering||drafts.length>0&&!reviewed;
  return <section className="lab-guide">
    {!!locations.length&&<div className="buttons">
      <button type="button" aria-pressed={!update} onClick={()=>mode(false)}>{ui('New timeline')}</button>
      <button type="button" data-testid="update-existing" aria-pressed={update} onClick={()=>mode(true)}>{ui('Update this shot')}</button>
    </div>}
    {!!drafts.length&&<div className="guide-warn">
      <p>{ui('{0} temporary drafts. These remain local guides.',drafts.length)}</p>
      <button type="button" onClick={()=>review(!reviewed)} aria-pressed={reviewed}>{ui('Reviewed temporary drafts')}</button>
    </div>}
    {update?<div className="guide-update">
      <h3>{title} · {ui(passes[view])}</h3>
      <label>{ui('Destination clip')}
        <select value={where} data-testid="guide-target" onChange={e=>{choose(e.target.value);allow(false);setSource(undefined);setReplace(true);}}>
          <option value="">{ui('Choose one destination clip.')}</option>
          {locations.map(({target:t,name},i)=><option key={t.sequenceId+'/'+t.clipId} value={String(i)}>
            {name} · {t.track} · {t.from}–{t.from+t.frames-1} · {t.clipId.slice(-6)}
          </option>)}
        </select>
      </label>
      {locations.some(d=>d.needsChoice)&&<p className="guide-warn">{ui('The shot was moved, split or copied. Only the selected clip will change.')}</p>}
      {target&&<>
        <div className="guide-pair">
          <div>{video&&<video muted playsInline controls src={video.url} preload="metadata" key={video.id}
            onLoadedMetadata={e=>{const v=e.currentTarget;v.currentTime=Math.min(v.duration-.001,frameToSeconds((target.target.sourceIn??0)+Math.floor(frames/2),target.q.fps));}}/>}
            <small>{ui('Previous guide')} · {frames} f</small></div>
          <div>{thumb&&<img src={thumb} alt={title}/>}<small>{ui('Current camera')} · {k.frameCount} f</small></div>
        </div>
        <details><summary>{ui('Compare camera settings')}</summary>
          {guide&&<pre>{guide.camera}</pre>}<pre>{cameraNote(s,k)}</pre></details>
        <p>{ui('Only {0} at {1}–{2}. Other shots, sound and takes stay in place.',target.target.track,from,from+frames-1)}</p>
        {target.isGuide?<div className="bar">{ui('Update the picture guide')}<span className="grow"/>
          <ToggleSwitch label={ui('Update the picture guide')} checked={replace} onChange={setReplace}/></div>:
          <p className="guide-warn">{ui('This clip already uses a take. Update references only.')}</p>}
        {change!==0&&<>
          <div className="guide-warn">
            <strong>{ui('Timing preview')}</strong>
            <p>{ui('A ripple would move later cuts by {0} frames ({1} samples). No ripple will be applied.',
              change,frameToAudioSample(from+k.frameCount,s.fps)-frameToAudioSample(from+frames,s.fps))}</p>
            {change>0&&<>
              <label>{ui('Start in guide (frames)')}<input type="number" min={0} max={change} value={placement.sourceIn}
                onChange={e=>{setSource(Math.max(0,Math.min(change,Math.round(+e.target.value))));allow(false);}}/></label>
              <button type="button" data-testid="guide-trim" aria-pressed={trim} onClick={()=>allow(!trim)}>
                {ui('Use frames {0}–{1} in this slot',placement.sourceIn,placement.sourceIn+frames-1)}</button>
            </>}
            <button type="button" onClick={()=>mode(false)}>{ui('Keep the existing cut')}</button>
          </div>
        </>}
        {issue&&<p role="alert" className="guide-warn">{issue}</p>}
        <button type="button" className="export primary" data-testid="update-guide" disabled={blocked||!!issue}
          onClick={()=>send('shooting',placement,false)}>
          <RefreshCw size={18}/>{picture?ui('Update guide and references'):ui('Update references only')}
        </button>
      </>}
    </div>:<>
      <p>{ui('Creates a timeline in this project. Edit and export the clips on V1. Your previous timeline stays available.')}</p>
      {(master||issue)&&<div className="bar"><span>{ui('Master audio')} · {master?.asset.name}</span><span className="grow"/>
        <ToggleSwitch label={ui('Master audio')} checked={sound} onChange={setSound}/></div>}
      {master?.board.master.guide&&sound&&<p className="guide-warn">{ui('New animatics use this audio for rehearsal. The final mix excludes it.')}</p>}
      {issue&&sound&&<p role="alert" className="guide-warn">{issue}</p>}
      {(['shooting','editing'] as const).map(target=>
        <button type="button" key={target} className="export" data-send={target} disabled={full||blocked||!!issue&&sound}
          onClick={()=>send(target,undefined,sound)}>
          {target==='shooting'?<Clapperboard size={22}/>:<Scissors size={22}/>}
          <span><b>{target==='shooting'?ui('Shooting'):ui('Editing')}</b>
            <small>{target==='shooting'?ui('Open the monitor with bundled references, start and end frames and camera notes.'):ui('Open one clip per shot in the Video Editor.')}</small>
          </span>
          <ChevronRight size={17}/>
        </button>)}
      {full&&<p role="alert">{ui('This project already has 100 timelines. Use Export files to save an MP4.')}</p>}
    </>}
    {rendering&&<p role="alert">{ui('Wait for the current timeline to finish rendering.')}</p>}
  </section>;
}
