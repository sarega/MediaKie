import {ui} from '../i18n';
import React,{useEffect,useMemo,useRef,useState} from 'react';
import type {ProductionSequence as Sequence,ProductionAsset,SequenceClip,CrossCurve} from '../models/assets';
import {crossfade,cutWarning,editAudioEdge,moveVolumeKeys,neighbour,soundSlots,syncSound,type SoundSlot} from '../models/audioEdit';
import {clipSpeed,isTrackAudible,isTrackLocked} from '../models/sequence';
import {cameraParts} from '../models/takeStack';
import {projectSession} from '../models/sessionPlayback';
import {fpsExact} from '../models/timebase';
import {replacePoints,sampleLane,writeKey,type Point} from '../models/automation';
import {ToggleSwitch} from '../ui/ToggleSwitch';
import {SoundNumber} from './TrackMixer';
import {SoundPeaks} from './SoundPeaks';

const hz=48000,top=28,bottom=106,height=bottom-top;
const cap=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,v));
const label=(v:number)=>(v>0?'+':'')+v+'f';
const btn='min-h-7 rounded-md border border-neutral-700 bg-neutral-800/80 px-2 py-1 text-[11px] text-neutral-100 hover:bg-neutral-700 aria-pressed:border-teal-400 aria-pressed:bg-teal-900 disabled:opacity-40';
type Edge='head'|'tail';
const limits={min:-3600,max:3600};
type Props={
  q:Sequence;id?:string;source?:string;assets:ProductionAsset[];commit:(q:Sequence)=>void;patch:(c:SequenceClip,v:Partial<SequenceClip>)=>void;
  close:()=>void;curves:(time?:number)=>void;notice:(value:string)=>void;
};
export function useSoundEdit(props:Props){
  const {q,id,assets,commit,notice}=props;
  const slots=useMemo(()=>id?soundSlots(q):[],[q,id]);
  const slot=slots.find(s=>s.clip.id===id);
  const prev=slot&&neighbour(slots,slot,'head'),next=slot&&neighbour(slots,slot,'tail');
  const [pair,setPair]=useState(true);
  const [edge,setEdge]=useState<Edge>('head');
  const [curve,setCurve]=useState<CrossCurve>('Equal Power');
  useEffect(()=>{setPair(true);setEdge(prev?'head':'tail');},[id]);
  if(!slot)return;
  const clip=slot.clip;
  const locked=!!clip.locked||isTrackLocked(slot.track,q.trackStates);
  function join(side:Edge){
    const left=side==='head'?prev:slot,right=side==='head'?slot:next;
    if(!left||!right)return;
    const fade=right.clip.audioJoin;
    return {left,right,frames:fade?.frames??0,curve:fade?.curve??curve,
      locked:locked||left.clip.locked||right.clip.locked};
  }
  function attempt(action:()=>Sequence){
    try{commit(action());}
    catch(e){notice((e as Error).message);}
  }
  const move=(side:Edge,n:number)=>editAudioEdge(q,assets,id,side,n,pair);
  const blend=(side:Edge,n:number,c:CrossCurve)=>crossfade(q,assets,join(side).right.clip.id,n,c);
  return {...props,slot,slots,clip,locked,prev,next,pair,setPair,edge,setEdge,curve,setCurve,join,attempt,move,blend};
}
type Edit=NonNullable<ReturnType<typeof useSoundEdit>>;

