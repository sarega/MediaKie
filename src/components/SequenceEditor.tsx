import {ToggleSwitch} from '../ui/ToggleSwitch';
import React, {useEffect,useState,useRef} from 'react';
import type {AssetKind, ProductionAsset, ProductionStudio, SequenceClip} from '../models/assets';
import {MediaThumbnail,thumbnailUrl} from './MediaThumbnail';
import {readMediaMetadata} from '../models/mediaMetadata';
import {RevealInFinder} from './RevealInFinder';
import {sequenceLayout,sequenceFrameAt,trimClip,splitSequence,timelineTimecode,timelineRuler,preservesLockedClips} from '../models/sequence';

type Sequence = ProductionStudio['sequence'];
type Props = {
  projectId:string;
  revision:number;
  assets: ProductionAsset[];
  sequence: Sequence;
  onChange: (sequence:Sequence) => void;
  onAppendApproved?: () => void;
};

const field = 'rounded-lg border border-neutral-700 bg-neutral-950 px-2 py-2 text-sm';
const button = 'rounded-lg border border-neutral-700 px-2 py-1.5 text-xs hover:bg-neutral-800 disabled:opacity-40';

export function SequenceEditor({projectId,revision,assets,sequence,onChange,onAppendApproved}:Props) {
  const [libraryOpen,setLibraryOpen]=useState(()=>{try{return localStorage.getItem('mediakie-editor-library-collapsed')!=='1';}catch{return true;}});
  const [query,setQuery] = useState('');
  const [sort,setSort]=useState('newest');
  const filename=(asset:ProductionAsset)=>asset.url.split(/[?#]/)[0].split('/').at(-1)||asset.name;
  const [kind,setKind] = useState<AssetKind|'all'>('all');
  const [previewId,setPreviewId] = useState('');
  const [libraryPreview,setLibraryPreview]=useState<ProductionAsset|null>(null);
  const [libraryWidth,setLibraryWidth]=useState(300);
  const [probed,setProbed]=useState<{id:string;data:ProductionAsset['metadata']}|null>(null);
  const [clipboard,setClipboard]=useState<SequenceClip|null>(null);
  const [contextMenu,setContextMenu]=useState<{x:number;y:number}|null>(null);
  const [editNotice,setEditNotice]=useState('');
  const [inspectorOpen,setInspectorOpen]=useState(true);
  const [playhead,setPlayhead] = useState(0);
  const [previewJob,setPreviewJob] = useState<any>(null);
  const [previewError,setPreviewError] = useState('');
  const [preparing,setPreparing] = useState(false);
  const [playing,setPlaying]=useState(false);
  const [previewMode,setPreviewMode] = useState<'source'|'timeline'>('timeline');
  const [zoom,setZoom] = useState(()=>Math.max(10,Math.min(600,600/Math.max(1,sequence.clips.reduce((sum,c)=>sum+c.end-c.start,0)))));
  const player=useRef<HTMLVideoElement>(null);
  const sourcePlayer=useRef<HTMLMediaElement>(null);
  const scrubPlayer=useRef<HTMLVideoElement>(null);
  const scrubTarget=useRef(0);
  const timelineCanvas=useRef<HTMLDivElement>(null);
  const trimDrag=useRef<{x:number;scroll:number}|null>(null);
  const [trimGuide,setTrimGuide]=useState<number|null>(null);
  const generation=useRef(0);
  const request=useRef<AbortController>();
  const pendingJob=useRef('');
  const autoplay=useRef(false);
  const history=useRef<{past:Sequence[];future:Sequence[]}>({past:[],future:[]});
  const [,setHistoryVersion]=useState(0);
  const previousSequence=useRef(sequence);
  const recordedSequence=useRef('');
  useEffect(()=>{setClipboard(null);setLibraryPreview(null);setContextMenu(null);history.current={past:[],future:[]};},[projectId]);
  const signature=JSON.stringify(sequence);
  const allClips = [...sequence.clips,...sequence.audio];
  const selected = allClips.find(clip=>clip.id===previewId) ?? sequence.clips[0] ?? sequence.audio[0];
  const preview = assets.find(asset=>asset.id===selected?.assetId);
  const inspected=libraryPreview||preview;
  useEffect(()=>{
    if(!inspected||inspected.kind==='image'||inspected.metadata.fps)return;
    const controller=new AbortController();
    void fetch(`/api/projects/${encodeURIComponent(projectId)}/production/assets/${encodeURIComponent(inspected.id)}/metadata`,{signal:controller.signal})
      .then(async response=>{if(response.ok&&!controller.signal.aborted)setProbed({id:inspected.id,data:await response.json()});}).catch(()=>{});
    return ()=>controller.abort();
  },[projectId,inspected?.id,inspected?.metadata.fps]);
  const source=inspected?{...inspected.metadata,...(probed?.id===inspected.id?probed.data:{})}:null;
  const sourceDetails=inspected&&source&&<dl className="grid grid-cols-2 gap-1 text-xs text-neutral-300">
    <dt>Resolution</dt><dd>{source.width&&source.height?`${source.width} × ${source.height}`:'—'}</dd>
    <dt>Source FPS</dt><dd>{source.fps?`${Number(source.fps.toFixed(3))} avg`:'—'}</dd>
    <dt>Format</dt><dd>{[source.mimeType?.split('/').at(-1)||inspected.url.split('?')[0].match(/\.([a-z0-9]+)$/i)?.[1],source.codec].filter(Boolean).join(' · ')||'—'}</dd>
    <dt>Duration</dt><dd>{source.duration!=null?`${source.duration.toFixed(2)} s`:'—'}</dd>
  </dl>;
  const matches = assets.filter(asset=>(kind==='all'||asset.kind===kind) &&
    [asset.name,filename(asset),asset.kind,asset.source,...asset.tags].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a,b)=>sort==='filename'?filename(a).localeCompare(filename(b),undefined,{numeric:true}):sort==='oldest'?a.createdAt.localeCompare(b.createdAt):b.createdAt.localeCompare(a.createdAt));
  const duration = sequence.clips.reduce((sum,clip)=>sum+clip.end-clip.start,0);
  const canvasWidth=Math.max(760,duration*zoom+120);
  const ruler=timelineRuler(canvasWidth/zoom,zoom);
  const dragPlayhead=(event:React.PointerEvent<HTMLElement>)=>{
    if(!timelineCanvas.current)return;
    player.current?.pause();
    const time=(event.clientX-timelineCanvas.current.getBoundingClientRect().left)/zoom;
    seek(Math.round(time*sequence.fps)/sequence.fps);
  };
  const timelineFrame=sequenceFrameAt(sequence.clips,playhead,sequence.fps);
  const timelineAsset=assets.find(a=>a.id===timelineFrame?.clip.assetId);
  const readyPreview=previewJob?.status==='completed'&&previewJob.signature===signature;
  scrubTarget.current=timelineFrame?.sourceTime||0;
  useEffect(()=>{
    const video=scrubPlayer.current;
    if(previewMode==='timeline'&&!readyPreview&&video&&video.readyState>=1){video.pause();video.currentTime=scrubTarget.current;}
  },[previewMode,readyPreview,timelineAsset?.url,timelineFrame?.sourceTime]);
  useEffect(()=>{
    const media=sourcePlayer.current;
    if(previewMode==='source'&&selected&&media){media.pause();media.currentTime=selected.start;media.volume=Math.min(1,selected.volume);}
  },[previewMode,selected?.id,selected?.start,selected?.end,selected?.volume]);
  useEffect(()=>{
    setPreviewJob(null);setPreparing(false);setPreviewError('');player.current?.pause();
    setPlayhead(t=>Math.min(t,duration));
    return ()=>{
      ++generation.current;request.current?.abort();
      if(pendingJob.current)void fetch(`/api/projects/${encodeURIComponent(projectId)}/sequence/export/${pendingJob.current}/cancel`,{method:'POST'}).catch(()=>{});
      pendingJob.current='';
    };
  },[signature,projectId]);
  useEffect(()=>{
    if(JSON.stringify(previousSequence.current)!==signature&&recordedSequence.current!==signature){
      history.current.past=[...history.current.past.slice(-49),structuredClone(previousSequence.current)];history.current.future=[];setHistoryVersion(v=>v+1);
    }
    previousSequence.current=structuredClone(sequence);recordedSequence.current='';
  },[signature]);

  const commit=(next:Sequence)=>{
    if(JSON.stringify(next)===signature)return false;
    if(!preservesLockedClips(sequence.clips,next.clips)||sequence.audio.some(c=>c.locked&&!next.audio.some(n=>n.id===c.id&&JSON.stringify({...n,locked:false})===JSON.stringify({...c,locked:false})))){setEditNotice('Unlock the affected clip first. This edit would change or move a locked clip.');return false;}
    setEditNotice('');
    history.current.past=[...history.current.past.slice(-49),structuredClone(sequence)];history.current.future=[];
    recordedSequence.current=JSON.stringify(next);
    setHistoryVersion(v=>v+1);onChange(next);return true;
  };
  const undo=(redo=false)=>{
    const from=redo?history.current.future:history.current.past;
    const to=redo?history.current.past:history.current.future;
    const next=from.pop();if(!next)return;
    to.push(structuredClone(sequence));recordedSequence.current=JSON.stringify(next);setHistoryVersion(v=>v+1);onChange(next);
  };
  const seek=(time:number)=>{
    setLibraryPreview(null);
    const next=Math.max(0,Math.min(duration,time));setPlayhead(next);setPreviewMode('timeline');
    if(player.current&&previewJob?.status==='completed')player.current.currentTime=next;
  };
  const playTimeline=async()=>{
    if(preparing||!sequence.clips.length)return;
    setLibraryPreview(null);
    setPreviewMode('timeline');setPreviewError('');
    if(previewJob?.status==='completed'&&player.current){
      if(!player.current.paused){player.current.pause();return;}
      if(player.current.ended)player.current.currentTime=0;
      try{await player.current.play();}catch(e:any){setPreviewError(e.message);}return;
    }
    if(readyPreview){autoplay.current=true;return;}
    const token=++generation.current;const controller=new AbortController();request.current=controller;
    setPreparing(true);autoplay.current=true;
    const base=`/api/projects/${encodeURIComponent(projectId)}/sequence`;
    const json=async(url:string,init?:RequestInit)=>{const res=await fetch(url,{...init,signal:controller.signal});const data=await res.json();if(!res.ok)throw new Error(data.error||'Preview failed');return data;};
    try{
      let job=await json(base+'/preview',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision,sequence})});
      while(token===generation.current){
        if(job.status==='completed'){pendingJob.current='';setPreviewJob({...job,signature});setPreparing(false);return;}
        if(job.status!=='rendering')throw new Error(job.error||'Preview did not complete');
        pendingJob.current=job.id;setPreviewJob(job);
        await new Promise(resolve=>setTimeout(resolve,300));
        job=await json(base+'/export/'+job.id);
      }
    }catch(e:any){if(token===generation.current){setPreviewError(e.message);setPreparing(false);setPreviewJob(null);}}
    finally{if(token===generation.current)pendingJob.current='';}
  };

  const select = (id:string) => {
    setContextMenu(null);setLibraryPreview(null);
    setPreviewId(id);setInspectorOpen(true);
  };

  const patch = (clip:SequenceClip,changes:Partial<SequenceClip>) => commit({
    ...sequence,
    clips:sequence.clips.map(item=>item.id===clip.id?{...item,...changes}:item),
    audio:sequence.audio.map(item=>item.id===clip.id?{...item,...changes}:item),
  });
  const move = (index:number,offset:number) => {
    const clips = [...sequence.clips];
    const target = index+offset;
    if (target<0 || target>=clips.length) return;
    [clips[index],clips[target]] = [clips[target],clips[index]];
    commit({...sequence,clips});
  };
  const split = () => {
    const audio=sequence.audio.find(c=>c.id===selected?.id);
    if(!audio){commit({...sequence,clips:splitSequence(sequence.clips,playhead,sequence.fps)});return;}
    if(audio.locked)return;
    const at=Math.round((audio.start+playhead-audio.offset)*sequence.fps)/sequence.fps;
    if(at<=audio.start||at>=audio.end)return;
    commit({...sequence,audio:sequence.audio.flatMap(c=>c.id===audio.id?[{...c,end:at},{...c,id:crypto.randomUUID(),start:at,offset:c.offset+at-c.start}]:[c])});
  };
  const remove=()=>{if(selected&&!selected.locked)commit({...sequence,clips:sequence.clips.filter(c=>c.id!==selected.id),audio:sequence.audio.filter(c=>c.id!==selected.id)});setContextMenu(null);};
  const copy=()=>{if(selected){setClipboard(structuredClone(selected));setEditNotice('Clip copied. Paste inserts at the playhead.');}setContextMenu(null);};
  const paste=()=>{
    if(!clipboard||!assets.some(a=>a.id===clipboard.assetId))return;
    const clip={...clipboard,id:crypto.randomUUID(),locked:false};
    let pasted=false;
    if('offset' in clipboard)pasted=commit({...sequence,audio:[...sequence.audio,{...clip,offset:playhead,muted:Boolean((clipboard as any).muted)}]});
    else{
      const layout=sequenceLayout(sequence.clips);
      const boundary=layout.findIndex(c=>Math.abs(c.offset-playhead)<1e-6);
      const inside=layout.findIndex(c=>playhead>c.offset&&playhead<c.offset+c.duration-1e-6);
      const clips=inside>=0&&boundary<0?splitSequence(sequence.clips,playhead,sequence.fps):[...sequence.clips];
      if(clips===sequence.clips){setEditNotice('Paste at a clip boundary, or unlock the clip before inserting inside it.');setContextMenu(null);return;}
      clips.splice(boundary>=0?boundary:inside>=0?inside+1:clips.length,0,clip);
      pasted=commit({...sequence,clips});
    }
    if(pasted){setPreviewId(clip.id);setInspectorOpen(true);setLibraryPreview(null);}
    setContextMenu(null);
  };
  const addAt=async(asset:ProductionAsset,beforeId?:string)=>{
    if(asset.kind==='archive'){setEditNotice('3D archives are not timeline clips.');return;}
    const token=generation.current;
    const duration=asset.kind==='image'?5:asset.metadata.duration??(await readMediaMetadata(asset.url,asset.kind))?.duration;
    if(token!==generation.current)return;
    if(!duration||!Number.isFinite(duration)){setEditNotice(`Cannot read the duration of ${asset.name}. The clip was not added.`);return;}
    const clip={id:crypto.randomUUID(),assetId:asset.id,start:0,end:Math.min(duration,3600),volume:1};
    let added=false;
    if(asset.kind==='audio')added=commit({...sequence,audio:[...sequence.audio,{...clip,offset:playhead,muted:false}]});
    else{const clips=[...sequence.clips];const at=clips.findIndex(c=>c.id===beforeId);clips.splice(at<0?clips.length:at,0,clip);added=commit({...sequence,clips});}
    if(added){setPreviewId(clip.id);setInspectorOpen(true);setLibraryPreview(null);setPreviewMode('timeline');}
  };
  const drop=(event:React.DragEvent,beforeId?:string)=>{
    event.preventDefault();event.stopPropagation();
    const asset=assets.find(a=>a.id===event.dataTransfer.getData('application/x-mediakie-asset'));
    if(asset){void addAt(asset,beforeId);return;}
    const id=event.dataTransfer.getData('application/x-mediakie-clip');const source=sequence.clips.find(c=>c.id===id);
    if(!source||source.locked||id===beforeId)return;
    const clips=sequence.clips.filter(c=>c.id!==id);const at=clips.findIndex(c=>c.id===beforeId);clips.splice(at<0?clips.length:at,0,source);commit({...sequence,clips});
  };
  const editTools=<>
    <button className={button} disabled={!selected} onClick={copy}>Copy clip</button>
    <button className={button} disabled={!selected||selected.locked} onClick={()=>{copy();remove();}}>Cut clip</button>
    <button className={button} disabled={!clipboard} onClick={paste}>Paste clip</button>
    <button className={button} disabled={!selected||selected.locked} onClick={remove}>Remove clip</button>
    <button className={button} disabled={!selected} onClick={()=>{if(selected)patch(selected,{locked:!selected.locked});setContextMenu(null);}}>{selected?.locked?'Unlock clip':'Lock clip'}</button>
  </>;
  const trimFields = (clip:SequenceClip) => (['start','end','volume'] as const).map(key=>
    <label className="text-xs capitalize" key={key}>{key}<input className={`${field} mt-1 block w-16`}
      type="number" disabled={clip.locked} min={0} max={key==='volume'?2:undefined} step="any" value={clip[key]}
      onChange={event=>{if(event.target.value==='')return;const value=Number(event.target.value);if(key==='volume')patch(clip,{volume:Math.max(0,Math.min(2,value))});else patch(clip,trimClip(clip,key,value,assets.find(a=>a.id===clip.assetId)?.metadata.duration||3600,sequence.fps));}}/></label>);

  const selectedIndex=sequence.clips.findIndex(c=>c.id===selected?.id);
  const selectedAudio=sequence.audio.find(c=>c.id===selected?.id);
  const trimHandles=(clip:SequenceClip,left:number,width:number,sourceDuration:number)=>{
    if(clip.id!==selected?.id||clip.locked||width<16)return null;
    return (['start','end'] as const).map(edge=>{
      const boundary=left+(edge==='end'?width:0);
      const scroll=()=>timelineCanvas.current?.parentElement?.scrollLeft??0;
      const apply=(delta:number)=>{
        const next=trimClip(clip,edge,clip[edge]+delta,sourceDuration,sequence.fps);
        const audio=sequence.audio.find(c=>c.id===clip.id);
        if(audio&&edge==='start'){
          const start=Math.max(0,audio.start-audio.offset,next.start);
          commit({...sequence,audio:sequence.audio.map(c=>c.id===audio.id?{...c,start,offset:audio.offset+start-audio.start}:c)});
        }else patch(clip,next);
      };
      return <button key={edge} type="button" aria-label={`Drag trim ${edge} (arrow keys adjust one frame)`}
        className="absolute inset-y-2 z-[21] w-2 cursor-ew-resize touch-none rounded bg-white/70 hover:bg-white focus-visible:bg-white"
        style={{left:boundary-(edge==='end'?8:0)}}
        onPointerDown={e=>{if(e.button!==0)return;e.currentTarget.setPointerCapture(e.pointerId);trimDrag.current={x:e.clientX,scroll:scroll()};setTrimGuide(boundary);}}
        onPointerMove={e=>{const drag=trimDrag.current;if(!drag||!e.currentTarget.hasPointerCapture(e.pointerId))return;const next=trimClip(clip,edge,clip[edge]+(e.clientX-drag.x+scroll()-drag.scroll)/zoom,sourceDuration,sequence.fps);setTrimGuide(boundary+(next[edge]-clip[edge])*zoom);}}
        onPointerUp={e=>{const drag=trimDrag.current;if(!drag||!e.currentTarget.hasPointerCapture(e.pointerId))return;trimDrag.current=null;setTrimGuide(null);const dx=e.clientX-drag.x+scroll()-drag.scroll;if(dx)apply(dx/zoom);}}
        onLostPointerCapture={()=>{trimDrag.current=null;setTrimGuide(null);}}
        onKeyDown={e=>{if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return;e.preventDefault();apply((e.key==='ArrowLeft'?-1:1)/sequence.fps);}}
      />;
    });
  };
  const inspector=selected&&<aside aria-label="Clip inspector" className="max-h-[34vh] min-w-0 space-y-3 overflow-y-auto rounded-lg border border-neutral-800 bg-neutral-900/60 p-3">
    <div className="flex items-center justify-between gap-2"><h3 className="truncate text-sm font-medium">{preview?.name||'Clip details'}</h3><button className="text-neutral-400" aria-label="Close clip inspector" onClick={()=>setInspectorOpen(false)}>×</button></div>
    {sourceDetails}
    <div className="flex flex-wrap gap-2">{trimFields(selected)}</div>
    {selectedIndex>0&&preview?.kind==='video'&&<div className="text-xs"><div className="flex items-center gap-2"><ToggleSwitch label="Auto Match Previous Clip" disabled={selected.locked} checked={selected.matchPrevious!==false} onChange={matchPrevious=>patch(selected,{matchPrevious})}/>Auto Match Previous Clip</div><span className="block text-neutral-400">Applies to Play Timeline and Export when the cut frames match.</span></div>}
    {(['start','end'] as const).map(edge=><label key={edge} className="block text-xs">Trim {edge}<input aria-label={`Trim ${edge} of ${preview?.name||'clip'}`} className="mt-1 w-full accent-violet-500" type="range" step={1/sequence.fps}
      min={edge==='start'?0:selected.start+1/sequence.fps} max={edge==='start'?selected.end-1/sequence.fps:preview?.metadata.duration||selected.end} value={selected[edge]}
      onChange={event=>patch(selected,trimClip(selected,edge,Number(event.target.value),preview?.metadata.duration||selected.end,sequence.fps))}/></label>)}
    {selectedAudio&&<><label className="block text-xs">Offset<input className={`${field} ml-2 w-24`} type="number" min={0} value={selectedAudio.offset} onChange={e=>commit({...sequence,audio:sequence.audio.map(c=>c.id===selected.id?{...c,offset:Math.max(0,Number(e.target.value))}:c)})}/></label><div className="flex items-center gap-2 text-xs"><ToggleSwitch label="Mute" checked={!!selectedAudio.muted} onChange={muted=>commit({...sequence,audio:sequence.audio.map(c=>c.id===selected.id?{...c,muted}:c)})}/> Mute</div></>}
    <div className="flex flex-wrap gap-2">{selectedIndex>=0&&<><button className={button} disabled={selectedIndex===0} onClick={()=>move(selectedIndex,-1)} aria-label="Move clip up">↑</button><button className={button} disabled={selectedIndex===sequence.clips.length-1} onClick={()=>move(selectedIndex,1)} aria-label="Move clip down">↓</button><button className={button} onClick={()=>seek(sequenceLayout(sequence.clips)[selectedIndex].offset)}>Go to start</button></>}
      <button className={button} disabled={selected.locked} onClick={remove}>Remove</button>
    </div>
  </aside>;
  return <div tabIndex={0} aria-label="Video editing workspace" onKeyDown={e=>{
    const target=e.target as HTMLElement;
    if(e.key===' '&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&!target.closest('input:not([type="range"]),textarea,select,[contenteditable],summary,video,audio')){
      e.preventDefault();if(!e.repeat)void playTimeline();return;
    }
    if(target.closest('input:not([aria-label="Timeline playhead"]),textarea,select,[contenteditable],video,audio')||libraryPreview)return;
    if(e.key==='Escape'){setContextMenu(null);return;}
    const mod=e.metaKey||e.ctrlKey;
    if(mod&&['c','x','v','z'].includes(e.key.toLowerCase())){e.preventDefault();if(e.key.toLowerCase()==='c')copy();else if(e.key.toLowerCase()==='x'){if(!selected?.locked){copy();remove();}}else if(e.key.toLowerCase()==='v')paste();else undo(e.shiftKey);}
    else if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();remove();}
    else if(e.key.toLowerCase()==='s'&&!mod){e.preventDefault();split();}
  }} style={{'--library-width':`${libraryWidth}px`} as React.CSSProperties} className={`grid items-start gap-2 outline-none ${libraryOpen?'lg:grid-cols-[var(--library-width)_minmax(0,1fr)]':'grid-cols-1'}`}>
    <div className="col-span-full flex flex-wrap items-center gap-2 text-xs">
      <button type="button" className={button} aria-expanded={libraryOpen} aria-controls={`sequence-library-${projectId}`} onClick={()=>{
        const next=!libraryOpen;setLibraryOpen(next);try{localStorage.setItem('mediakie-editor-library-collapsed',next?'0':'1');}catch{}
      }}>{libraryOpen?'Hide Project Library':'Show Project Library'}</button>
      <button className={button} aria-expanded={inspectorOpen} onClick={()=>setInspectorOpen(v=>!v)}>Details</button>
      <button className={button} disabled={!history.current.past.length} onClick={()=>undo()}>Undo</button>
      <button className={button} disabled={!history.current.future.length} onClick={()=>undo(true)}>Redo</button>
      <button className={button} aria-label="Previous frame" onClick={()=>{player.current?.pause();seek(playhead-1/sequence.fps);}}>−1</button>
      <button className={button} aria-label="Next frame" onClick={()=>{player.current?.pause();seek(playhead+1/sequence.fps);}}>+1</button>
      <button className={button} disabled={!sequence.clips.length} onClick={split}>Split at playhead</button>
      <button className={button} onClick={()=>{player.current?.pause();setPreviewMode('source');}}>View source</button>
      <details className="relative" onKeyDown={e=>{if(e.key==='Escape'){e.currentTarget.open=false;e.currentTarget.querySelector('summary')?.focus();}}}><summary className={`${button} cursor-pointer`}>Output</summary><div className="absolute right-0 top-full z-20 mt-1 grid w-64 gap-3 rounded-lg border border-neutral-700 bg-neutral-900 p-3 shadow-xl">
        <label className="text-sm">Aspect ratio <select className={field} value={sequence.ratio} onChange={e=>commit({...sequence,ratio:e.target.value as Sequence['ratio']})}>
          {['16:9','9:16','1:1'].map(value=><option key={value}>{value}</option>)}
        </select></label>
        <label className="text-sm">Resolution <select className={field} value={sequence.resolution} onChange={e=>commit({...sequence,resolution:e.target.value as Sequence['resolution']})}>
          {['720p','1080p'].map(value=><option key={value}>{value}</option>)}
        </select></label>
        <label className="text-sm">FPS <select className={field} value={sequence.fps} onChange={e=>commit({...sequence,fps:Number(e.target.value) as Sequence['fps']})}>
          {[24,25,30].map(value=><option key={value}>{value}</option>)}
        </select></label>
      </div></details>
      {preparing&&<button className={button} onClick={()=>{++generation.current;request.current?.abort();if(pendingJob.current)void fetch(`/api/projects/${encodeURIComponent(projectId)}/sequence/export/${pendingJob.current}/cancel`,{method:'POST'}).catch(()=>{});pendingJob.current='';setPreparing(false);setPreviewJob(null);}}>Cancel preview</button>}
    </div>
    {libraryOpen&&<aside id={`sequence-library-${projectId}`} className="relative min-w-0 rounded-xl border border-neutral-800 bg-neutral-900/50 p-3">
      <div role="separator" aria-label="Resize Project Library" aria-orientation="vertical" aria-valuemin={220} aria-valuemax={460} aria-valuenow={libraryWidth} tabIndex={0}
        className="absolute -right-1.5 inset-y-0 z-10 hidden w-3 cursor-col-resize touch-none hover:bg-violet-500/40 focus-visible:bg-violet-500/40 lg:block"
        onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))setLibraryWidth(Math.max(220,Math.min(460,e.clientX-e.currentTarget.parentElement!.getBoundingClientRect().left)));}}
        onKeyDown={e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();setLibraryWidth(w=>Math.max(220,Math.min(460,w+(e.key==='ArrowRight'?16:-16))));}}}/>
      <h3 className="mb-3 font-medium">Project Library</h3>
      <div className="mb-3 flex flex-wrap gap-2">
        <input className={`${field} min-w-28 flex-1`} aria-label="Search project library" placeholder="Search library" value={query} onChange={event=>setQuery(event.target.value)}/>
        <select className={field} aria-label="Sort Project Library" value={sort} onChange={e=>setSort(e.target.value)}><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="filename">Filename A–Z</option></select>
        <select className={field} aria-label="Filter library media" value={kind} onChange={event=>setKind(event.target.value as typeof kind)}>
          <option value="all">All media</option><option value="video">Video</option><option value="image">Images</option><option value="audio">Audio</option>
        </select>
      </div>
      <ul className="max-h-[28vh] space-y-2 overflow-y-auto pr-1">
        {matches.map(asset=><li key={asset.id} draggable onDragStart={e=>e.dataTransfer.setData('application/x-mediakie-asset',asset.id)} className={`flex min-w-0 items-center gap-2 rounded-lg border p-1.5 ${libraryPreview?.id===asset.id?'border-violet-400 bg-violet-950':'border-transparent bg-neutral-950'}`}>
          <button type="button" aria-label={`Preview ${asset.name}`} className="flex min-w-0 flex-1 items-center gap-2 text-left" onClick={()=>{player.current?.pause();scrubPlayer.current?.pause();setLibraryPreview(asset);setPreviewError('');}}>
          <MediaThumbnail alt="" url={asset.url} type={asset.kind} className="h-12 w-16 shrink-0 rounded object-cover"/>
          <div className="min-w-0 flex-1">
            <p className="line-clamp-2 break-words text-xs" title={asset.name}>{asset.name}</p>
            <p className="truncate text-xs text-neutral-400" title={filename(asset)}>{filename(asset)}</p>
            {asset.createdAt&&<time className="text-[11px] text-neutral-400" dateTime={asset.createdAt}>{new Date(asset.createdAt).toLocaleString()}</time>}
          </div>
          </button><div className="grid shrink-0 gap-1"><button type="button" className={button} title="Add to timeline" aria-label={`Add ${asset.name} to timeline`} onClick={()=>void addAt(asset)}>＋</button><RevealInFinder compact url={asset.url} projectId={projectId} className={button}/></div>
        </li>)}
      </ul>
      {!matches.length&&<p className="p-2 text-sm text-neutral-400">{assets.length?'No matching media.':'Import or generate media in this project to start editing.'}</p>}
    </aside>}

    <section className="min-w-0 space-y-2">
      <div className={`grid items-start gap-2 ${libraryPreview||(inspectorOpen&&selected)?'md:grid-cols-[minmax(0,1fr)_minmax(170px,240px)]':''}`}>
      <div className="flex min-h-32 items-center justify-center overflow-hidden rounded-xl border border-neutral-800 bg-black">
        {libraryPreview?<div className="w-full" data-testid="library-source-preview"><div className="flex items-center justify-between gap-2 bg-neutral-900 px-2 py-1 text-xs"><span className="truncate">Source · {libraryPreview.name}</span><button className={button} onClick={()=>{setLibraryPreview(null);setPreviewMode('timeline');}}>Back to timeline</button></div>{libraryPreview.kind==='image'?<img src={libraryPreview.url} alt={libraryPreview.name} className="h-[26vh] max-h-56 w-full object-contain"/>:libraryPreview.kind==='audio'?<audio key={libraryPreview.id} src={libraryPreview.url} controls className="w-full"/>:<video key={libraryPreview.id} src={libraryPreview.url} controls playsInline preload="metadata" className="h-[26vh] max-h-56 w-full object-contain" onError={()=>setPreviewError('Cannot play this source. Check that the media file is available.')}/>}</div>:previewMode==='timeline' ? previewJob?.status==='completed'&&previewJob.signature===signature?<video ref={player} data-testid="sequence-player" className="h-[30vh] max-h-64 w-full object-contain" controls playsInline preload="auto" src={previewJob.url}
          onLoadedMetadata={event=>{event.currentTarget.currentTime=autoplay.current&&playhead>=duration-1/sequence.fps?0:Math.min(playhead,Math.max(0,event.currentTarget.duration-1/sequence.fps));if(autoplay.current){autoplay.current=false;void event.currentTarget.play().catch(()=>setPreviewError('Press Play on the preview to start playback.'));}}}
          onPlay={()=>setPlaying(true)} onPause={()=>setPlaying(false)} onEnded={()=>setPlaying(false)}
          onTimeUpdate={event=>setPlayhead(Math.min(duration,event.currentTarget.currentTime))}
          onError={()=>{setPreviewJob(null);setPreviewError('Preview could not be decoded. Rebuild preview or check FFmpeg.');}}/>
          :timelineAsset&&timelineFrame?<div className="relative w-full" data-testid="timeline-scrub-preview" data-asset-id={timelineAsset.id} data-source-time={timelineFrame.sourceTime}>
            {timelineAsset.kind==='image'?<img src={timelineAsset.url} alt={timelineAsset.name} className="h-[30vh] max-h-64 w-full object-contain"/>:<video ref={scrubPlayer} key={timelineAsset.url} src={timelineAsset.url} muted playsInline preload="auto" className="h-[30vh] max-h-64 w-full object-contain"
              onLoadedMetadata={e=>{setPreviewError('');e.currentTarget.currentTime=scrubTarget.current;}}
              onError={()=>setPreviewError('Source cannot be decoded for scrubbing. Play timeline builds a converted preview.')}/>}
            <div className="absolute bottom-1 left-2 rounded bg-black/70 px-2 py-1 text-xs text-neutral-300">{preparing?`Preparing mixed playback · ${previewJob?.progress||0}%`:`Timeline · ${playhead.toFixed(2)} / ${duration.toFixed(2)} s · ${timelineAsset.name}`}</div>
          </div>:<p className="p-6 text-sm text-neutral-400">Add clips to start editing the timeline.</p>
        :preview && selected ? (
          preview.kind==='image' ? <img className="h-[30vh] max-h-64 w-full object-contain" src={preview.url} alt={preview.name}/>
            : preview.kind==='audio' ? <audio ref={sourcePlayer} key={selected.id} controls src={preview.url}
                onLoadedMetadata={event=>{event.currentTarget.currentTime=selected.start;event.currentTarget.volume=Math.min(1,selected.volume);}}
                onTimeUpdate={event=>{if(event.currentTarget.currentTime>=selected.end)event.currentTarget.pause();}}/>
              : <video ref={sourcePlayer} className="h-[30vh] max-h-64 w-full object-contain" controls playsInline
                key={selected.id} src={preview.url}
                onLoadedMetadata={event=>{event.currentTarget.currentTime=selected.start;event.currentTarget.volume=Math.min(1,selected.volume);}}
                onTimeUpdate={event=>{
                  if(event.currentTarget.currentTime<selected.end)return;
                  event.currentTarget.pause();
                }}/>
        ) : <p className="p-4 text-sm text-neutral-400">Add a clip from the Library to preview it here.</p>}
      </div>
      {libraryPreview?<aside aria-label="Source details" className="space-y-2 rounded-lg border border-neutral-800 p-3"><h3 className="text-sm font-medium">{libraryPreview.name}</h3>{sourceDetails}</aside>:inspectorOpen&&inspector}
      </div>
      {previewError&&<p role="alert" className="text-sm text-red-300">{previewError}</p>}
    </section>
    <section aria-label="Visual timeline" className="col-span-full min-w-0 overflow-hidden rounded-lg border border-neutral-700 bg-neutral-900">
      <header className="flex flex-wrap items-center gap-3 border-b border-neutral-700 px-3 py-2 text-xs">
        <button type="button" className={`${button} size-9 bg-violet-700 text-lg leading-none text-white hover:bg-violet-600`}
          aria-label={playing&&!libraryPreview&&previewMode==='timeline'&&readyPreview?'Pause timeline':'Play timeline'}
          aria-keyshortcuts="Space" title="Play / Pause (Space)" disabled={!sequence.clips.length||preparing} onClick={()=>void playTimeline()}>
          <span aria-hidden>{preparing?'…':playing&&!libraryPreview&&previewMode==='timeline'&&readyPreview?'⏸':'▶'}</span>
        </button>
        <h3 className="font-medium">Timeline</h3>
        <span className="text-neutral-300" title="Export uses the project frame rate, not each source frame rate">MP4 output · {sequence.resolution} · {sequence.fps} fps · {sequence.ratio}</span>
        {editTools}
        <output aria-label="Playhead time" className="font-mono text-violet-200">{timelineTimecode(playhead,sequence.fps)} / {timelineTimecode(duration,sequence.fps)}<span className="sr-only"> · {playhead.toFixed(3)} s</span></output>
        <span className="mr-auto text-neutral-500">{sequence.clips.length} clips</span>
        {onAppendApproved&&<button className={button} onClick={onAppendApproved}>Append approved takes</button>}
        <button className={button} onClick={()=>setZoom(Math.max(10,Math.min(600,600/Math.max(1,duration))))}>Fit</button>
        <label className="flex items-center gap-2 text-neutral-400">−<input aria-label="Timeline zoom" className="w-24 accent-violet-400" type="range" min="10" max="600" value={zoom} onChange={e=>setZoom(Number(e.target.value))}/>+</label>
      </header>
      <div className="flex max-h-[38vh] min-h-56 overflow-y-auto">
        <div className="w-24 shrink-0 border-r border-neutral-700 bg-neutral-900 text-xs text-neutral-400">
          <div className="h-8 border-b border-neutral-800"/>
          <div className="flex h-24 flex-col justify-center gap-1 border-b border-neutral-800 px-3"><span className="font-mono text-neutral-200">V1</span><span>Video</span></div>
          {Array.from({length:Math.max(1,sequence.audio.length)},(_,index)=><div key={index} className="flex h-16 flex-col justify-center gap-1 border-b border-neutral-800 px-3"><span className="font-mono text-neutral-200">A{index+1}</span><span>Audio</span></div>)}
        </div>
        <div className="min-w-0 flex-1 overflow-x-auto">
          <div ref={timelineCanvas} data-testid="timeline-canvas" className="relative min-h-56" style={{width:canvasWidth}}>
            <div data-testid="timeline-ruler" className="relative h-8 select-none border-b border-neutral-700 bg-neutral-900">
              {ruler.ticks.map(time=><div key={time} className="pointer-events-none absolute inset-y-0 border-l border-neutral-600" style={{left:time*zoom}}><span className="ml-1 whitespace-nowrap font-mono text-[10px] text-neutral-400">{timelineTimecode(time,ruler.step<1?sequence.fps:undefined)}</span></div>)}
              <input aria-label="Timeline playhead" className="absolute inset-y-0 left-0 z-10 h-full cursor-crosshair opacity-0" style={{width:Math.max(1,duration*zoom)}} type="range" min={0} max={duration||1} step={1/sequence.fps} value={playhead} onChange={e=>seek(Number(e.target.value))}/>
            </div>
            <div className="relative h-24 border-b border-neutral-800 bg-neutral-950/40" data-testid="video-track" onDragOver={e=>e.preventDefault()} onDrop={e=>drop(e)}>
              {sequenceLayout(sequence.clips).map(({clip,offset,duration:span},index)=>{
                const asset=assets.find(a=>a.id===clip.assetId);
                const poster=asset&&(asset.kind==='image'?asset.url:thumbnailUrl(asset.url,asset.kind));
                return <React.Fragment key={clip.id}><button data-testid="timeline-clip" draggable={!clip.locked}
                  onDragStart={event=>event.dataTransfer.setData('application/x-mediakie-clip',clip.id)} onDragOver={event=>event.preventDefault()}
                  onDrop={event=>drop(event,clip.id)}
                  onContextMenu={e=>{e.preventDefault();select(clip.id);setContextMenu({x:Math.max(8,Math.min(e.clientX,window.innerWidth-230)),y:Math.max(8,Math.min(e.clientY,window.innerHeight-360))});}}
                  onClick={()=>select(clip.id)} aria-label={`Select clip ${index+1}: ${asset?.name||'Unavailable media'}`}
                  aria-current={timelineFrame?.clip.id===clip.id?'time':undefined}
                  className={`absolute inset-y-2 overflow-hidden rounded border bg-teal-950 text-left ${selected?.id===clip.id?'border-white ring-1 ring-white':'border-teal-700'}`}
                  style={{left:offset*zoom,width:Math.max(1,span*zoom-2)}}>
                  <span className="absolute inset-x-0 top-0 z-10 truncate bg-teal-900/95 px-2 py-1 text-[11px] text-teal-50">{clip.locked?'🔒 ':''}{index+1}. {asset?.name||'Unavailable asset'}</span>
                  <span className="absolute inset-x-0 bottom-0 top-6 flex overflow-hidden" title="Representative media thumbnail">
                    {poster?Array.from({length:Math.min(16,Math.max(1,Math.ceil(span*zoom/72)))},(_,tile)=><img key={tile} loading="lazy" draggable={false} src={poster} alt="" className="h-full w-18 shrink-0 object-cover" onError={e=>{e.currentTarget.style.visibility='hidden';}}/>):asset?<MediaThumbnail url={asset.url} type={asset.kind} alt="" className="h-full w-full"/>:null}
                  </span>
                </button>{trimHandles(clip,offset*zoom,Math.max(1,span*zoom-2),asset?.metadata.duration??Math.max(clip.end,asset?.kind==='image'?5:0))}</React.Fragment>;
              })}
              {!sequence.clips.length&&<span className="absolute left-4 top-8 text-xs text-neutral-500">Add video or images from Project Library</span>}
            </div>
            {!!sequence.audio.length&&<span className="sr-only">Audio tracks</span>}
            {sequence.audio.length?sequence.audio.map(clip=><div key={clip.id} className="relative h-16 border-b border-neutral-800 bg-neutral-950/40">
              <button data-testid="timeline-audio-clip" onClick={()=>select(clip.id)} onContextMenu={e=>{e.preventDefault();select(clip.id);setContextMenu({x:Math.max(8,Math.min(e.clientX,window.innerWidth-230)),y:Math.max(8,Math.min(e.clientY,window.innerHeight-360))});}} aria-label={`Select audio: ${assets.find(a=>a.id===clip.assetId)?.name}`} style={{left:clip.offset*zoom,width:Math.max(1,(clip.end-clip.start)*zoom)}} className={`absolute inset-y-2 overflow-hidden rounded border bg-blue-900/70 px-2 text-left text-xs text-blue-100 ${selected?.id===clip.id?'border-white ring-1 ring-white':'border-blue-600'} ${clip.muted?'opacity-40':''}`}>{clip.locked?'🔒 ':''}{assets.find(a=>a.id===clip.assetId)?.name} {clip.muted?'(muted)':''}</button>
              {trimHandles(clip,clip.offset*zoom,(clip.end-clip.start)*zoom,assets.find(a=>a.id===clip.assetId)?.metadata.duration??clip.end)}
            </div>):<div onDragOver={e=>e.preventDefault()} onDrop={e=>drop(e)} className="flex h-16 items-center border-b border-neutral-800 bg-neutral-950/40 px-4"><button className="text-xs text-neutral-500 hover:text-neutral-200" onClick={()=>{setLibraryOpen(true);setKind('audio');}}>+ Add voice or music from Library</button></div>}
            {trimGuide!==null&&<div aria-hidden className="pointer-events-none absolute inset-y-0 z-[22] w-px bg-amber-300" style={{left:trimGuide}}/>}
            <div data-testid="timeline-playhead-handle" className="absolute inset-y-0 z-20 w-3 cursor-ew-resize touch-none" style={{left:playhead*zoom-6}}
              onPointerDown={e=>{e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);dragPlayhead(e);}}
              onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))dragPlayhead(e);}}
              onPointerUp={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);}}>
              <div className="mx-auto h-6 w-3 rounded-b border border-white bg-neutral-200"/>
              <div className="mx-auto h-[calc(100%-1.5rem)] w-px bg-white"/>
            </div>
          </div>
        </div>
      </div>
    </section>
    {editNotice&&<p role="status" className="col-span-full text-xs text-amber-200">{editNotice}</p>}
    {contextMenu&&<div role="group" aria-label="Clip actions" className="fixed z-50 grid max-h-[calc(100vh-16px)] w-56 gap-2 overflow-y-auto rounded-lg border border-neutral-600 bg-neutral-900 p-3 shadow-xl" style={{left:contextMenu.x,top:contextMenu.y}}>{editTools}<button className={button} onClick={()=>{split();setContextMenu(null);}}>Split at playhead</button><button className={button} onClick={()=>setContextMenu(null)}>Close menu</button></div>}
  </div>;
}
