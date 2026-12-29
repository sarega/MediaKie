import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play, StepBack, StepForward } from 'lucide-react';
import { ui } from '../../i18n';
import { guideDimensions, type CameraScene, type CameraShot } from '../../models/cameraLab';
import type { ProductionAsset, ProductionShot, ProductionStudio } from '../../models/assets';
import { frameToAudioSample, frameToSeconds, frameToTimecode, fpsExact } from '../../models/timebase';
import { totalFrames, type SceneBoard, type Panel } from '../../models/storyBoard';
import { shotDesigns, type DesignVersion } from '../../models/workshopDesign';
import { fullArtwork, loadDesignImage, localImage, paintDesignBase } from './designRender';
import {sceneArt} from '../../models/setPresets';
import { player } from './view';

function Draft({draft, assets}:{draft:DesignVersion; assets:ProductionAsset[]}) {
  const canvas=useRef<HTMLCanvasElement>(null);
  const [missing,setMissing]=useState(false);
  useEffect(()=>{
    let active=true;
    setMissing(false);
    paintDesignBase(draft,id=>loadDesignImage(assets.find(a=>a.id===id))).then(base=>{
      if(active) canvas.current.getContext('2d').drawImage(fullArtwork(base,draft.strokes,draft.moon),0,0);
    }).catch(()=>active&&setMissing(true));
    return ()=>{active=false;};
  },[draft,assets]);
  return missing?<p>{ui('Missing')}</p>:<canvas width="1200" height="800" ref={canvas}/>;
}
function CameraPreview({scene,camera,t,art,projectId}:{scene:CameraScene; camera:CameraShot; t:number; art:Record<string,string>;projectId:string}) {
  const el=useRef<HTMLCanvasElement>(null), g=useRef<ReturnType<typeof player>>(null);
  const [missing,setMissing]=useState(false);
  useEffect(()=>{
    try {g.current=player(el.current);} catch {setMissing(true);}
    return ()=>{g.current?.dispose();g.current=null;};
  },[]);
  const [revision,refresh]=useState(0);
  useEffect(()=>{
    if(!g.current)return;
    const controller=new AbortController();
    g.current.prepareSet(scene,art,projectId,controller.signal)
      .then(()=>!controller.signal.aborted&&refresh(n=>n+1))
      .catch(()=>!controller.signal.aborted&&setMissing(true));
    return ()=>controller.abort();
  },[projectId,scene,JSON.stringify(art)]);
  useEffect(()=>{
    try {
      g.current?.resize(guideDimensions(scene,720));
      g.current?.render(scene,camera,t,'guide');
    } catch {setMissing(true);}
  },[scene,camera,t,revision]);
  return missing?<p>{ui('3D preview is unavailable on this device.')}</p>:<canvas ref={el}/>;
}
export function StoryMonitor({projectId,b,studio,assets,shot,panel,frame,seek,transport}:{
  projectId:string; b:SceneBoard; studio:ProductionStudio; assets:ProductionAsset[]; shot:ProductionShot;
  panel:Panel & {first:number}; frame:number; seek:(n:number)=>void; transport:{current?:(n:number)=>void};
}) {
  const sound=useRef<HTMLAudioElement>(null), anchor=useRef({time:0,frame:0});
  const [playing,play]=useState(false), [issue,warn]=useState('');
  const [view,show]=useState<'board'|'camera'>('board');
  const total=totalFrames(b.cuts[b.active]), rate=fpsExact(b.fps), offset=(b.master?.startSample??0)/48000;
  const id=panel.stillId??shot.storyboardAssetId??shotDesigns(studio,shot)[0]?.approval.assetId;
  const still=assets.find(a=>a.id===id);
  const draft=panel.draftId&&studio.development?.items.flatMap(i=>i.versions).find(v=>v.id===panel.draftId);
  const binding=b.cameras.find(c=>c.shotId===shot.id);
  const scene=binding&&studio.workshop?.scenes.find(s=>s.id===binding.sceneId);
  const camera=scene?.shots.find(k=>k.id===binding.cameraId);
  const master=assets.find(a=>a.id===b.master?.assetId);
  const audio=master&&/^\/(?:projects\/[^/]+\/library|library|shared-library)\//.test(master.url)?master.url:undefined;
  const current=frameToAudioSample(frame,b.fps);
  const lines=b.beats.filter(c=>current>=c.from&&current<c.to);
  const hasPicture=!!(draft||still);
  const useCamera=camera&&(view==='camera'||!hasPicture);
  function go(n:number) {
    const to=Math.min(total-1,Math.max(0,n));
    anchor.current={time:performance.now(),frame:to};
    if(audio&&sound.current) sound.current.currentTime=offset+frameToSeconds(to,b.fps);
    seek(to);
  }
  useEffect(()=>{transport.current=go;return ()=>{transport.current=undefined;};},[total,b.fps,offset,audio,transport]);
  function stop(){play(false);sound.current?.pause();}
  function toggle() {
    if(playing) return stop();
    warn('');
    if(master&&!audio) {warn(ui('Choose a local audio file in the Library.'));return;}
    go(frame===total-1?0:frame);
    play(true);
    if(audio) sound.current.play().catch(()=>{warn(ui('Unable to play the master audio. Check the selected file and start time.'));stop();});
  }
  // A single media element stays mounted across cuts and order changes.
  // Only explicit seeks touch currentTime. No restart on an A/B switch.
  useEffect(()=>{
    const el=sound.current;
    stop();warn('');
    return ()=>el?.pause();
  },[audio,offset,b.sceneId]);
  useEffect(()=>{
    if(!playing)return;
    let raf:number;
    function tick(now:number) {
      const start=anchor.current;
      const next=Math.max(0,Math.floor(audio ? (sound.current.currentTime-offset)*rate :
        start.frame+(now-start.time)*rate/1000));
      seek(Math.min(next,total-1));
      if(next>=total) stop();
      else raf=requestAnimationFrame(tick);
    }
    raf=requestAnimationFrame(tick);
    return ()=>cancelAnimationFrame(raf);
  },[playing,total,rate,audio,offset,seek]);
  return <>
    <div className="sb-monitor">
      {useCamera ? <CameraPreview scene={scene} camera={camera} projectId={projectId} art={sceneArt(studio,scene,assets)} t={(frame-panel.first)/(panel.frames-1)}/> :
        draft ? <Draft draft={draft} assets={assets}/> : still&&localImage(still)? <img alt={shot.title} src={still.url}/> :
        <div className="sb-slate"><strong>{shot.title}</strong><p>{still?ui('Missing'):shot.action||ui('Choose a picture or block this shot in Camera Lab.')}</p></div>}
      <div className="sb-stamp">{ui('Cut {0}',b.active)} · {shot.title} {draft&&!useCamera&&<em>{ui('Temporary draft')}</em>}</div>
      {camera&&hasPicture&&<button type="button" className="sb-compare" data-testid="board-camera-preview"
        onClick={()=>show(useCamera?'board':'camera')}>{useCamera?ui('Show still'):ui('Show 3D')}</button>}
      {!!lines.length&&<div className="sb-caption">{lines.map(l=>l.title).join(' · ')}</div>}
    </div>
    <audio ref={sound} src={audio} preload="metadata" onEnded={()=>{if(playing){if(sound.current.duration-offset+1/rate<total/rate)warn(ui('The master ends before the picture.'));stop();}}}/>
    <div className="dw-row sb-transport">
      <button type="button" aria-label={ui('Previous frame')} disabled={frame<=0} onClick={()=>go(frame-1)}><StepBack size={16}/></button>
      <button type="button" className="dw-primary" data-testid="board-play" aria-label={playing?ui('Pause'):ui('Play')} onClick={toggle}>{playing?<Pause size={16}/>:<Play size={16}/>}</button>
      <button type="button" aria-label={ui('Next frame')} disabled={frame>=total-1} onClick={()=>go(frame+1)}><StepForward size={16}/></button>
      <input type="range" aria-label={ui('Storyboard playhead')} min={0} max={total-1} value={frame} onChange={e=>go(+e.target.value)}/>
      <output data-testid="board-clock">{frameToTimecode(frame,b.fps)} · {frame}</output>
    </div>
    {issue&&<p role="alert" className="dw-warning">{issue}</p>}
    <div className="sb-ruler" aria-label={ui('Beats on master audio')}>{b.beats.map(c=>{
      const duration=frameToAudioSample(total,b.fps);
      return <button key={c.id} type="button" className={lines.includes(c)?'is-current':''} title={c.title}
        style={{left:100*c.from/duration+'%',width:100*(c.to-c.from)/duration+'%'}}
        onClick={()=>go(Math.round(c.from*rate/48000))}>{c.title||ui('Beat')}</button>;
    })}<i style={{left:100*frame/total+'%'}}/></div>
  </>;
}
