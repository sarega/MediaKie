import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {ListVideo,Pause,Play} from 'lucide-react';
import {ui} from '../../i18n';
import type {ProductionAsset,ProductionStudio} from '../../models/assets';
import type {ExplainerRow,Picture} from '../../models/explainer';
import {motionDimensions} from '../../models/motion';
import {fpsExact,frameToSeconds} from '../../models/timebase';
import {stageRenderer,fittedStage} from './renderExplainer';
import {MotionPlate} from './MotionPlate';
import MotionLayer from './MotionLayer';
import {CueHandles} from './CueEditor';
import {AudioPreview} from './TimingEditor';

function Stage({studio,assets,projectId,picture,frame,width,height,prepared}:{
  prepared:(value:boolean)=>void;
  studio:ProductionStudio;assets:ProductionAsset[];projectId:string;picture:Picture;
  frame:number;width:number;height:number;
}){
  const canvas=useRef<HTMLCanvasElement>();
  const [model,ready]=useState<Awaited<ReturnType<typeof stageRenderer>>>();
  const [failed,bad]=useState(false);
  useEffect(()=>{
    const abort=new AbortController();
    let stage:typeof model;
    ready(undefined);bad(false);prepared(false);
    stageRenderer(studio,assets,projectId,picture,abort.signal,Math.max(width,height)).then(s=>{
      if(abort.signal.aborted){s.dispose();return;}
      stage=s;ready(stage);prepared(true);
    },()=>{if(!abort.signal.aborted)bad(true);});
    return ()=>{abort.abort();stage?.dispose();};
  },[studio,projectId,picture,width,height]);
  useLayoutEffect(()=>{
    if(!model)return;
    try{fittedStage(canvas.current.getContext('2d'),model.draw(frame));}
    catch{bad(true);}
  },[model,frame]);
  return <>
    <canvas style={{width:'100%',height:'100%'}} ref={canvas} width={width} height={height}
      data-testid="explainer-stage" data-ready={!!model&&!failed}/>
    {failed&&<span role="alert">{ui('Camera preview unavailable.')}</span>}
  </>;
}

export type Playback={mode:'all'|'shot'|'voice';start:number;end:number};
export function ExplainerStage({row,projectId,studio,assets,frame,seek,disabled,selected,update,playback,play,advance,showAll}:{
  key?:string;row:ExplainerRow;projectId:string;studio:ProductionStudio;assets:ProductionAsset[];
  frame:number;seek:(frame:number)=>void;disabled:boolean;selected:number;update:(next:ExplainerRow)=>void;
  playback?:Playback;play:(mode?:Playback['mode'])=>void;advance:()=>void;showAll:boolean;
}){
  const {picture,cues,frames}=row;
  const {fps,ratio}=studio.sequence;
  const {width,height}=motionDimensions(studio.sequence);
  const [stageReady,prepared]=useState(false);
  const [motionReady,loaded]=useState(false);
  const [issue,warn]=useState('');
  const waiting=picture.kind==='camera'&&!stageReady||(cues.length>0||picture.kind==='animation')&&!motionReady;
  const playing=!!playback&&!disabled&&!waiting;
  const active=useRef(advance);
  active.current=advance;
  useEffect(()=>{warn('');},[row.id,picture,row.voice]);
  useEffect(()=>{
    if(!playing)return;
    const first=performance.now();
    let raf:number;
    const tick=(t:number)=>{
      const n=playback.start+Math.max(0,Math.floor((t-first)*fpsExact(fps)/1000));
      if(n>=playback.end){active.current();return;}
      seek(n);raf=requestAnimationFrame(tick);
    };
    raf=requestAnimationFrame(tick);
    return ()=>cancelAnimationFrame(raf);
  },[playing,playback,fps]);
  const motion=cues.length>0||picture.kind==='animation'?<MotionLayer animation={picture.kind==='animation'?picture:undefined} width={width} height={height} assets={assets}
    onReady={p=>loaded(!!p)} request={{fps,frames,ratio,cues}} frame={frame} cues={cues}/>:null;
  const start=picture.kind==='media'?frameToSeconds(picture.inFrame,fps):0;
  const speed=picture.kind==='media'?picture.speed??1:1;
  const voice=row.voice&&assets.find(a=>a.id===row.voice.assetId);
  return <div className="mt-viewer">
    <div className="mt-matte">
      <div className="mt-frame" style={{aspectRatio:width+'/'+height,width:'min(100cqw, '+(100*width/height)+'cqh)',
        background:picture.kind==='matte'?picture.color:'#000'}}>
        {picture.kind==='media'?<MotionPlate assets={assets} time={frameToSeconds(frame,fps)} playing={playing} sound={!row.voice&&!picture.muted&&playback?.mode!=='voice'} track={0}
          picture={{...studio.sequence,overlays:[],clips:[{id:row.id,assetId:picture.assetId,start,
            end:start+frameToSeconds(frames,fps)*speed,speed,volume:1}]}}>{motion}</MotionPlate>:<>
          {picture.kind==='camera'&&<Stage studio={studio} assets={assets} projectId={projectId} picture={picture}
            frame={frame} width={width} height={height} prepared={prepared}/>}
          {motion}
        </>}
        {!playback&&!disabled&&selected>=0&&<CueHandles cue={cues[selected]} width={width} height={height} frame={frame}
          patch={p=>update({...row,cues:cues.map((c,i)=>i===selected?{...c,...p}:c)})}/>}
      </div>
    </div>
    {voice&&playback?.mode!=='voice'&&<AudioPreview frame={frame} playing={playing&&!disabled} fps={fps} speed={1} problem={warn}
      voice={{media:voice,group:'Voice',ref:{assetId:voice.id,key:row.id,zero:row.voice.sample,
        from:0,to:Math.round((voice.metadata.duration??86400)*48000),rate:1}}}/>}
    <div className="mt-transport mt-row">
      <button type="button" title={playback?ui('Pause'):ui('Play')} aria-label={playback?ui('Pause'):ui('Play')}
        disabled={disabled} data-testid="ex-play" onClick={()=>play(playback?undefined:'shot')}>{playback?<Pause/>:<Play/>}</button>
      {showAll&&<button type="button" title={ui('Play selected shots')} aria-label={ui('Play selected shots')}
        aria-pressed={playback?.mode==='all'} data-testid="ex-play-all" disabled={disabled}
        onClick={()=>play(playback?.mode==='all'?undefined:'all')}><ListVideo/></button>}
      <input type="range" aria-label={ui('Motion playhead')} min={0} max={frames-1} value={frame} disabled={disabled}
        onChange={e=>{play();seek(+e.target.value);}}/>
      <output>{frame} / {frames-1} f</output>
    </div>
    {issue&&<span role="alert">{ui(issue)}</span>}
  </div>;
}
