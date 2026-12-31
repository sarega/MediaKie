import {Volume2,VolumeX} from 'lucide-react';
import {ui} from '../i18n';
import React,{useEffect,useRef,useState} from 'react';
import type {ProductionSequence as Sequence,TrackState} from '../models/assets';
import {meterTracks,routes,type LiveMeters,type MixReading,type StripReading} from '../models/audioEdit';
import {audioTrackCountFor,overlayTrackCountFor,underlayTrackCountFor,videoTrackKey} from '../models/sequence';
import {audioTrackKey,departmentFor} from '../models/sessionPlayback';
import {ToggleSwitch} from '../ui/ToggleSwitch';

const btn='rounded-md bg-neutral-800 px-2 py-1.5 font-medium text-neutral-200 hover:bg-neutral-700 disabled:opacity-40';
const field='min-w-0 rounded border border-neutral-700 bg-neutral-950 px-1 py-1 font-mono tabular-nums text-neutral-100 disabled:opacity-50';
const cap=(n:number,low:number,high:number)=>Math.max(low,Math.min(n,high));
export function SoundNumber({name,value,min,max,step=1,disabled,change}:{name:string;value:number;min:number;max:number;
  step?:number;disabled?:boolean;change:(n:number)=>void}){
  const [text,setText]=useState<string>();
  const escape=useRef(false);
  return <input aria-label={name} type="number" className={field+' w-full select-text text-right'} disabled={disabled}
    min={min} max={max} step={step} value={text??Number(value.toFixed(3))}
    onFocus={e=>{escape.current=false;e.target.select();}}
    onChange={e=>setText(e.target.value)}
    onKeyDown={e=>{
      if(e.key==='Enter'||e.key==='Escape'){
        e.stopPropagation();escape.current=e.key==='Escape';e.currentTarget.blur();
      }
    }}
    onBlur={()=>{
      if(!escape.current&&text?.trim()&&Number.isFinite(Number(text))){
        const n=Number((Math.round(cap(Number(text),min,max)/step)*step).toFixed(4));
        if(n!==value)change(n);
      }
      setText(undefined);
    }}/>;
}

type Props={
  project:string;revision:number;sequence:Sequence;playback:Sequence;realtime:boolean;live:React.MutableRefObject<LiveMeters>;
  range?:{from:number;to:number};close:()=>void;
  change:(key:string,state:TrackState)=>void;preview:(key?:string,state?:TrackState)=>void;
  duck:(on:boolean)=>void;
};
const db=(x:number)=>x==null?'—':x.toFixed(1);
function Meter({track,reading,realtime}:{track:string;reading?:StripReading;realtime:boolean}){
  return <div className="space-y-0.5" aria-label={track+' ' + ui('levels')}>
    <div className="flex items-center gap-1">
      <div className="relative h-2 min-w-0 flex-1 overflow-hidden rounded-sm bg-neutral-950">
        <div className="absolute inset-0 bg-gradient-to-r from-emerald-600 via-emerald-400 to-yellow-300" data-meter={track}
          style={{clipPath:'inset(0 '+(!realtime&&reading?.peak!=null?cap(-reading.peak/60*100,0,100):100)+'% 0 0)',transition:'clip-path 60ms linear'}}/>
        <i className="absolute inset-y-0 left-[90%] w-px bg-neutral-600"/>
      </div>
      <span data-level={track} className="w-12 text-right font-mono text-[11px] tabular-nums text-neutral-300">{realtime?'−∞':ui('Peak')}</span>
    </div>
    {reading&&<div className="flex justify-between gap-2 font-mono text-[10px] tabular-nums text-neutral-300" data-testid={'levels-'+track}>
      <span className={reading.peak>=0&&reading.peak!=null?'text-red-300':''}>{db(reading.peak)} dBTP</span><span>{db(reading.lufs)} LUFS-I</span>
    </div>}
  </div>;
}

