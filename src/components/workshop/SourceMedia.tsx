import React,{useEffect,useRef,useState} from 'react';
import {FileVideo,Headphones,ImagePlus,Images,LoaderCircle,Upload} from 'lucide-react';
import {ui} from '../../i18n';
import {ToggleSwitch} from '../../ui/ToggleSwitch';
import type {ProductionAsset,ProductionSequence} from '../../models/assets';
import {cueSpan} from '../../models/productionSession';
import {sequenceDuration,sequenceLayout} from '../../models/sequence';
import {frameToSeconds,frameToTimecode,fpsFfmpegString,migrateSequenceFps,secondsToFrame} from '../../models/timebase';
import {timingText,validSample,type RangeMode,type SampleRequest,type SourceSpan} from '../../models/workshopSources';
import {captureSource,localMedia,mediaIssue,type Capture} from './sourceCapture';

function PreviewFile({file}:{file:File}){
  const [url,show]=useState('');
  useEffect(()=>{const value=URL.createObjectURL(file);show(value);return ()=>URL.revokeObjectURL(value);},[file]);
  if(!url)return null;
  return file.type.startsWith('image/')?<img src={url} alt={file.name}/>:
    file.type.startsWith('video/')?<video src={url} controls playsInline/>:<audio src={url} controls/>;
}
export function SavedRange({span,assets}:{span:SourceSpan;assets:ProductionAsset[]}){
  const byId=(id:string)=>assets.find(a=>a.id===id&&localMedia(a));
  const outputs=[...span.frames,span.movieId,span.audioId].filter(Boolean);
  return <>
    <small>{timingText(span)}</small>
    <div className="wr-preview">{outputs.map(id=>{
      const a=byId(id);
      return !a?<span className="dw-warning" key={id}>{ui('Missing media')}</span>:
        a.kind==='image'?<img key={id} src={a.url} alt={a.name}/>:a.kind==='audio'?
          <audio key={id} controls src={a.url}/>:<video key={id} src={a.url} controls playsInline/>;
    })}</div>
    <small>{ui('From')} · {span.sourceIds.map(id=>byId(id)?.name||ui('Missing media')).join(', ')}</small>
    {span.camera&&<small>{ui('Camera sound is a separate local copy.')}</small>}
  </>;
}
type Props={
  incoming?:SampleRequest;
  assets:ProductionAsset[];q:ProductionSequence;projectId:string;prepare:()=>Promise<number>;
  importFile:(file:File)=>Promise<ProductionAsset>;preview?:Capture;onPreview:(c?:Capture)=>void;
  onKind:(audio:boolean,name:string)=>void;onExcerpt:(text:string)=>void;disabled:boolean;
  onBusy:(value:boolean)=>void;error:(s:string)=>void;
};
export function SourceMedia({assets,incoming,q,projectId,prepare,importFile,preview,onPreview,onKind,onExcerpt,disabled,onBusy,error}:Props){
  const library=assets.filter(a=>['audio','video'].includes(a.kind)&&localMedia(a));
  const input=useRef<HTMLInputElement>(),player=useRef<HTMLMediaElement>(),cancel=useRef<AbortController>();
  const mounted=useRef(false);
  const [value,select]=useState('');
  const [mode,change]=useState<RangeMode>('frame');
  const [camera,include]=useState(false);
  const [from,start]=useState(0),[to,end]=useState(1);
  const asset=library.find(a=>value==='library/'+a.id);
  const cue=q.audio.find(a=>value==='cue/'+a.id);
  const sound=!!cue||asset?.kind==='audio';
  const fps=asset?.metadata.fps?migrateSequenceFps(asset.metadata.fps):q.fps;
  const savedShots=value==='v1'?sequenceLayout(q.clips,q.fps):[];
  const bounds=cue?cueSpan(cue):{from:0,to:value==='v1'?Math.round(sequenceDuration(q.clips,q.fps)*q.fps):
    asset?.metadata.duration?sound?Math.round(asset.metadata.duration*48000):secondsToFrame(asset.metadata.duration,fps):0};
  const single=!sound&&mode==='frame';
  const out=single?from+1:to;
  const sample:SampleRequest={
    origin:cue?'cue':asset?'library':'v1',...(asset||cue?{id:cue?.id??asset.id}:{}),mode:sound?'sound':mode,from,to:out,
    ...(sound?{}:{fps}),camera:!sound&&mode==='clip'&&camera,
  };
  const valid=value&&(asset||cue||value==='v1')&&validSample(sample)&&from>=bounds.from&&(!bounds.to||out<=bounds.to);
  const clear=()=>{onPreview();error('');};
  useEffect(()=>{
    mounted.current=true;
    if(incoming){
      choose(incoming.origin==='v1'?'v1':incoming.origin+'/'+incoming.id);
      start(incoming.from);end(incoming.to);change(incoming.mode);
    }
    return ()=>{mounted.current=false;cancel.current?.abort();};
  },[]);
  function choose(next:string,added?:ProductionAsset){
    const a=added||library.find(x=>'library/'+x.id===next);
    const line=q.audio.find(x=>'cue/'+x.id===next);
    const audio=!!line||a?.kind==='audio';
    clear();select(next);include(false);change(audio?'sound':'frame');
    const length=a?.metadata.duration??0;
    start(line?cueSpan(line).from:0);
    end(line?cueSpan(line).to:next==='v1'?Math.max(1,Math.round(sequenceDuration(q.clips,q.fps)*q.fps)):
      length?audio?Math.round(length*48000):secondsToFrame(length,a.metadata.fps||q.fps):audio?48000:Math.ceil(q.fps));
    onKind(audio,a?.name||line?.cue?.text||assets.find(v=>v.id===line?.assetId)?.name||(next?ui('Timeline V1'):''));
  }
  async function upload(file?:File){
    if(!file||disabled)return;
    onBusy(true);error('');
    try{
      const result=await importFile(file);
      if(mounted.current)choose('library/'+result.id,result);
    }catch(e){if(mounted.current)error(e.message);}
    finally{if(mounted.current)onBusy(false);}
  }
  async function build(){
    if(!valid||disabled)return;
    player.current?.pause();
    const task=new AbortController();cancel.current=task;onBusy(true);error('');
    try{
      const revision=await prepare();
      if(task.signal.aborted)return;
      const result=await captureSource(projectId,revision,sample,task.signal);
      if(mounted.current)onPreview(result);
    }catch(e){if(mounted.current&&!task.signal.aborted)error(e.message||mediaIssue);}
    finally{if(mounted.current){cancel.current=undefined;onBusy(false);}}
  }
  const pickedPreview=preview&&JSON.stringify(preview.sample)===JSON.stringify(sample);
  const clock=(tick:number)=>sound?(tick/48000).toFixed(6)+' s':frameToTimecode(tick,fps);
  const mark=(last=false)=>{
    const pos=player.current?.currentTime||0;
    const tick=sound?Math.round(pos*48000):Math.floor(pos/frameToSeconds(1,fps)+1e-5);
    clear();
    if(last)end(Math.min(bounds.to||Infinity,tick+(sound?0:1)));
    else start(Math.min((bounds.to||Infinity)-1,tick));
  };
  return <>
    <label>{ui('Local source')}
      <select data-testid="reference-media" value={value} disabled={disabled} onChange={e=>choose(e.target.value)}>
        <option value="">{ui('Choose a clip or cue…')}</option>
        {q.clips.length>0&&<option value="v1">{ui('Timeline V1')}</option>}
        {q.audio.map((line,i)=><option key={line.id} value={'cue/'+line.id}>
          {ui('Audio {0}',i+1)} · {line.cue?.text||assets.find(a=>a.id===line.assetId)?.name}
        </option>)}
        {library.map(a=><option key={a.id} value={'library/'+a.id}>{a.kind==='audio'?ui('Audio'):ui('Video')} · {a.name}</option>)}
      </select>
    </label>
    {!value&&<>
      <input type="file" hidden ref={input} data-testid="reference-import" accept="video/mp4,video/webm,video/quicktime,audio/mpeg,audio/wav,audio/x-wav,audio/mp4,audio/flac,audio/ogg"
        onChange={e=>{const file=e.target.files[0];e.target.value='';void upload(file);}}/>
      <button type="button" disabled={disabled} onClick={()=>input.current.click()}><Upload size={16}/>{ui('Import audio or video to Library')}</button>
      <p className="dw-help">{ui('Imported originals stay in this project even if you cancel. No upload to an assistant.')}</p>
    </>}
    {value&&<>
      {value==='v1'&&<>
        <small>{ui('Saved V1 only. Select adjacent normal-speed shots with straight cuts.')}</small>
        <select value="" disabled={disabled} aria-label={ui('Use shot bounds')} data-testid="reference-shot" onChange={e=>{
          if(!e.target.value)return;
          const loc=savedShots[Number(e.target.value)];
          clear();start(Math.round(loc.offset*q.fps));end(Math.round((loc.offset+loc.duration)*q.fps));
        }}>
          <option value="">{ui('Use shot bounds')}</option>
          {savedShots.map(({clip,offset,duration},i)=><option key={clip.id} value={String(i)}>
            {i+1} · {Math.round(offset*q.fps)}–{Math.round((offset+duration)*q.fps)} · {assets.find(a=>a.id===clip.assetId)?.name}
          </option>)}
        </select>
      </>}
      {cue?.cue?.text&&<button type="button" onClick={()=>onExcerpt(cue.cue.text)} disabled={disabled}>{ui('Copy cue text for review')}</button>}
      {asset&&<div className="wr-player" key={asset.id} hidden={pickedPreview}>
        {sound?<audio ref={el=>{player.current=el;}} src={asset.url} controls preload="metadata"/>:
          <video ref={el=>{player.current=el;}} src={asset.url} muted controls playsInline preload="metadata"/>}
        <div className="dw-row">
          <button type="button" disabled={disabled} onClick={()=>mark()}>{ui('Mark In')}</button>
          {!single&&<button type="button" disabled={disabled} onClick={()=>mark(true)}>{sound?ui('Mark Out'):ui('Include this frame')}</button>}
        </div>
      </div>}
      {pickedPreview&&<>
        <div className="wr-preview" data-testid="reference-preview">
          {preview.parts.map(p=><React.Fragment key={p.type}><PreviewFile file={p.file}/></React.Fragment>)}
        </div>
        <small>{ui('Adding this reference also saves the preview files in your Library.')}</small>
        <button type="button" disabled={disabled} onClick={clear}>{ui('Change selection')}</button>
      </>}
      {!sound&&!pickedPreview&&<div className="wr-tabs" role="group" aria-label={ui('Picture selection')}>
        {(['frame','pair','clip'] as const).map(m=><button key={m} type="button" disabled={disabled} data-reference-mode={m}
          aria-pressed={mode===m} onClick={()=>{clear();include(false);change(m);}}>
          {m==='frame'?<><ImagePlus size={15}/>{ui('One frame')}</>:m==='pair'?<><Images size={15}/>{ui('First + last')}</>:
            <><FileVideo size={15}/>{ui('Clip')}</>}
        </button>)}
      </div>}
      <small>{sound?ui('48 kHz samples'):ui('Projected frames · {0} fps',fpsFfmpegString(fps))}
        {bounds.to>0&&' · ['+bounds.from+', '+bounds.to+')'}</small>
      {sound&&!pickedPreview&&<div className="wr-bounds">
        <label>{ui('In (seconds)')}<input disabled={disabled} data-testid="reference-in-seconds" type="number" step="0.001" min={bounds.from/48000}
          value={Number.isFinite(from)?Number((from/48000).toFixed(6)):''} onChange={e=>{clear();start(Math.round(e.target.valueAsNumber*48000));}}/></label>
        <label>{ui('Out (seconds)')}<input disabled={disabled} data-testid="reference-out-seconds" type="number" step="0.001" max={bounds.to/48000||undefined}
          value={Number.isFinite(to)?Number((to/48000).toFixed(6)):''} onChange={e=>{clear();end(Math.round(e.target.valueAsNumber*48000));}}/></label>
      </div>}
      <div className="wr-bounds">
        <label>{single?ui('Frame'):ui('In')}<input disabled={disabled} data-testid="reference-in" type="number" step="1" min={bounds.from}
          max={bounds.to?bounds.to-1:undefined} value={Number.isFinite(from)?from:''} onChange={e=>{clear();start(e.target.valueAsNumber);}}/></label>
        {!single&&<label>{ui('Out (exclusive)')}<input disabled={disabled} data-testid="reference-out" type="number" step="1" min={Number.isFinite(from)?from+1:undefined}
          max={bounds.to||undefined} value={Number.isFinite(to)?to:''} onChange={e=>{clear();end(e.target.valueAsNumber);}}/></label>}
      </div>
      {valid?<small>{clock(from)}{!single&&' → '+clock(out)}{!sound&&!single&&' · '+ui('Last frame {0}',out-1)}</small>:
        <small className="dw-warning">{ui('Check the reference source and choose a range up to two minutes.')}</small>}
      {!sound&&mode==='clip'&&<div className="wa-allow">
        <span>{ui('Also copy camera sound')}</span>
        <ToggleSwitch label={ui('Also copy camera sound')} checked={camera} disabled={disabled} onChange={on=>{clear();include(on);}}/>
      </div>}
      {!pickedPreview&&<button type="button" data-testid="prepare-reference" disabled={disabled||!valid} onClick={build}>
        {disabled?<LoaderCircle className="animate-spin" size={15}/>:sound?<Headphones size={15}/>:<FileVideo size={15}/>}{ui('Preview selection')}
      </button>}
      {disabled&&cancel.current&&<button type="button" onClick={()=>cancel.current.abort()}>{ui('Stop preview')}</button>}
    </>}
  </>;
}
