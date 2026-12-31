import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {Check,Clock3,FileText,LocateFixed,Play,Unlink,Upload} from 'lucide-react';
import {ToggleSwitch} from '../../ui/ToggleSwitch';
import {ui} from '../../i18n';
import {frameToSeconds,type SequenceFps} from '../../models/timebase';
import type {MotionCue} from '../../models/motion';
import {stableHash} from '../../models/sessionAgent';
import {linkedTiming,matchTranscript,readTranscript,syncIssues,syncRange,voiceSample,wordRange,
  type MotionVoice,type TimingSources,type TranscriptRef,type TranscriptWord} from '../../models/motionSync';

export type TranscriptCache=Map<string,{source?:TranscriptRef;words:TranscriptWord[]}>;
export function AudioPreview({voice,frame,playing,fps,speed,problem}:{
  voice:MotionVoice;frame:number;playing:boolean;fps:SequenceFps;speed:number;problem:(s:string)=>void;
}){
  const element=useRef<HTMLAudioElement>(null);
  const pos=voiceSample(voice.ref,frame,fps);
  const inside=pos>=voice.ref.from&&pos<voice.ref.to;
  const rate=voice.ref.rate*speed;
  useLayoutEffect(()=>{
    const el=element.current;
    function sync(){
      if(!playing||!inside)el.pause();
      if(!el.readyState||!inside)return;
      const now=pos/48000;
      if(!playing||Math.abs(el.currentTime-now)>.08)el.currentTime=now;
      if(playing&&el.paused){
        if(rate<.25||rate>4){problem('Listen at normal speed.');return;}
        el.playbackRate=rate;
        void el.play().catch(e=>{if(e.name!=='AbortError')problem('Voice preview unavailable.');});
      }
    }
    sync();
    el.addEventListener('loadedmetadata',sync);
    return ()=>el.removeEventListener('loadedmetadata',sync);
  },[playing,inside,pos,rate,voice.media.url]);
  useEffect(()=>{
    const el=element.current;
    return ()=>el.pause();
  },[voice.media.url]);
  return <audio hidden ref={element} data-testid="motion-voice-preview" src={voice.media.url} preload="metadata"
    onError={()=>problem('Voice preview unavailable.')}/>;
}