export function SoundPanel({edit}:{edit:Edit}){
  const {q,assets,slot,clip,pair,setPair,edge,setEdge,setCurve,join,attempt,move,blend,patch,close,curves,locked}=edit;
  const selected=join(edge);
  const cameraMuted=!!clip.bundle?.draft.muteOriginal;
  const soundName=edit.source||assets.find(a=>a.id===(clip.cameraAudio?.assetId??clip.assetId))?.name;
  const label=cameraMuted?'Bundle only · Camera muted':soundName;
  const head=clip.audioEdges?.head??0,tail=clip.audioEdges?.tail??0;
  const hasEdit=!!(head||tail||slot.incoming||slot.outgoing);
  return <aside data-testid="sound-edit-panel" aria-label={ui('Sound edit')} className="studio-scroll h-full min-h-0 space-y-2 overflow-y-auto rounded-xl border border-neutral-800 bg-neutral-900 p-2.5 text-[11px]">
    <div className="flex items-center justify-between gap-1">
      <h3 className="font-semibold text-neutral-100">{ui('Sound edit ·')} <span className="font-mono text-teal-300">{slot.track}</span></h3>
      <button className={btn} type="button" onClick={close}>{ui('Done')}</button>
    </div>
    <div className="flex items-center gap-2">
      <span data-testid="sound-source" title={label} className="min-w-0 flex-1 truncate font-semibold text-teal-200">{label}</span>
      {clip.groupId&&<span className="text-violet-300">{ui('Linked')}</span>}
      {clip.bundle&&<span className="text-violet-300">{ui('Bundle')}</span>}
      <button type="button" className={btn} disabled={locked||!hasEdit} onClick={()=>attempt(()=>syncSound(q,assets,clip.id))}>{ui('Resync')}</button>
    </div>
    <div className="grid grid-cols-2 gap-2">
      {(['head','tail'] as const).map(side=>{
        const v=side==='head'?head:tail;
        return <label key={side} className="space-y-1 text-neutral-300">
          <span className="flex justify-between gap-1">{side==='head'?ui('Start'):ui('End')} {ui('(f)')} <span className="text-teal-300">{v===0?ui('Sync'):v<0?'J-cut':'L-cut'}</span></span>
          <SoundNumber name={'Sound '+side+' frames'} {...limits} disabled={locked} value={v}
            change={n=>{setEdge(side);attempt(()=>move(side,n));}}/>
        </label>;
      })}
    </div>
    <div className="flex items-center justify-between gap-1">{ui('Roll adjacent audio')}
      <ToggleSwitch label={ui('Roll adjacent audio')} checked={pair} onChange={setPair} disabled={locked}/>
    </div>
    <div className="space-y-1.5 border-y border-neutral-700/70 py-2">
      <div className="flex items-center justify-between gap-1">
        <b>{ui('Crossfade')}</b>
        <div className="flex gap-1">{(['head','tail'] as const).map(side=><button type="button" className={btn} key={side}
          aria-pressed={edge===side} disabled={!join(side)} onClick={()=>setEdge(side)}>{side==='head'?ui('In'):ui('Out')}</button>)}</div>
      </div>
      {selected?<><div className="flex items-center gap-1">
        <div className="w-14"><SoundNumber name="Crossfade frames" value={selected.frames} min={0} max={3600}
          disabled={selected.locked} change={n=>attempt(()=>blend(edge,n,selected.curve))}/></div>
        <span>{ui('f')}</span>
        <select aria-label={ui('Crossfade shape')} disabled={selected.locked} className="min-w-0 flex-1 rounded border border-neutral-700 bg-neutral-950 p-1"
          value={selected.curve} onChange={e=>{const c=e.target.value as CrossCurve;setCurve(c);if(selected.frames)attempt(()=>blend(edge,selected.frames,c));}}>
          <option value={'Linear'}>{ui('Linear')}</option><option value={'Equal Power'}>{ui('Equal Power')}</option>
        </select>
      </div>
      <div className="flex items-center gap-2">
        <button type="button" className={btn} disabled={selected.locked}
          onClick={()=>attempt(()=>blend(edge,selected.frames?0:6,selected.curve))}>{selected.frames?ui('Remove'):ui('Add 6f')}</button>
        <span className="min-w-0 flex-1 leading-4 text-amber-200">{cutWarning(selected.left,selected.right,selected.curve)}</span>
      </div></>:<p className="text-neutral-400">{ui('Use two touching clips on this track.')}</p>}
    </div>
    <div className="flex items-center justify-between gap-2">
      <span>{ui('Clip gain · dB')}</span><div className="w-20"><SoundNumber name="Clip gain dB" value={clip.clipGainDb??0}
        max={12} min={-36} step={.1} disabled={locked} change={clipGainDb=>patch(clip,{clipGainDb})}/></div>
    </div>
    <div className="flex items-center gap-1.5"><b>{ui('Volume')}</b><span className="mr-auto text-neutral-400">{clip.volumeKeys?.length??0} {ui('keys')}</span>
      <button type="button" className={btn} onClick={()=>curves()}>{ui('Curves…')}</button>
    </div>
    <p className="text-neutral-400">{ui('Double-click the waveform to add a key. Shift-click points, then drag together. Fades stay in Details. Track faders are in Mixer.')}</p>
    {clip.bundle&&<p className="text-neutral-400">{ui('Gain and volume control camera audio. Cue levels stay in Bundle. Cuts and crossfades include both.')}</p>}
  </aside>;
}