function StripControl({track,label,value,stage,update,locked}:{key?:string;track:string;label:'Fader'|'Pan';value:number;locked:boolean;
  stage:(n?:number)=>void;update:(n:number)=>void}){
  const [draft,setDraft]=useState<number>();
  const active=useRef(false);
  const fader=label==='Fader',min=fader?0:-100,max=fader?200:100;
  const shown=draft??value,name=track+' '+ui(label).toLowerCase();
  const finish=(cancel:boolean)=>{
    if(!active.current)return;
    active.current=false;
    if(!cancel&&draft!=null)update(draft);
    setDraft(undefined);stage();
  };
  return <div className="grid grid-cols-[2.2rem_minmax(0,1fr)_3.7rem] items-center gap-2">
    <span className="text-neutral-400">{ui(label)}</span>
    <input type="range" aria-label={name} title={fader?ui('Track fader % · double-click for unity'):ui('Stereo balance · double-click to centre')}
      className="h-6 w-full min-w-0 accent-teal-400" min={min} max={max} step={1} value={shown} disabled={locked}
      onDoubleClick={()=>update(fader?100:0)}
      onPointerDown={e=>{active.current=true;e.currentTarget.setPointerCapture?.(e.pointerId);}}
      onPointerUp={()=>finish(false)} onLostPointerCapture={()=>finish(false)} onPointerCancel={()=>finish(true)}
      onKeyDown={e=>{if(e.key==='Escape')finish(true);}}
      onChange={e=>{const n=Number(e.target.value);if(!active.current){update(n);return;}setDraft(n);stage(n);}}/>
    <SoundNumber name={name+' value'} min={min} max={max} disabled={locked} value={shown} change={update}/>
  </div>;
}