type Props={
  key?:string;initialVoice?:string;cue:MotionCue;options:TimingSources;frame:number;fps:SequenceFps;frames:number;speed:number;playing:boolean;
  patch:(p:Partial<MotionCue>,jump?:boolean)=>void;listen:(start:number,end:number)=>void;
  cache:TranscriptCache;frozen:boolean;
};
export function TimingEditor({initialVoice,cue,options,frame,fps,frames,speed,playing,patch,listen,cache,frozen}:Props){
  const {lines,voices}=options;
  const [lineKey,script]=useState(cue.sync?.line?.key??'');
  const [voiceKey,choose]=useState(cue.sync?.voice?.key??initialVoice??'');
  const [error,warn]=useState('');
  const [loading,reading]=useState(false);
  const file=useRef<HTMLInputElement>(null);
  const ref=lines.find(v=>v.ref.key===lineKey);
  const voice=voices.find(v=>v.ref.key===voiceKey);
  const id=voice?.ref.assetId;
  const fileData=cache.get(id);
  const saved=cue.sync?.voice?.assetId===id?cue.sync:undefined;
  const words=fileData?.words??saved?.words;
  const fileRef=fileData?fileData.source:saved?.transcript;
  const entries=React.useMemo(()=>voice&&words?words.filter(w=>syncRange(w,voice.ref,frames,fps)):[],[voice,words,frames,fps]);
  const [indices,select]=useState<[number,number]>(()=>{
    const selection=saved?.words;
    if(!selection?.length)return matchTranscript(entries,ref?.ref.excerpt||cue.text)??[0,0];
    const first=entries.findIndex(w=>w.from===selection[0].from&&w.to===selection[0].to);
    if(first<0)return [0,0];
    const end=first+selection.length-1;
    return [first,entries[end]?.to===selection.at(-1).to?end:first];
  });
  const [i,j]=indices;
  const chosen=entries.slice(i,j+1);
  const range=chosen.length?wordRange(chosen,voice.ref,frames,fps):ref?.range;
  const locked=!!cue.sync?.locked;
  const start=locked?cue.start:range?.start??cue.start;
  const duration=locked?cue.duration:range?.duration??cue.duration;
  const issues=syncIssues(cue,options);
  if(saved?.transcript&&fileData?.source&&saved.transcript.revision!==fileData.source.revision&&
    saved.words?.some(w=>!entries.some(e=>e.from===w.from&&e.to===w.to&&e.text===w.text)))
    issues.push('Transcript changed');
  const transcript=!!voice&&words!==undefined;
  const ready=!loading&&(!lineKey||!!ref)&&(!voiceKey||!!voice)&&(!ref?.outside||!!chosen.length)&&(!transcript||!!chosen.length);
  const sourceText=chosen.map(w=>w.text).join(' ')||ref?.ref.excerpt;
  function accept(text:boolean){
    try{
      const next=linkedTiming(cue,ref?.ref,voice?.ref,chosen,range,text,fileRef);
      warn('');patch(next,true);
    }catch(e){warn(e.message);}
  }
  async function load(input:File){
    if(!input||!voice)return;
    reading(true);warn('');
    try{
      if(input.size>2*1024*1024)throw Error('Check the transcript and its timestamps.');
      const list=readTranscript(await input.text());
      const name=input.name.split(/[\\/]/).at(-1).replace(/[\x00-\x1f\x7f]/g,' ').trim().slice(0,180)||'Transcript';
      cache.set(id,{source:{name,revision:stableHash(JSON.stringify(list))},words:list});
      const visible=list.filter(w=>syncRange(w,voice.ref,frames,fps));
      select(matchTranscript(visible,ref?.ref.excerpt||cue.text)??[0,0]);
    }catch(e){
      cache.set(id,{words:[]});select([0,0]);warn(e.message);
    }finally{reading(false);}
  }
  return <div className="mt-stack mt-sync">
    {issues.length>0&&<div className="mt-caution" role="status">{issues.map(v=>ui(v)).join(' · ')}</div>}
    {lines.length>0&&<label>{ui('Script or beat')}
      <select data-testid="motion-script" value={lineKey} onChange={e=>{
        const selected=lines.find(s=>s.ref.key===e.target.value)?.ref;
        const matching=matchTranscript(entries,selected?.excerpt);
        if(matching)select(matching);
        warn('');script(e.target.value);
      }}>
        <option value="">{ui('Choose a line')}</option>
        {lines.map((l,i)=><option key={i} value={l.ref.key}>{ui(l.group)} · {l.ref.excerpt}</option>)}
      </select>
    </label>}
    <label>{ui('Voice reference')}
      <select data-testid="motion-voice" disabled={loading} value={voiceKey} onChange={e=>{
        choose(e.target.value);select([0,0]);warn('');
      }}>
        <option value="">{ui('None')}</option>
        {voices.map((v,i)=><option key={i} value={v.ref.key}>{ui(v.group)} · {v.media.name}</option>)}
      </select>
    </label>
    {voice&&<>
      <AudioPreview voice={voice} frame={frame} playing={playing&&!frozen} speed={speed} fps={fps} problem={warn}/>
      <input type="file" accept=".srt,.vtt,.json" ref={file} hidden data-testid="motion-transcript"
        onChange={e=>{void load(e.target.files?.[0]);e.target.value='';}}/>
      <button type="button" onClick={()=>file.current?.click()} disabled={loading}
        title={ui('Timed words or subtitles')}><Upload/><span className="mt-file">{fileRef?.name||'SRT · VTT · JSON'}</span></button>
      {entries.length>0&&<div className="mt-stack">
        <select aria-label={ui('First word or caption')} data-testid="motion-word-start" value={i} onChange={e=>{
          const n=+e.target.value;select([n,n]);warn('');
        }}>
          {entries.map((w,n)=><option key={n} value={n}>{(w.from/48000).toFixed(2)}s · {w.text}</option>)}
        </select>
        {entries.length>1&&<select aria-label={ui('Last word or caption')} data-testid="motion-word-end" value={j}
          onChange={e=>{select([i,+e.target.value]);warn('');}}>
          {entries.slice(i,i+64).map((w,n)=><option key={n} value={n+i}>→ {(w.to/48000).toFixed(2)}s · {w.text}</option>)}
        </select>}
      </div>}
      {transcript&&!entries.length&&<small>{ui('No transcript at this shot.')}</small>}
    </>}
    {ref?.outside&&!chosen.length&&<small>{ui('Beat outside this shot.')}</small>}
    {sourceText&&<div className="mt-excerpt">{sourceText}</div>}
    {(ref||voice)&&<div className="mt-row">
      <button type="button" aria-label={ui('Audition cue')} title={ui('Audition cue')} disabled={!ready}
        onClick={()=>listen(start,start+duration)}><Play/>{frameToSeconds(duration,fps).toFixed(2)}s</button>
      <div className="mt-space"/>
      {range&&<button type="button" aria-label={ui('Use timing only')} title={ui('Use timing only')}
        disabled={!ready||locked} onClick={()=>accept(false)}><Clock3/></button>}
      <button type="button" disabled={!ready||loading} data-testid="motion-bind" onClick={()=>accept(!!sourceText)}>
        {sourceText?<FileText/>:<Check/>}{ui('Use cue')}</button>
    </div>}
    {error&&<span role="alert">{ui(error)}</span>}
    <div className="mt-row">
      <button type="button" disabled={locked} aria-label={ui('Start at playhead')} title={ui('Start at playhead')}
        onClick={()=>patch({start:frame,duration:Math.min(cue.duration,frames-frame)})}><LocateFixed/>{frame} f</button>
      {(cue.sync?.voice||cue.sync?.line)&&<button type="button" title={ui('Unlink timing')} aria-label={ui('Unlink timing')}
        onClick={()=>{patch({sync:locked?{locked}:undefined});script('');choose('');warn('');}}><Unlink/></button>}
      <div className="mt-space"/>
      <small>{ui('Lock')}</small>
      <ToggleSwitch label={ui('Lock cue timing')} checked={locked} onChange={locked=>patch({sync:{...cue.sync,locked}})}/>
    </div>
  </div>;
}