type Viewport={left:number;width:number};
function Tracks({slots,q,assets,project,zoom,active,view}:{slots:SoundSlot[];q:Sequence;assets:ProductionAsset[];
  project:string;zoom:number;active:string;view:Viewport}){
  const projected=useMemo(()=>projectSession(q),[q]);
  const sources=useMemo(()=>new Map(assets.map(a=>[a.id,a])),[assets]);
  return <>{slots.map(s=>{
    const c=s.clip;
    const from=Math.max(view.left-50,s.start*zoom/hz),to=Math.min(view.left+view.width+50,s.end*zoom/hz);
    if(from>=to)return null;
    const selected=c.id===active;
    const dim=c.disabled||c.muted||!isTrackAudible(s.track,q.trackStates);
    const local=projected.audio.filter(a=>(a.audioPart?.clipId??a.id)===c.id);
    const camera=!s.audio&&!c.bundle?.draft.muteOriginal&&sources.get(c.cameraAudio?.assetId??c.assetId)?.kind==='video'?cameraParts(c,s.lo/hz,s):[];
    const parts=[...camera,...local];
    const rows=[...new Set(parts.map(part=>part.id))];
    const name=[...new Set(parts.map(part=>sources.get(part.assetId)?.name).filter(Boolean))].join(' + ')||
      sources.get(c.assetId)?.name;
    return <React.Fragment key={c.id}>
      <div className={'pointer-events-none absolute inset-y-0 border-x '+(selected?'border-teal-300 bg-teal-800/30':'border-teal-800 bg-teal-950/50')}
        style={{left:s.start*zoom/hz,width:(s.end-s.start)*zoom/hz}}/>
      <span className="pointer-events-none absolute top-0.5 truncate text-center text-[10px] font-medium text-teal-100"
        style={{left:from+17,width:Math.max(0,to-from-34)}}>{dim?ui('Muted ·') + ' ':''}{name}{rows.length>1?' · '+rows.length+' ' + ui('layers'):''}</span>
      {parts.map((part,i)=>{
        const asset=sources.get(part.assetId),rate=clipSpeed(part);
        if(!asset||asset.kind==='image')return null;
        const a=Math.max(from,part.offset*zoom),b=Math.min(to,(part.offset+(part.end-part.start)/rate)*zoom);
        if(b<=a)return null;
        return <SoundPeaks key={i} project={project} asset={asset}
          start={part.start+(a/zoom-part.offset)*rate} end={part.start+(b/zoom-part.offset)*rate} left={a} width={b-a}
          dim={dim||part.muted} layer={rows.indexOf(part.id)} layers={rows.length}/>;
      })}
      {s.ramps.map(r=>{
        const width=r.count*zoom/hz;
        return <svg key={r.at} className="pointer-events-none absolute z-[2] text-violet-200" style={{left:r.at*zoom/hz,top,width,height}}
          viewBox="0 0 100 100" preserveAspectRatio="none">
          <path stroke="currentColor" fill="none" strokeWidth={2} vectorEffect="non-scaling-stroke"
            d={Array.from({length:33},(_,i)=>{
              const t=(r.out?32-i:i)/32;
              return (i?'L':'M')+i*100/32+' '+(100-100*(r.curve==='Linear'?t:Math.sin(t*Math.PI/2)));
            }).join(' ')}/>
        </svg>;
      })}
    </React.Fragment>;
  })}</>;
}
const pos=(volume:number)=>bottom-(bottom-top)*volume/2;
type Gesture={x:number;y:number;pointer:number}&({type:'edge'|'fade';edge:Edge;start:number}|{type:'keys';selection:number[]});
type Draft={sequence?:Sequence;keys?:Point[];message:string;error?:boolean};
export const soundLaneHeight=132;
export function SoundLabel({edit}:{edit:Edit}){
  return <div style={{height:soundLaneHeight}} className="flex flex-col items-start justify-center gap-1.5 border-b border-teal-900 bg-teal-950/40 px-2">
    <b className="text-[11px] text-teal-200">{ui('Sound ·')} {edit.slot.track}</b>
    <span className="font-mono text-[10px] text-neutral-300">{label(edit.clip.audioEdges?.head??0)} → {label(edit.clip.audioEdges?.tail??0)}</span>
    <button type="button" onClick={()=>edit.curves()} className={btn}>{ui('Volume ◇')}</button>
    <button type="button" className={btn} onClick={edit.close} aria-label={ui('Close sound edit')}>{ui('Done')}</button>
  </div>;
}