export function TrackMixer({project,revision,sequence:q,playback,range,realtime,live,close,change,preview,duck}:Props){
  const [result,setResult]=useState<MixReading>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const pending=useRef<AbortController>();
  const root=useRef<HTMLElement>(null);
  const strips=[...Array.from({length:Math.max(audioTrackCountFor(q),audioTrackCountFor(playback))},(_,i)=>'A'+(i+1)),'V1',
    ...Array.from({length:Math.max(overlayTrackCountFor(q),overlayTrackCountFor(playback))},(_,i)=>videoTrackKey(i)),
    ...Array.from({length:Math.max(underlayTrackCountFor(q),underlayTrackCountFor(playback))},(_,i)=>videoTrackKey(-i-1))];
  // Native levels are transient. Never enqueue state or rebuild the editor
  // (or a preview recipe) when the meter moves.
  useEffect(()=>{
    if(!realtime)return;
    const nodes=Array.from(root.current.querySelectorAll<HTMLElement>('[data-meter]'),(bar:HTMLElement)=>{
      const track=bar.dataset.meter!;
      return {bar,label:root.current.querySelector<HTMLElement>('[data-level="'+track+'"]'),index:meterTracks.indexOf(track),peak:0};
    });
    const timer=window.setInterval(()=>{
      const {master,strips,stamp}=live.current;
      for(const n of nodes){
        const current=performance.now()-stamp>250?0:(n.index<0?Math.max(0,...master):strips[n.index]??0);
        n.peak=Math.max(current,n.peak*.75);
        n.bar.dataset.peak=String(current);
        const level=n.peak>.001?20*Math.log10(n.peak):-Infinity;
        n.bar.style.clipPath='inset(0 '+cap(-level/60*100,0,100)+'% 0 0)';
        n.label.textContent=level===-Infinity?'−∞':level.toFixed(1);
        n.label.style.color=level>=0?'#fca5a5':level>=-6?'#fde68a':'#d4d4d4';
      }
    },50);
    return ()=>clearInterval(timer);
  },[live,realtime,strips.join()]);
  const stamp=React.useMemo(()=>JSON.stringify([project,playback,range]),[project,playback,range?.from,range?.to]);
  useEffect(()=>{
    setResult(undefined);setBusy(false);setError('');
    return ()=>{pending.current?.abort();pending.current=undefined;};
  },[stamp]);
  useEffect(()=>()=>preview(),[]);
  async function measure(marked:boolean){
    const controller=new AbortController();
    pending.current=controller;
    setBusy(true);setError('');
    try{
      const response=await fetch('/api/projects/'+encodeURIComponent(project)+'/sequence/meters',{
        method:'POST',headers:{'Content-Type':'application/json'},signal:controller.signal,
        body:JSON.stringify({sequence:playback,revision,range:marked?range:undefined})
      });
      const body=await response.json();
      if(!response.ok||!body.strips)throw Error(body.error||'Unable to measure this mix.');
      if(!controller.signal.aborted)setResult(body);
    }catch(e){if(!controller.signal.aborted)setError((e as Error).message);}
    finally{if(pending.current===controller){pending.current=undefined;setBusy(false);}}
  }
  return <aside ref={root} data-testid="track-mixer" aria-label={ui('Track mixer')}
    className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-neutral-800 bg-neutral-900 text-[11px]">
    <div className="space-y-1 border-b border-neutral-700/80 bg-neutral-950/70 px-2.5 pb-2 pt-1.5">
      <div className="flex items-center justify-between gap-1">
        <h3 className="text-sm font-semibold">{ui('Mixer')}</h3>
        <span className="text-[10px] text-teal-300">{realtime?ui('Live · dBFS'):ui('Pre-master')}</span>
        <button type="button" aria-label={ui('Close mixer')} onClick={close} className={btn}>{ui('Done')}</button>
      </div>
      <div className="flex items-center gap-1">
        <span className="mr-auto font-semibold">{ui('Master')}</span>
        {busy?<button type="button" className={btn} onClick={()=>pending.current?.abort()}>{ui('Cancel scan')}</button>:<>
          <button type="button" className={btn} aria-label={ui('Measure full mix')} onClick={()=>void measure(false)}>{ui('Measure LUFS')}</button>
          {range&&<button type="button" className={btn} aria-label={ui('Measure In to Out')} onClick={()=>void measure(true)}>I–O</button>}
        </>}
      </div>
      <Meter track="Master" realtime={realtime} reading={result?.strips.Master}/>
      {error&&<div role="alert" className="max-h-14 overflow-auto break-words text-amber-300">{ui(error)}</div>}
      {result&&<p className="text-[10px] text-neutral-400">{(result.from/48000).toFixed(2)}–{(result.to/48000).toFixed(2)} {ui('s ·')} {result.ducked?ui('Ducked'):ui('Pre-limiter')} · {result.to-result.from<19200?ui('LUFS needs 0.4 s'):ui('Pre-normalization')}</p>}
    </div>
    <div className="studio-scroll min-h-0 flex-1 divide-y divide-neutral-800 overflow-y-auto">
      {strips.map(key=>{
        const state=q.trackStates?.[key]??{},locked=!!state.locked;
        const audio=key.startsWith('A');
        const roles=new Set(playback.audio.filter(a=>audioTrackKey(a)===key).map(a=>departmentFor(a,playback)??(key==='A1'?'Music':'Voice')));
        const implicit=roles.size>1?'Mixed':roles.values().next().value??(key==='A1'?'Music':'Voice');
        const toggle=(k:'muted'|'solo')=>change(key,{[k]:!state[k]});
        const set=(k:'fader'|'pan',n:number)=>({[k]:k==='fader'?n/100:n});
        return <section key={key} aria-label={key+' ' + ui('strip')} className="space-y-1 p-2.5">
          <div className="flex items-center gap-1.5">
            <b title={state.label} className="font-mono text-xs text-teal-200">{key}</b>
            {audio?<select className={field+' flex-1 font-sans text-[11px]'} value={state.department??''} aria-label={key+' ' + ui('routing')}
              disabled={locked} onChange={e=>change(key,{department:(e.target.value||undefined) as TrackState['department']})}>
              <option value="">{ui('Auto ·')} {ui(implicit)}</option>
              {routes.map(role=><option key={role} value={role}>{ui(role)} · {role==='Dialogue'?'DX':role==='Music'?'MX':'FX'}</option>)}
            </select>:<span className="min-w-0 flex-1 truncate text-neutral-400" title={ui('Camera audio stays on DX. Bundle cues retain their roles.')}>{ui('Camera · DX')}</span>}
            <button type="button" aria-pressed={!!state.muted} aria-label={ui('Mute') + ' '+key} title={state.muted?ui('Unmute {0} audio',key):ui('Mute {0} audio',key)} className={btn+' aria-pressed:bg-red-800'} onClick={()=>toggle('muted')}>{state.muted?<VolumeX size={14}/>:<Volume2 size={14}/>}</button>
            <button type="button" aria-pressed={!!state.solo} aria-label={ui('Solo') + ' '+key} className={btn+' aria-pressed:bg-amber-700'} onClick={()=>toggle('solo')}>S</button>
          </div>
          {(['fader','pan'] as const).map(k=><StripControl key={k} track={key} label={k==='pan'?'Pan':'Fader'}
            value={k==='pan'?state.pan??0:(state.fader??1)*100} locked={locked}
            stage={n=>n===undefined?preview():preview(key,set(k,n))} update={n=>change(key,set(k,n))}/>)}
          <Meter track={key} realtime={realtime} reading={result&&(result.strips[key]??{lufs:null,peak:null})}/>
        </section>;
      })}
      <div className="space-y-1.5 p-2.5 text-neutral-300">
        <div className="flex items-center justify-between gap-1">{ui('Duck music')}<ToggleSwitch label={ui('Duck music in mixer')} checked={!!q.audioMix?.duckMusicUnderVoice} onChange={duck}/></div>
        <p>{ui('Fader in %. Double-click for unity or centre. Strip readings are before ducking.')}</p>
        <p>{ui('Guides stay out of delivery. M&E contains FX and MX. Camera audio stays out of M&E.')}</p>
      </div>
    </div>
  </aside>;
}
