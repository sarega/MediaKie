import {withTiming} from '../../models/motionKeys';
import React from 'react';
import {exampleScene} from '../../models/animationScene';
import {ArrowDown,CodeXml,Sparkles,ArrowUp,ListMusic,Plus,RefreshCw,Trash2} from 'lucide-react';
import {ui} from '../../i18n';
import type {ProductionAsset,ProductionStudio} from '../../models/assets';
import {cameraPicture,explainerPictures,matte,resizeSection,sectionMax,sectionTiming,stageFor,type ExplainerRow,type Picture} from '../../models/explainer';
import {defaultCue,hasPointer,MAX_MOTION_SECONDS,type MotionCue} from '../../models/motion';
import {motionImages} from '../../models/motionData';
import {fpsExact,frameToSeconds,secondsToFrame} from '../../models/timebase';
import {CueEditor,FrameNumber} from './CueEditor';
import {TimingEditor,type TranscriptCache} from './TimingEditor';
import {syncIssues} from '../../models/motionSync';
import {TrackingEditor} from './TrackingEditor';

type Props={
  key?:string;
  cache:TranscriptCache;audition:boolean;listen:(from:number,to:number)=>void;
  studio:ProductionStudio;assets:ProductionAsset[];row:ExplainerRow;frame:number;seek:(n:number)=>void;
  graphic:boolean;page:(next:boolean)=>void;index:number;select:(index:number)=>void;
  update:(row:ExplainerRow)=>void;warn:(text:string)=>void;
  notice?:string;editSource:()=>void;redirect:()=>void;
  remove:()=>void;across?:()=>void;up?:()=>void;down?:()=>void;frozen:boolean;
};
export function ExplainerInspector({notice,editSource,redirect,cache,audition,listen,studio,assets,row,frame,seek,graphic,page,index,select,update,warn,remove,across,up,down,frozen}:Props){
  const {fps}=studio.sequence;
  const {cues,picture}=row;
  const c=cues[index];
  const sources=React.useMemo(()=>sectionTiming(studio,assets,row),
    [studio,assets,row.id,row.voice,row.frames,picture,row.origin]);
  const choices=React.useMemo(()=>(studio.workshop?.scenes??[]).flatMap(scene=>
    scene.shots.map(shot=>({scene,shot}))),[studio.workshop]);
  const pictures=React.useMemo(()=>explainerPictures(studio,assets),[studio,assets]);
  const recordings=assets.filter(a=>a.kind==='audio');
  const scene=stageFor(studio,picture);
  const value=picture.kind==='media'?'m:'+picture.assetId:picture.kind==='matte'?'bg':picture.kind==='animation'?'animation':
    'c:'+choices.findIndex(p=>p.scene===scene?.scene&&p.shot===scene?.shot);
  function patch(partial:Partial<ExplainerRow>){
    const next={...row,...partial};
    if(!next.voice)delete next.voice;
    update(next);
  }
  function pictureChange(pic:Picture){
    let frames=row.frames;
    if(pic.kind==='camera'){
      const {scene,shot}=stageFor(studio,pic);
      frames=Math.min(frames,secondsToFrame(frameToSeconds(shot.frameCount,scene.fps),fps)-(pic.inFrame??0));
    }else if(pic.kind==='media'){
      const a=assets.find(a=>a.id===pic.assetId);
      if(a?.kind==='video'&&a.metadata.duration)frames=Math.min(frames,Math.round((a.metadata.duration*fpsExact(fps)-pic.inFrame)/(pic.speed??1)));
    }
    try{update(resizeSection({...row,picture:pic},frames,fps));}catch(e){warn(e.message);}
  }
  function choose(value:string){
    if(value==='animation')pictureChange({...exampleScene});
    else if(value==='bg')pictureChange(matte());
    else if(value.startsWith('m:'))pictureChange({kind:'media',assetId:value.slice(2),inFrame:0});
    else{
      const {scene,shot}=choices[+value.slice(2)];
      const same=picture.kind==='camera'&&picture.sceneId===scene.id&&picture.shotId===shot.id;
      pictureChange(cameraPicture(scene,shot.id,same?picture.inFrame:0));
    }
  }
  function replace(next:MotionCue[],i:number){
    patch({cues:next});select(i);
    if(next[i])seek(next[i].start+Math.floor((next[i].duration-1)/2));
  }
  function edit(p:Partial<MotionCue>,jump=false){
    let item:MotionCue;
    try{item=withTiming(c,p);}catch(e){warn(e.message);return;}
    const next=cues.map((v,i)=>index===i?item:v);
    if(jump||frame<item.start||frame>=item.start+item.duration)replace(next,index);
    else patch({cues:next});
  }
  return <fieldset className="mt-inspector ex-fields" disabled={frozen}>
    <div className="mt-row mt-tabs">
      <button type="button" data-testid="ex-shot" aria-pressed={!graphic} onClick={()=>page(false)}>{ui('Shot')}</button>
      <button type="button" data-testid="ex-motion" disabled={row.frames>secondsToFrame(MAX_MOTION_SECONDS,fps)} aria-pressed={graphic} onClick={()=>page(true)}>{ui('Motion')}</button>
    </div>
    {graphic?<>{c?<CueEditor frame={frame} park={seek} cues={cues} index={index} issues={cues.map(item=>syncIssues(item,sources))}
      timing={<TimingEditor key={row.id+'-'+index} cue={c} options={sources} cache={cache} frame={frame} initialVoice={
        sources.voices.find(v=>v.group==='Timeline')?.ref.key} fps={fps} frames={row.frames} speed={1} playing={audition}
        frozen={frozen} patch={edit} listen={listen}/>} choose={i=>replace(cues,i)}
      patch={edit} replace={replace} frames={row.frames} photos={motionImages(studio,assets,row.origin?.shotId)}
      tracking={hasPointer(c.kind)?<TrackingEditor studio={studio} cue={c} shotId={row.origin?.shotId} frame={frame}
        patch={edit} park={seek} preferredScene={scene?.scene.id} preferredShot={scene?.shot.id}/>:null}/>:
      <button type="button" data-testid="ex-add-motion" onClick={()=>replace([defaultCue('title',row.frames,row.title)],0)}>
        <Plus/>{ui('Motion')}</button>}
      {cues.length>0&&<button type="button" className="ex-clear" onClick={()=>replace([],0)}>{ui('Picture only')}</button>}
    </>:<div className="mt-stack ex-shot">
      <label>{ui('Shot name')}<input value={row.title} maxLength={100} onChange={e=>patch({title:e.target.value})}/></label>
      <label>{ui('Picture')}
        <select value={value} data-testid="ex-picture" onChange={e=>choose(e.target.value)}>
          <option value="animation">{ui('Animation')} · {'HTML + JS'}</option>
          <option value="bg">{ui('Solid color')}</option>
          {picture.kind==='camera'&&!scene&&<option value="c:-1" disabled>{ui('Choose a shot')}</option>}
          {!!choices.length&&<optgroup label={ui('Camera Lab')}>{choices.map(({scene,shot},i)=>
            <option key={i} value={'c:'+i}>{scene.title} · {shot.name||i+1}</option>)}</optgroup>}
          {!!pictures.length&&<optgroup label={ui('Project Library')}>{pictures.map(a=>
            <option key={a.id} value={'m:'+a.id}>{a.name}</option>)}</optgroup>}
        </select>
      </label>
      {picture.kind==='matte'&&<div className="mt-row"><input type="color" value={picture.color} aria-label={ui('Background color')}
        onChange={e=>patch({picture:{kind:'matte',color:e.target.value}})}/><small>{picture.color}</small></div>}
      {scene&&picture.kind==='camera'&&JSON.stringify(picture)!==JSON.stringify(cameraPicture(scene.scene,scene.shot.id,picture.inFrame))&&
        <button type="button" onClick={()=>choose(value)}><RefreshCw/>{ui('Refresh shot')}</button>}
      <div className="mt-timing">
        <FrameNumber label={ui('Frames')} testId="ex-frames" min={2} max={sectionMax(row,fps)}
          value={row.frames} change={n=>{try{update(resizeSection(row,n,fps));}catch(err){warn(err.message);}}}/>
        {picture.kind==='camera'||picture.kind==='media'&&assets.find(a=>a.id===picture.assetId)?.kind==='video'?<label>{ui('Source in (f)')}
          <input type="number" min={0} max={864000} value={+(picture.inFrame??0).toFixed(3)}
            onChange={e=>{
              const from=Math.min(864000,Math.max(0,Math.floor(+e.target.value)));
              if(picture.kind==='camera'){
                const {inFrame,...camera}=picture;pictureChange({...camera,...(from&&{inFrame:from})});
              }else pictureChange({...picture,inFrame:from});
            }}/>
        </label>:<output>{frameToSeconds(row.frames,fps).toFixed(2)} s</output>}
      </div>
      {notice&&<span className="mt-caution" role="status">{ui(notice)}</span>}
      <div className="mt-row ex-shot-actions">
        {picture.kind==='animation'&&<button type="button" data-testid="edit-scene-source" onClick={editSource}><CodeXml/> {'HTML + JS'}</button>}
        <button type="button" data-testid="direct-shot" onClick={redirect}><Sparkles/>{ui(notice?'Fix animation':'Direct shot')}</button>
      </div>
      <label>{ui('Narration script')}
        <textarea rows={3} data-testid="shot-script" maxLength={500} value={row.narration??''}
          placeholder={ui('What should the narrator say?')} onChange={e=>patch({narration:e.target.value.replace(/[\r\n\t]/g,' ')})}/>
      </label>
      {recordings.length>0&&<label>{ui('Narration')}
        <select data-testid="ex-audio" value={row.voice?.assetId??''} onChange={e=>patch({
          voice:e.target.value?{assetId:e.target.value,sample:0}:undefined})}>
          <option value="">{ui('None')}</option>
          {recordings.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </label>}
      {row.voice&&<div className="mt-row ex-audio"><label>{ui('Audio in (s)')}
        <input type="number" min={0} step={.01} value={row.voice.sample/48000} onChange={e=>patch({
          voice:{...row.voice,sample:Math.max(0,Math.round(+e.target.value*48000))}})}/>
      </label>
        {across&&<button type="button" onClick={across} title={ui('Continue narration across selected shots')}
          aria-label={ui('Continue narration across selected shots')}><ListMusic/></button>}
      </div>}
      <div className="mt-row">
        <button type="button" disabled={!up} aria-label={ui('Move up')} title={ui('Move up')} onClick={up}><ArrowUp/></button>
        <button type="button" disabled={!down} aria-label={ui('Move down')} title={ui('Move down')} onClick={down}><ArrowDown/></button>
        <div className="mt-space"/>
        <button type="button" aria-label={ui('Remove shot')} title={ui('Remove shot')} onClick={remove}><Trash2/></button>
      </div>
    </div>}
  </fieldset>;
}
