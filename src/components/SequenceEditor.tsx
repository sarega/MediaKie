import {createLocalId} from '../lib/localId';
import {ClipValueSlider} from './ClipValueSlider';
import {clipSpeedRange,clipVolumeRange} from '../models/clipControls';
import {EditorPanelDivider} from './EditorPanelDivider';
import {defaultEditorLayout,editorLayoutKey,editorLibraryMin,editorInspectorMin,editorUpperMin,readEditorLayout,resolveEditorLayout} from '../models/editorLayout';
import {editorShortcut,editorShortcutHelp} from '../models/editorShortcuts';
import {TimelineFrameImage} from './TimelineFrameImage';
import {previewRecipe,previewContractError,previewDurationMatches,previewRestartMessage,sequencePreviewProtocol} from '../models/sequencePreview';
import {ToggleSwitch} from '../ui/ToggleSwitch';
import React, {useEffect,useState,useRef,useLayoutEffect} from 'react';
import type {AssetKind, ProductionAsset, ProductionStudio, SequenceClip} from '../models/assets';
import {MediaThumbnail} from './MediaThumbnail';
import {readMediaMetadata} from '../models/mediaMetadata';
import {RevealInFinder} from './RevealInFinder';
import {clipDuration,clipSpeed,clipSourceTime,clipFlipTransform,sequenceDuration,sequenceLayout,sequenceFrameAt,trimClip,splitSequence,timelineTimecode,timelineRuler,preservesLockedClips,timelineFilmstrip,sequenceSceneMarkers} from '../models/sequence';

type Sequence = ProductionStudio['sequence'];
type Props = {
  projectId:string;
  revision:number;
  assets: ProductionAsset[];
  sequence: Sequence;
  onChange: (sequence:Sequence) => void;
  onAppendApproved?: () => void;
  exporting?:boolean;
  shortcutsActive?:boolean;
};

const field = 'rounded-lg border border-neutral-700 bg-neutral-950 px-2 py-2 text-sm';
const button = 'rounded-lg border border-neutral-700 px-2 py-1.5 text-xs hover:bg-neutral-800 disabled:opacity-40';