export function SoundLane({edit,zoom,view,project,seek}:{
  key?:string;edit:Edit;zoom:number;view:Viewport;project:string;seek:(time:number)=>void;
}){
  const {q,clip,slot,slots,assets,locked,patch,commit,move,blend,attempt,setEdge,join,curves,notice}=edit;
  const area=useRef<HTMLDivElement>(null),gesture=useRef<Gesture>(),fromGesture=useRef(false);
  const [picked,setPicked]=useState<number[]>([]),[draft,setDraft]=useState<Draft>();
  const [highlight,setHighlight]=useState<Edge>();
  const all=useMemo(()=>draft?.sequence?soundSlots(draft.sequence):slots,[slots,draft?.sequence]);
  const current=all.find(s=>s.clip.id===clip.id)!;
  const original=clip.volumeKeys??[],keys=draft?.keys??original;
  const length=(slot.hi-slot.lo)/hz,origin=slot.lo/hz;
  const left=origin*zoom,right=slot.hi/hz*zoom;
  const lo=Math.max(view.left-10,current.start/hz*zoom),hi=Math.min(view.left+view.width+10,current.end/hz*zoom);
  const width=Math.max(0,hi-lo);
  const samples=Math.ceil(width/3);
  const curve=width?Array.from({length:samples+1},(_,i)=>{
    const x=i*width/samples;
    return (i?'L':'M')+x+' '+pos(sampleLane(keys,(lo+x-left)/zoom,clip.volume));
  }).join(' '):'';
  function begin(e:React.PointerEvent,action:{type:'keys';selection:number[]}|{type:'edge'|'fade';edge:Edge;start:number}){
    if(locked||e.button!==0)return;
    e.stopPropagation();e.preventDefault();
    if(action.type!=='keys'){setEdge(action.edge);setHighlight(action.edge);setPicked([]);}
    fromGesture.current=true;area.current.setPointerCapture(e.pointerId);
    gesture.current={...action,pointer:e.pointerId,x:e.clientX,y:e.clientY};
    notice('');
  }
  function compute(e:React.PointerEvent):Draft|undefined{
    const g=gesture.current;
    if(!g||g.pointer!==e.pointerId)return;
    const frames=(e.clientX-g.x)*fpsExact(q.fps)/zoom;
    try{
      if(g.type==='keys'){
        const delta=Math.round((g.y-e.clientY)/height*200)/100;
        const result=moveVolumeKeys(original,g.selection,frames,delta,length,q.fps);
        const key=result[g.selection[0]];
        return {keys:result,message:result===original?'Select keys':g.selection.length+' × '+Math.round(key.value*100)+'% · '+Math.round(key.time*q.fps)+'f'};
      }
      if(g.type==='edge'){
        const n=g.start+Math.round(frames);
        return {sequence:move(g.edge,n),message:(g.edge==='head'?'Start ':'End ')+label(n)};
      }
      const fade=join(g.edge),n=Math.max(0,g.start+Math.round(frames*2));
      return {sequence:blend(g.edge,n,fade.curve),message:fade.curve+' · '+n+'f'};
    }catch(error){return {message:(error as Error).message,error:true};}
  }
  function finish(e:React.PointerEvent,cancel=false){
    const g=gesture.current;
    if(g?.pointer!==e.pointerId)return;
    const value=cancel?undefined:compute(e);
    gesture.current=undefined;setDraft(undefined);setHighlight(undefined);
    if(!value||Math.hypot(e.clientX-g.x,e.clientY-g.y)<2)return;
    if(value.error)notice(value.message);
    else if(value.sequence)commit(value.sequence);
    else if(value.keys)patch(clip,replacePoints(clip,'volume',value.keys));
  }
  function add(e:React.MouseEvent){
    if(locked||!area.current||fromGesture.current)return;
    const rect=area.current.getBoundingClientRect();
    const time=(e.clientX-rect.left-left)/zoom;
    if(time<0||time>length||e.clientX-rect.left<lo||e.clientX-rect.left>hi)return;
    const value=cap(Math.round((bottom+rect.top-e.clientY)*200/height)/100,0,2);
    const keys=writeKey(clip,'volume',{time,value},q.fps);
    patch(clip,keys);
    setPicked([keys.volumeKeys.findIndex(p=>Math.abs(p.time-time)<=.51/q.fps)]);
  }
  function pointKey(e:React.KeyboardEvent,i:number){
    const selected=picked.includes(i)?picked:[i];
    if(e.key==='Backspace'||e.key==='Delete'){
      e.preventDefault();e.stopPropagation();
      patch(clip,replacePoints(clip,'volume',original.filter((_,i)=>!selected.includes(i)),original[i].value));setPicked([]);
    }else if(e.key.startsWith('Arrow')){
      e.preventDefault();e.stopPropagation();
      const step=e.shiftKey?10:1;
      const next=moveVolumeKeys(original,selected,e.key==='ArrowRight'?step:e.key==='ArrowLeft'?-step:0,
        e.key==='ArrowUp'?step/100:e.key==='ArrowDown'?-step/100:0,length,q.fps);
      patch(clip,replacePoints(clip,'volume',next));
    }else if(e.key==='Enter'){e.preventDefault();e.stopPropagation();curves(original[i].time);}
  }
  useEffect(()=>{setPicked(old=>old.filter(i=>original[i]));},[clip.volumeKeys]);
  return <div ref={area} className="relative touch-none overflow-hidden border-b border-teal-800/70 bg-neutral-950"
    style={{height:soundLaneHeight}} data-testid="sound-lane" aria-label={ui('Expanded audio waveform')}
    onPointerDown={e=>{fromGesture.current=false;e.stopPropagation();}} onPointerMove={e=>{if(gesture.current)setDraft(compute(e));}}
    onPointerUp={e=>finish(e)} onLostPointerCapture={e=>finish(e,true)} onPointerCancel={e=>finish(e,true)}
    onDoubleClick={add} onClick={e=>{
      e.stopPropagation();
      if(!fromGesture.current&&e.target===e.currentTarget&&!draft){setPicked([]);seek((e.clientX-e.currentTarget.getBoundingClientRect().left)/zoom);}
    }}>
    <Tracks slots={all.filter(s=>s.track===slot.track)} q={draft?.sequence??q} assets={assets} active={clip.id} zoom={zoom} view={view} project={project}/>
    {width>0&&<svg width={width} height={soundLaneHeight} style={{left:lo}} className="pointer-events-none absolute top-0 z-[3]">
      <path d={'M0 '+pos(1)+' H'+width} fill="none" stroke="#99f6e4" strokeOpacity=".5" strokeDasharray="3 5"/>
      <path d={curve} fill="none" stroke="#171717" strokeWidth={4} opacity=".5"/>
      <path d={curve} fill="none" stroke="#fcd34d" strokeWidth={2}/>
    </svg>}
    {(['head','tail'] as const).map(side=>{
      const head=side==='head',offset=clip.audioEdges?.[side]??0;
      const fade=join(side),marker=head?left:right;
      const at=marker+(current.clip.audioEdges?.[side]??0)*zoom/fpsExact(q.fps);
      const name=head?'start':'end';
      const keyChange=(e:React.KeyboardEvent,action:(delta:number)=>void)=>{
        if(!['ArrowLeft','ArrowRight'].includes(e.key))return;
        e.stopPropagation();e.preventDefault();setEdge(side);
        action((e.key==='ArrowLeft'?-1:1)*(e.shiftKey?5:1));
      };
      return <React.Fragment key={side}>
        <div className="pointer-events-none absolute inset-y-0 z-[4] border-l border-dashed border-white/65" style={{left:marker}}/>
        {Math.abs(at-marker)>1&&<span className="pointer-events-none absolute bottom-1 h-1 rounded bg-teal-300" style={{left:Math.min(at,marker),width:Math.abs(at-marker)}}/>}
        {fade&&<button type="button" className="absolute top-0 z-[7] h-6 min-w-8 cursor-ew-resize touch-none rounded bg-violet-800 px-1 font-mono text-[11px] text-violet-50 hover:bg-violet-600 disabled:opacity-40"
          style={{left:Math.max(0,at-16)}} disabled={fade.locked} aria-label={ui('Drag') + ' '+name+' ' + ui('crossfade')} title={ui('Drag right to widen the crossfade, left to shorten')}
          onPointerDown={e=>begin(e,{type:'fade',edge:side,start:fade.frames})} onDoubleClick={e=>e.stopPropagation()}
          onKeyDown={e=>keyChange(e,d=>attempt(()=>blend(side,Math.max(0,fade.frames+d),fade.curve)))}
          onClick={()=>setEdge(side)}>{fade.frames?fade.frames+ui('f'):'╳'}</button>}
        <button type="button" aria-label={ui('Drag sound') + ' '+name} disabled={locked}
          className={'absolute bottom-0 z-[7] h-6 min-w-9 cursor-ew-resize touch-none rounded-t px-1.5 font-mono text-[11px] font-semibold text-teal-950 hover:bg-teal-100 disabled:opacity-50 '+(highlight===side?'bg-white':'bg-teal-300')}
          style={{left:at,transform:head?'':'translateX(-100%)'}} title={ui('Drag sound') + ' '+name+' ' + ui('by frames')}
          onPointerDown={e=>begin(e,{type:'edge',edge:side,start:offset})} onDoubleClick={e=>e.stopPropagation()}
          onKeyDown={e=>keyChange(e,d=>attempt(()=>move(side,offset+d)))} onClick={()=>setEdge(side)}>
          {head?'‹ ':''}{label(current.clip.audioEdges?.[side]??0)}{head?'':' ›'}
        </button>
      </React.Fragment>;
    })}
    {keys.map((p,i)=>{
      const x=left+p.time*zoom;
      if(x<lo-1||x>hi+1)return null;
      const active=picked.includes(i);
      return <button type="button" key={i} aria-pressed={active} disabled={locked} aria-label={ui('Volume point') + ' '+(i+1)}
        title={Math.round(p.value*100)+'% · '+Math.round(p.time*q.fps)+ui('f')}
        className="absolute z-[6] grid h-6 w-6 cursor-move touch-none place-items-center rounded-full focus-visible:outline focus-visible:outline-amber-200"
        style={{left:x-12,top:pos(p.value)-12}} onKeyDown={e=>pointKey(e,i)}
        onPointerDown={e=>{
          const multi=e.shiftKey||e.metaKey||e.ctrlKey;
          const next=multi?(active?picked.filter(k=>k!==i):[...picked,i]):active?picked:[i];
          setPicked(next);
          if(next.includes(i))begin(e,{type:'keys',selection:next});
        }} onContextMenu={e=>{e.preventDefault();e.stopPropagation();curves(p.time);}}
        onDoubleClick={e=>{e.stopPropagation();curves(p.time);}}>
        <span className={'h-3 w-3 rounded-full border-2 border-neutral-900 '+(active?'bg-yellow-300 ring-2 ring-white':'bg-amber-100')}/>
      </button>;
    })}
    {draft&&<div className={'pointer-events-none absolute top-0 z-[10] rounded bg-neutral-950/95 px-2 py-1 text-[11px] '+(draft.error?'text-amber-300':'text-teal-100')}
      style={{left:view.left+8,maxWidth:view.width-16}}>{draft.message}</div>}
  </div>;
}