export function SequenceEditor({projectId,revision,assets,sequence,onChange,onAppendApproved,exporting=false,shortcutsActive=true}:Props) {
  const [libraryOpen,setLibraryOpen]=useState(()=>{try{return localStorage.getItem('mediakie-editor-library-collapsed')!=='1';}catch{return true;}});
  const [query,setQuery] = useState('');
  const [sort,setSort]=useState('newest');
  const filename=(asset:ProductionAsset)=>asset.url.split(/[?#]/)[0].split('/').at(-1)||asset.name;
  const [kind,setKind] = useState<AssetKind|'all'>('all');
  const [previewId,setPreviewId] = useState('');
  const [libraryPreview,setLibraryPreview]=useState<ProductionAsset|null>(null);
  const [panelPrefs,setPanelPrefs]=useState(()=>{try{return readEditorLayout(JSON.parse(localStorage.getItem(editorLayoutKey)||'null'));}catch{return defaultEditorLayout;}});
  const [layoutMetrics,setLayoutMetrics]=useState(()=>({width:Math.max(320,window.innerWidth-180),height:Math.max(360,window.innerHeight-100),toolbar:36,timelineHeader:96}));
  const editorRoot=useRef<HTMLDivElement>(null);
  const editorToolbar=useRef<HTMLDivElement>(null);
  const timelineHeader=useRef<HTMLElement>(null);
  useEffect(()=>{try{localStorage.setItem(editorLayoutKey,JSON.stringify(panelPrefs));}catch{}},[panelPrefs]);
  useLayoutEffect(()=>{
    const root=editorRoot.current;if(!root)return;
    const workspace=root.closest<HTMLElement>('[data-workspace]')||root.parentElement;
    const measure=()=>{
      const rect=root.getBoundingClientRect();if(rect.width<=0)return;
      const panel=workspace?.matches('[data-workspace]')?workspace:null;
      const bottom=panel?panel.getBoundingClientRect().bottom-panel.scrollTop-12:window.innerHeight-12;
      const next={width:Math.round(rect.width),height:Math.max(0,Math.round(bottom-rect.top)),toolbar:editorToolbar.current?.offsetHeight||36,timelineHeader:timelineHeader.current?.offsetHeight||96};
      setLayoutMetrics(old=>old.width===next.width&&old.height===next.height&&old.toolbar===next.toolbar&&old.timelineHeader===next.timelineHeader?old:next);
    };
    const observer=new ResizeObserver(measure);
    for(const el of [root,workspace,editorToolbar.current,timelineHeader.current])if(el)observer.observe(el);
    window.addEventListener('resize',measure);measure();
    return()=>{observer.disconnect();window.removeEventListener('resize',measure);};
  },[]);
  const [probed,setProbed]=useState<{id:string;data:ProductionAsset['metadata']}|null>(null);
  const [clipboard,setClipboard]=useState<SequenceClip|null>(null);
  const [contextMenu,setContextMenu]=useState<{x:number;y:number}|null>(null);
  const [editNotice,setEditNotice]=useState('');
  const [inspectorOpen,setInspectorOpen]=useState(true);
  const [playhead,setPlayhead] = useState(0);
  const [settledPlayhead,setSettledPlayhead]=useState(0);
  const [previewJob,setPreviewJob] = useState<any>(null);
  const [previewError,setPreviewError] = useState('');
  const [preparing,setPreparing] = useState(false);
  const [waitingToPlay,setWaitingToPlay]=useState(false);
  const [backgroundPreview,setBackgroundPreview]=useState(()=>{try{return localStorage.getItem('mediakie-background-preview')!=='0';}catch{return true;}});
  const [playing,setPlaying]=useState(false);
  useEffect(()=>{if(playing)return;const timer=setTimeout(()=>setSettledPlayhead(playhead),100);return()=>clearTimeout(timer);},[playhead,playing]);
  const [previewMode,setPreviewMode] = useState<'source'|'timeline'>('timeline');
  const [zoom,setZoom] = useState(()=>Math.max(10,Math.min(600,600/Math.max(1,sequenceDuration(sequence.clips,sequence.fps)))));
  const shortcutHandler=useRef<(event:KeyboardEvent)=>void>(()=>{});
  const player=useRef<HTMLVideoElement>(null);
  const sourcePlayer=useRef<HTMLMediaElement>(null);
  const scrubPlayer=useRef<HTMLVideoElement>(null);
  const scrubTarget=useRef(0);
  const timelineCanvas=useRef<HTMLDivElement>(null);
  const timelineScroll=useRef<HTMLDivElement>(null);
  const [viewport,setViewport]=useState({left:0,width:800});
  const zoomScroll=useRef<number|null>(null);
  const [sceneResults,setSceneResults]=useState<Record<string,{url:string;cuts:number[]}>>({});
  const [sceneStatus,setSceneStatus]=useState('');
  const [analyzing,setAnalyzing]=useState(false);
  const sceneRequest=useRef<AbortController|null>(null);
  useEffect(()=>{
    const element=timelineScroll.current;if(!element)return;
    const update=()=>{if(element.clientWidth>0)setViewport({left:element.scrollLeft,width:element.clientWidth});};
    const observer=new ResizeObserver(update);observer.observe(element);update();
    return ()=>observer.disconnect();
  },[]);
  useLayoutEffect(()=>{
    if(zoomScroll.current===null||!timelineScroll.current)return;
    const element=timelineScroll.current;element.scrollLeft=zoomScroll.current;zoomScroll.current=null;
    setViewport({left:element.scrollLeft,width:element.clientWidth||800});
  },[zoom]);
  useEffect(()=>{setSceneResults({});setSceneStatus('');setAnalyzing(false);return()=>sceneRequest.current?.abort();},[projectId]);
  const trimDrag=useRef<{x:number;scroll:number}|null>(null);
  const [trimGuide,setTrimGuide]=useState<number|null>(null);
  const generation=useRef(0);
  const previewEpoch=useRef(0);
  const activePreview=useRef('');
  const readyKey=useRef('');
  const previewTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const request=useRef<AbortController>();
  const pendingJob=useRef('');
  const autoplay=useRef(false);
  const history=useRef<{past:Sequence[];future:Sequence[]}>({past:[],future:[]});
  const [,setHistoryVersion]=useState(0);
  const previousSequence=useRef(sequence);
  const recordedSequence=useRef('');
  useEffect(()=>{setClipboard(null);setLibraryPreview(null);setContextMenu(null);history.current={past:[],future:[]};},[projectId]);
  const signature=JSON.stringify(sequence);
  const inputIds=new Set([...sequence.clips,...sequence.audio].map(c=>c.assetId));
  const previewSignature=JSON.stringify([previewRecipe(sequence),assets.filter(a=>inputIds.has(a.id)).map(a=>[a.id,a.url,a.metadata.bytes]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])))]);
  const previewInput=useRef({projectId,revision,sequence,signature:previewSignature});
  previewInput.current={projectId,revision,sequence,signature:previewSignature};
  const allClips = [...sequence.clips,...sequence.audio];
  const selected = allClips.find(clip=>clip.id===previewId) ?? sequence.clips[0] ?? sequence.audio[0];
  const preview = assets.find(asset=>asset.id===selected?.assetId);
  const showInspector=Boolean(libraryPreview||(inspectorOpen&&selected));
  const panelLayout=resolveEditorLayout(layoutMetrics.width,layoutMetrics.height,layoutMetrics.toolbar,layoutMetrics.timelineHeader,panelPrefs,libraryOpen,showInspector);
  const resizePanel=(key:keyof typeof panelPrefs,value:number)=>setPanelPrefs(current=>readEditorLayout({...current,[key]:value}));
  const resetPanel=(key:keyof typeof panelPrefs)=>resizePanel(key,defaultEditorLayout[key]);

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
  const duration = sequenceDuration(sequence.clips,sequence.fps);
  const canvasWidth=Math.max(760,duration*zoom+120);
  const ruler=timelineRuler(canvasWidth/zoom,zoom,sequence.fps,viewport);
  const maxZoom=sequence.fps*80;
  const changeZoom=(value:number)=>{
    const next=Math.max(10,Math.min(maxZoom,value));
    if(Math.abs(next-zoom)<0.001)return;
    const element=timelineScroll.current;
    if(element){
      const position=playhead*zoom-element.scrollLeft;
      // Keep the playhead visible, rather than zooming to the start of a long timeline.
      const anchor=position>=0&&position<element.clientWidth?position:element.clientWidth/2;
      zoomScroll.current=Math.max(0,playhead*next-anchor);
    }
    setZoom(next);
  };
  const sceneMarkers=sequenceSceneMarkers(sequence.clips,Object.fromEntries(Object.entries(sceneResults as Record<string,{url:string;cuts:number[]}>).filter(([id,result])=>assets.some(a=>a.id===id&&a.url===result.url)).map(([id,result])=>[id,result.cuts])),sequence.fps);
  const videoSources=assets.filter(asset=>asset.kind==='video'&&sequence.clips.some(clip=>clip.assetId===asset.id));
  const analyzeCuts=async()=>{
    if(analyzing||!videoSources.length)return;
    const controller=new AbortController();sceneRequest.current=controller;setAnalyzing(true);
    let failed=0;let completed=0;
    try{
      for(const asset of videoSources){
        if(controller.signal.aborted)return;
        setSceneStatus(`Analyzing ${completed+1}/${videoSources.length}…`);
        try{
          const response=await fetch('/api/media/scenes?url='+encodeURIComponent(asset.url),{signal:controller.signal});
          if(!response.ok)throw new Error('Scene analysis failed');
          const data=await response.json();
          if(!Array.isArray(data.cuts))throw new Error('Invalid scene analysis');
          if(!controller.signal.aborted)setSceneResults(current=>({...current,[asset.id]:{url:asset.url,cuts:data.cuts.filter((t:unknown)=>typeof t==='number'&&Number.isFinite(t))}}));
        }catch{if(controller.signal.aborted)return;failed++;}
        completed++;
      }
      setSceneStatus(failed?`Analyzed ${completed-failed}/${completed} videos · ${failed} unavailable`:'Analysis complete');
    }finally{if(!controller.signal.aborted)setAnalyzing(false);}
  };
  const dragPlayhead=(event:React.PointerEvent<HTMLElement>)=>{
    if(!timelineCanvas.current)return;
    player.current?.pause();
    const time=(event.clientX-timelineCanvas.current.getBoundingClientRect().left)/zoom;
    seek(Math.round(time*sequence.fps)/sequence.fps);
  };
  const timelineFrame=sequenceFrameAt(sequence.clips,playhead,sequence.fps);
  const timelineAsset=assets.find(a=>a.id===timelineFrame?.clip.assetId);
  const readyPreview=previewJob?.status==='completed'&&previewJob.signature===previewSignature&&!previewContractError(previewJob,sequence,duration);
  scrubTarget.current=timelineFrame?.sourceTime||0;
  useEffect(()=>{
    const video=scrubPlayer.current;
    if(previewMode==='timeline'&&!readyPreview&&video&&video.readyState>=1){video.pause();video.currentTime=scrubTarget.current;}
  },[previewMode,readyPreview,timelineAsset?.url,timelineFrame?.sourceTime]);
  useEffect(()=>{
    const media=sourcePlayer.current;
    if(previewMode==='source'&&selected&&media){media.pause();media.currentTime=selected.start;media.volume=Math.min(1,selected.volume);}
  },[previewMode,selected?.id,selected?.start,selected?.end,selected?.volume]);
  const cancelJob=(id:string,project=projectId)=>{if(id)void fetch(`/api/projects/${encodeURIComponent(project)}/sequence/export/${id}/cancel`,{method:'POST'}).catch(()=>{});};
  const cancelPreview=()=>{
    if(previewTimer.current!==null)clearTimeout(previewTimer.current);previewTimer.current=null;
    ++previewEpoch.current;request.current?.abort();cancelJob(pendingJob.current);
    pendingJob.current='';activePreview.current='';autoplay.current=false;setWaitingToPlay(false);setPreparing(false);
  };
  useEffect(()=>{
    setPlayhead(t=>Math.min(t,duration));
    return()=>{++generation.current;};
  },[signature,projectId]);
  useEffect(()=>{
    readyKey.current='';setPreviewJob(null);setPreviewError('');player.current?.pause();setPlaying(false);
    return cancelPreview;
  },[previewSignature,projectId]);
  useEffect(()=>{
    if(exporting){cancelPreview();return;}
    if(!backgroundPreview||!sequence.clips.length||readyKey.current===previewSignature)return;
    // Wait until edits settle, then render without requiring a Play click.
    previewTimer.current=setTimeout(()=>{previewTimer.current=null;void startPreview();},800);
    return()=>{if(previewTimer.current!==null)clearTimeout(previewTimer.current);previewTimer.current=null;};
  },[backgroundPreview,previewSignature,projectId,exporting]);
  useEffect(()=>{
    if(previewMode!=='timeline'||libraryPreview){autoplay.current=false;setWaitingToPlay(false);}
  },[previewMode,libraryPreview]);
  useEffect(()=>{
    if(JSON.stringify(previousSequence.current)!==signature&&recordedSequence.current!==signature){
      history.current.past=[...history.current.past.slice(-49),structuredClone(previousSequence.current)];history.current.future=[];setHistoryVersion(v=>v+1);
    }
    previousSequence.current=structuredClone(sequence);recordedSequence.current='';
  },[signature]);

  const commit=(next:Sequence)=>{
    if(JSON.stringify(next)===signature)return false;
    if(!preservesLockedClips(sequence.clips,next.clips,sequence.fps,next.fps)||sequence.audio.some(c=>c.locked&&!next.audio.some(n=>n.id===c.id&&JSON.stringify({...n,locked:false})===JSON.stringify({...c,locked:false})))){setEditNotice('Unlock the affected clip first. This edit would change or move a locked clip.');return false;}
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
  const seek=(time:number, reveal=false)=>{
    setLibraryPreview(null);
    const next=Math.max(0,Math.min(duration,Math.round(time*sequence.fps)/sequence.fps));
    if(reveal&&timelineScroll.current){
      const element=timelineScroll.current,position=next*zoom;
      if(position<element.scrollLeft||position>element.scrollLeft+element.clientWidth-16)element.scrollLeft=Math.max(0,position-element.clientWidth/2);
    }setPlayhead(next);setPreviewMode('timeline');
    if(player.current&&readyPreview)player.current.currentTime=next;
  };
  const startPreview=async()=>{
    const input=previewInput.current;
    const key=input.signature;
    if(exporting||!input.sequence.clips.length||activePreview.current===key||(readyKey.current===key&&readyPreview))return;
    if(previewTimer.current!==null)clearTimeout(previewTimer.current);previewTimer.current=null;
    const token=++previewEpoch.current;const controller=new AbortController();request.current=controller;
    activePreview.current=key;setPreparing(true);setPreviewError('');
    const base=`/api/projects/${encodeURIComponent(input.projectId)}/sequence`;
    const current=()=>token===previewEpoch.current&&previewInput.current.projectId===input.projectId&&previewInput.current.signature===key;
    const json=async(url:string,init?:RequestInit)=>{const res=await fetch(url,init);const data=await res.json();if(!res.ok)throw Object.assign(new Error(data.error||'Preview failed'),{status:res.status});return data;};
    try{
      // Vite can hot-reload the UI while an old Node/FFmpeg backend remains running.
      // Refuse stale backends before reserving a render, rather than silently playing 1x.
      const capability=await fetch(base+'/preview-capabilities',{cache:'no-store',signal:controller.signal});
      const capabilities=await capability.json().catch(()=>null);
      if(!current())return;
      if(!capability.ok||capabilities?.previewProtocol!==sequencePreviewProtocol)throw new Error(previewRestartMessage);
      let job:any;
      // Keep the create response readable even if an edit supersedes it, so the
      // newly reserved server job can be canceled rather than left running.
      for(let attempt=0;attempt<20&&current();attempt++){
        try{job=await json(base+'/preview',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:previewInput.current.revision,sequence:input.sequence})});break;}
        catch(e:any){if(e.status!==409||attempt===19)throw e;await new Promise(resolve=>setTimeout(resolve,500));}
      }
      if(!current()){
        if(job?.status==='rendering'&&!(previewInput.current.signature===key&&activePreview.current===key))cancelJob(job.id,input.projectId);
        return;
      }
      while(current()){
        const contractError=previewContractError(job,input.sequence,sequenceDuration(input.sequence.clips,input.sequence.fps));
        if(contractError){if(job?.status==='rendering')cancelJob(job.id,input.projectId);throw new Error(contractError);}
        if(job?.status==='completed'){pendingJob.current='';readyKey.current=key;setPreviewJob({...job,signature:key});return;}
        if(job?.status!=='rendering')throw new Error(job?.error||'Preview did not complete');
        pendingJob.current=job.id;setPreviewJob({...job,signature:key});
        await new Promise(resolve=>setTimeout(resolve,300));
        if(!current())return;
        job=await json(base+'/export/'+job.id,{signal:controller.signal});
      }
    }catch(e:any){if(current()){setPreviewError(e.message);setPreviewJob(null);autoplay.current=false;setWaitingToPlay(false);}}
    finally{if(current()){pendingJob.current='';activePreview.current='';setPreparing(false);}}
  };
  const playTimeline=async()=>{
    if(!sequence.clips.length||(exporting&&!readyPreview))return;
    setLibraryPreview(null);setPreviewMode('timeline');setPreviewError('');
    if(readyPreview&&player.current){
      if(!player.current.paused){player.current.pause();return;}
      if(player.current.ended)player.current.currentTime=0;
      try{await player.current.play();}catch(e:any){setPreviewError(e.message);}return;
    }
    if(autoplay.current){autoplay.current=false;setWaitingToPlay(false);return;}
    autoplay.current=true;setWaitingToPlay(true);
    if(!readyPreview)void startPreview();
  };
  const rejectPlayback=(media:HTMLVideoElement,message:string)=>{
    media.pause();readyKey.current='';setPreviewJob(null);autoplay.current=false;setWaitingToPlay(false);setPlaying(false);setPreviewError(message);
  };
  const toggleBackground=(next:boolean)=>{
    setBackgroundPreview(next);try{localStorage.setItem('mediakie-background-preview',next?'1':'0');}catch{}
    if(!next&&!autoplay.current&&activePreview.current){cancelPreview();setPreviewJob(null);}
  };

  const select = (id:string) => {
    setContextMenu(null);setLibraryPreview(null);setPreviewMode('timeline');
    setPreviewId(id);setInspectorOpen(true);
  };

  const patch = (clip:SequenceClip,changes:Partial<SequenceClip>) => {
    const changed=commit({
      ...sequence,
      clips:sequence.clips.map(item=>item.id===clip.id?{...item,...changes}:item),
      audio:sequence.audio.map(item=>item.id===clip.id?{...item,...changes}:item),
    });
    if(changed&&('speed' in changes||'volume' in changes||'flipX' in changes||'flipY' in changes)){
      setLibraryPreview(null);setPreviewMode('timeline');
    }
    return changed;
  };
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
    commit({...sequence,audio:sequence.audio.flatMap(c=>c.id===audio.id?[{...c,end:at},{...c,id:createLocalId(),start:at,offset:c.offset+at-c.start}]:[c])});
  };
  const remove=()=>{if(selected&&!selected.locked)commit({...sequence,clips:sequence.clips.filter(c=>c.id!==selected.id),audio:sequence.audio.filter(c=>c.id!==selected.id)});setContextMenu(null);};
  const copy=()=>{if(selected){setClipboard(structuredClone(selected));setEditNotice('Clip copied. Paste inserts at the playhead.');}setContextMenu(null);};
  const paste=()=>{
    if(!clipboard||!assets.some(a=>a.id===clipboard.assetId))return;
    const clip={...clipboard,id:createLocalId(),locked:false};
    let pasted=false;
    if('offset' in clipboard)pasted=commit({...sequence,audio:[...sequence.audio,{...clip,offset:playhead,muted:Boolean((clipboard as any).muted)}]});
    else{
      const layout=sequenceLayout(sequence.clips,sequence.fps);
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
    const clip={id:createLocalId(),assetId:asset.id,start:0,end:Math.min(duration,3600),volume:1};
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
    <button className={button} disabled={!selected} aria-keyshortcuts="Meta+C Control+C" title="Copy clip (⌘/Ctrl+C)" onClick={copy}>Copy clip</button>
    <button className={button} disabled={!selected||selected.locked} aria-keyshortcuts="Meta+X Control+X" title="Cut clip (⌘/Ctrl+X)" onClick={()=>{copy();remove();}}>Cut clip</button>
    <button className={button} disabled={!clipboard} aria-keyshortcuts="Meta+V Control+V" title="Paste clip (⌘/Ctrl+V)" onClick={paste}>Paste clip</button>
    <button className={button} disabled={!selected||selected.locked} aria-keyshortcuts="Delete Backspace" title="Remove clip (Delete / Backspace)" onClick={remove}>Remove clip</button>
    <button className={button} disabled={!selected} onClick={()=>{if(selected)patch(selected,{locked:!selected.locked});setContextMenu(null);}}>{selected?.locked?'Unlock clip':'Lock clip'}</button>
  </>;
  const trimFields = (clip:SequenceClip) => (['start','end'] as const).map(key=>
    <label className="text-xs capitalize" key={key}>{key}<input className={`${field} mt-1 block w-16`}
      type="number" disabled={clip.locked} min={0} step="any" value={clip[key]}
      onChange={event=>{if(event.target.value==='')return;const value=Number(event.target.value);patch(clip,trimClip(clip,key,value,assets.find(a=>a.id===clip.assetId)?.metadata.duration||3600,sequence.fps));}}/></label>);

  const selectedIndex=sequence.clips.findIndex(c=>c.id===selected?.id);
  const selectedAudio=sequence.audio.find(c=>c.id===selected?.id);
  const trimHandles=(clip:SequenceClip,left:number,width:number,sourceDuration:number)=>{
    if(clip.id!==selected?.id||clip.locked||width<16)return null;
    return (['start','end'] as const).map(edge=>{
      const boundary=left+(edge==='end'?width:0);
      const scroll=()=>timelineCanvas.current?.parentElement?.scrollLeft??0;
      const apply=(delta:number)=>{
        const next=trimClip(clip,edge,clip[edge]+delta*clipSpeed(clip),sourceDuration,sequence.fps);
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
        onPointerMove={e=>{const drag=trimDrag.current;if(!drag||!e.currentTarget.hasPointerCapture(e.pointerId))return;const next=trimClip(clip,edge,clip[edge]+(e.clientX-drag.x+scroll()-drag.scroll)/zoom*clipSpeed(clip),sourceDuration,sequence.fps);setTrimGuide(boundary+(next[edge]-clip[edge])/clipSpeed(clip)*zoom);}}
        onPointerUp={e=>{const drag=trimDrag.current;if(!drag||!e.currentTarget.hasPointerCapture(e.pointerId))return;trimDrag.current=null;setTrimGuide(null);const dx=e.clientX-drag.x+scroll()-drag.scroll;if(dx)apply(dx/zoom);}}
        onLostPointerCapture={()=>{trimDrag.current=null;setTrimGuide(null);}}
        onKeyDown={e=>{if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return;e.preventDefault();apply((e.key==='ArrowLeft'?-1:1)/sequence.fps);}}
      />;
    });
  };
  const inspector=selected&&<aside aria-label="Clip inspector" className="h-full min-h-0 min-w-0 space-y-3 overflow-y-auto rounded-lg border border-neutral-800 bg-neutral-900/60 p-3">
    <div className="flex items-center justify-between gap-2"><h3 className="truncate text-sm font-medium">{preview?.name||'Clip details'}</h3><button className="text-neutral-400" aria-label="Close clip inspector" onClick={()=>setInspectorOpen(false)}>×</button></div>
    {selectedIndex>=0&&<div className="space-y-2 border-t border-neutral-700 pt-2">
      <div className="flex items-center justify-between gap-2"><h4 className="text-xs font-medium">Clip Effects</h4><button className={button} disabled={selected.locked||(!selected.flipX&&!selected.flipY&&clipSpeed(selected)===1)} aria-label="Reset clip effects" onClick={()=>patch(selected,{speed:1,flipX:false,flipY:false})}>Reset</button></div>
      {preview?.kind==='video'?<ClipValueSlider key={selected.id+'-speed'} label="Clip speed" value={clipSpeed(selected)} range={clipSpeedRange} centerNormal unit="×" disabled={selected.locked} onCommit={speed=>patch(selected,{speed})} detail={speed=>`Timeline duration · ${clipDuration({...selected,speed},sequence.fps).toFixed(2)} s`}/>:<p className="text-xs text-neutral-400">Timeline duration · {clipDuration(selected,sequence.fps).toFixed(2)} s</p>}
      <div className="flex flex-wrap gap-2">
        <button className={`${button} ${selected.flipX?'border-violet-400 bg-violet-500/20 text-violet-100':''}`} aria-label="Flip horizontal" aria-pressed={!!selected.flipX} disabled={selected.locked} onClick={()=>patch(selected,{flipX:!selected.flipX})}>↔ Flip H</button>
        <button className={`${button} ${selected.flipY?'border-violet-400 bg-violet-500/20 text-violet-100':''}`} aria-label="Flip vertical" aria-pressed={!!selected.flipY} disabled={selected.locked} onClick={()=>patch(selected,{flipY:!selected.flipY})}>↕ Flip V</button>
      </div>
    </div>}
    {preview?.kind!=='image'&&<ClipValueSlider key={selected.id+'-volume'} label="Clip volume" value={selected.volume} range={clipVolumeRange} displayScale={100} unit="%" disabled={selected.locked} onCommit={volume=>patch(selected,{volume})}/>}
    {sourceDetails}
    <div className="flex flex-wrap gap-2">{trimFields(selected)}</div>
    {selectedIndex>0&&preview?.kind==='video'&&<div className="text-xs"><div className="flex items-center gap-2"><ToggleSwitch label="Auto Match Previous Clip" disabled={selected.locked} checked={selected.matchPrevious!==false} onChange={matchPrevious=>patch(selected,{matchPrevious})}/>Auto Match Previous Clip</div><span className="block text-neutral-400">Applies to Play Timeline and Export when the cut frames match.</span></div>}
    {(['start','end'] as const).map(edge=><label key={edge} className="block text-xs">Trim {edge}<input aria-label={`Trim ${edge} of ${preview?.name||'clip'}`} className="mt-1 w-full accent-violet-500" disabled={selected.locked} type="range" step={clipSpeed(selected)/sequence.fps}
      min={edge==='start'?0:selected.start+clipSpeed(selected)/sequence.fps} max={edge==='start'?Math.max(0,selected.end-clipSpeed(selected)/sequence.fps):preview?.metadata.duration||selected.end} value={selected[edge]}
      onChange={event=>patch(selected,trimClip(selected,edge,Number(event.target.value),preview?.metadata.duration||selected.end,sequence.fps))}/></label>)}
    {selectedAudio&&<><label className="block text-xs">Offset<input className={`${field} ml-2 w-24`} type="number" min={0} value={selectedAudio.offset} onChange={e=>commit({...sequence,audio:sequence.audio.map(c=>c.id===selected.id?{...c,offset:Math.max(0,Number(e.target.value))}:c)})}/></label><div className="flex items-center gap-2 text-xs"><ToggleSwitch label="Mute" checked={!!selectedAudio.muted} onChange={muted=>commit({...sequence,audio:sequence.audio.map(c=>c.id===selected.id?{...c,muted}:c)})}/> Mute</div></>}
    <div className="flex flex-wrap gap-2">{selectedIndex>=0&&<><button className={button} disabled={selectedIndex===0} onClick={()=>move(selectedIndex,-1)} aria-label="Move clip up">↑</button><button className={button} disabled={selectedIndex===sequence.clips.length-1} onClick={()=>move(selectedIndex,1)} aria-label="Move clip down">↓</button><button className={button} onClick={()=>seek(sequenceLayout(sequence.clips,sequence.fps)[selectedIndex].offset)}>Go to start</button></>}
      <button className={button} disabled={selected.locked} onClick={remove}>Remove</button>
    </div>
  </aside>;
  // The parent keeps visited workspaces mounted. Register only while Edit is active.
  // Capture before native button/video shortcuts, but preserve real text input and
  // arrow-key controls such as trim handles, ranges and the library splitter.
  useLayoutEffect(()=>{
    shortcutHandler.current=(event)=>{
      const target=event.target instanceof Element?event.target:document.activeElement;
      if(!shortcutsActive||event.defaultPrevented||event.isComposing||event.key==='Process'||event.keyCode===229||
        Array.from(document.querySelectorAll('[aria-modal="true"], dialog[open]')).some(dialog=>!dialog.closest('[hidden]')&&dialog.getClientRects().length>0)||
        target?.closest('textarea,select,input:not([type="range"]):not([type="button"]):not([type="checkbox"]):not([type="radio"]),[contenteditable]:not([contenteditable="false"]),[role="textbox"],[role="combobox"],[role="dialog"]'))return;
      if(event.key==='Escape'){setContextMenu(null);return;}
      const command=editorShortcut(event);
      if(!command)return;
      const stepping=command==='previousFrame'||command==='nextFrame';
      if(stepping&&target?.closest('input[type="range"]:not([aria-label="Timeline playhead"]),[role="slider"],[role="separator"],[aria-label^="Drag trim "]'))return;
      event.preventDefault();event.stopPropagation();
      // A held key must not repeatedly split, delete, paste or toggle playback.
      if(event.repeat&&!stepping)return;
      switch(command){
        case 'play':void playTimeline();break;
        case 'undo':undo();break;
        case 'redo':undo(true);break;
        case 'split':split();break;
        case 'copy':copy();break;
        case 'cut':if(selected&&!selected.locked){copy();remove();}break;
        case 'paste':paste();break;
        case 'remove':remove();break;
        case 'previousFrame':case 'nextFrame':
          player.current?.pause();seek(playhead+(command==='previousFrame'?-1:1)/sequence.fps,true);break;
      }
    };
  });
  useEffect(()=>{
    if(!shortcutsActive)return;
    const handle=(event:KeyboardEvent)=>shortcutHandler.current(event);
    window.addEventListener('keydown',handle,true);
    return()=>window.removeEventListener('keydown',handle,true);
  },[shortcutsActive]);
  return <div ref={editorRoot} tabIndex={0} aria-label="Video editing workspace" className="flex min-w-0 flex-col gap-2 outline-none">
    <div ref={editorToolbar} className="flex shrink-0 flex-wrap items-center gap-2 text-xs">
      <button type="button" className={button} aria-expanded={libraryOpen} aria-controls={`sequence-library-${projectId}`} onClick={()=>{
        const next=!libraryOpen;setLibraryOpen(next);try{localStorage.setItem('mediakie-editor-library-collapsed',next?'0':'1');}catch{}
      }}>{libraryOpen?'Hide Project Library':'Show Project Library'}</button>
      <button className={button} aria-expanded={inspectorOpen} onClick={()=>setInspectorOpen(v=>!v)}>Details</button>
      <button className={button} disabled={!history.current.past.length} aria-keyshortcuts="Meta+Z Control+Z" title="Undo (⌘/Ctrl+Z)" onClick={()=>undo()}>Undo</button>
      <button className={button} disabled={!history.current.future.length} aria-keyshortcuts="Meta+Shift+Z Control+Shift+Z Control+Y Meta+Y" title="Redo (⌘/Ctrl+Shift+Z or Ctrl+Y)" onClick={()=>undo(true)}>Redo</button>
      <button className={button} aria-label="Previous frame" aria-keyshortcuts="ArrowLeft" title="Previous frame (←)" onClick={()=>{player.current?.pause();seek(playhead-1/sequence.fps,true);}}>−1</button>
      <button className={button} aria-label="Next frame" aria-keyshortcuts="ArrowRight" title="Next frame (→)" onClick={()=>{player.current?.pause();seek(playhead+1/sequence.fps,true);}}>+1</button>
      <button className={button} disabled={!sequence.clips.length} aria-keyshortcuts="S Meta+B Control+B" title="Split at playhead (S or ⌘/Ctrl+B)" onClick={split}>Split at playhead</button>
      <button className={button} onClick={()=>{player.current?.pause();setLibraryPreview(null);setPreviewMode(previewMode==='source'?'timeline':'source');}}>{previewMode==='source'?'Back to timeline':'View source'}</button>
      <details className="relative" onKeyDown={e=>{if(e.key==='Escape'){e.currentTarget.open=false;e.currentTarget.querySelector('summary')?.focus();}}}>
        <summary className={`${button} cursor-pointer`} title="Video Editor keyboard shortcuts">Shortcuts</summary>
        <dl className="absolute left-0 top-full z-30 mt-1 grid w-72 grid-cols-[1fr_auto] gap-x-3 gap-y-2 rounded-lg border border-neutral-700 bg-neutral-900 p-3 shadow-xl">
          {editorShortcutHelp.map(([keys,action])=><React.Fragment key={action}><dt className="text-neutral-300">{action}</dt><dd className="text-right font-mono text-violet-200">{keys}</dd></React.Fragment>)}
        </dl>
      </details>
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
      <button className={button} title="Restore default panel sizes" onClick={()=>setPanelPrefs(defaultEditorLayout)}>Reset layout</button>
      {preparing&&<button className={button} onClick={()=>{cancelPreview();setPreviewJob(null);}}>Cancel preview</button>}
    </div>
    <div data-testid="editor-top-panels" className={panelLayout.stacked?'flex min-w-0 flex-col gap-2':'flex min-w-0 items-stretch'} style={panelLayout.stacked?undefined:{height:panelLayout.upperHeight}}>
    {libraryOpen&&<aside id={`sequence-library-${projectId}`} data-testid="editor-library-panel" className="flex min-h-0 min-w-0 shrink-0 flex-col overflow-y-auto rounded-xl border border-neutral-800 bg-neutral-900/50 p-3" style={panelLayout.stacked?{maxHeight:240}:{width:panelLayout.libraryWidth}}>
      <h3 className="mb-3 font-medium">Project Library</h3>
      <div className="mb-2 flex shrink-0 flex-wrap gap-1">
        <input className={`${field} min-w-0 flex-1 basis-full`} aria-label="Search project library" placeholder="Search library" value={query} onChange={event=>setQuery(event.target.value)}/>
        <select className={`${field} min-w-0 max-w-full flex-1`} aria-label="Sort Project Library" value={sort} onChange={e=>setSort(e.target.value)}><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="filename">Filename A–Z</option></select>
        <select className={`${field} min-w-0 max-w-full flex-1`} aria-label="Filter library media" value={kind} onChange={event=>setKind(event.target.value as typeof kind)}>
          <option value="all">All media</option><option value="video">Video</option><option value="image">Images</option><option value="audio">Audio</option>
        </select>
      </div>
      <ul className="min-h-16 flex-1 space-y-2 overflow-y-auto pr-1">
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

    {libraryOpen&&!panelLayout.stacked&&<EditorPanelDivider label="Resize Project Library" orientation="vertical" value={panelLayout.libraryWidth} min={editorLibraryMin} max={panelLayout.maxLibrary} onChange={value=>{setPanelPrefs(current=>readEditorLayout({...current,libraryWidth:value,inspectorWidth:panelLayout.inspectorWidth||current.inspectorWidth}));}} onReset={()=>resetPanel('libraryWidth')}/>}
    <section data-testid="editor-preview-panel" className="flex min-h-0 min-w-0 flex-1 flex-col gap-1" style={panelLayout.stacked?{height:panelLayout.upperHeight,flex:'none'}:undefined}>
      <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-xl border border-neutral-800 bg-black">
        {libraryPreview?<div className="flex h-full min-h-0 w-full flex-col" data-testid="library-source-preview"><div className="flex items-center justify-between gap-2 bg-neutral-900 px-2 py-1 text-xs"><span className="truncate">Source · {libraryPreview.name}</span><button className={button} onClick={()=>{setLibraryPreview(null);setPreviewMode('timeline');}}>Back to timeline</button></div>{libraryPreview.kind==='image'?<img src={libraryPreview.url} alt={libraryPreview.name} className="min-h-0 w-full flex-1 object-contain"/>:libraryPreview.kind==='audio'?<audio key={libraryPreview.id} src={libraryPreview.url} controls className="w-full"/>:<video key={libraryPreview.id} src={libraryPreview.url} controls playsInline preload="metadata" className="min-h-0 w-full flex-1 object-contain" onError={()=>setPreviewError('Cannot play this source. Check that the media file is available.')}/>}</div>:previewMode==='timeline' ? readyPreview?<video key={previewJob.id} ref={player} data-testid="sequence-player" className="h-full min-h-0 w-full object-contain" controls playsInline preload="auto" src={previewJob.url}
          onLoadedMetadata={event=>{const media=event.currentTarget;
            if(player.current!==media||previewInput.current.signature!==previewSignature){media.pause();return;}
            if(!previewDurationMatches(media.duration,duration,sequence.fps)){rejectPlayback(media,'Preview file duration differs from the timeline. Restart MediaKie and rebuild the preview.');return;}
            media.playbackRate=1;event.currentTarget.currentTime=autoplay.current&&playhead>=duration-1/sequence.fps?0:Math.min(playhead,Math.max(0,event.currentTarget.duration-1/sequence.fps));if(autoplay.current){autoplay.current=false;setWaitingToPlay(false);void event.currentTarget.play().catch(()=>setPreviewError('Press Play on the preview to start playback.'));}}}
          onPlay={event=>{if(player.current!==event.currentTarget||previewInput.current.signature!==previewSignature){event.currentTarget.pause();return;}if(event.currentTarget.readyState>=1&&!previewDurationMatches(event.currentTarget.duration,duration,sequence.fps)){rejectPlayback(event.currentTarget,'Preview file duration differs from the timeline. Restart MediaKie and rebuild the preview.');return;}setPlaying(true);}}
          onRateChange={event=>{if(event.currentTarget.playbackRate!==1)event.currentTarget.playbackRate=1;}}
          onPause={()=>setPlaying(false)} onEnded={()=>setPlaying(false)}
          onTimeUpdate={event=>{if(player.current===event.currentTarget&&previewInput.current.signature===previewSignature&&previewDurationMatches(event.currentTarget.duration,duration,sequence.fps))setPlayhead(Math.min(duration,event.currentTarget.currentTime));}}
          onError={()=>{readyKey.current='';setPreviewJob(null);autoplay.current=false;setWaitingToPlay(false);setPreviewError('Preview could not be decoded. Press Play to rebuild preview.');}}/>
          :timelineAsset&&timelineFrame?<div className="relative h-full min-h-0 w-full" data-testid="timeline-scrub-preview" data-asset-id={timelineAsset.id} data-source-time={timelineFrame.sourceTime}>
            {timelineAsset.kind==='image'?<img src={timelineAsset.url} alt={timelineAsset.name} style={{transform:clipFlipTransform(timelineFrame.clip)}} className="h-full min-h-0 w-full object-contain"/>:<video ref={scrubPlayer} key={timelineAsset.url} src={timelineAsset.url} style={{transform:clipFlipTransform(timelineFrame.clip)}} muted playsInline preload="auto" className="h-full min-h-0 w-full object-contain"
              onLoadedMetadata={e=>{e.currentTarget.currentTime=scrubTarget.current;}}
              onError={()=>setPreviewError(current=>current||'Source cannot be decoded for scrubbing. Play timeline builds a converted preview.')}/>}
            <div className="absolute bottom-1 left-2 rounded bg-black/70 px-2 py-1 text-xs text-neutral-300">{preparing?`Background preview · ${previewJob?.progress||0}%`:`Timeline · ${playhead.toFixed(2)} / ${duration.toFixed(2)} s · ${timelineAsset.name}`}</div>
          </div>:<p className="p-6 text-sm text-neutral-400">Add clips to start editing the timeline.</p>
        :preview && selected ? (
          preview.kind==='image' ? <img className="h-full min-h-0 w-full object-contain" src={preview.url} alt={preview.name}/>
            : preview.kind==='audio' ? <audio ref={sourcePlayer} key={selected.id} controls src={preview.url}
                onLoadedMetadata={event=>{event.currentTarget.currentTime=selected.start;event.currentTarget.volume=Math.min(1,selected.volume);}}
                onTimeUpdate={event=>{if(event.currentTarget.currentTime>=selected.end)event.currentTarget.pause();}}/>
              : <video ref={sourcePlayer} className="h-full min-h-0 w-full object-contain" controls playsInline
                key={selected.id} src={preview.url}
                onLoadedMetadata={event=>{event.currentTarget.currentTime=selected.start;event.currentTarget.volume=Math.min(1,selected.volume);}}
                onTimeUpdate={event=>{
                  if(event.currentTarget.currentTime<selected.end)return;
                  event.currentTarget.pause();
                }}/>
        ) : <p className="p-4 text-sm text-neutral-400">Add a clip from the Library to preview it here.</p>}
      </div>
      {previewMode==='source'&&!libraryPreview&&<p className="shrink-0 text-xs text-neutral-400">Original source · timeline effects are not applied here</p>}
      {previewError&&<p role="alert" className="shrink-0 text-sm text-red-300">{previewError}</p>}
    </section>
    {showInspector&&!panelLayout.stacked&&<EditorPanelDivider label="Resize Clip Inspector" orientation="vertical" direction={-1} value={panelLayout.inspectorWidth} min={editorInspectorMin} max={panelLayout.maxInspector} onChange={value=>{setPanelPrefs(current=>readEditorLayout({...current,inspectorWidth:value,libraryWidth:panelLayout.libraryWidth||current.libraryWidth}));}} onReset={()=>resetPanel('inspectorWidth')}/>}
    {showInspector&&<div data-testid="editor-inspector-panel" className="min-h-0 min-w-0 shrink-0" style={panelLayout.stacked?{height:Math.min(300,panelLayout.upperHeight)}:{width:panelLayout.inspectorWidth}}>
      {libraryPreview?<aside aria-label="Source details" className="h-full min-h-0 space-y-2 overflow-y-auto rounded-lg border border-neutral-800 p-3"><h3 className="text-sm font-medium">{libraryPreview.name}</h3>{sourceDetails}</aside>:inspectorOpen&&inspector}
    </div>}
    </div>
    <EditorPanelDivider label="Resize Preview and Timeline" orientation="horizontal" value={panelLayout.upperHeight} min={editorUpperMin} max={panelLayout.maxUpper} onChange={value=>resizePanel('upperFraction',value/panelLayout.verticalBudget)} onReset={()=>resetPanel('upperFraction')}/>
    <section aria-label="Visual timeline" className="min-w-0 overflow-hidden rounded-lg border border-neutral-700 bg-neutral-900">
      <header ref={timelineHeader} className="flex flex-wrap items-center gap-2 border-b border-neutral-700 px-3 py-2 text-xs">
        <button type="button" className={`${button} size-9 bg-violet-700 text-lg leading-none text-white hover:bg-violet-600`}
          aria-label={waitingToPlay&&preparing?'Cancel queued playback':playing&&!libraryPreview&&previewMode==='timeline'&&readyPreview?'Pause timeline':'Play timeline'}
          aria-keyshortcuts="Space" title="Play / Pause (Space)" disabled={!sequence.clips.length||(exporting&&!readyPreview)} onClick={()=>void playTimeline()}>
          <span aria-hidden>{waitingToPlay&&preparing?'…':playing&&!libraryPreview&&previewMode==='timeline'&&readyPreview?'⏸':'▶'}</span>
        </button>
        <h3 className="font-medium">Timeline</h3>
        <div className="flex items-center gap-1"><ToggleSwitch label="Background preview" checked={backgroundPreview} onChange={toggleBackground}/> <span>Background preview</span></div>
        {sequence.clips.length>0&&<span role="status" className={readyPreview?'text-emerald-300':'text-neutral-400'}>{readyPreview?'Preview ready':exporting?'Export has priority':preparing?`Rendering ${previewJob?.progress||0}%${waitingToPlay?' · Play queued':''}`:backgroundPreview?'Preview pending':'Preview on demand'}</span>}
        <span className="text-neutral-300" title="Export uses the project frame rate, not each source frame rate">MP4 output · {sequence.resolution} · {sequence.fps} fps · {sequence.ratio}</span>
        {editTools}
        <output aria-label="Playhead time" className="font-mono text-violet-200">{timelineTimecode(playhead,sequence.fps)} / {timelineTimecode(duration,sequence.fps)}<span className="sr-only"> · {playhead.toFixed(3)} s</span></output>
        <span className="mr-auto text-neutral-500">{sequence.clips.length} clips</span>
        {onAppendApproved&&<button className={button} onClick={onAppendApproved}>Append approved takes</button>}
        <button className={button} onClick={()=>{const width=timelineScroll.current?.clientWidth||600;changeZoom(Math.max(10,(width-20)/Math.max(1,duration)));}}>Fit</button>
        <label className="flex items-center gap-2 text-neutral-400">−<input aria-label="Timeline zoom" aria-valuetext={`${Math.round(zoom)} pixels per second`} className="w-24 accent-violet-400" type="range" min="0" max="100" value={Math.min(100,Math.log(Math.max(10,zoom)/10)/Math.log(maxZoom/10)*100)} onChange={e=>changeZoom(10*Math.pow(maxZoom/10,Number(e.target.value)/100))}/>+</label>
        <button className={`${button} ${zoom/sequence.fps>=60?'border-violet-400 bg-violet-500/20 text-violet-100':''}`} aria-pressed={zoom/sequence.fps>=60} onClick={()=>changeZoom(maxZoom)}>1 frame</button>
        <button className={button} disabled={analyzing||!videoSources.length} onClick={()=>void analyzeCuts()}>{analyzing?'Analyzing…':'Analyze cuts'}</button>
        {sceneStatus&&<span role="status" className="text-neutral-400">{sceneStatus} · {sceneMarkers.length} possible cuts</span>}
        {sceneMarkers.length>0&&<><button className={button} aria-label="Previous detected cut" disabled={!sceneMarkers.some(m=>m.time<playhead-1/sequence.fps/2)} onClick={()=>{const marker=sceneMarkers.filter(m=>m.time<playhead-1/sequence.fps/2).at(-1);if(marker){player.current?.pause();select(marker.clipId);seek(marker.time,true);}}}>‹ Cut</button><button className={button} aria-label="Next detected cut" disabled={!sceneMarkers.some(m=>m.time>playhead+1/sequence.fps/2)} onClick={()=>{const marker=sceneMarkers.find(m=>m.time>playhead+1/sequence.fps/2);if(marker){player.current?.pause();select(marker.clipId);seek(marker.time,true);}}}>Cut ›</button></>}

      </header>
      <div data-testid="timeline-track-viewport" className="min-h-0 overflow-y-auto" style={{height:panelLayout.trackHeight}}>
      <div className="flex min-h-full">
        <div className="w-24 shrink-0 border-r border-neutral-700 bg-neutral-900 text-xs text-neutral-400">
          <div className="h-8 border-b border-neutral-800"/>
          <div className="flex h-24 flex-col justify-center gap-1 border-b border-neutral-800 px-3"><span className="font-mono text-neutral-200">V1</span><span>Video</span></div>
          {Array.from({length:Math.max(1,sequence.audio.length)},(_,index)=><div key={index} className="flex h-16 flex-col justify-center gap-1 border-b border-neutral-800 px-3"><span className="font-mono text-neutral-200">A{index+1}</span><span>Audio</span></div>)}
        </div>
        <div ref={timelineScroll} onScroll={e=>{const element=e.currentTarget;setViewport({left:element.scrollLeft,width:element.clientWidth});}} className="min-w-0 flex-1 overflow-x-auto">
          <div ref={timelineCanvas} data-testid="timeline-canvas" className="relative min-h-56" style={{width:canvasWidth}}>
            <div data-testid="timeline-ruler" className="relative h-8 select-none border-b border-neutral-700 bg-neutral-900">
              {ruler.ticks.map(time=><div key={time} className="pointer-events-none absolute inset-y-0 border-l border-neutral-600" style={{left:time*zoom}}><span className="ml-1 whitespace-nowrap font-mono text-[10px] text-neutral-400">{timelineTimecode(time,ruler.step%1!==0?sequence.fps:undefined)}</span></div>)}
              <input aria-label="Timeline playhead" className="absolute inset-y-0 left-0 z-10 h-full cursor-crosshair opacity-0" style={{width:Math.max(1,duration*zoom)}} type="range" min={0} max={duration||1} step={1/sequence.fps} value={playhead} onChange={e=>seek(Number(e.target.value))}/>
            </div>
            <div className="relative h-24 border-b border-neutral-800 bg-neutral-950/40" data-testid="video-track" onDragOver={e=>e.preventDefault()} onDrop={e=>drop(e)}>
              {sequenceLayout(sequence.clips,sequence.fps).map(({clip,offset,duration:span},index)=>{
                const asset=assets.find(a=>a.id===clip.assetId);
                const tiles=timelineFilmstrip(clip,offset,zoom,sequence.fps,viewport);
                return <React.Fragment key={clip.id}><button data-testid="timeline-clip" draggable={!clip.locked}
                  onDragStart={event=>event.dataTransfer.setData('application/x-mediakie-clip',clip.id)} onDragOver={event=>event.preventDefault()}
                  onDrop={event=>drop(event,clip.id)}
                  onContextMenu={e=>{e.preventDefault();select(clip.id);setContextMenu({x:Math.max(8,Math.min(e.clientX,window.innerWidth-230)),y:Math.max(8,Math.min(e.clientY,window.innerHeight-360))});}}
                  onClick={e=>{select(clip.id);const frame=(e.target as HTMLElement).closest<HTMLElement>('[data-frame-time]');if(frame){player.current?.pause();seek(Number(frame.dataset.frameTime));}}} aria-label={`Select clip ${index+1}: ${asset?.name||'Unavailable media'}`}
                  aria-current={timelineFrame?.clip.id===clip.id?'time':undefined}
                  className={`absolute inset-y-2 overflow-hidden rounded border bg-teal-950 text-left ${selected?.id===clip.id?'border-white ring-1 ring-white':'border-teal-700'}`}
                  style={{left:offset*zoom,width:Math.max(1,span*zoom-2)}}>
                  <span className="absolute inset-x-0 top-0 z-10 truncate bg-teal-900/95 px-2 py-1 text-[11px] text-teal-50">{clip.locked?'🔒 ':''}{index+1}. {asset?.name||'Unavailable asset'}{clipSpeed(clip)!==1?` · ${clipSpeed(clip)}×`:''}{clip.flipX?' · ↔':''}{clip.flipY?' · ↕':''}</span>
                  <span className="absolute inset-x-0 bottom-0 top-6 overflow-hidden" data-testid="timeline-filmstrip">
                    {asset&&tiles.map(tile=>{
                      const local=asset.url.startsWith('/library/')||asset.url.startsWith('/projects/');
                      // Sample only this clip, never the joined timeline at a cut.
                      // A rendered clip proxy preserves preview fit/auto-match.
                      const mixed=readyPreview&&typeof previewJob.url==='string'&&previewJob.url.endsWith('/media');
                      const videoUrl=asset.url;
                      const exact=!playing&&timelineFrame?.clip.id===clip.id&&settledPlayhead>=tile.timelineTime&&settledPlayhead<tile.timelineTime+tile.width/zoom;
                      const exactTimeline=Math.floor(settledPlayhead*sequence.fps+1e-6)/sequence.fps;
                      const sampleTimeline=Math.max(offset,Math.min(offset+span-0.000001,exact?Math.max(tile.timelineTime,exactTimeline):tile.timelineTime));
                      const clipTime=sampleTimeline-offset;
                      const sampleSource=clipSourceTime(clip,clipTime,sequence.fps);
                      const time=sampleSource;
                      const endpoint=mixed?previewJob.url.replace(/\/media$/,'/clip-frame')+'?clip='+index+'&time='+clipTime.toFixed(6):local?`/api/media/frame?url=${encodeURIComponent(asset.url)}&time=${time.toFixed(6)}`:undefined;
                      return <span key={tile.frame+'-'+tile.sourceTime.toFixed(6)} data-frame-time={sampleTimeline} data-source-time={sampleSource} data-frame-endpoint={endpoint}
                        title={`Timeline ${timelineTimecode(sampleTimeline,sequence.fps)} · Source ${sampleSource.toFixed(3)} s`} className="absolute inset-y-0 overflow-hidden border-r border-black/60 bg-neutral-800"
                        style={{left:tile.left,width:tile.width}}>
                        {asset.kind==='image'?<img src={asset.url} alt="" draggable={false} style={{transform:clipFlipTransform(clip)}} className="absolute inset-0 h-full w-full object-cover"/>:
                          <TimelineFrameImage key={videoUrl+'-'+time.toFixed(6)+'-'+endpoint} endpoint={endpoint} videoUrl={videoUrl} time={time} transform={clipFlipTransform(clip)} transformedEndpoint={mixed}/>}
                      </span>;
                    })}
                  </span>
                </button>{trimHandles(clip,offset*zoom,Math.max(1,span*zoom-2),asset?.metadata.duration??Math.max(clip.end,asset?.kind==='image'?5:0))}</React.Fragment>;
              })}
              {sceneMarkers.filter(marker=>marker.time*zoom>=viewport.left-12&&marker.time*zoom<=viewport.left+viewport.width+12).map(marker=><button key={marker.clipId+'-'+marker.sourceTime} className="absolute inset-y-0 z-[15] w-3 -translate-x-1/2 group" style={{left:marker.time*zoom}} title={`Possible scene cut · ${timelineTimecode(marker.time,sequence.fps)} (source ${marker.sourceTime.toFixed(3)}s)`} aria-label={`Go to detected cut at ${timelineTimecode(marker.time,sequence.fps)}`} onClick={()=>{player.current?.pause();select(marker.clipId);seek(marker.time);}}><span className="absolute left-1/2 top-0 h-full w-px bg-amber-400 group-hover:w-0.5"/><span className="absolute left-1/2 top-0 h-2.5 w-2.5 -translate-x-1/2 rotate-45 rounded-sm bg-amber-400"/></button>)}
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
      </div>
    </section>
    {editNotice&&<p role="status" className="col-span-full text-xs text-amber-200">{editNotice}</p>}
    {contextMenu&&<div role="group" aria-label="Clip actions" className="fixed z-50 grid max-h-[calc(100vh-16px)] w-56 gap-2 overflow-y-auto rounded-lg border border-neutral-600 bg-neutral-900 p-3 shadow-xl" style={{left:contextMenu.x,top:contextMenu.y}}>{editTools}<button className={button} onClick={()=>{split();setContextMenu(null);}}>Split at playhead</button><button className={button} onClick={()=>setContextMenu(null)}>Close menu</button></div>}
  </div>;
}
